"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, ArrowRight, Check, EyeOff, ShieldCheck, UserRoundCheck } from "lucide-react";
import { AssetVisual } from "@/components/product/asset-visual";
import { useProduct } from "@/components/product/product-provider";
import { formatCeth, formatCethScaled, formatUnits, getOpportunity, normalizePriceScaled, PRICE_SCALE, SEED_HOLDINGS } from "@/lib/product";

export function AssetDetailView({ assetId, sellIntent = false }: { assetId: string; sellIntent?: boolean }) {
  const opportunity = getOpportunity(assetId);
  const router = useRouter();
  const { role, setRole, createPrivateOffer, availableUnitsFor, invitationCapacityFor, transferableUnitsFor, busyTransactionId } = useProduct();
  const [unitsInput, setUnitsInput] = useState(() => String(opportunity?.minimumUnits ?? ""));
  const [priceInput, setPriceInput] = useState(() => String(opportunity?.pricePerUnit ?? ""));
  const [error, setError] = useState("");

  const available = opportunity ? availableUnitsFor(opportunity.id) : 0;
  const invitationCapacity = opportunity ? invitationCapacityFor(opportunity.id) : 0;
  const transferable = opportunity ? transferableUnitsFor(opportunity.id) : 0;
  const sellerHasPosition = opportunity ? SEED_HOLDINGS.some((holding) => holding.owner === "seller" && holding.assetId === opportunity.id) : false;
  const units = unitsInput.trim() ? Number(unitsInput) : Number.NaN;
  const price = priceInput.trim() ? Number(priceInput) : Number.NaN;
  const priceScaled = normalizePriceScaled(price);
  const normalizedPrice = priceScaled ? priceScaled / PRICE_SCALE : Number.NaN;
  const considerationScaled = priceScaled && Number.isSafeInteger(units) && units > 0 && Number.isSafeInteger(units * priceScaled)
    ? units * priceScaled
    : null;

  if (!opportunity) return null;

  const selectedOpportunity = opportunity;
  const discount = ((opportunity.navPerUnit - normalizedPrice) / opportunity.navPerUnit) * 100;
  const isSubmitting = busyTransactionId !== null;

  async function submitOffer(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    if (role !== "seller") {
      setError("Switch to the Seller participant before creating a directed offer.");
      return;
    }
    if (!Number.isSafeInteger(units) || units < selectedOpportunity.minimumUnits) {
      setError(`Enter a whole-unit amount of at least ${formatUnits(selectedOpportunity.minimumUnits)} units.`);
      return;
    }
    if (units > available) {
      setError(`Only ${formatUnits(available)} units remain available for this invitation.`);
      return;
    }
    if (!priceScaled) {
      setError("Enter a price of at least 0.0001 cETH with no more than four decimal places.");
      return;
    }
    if (!Number.isSafeInteger(units * priceScaled)) {
      setError("The total consideration exceeds the demo's exact arithmetic range.");
      return;
    }

    try {
      const transactionId = await createPrivateOffer({ assetId: selectedOpportunity.id, units, pricePerUnit: price });
      router.push(`/app/transactions/${transactionId}`);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "The private offer could not be created.");
    }
  }

  return (
    <div className="space-y-7">
      <Link href="/app/market" className="inline-flex items-center gap-2 text-[11px] text-[var(--foreground-muted)] transition-colors hover:text-[var(--foreground)] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--accent-text)]">
        <ArrowLeft aria-hidden="true" className="size-3.5" />
        Back to private market
      </Link>

      <section className="grid overflow-hidden rounded-[26px] border border-white/[0.1] bg-[linear-gradient(145deg,rgba(24,30,32,0.94),rgba(14,19,21,0.86))] xl:grid-cols-[minmax(0,1.3fr)_minmax(360px,0.7fr)]">
        <div className="min-w-0 p-4 sm:p-6 xl:p-8">
          <AssetVisual opportunity={opportunity} />
          <div className="mt-7 flex flex-wrap items-center gap-2 font-mono text-[9px] uppercase tracking-[0.1em] text-[var(--foreground-subtle)]">
            <span>{opportunity.manager}</span>
            <span aria-hidden="true">·</span>
            <span>{opportunity.vintage} vintage</span>
            <span aria-hidden="true">·</span>
            <span>{opportunity.jurisdiction}</span>
          </div>
          <h1 className="mt-3 max-w-3xl text-[clamp(2.5rem,6vw,5.5rem)] leading-[0.94] tracking-[-0.06em] text-[var(--foreground)]">{opportunity.name}</h1>
          <p className="mt-5 max-w-2xl text-[13px] leading-6 text-[var(--foreground-muted)] sm:text-sm">{opportunity.description}</p>

          <div className="mt-8 grid gap-px overflow-hidden rounded-[17px] border border-white/[0.08] bg-white/[0.08] sm:grid-cols-4">
            {[
              ["Strategy", opportunity.strategy],
              ["Geography", opportunity.geography],
              ["Vintage", String(opportunity.vintage)],
              ["Transfer window", opportunity.transferWindow],
            ].map(([label, value]) => (
              <div key={label} className="bg-[#111719] px-4 py-4">
                <p className="font-mono text-[8px] uppercase tracking-[0.1em] text-[var(--foreground-subtle)]">{label}</p>
                <p className="mt-2 text-[11px] leading-4 text-[var(--foreground-muted)]">{value}</p>
              </div>
            ))}
          </div>
        </div>

        <aside className="border-t border-white/[0.08] bg-black/[0.12] p-5 sm:p-7 xl:border-l xl:border-t-0" aria-labelledby="offer-builder-title">
          <p className="font-mono text-[9px] uppercase tracking-[0.12em] text-[var(--accent-text)]">{sellIntent ? "Portfolio liquidity instruction" : "Bilateral terms"}</p>
          <h2 id="offer-builder-title" className="mt-2 text-[22px] tracking-[-0.03em] text-[var(--foreground)]">Create a directed offer</h2>
          <p className="mt-2 text-[11px] leading-5 text-[var(--foreground-muted)]">#Party-B is the only buyer receiving the terms. The assigned GP and simulated Solum operator remain workflow stakeholders; no listing is published.</p>

          {role !== "seller" && (
            <div className="mt-5 rounded-[15px] border border-[rgba(184,212,194,0.16)] bg-[var(--accent-soft)] p-4">
              <p className="text-[12px] font-medium text-[var(--foreground)]">Seller signature required</p>
              <p className="mt-1 text-[10px] leading-4 text-[var(--foreground-muted)]">You are viewing the workspace as {role}. Switch participant lenses to initiate this private offer.</p>
              <button type="button" onClick={() => { setRole("seller"); setError(""); }} className="mt-3 inline-flex items-center gap-2 rounded-full bg-[var(--accent)] px-4 py-2 text-[11px] font-medium text-white transition-colors hover:bg-[var(--accent-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-text)]">
                Switch to Seller
                <ArrowRight aria-hidden="true" className="size-3.5" />
              </button>
            </div>
          )}

          {role === "seller" && !sellerHasPosition && (
            <div className="mt-5 rounded-[15px] border border-[#b89c78]/20 bg-[#b89c78]/10 p-4">
              <p className="text-[12px] font-medium text-[var(--foreground)]">No seller position</p>
              <p className="mt-1 text-[10px] leading-4 text-[var(--foreground-muted)]">Northshore Endowment does not own this fund interest, so the simulation will not create or settle an offer for it.</p>
              <Link href="/app/portfolio" className="mt-3 inline-flex text-[11px] text-[#d4bb9b] hover:underline">Review seller portfolio</Link>
            </div>
          )}

          {role === "seller" && sellerHasPosition && transferable === 0 && (
            <div className="mt-5 rounded-[15px] border border-[#b89c78]/20 bg-[#b89c78]/10 p-4">
              <p className="text-[12px] font-medium text-[var(--foreground)]">Position fully encumbered</p>
              <p className="mt-1 text-[10px] leading-4 text-[var(--foreground-muted)]">Every owned unit is already locked in an active settlement. Cancel or complete an existing transfer before creating another offer.</p>
              <Link href="/app/transactions" className="mt-3 inline-flex text-[11px] text-[#d4bb9b] hover:underline">Review active settlements</Link>
            </div>
          )}

          {role === "seller" && sellerHasPosition && transferable > 0 && invitationCapacity === 0 && (
            <div className="mt-5 rounded-[15px] border border-[#b89c78]/20 bg-[#b89c78]/10 p-4">
              <p className="text-[12px] font-medium text-[var(--foreground)]">Invitation capacity committed</p>
              <p className="mt-1 text-[10px] leading-4 text-[var(--foreground-muted)]">The permitted transfer window is fully allocated to active offers. Owned units remain in the portfolio but cannot back another invitation yet.</p>
              <Link href="/app/transactions" className="mt-3 inline-flex text-[11px] text-[#d4bb9b] hover:underline">Review active settlements</Link>
            </div>
          )}

          <form className="mt-6 space-y-4" onSubmit={submitOffer} noValidate>
            <label className="block">
              <span className="flex items-center justify-between gap-3 text-[10px] text-[var(--foreground-muted)]">
                Units
                <span className="font-mono text-[8px] text-[var(--foreground-subtle)]">{role === "seller" ? `${formatUnits(available)} available for invitation` : "Participant scoped"}</span>
              </span>
              <input
                type="number"
                inputMode="numeric"
                min={opportunity.minimumUnits}
                max={available}
                step="1"
                required
                value={unitsInput}
                onChange={(event) => { setUnitsInput(event.target.value); setError(""); }}
                className="mt-2 h-12 w-full rounded-[13px] border border-white/[0.1] bg-black/15 px-4 font-mono text-[13px] text-[var(--foreground)] outline-none focus:border-[rgba(184,212,194,0.38)] focus:ring-2 focus:ring-[rgba(74,122,99,0.18)]"
                aria-describedby={`minimum-units${error ? " offer-error" : ""}`}
                aria-invalid={Boolean(error)}
                aria-errormessage={error ? "offer-error" : undefined}
              />
              <span id="minimum-units" className="mt-1.5 block font-mono text-[8px] text-[var(--foreground-subtle)]">Minimum {formatUnits(opportunity.minimumUnits)} units</span>
            </label>

            <label className="block">
              <span className="text-[10px] text-[var(--foreground-muted)]">Price per unit (cETH)</span>
              <input
                type="number"
                inputMode="decimal"
                min="0.0001"
                step="0.0001"
                required
                value={priceInput}
                onChange={(event) => { setPriceInput(event.target.value); setError(""); }}
                className="mt-2 h-12 w-full rounded-[13px] border border-white/[0.1] bg-black/15 px-4 font-mono text-[13px] text-[var(--foreground)] outline-none focus:border-[rgba(184,212,194,0.38)] focus:ring-2 focus:ring-[rgba(74,122,99,0.18)]"
                aria-describedby={error ? "offer-error" : undefined}
                aria-invalid={Boolean(error)}
                aria-errormessage={error ? "offer-error" : undefined}
              />
            </label>

            <dl className="space-y-2.5 border-y border-white/[0.08] py-4 text-[10px]">
              <div className="flex items-center justify-between gap-3">
                <dt className="text-[var(--foreground-subtle)]">Reference NAV</dt>
                <dd className="font-mono text-[var(--foreground-muted)]">{formatCeth(opportunity.navPerUnit)}</dd>
              </div>
              <div className="flex items-center justify-between gap-3">
                <dt className="text-[var(--foreground-subtle)]">Discount to NAV</dt>
                <dd className={discount >= 0 ? "font-mono text-[var(--accent-text)]" : "font-mono text-[#d4bb9b]"}>{Number.isFinite(discount) ? `${discount.toFixed(1)}%` : "—"}</dd>
              </div>
              <div className="flex items-center justify-between gap-3">
                <dt className="text-[var(--foreground-subtle)]">Buyer</dt>
                <dd className="font-mono text-[var(--foreground-muted)]">#Party-B</dd>
              </div>
              <div className="flex items-center justify-between gap-3 pt-1">
                <dt className="text-[11px] text-[var(--foreground)]">Total consideration</dt>
                <dd className="font-mono text-[13px] text-[var(--foreground)]">{considerationScaled ? formatCethScaled(considerationScaled) : "—"}</dd>
              </div>
            </dl>

            {error && <p id="offer-error" role="alert" className="rounded-[12px] border border-[#b87878]/20 bg-[#b87878]/10 px-3 py-2.5 text-[10px] leading-4 text-[#ddb9b9]">{error}</p>}

            <button
              type="submit"
              disabled={role !== "seller" || isSubmitting || transferable === 0 || available < opportunity.minimumUnits}
              className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-full bg-[var(--accent)] px-5 text-[12px] font-medium text-white transition-colors hover:bg-[var(--accent-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-text)] disabled:cursor-not-allowed disabled:opacity-45"
            >
              {isSubmitting ? "Submitting directed offer…" : "Create private offer"}
              {!isSubmitting && <ArrowRight aria-hidden="true" className="size-4" />}
            </button>
          </form>
        </aside>
      </section>

      <div className="grid gap-4 xl:grid-cols-[1.15fr_0.85fr]">
        <section className="rounded-[22px] border border-white/[0.09] bg-white/[0.018] p-5 sm:p-6" aria-labelledby="fund-details-title">
          <p className="font-mono text-[9px] uppercase tracking-[0.11em] text-[var(--accent-text)]">Fund underwriting</p>
          <h2 id="fund-details-title" className="mt-2 text-[20px] tracking-[-0.025em] text-[var(--foreground)]">Investment highlights</h2>
          <ul className="mt-5 grid gap-3 sm:grid-cols-3">
            {opportunity.highlights.map((highlight) => (
              <li key={highlight} className="flex gap-3 rounded-[15px] border border-white/[0.07] bg-black/[0.08] p-4 text-[11px] leading-5 text-[var(--foreground-muted)]">
                <span className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full bg-[var(--accent-soft)] text-[var(--accent-text)]"><Check aria-hidden="true" className="size-3" /></span>
                {highlight}
              </li>
            ))}
          </ul>
          <dl className="mt-5 grid grid-cols-2 gap-px overflow-hidden rounded-[15px] border border-white/[0.07] bg-white/[0.07] sm:grid-cols-4">
            <div className="bg-[#101618] p-4"><dt className="font-mono text-[8px] uppercase tracking-[0.1em] text-[var(--foreground-subtle)]">NAV / unit</dt><dd className="mt-2 text-[13px] text-[var(--foreground)]">{formatCeth(opportunity.navPerUnit)}</dd></div>
            <div className="bg-[#101618] p-4"><dt className="font-mono text-[8px] uppercase tracking-[0.1em] text-[var(--foreground-subtle)]">Reference price</dt><dd className="mt-2 text-[13px] text-[var(--foreground)]">{formatCeth(opportunity.pricePerUnit)}</dd></div>
            <div className="bg-[#101618] p-4"><dt className="font-mono text-[8px] uppercase tracking-[0.1em] text-[var(--foreground-subtle)]">Minimum</dt><dd className="mt-2 text-[13px] text-[var(--foreground)]">{formatUnits(opportunity.minimumUnits)}</dd></div>
            <div className="bg-[#101618] p-4"><dt className="font-mono text-[8px] uppercase tracking-[0.1em] text-[var(--foreground-subtle)]">Transfer status</dt><dd className="mt-2 text-[13px] text-[var(--foreground)]">{opportunity.status}</dd></div>
          </dl>
        </section>

        <section className="rounded-[22px] border border-white/[0.09] bg-white/[0.018] p-5 sm:p-6" aria-labelledby="eligibility-title">
          <p className="font-mono text-[9px] uppercase tracking-[0.11em] text-[var(--accent-text)]">Transfer controls</p>
          <h2 id="eligibility-title" className="mt-2 text-[20px] tracking-[-0.025em] text-[var(--foreground)]">Eligibility & privacy scope</h2>
          <ul className="mt-5 space-y-2.5">
            {opportunity.eligibility.map((requirement) => (
              <li key={requirement} className="flex items-center gap-3 rounded-[13px] border border-white/[0.07] bg-black/[0.08] px-3.5 py-3 text-[11px] text-[var(--foreground-muted)]">
                <UserRoundCheck aria-hidden="true" className="size-4 shrink-0 text-[var(--accent-text)]" strokeWidth={1.5} />
                {requirement}
              </li>
            ))}
          </ul>
          <div className="mt-4 space-y-3 border-t border-white/[0.08] pt-4">
            <p className="flex gap-3 text-[10px] leading-4 text-[var(--foreground-muted)]"><ShieldCheck aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-[var(--accent-text)]" strokeWidth={1.5} />GP consent is enforced as a ledger action before settlement can execute.</p>
            <p className="flex gap-3 text-[10px] leading-4 text-[var(--foreground-muted)]"><EyeOff aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-[var(--accent-text)]" strokeWidth={1.5} />Uninvolved participants receive no offer, consent, or settlement contract—not a redacted copy.</p>
          </div>
        </section>
      </div>
    </div>
  );
}
