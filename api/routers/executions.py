import json
from typing import List, Literal, Optional
from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel, Field
from core.security import workspace_id
from routers.workflows import dispatch_action

router = APIRouter(tags=["Executions"])


class ExecutionApproveRequest(BaseModel):
    edited_message: Optional[str] = None
    edited_recipient: Optional[str] = None
    edited_subject: Optional[str] = None
    override_decision: Optional[Literal["APPROVE", "REJECT", "REPLY", "ESCALATE"]] = None
    review_notes: Optional[str] = None


class ExecutionRejectRequest(BaseModel):
    reason: Optional[str] = Field(None, max_length=1000)
    review_notes: Optional[str] = Field(None, max_length=2000)


class ExecutionNotesRequest(BaseModel):
    review_notes: Optional[str] = Field(None, max_length=2000)


class BulkActionRequest(BaseModel):
    execution_ids: List[int] = Field(..., min_length=1, max_length=50)
    action: Literal["approve", "reject"]
    reason: Optional[str] = Field(None, max_length=1000)


def _status_category(status: str, raw_decision: Optional[str] = None) -> str:
    if status in {"pending_approval", "pending_review"}:
        return "pending"
    if status == "rejected":
        return "rejected"
    if status in {"approved", "executed"}:
        return "approved"
    if "failed" in status or status == "dispatching" or "invalid" in status:
        return "failed"
    if status in {"auto_executed", "auto_completed"}:
        if (raw_decision or "").upper() == "REJECT":
            return "rejected"
        return "approved"
    return "other"


def _serialize_execution(row) -> dict:
    trigger_payload = json.loads(row["trigger_payload"]) if isinstance(row["trigger_payload"], str) else row["trigger_payload"]
    decision_output = json.loads(row["decision_output"]) if isinstance(row["decision_output"], str) else row["decision_output"]
    return {
        "id": row["id"],
        "workflow_id": row["workflow_id"],
        "workflow_name": row["workflow_name"],
        "action_type": row["action_type"] or "email",
        "trigger_payload": trigger_payload,
        "decision_output": decision_output,
        "status": row["status"],
        "source": row["source"] or "inbound_webhook",
        "review_notes": row["review_notes"],
        "rejection_reason": row["rejection_reason"],
        "executed_at": row["executed_at"].isoformat() if row["executed_at"] else None,
        "reviewed_at": row["reviewed_at"].isoformat() if row["reviewed_at"] else None,
        "reviewed_by": row["reviewed_by"],
        "has_action": bool(row["has_action"]),
    }


@router.get("/workflow-executions")
async def list_workflow_executions(
    request: Request,
    limit: int = 200,
    offset: int = 0,
    workflow_id: Optional[int] = None,
    status: Optional[str] = None,
    q: Optional[str] = None,
    include_meta: bool = False,
):
    active_workspace = workspace_id(request)
    safe_limit = max(1, min(limit, 500))
    safe_offset = max(0, offset)
    search_q = (q or "").strip()
    status_filter = (status or "").strip().lower()

    conditions = ["w.workspace_id = $1"]
    params: list = [active_workspace]

    if workflow_id is not None:
        params.append(workflow_id)
        conditions.append(f"e.workflow_id = ${len(params)}")

    if search_q:
        params.append(f"%{search_q}%")
        idx = len(params)
        conditions.append(
            f"(CAST(e.id AS TEXT) ILIKE ${idx} OR e.trigger_payload::text ILIKE ${idx} OR e.decision_output::text ILIKE ${idx} OR w.name ILIKE ${idx})"
        )

    if status_filter and status_filter != "all":
        if status_filter == "pending":
            conditions.append("e.status IN ('pending_review', 'pending_approval')")
        elif status_filter == "approved":
            conditions.append("(e.status IN ('approved', 'executed') OR (e.status IN ('auto_executed', 'auto_completed') AND COALESCE(UPPER(e.decision_output->>'decision'), '') != 'REJECT'))")
        elif status_filter == "rejected":
            conditions.append("(e.status = 'rejected' OR (e.status IN ('auto_executed', 'auto_completed') AND UPPER(COALESCE(e.decision_output->>'decision', '')) = 'REJECT'))")
        elif status_filter == "failed":
            conditions.append("(e.status LIKE '%failed%' OR e.status LIKE '%invalid%' OR e.status = 'dispatching')")

    where_sql = " AND ".join(conditions)

    async with request.app.state.pool.acquire() as conn:
        limit_idx = len(params) + 1
        offset_idx = len(params) + 2
        rows = await conn.fetch(
            f"""
            SELECT e.id, e.workflow_id, w.name AS workflow_name, w.action_type,
                   e.trigger_payload, e.decision_output,
                   e.status, e.source, e.review_notes, e.rejection_reason,
                   e.executed_at, e.reviewed_at, e.reviewed_by,
                   (w.action_url IS NOT NULL OR w.action_type IN ('resend', 'smtp')) AS has_action
            FROM workflow_executions e
            JOIN workflows w ON w.id = e.workflow_id
            WHERE {where_sql}
            ORDER BY e.executed_at DESC, e.id DESC
            LIMIT ${limit_idx} OFFSET ${offset_idx};
            """,
            *params, safe_limit, safe_offset,
        )
        items = [_serialize_execution(r) for r in rows]
        if not include_meta:
            return items

        total_matching = await conn.fetchval(
            f"SELECT COUNT(*) FROM workflow_executions e JOIN workflows w ON w.id = e.workflow_id WHERE {where_sql}",
            *params,
        ) or 0

        base_cond = "w.workspace_id = $1" + (" AND e.workflow_id = $2" if workflow_id is not None else "")
        base_params = [active_workspace, workflow_id] if workflow_id is not None else [active_workspace]
        summary_rows = await conn.fetch(
            f"""
            SELECT e.status, UPPER(COALESCE(e.decision_output->>'decision', '')) AS dec, COUNT(*) AS cnt
            FROM workflow_executions e
            JOIN workflows w ON w.id = e.workflow_id
            WHERE {base_cond}
            GROUP BY e.status, dec
            """,
            *base_params,
        )
        counts = {"runs": 0, "pending": 0, "approved": 0, "rejected": 0, "failed": 0, "automatic": 0}
        for sr in summary_rows:
            c = int(sr["cnt"])
            counts["runs"] += c
            if sr["status"] in {"auto_executed", "auto_completed"}:
                counts["automatic"] += c
            cat = _status_category(sr["status"], sr["dec"])
            if cat in counts:
                counts[cat] += c

        wf_rows = await conn.fetch(
            "SELECT id, name FROM workflows WHERE workspace_id = $1 ORDER BY created_at DESC",
            active_workspace,
        )
        return {
            "items": items,
            "total": int(total_matching),
            "counts": counts,
            "workflows": [{"id": r["id"], "name": r["name"]} for r in wf_rows],
        }


async def _approve_single_execution(conn, execution_id: int, active_workspace: str, reviewer: str, body: Optional[ExecutionApproveRequest] = None) -> dict:
    async with conn.transaction():
        ex = await conn.fetchrow("""
            SELECT e.*, w.action_url, w.action_type, w.action_config, w.outbound_signing_secret, w.webhook_secret, w.name AS workflow_name
            FROM workflow_executions e JOIN workflows w ON e.workflow_id = w.id
            WHERE e.id = $1 AND w.workspace_id = $2
            FOR UPDATE OF e
        """, execution_id, active_workspace)
        if not ex:
            raise HTTPException(status_code=404, detail="Execution not found")
        if ex["status"] not in {"pending_review", "pending_approval", "ai_evaluation_failed"}:
            raise HTTPException(status_code=409, detail="This run has already been reviewed or is not waiting for review.")

        decision = json.loads(ex["decision_output"]) if isinstance(ex["decision_output"], str) else dict(ex["decision_output"])
        trigger_payload = json.loads(ex["trigger_payload"]) if isinstance(ex["trigger_payload"], str) else ex["trigger_payload"]

        if body:
            if not isinstance(decision.get("action_payload"), dict):
                decision["action_payload"] = {}
            if body.edited_message is not None:
                decision["action_payload"]["message"] = body.edited_message
            if body.edited_recipient is not None and body.edited_recipient.strip():
                decision["action_payload"]["recipient"] = body.edited_recipient.strip()
            if body.edited_subject is not None and body.edited_subject.strip():
                decision["action_payload"]["subject"] = body.edited_subject.strip()
            if body.override_decision is not None:
                decision["decision"] = body.override_decision

        notes_val = body.review_notes.strip() if body and body.review_notes is not None else ex["review_notes"]
        await conn.execute(
            "UPDATE workflow_executions SET status = 'dispatching', decision_output = $1::jsonb, review_notes = $2 WHERE id = $3",
            json.dumps(decision), notes_val, execution_id,
        )

        action_url = ex["action_url"]
        workflow_id_val = ex["workflow_id"]
        workflow_name_val = ex["workflow_name"]
        action_type_val = ex["action_type"] or "email"
        action_cfg = json.loads(ex["action_config"]) if isinstance(ex["action_config"], str) else (ex["action_config"] or {})
        outbound_secret = ex["outbound_signing_secret"] or ex["webhook_secret"]

    dispatch_status = "approved"
    dispatch_error = None
    has_delivery_target = bool(action_url) or action_type_val in {"resend", "smtp"}
    if has_delivery_target:
        try:
            await dispatch_action(
                action_url, workflow_id_val, workflow_name_val, decision, trigger_payload, execution_id,
                action_type=action_type_val, outbound_secret=outbound_secret, action_config=action_cfg,
            )
        except Exception as error:
            print(f"[APPROVAL DISPATCH ERROR] execution={execution_id}: {error}")
            dispatch_status = "approved_dispatch_failed"
            dispatch_error = str(error)

    if dispatch_error:
        decision["error"] = dispatch_error
    elif "error" in decision:
        decision.pop("error", None)

    await conn.execute("""
        UPDATE workflow_executions
        SET status = $1, reviewed_at = NOW(), reviewed_by = $2, decision_output = $3::jsonb
        WHERE id = $4
    """, dispatch_status, reviewer, json.dumps(decision), execution_id)

    return {"status": dispatch_status, "execution_id": execution_id}


@router.post("/workflows/executions/{execution_id}/approve")
async def approve_execution(execution_id: int, request: Request):
    user_claims = getattr(request.state, "user", None) or {}
    reviewer = user_claims.get("email") or user_claims.get("name") or "Authorized User"
    active_workspace = workspace_id(request)

    body = None
    try:
        raw_json = await request.json()
        if isinstance(raw_json, dict) and raw_json:
            body = ExecutionApproveRequest.model_validate(raw_json)
    except Exception:
        pass

    try:
        async with request.app.state.pool.acquire() as conn:
            return await _approve_single_execution(conn, execution_id, active_workspace, reviewer, body)
    except HTTPException:
        raise
    except Exception as unhandled_err:
        print(f"[APPROVAL FATAL ERROR] execution={execution_id}: {unhandled_err}")
        try:
            async with request.app.state.pool.acquire() as conn:
                await conn.execute("""
                    UPDATE workflow_executions
                    SET status = 'approved_dispatch_failed', reviewed_at = NOW(), reviewed_by = $1
                    WHERE id = $2
                """, reviewer, execution_id)
        except Exception:
            pass
        raise HTTPException(status_code=502, detail=f"Approval action dispatch failed: {str(unhandled_err)}")


@router.post("/workflows/executions/{execution_id}/reject")
async def reject_execution(execution_id: int, request: Request):
    user_claims = getattr(request.state, "user", None) or {}
    reviewer = user_claims.get("email") or user_claims.get("name") or "Authorized User"
    active_workspace = workspace_id(request)

    body = None
    try:
        raw_json = await request.json()
        if isinstance(raw_json, dict) and raw_json:
            body = ExecutionRejectRequest.model_validate(raw_json)
    except Exception:
        pass

    reason = body.reason.strip() if body and body.reason else None
    notes = body.review_notes.strip() if body and body.review_notes else None

    async with request.app.state.pool.acquire() as conn:
        res = await conn.execute("""
            UPDATE workflow_executions e
            SET status = 'rejected',
                reviewed_at = NOW(),
                reviewed_by = $1,
                rejection_reason = COALESCE($4, e.rejection_reason),
                review_notes = COALESCE($5, e.review_notes)
            FROM workflows w
            WHERE e.workflow_id = w.id AND w.workspace_id = $2 AND e.id = $3
              AND e.status IN ('pending_review', 'pending_approval', 'ai_evaluation_failed');
        """, reviewer, active_workspace, execution_id, reason, notes)
        if res == "UPDATE 0":
            exists = await conn.fetchval("""
                SELECT 1 FROM workflow_executions e JOIN workflows w ON e.workflow_id = w.id
                WHERE e.id = $1 AND w.workspace_id = $2
            """, execution_id, active_workspace)
            if exists:
                raise HTTPException(status_code=409, detail="This run has already been reviewed or is not waiting for review.")
            raise HTTPException(status_code=404, detail="Execution not found")
        return {"status": "rejected", "execution_id": execution_id, "rejection_reason": reason}


@router.post("/workflows/executions/{execution_id}/notes")
async def save_execution_notes(execution_id: int, request: Request, body: ExecutionNotesRequest):
    active_workspace = workspace_id(request)
    notes = body.review_notes.strip() if body.review_notes is not None else None

    async with request.app.state.pool.acquire() as conn:
        row = await conn.fetchrow("""
            UPDATE workflow_executions e
            SET review_notes = $1
            FROM workflows w
            WHERE e.workflow_id = w.id AND w.workspace_id = $2 AND e.id = $3
            RETURNING e.id, e.review_notes;
        """, notes, active_workspace, execution_id)
        if not row:
            raise HTTPException(status_code=404, detail="Execution not found")
        return dict(row)


@router.post("/workflows/executions/bulk-action")
async def bulk_execution_action(request: Request, body: BulkActionRequest):
    user_claims = getattr(request.state, "user", None) or {}
    reviewer = user_claims.get("email") or user_claims.get("name") or "Authorized User"
    active_workspace = workspace_id(request)

    processed = []
    failed = []
    async with request.app.state.pool.acquire() as conn:
        for exec_id in body.execution_ids:
            try:
                if body.action == "approve":
                    res = await _approve_single_execution(conn, exec_id, active_workspace, reviewer, None)
                    processed.append(res)
                else:
                    res = await conn.execute("""
                        UPDATE workflow_executions e
                        SET status = 'rejected',
                            reviewed_at = NOW(),
                            reviewed_by = $1,
                            rejection_reason = COALESCE($4, e.rejection_reason)
                        FROM workflows w
                        WHERE e.workflow_id = w.id AND w.workspace_id = $2 AND e.id = $3
                          AND e.status IN ('pending_review', 'pending_approval', 'ai_evaluation_failed');
                    """, reviewer, active_workspace, exec_id, body.reason.strip() if body.reason else None)
                    if res == "UPDATE 0":
                        failed.append({"execution_id": exec_id, "error": "Not pending review or not found"})
                    else:
                        processed.append({"status": "rejected", "execution_id": exec_id})
            except HTTPException as exc:
                failed.append({"execution_id": exec_id, "error": exc.detail})
            except Exception as exc:
                failed.append({"execution_id": exec_id, "error": str(exc)})

    return {"ok": True, "processed": processed, "failed": failed}


@router.post("/workflows/executions/{execution_id}/retry")
async def retry_execution_dispatch(execution_id: int, request: Request):
    active_workspace = workspace_id(request)
    async with request.app.state.pool.acquire() as conn:
        ex = await conn.fetchrow("""
            SELECT e.*, w.action_url, w.action_type, w.action_config, w.outbound_signing_secret, w.webhook_secret, w.name AS workflow_name
            FROM workflow_executions e
            JOIN workflows w ON e.workflow_id = w.id
            WHERE e.id = $1 AND w.workspace_id = $2
        """, execution_id, active_workspace)
        if not ex:
            raise HTTPException(status_code=404, detail="Execution not found")
        if "failed" not in ex["status"] and ex["status"] != "dispatching":
            raise HTTPException(status_code=400, detail="Only failed or interrupted executions can be retried.")
        action_type = ex["action_type"] or "email"
        if not ex["action_url"] and action_type not in {"resend", "smtp"}:
            raise HTTPException(status_code=400, detail="Workflow does not have an action delivery channel configured.")

        decision = json.loads(ex["decision_output"]) if isinstance(ex["decision_output"], str) else ex["decision_output"]
        trigger_payload = json.loads(ex["trigger_payload"]) if isinstance(ex["trigger_payload"], str) else ex["trigger_payload"]
        action_cfg = json.loads(ex["action_config"]) if isinstance(ex["action_config"], str) else (ex["action_config"] or {})
        outbound_secret = ex["outbound_signing_secret"] or ex["webhook_secret"]

        try:
            await dispatch_action(
                ex["action_url"], ex["workflow_id"], ex["workflow_name"],
                decision, trigger_payload, execution_id,
                action_type=action_type, outbound_secret=outbound_secret, action_config=action_cfg,
            )
            new_status = "approved" if ex["reviewed_at"] else "auto_executed"
            if isinstance(decision, dict) and "error" in decision:
                decision.pop("error", None)
            await conn.execute("UPDATE workflow_executions SET status = $1, decision_output = $2::jsonb WHERE id = $3", new_status, json.dumps(decision), execution_id)
            return {"status": new_status, "execution_id": execution_id, "message": "Action dispatched successfully."}
        except Exception as error:
            print(f"[RETRY DISPATCH ERROR] execution={execution_id}: {error}")
            new_status = "approved_dispatch_failed" if ex["reviewed_at"] else "automatic_dispatch_failed"
            if isinstance(decision, dict):
                decision["error"] = str(error)
            await conn.execute("UPDATE workflow_executions SET status = $1, decision_output = $2::jsonb WHERE id = $3", new_status, json.dumps(decision), execution_id)
            raise HTTPException(status_code=502, detail=f"Retry dispatch failed: {str(error)}")
