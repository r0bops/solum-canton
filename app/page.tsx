import { Footer } from "@/components/footer";
import { Hero } from "@/components/hero";
import { HowItWorks } from "@/components/how-it-works";
import { PrivacyProof } from "@/components/privacy-proof";
import { ProblemSection } from "@/components/problem-section";
import { WhyCanton } from "@/components/why-canton";

export default function Home() {
  return (
    <>
      <a href="#landing-main" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[100] focus:rounded-full focus:bg-[var(--accent)] focus:px-4 focus:py-2 focus:text-sm focus:text-white">Skip to content</a>
      <main id="landing-main" tabIndex={-1}>
        <Hero />
        <div className="page-surface">
          <ProblemSection />
          <HowItWorks />
          <PrivacyProof />
          <WhyCanton />
        </div>
      </main>
      <div className="page-surface">
        <Footer />
      </div>
    </>
  );
}
