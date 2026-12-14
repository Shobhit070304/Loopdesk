import Link from "next/link";
import type { Metadata } from "next";
import type { ReactNode } from "react";
import { BrandMark, Nav } from "./components";

const siteUrl = process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/+$/, "");
const homepageDescription = "Meet Loopdesk, the AI email agent for customer support teams. Ground every reply in your support policies and keep your team in control.";

export const metadata: Metadata = {
  title: "AI email agent for policy-aware customer support",
  description: homepageDescription,
  alternates: siteUrl ? { canonical: "/" } : undefined,
  openGraph: {
    type: "website",
    title: "AI email agent for policy-aware customer support",
    description: homepageDescription,
    url: siteUrl,
  },
  twitter: {
    card: "summary_large_image",
    title: "AI email agent for policy-aware customer support | Loopdesk",
    description: homepageDescription,
  },
};

const productStructuredData = {
  "@context": "https://schema.org",
  "@type": "SoftwareApplication",
  name: "Loopdesk",
  applicationCategory: "BusinessApplication",
  operatingSystem: "Web",
  description: homepageDescription,
  featureList: [
    "Customer email inbox powered by Resend",
    "Replies grounded in uploaded support policies",
    "Optional human review before sending customer replies",
  ],
  publisher: { "@type": "Organization", name: "Loopdesk", ...(siteUrl ? { url: siteUrl } : {}) },
  ...(siteUrl ? { url: siteUrl } : {}),
};

const features = [
  {
    number: "01",
    title: "Grounded in your policies",
    text: "Give Loopdesk the support guides your team already trusts. Every draft starts with relevant source material.",
    icon: "stack",
  },
  {
    number: "02",
    title: "A person stays in control",
    text: "Review the customer message, the policy match, and the suggested reply together before you send.",
    icon: "check",
  },
  {
    number: "03",
    title: "Email, kept simple",
    text: "Connect one Resend inbox. Incoming questions and your replies stay together in one clear workspace.",
    icon: "mail",
  },
];

function FeatureIcon({ name }: { name: string }) {
  const paths: Record<string, ReactNode> = {
    stack: <><path d="m12 3 9 5-9 5-9-5 9-5Z" /><path d="m3 12 9 5 9-5M3 16l9 5 9-5" /></>,
    check: <><path d="M20 7 10 17l-5-5" /><path d="M21 12a9 9 0 1 1-5.3-8.23" /></>,
    mail: <><rect x="3" y="5" width="18" height="14" rx="2" /><path d="m4 7 8 6 8-6" /></>,
  };
  return <span className="feature-icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[name]}</svg></span>;
}

export default function Home() {
  return (
    <div className="landing-mvp">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(productStructuredData).replace(/</g, "\\u003c") }} />
      <Nav active="home" />
      <main>
        <section className="landing-hero">
          <div className="hero-stage wrap">
            <div className="landing-hero-content">
              <span className="hero-kicker"><i /> YOUR POLICY-AWARE EMAIL AGENT</span>
              <h1>Customer support,<br /><em>with an email agent.</em></h1>
              <p>Loopdesk is an AI email agent that turns your support knowledge into clear, grounded replies, while your team stays in control.</p>
              <div className="hero-actions">
                <Link className="hero-primary" href="/login">Create your workspace <span>↗</span></Link>
                <a className="hero-text-link" href="#how-it-works">Explore Loopdesk <span>↓</span></a>
              </div>
            </div>
            <aside className="hero-sidecard hero-sidecard-email" aria-label="Example customer email">
              <div className="hero-sidecard-top"><FeatureIcon name="mail" /><span>NEW CUSTOMER EMAIL</span><i /></div>
              <strong>Order arrived damaged</strong>
              <p>Could you help me get a replacement?</p>
              <small>jamie.rivera@example.com</small>
            </aside>
            <aside className="hero-sidecard hero-sidecard-policy" aria-label="Example matched policy">
              <div className="hero-sidecard-top"><FeatureIcon name="stack" /><span>POLICY MATCH</span></div>
              <strong>Warranty &amp; replacements</strong>
              <p>Damaged during delivery</p>
              <small><i /> Source found in your knowledge</small>
            </aside>
          </div>
          <a className="hero-scroll" href="#why-loopdesk" aria-label="Scroll to learn more"><span /> Scroll to explore</a>
        </section>

        <section id="why-loopdesk" className="landing-value-section">
          <div className="landing-intro wrap">
            <div className="intro-copy">
              <span className="section-kicker">A BETTER SUPPORT LOOP</span>
              <h2>Less searching.<br /><em>More considered support.</em></h2>
            </div>
            <p className="intro-description">Good answers need more than a fast draft. Loopdesk brings the customer’s question and your team’s own guidance into view, so every response has a clear reason behind it.</p>
          </div>

          <div className="landing-feature-section">
            <div className="wrap">
              <div className="feature-grid">
                {features.map((feature) => (
                  <article className="feature-card" key={feature.number}>
                    <div className="feature-card-top"><FeatureIcon name={feature.icon} /><span>{feature.number}</span></div>
                    <h3>{feature.title}</h3>
                    <p>{feature.text}</p>
                    <div className="feature-card-line" />
                  </article>
                ))}
              </div>
            </div>
          </div>
        </section>

        <section id="how-it-works" className="landing-process wrap">
          <div className="process-heading">
            <span className="section-kicker">A CLEAR, HUMAN WORKFLOW</span>
            <h2>From first message<br /><em>to a reply you trust.</em></h2>
            <p>Start with the tools you already use. Keep the steps easy to follow.</p>
          </div>
          <div className="process-list">
            <article className="process-row"><span>01</span><div><h3>Connect your Resend inbox</h3><p>Loopdesk checks for new customer email and brings it into your private workspace.</p></div><span className="process-arrow">↘</span></article>
            <article className="process-row"><span>02</span><div><h3>Add your support knowledge</h3><p>Upload the policies and help documents your team uses to answer questions.</p></div><span className="process-arrow">↘</span></article>
            <article className="process-row"><span>03</span><div><h3>Review, refine, and reply</h3><p>See the relevant policy, edit the draft if needed, and send it from your inbox.</p></div><span className="process-arrow">↗</span></article>
          </div>
        </section>

        <section className="landing-preview-section">
          <div className="wrap preview-layout">
            <div className="preview-copy">
              <span className="section-kicker">A WORKSPACE THAT STAYS CLEAR</span>
              <h2>All the useful context.<br /><em>None of the clutter.</em></h2>
              <p>See what a customer asked, which policy passages were found, and what Loopdesk suggests. Make the final call with everything in one place.</p>
              <Link href="/login" className="preview-link">Take a closer look <span>↗</span></Link>
            </div>
            <div className="inbox-preview" aria-label="Illustrative email review preview">
              <div className="preview-window-bar"><div className="window-dots"><i /><i /><i /></div><span>LOOPDESK / EMAIL INBOX</span><span className="preview-window-badge">PRODUCT PREVIEW</span></div>
              <div className="preview-window-body">
                <div className="preview-mail-top"><span className="preview-avatar">J</span><div><strong>Jamie Rivera</strong><small>jamie.rivera@example.com</small></div><span className="preview-time">Today, 10:42</span></div>
                <h3>Replacement for damaged order</h3>
                <p className="preview-customer-text">My order arrived with a cracked display. Could you let me know if I can get a replacement?</p>
                <div className="policy-match"><span className="policy-match-icon">↳</span><div><strong>Relevant policy found</strong><small>Returns &amp; warranty · Damaged items</small></div><span className="policy-match-arrow">↗</span></div>
                <div className="preview-draft"><span className="draft-label">SUGGESTED REPLY</span><p>I’m sorry your order arrived damaged. Our warranty guide covers items damaged in transit. Could you share a photo of the display and its packaging so we can help?</p></div>
                <div className="preview-window-footer"><span><i /> Needs your review</span><button type="button">Approve &amp; send</button></div>
              </div>
            </div>
          </div>
        </section>

        <section className="landing-final-cta wrap">
          <div className="cta-orbit cta-orbit-one" /><div className="cta-orbit cta-orbit-two" />
          <div className="cta-mark"><BrandMark size={42} /></div>
          <span className="section-kicker">MAKE EVERY ANSWER COUNT</span>
          <h2>Let your policies<br /><em>lead the conversation.</em></h2>
          <p>Bring your customer email and support knowledge into one calm place.</p>
          <Link href="/login" className="hero-primary">Get started with Loopdesk <span>↗</span></Link>
        </section>
      </main>
      <footer className="landing-footer">
        <div className="footer-main wrap">
          <div className="footer-brand-block">
            <Link className="brand" href="/"><BrandMark size={28} /><span>Loop<span className="brand-light">desk</span></span></Link>
            <p>Policy-aware email support, with people in control.</p>
          </div>
          <div className="footer-link-groups">
            <div><span className="footer-group-title">Explore</span><a href="#why-loopdesk">Why Loopdesk</a><a href="#how-it-works">How it works</a></div>
            <div><span className="footer-group-title">Workspace</span><Link href="/login">Create an account</Link><Link href="/login">Sign in</Link></div>
          </div>
        </div>
        <div className="footer-bottom wrap"><span>© {new Date().getFullYear()} Loopdesk</span><span>Thoughtful replies start with the right context.</span></div>
      </footer>
    </div>
  );
}
