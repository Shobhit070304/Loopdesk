"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import { DashboardLayout, useAuth } from "../components";

type Usage = {
  plan: string;
  period: string;
  usage: { documents: number; workflows: number; customer_emails: number; policy_questions: number; total_runs: number; pending_review: number };
  limits: { documents: number; workflows: number; customer_emails: number; policy_questions: number; file_size_bytes: number };
  email_connected: boolean;
};
type EmailSettings = { connected: boolean; inbound_address: string | null; from_address: string | null; from_name: string };

function Meter({ label, used, cap, suffix = "" }: { label: string; used: number; cap: number; suffix?: string }) {
  const percent = Math.min(100, Math.round((used / Math.max(cap, 1)) * 100));
  return <div className="usage-item">
    <div className="usage-item-head"><span>{label}</span><strong>{used} / {cap}{suffix}</strong></div>
    <div className="usage-meter"><span style={{ width: `${percent}%` }} /></div>
  </div>;
}

export default function ProfilePage() {
  const { user } = useAuth();
  const [usage, setUsage] = useState<Usage | null>(null);
  const [email, setEmail] = useState<EmailSettings>({ connected: false, inbound_address: null, from_address: null, from_name: "Support" });
  const [apiKey, setApiKey] = useState("");
  const [inboundAddress, setInboundAddress] = useState("");
  const [fromAddress, setFromAddress] = useState("");
  const [fromName, setFromName] = useState("Support");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [usageResponse, emailResponse] = await Promise.all([
        fetch("/api/backend/account/usage", { cache: "no-store" }),
        fetch("/api/backend/email/settings", { cache: "no-store" }),
      ]);
      if (!usageResponse.ok || !emailResponse.ok) throw new Error("Could not load your account settings.");
      const [usageData, emailData] = await Promise.all([usageResponse.json(), emailResponse.json()]);
      setUsage(usageData);
      setEmail(emailData);
      setInboundAddress(emailData.inbound_address || "");
      setFromAddress(emailData.from_address || "");
      setFromName(emailData.from_name || "Support");
      setError("");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not load account settings.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  async function saveEmail(event: FormEvent) {
    event.preventDefault();
    setBusy(true); setError(""); setMessage("");
    try {
      const response = await fetch("/api/backend/email/settings", {
        method: "PUT", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ api_key: apiKey || undefined, inbound_address: inboundAddress, from_address: fromAddress, from_name: fromName }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.detail || "Could not connect Resend.");
      setApiKey(""); setMessage(result.message || "Email inbox connected."); await load();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not connect Resend.");
    } finally { setBusy(false); }
  }

  async function disconnectEmail() {
    if (!window.confirm("Disconnect the Resend inbox? New email will stop syncing.")) return;
    setBusy(true); setError(""); setMessage("");
    try {
      const response = await fetch("/api/backend/email/settings", { method: "DELETE" });
      if (!response.ok) throw new Error("Could not disconnect the Resend inbox.");
      setMessage("Resend inbox disconnected."); await load();
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Could not disconnect the inbox."); }
    finally { setBusy(false); }
  }

  return (
    <DashboardLayout active="profile" title="Account & plan" subtitle="Your account, free plan usage, and email connection.">
      {error && <div className="inline-error" role="alert">{error}</div>}
      {message && <div className="inline-success" role="status">{message}</div>}
      <div className="profile-stack">
        <section className="settings-card profile-account-card">
          <div className="profile-account-summary">
            <div className="account-identity">
              {user?.picture ? <img src={user.picture} alt="" referrerPolicy="no-referrer" /> : <div className="account-avatar">{(user?.name || user?.email || "U").slice(0, 1).toUpperCase()}</div>}
              <div><div className="settings-kicker">YOUR ACCOUNT</div><h2>{user?.name || "Account"}</h2><p>{user?.email || "—"}</p></div>
            </div>
            <div className="profile-account-actions"><span className="plan-pill"><i /> Free plan</span><form action="/api/auth/logout" method="post"><button type="submit" className="button-secondary">Sign out</button></form></div>
          </div>
          <div className="profile-account-meta"><span>ACCOUNT ID</span><code>{user?.sub || "—"}</code></div>
        </section>

        <section className="settings-card profile-usage-card">
          <div className="settings-card-heading"><div><div className="settings-kicker">PLAN OVERVIEW</div><h2>Free plan usage</h2></div><span className="plan-pill">{usage?.plan || "Free"}</span></div>
          {loading || !usage ? <p className="settings-muted">Loading your usage…</p> : <>
            <p className="settings-muted">Resets at the start of each month · {usage.period}</p>
            <div className="usage-list profile-usage-grid">
              <Meter label="Customer emails" used={usage.usage.customer_emails} cap={usage.limits.customer_emails} suffix=" / month" />
              <Meter label="Policy Copilot questions" used={usage.usage.policy_questions} cap={usage.limits.policy_questions} suffix=" / month" />
              <Meter label="Knowledge documents" used={usage.usage.documents} cap={usage.limits.documents} />
              <Meter label="Email workflow" used={usage.usage.workflows} cap={usage.limits.workflows} />
            </div>
            <p className="settings-footnote">Each customer email counts once toward your Loopdesk allowance. Resend also applies its own account limits to received and sent messages.</p>
          </>}
        </section>

        <section className="settings-card profile-email-card">
          <div className="settings-card-heading"><div><div className="settings-kicker">EMAIL ONLY</div><h2>Connect Resend</h2></div><span className={`connection-pill ${email.connected ? "connected" : ""}`}>{email.connected ? "Connected" : "Not connected"}</span></div>
          <div className="email-settings-layout">
            <div className="email-settings-guide">
              <p className="settings-muted">Loopdesk checks your Resend inbox every 30 seconds. New messages are matched to your support knowledge and queued for review or replied to by email.</p>
              <div className="setup-steps-heading">Before you connect</div>
              <ol className="setup-steps">
                <li>Create an inbox in your <a href="https://resend.com/inboxes" target="_blank" rel="noreferrer">Resend account</a> and verify a sending domain.</li>
                <li>Use a full access Resend API key so Loopdesk can read inbox threads and send replies.</li>
                <li>Use the Resend inbox address for incoming support mail. Replies are sent from that inbox.</li>
              </ol>
              <p className="email-settings-security">Your API key is encrypted before storage and is never shown again.</p>
            </div>
            <div className="email-settings-form-panel">
              <form className="email-settings-form" onSubmit={(event) => void saveEmail(event)}>
                <label>Resend API key<input type="password" autoComplete="new-password" value={apiKey} onChange={(event) => setApiKey(event.target.value)} placeholder={email.connected ? "Saved securely · leave blank to keep it" : "re_…"} /></label>
                <div className="settings-form-row">
                  <label>Resend inbox address<input required type="email" value={inboundAddress} onChange={(event) => setInboundAddress(event.target.value)} placeholder="support@yourdomain.com" /></label>
                  <label>From address<input required type="email" value={fromAddress} onChange={(event) => setFromAddress(event.target.value)} placeholder="help@yourdomain.com" /></label>
                </div>
                <label>Sender name<input required maxLength={80} value={fromName} onChange={(event) => setFromName(event.target.value)} placeholder="Your Support Team" /></label>
                <div className="settings-form-actions"><button className="button-primary" type="submit" disabled={busy}>{busy ? "Saving…" : email.connected ? "Save email settings" : "Connect inbox"}</button>{email.connected && <button className="button-secondary" type="button" disabled={busy} onClick={() => void disconnectEmail()}>Disconnect</button>}</div>
              </form>
              <p className="settings-footnote">The key is used only to read this inbox and send customer replies through Resend.</p>
            </div>
          </div>
        </section>
      </div>
    </DashboardLayout>
  );
}
