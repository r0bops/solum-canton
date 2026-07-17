"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowRight, Check, CheckCircle2, Clock3, Landmark, LoaderCircle, ShieldCheck, UserCheck, X } from "lucide-react";
import { PageHeading } from "@/components/product/page-heading";
import { useProduct } from "@/components/product/product-provider";
import { StatusBadge } from "@/components/product/status-badge";
import { formatDateTime, formatUnits, getOpportunity, POLICY_RULES, REGULATOR_IDENTITIES } from "@/lib/product";

export function ComplianceView() {
  const { role, participant: roleDetails, visibleTransactions, jurisdictions, busyTransactionId, advanceTransaction, rejectTransaction } = useProduct();
  const pendingConsent = visibleTransactions.filter((transaction) => transaction.progress === 3 && transaction.state === "consent_pending");
  const scopedRecords = visibleTransactions.filter((transaction) => transaction.progress >= 5 && transaction.state === "settled");
  const commandInProgress = busyTransactionId !== null;
  const [rejectingId, setRejectingId] = useState<string | null>(null);
  const [rejectionReason, setRejectionReason] = useState("");
  const activeObserver = REGULATOR_IDENTITIES.find((identity) => identity.party === roleDetails.party);
  const visibleJurisdictions = role === "regulator" && activeObserver
    ? jurisdictions.filter((route) => route.id === activeObserver.jurisdiction.toLowerCase())
    : jurisdictions;

  return (
    <div>
      <PageHeading
        eyebrow="Compliance network"
        title="Rules that travel with the asset."
        description="Buyer credentials, manager consent, scoped observer receipts, and atomic settlement are checked as transaction invariants. This closed workspace mirrors the final Daml choices while remaining explicit that commands are simulated."
      />

      <section aria-labelledby="participant-compliance-title" className="product-panel mt-5 overflow-hidden">
        <div className="product-panel-heading">
          <div>
            <p className="product-kicker">{roleDetails.label} view · {roleDetails.party}</p>
            <h2 id="participant-compliance-title" className="mt-1 text-2xl font-medium tracking-[-0.04em]">
              {role === "gp" ? "Transfer consent queue" : role === "regulator" ? "Jurisdiction-scoped records" : "Participant credentials"}
            </h2>
          </div>
          <span className="rounded-full border border-white/[0.08] bg-white/[0.02] px-3 py-1.5 font-mono text-[8px] uppercase tracking-[0.08em] text-[var(--accent-text)]">Participant query</span>
        </div>

        {role === "gp" ? (
          pendingConsent.length > 0 ? (
            <div className="divide-y divide-white/[0.075]">
              {pendingConsent.map((transaction) => {
                const opportunity = getOpportunity(transaction.assetId);
                const busy = busyTransactionId === transaction.id;
                return (
                  <article key={transaction.id} className="grid gap-5 p-5 lg:grid-cols-[minmax(0,1fr)_repeat(2,minmax(100px,0.55fr))_auto] lg:items-center">
                    <div className="min-w-0"><div className="flex flex-wrap items-center gap-2"><StatusBadge state={transaction.state} /><code className="font-mono text-[8px] text-[var(--foreground-subtle)]">{transaction.id}</code></div><h3 className="mt-3 text-[15px] font-medium">{opportunity?.name}</h3><p className="mt-1 text-[10px] text-[var(--foreground-muted)]">Unexpired buyer InvestorCredential · directed terms attached</p></div>
                    <dl><dt className="text-[9px] text-[var(--foreground-subtle)]">Transfer size</dt><dd className="mt-1.5 font-mono text-[10px]">{formatUnits(transaction.units)} units</dd></dl>
                    <dl><dt className="text-[9px] text-[var(--foreground-subtle)]">Jurisdiction</dt><dd className="mt-1.5 font-mono text-[10px]">{transaction.jurisdiction}</dd></dl>
                    <div className="flex flex-wrap gap-2">
                      <button type="button" onClick={() => advanceTransaction(transaction.id)} disabled={commandInProgress} className="button-primary h-9 px-4 text-[10px] disabled:opacity-50">{busy ? <LoaderCircle aria-hidden="true" className="size-3 animate-spin" /> : <Check aria-hidden="true" className="size-3" />} Approve</button>
                      {rejectingId === transaction.id ? (
                        <div className="w-full min-w-[220px] rounded-[11px] border border-white/[0.08] bg-black/10 p-2">
                          <label htmlFor={`compliance-reason-${transaction.id}`} className="sr-only">Rejection reason for {transaction.id}</label>
                          <input id={`compliance-reason-${transaction.id}`} value={rejectionReason} onChange={(event) => setRejectionReason(event.target.value)} maxLength={280} placeholder="Transfer restriction" className="h-9 w-full rounded-lg border border-white/[0.09] bg-black/10 px-3 text-[10px] text-[var(--foreground)] outline-none placeholder:text-[var(--foreground-subtle)] focus:border-[rgba(184,212,194,0.35)] focus:ring-2 focus:ring-[rgba(74,122,99,0.18)]" />
                          <div className="mt-2 flex gap-2"><button type="button" onClick={async () => { if (await rejectTransaction(transaction.id, rejectionReason)) { setRejectingId(null); setRejectionReason(""); } }} disabled={commandInProgress || rejectionReason.trim().length < 4} className="button-secondary h-8 flex-1 px-3 text-[9px] disabled:opacity-40"><X aria-hidden="true" className="size-3" /> Confirm rejection</button><button type="button" onClick={() => { setRejectingId(null); setRejectionReason(""); }} disabled={commandInProgress} className="product-quiet-button h-8 px-3">Keep pending</button></div>
                        </div>
                      ) : <button type="button" onClick={() => { setRejectingId(transaction.id); setRejectionReason(""); }} disabled={commandInProgress} className="button-secondary h-9 px-3 text-[10px] disabled:opacity-50"><X aria-hidden="true" className="size-3" /> Reject</button>}
                      <Link href={`/app/transactions/${transaction.id}`} className="product-row-action">Review <ArrowRight aria-hidden="true" className="size-3" /></Link>
                    </div>
                  </article>
                );
              })}
            </div>
          ) : (
            <div className="flex min-h-[230px] items-center justify-center p-7 text-center"><div><CheckCircle2 aria-hidden="true" className="mx-auto size-8 text-[var(--accent-text)]" /><h3 className="mt-4 text-base font-medium">Consent queue clear</h3><p className="mt-2 text-[11px] text-[var(--foreground-muted)]">No transfer currently requires this GP&apos;s signature.</p></div></div>
          )
        ) : role === "regulator" ? (
          scopedRecords.length > 0 ? (
            <div className="divide-y divide-white/[0.075]">
              {scopedRecords.map((transaction) => <article key={transaction.id} className="grid gap-4 p-5 md:grid-cols-[minmax(0,1fr)_repeat(3,minmax(90px,0.55fr))_auto] md:items-center"><div><div className="flex flex-wrap items-center gap-2"><StatusBadge state={transaction.state} /><code className="font-mono text-[8px] text-[var(--foreground-subtle)]">{transaction.id}</code></div><h3 className="mt-3 text-sm font-medium">{getOpportunity(transaction.assetId)?.assetClass ?? "Private Markets"} settlement</h3></div><dl><dt className="text-[9px] text-[var(--foreground-subtle)]">Scope</dt><dd className="mt-1 font-mono text-[9px]">{transaction.jurisdiction}</dd></dl><dl><dt className="text-[9px] text-[var(--foreground-subtle)]">Role</dt><dd className="mt-1 font-mono text-[9px]">Observer</dd></dl><dl><dt className="text-[9px] text-[var(--foreground-subtle)]">Settled</dt><dd className="mt-1 text-[9px] text-[var(--foreground-muted)]">{formatDateTime(transaction.settledAt ?? transaction.updatedAt)}</dd></dl><Link href={`/app/transactions/${transaction.id}`} className="product-row-action">Inspect <ArrowRight aria-hidden="true" className="size-3" /></Link></article>)}
            </div>
          ) : <div className="flex min-h-[230px] items-center justify-center p-7 text-center"><div><Landmark aria-hidden="true" className="mx-auto size-8 text-[var(--foreground-subtle)]" /><h3 className="mt-4 text-base font-medium">No scoped records</h3><p className="mt-2 text-[11px] text-[var(--foreground-muted)]">This observer has not been attached to any active transaction contracts.</p></div></div>
        ) : (
          <div className="grid gap-px bg-white/[0.075] md:grid-cols-3">
            {[
              { label: "Participant identity", value: roleDetails.account, note: roleDetails.party, icon: UserCheck },
              { label: "Investor classification", value: role === "seller" ? "Qualified purchaser" : "Institutional buyer", note: role === "seller" ? "GP-signed fund-interest position" : "InvestorCredential bound to observer scope", icon: ShieldCheck },
              { label: "Transfer eligibility", value: "Validated", note: role === "seller" ? "Ownership and unlocked units checked" : "Credential reference and expiry checked", icon: CheckCircle2 },
            ].map(({ label, value, note, icon: Icon }) => <div key={label} className="bg-[rgba(14,19,21,0.98)] p-5"><span className="product-icon-tile"><Icon aria-hidden="true" className="size-4" strokeWidth={1.5} /></span><p className="mt-5 text-[9px] text-[var(--foreground-subtle)]">{label}</p><p className="mt-2 text-sm font-medium">{value}</p><p className="mt-1 font-mono text-[8px] text-[var(--foreground-muted)]">{note}</p></div>)}
          </div>
        )}
      </section>

      <div className="mt-5 grid items-start gap-5 xl:grid-cols-[1.05fr_0.95fr]">
        <section aria-labelledby="observer-routes-title" className="product-panel overflow-hidden">
          <div className="product-panel-heading">
            <div><p className="product-kicker">Observer topology</p><h2 id="observer-routes-title" className="mt-1 text-xl font-medium tracking-[-0.035em]">Jurisdiction routes</h2></div>
            <span className="font-mono text-[9px] text-[var(--accent-text)]">{visibleJurisdictions.filter((route) => route.status === "Connected").length} connected</span>
          </div>
          <div className="divide-y divide-white/[0.075]">
            {visibleJurisdictions.map((route) => (
              <div key={route.id} className="flex items-center gap-4 p-4 sm:p-5">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-xl border border-white/[0.08] bg-white/[0.025] font-mono text-[10px] text-[var(--foreground-muted)]">{route.code}</span>
                <div className="min-w-0 flex-1"><p className="truncate text-[12px] font-medium">{route.country} · {route.authority}</p><p className="mt-1 text-[9px] leading-4 text-[var(--foreground-muted)]">{route.scope}</p></div>
                <span className={`hidden shrink-0 items-center gap-1.5 font-mono text-[8px] uppercase tracking-[0.08em] sm:inline-flex ${route.status === "Connected" ? "text-[var(--accent-text)]" : "text-[var(--foreground-subtle)]"}`}><span className="size-1.5 rounded-full bg-current" aria-hidden="true" />{route.status}</span>
              </div>
            ))}
          </div>
        </section>

        <section aria-labelledby="policy-engine-title" className="product-panel overflow-hidden">
          <div className="product-panel-heading"><div><p className="product-kicker">Closed-simulation controls</p><h2 id="policy-engine-title" className="mt-1 text-xl font-medium tracking-[-0.035em]">Policy model</h2></div><span className="flex items-center gap-1.5 font-mono text-[8px] uppercase text-[var(--accent-text)]"><span className="size-1.5 rounded-full bg-[var(--accent)]" aria-hidden="true" /> Modeled</span></div>
          <div className="space-y-3 p-4 sm:p-5">
            {POLICY_RULES.map((rule) => (
              <article key={rule.id} className="rounded-[14px] border border-white/[0.08] bg-black/[0.08] p-4">
                <div className="flex items-center justify-between gap-3"><h3 className="text-[11px] font-medium">{rule.name}</h3><CheckCircle2 aria-hidden="true" className="size-3.5 text-[var(--accent-text)]" /></div>
                <p className="mt-2 text-[9px] leading-4 text-[var(--foreground-muted)]">{rule.description}</p>
                <code className="mt-3 block overflow-wrap-anywhere rounded-lg bg-black/10 px-3 py-2 font-mono text-[8px] text-[var(--foreground-subtle)]">{rule.contract}</code>
              </article>
            ))}
          </div>
        </section>
      </div>

      <div className="mt-5 flex items-start gap-3 rounded-[16px] border border-white/[0.08] bg-white/[0.02] p-4">
        <Clock3 aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-[var(--accent-text)]" />
        <p className="text-[11px] leading-5 text-[var(--foreground-muted)]"><span className="font-medium text-[var(--foreground)]">No export reconciliation.</span> Observer parties receive relevant contract events as they happen. Participants outside the transaction receive nothing.</p>
      </div>
    </div>
  );
}
