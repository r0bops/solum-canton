import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AssetDetailView } from "@/components/product/asset-detail-view";
import { getOpportunity, OPPORTUNITIES } from "@/lib/product";

type AssetPageProps = {
  params: Promise<{ assetId: string }>;
  searchParams: Promise<{ intent?: string | string[] }>;
};

export const dynamicParams = false;

export function generateStaticParams() {
  return OPPORTUNITIES.map((opportunity) => ({ assetId: opportunity.id }));
}

export async function generateMetadata({ params }: AssetPageProps): Promise<Metadata> {
  const { assetId } = await params;
  const opportunity = getOpportunity(assetId);
  if (!opportunity) return { title: "Opportunity not found — Solum" };
  return {
    title: `${opportunity.name} — Solum private market`,
    description: opportunity.description,
  };
}

export default async function AssetPage({ params, searchParams }: AssetPageProps) {
  const { assetId } = await params;
  const { intent } = await searchParams;
  if (!getOpportunity(assetId)) notFound();
  return <AssetDetailView assetId={assetId} sellIntent={intent === "sell"} />;
}
