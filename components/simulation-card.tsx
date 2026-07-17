import Link from "next/link";
import { ArrowLeftRight, ArrowRight, Landmark, ShieldCheck, UserRound } from "lucide-react";

const roleItems = [
  { label: "Seller", icon: UserRound },
  { label: "Buyer", icon: ArrowLeftRight },
  { label: "GP", icon: ShieldCheck },
  { label: "Regulator", icon: Landmark },
] as const;

export function SimulationCard() {
  return (
    <aside aria-label="Closed simulation roles" className="simulation-card">
      <h2 className="text-lg font-medium tracking-[-0.025em] text-[var(--foreground)]">Closed simulation</h2>
      <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
        {roleItems.map(({ label, icon: Icon }) => (
          <div key={label} className="flex h-12 items-center justify-center gap-2 rounded-xl border border-white/[0.08] bg-white/[0.025] px-3 text-[13px] text-[var(--foreground)]">
            <Icon aria-hidden="true" className="size-4 text-[var(--accent-text)]" strokeWidth={1.8} />
            <span>{label}</span>
          </div>
        ))}
      </div>
      <div className="mt-4 border-t border-white/[0.12] pt-3 text-right">
        <Link href="/app" className="inline-flex items-center gap-3 rounded-md px-1 py-1 text-[13px] text-[var(--accent-text)] outline-none transition-colors hover:text-white focus-visible:ring-2 focus-visible:ring-[var(--accent-text)]">
          Launch /app
          <ArrowRight aria-hidden="true" className="size-3.5" />
        </Link>
      </div>
    </aside>
  );
}
