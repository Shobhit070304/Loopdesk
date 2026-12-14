DELETE FROM workflow_executions
WHERE workflow_id IN (SELECT id FROM workflows WHERE workspace_id = 'demo-operator-101');

DELETE FROM workflows WHERE workspace_id = 'demo-operator-101';
DELETE FROM documents WHERE workspace_id = 'demo-operator-101';
DELETE FROM knowledge_documents WHERE workspace_id = 'demo-operator-101';
DELETE FROM semantic_cache WHERE workspace_id = 'demo-operator-101';
DELETE FROM users WHERE google_sub = 'demo-operator-101' OR email = 'demo@loopdesk.io';

ALTER TABLE workflows DROP COLUMN IF EXISTS webhook_token;
ALTER TABLE workflows DROP COLUMN IF EXISTS webhook_secret;
ALTER TABLE workflows DROP COLUMN IF EXISTS webhook_enabled;
ALTER TABLE workflows DROP COLUMN IF EXISTS action_url;
ALTER TABLE workflows DROP COLUMN IF EXISTS action_type;

ALTER TABLE workflow_executions ALTER COLUMN source SET DEFAULT 'resend_email';
ALTER TABLE workflow_executions DROP COLUMN IF EXISTS idempotency_key;

CREATE TABLE IF NOT EXISTS policy_queries (
    id BIGSERIAL PRIMARY KEY,
    workspace_id TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_policy_queries_workspace_date
    ON policy_queries(workspace_id, created_at DESC);
