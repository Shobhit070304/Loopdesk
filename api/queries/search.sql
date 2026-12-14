-- name: vector_search
SELECT d.id, d.content, COALESCE(k.filename, 'Team knowledge') AS filename
FROM documents d
LEFT JOIN knowledge_documents k ON k.id = d.file_id AND k.workspace_id = d.workspace_id
WHERE d.workspace_id = $2
ORDER BY d.embedding <=> $1::vector
LIMIT 10;

-- name: keyword_search
SELECT d.id, d.content, COALESCE(k.filename, 'Team knowledge') AS filename
FROM documents d
LEFT JOIN knowledge_documents k ON k.id = d.file_id AND k.workspace_id = d.workspace_id
WHERE d.workspace_id = $2
  AND to_tsvector('english', d.content) @@ plainto_tsquery('english', $1)
ORDER BY ts_rank(to_tsvector('english', d.content), plainto_tsquery('english', $1)) DESC
LIMIT 10;
