CREATE TABLE IF NOT EXISTS email_connections (
    workspace_id TEXT PRIMARY KEY,
    api_key_ciphertext TEXT NOT NULL,
    inbound_address TEXT NOT NULL,
    from_address TEXT NOT NULL,
    from_name TEXT NOT NULL DEFAULT 'Support',
    enabled BOOLEAN NOT NULL DEFAULT TRUE,
    last_polled_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS customer_emails (
    id BIGSERIAL PRIMARY KEY,
    workspace_id TEXT NOT NULL,
    resend_email_id TEXT NOT NULL UNIQUE,
    customer_email TEXT NOT NULL,
    subject TEXT NOT NULL DEFAULT '(no subject)',
    message_text TEXT NOT NULL,
    message_id TEXT,
    status VARCHAR(40) NOT NULL DEFAULT 'received',
    execution_id BIGINT,
    received_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    processed_at TIMESTAMPTZ,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_customer_emails_workspace_date
    ON customer_emails(workspace_id, received_at DESC);

CREATE INDEX IF NOT EXISTS idx_customer_emails_workspace_status
    ON customer_emails(workspace_id, status, received_at DESC);

ALTER TABLE workflow_executions ADD COLUMN IF NOT EXISTS workspace_id TEXT;
ALTER TABLE workflow_executions ADD COLUMN IF NOT EXISTS inbound_email_id TEXT;
ALTER TABLE workflow_executions ADD COLUMN IF NOT EXISTS email_thread_id TEXT;
ALTER TABLE workflow_executions ADD COLUMN IF NOT EXISTS customer_email TEXT;

UPDATE workflow_executions e
SET workspace_id = w.workspace_id
FROM workflows w
WHERE e.workflow_id = w.id AND e.workspace_id IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_workflow_executions_inbound_email
    ON workflow_executions(inbound_email_id)
    WHERE inbound_email_id IS NOT NULL;
