"""Resend REST client. Inbound mail is fetched by polling; no webhook is used."""

import httpx
from fastapi import HTTPException
from datetime import datetime, timedelta
from urllib.parse import quote

BASE_URL = "https://api.resend.com"


class ResendClient:
    def __init__(self, api_key: str):
        if not api_key.startswith("re_"):
            raise ValueError("Enter a valid Resend API key.")
        self.api_key = api_key

    async def inbox_id_for_address(self, inbox_address: str) -> str:
        """Resolve a Resend inbox email to the UUID required by thread endpoints."""
        payload = await self.request("GET", "/inboxes", params={"limit": 100})
        inbox = next(
            (item for item in payload.get("data", [])
             if str(item.get("email_address", "")).lower() == inbox_address.lower()),
            None,
        )
        if not inbox:
            raise HTTPException(status_code=422, detail="That address is not an inbox in this Resend account.")
        return str(inbox["id"])

    async def validate_sender_domain(self, sender_address: str) -> None:
        """Require the sender's domain to be verified before the app can reply."""
        payload = await self.request("GET", "/domains", params={"limit": 100})
        sender_domain = sender_address.rsplit("@", 1)[-1].lower()
        verified = any(
            str(domain.get("name", "")).lower() == sender_domain
            and str(domain.get("status", "")).lower() == "verified"
            for domain in payload.get("data", [])
        )
        if not verified:
            raise HTTPException(status_code=422, detail="Verify the sender email domain in Resend before connecting it.")

    async def request(self, method: str, path: str, *, params=None, json_body=None, idempotency_key=None):
        headers = {"Authorization": f"Bearer {self.api_key}", "Content-Type": "application/json"}
        if idempotency_key:
            headers["Idempotency-Key"] = idempotency_key[:256]
        try:
            async with httpx.AsyncClient(timeout=15.0) as client:
                response = await client.request(method, f"{BASE_URL}{path}", headers=headers, params=params, json=json_body)
            if response.is_error:
                detail = "Resend rejected the request. Check the API key, inbox address, and sending domain."
                try:
                    detail = response.json().get("message") or response.json().get("name") or detail
                except ValueError:
                    pass
                raise HTTPException(status_code=502, detail=detail)
            return response.json() if response.content else {}
        except httpx.TimeoutException as error:
            raise HTTPException(status_code=504, detail="Resend did not respond in time. Please retry.") from error
        except httpx.RequestError as error:
            raise HTTPException(status_code=502, detail="Could not reach Resend. Please check the connection and retry.") from error

    async def received_emails(self, inbox_address: str, since=None):
        # Thread endpoints require Resend's inbox UUID, not its email address.
        inbox_id = await self.inbox_id_for_address(inbox_address)
        inbox_path = quote(inbox_id, safe="")
        messages = []
        cursor = None
        cutoff = since - timedelta(minutes=2) if since else None
        while True:
            params = {"folders": "inbox", "limit": 100}
            if cursor:
                params["after"] = cursor
            payload = await self.request("GET", f"/inboxes/{inbox_path}/threads", params=params)
            threads = payload.get("data", [])
            older_thread_found = False
            for thread in threads:
                thread_id = thread.get("id")
                received_at = thread.get("received_at")
                if cutoff and received_at:
                    try:
                        thread_time = datetime.fromisoformat(received_at.replace("Z", "+00:00"))
                        if thread_time <= cutoff:
                            older_thread_found = True
                            break
                    except ValueError:
                        pass
                if not thread_id:
                    continue
                thread_path = f"/inboxes/{inbox_path}/threads/{quote(str(thread_id), safe='')}/emails"
                thread_messages = await self.request("GET", thread_path, params={"limit": 100})
                messages.extend(
                    {**email, "thread_id": thread_id, "inbox_id": inbox_id}
                    for email in thread_messages.get("data", [])
                    if email.get("direction") == "inbound"
                )
            if older_thread_found or not payload.get("has_more") or not threads:
                break
            cursor = threads[-1].get("id")
        return sorted(messages, key=lambda item: item.get("received_at", ""))

    async def send_reply(self, recipient: str, from_address: str, from_name: str, subject: str,
                         message: str, in_reply_to: str | None, idempotency_key: str):
        from .email_templates import customer_reply_html
        safe_name = " ".join(from_name.split())[:80] or "Support"
        safe_subject = " ".join(subject.split())[:998] or "Customer support"
        headers = {"In-Reply-To": in_reply_to, "References": in_reply_to} if in_reply_to else None
        body = {
            "from": f"{safe_name} <{from_address}>",
            "to": [recipient],
            "subject": safe_subject if safe_subject.lower().startswith("re:") else f"Re: {safe_subject}",
            "html": customer_reply_html(message, safe_name),
            "text": message,
        }
        if headers:
            body["headers"] = headers
        return await self.request("POST", "/emails", json_body=body, idempotency_key=idempotency_key)
