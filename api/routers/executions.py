import json
from datetime import datetime, timezone
from typing import Optional

from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel

from core.security import workspace_id
from core.secrets import decrypt_secret
from core.sql import query
from services.resend import ResendClient

router = APIRouter(tags=["Email Reviews"])


class ExecutionApproveRequest(BaseModel):
    edited_message: Optional[str] = None


def _json(value):
    return json.loads(value) if isinstance(value, str) else (value or {})


async def _send_email_reply(request: Request, execution: dict, decision: dict) -> None:
    workspace = execution["workspace_id"]
    async with request.app.state.pool.acquire() as conn:
        connection = await conn.fetchrow(query("email.get_email_connection"), workspace)
        inbound = await conn.fetchrow(query("email.get_customer_email"), execution["inbound_email_id"])
    if not connection or not inbound:
        raise HTTPException(status_code=409, detail="The connected Resend inbox or original email is unavailable. Check Profile email settings.")
    message = (decision.get("action_payload") or {}).get("message", "").strip()
    if not message:
        raise HTTPException(status_code=422, detail="There is no reply text to send.")
    resend = ResendClient(decrypt_secret(connection["api_key_ciphertext"]))
    await resend.send_reply(
        execution["customer_email"], connection["from_address"], connection["from_name"],
        inbound["subject"], message, inbound["message_id"], f"loopdesk-execution-{execution['id']}",
    )


@router.get("/workflow-executions")
async def list_workflow_executions(request: Request, limit: int = 100, offset: int = 0):
    workspace = workspace_id(request)
    async with request.app.state.pool.acquire() as conn:
        rows = await conn.fetch(query("email.list_customer_executions"), workspace, max(1, min(limit, 200)), max(0, offset))
    return [{
        "id": row["id"], "workflow_id": row["workflow_id"], "workflow_name": row["workflow_name"],
        "trigger_payload": _json(row["trigger_payload"]), "decision_output": _json(row["decision_output"]),
        "status": row["status"], "source": row["source"],
        "executed_at": row["executed_at"].isoformat() if row["executed_at"] else None,
        "reviewed_at": row["reviewed_at"].isoformat() if row["reviewed_at"] else None,
        "reviewed_by": row["reviewed_by"], "customer_email": row["customer_email"],
        "has_action": row["has_action"],
    } for row in rows]


@router.post("/workflows/executions/{execution_id}/approve")
async def approve_execution(execution_id: int, request: Request, body: ExecutionApproveRequest):
    workspace = workspace_id(request)
    user = getattr(request.state, "user", {}) or {}
    reviewer = user.get("email") or user.get("name") or "Workspace user"
    async with request.app.state.pool.acquire() as conn:
        async with conn.transaction():
            execution = await conn.fetchrow(query("email.lock_inbound_execution_for_review"), execution_id, workspace)
            if not execution:
                raise HTTPException(status_code=404, detail="Email request not found.")
            if execution["status"] != "pending_review":
                raise HTTPException(status_code=409, detail="This email has already been reviewed.")
            decision = _json(execution["decision_output"])
            decision.setdefault("action_payload", {})["message"] = body.edited_message if body.edited_message is not None else decision.get("action_payload", {}).get("message", "")
            await conn.execute(query("email.update_email_execution_status"), "dispatching", json.dumps(decision), None, None, execution_id, workspace)
    try:
        await _send_email_reply(request, dict(execution), decision)
        status = "approved"
        error = None
    except HTTPException as exc:
        status = "approved_dispatch_failed"
        error = exc.detail
    except Exception as exc:
        status = "approved_dispatch_failed"
        error = "Could not send this reply through Resend. Please check email settings and retry."
        print(f"[EMAIL APPROVAL] execution={execution_id}: {type(exc).__name__}: {exc}")
    if error:
        decision["error"] = error
    else:
        decision.pop("error", None)
    async with request.app.state.pool.acquire() as conn:
        async with conn.transaction():
            await conn.execute(query("email.update_email_execution_status"), status, json.dumps(decision), datetime.now(timezone.utc), reviewer, execution_id, workspace)
            await conn.execute(query("email.update_customer_email_by_resend_id"), status, execution_id, True, execution["inbound_email_id"], workspace)
    return {"status": status, "execution_id": execution_id}


@router.post("/workflows/executions/{execution_id}/reject")
async def reject_execution(execution_id: int, request: Request):
    workspace = workspace_id(request)
    user = getattr(request.state, "user", {}) or {}
    reviewer = user.get("email") or user.get("name") or "Workspace user"
    async with request.app.state.pool.acquire() as conn:
        result = await conn.execute(query("email.reject_inbound_execution"), reviewer, execution_id, workspace)
        if result == "UPDATE 0":
            exists = await conn.fetchval(query("email.execution_exists"), execution_id, workspace)
            raise HTTPException(status_code=409 if exists else 404, detail="This email has already been reviewed." if exists else "Email request not found.")
        inbound_email_id = await conn.fetchval(query("email.get_inbound_email_id_for_execution"), execution_id, workspace)
        if inbound_email_id:
            await conn.execute(query("email.update_customer_email_by_resend_id"), "rejected", execution_id, True, inbound_email_id, workspace)
    return {"status": "rejected", "execution_id": execution_id}


@router.post("/workflows/executions/{execution_id}/retry")
async def retry_execution_dispatch(execution_id: int, request: Request):
    workspace = workspace_id(request)
    async with request.app.state.pool.acquire() as conn:
        execution = await conn.fetchrow(query("email.get_execution_for_retry"), execution_id, workspace)
    if not execution:
        raise HTTPException(status_code=404, detail="Email request not found.")
    if execution["status"] not in {"approved_dispatch_failed", "automatic_dispatch_failed", "dispatching"}:
        raise HTTPException(status_code=409, detail="Only failed email sends can be retried.")
    decision = _json(execution["decision_output"])
    try:
        await _send_email_reply(request, dict(execution), decision)
    except Exception as error:
        raise HTTPException(status_code=502, detail="Resend could not send this reply. Check email settings and retry.") from error
    decision.pop("error", None)
    status = "approved" if execution["reviewed_at"] else "auto_executed"
    async with request.app.state.pool.acquire() as conn:
        async with conn.transaction():
            await conn.execute(query("email.update_email_execution_status"), status, json.dumps(decision), execution["reviewed_at"], None, execution_id, workspace)
            await conn.execute(query("email.update_customer_email_by_resend_id"), status, execution_id, True, execution["inbound_email_id"], workspace)
    return {"status": status, "execution_id": execution_id}
