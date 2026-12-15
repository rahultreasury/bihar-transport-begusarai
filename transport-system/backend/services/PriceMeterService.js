/**
 * PriceMeterService — the single source of truth for the live fare
 * negotiation on /track/:code and /booking/enquiry/:code.
 *
 * WHY A SERVICE
 * The Price Meter must never invent a range in the browser: the recommended
 * starting fare, the upper cap and the acceptance bands are all derived here
 * from the persisted route distance + requested vehicle type (+ the ops quote
 * when one exists). The frontend renders these numbers verbatim and only uses
 * its mirror helper for optimistic feedback while a PATCH is in flight.
 *
 * The output contract (also mirrored in src/types/transportTracking.ts):
 *
 *   {
 *     customerOfferInr,
 *     recommendedMinInr,
 *     recommendedMaxInr,
 *     capInr,
 *     stepInr: 100,
 *     updatedAt,
 *     band: { key, label, tone, progress }
 *   }
 */

'use strict';

const STEP_INR = 100;

/** Per-km economics by vehicle family. Deliberately conservative Bihar rates. */
const VEHICLE_RATES = [
  { match: /32\s*ft|mxl/i, base: 1800, perKm: 42, family: '32 ft MXL' },
  { match: /22\s*ft/i, base: 1300, perKm: 34, family: '22 ft Truck' },
  { match: /20\s*ft/i, base: 1100, perKm: 32, family: '20 ft Truck' },
  { match: /17\s*ft/i, base: 900, perKm: 28, family: '17 ft Truck' },
  { match: /14\s*ft/i, base: 750, perKm: 24, family: '14 ft Truck' },
  { match: /tata\s*407|407/i, base: 600, perKm: 19, family: 'Tata 407' },
  { match: /pickup|chhota\s*hathi/i, base: 450, perKm: 14, family: 'Pickup' },
  { match: /container/i, base: 1400, perKm: 36, family: 'Container' },
];

function roundToNearest(value, step = STEP_INR) {
  if (!Number.isFinite(Number(value))) return null;
  return Math.round(Number(value) / step) * step;
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

/**
 * @param {string} vehicleType
 * @returns {{base:number, perKm:number, family:string}}
 */
function rateForVehicle(vehicleType) {
  const label = String(vehicleType || '');
  const found = VEHICLE_RATES.find((entry) => entry.match.test(label));
  return found || { base: 800, perKm: 26, family: label || 'Truck' };
}

/**
 * The Price Meter track: starting fare → recommended max × 1.6, step ₹100.
 *
 * @param {object} input
 * @param {number|string|null} input.distanceKm
 * @param {string} input.vehicleType
 * @param {number|string|null} [input.quotedAmountInr] - ops quote, when present
 * @returns {{recommendedMinInr:number, recommendedMaxInr:number, capInr:number, stepInr:number}}
 */
function recommendFare({ distanceKm, vehicleType, quotedAmountInr }) {
  const km = clamp(Number(distanceKm) || 0, 0, 2500);
  const rate = rateForVehicle(vehicleType);
  const quote = Number(quotedAmountInr);
  const hasQuote = Number.isFinite(quote) && quote > 0;

  // A published ops quote anchors the negotiation; otherwise the catalogue
  // rate for this truck family and the real route distance do.
  const anchor = hasQuote ? quote : rate.base + rate.perKm * Math.max(km, 1);

  const recommendedMinInr = Math.max(
    500,
    roundToNearest(hasQuote ? anchor * 0.94 : anchor)
  );
  const recommendedMaxInr = Math.max(
    recommendedMinInr + 300,
    roundToNearest(anchor * 1.12)
  );
  const capInr = Math.max(
    recommendedMaxInr + 300,
    roundToNearest(recommendedMaxInr * 1.6)
  );

  return {
    recommendedMinInr,
    recommendedMaxInr,
    capInr,
    stepInr: STEP_INR,
  };
}

/**
 * Normalise any incoming amount onto the ₹100 grid and enforce the track.
 * Returns null when the value is not usable.
 */
function clampOffer(amountInr, range) {
  const amount = Number(amountInr);
  if (!Number.isFinite(amount)) return null;
  const rounded = roundToNearest(amount, STEP_INR);
  return clamp(rounded, range.recommendedMinInr, range.capInr);
}

/**
 * Customer-facing acceptance likelihood.
 *
 * fair    → below the recommended starting fare
 * good    → inside the recommended band
 * high    → above the recommended max (strong driver priority)
 * instant → at/near the meter cap (instant acceptance zone)
 */
function acceptanceBand(offerInr, range) {
  const min = range.recommendedMinInr;
  const max = range.recommendedMaxInr;
  const cap = range.capInr;
  const offer = Number(offerInr);
  const safe = Number.isFinite(offer) ? offer : min;
  const span = Math.max(1, cap - min);
  const progress = Math.round(clamp((safe - min) / span, 0, 1) * 100);

  if (safe >= cap - STEP_INR) {
    return {
      key: 'INSTANT',
      label: 'Instant Acceptance Zone',
      tone: 'emerald',
      progress: 100,
    };
  }
  if (safe > max) {
    return {
      key: 'HIGH',
      label: 'High Driver Priority',
      tone: 'amber',
      progress,
    };
  }
  if (safe >= min + (max - min) * 0.35) {
    return {
      key: 'GOOD',
      label: 'Good Match',
      tone: 'sky',
      progress,
    };
  }
  return {
    key: 'FAIR',
    label: 'Fair Offer',
    tone: 'slate',
    progress,
  };
}

/**
 * Match score shown on the three partner cards. It rises with the offer and
 * is mildly penalised by approach distance, so the same offer can read
 * "72% Match" for the 3.8 km partner and "94% Strong Match" for the 1.5 km
 * partner — exactly the competitive feedback the customer needs.
 */
function matchScoreForOffer({ offerInr, range, distanceKm }) {
  const min = range.recommendedMinInr;
  const cap = range.capInr;
  const ratio = clamp((Number(offerInr) - min) / Math.max(1, cap - min), 0, 1);
  const distancePenalty = Math.max(0, Number(distanceKm) - 1.5) * 1.1;
  return Math.round(clamp(72 + ratio * 26 - distancePenalty, 60, 98));
}

function matchScoreLabel(score) {
  const value = Number(score) || 0;
  if (value >= 90) return 'Strong Match';
  if (value >= 80) return 'High Match';
  if (value >= 70) return 'Good Match';
  return 'Match';
}

/**
 * Full persisted offer state for a row.
 *
 * @param {object} input
 * @param {number|string|null} input.customerOfferInr
 * @param {number|string|null} input.quotedAmountInr
 * @param {number|string|null} input.distanceKm
 * @param {string} input.vehicleType
 * @param {Date|string|null} input.offerUpdatedAt
 */
function buildOfferState({
  customerOfferInr,
  quotedAmountInr,
  distanceKm,
  vehicleType,
  offerUpdatedAt,
}) {
  const range = recommendFare({ distanceKm, vehicleType, quotedAmountInr });
  const stored = Number(customerOfferInr);
  const hasStored = Number.isFinite(stored) && stored > 0;
  const effective = hasStored ? clampOffer(stored, range) : range.recommendedMinInr;
  return {
    customerOfferInr: hasStored ? effective : null,
    effectiveOfferInr: effective,
    recommendedMinInr: range.recommendedMinInr,
    recommendedMaxInr: range.recommendedMaxInr,
    capInr: range.capInr,
    stepInr: STEP_INR,
    updatedAt: offerUpdatedAt ? new Date(offerUpdatedAt).toISOString() : null,
    band: acceptanceBand(effective, range),
  };
}

module.exports = {
  STEP_INR,
  VEHICLE_RATES,
  rateForVehicle,
  recommendFare,
  clampOffer,
  acceptanceBand,
  matchScoreForOffer,
  matchScoreLabel,
  buildOfferState,
};
