/**
 * utils/fleetReadiness.js
 * ---------------------------------------------------------------------------
 * SINGLE SOURCE OF TRUTH for fleet readiness across:
 *   • /admin/vehicles  (list rows, stats KPIs, filters, detail drawer)
 *   • /admin/drivers   (list rows, stats KPIs, filters, detail drawer)
 *   • Vehicle Hire     (lookups / combobox ranking + tags)
 *
 * The module is PURE (no database calls) plus a set of composable Prisma
 * `where` builders that mirror the pure predicates exactly. That is what keeps
 * a KPI card, its click-to-filter table, and the picker ranking from ever
 * disagreeing with each other.
 *
 * Canonical buckets are mutually exclusive and exhaustive:
 *
 *   Vehicles (priority order):
 *     INACTIVE > ON_TRIP > DOC_ALERT > NEEDS_DRIVER > READY_TO_HIRE
 *
 *   Drivers (priority order):
 *     INACTIVE > ON_TRIP > DOC_ALERT > NO_VEHICLE > READY_TO_HIRE
 *
 *   total = ready_to_hire + on_trip + needs_driver/no_vehicle + doc_alert + inactive
 *
 * Document dates are stored as TEXT on transport_vehicles, so the parser
 * accepts ISO and Indian DD-MM-YYYY formats, matching the Vehicle Hire policy.
 */

'use strict';

const policy = require('../config/vehicleHirePolicy');
const {
  OPERATIONAL_TRIP_STATUSES,
  getOperationalActiveTripWhere,
  hasOperationalSubstance,
} = require('./operationalTripStatus');

const VEHICLE_READINESS = Object.freeze({
  READY_TO_HIRE: 'READY_TO_HIRE',
  NEEDS_DRIVER: 'NEEDS_DRIVER',
  ON_TRIP: 'ON_TRIP',
  DOC_ALERT: 'DOC_ALERT',
  INACTIVE: 'INACTIVE',
});

const DRIVER_READINESS = Object.freeze({
  READY_TO_HIRE: 'READY_TO_HIRE',
  NO_VEHICLE: 'NO_VEHICLE',
  ON_TRIP: 'ON_TRIP',
  DOC_ALERT: 'DOC_ALERT',
  INACTIVE: 'INACTIVE',
});

const VEHICLE_STATE_LABELS = Object.freeze({
  READY_TO_HIRE: 'Ready to Hire',
  NEEDS_DRIVER: 'Needs Driver',
  ON_TRIP: 'On Trip',
  DOC_ALERT: 'Doc Alert',
  INACTIVE: 'Inactive',
});

const DRIVER_STATE_LABELS = Object.freeze({
  READY_TO_HIRE: 'Ready to Hire',
  NO_VEHICLE: 'No Vehicle',
  ON_TRIP: 'On Trip',
  DOC_ALERT: 'DL Alert',
  INACTIVE: 'Inactive',
});

const ACTIVE_TRIP_STATUS_SET = new Set(OPERATIONAL_TRIP_STATUSES);
const INACTIVE_VEHICLE_STATUSES = new Set(['inactive']);
const INACTIVE_DRIVER_STATUSES = new Set(['inactive']);

/* ══════════════════════════════════════════════════════════════════════════
   DATE HELPERS (mirror VehicleHireWorkflowService / policy)
   ══════════════════════════════════════════════════════════════════════════ */

function parseDate(value) {
  if (value === null || value === undefined || value === '') return null;
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
  if (typeof value === 'number') {
    const d = new Date(value);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  const text = String(value).trim();
  if (!text) return null;
  const iso = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2}))?)?/.exec(text);
  if (iso) {
    const [, y, m, d, hh, mm, ss] = iso;
    const parsed = hh === undefined
      ? new Date(Date.UTC(Number(y), Number(m) - 1, Number(d)))
      : new Date(Number(y), Number(m) - 1, Number(d), Number(hh), Number(mm), Number(ss) || 0);
    return Number.isNaN(parsed.getTime()) ? null : parsed;
  }
  const indian = /^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/.exec(text);
  if (indian) {
    const [, d, m, y] = indian;
    const day = Number(d);
    const month = Number(m);
    const year = Number(y);
    if (month < 1 || month > 12 || day < 1 || day > 31) return null;
    const parsed = new Date(Date.UTC(year, month - 1, day));
    if (Number.isNaN(parsed.getTime())) return null;
    // reject calendar overflow (e.g. 31-02-2027)
    if (parsed.getUTCFullYear() !== year || parsed.getUTCMonth() !== month - 1 || parsed.getUTCDate() !== day) return null;
    return parsed;
  }
  return null;
}

function daysUntil(date, now = new Date()) {
  if (!date) return null;
  const startOfToday = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const startOfTarget = Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
  return Math.round((startOfTarget - startOfToday) / 86400000);
}

function toDateOnlyString(value) {
  const parsed = parseDate(value);
  if (!parsed) return null;
  return parsed.toISOString().slice(0, 10);
}

function todayString(now = new Date()) {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()))
    .toISOString()
    .slice(0, 10);
}

function warningEndString(now = new Date()) {
  const base = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const d = new Date(base + policy.DOCUMENT_WARNING_DAYS * 86400000);
  return d.toISOString().slice(0, 10);
}

/* ══════════════════════════════════════════════════════════════════════════
   NORMALISATION HELPERS
   ══════════════════════════════════════════════════════════════════════════ */

function normalizeMobile(value) {
  if (value === null || value === undefined) return '';
  const digits = String(value).replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('91')) return digits.slice(2);
  if (digits.length === 11 && digits.startsWith('0')) return digits.slice(1);
  return digits;
}

function normalizeName(value) {
  return String(value || '').trim().toLowerCase().replace(/\s+/g, ' ');
}

function normalizePlate(value) {
  return String(value || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
}

function isActiveTripStatus(status) {
  return ACTIVE_TRIP_STATUS_SET.has(String(status || '').toUpperCase());
}

/**
 * Canonical check for a trip record. Mirrors `getOperationalActiveTripWhere()`:
 * status membership alone is not enough for a PENDING placeholder — it needs
 * an operational link (booking / hire / driver+vehicle). When a caller passes
 * a projection without any of those link fields we trust the status because
 * the query that produced it already applied the operational where.
 */
function isOperationallyActiveTrip(trip) {
  if (!trip || !isActiveTripStatus(trip.status)) return false;
  if (String(trip.status || '').toUpperCase() !== 'PENDING') return true;
  const hasLinkFields = Object.prototype.hasOwnProperty.call(trip, 'booking_id')
    || Object.prototype.hasOwnProperty.call(trip, 'vehicle_id')
    || Object.prototype.hasOwnProperty.call(trip, 'driver_id')
    || Object.prototype.hasOwnProperty.call(trip, 'vehicleHire');
  if (!hasLinkFields) return true;
  return hasOperationalSubstance(trip);
}

function hasInactiveDriverStatus(status) {
  return ['on_trip', 'inactive'].includes(String(status || '').toLowerCase());
}

function ownerRefFromVehicle(vehicle) {
  const owner = vehicle?.owner || null;
  return {
    owner_id: vehicle?.owner_id ?? owner?.owner_id ?? null,
    mobile: owner?.mobile ?? vehicle?.owner_phone ?? vehicle?.owner_mobile ?? '',
    name: owner?.owner_name ?? owner?.company_name ?? vehicle?.owner_name ?? '',
  };
}

function ownerRefFromDriver(driver) {
  const owner = driver?.transportOwner || driver?.transport_owner || null;
  return {
    owner_id: driver?.transport_owner_id ?? owner?.owner_id ?? null,
    mobile: owner?.mobile ?? driver?.owner_mobile ?? '',
    name: owner?.owner_name ?? owner?.company_name ?? driver?.owner_name ?? '',
  };
}

/**
 * Owner-aware match. Priority 1 = same owner (id OR normalised mobile OR
 * normalised name); priority 2 = cross-owner. Never compares raw strings.
 */
function compareOwners(a, b) {
  const aOwner = a?.owner_id !== undefined ? a : ownerRefFromVehicle(a || {});
  const bOwner = b?.owner_id !== undefined ? b : ownerRefFromVehicle(b || {});
  const aId = aOwner?.owner_id != null ? Number(aOwner.owner_id) : null;
  const bId = bOwner?.owner_id != null ? Number(bOwner.owner_id) : null;
  if (aId != null && bId != null && aId === bId) {
    return { same_owner: true, priority: 1, reason: 'Same owner' };
  }
  const aMobile = normalizeMobile(aOwner?.mobile ?? aOwner?.mobile_number);
  const bMobile = normalizeMobile(bOwner?.mobile ?? bOwner?.mobile_number);
  if (aMobile && bMobile && aMobile === bMobile) {
    return { same_owner: true, priority: 1, reason: 'Same owner mobile' };
  }
  const aName = normalizeName(aOwner?.name ?? aOwner?.owner_name);
  const bName = normalizeName(bOwner?.name ?? bOwner?.owner_name);
  if (aName && bName && aName === bName) {
    return { same_owner: true, priority: 1, reason: 'Same owner name' };
  }
  return { same_owner: false, priority: 2, reason: 'Cross-owner' };
}

/* ══════════════════════════════════════════════════════════════════════════
   VEHICLE DOCUMENTS
   ══════════════════════════════════════════════════════════════════════════ */

/**
 * Evaluate the tracked documents (policy) and the 5-dot fleet matrix.
 * @param {Object} vehicle
 * @param {Date} [now]
 */
function evaluateVehicleDocuments(vehicle, now = new Date()) {
  const docs = policy.VEHICLE_DOCUMENTS.map((doc) => {
    const rawExpiry = vehicle ? vehicle[doc.expiryField] : null;
    const rawNumber = vehicle ? vehicle[doc.numberField] : null;
    const parsed = parseDate(rawExpiry);
    const days = parsed === null ? null : daysUntil(parsed, now);

    let status = 'NOT_RECORDED';
    if (parsed !== null) {
      if (days < 0) status = 'EXPIRED';
      else if (days <= policy.DOCUMENT_WARNING_DAYS) status = 'EXPIRING_SOON';
      else status = 'VALID';
    }

    const critical =
      doc.critical === 'conditional'
        ? Boolean(rawNumber) || Boolean(parsed)
        : Boolean(doc.critical);

    const blocking = critical && status === 'EXPIRED';

    return {
      key: doc.key,
      label: doc.label,
      document_number: rawNumber || null,
      expiry_raw: rawExpiry || null,
      expiry_date: parsed ? parsed.toISOString() : null,
      days_remaining: days,
      status,
      critical,
      blocking,
    };
  });

  const expiredCritical = docs.filter((d) => d.blocking);
  const expiringSoon = docs.filter((d) => d.status === 'EXPIRING_SOON');
  const missingCritical = docs.filter((d) => d.critical && d.status === 'NOT_RECORDED');

  const byKey = Object.fromEntries(docs.map((d) => [d.key, d]));

  const matrixStatus = (doc) => {
    if (!doc) return 'missing';
    if (doc.status === 'EXPIRED') return 'expired';
    if (doc.status === 'EXPIRING_SOON') return 'expiring';
    if (doc.status === 'VALID') return 'valid';
    return 'missing';
  };

  const registrationDate = toDateOnlyString(vehicle?.registration_date);
  const permitDoc = byKey.PERMIT;
  const nationalDoc = byKey.NATIONAL_PERMIT;
  let permitStatus = matrixStatus(permitDoc);
  const rank = { missing: 0, valid: 1, expiring: 2, expired: 3 };
  if (nationalDoc && nationalDoc.critical && rank[matrixStatus(nationalDoc)] > rank[permitStatus]) {
    permitStatus = matrixStatus(nationalDoc);
  }

  const document_matrix = [
    {
      key: 'RC',
      label: 'RC',
      full_label: 'Registration Certificate',
      status: registrationDate ? 'valid' : 'missing',
      expiry_date: registrationDate,
      detail: registrationDate ? `Registered ${registrationDate}` : 'Registration date not recorded',
    },
    {
      key: 'INS',
      label: 'INS',
      full_label: 'Insurance',
      status: matrixStatus(byKey.INSURANCE),
      expiry_date: toDateOnlyString(vehicle?.insurance_expiry),
      days_remaining: byKey.INSURANCE?.days_remaining ?? null,
      detail: byKey.INSURANCE?.expiry_date
        ? `Insurance expires ${toDateOnlyString(vehicle?.insurance_expiry)}`
        : 'Insurance expiry not recorded',
    },
    {
      key: 'FIT',
      label: 'FIT',
      full_label: 'Fitness',
      status: matrixStatus(byKey.FITNESS),
      expiry_date: toDateOnlyString(vehicle?.fitness_expiry),
      days_remaining: byKey.FITNESS?.days_remaining ?? null,
      detail: byKey.FITNESS?.expiry_date
        ? `Fitness expires ${toDateOnlyString(vehicle?.fitness_expiry)}`
        : 'Fitness expiry not recorded',
    },
    {
      key: 'PMT',
      label: 'PMT',
      full_label: 'Permit',
      status: permitStatus,
      expiry_date: toDateOnlyString(vehicle?.permit_expiry),
      days_remaining: byKey.PERMIT?.days_remaining ?? null,
      detail: byKey.PERMIT?.expiry_date
        ? `Permit expires ${toDateOnlyString(vehicle?.permit_expiry)}`
        : 'Permit expiry not recorded',
    },
    {
      key: 'PUC',
      label: 'PUC',
      full_label: 'Pollution / PUCC',
      status: matrixStatus(byKey.PUCC),
      expiry_date: toDateOnlyString(vehicle?.pollution_expiry),
      days_remaining: byKey.PUCC?.days_remaining ?? null,
      detail: byKey.PUCC?.expiry_date
        ? `PUCC expires ${toDateOnlyString(vehicle?.pollution_expiry)}`
        : 'PUCC expiry not recorded',
    },
  ];

  const worstRank = { NOT_RECORDED: 0, VALID: 1, EXPIRING_SOON: 2, EXPIRED: 3 };
  const worstDoc = docs.reduce(
    (acc, doc) => (worstRank[doc.status] > worstRank[acc.status] ? doc : acc),
    { status: 'NOT_RECORDED' }
  );

  // Aggregate legacy-style status: expired > expiring > missing > valid.
  let aggregate = 'valid';
  if (expiredCritical.length > 0) aggregate = 'expired';
  else if (expiringSoon.some((d) => d.critical)) aggregate = 'expiring';
  else if (missingCritical.length > 0) aggregate = 'missing';

  return {
    documents: docs,
    document_matrix,
    expired_critical: expiredCritical,
    expiring_soon: expiringSoon,
    missing_critical: missingCritical,
    worst: worstDoc.status === 'NOT_RECORDED' ? null : worstDoc.status,
    aggregate_status: aggregate,
    has_blocking_issue: expiredCritical.length > 0,
    warning_days: policy.DOCUMENT_WARNING_DAYS,
  };
}

/** Five-dot matrix helper only (cheap for lookups / partial rows). */
function buildDocumentMatrix(vehicle, now = new Date()) {
  return evaluateVehicleDocuments(vehicle, now).document_matrix;
}

/* ══════════════════════════════════════════════════════════════════════════
   PURE READINESS EVALUATORS
   ══════════════════════════════════════════════════════════════════════════ */

function isVehicleInactive(vehicle) {
  if (!vehicle) return true;
  const status = String(vehicle.current_status || '').toLowerCase();
  if (INACTIVE_VEHICLE_STATUSES.has(status)) return true;
  if ((status === '' || vehicle.current_status == null) && vehicle.is_available === false) return true;
  return false;
}

function resolveVehicleActiveTrip(vehicle, opts = {}) {
  if (opts.active_trip !== undefined) return opts.active_trip;
  if (vehicle?.active_trip) return vehicle.active_trip;
  const fromTrips = Array.isArray(vehicle?.trips)
    ? vehicle.trips.find((t) => isOperationallyActiveTrip(t))
    : null;
  if (fromTrips) return fromTrips;
  return null;
}

function resolveVehicleDriver(vehicle) {
  const driver = vehicle?.driver || vehicle?.assigned_driver || null;
  if (!driver) return null;
  if (hasInactiveDriverStatus(driver.status)) return null;
  return driver;
}

function evaluateDl(driver, now = new Date()) {
  const number = driver?.license_number ? String(driver.license_number).trim() : '';
  const rawExpiry = driver?.license_expiry || null;
  const parsed = parseDate(rawExpiry);
  const days = parsed === null ? null : daysUntil(parsed, now);
  let status = 'NOT_RECORDED';
  if (parsed !== null && days < 0) {
    // An expired licence date is ALWAYS a hard alert, even when the licence
    // number has not been captured yet — the expiry is known and is in the past.
    status = 'EXPIRED';
  } else if (number && parsed !== null) {
    if (days <= policy.DOCUMENT_WARNING_DAYS) status = 'EXPIRING_SOON';
    else status = 'VALID';
  } else {
    status = 'NOT_RECORDED';
  }
  return {
    license_number: number || null,
    license_class: driver?.license_class || null,
    expiry_raw: rawExpiry,
    expiry_date: parsed ? parsed.toISOString() : null,
    expiry_day: parsed ? toDateOnlyString(rawExpiry) : null,
    days_remaining: days,
    status,
    valid: (status === 'VALID' || status === 'EXPIRING_SOON'),
    // Missing DL is a WARNING by default (not a hard alert) so the fleet can
    // still reach READY_TO_HIRE while master data is being captured. Only an
    // expired licence is always a hard alert; callers that need the strict
    // missing-DL gate consult `missing` + policy.STRICT_MISSING_DOCS_GATE.
    alert: status === 'EXPIRED',
    expired: status === 'EXPIRED',
    missing: status === 'NOT_RECORDED',
  };
}

/* ══════════════════════════════════════════════════════════════════════════
   CANONICAL HIRE GATE (shared by readiness, services and APIs)
   ══════════════════════════════════════════════════════════════════════════ */

function strictMissingDocsEnabled() {
  return Boolean(policy.STRICT_MISSING_DOCS_GATE);
}

function strictVehicleSizeEnabled() {
  return Boolean(policy.STRICT_VEHICLE_SIZE_GATE);
}

function gateItem(code, label, message, extra = {}) {
  return { code, label, message, ...extra };
}

function tripReference(trip) {
  if (!trip) return null;
  if (trip.trip_number) return trip.trip_number;
  if (trip.booking?.booking_number) return trip.booking.booking_number;
  if (trip.trip_ref) return trip.trip_ref;
  if (trip.trip_id != null) return `#${trip.trip_id}`;
  return null;
}

function activeTripExcluding(entity, excludeTripId) {
  const candidates = [];
  if (entity?.active_trip) candidates.push(entity.active_trip);
  if (Array.isArray(entity?.trips)) candidates.push(...entity.trips);
  for (const trip of candidates) {
    if (!trip || !isOperationallyActiveTrip(trip)) continue;
    if (excludeTripId != null && Number(trip.trip_id) === Number(excludeTripId)) continue;
    return trip;
  }
  return null;
}

function driverActiveTripExcluding(driver, excludeTripId) {
  const candidates = [];
  if (driver?.active_trip) candidates.push(driver.active_trip);
  if (Array.isArray(driver?.trips)) candidates.push(...driver.trips);
  for (const trip of candidates) {
    if (!trip || !isOperationallyActiveTrip(trip)) continue;
    if (excludeTripId != null && Number(trip.trip_id) === Number(excludeTripId)) continue;
    return trip;
  }
  if (String(driver?.status || '').toLowerCase() === 'on_trip') {
    return {
      trip_id: null,
      trip_number: driver?.trip_number || null,
      status: 'ON_TRIP',
      _status_only: true,
    };
  }
  return null;
}

function isSameTripRef(a, b) {
  if (!a || !b) return false;
  if (a.trip_id != null && b.trip_id != null) return Number(a.trip_id) === Number(b.trip_id);
  return false;
}

/**
 * Vehicle-side canonical hire blockers/warnings. Pure.
 * @param {Object} vehicle
 * @param {{now?:Date, active_trip?:Object|null, excludeTripId?:number|null}} [opts]
 */
function collectVehicleHireGate(vehicle, opts = {}) {
  const now = opts.now || new Date();
  const blockers = [];
  const warnings = [];
  if (!vehicle) {
    blockers.push(gateItem('VEHICLE_REQUIRED', 'Vehicle required', 'Select a vehicle before hiring', { scope: 'vehicle' }));
    return { blockers, warnings, docs: null, activeTrip: null };
  }

  const plate = vehicle.vehicle_number || `#${vehicle.vehicle_id ?? ''}`;
  if (isVehicleInactive(vehicle)) {
    blockers.push(gateItem(
      'VEHICLE_INACTIVE',
      'Vehicle inactive',
      `Vehicle ${plate} is inactive and cannot be hired`,
      { scope: 'vehicle', vehicle_id: vehicle.vehicle_id ?? null }
    ));
  }

  const activeTrip = opts.active_trip !== undefined
    ? (opts.active_trip && (opts.excludeTripId == null || Number(opts.active_trip.trip_id) !== Number(opts.excludeTripId))
        ? opts.active_trip
        : null)
    : activeTripExcluding(vehicle, opts.excludeTripId);
  if (activeTrip) {
    const ref = tripReference(activeTrip);
    blockers.push(gateItem(
      'VEHICLE_ON_TRIP',
      'Vehicle on active trip',
      `Vehicle ${plate} is already on active trip ${ref || 'active trip'}`,
      {
        scope: 'vehicle',
        vehicle_id: vehicle.vehicle_id ?? null,
        trip_id: activeTrip.trip_id ?? null,
        trip_ref: ref,
        trip_number: activeTrip.trip_number ?? null,
      }
    ));
  }

  const docs = evaluateVehicleDocuments(vehicle, now);
  for (const doc of docs.expired_critical) {
    const short = doc.label.replace(' Expiry', '');
    const expiryDate = toDateOnlyString(doc.expiry_raw);
    blockers.push(gateItem(
      `DOC_EXPIRED_${doc.key}`,
      `${short} expired`,
      `Vehicle ${plate}: ${doc.label.toLowerCase()} expired${expiryDate ? ` on ${expiryDate}` : ''}`,
      {
        scope: 'documents',
        document: doc.key,
        field: doc.key === 'INSURANCE' ? 'insurance_expiry'
          : doc.key === 'FITNESS' ? 'fitness_expiry'
            : doc.key === 'PERMIT' ? 'permit_expiry'
              : doc.key === 'NATIONAL_PERMIT' ? 'national_permit_expiry'
                : doc.key === 'PUCC' ? 'pollution_expiry'
                  : 'tax_expiry',
        expiry_date: doc.expiry_date,
        days_remaining: doc.days_remaining,
      }
    ));
  }

  for (const doc of docs.missing_critical) {
    const short = doc.label.replace(' Expiry', '');
    const item = gateItem(
      `DOC_MISSING_${doc.key}`,
      `${short} not recorded`,
      `Vehicle ${plate}: ${doc.label.toLowerCase()} not recorded`,
      {
        scope: 'documents',
        document: doc.key,
        field: doc.key === 'INSURANCE' ? 'insurance_expiry'
          : doc.key === 'FITNESS' ? 'fitness_expiry'
            : doc.key === 'PERMIT' ? 'permit_expiry'
              : 'national_permit_expiry',
      }
    );
    warnings.push(item);
    if (strictMissingDocsEnabled()) blockers.push({ ...item });
  }

  for (const doc of docs.expiring_soon) {
    const short = doc.label.replace(' Expiry', '');
    warnings.push(gateItem(
      `DOC_EXPIRING_${doc.key}`,
      `${short} expiring soon`,
      `Vehicle ${plate}: ${doc.label.toLowerCase()} expires in ${doc.days_remaining} day${doc.days_remaining === 1 ? '' : 's'}`,
      { scope: 'documents', document: doc.key, expiry_date: doc.expiry_date, days_remaining: doc.days_remaining }
    ));
  }

  const missingCapacity = vehicle.capacity_kg === null
    || vehicle.capacity_kg === undefined
    || !(Number(vehicle.capacity_kg) > 0);
  if (missingCapacity) {
    const sizeWarning = gateItem(
      'VEHICLE_SIZE_MISSING',
      'Vehicle size not recorded',
      `Vehicle ${plate}: size (capacity_kg) not recorded`,
      { scope: 'vehicle', field: 'capacity_kg' }
    );
    warnings.push(sizeWarning);
    if (strictVehicleSizeEnabled()) blockers.push({ ...sizeWarning });
  }

  return { blockers, warnings, docs, activeTrip };
}

/**
 * Driver-side canonical hire blockers/warnings. Pure.
 * @param {Object} driver
 * @param {{now?:Date, active_trip?:Object|null, excludeTripId?:number|null}} [opts]
 */
function collectDriverHireGate(driver, opts = {}) {
  const now = opts.now || new Date();
  const blockers = [];
  const warnings = [];
  if (!driver) {
    blockers.push(gateItem('DRIVER_REQUIRED', 'Driver required', 'Select a driver before hiring', { scope: 'driver' }));
    return { blockers, warnings, dl: null, activeTrip: null };
  }

  const name = driver.driver_name || `#${driver.driver_id ?? ''}`;
  if (isDriverInactive(driver)) {
    blockers.push(gateItem(
      'DRIVER_INACTIVE',
      'Driver inactive',
      `Driver ${name} is inactive and cannot be hired`,
      { scope: 'driver', driver_id: driver.driver_id ?? null }
    ));
  }

  const activeTrip = opts.active_trip !== undefined
    ? (opts.active_trip && (opts.excludeTripId == null || Number(opts.active_trip.trip_id) !== Number(opts.excludeTripId))
        ? opts.active_trip
        : null)
    : driverActiveTripExcluding(driver, opts.excludeTripId);
  if (activeTrip) {
    const ref = tripReference(activeTrip);
    blockers.push(gateItem(
      'DRIVER_ON_TRIP',
      'Driver on active trip',
      `Driver ${name} is already on active trip ${ref || 'active trip'}`,
      {
        scope: 'driver',
        driver_id: driver.driver_id ?? null,
        trip_id: activeTrip.trip_id ?? null,
        trip_ref: ref,
        trip_number: activeTrip.trip_number ?? null,
      }
    ));
  }

  const dl = evaluateDl(driver, now);
  if (dl.status === 'EXPIRED') {
    const expiryDate = dl.expiry_day || toDateOnlyString(dl.expiry_raw);
    blockers.push(gateItem(
      'DRIVER_DL_EXPIRED',
      'Driving licence expired',
      `Driver ${name}: driving licence expired${expiryDate ? ` on ${expiryDate}` : ''}`,
      { scope: 'driver', field: 'license_expiry', expiry_date: dl.expiry_date, days_remaining: dl.days_remaining }
    ));
  } else if (dl.status === 'NOT_RECORDED') {
    const missingWhat = !String(driver.license_number || '').trim()
      ? 'licence number'
      : 'licence expiry';
    const item = gateItem(
      'DRIVER_DL_MISSING',
      'DL not recorded',
      `Driver ${name}: driving ${missingWhat} not recorded`,
      { scope: 'driver', field: !String(driver.license_number || '').trim() ? 'license_number' : 'license_expiry' }
    );
    warnings.push(item);
    if (strictMissingDocsEnabled()) blockers.push({ ...item });
  } else if (dl.status === 'EXPIRING_SOON') {
    warnings.push(gateItem(
      'DRIVER_DL_EXPIRING',
      'DL expiring soon',
      `Driver ${name}: driving licence expires in ${dl.days_remaining} day${dl.days_remaining === 1 ? '' : 's'}`,
      { scope: 'driver', field: 'license_expiry', expiry_date: dl.expiry_date, days_remaining: dl.days_remaining }
    ));
  }

  return { blockers, warnings, dl, activeTrip };
}

/**
 * The SINGLE canonical hire/assignment gate. Both UI capabilities and every
 * server write path call this; it never touches the database.
 *
 * @param {Object} params
 * @param {Object|null} [params.vehicle]
 * @param {Object|null} [params.driver]
 * @param {Date} [params.now]
 * @param {number|null} [params.excludeTripId] - the trip being hired/assigned
 * @param {boolean} [params.requireDriver=true]
 * @param {boolean} [params.requireVehicle=true]
 * @param {boolean} [params.driverOnly=false]
 * @param {Object|null} [params.vehicle_active_trip]
 * @param {Object|null} [params.driver_active_trip]
 * @returns {{canHire:boolean, blockers:Array, warnings:Array, code:string|null, message:string}}
 */
function evaluateCanonicalHireGate({
  vehicle = null,
  driver = null,
  now = new Date(),
  excludeTripId = null,
  requireDriver = true,
  requireVehicle = true,
  driverOnly = false,
  vehicle_active_trip,
  driver_active_trip,
} = {}) {
  const blockers = [];
  const warnings = [];

  if (!driverOnly && requireVehicle) {
    if (!vehicle) {
      blockers.push(gateItem('VEHICLE_REQUIRED', 'Vehicle required', 'Select a vehicle before hiring', { scope: 'vehicle' }));
    } else {
      const vGate = collectVehicleHireGate(vehicle, {
        now,
        excludeTripId,
        active_trip: vehicle_active_trip,
      });
      blockers.push(...vGate.blockers);
      warnings.push(...vGate.warnings);
    }
  }

  if (driverOnly || requireDriver) {
    if (!driver) {
      blockers.push(gateItem(
        'DRIVER_REQUIRED',
        'Driver required',
        'Vehicle and driver must be paired before hiring — select a driver',
        { scope: 'driver' }
      ));
    } else {
      const dGate = collectDriverHireGate(driver, {
        now,
        excludeTripId,
        active_trip: driver_active_trip,
      });
      blockers.push(...dGate.blockers);
      warnings.push(...dGate.warnings);
    }
  }

  // De-duplicate while preserving order (same code + message from two sources).
  const dedupe = (items) => {
    const seen = new Set();
    return items.filter((item) => {
      const key = `${item.code}|${item.message}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  };
  const finalBlockers = dedupe(blockers);
  const finalWarnings = dedupe(warnings).filter((w) => !finalBlockers.some((b) => b.code === w.code && b.message === w.message));

  return {
    canHire: finalBlockers.length === 0,
    blockers: finalBlockers,
    warnings: finalWarnings,
    code: finalBlockers[0]?.code || null,
    message: finalBlockers.map((b) => b.message).join(' '),
  };
}

/**
 * Canonical vehicle readiness.
 * @param {Object} vehicle
 * @param {{now?:Date, active_trip?:Object|null}} [opts]
 */
function resolveTripDriverObject(activeTrip) {
  if (!activeTrip) return null;
  if (activeTrip.driver && (activeTrip.driver.driver_id != null || activeTrip.driver.driver_name)) {
    return activeTrip.driver;
  }
  if (activeTrip.driver_id != null || activeTrip.driver_name) {
    return {
      driver_id: activeTrip.driver_id ?? null,
      driver_name: activeTrip.driver_name ?? null,
      driver_code: activeTrip.driver_code ?? null,
      mobile: activeTrip.driver_mobile ?? activeTrip.mobile ?? null,
      source: 'trip',
    };
  }
  return null;
}

function computeVehicleReadiness(vehicle, opts = {}) {
  const now = opts.now || new Date();
  const docs = evaluateVehicleDocuments(vehicle, now);
  const inactive = isVehicleInactive(vehicle);
  const activeTrip = resolveVehicleActiveTrip(vehicle, opts);
  const onTrip = !inactive && Boolean(activeTrip);
  const pairedDriver = resolveVehicleDriver(vehicle);
  const rawOwnDriver = vehicle?.driver || vehicle?.assigned_driver || null;
  const tripDriver = resolveTripDriverObject(activeTrip);
  const hasPairedDriver = Boolean(
    rawOwnDriver && (rawOwnDriver.driver_id != null || rawOwnDriver.driver_name)
  ) || vehicle?.driver_id != null;
  const driverMissingOnTrip = onTrip && !hasPairedDriver;

  // A paired driver who is committed to a DIFFERENT active trip makes this
  // vehicle unavailable even if the stale link says "available".
  let conflictingDriverTrip = null;
  if (rawOwnDriver) {
    const candidates = [];
    if (rawOwnDriver.active_trip) candidates.push(rawOwnDriver.active_trip);
    if (Array.isArray(rawOwnDriver.trips)) candidates.push(...rawOwnDriver.trips);
    conflictingDriverTrip = candidates.find((t) => (
      t
      && isOperationallyActiveTrip(t)
      && !(activeTrip && isSameTripRef(t, activeTrip))
    )) || null;
  }

  const pairedDl = pairedDriver ? evaluateDl(pairedDriver, now) : null;
  const driverDlExpired = Boolean(pairedDriver && pairedDl?.status === 'EXPIRED');
  const driverOnOtherTrip = Boolean(pairedDriver && conflictingDriverTrip);
  const hasDriver = Boolean(pairedDriver) && !driverOnOtherTrip;

  const missingCapacity =
    vehicle?.capacity_kg === null
    || vehicle?.capacity_kg === undefined
    || !(Number(vehicle.capacity_kg) > 0);

  const strictMissingDocs = strictMissingDocsEnabled();
  const strictSize = strictVehicleSizeEnabled();
  const missingDocsBlock = strictMissingDocs && docs.missing_critical.length > 0;
  const missingSizeBlock = strictSize && missingCapacity;
  const dlMissingBlock = Boolean(pairedDriver && pairedDl?.status === 'NOT_RECORDED' && strictMissingDocs);

  const canonicalGate = evaluateCanonicalHireGate({
    vehicle,
    driver: rawOwnDriver,
    now,
    requireDriver: true,
    vehicle_active_trip: activeTrip || null,
    driver_active_trip: conflictingDriverTrip,
  });

  const docAlert = !inactive && !onTrip && (
    docs.expired_critical.length > 0
    || driverDlExpired
    || missingDocsBlock
    || missingSizeBlock
    || dlMissingBlock
  );

  let state;
  if (inactive) state = VEHICLE_READINESS.INACTIVE;
  else if (onTrip) state = VEHICLE_READINESS.ON_TRIP;
  else if (docAlert) state = VEHICLE_READINESS.DOC_ALERT;
  else if (!hasDriver) state = VEHICLE_READINESS.NEEDS_DRIVER;
  else state = VEHICLE_READINESS.READY_TO_HIRE;

  const ownerMobile = normalizeMobile(vehicle?.owner?.mobile ?? vehicle?.owner_phone ?? vehicle?.owner_mobile);
  const driver = rawOwnDriver;
  const driverMobile = normalizeMobile(driver?.mobile ?? driver?.phone ?? tripDriver?.mobile);

  const missing_fields = [];
  if (missingCapacity) {
    missing_fields.push({ key: 'capacity_kg', label: 'Add size', field: 'capacity_kg', scope: 'vehicle' });
  }
  if (!ownerMobile) {
    missing_fields.push({ key: 'owner_mobile', label: 'Add mobile', field: 'owner_mobile', scope: 'owner' });
  }
  if (!hasDriver) {
    missing_fields.push({ key: 'driver_id', label: 'Assign driver', field: 'driver_id', scope: 'vehicle' });
  } else if (!driverMobile) {
    missing_fields.push({ key: 'driver_mobile', label: 'Add driver mobile', field: 'driver_mobile', scope: 'driver' });
  }
  docs.missing_critical.forEach((doc) => {
    missing_fields.push({
      key: doc.key,
      label: `Add ${doc.label.replace(' Expiry', '')}`,
      field: doc.key === 'TAX' ? 'tax_expiry'
        : doc.key === 'INSURANCE' ? 'insurance_expiry'
          : doc.key === 'PUCC' ? 'pollution_expiry'
            : doc.key === 'FITNESS' ? 'fitness_expiry'
              : doc.key === 'PERMIT' ? 'permit_expiry'
                : 'national_permit_expiry',
      scope: 'documents',
    });
  });

  const readiness_reasons = [];
  if (inactive) readiness_reasons.push({ code: 'INACTIVE', label: 'Vehicle is inactive', tone: 'slate' });
  if (onTrip) {
    readiness_reasons.push({
      code: 'ON_TRIP',
      label: activeTrip?.trip_number
        ? `On trip ${activeTrip.trip_number}`
        : 'On an active trip',
      tone: 'blue',
      trip_id: activeTrip?.trip_id ?? null,
    });
    if (driverMissingOnTrip) {
      readiness_reasons.push({
        code: 'DRIVER_MISSING_ON_TRIP',
        label: 'Needs driver (fix trip)',
        tone: 'amber',
        trip_id: activeTrip?.trip_id ?? null,
        trip_ref: tripReference(activeTrip),
      });
    }
  }
  docs.expired_critical.forEach((doc) => {
    readiness_reasons.push({
      code: `DOC_EXPIRED_${doc.key}`,
      label: `${doc.label.replace(' Expiry', '')} expired`,
      tone: 'red',
      expiry_date: doc.expiry_date,
    });
  });
  if (driverDlExpired) {
    readiness_reasons.push({ code: 'DRIVER_DL_EXPIRED', label: 'Driver DL expired', tone: 'red' });
  }
  if (driverOnOtherTrip) {
    readiness_reasons.push({
      code: 'DRIVER_ON_TRIP',
      label: `Driver on trip ${tripReference(conflictingDriverTrip) || 'active trip'}`,
      tone: 'red',
      trip_id: conflictingDriverTrip?.trip_id ?? null,
    });
  }
  if (!inactive && !onTrip && !hasDriver && !driverOnOtherTrip) {
    readiness_reasons.push({ code: 'NO_DRIVER', label: 'No driver paired', tone: 'amber' });
  }
  if (missingCapacity) {
    readiness_reasons.push({
      code: 'VEHICLE_SIZE_MISSING',
      label: 'Vehicle size not recorded',
      tone: strictSize ? 'red' : 'amber',
    });
  }
  docs.expiring_soon.forEach((doc) => {
    readiness_reasons.push({
      code: `DOC_EXPIRING_${doc.key}`,
      label: `${doc.label.replace(' Expiry', '')} expiring in ${doc.days_remaining} day${doc.days_remaining === 1 ? '' : 's'}`,
      tone: 'amber',
      expiry_date: doc.expiry_date,
    });
  });
  docs.missing_critical.forEach((doc) => {
    readiness_reasons.push({
      code: `DOC_MISSING_${doc.key}`,
      label: `${doc.label.replace(' Expiry', '')} not recorded`,
      tone: strictMissingDocs ? 'red' : 'amber',
    });
  });
  if (pairedDl && pairedDl.status === 'NOT_RECORDED') {
    readiness_reasons.push({
      code: 'DRIVER_DL_MISSING',
      label: 'Driver DL not recorded',
      tone: strictMissingDocs ? 'red' : 'amber',
    });
  }

  // Safety net: every non-ready bucket always explains itself with at least
  // one canonical blocker, even if a caller supplied a partial vehicle row.
  const hireBlockers = [...canonicalGate.blockers];
  const ensureBlocker = (code, label, message, extra = {}) => {
    if (!hireBlockers.some((b) => b.code === code)) {
      hireBlockers.push(gateItem(code, label, message, extra));
    }
  };
  if (driverOnOtherTrip) {
    ensureBlocker(
      'DRIVER_ON_TRIP',
      'Driver on active trip',
      `Paired driver is already on active trip ${tripReference(conflictingDriverTrip) || 'active trip'}`,
      { scope: 'driver', trip_id: conflictingDriverTrip?.trip_id ?? null, trip_ref: tripReference(conflictingDriverTrip) }
    );
  }
  if (driverMissingOnTrip) {
    ensureBlocker(
      'DRIVER_REQUIRED',
      'Needs driver (fix trip)',
      `Active trip ${tripReference(activeTrip) || 'current trip'} has no paired driver on the vehicle`,
      { scope: 'trip', trip_id: activeTrip?.trip_id ?? null, trip_ref: tripReference(activeTrip) }
    );
  }
  if (state === VEHICLE_READINESS.INACTIVE) {
    ensureBlocker('VEHICLE_INACTIVE', 'Vehicle inactive', `Vehicle ${vehicle?.vehicle_number || ''} is inactive and cannot be hired`, { scope: 'vehicle' });
  } else if (state === VEHICLE_READINESS.ON_TRIP) {
    ensureBlocker(
      'VEHICLE_ON_TRIP',
      'Vehicle on active trip',
      `Vehicle ${vehicle?.vehicle_number || ''} is already on active trip ${tripReference(activeTrip) || 'active trip'}`,
      { scope: 'vehicle', trip_id: activeTrip?.trip_id ?? null, trip_ref: tripReference(activeTrip) }
    );
  } else if (state === VEHICLE_READINESS.NEEDS_DRIVER) {
    ensureBlocker('DRIVER_REQUIRED', 'Driver required', 'Vehicle has no active paired driver', { scope: 'driver' });
  } else if (state === VEHICLE_READINESS.DOC_ALERT) {
    if (driverDlExpired) {
      ensureBlocker('DRIVER_DL_EXPIRED', 'Driving licence expired', 'Paired driver driving licence expired', { scope: 'driver' });
    }
    if (dlMissingBlock) {
      ensureBlocker('DRIVER_DL_MISSING', 'DL not recorded', 'Paired driver driving licence not recorded', { scope: 'driver' });
    }
    if (!hireBlockers.length) {
      ensureBlocker('DOC_ALERT', 'Compliance alert', 'Vehicle has a compliance/document alert', { scope: 'vehicle' });
    }
  }

  const hireWarnings = [...canonicalGate.warnings];
  if (driverMissingOnTrip && !hireWarnings.some((w) => w.code === 'DRIVER_MISSING_ON_TRIP')) {
    hireWarnings.push({
      code: 'DRIVER_MISSING_ON_TRIP',
      label: 'Needs driver (fix trip)',
      message: `Vehicle is on trip ${tripReference(activeTrip) || 'active trip'} without a paired driver`,
      tone: 'amber',
      trip_id: activeTrip?.trip_id ?? null,
      trip_ref: tripReference(activeTrip),
      scope: 'trip',
    });
  }
  const reconciledDriver = rawOwnDriver || tripDriver || null;
  const driverSource = rawOwnDriver ? 'vehicle' : tripDriver ? 'trip' : null;

  const blocking_reasons = readiness_reasons.filter((r) => (
    ['INACTIVE', 'ON_TRIP', 'NO_DRIVER', 'DRIVER_ON_TRIP', 'DRIVER_DL_EXPIRED'].includes(r.code)
    || r.code.startsWith('DOC_EXPIRED_')
    || (strictMissingDocs && r.code.startsWith('DOC_MISSING_'))
    || (strictMissingDocs && r.code === 'DRIVER_DL_MISSING')
    || (strictSize && r.code === 'VEHICLE_SIZE_MISSING')
  ));

  return {
    state,
    state_key: state.toLowerCase(),
    state_label: VEHICLE_STATE_LABELS[state],
    is_active: !inactive,
    on_trip: onTrip,
    has_driver: hasDriver,
    has_capacity: !missingCapacity,
    missing_capacity: missingCapacity,
    active_trip: activeTrip || null,
    driverMissingOnTrip,
    driver_missing_on_trip: driverMissingOnTrip,
    reconciled_driver: reconciledDriver,
    driver_source: driverSource,
    readiness_reasons,
    blocking_reasons,
    warnings: readiness_reasons.filter((r) => r.tone === 'amber'),
    hireBlockers,
    hireWarnings,
    canHire: state === VEHICLE_READINESS.READY_TO_HIRE && hireBlockers.length === 0,
    gate: {
      canHire: state === VEHICLE_READINESS.READY_TO_HIRE && hireBlockers.length === 0,
      blockers: hireBlockers,
      warnings: hireWarnings,
      code: hireBlockers[0]?.code || null,
      message: hireBlockers.map((b) => b.message).join(' '),
    },
    document_matrix: docs.document_matrix,
    documents: docs.documents,
    documents_status: docs.aggregate_status,
    doc_alert: docAlert,
    expired_critical: docs.expired_critical,
    expiring_soon: docs.expiring_soon,
    missing_critical: docs.missing_critical,
    doc_warning: docs.expiring_soon.length > 0,
    missing_fields,
    missing: {
      size: missingCapacity,
      owner_mobile: !ownerMobile,
      driver_mobile: hasDriver && !driverMobile,
      driver: !hasDriver,
      documents: docs.missing_critical.map((d) => d.key),
    },
    owner: ownerRefFromVehicle(vehicle),
    license_plate: vehicle?.vehicle_number || null,
  };
}

function isDriverInactive(driver) {
  if (!driver) return true;
  const status = String(driver.status || '').toLowerCase();
  if (INACTIVE_DRIVER_STATUSES.has(status)) return true;
  if ((status === '' || driver.status == null) && driver.is_available === false) return true;
  return false;
}

function resolveDriverActiveTrip(driver, opts = {}) {
  if (opts.active_trip) return opts.active_trip;
  if (driver?.active_trip) return driver.active_trip;
  if (Array.isArray(driver?.trips)) {
    const trip = driver.trips.find((t) => isOperationallyActiveTrip(t));
    if (trip) return trip;
  }
  if (String(driver?.status || '').toLowerCase() === 'on_trip') {
    return { trip_id: null, trip_number: null, status: 'ON_TRIP' };
  }
  return null;
}

function resolveDriverVehicle(driver, opts = {}) {
  if (opts.assigned_vehicle !== undefined) return opts.assigned_vehicle;
  if (driver?.currentVehicle && driver.currentVehicle.vehicle_id != null) return driver.currentVehicle;
  if (driver?.current_vehicle_id != null) return { vehicle_id: driver.current_vehicle_id };
  if (driver?.vehicle_id != null) return { vehicle_id: driver.vehicle_id };
  return null;
}

/**
 * Canonical driver readiness.
 * @param {Object} driver
 * @param {{now?:Date, active_trip?:Object|null, assigned_vehicle?:Object|null}} [opts]
 */
function computeDriverReadiness(driver, opts = {}) {
  const now = opts.now || new Date();
  const inactive = isDriverInactive(driver);
  const activeTrip = resolveDriverActiveTrip(driver, opts);
  const onTrip = !inactive && Boolean(activeTrip);
  const dl = evaluateDl(driver, now);
  const strictMissingDocs = strictMissingDocsEnabled();
  const dlBlocks = dl.status === 'EXPIRED' || (strictMissingDocs && dl.status === 'NOT_RECORDED');
  const vehicle = resolveDriverVehicle(driver, opts);
  const hasVehicle = Boolean(vehicle && (vehicle.vehicle_id != null || vehicle.vehicle_number));

  const dGate = collectDriverHireGate(driver, {
    now,
    active_trip: opts.active_trip !== undefined ? opts.active_trip : undefined,
  });
  const vGate = hasVehicle
    ? collectVehicleHireGate(vehicle, { now, excludeTripId: activeTrip?.trip_id ?? null })
    : { blockers: [], warnings: [], docs: null, activeTrip: null };

  const vehicleInactive = hasVehicle && isVehicleInactive(vehicle);
  const vehicleOtherTrip = Boolean(vGate.activeTrip);
  const vehicleDocBlock = Boolean(
    hasVehicle
    && vGate.blockers.some((b) => b.code.startsWith('DOC_EXPIRED_') || b.code.startsWith('DOC_MISSING_') || b.code === 'VEHICLE_SIZE_MISSING')
  );
  const vehicleDocExpired = Boolean(
    hasVehicle
    && vGate.blockers.some((b) => b.code.startsWith('DOC_EXPIRED_'))
  );

  let state;
  if (inactive) state = DRIVER_READINESS.INACTIVE;
  else if (onTrip) state = DRIVER_READINESS.ON_TRIP;
  else if (dlBlocks || vehicleDocBlock) state = DRIVER_READINESS.DOC_ALERT;
  else if (!hasVehicle || vehicleInactive || vehicleOtherTrip) state = DRIVER_READINESS.NO_VEHICLE;
  else state = DRIVER_READINESS.READY_TO_HIRE;

  const mobile = normalizeMobile(driver?.mobile);
  const ownerMobile = normalizeMobile(driver?.transportOwner?.mobile ?? driver?.owner_mobile);
  const hasOwner = Boolean(driver?.transport_owner_id ?? driver?.transportOwner?.owner_id);

  const missing_fields = [];
  if (!mobile) missing_fields.push({ key: 'mobile', label: 'Add mobile', field: 'mobile', scope: 'driver' });
  if (!driver?.license_number) missing_fields.push({ key: 'license_number', label: 'Add DL number', field: 'license_number', scope: 'driver' });
  if (!toDateOnlyString(driver?.license_expiry)) missing_fields.push({ key: 'license_expiry', label: 'Add DL expiry', field: 'license_expiry', scope: 'driver' });
  if (!hasVehicle) missing_fields.push({ key: 'vehicle_id', label: 'Assign vehicle', field: 'vehicle_id', scope: 'driver' });
  if (!hasOwner) missing_fields.push({ key: 'transport_owner_id', label: 'Assign owner', field: 'transport_owner_id', scope: 'driver' });
  else if (!ownerMobile) missing_fields.push({ key: 'owner_mobile', label: 'Add owner mobile', field: 'owner_mobile', scope: 'owner' });

  const readiness_reasons = [];
  if (inactive) readiness_reasons.push({ code: 'INACTIVE', label: 'Driver is inactive', tone: 'slate' });
  if (onTrip) {
    readiness_reasons.push({
      code: 'ON_TRIP',
      label: activeTrip?.trip_number ? `On trip ${activeTrip.trip_number}` : 'On an active trip',
      tone: 'blue',
      trip_id: activeTrip?.trip_id ?? null,
    });
  }
  if (dl.status === 'EXPIRED') {
    readiness_reasons.push({ code: 'DL_EXPIRED', label: 'Driving licence expired', tone: 'red', expiry_date: dl.expiry_date });
  } else if (dl.status === 'NOT_RECORDED') {
    readiness_reasons.push({
      code: !driver?.license_number ? 'DL_NUMBER_MISSING' : 'DL_EXPIRY_MISSING',
      label: !driver?.license_number ? 'Driving licence number not recorded' : 'Driving licence expiry not recorded',
      tone: strictMissingDocs ? 'red' : 'amber',
    });
  } else if (dl.status === 'EXPIRING_SOON') {
    readiness_reasons.push({
      code: 'DL_EXPIRING',
      label: `Licence expires in ${dl.days_remaining} day${dl.days_remaining === 1 ? '' : 's'}`,
      tone: 'amber',
      expiry_date: dl.expiry_date,
    });
  }
  if (hasVehicle && vehicleInactive) {
    readiness_reasons.push({ code: 'VEHICLE_INACTIVE', label: 'Paired vehicle is inactive', tone: 'red' });
  }
  if (hasVehicle && vehicleOtherTrip) {
    readiness_reasons.push({
      code: 'VEHICLE_ON_TRIP',
      label: `Paired vehicle is on trip ${tripReference(vGate.activeTrip) || 'active trip'}`,
      tone: 'red',
      trip_id: vGate.activeTrip?.trip_id ?? null,
    });
  }
  if (vehicleDocExpired) {
    readiness_reasons.push({ code: 'VEHICLE_DOC_EXPIRED', label: 'Paired vehicle document expired', tone: 'red' });
  }
  if (!inactive && !onTrip && !dlBlocks && !hasVehicle) {
    readiness_reasons.push({ code: 'NO_VEHICLE', label: 'No vehicle paired', tone: 'amber' });
  }

  const blockers = [...dGate.blockers];
  if (!inactive && !hasVehicle) {
    blockers.push(gateItem('NO_VEHICLE', 'No vehicle paired', `Driver ${driver?.driver_name || `#${driver?.driver_id ?? ''}`} has no paired vehicle`, { scope: 'driver' }));
  }
  if (hasVehicle) {
    blockers.push(...vGate.blockers);
  }
  const dedupe = (items) => {
    const seen = new Set();
    return items.filter((item) => {
      const key = `${item.code}|${item.message}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  };
  let hireBlockers = dedupe(blockers);
  if (state !== DRIVER_READINESS.READY_TO_HIRE && hireBlockers.length === 0) {
    const fallbackCode = state === DRIVER_READINESS.INACTIVE ? 'DRIVER_INACTIVE'
      : state === DRIVER_READINESS.ON_TRIP ? 'DRIVER_ON_TRIP'
        : state === DRIVER_READINESS.DOC_ALERT ? 'DRIVER_DOC_ALERT'
          : 'NO_VEHICLE';
    hireBlockers = [gateItem(fallbackCode, DRIVER_STATE_LABELS[state] || state, `Driver is ${String(DRIVER_STATE_LABELS[state] || state).toLowerCase()}`, { scope: 'driver' })];
  }
  const hireWarnings = dedupe([...dGate.warnings, ...vGate.warnings]);

  const blocking_reasons = readiness_reasons.filter((r) => (
    ['INACTIVE', 'ON_TRIP', 'NO_VEHICLE', 'DL_EXPIRED', 'DL_NUMBER_MISSING', 'DL_EXPIRY_MISSING', 'VEHICLE_INACTIVE', 'VEHICLE_ON_TRIP', 'VEHICLE_DOC_EXPIRED']
      .includes(r.code)
    || (strictMissingDocs && r.code === 'DL_NUMBER_MISSING')
  ));

  return {
    state,
    state_key: state.toLowerCase(),
    state_label: DRIVER_STATE_LABELS[state],
    is_active: !inactive,
    on_trip: onTrip,
    has_vehicle: hasVehicle,
    active_trip: activeTrip || null,
    vehicle: hasVehicle ? {
      vehicle_id: vehicle.vehicle_id ?? null,
      vehicle_number: vehicle.vehicle_number ?? driver?.currentVehicle?.vehicle_number ?? null,
      vehicle_type: vehicle.vehicle_type ?? driver?.currentVehicle?.vehicle_type ?? null,
      active_trip: vGate.activeTrip || null,
    } : null,
    dl,
    dl_alert: dlBlocks,
    dl_expiring: dl.status === 'EXPIRING_SOON',
    readiness_reasons,
    blocking_reasons,
    warnings: readiness_reasons.filter((r) => r.tone === 'amber'),
    hireBlockers,
    hireWarnings,
    canHire: state === DRIVER_READINESS.READY_TO_HIRE && hireBlockers.length === 0,
    gate: {
      canHire: state === DRIVER_READINESS.READY_TO_HIRE && hireBlockers.length === 0,
      blockers: hireBlockers,
      warnings: hireWarnings,
      code: hireBlockers[0]?.code || null,
      message: hireBlockers.map((b) => b.message).join(' '),
    },
    driverMissingOnTrip: false,
    missing_fields,
    missing: {
      mobile: !mobile,
      dl_number: !driver?.license_number,
      dl_expiry: !toDateOnlyString(driver?.license_expiry),
      vehicle: !hasVehicle,
      owner: !hasOwner,
    },
    owner: ownerRefFromDriver(driver),
  };
}

/* ══════════════════════════════════════════════════════════════════════════
   SAME-OWNER PAIRING SUGGESTIONS
   ══════════════════════════════════════════════════════════════════════════ */

function isDriverFree(driver) {
  if (!driver) return false;
  if (hasInactiveDriverStatus(driver.status)) return false;
  if (isDriverInactive(driver)) return false;
  if (driver.current_vehicle_id != null) return false;
  if (driver.currentVehicle?.vehicle_id != null) return false;
  if (Array.isArray(driver.trips) && driver.trips.some((t) => isOperationallyActiveTrip(t))) return false;
  return true;
}

function isVehicleFree(vehicle) {
  if (!vehicle) return false;
  if (isVehicleInactive(vehicle)) return false;
  if (vehicle.driver_id != null) return false;
  if (vehicle.driver?.driver_id != null) return false;
  if (Array.isArray(vehicle.trips) && vehicle.trips.some((t) => isOperationallyActiveTrip(t))) return false;
  const status = String(vehicle.current_status || '').toLowerCase();
  if (['on_trip', 'assigned', 'maintenance', 'off_road'].includes(status)) return false;
  return true;
}

/**
 * Rank free candidates for a source resource.
 *
 * @param {Object} sourceRef - the vehicle (when pairing a driver) or driver
 *                             (when pairing a vehicle)
 * @param {Object[]} candidates - free drivers (candidateKind='driver') or
 *                                free vehicles (candidateKind='vehicle')
 * @param {'driver'|'vehicle'} candidateKind
 */
function rankPairCandidates(sourceRef, candidates, candidateKind, { limit = 25 } = {}) {
  if (!Array.isArray(candidates)) return [];
  const kind = candidateKind === 'vehicle' ? 'vehicle' : 'driver';
  const sourceOwner = kind === 'vehicle' ? ownerRefFromDriver(sourceRef) : ownerRefFromVehicle(sourceRef);
  const scored = [];
  for (const candidate of candidates) {
    if (!candidate) continue;
    if (kind === 'vehicle') {
      if (!isVehicleFree(candidate)) continue;
    } else if (!isDriverFree(candidate)) {
      continue;
    }
    const candidateOwner = kind === 'vehicle' ? ownerRefFromVehicle(candidate) : ownerRefFromDriver(candidate);
    const match = compareOwners(sourceOwner, candidateOwner);
    scored.push({ candidate, match });
  }
  scored.sort((a, b) => {
    if (a.match.priority !== b.match.priority) return a.match.priority - b.match.priority;
    const aName = kind === 'vehicle'
      ? (a.candidate.vehicle_number || '')
      : (a.candidate.driver_name || '');
    const bName = kind === 'vehicle'
      ? (b.candidate.vehicle_number || '')
      : (b.candidate.driver_name || '');
    return String(aName).localeCompare(String(bName), 'en', { numeric: true });
  });
  return scored.slice(0, limit).map(({ candidate, match }) => ({
    ...candidate,
    _pair_match: {
      same_owner: match.same_owner,
      priority: match.priority,
      reason: match.reason,
      tag: match.same_owner ? 'Same owner' : 'Cross-owner',
      pairable: match.same_owner,
    },
  }));
}

function suggestDriverForVehicle(vehicle, candidates = []) {
  const ranked = rankPairCandidates(vehicle, candidates, 'driver', { limit: 5 });
  return ranked[0] || null;
}

function suggestVehicleForDriver(driver, candidates = []) {
  const ranked = rankPairCandidates(driver, candidates, 'vehicle', { limit: 5 });
  return ranked[0] || null;
}

/* ══════════════════════════════════════════════════════════════════════════
   PRISMA WHERE BUILDERS — exact mirrors of the pure predicates
   ══════════════════════════════════════════════════════════════════════════ */

const VEHICLE_INACTIVE_WHERE = {
  OR: [
    { current_status: 'inactive' },
    { current_status: null, is_available: false },
    { current_status: '', is_available: false },
  ],
};

const VEHICLE_NOT_INACTIVE_WHERE = {
  AND: [
    { OR: [{ current_status: { not: 'inactive' } }, { current_status: null }] },
    {
      NOT: {
        OR: [
          { current_status: null, is_available: false },
          { current_status: '', is_available: false },
        ],
      },
    },
  ],
};

const VEHICLE_ACTIVE_TRIP_WHERE = {
  trips: { some: getOperationalActiveTripWhere() },
};

const VEHICLE_NO_ACTIVE_TRIP_WHERE = {
  trips: { none: getOperationalActiveTripWhere() },
};

const VEHICLE_HAS_DRIVER_WHERE = {
  AND: [
    { driver_id: { not: null } },
    { driver: { isNot: null } },
    {
      OR: [
        { driver: { status: { notIn: ['on_trip', 'inactive'] } } },
        { driver: { status: null } },
      ],
    },
  ],
};

const VEHICLE_NO_DRIVER_WHERE = {
  OR: [
    { driver_id: null },
    { driver: { is: null } },
    { driver: { status: { in: ['on_trip', 'inactive'] } } },
    { driver: { trips: { some: getOperationalActiveTripWhere() } } },
  ],
};

function vehicleStrictDataPresentWhere(now = new Date()) {
  const AND = [];
  if (policy.STRICT_MISSING_DOCS_GATE) {
    for (const field of ['insurance_expiry', 'fitness_expiry', 'permit_expiry']) {
      AND.push({ [field]: { not: null } }, { [field]: { not: '' } });
    }
    AND.push({
      OR: [
        { national_permit_number: null },
        { national_permit_number: '' },
        { AND: [{ national_permit_expiry: { not: null } }, { national_permit_expiry: { not: '' } }] },
      ],
    });
  }
  if (policy.STRICT_VEHICLE_SIZE_GATE) {
    AND.push({ capacity_kg: { gt: 0 } });
  }
  return AND.length ? { AND } : {};
}

function vehicleStrictDataGapWhere(now = new Date()) {
  const OR = [];
  if (policy.STRICT_MISSING_DOCS_GATE) {
    for (const field of ['insurance_expiry', 'fitness_expiry', 'permit_expiry']) {
      OR.push({ OR: [{ [field]: null }, { [field]: '' }] });
    }
    OR.push({
      AND: [
        { national_permit_number: { not: null } },
        { national_permit_number: { not: '' } },
        { OR: [{ national_permit_expiry: null }, { national_permit_expiry: '' }] },
      ],
    });
  }
  if (policy.STRICT_VEHICLE_SIZE_GATE) {
    OR.push({ OR: [{ capacity_kg: null }, { capacity_kg: { lte: 0 } }] });
  }
  return OR.length ? { OR } : null;
}

function vehiclePairedDriverCompliantWhere(now = new Date()) {
  const today = todayString(now);
  const AND = [
    {
      OR: [
        { driver: { status: { notIn: ['on_trip', 'inactive'] } } },
        { driver: { status: null } },
      ],
    },
    { NOT: { driver: { trips: { some: getOperationalActiveTripWhere() } } } },
    {
      OR: [
        { driver: { license_expiry: null } },
        { driver: { license_expiry: '' } },
        { driver: { license_expiry: { gte: today } } },
      ],
    },
  ];
  if (policy.STRICT_MISSING_DOCS_GATE) {
    AND.push(
      { driver: { license_number: { not: null } } },
      { driver: { license_number: { not: '' } } },
      { driver: { license_expiry: { not: null } } },
      { driver: { license_expiry: { not: '' } } }
    );
  }
  return { AND };
}

function vehicleExpiredDocsWhere(now = new Date()) {
  const today = todayString(now);
  const expired = (field) => ({
    AND: [
      { [field]: { not: null } },
      { [field]: { not: '' } },
      { [field]: { lt: today } },
    ],
  });
  return {
    OR: [
      expired('insurance_expiry'),
      expired('fitness_expiry'),
      expired('permit_expiry'),
      expired('national_permit_expiry'),
    ],
  };
}

function vehicleNotExpiredDocsWhere(now = new Date()) {
  const today = todayString(now);
  const notExpired = (field) => ({
    OR: [
      { [field]: null },
      { [field]: '' },
      { [field]: { gte: today } },
    ],
  });
  return {
    AND: [
      notExpired('insurance_expiry'),
      notExpired('fitness_expiry'),
      notExpired('permit_expiry'),
      notExpired('national_permit_expiry'),
    ],
  };
}

/**
 * Prisma where for a canonical vehicle readiness bucket.
 * `DOC_ALERT_OR_INACTIVE` / `ALL` are convenience aggregates used by the UI.
 */
function vehicleReadinessWhere(state, { now = new Date() } = {}) {
  const key = String(state || '').trim().toUpperCase();
  if (!key || key === 'ALL') return {};
  if (key === 'INACTIVE') return VEHICLE_INACTIVE_WHERE;
  if (key === 'DOC_ALERT_OR_INACTIVE') {
    return {
      OR: [VEHICLE_INACTIVE_WHERE, vehicleReadinessWhere('DOC_ALERT', { now })],
    };
  }
  if (key === 'ON_TRIP') {
    return {
      AND: [VEHICLE_NOT_INACTIVE_WHERE, VEHICLE_ACTIVE_TRIP_WHERE],
    };
  }
  if (key === 'DOC_ALERT') {
    const strictGap = vehicleStrictDataGapWhere(now);
    const today = todayString(now);
    const driverPresent = [
      { driver_id: { not: null } },
      { driver: { isNot: null } },
    ];
    const dlAlertWhere = [
      {
        AND: [
          ...driverPresent,
          { driver: { license_expiry: { not: null } } },
          { driver: { license_expiry: { not: '' } } },
          { driver: { license_expiry: { lt: today } } },
        ],
      },
    ];
    if (policy.STRICT_MISSING_DOCS_GATE) {
      dlAlertWhere.push({
        AND: [
          ...driverPresent,
          {
            OR: [
              { driver: { license_number: null } },
              { driver: { license_number: '' } },
              { driver: { license_expiry: null } },
              { driver: { license_expiry: '' } },
            ],
          },
        ],
      });
    }
    return {
      AND: [
        VEHICLE_NOT_INACTIVE_WHERE,
        VEHICLE_NO_ACTIVE_TRIP_WHERE,
        {
          OR: [
            vehicleExpiredDocsWhere(now),
            ...dlAlertWhere,
            ...(strictGap ? [strictGap] : []),
          ],
        },
      ],
    };
  }
  if (key === 'NEEDS_DRIVER' || key === 'NEED_DRIVER') {
    const strictPresent = vehicleStrictDataPresentWhere(now);
    return {
      AND: [
        VEHICLE_NOT_INACTIVE_WHERE,
        VEHICLE_NO_ACTIVE_TRIP_WHERE,
        vehicleNotExpiredDocsWhere(now),
        ...(strictPresent.AND?.length ? [strictPresent] : []),
        VEHICLE_NO_DRIVER_WHERE,
      ],
    };
  }
  if (key === 'READY_TO_HIRE') {
    const strictPresent = vehicleStrictDataPresentWhere(now);
    return {
      AND: [
        VEHICLE_NOT_INACTIVE_WHERE,
        VEHICLE_NO_ACTIVE_TRIP_WHERE,
        vehicleNotExpiredDocsWhere(now),
        ...(strictPresent.AND?.length ? [strictPresent] : []),
        VEHICLE_HAS_DRIVER_WHERE,
        vehiclePairedDriverCompliantWhere(now),
      ],
    };
  }
  return null;
}

function vehicleDocumentFilterWhere(kind, { now = new Date() } = {}) {
  const key = String(kind || '').trim().toLowerCase();
  const today = todayString(now);
  const end = warningEndString(now);
  const expired = vehicleExpiredDocsWhere(now);
  const expiringField = (field) => ({
    AND: [
      { [field]: { not: null } },
      { [field]: { not: '' } },
      { [field]: { gte: today } },
      { [field]: { lte: end } },
    ],
  });
  const missingField = (field) => ({
    OR: [{ [field]: null }, { [field]: '' }],
  });
  const CRITICAL = ['insurance_expiry', 'fitness_expiry', 'permit_expiry'];

  if (key === 'expired') return expired;
  if (key === 'expiring' || key === 'doc_expiring') {
    const expiring = {
      OR: [
        ...CRITICAL.map(expiringField),
        expiringField('national_permit_expiry'),
      ],
    };
    if (key === 'doc_expiring') {
      return { OR: [expired, expiring] };
    }
    // legacy 'expiring': not expired and at least one expiring critical
    return {
      AND: [
        {
          OR: [
            ...CRITICAL.map((f) => ({
              OR: [{ [f]: null }, { [f]: '' }, { [f]: { gte: today } }],
            })),
          ],
        },
        expiring,
      ],
    };
  }
  if (key === 'missing') {
    return {
      OR: [
        ...CRITICAL.map((f) => missingField(f)),
        {
          AND: [
            {
              OR: [
                { national_permit_number: { not: null } },
                { national_permit_number: { not: '' } },
              ],
            },
            missingField('national_permit_expiry'),
          ],
        },
      ],
    };
  }
  if (key === 'valid') {
    return {
      AND: [
        ...CRITICAL.map((f) => ({
          AND: [
            { [f]: { not: null } },
            { [f]: { not: '' } },
            { [f]: { gt: end } },
          ],
        })),
        {
          OR: [
            { national_permit_number: null },
            { national_permit_number: '' },
            {
              AND: [
                { national_permit_expiry: { not: null } },
                { national_permit_expiry: { not: '' } },
                { national_permit_expiry: { gt: end } },
              ],
            },
          ],
        },
      ],
    };
  }
  return null;
}

const VEHICLE_MISSING_CAPACITY_WHERE = {
  OR: [
    { capacity_kg: null },
    { capacity_kg: { lte: 0 } },
  ],
};

function freeDriverWhere(now = new Date()) {
  // A driver available to be paired to a vehicle: active, no active trip,
  // no current vehicle.
  return {
    AND: [
      { OR: [{ status: { not: 'inactive' } }, { status: null }] },
      { NOT: { status: null, is_available: false } },
      { OR: [{ status: { not: 'on_trip' } }, { status: null }] },
      { OR: [{ current_vehicle_id: null }] },
      { trips: { none: getOperationalActiveTripWhere() } },
    ],
  };
}

function freeVehicleWhere() {
  return {
    AND: [
      VEHICLE_NOT_INACTIVE_WHERE,
      VEHICLE_NO_ACTIVE_TRIP_WHERE,
      { OR: [{ driver_id: null }] },
      { OR: [{ current_status: { notIn: ['on_trip', 'assigned', 'maintenance', 'off_road'] } }, { current_status: null }] },
    ],
  };
}

function vehicleWithMatchAvailableWhere(now = new Date()) {
  const needsDriver = vehicleReadinessWhere('NEEDS_DRIVER', { now });
  return {
    AND: [
      needsDriver,
      { owner_id: { not: null } },
      {
        owner: {
          drivers: { some: freeDriverWhere(now) },
        },
      },
    ],
  };
}

/* ── Driver predicates ───────────────────────────────────────────────────── */

const DRIVER_INACTIVE_WHERE = {
  OR: [
    { status: 'inactive' },
    { status: null, is_available: false },
    { status: '', is_available: false },
  ],
};

const DRIVER_NOT_INACTIVE_WHERE = {
  AND: [
    { OR: [{ status: { not: 'inactive' } }, { status: null }] },
    {
      NOT: {
        OR: [
          { status: null, is_available: false },
          { status: '', is_available: false },
        ],
      },
    },
  ],
};

const DRIVER_HAS_ACTIVE_TRIP_WHERE = {
  trips: { some: getOperationalActiveTripWhere() },
};
const DRIVER_NO_ACTIVE_TRIP_WHERE = {
  trips: { none: getOperationalActiveTripWhere() },
};
const DRIVER_STATUS_ON_TRIP_WHERE = { status: 'on_trip' };
const DRIVER_NOT_ON_TRIP_WHERE = { OR: [{ status: { not: 'on_trip' } }, { status: null }] };
const DRIVER_HAS_VEHICLE_WHERE = { current_vehicle_id: { not: null } };
const DRIVER_NO_VEHICLE_WHERE = { current_vehicle_id: null };

function driverDlAlertWhere(now = new Date()) {
  const today = todayString(now);
  return {
    OR: [
      { license_number: null },
      { license_number: '' },
      { license_expiry: null },
      { license_expiry: '' },
      { license_expiry: { lt: today } },
    ],
  };
}

function driverValidDlWhere(now = new Date()) {
  const today = todayString(now);
  return {
    AND: [
      { license_number: { not: null } },
      { license_number: { not: '' } },
      { license_expiry: { not: null } },
      { license_expiry: { not: '' } },
      { license_expiry: { gte: today } },
    ],
  };
}

function driverDlExpiringFilterWhere(now = new Date()) {
  const today = todayString(now);
  const end = warningEndString(now);
  return {
    OR: [
      { license_number: null },
      { license_number: '' },
      { license_expiry: null },
      { license_expiry: '' },
      { license_expiry: { lt: today } },
      {
        AND: [
          { license_expiry: { not: null } },
          { license_expiry: { not: '' } },
          { license_expiry: { gte: today } },
          { license_expiry: { lte: end } },
        ],
      },
    ],
  };
}

function driverDlExpiredWhere(now = new Date()) {
  const today = todayString(now);
  return {
    AND: [
      { license_expiry: { not: null } },
      { license_expiry: { not: '' } },
      { license_expiry: { lt: today } },
    ],
  };
}

function driverDlNotExpiredWhere(now = new Date()) {
  const today = todayString(now);
  return {
    OR: [
      { license_expiry: null },
      { license_expiry: '' },
      { license_expiry: { gte: today } },
    ],
  };
}

function driverDlOkWhere(now = new Date()) {
  return policy.STRICT_MISSING_DOCS_GATE
    ? driverValidDlWhere(now)
    : driverDlNotExpiredWhere(now);
}

function driverDlBlockWhere(now = new Date()) {
  return policy.STRICT_MISSING_DOCS_GATE
    ? driverDlAlertWhere(now)
    : driverDlExpiredWhere(now);
}

function driverReadinessWhere(state, { now = new Date() } = {}) {
  const key = String(state || '').trim().toUpperCase();
  if (!key || key === 'ALL') return {};
  if (key === 'INACTIVE') return DRIVER_INACTIVE_WHERE;
  if (key === 'DOC_ALERT_OR_INACTIVE' || key === 'DL_ALERT_OR_INACTIVE') {
    return { OR: [DRIVER_INACTIVE_WHERE, driverReadinessWhere('DOC_ALERT', { now })] };
  }
  if (key === 'ON_TRIP') {
    return {
      AND: [
        DRIVER_NOT_INACTIVE_WHERE,
        { OR: [DRIVER_HAS_ACTIVE_TRIP_WHERE, DRIVER_STATUS_ON_TRIP_WHERE] },
      ],
    };
  }
  if (key === 'DOC_ALERT' || key === 'DL_ALERT') {
    return {
      AND: [
        DRIVER_NOT_INACTIVE_WHERE,
        DRIVER_NOT_ON_TRIP_WHERE,
        DRIVER_NO_ACTIVE_TRIP_WHERE,
        driverDlBlockWhere(now),
      ],
    };
  }
  if (key === 'NO_VEHICLE') {
    return {
      AND: [
        DRIVER_NOT_INACTIVE_WHERE,
        DRIVER_NOT_ON_TRIP_WHERE,
        DRIVER_NO_ACTIVE_TRIP_WHERE,
        driverDlOkWhere(now),
        { NOT: driverDlBlockWhere(now) },
        DRIVER_NO_VEHICLE_WHERE,
      ],
    };
  }
  if (key === 'READY_TO_HIRE') {
    return {
      AND: [
        DRIVER_NOT_INACTIVE_WHERE,
        DRIVER_NOT_ON_TRIP_WHERE,
        DRIVER_NO_ACTIVE_TRIP_WHERE,
        driverDlOkWhere(now),
        { NOT: driverDlBlockWhere(now) },
        DRIVER_HAS_VEHICLE_WHERE,
      ],
    };
  }
  return null;
}

function driverWithMatchAvailableWhere(now = new Date()) {
  const noVehicle = driverReadinessWhere('NO_VEHICLE', { now });
  return {
    AND: [
      noVehicle,
      { transport_owner_id: { not: null } },
      {
        transportOwner: {
          vehicles: { some: freeVehicleWhere() },
        },
      },
    ],
  };
}

/* ══════════════════════════════════════════════════════════════════════════
   DYNAMIC SAME-OWNER MATCHING (normalised mobile / name fallback)
   ─────────────────────────────────────────────────────────────────────────
   The synchronous `*WithMatchAvailableWhere(now)` builders above can only
   compare `owner_id` / `transport_owner_id` via the FK relation. The canonical
   rule also treats two owners as the same when their normalised mobile or
   normalised name match (`compareOwners`). That normalisation cannot be
   expressed portably in Prisma, so the helpers below resolve the matching
   owner ids from the live masters and return the exact same bucket predicate
   restricted to those owners. KPIs, list filters and pickers all call these.
   ══════════════════════════════════════════════════════════════════════════ */

const OWNER_MATCH_SELECT = Object.freeze({
  owner_id: true,
  owner_name: true,
  company_name: true,
  mobile: true,
});

function ownerRefFromOwnerRow(owner) {
  return {
    owner_id: owner?.owner_id ?? null,
    mobile: owner?.mobile ?? '',
    name: owner?.owner_name || owner?.company_name || '',
  };
}

function ownerRefHasIdentity(ref) {
  if (!ref) return false;
  if (ref.owner_id != null) return true;
  if (normalizeMobile(ref.mobile)) return true;
  if (normalizeName(ref.name)) return true;
  return false;
}

/**
 * Every owner row that matches at least one free counterpart's owner under
 * `compareOwners` (id, normalised mobile, or normalised name).
 *
 * @param {Object[]} owners - VehicleOwner rows (owner_id/owner_name/company_name/mobile)
 * @param {Object[]} freeRefs - owner refs of free drivers or free vehicles
 * @returns {Set<number>}
 */
function resolveMatchedOwnerIdSet(owners, freeRefs) {
  const matched = new Set();
  const refs = (Array.isArray(freeRefs) ? freeRefs : []).filter(ownerRefHasIdentity);
  if (!refs.length) return matched;
  for (const owner of Array.isArray(owners) ? owners : []) {
    if (!owner || owner.owner_id == null) continue;
    const ownerRef = ownerRefFromOwnerRow(owner);
    for (const freeRef of refs) {
      if (compareOwners(ownerRef, freeRef).same_owner) {
        matched.add(owner.owner_id);
        break;
      }
    }
  }
  return matched;
}

function vehicleMatchAvailableWhereForOwners(ownerIds, now = new Date()) {
  const ids = Array.from(ownerIds || []).filter((id) => id != null);
  return {
    AND: [
      vehicleReadinessWhere('NEEDS_DRIVER', { now }),
      { owner_id: { in: ids } },
    ],
  };
}

function driverMatchAvailableWhereForOwners(ownerIds, now = new Date()) {
  const ids = Array.from(ownerIds || []).filter((id) => id != null);
  return {
    AND: [
      driverReadinessWhere('NO_VEHICLE', { now }),
      { transport_owner_id: { in: ids } },
    ],
  };
}

/**
 * Resolve owner ids that currently have at least one free driver.
 * Falls back to the FK-only synchronous predicate for stub clients/tests that
 * do not expose the required delegates.
 *
 * @param {Object} client - Prisma client or transaction
 * @param {Date} [now]
 * @returns {Promise<Set<number>|null>} null when the client cannot resolve
 */
async function resolveVehicleMatchOwnerIds(client, now = new Date()) {
  if (
    !client?.vehicleOwner
    || typeof client.vehicleOwner.findMany !== 'function'
    || !client?.driver
    || typeof client.driver.findMany !== 'function'
  ) {
    return null;
  }
  const [owners, freeDrivers] = await Promise.all([
    client.vehicleOwner.findMany({
      select: OWNER_MATCH_SELECT,
      orderBy: { owner_id: 'asc' },
    }),
    client.driver.findMany({
      where: freeDriverWhere(now),
      select: {
        driver_id: true,
        transport_owner_id: true,
        transportOwner: { select: OWNER_MATCH_SELECT },
      },
    }),
  ]);
  const freeRefs = (freeDrivers || []).map((driver) => ownerRefFromDriver(driver));
  return resolveMatchedOwnerIdSet(owners, freeRefs);
}

/**
 * Resolve owner ids that currently have at least one free vehicle.
 *
 * @param {Object} client - Prisma client or transaction
 * @param {Date} [now]
 * @returns {Promise<Set<number>|null>} null when the client cannot resolve
 */
async function resolveDriverMatchOwnerIds(client, now = new Date()) {
  if (
    !client?.vehicleOwner
    || typeof client.vehicleOwner.findMany !== 'function'
    || !client?.transportVehicle
    || typeof client.transportVehicle.findMany !== 'function'
  ) {
    return null;
  }
  const [owners, freeVehicles] = await Promise.all([
    client.vehicleOwner.findMany({
      select: OWNER_MATCH_SELECT,
      orderBy: { owner_id: 'asc' },
    }),
    client.transportVehicle.findMany({
      where: freeVehicleWhere(),
      select: {
        vehicle_id: true,
        owner_id: true,
        owner: { select: OWNER_MATCH_SELECT },
      },
    }),
  ]);
  const freeRefs = (freeVehicles || []).map((vehicle) => ownerRefFromVehicle(vehicle));
  return resolveMatchedOwnerIdSet(owners, freeRefs);
}

/**
 * Async canonical "Match Available" predicate for vehicles (Needs Driver +
 * any free driver with same owner id, normalised mobile or normalised name).
 */
async function resolveVehicleMatchAvailableWhere(client, { now = new Date() } = {}) {
  const ownerIds = await resolveVehicleMatchOwnerIds(client, now);
  if (ownerIds === null) return vehicleWithMatchAvailableWhere(now);
  return vehicleMatchAvailableWhereForOwners(ownerIds, now);
}

/**
 * Async canonical "Match Available" predicate for drivers (No Vehicle +
 * any free vehicle with same owner id, normalised mobile or normalised name).
 */
async function resolveDriverMatchAvailableWhere(client, { now = new Date() } = {}) {
  const ownerIds = await resolveDriverMatchOwnerIds(client, now);
  if (ownerIds === null) return driverWithMatchAvailableWhere(now);
  return driverMatchAvailableWhereForOwners(ownerIds, now);
}

/* ══════════════════════════════════════════════════════════════════════════
   RANKING FOR VEHICLE HIRE PICKERS
   ══════════════════════════════════════════════════════════════════════════ */

const VEHICLE_PICKER_RANK = {
  READY_TO_HIRE: 0,
  NEEDS_DRIVER: 1,
  DOC_ALERT: 2,
  ON_TRIP: 3,
  INACTIVE: 4,
};

const DRIVER_PICKER_RANK = {
  READY_TO_HIRE: 0,
  NO_VEHICLE: 1,
  DOC_ALERT: 2,
  ON_TRIP: 3,
  INACTIVE: 4,
};

function rankByReadiness(rows, kind, labelKey) {
  const rank = kind === 'driver' ? DRIVER_PICKER_RANK : VEHICLE_PICKER_RANK;
  return [...rows]
    .map((row, index) => ({ row, index }))
    .sort((a, b) => {
      const sa = a.row?.readiness?.state || '';
      const sb = b.row?.readiness?.state || '';
      const ra = rank[sa] ?? 9;
      const rb = rank[sb] ?? 9;
      if (ra !== rb) return ra - rb;
      const la = String(a.row?.[labelKey] || '');
      const lb = String(b.row?.[labelKey] || '');
      return la.localeCompare(lb, 'en', { numeric: true }) || (a.index - b.index);
    })
    .map(({ row }) => row);
}

module.exports = {
  VEHICLE_READINESS,
  DRIVER_READINESS,
  VEHICLE_STATE_LABELS,
  DRIVER_STATE_LABELS,
  parseDate,
  daysUntil,
  toDateOnlyString,
  todayString,
  warningEndString,
  normalizeMobile,
  normalizeName,
  normalizePlate,
  isActiveTripStatus,
  isOperationallyActiveTrip,
  hasInactiveDriverStatus,
  compareOwners,
  ownerRefFromVehicle,
  ownerRefFromDriver,
  evaluateVehicleDocuments,
  buildDocumentMatrix,
  evaluateDl,
  isVehicleInactive,
  isDriverInactive,
  isDriverFree,
  isVehicleFree,
  strictMissingDocsEnabled,
  strictVehicleSizeEnabled,
  collectVehicleHireGate,
  collectDriverHireGate,
  evaluateCanonicalHireGate,
  resolveTripDriverObject,
  computeVehicleReadiness,
  computeDriverReadiness,
  rankPairCandidates,
  suggestDriverForVehicle,
  suggestVehicleForDriver,
  vehicleReadinessWhere,
  vehicleDocumentFilterWhere,
  vehicleWithMatchAvailableWhere,
  VEHICLE_MISSING_CAPACITY_WHERE,
  driverReadinessWhere,
  driverDlExpiringFilterWhere,
  driverWithMatchAvailableWhere,
  freeDriverWhere,
  freeVehicleWhere,
  resolveMatchedOwnerIdSet,
  vehicleMatchAvailableWhereForOwners,
  driverMatchAvailableWhereForOwners,
  resolveVehicleMatchOwnerIds,
  resolveDriverMatchOwnerIds,
  resolveVehicleMatchAvailableWhere,
  resolveDriverMatchAvailableWhere,
  rankByReadiness,
  VEHICLE_PICKER_RANK,
  DRIVER_PICKER_RANK,
  VEHICLE_HAS_DRIVER_WHERE,
  VEHICLE_NO_DRIVER_WHERE,
  VEHICLE_ACTIVE_TRIP_WHERE,
  DRIVER_HAS_ACTIVE_TRIP_WHERE,
};
