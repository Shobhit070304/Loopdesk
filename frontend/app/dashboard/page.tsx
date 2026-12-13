"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { DashboardLayout } from "../components";

type AnalyticsData = {
  filters: {
    days: number;
    workflow_id: number | null;
  };
  workflows: { id: number; name: string }[];
  models: {
    llm_model: string;
    groq_model: string;
    embedding_model: string;
  };
  summary: {
    total_runs: number;
    workflows_count: number;
    documents_indexed: number;
    chunks_stored: number;
    automation_rate_pct: number;
  };
  resolution: {
    auto_executed: number;
    approved: number;
    rejected: number;
    pending_review: number;
    failed: number;
  };
  performance: {
    cache_hit_rate_pct: number;
    cache_hits_l1: number;
    cache_hits_l2_semantic: number;
    llm_calls: number;
    copilot_queries: number;
    workflow_telemetry_runs: number;
    avg_cache_latency_ms: number;
    avg_llm_latency_ms: number;
    latency_reduction_pct: number;
    total_tokens_used: number;
    total_llm_cost_usd: number;
    estimated_tokens_saved: number;
    estimated_dollars_saved: number;
  };
  feedback: {
    helpful: number;
    unhelpful: number;
    satisfaction_pct: number | null;
  };
  timeline: { date: string; count: number }[];
};

export default function AnalyticsDashboardPage() {
  const [data, setData] = useState<AnalyticsData | null>(null);
  const [days, setDays] = useState<number>(7);
  const [selectedWorkflowId, setSelectedWorkflowId] = useState<string>("all");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const fetchMetrics = useCallback(async (daysParam: number, wfParam: string) => {
    const params = new URLSearchParams({ days: String(daysParam) });
    if (wfParam !== "all") params.set("workflow_id", wfParam);
    const res = await fetch(`/api/backend/analytics?${params.toString()}`, { cache: "no-store" });
    if (!res.ok) throw new Error("Could not load telemetry metrics.");
    return (await res.json()) as AnalyticsData;
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const json = await fetchMetrics(days, selectedWorkflowId);
        if (!active) return;
        setData(json);
        setError("");
      } catch (err) {
        if (active) setError(err instanceof Error ? err.message : "Failed to load analytics.");
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => { active = false; };
  }, [days, selectedWorkflowId, fetchMetrics]);

  async function handleRefresh() {
    setLoading(true);
    try {
      const json = await fetchMetrics(days, selectedWorkflowId);
      setData(json);
      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load analytics.");
    } finally {
      setLoading(false);
    }
  }

  const totalCacheHits = data ? data.performance.cache_hits_l1 + data.performance.cache_hits_l2_semantic : 0;

  return (
    <DashboardLayout
      active="dashboard"
      title="Analytics & Telemetry"
      subtitle="Measured operational velocity, resolution ratios, real token economics, and dual-tier cache performance."
      actions={
        <div style={{ display: "flex", gap: "10px", alignItems: "center", flexWrap: "wrap" }}>
          <select
            value={selectedWorkflowId}
            onChange={(e) => {
              setLoading(true);
              setSelectedWorkflowId(e.target.value);
            }}
            aria-label="Filter analytics by workflow"
            style={{ padding: "6px 10px", fontSize: "12px", borderRadius: "8px" }}
          >
            <option value="all">All Workflows</option>
            {(data?.workflows || []).map((wf) => (
              <option key={wf.id} value={String(wf.id)}>{wf.name}</option>
            ))}
          </select>

          <select
            value={String(days)}
            onChange={(e) => {
              setLoading(true);
              setDays(Number(e.target.value));
            }}
            aria-label="Filter analytics by date range"
            style={{ padding: "6px 10px", fontSize: "12px", borderRadius: "8px" }}
          >
            <option value="7">Last 7 days</option>
            <option value="30">Last 30 days</option>
            <option value="90">Last 90 days</option>
          </select>

          <button
            onClick={() => void handleRefresh()}
            className="btn-secondary"
            style={{ padding: "7px 13px", fontSize: "12px" }}
          >
            ↻ Refresh Data
          </button>
          <Link
            href="/workflows"
            className="button-primary"
            style={{ padding: "7px 14px", fontSize: "12px" }}
          >
            <span>+</span> Create Workflow
          </Link>
        </div>
      }
    >
      {error && (
        <div className="inline-error" style={{ marginBottom: "20px" }}>
          {error}
        </div>
      )}

      {loading && !data ? (
        <div style={{ padding: "80px 0", textAlign: "center", color: "var(--text-secondary)" }}>
          <span style={{ display: "inline-block", width: "20px", height: "20px", border: "2px solid rgba(99,102,241,0.2)", borderTopColor: "#6366f1", borderRadius: "50%", animation: "spin 0.7s linear infinite", marginRight: "12px", verticalAlign: "middle" }} />
          <span>Aggregating real-time telemetry from PostgreSQL and Redis…</span>
        </div>
      ) : data ? (
        <div style={{ display: "flex", flexDirection: "column", gap: "24px" }}>
          {/* ── 1. PRIMARY OPERATIONAL METRICS ──────────────────────── */}
          <div className="hero-stats-grid">
            {/* Automation Rate */}
            <div className="metric-card">
              <div className="metric-header">
                <span className="metric-label">Autonomous Resolution Rate</span>
                <span className="metric-icon">🛡</span>
              </div>
              <div className="metric-value-row">
                <span className="metric-value">{data.summary.automation_rate_pct}%</span>
                <span className="metric-badge emerald">
                  {data.resolution.auto_executed} auto-executed
                </span>
              </div>
              <p className="metric-description">
                Workflow runs completed automatically without manual queue intervention ({days}d window).
              </p>
              <div className="progress-bar-bg">
                <div
                  className="progress-bar-fill"
                  style={{ width: `${data.summary.total_runs > 0 ? Math.max(4, data.summary.automation_rate_pct) : 0}%` }}
                />
              </div>
            </div>

            {/* Measured Latency Reduction */}
            <div className="metric-card">
              <div className="metric-header">
                <span className="metric-label">Avg Latency Reduction</span>
                <span className="metric-icon">⚡</span>
              </div>
              <div className="metric-value-row">
                <span className="metric-value">
                  {totalCacheHits > 0 && data.performance.avg_llm_latency_ms > 0
                    ? `${data.performance.latency_reduction_pct}%`
                    : "—"}
                </span>
                <span className="metric-badge cyan">
                  {totalCacheHits > 0 ? `${data.performance.avg_cache_latency_ms}ms avg cache` : "No cache hits yet"}
                </span>
              </div>
              <p className="metric-description">
                {data.performance.avg_llm_latency_ms > 0
                  ? `Measured cache speed vs ${data.performance.avg_llm_latency_ms}ms avg live LLM inference.`
                  : "Run Policy Copilot or workflows to record live cache and LLM latencies."}
              </p>
              <div className="progress-bar-bg">
                <div
                  className="progress-bar-fill"
                  style={{ width: `${totalCacheHits > 0 ? Math.max(4, data.performance.latency_reduction_pct) : 0}%` }}
                />
              </div>
            </div>

            {/* Real Token Compute & Savings */}
            <div className="metric-card">
              <div className="metric-header">
                <span className="metric-label">Avoided Token Compute</span>
                <span className="metric-icon">✦</span>
              </div>
              <div className="metric-value-row">
                <span className="metric-value">${data.performance.estimated_dollars_saved.toFixed(3)}</span>
                <span className="metric-badge emerald">
                  {data.performance.estimated_tokens_saved >= 1000
                    ? `~${(data.performance.estimated_tokens_saved / 1000).toFixed(1)}k saved`
                    : `${data.performance.estimated_tokens_saved} tok saved`}
                </span>
              </div>
              <p className="metric-description">
                {data.performance.total_tokens_used.toLocaleString()} live tokens used (${data.performance.total_llm_cost_usd.toFixed(4)} est. spend).
              </p>
              <div className="progress-bar-bg">
                <div
                  className="progress-bar-fill"
                  style={{
                    width: `${totalCacheHits > 0 ? Math.min(100, Math.max(4, data.performance.cache_hit_rate_pct)) : 0}%`,
                    background: "linear-gradient(90deg, #06b6d4, #10b981)",
                  }}
                />
              </div>
            </div>

            {/* Dual-Tier Cache Hit Rate */}
            <div className="metric-card">
              <div className="metric-header">
                <span className="metric-label">Cache Hit Rate</span>
                <span className="metric-icon">🧠</span>
              </div>
              <div className="metric-value-row">
                <span className="metric-value">{data.performance.cache_hit_rate_pct}%</span>
                <span className="metric-badge amber">
                  {totalCacheHits} hits
                </span>
              </div>
              <p className="metric-description">
                {data.performance.cache_hits_l1} exact Redis + {data.performance.cache_hits_l2_semantic} semantic pgvector hits.
              </p>
              <div className="progress-bar-bg">
                <div
                  className="progress-bar-fill"
                  style={{ width: `${totalCacheHits > 0 ? Math.max(4, data.performance.cache_hit_rate_pct) : 0}%` }}
                />
              </div>
            </div>
          </div>

          {/* ── 2. VELOCITY CHART & RESOLUTION BREAKDOWN ─────────────── */}
          <div className="dashboard-split-grid">
            {/* N-Day Velocity Bar Chart */}
            <div className="card" style={{ padding: "24px" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "18px" }}>
                <div>
                  <h3 style={{ margin: 0, fontSize: "16px", color: "#ffffff" }}>{days}-Day Operational Velocity</h3>
                  <p style={{ margin: "4px 0 0", fontSize: "12px", color: "var(--text-secondary)" }}>
                    Daily workflow events processed across {selectedWorkflowId === "all" ? "all workflows" : "selected workflow"}.
                  </p>
                </div>
                <span style={{ fontSize: "11px", color: "var(--text-muted)", fontFamily: "var(--font-mono)" }}>
                  Total events: {data.summary.total_runs}
                </span>
              </div>

              <div style={{ display: "flex", alignItems: "flex-end", gap: days > 14 ? "4px" : "12px", height: "160px", padding: "10px 0", borderBottom: "1px solid var(--border-subtle)" }}>
                {data.timeline.map((point, idx) => {
                  const maxVal = Math.max(...data.timeline.map((t) => t.count), 1);
                  const heightPct = point.count === 0 ? 4 : Math.max(12, Math.round((point.count / maxVal) * 100));
                  const showLabel =
                    days <= 14 ||
                    idx === 0 ||
                    idx === data.timeline.length - 1 ||
                    idx % Math.ceil(data.timeline.length / 7) === 0;
                  return (
                    <div
                      key={point.date}
                      title={`${point.date}: ${point.count} runs`}
                      style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", gap: "6px", height: "100%", justifyContent: "flex-end", minWidth: 0 }}
                    >
                      {days <= 14 && (
                        <span style={{ fontSize: "11px", color: point.count > 0 ? "var(--text-secondary)" : "var(--text-muted)", fontWeight: 600 }}>
                          {point.count}
                        </span>
                      )}
                      <div
                        style={{
                          width: "100%",
                          maxWidth: days > 14 ? "18px" : "36px",
                          height: `${heightPct}%`,
                          borderRadius: "4px 4px 0 0",
                          background: point.count > 0
                            ? "linear-gradient(180deg, #6366f1 0%, #312e81 100%)"
                            : "rgba(255, 255, 255, 0.06)",
                          border: point.count > 0
                            ? "1px solid rgba(99,102,241,0.4)"
                            : "1px solid rgba(255,255,255,0.06)",
                        }}
                      />
                      <span style={{ fontSize: "10px", color: "var(--text-muted)", whiteSpace: "nowrap", visibility: showLabel ? "visible" : "hidden" }}>
                        {point.date.slice(5)}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Resolution Breakdown */}
            <div className="card" style={{ padding: "24px", display: "flex", flexDirection: "column", gap: "14px" }}>
              <h3 style={{ margin: 0, fontSize: "16px", color: "#ffffff" }}>Resolution Breakdown</h3>
              <div style={{ display: "flex", flexDirection: "column", gap: "10px", marginTop: "4px" }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: "13px" }}>
                  <span style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                    <span style={{ width: "8px", height: "8px", borderRadius: "50%", background: "#10b981" }} />
                    <span style={{ color: "var(--text-secondary)" }}>Auto-Executed:</span>
                  </span>
                  <strong style={{ color: "#ffffff" }}>{data.resolution.auto_executed}</strong>
                </div>

                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: "13px" }}>
                  <span style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                    <span style={{ width: "8px", height: "8px", borderRadius: "50%", background: "#38bdf8" }} />
                    <span style={{ color: "var(--text-secondary)" }}>Accepted via Review:</span>
                  </span>
                  <strong style={{ color: "#ffffff" }}>{data.resolution.approved}</strong>
                </div>

                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: "13px" }}>
                  <span style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                    <span style={{ width: "8px", height: "8px", borderRadius: "50%", background: "#f59e0b" }} />
                    <span style={{ color: "var(--text-secondary)" }}>Pending Review:</span>
                  </span>
                  <strong style={{ color: "#fbbf24" }}>{data.resolution.pending_review}</strong>
                </div>

                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: "13px" }}>
                  <span style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                    <span style={{ width: "8px", height: "8px", borderRadius: "50%", background: "#f43f5e" }} />
                    <span style={{ color: "var(--text-secondary)" }}>Rejected Inquiries:</span>
                  </span>
                  <strong style={{ color: "#ffffff" }}>{data.resolution.rejected}</strong>
                </div>

                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: "13px" }}>
                  <span style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                    <span style={{ width: "8px", height: "8px", borderRadius: "50%", background: "#64748b" }} />
                    <span style={{ color: "var(--text-secondary)" }}>Failed Actions:</span>
                  </span>
                  <strong style={{ color: "var(--text-muted)" }}>{data.resolution.failed}</strong>
                </div>
              </div>

              <Link href="/approvals" className="button-secondary" style={{ marginTop: "auto", justifyContent: "center", fontSize: "12.5px" }}>
                Open Review Queue ({data.resolution.pending_review} pending) <span>→</span>
              </Link>
            </div>
          </div>

          {/* ── 3. DUAL-TIER CACHE BREAKDOWN ─────────────────────────── */}
          <div className="cache-tier-grid">
            <div className="cache-tier-card highlight">
              <div className="cache-tier-header">
                <div className="cache-tier-title">
                  <span>⚡</span> L1 In-Memory Exact Cache
                </div>
                <span className="cache-tier-badge l1">Redis</span>
              </div>
              <div style={{ fontSize: "32px", fontWeight: 700, color: "#ffffff" }}>
                {data.performance.cache_hits_l1}
                <small style={{ fontSize: "13px", color: "var(--text-muted)", marginLeft: "8px", fontWeight: 400 }}>hits</small>
              </div>
              <p style={{ margin: 0, fontSize: "12.5px", color: "var(--text-secondary)", lineHeight: 1.6 }}>
                SHA-256 exact match hash lookups in Redis across Policy Copilot and Workflows.
              </p>
            </div>

            <div className="cache-tier-card">
              <div className="cache-tier-header">
                <div className="cache-tier-title">
                  <span>🧠</span> L2 Semantic Vector Cache
                </div>
                <span className="cache-tier-badge l2">pgvector</span>
              </div>
              <div style={{ fontSize: "32px", fontWeight: 700, color: "#ffffff" }}>
                {data.performance.cache_hits_l2_semantic}
                <small style={{ fontSize: "13px", color: "var(--text-muted)", marginLeft: "8px", fontWeight: 400 }}>hits</small>
              </div>
              <p style={{ margin: 0, fontSize: "12.5px", color: "var(--text-secondary)", lineHeight: 1.6 }}>
                768-dim cosine similarity search in PostgreSQL pgvector matching semantic intent.
              </p>
            </div>

            <div className="cache-tier-card">
              <div className="cache-tier-header">
                <div className="cache-tier-title">
                  <span>✦</span> Live LLM Evaluations
                </div>
                <span className="cache-tier-badge llm">
                  {data.performance.avg_llm_latency_ms > 0 ? `${data.performance.avg_llm_latency_ms}ms avg` : "Ready"}
                </span>
              </div>
              <div style={{ fontSize: "32px", fontWeight: 700, color: "#ffffff" }}>
                {data.performance.llm_calls}
                <small style={{ fontSize: "13px", color: "var(--text-muted)", marginLeft: "8px", fontWeight: 400 }}>calls</small>
              </div>
              <p style={{ margin: 0, fontSize: "12.5px", color: "var(--text-secondary)", lineHeight: 1.6 }}>
                {data.performance.copilot_queries} Copilot queries · {data.performance.workflow_telemetry_runs} Workflow evaluations.
              </p>
            </div>
          </div>

          {/* ── 4. INFRASTRUCTURE, FEEDBACK & KNOWLEDGE STATUS STRIP ──── */}
          <div className="card" style={{ padding: "18px 24px", display: "flex", justifyContent: "space-between", alignItems: "center", gap: "20px", flexWrap: "wrap", fontSize: "12.5px" }}>
            <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
              <span style={{ width: "8px", height: "8px", borderRadius: "50%", background: "#10b981", boxShadow: "0 0 6px #10b981" }} />
              <span style={{ color: "var(--text-secondary)" }}>Indexed Policies:</span>
              <strong style={{ color: "#ffffff" }}>{data.summary.documents_indexed} files ({data.summary.chunks_stored} passages)</strong>
            </div>

            <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
              <span style={{ color: "var(--text-secondary)" }}>Copilot Rating:</span>
              <strong style={{ color: data.feedback.satisfaction_pct !== null ? "#34d399" : "var(--text-muted)" }}>
                {data.feedback.satisfaction_pct !== null
                  ? `${data.feedback.satisfaction_pct}% helpful (${data.feedback.helpful}👍 / ${data.feedback.unhelpful}👎)`
                  : "No ratings yet"}
              </strong>
            </div>

            <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
              <span style={{ color: "var(--text-secondary)" }}>Models:</span>
              <span style={{ color: "#38bdf8", fontFamily: "var(--font-mono)" }}>
                {data.models.groq_model} / {data.models.llm_model}
              </span>
            </div>

            <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
              <span style={{ color: "var(--text-secondary)" }}>Embeddings:</span>
              <span style={{ color: "#a5b4fc", fontFamily: "var(--font-mono)" }}>
                {data.models.embedding_model} (768-dim)
              </span>
            </div>
          </div>
        </div>
      ) : null}
    </DashboardLayout>
  );
}
