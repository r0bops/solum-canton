export default function ProductLoading() {
  return (
    <div className="product-panel flex min-h-[520px] items-center justify-center" role="status">
      <span className="text-sm text-[var(--foreground-muted)]">Loading scoped workspace…</span>
    </div>
  );
}
