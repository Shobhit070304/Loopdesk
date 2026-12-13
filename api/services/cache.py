import hashlib
from typing import Iterable, Optional

def cache_key(workspace: str, query: str, scope: str = "ask") -> str:
    digest = hashlib.sha256(query.strip().encode()).hexdigest()
    return hashlib.sha256(f"{workspace}:{scope}:{digest}".encode()).hexdigest()


async def check_semantic_cache(
    app,
    workspace: str,
    query_embedding: list,
    threshold: float = 0.95,
    scope: str = "ask",
):
    """Checks PostgreSQL pgvector L2 semantic cache for existing answers with similarity >= threshold."""
    query_vec_str = "[" + ",".join(map(str, query_embedding)) + "]"

    async with app.state.pool.acquire() as conn:
        row = await conn.fetchrow("""
            SELECT query_hash, response, similarity
            FROM (
                SELECT query_hash, response, (1 - (embedding <=> $1::vector)) AS similarity
                FROM semantic_cache
                WHERE workspace_id = $2 AND COALESCE(scope, 'ask') = $3
            ) as sub
            WHERE similarity >= $4
            ORDER BY similarity DESC
            LIMIT 1
        """, query_vec_str, workspace, scope, threshold)

        if row:
            query_hash = row["query_hash"]
            cached_response = None
            if getattr(app.state, "redis", None):
                try:
                    cached_response = await app.state.redis.get(f"cache:{workspace}:{scope}:{query_hash}")
                except Exception as err:
                    print(f"[CACHE WARNING] Redis read failed: {err}")
            answer = cached_response or row["response"]
            if answer:
                return {"hit": True, "answer": answer, "similarity": float(row["similarity"])}

    return {"hit": False}


async def save_to_cache(
    app,
    workspace: str,
    query_text: str,
    query_embedding: list,
    llm_response: str,
    scope: str = "ask",
    doc_ids: Optional[Iterable[str]] = None,
):
    """Persists answer into PostgreSQL pgvector L2 semantic cache and Redis L1 fast cache."""
    q_hash = cache_key(workspace, query_text, scope=scope)
    query_vec_str = "[" + ",".join(map(str, query_embedding)) + "]"
    clean_doc_ids = [str(d) for d in dict.fromkeys(doc_ids) if d] if doc_ids else None

    async with app.state.pool.acquire() as conn:
        await conn.execute("""
            INSERT INTO semantic_cache(query_hash, query_text, embedding, response, workspace_id, scope, doc_ids)
            VALUES($1, $2, $3::vector, $4, $5, $6, $7)
            ON CONFLICT (query_hash) DO UPDATE SET
                response = EXCLUDED.response,
                doc_ids = EXCLUDED.doc_ids,
                created_at = NOW();
        """, q_hash, query_text.strip(), query_vec_str, llm_response, workspace, scope, clean_doc_ids)

    if getattr(app.state, "redis", None):
        try:
            await app.state.redis.setex(f"cache:{workspace}:{scope}:{q_hash}", 86400, llm_response)
        except Exception as err:
            print(f"[CACHE WARNING] Redis write failed: {err}")


async def invalidate_document_cache(app, workspace: str, doc_id: str):
    """Targeted cache invalidation for entries referencing a modified or deleted document."""
    removed_rows = []
    async with app.state.pool.acquire() as conn:
        removed_rows = await conn.fetch(
            """
            DELETE FROM semantic_cache
            WHERE workspace_id = $1
              AND ($2 = ANY(doc_ids) OR doc_ids IS NULL)
            RETURNING query_hash, COALESCE(scope, 'ask') AS scope
            """,
            workspace,
            str(doc_id),
        )

    if getattr(app.state, "redis", None) and removed_rows:
        try:
            keys_to_delete = []
            for row in removed_rows:
                keys_to_delete.append(f"cache:{workspace}:{row['scope']}:{row['query_hash']}")
                keys_to_delete.append(f"cache:{workspace}:{row['query_hash']}")
            if keys_to_delete:
                await app.state.redis.delete(*keys_to_delete)
        except Exception as error:
            print(f"[CACHE WARNING] Targeted Redis cache cleanup failed: {error}")


async def invalidate_workspace_cache(app, workspace: str):
    """Flushes cached answers when new documents are added or workspace knowledge changes."""
    async with app.state.pool.acquire() as conn:
        await conn.execute("DELETE FROM semantic_cache WHERE workspace_id = $1", workspace)

    if getattr(app.state, "redis", None):
        try:
            keys = [key async for key in app.state.redis.scan_iter(match=f"cache:{workspace}:*")]
            if keys:
                await app.state.redis.delete(*keys)
        except Exception as error:
            print(f"[CACHE WARNING] Redis cache cleanup failed: {error}")
