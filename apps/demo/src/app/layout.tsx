import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Cross River COS Kit — Marketplace Subledger & Multi-Rail Payouts",
  description:
    "Open-source TypeScript & Python SDK showcase for Cross River Bank COS: real-time FBO subledgers, instant RTP/FedNow/ACH/Stablecoin payouts, and HMAC-SHA256 webhooks.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-[#F5F8FA] text-slate-900 antialiased">
        {children}
      </body>
    </html>
  );
}
