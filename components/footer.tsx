import Link from "next/link";
import { GITHUB_URL } from "@/lib/constants";
import { SolumLogo } from "@/components/solum-logo";

export function Footer() {
  return (
    <footer className="page-shell pb-12 sm:pb-14">
      <div className="border-t border-white/[0.11] pt-8">
        <div className="flex flex-col gap-8 md:flex-row md:items-center md:justify-between">
          <SolumLogo compact />
          <nav aria-label="Footer navigation" className="flex flex-wrap items-center gap-x-7 gap-y-3 text-[13px] text-[var(--foreground-muted)]">
            <Link href="/app" className="footer-link">Demo</Link>
            <a href={GITHUB_URL} className="footer-link">GitHub repo</a>
            <span>Built for HackCanton Season #2</span>
          </nav>
        </div>
        <p className="mt-8 text-[12px] text-[var(--foreground-subtle)] md:text-center">Demo runs a closed simulation between test parties.</p>
      </div>
    </footer>
  );
}
