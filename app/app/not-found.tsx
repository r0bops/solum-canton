import Link from "next/link";
import { ArrowLeft, SearchX } from "lucide-react";

export default function ProductNotFound() {
  return (
    <div className="product-panel flex min-h-[560px] items-center justify-center p-8 text-center">
      <div className="max-w-md">
        <span className="mx-auto flex size-12 items-center justify-center rounded-full border border-white/[0.08] bg-white/[0.025] text-[var(--foreground-subtle)]">
          <SearchX aria-hidden="true" className="size-5" strokeWidth={1.5} />
        </span>
        <p className="mt-6 font-mono text-[9px] uppercase tracking-[0.12em] text-[var(--accent-text)]">404 · Participant query</p>
        <h1 className="mt-3 text-3xl font-medium tracking-[-0.045em]">This private record was not found.</h1>
        <p className="mt-3 text-[13px] leading-6 text-[var(--foreground-muted)]">It may not exist, or it may not be available within this participant&apos;s scoped product view.</p>
        <Link href="/app/market" className="button-secondary mt-7 h-10 px-5 text-[12px]"><ArrowLeft aria-hidden="true" className="size-3.5" /> Back to private market</Link>
      </div>
    </div>
  );
}
