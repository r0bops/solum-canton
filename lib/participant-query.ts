import {
  formatCethScaled,
  formatDateTime,
  formatPriceScaled,
  formatUnits,
  getOpportunity,
  transactionAmountScaled,
  type LedgerUpdateKind,
  type ProductRole,
  type ProductTransaction,
} from "@/lib/product";

export type PrivacyLens = ProductRole | "uninvolved";
export type ContractField = readonly [string, string];

export type ParticipantContract = {
  template: string;
  id: string;
  title: string;
  subtitle: string;
  fields: readonly ContractField[];
  witnesses: readonly string[];
  updateKind: LedgerUpdateKind;
};

export type ParticipantQueryResult = {
  party: string;
  contracts: ParticipantContract[];
};

export function partyForLens(transaction: ProductTransaction, lens: PrivacyLens) {
  if (lens === "seller") return transaction.seller;
  if (lens === "buyer") return transaction.buyer;
  if (lens === "gp") return transaction.managerParty;
  if (lens === "regulator") return transaction.regulatorParty;
  return "#Party-C";
}

function updateFor(transaction: ProductTransaction, kind: LedgerUpdateKind) {
  return transaction.updates.find((update) => update.kind === kind);
}

function contractId(transaction: ProductTransaction, kind: LedgerUpdateKind, template: string) {
  const update = updateFor(transaction, kind);
  const seed = update?.id ?? `${transaction.id}-${kind}`;
  return `#C-${seed.replaceAll("_", "").slice(-12)}::${template}`;
}

function contract(
  transaction: ProductTransaction,
  updateKind: LedgerUpdateKind,
  template: string,
  title: string,
  subtitle: string,
  witnesses: readonly string[],
  fields: readonly ContractField[],
): ParticipantContract {
  return {
    template,
    id: contractId(transaction, updateKind, template),
    title,
    subtitle,
    fields,
    witnesses,
    updateKind,
  };
}

/**
 * Builds the simulation's committed contract history from structured ledger
 * updates. Query filtering happens by exact party witness, never by UI role.
 */
export function allTransactionContracts(transaction: ProductTransaction): ParticipantContract[] {
  const opportunity = getOpportunity(transaction.assetId);
  const fund = opportunity?.name ?? "Private fund interest";
  const assetClass = opportunity?.assetClass ?? "Private Markets";
  const amount = formatCethScaled(transactionAmountScaled(transaction));
  const transferParties = [transaction.seller, transaction.buyer, transaction.managerParty, transaction.operatorParty] as const;
  const reservationParties = [transaction.cethRegistryParty, transaction.buyer, transaction.seller, transaction.managerParty, transaction.operatorParty] as const;
  const settlementParties = [transaction.seller, transaction.buyer, transaction.managerParty, transaction.operatorParty] as const;
  const records: ParticipantContract[] = [];

  if (updateFor(transaction, "directed_offer")) {
    records.push(contract(
      transaction,
      "directed_offer",
      "DirectedOffer",
      "Private offer",
      "Bilateral terms",
      transferParties,
      [
        ["seller", transaction.seller],
        ["buyer", transaction.buyer],
        ["fund", fund],
        ["asset_class", assetClass],
        ["units", formatUnits(transaction.units)],
        ["price_per_unit", formatPriceScaled(transaction.pricePerUnitScaled)],
        ["trade_ref", transaction.id],
      ],
    ));
  }

  if (updateFor(transaction, "funds_reserved")) {
    records.push(contract(
      transaction,
      "funds_reserved",
      "CethReservation",
      "cETH reservation",
      transaction.state === "rejected" || transaction.state === "cancelled" ? "Released without transfer" : "Ledger-reserved · no third-party escrow",
      reservationParties,
      [
        ["registry", transaction.cethRegistryParty],
        ["buyer", transaction.buyer],
        ["amount", amount],
        ["trade_ref", transaction.id],
      ],
    ));
  }

  if (updateFor(transaction, "consent_requested")) {
    records.push(contract(
      transaction,
      "consent_requested",
      "TransferRequest",
      "Fund transfer request",
      "Manager review record",
      transferParties,
      [
        ["seller", transaction.seller],
        ["buyer", transaction.buyer],
        ["gp", transaction.managerParty],
        ["fund", fund],
        ["units", formatUnits(transaction.units)],
        ["requested_at", formatDateTime(updateFor(transaction, "consent_requested")?.recordedAt ?? transaction.updatedAt)],
      ],
    ));
  }

  if (updateFor(transaction, "consent_approved")) {
    records.push(contract(
      transaction,
      "consent_approved",
      "ApprovedTransfer",
      "Recorded GP consent",
      "Transfer approval",
      transferParties,
      [
        ["seller", transaction.seller],
        ["buyer", transaction.buyer],
        ["gp", transaction.managerParty],
        ["fund", fund],
        ["units", formatUnits(transaction.units)],
        ["consent_ref", transaction.consentRef ?? "Pending receipt"],
        ["approved_at", formatDateTime(updateFor(transaction, "consent_approved")?.recordedAt ?? transaction.updatedAt)],
      ],
    ));
  }

  if (updateFor(transaction, "consent_rejected")) {
    records.push(contract(
      transaction,
      "consent_rejected",
      "TransferRejection",
      "Transfer decision",
      "No asset or cETH movement",
      transferParties,
      [
        ["gp", transaction.managerParty],
        ["fund", fund],
        ["units", formatUnits(transaction.units)],
        ["total_price", amount],
        ["reason", transaction.rejectionReason ?? "Transfer restriction"],
        ["rejected_at", formatDateTime(transaction.decidedAt ?? transaction.updatedAt)],
      ],
    ));
  }

  if (updateFor(transaction, "atomic_settlement")) {
    const settledAt = transaction.settledAt ?? updateFor(transaction, "atomic_settlement")?.recordedAt ?? transaction.updatedAt;
    records.push(contract(
      transaction,
      "atomic_settlement",
      "SettlementRecord",
      "Atomic settlement receipt",
      `Scoped to ${transaction.jurisdiction}`,
      settlementParties,
      [
        ["seller", transaction.seller],
        ["buyer", transaction.buyer],
        ["gp", transaction.managerParty],
        ["fund", fund],
        ["asset_class", assetClass],
        ["units", formatUnits(transaction.units)],
        ["total_price", amount],
        ["trade_ref", transaction.id],
        ["consent_ref", transaction.consentRef ?? "Unrecorded"],
        ["settled_at", formatDateTime(settledAt)],
      ],
    ));
    records.push(contract(
      transaction,
      "atomic_settlement",
      "RegulatorSettlementReceipt",
      "Scoped settlement receipt",
      `Observer view · ${transaction.jurisdiction}`,
      [transaction.regulatorParty],
      [
        ["jurisdiction", transaction.jurisdiction],
        ["role", "Observer"],
        ["parties", `${transaction.seller}, ${transaction.buyer}`],
        ["asset_class", assetClass],
        ["units", formatUnits(transaction.units)],
        ["trade_ref", transaction.id],
        ["settled_at", formatDateTime(settledAt)],
        ["status", "Settled"],
      ],
    ));
  }

  return records;
}

export function queryTransactionContracts(transaction: ProductTransaction, party: string): ParticipantQueryResult {
  const contracts = allTransactionContracts(transaction)
    .filter((contractRecord) => contractRecord.witnesses.includes(party));
  return { party, contracts };
}

export function queryTransactionAsLens(transaction: ProductTransaction, lens: PrivacyLens) {
  return queryTransactionContracts(transaction, partyForLens(transaction, lens));
}

export function verifyTransactionPrivacy(transaction: ProductTransaction) {
  if (transaction.progress < 5 || !updateFor(transaction, "atomic_settlement")) {
    throw new Error("Privacy verification requires a committed atomic settlement.");
  }

  const involved = [
    { lens: "seller", template: "SettlementRecord" },
    { lens: "buyer", template: "SettlementRecord" },
    { lens: "gp", template: "SettlementRecord" },
    { lens: "regulator", template: "RegulatorSettlementReceipt" },
  ] as const satisfies ReadonlyArray<{ lens: PrivacyLens; template: string }>;
  for (const { lens, template } of involved) {
    const result = queryTransactionAsLens(transaction, lens);
    if (!result.contracts.some((item) => item.template === template)) {
      throw new Error(`${lens} query is missing the scoped settlement record.`);
    }
  }

  const uninvolved = queryTransactionAsLens(transaction, "uninvolved");
  if (uninvolved.contracts.length !== 0) {
    throw new Error("Privacy verification failed: the uninvolved LP received transaction contracts.");
  }

  return true;
}
