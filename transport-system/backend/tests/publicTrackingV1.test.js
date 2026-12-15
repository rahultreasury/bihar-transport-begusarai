/**
 * publicTrackingV1.test.js
 * ---------------------------------------------------------------------------
 * GET /api/v1/public/track/:identifier — public, PII-safe tracking.
 *
 * Covers: flexible identifier resolution (full BTB-YYYYMMDD-NNNNNN code,
 * bare numeric suffix, ENQ- admin alias, v1 BTB-XXXXXX), unified DTO
 * mapping from the legacy Enquiry + v1 BookingEnquiry systems, customer
 * PII masking, address dedupe, 404-never-403 semantics, and the
 * 30 req/min/IP rate limiter. Runs against in-memory fakes — no database.
 */

const { test, describe } = require('node:test');
const assert = require('node:assert');

const {
  getPublicTracking,
  maskCustomerName,
  maskCustomerPhone,
  cleanAddressLabel,
  parseIdentifier,
} = require('../services/PublicTrackingService');

const T = (s) => new Date(s);

function legacyRow(overrides = {}) {
  return {
    enquiry_id: 2024,
    enquiry_number: 'BTB-20261209-002024',
    reference_code: 'BTB-20261209-002024',
    booking_id: null,
    customer_name: 'Rahul Raj',
    customer_mobile: '+919876549074',
    customer_email: 'rahul@example.com',
    pickup_location: 'Baghi',
    pickup_address: 'C4QM+RP8, Baghi, Bihar 851218, India, C4QM+RP8, Baghi, Bihar 851218, India',
    drop_location: 'Patna',
    drop_address: 'Patna, Bihar, India, Patna, Bihar, India',
    distance_km: 131,
    requested_vehicle_name: 'Tata 407',
    assigned_vehicle_number: 'BR09PA1234',
    assigned_vehicle_type: 'Tata 407',
    assigned_driver_name: 'Suresh Kumar',
    assigned_vehicle_id: 7,
    assigned_driver_id: 9,
    assignedDriver: { driver_name: 'Suresh Kumar', mobile: '+919999999999' },
    assignedVehicle: { vehicle_number: 'BR09PA1234' },
    material: 'Cement bags',
    weight: 900,
    weight_unit: 'kg',
    pickup_date: T('2026-12-09T00:00:00.000Z'),
    pickup_time: '10:00',
    estimated_price_min: 40000,
    estimated_price_max: 48000,
    final_quoted_price: 45000,
    price_status: 'ACCEPTED',
    status: 'CONFIRMED',
    quoted_at: T('2026-12-09T02:00:00.000Z'),
    accepted_at: T('2026-12-09T03:00:00.000Z'),
    confirmed_at: T('2026-12-09T04:00:00.000Z'),
    vehicle_assigned_at: T('2026-12-09T05:00:00.000Z'),
    driver_assigned_at: T('2026-12-09T05:30:00.000Z'),
    started_at: null,
    completed_at: null,
    created_at: T('2026-12-09T01:00:00.000Z'),
    updated_at: T('2026-12-09T05:30:00.000Z'),
    events: [
      { event_type: 'ENQUIRY_CREATED', created_at: T('2026-12-09T01:00:00.000Z') },
      { event_type: 'ADMIN_VIEWED', created_at: T('2026-12-09T01:30:00.000Z') },
      { event_type: 'QUOTE_CREATED', created_at: T('2026-12-09T02:00:00.000Z') },
      { event_type: 'QUOTE_SENT', created_at: T('2026-12-09T02:15:00.000Z') },
    ],
    ...overrides,
  };
}

function v1Row(overrides = {}) {
  return {
    id: 'uuid-1',
    referenceCode: 'BTB-482915',
    customerName: 'Priya Sharma',
    customerPhone: '+918210931799',
    vehicleType: 'Mini Truck',
    pickupAddress: 'Begusarai, Bihar',
    pickupLat: 25.4,
    pickupLng: 86.1,
    dropAddress: 'Muzaffarpur, Bihar',
    dropLat: 26.1,
    dropLng: 85.4,
    distanceKm: 180,
    pickupDate: T('2026-12-10T00:00:00.000Z'),
    pickupTime: '08:00',
    materialGoods: 'Household goods',
    approxWeight: '1200 kg',
    status: 'UNDER_REVIEW',
    isConfirmedBooking: false,
    assignedVehicleNumber: null,
    assignedDriverName: null,
    assignedDriverPhone: null,
    quotedAmountInr: null,
    createdAt: T('2026-12-09T06:00:00.000Z'),
    updatedAt: T('2026-12-09T06:00:00.000Z'),
    timelineEvents: [
      { stage: 'REQUEST_RECEIVED', occurredAt: T('2026-12-09T06:00:00.000Z') },
      { stage: 'UNDER_REVIEW', occurredAt: T('2026-12-09T06:05:00.000Z') },
    ],
    ...overrides,
  };
}

function matchesWhere(row, where) {
  if (!where) return true;
  if (where.OR) return where.OR.some((cond) => matchesWhere(row, cond));
  return Object.entries(where).every(([key, cond]) => {
    if (cond && typeof cond === 'object') {
      if ('endsWith' in cond) return String(row[key] ?? '').endsWith(cond.endsWith);
      if ('contains' in cond) {
        return String(row[key] ?? '').toLowerCase().includes(String(cond.contains).toLowerCase());
      }
      return false;
    }
    return row[key] === cond;
  });
}

function fakePrisma({ legacy = [], v1 = [], bookings = [] } = {}) {
  return {
    enquiry: {
      findUnique: async ({ where }) => {
        if (where.enquiry_number) return legacy.find((e) => e.enquiry_number === where.enquiry_number) || null;
        if (where.reference_code) return legacy.find((e) => e.reference_code === where.reference_code) || null;
        if (where.enquiry_id != null) return legacy.find((e) => e.enquiry_id === where.enquiry_id) || null;
        if (where.booking_id != null) return legacy.find((e) => e.booking_id === where.booking_id) || null;
        return null;
      },
      findFirst: async ({ where }) => legacy.find((e) => matchesWhere(e, where)) || null,
    },
    transportRequest: {
      findUnique: async ({ where }) => v1.find((r) => r.referenceCode === where.referenceCode) || null,
    },
    booking: {
      findUnique: async ({ where }) =>
        bookings.find((b) => b.booking_number === where.booking_number) || null,
      findFirst: async ({ where }) => bookings.find((b) => matchesWhere(b, where)) || null,
    },
  };
}

function bookingRow(overrides = {}) {
  return {
    booking_id: 55,
    booking_number: 'BTB-2026-00055',
    booking_reference: 'BTB-20261209-002024',
    reference_code: 'BTB-20261209-002024',
    enquiry_id: 2024,
    status: 'confirmed',
    quote_status: 'ACCEPTED',
    pickup_location: 'Baghi',
    pickup_address: 'C4QM+RP8, Baghi, Bihar 851218, India, C4QM+RP8, Baghi, Bihar 851218, India',
    pickup_date: '2026-12-10',
    pickup_time: '10:00',
    drop_location: 'Patna',
    drop_address: 'Patna, Bihar, India, Patna, Bihar, India',
    estimated_distance_km: 131,
    vehicle_type_required: 'Tata 407',
    goods_description: 'Cement bags',
    goods_type: 'Building material',
    goods_weight_kg: 900,
    final_price: 45000,
    estimated_price: 45000,
    truck_number_snapshot: 'BR09PA1234',
    driver_name_snapshot: 'Suresh Kumar',
    mobile_snapshot: '+919876549074',
    customer_name: 'Rahul Raj',
    confirmed_at: T('2026-12-09T04:00:00.000Z'),
    driver_assigned_at: null,
    pickup_completed_at: null,
    delivered_at: null,
    created_at: T('2026-12-09T01:00:00.000Z'),
    updated_at: T('2026-12-09T05:30:00.000Z'),
    ...overrides,
  };
}

describe('PII masking + address cleaning', () => {
  test('maskCustomerName keeps first name + last initial', () => {
    assert.strictEqual(maskCustomerName('Rahul Raj'), 'Rahul R.');
    assert.strictEqual(maskCustomerName('Priya Kumari Sharma'), 'Priya S.');
    assert.strictEqual(maskCustomerName('Rahul'), 'Rahul.');
    assert.strictEqual(maskCustomerName(''), 'Customer');
  });

  test('maskCustomerPhone keeps only last 4 digits', () => {
    assert.strictEqual(maskCustomerPhone('+919876549074'), '+91 ******9074');
    assert.strictEqual(maskCustomerPhone('9876549074'), '+91 ******9074');
    assert.strictEqual(maskCustomerPhone(''), '+91 ******');
  });

  test('cleanAddressLabel collapses duplicated segments', () => {
    assert.strictEqual(
      cleanAddressLabel('C4QM+RP8, Baghi, Bihar 851218, India, C4QM+RP8, Baghi, Bihar 851218, India'),
      'C4QM+RP8, Baghi, Bihar 851218, India'
    );
    assert.strictEqual(cleanAddressLabel('Patna, Bihar, India, Patna, Bihar, India'), 'Patna, Bihar, India');
    assert.strictEqual(cleanAddressLabel(''), '');
  });
});

describe('legacy enquiry DTO', () => {
  test('full BTB-20261209-002024 resolves to the confirmed DTO', async () => {
    const client = fakePrisma({ legacy: [legacyRow()] });
    const dto = await getPublicTracking('BTB-20261209-002024', client);

    assert.ok(dto);
    assert.strictEqual(dto.requestCode, 'BTB-20261209-002024');
    assert.strictEqual(dto.numericId, 2024);
    assert.strictEqual(dto.currentStage, 'CONFIRMED');
    assert.strictEqual(dto.isBooked, true);
    assert.strictEqual(dto.lifecyclePhase, 'BOOKING_CONFIRMED');
    assert.strictEqual(dto.statusHeadline, 'Booking Confirmed — Vehicle Assigned');
    assert.strictEqual(dto.customerName, 'Rahul R.');
    assert.strictEqual(dto.customerPhoneMasked, '+91 ******9074');
    assert.strictEqual(dto.route.pickupLabel, 'C4QM+RP8, Baghi, Bihar 851218, India');
    assert.strictEqual(dto.route.dropLabel, 'Patna, Bihar, India');
    assert.strictEqual(dto.route.distanceKm, 131);
    assert.strictEqual(dto.route.pickupTime, '10:00');
    assert.deepStrictEqual(dto.quote, { status: 'ACCEPTED', amountInr: 45000 });
    assert.deepStrictEqual(dto.vehicleAndDriver, {
      assigned: true,
      vehicleType: 'Tata 407',
      vehicleNumber: 'BR09PA1234',
      driverName: 'Suresh Kumar',
      driverPhone: '+919999999999',
    });

    const stages = Object.fromEntries(dto.timeline.map((s) => [s.stage, s]));
    assert.strictEqual(stages.REQUEST_RECEIVED.state, 'COMPLETED');
    assert.strictEqual(stages.UNDER_REVIEW.state, 'COMPLETED');
    assert.strictEqual(stages.UNDER_REVIEW.timestamp, '2026-12-09T01:30:00.000Z');
    assert.strictEqual(stages.QUOTE_SENT.state, 'COMPLETED');
    assert.strictEqual(stages.CUSTOMER_ACCEPTED.state, 'COMPLETED');
    assert.strictEqual(stages.CONFIRMED.state, 'CURRENT');
    assert.strictEqual(stages.CONFIRMED.timestamp, '2026-12-09T04:00:00.000Z');
    assert.strictEqual(stages.VEHICLE_ASSIGNED.state, 'UPCOMING');
    assert.strictEqual(stages.DELIVERED.state, 'UPCOMING');

    // No raw PII / internal fields leak.
    assert.strictEqual(dto.customer_email, undefined);
    assert.strictEqual(dto.customerEmail, undefined);
    assert.ok(!JSON.stringify(dto).includes('rahul@example.com'));
    assert.ok(!JSON.stringify(dto).includes('9876549074'));
  });

  test('bare numeric suffixes and admin alias resolve to the same record', async () => {
    const client = fakePrisma({ legacy: [legacyRow()] });
    for (const id of ['2024', '002024', 'ENQ-02024', 'btb-20261209-002024', ' #BTB-20261209-002024 ']) {
      const dto = await getPublicTracking(id, client);
      assert.ok(dto, `expected ${id} to resolve`);
    assert.strictEqual(dto.requestCode, 'BTB-20261209-002024');
    assert.strictEqual(dto.bookingId, 'BTB-20261209-002024');
    assert.strictEqual(dto.isConfirmedBooking, true);
    }
  });

  test('unbooked legacy enquiry: not booked, quote pending, no vehicle', async () => {
    const client = fakePrisma({
      legacy: [
        legacyRow({
          status: 'ENQUIRY_SUBMITTED',
          price_status: 'NOT_QUOTED',
          final_quoted_price: null,
          estimated_price_max: null,
          estimated_price_min: null,
          assigned_vehicle_number: null,
          assigned_driver_name: null,
          assigned_vehicle_id: null,
          assigned_driver_id: null,
          assignedDriver: null,
          assignedVehicle: null,
        }),
      ],
    });
    const dto = await getPublicTracking('2024', client);
    assert.strictEqual(dto.currentStage, 'REQUEST_RECEIVED');
    assert.strictEqual(dto.isBooked, false);
    assert.strictEqual(dto.lifecyclePhase, 'ENQUIRY_PROCESSING');
    assert.strictEqual(dto.statusHeadline, 'Enquiry Received — Matching Vehicle');
    assert.deepStrictEqual(dto.quote, { status: 'PENDING', amountInr: null });
    assert.strictEqual(dto.vehicleAndDriver.assigned, false);
  });

  test('unknown identifiers resolve to null (404 upstream, never 403)', async () => {
    const client = fakePrisma({ legacy: [legacyRow()], v1: [v1Row()] });
    assert.strictEqual(await getPublicTracking('BTB-999999', client), null);
    assert.strictEqual(await getPublicTracking('999999', client), null);
    assert.strictEqual(await getPublicTracking('BTB-20261209-999999', client), null);
  });

  test('missing v1 table (P2021) degrades to null instead of throwing', async () => {
    const client = fakePrisma({ legacy: [legacyRow()] });
    client.transportRequest.findUnique = async () => {
      const err = new Error('The table `public.booking_enquiries` does not exist');
      err.code = 'P2021';
      throw err;
    };
    assert.strictEqual(await getPublicTracking('BTB-999999', client), null);
    // Legacy resolution still works afterwards.
    const dto = await getPublicTracking('2024', client);
    assert.strictEqual(dto.requestCode, 'BTB-20261209-002024');
  });
});

describe('v1 booking enquiry DTO', () => {
  test('BTB-482915 and bare 482915 both resolve, unbooked searching state', async () => {
    const client = fakePrisma({ v1: [v1Row()] });
    for (const id of ['BTB-482915', '482915']) {
      const dto = await getPublicTracking(id, client);
      assert.ok(dto, `expected ${id} to resolve`);
      assert.strictEqual(dto.requestCode, 'BTB-482915');
      assert.strictEqual(dto.referenceCode, 'BTB-482915');
      assert.strictEqual(dto.requestId, 'BTB-482915');
      assert.strictEqual(dto.enquiryId, 'BTB-482915');
      assert.strictEqual(dto.bookingId, 'BTB-482915');
      assert.strictEqual(dto.isConfirmedBooking, false);
      assert.strictEqual(dto.numericId, 482915);
      assert.strictEqual(dto.currentStage, 'UNDER_REVIEW');
      assert.strictEqual(dto.isBooked, false);
      assert.strictEqual(dto.lifecyclePhase, 'ENQUIRY_PROCESSING');
      assert.strictEqual(dto.vehicleAndDriver.vehicleType, 'Mini Truck');
      assert.strictEqual(dto.statusHeadline, 'Enquiry Received — Matching Vehicle');
      assert.strictEqual(dto.customerName, 'Priya S.');
      assert.strictEqual(dto.customerPhoneMasked, '+91 ******1799');
      assert.strictEqual(dto.vehicleAndDriver.assigned, false);
    }
  });
});

describe('identifier parsing (single-ID resolver)', () => {
  test('legacy dated, short code, raw numeric and #-prefixed forms classify deterministically', () => {
    const legacy = parseIdentifier(' #btb-20261209-002024 ');
    assert.strictEqual(legacy.kind, 'legacy-dated');
    assert.strictEqual(legacy.exactCode, 'BTB-20261209-002024');
    assert.strictEqual(legacy.numericId, 2024);
    assert.strictEqual(legacy.padded6, '002024');

    // BTB-482915 is a six-digit CANONICAL serial (same shape as the old v1
    // short code). Exact lookup wins, with the v1 transport-request fallback
    // retained for rows created before serial ids existed.
    const short = parseIdentifier('#BTB-482915');
    assert.strictEqual(short.kind, 'serial');
    assert.strictEqual(short.numericId, 482915);
    assert.strictEqual(short.v1ExactCode, 'BTB-482915');

    const raw = parseIdentifier('002024');
    assert.strictEqual(raw.kind, 'numeric');
    assert.strictEqual(raw.numericId, 2024);
    assert.strictEqual(raw.padded6, '002024');
    assert.strictEqual(raw.v1ExactCode, null);

    const rawShort = parseIdentifier('482915');
    assert.strictEqual(rawShort.v1ExactCode, 'BTB-482915');

    const unpaddedLegacy = parseIdentifier('BTB-20261209-2024');
    assert.strictEqual(unpaddedLegacy.kind, 'legacy-dated');
    assert.strictEqual(unpaddedLegacy.numericId, 2024);
    assert.strictEqual(unpaddedLegacy.padded6, '002024');
  });
});

describe('bookings-first single-ID resolution', () => {
  test('confirmed booking wins over its enquiry and keeps one identical ID', async () => {
    const client = fakePrisma({
      legacy: [legacyRow({ status: 'CONFIRMED', booking_id: 55 })],
      bookings: [bookingRow()],
    });
    for (const id of ['BTB-20261209-002024', '#BTB-20261209-002024', '2024', '002024']) {
      const dto = await getPublicTracking(id, client);
      assert.ok(dto, `expected ${id} to resolve`);
      assert.strictEqual(dto.requestId, 'BTB-20261209-002024');
      assert.strictEqual(dto.enquiryId, 'BTB-20261209-002024');
      assert.strictEqual(dto.bookingId, 'BTB-20261209-002024');
      assert.strictEqual(dto.referenceCode, 'BTB-20261209-002024');
      assert.strictEqual(dto.isBooked, true);
      assert.strictEqual(dto.isConfirmedBooking, true);
      assert.strictEqual(dto.lifecyclePhase, 'BOOKING_CONFIRMED');
      assert.strictEqual(dto.vehicleAndDriver.vehicleNumber, 'BR09PA1234');
      assert.strictEqual(dto.vehicleAndDriver.driverName, 'Suresh Kumar');
    }
  });

  test('bare numeric resolves a booking via bookings.enquiry_id when no enquiry row matches first', async () => {
    const client = fakePrisma({ bookings: [bookingRow()] });
    const dto = await getPublicTracking('2024', client);
    assert.ok(dto);
    assert.strictEqual(dto.bookingId, 'BTB-20261209-002024');
    assert.strictEqual(dto.requestId, 'BTB-20261209-002024');
    assert.strictEqual(dto.lifecyclePhase, 'BOOKING_CONFIRMED');
    assert.strictEqual(dto.route.pickupLabel, 'C4QM+RP8, Baghi, Bihar 851218, India');
    assert.strictEqual(dto.vehicleAndDriver.vehicleType, 'Tata 407');
  });

  test('standalone booking resolves by its legacy booking_number with reference_code canonical', async () => {
    const client = fakePrisma({
      bookings: [bookingRow({ reference_code: null, enquiry_id: null })],
    });
    const dto = await getPublicTracking('BTB-2026-00055', client);
    assert.ok(dto);
    assert.strictEqual(dto.bookingId, 'BTB-2026-00055');
    assert.strictEqual(dto.requestId, 'BTB-2026-00055');
  });
});

describe('public track HTTP route', () => {
  test('404 shape for unknown ids and 429 after 30 req/min', async () => {
    // Route module destructures getPublicTracking at load time; stub the
    // service export first so the HTTP layer runs without a database.
    const service = require('../services/PublicTrackingService');
    const original = service.getPublicTracking;
    service.getPublicTracking = async () => null;
    let router;
    try {
      delete require.cache[require.resolve('../routes/v1PublicTrackingRoutes')];
      router = require('../routes/v1PublicTrackingRoutes');
    } finally {
      service.getPublicTracking = original;
    }

    const express = require('express');
    const app = express();
    app.use('/api/v1/public', router);
    const server = await new Promise((resolve) => {
      const s = app.listen(0, '127.0.0.1', () => resolve(s));
    });
    const base = `http://127.0.0.1:${server.address().port}/api/v1/public/track`;

    try {
      const res404 = await fetch(`${base}/BTB-999999`);
      assert.strictEqual(res404.status, 404);
      const body404 = await res404.json();
      assert.deepStrictEqual(body404, {
        error: {
          code: 'TRACKING_ID_NOT_FOUND',
          message: 'No shipment or enquiry found for this Request ID. Please check the ID and try again.',
        },
      });

      let lastStatus = null;
      let lastBody = null;
      for (let i = 0; i < 31; i += 1) {
        const res = await fetch(`${base}/BTB-999999`);
        lastStatus = res.status;
        lastBody = await res.json().catch(() => null);
      }
      assert.strictEqual(lastStatus, 429);
      assert.strictEqual(lastBody.error.code, 'RATE_LIMITED');
    } finally {
      await new Promise((resolve) => server.close(resolve));
    }
  });
});
