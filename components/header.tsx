"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowRight, Menu, X } from "lucide-react";
import { GITHUB_URL, NAV_ITEMS } from "@/lib/constants";
import { SolumLogo } from "@/components/solum-logo";

export function Header() {
  const [isOpen, setIsOpen] = useState(false);
  const headerRef = useRef<HTMLElement>(null);
  const menuButtonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!isOpen) return;

    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setIsOpen(false);
        window.requestAnimationFrame(() => menuButtonRef.current?.focus());
      }
    };
    const closeOnOutsideClick = (event: PointerEvent) => {
      if (headerRef.current && !headerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };

    document.addEventListener("keydown", closeOnEscape);
    document.addEventListener("pointerdown", closeOnOutsideClick);

    return () => {
      document.removeEventListener("keydown", closeOnEscape);
      document.removeEventListener("pointerdown", closeOnOutsideClick);
    };
  }, [isOpen]);

  return (
    <header ref={headerRef} className="absolute inset-x-0 top-0 z-40">
      <div className="page-shell relative flex h-24 items-center justify-between lg:h-28">
        <nav aria-label="Primary navigation" className="hidden w-[37%] items-center gap-2 lg:flex">
          {NAV_ITEMS.map((item) => (
            <a key={item.label} href={item.href} className="nav-pill">
              {item.label}
            </a>
          ))}
        </nav>

        <div className="lg:absolute lg:left-1/2 lg:-translate-x-1/2">
          <SolumLogo />
        </div>

        <div className="flex items-center gap-2 lg:w-[37%] lg:justify-end">
          <a href={GITHUB_URL} className="nav-pill header-github">
            GitHub
          </a>
          <Link href="/app" className="button-primary h-10 px-4 text-[13px] sm:px-5">
            Enter demo
            <ArrowRight aria-hidden="true" className="size-3.5" />
          </Link>
          <button
            ref={menuButtonRef}
            type="button"
            aria-label={isOpen ? "Close navigation menu" : "Open navigation menu"}
            aria-expanded={isOpen}
            aria-controls="mobile-navigation"
            aria-haspopup="true"
            onClick={() => setIsOpen((value) => !value)}
            className="icon-button lg:hidden"
          >
            {isOpen ? <X aria-hidden="true" className="size-4" /> : <Menu aria-hidden="true" className="size-4" />}
          </button>
        </div>

        {isOpen && (
          <nav
            id="mobile-navigation"
            aria-label="Mobile navigation"
            className="absolute inset-x-5 top-[82px] rounded-[18px] border border-[var(--border-strong)] bg-[rgba(12,16,18,0.96)] p-2 shadow-2xl shadow-black/30 backdrop-blur-md md:inset-x-8 lg:hidden"
          >
            <div className="grid grid-cols-2 gap-1">
              {NAV_ITEMS.map((item) => (
                <a
                  key={item.label}
                  href={item.href}
                  onClick={() => setIsOpen(false)}
                  className="rounded-xl px-4 py-3 text-sm text-[var(--foreground-muted)] transition-colors hover:bg-white/[0.05] hover:text-[var(--foreground)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-text)]"
                >
                  {item.label}
                </a>
              ))}
              <a
                href={GITHUB_URL}
                onClick={() => setIsOpen(false)}
                className="col-span-2 inline-flex items-center gap-2 rounded-xl px-4 py-3 text-sm text-[var(--foreground-muted)] transition-colors hover:bg-white/[0.05] hover:text-[var(--foreground)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-text)] sm:hidden"
              >
                GitHub
              </a>
            </div>
          </nav>
        )}
      </div>
    </header>
  );
}
