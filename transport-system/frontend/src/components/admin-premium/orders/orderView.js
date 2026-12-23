/**
 * orderView.js — presentation model for the Total Orders page.
 * ---------------------------------------------------------------------------
 * One pure normalizer turns a raw booking row from GET /api/admin/bookings
 * (or GET /api/admin/bookings/by-number/:bookingNumber) into the shape every
 * Total Orders component renders.
 *
 * Sources of truth:
 *   - Backend hydration: row.vehicle / row.driver / row.trip (latest linked
 *     Trip with vehicle + driver + owner) / row.operational_stage.
 *   - Fallback: frontend resolveOrder(row, row.trip) so legacy responses still
 *     resolve to a real stage instead of showing raw lowercase "confirmed".
 *
 * Null-safe throughout: sparse rows render em dashes / "Pending" / "Not
 * linked", never "undefined", "NaN" or fabricated sample data.
 */

import { resolveOrder, STAGE_INDEX } from '../../../utils/orderStatus';
import { formatDate, distance as formatDistance, inr, EM_DASH } from '../../../utils/orderFormat';
import {
  buildVehicleHirePath,
  normalizeTripId,
} from '../enquiries/hireHandoff';

/* ── Muted semantic palette (exact Total Orders tokens) ───────────────────── */
const TONES = {
  slate: { fg: '#334155', bg: '#F1F5F9', dot: '#64748B', border: '#CBD5E1' },
  indigo: { fg: '#4F46E5', bg: '#EEF2FF', dot: '#4F46E5', border: '#C7D2FE' },
  amber: { fg: '#92400E', bg: '#FFFBEB', dot: '#D97706', border: '#FDE68A' },
  blue: { fg: '#2563EB', bg: '#EFF6FF', dot: '#2563EB', border: '#BFDBFE' },
  teal: { fg: '#0D9488', bg: '#F0FDFA', dot: '#0D9488', border: '#99F6E4' },
  emerald: { fg: '#059669', bg: '#ECFDF5', dot: '#059669', border: '#A7F3D0' },
  rose: { fg: '#DC2626', bg: '#FEF2F2', dot: '#DC2626', border: '#FECACA' },
};

const STAGE_DEF = {
  ENQUIRY: { tone: 'slate', label: 'Enquiry' },
  QUOTATION: { tone: 'slate', label: 'Quotation' },
  ORDER_CONFIRMED: { tone: 'indigo', label: 'Order Confirmed' },
  VEHICLE_HIRED: { tone: 'amber', label: 'Vehicle Pending' },
  LOADING: { tone: 'blue', label: 'Loading' },
  DISPATCH: { tone: 'blue', label: 'Dispatch' },
  TRANSIT: { tone: 'indigo', label: 'In Transit' },
  DELIVERY: { tone: 'teal', label: 'Out for Delivery' },
  POD: { tone: 'amber', label: 'POD Pending' },
  COMPLETED: { tone: 'emerald', label: 'Completed' },
};

const VALID_STAGES = Object.keys(STAGE_DEF);

/** Build the semantic style object for a lifecycle stage. */
export function getStageMeta(stageKey, { blocked = false, hasFleet = false } = {}) {
  const key = VALID_STAGES.includes(stageKey) ? stageKey : 'ENQUIRY';
  let def = STAGE_DEF[key];
  let tone = def.tone;
  let label = def.label;
  if (key === 'VEHICLE_HIRED') {
    if (hasFleet) {
      tone = 'teal';
      label = 'Vehicle Hired';
    } else {
      tone = 'amber';
      label = 'Vehicle Pending';
    }
  }
  if (blocked) tone = 'rose';
  const palette = TONES[tone] || TONES.slate;
  return {
    key,
    label,
    tone,
    blocked,
    dot: palette.dot,
    bg: palette.bg,
    text: palette.fg,
    border: palette.border,
  };
}

/* ── Formatting / text helpers ────────────────────────────────────────────── */

const isBlank = (v) =>
  v === null || v === undefined || v === '' || (typeof v === 'number' && !Number.isFinite(v));

export const firstNonBlank = (...values) => {
  for (const v of values) {
    if (!isBlank(v) && String(v).trim() !== '' && String(v).trim() !== 'null') return v;
  }
  return null;
};

const PLUS_CODE_RE = /\b[A-Z0-9]{4}\+[A-Z0-9]{2,3}\b/i;

function cleanCity(city) {
  const raw = String(city || '').trim();
  if (!raw) return '';
  // Offline bookings sometimes store "Bihar 800001" as the city.
  if (/^(bihar|india)\s*[-]?\s*\d{6}$/i.test(raw)) return '';
  if (/^\d{6}$/.test(raw)) return '';
  return raw;
}

/**
 * Shorten a verbose address / Plus Code for the compact table corridor.
 * Full addresses remain available (and are shown in the card + drawer).
 */
export function shortenPlace(fullAddress, fallbackCity) {
  const city = cleanCity(fallbackCity);
  const source = String(fullAddress || '').trim();
  if (!source) return city || EM_DASH;

  const parts = source
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean)
    .filter((part) => {
      if (PLUS_CODE_RE.test(part)) return false;
      if (/^(bihar|india)$/i.test(part)) return false;
      if (/^[A-Za-z .]+[ -]?\d{6}$/.test(part)) return false;
      if (/^\d{6}$/.test(part)) return false;
      return true;
    });

  if (parts.length === 0) return city || source;
  let short;
  if (parts.length === 1) {
    short = parts[0];
  } else {
    const first = parts[0];
    const last = parts[parts.length - 1];
    short = first.toLowerCase() === last.toLowerCase() ? first : `${first}, ${last}`;
  }
  if (short.length > 48) {
    const first = parts[0];
    const last = parts[parts.length - 1];
    if (parts.length > 2 && first.toLowerCase() !== last.toLowerCase()) {
      short = `${first.slice(0, 24)}…, ${last}`;
    } else {
      short = `${short.slice(0, 44)}…`;
    }
  }
  return short || city || EM_DASH;
}

export function initialsOf(name) {
  const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return '';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

function toDate(value) {
  if (isBlank(value)) return null;
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const [y, m, d] = value.split('-').map(Number);
    return new Date(y, m - 1, d);
  }
  const dt = new Date(value);
  return Number.isNaN(dt.getTime()) ? null : dt;
}

export function relativeAge(value, now = new Date()) {
  const dt = toDate(value);
  if (!dt) return null;
  const ms = now.getTime() - dt.getTime();
  if (!Number.isFinite(ms)) return null;
  if (ms < 0) {
    const daysAhead = Math.ceil(Math.abs(ms) / 86400000);
    return daysAhead <= 1 ? 'In 1d' : `In ${daysAhead}d`;
  }
  const hours = Math.floor(ms / 3600000);
  if (hours < 1) return 'Just now';
  if (hours < 24) return `${hours}h old`;
  const days = Math.floor(hours / 24);
  if (days < 60) return `${days}d old`;
  const months = Math.floor(days / 30);
  return `${months}mo old`;
}

export function telHref(phone) {
  const cleaned = String(phone || '').replace(/[^\d+]/g, '');
  return cleaned ? `tel:${cleaned}` : null;
}

export function telDigits(phone) {
  return String(phone || '').replace(/[^\d+]/g, '');
}

export const ATTENTION_REASON_LABELS = {
  missing_customer: 'Customer not linked',
  missing_vehicle: 'Vehicle not assigned',
  missing_driver: 'Driver not assigned',
  stage_lag: 'Booking stage lags behind trip',
};

/* ── Filter / query model ─────────────────────────────────────────────────── */

export const PAGE_LIMITS = [10, 25, 50];
export const EXPORT_LIMIT = 100;
const REQUEST_LIMITS = [...PAGE_LIMITS, EXPORT_LIMIT];
export const DEFAULT_LIMIT = 25;
export const DEFAULT_SORT = 'newest';

export const SORT_OPTIONS = [
  { value: 'newest', label: 'Newest first', sort_by: 'created_at', sort_order: 'desc' },
  { value: 'oldest', label: 'Oldest first', sort_by: 'created_at', sort_order: 'asc' },
  { value: 'pickup_asc', label: 'Pickup date: soonest', sort_by: 'pickup_date', sort_order: 'asc' },
  { value: 'pickup_desc', label: 'Pickup date: latest', sort_by: 'pickup_date', sort_order: 'desc' },
  { value: 'fare_desc', label: 'Fare: high to low', sort_by: 'final_price', sort_order: 'desc' },
  { value: 'booking_no_asc', label: 'Booking No: A → Z', sort_by: 'booking_number', sort_order: 'asc' },
];

export const STAGE_OPTIONS = [
  { value: '', label: 'All stages' },
  { value: 'ENQUIRY', label: 'Enquiry' },
  { value: 'QUOTATION', label: 'Quotation' },
  { value: 'ORDER_CONFIRMED', label: 'Order Confirmed' },
  { value: 'VEHICLE_HIRED', label: 'Vehicle Pending' },
  { value: 'LOADING', label: 'Loading' },
  { value: 'DISPATCH', label: 'Dispatch' },
  { value: 'TRANSIT', label: 'In Transit' },
  { value: 'DELIVERY', label: 'Delivered' },
  { value: 'POD', label: 'POD Pending' },
  { value: 'COMPLETED', label: 'Completed' },
  { value: 'DATA_ATTENTION', label: 'Data Attention' },
];

export const ASSIGNMENT_OPTIONS = [
  { value: '', label: 'All assignments' },
  { value: 'assigned', label: 'Assigned' },
  { value: 'unassigned', label: 'Unassigned' },
];

export const DATE_RANGE_OPTIONS = [
  { value: '', label: 'All dates' },
  { value: '7d', label: 'Last 7 days' },
  { value: '30d', label: 'Last 30 days' },
  { value: '90d', label: 'Last 90 days' },
];

export const QUICK_FILTERS = [
  { key: 'all', label: 'All Orders', stage: '', countKey: 'totalOrders' },
  { key: 'vehicle_pending', label: 'Vehicle Pending', stage: 'VEHICLE_HIRED', countKey: 'vehiclePending' },
  { key: 'in_transit', label: 'In Transit', stage: 'TRANSIT', countKey: 'inTransit' },
  { key: 'delivered', label: 'Delivered', stage: 'DELIVERY', countKey: 'delivered' },
  { key: 'pod_pending', label: 'POD Pending', stage: 'POD', countKey: 'podPending' },
  { key: 'completed', label: 'Completed', stage: 'COMPLETED', countKey: 'completed' },
  { key: 'data_attention', label: 'Data Attention', stage: 'DATA_ATTENTION', countKey: 'dataAttention' },
];

export function stageLabelFor(value) {
  return STAGE_OPTIONS.find((o) => o.value === value)?.label || value;
}

export function dateRangeLabelFor(value) {
  return DATE_RANGE_OPTIONS.find((o) => o.value === value)?.label || value;
}

function isoLocal(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function dateRangeBounds(value, now = new Date()) {
  const days = { '7d': 7, '30d': 30, '90d': 90 }[value];
  if (!days) return {};
  const end = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const start = new Date(end.getFullYear(), end.getMonth(), end.getDate());
  start.setDate(start.getDate() - (days - 1));
  return { date_from: isoLocal(start), date_to: isoLocal(end) };
}

export function buildOrdersQuery({
  search = '',
  stage = '',
  assignment = '',
  dateRange = '',
  sort = DEFAULT_SORT,
  page = 1,
  limit = DEFAULT_LIMIT,
} = {}) {
  const sortDef = SORT_OPTIONS.find((o) => o.value === sort) || SORT_OPTIONS[0];
  const safeLimit = REQUEST_LIMITS.includes(Number(limit)) ? Number(limit) : DEFAULT_LIMIT;
  const safePage = Number.isInteger(Number(page)) && Number(page) > 0 ? Math.floor(Number(page)) : 1;
  const params = {
    page: safePage,
    limit: safeLimit,
    sort_by: sortDef.sort_by,
    sort_order: sortDef.sort_order,
  };
  const term = String(search || '').trim();
  if (term) params.search = term;
  if (stage) params.stage = stage;
  if (assignment) params.assignment = assignment;
  Object.assign(params, dateRangeBounds(dateRange));
  return params;
}

/* ── Contextual trip links (only for existing routes) ─────────────────────── */

export function contextualTripLink(order) {
  const tripId = normalizeTripId(order?.tripId);
  if (!tripId) return null;
  const base = `/admin/trips/${tripId}`;
  switch (order?.stageKey) {
    case 'ORDER_CONFIRMED':
    case 'VEHICLE_HIRED':
      return { to: buildVehicleHirePath(tripId), label: 'Open Vehicle Hire' };
    case 'LOADING':
      return { to: `${base}/loading`, label: 'Open Loading' };
    case 'DISPATCH':
      return { to: `${base}/dispatch`, label: 'Open Dispatch' };
    case 'TRANSIT':
      return { to: `${base}/transit`, label: 'Open Transit' };
    case 'DELIVERY':
      return { to: `${base}/delivery`, label: 'Open Delivery' };
    case 'POD':
      return { to: `${base}/pod`, label: 'Open POD' };
    case 'COMPLETED':
      return { to: `${base}/completed`, label: 'Open Completion' };
    case 'ENQUIRY':
    case 'QUOTATION':
      return { to: base, label: 'Open Trip Workspace' };
    default:
      return { to: base, label: 'Open Trip Workspace' };
  }
}

/* ── The normalizer ───────────────────────────────────────────────────────── */

const AWAITING_STAGES = new Set(['ORDER_CONFIRMED', 'VEHICLE_HIRED', 'LOADING', 'DISPATCH']);

export function normalizeOrder(rawRow, now = new Date()) {
  const raw = rawRow || {};
  const rawTrip = raw.trip || (Array.isArray(raw.trips) ? raw.trips[0] : null) || null;
  const tripVehicle = rawTrip?.vehicle || {};
  const tripDriver = rawTrip?.driver || {};
  const tripOwner = rawTrip?.transportOwner || {};
  const vehicleObj = raw.vehicle && typeof raw.vehicle === 'object' ? raw.vehicle : {};
  const driverObj = raw.driver && typeof raw.driver === 'object' ? raw.driver : {};
  const clientObj = raw.client && typeof raw.client === 'object' ? raw.client : {};

  const bookingNumber = firstNonBlank(
    raw.booking_number,
    raw.bookingNumber,
    raw.booking_reference,
    raw.reference_code
  ) || EM_DASH;
  const bookingId = raw.booking_id ?? null;

  /* Vehicle / driver (booking relation → trip relation → snapshot fallback) */
  const vehicleId = firstNonBlank(
    raw.vehicle_id,
    vehicleObj.vehicle_id,
    rawTrip?.vehicle_id,
    tripVehicle.vehicle_id
  );
  const vehicleNumber = firstNonBlank(
    vehicleObj.vehicle_number,
    raw.vehicle_number,
    tripVehicle.vehicle_number,
    rawTrip?.vehicle_number,
    raw.truck_number_snapshot
  );
  const vehicleName = firstNonBlank(vehicleObj.vehicle_name, raw.vehicle_name);
  const vehicleType = firstNonBlank(vehicleObj.vehicle_type, raw.vehicle_type, tripVehicle.vehicle_type);

  const driverId = firstNonBlank(
    raw.driver_id,
    driverObj.driver_id,
    rawTrip?.driver_id,
    tripDriver.driver_id
  );
  const driverName = firstNonBlank(
    driverObj.driver_name,
    raw.driver_name,
    tripDriver.driver_name,
    raw.driver_name_snapshot,
    [raw.driver_first_name, raw.driver_last_name].filter(Boolean).join(' ')
  );
  const hasDriverIdentity = Boolean(driverId || driverName);
  const driverMobile = hasDriverIdentity
    ? firstNonBlank(
        driverObj.mobile,
        driverObj.phone,
        raw.driver_mobile,
        raw.driver_phone,
        tripDriver.mobile,
        raw.mobile_snapshot
      )
    : null;

  const hasFleet = Boolean(vehicleNumber && driverName);
  const ownerName = firstNonBlank(
    raw.assigned_owner_name,
    raw.vehicle_owner_name,
    raw.transport_owner_name,
    raw.vehicleHireSummary?.vendor_name !== EM_DASH ? raw.vehicleHireSummary?.vendor_name : null,
    tripOwner.company_name,
    tripOwner.owner_name,
    rawTrip?.transport_owner_name,
    raw.partner_name,
    raw.owner_name_snapshot
  );
  const ownerMobile = firstNonBlank(
    raw.vehicle_owner_phone,
    raw.transport_owner_mobile,
    rawTrip?.transport_owner_mobile,
    tripOwner.mobile,
    raw.vehicleHireSummary?.vendor_mobile
  );

  /* Customer */
  const customerName = firstNonBlank(
    raw.customer_name,
    [raw.customer_first_name, raw.customer_last_name].filter(Boolean).join(' '),
    raw.client_name,
    clientObj.contact_person,
    clientObj.company_name
  );
  const customerPhone = firstNonBlank(
    raw.customer_phone,
    raw.client_phone,
    clientObj.phone
  );
  const customerEmail = firstNonBlank(raw.customer_email, clientObj.email);
  const customerAddress = firstNonBlank(
    raw.customer_address,
    clientObj.address,
    [clientObj.city, clientObj.state].filter(Boolean).join(', ')
  );
  const customerInitials = initialsOf(customerName);

  /* Route */
  const originRaw = firstNonBlank(
    raw.pickup_address,
    raw.pickup_location,
    raw.pickup_city,
    rawTrip?.pickup_location,
    rawTrip?.pickup_city
  );
  const destinationRaw = firstNonBlank(
    raw.drop_address,
    raw.drop_location,
    raw.drop_city,
    rawTrip?.drop_location,
    rawTrip?.drop_city
  );
  const originShort = shortenPlace(originRaw, raw.pickup_city || rawTrip?.pickup_city);
  const destinationShort = shortenPlace(destinationRaw, raw.drop_city || rawTrip?.drop_city);
  const originFull = originRaw || EM_DASH;
  const destinationFull = destinationRaw || EM_DASH;

  const distanceValue = Number(firstNonBlank(rawTrip?.distance_km, raw.estimated_distance_km));
  const distanceKm = Number.isFinite(distanceValue) && distanceValue > 0 ? distanceValue : null;
  const distanceLabel = distanceKm ? formatDistance(distanceKm) : EM_DASH;

  /* Lifecycle stage */
  const resolved = resolveOrder(raw, rawTrip);
  const backendStage = raw.operational_stage && typeof raw.operational_stage === 'object'
    ? raw.operational_stage
    : null;
  const stageKey = VALID_STAGES.includes(backendStage?.key) ? backendStage.key : resolved.stageKey;
  const blocked = Boolean(backendStage?.blocked || resolved.state === 'blocked');
  const blockedReason = backendStage?.blocked_reason || resolved.blockedReason || null;
  const stageIndex = STAGE_INDEX[stageKey] ?? resolved.stageIndex ?? 0;
  const stage = getStageMeta(stageKey, { blocked, hasFleet });
  const progressPct = Math.max(
    5,
    Math.min(100, Math.round(((stageIndex + 1) / Object.keys(STAGE_INDEX).length) * 100))
  );

  /* Dates / age / SLA hint */
  const createdAt = raw.created_at || null;
  const pickupDate = raw.pickup_date || null;
  const dateLabel = formatDate(pickupDate || createdAt);
  const ageLabel = relativeAge(createdAt || pickupDate, now);
  let slaHint = null;
  let waitingDays = null;
  if (!blocked && AWAITING_STAGES.has(stageKey)) {
    const started = toDate(createdAt || pickupDate);
    if (started) {
      const hours = (now.getTime() - started.getTime()) / 3600000;
      if (Number.isFinite(hours) && hours > 48) {
        waitingDays = Math.floor(hours / 24);
        slaHint = `Waiting ${waitingDays}d`;
      }
    }
  }

  /* Data attention flags */
  let attentionReasons = Array.isArray(raw.attention_reasons)
    ? raw.attention_reasons.filter(Boolean)
    : null;
  if (!attentionReasons) {
    attentionReasons = [];
    if (!customerName && !raw.user_id && !raw.client_id) attentionReasons.push('missing_customer');
    if (
      !blocked &&
      stageIndex >= STAGE_INDEX.VEHICLE_HIRED &&
      stageIndex <= STAGE_INDEX.POD
    ) {
      if (!vehicleNumber) attentionReasons.push('missing_vehicle');
      if (!driverName) attentionReasons.push('missing_driver');
    }
    const bookingOnly = resolveOrder(raw, null);
    if (
      !blocked &&
      bookingOnly.state !== 'blocked' &&
      stageIndex > bookingOnly.stageIndex
    ) {
      attentionReasons.push('stage_lag');
    }
  }
  const attentionLabels = attentionReasons.map(
    (reason) => ATTENTION_REASON_LABELS[reason] || reason
  );

  /* Money */
  const toAmount = (value) => {
    if (isBlank(value)) return null;
    const n = Number(value);
    return Number.isFinite(n) ? n : null;
  };
  const fare = toAmount(raw.final_price ?? raw.estimated_price ?? rawTrip?.freight_amount);
  const billed = toAmount(raw.totalBilled ?? raw.final_price ?? raw.estimated_price);
  const paid = toAmount(raw.totalPaid);
  const balanceDue = toAmount(raw.balanceDue);
  const hire = raw.vehicleHireSummary || null;

  /* Trip */
  const tripId = rawTrip?.trip_id ?? null;
  const tripNumber = rawTrip?.trip_number ?? null;
  const tripStatus = rawTrip?.status ?? null;
  const trip = rawTrip
    ? {
        id: tripId,
        number: tripNumber,
        status: tripStatus,
        distanceKm: distanceKm,
        freightAmount: toAmount(rawTrip.freight_amount),
        dispatchedAt: rawTrip.dispatched_at || null,
        loadingCompletedAt: rawTrip.loading_completed_at || null,
        expectedDeliveryDate: rawTrip.expected_delivery_date || null,
        ownerName: ownerName,
        ownerMobile: ownerMobile,
      }
    : null;

  return {
    raw,
    bookingId,
    bookingNumber,
    tripId,
    tripNumber,
    tripStatus,
    hasTrip: Boolean(tripId),
    trip,
    customerName: customerName || null,
    customerPhone: customerPhone || null,
    customerEmail: customerEmail || null,
    customerAddress: customerAddress || null,
    customerInitials,
    customerLinked: Boolean(customerName || customerPhone),
    originRaw: originRaw || null,
    originShort,
    originFull,
    destinationRaw: destinationRaw || null,
    destinationShort,
    destinationFull,
    distanceKm,
    distanceLabel,
    vehicleId,
    vehicleNumber: vehicleNumber || null,
    vehicleName: vehicleName || null,
    vehicleType: vehicleType || null,
    driverId,
    driverName: driverName || null,
    driverMobile: driverMobile || null,
    ownerName: ownerName || null,
    ownerMobile: ownerMobile || null,
    hasFleet,
    createdAt,
    pickupDate,
    dateLabel,
    ageLabel,
    waitingDays,
    slaHint,
    stageKey,
    stage,
    stageIndex,
    progressPct,
    blocked,
    blockedReason,
    nextAction: blocked ? blockedReason || 'Resolve the blocked order' : resolved.nextAction,
    attentionReasons,
    attentionLabels,
    needsAttention: attentionReasons.length > 0,
    fare,
    fareLabel: inr(fare),
    billed,
    paid,
    balanceDue,
    hire,
  };
}

export function normalizeOrders(rows) {
  return (Array.isArray(rows) ? rows : []).map((row) => normalizeOrder(row));
}
