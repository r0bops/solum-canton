"use client";

import { createContext, useContext, useEffect, useMemo, useRef, useState } from "react";
import { ledgerAdapter } from "@/lib/ledger-adapter";
import { verifyTransactionPrivacy } from "@/lib/participant-query";
import {
  BUYER_CETH_OPENING_BALANCE_SCALED,
  buyerCredentialRefFor,
  DEMO_CETH_REGISTRY_PARTY,
  DEMO_CREDENTIAL_VALID_UNTIL,
  formatCethScaled,
  formatUnits,
  getOpportunity,
  getScopedRole,
  GP_IDENTITIES,
  normalizePriceScaled,
  OPPORTUNITIES,
  PRICE_SCALE,
  REGULATOR_IDENTITIES,
  SEED_ACTIVITY,
  SEED_HOLDINGS,
  SEED_JURISDICTIONS,
  SEED_TRANSACTIONS,
  SOLUM_OPERATOR_PARTY,
  transactionAmountScaled,
  transactionStateForProgress,
  transactionVisibleToRole,
  WORKFLOW_STEPS,
  type ActivityEvent,
  type Holding,
  type JurisdictionRoute,
  type LedgerUpdate,
  type LedgerUpdateKind,
  type ProductRole,
  type ProductTransaction,
  type RoleScope,
} from "@/lib/product";
import {
  parseProductState,
  PRODUCT_STORAGE_KEY,
  serializeProductState,
  type ProductSnapshot,
} from "@/lib/product-state";

const DEFAULT_GP_PARTY = "#Meridian-GP";
const DEFAULT_REGULATOR_PARTY = "#US-CA-Observer";
const PRODUCT_OPERATION_LOCK = `${PRODUCT_STORAGE_KEY}:ledger-command`;

type CreateOfferInput = {
  assetId: string;
  units: number;
  pricePerUnit: number;
};

type ProductContextValue = ProductSnapshot & {
  hydrated: boolean;
  busyTransactionId: string | null;
  notice: string;
  scope: RoleScope;
  participant: ReturnType<typeof getScopedRole>;
  buyerAvailableCethScaled: number;
  visibleTransactions: ProductTransaction[];
  setRole: (role: ProductRole) => void;
  setScopeParty: (role: "gp" | "regulator", party: string) => void;
  assumeTransactionRole: (transactionId: string, role: ProductRole) => void;
  createPrivateOffer: (input: CreateOfferInput) => Promise<string>;
  advanceTransaction: (transactionId: string) => Promise<boolean>;
  runRemainingTransaction: (transactionId: string) => Promise<void>;
  verifyTransaction: (transactionId: string) => Promise<boolean>;
  rejectTransaction: (transactionId: string, reason: string) => Promise<boolean>;
  requestJointCancellation: (transactionId: string) => Promise<boolean>;
  cancelTransaction: (transactionId: string) => Promise<boolean>;
  resetProduct: () => void;
  addJurisdiction: () => void;
  holdingsFor: (owner: "seller" | "buyer") => Holding[];
  invitationCapacityFor: (assetId: string) => number;
  transferableUnitsFor: (assetId: string) => number;
  availableUnitsFor: (assetId: string) => number;
  visibleActivity: ActivityEvent[];
  isTransactionVisible: (transaction: ProductTransaction) => boolean;
  getTransaction: (transactionId: string) => ProductTransaction | undefined;
};

const ProductContext = createContext<ProductContextValue | null>(null);

function cloneTransaction(transaction: ProductTransaction): ProductTransaction {
  return { ...transaction, updates: transaction.updates.map((update) => ({ ...update })) };
}

function initialSnapshot(): ProductSnapshot {
  return {
    role: "seller",
    gpParty: DEFAULT_GP_PARTY,
    regulatorParty: DEFAULT_REGULATOR_PARTY,
    transactions: SEED_TRANSACTIONS.map(cloneTransaction),
    activity: SEED_ACTIVITY.map((event) => ({ ...event, visibleTo: [...event.visibleTo] })),
    jurisdictions: SEED_JURISDICTIONS.map((route) => ({ ...route })),
  };
}

function scopeFor(snapshot: ProductSnapshot): RoleScope {
  return { gpParty: snapshot.gpParty, regulatorParty: snapshot.regulatorParty };
}

function visibleRolesForStep(stepIndex: number): readonly ProductRole[] {
  if (stepIndex <= 3) return ["seller", "buyer", "gp"];
  return ["seller", "buyer", "gp", "regulator"];
}

const STEP_UPDATE_KINDS: readonly LedgerUpdateKind[] = [
  "directed_offer",
  "funds_reserved",
  "consent_requested",
  "consent_approved",
  "atomic_settlement",
];

function ledgerUpdate(stepIndex: number, updateId: string, recordedAt: string): LedgerUpdate {
  return {
    id: updateId,
    kind: STEP_UPDATE_KINDS[stepIndex] ?? "directed_offer",
    actor: WORKFLOW_STEPS[stepIndex]?.actor ?? "Network",
    recordedAt,
    stepIndex,
  };
}

function activityFromStep(transaction: ProductTransaction, stepIndex: number, updateId: string, timestamp: string): ActivityEvent {
  const step = WORKFLOW_STEPS[stepIndex];
  const opportunity = getOpportunity(transaction.assetId);
  const detail = stepIndex === 4
    ? `${opportunity?.name ?? "Fund interest"} · ${formatUnits(transaction.units)} units and ${formatCethScaled(transactionAmountScaled(transaction))} moved together`
    : `${opportunity?.name ?? "Fund interest"} · ${formatUnits(transaction.units)} units · ${step.result}`;

  return {
    id: `evt-${updateId}`,
    transactionId: transaction.id,
    actor: step.actor,
    title: step.title,
    detail,
    timestamp,
    updateId,
    visibleTo: visibleRolesForStep(stepIndex),
  };
}

function committedUnits(transactions: readonly ProductTransaction[], assetId: string, excludedId?: string) {
  return transactions
    .filter((transaction) => transaction.id !== excludedId
      && transaction.assetId === assetId
      && transaction.affectsPortfolio
      && !["rejected", "cancelled"].includes(transaction.state))
    .reduce((sum, transaction) => sum + transaction.units, 0);
}

function invitationCapacity(transactions: readonly ProductTransaction[], assetId: string) {
  const opportunity = OPPORTUNITIES.find((item) => item.id === assetId);
  if (!opportunity) return 0;
  return Math.max(0, opportunity.availableUnits - committedUnits(transactions, assetId));
}

function transferableUnits(transactions: readonly ProductTransaction[], assetId: string) {
  const holding = SEED_HOLDINGS.find((item) => item.owner === "seller" && item.assetId === assetId);
  if (!holding) return 0;
  return Math.max(0, holding.units - committedUnits(transactions, assetId));
}

function sellerCommittedUnits(transactions: readonly ProductTransaction[], transaction: ProductTransaction) {
  const holding = SEED_HOLDINGS.find((item) => item.owner === "seller" && item.assetId === transaction.assetId);
  if (!holding) return 0;
  return Math.max(0, holding.units - committedUnits(transactions, transaction.assetId, transaction.id));
}

function buyerAvailableBalance(transactions: readonly ProductTransaction[]) {
  const committed = transactions
    .filter((transaction) => transaction.affectsPortfolio
      && transaction.progress >= 2
      && !["rejected", "cancelled"].includes(transaction.state))
    .reduce((sum, transaction) => sum + transactionAmountScaled(transaction), 0);
  return Math.max(0, BUYER_CETH_OPENING_BALANCE_SCALED - committed);
}

function createTransactionId(existing: readonly ProductTransaction[]) {
  const ids = new Set(existing.map((transaction) => transaction.id));
  for (let attempt = 0; attempt < 10; attempt += 1) {
    const random = typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID().replaceAll("-", "").slice(0, 6)
      : Math.random().toString(36).slice(2, 8);
    const id = `SLM-${Date.now().toString(36).toUpperCase()}-${random.toUpperCase()}`;
    if (!ids.has(id)) return id;
  }
  throw new Error("A unique transaction ID could not be allocated. Try again.");
}

function createVerificationId(transactionId: string) {
  const random = typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID().replaceAll("-", "").slice(0, 10)
    : Math.random().toString(36).slice(2, 12);
  return `qry_${transactionId.toLowerCase().replaceAll("-", "_")}_${random.toLowerCase()}`;
}

function timestampAfter(value: string) {
  const previousTimestamp = Date.parse(value);
  return new Date(Math.max(Date.now(), Number.isFinite(previousTimestamp) ? previousTimestamp + 1 : 0)).toISOString();
}

export function ProductProvider({ children }: { children: React.ReactNode }) {
  const [snapshot, setSnapshot] = useState<ProductSnapshot>(initialSnapshot);
  const [hydrated, setHydrated] = useState(false);
  const [busyTransactionId, setBusyTransactionId] = useState<string | null>(null);
  const [notice, setNotice] = useState("Closed simulation ready. Actions persist across every product view.");
  const snapshotRef = useRef(snapshot);
  const operationRef = useRef<string | null>(null);
  const operationReleaseRef = useRef<(() => void) | null>(null);
  const operationBaselineRef = useRef<string | null>(null);
  const operationInvalidatedRef = useRef(false);
  const hydratedRef = useRef(false);
  const persistedRawRef = useRef<string | null>(null);
  const generationRef = useRef(0);

  function persistSnapshot(next: ProductSnapshot) {
    if (!hydratedRef.current || (operationRef.current && operationInvalidatedRef.current)) return;
    const raw = serializeProductState(next);
    try {
      window.localStorage.setItem(PRODUCT_STORAGE_KEY, raw);
      persistedRawRef.current = raw;
      if (operationRef.current) operationBaselineRef.current = raw;
    } catch {
      // The in-memory workspace remains usable when browser storage is blocked.
    }
  }

  function updateSnapshot(updater: (current: ProductSnapshot) => ProductSnapshot) {
    let current = snapshotRef.current;
    if (hydratedRef.current && !operationRef.current) {
      try {
        const raw = window.localStorage.getItem(PRODUCT_STORAGE_KEY);
        if (raw !== persistedRawRef.current) {
          const restored = raw ? parseProductState(raw) : initialSnapshot();
          if (restored) current = restored;
        }
      } catch {
        // Use the in-memory snapshot when storage is unavailable.
      }
    }
    const next = updater(current);
    snapshotRef.current = next;
    setSnapshot(next);
    persistSnapshot(next);
  }

  async function acquireOperationLock() {
    if (!("locks" in navigator) || !navigator.locks) return () => {};

    return new Promise<(() => void) | null>((resolve) => {
      let resolved = false;
      void navigator.locks.request(PRODUCT_OPERATION_LOCK, { mode: "exclusive", ifAvailable: true }, async (lock) => {
        if (!lock) {
          resolved = true;
          resolve(null);
          return;
        }
        let release!: () => void;
        const held = new Promise<void>((done) => { release = done; });
        resolved = true;
        resolve(release);
        await held;
      }).catch(() => {
        if (!resolved) resolve(null);
      });
    });
  }

  function applyStoredRaw(raw: string | null, message?: string) {
    if (!raw) {
      const reset = initialSnapshot();
      snapshotRef.current = reset;
      setSnapshot(reset);
      persistedRawRef.current = null;
      if (message) setNotice(message);
      return true;
    }
    const restored = parseProductState(raw);
    if (!restored) return false;
    snapshotRef.current = restored;
    setSnapshot(restored);
    persistedRawRef.current = raw;
    if (message) setNotice(message);
    return true;
  }

  async function beginOperation(key: string) {
    if (operationRef.current) {
      setNotice("Another ledger command is already being committed. Wait for its receipt before continuing.");
      return false;
    }

    const release = await acquireOperationLock();
    if (!release) {
      setNotice("Another browser tab is committing a ledger command. Wait for it to synchronize before continuing.");
      return false;
    }
    if (operationRef.current) {
      release();
      setNotice("Another ledger command is already being committed. Wait for its receipt before continuing.");
      return false;
    }

    operationRef.current = key;
    operationReleaseRef.current = release;
    operationInvalidatedRef.current = false;
    setBusyTransactionId(key);

    try {
      const raw = window.localStorage.getItem(PRODUCT_STORAGE_KEY);
      if (raw !== persistedRawRef.current && !applyStoredRaw(raw)) {
        operationInvalidatedRef.current = true;
        setNotice("Stored workspace data changed but failed validation. Reset the workspace before submitting another command.");
        operationRef.current = null;
        operationBaselineRef.current = null;
        operationInvalidatedRef.current = false;
        operationReleaseRef.current = null;
        setBusyTransactionId(null);
        release();
        return false;
      }
      operationBaselineRef.current = raw;
    } catch {
      operationBaselineRef.current = null;
    }
    return true;
  }

  function assertOperationCurrent(generation: number, message: string) {
    if (generation !== generationRef.current || operationInvalidatedRef.current) throw new Error(message);
    let raw: string | null;
    try {
      raw = window.localStorage.getItem(PRODUCT_STORAGE_KEY);
    } catch {
      // Storage-denied environments still retain the in-memory generation guard.
      return;
    }
    if (raw !== operationBaselineRef.current) {
      operationInvalidatedRef.current = true;
      generationRef.current += 1;
      throw new Error(message);
    }
  }

  function finishOperation(key: string) {
    if (operationRef.current === key) {
      if (operationInvalidatedRef.current) {
        try {
          const raw = window.localStorage.getItem(PRODUCT_STORAGE_KEY);
          if (!applyStoredRaw(raw, "Workspace changes from another tab were synchronized; the stale command was not committed.")) {
            const reset = initialSnapshot();
            snapshotRef.current = reset;
            setSnapshot(reset);
            operationInvalidatedRef.current = false;
            persistSnapshot(reset);
            setNotice("Invalid external workspace data was rejected and the safe seeded state was restored.");
          }
        } catch {
          // Storage-denied environments have no cross-tab state to adopt.
        }
      } else {
        persistSnapshot(snapshotRef.current);
      }
      operationRef.current = null;
      operationBaselineRef.current = null;
      operationInvalidatedRef.current = false;
      setBusyTransactionId(null);
      const release = operationReleaseRef.current;
      operationReleaseRef.current = null;
      release?.();
    }
  }

  useEffect(() => {
    const frame = window.requestAnimationFrame(() => {
      try {
        const saved = window.localStorage.getItem(PRODUCT_STORAGE_KEY);
        if (saved) {
          const restored = parseProductState(saved);
          if (restored) {
            snapshotRef.current = restored;
            setSnapshot(restored);
            persistedRawRef.current = saved;
            setNotice("Your product workspace was restored and validated from this browser.");
          } else {
            window.localStorage.removeItem(PRODUCT_STORAGE_KEY);
            persistedRawRef.current = null;
            setNotice("Stored workspace data was invalid, so the safe seeded state was restored.");
          }
        }
      } catch {
        setNotice("Browser storage is unavailable. The simulation will continue in this tab only.");
      } finally {
        hydratedRef.current = true;
        setHydrated(true);
        persistSnapshot(snapshotRef.current);
      }
    });
    return () => window.cancelAnimationFrame(frame);
  }, []);

  useEffect(() => {
    function synchronize(event: StorageEvent) {
      if (event.key !== PRODUCT_STORAGE_KEY) return;
      let currentRaw: string | null;
      try {
        currentRaw = window.localStorage.getItem(PRODUCT_STORAGE_KEY);
      } catch {
        return;
      }
      if (event.newValue !== currentRaw) return;
      if (operationRef.current) {
        operationInvalidatedRef.current = true;
        generationRef.current += 1;
        setNotice("Another tab changed this workspace. The in-flight command will stop before local commit.");
        return;
      }
      applyStoredRaw(currentRaw, currentRaw
        ? "Workspace changes from another tab were synchronized."
        : "Workspace reset from another tab was synchronized.");
    }
    window.addEventListener("storage", synchronize);
    return () => window.removeEventListener("storage", synchronize);
  }, []);

  function setRole(role: ProductRole) {
    if (operationRef.current) {
      setNotice("Participant roles are locked while a ledger command is committing.");
      return;
    }
    updateSnapshot((current) => ({ ...current, role }));
    setNotice(`Demo lens changed to ${role}. Records are scoped to the selected participant identity.`);
  }

  function setScopeParty(role: "gp" | "regulator", party: string) {
    if (operationRef.current) {
      setNotice("Participant scope is locked while a ledger command is committing.");
      return;
    }
    const valid = role === "gp" ? GP_IDENTITIES.some((item) => item.party === party) : REGULATOR_IDENTITIES.some((item) => item.party === party);
    if (!valid) return;
    updateSnapshot((current) => role === "gp" ? { ...current, gpParty: party } : { ...current, regulatorParty: party });
    setNotice(`Scoped ${role === "gp" ? "manager" : "observer"} identity changed to ${party}.`);
  }

  function assumeTransactionRole(transactionId: string, role: ProductRole) {
    if (operationRef.current) return;
    const transaction = snapshotRef.current.transactions.find((item) => item.id === transactionId);
    if (!transaction) return;
    updateSnapshot((current) => ({
      ...current,
      role,
      gpParty: role === "gp" ? transaction.managerParty : current.gpParty,
      regulatorParty: role === "regulator" ? transaction.regulatorParty : current.regulatorParty,
    }));
    setNotice(`Acting as the ${role} assigned to ${transaction.id}.`);
  }

  async function createPrivateOffer(input: CreateOfferInput) {
    const key = "create-offer";
    if (!(await beginOperation(key))) throw new Error("Another browser tab or ledger command is already committing this workspace.");
    const generation = generationRef.current;
    try {
      const current = snapshotRef.current;
      if (current.role !== "seller") throw new Error("Switch to the Seller role to create a private offer.");
      const opportunity = getOpportunity(input.assetId);
      if (!opportunity) throw new Error("This opportunity is no longer available.");
      if (!Number.isSafeInteger(input.units) || input.units < opportunity.minimumUnits) {
        throw new Error(`Enter a whole-unit amount of at least ${formatUnits(opportunity.minimumUnits)} units.`);
      }
      const available = Math.min(invitationCapacity(current.transactions, input.assetId), transferableUnits(current.transactions, input.assetId));
      if (available === 0) throw new Error("The Seller has no unlocked units available for this fund.");
      if (input.units > available) throw new Error(`Only ${formatUnits(available)} owned units remain available for this invitation.`);
      const pricePerUnitScaled = normalizePriceScaled(input.pricePerUnit);
      if (!pricePerUnitScaled) throw new Error("Enter a price of at least 0.0001 cETH with no more than four decimal places.");

      const id = createTransactionId(current.transactions);
      const now = new Date().toISOString();
      const draft: ProductTransaction = {
        id,
        assetId: input.assetId,
        seller: "#Party-A",
        buyer: "#Party-B",
        units: input.units,
        pricePerUnitScaled,
        progress: 0,
        state: "directed",
        jurisdiction: opportunity.jurisdiction,
        managerParty: opportunity.managerParty,
        regulatorParty: opportunity.regulatorParty,
        operatorParty: SOLUM_OPERATOR_PARTY,
        cethRegistryParty: DEMO_CETH_REGISTRY_PARTY,
        buyerCredentialRef: buyerCredentialRefFor(opportunity.jurisdiction),
        buyerCredentialValidUntil: DEMO_CREDENTIAL_VALID_UNTIL,
        createdAt: now,
        updatedAt: now,
        updates: [],
        affectsPortfolio: true,
      };
      transactionAmountScaled(draft);

      setNotice(`Submitting a directed offer for ${opportunity.name}…`);
      const receipt = await ledgerAdapter.submit({
        command: "advance",
        transaction: draft,
        stepIndex: 0,
        step: WORKFLOW_STEPS[0],
        signerRole: "seller",
        sellerCommittedUnits: sellerCommittedUnits(current.transactions, draft),
        buyerAvailableCethScaled: buyerAvailableBalance(current.transactions),
      });
      assertOperationCurrent(generation, "The workspace changed before the offer could commit.");

      const update = ledgerUpdate(0, receipt.updateId, receipt.recordedAt);
      const transaction: ProductTransaction = { ...draft, progress: 1, updatedAt: receipt.recordedAt, updates: [update] };
      const event = activityFromStep(transaction, 0, receipt.updateId, receipt.recordedAt);
      updateSnapshot((latest) => {
        const stillAvailable = Math.min(invitationCapacity(latest.transactions, input.assetId), transferableUnits(latest.transactions, input.assetId));
        if (stillAvailable < input.units || latest.transactions.some((item) => item.id === id)) throw new Error("Offer inventory changed before commit.");
        return { ...latest, transactions: [transaction, ...latest.transactions], activity: [event, ...latest.activity] };
      });
      setNotice(`Private offer ${id} is committed for its named Buyer, Seller, assigned GP, and Solum operator.`);
      return id;
    } catch (reason) {
      const message = reason instanceof Error ? reason.message : "The private offer could not be committed.";
      setNotice(message);
      throw reason;
    } finally {
      finishOperation(key);
    }
  }

  async function submitStep(transaction: ProductTransaction, signerRole: ProductRole | null) {
    const stepIndex = transaction.progress;
    const step = WORKFLOW_STEPS[stepIndex];
    if (!step) throw new Error("This transaction has no pending workflow step.");
    const current = snapshotRef.current;
    const consentRef = stepIndex === 3
      ? `GP-${transaction.id}-${Date.now().toString(36).toUpperCase()}`
      : transaction.consentRef;
    const receipt = await ledgerAdapter.submit({
      command: "advance",
      transaction,
      stepIndex,
      step,
      signerRole,
      consentRef,
      sellerCommittedUnits: sellerCommittedUnits(current.transactions, transaction),
      buyerAvailableCethScaled: buyerAvailableBalance(current.transactions),
    });
    const update = ledgerUpdate(stepIndex, receipt.updateId, receipt.recordedAt);
    const nextProgress = stepIndex + 1;
    const updated: ProductTransaction = {
      ...transaction,
      progress: nextProgress,
      state: transactionStateForProgress(nextProgress),
      updatedAt: receipt.recordedAt,
      settledAt: stepIndex === 4 ? receipt.recordedAt : transaction.settledAt,
      consentRef,
      updates: [...transaction.updates, update],
    };
    return { updated, event: activityFromStep(updated, stepIndex, receipt.updateId, receipt.recordedAt), step };
  }

  async function advanceTransaction(transactionId: string) {
    if (!(await beginOperation(transactionId))) return false;
    const generation = generationRef.current;
    try {
      const current = snapshotRef.current;
      const transaction = current.transactions.find((item) => item.id === transactionId);
      if (!transaction || transaction.progress >= WORKFLOW_STEPS.length || ["rejected", "cancelled"].includes(transaction.state)) return false;
      if (transaction.cancellationRequestedAt) throw new Error("This transfer is awaiting the buyer's joint-cancellation signature.");
      const step = WORKFLOW_STEPS[transaction.progress];
      if (step.actorRole && current.role !== step.actorRole) throw new Error(`This action must be signed by the ${step.actor} participant.`);
      if (current.role === "gp" && current.gpParty !== transaction.managerParty) throw new Error("Select the fund manager assigned to this transaction.");
      if (current.role === "regulator" && current.regulatorParty !== transaction.regulatorParty) throw new Error("Select the observer assigned to this transaction jurisdiction.");

      setNotice(`Submitting ${step.actionLabel.toLowerCase()} as ${step.actor}…`);
      const result = await submitStep(transaction, step.actorRole);
      assertOperationCurrent(generation, "The workspace changed before this command could commit.");
      updateSnapshot((latest) => {
        const live = latest.transactions.find((item) => item.id === transactionId);
        if (!live || live.progress !== transaction.progress || live.state !== transaction.state) throw new Error("The transaction changed before this command could commit.");
        return {
          ...latest,
          transactions: latest.transactions.map((item) => item.id === transactionId ? result.updated : item),
          activity: [result.event, ...latest.activity],
        };
      });
      setNotice(result.step.result);
      return true;
    } catch (reason) {
      setNotice(reason instanceof Error ? reason.message : "The ledger command failed.");
      return false;
    } finally {
      finishOperation(transactionId);
    }
  }

  async function runRemainingTransaction(transactionId: string) {
    if (!(await beginOperation(transactionId))) return;
    const generation = generationRef.current;
    const original = {
      role: snapshotRef.current.role,
      gpParty: snapshotRef.current.gpParty,
      regulatorParty: snapshotRef.current.regulatorParty,
    };
    try {
      let working = snapshotRef.current.transactions.find((item) => item.id === transactionId);
      if (!working || ["rejected", "cancelled"].includes(working.state)) return;
      if (working.cancellationRequestedAt) throw new Error("Complete the pending joint cancellation before advancing this transfer.");

      while (working.progress < WORKFLOW_STEPS.length) {
        const step = WORKFLOW_STEPS[working.progress];
        const signerRole = step.actorRole;
        updateSnapshot((current) => ({
          ...current,
          role: signerRole ?? current.role,
          gpParty: signerRole === "gp" ? working!.managerParty : current.gpParty,
          regulatorParty: signerRole === "regulator" ? working!.regulatorParty : current.regulatorParty,
        }));
        setNotice(`Demo runner · ${step.actor} is submitting ${step.actionLabel.toLowerCase()}…`);
        const result = await submitStep(working, signerRole);
        assertOperationCurrent(generation, "The workspace changed before the runner could finish.");
        updateSnapshot((latest) => ({
          ...latest,
          transactions: latest.transactions.map((item) => item.id === transactionId ? result.updated : item),
          activity: [result.event, ...latest.activity],
        }));
        working = result.updated;
      }

      if (!working.verifiedAt) {
        setNotice("Atomic settlement committed. Running the separate exact-party privacy test harness…");
        verifyTransactionPrivacy(working);
        await new Promise((resolve) => window.setTimeout(resolve, 220));
        assertOperationCurrent(generation, "The workspace changed before privacy verification could finish.");
        const verifiedAt = timestampAfter(working.updatedAt);
        const verificationId = createVerificationId(working.id);
        updateSnapshot((latest) => ({
          ...latest,
          transactions: latest.transactions.map((item) => item.id === transactionId ? { ...item, verifiedAt, verificationId } : item),
        }));
      }
      setNotice("End-to-end demo complete. Atomic settlement committed and the separate participant-query privacy test passed.");
    } catch (reason) {
      setNotice(reason instanceof Error ? reason.message : "The end-to-end runner stopped on a failed invariant.");
    } finally {
      updateSnapshot((current) => ({ ...current, ...original }));
      finishOperation(transactionId);
    }
  }

  async function verifyTransaction(transactionId: string) {
    if (!(await beginOperation(transactionId))) return false;
    const generation = generationRef.current;
    try {
      const transaction = snapshotRef.current.transactions.find((item) => item.id === transactionId);
      if (!transaction || transaction.progress < WORKFLOW_STEPS.length || transaction.state !== "settled") {
        setNotice("Privacy queries can run only after atomic settlement has committed.");
        return false;
      }
      if (transaction.verifiedAt) {
        setNotice(`Privacy proof ${transaction.verificationId ?? "already recorded"} has already passed.`);
        return true;
      }
      setNotice("Running exact-party contract queries in the privileged test harness…");
      verifyTransactionPrivacy(transaction);
      await new Promise((resolve) => window.setTimeout(resolve, 220));
      assertOperationCurrent(generation, "The workspace changed before privacy verification could finish.");
      const verifiedAt = timestampAfter(transaction.updatedAt);
      const verificationId = createVerificationId(transaction.id);
      updateSnapshot((latest) => {
        const live = latest.transactions.find((item) => item.id === transactionId);
        if (!live || live.progress !== transaction.progress || live.state !== "settled") throw new Error("The settlement changed before privacy verification completed.");
        return {
          ...latest,
          transactions: latest.transactions.map((item) => item.id === transactionId ? { ...item, verifiedAt, verificationId } : item),
        };
      });
      setNotice(`Privacy proof ${verificationId} passed: the uninvolved LP returned zero contracts.`);
      return true;
    } catch (reason) {
      setNotice(reason instanceof Error ? reason.message : "The privacy test harness could not complete.");
      return false;
    } finally {
      finishOperation(transactionId);
    }
  }

  async function rejectTransaction(transactionId: string, reason: string) {
    if (!(await beginOperation(transactionId))) return false;
    const generation = generationRef.current;
    try {
      const current = snapshotRef.current;
      const transaction = current.transactions.find((item) => item.id === transactionId);
      if (!transaction || transaction.progress !== 3 || transaction.state !== "consent_pending" || current.role !== "gp" || current.gpParty !== transaction.managerParty) {
        setNotice("Only the assigned GP can reject a pending consent request.");
        return false;
      }
      const normalizedReason = reason.trim();
      if (normalizedReason.length < 4 || normalizedReason.length > 280) {
        setNotice("Enter a rejection reason between 4 and 280 characters.");
        return false;
      }
      setNotice("Recording the GP rejection and releasing reservations…");
      const receipt = await ledgerAdapter.submit({
        command: "reject",
        transaction,
        stepIndex: null,
        signerRole: "gp",
        reason: normalizedReason,
        sellerCommittedUnits: sellerCommittedUnits(current.transactions, transaction),
        buyerAvailableCethScaled: buyerAvailableBalance(current.transactions),
      });
      assertOperationCurrent(generation, "The workspace changed before the GP rejection could commit.");
      const update: LedgerUpdate = { id: receipt.updateId, kind: "consent_rejected", actor: "GP", recordedAt: receipt.recordedAt, stepIndex: null };
      const event: ActivityEvent = {
        id: `evt-${receipt.updateId}`,
        transactionId,
        actor: "GP",
        title: "Transfer rejected by GP",
        detail: `${getOpportunity(transaction.assetId)?.name ?? "Fund interest"} · ${normalizedReason} · no ownership or cETH movement occurred`,
        timestamp: receipt.recordedAt,
        updateId: receipt.updateId,
        visibleTo: ["seller", "buyer", "gp"],
      };
      updateSnapshot((latest) => ({
        ...latest,
        transactions: latest.transactions.map((item) => item.id === transactionId ? { ...item, state: "rejected", updatedAt: receipt.recordedAt, decidedAt: receipt.recordedAt, rejectionReason: normalizedReason, updates: [...item.updates, update] } : item),
        activity: [event, ...latest.activity],
      }));
      setNotice("GP rejection committed. Seller units and buyer cETH were released.");
      return true;
    } catch (reason) {
      setNotice(reason instanceof Error ? reason.message : "The rejection could not be committed.");
      return false;
    } finally {
      finishOperation(transactionId);
    }
  }

  async function requestJointCancellation(transactionId: string) {
    if (!(await beginOperation(transactionId))) return false;
    try {
      const transaction = snapshotRef.current.transactions.find((item) => item.id === transactionId);
      if (!transaction || snapshotRef.current.role !== "seller" || transaction.seller !== "#Party-A" || ![2, 4].includes(transaction.progress) || ["rejected", "cancelled", "settled"].includes(transaction.state)) {
        setNotice("A joint cancellation request is available to the seller only after reservation or GP approval.");
        return false;
      }
      if (transaction.cancellationRequestedAt) {
        setNotice("Joint cancellation is already awaiting the buyer's countersignature.");
        return true;
      }
      const requestedAt = timestampAfter(transaction.updatedAt);
      updateSnapshot((latest) => ({
        ...latest,
        transactions: latest.transactions.map((item) => item.id === transactionId ? { ...item, cancellationRequestedAt: requestedAt, updatedAt: requestedAt } : item),
      }));
      setNotice("Seller cancellation intent recorded. Switch to Buyer to countersign the joint ledger command.");
      return true;
    } finally {
      finishOperation(transactionId);
    }
  }

  async function cancelTransaction(transactionId: string) {
    if (!(await beginOperation(transactionId))) return false;
    const generation = generationRef.current;
    try {
      const current = snapshotRef.current;
      const transaction = current.transactions.find((item) => item.id === transactionId);
      if (!transaction || transaction.seller !== "#Party-A" || ["rejected", "cancelled", "settled"].includes(transaction.state)) {
        setNotice("This transaction cannot be cancelled from the active participant view.");
        return false;
      }
      const joint = [2, 4].includes(transaction.progress);
      const solo = [1, 3].includes(transaction.progress);
      if (solo && current.role !== "seller") {
        setNotice("This cancellation stage requires the seller signature.");
        return false;
      }
      if (joint && (!transaction.cancellationRequestedAt || current.role !== "buyer")) {
        setNotice("The seller must request cancellation before the buyer countersigns this joint command.");
        return false;
      }
      if (!solo && !joint) {
        setNotice("No cancellation choice is available at this workflow stage.");
        return false;
      }
      const cancellationDescription = transaction.progress === 4
        ? "Submitting the Seller + Buyer cancellation for the approved transfer…"
        : transaction.progress === 3
          ? "Cancelling the transfer request and releasing both committed assets…"
          : transaction.progress === 2
            ? "Submitting the Seller + Buyer cancellation for the reserved offer…"
            : "Cancelling the private offer and releasing its units…";
      setNotice(cancellationDescription);
      const receipt = await ledgerAdapter.submit({
        command: "cancel",
        transaction,
        stepIndex: null,
        signerRole: current.role,
        coSigners: joint ? ["seller"] : [],
        sellerCommittedUnits: sellerCommittedUnits(current.transactions, transaction),
        buyerAvailableCethScaled: buyerAvailableBalance(current.transactions),
      });
      assertOperationCurrent(generation, "The workspace changed before the cancellation could commit.");
      const cancellationActor = joint ? "Seller + Buyer" : "Seller";
      const update: LedgerUpdate = { id: receipt.updateId, kind: "offer_cancelled", actor: cancellationActor, recordedAt: receipt.recordedAt, stepIndex: null };
      const event: ActivityEvent = {
        id: `evt-${receipt.updateId}`,
        transactionId,
        actor: cancellationActor,
        title: transaction.progress >= 3
          ? joint ? "Approved transfer cancelled jointly" : "Transfer request cancelled"
          : joint ? "Private offer cancelled jointly" : "Private offer cancelled",
        detail: `${getOpportunity(transaction.assetId)?.name ?? "Fund interest"} · no asset or cETH movement occurred; reservations released`,
        timestamp: receipt.recordedAt,
        updateId: receipt.updateId,
        visibleTo: ["seller", "buyer", "gp"],
      };
      updateSnapshot((latest) => ({
        ...latest,
        transactions: latest.transactions.map((item) => item.id === transactionId ? { ...item, state: "cancelled", updatedAt: receipt.recordedAt, cancelledAt: receipt.recordedAt, cancellationMode: joint ? "joint" : "seller", updates: [...item.updates, update] } : item),
        activity: [event, ...latest.activity],
      }));
      setNotice(transaction.progress >= 3
        ? `${joint ? "Joint approved-transfer" : "Transfer-request"} cancellation committed. Seller units and buyer cETH were released.`
        : joint
          ? "Joint cancellation committed. Seller units and buyer cETH were released."
          : "Offer cancellation committed. Seller units were released.");
      return true;
    } catch (reason) {
      setNotice(reason instanceof Error ? reason.message : "The offer could not be cancelled.");
      return false;
    } finally {
      finishOperation(transactionId);
    }
  }

  function resetProduct() {
    if (operationRef.current) {
      setNotice("Wait for the active ledger command before resetting the workspace.");
      return;
    }
    generationRef.current += 1;
    const reset = initialSnapshot();
    snapshotRef.current = reset;
    setSnapshot(reset);
    setNotice("Product demo reset to its validated seeded state.");
    try {
      const raw = serializeProductState(reset);
      window.localStorage.setItem(PRODUCT_STORAGE_KEY, raw);
      persistedRawRef.current = raw;
    } catch { /* In-memory reset still succeeds. */ }
  }

  function addJurisdiction() {
    if (operationRef.current) return;
    const current = snapshotRef.current;
    if (current.jurisdictions.some((route) => route.id === "ca-osc")) {
      setNotice("The Canada · OSC observer route is already configured.");
      return;
    }
    const route: JurisdictionRoute = {
      id: "ca-osc",
      code: "CA",
      country: "Canada · Ontario",
      authority: "OSC",
      scope: "Observer route prepared for Canadian institutional transfers",
      status: "Prepared",
    };
    updateSnapshot((latest) => ({ ...latest, jurisdictions: [...latest.jurisdictions, route] }));
    setNotice("Canada · OSC route added in prepared state. No contract visibility is granted until assignment.");
  }

  function holdingsFor(owner: "seller" | "buyer") {
    const holdings = SEED_HOLDINGS.filter((holding) => holding.owner === owner).map((holding) => ({ ...holding }));
    snapshot.transactions.filter((transaction) => transaction.affectsPortfolio && !["cancelled", "rejected"].includes(transaction.state)).forEach((transaction) => {
      const existingSeller = holdings.find((holding) => holding.assetId === transaction.assetId && holding.owner === "seller");
      const existingBuyer = holdings.find((holding) => holding.assetId === transaction.assetId && holding.owner === "buyer");
      if (owner === "seller") {
        if (!existingSeller) throw new Error(`Invalid simulation state: Seller does not own ${transaction.assetId}.`);
        if (transaction.progress >= 5) existingSeller.units -= transaction.units;
        else existingSeller.lockedUnits += transaction.units;
        if (existingSeller.units < 0 || existingSeller.lockedUnits > existingSeller.units) throw new Error("Invalid simulation state: seller inventory is over-encumbered.");
      }
      if (owner === "buyer" && transaction.progress >= 5) {
        const transactionPrice = transaction.pricePerUnitScaled / PRICE_SCALE;
        if (existingBuyer) {
          const priorValue = existingBuyer.units * existingBuyer.averageCost;
          existingBuyer.units += transaction.units;
          existingBuyer.averageCost = (priorValue + transaction.units * transactionPrice) / existingBuyer.units;
          existingBuyer.acquiredAt = transaction.settledAt?.slice(0, 10) ?? existingBuyer.acquiredAt;
        } else {
          holdings.push({
            id: `hold-b-${transaction.id}`,
            owner: "buyer",
            assetId: transaction.assetId,
            units: transaction.units,
            averageCost: transactionPrice,
            lockedUnits: 0,
            acquiredAt: (transaction.settledAt ?? transaction.updatedAt).slice(0, 10),
          });
        }
      }
    });
    return holdings.filter((holding) => holding.units > 0);
  }

  const scope = scopeFor(snapshot);
  const participant = getScopedRole(snapshot.role, scope);
  const visibleTransactions = useMemo(
    () => snapshot.transactions.filter((transaction) => transactionVisibleToRole(transaction, snapshot.role, { gpParty: snapshot.gpParty, regulatorParty: snapshot.regulatorParty })),
    [snapshot.gpParty, snapshot.regulatorParty, snapshot.role, snapshot.transactions],
  );
  const visibleTransactionIds = useMemo(() => new Set(visibleTransactions.map((transaction) => transaction.id)), [visibleTransactions]);
  const visibleActivity = useMemo(
    () => snapshot.activity
      .filter((event) => {
        if (!event.visibleTo.includes(snapshot.role)) return false;
        if (!event.transactionId) return snapshot.role !== "regulator";
        if (!visibleTransactionIds.has(event.transactionId)) return false;
        if (snapshot.role !== "regulator") return true;
        const transaction = snapshot.transactions.find((item) => item.id === event.transactionId);
        return transaction?.updates.some((update) => update.id === event.updateId && update.kind === "atomic_settlement") ?? false;
      })
      .map((event) => {
        if (snapshot.role !== "regulator" || !event.transactionId) return event;
        const transaction = snapshot.transactions.find((item) => item.id === event.transactionId);
        if (!transaction) return event;
        const assetClass = getOpportunity(transaction.assetId)?.assetClass ?? "Private Markets";
        return {
          ...event,
          actor: "Canton",
          title: "Scoped settlement receipt created",
          detail: `${transaction.jurisdiction} · ${assetClass} · ${formatUnits(transaction.units)} units · scoped observer receipt`,
        };
      }),
    [snapshot.activity, snapshot.role, snapshot.transactions, visibleTransactionIds],
  );
  const buyerAvailableCethScaled = buyerAvailableBalance(snapshot.transactions);

  const value: ProductContextValue = {
    ...snapshot,
    hydrated,
    busyTransactionId,
    notice,
    scope,
    participant,
    buyerAvailableCethScaled,
    visibleTransactions,
    setRole,
    setScopeParty,
    assumeTransactionRole,
    createPrivateOffer,
    advanceTransaction,
    runRemainingTransaction,
    verifyTransaction,
    rejectTransaction,
    requestJointCancellation,
    cancelTransaction,
    resetProduct,
    addJurisdiction,
    holdingsFor,
    invitationCapacityFor: (assetId) => invitationCapacity(snapshot.transactions, assetId),
    transferableUnitsFor: (assetId) => transferableUnits(snapshot.transactions, assetId),
    availableUnitsFor: (assetId) => Math.min(invitationCapacity(snapshot.transactions, assetId), transferableUnits(snapshot.transactions, assetId)),
    visibleActivity,
    isTransactionVisible: (transaction) => transactionVisibleToRole(transaction, snapshot.role, scope),
    getTransaction: (transactionId) => snapshot.transactions.find((transaction) => transaction.id === transactionId),
  };

  return <ProductContext.Provider value={value}>{children}</ProductContext.Provider>;
}

export function useProduct() {
  const context = useContext(ProductContext);
  if (!context) throw new Error("useProduct must be used inside ProductProvider");
  return context;
}
