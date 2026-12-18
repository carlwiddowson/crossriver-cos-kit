"use client";

import { useState } from "react";
import { X, ArrowRight } from "lucide-react";

interface CreateSubledgerModalProps {
  open: boolean;
  masterAccountNumber: string;
  unallocatedCents: number;
  onClose: () => void;
  onCreated: () => Promise<void>;
}

const ROLES: { value: "seller" | "creator" | "merchant" | "treasury"; label: string; tag: string }[] = [
  { value: "creator", label: "Creator", tag: "PAYOUTS" },
  { value: "seller", label: "Seller", tag: "MARKETPLACE" },
  { value: "merchant", label: "Merchant", tag: "SETTLEMENT" },
  { value: "treasury", label: "Treasury", tag: "RESERVE" },
];

export function CreateSubledgerModal({
  open,
  masterAccountNumber,
  unallocatedCents,
  onClose,
  onCreated,
}: CreateSubledgerModalProps) {
  const [title, setTitle] = useState("");
  const [ownerName, setOwnerName] = useState("");
  const [ownerRole, setOwnerRole] = useState<"seller" | "creator" | "merchant" | "treasury">("creator");
  const [initialDollars, setInitialDollars] = useState("25000");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const initialFundingCents = Math.round(Number(initialDollars || "0") * 100);
      const res = await fetch("/api/demo/subledgers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          masterAccountNumber,
          title: title.trim(),
          ownerName: ownerName.trim(),
          ownerRole,
          initialFundingCents,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.message ?? "Failed to create subledger");
      }
      setTitle("");
      setOwnerName("");
      setInitialDollars("25000");
      await onCreated();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unexpected error");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#03070A]/80 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="create-subledger-title"
    >
      <div className="w-full max-w-lg rounded-[4px] border border-[#2E4050] bg-[#0B151D] shadow-2xl overflow-hidden">
        {/* Top bar */}
        <div className="flex items-center justify-between border-b border-[#1C2C39] bg-[#08121A] px-6 py-4">
          <div>
            <div className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#8FB7FF]">
              [ NEW SUBLEDGER RECORD ]
            </div>
            <h2
              id="create-subledger-title"
              className="mt-1 text-lg font-semibold tracking-[-0.02em] text-white"
            >
              Provision FBO Subledger
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="flex h-8 w-8 items-center justify-center rounded-[4px] border border-[#1C2C39] bg-[#101E28] text-[#99AEBE] hover:border-[#2E4050] hover:text-white transition-colors"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Master FBO Telemetry Strip */}
        <div className="grid grid-cols-2 border-b border-[#1C2C39] bg-[#060C10]/60 font-mono text-xs">
          <div className="border-r border-[#1C2C39] px-6 py-3">
            <div className="text-[10px] uppercase tracking-[0.12em] text-[#7D95A7]">MASTER FBO</div>
            <div className="mt-0.5 text-[#E2EAF1] tabular-nums">{masterAccountNumber}</div>
          </div>
          <div className="px-6 py-3">
            <div className="text-[10px] uppercase tracking-[0.12em] text-[#7D95A7]">UNALLOCATED RESERVE</div>
            <div className="mt-0.5 text-[#8FB7FF] tabular-nums">
              {(unallocatedCents / 100).toLocaleString("en-US", {
                style: "currency",
                currency: "USD",
              })}
            </div>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-5">
          {error && (
            <div className="rounded-[4px] border border-[#cf3b3b]/50 bg-[#cf3b3b]/10 px-4 py-3 font-mono text-xs text-[#FFB6B6]">
              {error}
            </div>
          )}

          <div>
            <label className="block font-mono text-[10px] uppercase tracking-[0.12em] text-[#99AEBE] mb-2">
              Subledger Title
            </label>
            <input
              type="text"
              required
              placeholder="e.g. Horizon Media Creator Vault"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full rounded-[4px] border border-[#2E4050] bg-[#060C10] px-3.5 py-2.5 text-sm text-white placeholder-[#566C7E] focus:border-[#2563EB] focus:outline-none transition-colors"
            />
          </div>

          <div>
            <label className="block font-mono text-[10px] uppercase tracking-[0.12em] text-[#99AEBE] mb-2">
              Beneficiary / Owner Name
            </label>
            <input
              type="text"
              required
              placeholder="e.g. Horizon Media LLC"
              value={ownerName}
              onChange={(e) => setOwnerName(e.target.value)}
              className="w-full rounded-[4px] border border-[#2E4050] bg-[#060C10] px-3.5 py-2.5 text-sm text-white placeholder-[#566C7E] focus:border-[#2563EB] focus:outline-none transition-colors"
            />
          </div>

          <div>
            <label className="block font-mono text-[10px] uppercase tracking-[0.12em] text-[#99AEBE] mb-2">
              Account Role
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {ROLES.map((r) => {
                const active = ownerRole === r.value;
                return (
                  <button
                    key={r.value}
                    type="button"
                    onClick={() => setOwnerRole(r.value)}
                    className={`rounded-[4px] border px-3 py-2.5 text-left transition-all ${
                      active
                        ? "border-[#2563EB] bg-[#2563EB]/15 text-white"
                        : "border-[#1C2C39] bg-[#08121A] text-[#99AEBE] hover:border-[#2E4050] hover:text-white"
                    }`}
                  >
                    <div className="text-xs font-medium">{r.label}</div>
                    <div className="mt-0.5 font-mono text-[9px] tracking-[0.1em] text-[#7D95A7]">
                      {r.tag}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label className="block font-mono text-[10px] uppercase tracking-[0.12em] text-[#99AEBE] mb-2">
              Initial FBO Allocation (USD)
            </label>
            <div className="relative">
              <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 font-mono text-sm text-[#7D95A7]">
                $
              </span>
              <input
                type="number"
                min="0"
                step="0.01"
                value={initialDollars}
                onChange={(e) => setInitialDollars(e.target.value)}
                className="w-full rounded-[4px] border border-[#2E4050] bg-[#060C10] pl-8 pr-3.5 py-2.5 font-mono text-sm text-white tabular-nums focus:border-[#2563EB] focus:outline-none transition-colors"
              />
            </div>
          </div>

          <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-[#1C2C39]">
            <button
              type="button"
              onClick={onClose}
              className="rounded-[4px] border border-[#2E4050] bg-[#101E28] px-4 py-2 text-xs font-medium text-[#CBD7DF] hover:border-[#495E6F] hover:text-white transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-2 rounded-[4px] bg-[#2563EB] px-4 py-2 text-xs font-medium text-white hover:bg-[#1D4ED8] active:bg-[#1E40AF] disabled:opacity-50 transition-colors"
            >
              <span>{submitting ? "Provisioning..." : "Create Subledger"}</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
