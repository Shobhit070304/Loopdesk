-- name: count_workspace_dashboard_metrics
SELECT
    (SELECT COUNT(*) FROM customer_emails WHERE workspace_id = $1) AS total_email_requests,
    (SELECT COUNT(*) FROM workflow_executions WHERE workspace_id = $1 AND status = 'pending_review') AS pending_review,
    (SELECT COUNT(*) FROM workflow_executions WHERE workspace_id = $1 AND status IN ('approved', 'auto_executed')) AS replies_sent,
    (SELECT COUNT(*) FROM workflow_executions WHERE workspace_id = $1 AND status LIKE '%failed') AS failed,
    (SELECT COUNT(*) FROM knowledge_documents WHERE workspace_id = $1) AS documents,
    (SELECT COUNT(*) FROM workflows WHERE workspace_id = $1) AS workflows;

-- name: list_recent_email_activity
SELECT DATE(received_at) AS day, COUNT(*) AS count
FROM customer_emails
WHERE workspace_id = $1 AND received_at >= NOW() - INTERVAL '7 days'
GROUP BY DATE(received_at)
ORDER BY day;
