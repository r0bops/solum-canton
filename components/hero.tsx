import Image from "next/image";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { Header } from "@/components/header";
import { SimulationCard } from "@/components/simulation-card";

export function Hero() {
  return (
    <section id="product" aria-labelledby="hero-heading" className="hero relative isolate min-h-[820px] overflow-hidden">
      <Image
        src="/images/solum-hero.webp"
        alt="Dark glass office tower above a misty landscape at dusk, with a single muted green window illuminated"
        fill
        priority
        sizes="100vw"
        className="-z-30 object-cover object-[66%_center] md:object-center"
      />
      <div aria-hidden="true" className="absolute inset-0 -z-20 bg-[linear-gradient(90deg,rgba(8,11,13,0.90)_0%,rgba(8,11,13,0.54)_51%,rgba(8,11,13,0.18)_100%)]" />
      <div aria-hidden="true" className="absolute inset-0 -z-10 bg-[linear-gradient(0deg,rgba(8,11,13,0.96)_0%,rgba(8,11,13,0.38)_35%,transparent_65%)]" />
      <Header />

      <div className="page-shell relative flex min-h-[820px] flex-col pb-8 pt-40 sm:pt-44 lg:pt-48">
        <div className="hero-enter max-w-[720px]">
          <p className="text-[13px] font-medium tracking-[0.015em] text-[var(--accent-text)] sm:text-sm">LP secondaries · Canton Network</p>
          <h1 id="hero-heading" className="mt-5 max-w-[690px] text-[clamp(3rem,5.6vw,5.15rem)] leading-[0.99] font-normal tracking-[-0.055em] text-[var(--foreground)]">
            Solid ground for private markets.
          </h1>
          <p className="mt-6 max-w-[620px] text-[15px] leading-7 text-[var(--foreground-muted)] sm:text-[16px]">
            Sell a private fund stake without the market ever knowing. On-ledger GP consent, atomic delivery-versus-payment in cETH, and privacy enforced by the ledger itself — uninvolved investors never even see that a trade occurred.
          </p>
          <div className="mt-7 flex flex-wrap gap-3">
            <Link href="/app" className="button-primary h-12 px-6">
              Enter the demo
              <ArrowRight aria-hidden="true" className="size-4" />
            </Link>
            <a href="#how-it-works" className="button-secondary h-12 px-6">Read the model</a>
          </div>
        </div>

        <div className="mt-auto self-stretch pt-12 lg:absolute lg:right-16 lg:bottom-6 lg:w-[620px] lg:pt-0 xl:right-[max(64px,calc((100vw-1040px)/2))]">
          <SimulationCard />
        </div>
      </div>
    </section>
  );
}
