import { FolderOpen, Landmark, ShieldCheck, UserRound, UsersRound } from "lucide-react";
import { SectionHeading } from "@/components/section-heading";

type LedgerRow = readonly [label: string, value: string];

type Panel = {
  label: string;
  subtitle: string;
  icon: typeof UserRound;
  rows?: readonly LedgerRow[];
  empty?: string;
  status: string;
};

const panels: readonly Panel[] = [
  {
    label: "Seller",
    subtitle: "Query result",
    icon: UserRound,
    rows: [
      ["contract_id", "#C-9f34...2a1c"],
      ["buyer", "#Party-B"],
      ["fund", "Growth Equity Fund I"],
      ["units", "12,500.00"],
      ["price", "1.4500 cETH"],
      ["amount", "18,125.00 cETH"],
      ["status", "Settled"],
      ["settled_at", "2025-05-18 14:22Z"],
    ],
    status: "1 result",
  },
  {
    label: "Buyer",
    subtitle: "Query result",
    icon: UsersRound,
    rows: [
      ["contract_id", "#C-9f34...2a1c"],
      ["seller", "#Party-A"],
      ["fund", "Growth Equity Fund I"],
      ["units", "12,500.00"],
      ["price", "1.4500 cETH"],
      ["amount", "18,125.00 cETH"],
      ["status", "Settled"],
      ["settled_at", "2025-05-18 14:22Z"],
    ],
    status: "1 result",
  },
  {
    label: "Uninvolved LP",
    subtitle: "Query result",
    icon: UserRound,
    empty: "no contracts found",
    status: "0 results",
  },
  {
    label: "Regulator",
    subtitle: "Audit view (scoped)",
    icon: Landmark,
    rows: [
      ["contract_id", "#C-9f34...2a1c"],
      ["jurisdiction", "US-CA"],
      ["role", "Observer"],
      ["parties", "#Party-A, #Party-B"],
      ["asset_class", "Private Equity"],
      ["units", "12,500.00"],
      ["settled_at", "2025-05-18 14:22Z"],
      ["status", "Settled"],
    ],
    status: "1 result (scoped)",
  },
] as const;

function QueryPanel({ panel }: { panel: Panel }) {
  const Icon = panel.icon;

  return (
    <article className="query-panel flex min-h-[360px] flex-col overflow-hidden sm:min-h-[350px] xl:min-h-[326px]">
      <div className="flex h-14 items-center gap-2.5 border-b border-white/[0.12] px-4">
        <Icon aria-hidden="true" className={`size-4 ${panel.empty ? "text-[var(--foreground-subtle)]" : "text-[var(--accent-text)]"}`} strokeWidth={1.8} />
        <h3 className="text-sm font-medium text-[var(--foreground)]">{panel.label}</h3>
      </div>
      <div className="px-4 pt-3 font-mono text-[10px] tracking-[0.015em] text-[var(--foreground-subtle)]">{panel.subtitle}</div>
      {panel.rows ? (
        <dl className="mt-5 grid grid-cols-[92px_minmax(0,1fr)] gap-x-2 gap-y-1.5 px-4 font-mono text-[11px] leading-[1.35]">
          {panel.rows.map(([label, value]) => (
            <div key={label} className="contents">
              <dt className="text-[var(--foreground-muted)]">{label}</dt>
              <dd className="min-w-0 overflow-wrap-anywhere text-[var(--foreground)]">{value}</dd>
            </div>
          ))}
        </dl>
      ) : (
        <div className="flex flex-1 items-center justify-center px-4 pb-8">
          <div className="text-center">
            <div aria-hidden="true" className="mx-auto mb-5 flex size-11 items-center justify-center rounded-full border border-white/[0.08] bg-white/[0.02]">
              <FolderOpen className="size-5 text-[var(--foreground-subtle)]" strokeWidth={1.35} />
            </div>
            <p className="font-mono text-[12px] text-[var(--foreground-muted)]">{panel.empty}</p>
          </div>
        </div>
      )}
      <div className="mt-auto border-t border-white/[0.12] px-4 py-3 font-mono text-[10px] text-[var(--accent-text)]">{panel.status}</div>
    </article>
  );
}

export function PrivacyProof() {
  return (
    <section id="privacy" aria-labelledby="privacy-heading" className="page-shell scroll-mt-8 pb-16 lg:pb-10">
      <div className="privacy-frame rounded-[28px] border border-[var(--border-strong)] p-4 sm:p-6 lg:p-7">
        <SectionHeading id="privacy-heading">Same ledger. Four different realities.</SectionHeading>
        <div className="mt-7 grid gap-3 md:grid-cols-2 xl:grid-cols-4">
          {panels.map((panel) => <QueryPanel key={panel.label} panel={panel} />)}
        </div>
        <div className="mt-5 flex gap-3 border-t border-white/[0.10] pt-5 sm:items-center">
          <div className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-xl border border-white/[0.08] bg-white/[0.025] text-[var(--foreground-subtle)] sm:mt-0">
            <ShieldCheck aria-hidden="true" className="size-4" strokeWidth={1.6} />
          </div>
          <p className="max-w-[1100px] text-[13px] leading-6 text-[var(--foreground-muted)] sm:text-[14px]">
            Not access control on a shared database. Uninvolved participants are never sent the transaction at all — enforced by Canton&apos;s ledger model, verified by per-party queries in our test suite.
          </p>
        </div>
      </div>
    </section>
  );
}
