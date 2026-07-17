import { NextRequest, NextResponse } from "next/server";
import type {
  CantonCommandResponse,
  CantonContractProof,
  CantonHarnessStatus,
  CantonLedgerMode,
  CantonLensProof,
  CantonLogEntry,
  CantonPrivacyProof,
  CantonStepDefinition,
  CantonStepReceipt,
} from "@/lib/canton-types";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const COMMAND_HEADER = "X-Solum-Command";
const UPSTREAM_COMMAND_HEADER = "X-Solum-Demo-Command";
const MAX_UPSTREAM_RESPONSE_BYTES = 2 * 1024 * 1024;
const PARTY_KEYS = ["operator", "fund_manager", "seller", "buyer", "uninvolved_lp", "reg_seller", "reg_buyer", "ceth_registry"] as const;
const FULL_RECORD_PARTIES = ["operator", "fund_manager", "seller", "buyer"] as const;
const REGULATOR_PARTIES = ["reg_seller", "reg_buyer"] as const;
const FORBIDDEN_REGULATOR_FIELDS = new Set(["fundId", "fundName", "totalPriceCeth", "cethRegistry", "consentRef", "reason"]);

class HarnessError extends Error {
  constructor(message: string, readonly status = 502) {
    super(message);
  }
}

class PayloadTooLargeError extends Error {}

type HarnessConfig = { baseUrl: URL; token: string };

function harnessConfig(): HarnessConfig | null {
  if (process.env.SOLUM_CANTON_DEMO_ENABLED !== "true") return null;
  const raw = process.env.SOLUM_API_BASE?.trim();
  if (!raw) return null;
  let baseUrl: URL;
  try {
    baseUrl = new URL(raw);
  } catch {
    return null;
  }
  const loopback = baseUrl.hostname === "localhost" || baseUrl.hostname === "127.0.0.1" || baseUrl.hostname === "[::1]" || baseUrl.hostname === "::1";
  if ((baseUrl.protocol !== "https:" && !(baseUrl.protocol === "http:" && loopback)) || baseUrl.username || baseUrl.password || baseUrl.search || baseUrl.hash) return null;
  return { baseUrl, token: process.env.DEMO_WRITE_TOKEN?.trim() ?? "" };
}

function jsonNoStore<T>(body: T, status = 200) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

function safeMessage(value: unknown, fallback: string) {
  if (typeof value !== "string") return fallback;
  const normalized = value.replace(/[\r\n\t]+/g, " ").trim();
  return normalized.length > 0 ? normalized.slice(0, 280) : fallback;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

async function readLimitedText(stream: ReadableStream<Uint8Array> | null, maximumBytes: number) {
  if (!stream) return "";
  const reader = stream.getReader();
  const decoder = new TextDecoder();
  let total = 0;
  let text = "";
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maximumBytes) {
      await reader.cancel().catch(() => undefined);
      throw new PayloadTooLargeError();
    }
    text += decoder.decode(value, { stream: true });
  }
  return text + decoder.decode();
}

async function harnessRequest(config: HarnessConfig, path: string, method: "GET" | "POST" = "GET", timeout = 8_000): Promise<unknown> {
  const target = new URL(config.baseUrl);
  const relative = new URL(path, "http://solum.internal");
  target.pathname = `${config.baseUrl.pathname.replace(/\/+$/, "")}${relative.pathname}`;
  target.search = relative.search;
  const headers: Record<string, string> = { Accept: "application/json" };
  if (method === "POST") headers[UPSTREAM_COMMAND_HEADER] = "1";
  if (config.token) headers.Authorization = `Bearer ${config.token}`;

  let response: Response;
  try {
    response = await fetch(target, {
      method,
      headers,
      body: method === "POST" ? "" : undefined,
      cache: "no-store",
      signal: AbortSignal.timeout(timeout),
    });
  } catch {
    throw new HarnessError("The Canton integration harness is unreachable.", 503);
  }

  const declaredLength = Number(response.headers.get("content-length"));
  if (Number.isFinite(declaredLength) && declaredLength > MAX_UPSTREAM_RESPONSE_BYTES) {
    throw new HarnessError("The Canton harness returned an oversized response.");
  }
  let text: string;
  try {
    text = await readLimitedText(response.body, MAX_UPSTREAM_RESPONSE_BYTES);
  } catch (reason) {
    if (reason instanceof PayloadTooLargeError) throw new HarnessError("The Canton harness returned an oversized response.");
    throw new HarnessError("The Canton harness response could not be read.");
  }
  let payload: unknown = {};
  if (text) {
    try {
      payload = JSON.parse(text);
    } catch {
      throw new HarnessError("The Canton harness returned invalid JSON.");
    }
  }
  if (!response.ok) {
    const upstreamMessage = isRecord(payload) ? payload.error : undefined;
    throw new HarnessError(safeMessage(upstreamMessage, "The Canton harness rejected the request."), response.status >= 400 && response.status < 600 ? response.status : 502);
  }
  return payload;
}

function parseSteps(value: unknown): CantonStepDefinition[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => {
    if (!isRecord(item) || !Number.isInteger(item.step) || typeof item.name !== "string" || typeof item.ledgerAction !== "string" || typeof item.controller !== "string" || !Number.isInteger(item.ledgerTransactions) || typeof item.atomic !== "boolean") return [];
    return [{
      step: Number(item.step),
      name: item.name,
      ledgerAction: item.ledgerAction,
      controller: item.controller,
      ledgerTransactions: Number(item.ledgerTransactions),
      atomic: item.atomic,
    }];
  });
}

function parseLog(value: unknown): CantonLogEntry[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => {
    if (!isRecord(item) || !Number.isInteger(item.step) || typeof item.text !== "string") return [];
    return [{
      step: Number(item.step),
      text: item.text.slice(0, 500),
      updateId: typeof item.updateId === "string" ? item.updateId.slice(0, 500) : undefined,
      time: typeof item.time === "string" ? item.time.slice(0, 100) : undefined,
    }];
  });
}

async function getStatus(): Promise<CantonHarnessStatus> {
  const enabled = process.env.SOLUM_CANTON_DEMO_ENABLED === "true";
  const config = harnessConfig();
  if (!config) {
    return {
      enabled,
      configured: false,
      connected: false,
      ready: false,
      message: enabled ? "The server-side Canton harness URL is invalid or missing." : "The executable Canton proof is disabled on this deployment.",
      log: [],
    };
  }

  let health: unknown;
  let workflow: unknown;
  try {
    [health, workflow] = await Promise.all([
      harnessRequest(config, "/api/health"),
      harnessRequest(config, "/api/workflow"),
    ]);
  } catch (reason) {
    return {
      enabled: true,
      configured: true,
      connected: false,
      ready: false,
      message: reason instanceof HarnessError ? reason.message : "The Canton integration harness is unavailable.",
      log: [],
    };
  }

  const healthRecord = isRecord(health) ? health : {};
  const workflowRecord = isRecord(workflow) ? workflow : {};
  const ledgerMode = healthRecord.mode === "local" || healthRecord.mode === "devnet" ? healthRecord.mode as CantonLedgerMode : undefined;
  let ready = false;
  try {
    const readiness = await harnessRequest(config, "/api/ready");
    ready = isRecord(readiness) && readiness.status === "ready";
  } catch {
    ready = false;
  }

  let parties: unknown;
  let logPayload: unknown;
  try {
    [parties, logPayload] = await Promise.all([
      harnessRequest(config, "/api/parties"),
      harnessRequest(config, "/api/log"),
    ]);
  } catch {
    parties = null;
    logPayload = null;
  }
  const partyRecord = isRecord(parties) ? parties : {};
  const logRecord = isRecord(logPayload) ? logPayload : {};
  const tokenRail = isRecord(workflowRecord.tokenRail) ? workflowRecord.tokenRail : {};
  const steps = parseSteps(workflowRecord.steps);
  const runId = typeof partyRecord.runId === "string" ? partyRecord.runId : "";
  const nextStep = Number.isInteger(partyRecord.nextStep) ? Number(partyRecord.nextStep) : 1;

  return {
    enabled: true,
    configured: true,
    connected: true,
    ready,
    message: ready
      ? runId ? "Canton is reachable and the current ledger session is synchronized." : "Canton is reachable. Start a ledger session to create the demo positions."
      : "The harness process is online, but its Canton participant is not ready.",
    ledgerMode,
    writeAccess: typeof healthRecord.writes === "string" ? healthRecord.writes : undefined,
    workflow: {
      id: typeof workflowRecord.id === "string" ? workflowRecord.id : "lp_secondary_closed_simulation",
      name: typeof workflowRecord.name === "string" ? workflowRecord.name : "Private LP-secondary atomic DvP",
      closedSimulation: workflowRecord.closedSimulation === true,
      steps,
      tokenRail: {
        harnessModel: typeof tokenRail.harnessModel === "string" ? tokenRail.harnessModel : "Unknown",
        externalRegistryUsed: tokenRail.externalRegistryUsed === true,
        cip56Settlement: tokenRail.cip56Settlement === true,
        note: typeof tokenRail.note === "string" ? tokenRail.note.slice(0, 500) : undefined,
      },
      limitations: Array.isArray(workflowRecord.limitations) ? workflowRecord.limitations.filter((item): item is string => typeof item === "string").slice(0, 8) : [],
    },
    session: runId ? { runId, nextStep } : undefined,
    log: parseLog(logRecord.log),
  };
}

function contractTemplate(value: unknown) {
  if (!isRecord(value)) return "";
  if (typeof value.template === "string") return value.template.split(":").at(-1) ?? "";
  if (typeof value.templateId === "string") return value.templateId.split(":").at(-1) ?? "";
  return "";
}

function stringifyField(value: unknown) {
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean" || value === null) return String(value);
  return JSON.stringify(value);
}

function parseLens(partyKey: string, payload: unknown): CantonLensProof {
  const record = isRecord(payload) ? payload : {};
  const contracts = Array.isArray(record.contracts) ? record.contracts : [];
  const projected = contracts.flatMap((item): CantonContractProof[] => {
    if (!isRecord(item)) return [];
    const template = contractTemplate(item);
    const contractId = typeof item.contractId === "string" ? item.contractId : "";
    const argumentsRecord = isRecord(item.createArguments) ? item.createArguments : {};
    return [{
      template,
      contractId,
      fields: Object.entries(argumentsRecord).map(([key, value]) => [key, stringifyField(value)] as const),
    }];
  });
  return {
    partyKey,
    count: projected.length,
    templates: projected.map((contract) => contract.template),
    contracts: projected,
  };
}

function requireProof(condition: unknown, message: string): asserts condition {
  if (!condition) throw new HarnessError(message, 409);
}

async function verifyPrivacy(config: HarnessConfig, runId: string): Promise<CantonPrivacyProof> {
  const results = await Promise.all(PARTY_KEYS.map(async (partyKey) => {
    const payload = await harnessRequest(config, `/api/ledger/${partyKey}/contracts?runId=${encodeURIComponent(runId)}`, "GET", 30_000);
    return [partyKey, parseLens(partyKey, payload)] as const;
  }));
  const lenses = Object.fromEntries(results) as Record<string, CantonLensProof>;

  for (const partyKey of FULL_RECORD_PARTIES) {
    requireProof(lenses[partyKey]?.templates.includes("SettlementRecord"), `${partyKey} did not receive the current SettlementRecord.`);
  }
  for (const partyKey of REGULATOR_PARTIES) {
    const lens = lenses[partyKey];
    requireProof(lens && !lens.templates.includes("SettlementRecord"), `${partyKey} received the full SettlementRecord.`);
    const receipts = lens.contracts.filter((contract) => contract.template === "RegulatorSettlementReceipt");
    requireProof(receipts.length === 1, `${partyKey} did not receive exactly one scoped regulator receipt.`);
    const leaked = receipts[0].fields.map(([field]) => field).filter((field) => FORBIDDEN_REGULATOR_FIELDS.has(field));
    requireProof(leaked.length === 0, `${partyKey} receipt exposed forbidden fields.`);
  }
  requireProof(lenses.uninvolved_lp?.count === 0, "The uninvolved LP received a current-trade contract.");

  const projectedLenses = Object.fromEntries(
    ["seller", "buyer", "reg_seller", "reg_buyer", "uninvolved_lp"].map((partyKey) => [partyKey, lenses[partyKey]]),
  ) as Record<string, CantonLensProof>;

  return {
    verified: true,
    runId,
    tradeRef: `SLM-${runId}`,
    checkedAt: new Date().toISOString(),
    lenses: projectedLenses,
  };
}

function requestIsSameOrigin(request: NextRequest) {
  if (request.headers.get("sec-fetch-site") === "cross-site") return false;
  const origin = request.headers.get("origin");
  if (!origin) return true;
  let originUrl: URL;
  try {
    originUrl = new URL(origin);
  } catch {
    return false;
  }
  const forwardedHost = request.headers.get("x-forwarded-host")?.split(",", 1)[0]?.trim();
  const requestHost = forwardedHost || request.headers.get("host");
  if (!requestHost || originUrl.host !== requestHost) return false;
  const forwardedProtocol = request.headers.get("x-forwarded-proto")?.split(",", 1)[0]?.trim();
  return !forwardedProtocol || originUrl.protocol === `${forwardedProtocol}:`;
}

export async function GET() {
  return jsonNoStore(await getStatus());
}

export async function POST(request: NextRequest) {
  if (!requestIsSameOrigin(request) || request.headers.get(COMMAND_HEADER) !== "1") {
    return jsonNoStore({ error: "Same-origin Canton command authorization is required." }, 403);
  }
  if (!request.headers.get("content-type")?.toLowerCase().startsWith("application/json")) {
    return jsonNoStore({ error: "Canton commands require an application/json body." }, 415);
  }
  const contentLength = Number(request.headers.get("content-length"));
  if (Number.isFinite(contentLength) && contentLength > 4_096) {
    return jsonNoStore({ error: "Canton command body is too large." }, 413);
  }

  let body: unknown;
  try {
    const raw = await readLimitedText(request.body, 4_096);
    body = JSON.parse(raw);
  } catch (reason) {
    if (reason instanceof PayloadTooLargeError) return jsonNoStore({ error: "Canton command body is too large." }, 413);
    return jsonNoStore({ error: "Canton command body is not valid JSON." }, 400);
  }
  if (!isRecord(body) || typeof body.action !== "string") {
    return jsonNoStore({ error: "A valid Canton command action is required." }, 400);
  }
  const config = harnessConfig();
  if (!config) return jsonNoStore({ error: "The executable Canton proof is not configured on this deployment." }, 503);

  try {
    if (body.action === "reset") {
      const payload = await harnessRequest(config, "/api/demo/reset", "POST", 30_000);
      requireProof(isRecord(payload) && typeof payload.runId === "string" && payload.runId.length > 0, "The harness reset returned no run ID.");
      const response: CantonCommandResponse = {
        action: "reset",
        runId: payload.runId,
        previousRunId: typeof payload.previousRunId === "string" ? payload.previousRunId : undefined,
        ledgerContractsDeleted: false,
        message: safeMessage(payload.message, "Ledger workflow session initialized."),
      };
      return jsonNoStore(response);
    }
    if (body.action === "step") {
      const step = Number(body.step);
      if (!Number.isInteger(step) || step < 1 || step > 6) return jsonNoStore({ error: "Workflow step must be an integer from 1 to 6." }, 400);
      const payload = await harnessRequest(config, `/api/steps/${step}/run`, "POST", 130_000);
      requireProof(isRecord(payload) && typeof payload.updateId === "string" && payload.updateId.length > 0, "The ledger step returned no update ID.");
      const receipt: CantonStepReceipt = {
        step,
        name: typeof payload.name === "string" ? payload.name : `Workflow step ${step}`,
        updateId: payload.updateId,
        ledgerTransactions: Number.isInteger(payload.ledgerTransactions) ? Number(payload.ledgerTransactions) : 1,
        atomic: payload.atomic === true,
        message: typeof payload.message === "string" ? payload.message.slice(0, 500) : undefined,
      };
      return jsonNoStore({ action: "step", receipt } satisfies CantonCommandResponse);
    }
    if (body.action === "verify") {
      if (typeof body.runId !== "string" || !/^run-[A-Za-z0-9_-]{1,80}$/.test(body.runId)) return jsonNoStore({ error: "A valid current run ID is required." }, 400);
      return jsonNoStore({ action: "verify", proof: await verifyPrivacy(config, body.runId) } satisfies CantonCommandResponse);
    }
    return jsonNoStore({ error: "Unknown Canton command action." }, 400);
  } catch (reason) {
    const error = reason instanceof HarnessError ? reason : new HarnessError("The Canton command failed.");
    return jsonNoStore({ error: error.message }, error.status);
  }
}
