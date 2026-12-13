import Image from "next/image";
import Link from "next/link";
import { BrandMark, Nav } from "./components";

export default function Home() {
  return (
    <div style={{ minHeight: "100vh", background: "var(--bg-canvas)", position: "relative" }}>
      <Nav active="home" />

      <main>
        {/* ── SECTION 1: HERO WITH ATMOSPHERIC IMAGE BACKDROP ────────── */}
        <section className="landing-hero-shell">
          <div className="hero-bg-layer" aria-hidden="true">
            <Image
              src="/images/hero-bg.jpg"
              alt=""
              fill
              priority
              sizes="100vw"
              className="hero-bg-img"
            />
            <div className="hero-bg-scrim" />
          </div>

          <div className="landing-hero wrap">
            <div className="hero-pill">
              <span style={{ width: "7px", height: "7px", borderRadius: "50%", background: "#10b981", boxShadow: "0 0 10px #10b981" }} />
              <span>LOOPDESK 2.0 · AUTONOMOUS SUPPORT OPERATIONS</span>
            </div>

            <h1 className="hero-headline">
              Autonomous customer support,<br />
              grounded in <em>policy truth.</em>
            </h1>

            <p className="hero-subhead">
              Turn company playbooks into instant, policy-cited email replies and automated workflows—accelerated by dual-tier caching and protected by human review.
            </p>

            <div className="hero-cta-group">
              <Link href="/login" className="button-primary" style={{ padding: "13px 26px", fontSize: "14px" }}>
                Get started <span>→</span>
              </Link>
              <Link href="/dashboard" className="button-secondary" style={{ padding: "13px 22px", fontSize: "14px" }}>
                Explore live demo <span>↗</span>
              </Link>
            </div>

            {/* Linear-inspired Interactive Product Preview Frame */}
            <div className="hero-product-frame">
              <div className="hero-frame-chrome">
                <div className="hero-frame-dots">
                  <span />
                  <span />
                  <span />
                </div>
                <span style={{ fontSize: "11px", fontFamily: "var(--font-mono)", color: "var(--text-muted)" }}>
                  loopdesk.app / review-queue / run-#4092
                </span>
                <span style={{ fontSize: "10.5px", padding: "2px 8px", borderRadius: "99px", background: "rgba(16,185,129,0.14)", border: "1px solid rgba(16,185,129,0.3)", color: "#34d399", fontWeight: 600 }}>
                  L2 Cache · 38ms
                </span>
              </div>

              <div className="hero-frame-body">
                <div className="hero-frame-pane">
                  <div className="hero-frame-kicker">01 · Inbound Customer Inquiry</div>
                  <div style={{ padding: "14px 16px", borderRadius: "10px", background: "rgba(255,255,255,0.03)", border: "1px solid var(--border-subtle)", marginBottom: "14px" }}>
                    <div style={{ display: "flex", justifyContent: "space-between", fontSize: "11.5px", color: "var(--text-muted)", marginBottom: "6px" }}>
                      <span>From: sarah.connor@acme.co</span>
                      <span>Order #4092</span>
                    </div>
                    <p style={{ margin: 0, fontSize: "13px", color: "#e2e8f0", lineHeight: 1.55 }}>
                      &ldquo;My monitor arrived this morning with a cracked corner bezel. Can I get a replacement shipped right away?&rdquo;
                    </p>
                  </div>

                  <div className="hero-frame-kicker">02 · Grounded Policy Citation</div>
                  <div style={{ padding: "11px 14px", borderRadius: "10px", background: "rgba(99,102,241,0.08)", border: "1px solid rgba(99,102,241,0.24)", fontSize: "12px", color: "#c7d2fe", lineHeight: 1.5 }}>
                    <strong style={{ color: "#ffffff", display: "block", marginBottom: "3px" }}>
                      📄 Company_Return_and_Warranty_Policy.md · Section 2
                    </strong>
                    Items damaged in transit are eligible for immediate replacement or full refund when reported within 7 calendar days of delivery.
                  </div>
                </div>

                <div className="hero-frame-pane">
                  <div className="hero-frame-kicker" style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <span>03 · AI Decision & Drafted Reply</span>
                    <span style={{ color: "#34d399" }}>APPROVE · 98% Confidence</span>
                  </div>
                  <div style={{ padding: "14px 16px", borderRadius: "10px", background: "rgba(16,185,129,0.06)", border: "1px solid rgba(16,185,129,0.24)", marginBottom: "14px" }}>
                    <p style={{ margin: 0, fontSize: "12.5px", color: "#e2e8f0", lineHeight: 1.6 }}>
                      Hi Sarah — we sincerely apologize that order #4092 arrived damaged. Per our transit warranty, we&rsquo;ve approved an immediate free replacement and emailed your return label.
                    </p>
                  </div>

                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "10px", flexWrap: "wrap" }}>
                    <span style={{ fontSize: "11.5px", color: "var(--text-muted)" }}>
                      Threshold ≥ 85% met · Native Email Ready
                    </span>
                    <div style={{ display: "flex", gap: "8px" }}>
                      <span style={{ padding: "6px 11px", borderRadius: "8px", border: "1px solid rgba(244,63,94,0.3)", color: "#fb7185", fontSize: "11.5px", fontWeight: 600 }}>
                        Reject
                      </span>
                      <span style={{ padding: "6px 12px", borderRadius: "8px", background: "linear-gradient(135deg, #10b981, #059669)", color: "#ffffff", fontSize: "11.5px", fontWeight: 600 }}>
                        ✓ Approve & Send
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* ── SECTION 2: METRICS & ARCHITECTURE PROOF STRIP ──────────── */}
        <section className="landing-proof-strip">
          <div className="wrap landing-proof-grid">
            <div className="proof-stat">
              <strong>&lt;50ms</strong>
              <span>Dual-tier L1 Redis + L2 pgvector cached resolution</span>
            </div>
            <div className="proof-stat">
              <strong>100% Cited</strong>
              <span>Hybrid vector + full-text retrieval grounded in your docs</span>
            </div>
            <div className="proof-stat">
              <strong>Zero Lock-In</strong>
              <span>Groq + Google Gemini automatic failover & native email</span>
            </div>
            <div className="proof-stat">
              <strong>Account Isolated</strong>
              <span>Signed sessions, HMAC-verified webhooks &amp; native email dispatch</span>
            </div>
          </div>
        </section>

        {/* ── SECTION 3: BENTO CAPABILITY SHOWCASE ───────────────────── */}
        <section className="wrap landing-features-section" id="features">
          <div className="landing-section-header">
            <p className="landing-section-tag">ENGINEERED FOR PRECISION</p>
            <h2 className="landing-section-title">
              Everything support teams need to automate without losing control.
            </h2>
            <p className="landing-section-desc">
              Designed with the speed of Linear and the guardrails required by modern customer operations.
            </p>
          </div>

          <div className="bento-grid">
            <div className="bento-card bento-wide">
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <span className="landing-feature-tag" style={{ color: "#34d399" }}>PERFORMANCE & ECONOMICS</span>
                <span className="metric-badge emerald">L1 + L2 Cache</span>
              </div>
              <h3 style={{ margin: 0, fontSize: "21px", fontWeight: 700, color: "#ffffff" }}>
                Dual-Tier Caching for Repeated Inquiries
              </h3>
              <p className="landing-feature-desc">
                Identical questions resolve in L1 Redis in milliseconds. Paraphrased questions match in PostgreSQL pgvector (768-dim cosine similarity) without burning fresh LLM tokens—and automatically invalidate when policies change.
              </p>
              <div style={{ marginTop: "auto", display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: "10px", paddingTop: "8px" }}>
                <div style={{ padding: "10px 12px", borderRadius: "10px", background: "rgba(16,185,129,0.08)", border: "1px solid rgba(16,185,129,0.22)" }}>
                  <div style={{ fontSize: "10px", color: "#34d399", fontWeight: 700 }}>L1 REDIS</div>
                  <div style={{ fontSize: "16px", fontWeight: 700, color: "#ffffff" }}>Exact Hash</div>
                </div>
                <div style={{ padding: "10px 12px", borderRadius: "10px", background: "rgba(6,182,212,0.08)", border: "1px solid rgba(6,182,212,0.22)" }}>
                  <div style={{ fontSize: "10px", color: "#38bdf8", fontWeight: 700 }}>L2 PGVECTOR</div>
                  <div style={{ fontSize: "16px", fontWeight: 700, color: "#ffffff" }}>Semantic</div>
                </div>
                <div style={{ padding: "10px 12px", borderRadius: "10px", background: "rgba(99,102,241,0.08)", border: "1px solid rgba(99,102,241,0.22)" }}>
                  <div style={{ fontSize: "10px", color: "#a5b4fc", fontWeight: 700 }}>FALLBACK</div>
                  <div style={{ fontSize: "16px", fontWeight: 700, color: "#ffffff" }}>Groq / Gemini</div>
                </div>
              </div>
            </div>

            <div className="bento-card bento-wide">
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <span className="landing-feature-tag" style={{ color: "#fbbf24" }}>SAFETY & GUARDRAILS</span>
                <span className="metric-badge amber">Confidence Routing</span>
              </div>
              <h3 style={{ margin: 0, fontSize: "21px", fontWeight: 700, color: "#ffffff" }}>
                Confidence Thresholds & Human Review Queue
              </h3>
              <p className="landing-feature-desc">
                Set per-workflow confidence thresholds. High-confidence answers dispatch automatically via Resend, SMTP, or signed webhooks; borderline or escalated tickets route straight to your slide-over triage drawer.
              </p>
              <div style={{ marginTop: "auto", padding: "12px 14px", borderRadius: "10px", background: "rgba(255,255,255,0.03)", border: "1px solid var(--border-subtle)", fontSize: "12px", color: "var(--text-secondary)", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <span>Edit recipient, subject, decision &amp; draft inline</span>
                <span style={{ color: "#a5b4fc", fontFamily: "var(--font-mono)" }}>J / K · Bulk Triage</span>
              </div>
            </div>

            <div className="bento-card">
              <div className="landing-feature-icon">💬</div>
              <span className="landing-feature-tag">POLICY COPILOT</span>
              <h3 className="landing-feature-title">Streaming Multi-Turn Q&amp;A</h3>
              <p className="landing-feature-desc">
                Ask follow-up questions across categorized policy libraries with real-time token streaming, persistent cloud history, and 👍/👎 quality tracking.
              </p>
            </div>

            <div className="bento-card">
              <div className="landing-feature-icon">📄</div>
              <span className="landing-feature-tag">KNOWLEDGE BASE</span>
              <h3 className="landing-feature-title">Files, URLs &amp; Versioning</h3>
              <p className="landing-feature-desc">
                Ingest PDFs, Markdown, CSVs, pasted SOPs, or public Help Center URLs with background indexing, version increments, and passage-level inspection.
              </p>
            </div>

            <div className="bento-card">
              <div className="landing-feature-icon">⚡</div>
              <span className="landing-feature-tag">TRACE &amp; TELEMETRY</span>
              <h3 className="landing-feature-title">4-Stage Trace &amp; Real Analytics</h3>
              <p className="landing-feature-desc">
                Inspect intake, retrieval scores, AI reasoning, and dry-run email output before going live, backed by real latency and token-savings telemetry.
              </p>
            </div>
          </div>
        </section>

        {/* ── SECTION 4: FINAL CTA ───────────────────────────────────── */}
        <section className="wrap landing-cta-section">
          <div className="landing-cta-card">
            <h2 className="landing-cta-title">
              Ship faster, calmer customer support.
            </h2>
            <p className="landing-cta-desc">
              Upload your first policy document, test a workflow in the 4-stage trace sandbox, and start resolving tickets in under five minutes.
            </p>
            <div className="landing-cta-actions">
              <Link href="/dashboard" className="button-primary" style={{ padding: "14px 28px", fontSize: "14px" }}>
                Launch Workspace <span>→</span>
              </Link>
              <Link href="/blogs/inside-loopdesk" className="button-secondary" style={{ padding: "14px 24px", fontSize: "14px" }}>
                Read Architecture Deep-Dive ↗
              </Link>
            </div>
          </div>
        </section>
      </main>

      {/* ── Modern Multi-Column SaaS Footer ──────────────────────────── */}
      <footer className="landing-footer">
        <div className="wrap">
          <div className="landing-footer-grid">
            <div>
              <div className="landing-footer-brand" style={{ marginBottom: "10px" }}>
                <BrandMark size={24} />
                <span>Loop<span className="brand-light">desk</span></span>
              </div>
              <p style={{ margin: 0, fontSize: "12.5px", color: "var(--text-muted)", maxWidth: "280px", lineHeight: 1.6 }}>
                Autonomous customer support copilot grounded in verified company policies, dual-tier caching, and human governance.
              </p>
            </div>

            <div>
              <div className="footer-col-title">Product</div>
              <div className="footer-col-links">
                <Link href="/#features">Features</Link>
                <Link href="/workflows">Workflows & Trace</Link>
                <Link href="/approvals">Review Queue</Link>
              </div>
            </div>

            <div>
              <div className="footer-col-title">App</div>
              <div className="footer-col-links">
                <Link href="/dashboard">Analytics</Link>
                <Link href="/documents">Knowledge Base</Link>
                <Link href="/ask">Policy Copilot</Link>
                <Link href="/profile">Account Profile</Link>
              </div>
            </div>

            <div>
              <div className="footer-col-title">Resources</div>
              <div className="footer-col-links">
                <Link href="/blogs">Engineering Blog</Link>
                <Link href="/blogs/inside-loopdesk">System Architecture</Link>
                <Link href="/help">Documentation</Link>
                <Link href="/login">Sign in</Link>
              </div>
            </div>
          </div>

          <div className="landing-footer-inner" style={{ fontSize: "12px", color: "var(--text-muted)" }}>
            <span>© {new Date().getFullYear()} Loopdesk. Built by Shobhit Sharma.</span>
            <span>PostgreSQL pgvector · Redis L1 · FastAPI · Next.js</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
