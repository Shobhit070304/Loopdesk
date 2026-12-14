-- name: get_connections_for_polling
SELECT workspace_id, api_key_ciphertext, inbound_address, from_address, from_name, last_polled_at
FROM email_connections
WHERE enabled = TRUE;

-- name: get_email_connection
SELECT api_key_ciphertext, inbound_address, from_address, from_name, last_polled_at
FROM email_connections
WHERE workspace_id = $1 AND enabled = TRUE;

-- name: get_email_settings_summary
SELECT inbound_address, from_address, from_name, enabled, updated_at
FROM email_connections
WHERE workspace_id = $1;

-- name: email_connection_exists
SELECT EXISTS(SELECT 1 FROM email_connections WHERE workspace_id = $1 AND enabled = TRUE);

-- name: get_polling_connection
SELECT workspace_id, api_key_ciphertext, inbound_address, from_address, from_name, last_polled_at
FROM email_connections WHERE workspace_id = $1 AND enabled = TRUE;

-- name: get_inbound_email_id_for_execution
SELECT inbound_email_id FROM workflow_executions WHERE id = $1 AND workspace_id = $2;

-- name: execution_exists
SELECT EXISTS(SELECT 1 FROM workflow_executions WHERE id = $1 AND workspace_id = $2);

-- name: save_email_connection
INSERT INTO email_connections (workspace_id, api_key_ciphertext, inbound_address, from_address, from_name, enabled, updated_at)
VALUES ($1, $2, $3, $4, $5, TRUE, NOW())
ON CONFLICT (workspace_id) DO UPDATE SET
    api_key_ciphertext = EXCLUDED.api_key_ciphertext,
    inbound_address = EXCLUDED.inbound_address,
    from_address = EXCLUDED.from_address,
    from_name = EXCLUDED.from_name,
    enabled = TRUE,
    last_polled_at = COALESCE(email_connections.last_polled_at, NOW()),
    updated_at = NOW();

-- name: remove_email_connection
DELETE FROM email_connections WHERE workspace_id = $1;

-- name: update_last_polled
UPDATE email_connections SET last_polled_at = $2, updated_at = NOW() WHERE workspace_id = $1;

-- name: register_customer_email
INSERT INTO customer_emails (workspace_id, resend_email_id, customer_email, subject, message_text, message_id)
VALUES ($1, $2, $3, $4, $5, $6)
ON CONFLICT (resend_email_id) DO NOTHING
RETURNING id, status;

-- name: get_customer_email
SELECT id, workspace_id, resend_email_id, customer_email, subject, message_text, message_id, status, execution_id
FROM customer_emails
WHERE resend_email_id = $1;

-- name: lock_inbound_execution_for_review
SELECT e.id, e.workflow_id, e.workspace_id, e.customer_email, e.inbound_email_id,
       e.trigger_payload, e.decision_output, e.status, w.name AS workflow_name
FROM workflow_executions e
JOIN workflows w ON w.id = e.workflow_id
WHERE e.id = $1 AND e.workspace_id = $2
FOR UPDATE OF e;

-- name: reject_inbound_execution
UPDATE workflow_executions
SET status = 'rejected', reviewed_at = NOW(), reviewed_by = $1
WHERE id = $2 AND workspace_id = $3 AND status = 'pending_review';

-- name: get_execution_for_retry
SELECT e.id, e.workflow_id, e.workspace_id, e.customer_email, e.inbound_email_id,
       e.trigger_payload, e.decision_output, e.status, e.reviewed_at, w.name AS workflow_name
FROM workflow_executions e
JOIN workflows w ON w.id = e.workflow_id
WHERE e.id = $1 AND e.workspace_id = $2;

-- name: update_email_execution_status
UPDATE workflow_executions
SET status = $1, decision_output = $2::jsonb, reviewed_at = $3, reviewed_by = $4
WHERE id = $5 AND workspace_id = $6;

-- name: get_customer_email_by_id
SELECT id, workspace_id, resend_email_id, customer_email, subject, message_text, message_id, status, execution_id
FROM customer_emails
WHERE id = $1 AND workspace_id = $2;

-- name: list_customer_emails
SELECT ce.id, ce.resend_email_id, ce.customer_email, ce.subject, ce.message_text,
       ce.message_id, ce.status, ce.received_at, ce.execution_id,
       e.decision_output, e.reviewed_at, e.reviewed_by
FROM customer_emails ce
LEFT JOIN workflow_executions e ON e.inbound_email_id = ce.resend_email_id
WHERE ce.workspace_id = $1
ORDER BY ce.received_at DESC
LIMIT $2 OFFSET $3;

-- name: update_customer_email_by_resend_id
UPDATE customer_emails
SET status = $1, execution_id = COALESCE($2, execution_id),
    processed_at = CASE WHEN $3 THEN NOW() ELSE processed_at END
WHERE resend_email_id = $4 AND workspace_id = $5;

-- name: count_monthly_customer_emails
SELECT COUNT(*) FROM customer_emails
WHERE workspace_id = $1
    AND received_at >= date_trunc('month', NOW() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC';

-- name: mark_customer_email
UPDATE customer_emails
SET status = $1, execution_id = COALESCE($2, execution_id),
    processed_at = CASE WHEN $3 THEN NOW() ELSE processed_at END,
    updated_at = NOW()
WHERE id = $4;

-- name: claim_customer_email
UPDATE customer_emails
SET status = 'processing', updated_at = NOW()
WHERE id = $1 AND status = 'received'
RETURNING id;

-- name: reset_stale_email_claims
UPDATE customer_emails
SET status = 'received', updated_at = NOW()
WHERE workspace_id = $1 AND status = 'processing' AND updated_at < NOW() - INTERVAL '10 minutes';

-- name: find_email_workflow
SELECT id, name, system_prompt, execution_mode, require_approval, workspace_id
FROM workflows
WHERE workspace_id = $1
ORDER BY created_at ASC
LIMIT 1;

-- name: insert_inbound_execution
INSERT INTO workflow_executions
    (workflow_id, workspace_id, inbound_email_id, email_thread_id, customer_email,
     trigger_payload, decision_output, status, source, executed_at)
VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7::jsonb, $8, 'resend_email', NOW())
ON CONFLICT (inbound_email_id) WHERE inbound_email_id IS NOT NULL DO NOTHING
RETURNING id;

-- name: get_inbound_execution
SELECT e.id, e.workflow_id, e.customer_email, e.email_thread_id, e.inbound_email_id,
       e.trigger_payload, e.decision_output, e.status, e.executed_at, e.reviewed_at,
       e.reviewed_by, w.name AS workflow_name
FROM workflow_executions e
JOIN workflows w ON w.id = e.workflow_id
WHERE e.id = $1 AND e.workspace_id = $2;

-- name: list_customer_executions
SELECT e.id, e.workflow_id, w.name AS workflow_name, e.trigger_payload, e.decision_output,
       e.status, e.source, e.executed_at, e.reviewed_at, e.reviewed_by,
       EXISTS(SELECT 1 FROM email_connections c WHERE c.workspace_id = e.workspace_id AND c.enabled = TRUE) AS has_action,
       e.customer_email, e.email_thread_id, e.inbound_email_id
FROM workflow_executions e
JOIN workflows w ON w.id = e.workflow_id
WHERE e.workspace_id = $1
ORDER BY e.executed_at DESC, e.id DESC
LIMIT $2 OFFSET $3;

-- name: list_customer_email_activity
SELECT e.id, e.workflow_id, w.name AS workflow_name, e.trigger_payload, e.decision_output,
       e.status, e.executed_at, e.reviewed_at, e.reviewed_by, e.customer_email,
       ce.subject, ce.message_text AS inbound_message
FROM workflow_executions e
JOIN workflows w ON w.id = e.workflow_id
LEFT JOIN customer_emails ce ON ce.execution_id = e.id
WHERE e.workspace_id = $1
ORDER BY e.executed_at DESC, e.id DESC
LIMIT $2 OFFSET $3;

-- name: get_free_tier_usage
SELECT
    (SELECT COUNT(*) FROM knowledge_documents WHERE workspace_id = $1) AS documents,
    (SELECT COUNT(*) FROM workflows WHERE workspace_id = $1) AS workflows,
    (SELECT COUNT(*) FROM customer_emails WHERE workspace_id = $1
        AND received_at >= date_trunc('month', NOW() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC') AS customer_emails,
    (SELECT COUNT(*) FROM policy_queries WHERE workspace_id = $1
        AND created_at >= date_trunc('month', NOW() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC') AS policy_questions,
    (SELECT COUNT(*) FROM workflow_executions WHERE workspace_id = $1
        AND executed_at >= date_trunc('month', NOW() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC') AS total_runs,
    (SELECT COUNT(*) FROM workflow_executions WHERE workspace_id = $1 AND status = 'pending_review') AS pending_review;

-- name: lock_policy_query_usage
SELECT pg_advisory_xact_lock(hashtextextended($1, 0));

-- name: count_monthly_policy_queries
SELECT COUNT(*) FROM policy_queries
WHERE workspace_id = $1
    AND created_at >= date_trunc('month', NOW() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC';

-- name: record_policy_query
INSERT INTO policy_queries (workspace_id) VALUES ($1);
