/**
 * Client mirror of backend/services/PriceMeterService.js.
 *
 * The backend remains authoritative — every committed offer is clamped there.
 * This module exists so the Price Meter can render instantly on pages whose
 * first DTO has not yet been enriched (and so a failed /offer read never
 * leaves the customer without a meter). The band boundaries must stay
 * numerically identical to the server.
 */

import type { AcceptanceBand, FareOfferState } from '../types/transportTracking';

export const PRICE_STEP_INR = 100;

export function clampNumber(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function roundToStep(value: number, step = PRICE_STEP_INR): number {
  return Math.round(value / step) * step;
}

interface VehicleRate {
  match: RegExp;
  base: number;
  perKm: number;
}

const VEHICLE_RATES: VehicleRate[] = [
  { match: /32\s*ft|mxl/i, base: 1800, perKm: 42 },
  { match: /22\s*ft/i, base: 1300, perKm: 34 },
  { match: /20\s*ft/i, base: 1100, perKm: 32 },
  { match: /17\s*ft/i, base: 900, perKm: 28 },
  { match: /14\s*ft/i, base: 750, perKm: 24 },
  { match: /tata\s*407|407/i, base: 600, perKm: 19 },
  { match: /pickup|chhota\s*hathi/i, base: 450, perKm: 14 },
  { match: /container/i, base: 1400, perKm: 36 },
];

export function recommendFare(input: {
  distanceKm?: number | null;
  vehicleType?: string | null;
  quotedAmountInr?: number | null;
}): Pick<FareOfferState, 'recommendedMinInr' | 'recommendedMaxInr' | 'capInr' | 'stepInr'> {
  const km = clampNumber(Number(input.distanceKm) || 0, 0, 2500);
  const label = String(input.vehicleType || '');
  const rate = VEHICLE_RATES.find((entry) => entry.match.test(label)) || {
    base: 800,
    perKm: 26,
  };
  const quote = Number(input.quotedAmountInr);
  const hasQuote = Number.isFinite(quote) && quote > 0;
  const anchor = hasQuote ? quote : rate.base + rate.perKm * Math.max(km, 1);

  const recommendedMinInr = Math.max(
    500,
    roundToStep(hasQuote ? anchor * 0.94 : anchor)
  );
  const recommendedMaxInr = Math.max(
    recommendedMinInr + 300,
    roundToStep(anchor * 1.12)
  );
  const capInr = Math.max(
    recommendedMaxInr + 300,
    roundToStep(recommendedMaxInr * 1.6)
  );

  return {
    recommendedMinInr,
    recommendedMaxInr,
    capInr,
    stepInr: PRICE_STEP_INR,
  };
}

export function acceptanceBand(
  offerInr: number,
  range: { recommendedMinInr: number; recommendedMaxInr: number; capInr: number }
): AcceptanceBand {
  const min = range.recommendedMinInr;
  const max = range.recommendedMaxInr;
  const cap = range.capInr;
  const safe = Number.isFinite(Number(offerInr)) ? Number(offerInr) : min;
  const span = Math.max(1, cap - min);
  const progress = Math.round(clampNumber((safe - min) / span, 0, 1) * 100);

  if (safe >= cap - PRICE_STEP_INR) {
    return { key: 'INSTANT', label: 'Instant Acceptance Zone', tone: 'emerald', progress: 100 };
  }
  if (safe > max) {
    return { key: 'HIGH', label: 'High Driver Priority', tone: 'amber', progress };
  }
  if (safe >= min + (max - min) * 0.35) {
    return { key: 'GOOD', label: 'Good Match', tone: 'sky', progress };
  }
  return { key: 'FAIR', label: 'Fair Offer', tone: 'slate', progress };
}

/**
 * Mirror of PriceMeterService.matchScoreForOffer. Lets the three cards breathe
 * with the meter *before* the 400 ms PATCH resolves; the server's next payload
 * overwrites this with the authoritative score.
 */
export function matchScoreForOffer(
  offerInr: number,
  range: { recommendedMinInr: number; capInr: number },
  distanceKm: number
): { score: number; label: string } {
  const ratio = clampNumber(
    (Number(offerInr) - range.recommendedMinInr) /
      Math.max(1, range.capInr - range.recommendedMinInr),
    0,
    1
  );
  const distancePenalty = Math.max(0, Number(distanceKm) - 1.5) * 1.1;
  const score = Math.round(clampNumber(72 + ratio * 26 - distancePenalty, 60, 98));
  const label =
    score >= 90 ? 'Strong Match' : score >= 80 ? 'High Match' : score >= 70 ? 'Good Match' : 'Match';
  return { score, label };
}

/**
 * Build a complete offer state when the API has not answered yet. This is the
 * identical shape the backend returns, so callers never need to branch.
 */
export function buildFallbackOffer(input: {
  distanceKm?: number | null;
  vehicleType?: string | null;
  quotedAmountInr?: number | null;
  customerOfferInr?: number | null;
  updatedAt?: string | null;
}): FareOfferState {
  const range = recommendFare(input);
  const stored = Number(input.customerOfferInr);
  const hasStored = Number.isFinite(stored) && stored > 0;
  const effective = hasStored
    ? clampNumber(roundToStep(stored), range.recommendedMinInr, range.capInr)
    : range.recommendedMinInr;

  return {
    customerOfferInr: hasStored ? effective : null,
    effectiveOfferInr: effective,
    ...range,
    updatedAt: input.updatedAt || null,
    band: acceptanceBand(effective, range),
  };
}

export function formatINR(value: number | null | undefined): string {
  const amount = Number(value);
  if (!Number.isFinite(amount)) return '₹0';
  return `₹${Math.round(amount).toLocaleString('en-IN')}`;
}

export function formatKm(distanceKm: number | null | undefined): string {
  const km = Number(distanceKm);
  if (!Number.isFinite(km)) return '—';
  return `${km.toFixed(1)} km`;
}

export const BAND_TEXT_CLASS: Record<string, string> = {
  slate: 'text-slate-600',
  sky: 'text-sky-700',
  amber: 'text-amber-700',
  emerald: 'text-emerald-700',
};

export const BAND_CHIP_CLASS: Record<string, string> = {
  slate: 'bg-slate-100 text-slate-700 border-slate-200',
  sky: 'bg-sky-50 text-sky-700 border-sky-200',
  amber: 'bg-amber-50 text-amber-800 border-amber-200',
  emerald: 'bg-emerald-50 text-emerald-800 border-emerald-200',
};

export const BAND_BAR_CLASS: Record<string, string> = {
  slate: 'from-slate-400 to-slate-500',
  sky: 'from-sky-400 to-sky-500',
  amber: 'from-amber-400 to-orange-500',
  emerald: 'from-emerald-400 to-emerald-600',
};
