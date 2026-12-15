/**
 * TransportRequestService
 * ---------------------------------------------------------------------------
 * Business logic for the /api/v1/bookings/enquiries namespace: creation with
 * idempotency + 6-digit BTB-XXXXXX request codes, WhatsApp acknowledgment
 * dispatch, code lookup (accepting both "BTB-482915" and "482915"), and
 * ops-driven status transitions that append ShipmentTimelineEvents.
 *
 * No Express req/res in this file.
 */

const crypto = require('crypto');
const { prisma } = require('../config/prisma');
const { logger } = require('../utils/logger');
const { shortenAddress, formatDateShort } = require('./BookingWhatsAppService');
const { BookingWhatsAppService } = require('./BookingWhatsAppService');
const realtime = require('../realtime/enquiryRealtime');

/* ── Constants ────────────────────────────────────────────────────────── */

const REQUEST_CODE_PREFIX = 'BTB-';
const REQUEST_CODE_ATTEMPTS = 5;

const VALID_STATUSES = [
  'REQUEST_RECEIVED',
  'UNDER_REVIEW',
  'QUOTE_PREPARED',
  'QUOTE_SENT',
  'QUOTE_REJECTED',
  'CUSTOMER_ACCEPTED',
  'BOOKING_CONFIRMED',
  'VEHICLE_ASSIGNED',
  'TO_LOADING',
  'LOADING',
  'IN_TRANSIT',
  'DELIVERED',
  'CANCELLED',
];

const BOOKED_STATUSES = new Set([
  'BOOKING_CONFIRMED',
  'VEHICLE_ASSIGNED',
  'TO_LOADING',
  'LOADING',
  'IN_TRANSIT',
  'DELIVERED',
]);
const CONFIRMED_STATUSES = BOOKED_STATUSES;

/**
 * KPI buckets for the Operations Console. Single source of truth: both the
 * list filter and the stats counts are derived from this table, so a KPI
 * card can never disagree with the rows its filter returns. Only real
 * TransportRequestStatus enum members appear here (passing a non-enum value
 * to a Prisma enum filter would throw).
 */
const KPI_BUCKETS = {
  NEW: ['REQUEST_RECEIVED'],
  AWAITING_QUOTE: ['UNDER_REVIEW', 'QUOTE_PREPARED'],
  QUOTE_SENT: ['QUOTE_SENT'],
  ACCEPTED: ['CUSTOMER_ACCEPTED'],
  REJECTED: ['CANCELLED', 'QUOTE_REJECTED'],
  CONFIRMED: ['BOOKING_CONFIRMED', 'VEHICLE_ASSIGNED', 'TO_LOADING', 'LOADING', 'IN_TRANSIT', 'DELIVERED'],
};

/** Resolve a KPI bucket name (or a raw status) to a Prisma status filter. */
function statusesForBucket(bucket) {
  if (!bucket || bucket === 'ALL') return null;
  if (KPI_BUCKETS[bucket]) return KPI_BUCKETS[bucket];
  if (VALID_STATUSES.includes(bucket)) return [bucket];
  return null;
}

/** Canonical milestone definitions, in lifecycle order. */
const LIFECYCLE_STAGES = [
  {
    stage: 'REQUEST_RECEIVED',
    title: 'Request Received',
    description: 'Your transport request has been received and logged.',
  },
  {
    stage: 'UNDER_REVIEW',
    title: 'Finding Your Transport',
    description:
      'We are broadcasting your route to verified fleet partners and matching the best truck near pickup.',
  },
  {
    stage: 'QUOTE_PREPARED',
    title: 'Quote Prepared',
    description: 'Our dispatch team has prepared a quote for your route.',
  },
  {
    stage: 'QUOTE_SENT',
    title: 'Quote Sent',
    description: 'Your quote has been sent for approval.',
  },
  {
    stage: 'CUSTOMER_ACCEPTED',
    title: 'Quote Accepted',
    description: 'You approved the quote. We are confirming your booking.',
  },
  {
    stage: 'BOOKING_CONFIRMED',
    title: 'Booking Confirmed',
    description: 'A vehicle has been confirmed for your shipment.',
  },
  {
    stage: 'VEHICLE_ASSIGNED',
    title: 'Vehicle Assigned',
    description: 'Your truck and driver have been assigned and are on the way to pickup.',
  },
  {
    stage: 'TO_LOADING',
    title: 'En Route to Loading',
    description: 'Your truck is on its way to the loading point.',
  },
  {
    stage: 'LOADING',
    title: 'Loading',
    description: 'Your goods are being loaded onto the truck.',
  },
  {
    stage: 'IN_TRANSIT',
    title: 'In Transit',
    description: 'Your shipment has been loaded and is on its way to the destination.',
  },
  {
    stage: 'DELIVERED',
    title: 'Delivered',
    description: 'Your shipment has been delivered to the drop location.',
  },
];

/* ── Validation helpers ───────────────────────────────────────────────── */

/** Strip a leading +91 / 91 prefix and validate the 10-digit Indian mobile. */
function normalizeIndianMobile(value) {
  if (value === null || value === undefined) return null;
  const digits = String(value).replace(/\D/g, '');
  const ten = digits.length > 10 ? digits.slice(-10) : digits;
  return /^[6-9]\d{9}$/.test(ten) ? ten : null;
}

function toE164(tenDigit) {
  return `+91${tenDigit}`;
}

/**
 * Split an address into segments and drop duplicate consecutive Plus Code /
 * locality tokens so the persisted address never repeats itself, e.g.
 * "C4QM+RP8, Baghi, Bihar 851218, Baghi, Bihar 851218" →
 * "C4QM+RP8, Baghi, Bihar 851218".
 */
function dedupeAddress(address) {
  if (address === null || address === undefined) return '';
  const segments = String(address)
    .split(/[,\u2013\u2014|-]/)
    .map((s) => s.trim())
    .filter(Boolean);
  const seen = new Set();
  const out = [];
  for (const segment of segments) {
    const key = segment.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(segment);
  }
  return out.join(', ');
}

function toFiniteNumber(value) {
  if (value === null || value === undefined || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function cleanString(value, maxLength) {
  if (value === null || value === undefined) return null;
  const s = String(value).trim();
  if (!s) return null;
  return s.length > maxLength ? s.slice(0, maxLength) : s;
}

/** Parse a YYYY-MM-DD date pinned to a JS Date at UTC midnight. */
function parseBookingDate(value) {
  if (!value) return null;
  const str = String(value).trim();
  const isoMatch = str.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (isoMatch) {
    const [, y, m, d] = isoMatch;
    const utc = new Date(Date.UTC(Number(y), Number(m) - 1, Number(d), 0, 0, 0, 0));
    return Number.isNaN(utc.getTime()) ? null : utc;
  }
  const parsed = new Date(str);
  if (Number.isNaN(parsed.getTime())) return null;
  return new Date(
    Date.UTC(parsed.getUTCFullYear(), parsed.getUTCMonth(), parsed.getUTCDate(), 0, 0, 0, 0)
  );
}

function normalizePickupTime(value) {
  if (value === null || value === undefined || value === '') return null;
  const str = String(value).trim();
  const match = str.match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(am|pm)?/i);
  if (!match) return null;
  let hour = Number(match[1]);
  const minute = match[2];
  const meridiem = match[4] ? match[4].toLowerCase() : null;
  if (meridiem === 'pm' && hour < 12) hour += 12;
  if (meridiem === 'am' && hour === 12) hour = 0;
  if (hour > 23 || Number(minute) > 59) return null;
  return `${String(hour).padStart(2, '0')}:${minute}`;
}

/* ── Request code helpers ───────────────────────────────────────────────── */

/** Generate a random 6-digit numeric code in the range 100000–999999. */
function generateRandomCode() {
  return String(Math.floor(Math.random() * 900000) + 100000);
}

function toRequestCode(digits) {
  return `${REQUEST_CODE_PREFIX}${digits}`;
}

/**
 * Normalise a user-supplied lookup code.
 *   "482915"      → "BTB-482915"
 *   "BTB-482915"  → "BTB-482915"
 *   " btb-482915 "→ "BTB-482915"
 * Returns null for anything else.
 */
function normalizeRequestCode(value) {
  if (value === null || value === undefined) return null;
  const str = String(value).trim().toUpperCase();
  if (!str) return null;
  if (/^\d{6}$/.test(str)) return toRequestCode(str);
  if (/^BTB-\d{6}$/.test(str)) return str;
  return null;
}

/**
 * Build the WhatsApp acknowledgment message text from the persisted enquiry.
 * Route is shortened so the message never carries duplicated address tokens.
 */
function buildAcknowledgmentBody(enquiry, appOrigin) {
  const pickupShort = shortenAddress(enquiry.pickupAddress);
  const dropShort = shortenAddress(enquiry.dropAddress);
  const dateStr = formatDateShort(enquiry.pickupDate);
  const origin = (appOrigin || '').replace(/\/+$/, '');
  return (
    `Namaste ${enquiry.customerName}, your Bihar Transport enquiry (${enquiry.referenceCode}) is received! ` +
    `Route: ${pickupShort} -> ${dropShort} (${enquiry.distanceKm} km) | ` +
    `Vehicle: ${enquiry.vehicleType} | Pickup: ${dateStr} ${enquiry.pickupTime}. ` +
    `We are matching the best truck now. Track live: ${origin}/track/${enquiry.referenceCode}`
  );
}

function buildStatusBody(enquiry, stageMeta, appOrigin) {
  const pickupShort = shortenAddress(enquiry.pickupAddress);
  const dropShort = shortenAddress(enquiry.dropAddress);
  const origin = (appOrigin || '').replace(/\/+$/, '');
  const vehicleLine = enquiry.assignedVehicleNumber
    ? ` Truck: ${enquiry.assignedVehicleNumber}.`
    : '';
  return (
    `Namaste ${enquiry.customerName}, update on your Bihar Transport booking (${enquiry.referenceCode}): ` +
    `${stageMeta.title}. Route: ${pickupShort} -> ${dropShort}.${vehicleLine} ` +
    `Track live: ${origin}/track/${enquiry.referenceCode}`
  );
}

/* ── DTO conversion ─────────────────────────────────────────────────────── */

function toEnquiryDTO(row) {
  if (!row) return null;
  return {
    id: row.id,
    referenceCode: row.referenceCode,
    // Alias guarantee: one unified ID, three names, identical value.
    requestId: row.referenceCode,
    enquiryId: row.referenceCode,
    bookingId: row.referenceCode,
    requestCode: row.referenceCode,
    customerName: row.customerName,
    customerPhone: row.customerPhone,
    vehicleType: row.vehicleType,
    pickupAddress: row.pickupAddress,
    pickupLat: row.pickupLat,
    pickupLng: row.pickupLng,
    dropAddress: row.dropAddress,
    dropLat: row.dropLat,
    dropLng: row.dropLng,
    distanceKm: row.distanceKm,
    pickupDate: row.pickupDate,
    pickupTime: row.pickupTime,
    materialGoods: row.materialGoods,
    quantity: row.quantity,
    approxWeight: row.approxWeight,
    goodsCategory: row.goodsCategory,
    handling: row.handling,
    specialInstructions: row.specialInstructions,
    status: row.status,
    isConfirmedBooking: CONFIRMED_STATUSES.has(row.status) || row.isConfirmedBooking === true,
    isBooked: CONFIRMED_STATUSES.has(row.status) || row.isConfirmedBooking === true,
    confirmedAt: row.confirmedAt || null,
    assignedVehicleNumber: row.assignedVehicleNumber,
    assignedDriverName: row.assignedDriverName,
    assignedDriverPhone: row.assignedDriverPhone,
    // ── Vehicle Hire + itemized customer quote (Vehicle Hire workspace) ──
    // Defaults keep pre-migration rows (created before these columns existed)
    // readable: legacy rows simply report no hire terms and a zero quote.
    hireBillingModel: row.hireBillingModel || 'CONTRACT',
    grossVehicleHireInr: row.grossVehicleHireInr ?? 0,
    commissionInr: row.commissionInr ?? 0,
    netVendorPayableInr: row.netVendorPayableInr ?? 0,
    assignedVehicleId: row.assignedVehicleId ?? null,
    assignedDriverId: row.assignedDriverId ?? null,
    vendorName: row.vendorName || null,
    baseFreightInr: row.baseFreightInr ?? 0,
    waitingDays: row.waitingDays ?? 0,
    waitingRatePerDayInr: row.waitingRatePerDayInr ?? 100,
    waitingChargeInr: row.waitingChargeInr ?? 0,
    additionalChargeInr: row.additionalChargeInr ?? 0,
    additionalChargeNote: row.additionalChargeNote || null,
    finalQuoteInr: row.finalQuoteInr ?? 0,
    quoteSentAt: row.quoteSentAt || null,
    quoteAcceptedAt: row.quoteAcceptedAt || null,
    quoteRejectedReason: row.quoteRejectedReason || null,
    quotedAmountInr: row.quotedAmountInr,
    // ── Structured quotation (Quotation Builder) ──
    rateType: row.rateType || null,
    unitRateInr: row.unitRateInr ?? null,
    gstType: row.gstType || null,
    gstRatePercent: row.gstRatePercent ?? null,
    gstOnFreightInr: row.gstOnFreightInr ?? null,
    quotationValidityDays: row.quotationValidityDays || 15,
    quoteValidUntil: row.quoteValidUntil || null,
    preparedByName: row.preparedByName || null,
    paymentScheduleType: row.paymentScheduleType || null,
    paymentMilestones: Array.isArray(row.paymentMilestones) ? row.paymentMilestones : [],
    additionalChargeItems: Array.isArray(row.additionalChargeItems) ? row.additionalChargeItems : [],
    additionalChargesTaxInr: row.additionalChargesTaxInr ?? null,
    totalBillingAmountInr: row.totalBillingAmountInr ?? null,
    customerOfferInr: row.customerOfferInr ?? null,
    offerUpdatedAt: row.offerUpdatedAt ?? null,
    whatsappAckStatus: row.whatsappAckStatus,
    whatsappMessageId: row.whatsappMessageId,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    // Derived view alias: lifecycle milestones joined with the persisted
    // timeline events so the stepper always renders six stages.
    timeline: buildTimelineView(row.status, row.timelineEvents || []),
    timelineEvents: row.timelineEvents || [],
    route: {
      pickupLat: row.pickupLat,
      pickupLng: row.pickupLng,
      dropLat: row.dropLat,
      dropLng: row.dropLng,
      distanceKm: row.distanceKm,
    },
  };
}

/**
 * Return the six canonical lifecycle stages, each marked with the persisted
 * event (if any) on that stage, so the tracking page can render completed /
 * active / upcoming uniformly whether ops has advanced the booking or not.
 */
function buildTimelineView(currentStatus, events) {
  const byStage = new Map(events.map((e) => [e.stage, e]));
  const currentIdx = LIFECYCLE_STAGES.findIndex((s) => s.stage === currentStatus);
  return LIFECYCLE_STAGES.map((def, idx) => {
    const event = byStage.get(def.stage) || null;
    return {
      stage: def.stage,
      title: def.title,
      description: def.description,
      locationLabel: event ? event.locationLabel : null,
      occurredAt: event ? event.occurredAt : null,
      completed: idx < currentIdx || (currentStatus === 'DELIVERED' && idx <= currentIdx),
      active: idx === currentIdx && currentStatus !== 'DELIVERED' && currentStatus !== 'CANCELLED',
      ...(event ? { event } : {}),
    };
  });
}

/* ── Service class ──────────────────────────────────────────────────────── */

class TransportRequestService {
  /**
   * @param {Object=} deps
   * @param {import('@prisma/client').PrismaClient=} deps.prisma
   * @param {BookingWhatsAppService=} deps.whatsappService
   */
  constructor(deps = {}) {
    this.prisma = deps.prisma || prisma;
    this.whatsappService =
      deps.whatsappService ||
      new BookingWhatsAppService({
        persistStatus: async (enquiryId, { status, messageId }) => {
          try {
            await this.prisma.transportRequest.update({
              where: { id: enquiryId },
              data: { whatsappAckStatus: status, whatsappMessageId: messageId },
            });
          } catch (err) {
            logger.warn(`[booking-enquiry] failed to persist WA status for ${enquiryId}: ${err.message}`);
          }
        },
      });
  }

  /** Generate a unique BTB-XXXXXX referenceCode, retrying up to 5 times. */
  async generateUniqueRequestCode(prismaClient) {
    const client = prismaClient || this.prisma;
    for (let attempt = 0; attempt < REQUEST_CODE_ATTEMPTS; attempt += 1) {
      const candidate = toRequestCode(generateRandomCode());
      const existing = await client.transportRequest.findUnique({
        where: { referenceCode: candidate },
        select: { id: true },
      });
      if (!existing) return candidate;
    }
    return null;
  }

  /**
   * Validate a creation payload and return either { ok: true, data } or
   * { ok: false, errors: [{ field, message }] }.
   */
  validateCreateInput(input, idempotencyKey, { mode = 'booking' } = {}) {
    const errors = [];
    const inquiryMode = mode === 'inquiry';

    if (!idempotencyKey || typeof idempotencyKey !== 'string' || idempotencyKey.trim() === '') {
      errors.push({ field: 'idempotencyKey', message: 'X-Idempotency-Key header is required.' });
    }

    const customerName = cleanString(input.customerName, 100);
    if (!customerName) {
      errors.push({ field: 'customerName', message: 'Customer name is required.' });
    }

    const tenDigit = normalizeIndianMobile(input.customerPhone);
    if (!tenDigit) {
      errors.push({
        field: 'customerPhone',
        message: 'Enter a valid 10-digit Indian mobile number.',
      });
    }

    const pickupLat = toFiniteNumber(input.pickupLat);
    const pickupLng = toFiniteNumber(input.pickupLng);
    const dropLat = toFiniteNumber(input.dropLat);
    const dropLng = toFiniteNumber(input.dropLng);
    // In inquiry mode, pickupLat/Lng are optional (form doesn't capture them directly).
    if (!inquiryMode) {
      if (
        pickupLat === null || Math.abs(pickupLat) > 90
      ) {
        errors.push({ field: 'pickupLat', message: 'Pickup location is missing or invalid.' });
      }
      if (
        pickupLng === null || Math.abs(pickupLng) > 180
      ) {
        errors.push({ field: 'pickupLng', message: 'Pickup longitude is missing or invalid.' });
      }
      if (
        dropLat === null || Math.abs(dropLat) > 90
      ) {
        errors.push({ field: 'dropLat', message: 'Drop location is missing or invalid.' });
      }
      if (
        dropLng === null || Math.abs(dropLng) > 180
      ) {
        errors.push({ field: 'dropLng', message: 'Drop longitude is missing or invalid.' });
      }
    }

    const pickupAddressRaw = cleanString(input.pickupAddress, 2000);
    const dropAddressRaw = cleanString(input.dropAddress, 2000);
    if (!pickupAddressRaw) errors.push({ field: 'pickupAddress', message: 'Pickup address is required.' });
    if (!dropAddressRaw) errors.push({ field: 'dropAddress', message: 'Drop address is required.' });

    const vehicleType = cleanString(input.vehicleType, 50);
    if (!vehicleType) errors.push({ field: 'vehicleType', message: 'Vehicle type is required.' });

    const distanceKm = input.distanceKm !== undefined ? Math.round(Number(input.distanceKm)) : null;
    if (distanceKm === null || !Number.isFinite(distanceKm) || distanceKm <= 0) {
      errors.push({ field: 'distanceKm', message: 'Distance must be a positive number.' });
    }

    const pickupDate = parseBookingDate(input.pickupDate);
    // In inquiry mode, pickupDate is optional; the backend sets REQUEST_RECEIVED immediately.
    if (!inquiryMode || !pickupDate) {
      if (!pickupDate) errors.push({ field: 'pickupDate', message: 'Pickup date is required.' });
    }

    const pickupTime = normalizePickupTime(input.pickupTime);
    // In inquiry mode, pickupTime is optional.
    if (!inquiryMode || !pickupTime) {
      if (!pickupTime) errors.push({ field: 'pickupTime', message: 'Pickup time is required (HH:mm).' });
    }

    const materialGoods = cleanString(input.materialGoods, 120);
    // In inquiry mode, materialGoods is optional; we'll use goods.description instead.
    if (!inquiryMode || !materialGoods) {
      if (!materialGoods) errors.push({ field: 'materialGoods', message: 'Material/goods description is required.' });
    }

    const approxWeight = cleanString(input.approxWeight, 40);
    // In inquiry mode, approxWeight is optional.
    if (!inquiryMode || !approxWeight) {
      if (!approxWeight) errors.push({ field: 'approxWeight', message: 'Approximate weight is required.' });
    }

    const goodsCategory = cleanString(input.goodsCategory, 80);
    if (!goodsCategory) errors.push({ field: 'goodsCategory', message: 'Goods category is required.' });

    const handling = cleanString(input.handling, 40);
    // In inquiry mode, handling is optional.
    if (!inquiryMode || !handling) {
      if (!handling) errors.push({ field: 'handling', message: 'Handling instructions are required.' });
    }

    if (errors.length) return { ok: false, errors };

    return {
      ok: true,
      data: {
        customerName,
        customerPhone: toE164(tenDigit),
        vehicleType,
        pickupAddress: dedupeAddress(pickupAddressRaw),
        pickupLat: inquiryMode ? 0 : pickupLat,
        pickupLng: inquiryMode ? 0 : pickupLng,
        dropAddress: dedupeAddress(dropAddressRaw),
        dropLat: inquiryMode ? 0 : dropLat,
        dropLng: inquiryMode ? 0 : dropLng,
        distanceKm,
        pickupDate,
        pickupTime,
        materialGoods,
        quantity: inquiryMode ? null : cleanString(input.quantity, 60),
        approxWeight: inquiryMode ? '' : approxWeight,
        goodsCategory: inquiryMode ? (goodsCategory || '') : goodsCategory,
        handling: inquiryMode ? (handling || '') : handling,
        specialInstructions: cleanString(input.specialInstructions, 2000),
      },
    };
  }

   /**
    * Create a BookingEnquiry (idempotent on X-Idempotency-Key), seed the first
    * two timeline events, and dispatch the WhatsApp acknowledgment asynchronously.
    *
    * The HTTP response is returned immediately after the DB transaction commits
    * (< 250ms target). WhatsApp is dispatched in the background via setImmediate
    * with 4000ms attempt timeout and 2 retries; whatsappAckStatus is persisted
    * as SENT/FAILED when the background job completes.
    *
    * @returns {Promise<{ ok: boolean, enquiry?: object, whatsappAck?: object, isNew?: boolean, errors?: Array }>}
    */
  async createEnquiry(input, { idempotencyKey, appOrigin } = {}) {
    // Idempotent replay: return the existing row without re-creating.
    // The key is optional at the API boundary — the route mints a fallback,
    // and direct service callers get the same guarantee here, so the NOT NULL
    // column below always receives a value.
    const headerKey = (idempotencyKey || '').trim() || crypto.randomUUID();
    if (headerKey) {
      const existing = await this.prisma.transportRequest.findUnique({
        where: { idempotencyKey: headerKey },
        include: { timelineEvents: { orderBy: { occurredAt: 'asc' } } },
      });
      if (existing) {
        return {
          ok: true,
          enquiry: toEnquiryDTO(existing),
          whatsappAck: { status: existing.whatsappAckStatus, phone: existing.customerPhone },
          isNew: false,
        };
      }
    }

    const validation = this.validateCreateInput(input, headerKey);
    if (!validation.ok) {
      return { ok: false, errors: validation.errors };
    }
    const data = validation.data;

    // Generate a unique referenceCode with collision retry (up to 5 attempts).
    let referenceCode = await this.generateUniqueRequestCode();
    if (!referenceCode) {
      logger.error('[booking-enquiry] could not generate a unique request code after 5 attempts');
      return {
        ok: false,
        errors: [{ field: 'referenceCode', message: 'Could not generate a unique request ID. Please try again.' }],
      };
    }

    const now = new Date();
    const initialEvents = [
      {
        stage: 'REQUEST_RECEIVED',
        title: 'Request Received',
        description: 'Your transport request has been received and logged.',
        locationLabel: dedupeAddress(data.pickupAddress),
        occurredAt: now,
      },
      {
        stage: 'UNDER_REVIEW',
        title: 'Finding Your Transport',
        description:
          'We are broadcasting your route to verified fleet partners and matching the best truck near pickup.',
        locationLabel: dedupeAddress(data.pickupAddress),
        occurredAt: new Date(now.getTime() + 1),
      },
    ];

    // Create inside a retry loop: a concurrent writer can still win a
    // referenceCode between the uniqueness probe and the insert (P2002), and
    // a racing duplicate submission can collide on the idempotency key.
    // Code collisions regenerate; idempotency collisions replay the winner.
    let row = null;
    for (let attempt = 0; attempt < REQUEST_CODE_ATTEMPTS && !row; attempt += 1) {
      try {
        row = await this.prisma.$transaction(async (tx) => {
          const created = await tx.transportRequest.create({
            data: {
              referenceCode,
              idempotencyKey: headerKey,
              ...data,
              status: 'UNDER_REVIEW',
              isConfirmedBooking: false,
              whatsappAckStatus: 'PENDING',
            },
          });
          await tx.transportTimelineEvent.createMany({
            data: initialEvents.map((e) => ({ ...e, requestId: created.id })),
          });
          return tx.transportRequest.findUnique({
            where: { id: created.id },
            include: { timelineEvents: { orderBy: { occurredAt: 'asc' } } },
          });
        });
      } catch (err) {
        if (err?.code !== 'P2002') throw err;
        const target = JSON.stringify(err.meta?.target || '');
        if (target.includes('idempotency')) {
          const existing = await this.prisma.transportRequest.findUnique({
            where: { idempotencyKey: headerKey },
            include: { timelineEvents: { orderBy: { occurredAt: 'asc' } } },
          });
          if (existing) {
            return {
              ok: true,
              enquiry: toEnquiryDTO(existing),
              whatsappAck: { status: existing.whatsappAckStatus, phone: existing.customerPhone },
              isNew: false,
            };
          }
          throw err;
        }
        referenceCode = await this.generateUniqueRequestCode();
        if (!referenceCode) {
          logger.error('[booking-enquiry] could not generate a unique request code after 5 attempts');
          return {
            ok: false,
            errors: [{ field: 'referenceCode', message: 'Could not generate a unique request ID. Please try again.' }],
          };
        }
      }
    }

    // WhatsApp acknowledgment — fire-and-forget via setImmediate. The HTTP
    // response returns immediately (< 250ms) with whatsappAckStatus = PENDING;
    // the background outbox worker dispatches asynchronously (4000 ms attempt
    // timeout, 2 retries with exponential backoff) and persists SENT/FAILED.
    // Never wait for WhatsApp delivery before sending HTTP headers.
    setImmediate(async () => {
      try {
        const body = buildAcknowledgmentBody(row, appOrigin);
        await this.whatsappService.dispatch({
          enquiryId: row.id,
          customerPhone: data.customerPhone,
          body,
        });
      } catch (err) {
        logger.warn(`[booking-enquiry] background WhatsApp dispatch failed for ${row.id}: ${err.message}`);
      }
    });

    return { ok: true, enquiry: toEnquiryDTO(row), whatsappAck: { status: 'PENDING', phone: data.customerPhone }, isNew: true };
  }

  /**
   * Create an admin inquiry (status=REQUEST_RECEIVED) with idempotency.
   * Reuses the same validation and pipeline as createEnquiry but seeds a
   * single initial timeline event including inquirySource, and sets
   * status=REQUEST_RECEIVED instead of UNDER_REVIEW.
   *
   * @returns {Promise<{ ok: boolean, enquiry?: object, whatsappAck?: object, isNew?: boolean, errors?: Array }>}
   */
  async createInquiry(input, { idempotencyKey, appOrigin, inquirySource = 'ADMIN_CONSOLE' } = {}) {
    // Idempotent replay: return the existing row without re-creating.
    const headerKey = (idempotencyKey || '').trim() || crypto.randomUUID();
    if (headerKey) {
      const existing = await this.prisma.transportRequest.findUnique({
        where: { idempotencyKey: headerKey },
        include: { timelineEvents: { orderBy: { occurredAt: 'asc' } } },
      });
      if (existing) {
        return {
          ok: true,
          enquiry: toEnquiryDTO(existing),
          whatsappAck: { status: existing.whatsappAckStatus, phone: existing.customerPhone },
          isNew: false,
        };
      }
    }

    const validation = this.validateCreateInput(input, headerKey, { mode: 'inquiry' });
    if (!validation.ok) {
      return { ok: false, errors: validation.errors };
    }
    const data = validation.data;

    // Generate a unique referenceCode with collision retry (up to 5 attempts).
    let referenceCode = await this.generateUniqueRequestCode();
    if (!referenceCode) {
      logger.error('[booking-enquiry] could not generate a unique request code after 5 attempts');
      return {
        ok: false,
        errors: [{ field: 'referenceCode', message: 'Could not generate a unique request ID. Please try again.' }],
      };
    }

    const now = new Date();
    const initialEvents = [
      {
        stage: 'REQUEST_RECEIVED',
        title: 'Inquiry Created',
        description: `Transport inquiry logged via Operations Console (${inquirySource}).`,
        locationLabel: dedupeAddress(data.pickupAddress),
        occurredAt: now,
      },
    ];

    // Create inside a retry loop: a concurrent writer can still win a
    // referenceCode between the uniqueness probe and the insert (P2002), and
    // a racing duplicate submission can collide on the idempotency key.
    // Code collisions regenerate; idempotency collisions replay the winner.
    let row = null;
    for (let attempt = 0; attempt < REQUEST_CODE_ATTEMPTS && !row; attempt += 1) {
      try {
        row = await this.prisma.$transaction(async (tx) => {
          const created = await tx.transportRequest.create({
            data: {
              referenceCode,
              idempotencyKey: headerKey,
              ...data,
              status: 'REQUEST_RECEIVED',
              isConfirmedBooking: false,
              whatsappAckStatus: 'PENDING',
            },
          });
          await tx.transportTimelineEvent.createMany({
            data: initialEvents.map((e) => ({ ...e, requestId: created.id })),
          });
          return tx.transportRequest.findUnique({
            where: { id: created.id },
            include: { timelineEvents: { orderBy: { occurredAt: 'asc' } } },
          });
        });
      } catch (err) {
        if (err?.code !== 'P2002') throw err;
        const target = JSON.stringify(err.meta?.target || '');
        if (target.includes('idempotency')) {
          const existing = await this.prisma.transportRequest.findUnique({
            where: { idempotencyKey: headerKey },
            include: { timelineEvents: { orderBy: { occurredAt: 'asc' } } },
          });
          if (existing) {
            return {
              ok: true,
              enquiry: toEnquiryDTO(existing),
              whatsappAck: { status: existing.whatsappAckStatus, phone: existing.customerPhone },
              isNew: false,
            };
          }
          throw err;
        }
        referenceCode = await this.generateUniqueRequestCode();
        if (!referenceCode) {
          logger.error('[booking-enquiry] could not generate a unique request code after 5 attempts');
          return {
            ok: false,
            errors: [{ field: 'referenceCode', message: 'Could not generate a unique request ID. Please try again.' }],
          };
        }
      }
    }

    // WhatsApp acknowledgment — fire-and-forget via setImmediate. The HTTP
    // response returns immediately (< 250ms) with whatsappAckStatus = PENDING;
    // the background outbox worker dispatches asynchronously (4000 ms attempt
    // timeout, 2 retries with exponential backoff) and persists SENT/FAILED.
    // Never wait for WhatsApp delivery before sending HTTP headers.
    setImmediate(async () => {
      try {
        const body = buildAcknowledgmentBody(row, appOrigin);
        await this.whatsappService.dispatch({
          enquiryId: row.id,
          customerPhone: data.customerPhone,
          body,
        });
      } catch (err) {
        logger.warn(`[booking-enquiry] background WhatsApp dispatch failed for ${row.id}: ${err.message}`);
      }
    });

    // Emit real-time: new TransportRequest appears in Enquiries + Vehicle Hire.
    try {
      realtime.emitToAdmins('transport:created', {
        requestId: row.referenceCode,
        enquiryId: row.referenceCode,
        bookingId: row.referenceCode,
        referenceCode: row.referenceCode,
        status: row.status,
        customerName: row.customerName,
        pickupAddress: row.pickupAddress,
        dropAddress: row.dropAddress,
        createdAt: row.createdAt,
      });
    } catch (err) {
      logger.warn({ err: err.message }, '[transport-service] transport:created emit failed');
    }

    return { ok: true, enquiry: toEnquiryDTO(row), whatsappAck: { status: 'PENDING', phone: data.customerPhone }, isNew: true };
  }

  /**
   * Lookup by request code (accepting both "BTB-482915" and "482915").
   */
  async getByCode(code) {
    const normalized = normalizeRequestCode(code);
    if (!normalized) return null;
    const row = await this.prisma.transportRequest.findUnique({
      where: { referenceCode: normalized },
      include: { timelineEvents: { orderBy: { occurredAt: 'asc' } } },
    });
    if (!row) return null;
    // Keep isConfirmedBooking authoritative even if a stale row slips through.
    if (row.isConfirmedBooking !== BOOKED_STATUSES.has(row.status)) {
      row.isConfirmedBooking = BOOKED_STATUSES.has(row.status);
    }
    return toEnquiryDTO(row);
  }

  /**
   * Lookup by X-Idempotency-Key. Used by the frontend's automatic timeout
   * recovery: when the client times out (ERR_CANCELED / ECONNABORTED) it asks
   * whether the server actually committed the booking right as the request
   * timed out. Returning the committed row lets the client redirect cleanly
   * to /booking/enquiry/:code instead of showing an error banner.
   */
  async getByIdempotencyKey(key) {
    const trimmed = (key || '').trim();
    if (!trimmed) return null;
    const row = await this.prisma.transportRequest.findUnique({
      where: { idempotencyKey: trimmed },
      include: { timelineEvents: { orderBy: { occurredAt: 'asc' } } },
    });
    if (!row) return null;
    return toEnquiryDTO(row);
  }

  /**
   * Admin Operations Console list: newest first, optional KPI-bucket / raw
   * status filter and free-text search across code, customer, phone and
   * route addresses. Returns the same DTO shape as getByCode (full phone —
   * this is an admin-only surface).
   */
  async listForAdmin({ status, search, page = 1, pageSize = 25 } = {}) {
    const where = {};
    const bucketStatuses = statusesForBucket(status);
    if (bucketStatuses) where.status = { in: bucketStatuses };

    const term = String(search || '').trim();
    if (term) {
      where.OR = [
        { referenceCode: { contains: term, mode: 'insensitive' } },
        { customerName: { contains: term, mode: 'insensitive' } },
        { customerPhone: { contains: term.replace(/\D/g, '') || term } },
        { pickupAddress: { contains: term, mode: 'insensitive' } },
        { dropAddress: { contains: term, mode: 'insensitive' } },
      ];
    }

    const safePage = Math.max(1, Number.parseInt(page, 10) || 1);
    const safeSize = Math.min(100, Math.max(1, Number.parseInt(pageSize, 10) || 25));

    const [rows, total] = await Promise.all([
      this.prisma.transportRequest.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (safePage - 1) * safeSize,
        take: safeSize,
        include: { timelineEvents: { orderBy: { occurredAt: 'asc' } } },
      }),
      this.prisma.transportRequest.count({ where }),
    ]);

    return {
      rows: rows.map((r) => toEnquiryDTO(r)),
      total,
      page: safePage,
      pageSize: safeSize,
      totalPages: Math.max(1, Math.ceil(total / safeSize)),
    };
  }

  /** KPI counts per bucket, derived from the same KPI_BUCKETS table. */
  async statsForAdmin() {
    const grouped = await this.prisma.transportRequest.groupBy({
      by: ['status'],
      _count: { _all: true },
    });
    const byStatus = {};
    let all = 0;
    for (const row of grouped) {
      byStatus[row.status] = Number(row._count._all ?? 0);
      all += byStatus[row.status];
    }
    const stats = {
      new: byStatus['REQUEST_RECEIVED'] || 0,
      awaitingQuote: (byStatus['UNDER_REVIEW'] || 0) + (byStatus['QUOTE_PREPARED'] || 0),
      quoteSent: byStatus['QUOTE_SENT'] || 0,
      accepted: byStatus['CUSTOMER_ACCEPTED'] || 0,
      rejected: (byStatus['QUOTE_REJECTED'] || 0) + (byStatus['CANCELLED'] || 0),
      confirmed: (byStatus['BOOKING_CONFIRMED'] || 0)
        + (byStatus['VEHICLE_ASSIGNED'] || 0)
        + (byStatus['TO_LOADING'] || 0)
        + (byStatus['LOADING'] || 0)
        + (byStatus['IN_TRANSIT'] || 0)
        + (byStatus['DELIVERED'] || 0),
      total: Number(all ?? 0),
    };
    return stats;
  }

  /**
   * Operations / partner-dispatch status transition.
   * Protected by API key / admin auth at the route layer.
   */
  async updateStatus(code, payload, { appOrigin } = {}) {
    const normalized = normalizeRequestCode(code);
    if (!normalized) return null;

    const existing = await this.prisma.transportRequest.findUnique({
      where: { referenceCode: normalized },
      include: { timelineEvents: { orderBy: { occurredAt: 'asc' } } },
    });
    if (!existing) return null;

    const nextStatus = payload.status;
    if (!nextStatus || !VALID_STATUSES.includes(nextStatus)) {
      return { ok: false, errors: [{ field: 'status', message: `Status must be one of ${VALID_STATUSES.join(', ')}.` }] };
    }

    const meta = LIFECYCLE_STAGES.find((s) => s.stage === nextStatus) || {
      stage: nextStatus,
      title: nextStatus.replace(/_/g, ' ').toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase()),
      description: `Status updated to ${nextStatus}.`,
    };

    const isBookedNew = BOOKED_STATUSES.has(nextStatus) || existing.isBooked || existing.isConfirmedBooking;
    const now = new Date();

    const updateData = {
      status: nextStatus,
      isConfirmedBooking: isBookedNew,
    };
    if (BOOKED_STATUSES.has(nextStatus) && !existing.confirmedAt) {
      updateData.confirmedAt = now;
    }
    if (payload.assignedVehicleNumber !== undefined) {
      updateData.assignedVehicleNumber = cleanString(payload.assignedVehicleNumber, 20);
    }
    if (payload.assignedDriverName !== undefined) {
      updateData.assignedDriverName = cleanString(payload.assignedDriverName, 100);
    }
    if (payload.assignedDriverPhone !== undefined) {
      const ten = normalizeIndianMobile(payload.assignedDriverPhone);
      updateData.assignedDriverPhone = ten ? toE164(ten) : cleanString(payload.assignedDriverPhone, 15);
    }
    if (payload.quotedAmountInr !== undefined && payload.quotedAmountInr !== null) {
      const amt = Number(payload.quotedAmountInr);
      if (Number.isFinite(amt)) updateData.quotedAmountInr = Math.round(amt);
    }

    const description = payload.description
      ? cleanString(payload.description, 2000)
      : meta.description;
    const locationLabel = payload.locationLabel
      ? cleanString(payload.locationLabel, 160)
      : shortenAddress(existing.pickupAddress);

    const row = await this.prisma.$transaction(async (tx) => {
      await tx.transportRequest.update({ where: { id: existing.id }, data: updateData });
      await tx.transportTimelineEvent.create({
        data: {
          requestId: existing.id,
          stage: nextStatus,
          title: meta.title,
          description: description || meta.description,
          locationLabel,
          occurredAt: now,
        },
      });
      return tx.transportRequest.findUnique({
        where: { id: existing.id },
        include: { timelineEvents: { orderBy: { occurredAt: 'asc' } } },
      });
    });

    // WhatsApp status update to the customer (fire-and-forget, non-blocking).
    try {
      const body = buildStatusBody(row, meta, appOrigin);
      const jobId = `${row.id}:${nextStatus}:${now.getTime()}`;
      // Directly invoke the dispatch with a one-off job key.
      const persistStatus = async (id, { status, messageId }) => {
        try {
          await this.prisma.transportRequest.update({
            where: { id },
            data: { whatsappAckStatus: status, whatsappMessageId: messageId },
          });
        } catch (err) {
          logger.warn(`[booking-enquiry] status update WA persist failed: ${err.message}`);
        }
      };
      const service = new BookingWhatsAppService({ persistStatus });
      service
        .dispatch({ enquiryId: row.id, customerPhone: row.customerPhone, body })
        .catch((err) => logger.warn(`[booking-enquiry] status WA dispatch failed: ${err.message}`));
      void jobId;
    } catch (err) {
      logger.warn(`[booking-enquiry] status WA failed for ${row.id}: ${err.message}`);
    }

    return { ok: true, enquiry: toEnquiryDTO(row) };
  }

  /**
   * Operations Console confirmation (PATCH /api/v1/admin/enquiries/:code/confirm).
   * The referenceCode NEVER changes: confirming an enquiry turns the very
   * same BTB-XXXXXX request into the booking. Status becomes
   * BOOKING_CONFIRMED, or VEHICLE_ASSIGNED when vehicle/driver details are
   * attached in the same call. WhatsApp confirmation goes out with the
   * unchanged code via updateStatus.
   */
  async confirmBooking(code, payload = {}, options = {}) {
    const hasAssignment = Boolean(
      payload.assignedVehicleNumber || payload.assignedDriverName || payload.assignedDriverPhone
    );
    const requested = payload.status;
    const status =
      requested && BOOKED_STATUSES.has(requested)
        ? requested
        : hasAssignment
          ? 'VEHICLE_ASSIGNED'
          : 'BOOKING_CONFIRMED';
    return this.updateStatus(code, { ...payload, status }, options);
  }
}

TransportRequestService.BOOKED_STATUSES = BOOKED_STATUSES;
TransportRequestService.CONFIRMED_STATUSES = CONFIRMED_STATUSES;
TransportRequestService.VALID_STATUSES = VALID_STATUSES;
TransportRequestService.LIFECYCLE_STAGES = LIFECYCLE_STAGES;
TransportRequestService.normalizeRequestCode = normalizeRequestCode;
TransportRequestService.buildAcknowledgmentBody = buildAcknowledgmentBody;
TransportRequestService.dedupeAddress = dedupeAddress;
TransportRequestService.normalizeIndianMobile = normalizeIndianMobile;
TransportRequestService.toE164 = toE164;

module.exports = TransportRequestService;
module.exports.TransportRequestService = TransportRequestService;
module.exports.BookingEnquiryService = TransportRequestService;
module.exports.normalizeRequestCode = normalizeRequestCode;
module.exports.generateRandomCode = generateRandomCode;
module.exports.toRequestCode = toRequestCode;
module.exports.toEnquiryDTO = toEnquiryDTO;
module.exports.buildTimelineView = buildTimelineView;
module.exports.dedupeAddress = dedupeAddress;
module.exports.shortenAddress = shortenAddress;
module.exports.normalizeIndianMobile = normalizeIndianMobile;
module.exports.BOOKED_STATUSES = BOOKED_STATUSES;
module.exports.CONFIRMED_STATUSES = CONFIRMED_STATUSES;
module.exports.LIFECYCLE_STAGES = LIFECYCLE_STAGES;
module.exports.KPI_BUCKETS = KPI_BUCKETS;
module.exports.statusesForBucket = statusesForBucket;
