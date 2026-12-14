"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { DashboardLayout } from "../components";

type Metrics = { summary: { total_email_requests: number; pending_review: number; replies_sent: number; failed: number; documents: number; workflows: number }; recent_email_activity: { date: string; count: number }[] };
type EmailItem = { id: number; from: string; subject: string; status: string; received_at: string };
type Settings = { connected: boolean; inbound_address?: string | null };

export default function DashboardPage() {
  const [metrics, setMetrics] = useState<Metrics | null>(null);
  const [emails, setEmails] = useState<EmailItem[]>([]);
  const [settings, setSettings] = useState<Settings | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(async (quiet = false) => {
    if (quiet) setRefreshing(true); else setLoading(true);
    try {
      const responses = await Promise.all([
        fetch("/api/backend/analytics", { cache: "no-store" }),
        fetch("/api/backend/customer-emails?limit=5", { cache: "no-store" }),
        fetch("/api/backend/email/settings", { cache: "no-store" }),
      ]);
      if (responses.some((response) => !response.ok)) throw new Error("Could not load workspace data.");
      const [metricsData, emailData, settingsData] = await Promise.all(responses.map((response) => response.json()));
      setMetrics(metricsData); setEmails(emailData); setSettings(settingsData); setError("");
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Could not load workspace data."); }
    finally { setLoading(false); setRefreshing(false); }
  }, []);

  useEffect(() => { void load(); }, [load]);
  const stats = metrics?.summary;
  const bars = metrics?.recent_email_activity || [];
  const maxDay = Math.max(1, ...bars.map((item) => item.count));

  return <DashboardLayout active="dashboard" title="Overview" subtitle="Your email support workspace, at a glance." actions={<button className="button-secondary" onClick={() => void load(true)} disabled={refreshing}>{refreshing ? "Refreshing…" : "Refresh"}</button>}>
    {error && <div className="inline-error" role="alert">{error}</div>}
    {!loading && settings && !settings.connected && <section className="setup-banner"><div><span className="setup-banner-icon">✳</span><div><strong>Connect your support inbox to get started</strong><p>Add a Resend inbox and create your email workflow to start processing customer messages.</p></div></div><Link href="/profile" className="button-primary">Set up email <span>→</span></Link></section>}
    {loading && !metrics ? <div className="settings-card dashboard-loading">Loading workspace…</div> : stats && <>
      <div className="dashboard-stat-grid">
        <article className="dashboard-stat-card"><span>Customer emails</span><strong>{stats.total_email_requests}</strong><small>Received and processed</small></article>
        <article className="dashboard-stat-card"><span>Waiting for review</span><strong>{stats.pending_review}</strong><small>Needs a human decision</small></article>
        <article className="dashboard-stat-card"><span>Replies sent</span><strong>{stats.replies_sent}</strong><small>Sent through Resend</small></article>
        <article className="dashboard-stat-card"><span>Policy documents</span><strong>{stats.documents}</strong><small>Available to the workflow</small></article>
      </div>
      <div className="dashboard-content-grid">
        <section className="settings-card activity-card"><div className="settings-card-heading"><div><div className="settings-kicker">LAST 7 DAYS</div><h2>Incoming email</h2></div><span className="settings-muted">Actual received messages</span></div>
          {bars.length ? <div className="activity-bars">{bars.map((item) => <div className="activity-day" key={item.date} title={`${item.count} emails`}><div className="activity-bar-track"><span style={{ height: `${Math.max(item.count ? 10 : 2, item.count / maxDay * 100)}%` }} /></div><small>{new Date(`${item.date}T00:00:00`).toLocaleDateString(undefined, { weekday: "short" })}</small></div>)}</div> : <div className="empty-activity"><span>No emails in the last seven days</span><small>Messages will appear here as soon as your inbox receives them.</small></div>}
        </section>
        <section className="settings-card recent-email-card"><div className="settings-card-heading"><div><div className="settings-kicker">CUSTOMER EMAIL</div><h2>Recent requests</h2></div><Link href="/approvals" className="quiet-link">Open inbox →</Link></div>
          {emails.length ? <div className="recent-email-list">{emails.map((item) => <Link className="recent-email-row" href="/approvals" key={item.id}><span className="email-avatar">{item.from.slice(0, 1).toUpperCase()}</span><span className="recent-email-copy"><strong>{item.subject || "(no subject)"}</strong><small>{item.from} · {new Date(item.received_at).toLocaleDateString()}</small></span><span className={`status-dot status-${item.status === "pending_review" ? "pending" : item.status.includes("failed") ? "failed" : "done"}`} /></Link>)}</div> : <div className="empty-activity"><span>No customer requests yet</span><small>Once connected, new customer emails will show here.</small></div>}
        </section>
      </div>
      <section className="dashboard-next-steps"><div><strong>Workspace setup</strong><span>{settings?.connected ? "Resend inbox connected" : "Connect a Resend inbox"}</span><span>{stats.workflows ? "Email workflow ready" : "Create your email workflow"}</span><span>{stats.documents ? `${stats.documents} policy document${stats.documents === 1 ? "" : "s"} uploaded` : "Upload a policy document"}</span></div><nav><Link href="/workflows">Workflow</Link><Link href="/documents">Knowledge base</Link><Link href="/profile">Account & limits</Link></nav></section>
    </>}
  </DashboardLayout>;
}
