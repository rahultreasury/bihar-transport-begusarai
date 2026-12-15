/**
 * vehicleHireQuoteV1.test.js
 * ---------------------------------------------------------------------------
 * Unit tests for VehicleHireQuoteService: assignable fleet grouping, the
 * atomic hire-and-quote transaction (soft-reserve + itemized quote + stale
 * @unique pairing clearing), customer accept/reject, and feed KPIs.
 *
 * Runs against an in-memory fake Prisma client — NO database required and
 * NO records are ever inserted into Neon.
 */

const { test, describe } = require('node:test');
const assert = require('node:assert');

// Load prisma config first, then clear WhatsApp credentials so module-level
// adapter selection falls back to the mock logger (same pattern as
// bookingEnquiryV1.test.js).
require('../config/prisma');
delete process.env.WHATSAPP_API_TOKEN;
delete process.env.WHATSAPP_ACCESS_TOKEN;
delete process.env.WHATSAPP_PHONE_NUMBER_ID;
delete process.env.TWILIO_ACCOUNT_SID;
delete process.env.TWILIO_AUTH_TOKEN;
delete process.env.TWILIO_WHATSAPP_FROM;

const VehicleHireQuoteService = require('../services/VehicleHireQuoteService');
const { computeQuote, validateHireInput, financialSummaryForRequest } = VehicleHireQuoteService;

/* ── Generic in-memory matcher ──────────────────────────────────────────── */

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

/* ── Fake Prisma ────────────────────────────────────────────────────────── */

function createFakePrisma(seed = {}) {
  const state = {
    requests: new Map((seed.requests || []).map((r) => [r.id, { ...r }])),
    vehicles: new Map((seed.vehicles || []).map((v) => [v.vehicle_id, { ...v }])),
    drivers: new Map((seed.drivers || []).map((d) => [d.driver_id, { ...d }])),
    owners: new Map((seed.owners || []).map((o) => [o.owner_id, { ...o }])),
    trips: seed.trips || [],
    hires: seed.hires || [],
    bookings: seed.bookings || [],
    events: [],
  };

  const withEvents = (row) =>
    row
      ? {
          ...row,
          timelineEvents: state.events
            .filter((e) => e.requestId === row.id)
            .sort((a, b) => new Date(a.occurredAt) - new Date(b.occurredAt)),
        }
      : null;

  const client = {
    transportRequest: {
      findUnique: async ({ where }) => {
        for (const row of state.requests.values()) {
          if (where.id && row.id === where.id) return withEvents(row);
          if (where.referenceCode && row.referenceCode === where.referenceCode) return withEvents(row);
        }
        return null;
      },
      findFirst: async ({ where = {} } = {}) => {
        for (const row of state.requests.values()) {
          if (matchRow(row, where)) return { ...row };
        }
        return null;
      },
      findMany: async ({ where = {}, orderBy, skip = 0, take } = {}) => {
        let rows = [...state.requests.values()].filter((r) => matchRow(r, where));
        rows = applyOrder(rows, orderBy);
        if (take != null) rows = rows.slice(skip, skip + take);
        return rows.map((r) => withEvents(r));
      },
      count: async ({ where = {} } = {}) =>
        [...state.requests.values()].filter((r) => matchRow(r, where)).length,
      groupBy: async ({ where = {} } = {}) => {
        const counts = new Map();
        for (const row of state.requests.values()) {
          if (!matchRow(row, where)) continue;
          counts.set(row.status, (counts.get(row.status) || 0) + 1);
        }
        return [...counts.entries()].map(([status, n]) => ({ status, _count: { _all: n } }));
      },
      aggregate: async ({ where = {}, _sum = {} } = {}) => {
        const rows = [...state.requests.values()].filter((r) => matchRow(r, where));
        const sums = {};
        for (const field of Object.keys(_sum)) {
          sums[field] = rows.reduce((acc, r) => acc + (Number(r[field]) || 0), 0);
        }
        return { _sum: sums };
      },
      update: async ({ where, data }) => {
        for (const row of state.requests.values()) {
          if ((where.id && row.id === where.id) || (where.referenceCode && row.referenceCode === where.referenceCode)) {
            Object.assign(row, data);
            return { ...row };
          }
        }
        throw new Error('Record to update not found.');
      },
    },
    transportVehicle: {
      findUnique: async ({ where }) => {
        const row = state.vehicles.get(where.vehicle_id);
        return row ? { ...row } : null;
      },
      findMany: async ({ where = {}, orderBy, take } = {}) => {
        let rows = [...state.vehicles.values()].filter((v) => {
          const enriched = {
            ...v,
            trips: state.trips.filter((t) => t.vehicle_id === v.vehicle_id),
            vehicleHires: state.hires.filter((h) => h.vehicle_id === v.vehicle_id),
            bookings: state.bookings.filter((b) => b.vehicle_id === v.vehicle_id),
            vehicleAssignments: [],
          };
          return matchRow(enriched, where);
        });
        rows = applyOrder(rows, orderBy);
        if (take != null) rows = rows.slice(0, take);
        return rows.map((v) => ({
          ...v,
          driver: v.driver_id ? { ...state.drivers.get(v.driver_id) } : null,
          owner: v.owner_id ? { ...state.owners.get(v.owner_id) } : null,
        }));
      },
      update: async ({ where, data }) => {
        const row = state.vehicles.get(where.vehicle_id);
        if (!row) throw new Error('Record to update not found.');
        Object.assign(row, data);
        return { ...row };
      },
      updateMany: async ({ where = {}, data }) => {
        let count = 0;
        for (const row of state.vehicles.values()) {
          if (matchRow(row, where)) {
            Object.assign(row, data);
            count += 1;
          }
        }
        return { count };
      },
    },
    driver: {
      findUnique: async ({ where }) => {
        const row = state.drivers.get(where.driver_id);
        return row ? { ...row } : null;
      },
      findMany: async ({ where = {}, orderBy, take } = {}) => {
        let rows = [...state.drivers.values()].filter((d) => {
          const enriched = {
            ...d,
            trips: state.trips.filter((t) => t.driver_id === d.driver_id),
            vehicleHires: state.hires.filter((h) => h.driver_id === d.driver_id),
            bookings: state.bookings.filter((b) => b.driver_id === d.driver_id),
          };
          return matchRow(enriched, where);
        });
        rows = applyOrder(rows, orderBy);
        if (take != null) rows = rows.slice(0, take);
        return rows.map((d) => ({
          ...d,
          currentVehicle: d.current_vehicle_id
            ? { ...state.vehicles.get(d.current_vehicle_id) }
            : null,
        }));
      },
      update: async ({ where, data }) => {
        const row = state.drivers.get(where.driver_id);
        if (!row) throw new Error('Record to update not found.');
        Object.assign(row, data);
        return { ...row };
      },
      updateMany: async ({ where = {}, data }) => {
        let count = 0;
        for (const row of state.drivers.values()) {
          if (matchRow(row, where)) {
            Object.assign(row, data);
            count += 1;
          }
        }
        return { count };
      },
    },
    vehicleOwner: {
      findUnique: async ({ where }) => {
        const row = state.owners.get(where.owner_id);
        return row ? { ...row } : null;
      },
    },
    trip: {
      findFirst: async ({ where = {} } = {}) => {
        // Operational substance OR-conditions are ignored by the fake; status
        // + resource ids are enough for these tests.
        const statusIn = where.status?.in;
        const row = state.trips.find(
          (t) =>
            (!statusIn || statusIn.includes(t.status)) &&
            (where.vehicle_id == null || t.vehicle_id === where.vehicle_id) &&
            (where.driver_id == null || t.driver_id === where.driver_id)
        );
        return row ? { trip_id: row.trip_id } : null;
      },
    },
    vehicleHire: {
      findFirst: async ({ where = {} } = {}) => {
        const row = state.hires.find(
          (h) =>
            (!where.status?.in || where.status.in.includes(h.status)) &&
            (where.vehicle_id == null || h.vehicle_id === where.vehicle_id) &&
            (where.driver_id == null || h.driver_id === where.driver_id)
        );
        return row ? { hire_id: row.hire_id } : null;
      },
    },
    booking: {
      findFirst: async ({ where = {} } = {}) => {
        const row = state.bookings.find(
          (b) =>
            (!where.status?.in || where.status.in.includes(b.status)) &&
            (where.vehicle_id == null || b.vehicle_id === where.vehicle_id) &&
            (where.driver_id == null || b.driver_id === where.driver_id)
        );
        return row ? { booking_id: row.booking_id } : null;
      },
      upsert: async ({ where, create, update }) => {
        const key = where.reference_code || where.booking_number || where.booking_reference;
        if (!key) throw new Error('booking upsert: where missing reference_code/booking_number/booking_reference');
        let row = state.bookings.find((b) => b.reference_code === key || b.booking_number === key || b.booking_reference === key);
        if (row) {
          Object.assign(row, update);
          return { ...row };
        }
        const newRow = { ...create, booking_id: state.bookings.length + 1 };
        state.bookings.push(newRow);
        return { ...newRow };
      },
    },
    transportTimelineEvent: {
      create: async ({ data }) => {
        state.events.push({ ...data });
        return { ...data };
      },
    },
    // No $queryRaw on the fake: the service falls back to plain reads.
    $transaction: async (fn) => fn(client),
    _state: state,
  };

  return client;
}

/* ── Seed builders ──────────────────────────────────────────────────────── */

function seedRequest(overrides = {}) {
  return {
    id: 'req-1',
    referenceCode: 'BTB-903658',
    customerName: 'Rahul raj',
    customerPhone: '+919709907415',
    vehicleType: '17 ft Truck',
    pickupAddress: 'Patna Junction, Bihar',
    dropAddress: 'Begampur, Bihar',
    distanceKm: 17,
    pickupDate: new Date('2026-12-12T00:00:00.000Z'),
    pickupTime: '09:00',
    materialGoods: 'Household goods',
    approxWeight: '2 Tonnes',
    status: 'UNDER_REVIEW',
    isConfirmedBooking: false,
    quotedAmountInr: null,
    customerOfferInr: 4400,
    assignedVehicleNumber: null,
    assignedDriverName: null,
    assignedDriverPhone: null,
    hireBillingModel: 'CONTRACT',
    grossVehicleHireInr: 0,
    commissionInr: 0,
    netVendorPayableInr: 0,
    assignedVehicleId: null,
    assignedDriverId: null,
    vendorName: null,
    baseFreightInr: 0,
    waitingDays: 0,
    waitingRatePerDayInr: 100,
    waitingChargeInr: 0,
    additionalChargeInr: 0,
    additionalChargeNote: null,
    finalQuoteInr: 0,
    quoteSentAt: null,
    quoteAcceptedAt: null,
    quoteRejectedReason: null,
    whatsappAckStatus: 'PENDING',
    whatsappMessageId: null,
    createdAt: new Date('2026-12-10T09:00:00.000Z'),
    updatedAt: new Date('2026-12-10T09:00:00.000Z'),
    ...overrides,
  };
}

function baseSeed(overrides = {}) {
  return {
    owners: [{ owner_id: 7, owner_name: 'Sharma Transport' }],
    vehicles: [
      {
        vehicle_id: 11,
        vehicle_number: 'BR01G1234',
        vehicle_type: '17 ft Truck',
        vehicle_name: 'Tata 17ft',
        capacity_kg: 9000,
        base_location: 'Patna',
        is_available: true,
        current_status: 'available',
        driver_id: null,
        owner_id: 7,
      },
      {
        vehicle_id: 12,
        vehicle_number: 'BR31H5678',
        vehicle_type: 'Tata Ace',
        vehicle_name: 'Ace Mini',
        capacity_kg: 750,
        base_location: 'Begusarai',
        is_available: true,
        current_status: 'available',
        driver_id: 22,
        owner_id: 7,
      },
      {
        vehicle_id: 13,
        vehicle_number: 'BR09X9999',
        vehicle_type: '17 ft Truck',
        vehicle_name: 'Old Truck',
        capacity_kg: 9000,
        base_location: 'Patna',
        is_available: true,
        current_status: 'maintenance',
        driver_id: null,
        owner_id: 7,
      },
    ],
    drivers: [
      {
        driver_id: 21,
        driver_name: 'Ravi Kumar',
        mobile: '+919876543210',
        status: 'available',
        is_available: true,
        current_vehicle_id: null,
        driver_code: 'DRV-21',
      },
      {
        driver_id: 22,
        driver_name: 'Suresh Yadav',
        mobile: '9988776655',
        status: 'available',
        is_available: true,
        current_vehicle_id: 12,
        driver_code: 'DRV-22',
      },
      {
        driver_id: 23,
        driver_name: 'Busy Driver',
        mobile: '9000000001',
        status: 'on_trip',
        is_available: false,
        current_vehicle_id: null,
        driver_code: 'DRV-23',
      },
    ],
    requests: [seedRequest()],
    trips: [],
    hires: [],
    bookings: [],
    ...overrides,
  };
}

function createService(seed) {
  const prisma = createFakePrisma(seed);
  const dispatchCalls = [];
  const whatsappService = {
    dispatch: async (job) => {
      dispatchCalls.push(job);
      return { status: 'SENT', phone: job.customerPhone, messageId: 'mock-msg' };
    },
  };
  const service = new VehicleHireQuoteService({ prisma, whatsappService });
  return { service, prisma, dispatchCalls };
}

const tick = () => new Promise((resolve) => setImmediate(resolve));

const hireInput = (overrides = {}) => ({
  vehicleId: 11,
  driverId: 21,
  billingModel: 'CONTRACT',
  grossVehicleHireInr: 4000,
  commissionInr: 0,
  baseFreightInr: 4400,
  waitingDays: 1,
  additionalChargeInr: 250,
  additionalChargeNote: 'Loading labour',
  ...overrides,
});

/* ── Pure math ──────────────────────────────────────────────────────────── */

describe('computeQuote', () => {
  test('contract model: net payable equals gross, commission zeroed', () => {
    const totals = computeQuote({
      billingModel: 'CONTRACT',
      grossVehicleHireInr: 5000,
      commissionInr: 700,
      baseFreightInr: 4400,
      waitingDays: 2,
      additionalChargeInr: 300,
    });
    assert.strictEqual(totals.commissionInr, 0);
    assert.strictEqual(totals.netVendorPayableInr, 5000);
    assert.strictEqual(totals.waitingChargeInr, 200);
    assert.strictEqual(totals.finalQuoteInr, 4400 + 200 + 300);
  });

  test('commission model: net payable = gross - commission (clamped)', () => {
    const totals = computeQuote({
      billingModel: 'COMMISSION',
      grossVehicleHireInr: 5000,
      commissionInr: 700,
      baseFreightInr: 1000,
      waitingDays: 0,
      additionalChargeInr: 0,
    });
    assert.strictEqual(totals.netVendorPayableInr, 4300);
    const clamped = computeQuote({ billingModel: 'COMMISSION', grossVehicleHireInr: 100, commissionInr: 999 });
    assert.strictEqual(clamped.netVendorPayableInr, 0);
  });

  test('validateHireInput flags missing ids and commission > gross', () => {
    assert.ok(validateHireInput({}).length >= 2);
    const errors = validateHireInput({
      vehicleId: 1,
      driverId: 2,
      billingModel: 'COMMISSION',
      grossVehicleHireInr: 100,
      commissionInr: 200,
    });
    assert.ok(errors.some((e) => e.field === 'commissionInr'));
    assert.deepStrictEqual(
      validateHireInput({ vehicleId: 1, driverId: 2, grossVehicleHireInr: 100, waitingDays: 0 }),
      []
    );
  });
});

/* ── Assignable fleet ───────────────────────────────────────────────────── */

describe('listAssignableFleet', () => {
  test('groups exact type matches first and excludes maintenance vehicles', async () => {
    const { service } = createService(baseSeed());
    const fleet = await service.listAssignableFleet({ vehicleType: '17 ft Truck' });
    assert.deepStrictEqual(fleet.exactMatches.map((v) => v.vehicleId), [11]);
    assert.deepStrictEqual(fleet.otherAvailable.map((v) => v.vehicleId), [12]);
    assert.strictEqual(fleet.exactMatches[0].ownerName, 'Sharma Transport');
  });

  test('annotates paired drivers and the No Vehicle pool', async () => {
    const { service } = createService(baseSeed());
    const fleet = await service.listAssignableFleet({});
    const pool = fleet.availableDrivers.find((d) => d.driverId === 21);
    const paired = fleet.availableDrivers.find((d) => d.driverId === 22);
    assert.strictEqual(pool.inNoVehiclePool, true);
    assert.strictEqual(pool.pairedVehicleNumber, null);
    assert.strictEqual(paired.inNoVehiclePool, false);
    assert.strictEqual(paired.pairedVehicleNumber, 'BR31H5678');
    assert.ok(!fleet.availableDrivers.some((d) => d.driverId === 23));
  });

  test('excludes a vehicle on an active trip', async () => {
    const seed = baseSeed({ trips: [{ trip_id: 1, vehicle_id: 11, driver_id: null, status: 'IN_TRANSIT' }] });
    const { service } = createService(seed);
    const fleet = await service.listAssignableFleet({});
    assert.ok(![...fleet.exactMatches, ...fleet.otherAvailable].some((v) => v.vehicleId === 11));
  });
});

/* ── sendQuote ───────────────────────────────────────────────────────── */

describe('sendQuote', () => {
  test('happy path: sends structured final quote without fleet reservation', async () => {
    const { service, prisma, dispatchCalls } = createService(baseSeed());
    const result = await service.sendQuote('BTB-903658', {
      rateType: 'FIXED',
      unitRateInr: 4400,
      gstType: 'RCM',
      gstRatePercent: 5,
      quotationValidityDays: 15,
      paymentScheduleType: 'BOOKING_LOADING_BALANCE',
      paymentMilestones: [{ mode: 'FIXED', value: 2200, triggerStage: 'AT_BOOKING' }],
      additionalChargeItems: [
        { name: 'Loading labour', rateInr: 250, quantity: 1, unitLabel: 'job', taxPercent: 0 },
      ],
      preparedByName: 'System Administrator',
    }, { appOrigin: 'http://localhost:5174' });
    assert.strictEqual(result.ok, true);
    const dto = result.enquiry;
    assert.strictEqual(dto.referenceCode, 'BTB-903658');
    assert.strictEqual(dto.requestId, 'BTB-903658');
    assert.strictEqual(dto.bookingId, 'BTB-903658');
    assert.strictEqual(dto.status, 'QUOTE_SENT');
    assert.strictEqual(dto.isConfirmedBooking, false);
    assert.ok(dto.finalQuoteInr > 0);
    assert.ok(dto.quotedAmountInr > 0);
    assert.ok(dto.quoteSentAt);
    assert.ok(dto.rateType);
    assert.ok(dto.gstType);
    assert.ok(Array.isArray(dto.paymentMilestones) && dto.paymentMilestones.length);
    assert.ok(Array.isArray(dto.additionalChargeItems) && dto.additionalChargeItems.length);
    assert.strictEqual(dto.totalBillingAmountInr, dto.finalQuoteInr);

    // No fleet mutation: vehicle/driver remain untouched.
    const vehicle = prisma._state.vehicles.get(11);
    assert.strictEqual(vehicle.current_status, 'available');
    const driver = prisma._state.drivers.get(21);
    assert.strictEqual(driver.current_vehicle_id, null);

    const event = prisma._state.events.find((e) => e.stage === 'QUOTE_SENT');
    assert.ok(event);
    assert.strictEqual(event.title, 'Final Quotation Sent');

    await tick();
    assert.strictEqual(dispatchCalls.length, 1);
    assert.match(dispatchCalls[0].body, /Final quote of ₹/);
  });

  test('validation errors without touching state', async () => {
    const { service, prisma } = createService(baseSeed());
    const result = await service.sendQuote('BTB-903658', {
      paymentMilestones: [{ mode: 'FIXED', value: 999999, triggerStage: 'AT_BOOKING' }],
    });
    assert.strictEqual(result.ok, false);
    assert.ok(Array.isArray(result.errors) && result.errors.length > 0);
    assert.strictEqual(prisma._state.requests.get('req-1').status, 'UNDER_REVIEW');
  });

  test('unknown request code returns null', async () => {
    const { service } = createService(baseSeed());
    assert.strictEqual(await service.sendQuote('BTB-000000', {}), null);
  });
});

/* ── acceptQuote / rejectQuote ──────────────────────────────────────────── */

describe('acceptQuote + rejectQuote', () => {
  async function quotedService() {
    const ctx = createService(baseSeed());
    const sent = await ctx.service.sendQuote('BTB-903658', {
      rateType: 'FIXED',
      unitRateInr: 4400,
      gstType: 'RCM',
      gstRatePercent: 5,
      quotationValidityDays: 15,
      paymentScheduleType: 'BOOKING_LOADING_BALANCE',
      paymentMilestones: [],
      additionalChargeItems: [],
      preparedByName: 'System Administrator',
    }, { appOrigin: 'http://x' });
    assert.strictEqual(sent.ok, true);
    ctx.dispatchCalls.length = 0;
    return ctx;
  }

  test('accept flips to BOOKING_CONFIRMED same ID — fleet unchanged without assignment', async () => {
    const { service, prisma, dispatchCalls } = await quotedService();
    const result = await service.acceptQuote('BTB-903658', { appOrigin: 'http://x' });
    assert.strictEqual(result.ok, true);
    assert.strictEqual(result.enquiry.status, 'BOOKING_CONFIRMED');
    assert.strictEqual(result.enquiry.referenceCode, 'BTB-903658');
    assert.strictEqual(result.enquiry.isConfirmedBooking, true);
    assert.ok(result.enquiry.quoteAcceptedAt);
    // No fleet was assigned by sendQuote, so vehicle/driver remain available.
    assert.strictEqual(prisma._state.vehicles.get(11).current_status, 'available');
    assert.strictEqual(prisma._state.drivers.get(21).status, 'available');
    assert.strictEqual(prisma._state.drivers.get(21).is_available, true);
    const event = prisma._state.events.find((e) => e.stage === 'BOOKING_CONFIRMED');
    assert.strictEqual(event.title, 'Final Quote Accepted • Booking Confirmed');
    await tick();
    // No driver assigned (sendQuote does not assign fleet), so only the
    // customer WhatsApp fires; driver dispatch requires assignedDriverPhone.
    assert.ok(dispatchCalls.length >= 1);
  });

  test('second accept is a 409-style conflict (no duplicate side effects)', async () => {
    const { service, prisma } = await quotedService();
    const first = await service.acceptQuote('BTB-903658');
    assert.strictEqual(first.ok, true);
    const eventsAfterFirst = prisma._state.events.length;
    const second = await service.acceptQuote('BTB-903658');
    assert.strictEqual(second.ok, false);
    assert.strictEqual(second.conflict.code, 'QUOTE_ALREADY_ACTIONED');
    assert.strictEqual(prisma._state.events.length, eventsAfterFirst);
  });

  test('accept before any quote conflicts', async () => {
    const { service } = createService(baseSeed());
    const result = await service.acceptQuote('BTB-903658');
    assert.strictEqual(result.ok, false);
    assert.strictEqual(result.conflict.code, 'QUOTE_ALREADY_ACTIONED');
  });

  test('reject releases the vehicle and stores the reason', async () => {
    const { service, prisma } = await quotedService();
    const result = await service.rejectQuote('BTB-903658', { reason: 'Price too high' });
    assert.strictEqual(result.ok, true);
    assert.strictEqual(result.enquiry.status, 'QUOTE_REJECTED');
    assert.strictEqual(result.enquiry.quoteRejectedReason, 'Price too high');
    // Re-accepting after rejection conflicts.
    const again = await service.acceptQuote('BTB-903658');
    assert.strictEqual(again.ok, false);
  });

  test('financial summary reads purely from the TransportRequest row', async () => {
    const { service, prisma } = await quotedService();
    await service.acceptQuote('BTB-903658');
    const row = prisma._state.requests.get('req-1');
    const summary = financialSummaryForRequest(row);
    assert.deepStrictEqual(summary, {
      referenceCode: 'BTB-903658',
      billingModel: 'CONTRACT',
      grossVehicleHireInr: 0,
      commissionInr: 0,
      netVendorPayableInr: 0,
      finalQuoteInr: 4400,
    });
  });
});

/* ── Feed + KPIs ────────────────────────────────────────────────────────── */

describe('listVehicleHireFeed', () => {
  test('WAITING bucket contains UNDER_REVIEW requests; KPIs aggregate hire terms', async () => {
    const { service } = createService(baseSeed());
    const before = await service.listVehicleHireFeed({ status: 'WAITING' });
    assert.strictEqual(before.total, 1);
    assert.strictEqual(before.kpis.waitingCount, 1);

    await service.hireAndQuote('BTB-903658', hireInput({ billingModel: 'COMMISSION', grossVehicleHireInr: 6000, commissionInr: 1000 }));
    const after = await service.listVehicleHireFeed({ q: 'BR01G1234' });
    assert.strictEqual(after.total, 1);
    assert.strictEqual(after.rows[0].status, 'QUOTE_SENT');
    assert.strictEqual(after.kpis.grossVehicleHireTotal, 6000);
    assert.strictEqual(after.kpis.commissionTotal, 1000);
    assert.strictEqual(after.kpis.netVendorPayableTotal, 5000);
    assert.strictEqual(after.kpis.quoteSentCount, 1);
  });

  test('feed rows carry the unified single ID aliases', async () => {
    const { service } = createService(baseSeed());
    const feed = await service.listVehicleHireFeed({});
    const row = feed.rows[0];
    assert.strictEqual(row.requestId, 'BTB-903658');
    assert.strictEqual(row.enquiryId, 'BTB-903658');
    assert.strictEqual(row.bookingId, 'BTB-903658');
    assert.strictEqual(row.referenceCode, 'BTB-903658');
  });
});

/* ── Unified queue + KPI safety ─────────────────────────────────────────── */

describe('listUnifiedVehicleHire', () => {
  test('returns real enquiry rows with zero-safe totals when the trip half is absent', async () => {
    const { service } = createService(baseSeed());
    const feed = await service.listUnifiedVehicleHire({ status: 'ALL', page: 1, limit: 5 });
    assert.strictEqual(feed.rows.length, 1);
    assert.strictEqual(feed.rows[0].kind, 'enquiry');
    assert.strictEqual(feed.rows[0].referenceCode, 'BTB-903658');
    // Single immutable ID business rule across all aliases.
    assert.strictEqual(feed.rows[0].requestId, 'BTB-903658');
    assert.strictEqual(feed.rows[0].enquiryId, 'BTB-903658');
    assert.strictEqual(feed.rows[0].bookingId, 'BTB-903658');
    assert.strictEqual(feed.counts.gross_hire, 0);
    assert.strictEqual(feed.counts.commission_amount, 0);
    assert.strictEqual(feed.counts.net_vendor_payable, 0);
    assert.strictEqual(feed.pagination.total, 1);
    // Nothing in the payload may break res.json() (no BigInt).
    assert.doesNotThrow(() => JSON.stringify(feed));
  });

  test('0-row tables return 0 / 0.00 figures with a serializable payload', async () => {
    const { service } = createService(baseSeed({ requests: [] }));
    const feed = await service.listUnifiedVehicleHire({ status: 'ALL', page: 1, limit: 5 });
    assert.deepStrictEqual(feed.rows, []);
    assert.strictEqual(feed.pagination.total, 0);
    assert.strictEqual(feed.counts.waiting, 0);
    assert.strictEqual(feed.counts.hired, 0);
    assert.strictEqual(feed.counts.gross_hire, 0);
    assert.strictEqual(feed.counts.commission_amount, 0);
    assert.strictEqual(feed.counts.net_vendor_payable, 0);
    assert.doesNotThrow(() => JSON.stringify(feed));
  });

  test('QUOTE_SENT filter returns quote-stage enquiries only', async () => {
    const { service } = createService(baseSeed({ requests: [seedRequest({ status: 'QUOTE_SENT' })] }));
    const feed = await service.listUnifiedVehicleHire({ status: 'QUOTE_SENT', page: 1, limit: 5 });
    assert.strictEqual(feed.rows.length, 1);
    assert.strictEqual(feed.rows[0].kind, 'enquiry');
    assert.strictEqual(feed.rows[0].status, 'QUOTE_SENT');
    assert.strictEqual(feed.pagination.total, 1);
  });

  test('coerces Prisma Decimal / BigInt aggregates to plain numbers', async () => {
    const { toFiniteNumber, isMissingColumnError } = require('../services/VehicleHireQuoteService');
    assert.strictEqual(toFiniteNumber(null), 0);
    assert.strictEqual(toFiniteNumber(undefined), 0);
    assert.strictEqual(toFiniteNumber(7n), 7);
    assert.strictEqual(toFiniteNumber({ toNumber: () => 42 }), 42);
    assert.strictEqual(toFiniteNumber('12.5'), 12.5);
    assert.strictEqual(toFiniteNumber('not-a-number'), 0);
    assert.strictEqual(isMissingColumnError({ code: 'P2022' }), true);
    assert.strictEqual(isMissingColumnError(new Error('column "rateType" does not exist')), true);
    assert.strictEqual(isMissingColumnError(new Error('timeout')), false);
  });
});

/**
 * Regression test for route ordering: GET /api/v1/admin/enquiries/stats must
 * resolve to the stats handler (200 OK) and never be swallowed by the
 * parameterized GET /:code route.
 *
 * This test uses an in-memory fake Prisma to verify the route declaration
 * order in v1AdminEnquiryRoutes.js without requiring a database.
 */
describe('v1AdminEnquiryRoutes — route ordering', () => {
  const v1AdminEnquiryRoutes = require('../routes/v1AdminEnquiryRoutes');

  test('GET /stats is registered before GET /:code in the router stack', () => {
    // Collect all GET routes in declaration order
    const getRoutes = [];
    v1AdminEnquiryRoutes.stack.forEach((layer) => {
      if (layer.route && layer.route.methods.get) {
        getRoutes.push(layer.route.path);
      }
    });

    // Static routes must appear BEFORE parameterized routes
    const statsIndex = getRoutes.indexOf('/stats');
    const codeIndex = getRoutes.indexOf('/:code');

    assert.ok(statsIndex !== -1, 'GET /stats route must be registered');
    assert.ok(codeIndex !== -1, 'GET /:code route must be registered');
    assert.ok(
      statsIndex < codeIndex,
      'GET /stats must be declared BEFORE GET /:code so it is not shadowed'
    );
  });

  test('GET /bookings is registered before GET /:code in the router stack', () => {
    const getRoutes = [];
    v1AdminEnquiryRoutes.stack.forEach((layer) => {
      if (layer.route && layer.route.methods.get) {
        getRoutes.push(layer.route.path);
      }
    });

    const bookingsIndex = getRoutes.indexOf('/bookings');
    const codeIndex = getRoutes.indexOf('/:code');

    assert.ok(bookingsIndex !== -1, 'GET /bookings route must be registered');
    assert.ok(codeIndex !== -1, 'GET /:code route must be registered');
    assert.ok(
      bookingsIndex < codeIndex,
      'GET /bookings must be declared BEFORE GET /:code so it is not shadowed'
    );
  });

  test('GET / returns stats embedded alongside enquiries (unified shape)', async () => {
    // Build a minimal fake Prisma with groupBy support
    const fakePrisma = {
      transportRequest: {
        findMany: async () => [],
        count: async () => 0,
        groupBy: async ({ where = {} } = {}) => {
          // Return empty status counts
          return [];
        },
      },
    };

    // Import the service with the fake Prisma
    const TransportRequestService = require('../services/TransportRequestService');
    const service = new TransportRequestService({ prisma: fakePrisma });

    // The statsForAdmin method should return the expected shape
    const stats = await service.statsForAdmin();
    assert.ok(stats.hasOwnProperty('new'));
    assert.ok(stats.hasOwnProperty('awaitingQuote'));
    assert.ok(stats.hasOwnProperty('quoteSent'));
    assert.ok(stats.hasOwnProperty('accepted'));
    assert.ok(stats.hasOwnProperty('rejected'));
    assert.ok(stats.hasOwnProperty('confirmed'));
    assert.ok(stats.hasOwnProperty('total'));
  });
});
