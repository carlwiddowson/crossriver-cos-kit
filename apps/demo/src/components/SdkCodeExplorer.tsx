"use client";

import { useState } from "react";
import { Check, Copy, Terminal } from "lucide-react";

type SnippetKey = "payout" | "subledger" | "oauth" | "webhook";

const SNIPPETS: Record<SnippetKey, { title: string; subtitle: string; ts: string; py: string }> = {
  payout: {
    title: "Multi-Rail Instant Payout (RTP / FedNow / Stablecoin)",
    subtitle: "Automatic OAuth2 token refresh + Idempotency-Key injection + integral-cent precision",
    ts: [
      'import { CosClient } from "crossriver-cos-sdk";',
      '',
      'const cos = new CosClient({',
      '  environment: "sandbox", // or "simulator" | "production"',
      '  clientId: process.env.COS_CLIENT_ID!,',
      '  clientSecret: process.env.COS_CLIENT_SECRET!,',
      '  partnerId: process.env.COS_PARTNER_ID,',
      '});',
      '',
      'const payment = await cos.payments.create({',
      '  sourceSubledgerId: "sub_nova_01",',
      '  rail: "RTP", // "RTP" | "FEDNOW" | "SAME_DAY_ACH" | "ACH" | "WIRE" | "STABLECOIN"',
      '  amountCents: 185000, // $1,850.00 in integral cents',
      '  destination: {',
      '    recipientName: "Nova Design Operating — JPM",',
      '    routingNumber: "021000021",',
      '    accountNumber: "482901847",',
      '  },',
      '  remittanceData: "Creator Q4 milestone instant payout",',
      '});',
      '',
      'console.log(payment.id, payment.status, payment.uetr);',
    ].join("\n"),
    py: [
      'import os',
      'from crossriver_cos import CosClient, CosClientConfig',
      '',
      'with CosClient(',
      '    CosClientConfig(',
      '        environment="sandbox",  # or "simulator" | "production"',
      '        client_id=os.environ["COS_CLIENT_ID"],',
      '        client_secret=os.environ["COS_CLIENT_SECRET"],',
      '        partner_id=os.getenv("COS_PARTNER_ID"),',
      '    )',
      ') as cos:',
      '    payment = cos.payments.create(',
      '        source_subledger_id="sub_nova_01",',
      '        rail="RTP",  # "RTP" | "FEDNOW" | "SAME_DAY_ACH" | "ACH" | "WIRE" | "STABLECOIN"',
      '        amount_cents=185000,  # $1,850.00 in integral cents',
      '        destination={',
      '            "recipient_name": "Nova Design Operating — JPM",',
      '            "routing_number": "021000021",',
      '            "account_number": "482901847",',
      '        },',
      '        remittance_data="Creator Q4 milestone instant payout",',
      '    )',
      '    print(payment.id, payment.status, payment.uetr)',
    ].join("\n"),
  },
  subledger: {
    title: "Create & Reconcile Real-Time FBO Subledger",
    subtitle: "Provision virtual subaccounts under your Cross River Master FBO",
    ts: [
      'import { CosClient } from "crossriver-cos-sdk";',
      '',
      'const cos = new CosClient({',
      '  environment: "sandbox",',
      '  clientId: process.env.COS_CLIENT_ID!,',
      '  clientSecret: process.env.COS_CLIENT_SECRET!,',
      '});',
      '',
      'const subledger = await cos.subledgers.create({',
      '  masterAccountNumber: "8900000001",',
      '  title: "Horizon Labs — Creator Wallet",',
      '  ownerName: "Horizon Labs LLC",',
      '  ownerRole: "creator",',
      '  initialFundingCents: 2500000, // $25,000.00',
      '});',
      '',
      '// Stream all subledgers across cursor pages',
      'for await (const sub of cos.subledgers.iterate({ limit: 50 })) {',
      '  console.log(sub.accountNumber, sub.balanceCents);',
      '}',
    ].join("\n"),
    py: [
      'import os',
      'from crossriver_cos import CosClient, CosClientConfig',
      '',
      'cos = CosClient(',
      '    CosClientConfig(',
      '        environment="sandbox",',
      '        client_id=os.environ["COS_CLIENT_ID"],',
      '        client_secret=os.environ["COS_CLIENT_SECRET"],',
      '    )',
      ')',
      '',
      'subledger = cos.subledgers.create(',
      '    master_account_number="8900000001",',
      '    title="Horizon Labs — Creator Wallet",',
      '    owner_name="Horizon Labs LLC",',
      '    owner_role="creator",',
      '    initial_funding_cents=2500000,  # $25,000.00',
      ')',
      '',
      '# Iterate seamlessly across cursor-paginated pages',
      'for sub in cos.subledgers.iterate(limit=50):',
      '    print(sub.account_number, sub.balance_cents)',
    ].join("\n"),
  },
  webhook: {
    title: "Verify COS HMAC-SHA256 Webhook Signatures",
    subtitle: "Timing-safe cos-signature validation with 20-minute replay protection",
    ts: [
      'import { verifyWebhookSignature } from "crossriver-cos-sdk";',
      '',
      'export async function POST(request: Request) {',
      '  const rawBody = await request.text();',
      '  const signatureHeader = request.headers.get("cos-signature") ?? "";',
      '',
      '  // Throws CosWebhookSignatureError on tampered body or expired timestamp',
      '  verifyWebhookSignature({',
      '    payload: rawBody,',
      '    signatureHeader,',
      '    secret: process.env.COS_WEBHOOK_SECRET!,',
      '    toleranceSeconds: 1200, // 20 min recommended by Cross River',
      '  });',
      '',
      '  const event = JSON.parse(rawBody);',
      '  console.log("Verified COS event:", event.eventType, event.resourceId);',
      '  return new Response("ok", { status: 200 });',
      '}',
    ].join("\n"),
    py: [
      'import os',
      'from crossriver_cos import verify_webhook_signature, CosWebhookSignatureError',
      '',
      'def handle_cos_webhook(raw_body: str, headers: dict[str, str]) -> tuple[str, int]:',
      '    try:',
      '        verify_webhook_signature(',
      '            payload=raw_body,',
      '            signature_header=headers.get("cos-signature", ""),',
      '            secret=os.environ["COS_WEBHOOK_SECRET"],',
      '            tolerance_seconds=1200,  # 20 min recommended by Cross River',
      '        )',
      '    except CosWebhookSignatureError as err:',
      '        return (f"Invalid signature: {err}", 401)',
      '',
      '    return ("ok", 200)',
    ].join("\n"),
  },
  oauth: {
    title: "OAuth 2.0 Client Credentials + Resilient Retries",
    subtitle: "Concurrent refresh deduplication, early expiry buffer, and 429/5xx backoff",
    ts: [
      'import { CosClient } from "crossriver-cos-sdk";',
      '',
      'const cos = new CosClient({',
      '  environment: "production",',
      '  clientId: process.env.COS_CLIENT_ID!,',
      '  clientSecret: process.env.COS_CLIENT_SECRET!,',
      '  tokenRefreshBufferSeconds: 60, // refreshes 60s before expiry',
      '  retry: { maxRetries: 3, baseDelayMs: 200, maxDelayMs: 5000 },',
      '});',
      '',
      'const { masterAccount, reconciled } = await cos.accounts.getMaster();',
      'console.log("FBO:", masterAccount.masterAccountNumber, "reconciled:", reconciled);',
    ].join("\n"),
    py: [
      'import os',
      'from crossriver_cos import CosClient, CosClientConfig, RetryConfig',
      '',
      'cos = CosClient(',
      '    CosClientConfig(',
      '        environment="production",',
      '        client_id=os.environ["COS_CLIENT_ID"],',
      '        client_secret=os.environ["COS_CLIENT_SECRET"],',
      '        token_refresh_buffer_seconds=60,',
      '        retry=RetryConfig(max_retries=3, base_delay_seconds=0.2, max_delay_seconds=5.0),',
      '    )',
      ')',
      '',
      'overview = cos.accounts.get_master()',
      'print("FBO:", overview.master_account.master_account_number, "reconciled:", overview.reconciled)',
    ].join("\n"),
  },
};

export function SdkCodeExplorer() {
  const [activeKey, setActiveKey] = useState<SnippetKey>("payout");
  const [lang, setLang] = useState<"ts" | "py">("ts");
  const [copied, setCopied] = useState(false);

  const snippet = SNIPPETS[activeKey];
  const code = lang === "ts" ? snippet.ts : snippet.py;

  async function handleCopy() {
    await navigator.clipboard.writeText(code);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  }

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {(Object.keys(SNIPPETS) as SnippetKey[]).map((key) => {
          const item = SNIPPETS[key];
          const selected = key === activeKey;
          return (
            <button
              key={key}
              type="button"
              onClick={() => setActiveKey(key)}
              className={`text-left rounded-2xl border p-4 transition ${
                selected
                  ? "border-[#1470CC] bg-[#1470CC]/5 shadow-sm"
                  : "border-[#E6E8EA] bg-white hover:border-slate-300"
              }`}
            >
              <div className="text-sm font-semibold text-slate-900">{item.title}</div>
              <div className="mt-1 text-xs text-slate-500 line-clamp-2">{item.subtitle}</div>
            </button>
          );
        })}
      </div>

      <div className="rounded-2xl bg-[#322A42] text-slate-100 shadow-lg overflow-hidden border border-[#322A42]">
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 border-b border-white/10 bg-black/20">
          <div className="flex items-center gap-2.5">
            <Terminal className="h-4 w-4 text-[#00F996]" />
            <span className="text-sm font-semibold text-white">{snippet.title}</span>
          </div>

          <div className="flex items-center gap-2">
            <div className="inline-flex rounded-xl bg-white/10 p-1">
              <button
                type="button"
                onClick={() => setLang("ts")}
                className={`rounded-lg px-3 py-1 text-xs font-semibold transition ${
                  lang === "ts" ? "bg-[#1470CC] text-white" : "text-slate-300 hover:text-white"
                }`}
              >
                TypeScript SDK
              </button>
              <button
                type="button"
                onClick={() => setLang("py")}
                className={`rounded-lg px-3 py-1 text-xs font-semibold transition ${
                  lang === "py" ? "bg-[#1470CC] text-white" : "text-slate-300 hover:text-white"
                }`}
              >
                Python SDK
              </button>
            </div>

            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex items-center gap-1.5 rounded-xl bg-white/10 px-3 py-1.5 text-xs font-medium text-white hover:bg-white/20 transition"
            >
              {copied ? (
                <>
                  <Check className="h-3.5 w-3.5 text-[#00F996]" />
                  Copied
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" />
                  Copy
                </>
              )}
            </button>
          </div>
        </div>

        <pre className="p-6 overflow-x-auto text-xs sm:text-sm leading-relaxed font-mono text-slate-100">
          <code>{code}</code>
        </pre>
      </div>
    </div>
  );
}
