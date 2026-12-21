/**
 * adminRateAndBook.http.test.js
 * ---------------------------------------------------------------------------
 * Admin-created enquiry → direct Booking (rate-and-book) over REAL HTTP.
 *
 * Boots the actual Express server and mints real admin/customer JWTs. Proves:
 *   • the new endpoint is behind protect + adminOnly (401 anonymous, 403 user);
 *   • an ADMIN_PANEL enquiry saves the rate and creates exactly ONE Booking,
 *     Trip, snapshot and audit trail atomically, recomputing every amount and
 *     ignoring forged money fields posted by the browser;
 *   • repeating the call is idempotent (`already_booked: true`, same Booking);
 *   • a WEBSITE enquiry — and a legacy NULL row with no admin creation event —
 *     can never use the direct-booking path or bypass the unsent guard;
 *   • a legacy admin enquiry (NULL marker + ENQUIRY_CREATED event metadata) is
 *     classified correctly from persisted audit state, and Confirm Order
 *     converts an already-saved RATE_QUOTED quotation without a Send step
 *     (the BTB-2509 scenario);
 *   • the admin DTO exposes `source` / `is_admin_created`, while customer DTOs
 *     never do.
 *
 * Run with:
 *   node --require ./tests/helpers/emailTestEnv.js --test tests/adminRateAndBook.http.test.js
 */

const { test, describe, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const jwt = require('jsonwebtoken');

require('dotenv').config();

const { prisma } = require('../config/prisma');
const { toAdminEnquiry, toCustomerEnquiry } = require('../dtos/EnquiryDTO');

const TEST_PORT = 34518;
let serverProc = null;
let baseUrl = '';
let adminToken = '';
let userToken = '';
let admin = null;
let customerUser = null;
let httpAvailable = false;
let skipReason = '';

const fixtures = [];
const createdUserIds = [];

function clientExamplePayload(overrides = {}) {
  return {
    rate_type: 'FIXED',
    rate: 6000,
    freight: 6000,
    gst_type: 'RCM',
    gst_percentage: 5,
    validity_days: 15,
    payment_schedule_type: 'FULL_PAYMENT_IN_ADVANCE',
    additional_charges: [
      { charges_name: 'Detention', rate: 1500, quantity: 2, quantity_unit: 'Days' },
    ],
    ...overrides,
  };
}

async function nextUniqueMobile() {
  for (let i = 0; i < 25; i += 1) {
    const mobile = `9${Math.floor(100000000 + Math.random() * 900000000)}`;
    const existing = await prisma.user.findUnique({
      where: { phone: mobile },
      select: { user_id: true },
    });
    if (!existing) return mobile;
  }
  throw new Error('Could not allocate a unique customer mobile for the test fixture');
}

async function makeEnquiry(overrides = {}) {
  const mobile = overrides.customer_mobile || (await nextUniqueMobile());
  const row = await prisma.enquiry.create({
    data: {
      enquiry_number: `TB-RB-${Date.now()}-${Math.floor(Math.random() * 100000)}`,
      customer_name: overrides.customer_name || 'Rate Book Test Party',
      pickup_location: 'Begusarai',
      drop_location: 'Khagaria',
      distance_km: 60,
      material: 'Pipe 20ft',
      quantity: 100,
      quantity_unit: 'pcs',
      weight: 7,
      weight_unit: 'tons',
      requested_vehicle_name: 'DCM',
      pickup_date: new Date(Date.now() + 5 * 864e5),
      pickup_time: '10:00:00',
      status: 'ADMIN_REVIEW',
      ...overrides,
      customer_mobile: mobile,
    },
  });
  const fixture = { enquiry_id: row.enquiry_id, mobile };
  fixtures.push(fixture);
  return fixture;
}

async function addLegacyAdminCreationEvent(enquiryId) {
  await prisma.enquiryEvent.create({
    data: {
      enquiry_id: enquiryId,
      event_type: 'ENQUIRY_CREATED',
      actor_type: 'ADMIN',
      actor_id: admin.admin_id,
      actor_name: 'Legacy Admin',
      message: 'Request received',
      metadata: {
        source: 'manual',
        created_by_admin_id: admin.admin_id,
      },
      customer_visible: true,
    },
  });
}

async function api(method, path, { body, auth = 'admin' } = {}) {
  const token = auth === 'admin' ? adminToken : auth === 'user' ? userToken : null;
  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    /* binary or empty */
  }
  return { status: res.status, json, text, headers: res.headers };
}

async function cleanupFixture(fixture) {
  const enquiryId = fixture.enquiry_id;
  const bookings = await prisma.booking.findMany({
    where: { enquiry_id: enquiryId },
    select: { booking_id: true },
  });
  const bookingIds = bookings.map((b) => b.booking_id);

  if (bookingIds.length) {
    const trips = await prisma.trip.findMany({
      where: {
        OR: [{ booking_id: { in: bookingIds } }, { enquiry_id: enquiryId }],
      },
      select: { trip_id: true },
    });
    for (const trip of trips) {
      await prisma.tripTimeline.deleteMany({ where: { trip_id: trip.trip_id } }).catch(() => {});
      await prisma.tripFinancial.deleteMany({ where: { trip_id: trip.trip_id } }).catch(() => {});
    }
    await prisma.trip.deleteMany({
      where: { OR: [{ booking_id: { in: bookingIds } }, { enquiry_id: enquiryId }] },
    }).catch(() => {});
    await prisma.tripFinancial.deleteMany({
      where: { booking_id: { in: bookingIds } },
    }).catch(() => {});
    await prisma.partnerLedger.deleteMany({
      where: { booking_id: { in: bookingIds } },
    }).catch(() => {});
    await prisma.booking_quotation_snapshots.deleteMany({
      where: { booking_id: { in: bookingIds } },
    }).catch(() => {});
    await prisma.bookingEvent.deleteMany({
      where: { booking_id: { in: bookingIds } },
    }).catch(() => {});
    await prisma.bookingAssignment.deleteMany({
      where: { booking_id: { in: bookingIds } },
    }).catch(() => {});
    await prisma.delivery.deleteMany({
      where: { booking_id: { in: bookingIds } },
    }).catch(() => {});
    await prisma.booking.deleteMany({
      where: { booking_id: { in: bookingIds } },
    }).catch(() => {});
  }

  await prisma.quotations.deleteMany({ where: { enquiry_id: enquiryId } }).catch(() => {});
  await prisma.enquiryEvent.deleteMany({ where: { enquiry_id: enquiryId } }).catch(() => {});
  await prisma.enquiry.updateMany({
    where: { enquiry_id: enquiryId },
    data: { booking_id: null },
  }).catch(() => {});
  await prisma.enquiry.deleteMany({ where: { enquiry_id: enquiryId } }).catch(() => {});

  if (fixture.mobile) {
    await prisma.user.deleteMany({ where: { phone: fixture.mobile } }).catch(() => {});
    await prisma.client.deleteMany({ where: { phone: fixture.mobile } }).catch(() => {});
  }
}

before(async () => {
  try {
    await prisma.$queryRawUnsafe('SELECT 1');
  } catch (err) {
    skipReason = `Live PostgreSQL unavailable: ${err.message.split('\n')[0]}`;
    return;
  }

  admin = await prisma.admin.findFirst({ orderBy: { admin_id: 'asc' } });
  if (!admin) {
    skipReason = 'No admin account exists to authenticate as.';
    return;
  }

  const mobile = await nextUniqueMobile();
  customerUser = await prisma.user.create({
    data: {
      first_name: 'RateBook',
      last_name: 'Customer',
      email: `ratebook.customer.${Date.now()}@example.invalid`,
      phone: mobile,
      password_hash: 'not-used-in-this-suite',
      role: 'customer',
      is_active: true,
    },
  });
  createdUserIds.push(customerUser.user_id);

  adminToken = jwt.sign(
    { type: 'admin', id: admin.admin_id, role: admin.role || 'admin' },
    process.env.JWT_SECRET,
    { expiresIn: '15m' },
  );
  userToken = jwt.sign(
    { type: 'user', id: customerUser.user_id },
    process.env.JWT_SECRET,
    { expiresIn: '15m' },
  );

  baseUrl = `http://127.0.0.1:${TEST_PORT}`;

  try {
    serverProc = spawn(process.execPath, [require.resolve('../server')], {
      env: {
        ...process.env,
        PORT: String(TEST_PORT),
        NODE_ENV: process.env.NODE_ENV || 'development',
        EMAIL_MODE: 'test',
      },
      stdio: ['ignore', 'ignore', 'pipe'],
    });

    let bootError = '';
    serverProc.stderr.on('data', (d) => {
      bootError += d.toString();
      if (bootError.length > 12000) bootError = bootError.slice(-8000);
    });

    const deadline = Date.now() + 30000;
    let up = false;
    while (Date.now() < deadline) {
      try {
        const res = await fetch(`${baseUrl}/api/enquiries/config/customer-care`);
        if (res.status > 0) {
          up = true;
          break;
        }
      } catch {
        await new Promise((r) => setTimeout(r, 250));
      }
    }

    if (!up) {
      throw new Error(bootError.split('\n').slice(0, 3).join(' '));
    }
    httpAvailable = true;
  } catch (err) {
    skipReason = `Could not boot the HTTP server: ${err.message}`;
    if (serverProc) {
      serverProc.kill('SIGTERM');
      serverProc = null;
    }
  }
});

after(async () => {
  if (serverProc) {
    serverProc.kill('SIGTERM');
    await new Promise((r) => setTimeout(r, 500));
    if (!serverProc.killed) serverProc.kill('SIGKILL');
  }
  for (const fixture of fixtures) {
    await cleanupFixture(fixture).catch(() => {});
  }
  for (const id of createdUserIds) {
    await prisma.user.deleteMany({ where: { user_id: id } }).catch(() => {});
  }
  await prisma.$disconnect().catch(() => {});
});

describe('Admin rate-and-book — auth and website-origin guards', () => {
  test('RB1. refuses anonymous (401) and customer (403) callers on both mounts', async (t) => {
    if (!httpAvailable) return t.skip(skipReason);
    const fixture = await makeEnquiry({ source: 'ADMIN_PANEL' });

    for (const path of [
      `/api/admin/enquiries/${fixture.enquiry_id}/quotation/rate-and-book`,
      `/api/enquiries/${fixture.enquiry_id}/quotation/rate-and-book`,
    ]) {
      const anon = await api('POST', path, { body: clientExamplePayload(), auth: 'none' });
      assert.equal(anon.status, 401, `anonymous ${path} must be refused`);

      const customer = await api('POST', path, { body: clientExamplePayload(), auth: 'user' });
      assert.equal(customer.status, 403, `customer ${path} must be refused`);
    }

    const fresh = await prisma.enquiry.findUnique({
      where: { enquiry_id: fixture.enquiry_id },
      select: { status: true, booking_id: true },
    });
    assert.equal(fresh.booking_id, null, 'no booking was created by refused callers');
    assert.notEqual(fresh.status, 'CONFIRMED');
    assert.equal(
      await prisma.booking.count({ where: { enquiry_id: fixture.enquiry_id } }),
      0,
    );
  });

  test('RB2. rejects a website enquiry even when the body forges source/skipSendCheck', async (t) => {
    if (!httpAvailable) return t.skip(skipReason);
    const fixture = await makeEnquiry({ source: 'WEBSITE' });

    const saved = await api('POST', `/api/admin/enquiries/${fixture.enquiry_id}/quotation`, {
      body: clientExamplePayload(),
    });
    assert.equal(saved.status, 200);
    assert.equal(saved.json.data.status, 'RATE_QUOTED');

    const direct = await api(
      'POST',
      `/api/admin/enquiries/${fixture.enquiry_id}/quotation/rate-and-book`,
      {
        body: {
          ...clientExamplePayload({ rate: 1234, freight: 1234 }),
          source: 'ADMIN_PANEL',
          skipSendCheck: true,
        },
      },
    );
    assert.equal(direct.status, 409, 'website enquiry rejected by persisted origin guard');
    assert.match(direct.json.message, /website/i);

    const confirm = await api(
      'POST',
      `/api/admin/enquiries/${fixture.enquiry_id}/quotation/confirm-order`,
    );
    assert.equal(confirm.status, 409, 'website enquiry keeps the unsent-quotation guard');
    assert.match(confirm.json.message, /has not been sent yet/i);

    assert.equal(
      await prisma.booking.count({ where: { enquiry_id: fixture.enquiry_id } }),
      0,
      'no booking exists',
    );
    const fresh = await prisma.enquiry.findUnique({
      where: { enquiry_id: fixture.enquiry_id },
    });
    const freshQuotation = await prisma.quotations.findUnique({
      where: { enquiry_id: fixture.enquiry_id },
    });
    assert.equal(fresh.booking_id, null);
    assert.equal(freshQuotation.status, 'RATE_QUOTED');
  });

  test('RB3. a legacy NULL row with no admin creation event is treated as a website enquiry', async (t) => {
    if (!httpAvailable) return t.skip(skipReason);
    const fixture = await makeEnquiry({ source: null });

    const saved = await api('POST', `/api/admin/enquiries/${fixture.enquiry_id}/quotation`, {
      body: clientExamplePayload(),
    });
    assert.equal(saved.status, 200);

    const detail = await api('GET', `/api/admin/enquiries/${fixture.enquiry_id}`);
    assert.equal(detail.status, 200);
    assert.equal(detail.json.data.source, null);
    assert.equal(detail.json.data.is_admin_created, false, 'legacy website row not misclassified');

    const direct = await api(
      'POST',
      `/api/admin/enquiries/${fixture.enquiry_id}/quotation/rate-and-book`,
      { body: clientExamplePayload() },
    );
    assert.equal(direct.status, 409);

    const confirm = await api(
      'POST',
      `/api/admin/enquiries/${fixture.enquiry_id}/quotation/confirm-order`,
    );
    assert.equal(confirm.status, 409);
    assert.match(confirm.json.message, /has not been sent yet/i);
    assert.equal(await prisma.booking.count({ where: { enquiry_id: fixture.enquiry_id } }), 0);
  });
});

describe('Admin rate-and-book — atomic conversion, idempotency, legacy confirm', () => {
  test('RB4. ADMIN_PANEL rate-and-book creates one Booking/Trip atomically with recomputed totals', async (t) => {
    if (!httpAvailable) return t.skip(skipReason);
    const fixture = await makeEnquiry({ source: 'ADMIN_PANEL' });
    const forged = {
      ...clientExamplePayload(),
      // Forged money fields must be overwritten by server recomputation:
      // 6000 freight + (1500 x 2 detention) = 9000 total (RCM, not added).
      rate: 6000,
      freight: 6000,
      total_freight: 1,
      total_billing_amount: 1,
      additional_charges: [
        { charges_name: 'Detention', rate: 1500, quantity: 2, total: 5 },
      ],
      source: 'WEBSITE',
    };

    const res = await api(
      'POST',
      `/api/admin/enquiries/${fixture.enquiry_id}/quotation/rate-and-book`,
      { body: forged },
    );
    assert.equal(res.status, 200, res.text);
    assert.equal(res.json.success, true);

    const requestIdHeader = res.headers.get('x-request-id');
    assert.ok(requestIdHeader, 'X-Request-Id response header present');
    assert.equal(res.json.request_id, requestIdHeader, 'body request_id matches header');

    const data = res.json.data;
    assert.ok(data.order, 'order returned');
    assert.ok(data.booking, 'booking alias returned');
    assert.equal(data.booking.booking_id, data.order.booking_id, 'order and booking are the same row');
    assert.equal(data.booking.booking_number, data.order.booking_number);
    assert.equal(data.already_booked, false);
    assert.equal(data.alreadyBooked, false);
    assert.equal(data.status, 'CONFIRMED');
    assert.equal(data.quotation.status, 'CONVERTED');
    assert.equal(data.quotation.total_freight, 6000);
    assert.equal(data.quotation.total_additional_charges, 3000);
    assert.equal(data.quotation.total_billing_amount, 9000, 'server recomputed total');

    const bookingId = data.order.booking_id;
    const booking = await prisma.booking.findUnique({ where: { booking_id: bookingId } });
    assert.equal(booking.enquiry_id, fixture.enquiry_id);
    assert.equal(booking.confirmation_source, 'ADMIN');
    assert.equal(booking.quote_status, 'ACCEPTED');
    assert.equal(booking.status, 'confirmed');
    assert.equal(Number(booking.final_price), 9000, 'booking carries recomputed agreed price');

    const enquiry = await prisma.enquiry.findUnique({ where: { enquiry_id: fixture.enquiry_id } });
    assert.equal(enquiry.status, 'CONFIRMED');
    assert.equal(enquiry.booking_id, bookingId);
    assert.equal(enquiry.source, 'ADMIN_PANEL');
    assert.equal(Number(enquiry.final_quoted_price), 9000);

    const quotation = await prisma.quotations.findUnique({
      where: { enquiry_id: fixture.enquiry_id },
    });
    assert.equal(quotation.status, 'CONVERTED');
    assert.equal(Number(quotation.confirmed_total_billing_amount), 9000);
    assert.equal(Number(quotation.total_billing_amount), 9000);

    const snapshot = await prisma.booking_quotation_snapshots.findUnique({
      where: { booking_id: bookingId },
    });
    assert.ok(snapshot, 'immutable financial snapshot written');
    assert.equal(Number(snapshot.total_billing_amount), 9000);

    const trip = await prisma.trip.findFirst({ where: { booking_id: bookingId } });
    assert.ok(trip, 'Trip provisioned for the new booking');
    assert.equal(trip.status, 'PENDING');

    const events = await prisma.enquiryEvent.findMany({
      where: { enquiry_id: fixture.enquiry_id },
      select: { event_type: true },
    });
    const eventTypes = new Set(events.map((e) => e.event_type));
    assert.ok(eventTypes.has('BOOKING_CREATED'), 'booking audit event recorded');
    assert.ok(eventTypes.has('QUOTATION_CONFIRMED'), 'quotation confirmation event recorded');

    // Idempotent replay: different posted rate, same booking returned, no save
    // over the converted quotation and no second Booking.
    const replay = await api(
      'POST',
      `/api/admin/enquiries/${fixture.enquiry_id}/quotation/rate-and-book`,
      {
        body: { ...clientExamplePayload({ rate: 99999, freight: 99999 }) },
      },
    );
    assert.equal(replay.status, 200, replay.text);
    assert.equal(replay.json.data.already_booked, true);
    assert.equal(replay.json.data.alreadyBooked, true);
    assert.equal(replay.json.data.already_confirmed, true);
    assert.equal(replay.json.data.booking.booking_id, bookingId, 'same booking on replay');
    assert.equal(
      replay.json.data.quotation.total_billing_amount,
      9000,
      'replay does not overwrite the converted quotation',
    );
    assert.equal(
      await prisma.booking.count({ where: { enquiry_id: fixture.enquiry_id } }),
      1,
      'exactly one booking exists',
    );
  });

  test('RB5. legacy admin row (NULL source + ENQUIRY_CREATED event) confirms existing RATE_QUOTED unsent quote', async (t) => {
    if (!httpAvailable) return t.skip(skipReason);
    const fixture = await makeEnquiry({ source: null });
    await addLegacyAdminCreationEvent(fixture.enquiry_id);

    // Simulate BTB-2509: RATE_QUOTED saved, never sent.
    const saved = await api('POST', `/api/admin/enquiries/${fixture.enquiry_id}/quotation`, {
      body: {
        ...clientExamplePayload({ rate: 5500, freight: 5500 }),
        additional_charges: [],
        payment_schedule_type: 'BOOKING_ADVANCE_BALANCE',
        booking_amount: 1100,
        advance_after_loading_percentage: 80,
      },
    });
    assert.equal(saved.status, 200, saved.text);
    assert.equal(saved.json.data.status, 'RATE_QUOTED');
    assert.equal(saved.json.data.sent_at, null);

    const detail = await api('GET', `/api/admin/enquiries/${fixture.enquiry_id}`);
    assert.equal(detail.status, 200);
    assert.equal(detail.json.data.source, null, 'legacy row keeps NULL marker');
    assert.equal(detail.json.data.is_admin_created, true, 'classed from creation event metadata');

    const confirmed = await api(
      'POST',
      `/api/admin/enquiries/${fixture.enquiry_id}/quotation/confirm-order`,
    );
    assert.equal(confirmed.status, 200, confirmed.text);
    assert.equal(confirmed.json.data.already_confirmed, false);
    assert.equal(confirmed.json.data.already_booked, false);
    assert.ok(confirmed.json.data.booking, 'booking returned for legacy confirm');
    assert.equal(confirmed.json.data.booking.booking_id, confirmed.json.data.order.booking_id);
    assert.equal(confirmed.json.data.status, 'CONFIRMED');
    assert.equal(confirmed.json.data.quotation.status, 'CONVERTED');
    assert.equal(Number(confirmed.json.data.quotation.total_billing_amount), 5500);
    const convertedQuotation = await prisma.quotations.findUnique({
      where: { enquiry_id: fixture.enquiry_id },
    });
    assert.equal(Number(convertedQuotation.confirmed_total_billing_amount), 5500);

    const bookingId = confirmed.json.data.booking.booking_id;
    const booking = await prisma.booking.findUnique({ where: { booking_id: bookingId } });
    assert.equal(Number(booking.final_price), 5500);
    assert.equal(booking.booking_number, confirmed.json.data.booking.booking_number);

    const brand = await prisma.enquiry.findUnique({ where: { enquiry_id: fixture.enquiry_id } });
    assert.equal(brand.status, 'CONFIRMED');
    assert.equal(brand.booking_id, bookingId);
    assert.equal(brand.source, null, 'legacy row is not rewritten by conversion');

    // Confirm Order is idempotent as well.
    const again = await api(
      'POST',
      `/api/admin/enquiries/${fixture.enquiry_id}/quotation/confirm-order`,
    );
    assert.equal(again.status, 200, again.text);
    assert.equal(again.json.data.already_confirmed, true);
    assert.equal(again.json.data.booking.booking_id, bookingId);
    assert.equal(
      await prisma.booking.count({ where: { enquiry_id: fixture.enquiry_id } }),
      1,
    );
  });

  test('RB7. persisted source marker comes from the verified principal, never the posted source', async (t) => {
    if (!httpAvailable) return t.skip(skipReason);
    const future = new Date(Date.now() + 6 * 864e5).toISOString().slice(0, 10);

    // Admin token: body tries to claim it is a website enquiry.
    const adminMobile = await nextUniqueMobile();
    const adminCreated = await api('POST', '/api/enquiries', {
      body: {
        customer_name: 'Marker Admin Created',
        customer_mobile: adminMobile,
        pickup_location: 'Begusarai',
        drop_location: 'Khagaria',
        pickup_date: future,
        pickup_time: '10:00',
        requested_vehicle_name: 'DCM',
        material: 'Pipe',
        quantity: 10,
        weight: 2,
        weight_unit: 'tons',
        source: 'WEBSITE',
      },
    });
    assert.ok(
      adminCreated.status === 200 || adminCreated.status === 201,
      adminCreated.text,
    );
    const adminEnquiryId = adminCreated.json.data.enquiry_id;
    fixtures.push({ enquiry_id: adminEnquiryId, mobile: adminMobile });
    const adminRow = await prisma.enquiry.findUnique({
      where: { enquiry_id: adminEnquiryId },
      select: { source: true },
    });
    assert.equal(adminRow.source, 'ADMIN_PANEL', 'verified admin token wins over posted source');

    const adminDetail = await api('GET', `/api/admin/enquiries/${adminEnquiryId}`);
    assert.equal(adminDetail.status, 200);
    assert.equal(adminDetail.json.data.source, 'ADMIN_PANEL');
    assert.equal(adminDetail.json.data.is_admin_created, true);

    // Anonymous caller: body tries to claim admin origin.
    const guestMobile = await nextUniqueMobile();
    const guestCreated = await api('POST', '/api/enquiries', {
      auth: 'none',
      body: {
        customer_name: 'Marker Guest Created',
        customer_mobile: guestMobile,
        pickup_location: 'Begusarai',
        drop_location: 'Khagaria',
        pickup_date: future,
        pickup_time: '10:00',
        requested_vehicle_name: 'DCM',
        material: 'Pipe',
        quantity: 10,
        weight: 2,
        weight_unit: 'tons',
        source: 'ADMIN_PANEL',
      },
    });
    assert.ok(
      guestCreated.status === 200 || guestCreated.status === 201,
      guestCreated.text,
    );
    const guestEnquiryId = guestCreated.json.data.enquiry_id;
    fixtures.push({ enquiry_id: guestEnquiryId, mobile: guestMobile });
    const guestRow = await prisma.enquiry.findUnique({
      where: { enquiry_id: guestEnquiryId },
      select: { source: true },
    });
    assert.equal(guestRow.source, 'WEBSITE', 'anonymous caller cannot claim admin origin');

    const guestDetail = await api('GET', `/api/admin/enquiries/${guestEnquiryId}`);
    assert.equal(guestDetail.status, 200);
    assert.equal(guestDetail.json.data.source, 'WEBSITE');
    assert.equal(guestDetail.json.data.is_admin_created, false);
  });

  test('RB6. admin DTO exposes source/is_admin_created; customer DTO never does', async (t) => {
    if (!httpAvailable) return t.skip(skipReason);
    const fixture = await makeEnquiry({ source: 'ADMIN_PANEL' });
    const row = await prisma.enquiry.findUnique({ where: { enquiry_id: fixture.enquiry_id } });

    const adminDto = toAdminEnquiry(row, []);
    assert.equal(adminDto.source, 'ADMIN_PANEL');
    assert.equal(adminDto.is_admin_created, true);

    const legacyRow = { ...row, source: null };
    const legacyDto = toAdminEnquiry(legacyRow, [
      {
        event_type: 'ENQUIRY_CREATED',
        actor_type: 'ADMIN',
        metadata: { source: 'admin_panel', created_by_admin_id: admin.admin_id },
      },
    ]);
    assert.equal(legacyDto.source, null);
    assert.equal(legacyDto.is_admin_created, true, 'legacy admin event recognised');

    const websiteDto = toAdminEnquiry(
      legacyRow,
      [{ event_type: 'ENQUIRY_CREATED', actor_type: 'CUSTOMER', metadata: { source: 'guest' } }],
    );
    assert.equal(websiteDto.is_admin_created, false);

    const customerDto = toCustomerEnquiry(row, []);
    assert.equal(
      Object.prototype.hasOwnProperty.call(customerDto, 'source'),
      false,
      'customer DTO omits source',
    );
    assert.equal(
      Object.prototype.hasOwnProperty.call(customerDto, 'is_admin_created'),
      false,
      'customer DTO omits is_admin_created',
    );
  });
});
