import type { Opportunity } from "@/lib/product";

export function AssetVisual({ opportunity, compact = false }: { opportunity: Opportunity; compact?: boolean }) {
  return (
    <div className={`asset-visual asset-visual-${opportunity.accent} ${compact ? "asset-visual-compact" : ""}`} aria-hidden="true">
      <div className="asset-visual-grid" />
      <span className="asset-visual-code">{opportunity.shortName}</span>
      <span className="asset-visual-index">{String(opportunity.vintage).slice(-2)} / {opportunity.jurisdiction}</span>
    </div>
  );
}
