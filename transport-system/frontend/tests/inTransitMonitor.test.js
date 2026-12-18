/**
 * Vehicles in Transit fleet monitor — pure helper tests.
 * ---------------------------------------------------------------------------
 * Locks down the contract between GET /api/admin/trips/in-transit and the
 * /admin/trips/in-transit UI:
 *   • malformed/missing payload fields never throw and never invent values
 *   • summary counts, routes, attention queue and map trips are sanitised
 *   • query parameters only send real, non-default filters
 *   • CSV export is Excel-safe (BOM is added by the page, formulas neutralised,
 *     quotes escaped, filtered rows preserved)
 *   • date-only expected delivery renders as End of day (not 00:00)
 *   • links always target the existing /admin/trips/:id/transit flow
 *
 * Run with: npm test (node --test tests/*.test.js)
 */

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

import {
  EM_DASH,
  asNumber,
  asText,
  buildInTransitCsv,
  buildMonitorQueryParams,
  formatDateTime,
  formatDateTimeParts,
  formatDistance,
  formatDuration,
  inTransitStatusLabel,
  normalizeComputedStatus,
  normalizePhoneHref,
  relativeDeliveryHint,
  sanitizeMonitorPayload,
  sanitizeSummary,
  sanitizeTrip,
  toValidDate,
  tripTransitPath,
} from '../src/utils/inTransitMonitor.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SRC = path.join(HERE, '..', 'src');
const read = (rel) => readFileSync(path.join(SRC, rel), 'utf8');

const BASE_TRIP = {
  id: 42,
  tripNumber: 'BTBT-2026-00042',
  bookingNumber: 'BK-2026-0042',
  customerName: 'Bihar Steel Works',
  origin: 'Begusarai',
  destination: 'Patna',
  distanceKm: 142.5,
  vehicleNumber: 'BR09AB1234',
  vehicleType: 'Tata 407',
  driverName: 'Suresh Kumar',
  driverMobile: '+91 98765 43210',
  dispatchedAt: '2026-12-17T04:00:00.000Z',
  expectedDeliveryAt: '2026-12-17T12:30:00.000Z',
  expectedDeliveryDateOnly: false,
  computedStatus: 'IN_TRANSIT',
  lastLocationLat: 25.42,
  lastLocationLng: 85.05,
  lastLocationUpdatedAt: '2026-12-17T05:30:00.000Z',
  lastLocationLabel: null,
  ewayBillExpiryDate: '2026-12-18T18:29:59.999Z',
  originLat: 25.4167,
  originLng: 86.1333,
  destinationLat: 25.5941,
  destinationLng: 85.1376,
  tripStatus: 'IN_TRANSIT',
  isExpectedToday: true,
  hasLiveLocation: true,
  hasCoordinates: true,
};

describe('scalar guards', () => {
  test('asText trims strings, rejects blanks and non-finite values', () => {
    assert.equal(asText('  Patna  '), 'Patna');
    assert.equal(asText('   '), null);
    assert.equal(asText(12), '12');
    assert.equal(asText(NaN), null);
    assert.equal(asText(undefined), null);
    assert.equal(asText({}), null);
  });

  test('asNumber accepts numeric strings, rejects NaN/blank/null', () => {
    assert.equal(asNumber('142.5'), 142.5);
    assert.equal(asNumber(0), 0);
    assert.equal(asNumber(''), null);
    assert.equal(asNumber(null), null);
    assert.equal(asNumber('abc'), null);
    assert.equal(asNumber(Infinity), null);
  });
});

describe('sanitizeTrip — null safety and real values', () => {
  test('keeps real trip values intact', () => {
    const trip = sanitizeTrip(BASE_TRIP);
    assert.equal(trip.id, 42);
    assert.equal(trip.tripNumber, 'BTBT-2026-00042');
    assert.equal(trip.origin, 'Begusarai');
    assert.equal(trip.destination, 'Patna');
    assert.equal(trip.distanceKm, 142.5);
    assert.equal(trip.computedStatus, 'IN_TRANSIT');
    assert.equal(trip.lastLocationLat, 25.42);
    assert.equal(trip.lastLocationLng, 85.05);
    assert.equal(trip.originLat, 25.4167);
    assert.equal(trip.destinationLng, 85.1376);
    assert.equal(trip.hasLiveLocation, true);
    assert.equal(trip.hasCoordinates, true);
    assert.equal(trip.expectedDeliveryDateOnly, false);
  });

  test('degrades missing customer/vehicle/driver/location fields to null', () => {
    const trip = sanitizeTrip({
      id: 7,
      tripNumber: 'BTBT-2026-00007',
      computedStatus: 'DELAYED',
    });
    assert.equal(trip.id, 7);
    assert.equal(trip.bookingNumber, null);
    assert.equal(trip.customerName, null);
    assert.equal(trip.origin, null);
    assert.equal(trip.vehicleNumber, null);
    assert.equal(trip.driverMobile, null);
    assert.equal(trip.distanceKm, null);
    assert.equal(trip.dispatchedAt, null);
    assert.equal(trip.expectedDeliveryAt, null);
    assert.equal(trip.ewayBillExpiryDate, null);
    assert.equal(trip.lastLocationLat, null);
    assert.equal(trip.lastLocationLng, null);
    assert.equal(trip.lastLocationUpdatedAt, null);
    assert.equal(trip.lastLocationLabel, null);
    assert.equal(trip.hasLiveLocation, false);
    assert.equal(trip.hasCoordinates, false);
  });

  test('rejects out-of-range coordinates instead of plotting them', () => {
    const trip = sanitizeTrip({
      ...BASE_TRIP,
      lastLocationLat: 123,
      lastLocationLng: 85,
      originLat: 'not-a-number',
      originLng: 86,
    });
    assert.equal(trip.lastLocationLat, null);
    assert.equal(trip.lastLocationLng, 85);
    // Partial coordinate pair is not usable as a point.
    assert.equal(trip.originLat, null);
    assert.equal(trip.originLng, 86);
  });

  test('snake_case payloads and camelCase payloads produce the same shape', () => {
    const camel = sanitizeTrip(BASE_TRIP);
    const snake = sanitizeTrip({
      trip_id: 42,
      trip_number: 'BTBT-2026-00042',
      booking_number: 'BK-2026-0042',
      customer_name: 'Bihar Steel Works',
      origin: 'Begusarai',
      destination: 'Patna',
      distance_km: 142.5,
      vehicle_number: 'BR09AB1234',
      vehicle_type: 'Tata 407',
      driver_name: 'Suresh Kumar',
      driver_mobile: '+91 98765 43210',
      dispatched_at: '2026-12-17T04:00:00.000Z',
      expected_delivery_at: '2026-12-17T12:30:00.000Z',
      expected_delivery_date_only: false,
      computed_status: 'IN_TRANSIT',
      last_location_lat: 25.42,
      last_location_lng: 85.05,
      last_location_updated_at: '2026-12-17T05:30:00.000Z',
      last_location_label: null,
      eway_bill_expiry_date: '2026-12-18T18:29:59.999Z',
      origin_lat: 25.4167,
      origin_lng: 86.1333,
      destination_lat: 25.5941,
      destination_lng: 85.1376,
      trip_status: 'IN_TRANSIT',
      is_expected_today: true,
      has_live_location: true,
    });
    assert.deepEqual(snake, camel);
  });

  test('unknown statuses fall back to IN_TRANSIT rather than crashing', () => {
    assert.equal(normalizeComputedStatus('delayed'), 'DELAYED');
    assert.equal(normalizeComputedStatus('arrival-due-soon'), 'ARRIVAL_DUE_SOON');
    assert.equal(normalizeComputedStatus('WAITING'), 'IN_TRANSIT');
    assert.equal(normalizeComputedStatus(null), 'IN_TRANSIT');
    assert.equal(inTransitStatusLabel('IN_TRANSIT'), 'In Transit');
    assert.equal(inTransitStatusLabel('DELAYED'), 'Delayed');
    assert.equal(inTransitStatusLabel('ARRIVAL_DUE_SOON'), 'Arriving Soon');
  });
});

describe('sanitizeMonitorPayload — malformed responses never crash the page', () => {
  test('null/undefined/array/scalar payloads become an honest empty monitor', () => {
    for (const raw of [null, undefined, [], 'oops', 42]) {
      const payload = sanitizeMonitorPayload(raw);
      assert.deepEqual(payload.summary, {
        inTransitCount: 0,
        expectedTodayCount: 0,
        delayedCount: 0,
        liveLocationCount: 0,
        unavailableLocationCount: 0,
      });
      assert.deepEqual(payload.trips, []);
      assert.deepEqual(payload.availableRoutes, []);
      assert.deepEqual(payload.needsAttention, []);
      assert.deepEqual(payload.mapTrips, []);
      assert.equal(payload.pagination.total, 0);
      assert.equal(payload.pagination.totalPages, 1);
    }
  });

  test('malformed nested arrays are filtered instead of crashing', () => {
    const payload = sanitizeMonitorPayload({
      summary: 'nope',
      trips: [BASE_TRIP, null, 'bad', [], { id: 9 }],
      availableRoutes: ['Begusarai → Patna', null, '  ', 'Begusarai → Patna'],
      needsAttention: [BASE_TRIP, null],
      mapTrips: 'bad',
      pagination: { page: -2, limit: 0, total: 'abc' },
    });
    assert.equal(payload.trips.length, 2);
    assert.equal(payload.trips[1].id, 9);
    assert.deepEqual(payload.availableRoutes, ['Begusarai → Patna']);
    assert.equal(payload.needsAttention.length, 1);
    // mapTrips malformed -> derived from trips (real coordinate data only)
    assert.equal(payload.mapTrips.length, 2);
    assert.equal(payload.mapTrips[0].id, 42);
    assert.equal(payload.mapTrips[0].hasCoordinates, true);
    assert.equal(payload.mapTrips[1].hasCoordinates, false);
    assert.equal(payload.pagination.page, 1);
    assert.equal(payload.pagination.limit, 10);
    assert.equal(payload.pagination.total, 2);
    assert.equal(payload.pagination.totalPages, 1);
  });

  test('unwraps a nested data envelope and derives routes when missing', () => {
    const payload = sanitizeMonitorPayload({
      success: true,
      data: {
        summary: { in_transit_count: 1, expected_today_count: 1, delayed_count: 0, live_location_count: 1 },
        trips: [BASE_TRIP],
        pagination: { page: 1, limit: 10, total: 1, totalPages: 1 },
      },
    });
    assert.equal(payload.summary.inTransitCount, 1);
    assert.equal(payload.summary.unavailableLocationCount, 0);
    assert.equal(payload.trips.length, 1);
    assert.deepEqual(payload.availableRoutes, ['Begusarai → Patna']);
  });

  test('mapTrips from the server carries only trips with real map data', () => {
    const payload = sanitizeMonitorPayload({
      trips: [BASE_TRIP],
      mapTrips: [
        {
          id: 42,
          tripNumber: 'BTBT-2026-00042',
          vehicleNumber: 'BR09AB1234',
          origin: 'Begusarai',
          destination: 'Patna',
          originLat: 25.4167,
          originLng: 86.1333,
          destinationLat: 25.5941,
          destinationLng: 85.1376,
          lastLocationLat: null,
          lastLocationLng: null,
          computedStatus: 'IN_TRANSIT',
          hasLiveLocation: false,
        },
        { id: 43, originLat: null, originLng: null, destinationLat: null, destinationLng: null },
      ],
    });
    assert.equal(payload.mapTrips.length, 2);
    assert.equal(payload.mapTrips[0].hasCoordinates, true);
    assert.equal(payload.mapTrips[1].hasCoordinates, false);
  });

  test('summary derives unavailable count and clamps negative/garbage counts', () => {
    const summary = sanitizeSummary({
      inTransitCount: 5,
      expectedTodayCount: -2,
      delayedCount: '3',
      liveLocationCount: 2,
      unavailableLocationCount: 'NaN',
    });
    assert.deepEqual(summary, {
      inTransitCount: 5,
      expectedTodayCount: 0,
      delayedCount: 3,
      liveLocationCount: 2,
      unavailableLocationCount: 3,
    });
  });
});

describe('filters, query params and URLs', () => {
  test('buildMonitorQueryParams omits defaults and keeps real filters', () => {
    assert.deepEqual(
      buildMonitorQueryParams({
        search: '  BR09  ',
        route: 'Begusarai → Patna',
        expectedDate: '2026-12-17',
        status: 'delayed',
        location: 'live',
        page: 2,
        limit: 10,
      }),
      {
        search: 'BR09',
        route: 'Begusarai → Patna',
        expectedDate: '2026-12-17',
        status: 'delayed',
        location: 'live',
        page: 2,
        limit: 10,
      }
    );

    assert.deepEqual(buildMonitorQueryParams({ status: 'all', location: 'all' }), {
      page: 1,
      limit: 10,
    });
  });

  test('tripTransitPath only produces real positive trip ids', () => {
    assert.equal(tripTransitPath(42), '/admin/trips/42/transit');
    assert.equal(tripTransitPath('42'), '/admin/trips/42/transit');
    assert.equal(tripTransitPath(0), null);
    assert.equal(tripTransitPath('abc'), null);
    assert.equal(tripTransitPath(null), null);
  });

  test('normalizePhoneHref returns a dialable tel target or null', () => {
    assert.equal(normalizePhoneHref('+91 98765 43210'), '+919876543210');
    assert.equal(normalizePhoneHref('9876543210'), '9876543210');
    assert.equal(normalizePhoneHref('---'), null);
    assert.equal(normalizePhoneHref(''), null);
    assert.equal(normalizePhoneHref(null), null);
  });
});

describe('formatting helpers', () => {
  test('date-only expected delivery is rendered as End of day, not 00:00', () => {
    const parts = formatDateTimeParts('2026-12-17T18:29:59.999Z', { dateOnly: true });
    assert.equal(parts.time, 'End of day');
    assert.match(parts.date, /2026/);
    assert.match(formatDateTime('2026-12-17T18:29:59.999Z', { dateOnly: true }), /End of day/);
  });

  test('missing/invalid dates render an em dash', () => {
    assert.deepEqual(formatDateTimeParts(null), { date: EM_DASH, time: EM_DASH });
    assert.deepEqual(formatDateTimeParts('not-a-date'), { date: EM_DASH, time: EM_DASH });
    assert.equal(formatDateTime(undefined), EM_DASH);
    assert.equal(toValidDate(''), null);
    assert.equal(toValidDate('not-a-date'), null);
  });

  test('distance, duration and relative hints are human readable', () => {
    assert.equal(formatDistance(142.5), '142.5 km');
    assert.equal(formatDistance(null), EM_DASH);
    assert.equal(formatDuration(90 * 60 * 1000), '1h 30m');
    assert.equal(formatDuration(2 * 24 * 60 * 60 * 1000 + 3 * 60 * 60 * 1000), '2d 3h');
    assert.equal(formatDuration(20 * 1000), '<1m');
    const now = Date.parse('2026-12-17T12:00:00.000Z');
    assert.equal(
      relativeDeliveryHint('2026-12-17T14:15:00.000Z', 'DELAYED', now),
      'Overdue by 2h 15m'
    );
    assert.equal(
      relativeDeliveryHint('2026-12-17T14:15:00.000Z', 'ARRIVAL_DUE_SOON', now),
      'Due in 2h 15m'
    );
    assert.equal(relativeDeliveryHint('2026-12-17T14:15:00.000Z', 'IN_TRANSIT', now), null);
  });
});

describe('CSV export — Excel-safe and real rows only', () => {
  test('builds a header plus one row per real trip', () => {
    const csv = buildInTransitCsv([BASE_TRIP]);
    const lines = csv.split('\r\n');
    assert.equal(lines.length, 2);
    assert.match(lines[0], /^Trip Number,Booking Number,Customer,Origin,Destination/);
    // A leading "+" is an Excel formula trigger, so the phone cell is guarded
    // with an apostrophe to preserve it as text.
    assert.match(lines[1], /^BTBT-2026-00042,BK-2026-0042,Bihar Steel Works,Begusarai,Patna,142\.5,BR09AB1234,Tata 407,Suresh Kumar,'\+91 98765 43210/);
    assert.match(lines[1], /In Transit/);
  });

  test('escapes quotes/commas/newlines and neutralises formula injection', () => {
    const csv = buildInTransitCsv([
      {
        ...BASE_TRIP,
        customerName: '=HYPERLINK("http://evil.example","x")',
        origin: '+Patna',
        destination: '-Delhi',
        driverName: '@SUM(A1:A2)',
        lastLocationLabel: 'Near "Zero Mile",\nPatna',
      },
    ]);
    assert.ok(csv.includes(`"'=HYPERLINK(""http://evil.example"",""x"")"`));
    assert.ok(csv.includes(`'+Patna`));
    assert.ok(csv.includes(`'-Delhi`));
    assert.ok(csv.includes(`'@SUM(A1:A2)`));
    assert.ok(csv.includes(`"Near ""Zero Mile"",`));
    // Negative finite coordinates stay numeric, not stringified with an apostrophe.
    const negative = buildInTransitCsv([
      { ...BASE_TRIP, lastLocationLat: -25.5, lastLocationLng: -85.25 },
    ]);
    assert.ok(negative.includes(',-25.5,-85.25,'));
  });

  test('empty/malformed row lists only emit the header', () => {
    assert.equal(buildInTransitCsv([]).split('\r\n').length, 1);
    assert.equal(buildInTransitCsv(null).split('\r\n').length, 1);
    assert.equal(
      buildInTransitCsv([null, 'bad', 42]).split('\r\n').length,
      1
    );
  });
});

describe('frontend wiring — page, routes, API and navigation', () => {
  const app = read('App.jsx');
  const page = read('pages/AdminInTransit.jsx');
  const api = read('services/api.js');
  const utils = read('utils/inTransitMonitor.js');

  test('API client exposes GET /admin/trips/in-transit with params', () => {
    assert.match(api, /getInTransitTrips: \(params\) => api\.get\('\/admin\/trips\/in-transit', \{ params \}\)/);
  });

  test('canonical route is declared BEFORE /admin/trips/:tripId', () => {
    const canonical = app.indexOf('path="/admin/trips/in-transit"');
    const tripDetail = app.indexOf('path="/admin/trips/:tripId"');
    assert.ok(canonical > -1, 'canonical in-transit route must exist');
    assert.ok(tripDetail > -1, 'trip detail route must exist');
    assert.ok(canonical < tripDetail, 'in-transit must be declared before :tripId');
    assert.match(app, /<AdminInTransit \/>/);
  });

  test('legacy /admin/bookings/in-transit redirects and preserves the query string', () => {
    assert.match(app, /function LegacyInTransitRedirect\(\)/);
    assert.match(app, /path="\/admin\/bookings\/in-transit"/);
    assert.match(app, /\/admin\/trips\/in-transit\$\{location\.search\}/);
    // Redirect stays behind ProtectedRoute.
    const legacyRoute = app.slice(
      app.indexOf('path="/admin/bookings/in-transit"'),
      app.indexOf('path="/admin/bookings/delivered"')
    );
    assert.match(legacyRoute, /<ProtectedRoute>/);
  });

  test('navigation and dashboard links point at the canonical route', () => {
    const nav = read('components/admin-premium/layout/adminNavigation.js');
    assert.match(nav, /path: '\/admin\/trips\/in-transit'/);
    assert.ok(!nav.includes('/admin/bookings/in-transit'));
    const orders = read('pages/AdminOrders.jsx');
    assert.ok(!orders.includes('/admin/bookings/in-transit'));
    assert.match(orders, /navigate\('\/admin\/trips\/in-transit'\)/);
    const overview = read('components/admin-premium/financials/OverviewTab.jsx');
    assert.ok(!overview.includes('/admin/bookings/in-transit'));
    assert.match(overview, /navigate\('\/admin\/trips\/in-transit'\)/);
  });

  test('page implements the required monitor affordances and never fabricates data', () => {
    assert.match(page, /AdminShell[\s\S]*?navItems=\{DEFAULT_NAV_ITEMS\}[\s\S]*?activeKey="live-tracking"[\s\S]*?fullBleed/);
    assert.match(page, /Operations/);
    assert.match(page, /Trips/);
    assert.match(page, /In transit/);
    assert.match(page, /Vehicles in transit/);
    assert.match(page, /Live Tracking/);
    assert.match(page, /Monitor active trips, current vehicles, drivers, and expected arrivals\./);
    assert.match(page, /Export list/);
    assert.match(page, /to="\/admin\/orders\/create"/);
    for (const label of [
      'In transit now',
      'Expected today',
      'Delayed',
      'Trips with live location',
      'Active trips',
      'All routes',
      'Expected date',
      'Clear filters',
      'Trip / Customer',
      'Route',
      'Current Vehicle / Driver',
      'Dispatched',
      'Expected Delivery',
      'Status',
      'Open trip',
      'Live fleet map',
      'Needs attention',
      'All clear',
      'Awaiting live GPS pings',
    ]) {
      assert.ok(page.includes(label), `page must render "${label}"`);
    }
    assert.match(page, /getInTransitTrips/);
    assert.match(page, /buildInTransitCsv/);
    assert.match(page, /sanitizeMonitorPayload/);
    assert.match(page, /tripTransitPath/);
    assert.match(page, /GoogleMap/);
    assert.match(page, /MarkerF/);
    assert.match(page, /PolylineF/);
    assert.ok(!page.includes('northstar'), 'must not include the excluded northstar shell');
    assert.ok(!page.includes('Akhil Kumar'), 'must not include dummy operator identity');
    assert.ok(!page.includes('Northstar Logistics'), 'must not include dummy company');
    // Real path used for trip navigation: /admin/trips/:id/transit.
    assert.match(utils, /\/admin\/trips\/\$\{n\}\/transit/);
  });
});
