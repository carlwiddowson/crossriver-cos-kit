# Cross River COS Kit

> Open-source **TypeScript SDK**, **Python SDK**, and an interactive **Next.js Marketplace, Real-Time Subledger Payouts & FedNow ↔ XRPL/RLUSD Cross-Border demo** for Cross River Bank's **COS (Core Operating System)** API. Runs locally with **zero credentials** thanks to a built-in COS Sandbox Simulator.

[![License: MIT](https://img.shields.io/badge/License-MIT-1470CC.svg)](./LICENSE)
[![TypeScript SDK](https://img.shields.io/badge/TypeScript-SDK%20v0.1.0-065F9A.svg)](./packages/sdk-ts)
[![Python SDK](https://img.shields.io/badge/Python-SDK%20v0.1.0-064E3B.svg)](./packages/sdk-py)

**Live demo:** [https://carlwiddowson.github.io/crossriver-cos-kit/](https://carlwiddowson.github.io/crossriver-cos-kit/)

![FedNow to XRPL RLUSD Two-Leg Cross-Border Settlement](./qa-screenshots/06-fednow-xrpl.png)

---

## What It Does

Cross River's **COS** powers embedded finance: real-time FBO subledgers and multi-rail money movement across RTP, FedNow, Same-Day ACH, Standard ACH, Fedwire, Cards, and Stablecoins (including RLUSD on the XRP Ledger).

**Cross River COS Kit** gives developers a clean, strongly typed way to build on COS:

| Part | Path | What it is |
| --- | --- | --- |
| **TypeScript SDK** | [`packages/sdk-ts`](./packages/sdk-ts) | `crossriver-cos-sdk`: OAuth 2.0 token management, Zod-validated models, FedNow ↔ XRPL cross-border settlement, idempotency, pagination, retries, and HMAC webhook verification. |
| **Python SDK** | [`packages/sdk-py`](./packages/sdk-py) | `crossriver-cos-sdk` for Python 3.10+ (`httpx` + `pydantic` v2), with full feature parity with the TypeScript SDK. |
| **Demo App** | [`apps/demo`](./apps/demo) | A Next.js telemetry dashboard for Master FBO subledgers, multi-rail payouts, FedNow ↔ XRPL/RLUSD two-leg cross-border settlement, HMAC webhook verification, and a TS/Python code explorer. |
| **COS Sandbox Simulator** | inside `apps/demo` | A local stand-in for the COS API, so you can test every rail and webhook flow without partner credentials. |

The default is the simulator. Switching to the live Cross River **Sandbox** or **Production** only means changing environment variables (see [Connecting to Live Cross River](#connecting-to-live-cross-river-sandbox--production)).

![Cross River COS Kit Overview](./qa-screenshots/01-overview.png)

---

## What It's For (Use Cases)

- **FedNow ↔ XRPL/RLUSD Two-Leg Cross-Border Settlement.** Fund domestically over FedNow (`pacs.008` credit transfer or `pain.013` Request for Payment, validated up to the `$10,000,000` network limit), reconcile on a Cross River COS FBO subledger, and settle internationally in **RLUSD on the XRP Ledger** in ~3–5 seconds (with optional XRPL Escrow lock) while binding the ISO 20022 `UETR` and XRPL `tx_hash` into a single cryptographic receipt proof.
- **Marketplace & Creator Instant Payouts.** One Master FBO account holds the funds, and each seller or creator gets a subledger. When a sale clears, pay the seller from their subledger over RTP or FedNow in seconds instead of waiting days for ACH.
- **Earned Wage Access (EWA).** Employers or payroll providers keep subledgers per employee or program, then push earned wages on demand over RTP or FedNow, including nights and weekends.
- **SMB Embedded Banking & Treasury.** Open accounts and subledgers for small businesses, show balances that reconcile in real time, and move money between operating, reserve, and tax subledgers.
- **Multi-Rail Payment Orchestration.** Use one `payments` API to send over **RTP**, **FedNow**, **Same-Day ACH**, **ACH**, **Wire**, or **Stablecoin** (RLUSD/USDC). Pick the rail by speed, cost, and availability, and keep the same code for each.
- **Webhook Testing & Partner Onboarding.** The webhook playground sends HMAC-SHA256 signed events (`cos-signature`), lets you tamper with a payload to see verification fail, and replays events so partner engineers can integrate before getting live credentials.

---

## Architecture

```mermaid
flowchart LR
    UI["Next.js Telemetry Demo<br/>(apps/demo)"] -->|"CosClient (TypeScript SDK)"| SDK_TS["crossriver-cos-sdk<br/>(packages/sdk-ts)"]
    PY_APP["Partner Backend / Scripts"] -->|"CosClient (Python SDK)"| SDK_PY["crossriver-cos-sdk<br/>(packages/sdk-py)"]

    SDK_TS -->|"OAuth2 /connect/token<br/>+ Bearer + Idempotency-Key"| GATEWAY{"COS Environment"}
    SDK_PY -->|"OAuth2 /connect/token<br/>+ Bearer + Idempotency-Key"| GATEWAY

    GATEWAY -->|"COS_ENVIRONMENT=simulator"| SIM["Embedded COS Simulator<br/>(Master FBO, Subledgers,<br/>Multi-Rail, FedNow ↔ XRPL & HMAC Webhooks)"]
    GATEWAY -->|"COS_ENVIRONMENT=sandbox / production"| CRB["Cross River Bank COS API<br/>(sandbox.crossriver.com / api.crossriver.com)"]

    SIM -.->|"cos-signature (HMAC-SHA256)"| WH["Webhook Verifier & Inspector"]
    CRB -.->|"cos-signature (HMAC-SHA256)"| WH
```

---

## Quick Start

### Prerequisites

- **Node.js 18.18+** and npm (for the TypeScript SDK and demo app)
- **Python 3.10+** (only for the Python SDK)

### 1. Run the Demo App (No Credentials Required)

```bash
cd crossriver-cos-kit   # the folder containing this README

npm run setup   # installs & builds the TypeScript SDK, then installs the demo app
npm run dev     # starts the demo at http://localhost:3000
```

Then open [http://localhost:3000](http://localhost:3000).

Or try the hosted version: [https://carlwiddowson.github.io/crossriver-cos-kit/](https://carlwiddowson.github.io/crossriver-cos-kit/). GitHub Pages can only serve static files, so in that build the demo's `/api/demo/*` calls are answered inside your browser by the same TypeScript SDK and COS simulator (`npm run build:pages`). Each visitor gets their own simulator state, and the normal Node server build is unchanged.

Prefer explicit commands? These do the same thing:

```bash
npm --prefix packages/sdk-ts install && npm --prefix packages/sdk-ts run build
npm --prefix apps/demo install && npm --prefix apps/demo run dev
```

In the demo you can explore:

- **Overview & Master FBO**: The reconciled FBO balance, allocation ratio, interactive settlement replay, rail status, and payout volume by rail.
- **Subledger Hierarchy**: The Master FBO tree, virtual accounts for each creator or seller, instant funding, and a **Create Subledger** modal.
- **Multi-Rail Instant Payouts**: A composer for RTP, FedNow, Same-Day ACH, ACH, Wire, and Stablecoin (RLUSD/USDC) payouts, with idempotency key controls and UETR inspection.
- **FedNow ↔ XRPL Cross-Border**: A dedicated two-leg settlement console (`US → SG`, `US → UK`, `US → EU`, `US → MX`) with live `$10M` FedNow limit validation, `pacs.008` / `pain.013` RFP funding modes, optional XRPL Escrow lock, a 4-stage timeline, and a unified receipt binding the FedNow `UETR` + XRPL `tx_hash` + `ledger_index` while emitting signed `payment.fednow.settled` and `payment.xrpl.rlusd.settled` / `escrowed` webhooks.
- **Webhook Playground & Inspector**: A live stream of HMAC-SHA256 signed events, a tamper-detection test, and event replay.
- **SDK Code Explorer**: TypeScript and Python snippets for every operation, ready to copy.

### 2. Run the TypeScript SDK Tests

```bash
npm run setup      # if you haven't already
npm run test:ts
```

Or directly: `cd packages/sdk-ts && npm install && npm run typecheck && npm run build && npm test`

### 3. Run the Python SDK Tests

```bash
cd packages/sdk-py
python3 -m venv .venv
.venv/bin/pip install -e ".[dev]"
.venv/bin/pytest -v
```

Once the virtual environment exists, you can also run `npm run test:py` from the repo root.

---

## SDK Examples

### TypeScript — Multi-Rail Payout & FedNow ↔ XRPL Cross-Border

```ts
import { CosClient } from "crossriver-cos-sdk";

const cos = new CosClient({
  environment: "simulator", // "simulator" | "sandbox" | "production"
  clientId: process.env.COS_CLIENT_ID!,
  clientSecret: process.env.COS_CLIENT_SECRET!,
});

// 1. Instant domestic payout
const payout = await cos.payments.create({
  sourceSubledgerId: "sub_nova_01",
  rail: "RTP",
  amountCents: 185_000, // $1,850.00 in integral cents
  destination: {
    recipientName: "Nova Design Operating",
    routingNumber: "021000021",
    accountNumber: "482901847",
  },
  remittanceData: "Creator instant payout",
});

// 2. Two-leg FedNow -> COS FBO -> XRPL RLUSD cross-border settlement
const settlement = await cos.payments.createCrossBorderSettlement({
  sourceSubledgerId: "sub_nova_01",
  corridor: "US_SG", // "US_SG" | "US_UK" | "US_EU" | "US_MX"
  fundingMode: "PACS_008", // or "PAIN_013_RFP" for Request for Payment
  amountCents: 12_500_000, // $125,000.00 (validated <= $10,000,000)
  recipientName: "Straits Precision Pte Ltd (Singapore)",
  destinationAddress: "rPT1Sjq2YGrBMTttX4GZHjKu9dyfzbpAYe",
  destinationTag: 8841,
  escrowEnabled: false,
  remittanceData: "SG supplier invoice #INV-8841",
});

console.log(settlement.receiptId, settlement.uetr, settlement.xrplTxHash);
```

### Python — Multi-Rail Payout & FedNow ↔ XRPL Cross-Border

```python
from crossriver_cos import CosClient, CosClientConfig

with CosClient(
    CosClientConfig(
        environment="simulator",  # "simulator" | "sandbox" | "production"
        client_id="your_client_id",
        client_secret="your_client_secret",
    )
) as cos:
    # 1. Instant domestic payout
    payout = cos.payments.create(
        source_subledger_id="sub_nova_01",
        rail="FEDNOW",
        amount_cents=185_000,
        destination={
            "recipient_name": "Nova Design Operating",
            "routing_number": "021000021",
            "account_number": "482901847",
        },
        remittance_data="Creator instant payout",
    )

    # 2. Two-leg FedNow -> COS FBO -> XRPL RLUSD cross-border settlement
    settlement = cos.payments.create_cross_border_settlement(
        source_subledger_id="sub_nova_01",
        corridor="US_SG",
        funding_mode="PACS_008",  # or "PAIN_013_RFP"
        amount_cents=12_500_000,  # $125,000.00
        recipient_name="Straits Precision Pte Ltd (Singapore)",
        destination_address="rPT1Sjq2YGrBMTttX4GZHjKu9dyfzbpAYe",
        destination_tag=8841,
        escrow_enabled=False,
        remittance_data="SG supplier invoice #INV-8841",
    )
    print(settlement.receipt_id, settlement.uetr, settlement.xrpl_tx_hash)
```

---

## Connecting to Live Cross River Sandbox / Production

1. Copy the example env file into the demo app:

   ```bash
   cp .env.example apps/demo/.env.local
   ```

2. Edit `apps/demo/.env.local` with your Cross River COS partner credentials:

   ```env
   COS_ENVIRONMENT=sandbox
   COS_CLIENT_ID=your_crossriver_client_id
   COS_CLIENT_SECRET=your_crossriver_client_secret
   COS_PARTNER_ID=your_partner_id
   COS_WEBHOOK_SECRET=your_webhook_signing_secret
   ```

3. Restart the demo (`npm run dev`). Set `COS_ENVIRONMENT=production` for Production, or `simulator` to go back to local mode.

No code changes are needed. The SDK targets the matching auth and API endpoints for each environment. **Never commit `.env.local` or real secrets.** They are excluded by `.gitignore`.

---

## Key Capabilities (TypeScript & Python)

- **OAuth 2.0 Client Credentials Manager**: Caches tokens, refreshes them early (60s before expiry by default), deduplicates concurrent refreshes, and retries once after a 401 with a fresh token.
- **Resilient HTTP Transport**: Retries with exponential backoff and jitter, only on retryable statuses (`429`, `500`, `502`, `503`, `504`) and transient network errors. Never retries client validation errors (`400`, `404`, `422`).
- **Built-in Idempotency**: Adds a UUID v4 `Idempotency-Key` header to mutating calls automatically, and lets the caller override it.
- **Cursor Pagination Iterators**: `for await (const s of cos.subledgers.iterate())` in TypeScript and `for s in cos.subledgers.iterate():` in Python.
- **HMAC-SHA256 Webhook Security**: Signs and verifies the `cos-signature` header (`t=<unix_ts>,v1=<hex>` over `<ts>.<raw_body>`) with a timing-safe comparison and a configurable replay-protection window (20 minutes by default, per the Cross River docs).
- **Full Resource Coverage**: `customers`, `accounts`, `subledgers`, `payments` (RTP, FedNow, Same-Day ACH, ACH, Wire, Stablecoin, plus FedNow ↔ XRPL/RLUSD cross-border settlement), `cards`, and `webhooks`.

---

## Repository Structure

```text
crossriver-cos-kit/
├── packages/
│   ├── sdk-ts/          # TypeScript SDK (crossriver-cos-sdk) + Vitest suite
│   └── sdk-py/          # Python 3.10+ SDK (httpx + pydantic v2) + pytest suite
├── apps/
│   └── demo/            # Next.js demo app + embedded COS Sandbox Simulator
├── qa-screenshots/      # Screenshots of the demo app
├── .env.example         # Environment variable template
├── CONTRIBUTING.md
├── LICENSE
└── README.md
```

### Root Scripts

| Command | What it does |
| --- | --- |
| `npm run setup` | Installs and builds the TypeScript SDK, then installs the demo app |
| `npm run dev` | Builds the TypeScript SDK and starts the demo app on port 3000 |
| `npm run test:ts` | Runs the TypeScript SDK test suite (Vitest) |
| `npm run build:ts` | Builds the TypeScript SDK into `packages/sdk-ts/dist` |
| `npm run test:py` | Runs the Python SDK tests using `packages/sdk-py/.venv` |
| `npm run build:demo` | Production build of the demo app |
| `npm run dev:demo` | Starts the demo app without rebuilding the SDK |
| `npm run build:pages` | Builds the static GitHub Pages export into `apps/demo/out` |

---

## Contributing

Contributions are welcome. See [CONTRIBUTING.md](./CONTRIBUTING.md) for guidelines.

## Disclaimer

This is an independent open-source developer toolkit built to speed up partner integrations with Cross River Bank's COS API. It is not officially affiliated with or endorsed by Cross River Bank.

## License

MIT. See [LICENSE](./LICENSE).
