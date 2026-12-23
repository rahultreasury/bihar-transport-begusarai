/**
 * Focused hardening tests for GET /api/admin/enquiries and
 * GET /api/admin/bookings.
 *
 * Covers:
 *   - request-scoped error diagnostics (request id, sanitized query logging,
 *     JSON-safe serialization, no stack/SQL/PII leakage in responses)
 *   - EnquiryService.listForAdmin strict pagination/filter/sort/date/search
 *     validation and nullable row mapping
 *   - adminEnquiryController success + error contracts
 *   - bookingController error delegation + centralized errorHandler responses
 *   - parseBookingQuery strict parsing
 *   - BookingRepository.listBookings query builder with a fake Prisma client
 */

const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');

const requestDiagnostics = require('../utils/requestDiagnostics');
const { toAdminEnquiryRow, onlyKnownRelations } = require('../dtos/EnquiryDTO');
const { parseBookingQuery } = require('../validators/bookingQuery');
const EnquiryService = require('../services/EnquiryService');
const { parsePickupDate } = EnquiryService;
const { logger } = require('../utils/logger');
const errorHandler = require('../middleware/errorHandler');
const { createBookingController } = require('../controllers/bookingController');
const adminEnquiryController = require('../controllers/adminEnquiryController');

/* -------------------------------------------------------------------------- */
/* Helpers                                                                    */
/* -------------------------------------------------------------------------- */

function makeRes() {
  const res = {
    statusCode: 200,
    headers: {},
    body: undefined,
    jsonCalls: 0,
    setHeader(name, value) {
      this.headers[String(name).toLowerCase()] = value;
    },
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(body) {
      this.body = body;
      this.jsonCalls += 1;
      return this;
    },
  };
  return res;
}

function makeReq(overrides = {}) {
  return {
    method: 'GET',
    url: '/api/admin/test',
    originalUrl: '/api/admin/test',
    query: {},
    user: { user_id: 1, role: 'admin' },
    id: 'pino-req-id',
    ...overrides,
  };
}

async function captureLog(action) {
  const calls = [];
  const original = logger.error;
  logger.error = (...args) => {
    calls.push(args);
  };
  try {
    await action();
  } finally {
    logger.error = original;
  }
  return calls;
}

function assertNoSensitiveText(value, needles) {
  const text = typeof value === 'string' ? value : JSON.stringify(value);
  for (const needle of needles) {
    assert.ok(
      !text.includes(needle),
      `response/log must not leak "${needle}": ${text}`
    );
  }
}

/* -------------------------------------------------------------------------- */
/* requestDiagnostics                                                         */
/* -------------------------------------------------------------------------- */

describe('utils/requestDiagnostics', () => {
  test('newRequestId is a short unpredictable server-owned id', () => {
    const ids = new Set();
    for (let i = 0; i < 50; i += 1) {
      const id = requestDiagnostics.newRequestId();
      assert.match(id, /^req_[0-9a-f]{8}$/);
      ids.add(id);
    }
    assert.ok(ids.size >= 45, 'request ids should not trivially collide');
  });

  test('safeQueryForLog keeps only allow-listed keys, redacts search terms, caps values', () => {
    const long = 'x'.repeat(300);
    const out = requestDiagnostics.safeQueryForLog(
      {
        page: '2',
        limit: long,
        status: 'NEW',
        search: 'Asha Verma 9876543210',
        q: 'secret customer',
        extra: 'must be dropped',
        arr: ['a', 'b'],
        obj: { secret: true },
      },
      ['page', 'limit', 'status', 'search', 'arr', 'obj']
    );

    assert.equal(out.page, '2');
    assert.equal(out.limit.length, 121); // 120 chars + ellipsis
    assert.equal(out.status, 'NEW');
    assert.equal(out.search, '[redacted]');
    assert.equal(out.q, '[redacted]');
    assert.equal(out.arr, '[array:2]');
    assert.equal(out.obj, '[object]');
    assert.equal('extra' in out, false);
    assertNoSensitiveText(out, ['Asha', '9876543210', 'secret customer']);
  });

  test('logEndpointError emits structured diagnostics without leaking search into params', () => {
    const logged = [];
    const fakeLogger = { error: (obj, msg) => logged.push({ obj, msg }) };
    const err = Object.assign(new Error('column enquiries.reference_code does not exist'), {
      name: 'PrismaClientKnownRequestError',
      code: 'P2022',
      stack: 'PrismaClientKnownRequestError: column enquiries.reference_code does not exist\n    at handler',
    });

    requestDiagnostics.logEndpointError(fakeLogger, {
      requestId: 'req_deadbeef',
      route: 'GET /api/admin/enquiries',
      method: 'GET',
      query: { page: '2', search: 'Asha 9876543210' },
      allowKeys: ['page', 'search'],
      err,
      tag: 'admin.enquiries.list.error',
    });

    assert.equal(logged.length, 1);
    const { obj, msg } = logged[0];
    assert.equal(msg, 'admin.enquiries.list.error');
    assert.equal(obj.requestId, 'req_deadbeef');
    assert.equal(obj.route, 'GET /api/admin/enquiries');
    assert.equal(obj.method, 'GET');
    assert.deepEqual(obj.params, { page: '2', search: '[redacted]' });
    assert.equal(obj.errorCode, 'P2022');
    assert.equal(obj.errorName, 'PrismaClientKnownRequestError');
    assert.match(obj.errorMessage, /reference_code/);
    assert.match(obj.stack, /PrismaClientKnownRequestError/);
    assert.equal(obj.err.code, 'P2022');
    // Raw search terms must not be persisted anywhere in params.
    assertNoSensitiveText(obj.params, ['Asha', '9876543210']);
  });

  test('attachRequestId preserves normal errors and wraps frozen errors / primitives', () => {
    const normal = new Error('boom');
    normal.code = 'P2022';
    const same = requestDiagnostics.attachRequestId(normal, 'req_11111111');
    assert.equal(same, normal);
    assert.equal(same.requestId, 'req_11111111');
    assert.equal(same.code, 'P2022');

    const frozen = Object.freeze(
      Object.assign(new Error('frozen'), { code: 'P1001', name: 'PrismaClientInitializationError' })
    );
    const wrapped = requestDiagnostics.attachRequestId(frozen, 'req_22222222');
    assert.notEqual(wrapped, frozen);
    assert.equal(wrapped.requestId, 'req_22222222');
    assert.equal(wrapped.code, 'P1001');
    assert.equal(wrapped.name, 'PrismaClientInitializationError');
    assert.equal(wrapped.message, 'frozen');

    const primitive = requestDiagnostics.attachRequestId('plain string failure', 'req_33333333');
    assert.equal(primitive.requestId, 'req_33333333');
    assert.equal(primitive.message, 'plain string failure');
  });

  test('toJsonSafe converts BigInt/Decimal/Date and handles invalid/cyclic values', () => {
    const circular = { name: 'loop' };
    circular.self = circular;

    const decimalLike = { toJSON: () => '12345.67' };
    const input = {
      smallBig: 42n,
      largeBig: 999999999999999999999999n,
      decimal: decimalLike,
      date: new Date('2026-05-01T12:34:56.000Z'),
      badNumber: Number.NaN,
      infinite: Number.POSITIVE_INFINITY,
      undef: undefined,
      nested: { ok: true, missing: undefined },
      list: [1n, undefined, Number.NaN, new Date('2026-01-01T00:00:00.000Z')],
      circular,
    };

    const safe = requestDiagnostics.toJsonSafe(input);
    assert.equal(safe.smallBig, 42);
    assert.equal(safe.largeBig, '999999999999999999999999');
    assert.equal(safe.decimal, '12345.67');
    assert.equal(safe.date, '2026-05-01T12:34:56.000Z');
    assert.equal(safe.badNumber, null);
    assert.equal(safe.infinite, null);
    assert.equal('undef' in safe, false);
    assert.deepEqual(safe.nested, { ok: true });
    assert.deepEqual(safe.list, [1, null, null, '2026-01-01T00:00:00.000Z']);
    assert.equal(safe.circular.self, null);
    assert.doesNotThrow(() => JSON.stringify(safe));

    assert.equal(requestDiagnostics.toJsonSafe(null), null);
    assert.equal(requestDiagnostics.toJsonSafe(undefined), undefined);
    assert.equal(requestDiagnostics.toJsonSafe(new Date('invalid')), null);
  });
});

/* -------------------------------------------------------------------------- */
/* EnquiryDTO nullable guards                                                 */
/* -------------------------------------------------------------------------- */

describe('dtos/EnquiryDTO hardening', () => {
  test('toAdminEnquiryRow(null) stays shape-compatible with null fields', () => {
    const row = toAdminEnquiryRow(null);
    assert.deepEqual(
      Object.keys(row).sort(),
      [
        'assigned_driver_id',
        'assigned_driver_name',
        'assigned_vehicle_id',
        'assigned_vehicle_number',
        'booking_number',
        'created_at',
        'customer_mobile',
        'customer_name',
        'distance_km',
        'drop_location',
        'enquiry_id',
        'enquiry_number',
        'estimated_price_max',
        'estimated_price_min',
        'final_quoted_price',
        'material',
        'pickup_date',
        'pickup_location',
        'pickup_time',
        'price_status',
        'quantity',
        'quantity_unit',
        'reference_code',
        'requested_vehicle_name',
        'status',
        'trip_id',
        'updated_at',
        'weight',
        'weight_unit',
      ].sort()
    );
    for (const value of Object.values(row)) assert.equal(value, null);
  });

  test('toAdminEnquiryRow maps nullable relations and invalid numeric strings safely', () => {
    const row = toAdminEnquiryRow({
      enquiry_id: 7,
      enquiry_number: 'BTB-2026-0007',
      reference_code: '',
      customer_name: 'Asha',
      customer_mobile: '9876543210',
      quantity: '12.5',
      weight: 'not-a-number',
      estimated_price_min: '100.50',
      estimated_price_max: '',
      final_quoted_price: undefined,
      assignedDriver: null,
      booking: null,
      created_at: new Date('2026-05-01T00:00:00.000Z'),
      updated_at: null,
    });

    assert.equal(row.enquiry_id, 7);
    assert.equal(row.reference_code, 'BTB-2026-0007');
    assert.equal(row.quantity, 12.5);
    assert.equal(row.weight, null);
    assert.equal(row.estimated_price_min, 100.5);
    assert.equal(row.estimated_price_max, null);
    assert.equal(row.final_quoted_price, null);
    assert.equal(row.assigned_driver_name, null);
    assert.equal(row.booking_number, null);
    assert.equal(row.trip_id, null);
    assert.equal(row.updated_at, null);
    assert.deepEqual(row.created_at, new Date('2026-05-01T00:00:00.000Z'));
  });

  test('toAdminEnquiryRow exposes only a positive integer trip_id additively', () => {
    assert.equal(toAdminEnquiryRow({ trip_id: 42 }).trip_id, 42);
    assert.equal(toAdminEnquiryRow({ trip_id: '42' }).trip_id, 42);
    for (const bad of [0, -1, '0', ':tripId', 'abc', null, undefined, 1.5]) {
      assert.equal(toAdminEnquiryRow({ trip_id: bad }).trip_id, null, String(bad));
    }
  });

  test('onlyKnownRelations drops unknown relations and keeps known ones', () => {
    const relations = {
      assignedDriver: { select: { driver_id: true } },
      booking: { select: { booking_id: true } },
      nonexistentRelationXYZ: { select: { id: true } },
    };
    const filtered = onlyKnownRelations('Enquiry', relations);
    assert.ok(filtered.assignedDriver);
    assert.ok(filtered.booking);
    assert.equal('nonexistentRelationXYZ' in filtered, false);

    // Unknown model falls back to the supplied map unchanged.
    const fallback = onlyKnownRelations('NotARealModel', relations);
    assert.equal(fallback, relations);
  });
});

/* -------------------------------------------------------------------------- */
/* EnquiryService.listForAdmin                                                */
/* -------------------------------------------------------------------------- */

describe('EnquiryService.listForAdmin hardening', () => {
  function makeService(rows = [], total = 0) {
    const calls = { findMany: [], count: [] };
    const prisma = {
      enquiry: {
        findMany: async (args) => {
          calls.findMany.push(args);
          return rows;
        },
        count: async (args) => {
          calls.count.push(args);
          return total;
        },
      },
    };
    const svc = Object.create(EnquiryService.EnquiryService.prototype);
    svc.prisma = prisma;
    return { svc, calls };
  }

  function sampleRow(overrides = {}) {
    return {
      enquiry_id: 1,
      enquiry_number: 'BTB-2026-0001',
      reference_code: null,
      customer_name: 'Asha',
      customer_mobile: '9876543210',
      quantity: '5',
      estimated_price_min: '100',
      estimated_price_max: '200',
      final_quoted_price: null,
      status: 'ENQUIRY_SUBMITTED',
      price_status: 'NOT_QUOTED',
      pickup_date: new Date('2026-05-01T00:00:00.000Z'),
      pickup_time: '10:00',
      created_at: new Date('2026-05-01T00:00:00.000Z'),
      updated_at: new Date('2026-05-01T00:00:00.000Z'),
      assignedDriver: null,
      booking: null,
      ...overrides,
    };
  }

  test('defaults pagination, selects only known relations, and maps rows safely', async () => {
    const { svc, calls } = makeService([sampleRow()], 38);
    const result = await svc.listForAdmin({});

    assert.equal(calls.findMany.length, 1);
    const args = calls.findMany[0];
    assert.deepEqual(args.orderBy, [{ created_at: 'desc' }, { enquiry_id: 'desc' }]);
    assert.equal(args.skip, 0);
    assert.equal(args.take, 25);
    assert.ok(args.select.assignedDriver.select.driver_name);
    assert.ok(args.select.booking.select.booking_number);
    assert.equal('assignedVehicle' in args.select, false);
    assert.equal('include' in args, false);
    assert.equal('quotation' in args.select, false);
    assert.deepEqual(calls.count[0].where, {});
    assert.equal(result.total, 38);
    assert.equal(result.page, 1);
    assert.equal(result.pageSize, 25);
    assert.equal(result.totalPages, 2);
    assert.equal(result.rows.length, 1);
    assert.equal(result.rows[0].reference_code, 'BTB-2026-0001');
    assert.equal(result.rows[0].quantity, 5);
  });

  test('listForAdmin adds the earliest canonical trip_id in one batched Trip read', async () => {
    const rows = [
      sampleRow({ enquiry_id: 11, booking_id: null }),
      sampleRow({ enquiry_id: 12, booking_id: 55 }),
      sampleRow({ enquiry_id: 13, booking_id: null }),
    ];
    const tripCalls = [];
    const prisma = {
      enquiry: {
        findMany: async () => rows,
        count: async () => rows.length,
      },
      trip: {
        findMany: async (args) => {
          tripCalls.push(args);
          return [
            { trip_id: 98, enquiry_id: 11, booking_id: null },
            { trip_id: 99, enquiry_id: 11, booking_id: null },
            { trip_id: 100, enquiry_id: null, booking_id: 55 },
          ];
        },
      },
    };
    const svc = Object.create(EnquiryService.EnquiryService.prototype);
    svc.prisma = prisma;

    const result = await svc.listForAdmin({});

    assert.equal(tripCalls.length, 1, 'one batched Trip query per page');
    assert.deepEqual(tripCalls[0].orderBy, { trip_id: 'asc' });
    assert.deepEqual(tripCalls[0].where.OR, [
      { enquiry_id: { in: [11, 12, 13] } },
      { booking_id: { in: [55] } },
    ]);
    assert.equal(result.rows[0].trip_id, 98, 'earliest Trip for the enquiry wins');
    assert.equal(result.rows[1].trip_id, 100, 'booking_id finds the Trip when enquiry_id is not set');
    assert.equal(result.rows[2].trip_id, null, 'no Trip stays null');
    // Existing identifiers are untouched.
    assert.equal(result.rows[1].reference_code, 'BTB-2026-0001');
    assert.equal(result.rows[1].booking_number, null);
  });

  test('strict pagination parsing ignores arrays, floats, scientific notation, negatives and overflow', async () => {
    const cases = [
      [{ page: '2abc', page_size: '1e2' }, 1, 25, 0, 25],
      [{ page: '-2', page_size: '0' }, 1, 25, 0, 25],
      [{ page: '999999999999999999999', page_size: '500' }, 1, 100, 0, 100],
      [{ page: ['1', '2'], page_size: null }, 1, 25, 0, 25],
      [{ page: ' 2 ', page_size: ' 10 ' }, 2, 10, 10, 10],
      [{ page: '3', limit: '7' }, 3, 7, 14, 7],
      [{ page_size: '', limit: '15' }, 1, 15, 0, 15],
      [{ page_size: 0, limit: 12 }, 1, 25, 0, 25],
    ];

    for (const [query, expectedPage, expectedSize, expectedSkip, expectedTake] of cases) {
      const { svc, calls } = makeService([], 0);
      const result = await svc.listForAdmin(query);
      assert.equal(result.page, expectedPage, JSON.stringify(query));
      assert.equal(result.pageSize, expectedSize, JSON.stringify(query));
      assert.equal(calls.findMany[0].skip, expectedSkip, JSON.stringify(query));
      assert.equal(calls.findMany[0].take, expectedTake, JSON.stringify(query));
    }
  });

  test('status/filter aliases map only to allow-listed enums; unknown values are ignored', async () => {
    for (const [query, expected] of [
      [{ status: 'new' }, { in: ['ENQUIRY_SUBMITTED'] }],
      [{ status: 'reviewing' }, { in: ['ADMIN_REVIEW', 'ASSIGNMENT_PENDING'] }],
      [{ filter: 'quote_pending' }, { in: ['QUOTE_READY'] }],
      [{ status: 'CUSTOMER_ACCEPTED' }, 'CUSTOMER_ACCEPTED'],
      [{ status: 'bogus_status; DROP TABLE x' }, undefined],
      [{ status: 'ALL', filter: 'new' }, { in: ['ENQUIRY_SUBMITTED'] }],
      [{ status: { in: ['ENQUIRY_SUBMITTED'] } }, undefined],
    ]) {
      const { svc, calls } = makeService();
      await svc.listForAdmin(query);
      assert.deepEqual(calls.findMany[0].where.status, expected, JSON.stringify(query));
    }
  });

  test('price_status, sort and date filters are allow-listed and validated', async () => {
    const { svc, calls } = makeService();
    await svc.listForAdmin({
      price_status: 'quoted',
      sort: '-created_at',
    });
    assert.equal(calls.findMany[0].where.price_status, 'QUOTED');
    assert.deepEqual(calls.findMany[0].orderBy, [
      { created_at: 'desc' },
      { enquiry_id: 'desc' },
    ]);

    const invalid = makeService();
    await invalid.svc.listForAdmin({
      price_status: 'DROP',
      sort: '-password_hash',
      pickup_date_from: '2026-02-31',
      pickup_date_to: '2026-13-01',
    });
    assert.equal(invalid.calls.findMany[0].where.price_status, undefined);
    assert.deepEqual(invalid.calls.findMany[0].orderBy, [
      { created_at: 'desc' },
      { enquiry_id: 'desc' },
    ]);
    assert.equal(invalid.calls.findMany[0].where.pickup_date, undefined);

    const inverted = makeService();
    await inverted.svc.listForAdmin({
      pickup_date_from: '2026-06-10',
      pickup_date_to: '2026-06-01',
    });
    assert.equal(inverted.calls.findMany[0].where.pickup_date, undefined);

    const exact = makeService();
    await exact.svc.listForAdmin({
      pickup_date: '2026-05-10',
      sort: 'enquiry_number',
    });
    assert.equal(
      exact.calls.findMany[0].where.pickup_date.gte.toISOString(),
      '2026-05-10T00:00:00.000Z'
    );
    assert.equal(
      exact.calls.findMany[0].where.pickup_date.lte.toISOString(),
      '2026-05-10T00:00:00.000Z'
    );
    assert.deepEqual(exact.calls.findMany[0].orderBy, [
      { enquiry_number: 'asc' },
      { enquiry_id: 'desc' },
    ]);

    assert.equal(parsePickupDate('2026-02-29'), null);
    assert.equal(parsePickupDate('2024-02-29').toISOString(), '2024-02-29T00:00:00.000Z');
    assert.equal(parsePickupDate('2026-01-01T23:59:59Z').toISOString(), '2026-01-01T00:00:00.000Z');
    assert.equal(parsePickupDate(''), null);
  });

  test('search term matches mobile only when the term contains digits', async () => {
    const nameOnly = makeService();
    await nameOnly.svc.listForAdmin({ search: 'Asha', limit: '999999' });
    const orName = nameOnly.calls.findMany[0].where.OR;
    assert.ok(Array.isArray(orName));
    assert.equal(orName.some((cond) => cond.customer_mobile), false);
    assert.equal(nameOnly.calls.findMany[0].take, 100);

    const withPhone = makeService();
    await withPhone.svc.listForAdmin({ search: 'Asha 98765-43210', q: 'ignored' });
    const orPhone = withPhone.calls.findMany[0].where.OR;
    assert.ok(orPhone.some((cond) => cond.customer_mobile?.contains === '9876543210'));
    assert.equal(withPhone.calls.findMany[0].where.OR[0].enquiry_number.contains, 'ASHA 98765-43210');
  });

  test('Prisma errors propagate unchanged to the controller', async () => {
    const failure = Object.assign(new Error('column enquiries.reference_code does not exist'), {
      code: 'P2022',
      name: 'PrismaClientKnownRequestError',
    });
    const svc = Object.create(EnquiryService.EnquiryService.prototype);
    svc.prisma = {
      enquiry: {
        findMany: async () => {
          throw failure;
        },
        count: async () => 0,
      },
    };
    await assert.rejects(() => svc.listForAdmin(), (err) => err === failure);
  });

  test('loadForAdmin attaches trip_id by enquiry_id or booking_id without changing the row', async () => {
    const enquiry = { enquiry_id: 7, booking_id: 55, reference_code: 'BTB-0007' };
    const svc = Object.create(EnquiryService.EnquiryService.prototype);
    svc.prisma = {
      enquiry: {
        findUnique: async () => enquiry,
      },
      trip: {
        findMany: async ({ where }) => {
          assert.deepEqual(where.OR, [
            { enquiry_id: { in: [7] } },
            { booking_id: { in: [55] } },
          ]);
          return [{ trip_id: 301, enquiry_id: 7, booking_id: 55 }];
        },
      },
    };
    const loaded = await svc.loadForAdmin(7);
    assert.equal(loaded.trip_id, 301);
    assert.equal(loaded.enquiry_id, 7);
    assert.equal(loaded.reference_code, 'BTB-0007');
  });

  test('_mapStatusFilter maps known chips and yields empty array for unknown', () => {
    const svc = Object.create(EnquiryService.EnquiryService.prototype);
    assert.deepEqual(svc._mapStatusFilter('new'), ['ENQUIRY_SUBMITTED']);
    assert.deepEqual(svc._mapStatusFilter('confirmed'), ['CONFIRMED', 'IN_PROGRESS', 'COMPLETED']);
    assert.deepEqual(svc._mapStatusFilter('unknown'), []);
  });
});

/* -------------------------------------------------------------------------- */
/* adminEnquiryController error contract                                      */
/* -------------------------------------------------------------------------- */

describe('GET /api/admin/enquiries — controller error contract', () => {
  test('returns generic 500 with only requestId and no leaked SQL/PII', async () => {
    const failure = Object.assign(
      new Error('column enquiries.reference_code does not exist — SELECT password FROM clients'),
      {
        code: 'P2022',
        name: 'PrismaClientKnownRequestError',
        meta: { modelName: 'Enquiry', column: 'reference_code', count: 7n },
        stack: 'PrismaClientKnownRequestError: column enquiries.reference_code does not exist\n    at PrismaClient._request',
      }
    );
    const original = EnquiryService.listForAdmin;
    EnquiryService.listForAdmin = async () => {
      throw failure;
    };

    const req = makeReq({
      query: { page: '2', page_size: '10', search: 'Asha 9876543210' },
      originalUrl: '/api/admin/enquiries?page=2&page_size=10&search=Asha',
    });
    const res = makeRes();
    let nextCalled = false;

    const logs = await captureLog(async () => {
      try {
        await adminEnquiryController.listEnquiries(req, res, () => {
          nextCalled = true;
        });
      } finally {
        EnquiryService.listForAdmin = original;
      }
    });

    assert.equal(nextCalled, false);
    assert.equal(res.statusCode, 500);
    assert.equal(res.jsonCalls, 1);
    // Unexpected server errors return ONLY the generic contract + requestId.
    assert.deepEqual(Object.keys(res.body).sort(), ['error', 'requestId']);
    assert.equal(res.body.error, 'Internal server error');
    assert.match(res.body.requestId, /^req_[0-9a-f]{8}$/);
    assert.equal(res.headers['x-request-id'], res.body.requestId);
    assertNoSensitiveText(res.body, [
      'reference_code',
      'SELECT',
      'password',
      'PrismaClientKnownRequestError',
      'Asha',
      '9876543210',
      '    at ',
    ]);

    assert.equal(logs.length, 1);
    const [logObj, logMsg] = logs[0];
    assert.equal(logMsg, 'admin.enquiries.list.error');
    assert.equal(logObj.requestId, res.body.requestId);
    assert.equal(logObj.method, 'GET');
    assert.equal(logObj.path, '/api/admin/enquiries');
    assert.equal(logObj.route, 'GET /api/admin/enquiries');
    assert.deepEqual(logObj.sanitizedQuery, {
      page: '2',
      page_size: '10',
      search: '[redacted]',
    });
    assert.deepEqual(logObj.params, logObj.sanitizedQuery);
    assert.equal(logObj.errName, 'PrismaClientKnownRequestError');
    assert.equal(logObj.errCode, 'P2022');
    assert.deepEqual(logObj.errMeta, { modelName: 'Enquiry', column: 'reference_code', count: 7 });
    assert.equal(logObj.errorCode, 'P2022');
    assert.match(logObj.errMessage, /reference_code/);
    assert.match(logObj.errStack, /PrismaClientKnownRequestError/);
    assert.match(logObj.stack, /PrismaClientKnownRequestError/);
    assertNoSensitiveText(logObj.sanitizedQuery, ['Asha', '9876543210']);
  });

  test('routes the error log through req.log.error when pino-http provides one', async () => {
    const failure = Object.assign(new Error('column enquiries.source does not exist'), {
      name: 'PrismaClientKnownRequestError',
      code: 'P2022',
      meta: { modelName: 'Enquiry', column: 'source' },
    });
    const original = EnquiryService.listForAdmin;
    EnquiryService.listForAdmin = async () => {
      throw failure;
    };
    const scopedCalls = [];
    const req = makeReq({
      query: { page: '1', page_size: '100' },
      originalUrl: '/api/admin/enquiries?page=1&page_size=100',
      log: {
        error: (obj, msg) => scopedCalls.push({ obj, msg }),
      },
    });
    const res = makeRes();

    const globalLogs = await captureLog(async () => {
      try {
        await adminEnquiryController.listEnquiries(req, res, () => {});
      } finally {
        EnquiryService.listForAdmin = original;
      }
    });

    assert.equal(globalLogs.length, 0, 'must not bypass the request-scoped logger');
    assert.equal(scopedCalls.length, 1);
    assert.equal(scopedCalls[0].msg, 'admin.enquiries.list.error');
    assert.equal(scopedCalls[0].obj.requestId, res.body.requestId);
    assert.equal(scopedCalls[0].obj.method, 'GET');
    assert.equal(scopedCalls[0].obj.path, '/api/admin/enquiries');
    assert.deepEqual(scopedCalls[0].obj.sanitizedQuery, {
      page: '1',
      page_size: '100',
    });
    assert.equal(scopedCalls[0].obj.errName, 'PrismaClientKnownRequestError');
    assert.equal(scopedCalls[0].obj.errCode, 'P2022');
    assert.deepEqual(scopedCalls[0].obj.errMeta, {
      modelName: 'Enquiry',
      column: 'source',
    });
    assert.equal(typeof scopedCalls[0].obj.errMessage, 'string');
    assert.equal(typeof scopedCalls[0].obj.errStack, 'string');
  });

  test('database connection errors keep the 503 contract via next(error)', async () => {
    const offline = Object.assign(new Error("Can't reach database server at db.example.neon.tech"), {
      code: 'P1001',
      name: 'PrismaClientInitializationError',
    });
    const original = EnquiryService.listForAdmin;
    EnquiryService.listForAdmin = async () => {
      throw offline;
    };

    const req = makeReq({ query: { page: '1', limit: '25' } });
    const res = makeRes();
    let nextErr = null;

    await captureLog(async () => {
      try {
        await adminEnquiryController.listEnquiries(req, res, (err) => {
          nextErr = err;
        });
      } finally {
        EnquiryService.listForAdmin = original;
      }
    });

    assert.equal(nextErr, offline);
    assert.match(nextErr.requestId, /^req_[0-9a-f]{8}$/);
    assert.equal(res.headers['x-request-id'], nextErr.requestId);
    assert.equal(res.jsonCalls, 0);

    const handlerRes = makeRes();
    const handlerLogs = await captureLog(() => {
      errorHandler(nextErr, req, handlerRes, () => {});
    });
    assert.equal(handlerRes.statusCode, 503);
    assert.equal(handlerRes.body.success, false);
    assert.equal(handlerRes.body.errorCode, 'SERVICE_UNAVAILABLE');
    assert.equal(handlerRes.body.requestId, nextErr.requestId);
    assertNoSensitiveText(handlerRes.body, ['PrismaClientInitializationError', 'neon.tech', '    at ']);
    assert.equal(handlerLogs.length, 1);
    assert.equal(handlerLogs[0][0].requestId, nextErr.requestId);
  });

  test('success response serializes BigInt/Decimal/Date rows without crashing', async () => {
    const original = EnquiryService.listForAdmin;
    EnquiryService.listForAdmin = async () => ({
      rows: [
        {
          enquiry_id: 4,
          reference_code: 'BTB-ABC123',
          quantity: 5n,
          estimated_price_min: { toJSON: () => '99.50' },
          created_at: new Date('2026-05-02T00:00:00.000Z'),
        },
      ],
      total: 1,
      page: 1,
      pageSize: 25,
      totalPages: 1,
    });

    const res = makeRes();
    await captureLog(async () => {
      try {
        await adminEnquiryController.listEnquiries(makeReq(), res, () => {});
      } finally {
        EnquiryService.listForAdmin = original;
      }
    });

    assert.equal(res.statusCode, 200);
    assert.equal(res.body.success, true);
    assert.equal(res.body.data[0].quantity, 5);
    assert.equal(res.body.data[0].estimated_price_min, '99.50');
    assert.equal(res.body.data[0].created_at, '2026-05-02T00:00:00.000Z');
    assert.deepEqual(res.body.pagination, {
      total: 1,
      page: 1,
      page_size: 25,
      total_pages: 1,
    });
  });
});

/* -------------------------------------------------------------------------- */
/* bookingController error contract + errorHandler                            */
/* -------------------------------------------------------------------------- */

describe('GET /api/admin/bookings — error contract', () => {
  test('forwards failure with requestId and errorHandler returns generic 500 without leaks', async () => {
    const failure = Object.assign(
      new Error('column bookings.reference_code does not exist — SELECT * FROM users WHERE password_hash = ...'),
      {
        name: 'PrismaClientKnownRequestError',
        code: 'P2022',
        meta: { modelName: 'Booking', column: 'reference_code' },
        stack: 'PrismaClientKnownRequestError: column bookings.reference_code does not exist\n    at PrismaClient',
      }
    );
    const controller = createBookingController({
      queryService: {
        listBookings: async () => {
          throw failure;
        },
      },
    });
    const req = makeReq({
      query: { page: '1', limit: '20', search: 'patna customer 9876543210' },
      originalUrl: '/api/admin/bookings?page=1&limit=20&search=patna',
    });
    const res = makeRes();
    let nextErr = null;

    const logs = await captureLog(async () => {
      await controller.listBookings(req, res, (err) => {
        nextErr = err;
      });
    });

    assert.equal(nextErr, failure);
    assert.match(nextErr.requestId, /^req_[0-9a-f]{8}$/);
    assert.equal(res.headers['x-request-id'], nextErr.requestId);
    assert.equal(res.jsonCalls, 0);
    assert.equal(logs.length, 1);
    assert.equal(logs[0][1], 'admin.bookings.list.error');
    assert.equal(logs[0][0].path, '/api/admin/bookings');
    assert.equal(logs[0][0].errCode, 'P2022');
    assert.deepEqual(logs[0][0].errMeta, { modelName: 'Booking', column: 'reference_code' });
    assert.deepEqual(logs[0][0].sanitizedQuery.search, '[redacted]');
    assertNoSensitiveText(logs[0][0].sanitizedQuery, ['patna customer', '9876543210']);

    const handlerRes = makeRes();
    const handlerLogs = await captureLog(() => {
      errorHandler(nextErr, req, handlerRes, () => {});
    });
    assert.equal(handlerRes.statusCode, 500);
    assert.deepEqual(Object.keys(handlerRes.body).sort(), ['error', 'requestId']);
    assert.equal(handlerRes.body.error, 'Internal server error');
    assert.equal(handlerRes.body.requestId, nextErr.requestId);
    assert.equal(handlerRes.headers['x-request-id'], nextErr.requestId);
    assertNoSensitiveText(handlerRes.body, [
      'reference_code',
      'password_hash',
      'PrismaClientKnownRequestError',
      'patna customer',
      '    at ',
    ]);
    assert.equal(handlerLogs.length, 1);
    const handlerLog = handlerLogs[0][0];
    assert.equal(handlerLog.requestId, nextErr.requestId);
    assert.equal(handlerLog.method, 'GET');
    assert.equal(handlerLog.path, '/api/admin/bookings');
    assert.deepEqual(handlerLog.sanitizedQuery, {
      page: '1',
      limit: '20',
      search: '[redacted]',
    });
    assert.equal(handlerLog.errName, 'PrismaClientKnownRequestError');
    assert.equal(handlerLog.errCode, 'P2022');
    assert.deepEqual(handlerLog.errMeta, { modelName: 'Booking', column: 'reference_code' });
    assert.match(handlerLog.errMessage, /column bookings\.reference_code/);
    assert.match(handlerLog.errStack, /PrismaClientKnownRequestError/);
    // Central handler never logs raw query strings (may contain search/PII)
    // and always exposes non-AppError failures as a generic 500 message.
    assert.equal(handlerLog.url, '/api/admin/bookings');
    assert.equal(handlerLog.route, 'GET /api/admin/bookings');
    assert.equal(handlerLog.code, 'P2022');
  });

  test('success response serializes BigInt/Decimal/Date booking rows', async () => {
    const controller = createBookingController({
      queryService: {
        listBookings: async () => ({
          data: [
            {
              booking_id: 10,
              booking_number: 'BTB-10',
              final_price: { toJSON: () => '1500.25' },
              created_at: new Date('2026-05-03T00:00:00.000Z'),
            },
          ],
          pagination: { page: 1, limit: 20, total: 1, pages: 1 },
        }),
      },
    });
    const res = makeRes();
    await controller.listBookings(makeReq(), res, () => {});
    assert.equal(res.statusCode, 200);
    assert.equal(res.body.success, true);
    assert.equal(res.body.data[0].final_price, '1500.25');
    assert.equal(res.body.data[0].created_at, '2026-05-03T00:00:00.000Z');
  });
});

/* -------------------------------------------------------------------------- */
/* validators/bookingQuery strictness                                         */
/* -------------------------------------------------------------------------- */

describe('validators/bookingQuery — strict parsing', () => {
  test('applies safe defaults and accepts valid query params', () => {
    const defaults = parseBookingQuery({});
    assert.equal(defaults.error, undefined);
    assert.equal(defaults.data.page, 1);
    assert.equal(defaults.data.limit, 20);

    const ok = parseBookingQuery({
      page: '2',
      limit: '50',
      status: 'confirmed',
      quote_status: 'actionable,PENDING',
      sort_by: 'booking_number',
      sort_order: 'asc',
      stage: 'DATA_ATTENTION',
      assignment: 'assigned',
      date_from: '2024-02-29',
      date_to: '2024-03-01',
      price_min: '100',
      price_max: '500',
    });
    assert.equal(ok.error, undefined);
    assert.equal(ok.data.page, 2);
    assert.equal(ok.data.limit, 50);
    assert.equal(ok.data.sort_by, 'booking_number');
    assert.equal(ok.data.stage, 'DATA_ATTENTION');
    assert.equal(ok.data.assignment, 'assigned');
  });

  test('rejects malformed pagination instead of coercing weird values', () => {
    for (const bad of [
      { page: '1e2' },
      { page: '2.5' },
      { page: '0x10' },
      { page: '-1' },
      { page: 'abc' },
      { page: ['1', '2'] },
      { page: '' },
      { limit: '0' },
      { limit: '101' },
      { limit: '20abc' },
      { limit: { $gt: 0 } },
    ]) {
      const { error } = parseBookingQuery(bad);
      assert.ok(error, `expected validation error for ${JSON.stringify(bad)}`);
    }
  });

  test('rejects invalid statuses, quote statuses, sort, stage, cardFilter, dates and price range', () => {
    for (const bad of [
      { status: 'not_a_status' },
      { quote_status: 'NOPE' },
      { quote_status: 'PENDING,NOPE' },
      { sort_by: 'password_hash' },
      { stage: 'UNKNOWN_STAGE' },
      { cardFilter: 'unknownCard' },
      { date_from: '2026-02-31' },
      { date_to: '2026-02-29' },
      { date_from: '2026-05-10', date_to: '2026-05-01' },
      { date_from: '2026-5-1' },
      { price_min: '100', price_max: '50' },
      { price_min: '-1' },
      { assignment: 'anything' },
    ]) {
      const { error } = parseBookingQuery(bad);
      assert.ok(error, `expected validation error for ${JSON.stringify(bad)}`);
    }
  });
});

/* -------------------------------------------------------------------------- */
/* BookingRepository.listBookings query builder                               */
/* -------------------------------------------------------------------------- */

const PRISMA_PATH = path.resolve(__dirname, '..', 'config', 'prisma.js');
const REPO_PATH = path.resolve(__dirname, '..', 'repositories', 'BookingRepository.js');

async function withFakeBookingPrisma(fake, fn) {
  const prevPrisma = require.cache[PRISMA_PATH];
  const prevRepo = require.cache[REPO_PATH];
  require.cache[PRISMA_PATH] = {
    id: PRISMA_PATH,
    filename: PRISMA_PATH,
    loaded: true,
    exports: { prisma: fake },
  };
  delete require.cache[REPO_PATH];
  try {
    const BookingRepository = require(REPO_PATH);
    return await fn(new BookingRepository());
  } finally {
    if (prevPrisma) require.cache[PRISMA_PATH] = prevPrisma;
    else delete require.cache[PRISMA_PATH];
    if (prevRepo) require.cache[REPO_PATH] = prevRepo;
    else delete require.cache[REPO_PATH];
  }
}

function makeFakeBookingPrisma(rows = [], total = 0) {
  const calls = { bookingFindMany: [], bookingCount: [] };
  const fake = {
    booking: {
      findMany: async (args) => {
        calls.bookingFindMany.push(args);
        return args?.select ? [] : rows;
      },
      count: async (args) => {
        calls.bookingCount.push(args);
        return total;
      },
    },
    financialTransaction: { findMany: async () => [] },
    vehicleHire: { findMany: async () => [] },
    trip: { findMany: async () => [] },
    tripDocument: { findMany: async () => [] },
  };
  return { fake, calls };
}

describe('BookingRepository.listBookings — hardened query builder', () => {
  test('sanitizes pagination and optional numeric/text/date filters', async () => {
    const { fake, calls } = makeFakeBookingPrisma([], 0);
    await withFakeBookingPrisma(fake, async (repo) => {
      const result = await repo.listBookings({
        page: '2abc',
        limit: '500000000000000000000',
        partner_id: '5',
        driver_id: 'NaN',
        vehicle_id: '-5',
        archived: 'false',
        price_min: 'not-a-number',
        price_max: '500',
        date_from: '2026-01-01',
        date_to: '   ',
        goods_type: 'Steel',
      });

      assert.equal(result.pagination.page, 1);
      assert.equal(result.pagination.limit, 20);
      assert.equal(calls.bookingFindMany[0].skip, 0);
      assert.equal(calls.bookingFindMany[0].take, 20);
      const where = calls.bookingFindMany[0].where;
      assert.equal(where.archived_at, null);
      assert.equal(where.partner_id, 5);
      assert.equal('driver_id' in where, false);
      assert.equal('vehicle_id' in where, false);
      assert.deepEqual(where.final_price, { lte: 500 });
      assert.deepEqual(where.pickup_date, { gte: '2026-01-01' });
      assert.deepEqual(where.goods_type, { contains: 'Steel', mode: 'insensitive' });
      assert.doesNotThrow(() => JSON.stringify(where));
    });
  });

  test('valid page/limit, archived=true, sort allowlist and search shape', async () => {
    const { fake, calls } = makeFakeBookingPrisma([], 0);
    await withFakeBookingPrisma(fake, async (repo) => {
      await repo.listBookings({
        page: '3',
        limit: '10',
        archived: 'true',
        status: 'confirmed',
        quote_status: 'ACTIONABLE',
        search: 'patna',
        date_from: '',
        date_to: '',
        sort_by: 'booking_number',
        sort_order: 'asc',
      });

      const args = calls.bookingFindMany[0];
      assert.equal(args.skip, 20);
      assert.equal(args.take, 10);
      assert.deepEqual(args.orderBy, { booking_number: 'asc' });
      assert.deepEqual(args.where.archived_at, { not: null });
      assert.equal(args.where.status, 'confirmed');
      assert.deepEqual(args.where.quote_status.in, [
        'PENDING',
        'PREPARING',
        'DRIVER_RESERVED',
        'VEHICLE_RESERVED',
        'WAITING_CUSTOMER_APPROVAL',
      ]);
      assert.ok(Array.isArray(args.where.OR));
      assert.ok(args.where.OR.some((c) => c.booking_number?.contains === 'patna'));
      assert.equal(args.where.pickup_date, undefined);

      const unsafe = makeFakeBookingPrisma([], 0);
      await withFakeBookingPrisma(unsafe.fake, async (r) => {
        await r.listBookings({ sort_by: 'password_hash', sort_order: 'sideways' });
        assert.deepEqual(unsafe.calls.bookingFindMany[0].orderBy, { created_at: 'desc' });
        assert.equal(unsafe.calls.bookingFindMany[0].skip, 0);
        assert.equal(unsafe.calls.bookingFindMany[0].take, 20);
      });
    });
  });

  test('maps sparse nullable booking rows without crashing and returns pagination', async () => {
    const row = {
      booking_id: 1,
      booking_number: 'BTB-1',
      final_price: '1200.5',
      status: 'pending',
      archived_at: null,
      created_at: new Date('2026-01-01T00:00:00.000Z'),
      updated_at: null,
      user: null,
      driver: null,
      vehicle: null,
      delivery: null,
      client: null,
      trips: [],
    };
    const { fake } = makeFakeBookingPrisma([row], 1);
    await withFakeBookingPrisma(fake, async (repo) => {
      const result = await repo.listBookings({ page: 2, limit: 20 });
      assert.equal(result.data.length, 1);
      assert.equal(result.data[0].booking_id, 1);
      assert.equal(result.data[0].totalBilled, 1200.5);
      assert.equal(result.data[0].totalPaid, 0);
      assert.equal(result.data[0].balanceDue, 1200.5);
      assert.equal(result.data[0].podStatus, false);
      assert.deepEqual(result.pagination, {
        page: 2,
        limit: 20,
        total: 1,
        pages: 1,
      });
    });
  });
});
