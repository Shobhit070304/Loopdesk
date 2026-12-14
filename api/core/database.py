from pathlib import Path
from contextlib import asynccontextmanager

import asyncpg
import redis.asyncio as redis

from core.config import DB_URL, REDIS_URL
from core.sql import query


async def init_db(app):
    """Open service connections, install the schema, and apply migrations once."""
    try:
        app.state.redis = redis.from_url(REDIS_URL, decode_responses=True)
        await app.state.redis.ping()
    except Exception as error:
        print(f"[STARTUP WARNING] Redis is unavailable; database-backed quotas remain active: {error}")
        app.state.redis = None

    if not DB_URL:
        raise RuntimeError("DB_URL must point to a PostgreSQL database with pgvector enabled.")
    app.state.pool = await asyncpg.create_pool(DB_URL, min_size=2, max_size=15, max_inactive_connection_lifetime=300)

    async with app.state.pool.acquire() as conn:
        schema = Path(__file__).parent.parent / "schema.sql"
        await conn.execute(schema.read_text(encoding="utf-8"))
        await conn.execute(query("core.create_migration_table"))
        migration_dir = Path(__file__).parent.parent / "migrations"
        for migration_path in sorted(migration_dir.glob("*.sql")):
            version = migration_path.stem
            applied = await conn.fetchval(query("core.migration_is_applied"), version)
            if applied:
                continue
            async with conn.transaction():
                await conn.execute(migration_path.read_text(encoding="utf-8"))
                await conn.execute(query("core.record_migration"), version)


async def close_db(app):
    """Close pools cleanly during application shutdown."""
    pool = getattr(app.state, "pool", None)
    if pool:
        await pool.close()
    client = getattr(app.state, "redis", None)
    if client:
        try:
            await client.aclose()
        except Exception as error:
            print(f"[SHUTDOWN WARNING] Redis close failed: {error}")


@asynccontextmanager
async def lifespan(app):
    await init_db(app)
    import asyncio
    from services.email_ingest import poll_resend_inboxes
    app.state.email_poll_task = asyncio.create_task(poll_resend_inboxes(app))
    try:
        yield
    finally:
        poll_task = getattr(app.state, "email_poll_task", None)
        if poll_task:
            poll_task.cancel()
            try:
                await poll_task
            except asyncio.CancelledError:
                pass
        await close_db(app)
