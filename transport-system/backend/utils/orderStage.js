/**
 * orderStage.js
 * ---------------------------------------------------------------------------
 * Server-side mirror of the Order / Trip Master lifecycle projection.
 *
 * The admin order list historically exposed raw booking columns only
 * (`status: "confirmed"`), so a confirmed order that already had an
 * `IN_TRANSIT` linked Trip rendered as lowercase "confirmed" and a missing
 * vehicle/driver rendered as "—". This module resolves the EFFECTIVE
 * operational stage from every record the API already returns:
 *
 *     quote_status  →  booking.status  →  delivery.current_status  →  trip.status
 *
 * The precedence rules are deliberately identical to the frontend's
 * `src/utils/orderStatus.js#resolveOrder` so the list, the detail rail and the
 * KPI buckets can never disagree. Nothing here writes or invents data.
 */

'use strict';

const STAGE_ORDER = Object.freeze([
  { key: 'ENQUIRY', label: 'Enquiry' },
  { key: 'QUOTATION', label: 'Quotation' },
  { key: 'ORDER_CONFIRMED', label: 'Order Confirmed' },
  { key: 'VEHICLE_HIRED', label: 'Vehicle Hired' },
  { key: 'LOADING', label: 'Loading' },
  { key: 'DISPATCH', label: 'Dispatch' },
  { key: 'TRANSIT', label: 'In Transit' },
  { key: 'DELIVERY', label: 'Out for Delivery' },
  { key: 'POD', label: 'POD Pending' },
  { key: 'COMPLETED', label: 'Completed' },
]);

const STAGE_INDEX = Object.freeze(
  STAGE_ORDER.reduce((acc, stage, index) => {
    acc[stage.key] = index;
    return acc;
  }, {})
);

const STAGE_LABELS = Object.freeze(
  STAGE_ORDER.reduce((acc, stage) => {
    acc[stage.key] = stage.label;
    return acc;
  }, {})
);

const norm = (value) =>
  String(value ?? '')
    .trim()
    .toUpperCase()
    .replace(/[\s-]+/g, '_');

function stageFromQuote(quoteStatus) {
  switch (norm(quoteStatus)) {
    case 'REJECTED':
      return { key: 'QUOTATION', blocked: true, reason: 'Quote rejected' };
    case 'EXPIRED':
      return { key: 'QUOTATION', blocked: true, reason: 'Quote expired' };
    case 'ACCEPTED':
      return { key: 'ORDER_CONFIRMED' };
    case 'QUOTE_SENT':
    case 'WAITING_CUSTOMER_APPROVAL':
    case 'DRIVER_RESERVED':
    case 'VEHICLE_RESERVED':
    case 'PREPARING':
    case 'PENDING':
    default:
      return { key: 'QUOTATION' };
  }
}

function stageFromBooking(bookingStatus, hasVehicle) {
  switch (norm(bookingStatus)) {
    case 'CANCELLED':
      return { key: 'ORDER_CONFIRMED', blocked: true, reason: 'Order cancelled' };
    case 'COMPLETED':
      return { key: 'COMPLETED' };
    case 'DELIVERED':
      return { key: 'POD' };
    case 'IN_TRANSIT':
    case 'PICKUP_COMPLETED':
      return { key: 'TRANSIT' };
    case 'DRIVER_ASSIGNED':
      return { key: hasVehicle ? 'LOADING' : 'VEHICLE_HIRED' };
    case 'CONFIRMED':
      return { key: 'VEHICLE_HIRED' };
    case 'PENDING':
    default:
      return { key: 'ORDER_CONFIRMED' };
  }
}

function stageFromDelivery(deliveryStatus) {
  switch (norm(deliveryStatus)) {
    case 'DELIVERED':
      return { key: 'POD' };
    case 'OUT_FOR_DELIVERY':
      return { key: 'DELIVERY' };
    case 'IN_TRANSIT':
    case 'PICKUP_COMPLETED':
      return { key: 'TRANSIT' };
    case 'PICKUP_IN_PROGRESS':
      return { key: 'LOADING' };
    case 'DRIVER_ASSIGNED':
      return { key: 'VEHICLE_HIRED' };
    case 'BOOKING_CONFIRMED':
    default:
      return null;
  }
}

function stageFromTrip(tripStatus) {
  switch (norm(tripStatus)) {
    case 'COMPLETED':
      return { key: 'COMPLETED' };
    case 'DELIVERED':
      return { key: 'POD' };
    case 'TO_LOADING_POINT':
    case 'AT_LOADING_POINT':
    case 'LOADED':
      return { key: 'LOADING' };
    case 'DISPATCHED':
      return { key: 'DISPATCH' };
    case 'IN_TRANSIT':
      return { key: 'TRANSIT' };
    case 'ASSIGNED':
      return { key: 'VEHICLE_HIRED' };
    case 'CANCELLED':
      return { key: 'TRANSIT', blocked: true, reason: 'Trip cancelled' };
    case 'PENDING':
    default:
      return null;
  }
}

function finalise(stageKey, blocked, reason, options = {}) {
  const key = STAGE_INDEX[stageKey] !== undefined ? stageKey : 'ENQUIRY';
  let label = STAGE_LABELS[key] || key;
  if (key === 'VEHICLE_HIRED' && !blocked && (!options.hasVehicle || !options.hasDriver)) {
    label = 'Vehicle Pending';
  }
  return {
    stage: key,
    label,
    index: STAGE_INDEX[key],
    state: blocked ? 'blocked' : 'current',
    blocked: Boolean(blocked),
    blocked_reason: blocked ? reason || 'Order blocked' : null,
  };
}

/**
 * Resolve the effective operational stage for a flattened booking row.
 *
 * @param {Object} order Flattened booking row (or raw Prisma row)
 * @param {Object|null} [tripArg] Optional hydrated trip override
 * @param {{hasVehicle?: boolean, hasDriver?: boolean}} [effective]
 * @returns {{stage: string, label: string, index: number, state: string, blocked: boolean, blocked_reason: string|null}}
 */
function resolveEffectiveStage(order, tripArg, effective = {}) {
  const o = order || {};
  const trip = tripArg !== undefined ? tripArg : o.trip || (Array.isArray(o.trips) ? o.trips[0] : null) || null;
  const hasVehicle =
    effective.hasVehicle !== undefined
      ? Boolean(effective.hasVehicle)
      : Boolean(o.vehicle_id || trip?.vehicle_id || o.vehicle?.vehicle_id || trip?.vehicle?.vehicle_id);
  const hasDriver =
    effective.hasDriver !== undefined
      ? Boolean(effective.hasDriver)
      : Boolean(o.driver_id || trip?.driver_id || o.driver?.driver_id || trip?.driver?.driver_id);

  const quote = stageFromQuote(o.quote_status);
  const booking = stageFromBooking(o.status, hasVehicle);
  const deliveryStatus =
    o.delivery_current_status !== undefined
      ? o.delivery_current_status
      : o.delivery?.current_status ?? o.current_status ?? null;
  const delivery = stageFromDelivery(deliveryStatus);
  const tripStage = trip ? stageFromTrip(trip.status) : null;
  const options = { hasVehicle, hasDriver };

  if (quote.blocked) return finalise(quote.key, true, quote.reason, options);
  if (booking.blocked) return finalise(booking.key, true, booking.reason, options);
  if (tripStage?.blocked && STAGE_INDEX[tripStage.key] >= STAGE_INDEX[booking.key]) {
    return finalise(tripStage.key, true, tripStage.reason, options);
  }

  const candidates = [quote, booking, delivery, tripStage].filter(Boolean);
  let furthest = candidates.reduce((best, candidate) =>
    STAGE_INDEX[candidate.key] > STAGE_INDEX[best.key] ? candidate : best
  );

  const madeProgress =
    norm(o.status) !== 'PENDING' || Boolean(delivery) || Boolean(tripStage?.key);
  if (!madeProgress && furthest.key !== 'QUOTATION' && furthest.key !== 'ENQUIRY') {
    furthest = quote;
  }

  return finalise(furthest.key, false, null, options);
}

module.exports = {
  STAGE_ORDER,
  STAGE_INDEX,
  STAGE_LABELS,
  resolveEffectiveStage,
};
