/**
 * VehicleHireQuoteService
 * ---------------------------------------------------------------------------
 * Single source of truth for hiring a real fleet vehicle/driver onto a v1
 * TransportRequest and sending the customer an itemized final quote — all
 * from the Vehicle Hire workspace (/admin/vehicle-hire), never from the
 * enquiry page and never from the customer page.
 *
 * Lifecycle owned here (referenceCode NEVER changes):
 *   REQUEST_RECEIVED / UNDER_REVIEW ──hireAndQuote──▶ QUOTE_SENT
 *        (vehicle soft-reserved: current_status='reserved')
 *   QUOTE_SENT ──acceptQuote──▶ BOOKING_CONFIRMED
 *        (vehicle + driver locked ON_TRIP; order appears in /admin/bookings)
 *   QUOTE_SENT ──rejectQuote──▶ QUOTE_REJECTED
 *        (vehicle released back to 'available')
 *
 * Money is computed HERE, server-side only; client-sent totals are ignored:
 *   waitingChargeInr   = waitingDays * 100
 *   finalQuoteInr      = baseFreightInr + waitingChargeInr + additionalChargeInr
 *   netVendorPayableInr = COMMISSION ? gross - commission : gross
 *
 * Availability reuses FleetAvailabilityService's exclusion rules (active trip
 * / active hire / active booking) but NOT its pairing rule: an unassigned
 * vehicle and a "No Vehicle pool" driver may be paired in this one action.
 */

const { prisma } = require('../config/prisma');
const { logger } = require('../utils/logger');
const {
  BookingWhatsAppService,
  shortenAddress,
} = require('./BookingWhatsAppService');
const {
  toEnquiryDTO,
  normalizeRequestCode,
} = require('./TransportRequestService');
const realtime = require('../realtime/enquiryRealtime');
const { getOperationalActiveTripWhere, OPERATIONAL_TRIP_STATUSES } = require('../utils/operationalTripStatus');
const fleetReadiness = require('../utils/fleetReadiness');

const WAITING_RATE_PER_DAY_INR = 100;

/* Mirrors FleetAvailabilityService — keep in sync with that file. */
const ACTIVE_BOOKING_STATUSES = Object.freeze([
  'pickup_started',
  'pickup_completed',
  'in_transit',
  'out_for_delivery',
]);
const ACTIVE_HIRE_STATUSES = Object.freeze(['CONFIRMED', 'ACTIVE']);

/**
 * Operation statuses that mean the resource is NOT engaged. Historical rows in
 * these states must never keep a vehicle/driver out of the live hiring pool.
 * Compared case-insensitively in JS, because the same vocabulary is stored in
 * uppercase enum columns (trips, transport_requests) and lowercase text
 * columns (bookings, vehicle_hires).
 */
const CLOSED_OPERATION_STATUSES = Object.freeze([
  'COMPLETED',
  'DELIVERED',
  'CANCELLED',
  'REJECTED',
  'CLOSED',
  'DRAFT',
]);

/** Statuses that explicitly mean the resource is engaged/unusable right now. */
const BUSY_OPERATION_STATUSES = Object.freeze([
  'ON_TRIP',
  'ONTRIP',
  'ASSIGNED',
  'MAINTENANCE',
  'INACTIVE',
  'RESERVED',
  'HIRED',
  'ON_HIRE',
  'ONHIRE',
  'BUSY',
  'BREAKDOWN',
  'OUT_OF_SERVICE',
  'SUSPENDED',
]);

/** Statuses that mean the resource is free to be hired (when the flag agrees). */
const AVAILABLE_OPERATION_STATUSES = Object.freeze([
  '',
  'AVAILABLE',
  'ACTIVE',
  'IDLE',
  'FREE',
  'READY',
]);

/**
 * Exactly the live-commitment statuses that make a vehicle/driver busy for the
 * connected-fleet search. PENDING and all closed/historical states are
 * deliberately absent: a quote-stage or finished row must never hide real
 * fleet capacity.
 */
const ACTIVE_COMMITMENT_STATUSES = Object.freeze([
  'ASSIGNED',
  'VEHICLE_ASSIGNED',
  'TO_LOADING',
  'LOADING',
  'DISPATCHED',
  'IN_TRANSIT',
  'ON_TRIP',
  'ACTIVE',
]);

/** Valid `TripStatus` enum members that represent a live commitment. */
const TRIP_ACTIVE_COMMITMENT_STATUSES = Object.freeze([
  'ASSIGNED',
  'TO_LOADING_POINT',
  'AT_LOADING_POINT',
  'LOADED',
  'DISPATCHED',
  'IN_TRANSIT',
]);

/** Valid `TransportRequestStatus` enum members that represent a live commitment. */
const REQUEST_ACTIVE_COMMITMENT_STATUSES = Object.freeze([
  'BOOKING_CONFIRMED',
  'VEHICLE_ASSIGNED',
  'TO_LOADING',
  'LOADING',
  'IN_TRANSIT',
]);

function normalizeOperationStatus(value) {
  return String(value ?? '').trim().toUpperCase();
}

function isClosedOperationStatus(value) {
  return CLOSED_OPERATION_STATUSES.includes(normalizeOperationStatus(value));
}

function isBusyOperationStatus(value) {
  return BUSY_OPERATION_STATUSES.includes(normalizeOperationStatus(value));
}

function isAvailableOperationStatus(value) {
  return AVAILABLE_OPERATION_STATUSES.includes(normalizeOperationStatus(value));
}

function toOptionalId(value) {
  if (value === null || value === undefined || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : null;
}

/**
 * Optional delegate accessor. The service is unit-tested with a small in-memory
 * Prisma double that may not implement every table; a missing table must mean
 * "no rows" (or the feature degrades safely), not a 500 for the whole endpoint.
 * Genuine connection/query errors still propagate.
 */
async function safeOptionalFindMany(prisma, delegateName, args) {
  const delegate = prisma?.[delegateName];
  if (!delegate || typeof delegate.findMany !== 'function') return [];
  try {
    return await delegate.findMany(args);
  } catch (err) {
    if (err?.code === 'P2021' || isMissingColumnError(err)) {
      logger.warn({ err, delegate: delegateName }, '[connected-fleet] optional table unavailable');
      return [];
    }
    throw err;
  }
}

/**
 * Condition 1 — the vehicle is operationally free.
 *
 * `current_status` is the operational truth. The legacy assignment flow sets
 * `is_available = false` when a driver is paired but deliberately leaves
 * `current_status = 'available'` (a paired truck is still hireable for a trip,
 * it is simply not in the unassigned pool). Treating that flag as a hard
 * rejection would permanently hide every real paired unit, so an explicit
 * AVAILABLE status is accepted; any other status must still pass the flag.
 */
function isVehicleOperationallyAvailable(vehicle, busyVehicleIds) {
  const vehicleId = toOptionalId(vehicle?.vehicle_id ?? vehicle?.id);
  if (!vehicleId || busyVehicleIds.has(vehicleId)) return false;

  const status = normalizeOperationStatus(vehicle?.current_status ?? vehicle?.status);
  if (isBusyOperationStatus(status) || !isAvailableOperationStatus(status)) return false;

  if (vehicle?.is_available === false && status !== 'AVAILABLE') return false;
  return true;
}

/** Condition 3 — the paired driver is simultaneously free. */
function isDriverOperationallyAvailable(driver, busyDriverIds) {
  const driverId = toOptionalId(driver?.driver_id ?? driver?.id);
  if (!driverId || busyDriverIds.has(driverId)) return false;

  const status = normalizeOperationStatus(driver?.status);
  if (isBusyOperationStatus(status) || !isAvailableOperationStatus(status)) return false;

  return driver?.is_available !== false;
}


/**
 * THE ONLY valid members of the Prisma `TransportRequestStatus` enum.
 * Never pass a legacy string such as 'PENDING' or 'CONFIRMED' to a
 * TransportRequest status filter — PostgreSQL rejects it and the endpoint
 * would answer 500 instead of the real feed.
 */
const VALID_TRANSPORT_REQUEST_STATUSES = Object.freeze([
  'REQUEST_RECEIVED',
  'UNDER_REVIEW',
  'QUOTE_PREPARED',
  'QUOTE_SENT',
  'CUSTOMER_ACCEPTED',
  'BOOKING_CONFIRMED',
  'VEHICLE_ASSIGNED',
  'TO_LOADING',
  'LOADING',
  'IN_TRANSIT',
  'DELIVERED',
  'QUOTE_REJECTED',
  'CANCELLED',
]);

/** Operational/quoting pool surfaced by the Vehicle Hire feed. Closed states
 *  (QUOTE_REJECTED / CANCELLED) are intentionally excluded from the queue. */
const FEED_STATUSES = Object.freeze(
  VALID_TRANSPORT_REQUEST_STATUSES.filter((status) => !['QUOTE_REJECTED', 'CANCELLED'].includes(status))
);

const BOOKED_STATUSES = new Set([
  'BOOKING_CONFIRMED',
  'VEHICLE_ASSIGNED',
  'TO_LOADING',
  'LOADING',
  'IN_TRANSIT',
]);

/** Quote-stage statuses: shown in Enquiries + Vehicle Hire, never Bookings. */
const QUOTE_STATUSES = Object.freeze([
  'REQUEST_RECEIVED',
  'UNDER_REVIEW',
  'QUOTE_PREPARED',
  'QUOTE_SENT',
  'CUSTOMER_ACCEPTED',
]);

/* ── Pure helpers ───────────────────────────────────────────────────────── */

/** Coarse type key so "17 ft Truck", "17FT Truck" and "Truck" compare sanely. */
function normalizeVehicleType(value) {
  return String(value || '').toLowerCase().replace(/[^a-z0-9]/g, '');
}

function toNonNegativeInt(value) {
  if (value === null || value === undefined || value === '') return null;
  const n = Number(value);
  if (!Number.isFinite(n)) return null;
  return Math.round(n);
}

/**
 * Coalesce any Prisma aggregate/count/Decimal result to a plain finite number.
 * Prisma can return `null` (0-row aggregate), `bigint` (COUNT on some
 * drivers), or a Decimal instance. Passing a raw `bigint` to res.json()
 * throws "Do not know how to serialize a BigInt", which surfaces as a 500 on
 * an otherwise empty table. This helper makes every KPI safe for JSON.
 */
function toFiniteNumber(value) {
  if (value === null || value === undefined || value === '') return 0;
  if (typeof value === 'bigint') return Number(value);
  if (typeof value === 'number') return Number.isFinite(value) ? value : 0;
  if (typeof value === 'object') {
    if (typeof value.toNumber === 'function') {
      const n = value.toNumber();
      return Number.isFinite(n) ? n : 0;
    }
    if (typeof value.toString === 'function') {
      const n = Number(value.toString());
      return Number.isFinite(n) ? n : 0;
    }
  }
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}

/**
 * Recursively convert Prisma result values into JSON-safe primitives.
 * `res.json()` throws on BigInt and can emit non-deterministic shapes for
 * Decimal/class instances, which turns an otherwise healthy feed into a 500.
 * Dates become ISO strings so the UI always receives a stable wire format.
 */
function toJsonSafe(value, seen = new WeakSet()) {
  if (value === null || value === undefined) return value;
  if (typeof value === 'bigint') {
    const n = Number(value);
    return Number.isSafeInteger(n) ? n : value.toString();
  }
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value.toISOString();
  }
  if (typeof value !== 'object') return value;
  if (typeof value.toNumber === 'function') return toFiniteNumber(value);
  if (Array.isArray(value)) return value.map((item) => toJsonSafe(item, seen));
  if (seen.has(value)) return undefined;
  seen.add(value);
  const out = {};
  for (const [key, item] of Object.entries(value)) {
    const safe = toJsonSafe(item, seen);
    if (safe !== undefined) out[key] = safe;
  }
  seen.delete(value);
  return out;
}

/** True when the database is behind the Prisma schema (missing migration). */
function isMissingColumnError(err) {
  const message = String(err?.message || '');
  return err?.code === 'P2022' || /P2022/.test(message) || /column .* does not exist/i.test(message);
}

/**
 * Authoritative money math. CONTRACT model zeroes commission (the stored
 * invariant netVendorPayableInr === grossVehicleHireInr then always holds).
 */
function computeQuote(input = {}) {
  const billingModel = input.billingModel === 'COMMISSION' ? 'COMMISSION' : 'CONTRACT';
  const grossVehicleHireInr = Math.max(0, toNonNegativeInt(input.grossVehicleHireInr) || 0);
  const commissionInr =
    billingModel === 'COMMISSION'
      ? Math.min(grossVehicleHireInr, Math.max(0, toNonNegativeInt(input.commissionInr) || 0))
      : 0;
  const baseFreightInr = Math.max(0, toNonNegativeInt(input.baseFreightInr) || 0);
  const waitingDays = Math.max(0, toNonNegativeInt(input.waitingDays) || 0);
  const additionalChargeInr = Math.max(0, toNonNegativeInt(input.additionalChargeInr) || 0);
  const waitingChargeInr = waitingDays * WAITING_RATE_PER_DAY_INR;
  return {
    billingModel,
    grossVehicleHireInr,
    commissionInr,
    netVendorPayableInr: grossVehicleHireInr - commissionInr,
    baseFreightInr,
    waitingDays,
    waitingRatePerDayInr: WAITING_RATE_PER_DAY_INR,
    waitingChargeInr,
    additionalChargeInr,
    finalQuoteInr: baseFreightInr + waitingChargeInr + additionalChargeInr,
  };
}

/* ── Structured Quotation Math ──
   Recomputed deterministically server-side. Never trusts client totals.
   Rules:
     1. Base Freight:
        - FIXED:   unitRateInr
        - PER_KM:  Math.round(unitRateInr * distanceKm)
        - PER_TON: Math.round(unitRateInr * parsedWeightTons)
     2. GST on Freight:
        - rawFreightGst = Math.round((baseFreightInr * gstRatePercent) / 100)
        - RCM:    store rawFreightGst, add 0 to totalBillingAmountInr
        - FCM:    add rawFreightGst to totalBillingAmountInr
        - NONE:   gstOnFreightInr = 0
     3. Additional Charges:
        - subtotal = Math.round(rateInr * quantity)
        - taxAmount = Math.round((subtotal * taxPercent) / 100)
        - lineTotal = subtotal + taxAmount
        - Sum: additionalChargeInr (pre-tax), additionalChargesTaxInr (tax), additionalChargesGrossInr (post-tax)
     4. Total Billing Amount:
        - totalBillingAmountInr = baseFreightInr + (FCM ? gstOnFreightInr : 0) + additionalChargesGrossInr
     5. Payment Milestones:
        - Non-balance milestones sum <= totalBillingAmountInr (else 400)
        - Auto-compute final "Balance at unloading" = total - sumOfPriorMilestones
*/

const WEIGHT_TON_DEFAULT = 1; // fall back when no weight provided

function parseWeightTons(approxWeight) {
  if (!approxWeight) return WEIGHT_TON_DEFAULT;
  const n = Number(String(approxWeight).replace(/[^\d.]/g, ''));
  return Number.isFinite(n) && n > 0 ? n : WEIGHT_TON_DEFAULT;
}

function computeStructuredQuote(input = {}) {
  const rateType = input.rateType === 'PER_KM' || input.rateType === 'PER_TON' ? input.rateType : 'FIXED';
  const gstType = input.gstType === 'FCM' || input.gstType === 'NONE' ? input.gstType : 'RCM';
  const gstRatePercent = Math.max(0, Math.min(100, toNonNegativeInt(input.gstRatePercent) || 0));
  const unitRateInr = Math.max(0, toNonNegativeInt(input.unitRateInr) || 0);
  const distanceKm = input.distanceKm || 0;
  const approxWeight = input.approxWeight || '1 ton';
  const weightTons = parseWeightTons(approxWeight);

  // 1. Base freight by rate type
  let baseFreightInr = 0;
  if (rateType === 'PER_KM') {
    baseFreightInr = Math.round(unitRateInr * distanceKm);
  } else if (rateType === 'PER_TON') {
    baseFreightInr = Math.round(unitRateInr * weightTons);
  } else {
    baseFreightInr = unitRateInr;
  }
  baseFreightInr = Math.max(0, baseFreightInr);

  // 2. GST on freight
  let gstOnFreightInr = 0;
  if (gstType !== 'NONE' && gstRatePercent > 0) {
    gstOnFreightInr = Math.round((baseFreightInr * gstRatePercent) / 100);
  }
  const gstAddedToTotal = gstType === 'FCM' ? gstOnFreightInr : 0;

  // 3. Additional charges
  const chargeItems = Array.isArray(input.additionalChargeItems) ? input.additionalChargeItems : [];
  let additionalChargeInr = 0;
  let additionalChargesTaxInr = 0;
  let additionalChargesGrossInr = 0;

  const normalizedChargeItems = chargeItems.map((item) => {
    const rate = Math.max(0, toNonNegativeInt(item.rateInr) || 0);
    const quantity = Math.max(0, toNonNegativeInt(item.quantity) || 1);
    const subtotal = Math.round(rate * quantity);
    const taxPercent = Math.max(0, Math.min(100, toNonNegativeInt(item.taxPercent) || 0));
    const taxAmountInr = Math.round((subtotal * taxPercent) / 100);
    const lineTotalInr = subtotal + taxAmountInr;
    additionalChargeInr += subtotal;
    additionalChargesTaxInr += taxAmountInr;
    additionalChargesGrossInr += lineTotalInr;
    return {
      id: item.id || `charge-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      name: String(item.name || '').trim() || 'Additional Charge',
      rateInr: rate,
      quantity,
      unitLabel: String(item.unitLabel || '').trim() || 'day',
      taxPercent,
      taxAmountInr,
      lineTotalInr,
    };
  });

  // Sync legacy waitingDays/waitingChargeInr when a "Waiting / Detention" line item (₹100/day) is present
  const waitingItem = normalizedChargeItems.find((c) => String(c.name).toLowerCase().includes('waiting') || String(c.name).toLowerCase().includes('detention'));
  let waitingDays = Math.max(0, toNonNegativeInt(input.waitingDays) || 0);
  let waitingChargeInr = 0;
  if (waitingItem && waitingItem.rateInr === WAITING_RATE_PER_DAY_INR) {
    waitingDays = waitingItem.quantity;
    waitingChargeInr = waitingItem.quantity * WAITING_RATE_PER_DAY_INR;
  }

  // 4. Total billing amount
  const totalBillingAmountInr = Math.max(0, baseFreightInr + gstAddedToTotal + additionalChargesGrossInr);

  return {
    rateType,
    unitRateInr,
    baseFreightInr,
    gstType,
    gstRatePercent,
    gstOnFreightInr,
    gstAddedToTotal,
    additionalChargeItems: normalizedChargeItems,
    additionalChargeInr,
    additionalChargesTaxInr,
    additionalChargesGrossInr,
    totalBillingAmountInr,
    waitingDays,
    waitingChargeInr,
  };
}

/** Validate payment milestones; returns [{field,message}] (empty = valid). */
function validatePaymentMilestones(milestones = [], totalBillingAmountInr = 0) {
  const errors = [];
  if (!Array.isArray(milestones)) {
    errors.push({ field: 'paymentMilestones', message: 'Payment milestones must be an array.' });
    return errors;
  }
  const VALID_TRIGGER_STAGES = new Set(['AT_BOOKING', 'AT_LOADING', 'AFTER_LOADING', 'AT_UNLOADING', 'ON_POD']);
  let sumPrior = 0;
  let autoBalanceCount = 0;

  for (const m of milestones) {
    const mode = String(m.mode || 'FIXED').toUpperCase();
    if (!['FIXED', 'PERCENT'].includes(mode)) {
      errors.push({ field: `paymentMilestones[${m.id}].mode`, message: `Mode must be FIXED or PERCENT.` });
    }
    const triggerStage = String(m.triggerStage || 'AT_UNLOADING');
    if (!VALID_TRIGGER_STAGES.has(triggerStage)) {
      errors.push({ field: `paymentMilestones[${m.id}].triggerStage`, message: `Invalid trigger stage.` });
    }
    if (m.isAutoBalance) autoBalanceCount += 1;
    if (m.isAutoBalance) continue; // auto-balance computed last

    let value = toNonNegativeInt(m.value);
    if (value === null || value < 0) {
      errors.push({ field: `paymentMilestones[${m.id}].value`, message: `Value must be non-negative.` });
      continue;
    }
    const amount = mode === 'PERCENT' ? Math.round((totalBillingAmountInr * value) / 100) : value;
    sumPrior += Math.max(0, amount);
  }

  if (sumPrior > totalBillingAmountInr) {
    errors.push({ field: 'paymentMilestones', message: `Booking and loading advances (₹${sumPrior.toLocaleString('en-IN')}) exceed total billing amount (₹${totalBillingAmountInr.toLocaleString('en-IN')}).` });
  }

  return { errors, autoBalanceCount, sumPrior };
}

function validateHireInput(input = {}) {
  const errors = [];
  const vehicleId = toNonNegativeInt(input.vehicleId);
  if (!vehicleId || vehicleId <= 0) {
    errors.push({ field: 'vehicleId', message: 'A vehicle from the real fleet is required.' });
  }
  const driverId = toNonNegativeInt(input.driverId);
  if (!driverId || driverId <= 0) {
    errors.push({ field: 'driverId', message: 'A driver from the real fleet is required.' });
  }
  for (const field of ['grossVehicleHireInr', 'commissionInr', 'baseFreightInr', 'waitingDays', 'additionalChargeInr']) {
    if (input[field] !== undefined && input[field] !== null && input[field] !== '') {
      const n = toNonNegativeInt(input[field]);
      if (n === null || n < 0) errors.push({ field, message: `${field} must be a non-negative number.` });
    }
  }
  if (input.billingModel !== undefined && input.billingModel !== null && input.billingModel !== '') {
    if (!['CONTRACT', 'COMMISSION'].includes(String(input.billingModel).toUpperCase())) {
      errors.push({ field: 'billingModel', message: 'Billing model must be CONTRACT or COMMISSION.' });
    }
  }
  const gross = toNonNegativeInt(input.grossVehicleHireInr) || 0;
  const commission = toNonNegativeInt(input.commissionInr) || 0;
  if (String(input.billingModel || 'CONTRACT').toUpperCase() === 'COMMISSION' && commission > gross) {
    errors.push({ field: 'commissionInr', message: 'Commission cannot exceed the gross vehicle hire.' });
  }
  const note = String(input.additionalChargeNote || '').trim();
  if (note.length > 160) {
    errors.push({ field: 'additionalChargeNote', message: 'Additional charge note must be at most 160 characters.' });
  }
  return errors;
}

function formatInr(n) {
  return `₹${Number(n || 0).toLocaleString('en-IN')}`;
}

/** Customer WhatsApp body for the quote dispatch (post-commit, non-blocking). */
function buildQuoteWhatsAppBody(row, totals, appOrigin) {
  const origin = (appOrigin || '').replace(/\/+$/, '');
  const pickupShort = shortenAddress(row.pickupAddress);
  const dropShort = shortenAddress(row.dropAddress);
  const lines = [
    `Namaste ${row.customerName}, your truck is reserved for booking (${row.referenceCode}).`,
    `Truck: ${totals.vehicleNumber} (${totals.vehicleType || row.vehicleType}) · Driver: ${totals.driverName}`,
    `Route: ${pickupShort} -> ${dropShort}`,
    '',
    'Your Final Quote:',
    `• Base Freight: ${formatInr(totals.baseFreightInr)}`,
  ];
  if (totals.waitingDays > 0) {
    lines.push(`• Waiting Charge (${totals.waitingDays} day(s) × ₹100/day): ${formatInr(totals.waitingChargeInr)}`);
  }
  if (totals.additionalChargeInr > 0) {
    lines.push(`• Additional Charges${totals.additionalChargeNote ? ` (${totals.additionalChargeNote})` : ''}: ${formatInr(totals.additionalChargeInr)}`);
  }
  lines.push(`Total Final Quote: ${formatInr(totals.finalQuoteInr)}`);
  lines.push('');
  lines.push(`Accept or track your booking here: ${origin}/track/${row.referenceCode}`);
  return lines.join('\n');
}

/**
 * Financial summary derived PURELY from the TransportRequest row.
 * Safeguard: financial surfaces must read from TransportRequest (or upsert
 * keyed by the unique referenceCode) — acceptQuote never creates a second
 * financial record, so duplicate ledger entries are impossible by design.
 */
function financialSummaryForRequest(row) {
  if (!row) return null;
  return {
    referenceCode: row.referenceCode,
    billingModel: row.hireBillingModel || 'CONTRACT',
    grossVehicleHireInr: row.grossVehicleHireInr ?? 0,
    commissionInr: row.commissionInr ?? 0,
    netVendorPayableInr: row.netVendorPayableInr ?? 0,
    finalQuoteInr: row.finalQuoteInr ?? (row.quotedAmountInr || 0),
  };
}

/* ── Service ────────────────────────────────────────────────────────────── */

class VehicleHireQuoteService {
  /**
   * @param {Object=} deps
   * @param {import('@prisma/client').PrismaClient=} deps.prisma
   * @param {BookingWhatsAppService=} deps.whatsappService
   */
  constructor(deps = {}) {
    this.prisma = deps.prisma || prisma;
    this.legacyHireService = deps.legacyHireService || null;
    this.whatsappService =
      deps.whatsappService ||
      new BookingWhatsAppService({
        persistStatus: async (enquiryId, { status, messageId }) => {
          try {
            await this.prisma.transportRequest.update({
              where: { id: enquiryId },
              data: { whatsappAckStatus: status, whatsappMessageId: messageId },
            });
          } catch (err) {
            logger.warn(`[vehicle-hire-quote] failed to persist WA status for ${enquiryId}: ${err.message}`);
          }
        },
      });
  }

  /* Row locks: real Prisma uses SELECT … FOR UPDATE inside the transaction;
     in-memory test doubles without $queryRaw fall back to a plain read (the
     surrounding checks still run under the fake transaction). */
  async _lockRequest(tx, referenceCode) {
    if (typeof tx.$queryRaw === 'function') {
      const rows = await tx.$queryRaw`
        SELECT * FROM "transport_requests" WHERE "referenceCode" = ${referenceCode} FOR UPDATE`;
      return rows && rows[0] ? rows[0] : null;
    }
    return tx.transportRequest.findUnique({ where: { referenceCode } });
  }

  async _lockVehicle(tx, vehicleId) {
    if (typeof tx.$queryRaw === 'function') {
      const rows = await tx.$queryRaw`
        SELECT * FROM "transport_vehicles" WHERE "vehicle_id" = ${vehicleId} FOR UPDATE`;
      return rows && rows[0] ? rows[0] : null;
    }
    return tx.transportVehicle.findUnique({ where: { vehicle_id: vehicleId } });
  }

  async _lockDriver(tx, driverId) {
    if (typeof tx.$queryRaw === 'function') {
      const rows = await tx.$queryRaw`
        SELECT * FROM "drivers" WHERE "driver_id" = ${driverId} FOR UPDATE`;
      return rows && rows[0] ? rows[0] : null;
    }
    return tx.driver.findUnique({ where: { driver_id: driverId } });
  }

  async _vehicleOccupied(tx, vehicleId) {
    const [trip, hire, booking] = await Promise.all([
      tx.trip.findFirst({
        where: { ...getOperationalActiveTripWhere(), vehicle_id: vehicleId },
        select: { trip_id: true },
      }),
      tx.vehicleHire.findFirst({
        where: { vehicle_id: vehicleId, status: { in: [...ACTIVE_HIRE_STATUSES] } },
        select: { hire_id: true },
      }),
      tx.booking.findFirst({
        where: { vehicle_id: vehicleId, status: { in: [...ACTIVE_BOOKING_STATUSES] } },
        select: { booking_id: true },
      }),
    ]);
    return Boolean(trip || hire || booking);
  }

  async _driverOccupied(tx, driverId) {
    const [trip, hire, booking] = await Promise.all([
      tx.trip.findFirst({
        where: { ...getOperationalActiveTripWhere(), driver_id: driverId },
        select: { trip_id: true },
      }),
      tx.vehicleHire.findFirst({
        where: { driver_id: driverId, status: { in: [...ACTIVE_HIRE_STATUSES] } },
        select: { hire_id: true },
      }),
      tx.booking.findFirst({
        where: { driver_id: driverId, status: { in: [...ACTIVE_BOOKING_STATUSES] } },
        select: { booking_id: true },
      }),
    ]);
    return Boolean(trip || hire || booking);
  }

  /** Release a soft reservation (vehicle back to 'available') inside tx. */
  async _releaseVehicleReservation(tx, vehicleId) {
    if (!vehicleId) return;
    await tx.transportVehicle.updateMany({
      where: { vehicle_id: vehicleId, current_status: 'reserved' },
      data: { current_status: 'available' },
    });
  }

  /**
   * Real assignable fleet for the Hire & Quote drawer.
   * Vehicles: operationally free (FleetAvailabilityService exclusion rules),
   * paired or not. Drivers: available + unoccupied, annotated with their
   * current pairing so the UI can offer "paired or No Vehicle pool" drivers.
   */
  async listAssignableFleet({ q, vehicleType } = {}) {
    const term = String(q || '').trim();
    const activeTrip = getOperationalActiveTripWhere();

    const vehicleWhere = {
      is_available: true,
      current_status: 'available',
      trips: { none: activeTrip },
      vehicleAssignments: { none: { status: 'active' } },
      vehicleHires: { none: { status: { in: [...ACTIVE_HIRE_STATUSES] } } },
      NOT: { bookings: { some: { status: { in: [...ACTIVE_BOOKING_STATUSES] } } } },
    };
    if (term) {
      vehicleWhere.OR = [
        { vehicle_number: { contains: term, mode: 'insensitive' } },
        { vehicle_name: { contains: term, mode: 'insensitive' } },
        { vehicle_type: { contains: term, mode: 'insensitive' } },
      ];
    }

    const driverWhere = {
      status: 'available',
      is_available: true,
      trips: { none: activeTrip },
      vehicleHires: { none: { status: { in: [...ACTIVE_HIRE_STATUSES] } } },
      bookings: { none: { status: { in: [...ACTIVE_BOOKING_STATUSES] } } },
    };
    if (term) {
      driverWhere.OR = [
        { driver_name: { contains: term, mode: 'insensitive' } },
        { mobile: { contains: term.replace(/\D/g, '') || term } },
        { driver_code: { contains: term, mode: 'insensitive' } },
      ];
    }

    const [vehicles, drivers] = await Promise.all([
      this.prisma.transportVehicle.findMany({
        where: vehicleWhere,
        orderBy: { vehicle_number: 'asc' },
        take: 100,
        include: {
          driver: {
            select: {
              driver_id: true,
              driver_code: true,
              driver_name: true,
              mobile: true,
              status: true,
              is_available: true,
              license_number: true,
              license_expiry: true,
              license_class: true,
              transport_owner_id: true,
              current_vehicle_id: true,
            },
          },
          owner: { select: { owner_id: true, owner_name: true, company_name: true, mobile: true } },
        },
      }),
      this.prisma.driver.findMany({
        where: driverWhere,
        orderBy: { driver_name: 'asc' },
        take: 200,
        include: {
          transportOwner: { select: { owner_id: true, owner_name: true, company_name: true, mobile: true } },
          currentVehicle: {
            select: {
              vehicle_id: true,
              vehicle_number: true,
              vehicle_type: true,
              vehicle_name: true,
              body_type: true,
              capacity_kg: true,
              current_status: true,
              is_available: true,
              owner_id: true,
              registration_date: true,
              insurance_number: true,
              insurance_expiry: true,
              permit_number: true,
              permit_expiry: true,
              pollution_certificate: true,
              pollution_expiry: true,
              tax_number: true,
              tax_expiry: true,
              fitness_number: true,
              fitness_expiry: true,
              national_permit_number: true,
              national_permit_expiry: true,
            },
          },
        },
      }),
    ]);

    const now = new Date();
    const wantedType = normalizeVehicleType(vehicleType);
    const termKey = normalizeVehicleType(term);
    const toVehicleDTO = (v) => {
      const readiness = fleetReadiness.computeVehicleReadiness(v, { now, active_trip: null });
      return {
        vehicleId: v.vehicle_id,
        vehicleNumber: v.vehicle_number,
        vehicleType: v.vehicle_type,
        vehicleName: v.vehicle_name || null,
        capacityKg: v.capacity_kg ?? null,
        baseLocation: v.base_location || null,
        ownerName: v.owner?.owner_name || null,
        pairedDriver: v.driver
          ? { driverId: v.driver.driver_id, driverName: v.driver.driver_name, driverPhone: v.driver.mobile }
          : null,
        canHire: readiness.canHire,
        hireBlockers: readiness.hireBlockers,
        hireWarnings: readiness.hireWarnings,
        warnings: readiness.warnings,
        readiness,
        readiness_state: readiness.state,
        readiness_label: readiness.state_label,
        readiness_reasons: readiness.readiness_reasons,
        driverMissingOnTrip: false,
        driver_missing_on_trip: false,
        reconciled_driver: readiness.reconciled_driver,
        driver_source: readiness.driver_source,
        gate: readiness.gate,
      };
    };

    const exactMatches = [];
    const otherAvailable = [];
    for (const v of vehicles) {
      const typeHit = wantedType && normalizeVehicleType(v.vehicle_type) === wantedType;
      const termHit =
        termKey &&
        (normalizeVehicleType(v.vehicle_number).includes(termKey) ||
          normalizeVehicleType(v.vehicle_name).includes(termKey));
      (typeHit || termHit ? exactMatches : otherAvailable).push(toVehicleDTO(v));
    }

    return {
      exactMatches,
      otherAvailable,
      availableDrivers: drivers.map((d) => {
        const readiness = fleetReadiness.computeDriverReadiness(d, {
          now,
          active_trip: null,
          assigned_vehicle: d.currentVehicle || null,
        });
        return {
          driverId: d.driver_id,
          driverName: d.driver_name,
          driverPhone: d.mobile,
          driverCode: d.driver_code || null,
          pairedVehicleId: d.current_vehicle_id ?? null,
          pairedVehicleNumber: d.currentVehicle?.vehicle_number || null,
          inNoVehiclePool: !d.current_vehicle_id,
          canHire: readiness.canHire,
          hireBlockers: readiness.hireBlockers,
          hireWarnings: readiness.hireWarnings,
          warnings: readiness.warnings,
          readiness,
          readiness_state: readiness.state,
          readiness_label: readiness.state_label,
          readiness_reasons: readiness.readiness_reasons,
          driverMissingOnTrip: false,
          gate: readiness.gate,
        };
      }),
    };
  }

  /**
   * Get the strict paired fleet: only vehicles with mutually assigned,
   * operationally free drivers. Returns pairedUnits[] + derived arrays
   * for the ConnectedFleetAssignmentCard dropdowns.
   */
  async getConnectedFleet({ q } = {}) {
    const term = String(q || '').trim().toLowerCase();

    const activeTrip = getOperationalActiveTripWhere();

    // Vehicle base eligibility
    const vehicleWhere = {
      driver_id: { not: null },
      is_available: true,
      current_status: 'available',
      trips: { none: activeTrip },
      vehicleHires: { none: { status: { in: ACTIVE_HIRE_STATUSES } } },
      NOT: { bookings: { some: { status: { in: ACTIVE_BOOKING_STATUSES } } } },
    };

    // Driver base eligibility
    const driverWhere = {
      current_vehicle_id: { not: null },
      is_available: true,
      status: 'available',
      trips: { none: activeTrip },
      vehicleHires: { none: { status: { in: ACTIVE_HIRE_STATUSES } } },
      NOT: { bookings: { some: { status: { in: ACTIVE_BOOKING_STATUSES } } } },
    };

    // Fetch all candidate vehicles + drivers
    const [vehicles, drivers] = await Promise.all([
      this.prisma.transportVehicle.findMany({
        where: vehicleWhere,
        orderBy: { vehicle_number: 'asc' },
        take: 200,
        include: { driver: true, owner: true },
      }),
      this.prisma.driver.findMany({
        where: driverWhere,
        orderBy: { driver_name: 'asc' },
        take: 200,
        include: { currentVehicle: true, transportOwner: true },
      }),
    ]);

    // Build driver lookup by id for pairing check
    const driverById = new Map(drivers.map((d) => [d.driver_id, d]));

    // Build owner lookup by id from the vehicle owner relation and the
    // driver's transportOwner relation (same sources as searchConnectedPairedFleet).
    const ownerById = new Map();
    const collectOwner = (o) => {
      const ownerId = toOptionalId(o?.owner_id ?? o?.id);
      if (ownerId) ownerById.set(ownerId, o);
    };
    for (const v of vehicles || []) {
      if (v.owner) collectOwner(v.owner);
    }
    for (const d of drivers || []) {
      if (d.transportOwner) collectOwner(d.transportOwner);
    }

    // ── Inner-join: strict mutual pairing (vehicle.driver_id ↔ driver.current_vehicle_id) ─────
    const pairedUnits = [];
    for (const v of vehicles) {
      // Only drivers that passed driverWhere (available + status='available') are eligible
      const d = driverById.get(v.driver_id);
      if (!d) continue;
      // Driver must point back at this vehicle
      if (d.current_vehicle_id !== v.vehicle_id) continue;

      const vehicleSize = v.vehicle_size ?? v.capacity_kg ?? null;
      const driverPhone = (d.mobile || '').replace(/[^\d+]/g, '') || null;
      const driverLicense = d.license_number || null;

      // Owner: prefer vehicle's owner, then driver's transportOwner
      let ownerIdVal = v.owner_id;
      let ownerNameVal = v.owner?.owner_name || null;
      let ownerPhoneVal = v.owner?.mobile || null;
      let ownerGstVal = v.owner?.gstin || null;
      if (!ownerIdVal && d.transport_owner_id) {
        const dOwner = d.transportOwner || null;
        if (dOwner) {
          ownerIdVal = dOwner.owner_id;
          ownerNameVal = dOwner.owner_name;
          ownerPhoneVal = dOwner.mobile;
          ownerGstVal = dOwner.gstin;
        }
      }

      const unit = {
        vehicleId: v.vehicle_id,
        vehicleNumber: v.vehicle_number,
        vehicleType: v.vehicle_type,
        vehicleSize,
        vehicleName: v.vehicle_name,
        driverId: d.driver_id,
        driverName: d.driver_name,
        driverPhone,
        driverLicense,
        ownerId: ownerIdVal,
        ownerName: ownerNameVal,
        ownerPhone: ownerPhoneVal,
        ownerGst: ownerGstVal,
        status: 'READY_FOR_DISPATCH',
      };
      pairedUnits.push(unit);
    }

    // ── Search filter (case-insensitive across pairedUnits fields) ────────────
    let filtered = pairedUnits;
    if (term) {
      filtered = pairedUnits.filter((p) =>
        p.vehicleNumber.toLowerCase().includes(term) ||
        p.vehicleType.toLowerCase().includes(term) ||
        (p.vehicleSize != null && String(p.vehicleSize).toLowerCase().includes(term)) ||
        (p.vehicleName || '').toLowerCase().includes(term) ||
        p.driverName.toLowerCase().includes(term) ||
        (p.driverPhone || '').toLowerCase().includes(term) ||
        (p.ownerName || '').toLowerCase().includes(term) ||
        (p.ownerPhone || '').toLowerCase().includes(term)
      );
    }

    // ── Derive vehicles[]/drivers[]/owners[] from pairedUnits ────────────────
    const vehiclesDerived = [];
    const driversDerived = [];
    const ownerMap = new Map();

    for (const p of filtered) {
      // Vehicle entry
      if (!vehiclesDerived.some((v) => v.vehicleId === p.vehicleId)) {
        vehiclesDerived.push({
          type: 'vehicle',
          id: p.vehicleId,
          vehicleId: p.vehicleId,
          vehicleNumber: p.vehicleNumber,
          vehicleType: p.vehicleType,
          vehicleName: p.vehicleName,
          capacityKg: p.vehicleSize,
          baseLocation: null,
          assignedDriver: {
            driverId: p.driverId,
            driverName: p.driverName,
            driverPhone: p.driverPhone,
            driverLicense: p.driverLicense,
          },
          assignedOwner: p.ownerId ? { ownerId: p.ownerId, ownerName: p.ownerName } : null,
          canHire: p.canHire,
          hireBlockers: p.hireBlockers,
          hireWarnings: p.hireWarnings,
          warnings: p.warnings,
          readiness: p.readiness,
          readiness_state: p.readiness_state,
          readiness_label: p.readiness_label,
          readiness_reasons: p.readiness_reasons,
          gate: p.gate,
        });
      }
      // Driver entry
      if (!driversDerived.some((d) => d.driverId === p.driverId)) {
        driversDerived.push({
          type: 'driver',
          id: p.driverId,
          driverId: p.driverId,
          driverName: p.driverName,
          driverCode: null,
          driverPhone: p.driverPhone,
          driverLicense: p.driverLicense,
          inNoVehiclePool: false,
          pairedVehicle: {
            vehicleId: p.vehicleId,
            vehicleNumber: p.vehicleNumber,
            vehicleType: p.vehicleType,
            vehicleName: p.vehicleName,
          },
          assignedOwner: p.ownerId ? { ownerId: p.ownerId, ownerName: p.ownerName } : null,
          canHire: p.driverReadiness?.canHire ?? false,
          hireBlockers: p.driverReadiness?.hireBlockers || [],
          hireWarnings: p.driverReadiness?.hireWarnings || [],
          warnings: p.driverReadiness?.warnings || [],
          readiness: p.driverReadiness || null,
          readiness_state: p.driverReadiness?.state || null,
          readiness_label: p.driverReadiness?.state_label || null,
          readiness_reasons: p.driverReadiness?.readiness_reasons || [],
          gate: p.driverReadiness?.gate || null,
        });
      }
      // Owner entry (aggregate readyPairCount)
      if (p.ownerId) {
        const oid = String(p.ownerId);
        if (!ownerMap.has(oid)) {
          ownerMap.set(oid, {
            type: 'owner',
            id: p.ownerId,
            ownerId: p.ownerId,
            ownerName: p.ownerName,
            ownerPhone: p.ownerPhone,
            ownerGst: p.ownerGst,
            companyName: ownerById.get(Number(p.ownerId))?.company_name || null,
            ownedVehicles: [],
            ownedDrivers: [],
            readyPairCount: 0,
          });
        }
        const o = ownerMap.get(oid);
        o.readyPairCount += 1;
        if (!o.ownerPhone && p.ownerPhone) o.ownerPhone = p.ownerPhone;
        if (!o.ownerGst && p.ownerGst) o.ownerGst = p.ownerGst;
        // Add vehicle if not present
        if (!o.ownedVehicles.some((v) => v.vehicleId === p.vehicleId)) {
          o.ownedVehicles.push({
            vehicleId: p.vehicleId,
            vehicleNumber: p.vehicleNumber,
            vehicleType: p.vehicleType,
            vehicleName: p.vehicleName,
            assignedDriver: { driverId: p.driverId, driverName: p.driverName },
          });
        }
        // Add driver if not present
        if (!o.ownedDrivers.some((d) => d.driverId === p.driverId)) {
          o.ownedDrivers.push({
            driverId: p.driverId,
            driverName: p.driverName,
            driverCode: null,
            inNoVehiclePool: false,
          });
        }
      }
    }

    const ownersDerived = Array.from(ownerMap.values());

    // Sort: vehicles first, then drivers, then owners
    const sortOrder = { vehicle: 0, driver: 1, owner: 2 };
    const allSorted = [...vehiclesDerived, ...driversDerived, ...ownersDerived].sort((a, b) =>
      (sortOrder[a.type] ?? 9) - (sortOrder[b.type] ?? 9) ||
      (a.vehicleName || '').localeCompare(b.vehicleName || '') ||
      (a.driverName || '').localeCompare(b.driverName || '') ||
      (a.ownerName || '').localeCompare(b.ownerName || '')
    );

    return {
      pairedUnits: filtered,
      vehicles: allSorted.filter((e) => e.type === 'vehicle'),
      drivers: allSorted.filter((e) => e.type === 'driver'),
      owners: allSorted.filter((e) => e.type === 'owner'),
    };
  }

  /**
   * Connected fleet search with 3-condition pairing and tripId exclusion.
   *
   * Returns { pairedUnits, vehicles, drivers, owners } where every entry is
   * a strictly-paired unit: (Available Vehicle + Assigned Available Driver + Owner).
   * Excludes fleet busy on other active trips/hires/bookings, with optional
   * tripId exclusion so a partially-assigned trip doesn't block itself.
   */
  async searchConnectedPairedFleet({ q, ownerId, tripId } = {}) {
    const term = String(q || '').trim().toLowerCase();
    const ownerFilter = toOptionalId(ownerId);
    const numericTripId = toOptionalId(tripId);

    // The current trip is the one being hired for, so its own live rows must
    // never hide the fleet. Resolve its booking/request aliases so those rows
    // can be excluded too (all four tables share the same reference code).
    let currentTrip = null;
    if (numericTripId && typeof this.prisma.trip?.findUnique === 'function') {
      try {
        currentTrip = await this.prisma.trip.findUnique({
          where: { trip_id: numericTripId },
          select: {
            trip_id: true,
            vehicle_id: true,
            driver_id: true,
            booking_id: true,
            booking: { select: { booking_id: true, booking_reference: true, reference_code: true } },
          },
        });
      } catch (err) {
        if (err?.code !== 'P2021' && !isMissingColumnError(err)) throw err;
      }
    }
    const currentBookingId = toOptionalId(
      currentTrip?.booking_id ?? currentTrip?.booking?.booking_id
    );
    const currentRequestCode =
      currentTrip?.booking?.reference_code ||
      currentTrip?.booking?.booking_reference ||
      null;

    // Only LIVE commitments are busy. In particular PENDING, COMPLETED,
    // DELIVERED, CANCELLED and quote-stage rows never hide capacity.
    const stringBusyStatuses = [
      ...new Set([
        ...ACTIVE_COMMITMENT_STATUSES,
        ...ACTIVE_COMMITMENT_STATUSES.map((status) => status.toLowerCase()),
      ]),
    ];
    const bookingBusyStatuses = [
      ...new Set([
        ...stringBusyStatuses,
        // Legacy/booking-specific spellings of the same live commitments.
        'CONFIRMED',
        'confirmed',
        'DRIVER_ASSIGNED',
        'driver_assigned',
        'PICKUP_STARTED',
        'pickup_started',
        'PICKUP_COMPLETED',
        'pickup_completed',
        'OUT_FOR_DELIVERY',
        'out_for_delivery',
      ]),
    ];

    const tripWhere = { status: { in: [...TRIP_ACTIVE_COMMITMENT_STATUSES] } };
    const hireWhere = { status: { in: stringBusyStatuses } };
    const bookingWhere = { status: { in: bookingBusyStatuses } };
    const requestWhere = { status: { in: [...REQUEST_ACTIVE_COMMITMENT_STATUSES] } };

    if (numericTripId) {
      tripWhere.trip_id = { not: numericTripId };
      hireWhere.trip_id = { not: numericTripId };
    }
    if (currentBookingId) bookingWhere.booking_id = { not: currentBookingId };
    if (currentRequestCode) requestWhere.referenceCode = { not: currentRequestCode };

    // ── Collect busy vehicle/driver IDs from OTHER active operations ──
    const [busyTrips, busyHires, busyBookings, busyRequests] = await Promise.all([
      safeOptionalFindMany(this.prisma, 'trip', {
        where: tripWhere,
        select: { trip_id: true, vehicle_id: true, driver_id: true, status: true },
      }),
      safeOptionalFindMany(this.prisma, 'vehicleHire', {
        where: hireWhere,
        select: { trip_id: true, vehicle_id: true, driver_id: true, status: true },
      }),
      safeOptionalFindMany(this.prisma, 'booking', {
        where: bookingWhere,
        select: { booking_id: true, vehicle_id: true, driver_id: true, status: true },
      }),
      safeOptionalFindMany(this.prisma, 'transportRequest', {
        where: requestWhere,
        select: { referenceCode: true, assignedVehicleId: true, assignedDriverId: true, status: true },
      }),
    ]);

    const busyVehicleIds = new Set();
    const busyDriverIds = new Set();
    const markBusy = (row, vehicleKey = 'vehicle_id', driverKey = 'driver_id') => {
      if (!row) return;
      const vehicleId = toOptionalId(row[vehicleKey]);
      const driverId = toOptionalId(row[driverKey]);
      if (vehicleId) busyVehicleIds.add(vehicleId);
      if (driverId) busyDriverIds.add(driverId);
    };

    for (const row of busyTrips || []) markBusy(row);
    for (const row of busyHires || []) markBusy(row);
    for (const row of busyBookings || []) markBusy(row);
    for (const row of busyRequests || []) {
      markBusy(row, 'assignedVehicleId', 'assignedDriverId');
    }

    // ── Fetch the EXACT same masters as /admin/vehicles + /admin/drivers ──
    // All vehicles, all drivers and all vendors are read in parallel. No Prisma
    // status filter is applied here; the three conditions are evaluated in JS so
    // casing, legacy NULLs and either side of the driver link are all handled.
    const [vehicles, drivers, owners, activeAssignments] = await Promise.all([
      this.prisma.transportVehicle.findMany({
        orderBy: { vehicle_number: 'asc' },
        include: { driver: true, owner: true },
      }),
      this.prisma.driver.findMany({
        orderBy: { driver_name: 'asc' },
        include: { currentVehicle: true, transportOwner: true },
      }),
      safeOptionalFindMany(this.prisma, 'vehicleOwner', {
        orderBy: { owner_name: 'asc' },
      }),
      safeOptionalFindMany(this.prisma, 'vehicleAssignment', {
        where: { status: 'active' },
        select: { vehicle_id: true, driver_id: true, status: true },
      }),
    ]);

    // ── Build fast lookup maps for bidirectional pairing ──
    const vehicleById = new Map(
      (vehicles || [])
        .map((v) => [toOptionalId(v.vehicle_id ?? v.id), v])
        .filter(([id]) => id)
    );
    const driverById = new Map(
      (drivers || [])
        .map((d) => [toOptionalId(d.driver_id ?? d.id), d])
        .filter(([id]) => id)
    );
    const declaredVehicleId = (driver) => toOptionalId(
      driver?.current_vehicle_id ??
        driver?.currentVehicleId ??
        driver?.currentVehicle?.vehicle_id
    );

    // Owner lookup by id from the explicit owner table and both relations.
    const ownerById = new Map();
    const collectOwner = (o) => {
      const ownerId = toOptionalId(o?.owner_id ?? o?.id);
      if (ownerId) ownerById.set(ownerId, o);
    };
    (owners || []).forEach(collectOwner);
    (vehicles || []).forEach((v) => collectOwner(v.owner));
    (drivers || []).forEach((d) => collectOwner(d.transportOwner));

    // ── Resolve explicit Vehicle <-> Driver pairing (one pair per driver) ──
    // Authority order: driver.current_vehicle_id (reverse), active
    // vehicle_assignment, then transport_vehicles.driver_id (forward). Reverse
    // wins because that is the live relation maintained by assignment APIs.
    const pairByVehicleId = new Map();
    const pairByDriverId = new Map();
    const registerPair = (vehicleId, driverId, source) => {
      const vId = toOptionalId(vehicleId);
      const dId = toOptionalId(driverId);
      if (!vId || !dId) return false;
      if (pairByVehicleId.has(vId) || pairByDriverId.has(dId)) return false;

      const vehicle = vehicleById.get(vId);
      const driver = driverById.get(dId);
      if (!vehicle || !driver) return false;

      // A forward/explicit link must not override a driver already pointing at
      // a different vehicle; that would create a second pair for one driver.
      const driverDeclaredVehicleId = declaredVehicleId(driver);
      if (source !== 'reverse' && driverDeclaredVehicleId && driverDeclaredVehicleId !== vId) {
        return false;
      }

      pairByVehicleId.set(vId, { vehicle, driver, source });
      pairByDriverId.set(dId, { vehicle, driver, source });
      return true;
    };

    // Reverse link first: driver.current_vehicle_id is the live relation.
    for (const driver of drivers || []) {
      const driverId = toOptionalId(driver.driver_id ?? driver.id);
      const reverseVehicleId = declaredVehicleId(driver);
      if (driverId && reverseVehicleId) registerPair(reverseVehicleId, driverId, 'reverse');
    }
    for (const assignment of activeAssignments || []) {
      registerPair(
        assignment.vehicle_id ?? assignment.vehicleId,
        assignment.driver_id ?? assignment.driverId,
        'assignment'
      );
    }
    for (const vehicle of vehicles || []) {
      registerPair(
        vehicle.vehicle_id ?? vehicle.id,
        vehicle.driver_id ?? vehicle.driverId,
        'forward'
      );
    }

    // ── Legacy owner-level pairing when no explicit driver link was stored ──
    // Many real masters (especially older registrations) only persist the
    // owner on both rows. Pair the vehicle and driver ONLY when the owner has
    // exactly one available vehicle still needing a driver and exactly one
    // available, unpaired driver. Any ambiguity is left out rather than
    // guessing a wrong driver.
    const fallbackVehiclesByOwner = new Map();
    for (const vehicle of vehicles || []) {
      const vehicleId = toOptionalId(vehicle.vehicle_id ?? vehicle.id);
      if (!vehicleId || pairByVehicleId.has(vehicleId)) continue;
      // A declared (even if stale) driver link is an explicit assignment; do
      // not silently replace it with a different owner-level driver.
      if (toOptionalId(vehicle.driver_id ?? vehicle.driverId)) continue;
      const ownerIdVal = toOptionalId(vehicle.owner_id);
      if (!ownerIdVal) continue;
      if (!isVehicleOperationallyAvailable(vehicle, busyVehicleIds)) continue;
      if (!fallbackVehiclesByOwner.has(ownerIdVal)) fallbackVehiclesByOwner.set(ownerIdVal, []);
      fallbackVehiclesByOwner.get(ownerIdVal).push(vehicle);
    }

    const fallbackDriversByOwner = new Map();
    for (const driver of drivers || []) {
      const driverId = toOptionalId(driver.driver_id ?? driver.id);
      if (!driverId || pairByDriverId.has(driverId)) continue;
      if (declaredVehicleId(driver)) continue;
      const ownerIdVal = toOptionalId(driver.transport_owner_id);
      if (!ownerIdVal) continue;
      if (!isDriverOperationallyAvailable(driver, busyDriverIds)) continue;
      if (!fallbackDriversByOwner.has(ownerIdVal)) fallbackDriversByOwner.set(ownerIdVal, []);
      fallbackDriversByOwner.get(ownerIdVal).push(driver);
    }

    for (const [ownerIdVal, ownerVehicles] of fallbackVehiclesByOwner) {
      const ownerDrivers = fallbackDriversByOwner.get(ownerIdVal) || [];
      if (ownerVehicles.length !== 1 || ownerDrivers.length !== 1) continue;
      registerPair(
        ownerVehicles[0].vehicle_id ?? ownerVehicles[0].id,
        ownerDrivers[0].driver_id ?? ownerDrivers[0].id,
        'owner-fallback'
      );
    }

    // ── Project every resolved pair after applying the 3 conditions ──
    const pairedUnits = [];
    for (const v of vehicles || []) {
      const vehicleId = toOptionalId(v.vehicle_id ?? v.id);
      if (!vehicleId) continue;

      // Condition 1: vehicle is operationally available.
      if (!isVehicleOperationallyAvailable(v, busyVehicleIds)) continue;

      // Condition 2: a paired driver was resolved from one of the stored links.
      const pair = pairByVehicleId.get(vehicleId);
      if (!pair) continue;
      const pairedDriver = pair.driver;
      const pairedDriverId = toOptionalId(pairedDriver.driver_id ?? pairedDriver.id);
      if (!pairedDriverId) continue;

      // Condition 3: that same driver is operationally available.
      if (!isDriverOperationallyAvailable(pairedDriver, busyDriverIds)) continue;

      // Resolve the linked transport owner (vehicle vendor). Vehicle owner is
      // authoritative; the driver's transport owner is the legacy fallback.
      let ownerIdVal = toOptionalId(v.owner_id);
      let ownerRecord = ownerIdVal ? ownerById.get(ownerIdVal) : null;
      if (!ownerRecord) ownerRecord = v.owner || null;

      const driverOwnerId = toOptionalId(pairedDriver.transport_owner_id);
      if (!ownerRecord && driverOwnerId) {
        ownerRecord = pairedDriver.transportOwner || ownerById.get(driverOwnerId) || null;
        ownerIdVal = driverOwnerId;
      }
      if (ownerRecord && !ownerIdVal) ownerIdVal = toOptionalId(ownerRecord.owner_id);

      const now = new Date();
      const readinessVehicle = { ...v, driver: pairedDriver };
      const vehicleReadiness = fleetReadiness.computeVehicleReadiness(readinessVehicle, {
        now,
        active_trip: null,
      });
      const driverReadiness = fleetReadiness.computeDriverReadiness(pairedDriver, {
        now,
        active_trip: null,
        assigned_vehicle: readinessVehicle,
      });

      pairedUnits.push({
        vehicleId,
        vehicleNumber: v.vehicle_number || '',
        vehicleType: v.vehicle_type || 'TRUCK',
        vehicleSize: v.body_type || v.capacity_kg || v.capacity_volume || v.vehicle_size || '',
        vehicleName: v.vehicle_name || '',
        driverId: pairedDriverId,
        driverName: pairedDriver.driver_name || pairedDriver.name || '',
        driverPhone:
          pairedDriver.mobile ||
          pairedDriver.phone ||
          pairedDriver.alternate_mobile ||
          '',
        driverLicense: pairedDriver.license_number || '',
        ownerId: ownerIdVal || null,
        ownerName: ownerRecord?.owner_name || '',
        ownerPhone: ownerRecord?.mobile || '',
        ownerGst: ownerRecord?.gst_number || ownerRecord?.gstin || '',
        status: 'READY_FOR_DISPATCH',
        canHire: vehicleReadiness.canHire && driverReadiness.canHire,
        hireBlockers: [...vehicleReadiness.hireBlockers, ...driverReadiness.hireBlockers],
        hireWarnings: [...vehicleReadiness.hireWarnings, ...driverReadiness.hireWarnings],
        warnings: [...vehicleReadiness.warnings, ...driverReadiness.warnings],
        readiness: vehicleReadiness,
        readiness_state: vehicleReadiness.state,
        readiness_label: vehicleReadiness.state_label,
        readiness_reasons: vehicleReadiness.readiness_reasons,
        driverMissingOnTrip: false,
        driver_missing_on_trip: false,
        gate: {
          canHire: vehicleReadiness.canHire && driverReadiness.canHire,
          blockers: [...vehicleReadiness.hireBlockers, ...driverReadiness.hireBlockers],
          warnings: [...vehicleReadiness.hireWarnings, ...driverReadiness.hireWarnings],
        },
        driverReadiness,
      });
    }

    // Stable display order: plate number, then driver name.
    pairedUnits.sort((a, b) =>
      String(a.vehicleNumber).localeCompare(String(b.vehicleNumber)) ||
      String(a.driverName).localeCompare(String(b.driverName))
    );

    // ── Owner filter ──
    let filtered = ownerFilter !== null ? pairedUnits.filter((p) => p.ownerId === ownerFilter) : pairedUnits;

    // ── Search filter (case-insensitive across pairedUnits fields) ──
    if (term) {
      filtered = filtered.filter((p) =>
        p.vehicleNumber.toLowerCase().includes(term) ||
        p.vehicleType.toLowerCase().includes(term) ||
        (p.vehicleSize != null && String(p.vehicleSize).toLowerCase().includes(term)) ||
        (p.vehicleName || '').toLowerCase().includes(term) ||
        p.driverName.toLowerCase().includes(term) ||
        (p.driverPhone || '').toLowerCase().includes(term) ||
        (p.ownerName || '').toLowerCase().includes(term) ||
        (p.ownerPhone || '').toLowerCase().includes(term)
      );
    }

    // ── Derive vehicles[]/drivers[]/owners[] from filtered pairs ──
    const vehiclesDerived = [];
    const driversDerived = [];
    const ownerMap = new Map();

    for (const p of filtered) {
      // Vehicle entry
      if (!vehiclesDerived.some((v) => v.vehicleId === p.vehicleId)) {
        vehiclesDerived.push({
          type: 'vehicle',
          id: p.vehicleId,
          vehicleId: p.vehicleId,
          vehicleNumber: p.vehicleNumber,
          vehicleType: p.vehicleType,
          vehicleName: p.vehicleName,
          capacityKg: p.vehicleSize,
          baseLocation: null,
          assignedDriver: {
            driverId: p.driverId,
            driverName: p.driverName,
            driverPhone: p.driverPhone,
            driverLicense: p.driverLicense,
          },
          assignedOwner: p.ownerId ? { ownerId: p.ownerId, ownerName: p.ownerName } : null,
        });
      }
      // Driver entry
      if (!driversDerived.some((d) => d.driverId === p.driverId)) {
        driversDerived.push({
          type: 'driver',
          id: p.driverId,
          driverId: p.driverId,
          driverName: p.driverName,
          driverCode: null,
          driverPhone: p.driverPhone,
          driverLicense: p.driverLicense,
          inNoVehiclePool: false,
          pairedVehicle: {
            vehicleId: p.vehicleId,
            vehicleNumber: p.vehicleNumber,
            vehicleType: p.vehicleType,
            vehicleName: p.vehicleName,
          },
          assignedOwner: p.ownerId ? { ownerId: p.ownerId, ownerName: p.ownerName } : null,
        });
      }
      // Owner entry (aggregate readyPairCount)
      if (p.ownerId) {
        const oid = String(p.ownerId);
        if (!ownerMap.has(oid)) {
          ownerMap.set(oid, {
            type: 'owner',
            id: p.ownerId,
            ownerId: p.ownerId,
            ownerName: p.ownerName,
            ownerPhone: p.ownerPhone,
            ownerGst: p.ownerGst,
            companyName: ownerById.get(Number(p.ownerId))?.company_name || null,
            ownedVehicles: [],
            ownedDrivers: [],
            readyPairCount: 0,
          });
        }
        const o = ownerMap.get(oid);
        o.readyPairCount += 1;
        if (!o.ownerPhone && p.ownerPhone) o.ownerPhone = p.ownerPhone;
        if (!o.ownerGst && p.ownerGst) o.ownerGst = p.ownerGst;
        if (!o.ownedVehicles.some((v) => v.vehicleId === p.vehicleId)) {
          o.ownedVehicles.push({
            vehicleId: p.vehicleId,
            vehicleNumber: p.vehicleNumber,
            vehicleType: p.vehicleType,
            vehicleName: p.vehicleName,
            assignedDriver: { driverId: p.driverId, driverName: p.driverName },
          });
        }
        if (!o.ownedDrivers.some((d) => d.driverId === p.driverId)) {
          o.ownedDrivers.push({
            driverId: p.driverId,
            driverName: p.driverName,
            driverCode: null,
            inNoVehiclePool: false,
          });
        }
      }
    }

    const ownersDerived = Array.from(ownerMap.values());

    // Sort: vehicles first, then drivers, then owners
    const sortOrder = { vehicle: 0, driver: 1, owner: 2 };
    const allSorted = [...vehiclesDerived, ...driversDerived, ...ownersDerived].sort((a, b) =>
      (sortOrder[a.type] ?? 9) - (sortOrder[b.type] ?? 9) ||
      (a.vehicleName || '').localeCompare(b.vehicleName || '') ||
      (a.driverName || '').localeCompare(b.driverName || '') ||
      (a.ownerName || '').localeCompare(b.ownerName || '')
    );

    const result = {
      pairedUnits: filtered,
      vehicles: allSorted.filter((e) => e.type === 'vehicle'),
      drivers: allSorted.filter((e) => e.type === 'driver'),
      owners: allSorted.filter((e) => e.type === 'owner'),
    };

    return result;
  }

  /**
   * Hire a vehicle onto a Trip (operational hire).
   * Uses FOR UPDATE row locks inside a transaction to prevent race conditions.
   * Input: { vehicleId, driverId, ownerId?, billingModel, grossHireInr, commissionInr }
   */
  async hireVehicleTrip(tripId, input = {}, user = null) {
    const { vehicleId, driverId, ownerId, billingModel, grossHireInr, commissionInr } = input;

    // ── Validate required inputs ─────────────────────────────────────
    if (!vehicleId || !driverId) {
      throw new ValidationError('Vehicle and driver are required for trip hire.');
    }

    const trip = await this.prisma.trip.findUnique({
      where: { trip_id: tripId },
      include: {
        vehicle: { select: { vehicle_id: true, vehicle_number: true, vehicle_type: true } },
        driver: { select: { driver_id: true, driver_name: true } },
        transportOwner: { select: { owner_id: true, owner_name: true } },
        booking: { select: { booking_id: true, booking_reference: true } },
        enquiry: { select: { enquiry_id: true, reference_code: true } },
      },
    });

    if (!trip) return null;

    // Check trip is in hire-ready state
    const HIRE_READY_STATUSES = ['PENDING', 'WAITING_FOR_VEHICLE', 'ASSIGNED'];
    if (!HIRE_READY_STATUSES.includes(trip.status)) {
      throw new ValidationError(
        `A vehicle can be hired only when the trip is ${HIRE_READY_STATUSES.join(' or ')}. This trip is ${trip.status}.`
      );
    }

    // ── 3-condition pairing guard (FOR UPDATE inside transaction) ──────────
    // Must be inside the same transaction as the legacy hire to prevent race.
    // We delegate to legacyHireService which runs in its own transaction,
    // so we add a pre-check here and the legacy service also validates.
    const vehicle = await this._lockVehicle(this.prisma, vehicleId);
    if (!vehicle) {
      throw new ValidationError('Selected vehicle was not found in the fleet.');
    }
    if (vehicle.is_available !== true || vehicle.current_status !== 'available') {
      throw new ValidationError('Selected vehicle must have an assigned, available driver');
    }
    if (vehicle.driver_id !== driverId) {
      throw new ValidationError('Selected vehicle must have an assigned, available driver');
    }
    if (await this._vehicleOccupied(this.prisma, vehicleId)) {
      throw new ValidationError('Selected vehicle is currently on an active trip or hire');
    }

    const driver = await this._lockDriver(this.prisma, driverId);
    if (!driver) {
      throw new ValidationError('Selected driver was not found in the fleet.');
    }
    if (driver.is_available !== true || driver.status !== 'available') {
      throw new ValidationError('Selected vehicle must have an assigned, available driver');
    }
    if (await this._driverOccupied(this.prisma, driverId)) {
      throw new ValidationError('Selected driver is currently on an active trip or hire');
    }

    // ── Use legacy hire service for the full transactional hire ──────
    // Map our simple input to the legacy service's expected input
    const legacyInput = {
      vehicle_id: vehicleId,
      driver_id: driverId,
      vendor_id: ownerId || trip.transport_owner_id || trip.vehicle?.owner_id,
      billing_to: billingModel === 'CONTRACT' ? 'VEHICLE_VENDOR' : 'CONSIGNEE',
      business_model: billingModel || 'CONTRACT',
      rate_basis: 'FIXED',
      rate_value: grossHireInr || 0,
      rate_quantity: 1,
      rate_unit: 'day',
      commission_type: 'AMOUNT',
      commission_rate: commissionInr || 0,
      commission_amount: commissionInr || 0,
      gross_hire: grossHireInr || 0,
    };

    return this.legacyHireService.hireVehicle(tripId, legacyInput, user);
  }

  /**
   * Hire a real vehicle+driver onto the request and send the itemized final
   * quote. One transaction, FOR UPDATE row locks, stale @unique pairings
   * cleared before linking (never P2002 on re-pair).
   *
   * @returns {Promise<null | {ok:false, errors?:Array, conflict?:{code,message}} | {ok:true, enquiry:object, totals:object}>}
   */
  async hireAndQuote(code, input = {}, { appOrigin } = {}) {
    const errors = validateHireInput(input);
    if (errors.length) return { ok: false, errors };

    const referenceCode = normalizeRequestCode(code);
    if (!referenceCode) return null;

    const vehicleId = toNonNegativeInt(input.vehicleId);
    const driverId = toNonNegativeInt(input.driverId);
    const totals = computeQuote({ ...input, billingModel: String(input.billingModel || 'CONTRACT').toUpperCase() });
    const additionalChargeNote = String(input.additionalChargeNote || '').trim().slice(0, 160) || null;

    const conflict = (code2, message) => ({ ok: false, conflict: { code: code2, message } });

    const outcome = await this.prisma.$transaction(async (tx) => {
      const request = await this._lockRequest(tx, referenceCode);
      if (!request) return null;

      if (BOOKED_STATUSES.has(request.status)) {
        return conflict('ALREADY_BOOKED', 'This request is already a confirmed booking and cannot be re-quoted.');
      }
      if (request.status === 'CANCELLED' || request.status === 'DELIVERED') {
        return conflict('REQUEST_CLOSED', 'This request is closed and can no longer be quoted.');
      }

      const vehicle = await this._lockVehicle(tx, vehicleId);
      if (!vehicle) {
        return { ok: false, errors: [{ field: 'vehicleId', message: 'Selected vehicle was not found in the fleet.' }] };
      }
      const otherReservation = await tx.transportRequest.findFirst({
        where: {
          assignedVehicleId: vehicleId,
          referenceCode: { not: referenceCode },
          status: 'QUOTE_SENT',
        },
        select: { referenceCode: true },
      });
      if (otherReservation) {
        return conflict(
          'VEHICLE_UNAVAILABLE',
          `Vehicle ${vehicle.vehicle_number} is reserved for ${otherReservation.referenceCode}.`
        );
      }
      const reservedForThis =
        vehicle.current_status === 'reserved' && request.assignedVehicleId === vehicleId;
      if (vehicle.is_available !== true || (vehicle.current_status !== 'available' && !reservedForThis)) {
        return conflict('VEHICLE_UNAVAILABLE', `Vehicle ${vehicle.vehicle_number} is not available for hire.`);
      }
      if (await this._vehicleOccupied(tx, vehicleId)) {
        return conflict('VEHICLE_UNAVAILABLE', `Vehicle ${vehicle.vehicle_number} is currently on an active trip or hire.`);
      }

      const driver = await this._lockDriver(tx, driverId);
      if (!driver) {
        return { ok: false, errors: [{ field: 'driverId', message: 'Selected driver was not found in the fleet.' }] };
      }
      if (driver.is_available !== true || driver.status !== 'available') {
        return conflict('DRIVER_UNAVAILABLE', `Driver ${driver.driver_name} is not available for hire.`);
      }
      if (await this._driverOccupied(tx, driverId)) {
        return conflict('DRIVER_UNAVAILABLE', `Driver ${driver.driver_name} is currently on an active trip or hire.`);
      }
      const driverReservedElsewhere = await tx.transportRequest.findFirst({
        where: {
          assignedDriverId: driverId,
          referenceCode: { not: referenceCode },
          status: 'QUOTE_SENT',
        },
        select: { referenceCode: true },
      });
      if (driverReservedElsewhere) {
        return conflict(
          'DRIVER_UNAVAILABLE',
          `Driver ${driver.driver_name} is reserved for ${driverReservedElsewhere.referenceCode}.`
        );
      }
      // Re-hire with a different vehicle: release this request's old soft hold.
      if (request.assignedVehicleId && request.assignedVehicleId !== vehicleId) {
        await this._releaseVehicleReservation(tx, request.assignedVehicleId);
      }

      // ── SAFEGUARD 1: clear stale @unique pairings BEFORE linking ──
      // drivers.current_vehicle_id and transport_vehicles.driver_id pairings
      // are maintained from both sides; a stale link on either side would
      // trip a unique constraint (P2002) when we link the new pair. Clearing
      // first (scoped to rows other than the ones being linked) makes
      // re-pairing atomic and idempotent.
      await tx.transportVehicle.updateMany({
        where: { driver_id: driverId, vehicle_id: { not: vehicleId } },
        data: { driver_id: null },
      });
      await tx.driver.updateMany({
        where: { current_vehicle_id: vehicleId, driver_id: { not: driverId } },
        data: { current_vehicle_id: null },
      });

      // Compute structured customer quotation (authoritative server-side math).
      const structuredQuote = computeStructuredQuote({
        rateType: input.rateType,
        unitRateInr: input.unitRateInr,
        gstType: input.gstType,
        gstRatePercent: input.gstRatePercent,
        distanceKm: request.distanceKm,
        approxWeight: request.approxWeight,
        additionalChargeItems: input.additionalChargeItems,
        waitingDays: input.waitingDays,
      });

      const now = new Date();
      const quoteValidUntil = new Date(now.getTime() + structuredQuote.quotationValidityDays * 24 * 60 * 60 * 1000);
      const driverPhoneRaw = String(driver.mobile || '').replace(/[^\d+]/g, '');
      const driverTen = driverPhoneRaw.replace(/\D/g, '').slice(-10);
      const assignedDriverPhone = /^[6-9]\d{9}$/.test(driverTen)
        ? `+91${driverTen}`
        : driverPhoneRaw.slice(0, 20) || null;

      await tx.transportVehicle.update({
        where: { vehicle_id: vehicleId },
        data: { driver_id: driverId, current_status: 'reserved' },
      });
      await tx.driver.update({
        where: { driver_id: driverId },
        data: { current_vehicle_id: vehicleId },
      });

      let vendorName = request.vendorName || null;
      if (vehicle.owner_id) {
        const owner = await tx.vehicleOwner.findUnique({
          where: { owner_id: vehicle.owner_id },
          select: { owner_name: true },
        });
        if (owner?.owner_name) vendorName = owner.owner_name;
      }

      await tx.transportRequest.update({
        where: { id: request.id },
        data: {
          hireBillingModel: totals.billingModel,
          grossVehicleHireInr: totals.grossVehicleHireInr,
          commissionInr: totals.commissionInr,
          netVendorPayableInr: totals.netVendorPayableInr,
          assignedVehicleId: vehicleId,
          assignedDriverId: driverId,
          assignedVehicleNumber: String(vehicle.vehicle_number || '').toUpperCase().slice(0, 24),
          assignedDriverName: driver.driver_name,
          assignedDriverPhone,
          vendorName,
          baseFreightInr: structuredQuote.baseFreightInr,
          waitingDays: structuredQuote.waitingDays,
          waitingRatePerDayInr: totals.waitingRatePerDayInr,
          waitingChargeInr: structuredQuote.waitingChargeInr,
          additionalChargeInr: structuredQuote.additionalChargeInr,
          additionalChargeNote,
          finalQuoteInr: structuredQuote.totalBillingAmountInr,
          quotedAmountInr: structuredQuote.totalBillingAmountInr,
          quoteSentAt: now,
          quoteRejectedReason: null,
          status: 'QUOTE_SENT',
          isConfirmedBooking: false,
          // ── Structured quotation fields ──
          rateType: structuredQuote.rateType,
          unitRateInr: structuredQuote.unitRateInr,
          gstType: structuredQuote.gstType,
          gstRatePercent: structuredQuote.gstRatePercent,
          gstOnFreightInr: structuredQuote.gstOnFreightInr,
          quotationValidityDays: structuredQuote.quotationValidityDays || 15,
          quoteValidUntil,
          preparedByName: input.preparedByName || 'System Administrator',
          paymentScheduleType: input.paymentScheduleType || 'BOOKING_LOADING_BALANCE',
          paymentMilestones: input.paymentMilestones || [],
          additionalChargeItems: structuredQuote.additionalChargeItems,
          additionalChargesTaxInr: structuredQuote.additionalChargesTaxInr,
          totalBillingAmountInr: structuredQuote.totalBillingAmountInr,
        },
      });

      await tx.transportTimelineEvent.create({
        data: {
          requestId: request.id,
          stage: 'QUOTE_SENT',
          title: 'Vehicle Matched & Final Quote Sent',
          description:
            `Vehicle ${vehicle.vehicle_number} (${driver.driver_name}) allocated. ` +
            `Final Quote: ${formatInr(totals.finalQuoteInr)}`,
          locationLabel: shortenAddress(request.pickupAddress),
          occurredAt: now,
        },
      });

      const row = await tx.transportRequest.findUnique({
        where: { id: request.id },
        include: { timelineEvents: { orderBy: { occurredAt: 'asc' } } },
      });
      return { ok: true, row };
    });

    if (!outcome || outcome.ok === false) return outcome;

    const { row } = outcome;
    // Post-commit, non-blocking WhatsApp with the itemized quote.
    try {
      const body = buildQuoteWhatsAppBody(
        row,
        {
          ...totals,
          vehicleNumber: row.assignedVehicleNumber,
          vehicleType: row.vehicleType,
          driverName: row.assignedDriverName,
          additionalChargeNote,
        },
        appOrigin
      );
      this.whatsappService
        .dispatch({ enquiryId: row.id, customerPhone: row.customerPhone, body })
        .catch((err) => logger.warn(`[vehicle-hire-quote] WA quote dispatch failed: ${err.message}`));
    } catch (err) {
      logger.warn(`[vehicle-hire-quote] WA quote build failed: ${err.message}`);
    }

    // Emit real-time: QUOTE_SENT → admin-ops room.
    try {
      realtime.emitToAdmins('transport:updated', {
        requestId: row.referenceCode,
        enquiryId: row.referenceCode,
        bookingId: row.referenceCode,
        referenceCode: row.referenceCode,
        status: row.status,
        customerName: row.customerName,
        pickupAddress: row.pickupAddress,
        dropAddress: row.dropAddress,
        assignedVehicleNumber: row.assignedVehicleNumber,
        assignedDriverName: row.assignedDriverName,
        finalQuoteInr: row.finalQuoteInr,
        updatedAt: row.updatedAt,
      });
    } catch (err) {
      logger.warn({ err: err.message }, '[vehicle-hire-quote] transport:updated emit failed');
    }

    return { ok: true, enquiry: toEnquiryDTO(row), totals };
  }

  /**
   * Save quotation draft — persists structured quote config without
   * changing status to QUOTE_SENT, sending WhatsApp, or soft-reserving
   * vehicle/driver. Used by "Save Draft" button in the Quotation Builder.
   */
  async saveQuoteDraft(code, input = {}) {
    const referenceCode = normalizeRequestCode(code);
    if (!referenceCode) return null;

    const request = await this.prisma.transportRequest.findUnique({
      where: { referenceCode },
    });
    if (!request) return null;

    // Validate payment milestones
    const structuredQuote = computeStructuredQuote({
      rateType: input.rateType,
      unitRateInr: input.unitRateInr,
      gstType: input.gstType,
      gstRatePercent: input.gstRatePercent,
      distanceKm: request.distanceKm,
      approxWeight: request.approxWeight,
      additionalChargeItems: input.additionalChargeItems,
      waitingDays: input.waitingDays,
    });

    const milestoneValidation = validatePaymentMilestones(
      input.paymentMilestones || [],
      structuredQuote.totalBillingAmountInr
    );
    if (milestoneValidation.errors.length) {
      return { ok: false, errors: milestoneValidation.errors };
    }

    // Build payment milestones with auto-balance computed if needed
    let paymentMilestones = Array.isArray(input.paymentMilestones) ? input.paymentMilestones : [];
    const now = new Date();
    const quoteValidUntil = new Date(now.getTime() + (structuredQuote.quotationValidityDays || 15) * 24 * 60 * 60 * 1000);

    await this.prisma.transportRequest.update({
      where: { id: request.id },
      data: {
        rateType: structuredQuote.rateType,
        unitRateInr: structuredQuote.unitRateInr,
        gstType: structuredQuote.gstType,
        gstRatePercent: structuredQuote.gstRatePercent,
        gstOnFreightInr: structuredQuote.gstOnFreightInr,
        quotationValidityDays: structuredQuote.quotationValidityDays || 15,
        quoteValidUntil,
        preparedByName: input.preparedByName || null,
        paymentScheduleType: input.paymentScheduleType || 'BOOKING_LOADING_BALANCE',
        paymentMilestones,
        additionalChargeItems: structuredQuote.additionalChargeItems,
        additionalChargesTaxInr: structuredQuote.additionalChargesTaxInr,
        totalBillingAmountInr: structuredQuote.totalBillingAmountInr,
        // Persist legacy fields for backward compatibility
        baseFreightInr: structuredQuote.baseFreightInr,
        waitingDays: structuredQuote.waitingDays,
        waitingChargeInr: structuredQuote.waitingChargeInr,
        additionalChargeInr: structuredQuote.additionalChargeInr,
        finalQuoteInr: structuredQuote.totalBillingAmountInr,
        quotedAmountInr: structuredQuote.totalBillingAmountInr,
      },
    });

    return { ok: true, totalBillingAmountInr: structuredQuote.totalBillingAmountInr };
  }

  /**
   * Send final quotation — persists structured quote on the request,
   * transitions status to QUOTE_SENT, emits timeline event, WhatsApp + socket.
   * No vehicle or driver is required. Legacy hire-and-quote delegates here.
   */
  async sendQuote(code, input = {}, { appOrigin } = {}) {
    const referenceCode = normalizeRequestCode(code);
    if (!referenceCode) return null;

    const request = await this.prisma.transportRequest.findUnique({
      where: { referenceCode },
    });
    if (!request) return null;

    // Validate payment milestones first
    const structuredQuote = computeStructuredQuote({
      rateType: input.rateType,
      unitRateInr: input.unitRateInr,
      gstType: input.gstType,
      gstRatePercent: input.gstRatePercent,
      distanceKm: request.distanceKm,
      approxWeight: request.approxWeight,
      additionalChargeItems: input.additionalChargeItems,
      waitingDays: input.waitingDays,
    });

    const milestoneValidation = validatePaymentMilestones(
      input.paymentMilestones || [],
      structuredQuote.totalBillingAmountInr
    );
    if (milestoneValidation.errors.length) {
      return { ok: false, errors: milestoneValidation.errors };
    }

    // Build payment milestones with auto-balance computed if needed
    const paymentMilestones = Array.isArray(input.paymentMilestones) ? input.paymentMilestones : [];
    const now = new Date();
    const quoteValidUntil = new Date(now.getTime() + (structuredQuote.quotationValidityDays || 15) * 24 * 60 * 60 * 1000);

    await this.prisma.transportRequest.update({
      where: { id: request.id },
      data: {
        rateType: structuredQuote.rateType,
        unitRateInr: structuredQuote.unitRateInr,
        gstType: structuredQuote.gstType,
        gstRatePercent: structuredQuote.gstRatePercent,
        gstOnFreightInr: structuredQuote.gstOnFreightInr,
        quotationValidityDays: structuredQuote.quotationValidityDays || 15,
        quoteValidUntil,
        preparedByName: input.preparedByName || 'System Administrator',
        paymentScheduleType: input.paymentScheduleType || 'BOOKING_LOADING_BALANCE',
        paymentMilestones,
        additionalChargeItems: structuredQuote.additionalChargeItems,
        additionalChargesTaxInr: structuredQuote.additionalChargesTaxInr,
        totalBillingAmountInr: structuredQuote.totalBillingAmountInr,
        finalQuoteInr: structuredQuote.totalBillingAmountInr,
        quotedAmountInr: structuredQuote.totalBillingAmountInr,
        status: 'QUOTE_SENT',
        quoteSentAt: now,
        isConfirmedBooking: false,
      },
    });

    // Timeline event: QUOTE_SENT
    try {
      await this.prisma.transportTimelineEvent.create({
        data: {
          requestId: request.id,
          stage: 'QUOTE_SENT',
          title: 'Final Quotation Sent',
          description: `Final quote of ₹${structuredQuote.totalBillingAmountInr.toLocaleString('en-IN')} sent to customer.`,
          locationLabel: shortenAddress(request.pickupAddress),
          occurredAt: now,
        },
      });
    } catch (err) {
      logger.warn({ err: err.message }, '[vehicle-hire-quote] timeline event create failed');
    }

    // Post-commit WhatsApp + socket (non-blocking, fire-and-forget)
    try {
      const body = `Namaste ${request.customerName}, your final quotation (${referenceCode}) is now ready. Final quote of ₹${structuredQuote.totalBillingAmountInr.toLocaleString('en-IN')} sent to customer. Track live: ${(appOrigin || '').replace(/\/+$/, '')}/track/${referenceCode}`;
      this.whatsappService.dispatch({
        enquiryId: request.id,
        customerPhone: request.customerPhone,
        body,
      }).catch((err) => logger.warn(`[vehicle-hire-quote] WA dispatch failed: ${err.message}`));
    } catch (err) {
      logger.warn(`[vehicle-hire-quote] WA build failed: ${err.message}`);
    }

    // Emit realtime: transport:updated to admin-ops room.
    try {
      realtime.emitToAdmins('transport:updated', {
        requestId: request.referenceCode,
        enquiryId: request.referenceCode,
        bookingId: request.referenceCode,
        referenceCode: request.referenceCode,
        status: 'QUOTE_SENT',
        customerName: request.customerName,
        pickupAddress: request.pickupAddress,
        dropAddress: request.dropAddress,
        assignedVehicleNumber: request.assignedVehicleNumber,
        assignedDriverName: request.assignedDriverName,
        finalQuoteInr: structuredQuote.totalBillingAmountInr,
        updatedAt: request.updatedAt,
      });
    } catch (err) {
      logger.warn({ err: err.message }, '[vehicle-hire-quote] transport:updated emit failed');
    }

    const updatedRow = await this.prisma.transportRequest.findUnique({
      where: { referenceCode },
    });
    return { ok: true, enquiry: toEnquiryDTO(updatedRow || request), totalBillingAmountInr: structuredQuote.totalBillingAmountInr };
  }

  /**
   * Customer accepts the final quote → BOOKING_CONFIRMED under the SAME
   * referenceCode; vehicle + driver lock ON_TRIP. No financial rows are
   * created here (safeguard: summaries read from TransportRequest /
   * upsert-by-referenceCode), and a second accept is a 409 — duplicates are
   * impossible.
   */
  async acceptQuote(code, { appOrigin } = {}) {
    const referenceCode = normalizeRequestCode(code);
    if (!referenceCode) return null;

    const outcome = await this.prisma.$transaction(async (tx) => {
      const request = await this._lockRequest(tx, referenceCode);
      if (!request) return null;
      if (request.status !== 'QUOTE_SENT') {
        return {
          ok: false,
          conflict: {
            code: 'QUOTE_ALREADY_ACTIONED',
            message: 'This quote has already been accepted or is no longer open.',
          },
        };
      }

      const now = new Date();
      if (request.assignedVehicleId) {
        await tx.transportVehicle.update({
          where: { vehicle_id: request.assignedVehicleId },
          data: { current_status: 'on_trip' },
        });
      }
      if (request.assignedDriverId) {
        await tx.driver.update({
          where: { driver_id: request.assignedDriverId },
          data: { status: 'on_trip', is_available: false },
        });
      }

      await tx.transportRequest.update({
        where: { id: request.id },
        data: {
          status: 'BOOKING_CONFIRMED',
          isConfirmedBooking: true,
          quoteAcceptedAt: now,
          confirmedAt: request.confirmedAt || now,
        },
      });

      // ── Idempotent Booking upsert (keyed by referenceCode) ──
      // Upsert a Booking row keyed by the single referenceCode so that
      // /admin/bookings and /track/:code immediately surface the accepted
      // booking under the exact same BTB-XXXXXX ID — no new ID is ever minted.
      // Field mapping mirrors the BookingRepository.create contract.
      const upsertWhere = { reference_code: request.referenceCode };
      const upsertData = {
        reference_code: request.referenceCode,
        booking_number: request.referenceCode,
        booking_reference: request.referenceCode,
        status: 'confirmed',
        quote_status: 'ACCEPTED',
        confirmed_at: now,
        pickup_location: request.pickupAddress,
        pickup_address: request.pickupAddress,
        pickup_city: request.pickupAddress ? request.pickupAddress.split(',').pop().trim() : '',
        pickup_state: 'Bihar',
        pickup_pincode: null,
        pickup_date: request.pickupDate ? String(request.pickupDate.toISOString().slice(0, 10)) : '',
        pickup_time: request.pickupTime || '10:00',
        drop_location: request.dropAddress,
        drop_address: request.dropAddress,
        drop_city: request.dropAddress ? request.dropAddress.split(',').pop().trim() : '',
        drop_state: 'Bihar',
        drop_pincode: null,
        goods_description: request.materialGoods || request.goodsCategory || 'General goods',
        goods_type: null,
        vehicle_type_required: request.vehicleType || 'Truck',
        final_price: Math.max(0, (request.totalBillingAmountInr || request.finalQuoteInr) || 0),
        quote_remarks: null,
        quote_sent_at: request.quoteSentAt,
        quote_accepted_at: now,
      };
      void request.additionalChargeNote;
      await tx.booking.upsert({
        where: upsertWhere,
        create: upsertData,
        update: upsertData,
      });

      await tx.transportTimelineEvent.create({
        data: {
          requestId: request.id,
          stage: 'BOOKING_CONFIRMED',
          title: 'Final Quote Accepted • Booking Confirmed',
          description:
            `Customer accepted the final quote of ${formatInr(request.finalQuoteInr)}. ` +
            `Vehicle ${request.assignedVehicleNumber || ''} (${request.assignedDriverName || ''}) locked for the trip.`,
          locationLabel: shortenAddress(request.pickupAddress),
          occurredAt: now,
        },
      });

      return {
        ok: true,
        row: await tx.transportRequest.findUnique({
          where: { id: request.id },
          include: { timelineEvents: { orderBy: { occurredAt: 'asc' } } },
        }),
      };
    });

    if (!outcome || outcome.ok === false) return outcome;

    const { row } = outcome;
    try {
      const origin = (appOrigin || '').replace(/\/+$/, '');
      const jobs = [
        this.whatsappService.dispatch({
          enquiryId: row.id,
          customerPhone: row.customerPhone,
          body:
            `Namaste ${row.customerName}, your final quote is accepted and booking ${row.referenceCode} is CONFIRMED. ` +
            `Truck: ${row.assignedVehicleNumber || '—'} · Driver: ${row.assignedDriverName || '—'}. ` +
            `Final Quote: ${formatInr(row.finalQuoteInr)}. Track live: ${origin}/track/${row.referenceCode}`,
        }),
      ];
      if (row.assignedDriverPhone) {
        jobs.push(
          this.whatsappService.dispatch({
            enquiryId: `${row.id}:driver`,
            customerPhone: row.assignedDriverPhone,
            body:
              `Booking ${row.referenceCode} confirmed. Truck ${row.assignedVehicleNumber || ''} assigned to you. ` +
              `Pickup: ${shortenAddress(row.pickupAddress)}. Final Quote: ${formatInr(row.finalQuoteInr)}.`,
          })
        );
      }
      for (const job of jobs) {
        Promise.resolve(job).catch((err) =>
          logger.warn(`[vehicle-hire-quote] accept WA dispatch failed: ${err.message}`)
        );
      }
    } catch (err) {
      logger.warn(`[vehicle-hire-quote] accept WA failed: ${err.message}`);
    }

    // Emit real-time: QUOTE_SENT → BOOKING_CONFIRMED.
    try {
      realtime.emitToAdmins('transport:updated', {
        requestId: row.referenceCode,
        enquiryId: row.referenceCode,
        bookingId: row.referenceCode,
        referenceCode: row.referenceCode,
        status: row.status,
        customerName: row.customerName,
        pickupAddress: row.pickupAddress,
        dropAddress: row.dropAddress,
        assignedVehicleNumber: row.assignedVehicleNumber,
        assignedDriverName: row.assignedDriverName,
        finalQuoteInr: row.finalQuoteInr,
        updatedAt: row.updatedAt,
      });
      realtime.emitToAdmins('booking:confirmed', {
        requestId: row.referenceCode,
        enquiryId: row.referenceCode,
        bookingId: row.referenceCode,
        referenceCode: row.referenceCode,
        customerName: row.customerName,
        assignedVehicleNumber: row.assignedVehicleNumber,
        assignedDriverName: row.assignedDriverName,
        finalQuoteInr: row.finalQuoteInr,
        confirmedAt: row.confirmedAt,
      });
    } catch (err) {
      logger.warn({ err: err.message }, '[vehicle-hire-quote] realtime emit failed');
    }

    return { ok: true, enquiry: toEnquiryDTO(row) };
  }

  /** Customer declines the quote → QUOTE_REJECTED, vehicle released. */
  async rejectQuote(code, { reason } = {}) {
    const referenceCode = normalizeRequestCode(code);
    if (!referenceCode) return null;
    const cleanReason = String(reason || '').trim().slice(0, 200) || null;

    const outcome = await this.prisma.$transaction(async (tx) => {
      const request = await this._lockRequest(tx, referenceCode);
      if (!request) return null;
      if (request.status !== 'QUOTE_SENT') {
        return {
          ok: false,
          conflict: {
            code: 'QUOTE_ALREADY_ACTIONED',
            message: 'This quote has already been actioned or is no longer open.',
          },
        };
      }

      await this._releaseVehicleReservation(tx, request.assignedVehicleId);

      const now = new Date();
      await tx.transportRequest.update({
        where: { id: request.id },
        data: { status: 'QUOTE_REJECTED', quoteRejectedReason: cleanReason, isConfirmedBooking: false },
      });

      await tx.transportTimelineEvent.create({
        data: {
          requestId: request.id,
          stage: 'QUOTE_REJECTED',
          title: 'Final Quote Declined',
          description: cleanReason
            ? `Customer declined the final quote. Reason: ${cleanReason}`
            : 'Customer declined the final quote. The reserved vehicle has been released.',
          locationLabel: shortenAddress(request.pickupAddress),
          occurredAt: now,
        },
      });

      return {
        ok: true,
        row: await tx.transportRequest.findUnique({
          where: { id: request.id },
          include: { timelineEvents: { orderBy: { occurredAt: 'asc' } } },
        }),
      };
    });

    if (!outcome || outcome.ok === false) return outcome;
    return { ok: true, enquiry: toEnquiryDTO(outcome.row) };
  }

  /**
   * THE UNIFIED Vehicle Hire queue for /admin/vehicle-hire — ONE table.
   *
   * Merges two real datasets into one newest-first, server-paginated list:
   *   A) incoming TransportRequest enquiries (the live customer requests
   *      that /admin/enquiries shows) in QUOTE_STATUSES — rendered in the
   *      legacy row shape with kind:'enquiry' and navigation to the
   *      /admin/vehicle-hire/:code workspace;
   *   B) legacy trip hires from VehicleHireWorkflowService.listTrips
   *      (kind:'trip') — the Universal Vehicle Hire workflow, untouched.
   *
   * The merge is honest pagination: both halves return up to `limit`
   * newest matching rows, they are merged newest-first and sliced to the
   * requested page. Counts/KPIs sum both halves (trip counts come from the
   * legacy counts object; money from legacy vehicle_hires columns PLUS the
   * TransportRequest vendor terms, which are separate stored columns and
   * never double-counted because an enquiry row has no vehicle_hire row).
   * CUSTOMER_ACCEPTED / BOOKING_CONFIRMED requests awaiting trip provisioning
   * appear once as Hired/Reserved; once a trip exists they leave the enquiry
   * half via the includeHiredGap gate, so nothing appears twice.
   *
   * Status filters map onto both halves:
   *   ALL        → everything in scope
   *   WAITING    → enquiries without a hire + trips waiting/assigned
   *   QUOTE_SENT → enquiries only
   *   HIRED      → trips with a vehicle_hire (+ accepted requests awaiting
   *                trip provisioning, shown as Hired/Reserved)
   *   TO_LOADING / LOADING / IN_TRANSIT / DELIVERED / COMPLETED → the
   *                matching stage on either half
   * `search`/`trip_date`/`vehicle_type`/`business_model` apply to both.
   */
  async listUnifiedVehicleHire({ search = '', tripDate = '', vehicleType = '', businessModel = '', status = 'ALL', page = 1, limit = 25 } = {}) {
    const wanted = String(status || 'ALL').trim().toUpperCase();
    const safePage = Math.max(1, Number.parseInt(page, 10) || 1);
    const safeLimit = Math.min(100, Math.max(1, Number.parseInt(limit, 10) || 25));
    const fetchLimit = safeLimit * safePage;

    const enquiryStatusesByFilter = {
      ALL: QUOTE_STATUSES,
      WAITING: ['REQUEST_RECEIVED', 'UNDER_REVIEW', 'QUOTE_PREPARED'],
      QUOTE_SENT: ['QUOTE_SENT'],
      HIRED: ['CUSTOMER_ACCEPTED'], // + BOOKING_CONFIRMED below
      TO_LOADING: ['TO_LOADING'],
      LOADING: ['LOADING'],
      IN_TRANSIT: ['IN_TRANSIT'],
      DELIVERED: ['DELIVERED'],
      COMPLETED: ['DELIVERED'],
    };
    const tripStatusByFilter = {
      TO_LOADING: 'TO_LOADING_POINT',
      LOADING: 'AT_LOADING_POINT',
      IN_TRANSIT: 'IN_TRANSIT',
      DELIVERED: 'DELIVERED',
      COMPLETED: 'COMPLETED',
      QUOTE_SENT: '__none__',
    };

    /* ── Half A: TransportRequests ── */
    const term = String(search || '').trim();
    const reqWhere = {};
    const includeHiredGap = wanted === 'ALL' || wanted === 'HIRED';
    // Quote-only statuses have no equivalent stage in the legacy Trip enum.
    // Skipping the trip half is the only honest way to return "enquiries only"
    // — passing a fake trip status previously let the whole trip queue leak in.
    const enquiryOnly = ['REQUEST_RECEIVED', 'UNDER_REVIEW', 'QUOTE_PREPARED', 'QUOTE_SENT', 'CUSTOMER_ACCEPTED'].includes(
      wanted
    );
    let reqStatuses = enquiryStatusesByFilter[wanted];
    if (reqStatuses === undefined) {
      // A raw, valid TransportRequestStatus may be supplied by the API
      // (e.g. QUOTE_PREPARED). Never forward a legacy/non-enum string.
      reqStatuses = VALID_TRANSPORT_REQUEST_STATUSES.includes(wanted) ? [wanted] : QUOTE_STATUSES;
    }
    const reqStatusSet = new Set(reqStatuses);
    if (includeHiredGap) {
      reqStatusSet.add('BOOKING_CONFIRMED');
      reqStatusSet.add('CUSTOMER_ACCEPTED');
    }
    reqWhere.status = { in: [...reqStatusSet] };
    if (businessModel) {
      reqWhere.hireBillingModel = String(businessModel).toUpperCase();
    }
    if (vehicleType) {
      reqWhere.vehicleType = { contains: String(vehicleType).trim(), mode: 'insensitive' };
    }
    if (tripDate) {
      const day = new Date(`${String(tripDate).slice(0, 10)}T00:00:00.000Z`);
      if (!Number.isNaN(day.getTime())) {
        reqWhere.pickupDate = { gte: day, lt: new Date(day.getTime() + 24 * 60 * 60 * 1000) };
      }
    }
    if (term) {
      reqWhere.OR = [
        { referenceCode: { contains: term, mode: 'insensitive' } },
        { customerName: { contains: term, mode: 'insensitive' } },
        { customerPhone: { contains: term.replace(/\D/g, '') || term } },
        { pickupAddress: { contains: term, mode: 'insensitive' } },
        { dropAddress: { contains: term, mode: 'insensitive' } },
        { assignedVehicleNumber: { contains: term, mode: 'insensitive' } },
        { assignedDriverName: { contains: term, mode: 'insensitive' } },
      ];
    }

    const [reqRows, reqTotal, reqGrouped, reqSums, tripResult] = await Promise.all([
      this.prisma.transportRequest.findMany({
        where: reqWhere,
        orderBy: { createdAt: 'desc' },
        take: fetchLimit,
      }),
      this.prisma.transportRequest.count({ where: reqWhere }),
      this.prisma.transportRequest.groupBy({
        by: ['status'],
        where: { status: { in: [...FEED_STATUSES] } },
        _count: { _all: true },
      }),
      this.prisma.transportRequest.aggregate({
        where: { status: { in: [...FEED_STATUSES] } },
        _sum: { grossVehicleHireInr: true, commissionInr: true, netVendorPayableInr: true },
      }),
      this.legacyHireService && !enquiryOnly
        ? this.legacyHireService
            .listTrips({
              view: 'all',
              search: term,
              trip_date: tripDate || '',
              vehicle_type: vehicleType || '',
              business_model: businessModel || '',
              trip_status: tripStatusByFilter[wanted] || '',
              hire_state:
                wanted === 'WAITING' ? 'WAITING_FOR_VEHICLE' : wanted === 'HIRED' ? 'VEHICLE_HIRED' : '',
              page: 1,
              limit: fetchLimit,
            })
            // The legacy trip half must never take the whole queue down.
            // Enquiries are the primary dataset and remain renderable even
            // if the trip schema/legacy service has a transient problem.
            .catch((err) => {
              console.error('[VehicleHireFeed] legacy trip list failed:', err);
              return null;
            })
        : Promise.resolve(null),
    ]);

    const reqByStatus = {};
    for (const g of reqGrouped || []) {
      reqByStatus[g.status] = toFiniteNumber(g?._count?._all);
    }
    const reqTotalSafe = toFiniteNumber(reqTotal);

    const enquiryRows = reqRows.map((row) => {
      const dto = toEnquiryDTO(row);
      const acceptedAwaitingTrip = row.status === 'BOOKING_CONFIRMED';
      const quoteReady = row.status === 'QUOTE_SENT' || row.status === 'CUSTOMER_ACCEPTED';
      return {
        kind: 'enquiry',
        row_id: `req:${row.referenceCode}`,
        trip_id: null,
        trip_number: row.referenceCode,
        referenceCode: row.referenceCode,
        requestId: row.referenceCode,
        enquiryId: row.referenceCode,
        bookingId: row.referenceCode,
        booking_id: null,
        booking_number: null,
        status: row.status,
        hire_status: acceptedAwaitingTrip ? 'VEHICLE_HIRED' : quoteReady ? 'VEHICLE_ASSIGNED' : 'WAITING_FOR_VEHICLE',
        can_hire: !acceptedAwaitingTrip,
        customer: row.customerName,
        customer_name: row.customerName,
        customer_type: 'ONLINE',
        route: {
          pickup: row.pickupAddress,
          pickup_city: String(row.pickupAddress || '').split(',')[0].trim(),
          drop: row.dropAddress,
          drop_city: String(row.dropAddress || '').split(',')[0].trim(),
          distance_km: row.distanceKm,
        },
        trip_date: row.pickupDate,
        expected_delivery_date: null,
        createdAt: row.createdAt,
        pickupTime: row.pickupTime,
        goods: {
          description: row.materialGoods || null,
          quantity: row.quantity || null,
          weight_kg: null,
          weight_unit: null,
        },
        required_vehicle_type: row.vehicleType || null,
        vehicle: row.assignedVehicleNumber
          ? { vehicle_id: row.assignedVehicleId, vehicle_number: row.assignedVehicleNumber, vehicle_type: row.vehicleType, vehicle_name: null }
          : null,
        driver: row.assignedDriverName
          ? { driver_id: row.assignedDriverId, driver_name: row.assignedDriverName, mobile: row.assignedDriverPhone }
          : null,
        vendor: row.vendorName ? { owner_name: row.vendorName } : null,
        customer_freight: row.customerOfferInr ?? row.quotedAmountInr ?? null,
        customerOfferInr: row.customerOfferInr ?? null,
        finalQuoteInr: row.finalQuoteInr ?? 0,
        vehicleHire: row.finalQuoteInr > 0 || row.grossVehicleHireInr > 0
          ? {
              business_model: row.hireBillingModel || 'CONTRACT',
              gross_hire: row.grossVehicleHireInr ?? 0,
              commission_amount: row.commissionInr ?? 0,
              net_vendor_payable: row.netVendorPayableInr ?? 0,
            }
          : null,
        enquiry: dto,
      };
    });

    const legacyRows = (tripResult?.rows || []).map((row) => ({
      ...row,
      kind: 'trip',
      row_id: `trip:${row.trip_id}`,
      referenceCode: null,
      createdAt: row.created_at || row.trip_date || null,
    }));
    const legacyCounts = tripResult?.counts || {};
    const legacyStatuses = legacyCounts.statuses || {};

    // The status filter scopes the enquiry half in SQL already; the legacy
    // half is scoped by listTrips params. Both halves are newest-first.
    const merged = [...enquiryRows, ...legacyRows].sort((a, b) => {
      const ta = a.createdAt ? new Date(a.createdAt).getTime() : 0;
      const tb = b.createdAt ? new Date(b.createdAt).getTime() : 0;
      return tb - ta;
    });

    // Total: filtered count from both halves. `reqTotal` is the exact
    // server-side count for the enquiry half; listTrips reports its own
    // filtered total. Never infer a count from the page slice.
    const legacyTotal = toFiniteNumber(tripResult?.pagination?.total ?? legacyRows.length);
    const total = reqTotalSafe + legacyTotal;

    const pageRows = merged.slice((safePage - 1) * safeLimit, safePage * safeLimit);

    const reqWaiting =
      (reqByStatus.REQUEST_RECEIVED || 0)
      + (reqByStatus.UNDER_REVIEW || 0)
      + (reqByStatus.QUOTE_PREPARED || 0);
    const reqHired = (reqByStatus.BOOKING_CONFIRMED || 0) + (reqByStatus.CUSTOMER_ACCEPTED || 0);
    const reqToLoading = (reqByStatus.TO_LOADING || 0) + (reqByStatus.LOADING || 0);
    const reqQuoteSent = (reqByStatus.QUOTE_SENT || 0) + (reqByStatus.QUOTE_PREPARED || 0);
    const sumGross = toFiniteNumber(reqSums?._sum?.grossVehicleHireInr);
    const sumCommission = toFiniteNumber(reqSums?._sum?.commissionInr);
    const sumNet = toFiniteNumber(reqSums?._sum?.netVendorPayableInr);
    const legacyWaiting = toFiniteNumber(legacyCounts.waiting);
    const legacyAssigned = toFiniteNumber(legacyCounts.assigned);
    const legacyHired = toFiniteNumber(legacyCounts.hired);
    const legacyToLoading = toFiniteNumber(legacyStatuses.to_loading);
    const legacyLoading = toFiniteNumber(legacyStatuses.loading);
    const legacyAll = toFiniteNumber(legacyStatuses.all);
    const legacyInTransit = toFiniteNumber(legacyStatuses.in_transit);
    const legacyDelivered = toFiniteNumber(legacyStatuses.delivered);
    const legacyCompleted = toFiniteNumber(legacyStatuses.completed);

    const counts = {
      waiting: legacyWaiting + reqWaiting,
      assigned: legacyAssigned,
      hired: legacyHired + reqHired,
      to_loading: legacyToLoading + legacyLoading + reqToLoading,
      shown: total,
      gross_hire: toFiniteNumber(legacyCounts.gross_hire) + sumGross,
      commission_amount: toFiniteNumber(legacyCounts.commission_amount) + sumCommission,
      net_vendor_payable: toFiniteNumber(legacyCounts.net_vendor_payable) + sumNet,
      statuses: {
        all: legacyAll + FEED_STATUSES.reduce((n, s) => n + toFiniteNumber(reqByStatus[s]), 0),
        waiting: legacyWaiting + reqWaiting,
        quotesent: reqQuoteSent,
        quoteSentCount: reqQuoteSent,
        hired: legacyHired + reqHired,
        to_loading: legacyToLoading + (reqByStatus.TO_LOADING || 0),
        loading: legacyLoading + (reqByStatus.LOADING || 0),
        in_transit: legacyInTransit + (reqByStatus.IN_TRANSIT || 0),
        delivered: legacyDelivered + (reqByStatus.DELIVERED || 0),
        completed: legacyCompleted + (reqByStatus.DELIVERED || 0),
      },
    };

    return toJsonSafe({
      rows: pageRows,
      counts,
      pagination: {
        page: safePage,
        limit: safeLimit,
        total,
        totalPages: Math.max(1, Math.ceil(total / safeLimit)),
      },
    });
  }

  /**
   * Real-time Vehicle Hire feed + KPI aggregates over TransportRequests in
   * operational/quoting stages. Status filters: WAITING (received/review or
   * un-hired), QUOTE_SENT, HIRED (VEHICLE_ASSIGNED), TO_LOADING, LOADING,
   * IN_TRANSIT, DELIVERED, COMPLETED (=DELIVERED), or any raw enum status.
   */
  async listVehicleHireFeed({ q, date, status, billingModel, vehicleType, page = 1, pageSize = 25 } = {}) {
    const where = {};
    const wanted = String(status || '').trim().toUpperCase();
    if (!wanted || wanted === 'ALL') {
      where.status = { in: [...FEED_STATUSES] };
    } else if (wanted === 'WAITING') {
      where.AND = [
        { status: { in: [...FEED_STATUSES] } },
        {
          OR: [
            { status: { in: ['REQUEST_RECEIVED', 'UNDER_REVIEW', 'QUOTE_PREPARED'] } },
            { assignedVehicleId: null },
          ],
        },
      ];
    } else if (wanted === 'HIRED') {
      where.status = { in: ['VEHICLE_ASSIGNED', 'CUSTOMER_ACCEPTED', 'BOOKING_CONFIRMED'] };
    } else if (wanted === 'COMPLETED') {
      where.status = 'DELIVERED';
    } else if (VALID_TRANSPORT_REQUEST_STATUSES.includes(wanted) && FEED_STATUSES.includes(wanted)) {
      where.status = wanted;
    } else {
      where.status = { in: [...FEED_STATUSES] };
    }

    if (billingModel && ['CONTRACT', 'COMMISSION'].includes(String(billingModel).toUpperCase())) {
      where.hireBillingModel = String(billingModel).toUpperCase();
    }
    if (vehicleType) {
      where.vehicleType = { contains: String(vehicleType).trim(), mode: 'insensitive' };
    }
    if (date) {
      const day = new Date(`${String(date).slice(0, 10)}T00:00:00.000Z`);
      if (!Number.isNaN(day.getTime())) {
        where.pickupDate = { gte: day, lt: new Date(day.getTime() + 24 * 60 * 60 * 1000) };
      }
    }
    const term = String(q || '').trim();
    if (term) {
      where.OR = [
        { referenceCode: { contains: term, mode: 'insensitive' } },
        { customerName: { contains: term, mode: 'insensitive' } },
        { customerPhone: { contains: term.replace(/\D/g, '') || term } },
        { pickupAddress: { contains: term, mode: 'insensitive' } },
        { dropAddress: { contains: term, mode: 'insensitive' } },
        { assignedVehicleNumber: { contains: term, mode: 'insensitive' } },
        { assignedDriverName: { contains: term, mode: 'insensitive' } },
      ];
    }

    const safePage = Math.max(1, Number.parseInt(page, 10) || 1);
    const safeSize = Math.min(100, Math.max(1, Number.parseInt(pageSize, 10) || 25));

    let result;
    try {
      result = await Promise.all([
        this.prisma.transportRequest.findMany({
          where,
          orderBy: { createdAt: 'desc' },
          skip: (safePage - 1) * safeSize,
          take: safeSize,
          // Feed rows need TransportRequest scalars only. Avoid relation
          // includes here: a missing/renamed relation used to take the whole
          // list down even though the KPI count/aggregate queries succeeded.
        }),
        this.prisma.transportRequest.count({ where }),
        this.prisma.transportRequest.groupBy({ by: ['status'], where, _count: { _all: true } }),
        this.prisma.transportRequest.aggregate({
          where,
          _sum: {
            grossVehicleHireInr: true,
            commissionInr: true,
            netVendorPayableInr: true,
          },
        }),
      ]);
    } catch (err) {
      // Never hide a Prisma failure behind an empty UI. P2022 here means the
      // DB is missing a column the Prisma client selects.
      console.error('[listVehicleHireFeed] error:', err);
      throw err;
    }

    const [rows, total, grouped, sums] = result;

    const byStatus = {};
    for (const g of grouped || []) byStatus[g.status] = toFiniteNumber(g?._count?._all);
    const safeTotal = toFiniteNumber(total);

    const waitingCount =
      (byStatus.REQUEST_RECEIVED || 0) + (byStatus.UNDER_REVIEW || 0) + (byStatus.QUOTE_PREPARED || 0);
    const hiredCount =
      (byStatus.VEHICLE_ASSIGNED || 0) + (byStatus.CUSTOMER_ACCEPTED || 0) + (byStatus.BOOKING_CONFIRMED || 0);
    const quoteSentCount = (byStatus.QUOTE_SENT || 0) + (byStatus.QUOTE_PREPARED || 0);

    const kpis = {
      waitingCount,
      hiredCount,
      toLoadingCount: toFiniteNumber(byStatus.TO_LOADING),
      quoteSentCount,
      grossVehicleHireTotal: toFiniteNumber(sums?._sum?.grossVehicleHireInr),
      commissionTotal: toFiniteNumber(sums?._sum?.commissionInr),
      netVendorPayableTotal: toFiniteNumber(sums?._sum?.netVendorPayableInr),
    };

    const counts = {
      waiting: kpis.waitingCount,
      assigned: kpis.hiredCount,
      hired: kpis.hiredCount,
      to_loading: kpis.toLoadingCount,
      shown: safeTotal,
      gross_hire: kpis.grossVehicleHireTotal,
      commission_amount: kpis.commissionTotal,
      net_vendor_payable: kpis.netVendorPayableTotal,
      statuses: {
        all: safeTotal,
        waiting: kpis.waitingCount,
        quotesent: kpis.quoteSentCount,
        quoteSentCount: kpis.quoteSentCount,
        hired: kpis.hiredCount,
        to_loading: kpis.toLoadingCount,
        loading: toFiniteNumber(byStatus.LOADING),
        in_transit: toFiniteNumber(byStatus.IN_TRANSIT),
        delivered: toFiniteNumber(byStatus.DELIVERED),
        completed: toFiniteNumber(byStatus.DELIVERED),
      },
    };

    return toJsonSafe({
      rows: rows.map((r) => toEnquiryDTO(r)),
      kpis,
      counts,
      total: safeTotal,
      page: safePage,
      pageSize: safeSize,
      totalPages: Math.max(1, Math.ceil(safeTotal / safeSize)),
      pagination: {
        page: safePage,
        limit: safeSize,
        total: safeTotal,
        totalPages: Math.max(1, Math.ceil(safeTotal / safeSize)),
      },
    });
  }
}

VehicleHireQuoteService.WAITING_RATE_PER_DAY_INR = WAITING_RATE_PER_DAY_INR;
VehicleHireQuoteService.FEED_STATUSES = FEED_STATUSES;
VehicleHireQuoteService.QUOTE_STATUSES = QUOTE_STATUSES;
VehicleHireQuoteService.VALID_TRANSPORT_REQUEST_STATUSES = VALID_TRANSPORT_REQUEST_STATUSES;
VehicleHireQuoteService.toFiniteNumber = toFiniteNumber;
VehicleHireQuoteService.toJsonSafe = toJsonSafe;
VehicleHireQuoteService.isMissingColumnError = isMissingColumnError;
VehicleHireQuoteService.computeQuote = computeQuote;
VehicleHireQuoteService.validateHireInput = validateHireInput;
VehicleHireQuoteService.normalizeVehicleType = normalizeVehicleType;
VehicleHireQuoteService.buildQuoteWhatsAppBody = buildQuoteWhatsAppBody;
VehicleHireQuoteService.financialSummaryForRequest = financialSummaryForRequest;
VehicleHireQuoteService.computeStructuredQuote = computeStructuredQuote;
VehicleHireQuoteService.validatePaymentMilestones = validatePaymentMilestones;
VehicleHireQuoteService.normalizeOperationStatus = normalizeOperationStatus;
VehicleHireQuoteService.isVehicleOperationallyAvailable = isVehicleOperationallyAvailable;
VehicleHireQuoteService.isDriverOperationallyAvailable = isDriverOperationallyAvailable;

module.exports = VehicleHireQuoteService;
module.exports.VehicleHireQuoteService = VehicleHireQuoteService;
module.exports.WAITING_RATE_PER_DAY_INR = WAITING_RATE_PER_DAY_INR;
module.exports.FEED_STATUSES = FEED_STATUSES;
module.exports.QUOTE_STATUSES = QUOTE_STATUSES;
module.exports.VALID_TRANSPORT_REQUEST_STATUSES = VALID_TRANSPORT_REQUEST_STATUSES;
module.exports.toFiniteNumber = toFiniteNumber;
module.exports.toJsonSafe = toJsonSafe;
module.exports.isMissingColumnError = isMissingColumnError;
module.exports.computeQuote = computeQuote;
module.exports.validateHireInput = validateHireInput;
module.exports.normalizeVehicleType = normalizeVehicleType;
module.exports.buildQuoteWhatsAppBody = buildQuoteWhatsAppBody;
module.exports.financialSummaryForRequest = financialSummaryForRequest;
