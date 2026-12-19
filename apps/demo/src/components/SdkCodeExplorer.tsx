"use client";

import { useState } from "react";
import { Check, Copy, Terminal } from "lucide-react";

type SnippetKey = "payout" | "crossborder" | "subledger" | "oauth" | "webhook";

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
  crossborder: {
    title: "Two-Leg Cross-Border Settlement (FedNow ↔ XRPL RLUSD)",
    subtitle: "Bind ISO 20022 FedNow UETR ($10M limit) with XRPL RLUSD tx_hash & optional escrow",
    ts: [
      'import { CosClient } from "crossriver-cos-sdk";',
      '',
      'const cos = new CosClient({',
      '  environment: "sandbox", // or "simulator" | "production"',
      '  clientId: process.env.COS_CLIENT_ID!,',
      '  clientSecret: process.env.COS_CLIENT_SECRET!,',
      '});',
      '',
      '// Leg 1: US Domestic FedNow (pacs.008 / pain.013 RFP, up to $10M, $0.045 fee)',
      '// Leg 2: International RLUSD on XRPL (~3-5s finality, 10 drops XRP fee)',
      'const settlement = await cos.payments.createCrossBorderSettlement({',
      '  sourceSubledgerId: "sub_nova_01",',
      '  corridor: "US_SG", // "US_SG" | "US_UK" | "US_EU" | "US_MX"',
      '  fundingMode: "PACS_008", // or "PAIN_013_RFP" for Request for Payment',
      '  amountCents: 12_500_000, // $125,000.00 (validated <= $10,000,000)',
      '  recipientName: "Straits Precision Pte Ltd (Singapore)",',
      '  destinationAddress: "rPT1Sjq2YGrBMTttX4GZHjKu9dyfzbpAYe",',
      '  destinationTag: 8841,',
      '  escrowEnabled: false, // true for Wayspan-style XRPL Escrow lock',
      '  remittanceData: "SG supplier invoice #INV-8841",',
      '});',
      '',
      '// Unified cryptographic receipt binding Leg 1 + Leg 2',
      'console.log({',
      '  receiptId: settlement.receiptId,',
      '  fednowUetr: settlement.uetr,',
      '  xrplTxHash: settlement.xrplTxHash,',
      '  ledgerIndex: settlement.ledgerIndex,',
      '  receiptHash: settlement.receiptHash,',
      '});',
    ].join("\n"),
    py: [
      'import os',
      'from crossriver_cos import CosClient, CosClientConfig',
      '',
      'with CosClient(',
      '    CosClientConfig(',
      '        environment="sandbox",',
      '        client_id=os.environ["COS_CLIENT_ID"],',
      '        client_secret=os.environ["COS_CLIENT_SECRET"],',
      '    )',
      ') as cos:',
      '    # Leg 1: FedNow (pacs.008 / pain.013, up to $10M) -> Leg 2: XRPL RLUSD',
      '    settlement = cos.payments.create_cross_border_settlement(',
      '        source_subledger_id="sub_nova_01",',
      '        corridor="US_SG",',
      '        funding_mode="PACS_008",  # or "PAIN_013_RFP"',
      '        amount_cents=12_500_000,  # $125,000.00',
      '        recipient_name="Straits Precision Pte Ltd (Singapore)",',
      '        destination_address="rPT1Sjq2YGrBMTttX4GZHjKu9dyfzbpAYe",',
      '        destination_tag=8841,',
      '        escrow_enabled=False,',
      '        remittance_data="SG supplier invoice #INV-8841",',
      '    )',
      '    print(settlement.receipt_id, settlement.uetr, settlement.xrpl_tx_hash)',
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

const SNIPPET_KEYS: SnippetKey[] = ["payout", "crossborder", "subledger", "webhook", "oauth"];

export function SdkCodeExplorer() {
  const [selectedKey, setSelectedKey] = useState<SnippetKey>("payout");
  const [lang, setLang] = useState<"ts" | "py">("ts");
  const [copied, setCopied] = useState(false);

  const snippet = SNIPPETS[selectedKey];
  const activeIdx = SNIPPET_KEYS.indexOf(selectedKey);
  const code = lang === "ts" ? snippet.ts : snippet.py;

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard failures in restricted environments
    }
  }

  return (
    <div className="space-y-8">
      {/* Section Heading */}
      <div className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between border-b border-[#1C2C39] pb-6">
        <div>
          <div className="font-mono text-[11px] uppercase tracking-[0.14em] text-[#8FB7FF]">
            [ 05 / SDK CODE EXPLORER ]
          </div>
          <h2 className="mt-2 text-3xl sm:text-4xl font-semibold tracking-[-0.03em] text-white uppercase">
            One API. TypeScript &amp; Python.
          </h2>
        </div>
        <p className="max-w-md text-sm text-[#99AEBE] leading-relaxed">
          Select an integration scenario to inspect production-ready SDK calls with automatic OAuth2
          token refresh, idempotency keys, and HMAC-SHA256 webhook verification.
        </p>
      </div>

      {/* Waybill-style numbered stage selector + terminal code surface */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Left numbered stage list */}
        <div className="lg:col-span-4 space-y-1">
          {SNIPPET_KEYS.map((key, idx) => {
            const item = SNIPPETS[key];
            const active = key === selectedKey;
            const num = String(idx + 1).padStart(2, "0");
            return (
              <button
                key={key}
                type="button"
                onClick={() => setSelectedKey(key)}
                className="group w-full text-left py-4 transition-colors"
              >
                <div className="flex items-start gap-4">
                  <span
                    className={`font-mono text-xs pt-1 tabular-nums transition-colors ${
                      active ? "text-[#8FB7FF]" : "text-[#566C7E] group-hover:text-[#99AEBE]"
                    }`}
                  >
                    {num}
                  </span>
                  <div className="flex-1 min-w-0">
                    <div
                      className={`text-base font-medium tracking-[-0.015em] transition-colors ${
                        active ? "text-white" : "text-[#7D95A7] group-hover:text-[#CBD7DF]"
                      }`}
                    >
                      {item.title}
                    </div>
                    <p
                      className={`mt-1 text-xs leading-relaxed transition-colors ${
                        active ? "text-[#99AEBE]" : "text-[#566C7E]"
                      }`}
                    >
                      {item.subtitle}
                    </p>
                  </div>
                </div>
                {/* Waybill active underline bar */}
                <div className="mt-4 ml-8 h-[2px] w-auto bg-[#1C2C39] overflow-hidden">
                  <div
                    className={`h-full bg-[#2563EB] transition-all duration-300 ${
                      active ? "w-full" : "w-0 group-hover:w-1/3"
                    }`}
                  />
                </div>
              </button>
            );
          })}

          <div className="pt-4 pl-8 font-mono text-[10px] uppercase tracking-[0.14em] text-[#566C7E]">
            SELECT A SCENARIO TO INSPECT
          </div>
        </div>

        {/* Right architectural frame with pitch-black code terminal */}
        <div className="lg:col-span-8 rounded-[4px] border border-[#2E4050] bg-[#08121A] overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#1C2C39] bg-[#0B151D] px-5 py-3.5">
            <div className="flex items-center gap-3">
              <Terminal className="h-4 w-4 text-[#8FB7FF]" />
              <span className="font-mono text-[11px] uppercase tracking-[0.12em] text-[#CBD7DF]">
                STAGE {String(activeIdx + 1).padStart(2, "0")} / {lang === "ts" ? "TYPESCRIPT.TS" : "PYTHON.PY"}
              </span>
            </div>

            <div className="flex items-center gap-2">
              <div className="inline-flex rounded-[4px] border border-[#1C2C39] bg-[#060C10] p-0.5">
                <button
                  type="button"
                  onClick={() => setLang("ts")}
                  className={`rounded-[3px] px-3 py-1 font-mono text-[11px] font-medium transition-colors ${
                    lang === "ts"
                      ? "bg-[#2563EB] text-white"
                      : "text-[#7D95A7] hover:text-white"
                  }`}
                >
                  TypeScript SDK
                </button>
                <button
                  type="button"
                  onClick={() => setLang("py")}
                  className={`rounded-[3px] px-3 py-1 font-mono text-[11px] font-medium transition-colors ${
                    lang === "py"
                      ? "bg-[#2563EB] text-white"
                      : "text-[#7D95A7] hover:text-white"
                  }`}
                >
                  Python SDK
                </button>
              </div>

              <button
                type="button"
                onClick={handleCopy}
                className="inline-flex items-center gap-1.5 rounded-[4px] border border-[#2E4050] bg-[#101E28] px-3 py-1.5 font-mono text-[11px] text-[#E2EAF1] hover:border-[#8FB7FF]/60 hover:text-white transition-colors"
              >
                {copied ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-[#8FB7FF]" />
                    <span>COPIED</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" />
                    <span>COPY</span>
                  </>
                )}
              </button>
            </div>
          </div>

          <div className="bg-[#05090D] p-6 overflow-x-auto">
            <pre className="font-mono text-xs sm:text-[13px] leading-relaxed text-[#E2EAF1]">
              <code>{code}</code>
            </pre>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#1C2C39] bg-[#0B151D] px-5 py-3 font-mono text-[11px] text-[#7D95A7]">
            <span>
              {lang === "ts"
                ? "PACKAGE: crossriver-cos-sdk (ESM + CJS + Zod)"
                : "PACKAGE: crossriver-cos (httpx + Pydantic v2)"}
            </span>
            <span className="text-[#8FB7FF]">
              {lang === "ts" ? "npm i crossriver-cos-sdk" : "pip install crossriver-cos"}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
