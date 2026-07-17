type SectionHeadingProps = {
  children: React.ReactNode;
  id?: string;
};

export function SectionHeading({ children, id }: SectionHeadingProps) {
  return (
    <h2 id={id} className="text-[clamp(2rem,3vw,2.65rem)] leading-tight font-normal tracking-[-0.045em] text-[var(--foreground)]">
      {children}
    </h2>
  );
}
