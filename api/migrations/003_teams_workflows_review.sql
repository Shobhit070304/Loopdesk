-- Migration 003: Single-User Email Auth, Session Revocation, Confidence Routing & Review Queue Notes

-- 1. Users table updates for email/password authentication alongside Google OAuth
ALTER TABLE users ALTER COLUMN google_sub DROP NOT NULL;
ALTER TABLE users ADD COLUMN IF NOT EXISTS user_sub VARCHAR(255) UNIQUE;
ALTER TABLE users ADD COLUMN IF NOT EXISTS password_hash TEXT;
UPDATE users SET user_sub = google_sub WHERE user_sub IS NULL AND google_sub IS NOT NULL;

CREATE TABLE IF NOT EXISTS revoked_sessions (
    jti TEXT PRIMARY KEY,
    expires_at TIMESTAMPTZ NOT NULL
);

-- 2. Workflows confidence routing, document category scoping & webhook security
ALTER TABLE workflows ADD COLUMN IF NOT EXISTS confidence_threshold DOUBLE PRECISION NOT NULL DEFAULT 0.85;
ALTER TABLE workflows ADD COLUMN IF NOT EXISTS document_category TEXT;
ALTER TABLE workflows ADD COLUMN IF NOT EXISTS require_webhook_signature BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE workflows ADD COLUMN IF NOT EXISTS outbound_signing_secret TEXT;
ALTER TABLE workflows ADD COLUMN IF NOT EXISTS action_config JSONB NOT NULL DEFAULT '{}'::jsonb;

-- 3. Review Queue internal notes & rejection reasons
ALTER TABLE workflow_executions ADD COLUMN IF NOT EXISTS review_notes TEXT;
ALTER TABLE workflow_executions ADD COLUMN IF NOT EXISTS rejection_reason TEXT;

INSERT INTO schema_migrations(version)
VALUES ('003_teams_workflows_review')
ON CONFLICT (version) DO NOTHING;
