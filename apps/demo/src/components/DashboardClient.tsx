"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  Check,
  CheckCircle2,
  Copy,
  Pause,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Send,
  ShieldAlert,
  ShieldCheck,
  Zap,
} from "lucide-react";
import type {
  CrossBorderSettlement,
  MasterAccountOverview,
  Payment,
  PaymentRail,
  Subledger,
  WebhookEvent,
} from "crossriver-cos-sdk";
import { CreateSubledgerModal } from "./CreateSubledgerModal";
import { FedNowXrplTab } from "./FedNowXrplTab";
import { SdkCodeExplorer } from "./SdkCodeExplorer";

type TabKey = "overview" | "subledgers" | "payouts" | "fednow-xrpl" | "webhooks" | "sdk";

interface DashboardData {
  environment: string;
  masterOverview: MasterAccountOverview;
  subledgers: Subledger[];
  payments: Payment[];
  crossBorderSettlements: CrossBorderSettlement[];
  webhookEvents: WebhookEvent[];
}

const RAIL_INFO: Record<
  PaymentRail,
  {
    label: string;
    short: string;
    speed: string;
    fee: string;
    network: string;
    instant: boolean;
  }
> = {
  RTP: {
    label: "RTP (The Clearing House)",
    short: "RTP",
    speed: "< 5 sec · 24/7",
    fee: "$0.25",
    network: "TCH",
    instant: true,
  },
  FEDNOW: {
    label: "FedNow Service",
    short: "FedNow",
    speed: "< 5 sec · 24/7",
    fee: "$0.25",
    network: "FedNow",
    instant: true,
  },
  STABLECOIN: {
    label: "Stablecoin (RLUSD / USDC)",
    short: "Stablecoin",
    speed: "3–5 sec · On-Chain",
    fee: "$0.10",
    network: "XRPL / Base",
    instant: true,
  },
  SAME_DAY_ACH: {
    label: "Same-Day ACH",
    short: "Same-Day ACH",
    speed: "2–4 hrs",
    fee: "$0.50",
    network: "Nacha",
    instant: false,
  },
  ACH: {
    label: "Standard ACH",
    short: "ACH",
    speed: "1–2 bus. days",
    fee: "$0.15",
    network: "Nacha",
    instant: false,
  },
  WIRE: {
    label: "Fedwire",
    short: "Wire",
    speed: "Same-Day Final",
    fee: "$15.00",
    network: "Fedwire",
    instant: true,
  },
};

const ALL_RAILS: PaymentRail[] = ["RTP", "FEDNOW", "STABLECOIN", "SAME_DAY_ACH", "ACH", "WIRE"];

function fmtUsd(cents: number): string {
  return (cents / 100).toLocaleString("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 2,
  });
}

function fmtTime(iso: string): string {
  try {
    return new Date(iso).toLocaleTimeString("en-US", {
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: false,
    });
  } catch {
    return iso;
  }
}

function fmtDateTime(iso: string): string {
  try {
    return new Date(iso).toLocaleString("en-US", {
      month: "short",
      day: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: false,
    });
  } catch {
    return iso;
  }
}

function generateIdempotencyKey(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `cos_${crypto.randomUUID()}`;
  }
  return `cos_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

export function DashboardClient({ initialData }: { initialData: DashboardData }) {
  const [data, setData] = useState<DashboardData>(initialData);
  const [activeTab, setActiveTab] = useState<TabKey>("overview");
  const [refreshing, setRefreshing] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [toast, setToast] = useState<{ kind: "success" | "error"; text: string } | null>(null);

  // Overview Settlement Replay state
  const [replayPaymentId, setReplayPaymentId] = useState<string>(initialData.payments[0]?.id ?? "");
  const [replayStep, setReplayStep] = useState<number>(3);
  const [replayPlaying, setReplayPlaying] = useState<boolean>(false);

  // Subledger Explorer state
  const [subledgerQuery, setSubledgerQuery] = useState("");
  const [subledgerRoleFilter, setSubledgerRoleFilter] = useState<
    "all" | "seller" | "creator" | "merchant" | "treasury"
  >("all");
  const [selectedSubledgerId, setSelectedSubledgerId] = useState<string>(
    initialData.subledgers[0]?.id ?? ""
  );

  // Payout composer state
  const [sourceSubledgerId, setSourceSubledgerId] = useState(initialData.subledgers[0]?.id ?? "");
  const [rail, setRail] = useState<PaymentRail>("RTP");
  const [amountDollars, setAmountDollars] = useState("4250.00");
  const [recipientName, setRecipientName] = useState("Apex Studio Partners LLC");
  const [routingNumber, setRoutingNumber] = useState("021000021");
  const [accountNumber, setAccountNumber] = useState("482901847");
  const [walletAddress, setWalletAddress] = useState("rCrossRiverPartner9xP4mN2vQ8L7cB3");
  const [stablecoinAsset, setStablecoinAsset] = useState<"RLUSD" | "USDC" | "PYUSD">("RLUSD");
  const [remittanceData, setRemittanceData] = useState("Marketplace instant creator payout");
  const [idempotencyKey, setIdempotencyKey] = useState(() => generateIdempotencyKey());
  const [sendingPayout, setSendingPayout] = useState(false);
  const [selectedPaymentId, setSelectedPaymentId] = useState<string>(
    initialData.payments[0]?.id ?? ""
  );

  // Webhook inspector state
  const [selectedEventId, setSelectedEventId] = useState<string>(
    initialData.webhookEvents[0]?.deliveryId ?? ""
  );
  const [verifyResult, setVerifyResult] = useState<{
    checkedId: string;
    tampered: boolean;
    verified: boolean;
    error?: string;
  } | null>(null);
  const [replayingId, setReplayingId] = useState<string | null>(null);
  const [copiedWebhook, setCopiedWebhook] = useState(false);

  const showToast = useCallback((kind: "success" | "error", text: string) => {
    setToast({ kind, text });
    setTimeout(() => setToast(null), 4000);
  }, []);

  const refreshData = useCallback(async () => {
    setRefreshing(true);
    try {
      const res = await fetch("/api/demo/dashboard", { cache: "no-store" });
      if (!res.ok) throw new Error("Refresh failed");
      const next: DashboardData = await res.json();
      setData(next);
      if (!next.subledgers.some((s) => s.id === sourceSubledgerId) && next.subledgers[0]) {
        setSourceSubledgerId(next.subledgers[0].id);
      }
      if (!next.subledgers.some((s) => s.id === selectedSubledgerId) && next.subledgers[0]) {
        setSelectedSubledgerId(next.subledgers[0].id);
      }
      if (next.payments[0] && !next.payments.some((p) => p.id === replayPaymentId)) {
        setReplayPaymentId(next.payments[0].id);
      }
      if (next.payments[0] && !next.payments.some((p) => p.id === selectedPaymentId)) {
        setSelectedPaymentId(next.payments[0].id);
      }
      if (next.webhookEvents[0] && !selectedEventId) {
        setSelectedEventId(next.webhookEvents[0].deliveryId);
      }
    } finally {
      setRefreshing(false);
    }
  }, [replayPaymentId, selectedEventId, selectedPaymentId, selectedSubledgerId, sourceSubledgerId]);

  useEffect(() => {
    if (!selectedEventId && data.webhookEvents[0]) {
      setSelectedEventId(data.webhookEvents[0].deliveryId);
    }
  }, [data.webhookEvents, selectedEventId]);

  // Replay timer
  useEffect(() => {
    if (!replayPlaying) return;
    const timer = setInterval(() => {
      setReplayStep((prev) => {
        if (prev >= 3) {
          setReplayPlaying(false);
          return 3;
        }
        return prev + 1;
      });
    }, 1100);
    return () => clearInterval(timer);
  }, [replayPlaying]);

  const railVolume = useMemo(() => {
    const totals: Record<PaymentRail, { count: number; cents: number }> = {
      RTP: { count: 0, cents: 0 },
      FEDNOW: { count: 0, cents: 0 },
      STABLECOIN: { count: 0, cents: 0 },
      SAME_DAY_ACH: { count: 0, cents: 0 },
      ACH: { count: 0, cents: 0 },
      WIRE: { count: 0, cents: 0 },
    };
    for (const p of data.payments) {
      totals[p.rail].count += 1;
      totals[p.rail].cents += p.amountCents;
    }
    const maxCents = Math.max(1, ...Object.values(totals).map((t) => t.cents));
    return { totals, maxCents };
  }, [data.payments]);

  const filteredSubledgers = useMemo(() => {
    const q = subledgerQuery.trim().toLowerCase();
    return data.subledgers.filter((s) => {
      if (subledgerRoleFilter !== "all" && s.ownerRole !== subledgerRoleFilter) return false;
      if (!q) return true;
      return (
        s.title.toLowerCase().includes(q) ||
        s.ownerName.toLowerCase().includes(q) ||
        s.accountNumber.toLowerCase().includes(q) ||
        s.id.toLowerCase().includes(q)
      );
    });
  }, [data.subledgers, subledgerQuery, subledgerRoleFilter]);

  const selectedSubledger = useMemo(
    () =>
      filteredSubledgers.find((s) => s.id === selectedSubledgerId) ??
      filteredSubledgers[0] ??
      data.subledgers[0] ??
      null,
    [data.subledgers, filteredSubledgers, selectedSubledgerId]
  );

  const selectedSubledgerPayments = useMemo(() => {
    if (!selectedSubledger) return [];
    return data.payments.filter((p) => p.sourceSubledgerId === selectedSubledger.id);
  }, [data.payments, selectedSubledger]);

  const replayPayment = useMemo(
    () => data.payments.find((p) => p.id === replayPaymentId) ?? data.payments[0] ?? null,
    [data.payments, replayPaymentId]
  );

  const selectedPayment = useMemo(
    () => data.payments.find((p) => p.id === selectedPaymentId) ?? data.payments[0] ?? null,
    [data.payments, selectedPaymentId]
  );

  const selectedEvent = useMemo(
    () => data.webhookEvents.find((e) => e.deliveryId === selectedEventId) ?? data.webhookEvents[0] ?? null,
    [data.webhookEvents, selectedEventId]
  );

  const subledgerMap = useMemo(() => {
    const map = new Map<string, Subledger>();
    for (const s of data.subledgers) map.set(s.id, s);
    return map;
  }, [data.subledgers]);

  async function handleExecutePayout(e: React.FormEvent) {
    e.preventDefault();
    setSendingPayout(true);
    try {
      const amountCents = Math.round(Number(amountDollars) * 100);
      const destination =
        rail === "STABLECOIN"
          ? {
              recipientName: recipientName.trim(),
              walletAddress: walletAddress.trim(),
              stablecoinAsset,
              network: stablecoinAsset === "RLUSD" ? "XRPL" : "BASE",
            }
          : {
              recipientName: recipientName.trim(),
              routingNumber: routingNumber.trim(),
              accountNumber: accountNumber.trim(),
            };

      const res = await fetch("/api/demo/payments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sourceSubledgerId,
          rail,
          amountCents,
          destination,
          remittanceData: remittanceData.trim(),
          idempotencyKey,
        }),
      });
      const payload = await res.json();
      if (!res.ok) {
        throw new Error(payload.message ?? "Payout failed");
      }

      await refreshData();
      if (payload.id) {
        setSelectedPaymentId(payload.id);
        setReplayPaymentId(payload.id);
      }
      setIdempotencyKey(generateIdempotencyKey());
      showToast(
        "success",
        `${RAIL_INFO[rail].short} payout of ${fmtUsd(amountCents)} (${payload.status}) executed via COS SDK`
      );
    } catch (err) {
      showToast("error", err instanceof Error ? err.message : "Payout failed");
    } finally {
      setSendingPayout(false);
    }
  }

  async function handleQuickFund(subledgerId: string, title: string) {
    try {
      const res = await fetch("/api/demo/subledgers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "fund",
          subledgerId,
          amountCents: 1_000_000,
          description: "Master FBO instant allocation",
        }),
      });
      const payload = await res.json();
      if (!res.ok) throw new Error(payload.message ?? "Funding failed");
      await refreshData();
      showToast("success", `Allocated $10,000.00 from Master FBO to ${title}`);
    } catch (err) {
      showToast("error", err instanceof Error ? err.message : "Funding failed");
    }
  }

  async function handleVerifyWebhook(event: WebhookEvent, tamper: boolean) {
    const res = await fetch("/api/demo/webhooks", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "verify",
        payload: tamper ? event.rawBody + " " : event.rawBody,
        signatureHeader: event.signature,
      }),
    });
    const out = await res.json();
    setVerifyResult({
      checkedId: event.deliveryId,
      tampered: tamper,
      verified: Boolean(out.verified),
      error: out.error,
    });
  }

  async function handleReplayWebhook(eventId: string) {
    setReplayingId(eventId);
    try {
      const res = await fetch("/api/demo/webhooks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "replay", eventId }),
      });
      const replayed = await res.json();
      if (!res.ok) throw new Error(replayed.message ?? "Replay failed");
      await refreshData();
      setSelectedEventId(replayed.deliveryId);
      showToast("success", `Replayed ${replayed.eventType} with fresh HMAC-SHA256 timestamp`);
    } catch (err) {
      showToast("error", err instanceof Error ? err.message : "Replay failed");
    } finally {
      setReplayingId(null);
    }
  }

  async function handleCopyWebhookPayload(rawBody: string) {
    try {
      await navigator.clipboard.writeText(rawBody);
      setCopiedWebhook(true);
      setTimeout(() => setCopiedWebhook(false), 1600);
    } catch {
      // Ignore clipboard failures
    }
  }

  const { masterAccount, reconciled } = data.masterOverview;
  const allocationPct = Math.round(
    (masterAccount.allocatedCents / Math.max(1, masterAccount.balanceCents)) * 100
  );

  const navItems: { key: TabKey; label: string; count?: string }[] = [
    { key: "overview", label: "Overview" },
    { key: "subledgers", label: "Subledgers", count: String(data.subledgers.length) },
    { key: "payouts", label: "Payouts", count: String(data.payments.length) },
    { key: "fednow-xrpl", label: "FedNow ↔ XRPL", count: String(data.crossBorderSettlements.length) },
    { key: "webhooks", label: "Webhooks", count: String(data.webhookEvents.length) },
    { key: "sdk", label: "SDK Explorer" },
  ];

  // Replay stage details for the active replayPayment
  const replayStages = useMemo(() => {
    const p = replayPayment;
    const srcSub = p ? subledgerMap.get(p.sourceSubledgerId) : undefined;
    const railMeta = p ? RAIL_INFO[p.rail] : RAIL_INFO.RTP;
    return [
      {
        code: "01",
        station: "MASTER FBO",
        sub: masterAccount.masterAccountNumber,
        event: "FBO liquidity verified",
        location: `Cross River Master FBO (${masterAccount.routingNumber})`,
        timestamp: p ? fmtDateTime(p.createdAt) : "—",
        receipt: p ? p.idempotencyKey : "—",
      },
      {
        code: "02",
        station: "SUBLEDGER DEBIT",
        sub: srcSub?.accountNumber ?? p?.sourceAccountNumber ?? "—",
        event: "Virtual subledger debited",
        location: srcSub ? `${srcSub.title} (${srcSub.ownerName})` : "Source Subledger",
        timestamp: p ? fmtDateTime(p.createdAt) : "—",
        receipt: p ? `-${fmtUsd(p.amountCents)} · FEE ${fmtUsd(p.feeCents)}` : "—",
      },
      {
        code: "03",
        station: railMeta.short.toUpperCase(),
        sub: railMeta.network,
        event: `Dispatched via ${railMeta.label}`,
        location: `${railMeta.network} clearing rail (${railMeta.speed})`,
        timestamp: p ? fmtDateTime(p.createdAt) : "—",
        receipt: p?.uetr ?? p?.id ?? "—",
      },
      {
        code: "04",
        station: "SETTLEMENT",
        sub: p ? p.status.toUpperCase() : "SETTLED",
        event: p?.status === "settled" ? "Final settlement confirmed" : `Status: ${p?.status ?? "pending"}`,
        location: p?.destination.recipientName ?? "Beneficiary Account",
        timestamp: p?.settledAt ? fmtDateTime(p.settledAt) : p?.estimatedSettlement ?? "—",
        receipt: p?.uetr ?? p?.id ?? "—",
      },
    ];
  }, [masterAccount.masterAccountNumber, masterAccount.routingNumber, replayPayment, subledgerMap]);

  const activeReplayStage = replayStages[replayStep] ?? replayStages[3];

  const envLabel =
    data.environment === "simulator"
      ? "COS SANDBOX SIMULATOR"
      : `COS ${data.environment.toUpperCase()}`;

  return (
    <div className="min-h-screen bg-[#060C10] text-[#F1F6F7] flex flex-col">
      {/* Sticky Waybill-inspired Obsidian Header (NO logo icon next to brand name) */}
      <header className="sticky top-0 z-40 border-b border-[#1C2C39] bg-[#050C10]/95 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-[1380px] items-center justify-between gap-4 px-5 sm:px-8">
          {/* Brand wordmark — intentionally text-only, no icon */}
          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => setActiveTab("overview")}
              className="text-left focus:outline-none group"
            >
              <span className="text-[15px] font-semibold tracking-[-0.02em] uppercase text-white group-hover:text-[#93C5FD] transition-colors">
                Cross River COS Kit
              </span>
            </button>
          </div>

          {/* Primary Navigation */}
          <nav className="hidden md:flex items-center gap-1" aria-label="Primary">
            {navItems.map((item) => {
              const active = activeTab === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => setActiveTab(item.key)}
                  className={`relative inline-flex items-center gap-2 px-3.5 py-2 text-[14px] font-medium transition-colors ${
                    active ? "text-white" : "text-[#99AEBE] hover:text-white"
                  }`}
                >
                  <span>{item.label}</span>
                  {item.count && (
                    <span
                      className={`font-mono text-[10px] px-1.5 py-0.5 rounded-[2px] tabular-nums ${
                        active
                          ? "bg-[#2563EB]/25 text-[#93C5FD] border border-[#2563EB]/50"
                          : "bg-[#101E28] text-[#7D95A7] border border-[#1C2C39]"
                      }`}
                    >
                      {item.count}
                    </span>
                  )}
                  {active && (
                    <span className="absolute inset-x-3 -bottom-[13px] h-[2px] bg-[#2563EB]" />
                  )}
                </button>
              );
            })}
          </nav>

          {/* Right Controls: Environment Indicator + Sync CTA */}
          <div className="flex items-center gap-3 shrink-0">
            <div className="hidden sm:inline-flex items-center gap-2 rounded-[4px] border border-[#1C2C39] bg-[#0B151D] px-3 py-1.5">
              <span className="h-1.5 w-1.5 rounded-full bg-[#6B9BFF] shadow-[0_0_8px_#6B9BFF]" />
              <span className="font-mono text-[10px] uppercase tracking-[0.1em] text-[#CBD7DF]">
                {envLabel}
              </span>
            </div>

            <button
              type="button"
              onClick={() => refreshData()}
              disabled={refreshing}
              className="inline-flex items-center gap-2 rounded-[4px] bg-[#2563EB] px-4 py-2 text-[13px] font-medium text-white hover:bg-[#1D4ED8] active:bg-[#1E40AF] disabled:opacity-60 transition-colors"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? "animate-spin" : ""}`} />
              <span>Sync</span>
            </button>
          </div>
        </div>

        {/* Mobile Tab Strip */}
        <div className="flex md:hidden items-center gap-1 overflow-x-auto border-t border-[#1C2C39] px-4 py-2">
          {navItems.map((item) => {
            const active = activeTab === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => setActiveTab(item.key)}
                className={`shrink-0 rounded-[4px] px-3 py-1.5 text-xs font-medium transition-colors ${
                  active
                    ? "bg-[#2563EB] text-white"
                    : "bg-[#0B151D] text-[#99AEBE] hover:text-white"
                }`}
              >
                {item.label}
                {item.count ? ` (${item.count})` : ""}
              </button>
            );
          })}
        </div>
      </header>

      {/* Toast Notification */}
      {toast && (
        <div className="fixed bottom-6 right-6 z-50 max-w-md rounded-[4px] border border-[#2E4050] bg-[#0B151D]/95 backdrop-blur-md px-4 py-3 shadow-2xl">
          <div className="flex items-center gap-3">
            <span
              className={`h-2 w-2 rounded-full shrink-0 ${
                toast.kind === "success" ? "bg-[#6B9BFF]" : "bg-[#cf3b3b]"
              }`}
            />
            <span className="font-mono text-xs text-[#F1F6F7]">{toast.text}</span>
          </div>
        </div>
      )}

      {/* Main Content */}
      <main className="flex-1">
        {/* ==================== TAB 1: OVERVIEW & MASTER FBO ==================== */}
        {activeTab === "overview" && (
          <div>
            {/* Dark Dot-Matrix Telemetry Hero & KPI Strip */}
            <section className="wb-dot-grid border-b border-[#1C2C39]">
              <div className="mx-auto max-w-[1380px] px-5 sm:px-8 pt-10 pb-10">
                <div className="flex flex-col lg:flex-row lg:items-end lg:justify-between gap-6">
                  <div>
                    <div className="flex items-center gap-3 font-mono text-[11px] uppercase tracking-[0.14em] text-[#8FB7FF]">
                      <span className="h-[1px] w-6 bg-[#2563EB]" />
                      <span>MASTER FBO TELEMETRY · {masterAccount.masterAccountNumber}</span>
                    </div>
                    <h1 className="mt-4 text-4xl sm:text-5xl lg:text-[54px] font-medium uppercase leading-[1.03] tracking-[-0.035em]">
                      <span className="block text-white">REAL-TIME FBO LEDGER.</span>
                      <span className="block text-[#B5C8D5]">VERIFY EVERY SETTLEMENT.</span>
                    </h1>
                    <p className="mt-4 max-w-2xl text-[15px] text-[#99AEBE] leading-relaxed">
                      Monitor Master FBO liquidity, virtual subledger allocations, and instant
                      multi-rail payout finality across RTP, FedNow, Stablecoin, ACH, and Fedwire.
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => setModalOpen(true)}
                      className="inline-flex items-center gap-2 rounded-[4px] border border-[#2E4050] bg-[#101E28] px-4 py-2.5 text-xs font-medium text-[#F1F6F7] hover:border-[#8FB7FF]/60 hover:text-white transition-colors"
                    >
                      <Plus className="h-3.5 w-3.5 text-[#8FB7FF]" />
                      <span>New Subledger</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveTab("payouts")}
                      className="inline-flex items-center gap-2 rounded-[4px] bg-[#2563EB] px-4 py-2.5 text-xs font-medium text-white hover:bg-[#1D4ED8] transition-colors"
                    >
                      <span>Initiate Payout</span>
                      <ArrowRight className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                {/* 4-Column Crisp Telemetry KPI Bar */}
                <div className="mt-8 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 border border-[#1C2C39] bg-[#08121A]/90 rounded-[4px] overflow-hidden divide-y sm:divide-y-0 sm:divide-x divide-[#1C2C39]">
                  <div className="p-5">
                    <div className="flex items-center justify-between font-mono text-[10px] uppercase tracking-[0.12em] text-[#7D95A7]">
                      <span>MASTER FBO BALANCE</span>
                      <span className="text-[#8FB7FF]">USD</span>
                    </div>
                    <div className="mt-2.5 text-2xl sm:text-[28px] font-semibold tracking-[-0.025em] text-white tabular-nums">
                      {fmtUsd(masterAccount.balanceCents)}
                    </div>
                    <div className="mt-2 font-mono text-[11px] text-[#7D95A7]">
                      ABA {masterAccount.routingNumber} · {masterAccount.accountType}
                    </div>
                  </div>

                  <div className="p-5">
                    <div className="flex items-center justify-between font-mono text-[10px] uppercase tracking-[0.12em] text-[#7D95A7]">
                      <span>ALLOCATED TO SUBLEDGERS</span>
                      <span className="text-[#8FB7FF] tabular-nums">{allocationPct}%</span>
                    </div>
                    <div className="mt-2.5 text-2xl sm:text-[28px] font-semibold tracking-[-0.025em] text-white tabular-nums">
                      {fmtUsd(masterAccount.allocatedCents)}
                    </div>
                    <div className="mt-3 h-1 w-full bg-[#101E28] overflow-hidden">
                      <div
                        className="h-full bg-[#2563EB] transition-all duration-500"
                        style={{ width: `${Math.min(100, allocationPct)}%` }}
                      />
                    </div>
                  </div>

                  <div className="p-5">
                    <div className="flex items-center justify-between font-mono text-[10px] uppercase tracking-[0.12em] text-[#7D95A7]">
                      <span>UNALLOCATED RESERVE</span>
                      <span className="text-[#99AEBE]">{data.subledgers.length} ACCOUNTS</span>
                    </div>
                    <div className="mt-2.5 text-2xl sm:text-[28px] font-semibold tracking-[-0.025em] text-[#93C5FD] tabular-nums">
                      {fmtUsd(masterAccount.unallocatedCents)}
                    </div>
                    <div className="mt-2 font-mono text-[11px] text-[#7D95A7]">
                      Available for instant subledger funding
                    </div>
                  </div>

                  <div className="p-5">
                    <div className="flex items-center justify-between font-mono text-[10px] uppercase tracking-[0.12em] text-[#7D95A7]">
                      <span>RECONCILIATION</span>
                      <span className="inline-flex items-center gap-1.5 text-[#8FB7FF]">
                        <span className="h-1.5 w-1.5 rounded-full bg-[#6B9BFF]" />
                        {reconciled ? "VERIFIED" : "DRIFT"}
                      </span>
                    </div>
                    <div className="mt-2.5 text-2xl sm:text-[28px] font-semibold tracking-[-0.025em] text-white tabular-nums">
                      {reconciled ? "100.00%" : "CHECK"}
                    </div>
                    <div className="mt-2 font-mono text-[11px] text-[#7D95A7]">
                      {data.payments.length} payouts · {data.webhookEvents.length} signed events
                    </div>
                  </div>
                </div>
              </div>
            </section>

            {/* Waybill-Inspired Interactive Settlement Replay Section */}
            <section className="wb-dot-grid border-b border-[#1C2C39]">
              <div className="mx-auto max-w-[1380px] px-5 sm:px-8 py-10">
                <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-8">
                  <div>
                    <div className="font-mono text-[11px] uppercase tracking-[0.14em] text-[#8FB7FF]">
                      [ 01 / SETTLEMENT REPLAY ]
                    </div>
                    <h2 className="mt-2 text-2xl sm:text-3xl font-semibold tracking-[-0.03em] text-white uppercase">
                      LIVE PAYOUT TELEMETRY
                    </h2>
                  </div>

                  {/* Quick Payment Switcher */}
                  <div className="flex items-center gap-2 overflow-x-auto pb-1">
                    {data.payments.slice(0, 4).map((p) => {
                      const active = replayPayment?.id === p.id;
                      return (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => {
                            setReplayPaymentId(p.id);
                            setReplayStep(3);
                            setReplayPlaying(false);
                          }}
                          className={`shrink-0 rounded-[4px] border px-3 py-1.5 font-mono text-[11px] transition-colors ${
                            active
                              ? "border-[#2563EB] bg-[#2563EB]/20 text-white"
                              : "border-[#1C2C39] bg-[#0B151D] text-[#99AEBE] hover:border-[#2E4050] hover:text-white"
                          }`}
                        >
                          {RAIL_INFO[p.rail].short} · {fmtUsd(p.amountCents)}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Main Replay Grid: Interactive Dotted Path on Left + Glass Inspector Card on Right */}
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
                  {/* Left: Node-to-Node Dotted Telemetry Path */}
                  <div className="lg:col-span-8 flex flex-col justify-between rounded-[4px] border border-[#1C2C39] bg-[#071017]/90 p-6 sm:p-8">
                    <div className="flex items-center justify-between font-mono text-[11px] text-[#7D95A7]">
                      <span>
                        TRACE: <span className="text-[#CBD7DF]">{replayPayment?.id ?? "—"}</span>
                      </span>
                      <span className="text-[#8FB7FF]">
                        {replayPayment ? RAIL_INFO[replayPayment.rail].label : "—"}
                      </span>
                    </div>

                    {/* 4-Station Dotted Track */}
                    <div className="my-10 relative">
                      {/* Dotted baseline connecting all 4 nodes */}
                      <div className="hidden sm:block absolute left-8 right-8 top-5 h-[2px] border-t-2 border-dotted border-[#243848]" />
                      <div
                        className="hidden sm:block absolute left-8 top-5 h-[2px] border-t-2 border-dotted border-[#2563EB] transition-all duration-500"
                        style={{ width: `calc(${(replayStep / 3) * 100}% - ${replayStep === 3 ? "4rem" : "2rem"})` }}
                      />

                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 relative z-10">
                        {replayStages.map((stage, idx) => {
                          const reached = idx <= replayStep;
                          const current = idx === replayStep;
                          return (
                            <button
                              key={stage.code}
                              type="button"
                              onClick={() => {
                                setReplayStep(idx);
                                setReplayPlaying(false);
                              }}
                              className="group text-left focus:outline-none"
                            >
                              <div className="flex items-center gap-2">
                                <div
                                  className={`h-10 w-10 rounded-[3px] border flex items-center justify-center font-mono text-xs font-medium transition-all ${
                                    current
                                      ? "border-[#2563EB] bg-[#2563EB] text-white wb-node-glow"
                                      : reached
                                        ? "border-[#2563EB]/70 bg-[#102338] text-[#93C5FD]"
                                        : "border-[#2E4050] bg-[#0B151D] text-[#7D95A7] group-hover:border-[#495E6F]"
                                  }`}
                                >
                                  {stage.code}
                                </div>
                              </div>
                              <div
                                className={`mt-3 inline-block rounded-[2px] border px-2 py-0.5 font-mono text-[10px] uppercase tracking-[0.1em] transition-colors ${
                                  current
                                    ? "border-[#2563EB] bg-[#2563EB] text-white"
                                    : reached
                                      ? "border-[#2E4050] bg-[#0B151D] text-[#E2EAF1]"
                                      : "border-[#1C2C39] bg-[#08121A] text-[#7D95A7]"
                                }`}
                              >
                                {stage.station}
                              </div>
                              <div className="mt-1.5 font-mono text-[11px] text-[#7D95A7] truncate">
                                {stage.sub}
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* Waybill-style Play Controls & Graduated Ruler Timeline */}
                    <div className="space-y-4">
                      <div className="flex items-center justify-between gap-4">
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setReplayPlaying(false);
                              setReplayStep((s) => Math.max(0, s - 1));
                            }}
                            aria-label="Previous stage"
                            className="flex h-8 w-8 items-center justify-center rounded-full border border-[#2E4050] bg-[#0B151D] text-[#CBD7DF] hover:border-[#8FB7FF] hover:text-white transition-colors"
                          >
                            <ArrowLeft className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              if (!replayPlaying && replayStep >= 3) {
                                setReplayStep(0);
                              }
                              setReplayPlaying((p) => !p);
                            }}
                            className="inline-flex h-8 items-center gap-1.5 rounded-full border border-[#2E4050] bg-[#101E28] px-4 font-mono text-[11px] text-white hover:border-[#2563EB] transition-colors"
                          >
                            {replayPlaying ? (
                              <>
                                <Pause className="h-3 w-3 text-[#8FB7FF]" />
                                <span>Pause</span>
                              </>
                            ) : (
                              <>
                                <Play className="h-3 w-3 text-[#8FB7FF]" />
                                <span>Play</span>
                              </>
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setReplayPlaying(false);
                              setReplayStep((s) => Math.min(3, s + 1));
                            }}
                            aria-label="Next stage"
                            className="flex h-8 w-8 items-center justify-center rounded-full border border-[#2E4050] bg-[#0B151D] text-[#CBD7DF] hover:border-[#8FB7FF] hover:text-white transition-colors"
                          >
                            <ArrowRight className="h-3.5 w-3.5" />
                          </button>
                        </div>

                        <div className="font-mono text-[11px] text-[#7D95A7] tabular-nums">
                          STAGE 0{replayStep + 1} / 04 · {Math.round(((replayStep + 1) / 4) * 100)}%
                        </div>
                      </div>

                      {/* Graduated Ruler Ticks */}
                      <div>
                        <div className="flex items-end justify-between h-4 gap-[3px]">
                          {Array.from({ length: 48 }).map((_, i) => {
                            const pct = (i / 47) * 100;
                            const activePct = ((replayStep + 1) / 4) * 100;
                            const filled = pct <= activePct;
                            const major = i % 12 === 0 || i === 47;
                            return (
                              <span
                                key={i}
                                className={`w-[1.5px] transition-colors duration-300 ${
                                  major ? "h-4" : "h-2"
                                } ${filled ? "bg-[#2563EB]" : "bg-[#1C2C39]"}`}
                              />
                            );
                          })}
                        </div>
                        <div className="mt-1.5 flex justify-between font-mono text-[10px] text-[#566C7E] tabular-nums">
                          <span>0%</span>
                          <span>25%</span>
                          <span>50%</span>
                          <span>75%</span>
                          <span>100%</span>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Right: Floating Dark-Glass Ledger Receipt Card (Waybill style) */}
                  <div className="lg:col-span-4 rounded-[6px] border border-[#2E4050] bg-gradient-to-b from-[#112234] via-[#0B151D] to-[#08121A] p-6 flex flex-col justify-between">
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 font-mono text-[11px] text-[#8FB7FF]">
                          <span className="h-1.5 w-1.5 rounded-full bg-[#6B9BFF]" />
                          <span>COS · 0{replayStep + 1} / 04</span>
                        </div>
                        <span className="rounded-full border border-[#2E4050] bg-[#101E28] px-2.5 py-0.5 font-mono text-[10px] uppercase tracking-[0.08em] text-[#CBD7DF]">
                          {replayPayment?.status ?? "SETTLED"}
                        </span>
                      </div>

                      <div className="mt-4 font-mono text-xl font-medium tracking-[-0.02em] text-white tabular-nums">
                        {replayPayment ? fmtUsd(replayPayment.amountCents) : "$0.00"}
                      </div>
                      <div className="mt-1 font-mono text-[11px] uppercase tracking-[0.06em] text-[#99AEBE] truncate">
                        {subledgerMap.get(replayPayment?.sourceSubledgerId ?? "")?.title ??
                          "SUBLEDGER"}{" "}
                        → {replayPayment?.destination.recipientName ?? "RECIPIENT"}
                      </div>

                      {/* Progress bar */}
                      <div className="mt-4 h-[2px] w-full bg-[#1C2C39]">
                        <div
                          className="h-full bg-[#2563EB] transition-all duration-300"
                          style={{ width: `${((replayStep + 1) / 4) * 100}%` }}
                        />
                      </div>
                      <div className="mt-1.5 flex justify-between font-mono text-[9px] uppercase tracking-[0.1em] text-[#7D95A7]">
                        <span>FBO DEBIT</span>
                        <span>{replayStep + 1} OF 4</span>
                        <span>FINALITY</span>
                      </div>

                      {/* 2x2 Telemetry Metadata Grid */}
                      <div className="mt-5 grid grid-cols-2 border border-[#1C2C39] bg-[#060C10]/60 rounded-[4px] divide-x divide-y divide-[#1C2C39]">
                        <div className="p-3">
                          <div className="font-mono text-[9px] uppercase tracking-[0.1em] text-[#7D95A7]">
                            REPORTED EVENT
                          </div>
                          <div className="mt-1 text-xs font-medium text-white">
                            {activeReplayStage.event}
                          </div>
                        </div>
                        <div className="p-3">
                          <div className="font-mono text-[9px] uppercase tracking-[0.1em] text-[#7D95A7]">
                            ENDPOINT / RAIL
                          </div>
                          <div className="mt-1 text-xs text-[#CBD7DF] truncate">
                            {activeReplayStage.location}
                          </div>
                        </div>
                        <div className="p-3">
                          <div className="font-mono text-[9px] uppercase tracking-[0.1em] text-[#7D95A7]">
                            REPORTED AT
                          </div>
                          <div className="mt-1 font-mono text-[11px] text-[#CBD7DF] tabular-nums">
                            {activeReplayStage.timestamp}
                          </div>
                        </div>
                        <div className="p-3">
                          <div className="font-mono text-[9px] uppercase tracking-[0.1em] text-[#7D95A7]">
                            LEDGER RECEIPT
                          </div>
                          <div className="mt-1 font-mono text-[11px] text-[#8FB7FF] truncate">
                            {activeReplayStage.receipt}
                          </div>
                        </div>
                      </div>
                    </div>

                    <div className="mt-5 flex items-center gap-2.5">
                      <button
                        type="button"
                        onClick={() => {
                          if (replayPayment) {
                            setSelectedPaymentId(replayPayment.id);
                          }
                          setActiveTab("payouts");
                        }}
                        className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-full bg-[#2563EB] px-4 py-2.5 font-mono text-[11px] font-medium uppercase tracking-[0.06em] text-white hover:bg-[#1D4ED8] transition-colors"
                      >
                        <span>OPEN PAYOUT</span>
                        <ArrowRight className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setActiveTab("webhooks")}
                        className="rounded-full border border-[#2E4050] bg-[#0B151D] px-4 py-2.5 font-mono text-[11px] uppercase tracking-[0.06em] text-[#CBD7DF] hover:border-[#8FB7FF] hover:text-white transition-colors"
                      >
                        WEBHOOKS
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </section>

            {/* Waybill-Inspired Architectural Light Contrast Section: Connected Rails & Settlement Feed */}
            <section className="bg-white text-[#0A0A0A] border-b border-[#DEDEDE]">
              <div className="mx-auto max-w-[1380px] px-5 sm:px-8 py-12">
                <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-8 border-b border-[#DEDEDE]">
                  <div>
                    <div className="font-mono text-[11px] uppercase tracking-[0.14em] text-[#525252]">
                      [ 02 / CONNECTED RAILS &amp; SETTLEMENT LEDGER ]
                    </div>
                    <h2 className="mt-2 text-3xl sm:text-4xl font-medium tracking-[-0.035em] text-[#0A0A0A]">
                      From FBO allocation to finality.{" "}
                      <span className="text-[#737373]">Across six rails.</span>
                    </h2>
                  </div>
                  <p className="max-w-sm text-sm text-[#525252] leading-relaxed">
                    Click any payment rail to compose a payout, or click a settlement row to load
                    its cryptographic trace into the replay console above.
                  </p>
                </div>

                <div className="mt-8 grid grid-cols-1 lg:grid-cols-12 gap-8">
                  {/* Left: Connected Payment Rails */}
                  <div className="lg:col-span-5 space-y-3">
                    <div className="flex items-center justify-between font-mono text-[11px] uppercase tracking-[0.12em] text-[#525252]">
                      <span>CONNECTED PAYMENT RAILS</span>
                      <span>6 ACTIVE</span>
                    </div>

                    <div className="border border-[#0A0A0A] bg-white divide-y divide-[#DEDEDE]">
                      {ALL_RAILS.map((r) => {
                        const meta = RAIL_INFO[r];
                        const vol = railVolume.totals[r];
                        const pct = Math.round((vol.cents / railVolume.maxCents) * 100);
                        return (
                          <button
                            key={r}
                            type="button"
                            onClick={() => {
                              setRail(r);
                              setActiveTab("payouts");
                            }}
                            className="group w-full p-4 text-left hover:bg-[#F5F7FA] transition-colors"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex items-center gap-2.5">
                                <span className="font-mono text-xs font-semibold uppercase text-[#0A0A0A]">
                                  {meta.short}
                                </span>
                                {meta.instant && (
                                  <span className="rounded-[2px] bg-[#EDF4FF] border border-[#2563EB]/30 px-1.5 py-0.5 font-mono text-[9px] uppercase tracking-[0.08em] text-[#2563EB]">
                                    INSTANT
                                  </span>
                                )}
                              </div>
                              <div className="flex items-center gap-2">
                                <span className="font-mono text-xs font-semibold text-[#0A0A0A] tabular-nums">
                                  {fmtUsd(vol.cents)}
                                </span>
                                <ArrowUpRight className="h-3.5 w-3.5 text-[#737373] group-hover:text-[#2563EB] transition-colors" />
                              </div>
                            </div>
                            <div className="mt-1.5 flex items-center justify-between font-mono text-[11px] text-[#525252]">
                              <span>
                                {meta.speed} · Fee {meta.fee}
                              </span>
                              <span className="tabular-nums">{vol.count} tx</span>
                            </div>
                            <div className="mt-2.5 h-[3px] w-full bg-[#EFEFEF]">
                              <div
                                className="h-full bg-[#2563EB] transition-all duration-500"
                                style={{ width: `${Math.max(vol.count > 0 ? 6 : 0, pct)}%` }}
                              />
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Right: Recent Activity / Settlement Feed */}
                  <div className="lg:col-span-7 space-y-3">
                    <div className="flex items-center justify-between font-mono text-[11px] uppercase tracking-[0.12em] text-[#525252]">
                      <span>RECENT SETTLEMENT ACTIVITY</span>
                      <button
                        type="button"
                        onClick={() => setActiveTab("payouts")}
                        className="text-[#2563EB] hover:underline"
                      >
                        VIEW ALL ({data.payments.length}) →
                      </button>
                    </div>

                    <div className="border border-[#0A0A0A] bg-white overflow-x-auto">
                      <table className="w-full text-left border-collapse">
                        <thead>
                          <tr className="border-b border-[#0A0A0A] bg-[#0A0A0A] font-mono text-[10px] uppercase tracking-[0.12em] text-[#CBD7DF]">
                            <th className="py-3 px-4 font-medium">Payment / Route</th>
                            <th className="py-3 px-3 font-medium">Rail</th>
                            <th className="py-3 px-3 font-medium">Status</th>
                            <th className="py-3 px-4 font-medium text-right">Amount</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#DEDEDE] text-xs">
                          {data.payments.slice(0, 7).map((p) => {
                            const selected = replayPayment?.id === p.id;
                            const src = subledgerMap.get(p.sourceSubledgerId);
                            return (
                              <tr
                                key={p.id}
                                onClick={() => {
                                  setReplayPaymentId(p.id);
                                  setReplayStep(3);
                                  setReplayPlaying(false);
                                }}
                                className={`cursor-pointer transition-colors ${
                                  selected ? "bg-[#EDF4FF]" : "hover:bg-[#F7F9FC]"
                                }`}
                              >
                                <td className="py-3.5 px-4">
                                  <div className="font-medium text-[#0A0A0A]">
                                    {p.destination.recipientName}
                                  </div>
                                  <div className="mt-0.5 font-mono text-[10px] text-[#525252]">
                                    {src?.title ?? p.sourceAccountNumber} · {fmtTime(p.createdAt)}
                                  </div>
                                </td>
                                <td className="py-3.5 px-3">
                                  <span className="inline-block rounded-[2px] border border-[#DEDEDE] bg-[#F5F5F5] px-2 py-0.5 font-mono text-[10px] uppercase text-[#0A0A0A]">
                                    {RAIL_INFO[p.rail].short}
                                  </span>
                                </td>
                                <td className="py-3.5 px-3">
                                  <span
                                    className={`inline-flex items-center gap-1.5 font-mono text-[10px] uppercase ${
                                      p.status === "settled"
                                        ? "text-[#2563EB]"
                                        : p.status === "failed"
                                          ? "text-[#cf3b3b]"
                                          : "text-[#525252]"
                                    }`}
                                  >
                                    <span
                                      className={`h-1.5 w-1.5 rounded-full ${
                                        p.status === "settled"
                                          ? "bg-[#2563EB]"
                                          : p.status === "failed"
                                            ? "bg-[#cf3b3b]"
                                            : "bg-[#8C8C8C]"
                                      }`}
                                    />
                                    {p.status}
                                  </span>
                                </td>
                                <td className="py-3.5 px-4 text-right font-mono font-semibold text-[#0A0A0A] tabular-nums">
                                  {fmtUsd(p.amountCents)}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              </div>
            </section>
          </div>
        )}

        {/* ==================== TAB 2: SUBLEDGER HIERARCHY ==================== */}
        {activeTab === "subledgers" && (
          <section className="mx-auto max-w-[1380px] px-5 sm:px-8 py-10 space-y-8">
            {/* Header & Controls */}
            <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between border-b border-[#1C2C39] pb-6">
              <div>
                <div className="font-mono text-[11px] uppercase tracking-[0.14em] text-[#8FB7FF]">
                  [ 02 / SUBLEDGER HIERARCHY ]
                </div>
                <h2 className="mt-2 text-3xl sm:text-4xl font-semibold tracking-[-0.03em] text-white uppercase">
                  Master FBO → Virtual Subledgers
                </h2>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <div className="relative">
                  <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[#7D95A7]" />
                  <input
                    type="text"
                    placeholder="Filter subledgers..."
                    value={subledgerQuery}
                    onChange={(e) => setSubledgerQuery(e.target.value)}
                    className="w-56 rounded-[4px] border border-[#2E4050] bg-[#0B151D] pl-9 pr-3 py-2 text-xs text-white placeholder-[#566C7E] focus:border-[#2563EB] focus:outline-none"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => setModalOpen(true)}
                  className="inline-flex items-center gap-2 rounded-[4px] bg-[#2563EB] px-4 py-2 text-xs font-medium text-white hover:bg-[#1D4ED8] transition-colors"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Create Subledger</span>
                </button>
              </div>
            </div>

            {/* Role Filter Bar */}
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex flex-wrap items-center gap-1.5">
                {(["all", "creator", "seller", "merchant", "treasury"] as const).map((role) => {
                  const active = subledgerRoleFilter === role;
                  return (
                    <button
                      key={role}
                      type="button"
                      onClick={() => setSubledgerRoleFilter(role)}
                      className={`rounded-[3px] border px-3 py-1 font-mono text-[10px] uppercase tracking-[0.1em] transition-colors ${
                        active
                          ? "border-[#2563EB] bg-[#2563EB] text-white"
                          : "border-[#1C2C39] bg-[#0B151D] text-[#99AEBE] hover:border-[#2E4050] hover:text-white"
                      }`}
                    >
                      {role}
                    </button>
                  );
                })}
              </div>
              <div className="font-mono text-[11px] text-[#7D95A7] tabular-nums">
                UNALLOCATED FBO RESERVE:{" "}
                <span className="text-[#8FB7FF]">{fmtUsd(masterAccount.unallocatedCents)}</span>
              </div>
            </div>

            {/* Waybill Split Schematic: Numbered Subledger List + Blueprint Inspector */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
              {/* Left: Numbered Interactive Subledgers */}
              <div className="lg:col-span-5 space-y-2">
                {filteredSubledgers.length === 0 ? (
                  <div className="rounded-[4px] border border-[#1C2C39] bg-[#0B151D] p-6 font-mono text-xs text-[#7D95A7]">
                    No subledgers match your filter.
                  </div>
                ) : (
                  filteredSubledgers.map((sub, idx) => {
                    const active = selectedSubledger?.id === sub.id;
                    const num = String(idx + 1).padStart(2, "0");
                    return (
                      <div
                        key={sub.id}
                        onClick={() => setSelectedSubledgerId(sub.id)}
                        role="button"
                        tabIndex={0}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" || e.key === " ") setSelectedSubledgerId(sub.id);
                        }}
                        className={`cursor-pointer rounded-[4px] border p-4 transition-all ${
                          active
                            ? "border-[#2563EB] bg-[#0B1926]"
                            : "border-[#1C2C39] bg-[#0B151D] hover:border-[#2E4050]"
                        }`}
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex items-start gap-3 min-w-0">
                            <span
                              className={`font-mono text-xs pt-0.5 tabular-nums ${
                                active ? "text-[#8FB7FF]" : "text-[#566C7E]"
                              }`}
                            >
                              {num}
                            </span>
                            <div className="min-w-0">
                              <div className="text-sm font-medium text-white truncate">
                                {sub.title}
                              </div>
                              <div className="mt-0.5 font-mono text-[11px] text-[#7D95A7] truncate">
                                {sub.ownerName} · {sub.accountNumber}
                              </div>
                            </div>
                          </div>
                          <div className="text-right shrink-0">
                            <div className="font-mono text-sm font-semibold text-white tabular-nums">
                              {fmtUsd(sub.balanceCents)}
                            </div>
                            <span className="inline-block mt-1 rounded-[2px] border border-[#1C2C39] bg-[#060C10] px-1.5 py-0.5 font-mono text-[9px] uppercase tracking-[0.1em] text-[#8FB7FF]">
                              {sub.ownerRole}
                            </span>
                          </div>
                        </div>

                        <div className="mt-3 pt-3 border-t border-[#1C2C39] flex items-center justify-between gap-2">
                          <span className="font-mono text-[10px] uppercase text-[#7D95A7]">
                            STATUS: <span className="text-[#CBD7DF]">{sub.status}</span>
                          </span>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleQuickFund(sub.id, sub.title);
                              }}
                              className="rounded-[3px] border border-[#2E4050] bg-[#101E28] px-2.5 py-1 font-mono text-[10px] text-[#CBD7DF] hover:border-[#2563EB] hover:text-white transition-colors"
                            >
                              +$10,000
                            </button>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setSourceSubledgerId(sub.id);
                                setActiveTab("payouts");
                              }}
                              className="rounded-[3px] bg-[#2563EB]/20 border border-[#2563EB]/50 px-2.5 py-1 font-mono text-[10px] text-[#93C5FD] hover:bg-[#2563EB] hover:text-white transition-colors"
                            >
                              Payout →
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              {/* Right: Waybill Architectural Blueprint Inspector Canvas */}
              {selectedSubledger && (
                <div className="lg:col-span-7 rounded-[4px] border border-[#DEDEDE] overflow-hidden bg-white text-[#0A0A0A]">
                  {/* Blueprint Header */}
                  <div className="flex items-center justify-between border-b border-[#DEDEDE] bg-white px-5 py-3 font-mono text-[11px] uppercase tracking-[0.1em] text-[#525252]">
                    <span>SUBLEDGER.RECORD</span>
                    <span className="text-[#0A0A0A] font-semibold">
                      {selectedSubledger.accountNumber}
                    </span>
                    <span>
                      STATUS{" "}
                      <strong className="text-[#2563EB]">{selectedSubledger.status}</strong>
                    </span>
                  </div>

                  {/* Blueprint Grid Surface */}
                  <div className="wb-blueprint-grid p-6 space-y-6">
                    <div className="grid grid-cols-1 md:grid-cols-12 gap-5 items-start">
                      {/* Pitch-black Waybill terminal card */}
                      <div className="md:col-span-7 bg-[#0A0A0A] text-white p-5 border border-[#0A0A0A]">
                        <div className="flex items-center justify-between border-b border-white/15 pb-2.5 font-mono text-[10px] uppercase tracking-[0.12em] text-[#99AEBE]">
                          <span>ACCOUNT.SPEC</span>
                          <span>ID</span>
                        </div>
                        <div className="mt-4 space-y-2 font-mono text-xs">
                          <div className="grid grid-cols-12 gap-2">
                            <span className="col-span-4 text-[#7D95A7]">subledger:</span>
                            <span className="col-span-8 text-[#6B9BFF] break-all">
                              {selectedSubledger.id}
                            </span>
                          </div>
                          <div className="grid grid-cols-12 gap-2">
                            <span className="col-span-4 text-[#7D95A7]">title:</span>
                            <span className="col-span-8 text-white">{selectedSubledger.title}</span>
                          </div>
                          <div className="grid grid-cols-12 gap-2">
                            <span className="col-span-4 text-[#7D95A7]">owner:</span>
                            <span className="col-span-8 text-[#93C5FD]">
                              {selectedSubledger.ownerName} ({selectedSubledger.ownerRole})
                            </span>
                          </div>
                          <div className="grid grid-cols-12 gap-2">
                            <span className="col-span-4 text-[#7D95A7]">master_fbo:</span>
                            <span className="col-span-8 text-[#CBD7DF]">
                              {selectedSubledger.masterAccountNumber}
                            </span>
                          </div>
                          <div className="grid grid-cols-12 gap-2">
                            <span className="col-span-4 text-[#7D95A7]">routing:</span>
                            <span className="col-span-8 text-[#CBD7DF]">
                              {selectedSubledger.routingNumber}
                            </span>
                          </div>
                        </div>
                      </div>

                      {/* Connected Balance & Action Card */}
                      <div className="md:col-span-5 bg-white border border-[#0A0A0A] p-5 space-y-4">
                        <div className="font-mono text-[10px] uppercase tracking-[0.12em] text-[#525252]">
                          AVAILABLE LIQUIDITY
                        </div>
                        <div className="text-2xl font-semibold tracking-[-0.03em] text-[#0A0A0A] tabular-nums">
                          {fmtUsd(selectedSubledger.availableBalanceCents)}
                        </div>
                        <div className="font-mono text-[11px] text-[#525252] tabular-nums">
                          Share of FBO:{" "}
                          {(
                            (selectedSubledger.balanceCents /
                              Math.max(1, masterAccount.balanceCents)) *
                            100
                          ).toFixed(1)}
                          %
                        </div>
                        <div className="space-y-2 pt-2 border-t border-[#DEDEDE]">
                          <button
                            type="button"
                            onClick={() =>
                              handleQuickFund(selectedSubledger.id, selectedSubledger.title)
                            }
                            className="w-full rounded-[2px] border border-[#0A0A0A] bg-white px-3 py-2 font-mono text-[11px] font-medium uppercase tracking-[0.06em] text-[#0A0A0A] hover:bg-[#0A0A0A] hover:text-white transition-colors"
                          >
                            + Allocate $10,000 FBO
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setSourceSubledgerId(selectedSubledger.id);
                              setActiveTab("payouts");
                            }}
                            className="w-full rounded-[2px] bg-[#2563EB] px-3 py-2 font-mono text-[11px] font-medium uppercase tracking-[0.06em] text-white hover:bg-[#1D4ED8] transition-colors"
                          >
                            Initiate Payout →
                          </button>
                        </div>
                      </div>
                    </div>

                    {/* Recent Payouts from this Subledger */}
                    <div className="bg-white border border-[#0A0A0A]">
                      <div className="flex items-center justify-between border-b border-[#DEDEDE] px-4 py-2.5 font-mono text-[10px] uppercase tracking-[0.12em] text-[#525252]">
                        <span>SUBLEDGER DISBURSEMENTS</span>
                        <span>{selectedSubledgerPayments.length} RECORDED</span>
                      </div>
                      {selectedSubledgerPayments.length === 0 ? (
                        <div className="p-4 font-mono text-xs text-[#525252]">
                          No payouts initiated from this subledger yet.
                        </div>
                      ) : (
                        <div className="divide-y divide-[#DEDEDE]">
                          {selectedSubledgerPayments.slice(0, 4).map((p) => (
                            <div
                              key={p.id}
                              className="flex items-center justify-between px-4 py-3 text-xs"
                            >
                              <div>
                                <div className="font-medium text-[#0A0A0A]">
                                  {p.destination.recipientName}
                                </div>
                                <div className="font-mono text-[10px] text-[#525252]">
                                  {RAIL_INFO[p.rail].short} · {fmtTime(p.createdAt)}
                                </div>
                              </div>
                              <div className="font-mono font-semibold text-[#0A0A0A] tabular-nums">
                                -{fmtUsd(p.amountCents)}
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              )}
            </div>
          </section>
        )}

        {/* ==================== TAB 3: MULTI-RAIL PAYOUTS ==================== */}
        {activeTab === "payouts" && (
          <section className="mx-auto max-w-[1380px] px-5 sm:px-8 py-10 space-y-8">
            <div className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between border-b border-[#1C2C39] pb-6">
              <div>
                <div className="font-mono text-[11px] uppercase tracking-[0.14em] text-[#8FB7FF]">
                  [ 03 / MULTI-RAIL PAYOUTS ]
                </div>
                <h2 className="mt-2 text-3xl sm:text-4xl font-semibold tracking-[-0.03em] text-white uppercase">
                  Instant Disbursement Engine
                </h2>
              </div>
              <p className="max-w-md text-sm text-[#99AEBE]">
                Execute idempotent payouts from any virtual subledger across RTP, FedNow,
                Stablecoin, ACH, and Fedwire with real-time UETR tracking.
              </p>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
              {/* Left: Payout Composer */}
              <form
                onSubmit={handleExecutePayout}
                className="lg:col-span-6 rounded-[4px] border border-[#2E4050] bg-[#0B151D] p-6 space-y-5"
              >
                <div className="flex items-center justify-between border-b border-[#1C2C39] pb-4">
                  <div className="flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.12em] text-[#8FB7FF]">
                    <Zap className="h-3.5 w-3.5" />
                    <span>PAYOUT COMPOSER</span>
                  </div>
                  <span className="font-mono text-[10px] uppercase text-[#7D95A7]">
                    INTEGRAL CENTS · IDEMPOTENT
                  </span>
                </div>

                {/* Rail Selector Grid */}
                <div>
                  <label className="block font-mono text-[10px] uppercase tracking-[0.12em] text-[#99AEBE] mb-2">
                    Select Payment Rail
                  </label>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                    {ALL_RAILS.map((r) => {
                      const info = RAIL_INFO[r];
                      const active = rail === r;
                      return (
                        <button
                          key={r}
                          type="button"
                          onClick={() => setRail(r)}
                          className={`rounded-[4px] border p-3 text-left transition-all ${
                            active
                              ? "border-[#2563EB] bg-[#2563EB]/15 text-white"
                              : "border-[#1C2C39] bg-[#060C10] text-[#99AEBE] hover:border-[#2E4050] hover:text-white"
                          }`}
                        >
                          <div className="flex items-center justify-between">
                            <span className="font-mono text-xs font-semibold">{info.short}</span>
                            <span className="font-mono text-[10px] text-[#8FB7FF]">{info.fee}</span>
                          </div>
                          <div className="mt-1 font-mono text-[10px] text-[#7D95A7]">
                            {info.speed}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Source Subledger */}
                <div>
                  <label className="block font-mono text-[10px] uppercase tracking-[0.12em] text-[#99AEBE] mb-2">
                    Source Subledger
                  </label>
                  <select
                    value={sourceSubledgerId}
                    onChange={(e) => setSourceSubledgerId(e.target.value)}
                    className="w-full rounded-[4px] border border-[#2E4050] bg-[#060C10] px-3.5 py-2.5 text-sm text-white focus:border-[#2563EB] focus:outline-none"
                  >
                    {data.subledgers.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.title} — {fmtUsd(s.availableBalanceCents)} ({s.accountNumber})
                      </option>
                    ))}
                  </select>
                </div>

                {/* Amount + Recipient */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block font-mono text-[10px] uppercase tracking-[0.12em] text-[#99AEBE] mb-2">
                      Amount (USD)
                    </label>
                    <div className="relative">
                      <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 font-mono text-sm text-[#7D95A7]">
                        $
                      </span>
                      <input
                        type="number"
                        min="0.01"
                        step="0.01"
                        required
                        value={amountDollars}
                        onChange={(e) => setAmountDollars(e.target.value)}
                        className="w-full rounded-[4px] border border-[#2E4050] bg-[#060C10] pl-8 pr-3 py-2.5 font-mono text-sm text-white tabular-nums focus:border-[#2563EB] focus:outline-none"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block font-mono text-[10px] uppercase tracking-[0.12em] text-[#99AEBE] mb-2">
                      Recipient Name
                    </label>
                    <input
                      type="text"
                      required
                      value={recipientName}
                      onChange={(e) => setRecipientName(e.target.value)}
                      className="w-full rounded-[4px] border border-[#2E4050] bg-[#060C10] px-3.5 py-2.5 text-sm text-white focus:border-[#2563EB] focus:outline-none"
                    />
                  </div>
                </div>

                {/* Conditional Destination Fields */}
                {rail === "STABLECOIN" ? (
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div>
                      <label className="block font-mono text-[10px] uppercase tracking-[0.12em] text-[#99AEBE] mb-2">
                        Asset
                      </label>
                      <select
                        value={stablecoinAsset}
                        onChange={(e) =>
                          setStablecoinAsset(e.target.value as "RLUSD" | "USDC" | "PYUSD")
                        }
                        className="w-full rounded-[4px] border border-[#2E4050] bg-[#060C10] px-3 py-2.5 font-mono text-xs text-white focus:border-[#2563EB] focus:outline-none"
                      >
                        <option value="RLUSD">RLUSD (XRPL)</option>
                        <option value="USDC">USDC (Base)</option>
                        <option value="PYUSD">PYUSD (Base)</option>
                      </select>
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block font-mono text-[10px] uppercase tracking-[0.12em] text-[#99AEBE] mb-2">
                        Destination Wallet Address
                      </label>
                      <input
                        type="text"
                        required
                        value={walletAddress}
                        onChange={(e) => setWalletAddress(e.target.value)}
                        className="w-full rounded-[4px] border border-[#2E4050] bg-[#060C10] px-3.5 py-2.5 font-mono text-xs text-white focus:border-[#2563EB] focus:outline-none"
                      />
                    </div>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block font-mono text-[10px] uppercase tracking-[0.12em] text-[#99AEBE] mb-2">
                        ABA Routing Number
                      </label>
                      <input
                        type="text"
                        required
                        value={routingNumber}
                        onChange={(e) => setRoutingNumber(e.target.value)}
                        className="w-full rounded-[4px] border border-[#2E4050] bg-[#060C10] px-3.5 py-2.5 font-mono text-xs text-white tabular-nums focus:border-[#2563EB] focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block font-mono text-[10px] uppercase tracking-[0.12em] text-[#99AEBE] mb-2">
                        Account Number
                      </label>
                      <input
                        type="text"
                        required
                        value={accountNumber}
                        onChange={(e) => setAccountNumber(e.target.value)}
                        className="w-full rounded-[4px] border border-[#2E4050] bg-[#060C10] px-3.5 py-2.5 font-mono text-xs text-white tabular-nums focus:border-[#2563EB] focus:outline-none"
                      />
                    </div>
                  </div>
                )}

                {/* Remittance + Idempotency Key */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block font-mono text-[10px] uppercase tracking-[0.12em] text-[#99AEBE] mb-2">
                      Remittance Note
                    </label>
                    <input
                      type="text"
                      maxLength={140}
                      value={remittanceData}
                      onChange={(e) => setRemittanceData(e.target.value)}
                      className="w-full rounded-[4px] border border-[#2E4050] bg-[#060C10] px-3.5 py-2.5 text-xs text-white focus:border-[#2563EB] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block font-mono text-[10px] uppercase tracking-[0.12em] text-[#99AEBE] mb-2">
                      Idempotency-Key
                    </label>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={idempotencyKey}
                        onChange={(e) => setIdempotencyKey(e.target.value)}
                        className="w-full rounded-[4px] border border-[#2E4050] bg-[#060C10] px-3 py-2.5 font-mono text-[11px] text-[#8FB7FF] focus:border-[#2563EB] focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => setIdempotencyKey(generateIdempotencyKey())}
                        title="Generate fresh idempotency key"
                        className="shrink-0 rounded-[4px] border border-[#2E4050] bg-[#101E28] px-2.5 text-[#CBD7DF] hover:border-[#8FB7FF] hover:text-white transition-colors"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={sendingPayout}
                  className="w-full inline-flex items-center justify-center gap-2 rounded-[4px] bg-[#2563EB] px-5 py-3 text-sm font-medium text-white hover:bg-[#1D4ED8] active:bg-[#1E40AF] disabled:opacity-60 transition-colors"
                >
                  <Send className="h-4 w-4" />
                  <span>
                    {sendingPayout
                      ? "Executing Payout..."
                      : `Execute ${RAIL_INFO[rail].short} Payout (${
                          Number(amountDollars) > 0
                            ? fmtUsd(Math.round(Number(amountDollars) * 100))
                            : "$0.00"
                        })`}
                  </span>
                </button>
              </form>

              {/* Right: Selected Payment Receipt + Live Settlement Feed */}
              <div className="lg:col-span-6 space-y-5">
                {selectedPayment && (
                  <div className="rounded-[4px] border border-[#2E4050] bg-[#05090D] overflow-hidden">
                    <div className="flex items-center justify-between border-b border-[#1C2C39] bg-[#0B151D] px-5 py-3 font-mono text-[10px] uppercase tracking-[0.12em]">
                      <span className="text-[#8FB7FF]">PAYMENT.RECEIPT</span>
                      <span className="text-white">{selectedPayment.id}</span>
                    </div>
                    <div className="p-5 space-y-2.5 font-mono text-xs">
                      <div className="grid grid-cols-12 gap-2">
                        <span className="col-span-4 text-[#7D95A7]">recipient:</span>
                        <span className="col-span-8 text-white">
                          {selectedPayment.destination.recipientName}
                        </span>
                      </div>
                      <div className="grid grid-cols-12 gap-2">
                        <span className="col-span-4 text-[#7D95A7]">amount:</span>
                        <span className="col-span-8 text-[#8FB7FF] tabular-nums">
                          {fmtUsd(selectedPayment.amountCents)} (fee{" "}
                          {fmtUsd(selectedPayment.feeCents)})
                        </span>
                      </div>
                      <div className="grid grid-cols-12 gap-2">
                        <span className="col-span-4 text-[#7D95A7]">rail:</span>
                        <span className="col-span-8 text-[#CBD7DF]">
                          {RAIL_INFO[selectedPayment.rail].label}
                        </span>
                      </div>
                      <div className="grid grid-cols-12 gap-2">
                        <span className="col-span-4 text-[#7D95A7]">status:</span>
                        <span className="col-span-8 uppercase text-[#8FB7FF]">
                          {selectedPayment.status}
                        </span>
                      </div>
                      <div className="grid grid-cols-12 gap-2">
                        <span className="col-span-4 text-[#7D95A7]">uetr:</span>
                        <span className="col-span-8 text-[#93C5FD] break-all">
                          {selectedPayment.uetr ?? "N/A"}
                        </span>
                      </div>
                      <div className="grid grid-cols-12 gap-2">
                        <span className="col-span-4 text-[#7D95A7]">idempotency:</span>
                        <span className="col-span-8 text-[#7D95A7] break-all">
                          {selectedPayment.idempotencyKey}
                        </span>
                      </div>
                    </div>
                  </div>
                )}

                {/* Payout Feed */}
                <div className="rounded-[4px] border border-[#1C2C39] bg-[#0B151D] overflow-hidden">
                  <div className="flex items-center justify-between border-b border-[#1C2C39] bg-[#08121A] px-5 py-3 font-mono text-[10px] uppercase tracking-[0.12em] text-[#99AEBE]">
                    <span>SETTLEMENT FEED</span>
                    <span className="tabular-nums">{data.payments.length} RECORDED</span>
                  </div>
                  <div className="divide-y divide-[#1C2C39] max-h-[420px] overflow-y-auto">
                    {data.payments.map((p) => {
                      const active = selectedPayment?.id === p.id;
                      return (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => setSelectedPaymentId(p.id)}
                          className={`w-full px-5 py-3.5 text-left transition-colors ${
                            active ? "bg-[#102338]" : "hover:bg-[#0E1B26]"
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-sm font-medium text-white truncate">
                              {p.destination.recipientName}
                            </span>
                            <span className="font-mono text-sm font-semibold text-white tabular-nums shrink-0">
                              {fmtUsd(p.amountCents)}
                            </span>
                          </div>
                          <div className="mt-1 flex items-center justify-between font-mono text-[11px] text-[#7D95A7]">
                            <span>
                              {RAIL_INFO[p.rail].short} · {p.status.toUpperCase()}
                            </span>
                            <span className="tabular-nums">{fmtTime(p.createdAt)}</span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>
          </section>
        )}

        {/* ==================== TAB 4: WEBHOOK INSPECTOR ==================== */}
        {activeTab === "webhooks" && (
          <section className="mx-auto max-w-[1380px] px-5 sm:px-8 py-10 space-y-8">
            <div className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between border-b border-[#1C2C39] pb-6">
              <div>
                <div className="font-mono text-[11px] uppercase tracking-[0.14em] text-[#8FB7FF]">
                  [ 04 / WEBHOOK INSPECTOR ]
                </div>
                <h2 className="mt-2 text-3xl sm:text-4xl font-semibold tracking-[-0.03em] text-white uppercase">
                  HMAC-SHA256 Event Verification
                </h2>
              </div>
              <p className="max-w-md text-sm text-[#99AEBE]">
                Inspect live COS webhook payloads, validate timing-safe{" "}
                <code className="font-mono text-[#8FB7FF]">cos-signature</code> headers, simulate
                tampered payloads, and replay deliveries.
              </p>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
              {/* Left: Event Stream */}
              <div className="lg:col-span-4 rounded-[4px] border border-[#1C2C39] bg-[#0B151D] overflow-hidden">
                <div className="flex items-center justify-between border-b border-[#1C2C39] bg-[#08121A] px-4 py-3 font-mono text-[10px] uppercase tracking-[0.12em] text-[#99AEBE]">
                  <span>EVENT STREAM</span>
                  <span className="tabular-nums">{data.webhookEvents.length} EVENTS</span>
                </div>
                <div className="divide-y divide-[#1C2C39] max-h-[560px] overflow-y-auto">
                  {data.webhookEvents.map((ev) => {
                    const active = selectedEvent?.deliveryId === ev.deliveryId;
                    return (
                      <button
                        key={ev.deliveryId}
                        type="button"
                        onClick={() => {
                          setSelectedEventId(ev.deliveryId);
                          setVerifyResult(null);
                        }}
                        className={`w-full px-4 py-3.5 text-left transition-colors ${
                          active
                            ? "bg-[#102338] border-l-2 border-l-[#2563EB]"
                            : "hover:bg-[#0E1B26]"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono text-xs font-medium text-white truncate">
                            {ev.eventType}
                          </span>
                          <span className="font-mono text-[10px] text-[#7D95A7] tabular-nums shrink-0">
                            {fmtTime(ev.createdAt)}
                          </span>
                        </div>
                        <div className="mt-1 font-mono text-[10px] text-[#7D95A7] truncate">
                          {ev.deliveryId}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Right: Cryptographic Verification Console */}
              <div className="lg:col-span-8 space-y-5">
                {selectedEvent ? (
                  <>
                    {/* Action Toolbar */}
                    <div className="rounded-[4px] border border-[#2E4050] bg-[#0B151D] p-5 space-y-4">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div>
                          <div className="font-mono text-[10px] uppercase tracking-[0.12em] text-[#8FB7FF]">
                            SELECTED DELIVERY · {selectedEvent.deliveryId}
                          </div>
                          <div className="mt-1 text-lg font-semibold text-white">
                            {selectedEvent.eventType}
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => handleVerifyWebhook(selectedEvent, false)}
                            className="inline-flex items-center gap-1.5 rounded-[4px] bg-[#2563EB] px-3.5 py-2 font-mono text-[11px] font-medium text-white hover:bg-[#1D4ED8] transition-colors"
                          >
                            <ShieldCheck className="h-3.5 w-3.5" />
                            <span>Verify Signature</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleVerifyWebhook(selectedEvent, true)}
                            className="inline-flex items-center gap-1.5 rounded-[4px] border border-[#2E4050] bg-[#101E28] px-3.5 py-2 font-mono text-[11px] text-[#CBD7DF] hover:border-[#cf3b3b] hover:text-[#FFB6B6] transition-colors"
                          >
                            <ShieldAlert className="h-3.5 w-3.5" />
                            <span>Simulate Tamper</span>
                          </button>
                          <button
                            type="button"
                            disabled={replayingId === selectedEvent.id}
                            onClick={() => handleReplayWebhook(selectedEvent.id)}
                            className="inline-flex items-center gap-1.5 rounded-[4px] border border-[#2E4050] bg-[#101E28] px-3.5 py-2 font-mono text-[11px] text-[#CBD7DF] hover:border-[#8FB7FF] hover:text-white disabled:opacity-50 transition-colors"
                          >
                            <RotateCcw
                              className={`h-3.5 w-3.5 ${
                                replayingId === selectedEvent.id ? "animate-spin" : ""
                              }`}
                            />
                            <span>Replay Event</span>
                          </button>
                        </div>
                      </div>

                      {/* Verification Banner */}
                      {verifyResult && verifyResult.checkedId === selectedEvent.deliveryId && (
                        <div
                          className={`rounded-[4px] border px-4 py-3 font-mono text-xs flex items-center gap-3 ${
                            verifyResult.verified
                              ? "border-[#2563EB]/60 bg-[#2563EB]/15 text-[#93C5FD]"
                              : "border-[#cf3b3b]/60 bg-[#cf3b3b]/15 text-[#FFB6B6]"
                          }`}
                        >
                          {verifyResult.verified ? (
                            <CheckCircle2 className="h-4 w-4 shrink-0 text-[#6B9BFF]" />
                          ) : (
                            <ShieldAlert className="h-4 w-4 shrink-0 text-[#FFB6B6]" />
                          )}
                          <span>
                            {verifyResult.verified
                              ? "HMAC-SHA256 cos-signature verified (timing-safe match, timestamp within 20m replay window)."
                              : `Signature rejected${verifyResult.tampered ? " (tampered payload detected)" : ""}: ${
                                  verifyResult.error ?? "HMAC mismatch"
                                }`}
                          </span>
                        </div>
                      )}

                      {/* Signature Header Readout */}
                      <div className="rounded-[4px] border border-[#1C2C39] bg-[#060C10] p-3.5">
                        <div className="font-mono text-[10px] uppercase tracking-[0.12em] text-[#7D95A7]">
                          HEADER: cos-signature
                        </div>
                        <div className="mt-1 font-mono text-[11px] text-[#8FB7FF] break-all">
                          {selectedEvent.signature}
                        </div>
                      </div>
                    </div>

                    {/* Pitch-black JSON Payload Terminal */}
                    <div className="rounded-[4px] border border-[#2E4050] bg-[#05090D] overflow-hidden">
                      <div className="flex items-center justify-between border-b border-[#1C2C39] bg-[#0B151D] px-5 py-3">
                        <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-[#CBD7DF]">
                          WEBHOOK.PAYLOAD (RAW JSON)
                        </span>
                        <button
                          type="button"
                          onClick={() => handleCopyWebhookPayload(selectedEvent.rawBody)}
                          className="inline-flex items-center gap-1.5 rounded-[3px] border border-[#2E4050] bg-[#101E28] px-2.5 py-1 font-mono text-[10px] text-[#CBD7DF] hover:text-white transition-colors"
                        >
                          {copiedWebhook ? (
                            <>
                              <Check className="h-3 w-3 text-[#8FB7FF]" />
                              <span>COPIED</span>
                            </>
                          ) : (
                            <>
                              <Copy className="h-3 w-3" />
                              <span>COPY JSON</span>
                            </>
                          )}
                        </button>
                      </div>
                      <pre className="p-5 overflow-x-auto font-mono text-xs leading-relaxed text-[#E2EAF1]">
                        <code>{JSON.stringify(selectedEvent.data, null, 2)}</code>
                      </pre>
                    </div>
                  </>
                ) : (
                  <div className="rounded-[4px] border border-[#1C2C39] bg-[#0B151D] p-8 font-mono text-xs text-[#7D95A7]">
                    No webhook events recorded yet.
                  </div>
                )}
              </div>
            </div>
          </section>
        )}

        {/* ==================== TAB 4: FEDNOW <-> XRPL CROSS-BORDER ==================== */}
        {activeTab === "fednow-xrpl" && (
          <FedNowXrplTab
            subledgers={data.subledgers}
            settlements={data.crossBorderSettlements}
            masterAccountNumber={masterAccount.masterAccountNumber}
            routingNumber={masterAccount.routingNumber}
            onRefresh={refreshData}
            onToast={showToast}
            onOpenWebhooks={() => setActiveTab("webhooks")}
          />
        )}

        {/* ==================== TAB 5: SDK CODE EXPLORER ==================== */}
        {activeTab === "sdk" && (
          <section className="mx-auto max-w-[1380px] px-5 sm:px-8 py-10">
            <SdkCodeExplorer />
          </section>
        )}
      </main>

      {/* Minimal Technical Footer */}
      <footer className="border-t border-[#1C2C39] bg-[#050C10]">
        <div className="mx-auto flex flex-col sm:flex-row max-w-[1380px] items-center justify-between gap-2 px-5 sm:px-8 py-4 font-mono text-[11px] text-[#7D95A7]">
          <span>CROSS RIVER COS KIT · OPEN-SOURCE TYPESCRIPT &amp; PYTHON SDKS</span>
          <span>FBO SUBLEDGERS · RTP · FEDNOW · STABLECOIN · HMAC-SHA256</span>
        </div>
      </footer>

      {/* Create Subledger Modal */}
      <CreateSubledgerModal
        open={modalOpen}
        masterAccountNumber={masterAccount.masterAccountNumber}
        unallocatedCents={masterAccount.unallocatedCents}
        onClose={() => setModalOpen(false)}
        onCreated={async () => {
          await refreshData();
          showToast("success", "Provisioned new FBO subledger via COS SDK");
        }}
      />
    </div>
  );
}
