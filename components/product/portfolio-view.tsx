"use client";

import Link from "next/link";
import { ArrowRight, BriefcaseBusiness, Download, LockKeyhole, ShieldCheck, WalletCards } from "lucide-react";
import { AssetVisual } from "@/components/product/asset-visual";
import { PageHeading } from "@/components/product/page-heading";
import { useProduct } from "@/components/product/product-provider";
import { formatCeth, formatDate, formatUnits, getOpportunity } from "@/lib/product";

function escapeCsv(value: string | number) {
  const text = String(value);
  return /[",\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

function downloadFile(filename: string, contents: string, type: string) {
  const blob = new Blob([contents], { type });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

function MetricCard({ label, value, detail, icon: Icon }: {
  label: string;
  value: string;
  detail: string;
  icon: typeof BriefcaseBusiness;
}) {
  return (
    <div className="rounded-[18px] border border-white/[0.08] bg-white/[0.022] p-4 sm:p-5">
      <div className="flex items-start justify-between gap-3">
        <p className="font-mono text-[9px] uppercase tracking-[0.13em] text-[var(--foreground-subtle)]">{label}</p>
        <Icon aria-hidden="true" className="size-4 text-[var(--accent-text)]" strokeWidth={1.55} />
      </div>
      <p className="mt-5 text-[clamp(1.35rem,3vw,2rem)] leading-none tracking-[-0.04em] text-[var(--foreground)]">{value}</p>
      <p className="mt-2 text-[10px] leading-4 text-[var(--foreground-subtle)]">{detail}</p>
    </div>
  );
}

export function PortfolioView() {
  const { role, participant, holdingsFor } = useProduct();
  const positionOwner = role === "seller" || role === "buyer" ? role : null;
  const holdings = positionOwner ? holdingsFor(positionOwner) : [];
  const positions = holdings.flatMap((holding) => {
    const opportunity = getOpportunity(holding.assetId);
    return opportunity ? [{ holding, opportunity }] : [];
  });

  const grossNav = positions.reduce((sum, { holding, opportunity }) => sum + holding.units * opportunity.navPerUnit, 0);
  const costBasis = positions.reduce((sum, { holding }) => sum + holding.units * holding.averageCost, 0);
  const lockedUnits = positions.reduce((sum, { holding }) => sum + holding.lockedUnits, 0);
  const openValue = positions.reduce((sum, { holding, opportunity }) => sum + holding.lockedUnits * opportunity.navPerUnit, 0);

  function exportPortfolio() {
    if (!positionOwner) return;
    const rows = [
      ["participant", "party", "asset", "manager", "units", "locked_units", "available_units", "average_cost_ceth", "nav_per_unit_ceth", "nav_value_ceth", "acquired_at"],
      ...positions.map(({ holding, opportunity }) => [
        participant.account,
        participant.party,
        opportunity.name,
        opportunity.manager,
        holding.units,
        holding.lockedUnits,
        Math.max(0, holding.units - holding.lockedUnits),
        holding.averageCost.toFixed(4),
        opportunity.navPerUnit.toFixed(4),
        (holding.units * opportunity.navPerUnit).toFixed(2),
        holding.acquiredAt,
      ]),
    ];
    downloadFile(`solum-${positionOwner}-portfolio.csv`, rows.map((row) => row.map(escapeCsv).join(",")).join("\n"), "text/csv;charset=utf-8");
  }

  const pageAction = positionOwner ? (
    <button
      type="button"
      onClick={exportPortfolio}
      disabled={positions.length === 0}
      className="inline-flex h-10 items-center justify-center gap-2 rounded-full border border-white/[0.12] bg-white/[0.035] px-4 text-[11px] font-medium text-[var(--foreground)] transition-colors hover:border-white/[0.2] hover:bg-white/[0.06] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-text)] disabled:cursor-not-allowed disabled:opacity-40"
    >
      <Download aria-hidden="true" className="size-3.5" />
      Export CSV
    </button>
  ) : null;

  return (
    <div className="mx-auto w-full max-w-[1320px] space-y-8">
      <PageHeading
        eyebrow="Participant assets"
        title="Portfolio"
        description={positionOwner
          ? `Positions and transfer encumbrances visible to ${participant.account}. Settled transfers update this view automatically.`
          : `${participant.account} is an oversight participant. It observes permitted contracts but never takes custody of fund units.`}
        action={pageAction}
      />

      {positionOwner ? (
        <>
          <section aria-labelledby="portfolio-summary-title">
            <h2 id="portfolio-summary-title" className="sr-only">Portfolio summary</h2>
            <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
              <MetricCard label="Positions" value={String(positions.length).padStart(2, "0")} detail={`${participant.label} ledger view`} icon={BriefcaseBusiness} />
              <MetricCard label="Reference NAV" value={formatCeth(grossNav)} detail="Latest manager-reported values" icon={WalletCards} />
              <MetricCard label="Cost basis" value={formatCeth(costBasis)} detail={`${grossNav >= costBasis ? "+" : ""}${formatCeth(grossNav - costBasis)} vs. basis`} icon={ArrowRight} />
              <MetricCard label="Encumbered" value={formatUnits(lockedUnits)} detail={lockedUnits ? `${formatCeth(openValue)} in active settlement` : "No units locked for transfer"} icon={LockKeyhole} />
            </div>
          </section>

          <section className="overflow-hidden rounded-[22px] border border-white/[0.09] bg-[rgba(18,23,25,0.72)]" aria-labelledby="positions-title">
            <div className="flex items-center justify-between gap-4 border-b border-white/[0.08] px-4 py-4 sm:px-5">
              <div>
                <h2 id="positions-title" className="text-[15px] font-medium text-[var(--foreground)]">Fund positions</h2>
                <p className="mt-1 text-[10px] text-[var(--foreground-subtle)]">Units are derived from the participant&apos;s current ledger contracts.</p>
              </div>
              <span className="rounded-full border border-white/[0.08] bg-white/[0.025] px-3 py-1.5 font-mono text-[9px] text-[var(--foreground-muted)]">{formatUnits(holdings.reduce((sum, item) => sum + item.units, 0))} units</span>
            </div>

            {positions.length ? (
              <div className="divide-y divide-white/[0.07]">
                {positions.map(({ holding, opportunity }) => {
                  const value = holding.units * opportunity.navPerUnit;
                  const unlocked = Math.max(0, holding.units - holding.lockedUnits);
                  const returnPercent = holding.averageCost ? ((opportunity.navPerUnit / holding.averageCost) - 1) * 100 : 0;

                  return (
                    <article key={holding.id} className="group grid gap-5 p-4 transition-colors hover:bg-white/[0.018] sm:p-5 xl:grid-cols-[minmax(260px,1.35fr)_repeat(3,minmax(115px,.55fr))_auto] xl:items-center">
                      <div className="flex min-w-0 items-center gap-3.5">
                        <div className="w-[92px] shrink-0 overflow-hidden rounded-[12px] sm:w-[108px]">
                          <AssetVisual opportunity={opportunity} compact />
                        </div>
                        <div className="min-w-0">
                          <Link href={`/app/market/${opportunity.id}`} className="rounded-sm text-[14px] font-medium text-[var(--foreground)] hover:text-[var(--accent-text)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-text)]">
                            {opportunity.name}
                          </Link>
                          <p className="mt-1 truncate text-[10px] text-[var(--foreground-subtle)]">{opportunity.manager} · {opportunity.vintage}</p>
                          <p className="mt-2 font-mono text-[8px] uppercase tracking-[0.1em] text-[var(--foreground-subtle)]">Acquired {formatDate(holding.acquiredAt)}</p>
                        </div>
                      </div>

                      <div>
                        <p className="font-mono text-[8px] uppercase tracking-[0.12em] text-[var(--foreground-subtle)]">Units</p>
                        <p className="mt-1.5 text-[13px] text-[var(--foreground)]">{formatUnits(holding.units)}</p>
                        <p className="mt-1 text-[9px] text-[var(--foreground-subtle)]">{formatUnits(unlocked)} transferable</p>
                      </div>
                      <div>
                        <p className="font-mono text-[8px] uppercase tracking-[0.12em] text-[var(--foreground-subtle)]">Reference NAV</p>
                        <p className="mt-1.5 text-[13px] text-[var(--foreground)]">{formatCeth(value)}</p>
                        <p className={`mt-1 text-[9px] ${returnPercent >= 0 ? "text-[var(--accent-text)]" : "text-[var(--foreground-subtle)]"}`}>{returnPercent >= 0 ? "+" : ""}{returnPercent.toFixed(1)}% vs. cost</p>
                      </div>
                      <div>
                        <p className="font-mono text-[8px] uppercase tracking-[0.12em] text-[var(--foreground-subtle)]">Locked</p>
                        <p className="mt-1.5 text-[13px] text-[var(--foreground)]">{formatUnits(holding.lockedUnits)}</p>
                        <p className="mt-1 text-[9px] text-[var(--foreground-subtle)]">{holding.lockedUnits ? "Active transfer" : "Unencumbered"}</p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 xl:justify-end">
                        {positionOwner === "seller" && unlocked > 0 ? (
                          <Link href={`/app/market/${opportunity.id}?intent=sell`} className="inline-flex h-9 items-center gap-2 rounded-full bg-[var(--accent)] px-3.5 text-[10px] font-medium text-white transition-colors hover:bg-[var(--accent-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-text)]">
                            Create offer
                            <ArrowRight aria-hidden="true" className="size-3" />
                          </Link>
                        ) : (
                          <Link href={`/app/market/${opportunity.id}`} className="inline-flex h-9 items-center gap-2 rounded-full border border-white/[0.1] bg-white/[0.025] px-3.5 text-[10px] font-medium text-[var(--foreground)] transition-colors hover:border-white/[0.18] hover:bg-white/[0.05] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-text)]">
                            View fund
                            <ArrowRight aria-hidden="true" className="size-3" />
                          </Link>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            ) : (
              <div className="px-5 py-16 text-center">
                <BriefcaseBusiness aria-hidden="true" className="mx-auto size-6 text-[var(--foreground-subtle)]" />
                <p className="mt-4 text-sm text-[var(--foreground)]">No fund positions are visible.</p>
                <Link href="/app/market" className="mt-4 inline-flex text-[11px] text-[var(--accent-text)] hover:underline">Browse private opportunities</Link>
              </div>
            )}
          </section>
        </>
      ) : (
        <section className="grid gap-4 lg:grid-cols-[1.15fr_.85fr]" aria-labelledby="oversight-title">
          <div className="rounded-[22px] border border-white/[0.09] bg-[rgba(18,23,25,0.72)] p-6 sm:p-8">
            <span className="flex size-11 items-center justify-center rounded-[13px] border border-[rgba(184,212,194,0.08)] bg-[var(--accent-soft)] text-[var(--accent-text)]">
              <ShieldCheck aria-hidden="true" className="size-5" strokeWidth={1.55} />
            </span>
            <h2 id="oversight-title" className="mt-6 text-2xl tracking-[-0.035em] text-[var(--foreground)]">No custody by design.</h2>
            <p className="mt-3 max-w-xl text-[13px] leading-6 text-[var(--foreground-muted)]">
              {role === "gp"
                ? "The fund manager approves transfers but does not receive an investor portfolio view. Holdings remain private to their owners."
                : "The regulator observes jurisdiction-scoped settlement contracts but is never sent investor holdings outside that scope."}
            </p>
            <div className="mt-7 flex flex-wrap gap-2">
              <Link href={role === "gp" ? "/app/transactions" : "/app/compliance"} className="inline-flex h-10 items-center gap-2 rounded-full bg-[var(--accent)] px-4 text-[11px] font-medium text-white transition-colors hover:bg-[var(--accent-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-text)]">
                {role === "gp" ? "Review consent queue" : "Open compliance view"}
                <ArrowRight aria-hidden="true" className="size-3.5" />
              </Link>
              <Link href="/app/activity" className="inline-flex h-10 items-center gap-2 rounded-full border border-white/[0.1] bg-white/[0.025] px-4 text-[11px] text-[var(--foreground)] transition-colors hover:border-white/[0.18] hover:bg-white/[0.05] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-text)]">View scoped activity</Link>
            </div>
          </div>
          <div className="rounded-[22px] border border-white/[0.09] bg-white/[0.018] p-6 sm:p-8">
            <p className="font-mono text-[9px] uppercase tracking-[0.13em] text-[var(--accent-text)]">Privacy boundary</p>
            <p className="mt-5 font-mono text-xs leading-6 text-[var(--foreground-muted)]">
              party&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;{participant.party}<br />
              position_query&nbsp;&nbsp;&nbsp;[]<br />
              result_count&nbsp;&nbsp;&nbsp;&nbsp;0<br />
              status&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;not disclosed
            </p>
            <p className="mt-6 border-t border-white/[0.07] pt-5 text-[11px] leading-5 text-[var(--foreground-subtle)]">This is an absent result, not a redacted shared record.</p>
          </div>
        </section>
      )}
    </div>
  );
}
