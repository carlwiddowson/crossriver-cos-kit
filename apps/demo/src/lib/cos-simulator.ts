import { createHash, randomBytes, randomUUID } from "node:crypto";
import {
  signWebhookPayload,
  type Card,
  type Customer,
  type LedgerEntry,
  type MasterAccount,
  type Payment,
  type PaymentDestination,
  type PaymentRail,
  type Subledger,
  FEDNOW_MAX_AMOUNT_CENTS,
  XRPL_RLUSD_ISSUER,
  type CrossBorderCorridor,
  type CrossBorderSettlement,
  type FedNowFundingMode,
  type WebhookEvent,
} from "crossriver-cos-sdk";

export const SIMULATOR_WEBHOOK_SECRET =
  process.env.COS_WEBHOOK_SECRET ?? "whsec_crb_cos_simulator_2026_secret";

export const RAIL_METADATA: Record<
  PaymentRail,
  {
    label: string;
    networkPlatform: "TCH" | "FedNow" | "Nacha" | "Fedwire" | "OnChain";
    feeCents: number;
    estimatedSettlement: string;
    instant: boolean;
    eventType: string;
    speedTag: string;
  }
> = {
  RTP: {
    label: "RTP (The Clearing House)",
    networkPlatform: "TCH",
    feeCents: 25,
    estimatedSettlement: "Instant (< 5s)",
    instant: true,
    eventType: "InstantPayment.RTP.Settled",
    speedTag: "24/7 • <5s",
  },
  FEDNOW: {
    label: "FedNow Service",
    networkPlatform: "FedNow",
    feeCents: 25,
    estimatedSettlement: "Instant (< 5s)",
    instant: true,
    eventType: "InstantPayment.FedNow.Settled",
    speedTag: "24/7 • <5s",
  },
  STABLECOIN: {
    label: "Stablecoin (RLUSD / USDC)",
    networkPlatform: "OnChain",
    feeCents: 10,
    estimatedSettlement: "Instant (3–5s on-chain)",
    instant: true,
    eventType: "Stablecoin.Transfer.Settled",
    speedTag: "24/7 • 3–5s",
  },
  SAME_DAY_ACH: {
    label: "Same-Day ACH",
    networkPlatform: "Nacha",
    feeCents: 50,
    estimatedSettlement: "Same Business Day (2–4 hrs)",
    instant: false,
    eventType: "ACH.SameDayPayment.Initiated",
    speedTag: "Same-Day",
  },
  ACH: {
    label: "Standard ACH",
    networkPlatform: "Nacha",
    feeCents: 15,
    estimatedSettlement: "1–2 Business Days",
    instant: false,
    eventType: "ACH.Payment.Initiated",
    speedTag: "1–2 Days",
  },
  WIRE: {
    label: "Fedwire",
    networkPlatform: "Fedwire",
    feeCents: 1500,
    estimatedSettlement: "Same Day (< 1 hr)",
    instant: true,
    eventType: "Wire.Payment.Settled",
    speedTag: "Same-Day • Final",
  },
};

interface SimulatorState {
  masterAccount: MasterAccount;
  customers: Customer[];
  subledgers: Subledger[];
  ledgerEntries: LedgerEntry[];
  payments: Payment[];
  cards: Card[];
  webhookEvents: WebhookEvent[];
  crossBorderSettlements: CrossBorderSettlement[];
  idempotencyMap: Map<string, Payment>;
  crossBorderIdempotencyMap: Map<string, CrossBorderSettlement>;
  issuedTokens: Set<string>;
  nextAccountSeq: number;
  nextLedgerIndex: number;
}

function createInitialState(): SimulatorState {
  const now = new Date();
  const iso = (minsAgo: number) => new Date(now.getTime() - minsAgo * 60_000).toISOString();

  const masterAccountNumber = "8900000001";
  const routingNumber = "021214891";

  const customers: Customer[] = [
    {
      id: "cust_nova_01",
      type: "business",
      legalName: "Nova Design Studio LLC",
      email: "treasury@novadesign.example",
      kycStatus: "approved",
      taxIdLast4: "4812",
      createdAt: iso(4320),
    },
    {
      id: "cust_apex_02",
      type: "business",
      legalName: "Apex Freight & Logistics Inc",
      email: "ap@apexlogistics.example",
      kycStatus: "approved",
      taxIdLast4: "9034",
      createdAt: iso(3800),
    },
    {
      id: "cust_kairoi_03",
      type: "individual",
      legalName: "Kairoi Digital Media",
      email: "payouts@kairoimedia.example",
      kycStatus: "approved",
      taxIdLast4: "2176",
      createdAt: iso(2900),
    },
    {
      id: "cust_blueridge_04",
      type: "business",
      legalName: "BlueRidge Specialty Roasters",
      email: "finance@blueridge.example",
      kycStatus: "approved",
      taxIdLast4: "6620",
      createdAt: iso(2100),
    },
  ];

  const subledgers: Subledger[] = [
    {
      id: "sub_nova_01",
      masterAccountNumber,
      accountNumber: "8900001001",
      routingNumber,
      title: "Nova Design — Creator Wallet",
      ownerName: "Nova Design Studio LLC",
      ownerRole: "creator",
      customerId: "cust_nova_01",
      currency: "USD",
      balanceCents: 48_250_000, // $482,500.00
      availableBalanceCents: 48_250_000,
      pendingCents: 0,
      status: "open",
      createdAt: iso(4300),
    },
    {
      id: "sub_apex_02",
      masterAccountNumber,
      accountNumber: "8900001002",
      routingNumber,
      title: "Apex Freight — Carrier Escrow",
      ownerName: "Apex Freight & Logistics Inc",
      ownerRole: "merchant",
      customerId: "cust_apex_02",
      currency: "USD",
      balanceCents: 61_400_000, // $614,000.00
      availableBalanceCents: 61_400_000,
      pendingCents: 0,
      status: "open",
      createdAt: iso(3780),
    },
    {
      id: "sub_kairoi_03",
      masterAccountNumber,
      accountNumber: "8900001003",
      routingNumber,
      title: "Kairoi Media — Ad Revenue Subledger",
      ownerName: "Kairoi Digital Media",
      ownerRole: "creator",
      customerId: "cust_kairoi_03",
      currency: "USD",
      balanceCents: 29_800_000, // $298,000.00
      availableBalanceCents: 29_800_000,
      pendingCents: 0,
      status: "open",
      createdAt: iso(2880),
    },
    {
      id: "sub_blueridge_04",
      masterAccountNumber,
      accountNumber: "8900001004",
      routingNumber,
      title: "BlueRidge — Wholesale Settlement",
      ownerName: "BlueRidge Specialty Roasters",
      ownerRole: "seller",
      customerId: "cust_blueridge_04",
      currency: "USD",
      balanceCents: 35_550_000, // $355,500.00
      availableBalanceCents: 35_550_000,
      pendingCents: 0,
      status: "open",
      createdAt: iso(2080),
    },
  ];

  // Allocated = $1,750,000.00; Unallocated Reserve = $700,000.00; Master FBO = $2,450,000.00
  const allocatedCents = subledgers.reduce((sum, s) => sum + s.balanceCents, 0);
  const unallocatedCents = 70_000_000;

  const masterAccount: MasterAccount = {
    id: "ma_crb_fbo_001",
    masterAccountNumber,
    routingNumber,
    title: "Marketplace Partner Master FBO",
    accountType: "FBO",
    currency: "USD",
    balanceCents: allocatedCents + unallocatedCents,
    allocatedCents,
    unallocatedCents,
    status: "open",
    updatedAt: iso(1),
  };

  const payments: Payment[] = [
    {
      id: "pay_seed_01",
      idempotencyKey: "idem_seed_rtp_001",
      sourceSubledgerId: "sub_nova_01",
      sourceAccountNumber: "8900001001",
      masterAccountNumber,
      rail: "RTP",
      networkPlatform: "TCH",
      amountCents: 1_850_000,
      feeCents: 25,
      currency: "USD",
      status: "settled",
      destination: {
        recipientName: "Nova Design Operating — JPM",
        routingNumber: "021000021",
        accountNumber: "482901847",
      },
      remittanceData: "Creator Q4 milestone instant payout",
      uetr: "97ed4827-7b6f-4491-a06f-b548d5a7512d",
      estimatedSettlement: "Instant (< 5s)",
      settledAt: iso(42),
      createdAt: iso(42),
    },
    {
      id: "pay_seed_02",
      idempotencyKey: "idem_seed_fednow_002",
      sourceSubledgerId: "sub_apex_02",
      sourceAccountNumber: "8900001002",
      masterAccountNumber,
      rail: "FEDNOW",
      networkPlatform: "FedNow",
      amountCents: 3_240_000,
      feeCents: 25,
      currency: "USD",
      status: "settled",
      destination: {
        recipientName: "Midwest Carrier Fleet LLC",
        routingNumber: "071000013",
        accountNumber: "774920118",
      },
      remittanceData: "BOL #88412 instant freight release",
      uetr: "2c91a66d-40fe-4d21-9b81-118f403ca901",
      estimatedSettlement: "Instant (< 5s)",
      settledAt: iso(29),
      createdAt: iso(29),
    },
    {
      id: "pay_seed_03",
      idempotencyKey: "idem_seed_stable_003",
      sourceSubledgerId: "sub_kairoi_03",
      sourceAccountNumber: "8900001003",
      masterAccountNumber,
      rail: "STABLECOIN",
      networkPlatform: "OnChain",
      amountCents: 1_420_000,
      feeCents: 10,
      currency: "USD",
      status: "settled",
      destination: {
        recipientName: "Kairoi Treasury XRPL Wallet",
        walletAddress: "rKairoiTreasury9xP4mN2vQ8L7cB3",
        stablecoinAsset: "RLUSD",
        network: "XRPL",
      },
      remittanceData: "RLUSD cross-border creator settlement",
      estimatedSettlement: "Instant (3–5s on-chain)",
      settledAt: iso(18),
      createdAt: iso(18),
    },
    {
      id: "pay_seed_04",
      idempotencyKey: "idem_seed_sdach_004",
      sourceSubledgerId: "sub_blueridge_04",
      sourceAccountNumber: "8900001004",
      masterAccountNumber,
      rail: "SAME_DAY_ACH",
      networkPlatform: "Nacha",
      amountCents: 965_000,
      feeCents: 50,
      currency: "USD",
      status: "processing",
      destination: {
        recipientName: "Andes Coffee Importers",
        routingNumber: "061000104",
        accountNumber: "339104882",
      },
      remittanceData: "Lot #409 green bean settlement",
      estimatedSettlement: "Same Business Day (2–4 hrs)",
      settledAt: null,
      createdAt: iso(11),
    },
    {
      id: "pay_seed_05",
      idempotencyKey: "idem_seed_ach_005",
      sourceSubledgerId: "sub_nova_01",
      sourceAccountNumber: "8900001001",
      masterAccountNumber,
      rail: "ACH",
      networkPlatform: "Nacha",
      amountCents: 640_000,
      feeCents: 15,
      currency: "USD",
      status: "processing",
      destination: {
        recipientName: "Studio Equipment Leasing Co",
        routingNumber: "121000358",
        accountNumber: "908124451",
      },
      remittanceData: "Monthly studio lease batch ACH",
      estimatedSettlement: "1–2 Business Days",
      settledAt: null,
      createdAt: iso(6),
    },
  ];

  const ledgerEntries: LedgerEntry[] = [
    {
      id: "le_seed_01",
      subledgerId: "sub_nova_01",
      paymentId: "pay_seed_01",
      direction: "debit",
      amountCents: 1_850_000,
      balanceAfterCents: 48_250_000,
      description: "RTP payout to Nova Design Operating — JPM",
      rail: "RTP",
      createdAt: iso(42),
    },
    {
      id: "le_seed_02",
      subledgerId: "sub_apex_02",
      paymentId: "pay_seed_02",
      direction: "debit",
      amountCents: 3_240_000,
      balanceAfterCents: 61_400_000,
      description: "FedNow payout to Midwest Carrier Fleet LLC",
      rail: "FEDNOW",
      createdAt: iso(29),
    },
    {
      id: "le_seed_03",
      subledgerId: "sub_kairoi_03",
      paymentId: "pay_seed_03",
      direction: "debit",
      amountCents: 1_420_000,
      balanceAfterCents: 29_800_000,
      description: "RLUSD stablecoin settlement on XRPL",
      rail: "STABLECOIN",
      createdAt: iso(18),
    },
  ];

  const cards: Card[] = [
    {
      id: "card_seed_01",
      subledgerId: "sub_nova_01",
      customerId: "cust_nova_01",
      cardholderName: "Elena Rostova",
      last4: "4821",
      brand: "VISA",
      type: "virtual",
      status: "active",
      spendLimitCents: 2_500_000,
      spentCents: 412_000,
      createdAt: iso(1440),
    },
  ];

  const state: SimulatorState = {
    masterAccount,
    customers,
    subledgers,
    ledgerEntries,
    payments,
    cards,
    webhookEvents: [],
    crossBorderSettlements: [],
    idempotencyMap: new Map(payments.map((p) => [p.idempotencyKey, p])),
    crossBorderIdempotencyMap: new Map(),
    issuedTokens: new Set(["cos_sim_bootstrap_token"]),
    nextAccountSeq: 1005,
    nextLedgerIndex: 94821610,
  };

  // Seed initial signed webhook events matching the seeded payments
  for (const p of [...payments].reverse()) {
    const meta = RAIL_METADATA[p.rail];
    emitWebhook(state, {
      eventType: meta.eventType,
      resourceType: "payment",
      resourceId: p.id,
      data: {
        paymentId: p.id,
        rail: p.rail,
        networkPlatform: p.networkPlatform,
        amountCents: p.amountCents,
        feeCents: p.feeCents,
        status: p.status,
        sourceAccountNumber: p.sourceAccountNumber,
        recipientName: p.destination.recipientName,
      },
      createdAt: p.createdAt,
    });
  }

  const seededCrossBorder: CrossBorderSettlement[] = [
    buildCrossBorderRecord({
      id: "cbs_sg_8841",
      receiptId: "rcpt_fn_xrpl_sg8841",
      corridor: "US_SG",
      idempotencyKey: "idem_seed_cbs_sg_8841",
      sourceSubledgerId: "sub_nova_01",
      subledgerAccountNumber: "8900001001",
      masterAccountNumber,
      routingNumber,
      fundingMode: "PACS_008",
      amountCents: 12_500_000,
      senderBankName: "Cross River Bank (COS FBO)",
      senderRoutingNumber: routingNumber,
      recipientName: "Straits Precision Pte Ltd (Singapore)",
      destinationAddress: "rPT1Sjq2YGrBMTttX4GZHjKu9dyfzbpAYe",
      destinationTag: 8841,
      issuer: XRPL_RLUSD_ISSUER,
      escrowEnabled: false,
      remittanceData: "SG supplier invoice #INV-8841 • FedNow -> XRPL RLUSD",
      uetr: "8a562c67-ca16-48ba-b074-65581be6f001",
      fednowMessageId: "FN20261219021214891008841",
      xrplTxHash: "9B4E7C12D0F83A61E24C8B901F7D5A34E9B01C2D4F6A8E10B3C5D7E9F1A2B4C6",
      ledgerIndex: 94821405,
      totalSettlementMs: 3680,
      createdAt: iso(42),
    }),
    buildCrossBorderRecord({
      id: "cbs_uk_4401",
      receiptId: "rcpt_fn_xrpl_uk4401",
      corridor: "US_UK",
      idempotencyKey: "idem_seed_cbs_uk_4401",
      sourceSubledgerId: "sub_apex_02",
      subledgerAccountNumber: "8900001002",
      masterAccountNumber,
      routingNumber,
      fundingMode: "PAIN_013_RFP",
      rfpId: "rfp_fn_20261219_4401",
      amountCents: 24_850_000,
      senderBankName: "Cross River Bank (COS FBO)",
      senderRoutingNumber: routingNumber,
      recipientName: "Thames Metals Clearing Ltd (London)",
      destinationAddress: "rHb9CJAWyB4rj91VRWn96DkukG4bwdtyTh",
      destinationTag: 44012,
      issuer: XRPL_RLUSD_ISSUER,
      escrowEnabled: true,
      escrowCondition: "A0258020E3B0C44298FC1C149AFBF4C8996FB92427AE41E4649B934CA495991B7852B855810100",
      escrowSequence: 40192,
      remittanceData: "Wayspan wholesale commodity escrow #WS-4401",
      uetr: "b29a4f88-1122-4c3d-9e8f-1234567890ab",
      fednowMessageId: "FN20261219021214891004401",
      xrplTxHash: "F0E1D2C3B4A5968778695A4B3C2D1E0F44A1B2C3D4E5F60718293A4B5C6D7E8F",
      ledgerIndex: 94821512,
      totalSettlementMs: 4190,
      createdAt: iso(19),
    }),
    buildCrossBorderRecord({
      id: "cbs_eu_1020",
      receiptId: "rcpt_fn_xrpl_eu1020",
      corridor: "US_EU",
      idempotencyKey: "idem_seed_cbs_eu_1020",
      sourceSubledgerId: "sub_blueridge_04",
      subledgerAccountNumber: "8900001004",
      masterAccountNumber,
      routingNumber,
      fundingMode: "PACS_008",
      amountCents: 7_500_000,
      senderBankName: "Cross River Bank (COS FBO)",
      senderRoutingNumber: routingNumber,
      recipientName: "NordVault Treasury GmbH (Frankfurt)",
      destinationAddress: "rN7n7otQDd6FczFgLdSqtcsAUxDkw6fzRH",
      destinationTag: 10209,
      issuer: XRPL_RLUSD_ISSUER,
      escrowEnabled: false,
      remittanceData: "EU MiCA treasury liquidity sweep • RLUSD",
      uetr: "5f14c8e0-77a9-4d21-83b5-9c0d1e2f3a4b",
      fednowMessageId: "FN20261219021214891001020",
      xrplTxHash: "3C8F1A9E5B2D7406C8E1A3F5B7D902468ACE13579BDF2468ACE013579BDF2468",
      ledgerIndex: 94821588,
      totalSettlementMs: 3410,
      createdAt: iso(8),
    }),
  ];

  state.crossBorderSettlements = seededCrossBorder;
  for (const s of seededCrossBorder) {
    state.crossBorderIdempotencyMap.set(s.idempotencyKey, s);
  }
  for (const s of [...seededCrossBorder].reverse()) {
    emitCrossBorderWebhooks(state, s);
  }

  return state;
}

function computeReceiptHash(params: {
  receiptId: string;
  uetr: string;
  xrplTxHash: string;
  ledgerIndex: number;
  amountCents: number;
  sourceSubledgerId: string;
  destinationAddress: string;
}): string {
  return createHash("sha256")
    .update(
      [
        params.receiptId,
        params.uetr,
        params.xrplTxHash,
        String(params.ledgerIndex),
        String(params.amountCents),
        params.sourceSubledgerId,
        params.destinationAddress,
      ].join("|")
    )
    .digest("hex");
}

function buildCrossBorderRecord(params: {
  id: string;
  receiptId: string;
  corridor: CrossBorderCorridor;
  idempotencyKey: string;
  sourceSubledgerId: string;
  subledgerAccountNumber: string;
  masterAccountNumber: string;
  routingNumber: string;
  fundingMode: FedNowFundingMode;
  rfpId?: string;
  amountCents: number;
  senderBankName: string;
  senderRoutingNumber: string;
  recipientName: string;
  destinationAddress: string;
  destinationTag?: number;
  issuer: string;
  escrowEnabled: boolean;
  escrowCondition?: string;
  escrowSequence?: number;
  remittanceData?: string;
  uetr: string;
  fednowMessageId: string;
  xrplTxHash: string;
  ledgerIndex: number;
  totalSettlementMs: number;
  createdAt: string;
}): CrossBorderSettlement {
  const isRfp = params.fundingMode === "PAIN_013_RFP";
  const feeCents = isRfp ? 6 : 5; // $0.045 FedNow (+ $0.01 RFP) rounded to integral cents for FBO accounting
  const networkFeeUsd = isRfp ? "0.055" : "0.045";
  const createdMs = new Date(params.createdAt).getTime();
  const leg1SettledAt = new Date(createdMs + 1150).toISOString();
  const leg2SettledAt = new Date(createdMs + params.totalSettlementMs).toISOString();
  const receiptHash = computeReceiptHash({
    receiptId: params.receiptId,
    uetr: params.uetr,
    xrplTxHash: params.xrplTxHash,
    ledgerIndex: params.ledgerIndex,
    amountCents: params.amountCents,
    sourceSubledgerId: params.sourceSubledgerId,
    destinationAddress: params.destinationAddress,
  });

  return {
    id: params.id,
    receiptId: params.receiptId,
    corridor: params.corridor,
    idempotencyKey: params.idempotencyKey,
    sourceSubledgerId: params.sourceSubledgerId,
    masterAccountNumber: params.masterAccountNumber,
    amountCents: params.amountCents,
    feeCents,
    currency: "USD",
    remittanceData: params.remittanceData,
    leg1FedNow: {
      rail: "FEDNOW",
      messageType: isRfp ? "pain.013" : "pacs.008",
      fundingMode: params.fundingMode,
      uetr: params.uetr,
      fednowMessageId: params.fednowMessageId,
      rfpId: isRfp ? params.rfpId ?? `rfp_${randomUUID().slice(0, 8)}` : undefined,
      senderBankName: params.senderBankName,
      senderRoutingNumber: params.senderRoutingNumber,
      subledgerId: params.sourceSubledgerId,
      subledgerAccountNumber: params.subledgerAccountNumber,
      amountCents: params.amountCents,
      networkFeeUsd,
      status: "settled",
      settledAt: leg1SettledAt,
    },
    leg2Xrpl: {
      rail: "XRPL_RLUSD",
      network: "XRPL",
      currency: "RLUSD",
      issuer: params.issuer,
      destinationAddress: params.destinationAddress,
      destinationTag: params.destinationTag,
      recipientName: params.recipientName,
      amountRlusd: (params.amountCents / 100).toFixed(2),
      xrplTxHash: params.xrplTxHash,
      ledgerIndex: params.ledgerIndex,
      networkFeeDrops: "10",
      escrowEnabled: params.escrowEnabled,
      escrowCondition: params.escrowEnabled
        ? params.escrowCondition ??
          `A0258020${createHash("sha256").update(params.uetr).digest("hex").toUpperCase()}810100`
        : undefined,
      escrowSequence: params.escrowEnabled ? params.escrowSequence ?? 40200 : undefined,
      status: params.escrowEnabled ? "escrowed" : "settled",
      settledAt: leg2SettledAt,
    },
    uetr: params.uetr,
    xrplTxHash: params.xrplTxHash,
    ledgerIndex: params.ledgerIndex,
    receiptHash,
    totalSettlementMs: params.totalSettlementMs,
    status: params.escrowEnabled ? "leg2_escrowed" : "settled",
    createdAt: params.createdAt,
    settledAt: leg2SettledAt,
  };
}

function emitCrossBorderWebhooks(state: SimulatorState, s: CrossBorderSettlement): void {
  emitWebhook(state, {
    eventType: "payment.fednow.settled",
    resourceType: "cross_border_settlement",
    resourceId: s.id,
    data: {
      settlementId: s.id,
      receiptId: s.receiptId,
      corridor: s.corridor,
      leg: "LEG_1_FEDNOW",
      messageType: s.leg1FedNow.messageType,
      uetr: s.uetr,
      fednowMessageId: s.leg1FedNow.fednowMessageId,
      rfpId: s.leg1FedNow.rfpId,
      amountCents: s.amountCents,
      networkFeeUsd: s.leg1FedNow.networkFeeUsd,
      sourceSubledgerId: s.sourceSubledgerId,
    },
    createdAt: s.leg1FedNow.settledAt,
  });

  emitWebhook(state, {
    eventType: s.leg2Xrpl.escrowEnabled
      ? "payment.xrpl.rlusd.escrowed"
      : "payment.xrpl.rlusd.settled",
    resourceType: "cross_border_settlement",
    resourceId: s.id,
    data: {
      settlementId: s.id,
      receiptId: s.receiptId,
      corridor: s.corridor,
      leg: "LEG_2_XRPL_RLUSD",
      currency: "RLUSD",
      issuer: s.leg2Xrpl.issuer,
      destinationAddress: s.leg2Xrpl.destinationAddress,
      destinationTag: s.leg2Xrpl.destinationTag,
      amountRlusd: s.leg2Xrpl.amountRlusd,
      uetr: s.uetr,
      xrplTxHash: s.xrplTxHash,
      ledgerIndex: s.ledgerIndex,
      networkFeeDrops: s.leg2Xrpl.networkFeeDrops,
      escrowEnabled: s.leg2Xrpl.escrowEnabled,
      receiptHash: s.receiptHash,
    },
    createdAt: s.leg2Xrpl.settledAt,
  });
}

function emitWebhook(
  state: SimulatorState,
  params: {
    eventType: string;
    resourceType: string;
    resourceId: string;
    data: Record<string, unknown>;
    createdAt?: string;
  }
): WebhookEvent {
  const createdAt = params.createdAt ?? new Date().toISOString();
  const timestamp = Math.floor(new Date(createdAt).getTime() / 1000);
  const id = `evt_${randomUUID().slice(0, 12)}`;
  const deliveryId = `dlv_${randomUUID().slice(0, 10)}`;

  const payloadObject = {
    id,
    eventType: params.eventType,
    resourceType: params.resourceType,
    resourceId: params.resourceId,
    createdAt,
    data: params.data,
  };
  const rawBody = JSON.stringify(payloadObject);
  const signature = signWebhookPayload(rawBody, SIMULATOR_WEBHOOK_SECRET, timestamp);

  const event: WebhookEvent = {
    id,
    deliveryId,
    eventType: params.eventType,
    resourceType: params.resourceType,
    resourceId: params.resourceId,
    timestamp,
    signature,
    rawBody,
    data: params.data,
    verified: true,
    createdAt,
  };
  state.webhookEvents.unshift(event);
  return event;
}

const globalForCos = globalThis as unknown as { __crbCosSimState?: SimulatorState };

export function getSimulatorState(): SimulatorState {
  if (!globalForCos.__crbCosSimState) {
    globalForCos.__crbCosSimState = createInitialState();
  }
  return globalForCos.__crbCosSimState;
}

export function reconcileMasterAccount(state: SimulatorState): {
  masterAccount: MasterAccount;
  subledgerCount: number;
  reconciled: boolean;
} {
  const allocated = state.subledgers.reduce((sum, s) => sum + s.balanceCents, 0);
  state.masterAccount.allocatedCents = allocated;
  state.masterAccount.balanceCents = allocated + state.masterAccount.unallocatedCents;
  state.masterAccount.updatedAt = new Date().toISOString();
  return {
    masterAccount: state.masterAccount,
    subledgerCount: state.subledgers.length,
    reconciled:
      state.masterAccount.balanceCents ===
      state.masterAccount.allocatedCents + state.masterAccount.unallocatedCents,
  };
}

export function issueSimulatorToken(): {
  access_token: string;
  token_type: "Bearer";
  expires_in: number;
  scope: string;
} {
  const state = getSimulatorState();
  const token = `cos_sim_${randomUUID().replace(/-/g, "")}`;
  state.issuedTokens.add(token);
  return {
    access_token: token,
    token_type: "Bearer",
    expires_in: 3600,
    scope: "cos.accounts cos.payments cos.customers cos.cards cos.webhooks",
  };
}

export function createSimulatorSubledger(input: {
  masterAccountNumber: string;
  title: string;
  ownerName: string;
  ownerRole?: "seller" | "creator" | "merchant" | "treasury";
  customerId?: string;
  initialFundingCents?: number;
  metadata?: Record<string, string>;
}): Subledger {
  const state = getSimulatorState();
  const funding = input.initialFundingCents ?? 0;

  if (funding > state.masterAccount.unallocatedCents) {
    throw new Error("Insufficient unallocated reserve in Master FBO for initial funding");
  }

  const accountNumber = `890000${state.nextAccountSeq++}`;
  const createdAt = new Date().toISOString();
  const subledger: Subledger = {
    id: `sub_${randomUUID().slice(0, 8)}`,
    masterAccountNumber: input.masterAccountNumber || state.masterAccount.masterAccountNumber,
    accountNumber,
    routingNumber: state.masterAccount.routingNumber,
    title: input.title,
    ownerName: input.ownerName,
    ownerRole: input.ownerRole ?? "seller",
    customerId: input.customerId,
    currency: "USD",
    balanceCents: funding,
    availableBalanceCents: funding,
    pendingCents: 0,
    status: "open",
    createdAt,
    metadata: input.metadata,
  };

  if (funding > 0) {
    state.masterAccount.unallocatedCents -= funding;
    state.ledgerEntries.unshift({
      id: `le_${randomUUID().slice(0, 10)}`,
      subledgerId: subledger.id,
      direction: "credit",
      amountCents: funding,
      balanceAfterCents: funding,
      description: "Initial Master FBO subledger allocation",
      createdAt,
    });
  }

  state.subledgers.unshift(subledger);
  reconcileMasterAccount(state);

  emitWebhook(state, {
    eventType: "Core.SubAccount.Opened",
    resourceType: "subledger",
    resourceId: subledger.id,
    data: {
      subledgerId: subledger.id,
      masterAccountNumber: subledger.masterAccountNumber,
      accountNumber: subledger.accountNumber,
      routingNumber: subledger.routingNumber,
      title: subledger.title,
      ownerName: subledger.ownerName,
      initialFundingCents: funding,
    },
    createdAt,
  });

  return subledger;
}

export function fundSimulatorSubledger(
  subledgerId: string,
  amountCents: number,
  description = "Master FBO allocation"
): Subledger {
  const state = getSimulatorState();
  const sub = state.subledgers.find((s) => s.id === subledgerId);
  if (!sub) throw new Error(`Subledger ${subledgerId} not found`);
  if (amountCents > state.masterAccount.unallocatedCents) {
    throw new Error("Insufficient unallocated reserve in Master FBO");
  }

  state.masterAccount.unallocatedCents -= amountCents;
  sub.balanceCents += amountCents;
  sub.availableBalanceCents += amountCents;
  const createdAt = new Date().toISOString();

  state.ledgerEntries.unshift({
    id: `le_${randomUUID().slice(0, 10)}`,
    subledgerId: sub.id,
    direction: "credit",
    amountCents,
    balanceAfterCents: sub.balanceCents,
    description,
    createdAt,
  });
  reconcileMasterAccount(state);

  emitWebhook(state, {
    eventType: "Core.SubAccount.Funded",
    resourceType: "subledger",
    resourceId: sub.id,
    data: {
      subledgerId: sub.id,
      accountNumber: sub.accountNumber,
      amountCents,
      balanceAfterCents: sub.balanceCents,
    },
    createdAt,
  });

  return sub;
}

export function createSimulatorPayment(input: {
  sourceSubledgerId: string;
  rail: PaymentRail;
  amountCents: number;
  destination: PaymentDestination;
  remittanceData?: string;
  idempotencyKey: string;
}): Payment {
  const state = getSimulatorState();

  const existing = state.idempotencyMap.get(input.idempotencyKey);
  if (existing) {
    return existing;
  }

  const sub = state.subledgers.find((s) => s.id === input.sourceSubledgerId);
  if (!sub) {
    throw new Error(`Source subledger ${input.sourceSubledgerId} not found`);
  }

  const meta = RAIL_METADATA[input.rail];
  const totalDebit = input.amountCents + meta.feeCents;
  if (sub.availableBalanceCents < totalDebit) {
    throw new Error(
      `Insufficient available balance in ${sub.title} (need ${totalDebit} cents including ${meta.feeCents}c rail fee)`
    );
  }

  const createdAt = new Date().toISOString();
  sub.balanceCents -= totalDebit;
  sub.availableBalanceCents -= totalDebit;

  const payment: Payment = {
    id: `pay_${randomUUID().slice(0, 10)}`,
    idempotencyKey: input.idempotencyKey,
    sourceSubledgerId: sub.id,
    sourceAccountNumber: sub.accountNumber,
    masterAccountNumber: sub.masterAccountNumber,
    rail: input.rail,
    networkPlatform: meta.networkPlatform,
    amountCents: input.amountCents,
    feeCents: meta.feeCents,
    currency: "USD",
    status: meta.instant ? "settled" : "processing",
    destination: input.destination,
    remittanceData: input.remittanceData,
    uetr: meta.instant ? randomUUID() : undefined,
    estimatedSettlement: meta.estimatedSettlement,
    settledAt: meta.instant ? createdAt : null,
    createdAt,
  };

  state.payments.unshift(payment);
  state.idempotencyMap.set(input.idempotencyKey, payment);

  state.ledgerEntries.unshift({
    id: `le_${randomUUID().slice(0, 10)}`,
    subledgerId: sub.id,
    paymentId: payment.id,
    direction: "debit",
    amountCents: totalDebit,
    balanceAfterCents: sub.balanceCents,
    description: `${input.rail} payout to ${input.destination.recipientName}`,
    rail: input.rail,
    createdAt,
  });

  reconcileMasterAccount(state);

  emitWebhook(state, {
    eventType: meta.eventType,
    resourceType: "payment",
    resourceId: payment.id,
    data: {
      paymentId: payment.id,
      idempotencyKey: payment.idempotencyKey,
      rail: payment.rail,
      networkPlatform: payment.networkPlatform,
      amountCents: payment.amountCents,
      feeCents: payment.feeCents,
      status: payment.status,
      sourceSubledgerId: payment.sourceSubledgerId,
      sourceAccountNumber: payment.sourceAccountNumber,
      recipientName: payment.destination.recipientName,
      uetr: payment.uetr,
    },
    createdAt,
  });

  return payment;
}

export function replaySimulatorWebhook(eventId: string): WebhookEvent {
  const state = getSimulatorState();
  const original = state.webhookEvents.find((e) => e.id === eventId);
  if (!original) {
    throw new Error(`Webhook event ${eventId} not found`);
  }
  const nowSec = Math.floor(Date.now() / 1000);
  const replayed: WebhookEvent = {
    ...original,
    deliveryId: `dlv_replay_${randomUUID().slice(0, 8)}`,
    timestamp: nowSec,
    signature: signWebhookPayload(original.rawBody, SIMULATOR_WEBHOOK_SECRET, nowSec),
    createdAt: new Date().toISOString(),
  };
  state.webhookEvents.unshift(replayed);
  return replayed;
}

export function createSimulatorCrossBorderSettlement(input: {
  sourceSubledgerId: string;
  corridor: CrossBorderCorridor;
  fundingMode?: FedNowFundingMode;
  amountCents: number;
  senderBankName?: string;
  senderRoutingNumber?: string;
  recipientName: string;
  destinationAddress: string;
  destinationTag?: number;
  issuer?: string;
  escrowEnabled?: boolean;
  escrowCondition?: string;
  remittanceData?: string;
  idempotencyKey: string;
}): CrossBorderSettlement {
  const state = getSimulatorState();

  const existing = state.crossBorderIdempotencyMap.get(input.idempotencyKey);
  if (existing) {
    return existing;
  }

  if (!Number.isInteger(input.amountCents) || input.amountCents <= 0) {
    throw new Error("amountCents must be a positive integer");
  }
  if (input.amountCents > FEDNOW_MAX_AMOUNT_CENTS) {
    throw new Error("Amount exceeds FedNow $10,000,000.00 network limit");
  }
  if (!/^r[1-9A-HJ-NP-Za-km-z]{24,34}$/.test(input.destinationAddress)) {
    throw new Error("Destination must be a valid XRPL r-address");
  }

  const sub = state.subledgers.find((s) => s.id === input.sourceSubledgerId);
  if (!sub) {
    throw new Error(`Source subledger ${input.sourceSubledgerId} not found`);
  }

  const fundingMode: FedNowFundingMode = input.fundingMode ?? "PACS_008";
  const feeCents = fundingMode === "PAIN_013_RFP" ? 6 : 5;
  const totalDebit = input.amountCents + feeCents;
  if (sub.availableBalanceCents < totalDebit) {
    throw new Error(
      `Insufficient available balance in ${sub.title} (need ${(totalDebit / 100).toLocaleString("en-US", { style: "currency", currency: "USD" })}, available ${(sub.availableBalanceCents / 100).toLocaleString("en-US", { style: "currency", currency: "USD" })})`
    );
  }

  const createdAt = new Date().toISOString();
  sub.balanceCents -= totalDebit;
  sub.availableBalanceCents -= totalDebit;

  const id = `cbs_${randomUUID().slice(0, 10)}`;
  const receiptId = `rcpt_fn_xrpl_${randomUUID().slice(0, 8)}`;
  const uetr = randomUUID();
  const dateStamp = createdAt.slice(0, 10).replace(/-/g, "");
  const fednowMessageId = `FN${dateStamp}${sub.routingNumber}${Math.floor(100000 + Math.random() * 899999)}`;
  const xrplTxHash = randomBytes(32).toString("hex").toUpperCase();
  const ledgerIndex = state.nextLedgerIndex++;
  const totalSettlementMs = 3250 + Math.floor(Math.random() * 1450);

  const settlement = buildCrossBorderRecord({
    id,
    receiptId,
    corridor: input.corridor,
    idempotencyKey: input.idempotencyKey,
    sourceSubledgerId: sub.id,
    subledgerAccountNumber: sub.accountNumber,
    masterAccountNumber: sub.masterAccountNumber,
    routingNumber: sub.routingNumber,
    fundingMode,
    amountCents: input.amountCents,
    senderBankName: input.senderBankName ?? "Cross River Bank (COS FBO)",
    senderRoutingNumber: input.senderRoutingNumber ?? sub.routingNumber,
    recipientName: input.recipientName,
    destinationAddress: input.destinationAddress,
    destinationTag: input.destinationTag,
    issuer: input.issuer ?? XRPL_RLUSD_ISSUER,
    escrowEnabled: Boolean(input.escrowEnabled),
    escrowCondition: input.escrowCondition,
    escrowSequence: input.escrowEnabled ? 40200 + state.crossBorderSettlements.length : undefined,
    remittanceData: input.remittanceData,
    uetr,
    fednowMessageId,
    xrplTxHash,
    ledgerIndex,
    totalSettlementMs,
    createdAt,
  });

  state.crossBorderSettlements.unshift(settlement);
  state.crossBorderIdempotencyMap.set(input.idempotencyKey, settlement);

  state.ledgerEntries.unshift({
    id: `le_${randomUUID().slice(0, 10)}`,
    subledgerId: sub.id,
    paymentId: settlement.id,
    direction: "debit",
    amountCents: totalDebit,
    balanceAfterCents: sub.balanceCents,
    description: `FedNow <-> XRPL RLUSD (${input.corridor.replace("_", "->")}) to ${input.recipientName}`,
    rail: "FEDNOW",
    createdAt,
  });

  reconcileMasterAccount(state);
  emitCrossBorderWebhooks(state, settlement);

  return settlement;
}
