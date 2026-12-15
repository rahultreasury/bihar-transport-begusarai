/**
 * transportRequestV1.test.js
 * ---------------------------------------------------------------------------
 * Unit tests for the v1 booking enquiry namespace (POST/GET/PATCH
 * /api/v1/bookings/enquiries): BTB-XXXXXX request codes, idempotent create,
 * WhatsApp acknowledgment dispatch, dual-format lookup, and ops status
 * transitions that append timeline events.
 *
 * Runs against an in-memory fake Prisma client — no database required.
 */

const { test, describe } = require('node:test');
const assert = require('node:assert');

// Force the mock WhatsApp adapter: updateStatus builds a real
// BookingWhatsAppService internally, and config/prisma loads .env (which may
// carry real tokens) when first required. So: load prisma config first, then
// clear the credential env vars, then load the services — their module-level
// adapter selection then falls back to the mock logger. Keeps the suite
// offline and deterministic.
require('../config/prisma');
delete process.env.WHATSAPP_API_TOKEN;
delete process.env.WHATSAPP_ACCESS_TOKEN;
delete process.env.WHATSAPP_PHONE_NUMBER_ID;
delete process.env.TWILIO_ACCOUNT_SID;
delete process.env.TWILIO_AUTH_TOKEN;
delete process.env.TWILIO_WHATSAPP_FROM;

const TransportRequestService = require('../services/TransportRequestService');
const {
  normalizeRequestCode,
  generateRandomCode,
  buildAcknowledgmentBody,
} = TransportRequestService;

const IDEMPOTENCY_KEY = '3f8a2c1e-9b4d-4a7e-8c5f-1d2e3a4b5c6d';

function validPayload(overrides = {}) {
  return {
    customerName: 'Rahul Raj',
    customerPhone: '8210931799',
    vehicleType: 'Mini Truck',
    pickupAddress: 'Begusarai, Bihar 851101',
    pickupLat: 25.4193,
    pickupLng: 103.3579,
    dropAddress: 'Patna, Bihar 800001',
    dropLat: 25.5941,
    dropLng: 85.1376,
    distanceKm: 142,
    pickupDate: '2026-12-12',
    pickupTime: '09:30',
    materialGoods: 'Steel rods',
    quantity: '40 bundles',
    approxWeight: '12 Tonnes',
    goodsCategory: 'Building material',
    handling: 'Standard handling',
    specialInstructions: null,
    ...overrides,
  };
}

/** Minimal in-memory Prisma stand-in for the two models the service uses. */
function createFakePrisma() {
  const rowsById = new Map();
  const eventsByEnquiry = new Map();
  let seq = 0;

  const withEvents = (row) =>
    row
      ? {
          ...row,
          timelineEvents: [...(eventsByEnquiry.get(row.id) || [])].sort(
            (a, b) => new Date(a.occurredAt) - new Date(b.occurredAt)
          ),
        }
      : null;

  const findRow = (where) => {
    for (const row of rowsById.values()) {
      if (where.id && row.id === where.id) return row;
      if (where.referenceCode && row.referenceCode === where.referenceCode) return row;
      if (where.idempotencyKey && row.idempotencyKey === where.idempotencyKey) return row;
    }
    return null;
  };

  const client = {
    transportRequest: {
      findUnique: async ({ where }) => withEvents(findRow(where)),
      create: async ({ data }) => {
        seq += 1;
        const row = { id: `enq-${seq}`, createdAt: new Date(Date.now() + seq * 1000), ...data };
        rowsById.set(row.id, row);
        return { ...row };
      },
      update: async ({ where, data }) => {
        const row = findRow(where);
        if (!row) throw new Error('Record to update not found.');
        Object.assign(row, data);
        return { ...row };
      },
      findMany: async ({ where = {}, orderBy, skip = 0, take } = {}) => {
        let rows = [...rowsById.values()];
        if (where.status?.in) rows = rows.filter((r) => where.status.in.includes(r.status));
        if (where.OR) {
          rows = rows.filter((r) =>
            where.OR.some((cond) => {
              const [field, spec] = Object.entries(cond)[0];
              const val = String(r[field] || '');
              return val.toLowerCase().includes(String(spec.contains || '').toLowerCase());
            })
          );
        }
        if (orderBy?.createdAt === 'desc') rows.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
        if (take != null) rows = rows.slice(skip, skip + take);
        return rows.map((r) => withEvents(r));
      },
      count: async ({ where = {} } = {}) => {
        let rows = [...rowsById.values()];
        if (where.status?.in) rows = rows.filter((r) => where.status.in.includes(r.status));
        if (where.OR) {
          rows = rows.filter((r) =>
            where.OR.some((cond) => {
              const [field, spec] = Object.entries(cond)[0];
              const val = String(r[field] || '');
              return val.toLowerCase().includes(String(spec.contains || '').toLowerCase());
            })
          );
        }
        return rows.length;
      },
      groupBy: async () => {
        const counts = new Map();
        for (const r of rowsById.values()) counts.set(r.status, (counts.get(r.status) || 0) + 1);
        return [...counts.entries()].map(([status, n]) => ({ status, _count: { _all: n } }));
      },
    },
    transportTimelineEvent: {
      createMany: async ({ data }) => {
        for (const event of data) {
          const list = eventsByEnquiry.get(event.requestId) || [];
          list.push({ ...event });
          eventsByEnquiry.set(event.requestId, list);
        }
        return { count: data.length };
      },
      create: async ({ data }) => {
        const list = eventsByEnquiry.get(data.requestId) || [];
        list.push({ ...data });
        eventsByEnquiry.set(data.requestId, list);
        return { ...data };
      },
    },
    $transaction: async (fn) => fn(client),
    _rows: rowsById,
  };

  return client;
}

function createService() {
  const prisma = createFakePrisma();
  const dispatchCalls = [];
  const whatsappService = {
    dispatch: async ({ requestId, customerPhone, body }) => {
      dispatchCalls.push({ requestId, customerPhone, body });
      return { status: 'SENT', phone: customerPhone, messageId: 'mock-msg-1' };
    },
  };
  const service = new TransportRequestService({ prisma, whatsappService });
  return { service, prisma, dispatchCalls };
}

describe('normalizeRequestCode', () => {
  test('accepts bare 6 digits and adds the BTB- prefix', () => {
    assert.strictEqual(normalizeRequestCode('482915'), 'BTB-482915');
  });

  test('accepts the prefixed form case/whitespace-insensitively', () => {
    assert.strictEqual(normalizeRequestCode('BTB-482915'), 'BTB-482915');
    assert.strictEqual(normalizeRequestCode('  btb-482915 '), 'BTB-482915');
  });

  test('rejects anything else', () => {
    assert.strictEqual(normalizeRequestCode('BTB-2026-00001'), null);
    assert.strictEqual(normalizeRequestCode('48291'), null);
    assert.strictEqual(normalizeRequestCode(''), null);
    assert.strictEqual(normalizeRequestCode(null), null);
  });
});

describe('generateRandomCode', () => {
  test('produces 6-digit codes in [100000, 999999]', () => {
    for (let i = 0; i < 50; i += 1) {
      const code = generateRandomCode();
      assert.match(code, /^\d{6}$/);
      const n = Number(code);
      assert.ok(n >= 100000 && n <= 999999);
    }
  });
});

describe('validateCreateInput', () => {
  test('rejects an invalid Indian mobile with the canonical message', () => {
    const { service } = createService();
    const result = service.validateCreateInput(
      validPayload({ customerPhone: '12345' }),
      IDEMPOTENCY_KEY
    );
    assert.strictEqual(result.ok, false);
    const phoneError = result.errors.find((e) => e.field === 'customerPhone');
    assert.ok(phoneError, 'expected a customerPhone validation error');
    assert.strictEqual(
      phoneError.message,
      'Enter a valid 10-digit Indian mobile number.'
    );
  });

  test('normalizes a +91-prefixed phone to E.164', () => {
    const { service } = createService();
    const result = service.validateCreateInput(
      validPayload({ customerPhone: '+91 82109 31799' }),
      IDEMPOTENCY_KEY
    );
    assert.strictEqual(result.ok, true);
    assert.strictEqual(result.data.customerPhone, '+918210931799');
  });
});

describe('createEnquiry', () => {
  test('creates an UNDER_REVIEW enquiry with a BTB code and dispatches WhatsApp', async () => {
    const { service, dispatchCalls } = createService();

    const result = await service.createEnquiry(validPayload(), {
      idempotencyKey: IDEMPOTENCY_KEY,
      appOrigin: 'http://localhost:5174',
    });

    assert.strictEqual(result.ok, true);
    assert.strictEqual(result.isNew, true);
    assert.match(result.enquiry.requestCode, /^BTB-\d{6}$/);
    // Alias guarantee: one unified ID under every name.
    assert.strictEqual(result.enquiry.referenceCode, result.enquiry.requestCode);
    assert.strictEqual(result.enquiry.requestId, result.enquiry.requestCode);
    assert.strictEqual(result.enquiry.enquiryId, result.enquiry.requestCode);
    assert.strictEqual(result.enquiry.bookingId, result.enquiry.requestCode);
    assert.strictEqual(result.enquiry.status, 'UNDER_REVIEW');
    assert.strictEqual(result.enquiry.isBooked, false);
    assert.strictEqual(result.enquiry.isConfirmedBooking, false);
    assert.strictEqual(result.enquiry.customerPhone, '+918210931799');

    // Dispatch is fire-and-forget (setImmediate): the response returns
    // PENDING immediately; the background worker persists SENT async.
    // Wait enough event-loop turns for the queued setImmediate dispatch to
    // flush before asserting dispatchCalls and DB state.
    await new Promise((r) => setTimeout(r, 50));

    assert.strictEqual(result.whatsappAck.status, 'PENDING');
    assert.strictEqual(result.whatsappAck.phone, '+918210931799');
    assert.strictEqual(dispatchCalls.length, 1);
    assert.strictEqual(dispatchCalls[0].customerPhone, '+918210931799');

    const stages = result.enquiry.timeline.map((t) => t.stage);
    assert.ok(stages.includes('REQUEST_RECEIVED'));
    assert.ok(stages.includes('UNDER_REVIEW'));
  });

  test('is idempotent on X-Idempotency-Key: replay returns the same enquiry', async () => {
    const { service, prisma, dispatchCalls } = createService();

    const first = await service.createEnquiry(validPayload(), {
      idempotencyKey: IDEMPOTENCY_KEY,
      appOrigin: 'http://localhost:5174',
    });

    // Dispatch is fire-and-forget (setImmediate); wait for the queued dispatch
    // before the replay to make the "only once" assertion deterministic.
    await new Promise((r) => setTimeout(r, 0));

    const replay = await service.createEnquiry(validPayload(), {
      idempotencyKey: IDEMPOTENCY_KEY,
      appOrigin: 'http://localhost:5174',
    });

    assert.strictEqual(first.isNew, true);
    assert.strictEqual(replay.isNew, false);
    assert.strictEqual(replay.enquiry.requestCode, first.enquiry.requestCode);
    assert.strictEqual(prisma._rows.size, 1);
    assert.strictEqual(dispatchCalls.length, 1, 'WhatsApp must dispatch only once');
  });

  test('creates without an idempotency key: server mints a fallback UUID', async () => {
    const { service, prisma } = createService();

    const result = await service.createEnquiry(validPayload(), {
      appOrigin: 'http://localhost:5174',
    });

    assert.strictEqual(result.ok, true);
    assert.strictEqual(result.isNew, true);
    assert.match(result.enquiry.requestCode, /^BTB-\d{6}$/);
    const [row] = prisma._rows.values();
    assert.match(
      row.idempotencyKey,
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
    );
  });

  test('acknowledgment body carries the request code and /track/:code link', async () => {
    const { service } = createService();
    const result = await service.createEnquiry(validPayload(), {
      idempotencyKey: IDEMPOTENCY_KEY,
      appOrigin: 'http://localhost:5174',
    });

    const body = buildAcknowledgmentBody(result.enquiry, 'http://localhost:5174');
    assert.ok(body.includes(result.enquiry.requestCode));
    assert.ok(body.includes(`/track/${result.enquiry.requestCode}`));
  });
});

describe('getByCode', () => {
  test('finds the enquiry by full code and by bare digits', async () => {
    const { service } = createService();
    const created = await service.createEnquiry(validPayload(), {
      idempotencyKey: IDEMPOTENCY_KEY,
      appOrigin: 'http://localhost:5174',
    });
    const code = created.enquiry.requestCode;
    const digits = code.replace('BTB-', '');

    const byCode = await service.getByCode(code);
    const byDigits = await service.getByCode(digits);
    assert.strictEqual(byCode.requestCode, code);
    assert.strictEqual(byDigits.requestCode, code);
    assert.strictEqual(await service.getByCode('BTB-000000'), null);
    assert.strictEqual(byCode.isBooked, false);
  });
});

describe('updateStatus', () => {
  test('BOOKING_CONFIRMED flips isBooked, stores vehicle/driver, appends timeline', async () => {
    const { service } = createService();
    const created = await service.createEnquiry(validPayload(), {
      idempotencyKey: IDEMPOTENCY_KEY,
      appOrigin: 'http://localhost:5174',
    });
    const code = created.enquiry.requestCode;

    const updated = await service.updateStatus(code, {
      status: 'BOOKING_CONFIRMED',
      assignedVehicleNumber: 'BR09PA4821',
      assignedDriverName: 'Suresh Kumar',
      assignedDriverPhone: '9876543210',
      quotedAmountInr: 18500,
    });

    assert.strictEqual(updated.ok, true);
    assert.strictEqual(updated.enquiry.status, 'BOOKING_CONFIRMED');
    assert.strictEqual(updated.enquiry.isBooked, true);
    assert.strictEqual(updated.enquiry.isConfirmedBooking, true);
    assert.strictEqual(updated.enquiry.bookingId, code);
    assert.ok(updated.enquiry.confirmedAt, 'expected confirmedAt to be stamped');
    assert.strictEqual(updated.enquiry.assignedVehicleNumber, 'BR09PA4821');
    assert.strictEqual(updated.enquiry.assignedDriverName, 'Suresh Kumar');
    assert.strictEqual(updated.enquiry.assignedDriverPhone, '+919876543210');
    assert.strictEqual(updated.enquiry.quotedAmountInr, 18500);

    const confirmedStage = updated.enquiry.timeline.find(
      (t) => t.stage === 'BOOKING_CONFIRMED'
    );
    assert.ok(confirmedStage, 'expected a BOOKING_CONFIRMED timeline stage');
    // The stage the booking currently sits on is `active` (previous stages are
    // `completed`); it becomes completed once ops advances past it.
    assert.strictEqual(confirmedStage.active, true);
    assert.ok(confirmedStage.occurredAt, 'expected an occurredAt timestamp');
  });

  test('rejects an unknown status', async () => {
    const { service } = createService();
    const created = await service.createEnquiry(validPayload(), {
      idempotencyKey: IDEMPOTENCY_KEY,
      appOrigin: 'http://localhost:5174',
    });

    const bad = await service.updateStatus(created.enquiry.requestCode, {
      status: 'NOT_A_STATUS',
    });
    assert.strictEqual(bad.ok, false);
  });
});

describe('listForAdmin + statsForAdmin (Operations Console)', () => {
  test('ledger is newest-first, KPI buckets filter and count consistently', async () => {
    const { service } = createService();
    const a = await service.createEnquiry(validPayload({ customerName: 'Asha Verma' }), {
      idempotencyKey: IDEMPOTENCY_KEY,
      appOrigin: 'http://localhost:5174',
    });
    const b = await service.createEnquiry(
      validPayload({ customerName: 'Bikash Yadav', customerPhone: '9876543210' }),
      {
        idempotencyKey: '3f8a2c1e-9b4d-4a7e-8c5f-1d2e3a4b5c6e',
        appOrigin: 'http://localhost:5174',
      }
    );
    await service.confirmBooking(b.enquiry.requestCode, { quotedAmountInr: 12000 });

    const all = await service.listForAdmin({});
    assert.strictEqual(all.total, 2);
    assert.strictEqual(all.rows[0].referenceCode, b.enquiry.requestCode, 'newest first');
    assert.strictEqual(all.rows[0].customerPhone, '+919876543210', 'admin DTO keeps full phone');
    assert.strictEqual(all.rows[0].requestId, all.rows[0].referenceCode);
    assert.strictEqual(all.rows[1].referenceCode, a.enquiry.requestCode);

    const awaiting = await service.listForAdmin({ status: 'AWAITING_QUOTE' });
    assert.strictEqual(awaiting.total, 1);
    assert.strictEqual(awaiting.rows[0].referenceCode, a.enquiry.requestCode);

    const confirmed = await service.listForAdmin({ status: 'CONFIRMED' });
    assert.strictEqual(confirmed.total, 1);
    assert.strictEqual(confirmed.rows[0].status, 'BOOKING_CONFIRMED');
    assert.strictEqual(confirmed.rows[0].isConfirmedBooking, true);

    const bySearch = await service.listForAdmin({ search: 'Bikash' });
    assert.strictEqual(bySearch.total, 1);
    assert.strictEqual(bySearch.rows[0].referenceCode, b.enquiry.requestCode);

    const stats = await service.statsForAdmin();
    assert.strictEqual(stats.total, 2);
    assert.strictEqual(stats.awaitingQuote, 1);
    assert.strictEqual(stats.confirmed, 1);
    assert.strictEqual(stats.new, 0);
    // Buckets partition the ledger: sum of buckets === total.
    const bucketSum = ['new', 'awaitingQuote', 'quoteSent', 'accepted', 'rejected', 'confirmed']
      .reduce((s, k) => s + stats[k], 0);
    assert.strictEqual(bucketSum, stats.total);
  });
});

describe('confirmBooking (Operations Console, same ID)', () => {
  test('confirms without assignment: BOOKING_CONFIRMED, ID unchanged', async () => {
    const { service } = createService();
    const created = await service.createEnquiry(validPayload(), {
      idempotencyKey: IDEMPOTENCY_KEY,
      appOrigin: 'http://localhost:5174',
    });
    const code = created.enquiry.requestCode;

    const confirmed = await service.confirmBooking(code, { quotedAmountInr: 18500 });
    assert.strictEqual(confirmed.ok, true);
    assert.strictEqual(confirmed.enquiry.status, 'BOOKING_CONFIRMED');
    assert.strictEqual(confirmed.enquiry.referenceCode, code);
    assert.strictEqual(confirmed.enquiry.bookingId, code);
    assert.strictEqual(confirmed.enquiry.isConfirmedBooking, true);
    assert.ok(confirmed.enquiry.confirmedAt);
  });

  test('confirms with vehicle/driver attached: VEHICLE_ASSIGNED, ID unchanged', async () => {
    const { service } = createService();
    const created = await service.createEnquiry(validPayload(), {
      idempotencyKey: IDEMPOTENCY_KEY,
      appOrigin: 'http://localhost:5174',
    });
    const code = created.enquiry.requestCode;

    const confirmed = await service.confirmBooking(code, {
      assignedVehicleNumber: 'BR09PA4821',
      assignedDriverName: 'Suresh Kumar',
      assignedDriverPhone: '9876543210',
      quotedAmountInr: 18500,
    });
    assert.strictEqual(confirmed.ok, true);
    assert.strictEqual(confirmed.enquiry.status, 'VEHICLE_ASSIGNED');
    assert.strictEqual(confirmed.enquiry.bookingId, code);
    assert.strictEqual(confirmed.enquiry.assignedVehicleNumber, 'BR09PA4821');
  });
});
