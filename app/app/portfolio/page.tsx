import type { Metadata } from "next";
import { PortfolioView } from "@/components/product/portfolio-view";

export const metadata: Metadata = {
  title: "Portfolio — Solum workspace",
  description: "Inspect participant-owned fund positions and transfer encumbrances in the Solum closed simulation.",
};

export default function PortfolioPage() {
  return <PortfolioView />;
}
