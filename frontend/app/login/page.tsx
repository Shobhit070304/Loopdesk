import Link from "next/link";
import { BrandMark } from "../components";
import { GoogleSignIn } from "./GoogleSignIn";

export default function LoginPage() {
  return (
    <main className="login-page">
      <div style={{ position: "absolute", top: "32px", left: "32px" }}>
        <Link href="/" className="brand">
          <BrandMark size={28} />
          <span>Loop<span className="brand-light">desk</span></span>
        </Link>
      </div>

      <div className="login-card">
        <div style={{ display: "flex", justifyContent: "center", marginBottom: "16px" }}>
          <BrandMark size={48} />
        </div>

        <span style={{ fontSize: "11px", fontWeight: 700, color: "var(--text-secondary)", letterSpacing: "0.14em", textTransform: "uppercase" }}>
          CUSTOMER OPERATIONS PLATFORM
        </span>
        <h1>Create your account</h1>
        <p className="login-copy">
          Create an account or sign in with Google to set up your email support workspace.
        </p>

        {/* Google OAuth Component */}
        <GoogleSignIn />

        <p style={{ margin: "20px 0 0", fontSize: "11.5px", color: "var(--text-muted)" }}>
          Secure, signed session · Google verifies your account
        </p>
      </div>

      <div style={{ marginTop: "24px", fontSize: "12.5px", color: "var(--text-secondary)" }}>
        <Link href="/" style={{ color: "var(--text-primary)" }}>← Back to home</Link>
        <span style={{ margin: "0 10px", color: "var(--border-subtle)" }}>•</span>
      </div>
    </main>
  );
}
