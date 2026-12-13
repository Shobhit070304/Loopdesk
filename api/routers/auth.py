import os
import time
import secrets
from datetime import datetime, timezone
from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel, Field
from core.config import AUTH_SECRET, GOOGLE_CLIENT_ID
from core.security import (
    create_session_token,
    hash_password,
    user_sub as get_user_sub,
    verify_password,
    verify_token_claims,
)

router = APIRouter(tags=["Authentication"])


class GoogleTokenRequest(BaseModel):
    id_token: str = Field(..., min_length=50, max_length=10_000)


class RegisterRequest(BaseModel):
    email: str = Field(..., min_length=5, max_length=255)
    password: str = Field(..., min_length=8, max_length=128)
    name: str = Field(..., min_length=2, max_length=100)


class LoginRequest(BaseModel):
    email: str = Field(..., min_length=5, max_length=255)
    password: str = Field(..., min_length=1, max_length=128)


class ProfileUpdateRequest(BaseModel):
    name: str = Field(..., min_length=2, max_length=100)


@router.get("/health")
async def health():
    return {"status": "ok", "service": "loopdesk-api"}


@router.get("/ready")
async def readiness(request: Request):
    app = request.app
    if not getattr(app.state, "pool", None):
        raise HTTPException(status_code=503, detail="Database pool is not ready")
    try:
        async with app.state.pool.acquire() as conn:
            await conn.fetchval("SELECT 1")
    except Exception as e:
        raise HTTPException(status_code=503, detail=f"Database readiness probe failed: {e}")
    return {"status": "ready"}


@router.post("/auth/register")
async def register_email_user(request: Request, body: RegisterRequest):
    auth_secret = os.getenv("AUTH_SECRET") or AUTH_SECRET
    if not auth_secret or len(auth_secret) < 32:
        raise HTTPException(status_code=503, detail="Authentication secret is not configured.")

    email = body.email.lower().strip()
    if "@" not in email or "." not in email.split("@")[-1]:
        raise HTTPException(status_code=422, detail="Please provide a valid email address.")
    name = body.name.strip()
    pw_hash = hash_password(body.password)
    sub = f"usr_{secrets.token_hex(12)}"

    async with request.app.state.pool.acquire() as conn:
        existing = await conn.fetchrow("SELECT id FROM users WHERE email = $1", email)
        if existing:
            raise HTTPException(status_code=409, detail="An account with this email already exists. Please sign in.")
        row = await conn.fetchrow(
            """
            INSERT INTO users (google_sub, user_sub, email, name, picture, password_hash, created_at, last_login_at)
            VALUES (NULL, $1, $2, $3, '', $4, NOW(), NOW())
            RETURNING id
            """,
            sub, email, name, pw_hash,
        )

    user_payload = {
        "id": str(row["id"]),
        "sub": sub,
        "workspace_id": sub,
        "email": email,
        "name": name,
    }
    token = create_session_token(user_payload, secret=auth_secret)
    return {"ok": True, "user": user_payload, "session_token": token}


@router.post("/auth/login")
async def login_email_user(request: Request, body: LoginRequest):
    auth_secret = os.getenv("AUTH_SECRET") or AUTH_SECRET
    if not auth_secret or len(auth_secret) < 32:
        raise HTTPException(status_code=503, detail="Authentication secret is not configured.")

    email = body.email.lower().strip()
    async with request.app.state.pool.acquire() as conn:
        row = await conn.fetchrow(
            """
            SELECT id, COALESCE(user_sub, google_sub) AS sub, email, name, picture, password_hash
            FROM users
            WHERE email = $1
            """,
            email,
        )
        if not row or not row["password_hash"] or not verify_password(body.password, row["password_hash"]):
            raise HTTPException(status_code=401, detail="Invalid email or password.")

        await conn.execute("UPDATE users SET last_login_at = NOW() WHERE id = $1", row["id"])
        sub = str(row["sub"])
        display_name = row["name"] or email.split("@")[0]

    user_payload = {
        "id": str(row["id"]),
        "sub": sub,
        "workspace_id": sub,
        "email": email,
        "name": display_name,
    }
    if row["picture"]:
        user_payload["picture"] = row["picture"]

    token = create_session_token(user_payload, secret=auth_secret)
    return {"ok": True, "user": user_payload, "session_token": token}


@router.post("/auth/google/verify")
async def verify_google_sign_in(request: Request, body: GoogleTokenRequest):
    auth_secret = os.getenv("AUTH_SECRET") or AUTH_SECRET
    google_client_id = os.getenv("AUTH_GOOGLE_ID") or GOOGLE_CLIENT_ID
    if not auth_secret or len(auth_secret) < 32 or not google_client_id:
        raise HTTPException(status_code=503, detail="Google authentication is not properly configured")

    try:
        claims = await verify_token_claims(body.id_token, google_client_id)
    except RuntimeError as e:
        raise HTTPException(status_code=503, detail=str(e))
    except Exception as e:
        print(f"[AUTH ERROR] Google token rejected: {type(e).__name__}")
        raise HTTPException(status_code=401, detail=f"Google ID token is invalid: {str(e)}")

    email_verified = claims.get("email_verified") in (True, "true", "True", 1)
    if not email_verified or not claims.get("sub") or not claims.get("email"):
        raise HTTPException(status_code=401, detail="A verified Google account is required")
    try:
        if int(claims.get("exp", 0)) <= int(time.time()):
            raise HTTPException(status_code=401, detail="Google ID token has expired")
    except (TypeError, ValueError):
        raise HTTPException(status_code=401, detail="Google ID token expiry is invalid")

    sub = str(claims["sub"])
    email = str(claims["email"]).lower().strip()
    name = str(claims.get("name") or email.split("@")[0]).strip()
    picture = str(claims.get("picture") or "").strip()

    try:
        async with request.app.state.pool.acquire() as conn:
            existing_by_email = await conn.fetchrow("SELECT id, google_sub, user_sub FROM users WHERE email = $1", email)
            if existing_by_email and existing_by_email["google_sub"] and existing_by_email["google_sub"] != sub:
                raise HTTPException(status_code=409, detail="This email is already linked to a different Google account.")
            if existing_by_email and not existing_by_email["google_sub"]:
                row = await conn.fetchrow(
                    """
                    UPDATE users
                    SET google_sub = $1,
                        name = COALESCE(NULLIF(name, ''), $2),
                        picture = COALESCE(NULLIF($3, ''), picture),
                        last_login_at = NOW()
                    WHERE id = $4
                    RETURNING id, COALESCE(user_sub, google_sub) AS effective_sub, name, picture
                    """,
                    sub, name, picture, existing_by_email["id"],
                )
            else:
                row = await conn.fetchrow(
                    """
                    INSERT INTO users (google_sub, user_sub, email, name, picture, created_at, last_login_at)
                    VALUES ($1, $1, $2, $3, $4, NOW(), NOW())
                    ON CONFLICT (google_sub) DO UPDATE SET
                        email = EXCLUDED.email,
                        user_sub = COALESCE(users.user_sub, EXCLUDED.user_sub),
                        name = COALESCE(NULLIF(EXCLUDED.name, ''), users.name),
                        picture = COALESCE(NULLIF(EXCLUDED.picture, ''), users.picture),
                        last_login_at = NOW()
                    RETURNING id, COALESCE(user_sub, google_sub) AS effective_sub, name, picture
                    """,
                    sub, email, name, picture
                )
            user_id = row["id"]
            effective_sub = str(row["effective_sub"])
            display_name = row["name"] or name
            display_picture = row["picture"] or picture
    except HTTPException:
        raise
    except Exception as db_err:
        print(f"[AUTH DB ERROR] Could not persist user ({db_err})")
        raise HTTPException(status_code=503, detail="Sign-in could not be completed because the account store is unavailable.")

    user_payload = {
        "id": str(user_id),
        "sub": effective_sub,
        "workspace_id": effective_sub,
        "email": email,
        "name": display_name,
    }
    if display_picture:
        user_payload["picture"] = display_picture

    token = create_session_token(user_payload, secret=auth_secret)
    return {
        "ok": True,
        "user": user_payload,
        "session_token": token,
    }


@router.get("/auth/me")
async def get_current_profile(request: Request):
    claims = getattr(request.state, "user", None) or {}
    return {"user": claims}


@router.patch("/auth/me")
async def update_current_profile(request: Request, body: ProfileUpdateRequest):
    auth_secret = os.getenv("AUTH_SECRET") or AUTH_SECRET
    claims = getattr(request.state, "user", None) or {}
    sub = get_user_sub(request)
    new_name = body.name.strip()

    async with request.app.state.pool.acquire() as conn:
        await conn.execute(
            "UPDATE users SET name = $1 WHERE user_sub = $2 OR google_sub = $2",
            new_name, sub,
        )

    updated_user = {
        "id": claims.get("id") or sub,
        "sub": sub,
        "workspace_id": sub,
        "email": claims.get("email"),
        "name": new_name,
    }
    if claims.get("picture"):
        updated_user["picture"] = claims["picture"]

    token = create_session_token(updated_user, secret=auth_secret)
    return {"ok": True, "user": updated_user, "session_token": token}


@router.post("/auth/logout")
async def logout_session(request: Request):
    claims = getattr(request.state, "user", None) or {}
    jti = claims.get("jti")
    exp = int(claims.get("exp") or (time.time() + 86400))
    if not jti:
        return {"ok": True}

    ttl = max(60, exp - int(time.time()))
    if getattr(request.app.state, "redis", None):
        try:
            await request.app.state.redis.setex(f"revoked:{jti}", ttl, "1")
        except Exception:
            pass
    try:
        async with request.app.state.pool.acquire() as conn:
            await conn.execute(
                """
                INSERT INTO revoked_sessions (jti, expires_at)
                VALUES ($1, $2)
                ON CONFLICT (jti) DO NOTHING
                """,
                jti, datetime.fromtimestamp(exp, tz=timezone.utc),
            )
    except Exception:
        pass
    return {"ok": True}
