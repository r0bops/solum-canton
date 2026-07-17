export type ProductRole = "seller" | "buyer" | "gp" | "regulator";

export type OpportunityStatus = "Open" | "New" | "Closing soon";

export type Opportunity = {
  id: string;
  name: string;
  shortName: string;
  manager: string;
  managerParty: string;
  strategy: string;
  assetClass: string;
  vintage: number;
  geography: string;
  jurisdiction: string;
  regulatorParty: string;
  description: string;
  navPerUnit: number;
  pricePerUnit: number;
  minimumUnits: number;
  availableUnits: number;
  transferWindow: string;
  status: OpportunityStatus;
  accent: "forest" | "olive" | "bronze" | "slate" | "moss" | "earth";
  eligibility: readonly string[];
  highlights: readonly string[];
};

export type Holding = {
  id: string;
  owner: "seller" | "buyer";
  assetId: string;
  units: number;
  averageCost: number;
  lockedUnits: number;
  acquiredAt: string;
};

export type TransactionState =
  | "directed"
  | "funds_reserved"
  | "consent_pending"
  | "approved"
  | "settled"
  | "rejected"
  | "cancelled";

export type ProductTransaction = {
  id: string;
  assetId: string;
  seller: string;
  buyer: string;
  units: number;
  pricePerUnitScaled: number;
  progress: number;
  state: TransactionState;
  jurisdiction: string;
  managerParty: string;
  regulatorParty: string;
  operatorParty: string;
  cethRegistryParty: string;
  buyerCredentialRef: string;
  buyerCredentialValidUntil: string;
  createdAt: string;
  updatedAt: string;
  settledAt?: string;
  verifiedAt?: string;
  verificationId?: string;
  consentRef?: string;
  decidedAt?: string;
  rejectionReason?: string;
  cancellationRequestedAt?: string;
  cancelledAt?: string;
  cancellationMode?: "seller" | "joint";
  updates: LedgerUpdate[];
  affectsPortfolio: boolean;
};

export type LedgerUpdateKind =
  | "directed_offer"
  | "funds_reserved"
  | "consent_requested"
  | "consent_approved"
  | "atomic_settlement"
  | "consent_rejected"
  | "offer_cancelled";

export type LedgerUpdate = {
  id: string;
  kind: LedgerUpdateKind;
  actor: string;
  recordedAt: string;
  stepIndex: number | null;
};

export type ActivityEvent = {
  id: string;
  transactionId?: string;
  actor: string;
  title: string;
  detail: string;
  timestamp: string;
  updateId: string;
  visibleTo: readonly ProductRole[];
};

export type RoleScope = {
  gpParty: string;
  regulatorParty: string;
};

export type JurisdictionRoute = {
  id: string;
  code: string;
  country: string;
  authority: string;
  scope: string;
  status: "Connected" | "Prepared";
};

export type WorkflowStep = {
  id: string;
  title: string;
  shortTitle: string;
  actor: string;
  actorRole: ProductRole | null;
  actionLabel: string;
  description: string;
  result: string;
  template: string;
};

export const PRODUCT_ROLES = [
  {
    id: "seller",
    label: "Seller",
    account: "Northshore Endowment",
    party: "#Party-A",
    description: "Manage fund positions and initiate directed liquidity.",
  },
  {
    id: "buyer",
    label: "Buyer",
    account: "Alpine Institutional",
    party: "#Party-B",
    description: "Review invitations, reserve cETH, and receive fund units.",
  },
  {
    id: "gp",
    label: "GP",
    account: "Meridian Partners",
    party: "#Meridian-GP",
    description: "Review only transfers assigned to the selected fund manager.",
  },
  {
    id: "regulator",
    label: "Regulator",
    account: "US-CA Observer",
    party: "#US-CA-Observer",
    description: "Observe only contracts assigned to this jurisdiction.",
  },
] as const satisfies ReadonlyArray<{
  id: ProductRole;
  label: string;
  account: string;
  party: string;
  description: string;
}>;

export const SOLUM_OPERATOR_PARTY = "#Solum-Operator";
export const DEMO_CETH_REGISTRY_PARTY = "#Test-cETH-Registry";
export const DEMO_CREDENTIAL_VALID_UNTIL = "2027-12-31T23:59:59.000Z";

export function buyerCredentialRefFor(jurisdiction: string) {
  return `CRED-PARTY-B-${jurisdiction}`;
}

export const OPPORTUNITIES: readonly Opportunity[] = [
  {
    id: "growth-equity-fund-i",
    name: "Growth Equity Fund I",
    shortName: "GE I",
    manager: "Meridian Partners",
    managerParty: "#Meridian-GP",
    strategy: "Growth equity",
    assetClass: "Private Equity",
    vintage: 2019,
    geography: "North America",
    jurisdiction: "US-CA",
    regulatorParty: "#US-CA-Observer",
    description: "A diversified portfolio of profitable software and data infrastructure businesses approaching realization.",
    navPerUnit: 1.57,
    pricePerUnit: 1.45,
    minimumUnits: 2_500,
    availableUnits: 32_500,
    transferWindow: "Closes 28 Jul 2026",
    status: "Open",
    accent: "forest",
    eligibility: ["Qualified purchaser", "US institutional", "GP pre-clearance"],
    highlights: ["71% of committed capital realized", "4.1 year weighted hold", "Quarterly NAV verification"],
  },
  {
    id: "northstar-infrastructure-ii",
    name: "Northstar Infrastructure II",
    shortName: "NI II",
    manager: "Northstar Capital",
    managerParty: "#Northstar-GP",
    strategy: "Infrastructure",
    assetClass: "Infrastructure",
    vintage: 2020,
    geography: "Europe",
    jurisdiction: "EU-LU",
    regulatorParty: "#EU-LU-Observer",
    description: "Core-plus digital and energy infrastructure assets with contracted cash flows across Western Europe.",
    navPerUnit: 2.34,
    pricePerUnit: 2.18,
    minimumUnits: 1_500,
    availableUnits: 8_400,
    transferWindow: "Closes 24 Jul 2026",
    status: "Closing soon",
    accent: "slate",
    eligibility: ["Professional investor", "EEA eligible", "AML verified"],
    highlights: ["82% contracted revenue", "Article 8 classification", "Semiannual liquidity windows"],
  },
  {
    id: "climate-ventures-2022",
    name: "Climate Ventures 2022",
    shortName: "CV 22",
    manager: "Juniper Climate",
    managerParty: "#Juniper-Climate-GP",
    strategy: "Venture capital",
    assetClass: "Venture Capital",
    vintage: 2022,
    geography: "Global",
    jurisdiction: "UK-FCA",
    regulatorParty: "#UK-FCA-Observer",
    description: "Early-growth exposure to grid software, industrial decarbonization, and climate-risk infrastructure.",
    navPerUnit: 0.99,
    pricePerUnit: 0.86,
    minimumUnits: 5_000,
    availableUnits: 22_000,
    transferWindow: "Indications by 04 Aug 2026",
    status: "New",
    accent: "olive",
    eligibility: ["Professional investor", "Sustainability mandate", "GP pre-clearance"],
    highlights: ["15 active portfolio companies", "36 month deployment runway", "SFDR reporting package"],
  },
  {
    id: "european-credit-opportunities-iv",
    name: "European Credit Opportunities IV",
    shortName: "ECO IV",
    manager: "Blackridge Credit",
    managerParty: "#Blackridge-Credit-GP",
    strategy: "Private credit",
    assetClass: "Private Credit",
    vintage: 2021,
    geography: "Europe",
    jurisdiction: "EU-LU",
    regulatorParty: "#EU-LU-Observer",
    description: "Senior-secured lending to sponsor-backed lower-middle-market companies with floating-rate exposure.",
    navPerUnit: 1.08,
    pricePerUnit: 1.02,
    minimumUnits: 5_000,
    availableUnits: 35_000,
    transferWindow: "Rolling indications",
    status: "Open",
    accent: "bronze",
    eligibility: ["Professional investor", "Credit mandate", "KYC current"],
    highlights: ["10.8% current yield", "1.8x average collateral cover", "First-lien portfolio"],
  },
  {
    id: "asia-buyout-fund-iv",
    name: "Asia Buyout Fund IV",
    shortName: "AB IV",
    manager: "Harborstone Partners",
    managerParty: "#Harborstone-GP",
    strategy: "Buyout",
    assetClass: "Private Equity",
    vintage: 2018,
    geography: "Asia Pacific",
    jurisdiction: "SG-MAS",
    regulatorParty: "#SG-MAS-Observer",
    description: "Control investments in business services and healthcare platforms across developed Asian markets.",
    navPerUnit: 1.84,
    pricePerUnit: 1.69,
    minimumUnits: 3_000,
    availableUnits: 14_600,
    transferWindow: "Closes 12 Aug 2026",
    status: "Open",
    accent: "earth",
    eligibility: ["Accredited investor", "APAC mandate", "GP pre-clearance"],
    highlights: ["2.0x gross TVPI", "6 remaining platform assets", "Two exits in diligence"],
  },
  {
    id: "secondaries-continuation-i",
    name: "Secondaries Continuation I",
    shortName: "SC I",
    manager: "Alder Grove",
    managerParty: "#Alder-Grove-GP",
    strategy: "Secondaries",
    assetClass: "Private Equity",
    vintage: 2023,
    geography: "North America",
    jurisdiction: "US-NY",
    regulatorParty: "#US-NY-Observer",
    description: "A concentrated continuation vehicle holding three mature industrial technology businesses.",
    navPerUnit: 1.22,
    pricePerUnit: 1.16,
    minimumUnits: 2_000,
    availableUnits: 9_800,
    transferWindow: "Indications by 30 Jul 2026",
    status: "New",
    accent: "moss",
    eligibility: ["Qualified purchaser", "US institutional", "NDA accepted"],
    highlights: ["Three known assets", "2027 target realization", "Independent fairness opinion"],
  },
] as const;

export const SEED_HOLDINGS: readonly Holding[] = [
  { id: "hold-s-gef", owner: "seller", assetId: "growth-equity-fund-i", units: 48_000, averageCost: 1.12, lockedUnits: 0, acquiredAt: "2019-06-14" },
  { id: "hold-s-nsi", owner: "seller", assetId: "northstar-infrastructure-ii", units: 11_800, averageCost: 1.91, lockedUnits: 0, acquiredAt: "2020-11-03" },
  { id: "hold-s-cv", owner: "seller", assetId: "climate-ventures-2022", units: 32_000, averageCost: 0.74, lockedUnits: 0, acquiredAt: "2022-04-21" },
  { id: "hold-b-eco", owner: "buyer", assetId: "european-credit-opportunities-iv", units: 24_000, averageCost: 0.96, lockedUnits: 0, acquiredAt: "2024-09-18" },
  { id: "hold-b-sc", owner: "buyer", assetId: "secondaries-continuation-i", units: 8_500, averageCost: 1.08, lockedUnits: 0, acquiredAt: "2025-02-12" },
  { id: "hold-b-cv", owner: "buyer", assetId: "climate-ventures-2022", units: 8_000, averageCost: 0.84, lockedUnits: 0, acquiredAt: "2026-07-16" },
] as const;

export const WORKFLOW_STEPS: readonly WorkflowStep[] = [
  {
    id: "directed-offer",
    title: "Directed offer created",
    shortTitle: "Private offer",
    actor: "Seller",
    actorRole: "seller",
    actionLabel: "Create private offer",
    description: "The seller sends terms to one pre-cleared buyer. There is no listing, orderbook, or broadcast.",
    result: "Directed terms delivered to the chosen buyer, with the GP and Solum operator retained as workflow stakeholders.",
    template: "DirectedOffer",
  },
  {
    id: "funds-reserved",
    title: "Buyer funds reserved",
    shortTitle: "Reserve cETH",
    actor: "Buyer",
    actorRole: "buyer",
    actionLabel: "Reserve cETH",
    description: "The buyer reserves the exact cETH consideration against this offer without surrendering custody.",
    result: "cETH reserved against the directed offer.",
    template: "CethReservation",
  },
  {
    id: "consent-requested",
    title: "GP consent requested",
    shortTitle: "Accept offer",
    actor: "Buyer",
    actorRole: "buyer",
    actionLabel: "Accept & request consent",
    description: "The named buyer accepts the private terms and binds its cETH reservation, creating the fund manager's transfer request.",
    result: "Transfer request entered the GP review queue.",
    template: "TransferRequest",
  },
  {
    id: "consent-recorded",
    title: "GP approval recorded",
    shortTitle: "Record consent",
    actor: "GP",
    actorRole: "gp",
    actionLabel: "Approve transfer",
    description: "The GP verifies eligibility and records consent with a durable, participant-scoped audit trail.",
    result: "GP consent recorded; the approved transfer is eligible to settle.",
    template: "ApprovedTransfer",
  },
  {
    id: "atomic-settlement",
    title: "Atomic DvP committed",
    shortTitle: "Settle atomically",
    actor: "Solum operator",
    actorRole: null,
    actionLabel: "Request operator settlement",
    description: "The Solum operator submits one transaction in which fund units and cETH move together or neither leg commits.",
    result: "Payment and ownership moved together in one atomic transaction.",
    template: "SettlementRecord",
  },
] as const;

const STEP_UPDATE_KINDS: readonly LedgerUpdateKind[] = [
  "directed_offer",
  "funds_reserved",
  "consent_requested",
  "consent_approved",
  "atomic_settlement",
];

function seedUpdates(prefix: string, timestamps: readonly string[], terminalKind?: "consent_rejected" | "offer_cancelled") {
  return timestamps.map((recordedAt, index): LedgerUpdate => {
    const terminal = terminalKind && index === timestamps.length - 1;
    const stepIndex = terminal ? null : index;
    return {
      id: `upd_${prefix}_${String(index + 1).padStart(2, "0")}`,
      kind: terminal ? terminalKind : STEP_UPDATE_KINDS[index],
      actor: terminalKind === "consent_rejected" && terminal ? "GP" : terminalKind === "offer_cancelled" && terminal ? "Seller" : WORKFLOW_STEPS[index]?.actor ?? "Network",
      recordedAt,
      stepIndex,
    };
  });
}

export const SEED_TRANSACTIONS: readonly ProductTransaction[] = [
  {
    id: "SLM-24018",
    assetId: "growth-equity-fund-i",
    seller: "#Party-A",
    buyer: "#Party-B",
    units: 12_500,
    pricePerUnitScaled: 14_500,
    progress: 3,
    state: "consent_pending",
    jurisdiction: "US-CA",
    managerParty: "#Meridian-GP",
    regulatorParty: "#US-CA-Observer",
    operatorParty: SOLUM_OPERATOR_PARTY,
    cethRegistryParty: DEMO_CETH_REGISTRY_PARTY,
    buyerCredentialRef: buyerCredentialRefFor("US-CA"),
    buyerCredentialValidUntil: DEMO_CREDENTIAL_VALID_UNTIL,
    createdAt: "2026-07-17T06:42:00.000Z",
    updatedAt: "2026-07-17T07:08:00.000Z",
    updates: seedUpdates("24018", ["2026-07-17T06:42:00.000Z", "2026-07-17T06:57:00.000Z", "2026-07-17T07:08:00.000Z"]),
    affectsPortfolio: true,
  },
  {
    id: "SLM-23891",
    assetId: "climate-ventures-2022",
    seller: "#Party-D",
    buyer: "#Party-B",
    units: 8_000,
    pricePerUnitScaled: 8_400,
    progress: 5,
    state: "settled",
    jurisdiction: "UK-FCA",
    managerParty: "#Juniper-Climate-GP",
    regulatorParty: "#UK-FCA-Observer",
    operatorParty: SOLUM_OPERATOR_PARTY,
    cethRegistryParty: DEMO_CETH_REGISTRY_PARTY,
    buyerCredentialRef: buyerCredentialRefFor("UK-FCA"),
    buyerCredentialValidUntil: DEMO_CREDENTIAL_VALID_UNTIL,
    createdAt: "2026-07-15T12:18:00.000Z",
    updatedAt: "2026-07-16T15:22:00.000Z",
    settledAt: "2026-07-16T15:22:00.000Z",
    verifiedAt: "2026-07-16T15:24:00.000Z",
    verificationId: "qry_23891_privacy_01",
    consentRef: "GP-CONSENT-23891",
    updates: seedUpdates("23891", ["2026-07-15T12:18:00.000Z", "2026-07-15T12:33:00.000Z", "2026-07-15T13:01:00.000Z", "2026-07-16T14:50:00.000Z", "2026-07-16T15:22:00.000Z"]),
    affectsPortfolio: false,
  },
  {
    id: "SLM-23742",
    assetId: "european-credit-opportunities-iv",
    seller: "#Party-E",
    buyer: "#Party-B",
    units: 5_000,
    pricePerUnitScaled: 10_100,
    progress: 3,
    state: "rejected",
    jurisdiction: "EU-LU",
    managerParty: "#Blackridge-Credit-GP",
    regulatorParty: "#EU-LU-Observer",
    operatorParty: SOLUM_OPERATOR_PARTY,
    cethRegistryParty: DEMO_CETH_REGISTRY_PARTY,
    buyerCredentialRef: buyerCredentialRefFor("EU-LU"),
    buyerCredentialValidUntil: DEMO_CREDENTIAL_VALID_UNTIL,
    createdAt: "2026-07-16T10:05:00.000Z",
    updatedAt: "2026-07-16T10:31:00.000Z",
    decidedAt: "2026-07-16T10:31:00.000Z",
    rejectionReason: "Transfer restriction in the limited partnership agreement",
    updates: seedUpdates("23742", ["2026-07-16T10:05:00.000Z", "2026-07-16T10:12:00.000Z", "2026-07-16T10:19:00.000Z", "2026-07-16T10:31:00.000Z"], "consent_rejected"),
    affectsPortfolio: false,
  },
] as const;

export const SEED_ACTIVITY: readonly ActivityEvent[] = [
  {
    id: "evt-seed-1",
    transactionId: "SLM-24018",
    actor: "Buyer",
    title: "GP consent requested",
    detail: "Growth Equity Fund I · 12,500 units · pre-cleared buyer fixture attached",
    timestamp: "2026-07-17T07:08:00.000Z",
    updateId: "upd_24018_03",
    visibleTo: ["seller", "buyer", "gp"],
  },
  {
    id: "evt-seed-2",
    transactionId: "SLM-24018",
    actor: "Buyer",
    title: "Buyer funds reserved",
    detail: "18,125.00 cETH reserved without transferring custody",
    timestamp: "2026-07-17T06:57:00.000Z",
    updateId: "upd_24018_02",
    visibleTo: ["seller", "buyer"],
  },
  {
    id: "evt-seed-3",
    transactionId: "SLM-23891",
    actor: "Canton",
    title: "Atomic DvP committed",
    detail: "Climate Ventures 2022 · payment and 8,000 units moved together",
    timestamp: "2026-07-16T15:22:00.000Z",
    updateId: "upd_23891_05",
    visibleTo: ["buyer", "gp", "regulator"],
  },
  {
    id: "evt-seed-4",
    actor: "Network",
    title: "Investor credential renewed",
    detail: "Alpine Institutional · qualified purchaser status active through 2027",
    timestamp: "2026-07-16T11:04:00.000Z",
    updateId: "upd_cred_61af20",
    visibleTo: ["buyer"],
  },
  {
    id: "evt-seed-5",
    transactionId: "SLM-23742",
    actor: "GP",
    title: "Transfer rejected by GP",
    detail: "European Credit Opportunities IV · no ownership or cETH movement occurred",
    timestamp: "2026-07-16T10:31:00.000Z",
    updateId: "upd_23742_04",
    visibleTo: ["buyer", "gp"],
  },
] as const;

export const SEED_JURISDICTIONS: readonly JurisdictionRoute[] = [
  { id: "us-ca", code: "US", country: "United States · California", authority: "DFPI", scope: "Offers, consents, and settlements touching US-CA", status: "Connected" },
  { id: "eu-lu", code: "LU", country: "Luxembourg", authority: "CSSF", scope: "EU professional-investor transfers", status: "Connected" },
  { id: "uk-fca", code: "GB", country: "United Kingdom", authority: "FCA", scope: "UK investor and fund-side settlement records", status: "Connected" },
  { id: "sg-mas", code: "SG", country: "Singapore", authority: "MAS", scope: "Observer route prepared for APAC transfers", status: "Prepared" },
] as const;

export const POLICY_RULES = [
  { id: "credential", name: "Buyer credential required", description: "Acceptance validates a trusted, unexpired credential binding the buyer to its regulator and jurisdiction.", contract: "InvestorCredential → validUntil" },
  { id: "consent", name: "GP consent enforced", description: "A fund interest cannot transfer before the manager records approval.", contract: "TransferRequest → ApprovedTransfer" },
  { id: "observer", name: "Scoped observer assignment", description: "Each closed-demo fund pins one jurisdiction observer and rejects a mismatched transaction scope.", contract: "RegulatorSettlementReceipt → observer" },
  { id: "dvp", name: "Atomic DvP only", description: "The closed simulation commits its cETH stand-in and fund-unit delivery together.", contract: "ApprovedTransfer.SettleAtomically" },
] as const;

export const BUYER_CETH_OPENING_BALANCE_SCALED = 75_000 * 10_000;
export const PRICE_SCALE = 10_000;

export const GP_IDENTITIES = Array.from(
  new Map(OPPORTUNITIES.map((opportunity) => [opportunity.managerParty, {
    party: opportunity.managerParty,
    account: opportunity.manager,
  }])).values(),
);

const REGULATOR_NAMES: Record<string, string> = {
  "US-CA": "US-CA Observer",
  "EU-LU": "EU-LU Observer",
  "UK-FCA": "UK-FCA Observer",
  "SG-MAS": "SG-MAS Observer",
  "US-NY": "US-NY Observer",
};

export const REGULATOR_IDENTITIES = Array.from(
  new Map(OPPORTUNITIES.map((opportunity) => [opportunity.regulatorParty, {
    party: opportunity.regulatorParty,
    account: REGULATOR_NAMES[opportunity.jurisdiction] ?? `${opportunity.jurisdiction} Observer`,
    jurisdiction: opportunity.jurisdiction,
  }])).values(),
);

export function getOpportunity(id: string) {
  return OPPORTUNITIES.find((opportunity) => opportunity.id === id);
}

export function getRole(id: ProductRole) {
  return PRODUCT_ROLES.find((role) => role.id === id) ?? PRODUCT_ROLES[0];
}

export function getScopedRole(id: ProductRole, scope: RoleScope) {
  const base = getRole(id);
  if (id === "gp") {
    const identity = GP_IDENTITIES.find((item) => item.party === scope.gpParty) ?? GP_IDENTITIES[0];
    return { ...base, account: identity.account, party: identity.party };
  }
  if (id === "regulator") {
    const identity = REGULATOR_IDENTITIES.find((item) => item.party === scope.regulatorParty) ?? REGULATOR_IDENTITIES[0];
    return { ...base, account: identity.account, party: identity.party };
  }
  return base;
}

export function transactionStateForProgress(progress: number): TransactionState {
  if (progress >= 5) return "settled";
  if (progress === 4) return "approved";
  if (progress === 3) return "consent_pending";
  if (progress === 2) return "funds_reserved";
  return "directed";
}

export function transactionStateLabel(state: TransactionState) {
  const labels: Record<TransactionState, string> = {
    directed: "Directed",
    funds_reserved: "Funds reserved",
    consent_pending: "Consent pending",
    approved: "Ready to settle",
    settled: "Settled",
    rejected: "Rejected",
    cancelled: "Cancelled",
  };
  return labels[state];
}

export function transactionVisibleToRole(transaction: ProductTransaction, role: ProductRole, scope: RoleScope) {
  if (role === "seller") return transaction.seller === "#Party-A";
  if (role === "buyer") return transaction.buyer === "#Party-B";
  if (role === "gp") return transaction.managerParty === scope.gpParty && transaction.progress >= 1;
  return transaction.regulatorParty === scope.regulatorParty && transaction.progress >= 5;
}

export function transactionHasPendingWorkflow(transaction: ProductTransaction) {
  return transaction.progress < WORKFLOW_STEPS.length && !["rejected", "cancelled"].includes(transaction.state);
}

export function transactionNeedsPrivacyVerification(transaction: ProductTransaction) {
  return transaction.state === "settled" && transaction.progress >= WORKFLOW_STEPS.length && !transaction.verifiedAt;
}

export function transactionAmountScaled(transaction: Pick<ProductTransaction, "units" | "pricePerUnitScaled">) {
  const amount = transaction.units * transaction.pricePerUnitScaled;
  if (!Number.isSafeInteger(amount) || amount < 0) throw new Error("Transaction consideration exceeds the simulation's exact arithmetic range.");
  return amount;
}

export function normalizePriceScaled(value: number) {
  if (!Number.isFinite(value) || value <= 0) return null;
  const normalized = value.toString();
  if (!/^\d+(?:\.\d{1,4})?$/.test(normalized)) return null;
  const [whole, fraction = ""] = normalized.split(".");
  const scaled = Number(whole) * PRICE_SCALE + Number(fraction.padEnd(4, "0"));
  return Number.isSafeInteger(scaled) && scaled > 0 ? scaled : null;
}

export function formatUnits(value: number) {
  return new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 }).format(value);
}

export function formatCeth(value: number) {
  return `${new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(value)} cETH`;
}

export function formatCethScaled(value: number) {
  return formatCeth(value / PRICE_SCALE);
}

export function formatPriceScaled(value: number) {
  return `${(value / PRICE_SCALE).toFixed(4)} cETH`;
}

export function formatDate(value: string) {
  const normalized = /^\d{4}-\d{2}-\d{2}$/.test(value) ? `${value}T00:00:00.000Z` : value;
  return new Intl.DateTimeFormat("en-US", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(normalized));
}

export function formatDateTime(value: string) {
  return `${new Intl.DateTimeFormat("en-US", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "UTC" }).format(new Date(value))} UTC`;
}
