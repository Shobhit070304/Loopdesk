"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { GoogleSignIn } from "./login/GoogleSignIn";

export type UserProfile = {
  sub: string;
  email: string;
  name: string;
  picture?: string;
};
type AuthState = { user: UserProfile | null; loading: boolean; refresh: () => Promise<void> };
const AuthContext = createContext<AuthState>({ user: null, loading: true, refresh: async () => {} });

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const refresh = useCallback(async () => {
    try {
      const response = await fetch("/api/auth/session", { cache: "no-store" });
      const data = await response.json();
      setUser(data.user ?? null);
    } catch {
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => { void refresh(); }, 0);
    return () => window.clearTimeout(timer);
  }, [refresh]);

  return <AuthContext.Provider value={{ user, loading, refresh }}>{children}</AuthContext.Provider>;
}

export function useAuth() { return useContext(AuthContext); }

export function EmailAuthForm({ onSignedIn }: { onSignedIn?: () => void }) {
  const [mode, setMode] = useState<"login" | "register">("login");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const endpoint = mode === "login" ? "/api/auth/login" : "/api/auth/register";
      const payload = mode === "login" ? { email, password } : { name, email, password };
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "Authentication failed.");
      if (onSignedIn) onSignedIn();
      window.location.assign("/dashboard");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Authentication failed.");
      setBusy(false);
    }
  }

  return (
    <div style={{ width: "100%", textAlign: "left", marginBottom: "14px" }}>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "6px", marginBottom: "12px", background: "rgba(255,255,255,0.04)", padding: "4px", borderRadius: "10px" }}>
        <button
          type="button"
          onClick={() => { setMode("login"); setError(""); }}
          style={{
            padding: "6px",
            borderRadius: "7px",
            border: "none",
            fontSize: "12px",
            fontWeight: 600,
            cursor: "pointer",
            background: mode === "login" ? "rgba(99,102,241,0.22)" : "transparent",
            color: mode === "login" ? "#ffffff" : "var(--text-secondary)",
          }}
        >
          Sign In
        </button>
        <button
          type="button"
          onClick={() => { setMode("register"); setError(""); }}
          style={{
            padding: "6px",
            borderRadius: "7px",
            border: "none",
            fontSize: "12px",
            fontWeight: 600,
            cursor: "pointer",
            background: mode === "register" ? "rgba(99,102,241,0.22)" : "transparent",
            color: mode === "register" ? "#ffffff" : "var(--text-secondary)",
          }}
        >
          Create Account
        </button>
      </div>

      <form onSubmit={(e) => void submit(e)} style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
        {mode === "register" && (
          <input
            type="text"
            required
            minLength={2}
            placeholder="Full name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            style={{ width: "100%", fontSize: "13px", padding: "9px 12px" }}
          />
        )}
        <input
          type="email"
          required
          placeholder="Email address"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          style={{ width: "100%", fontSize: "13px", padding: "9px 12px" }}
        />
        <input
          type="password"
          required
          minLength={mode === "register" ? 8 : 1}
          placeholder={mode === "register" ? "Password (min 8 characters)" : "Password"}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          style={{ width: "100%", fontSize: "13px", padding: "9px 12px" }}
        />
        {error && <p className="login-error" role="alert" style={{ margin: "2px 0" }}>{error}</p>}
        <button type="submit" className="button-primary" disabled={busy} style={{ width: "100%", marginTop: "4px" }}>
          {busy ? "Please wait…" : mode === "login" ? "Sign in with Email" : "Create Account"}
        </button>
      </form>
    </div>
  );
}

export function DemoSignInButton({ onSignedIn }: { onSignedIn?: () => void }) {
  const [busy, setBusy] = useState(false);

  async function handleDemoLogin() {
    setBusy(true);
    try {
      const res = await fetch("/api/auth/demo", { method: "POST" });
      if (res.ok) {
        if (onSignedIn) onSignedIn();
        window.location.assign("/dashboard");
      }
    } catch {
      // fallback
    } finally {
      setBusy(false);
    }
  }

  return (
    <button
      type="button"
      className="demo-login-btn"
      disabled={busy}
      onClick={() => void handleDemoLogin()}
    >
      <span>⚡</span> {busy ? "Entering Workspace…" : "Explore Demo Account (Instant Access)"}
    </button>
  );
}

export function AppAccessBoundary({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const { user, loading, refresh } = useAuth();
  const isPublic = pathname === "/" || pathname === "/login" || pathname === "/help" || pathname === "/blogs" || pathname.startsWith("/blogs/");

  if (isPublic) return <>{children}</>;

  if (loading) {
    return (
      <div style={{ minHeight: "100vh", display: "flex", justifyContent: "center", alignItems: "center", gap: "12px", color: "var(--text-secondary)" }}>
        <span style={{ width: "16px", height: "16px", border: "2px solid rgba(99,102,241,0.2)", borderTopColor: "#6366f1", borderRadius: "50%", animation: "spin 0.7s linear infinite" }} />
        <span>Loading Loopdesk…</span>
      </div>
    );
  }

  if (!user) {
    return (
      <main className="login-page">
        <div className="login-card">
          <BrandMark size={44} />
          <h1>Welcome to Loopdesk</h1>
          <p className="login-copy">Sign in to access your customer operations copilot, policy documents, and automated email workflows.</p>
          <EmailAuthForm onSignedIn={() => void refresh()} />
          <div className="login-divider">or continue with Google</div>
          <GoogleSignIn />
          <div className="login-divider">or explore immediately</div>
          <DemoSignInButton onSignedIn={() => void refresh()} />
          <p style={{ marginTop: "20px", fontSize: "11px", color: "var(--text-muted)" }}>
            256-bit encrypted session cookie · OAuth 2.0 verified
          </p>
        </div>
      </main>
    );
  }

  return <>{children}</>;
}

export function BrandMark({ size = 32, className = "" }: { size?: number; className?: string }) {
  return (
    <span
      className={`brand-mark ${className}`.trim()}
      style={{
        width: size,
        height: size,
        minWidth: size,
        minHeight: size,
      }}
      aria-hidden="true"
    >
      <svg
        viewBox="0 0 32 32"
        fill="none"
        style={{ width: "100%", height: "100%" }}
      >
        <defs>
          <linearGradient id="bm-grad" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#818cf8" />
            <stop offset="50%" stopColor="#6366f1" />
            <stop offset="100%" stopColor="#06b6d4" />
          </linearGradient>
        </defs>
        <path
          d="M10 16c0-3.314 2.686-6 6-6s6 2.686 6 6-2.686 6-6 6"
          stroke="url(#bm-grad)"
          strokeWidth="2.8"
          strokeLinecap="round"
        />
        <path
          d="M22 16c0 3.314-2.686 6-6 6s-6-2.686-6-6 2.686-6 6-6"
          stroke="url(#bm-grad)"
          strokeWidth="2.8"
          strokeLinecap="round"
          strokeDasharray="14 12"
        />
        <circle cx="16" cy="16" r="2.4" fill="#38bdf8" />
      </svg>
    </span>
  );
}

export type NavSection = "home" | "documents" | "ask" | "workflows" | "approvals" | "profile" | "help" | "dashboard" | "blogs";

const sidebarNavItems: { href: string; label: string; id: NavSection }[] = [
  { href: "/dashboard", label: "Analytics", id: "dashboard" },
  { href: "/workflows", label: "Workflows", id: "workflows" },
  { href: "/approvals", label: "Review Queue", id: "approvals" },
  { href: "/documents", label: "Knowledge Base", id: "documents" },
  { href: "/ask", label: "Policy Copilot", id: "ask" },
];

export function DashboardLayout({
  active,
  title,
  subtitle,
  actions,
  children,
  flush = false,
}: {
  active: NavSection;
  title?: string;
  subtitle?: string;
  actions?: ReactNode;
  children: ReactNode;
  flush?: boolean;
}) {
  const pathname = usePathname();
  const { user } = useAuth();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => setMobileMenuOpen(false), 0);
    return () => window.clearTimeout(timer);
  }, [pathname]);

  return (
    <div className="dashboard-root">
      {mobileMenuOpen && (
        <div
          className="mobile-sidebar-backdrop"
          onClick={() => setMobileMenuOpen(false)}
          aria-hidden="true"
        />
      )}

      <aside className={`dashboard-sidebar ${mobileMenuOpen ? "mobile-open" : ""}`}>
        <div className="sidebar-header">
          <Link href="/" className="brand">
            <BrandMark size={28} />
            <span>Loop<span className="brand-light">desk</span></span>
          </Link>
          <button
            type="button"
            className="mobile-sidebar-close"
            onClick={() => setMobileMenuOpen(false)}
            aria-label="Close navigation"
          >
            ✕
          </button>
        </div>

        <nav className="sidebar-nav" aria-label="Dashboard Navigation">
          <div className="sidebar-section-title">Navigation</div>
          {sidebarNavItems.map((item) => {
            const isActive = pathname === item.href || active === item.id;
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setMobileMenuOpen(false)}
                className={`sidebar-nav-item ${isActive ? "active" : ""}`}
              >
                <span>{item.label}</span>
                {item.id === "workflows" && (
                  <span className="sidebar-item-badge">Trace</span>
                )}
              </Link>
            );
          })}
        </nav>

        <div className="sidebar-footer">
          <Link href="/profile" className="sidebar-user" title="Open Account Settings" onClick={() => setMobileMenuOpen(false)}>
            {user?.picture ? (
              <img
                src={user.picture}
                alt=""
                className="sidebar-avatar"
                referrerPolicy="no-referrer"
              />
            ) : (
              <div className="sidebar-avatar">
                {(user?.name || user?.email || "U").slice(0, 1).toUpperCase()}
              </div>
            )}
            <div className="sidebar-user-info">
              <span className="sidebar-user-name">{user?.name || "Support Operator"}</span>
              <span className="sidebar-user-email">{user?.email || "operator@loopdesk.io"}</span>
            </div>
          </Link>
          <form action="/api/auth/logout" method="post">
            <button type="submit" className="sidebar-logout-btn" title="Sign out of account">
              Sign out
            </button>
          </form>
        </div>
      </aside>

      <div className="dashboard-main">
        <header className="dashboard-topbar">
          <div className="dashboard-breadcrumbs">
            <button
              type="button"
              className="mobile-hamburger-btn"
              onClick={() => setMobileMenuOpen((open) => !open)}
              aria-label="Toggle navigation"
            >
              ☰
            </button>
            <Link href="/dashboard">Loopdesk</Link>
            <span>/</span>
            <span className="active" style={{ textTransform: "capitalize" }}>
              {title || active}
            </span>
          </div>

          <div className="dashboard-topbar-actions">
            {actions}
            <Link
              href="/profile"
              className="topbar-user-btn"
              title="Profile & Settings"
            >
              {user?.picture ? (
                <img
                  src={user.picture}
                  alt=""
                  style={{ width: "20px", height: "20px", borderRadius: "50%" }}
                  referrerPolicy="no-referrer"
                />
              ) : (
                <span style={{ width: "20px", height: "20px", borderRadius: "50%", background: "#6366f1", display: "grid", placeItems: "center", fontSize: "11px", fontWeight: 700 }}>
                  {(user?.name || user?.email || "U").slice(0, 1).toUpperCase()}
                </span>
              )}
              <span>Profile</span>
            </Link>
          </div>
        </header>

        <main className={`dashboard-content ${flush ? "dashboard-content-flush" : ""}`}>
          {!flush && (title || subtitle) && (
            <div style={{ marginBottom: "24px" }}>
              {title && (
                <h1 style={{ fontSize: "26px", fontWeight: 700, margin: "0 0 6px", color: "#ffffff", letterSpacing: "-0.03em" }}>
                  {title}
                </h1>
              )}
              {subtitle && (
                <p style={{ margin: 0, fontSize: "13.5px", color: "var(--text-secondary)" }}>
                  {subtitle}
                </p>
              )}
            </div>
          )}
          {children}
        </main>
      </div>
    </div>
  );
}

export function Nav({ active }: { active?: NavSection }) {
  const pathname = usePathname();
  const { user } = useAuth();
  void active;

  return (
    <header className="topbar">
      <div className="topbar-inner">
        <Link href="/" className="brand">
          <BrandMark />
          <span>Loop<span className="brand-light">desk</span></span>
        </Link>
        <nav className="main-nav" aria-label="Main navigation">
          <Link href="/#features" className="nav-link">
            Features
          </Link>
          <Link href="/blogs" className={pathname === "/blogs" || pathname.startsWith("/blogs/") ? "nav-link active" : "nav-link"}>
            Architecture
          </Link>
          <Link href="/help" className={pathname === "/help" ? "nav-link active" : "nav-link"}>
            Docs
          </Link>
          <Link href="/dashboard" className={pathname === "/dashboard" ? "nav-link active" : "nav-link"}>
            Dashboard
          </Link>
        </nav>
        <div className="nav-actions">
          {user ? (
            <>
              <Link
                href="/dashboard"
                className="button-primary"
                style={{ padding: "8px 15px", fontSize: "12.5px" }}
              >
                Open App <span>→</span>
              </Link>
              <Link
                href="/profile"
                className="nav-profile-btn"
                title={user.name || user.email || "Profile & Account"}
              >
                {user.picture ? (
                  <img
                    src={user.picture}
                    alt="Profile"
                    className="nav-profile-img"
                    referrerPolicy="no-referrer"
                  />
                ) : (
                  <span className="nav-profile-initial">
                    {(user.name || user.email || "U").slice(0, 1).toUpperCase()}
                  </span>
                )}
              </Link>
            </>
          ) : (
            <>
              <Link href="/login" className="nav-link" style={{ fontSize: "13px" }}>
                Sign in
              </Link>
              <Link href="/login" className="button-primary" style={{ padding: "8px 16px", fontSize: "12.5px" }}>
                Get started <span>→</span>
              </Link>
            </>
          )}
        </div>
      </div>
    </header>
  );
}

export function SectionLabel({ children }: { children: ReactNode }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: "10px", color: "var(--text-muted)", fontSize: "11px", fontWeight: 700, letterSpacing: "0.12em", textTransform: "uppercase", marginBottom: "16px" }}>
      <span style={{ width: "7px", height: "7px", borderRadius: "50%", background: "#6366f1" }} />
      <span>{children}</span>
      <span style={{ height: "1px", flex: 1, background: "linear-gradient(90deg, rgba(255,255,255,0.1), transparent)" }} />
    </div>
  );
}
