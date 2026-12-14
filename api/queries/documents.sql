-- name: count_workspace_documents
SELECT COUNT(*) FROM knowledge_documents WHERE workspace_id = $1;

-- name: insert_knowledge_document
INSERT INTO knowledge_documents (id, workspace_id, filename, content_type, size_bytes, chunk_count)
VALUES ($1, $2, $3, $4, $5, $6);

-- name: insert_document_chunks
INSERT INTO documents (content, embedding, workspace_id, file_id)
VALUES ($1, $2::vector, $3, $4);

-- name: count_knowledge_documents
SELECT COUNT(*) FROM knowledge_documents WHERE workspace_id = $1;

-- name: list_knowledge_documents
SELECT id, filename, content_type, size_bytes, chunk_count, created_at
FROM knowledge_documents
WHERE workspace_id = $1
ORDER BY created_at DESC
LIMIT $2 OFFSET $3;

-- name: count_legacy_chunks
SELECT COUNT(*) FROM documents WHERE workspace_id = $1 AND file_id IS NULL;

-- name: delete_knowledge_document
DELETE FROM knowledge_documents WHERE id = $1 AND workspace_id = $2;

-- name: delete_legacy_chunk_by_id
DELETE FROM documents WHERE id = $1 AND workspace_id = $2 AND file_id IS NULL;

-- name: delete_all_legacy_chunks
DELETE FROM documents WHERE workspace_id = $1 AND file_id IS NULL;

-- name: list_legacy_chunks
SELECT id, content FROM documents
WHERE workspace_id = $1 AND file_id IS NULL
ORDER BY id ASC LIMIT 50;

-- name: get_knowledge_document
SELECT id, filename, chunk_count FROM knowledge_documents WHERE id = $1 AND workspace_id = $2;

-- name: list_document_chunks
SELECT id, content FROM documents WHERE file_id = $1 AND workspace_id = $2 ORDER BY id ASC LIMIT 100;
