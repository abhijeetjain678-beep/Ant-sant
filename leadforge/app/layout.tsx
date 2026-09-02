import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: "LeadForge AI — Verified B2B Leads in 60 Seconds",
    template: "%s | LeadForge AI",
  },
  description:
    "Find verified business leads with real emails, phones, and decision-makers. OSINT-powered, AI-scored, ready to export. Trusted by 1,200+ sales teams.",
  keywords: [
    "B2B leads",
    "lead generation",
    "verified leads",
    "OSINT",
    "sales intelligence",
    "outbound",
    "B2B database",
  ],
  authors: [{ name: "LeadForge AI" }],
  openGraph: {
    title: "LeadForge AI — Verified B2B Leads in 60 Seconds",
    description:
      "OSINT-powered, AI-scored B2B lead intelligence. 1,200+ sales teams trust us.",
    type: "website",
    url: "https://leadforge.ai",
  },
  twitter: {
    card: "summary_large_image",
    title: "LeadForge AI",
    description: "Verified B2B leads in 60 seconds. OSINT + AI.",
  },
  robots: { index: true, follow: true },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className="dark">
      <body className="min-h-screen">
        {children}
      </body>
    </html>
  );
}
