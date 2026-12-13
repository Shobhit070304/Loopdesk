import Image from "next/image";
import Link from "next/link";
import { BrandMark, DemoSignInButton, EmailAuthForm } from "../components";
import { GoogleSignIn } from "./GoogleSignIn";

export default function LoginPage() {
  return (
    <main className="login-page" style={{ overflow: "hidden" }}>
      <div className="hero-bg-layer" aria-hidden="true" style={{ opacity: 0.45 }}>
        <Image src="/images/hero-bg.jpg" alt="" fill priority sizes="100vw" className="hero-bg-img" />
        <div className="hero-bg-scrim" />
      </div>

      <div style={{ position: "relative", zIndex: 1, width: "100%", maxWidth: "460px", display: "flex", flexDirection: "column", alignItems: "center" }}>
        <div style={{ marginBottom: "22px" }}>
          <Link href="/" className="brand">
            <BrandMark size={30} />
            <span>Loop<span className="brand-light">desk</span></span>
          </Link>
        </div>

        <div className="login-card">
          <span style={{ fontSize: "10.5px", fontWeight: 700, color: "#a5b4fc", letterSpacing: "0.14em", textTransform: "uppercase" }}>
            CUSTOMER OPERATIONS PLATFORM
          </span>
          <h1 style={{ fontFamily: "var(--font-display)" }}>Welcome to Loopdesk</h1>
          <p className="login-copy">
            Sign in or create an account to manage your policy knowledge, email workflows, and review queue.
          </p>

          <EmailAuthForm />

          <div className="login-divider">or continue with Google</div>

          <GoogleSignIn />

          <div className="login-divider">or explore immediately</div>

          <DemoSignInButton />

          <p style={{ margin: "20px 0 0", fontSize: "11.5px", color: "var(--text-muted)" }}>
            Signed HTTP-only session cookies · OAuth 2.0 verified
          </p>
        </div>

        <div style={{ marginTop: "22px", fontSize: "12.5px", color: "var(--text-secondary)", display: "flex", gap: "12px", alignItems: "center" }}>
          <Link href="/" style={{ color: "#a5b4fc" }}>← Back to home</Link>
          <span style={{ color: "var(--border-subtle)" }}>•</span>
          <Link href="/help" style={{ color: "#a5b4fc" }}>Documentation ↗</Link>
        </div>
      </div>
    </main>
  );
}
