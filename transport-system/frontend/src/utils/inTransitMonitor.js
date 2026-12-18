/**
 * inTransitMonitor.js
 * ---------------------------------------------------------------------------
 * Pure, defensive helpers for the "Vehicles in transit" fleet monitor.
 *
 * The backend read model is trustworthy, but one malformed relation or a
 * partial outage must never crash the React tree. Everything returned from
 * GET /api/admin/trips/in-transit passes through sanitizeMonitorPayload()
 * before it reaches JSX, so arrays are always arrays and every scalar is
 * either a real value or null.
 */

export const EM_DASH = '—';

const DATE_ONLY_RE = /^\d{4}-\d{2}-\d{2}$/;
const STATUS_KEYS = new Set(['IN_TRANSIT', 'DELAYED', 'ARRIVAL_DUE_SOON']);

const STATUS_LABELS = {
  IN_TRANSIT: 'In Transit',
  DELAYED: 'Delayed',
  ARRIVAL_DUE_SOON: 'Arriving Soon',
};

export function asText(value) {
  if (typeof value === 'string') {
    const trimmed = value.trim();
    return trimmed ? trimmed : null;
  }
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  return null;
}

export function asNumber(value) {
  if (value === null || value === undefined || value === '') return null;
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function asCoordinate(value, min, max) {
  const n = asNumber(value);
  if (n === null || n < min || n > max) return null;
  return n;
}

function asPositiveInt(value) {
  const n = Number(value);
  return Number.isInteger(n) && n > 0 ? n : null;
}

function asBoolean(value) {
  return value === true || value === 'true' || value === 1;
}

export function toValidDate(value) {
  if (value === null || value === undefined || value === '') return null;
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value;
  }
  if (typeof value === 'number') {
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? null : date;
  }
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (!trimmed) return null;
    if (DATE_ONLY_RE.test(trimmed)) {
      const [y, m, d] = trimmed.split('-').map(Number);
      const date = new Date(y, m - 1, d);
      return Number.isNaN(date.getTime()) ? null : date;
    }
    const date = new Date(trimmed);
    return Number.isNaN(date.getTime()) ? null : date;
  }
  return null;
}

function toIsoString(value) {
  const date = toValidDate(value);
  return date ? date.toISOString() : null;
}

export function normalizeComputedStatus(value) {
  if (typeof value !== 'string') return 'IN_TRANSIT';
  const normalized = value.trim().toUpperCase().replace(/-/g, '_');
  return STATUS_KEYS.has(normalized) ? normalized : 'IN_TRANSIT';
}

export function inTransitStatusLabel(status) {
  return STATUS_LABELS[normalizeComputedStatus(status)] || STATUS_LABELS.IN_TRANSIT;
}

export function sanitizeTrip(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;

  const lastLocationLat = asCoordinate(
    raw.lastLocationLat ?? raw.last_location_lat,
    -90,
    90
  );
  const lastLocationLng = asCoordinate(
    raw.lastLocationLng ?? raw.last_location_lng,
    -180,
    180
  );
  const hasCurrentCoordinates =
    lastLocationLat !== null && lastLocationLng !== null;

  return {
    id: asPositiveInt(raw.id ?? raw.trip_id),
    tripNumber: asText(raw.tripNumber ?? raw.trip_number),
    bookingNumber: asText(raw.bookingNumber ?? raw.booking_number),
    customerName: asText(raw.customerName ?? raw.customer_name),
    origin: asText(raw.origin),
    destination: asText(raw.destination),
    distanceKm: asNumber(raw.distanceKm ?? raw.distance_km),
    vehicleNumber: asText(raw.vehicleNumber ?? raw.vehicle_number),
    vehicleType: asText(raw.vehicleType ?? raw.vehicle_type),
    driverName: asText(raw.driverName ?? raw.driver_name),
    driverMobile: asText(raw.driverMobile ?? raw.driver_mobile),
    dispatchedAt: toIsoString(raw.dispatchedAt ?? raw.dispatched_at),
    expectedDeliveryAt: toIsoString(
      raw.expectedDeliveryAt ?? raw.expected_delivery_at
    ),
    expectedDeliveryDateOnly: asBoolean(
      raw.expectedDeliveryDateOnly ?? raw.expected_delivery_date_only
    ),
    computedStatus: normalizeComputedStatus(
      raw.computedStatus ?? raw.computed_status
    ),
    lastLocationLat,
    lastLocationLng,
    lastLocationUpdatedAt: toIsoString(
      raw.lastLocationUpdatedAt ?? raw.last_location_updated_at
    ),
    lastLocationLabel: asText(
      raw.lastLocationLabel ?? raw.last_location_label
    ),
    ewayBillExpiryDate: toIsoString(
      raw.ewayBillExpiryDate ?? raw.eway_bill_expiry_date
    ),
    originLat: asCoordinate(raw.originLat ?? raw.origin_lat, -90, 90),
    originLng: asCoordinate(raw.originLng ?? raw.origin_lng, -180, 180),
    destinationLat: asCoordinate(
      raw.destinationLat ?? raw.destination_lat,
      -90,
      90
    ),
    destinationLng: asCoordinate(
      raw.destinationLng ?? raw.destination_lng,
      -180,
      180
    ),
    tripStatus: asText(raw.tripStatus ?? raw.trip_status),
    isExpectedToday: asBoolean(raw.isExpectedToday ?? raw.is_expected_today),
    hasLiveLocation: asBoolean(raw.hasLiveLocation ?? raw.has_live_location),
    hasCoordinates:
      asBoolean(raw.hasCoordinates ?? raw.has_coordinates) ||
      hasCurrentCoordinates,
  };
}

export function sanitizeSummary(raw) {
  const source =
    raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  const nonNegativeInt = (value) => {
    const n = asNumber(value);
    return n === null ? 0 : Math.max(0, Math.floor(n));
  };

  const inTransitCount = nonNegativeInt(
    source.inTransitCount ?? source.in_transit_count
  );
  const expectedTodayCount = nonNegativeInt(
    source.expectedTodayCount ?? source.expected_today_count
  );
  const delayedCount = nonNegativeInt(
    source.delayedCount ?? source.delayed_count
  );
  const liveLocationCount = nonNegativeInt(
    source.liveLocationCount ?? source.live_location_count
  );
  const unavailableRaw = asNumber(
    source.unavailableLocationCount ?? source.unavailable_location_count
  );
  const unavailableLocationCount =
    unavailableRaw === null
      ? Math.max(0, inTransitCount - liveLocationCount)
      : Math.max(0, Math.floor(unavailableRaw));

  return {
    inTransitCount,
    expectedTodayCount,
    delayedCount,
    liveLocationCount,
    unavailableLocationCount,
  };
}

function sanitizePagination(raw, fallbackTotal) {
  const source =
    raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  const pageRaw = asNumber(source.page);
  const limitRaw = asNumber(source.limit);
  const totalRaw = asNumber(source.total);
  const totalPagesRaw = asNumber(source.totalPages ?? source.pages);

  const page = pageRaw !== null && pageRaw >= 1 ? Math.floor(pageRaw) : 1;
  const limit = limitRaw !== null && limitRaw >= 1 ? Math.floor(limitRaw) : 10;
  const total =
    totalRaw !== null && totalRaw >= 0
      ? Math.floor(totalRaw)
      : Math.max(0, Math.floor(fallbackTotal || 0));
  const totalPages =
    totalPagesRaw !== null && totalPagesRaw >= 1
      ? Math.floor(totalPagesRaw)
      : Math.max(1, Math.ceil(total / limit));

  return { page, limit, total, totalPages, pages: totalPages };
}

function sanitizeMapTrip(raw) {
  const trip = sanitizeTrip(raw);
  if (!trip) return null;
  const hasOriginCoordinates =
    trip.originLat !== null && trip.originLng !== null;
  const hasDestinationCoordinates =
    trip.destinationLat !== null && trip.destinationLng !== null;
  const hasCurrentCoordinates =
    trip.lastLocationLat !== null && trip.lastLocationLng !== null;

  return {
    id: trip.id,
    tripNumber: trip.tripNumber,
    bookingNumber: trip.bookingNumber,
    customerName: trip.customerName,
    vehicleNumber: trip.vehicleNumber,
    driverName: trip.driverName,
    origin: trip.origin,
    destination: trip.destination,
    originLat: trip.originLat,
    originLng: trip.originLng,
    destinationLat: trip.destinationLat,
    destinationLng: trip.destinationLng,
    lastLocationLat: trip.lastLocationLat,
    lastLocationLng: trip.lastLocationLng,
    lastLocationUpdatedAt: trip.lastLocationUpdatedAt,
    lastLocationLabel: trip.lastLocationLabel,
    expectedDeliveryAt: trip.expectedDeliveryAt,
    computedStatus: trip.computedStatus,
    hasLiveLocation: trip.hasLiveLocation,
    hasCoordinates:
      hasOriginCoordinates ||
      hasDestinationCoordinates ||
      hasCurrentCoordinates,
  };
}

function deriveRoutesFromTrips(trips) {
  const routes = new Set();
  for (const trip of trips) {
    if (trip.origin && trip.destination) {
      routes.add(`${trip.origin} → ${trip.destination}`);
    }
  }
  return Array.from(routes).sort((a, b) => a.localeCompare(b));
}

export function sanitizeMonitorPayload(raw) {
  let source =
    raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};

  // Some callers (or future server wrappers) nest the payload under `data`.
  if (
    !Array.isArray(source.trips) &&
    source.data &&
    typeof source.data === 'object' &&
    !Array.isArray(source.data)
  ) {
    source = source.data;
  }

  const trips = (Array.isArray(source.trips) ? source.trips : [])
    .map(sanitizeTrip)
    .filter(Boolean);

  const routesProvided = Array.isArray(source.availableRoutes)
    ? source.availableRoutes
    : Array.isArray(source.available_routes)
      ? source.available_routes
      : null;
  const availableRoutes = routesProvided
    ? Array.from(
        new Set(
          routesProvided
            .map((route) => asText(route))
            .filter(Boolean)
        )
      )
    : deriveRoutesFromTrips(trips);

  const attentionProvided = Array.isArray(source.needsAttention)
    ? source.needsAttention
    : Array.isArray(source.needs_attention)
      ? source.needs_attention
      : null;
  const needsAttention = attentionProvided
    ? attentionProvided.map(sanitizeTrip).filter(Boolean)
    : [];

  const mapProvided = Array.isArray(source.mapTrips)
    ? source.mapTrips
    : Array.isArray(source.map_trips)
      ? source.map_trips
      : null;
  const mapTrips = mapProvided
    ? mapProvided.map(sanitizeMapTrip).filter(Boolean)
    : trips.map((trip) => sanitizeMapTrip(trip)).filter(Boolean);

  return {
    summary: sanitizeSummary(source.summary),
    trips,
    pagination: sanitizePagination(source.pagination, trips.length),
    availableRoutes,
    needsAttention,
    mapTrips,
  };
}

export function buildMonitorQueryParams(filters = {}) {
  const params = {};
  const search =
    typeof filters.search === 'string' ? filters.search.trim() : '';
  const route = typeof filters.route === 'string' ? filters.route.trim() : '';
  const expectedDate =
    typeof filters.expectedDate === 'string' ? filters.expectedDate.trim() : '';

  if (search) params.search = search;
  if (route) params.route = route;
  if (expectedDate) params.expectedDate = expectedDate;
  if (filters.status && filters.status !== 'all') params.status = filters.status;
  if (filters.location && filters.location !== 'all') {
    params.location = filters.location;
  }

  const page = Number.isInteger(filters.page) && filters.page > 0 ? filters.page : 1;
  const limit =
    Number.isInteger(filters.limit) && filters.limit > 0 ? filters.limit : 10;
  params.page = page;
  params.limit = limit;
  return params;
}

export function buildInTransitCsv(rows) {
  const headers = [
    'Trip Number',
    'Booking Number',
    'Customer',
    'Origin',
    'Destination',
    'Distance (km)',
    'Vehicle Number',
    'Vehicle Type',
    'Driver Name',
    'Driver Mobile',
    'Dispatched At',
    'Expected Delivery At',
    'Computed Status',
    'Trip Status',
    'Last Location Latitude',
    'Last Location Longitude',
    'Last Location Updated At',
    'Last Location Label',
    'E-Way Bill Expiry',
  ];

  const csvCell = (value) => {
    if (value === null || value === undefined) return '';
    const isNumber = typeof value === 'number' && Number.isFinite(value);
    let text = String(value);
    // Excel formula-injection guard: neutralise any TEXT cell that begins with
    // a formula trigger before quoting it. Finite numbers (e.g. a negative
    // latitude) are left numeric so Excel reads them as numbers.
    if (!isNumber && /^[=+\-@\t\r]/.test(text)) text = `'${text}`;
    if (/[",\r\n]/.test(text)) text = `"${text.replace(/"/g, '""')}"`;
    return text;
  };

  const dataRows = (Array.isArray(rows) ? rows : [])
    .map(sanitizeTrip)
    .filter(Boolean)
    .map((trip) => [
      trip.tripNumber,
      trip.bookingNumber,
      trip.customerName,
      trip.origin,
      trip.destination,
      trip.distanceKm,
      trip.vehicleNumber,
      trip.vehicleType,
      trip.driverName,
      trip.driverMobile,
      trip.dispatchedAt,
      trip.expectedDeliveryAt,
      inTransitStatusLabel(trip.computedStatus),
      trip.tripStatus,
      trip.lastLocationLat,
      trip.lastLocationLng,
      trip.lastLocationUpdatedAt,
      trip.lastLocationLabel,
      trip.ewayBillExpiryDate,
    ]);

  return [headers.map(csvCell).join(','), ...dataRows.map((row) => row.map(csvCell).join(','))].join(
    '\r\n'
  );
}

export function formatDateTimeParts(value, { dateOnly = false } = {}) {
  const date = toValidDate(value);
  if (!date) return { date: EM_DASH, time: EM_DASH };

  const dateText = date.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
  const timeText = dateOnly
    ? 'End of day'
    : date.toLocaleTimeString('en-IN', {
        hour: 'numeric',
        minute: '2-digit',
      });

  return { date: dateText, time: timeText };
}

export function formatDateTime(value, options = {}) {
  const { date, time } = formatDateTimeParts(value, options);
  if (date === EM_DASH) return EM_DASH;
  if (time === EM_DASH) return date;
  return `${date}, ${time}`;
}

export function formatDistance(km) {
  const n = asNumber(km);
  if (n === null) return EM_DASH;
  return `${n.toLocaleString('en-IN', { maximumFractionDigits: 1 })} km`;
}

export function formatDuration(ms) {
  const numeric = Number(ms);
  if (!Number.isFinite(numeric)) return '';
  const totalMinutes = Math.max(0, Math.floor(numeric / 60000));
  if (totalMinutes < 1) return '<1m';
  const days = Math.floor(totalMinutes / 1440);
  const hours = Math.floor((totalMinutes % 1440) / 60);
  const minutes = totalMinutes % 60;

  if (days > 0) return hours > 0 ? `${days}d ${hours}h` : `${days}d`;
  if (hours > 0) return minutes > 0 ? `${hours}h ${minutes}m` : `${hours}h`;
  return `${minutes}m`;
}

export function relativeDeliveryHint(expectedAt, status, nowMs = Date.now()) {
  const normalized = normalizeComputedStatus(status);
  if (normalized !== 'DELAYED' && normalized !== 'ARRIVAL_DUE_SOON') return null;
  const expected = toValidDate(expectedAt);
  if (!expected) return null;
  const diffMs = expected.getTime() - nowMs;
  if (normalized === 'DELAYED') {
    return `Overdue by ${formatDuration(Math.abs(diffMs))}`;
  }
  return `Due in ${formatDuration(Math.max(0, diffMs))}`;
}

export function normalizePhoneHref(mobile) {
  const raw = asText(mobile);
  if (!raw) return null;
  const cleaned = raw.replace(/[^\d+]/g, '');
  const digits = cleaned.replace(/\D/g, '');
  if (digits.length < 3) return null;
  return cleaned;
}

export function tripTransitPath(id) {
  const n = Number(id);
  if (!Number.isInteger(n) || n <= 0) return null;
  return `/admin/trips/${n}/transit`;
}

export function formatDateKey(date = new Date()) {
  const d = date instanceof Date && !Number.isNaN(date.getTime()) ? date : new Date();
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}
