import type { Metadata } from "next";
import { TransactionWorkspace } from "@/components/product/transaction-workspace";

export async function generateMetadata({ params }: { params: Promise<{ transactionId: string }> }): Promise<Metadata> {
  const { transactionId } = await params;
  return {
    title: `${transactionId} — Solum settlement`,
    description: "Inspect and advance a participant-scoped LP-secondary settlement in the Solum closed simulation.",
  };
}

export default async function TransactionPage({ params }: { params: Promise<{ transactionId: string }> }) {
  const { transactionId } = await params;
  return <TransactionWorkspace transactionId={transactionId} />;
}
