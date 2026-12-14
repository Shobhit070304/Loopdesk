-- name: find_semantic_answer
SELECT query_hash, response, similarity
FROM (
    SELECT query_hash, response, (1 - (embedding <=> $1::vector)) AS similarity
    FROM semantic_cache
    WHERE workspace_id = $2
) AS matches
WHERE similarity >= $3
ORDER BY similarity DESC
LIMIT 1;

-- name: save_semantic_answer
INSERT INTO semantic_cache (query_hash, query_text, embedding, response, workspace_id)
VALUES ($1, $2, $3::vector, $4, $5)
ON CONFLICT (query_hash) DO NOTHING;

-- name: invalidate_workspace_cache
DELETE FROM semantic_cache WHERE workspace_id = $1;
