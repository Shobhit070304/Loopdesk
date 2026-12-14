"""Email-only Resend setup and customer conversation endpoints."""

import json
import re
from datetime import datetime, timezone
from typing import Optional

from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel, Field, SecretStr

from core.config import (
    FREE_MAX_DOCUMENTS,
    FREE_MAX_WORKFLOWS,
    FREE_MONTHLY_CUSTOMER_EMAILS,
    FREE_MONTHLY_POLICY_QUESTIONS,
    MAX_UPLOAD_BYTES,
)
from core.secrets import encrypt_secret
from core.sql import query
from core.security import workspace_id
from services.resend import ResendClient

router = APIRouter(tags=["Email"])
EMAIL_RE = re.compile(r"^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$")


class EmailConnectionRequest(BaseModel):
    api_key: Optional[SecretStr] = Field(None, min_length=20, max_length=500)
    inbound_address: str = Field(..., min_length=6, max_length=254)
    from_address: str = Field(..., min_length=6, max_length=254)
    from_name: str = Field("Support", min_length=1, max_length=80)


def _normalize_email(value: str) -> str:
    email = value.strip().lower()
    if not EMAIL_RE.fullmatch(email):
        raise HTTPException(status_code=422, detail="Enter a valid email address.")
    return email


@router.get("/email/settings")
async def get_email_settings(request: Request):
    workspace = workspace_id(request)
    async with request.app.state.pool.acquire() as conn:
        row = await conn.fetchrow(query("email.get_email_settings_summary"), workspace)
    if not row:
        return {"connected": False, "inbound_address": None, "from_address": None, "from_name": "Support"}
    return {"connected": bool(row["enabled"]), **dict(row)}


@router.put("/email/settings")
async def save_email_settings(request: Request, body: EmailConnectionRequest):
    workspace = workspace_id(request)
    inbound_address = _normalize_email(body.inbound_address)
    from_address = _normalize_email(body.from_address)
    api_key = body.api_key.get_secret_value().strip() if body.api_key else ""
    if not api_key:
        async with request.app.state.pool.acquire() as conn:
            existing = await conn.fetchrow(query("email.get_email_connection"), workspace)
        if existing:
            from core.secrets import decrypt_secret
            api_key = decrypt_secret(existing["api_key_ciphertext"])
    if not api_key:
        raise HTTPException(status_code=422, detail="Enter your Resend API key to connect the inbox.")
    async with request.app.state.pool.acquire() as conn:
        if not await conn.fetchval(query("workflows.count_workspace_workflows"), workspace):
            raise HTTPException(status_code=409, detail="Create your email workflow before connecting the Resend inbox.")
    resend = ResendClient(api_key)

    # Check inbox access and sender configuration before storing the credential.
    await resend.inbox_id_for_address(inbound_address)
    await resend.validate_sender_domain(from_address)
    ciphertext = encrypt_secret(api_key)
    async with request.app.state.pool.acquire() as conn:
        await conn.execute(
            query("email.save_email_connection"), workspace, ciphertext,
            inbound_address, from_address, body.from_name.strip(),
        )
    return {"ok": True, "message": "Resend is connected. New email is checked every 30 seconds."}


@router.delete("/email/settings")
async def disconnect_email(request: Request):
    workspace = workspace_id(request)
    async with request.app.state.pool.acquire() as conn:
        await conn.execute(query("email.remove_email_connection"), workspace)
    return {"ok": True}


@router.post("/email/sync")
async def sync_email_now(request: Request):
    from services.email_ingest import sync_workspace
    workspace = workspace_id(request)
    async with request.app.state.pool.acquire() as conn:
        connection = await conn.fetchrow(query("email.get_polling_connection"), workspace)
    if not connection:
        raise HTTPException(status_code=409, detail="Connect a Resend inbox in Profile before syncing email.")
    await sync_workspace(request.app, dict(connection))
    return {"ok": True, "message": "Inbox sync completed."}


@router.get("/customer-emails")
async def list_customer_emails(request: Request, limit: int = 100, offset: int = 0):
    workspace = workspace_id(request)
    async with request.app.state.pool.acquire() as conn:
        rows = await conn.fetch(query("email.list_customer_emails"), workspace, max(1, min(limit, 200)), max(0, offset))
    result = []
    for row in rows:
        decision = row["decision_output"] or {}
        if isinstance(decision, str):
            decision = json.loads(decision)
        result.append({
            "id": row["id"], "email_id": row["resend_email_id"],
            "from": row["customer_email"], "subject": row["subject"],
            "message": row["message_text"], "status": row["status"],
            "received_at": row["received_at"].isoformat(),
            "decision": decision, "reviewed_at": row["reviewed_at"].isoformat() if row["reviewed_at"] else None,
            "reviewed_by": row["reviewed_by"],
        })
    return result


@router.get("/account/usage")
async def get_account_usage(request: Request):
    workspace = workspace_id(request)
    async with request.app.state.pool.acquire() as conn:
        row = await conn.fetchrow(query("email.get_free_tier_usage"), workspace)
    values = {key: int(row[key] or 0) for key in row.keys()}
    return {
        "plan": "Free",
        "period": datetime.now(timezone.utc).strftime("%B %Y"),
        "usage": values,
        "limits": {
            "documents": FREE_MAX_DOCUMENTS,
            "workflows": FREE_MAX_WORKFLOWS,
            "customer_emails": FREE_MONTHLY_CUSTOMER_EMAILS,
            "policy_questions": FREE_MONTHLY_POLICY_QUESTIONS,
            "file_size_bytes": MAX_UPLOAD_BYTES,
        },
        "email_connected": bool(await _email_is_connected(request, workspace)),
    }


async def _email_is_connected(request: Request, workspace: str) -> bool:
    async with request.app.state.pool.acquire() as conn:
        return bool(await conn.fetchval(query("email.email_connection_exists"), workspace))
