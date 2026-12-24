import type { Metadata } from "next";
import "./globals.css";
import { StaticDemoApiBridge } from "@/components/StaticDemoApiBridge";

export const metadata: Metadata = {
  title: "Cross River COS Kit — Real-Time FBO Subledgers & Multi-Rail Payouts",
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
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=Hanken+Grotesk:wght@400;500;600;700&family=JetBrains+Mono:wght@400;500;600&display=swap"
          rel="stylesheet"
        />
      </head>
      <body className="min-h-screen bg-[#060C10] text-[#F1F6F7] antialiased selection:bg-[#2563EB]/30 selection:text-white">
        <StaticDemoApiBridge />
        {children}
      </body>
    </html>
  );
}
