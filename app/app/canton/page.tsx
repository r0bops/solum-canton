import type { Metadata } from "next";
import { CantonLedgerView } from "@/components/product/canton-ledger-view";

export const metadata: Metadata = {
  title: "Canton proof — Solum workspace",
  description: "Execute the Solum Daml workflow against Canton and verify participant-scoped contract disclosure.",
};

export default function CantonProofPage() {
  return <CantonLedgerView />;
}
