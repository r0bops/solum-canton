"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Activity,
  ArrowLeft,
  ArrowLeftRight,
  Briefcase,
  ChevronDown,
  Database,
  Home,
  Menu,
  Radio,
  RotateCcw,
  Search,
  ShieldCheck,
  X,
} from "lucide-react";
import { SolumLogo } from "@/components/solum-logo";
import { useProduct } from "@/components/product/product-provider";
import { GP_IDENTITIES, PRODUCT_ROLES, REGULATOR_IDENTITIES, transactionHasPendingWorkflow, transactionNeedsPrivacyVerification, type ProductRole } from "@/lib/product";

const navigation = [
  { href: "/app", label: "Overview", shortLabel: "Home", icon: Home },
  { href: "/app/market", label: "Market", shortLabel: "Market", icon: Search },
  { href: "/app/portfolio", label: "Portfolio", shortLabel: "Portfolio", icon: Briefcase },
  { href: "/app/transactions", label: "Settlements", shortLabel: "Settle", icon: ArrowLeftRight },
  { href: "/app/compliance", label: "Compliance", shortLabel: "Policy", icon: ShieldCheck },
  { href: "/app/activity", label: "Activity", shortLabel: "Activity", icon: Activity },
  { href: "/app/canton", label: "Canton proof", shortLabel: "Canton", icon: Database },
] as const;

const pageTitles = [
  { prefix: "/app/market/", kicker: "Private opportunity", title: "Fund detail" },
  { prefix: "/app/transactions/", kicker: "Private transaction", title: "Settlement workspace" },
  { prefix: "/app/market", kicker: "Directed liquidity", title: "Private market" },
  { prefix: "/app/portfolio", kicker: "Participant assets", title: "Portfolio" },
  { prefix: "/app/transactions", kicker: "Delivery versus payment", title: "Settlements" },
  { prefix: "/app/compliance", kicker: "Policy by construction", title: "Compliance" },
  { prefix: "/app/activity", kicker: "Participant-scoped history", title: "Activity" },
  { prefix: "/app/canton", kicker: "Executable ledger evidence", title: "Canton proof" },
  { prefix: "/app", kicker: "Private market operating system", title: "Overview" },
] as const;

function isActive(pathname: string, href: string) {
  if (href === "/app") return pathname === href;
  return pathname === href || pathname.startsWith(`${href}/`);
}

function RoleSelect({ compact = false }: { compact?: boolean }) {
  const { role, participant: details, busyTransactionId, setRole } = useProduct();

  return (
    <label className={`product-role-select relative flex items-center rounded-full border border-white/[0.09] bg-white/[0.025] ${compact ? "h-10 px-3" : "w-full p-3"}`}>
      <span className="sr-only">Active demo role</span>
      {!compact && (
        <span className="mr-3 flex size-9 shrink-0 items-center justify-center rounded-full bg-[var(--accent-soft)] text-[11px] font-medium text-[var(--accent-text)]">
          <span aria-hidden="true">{details.label.slice(0, 1)}</span>
        </span>
      )}
      <span className={`min-w-0 ${compact ? "block" : "flex-1"}`} aria-hidden="true">
        {!compact && <span className="block text-[9px] uppercase tracking-[0.12em] text-[var(--foreground-subtle)]">Acting as</span>}
        <span className="block truncate text-[12px] font-medium text-[var(--foreground)]">{details.label}</span>
        {!compact && <span className="mt-0.5 block truncate font-mono text-[9px] text-[var(--foreground-subtle)]">{details.party}</span>}
      </span>
      <select
        value={role}
        disabled={busyTransactionId !== null}
        onChange={(event) => setRole(event.target.value as ProductRole)}
        className="absolute inset-0 size-full cursor-pointer appearance-none rounded-full opacity-0 disabled:cursor-wait"
      >
        {PRODUCT_ROLES.map((item) => <option key={item.id} value={item.id}>{item.label} · {item.account}</option>)}
      </select>
      <ChevronDown aria-hidden="true" className={`size-3.5 shrink-0 text-[var(--foreground-subtle)] ${compact ? "ml-2" : ""}`} />
    </label>
  );
}

function ScopeSelect({ compact = false }: { compact?: boolean }) {
  const { role, gpParty, regulatorParty, busyTransactionId, setScopeParty } = useProduct();
  if (role !== "gp" && role !== "regulator") return null;
  const identities = role === "gp" ? GP_IDENTITIES : REGULATOR_IDENTITIES;
  const value = role === "gp" ? gpParty : regulatorParty;
  const label = role === "gp" ? "Active fund manager" : "Active jurisdiction observer";

  return (
    <label className={`product-role-select relative flex items-center rounded-full border border-white/[0.09] bg-white/[0.025] ${compact ? "h-10 max-w-[155px] px-3" : "w-full px-3 py-2.5"}`}>
      <span className="sr-only">{label}</span>
      <span aria-hidden="true" className="min-w-0 flex-1">
        {!compact && <span className="block text-[9px] uppercase tracking-[0.12em] text-[var(--foreground-subtle)]">Scoped identity</span>}
        <span className="block truncate font-mono text-[9px] text-[var(--foreground-muted)]">{value}</span>
      </span>
      <select
        value={value}
        disabled={busyTransactionId !== null}
        onChange={(event) => setScopeParty(role, event.target.value)}
        className="absolute inset-0 size-full cursor-pointer appearance-none rounded-full opacity-0 disabled:cursor-wait"
      >
        {identities.map((identity) => <option key={identity.party} value={identity.party}>{identity.account}</option>)}
      </select>
      <ChevronDown aria-hidden="true" className="ml-2 size-3.5 shrink-0 text-[var(--foreground-subtle)]" />
    </label>
  );
}

export function ProductShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [utilityOpen, setUtilityOpen] = useState(false);
  const utilityButtonRef = useRef<HTMLButtonElement>(null);
  const utilityMenuRef = useRef<HTMLDivElement>(null);
  const { hydrated, notice, resetProduct, busyTransactionId, participant, visibleTransactions } = useProduct();
  const page = pageTitles.find((item) => pathname.startsWith(item.prefix)) ?? pageTitles[pageTitles.length - 1];
  const activeSettlementCount = visibleTransactions.filter(
    (transaction) => transactionHasPendingWorkflow(transaction) || transactionNeedsPrivacyVerification(transaction),
  ).length;

  useEffect(() => {
    if (!utilityOpen) return;
    function closeOnEscape(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      setUtilityOpen(false);
      window.requestAnimationFrame(() => utilityButtonRef.current?.focus());
    }
    function closeOnOutsidePointer(event: PointerEvent) {
      const target = event.target as Node;
      if (!utilityMenuRef.current?.contains(target) && !utilityButtonRef.current?.contains(target)) setUtilityOpen(false);
    }
    document.addEventListener("keydown", closeOnEscape);
    document.addEventListener("pointerdown", closeOnOutsidePointer);
    return () => {
      document.removeEventListener("keydown", closeOnEscape);
      document.removeEventListener("pointerdown", closeOnOutsidePointer);
    };
  }, [utilityOpen]);

  function requestReset() {
    if (busyTransactionId) return;
    if (window.confirm("Reset every simulated transaction, role, and observer route to the seeded demo state?")) {
      resetProduct();
      setUtilityOpen(false);
    }
  }

  return (
    <div className="product-shell min-h-screen">
      <a href="#product-main" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[100] focus:rounded-full focus:bg-[var(--accent)] focus:px-4 focus:py-2 focus:text-sm focus:text-white">Skip to content</a>

      <aside className="product-sidebar" aria-label="Product sidebar">
        <div className="flex min-h-full flex-col">
          <div className="px-5 pb-7 pt-6">
            <SolumLogo href="/app" compact />
          </div>

          <nav className="px-3" aria-label="Product navigation">
            <p className="px-3 pb-2 text-[9px] uppercase tracking-[0.14em] text-[var(--foreground-subtle)]">Workspace</p>
            <ul className="space-y-1">
              {navigation.map(({ href, label, icon: Icon }) => {
                const active = isActive(pathname, href);
                return (
                  <li key={href}>
                    <Link href={href} aria-current={active ? "page" : undefined} className={`product-nav-link ${active ? "product-nav-link-active" : ""}`}>
                      <Icon aria-hidden="true" className="size-4" strokeWidth={1.65} />
                      <span>{label}</span>
                      {label === "Settlements" && activeSettlementCount > 0 && <span className="ml-auto rounded-full bg-[var(--accent-soft)] px-2 py-0.5 font-mono text-[9px] text-[var(--accent-text)]">{activeSettlementCount}</span>}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </nav>

          <div className="mt-auto space-y-3 px-4 pb-5">
            <div className="rounded-[16px] border border-white/[0.08] bg-white/[0.02] p-3.5">
              <div className="flex items-center gap-2 font-mono text-[9px] uppercase tracking-[0.09em] text-[var(--accent-text)]">
                <Radio aria-hidden="true" className="size-3" />
                Closed simulation
              </div>
              <p className="mt-2 text-[10px] leading-4 text-[var(--foreground-subtle)]">Persisted state · invariant-checking simulation engine</p>
            </div>
            <RoleSelect />
            <ScopeSelect />
            <div className="grid grid-cols-2 gap-2">
              <Link href="/" className="product-quiet-button">
                <ArrowLeft aria-hidden="true" className="size-3.5" />
                Site
              </Link>
              <button type="button" onClick={requestReset} disabled={busyTransactionId !== null} className="product-quiet-button disabled:cursor-wait disabled:opacity-45">
                <RotateCcw aria-hidden="true" className="size-3.5" />
                Reset
              </button>
            </div>
          </div>
        </div>
      </aside>

      <div className="min-w-0 xl:pl-[248px]">
        <header className="product-topbar">
          <div className="flex min-w-0 items-center gap-3">
            <div className="xl:hidden"><SolumLogo href="/app" compact /></div>
            <div className="hidden min-w-0 xl:block">
              <p className="font-mono text-[8px] uppercase tracking-[0.13em] text-[var(--foreground-subtle)]">{page.kicker}</p>
              <p className="mt-0.5 truncate text-sm font-medium text-[var(--foreground)]">{page.title}</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <span className="hidden items-center gap-2 rounded-full border border-white/[0.08] bg-white/[0.02] px-3 py-2 font-mono text-[9px] text-[var(--foreground-muted)] md:inline-flex">
              <span className={`size-1.5 rounded-full ${busyTransactionId ? "animate-pulse bg-[var(--accent-text)]" : "bg-[var(--accent)]"}`} aria-hidden="true" />
              {busyTransactionId ? "Submitting action" : "Simulation ready"}
            </span>
            <div className="xl:hidden"><RoleSelect compact /></div>
            <div className="hidden min-w-0 text-right xl:block"><p className="truncate text-[10px] text-[var(--foreground-muted)]">{participant.account}</p><p className="mt-0.5 truncate font-mono text-[8px] text-[var(--foreground-subtle)]">{participant.party}</p></div>
            <button ref={utilityButtonRef} type="button" onClick={() => setUtilityOpen((open) => !open)} aria-expanded={utilityOpen} aria-controls="product-utility-menu" aria-haspopup="true" aria-label={`${utilityOpen ? "Close" : "Open"} workspace controls`} className="inline-flex size-10 items-center justify-center rounded-full border border-white/[0.09] bg-white/[0.025] text-[var(--foreground-muted)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-text)] xl:hidden">{utilityOpen ? <X aria-hidden="true" className="size-4" /> : <Menu aria-hidden="true" className="size-4" />}</button>
          </div>
        </header>

        {utilityOpen && <div ref={utilityMenuRef} id="product-utility-menu" aria-label="Workspace controls" className="fixed right-4 top-[66px] z-[70] w-[260px] rounded-[18px] border border-white/[0.12] bg-[#111719] p-3 shadow-2xl xl:hidden">
          <p className="px-2 pb-2 font-mono text-[8px] uppercase tracking-[0.12em] text-[var(--foreground-subtle)]">Workspace controls</p>
          <ScopeSelect />
          <div className="mt-2 grid grid-cols-2 gap-2">
            <Link href="/" onClick={() => setUtilityOpen(false)} className="product-quiet-button"><ArrowLeft aria-hidden="true" className="size-3.5" /> Site</Link>
            <button type="button" onClick={requestReset} disabled={busyTransactionId !== null} className="product-quiet-button disabled:opacity-45"><RotateCcw aria-hidden="true" className="size-3.5" /> Reset</button>
          </div>
        </div>}

        <div className="product-notice" role="status" aria-live="polite">
          <span className="size-1.5 shrink-0 rounded-full bg-[var(--accent)]" aria-hidden="true" />
          <span className="min-w-0">{notice}</span>
        </div>

        <main id="product-main" className="product-main" tabIndex={-1}>
          {hydrated ? children : <div className="product-panel flex min-h-[520px] items-center justify-center"><span className="text-sm text-[var(--foreground-muted)]">Restoring scoped workspace…</span></div>}
        </main>
      </div>

      <nav className="product-mobile-nav" aria-label="Mobile product navigation">
        {navigation.map(({ href, shortLabel, icon: Icon }) => {
          const active = isActive(pathname, href);
          return (
            <Link key={href} href={href} onClick={() => setUtilityOpen(false)} aria-current={active ? "page" : undefined} className={`product-mobile-link ${active ? "product-mobile-link-active" : ""}`}>
              <Icon aria-hidden="true" className="size-[17px]" strokeWidth={1.65} />
              <span>{shortLabel}</span>
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
