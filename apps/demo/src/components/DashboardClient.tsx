"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Activity,
  ArrowUpRight,
  Building2,
  CheckCircle2,
  Code2,
  Layers,
  Lock,
  Plus,
  RefreshCw,
  Send,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Webhook,
  Zap,
} from "lucide-react";
import type {
  MasterAccountOverview,
  Payment,
  PaymentRail,
  Subledger,
  WebhookEvent,
} from "crossriver-cos-sdk";
import { CreateSubledgerModal } from "./CreateSubledgerModal";
import { SdkCodeExplorer } from "./SdkCodeExplorer";

type TabKey = "overview" | "subledgers" | "payouts" | "webhooks" | "sdk";

interface DashboardData {
  environment: string;
  masterOverview: MasterAccountOverview;
  subledgers: Subledger[];
  payments: Payment[];
  webhookEvents: WebhookEvent[];
}

const RAIL_INFO: Record<
  PaymentRail,
  { label: string; short: string; speed: string; fee: string; color: string; instant: boolean }
> = {
  RTP: {
    label: "RTP (The Clearing House)",
    short: "RTP",
    speed: "< 5 sec • 24/7",
    fee: "$0.25",
    color: "#1470CC",
    instant: true,
  },
  FEDNOW: {
    label: "FedNow Service",
    short: "FedNow",
    speed: "< 5 sec • 24/7",
    fee: "$0.25",
    color: "#065F9A",
    instant: true,
  },
  STABLECOIN: {
    label: "Stablecoin (RLUSD / USDC)",
    short: "Stablecoin",
    speed: "3–5 sec • On-Chain",
    fee: "$0.10",
    color: "#064E3B",
    instant: true,
  },
  SAME_DAY_ACH: {
    label: "Same-Day ACH",
    short: "Same-Day ACH",
    speed: "2–4 hrs",
    fee: "$0.50",
    color: "#322A42",
    instant: false,
  },
  ACH: {
    label: "Standard ACH",
    short: "ACH",
    speed: "1–2 bus. days",
    fee: "$0.15",
    color: "#64748B",
    instant: false,
  },
  WIRE: {
    label: "Fedwire",
    short: "Wire",
    speed: "Same-Day Final",
    fee: "$15.00",
    color: "#0F766E",
    instant: true,
  },
};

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
      hour: "numeric",
      minute: "2-digit",
      second: "2-digit",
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

  // Payout composer state
  const [sourceSubledgerId, setSourceSubledgerId] = useState(
    initialData.subledgers[0]?.id ?? ""
  );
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

  // Webhook inspector state
  const [selectedEventId, setSelectedEventId] = useState<string>(
    initialData.webhookEvents[0]?.id ?? ""
  );
  const [verifyResult, setVerifyResult] = useState<{
    checkedId: string;
    tampered: boolean;
    verified: boolean;
    error?: string;
  } | null>(null);
  const [replayingId, setReplayingId] = useState<string | null>(null);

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
      if (next.webhookEvents[0] && !selectedEventId) {
        setSelectedEventId(next.webhookEvents[0].id);
      }
    } finally {
      setRefreshing(false);
    }
  }, [selectedEventId, sourceSubledgerId]);

  useEffect(() => {
    if (!selectedEventId && data.webhookEvents[0]) {
      setSelectedEventId(data.webhookEvents[0].id);
    }
  }, [data.webhookEvents, selectedEventId]);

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

  const selectedEvent = useMemo(
    () => data.webhookEvents.find((e) => e.id === selectedEventId) ?? data.webhookEvents[0] ?? null,
    [data.webhookEvents, selectedEventId]
  );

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
          amountCents: 1_000_000, // $10,000.00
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
      checkedId: event.id,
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
      setSelectedEventId(replayed.id);
      showToast("success", `Replayed ${replayed.eventType} with fresh HMAC-SHA256 timestamp`);
    } catch (err) {
      showToast("error", err instanceof Error ? err.message : "Replay failed");
    } finally {
      setReplayingId(null);
    }
  }

  const { masterAccount, reconciled } = data.masterOverview;
  const allocationPct = Math.round(
    (masterAccount.allocatedCents / Math.max(1, masterAccount.balanceCents)) * 100
  );

  const navItems: { key: TabKey; label: string; icon: React.ReactNode; badge?: string }[] = [
    { key: "overview", label: "Overview & Master FBO", icon: <Activity className="h-4 w-4" /> },
    {
      key: "subledgers",
      label: "Subledger Hierarchy",
      icon: <Layers className="h-4 w-4" />,
      badge: String(data.subledgers.length),
    },
    {
      key: "payouts",
      label: "Multi-Rail Payouts",
      icon: <Zap className="h-4 w-4" />,
      badge: String(data.payments.length),
    },
    {
      key: "webhooks",
      label: "Webhook Inspector",
      icon: <Webhook className="h-4 w-4" />,
      badge: String(data.webhookEvents.length),
    },
    { key: "sdk", label: "SDK Code Explorer", icon: <Code2 className="h-4 w-4" /> },
  ];

  return (
    <div className="min-h-screen flex flex-col">
      {/* Top Executive Header */}
      <header className="sticky top-0 z-30 border-b border-[#E6E8EA] bg-white/95 backdrop-blur">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="flex h-16 items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-[#1470CC] to-[#065F9A] text-white shadow-sm">
                <Building2 className="h-5 w-5" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-display text-base font-bold tracking-tight text-slate-900">
                    Cross River COS Kit
                  </span>
                  <span className="hidden sm:inline-flex items-center gap-1.5 rounded-full bg-[#064E3B]/10 px-2.5 py-0.5 text-[11px] font-semibold text-[#064E3B]">
                    <span className="h-1.5 w-1.5 rounded-full bg-[#00F996]" />
                    {data.environment === "simulator" ? "COS Sandbox Simulator" : data.environment}
                  </span>
                </div>
                <p className="text-xs text-slate-500 hidden sm:block">
                  Real-Time FBO Subledgers &amp; Multi-Rail Instant Payouts • Powered by TypeScript &amp; Python SDKs
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={refreshData}
                disabled={refreshing}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#E6E8EA] bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? "animate-spin" : ""}`} />
                Sync
              </button>
              <button
                type="button"
                onClick={() => setModalOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#1470CC] px-3.5 py-2 text-xs font-semibold text-white shadow-sm hover:bg-[#065F9A] transition"
              >
                <Plus className="h-3.5 w-3.5" />
                New Subledger
              </button>
            </div>
          </div>

          {/* Tab Navigation */}
          <nav className="flex items-center gap-1 overflow-x-auto pb-px -mb-px">
            {navItems.map((item) => {
              const active = activeTab === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => setActiveTab(item.key)}
                  className={`inline-flex items-center gap-2 whitespace-nowrap border-b-2 px-3.5 py-3 text-sm font-medium transition ${
                    active
                      ? "border-[#1470CC] text-[#1470CC]"
                      : "border-transparent text-slate-600 hover:text-slate-900 hover:border-slate-300"
                  }`}
                >
                  {item.icon}
                  {item.label}
                  {item.badge && (
                    <span
                      className={`rounded-full px-2 py-0.5 text-[11px] font-semibold tabular-nums ${
                        active
                          ? "bg-[#1470CC]/10 text-[#1470CC]"
                          : "bg-slate-100 text-slate-600"
                      }`}
                    >
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>
      </header>

      {/* Toast Notification */}
      {toast && (
        <div className="fixed bottom-5 right-5 z-50 max-w-md">
          <div
            className={`flex items-center gap-2.5 rounded-2xl px-4 py-3 text-sm font-medium shadow-xl border ${
              toast.kind === "success"
                ? "bg-[#064E3B] text-white border-[#00F996]/30"
                : "bg-red-700 text-white border-red-400/30"
            }`}
          >
            {toast.kind === "success" ? (
              <CheckCircle2 className="h-4 w-4 text-[#00F996] shrink-0" />
            ) : (
              <ShieldAlert className="h-4 w-4 text-red-200 shrink-0" />
            )}
            <span>{toast.text}</span>
          </div>
        </div>
      )}

      {/* Main Content */}
      <main className="mx-auto w-full max-w-7xl flex-1 px-4 sm:px-6 lg:px-8 py-8">
        {/* TAB 1: OVERVIEW & MASTER FBO */}
        {activeTab === "overview" && (
          <div className="space-y-8">
            {/* Executive Master FBO Hero Banner */}
            <section className="rounded-3xl bg-gradient-to-br from-[#322A42] via-[#1C3B66] to-[#065F9A] p-7 sm:p-8 text-white shadow-lg">
              <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-6">
                <div className="space-y-2">
                  <div className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1 text-xs font-semibold text-[#00F996]">
                    <ShieldCheck className="h-3.5 w-3.5" />
                    {reconciled ? "Double-Entry Ledger Reconciled • 100.00%" : "Reconciliation Pending"}
                  </div>
                  <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight">
                    {masterAccount.title}
                  </h1>
                  <div className="flex flex-wrap items-center gap-4 text-xs sm:text-sm text-slate-200 font-mono">
                    <span>Master Account: {masterAccount.masterAccountNumber}</span>
                    <span className="text-white/30">|</span>
                    <span>ABA Routing: {masterAccount.routingNumber}</span>
                    <span className="text-white/30">|</span>
                    <span>{data.subledgers.length} Active Subledgers</span>
                  </div>
                </div>

                <div className="flex flex-col sm:items-end">
                  <span className="text-xs font-semibold uppercase tracking-wider text-slate-300">
                    Total Master FBO Balance
                  </span>
                  <span className="mt-1 font-display text-3xl sm:text-4xl font-bold tabular-nums tracking-tight">
                    {fmtUsd(masterAccount.balanceCents)}
                  </span>
                  <div className="mt-3 flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setActiveTab("payouts")}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-[#00F996] px-4 py-2 text-xs font-bold text-[#064E3B] hover:bg-[#00e087] transition"
                    >
                      <Send className="h-3.5 w-3.5" />
                      Send Instant Payout
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveTab("sdk")}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-white/10 px-4 py-2 text-xs font-semibold text-white hover:bg-white/20 transition"
                    >
                      <Code2 className="h-3.5 w-3.5" />
                      Inspect SDK
                    </button>
                  </div>
                </div>
              </div>

              {/* Allocation Progress Bar */}
              <div className="mt-7 pt-5 border-t border-white/15">
                <div className="flex items-center justify-between text-xs text-slate-200 mb-2">
                  <span>Subledger Allocation Ratio ({allocationPct}% allocated across {data.subledgers.length} wallets)</span>
                  <span className="font-mono tabular-nums">
                    {fmtUsd(masterAccount.allocatedCents)} / {fmtUsd(masterAccount.balanceCents)}
                  </span>
                </div>
                <div className="h-2.5 w-full rounded-full bg-white/15 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-[#00F996] to-[#38BDF8] transition-all duration-500"
                    style={{ width: `${allocationPct}%` }}
                  />
                </div>
              </div>
            </section>

            {/* 3 Clean KPI Cards */}
            <section className="grid grid-cols-1 md:grid-cols-3 gap-5">
              <div className="rounded-2xl bg-white border border-[#E6E8EA] p-6 shadow-xs">
                <div className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Allocated to Subledgers
                </div>
                <div className="mt-2 font-display text-2xl font-bold tabular-nums text-slate-900">
                  {fmtUsd(masterAccount.allocatedCents)}
                </div>
                <div className="mt-2 text-xs text-slate-500">
                  Segregated across {data.subledgers.length} seller &amp; creator subaccounts
                </div>
              </div>

              <div className="rounded-2xl bg-white border border-[#E6E8EA] p-6 shadow-xs">
                <div className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Unallocated FBO Reserve
                </div>
                <div className="mt-2 font-display text-2xl font-bold tabular-nums text-[#065F9A]">
                  {fmtUsd(masterAccount.unallocatedCents)}
                </div>
                <div className="mt-2 text-xs text-slate-500">
                  Ready for instant subledger provisioning &amp; funding
                </div>
              </div>

              <div className="rounded-2xl bg-white border border-[#E6E8EA] p-6 shadow-xs">
                <div className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Multi-Rail Payout Volume
                </div>
                <div className="mt-2 font-display text-2xl font-bold tabular-nums text-[#064E3B]">
                  {fmtUsd(data.payments.reduce((s, p) => s + p.amountCents, 0))}
                </div>
                <div className="mt-2 text-xs text-slate-500">
                  {data.payments.length} payouts • {data.webhookEvents.length} signed webhooks delivered
                </div>
              </div>
            </section>

            {/* Rail Status Pills */}
            <section className="rounded-2xl bg-white border border-[#E6E8EA] p-6 shadow-xs">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                <div>
                  <h2 className="font-display text-base font-semibold text-slate-900">
                    Connected Cross River Payment Rails
                  </h2>
                  <p className="text-xs text-slate-500">
                    Live rail operational health and settlement SLA across COS payment networks
                  </p>
                </div>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-[#064E3B]/10 px-3 py-1 text-xs font-semibold text-[#064E3B]">
                  <span className="h-2 w-2 rounded-full bg-[#00F996]" />
                  All 6 Rails Operational
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
                {(Object.keys(RAIL_INFO) as PaymentRail[]).map((r) => {
                  const meta = RAIL_INFO[r];
                  return (
                    <div
                      key={r}
                      className="rounded-xl border border-[#E6E8EA] bg-[#F5F8FA] p-3.5 flex flex-col justify-between"
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-slate-900">{meta.short}</span>
                        <span className="h-2 w-2 rounded-full bg-[#00F996] ring-2 ring-[#064E3B]/15" />
                      </div>
                      <div className="mt-2 text-[11px] text-slate-600">{meta.speed}</div>
                      <div className="mt-1 text-[11px] font-mono text-slate-500">Fee: {meta.fee}</div>
                    </div>
                  );
                })}
              </div>
            </section>

            {/* Two-Column Breakdown: Volume by Rail + Recent Payouts */}
            <section className="grid grid-cols-1 lg:grid-cols-5 gap-6">
              <div className="lg:col-span-2 rounded-2xl bg-white border border-[#E6E8EA] p-6 shadow-xs">
                <h2 className="font-display text-base font-semibold text-slate-900">
                  Payout Volume by Rail
                </h2>
                <p className="text-xs text-slate-500 mb-5">
                  Real-time settlement distribution across COS rails
                </p>

                <div className="space-y-4">
                  {(Object.keys(RAIL_INFO) as PaymentRail[]).map((r) => {
                    const stats = railVolume.totals[r];
                    const pct = Math.round((stats.cents / railVolume.maxCents) * 100);
                    return (
                      <div key={r}>
                        <div className="flex items-center justify-between text-xs mb-1.5">
                          <span className="font-semibold text-slate-800">
                            {RAIL_INFO[r].short}
                            <span className="ml-1.5 font-normal text-slate-400">
                              ({stats.count})
                            </span>
                          </span>
                          <span className="font-mono font-semibold tabular-nums text-slate-700">
                            {fmtUsd(stats.cents)}
                          </span>
                        </div>
                        <div className="h-2.5 w-full rounded-full bg-[#F5F8FA] overflow-hidden">
                          <div
                            className="h-full rounded-full transition-all duration-500"
                            style={{
                              width: `${Math.max(stats.cents > 0 ? 6 : 0, pct)}%`,
                              backgroundColor: RAIL_INFO[r].color,
                            }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="lg:col-span-3 rounded-2xl bg-white border border-[#E6E8EA] p-6 shadow-xs">
                <div className="flex items-center justify-between mb-4">
                  <div>
                    <h2 className="font-display text-base font-semibold text-slate-900">
                      Recent Multi-Rail Payouts
                    </h2>
                    <p className="text-xs text-slate-500">
                      Live COS payment feed with idempotency &amp; settlement status
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveTab("payouts")}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-[#1470CC] hover:text-[#065F9A]"
                  >
                    New Payout <ArrowUpRight className="h-3.5 w-3.5" />
                  </button>
                </div>

                <div className="divide-y divide-[#E6E8EA]">
                  {data.payments.slice(0, 6).map((p) => (
                    <div key={p.id} className="py-3.5 flex items-center justify-between gap-4">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-semibold text-slate-900 truncate">
                            {p.destination.recipientName}
                          </span>
                          <span className="rounded-md bg-[#1470CC]/10 px-2 py-0.5 text-[10px] font-bold text-[#1470CC]">
                            {RAIL_INFO[p.rail].short}
                          </span>
                        </div>
                        <div className="mt-0.5 text-xs text-slate-500 font-mono truncate">
                          {p.id} • Acct #{p.sourceAccountNumber} • {fmtTime(p.createdAt)}
                        </div>
                      </div>

                      <div className="text-right shrink-0">
                        <div className="text-sm font-bold tabular-nums text-slate-900">
                          {fmtUsd(p.amountCents)}
                        </div>
                        <span
                          className={`inline-flex items-center gap-1 text-[11px] font-semibold ${
                            p.status === "settled" ? "text-[#064E3B]" : "text-amber-700"
                          }`}
                        >
                          <span
                            className={`h-1.5 w-1.5 rounded-full ${
                              p.status === "settled" ? "bg-[#00F996]" : "bg-amber-400"
                            }`}
                          />
                          {p.status}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </section>
          </div>
        )}

        {/* TAB 2: SUBLEDGER HIERARCHY */}
        {activeTab === "subledgers" && (
          <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h2 className="font-display text-xl font-bold text-slate-900">
                  FBO Subledger Hierarchy
                </h2>
                <p className="text-sm text-slate-500">
                  Virtual subaccounts segregated in real time under Master FBO #{masterAccount.masterAccountNumber}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(true)}
                className="inline-flex items-center gap-2 rounded-xl bg-[#1470CC] px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-[#065F9A] transition"
              >
                <Plus className="h-4 w-4" />
                Create Subledger
              </button>
            </div>

            {/* Master FBO Root Node */}
            <div className="rounded-2xl border-2 border-[#1470CC]/30 bg-white p-5 shadow-xs">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-center gap-3.5">
                  <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#322A42] text-[#00F996]">
                    <Building2 className="h-5 w-5" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-display text-base font-bold text-slate-900">
                        {masterAccount.title}
                      </span>
                      <span className="rounded-full bg-[#1470CC]/10 px-2.5 py-0.5 text-[11px] font-semibold text-[#1470CC]">
                        ROOT FBO
                      </span>
                    </div>
                    <div className="text-xs text-slate-500 font-mono mt-0.5">
                      Master #{masterAccount.masterAccountNumber} • ABA {masterAccount.routingNumber} • Unallocated Reserve: {fmtUsd(masterAccount.unallocatedCents)}
                    </div>
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-xs uppercase tracking-wider text-slate-500 font-semibold">
                    Total FBO Balance
                  </div>
                  <div className="font-display text-2xl font-bold tabular-nums text-slate-900">
                    {fmtUsd(masterAccount.balanceCents)}
                  </div>
                </div>
              </div>
            </div>

            {/* Tree Connector & Subledger Cards */}
            <div className="pl-4 sm:pl-8 border-l-2 border-[#1470CC]/25 space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {data.subledgers.map((sub) => (
                  <div
                    key={sub.id}
                    className="rounded-2xl bg-white border border-[#E6E8EA] p-5 shadow-xs hover:border-[#1470CC]/40 transition"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-display text-base font-semibold text-slate-900">
                            {sub.title}
                          </span>
                        </div>
                        <div className="text-xs text-slate-500 mt-0.5">{sub.ownerName}</div>
                      </div>
                      <span className="rounded-full bg-[#064E3B]/10 px-2.5 py-0.5 text-[11px] font-semibold capitalize text-[#064E3B]">
                        {sub.ownerRole}
                      </span>
                    </div>

                    <div className="mt-4 grid grid-cols-2 gap-3 rounded-xl bg-[#F5F8FA] p-3.5 text-xs">
                      <div>
                        <span className="text-slate-500 block">Virtual Account #</span>
                        <span className="font-mono font-semibold text-slate-800">
                          {sub.accountNumber}
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-500 block">ABA Routing</span>
                        <span className="font-mono font-semibold text-slate-800">
                          {sub.routingNumber}
                        </span>
                      </div>
                    </div>

                    <div className="mt-4 flex items-center justify-between pt-3 border-t border-[#E6E8EA]">
                      <div>
                        <div className="text-[11px] uppercase tracking-wider text-slate-500 font-semibold">
                          Available Balance
                        </div>
                        <div className="font-display text-xl font-bold tabular-nums text-slate-900">
                          {fmtUsd(sub.availableBalanceCents)}
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleQuickFund(sub.id, sub.title)}
                          className="rounded-xl border border-[#E6E8EA] bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition"
                        >
                          + Fund $10k
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setSourceSubledgerId(sub.id);
                            setActiveTab("payouts");
                          }}
                          className="rounded-xl bg-[#1470CC]/10 px-3 py-1.5 text-xs font-semibold text-[#1470CC] hover:bg-[#1470CC] hover:text-white transition"
                        >
                          Payout
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* TAB 3: MULTI-RAIL INSTANT PAYOUTS */}
        {activeTab === "payouts" && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Payout Composer */}
            <div className="lg:col-span-5 rounded-2xl bg-white border border-[#E6E8EA] p-6 shadow-xs">
              <div className="flex items-center gap-2.5 mb-5">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#1470CC]/10 text-[#1470CC]">
                  <Zap className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="font-display text-base font-bold text-slate-900">
                    Multi-Rail Payout Composer
                  </h2>
                  <p className="text-xs text-slate-500">
                    Executes <code className="font-mono">cos.payments.create()</code> live
                  </p>
                </div>
              </div>

              <form onSubmit={handleExecutePayout} className="space-y-4">
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1.5">
                    Source Subledger
                  </label>
                  <select
                    value={sourceSubledgerId}
                    onChange={(e) => setSourceSubledgerId(e.target.value)}
                    className="w-full rounded-xl border border-[#E6E8EA] bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-[#1470CC] focus:outline-none focus:ring-2 focus:ring-[#1470CC]/20"
                  >
                    {data.subledgers.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.title} ({fmtUsd(s.availableBalanceCents)})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1.5">
                    Payment Rail
                  </label>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                    {(Object.keys(RAIL_INFO) as PaymentRail[]).map((r) => {
                      const active = rail === r;
                      return (
                        <button
                          key={r}
                          type="button"
                          onClick={() => setRail(r)}
                          className={`rounded-xl border p-2.5 text-left transition ${
                            active
                              ? "border-[#1470CC] bg-[#1470CC]/5 ring-1 ring-[#1470CC]"
                              : "border-[#E6E8EA] bg-white hover:border-slate-300"
                          }`}
                        >
                          <div className="text-xs font-bold text-slate-900">{RAIL_INFO[r].short}</div>
                          <div className="text-[10px] text-slate-500 mt-0.5">{RAIL_INFO[r].speed}</div>
                          <div className="text-[10px] font-mono text-[#065F9A] mt-0.5">
                            Fee {RAIL_INFO[r].fee}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1.5">
                      Amount (USD)
                    </label>
                    <div className="relative">
                      <span className="absolute left-3.5 top-2.5 text-sm text-slate-400">$</span>
                      <input
                        type="number"
                        min="1"
                        step="0.01"
                        required
                        value={amountDollars}
                        onChange={(e) => setAmountDollars(e.target.value)}
                        className="w-full rounded-xl border border-[#E6E8EA] pl-7 pr-3.5 py-2.5 text-sm font-semibold tabular-nums text-slate-900 focus:border-[#1470CC] focus:outline-none focus:ring-2 focus:ring-[#1470CC]/20"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1.5">
                      Recipient Name
                    </label>
                    <input
                      type="text"
                      required
                      value={recipientName}
                      onChange={(e) => setRecipientName(e.target.value)}
                      className="w-full rounded-xl border border-[#E6E8EA] px-3.5 py-2.5 text-sm text-slate-900 focus:border-[#1470CC] focus:outline-none focus:ring-2 focus:ring-[#1470CC]/20"
                    />
                  </div>
                </div>

                {rail === "STABLECOIN" ? (
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div className="sm:col-span-2">
                      <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1.5">
                        Destination Wallet Address
                      </label>
                      <input
                        type="text"
                        required
                        value={walletAddress}
                        onChange={(e) => setWalletAddress(e.target.value)}
                        className="w-full rounded-xl border border-[#E6E8EA] px-3 py-2.5 text-xs font-mono text-slate-900 focus:border-[#1470CC] focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1.5">
                        Asset
                      </label>
                      <select
                        value={stablecoinAsset}
                        onChange={(e) =>
                          setStablecoinAsset(e.target.value as "RLUSD" | "USDC" | "PYUSD")
                        }
                        className="w-full rounded-xl border border-[#E6E8EA] px-3 py-2.5 text-sm text-slate-900"
                      >
                        <option value="RLUSD">RLUSD (XRPL)</option>
                        <option value="USDC">USDC (Base)</option>
                        <option value="PYUSD">PYUSD</option>
                      </select>
                    </div>
                  </div>
                ) : (
                  <div className="grid grid-cols-2 gap-3.5">
                    <div>
                      <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1.5">
                        Destination Routing #
                      </label>
                      <input
                        type="text"
                        required
                        value={routingNumber}
                        onChange={(e) => setRoutingNumber(e.target.value)}
                        className="w-full rounded-xl border border-[#E6E8EA] px-3.5 py-2.5 text-sm font-mono text-slate-900 focus:border-[#1470CC] focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1.5">
                        Destination Account #
                      </label>
                      <input
                        type="text"
                        required
                        value={accountNumber}
                        onChange={(e) => setAccountNumber(e.target.value)}
                        className="w-full rounded-xl border border-[#E6E8EA] px-3.5 py-2.5 text-sm font-mono text-slate-900 focus:border-[#1470CC] focus:outline-none"
                      />
                    </div>
                  </div>
                )}

                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1.5">
                    Remittance Data (Max 140 chars)
                  </label>
                  <input
                    type="text"
                    maxLength={140}
                    value={remittanceData}
                    onChange={(e) => setRemittanceData(e.target.value)}
                    className="w-full rounded-xl border border-[#E6E8EA] px-3.5 py-2.5 text-sm text-slate-900 focus:border-[#1470CC] focus:outline-none"
                  />
                </div>

                <div className="rounded-xl bg-[#F5F8FA] border border-[#E6E8EA] p-3">
                  <div className="flex items-center justify-between">
                    <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                      <Lock className="h-3 w-3 text-[#1470CC]" />
                      Idempotency-Key Header
                    </span>
                    <button
                      type="button"
                      onClick={() => setIdempotencyKey(generateIdempotencyKey())}
                      className="text-[11px] font-semibold text-[#1470CC] hover:underline"
                    >
                      Regenerate
                    </button>
                  </div>
                  <div className="mt-1 font-mono text-xs text-slate-700 break-all">
                    {idempotencyKey}
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={sendingPayout}
                  className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[#1470CC] px-5 py-3 text-sm font-semibold text-white shadow-sm hover:bg-[#065F9A] disabled:opacity-60 transition"
                >
                  <Send className="h-4 w-4" />
                  {sendingPayout
                    ? "Executing via COS SDK..."
                    : `Execute ${RAIL_INFO[rail].short} Payout`}
                </button>
              </form>
            </div>

            {/* Live Payouts Feed */}
            <div className="lg:col-span-7 rounded-2xl bg-white border border-[#E6E8EA] p-6 shadow-xs">
              <div className="flex items-center justify-between mb-4">
                <div>
                  <h2 className="font-display text-base font-bold text-slate-900">
                    Live Payout Ledger ({data.payments.length})
                  </h2>
                  <p className="text-xs text-slate-500">
                    Every payout debits the source subledger, updates Master FBO, and signs a COS webhook
                  </p>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-[#E6E8EA] text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                      <th className="pb-3 pr-4">Recipient &amp; Reference</th>
                      <th className="pb-3 pr-4">Rail</th>
                      <th className="pb-3 pr-4">Settlement</th>
                      <th className="pb-3 text-right">Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E6E8EA]">
                    {data.payments.map((p) => (
                      <tr key={p.id} className="hover:bg-[#F5F8FA]/70 transition">
                        <td className="py-3.5 pr-4">
                          <div className="font-semibold text-slate-900">
                            {p.destination.recipientName}
                          </div>
                          <div className="text-xs text-slate-500 font-mono">
                            {p.id} • {p.remittanceData ?? "COS payout"}
                          </div>
                        </td>
                        <td className="py-3.5 pr-4">
                          <span className="inline-flex items-center rounded-lg bg-[#1470CC]/10 px-2.5 py-1 text-xs font-bold text-[#1470CC]">
                            {RAIL_INFO[p.rail].short}
                          </span>
                        </td>
                        <td className="py-3.5 pr-4">
                          <span
                            className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                              p.status === "settled"
                                ? "bg-[#064E3B]/10 text-[#064E3B]"
                                : "bg-amber-100 text-amber-800"
                            }`}
                          >
                            <span
                              className={`h-1.5 w-1.5 rounded-full ${
                                p.status === "settled" ? "bg-[#00F996]" : "bg-amber-500"
                              }`}
                            />
                            {p.status}
                          </span>
                          <div className="text-[11px] text-slate-400 mt-0.5">
                            {p.estimatedSettlement}
                          </div>
                        </td>
                        <td className="py-3.5 text-right">
                          <div className="font-bold tabular-nums text-slate-900">
                            {fmtUsd(p.amountCents)}
                          </div>
                          <div className="text-[11px] text-slate-400 tabular-nums">
                            Fee {fmtUsd(p.feeCents)}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* TAB 4: WEBHOOK PLAYGROUND & INSPECTOR */}
        {activeTab === "webhooks" && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-5 rounded-2xl bg-white border border-[#E6E8EA] p-5 shadow-xs">
              <div className="flex items-center justify-between mb-4">
                <div>
                  <h2 className="font-display text-base font-bold text-slate-900">
                    Signed Webhook Stream
                  </h2>
                  <p className="text-xs text-slate-500">
                    HMAC-SHA256 <code className="font-mono">cos-signature</code> events
                  </p>
                </div>
                <span className="rounded-full bg-[#064E3B]/10 px-2.5 py-0.5 text-xs font-semibold text-[#064E3B]">
                  {data.webhookEvents.length} events
                </span>
              </div>

              <div className="space-y-2 max-h-[560px] overflow-y-auto pr-1">
                {data.webhookEvents.map((evt) => {
                  const selected = selectedEvent?.id === evt.id;
                  return (
                    <button
                      key={`${evt.id}-${evt.deliveryId}`}
                      type="button"
                      onClick={() => {
                        setSelectedEventId(evt.id);
                        setVerifyResult(null);
                      }}
                      className={`w-full text-left rounded-xl border p-3.5 transition ${
                        selected
                          ? "border-[#1470CC] bg-[#1470CC]/5 shadow-xs"
                          : "border-[#E6E8EA] bg-white hover:border-slate-300"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-xs font-bold text-slate-900 truncate">
                          {evt.eventType}
                        </span>
                        <span className="inline-flex items-center gap-1 rounded-full bg-[#064E3B]/10 px-2 py-0.5 text-[10px] font-semibold text-[#064E3B] shrink-0">
                          <ShieldCheck className="h-3 w-3" />
                          Verified
                        </span>
                      </div>
                      <div className="mt-1 flex items-center justify-between text-[11px] text-slate-500 font-mono">
                        <span>{evt.deliveryId}</span>
                        <span>{fmtTime(evt.createdAt)}</span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="lg:col-span-7 space-y-4">
              {selectedEvent ? (
                <div className="rounded-2xl bg-white border border-[#E6E8EA] p-6 shadow-xs space-y-5">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-sm font-bold text-slate-900">
                          {selectedEvent.eventType}
                        </span>
                        <span className="inline-flex items-center gap-1 rounded-full bg-[#064E3B]/10 px-2.5 py-0.5 text-xs font-semibold text-[#064E3B]">
                          <ShieldCheck className="h-3.5 w-3.5" />
                          HMAC-SHA256 Valid
                        </span>
                      </div>
                      <div className="text-xs text-slate-500 font-mono mt-1">
                        Event: {selectedEvent.id} • Delivery: {selectedEvent.deliveryId}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleVerifyWebhook(selectedEvent, false)}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-[#064E3B] px-3 py-2 text-xs font-semibold text-white hover:bg-[#053e2f] transition"
                      >
                        <ShieldCheck className="h-3.5 w-3.5 text-[#00F996]" />
                        Verify Signature
                      </button>
                      <button
                        type="button"
                        onClick={() => handleVerifyWebhook(selectedEvent, true)}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-[#E6E8EA] px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition"
                      >
                        <ShieldAlert className="h-3.5 w-3.5 text-amber-600" />
                        Test Tampered Body
                      </button>
                      <button
                        type="button"
                        disabled={replayingId === selectedEvent.id}
                        onClick={() => handleReplayWebhook(selectedEvent.id)}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-[#1470CC] px-3 py-2 text-xs font-semibold text-white hover:bg-[#065F9A] transition"
                      >
                        <RefreshCw
                          className={`h-3.5 w-3.5 ${
                            replayingId === selectedEvent.id ? "animate-spin" : ""
                          }`}
                        />
                        Replay Event
                      </button>
                    </div>
                  </div>

                  {verifyResult && verifyResult.checkedId === selectedEvent.id && (
                    <div
                      className={`rounded-xl p-3.5 text-xs font-medium flex items-center gap-2.5 border ${
                        verifyResult.verified
                          ? "bg-[#064E3B]/10 border-[#064E3B]/20 text-[#064E3B]"
                          : "bg-red-50 border-red-200 text-red-700"
                      }`}
                    >
                      {verifyResult.verified ? (
                        <>
                          <CheckCircle2 className="h-4 w-4 shrink-0" />
                          <span>
                            SDK <code className="font-mono">verifyWebhookSignature()</code> passed
                            timing-safe HMAC-SHA256 &amp; replay-window verification.
                          </span>
                        </>
                      ) : (
                        <>
                          <ShieldAlert className="h-4 w-4 shrink-0" />
                          <span>
                            {verifyResult.tampered
                              ? "Tamper test succeeded! SDK rejected modified body: "
                              : "Verification failed: "}
                            {verifyResult.error}
                          </span>
                        </>
                      )}
                    </div>
                  )}

                  <div>
                    <div className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-1.5">
                      cos-signature Header
                    </div>
                    <div className="rounded-xl bg-[#F5F8FA] border border-[#E6E8EA] p-3 font-mono text-xs text-slate-700 break-all">
                      {selectedEvent.signature}
                    </div>
                  </div>

                  <div>
                    <div className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-1.5">
                      Raw JSON Event Payload
                    </div>
                    <pre className="rounded-2xl bg-[#322A42] p-5 text-xs font-mono text-slate-100 overflow-x-auto leading-relaxed">
                      <code>{JSON.stringify(JSON.parse(selectedEvent.rawBody), null, 2)}</code>
                    </pre>
                  </div>
                </div>
              ) : (
                <div className="rounded-2xl bg-white border border-[#E6E8EA] p-10 text-center text-sm text-slate-500">
                  Select a webhook event to inspect its signature and payload.
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 5: SDK CODE EXPLORER */}
        {activeTab === "sdk" && (
          <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h2 className="font-display text-xl font-bold text-slate-900">
                  TypeScript &amp; Python SDK Explorer
                </h2>
                <p className="text-sm text-slate-500">
                  Drop-in code examples matching the exact COS calls running in this dashboard
                </p>
              </div>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-[#1470CC]/10 px-3 py-1 text-xs font-semibold text-[#1470CC]">
                <Sparkles className="h-3.5 w-3.5" />
                Feature-Parity Dual SDKs
              </span>
            </div>

            <SdkCodeExplorer />
          </div>
        )}
      </main>

      <CreateSubledgerModal
        open={modalOpen}
        masterAccountNumber={masterAccount.masterAccountNumber}
        unallocatedCents={masterAccount.unallocatedCents}
        onClose={() => setModalOpen(false)}
        onCreated={async () => {
          await refreshData();
          showToast("success", "Provisioned new COS subledger and emitted Core.SubAccount.Opened webhook");
        }}
      />
    </div>
  );
}
