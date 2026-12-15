/**
 * pairedFleetAvailability.test.js
 * ---------------------------------------------------------------------------
 * Unit tests for strict 3-condition paired fleet availability:
 *  1. available + paired + driver available → INCLUDED
 *  2. available + no driver → EXCLUDED
 *  3. available + paired + driver unavailable → EXCLUDED
 *  4. vehicle unavailable + paired + driver available → EXCLUDED
 *
 * Uses an in-memory fake Prisma — NO database writes.
 */

const { test, describe } = require('node:test');
const assert = require('node:assert');

require('../config/prisma');
delete process.env.WHATSAPP_API_TOKEN;
delete process.env.WHATSAPP_ACCESS_TOKEN;

const VehicleHireQuoteService = require('../services/VehicleHireQuoteService');
const FleetAvailabilityService = require('../services/FleetAvailabilityService');

/* ── Generic in-memory matcher (subset needed for paired queries) ────────── */
function matchValue(actual, expected) {
  if (expected === null || typeof expected !== 'object') return actual === expected;
  if (expected instanceof Date) return actual instanceof Date && actual.getTime() === expected.getTime();
  if ('in' in expected) return expected.in.includes(actual);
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
  if ('gte' in expected) return actual >= expected.gte;
  if ('lt' in expected) return actual < expected.lt;
  if ('isNot' in expected) return actual !== null && actual !== undefined;
  return actual === expected;
}

function matchRow(row, where = {}) {
  for (const [key, cond] of Object.entries(where)) {
    if (key === 'OR') {
      if (!cond.some((c) => matchRow(row, c))) return false;
      continue;
    }
    if (key === 'AND') {
      if (!cond.every((c) => matchRow(row, c))) return false;
      continue;
    }
    if (key === 'NOT') {
      const list = Array.isArray(cond) ? cond : [cond];
      if (list.some((c) => matchRow(row, c))) return false;
      continue;
    }
    if (cond && typeof cond === 'object' && ('none' in cond || 'some' in cond)) {
      const rel = Array.isArray(row[key]) ? row[key] : [];
      if ('none' in cond && rel.some((r) => matchRow(r, cond.none))) return false;
      if ('some' in cond && !rel.some((r) => matchRow(r, cond.some))) return false;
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

/* ── Fake Prisma for paired fleet tests ─────────────────────────────────── */
function createFakePrisma(seed = {}) {
  const vehicles = seed.vehicles || [];
  const drivers = seed.drivers || [];
  const owners = new Map((seed.owners || []).map((o) => [o.owner_id, o]));

  return {
    transportVehicle: {
      findMany: async ({ where, orderBy, take, include }) => {
        let rows = vehicles.filter((v) => matchRow(v, where || {}));
        rows = applyOrder(rows, orderBy);
        if (take) rows = rows.slice(0, take);
        return rows.map((v) => {
          const out = { ...v };
          if (include?.driver) {
            const d = drivers.find((dr) => dr.driver_id === v.driver_id);
            out.driver = d ? { ...d } : null;
          }
          if (include?.owner) {
            const o = owners.get(v.owner_id);
            out.owner = o ? { ...o } : null;
          }
          return out;
        });
      },
    },
    driver: {
      findMany: async ({ where, orderBy, take, include }) => {
        let rows = drivers.filter((d) => matchRow(d, where || {}));
        rows = applyOrder(rows, orderBy);
        if (take) rows = rows.slice(0, take);
        return rows.map((d) => {
          const out = { ...d };
          if (include?.currentVehicle) {
            const v = vehicles.find((veh) => veh.vehicle_id === d.current_vehicle_id);
            out.currentVehicle = v ? { ...v } : null;
          }
          if (include?.transportOwner) {
            const o = owners.get(d.transport_owner_id);
            out.transportOwner = o ? { ...o } : null;
          }
          return out;
        });
      },
    },
  };
}

describe('paired fleet availability — 3 conditions', () => {
  const owner = { owner_id: 99, owner_name: 'P7 Owner TS1', mobile: '+919999999999', gstin: '10XXXX' };

  test('1. available vehicle + paired available driver → INCLUDED', async () => {
    const prisma = createFakePrisma({
      owners: [owner],
      vehicles: [{
        vehicle_id: 1, vehicle_number: 'BR80AY6201', vehicle_type: 'Truck', vehicle_name: '17 ft Truck',
        vehicle_size: '17 ft', is_available: true, current_status: 'available',
        driver_id: 10, owner_id: 99, trips: [], vehicleHires: [], bookings: [],
      }],
      drivers: [{
        driver_id: 10, driver_name: 'Ramesh Yadav', mobile: '+9198XXXXXX10',
        license_number: 'LIC123', is_available: true, status: 'available',
        current_vehicle_id: 1, transport_owner_id: 99, trips: [], vehicleHires: [], bookings: [],
      }],
    });
    const svc = new VehicleHireQuoteService({ prisma });
    const result = await svc.getConnectedFleet({});
    assert.strictEqual(result.pairedUnits.length, 1);
    assert.strictEqual(result.pairedUnits[0].vehicleNumber, 'BR80AY6201');
    assert.strictEqual(result.pairedUnits[0].driverName, 'Ramesh Yadav');
    assert.strictEqual(result.pairedUnits[0].status, 'READY_FOR_DISPATCH');
    assert.strictEqual(result.owners.length, 1);
    assert.strictEqual(result.owners[0].readyPairCount, 1);
  });

  test('2. available vehicle + NO driver → EXCLUDED', async () => {
    const prisma = createFakePrisma({
      owners: [owner],
      vehicles: [{
        vehicle_id: 2, vehicle_number: 'BR26AR8571', vehicle_type: 'Truck', vehicle_name: 'Truck',
        vehicle_size: '17 ft', is_available: true, current_status: 'available',
        driver_id: null, owner_id: 99, trips: [], vehicleHires: [], bookings: [],
      }],
      drivers: [],
    });
    const svc = new VehicleHireQuoteService({ prisma });
    const result = await svc.getConnectedFleet({});
    assert.strictEqual(result.pairedUnits.length, 0);
    assert.strictEqual(result.vehicles.length, 0);
    assert.strictEqual(result.drivers.length, 0);
  });

  test('3. available vehicle + paired driver UNAVAILABLE → EXCLUDED', async () => {
    const prisma = createFakePrisma({
      owners: [owner],
      vehicles: [{
        vehicle_id: 3, vehicle_number: 'BR01DC9698', vehicle_type: 'Truck', vehicle_name: 'Truck',
        vehicle_size: '17 ft', is_available: true, current_status: 'available',
        driver_id: 11, owner_id: 99, trips: [], vehicleHires: [], bookings: [],
      }],
      drivers: [{
        driver_id: 11, driver_name: 'Busy Driver', mobile: '+919999',
        license_number: 'LIC999', is_available: false, status: 'on_trip',
        current_vehicle_id: 3, transport_owner_id: 99, trips: [], vehicleHires: [], bookings: [],
      }],
    });
    const svc = new VehicleHireQuoteService({ prisma });
    const result = await svc.getConnectedFleet({});
    assert.strictEqual(result.pairedUnits.length, 0);
  });

  test('4. vehicle on_trip/unavailable + paired available driver → EXCLUDED', async () => {
    const prisma = createFakePrisma({
      owners: [owner],
      vehicles: [{
        vehicle_id: 4, vehicle_number: 'BR09ZZ9999', vehicle_type: 'Truck', vehicle_name: 'Truck',
        vehicle_size: '17 ft', is_available: false, current_status: 'on_trip',
        driver_id: 12, owner_id: 99, trips: [], vehicleHires: [], bookings: [],
      }],
      drivers: [{
        driver_id: 12, driver_name: 'Free Driver', mobile: '+919888',
        license_number: 'LIC888', is_available: true, status: 'available',
        current_vehicle_id: 4, transport_owner_id: 99, trips: [], vehicleHires: [], bookings: [],
      }],
    });
    const svc = new VehicleHireQuoteService({ prisma });
    const result = await svc.getConnectedFleet({});
    assert.strictEqual(result.pairedUnits.length, 0);
  });

  test('search q filters across vehicle/driver/owner fields', async () => {
    const prisma = createFakePrisma({
      owners: [owner],
      vehicles: [
        {
          vehicle_id: 1, vehicle_number: 'BR80AY6201', vehicle_type: 'Truck', vehicle_name: '17 ft Truck',
          vehicle_size: '17 ft', is_available: true, current_status: 'available',
          driver_id: 10, owner_id: 99, trips: [], vehicleHires: [], bookings: [],
        },
        {
          vehicle_id: 5, vehicle_number: 'BR20QQ1111', vehicle_type: 'Container', vehicle_name: '32 ft',
          vehicle_size: '32 ft', is_available: true, current_status: 'available',
          driver_id: 13, owner_id: 99, trips: [], vehicleHires: [], bookings: [],
        },
      ],
      drivers: [
        {
          driver_id: 10, driver_name: 'Ramesh Yadav', mobile: '+9198XXXXXX10',
          license_number: 'LIC123', is_available: true, status: 'available',
          current_vehicle_id: 1, transport_owner_id: 99, trips: [], vehicleHires: [], bookings: [],
        },
        {
          driver_id: 13, driver_name: 'Suresh Kumar', mobile: '+919777777777',
          license_number: 'LIC777', is_available: true, status: 'available',
          current_vehicle_id: 5, transport_owner_id: 99, trips: [], vehicleHires: [], bookings: [],
        },
      ],
    });
    const svc = new VehicleHireQuoteService({ prisma });
    const byVehicle = await svc.getConnectedFleet({ q: 'BR80' });
    assert.strictEqual(byVehicle.pairedUnits.length, 1);
    const byDriver = await svc.getConnectedFleet({ q: 'suresh' });
    assert.strictEqual(byDriver.pairedUnits.length, 1);
    const byOwner = await svc.getConnectedFleet({ q: 'P7 Owner' });
    assert.strictEqual(byOwner.pairedUnits.length, 2);
  });
});
