/**
 * InTransitMonitorService
 * ---------------------------------------------------------------------------
 * Read model behind the admin "Vehicles in transit" fleet monitor
 * (GET /api/admin/trips/in-transit).
 *
 * WHAT THIS SERVICE OWNS
 *   • The operational definition of a vehicle that is "in transit":
 *     a Trip whose status is DISPATCHED or IN_TRANSIT. Loading-stage trips are
 *     intentionally excluded until the vehicle has actually left.
 *   • The derived computedStatus:
 *         DELAYED           expectedDeliveryAt is in the past
 *         ARRIVAL_DUE_SOON  expectedDeliveryAt is within the next 6 hours
 *         IN_TRANSIT        every other active trip
 *   • Fleet summary counts, the filterable/paginated trip list, the dynamic
 *     route list, urgency-sorted needsAttention items and lightweight map data.
 *
 * NOTHING IS INVENTED HERE
 *   Every value is read from the Trip row or one of its real relations
 *   (Booking → Enquiry / Client / User, Client, User, Vehicle, Driver, EWayBill,
 *   TripDispatch). A missing relation becomes null, never a placeholder name or
 *   synthetic coordinate. Coordinate labels are not stored anywhere in this
 *   schema, so lastLocationLabel is honest: null unless a real label exists.
 */

const { prisma: defaultPrisma } = require('../config/prisma');
const { ValidationError } = require('../utils/AppError');

const ACTIVE_FLEET_STATUSES = Object.freeze(['DISPATCHED', 'IN_TRANSIT']);

const STATUS_FILTER_VALUES = Object.freeze([
  'all',
  'in_transit',
  'expected_today',
  'delayed',
]);

const LOCATION_FILTER_VALUES = Object.freeze(['all', 'live', 'unavailable']);

const ARRIVAL_DUE_SOON_WINDOW_MS = 6 * 60 * 60 * 1000; // next 6 hours
const LIVE_LOCATION_WINDOW_MS = 60 * 60 * 1000; // 60 minutes, matches tracking stale window

const IST_OFFSET_MS = (5 * 60 + 30) * 60 * 1000;
const DEFAULT_PAGE_SIZE = 10;
const MAX_PAGE_SIZE = 100;
const MAX_SEARCH_LENGTH = 120;

function text(value) {
  if (typeof value === 'string') {
    const trimmed = value.trim();
    return trimmed ? trimmed : null;
  }
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  return null;
}

function finiteNumber(value) {
  if (value === null || value === undefined || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function coordinate(value, min, max) {
  const n = finiteNumber(value);
  if (n === null || n < min || n > max) return null;
  return n;
}

function parseDate(value) {
  if (value === null || value === undefined || value === '') return null;
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value;
  }
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function iso(value) {
  const d = parseDate(value);
  return d ? d.toISOString() : null;
}

/**
 * A date-only value stored as UTC midnight (`new Date('YYYY-MM-DD')`) is a
 * calendar date, not an instant at 00:00. Treat it as valid through the end of
 * that day in India Standard Time (UTC+05:30) so a trip due today is not
 * reported as overdue at 00:01.
 */
function isUtcMidnight(date) {
  return (
    date.getUTCHours() === 0 &&
    date.getUTCMinutes() === 0 &&
    date.getUTCSeconds() === 0 &&
    date.getUTCMilliseconds() === 0
  );
}

function endOfDayIST(date) {
  return new Date(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate(), 18, 29, 59, 999)
  );
}

/** YYYY-MM-DD for an instant in Asia/Kolkata. */
function dateKeyIST(ms) {
  const shifted = new Date(ms + IST_OFFSET_MS);
  const y = shifted.getUTCFullYear();
  const m = String(shifted.getUTCMonth() + 1).padStart(2, '0');
  const d = String(shifted.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function isValidDateOnly(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  const probe = new Date(Date.UTC(y, m - 1, d));
  return (
    probe.getUTCFullYear() === y &&
    probe.getUTCMonth() === m - 1 &&
    probe.getUTCDate() === d
  );
}

function personName(user) {
  if (!user || typeof user !== 'object') return null;
  const name = [text(user.first_name), text(user.last_name)].filter(Boolean).join(' ');
  return name || text(user.name) || text(user.full_name);
}

function parseQuery(query = {}) {
  const raw = query && typeof query === 'object' ? query : {};

  const searchRaw = text(raw.search);
  const search = searchRaw ? searchRaw.slice(0, MAX_SEARCH_LENGTH) : '';
  const route = text(raw.route) || '';
  const expectedDateRaw = text(raw.expectedDate ?? raw.expected_date) || '';

  let expectedDate = '';
  if (expectedDateRaw) {
    if (!isValidDateOnly(expectedDateRaw)) {
      throw new ValidationError('expectedDate must be a valid date in YYYY-MM-DD format');
    }
    expectedDate = expectedDateRaw;
  }

  const statusRaw = (text(raw.status) || 'all').toLowerCase().replace(/-/g, '_');
  const status = statusRaw === 'arriving_soon' ? 'all' : statusRaw;
  if (!STATUS_FILTER_VALUES.includes(status)) {
    throw new ValidationError(
      `Invalid status "${raw.status}". Expected one of: ${STATUS_FILTER_VALUES.join(', ')}`
    );
  }

  const locationRaw = (text(raw.location ?? raw.hasLocation ?? raw.has_location) || 'all')
    .toLowerCase()
    .replace(/-/g, '_');
  const location = ['live', 'unavailable'].includes(locationRaw) ? locationRaw : 'all';
  if (locationRaw && locationRaw !== 'all' && !LOCATION_FILTER_VALUES.includes(locationRaw)) {
    throw new ValidationError(
      `Invalid location filter "${locationRaw}". Expected one of: live, unavailable`
    );
  }

  const parsePositiveInt = (value, fallback, name, max) => {
    if (value === undefined || value === null || value === '') return fallback;
    const n = Number(value);
    if (!Number.isInteger(n) || n < 1 || (max && n > max)) {
      throw new ValidationError(
        max ? `${name} must be an integer between 1 and ${max}` : `${name} must be a positive integer`
      );
    }
    return n;
  };

  const page = parsePositiveInt(raw.page, 1, 'page');
  const limit = parsePositiveInt(raw.limit, DEFAULT_PAGE_SIZE, 'limit', MAX_PAGE_SIZE);

  return { search, route, expectedDate, status, location, page, limit };
}

function resolveExpectedDelivery(trip) {
  const estimated = parseDate(trip.estimated_arrival_at);
  if (estimated) {
    return { at: estimated, dateOnly: false, source: 'estimated_arrival_at' };
  }

  const planned = parseDate(trip.expected_delivery_date);
  if (!planned) return null;

  if (isUtcMidnight(planned)) {
    return { at: endOfDayIST(planned), dateOnly: true, source: 'expected_delivery_date' };
  }
  return { at: planned, dateOnly: false, source: 'expected_delivery_date' };
}

function resolveCustomer(trip) {
  const booking = trip.booking || {};
  return (
    text(booking.enquiry?.customer_name) ||
    text(booking.client?.company_name) ||
    text(trip.client?.company_name) ||
    personName(booking.user) ||
    personName(trip.user) ||
    text(booking.customer_name) ||
    null
  );
}

function resolveOrigin(trip) {
  const booking = trip.booking || {};
  const enquiry = booking.enquiry || {};
  return (
    text(trip.pickup_city) ||
    text(trip.pickup_location) ||
    text(booking.pickup_city) ||
    text(booking.pickup_location) ||
    text(enquiry.pickup_location) ||
    null
  );
}

function resolveDestination(trip) {
  const booking = trip.booking || {};
  const enquiry = booking.enquiry || {};
  return (
    text(trip.drop_city) ||
    text(trip.drop_location) ||
    text(booking.drop_city) ||
    text(booking.drop_location) ||
    text(enquiry.drop_location) ||
    null
  );
}

function buildRouteLine(origin, destination) {
  if (origin && destination) return `${origin} → ${destination}`;
  return origin || destination || null;
}

function resolveVehicle(trip) {
  const booking = trip.booking || {};
  const vehicle = trip.vehicle || booking.vehicle || null;
  return {
    vehicleNumber:
      text(vehicle?.vehicle_number) || text(booking.truck_number_snapshot) || null,
    vehicleType:
      text(vehicle?.vehicle_type) || text(booking.vehicle_type_required) || null,
  };
}

function resolveDriver(trip) {
  const booking = trip.booking || {};
  const driver = trip.driver || booking.driver || null;
  return {
    driverName:
      text(driver?.driver_name) || text(booking.driver_name_snapshot) || null,
    driverMobile:
      text(driver?.mobile) || text(booking.mobile_snapshot) || null,
  };
}

function resolveLocation(trip, nowMs) {
  const lat = coordinate(trip.current_latitude, -90, 90);
  const lng = coordinate(trip.current_longitude, -180, 180);
  const updated = parseDate(trip.location_updated_at);
  const hasCoordinates = lat !== null && lng !== null;

  if (!hasCoordinates) {
    return {
      lat: null,
      lng: null,
      updatedAt: null,
      hasCoordinates: false,
      hasLiveLocation: false,
    };
  }

  const ageMs = updated ? nowMs - updated.getTime() : null;
  // A timestamp in the future by a small clock-skew margin still counts as recent;
  // anything older than the live window is last-known, not live.
  const hasLiveLocation =
    ageMs !== null && ageMs <= LIVE_LOCATION_WINDOW_MS && ageMs >= -5 * 60 * 1000;

  return {
    lat,
    lng,
    updatedAt: updated,
    hasCoordinates: true,
    hasLiveLocation,
  };
}

function buildRecord(trip, nowMs) {
  if (!trip || typeof trip !== 'object') return null;

  const expected = resolveExpectedDelivery(trip);
  const expectedMs = expected ? expected.at.getTime() : null;

  let computedStatus = 'IN_TRANSIT';
  if (expectedMs !== null && expectedMs < nowMs) {
    computedStatus = 'DELAYED';
  } else if (
    expectedMs !== null &&
    expectedMs - nowMs <= ARRIVAL_DUE_SOON_WINDOW_MS
  ) {
    computedStatus = 'ARRIVAL_DUE_SOON';
  }

  const todayKey = dateKeyIST(nowMs);
  const expectedKey = expectedMs !== null ? dateKeyIST(expectedMs) : null;
  const isExpectedToday = expectedKey !== null && expectedKey === todayKey;

  const booking = trip.booking || {};
  const enquiry = booking.enquiry || {};
  const client = trip.client || booking.client || null;
  const origin = resolveOrigin(trip);
  const destination = resolveDestination(trip);
  const routeLine = buildRouteLine(origin, destination);
  const vehicle = resolveVehicle(trip);
  const driver = resolveDriver(trip);
  const location = resolveLocation(trip, nowMs);

  const serialized = {
    id: Number.isInteger(trip.trip_id) ? trip.trip_id : null,
    tripNumber: text(trip.trip_number),
    bookingNumber:
      text(booking.booking_number) ||
      text(booking.booking_reference) ||
      text(booking.reference_code) ||
      null,
    customerName: resolveCustomer(trip),
    origin,
    destination,
    distanceKm:
      finiteNumber(trip.distance_km) ??
      finiteNumber(booking.estimated_distance_km) ??
      null,
    vehicleNumber: vehicle.vehicleNumber,
    vehicleType: vehicle.vehicleType,
    driverName: driver.driverName,
    driverMobile: driver.driverMobile,
    dispatchedAt:
      iso(trip.dispatched_at) || iso(trip.dispatch?.dispatched_at) || null,
    expectedDeliveryAt: expected ? expected.at.toISOString() : null,
    expectedDeliveryDateOnly: expected ? expected.dateOnly : false,
    computedStatus,
    lastLocationLat: location.lat,
    lastLocationLng: location.lng,
    lastLocationUpdatedAt: location.updatedAt
      ? location.updatedAt.toISOString()
      : null,
    lastLocationLabel: text(trip.last_location_label) || null,
    ewayBillExpiryDate: iso(trip.ewayBill?.expiry_at),
    // Extra read-only fields used by the fleet map. They come from the real
    // origin/destination coordinates stored on the Booking's Enquiry.
    originLat: coordinate(enquiry.pickup_latitude, -90, 90),
    originLng: coordinate(enquiry.pickup_longitude, -180, 180),
    destinationLat: coordinate(enquiry.drop_latitude, -90, 90),
    destinationLng: coordinate(enquiry.drop_longitude, -180, 180),
    tripStatus: text(trip.status),
    isExpectedToday,
    hasLiveLocation: location.hasLiveLocation,
    hasCoordinates: location.hasCoordinates,
  };

  // Free-text search index, lower-cased once.
  const searchText = [
    serialized.tripNumber,
    serialized.bookingNumber,
    serialized.customerName,
    serialized.origin,
    serialized.destination,
    routeLine,
    serialized.vehicleNumber,
    serialized.vehicleType,
    serialized.driverName,
    serialized.driverMobile,
    client?.company_name,
    text(enquiry.pickup_location),
    text(enquiry.drop_location),
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();

  return {
    serialized,
    nowMs,
    expectedMs,
    expectedKey,
    isExpectedToday,
    hasLiveLocation: location.hasLiveLocation,
    hasCoordinates: location.hasCoordinates,
    routeLine,
    searchText,
  };
}

function compareDispatchedDesc(a, b) {
  const aTime = a.serialized.dispatchedAt
    ? new Date(a.serialized.dispatchedAt).getTime()
    : null;
  const bTime = b.serialized.dispatchedAt
    ? new Date(b.serialized.dispatchedAt).getTime()
    : null;

  if (aTime !== null && bTime !== null && aTime !== bTime) return bTime - aTime;
  if (aTime === null && bTime !== null) return 1;
  if (aTime !== null && bTime === null) return -1;

  const aId = Number.isFinite(a.serialized.id) ? a.serialized.id : 0;
  const bId = Number.isFinite(b.serialized.id) ? b.serialized.id : 0;
  return bId - aId;
}

function compareAttention(a, b) {
  const rank = { DELAYED: 0, ARRIVAL_DUE_SOON: 1 };
  const aRank = rank[a.serialized.computedStatus] ?? 2;
  const bRank = rank[b.serialized.computedStatus] ?? 2;
  if (aRank !== bRank) return aRank - bRank;

  const aTime = a.expectedMs ?? Number.MAX_SAFE_INTEGER;
  const bTime = b.expectedMs ?? Number.MAX_SAFE_INTEGER;
  if (aTime !== bTime) return aTime - bTime; // most overdue first / soonest first

  const aId = Number.isFinite(a.serialized.id) ? a.serialized.id : 0;
  const bId = Number.isFinite(b.serialized.id) ? b.serialized.id : 0;
  return bId - aId;
}

const TRIP_INCLUDE = Object.freeze({
  booking: {
    select: {
      booking_id: true,
      booking_number: true,
      booking_reference: true,
      reference_code: true,
      estimated_distance_km: true,
      pickup_city: true,
      pickup_location: true,
      drop_city: true,
      drop_location: true,
      driver_name_snapshot: true,
      mobile_snapshot: true,
      truck_number_snapshot: true,
      vehicle_type_required: true,
      enquiry: {
        select: {
          customer_name: true,
          pickup_location: true,
          pickup_latitude: true,
          pickup_longitude: true,
          drop_location: true,
          drop_latitude: true,
          drop_longitude: true,
        },
      },
      client: { select: { company_name: true } },
      user: { select: { first_name: true, last_name: true } },
      driver: { select: { driver_name: true, mobile: true } },
      vehicle: { select: { vehicle_number: true, vehicle_type: true } },
    },
  },
  client: { select: { company_name: true } },
  user: { select: { first_name: true, last_name: true } },
  vehicle: { select: { vehicle_number: true, vehicle_type: true } },
  driver: { select: { driver_name: true, mobile: true } },
  ewayBill: { select: { expiry_at: true } },
  dispatch: { select: { dispatched_at: true } },
});

class InTransitMonitorService {
  constructor({ prisma = defaultPrisma, now = () => new Date() } = {}) {
    this.prisma = prisma;
    this.now = now;
  }

  async getMonitor(query = {}) {
    const filters = parseQuery(query);
    const nowDate = this.now();
    const nowMs = (nowDate instanceof Date ? nowDate : new Date(nowDate)).getTime();
    const safeNowMs = Number.isFinite(nowMs) ? nowMs : Date.now();

    let rawTrips = [];
    if (this.prisma?.trip?.findMany) {
      const result = await this.prisma.trip.findMany({
        where: { status: { in: [...ACTIVE_FLEET_STATUSES] } },
        include: TRIP_INCLUDE,
        orderBy: [{ dispatched_at: 'desc' }, { trip_id: 'desc' }],
      });
      rawTrips = Array.isArray(result) ? result : [];
    }

    const records = rawTrips
      .map((trip) => buildRecord(trip, safeNowMs))
      .filter(Boolean)
      .sort(compareDispatchedDesc);

    const summary = {
      inTransitCount: records.length,
      expectedTodayCount: records.filter((r) => r.isExpectedToday).length,
      delayedCount: records.filter(
        (r) => r.serialized.computedStatus === 'DELAYED'
      ).length,
      liveLocationCount: records.filter((r) => r.hasLiveLocation).length,
      unavailableLocationCount: 0,
    };
    summary.unavailableLocationCount =
      summary.inTransitCount - summary.liveLocationCount;

    const availableRoutes = Array.from(
      new Set(records.map((r) => r.routeLine).filter(Boolean))
    ).sort((a, b) => a.localeCompare(b));

    const needsAttention = records
      .filter((r) =>
        ['DELAYED', 'ARRIVAL_DUE_SOON'].includes(r.serialized.computedStatus)
      )
      .sort(compareAttention)
      .map((r) => r.serialized);

    // Filters apply to the table and the map, never to the fleet summary or
    // the attention queue (those describe the whole active fleet).
    let filtered = records;
    const searchNeedle = filters.search.toLowerCase();

    if (filters.status === 'in_transit') {
      filtered = filtered.filter(
        (r) => r.serialized.computedStatus === 'IN_TRANSIT'
      );
    } else if (filters.status === 'expected_today') {
      filtered = filtered.filter((r) => r.isExpectedToday);
    } else if (filters.status === 'delayed') {
      filtered = filtered.filter(
        (r) => r.serialized.computedStatus === 'DELAYED'
      );
    }

    if (filters.route) {
      const routeNeedle = filters.route.toLowerCase();
      filtered = filtered.filter(
        (r) => (r.routeLine || '').toLowerCase() === routeNeedle
      );
    }

    if (filters.expectedDate) {
      filtered = filtered.filter((r) => r.expectedKey === filters.expectedDate);
    }

    if (filters.location === 'live') {
      filtered = filtered.filter((r) => r.hasLiveLocation);
    } else if (filters.location === 'unavailable') {
      filtered = filtered.filter((r) => !r.hasLiveLocation);
    }

    if (searchNeedle) {
      filtered = filtered.filter((r) => r.searchText.includes(searchNeedle));
    }

    filtered = [...filtered].sort(compareDispatchedDesc);

    const total = filtered.length;
    const totalPages = Math.max(1, Math.ceil(total / filters.limit));
    const page = filters.page;
    const start = (page - 1) * filters.limit;
    const pageRecords = filtered.slice(start, start + filters.limit);

    const mapTrips = filtered.map(({ serialized: t, hasLiveLocation }) => ({
      id: t.id,
      tripNumber: t.tripNumber,
      vehicleNumber: t.vehicleNumber,
      driverName: t.driverName,
      origin: t.origin,
      destination: t.destination,
      originLat: t.originLat,
      originLng: t.originLng,
      destinationLat: t.destinationLat,
      destinationLng: t.destinationLng,
      lastLocationLat: t.lastLocationLat,
      lastLocationLng: t.lastLocationLng,
      lastLocationUpdatedAt: t.lastLocationUpdatedAt,
      lastLocationLabel: t.lastLocationLabel,
      expectedDeliveryAt: t.expectedDeliveryAt,
      computedStatus: t.computedStatus,
      hasLiveLocation,
    }));

    return {
      summary,
      trips: pageRecords.map((r) => r.serialized),
      pagination: {
        page,
        limit: filters.limit,
        total,
        totalPages,
        pages: totalPages,
      },
      availableRoutes,
      needsAttention,
      mapTrips,
    };
  }
}

module.exports = {
  InTransitMonitorService,
  ACTIVE_FLEET_STATUSES,
  ARRIVAL_DUE_SOON_WINDOW_MS,
  LIVE_LOCATION_WINDOW_MS,
  DEFAULT_PAGE_SIZE,
  MAX_PAGE_SIZE,
  STATUS_FILTER_VALUES,
  TRIP_INCLUDE,
};
