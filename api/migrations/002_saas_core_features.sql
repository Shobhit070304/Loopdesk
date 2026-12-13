-- Migration 002: Analytics Telemetry, Persistent Copilot Chats, Scoped Semantic Cache & Document Lifecycle

-- 1. Knowledge Documents lifecycle, versioning & category tagging
ALTER TABLE knowledge_documents ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'ready';
ALTER TABLE knowledge_documents ADD COLUMN IF NOT EXISTS version INTEGER NOT NULL DEFAULT 1;
ALTER TABLE knowledge_documents ADD COLUMN IF NOT EXISTS category TEXT NOT NULL DEFAULT 'General';
ALTER TABLE knowledge_documents ADD COLUMN IF NOT EXISTS error_message TEXT;
ALTER TABLE knowledge_documents ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

-- 2. Scoped & document-aware semantic cache
ALTER TABLE semantic_cache ADD COLUMN IF NOT EXISTS scope TEXT NOT NULL DEFAULT 'ask';
ALTER TABLE semantic_cache ADD COLUMN IF NOT EXISTS doc_ids TEXT[];
ALTER TABLE semantic_cache ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT NOW();
CREATE INDEX IF NOT EXISTS idx_semantic_cache_workspace_scope ON semantic_cache(workspace_id, scope);

-- 3. Real-time telemetry events for Analytics & Cost-Savings Dashboard
CREATE TABLE IF NOT EXISTS telemetry_events (
    id BIGSERIAL PRIMARY KEY,
    workspace_id TEXT NOT NULL,
    event_type VARCHAR(32) NOT NULL,
    cache_tier VARCHAR(16) NOT NULL DEFAULT 'miss',
    workflow_id INT REFERENCES workflows(id) ON DELETE SET NULL,
    latency_ms DOUBLE PRECISION NOT NULL DEFAULT 0,
    prompt_tokens INT NOT NULL DEFAULT 0,
    completion_tokens INT NOT NULL DEFAULT 0,
    model_used TEXT,
    estimated_cost_usd DOUBLE PRECISION NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_telemetry_workspace_created ON telemetry_events(workspace_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_telemetry_workspace_workflow ON telemetry_events(workspace_id, workflow_id);

-- 4. Persistent Policy Copilot conversations & messages
CREATE TABLE IF NOT EXISTS copilot_conversations (
    id TEXT PRIMARY KEY,
    workspace_id TEXT NOT NULL,
    user_sub TEXT NOT NULL,
    title TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_copilot_conv_workspace_user ON copilot_conversations(workspace_id, user_sub, updated_at DESC);

CREATE TABLE IF NOT EXISTS copilot_messages (
    id SERIAL PRIMARY KEY,
    conversation_id TEXT NOT NULL REFERENCES copilot_conversations(id) ON DELETE CASCADE,
    role VARCHAR(20) NOT NULL,
    content TEXT NOT NULL,
    source TEXT,
    sources JSONB,
    feedback SMALLINT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_copilot_msg_conv_id ON copilot_messages(conversation_id, id ASC);

INSERT INTO schema_migrations(version)
VALUES ('002_saas_core_features')
ON CONFLICT (version) DO NOTHING;
