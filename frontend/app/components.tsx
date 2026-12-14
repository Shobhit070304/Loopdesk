"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { GoogleSignIn } from "./login/GoogleSignIn";

export type UserProfile = { sub: string; email: string; name: string; picture?: string };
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

export function AppAccessBoundary({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const { user, loading, refresh } = useAuth();
  const isPublic = pathname === "/" || pathname === "/login";

  if (isPublic) return <>{children}</>;

  if (loading) {
    return (
      <div style={{ minHeight: "100vh", display: "flex", justifyContent: "center", alignItems: "center", gap: "12px", color: "var(--text-secondary)" }}>
        <span style={{ width: "16px", height: "16px", border: "2px solid var(--border-subtle)", borderTopColor: "var(--accent-primary)", borderRadius: "50%", animation: "spin 0.7s linear infinite" }} />
        <span>Loading workspace…</span>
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
          <GoogleSignIn />
          <p style={{ marginTop: "20px", fontSize: "11px", color: "var(--text-muted)" }}>
            Create a free workspace or sign in with Google.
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
      <svg viewBox="0 0 32 32" fill="none" style={{ width: "100%", height: "100%" }}>
        <defs>
          <linearGradient id="loopdesk-mark" x1="4" y1="3" x2="29" y2="29" gradientUnits="userSpaceOnUse">
            <stop stopColor="#f4f4f5" />
            <stop offset="1" stopColor="#8b8d91" />
          </linearGradient>
        </defs>
        <rect x="2.75" y="2.75" width="26.5" height="26.5" rx="9" fill="#26272a" stroke="#ffffff" strokeOpacity=".16" />
        <path d="M11 8.5v15h10" stroke="url(#loopdesk-mark)" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M16.5 10.5h4a3.25 3.25 0 1 1 0 6.5h-4" stroke="url(#loopdesk-mark)" strokeWidth="2.1" strokeLinecap="round" />
        <circle cx="21.5" cy="21.5" r="1.15" fill="#e4e4e7" />
      </svg>
    </span>
  );
}

export type NavSection = "home" | "documents" | "ask" | "workflows" | "approvals" | "profile" | "dashboard";

const sidebarNavItems: { href: string; label: string; id: NavSection }[] = [
  { href: "/dashboard", label: "Analytics", id: "dashboard" },
  { href: "/workflows", label: "Workflows", id: "workflows" },
  { href: "/approvals", label: "Email inbox", id: "approvals" },
  { href: "/documents", label: "Knowledge Base", id: "documents" },
  { href: "/ask", label: "Policy Copilot", id: "ask" },
];

/**
 * Modern SaaS Dark Dashboard Shell:
 * Features a persistent left sidebar, clean navigation, user info with profile link,
 * and top navigation breadcrumbs.
 */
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
    setMobileMenuOpen(false);
  }, [pathname]);

  return (
    <div className="dashboard-root">
      {/* ── Mobile Backdrop ───────────────────────────────────────────── */}
      {mobileMenuOpen && (
        <div
          className="mobile-sidebar-backdrop"
          onClick={() => setMobileMenuOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* ── Persistent Dark Sidebar ───────────────────────────────────── */}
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
              </Link>
            );
          })}
        </nav>

        {/* User Footer with Profile Link & Sign Out */}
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
            <button type="submit" className="sidebar-logout-btn" title="Sign out of workspace">
              Sign out
            </button>
          </form>
        </div>
      </aside>

      {/* ── Main Dashboard Canvas ─────────────────────────────────────── */}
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
            <Link href="/dashboard">Workspace</Link>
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
                <span style={{ width: "20px", height: "20px", borderRadius: "50%", color: "var(--text-inverse)", background: "var(--accent-primary)", display: "grid", placeItems: "center", fontSize: "11px", fontWeight: 700 }}>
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

/**
 * Public Navigation Topbar (for Landing and Blogs)
 * Shows only Dashboard and Blogs links slightly right of center,
 * and a sleek profile icon (no name, no open dashboard button).
 */
export function Nav({ active }: { active?: NavSection }) {
  const pathname = usePathname();
  const { user } = useAuth();

  return (
    <header className="topbar">
      <div className="topbar-inner">
        <Link href="/" className="brand">
          <BrandMark />
          <span>Loop<span className="brand-light">desk</span></span>
        </Link>
        <nav className="main-nav" aria-label="Main navigation">
          <Link href="/dashboard" className={pathname === "/dashboard" ? "nav-link active" : "nav-link"}>
            Dashboard
          </Link>
          <Link href={pathname === "/" ? "#how-it-works" : "/#how-it-works"} className="nav-link">
            How it works
          </Link>
        </nav>
        <div className="nav-actions">
          {user ? (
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
          ) : (
            <Link href="/login" className="button-primary" style={{ padding: "8px 16px", fontSize: "12.5px" }}>
              Create account <span>↗</span>
            </Link>
          )}
        </div>
      </div>
    </header>
  );
}

export function SectionLabel({ children }: { children: ReactNode }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: "10px", color: "var(--text-muted)", fontSize: "11px", fontWeight: 700, letterSpacing: "0.12em", textTransform: "uppercase", marginBottom: "16px" }}>
      <span style={{ width: "7px", height: "7px", borderRadius: "50%", background: "var(--accent-primary)" }} />
      <span>{children}</span>
      <span style={{ height: "1px", flex: 1, background: "linear-gradient(90deg, rgba(255,255,255,0.1), transparent)" }} />
    </div>
  );
}
