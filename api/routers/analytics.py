from fastapi import APIRouter, Request

from core.security import workspace_id
from core.sql import query

router = APIRouter(tags=["Analytics"])


@router.get("/analytics")
async def get_analytics_metrics(request: Request):
    workspace = workspace_id(request)
    async with request.app.state.pool.acquire() as conn:
        row = await conn.fetchrow(query("analytics.count_workspace_dashboard_metrics"), workspace)
        activity = await conn.fetch(query("analytics.list_recent_email_activity"), workspace)
    return {
        "summary": {key: int(row[key] or 0) for key in row.keys()},
        "recent_email_activity": [
            {"date": entry["day"].isoformat(), "count": int(entry["count"])} for entry in activity
        ],
    }
