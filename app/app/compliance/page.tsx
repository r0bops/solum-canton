import type { Metadata } from "next";
import { ComplianceView } from "@/components/product/compliance-view";

export const metadata: Metadata = {
  title: "Compliance — Solum workspace",
  description: "Review participant credentials, fund-manager consent, policy invariants, and jurisdiction-scoped observer records.",
};

export default function CompliancePage() {
  return <ComplianceView />;
}
