import type { Metadata } from "next";
import { MarketView } from "@/components/product/market-view";

export const metadata: Metadata = {
  title: "Private market — Solum",
  description: "Explore permitted private-fund reference data and initiate participant-scoped bilateral settlement workflows.",
};

export default function MarketPage() {
  return <MarketView />;
}
