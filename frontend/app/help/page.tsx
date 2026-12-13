import Link from "next/link";
import { BrandMark, Nav } from "../components";

const guides = [
  {
    n: "01",
    title: "Ground AI in Verified Policies",
    text: "Upload PDFs, Markdown, CSVs, paste SOP text, or import Help Center URLs. Loopdesk chunks and vectorizes your policies into 768-dim PostgreSQL pgvector embeddings with version tracking and category tagging.",
    link: "/documents",
    cta: "Open Knowledge Base",
  },
  {
    n: "02",
    title: "Ask Multi-Turn Questions in Policy Copilot",
    text: "Query your knowledge base in plain language with streaming replies, follow-up conversation memory, category filtering, and persistent cloud history. Rate answers with 👍/👎 to track quality.",
    link: "/ask",
    cta: "Open Policy Copilot",
  },
  {
    n: "03",
    title: "Configure Workflows, Thresholds & Email Delivery",
    text: "Create inbound webhook workflows with custom confidence thresholds (e.g., 85%+), category scopes, and native Resend/SMTP email delivery or HMAC-signed webhooks. Test safely in the 4-stage Dry-Run Trace Sandbox.",
    link: "/workflows",
    cta: "Configure Workflows",
  },
  {
    n: "04",
    title: "Triage in the Human Review Queue",
    text: "Search, filter, edit recipients/subjects/drafts inline, add internal review notes, and bulk-approve or reject queued responses with keyboard shortcuts (J/K).",
    link: "/approvals",
    cta: "Open Review Queue",
  },
];

export default function HelpPage() {
  return (
    <div style={{ minHeight: "100vh", background: "var(--bg-canvas)" }}>
      <Nav active="help" />

      <main className="wrap" style={{ padding: "60px 0 100px" }}>
        <div style={{ maxWidth: "680px", marginBottom: "48px" }}>
          <p style={{ color: "#818cf8", fontSize: "11px", fontWeight: 700, letterSpacing: "0.15em", textTransform: "uppercase", margin: "0 0 12px" }}>
            LOOPDESK DOCUMENTATION
          </p>
          <h1 style={{ fontFamily: "var(--font-display)", fontSize: "clamp(32px, 5vw, 48px)", fontWeight: 700, color: "#ffffff", margin: "0 0 16px", letterSpacing: "-0.035em", lineHeight: 1.1 }}>
            A clear path from<br /><em>policy to resolution.</em>
          </h1>
          <p style={{ fontSize: "16px", color: "var(--text-secondary)", margin: 0, lineHeight: 1.65 }}>
            Start with the knowledge your team already has, then let your operators and AI work from the same grounded context.
          </p>
        </div>

        <div className="help-layout">
          <aside className="help-toc">
            <div style={{ fontSize: "11px", fontWeight: 700, color: "var(--text-muted)", letterSpacing: "0.1em", textTransform: "uppercase", marginBottom: "12px" }}>
              Quick Navigation
            </div>
            {guides.map((guide) => (
              <a key={guide.n} href={`#guide-${guide.n}`}>
                <span>{guide.n}</span>
                {guide.title}
              </a>
            ))}
            <a href="#api-quickstart">
              <span>05</span>
              Inbound Webhook Quickstart
            </a>
          </aside>

          <div className="help-guides">
            {guides.map((guide) => (
              <article id={`guide-${guide.n}`} className="help-guide card" key={guide.n}>
                <span className="guide-index">{guide.n}</span>
                <div style={{ flex: 1 }}>
                  <h2>{guide.title}</h2>
                  <p>{guide.text}</p>
                  <Link href={guide.link} className="button-secondary" style={{ padding: "6px 14px", fontSize: "12.5px" }}>
                    {guide.cta} <span>↗</span>
                  </Link>
                </div>
              </article>
            ))}

            <article id="api-quickstart" className="help-guide card" style={{ flexDirection: "column", gap: "12px" }}>
              <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
                <span className="guide-index">05</span>
                <h2 style={{ margin: 0 }}>Inbound Webhook Quickstart</h2>
              </div>
              <p style={{ margin: 0 }}>
                Send signed customer inquiries to your workflow&rsquo;s webhook URL using <code>X-Loopdesk-Secret</code> or HMAC-SHA256:
              </p>
              <pre style={{ margin: 0, padding: "14px 16px", borderRadius: "10px", background: "#07090f", border: "1px solid var(--border-subtle)", fontSize: "12px", fontFamily: "var(--font-mono)", overflowX: "auto", color: "#cbd5e1", lineHeight: 1.6 }}>
{`curl -X POST https://your-domain/api/webhooks/wh_live_xxx \\
  -H "Content-Type: application/json" \\
  -H "X-Loopdesk-Secret: whsec_xxx" \\
  -d '{"customer_email":"alex@acme.com","subject":"Return request","event_text":"Arrived damaged today."}'`}
              </pre>
            </article>

            <div className="help-note">
              <span>ⓘ</span>
              <p style={{ margin: 0 }}>
                <b>Operator Note:</b> Start new workflows in <b>Manual review</b> or set a high confidence threshold (e.g. <code>90%</code>) before switching to full automatic email dispatch.
              </p>
            </div>
          </div>
        </div>
      </main>

      <footer className="landing-footer">
        <div className="wrap landing-footer-inner">
          <div className="landing-footer-brand">
            <BrandMark size={22} />
            <span>Loopdesk</span>
            <span className="landing-footer-tagline">· Documentation &amp; Field Guide</span>
          </div>
          <div className="landing-footer-links">
            <Link href="/dashboard">Dashboard</Link>
            <Link href="/workflows">Workflows</Link>
            <Link href="/approvals">Review Queue</Link>
            <Link href="/login">Sign in</Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
