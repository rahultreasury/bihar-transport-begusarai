/**
 * confirmedBooking.js
 * ---------------------------------------------------------------------------
 * Pure view-model helpers for /booking/confirmed/:id.
 *
 * The confirmed page can be opened from three different sources:
 *   1. straight after the customer accepts a quote (router state + enquiry token);
 *   2. a returning customer opening the link (enquiry token in localStorage);
 *   3. a fresh browser following /track (public tracking DTO only).
 *
 * Those three responses use different field names. This module folds them into
 * ONE view model without inventing values: every fallback is a real field from
 * one of the payloads, and every missing value degrades to null/'' so the page
 * can render an honest empty state.
 *
 * IMPORTANT
 *   • The unified lifecycle id always prefers the enquiry's reference_code. That
 *     is the id copied verbatim onto the booking at confirmation, so the page
 *     can never display a second, different Booking ID.
 *   • No driver phone number is sourced from the enquiry DTO. If the public
 *     tracking payload carries one, it is passed through only so the "Call
 *     Driver" affordance can use the number the server released. Otherwise the
 *     button falls back to the Bihar Transport support desk.
 */

import { formatKm } from './enquiryFormat.js';

export const CONFIRMED_LIFECYCLE_STAGES = Object.freeze([
  {
    key: 'enquiry',
    label: 'Enquiry',
    subtitle: 'Request Submitted',
    description:
      'Your transport request was submitted with the route, cargo and pickup details for this shipment.',
  },
  {
    key: 'quote',
    label: 'Quote',
    subtitle: 'Rate Quoted & Accepted',
    description:
      'Bihar Transport prepared your final rate and the quotation was accepted. The agreed amount is now locked.',
  },
  {
    key: 'confirmed',
    label: 'Confirmed',
    subtitle: 'Booking Locked',
    description:
      'Your booking is confirmed. The quotation and the single Booking ID are now linked for the rest of the lifecycle.',
  },
  {
    key: 'vehicle',
    label: 'Vehicle',
    subtitle: 'Truck & Driver Assignment',
    description:
      'Bihar Transport operations is assigning a verified truck and driver for your route. Instant SMS & WhatsApp details will appear here automatically.',
  },
  {
    key: 'loading',
    label: 'Loading',
    subtitle: 'Cargo Loading & Gate Pass',
    description:
      'Cargo is being loaded at the origin point and the gate pass is issued before the vehicle departs.',
  },
  {
    key: 'dispatch',
    label: 'Dispatch',
    subtitle: 'Dispatched from Origin',
    description:
      'The truck has been dispatched from the origin. The consignment note is issued for the journey.',
  },
  {
    key: 'transit',
    label: 'Transit',
    subtitle: 'In-Transit Highway Tracking',
    description:
      'Your shipment is moving on the highway. Live vehicle telemetry updates as the truck progresses towards the destination.',
  },
  {
    key: 'delivery',
    label: 'Delivery',
    subtitle: 'Reached Destination',
    description:
      'The truck has reached the destination. Unloading is coordinated with the consignee at the drop location.',
  },
  {
    key: 'pod',
    label: 'POD',
    subtitle: 'Proof of Delivery',
    description:
      'Proof of Delivery is collected, signed and uploaded against this booking so the delivery is formally closed.',
  },
  {
    key: 'completed',
    label: 'Completed',
    subtitle: 'Trip Closed & Settled',
    description:
      'The trip is closed and settled. Your quotation, consignment note and delivery documents remain available in the document vault.',
  },
]);

/** Stages that mean the customer is already past quote acceptance. */
const CONFIRMED_STATUSES = new Set([
  'CONFIRMED',
  'BOOKING_CONFIRMED',
  'CUSTOMER_ACCEPTED',
  'TRIP_CONFIRMED',
  'ASSIGNED',
  'VEHICLE_ASSIGNED',
  'DRIVER_ASSIGNED',
  'VEHICLE_HIRED',
  'HIRED',
  'TO_LOADING',
  'LOADING',
  'DISPATCHED',
  'PICKUP_STARTED',
  'PICKUP_COMPLETED',
  'IN_TRANSIT',
  'IN_PROGRESS',
  'OUT_FOR_DELIVERY',
  'DELIVERED',
  'POD_UPLOADED',
  'COMPLETED',
]);

/**
 * Status → stage index. Stage 3 is "Vehicle", so a freshly confirmed booking
 * opens with Enquiry, Quote and Confirmed completed and Vehicle active — the
 * exact state the customer should see immediately after accepting a quote.
 */
const STATUS_TO_STAGE = Object.freeze({
  REQUEST_RECEIVED: 0,
  ENQUIRY_SUBMITTED: 0,
  ADMIN_REVIEW: 0,
  UNDER_REVIEW: 0,
  ASSIGNMENT_PENDING: 0,
  QUOTE_PREPARED: 1,
  QUOTE_READY: 1,
  QUOTE_SENT: 1,
  AWAITING_CUSTOMER_ACCEPTANCE: 1,
  SENT: 1,
  CUSTOMER_ACCEPTED: 2,
  ACCEPTED: 2,
  CONVERTED: 3,
  CONFIRMED: 3,
  BOOKING_CONFIRMED: 3,
  TRIP_CONFIRMED: 3,
  VEHICLE_ASSIGNED: 3,
  DRIVER_ASSIGNED: 3,
  VEHICLE_HIRED: 3,
  HIRED: 3,
  ASSIGNED: 3,
  TO_LOADING: 4,
  LOADING: 4,
  DISPATCHED: 5,
  PICKUP_STARTED: 5,
  PICKUP_COMPLETED: 6,
  IN_TRANSIT: 6,
  IN_PROGRESS: 6,
  OUT_FOR_DELIVERY: 7,
  DELIVERED: 8,
  POD_UPLOADED: 9,
  COMPLETED: 9,
});

const TRACKING_STAGE_TO_KEY = Object.freeze({
  REQUEST_RECEIVED: 'enquiry',
  UNDER_REVIEW: 'enquiry',
  QUOTE_PREPARED: 'quote',
  QUOTE_SENT: 'quote',
  CUSTOMER_ACCEPTED: 'confirmed',
  CONFIRMED: 'confirmed',
  VEHICLE_ASSIGNED: 'vehicle',
  TO_LOADING: 'loading',
  LOADING: 'loading',
  DISPATCHED: 'dispatch',
  PICKUP_STARTED: 'dispatch',
  PICKUP_COMPLETED: 'transit',
  IN_TRANSIT: 'transit',
  OUT_FOR_DELIVERY: 'delivery',
  DELIVERED: 'delivery',
  POD_UPLOADED: 'pod',
  COMPLETED: 'completed',
});

const BOOKING_EVENT_TO_KEY = Object.freeze({
  BOOKING_CREATED: 'confirmed',
  QUOTE_ACCEPTED: 'confirmed',
  CUSTOMER_ACCEPTED: 'confirmed',
  BOOKING_CONFIRMED: 'confirmed',
  VEHICLE_ASSIGNED: 'vehicle',
  DRIVER_ASSIGNED: 'vehicle',
  TRUCK_ASSIGNED: 'vehicle',
  VEHICLE_HIRED: 'vehicle',
  PICKUP_STARTED: 'dispatch',
  DISPATCHED: 'dispatch',
  PICKUP_COMPLETED: 'transit',
  IN_TRANSIT: 'transit',
  DELIVERED: 'delivery',
  POD_UPLOADED: 'pod',
  POD_VERIFIED: 'pod',
  TRIP_COMPLETED: 'completed',
  COMPLETED: 'completed',
});

const ENQUIRY_EVENT_TO_KEY = Object.freeze({
  ENQUIRY_CREATED: 'enquiry',
  QUOTE_CREATED: 'quote',
  QUOTATION_SAVED: 'quote',
  QUOTE_SENT: 'quote',
  QUOTATION_CONFIRMED: 'quote',
  CUSTOMER_ACCEPTED: 'confirmed',
  BOOKING_CREATED: 'confirmed',
  VEHICLE_ASSIGNED: 'vehicle',
  DRIVER_ASSIGNED: 'vehicle',
  TRIP_LINKED: 'vehicle',
  LOADING_STARTED: 'loading',
  DISPATCHED: 'dispatch',
  IN_TRANSIT: 'transit',
  DELIVERED: 'delivery',
  POD_UPLOADED: 'pod',
  COMPLETED: 'completed',
});

export function normalizeLifecycleStatus(value) {
  if (value === null || value === undefined) return '';
  return String(value)
    .trim()
    .toUpperCase()
    .replace(/[\s-]+/g, '_');
}

export function isConfirmedLifecycleStatus(value) {
  return CONFIRMED_STATUSES.has(normalizeLifecycleStatus(value));
}

export function isFinalLifecycleStatus(value) {
  const status = normalizeLifecycleStatus(value);
  return status === 'COMPLETED';
}

/** Collect the first usable value. `0` and `false` are real values. */
function pick(...values) {
  for (const value of values) {
    if (value !== null && value !== undefined && value !== '') return value;
  }
  return null;
}

function toNumber(value) {
  if (value === null || value === undefined || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function firstNumber(...values) {
  for (const value of values) {
    const n = toNumber(value);
    if (n !== null) return n;
  }
  return null;
}

function cleanLabel(value) {
  return value === null || value === undefined ? '' : String(value).trim();
}

function maskName(name) {
  const parts = cleanLabel(name).split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '';
  if (parts.length === 1) return `${parts[0]}.`;
  return `${parts[0]} ${parts[parts.length - 1][0].toUpperCase()}.`;
}

function maskPhone(phone) {
  const digits = String(phone || '').replace(/\D/g, '');
  if (digits.length < 4) return '';
  return `+91 ******${digits.slice(-4)}`;
}

function isoOrNull(value) {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function getCoordinates(lat, lng) {
  const latitude = toNumber(lat);
  const longitude = toNumber(lng);
  if (latitude === null || longitude === null) return null;
  return { lat: latitude, lng: longitude };
}

function parsePayload(payload) {
  if (!payload) return null;
  if (typeof payload === 'object') return payload;
  try {
    return JSON.parse(payload);
  } catch {
    return null;
  }
}

function stageIndexForStatus(status) {
  const normalized = normalizeLifecycleStatus(status);
  return Object.prototype.hasOwnProperty.call(STATUS_TO_STAGE, normalized)
    ? STATUS_TO_STAGE[normalized]
    : null;
}

/**
 * Resolve the active lifecycle stage from every status axis available.
 *
 * The max index wins: public tracking may report DELIVERED while a stale
 * enquiry row still says CONFIRMED, and the customer must see the furthest
 * progress the server has published.
 *
 * @param {{enquiry?:object, booking?:object, tracking?:object, quotation?:object}} input
 * @returns {{index:number, complete:boolean, statuses:string[]}}
 */
export function resolveLifecycleStage({ enquiry, booking, tracking, quotation } = {}) {
  const rawStatuses = [
    tracking?.currentStage,
    tracking?.rawStatus,
    booking?.status,
    booking?.quote_status,
    booking?.current_status,
    enquiry?.status,
    enquiry?.booking?.status,
    enquiry?.progress_stage,
    quotation?.status,
  ].filter(Boolean);

  const indices = rawStatuses.map(stageIndexForStatus).filter((n) => n !== null);
  let index = indices.length ? Math.max(...indices) : 0;

  const quoteAccepted =
    normalizeLifecycleStatus(booking?.quote_status) === 'ACCEPTED' ||
    normalizeLifecycleStatus(tracking?.quote?.status) === 'ACCEPTED' ||
    Boolean(quotation?.confirmed_at || enquiry?.timeline?.accepted_at);

  // Immediately after acceptance the stage is Vehicle, not "Confirmed" — that
  // is the exact state the product spec describes for this page.
  if (index <= 2 && quoteAccepted) index = 3;

  const complete =
    rawStatuses.some(isFinalLifecycleStatus) ||
    normalizeLifecycleStatus(booking?.status) === 'COMPLETED';

  return {
    index: Math.max(0, Math.min(9, index)),
    complete,
    statuses: rawStatuses.map(normalizeLifecycleStatus),
  };
}

/** COMPLETED / CURRENT / UPCOMING for one stage. */
export function stageState(index, currentIndex, complete = false) {
  if (complete) return 'COMPLETED';
  if (index < currentIndex) return 'COMPLETED';
  if (index === currentIndex) return 'CURRENT';
  return 'UPCOMING';
}

/**
 * Timestamp per lifecycle stage, from every timestamp-bearing payload.
 * @returns {Record<string, string|null>} ISO strings keyed by stage key
 */
export function buildStageTimestamps({ enquiry, booking, tracking, quotation } = {}) {
  const timestamps = {};

  const put = (key, value) => {
    const iso = isoOrNull(value);
    if (!iso) return;
    const ms = new Date(iso).getTime();
    if (!timestamps[key] || ms < new Date(timestamps[key]).getTime()) {
      timestamps[key] = iso;
    }
  };

  const timeline = enquiry?.timeline || {};
  put('enquiry', pick(booking?.created_at, timeline.created_at, tracking?.timeline?.[0]?.timestamp));
  put('quote', pick(quotation?.sent_at, enquiry?.pricing?.quoted_at, booking?.quote_sent_at, timeline.quoted_at));
  put('confirmed', pick(quotation?.confirmed_at, timeline.accepted_at, booking?.quote_accepted_at, timeline.confirmed_at, booking?.confirmed_at));
  put('vehicle', pick(enquiry?.assignment?.assigned_at, booking?.driver_assigned_at));
  put('delivery', pick(booking?.delivered_at, timeline.completed_at));
  put('pod', pick(booking?.pod_uploaded_at, tracking?.podStatus?.uploadedAt));
  put('completed', pick(timeline.completed_at, booking?.completed_at));

  for (const step of tracking?.timeline || []) {
    const key = TRACKING_STAGE_TO_KEY[normalizeLifecycleStatus(step?.stage)];
    if (key && step?.timestamp) put(key, step.timestamp);
  }

  for (const event of enquiry?.events || []) {
    const key = ENQUIRY_EVENT_TO_KEY[normalizeLifecycleStatus(event?.type || event?.event_type)];
    if (key) put(key, event?.created_at);
  }

  for (const event of booking?.bookingEvents || []) {
    const type = normalizeLifecycleStatus(event?.event_type);
    const payload = parsePayload(event?.event_payload);
    const key = BOOKING_EVENT_TO_KEY[type];
    if (key) put(key, event?.created_at);

    if (type === 'STATUS_CHANGED') {
      const nextStatus = normalizeLifecycleStatus(payload?.to || payload?.status);
      const nextIndex = stageIndexForStatus(nextStatus);
      if (nextIndex !== null) {
        const keyForStatus = CONFIRMED_LIFECYCLE_STAGES[nextIndex]?.key;
        if (keyForStatus) put(keyForStatus, event?.created_at);
      }
    }
  }

  const activeStage = resolveLifecycleStage({ enquiry, booking, tracking, quotation });
  if (activeStage.complete && booking?.updated_at) put('completed', booking.updated_at);

  return Object.fromEntries(
    CONFIRMED_LIFECYCLE_STAGES.map((stage) => [stage.key, timestamps[stage.key] || null])
  );
}

function activityKey(label, timestamp) {
  const minute = timestamp ? new Date(timestamp).toISOString().slice(0, 16) : '';
  return `${String(label || '').trim().toLowerCase()}|${minute}`;
}

/**
 * Merge the real event feeds into a newest-first activity list.
 */
export function buildActivityFeed({ enquiry, booking, tracking, quotation, createdAt } = {}) {
  const items = [];

  const add = (label, timestamp, tone = 'slate', detail = '') => {
    const iso = isoOrNull(timestamp);
    const text = cleanLabel(label);
    if (!iso || !text) return;
    items.push({ label: text, timestamp: iso, tone, detail: cleanLabel(detail) });
  };

  // The public timeline already labels the first step "Request Received".
  // Using the same label here lets the dedupe collapse the two sources into the
  // single real event instead of showing it twice under different wording.
  add(
    'Request Received',
    pick(enquiry?.timeline?.created_at, createdAt, booking?.created_at),
    'slate'
  );

  for (const event of enquiry?.events || []) {
    add(event?.message, event?.created_at, 'blue');
  }

  for (const event of booking?.bookingEvents || []) {
    const type = normalizeLifecycleStatus(event?.event_type);
    const payload = parsePayload(event?.event_payload);
    const message = pick(payload?.message, payload?.description, humanizeEventType(type));
    add(message, event?.created_at, 'slate');
  }

  if (quotation?.sent_at) {
    add(
      quotation?.quotation_number
        ? `Quotation ${quotation.quotation_number} sent`
        : 'Quotation sent to customer',
      quotation.sent_at,
      'amber'
    );
  }
  add(
    'Quote accepted & booking confirmed',
    pick(quotation?.confirmed_at, enquiry?.timeline?.accepted_at, booking?.quote_accepted_at, booking?.confirmed_at),
    'emerald'
  );
  add('Vehicle & driver assigned', pick(enquiry?.assignment?.assigned_at, booking?.driver_assigned_at), 'emerald');
  add('Shipment delivered', pick(booking?.delivered_at, tracking?.podStatus?.uploadedAt), 'emerald');
  add('Trip completed & settled', pick(enquiry?.timeline?.completed_at, booking?.completed_at, booking?.updated_at), 'emerald');

  for (const step of tracking?.timeline || []) {
    if (step?.timestamp && (step.state === 'COMPLETED' || step.state === 'CURRENT')) {
      add(step.label, step.timestamp, step.state === 'CURRENT' ? 'blue' : 'slate', step.description);
    }
  }

  const seen = new Set();
  return items
    .filter((item) => {
      const key = activityKey(item.label, item.timestamp);
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp))
    .slice(0, 10);
}

function humanizeEventType(type) {
  return String(type || '')
    .toLowerCase()
    .replace(/_/g, ' ')
    .replace(/^\w/, (c) => c.toUpperCase());
}

function resolveEndpoints(enquiry, booking, tracking) {
  return {
    pickupLabel: cleanLabel(
      pick(enquiry?.route?.pickup_location, booking?.pickup_location, tracking?.route?.pickupLabel)
    ),
    dropLabel: cleanLabel(
      pick(enquiry?.route?.drop_location, booking?.drop_location, tracking?.route?.dropLabel)
    ),
    pickupAddress: cleanLabel(
      pick(enquiry?.route?.pickup_address, booking?.pickup_address, tracking?.route?.pickupLabel)
    ),
    dropAddress: cleanLabel(
      pick(enquiry?.route?.drop_address, booking?.drop_address, tracking?.route?.dropLabel)
    ),
    pickup: getCoordinates(
      pick(enquiry?.route?.pickup_latitude, booking?.pickup_latitude, tracking?.route?.pickupLat),
      pick(enquiry?.route?.pickup_longitude, booking?.pickup_longitude, tracking?.route?.pickupLng)
    ),
    drop: getCoordinates(
      pick(enquiry?.route?.drop_latitude, booking?.drop_latitude, tracking?.route?.dropLat),
      pick(enquiry?.route?.drop_longitude, booking?.drop_longitude, tracking?.route?.dropLng)
    ),
    distanceKm: firstNumber(
      enquiry?.route?.distance_km,
      booking?.estimated_distance_km,
      tracking?.route?.distanceKm
    ),
    pickupDate: pick(enquiry?.schedule?.pickup_date, booking?.pickup_date, tracking?.route?.pickupDate),
    pickupTime: pick(enquiry?.schedule?.pickup_time, booking?.pickup_time, tracking?.route?.pickupTime),
  };
}

const MILESTONE_TRIGGER_LABELS = Object.freeze({
  AT_BOOKING: 'Booking Advance',
  AT_LOADING: 'Loading Advance',
  AFTER_LOADING: 'Advance After Loading',
  AT_UNLOADING: 'Balance at Unloading',
  ON_POD: 'Balance on POD',
});

function normalizeAdditionalCharges(quotation, tracking) {
  const persisted = Array.isArray(quotation?.additional_charges) ? quotation.additional_charges : [];
  if (persisted.length > 0) {
    return persisted
      .filter(Boolean)
      .map((charge) => ({
        name: cleanLabel(charge?.charges_name) || 'Additional charge',
        rate: firstNumber(charge?.rate) || 0,
        quantity: firstNumber(charge?.quantity) || 1,
        unit: cleanLabel(charge?.quantity_unit),
        taxPercentage: firstNumber(charge?.tax_rate),
        total: firstNumber(charge?.total) || 0,
      }));
  }

  const tracked = tracking?.quote?.structuredQuote?.additionalChargeItems;
  if (!Array.isArray(tracked)) return [];

  return tracked
    .filter(Boolean)
    .map((charge) => {
      const rate = firstNumber(charge?.rateInr) || 0;
      const quantity = firstNumber(charge?.quantity) || 1;
      const taxPercentage = firstNumber(charge?.taxPercent) || 0;
      return {
        name: cleanLabel(charge?.name) || 'Additional charge',
        rate,
        quantity,
        unit: cleanLabel(charge?.unitLabel),
        taxPercentage,
        total: firstNumber(charge?.totalInr) ?? Math.round(rate * Math.max(1, quantity) * (1 + taxPercentage / 100)),
      };
    });
}

function buildTrackedSchedule(tracking, finalPrice, paidAmount) {
  const raw = tracking?.quote?.structuredQuote?.paymentMilestones;
  if (!Array.isArray(raw) || raw.length === 0) return [];

  let prior = 0;
  return raw
    .filter(Boolean)
    .map((milestone) => {
      const mode = cleanLabel(milestone?.mode).toUpperCase();
      const value = firstNumber(milestone?.value) || 0;
      const isBalance = milestone?.isAutoBalance === true;
      let amount = isBalance
        ? Math.max(0, (finalPrice ?? 0) - prior)
        : mode === 'PERCENT'
          ? Math.round(((finalPrice ?? 0) * value) / 100)
          : value;
      amount = Math.max(0, amount);
      prior += amount;
      const trigger = cleanLabel(milestone?.triggerStage).toUpperCase();
      return {
        label:
          cleanLabel(milestone?.description) ||
          MILESTONE_TRIGGER_LABELS[trigger] ||
          (isBalance ? 'Balance at Unloading' : 'Payment milestone'),
        amount,
        status: paidAmount >= prior - 0.01 ? 'Paid' : 'Pending',
      };
    });
}

function resolveCommercial({ quotation, booking, tracking, enquiry }) {
  const structured = tracking?.quote?.structuredQuote || null;

  const finalPrice = firstNumber(
    quotation?.total_billing_amount,
    booking?.final_price,
    enquiry?.pricing?.final_quoted_price,
    tracking?.quote?.amountInr,
    structured?.totalBillingAmountInr
  );

  const paidAmount =
    firstNumber(
      tracking?.paymentStatus?.advancePaid,
      booking?.advance_paid,
      booking?.amount_paid,
      enquiry?.payment?.paid_amount
    ) || 0;

  const settlement = normalizeLifecycleStatus(
    pick(tracking?.paymentStatus?.status, booking?.settlement_status, quotation?.payment_status)
  );

  let paymentStatus = 'Pending';
  if (['PAID', 'SETTLED', 'COMPLETED', 'RECEIVED'].includes(settlement) || (finalPrice > 0 && paidAmount >= finalPrice)) {
    paymentStatus = 'Paid';
  } else if (['PARTIAL', 'PARTIALLY_PAID', 'PART_PAID'].includes(settlement) || paidAmount > 0) {
    paymentStatus = 'Part Paid';
  }

  // A quotation number is the enquiry's canonical BTB code (see
  // QuotationService.buildQuotationNumber), so the lifecycle id is an honest
  // fallback when the public tracking payload carries no quotation row.
  const quoteRef = cleanLabel(
    pick(
      quotation?.quotation_number,
      booking?.quotation_number,
      structured?.quotationNumber,
      enquiry?.reference_code,
      tracking?.referenceCode,
      tracking?.requestId
    )
  );

  const rawGstType = cleanLabel(quotation?.gst_type || structured?.gstType).toUpperCase();
  const gstMode =
    rawGstType === 'RCM'
      ? 'RCM'
      : rawGstType === 'FORWARD_CHARGE' || rawGstType === 'FCM'
        ? 'FCM'
        : rawGstType === 'EXEMPT' || rawGstType === 'NONE'
          ? 'Exempt'
          : '—';

  const gstPercentage = firstNumber(quotation?.gst_percentage, structured?.gstRatePercent);
  const gstAmount = firstNumber(quotation?.gst_amount, structured?.gstOnFreightInr);
  const baseFreight = firstNumber(
    quotation?.total_freight,
    quotation?.freight,
    structured?.baseFreightInr,
    tracking?.quote?.itemized?.baseFreightInr
  );
  const additionalChargeItems = normalizeAdditionalCharges(quotation, tracking);
  const additionalCharges =
    firstNumber(quotation?.total_additional_charges, structured?.additionalChargesTaxInr) ??
    tracking?.quote?.itemized?.additionalChargeInr ??
    additionalChargeItems.reduce((sum, item) => sum + item.total, 0);
  const balanceDue = finalPrice !== null ? Math.max(0, finalPrice - paidAmount) : null;

  const milestoneRows = Array.isArray(quotation?.milestones) ? quotation.milestones : [];
  let cumulative = 0;
  let schedule = milestoneRows
    .map((milestone) => {
      const amount = firstNumber(milestone?.computed_amount, milestone?.amount_value);
      if (amount === null) return null;
      cumulative += amount;
      return {
        label: cleanLabel(milestone?.due_point) || 'Payment milestone',
        amount,
        status: paidAmount >= cumulative - 0.01 ? 'Paid' : 'Pending',
      };
    })
    .filter(Boolean);

  if (schedule.length === 0) {
    schedule = buildTrackedSchedule(tracking, finalPrice, paidAmount);
  }

  if (schedule.length === 0 && finalPrice !== null && finalPrice > 0) {
    schedule.push({
      label:
        quotation?.payment_schedule_type === 'FULL_PAYMENT_IN_ADVANCE'
          ? 'Full Payment in Advance'
          : 'Confirmed Booking Freight',
      amount: finalPrice,
      status: paidAmount >= finalPrice - 0.01 ? 'Paid' : 'Pending',
    });
  }

  return {
    finalPrice,
    finalPriceLabel: finalPrice !== null ? `₹${Math.round(finalPrice).toLocaleString('en-IN')}` : '—',
    paidAmount,
    balanceDue,
    paymentStatus,
    paymentTone: paymentStatus === 'Paid' ? 'emerald' : 'amber',
    quoteRef,
    quoteStatus: cleanLabel(quotation?.status || booking?.quote_status),
    gstMode,
    gstPercentage,
    gstAmount,
    baseFreight,
    additionalCharges,
    additionalChargesTax: firstNumber(quotation?.additional_charges_tax) || 0,
    additionalChargeItems,
    scheduleLabel: cleanLabel(quotation?.payment_schedule_label),
    schedule,
    quotationAcceptedAt: pick(
      quotation?.confirmed_at,
      structured?.quoteAcceptedAt,
      enquiry?.timeline?.accepted_at,
      booking?.quote_accepted_at
    ),
  };
}

function resolveCargo({ enquiry, booking, tracking }) {
  const quantity = firstNumber(enquiry?.shipment?.quantity);
  const quantityUnit = cleanLabel(enquiry?.shipment?.quantity_unit);
  const weight = firstNumber(enquiry?.shipment?.weight, booking?.goods_weight_kg);
  const weightUnit = cleanLabel(enquiry?.shipment?.weight_unit) || (booking?.goods_weight_kg != null ? 'kg' : '');

  const parts = [];
  if (quantity !== null) {
    parts.push(`${quantity.toLocaleString('en-IN')}${quantityUnit ? ` ${quantityUnit}` : ''}`);
  }
  if (weight !== null) {
    parts.push(`${weight.toLocaleString('en-IN')}${weightUnit ? ` ${weightUnit}` : ''}`);
  }
  if (parts.length === 0 && booking?.number_of_items != null) {
    parts.push(`${Number(booking.number_of_items).toLocaleString('en-IN')} items`);
  }

  return {
    material: cleanLabel(
      pick(enquiry?.shipment?.material, booking?.goods_description, tracking?.shipment?.materialGoods)
    ),
    quantityLabel: parts.join(' · '),
    weightLabel:
      weight !== null
        ? `${weight.toLocaleString('en-IN')}${weightUnit ? ` ${weightUnit}` : ''}`
        : cleanLabel(tracking?.shipment?.approxWeight),
    quantityUnit,
    specialInstructions: cleanLabel(
      pick(enquiry?.shipment?.special_instructions, booking?.special_instructions)
    ),
    tripType: 'Point-to-point',
    goodsCategory: cleanLabel(pick(enquiry?.shipment?.goods_category, booking?.goods_type)),
    fragile: Boolean(enquiry?.shipment?.fragile || booking?.fragile),
  };
}

function resolveVehicle({ enquiry, booking, tracking }) {
  const assignment = enquiry?.assignment || null;
  const trackingVehicle = tracking?.vehicleAndDriver || null;

  const vehicleNumber = cleanLabel(
    pick(
      assignment?.vehicle_number,
      trackingVehicle?.vehicleNumber,
      booking?.vehicle_number,
      booking?.truck_number_snapshot
    )
  );
  const driverName = cleanLabel(
    pick(
      assignment?.driver_name,
      trackingVehicle?.driverName,
      booking?.driver?.first_name
        ? `${booking.driver.first_name} ${booking.driver.last_name || ''}`.trim()
        : null,
      booking?.snapshot_driver?.driver_name
    )
  );
  const driverPhone = cleanLabel(
    pick(trackingVehicle?.driverPhone, assignment?.driver_phone, booking?.driver?.phone)
  );

  return {
    assigned: Boolean(vehicleNumber || driverName),
    vehicleNumber,
    vehicleType: cleanLabel(
      pick(
        assignment?.vehicle_type,
        trackingVehicle?.vehicleType,
        booking?.vehicle_type,
        booking?.vehicle_type_required
      )
    ),
    requestedVehicleType: cleanLabel(enquiry?.vehicle?.requested_vehicle_name),
    capacityKg: firstNumber(assignment?.vehicle_capacity_kg, booking?.vehicle?.capacity_kg),
    bodyType: cleanLabel(pick(assignment?.vehicle_body_type, booking?.vehicle?.body_type)),
    driverName,
    driverPhone,
    driverVerified: assignment?.driver_verified === true,
    driverRating: firstNumber(assignment?.driver_rating, booking?.driver?.rating),
    driverDeliveries: firstNumber(assignment?.driver_total_deliveries, booking?.driver?.total_deliveries),
    assignedAt: pick(assignment?.assigned_at, booking?.driver_assigned_at),
  };
}

/**
 * Build the complete confirmed-booking view model.
 *
 * @param {object} input
 * @param {string} input.fallbackId route parameter
 * @param {object|null} [input.enquiry] customer enquiry DTO
 * @param {object|null} [input.booking] GET /api/bookings/track/:reference payload
 * @param {object|null} [input.tracking] GET /api/v1/public/track/:identifier payload
 * @param {object|null} [input.quotation] persisted quotation
 */
export function buildConfirmedBookingView({
  fallbackId,
  enquiry = null,
  booking = null,
  tracking = null,
  quotation = null,
} = {}) {
  const bookingId = cleanLabel(
    pick(
      enquiry?.reference_code,
      enquiry?.booking?.reference_code,
      enquiry?.enquiry_number,
      enquiry?.booking?.booking_number,
      tracking?.requestId,
      tracking?.referenceCode,
      booking?.reference_code,
      booking?.booking_number,
      fallbackId
    )
  );

  const lifecycle = resolveLifecycleStage({ enquiry, booking, tracking, quotation });
  const endpoints = resolveEndpoints(enquiry, booking, tracking);
  const commercial = resolveCommercial({ quotation, booking, tracking, enquiry });
  const cargo = resolveCargo({ enquiry, booking, tracking });
  const vehicle = resolveVehicle({ enquiry, booking, tracking });

  const enquiryCustomerName = cleanLabel(enquiry?.customer?.name);
  const enquiryCustomerPhone = cleanLabel(enquiry?.customer?.mobile);
  const bookingCustomerName = cleanLabel(
    booking?.customer_first_name
      ? `${booking.customer_first_name} ${booking.customer_last_name || ''}`.trim()
      : null
  );
  const customer = {
    name: enquiryCustomerName || cleanLabel(tracking?.customerName) || maskName(bookingCustomerName),
    phone:
      enquiryCustomerPhone ||
      cleanLabel(tracking?.customerPhoneMasked) ||
      maskPhone(booking?.customer_phone),
    fullNameVisible: Boolean(enquiryCustomerName),
  };

  const stageTimestamps = buildStageTimestamps({ enquiry, booking, tracking, quotation });
  const activity = buildActivityFeed({
    enquiry,
    booking,
    tracking,
    quotation,
    createdAt: stageTimestamps.enquiry,
  });

  const podUrl = cleanLabel(
    pick(
      tracking?.podStatus?.fileUrl,
      booking?.pod_file_url,
      booking?.podUrl,
      booking?.delivery_proof_image,
      Array.isArray(tracking?.documents)
        ? tracking.documents.find((doc) => normalizeLifecycleStatus(doc?.type) === 'POD')?.fileUrl
        : null
    )
  );

  const lrUrl = cleanLabel(
    pick(
      booking?.lr_url,
      booking?.bilty_url,
      Array.isArray(tracking?.documents)
        ? tracking.documents.find((doc) => ['LR', 'GR'].includes(normalizeLifecycleStatus(doc?.type)))?.fileUrl
        : null
    )
  );

  return {
    bookingId,
    lifecycleIndex: lifecycle.index,
    lifecycleComplete: lifecycle.complete,
    statuses: lifecycle.statuses,
    isConfirmed: Boolean(tracking?.isConfirmedBooking) || lifecycle.index >= 3,
    route: {
      ...endpoints,
      distanceLabel: endpoints.distanceKm !== null ? formatKm(endpoints.distanceKm) : '',
    },
    cargo,
    vehicle,
    customer,
    commercial,
    stageTimestamps,
    activity,
    documents: {
      quotation: {
        available: Boolean(commercial.quoteRef || commercial.finalPrice !== null),
        reference: commercial.quoteRef,
      },
      lr: {
        available: Boolean(lrUrl) || lifecycle.index >= 5,
        url: lrUrl,
        // The LR/bilty is issued when the shipment leaves the origin — the
        // Dispatch stage — so the vault must open exactly then.
        unlocked: lifecycle.index >= 5,
      },
      pod: {
        available: Boolean(podUrl),
        url: podUrl,
        // Proof of delivery is collected at delivery, matching the card's
        // "Unlocks at Delivery" label.
        unlocked: lifecycle.index >= 7,
      },
    },
    updatedAt: pick(tracking?.updatedAt, booking?.updated_at, enquiry?.timeline?.confirmed_at),
  };
}
