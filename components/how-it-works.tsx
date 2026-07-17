import { SectionHeading } from "@/components/section-heading";

const steps = [
  {
    title: "Private offer",
    body: "The selling LP creates an offer visible only to one chosen buyer. No listing, no orderbook, no broadcast.",
  },
  {
    title: "On-ledger consent",
    body: "The fund manager (GP) approves or rejects the transfer as a ledger action, with an audit trail. The consent requirement isn't bypassed — it's modeled.",
  },
  {
    title: "Atomic settlement",
    body: "Fund units and cETH payment move in one transaction. Both happen or neither does. No escrow.",
  },
  {
    title: "Scoped oversight",
    body: "Each regulator automatically observes a price-free receipt for exactly its jurisdiction. No reports or key custody, and no participant or regulator receives a full-market view.",
  },
] as const;

export function HowItWorks() {
  return (
    <section id="how-it-works" aria-labelledby="works-heading" className="page-shell scroll-mt-8 pb-16 lg:pb-10">
      <SectionHeading id="works-heading">How it works</SectionHeading>
      <ol className="relative mt-8 grid gap-0 lg:grid-cols-4">
        {steps.map((step, index) => (
          <li key={step.title} className="step-item relative pb-9 pl-14 last:pb-0 lg:min-h-[180px] lg:border-l lg:border-white/[0.12] lg:px-6 lg:pb-0 lg:first:border-l-0 lg:first:pl-0">
            <span className="step-line absolute top-11 bottom-0 left-[18px] w-px bg-white/[0.10] lg:hidden" aria-hidden="true" />
            <div className="lg:flex lg:items-center lg:gap-3">
              <span className="absolute top-0 left-0 flex size-9 items-center justify-center rounded-[11px] bg-[var(--accent-soft)] text-base font-medium text-[var(--accent-text)] lg:static lg:size-10">{index + 1}</span>
              <h3 className="pt-1.5 text-[17px] font-medium tracking-[-0.025em] text-[var(--foreground)] lg:pt-0">{step.title}</h3>
            </div>
            <p className="mt-3 text-[14px] leading-[1.65] text-[var(--foreground-muted)] lg:text-[15px]">{step.body}</p>
          </li>
        ))}
      </ol>
    </section>
  );
}
