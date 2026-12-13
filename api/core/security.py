import json
import time
import secrets
import asyncio
import base64
import hmac
import hashlib
import ipaddress
import socket
from urllib.parse import urlsplit
from typing import Any, Dict, Optional
import httpx
from fastapi import HTTPException, Request
from google.oauth2 import id_token as google_id_token
from google.auth.transport import requests as google_requests
from core.config import AUTH_SECRET, IS_PRODUCTION


def workspace_id(request: Request) -> str:
    """Extracts authenticated account ID (user sub) from request state."""
    claims = getattr(request.state, "user", None) or {}
    value = claims.get("workspace_id") or claims.get("sub")
    if not value:
        raise HTTPException(status_code=401, detail="A signed-in account is required.")
    return str(value)


def user_sub(request: Request) -> str:
    claims = getattr(request.state, "user", None) or {}
    value = claims.get("sub")
    if not value:
        raise HTTPException(status_code=401, detail="A signed-in user is required.")
    return str(value)


def hash_password(password: str) -> str:
    salt = secrets.token_hex(16)
    derived = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt.encode("utf-8"), 120_000)
    return f"pbkdf2_sha256$120000${salt}${derived.hex()}"


def verify_password(password: str, stored_hash: Optional[str]) -> bool:
    if not stored_hash or "$" not in stored_hash:
        return False
    try:
        scheme, iters_str, salt, expected_hex = stored_hash.split("$", 3)
        if scheme != "pbkdf2_sha256":
            return False
        iters = int(iters_str)
        derived = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt.encode("utf-8"), iters)
        return hmac.compare_digest(derived.hex(), expected_hex)
    except Exception:
        return False


def create_session_token(user: Dict[str, Any], secret: Optional[str] = None) -> str:
    """Generates an HMAC-SHA256 signed session cookie token with a unique jti."""
    active_secret = secret or AUTH_SECRET
    payload_data = {
        **user,
        "jti": user.get("jti") or secrets.token_hex(12),
        "exp": int(time.time()) + 60 * 60 * 24 * 7,
    }
    payload = base64.urlsafe_b64encode(
        json.dumps(payload_data, separators=(",", ":"), ensure_ascii=False).encode()
    ).decode().rstrip("=")
    signature = hmac.new(active_secret.encode(), payload.encode(), hashlib.sha256).digest()
    encoded_signature = base64.urlsafe_b64encode(signature).decode().rstrip("=")
    return f"{payload}.{encoded_signature}"


async def verify_token_claims(token: str, client_id: str) -> Dict[str, Any]:
    """Verifies Google ID token cryptographically, with fallback to Google tokeninfo."""
    try:
        idinfo = google_id_token.verify_oauth2_token(
            token,
            google_requests.Request(),
            client_id,
            clock_skew_in_seconds=10,
        )
        return idinfo
    except Exception as local_err:
        print(f"[AUTH WARNING] Local Google token validation failed: {type(local_err).__name__}. Falling back to tokeninfo...")

    try:
        async with httpx.AsyncClient(timeout=10.0) as http_client:
            res = await http_client.get(
                "https://oauth2.googleapis.com/tokeninfo",
                params={"id_token": token}
            )
            if res.status_code == 200:
                claims = res.json()
                aud = claims.get("aud")
                if aud != client_id:
                    raise ValueError(f"Token audience mismatch: got {aud}, expected {client_id}")
                iss = claims.get("iss", "")
                if iss not in ("accounts.google.com", "https://accounts.google.com"):
                    raise ValueError(f"Invalid token issuer: {iss}")
                return claims
            else:
                raise ValueError(f"Google tokeninfo rejected token with status {res.status_code}")
    except Exception as remote_err:
        raise ValueError(f"Google token verification failed: {remote_err}")


def validate_action_url_syntax(value: str) -> str:
    """Validates destination action URLs for syntax, protocol, and absence of credentials."""
    parsed = urlsplit(value)
    if parsed.scheme not in {"https", "http"} or not parsed.hostname or parsed.username or parsed.password:
        raise HTTPException(
            status_code=422,
            detail="Action destinations must be valid public HTTP(S) URLs without embedded credentials."
        )
    if parsed.scheme != "https" and IS_PRODUCTION:
        raise HTTPException(status_code=422, detail="Production action destinations must use HTTPS.")
    host = parsed.hostname.lower().rstrip(".")
    if IS_PRODUCTION:
        if host in {"localhost", "localhost.localdomain"} or host.endswith((".localhost", ".local", ".internal", ".test")):
            raise HTTPException(status_code=422, detail="Private or local action destinations are not allowed in production.")
        try:
            ip = ipaddress.ip_address(host)
            if not ip.is_global:
                raise HTTPException(status_code=422, detail="Private or reserved action destinations are not allowed in production.")
        except ValueError:
            pass
    return value


async def validate_action_url_destination(value: str) -> str:
    """Guards against SSRF attacks by resolving DNS and verifying non-private IP addresses."""
    value = validate_action_url_syntax(value)
    if not IS_PRODUCTION:
        return value
    host = urlsplit(value).hostname or ""
    try:
        resolved = await asyncio.wait_for(
            asyncio.to_thread(socket.getaddrinfo, host, None, 0, socket.SOCK_STREAM),
            timeout=4
        )
    except Exception:
        raise HTTPException(status_code=422, detail="Action destination could not be resolved to a public address.")
    addresses = {entry[4][0] for entry in resolved}
    if not addresses or any(not ipaddress.ip_address(address).is_global for address in addresses):
        raise HTTPException(status_code=422, detail="Action destination resolves to a private or reserved address.")
    return value
