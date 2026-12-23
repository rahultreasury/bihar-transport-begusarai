/**
 * EnquiryService
 * ---------------------------------------------------------------------------
 * Business-logic layer for the pre-booking enquiry module.
 *
 * RESPONSIBILITIES
 *   • create an enquiry from the booking form (NO login wall)
 *   • keep the enquiry number, status machine, price status and audit events in
 *     lockstep inside Prisma transactions
 *   • validate + apply admin assignment, quotation and cancellation
 *   • accept / reject / cancel from the customer side, SERVER- AUTHORITATIVELY
 *   • hand the accepted enquiry to the EXISTING BookingService, which owns the
 *     Booking → Trip → financial pipeline
 *
 * BOUNDARIES
 *   • No Express req/res in this file.
 *   • No client-supplied status, price or id is ever trusted: the persisted row
 *     is re-read, transitions go through EnquiryStateMachine, and ids are
 *     re-validated by EnquiryAssignmentService.
 *   • The driver mobile never leaves the admin boundary (see dtos/EnquiryDTO.js).
 *
 * WHY THERE IS NO SECOND BOOKING SYSTEM HERE
 * On acceptance we call the existing BookingService.createBooking(). The Booking
 * row it produces is the canonical operational record; the enquiry keeps the
 * request/quote/acceptance history and points at it via booking_id. Nothing
 * here re-implements pricing, commission, settlement or trip execution.
 */

const bcrypt = require('bcryptjs');
const { prisma } = require('../config/prisma');
const {
  AppError, ValidationError, NotFoundError, ForbiddenError, ConflictError,
} = require('../utils/AppError');
const { logger } = require('../utils/logger');
const { buildSerialReferenceCode } = require('./ReferenceCodeService');
const { normalizeEnquiryIdentifier } = require('./EnquiryNumberService');
const { ensureBookingConfirmedLedger } = require('./BookingLedgerService');
const { issueEnquiryAccessToken, verifyEnquiryAccessToken } = require('../utils/EnquiryAccessToken');
const {
  assertTransition, canTransition, canCancel, isTerminal, isCustomerCommitted, shortestPath,
  isQuoteVisibleToCustomer, hasRequiredAssignment,
} = require('../utils/EnquiryStateMachine');
const eventService = require('./EnquiryEventService');
const assignmentService = require('./EnquiryAssignmentService');
const realtime = require('../realtime/enquiryRealtime');
const { adminRelationSelect, customerRelationSelect, onlyKnownRelations, toAdminEnquiryRow } = require('../dtos/EnquiryDTO');

const BookingService = require('./BookingService');
const ClientService = require('./ClientService');
const TripVehicleAssignmentService = require('./TripVehicleAssignmentService');
const TripProvisioningService = require('./TripProvisioningService');
const ResourceAvailabilityService = require('./ResourceAvailabilityService');
const TripTimelineRepository = require('../repositories/TripTimelineRepository');

/**
 * Read the vehicle that was actually committed on an enquiry row.
 *
 * These are thin readers, not business rules: `adminAssign` has already
 * validated and persisted the assignment, so the only job here is to hand the
 * committed ids to the shared Trip-assignment service without inventing or
 * defaulting anything.
 */
const validatedVehicleId = (enquiry) =>
  enquiry?.assigned_vehicle_id ?? undefined;
const validatedDriverId = (enquiry) =>
  enquiry?.assigned_driver_id ?? undefined;
const validatedOwnerId = (enquiry) =>
  enquiry?.assigned_owner_id ?? undefined;

/** Guards against a pathological quote that would let an admin "sell" a ₹1 trip. */
const MIN_QUOTE_AMOUNT = 1;
const MAX_QUOTE_AMOUNT = 10_000_000; // ₹1 crore — a realistic upper bound for a road trip

/** Admin roles permitted to act on enquiries. */
const ADMIN_ROLES = ['admin', 'super_admin', 'operator'];

/** EnquiryStatus enum values declared in prisma/schema.prisma. */
const ENQUIRY_STATUS_VALUES = new Set([
  'ENQUIRY_SUBMITTED',
  'ADMIN_REVIEW',
  'ASSIGNMENT_PENDING',
  'VEHICLE_ASSIGNED',
  'DRIVER_ASSIGNED',
  'QUOTE_READY',
  'AWAITING_CUSTOMER_ACCEPTANCE',
  'CUSTOMER_ACCEPTED',
  'CUSTOMER_REJECTED',
  'CONFIRMED',
  'IN_PROGRESS',
  'COMPLETED',
  'CANCELLED',
]);

/** EnquiryPriceStatus enum values declared in prisma/schema.prisma. */
const ENQUIRY_PRICE_STATUS_VALUES = new Set([
  'NOT_QUOTED',
  'ESTIMATED',
  'QUOTED',
  'SENT',
  'ACCEPTED',
  'REJECTED',
  'CANCELLED',
]);

/**
 * UI filter chips mapped onto the concrete EnquiryStatus values they count.
 * Unknown values are ignored rather than sent to Prisma.
 */
const ENQUIRY_STATUS_CHIPS = new Map([
  ['NEW', ['ENQUIRY_SUBMITTED']],
  ['REVIEWING', ['ADMIN_REVIEW', 'ASSIGNMENT_PENDING']],
  ['ASSIGNMENT_PENDING', ['ASSIGNMENT_PENDING', 'VEHICLE_ASSIGNED', 'DRIVER_ASSIGNED']],
  ['QUOTE_PENDING', ['QUOTE_READY']],
  ['AWAITING_CUSTOMER', ['AWAITING_CUSTOMER_ACCEPTANCE']],
  ['ACCEPTED', ['CUSTOMER_ACCEPTED']],
  ['CONFIRMED', ['CONFIRMED', 'IN_PROGRESS', 'COMPLETED']],
  ['CANCELLED', ['CANCELLED', 'CUSTOMER_REJECTED']],
]);

/** Allow-listed sortable columns for GET /api/admin/enquiries. */
const ENQUIRY_SORT_FIELDS = new Set([
  'created_at',
  'updated_at',
  'enquiry_id',
  'enquiry_number',
  'status',
  'pickup_date',
]);

/** Normalise an Indian mobile to 10 digits, or return null. */
function normalizeMobile(value) {
  if (value === null || value === undefined) return null;
  const digits = String(value).replace(/\D/g, '');
  const ten = digits.length > 10 ? digits.slice(-10) : digits;
  return /^[6-9]\d{9}$/.test(ten) ? ten : null;
}

/** Parse a finite number from untrusted input, or return null. */
function toFiniteNumber(value) {
  if (value === null || value === undefined || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

/** Trim a string, returning null for empty/whitespace-only values. */
function clean(value, maxLength = 500) {
  if (value === null || value === undefined) return null;
  const s = String(value).trim();
  if (!s) return null;
  return s.length > maxLength ? s.slice(0, maxLength) : s;
}

/**
 * Format a date as a "YYYY-MM-DD" string in LOCAL time.
 *
 * The existing Booking.pickup_date column is a String, not a DateTime, so an
 * accepted enquiry has to be converted on its way into the Booking row.
 * Local (not UTC) formatting is deliberate: `toISOString()` on a date stored as
 * local midnight shifts back a day in IST, which would move every booking a
 * customer makes to the previous day.
 *
 * @param {Date|string} value
 * @returns {string|null}
 */
function formatISODate(value) {
  if (!value) return null;
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return null;
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${mm}-${dd}`;
}

/**
 * Coerce a pickup date into a Date pinned to UTC MIDNIGHT.
 *
 * WHY UTC MIDNIGHT, NOT LOCAL MIDNIGHT
 * The column is `TIMESTAMP(3)` (no time zone), and Prisma writes a JS Date by
 * taking its UTC components. If "2026-10-02" were parsed as local midnight it
 * would be 2026-10-02T00:00+05:30 = 2026-10-01T18:30Z, so the stored row would
 * read `2026-10-01 18:30:00` — a calendar date that disagrees with the date the
 * customer actually chose, and one that shifts again for any server code
 * formatting in UTC.
 *
 * Pinning to UTC midnight makes the stored value the literal calendar date
 * (`2026-10-02 00:00:00`). It then renders correctly whether the consumer
 * formats in UTC or in any local zone east of UTC — which is the only way this
 * column is safe to read.
 *
 * @param {string|Date} value
 * @returns {Date|null}
 */
function parsePickupDate(value) {
  if (!value) return null;
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) return null;
    // Re-pin an existing Date to the UTC midnight of its own UTC calendar day
    // so a round trip never drifts.
    return new Date(
      Date.UTC(value.getUTCFullYear(), value.getUTCMonth(), value.getUTCDate(), 0, 0, 0, 0)
    );
  }

  const str = String(value).trim();

  // Explicit ISO calendar date — the format the booking form submits.
  // Reject impossible calendar dates (2026-02-31, 2026-13-01) instead of
  // letting JS Date.UTC silently roll them into another month.
  if (str.length > 64) return null;
  const isoMatch = str.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (isoMatch) {
    const [, y, m, d] = isoMatch;
    const year = Number(y);
    const month = Number(m);
    const day = Number(d);
    if (year < 1900 || year > 2200 || month < 1 || month > 12 || day < 1 || day > 31) {
      return null;
    }
    const utc = new Date(Date.UTC(year, month - 1, day, 0, 0, 0, 0));
    if (
      Number.isNaN(utc.getTime()) ||
      utc.getUTCFullYear() !== year ||
      utc.getUTCMonth() !== month - 1 ||
      utc.getUTCDate() !== day
    ) {
      return null;
    }
    return utc;
  }

  // A full ISO timestamp ("2026-10-02T10:00:00Z") — take its UTC calendar day.
  const isoTsMatch = str.match(/^(\d{4})-(\d{2})-(\d{2})T/);
  if (isoTsMatch) {
    const [, y, m, d] = isoTsMatch;
    const year = Number(y);
    const month = Number(m);
    const day = Number(d);
    if (year < 1900 || year > 2200 || month < 1 || month > 12 || day < 1 || day > 31) {
      return null;
    }
    const utc = new Date(Date.UTC(year, month - 1, day, 0, 0, 0, 0));
    if (
      Number.isNaN(utc.getTime()) ||
      utc.getUTCFullYear() !== year ||
      utc.getUTCMonth() !== month - 1 ||
      utc.getUTCDate() !== day
    ) {
      return null;
    }
    return utc;
  }

  const parsed = new Date(str);
  if (Number.isNaN(parsed.getTime())) return null;
  const year = parsed.getUTCFullYear();
  if (year < 1900 || year > 2200) return null;
  return new Date(
    Date.UTC(year, parsed.getUTCMonth(), parsed.getUTCDate(), 0, 0, 0, 0)
  );
}

/** Coerce a time-of-day into a canonical "HH:MM" / "HH:MM:SS" string. */
function normalizePickupTime(value) {
  if (value === null || value === undefined || value === '') return null;
  const str = String(value).trim();

  const match = str.match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(am|pm)?/i);
  if (!match) return null;

  let hour = Number(match[1]);
  const minute = match[2];
  const second = match[3] || '00';
  const meridiem = match[4] ? match[4].toLowerCase() : null;

  if (meridiem === 'pm' && hour < 12) hour += 12;
  if (meridiem === 'am' && hour === 12) hour = 0;

  if (hour > 23 || Number(minute) > 59) return null;

  return `${String(hour).padStart(2, '0')}:${minute}:${second}`;
}

class EnquiryService {
  /**
   * @param {Object=} deps
   * @param {import('@prisma/client').PrismaClient=} deps.prisma
   * @param {BookingService=} deps.bookingService
   * @param {ClientService=} deps.clientService
   */
  constructor(deps = {}) {
    this.prisma = deps.prisma || prisma;
    // THE canonical vehicle/driver/vendor writer for the consignment — the same
    // class the Vehicle Hire routes use. Injectable so tests can substitute it.
    this.tripAssignment = deps.tripAssignment || new TripVehicleAssignmentService({ prisma: this.prisma });
    this.tripProvisioning = deps.tripProvisioning || new TripProvisioningService({ prisma: this.prisma });
    this.bookingService = deps.bookingService || new BookingService();
    this.clientService = deps.clientService || new ClientService();
    this.events = deps.events || eventService;
    this.assignments = deps.assignments || assignmentService;
    // The availability / conflict rules (rules 1-8). Reused, never restated, so
    // a reservation re-check at customer acceptance and the check that allowed
    // the reservation are literally the same code.
    this.enquiryAssignment = deps.enquiryAssignment || assignmentService;
    this.realtime = deps.realtime || realtime;
  }

  // =========================================================================
  // CREATE
  // =========================================================================

  /**
   * Create an enquiry from the booking form.
   *
   * Works with or without a logged-in customer. `ctx.user` (from `protect`) is
   * attached as customer_id when present; otherwise the enquiry is created as a
   * guest and a scoped access token is minted so the customer lands straight on
   * the confirmation page — no login redirect, no lost form data.
   *
   * @param {Object} input - validated request body
   * @param {{user?:object, sessionKey?:string}} [ctx]
   * @returns {Promise<{enquiry:object, accessToken:object|null}>}
   */
  async createEnquiry(input, ctx = {}) {
    // ── Idempotency key handling for admin manual bookings ─────────────────
    // Only applies when source=MANUAL and actor is ADMIN.
    // The key is generated by the frontend, reused on retry, and enforced by
    // the unique index on bookings.idempotency_key.
    let idempotencyKey = null;
    const source = (input.source && String(input.source).toLowerCase()) || 'online';
    const isAdminActor = Boolean(ctx.user && ADMIN_ROLES.includes(ctx.user.role));
    const isAdminManual = isAdminActor && source === 'manual';
    // THE PERSISTED ORIGIN MARKER.
    //
    // It is derived ONLY from the verified JWT principal — never from the
    // request body. A customer cannot claim to be an admin, and an admin
    // creating an enquiry from the admin panel is recorded as such even if the
    // browser sends no `source` field at all. Legacy rows keep NULL and are
    // classified from their ENQUIRY_CREATED event by
    // `isAdminCreatedEnquiry()`.
    const persistedSource = isAdminActor ? 'ADMIN_PANEL' : 'WEBSITE';

    if (isAdminManual) {
      idempotencyKey = input.idempotency_key || null;
      if (idempotencyKey) {
        // Validate format: alphanumeric, hyphens, underscores, 32-128 chars
        if (typeof idempotencyKey !== 'string' || idempotencyKey.length < 32 || idempotencyKey.length > 128) {
          throw new ValidationError({ message: 'Invalid idempotency key format' });
        }
        if (!/^[a-zA-Z0-9_-]+$/.test(idempotencyKey)) {
          throw new ValidationError({ message: 'Idempotency key contains invalid characters' });
        }

        // Check if a booking already exists with this key
        const existingBooking = await this.prisma.booking.findUnique({
          where: { idempotency_key: idempotencyKey },
          select: { booking_id: true, booking_number: true, status: true },
        });

        if (existingBooking) {
          // Return the existing booking's enquiry to maintain idempotency
          const existingEnquiry = await this.prisma.enquiry.findFirst({
            where: { booking_id: existingBooking.booking_id },
            orderBy: { enquiry_id: 'desc' },
          });

          logger.info(
            { idempotencyKey, existingBookingId: existingBooking.booking_id },
            'enquiry.idempotent_replay'
          );

          return {
            enquiry: existingEnquiry,
            accessToken: null,
            bookingId: existingBooking.booking_id,
            booking_number: existingBooking.booking_number,
            bookingReference: existingBooking.booking_number,
            tripId: null,
            tripNumber: null,
            idempotentReplay: true,
          };
        }

        // Check if an enquiry already exists with this key (incomplete previous attempt)
        const existingEnquiry = await this.prisma.enquiry.findUnique({
          where: { idempotency_key: idempotencyKey },
          select: { enquiry_id: true, enquiry_number: true, booking_id: true, status: true },
        });

        if (existingEnquiry) {
          logger.info(
            { idempotencyKey, existingEnquiryId: existingEnquiry.enquiry_id, hasBooking: !!existingEnquiry.booking_id },
            'enquiry.idempotent_replay_enquiry_exists'
          );

          // If enquiry has no booking yet, we'll continue and complete the booking creation
          // The unique constraint on bookings.idempotency_key will prevent duplicates
          // Return the existing enquiry to avoid creating a duplicate
          return {
            enquiry: existingEnquiry,
            accessToken: null,
            bookingId: existingEnquiry.booking_id,
            booking_number: null,
            bookingReference: null,
            tripId: null,
            tripNumber: null,
            idempotentReplay: true,
            enquiryExistsWithoutBooking: !existingEnquiry.booking_id,
          };
        }
      }
    }

    // ── Validate the fields that make an enquiry meaningful ──────────────
    //
    // A request is only meaningful once we know WHERE it goes, WHEN, in WHAT,
    // and WHO to call. The load description (material) is deliberately NOT in
    // that list: customers regularly book a vehicle before they know what is
    // going in it, and the transport team captures it on the call. It is stored
    // as NULL when unanswered — never as a placeholder string.
    const pickupLocation = clean(input.pickup_location || input.pickup, 200);
    const dropLocation = clean(input.drop_location || input.drop, 200);
    const material = clean(input.material || input.goods_description, 200);
    const customerName = clean(input.customer_name || input.customerName, 120);
    const customerMobile = normalizeMobile(
      input.customer_mobile || input.customerMobile || input.mobile
    );

    const errors = [];
    if (!pickupLocation) errors.push({ field: 'pickup_location', message: 'Pickup location is required' });
    if (!dropLocation) errors.push({ field: 'drop_location', message: 'Drop location is required' });
    if (!customerName) errors.push({ field: 'customer_name', message: 'Customer name is required' });
    if (!customerMobile) {
      errors.push({ field: 'customer_mobile', message: 'A valid 10-digit Indian mobile number is required' });
    }

    const pickupDate = parsePickupDate(input.pickup_date);
    if (!pickupDate) {
      errors.push({ field: 'pickup_date', message: 'A valid pickup date is required' });
    }

    const pickupTime = normalizePickupTime(input.pickup_time);
    if (!pickupTime) {
      errors.push({ field: 'pickup_time', message: 'A valid pickup time is required' });
    }

    const requestedVehicleName = clean(
      input.requested_vehicle_name || input.requested_vehicle || input.vehicle,
      120
    );
    if (!requestedVehicleName) {
      errors.push({ field: 'requested_vehicle_name', message: 'Please select a vehicle' });
    }

    if (errors.length) {
      throw new ValidationError({ message: 'Enquiry validation failed', details: errors });
    }

    // A pickup date in the past is always a customer typo, never a real request.
    // Compared in the SAME UTC frame as parsePickupDate, so "today" is never
    // judged against a shifted boundary.
    const todayStart = new Date();
    todayStart.setUTCHours(0, 0, 0, 0);
    if (pickupDate.getTime() < todayStart.getTime()) {
      throw new ValidationError({
        message: 'Pickup date cannot be in the past',
        details: [{ field: 'pickup_date', message: 'Pickup date cannot be in the past' }],
      });
    }

    const weight = toFiniteNumber(input.weight);
    if (weight !== null && weight < 0) {
      throw new ValidationError({
        message: 'Weight cannot be negative',
        details: [{ field: 'weight', message: 'Weight cannot be negative' }],
      });
    }
    const quantity = toFiniteNumber(input.quantity);
    if (quantity !== null && quantity < 0) {
      throw new ValidationError({
        message: 'Quantity cannot be negative',
        details: [{ field: 'quantity', message: 'Quantity cannot be negative' }],
      });
    }

    // ── Identity ─────────────────────────────────────────────────────────
    let customerId = null;
    if (ctx.user && ctx.user.user_id && !ADMIN_ROLES.includes(ctx.user.role)) {
      const user = await this.prisma.user.findUnique({
        where: { user_id: ctx.user.user_id },
        select: { user_id: true, is_active: true },
      });
      if (user && user.is_active !== false) customerId = user.user_id;
    }

    // A logged-in customer's own name/number wins over anything posted.
    let finalName = customerName;
    let finalMobile = customerMobile;
    let finalEmail = clean(input.customer_email || input.email, 160);
    if (customerId) {
      const user = await this.prisma.user.findUnique({
        where: { user_id: customerId },
        select: { first_name: true, last_name: true, phone: true, email: true },
      });
      if (user) {
        finalName = [user.first_name, user.last_name].filter(Boolean).join(' ').trim() || finalName;
        finalMobile = normalizeMobile(user.phone) || finalMobile;
        finalEmail = user.email || finalEmail;
      }
    }

    // ── Source / intake-channel attribution ──────────────────────────────
    const intakeChannel = input.intake_channel ? String(input.intake_channel).toUpperCase() : null;

    // ── Actor / creator attribution ──────────────────────────────────────
    // An authenticated admin creating a manual booking is recorded as the
    // ENQUIRY_CREATED actor (actorType ADMIN) rather than being attached as the
    // customer. The customer's name/mobile still come from the form fields the
    // admin filled in on the customer's behalf. A logged-in customer or guest
    // keeps the existing CUSTOMER attribution.
    let actorType = 'CUSTOMER';
    let actorId = customerId ?? null;
    let actorName = finalName;
    let metaSource = customerId ? 'logged_in' : 'guest';
    if (ctx.user && ADMIN_ROLES.includes(ctx.user.role)) {
      actorType = 'ADMIN';
      actorId = ctx.user.user_id;
      actorName = ctx.user.first_name || 'Bihar Transport Admin';
      metaSource = source; // 'manual' for admin-created bookings
    }

    // ── Requested vehicle reference (optional FK) ────────────────────────
    let requestedVehicleId = toFiniteNumber(input.requested_vehicle_id);
    if (requestedVehicleId) {
      const vehicle = await this.prisma.transportVehicle.findUnique({
        where: { vehicle_id: requestedVehicleId },
        select: { vehicle_id: true, vehicle_name: true, vehicle_type: true },
      });
      // Never trust a posted id: if it does not resolve, store NULL and keep
      // the human-readable name the customer actually chose.
      requestedVehicleId = vehicle ? vehicle.vehicle_id : null;
      if (vehicle) {
        requestedVehicleName = vehicle.vehicle_name || vehicle.vehicle_type || requestedVehicleName;
      }
    }

    const estimatedMin = toFiniteNumber(input.estimated_price_min ?? input.estimated_price);
    const estimatedMax = toFiniteNumber(input.estimated_price_max);

    // ── Source / intake-channel attribution ──────────────────────────────
    // Online customers submit with source 'online' (or unset). An admin creating
    // an enquiry submits source 'admin_panel' (or 'manual') plus an optional
    // intake channel (PHONE | WHATSAPP | WALK_IN | REFERRAL).
    //
    // The ENQUIRY_CREATED event keeps the human-readable attribution, while
    // `enquiries.source` stores the verified origin marker (ADMIN_PANEL /
    // WEBSITE) written above. The event remains the legacy fallback for rows
    // that predate the column.

    // ── Persist ──────────────────────────────────────────────────────────
    // The enquiry_number is the single customer-facing id: BTB-{enquiry_id}.
    // It is derived from the DB-assigned serial and written inside the SAME
    // transaction. `reference_code` mirrors it at birth and never changes; the
    // Booking adopts that exact string on conversion.
    const created = await this.prisma.$transaction(async (tx) => {
      const row = await tx.enquiry.create({
        data: {
          // Placeholder first; replaced with BTB-{enquiry_id} below once the
          // sequence has handed us an id. The unique index is the final
          // guarantee.
          enquiry_number: `PENDING-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`,
          customer_id: customerId,
          customer_name: finalName,
          customer_mobile: finalMobile,
          customer_email: finalEmail,
          session_key: clean(ctx.sessionKey, 120),
          idempotency_key: idempotencyKey,
          // Explicit, server-derived origin. This is the durable answer to
          // "was this created by an admin?" — the client's posted `source`
          // string is never used for that decision.
          source: persistedSource,

          pickup_location: pickupLocation,
          pickup_address: clean(input.pickup_address, 400),
          pickup_latitude: toFiniteNumber(input.pickup_latitude),
          pickup_longitude: toFiniteNumber(input.pickup_longitude),
          drop_location: dropLocation,
          drop_address: clean(input.drop_address, 400),
          drop_latitude: toFiniteNumber(input.drop_latitude),
          drop_longitude: toFiniteNumber(input.drop_longitude),
          distance_km: toFiniteNumber(input.distance_km),

          requested_vehicle_id: requestedVehicleId,
          requested_vehicle_name: requestedVehicleName,

          material,
          quantity,
          quantity_unit: clean(input.quantity_unit, 40),
          weight,
          weight_unit: clean(input.weight_unit, 40),
          goods_category: clean(input.goods_category, 80),
          fragile: input.fragile === true || input.fragile === 'true',
          special_instructions: clean(input.special_instructions, 1000),

          pickup_date: pickupDate,
          pickup_time: pickupTime,

          estimated_price_min: estimatedMin,
          estimated_price_max: estimatedMax,
          price_status: estimatedMin !== null || estimatedMax !== null ? 'ESTIMATED' : 'NOT_QUOTED',
        },
      });

      // The serial is the database primary key: no date, no padding, no
      // collision probe and no second identifier.
      const enquiryNumber = buildSerialReferenceCode(row.enquiry_id);
      const finalRow = await tx.enquiry.update({
        where: { enquiry_id: row.enquiry_id },
        // reference_code mirrors enquiry_number at birth and never changes —
        // it is the single ID carried into bookings.reference_code on
        // conversion (Request ID = Enquiry ID = Booking ID).
        data: { enquiry_number: enquiryNumber, reference_code: enquiryNumber },
      });

      await this.events.addEvent(
        {
          enquiryId: finalRow.enquiry_id,
          eventType: 'ENQUIRY_CREATED',
          actorType,
          actorId,
          actorName,
          message: 'Request received',
          metadata: {
            pickup: pickupLocation,
            drop: dropLocation,
            vehicle: requestedVehicleName,
            source: metaSource,
            ...(intakeChannel ? { intake_channel: intakeChannel } : {}),
            ...(actorType === 'ADMIN'
              ? {
                  created_by_admin_id: actorId,
                  created_by_admin_name: actorName,
                }
              : {}),
          },
        },
        tx
      );

      return finalRow;
    });

    // ── Auto-link Client for online portal enquiries ─────────────────────
    // For enquiries from online portal (non-admin), find or create the Client
    // record by normalized mobile so all portal activity appears in the
    // client's unified history.
    if (finalMobile) {
      const normalizedMobile = this.clientService.normalizeMobile(finalMobile);
      if (normalizedMobile) {
        const clientData = {
          company_name: finalName || 'Online Customer',
          contact_person: finalName || null,
          email: finalEmail || null,
        };
        const linkSource = source === 'manual' || actorType === 'ADMIN' ? 'OFFLINE_MANUAL' : 'ENQUIRY';
        try {
          const client = await this.clientService.findOrCreateByPhone(
            normalizedMobile,
            clientData,
            linkSource
          );
          // Direct canonical link plus the normalised contact number.
          await this.prisma.enquiry.update({
            where: { enquiry_id: created.enquiry_id },
            data: { customer_mobile: normalizedMobile, client_id: client.client_id },
          });
          created.client_id = client.client_id;
        } catch (err) {
          // Log but don't fail the enquiry creation
          logger.warn(
            { err: err.message, enquiryId: created.enquiry_id },
            'enquiry.client_link_failed'
          );
        }
      }
    }

    // If we got an existing enquiry without a booking (from pre-check), use it for booking creation
    const enquiryForBooking = created.enquiryExistsWithoutBooking
      ? await this.prisma.enquiry.findUnique({ where: { enquiry_id: created.enquiry_id } })
      : created;

    // ── Manual admin booking: also create the canonical Booking + Trip ──
    // The admin is completing the booking on behalf of a customer, so the
    // enquiry is advanced straight to CONFIRMED with a linked Booking and Trip.
    // This reuses the EXISTING BookingService and TripProvisioningService — no
    // second booking system, no manual_orders table, no duplicate Trip.
    let bookingResult = null;
    let tripResult = null;
    if (source === 'manual' && actorType === 'ADMIN') {
      try {
        // Resolve or create the customer account (mobile lookup / guest fallback).
        // `{ user: null }` ensures the authenticated admin is NOT treated as the
        // customer; the customer's name/mobile from the form are used instead.
        const customerUser = await this._resolveOrCreateUserForEnquiry(
          enquiryForBooking,
          { user: null }
        );

        // Create the canonical Booking via the existing service.
        // confirmation_source = 'ADMIN' makes the record identifiable as admin-created.
        // invoicePolicy = 'DEFER' so no invoice is raised automatically (matches
        // the online flow where no invoice exists until customer acceptance).
        // Enquiry model has pickup_location/drop_location but not pickup_city/drop_city.
        // Derive city from location or default to Begusarai (the service area).
        const pickupCity = enquiryForBooking.pickup_address
          ? enquiryForBooking.pickup_address.split(',')[0].trim()
          : enquiryForBooking.pickup_location || 'Begusarai';
        const dropCity = enquiryForBooking.drop_address
          ? enquiryForBooking.drop_address.split(',')[0].trim()
          : enquiryForBooking.drop_location || 'Begusarai';

        bookingResult = await this.bookingService.createBooking({
          user_id: customerUser.user_id,
          // SAME single-ID rule as the customer-accept path: copy the
          // enquiry's reference_code verbatim, link via enquiry_id.
          reference_code:
            enquiryForBooking.reference_code || created.reference_code || created.enquiry_number,
          enquiry_id: enquiryForBooking.enquiry_id,
          client_id: enquiryForBooking.client_id || created.client_id || null,
          driver_id: enquiryForBooking.assigned_driver_id || null,
          vehicle_id: enquiryForBooking.assigned_vehicle_id || null,
          partner_id: enquiryForBooking.assigned_partner_id || null,
          vehicle_owner_id: enquiryForBooking.assigned_owner_id || null,

          pickup_location: enquiryForBooking.pickup_location,
          pickup_address: enquiryForBooking.pickup_address || null,
          pickup_city: pickupCity,
          pickup_state: 'Bihar',
          pickup_date: enquiryForBooking.pickup_date
            ? new Date(created.pickup_date).toISOString().split('T')[0]
            : '',
          pickup_time: created.pickup_time,
          drop_location: created.drop_location,
          drop_address: created.drop_address || null,
          drop_city: dropCity,
          drop_state: 'Bihar',

          goods_description: created.material || '',
          goods_type: created.goods_category || null,
          goods_weight_kg: null,
          number_of_items:
            created.quantity !== null ? Math.round(created.quantity) : 1,
          quantity_unit: created.quantity_unit || null,
          weight_unit: created.weight_unit || null,
          fragile: created.fragile,
          special_instructions: created.special_instructions || null,

          vehicle_type_required:
            created.assigned_vehicle_type || created.requested_vehicle_name,
          estimated_distance_km: created.distance_km,
          estimated_price: created.estimated_price_min,
          final_price: created.final_quoted_price,

          status: 'confirmed',
          quote_status: 'ACCEPTED',
          confirmation_source: 'ADMIN',
          quote_remarks: enquiryForBooking.quote_remarks || null,
          quote_sent_at: enquiryForBooking.quoted_at || null,
          quote_accepted_at: new Date(),

          driver_name_snapshot: enquiryForBooking.assigned_driver_name || null,
          truck_number_snapshot: enquiryForBooking.assigned_vehicle_number || null,
          mobile_snapshot: enquiryForBooking.customer_mobile,

          invoicePolicy: 'DEFER',
          idempotency_key: idempotencyKey,
        });

        // Provision the ONE operational Trip for this booking (source = MANUAL).
        tripResult = await this.tripProvisioning.ensureTripForBooking(
          bookingResult.booking_id,
          { sourceType: 'MANUAL', actorId: actorId }
        );

        // Link the enquiry to the booking and advance it to CONFIRMED.
        await this.prisma.enquiry.update({
          where: { enquiry_id: enquiryForBooking.enquiry_id },
          data: {
            booking_id: bookingResult.booking_id,
            status: 'CONFIRMED',
            confirmed_at: new Date(),
          },
        });

        // Audit event for the manual booking creation.
        await this.events.addEvent(
          {
            enquiryId: enquiryForBooking.enquiry_id,
            eventType: 'CUSTOMER_ACCEPTED',
            actorType: 'ADMIN',
            actorId: actorId,
            actorName: actorName,
            message: 'Manual booking created by admin',
            metadata: {
              booking_id: bookingResult.booking_id,
              booking_number: bookingResult.booking_number,
              source: 'MANUAL',
              created_by_admin_id: actorId,
              created_by_admin_name: actorName,
            },
          }
        );
      } catch (err) {
        // Handle unique constraint violation on idempotency_key (race condition)
        if (err?.code === 'P2002' && err?.meta?.target?.includes('idempotency_key') && idempotencyKey) {
          logger.warn(
            { idempotencyKey, enquiryId: enquiryForBooking.enquiry_id },
            'enquiry.idempotent_replay_race'
          );

          // Fetch the existing booking and return it
          const existingBooking = await this.prisma.booking.findUnique({
            where: { idempotency_key: idempotencyKey },
            select: { booking_id: true, booking_number: true, status: true },
          });

          if (existingBooking) {
            const existingEnquiry = await this.prisma.enquiry.findFirst({
              where: { booking_id: existingBooking.booking_id },
              orderBy: { enquiry_id: 'desc' },
            });

            // Return the existing result instead of failing
            return {
              enquiry: existingEnquiry,
              accessToken: null,
              bookingId: existingBooking.booking_id,
              booking_number: existingBooking.booking_number,
              bookingReference: existingBooking.booking_number,
              tripId: null,
              tripNumber: null,
              idempotentReplay: true,
            };
          }
        }

        // Never fail the enquiry creation if booking/trip provisioning fails.
        // The enquiry remains visible in the admin workspace for conversion.
        logger.error(
          { err: err.message, enquiryId: enquiryForBooking.enquiry_id },
          'enquiry.manual_booking_creation_failed'
        );
      }
    }

    // Determine which enquiry to use for final response
    const responseEnquiry = enquiryForBooking || created;

    // Mint the guest access token AFTER commit, so a token is never handed out
    // for an enquiry that failed to save.
    let accessToken = null;
    if (!customerId) {
      try {
        accessToken = issueEnquiryAccessToken({
          enquiryId: responseEnquiry.enquiry_id,
          enquiryNumber: responseEnquiry.enquiry_number,
        });
      } catch (err) {
        // A missing JWT_SECRET must not lose a saved enquiry: log loudly, and
        // the customer can still track with an OTP later.
        logger.error({ err: err.message }, 'enquiry.access_token_issue_failed');
      }
    }

    logger.info(
      { enquiryId: responseEnquiry.enquiry_id, enquiryNumber: responseEnquiry.enquiry_number, customerId },
      'enquiry.created'
    );

    // Owner notification — AFTER the enquiry is committed, so an SMTP failure
    // can never roll back or fail the enquiry the customer just submitted.
    // Fire-and-forget: the HTTP response does not wait on SMTP.
    this._notifyOwnerOfNewEnquiry(responseEnquiry);

    // Admin room gets it immediately so the enquiries table is live.
    this.realtime.emitEnquiryToAdmins(responseEnquiry.enquiry_id, 'enquiry:created');

    return {
      enquiry: responseEnquiry,
      accessToken,
      ...(bookingResult
        ? {
            bookingId: bookingResult.booking_id,
            booking_number: bookingResult.booking_number,
            bookingReference: bookingResult.booking_reference,
            tripId: tripResult?.trip?.trip_id || null,
            tripNumber: tripResult?.trip?.trip_number || null,
          }
        : {}),
    };
  }

  /**
   * Email the transport OWNER about a new enquiry. Never throws.
   *
   * createEnquiry() is the single creation point for every enquiry entry path
   * (guest, registered customer, mobile app — all POST /api/enquiries), so
   * hooking here guarantees exactly one notification per enquiry.
   * @private
   */
  _notifyOwnerOfNewEnquiry(enquiry) {
    // eslint-disable-next-line global-require
    const { sendNewInquiryNotificationEmail } = require('./emailService');

    Promise.resolve()
      .then(() => sendNewInquiryNotificationEmail(enquiry))
      .then((result) => {
        if (result && result.success === false) {
          logger.warn(
            { enquiryId: enquiry?.enquiry_id, reason: result.message },
            'enquiry.owner_notification_skipped'
          );
        }
      })
      .catch((err) => {
        // Enquiry = SUCCESS, Email = FAILED. Log loudly, never rethrow.
        logger.error(
          {
            enquiryId: enquiry?.enquiry_id,
            enquiryNumber: enquiry?.enquiry_number,
            message: err?.message,
            code: err?.code,
            responseCode: err?.responseCode,
            command: err?.command,
          },
          'enquiry.owner_notification_failed'
        );
      });
  }

  // =========================================================================
  // READ + ACCESS CONTROL
  // =========================================================================

  /**
   * Load one enquiry with the customer-safe relation select.
   * @param {number} enquiryId
   * @returns {Promise<object>}
   */
  async loadForCustomer(enquiryId) {
    const enquiry = await this.prisma.enquiry.findUnique({
      where: { enquiry_id: Number(enquiryId) },
      include: customerRelationSelect,
    });
    if (!enquiry) throw new NotFoundError({ message: 'Enquiry not found' });
    return enquiry;
  }

  /**
   * Load one enquiry with the full admin relation select.
   * @param {number} enquiryId
   * @returns {Promise<object>}
   */
    async loadForAdmin(enquiryId) {
      // `enquiry_id` is an integer column. Coercing a non-numeric value with
      // Number() yields NaN, which Prisma rejects with a raw client validation
      // error — and an unhandled Prisma error surfaces as HTTP 500. A malformed
      // id is a client mistake, so it is reported as a 400 with a clear message.
      const id = Number(enquiryId);
      if (!Number.isInteger(id) || id <= 0) {
        throw new ValidationError({ message: 'Invalid enquiry id' });
      }

      const enquiry = await this.prisma.enquiry.findUnique({
        where: { enquiry_id: id },
        include: adminRelationSelect,
      });
      if (!enquiry) throw new NotFoundError({ message: 'Enquiry not found' });
      return this.withTripId(enquiry);
    }

  /**
   * Add the canonical operational `trip_id` to an enquiry row (or a page of
   * rows) WITHOUT altering any existing field or identifier.
   *
   * A consignment has at most one operational Trip, anchored either on
   * `trips.enquiry_id` (pre-acceptance reservation) or `trips.booking_id`. The
   * same lookup order as TripProvisioningService is used: enquiry_id first,
   * then booking_id, and the earliest trip_id when more than one row exists.
   * This is a read-only projection; it never provisions or writes.
   *
   * Reduced test/read-only Prisma doubles may not model `trip`; in that case
   * the field is simply null. Real query errors propagate unchanged.
   *
   * @param {object} enquiry
   * @returns {Promise<object>}
   */
  async withTripId(enquiry) {
    const [row] = await this.withTripIds([enquiry]);
    return row || enquiry;
  }

  /**
   * Batched form of `withTripId` for the admin list — one Trip query per page.
   *
   * @param {object[]} rows
   * @returns {Promise<object[]>}
   */
  async withTripIds(rows) {
    const list = Array.isArray(rows) ? rows : [];
    if (list.length === 0) return [];

    const tripModel = this.prisma && this.prisma.trip;
    if (!tripModel || typeof tripModel.findMany !== 'function') {
      return list.map((row) => ({ ...row, trip_id: null }));
    }

    const positiveInt = (value) => {
      const n = Number(value);
      return Number.isSafeInteger(n) && n > 0 ? n : null;
    };

    const enquiryIds = Array.from(
      new Set(list.map((row) => positiveInt(row?.enquiry_id)).filter(Boolean))
    );
    const bookingIds = Array.from(
      new Set(
        list
          .map((row) => positiveInt(row?.booking_id ?? row?.booking?.booking_id))
          .filter(Boolean)
      )
    );
    if (enquiryIds.length === 0 && bookingIds.length === 0) {
      return list.map((row) => ({ ...row, trip_id: null }));
    }

    const or = [];
    if (enquiryIds.length > 0) or.push({ enquiry_id: { in: enquiryIds } });
    if (bookingIds.length > 0) or.push({ booking_id: { in: bookingIds } });

    const trips = await tripModel.findMany({
      where: { OR: or },
      orderBy: { trip_id: 'asc' },
      select: { trip_id: true, enquiry_id: true, booking_id: true },
    });

    const byEnquiry = new Map();
    const byBooking = new Map();
    for (const trip of Array.isArray(trips) ? trips : []) {
      const tripId = positiveInt(trip?.trip_id);
      if (!tripId) continue;
      const enquiryId = positiveInt(trip?.enquiry_id);
      const bookingId = positiveInt(trip?.booking_id);
      if (enquiryId && !byEnquiry.has(enquiryId)) byEnquiry.set(enquiryId, tripId);
      if (bookingId && !byBooking.has(bookingId)) byBooking.set(bookingId, tripId);
    }

    return list.map((row) => {
      const enquiryId = positiveInt(row?.enquiry_id);
      const bookingId = positiveInt(row?.booking_id ?? row?.booking?.booking_id);
      const tripId =
        (enquiryId && byEnquiry.get(enquiryId)) ||
        (bookingId && byBooking.get(bookingId)) ||
        null;
      return { ...row, trip_id: tripId };
    });
  }

  /**
   * Was this enquiry created by an authenticated admin?
   *
   * SOURCE OF TRUTH, IN ORDER
   *   1. `enquiries.source` — the persisted marker written by createEnquiry()
   *      from the verified JWT principal. 'ADMIN_PANEL' means yes, 'WEBSITE'
   *      means no.
   *   2. Legacy rows have `source = NULL`. For those ONLY, the immutable
   *      ENQUIRY_CREATED audit event is inspected: actor_type must be ADMIN and
   *      its metadata must carry an admin marker (`source` admin_panel/manual
   *      or `created_by_admin_id`).
   *
   * A request body, query string or client-supplied `source` is NEVER consulted
   * here. That is what stops a website enquiry from bypassing customer
   * acceptance by pretending to be admin-created.
   *
   * @param {object|number|string} enquiryOrId
   * @param {object|null} [tx] - Optional Prisma transaction client
   * @returns {Promise<boolean>}
   */
  async isAdminCreatedEnquiry(enquiryOrId, tx = null) {
    const client = tx || this.prisma;
    let enquiry = enquiryOrId;

    if (typeof enquiryOrId === 'number' || typeof enquiryOrId === 'string') {
      const id = Number(enquiryOrId);
      if (!Number.isInteger(id) || id <= 0) return false;
      enquiry = await client.enquiry.findUnique({
        where: { enquiry_id: id },
        select: { enquiry_id: true, source: true },
      });
    }

    if (!enquiry || !enquiry.enquiry_id) return false;

    const marker = enquiry.source ? String(enquiry.source).toUpperCase() : null;
    if (marker) return marker === 'ADMIN_PANEL' || marker === 'ADMIN_DASHBOARD';

    // Legacy rows: fall back to the immutable creation event. Guarded so
    // reduced test/read-only Prisma doubles without the audit model are
    // classified as non-admin instead of throwing.
    if (!client.enquiryEvent || typeof client.enquiryEvent.findFirst !== 'function') {
      return false;
    }
    const creation = await client.enquiryEvent.findFirst({
      where: { enquiry_id: enquiry.enquiry_id, event_type: 'ENQUIRY_CREATED' },
      orderBy: { created_at: 'asc' },
      select: { actor_type: true, metadata: true },
    });
    if (!creation || creation.actor_type !== 'ADMIN') return false;

    const meta =
      creation.metadata && typeof creation.metadata === 'object' ? creation.metadata : {};
    const metaSource = String(meta.source || '').toLowerCase();
    return (
      metaSource === 'admin_panel' ||
      metaSource === 'manual' ||
      meta.created_by_admin_id != null
    );
  }

  /**
   * Resolve an enquiry by its canonical number (used by the confirmation page,
   * which is addressed as /booking/enquiry/:enquiryNumber).
   * @param {string} enquiryNumber
   * @returns {Promise<object>}
   */
  async loadByNumber(enquiryNumber) {
    // Accepts BTB-2507, btb-2507, #BTB-2507 and the bare serial 2507.
    const number = normalizeEnquiryIdentifier(enquiryNumber);
    if (!number) throw new ValidationError({ message: 'Enquiry number is required' });

    // The serial id is mirrored in both columns. Historical rows may carry a
    // different reference_code, and v1-originated rows store their BTB-XXXXXX
    // code in reference_code only — so resolve either one.
    const enquiry = await this.prisma.enquiry.findFirst({
      where: {
        OR: [{ enquiry_number: number }, { reference_code: number }],
      },
      include: customerRelationSelect,
    });
    if (!enquiry) throw new NotFoundError({ message: 'Enquiry not found' });
    return enquiry;
  }

  /**
   * Authorise a CUSTOMER request for one enquiry.
   *
   * Three accepted proofs of ownership, in priority order:
   *   1. A logged-in user whose user_id owns the enquiry.
   *   2. A signed enquiry-access token scoped to exactly this enquiry.
   *   3. Nothing → 401/403.
   *
   * The mobile number is deliberately NOT an accepted proof. A guessable
   * 10-digit number is not a credential, and accepting it would let anyone read
   * (or accept a quote on) someone else's transport request.
   *
   * @param {object} enquiry
   * @param {{user?:object, enquiryToken?:string}} ctx
   * @returns {{isOwner:boolean, via:'user'|'guest_token'}}
   * @throws {UnauthorizedError|ForbiddenError}
   */
  assertCustomerAccess(enquiry, ctx = {}) {
    if (ctx.user && ctx.user.user_id && enquiry.customer_id === ctx.user.user_id) {
      return { isOwner: true, via: 'user' };
    }

    const token = ctx.enquiryToken;
    if (token) {
      const result = verifyEnquiryAccessToken(token);
      if (result.valid && Number(result.payload.enquiryId) === Number(enquiry.enquiry_id)) {
        return { isOwner: true, via: 'guest_token' };
      }
    }

    if (!ctx.user && !token) {
      throw new AppError({
        message: 'Please verify your mobile number to view this enquiry',
        errorCode: 'UNAUTHORIZED',
        statusCode: 401,
      });
    }

    throw new ForbiddenError({ message: 'You do not have access to this enquiry' });
  }

  // =========================================================================
  // ADMIN — ASSIGNMENT
  // =========================================================================

  /**
   * Assign vehicle / driver / partner / transport owner to an enquiry.
   *
   * All eight assignment rules run inside the transaction. Any partial value
   * already on the enquiry is carried forward and re-validated, so assigning a
   * driver without a vehicle still gets the coherence + capacity checks.
   *
   * ── WHY THIS NOW ALSO TOUCHES THE TRIP ────────────────────────────────────
   * This method used to write ONLY to `enquiries.assigned_*`. The Vehicle Hire
   * page reads the canonical assignment from the operational `trips` row, so an
   * enquiry with a vehicle assigned here was invisible there — two screens,
   * two columns, one disagreement. That was the reported bug.
   *
   * The canonical write now happens through `TripVehicleAssignmentService`,
   * which is the SAME service the Vehicle Hire page's `/assign` endpoint calls.
   * The enquiry-level columns and audit events below are kept because the
   * customer-facing enquiry timeline depends on them — they are mirrors of the
   * one current assignment, not a second source of truth.
   *
   * @param {number} enquiryId
   * @param {{vehicle_id?:number, driver_id?:number, partner_id?:number, owner_id?:number, note?:string}} input
   * @param {{adminId:number, adminName:string}} admin
   * @param {{isReassignment?:boolean}} [opts]
   * @returns {Promise<object>} the updated enquiry
   */
  async adminAssign(enquiryId, input, admin, opts = {}) {
    const enquiry = await this.loadForAdmin(enquiryId);
    if (isTerminal(enquiry.status)) {
      throw new ConflictError({
        message: `Cannot assign resources to an enquiry that is ${enquiry.status.toLowerCase()}`,
      });
    }

    const vehicleId = toFiniteNumber(input.vehicle_id) ?? enquiry.assigned_vehicle_id;
    const driverId = toFiniteNumber(input.driver_id) ?? enquiry.assigned_driver_id;
    const partnerId = toFiniteNumber(input.partner_id) ?? enquiry.assigned_partner_id;
    const ownerId = toFiniteNumber(input.owner_id) ?? enquiry.assigned_owner_id;

    const hasAnyChange =
      toFiniteNumber(input.vehicle_id) !== null ||
      toFiniteNumber(input.driver_id) !== null ||
      toFiniteNumber(input.partner_id) !== null ||
      toFiniteNumber(input.owner_id) !== null;

    if (!hasAnyChange) {
      throw new ValidationError({
        message: 'Provide at least one of vehicle_id, driver_id, partner_id or owner_id',
      });
    }

    const result = await this.prisma.$transaction(async (tx) => {
      // Re-read inside the transaction so a concurrent assignment cannot make
      // our validation stale.
      const fresh = await tx.enquiry.findUnique({
        where: { enquiry_id: enquiry.enquiry_id },
      });

      // Find existing trip for this enquiry (or its booking) to exclude from
      // conflict checks. A consignment never conflicts with its own trip.
      const existingTrip = await tx.trip.findFirst({
        where: {
          OR: [
            { enquiry_id: fresh.enquiry_id },
            ...(fresh.booking_id ? [{ booking_id: fresh.booking_id }] : []),
          ],
        },
        select: { trip_id: true },
      });

      const validated = await this.assignments.validateAssignment(
        {
          enquiry: fresh,
          vehicleId,
          driverId,
          partnerId,
          ownerId,
          isReassignment: Boolean(opts.isReassignment),
          excludeTripId: existingTrip?.trip_id ?? null,
        },
        tx
      );

      const vehicle = validated.vehicle;
      const driver = validated.driver;
      const partner = validated.partner;
      const owner = validated.owner;

      const data = {
        // Immutable customer-facing snapshots.
        assigned_vehicle_number: vehicle ? vehicle.vehicle_number : fresh.assigned_vehicle_number,
        assigned_vehicle_type: vehicle
          ? (vehicle.vehicle_name || vehicle.vehicle_type)
          : fresh.assigned_vehicle_type,
        assigned_driver_name: driver ? driver.driver_name : fresh.assigned_driver_name,
        vehicle_assigned_at: vehicle ? new Date() : fresh.vehicle_assigned_at,
        driver_assigned_at: driver ? new Date() : fresh.driver_assigned_at,
      };

      if (vehicle) data.assigned_vehicle_id = vehicle.vehicle_id;
      if (driver) data.assigned_driver_id = driver.driver_id;
      if (partner) data.assigned_partner_id = partner.partner_id;
      if (owner) data.assigned_owner_id = owner.owner_id;

      // If a vehicle was selected and it belongs to an owner, adopt that owner
      // automatically so the financial system routes payouts correctly.
      if (vehicle && vehicle.owner_id && !ownerId) {
        data.assigned_owner_id = vehicle.owner_id;
      }

      // ── Status advance ────────────────────────────────────────────────
      const nextStatus = this._nextStatusAfterAssignment(fresh.status, Boolean(vehicle), Boolean(driver));
      if (nextStatus && nextStatus !== fresh.status) {
        assertTransition(fresh.status, nextStatus);
        data.status = nextStatus;
      }

      const updated = await tx.enquiry.update({
        where: { enquiry_id: enquiry.enquiry_id },
        data,
      });

      // ── Audit ─────────────────────────────────────────────────────────
      if (vehicle && vehicle.vehicle_id !== fresh.assigned_vehicle_id) {
        await this.events.addEvent(
          {
            enquiryId: enquiry.enquiry_id,
            eventType: opts.isReassignment ? 'REASSIGNED' : 'VEHICLE_ASSIGNED',
            actorType: 'ADMIN',
            actorId: admin.adminId,
            actorName: admin.adminName,
            message: opts.isReassignment
              ? `Vehicle changed to ${vehicle.vehicle_number} (${vehicle.vehicle_name || vehicle.vehicle_type})`
              : `${vehicle.vehicle_name || vehicle.vehicle_type} (${vehicle.vehicle_number}) assigned`,
            metadata: { vehicle_id: vehicle.vehicle_id, vehicle_number: vehicle.vehicle_number, vehicle_type: vehicle.vehicle_type },
          },
          tx
        );
      }

      if (driver && driver.driver_id !== fresh.assigned_driver_id) {
        await this.events.addEvent(
          {
            enquiryId: enquiry.enquiry_id,
            eventType: opts.isReassignment ? 'REASSIGNED' : 'DRIVER_ASSIGNED',
            actorType: 'ADMIN',
            actorId: admin.adminId,
            actorName: admin.adminName,
            // PRIVACY: the driver's name is shown; their mobile number is not
            // part of the metadata and must never be added to it.
            message: opts.isReassignment
              ? `Driver changed to ${driver.driver_name}`
              : `Driver ${driver.driver_name} assigned`,
            metadata: { driver_id: driver.driver_id, driver_name: driver.driver_name },
          },
          tx
        );
      }

      if (partner && partner.partner_id !== fresh.assigned_partner_id) {
        await this.events.addEvent(
          {
            enquiryId: enquiry.enquiry_id,
            eventType: 'PARTNER_ASSIGNED',
            actorType: 'ADMIN',
            actorId: admin.adminId,
            actorName: admin.adminName,
            message: `Transport partner ${partner.partner_name} assigned`,
            metadata: { partner_id: partner.partner_id, partner_name: partner.partner_name },
          },
          tx
        );
      }

      if (nextStatus && nextStatus !== fresh.status) {
        await this.events.addEvent(
          {
            enquiryId: enquiry.enquiry_id,
            eventType: 'STATUS_CHANGED',
            actorType: 'ADMIN',
            actorId: admin.adminId,
            actorName: admin.adminName,
            message: `Status updated to ${nextStatus.replace(/_/g, ' ').toLowerCase()}`,
            metadata: { from: fresh.status, to: nextStatus },
          },
          tx
        );
      }

      if (input.note) {
        await this.events.addEvent(
          {
            enquiryId: enquiry.enquiry_id,
            eventType: 'NOTE_ADDED',
            actorType: 'ADMIN',
            actorId: admin.adminId,
            actorName: admin.adminName,
            message: String(input.note).slice(0, 500),
            customerVisible: false,
          },
          tx
        );
      }

      return updated;
    });

    // ── THE CANONICAL WRITE ─────────────────────────────────────────────────
    // The enquiry columns above are the customer-facing mirror. The operational
    // assignment lives on the Trip, which is what Vehicle Hire reads. Both are
    // written, in that order, through the ONE shared service — so this screen
    // and the Vehicle Hire screen cannot drift apart again.
    try {
      // (a) Make sure the operational record EXISTS. Trip creation used to be a
      //     manual admin action, so a consignment could sit outside Vehicle Hire
      //     entirely — which is exactly how the reported consignment went missing.
      //
      //     Since vehicle + driver are now reserved BEFORE the customer accepts,
      //     this must also work for an enquiry that has no Booking yet: the
      //     reservation trip is anchored on `trips.enquiry_id` and is linked to the
      //     Booking the moment acceptance creates one. Idempotent either way.
      const { trip } = await this.tripProvisioning.ensureTripForEnquiry(result.enquiry_id);

      // (b) Write the canonical assignment onto it. With the reservation path in
      //     place this is no longer a no-op for an un-accepted enquiry — it is
      //     exactly how a vehicle and driver are held for a quote that has not
      //     been sent yet.
      if (trip) {
        await this.tripAssignment.assign(
          { tripId: trip.trip_id },
          {
            vehicle_id: validatedVehicleId(result),
            driver_id: validatedDriverId(result),
            vendor_id: validatedOwnerId(result),
          },
          { userId: admin?.adminId ?? null, role: admin?.role ?? null }
        );
      }
    } catch (syncError) {
      // The enquiry-level assignment has already committed. A failure to mirror
      // it onto the Trip must not lose the operator's work, but it MUST be
      // visible: an enquiry that looks assigned while Vehicle Hire disagrees is
      // exactly the bug this change exists to prevent.
      console.error('Enquiry → Trip vehicle assignment sync failed:', syncError);
      throw syncError;
    }

    await this._broadcastAfterChange(result.enquiry_id, 'vehicle:assigned', {
      vehicle_assigned: Boolean(result.assigned_vehicle_id),
      driver_assigned: Boolean(result.assigned_driver_id),
    });

    return result;
  }

  /**
   * Decide the status an assignment should move the enquiry to.
   *
   * A driver without a vehicle is not yet dispatchable, so that combination
   * falls back to ASSIGNMENT_PENDING rather than claiming progress.
   *
   * @private
   * @param {string} currentStatus
   * @param {boolean} hasVehicle
   * @param {boolean} hasDriver
   * @returns {string|null} the next status, or null to leave status unchanged
   */
  _nextStatusAfterAssignment(currentStatus, hasVehicle, hasDriver) {
    if (hasDriver && !hasVehicle) {
      return canTransition(currentStatus, 'ASSIGNMENT_PENDING') ? 'ASSIGNMENT_PENDING' : null;
    }
    if (hasVehicle && hasDriver) {
      return canTransition(currentStatus, 'DRIVER_ASSIGNED') ? 'DRIVER_ASSIGNED' : null;
    }
    if (hasVehicle && !hasDriver) {
      return canTransition(currentStatus, 'VEHICLE_ASSIGNED') ? 'VEHICLE_ASSIGNED' : null;
    }
    return null;
  }

  // =========================================================================
  // ADMIN — QUOTATION
  // =========================================================================

  /**
   * Save (or update) the admin's final quote WITHOUT notifying the customer.
   *
   * @param {number} enquiryId
   * @param {{final_price:number, remarks?:string}} input
   * @param {{adminId:number, adminName:string}} admin
   * @returns {Promise<object>}
   */
  async adminSetQuote(enquiryId, input, admin) {
    const price = toFiniteNumber(input.final_price);
    if (price === null) {
      throw new ValidationError({ message: 'final_price is required' });
    }
    if (price < MIN_QUOTE_AMOUNT) {
      throw new ValidationError({
        message: `Final quote must be at least ₹${MIN_QUOTE_AMOUNT}`,
      });
    }
    if (price > MAX_QUOTE_AMOUNT) {
      throw new ValidationError({
        message: 'Final quote exceeds the maximum allowed amount',
      });
    }

    const enquiry = await this.loadForAdmin(enquiryId);
    if (isTerminal(enquiry.status)) {
      throw new ConflictError({
        message: `Cannot quote an enquiry that is ${enquiry.status.toLowerCase()}`,
      });
    }
    // Once the customer has accepted, the agreed price is the contract.
    if (isCustomerCommitted(enquiry.status) && enquiry.status !== 'CUSTOMER_ACCEPTED') {
      throw new ConflictError({
        message: 'This enquiry is already confirmed; the quoted price is locked',
      });
    }

    const isUpdate = enquiry.final_quoted_price !== null;

    // ── QUOTE PREPARED ──────────────────────────────────────────────────
    // A valid price is only half the condition. The quote is "prepared" — and
    // therefore publishable — only once a vehicle AND a driver are committed,
    // because a price for a load with no truck is not a quotation the company
    // can honour. Until both exist the price is stored as a draft exactly as
    // before, and the admin UI keeps offering "Send Quote" only when the
    // transition is genuinely available.
    const assignmentComplete = hasRequiredAssignment(enquiry);
    const canPrepare = assignmentComplete && canTransition(enquiry.status, 'QUOTE_READY');
    const nextStatus = canPrepare && enquiry.status !== 'QUOTE_READY' ? 'QUOTE_READY' : null;

    if (nextStatus) assertTransition(enquiry.status, nextStatus);

    const updated = await this.prisma.$transaction(async (tx) => {
      const row = await tx.enquiry.update({
        where: { enquiry_id: enquiry.enquiry_id },
        data: {
          final_quoted_price: price,
          quote_remarks: clean(input.remarks, 1000),
          price_status: 'QUOTED',
          // QUOTE_READY is the existing "quote prepared" state. Setting it here
          // is what makes the Send Quote action available — the admin UI keys
          // that button off this status, so without this write the admin could
          // save a price and still have no way to publish it.
          ...(nextStatus ? { status: nextStatus } : {}),
          // quoted_at / quoted_by record the LAST admin edit; the moment the
          // quote is SENT to the customer is recorded separately by sendQuote().
        },
      });

      await this.events.addEvent(
        {
          enquiryId: enquiry.enquiry_id,
          eventType: isUpdate ? 'QUOTE_UPDATED' : 'QUOTE_CREATED',
          actorType: 'ADMIN',
          actorId: admin.adminId,
          actorName: admin.adminName,
          message: isUpdate
            ? `Quotation updated to ₹${Math.round(price).toLocaleString('en-IN')}`
            : `Quotation prepared: ₹${Math.round(price).toLocaleString('en-IN')}`,
          metadata: {
            final_quoted_price: price,
            previous: isUpdate ? enquiry.final_quoted_price : null,
          },
          // A draft quotation is internal: the customer must not see a price
          // that has not been deliberately sent to them.
          customerVisible: false,
        },
        tx
      );

      if (nextStatus) {
        await this.events.addEvent(
          {
            enquiryId: enquiry.enquiry_id,
            eventType: 'STATUS_CHANGED',
            actorType: 'ADMIN',
            actorId: admin.adminId,
            actorName: admin.adminName,
            message: 'Final quote prepared and ready to send',
            metadata: { from: enquiry.status, to: nextStatus },
          },
          tx
        );
      }

      return row;
    });

    // Admins only — the customer is not told about an unsent quote.
    this.realtime.emitEnquiryToAdmins(enquiry.enquiry_id, 'quote:created');

    return updated;
  }

  /**
   * Send the saved quotation to the customer.
   *
   * This is the moment the customer learns the final price, so it flips the
   * enquiry to AWAITING_CUSTOMER_ACCEPTANCE and stamps quoted_at/quoted_by.
   *
   * GUARDS, in order: a price exists, a vehicle AND a driver are committed, the
   * quote has not already been published, and the enquiry is not closed.
   *
   * IDEMPOTENT: a duplicate request (double-click, retry, two admins racing)
   * resolves to `{ enquiry, alreadySent: true }` rather than an error or a
   * second QUOTE_SENT event. The status move itself is claimed with a
   * conditional updateMany so concurrent sends cannot both win.
   *
   * @param {number} enquiryId
   * @param {{adminId:number, adminName:string}} admin
   * @returns {Promise<{enquiry:object, alreadySent:boolean}>}
   */
  async adminSendQuote(enquiryId, admin) {
    const enquiry = await this.loadForAdmin(enquiryId);

    // 1. A price must exist.
    if (enquiry.final_quoted_price === null) {
      throw new ValidationError({
        message: 'Save a final quote before sending it to the customer',
      });
    }

    // 2. A vehicle and a driver must be committed — the company cannot honour
    //    a price for a load that has no truck assigned to it.
    if (!hasRequiredAssignment(enquiry)) {
      const missing = [];
      if (!enquiry.assigned_vehicle_id) missing.push('a vehicle');
      if (!enquiry.assigned_driver_id) missing.push('a driver');
      throw new ValidationError({
        message: `Assign ${missing.join(' and ')} before sending this quote to the customer`,
      });
    }

    // 3. Duplicate-safe. A double-clicked button, a retried request, or two admins
    //    racing each other must never produce a second "sent" event or an error
    //    the operator has to dismiss — the quote is already published, so return
    //    the current state and tell the caller it was already sent.
    if (enquiry.status === 'AWAITING_CUSTOMER_ACCEPTANCE') {
      return { enquiry, alreadySent: true };
    }

    if (isTerminal(enquiry.status) || isCustomerCommitted(enquiry.status)) {
      throw new ConflictError({
        message: `Cannot send a quote for an enquiry that is ${enquiry.status.toLowerCase()}`,
      });
    }

    // An admin can send a quote from any pre-quote stage (they may have
    // assigned both resources in one action and never touched the intermediate
    // states). Resolve the legal path rather than forcing the row through each
    // step by hand — QUOTE_READY is still recorded, because a final price
    // genuinely exists at that point.
    const path = shortestPath(enquiry.status, 'AWAITING_CUSTOMER_ACCEPTANCE');
    if (!path || path.length === 0) {
      throw new ConflictError({
        message: `Cannot move a ${enquiry.status} enquiry to awaiting customer acceptance`,
      });
    }

    // CLAIM the move first, conditionally on the status we just read. If two
    // admins click Send at the same instant, exactly one updateMany matches; the
    // loser re-reads, sees AWAITING_CUSTOMER_ACCEPTANCE, and returns the
    // already-sent result instead of publishing a second time.
    const claimed = await this.prisma.enquiry.updateMany({
      where: { enquiry_id: enquiry.enquiry_id, status: enquiry.status },
      data: { status: 'AWAITING_CUSTOMER_ACCEPTANCE' },
    });

    if (claimed.count === 0) {
      const current = await this.loadForAdmin(enquiry.enquiry_id);
      if (current.status === 'AWAITING_CUSTOMER_ACCEPTANCE') {
        return { enquiry: current, alreadySent: true };
      }
      throw new ConflictError({
        message: `Cannot send a quote for an enquiry that is ${current.status.toLowerCase()}`,
      });
    }

    const now = new Date();

    const updated = await this.prisma.$transaction(async (tx) => {
      const row = await tx.enquiry.update({
        where: { enquiry_id: enquiry.enquiry_id },
        data: {
          status: 'AWAITING_CUSTOMER_ACCEPTANCE',
          price_status: 'SENT',
          quoted_at: now,
          quoted_by_admin_id: admin.adminId,
        },
      });

      // Record the traversed stages so the timeline is honest about how the
      // enquiry got here (e.g. DRIVER_ASSIGNED → QUOTE_READY → AWAITING…).
      let previous = enquiry.status;
      for (const stage of path) {
        await this.events.addEvent(
          {
            enquiryId: enquiry.enquiry_id,
            eventType: 'STATUS_CHANGED',
            actorType: 'ADMIN',
            actorId: admin.adminId,
            actorName: admin.adminName,
            message:
              stage === 'QUOTE_READY'
                ? 'Final quote prepared'
                : `Status updated to ${stage.replace(/_/g, ' ').toLowerCase()}`,
            metadata: { from: previous, to: stage },
          },
          tx
        );
        previous = stage;
      }

      const amount = Math.round(Number(enquiry.final_quoted_price)).toLocaleString('en-IN');
      await this.events.addEvent(
        {
          enquiryId: enquiry.enquiry_id,
          eventType: 'QUOTE_SENT',
          actorType: 'ADMIN',
          actorId: admin.adminId,
          actorName: admin.adminName,
          message: `Quotation of ₹${amount} sent to customer`,
          metadata: { final_quoted_price: enquiry.final_quoted_price },
        },
        tx
      );

      return row;
    });

    // The customer's live page reacts to this — no refresh.
    await this._broadcastAfterChange(enquiry.enquiry_id, 'quote:ready');

    return { enquiry: updated, alreadySent: false };
  }

  // =========================================================================
  // CUSTOMER — ACCEPT / REJECT / CANCEL
  // =========================================================================

  /**
   * Ensure the confirmed booking has its ONE idempotent ledger entry.
   *
   * The booking has already committed by the time this runs, so a ledger
   * failure must never turn a successful confirmation into an error for the
   * customer. The write is keyed by `booking-confirmed:<booking_id>`, which
   * means a later retry (or the operator's Confirm Order action) repairs a
   * missing entry without ever posting a duplicate.
   *
   * @private
   */
  async _ensureBookingLedger(booking, amount) {
    try {
      return await ensureBookingConfirmedLedger({
        prisma: this.prisma,
        booking,
        amount,
      });
    } catch (err) {
      logger.error(
        { err: err.message, bookingId: booking?.booking_id },
        'enquiry.confirmed_ledger_failed'
      );
      return null;
    }
  }

  /**
   * Customer accepts the final quote.
   *
   * SERVER-AUTHORITATIVE, and deliberately ordered for safety:
   *   1. re-read the enquiry and verify ownership
   *   2. verify the status really is AWAITING_CUSTOMER_ACCEPTANCE
   *   3. verify a final quote actually exists — the client cannot assert a price
   *   4. ATOMICALLY claim the transition (updateMany on the expected status) so
   *      a double-click cannot create two bookings
   *   5. create the canonical Booking through the EXISTING BookingService
   *   6. link booking_id, advance to CONFIRMED, write the audit events
   *   7. notify admin + the assigned driver/partner, emit the live event
   *
   * Step 4's claim is released back to AWAITING_CUSTOMER_ACCEPTANCE if step 5
   * throws, so a transient booking failure never strands the customer.
   *
   * @param {number} enquiryId
   * @param {{user?:object, enquiryToken?:string}} ctx
   * @returns {Promise<{enquiry:object, booking:object}>}
   */
  async customerAccept(enquiryId, ctx) {
    const enquiry = await this.loadForCustomer(enquiryId);
    this.assertCustomerAccess(enquiry, ctx);

    if (enquiry.status === 'CUSTOMER_ACCEPTED' || enquiry.status === 'CONFIRMED') {
      // Idempotent: a repeated tap returns the same outcome, never a 2nd booking.
      const booking = enquiry.booking_id
        ? await this.prisma.booking.findUnique({
            where: { booking_id: enquiry.booking_id },
            select: {
              booking_id: true,
              booking_number: true,
              reference_code: true,
              status: true,
            },
          })
        : null;
      await this._ensureBookingLedger(booking, enquiry.final_quoted_price);
      return { enquiry, booking, alreadyAccepted: true };
    }

    if (enquiry.status !== 'AWAITING_CUSTOMER_ACCEPTANCE') {
      throw new ConflictError({
        message: `This enquiry is not awaiting your approval (current status: ${enquiry.status})`,
      });
    }

    if (enquiry.final_quoted_price === null || !Number.isFinite(Number(enquiry.final_quoted_price))) {
      throw new ConflictError({ message: 'No final quote is available for this enquiry yet' });
    }

    // ── PRE-ACCEPTANCE RESERVATION RE-CHECK ────────────────────────────────
    // A vehicle and driver may now be reserved BEFORE the customer accepts, so
    // the quote they were sent described a specific truck and a specific driver.
    // Between that reservation and this tap another booking may have taken the
    // same resources, so the reservation is NOT trusted blindly.
    //
    // The rules are NOT re-implemented here: `_assertReservedResourcesStillFree`
    // delegates to the same `EnquiryAssignmentService` that validated the
    // reservation in the first place. A genuine conflict raises a ConflictError
    // with an actionable message, which releases the customer's claim by simply
    // never taking it — the enquiry stays AWAITING_CUSTOMER_ACCEPTANCE and an
    // operator reassigns on the Vehicle Hire page. Confirming with a truck that
    // is already on another job is exactly what this refuses to do.
    await this._assertReservedResourcesStillFree(enquiry);

    const finalPrice = Number(enquiry.final_quoted_price);
    const acceptedAt = new Date();

    // ── Step 4: atomically claim ─────────────────────────────────────────
    const claim = await this.prisma.enquiry.updateMany({
      where: {
        enquiry_id: enquiry.enquiry_id,
        status: 'AWAITING_CUSTOMER_ACCEPTANCE',
      },
      data: {
        status: 'CUSTOMER_ACCEPTED',
        accepted_at: acceptedAt,
        price_status: 'ACCEPTED',
      },
    });

    if (claim.count === 0) {
      throw new ConflictError({
        message: 'This quote was just updated or already responded to. Please refresh.',
      });
    }

    // ── Step 5: create the canonical Booking via the EXISTING service ────
    let booking;
    try {
      booking = await this._createBookingFromEnquiry(enquiry, finalPrice, ctx);
    } catch (err) {
      // Release the claim so the customer can retry.
      await this.prisma.enquiry.updateMany({
        where: { enquiry_id: enquiry.enquiry_id, status: 'CUSTOMER_ACCEPTED' },
        data: { status: 'AWAITING_CUSTOMER_ACCEPTANCE', accepted_at: null, price_status: 'SENT' },
      });
      logger.error(
        { err: err.message, enquiryId: enquiry.enquiry_id },
        'enquiry.accept_booking_creation_failed_claim_released'
      );
      throw err instanceof AppError
        ? err
        : new AppError({
            message: 'We could not confirm your booking. Please try again in a moment.',
            errorCode: 'BOOKING_CREATION_FAILED',
            statusCode: 500,
          });
    }

    // ── Steps 6: link + advance to CONFIRMED + audit ─────────────────────
    const updated = await this.prisma.$transaction(async (tx) => {
      assertTransition('CUSTOMER_ACCEPTED', 'CONFIRMED');

      // ── THE ATOMIC RE-CHECK (§8) ─────────────────────────────────────────
      // The read above was a fast, friendly pre-check. THIS is the one that
      // decides.
      //
      // Between the reservation and this tap another booking may have taken the
      // truck or the driver. Running the same availability rules INSIDE the
      // transaction that writes CONFIRMED means that either both hold — the
      // claim, the Booking and the assignment are committed together — or the
      // whole transaction rolls back with an operational conflict and the
      // customer is never given a confirmation that cannot be honoured.
      //
      // No vehicle or driver is ever searched for here: the ones already
      // assigned are the ones used.
      await this._assertReservedResourcesStillFree(enquiry, tx);

      const row = await tx.enquiry.update({
        where: { enquiry_id: enquiry.enquiry_id },
        data: {
          status: 'CONFIRMED',
          confirmed_at: acceptedAt,
          booking_id: booking.booking_id,
        },
      });

      // ── THE RESERVATION HAND-OFF ─────────────────────────────────────────
      // The vehicle and driver were reserved on a trip that existed BEFORE this
      // Booking did. Bind it now so the consignment has exactly ONE operational
      // trip for the rest of its life, and so the Vehicle Hire page keeps showing
      // the same truck and driver the customer accepted.
      //
      // Narrowly scoped on purpose:
      //   • only the trip whose `enquiry_id` is this enquiry;
      //   • only a NULL `booking_id` is filled, so a trip already bound to an
      //     order is never repointed;
      //   • vehicle, driver and vendor are NEVER touched — the reservation the
      //     customer agreed to is preserved exactly as offered;
      //   • no hire money is created. Agreeing what the vendor is owed stays an
      //     explicit operator action in the Vehicle Hire workflow.
      await tx.trip.updateMany({
        where: { enquiry_id: enquiry.enquiry_id, booking_id: null },
        data: {
          booking_id: booking.booking_id,
          // Resources are committed for this consignment from here on.
          status: 'ASSIGNED',
          updated_at: acceptedAt,
        },
      });

      await this.events.addEvent(
        {
          enquiryId: enquiry.enquiry_id,
          eventType: 'CUSTOMER_ACCEPTED',
          actorType: 'CUSTOMER',
          actorId: enquiry.customer_id,
          actorName: enquiry.customer_name,
          message: `You accepted the final quote of ₹${Math.round(finalPrice).toLocaleString('en-IN')}`,
          metadata: { final_quoted_price: finalPrice },
        },
        tx
      );

      await this.events.addEvent(
        {
          enquiryId: enquiry.enquiry_id,
          eventType: 'BOOKING_CREATED',
          actorType: 'SYSTEM',
          message: `Booking ${booking.booking_number} created`,
          metadata: { booking_id: booking.booking_id, booking_number: booking.booking_number },
        },
        tx
      );

      await this.events.addEvent(
        {
          enquiryId: enquiry.enquiry_id,
          eventType: 'STATUS_CHANGED',
          actorType: 'SYSTEM',
          message: 'Trip confirmed',
          metadata: { from: 'CUSTOMER_ACCEPTED', to: 'CONFIRMED' },
        },
        tx
      );

      return row;
    });

    // ── Step 7: ensure exactly one idempotent ledger entry for the confirmed booking ──
    await this._ensureBookingLedger(booking, finalPrice);

    // ── Step 8: notify + emit ────────────────────────────────────────────
    this.realtime.emitEnquiryToAdmins(enquiry.enquiry_id, 'customer:accepted');
    await this._broadcastAfterChange(enquiry.enquiry_id, 'booking:confirmed');

    if (enquiry.assigned_driver_id) {
      this.realtime.emitToDriver(enquiry.assigned_driver_id, 'booking:confirmed', {
        enquiry_id: enquiry.enquiry_id,
        enquiry_number: enquiry.enquiry_number,
        pickup_location: enquiry.pickup_location,
        drop_location: enquiry.drop_location,
        pickup_date: enquiry.pickup_date,
        pickup_time: enquiry.pickup_time,
        // PRIVACY: no customer mobile, no final price.
      });
    }
    if (enquiry.assigned_partner_id) {
      this.realtime.emitToPartner(enquiry.assigned_partner_id, 'booking:confirmed', {
        enquiry_id: enquiry.enquiry_id,
        enquiry_number: enquiry.enquiry_number,
        booking_number: booking.booking_number,
      });
    }

    logger.info(
      { enquiryId: enquiry.enquiry_id, bookingId: booking.booking_id, finalPrice },
      'enquiry.accepted'
    );

    return { enquiry: updated, booking };
  }

  /**
   * RE-CHECK A PRE-ACCEPTANCE RESERVATION AT THE MOMENT THE CUSTOMER ACCEPTS.
   *
   * A vehicle and driver can now be reserved BEFORE the customer decides, so
   * this is the point where "reserved" has to become "still true". The rules are
   * NOT restated: this delegates to `EnquiryAssignmentService`, the same module
   * that validated the reservation, so there is exactly one conflict algorithm.
   *
   * NO RESERVATION → NO-OP. An enquiry that never had a vehicle assigned simply
   * accepts, which is what every pre-existing enquiry does.
   *
   * A CONFLICT RAISES, and it raises BEFORE the claim is taken. That ordering is
   * the whole point: the enquiry therefore stays AWAITING_CUSTOMER_ACCEPTANCE,
   * no Booking is created, and nothing has to be undone. The message names the
   * resource so an operator knows exactly what to reassign.
   *
   * @param {object} enquiry
   * @param {object} [tx] — when supplied, the check runs INSIDE the caller's
   *   transaction, so a conflict rolls the acceptance back rather than being
   *   discovered after the fact.
   */
  async _assertReservedResourcesStillFree(enquiry, tx = null) {
    const vehicleId = enquiry.assigned_vehicle_id ?? null;
    const driverId = enquiry.assigned_driver_id ?? null;
    if (!vehicleId && !driverId) return true;

    // Find the trip for this enquiry/booking to exclude from conflict checks.
    const client = tx || this.prisma;
    const existingTrip = await client.trip.findFirst({
      where: {
        OR: [
          { enquiry_id: enquiry.enquiry_id },
          ...(enquiry.booking_id ? [{ booking_id: enquiry.booking_id }] : []),
        ],
      },
      select: { trip_id: true },
    });

    try {
      await this.enquiryAssignment.validateAssignment(
        {
          enquiry,
          vehicleId,
          driverId,
          partnerId: null,
          ownerId: enquiry.assigned_owner_id ?? null,
          // The consignment's own reservation is not a conflict with itself; this
          // is a re-check, not a replacement.
          isReassignment: true,
          excludeTripId: existingTrip?.trip_id ?? null,
        },
        tx,
      );
      return true;
    } catch (err) {
      // Only a genuine resource conflict becomes an operational conflict. A
      // missing master record is handled the same way, because confirming with a
      // vehicle or driver that no longer exists is the same failure the customer
      // would experience — being told to wait.
      throw new ConflictError({
        message:
          err?.message ||
          'The vehicle or driver held for this quote is no longer available. Our team is reassigning it now.',
        errorCode: 'RESERVATION_CONFLICT',
      });
    }
  }

  /**
   * RELEASE A PRE-ACCEPTANCE RESERVATION.
   *
   * When a customer rejects the quote, or the enquiry is cancelled or expires,
   * the truck and driver that were being held for it must become free again. A
   * reservation that outlives its quote would silently keep a vehicle off the
   * road for a consignment that is never happening.
   *
   * WHAT IT DOES
   *   • Clears vehicle / driver / vendor on the reservation trip and on the
   *     enquiry mirror, and records a `vehicle_assignment_changed` entry on the
   *     trip timeline so the release is auditable rather than a silent undo.
   *   • Never creates, edits or cancels hire money. Releasing a reservation is
   *     not a financial event.
   *   • Never touches a consignment that has already been accepted — an
   *     accepted order's resources are the operator's to keep.
   *
   * FAIL-SAFE
   *   A missing reservation, a missing trip or a partially-built row all resolve
   *   to "nothing was held", which is the truth. It never throws and never
   *   blocks the reject or cancel that triggered it.
   *
   * @param {number} enquiryId
   * @param {string} reason
   * @returns {Promise<{released:boolean, vehicle_id?:number, driver_id?:number}>}
   */
  async _releaseReservation(enquiryId, reason) {
    let trip = null;
    try {
      trip = await this.tripAssignment.findTrip({ enquiryId });
    } catch (err) {
      logger.warn({ err: err.message, enquiryId }, 'enquiry.reservation_release_lookup_failed');
    }
    if (!trip) return { released: false };

    // An accepted order keeps its resources. Only an un-accepted reservation is
    // released, so this can never un-assign a confirmed consignment.
    const tripIsLive = trip.status !== 'CANCELLED' && trip.status !== 'COMPLETED';
    if (!tripIsLive) return { released: false };

    const vehicleId = trip.vehicle_id ?? null;
    const driverId = trip.driver_id ?? null;
    if (!vehicleId && !driverId) return { released: false };

    await this.prisma.$transaction(async (tx) => {
      await tx.trip.update({
        where: { trip_id: trip.trip_id },
        data: {
          vehicle_id: null,
          driver_id: null,
          transport_owner_id: null,
          updated_at: new Date(),
        },
      });

      await tx.enquiry.updateMany({
        where: { enquiry_id: enquiryId },
        data: {
          assigned_vehicle_id: null,
          assigned_vehicle_number: null,
          assigned_vehicle_type: null,
          assigned_driver_id: null,
          assigned_driver_name: null,
          assigned_owner_id: null,
          vehicle_assigned_at: null,
          driver_assigned_at: null,
        },
      });

      await new TripTimelineRepository({ prisma: tx }).create(
        {
          trip_id: trip.trip_id,
          event_type: 'vehicle_assignment_released',
          description: `Reservation released — ${reason}`,
          reference_type: 'vehicle_assignment',
          metadata: {
            released_vehicle_id: vehicleId,
            released_driver_id: driverId,
            reason,
          },
          created_by: null,
        },
        tx,
      );
    });

    // The vehicle/driver MASTERS are freed through the EXISTING availability
    // service, so `is_available` and `status` can never drift apart. That module
    // re-checks for other active trips, so a truck still on a live job stays
    // busy — releasing one consignment never frees a vehicle that is needed.
    try {
      await new ResourceAvailabilityService({ prisma: this.prisma }).releaseResourcesIfNoActiveTrip(
        driverId,
        vehicleId,
        trip.trip_id,
      );
    } catch (err) {
      logger.warn({ err: err.message, enquiryId }, 'enquiry.reservation_release_master_failed');
    }

    return { released: true, vehicle_id: vehicleId, driver_id: driverId };
  }

  /**
   * ADMIN-ACTED CONFIRMATION (Phase B).
   *
   * The client document §2 is explicit:
   *   "If the customer confirms on the call, select Confirm Order right there
   *    on the quotation screen."
   *
   * So an authenticated operator may record a confirmation the customer gave
   * verbally. This is the SAME conversion as customerAccept() — same atomic
   * claim, same single Booking, same unique booking_id, same claim-release on
   * failure — because both delegate to one shared core below. It is NOT a
   * second order-creation mechanism.
   *
   * WHY THE CUSTOMER TOKEN IS NOT REQUIRED HERE
   *   customerAccept() demands proof that the caller OWNS the enquiry, because
   *   any anonymous visitor must not be able to accept somebody else's quote.
   *   That guard is untouched. This path is reachable only through an endpoint
   *   already behind `protect` + `adminOnly`, and the acting admin identity is
   *   recorded in the audit trail — which is the correct authority for
   *   "the customer told us on the phone".
   *
   * @param {number} enquiryId
   * @param {{adminId?:number, adminName?:string}} admin
   * @returns {Promise<{enquiry:object, booking:object|null, alreadyAccepted:boolean}>}
   */
  async adminConfirmOrder(enquiryId, admin = {}) {
    const enquiry = await this.loadForAdmin(enquiryId);
    return this._convertEnquiryToOrder(enquiry, {
      actorType: 'ADMIN',
      actorId: admin.adminId ?? null,
      actorName: admin.adminName || 'Bihar Transport Admin',
      eventType: 'QUOTATION_CONFIRMED',
      message: `Order confirmed by ${admin.adminName || 'admin'} on the customer's confirmation`,
    });
  }

  /**
   * THE ONE ORDER-CONVERSION CORE.
   *
   * Shared by customerAccept() (the customer taps Accept) and
   * adminConfirmOrder() (the operator records a confirmation taken on the
   * call). There is deliberately no second implementation of this logic.
   *
   * @private
   */
  async _convertEnquiryToOrder(enquiry, { actorType, actorId, actorName, eventType, message } = {}) {
    if (enquiry.status === 'CUSTOMER_ACCEPTED' || enquiry.status === 'CONFIRMED') {
      // Idempotent: a repeated confirmation returns the same outcome, never a
      // 2nd booking.
      const booking = enquiry.booking_id
        ? await this.prisma.booking.findUnique({
            where: { booking_id: enquiry.booking_id },
            select: {
              booking_id: true,
              booking_number: true,
              reference_code: true,
              status: true,
            },
          })
        : null;
      await this._ensureBookingLedger(booking, enquiry.final_quoted_price);
      return { enquiry, booking, alreadyAccepted: true };
    }

    if (enquiry.status !== 'AWAITING_CUSTOMER_ACCEPTANCE') {
      throw new ConflictError({
        message: `This enquiry is not awaiting your approval (current status: ${enquiry.status})`,
      });
    }

    if (enquiry.final_quoted_price === null || !Number.isFinite(Number(enquiry.final_quoted_price))) {
      throw new ConflictError({ message: 'No final quote is available for this enquiry yet' });
    }

    const finalPrice = Number(enquiry.final_quoted_price);
    const acceptedAt = new Date();

    // ── Atomically claim ───────────────────────────────────────────────────
    const claim = await this.prisma.enquiry.updateMany({
      where: { enquiry_id: enquiry.enquiry_id, status: 'AWAITING_CUSTOMER_ACCEPTANCE' },
      data: { status: 'CUSTOMER_ACCEPTED', accepted_at: acceptedAt, price_status: 'ACCEPTED' },
    });

    if (claim.count === 0) {
      throw new ConflictError({
        message: 'This quote was just updated or already responded to. Please refresh.',
      });
    }

    // ── Create the canonical Booking via the EXISTING service ──────────────
    let booking;
    try {
      booking = await this._createBookingFromEnquiry(enquiry, finalPrice, {});
    } catch (err) {
      // Release the claim so the confirmation can be retried.
      await this.prisma.enquiry.updateMany({
        where: { enquiry_id: enquiry.enquiry_id, status: 'CUSTOMER_ACCEPTED' },
        data: { status: 'AWAITING_CUSTOMER_ACCEPTANCE', accepted_at: null, price_status: 'SENT' },
      });
      logger.error(
        { err: err.message, enquiryId: enquiry.enquiry_id },
        'enquiry.accept_booking_creation_failed_claim_released'
      );
      throw err instanceof AppError
        ? err
        : new AppError({
            message: 'We could not confirm your booking. Please try again in a moment.',
            errorCode: 'BOOKING_CREATION_FAILED',
            statusCode: 500,
          });
    }

    // ── Link + advance to CONFIRMED + audit ────────────────────────────────
    const updated = await this.prisma.$transaction(async (tx) => {
      assertTransition('CUSTOMER_ACCEPTED', 'CONFIRMED');

      const row = await tx.enquiry.update({
        where: { enquiry_id: enquiry.enquiry_id },
        data: { status: 'CONFIRMED', confirmed_at: acceptedAt, booking_id: booking.booking_id },
      });

      // ── THE RESERVATION HAND-OFF ─────────────────────────────────────────
      // The vehicle and driver were reserved on a trip that existed BEFORE this
      // Booking did. Bind it now so the consignment has exactly ONE operational
      // trip for the rest of its life, and so the Vehicle Hire page keeps showing
      // the same truck and driver the customer accepted.
      //
      // Narrowly scoped on purpose:
      //   • only the trip whose `enquiry_id` is this enquiry;
      //   • only a NULL `booking_id` is filled, so a trip already bound to an
      //     order is never repointed;
      //   • vehicle, driver and vendor are NEVER touched — the reservation the
      //     customer agreed to is preserved exactly as offered;
      //   • no hire money is created. Agreeing what the vendor is owed stays an
      //     explicit operator action in the Vehicle Hire workflow.
      await tx.trip.updateMany({
        where: { enquiry_id: enquiry.enquiry_id, booking_id: null },
        data: {
          booking_id: booking.booking_id,
          // Resources are committed for this consignment from here on.
          status: 'ASSIGNED',
          updated_at: acceptedAt,
        },
      });

      await this.events.addEvent(
        {
          enquiryId: enquiry.enquiry_id,
          eventType: eventType || 'CUSTOMER_ACCEPTED',
          actorType: actorType || 'CUSTOMER',
          actorId: actorId ?? null,
          actorName: actorName || enquiry.customer_name,
          message:
            message ||
            `You accepted the final quote of ₹${Math.round(finalPrice).toLocaleString('en-IN')}`,
          metadata: { final_quoted_price: finalPrice },
        },
        tx
      );

      await this.events.addEvent(
        {
          enquiryId: enquiry.enquiry_id,
          eventType: 'BOOKING_CREATED',
          actorType: 'SYSTEM',
          message: `Booking ${booking.booking_number} created`,
          metadata: { booking_id: booking.booking_id, booking_number: booking.booking_number },
        },
        tx
      );

      await this.events.addEvent(
        {
          enquiryId: enquiry.enquiry_id,
          eventType: 'STATUS_CHANGED',
          actorType: 'SYSTEM',
          message: 'Trip confirmed',
          metadata: { from: 'CUSTOMER_ACCEPTED', to: 'CONFIRMED' },
        },
        tx
      );

      return row;
    });

    this.realtime.emitEnquiryToAdmins(enquiry.enquiry_id, 'customer:accepted');
    await this._broadcastAfterChange(enquiry.enquiry_id, 'booking:confirmed');

    if (enquiry.assigned_driver_id) {
      this.realtime.emitToDriver(enquiry.assigned_driver_id, 'booking:confirmed', {
        enquiry_id: enquiry.enquiry_id,
        enquiry_number: enquiry.enquiry_number,
        pickup_location: enquiry.pickup_location,
        drop_location: enquiry.drop_location,
        pickup_date: enquiry.pickup_date,
        pickup_time: enquiry.pickup_time,
        // PRIVACY: no customer mobile, no final price.
      });
    }
    if (enquiry.assigned_partner_id) {
      this.realtime.emitToPartner(enquiry.assigned_partner_id, 'booking:confirmed', {
        enquiry_id: enquiry.enquiry_id,
        enquiry_number: enquiry.enquiry_number,
        booking_number: booking.booking_number,
      });
    }

    logger.info(
      { enquiryId: enquiry.enquiry_id, bookingId: booking.booking_id, finalPrice, actorType },
      'enquiry.accepted'
    );

    // The confirmation is committed. ONE idempotent receivable memo is written
    // for the booking, keyed by the unified reference code / booking id, so the
    // customer-accept and operator-confirm channels never diverge.
    await this._ensureBookingLedger(booking, finalPrice);

    return { enquiry: updated, booking, alreadyAccepted: false };
  }

  /**
   * Create the operational Booking for an accepted enquiry.
   *
   * @param {object} enquiry
   * @param {number} finalPrice
   * @param {object} [ctx]
   * @param {object} [options]
   * @param {object|null} [options.tx] - Optional Prisma transaction client. When
   *   supplied, the booking is written inside the caller's transaction (the
   *   admin "Save Rate & Create Booking" path needs quotation + booking + trip
   *   to commit together).
   * @param {'CUSTOMER'|'ADMIN'} [options.confirmationSource]
   * @param {string} [options.invoicePolicy]
   * @private
   */
  async _createBookingFromEnquiry(enquiry, finalPrice, ctx = {}, options = {}) {
    const client = options.tx || this.prisma;
    // Booking.user_id is NOT NULL, so an accepted enquiry always needs a User.
    // A guest who accepts is linked to (or gets) a real account — the same
    // guest-account pattern the existing /api/booking endpoint already uses.
    const user = await this._resolveOrCreateUserForEnquiry(enquiry, ctx, options.tx);

    const created = await this.bookingService.createBooking(
      {
        user_id: user.user_id,
        // SINGLE-ID: the booking adopts this enquiry's exact reference_code
        // and links back via enquiry_id — confirmation never mints a new ID.
        reference_code: enquiry.reference_code || enquiry.enquiry_number,
        enquiry_id: enquiry.enquiry_id,
        client_id: enquiry.client_id || null,
        driver_id: enquiry.assigned_driver_id || null,
        vehicle_id: enquiry.assigned_vehicle_id || null,
        partner_id: enquiry.assigned_partner_id || null,
        vehicle_owner_id: enquiry.assigned_owner_id || null,

        pickup_location: enquiry.pickup_location,
        pickup_address: enquiry.pickup_address || null,
        pickup_city: enquiry.pickup_location,
        pickup_state: 'Bihar',
        // NOTE: Booking.pickup_date is a String ("YYYY-MM-DD") in the existing
        // schema, while Enquiry.pickup_date is a proper DateTime. Convert here
        // rather than changing the Booking schema, which many other booking
        // paths depend on.
        pickup_date: formatISODate(enquiry.pickup_date),
        pickup_time: enquiry.pickup_time,
        drop_location: enquiry.drop_location,
        drop_address: enquiry.drop_address || null,
        drop_city: enquiry.drop_location,
        drop_state: 'Bihar',

        // Enquiry.material is nullable (the customer may not have known it at
        // intake). Booking.goods_description is NOT NULL and is a field the
        // whole operational pipeline already treats as a plain string, so an
        // unanswered load becomes "" here — an empty operational note, not a
        // fabricated one.
        goods_description: enquiry.material || '',
        goods_type: enquiry.goods_category || null,
        goods_weight_kg: null, // unit-aware weight stays on the enquiry
        number_of_items: enquiry.quantity !== null ? Math.round(enquiry.quantity) : 1,
        quantity_unit: enquiry.quantity_unit || null,
        weight_unit: enquiry.weight_unit || null,
        fragile: enquiry.fragile,
        special_instructions: enquiry.special_instructions || null,

        vehicle_type_required: enquiry.assigned_vehicle_type || enquiry.requested_vehicle_name,
        estimated_distance_km: enquiry.distance_km,
        estimated_price: enquiry.estimated_price_min,
        final_price: finalPrice,

        status: 'confirmed',
        quote_status: 'ACCEPTED',
        confirmation_source: options.confirmationSource || 'CUSTOMER',
        quote_remarks: enquiry.quote_remarks || null,
        quote_sent_at: enquiry.quoted_at || null,
        quote_accepted_at: new Date(),

        driver_name_snapshot: enquiry.assigned_driver_name || null,
        truck_number_snapshot: enquiry.assigned_vehicle_number || null,
        mobile_snapshot: enquiry.customer_mobile,

        ...(options.invoicePolicy ? { invoicePolicy: options.invoicePolicy } : {}),
      },
      { tx: options.tx || null }
    );

    // Bind the enquiry to the customer account now that one exists.
    if (!enquiry.customer_id) {
      await client.enquiry.update({
        where: { enquiry_id: enquiry.enquiry_id },
        data: { customer_id: user.user_id },
      });
    }

    // BookingService.createBooking returns only the id/number it just wrote.
    // Echo back the state we persisted so the accept response is complete
    // (the confirmation page renders booking.status) rather than undefined.
    return {
      ...created,
      status: 'confirmed',
      quote_status: 'ACCEPTED',
    };
  }

  /**
   * Create the accepted Booking for an enquiry from OUTSIDE this service
   * (the admin direct-booking conversion in QuotationService), optionally
   * inside the caller's transaction.
   *
   * This is a thin, explicit façade over `_createBookingFromEnquiry`; it does
   * NOT duplicate any booking logic.
   *
   * @param {object} enquiry
   * @param {number} finalPrice
   * @param {{tx?:object, admin?:object, confirmationSource?:string, invoicePolicy?:string}} [options]
   * @returns {Promise<object>}
   */
  async createAcceptedBookingForEnquiry(enquiry, finalPrice, options = {}) {
    return this._createBookingFromEnquiry(
      enquiry,
      finalPrice,
      { user: null },
      {
        tx: options.tx || null,
        confirmationSource: options.confirmationSource || 'ADMIN',
        invoicePolicy: options.invoicePolicy || 'DEFER',
      }
    );
  }

  /**
   * Find or create the User that owns an enquiry.
   * @private
   */
  async _resolveOrCreateUserForEnquiry(enquiry, ctx = {}, tx = null) {
    const client = tx || this.prisma;
    if (enquiry.customer_id) {
      const user = await client.user.findUnique({
        where: { user_id: enquiry.customer_id },
        select: { user_id: true },
      });
      if (user) return user;
    }

    // Prefer the authenticated user when they are accepting their own enquiry.
    if (ctx.user && ctx.user.user_id && !ADMIN_ROLES.includes(ctx.user.role)) {
      const user = await client.user.findUnique({
        where: { user_id: ctx.user.user_id },
        select: { user_id: true },
      });
      if (user) return user;
    }

    const mobile = normalizeMobile(enquiry.customer_mobile);
    if (!mobile) {
      throw new ValidationError({
        message: 'This enquiry has no verified mobile number; please contact customer care',
      });
    }

    const existing = await client.user.findUnique({
      where: { phone: mobile },
      select: { user_id: true },
    });
    if (existing) return existing;

    // Guest account: random, hashed, never disclosed. The customer continues to
    // reach their account via OTP on the mobile number they supplied.
    const passwordHash = await bcrypt.hash(
      `bt_guest_${mobile}_${Date.now()}_${Math.random().toString(36).slice(2)}`,
      10
    );

    const nameParts = String(enquiry.customer_name || 'Guest Customer').trim().split(/\s+/);
    const firstName = nameParts[0] || 'Guest';
    const lastName = nameParts.slice(1).join(' ') || 'Customer';

    const created = await client.user.create({
      data: {
        first_name: firstName,
        last_name: lastName,
        email: enquiry.customer_email || `guest_${mobile}@btb.local`,
        phone: mobile,
        password_hash: passwordHash,
        role: 'customer',
        is_active: true,
      },
      select: { user_id: true },
    });

    return created;
  }

  /**
   * Customer declines the final quote.
   * @param {number} enquiryId
   * @param {{user?:object, enquiryToken?:string}} ctx
   * @param {{reason?:string}} [payload]
   */
  async customerReject(enquiryId, ctx, payload = {}) {
    const enquiry = await this.loadForCustomer(enquiryId);
    this.assertCustomerAccess(enquiry, ctx);

    if (enquiry.status === 'CUSTOMER_REJECTED') {
      return { enquiry, alreadyRejected: true };
    }
    if (enquiry.status !== 'AWAITING_CUSTOMER_ACCEPTANCE') {
      throw new ConflictError({
        message: `There is no pending quote to decline (current status: ${enquiry.status})`,
      });
    }

    const now = new Date();
    const reason = clean(payload.reason, 500);

    const updated = await this.prisma.$transaction(async (tx) => {
      assertTransition(enquiry.status, 'CUSTOMER_REJECTED');

      const row = await tx.enquiry.update({
        where: { enquiry_id: enquiry.enquiry_id },
        data: {
          status: 'CUSTOMER_REJECTED',
          price_status: 'REJECTED',
          rejected_at: now,
        },
      });

      await this.events.addEvent(
        {
          enquiryId: enquiry.enquiry_id,
          eventType: 'CUSTOMER_REJECTED',
          actorType: 'CUSTOMER',
          actorId: enquiry.customer_id,
          actorName: enquiry.customer_name,
          message: reason
            ? `Quote declined — ${reason}`
            : 'Quote declined',
          metadata: reason ? { reason } : null,
        },
        tx
      );

      await this.events.addEvent(
        {
          enquiryId: enquiry.enquiry_id,
          eventType: 'STATUS_CHANGED',
          actorType: 'CUSTOMER',
          message: 'Request closed by customer',
          metadata: { from: enquiry.status, to: 'CUSTOMER_REJECTED' },
        },
        tx
      );

      return row;
    });

    // ── RELEASE THE RESERVATION ───────────────────────────────────────────
    // The customer declined the quote, so the truck and driver being held for it
    // must go back on the road. Without this a rejected consignment would keep
    // a vehicle reserved for something that is never happening.
    //
    // Deliberately AFTER the rejection has been committed and never allowed to
    // fail the rejection: a customer's decision to decline is recorded even if
    // freeing the vehicle hits a problem, which is logged rather than swallowed.
    const release = await this._releaseReservation(enquiry.enquiry_id, 'Customer rejected the quote');
    if (release.released) {
      await this.events.addEvent({
        enquiryId: enquiry.enquiry_id,
        eventType: 'ASSIGNMENT_RELEASED',
        actorType: 'SYSTEM',
        message: 'Reserved vehicle and driver released back to the fleet',
        metadata: { vehicle_id: release.vehicle_id, driver_id: release.driver_id },
      });
    }

    this.realtime.emitEnquiryToAdmins(enquiry.enquiry_id, 'customer:rejected');
    await this._broadcastAfterChange(enquiry.enquiry_id, 'customer:rejected');

    return { enquiry: updated, released: release.released };
  }

  /**
   * Customer cancels the enquiry.
   *
   * Self-service is only allowed BEFORE the trip is confirmed. Once a vehicle
   * and driver are committed, the customer must call customer care — that keeps
   * the "who owns this relationship" rule unambiguous.
   *
   * @param {number} enquiryId
   * @param {{user?:object, enquiryToken?:string}} ctx
   * @param {{reason?:string}} [payload]
   */
  async customerCancel(enquiryId, ctx, payload = {}) {
    const enquiry = await this.loadForCustomer(enquiryId);
    this.assertCustomerAccess(enquiry, ctx);

    if (enquiry.status === 'CANCELLED') {
      return { enquiry, alreadyCancelled: true };
    }

    if (!canCancel(enquiry.status, 'CUSTOMER')) {
      throw new ConflictError({
        message:
          'This trip is already confirmed. Please contact Bihar Transport customer care to make changes.',
      });
    }

    const reason = clean(payload.reason, 500) || 'Cancelled by customer';

    const updated = await this.prisma.$transaction(async (tx) => {
      const row = await tx.enquiry.update({
        where: { enquiry_id: enquiry.enquiry_id },
        data: {
          status: 'CANCELLED',
          price_status: 'CANCELLED',
          cancelled_at: new Date(),
          cancellation_reason: reason,
        },
      });

      await this.events.addEvent(
        {
          enquiryId: enquiry.enquiry_id,
          eventType: 'CUSTOMER_CANCELLED',
          actorType: 'CUSTOMER',
          actorId: enquiry.customer_id,
          actorName: enquiry.customer_name,
          message: 'Request cancelled by customer',
          metadata: { reason },
        },
        tx
      );

      return row;
    });

    // The cancellation is committed, so any vehicle and driver held for this
    // enquiry must go back on the road — same rule as a rejection, because the
    // operational consequence is identical.
    await this._releaseReservation(enquiry.enquiry_id, reason);

    this.realtime.emitEnquiryToAdmins(enquiry.enquiry_id, 'booking:cancelled');
    await this._broadcastAfterChange(enquiry.enquiry_id, 'booking:cancelled');

    return { enquiry: updated };
  }

  // =========================================================================
  // ADMIN — REASSIGN / CANCEL
  // =========================================================================

  /**
   * Move an enquiry into a review state without assigning anything.
   *
   * This exists so "Start reviewing" is a real, audited action rather than a
   * cosmetic admin button. Only the two pre-assignment review markers are
   * reachable from here — every other status must go through assign / quote /
   * send-quote so the lifecycle cannot be short-circuited.
   *
   * @param {number} enquiryId
   * @param {'ADMIN_REVIEW'|'ASSIGNMENT_PENDING'} status
   * @param {{adminId:number, adminName:string}} admin
   * @param {{note?:string}} [payload]
   * @returns {Promise<object>}
   */
  async adminSetReviewStatus(enquiryId, status, admin, payload = {}) {
    const REACHABLE = ['ADMIN_REVIEW', 'ASSIGNMENT_PENDING'];
    if (!REACHABLE.includes(status)) {
      throw new ValidationError({
        message: `Status cannot be set directly to ${status}. Use the assign, quote or send-quote actions.`,
      });
    }

    const enquiry = await this.loadForAdmin(enquiryId);
    if (isTerminal(enquiry.status)) {
      throw new ConflictError({
        message: `Cannot change a ${enquiry.status.toLowerCase()} enquiry`,
      });
    }

    if (enquiry.status === status) {
      // Idempotent — clicking "Start reviewing" twice is not an error.
      return enquiry;
    }

    // "Start reviewing" must remain available once resources are assigned,
    // even though the row has already advanced past ADMIN_REVIEW. Allow a
    // single backward step (which the state machine allows) but never further.
    const isBackwardReview = status === 'ADMIN_REVIEW' && canTransition(enquiry.status, 'ADMIN_REVIEW');

    if (!canTransition(enquiry.status, status) && !isBackwardReview) {
      throw new ConflictError({
        message: `Cannot move this enquiry from ${enquiry.status} to ${status}`,
      });
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      assertTransition(enquiry.status, status);

      const row = await tx.enquiry.update({
        where: { enquiry_id: enquiry.enquiry_id },
        data: { status },
      });

      await this.events.addEvent(
        {
          enquiryId: enquiry.enquiry_id,
          eventType: 'STATUS_CHANGED',
          actorType: 'ADMIN',
          actorId: admin.adminId,
          actorName: admin.adminName,
          message: status === 'ADMIN_REVIEW' ? 'Transport team reviewing your request' : 'Preparing vehicle assignment',
          metadata: { from: enquiry.status, to: status },
        },
        tx
      );

      if (payload.note) {
        await this.events.addEvent(
          {
            enquiryId: enquiry.enquiry_id,
            eventType: 'NOTE_ADDED',
            actorType: 'ADMIN',
            actorId: admin.adminId,
            actorName: admin.adminName,
            message: String(payload.note).slice(0, 500),
            customerVisible: false,
          },
          tx
        );
      }

      return row;
    });

    await this._broadcastAfterChange(enquiry.enquiry_id, 'enquiry:updated');

    return updated;
  }

  /**
   * Reassign resources on a live enquiry.
   *
   * The same validation as assignAssignment runs, with `isReassignment: true`
   * so an operator can deliberately break a driver/vehicle pairing. Every
   * change is written to the audit log as REASSIGNED — a resource is never
   * silently removed.
   *
   * @param {number} enquiryId
   * @param {Object} input
   * @param {{adminId:number, adminName:string}} admin
   */
  async adminReassign(enquiryId, input, admin) {
    return this.adminAssign(enquiryId, input, admin, { isReassignment: true });
  }

  /**
   * Admin cancels an enquiry, including a confirmed trip.
   * @param {number} enquiryId
   * @param {{adminId:number, adminName:string}} admin
   * @param {{reason?:string}} [payload]
   */
  async adminCancel(enquiryId, admin, payload = {}) {
    const enquiry = await this.loadForAdmin(enquiryId);

    if (enquiry.status === 'CANCELLED') {
      return { enquiry, alreadyCancelled: true };
    }

    const reason = clean(payload.reason, 500) || 'Cancelled by Bihar Transport';

    const updated = await this.prisma.$transaction(async (tx) => {
      const row = await tx.enquiry.update({
        where: { enquiry_id: enquiry.enquiry_id },
        data: {
          status: 'CANCELLED',
          price_status: 'CANCELLED',
          cancelled_at: new Date(),
          cancellation_reason: reason,
        },
      });

      await this.events.addEvent(
        {
          enquiryId: enquiry.enquiry_id,
          eventType: 'STATUS_CHANGED',
          actorType: 'ADMIN',
          actorId: admin.adminId,
          actorName: admin.adminName,
          message: `Enquiry cancelled by Bihar Transport — ${reason}`,
          metadata: { from: enquiry.status, to: 'CANCELLED', reason },
        },
        tx
      );

      return row;
    });

    // An admin cancelling an enquiry releases any vehicle/driver being held for
    // it, for the same reason a customer rejection does: the consignment is not
    // happening, so nothing should stay reserved for it.
    await this._releaseReservation(enquiry.enquiry_id, reason);

    this.realtime.emitEnquiryToAdmins(enquiry.enquiry_id, 'booking:cancelled');
    await this._broadcastAfterChange(enquiry.enquiry_id, 'booking:cancelled');

    return { enquiry: updated };
  }

  // =========================================================================
  // DRIVER — REQUEST ONLY, NEVER ACT
  // =========================================================================

  /**
   * Driver asks to be replaced on an enquiry.
   *
   * THE WHOLE POINT: a driver can never cancel or silently unassign themselves
   * from a customer booking. They raise a request, an admin decides. This
   * method only ever writes an EnquiryEvent — it never touches status,
   * assignment or price.
   *
   * @param {number} enquiryId
   * @param {{driverId:number, driverName:string}} driver
   * @param {{reason:string, category?:string}} payload
   */
  async driverRequestReassignment(enquiryId, driver, payload) {
    const enquiry = await this.prisma.enquiry.findUnique({
      where: { enquiry_id: Number(enquiryId) },
      select: {
        enquiry_id: true,
        enquiry_number: true,
        assigned_driver_id: true,
        status: true,
      },
    });
    if (!enquiry) throw new NotFoundError({ message: 'Enquiry not found' });

    if (enquiry.assigned_driver_id !== driver.driverId) {
      throw new ForbiddenError({
        message: 'This enquiry is not assigned to you',
      });
    }
    if (isTerminal(enquiry.status)) {
      throw new ConflictError({
        message: `This enquiry is ${enquiry.status.toLowerCase()} and can no longer be changed`,
      });
    }

    const reason = clean(payload.reason, 500);
    if (!reason) {
      throw new ValidationError({ message: 'Please provide a reason for the reassignment request' });
    }
    const category = clean(payload.category, 60) || 'GENERAL';

    const event = await this.events.addEvent({
      enquiryId: enquiry.enquiry_id,
      eventType: 'DRIVER_REASSIGNMENT_REQUESTED',
      actorType: 'DRIVER',
      actorId: driver.driverId,
      actorName: driver.driverName,
      // Internal + admin-facing. The customer is NOT told a driver asked to be
      // swapped; customer care handles that conversation.
      customerVisible: false,
      message: `Reassignment requested by ${driver.driverName} (${category}) — ${reason}`,
      metadata: { reason, category },
    });

    // Admin acts on it; the driver gets no status change.
    this.realtime.emitEnquiryToAdmins(enquiry.enquiry_id, 'driver:reassignment_requested');

    return { enquiry, event };
  }

  /**
   * Driver reports an issue with an assigned enquiry.
   * @param {number} enquiryId
   * @param {{driverId:number, driverName:string}} driver
   * @param {{description:string, category?:string, severity?:string}} payload
   */
  async driverReportIssue(enquiryId, driver, payload) {
    const enquiry = await this.prisma.enquiry.findUnique({
      where: { enquiry_id: Number(enquiryId) },
      select: { enquiry_id: true, enquiry_number: true, assigned_driver_id: true, status: true },
    });
    if (!enquiry) throw new NotFoundError({ message: 'Enquiry not found' });

    if (enquiry.assigned_driver_id !== driver.driverId) {
      throw new ForbiddenError({ message: 'This enquiry is not assigned to you' });
    }

    const description = clean(payload.description, 1000);
    if (!description) {
      throw new ValidationError({ message: 'Please describe the issue' });
    }
    const category = clean(payload.category, 60) || 'GENERAL';
    const severity = clean(payload.severity, 20) || 'NORMAL';

    const event = await this.events.addEvent({
      enquiryId: enquiry.enquiry_id,
      eventType: 'DRIVER_ISSUE_REPORTED',
      actorType: 'DRIVER',
      actorId: driver.driverId,
      actorName: driver.driverName,
      customerVisible: false,
      message: `Issue reported by ${driver.driverName} (${category}/${severity}) — ${description}`,
      metadata: { description, category, severity },
    });

    this.realtime.emitEnquiryToAdmins(enquiry.enquiry_id, 'driver:issue_reported');

    return { enquiry, event };
  }

  // =========================================================================
  // LISTS
  // =========================================================================

  /**
   * Admin enquiry list with search, filters and pagination.
   *
   * @param {Object} query
   * @returns {Promise<{rows:object[], total:number, page:number, pageSize:number}>}
   */
  async listForAdmin(query = {}) {
    const q = query && typeof query === 'object' && !Array.isArray(query) ? query : {};

    // Strict positive-integer parsing for pagination. Only plain decimal
    // integer strings (or integer numbers) are accepted; booleans, arrays,
    // floats and scientific notation fall back to safe defaults. Values are
    // bounded so a pathological page number can never overflow skip/take.
    const parsePositiveInt = (value, fallback, max) => {
      let n;
      if (typeof value === 'number') {
        if (!Number.isInteger(value) || value < 1) return fallback;
        n = value;
      } else if (typeof value === 'string') {
        const str = value.trim();
        if (!/^[0-9]+$/.test(str)) return fallback;
        n = Number(str);
      } else {
        return fallback;
      }
      if (!Number.isSafeInteger(n) || n < 1) return fallback;
      return Math.min(n, max);
    };

    const page = parsePositiveInt(q.page, 1, 100000);
    const rawPageSize =
      q.page_size !== undefined && q.page_size !== null && q.page_size !== ''
        ? q.page_size
        : q.limit;
    const pageSize = parsePositiveInt(rawPageSize, 25, 100);

    // Allow-listed `sort`: `-field` = desc, `field` = asc. Unknown fields fall
    // back to the default newest-first ordering instead of erroring.
    const DEFAULT_ORDER_BY = [{ created_at: 'desc' }, { enquiry_id: 'desc' }];
    let orderBy = DEFAULT_ORDER_BY;
    if (typeof q.sort === 'string' && q.sort.trim().length <= 40) {
      const spec = q.sort.trim();
      const direction = spec.startsWith('-') ? 'desc' : 'asc';
      const field = spec.replace(/^[+-]/, '');
      if (ENQUIRY_SORT_FIELDS.has(field)) {
        orderBy =
          field === 'enquiry_id'
            ? [{ enquiry_id: direction }]
            : [{ [field]: direction }, { enquiry_id: 'desc' }];
      }
    }

    const where = {};

    // Accept both `status` (direct enum or chip alias) and `filter` (chip
    // alias). Unknown / `ALL` values are ignored (falling back to the other
    // parameter) so a typo fails safely instead of reaching Prisma.
    for (const rawStatus of [q.status, q.filter]) {
      if (typeof rawStatus !== 'string') continue;
      const key = rawStatus.trim().toUpperCase();
      if (!key || key === 'ALL' || key.length > 64) continue;
      const chip = ENQUIRY_STATUS_CHIPS.get(key);
      if (chip) {
        where.status = { in: chip };
        break;
      }
      if (ENQUIRY_STATUS_VALUES.has(key)) {
        where.status = key;
        break;
      }
    }

    if (typeof q.price_status === 'string') {
      const priceStatus = q.price_status.trim().toUpperCase();
      if (priceStatus && priceStatus !== 'ALL' && ENQUIRY_PRICE_STATUS_VALUES.has(priceStatus)) {
        where.price_status = priceStatus;
      }
    }

    // Date filters use the canonical UTC-midnight parser and only apply when
    // at least one boundary is a valid date. An inverted range is ignored.
    const exactDate = parsePickupDate(q.pickup_date);
    const from = parsePickupDate(q.pickup_date_from) || exactDate;
    const to = parsePickupDate(q.pickup_date_to) || exactDate;
    if ((from || to) && !(from && to && from.getTime() > to.getTime())) {
      where.pickup_date = {
        ...(from ? { gte: from } : {}),
        ...(to ? { lte: to } : {}),
      };
    }

    const search = clean(q.search, 120) || clean(q.q, 120);
    if (search) {
      const upperSearch = search.toUpperCase();
      const mobileDigits = search.replace(/\D/g, '');
      const searchOr = [
        { enquiry_number: { contains: upperSearch, mode: 'insensitive' } },
        { reference_code: { contains: upperSearch, mode: 'insensitive' } },
        { customer_name: { contains: search, mode: 'insensitive' } },
        { pickup_location: { contains: search, mode: 'insensitive' } },
        { drop_location: { contains: search, mode: 'insensitive' } },
        { material: { contains: search, mode: 'insensitive' } },
      ];
      // Only match mobile when the query contains digits; otherwise an empty
      // `contains: ''` would match every row.
      if (mobileDigits) {
        searchOr.push({ customer_mobile: { contains: mobileDigits, mode: 'insensitive' } });
      }
      where.OR = searchOr;
    }

    // Admin list rows only render the compact DTO fields, so select exactly
    // those instead of hydrating every Enquiry column + relation. `include`
    // pulled the full row (~2x payload) and extra relation queries. Relations
    // are still filtered against the running client to stay schema-safe.
    const listSelect = {
      enquiry_id: true,
      enquiry_number: true,
      reference_code: true,
      customer_name: true,
      customer_mobile: true,
      pickup_location: true,
      drop_location: true,
      requested_vehicle_name: true,
      material: true,
      quantity: true,
      quantity_unit: true,
      weight: true,
      weight_unit: true,
      distance_km: true,
      pickup_date: true,
      pickup_time: true,
      status: true,
      price_status: true,
      estimated_price_min: true,
      estimated_price_max: true,
      final_quoted_price: true,
      assigned_driver_id: true,
      assigned_driver_name: true,
      assigned_vehicle_id: true,
      assigned_vehicle_number: true,
      booking_id: true,
      created_at: true,
      updated_at: true,
      ...onlyKnownRelations('Enquiry', {
        assignedDriver: { select: { driver_name: true } },
        booking: { select: { booking_number: true } },
      }),
    };

    const [rows, total] = await Promise.all([
      this.prisma.enquiry.findMany({
        where,
        select: listSelect,
        orderBy,
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.prisma.enquiry.count({ where }),
    ]);

    const rowsWithTripId = await this.withTripIds(rows);

    return {
      rows: rowsWithTripId.map((row) => toAdminEnquiryRow(row)),
      total,
      page,
      pageSize,
      totalPages: Math.max(1, Math.ceil(total / pageSize)),
    };
  }

  /**
   * Map a UI filter chip to the underlying status set.
   * @private
   */
  _mapStatusFilter(filter) {
    return [...(ENQUIRY_STATUS_CHIPS.get(String(filter).toUpperCase()) || [])];
  }

  /**
   * A customer's own enquiries (logged-in or by guest session key).
   * @param {{userId?:number, sessionKey?:string, page?:number, pageSize?:number}} params
   */
  async listForCustomer(params = {}) {
    const page = Math.max(1, Number(params.page) || 1);
    const pageSize = Math.min(50, Math.max(1, Number(params.pageSize) || 20));
    const skip = (page - 1) * pageSize;

    const OR = [];
    if (params.userId) OR.push({ customer_id: params.userId });
    if (params.sessionKey) OR.push({ session_key: params.sessionKey });

    // Never fall back to "everyone's enquiries" — an unauthenticated list
    // request with neither identifier returns nothing.
    const where = OR.length ? { OR } : { enquiry_id: -1 };

    const [rows, total] = await Promise.all([
      this.prisma.enquiry.findMany({
        where,
        orderBy: [{ created_at: 'desc' }, { enquiry_id: 'desc' }],
        skip,
        take: pageSize,
      }),
      this.prisma.enquiry.count({ where }),
    ]);

    const { toCustomerEnquirySummary } = require('../dtos/EnquiryDTO');

    return {
      rows: rows.map(toCustomerEnquirySummary),
      total,
      page,
      pageSize,
      totalPages: Math.max(1, Math.ceil(total / pageSize)),
    };
  }

  /**
   * Compact status payload for the polling fallback.
   * @param {number} enquiryId
   */
  async getStatus(enquiryId) {
    const enquiry = await this.prisma.enquiry.findUnique({
      where: { enquiry_id: Number(enquiryId) },
      select: {
        enquiry_id: true,
        enquiry_number: true,
        status: true,
        price_status: true,
        final_quoted_price: true,
        estimated_price_min: true,
        estimated_price_max: true,
        updated_at: true,
        quoted_at: true,
        accepted_at: true,
        cancelled_at: true,
        booking: { select: { booking_id: true, booking_number: true, status: true } },
      },
    });
    if (!enquiry) throw new NotFoundError({ message: 'Enquiry not found' });

    const { toProgressStage } = require('../utils/EnquiryStateMachine');

    return {
      enquiry_id: enquiry.enquiry_id,
      enquiry_number: enquiry.enquiry_number,
      status: enquiry.status,
      price_status: enquiry.price_status,
      progress_stage: toProgressStage(enquiry.status),
      final_quoted_price: enquiry.final_quoted_price,
      estimated_price_min: enquiry.estimated_price_min,
      estimated_price_max: enquiry.estimated_price_max,
      booking: enquiry.booking,
      updated_at: enquiry.updated_at,
      quoted_at: enquiry.quoted_at,
      accepted_at: enquiry.accepted_at,
      cancelled_at: enquiry.cancelled_at,
    };
  }

  /**
   * Mark an enquiry as reviewed by an admin (audit only).
   * @param {number} enquiryId
   * @param {{adminId:number, adminName:string}} admin
   */
  async markAdminViewed(enquiryId, admin) {
    await this.events.addEvent({
      enquiryId: Number(enquiryId),
      eventType: 'ADMIN_VIEWED',
      actorType: 'ADMIN',
      actorId: admin.adminId,
      actorName: admin.adminName,
      message: 'Opened by Bihar Transport',
      customerVisible: false,
    });
  }

  /**
   * Fan a change out to the customer room and the admin room.
   * @private
   */
  async _broadcastAfterChange(enquiryId, primaryEvent, extra = {}) {
    await this.realtime.emitToEnquiry(enquiryId, primaryEvent, extra);
    // `enquiry:updated` is the generic "re-fetch me" signal the customer page
    // listens for, so any change refreshes the whole card.
    await this.realtime.emitToEnquiry(enquiryId, 'enquiry:updated', extra);
    await this.realtime.emitEnquiryToAdmins(enquiryId, 'enquiry:updated');
  }
}

module.exports = new EnquiryService();
module.exports.EnquiryService = EnquiryService;
module.exports.normalizeMobile = normalizeMobile;
module.exports.parsePickupDate = parsePickupDate;
module.exports.normalizePickupTime = normalizePickupTime;
module.exports.ADMIN_ROLES = ADMIN_ROLES;
