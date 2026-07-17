import { Cuboid, Layers3, UsersRound } from "lucide-react";
import { SectionHeading } from "@/components/section-heading";

const features = [
  { body: "Sub-transaction privacy is native — no ZK circuits, no encryption key management.", icon: Layers3 },
  { body: "Regulators join as observers on contracts, not as auditors of exports.", icon: UsersRound },
  { body: "cETH settlement is CIP-56 (Canton Token Standard) — composable with other institutional assets.", icon: Cuboid },
] as const;

export function WhyCanton() {
  return (
    <section id="canton" aria-labelledby="canton-heading" className="page-shell scroll-mt-8 pb-16 sm:pb-20 lg:pb-8">
      <SectionHeading id="canton-heading">Why Canton</SectionHeading>
      <div className="mt-8 grid gap-4 lg:grid-cols-3">
        {features.map(({ body, icon: Icon }) => (
          <article key={body} className="content-card flex min-h-[152px] items-start gap-5 p-6 lg:min-h-[174px]">
            <div className="icon-tile shrink-0">
              <Icon aria-hidden="true" className="size-5" strokeWidth={1.65} />
            </div>
            <p className="pt-1 text-[15px] leading-6 text-[var(--foreground-muted)]">{body}</p>
          </article>
        ))}
      </div>
      <p className="mt-4 text-[11px] leading-5 text-[var(--foreground-subtle)]">
        The closed browser demo uses a local cETH stand-in; the production settlement boundary targets the CIP-56 instrument on Canton.
      </p>
    </section>
  );
}
