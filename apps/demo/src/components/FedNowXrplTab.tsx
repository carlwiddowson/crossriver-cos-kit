"use client";

import { useMemo, useState } from "react";
import {
  ArrowRight,
  Check,
  CheckCircle2,
  Copy,
  Globe,
  Lock,
  RefreshCw,
  Send,
  ShieldCheck,
  Zap,
} from "lucide-react";
import type {
  CrossBorderCorridor,
  CrossBorderSettlement,
  FedNowFundingMode,
  Subledger,
} from "crossriver-cos-sdk";

const FEDNOW_MAX_AMOUNT_CENTS = 1_000_000_000;

interface FedNowXrplTabProps {
  subledgers: Subledger[];
  settlements: CrossBorderSettlement[];
  masterAccountNumber: string;
  routingNumber: string;
  onRefresh: () => Promise<void>;
  onToast: (kind: "success" | "error", text: string) => void;
  onOpenWebhooks: () => void;
}

const CORRIDORS: {
  key: CrossBorderCorridor;
  label: string;
  route: string;
  defaultRecipient: string;
  defaultAddress: string;
  defaultTag: string;
  defaultNote: string;
}[] = [
  {
    key: "US_SG",
    label: "US → SG",
    route: "New York → Singapore",
    defaultRecipient: "Straits Precision Pte Ltd (Singapore)",
    defaultAddress: "rPT1Sjq2YGrBMTttX4GZHjKu9dyfzbpAYe",
    defaultTag: "8841",
    defaultNote: "SG supplier invoice settlement • FedNow -> XRPL RLUSD",
  },
  {
    key: "US_UK",
    label: "US → UK",
    route: "New York → London",
    defaultRecipient: "Thames Metals Clearing Ltd (London)",
    defaultAddress: "rHb9CJAWyB4rj91VRWn96DkukG4bwdtyTh",
    defaultTag: "44012",
    defaultNote: "UK wholesale commodity escrow • Wayspan",
  },
  {
    key: "US_EU",
    label: "US → EU",
    route: "New York → Frankfurt",
    defaultRecipient: "NordVault Treasury GmbH (Frankfurt)",
    defaultAddress: "rN7n7otQDd6FczFgLdSqtcsAUxDkw6fzRH",
    defaultTag: "10209",
    defaultNote: "EU MiCA treasury liquidity sweep • RLUSD",
  },
  {
    key: "US_MX",
    label: "US → MX",
    route: "New York → Mexico City",
    defaultRecipient: "Azteca Industrial Supply SA de CV",
    defaultAddress: "rLHzPsX6oXkzU2qL12kHCH8G8cnZv1rBJh",
    defaultTag: "55201",
    defaultNote: "Nearshore manufacturing invoice • FedNow -> XRPL",
  },
];

function cn(...parts: (string | false | null | undefined)[]): string {
  return parts.filter(Boolean).join(" ");
}

function fmtUsd(cents: number): string {
  return (cents / 100).toLocaleString("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 2,
  });
}

function fmtDateTime(iso: string): string {
  return new Date(iso).toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

function makeIdempotencyKey(): string {
  const rand = Math.random().toString(36).slice(2, 10);
  return "idem_fn_xrpl_" + Date.now().toString(36) + "_" + rand;
}

export function FedNowXrplTab({
  subledgers,
  settlements,
  masterAccountNumber,
  routingNumber,
  onRefresh,
  onToast,
  onOpenWebhooks,
}: FedNowXrplTabProps) {
  const [selectedId, setSelectedId] = useState<string>(settlements[0]?.id ?? "");
  const [activeStage, setActiveStage] = useState<number>(3);
  const [copiedField, setCopiedField] = useState<string | null>(null);

  const [corridor, setCorridor] = useState<CrossBorderCorridor>("US_SG");
  const [fundingMode, setFundingMode] = useState<FedNowFundingMode>("PACS_008");
  const [sourceSubledgerId, setSourceSubledgerId] = useState<string>(subledgers[0]?.id ?? "");
  const [amountDollars, setAmountDollars] = useState<string>("50000.00");
  const [recipientName, setRecipientName] = useState<string>(CORRIDORS[0].defaultRecipient);
  const [destinationAddress, setDestinationAddress] = useState<string>(CORRIDORS[0].defaultAddress);
  const [destinationTag, setDestinationTag] = useState<string>(CORRIDORS[0].defaultTag);
  const [escrowEnabled, setEscrowEnabled] = useState<boolean>(false);
  const [remittanceData, setRemittanceData] = useState<string>(CORRIDORS[0].defaultNote);
  const [idempotencyKey, setIdempotencyKey] = useState<string>(() => makeIdempotencyKey());
  const [submitting, setSubmitting] = useState<boolean>(false);

  const selected = useMemo(
    () => settlements.find((s) => s.id === selectedId) ?? settlements[0] ?? null,
    [settlements, selectedId]
  );

  const activeSubledger = useMemo(
    () => subledgers.find((s) => s.id === sourceSubledgerId) ?? subledgers[0] ?? null,
    [subledgers, sourceSubledgerId]
  );

  const amountCents = Math.round((Number(amountDollars) || 0) * 100);
  const exceedsFedNowLimit = amountCents > FEDNOW_MAX_AMOUNT_CENTS;
  const limitPct = Math.min(100, Math.max(0, (amountCents / FEDNOW_MAX_AMOUNT_CENTS) * 100));
  const addressValid = /^r[1-9A-HJ-NP-Za-km-z]{24,34}$/.test(destinationAddress.trim());
  const insufficientBalance = activeSubledger
    ? amountCents + 6 > activeSubledger.availableBalanceCents
    : false;

  const totalVolumeCents = useMemo(
    () => settlements.reduce((sum, s) => sum + s.amountCents, 0),
    [settlements]
  );
  const avgSettlementMs = useMemo(() => {
    if (settlements.length === 0) return 0;
    return Math.round(
      settlements.reduce((sum, s) => sum + s.totalSettlementMs, 0) / settlements.length
    );
  }, [settlements]);

  function handleSelectCorridor(next: CrossBorderCorridor) {
    setCorridor(next);
    const preset = CORRIDORS.find((c) => c.key === next);
    if (preset) {
      setRecipientName(preset.defaultRecipient);
      setDestinationAddress(preset.defaultAddress);
      setDestinationTag(preset.defaultTag);
      setRemittanceData(preset.defaultNote);
      setEscrowEnabled(next === "US_UK");
    }
  }

  async function handleCopy(label: string, value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedField(label);
      setTimeout(() => setCopiedField(null), 1600);
    } catch {
      // ignore clipboard errors
    }
  }

  async function handleExecute(e: React.FormEvent) {
    e.preventDefault();
    if (exceedsFedNowLimit) {
      onToast("error", "Amount exceeds FedNow $10,000,000.00 network limit");
      return;
    }
    if (!addressValid) {
      onToast("error", "Destination must be a valid XRPL r-address");
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/demo/cross-border", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sourceSubledgerId: activeSubledger?.id ?? sourceSubledgerId,
          corridor,
          fundingMode,
          amountCents,
          recipientName: recipientName.trim(),
          destinationAddress: destinationAddress.trim(),
          destinationTag: destinationTag.trim() ? Number(destinationTag.trim()) : undefined,
          escrowEnabled,
          remittanceData: remittanceData.trim() || undefined,
          idempotencyKey,
        }),
      });
      const payload = await res.json();
      if (!res.ok) {
        throw new Error(payload.message ?? "Cross-border settlement failed");
      }

      await onRefresh();
      if (payload.id) {
        setSelectedId(payload.id);
        setActiveStage(3);
      }
      setIdempotencyKey(makeIdempotencyKey());
      onToast(
        "success",
        "FedNow <-> XRPL RLUSD (" +
          corridor.replace("_", "→") +
          ") settled " +
          fmtUsd(amountCents) +
          " in " +
          payload.totalSettlementMs +
          "ms — UETR & tx_hash bound"
      );
    } catch (err) {
      onToast("error", err instanceof Error ? err.message : "Cross-border settlement failed");
    } finally {
      setSubmitting(false);
    }
  }

  const stages = useMemo(() => {
    if (!selected) return [];
    return [
      {
        code: "01",
        label: "FEDNOW (" + selected.leg1FedNow.messageType + ")",
        sub: selected.leg1FedNow.fundingMode === "PAIN_013_RFP" ? "RFP + INSTANT USD" : "INSTANT USD",
        title: "US Domestic Leg Settled on FedNow",
        detail:
          selected.leg1FedNow.senderBankName +
          " (" +
          selected.leg1FedNow.senderRoutingNumber +
          ") · Fee $" +
          selected.leg1FedNow.networkFeeUsd,
        proofLabel: "FEDNOW UETR",
        proofValue: selected.uetr,
        time: fmtDateTime(selected.leg1FedNow.settledAt),
      },
      {
        code: "02",
        label: "COS FBO SUBLEDGER",
        sub: selected.leg1FedNow.subledgerAccountNumber,
        title: "Cross River Master FBO Reconciled",
        detail:
          "Master FBO " +
          masterAccountNumber +
          " · Subledger " +
          selected.sourceSubledgerId +
          " debited " +
          fmtUsd(selected.amountCents),
        proofLabel: "FEDNOW MSG ID",
        proofValue: selected.leg1FedNow.fednowMessageId,
        time: fmtDateTime(selected.leg1FedNow.settledAt),
      },
      {
        code: "03",
        label: "RLUSD ROUTE",
        sub: selected.leg2Xrpl.escrowEnabled ? "XRPL ESCROW LOCK" : "1:1 RLUSD ISSUE",
        title: selected.leg2Xrpl.escrowEnabled
          ? "RLUSD Locked in Delivery-Verified XRPL Escrow"
          : "COS Bridged USD → RLUSD on XRPL",
        detail:
          "Issuer " + selected.leg2Xrpl.issuer + " · " + selected.leg2Xrpl.amountRlusd + " RLUSD",
        proofLabel: selected.leg2Xrpl.escrowEnabled ? "ESCROW CONDITION" : "CORRIDOR",
        proofValue:
          selected.leg2Xrpl.escrowEnabled && selected.leg2Xrpl.escrowCondition
            ? selected.leg2Xrpl.escrowCondition
            : selected.corridor.replace("_", " → "),
        time: fmtDateTime(selected.leg2Xrpl.settledAt),
      },
      {
        code: "04",
        label: "XRPL FINALITY",
        sub: "LEDGER #" + selected.ledgerIndex.toLocaleString(),
        title: selected.leg2Xrpl.escrowEnabled
          ? "Escrow Finalized on XRPL (~3–5s)"
          : "RLUSD Finality Confirmed on XRPL (~3–5s)",
        detail:
          selected.leg2Xrpl.recipientName +
          " · Network fee " +
          selected.leg2Xrpl.networkFeeDrops +
          " drops (0.00001 XRP)",
        proofLabel: "XRPL TX HASH",
        proofValue: selected.xrplTxHash,
        time: fmtDateTime(selected.leg2Xrpl.settledAt),
      },
    ];
  }, [masterAccountNumber, selected]);

  const currentStage = stages[activeStage] ?? stages[3];

  return (
    <section className="mx-auto max-w-[1380px] px-5 sm:px-8 py-10 space-y-10">
      {/* Section Header */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between border-b border-[#1C2C39] pb-6">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="font-mono text-[11px] uppercase tracking-[0.14em] text-[#8FB7FF]">
              [ 04 / FEDNOW ↔ XRPL CROSS-BORDER ]
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-[2px] border border-[#2563EB]/50 bg-[#2563EB]/15 px-2 py-0.5 font-mono text-[10px] uppercase tracking-[0.1em] text-[#93C5FD]">
              <Globe className="h-3 w-3" />
              JAN 4, 2027 FEDNOW CROSS-BORDER READY
            </span>
          </div>
          <h2 className="mt-2 text-3xl sm:text-4xl font-semibold tracking-[-0.03em] text-white uppercase">
            Two-Leg Instant Settlement.
          </h2>
          <p className="mt-2 max-w-2xl text-sm text-[#99AEBE] leading-relaxed">
            Execute a US domestic <span className="text-white font-medium">FedNow</span> leg (ISO 20022{" "}
            <span className="font-mono text-[#93C5FD]">pacs.008</span> /{" "}
            <span className="font-mono text-[#93C5FD]">pain.013</span>, up to $10M) through a Cross River
            COS FBO subledger and pair it with an international{" "}
            <span className="text-white font-medium">RLUSD on XRPL</span> leg — binding the FedNow{" "}
            <span className="font-mono text-[#93C5FD]">UETR</span> and XRPL{" "}
            <span className="font-mono text-[#93C5FD]">tx_hash</span> into one cryptographic settlement
            receipt.
          </p>
        </div>

        <div className="grid grid-cols-3 gap-2.5 shrink-0">
          <div className="rounded-[4px] border border-[#1C2C39] bg-[#0B151D] px-3.5 py-2.5">
            <div className="font-mono text-[9px] uppercase tracking-[0.12em] text-[#7D95A7]">
              FEDNOW LIMIT
            </div>
            <div className="mt-1 font-mono text-sm font-semibold text-white tabular-nums">
              $10,000,000
            </div>
          </div>
          <div className="rounded-[4px] border border-[#1C2C39] bg-[#0B151D] px-3.5 py-2.5">
            <div className="font-mono text-[9px] uppercase tracking-[0.12em] text-[#7D95A7]">
              CORRIDOR VOL
            </div>
            <div className="mt-1 font-mono text-sm font-semibold text-[#8FB7FF] tabular-nums">
              {fmtUsd(totalVolumeCents)}
            </div>
          </div>
          <div className="rounded-[4px] border border-[#1C2C39] bg-[#0B151D] px-3.5 py-2.5">
            <div className="font-mono text-[9px] uppercase tracking-[0.12em] text-[#7D95A7]">
              AVG FINALITY
            </div>
            <div className="mt-1 font-mono text-sm font-semibold text-white tabular-nums">
              {(avgSettlementMs / 1000).toFixed(2)}s
            </div>
          </div>
        </div>
      </div>

      {/* Interactive 4-Stage Two-Leg Timeline & Unified Receipt Inspector */}
      {selected && (
        <div className="rounded-[4px] border border-[#2E4050] wb-dot-grid overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#1C2C39] bg-[#08121A]/95 px-5 py-3.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-[#8FB7FF]">
                ACTIVE RECEIPT:
              </span>
              <div className="flex flex-wrap items-center gap-1.5">
                {settlements.slice(0, 5).map((s) => {
                  const isSel = s.id === selected.id;
                  return (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => {
                        setSelectedId(s.id);
                        setActiveStage(3);
                      }}
                      className={cn(
                        "rounded-[3px] px-2.5 py-1 font-mono text-[11px] transition-colors",
                        isSel
                          ? "bg-[#2563EB] text-white"
                          : "border border-[#1C2C39] bg-[#0B151D] text-[#99AEBE] hover:border-[#2E4050] hover:text-white"
                      )}
                    >
                      {s.corridor.replace("_", "→")} · {fmtUsd(s.amountCents)}
                    </button>
                  );
                })}
              </div>
            </div>

            <button
              type="button"
              onClick={onOpenWebhooks}
              className="inline-flex items-center gap-1.5 rounded-[3px] border border-[#2E4050] bg-[#101E28] px-3 py-1.5 font-mono text-[10px] uppercase tracking-[0.1em] text-[#93C5FD] hover:border-[#8FB7FF] hover:text-white transition-colors"
            >
              <ShieldCheck className="h-3.5 w-3.5" />
              <span>Inspect Signed Webhooks</span>
              <ArrowRight className="h-3 w-3" />
            </button>
          </div>

          <div className="p-6 space-y-6">
            {/* 4-Stage Node Rail */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {stages.map((st, idx) => {
                const isActive = idx === activeStage;
                const isDone = idx <= activeStage;
                return (
                  <button
                    key={st.code}
                    type="button"
                    onClick={() => setActiveStage(idx)}
                    className={cn(
                      "text-left rounded-[4px] border p-4 transition-all",
                      isActive
                        ? "border-[#2563EB] bg-[#0B151D] wb-node-glow"
                        : isDone
                          ? "border-[#2E4050] bg-[#0B151D]/85 hover:border-[#8FB7FF]/50"
                          : "border-[#1C2C39] bg-[#08121A]/75 hover:border-[#2E4050]"
                    )}
                  >
                    <div className="flex items-center justify-between">
                      <span
                        className={cn(
                          "font-mono text-[11px] font-semibold",
                          isActive ? "text-[#8FB7FF]" : "text-[#7D95A7]"
                        )}
                      >
                        {st.code}
                      </span>
                      <span
                        className={cn(
                          "inline-flex items-center gap-1 rounded-[2px] px-1.5 py-0.5 font-mono text-[9px] uppercase tracking-[0.08em]",
                          isActive
                            ? "bg-[#2563EB]/25 text-[#93C5FD]"
                            : "bg-[#101E28] text-[#7D95A7]"
                        )}
                      >
                        <CheckCircle2 className="h-2.5 w-2.5" />
                        {st.sub}
                      </span>
                    </div>
                    <div className="mt-2.5 font-mono text-xs font-semibold uppercase tracking-[0.06em] text-white">
                      {st.label}
                    </div>
                    <div className="mt-1 text-xs text-[#99AEBE] line-clamp-2">{st.detail}</div>
                  </button>
                );
              })}
            </div>

            {/* Stage Focus + Pitch-Black Unified Bound Receipt Terminal */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
              <div className="lg:col-span-5 rounded-[4px] border border-[#1C2C39] bg-[#0B151D]/95 p-5 flex flex-col justify-between gap-4">
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-[#8FB7FF]">
                      STAGE {currentStage?.code} TELEMETRY
                    </span>
                    <span className="font-mono text-[10px] text-[#7D95A7] tabular-nums">
                      {currentStage?.time}
                    </span>
                  </div>
                  <h3 className="text-lg font-semibold text-white tracking-[-0.02em]">
                    {currentStage?.title}
                  </h3>
                  <p className="text-xs text-[#B5C8D5] leading-relaxed">{currentStage?.detail}</p>

                  <div className="rounded-[3px] border border-[#1C2C39] bg-[#060C10] p-3">
                    <div className="font-mono text-[9px] uppercase tracking-[0.12em] text-[#7D95A7]">
                      {currentStage?.proofLabel}
                    </div>
                    <div className="mt-1 font-mono text-[11px] text-[#93C5FD] break-all">
                      {currentStage?.proofValue}
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2.5 pt-2 border-t border-[#1C2C39]">
                  <div>
                    <div className="font-mono text-[9px] uppercase tracking-[0.12em] text-[#7D95A7]">
                      END-TO-END LATENCY
                    </div>
                    <div className="mt-0.5 font-mono text-sm font-semibold text-white tabular-nums">
                      {selected.totalSettlementMs.toLocaleString()} ms
                    </div>
                  </div>
                  <div>
                    <div className="font-mono text-[9px] uppercase tracking-[0.12em] text-[#7D95A7]">
                      TOTAL NETWORK FEES
                    </div>
                    <div className="mt-0.5 font-mono text-xs text-[#93C5FD] tabular-nums">
                      ${selected.leg1FedNow.networkFeeUsd} + {selected.leg2Xrpl.networkFeeDrops} drops
                    </div>
                  </div>
                </div>
              </div>

              {/* Right: Pitch-Black Bound Settlement Receipt Card */}
              <div className="lg:col-span-7 rounded-[4px] border border-[#2E4050] bg-[#05090D] p-5 flex flex-col justify-between">
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/15 pb-3">
                    <div className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.12em] text-[#99AEBE]">
                      <span>ISO20022.XRPL.RECEIPT_PROOF</span>
                      <span className="text-[#566C7E]">·</span>
                      <span className="text-[#8FB7FF]">{selected.receiptId}</span>
                    </div>
                    <span
                      className={cn(
                        "inline-flex items-center gap-1 rounded-[2px] px-2 py-0.5 font-mono text-[10px] uppercase tracking-[0.1em]",
                        selected.leg2Xrpl.escrowEnabled
                          ? "bg-[#2563EB]/25 text-[#93C5FD] border border-[#2563EB]/50"
                          : "bg-emerald-500/15 text-emerald-300 border border-emerald-500/40"
                      )}
                    >
                      {selected.leg2Xrpl.escrowEnabled ? (
                        <>
                          <Lock className="h-3 w-3" />
                          ESCROWED ON XRPL
                        </>
                      ) : (
                        <>
                          <CheckCircle2 className="h-3 w-3" />
                          BOTH LEGS SETTLED
                        </>
                      )}
                    </span>
                  </div>

                  <div className="mt-4 space-y-2.5 font-mono text-xs">
                    <div className="grid grid-cols-12 gap-2 items-center">
                      <span className="col-span-4 text-[#7D95A7]">corridor / amount:</span>
                      <span className="col-span-8 text-white tabular-nums">
                        {selected.corridor.replace("_", " → ")} · {fmtUsd(selected.amountCents)} USD →{" "}
                        <span className="text-[#8FB7FF]">{selected.leg2Xrpl.amountRlusd} RLUSD</span>
                      </span>
                    </div>

                    <div className="grid grid-cols-12 gap-2 items-center">
                      <span className="col-span-4 text-[#7D95A7]">leg1.fednow_uetr:</span>
                      <div className="col-span-8 flex items-center justify-between gap-2">
                        <span className="text-[#93C5FD] break-all">{selected.uetr}</span>
                        <button
                          type="button"
                          onClick={() => handleCopy("uetr", selected.uetr)}
                          className="shrink-0 text-[#7D95A7] hover:text-white"
                          title="Copy UETR"
                        >
                          {copiedField === "uetr" ? (
                            <Check className="h-3.5 w-3.5 text-[#8FB7FF]" />
                          ) : (
                            <Copy className="h-3.5 w-3.5" />
                          )}
                        </button>
                      </div>
                    </div>

                    {selected.leg1FedNow.rfpId && (
                      <div className="grid grid-cols-12 gap-2 items-center">
                        <span className="col-span-4 text-[#7D95A7]">leg1.rfp_id:</span>
                        <span className="col-span-8 text-[#CBD7DF]">
                          {selected.leg1FedNow.rfpId} (pain.013 Request for Payment)
                        </span>
                      </div>
                    )}

                    <div className="grid grid-cols-12 gap-2 items-center">
                      <span className="col-span-4 text-[#7D95A7]">leg2.xrpl_tx_hash:</span>
                      <div className="col-span-8 flex items-center justify-between gap-2">
                        <span className="text-[#8FB7FF] break-all">{selected.xrplTxHash}</span>
                        <button
                          type="button"
                          onClick={() => handleCopy("tx", selected.xrplTxHash)}
                          className="shrink-0 text-[#7D95A7] hover:text-white"
                          title="Copy XRPL tx_hash"
                        >
                          {copiedField === "tx" ? (
                            <Check className="h-3.5 w-3.5 text-[#8FB7FF]" />
                          ) : (
                            <Copy className="h-3.5 w-3.5" />
                          )}
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-12 gap-2 items-center">
                      <span className="col-span-4 text-[#7D95A7]">leg2.ledger_dest:</span>
                      <span className="col-span-8 text-[#CBD7DF] break-all">
                        Ledger #{selected.ledgerIndex.toLocaleString()} ·{" "}
                        {selected.leg2Xrpl.destinationAddress}
                        {selected.leg2Xrpl.destinationTag !== undefined
                          ? " (tag " + selected.leg2Xrpl.destinationTag + ")"
                          : ""}
                      </span>
                    </div>

                    {selected.leg2Xrpl.escrowEnabled && selected.leg2Xrpl.escrowSequence && (
                      <div className="grid grid-cols-12 gap-2 items-center">
                        <span className="col-span-4 text-[#7D95A7]">leg2.escrow_seq:</span>
                        <span className="col-span-8 text-[#93C5FD]">
                          #{selected.leg2Xrpl.escrowSequence} · PREIMAGE-SHA-256 condition bound
                        </span>
                      </div>
                    )}

                    <div className="grid grid-cols-12 gap-2 items-center pt-2 border-t border-white/10">
                      <span className="col-span-4 text-[#7D95A7]">bound_receipt_sha256:</span>
                      <span className="col-span-8 text-emerald-300/90 break-all text-[11px]">
                        {selected.receiptHash}
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Bottom 2-Column Grid: Execution Composer + Settlements Ledger */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <form
          onSubmit={handleExecute}
          className="lg:col-span-5 rounded-[4px] border border-[#2E4050] bg-[#0B151D] p-6 space-y-5"
        >
          <div className="flex items-center justify-between border-b border-[#1C2C39] pb-3.5">
            <div>
              <div className="font-mono text-[10px] uppercase tracking-[0.12em] text-[#8FB7FF]">
                EXECUTE TWO-LEG FLOW
              </div>
              <h3 className="mt-1 text-lg font-semibold text-white">
                FedNow ↔ XRPL/RLUSD Composer
              </h3>
            </div>
            <Zap className="h-4 w-4 text-[#8FB7FF]" />
          </div>

          {/* Corridor Picker */}
          <div className="space-y-1.5">
            <label className="block font-mono text-[10px] uppercase tracking-[0.12em] text-[#99AEBE]">
              CROSS-BORDER CORRIDOR
            </label>
            <div className="grid grid-cols-4 gap-1.5">
              {CORRIDORS.map((c) => {
                const active = corridor === c.key;
                return (
                  <button
                    key={c.key}
                    type="button"
                    onClick={() => handleSelectCorridor(c.key)}
                    className={cn(
                      "rounded-[3px] py-2 font-mono text-xs font-medium transition-colors",
                      active
                        ? "bg-[#2563EB] text-white"
                        : "border border-[#1C2C39] bg-[#060C10] text-[#99AEBE] hover:border-[#2E4050] hover:text-white"
                    )}
                  >
                    {c.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* FedNow Funding Mode */}
          <div className="space-y-1.5">
            <label className="block font-mono text-[10px] uppercase tracking-[0.12em] text-[#99AEBE]">
              LEG 1 · FEDNOW FUNDING MODE
            </label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setFundingMode("PACS_008")}
                className={cn(
                  "rounded-[3px] border px-3 py-2 text-left transition-colors",
                  fundingMode === "PACS_008"
                    ? "border-[#2563EB] bg-[#2563EB]/15 text-white"
                    : "border-[#1C2C39] bg-[#060C10] text-[#99AEBE] hover:border-[#2E4050]"
                )}
              >
                <div className="font-mono text-[11px] font-semibold">Credit Transfer</div>
                <div className="font-mono text-[10px] text-[#8FB7FF]">pacs.008 · $0.045</div>
              </button>
              <button
                type="button"
                onClick={() => setFundingMode("PAIN_013_RFP")}
                className={cn(
                  "rounded-[3px] border px-3 py-2 text-left transition-colors",
                  fundingMode === "PAIN_013_RFP"
                    ? "border-[#2563EB] bg-[#2563EB]/15 text-white"
                    : "border-[#1C2C39] bg-[#060C10] text-[#99AEBE] hover:border-[#2E4050]"
                )}
              >
                <div className="font-mono text-[11px] font-semibold">Request for Payment</div>
                <div className="font-mono text-[10px] text-[#8FB7FF]">pain.013 · +$0.01</div>
              </button>
            </div>
          </div>

          {/* Source FBO Subledger */}
          <div className="space-y-1.5">
            <label className="block font-mono text-[10px] uppercase tracking-[0.12em] text-[#99AEBE]">
              CROSS RIVER FBO SUBLEDGER (ABA {routingNumber})
            </label>
            <select
              value={sourceSubledgerId}
              onChange={(e) => setSourceSubledgerId(e.target.value)}
              className="w-full rounded-[3px] border border-[#1C2C39] bg-[#060C10] px-3 py-2 text-sm text-white focus:border-[#2563EB] focus:outline-none"
            >
              {subledgers.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.title} ({fmtUsd(s.availableBalanceCents)} avail)
                </option>
              ))}
            </select>
          </div>

          {/* USD Amount + Live $10M FedNow Limit Guard */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="font-mono text-[10px] uppercase tracking-[0.12em] text-[#99AEBE]">
                SETTLEMENT AMOUNT (USD = RLUSD)
              </label>
              <span
                className={cn(
                  "font-mono text-[10px] tabular-nums",
                  exceedsFedNowLimit ? "text-[#FFB6B6]" : "text-[#8FB7FF]"
                )}
              >
                {exceedsFedNowLimit
                  ? "EXCEEDS $10M FEDNOW LIMIT"
                  : limitPct.toFixed(2) + "% OF $10M LIMIT"}
              </span>
            </div>
            <input
              type="number"
              step="0.01"
              min="1"
              value={amountDollars}
              onChange={(e) => setAmountDollars(e.target.value)}
              required
              className={cn(
                "w-full rounded-[3px] border bg-[#060C10] px-3 py-2 font-mono text-sm text-white focus:outline-none",
                exceedsFedNowLimit || insufficientBalance
                  ? "border-[#cf3b3b] focus:border-[#cf3b3b]"
                  : "border-[#1C2C39] focus:border-[#2563EB]"
              )}
            />
            <div className="h-1.5 w-full rounded-full bg-[#101E28] overflow-hidden">
              <div
                className={cn(
                  "h-full transition-all",
                  exceedsFedNowLimit ? "bg-[#cf3b3b]" : "bg-[#2563EB]"
                )}
                style={{ width: Math.max(2, limitPct) + "%" }}
              />
            </div>
            {insufficientBalance && !exceedsFedNowLimit && (
              <p className="font-mono text-[10px] text-[#FFB6B6]">
                Amount exceeds selected subledger available balance. Fund the subledger or lower the
                amount.
              </p>
            )}
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-[3px] border border-[#1C2C39] bg-[#060C10] px-3 py-2 font-mono text-[10px] text-[#99AEBE]">
              <span>
                FEDNOW:{" "}
                <strong className="text-white">
                  ${fundingMode === "PAIN_013_RFP" ? "0.055" : "0.045"}
                </strong>
              </span>
              <span>
                XRPL: <strong className="text-[#8FB7FF]">10 drops (0.00001 XRP)</strong>
              </span>
            </div>
          </div>

          {/* Destination XRPL Recipient & Address */}
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
            <div className="sm:col-span-8 space-y-1.5">
              <label className="block font-mono text-[10px] uppercase tracking-[0.12em] text-[#99AEBE]">
                BENEFICIARY NAME
              </label>
              <input
                type="text"
                value={recipientName}
                onChange={(e) => setRecipientName(e.target.value)}
                required
                className="w-full rounded-[3px] border border-[#1C2C39] bg-[#060C10] px-3 py-2 text-sm text-white focus:border-[#2563EB] focus:outline-none"
              />
            </div>
            <div className="sm:col-span-4 space-y-1.5">
              <label className="block font-mono text-[10px] uppercase tracking-[0.12em] text-[#99AEBE]">
                DEST TAG
              </label>
              <input
                type="number"
                min="0"
                value={destinationTag}
                onChange={(e) => setDestinationTag(e.target.value)}
                placeholder="Optional"
                className="w-full rounded-[3px] border border-[#1C2C39] bg-[#060C10] px-3 py-2 font-mono text-sm text-white focus:border-[#2563EB] focus:outline-none"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label className="font-mono text-[10px] uppercase tracking-[0.12em] text-[#99AEBE]">
                LEG 2 · XRPL DESTINATION (r-ADDRESS)
              </label>
              <span
                className={cn(
                  "font-mono text-[10px]",
                  addressValid ? "text-emerald-300" : "text-[#FFB6B6]"
                )}
              >
                {addressValid ? "VALID XRPL ADDRESS" : "INVALID r-ADDRESS"}
              </span>
            </div>
            <input
              type="text"
              value={destinationAddress}
              onChange={(e) => setDestinationAddress(e.target.value)}
              required
              className="w-full rounded-[3px] border border-[#1C2C39] bg-[#060C10] px-3 py-2 font-mono text-xs text-[#93C5FD] focus:border-[#2563EB] focus:outline-none"
            />
          </div>

          {/* XRPL Escrow Mode Toggle */}
          <label className="flex items-start gap-3 rounded-[3px] border border-[#1C2C39] bg-[#060C10] p-3 cursor-pointer hover:border-[#2E4050]">
            <input
              type="checkbox"
              checked={escrowEnabled}
              onChange={(e) => setEscrowEnabled(e.target.checked)}
              className="mt-0.5 h-4 w-4 accent-[#2563EB]"
            />
            <div className="text-xs">
              <div className="font-medium text-white flex items-center gap-1.5">
                <Lock className="h-3.5 w-3.5 text-[#8FB7FF]" />
                <span>Enable XRPL Escrow Mode (Wayspan-style delivery release)</span>
              </div>
              <p className="mt-0.5 text-[11px] text-[#7D95A7]">
                Locks Leg 2 RLUSD on-chain with a PREIMAGE-SHA-256 crypto-condition until shipment or
                milestone verification.
              </p>
            </div>
          </label>

          {/* Remittance + Idempotency Key */}
          <div className="space-y-1.5">
            <label className="block font-mono text-[10px] uppercase tracking-[0.12em] text-[#99AEBE]">
              REMITTANCE MEMO
            </label>
            <input
              type="text"
              maxLength={140}
              value={remittanceData}
              onChange={(e) => setRemittanceData(e.target.value)}
              className="w-full rounded-[3px] border border-[#1C2C39] bg-[#060C10] px-3 py-2 text-xs text-white focus:border-[#2563EB] focus:outline-none"
            />
          </div>

          <div className="flex items-center justify-between gap-2 rounded-[3px] border border-[#1C2C39] bg-[#060C10] px-3 py-2">
            <div className="min-w-0">
              <div className="font-mono text-[9px] uppercase tracking-[0.12em] text-[#7D95A7]">
                IDEMPOTENCY-KEY
              </div>
              <div className="font-mono text-[11px] text-[#CBD7DF] truncate">{idempotencyKey}</div>
            </div>
            <button
              type="button"
              onClick={() => setIdempotencyKey(makeIdempotencyKey())}
              className="shrink-0 rounded-[3px] border border-[#2E4050] bg-[#101E28] p-1.5 text-[#99AEBE] hover:text-white"
              title="Regenerate Idempotency Key"
            >
              <RefreshCw className="h-3.5 w-3.5" />
            </button>
          </div>

          <button
            type="submit"
            disabled={submitting || exceedsFedNowLimit || !addressValid || insufficientBalance}
            className="w-full inline-flex items-center justify-center gap-2 rounded-[4px] bg-[#2563EB] px-4 py-2.5 font-mono text-xs font-semibold uppercase tracking-[0.08em] text-white hover:bg-[#1D4ED8] disabled:opacity-45 disabled:cursor-not-allowed transition-colors"
          >
            <Send className="h-3.5 w-3.5" />
            <span>
              {submitting ? "Executing Two-Leg Flow..." : "Execute Two-Leg Settlement"}
            </span>
          </button>
        </form>

        {/* Right: Two-Leg Settlements Ledger */}
        <div className="lg:col-span-7 rounded-[4px] border border-[#2E4050] bg-[#0B151D] overflow-hidden">
          <div className="flex items-center justify-between border-b border-[#1C2C39] bg-[#08121A] px-5 py-3.5">
            <div>
              <div className="font-mono text-[10px] uppercase tracking-[0.12em] text-[#8FB7FF]">
                BOUND RECEIPT LEDGER ({settlements.length})
              </div>
              <div className="mt-0.5 text-sm font-medium text-white">
                FedNow UETR ↔ XRPL RLUSD Finality Log
              </div>
            </div>
            <span className="font-mono text-[10px] text-[#7D95A7]">CLICK ROW TO INSPECT</span>
          </div>

          <div className="divide-y divide-[#1C2C39]">
            {settlements.map((s) => {
              const isSel = selected?.id === s.id;
              return (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => {
                    setSelectedId(s.id);
                    setActiveStage(3);
                  }}
                  className={cn(
                    "w-full text-left px-5 py-4 transition-colors",
                    isSel ? "bg-[#101E28] border-l-2 border-l-[#2563EB]" : "hover:bg-[#08121A]"
                  )}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <span className="rounded-[2px] border border-[#2563EB]/50 bg-[#2563EB]/15 px-2 py-0.5 font-mono text-[10px] font-semibold text-[#93C5FD]">
                        {s.corridor.replace("_", " → ")}
                      </span>
                      <span className="text-sm font-medium text-white">
                        {s.leg2Xrpl.recipientName}
                      </span>
                    </div>
                    <div className="font-mono text-sm font-semibold text-white tabular-nums">
                      {fmtUsd(s.amountCents)}
                    </div>
                  </div>

                  <div className="mt-2 flex flex-wrap items-center justify-between gap-2 font-mono text-[11px] text-[#7D95A7]">
                    <div className="flex flex-wrap items-center gap-3">
                      <span className="text-[#CBD7DF]">{s.leg1FedNow.messageType}</span>
                      <span>UETR: {s.uetr.slice(0, 13)}…</span>
                      <span className="text-[#8FB7FF]">TX: {s.xrplTxHash.slice(0, 12)}…</span>
                      <span>#{s.ledgerIndex.toLocaleString()}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      {s.leg2Xrpl.escrowEnabled && (
                        <span className="rounded-[2px] bg-[#2563EB]/20 px-1.5 py-0.5 text-[9px] uppercase text-[#93C5FD]">
                          ESCROW
                        </span>
                      )}
                      <span className="text-emerald-300/90 tabular-nums">
                        {(s.totalSettlementMs / 1000).toFixed(2)}s
                      </span>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}
