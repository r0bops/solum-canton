"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { ArrowUpRight, Search, SlidersHorizontal, X } from "lucide-react";
import { AssetVisual } from "@/components/product/asset-visual";
import { PageHeading } from "@/components/product/page-heading";
import { formatCeth, formatUnits, OPPORTUNITIES, type OpportunityStatus } from "@/lib/product";

const ALL = "all";

const strategies = Array.from(new Set(OPPORTUNITIES.map((opportunity) => opportunity.strategy)));

function OpportunityStatusBadge({ status }: { status: OpportunityStatus }) {
  const urgent = status === "Closing soon";
  return (
    <span
      className={`inline-flex items-center gap-2 rounded-full border px-2.5 py-1 font-mono text-[9px] uppercase tracking-[0.08em] ${
        urgent
          ? "border-[#b89c78]/25 bg-[#b89c78]/10 text-[#d4bb9b]"
          : "border-[rgba(184,212,194,0.18)] bg-[var(--accent-soft)] text-[var(--accent-text)]"
      }`}
    >
      <span className="size-1.5 rounded-full bg-current opacity-75" aria-hidden="true" />
      {status}
    </span>
  );
}

export function MarketView() {
  const [query, setQuery] = useState("");
  const [strategy, setStrategy] = useState(ALL);
  const [status, setStatus] = useState(ALL);

  const filtered = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase();
    return OPPORTUNITIES.filter((opportunity) => {
      const matchesQuery = !normalizedQuery || [
        opportunity.name,
        opportunity.manager,
        opportunity.strategy,
        opportunity.geography,
        opportunity.jurisdiction,
      ].some((value) => value.toLowerCase().includes(normalizedQuery));
      const matchesStrategy = strategy === ALL || opportunity.strategy === strategy;
      const matchesStatus = status === ALL || opportunity.status === status;
      return matchesQuery && matchesStrategy && matchesStatus;
    });
  }, [query, status, strategy]);

  const hasFilters = Boolean(query || strategy !== ALL || status !== ALL);

  function clearFilters() {
    setQuery("");
    setStrategy(ALL);
    setStatus(ALL);
  }

  return (
    <div className="space-y-8">
      <PageHeading
        eyebrow="Permitted fund directory"
        title="Private market"
        description="Explore reference data for funds approved in this closed environment. Seller stake size, price, and intent appear only after a bilateral offer is directed to its named buyer."
        action={
          <div className="rounded-full border border-white/[0.08] bg-white/[0.025] px-4 py-2 font-mono text-[10px] text-[var(--foreground-muted)]">
            {OPPORTUNITIES.length} permitted funds
          </div>
        }
      />

      <section aria-labelledby="market-filters-title" className="rounded-[20px] border border-white/[0.08] bg-white/[0.018] p-3 sm:p-4">
        <div className="mb-3 flex items-center gap-2 px-1">
          <SlidersHorizontal aria-hidden="true" className="size-3.5 text-[var(--accent-text)]" strokeWidth={1.7} />
          <h2 id="market-filters-title" className="font-mono text-[9px] uppercase tracking-[0.12em] text-[var(--foreground-subtle)]">Filter permitted funds</h2>
        </div>
        <div className="grid gap-2 md:grid-cols-[minmax(0,1fr)_220px_180px_auto]">
          <label className="relative block">
            <span className="sr-only">Search opportunities</span>
            <Search aria-hidden="true" className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-[var(--foreground-subtle)]" strokeWidth={1.6} />
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search fund, manager, geography…"
              className="h-11 w-full rounded-[13px] border border-white/[0.09] bg-black/10 pl-10 pr-4 text-[12px] text-[var(--foreground)] outline-none placeholder:text-[var(--foreground-subtle)] focus:border-[rgba(184,212,194,0.36)] focus:ring-2 focus:ring-[rgba(74,122,99,0.18)]"
            />
          </label>
          <label>
            <span className="sr-only">Filter by strategy</span>
            <select
              value={strategy}
              onChange={(event) => setStrategy(event.target.value)}
              className="h-11 w-full rounded-[13px] border border-white/[0.09] bg-[#111719] px-3 text-[12px] text-[var(--foreground-muted)] outline-none focus:border-[rgba(184,212,194,0.36)] focus:ring-2 focus:ring-[rgba(74,122,99,0.18)]"
            >
              <option value={ALL}>All strategies</option>
              {strategies.map((item) => <option key={item} value={item}>{item}</option>)}
            </select>
          </label>
          <label>
            <span className="sr-only">Filter by opportunity status</span>
            <select
              value={status}
              onChange={(event) => setStatus(event.target.value)}
              className="h-11 w-full rounded-[13px] border border-white/[0.09] bg-[#111719] px-3 text-[12px] text-[var(--foreground-muted)] outline-none focus:border-[rgba(184,212,194,0.36)] focus:ring-2 focus:ring-[rgba(74,122,99,0.18)]"
            >
              <option value={ALL}>All statuses</option>
              <option value="Open">Open</option>
              <option value="New">New</option>
              <option value="Closing soon">Closing soon</option>
            </select>
          </label>
          {hasFilters && (
            <button
              type="button"
              onClick={clearFilters}
              className="inline-flex h-11 items-center justify-center gap-2 rounded-[13px] border border-white/[0.09] px-3 text-[11px] text-[var(--foreground-muted)] transition-colors hover:border-white/[0.16] hover:text-[var(--foreground)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-text)]"
            >
              <X aria-hidden="true" className="size-3.5" />
              Clear
            </button>
          )}
        </div>
      </section>

      <div className="flex items-center justify-between gap-4">
        <p className="text-[12px] text-[var(--foreground-muted)]" role="status" aria-live="polite">
          Showing <span className="font-medium text-[var(--foreground)]">{filtered.length}</span> of {OPPORTUNITIES.length} funds
        </p>
        <p className="hidden font-mono text-[9px] uppercase tracking-[0.1em] text-[var(--foreground-subtle)] sm:block">Reference metadata only</p>
      </div>

      {filtered.length > 0 ? (
        <section aria-label="Private opportunities" className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {filtered.map((opportunity) => {
            const discount = ((opportunity.navPerUnit - opportunity.pricePerUnit) / opportunity.navPerUnit) * 100;
            return (
              <Link key={opportunity.id} href={`/app/market/${opportunity.id}`} className="group flex min-w-0 flex-col overflow-hidden rounded-[22px] border border-white/[0.09] bg-[linear-gradient(145deg,rgba(24,30,32,0.92),rgba(15,20,22,0.82))] text-inherit no-underline transition-colors hover:border-white/[0.17] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-text)]">
                <div className="p-3 pb-0">
                  <AssetVisual opportunity={opportunity} compact />
                </div>
                <div className="flex flex-1 flex-col p-5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate font-mono text-[9px] uppercase tracking-[0.1em] text-[var(--foreground-subtle)]">{opportunity.manager}</p>
                      <h2 className="mt-2 text-[19px] leading-6 tracking-[-0.025em] text-[var(--foreground)]">{opportunity.name}</h2>
                    </div>
                    <OpportunityStatusBadge status={opportunity.status} />
                  </div>

                  <p className="mt-3 line-clamp-3 text-[12px] leading-5 text-[var(--foreground-muted)]">{opportunity.description}</p>

                  <dl className="mt-5 grid grid-cols-2 gap-x-4 gap-y-3 border-y border-white/[0.07] py-4">
                    <div>
                      <dt className="font-mono text-[8px] uppercase tracking-[0.1em] text-[var(--foreground-subtle)]">Reference price</dt>
                      <dd className="mt-1 text-[13px] font-medium text-[var(--foreground)]">{formatCeth(opportunity.pricePerUnit)}</dd>
                    </div>
                    <div>
                      <dt className="font-mono text-[8px] uppercase tracking-[0.1em] text-[var(--foreground-subtle)]">NAV discount</dt>
                      <dd className="mt-1 text-[13px] font-medium text-[var(--accent-text)]">{discount.toFixed(1)}%</dd>
                    </div>
                    <div>
                      <dt className="font-mono text-[8px] uppercase tracking-[0.1em] text-[var(--foreground-subtle)]">Minimum instruction</dt>
                      <dd className="mt-1 text-[12px] text-[var(--foreground-muted)]">{formatUnits(opportunity.minimumUnits)} units</dd>
                    </div>
                    <div>
                      <dt className="font-mono text-[8px] uppercase tracking-[0.1em] text-[var(--foreground-subtle)]">Strategy</dt>
                      <dd className="mt-1 truncate text-[12px] text-[var(--foreground-muted)]">{opportunity.strategy}</dd>
                    </div>
                  </dl>

                  <div className="mt-4 flex items-end justify-between gap-4">
                    <div className="min-w-0">
                      <p className="font-mono text-[8px] uppercase tracking-[0.1em] text-[var(--foreground-subtle)]">Transfer window</p>
                      <p className="mt-1 truncate text-[11px] text-[var(--foreground-muted)]">{opportunity.transferWindow}</p>
                    </div>
                    <span className="inline-flex size-9 shrink-0 items-center justify-center rounded-full border border-white/[0.1] bg-white/[0.025] text-[var(--foreground-muted)] transition-colors group-hover:border-[rgba(184,212,194,0.24)] group-hover:bg-[var(--accent-soft)] group-hover:text-[var(--accent-text)]">
                      <ArrowUpRight aria-hidden="true" className="size-4" strokeWidth={1.6} />
                    </span>
                  </div>
                </div>
              </Link>
            );
          })}
        </section>
      ) : (
        <section className="flex min-h-64 flex-col items-center justify-center rounded-[22px] border border-dashed border-white/[0.11] bg-white/[0.015] px-6 text-center">
          <Search aria-hidden="true" className="size-5 text-[var(--foreground-subtle)]" strokeWidth={1.4} />
          <h2 className="mt-4 text-[16px] text-[var(--foreground)]">No routed opportunities match</h2>
          <p className="mt-2 max-w-sm text-[12px] leading-5 text-[var(--foreground-muted)]">Adjust your filters. Directed offer terms remain outside this fund-reference directory.</p>
          <button type="button" onClick={clearFilters} className="mt-5 rounded-full border border-white/[0.12] px-4 py-2 text-[11px] text-[var(--foreground)] hover:border-white/[0.2] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-text)]">Clear filters</button>
        </section>
      )}
    </div>
  );
}
