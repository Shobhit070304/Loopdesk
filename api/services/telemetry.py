import os
from typing import Optional

# Approximate blended $/1k token rates for cost-savings estimation when provider cost isn't directly billed
MODEL_RATE_PER_1K = {
    "gemini": 0.0004,
    "groq": 0.0008,
    "default": 0.001,
}


def estimate_cost_usd(prompt_tokens: int, completion_tokens: int, model_used: Optional[str] = None) -> float:
    total_tokens = max(0, int(prompt_tokens or 0)) + max(0, int(completion_tokens or 0))
    if total_tokens == 0:
        return 0.0
    model_lower = (model_used or "").lower()
    if "gemini" in model_lower:
        rate = MODEL_RATE_PER_1K["gemini"]
    elif model_lower:
        rate = MODEL_RATE_PER_1K["groq"]
    else:
        rate = MODEL_RATE_PER_1K["default"]
    return round((total_tokens / 1000.0) * rate, 6)


async def record_telemetry(
    app,
    workspace_id: str,
    event_type: str,
    cache_tier: str,
    latency_ms: float,
    workflow_id: Optional[int] = None,
    prompt_tokens: int = 0,
    completion_tokens: int = 0,
    model_used: Optional[str] = None,
):
    """Persists real latency, cache-tier, and token telemetry to PostgreSQL and Redis."""
    cost_usd = estimate_cost_usd(prompt_tokens, completion_tokens, model_used) if cache_tier == "miss" else 0.0

    if getattr(app.state, "pool", None):
        try:
            async with app.state.pool.acquire() as conn:
                await conn.execute(
                    """
                    INSERT INTO telemetry_events (
                        workspace_id, event_type, cache_tier, workflow_id,
                        latency_ms, prompt_tokens, completion_tokens, model_used, estimated_cost_usd
                    ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
                    """,
                    str(workspace_id),
                    event_type,
                    cache_tier,
                    workflow_id,
                    round(float(latency_ms), 2),
                    int(prompt_tokens or 0),
                    int(completion_tokens or 0),
                    model_used,
                    cost_usd,
                )
        except Exception as err:
            print(f"[TELEMETRY WARNING] Postgres write skipped: {err}")

    if getattr(app.state, "redis", None):
        try:
            if cache_tier == "l1":
                await app.state.redis.incr(f"telemetry:hits_l1:{workspace_id}")
            elif cache_tier == "l2":
                await app.state.redis.incr(f"telemetry:hits_l2:{workspace_id}")
            elif cache_tier == "miss":
                await app.state.redis.incr(f"telemetry:llm_calls:{workspace_id}")
        except Exception:
            pass
