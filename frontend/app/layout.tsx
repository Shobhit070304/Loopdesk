import type { Metadata } from "next";
import type { ReactNode } from "react";
import { AppAccessBoundary, AuthProvider } from "./components";
import "./globals.css";

export const metadata: Metadata = {
  title: "Loopdesk — Autonomous Customer Support, Grounded in Policy",
  description:
    "AI customer operations platform with dual-tier caching, policy-grounded reasoning, native email dispatch, and a human-in-the-loop review queue.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        {/* eslint-disable-next-line @next/next/no-page-custom-font */}
        <link
          href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Plus+Jakarta+Sans:wght@500;600;700;800&family=Newsreader:ital,wght@1,400;1,500&family=JetBrains+Mono:wght@400;500;600&display=swap"
          rel="stylesheet"
        />
      </head>
      <body>
        <AuthProvider>
          <AppAccessBoundary>{children}</AppAccessBoundary>
        </AuthProvider>
      </body>
    </html>
  );
}
