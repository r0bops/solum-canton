import {
  BUYER_CETH_OPENING_BALANCE_SCALED,
  buyerCredentialRefFor,
  DEMO_CETH_REGISTRY_PARTY,
  DEMO_CREDENTIAL_VALID_UNTIL,
  GP_IDENTITIES,
  OPPORTUNITIES,
  PRODUCT_ROLES,
  REGULATOR_IDENTITIES,
  SEED_HOLDINGS,
  SOLUM_OPERATOR_PARTY,
  transactionAmountScaled,
  transactionStateForProgress,
  WORKFLOW_STEPS,
  type ActivityEvent,
  type JurisdictionRoute,
  type LedgerUpdate,
  type ProductRole,
  type ProductTransaction,
} from "@/lib/product";

export const PRODUCT_STATE_VERSION = 3;
export const PRODUCT_STORAGE_KEY = `solum-product-state-v${PRODUCT_STATE_VERSION}`;

export type ProductSnapshot = {
  role: ProductRole;
  gpParty: string;
  regulatorParty: string;
  transactions: ProductTransaction[];
  activity: ActivityEvent[];
  jurisdictions: JurisdictionRoute[];
};

type PersistedProductState = {
  version: typeof PRODUCT_STATE_VERSION;
  snapshot: ProductSnapshot;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.length > 0 && value.length < 500;
}

function isTimestamp(value: unknown): value is string {
  return isNonEmptyString(value) && Number.isFinite(Date.parse(value));
}

const roleIds = new Set(PRODUCT_ROLES.map((role) => role.id));
const transactionStates = new Set(["directed", "funds_reserved", "consent_pending", "approved", "settled", "rejected", "cancelled"]);
const updateKinds = new Set(["directed_offer", "funds_reserved", "consent_requested", "consent_approved", "atomic_settlement", "consent_rejected", "offer_cancelled"]);
const jurisdictionStatuses = new Set(["Connected", "Prepared"]);
const orderedStepKinds = ["directed_offer", "funds_reserved", "consent_requested", "consent_approved", "atomic_settlement"] as const;

function isLedgerUpdate(value: unknown): value is LedgerUpdate {
  return isRecord(value)
    && isNonEmptyString(value.id)
    && updateKinds.has(String(value.kind))
    && isNonEmptyString(value.actor)
    && isTimestamp(value.recordedAt)
    && (value.stepIndex === null || (Number.isInteger(value.stepIndex) && Number(value.stepIndex) >= 0 && Number(value.stepIndex) < WORKFLOW_STEPS.length));
}

function isTransaction(value: unknown): value is ProductTransaction {
  if (!isRecord(value)) return false;
  const opportunity = typeof value.assetId === "string" ? OPPORTUNITIES.find((item) => item.id === value.assetId) : undefined;
  if (!opportunity) return false;
  if (!isNonEmptyString(value.id) || !/^SLM-[A-Z0-9-]{3,64}$/.test(value.id)) return false;
  if (!["#Party-A", "#Party-D", "#Party-E"].includes(String(value.seller)) || value.buyer !== "#Party-B") return false;
  if (!Number.isSafeInteger(value.units) || Number(value.units) <= 0) return false;
  if (!Number.isSafeInteger(value.pricePerUnitScaled) || Number(value.pricePerUnitScaled) <= 0) return false;
  if (!Number.isInteger(value.progress) || Number(value.progress) < 1 || Number(value.progress) > WORKFLOW_STEPS.length) return false;
  if (!transactionStates.has(String(value.state))) return false;
  if (value.jurisdiction !== opportunity.jurisdiction || value.managerParty !== opportunity.managerParty || value.regulatorParty !== opportunity.regulatorParty) return false;
  if (value.operatorParty !== SOLUM_OPERATOR_PARTY || value.cethRegistryParty !== DEMO_CETH_REGISTRY_PARTY || value.buyerCredentialRef !== buyerCredentialRefFor(opportunity.jurisdiction) || value.buyerCredentialValidUntil !== DEMO_CREDENTIAL_VALID_UNTIL) return false;
  if (!isTimestamp(value.createdAt) || !isTimestamp(value.updatedAt)) return false;
  for (const optionalTimestamp of [value.settledAt, value.verifiedAt, value.decidedAt, value.cancellationRequestedAt, value.cancelledAt]) {
    if (optionalTimestamp !== undefined && !isTimestamp(optionalTimestamp)) return false;
  }
  if (!Array.isArray(value.updates) || value.updates.length > 8 || !value.updates.every(isLedgerUpdate)) return false;
  if (new Set(value.updates.map((update) => update.id)).size !== value.updates.length) return false;
  if (typeof value.affectsPortfolio !== "boolean") return false;
  if (value.affectsPortfolio && (value.seller !== "#Party-A" || value.buyer !== "#Party-B")) return false;

  const progress = Number(value.progress);
  const terminal = value.state === "rejected" || value.state === "cancelled";
  if (!terminal && value.state !== transactionStateForProgress(progress)) return false;
  const stepUpdates = value.updates.filter((update) => update.stepIndex !== null);
  const terminalUpdates = value.updates.filter((update) => update.stepIndex === null);
  if (stepUpdates.length !== progress || terminalUpdates.length !== (terminal ? 1 : 0)) return false;
  for (let stepIndex = 0; stepIndex < progress; stepIndex += 1) {
    const matching = stepUpdates.filter((update) => update.stepIndex === stepIndex);
    if (matching.length !== 1 || matching[0].kind !== orderedStepKinds[stepIndex] || matching[0].actor !== WORKFLOW_STEPS[stepIndex].actor) return false;
  }
  const settlementUpdate = stepUpdates.find((update) => update.stepIndex === WORKFLOW_STEPS.length - 1);
  if (progress >= 5 && (!isTimestamp(value.settledAt) || value.settledAt !== settlementUpdate?.recordedAt)) return false;
  if (progress < 5 && value.settledAt !== undefined) return false;
  if ((value.verifiedAt === undefined) !== (value.verificationId === undefined)) return false;
  if (value.verifiedAt !== undefined && (progress < 5 || !isNonEmptyString(value.verificationId) || !String(value.verificationId).startsWith("qry_"))) return false;
  if (value.verifiedAt !== undefined && Date.parse(String(value.verifiedAt)) < Date.parse(String(value.settledAt))) return false;
  if (progress >= 4 && !isNonEmptyString(value.consentRef)) return false;
  if (progress < 4 && value.consentRef !== undefined) return false;
  if (value.state === "rejected" && (progress !== 3 || !isTimestamp(value.decidedAt) || value.decidedAt !== value.updatedAt || value.decidedAt !== terminalUpdates[0]?.recordedAt || !isNonEmptyString(value.rejectionReason) || terminalUpdates[0]?.kind !== "consent_rejected" || terminalUpdates[0]?.actor !== "GP")) return false;
  const expectedCancellationMode = [2, 4].includes(progress) ? "joint" : "seller";
  if (value.state === "cancelled" && ((progress < 1 || progress > 4) || !isTimestamp(value.cancelledAt) || value.cancelledAt !== value.updatedAt || value.cancelledAt !== terminalUpdates[0]?.recordedAt || value.cancellationMode !== expectedCancellationMode || terminalUpdates[0]?.kind !== "offer_cancelled" || terminalUpdates[0]?.actor !== (expectedCancellationMode === "joint" ? "Seller + Buyer" : "Seller"))) return false;
  if (value.state !== "rejected" && value.decidedAt !== undefined) return false;
  if (value.state !== "rejected" && value.rejectionReason !== undefined) return false;
  if (value.state !== "cancelled" && value.cancelledAt !== undefined) return false;
  if (value.state !== "cancelled" && value.cancellationMode !== undefined) return false;
  if (value.cancellationRequestedAt !== undefined && !([2, 4].includes(progress) && (value.state !== "cancelled" || value.cancellationMode === "joint"))) return false;
  if (value.state === "cancelled" && expectedCancellationMode === "joint" && !isTimestamp(value.cancellationRequestedAt)) return false;
  if (value.state === "cancelled" && expectedCancellationMode === "seller" && value.cancellationRequestedAt !== undefined) return false;

  const createdAt = Date.parse(String(value.createdAt));
  const updatedAt = Date.parse(String(value.updatedAt));
  if (createdAt > updatedAt) return false;
  if (value.cancellationRequestedAt !== undefined) {
    const requestedAt = Date.parse(String(value.cancellationRequestedAt));
    if (requestedAt < createdAt || requestedAt > updatedAt) return false;
  }
  const orderedUpdates = [...value.updates].sort((left, right) => (left.stepIndex ?? progress) - (right.stepIndex ?? progress));
  let previousUpdateTime = createdAt;
  for (const update of orderedUpdates) {
    const updateTime = Date.parse(update.recordedAt);
    if (updateTime < previousUpdateTime || updateTime > updatedAt) return false;
    previousUpdateTime = updateTime;
  }

  try {
    transactionAmountScaled(value as ProductTransaction);
  } catch {
    return false;
  }
  return true;
}

function isActivityEvent(value: unknown): value is ActivityEvent {
  return isRecord(value)
    && isNonEmptyString(value.id)
    && (value.transactionId === undefined || isNonEmptyString(value.transactionId))
    && isNonEmptyString(value.actor)
    && isNonEmptyString(value.title)
    && isNonEmptyString(value.detail)
    && isTimestamp(value.timestamp)
    && isNonEmptyString(value.updateId)
    && Array.isArray(value.visibleTo)
    && value.visibleTo.length > 0
    && value.visibleTo.length <= roleIds.size
    && new Set(value.visibleTo).size === value.visibleTo.length
    && value.visibleTo.every((role) => roleIds.has(role as ProductRole));
}

function isJurisdiction(value: unknown): value is JurisdictionRoute {
  return isRecord(value)
    && isNonEmptyString(value.id)
    && isNonEmptyString(value.code)
    && isNonEmptyString(value.country)
    && isNonEmptyString(value.authority)
    && isNonEmptyString(value.scope)
    && jurisdictionStatuses.has(String(value.status));
}

function stateInvariants(snapshot: ProductSnapshot) {
  if (new Set(snapshot.transactions.map((transaction) => transaction.id)).size !== snapshot.transactions.length) return false;
  if (new Set(snapshot.activity.map((event) => event.id)).size !== snapshot.activity.length) return false;
  if (new Set(snapshot.jurisdictions.map((route) => route.id)).size !== snapshot.jurisdictions.length) return false;
  const transactionIds = new Set(snapshot.transactions.map((transaction) => transaction.id));
  const updateIds = snapshot.transactions.flatMap((transaction) => transaction.updates.map((update) => update.id));
  if (new Set(updateIds).size !== updateIds.length) return false;
  if (snapshot.activity.some((event) => event.transactionId && !transactionIds.has(event.transactionId))) return false;

  for (const opportunity of OPPORTUNITIES) {
    const committed = snapshot.transactions
      .filter((transaction) => transaction.affectsPortfolio && transaction.assetId === opportunity.id && !["rejected", "cancelled"].includes(transaction.state))
      .reduce((total, transaction) => total + transaction.units, 0);
    const sellerHolding = SEED_HOLDINGS.find((holding) => holding.owner === "seller" && holding.assetId === opportunity.id)?.units ?? 0;
    if (committed > opportunity.availableUnits || committed > sellerHolding) return false;
  }

  const buyerCommitted = snapshot.transactions
    .filter((transaction) => transaction.affectsPortfolio && transaction.progress >= 2 && !["rejected", "cancelled"].includes(transaction.state))
    .reduce((total, transaction) => total + transactionAmountScaled(transaction), 0);
  return Number.isSafeInteger(buyerCommitted) && buyerCommitted <= BUYER_CETH_OPENING_BALANCE_SCALED;
}

function isSnapshot(value: unknown): value is ProductSnapshot {
  if (!isRecord(value)) return false;
  if (!roleIds.has(value.role as ProductRole)) return false;
  if (!GP_IDENTITIES.some((identity) => identity.party === value.gpParty)) return false;
  if (!REGULATOR_IDENTITIES.some((identity) => identity.party === value.regulatorParty)) return false;
  if (!Array.isArray(value.transactions) || value.transactions.length > 200 || !value.transactions.every(isTransaction)) return false;
  if (!Array.isArray(value.activity) || value.activity.length > 2_000 || !value.activity.every(isActivityEvent)) return false;
  if (!Array.isArray(value.jurisdictions) || value.jurisdictions.length > 50 || !value.jurisdictions.every(isJurisdiction)) return false;
  return stateInvariants(value as ProductSnapshot);
}

export function parseProductState(raw: string): ProductSnapshot | null {
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!isRecord(parsed) || parsed.version !== PRODUCT_STATE_VERSION || !isSnapshot(parsed.snapshot)) return null;
    return parsed.snapshot;
  } catch {
    return null;
  }
}

export function serializeProductState(snapshot: ProductSnapshot) {
  const value: PersistedProductState = { version: PRODUCT_STATE_VERSION, snapshot };
  return JSON.stringify(value);
}
