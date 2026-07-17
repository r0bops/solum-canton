import { EyeOff, LockKeyhole, ShieldAlert } from "lucide-react";
import { SectionHeading } from "@/components/section-heading";

const problems = [
  {
    title: "Locked capital",
    body: "LPs commit to funds for ~10 years; secondaries are the only exit.",
    icon: LockKeyhole,
  },
  {
    title: "Leakage kills price",
    body: "If the market learns you're a seller, the discount widens and co-investors ask questions.",
    icon: EyeOff,
  },
  {
    title: "Settlement risk",
    body: "Payment and ownership transfer are separate events, weeks apart, held together by lawyers and escrow.",
    icon: ShieldAlert,
  },
] as const;

export function ProblemSection() {
  return (
    <section aria-labelledby="problem-heading" className="page-shell section-space pb-12 sm:pb-14 lg:pb-11">
      <SectionHeading id="problem-heading">A $150B market settled by email.</SectionHeading>
      <div className="mt-8 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        {problems.map(({ title, body, icon: Icon }) => (
          <article key={title} className="content-card min-h-[220px] p-6 sm:p-7 lg:min-h-[248px]">
            <div className="icon-tile">
              <Icon aria-hidden="true" className="size-5" strokeWidth={1.65} />
            </div>
            <h3 className="mt-7 text-xl font-medium tracking-[-0.03em] text-[var(--foreground)]">{title}</h3>
            <p className="mt-2 max-w-[36ch] text-[15px] leading-6 text-[var(--foreground-muted)]">{body}</p>
          </article>
        ))}
      </div>
    </section>
  );
}
