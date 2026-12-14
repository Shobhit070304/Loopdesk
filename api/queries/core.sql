-- name: create_migration_table
CREATE TABLE IF NOT EXISTS schema_migrations (
    version VARCHAR(100) PRIMARY KEY,
    applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- name: migration_is_applied
SELECT 1 FROM schema_migrations WHERE version = $1;

-- name: record_migration
INSERT INTO schema_migrations (version) VALUES ($1) ON CONFLICT DO NOTHING;

-- name: readiness_check
SELECT 1;

-- name: lock_workspace_changes
SELECT pg_advisory_xact_lock(hashtextextended($1, 0));
