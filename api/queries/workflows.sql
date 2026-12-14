-- name: count_workspace_workflows
SELECT COUNT(*) FROM workflows WHERE workspace_id = $1;

-- name: create_workflow
INSERT INTO workflows (name, description, system_prompt, execution_mode, require_approval, workspace_id)
VALUES ($1, $2, $3, $4, $5, $6)
RETURNING id, name, description, system_prompt, execution_mode, require_approval, created_at;

-- name: list_workflows
SELECT w.id, w.name, w.description, w.system_prompt, w.execution_mode, w.require_approval,
       w.created_at, COUNT(e.id) AS execution_count
FROM workflows w
LEFT JOIN workflow_executions e ON e.workflow_id = w.id AND e.workspace_id = w.workspace_id
WHERE w.workspace_id = $1
GROUP BY w.id
ORDER BY w.created_at ASC;

-- name: get_workflow
SELECT id, name, description, system_prompt, execution_mode, require_approval, created_at
FROM workflows
WHERE id = $1 AND workspace_id = $2;

-- name: update_workflow
UPDATE workflows
SET name = COALESCE($1, name),
    description = COALESCE($2, description),
    system_prompt = COALESCE($3, system_prompt),
    execution_mode = COALESCE($4, execution_mode),
    require_approval = CASE WHEN $4 IS NULL THEN require_approval ELSE $4 = 'manual' END
WHERE id = $5 AND workspace_id = $6
RETURNING id, name, description, system_prompt, execution_mode, require_approval, created_at;

-- name: delete_workflow
DELETE FROM workflows WHERE id = $1 AND workspace_id = $2;

-- name: update_workflow_mode
UPDATE workflows
SET execution_mode = $1, require_approval = ($1 = 'manual')
WHERE id = $2 AND workspace_id = $3
RETURNING id, name, execution_mode, require_approval;
