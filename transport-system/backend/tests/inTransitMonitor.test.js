/**
 * InTransitMonitorService unit tests (no database required).
 *
 * Locks down the fleet-monitor read model:
 *   • DISPATCHED + IN_TRANSIT is the active fleet
 *   • computedStatus precedence (DELAYED > ARRIVAL_DUE_SOON > IN_TRANSIT)
 *   • date-only expected delivery stays valid through the end of the IST day
 *   • summary counts, route list, attention ordering, map coordinates
 *   • every filter (search, route, expectedDate, status, location)
 *   • pagination and valuation
 *   • null-safety when relations/fields are missing
 */

const test = require('node:test');
const assert = require('node:assert/strict');

const {
  InTransitMonitorService,
  ACTIVE_FLEET_STATUSES,
} = require('../services/InTransitMonitorService');
const { ValidationError } = require('../utils/AppError');

const NOW = new Date('2026-12-17T10:00:00.000Z'); // 15:30 IST

function makeTrip(overrides = {}) {
  return {
    trip_id: 101,
    trip_number: 'BTBT-2026-0101',
    status: 'IN_TRANSIT',
    pickup_city: 'Begusarai',
    pickup_location: 'BIADA Industrial Area',
    drop_city: 'Patna',
    drop_location: 'Patna City',
    distance_km: 120,
    dispatched_at: new Date('2026-12-17T06:00:00.000Z'),
    expected_delivery_date: new Date('2026-12-17T00:00:00.000Z'),
    estimated_arrival_at: null,
    current_latitude: null,
    current_longitude: null,
    location_updated_at: null,
    booking: {
      booking_number: 'BTB-2026-0101',
      enquiry: {
        customer_name: 'Acme Logistics',
        pickup_latitude: 25.42,
        pickup_longitude: 86.12,
        drop_latitude: 25.59,
        drop_longitude: 85.13,
      },
      client: null,
      user: null,
      driver: null,
      vehicle: null,
    },
    client: null,
    user: null,
    vehicle: { vehicle_number: 'BR01AB1234', vehicle_type: 'TRUCK' },
    driver: { driver_name: 'Ramesh Kumar', mobile: '9876543210' },
    ewayBill: { expiry_at: new Date('2026-12-20T00:00:00.000Z') },
    dispatch: { dispatched_at: new Date('2026-12-17T06:00:00.000Z') },
    ...overrides,
  };
}

const TRIPS = [
  makeTrip(),
  makeTrip({
    trip_id: 102,
    trip_number: 'BTBT-2026-0102',
    booking: {
      booking_number: 'BTB-2026-0102',
      enquiry: null,
      client: { company_name: 'Patna Steel Works' },
      user: null,
      driver: null,
      vehicle: null,
    },
    pickup_city: 'Hajipur',
    drop_city: 'Muzaffarpur',
    dispatched_at: new Date('2026-12-17T05:00:00.000Z'),
    expected_delivery_date: null,
    estimated_arrival_at: new Date('2026-12-17T08:00:00.000Z'), // 2h overdue
    current_latitude: 25.69,
    current_longitude: 85.21,
    location_updated_at: new Date('2026-12-17T09:30:00.000Z'), // 30m ago
    driver: { driver_name: 'Suresh Yadav', mobile: '9123456789' },
    ewayBill: null,
    dispatch: null,
  }),
  makeTrip({
    trip_id: 103,
    trip_number: 'BTBT-2026-0103',
    booking: {
      booking_number: 'BTB-2026-0103',
      enquiry: {
        customer_name: null,
        pickup_latitude: null,
        pickup_longitude: null,
        drop_latitude: null,
        drop_longitude: null,
      },
      client: null,
      user: { first_name: 'Sita', last_name: 'Devi' },
      driver: null,
      vehicle: null,
    },
    pickup_city: 'Darbhanga',
    drop_city: 'Gaya',
    dispatched_at: new Date('2026-12-17T04:00:00.000Z'),
    expected_delivery_date: null,
    estimated_arrival_at: new Date('2026-12-17T14:00:00.000Z'), // 4h ahead
    current_latitude: 26.15,
    current_longitude: 85.9,
    location_updated_at: new Date('2026-12-17T07:00:00.000Z'), // 3h ago (stale)
    vehicle: null,
    driver: null,
    ewayBill: null,
    dispatch: null,
  }),
  makeTrip({
    trip_id: 104,
    trip_number: 'BTBT-2026-0104',
    status: 'DISPATCHED',
    pickup_city: 'Sasaram',
    drop_city: 'Ara',
    booking: null,
    client: null,
    user: null,
    vehicle: null,
    driver: null,
    dispatched_at: null,
    expected_delivery_date: new Date('2026-12-19T00:00:00.000Z'),
    estimated_arrival_at: null,
    current_latitude: null,
    current_longitude: null,
    location_updated_at: null,
    ewayBill: null,
    dispatch: { dispatched_at: new Date('2026-12-17T03:00:00.000Z') },
  }),
];

function makeService(rows = TRIPS, now = NOW) {
  const calls = [];
  const prisma = {
    trip: {
      findMany: async (args) => {
        calls.push(args);
        return typeof rows === 'function' ? rows(args) : rows;
      },
    },
  };
  return {
    service: new InTransitMonitorService({ prisma, now: () => now }),
    calls,
  };
}

test('queries only DISPATCHED and IN_TRANSIT trips with safe relations', async () => {
  const { service, calls } = makeService();
  await service.getMonitor();
  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0].where.status.in, [...ACTIVE_FLEET_STATUSES]);
  assert.deepEqual(calls[0].where.status.in, ['DISPATCHED', 'IN_TRANSIT']);
  assert.ok(calls[0].include.booking.select.enquiry.select.pickup_latitude);
  assert.ok(calls[0].include.ewayBill.select.expiry_at);
});

test('computes summary, statuses, dates, coordinates and pagination', async () => {
  const { service } = makeService();
  const result = await service.getMonitor();
  assert.deepEqual(result.summary, {
    inTransitCount: 4,
    expectedTodayCount: 3,
    delayedCount: 1,
    liveLocationCount: 1,
    unavailableLocationCount: 3,
  });

  const byId = Object.fromEntries(result.trips.map((t) => [t.id, t]));
  // 101 is due by end of 17 Dec IST — still valid at 15:30 IST, not delayed.
  assert.equal(byId[101].computedStatus, 'IN_TRANSIT');
  assert.equal(byId[101].isExpectedToday, true);
  assert.equal(byId[101].expectedDeliveryDateOnly, true);
  assert.equal(byId[101].expectedDeliveryAt, '2026-12-17T18:29:59.999Z');
  assert.equal(byId[101].customerName, 'Acme Logistics');
  assert.equal(byId[101].vehicleNumber, 'BR01AB1234');
  assert.equal(byId[101].driverMobile, '9876543210');
  assert.equal(byId[101].ewayBillExpiryDate, '2026-12-20T00:00:00.000Z');
  assert.equal(byId[101].originLat, 25.42);
  assert.equal(byId[101].destinationLng, 85.13);

  assert.equal(byId[102].computedStatus, 'DELAYED');
  assert.equal(byId[102].customerName, 'Patna Steel Works');
  assert.equal(byId[102].lastLocationLat, 25.69);
  assert.equal(byId[102].hasLiveLocation, true);

  assert.equal(byId[103].computedStatus, 'ARRIVAL_DUE_SOON');
  assert.equal(byId[103].customerName, 'Sita Devi');
  assert.equal(byId[103].hasLiveLocation, false);
  assert.equal(byId[103].lastLocationLat, 26.15);

  assert.equal(byId[104].computedStatus, 'IN_TRANSIT');
  assert.equal(byId[104].customerName, null);
  assert.equal(byId[104].bookingNumber, null);
  assert.equal(byId[104].vehicleNumber, null);
  assert.equal(byId[104].driverName, null);
  assert.equal(byId[104].dispatchedAt, '2026-12-17T03:00:00.000Z');

  assert.equal(result.pagination.total, 4);
  assert.equal(result.pagination.totalPages, 1);
});

test('needsAttention is urgency sorted: delayed first, then arriving soon', async () => {
  const { service } = makeService();
  const result = await service.getMonitor();
  assert.deepEqual(
    result.needsAttention.map((t) => [t.id, t.computedStatus]),
    [
      [102, 'DELAYED'],
      [103, 'ARRIVAL_DUE_SOON'],
    ]
  );
});

test('availableRoutes is the distinct sorted route list', async () => {
  const { service } = makeService();
  const result = await service.getMonitor();
  assert.deepEqual(result.availableRoutes, [
    'Begusarai → Patna',
    'Darbhanga → Gaya',
    'Hajipur → Muzaffarpur',
    'Sasaram → Ara',
  ]);
});

test('status filters partition the list correctly', async () => {
  const { service } = makeService();

  const delayed = await service.getMonitor({ status: 'delayed' });
  assert.deepEqual(delayed.trips.map((t) => t.id), [102]);
  assert.equal(delayed.pagination.total, 1);
  // Summary is fleet-wide, independent of the table filter.
  assert.equal(delayed.summary.inTransitCount, 4);

  const today = await service.getMonitor({ status: 'expected_today' });
  assert.deepEqual(
    today.trips.map((t) => t.id).sort(),
    [101, 102, 103]
  );

  const inTransit = await service.getMonitor({ status: 'in_transit' });
  assert.deepEqual(
    inTransit.trips.map((t) => t.id).sort(),
    [101, 104]
  );
});

test('search, route, expectedDate and location filters work', async () => {
  const { service } = makeService();

  const byDriver = await service.getMonitor({ search: 'ramesh' });
  assert.deepEqual(byDriver.trips.map((t) => t.id), [101]);

  const byBooking = await service.getMonitor({ search: 'btb-2026-0103' });
  assert.deepEqual(byBooking.trips.map((t) => t.id), [103]);

  const byRoute = await service.getMonitor({ route: 'Hajipur → Muzaffarpur' });
  assert.deepEqual(byRoute.trips.map((t) => t.id), [102]);

  const byDate = await service.getMonitor({ expectedDate: '2026-12-17' });
  assert.deepEqual(
    byDate.trips.map((t) => t.id).sort(),
    [101, 102, 103]
  );

  const byOtherDate = await service.getMonitor({ expectedDate: '2026-12-19' });
  assert.deepEqual(byOtherDate.trips.map((t) => t.id), [104]);

  const live = await service.getMonitor({ location: 'live' });
  assert.deepEqual(live.trips.map((t) => t.id), [102]);

  const unavailable = await service.getMonitor({ location: 'unavailable' });
  assert.deepEqual(
    unavailable.trips.map((t) => t.id).sort(),
    [101, 103, 104]
  );
});

test('pagination slices after filtering and reports the true filtered total', async () => {
  const { service } = makeService();
  const page1 = await service.getMonitor({ page: 1, limit: 2 });
  assert.equal(page1.pagination.total, 4);
  assert.equal(page1.pagination.totalPages, 2);
  assert.equal(page1.trips.length, 2);
  assert.deepEqual(page1.trips.map((t) => t.id), [101, 102]);

  const page2 = await service.getMonitor({ page: 2, limit: 2 });
  assert.deepEqual(page2.trips.map((t) => t.id), [103, 104]);

  const pastEnd = await service.getMonitor({ page: 9, limit: 2 });
  assert.deepEqual(pastEnd.trips, []);
  assert.equal(pastEnd.pagination.total, 4);
  assert.equal(pastEnd.mapTrips.length, 4);
});

test('mapTrips carries only real coordinates and identity fields', async () => {
  const { service } = makeService();
  const result = await service.getMonitor();
  const t101 = result.mapTrips.find((t) => t.id === 101);
  assert.equal(t101.originLat, 25.42);
  assert.equal(t101.destinationLat, 25.59);
  assert.equal(t101.lastLocationLat, null);

  const t102 = result.mapTrips.find((t) => t.id === 102);
  assert.equal(t102.lastLocationLat, 25.69);
  assert.equal(t102.lastLocationLng, 85.21);
  assert.equal(t102.hasLiveLocation, true);
});

test('empty/malformed Prisma results return an honest empty payload', async () => {
  const { service } = makeService(null);
  const result = await service.getMonitor();
  assert.deepEqual(result.summary, {
    inTransitCount: 0,
    expectedTodayCount: 0,
    delayedCount: 0,
    liveLocationCount: 0,
    unavailableLocationCount: 0,
  });
  assert.deepEqual(result.trips, []);
  assert.deepEqual(result.availableRoutes, []);
  assert.deepEqual(result.needsAttention, []);
  assert.deepEqual(result.mapTrips, []);
  assert.deepEqual(result.pagination, {
    page: 1,
    limit: 10,
    total: 0,
    totalPages: 1,
    pages: 1,
  });
});

test('invalid query parameters throw ValidationError', async () => {
  const { service } = makeService();
  const badCases = [
    { status: 'nope' },
    { expectedDate: '17-12-2026' },
    { expectedDate: '2026-02-31' },
    { page: '0' },
    { page: 'abc' },
    { limit: '0' },
    { limit: '101' },
    { location: 'somewhere' },
  ];
  for (const query of badCases) {
    await assert.rejects(
      () => service.getMonitor(query),
      (err) => err instanceof ValidationError,
      `expected ${JSON.stringify(query)} to be rejected`
    );
  }
});

test('missing/null trip rows are skipped without breaking the response', async () => {
  const { service } = makeService([null, makeTrip(), undefined, { trip_id: 999 }]);
  const result = await service.getMonitor();
  assert.equal(result.pagination.total, 2);
  assert.equal(result.summary.inTransitCount, 2);
  const incomplete = result.trips.find((t) => t.id === 999);
  assert.ok(incomplete);
  assert.equal(incomplete.customerName, null);
});
