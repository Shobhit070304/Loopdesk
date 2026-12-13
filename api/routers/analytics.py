from datetime import datetime, timedelta, timezone
from typing import Optional
from fastapi import APIRouter, Request
from core.config import EMBEDDING_MODEL, GROQ_MODEL, LLM_MODEL
from core.security import workspace_id

router = APIRouter(tags=["Analytics"])


@router.get("/analytics")
async def get_analytics_metrics(
    request: Request,
    days: int = 7,
    workflow_id: Optional[int] = None,
):
    """
    Analytics & Cost-Savings Telemetry:
    Computes real cache hit rates, measured latencies, token economics,
    Copilot feedback, and workflow resolution ratios across the workspace.
    """
    active_workspace = workspace_id(request)
    safe_days = max(1, min(int(days or 7), 90))
    since_dt = datetime.now(timezone.utc) - timedelta(days=safe_days)

    async with request.app.state.pool.acquire() as conn:
        # 1. Status breakdown across workflow executions
        if workflow_id is not None:
            exec_rows = await conn.fetch(
                """
                SELECT e.status, COUNT(*) as cnt
                FROM workflow_executions e
                JOIN workflows w ON w.id = e.workflow_id
                WHERE w.workspace_id = $1
                  AND e.executed_at >= $2
                  AND e.workflow_id = $3
                GROUP BY e.status;
                """,
                active_workspace, since_dt, workflow_id,
            )
        else:
            exec_rows = await conn.fetch(
                """
                SELECT e.status, COUNT(*) as cnt
                FROM workflow_executions e
                JOIN workflows w ON w.id = e.workflow_id
                WHERE w.workspace_id = $1
                  AND e.executed_at >= $2
                GROUP BY e.status;
                """,
                active_workspace, since_dt,
            )

        status_counts = {row["status"]: int(row["cnt"]) for row in exec_rows}
        total_runs = sum(status_counts.values())

        approved_count = status_counts.get("approved", 0) + status_counts.get("executed", 0)
        auto_executed_count = status_counts.get("auto_executed", 0) + status_counts.get("auto_completed", 0)
        rejected_count = status_counts.get("rejected", 0)
        pending_count = status_counts.get("pending_review", 0) + status_counts.get("pending_approval", 0)
        failed_count = sum(v for k, v in status_counts.items() if "failed" in k or "invalid" in k)

        # 2. Documents, Chunks & Workflows
        doc_count = await conn.fetchval(
            "SELECT COUNT(*) FROM knowledge_documents WHERE workspace_id = $1",
            active_workspace,
        ) or 0
        chunk_count = await conn.fetchval(
            "SELECT COUNT(*) FROM documents WHERE workspace_id = $1",
            active_workspace,
        ) or 0
        workflow_rows = await conn.fetch(
            "SELECT id, name FROM workflows WHERE workspace_id = $1 ORDER BY created_at DESC",
            active_workspace,
        )
        workflows_list = [{"id": r["id"], "name": r["name"]} for r in workflow_rows]
        workflow_count = len(workflows_list)

        # 3. Complete daily activity timeline (including zero-run days)
        if workflow_id is not None:
            timeline_rows = await conn.fetch(
                """
                SELECT TO_CHAR(e.executed_at AT TIME ZONE 'UTC', 'YYYY-MM-DD') as day, COUNT(*) as cnt
                FROM workflow_executions e
                JOIN workflows w ON w.id = e.workflow_id
                WHERE w.workspace_id = $1
                  AND e.executed_at >= $2
                  AND e.workflow_id = $3
                GROUP BY day
                ORDER BY day ASC;
                """,
                active_workspace, since_dt, workflow_id,
            )
        else:
            timeline_rows = await conn.fetch(
                """
                SELECT TO_CHAR(e.executed_at AT TIME ZONE 'UTC', 'YYYY-MM-DD') as day, COUNT(*) as cnt
                FROM workflow_executions e
                JOIN workflows w ON w.id = e.workflow_id
                WHERE w.workspace_id = $1
                  AND e.executed_at >= $2
                GROUP BY day
                ORDER BY day ASC;
                """,
                active_workspace, since_dt,
            )

        counts_by_day = {row["day"]: int(row["cnt"]) for row in timeline_rows}
        today_utc = datetime.now(timezone.utc).date()
        daily_activity = []
        for offset in range(safe_days - 1, -1, -1):
            day_str = (today_utc - timedelta(days=offset)).isoformat()
            daily_activity.append({"date": day_str, "count": counts_by_day.get(day_str, 0)})

        # 4. Real Telemetry Events (Cache hits, LLM calls, measured latencies & tokens)
        if workflow_id is not None:
            tel_rows = await conn.fetch(
                """
                SELECT cache_tier,
                       event_type,
                       COUNT(*) AS cnt,
                       AVG(latency_ms) AS avg_latency,
                       COALESCE(SUM(prompt_tokens), 0) AS sum_prompt_tokens,
                       COALESCE(SUM(completion_tokens), 0) AS sum_completion_tokens,
                       COALESCE(SUM(estimated_cost_usd), 0) AS sum_cost_usd
                FROM telemetry_events
                WHERE workspace_id = $1
                  AND created_at >= $2
                  AND workflow_id = $3
                GROUP BY cache_tier, event_type;
                """,
                active_workspace, since_dt, workflow_id,
            )
        else:
            tel_rows = await conn.fetch(
                """
                SELECT cache_tier,
                       event_type,
                       COUNT(*) AS cnt,
                       AVG(latency_ms) AS avg_latency,
                       COALESCE(SUM(prompt_tokens), 0) AS sum_prompt_tokens,
                       COALESCE(SUM(completion_tokens), 0) AS sum_completion_tokens,
                       COALESCE(SUM(estimated_cost_usd), 0) AS sum_cost_usd
                FROM telemetry_events
                WHERE workspace_id = $1
                  AND created_at >= $2
                GROUP BY cache_tier, event_type;
                """,
                active_workspace, since_dt,
            )

        # 5. Copilot Feedback stats
        feedback_row = await conn.fetchrow(
            """
            SELECT
                COUNT(*) FILTER (WHERE m.feedback = 1) AS helpful,
                COUNT(*) FILTER (WHERE m.feedback = -1) AS unhelpful
            FROM copilot_messages m
            JOIN copilot_conversations c ON c.id = m.conversation_id
            WHERE c.workspace_id = $1 AND m.created_at >= $2
            """,
            active_workspace, since_dt,
        )

    cache_hits_l1 = 0
    cache_hits_l2 = 0
    llm_calls = 0
    copilot_queries = 0
    workflow_telemetry_runs = 0
    cache_latency_weighted = 0.0
    llm_latency_weighted = 0.0
    total_prompt_tokens = 0
    total_completion_tokens = 0
    total_llm_cost_usd = 0.0

    for row in tel_rows:
        tier = row["cache_tier"]
        etype = row["event_type"]
        cnt = int(row["cnt"] or 0)
        avg_lat = float(row["avg_latency"] or 0.0)
        if etype == "ask":
            copilot_queries += cnt
        elif etype == "workflow":
            workflow_telemetry_runs += cnt

        if tier == "l1":
            cache_hits_l1 += cnt
            cache_latency_weighted += avg_lat * cnt
        elif tier == "l2":
            cache_hits_l2 += cnt
            cache_latency_weighted += avg_lat * cnt
        elif tier == "miss":
            llm_calls += cnt
            llm_latency_weighted += avg_lat * cnt
            total_prompt_tokens += int(row["sum_prompt_tokens"] or 0)
            total_completion_tokens += int(row["sum_completion_tokens"] or 0)
            total_llm_cost_usd += float(row["sum_cost_usd"] or 0.0)

    total_cache_hits = cache_hits_l1 + cache_hits_l2
    total_queries = total_cache_hits + llm_calls

    hit_rate_pct = round((total_cache_hits / total_queries * 100), 1) if total_queries > 0 else 0.0

    avg_cache_latency_ms = round(cache_latency_weighted / total_cache_hits, 1) if total_cache_hits > 0 else 0.0
    avg_llm_latency_ms = round(llm_latency_weighted / llm_calls, 1) if llm_calls > 0 else 0.0
    latency_reduction_pct = (
        round(max(0.0, (1.0 - (avg_cache_latency_ms / avg_llm_latency_ms)) * 100), 1)
        if total_cache_hits > 0 and avg_llm_latency_ms > 0
        else 0.0
    )

    total_tokens_used = total_prompt_tokens + total_completion_tokens
    avg_tokens_per_llm_call = (total_tokens_used / llm_calls) if llm_calls > 0 else 0.0
    avg_cost_per_llm_call = (total_llm_cost_usd / llm_calls) if llm_calls > 0 else 0.0

    estimated_tokens_saved = round(total_cache_hits * avg_tokens_per_llm_call) if total_cache_hits > 0 else 0
    estimated_dollars_saved = round(total_cache_hits * avg_cost_per_llm_call, 4) if total_cache_hits > 0 else 0.0

    automation_rate_pct = round((auto_executed_count / total_runs * 100), 1) if total_runs > 0 else 0.0

    helpful_count = int((feedback_row["helpful"] if feedback_row else 0) or 0)
    unhelpful_count = int((feedback_row["unhelpful"] if feedback_row else 0) or 0)
    total_feedback = helpful_count + unhelpful_count
    satisfaction_pct = round((helpful_count / total_feedback) * 100, 1) if total_feedback > 0 else None

    return {
        "filters": {
            "days": safe_days,
            "workflow_id": workflow_id,
        },
        "workflows": workflows_list,
        "models": {
            "llm_model": LLM_MODEL,
            "groq_model": GROQ_MODEL,
            "embedding_model": EMBEDDING_MODEL,
        },
        "summary": {
            "total_runs": total_runs,
            "workflows_count": workflow_count,
            "documents_indexed": doc_count,
            "chunks_stored": chunk_count,
            "automation_rate_pct": automation_rate_pct,
        },
        "resolution": {
            "auto_executed": auto_executed_count,
            "approved": approved_count,
            "rejected": rejected_count,
            "pending_review": pending_count,
            "failed": failed_count,
        },
        "performance": {
            "cache_hit_rate_pct": hit_rate_pct,
            "cache_hits_l1": cache_hits_l1,
            "cache_hits_l2_semantic": cache_hits_l2,
            "llm_calls": llm_calls,
            "copilot_queries": copilot_queries,
            "workflow_telemetry_runs": workflow_telemetry_runs,
            "avg_cache_latency_ms": avg_cache_latency_ms,
            "avg_llm_latency_ms": avg_llm_latency_ms,
            "latency_reduction_pct": latency_reduction_pct,
            "total_tokens_used": total_tokens_used,
            "total_llm_cost_usd": round(total_llm_cost_usd, 4),
            "estimated_tokens_saved": estimated_tokens_saved,
            "estimated_dollars_saved": estimated_dollars_saved,
        },
        "feedback": {
            "helpful": helpful_count,
            "unhelpful": unhelpful_count,
            "satisfaction_pct": satisfaction_pct,
        },
        "timeline": daily_activity,
    }
