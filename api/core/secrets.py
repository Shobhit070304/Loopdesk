"""Authenticated encryption for user-provided provider credentials."""

import base64
import hashlib
import os

from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from fastapi import HTTPException

from core.config import SECRET_ENCRYPTION_KEY


def _cipher() -> AESGCM:
    if len(SECRET_ENCRYPTION_KEY) < 32:
        raise HTTPException(status_code=503, detail="Email credential encryption is not configured on this server.")
    key = hashlib.sha256(SECRET_ENCRYPTION_KEY.encode("utf-8")).digest()
    return AESGCM(key)


def encrypt_secret(value: str) -> str:
    nonce = os.urandom(12)
    encrypted = _cipher().encrypt(nonce, value.encode("utf-8"), None)
    return base64.urlsafe_b64encode(nonce + encrypted).decode("ascii")


def decrypt_secret(value: str) -> str:
    try:
        payload = base64.urlsafe_b64decode(value.encode("ascii"))
        return _cipher().decrypt(payload[:12], payload[12:], None).decode("utf-8")
    except HTTPException:
        raise
    except Exception as error:
        raise HTTPException(status_code=503, detail="Could not decrypt the stored Resend credential. Check SECRET_ENCRYPTION_KEY.") from error
