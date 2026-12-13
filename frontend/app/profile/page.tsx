"use client";

import { useEffect, useState } from "react";
import { DashboardLayout, useAuth } from "../components";

export default function ProfilePage() {
  const { user, refresh } = useAuth();
  const [displayName, setDisplayName] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    const timer = window.setTimeout(() => {
      if (user?.name) setDisplayName(user.name);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [user?.name]);

  async function saveProfileName(e: React.FormEvent) {
    e.preventDefault();
    if (!displayName.trim()) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const res = await fetch("/api/auth/update-profile", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: displayName.trim() }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "Could not update profile.");
      await refresh();
      setNotice("Profile updated successfully.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update profile.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <DashboardLayout
      active="profile"
      title="Account & Profile Settings"
      subtitle="Manage your profile identity, active session, and account security."
    >
      {(error || notice) && (
        <div className={error ? "inline-error workflow-notice" : "workflow-success workflow-notice"} style={{ marginBottom: "20px" }}>
          <span>{error || notice}</span>
          <button type="button" onClick={() => { setError(""); setNotice(""); }}>×</button>
        </div>
      )}

      <div className="profile-settings-grid">
        <div className="card" style={{ padding: "28px", textAlign: "center", display: "flex", flexDirection: "column", alignItems: "center" }}>
          <div style={{ display: "inline-flex", alignItems: "center", gap: "6px", padding: "3px 10px", borderRadius: "99px", background: "rgba(16,185,129,0.15)", border: "1px solid rgba(16,185,129,0.3)", color: "#34d399", fontSize: "11px", fontWeight: 600, marginBottom: "20px" }}>
            <span style={{ width: "6px", height: "6px", borderRadius: "50%", background: "#34d399" }} />
            Active Session
          </div>
          {user?.picture ? (
            <img
              src={user.picture}
              alt={user.name}
              style={{ width: "72px", height: "72px", borderRadius: "16px", marginBottom: "14px", border: "2px solid rgba(255,255,255,0.15)" }}
              referrerPolicy="no-referrer"
            />
          ) : (
            <div
              style={{
                width: "72px",
                height: "72px",
                borderRadius: "16px",
                background: "linear-gradient(135deg, #6366f1, #3b82f6)",
                color: "#ffffff",
                display: "grid",
                placeItems: "center",
                fontSize: "26px",
                fontWeight: 700,
                marginBottom: "14px",
                border: "2px solid rgba(255,255,255,0.15)",
              }}
            >
              {user?.name?.slice(0, 1).toUpperCase() || "U"}
            </div>
          )}
          <h2 style={{ fontSize: "18px", fontWeight: 700, color: "#ffffff", margin: "0 0 4px" }}>
            {user?.name || "Support Operator"}
          </h2>
          <p style={{ margin: "0 0 16px", fontSize: "12.5px", color: "var(--text-secondary)" }}>
            {user?.email || "operator@loopdesk.io"}
          </p>
          <span style={{ fontSize: "11.5px", color: "#34d399", display: "flex", alignItems: "center", gap: "6px", marginBottom: "24px" }}>
            ✓ Account verified &amp; active
          </span>
          <form action="/api/auth/logout" method="post" style={{ width: "100%", marginTop: "auto" }}>
            <button
              type="submit"
              className="btn-secondary"
              style={{ width: "100%", justifyContent: "center", color: "#fb7185", borderColor: "rgba(244,63,94,0.3)" }}
            >
              Sign out (Revoke session)
            </button>
          </form>
        </div>

        <div className="card" style={{ padding: "28px", display: "flex", flexDirection: "column", gap: "20px" }}>
          <div>
            <h3 style={{ margin: "0 0 4px", fontSize: "16px", color: "#ffffff" }}>Personal Information</h3>
            <p style={{ margin: 0, fontSize: "12px", color: "var(--text-secondary)" }}>
              Authenticated identity information verified by signed HTTP-only session cookie.
            </p>
          </div>

          <form onSubmit={(e) => void saveProfileName(e)} style={{ display: "flex", flexDirection: "column", gap: "12px", fontSize: "13px" }}>
            <label style={{ display: "flex", flexDirection: "column", gap: "6px", color: "var(--text-muted)" }}>
              Full name
              <div style={{ display: "flex", gap: "8px" }}>
                <input
                  type="text"
                  minLength={2}
                  required
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  style={{ flex: 1 }}
                />
                <button type="submit" className="button-primary" style={{ padding: "8px 16px", fontSize: "12.5px" }} disabled={busy}>
                  {busy ? "Saving…" : "Save"}
                </button>
              </div>
            </label>

            <div style={{ display: "flex", justifyContent: "space-between", padding: "12px 16px", borderRadius: "8px", background: "#0e111a", border: "1px solid var(--border-subtle)" }}>
              <span style={{ color: "var(--text-muted)" }}>Email address:</span>
              <div style={{ display: "flex", gap: "8px", alignItems: "center" }}>
                <strong style={{ color: "#ffffff" }}>{user?.email || "—"}</strong>
                <span style={{ padding: "1px 6px", borderRadius: "99px", background: "rgba(16,185,129,0.15)", color: "#34d399", fontSize: "10px", fontWeight: 600 }}>Verified</span>
              </div>
            </div>

            <div style={{ display: "flex", justifyContent: "space-between", padding: "12px 16px", borderRadius: "8px", background: "#0e111a", border: "1px solid var(--border-subtle)" }}>
              <span style={{ color: "var(--text-muted)" }}>Account ID:</span>
              <code style={{ color: "#a5b4fc" }}>{user?.sub || "default"}</code>
            </div>
          </form>

          <div style={{ padding: "14px 18px", borderRadius: "10px", background: "rgba(99,102,241,0.08)", border: "1px solid rgba(99,102,241,0.25)", fontSize: "12px", color: "#c7d2fe", display: "flex", gap: "10px", alignItems: "center" }}>
            <span>🔒</span>
            <span>All documents, Copilot chats, workflows, and execution logs are strictly isolated to your account ID.</span>
          </div>
        </div>
      </div>
    </DashboardLayout>
  );
}
