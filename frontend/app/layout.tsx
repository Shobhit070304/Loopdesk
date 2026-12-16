import type { Metadata } from "next";
import type { ReactNode } from "react";
import { Analytics } from "@vercel/analytics/next";
import { AppAccessBoundary, AuthProvider } from "./components";
import "./globals.css";
import "./theme.css";

const siteUrl = process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/+$/, "");

export const metadata: Metadata = {
  metadataBase: siteUrl ? new URL(`${siteUrl}/`) : undefined,
  applicationName: "Loopdesk",
  title: {
    default: "Policy-aware email support agent for customer teams | Loopdesk",
    template: "%s | Loopdesk",
  },
  description: "Loopdesk is an AI email agent for customer support. It uses your team's policies to draft clear replies while keeping people in control.",
  keywords: [
    "AI email support agent",
    "customer support email software",
    "policy-aware customer support",
    "support email automation",
    "customer service email assistant",
  ],
  openGraph: {
    type: "website",
    siteName: "Loopdesk",
    title: "Policy-aware email support agent for customer teams",
    description: "Draft clear customer email replies from your team's own support knowledge, with human review built in.",
    locale: "en_US",
    url: siteUrl,
  },
  twitter: {
    card: "summary_large_image",
    title: "Policy-aware email support agent | Loopdesk",
    description: "Customer email replies grounded in your support knowledge and reviewed by your team.",
  },
  robots: {
    index: true,
    follow: true,
    googleBot: { index: true, follow: true, "max-image-preview": "large", "max-snippet": -1, "max-video-preview": -1 },
  },
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=Instrument+Serif:ital@0;1&family=JetBrains+Mono:wght@400;500;600&family=Manrope:wght@400;500;600;700;800&display=swap"
          rel="stylesheet"
        />
      </head>
      <body>
        <AuthProvider><AppAccessBoundary>{children}</AppAccessBoundary></AuthProvider>
        <Analytics />
      </body>
    </html>
  );
}
