import { ImageResponse } from "next/og";

export const alt = "Loopdesk — policy-aware email support for customer teams";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function OpenGraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          display: "flex",
          width: "100%",
          height: "100%",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: "58px 68px",
          color: "#f4f4f5",
          background: "radial-gradient(ellipse at 78% 18%, rgba(212,212,216,.16), transparent 42%), #101113",
          fontFamily: "Arial, sans-serif",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
          <div style={{ display: "flex", width: 42, height: 42, alignItems: "center", justifyContent: "center", border: "1px solid rgba(244,244,245,.22)", borderRadius: 12, color: "#f4f4f5", background: "linear-gradient(145deg,#37383b,#1c1d1f)", fontSize: 23, fontWeight: 700 }}>L</div>
          <div style={{ display: "flex", fontSize: 27, fontWeight: 600, letterSpacing: -1 }}>Loopdesk</div>
          <div style={{ display: "flex", marginLeft: 12, padding: "8px 12px", border: "1px solid rgba(244,244,245,.14)", borderRadius: 999, color: "#d4d4d8", fontSize: 12, letterSpacing: 2 }}>POLICY-AWARE EMAIL AGENT</div>
        </div>
        <div style={{ display: "flex", maxWidth: 980, flexDirection: "column" }}>
          <div style={{ display: "flex", fontSize: 72, fontWeight: 600, lineHeight: 1.05, letterSpacing: -4 }}>Customer support,</div>
          <div style={{ display: "flex", marginTop: 3, color: "#d4d4d8", fontSize: 72, fontWeight: 500, lineHeight: 1.05, letterSpacing: -4 }}>with the right context.</div>
          <div style={{ display: "flex", maxWidth: 720, marginTop: 26, color: "#a1a1aa", fontSize: 23, lineHeight: 1.5 }}>An AI email agent that grounds replies in your support knowledge and keeps your team in control.</div>
        </div>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", borderTop: "1px solid rgba(244,244,245,.12)", paddingTop: 20, color: "#85868b", fontSize: 15 }}>
          <span>Thoughtful replies start with the right context.</span>
          <span>loopdesk</span>
        </div>
      </div>
    ),
    size,
  );
}
