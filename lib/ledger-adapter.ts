import { transactionAmountScaled, type ProductRole, type ProductTransaction, type WorkflowStep } from "@/lib/product";

export type LedgerReceipt = {
  updateId: string;
  recordedAt: string;
  mode: "simulation";
};

export type LedgerCommand = "advance" | "reject" | "cancel";

export type LedgerAction = {
  command: LedgerCommand;
  transaction: ProductTransaction;
  stepIndex: number | null;
  step?: WorkflowStep;
  signerRole: ProductRole | null;
  coSigners?: ProductRole[];
  consentRef?: string;
  reason?: string;
  sellerCommittedUnits: number;
  buyerAvailableCethScaled: number;
};

export interface LedgerAdapter {
  readonly mode: "simulation";
  submit(action: LedgerAction): Promise<LedgerReceipt>;
}

function compactHash(value: string) {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return Math.abs(hash >>> 0).toString(16).padStart(8, "0");
}

function assertAdvance(action: LedgerAction) {
  const { transaction, step, stepIndex, signerRole } = action;
  if (!step || stepIndex === null) throw new Error("Ledger step metadata is missing.");
  if (transaction.progress !== stepIndex) throw new Error("The transaction changed before this command could commit.");
  if (["rejected", "cancelled"].includes(transaction.state)) throw new Error("A closed transaction cannot be advanced.");
  if (transaction.cancellationRequestedAt) throw new Error("A pending joint cancellation blocks further settlement commands.");
  if (step.actorRole !== signerRole) throw new Error(`This command requires the ${step.actor} signer.`);
  if (!transaction.managerParty || !transaction.regulatorParty) throw new Error("The transaction is missing scoped manager or observer parties.");

  const amountScaled = transactionAmountScaled(transaction);
  if (stepIndex === 0 && action.sellerCommittedUnits < transaction.units) {
    throw new Error("The seller does not own enough unlocked units for this offer.");
  }
  if (stepIndex === 1 && action.buyerAvailableCethScaled < amountScaled) {
    throw new Error("The buyer has insufficient available cETH for this reservation.");
  }
  if (stepIndex === 2) {
    if (!transaction.buyerCredentialRef) throw new Error("Buyer acceptance requires an InvestorCredential reference.");
    if (!Number.isFinite(Date.parse(transaction.buyerCredentialValidUntil)) || Date.parse(transaction.buyerCredentialValidUntil) < Date.now()) {
      throw new Error("The selected buyer credential has expired.");
    }
  }
  if (stepIndex === 3 && (!action.consentRef || action.consentRef.trim().length < 4)) {
    throw new Error("GP approval requires a non-empty consent reference.");
  }
  if (stepIndex === 4) {
    if (transaction.state !== "approved") throw new Error("Atomic settlement requires recorded GP consent.");
    if (!transaction.consentRef) throw new Error("Atomic settlement requires the GP consent reference.");
    if (action.sellerCommittedUnits < transaction.units) throw new Error("The seller's committed units are no longer available.");
  }
}

function assertTerminalCommand(action: LedgerAction) {
  const { transaction, signerRole } = action;
  if (["rejected", "cancelled", "settled"].includes(transaction.state)) throw new Error("This transaction is already closed.");
  if (action.command === "reject") {
    if (transaction.progress !== 3 || signerRole !== "gp") throw new Error("Only the assigned GP can reject a pending consent request.");
    if (!action.reason || action.reason.trim().length < 4) throw new Error("GP rejection requires a reason.");
    return;
  }
  if (action.command === "cancel") {
    const joint = transaction.progress === 2 || transaction.progress === 4;
    const sellerOnly = transaction.progress === 1 || transaction.progress === 3;
    if (sellerOnly && signerRole !== "seller") throw new Error("This cancellation stage requires the seller signature.");
    if (joint && (signerRole !== "buyer" || !action.coSigners?.includes("seller") || !transaction.cancellationRequestedAt)) {
      throw new Error("This cancellation stage requires Seller + Buyer authorization.");
    }
    if (!joint && !sellerOnly) throw new Error("No cancellation choice is available at this workflow stage.");
  }
}

class ClosedSimulationAdapter implements LedgerAdapter {
  readonly mode = "simulation" as const;

  async submit(action: LedgerAction): Promise<LedgerReceipt> {
    if (action.command === "advance") assertAdvance(action);
    else assertTerminalCommand(action);

    await new Promise((resolve) => window.setTimeout(resolve, 260));
    const previousTimestamp = Date.parse(action.transaction.updatedAt);
    const recordedAt = new Date(Math.max(Date.now(), Number.isFinite(previousTimestamp) ? previousTimestamp + 1 : 0)).toISOString();
    const entropy = typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${performance.now()}:${Math.random()}`;
    const suffix = compactHash(`${action.transaction.id}:${action.command}:${action.stepIndex ?? "terminal"}:${recordedAt}:${entropy}`);
    return {
      updateId: `upd_${action.transaction.id.toLowerCase().replaceAll("-", "_")}_${suffix}`,
      recordedAt,
      mode: this.mode,
    };
  }
}

export const ledgerAdapter: LedgerAdapter = new ClosedSimulationAdapter();
