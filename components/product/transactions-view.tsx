"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowRight, ArrowUpRight, CheckCircle2, Clock3, Plus, ShieldCheck } from "lucide-react";
import { PageHeading } from "@/components/product/page-heading";
import { useProduct } from "@/components/product/product-provider";
import { StatusBadge } from "@/components/product/status-badge";
import {
  formatCethScaled,
  formatDateTime,
  formatUnits,
  getOpportunity,
  transactionAmountScaled,
  transactionHasPendingWorkflow,
  transactionNeedsPrivacyVerification,
  transactionStateLabel,
  WORKFLOW_STEPS,
} from "@/lib/product";

type TransactionFilter = "active" | "settled" | "all";

export function TransactionsView() {
  const { role, visibleTransactions: visible } = useProduct();
  const [filter, setFilter] = useState<TransactionFilter>("active");
  const active = visible.filter(
    (transaction) => transactionHasPendingWorkflow(transaction) || transactionNeedsPrivacyVerification(transaction),
  );
  const settled = visible.filter((transaction) => transaction.state === "settled");
  const displayed = filter === "active" ? active : filter === "settled" ? settled : visible;
  const volume = settled.reduce((sum, transaction) => sum + transactionAmountScaled(transaction), 0);
  const scopedJurisdictions = new Set(settled.map((transaction) => transaction.jurisdiction)).size;

  return (
    <div>
      <PageHeading
        eyebrow="Settlement studio"
        title="Private transfers, end to end."
        description="Every directed offer moves through cETH reservation, GP consent, atomic delivery-versus-payment, and participant-scoped verification. Open a transaction to perform the next ledger action."
        action={role === "seller" ? <Link href="/app/market" className="button-primary h-11 px-5 text-[12px]"><Plus aria-hidden="true" className="size-3.5" /> New private offer</Link> : undefined}
      />

      <section aria-labelledby="settlement-summary" className="mt-5 grid gap-3 sm:grid-cols-3">
        <h2 id="settlement-summary" className="sr-only">Settlement summary</h2>
        {[
          { label: "Active transfers", value: String(active.length), note: "Visible to this participant", icon: Clock3 },
          { label: "Settled transfers", value: String(settled.length), note: "Atomic receipts available", icon: CheckCircle2 },
          role === "regulator"
            ? { label: "Scoped jurisdictions", value: String(scopedJurisdictions), note: "Selected observer identity only", icon: ShieldCheck }
            : { label: "Settled volume", value: formatCethScaled(volume), note: "Participant-scoped total", icon: ShieldCheck },
        ].map(({ label, value, note, icon: Icon }) => (
          <article key={label} className="product-panel p-5">
            <div className="flex items-start justify-between gap-4">
              <div><p className="text-[10px] text-[var(--foreground-subtle)]">{label}</p><p className="mt-3 text-2xl font-medium tracking-[-0.04em]">{value}</p><p className="mt-1 text-[9px] text-[var(--foreground-muted)]">{note}</p></div>
              <span className="product-icon-tile"><Icon aria-hidden="true" className="size-4" strokeWidth={1.5} /></span>
            </div>
          </article>
        ))}
      </section>

      <section aria-labelledby="transaction-list-title" className="product-panel mt-5 overflow-hidden">
        <div className="product-panel-heading flex-wrap">
          <div>
            <p className="product-kicker">Participant queue</p>
            <h2 id="transaction-list-title" className="mt-1 text-xl font-medium tracking-[-0.035em]">Transactions</h2>
          </div>
          <div className="inline-flex rounded-full border border-white/[0.08] bg-black/10 p-1" aria-label="Filter transactions">
            {(["active", "settled", "all"] as const).map((item) => (
              <button key={item} type="button" aria-pressed={filter === item} onClick={() => setFilter(item)} className={`product-filter-tab ${filter === item ? "product-filter-tab-active" : ""}`}>
                {item.slice(0, 1).toUpperCase() + item.slice(1)}
                <span className="font-mono text-[8px] opacity-65">{item === "active" ? active.length : item === "settled" ? settled.length : visible.length}</span>
              </button>
            ))}
          </div>
        </div>

        {displayed.length > 0 ? (
          <div className="divide-y divide-white/[0.075]">
            {displayed.map((transaction) => {
              const opportunity = getOpportunity(transaction.assetId);
              const nextStep = WORKFLOW_STEPS[transaction.progress];
              const privacyVerificationPending = transactionNeedsPrivacyVerification(transaction);
              return (
                <article key={transaction.id} className="group grid gap-5 p-5 transition-colors hover:bg-white/[0.018] lg:grid-cols-[minmax(0,1.5fr)_repeat(3,minmax(100px,0.65fr))_auto] lg:items-center">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2"><StatusBadge state={transaction.state} /><code className="font-mono text-[8px] text-[var(--foreground-subtle)]">{transaction.id}</code></div>
                    <h3 className="mt-3 truncate text-[15px] font-medium tracking-[-0.02em]">{role === "regulator" ? `${opportunity?.assetClass ?? "Private Markets"} settlement` : opportunity?.name ?? "Private fund interest"}</h3>
                    <p className="mt-1 truncate text-[10px] text-[var(--foreground-muted)]">{["rejected", "cancelled"].includes(transaction.state) ? `Closed · ${transactionStateLabel(transaction.state)}` : nextStep ? `Next · ${nextStep.shortTitle} · ${nextStep.actor}` : privacyVerificationPending ? "Test harness · privacy verification pending" : "Workflow complete · privacy proof available"}</p>
                  </div>
                  <dl><dt className="text-[9px] text-[var(--foreground-subtle)]">Units</dt><dd className="mt-1.5 font-mono text-[11px]">{formatUnits(transaction.units)}</dd></dl>
                  <dl><dt className="text-[9px] text-[var(--foreground-subtle)]">{role === "regulator" ? "Jurisdiction" : "Consideration"}</dt><dd className="mt-1.5 font-mono text-[11px]">{role === "regulator" ? transaction.jurisdiction : formatCethScaled(transactionAmountScaled(transaction))}</dd></dl>
                  <dl><dt className="text-[9px] text-[var(--foreground-subtle)]">Updated</dt><dd className="mt-1.5 text-[10px] text-[var(--foreground-muted)]">{formatDateTime(transaction.updatedAt)}</dd></dl>
                  <Link href={`/app/transactions/${transaction.id}`} aria-label={`Open transaction ${transaction.id}`} className="product-row-action">
                    Open <ArrowUpRight aria-hidden="true" className="size-3.5" />
                  </Link>
                </article>
              );
            })}
          </div>
        ) : (
          <div className="flex min-h-[280px] items-center justify-center p-8 text-center">
            <div className="max-w-sm"><CheckCircle2 aria-hidden="true" className="mx-auto size-8 text-[var(--accent-text)]" /><h3 className="mt-4 text-base font-medium">No {filter} transactions</h3><p className="mt-2 text-[12px] leading-5 text-[var(--foreground-muted)]">This participant has no transactions in the selected state. Privacy-scoped transfers belonging to other parties do not appear here.</p>{role === "seller" && <Link href="/app/market" className="product-text-link mt-5 justify-center">Browse opportunities <ArrowRight aria-hidden="true" className="size-3.5" /></Link>}</div>
          </div>
        )}
      </section>

      <p className="mt-4 flex items-start gap-2 text-[10px] leading-4 text-[var(--foreground-subtle)]">
        <ShieldCheck aria-hidden="true" className="mt-0.5 size-3.5 shrink-0 text-[var(--accent-text)]" />
        Queue totals are computed from this participant&apos;s active contract set. They are not platform-wide market totals.
      </p>
    </div>
  );
}
