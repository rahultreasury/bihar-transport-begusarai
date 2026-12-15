/**
 * connectedPairedFleet.test.js
 * ---------------------------------------------------------------------------
 * Unit tests for `searchConnectedPairedFleet` — the endpoint that powers the
 * Vehicle Hire workspace dropdowns.
 *
 * Uses an in-memory fake Prisma. NO database reads or writes, and no invented
 * production records: every row below exists only inside this test process.
 */

const { test, describe } = require('node:test');
const assert = require('node:assert');

require('../config/prisma');
delete process.env.WHATSAPP_API_TOKEN;
delete process.env.WHATSAPP_ACCESS_TOKEN;

const VehicleHireQuoteService = require('../services/VehicleHireQuoteService');

/* ── Generic in-memory matcher (same subset used by the service) ────────── */
function matchValue(actual, expected) {
  if (expected === null || typeof expected !== 'object') return actual === expected;
  if (expected instanceof Date) return actual instanceof Date && actual.getTime() === expected.getTime();
  if ('in' in expected) return expected.in.includes(actual);
  if ('notIn' in expected) return !expected.notIn.includes(actual);
  if ('not' in expected) {
    const inner = expected.not;
    if (inner && typeof inner === 'object' && 'in' in inner) return !inner.in.includes(actual);
    return actual !== inner;
  }
  if ('contains' in expected) {
    const hay = String(actual ?? '');
    return expected.mode === 'insensitive'
      ? hay.toLowerCase().includes(String(expected.contains).toLowerCase())
      : hay.includes(String(expected.contains));
  }
  return actual === expected;
}

function matchRow(row, where = {}) {
  for (const [key, cond] of Object.entries(where)) {
    if (key === 'AND') {
      if (!cond.every((c) => matchRow(row, c))) return false;
      continue;
    }
    if (key === 'OR') {
      if (!cond.some((c) => matchRow(row, c))) return false;
      continue;
    }
    if (!matchValue(row[key], cond)) return false;
  }
  return true;
}

function applyOrder(rows, orderBy) {
  if (!orderBy) return rows;
  const [field, dir] = Object.entries(orderBy)[0] || [];
  if (!field) return rows;
  return [...rows].sort((a, b) => {
    const av = a[field];
    const bv = b[field];
    const cmp = av < bv ? -1 : av > bv ? 1 : 0;
    return dir === 'desc' ? -cmp : cmp;
  });
}

/* ── Fake Prisma covering every delegate the service touches ────────────── */
function createFakePrisma(seed = {}) {
  const vehicles = seed.vehicles || [];
  const drivers = seed.drivers || [];
  const owners = new Map((seed.owners || []).map((o) => [o.owner_id, o]));
  const trips = seed.trips || [];
  const hires = seed.vehicleHires || [];
  const bookings = seed.bookings || [];
  const requests = seed.transportRequests || [];
  const assignments = seed.vehicleAssignments || [];

  return {
    transportVehicle: {
      findMany: async ({ where, orderBy, include } = {}) => {
        let rows = vehicles.filter((v) => matchRow(v, where || {}));
        rows = applyOrder(rows, orderBy);
        return rows.map((v) => {
          const out = { ...v };
          if (include?.driver) out.driver = drivers.find((d) => d.driver_id === v.driver_id) || null;
          if (include?.owner) out.owner = owners.get(v.owner_id) || null;
          return out;
        });
      },
    },
    driver: {
      findMany: async ({ where, orderBy, include } = {}) => {
        let rows = drivers.filter((d) => matchRow(d, where || {}));
        rows = applyOrder(rows, orderBy);
        return rows.map((d) => {
          const out = { ...d };
          if (include?.currentVehicle) {
            out.currentVehicle = vehicles.find((v) => v.vehicle_id === d.current_vehicle_id) || null;
          }
          if (include?.transportOwner) {
            out.transportOwner = owners.get(d.transport_owner_id) || null;
          }
          return out;
        });
      },
    },
    vehicleOwner: {
      findMany: async ({ orderBy } = {}) => applyOrder([...owners.values()], orderBy),
    },
    vehicleAssignment: {
      findMany: async ({ where } = {}) => assignments.filter((a) => matchRow(a, where || {})),
    },
    trip: {
      findUnique: async ({ where }) => trips.find((t) => t.trip_id === where.trip_id) || null,
      findMany: async ({ where } = {}) => trips.filter((t) => matchRow(t, where || {})),
    },
    vehicleHire: {
      findMany: async ({ where } = {}) => hires.filter((h) => matchRow(h, where || {})),
    },
    booking: {
      findMany: async ({ where } = {}) => bookings.filter((b) => matchRow(b, where || {})),
    },
    transportRequest: {
      findMany: async ({ where } = {}) => requests.filter((r) => matchRow(r, where || {})),
    },
  };
}

const OWNER = {
  owner_id: 99,
  owner_name: 'Test Owner',
  mobile: '+919999999999',
  gst_number: '10AAAA0000A1Z5',
};

function vehicle(overrides = {}) {
  return {
    vehicle_id: 1,
    vehicle_number: 'BR80AY6201',
    vehicle_type: 'TRUCK',
    vehicle_name: '17 ft Truck',
    body_type: '17 ft',
    capacity_kg: null,
    is_available: true,
    current_status: 'available',
    driver_id: null,
    owner_id: 99,
    ...overrides,
  };
}

function driver(overrides = {}) {
  return {
    driver_id: 10,
    driver_name: 'Ramesh Yadav',
    mobile: '+919800000010',
    license_number: 'LIC-10',
    is_available: true,
    status: 'available',
    current_vehicle_id: null,
    transport_owner_id: 99,
    ...overrides,
  };
}

async function search(seed, args = {}) {
  const svc = new VehicleHireQuoteService({ prisma: createFakePrisma({ owners: [OWNER], ...seed }) });
  return svc.searchConnectedPairedFleet(args);
}

describe('searchConnectedPairedFleet — real paired fleet for the workspace', () => {
  test('reverse FK (driver.current_vehicle_id) pairs an otherwise unlinked vehicle', async () => {
    const result = await search({
      vehicles: [vehicle()],
      drivers: [driver({ current_vehicle_id: 1 })],
    });

    assert.strictEqual(result.pairedUnits.length, 1);
    assert.deepStrictEqual(
      {
        vehicleId: result.pairedUnits[0].vehicleId,
        driverId: result.pairedUnits[0].driverId,
        ownerId: result.pairedUnits[0].ownerId,
        status: result.pairedUnits[0].status,
      },
      { vehicleId: 1, driverId: 10, ownerId: 99, status: 'READY_FOR_DISPATCH' }
    );
    assert.strictEqual(result.vehicles.length, 1);
    assert.strictEqual(result.drivers.length, 1);
    assert.strictEqual(result.owners.length, 1);
    assert.strictEqual(result.owners[0].readyPairCount, 1);
  });

  test('forward FK (transport_vehicles.driver_id) pairs in the other direction', async () => {
    const result = await search({
      vehicles: [vehicle({ driver_id: 10 })],
      drivers: [driver()],
    });

    assert.strictEqual(result.pairedUnits.length, 1);
    assert.strictEqual(result.pairedUnits[0].vehicleNumber, 'BR80AY6201');
    assert.strictEqual(result.pairedUnits[0].driverName, 'Ramesh Yadav');
    assert.strictEqual(result.pairedUnits[0].driverPhone, '+919800000010');
    assert.strictEqual(result.pairedUnits[0].driverLicense, 'LIC-10');
    assert.strictEqual(result.pairedUnits[0].ownerName, 'Test Owner');
    assert.strictEqual(result.pairedUnits[0].ownerGst, '10AAAA0000A1Z5');
  });

  test('a stale forward FK is never silently reassigned to another driver', async () => {
    const result = await search({
      vehicles: [vehicle({ driver_id: 9999 })],
      drivers: [driver()],
    });

    assert.strictEqual(result.pairedUnits.length, 0);
    assert.strictEqual(result.vehicles.length, 0);
    assert.strictEqual(result.drivers.length, 0);
  });

  test('owner-level fallback pairs ONLY when the owner has exactly one vehicle and one driver', async () => {
    const unique = await search({
      vehicles: [vehicle()],
      drivers: [driver()],
    });
    assert.strictEqual(unique.pairedUnits.length, 1);

    const ambiguous = await search({
      vehicles: [
        vehicle({ vehicle_id: 1, vehicle_number: 'BR80AY6201' }),
        vehicle({ vehicle_id: 2, vehicle_number: 'BR80AY6202' }),
      ],
      drivers: [driver()],
    });
    assert.strictEqual(ambiguous.pairedUnits.length, 0);
  });

  test('excludes busy vehicles/drivers on other active trips, but not PENDING rows', async () => {
    const result = await search({
      vehicles: [
        vehicle({ vehicle_id: 1, vehicle_number: 'BR80AY6201' }),
        vehicle({ vehicle_id: 2, vehicle_number: 'BR80AY6202' }),
      ],
      drivers: [
        driver({ driver_id: 10, current_vehicle_id: 1 }),
        driver({ driver_id: 11, driver_name: 'Suresh Kumar', current_vehicle_id: 2 }),
      ],
      trips: [
        // Live commitment: blocks vehicle 1 + driver 10.
        { trip_id: 501, vehicle_id: 1, driver_id: 10, status: 'IN_TRANSIT' },
        // Quote-stage row must NOT block vehicle 2 + driver 11.
        { trip_id: 502, vehicle_id: 2, driver_id: 11, status: 'PENDING' },
      ],
    });

    assert.deepStrictEqual(result.pairedUnits.map((p) => p.vehicleId), [2]);
    assert.strictEqual(result.pairedUnits[0].driverId, 11);
  });

  test('excludes COMPLETED bookings/hires and includes live ones', async () => {
    const result = await search({
      vehicles: [
        vehicle({ vehicle_id: 1, vehicle_number: 'BR80AY6201' }),
        vehicle({ vehicle_id: 2, vehicle_number: 'BR80AY6202' }),
      ],
      drivers: [
        driver({ driver_id: 10, current_vehicle_id: 1 }),
        driver({ driver_id: 11, driver_name: 'Suresh Kumar', current_vehicle_id: 2 }),
      ],
      bookings: [
        { booking_id: 900, vehicle_id: 1, driver_id: 10, status: 'COMPLETED' },
        { booking_id: 901, vehicle_id: 2, driver_id: 11, status: 'confirmed' },
      ],
    });

    assert.deepStrictEqual(result.pairedUnits.map((p) => p.vehicleId), [1]);
  });

  test('current trip is excluded from its own busy-set (including booking/request aliases)', async () => {
    const trips = [{
      trip_id: 1338,
      vehicle_id: 1,
      driver_id: 10,
      booking_id: 700,
      booking: { booking_id: 700, booking_reference: 'BTB-2026-01338', reference_code: 'BTB-2026-01338' },
      status: 'IN_TRANSIT',
    }];
    const vehicles = [vehicle({ vehicle_id: 1 })];
    const drivers = [driver({ driver_id: 10, current_vehicle_id: 1 })];

    const withTrip = await search({
      vehicles,
      drivers,
      trips,
      bookings: [{ booking_id: 700, vehicle_id: 1, driver_id: 10, status: 'confirmed' }],
      transportRequests: [{
        id: 5,
        referenceCode: 'BTB-2026-01338',
        assignedVehicleId: 1,
        assignedDriverId: 10,
        status: 'VEHICLE_ASSIGNED',
      }],
    }, { tripId: 1338 });
    assert.strictEqual(withTrip.pairedUnits.length, 1);

    const withoutTrip = await search({
      vehicles,
      drivers,
      trips,
      bookings: [{ booking_id: 700, vehicle_id: 1, driver_id: 10, status: 'confirmed' }],
    });
    assert.strictEqual(withoutTrip.pairedUnits.length, 0);
  });

  test('filters by owner and searches vehicle / driver / owner fields', async () => {
    const secondOwner = {
      owner_id: 100,
      owner_name: 'Second Owner',
      mobile: '+918888888888',
      gst_number: '10BBBB0000B1Z5',
    };
    const svc = new VehicleHireQuoteService({
      prisma: createFakePrisma({
        owners: [OWNER, secondOwner],
        vehicles: [
          vehicle({ vehicle_id: 1, vehicle_number: 'BR80AY6201' }),
          vehicle({ vehicle_id: 2, vehicle_number: 'BR20QQ1111', owner_id: 100 }),
        ],
        drivers: [
          driver({ driver_id: 10, current_vehicle_id: 1 }),
          driver({ driver_id: 11, driver_name: 'Suresh Kumar', current_vehicle_id: 2, transport_owner_id: 100 }),
        ],
      }),
    });

    const all = await svc.searchConnectedPairedFleet({});
    assert.strictEqual(all.pairedUnits.length, 2);

    const byOwner = await svc.searchConnectedPairedFleet({ ownerId: 100 });
    assert.deepStrictEqual(byOwner.pairedUnits.map((p) => p.driverName), ['Suresh Kumar']);

    const byVehicle = await svc.searchConnectedPairedFleet({ q: 'BR80' });
    assert.deepStrictEqual(byVehicle.pairedUnits.map((p) => p.vehicleId), [1]);

    const byDriver = await svc.searchConnectedPairedFleet({ q: 'suresh' });
    assert.deepStrictEqual(byDriver.pairedUnits.map((p) => p.vehicleId), [2]);

    const byOwnerName = await svc.searchConnectedPairedFleet({ q: 'second owner' });
    assert.deepStrictEqual(byOwnerName.pairedUnits.map((p) => p.vehicleId), [2]);
  });

  test('zero-driver vehicles and vehicle-less drivers never enter the dropdowns', async () => {
    const result = await search({
      vehicles: [vehicle()],
      drivers: [driver({ transport_owner_id: null, current_vehicle_id: null })],
    });

    assert.strictEqual(result.pairedUnits.length, 0);
    assert.strictEqual(result.vehicles.length, 0);
    assert.strictEqual(result.drivers.length, 0);
    assert.strictEqual(result.owners.length, 0);
  });

  test('unavailable vehicle or driver is excluded by all three conditions', async () => {
    const vehicleBusy = await search({
      vehicles: [vehicle({ is_available: false, current_status: 'maintenance' })],
      drivers: [driver({ current_vehicle_id: 1 })],
    });
    assert.strictEqual(vehicleBusy.pairedUnits.length, 0);

    const driverBusy = await search({
      vehicles: [vehicle()],
      drivers: [driver({ is_available: false, status: 'on_trip', current_vehicle_id: 1 })],
    });
    assert.strictEqual(driverBusy.pairedUnits.length, 0);
  });
});
