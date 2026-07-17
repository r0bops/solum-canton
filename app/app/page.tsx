import type { Metadata } from "next";
import { DashboardView } from "@/components/product/dashboard-view";

export const metadata: Metadata = {
  title: "Overview — Solum workspace",
  description: "Operate the Solum closed LP-secondary settlement simulation across seller, buyer, GP, and regulator roles.",
};

export default function DemoPage() {
  return <DashboardView />;
}
