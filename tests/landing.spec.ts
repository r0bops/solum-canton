import { readFile } from "node:fs/promises";
import { expect, test, type Download, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

const PRODUCT_STORAGE_KEY = "solum-product-state-v3";
const DYNAMIC_TRANSACTION_URL = /\/app\/transactions\/SLM-[A-Z0-9]+-[A-Z0-9]+$/;

type StoredUpdate = {
  kind: string;
  stepIndex: number | null;
  actor: string;
};

type StoredTransaction = {
  id: string;
  assetId: string;
  pricePerUnitScaled: number;
  progress: number;
  state: string;
  settledAt?: string;
  verifiedAt?: string;
  verificationId?: string;
  consentRef?: string;
  decidedAt?: string;
  rejectionReason?: string;
  cancellationRequestedAt?: string;
  cancelledAt?: string;
  cancellationMode?: "seller" | "joint";
  updates: StoredUpdate[];
};

type StoredSnapshot = {
  role: string;
  gpParty: string;
  regulatorParty: string;
  transactions: StoredTransaction[];
  activity: Array<{ transactionId?: string; title: string; updateId: string }>;
};

async function selectRole(page: Page, role: "seller" | "buyer" | "gp" | "regulator") {
  await page.getByLabel("Active demo role").filter({ visible: true }).selectOption(role);
}

async function selectScope(page: Page, label: "Active fund manager" | "Active jurisdiction observer", party: string) {
  await page.getByLabel(label).filter({ visible: true }).selectOption(party);
}

async function createOffer(page: Page, assetId: string, units: number, price: number) {
  await page.goto(`/app/market/${assetId}`);
  const inputs = page.getByRole("spinbutton");
  await inputs.nth(0).fill(String(units));
  await inputs.nth(1).fill(String(price));
  await page.getByRole("button", { name: "Create private offer" }).click();
  await expect(page).toHaveURL(DYNAMIC_TRANSACTION_URL);
  return page.url().split("/").at(-1)!;
}

async function storedSnapshot(page: Page) {
  return page.evaluate<StoredSnapshot | null, string>((storageKey) => {
    const raw = window.localStorage.getItem(storageKey);
    if (!raw) return null;
    return (JSON.parse(raw) as { snapshot: StoredSnapshot }).snapshot;
  }, PRODUCT_STORAGE_KEY);
}

async function storedVersion(page: Page) {
  return page.evaluate<number | null, string>((storageKey) => {
    const raw = window.localStorage.getItem(storageKey);
    if (!raw) return null;
    return (JSON.parse(raw) as { version: number }).version;
  }, PRODUCT_STORAGE_KEY);
}

async function downloadText(download: Download) {
  const path = await download.path();
  if (!path) throw new Error(`Playwright did not expose a path for ${download.suggestedFilename()}.`);
  return readFile(path, "utf8");
}

test("landing page exposes the core product story and working CTAs", async ({ page }) => {
  const consoleErrors: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error") consoleErrors.push(message.text());
  });

  await page.goto("/");
  await expect(page).toHaveTitle(/Solum/);
  await expect(page.getByRole("heading", { level: 1, name: "Solid ground for private markets." })).toBeVisible();
  await expect(page.getByText("Same ledger. Four different realities.")).toBeVisible();

  const primaryCta = page.getByRole("link", { name: "Enter the demo" }).first();
  await expect(primaryCta).toHaveAttribute("href", "/app");

  await page.getByRole("link", { name: "Read the model" }).click();
  await expect(page).toHaveURL(/#how-it-works$/);
  await expect(page.getByRole("heading", { name: "How it works" })).toBeInViewport();
  expect(consoleErrors).toEqual([]);
});

test("landing CTA opens a coherent role-aware product workspace", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("link", { name: "Enter the demo" }).first().click();

  await expect(page).toHaveURL(/\/app$/);
  await expect(page.getByRole("heading", { level: 1, name: "Liquidity, without exposure." })).toBeVisible();
  await expect(page.getByText("Closed simulation", { exact: true })).toBeVisible();

  const productNavigation = page.getByRole("navigation", { name: "Product navigation" });
  for (const label of ["Overview", "Market", "Portfolio", "Settlements", "Compliance", "Activity", "Canton proof"]) {
    await expect(productNavigation.getByRole("link", { name: new RegExp(label) })).toBeVisible();
  }

  await productNavigation.getByRole("link", { name: "Market" }).click();
  await expect(page).toHaveURL(/\/app\/market$/);
  await expect(page.getByRole("heading", { level: 1, name: "Private market" })).toBeVisible();
});

test("product role switch changes the workspace and persists", async ({ page }) => {
  await page.goto("/app");
  const roleSelect = page.getByLabel("Active demo role").filter({ visible: true });
  await roleSelect.selectOption("buyer");
  await expect(page.getByRole("heading", { level: 1, name: "Private access, with clean settlement." })).toBeVisible();
  await expect.poll(() => storedVersion(page)).toBe(3);

  await page.reload();
  await expect(page.getByRole("heading", { level: 1, name: "Private access, with clean settlement." })).toBeVisible();
  await expect(page.getByLabel("Active demo role").filter({ visible: true })).toHaveValue("buyer");

  page.once("dialog", async (dialog) => {
    expect(dialog.message()).toContain("Reset every simulated transaction");
    await dialog.accept();
  });
  await page.getByRole("button", { name: "Reset" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Liquidity, without exposure." })).toBeVisible();
});

test("corrupt persisted product state is discarded in favor of the safe seed", async ({ page }) => {
  await page.addInitScript(([storageKey, invalidState]) => {
    window.localStorage.setItem(storageKey, invalidState);
  }, [PRODUCT_STORAGE_KEY, '{"version":3,"snapshot":{"role":"regulator","transactions":"tampered"}}'] as const);

  await page.goto("/app");
  await expect(page.getByText("Stored workspace data was invalid, so the safe seeded state was restored.", { exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { level: 1, name: "Liquidity, without exposure." })).toBeVisible();
  await expect(page.getByLabel("Active demo role").filter({ visible: true })).toHaveValue("seller");
  await expect.poll(async () => (await storedSnapshot(page))?.transactions.length).toBe(3);
});

test("private market search and filters return real opportunity states", async ({ page }) => {
  await page.goto("/app/market");
  await expect(page.getByText("Showing 6 of 6 funds")).toBeVisible();

  await page.getByRole("searchbox", { name: "Search opportunities" }).fill("Northstar");
  await expect(page.getByText("Showing 1 of 6 funds")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Northstar Infrastructure II" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Growth Equity Fund I" })).toBeHidden();

  await page.getByRole("searchbox", { name: "Search opportunities" }).fill("does-not-exist");
  await expect(page.getByRole("heading", { name: "No routed opportunities match" })).toBeVisible();
  await page.getByRole("button", { name: "Clear filters" }).click();
  await expect(page.getByText("Showing 6 of 6 funds")).toBeVisible();

  await page.goto("/app/market/not-a-real-asset");
  await expect(page.getByRole("heading", { name: /not found/i })).toBeVisible();
});

test("fund-manager and regulator queues are scoped to the exact selected party", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/app/transactions");
  await selectRole(page, "gp");
  await page.getByRole("button", { name: /^All/ }).click();

  await expect(page.getByText("SLM-24018", { exact: true })).toBeVisible();
  await expect(page.getByText("SLM-23891", { exact: true })).toBeHidden();
  await expect(page.getByText("SLM-23742", { exact: true })).toBeHidden();

  await selectScope(page, "Active fund manager", "#Juniper-Climate-GP");
  await expect(page.getByText("SLM-23891", { exact: true })).toBeVisible();
  await expect(page.getByText("SLM-24018", { exact: true })).toBeHidden();

  await selectScope(page, "Active fund manager", "#Blackridge-Credit-GP");
  await expect(page.getByText("SLM-23742", { exact: true })).toBeVisible();
  await expect(page.getByText("Closed · Rejected", { exact: true })).toBeVisible();
  await expect(page.getByText("SLM-23891", { exact: true })).toBeHidden();

  await selectRole(page, "regulator");
  await expect(page.getByText("SLM-24018", { exact: true })).toBeHidden();
  await expect(page.getByText("SLM-23891", { exact: true })).toBeHidden();
  await selectScope(page, "Active jurisdiction observer", "#UK-FCA-Observer");
  await expect(page.getByText("SLM-23891", { exact: true })).toBeVisible();
  await expect(page.getByText("SLM-24018", { exact: true })).toBeHidden();
  await selectScope(page, "Active jurisdiction observer", "#EU-LU-Observer");
  await expect(page.getByText("SLM-23891", { exact: true })).toBeHidden();
  await expect(page.getByText("SLM-23742", { exact: true })).toBeHidden();
});

test("seller cannot create fund units for an asset it does not own", async ({ page }) => {
  await page.goto("/app/market/european-credit-opportunities-iv");

  await expect(page.getByText("No seller position", { exact: true })).toBeVisible();
  await expect(page.getByText(/does not own this fund interest/)).toBeVisible();
  await expect(page.getByText("0 available for invitation", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Create private offer" })).toBeDisabled();
});

test("offer pricing rejects excess precision and previews the exact committed amount", async ({ page }) => {
  await page.goto("/app/market/growth-equity-fund-i");
  const inputs = page.getByRole("spinbutton");
  await inputs.nth(0).fill("2500");
  await inputs.nth(1).fill("1.45006");
  await expect(page.getByText("Total consideration").locator("..").getByText("—", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Create private offer" }).click();
  await expect(page.locator("#offer-error")).toHaveText("Enter a price of at least 0.0001 cETH with no more than four decimal places.");
  await expect(page).toHaveURL(/growth-equity-fund-i$/);

  await inputs.nth(1).fill("0.00005");
  await page.getByRole("button", { name: "Create private offer" }).click();
  await expect(page.locator("#offer-error")).toHaveText("Enter a price of at least 0.0001 cETH with no more than four decimal places.");

  await inputs.nth(1).fill("1.005");
  await expect(page.getByText("2,512.50 cETH", { exact: true })).toBeVisible();

  await inputs.nth(1).fill("1.4501");
  await expect(page.getByText("3,625.25 cETH", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Create private offer" }).click();
  await expect(page).toHaveURL(DYNAMIC_TRANSACTION_URL);
  const transactionId = page.url().split("/").at(-1)!;
  const committed = (await storedSnapshot(page))!.transactions.find((transaction) => transaction.id === transactionId)!;
  expect(committed.pricePerUnitScaled).toBe(14_501);
  await expect(page.getByText("3,625.25 cETH", { exact: true })).toBeVisible();
});

test("open offers reserve invitation inventory and cancellation releases it", async ({ page }) => {
  const transactionId = await createOffer(page, "growth-equity-fund-i", 20_000, 1.45);

  await page.goto("/app/market/growth-equity-fund-i");
  await expect(page.getByText("0 available for invitation", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Create private offer" })).toBeDisabled();

  await page.goto(`/app/transactions/${transactionId}`);
  await page.getByRole("button", { name: "Cancel offer" }).click();
  await expect(page.locator(".product-status-badge").first()).toHaveText("Cancelled");
  await expect(page.getByRole("region", { name: "Committed updates" }).getByText("Private offer cancelled", { exact: true })).toBeVisible();

  const cancelled = (await storedSnapshot(page))!.transactions.find((transaction) => transaction.id === transactionId)!;
  expect(cancelled.state).toBe("cancelled");
  expect(cancelled.cancelledAt).toBeTruthy();
  expect(cancelled.updates.at(-1)).toMatchObject({ kind: "offer_cancelled", stepIndex: null });

  await page.goto("/app/market/growth-equity-fund-i");
  await expect(page.getByText("20,000 available for invitation", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Create private offer" })).toBeEnabled();
});

test("cETH reservation can be cancelled only by Seller request and Buyer countersignature", async ({ page }) => {
  const transactionId = await createOffer(page, "growth-equity-fund-i", 2_500, 1.45);

  await page.getByRole("button", { name: "Switch to Buyer" }).click();
  await page.getByRole("button", { name: "Reserve cETH" }).click();
  await expect(page.getByText("2/5", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Countersign & cancel" })).toHaveCount(0);

  const afterReservation = (await storedSnapshot(page))!.transactions.find((transaction) => transaction.id === transactionId)!;
  expect(afterReservation).toMatchObject({ progress: 2, state: "funds_reserved" });
  expect(afterReservation.updates).toHaveLength(2);
  expect(afterReservation.cancellationRequestedAt).toBeUndefined();

  await selectRole(page, "seller");
  await page.getByRole("button", { name: "Request joint cancellation" }).click();
  await expect(page.getByText("Seller cancellation intent recorded. Switch to Buyer to countersign the joint ledger command.", { exact: true })).toBeVisible();

  const afterSellerRequest = (await storedSnapshot(page))!.transactions.find((transaction) => transaction.id === transactionId)!;
  expect(afterSellerRequest.state).toBe("funds_reserved");
  expect(afterSellerRequest.cancellationRequestedAt).toBeTruthy();
  expect(afterSellerRequest.updates).toEqual(afterReservation.updates);

  await page.getByRole("button", { name: "Switch to Buyer to countersign" }).click();
  await page.getByRole("button", { name: "Countersign & cancel" }).click();
  await expect(page.locator(".product-status-badge").first()).toHaveText("Cancelled");
  await expect(page.getByText("Joint cancellation committed. Seller units and buyer cETH were released.", { exact: true })).toBeVisible();

  const cancelled = (await storedSnapshot(page))!.transactions.find((transaction) => transaction.id === transactionId)!;
  expect(cancelled.state).toBe("cancelled");
  expect(cancelled.cancellationMode).toBe("joint");
  expect(cancelled.cancelledAt).toBeTruthy();
  expect(cancelled.updates).toHaveLength(3);
  expect(cancelled.updates.at(-1)).toMatchObject({ kind: "offer_cancelled", actor: "Seller + Buyer", stepIndex: null });

  await page.goto("/app");
  await expect(page.getByText("56,875.00 cETH", { exact: true })).toBeVisible();
  await selectRole(page, "seller");
  await page.goto("/app/market/growth-equity-fund-i");
  await expect(page.getByText("20,000 available for invitation", { exact: true })).toBeVisible();
});

test("buyer cannot reserve more cETH than its participant balance", async ({ page }) => {
  await createOffer(page, "climate-ventures-2022", 20_000, 3);
  await page.getByRole("button", { name: "Switch to Buyer" }).click();
  await page.getByRole("button", { name: "Reserve cETH" }).click();

  await expect(page.getByText("The buyer has insufficient available cETH for this reservation.", { exact: true })).toBeVisible();
  await expect(page.getByText("1/5", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Reserve cETH" })).toBeEnabled();
});

test("rapid submission creates one offer and generated transaction IDs stay unique", async ({ page }) => {
  await page.goto("/app/market/growth-equity-fund-i");
  const inputs = page.getByRole("spinbutton");
  await inputs.nth(0).fill("2500");
  await inputs.nth(1).fill("1.45");
  await page.getByRole("button", { name: "Create private offer" }).evaluate((button: HTMLButtonElement) => {
    button.click();
    button.click();
  });
  await expect(page).toHaveURL(DYNAMIC_TRANSACTION_URL);
  const firstId = page.url().split("/").at(-1)!;

  await page.getByRole("button", { name: "Switch to Buyer" }).click();
  await page.getByRole("button", { name: "Reserve cETH" }).evaluate((button: HTMLButtonElement) => {
    button.click();
    button.click();
  });
  await expect(page.getByText("2/5", { exact: true })).toBeVisible();
  const afterReserve = (await storedSnapshot(page))!.transactions.find((transaction) => transaction.id === firstId)!;
  expect(afterReserve.updates.filter((update) => update.kind === "funds_reserved")).toHaveLength(1);

  await selectRole(page, "seller");
  const secondId = await createOffer(page, "growth-equity-fund-i", 2_500, 1.45);
  expect(secondId).not.toBe(firstId);

  await expect.poll(async () => (await storedSnapshot(page))?.transactions.length).toBe(5);
  const snapshot = await storedSnapshot(page);
  const generated = snapshot!.transactions.filter((transaction) => !["SLM-24018", "SLM-23891", "SLM-23742"].includes(transaction.id));
  expect(generated).toHaveLength(2);
  expect(new Set(generated.map((transaction) => transaction.id)).size).toBe(2);
});

test("simultaneous commands in two tabs cannot over-reserve or overwrite workspace state", async ({ context, page }) => {
  const secondPage = await context.newPage();
  await Promise.all([
    page.goto("/app/market/growth-equity-fund-i"),
    secondPage.goto("/app/market/growth-equity-fund-i"),
  ]);

  for (const tab of [page, secondPage]) {
    const inputs = tab.getByRole("spinbutton");
    await inputs.nth(0).fill("20000");
    await inputs.nth(1).fill("1.45");
  }

  await Promise.all([
    page.getByRole("button", { name: "Create private offer" }).click(),
    secondPage.getByRole("button", { name: "Create private offer" }).click(),
  ]);

  await expect.poll(() => [page.url(), secondPage.url()].filter((url) => DYNAMIC_TRANSACTION_URL.test(url)).length).toBe(1);
  await expect.poll(async () => {
    const current = await storedSnapshot(page);
    return current?.transactions.filter((transaction) => !["SLM-24018", "SLM-23891", "SLM-23742"].includes(transaction.id)).length;
  }).toBe(1);

  const losingPage = DYNAMIC_TRANSACTION_URL.test(page.url()) ? secondPage : page;
  await expect(losingPage.locator("#offer-error")).toContainText(/another browser tab|already committing/i);
  await losingPage.reload();
  await expect(losingPage.getByText("0 available for invitation", { exact: true })).toBeVisible();
});

test("directed offer drives the complete cross-view settlement product", async ({ page }) => {
  await page.goto("/app/market/growth-equity-fund-i");
  await expect(page.getByRole("heading", { level: 1, name: "Growth Equity Fund I" })).toBeVisible();

  const numberInputs = page.getByRole("spinbutton");
  await numberInputs.nth(0).fill("3000");
  await numberInputs.nth(1).fill("1.45");
  await expect(page.getByText("4,350.00 cETH", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Create private offer" }).click();

  await expect(page).toHaveURL(DYNAMIC_TRANSACTION_URL);
  const transactionUrl = page.url();
  const transactionId = transactionUrl.split("/").at(-1)!;
  await expect(page.getByText("1/5", { exact: true })).toBeVisible();

  await page.getByRole("button", { name: "Switch to Buyer" }).click();
  await page.getByRole("button", { name: "Reserve cETH" }).click();
  await expect(page.getByText("2/5", { exact: true })).toBeVisible({ timeout: 3_000 });

  await page.getByRole("button", { name: "Accept & request consent" }).click();
  await expect(page.getByText("3/5", { exact: true })).toBeVisible({ timeout: 3_000 });
  const consentRequested = (await storedSnapshot(page))!.transactions.find((transaction) => transaction.id === transactionId)!;
  expect(consentRequested.updates.at(-1)).toMatchObject({ kind: "consent_requested", actor: "Buyer", stepIndex: 2 });

  await page.getByRole("button", { name: "Switch to GP" }).click();
  await page.getByRole("button", { name: "Approve transfer" }).click();
  await expect(page.getByText("4/5", { exact: true })).toBeVisible({ timeout: 3_000 });

  await page.getByRole("button", { name: "Request operator settlement" }).click();
  await expect(page.getByText("Committed", { exact: true })).toBeVisible({ timeout: 3_000 });
  await expect(page.getByText("5/5", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Run privacy test harness" })).toBeVisible();

  const beforePrivacyTest = (await storedSnapshot(page))!.transactions.find((transaction) => transaction.id === transactionId)!;
  expect(beforePrivacyTest).toMatchObject({ progress: 5, state: "settled" });
  expect(beforePrivacyTest.settledAt).toBeTruthy();
  expect(beforePrivacyTest.verifiedAt).toBeUndefined();
  expect(beforePrivacyTest.verificationId).toBeUndefined();
  expect(beforePrivacyTest.updates).toHaveLength(5);
  expect(beforePrivacyTest.updates.at(-1)).toMatchObject({ kind: "atomic_settlement", actor: "Solum operator", stepIndex: 4 });

  const activityCountBeforePrivacyTest = (await storedSnapshot(page))!.activity.length;
  await page.getByRole("button", { name: "Run privacy test harness" }).click();
  await expect(page.getByRole("heading", { name: "Privacy proof complete" })).toBeVisible({ timeout: 3_000 });
  const afterPrivacyTest = (await storedSnapshot(page))!.transactions.find((transaction) => transaction.id === transactionId)!;
  expect(afterPrivacyTest.verifiedAt).toBeTruthy();
  expect(afterPrivacyTest.verificationId).toMatch(/^qry_/);
  expect(afterPrivacyTest.updates).toEqual(beforePrivacyTest.updates);
  expect((await storedSnapshot(page))!.activity).toHaveLength(activityCountBeforePrivacyTest);

  await page.getByRole("button", { name: /Uninvolved LP/ }).click();
  await expect(page.getByText("no contracts found", { exact: true })).toBeVisible();
  await expect(page.getByText(/Nothing is blurred, locked, or redacted/)).toBeVisible();
  const matrixControl = page.getByRole("button", { name: "Matrix", pressed: false });
  await matrixControl.click();
  await expect(page.getByRole("button", { name: "Matrix", pressed: true })).toBeVisible();
  await expect(page.getByRole("table", { name: "Contract visibility by transaction participant" })).toBeVisible();

  await page.reload();
  await expect(page.getByRole("heading", { name: "Privacy proof complete" })).toBeVisible();

  await selectRole(page, "buyer");
  await page.goto("/app/portfolio");
  const purchasedPosition = page.locator("article").filter({ hasText: "Growth Equity Fund I" });
  await expect(purchasedPosition).toContainText("3,000");

  await page.goto("/app/activity");
  const settlementActivity = page.getByRole("listitem").filter({ hasText: transactionId }).filter({ hasText: "Atomic DvP committed" });
  await expect(settlementActivity).toHaveCount(1);
  await expect(page.getByText("Privacy scope verified", { exact: true })).toHaveCount(0);

  await selectRole(page, "seller");
  await page.goto("/app/market/growth-equity-fund-i");
  await expect(page.getByText("17,000 available for invitation", { exact: true })).toBeVisible();

  await page.goto(transactionUrl);
  await expect(page.getByRole("heading", { name: "Privacy proof complete" })).toBeVisible();
});

test("regulator receives only the exact price-free settlement receipt", async ({ page }) => {
  await page.goto("/app/transactions/SLM-24018");
  await page.getByRole("button", { name: "Switch to GP" }).click();
  await page.getByRole("button", { name: "Approve transfer" }).click();
  await page.getByRole("button", { name: "Request operator settlement" }).click();
  await expect(page.getByText("5/5", { exact: true })).toBeVisible();

  const settled = (await storedSnapshot(page))!.transactions.find((transaction) => transaction.id === "SLM-24018")!;
  expect(settled.consentRef).toBeTruthy();
  await selectRole(page, "regulator");

  const main = page.locator("main");
  await expect(main.getByText("Growth Equity Fund I", { exact: true })).toHaveCount(0);
  await expect(main.getByText("1.4500 cETH", { exact: true })).toHaveCount(0);
  await expect(main.getByText("18,125.00 cETH", { exact: true })).toHaveCount(0);
  await expect(main.getByText(settled.consentRef!, { exact: true })).toHaveCount(0);
  await expect(main.getByText("SettlementRecord", { exact: true })).toHaveCount(0);

  const receipt = main.locator("article").filter({ hasText: "RegulatorSettlementReceipt" });
  await expect(receipt).toHaveCount(1);
  await expect(receipt.getByText("RegulatorSettlementReceipt", { exact: true })).toBeVisible();
  for (const field of ["jurisdiction", "role", "parties", "asset_class", "units", "trade_ref", "settled_at", "status"]) {
    await expect(receipt.getByText(field, { exact: true })).toBeVisible();
  }
  for (const forbiddenField of ["fund", "price", "total_price", "amount", "consent_ref"]) {
    await expect(receipt.getByText(forbiddenField, { exact: true })).toHaveCount(0);
  }
  await expect(receipt.getByText("US-CA", { exact: true })).toBeVisible();
  await expect(receipt.getByText("Observer", { exact: true })).toBeVisible();
  await expect(receipt.getByText("Private Equity", { exact: true })).toBeVisible();
});

test("GP can decide a pending consent directly from compliance", async ({ page }) => {
  await page.goto("/app/compliance");
  await selectRole(page, "gp");

  const consent = page.locator("article").filter({ hasText: "SLM-24018" });
  await expect(consent).toContainText("Growth Equity Fund I");
  await consent.getByRole("button", { name: "Approve" }).click();
  await expect(page.getByRole("heading", { name: "Consent queue clear" })).toBeVisible({ timeout: 3_000 });
  await expect(page.getByRole("status")).toContainText("GP consent recorded");

  await selectRole(page, "regulator");
  await expect(page.getByRole("heading", { name: "Jurisdiction-scoped records" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "No scoped records" })).toBeVisible();
  await expect(page.getByText("SLM-24018", { exact: true })).toBeHidden();
});

test("GP rejection records terminal history and releases both sides' reservations", async ({ page }) => {
  await page.goto("/app/transactions/SLM-24018");
  await page.getByRole("button", { name: "Switch to GP" }).click();
  const rejectButton = page.getByRole("button", { name: "Reject transfer" });
  await expect(rejectButton).toBeDisabled();
  await page.getByLabel("Rejection reason").fill("Buyer eligibility expired before manager approval");
  await expect(rejectButton).toBeEnabled();
  await rejectButton.click();

  await expect(page.locator(".product-status-badge").first()).toHaveText("Rejected");
  await expect(page.getByText("Transfer rejected by GP", { exact: true })).toBeVisible();
  await expect(page.getByText("Reason · Buyer eligibility expired before manager approval", { exact: true })).toBeVisible();
  const snapshot = await storedSnapshot(page);
  const rejected = snapshot!.transactions.find((transaction) => transaction.id === "SLM-24018")!;
  expect(rejected.state).toBe("rejected");
  expect(rejected.decidedAt).toBeTruthy();
  expect(rejected.rejectionReason).toBe("Buyer eligibility expired before manager approval");
  expect(rejected.updates.at(-1)).toMatchObject({ kind: "consent_rejected", stepIndex: null });
  expect(snapshot!.activity[0]).toMatchObject({ transactionId: "SLM-24018", title: "Transfer rejected by GP" });

  await page.goto("/app/activity");
  await expect(page.getByText("Transfer rejected by GP", { exact: true })).toBeVisible();
  await selectRole(page, "buyer");
  await page.goto("/app");
  await expect(page.getByText("75,000.00 cETH", { exact: true })).toBeVisible();

  await selectRole(page, "seller");
  await page.goto("/app/market/growth-equity-fund-i");
  await expect(page.getByText("32,500 available for invitation", { exact: true })).toBeVisible();
});

test("a settled but unverified transfer remains in the actionable queue", async ({ page }) => {
  await page.goto("/app/transactions/SLM-24018");
  await page.getByRole("button", { name: "Switch to GP" }).click();
  await page.getByRole("button", { name: "Approve transfer" }).click();
  await page.getByRole("button", { name: "Request operator settlement" }).click();
  await expect(page.getByText("5/5", { exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Atomic settlement committed" })).toBeVisible();
  const unverified = (await storedSnapshot(page))!.transactions.find((transaction) => transaction.id === "SLM-24018")!;
  expect(unverified.updates).toHaveLength(5);
  expect(unverified.verifiedAt).toBeUndefined();

  await page.goto("/app/transactions");
  await expect(page.getByRole("button", { name: /^Active/, pressed: true })).toBeVisible();
  await expect(page.getByText("SLM-24018", { exact: true })).toBeVisible();
  await expect(page.getByText("Test harness · privacy verification pending", { exact: true })).toBeVisible();

  await page.getByRole("button", { name: /^Settled/ }).click();
  await expect(page.getByRole("button", { name: /^Settled/, pressed: true })).toBeVisible();
  await expect(page.getByText("SLM-24018", { exact: true })).toBeVisible();
  await page.getByRole("link", { name: "Open transaction SLM-24018" }).click();
  await page.getByRole("button", { name: "Run privacy test harness" }).click();
  await expect(page.getByRole("heading", { name: "Privacy proof complete" })).toBeVisible();

  await page.goto("/app/transactions");
  await expect(page.getByRole("button", { name: /^Active/, pressed: true })).toBeVisible();
  await expect(page.getByText("SLM-24018", { exact: true })).toBeHidden();
});

test("portfolio and activity exports contain only the selected participant scope", async ({ page }) => {
  await page.goto("/app/portfolio");
  const csvDownloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export CSV" }).click();
  const csvDownload = await csvDownloadPromise;
  expect(csvDownload.suggestedFilename()).toBe("solum-seller-portfolio.csv");
  const sellerCsv = await downloadText(csvDownload);
  expect(sellerCsv).toContain("participant,party,asset,manager,units,locked_units,available_units");
  expect(sellerCsv).toContain("Northshore Endowment,#Party-A,Growth Equity Fund I");
  expect(sellerCsv).toContain(",48000,12500,35500,");
  expect(sellerCsv).toContain("Northstar Infrastructure II");
  expect(sellerCsv).not.toContain("European Credit Opportunities IV");

  await selectRole(page, "buyer");
  const buyerCsvPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export CSV" }).click();
  const buyerCsvDownload = await buyerCsvPromise;
  expect(buyerCsvDownload.suggestedFilename()).toBe("solum-buyer-portfolio.csv");
  const buyerCsv = await downloadText(buyerCsvDownload);
  expect(buyerCsv).toContain("Alpine Institutional,#Party-B,European Credit Opportunities IV");
  expect(buyerCsv).toContain("Secondaries Continuation I");
  expect(buyerCsv).not.toContain("Growth Equity Fund I");

  await page.goto("/app/activity");
  await selectRole(page, "regulator");
  const jsonDownloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download JSON" }).click();
  const jsonDownload = await jsonDownloadPromise;
  expect(jsonDownload.suggestedFilename()).toBe("solum-regulator-activity.json");
  const usExport = JSON.parse(await downloadText(jsonDownload)) as { participant: { party: string }; count: number; events: Array<{ transactionId?: string }> };
  expect(usExport.participant.party).toBe("#US-CA-Observer");
  expect(usExport.count).toBe(0);
  expect(usExport.events).toEqual([]);

  await selectScope(page, "Active jurisdiction observer", "#UK-FCA-Observer");
  const ukJsonPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download JSON" }).click();
  const ukExport = JSON.parse(await downloadText(await ukJsonPromise)) as {
    participant: { party: string };
    count: number;
    events: Array<{ transactionId?: string; actor: string; title: string; detail: string }>;
  };
  expect(ukExport.participant.party).toBe("#UK-FCA-Observer");
  expect(ukExport.count).toBe(1);
  expect(ukExport.events.map((event) => event.transactionId)).toEqual(["SLM-23891"]);
  expect(ukExport.events[0]).toMatchObject({ actor: "Canton", title: "Scoped settlement receipt created" });
  expect(ukExport.events[0].detail).toBe("UK-FCA · Venture Capital · 8,000 units · scoped observer receipt");
  expect(JSON.stringify(ukExport.events)).not.toContain("Climate Ventures 2022");
});

test("mobile landing navigation opens, closes, and supports Escape", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 900 });
  await page.goto("/");

  const openButton = page.getByRole("button", { name: "Open navigation menu" });
  await openButton.click();
  await expect(page.getByRole("navigation", { name: "Mobile navigation" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Close navigation menu" })).toHaveAttribute("aria-expanded", "true");

  await page.keyboard.press("Escape");
  await expect(page.getByRole("navigation", { name: "Mobile navigation" })).toBeHidden();
  await expect(openButton).toBeFocused();
});

test("the primary landing and product CTAs remain visible at 1024px", async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  await page.goto("/");
  const headerCta = page.locator("header").getByRole("link", { name: "Enter demo" });
  await expect(headerCta).toBeVisible();
  const headerBox = await headerCta.boundingBox();
  expect(headerBox).not.toBeNull();
  expect(headerBox!.x + headerBox!.width).toBeLessThanOrEqual(1024);

  await page.goto("/app/transactions");
  await expect(page.getByRole("link", { name: "New private offer" })).toBeVisible();
});

test("mobile product navigation reaches every primary view", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 900 });
  await page.goto("/app");
  const mobileNavigation = page.getByRole("navigation", { name: "Mobile product navigation" });
  await expect(mobileNavigation).toBeVisible();

  for (const [label, path] of [["Market", "/app/market"], ["Portfolio", "/app/portfolio"], ["Settle", "/app/transactions"], ["Policy", "/app/compliance"], ["Activity", "/app/activity"], ["Canton", "/app/canton"]] as const) {
    await mobileNavigation.getByRole("link", { name: label }).click();
    await expect(page).toHaveURL(new RegExp(`${path}$`));
  }
});

test("Canton proof fails closed when its server-side harness is disabled", async ({ page }) => {
  await page.goto("/app/canton");
  await expect(page.getByRole("heading", { level: 1, name: "Canton proof" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "No ledger claims without a ledger." })).toBeVisible();
  await expect(page.getByText(/never fabricates Canton receipts/)).toBeVisible();

  const responses = await page.evaluate(async () => {
    const unprotected = await fetch("/api/canton", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "reset" }),
    });
    const protectedButDisabled = await fetch("/api/canton", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Solum-Command": "1" },
      body: JSON.stringify({ action: "reset" }),
    });
    return [unprotected.status, protectedButDisabled.status];
  });
  expect(responses).toEqual([403, 503]);
});

test("focused mobile product actions scroll above the fixed navigation", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 760 });
  await page.goto("/app/portfolio");
  const finalAction = page.getByRole("link", { name: "Create offer" }).last();
  await finalAction.focus();
  await finalAction.evaluate((element) => element.scrollIntoView({ block: "end" }));
  await expect.poll(async () => {
    const actionBox = await finalAction.boundingBox();
    const navigationBox = await page.getByRole("navigation", { name: "Mobile product navigation" }).boundingBox();
    return Boolean(actionBox && navigationBox && actionBox.y + actionBox.height <= navigationBox.y - 1);
  }).toBe(true);
  await expect(finalAction).toBeFocused();
});

test("unknown product routes use the branded 404 while dynamic transaction misses resolve client-side", async ({ page }) => {
  await page.goto("/app/market/not-a-real-asset");
  await expect(page.getByText("404 · Participant query", { exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "This private record was not found." })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Product navigation" })).toBeVisible();

  await page.goto("/app/not-a-real-product-view");
  await expect(page.getByRole("heading", { name: "This private record was not found." })).toBeVisible();

  const missingTransaction = await page.goto("/app/transactions/SLM-DOES-NOT-EXIST");
  expect(missingTransaction?.status()).toBe(200);
  await expect(page.getByRole("heading", { name: "Transaction not found" })).toBeVisible();
  await expect(page.getByText(/never delivered to this browser/)).toBeVisible();
  await expect(page.getByRole("link", { name: "Back to settlements" })).toHaveAttribute("href", "/app/transactions");
});

const responsiveRoutes = [
  "/",
  "/app",
  "/app/market",
  "/app/market/growth-equity-fund-i",
  "/app/portfolio",
  "/app/transactions",
  "/app/transactions/SLM-24018",
  "/app/compliance",
  "/app/activity",
  "/app/canton",
];

test("all primary routes hydrate without browser runtime errors", async ({ page }) => {
  const errors: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(`console: ${message.text()}`);
  });
  page.on("pageerror", (error) => errors.push(`page: ${error.message}`));

  for (const path of responsiveRoutes) {
    await page.goto(path);
    await expect(page.locator("main")).toBeVisible();
  }

  expect(errors).toEqual([]);
});

for (const width of [375, 768, 1024, 1440]) {
  test(`all product views avoid document overflow at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    for (const path of responsiveRoutes) {
      await page.goto(path);
      const dimensions = await page.evaluate(() => ({ clientWidth: document.documentElement.clientWidth, scrollWidth: document.documentElement.scrollWidth }));
      expect(dimensions.scrollWidth, `${path} overflowed at ${width}px`).toBeLessThanOrEqual(dimensions.clientWidth);
    }
  });
}

for (const path of ["/", "/app", "/app/market", "/app/market/growth-equity-fund-i", "/app/portfolio", "/app/transactions", "/app/transactions/SLM-24018", "/app/compliance", "/app/activity", "/app/canton"]) {
  test(`${path} has no automated WCAG A/AA violations`, async ({ page }) => {
    await page.goto(path);
    const results = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
      .analyze();
    expect(results.violations).toEqual([]);
  });
}
