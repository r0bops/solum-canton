"use client";

import Link from "next/link";
import { ArrowRight, ArrowUpRight, Briefcase, CheckCircle2, CircleDollarSign, Clock3, Eye, Layers, ShieldCheck } from "lucide-react";
import { AssetVisual } from "@/components/product/asset-visual";
import { useProduct } from "@/components/product/product-provider";
import { StatusBadge } from "@/components/product/status-badge";
import {
  formatCeth,
  formatCethScaled,
  formatDateTime,
  formatUnits,
  getOpportunity,
  OPPORTUNITIES,
  transactionAmountScaled,
  transactionHasPendingWorkflow,
  WORKFLOW_STEPS,
} from "@/lib/product";

const roleStories = {
  seller: {
    eyebrow: "Seller workspace",
    title: "Liquidity, without exposure.",
    description: "Manage fund positions, invite one qualified buyer, and follow every consent and settlement action without announcing your intent to the market.",
    action: "Review portfolio",
    href: "/app/portfolio",
  },
  buyer: {
    eyebrow: "Buyer workspace",
    title: "Private access, with clean settlement.",
    description: "Review pre-cleared opportunities and directed invitations, reserve cETH, and receive fund units only when every transfer condition is satisfied.",
    action: "Explore opportunities",
    href: "/app/market",
  },
  gp: {
    eyebrow: "Fund manager workspace",
    title: "Consent, captured at source.",
    description: "Review eligibility and transfer terms in one queue. Your decision becomes an auditable ledger action before ownership can move.",
    action: "Open consent queue",
    href: "/app/compliance",
  },
  regulator: {
    eyebrow: "Observer workspace",
    title: "Oversight with a boundary.",
    description: "Inspect the contracts assigned to your jurisdiction in real time—without export files, decryption keys, or a full-market view.",
    action: "View scoped records",
    href: "/app/compliance",
  },
} as const;

export function DashboardView() {
  const { role, participant, visibleTransactions, buyerAvailableCethScaled, holdingsFor, visibleActivity } = useProduct();
  const story = roleStories[role];
  const roleDetails = participant;
  const activeTransactions = visibleTransactions.filter(transactionHasPendingWorkflow);
  const holdings = role === "seller" || role === "buyer" ? holdingsFor(role) : [];
  const portfolioNav = holdings.reduce((total, holding) => total + holding.units * (getOpportunity(holding.assetId)?.navPerUnit ?? 0), 0);
  const pendingConsents = visibleTransactions.filter((transaction) => transaction.progress === 3 && transaction.state === "consent_pending").length;
  const dashboardOpportunities = role === "gp"
    ? OPPORTUNITIES.filter((opportunity) => opportunity.managerParty === participant.party)
    : role === "regulator"
      ? []
      : OPPORTUNITIES.slice(0, 3);
  const nextTask = activeTransactions.find((transaction) => {
    const step = WORKFLOW_STEPS[transaction.progress];
    return step && (step.actorRole === role || step.actorRole === null);
  });

  const metrics = role === "seller" || role === "buyer"
    ? [
        { label: "Visible portfolio NAV", value: formatCeth(portfolioNav), note: `${holdings.length} participant-scoped positions`, icon: Briefcase },
        { label: "Active settlements", value: String(activeTransactions.length), note: `${visibleTransactions.filter((item) => item.state === "settled").length} completed`, icon: Clock3 },
        { label: role === "buyer" ? "Available settlement balance" : "Directed volume", value: role === "buyer" ? formatCethScaled(buyerAvailableCethScaled) : formatCethScaled(activeTransactions.reduce((sum, item) => sum + transactionAmountScaled(item), 0)), note: role === "buyer" ? "Closed-demo cETH balance" : "Active bilateral consideration", icon: CircleDollarSign },
      ]
    : role === "gp"
      ? [
          { label: "Consent queue", value: String(pendingConsents), note: "On-ledger decisions required", icon: CheckCircle2 },
          { label: "Managed funds", value: String(OPPORTUNITIES.filter((item) => item.managerParty === participant.party).length), note: "Selected manager identity only", icon: Layers },
          { label: "Settled transfers", value: String(visibleTransactions.filter((item) => item.state === "settled").length), note: "Durable audit records", icon: ShieldCheck },
        ]
      : [
          { label: "Scoped records", value: String(visibleTransactions.length), note: "No full-market view", icon: Eye },
          { label: "Observer routes", value: "1 scoped", note: "Selected jurisdiction only", icon: ShieldCheck },
          { label: "Controls", value: "4 modeled", note: "Credential, consent, scope, and DvP", icon: CheckCircle2 },
        ];

  return (
    <div>
      <section className="product-dashboard-hero" aria-labelledby="dashboard-title">
        <div className="relative z-10 max-w-3xl">
          <div className="flex items-center gap-2 font-mono text-[9px] uppercase tracking-[0.14em] text-[var(--accent-text)]">
            <span className="size-1.5 rounded-full bg-[var(--accent)]" aria-hidden="true" />
            {story.eyebrow} · {roleDetails.party}
          </div>
          <h1 id="dashboard-title" className="mt-8 max-w-3xl text-[clamp(3rem,6vw,6rem)] leading-[0.91] font-normal tracking-[-0.065em] text-[var(--foreground)]">{story.title}</h1>
          <p className="mt-6 max-w-2xl text-[14px] leading-6 text-[var(--foreground-muted)] sm:text-[15px]">{story.description}</p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link href={story.href} className="button-primary h-11 px-5 text-[12px]">
              {story.action}
              <ArrowRight aria-hidden="true" className="size-3.5" />
            </Link>
            <Link href="/app/transactions" className="button-secondary h-11 px-5 text-[12px]">Open settlement studio</Link>
            <Link href="/app/canton" className="button-secondary h-11 px-5 text-[12px]">Run Canton proof</Link>
          </div>
        </div>
        <div className="product-dashboard-rails" aria-hidden="true">
          <span className="product-dashboard-window product-dashboard-window-a" />
          <span className="product-dashboard-window product-dashboard-window-b" />
          <span className="product-dashboard-window product-dashboard-window-c" />
        </div>
        <p className="absolute bottom-6 right-6 hidden font-mono text-[8px] uppercase tracking-[0.14em] text-[var(--foreground-subtle)] md:block">Daml-shaped model · closed simulation · cETH stand-in</p>
      </section>

      <section aria-labelledby="workspace-summary" className="mt-5">
        <h2 id="workspace-summary" className="sr-only">Workspace summary</h2>
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {metrics.map(({ label, value, note, icon: Icon }) => (
            <article key={label} className="product-panel p-5">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <p className="text-[11px] text-[var(--foreground-subtle)]">{label}</p>
                  <p className="mt-3 text-[clamp(1.5rem,3vw,2rem)] font-medium tracking-[-0.045em] text-[var(--foreground)]">{value}</p>
                  <p className="mt-1 text-[10px] text-[var(--foreground-muted)]">{note}</p>
                </div>
                <span className="product-icon-tile"><Icon aria-hidden="true" className="size-4" strokeWidth={1.5} /></span>
              </div>
            </article>
          ))}
        </div>
      </section>

      <div className="mt-5 grid gap-5 xl:grid-cols-[1.1fr_0.9fr]">
        <section aria-labelledby="opportunities-title" className="product-panel overflow-hidden">
          <div className="product-panel-heading">
            <div>
              <p className="product-kicker">{role === "regulator" ? "Privacy boundary" : role === "gp" ? "Selected manager" : "Permitted fund directory"}</p>
              <h2 id="opportunities-title" className="mt-1 text-xl font-medium tracking-[-0.035em]">{role === "regulator" ? "No market inventory" : role === "gp" ? "Managed funds" : "Fund reference data"}</h2>
            </div>
            <Link href="/app/market" className="product-text-link">View market <ArrowUpRight aria-hidden="true" className="size-3.5" /></Link>
          </div>
          {dashboardOpportunities.length > 0 ? <div className="grid gap-px bg-white/[0.075] md:grid-cols-3">
            {dashboardOpportunities.map((opportunity) => (
              <Link key={opportunity.id} href={`/app/market/${opportunity.id}`} className="group min-w-0 bg-[rgba(14,19,21,0.98)] p-4 transition-colors hover:bg-[rgba(20,27,29,0.98)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--accent-text)]">
                <AssetVisual opportunity={opportunity} compact />
                <p className="mt-4 truncate text-sm font-medium text-[var(--foreground)]">{opportunity.name}</p>
                <p className="mt-1 text-[10px] text-[var(--foreground-subtle)]">{opportunity.strategy} · {opportunity.vintage}</p>
                <div className="mt-4 flex items-end justify-between gap-2">
                  <span><span className="block text-[9px] text-[var(--foreground-subtle)]">Indicative price</span><span className="mt-1 block font-mono text-[11px] text-[var(--foreground)]">{opportunity.pricePerUnit.toFixed(2)} cETH</span></span>
                  <ArrowUpRight aria-hidden="true" className="size-3.5 text-[var(--foreground-subtle)] transition-colors group-hover:text-[var(--accent-text)]" />
                </div>
              </Link>
            ))}
          </div> : <div className="flex min-h-[245px] items-center justify-center p-7 text-center"><div className="max-w-md"><Eye aria-hidden="true" className="mx-auto size-7 text-[var(--foreground-subtle)]" /><p className="mt-4 text-sm">Observer queries contain no seller inventory.</p><p className="mt-2 text-[11px] leading-5 text-[var(--foreground-muted)]">Only settlement records assigned to {participant.party} appear in this role. Fund directory data is kept separate from participant contract data.</p></div></div>}
        </section>

        <section aria-labelledby="next-action-title" className="product-panel overflow-hidden">
          <div className="product-panel-heading">
            <div>
              <p className="product-kicker">Role queue</p>
              <h2 id="next-action-title" className="mt-1 text-xl font-medium tracking-[-0.035em]">Next action</h2>
            </div>
            <span className="rounded-full border border-white/[0.08] px-2.5 py-1 font-mono text-[9px] text-[var(--foreground-subtle)]">{roleDetails.label}</span>
          </div>
          {nextTask ? (
            <div className="p-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <StatusBadge state={nextTask.state} />
                <code className="font-mono text-[9px] text-[var(--foreground-subtle)]">{nextTask.id}</code>
              </div>
              <h3 className="mt-5 text-lg font-medium tracking-[-0.03em]">{role === "regulator" ? `Scoped ${getOpportunity(nextTask.assetId)?.assetClass ?? "Private Markets"} settlement` : getOpportunity(nextTask.assetId)?.name}</h3>
              <p className="mt-2 text-[12px] leading-5 text-[var(--foreground-muted)]">
                {WORKFLOW_STEPS[nextTask.progress]?.description ?? "This transfer has completed its ledger workflow."}
              </p>
              <dl className="mt-5 grid grid-cols-2 gap-3 border-y border-white/[0.08] py-4">
                <div><dt className="text-[9px] text-[var(--foreground-subtle)]">Units</dt><dd className="mt-1 font-mono text-[11px]">{formatUnits(nextTask.units)}</dd></div>
                <div><dt className="text-[9px] text-[var(--foreground-subtle)]">{role === "regulator" ? "Jurisdiction" : "Consideration"}</dt><dd className="mt-1 font-mono text-[11px]">{role === "regulator" ? nextTask.jurisdiction : formatCethScaled(transactionAmountScaled(nextTask))}</dd></div>
              </dl>
              <Link href={`/app/transactions/${nextTask.id}`} className="button-primary mt-5 h-10 w-full px-4 text-[12px]">Open transaction <ArrowRight aria-hidden="true" className="size-3.5" /></Link>
            </div>
          ) : (
            <div className="flex min-h-[250px] items-center justify-center p-6 text-center">
              <div><CheckCircle2 aria-hidden="true" className="mx-auto size-7 text-[var(--accent-text)]" /><p className="mt-3 text-sm">No action required</p><p className="mt-1 text-[11px] text-[var(--foreground-muted)]">Your participant queue is clear.</p></div>
            </div>
          )}
        </section>
      </div>

      <section aria-labelledby="recent-activity-title" className="product-panel mt-5 overflow-hidden">
        <div className="product-panel-heading">
          <div>
            <p className="product-kicker">Your ledger view</p>
            <h2 id="recent-activity-title" className="mt-1 text-xl font-medium tracking-[-0.035em]">Recent activity</h2>
          </div>
          <Link href="/app/activity" className="product-text-link">Full audit trail <ArrowUpRight aria-hidden="true" className="size-3.5" /></Link>
        </div>
        <div>
          {visibleActivity.slice(0, 4).map((event) => (
            <div key={event.id} className="product-activity-row">
              <span className="flex size-8 shrink-0 items-center justify-center rounded-full border border-white/[0.08] bg-white/[0.025] text-[var(--accent-text)]"><CheckCircle2 aria-hidden="true" className="size-3.5" /></span>
              <div className="min-w-0 flex-1"><p className="truncate text-[12px] font-medium">{event.title}</p><p className="mt-1 truncate text-[10px] text-[var(--foreground-muted)]">{event.detail}</p></div>
              <div className="hidden shrink-0 text-right sm:block"><code className="block font-mono text-[8px] text-[var(--foreground-subtle)]">{event.updateId}</code><span className="mt-1 block text-[9px] text-[var(--foreground-subtle)]">{formatDateTime(event.timestamp)}</span></div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
