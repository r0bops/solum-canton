"use client";

import Link from "next/link";
import { AlertTriangle, RotateCcw } from "lucide-react";

export default function ProductError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div className="product-panel flex min-h-[560px] items-center justify-center p-8 text-center">
      <div className="max-w-md">
        <AlertTriangle aria-hidden="true" className="mx-auto size-8 text-[#d4bb9b]" />
        <h1 className="mt-5 text-3xl font-medium tracking-[-0.045em]">The workspace could not be rendered.</h1>
        <p className="mt-3 text-[13px] leading-6 text-[var(--foreground-muted)]">No ledger command was submitted. Retry this view, or return to the product overview.</p>
        <div className="mt-7 flex flex-wrap justify-center gap-2">
          <button type="button" onClick={reset} className="button-primary h-10 px-5 text-[12px]"><RotateCcw aria-hidden="true" className="size-3.5" /> Retry view</button>
          <Link href="/app" className="button-secondary h-10 px-5 text-[12px]">Overview</Link>
        </div>
      </div>
    </div>
  );
}
