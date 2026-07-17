import { transactionStateLabel, type TransactionState } from "@/lib/product";

export function StatusBadge({ state }: { state: TransactionState }) {
  const positive = state === "settled" || state === "approved";
  const terminal = state === "rejected" || state === "cancelled";
  return (
    <span className={`product-status-badge ${positive ? "product-status-positive" : ""} ${terminal ? "product-status-terminal" : ""}`}>
      <span className="size-1.5 rounded-full bg-current opacity-80" aria-hidden="true" />
      {transactionStateLabel(state)}
    </span>
  );
}
