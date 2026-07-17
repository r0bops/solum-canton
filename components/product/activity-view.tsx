"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ArrowRight, Download, FileClock, Filter, Search, ShieldCheck, X } from "lucide-react";
import { PageHeading } from "@/components/product/page-heading";
import { useProduct } from "@/components/product/product-provider";

function formatLedgerTime(value: string) {
  return new Intl.DateTimeFormat("en-US", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: "UTC",
  }).format(new Date(value));
}

function downloadJson(filename: string, value: unknown) {
  const blob = new Blob([JSON.stringify(value, null, 2)], { type: "application/json;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

export function ActivityView() {
  const { role, participant, visibleActivity } = useProduct();
  const [query, setQuery] = useState("");
  const [actor, setActor] = useState("all");

  const actors = useMemo(() => Array.from(new Set(visibleActivity.map((event) => event.actor))).sort(), [visibleActivity]);
  const effectiveActor = actor === "all" || actors.includes(actor) ? actor : "all";
  const filteredEvents = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    return visibleActivity.filter((event) => {
      const matchesActor = effectiveActor === "all" || event.actor === effectiveActor;
      const matchesQuery = !normalized || [event.title, event.detail, event.updateId, event.transactionId ?? "", event.actor]
        .some((value) => value.toLowerCase().includes(normalized));
      return matchesActor && matchesQuery;
    });
  }, [effectiveActor, query, visibleActivity]);

  const transactionCount = new Set(visibleActivity.flatMap((event) => event.transactionId ? [event.transactionId] : [])).size;
  const actorCount = new Set(visibleActivity.map((event) => event.actor)).size;

  function exportActivity() {
    downloadJson(`solum-${role}-activity.json`, {
      format: "solum.participant-activity.v1",
      exportedAt: new Date().toISOString(),
      participant: {
        role: participant.label,
        account: participant.account,
        party: participant.party,
      },
      scope: "Events visible to the active participant only",
      filters: { query: query.trim() || null, actor: effectiveActor === "all" ? null : effectiveActor },
      count: filteredEvents.length,
      events: filteredEvents.map(({ id, transactionId, actor: eventActor, title, detail, timestamp, updateId }) => ({
        id,
        transactionId,
        actor: eventActor,
        title,
        detail,
        timestamp,
        updateId,
      })),
    });
  }

  const filtersActive = Boolean(query || effectiveActor !== "all");

  return (
    <div className="mx-auto w-full max-w-[1320px] space-y-8">
      <PageHeading
        eyebrow="Participant-scoped history"
        title="Activity"
        description={`A durable ledger history for ${participant.account}. Events outside ${participant.label.toLowerCase()} visibility are absent from this feed.`}
        action={(
          <button
            type="button"
            onClick={exportActivity}
            className="inline-flex h-10 items-center justify-center gap-2 rounded-full border border-white/[0.12] bg-white/[0.035] px-4 text-[11px] font-medium text-[var(--foreground)] transition-colors hover:border-white/[0.2] hover:bg-white/[0.06] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-text)]"
          >
            <Download aria-hidden="true" className="size-3.5" />
            Download JSON
          </button>
        )}
      />

      <section className="grid grid-cols-3 gap-3" aria-labelledby="activity-summary-title">
        <h2 id="activity-summary-title" className="sr-only">Visible activity summary</h2>
        {[
          ["Visible events", visibleActivity.length],
          ["Transactions", transactionCount],
          ["Ledger actors", actorCount],
        ].map(([label, value]) => (
          <div key={label} className="rounded-[17px] border border-white/[0.08] bg-white/[0.022] p-4 sm:p-5">
            <p className="font-mono text-[8px] uppercase tracking-[0.12em] text-[var(--foreground-subtle)]">{label}</p>
            <p className="mt-4 text-2xl leading-none tracking-[-0.04em] text-[var(--foreground)] sm:text-3xl">{String(value).padStart(2, "0")}</p>
          </div>
        ))}
      </section>

      <section className="overflow-hidden rounded-[22px] border border-white/[0.09] bg-[rgba(18,23,25,0.72)]" aria-labelledby="activity-feed-title">
        <div className="border-b border-white/[0.08] p-4 sm:p-5">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            <div>
              <h2 id="activity-feed-title" className="text-[15px] font-medium text-[var(--foreground)]">Ledger activity</h2>
              <p className="mt-1 text-[10px] text-[var(--foreground-subtle)]">Ledger time shown in UTC · newest first</p>
            </div>

            <div className="flex flex-col gap-2 sm:flex-row">
              <label className="relative block min-w-0 sm:w-[260px]">
                <span className="sr-only">Search activity</span>
                <Search aria-hidden="true" className="pointer-events-none absolute left-3.5 top-1/2 size-3.5 -translate-y-1/2 text-[var(--foreground-subtle)]" />
                <input
                  type="search"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder="Search events or update IDs"
                  className="h-10 w-full rounded-full border border-white/[0.1] bg-black/10 pl-9 pr-4 text-[11px] text-[var(--foreground)] outline-none placeholder:text-[var(--foreground-subtle)] focus:border-[rgba(184,212,194,0.35)] focus:ring-2 focus:ring-[rgba(74,122,99,0.18)]"
                />
              </label>
              <label className="relative flex h-10 min-w-[150px] items-center gap-2 rounded-full border border-white/[0.1] bg-black/10 px-3.5 focus-within:border-[rgba(184,212,194,0.35)] focus-within:ring-2 focus-within:ring-[rgba(74,122,99,0.18)]">
                <span className="sr-only">Filter by actor</span>
                <Filter aria-hidden="true" className="size-3.5 text-[var(--foreground-subtle)]" />
                <select value={effectiveActor} onChange={(event) => setActor(event.target.value)} className="min-w-0 flex-1 cursor-pointer appearance-none bg-transparent text-[11px] text-[var(--foreground)] outline-none">
                  <option value="all">All actors</option>
                  {actors.map((item) => <option key={item} value={item}>{item}</option>)}
                </select>
              </label>
              {filtersActive && (
                <button
                  type="button"
                  onClick={() => { setQuery(""); setActor("all"); }}
                  aria-label="Clear activity filters"
                  className="inline-flex size-10 shrink-0 items-center justify-center self-end rounded-full border border-white/[0.1] text-[var(--foreground-muted)] transition-colors hover:border-white/[0.18] hover:text-[var(--foreground)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-text)] sm:self-auto"
                >
                  <X aria-hidden="true" className="size-3.5" />
                </button>
              )}
            </div>
          </div>
        </div>

        <div className="flex items-center justify-between gap-4 border-b border-white/[0.07] bg-white/[0.012] px-4 py-3 sm:px-5">
          <p className="font-mono text-[8px] uppercase tracking-[0.11em] text-[var(--foreground-subtle)]">{filteredEvents.length} of {visibleActivity.length} visible events</p>
          <p className="hidden font-mono text-[8px] text-[var(--accent-text)] sm:block">scope · {participant.party}</p>
        </div>

        {filteredEvents.length ? (
          <ol className="divide-y divide-white/[0.07]">
            {filteredEvents.map((event, index) => (
              <li key={event.id} className="group relative grid gap-4 p-4 transition-colors hover:bg-white/[0.018] sm:grid-cols-[auto_minmax(0,1fr)_auto] sm:items-start sm:p-5">
                <div className="relative hidden sm:block">
                  <span className="flex size-9 items-center justify-center rounded-full border border-white/[0.09] bg-white/[0.025] text-[var(--accent-text)]">
                    {event.actor === "Canton" || event.actor === "Network" ? <ShieldCheck aria-hidden="true" className="size-3.5" /> : <FileClock aria-hidden="true" className="size-3.5" />}
                  </span>
                  {index < filteredEvents.length - 1 && <span className="absolute left-1/2 top-9 h-[calc(100%+20px)] w-px -translate-x-1/2 bg-white/[0.06]" aria-hidden="true" />}
                </div>

                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-full border border-white/[0.08] bg-white/[0.022] px-2 py-1 font-mono text-[8px] uppercase tracking-[0.08em] text-[var(--foreground-muted)]">{event.actor}</span>
                    {event.transactionId && <span className="font-mono text-[9px] text-[var(--foreground-subtle)]">{event.transactionId}</span>}
                  </div>
                  <h3 className="mt-3 text-[13px] font-medium text-[var(--foreground)]">{event.title}</h3>
                  <p className="mt-1.5 max-w-3xl text-[11px] leading-5 text-[var(--foreground-muted)]">{event.detail}</p>
                  <p className="mt-3 overflow-wrap-anywhere font-mono text-[8px] leading-4 text-[var(--foreground-subtle)]">update_id&nbsp;&nbsp;{event.updateId}</p>
                </div>

                <div className="flex items-center justify-between gap-3 sm:flex-col sm:items-end">
                  <time dateTime={event.timestamp} className="font-mono text-[8px] text-[var(--foreground-subtle)]">{formatLedgerTime(event.timestamp)}Z</time>
                  {event.transactionId && (
                    <Link href={`/app/transactions/${event.transactionId}`} className="inline-flex items-center gap-1.5 rounded-sm text-[9px] text-[var(--accent-text)] hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-text)]">
                      Open settlement
                      <ArrowRight aria-hidden="true" className="size-3" />
                    </Link>
                  )}
                </div>
              </li>
            ))}
          </ol>
        ) : (
          <div className="px-5 py-16 text-center">
            <Search aria-hidden="true" className="mx-auto size-6 text-[var(--foreground-subtle)]" />
            <p className="mt-4 text-sm text-[var(--foreground)]">No visible events match these filters.</p>
            <button type="button" onClick={() => { setQuery(""); setActor("all"); }} className="mt-3 text-[11px] text-[var(--accent-text)] hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-text)]">Clear filters</button>
          </div>
        )}
      </section>
    </div>
  );
}
