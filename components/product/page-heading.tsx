import type { ReactNode } from "react";

type PageHeadingProps = {
  eyebrow: string;
  title: string;
  description: string;
  action?: ReactNode;
};

export function PageHeading({ eyebrow, title, description, action }: PageHeadingProps) {
  return (
    <div className="flex flex-col gap-5 border-b border-white/[0.08] pb-7 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <p className="font-mono text-[9px] uppercase tracking-[0.14em] text-[var(--accent-text)]">{eyebrow}</p>
        <h1 className="mt-3 text-[clamp(2.4rem,5vw,4.75rem)] leading-[0.98] font-normal tracking-[-0.055em] text-[var(--foreground)]">{title}</h1>
        <p className="mt-4 max-w-2xl text-[13px] leading-5 text-[var(--foreground-muted)] sm:text-sm sm:leading-6">{description}</p>
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}
