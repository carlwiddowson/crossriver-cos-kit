import { describe, expect, it, vi } from "vitest";
import {
  CosApiError,
  CosClient,
  CosValidationError,
  CosWebhookSignatureError,
  OAuthTokenManager,
  resolveConfig,
  signWebhookPayload,
  verifyWebhookSignature,
} from "../src/index.js";

function jsonResponse(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", ...headers },
  });
}

describe("OAuthTokenManager", () => {
  it("caches tokens, deduplicates concurrent refreshes, and refreshes early before expiry", async () => {
    let currentTime = 1_000_000;
    let tokenCalls = 0;

    const mockFetch = vi.fn(async () => {
      tokenCalls += 1;
      await new Promise((r) => setTimeout(r, 10));
      return jsonResponse({
        access_token: `tok_${tokenCalls}`,
        token_type: "Bearer",
        expires_in: 120,
      });
    });

    const config = resolveConfig({
      environment: "simulator",
      clientId: "cid_test",
      clientSecret: "csec_test",
      tokenRefreshBufferSeconds: 30,
      fetch: mockFetch as unknown as typeof fetch,
    });

    const mgr = new OAuthTokenManager(config, () => currentTime);

    // 5 concurrent callers should trigger only 1 token request
    const [t1, t2, t3, t4, t5] = await Promise.all([
      mgr.getAccessToken(),
      mgr.getAccessToken(),
      mgr.getAccessToken(),
      mgr.getAccessToken(),
      mgr.getAccessToken(),
    ]);
    expect(tokenCalls).toBe(1);
    expect([t1, t2, t3, t4, t5]).toEqual(["tok_1", "tok_1", "tok_1", "tok_1", "tok_1"]);

    // Still valid at t + 80s (expires at 120s, buffer 30s -> refresh at 90s)
    currentTime += 80_000;
    expect(await mgr.getAccessToken()).toBe("tok_1");
    expect(tokenCalls).toBe(1);

    // Enters refresh buffer at t + 95s -> refreshes automatically
    currentTime += 15_000;
    expect(await mgr.getAccessToken()).toBe("tok_2");
    expect(tokenCalls).toBe(2);
  });
});

describe("CosHttpClient retries, idempotency & pagination", () => {
  it("retries retryable 429/503 responses with backoff and does not retry 400", async () => {
    let attempts = 0;
    const mockFetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith("/connect/token")) {
        return jsonResponse({ access_token: "tok_abc", expires_in: 3600 });
      }
      if (url.includes("/v1/accounts/master")) {
        attempts += 1;
        if (attempts === 1) return jsonResponse({ message: "rate limited" }, 429, { "retry-after": "0" });
        if (attempts === 2) return jsonResponse({ message: "upstream busy" }, 503);
        return jsonResponse({
          masterAccount: {
            id: "ma_1",
            masterAccountNumber: "8900000001",
            routingNumber: "021214891",
            title: "Master FBO",
            accountType: "FBO",
            currency: "USD",
            balanceCents: 1_000_000,
            allocatedCents: 600_000,
            unallocatedCents: 400_000,
            status: "open",
            updatedAt: "2026-12-17T00:00:00Z",
          },
          subledgerCount: 2,
          reconciled: true,
        });
      }
      return jsonResponse({ message: "bad request", code: "INVALID_FIELD" }, 400);
    });

    const cos = new CosClient({
      environment: "simulator",
      clientId: "cid",
      clientSecret: "csec",
      retry: { maxRetries: 3, baseDelayMs: 5, maxDelayMs: 20 },
      fetch: mockFetch as unknown as typeof fetch,
    });

    const overview = await cos.accounts.getMaster();
    expect(attempts).toBe(3);
    expect(overview.masterAccount.masterAccountNumber).toBe("8900000001");

    // 400 must fail immediately without retry
    const callsBefore = mockFetch.mock.calls.length;
    await expect(cos.customers.get("bad_id")).rejects.toBeInstanceOf(CosApiError);
    expect(mockFetch.mock.calls.length - callsBefore).toBe(1);
  });

  it("injects automatic Idempotency-Key on POST and honors custom idempotencyKey", async () => {
    const seenKeys: (string | null)[] = [];
    const mockFetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.endsWith("/connect/token")) {
        return jsonResponse({ access_token: "tok_idemp", expires_in: 3600 });
      }
      const headers = new Headers(init?.headers);
      seenKeys.push(headers.get("Idempotency-Key"));
      return jsonResponse({
        id: "pay_1",
        idempotencyKey: headers.get("Idempotency-Key") ?? "",
        sourceSubledgerId: "sub_1",
        sourceAccountNumber: "8900001001",
        masterAccountNumber: "8900000001",
        rail: "RTP",
        networkPlatform: "TCH",
        amountCents: 25000,
        feeCents: 25,
        currency: "USD",
        status: "settled",
        destination: { recipientName: "Acme Studio", routingNumber: "021000021", accountNumber: "123456789" },
        estimatedSettlement: "Instant (< 5s)",
        settledAt: "2026-12-17T00:00:00Z",
        createdAt: "2026-12-17T00:00:00Z",
      });
    });

    const cos = new CosClient({
      environment: "simulator",
      clientId: "cid",
      clientSecret: "csec",
      fetch: mockFetch as unknown as typeof fetch,
    });

    await cos.payments.create({
      sourceSubledgerId: "sub_1",
      rail: "RTP",
      amountCents: 25000,
      destination: { recipientName: "Acme Studio", routingNumber: "021000021", accountNumber: "123456789" },
    });

    await cos.payments.create({
      sourceSubledgerId: "sub_1",
      rail: "FEDNOW",
      amountCents: 10000,
      destination: { recipientName: "Acme Studio", routingNumber: "021000021", accountNumber: "123456789" },
      idempotencyKey: "custom-key-123",
    });

    expect(seenKeys[0]).toMatch(/^[0-9a-f-]{36}$/i);
    expect(seenKeys[1]).toBe("custom-key-123");
  });

  it("iterates across multiple cursor-paginated pages", async () => {
    const mockFetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = new URL(String(input));
      if (url.pathname.endsWith("/connect/token")) {
        return jsonResponse({ access_token: "tok_page", expires_in: 3600 });
      }
      const cursor = url.searchParams.get("cursor");
      if (!cursor) {
        return jsonResponse({
          data: [{ id: "sub_1" }, { id: "sub_2" }],
          nextCursor: "cur_2",
          hasMore: true,
        });
      }
      return jsonResponse({
        data: [{ id: "sub_3" }],
        nextCursor: null,
        hasMore: false,
      });
    });

    const cos = new CosClient({
      environment: "simulator",
      clientId: "cid",
      clientSecret: "csec",
      fetch: mockFetch as unknown as typeof fetch,
    });

    const ids: string[] = [];
    for await (const sub of cos.subledgers.iterate({ limit: 2 })) {
      ids.push(sub.id);
    }
    expect(ids).toEqual(["sub_1", "sub_2", "sub_3"]);
  });

  it("refreshes token once automatically on HTTP 401", async () => {
    let tokenCount = 0;
    let apiCount = 0;
    const mockFetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith("/connect/token")) {
        tokenCount += 1;
        return jsonResponse({ access_token: `tok_${tokenCount}`, expires_in: 3600 });
      }
      apiCount += 1;
      if (apiCount === 1) {
        return jsonResponse({ message: "expired" }, 401);
      }
      return jsonResponse({ data: [] });
    });

    const cos = new CosClient({
      environment: "simulator",
      clientId: "cid",
      clientSecret: "csec",
      fetch: mockFetch as unknown as typeof fetch,
    });

    const res = await cos.accounts.list();
    expect(res.data).toEqual([]);
    expect(tokenCount).toBe(2);
    expect(apiCount).toBe(2);
  });
});

describe("Webhook HMAC-SHA256 signature verification", () => {
  const secret = "whsec_crb_demo_secret_987654";
  const payload = JSON.stringify({
    id: "evt_001",
    eventType: "InstantPayment.RTP.Settled",
    resourceId: "pay_001",
    amountCents: 150000,
  });

  it("verifies valid cos-signature headers", () => {
    const now = 1_766_000_000;
    const header = signWebhookPayload(payload, secret, now);
    expect(header).toMatch(/^t=1766000000,v1=[0-9a-f]{64}$/);
    expect(
      verifyWebhookSignature({
        payload,
        signatureHeader: header,
        secret,
        nowSeconds: now + 30,
      })
    ).toBe(true);
  });

  it("rejects tampered payloads, wrong secrets, malformed headers, and expired timestamps", () => {
    const now = 1_766_000_000;
    const header = signWebhookPayload(payload, secret, now);

    expect(() =>
      verifyWebhookSignature({
        payload: payload + " ",
        signatureHeader: header,
        secret,
        nowSeconds: now,
      })
    ).toThrow(CosWebhookSignatureError);

    expect(() =>
      verifyWebhookSignature({
        payload,
        signatureHeader: header,
        secret: "wrong_secret",
        nowSeconds: now,
      })
    ).toThrow(CosWebhookSignatureError);

    expect(() =>
      verifyWebhookSignature({
        payload,
        signatureHeader: header,
        secret,
        toleranceSeconds: 300,
        nowSeconds: now + 400,
      })
    ).toThrow(CosWebhookSignatureError);

    expect(() =>
      verifyWebhookSignature({
        payload,
        signatureHeader: "invalid-header",
        secret,
        nowSeconds: now,
      })
    ).toThrow(CosWebhookSignatureError);
  });
});

describe("Resource clients & Zod validation", () => {
  it("validates inputs and exercises customers, subledgers, payments, cards, and webhooks", async () => {
    const mockFetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.endsWith("/connect/token")) {
        return jsonResponse({ access_token: "tok_res", expires_in: 3600 });
      }
      if (url.endsWith("/v1/customers") && init?.method === "POST") {
        return jsonResponse({
          id: "cust_1",
          type: "business",
          legalName: "Solaris Media LLC",
          email: "ops@solaris.example",
          kycStatus: "approved",
          createdAt: "2026-12-17T00:00:00Z",
        });
      }
      if (url.endsWith("/v1/subledgers") && init?.method === "POST") {
        return jsonResponse({
          id: "sub_9",
          masterAccountNumber: "8900000001",
          accountNumber: "8900001009",
          routingNumber: "021214891",
          title: "Solaris Payout Subledger",
          ownerName: "Solaris Media LLC",
          ownerRole: "creator",
          currency: "USD",
          balanceCents: 50000,
          availableBalanceCents: 50000,
          pendingCents: 0,
          status: "open",
          createdAt: "2026-12-17T00:00:00Z",
        });
      }
      if (url.endsWith("/v1/cards") && init?.method === "POST") {
        return jsonResponse({
          id: "card_1",
          subledgerId: "sub_9",
          cardholderName: "Maya Lin",
          last4: "4242",
          brand: "VISA",
          type: "virtual",
          status: "active",
          spendLimitCents: 500000,
          spentCents: 0,
          createdAt: "2026-12-17T00:00:00Z",
        });
      }
      if (url.endsWith("/v1/webhooks/registrations") && init?.method === "POST") {
        return jsonResponse({
          id: "wh_1",
          url: "https://example.com/webhooks/cos",
          events: ["Core.SubAccount.Opened", "InstantPayment.RTP.Settled"],
          deliveryMethod: "push",
          active: true,
          createdAt: "2026-12-17T00:00:00Z",
        });
      }
      return jsonResponse({ data: [], hasMore: false });
    });

    const cos = new CosClient({
      environment: "simulator",
      clientId: "cid",
      clientSecret: "csec",
      webhookSecret: "whsec_test",
      fetch: mockFetch as unknown as typeof fetch,
    });

    const customer = await cos.customers.create({
      type: "business",
      legalName: "Solaris Media LLC",
      email: "ops@solaris.example",
    });
    expect(customer.id).toBe("cust_1");

    const subledger = await cos.subledgers.create({
      masterAccountNumber: "8900000001",
      title: "Solaris Payout Subledger",
      ownerName: "Solaris Media LLC",
      ownerRole: "creator",
      initialFundingCents: 50000,
    });
    expect(subledger.accountNumber).toBe("8900001009");

    const card = await cos.cards.create({
      subledgerId: "sub_9",
      cardholderName: "Maya Lin",
      brand: "VISA",
      type: "virtual",
      spendLimitCents: 500000,
    });
    expect(card.last4).toBe("4242");

    const reg = await cos.webhooks.register({
      url: "https://example.com/webhooks/cos",
      events: ["Core.SubAccount.Opened", "InstantPayment.RTP.Settled"],
    });
    expect(reg.active).toBe(true);

    const sig = cos.webhooks.signPayload('{"ok":true}');
    expect(cos.webhooks.verifySignature({ payload: '{"ok":true}', signatureHeader: sig })).toBe(true);

    // Invalid input throws CosValidationError before hitting network
    await expect(
      cos.payments.create({
        sourceSubledgerId: "sub_9",
        rail: "RTP",
        amountCents: -100,
        destination: { recipientName: "Bad" },
      })
    ).rejects.toBeInstanceOf(CosValidationError);
  });
});

describe("FedNow <-> XRPL/RLUSD Two-Leg Cross-Border Settlements", () => {
  it("creates, lists, and validates FedNow <-> XRPL/RLUSD settlements against the $10M limit", async () => {
    const sampleSettlement = {
      id: "cbs_fn_xrpl_01",
      receiptId: "rcpt_fn_xrpl_01",
      corridor: "US_SG",
      idempotencyKey: "idem_cbs_001",
      sourceSubledgerId: "sub_nova_01",
      masterAccountNumber: "8900000001",
      amountCents: 12500000,
      feeCents: 5,
      currency: "USD",
      remittanceData: "SG supplier invoice #INV-8841",
      leg1FedNow: {
        rail: "FEDNOW",
        messageType: "pacs.008",
        fundingMode: "PACS_008",
        uetr: "8a562c67-ca16-48ba-b074-65581be6f001",
        fednowMessageId: "FN20261219021214891000001",
        senderBankName: "Cross River Bank (COS FBO)",
        senderRoutingNumber: "021214891",
        subledgerId: "sub_nova_01",
        subledgerAccountNumber: "8900001001",
        amountCents: 12500000,
        networkFeeUsd: "0.045",
        status: "settled",
        settledAt: "2026-12-19T12:00:01Z",
      },
      leg2Xrpl: {
        rail: "XRPL_RLUSD",
        network: "XRPL",
        currency: "RLUSD",
        issuer: "rMxCKbEDwqr76QuheSUMdEGf4B9xJ8m5De",
        destinationAddress: "rPT1Sjq2YGrBMTttX4GZHjKu9dyfzbpAYe",
        destinationTag: 8841,
        recipientName: "Straits Precision Pte Ltd",
        amountRlusd: "125000.00",
        xrplTxHash: "A1B2C3D4E5F60718293A4B5C6D7E8F90A1B2C3D4E5F60718293A4B5C6D7E8F90",
        ledgerIndex: 94821405,
        networkFeeDrops: "10",
        escrowEnabled: false,
        status: "settled",
        settledAt: "2026-12-19T12:00:04Z",
      },
      uetr: "8a562c67-ca16-48ba-b074-65581be6f001",
      xrplTxHash: "A1B2C3D4E5F60718293A4B5C6D7E8F90A1B2C3D4E5F60718293A4B5C6D7E8F90",
      ledgerIndex: 94821405,
      receiptHash: "9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08",
      totalSettlementMs: 3840,
      status: "settled",
      createdAt: "2026-12-19T12:00:00Z",
      settledAt: "2026-12-19T12:00:04Z",
    };

    const mockFetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.endsWith("/connect/token")) {
        return jsonResponse({ access_token: "tok_cbs", token_type: "Bearer", expires_in: 3600 });
      }
      if (url.endsWith("/v1/payments/cross-border") && init?.method === "POST") {
        return jsonResponse(sampleSettlement, 201);
      }
      if (url.includes("/v1/payments/cross-border") && init?.method === "GET") {
        return jsonResponse({ data: [sampleSettlement], hasMore: false, total: 1 });
      }
      return jsonResponse({ data: [], hasMore: false });
    });

    const cos = new CosClient({
      environment: "simulator",
      clientId: "cid",
      clientSecret: "csec",
      fetch: mockFetch as unknown as typeof fetch,
    });

    const created = await cos.payments.createCrossBorderSettlement({
      sourceSubledgerId: "sub_nova_01",
      corridor: "US_SG",
      fundingMode: "PACS_008",
      amountCents: 12500000,
      recipientName: "Straits Precision Pte Ltd",
      destinationAddress: "rPT1Sjq2YGrBMTttX4GZHjKu9dyfzbpAYe",
      destinationTag: 8841,
      remittanceData: "SG supplier invoice #INV-8841",
      idempotencyKey: "idem_cbs_001",
    });
    expect(created.receiptId).toBe("rcpt_fn_xrpl_01");
    expect(created.uetr).toBe("8a562c67-ca16-48ba-b074-65581be6f001");
    expect(created.leg2Xrpl.currency).toBe("RLUSD");
    expect(created.leg2Xrpl.networkFeeDrops).toBe("10");

    const listed = await cos.payments.listCrossBorderSettlements({ corridor: "US_SG" });
    expect(listed.data).toHaveLength(1);
    expect(listed.data[0]?.xrplTxHash).toBe(sampleSettlement.xrplTxHash);

    // Exceeds FedNow $10,000,000 network limit -> throws CosValidationError before network call
    await expect(
      cos.payments.createCrossBorderSettlement({
        sourceSubledgerId: "sub_nova_01",
        corridor: "US_SG",
        amountCents: 1_000_000_001,
        recipientName: "Over Limit Corp",
        destinationAddress: "rPT1Sjq2YGrBMTttX4GZHjKu9dyfzbpAYe",
      })
    ).rejects.toBeInstanceOf(CosValidationError);

    // Invalid XRPL address -> throws CosValidationError
    await expect(
      cos.payments.createCrossBorderSettlement({
        sourceSubledgerId: "sub_nova_01",
        corridor: "US_EU",
        amountCents: 50000,
        recipientName: "Bad Wallet",
        destinationAddress: "0x1234567890abcdef",
      })
    ).rejects.toBeInstanceOf(CosValidationError);
  });
});
