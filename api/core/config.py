import os
from dotenv import load_dotenv

load_dotenv()

DB_URL = os.getenv("DB_URL")
REDIS_URL = os.getenv("REDIS_URL", "redis://localhost:6379")
AUTH_SECRET = os.getenv("AUTH_SECRET", "")
GROQ_API_KEY = os.getenv("GROQ_API_KEY", "")
GROQ_MODEL = os.getenv("GROQ_MODEL", "openai/gpt-oss-120b")
GOOGLE_CLIENT_ID = os.getenv("AUTH_GOOGLE_ID")
CORS_ORIGINS = [
    origin.strip()
    for origin in os.getenv("CORS_ORIGINS", "http://localhost:3000").split(",")
    if origin.strip()
]
EMBEDDING_MODEL = os.getenv("EMBEDDING_MODEL", "gemini-embedding-001")
LLM_MODEL = os.getenv("LLM_MODEL", "gemini-3.8-flash")
ENVIRONMENT = os.getenv("ENVIRONMENT", "development").lower()
IS_PRODUCTION = ENVIRONMENT == "production"
WEBHOOK_RATE_LIMIT_PER_MINUTE = int(os.getenv("WEBHOOK_RATE_LIMIT_PER_MINUTE", "50"))
MAX_DOCUMENTS_PER_WORKSPACE = int(os.getenv("MAX_DOCUMENTS_PER_WORKSPACE", "100"))
MAX_WORKFLOWS_PER_WORKSPACE = int(os.getenv("MAX_WORKFLOWS_PER_WORKSPACE", "50"))
WORKFLOW_DAILY_LIMIT = int(os.getenv("WORKFLOW_DAILY_LIMIT", "500"))
ASK_RATE_LIMIT_PER_MINUTE = int(os.getenv("ASK_RATE_LIMIT_PER_MINUTE", "30"))
ASK_DAILY_LIMIT = int(os.getenv("ASK_DAILY_LIMIT", "500"))
ALLOW_DEMO_LOGIN = os.getenv("ALLOW_DEMO_LOGIN", "true").lower() == "true"

# Optional native outbound email providers (Resend or SMTP)
RESEND_API_KEY = os.getenv("RESEND_API_KEY", "").strip()
DEFAULT_FROM_EMAIL = os.getenv("DEFAULT_FROM_EMAIL", "Loopdesk Support <noreply@loopdesk.io>").strip()
SMTP_HOST = os.getenv("SMTP_HOST", "").strip()
SMTP_PORT = int(os.getenv("SMTP_PORT", "587"))
SMTP_USER = os.getenv("SMTP_USER", "").strip()
SMTP_PASSWORD = os.getenv("SMTP_PASSWORD", "").strip()
SMTP_USE_TLS = os.getenv("SMTP_USE_TLS", "true").lower() == "true"
