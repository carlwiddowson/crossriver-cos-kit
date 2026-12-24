/**
 * In-browser stand-in for the demo's Next.js API routes, used only by the
 * static GitHub Pages export (NEXT_PUBLIC_STATIC_DEMO=1).
 *
 * The UI keeps calling `/api/demo/*` exactly as it does against the Node
 * server. Those calls are intercepted here and answered by the real
 * TypeScript SDK (`crossriver-cos-sdk`) running in the browser, which in turn
 * talks to an in-browser replica of the `/api/cos/*` simulator routes backed
 * by the same `cos-simulator` state. No network request leaves the page.
 */
import { CosClient, randomUUIDShim } from "./static-demo-deps";
import {
  SIMULATOR_WEBHOOK_SECRET,
  createSimulatorCrossBorderSettlement,
  createSimulatorPayment,
  createSimulatorSubledger,
  fundSimulatorSubledger,
  getSimulatorState,
  issueSimulatorToken,
  reconcileMasterAccount,
  replaySimulatorWebhook,
} from "./cos-simulator";
import { verifyWebhookSignature } from "crossriver-cos-sdk";

const SIM_ORIGIN = "http://cos-simulator.local";

type Json = unknown;

function json(body: Json, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function list<T>(items: T[]) {
  return { data: items, nextCursor: null, hasMore: false, total: items.length };
}

async function readBody(init?: RequestInit, input?: RequestInfo | URL): Promise<Record<string, any>> {
  try {
    if (init?.body != null) {
      return typeof init.body === "string" ? JSON.parse(init.body) : {};
    }
    if (typeof Request !== "undefined" && input instanceof Request) {
      const text = await input.clone().text();
      return text ? JSON.parse(text) : {};
    }
  } catch {
    return {};
  }
  return {};
}

async function readText(init?: RequestInit, input?: RequestInfo | URL): Promise<string> {
  if (init?.body != null) return typeof init.body === "string" ? init.body : String(init.body);
  if (typeof Request !== "undefined" && input instanceof Request) return input.clone().text();
  return "";
}

function headerValue(init: RequestInit | undefined, input: RequestInfo | URL | undefined, name: string): string | null {
  const h = init?.headers ?? (typeof Request !== "undefined" && input instanceof Request ? input.headers : undefined);
  if (!h) return null;
  return new Headers(h as HeadersInit).get(name);
}

/** Mirrors apps/demo/src/app/api/cos/** route handlers. */
async function handleCosRoute(url: URL, method: string, input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const path = url.pathname.replace(/^\/api\/cos/, "");
  const state = getSimulatorState();

  if (path === "/connect/token" && method === "POST") {
    const params = new URLSearchParams(await readText(init, input));
    if (params.get("grant_type") !== "client_credentials" || !params.get("client_id") || !params.get("client_secret")) {
      return json(
        { error: "invalid_request", message: "Expected grant_type=client_credentials, client_id, client_secret" },
        400
      );
    }
    return json(issueSimulatorToken());
  }
  if (path === "/v1/accounts/master" && method === "GET") return json(reconcileMasterAccount(state));
  if (path === "/v1/cards" && method === "GET") return json(list(state.cards));
  if (path === "/v1/customers" && method === "GET") return json(list(state.customers));

  if (path === "/v1/subledgers") {
    if (method === "GET") return json(list(state.subledgers));
    if (method === "POST") {
      try {
        return json(createSimulatorSubledger((await readBody(init, input)) as any), 201);
      } catch (err) {
        return json({ message: err instanceof Error ? err.message : "Failed to create subledger" }, 400);
      }
    }
  }
  let m = path.match(/^\/v1\/subledgers\/([^/]+)\/entries$/);
  if (m && method === "GET") {
    const id = decodeURIComponent(m[1]);
    return json(list(state.ledgerEntries.filter((e) => e.subledgerId === id)));
  }
  m = path.match(/^\/v1\/subledgers\/([^/]+)\/fund$/);
  if (m && method === "POST") {
    try {
      const body = await readBody(init, input);
      return json(fundSimulatorSubledger(decodeURIComponent(m[1]), Number(body.amountCents), body.description));
    } catch (err) {
      return json({ message: err instanceof Error ? err.message : "Failed to fund subledger" }, 400);
    }
  }

  if (path === "/v1/payments") {
    if (method === "GET") {
      const rail = url.searchParams.get("rail");
      const subledgerId = url.searchParams.get("subledgerId");
      return json(
        list(
          state.payments.filter((p) => {
            if (rail && p.rail !== rail) return false;
            if (subledgerId && p.sourceSubledgerId !== subledgerId) return false;
            return true;
          })
        )
      );
    }
    if (method === "POST") {
      try {
        const body = await readBody(init, input);
        const idempotencyKey =
          headerValue(init, input, "idempotency-key") ?? body.idempotencyKey ?? randomUUIDShim();
        const payment = createSimulatorPayment({
          sourceSubledgerId: body.sourceSubledgerId,
          rail: body.rail,
          amountCents: Number(body.amountCents),
          destination: body.destination,
          remittanceData: body.remittanceData,
          idempotencyKey,
        });
        return json(payment, 201);
      } catch (err) {
        return json({ message: err instanceof Error ? err.message : "Failed to execute payment" }, 400);
      }
    }
  }

  if (path === "/v1/payments/cross-border") {
    if (method === "GET") {
      const corridor = url.searchParams.get("corridor");
      const subledgerId = url.searchParams.get("subledgerId");
      let items = state.crossBorderSettlements;
      if (corridor) items = items.filter((s) => s.corridor === corridor);
      if (subledgerId) items = items.filter((s) => s.sourceSubledgerId === subledgerId);
      return json(list(items));
    }
    if (method === "POST") {
      try {
        const body = await readBody(init, input);
        const idempotencyKey =
          headerValue(init, input, "idempotency-key") ??
          body.idempotencyKey ??
          `idem_cbs_${randomUUIDShim().slice(0, 10)}`;
        const settlement = createSimulatorCrossBorderSettlement({
          sourceSubledgerId: body.sourceSubledgerId,
          corridor: body.corridor,
          fundingMode: body.fundingMode,
          amountCents: Number(body.amountCents),
          senderBankName: body.senderBankName,
          senderRoutingNumber: body.senderRoutingNumber,
          recipientName: body.recipientName,
          destinationAddress: body.destinationAddress,
          destinationTag:
            body.destinationTag !== undefined && body.destinationTag !== ""
              ? Number(body.destinationTag)
              : undefined,
          issuer: body.issuer,
          escrowEnabled: Boolean(body.escrowEnabled),
          escrowCondition: body.escrowCondition,
          remittanceData: body.remittanceData,
          idempotencyKey,
        });
        return json(settlement, 201);
      } catch (err) {
        return json(
          { message: err instanceof Error ? err.message : "Failed to execute cross-border settlement" },
          400
        );
      }
    }
  }
  m = path.match(/^\/v1\/payments\/cross-border\/([^/]+)$/);
  if (m && method === "GET") {
    const id = decodeURIComponent(m[1]);
    const found = state.crossBorderSettlements.find((s) => s.id === id);
    if (!found) return json({ message: `Cross-border settlement ${id} not found` }, 404);
    return json(found);
  }

  if (path === "/v1/webhooks/events" && method === "GET") return json(list(state.webhookEvents));
  m = path.match(/^\/v1\/webhooks\/events\/([^/]+)\/replay$/);
  if (m && method === "POST") {
    try {
      return json(replaySimulatorWebhook(decodeURIComponent(m[1])));
    } catch (err) {
      return json({ message: err instanceof Error ? err.message : "Failed to replay webhook" }, 404);
    }
  }
  if (path === "/v1/webhooks/verify" && method === "POST") {
    try {
      const body = await readBody(init, input);
      const valid = verifyWebhookSignature({
        payload: String(body.payload ?? ""),
        signatureHeader: String(body.signatureHeader ?? ""),
        secret: body.secret ?? SIMULATOR_WEBHOOK_SECRET,
        toleranceSeconds: 86400,
      });
      return json({ verified: valid });
    } catch (err) {
      return json({ verified: false, error: err instanceof Error ? err.message : "Verification failed" });
    }
  }

  return json({ message: `No simulator route for ${method} ${path}` }, 404);
}

const simulatorFetch: typeof globalThis.fetch = async (input, init) => {
  const href = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  const url = new URL(href, SIM_ORIGIN);
  const method = (init?.method ?? (typeof Request !== "undefined" && input instanceof Request ? input.method : "GET")).toUpperCase();
  return handleCosRoute(url, method, input, init);
};

function createBrowserCosClient(): CosClient {
  return new CosClient({
    environment: "simulator",
    clientId: "crb_demo_marketplace_client",
    clientSecret: "crb_demo_secret_2026",
    partnerId: "partner_crb_demo_001",
    webhookSecret: SIMULATOR_WEBHOOK_SECRET,
    apiBaseUrl: `${SIM_ORIGIN}/api/cos`,
    authUrl: `${SIM_ORIGIN}/api/cos/connect/token`,
    fetch: simulatorFetch,
  });
}

let client: CosClient | null = null;
const cos = () => (client ??= createBrowserCosClient());

/** Mirrors apps/demo/src/app/api/demo/** route handlers. */
async function handleDemoRoute(pathname: string, method: string, input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const route = pathname.slice(pathname.indexOf("/api/demo"));

  if (route === "/api/demo/dashboard" && method === "GET") {
    try {
      const c = cos();
      const [masterOverview, subledgers, payments, crossBorderSettlements, webhookEvents] = await Promise.all([
        c.accounts.getMaster(),
        c.subledgers.list(),
        c.payments.list(),
        c.payments.listCrossBorderSettlements(),
        c.webhooks.listEvents(),
      ]);
      return json({
        environment: c.config.environment,
        masterOverview,
        subledgers: subledgers.data,
        payments: payments.data,
        crossBorderSettlements: crossBorderSettlements.data,
        webhookEvents: webhookEvents.data,
      });
    } catch (err) {
      return json({ message: err instanceof Error ? err.message : "Failed to load COS dashboard" }, 500);
    }
  }

  if (route === "/api/demo/payments" && method === "POST") {
    try {
      const body = await readBody(init, input);
      const payment = await cos().payments.create({
        sourceSubledgerId: body.sourceSubledgerId,
        rail: body.rail,
        amountCents: Number(body.amountCents),
        destination: body.destination,
        remittanceData: body.remittanceData || undefined,
        idempotencyKey: body.idempotencyKey || undefined,
      });
      return json(payment, 201);
    } catch (err) {
      return json({ message: err instanceof Error ? err.message : "Payment execution failed" }, 400);
    }
  }

  if (route === "/api/demo/subledgers" && method === "POST") {
    try {
      const body = await readBody(init, input);
      if (body.action === "fund" && body.subledgerId) {
        const updated = await cos().subledgers.fund(
          body.subledgerId,
          Number(body.amountCents),
          body.description ?? "Master FBO allocation"
        );
        return json(updated);
      }
      const created = await cos().subledgers.create({
        masterAccountNumber: body.masterAccountNumber ?? "8900000001",
        title: body.title,
        ownerName: body.ownerName,
        ownerRole: body.ownerRole ?? "seller",
        initialFundingCents: Number(body.initialFundingCents ?? 0),
      });
      return json(created, 201);
    } catch (err) {
      return json({ message: err instanceof Error ? err.message : "Subledger action failed" }, 400);
    }
  }

  if (route === "/api/demo/webhooks" && method === "POST") {
    try {
      const body = await readBody(init, input);
      if (body.action === "replay" && body.eventId) {
        return json(await cos().webhooks.replayEvent(body.eventId));
      }
      if (body.action === "verify") {
        try {
          const verified = cos().webhooks.verifySignature({
            payload: String(body.payload ?? ""),
            signatureHeader: String(body.signatureHeader ?? ""),
            toleranceSeconds: 86400,
          });
          return json({ verified });
        } catch (err) {
          return json({ verified: false, error: err instanceof Error ? err.message : "Invalid signature" });
        }
      }
      return json({ message: "Unknown webhook action" }, 400);
    } catch (err) {
      return json({ message: err instanceof Error ? err.message : "Webhook action failed" }, 400);
    }
  }

  if (route === "/api/demo/cross-border") {
    if (method === "GET") {
      try {
        return json(await cos().payments.listCrossBorderSettlements());
      } catch (err) {
        return json(
          { message: err instanceof Error ? err.message : "Failed to list cross-border settlements" },
          500
        );
      }
    }
    if (method === "POST") {
      try {
        const body = await readBody(init, input);
        const settlement = await cos().payments.createCrossBorderSettlement({
          sourceSubledgerId: body.sourceSubledgerId,
          corridor: body.corridor,
          fundingMode: body.fundingMode ?? "PACS_008",
          amountCents: Number(body.amountCents),
          senderBankName: body.senderBankName || undefined,
          senderRoutingNumber: body.senderRoutingNumber || undefined,
          recipientName: body.recipientName,
          destinationAddress: body.destinationAddress,
          destinationTag:
            body.destinationTag !== undefined && body.destinationTag !== ""
              ? Number(body.destinationTag)
              : undefined,
          issuer: body.issuer || undefined,
          escrowEnabled: Boolean(body.escrowEnabled),
          escrowCondition: body.escrowCondition || undefined,
          remittanceData: body.remittanceData || undefined,
          idempotencyKey: body.idempotencyKey || undefined,
        });
        return json(settlement, 201);
      } catch (err) {
        return json({ message: err instanceof Error ? err.message : "Cross-border settlement failed" }, 400);
      }
    }
  }

  return json({ message: `No demo route for ${method} ${route}` }, 404);
}

export function installStaticDemoApi(): void {
  if (typeof window === "undefined") return;
  const w = window as Window & { __crbStaticDemoApi?: boolean };
  if (w.__crbStaticDemoApi) return;
  w.__crbStaticDemoApi = true;

  const originalFetch = window.fetch.bind(window);
  window.fetch = (input: RequestInfo | URL, init?: RequestInit) => {
    const href = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    const url = new URL(href, window.location.href);
    const method = (
      init?.method ?? (typeof Request !== "undefined" && input instanceof Request ? input.method : "GET")
    ).toUpperCase();
    if (url.origin === window.location.origin && url.pathname.includes("/api/demo/")) {
      return handleDemoRoute(url.pathname, method, input, init);
    }
    if (url.origin === window.location.origin && url.pathname.includes("/api/cos/")) {
      return handleCosRoute(url, method, input, init);
    }
    return originalFetch(input, init);
  };
}
