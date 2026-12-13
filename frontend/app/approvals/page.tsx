"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { DashboardLayout } from "../components";

const API = "/api/backend";
const PAGE_SIZE = 25;

type RunStatus = "all" | "approved" | "rejected" | "pending" | "failed";

type Execution = {
  id: number;
  workflow_id: number;
  workflow_name: string;
  action_type?: string;
  trigger_payload: {
    event_text?: string;
    customer_email?: string;
    metadata?: Record<string, unknown>;
  };
  decision_output: {
    decision?: string;
    confidence?: number;
    reasoning?: string;
    routing_reason?: string;
    error?: string;
    action_payload?: { message?: string; recipient?: string; subject?: string };
    sources?: { filename: string; chunk_id?: number }[];
  };
  status: string;
  has_action?: boolean;
  source?: string;
  review_notes?: string | null;
  rejection_reason?: string | null;
  reviewed_at?: string | null;
  reviewed_by?: string | null;
  executed_at: string;
};

type ExecutionFeedResponse = {
  items: Execution[];
  total: number;
  counts: {
    runs: number;
    pending: number;
    approved: number;
    rejected: number;
    failed: number;
    automatic: number;
  };
  workflows: { id: number; name: string }[];
};

const filters: { id: RunStatus; label: string }[] = [
  { id: "all", label: "All requests" },
  { id: "pending", label: "Pending" },
  { id: "approved", label: "Accepted" },
  { id: "rejected", label: "Rejected" },
  { id: "failed", label: "Action failed" },
];

function category(status: string, rawDecision?: string): Exclude<RunStatus, "all"> | "other" {
  if (status === "pending_approval" || status === "pending_review") return "pending";
  if (status === "rejected") return "rejected";
  if (status === "approved" || status === "executed") return "approved";
  if (status.includes("failed") || status === "dispatching" || status === "ai_evaluation_failed" || status.includes("invalid")) return "failed";
  if (status === "auto_executed" || status === "auto_completed") {
    const decision = (rawDecision || "").toUpperCase();
    if (decision === "REJECT") return "rejected";
    return "approved";
  }
  return "other";
}

function getRecommendation(rawDecision?: string): {
  short: string;
  title: string;
  tone: "approve" | "reject" | "escalate" | "reply";
} {
  const d = (rawDecision || "").toUpperCase();
  if (d === "APPROVE") return { short: "Approve", title: "Recommended Action: Approve Request", tone: "approve" };
  if (d === "REJECT") return { short: "Reject", title: "Recommended Action: Reject Request", tone: "reject" };
  if (d === "ESCALATE") return { short: "Escalate", title: "Recommended Action: Escalate to Supervisor", tone: "escalate" };
  if (d === "REPLY") return { short: "Reply", title: "Recommended Action: Send Customer Response", tone: "reply" };
  return { short: d || "Review", title: `Recommended Action: ${d || "Review"}`, tone: "reply" };
}

function metadataString(item: Execution, key: string): string | null {
  const value = item.trigger_payload?.metadata?.[key];
  return typeof value === "string" || typeof value === "number" ? String(value) : null;
}

export default function ApprovalsPage() {
  const [items, setItems] = useState<Execution[]>([]);
  const [total, setTotal] = useState(0);
  const [counts, setCounts] = useState({ runs: 0, pending: 0, approved: 0, rejected: 0, failed: 0, automatic: 0 });
  const [workflowsList, setWorkflowsList] = useState<{ id: number; name: string }[]>([]);

  const [filter, setFilter] = useState<RunStatus>("all");
  const [workflowFilter, setWorkflowFilter] = useState<string>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [appliedSearch, setAppliedSearch] = useState("");
  const [offset, setOffset] = useState(0);
  const [autoRefresh, setAutoRefresh] = useState(true);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busyId, setBusyId] = useState<number | null>(null);
  const [busyAction, setBusyAction] = useState<"approve" | "reject" | "bulk" | null>(null);
  const [selectedIds, setSelectedIds] = useState<number[]>([]);

  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [isEditingDraft, setIsEditingDraft] = useState(false);
  const [editedDraftText, setEditedDraftText] = useState("");
  const [editedRecipient, setEditedRecipient] = useState("");
  const [editedSubject, setEditedSubject] = useState("");
  const [overrideDecision, setOverrideDecision] = useState<"APPROVE" | "REJECT" | "REPLY" | "ESCALATE">("APPROVE");
  const [reviewNotes, setReviewNotes] = useState("");
  const [rejectionReason, setRejectionReason] = useState("");

  const fetchFeed = useCallback(async (opts?: { silent?: boolean }) => {
    if (!opts?.silent) setError("");
    try {
      const params = new URLSearchParams({
        include_meta: "true",
        limit: String(PAGE_SIZE),
        offset: String(offset),
        status: filter,
      });
      if (workflowFilter !== "all") params.set("workflow_id", workflowFilter);
      if (appliedSearch.trim()) params.set("q", appliedSearch.trim());

      const response = await fetch(`${API}/workflow-executions?${params.toString()}`, { cache: "no-store" });
      if (!response.ok) throw new Error("Could not load workflow activity.");
      const data = (await response.json()) as ExecutionFeedResponse;
      setItems(data.items || []);
      setTotal(data.total || 0);
      setCounts(data.counts || { runs: 0, pending: 0, approved: 0, rejected: 0, failed: 0, automatic: 0 });
      setWorkflowsList(data.workflows || []);
    } catch (reason) {
      if (!opts?.silent) {
        setError(reason instanceof Error ? reason.message : "Could not load workflow activity.");
      }
    } finally {
      setLoading(false);
    }
  }, [offset, filter, workflowFilter, appliedSearch]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void fetchFeed();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [fetchFeed]);

  useEffect(() => {
    if (!autoRefresh) return;
    const interval = window.setInterval(() => {
      void fetchFeed({ silent: true });
    }, 15000);
    return () => window.clearInterval(interval);
  }, [autoRefresh, fetchFeed]);

  const selectedItem = useMemo(() => items.find((i) => i.id === selectedId) || null, [items, selectedId]);

  const openDrawer = useCallback((item: Execution) => {
    setSelectedId(item.id);
    setIsEditingDraft(false);
    setEditedDraftText(item.decision_output?.action_payload?.message || "");
    const rec =
      item.decision_output?.action_payload?.recipient ||
      metadataString(item, "customer_email") ||
      metadataString(item, "email") ||
      item.trigger_payload?.customer_email ||
      "";
    setEditedRecipient(rec);
    setEditedSubject(item.decision_output?.action_payload?.subject || metadataString(item, "subject") || "");
    const rawDec = (item.decision_output?.decision || "REPLY").toUpperCase();
    setOverrideDecision(
      rawDec === "APPROVE" || rawDec === "REJECT" || rawDec === "REPLY" || rawDec === "ESCALATE" ? rawDec : "REPLY"
    );
    setReviewNotes(item.review_notes || "");
    setRejectionReason(item.rejection_reason || "");
  }, []);

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setSelectedId(null);
        return;
      }
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if ((e.key === "j" || e.key === "k") && items.length > 0) {
        const idx = items.findIndex((i) => i.id === selectedId);
        const nextIdx = e.key === "j" ? Math.min(items.length - 1, idx + 1) : Math.max(0, idx <= 0 ? 0 : idx - 1);
        openDrawer(items[nextIdx]);
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [items, selectedId, openDrawer]);

  async function decide(id: number, action: "approve" | "reject", fromDrawer = false) {
    setBusyId(id);
    setBusyAction(action);
    setError("");
    setNotice("");
    try {
      const payload =
        action === "approve"
          ? fromDrawer
            ? {
                edited_message: editedDraftText,
                edited_recipient: editedRecipient.trim() || undefined,
                edited_subject: editedSubject.trim() || undefined,
                override_decision: overrideDecision,
                review_notes: reviewNotes.trim() || undefined,
              }
            : {}
          : {
              reason: fromDrawer ? rejectionReason.trim() || undefined : undefined,
              review_notes: fromDrawer ? reviewNotes.trim() || undefined : undefined,
            };

      const response = await fetch(`${API}/workflows/executions/${id}/${action}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const body = await response.json();
      if (!response.ok) {
        throw new Error(body.detail || `Could not ${action} this run.`);
      }
      setIsEditingDraft(false);
      setSelectedIds((prev) => prev.filter((x) => x !== id));
      setNotice(`Run #${id} ${action === "approve" ? "approved" : "rejected"}.`);
      await fetchFeed();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not update this run.");
    } finally {
      setBusyId(null);
      setBusyAction(null);
    }
  }

  async function saveReviewNotes(id: number) {
    try {
      const res = await fetch(`${API}/workflows/executions/${id}/notes`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ review_notes: reviewNotes }),
      });
      if (res.ok) {
        setItems((prev) => prev.map((it) => (it.id === id ? { ...it, review_notes: reviewNotes } : it)));
        setNotice(`Saved notes for Run #${id}.`);
      }
    } catch {
      // ignore
    }
  }

  async function runBulkAction(action: "approve" | "reject") {
    if (selectedIds.length === 0) return;
    if (!window.confirm(`${action === "approve" ? "Approve" : "Reject"} ${selectedIds.length} selected pending item(s)?`)) {
      return;
    }
    setBusyAction("bulk");
    setError("");
    setNotice("");
    try {
      const res = await fetch(`${API}/workflows/executions/bulk-action`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ execution_ids: selectedIds, action }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "Bulk action failed.");
      setSelectedIds([]);
      setNotice(`Bulk ${action}: ${data.processed?.length || 0} succeeded${data.failed?.length ? `, ${data.failed.length} failed` : ""}.`);
      await fetchFeed();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Bulk action failed.");
    } finally {
      setBusyAction(null);
    }
  }

  async function retryDispatch(id: number) {
    setBusyId(id);
    setError("");
    try {
      const response = await fetch(`${API}/workflows/executions/${id}/retry`, { method: "POST" });
      if (!response.ok) {
        const body = await response.json();
        throw new Error(body.detail || "Could not retry action dispatch.");
      }
      setNotice(`Run #${id} dispatched successfully.`);
      await fetchFeed();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not retry action dispatch.");
    } finally {
      setBusyId(null);
    }
  }

  function toggleSelect(id: number) {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  }

  const pendingOnPage = items.filter(
    (i) => i.status === "pending_review" || i.status === "pending_approval" || i.status === "ai_evaluation_failed"
  );

  return (
    <DashboardLayout
      active="approvals"
      title="Customer Review Queue"
      subtitle="Human-in-the-loop triage inbox. Search, edit recipients or drafts, add notes, and bulk-review incoming tickets."
      actions={
        <div style={{ display: "flex", gap: "10px", alignItems: "center" }}>
          <button
            type="button"
            className="btn-secondary"
            style={{
              padding: "7px 12px",
              fontSize: "12px",
              borderColor: autoRefresh ? "rgba(16,185,129,0.35)" : undefined,
              color: autoRefresh ? "#34d399" : undefined,
            }}
            onClick={() => setAutoRefresh((v) => !v)}
          >
            {autoRefresh ? "● Live Auto-Refresh" : "○ Auto-Refresh Off"}
          </button>
          <button
            className="btn-secondary"
            style={{ padding: "7px 13px", fontSize: "12px" }}
            onClick={() => {
              setLoading(true);
              void fetchFeed();
            }}
          >
            ↻ Refresh Feed
          </button>
        </div>
      }
    >
      {/* ── Review Queue KPI Stat Cards ────────────────────────────── */}
      <section className="queue-stats-grid" aria-label="Workflow run statistics">
        <div className="queue-stat-card">
          <span className="queue-stat-label">Total Volume</span>
          <span className="queue-stat-value">{counts.runs}</span>
          <span className="queue-stat-sub">Across {workflowsList.length} workflows</span>
        </div>
        <div className="queue-stat-card highlight-amber">
          <span className="queue-stat-label">Pending Review</span>
          <span className="queue-stat-value" style={{ color: counts.pending > 0 ? "#fbbf24" : "#ffffff" }}>
            {counts.pending}
          </span>
          <span className="queue-stat-badge amber">Awaiting Human Triage</span>
        </div>
        <div className="queue-stat-card">
          <span className="queue-stat-label">Auto-Executed</span>
          <span className="queue-stat-value" style={{ color: "#34d399" }}>{counts.automatic}</span>
          <span className="queue-stat-badge emerald">Confidence Met</span>
        </div>
        <div className="queue-stat-card">
          <span className="queue-stat-label">Accepted</span>
          <span className="queue-stat-value" style={{ color: "#38bdf8" }}>{counts.approved}</span>
          <span className="queue-stat-badge cyan">Operator Approved</span>
        </div>
        <div className="queue-stat-card">
          <span className="queue-stat-label">Rejected</span>
          <span className="queue-stat-value" style={{ color: counts.rejected > 0 ? "#fb7185" : "var(--text-muted)" }}>
            {counts.rejected}
          </span>
          <span className="queue-stat-sub">Denied by Policy</span>
        </div>
        <div className="queue-stat-card">
          <span className="queue-stat-label">Failed Actions</span>
          <span className="queue-stat-value" style={{ color: counts.failed > 0 ? "#f43f5e" : "var(--text-muted)" }}>
            {counts.failed}
          </span>
          <span className="queue-stat-sub">Dispatch Errors</span>
        </div>
      </section>

      {/* ── Inbox Toolbar, Search & Workflow Filter ────────────────── */}
      <div className="queue-toolbar-card" style={{ flexWrap: "wrap", gap: "12px" }}>
        <div className="queue-toolbar-left" style={{ flexWrap: "wrap", gap: "10px" }}>
          <div className="queue-filters" role="tablist" aria-label="Filter workflow runs">
            {filters.map((option) => {
              const count = option.id === "all" ? counts.runs : counts[option.id];
              return (
                <button
                  key={option.id}
                  role="tab"
                  aria-selected={filter === option.id}
                  onClick={() => {
                    setOffset(0);
                    setFilter(option.id);
                  }}
                  className={`queue-filter-btn ${filter === option.id ? "selected" : ""}`}
                >
                  <span>{option.label}</span>
                  <span className="queue-filter-count">{count}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div style={{ display: "flex", gap: "8px", alignItems: "center", flexWrap: "wrap" }}>
          <select
            value={workflowFilter}
            onChange={(e) => {
              setOffset(0);
              setWorkflowFilter(e.target.value);
            }}
            aria-label="Filter by workflow"
            style={{ padding: "6px 10px", fontSize: "12px", borderRadius: "8px" }}
          >
            <option value="all">All Workflows</option>
            {workflowsList.map((wf) => (
              <option key={wf.id} value={String(wf.id)}>{wf.name}</option>
            ))}
          </select>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              setOffset(0);
              setAppliedSearch(searchQuery);
            }}
            style={{ display: "flex", gap: "6px" }}
          >
            <input
              type="search"
              placeholder="Search email, ticket, #ID…"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                if (!e.target.value.trim()) {
                  setOffset(0);
                  setAppliedSearch("");
                }
              }}
              style={{ padding: "6px 12px", fontSize: "12px", borderRadius: "8px", width: "190px" }}
            />
            <button type="submit" className="btn-secondary" style={{ padding: "6px 10px", fontSize: "12px" }}>
              Find
            </button>
          </form>
        </div>
      </div>

      {/* ── Bulk Selection Bar ─────────────────────────────────────── */}
      {pendingOnPage.length > 0 && (
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "10px 14px", marginBottom: "12px", borderRadius: "10px", background: "rgba(255,255,255,0.03)", border: "1px solid var(--border-subtle)", fontSize: "12px" }}>
          <label style={{ display: "flex", alignItems: "center", gap: "8px", cursor: "pointer", color: "var(--text-secondary)" }}>
            <input
              type="checkbox"
              checked={pendingOnPage.length > 0 && pendingOnPage.every((p) => selectedIds.includes(p.id))}
              onChange={(e) => {
                if (e.target.checked) setSelectedIds(pendingOnPage.map((p) => p.id));
                else setSelectedIds([]);
              }}
            />
            <span>
              {selectedIds.length > 0
                ? `${selectedIds.length} pending item${selectedIds.length > 1 ? "s" : ""} selected`
                : "Select all pending items on this page"}
            </span>
          </label>
          {selectedIds.length > 0 && (
            <div style={{ display: "flex", gap: "8px" }}>
              <button
                type="button"
                className="compact-review-action reject"
                disabled={busyAction === "bulk"}
                onClick={() => void runBulkAction("reject")}
              >
                ✕ Bulk Reject ({selectedIds.length})
              </button>
              <button
                type="button"
                className="compact-review-action approve"
                disabled={busyAction === "bulk"}
                onClick={() => void runBulkAction("approve")}
              >
                ✓ Bulk Approve ({selectedIds.length})
              </button>
            </div>
          )}
        </div>
      )}

      {(error || notice) && (
        <div className={error ? "inline-error workflow-notice" : "workflow-success workflow-notice"} role={error ? "alert" : "status"} style={{ marginBottom: "14px" }}>
          <span>{error || notice}</span>
          <button type="button" onClick={() => { setError(""); setNotice(""); }}>×</button>
        </div>
      )}

      {loading ? (
        <div className="queue-loading">
          <span className="spinner" /> Loading customer review queue…
        </div>
      ) : items.length === 0 ? (
        <div className="approval-empty">
          <div className="approval-empty-icon">✓</div>
          <h2>{filter === "pending" ? "Queue is clear — no pending reviews." : "No matching requests found."}</h2>
          <p>
            {appliedSearch
              ? `No requests matched “${appliedSearch}”.`
              : "Customer inquiries and triggered workflow runs will appear here for review."}
          </p>
        </div>
      ) : (
        <div className="compact-review-list">
          {items.map((item) => {
            const runCategory = category(item.status, item.decision_output?.decision);
            const isSelected = selectedId === item.id;
            const isPending =
              item.status === "pending_review" || item.status === "pending_approval" || item.status === "ai_evaluation_failed";
            const customerEmail =
              item.decision_output?.action_payload?.recipient ||
              metadataString(item, "customer_email") ||
              metadataString(item, "email") ||
              item.trigger_payload?.customer_email;

            return (
              <div
                key={`${item.workflow_id}-${item.id}`}
                className={`compact-review-item ${isSelected ? "selected" : ""}`}
                onClick={() => openDrawer(item)}
                title="Click to inspect details (J/K to navigate)"
              >
                {isPending && (
                  <input
                    type="checkbox"
                    checked={selectedIds.includes(item.id)}
                    onClick={(e) => e.stopPropagation()}
                    onChange={() => toggleSelect(item.id)}
                    aria-label={`Select Run #${item.id}`}
                  />
                )}
                <span className="compact-req-id">RUN #{item.id}</span>
                <span className="compact-issue-text">
                  {item.trigger_payload?.event_text || "No details provided in event payload."}
                </span>
                <div className="compact-essentials">
                  {customerEmail && (
                    <span
                      style={{
                        fontSize: "11px",
                        color: "var(--accent-cyan)",
                        background: "rgba(56, 189, 248, 0.08)",
                        border: "1px solid rgba(56, 189, 248, 0.2)",
                        borderRadius: "6px",
                        padding: "2px 7px",
                        fontFamily: "var(--font-mono)",
                        maxWidth: "160px",
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                        whiteSpace: "nowrap",
                      }}
                      title={customerEmail}
                    >
                      ✉ {customerEmail}
                    </span>
                  )}
                  <span className="compact-workflow-name">{item.workflow_name}</span>
                  <span className={`compact-status-badge ${runCategory}`}>
                    {runCategory === "pending"
                      ? "Pending"
                      : runCategory === "approved"
                        ? "Accepted"
                        : runCategory === "rejected"
                          ? "Rejected"
                          : runCategory === "failed"
                            ? "Action failed"
                            : item.status.replaceAll("_", " ")}
                  </span>
                  <span className="compact-time">
                    {new Date(item.executed_at).toLocaleString([], {
                      month: "short",
                      day: "numeric",
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </span>
                  {isPending && (
                    <div className="compact-review-actions" onClick={(event) => event.stopPropagation()}>
                      <button
                        type="button"
                        className="compact-review-action reject"
                        disabled={busyId === item.id}
                        onClick={() => void decide(item.id, "reject", false)}
                        title="Reject request directly from list"
                      >
                        {busyId === item.id && busyAction === "reject" ? "Rejecting…" : "✕ Reject"}
                      </button>
                      <button
                        type="button"
                        className="compact-review-action approve"
                        disabled={busyId === item.id}
                        onClick={() => void decide(item.id, "approve", false)}
                        title="Approve decision directly from list"
                      >
                        {busyId === item.id && busyAction === "approve" ? "Approving…" : "✓ Approve"}
                      </button>
                    </div>
                  )}
                  {category(item.status) === "failed" && item.has_action && (
                    <div className="compact-review-actions" onClick={(event) => event.stopPropagation()}>
                      <button
                        type="button"
                        className="compact-review-action approve"
                        disabled={busyId === item.id}
                        onClick={() => void retryDispatch(item.id)}
                        title="Retry outbound action dispatch"
                      >
                        {busyId === item.id ? "Retrying…" : "↻ Retry"}
                      </button>
                    </div>
                  )}
                  <span className="compact-arrow">→</span>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* ── Pagination Controls ────────────────────────────────────── */}
      {total > PAGE_SIZE && (
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: "18px", fontSize: "12.5px", color: "var(--text-secondary)" }}>
          <span>
            Showing {offset + 1}–{Math.min(offset + PAGE_SIZE, total)} of {total} runs
          </span>
          <div style={{ display: "flex", gap: "8px" }}>
            <button
              type="button"
              className="btn-secondary"
              style={{ padding: "6px 12px", fontSize: "12px" }}
              disabled={offset === 0}
              onClick={() => setOffset(Math.max(0, offset - PAGE_SIZE))}
            >
              ← Previous
            </button>
            <button
              type="button"
              className="btn-secondary"
              style={{ padding: "6px 12px", fontSize: "12px" }}
              disabled={offset + PAGE_SIZE >= total}
              onClick={() => setOffset(offset + PAGE_SIZE)}
            >
              Next →
            </button>
          </div>
        </div>
      )}

      {/* ── Slide-Over Side Drawer ─────────────────────────────────── */}
      <div
        className={`drawer-backdrop ${selectedItem ? "open" : ""}`}
        onClick={() => setSelectedId(null)}
        aria-hidden={!selectedItem}
      />

      <aside className={`drawer-panel ${selectedItem ? "open" : ""}`} aria-label="Review Details Panel">
        {selectedItem && (
          <>
            <div className="drawer-header">
              <div className="drawer-header-content">
                <div className="drawer-eyebrow-row">
                  <span className="drawer-req-id">RUN #{selectedItem.id}</span>
                  {(() => {
                    const rec = getRecommendation(selectedItem.decision_output?.decision);
                    return (
                      <span className={`drawer-rec-pill ${rec.tone}`}>
                        <span className="drawer-rec-dot">●</span>
                        <span>AI Suggests: {rec.short}</span>
                        {typeof selectedItem.decision_output?.confidence === "number" && (
                          <span className="drawer-conf-chip">
                            {Math.round(selectedItem.decision_output.confidence * 100)}%
                          </span>
                        )}
                      </span>
                    );
                  })()}
                </div>
                <h3 className="drawer-title">{selectedItem.workflow_name}</h3>
              </div>
              <button
                className="drawer-close-btn"
                onClick={() => setSelectedId(null)}
                aria-label="Close review panel"
                title="Close (ESC)"
              >
                ✕
              </button>
            </div>

            <div className="drawer-body">
              {selectedItem.decision_output?.routing_reason && (
                <div style={{ padding: "10px 14px", borderRadius: "10px", background: "rgba(245,158,11,0.1)", border: "1px solid rgba(245,158,11,0.3)", color: "#fbbf24", fontSize: "12px", marginBottom: "14px" }}>
                  ⚑ {selectedItem.decision_output.routing_reason}
                </div>
              )}

              {/* 1. Customer Request */}
              <div className="ticket-card incoming">
                <div className="ticket-card-header">
                  <div className="ticket-sender-row">
                    <div className="ticket-avatar customer">👤</div>
                    <div className="ticket-sender-info">
                      <span className="ticket-sender-label">{metadataString(selectedItem, "customer_name") || "Customer Request"}</span>
                      <span className="ticket-channel-hint">
                        via {metadataString(selectedItem, "channel") || selectedItem.source?.replaceAll("_", " ") || "Workflow"}
                      </span>
                      {metadataString(selectedItem, "customer_email") && (
                        <span className="ticket-recipient-tag">{metadataString(selectedItem, "customer_email")}</span>
                      )}
                    </div>
                  </div>
                  <span className="ticket-header-meta">
                    {new Date(selectedItem.executed_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                  </span>
                </div>
                <div className="ticket-card-body">
                  <p className="ticket-message-text">
                    {selectedItem.trigger_payload?.event_text || "No details provided in event payload."}
                  </p>
                </div>
              </div>

              {/* 2. Proposed Agent Response & Full Editor */}
              <div className="ticket-card outgoing">
                <div className="ticket-card-header">
                  <div className="ticket-sender-row">
                    <div className="ticket-avatar agent">⚡</div>
                    <div className="ticket-sender-info">
                      <span className="ticket-sender-label">Proposed Agent Response</span>
                      {editedRecipient && (
                        <span className="ticket-recipient-tag">To: {editedRecipient}</span>
                      )}
                    </div>
                  </div>
                  <div className="ticket-header-meta" style={{ display: "flex", gap: "8px", alignItems: "center" }}>
                    {(selectedItem.status === "pending_review" || selectedItem.status === "pending_approval" || selectedItem.status === "ai_evaluation_failed") && (
                      <button
                        type="button"
                        onClick={() => setIsEditingDraft((prev) => !prev)}
                        style={{
                          background: "rgba(99, 102, 241, 0.12)",
                          border: "1px solid rgba(99, 102, 241, 0.3)",
                          color: "#a5b4fc",
                          padding: "4px 10px",
                          borderRadius: "6px",
                          fontSize: "11.5px",
                          fontWeight: 600,
                          cursor: "pointer",
                        }}
                      >
                        {isEditingDraft ? "Done Editing" : "✎ Edit Response & Details"}
                      </button>
                    )}
                    <span className="ticket-draft-badge">{isEditingDraft ? "Editing" : "Draft for Review"}</span>
                  </div>
                </div>
                <div className="ticket-card-body">
                  {isEditingDraft ? (
                    <div style={{ display: "flex", flexDirection: "column", gap: "10px", marginBottom: "10px" }}>
                      <div style={{ display: "grid", gridTemplateColumns: "1.4fr 1fr", gap: "8px" }}>
                        <label style={{ fontSize: "11px", color: "var(--text-muted)", display: "flex", flexDirection: "column", gap: "4px" }}>
                          Recipient Email
                          <input
                            type="email"
                            value={editedRecipient}
                            onChange={(e) => setEditedRecipient(e.target.value)}
                            style={{ padding: "7px 10px", fontSize: "12.5px" }}
                          />
                        </label>
                        <label style={{ fontSize: "11px", color: "var(--text-muted)", display: "flex", flexDirection: "column", gap: "4px" }}>
                          Decision Override
                          <select
                            value={overrideDecision}
                            onChange={(e) => setOverrideDecision(e.target.value as typeof overrideDecision)}
                            style={{ padding: "7px 10px", fontSize: "12.5px" }}
                          >
                            <option value="APPROVE">APPROVE</option>
                            <option value="REPLY">REPLY</option>
                            <option value="REJECT">REJECT</option>
                            <option value="ESCALATE">ESCALATE</option>
                          </select>
                        </label>
                      </div>
                      <label style={{ fontSize: "11px", color: "var(--text-muted)", display: "flex", flexDirection: "column", gap: "4px" }}>
                        Email Subject
                        <input
                          type="text"
                          value={editedSubject}
                          onChange={(e) => setEditedSubject(e.target.value)}
                          placeholder={`Re: ${selectedItem.workflow_name}`}
                          style={{ padding: "7px 10px", fontSize: "12.5px" }}
                        />
                      </label>
                      <label style={{ fontSize: "11px", color: "var(--text-muted)", display: "flex", flexDirection: "column", gap: "4px" }}>
                        Message Body
                        <textarea
                          rows={4}
                          value={editedDraftText}
                          onChange={(e) => setEditedDraftText(e.target.value)}
                          style={{ width: "100%", padding: "10px 12px", fontSize: "13px", lineHeight: 1.55 }}
                        />
                      </label>
                    </div>
                  ) : (
                    <p className="ticket-message-text">
                      {editedDraftText || selectedItem.decision_output?.action_payload?.message || "No draft reply generated."}
                    </p>
                  )}

                  {selectedItem.decision_output?.reasoning && (
                    <div className="ticket-policy-callout">
                      <div className="policy-callout-header">
                        <span className="policy-callout-icon">📋</span>
                        <span className="policy-callout-title">AI Policy Assessment & Justification</span>
                      </div>
                      <p className="policy-callout-text">{selectedItem.decision_output.reasoning}</p>
                    </div>
                  )}
                </div>
              </div>

              {/* Internal Notes & Rejection Reason */}
              <div style={{ padding: "14px 16px", borderRadius: "12px", background: "#0d101b", border: "1px solid var(--border-subtle)", display: "flex", flexDirection: "column", gap: "10px", marginBottom: "14px" }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "8px" }}>
                  <span style={{ fontSize: "11px", fontWeight: 700, color: "var(--text-muted)", textTransform: "uppercase" }}>
                    Internal Review Notes
                  </span>
                  <button
                    type="button"
                    className="btn-secondary"
                    style={{ padding: "4px 10px", fontSize: "11px" }}
                    onClick={() => void saveReviewNotes(selectedItem.id)}
                  >
                    Save Notes
                  </button>
                </div>
                <textarea
                  rows={2}
                  placeholder="Internal review notes (not sent to customer)…"
                  value={reviewNotes}
                  onChange={(e) => setReviewNotes(e.target.value)}
                  style={{ padding: "8px 10px", fontSize: "12.5px" }}
                />
                {(selectedItem.status === "pending_review" || selectedItem.status === "pending_approval" || selectedItem.status === "ai_evaluation_failed") && (
                  <input
                    type="text"
                    placeholder="Optional rejection reason (if rejecting)…"
                    value={rejectionReason}
                    onChange={(e) => setRejectionReason(e.target.value)}
                    style={{ padding: "7px 10px", fontSize: "12.5px" }}
                  />
                )}
                {selectedItem.rejection_reason && (
                  <div style={{ fontSize: "12px", color: "#fb7185" }}>
                    <strong>Rejection reason:</strong> {selectedItem.rejection_reason}
                  </div>
                )}
              </div>

              {selectedItem.decision_output?.error && (
                <div className="ticket-card" style={{ borderLeft: "3px solid #f43f5e", background: "rgba(244, 63, 94, 0.1)", borderRadius: "8px", padding: "14px 16px", margin: "14px 0", border: "1px solid rgba(244, 63, 94, 0.25)" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: "8px", color: "#fb7185", fontWeight: 650, fontSize: "13px" }}>
                    <span>⚠️</span> Failure Diagnostic
                  </div>
                  <p style={{ margin: "6px 0 0", fontSize: "12.5px", color: "var(--text-secondary)", lineHeight: 1.5, wordBreak: "break-word" }}>
                    {selectedItem.decision_output.error}
                  </p>
                </div>
              )}

              <div className="drawer-info-strip">
                <div className="info-strip-cell">
                  <span className="info-strip-label">Review Status</span>
                  <span className="info-strip-value">
                    {category(selectedItem.status, selectedItem.decision_output?.decision) === "pending"
                      ? "Pending"
                      : category(selectedItem.status, selectedItem.decision_output?.decision) === "approved"
                        ? "Accepted"
                        : category(selectedItem.status, selectedItem.decision_output?.decision) === "rejected"
                          ? "Rejected"
                          : category(selectedItem.status, selectedItem.decision_output?.decision) === "failed"
                            ? "Action failed"
                            : selectedItem.status.replaceAll("_", " ")}
                  </span>
                </div>
                <div className="info-strip-cell">
                  <span className="info-strip-label">Source</span>
                  <span className="info-strip-value">
                    {metadataString(selectedItem, "channel") || selectedItem.source?.replaceAll("_", " ") || "Workflow"}
                  </span>
                </div>
                <div className="info-strip-cell">
                  <span className="info-strip-label">Request ID</span>
                  <span className="info-strip-value">#{selectedItem.id}</span>
                </div>
                <div className="info-strip-cell">
                  <span className="info-strip-label">Received</span>
                  <span className="info-strip-value">
                    {new Date(selectedItem.executed_at).toLocaleString([], { dateStyle: "short", timeStyle: "short" })}
                  </span>
                </div>
                {selectedItem.reviewed_by && (
                  <div className="info-strip-cell full-width">
                    <span className="info-strip-label">Reviewed By</span>
                    <span className="info-strip-value" style={{ color: "#34d399" }}>
                      {selectedItem.reviewed_by}
                    </span>
                  </div>
                )}
              </div>
              {!!selectedItem.decision_output?.sources?.length && (
                <div className="review-source-list">
                  <strong>Knowledge used</strong>
                  {selectedItem.decision_output.sources.map((source, index) => (
                    <span key={`${source.filename}-${index}`}>{source.filename}{source.chunk_id ? ` · section ${source.chunk_id}` : ""}</span>
                  ))}
                </div>
              )}
            </div>

            {selectedItem.status === "pending_review" || selectedItem.status === "pending_approval" || selectedItem.status === "ai_evaluation_failed" ? (
              <div className="drawer-footer">
                <button
                  className="drawer-btn reject"
                  disabled={busyId === selectedItem.id}
                  onClick={() => void decide(selectedItem.id, "reject", true)}
                >
                  {busyId === selectedItem.id && busyAction === "reject" ? "Rejecting…" : "✕ Reject Request"}
                </button>
                <button
                  className="drawer-btn approve"
                  disabled={busyId === selectedItem.id}
                  onClick={() => void decide(selectedItem.id, "approve", true)}
                >
                  {busyId === selectedItem.id ? "Processing…" : selectedItem.has_action ? "✓ Approve & Send" : "✓ Approve Decision"}
                </button>
              </div>
            ) : category(selectedItem.status) === "failed" && selectedItem.has_action ? (
              <div className="drawer-footer">
                <button
                  className="drawer-btn approve"
                  style={{ width: "100%" }}
                  disabled={busyId === selectedItem.id}
                  onClick={() => void retryDispatch(selectedItem.id)}
                >
                  {busyId === selectedItem.id ? "Retrying…" : "↻ Retry Action Dispatch"}
                </button>
              </div>
            ) : (
              <div className="drawer-footer-readonly">
                <span>
                  Resolution:{" "}
                  <strong>
                    {category(selectedItem.status, selectedItem.decision_output?.decision) === "approved"
                      ? "Accepted"
                      : category(selectedItem.status, selectedItem.decision_output?.decision) === "rejected"
                        ? "Rejected"
                        : category(selectedItem.status, selectedItem.decision_output?.decision) === "pending"
                          ? "Pending"
                          : "Action needs attention"}
                  </strong>
                  {selectedItem.reviewed_by ? ` by ${selectedItem.reviewed_by}` : ""}
                </span>
                <span style={{ color: "var(--text-muted)", fontSize: 11 }}>Read-only</span>
              </div>
            )}
          </>
        )}
      </aside>
    </DashboardLayout>
  );
}
