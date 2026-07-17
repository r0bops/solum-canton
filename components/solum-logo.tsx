import Link from "next/link";

type SolumLogoProps = {
  href?: string;
  compact?: boolean;
};

export function SolumLogo({ href = "/", compact = false }: SolumLogoProps) {
  return (
    <Link
      href={href}
      aria-label="Solum home"
      className="group inline-flex items-center gap-3 rounded-sm text-[var(--foreground)] outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-text)] focus-visible:ring-offset-4 focus-visible:ring-offset-[var(--background)]"
    >
      <svg
        aria-hidden="true"
        viewBox="0 0 28 28"
        className="size-6 overflow-visible"
        fill="none"
      >
        <circle cx="14" cy="14" r="9.5" stroke="currentColor" strokeWidth="1.4" strokeDasharray="5 3" />
        <path d="M5.5 14h4m9 0h4M14 5.5v4m0 9v4" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
        <path d="m10.4 11.2 3.6-2 3.6 2v5.6l-3.6 2-3.6-2v-5.6Z" stroke="currentColor" strokeWidth="1.25" />
      </svg>
      <span className={`${compact ? "text-[13px]" : "text-sm"} font-medium tracking-[0.36em]`}>SOLUM</span>
    </Link>
  );
}
