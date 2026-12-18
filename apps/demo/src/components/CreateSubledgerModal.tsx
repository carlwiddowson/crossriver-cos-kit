"use client";

import { useState } from "react";
import { X, Building2, CheckCircle2 } from "lucide-react";

interface CreateSubledgerModalProps {
  open: boolean;
  masterAccountNumber: string;
  unallocatedCents: number;
  onClose: () => void;
  onCreated: () => Promise<void>;
}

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
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#322A42]/60 backdrop-blur-sm p-4">
      <div className="w-full max-w-lg rounded-2xl bg-white shadow-2xl border border-[#E6E8EA] overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#E6E8EA] bg-[#F5F8FA]">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#1470CC]/10 text-[#1470CC]">
              <Building2 className="h-5 w-5" />
            </div>
            <div>
              <h3 className="font-display text-base font-semibold text-slate-900">
                Open COS Subledger
              </h3>
              <p className="text-xs text-slate-500">
                Under Master FBO #{masterAccountNumber}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-200/60 hover:text-slate-700 transition"
            aria-label="Close modal"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1.5">
              Subledger Title
            </label>
            <input
              type="text"
              required
              placeholder="e.g., Horizon Labs — Creator Wallet"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full rounded-xl border border-[#E6E8EA] bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-[#1470CC] focus:outline-none focus:ring-2 focus:ring-[#1470CC]/20"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1.5">
                Legal Owner Name
              </label>
              <input
                type="text"
                required
                placeholder="e.g., Horizon Labs LLC"
                value={ownerName}
                onChange={(e) => setOwnerName(e.target.value)}
                className="w-full rounded-xl border border-[#E6E8EA] bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-[#1470CC] focus:outline-none focus:ring-2 focus:ring-[#1470CC]/20"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1.5">
                Account Role
              </label>
              <select
                value={ownerRole}
                onChange={(e) =>
                  setOwnerRole(e.target.value as "seller" | "creator" | "merchant" | "treasury")
                }
                className="w-full rounded-xl border border-[#E6E8EA] bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-[#1470CC] focus:outline-none focus:ring-2 focus:ring-[#1470CC]/20"
              >
                <option value="creator">Creator Wallet</option>
                <option value="seller">Marketplace Seller</option>
                <option value="merchant">Merchant Escrow</option>
                <option value="treasury">Treasury Subaccount</option>
              </select>
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-xs font-semibold uppercase tracking-wider text-slate-600">
                Initial Allocation from Unallocated Reserve (USD)
              </label>
              <span className="text-xs text-slate-500 tabular-nums">
                Available: ${(unallocatedCents / 100).toLocaleString("en-US", { minimumFractionDigits: 2 })}
              </span>
            </div>
            <div className="relative">
              <span className="absolute left-3.5 top-2.5 text-sm font-medium text-slate-400">$</span>
              <input
                type="number"
                min="0"
                step="0.01"
                value={initialDollars}
                onChange={(e) => setInitialDollars(e.target.value)}
                className="w-full rounded-xl border border-[#E6E8EA] bg-white pl-7 pr-3.5 py-2.5 text-sm tabular-nums text-slate-900 focus:border-[#1470CC] focus:outline-none focus:ring-2 focus:ring-[#1470CC]/20"
              />
            </div>
          </div>

          <div className="rounded-xl bg-[#064E3B]/5 border border-[#064E3B]/15 p-3 flex items-start gap-2.5 text-xs text-[#064E3B]">
            <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5 text-[#064E3B]" />
            <span>
              Calls <code className="font-mono font-semibold">cos.subledgers.create()</code> via the
              TypeScript SDK, provisions a virtual account number under ABA{" "}
              <code className="font-mono">021214891</code>, and emits a signed{" "}
              <code className="font-mono">Core.SubAccount.Opened</code> webhook.
            </span>
          </div>

          {error && (
            <div className="rounded-xl bg-red-50 border border-red-200 px-3.5 py-2.5 text-xs text-red-700">
              {error}
            </div>
          )}

          <div className="flex items-center justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-[#E6E8EA] px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50 transition"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-xl bg-[#1470CC] px-5 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-[#065F9A] disabled:opacity-60 transition"
            >
              {submitting ? "Provisioning..." : "Create Subledger"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
