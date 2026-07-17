"use client";

import { useState } from "react";
import Link from "next/link";
import {
  ArrowDownUp,
  ArrowLeft,
  ArrowLeftRight,
  Check,
  CheckCircle2,
  Circle,
  ClipboardCopy,
  Database,
  FastForward,
  FileText,
  Grid3X3,
  Landmark,
  LoaderCircle,
  Lock,
  Play,
  ShieldCheck,
  User,
  Users,
  X,
  Zap,
} from "lucide-react";
import { useProduct } from "@/components/product/product-provider";
import { StatusBadge } from "@/components/product/status-badge";
import {
  formatCethScaled,
  formatDate,
  formatDateTime,
  formatPriceScaled,
  formatUnits,
  getOpportunity,
  getRole,
  transactionAmountScaled,
  WORKFLOW_STEPS,
  type ProductRole,
  type ProductTransaction,
} from "@/lib/product";
import {
  allTransactionContracts,
  partyForLens,
  queryTransactionAsLens,
  type PrivacyLens,
} from "@/lib/participant-query";

type LedgerView = "contracts" | "matrix";

const pendingStepHeadings: Record<string, string> = {
  "directed-offer": "Ready to create the private offer",
  "funds-reserved": "Awaiting buyer funds",
  "consent-requested": "Ready for GP submission",
  "consent-recorded": "GP approval required",
  "atomic-settlement": "Ready for atomic settlement",
};

const updateTitles = {
  directed_offer: "Directed offer created",
  funds_reserved: "Buyer funds reserved",
  consent_requested: "GP consent requested",
  consent_approved: "GP approval recorded",
  atomic_settlement: "Atomic DvP committed",
  consent_rejected: "Transfer rejected by GP",
  offer_cancelled: "Private offer cancelled",
} as const;

function lensDetailsFor(transaction: ProductTransaction) {
  return [
    { id: "seller", label: "Seller", party: partyForLens(transaction, "seller"), icon: User },
    { id: "buyer", label: "Buyer", party: partyForLens(transaction, "buyer"), icon: Users },
    { id: "gp", label: "GP", party: partyForLens(transaction, "gp"), icon: ShieldCheck },
    { id: "regulator", label: "Regulator", party: partyForLens(transaction, "regulator"), icon: Landmark },
    { id: "uninvolved", label: "Uninvolved LP", party: partyForLens(transaction, "uninvolved"), icon: X },
  ] as const satisfies ReadonlyArray<{ id: PrivacyLens; label: string; party: string; icon: typeof User }>;
}

function PrivacyViewer({ transaction, activeRole }: { transaction: ProductTransaction; activeRole: ProductRole }) {
  const [lens, setLens] = useState<PrivacyLens>(activeRole);
  const [view, setView] = useState<LedgerView>("contracts");
  const [copyMessage, setCopyMessage] = useState("");
  const lensDetails = lensDetailsFor(transaction);
  const queryResults = lensDetails.map((item) => ({ ...item, result: queryTransactionAsLens(transaction, item.id) }));
  const contracts = queryTransactionAsLens(transaction, lens).contracts;
  const lensDetail = lensDetails.find((item) => item.id === lens) ?? lensDetails[0];
  const templates = allTransactionContracts(transaction);

  async function copy(value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopyMessage("Contract ID copied.");
    } catch {
      setCopyMessage("Clipboard unavailable. Select the contract ID to copy it manually.");
    }
  }

  return (
    <section aria-labelledby="privacy-lens-title" className="product-panel mt-5 overflow-hidden">
      <div className="product-panel-heading flex-wrap">
        <div>
          <p className="product-kicker">Privileged test harness · outside participant scope</p>
          <h2 id="privacy-lens-title" className="mt-1 text-2xl font-medium tracking-[-0.04em]">Privacy lens</h2>
          <p className="mt-2 max-w-2xl text-[11px] leading-5 text-[var(--foreground-muted)]">This closed-demo test harness sits outside every participant product view. It runs the same contract query against exact test-party identities so the privacy boundary can be inspected without implying universal ledger access.</p>
        </div>
        <div className="inline-flex rounded-full border border-white/[0.08] bg-black/10 p-1" aria-label="Ledger display mode">
          <button type="button" aria-pressed={view === "contracts"} onClick={() => setView("contracts")} className={`product-filter-tab ${view === "contracts" ? "product-filter-tab-active" : ""}`}><FileText aria-hidden="true" className="size-3" /> Contracts</button>
          <button type="button" aria-pressed={view === "matrix"} onClick={() => setView("matrix")} className={`product-filter-tab ${view === "matrix" ? "product-filter-tab-active" : ""}`}><Grid3X3 aria-hidden="true" className="size-3" /> Matrix</button>
        </div>
      </div>

      <div className="border-b border-white/[0.08] p-4 sm:p-5">
        <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-5">
          {queryResults.map(({ id, label, party, icon: Icon, result }) => {
            const active = lens === id;
            const resultCount = result.contracts.length;
            return (
              <button key={id} type="button" aria-pressed={active} onClick={() => setLens(id)} className={`privacy-role-button ${active ? "privacy-role-button-active" : ""}`}>
                <span className={`flex size-8 shrink-0 items-center justify-center rounded-lg ${active ? "bg-[var(--accent-soft)] text-[var(--accent-text)]" : "bg-white/[0.025] text-[var(--foreground-subtle)]"}`}><Icon aria-hidden="true" className="size-3.5" strokeWidth={1.6} /></span>
                <span className="min-w-0 flex-1 text-left"><span className="block truncate text-[11px] font-medium">{label}</span><span className="mt-0.5 block truncate font-mono text-[8px] text-[var(--foreground-subtle)]">{party}</span></span>
                <span className="font-mono text-[9px] text-[var(--foreground-subtle)]">{resultCount}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="min-h-[420px] p-4 sm:p-5" aria-live="polite">
        <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
          <div><p className="text-sm font-medium">{lensDetail.label} ledger view</p><p className="mt-1 font-mono text-[9px] text-[var(--foreground-subtle)]">{lensDetail.party} · committed contract history</p></div>
          <span className="font-mono text-[9px] text-[var(--accent-text)]">{contracts.length} {contracts.length === 1 ? "result" : "results"}</span>
        </div>

        {view === "contracts" ? (
          contracts.length > 0 ? (
            <div className="grid gap-3 xl:grid-cols-2">
              {contracts.map((contract) => (
                <article key={contract.id} className="ledger-contract">
                  <div className="flex items-start justify-between gap-3 border-b border-white/[0.08] px-4 py-3.5">
                    <div><p className="font-mono text-[8px] uppercase tracking-[0.1em] text-[var(--accent-text)]">{contract.template}</p><h3 className="mt-1 text-sm font-medium">{contract.title}</h3><p className="mt-0.5 text-[9px] text-[var(--foreground-subtle)]">{contract.subtitle}</p></div>
                    <Database aria-hidden="true" className="size-4 shrink-0 text-[var(--foreground-subtle)]" strokeWidth={1.5} />
                  </div>
                  <div className="p-4">
                    <div className="mb-4 flex min-w-0 items-center justify-between gap-3 rounded-lg border border-white/[0.07] bg-black/10 px-3 py-1.5"><code className="min-w-0 select-all truncate font-mono text-[9px] text-[var(--foreground-muted)]">{contract.id}</code><button type="button" onClick={() => copy(contract.id)} aria-label={`Copy ${contract.template} contract ID`} className="inline-flex size-9 shrink-0 items-center justify-center rounded-lg text-[var(--foreground-subtle)] hover:bg-white/[0.04] hover:text-[var(--foreground)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-text)]"><ClipboardCopy aria-hidden="true" className="size-3.5" /></button></div>
                    <dl className="grid grid-cols-[100px_minmax(0,1fr)] gap-x-3 gap-y-2 font-mono text-[9px] leading-[1.55] sm:text-[10px]">
                      {contract.fields.map(([label, value]) => <div key={label} className="contents"><dt className="text-[var(--foreground-subtle)]">{label}</dt><dd className="overflow-wrap-anywhere text-[var(--foreground)]">{value}</dd></div>)}
                    </dl>
                  </div>
                </article>
              ))}
            </div>
          ) : (
            <div className="flex min-h-[340px] items-center justify-center rounded-[17px] border border-dashed border-white/[0.09] bg-black/[0.08] p-7 text-center">
              <div className="max-w-sm"><span className="mx-auto flex size-11 items-center justify-center rounded-full border border-white/[0.08] bg-white/[0.025] text-[var(--foreground-subtle)]"><Database aria-hidden="true" className="size-4" /></span><h3 className="mt-5 font-mono text-sm">{lens === "uninvolved" ? "no contracts found" : "No visible contracts"}</h3><p className="mt-2 text-[11px] leading-5 text-[var(--foreground-muted)]">{lens === "uninvolved" ? "This result is produced by an exact-party query. Nothing is blurred, locked, or redacted—the trade does not exist in this participant view." : "This transaction has not produced a contract witnessed by this exact party."}</p></div>
            </div>
          )
        ) : templates.length > 0 ? (
          <div>
            <p className="mb-2 text-[9px] text-[var(--foreground-subtle)] sm:hidden">Scroll horizontally to compare party results.</p>
            <div className="overflow-x-auto rounded-[15px] border border-white/[0.09] focus-within:ring-2 focus-within:ring-[var(--accent-text)]" tabIndex={0} aria-label="Scrollable contract visibility matrix">
              <table className="w-full min-w-[720px] border-collapse text-left">
                <caption className="sr-only">Contract visibility by transaction participant</caption>
                <thead className="bg-white/[0.025]"><tr><th className="px-4 py-3 font-mono text-[8px] font-normal uppercase tracking-[0.1em] text-[var(--foreground-subtle)]">Contract</th>{lensDetails.map((item) => <th key={item.id} className="px-3 py-3 text-center text-[9px] font-medium text-[var(--foreground-muted)]">{item.label}</th>)}</tr></thead>
                <tbody>{templates.map((template) => <tr key={template.id} className="border-t border-white/[0.08]"><th scope="row" className="px-4 py-4 font-normal"><span className="block text-[11px] font-medium">{template.template}</span><span className="mt-1 block max-w-[190px] truncate font-mono text-[8px] text-[var(--foreground-subtle)]">{template.id}</span></th>{queryResults.map((item) => { const visible = item.result.contracts.some((record) => record.id === template.id); return <td key={item.id} className="px-3 py-4 text-center"><span className="sr-only">{visible ? "Visible" : "Not visible"}</span>{visible ? <Check aria-hidden="true" className="mx-auto size-4 text-[var(--accent-text)]" /> : <span aria-hidden="true" className="text-[var(--foreground-subtle)]">—</span>}</td>; })}</tr>)}</tbody>
              </table>
            </div>
            <p className="mt-4 text-[11px] leading-5 text-[var(--foreground-muted)]">Each column is composed by running the same query for that exact party. The matrix exists only in this closed demo inspector.</p>
          </div>
        ) : <div className="flex min-h-[340px] items-center justify-center text-[12px] text-[var(--foreground-muted)]">No contracts have been created yet.</div>}
      </div>
      <p className={`border-t border-white/[0.07] px-5 py-3 text-[10px] text-[var(--foreground-muted)] ${copyMessage ? "block" : "sr-only"}`} role="status" aria-live="polite">{copyMessage || "Clipboard status"}</p>
    </section>
  );
}

export function TransactionWorkspace({ transactionId }: { transactionId: string }) {
  const { hydrated, role, participant, assumeTransactionRole, isTransactionVisible, getTransaction, busyTransactionId, advanceTransaction, runRemainingTransaction, verifyTransaction, rejectTransaction, requestJointCancellation, cancelTransaction } = useProduct();
  const [rejectionReason, setRejectionReason] = useState("");
  const transaction = getTransaction(transactionId);
  const busy = busyTransactionId === transactionId;
  const commandInProgress = busyTransactionId !== null;

  if (!hydrated) {
    return <div className="product-panel flex min-h-[520px] items-center justify-center"><LoaderCircle aria-hidden="true" className="size-5 animate-spin text-[var(--accent-text)]" /><span className="ml-3 text-sm text-[var(--foreground-muted)]">Restoring transaction…</span></div>;
  }

  if (!transaction) {
    return <div className="product-panel flex min-h-[520px] items-center justify-center p-8 text-center"><div><Lock aria-hidden="true" className="mx-auto size-8 text-[var(--foreground-subtle)]" /><h1 className="mt-5 text-2xl font-medium tracking-[-0.04em]">Transaction not found</h1><p className="mt-2 text-sm text-[var(--foreground-muted)]">It may have been reset, cancelled, or never delivered to this browser.</p><Link href="/app/transactions" className="button-secondary mt-6 h-10 px-5 text-[12px]"><ArrowLeft aria-hidden="true" className="size-3.5" /> Back to settlements</Link></div></div>;
  }

  if (!isTransactionVisible(transaction)) {
    return <div className="product-panel flex min-h-[520px] items-center justify-center p-8 text-center"><div className="max-w-md"><Lock aria-hidden="true" className="mx-auto size-8 text-[var(--foreground-subtle)]" /><h1 className="mt-5 text-2xl font-medium tracking-[-0.04em]">Not available to this participant</h1><p className="mt-3 text-sm leading-6 text-[var(--foreground-muted)]">The active {getRole(role).label} identity ({participant.party}) was not sent a contract for this transfer. Solum does not substitute a redacted record.</p><Link href="/app/transactions" className="button-secondary mt-6 h-10 px-5 text-[12px]"><ArrowLeft aria-hidden="true" className="size-3.5" /> Participant queue</Link></div></div>;
  }

  const opportunity = getOpportunity(transaction.assetId);
  const currentStep = WORKFLOW_STEPS[transaction.progress];
  const requiredRole = currentStep?.actorRole;
  const canAct = !requiredRole || requiredRole === role;
  const complete = transaction.progress >= WORKFLOW_STEPS.length;
  const terminal = transaction.state === "rejected" || transaction.state === "cancelled";
  const regulatorView = role === "regulator";
  const visibleUpdates = regulatorView
    ? transaction.updates.filter((update) => update.kind === "atomic_settlement")
    : transaction.updates;
  const jointCancellationStage = transaction.progress === 2 || transaction.progress === 4;
  const sellerCancellationStage = transaction.progress === 1 || transaction.progress === 3;

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link href="/app/transactions" className="product-text-link"><ArrowLeft aria-hidden="true" className="size-3.5" /> All settlements</Link>
        <div className="flex items-center gap-2"><StatusBadge state={transaction.state} /><code className="font-mono text-[9px] text-[var(--foreground-subtle)]">{transaction.id}</code></div>
      </div>

      <section className="mt-5 border-b border-white/[0.08] pb-7" aria-labelledby="transaction-title">
        <p className="font-mono text-[9px] uppercase tracking-[0.14em] text-[var(--accent-text)]">Directed transfer · {transaction.jurisdiction}</p>
        <h1 id="transaction-title" className="mt-3 text-[clamp(2.5rem,5vw,4.8rem)] leading-[0.98] font-normal tracking-[-0.055em]">{regulatorView ? `${opportunity?.assetClass ?? "Private Markets"} settlement` : opportunity?.name ?? "Private fund interest"}</h1>
        <div className="mt-5 grid max-w-3xl grid-cols-2 gap-4 sm:grid-cols-4">
          <dl><dt className="text-[9px] text-[var(--foreground-subtle)]">Units</dt><dd className="mt-1.5 font-mono text-[11px]">{formatUnits(transaction.units)}</dd></dl>
          <dl><dt className="text-[9px] text-[var(--foreground-subtle)]">{regulatorView ? "Jurisdiction" : "Price / unit"}</dt><dd className="mt-1.5 font-mono text-[11px]">{regulatorView ? transaction.jurisdiction : formatPriceScaled(transaction.pricePerUnitScaled)}</dd></dl>
          <dl><dt className="text-[9px] text-[var(--foreground-subtle)]">{regulatorView ? "Role" : "Consideration"}</dt><dd className="mt-1.5 font-mono text-[11px]">{regulatorView ? "Observer" : formatCethScaled(transactionAmountScaled(transaction))}</dd></dl>
          <dl><dt className="text-[9px] text-[var(--foreground-subtle)]">{regulatorView ? "Settled" : "Updated"}</dt><dd className="mt-1.5 text-[10px] text-[var(--foreground-muted)]">{formatDateTime(regulatorView ? transaction.settledAt ?? transaction.updatedAt : transaction.updatedAt)}</dd></dl>
        </div>
      </section>

      <div className="mt-5 grid items-start gap-5 xl:grid-cols-[350px_minmax(0,1fr)]">
        <section aria-labelledby="workflow-title" className="product-panel overflow-hidden xl:sticky xl:top-[116px]">
          <div className="product-panel-heading">
            <div><p className="product-kicker">Invariant-checked simulation</p><h2 id="workflow-title" className="mt-1 text-xl font-medium tracking-[-0.035em]">Settlement rail</h2></div>
            <span className="font-mono text-[10px] text-[var(--accent-text)]">{transaction.progress}/{WORKFLOW_STEPS.length}</span>
          </div>
          <div className="px-5 pt-4"><div className="h-1 overflow-hidden rounded-full bg-white/[0.055]"><div className="h-full rounded-full bg-[var(--accent)] transition-[width] duration-300" style={{ width: `${(transaction.progress / WORKFLOW_STEPS.length) * 100}%` }} /></div></div>
          <ol className="space-y-1 p-4">
            {WORKFLOW_STEPS.map((step, index) => {
              const done = index < transaction.progress;
              const current = index === transaction.progress && !terminal;
              return <li key={step.id} aria-current={current ? "step" : undefined} className={`transaction-step ${current ? "transaction-step-current" : ""} ${done ? "transaction-step-done" : ""}`}><span className={`flex size-7 shrink-0 items-center justify-center rounded-[9px] border ${done ? "border-[rgba(184,212,194,0.14)] bg-[var(--accent-soft)] text-[var(--accent-text)]" : "border-white/[0.08] bg-white/[0.025] text-[var(--foreground-subtle)]"}`}>{done ? <><Check aria-hidden="true" className="size-3.5" /><span className="sr-only">Completed</span></> : busy && current ? <LoaderCircle aria-hidden="true" className="size-3.5 animate-spin" /> : <span className="font-mono text-[9px]">{index + 1}</span>}</span><span className="min-w-0"><span className="flex flex-wrap items-center gap-x-2"><span className="text-[11px] font-medium">{step.shortTitle}</span><span className="font-mono text-[8px] uppercase tracking-[0.08em] text-[var(--foreground-subtle)]">{step.actor}</span></span><span className="mt-1 block text-[10px] leading-4 text-[var(--foreground-muted)]">{done ? step.result : step.description}</span></span></li>;
            })}
          </ol>

          {!complete && !terminal && currentStep && (
            <div className="border-t border-white/[0.08] p-4">
              {transaction.cancellationRequestedAt ? (
                role === "buyer" ? (
                  <button type="button" onClick={() => cancelTransaction(transaction.id)} disabled={commandInProgress} className="button-primary h-10 w-full px-4 text-[12px] disabled:opacity-45">Countersign &amp; cancel <X aria-hidden="true" className="size-3.5" /></button>
                ) : (
                  <button type="button" onClick={() => assumeTransactionRole(transaction.id, "buyer")} disabled={commandInProgress} className="button-primary h-10 w-full px-4 text-[12px] disabled:opacity-45">Switch to Buyer to countersign <ArrowLeftRight aria-hidden="true" className="size-3.5" /></button>
                )
              ) : !canAct && requiredRole ? (
                <button type="button" onClick={() => assumeTransactionRole(transaction.id, requiredRole)} disabled={commandInProgress} className="button-primary h-10 w-full px-4 text-[12px] disabled:opacity-45">Switch to {currentStep.actor} <ArrowLeftRight aria-hidden="true" className="size-3.5" /></button>
              ) : (
                <button type="button" onClick={() => advanceTransaction(transaction.id)} disabled={commandInProgress} className="button-primary h-10 w-full px-4 text-[12px] disabled:cursor-wait disabled:opacity-50">{busy ? <LoaderCircle aria-hidden="true" className="size-3.5 animate-spin" /> : <Play aria-hidden="true" className="size-3.5" fill="currentColor" />}{currentStep.actionLabel}</button>
              )}
              {transaction.progress === 3 && role === "gp" && !transaction.cancellationRequestedAt && (
                <div className="mt-3 rounded-[13px] border border-white/[0.08] bg-black/[0.08] p-3">
                  <label htmlFor="rejection-reason" className="text-[9px] text-[var(--foreground-muted)]">Rejection reason</label>
                  <textarea id="rejection-reason" value={rejectionReason} onChange={(event) => setRejectionReason(event.target.value)} maxLength={280} rows={2} placeholder="State the transfer restriction" className="mt-2 w-full resize-none rounded-[10px] border border-white/[0.09] bg-black/10 px-3 py-2 text-[10px] leading-4 text-[var(--foreground)] outline-none placeholder:text-[var(--foreground-subtle)] focus:border-[rgba(184,212,194,0.35)] focus:ring-2 focus:ring-[rgba(74,122,99,0.18)]" />
                  <button type="button" onClick={() => rejectTransaction(transaction.id, rejectionReason)} disabled={commandInProgress || rejectionReason.trim().length < 4} className="mt-2 inline-flex h-9 w-full items-center justify-center gap-2 rounded-full border border-white/[0.08] text-[10px] text-[var(--foreground-muted)] hover:border-white/[0.16] hover:text-[var(--foreground)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-text)] disabled:cursor-not-allowed disabled:opacity-40"><X aria-hidden="true" className="size-3.5" /> Reject transfer</button>
                </div>
              )}
              {!transaction.cancellationRequestedAt && <button type="button" onClick={() => runRemainingTransaction(transaction.id)} disabled={commandInProgress} className="mt-2 product-quiet-button w-full"><FastForward aria-hidden="true" className="size-3.5" /> Run end-to-end demo</button>}
              {role === "seller" && sellerCancellationStage && <button type="button" onClick={() => cancelTransaction(transaction.id)} disabled={commandInProgress} className="mt-2 inline-flex h-8 w-full items-center justify-center text-[10px] text-[var(--foreground-subtle)] hover:text-[var(--foreground-muted)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-text)]">Cancel {transaction.progress === 1 ? "offer" : "transfer request"}</button>}
              {role === "seller" && jointCancellationStage && !transaction.cancellationRequestedAt && <button type="button" onClick={() => requestJointCancellation(transaction.id)} disabled={commandInProgress} className="mt-2 inline-flex h-8 w-full items-center justify-center text-[10px] text-[var(--foreground-subtle)] hover:text-[var(--foreground-muted)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-text)]">Request joint cancellation</button>}
            </div>
          )}
          {complete && !terminal && <div className="border-t border-white/[0.08] p-4"><div className="flex items-center gap-3 rounded-xl border border-[rgba(184,212,194,0.14)] bg-[var(--accent-soft)] p-3 text-[var(--accent-text)]"><CheckCircle2 aria-hidden="true" className="size-4" /><span className="text-[11px] font-medium">Atomic settlement committed</span></div>{transaction.verifiedAt ? <p className="mt-3 overflow-wrap-anywhere font-mono text-[8px] leading-4 text-[var(--foreground-subtle)]">privacy_proof&nbsp;&nbsp;{transaction.verificationId}</p> : <button type="button" onClick={() => verifyTransaction(transaction.id)} disabled={commandInProgress} className="button-secondary mt-3 h-10 w-full px-4 text-[11px] disabled:opacity-45"><ShieldCheck aria-hidden="true" className="size-3.5" /> Run privacy test harness</button>}</div>}
          {terminal && <div className="border-t border-white/[0.08] p-4"><p className="text-[11px] leading-5 text-[var(--foreground-muted)]">This transaction is closed. No ownership or cETH movement occurred.</p>{transaction.rejectionReason && <p className="mt-3 rounded-lg border border-white/[0.07] bg-black/10 p-2.5 text-[9px] leading-4 text-[var(--foreground-subtle)]">Reason · {transaction.rejectionReason}</p>}</div>}
        </section>

        <div className="min-w-0 space-y-5">
          <section aria-labelledby="action-context-title" className="product-panel overflow-hidden">
            <div className="product-panel-heading"><div><p className="product-kicker">Current state</p><h2 id="action-context-title" className="mt-1 text-2xl font-medium tracking-[-0.04em]">{terminal ? `Transaction ${transaction.state}` : complete ? transaction.verifiedAt ? "Privacy proof complete" : "Atomic settlement committed" : currentStep ? pendingStepHeadings[currentStep.id] : "Transaction ready"}</h2></div>{currentStep && !terminal && <span className="rounded-full border border-white/[0.08] px-2.5 py-1 font-mono text-[8px] uppercase tracking-[0.08em] text-[var(--foreground-subtle)]">Signer · {currentStep.actor}</span>}</div>
            <div className="grid gap-px bg-white/[0.075] md:grid-cols-3">
              <div className="bg-[rgba(14,19,21,0.98)] p-5"><p className="text-[9px] text-[var(--foreground-subtle)]">Seller</p><p className="mt-2 font-mono text-[10px]">{transaction.seller}</p><p className="mt-2 text-[9px] leading-4 text-[var(--foreground-muted)]">{regulatorView ? "Scoped settlement party" : `Transfers ${formatUnits(transaction.units)} fund units`}</p></div>
              <div className="bg-[rgba(14,19,21,0.98)] p-5"><p className="text-[9px] text-[var(--foreground-subtle)]">Buyer</p><p className="mt-2 font-mono text-[10px]">{transaction.buyer}</p><p className="mt-2 text-[9px] leading-4 text-[var(--foreground-muted)]">{regulatorView ? "Scoped settlement party" : `Pays ${formatCethScaled(transactionAmountScaled(transaction))}`}</p></div>
              <div className="bg-[rgba(14,19,21,0.98)] p-5"><p className="text-[9px] text-[var(--foreground-subtle)]">Observer scope</p><p className="mt-2 font-mono text-[10px]">{transaction.regulatorParty}</p><p className="mt-2 text-[9px] leading-4 text-[var(--foreground-muted)]">Receives only the price-free {transaction.jurisdiction} receipt</p></div>
            </div>
            {!regulatorView && <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/[0.075] bg-black/[0.07] px-5 py-3"><p className="text-[9px] text-[var(--foreground-muted)]"><span className="text-[var(--foreground-subtle)]">InvestorCredential</span> · buyer / regulator / jurisdiction binding</p><p className="overflow-wrap-anywhere font-mono text-[8px] text-[var(--accent-text)]">{transaction.buyerCredentialRef} · valid to {formatDate(transaction.buyerCredentialValidUntil)}</p></div>}
          </section>

          <div className="grid gap-5 lg:grid-cols-2">
            <section aria-labelledby="atomic-receipt-title" className="product-panel p-5">
              <div className="flex items-start justify-between gap-4"><div><p className="product-kicker">DvP receipt</p><h2 id="atomic-receipt-title" className="mt-1 text-xl font-medium tracking-[-0.035em]">Atomic settlement</h2></div><span className={`product-status-badge ${transaction.progress >= 5 ? "product-status-positive" : ""}`}>{transaction.progress >= 5 ? "Committed" : "Pending"}</span></div>
              <div className="mt-5 space-y-2">
                {[
                  { label: "Payment", value: regulatorView ? "Payment leg confirmed in atomic DvP" : `${formatCethScaled(transactionAmountScaled(transaction))} · Buyer → Seller`, icon: ArrowDownUp },
                  { label: "Delivery", value: `${formatUnits(transaction.units)} fund units · Seller → Buyer`, icon: Zap },
                  { label: "Audit", value: regulatorView ? `Scoped receipt · ${transaction.jurisdiction}` : transaction.consentRef ? `GP consent · ${transaction.consentRef}` : `Scoped receipt · ${transaction.jurisdiction}`, icon: ShieldCheck },
                ].map(({ label, value, icon: Icon }) => <div key={label} className="flex items-center gap-3 rounded-xl border border-white/[0.07] bg-black/[0.08] p-3"><span className={`flex size-8 shrink-0 items-center justify-center rounded-lg ${transaction.progress >= 5 ? "bg-[var(--accent-soft)] text-[var(--accent-text)]" : "bg-white/[0.025] text-[var(--foreground-subtle)]"}`}><Icon aria-hidden="true" className="size-3.5" strokeWidth={1.6} /></span><span className="min-w-0 flex-1"><span className="block text-[10px] font-medium">{label}</span><span className="mt-0.5 block text-[9px] leading-4 text-[var(--foreground-muted)]">{transaction.progress >= 5 ? value : "Waiting for atomic commit"}</span></span>{transaction.progress >= 5 ? <Check aria-hidden="true" className="size-3.5 text-[var(--accent-text)]" /> : <Circle aria-hidden="true" className="size-3 text-[var(--foreground-subtle)]" />}</div>)}
              </div>
            </section>

            <section aria-labelledby="update-log-title" className="product-panel p-5">
              <div><p className="product-kicker">{regulatorView ? "Observer event" : "Participant audit trail"}</p><h2 id="update-log-title" className="mt-1 text-xl font-medium tracking-[-0.035em]">{regulatorView ? "Scoped receipt update" : "Committed updates"}</h2></div>
              <div className="mt-5 max-h-[246px] space-y-2 overflow-y-auto pr-1">
                {visibleUpdates.length > 0 ? [...visibleUpdates].reverse().map((update) => {
                  const updateTitle = regulatorView
                    ? "Scoped settlement receipt created"
                    : update.kind === "offer_cancelled" && transaction.progress >= 3
                      ? transaction.cancellationMode === "joint" ? "Approved transfer cancelled jointly" : "Transfer request cancelled"
                      : updateTitles[update.kind];
                  return <div key={update.id} className="rounded-xl border border-white/[0.07] bg-black/[0.08] p-3"><div className="flex items-center justify-between gap-3"><span className="text-[10px] font-medium">{updateTitle}</span><Check aria-hidden="true" className="size-3 text-[var(--accent-text)]" /></div><div className="mt-1.5 flex items-center justify-between gap-3"><code className="min-w-0 truncate font-mono text-[8px] text-[var(--foreground-subtle)]">{update.id}</code><span className="shrink-0 text-[8px] text-[var(--foreground-subtle)]">{update.actor}</span></div></div>;
                }) : <div className="flex min-h-[160px] items-center justify-center rounded-xl border border-dashed border-white/[0.08] text-[11px] text-[var(--foreground-subtle)]">No visible receipt update.</div>}
              </div>
            </section>
          </div>
        </div>
      </div>

      <PrivacyViewer key={`${transaction.id}-${role}`} transaction={transaction} activeRole={role} />
    </div>
  );
}
