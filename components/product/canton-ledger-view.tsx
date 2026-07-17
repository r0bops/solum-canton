"use client";

import { useEffect, useMemo, useState } from "react";
import {
  Check,
  CheckCircle2,
  Circle,
  Database,
  ExternalLink,
  LoaderCircle,
  Play,
  RefreshCw,
  ServerOff,
  ShieldCheck,
  TriangleAlert,
  Zap,
} from "lucide-react";
import { PageHeading } from "@/components/product/page-heading";
import type {
  CantonCommandResponse,
  CantonHarnessStatus,
  CantonLensProof,
  CantonPrivacyProof,
  CantonStepDefinition,
} from "@/lib/canton-types";

type CommandBody = { action: "reset" } | { action: "step"; step: number } | { action: "verify"; runId: string };

async function parseResponse<T>(response: Response): Promise<T> {
  const payload: unknown = await response.json().catch(() => ({}));
  if (!response.ok) {
    const message = typeof payload === "object" && payload !== null && "error" in payload && typeof payload.error === "string"
      ? payload.error
      : "The Canton command could not be completed.";
    throw new Error(message);
  }
  return payload as T;
}

async function loadHarnessStatus() {
  return parseResponse<CantonHarnessStatus>(await fetch("/api/canton", { cache: "no-store" }));
}

function connectionLabel(status: CantonHarnessStatus) {
  if (!status.enabled) return "Disabled";
  if (!status.configured) return "Configuration invalid";
  if (!status.connected) return "Harness offline";
  if (!status.ready) return "Participant unavailable";
  return `${status.ledgerMode === "devnet" ? "DevNet" : "Local Canton"} ready`;
}

function stepReceipt(status: CantonHarnessStatus, step: number) {
  return [...status.log].reverse().find((entry) => entry.step === step && entry.updateId);
}

function ProofPanel({ label, eyebrow, lenses, emptyMessage }: {
  label: string;
  eyebrow: string;
  lenses: CantonLensProof[];
  emptyMessage?: string;
}) {
  const contracts = lenses.flatMap((lens) => lens.contracts.map((contract) => ({ lens: lens.partyKey, contract })));
  return (
    <article className="flex min-h-[330px] min-w-0 flex-col overflow-hidden rounded-[18px] border border-white/[0.09] bg-black/[0.12]">
      <header className="border-b border-white/[0.08] px-4 py-3.5">
        <p className="font-mono text-[8px] uppercase tracking-[0.12em] text-[var(--foreground-subtle)]">{eyebrow}</p>
        <div className="mt-2 flex items-center justify-between gap-3">
          <h3 className="text-[13px] font-medium text-[var(--foreground)]">{label}</h3>
          <span className={`rounded-full px-2 py-1 font-mono text-[8px] ${contracts.length ? "bg-[var(--accent-soft)] text-[var(--accent-text)]" : "border border-white/[0.08] text-[var(--foreground-subtle)]"}`}>
            {contracts.length} {contracts.length === 1 ? "contract" : "contracts"}
          </span>
        </div>
      </header>
      {contracts.length ? (
        <div tabIndex={0} role="region" aria-label={`${label} contract details`} className="max-h-[460px] flex-1 space-y-4 overflow-y-auto p-4 focus-visible:outline-2 focus-visible:outline-offset-[-3px] focus-visible:outline-[var(--accent-text)]">
          {contracts.map(({ lens, contract }) => (
            <section key={`${lens}-${contract.contractId}`} aria-label={`${lens} ${contract.template}`} className="min-w-0">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <code className="font-mono text-[9px] text-[var(--accent-text)]">{contract.template}</code>
                {lenses.length > 1 && <span className="font-mono text-[7px] uppercase tracking-[0.08em] text-[var(--foreground-subtle)]">{lens.replaceAll("_", " ")}</span>}
              </div>
              <p className="mt-1 truncate font-mono text-[7px] text-[var(--foreground-subtle)]" title={contract.contractId}>{contract.contractId}</p>
              <dl className="mt-3 divide-y divide-white/[0.055] border-y border-white/[0.055]">
                {contract.fields.map(([field, value]) => (
                  <div key={field} className="grid grid-cols-[minmax(88px,0.7fr)_minmax(0,1.3fr)] gap-3 py-2 font-mono text-[8px] leading-4">
                    <dt className="overflow-wrap-anywhere text-[var(--foreground-subtle)]">{field}</dt>
                    <dd className="overflow-wrap-anywhere text-right text-[var(--foreground-muted)]">{value}</dd>
                  </div>
                ))}
              </dl>
            </section>
          ))}
        </div>
      ) : (
        <div className="flex flex-1 items-center justify-center p-6 text-center">
          <div>
            <Circle aria-hidden="true" className="mx-auto size-5 text-[var(--foreground-subtle)]" />
            <p className="mt-4 font-mono text-[10px] text-[var(--foreground-muted)]">{emptyMessage ?? "no current contracts"}</p>
            <p className="mt-2 text-[9px] leading-4 text-[var(--foreground-subtle)]">Absence is the query result; no record was redacted.</p>
          </div>
        </div>
      )}
    </article>
  );
}

export function CantonLedgerView() {
  const [status, setStatus] = useState<CantonHarnessStatus | null>(null);
  const [proof, setProof] = useState<CantonPrivacyProof | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  useEffect(() => {
    let active = true;
    void loadHarnessStatus()
      .then((next) => { if (active) setStatus(next); })
      .catch((reason: unknown) => { if (active) setError(reason instanceof Error ? reason.message : "Canton status is unavailable."); });
    return () => { active = false; };
  }, []);

  async function refresh() {
    setBusy("refresh");
    setError("");
    try {
      setStatus(await loadHarnessStatus());
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Canton status is unavailable.");
    } finally {
      setBusy(null);
    }
  }

  async function submitCommand(body: CommandBody) {
    const response = await fetch("/api/canton", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Solum-Command": "1" },
      body: JSON.stringify(body),
    });
    return parseResponse<CantonCommandResponse>(response);
  }

  async function startSession() {
    if (status?.session?.runId && !window.confirm("Start a new workflow session? Existing Canton contracts remain immutable and will not be deleted.")) return;
    setBusy("reset");
    setError("");
    setMessage("");
    try {
      const result = await submitCommand({ action: "reset" });
      if (result.action !== "reset") throw new Error("The harness returned an unexpected reset receipt.");
      setProof(null);
      setMessage(`${result.message} Run ${result.runId}.`);
      setStatus(await loadHarnessStatus());
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "The ledger session could not be started.");
    } finally {
      setBusy(null);
    }
  }

  async function runStep(step: CantonStepDefinition) {
    setBusy(`step-${step.step}`);
    setError("");
    setMessage("");
    try {
      const result = await submitCommand({ action: "step", step: step.step });
      if (result.action !== "step") throw new Error("The harness returned an unexpected step receipt.");
      setMessage(`${result.receipt.name} committed · ${result.receipt.updateId}`);
      setStatus(await loadHarnessStatus());
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "The ledger step could not be committed.");
      setStatus(await loadHarnessStatus().catch(() => status));
    } finally {
      setBusy(null);
    }
  }

  async function verify() {
    const runId = status?.session?.runId;
    if (!runId) return;
    setBusy("verify");
    setError("");
    setMessage("");
    try {
      const result = await submitCommand({ action: "verify", runId });
      if (result.action !== "verify") throw new Error("The harness returned an unexpected privacy result.");
      setProof(result.proof);
      setMessage("Per-party Canton ACS queries passed. The uninvolved LP received zero current-trade contracts.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "The participant privacy proof failed.");
    } finally {
      setBusy(null);
    }
  }

  const workflowSteps = status?.workflow?.steps ?? [];
  const nextStep = status?.session?.nextStep ?? 1;
  const complete = Boolean(status?.session && nextStep > workflowSteps.length && workflowSteps.length > 0);
  const regulatorLenses = useMemo(() => proof ? [proof.lenses.reg_seller, proof.lenses.reg_buyer].filter(Boolean) : [], [proof]);

  return (
    <div className="mx-auto w-full max-w-[1320px] space-y-6">
      <PageHeading
        eyebrow="Executable ledger evidence"
        title="Canton proof"
        description="Run the production Daml package against a configured Canton participant, inspect real update IDs, and verify disclosure with exact per-party ACS queries. This rail is separate from the multi-asset product simulation."
        action={status ? (
          <button type="button" onClick={refresh} disabled={busy !== null} className="button-secondary h-10 px-4 text-[10px] disabled:opacity-45">
            <RefreshCw aria-hidden="true" className={`size-3.5 ${busy === "refresh" ? "animate-spin" : ""}`} />
            Refresh
          </button>
        ) : undefined}
      />

      {error && <div role="alert" className="flex items-start gap-3 rounded-[14px] border border-[#b87878]/25 bg-[#b87878]/10 px-4 py-3 text-[11px] leading-5 text-[#ddb9b9]"><TriangleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" />{error}</div>}
      {message && <div role="status" className="flex items-start gap-3 rounded-[14px] border border-[rgba(184,212,194,0.16)] bg-[var(--accent-soft)] px-4 py-3 font-mono text-[9px] leading-5 text-[var(--accent-text)]"><CheckCircle2 aria-hidden="true" className="mt-0.5 size-4 shrink-0" />{message}</div>}

      {!status ? (
        <div className="product-panel flex min-h-[420px] items-center justify-center p-8 text-center">
          <LoaderCircle aria-hidden="true" className="size-6 animate-spin text-[var(--accent-text)]" />
          <span className="ml-3 text-sm text-[var(--foreground-muted)]">Checking the Canton participant…</span>
        </div>
      ) : !status.configured ? (
        <section className="product-panel overflow-hidden" aria-labelledby="canton-not-configured-title">
          <div className="grid min-h-[430px] gap-8 p-6 md:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] md:items-center md:p-10">
            <div>
              <span className="flex size-11 items-center justify-center rounded-[13px] border border-white/[0.08] bg-white/[0.025] text-[var(--foreground-subtle)]"><ServerOff aria-hidden="true" className="size-5" /></span>
              <p className="mt-6 font-mono text-[9px] uppercase tracking-[0.12em] text-[var(--foreground-subtle)]">{connectionLabel(status)}</p>
              <h2 id="canton-not-configured-title" className="mt-3 text-3xl font-medium tracking-[-0.045em]">No ledger claims without a ledger.</h2>
              <p className="mt-4 max-w-xl text-[13px] leading-6 text-[var(--foreground-muted)]">{status.message} The product workspace remains usable as an explicitly labeled closed browser simulation; this page never fabricates Canton receipts.</p>
            </div>
            <div className="rounded-[18px] border border-white/[0.08] bg-black/[0.12] p-5">
              <p className="font-mono text-[8px] uppercase tracking-[0.12em] text-[var(--accent-text)]">Server-side configuration</p>
              <pre className="mt-4 overflow-x-auto rounded-[12px] border border-white/[0.07] bg-black/20 p-4 font-mono text-[9px] leading-5 text-[var(--foreground-muted)]">{`SOLUM_CANTON_DEMO_ENABLED=true\nSOLUM_API_BASE=http://127.0.0.1:8080\n# DEMO_WRITE_TOKEN=<server-only token>`}</pre>
              <p className="mt-4 text-[10px] leading-5 text-[var(--foreground-subtle)]">Start the local sandbox and Go harness using the DevNet runbook. The browser receives scoped results through this same-origin proxy; the harness token never enters client JavaScript.</p>
            </div>
          </div>
        </section>
      ) : (
        <>
          <section className="grid gap-3 md:grid-cols-4" aria-labelledby="canton-connection-title">
            <h2 id="canton-connection-title" className="sr-only">Canton connection status</h2>
            {[
              { label: "Connection", value: connectionLabel(status), detail: status.message, positive: status.ready, icon: Database },
              { label: "Ledger mode", value: status.ledgerMode === "devnet" ? "HackCanton DevNet" : "Local Canton", detail: status.workflow?.closedSimulation ? "Closed integration harness" : "Workflow metadata unavailable", positive: status.connected, icon: ExternalLink },
              { label: "Payment rail", value: status.workflow?.tokenRail.harnessModel ?? "Unavailable", detail: status.workflow?.tokenRail.cip56Settlement ? "Live CIP-56 settlement" : "Test rail · not live CIP-56", positive: Boolean(status.workflow), icon: Zap },
              {
                label: "Session",
                value: status.session?.runId ?? "Not started",
                detail: status.session
                  ? status.session.nextStep > 6
                    ? "Workflow complete · 6 of 6"
                    : `Next ledger stage · ${status.session.nextStep} of 6`
                  : "No workflow contracts created",
                positive: Boolean(status.session),
                icon: ShieldCheck,
              },
            ].map(({ label, value, detail, positive, icon: Icon }) => (
              <article key={label} className="product-panel min-w-0 p-4 sm:p-5">
                <div className="flex items-start justify-between gap-3"><p className="product-kicker">{label}</p><Icon aria-hidden="true" className={`size-4 ${positive ? "text-[var(--accent-text)]" : "text-[var(--foreground-subtle)]"}`} /></div>
                <p className="mt-5 overflow-wrap-anywhere text-[15px] font-medium tracking-[-0.025em] text-[var(--foreground)]">{value}</p>
                <p className="mt-2 text-[9px] leading-4 text-[var(--foreground-subtle)]">{detail}</p>
              </article>
            ))}
          </section>

          <section className="product-panel overflow-hidden" aria-labelledby="canton-workflow-title">
            <div className="product-panel-heading flex-col items-start sm:flex-row sm:items-center">
              <div>
                <p className="product-kicker">Daml command sequence</p>
                <h2 id="canton-workflow-title" className="mt-1 text-xl font-medium tracking-[-0.035em]">Private LP-secondary atomic DvP</h2>
              </div>
              <button type="button" onClick={startSession} disabled={!status.ready || busy !== null} className="button-primary h-10 w-full px-4 text-[10px] disabled:cursor-not-allowed disabled:opacity-45 sm:w-auto">
                {busy === "reset" ? <LoaderCircle aria-hidden="true" className="size-3.5 animate-spin" /> : <Play aria-hidden="true" className="size-3.5" />}
                {status.session ? "New ledger session" : "Start ledger session"}
              </button>
            </div>

            {workflowSteps.length ? (
              <ol className="grid gap-px bg-white/[0.07] lg:grid-cols-2">
                {workflowSteps.map((step) => {
                  const committed = Boolean(status.session && step.step < nextStep);
                  const ready = Boolean(status.session && step.step === nextStep && status.ready);
                  const receipt = stepReceipt(status, step.step);
                  return (
                    <li key={step.step} className="min-w-0 bg-[rgba(14,19,21,0.98)] p-5">
                      <div className="flex items-start gap-4">
                        <span className={`flex size-9 shrink-0 items-center justify-center rounded-[11px] font-mono text-[10px] ${committed ? "bg-[var(--accent)] text-white" : ready ? "bg-[var(--accent-soft)] text-[var(--accent-text)]" : "border border-white/[0.08] text-[var(--foreground-subtle)]"}`}>
                          {committed ? <Check aria-hidden="true" className="size-4" /> : String(step.step).padStart(2, "0")}
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <h3 className="text-[13px] font-medium text-[var(--foreground)]">{step.name}</h3>
                            <span className={`rounded-full px-2 py-1 font-mono text-[7px] uppercase tracking-[0.08em] ${committed ? "bg-[var(--accent-soft)] text-[var(--accent-text)]" : "border border-white/[0.07] text-[var(--foreground-subtle)]"}`}>{committed ? "Committed" : ready ? "Ready" : "Waiting"}</span>
                          </div>
                          <p className="mt-2 text-[10px] leading-5 text-[var(--foreground-muted)]">{step.ledgerAction}</p>
                          <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 font-mono text-[8px] text-[var(--foreground-subtle)]"><span>controller · {step.controller}</span><span>{step.ledgerTransactions} ledger {step.ledgerTransactions === 1 ? "transaction" : "transactions"}</span><span>{step.atomic ? "atomic" : "setup"}</span></div>
                          {receipt?.updateId && <p className="mt-3 overflow-wrap-anywhere rounded-[9px] bg-black/15 px-3 py-2 font-mono text-[8px] leading-4 text-[var(--accent-text)]">update_id&nbsp;&nbsp;{receipt.updateId}</p>}
                          {ready && <button type="button" onClick={() => runStep(step)} disabled={busy !== null} className="button-primary mt-4 h-9 px-4 text-[10px] disabled:opacity-45">{busy === `step-${step.step}` ? <LoaderCircle aria-hidden="true" className="size-3 animate-spin" /> : <Play aria-hidden="true" className="size-3" />} Commit stage {step.step}</button>}
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ol>
            ) : (
              <div className="flex min-h-[260px] items-center justify-center p-8 text-center"><p className="max-w-lg text-sm leading-6 text-[var(--foreground-muted)]">Workflow metadata is unavailable. Restore the harness connection before issuing any command.</p></div>
            )}
          </section>

          <section className="rounded-[22px] border border-[rgba(184,212,194,0.13)] bg-[linear-gradient(145deg,rgba(20,27,28,0.92),rgba(12,17,18,0.9))] p-4 sm:p-6" aria-labelledby="live-privacy-title">
            <div className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <p className="product-kicker">Exact-party ACS verification</p>
                <h2 id="live-privacy-title" className="mt-2 text-2xl font-medium tracking-[-0.045em] sm:text-3xl">Same Canton ledger. Different delivered contracts.</h2>
                <p className="mt-3 max-w-3xl text-[11px] leading-5 text-[var(--foreground-muted)]">After atomic settlement, the server queries the current trade separately as seller, buyer, both jurisdiction regulators, and an uninvolved LP. This privileged test harness proves disclosure; it is not a role switch over one shared response.</p>
              </div>
              <button type="button" onClick={verify} disabled={!complete || busy !== null} className="button-primary h-10 shrink-0 px-4 text-[10px] disabled:cursor-not-allowed disabled:opacity-45">
                {busy === "verify" ? <LoaderCircle aria-hidden="true" className="size-3.5 animate-spin" /> : <ShieldCheck aria-hidden="true" className="size-3.5" />}
                {proof ? "Re-run privacy queries" : "Verify participant privacy"}
              </button>
            </div>

            {proof ? (
              <div className="mt-6">
                <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-[12px] border border-[rgba(184,212,194,0.13)] bg-[var(--accent-soft)] px-4 py-3">
                  <span className="flex items-center gap-2 text-[10px] font-medium text-[var(--accent-text)]"><CheckCircle2 aria-hidden="true" className="size-4" /> Canton privacy proof passed</span>
                  <code className="font-mono text-[8px] text-[var(--foreground-muted)]">{proof.tradeRef} · {new Date(proof.checkedAt).toISOString()}</code>
                </div>
                <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
                  <ProofPanel label="Seller" eyebrow="Full settlement record" lenses={[proof.lenses.seller]} />
                  <ProofPanel label="Buyer" eyebrow="Full settlement record" lenses={[proof.lenses.buyer]} />
                  <ProofPanel label="Regulators" eyebrow="Two price-free receipts" lenses={regulatorLenses} />
                  <ProofPanel label="Uninvolved LP" eyebrow="Participant query" lenses={[proof.lenses.uninvolved_lp]} emptyMessage="no contracts found" />
                </div>
              </div>
            ) : (
              <div className="mt-6 flex min-h-[170px] items-center justify-center rounded-[16px] border border-dashed border-white/[0.09] bg-black/[0.08] p-6 text-center">
                <div>{complete ? <ShieldCheck aria-hidden="true" className="mx-auto size-6 text-[var(--accent-text)]" /> : <Circle aria-hidden="true" className="mx-auto size-5 text-[var(--foreground-subtle)]" />}<p className="mt-4 text-[12px] text-[var(--foreground)]">{complete ? "Settlement committed. Privacy queries are ready." : "Complete all six Canton stages to unlock the per-party proof."}</p></div>
              </div>
            )}
          </section>

          <aside className="flex items-start gap-3 rounded-[14px] border border-[#a88963]/20 bg-[#a88963]/[0.07] px-4 py-3 text-[10px] leading-5 text-[#c8b59d]">
            <TriangleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
            <span><strong className="font-medium text-[#d8c7b1]">Token boundary:</strong> this executable harness uses the repository&apos;s Solum.Ceth test contracts. It proves Canton transactions, atomic DvP, and privacy, but it is not the live onRails CIP-56 cETH rail.</span>
          </aside>
        </>
      )}
    </div>
  );
}
