import type { Metadata } from "next";
import { TransactionsView } from "@/components/product/transactions-view";

export const metadata: Metadata = {
  title: "Settlements — Solum workspace",
  description: "Advance directed LP-secondary transfers through reservation, GP consent, atomic DvP, and privacy verification.",
};

export default function TransactionsPage() {
  return <TransactionsView />;
}
