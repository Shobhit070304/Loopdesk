"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { DashboardLayout } from "../components";

const API = "/api/backend";
type Execution = {
  id: number; workflow_id: number; workflow_name: string;
  trigger_payload: { event_text?: string; metadata?: Record<string, unknown> };
  decision_output: { decision?: string; confidence?: number; reasoning?: string; error?: string; action_payload?: { message?: string; recipient?: string }; sources?: { filename: string; chunk_id?: number }[] };
  status: string; executed_at: string | null; reviewed_at: string | null; reviewed_by?: string; customer_email?: string; has_action?: boolean;
};

function statusLabel(status: string) {
  if (status === "pending_review" || status === "pending_approval" || status === "ai_evaluation_failed") return "Needs review";
  if (status === "auto_executed" || status === "approved" || status === "auto_completed") return "Reply sent";
  if (status === "rejected") return "Rejected";
  if (status.includes("failed")) return "Send failed";
  return status.replaceAll("_", " ");
}
function isPending(item: Execution) { return ["pending_review", "pending_approval", "ai_evaluation_failed"].includes(item.status); }
function formatDate(value: string | null) { return value ? new Date(value).toLocaleString() : ""; }

export default function ApprovalsPage() {
  const [items, setItems] = useState<Execution[]>([]);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [draft, setDraft] = useState("");
  const [filter, setFilter] = useState<"all" | "pending" | "sent" | "failed">("pending");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const load = useCallback(async (quiet = false) => {
    if (!quiet) setLoading(true);
    try {
      const response = await fetch(`${API}/workflow-executions?limit=200`, { cache: "no-store" });
      const body = await response.json();
      if (!response.ok) throw new Error(body.detail || "Could not load customer emails.");
      setItems(body);
      setError("");
      setSelectedId((previous) => previous && body.some((item: Execution) => item.id === previous) ? previous : body[0]?.id ?? null);
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Could not load customer emails."); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => { void load(); const timer = window.setInterval(() => void load(true), 30_000); return () => window.clearInterval(timer); }, [load]);
  const selected = items.find((item) => item.id === selectedId) || null;
  useEffect(() => { setDraft(selected?.decision_output.action_payload?.message || ""); }, [selectedId, selected?.decision_output.action_payload?.message]);

  const counts = useMemo(() => ({ pending: items.filter(isPending).length, sent: items.filter((item) => ["approved", "auto_executed", "auto_completed"].includes(item.status)).length, failed: items.filter((item) => item.status.includes("failed")).length }), [items]);
  const filtered = items.filter((item) => filter === "all" || filter === "pending" && isPending(item) || filter === "sent" && ["approved", "auto_executed", "auto_completed"].includes(item.status) || filter === "failed" && item.status.includes("failed"));

  async function act(action: "approve" | "reject" | "retry") {
    if (!selected) return;
    setBusy(true); setError(""); setNotice("");
    try {
      const endpoint = action === "retry" ? "retry" : action;
      const response = await fetch(`${API}/workflows/executions/${selected.id}/${endpoint}`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: action === "approve" ? JSON.stringify({ edited_message: draft }) : undefined,
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.detail || `Could not ${action} this reply.`);
      setNotice(action === "reject" ? "Email rejected." : action === "retry" ? "Reply sent." : "Reply approved and sent.");
      await load(true);
    } catch (reason) { setError(reason instanceof Error ? reason.message : `Could not ${action} this reply.`); }
    finally { setBusy(false); }
  }

  return <DashboardLayout active="approvals" title="Email inbox" subtitle="Review customer messages, edit AI drafts, and send replies." actions={<button className="button-secondary" disabled={busy} onClick={() => void load(true)}>Refresh</button>}>
    {error && <div className="inline-error" role="alert">{error}</div>}{notice && <div className="inline-success" role="status">{notice}</div>}
    <div className="inbox-summary"><div><span>Needs review</span><strong>{counts.pending}</strong></div><div><span>Replies sent</span><strong>{counts.sent}</strong></div><div><span>Send failed</span><strong>{counts.failed}</strong></div></div>
    <div className="inbox-workspace">
      <section className="inbox-list-panel">
        <div className="inbox-filter-row">{(["pending", "all", "sent", "failed"] as const).map((key) => <button type="button" key={key} className={filter === key ? "selected" : ""} onClick={() => setFilter(key)}>{key === "pending" ? "Needs review" : key === "all" ? "All emails" : key === "sent" ? "Sent" : "Failed"}</button>)}</div>
        {loading && !items.length ? <div className="inbox-empty">Loading email…</div> : filtered.length ? filtered.map((item) => <button type="button" key={item.id} className={`inbox-list-item ${selectedId === item.id ? "selected" : ""}`} onClick={() => setSelectedId(item.id)}>
          <span className="email-avatar">{(item.customer_email || "?").slice(0, 1).toUpperCase()}</span><span className="inbox-list-copy"><strong>{item.customer_email || "Customer"}</strong><span>{item.trigger_payload.metadata?.subject?.toString() || item.trigger_payload.event_text || "Customer email"}</span><small>{formatDate(item.executed_at)}</small></span><i className={`inbox-status inbox-status-${isPending(item) ? "pending" : item.status.includes("failed") ? "failed" : "sent"}`} />
        </button>) : <div className="inbox-empty">{filter === "pending" ? "You’re all caught up." : "No emails in this view yet."}</div>}
      </section>
      <section className="inbox-detail-panel">
        {selected ? <>
          <div className="inbox-detail-head"><div><div className="settings-kicker">{statusLabel(selected.status).toUpperCase()}</div><h2>{selected.trigger_payload.metadata?.subject?.toString() || "Customer email"}</h2></div><span>{formatDate(selected.executed_at)}</span></div>
          <div className="inbox-sender"><span className="email-avatar">{(selected.customer_email || "?").slice(0, 1).toUpperCase()}</span><div><strong>{selected.customer_email}</strong><small>To your support inbox</small></div></div>
          <article className="inbound-message">{selected.trigger_payload.event_text || "The original email content is unavailable."}</article>
          <div className="ai-explanation"><div className="ai-explanation-title"><span>Loopdesk draft</span>{selected.decision_output.confidence != null && <small>{Math.round(selected.decision_output.confidence * 100)}% confidence</small>}</div><p>{selected.decision_output.reasoning || "No explanation was returned."}</p></div>
          {isPending(selected) ? <label className="reply-editor-label">Reply to customer<textarea value={draft} onChange={(event) => setDraft(event.target.value)} rows={7} placeholder="Write a reply before sending…" /></label> : <div className="reply-preview"><div className="settings-kicker">REPLY</div>{selected.decision_output.action_payload?.message || "No reply text was saved."}</div>}
          {!!selected.decision_output.sources?.length && <div className="source-pills"><span>Policy sources</span>{selected.decision_output.sources.map((source, index) => <small key={`${source.filename}-${index}`}>{source.filename}{source.chunk_id ? ` · passage ${source.chunk_id}` : ""}</small>)}</div>}
          {selected.status.includes("failed") && selected.has_action && <div className="inbox-detail-actions"><button className="button-primary" disabled={busy} onClick={() => void act("retry")}>{busy ? "Sending…" : "Retry reply"}</button></div>}
          {isPending(selected) && <div className="inbox-detail-actions"><button className="button-secondary reject-button" disabled={busy} onClick={() => void act("reject")}>Reject</button><button className="button-primary" disabled={busy || !draft.trim() || !selected.has_action} title={!selected.has_action ? "Connect Resend in Profile to send replies" : ""} onClick={() => void act("approve")}>{busy ? "Sending…" : "Approve & send"}</button></div>}
          {!selected.has_action && isPending(selected) && <small className="settings-footnote">Connect Resend in Profile before approving a reply.</small>}
        </> : <div className="inbox-empty inbox-detail-empty">Choose an email to view its message and reply.</div>}
      </section>
    </div>
  </DashboardLayout>;
}
