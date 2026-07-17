export type CantonLedgerMode = "local" | "devnet";

export type CantonStepDefinition = {
  step: number;
  name: string;
  ledgerAction: string;
  controller: string;
  ledgerTransactions: number;
  atomic: boolean;
};

export type CantonLogEntry = {
  step: number;
  text: string;
  updateId?: string;
  time?: string;
};

export type CantonHarnessStatus = {
  enabled: boolean;
  configured: boolean;
  connected: boolean;
  ready: boolean;
  message: string;
  ledgerMode?: CantonLedgerMode;
  writeAccess?: string;
  workflow?: {
    id: string;
    name: string;
    closedSimulation: boolean;
    steps: CantonStepDefinition[];
    tokenRail: {
      harnessModel: string;
      externalRegistryUsed: boolean;
      cip56Settlement: boolean;
      note?: string;
    };
    limitations: string[];
  };
  session?: {
    runId: string;
    nextStep: number;
  };
  log: CantonLogEntry[];
};

export type CantonStepReceipt = {
  step: number;
  name: string;
  updateId: string;
  ledgerTransactions: number;
  atomic: boolean;
  message?: string;
};

export type CantonContractProof = {
  template: string;
  contractId: string;
  fields: Array<readonly [string, string]>;
};

export type CantonLensProof = {
  partyKey: string;
  count: number;
  templates: string[];
  contracts: CantonContractProof[];
};

export type CantonPrivacyProof = {
  verified: true;
  runId: string;
  tradeRef: string;
  checkedAt: string;
  lenses: Record<string, CantonLensProof>;
};

export type CantonCommandResponse =
  | { action: "reset"; runId: string; previousRunId?: string; ledgerContractsDeleted: false; message: string }
  | { action: "step"; receipt: CantonStepReceipt }
  | { action: "verify"; proof: CantonPrivacyProof };
