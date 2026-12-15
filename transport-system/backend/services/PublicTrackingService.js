/**
 * PublicTrackingService — powers GET /api/v1/public/track/:identifier.
 *
 * Knowing the Request ID is the bearer lookup token: no login, no ownership
 * guard (that guard is what produced "403 You do not have access to this
 * enquiry" on /track). The id space is sequential, so the route is
 * rate-limited per IP and every payload passes through PII masking here:
 * customer name → "First L.", phone → "+91 ******1234", and no internal
 * notes / margins / auth metadata ever leave this module.
 *
 * One identifier resolves records from BOTH enquiry systems so a shipment
 * created on the booking site is trackable wherever the customer lands:
 *   current Enquiry/Booking  BTB-{serial} (one shared lifecycle id)
 *   previous short Enquiry   BTB-XXXXX
 *   legacy  Enquiry        BTB-YYYYMMDD-NNNNNN  (+ ENQ-NNNNN admin alias)
 *   v1      TransportRequest BTB-XXXXXX (referenceCode)
 *   legacy  Booking        BTB-YYYY-NNNNN booking_number
 * plus bare serials / numeric suffixes ("2507", "2024", "482915").
 */

const { prisma: defaultPrisma } = require('../config/prisma');
const { buildEnquiryNumber } = require('./EnquiryNumberService');
const TrackingRepository = require('../repositories/TrackingRepository');
const PriceMeterService = require('./PriceMeterService');
const VehicleMatchingService = require('./VehicleMatchingService');
const { logger } = require('../utils/logger');

const STAGES = [
  'REQUEST_RECEIVED',
  'UNDER_REVIEW',
  'QUOTE_PREPARED',
  'QUOTE_SENT',
  'CUSTOMER_ACCEPTED',
  'CONFIRMED',
  'VEHICLE_ASSIGNED',
  'TO_LOADING',
  'LOADING',
  'IN_TRANSIT',
  'DELIVERED',
];

const STAGE_META = {
  REQUEST_RECEIVED: { label: 'Request Received', description: 'We received your transport request.' },
  UNDER_REVIEW: { label: 'Under Review', description: 'Our dispatch team is reviewing your requirement and matching a vehicle.' },
  QUOTE_PREPARED: { label: 'Quote Prepared', description: 'Your fare quote has been prepared.' },
  QUOTE_SENT: { label: 'Quote Sent', description: 'Your quote was sent to you for approval.' },
  CUSTOMER_ACCEPTED: { label: 'Quote Accepted', description: 'You approved the quote. We are confirming your booking.' },
  CONFIRMED: { label: 'Booking Confirmed', description: 'Your booking is confirmed.' },
  VEHICLE_ASSIGNED: { label: 'Vehicle Assigned', description: 'A verified vehicle and driver are assigned to your shipment.' },
  TO_LOADING: { label: 'En Route to Loading', description: 'Your truck is on its way to the loading point.' },
  LOADING: { label: 'Loading', description: 'Your goods are being loaded onto the truck.' },
  IN_TRANSIT: { label: 'In Transit', description: 'Your shipment is on its way to the destination.' },
  DELIVERED: { label: 'Delivered', description: 'Your shipment has been delivered.' },
};

const HEADLINES = {
  REQUEST_RECEIVED: 'Enquiry Received — Matching Vehicle',
  UNDER_REVIEW: 'Enquiry Under Review — Preparing Your Quote',
  QUOTE_PREPARED: 'Quote Ready for Approval',
  QUOTE_SENT: 'Quote Sent — Awaiting Your Approval',
  CUSTOMER_ACCEPTED: 'Quote Accepted — Confirming Booking',
  CONFIRMED: 'Booking Confirmed — Vehicle Assigned',
  VEHICLE_ASSIGNED: 'Vehicle Assigned — Getting Ready for Pickup',
  TO_LOADING: 'Vehicle Assigned — En Route to Loading',
  LOADING: 'Loading Your Goods',
  IN_TRANSIT: 'In Transit',
  DELIVERED: 'Delivered',
  CANCELLED: 'Request Cancelled',
};

const LEGACY_STAGE_MAP = {
  ENQUIRY_SUBMITTED: 'REQUEST_RECEIVED',
  ADMIN_REVIEW: 'UNDER_REVIEW',
  ASSIGNMENT_PENDING: 'UNDER_REVIEW',
  QUOTE_READY: 'QUOTE_PREPARED',
  AWAITING_CUSTOMER_ACCEPTANCE: 'QUOTE_SENT',
  CUSTOMER_ACCEPTED: 'CUSTOMER_ACCEPTED',
  CUSTOMER_REJECTED: 'CANCELLED',
  CONFIRMED: 'CONFIRMED',
  VEHICLE_ASSIGNED: 'VEHICLE_ASSIGNED',
  DRIVER_ASSIGNED: 'VEHICLE_ASSIGNED',
  IN_PROGRESS: 'IN_TRANSIT',
  COMPLETED: 'DELIVERED',
  CANCELLED: 'CANCELLED',
};

const V1_STAGE_MAP = {
  REQUEST_RECEIVED: 'REQUEST_RECEIVED',
  SEARCHING_VEHICLE: 'UNDER_REVIEW',
  UNDER_REVIEW: 'UNDER_REVIEW',
  QUOTE_PREPARED: 'QUOTE_PREPARED',
  QUOTE_SENT: 'QUOTE_SENT',
  CUSTOMER_ACCEPTED: 'CUSTOMER_ACCEPTED',
  BOOKING_CONFIRMED: 'CONFIRMED',
  VEHICLE_ASSIGNED: 'VEHICLE_ASSIGNED',
  TO_LOADING: 'TO_LOADING',
  LOADING: 'LOADING',
  // A declined quote returns the customer to a terminal "closed" stepper
  // state; quote.status='REJECTED' + rawStatus carry the precise meaning.
  QUOTE_REJECTED: 'CANCELLED',
  IN_TRANSIT: 'IN_TRANSIT',
  DELIVERED: 'DELIVERED',
  CANCELLED: 'CANCELLED',
};

const EVENT_STAGE_MAP = {
  ENQUIRY_CREATED: 'REQUEST_RECEIVED',
  ADMIN_VIEWED: 'UNDER_REVIEW',
  QUOTE_CREATED: 'QUOTE_PREPARED',
  QUOTATION_SAVED: 'QUOTE_PREPARED',
  QUOTE_SENT: 'QUOTE_SENT',
  QUOTATION_CONFIRMED: 'QUOTE_SENT',
  CUSTOMER_ACCEPTED: 'CUSTOMER_ACCEPTED',
  BOOKING_CREATED: 'CONFIRMED',
  VEHICLE_ASSIGNED: 'VEHICLE_ASSIGNED',
  DRIVER_ASSIGNED: 'VEHICLE_ASSIGNED',
  TRIP_LINKED: 'VEHICLE_ASSIGNED',
};

function normalizeIdentifier(raw) {
  if (!raw) return '';
  const value = String(raw).trim().replace(/^#+/, '').trim().toUpperCase();
  if (!value) return '';
  // A bare serial is the same public id without its prefix: 2507 → BTB-2507.
  return /^\d+$/.test(value) ? `BTB-${value}` : value;
}

/** "Rahul Raj" -> "Rahul R." — first name + last initial only. */
function maskCustomerName(name) {
  const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'Customer';
  if (parts.length === 1) return `${parts[0]}.`;
  return `${parts[0]} ${parts[parts.length - 1][0].toUpperCase()}.`;
}

/** "+91 9876549074" -> "+91 ******9074" — last 4 digits only. */
function maskCustomerPhone(phone) {
  const digits = String(phone || '').replace(/\D/g, '');
  if (digits.length < 4) return '+91 ******';
  return `+91 ******${digits.slice(-4)}`;
}

/**
 * Deduplicate a Google-Places-style address: drop empty segments and any
 * segment already seen (first occurrence wins), so
 * "C4QM+RP8, Baghi, Bihar 851218, India, C4QM+RP8, Baghi, …" collapses to
 * "C4QM+RP8, Baghi, Bihar 851218, India".
 */
function cleanAddressLabel(address) {
  if (!address) return '';
  const seen = new Set();
  const kept = [];
  for (const segment of String(address).split(',')) {
    const clean = segment.trim().replace(/\s+/g, ' ');
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    kept.push(clean);
  }
  return kept.join(', ');
}

function stageIndex(stage) {
  return STAGES.indexOf(stage);
}

function isBookedStage(stage) {
  return stageIndex(stage) >= stageIndex('CONFIRMED');
}

/**
 * Customer-facing lifecycle phase, derived from the canonical stage so the
 * enquiry → booking transition is a pure status change (never a new ID).
 */
function lifecyclePhaseForStage(stage) {
  if (stage === 'CANCELLED') return 'CANCELLED';
  if (stage === 'DELIVERED') return 'DELIVERED';
  if (stage === 'IN_TRANSIT') return 'IN_TRANSIT';
  if (stage === 'CONFIRMED' || stage === 'VEHICLE_ASSIGNED' || stage === 'TO_LOADING' || stage === 'LOADING') return 'BOOKING_CONFIRMED';
  return 'ENQUIRY_PROCESSING';
}

function toIso(value) {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function buildTimeline(currentStage, timestamps = {}) {
  const cancelled = currentStage === 'CANCELLED';
  const currentIdx = cancelled ? -1 : stageIndex(currentStage);
  return STAGES.map((stage, idx) => {
    let state;
    if (cancelled) {
      state = idx === 0 ? 'COMPLETED' : 'UPCOMING';
    } else if (currentStage === 'DELIVERED') {
      state = 'COMPLETED';
    } else if (idx < currentIdx) {
      state = 'COMPLETED';
    } else if (idx === currentIdx) {
      state = 'CURRENT';
    } else {
      state = 'UPCOMING';
    }
    return {
      stage,
      label: STAGE_META[stage].label,
      description: STAGE_META[stage].description,
      state,
      timestamp: toIso(timestamps[stage]),
    };
  });
}

function earliestOf(...values) {
  const times = values
    .filter(Boolean)
    .map((v) => (v instanceof Date ? v : new Date(v)))
    .filter((d) => !Number.isNaN(d.getTime()))
    .sort((a, b) => a - b);
  return times.length ? times[0] : null;
}

function buildLegacyDto(enquiry) {
  const currentStage = LEGACY_STAGE_MAP[enquiry.status] || 'REQUEST_RECEIVED';
  const priceStatus = enquiry.price_status || 'NOT_QUOTED';
  const quoteStatusMap = {
    NOT_QUOTED: 'PENDING',
    ESTIMATED: 'PREPARED',
    QUOTED: 'PREPARED',
    SENT: 'SENT',
    ACCEPTED: 'ACCEPTED',
    REJECTED: 'PENDING',
    CANCELLED: 'PENDING',
  };

  const eventTimes = {};
  for (const event of enquiry.events || []) {
    const stage = EVENT_STAGE_MAP[event.event_type];
    if (!stage) continue;
    eventTimes[stage] = earliestOf(eventTimes[stage], event.created_at);
  }
  const quoteSentFallback =
    priceStatus === 'SENT' || priceStatus === 'ACCEPTED' ? enquiry.quoted_at : null;

  const timestamps = {
    REQUEST_RECEIVED: earliestOf(enquiry.created_at, eventTimes.REQUEST_RECEIVED),
    UNDER_REVIEW: earliestOf(eventTimes.UNDER_REVIEW),
    QUOTE_PREPARED: earliestOf(enquiry.quoted_at, eventTimes.QUOTE_PREPARED),
    QUOTE_SENT: earliestOf(eventTimes.QUOTE_SENT, quoteSentFallback),
    CUSTOMER_ACCEPTED: earliestOf(enquiry.accepted_at, eventTimes.CUSTOMER_ACCEPTED),
    CONFIRMED: earliestOf(enquiry.confirmed_at, eventTimes.CONFIRMED),
    VEHICLE_ASSIGNED: earliestOf(
      enquiry.vehicle_assigned_at,
      enquiry.driver_assigned_at,
      eventTimes.VEHICLE_ASSIGNED
    ),
    IN_TRANSIT: earliestOf(enquiry.started_at, eventTimes.IN_TRANSIT),
    DELIVERED: earliestOf(enquiry.completed_at, eventTimes.DELIVERED),
  };

  const driver = enquiry.assignedDriver || null;
  const vehicleNumber =
    enquiry.assigned_vehicle_number || enquiry.assignedVehicle?.vehicle_number || null;
  const driverName = enquiry.assigned_driver_name || driver?.driver_name || null;
  const driverPhone = driver?.mobile || null;
  const assigned = Boolean(vehicleNumber || driverName || enquiry.assigned_vehicle_id || enquiry.assigned_driver_id);

  const amount =
    enquiry.final_quoted_price ??
    enquiry.estimated_price_max ??
    enquiry.estimated_price_min ??
    null;

  const numericId = Number(enquiry.enquiry_id);
  let headline = HEADLINES[currentStage];
  if (currentStage === 'REQUEST_RECEIVED') headline = HEADLINES.REQUEST_RECEIVED;

  // Single-ID: reference_code is canonical; enquiry_number is its legacy mirror.
  const canonicalCode =
    enquiry.reference_code || enquiry.enquiry_number || buildEnquiryNumber(numericId, enquiry.created_at);
  return {
    requestCode: canonicalCode,
    referenceCode: canonicalCode,
    requestId: canonicalCode,
    enquiryId: canonicalCode,
    bookingId: canonicalCode,
    numericId,
    isBooked: isBookedStage(currentStage),
    isConfirmedBooking: isBookedStage(currentStage),
    lifecyclePhase: lifecyclePhaseForStage(currentStage),
    currentStage,
    statusHeadline: headline,
    customerName: maskCustomerName(enquiry.customer_name),
    customerPhoneMasked: maskCustomerPhone(enquiry.customer_mobile),
    route: {
      pickupLabel: cleanAddressLabel(enquiry.pickup_address || enquiry.pickup_location),
      dropLabel: cleanAddressLabel(enquiry.drop_address || enquiry.drop_location),
      distanceKm: enquiry.distance_km != null ? Number(enquiry.distance_km) : null,
      pickupDate: toIso(enquiry.pickup_date),
      pickupTime: enquiry.pickup_time || null,
      pickupLat: enquiry.pickup_latitude ?? null,
      pickupLng: enquiry.pickup_longitude ?? null,
      dropLat: enquiry.drop_latitude ?? null,
      dropLng: enquiry.drop_longitude ?? null,
    },
    shipment: {
      vehicleType: enquiry.assigned_vehicle_type || enquiry.requested_vehicle_name || '',
      materialGoods: enquiry.material || enquiry.goods_category || '',
      approxWeight:
        enquiry.weight != null
          ? `${enquiry.weight} ${enquiry.quantity_unit || enquiry.weight_unit || 'kg'}`.trim()
          : enquiry.quantity != null
            ? `${enquiry.quantity} ${enquiry.quantity_unit || ''}`.trim()
            : '',
    },
    quote: {
      status: quoteStatusMap[priceStatus] || 'PENDING',
      amountInr: amount != null ? Number(amount) : null,
    },
    vehicleAndDriver: {
      assigned,
      vehicleType: enquiry.assigned_vehicle_type || enquiry.requested_vehicle_name || '',
      vehicleNumber,
      driverName,
      driverPhone,
    },
    timeline: buildTimeline(currentStage, timestamps),
    updatedAt: toIso(enquiry.updated_at),
  };
}

function buildV1Dto(row) {
  const currentStage = V1_STAGE_MAP[row.status] || 'REQUEST_RECEIVED';
  const timestamps = { REQUEST_RECEIVED: row.createdAt };
  for (const event of row.timelineEvents || []) {
    const stage = V1_STAGE_MAP[event.stage] || (STAGES.includes(event.stage) ? event.stage : null);
    if (!stage) continue;
    timestamps[stage] = earliestOf(timestamps[stage], event.occurredAt);
  }
  if (currentStage === 'UNDER_REVIEW' && !timestamps.UNDER_REVIEW) {
    timestamps.UNDER_REVIEW = earliestOf(
      (row.timelineEvents || []).find((e) => e.stage === 'SEARCHING_VEHICLE' || e.stage === 'UNDER_REVIEW')
        ?.occurredAt
    );
  }

  const referenceCode = row.referenceCode || row.requestCode;
  const suffix = String(referenceCode || '').replace(/^BTB-/, '');
  const numericId = /^\d+$/.test(suffix) ? Number(suffix) : null;
  const assigned = Boolean(row.assignedVehicleNumber || row.assignedDriverName);
  const confirmed = row.isConfirmedBooking === true || row.isBooked === true || isBookedStage(currentStage);

  return {
    requestCode: referenceCode,
    referenceCode,
    requestId: referenceCode,
    enquiryId: referenceCode,
    bookingId: referenceCode,
    numericId,
    isBooked: confirmed,
    isConfirmedBooking: confirmed,
    lifecyclePhase: lifecyclePhaseForStage(currentStage),
    currentStage,
    statusHeadline:
      row.status === 'SEARCHING_VEHICLE' || row.status === 'UNDER_REVIEW'
        ? HEADLINES.REQUEST_RECEIVED
        : HEADLINES[currentStage],
    customerName: maskCustomerName(row.customerName),
    customerPhoneMasked: maskCustomerPhone(row.customerPhone),
    route: {
      pickupLabel: cleanAddressLabel(row.pickupAddress),
      dropLabel: cleanAddressLabel(row.dropAddress),
      distanceKm: row.distanceKm != null ? Number(row.distanceKm) : null,
      pickupDate: toIso(row.pickupDate),
      pickupTime: row.pickupTime || null,
      pickupLat: row.pickupLat ?? null,
      pickupLng: row.pickupLng ?? null,
      dropLat: row.dropLat ?? null,
      dropLng: row.dropLng ?? null,
    },
    shipment: {
      vehicleType: row.vehicleType || '',
      materialGoods: row.materialGoods || '',
      approxWeight: row.approxWeight || '',
    },
    quote: (() => {
      const finalQuoteInr = row.finalQuoteInr ?? 0;
      const hasItemized = finalQuoteInr > 0 || Boolean(row.quoteSentAt);
      const status =
        row.status === 'QUOTE_REJECTED'
          ? 'REJECTED'
          : row.quoteAcceptedAt || isBookedStage(currentStage)
            ? 'ACCEPTED'
            : row.quotedAmountInr != null || hasItemized
              ? 'SENT'
              : 'PENDING';
      // Structured quotation object (from the Quotation Builder).
      const structuredQuote = row.rateType ? {
        rateType: row.rateType,
        unitRateInr: row.unitRateInr != null ? Number(row.unitRateInr) : null,
        gstType: row.gstType || null,
        gstRatePercent: row.gstRatePercent != null ? Number(row.gstRatePercent) : null,
        gstOnFreightInr: row.gstOnFreightInr != null ? Number(row.gstOnFreightInr) : null,
        quotationValidityDays: row.quotationValidityDays || 15,
        quoteValidUntil: toIso(row.quoteValidUntil),
        preparedByName: row.preparedByName || null,
        paymentScheduleType: row.paymentScheduleType || null,
        paymentMilestones: row.paymentMilestones || [],
        additionalChargeItems: row.additionalChargeItems || [],
        additionalChargesTaxInr: row.additionalChargesTaxInr != null ? Number(row.additionalChargesTaxInr) : null,
        totalBillingAmountInr: row.totalBillingAmountInr != null ? Number(row.totalBillingAmountInr) : null,
      } : null;
      return {
        status,
        amountInr: finalQuoteInr > 0 ? Number(finalQuoteInr) : row.quotedAmountInr != null ? Number(row.quotedAmountInr) : null,
        itemized: hasItemized
          ? {
              baseFreightInr: row.baseFreightInr ?? 0,
              waitingDays: row.waitingDays ?? 0,
              waitingRatePerDayInr: row.waitingRatePerDayInr ?? 100,
              waitingChargeInr: row.waitingChargeInr ?? 0,
              additionalChargeInr: row.additionalChargeInr ?? 0,
              additionalChargeNote: row.additionalChargeNote || null,
              finalQuoteInr,
            }
          : null,
        structuredQuote,
        quoteSentAt: toIso(row.quoteSentAt),
        quoteAcceptedAt: toIso(row.quoteAcceptedAt),
        rejectedReason: row.quoteRejectedReason || null,
      };
    })(),
    vehicleAndDriver: {
      assigned,
      reserved: row.status === 'QUOTE_SENT',
      vehicleType: row.assignedVehicle?.vehicle_type || row.vehicleType || '',
      vehicleName: row.assignedVehicle?.vehicle_name || null,
      vehicleNumber: row.assignedVehicleNumber || null,
      driverName: row.assignedDriverName || null,
      driverPhone: row.assignedDriverPhone || null,
    },
    rawStatus: row.status,
    timeline: buildTimeline(currentStage, timestamps),
    updatedAt: toIso(row.updatedAt),
  };
}

function mapBookingStage(booking) {
  const status = String(booking.status || 'pending').toLowerCase();
  if (status.includes('cancel')) return 'CANCELLED';
  if (status.includes('deliver') || status.includes('complet')) return 'DELIVERED';
  if (
    status.includes('transit') ||
    status.includes('picked') ||
    status.includes('progress') ||
    status.includes('started') ||
    status.includes('dispatch')
  ) {
    return 'IN_TRANSIT';
  }
  if (booking.vehicle_id || booking.driver_id || status.includes('assign')) {
    return 'VEHICLE_ASSIGNED';
  }
  if (status.includes('confirm')) return 'CONFIRMED';
  return 'UNDER_REVIEW';
}

function buildBookingDto(booking, linkedEnquiry) {
  if (linkedEnquiry) return buildLegacyDto(linkedEnquiry);
  const currentStage = mapBookingStage(booking);
  const quoteStatusMap = { SENT: 'SENT', ACCEPTED: 'ACCEPTED', QUOTED: 'PREPARED', PREPARED: 'PREPARED' };
  const timestamps = {
    REQUEST_RECEIVED: booking.created_at,
    CONFIRMED: booking.confirmed_at,
    VEHICLE_ASSIGNED: booking.driver_assigned_at,
    IN_TRANSIT: booking.pickup_completed_at,
    DELIVERED: booking.delivered_at,
  };
  const assigned = Boolean(booking.truck_number_snapshot || booking.driver_name_snapshot);
  // Single-ID: a booking's reference_code is copied verbatim from its enquiry
  // at conversion time, so it stays canonical even without a linked enquiry.
  const canonicalCode = booking.reference_code || booking.booking_number;
  return {
    requestCode: canonicalCode,
    referenceCode: canonicalCode,
    requestId: canonicalCode,
    enquiryId: canonicalCode,
    bookingId: canonicalCode,
    numericId: Number(booking.booking_id),
    isBooked: isBookedStage(currentStage),
    isConfirmedBooking: isBookedStage(currentStage),
    lifecyclePhase: lifecyclePhaseForStage(currentStage),
    currentStage,
    statusHeadline: HEADLINES[currentStage],
    customerName: maskCustomerName(booking.customer_name || ''),
    customerPhoneMasked: maskCustomerPhone(booking.mobile_snapshot || ''),
    route: {
      pickupLabel: cleanAddressLabel(booking.pickup_address || booking.pickup_location),
      dropLabel: cleanAddressLabel(booking.drop_address || booking.drop_location),
      distanceKm: booking.estimated_distance_km != null ? Number(booking.estimated_distance_km) : null,
      pickupDate: toIso(booking.pickup_date),
      pickupTime: booking.pickup_time || null,
      pickupLat: null,
      pickupLng: null,
      dropLat: null,
      dropLng: null,
    },
    shipment: {
      vehicleType: booking.vehicle_type_required || '',
      materialGoods: booking.goods_description || booking.goods_type || '',
      approxWeight: booking.goods_weight_kg != null ? `${booking.goods_weight_kg} kg` : '',
    },
    quote: {
      status: quoteStatusMap[String(booking.quote_status || '').toUpperCase()] || 'PENDING',
      amountInr: booking.final_price ?? booking.estimated_price ?? null,
    },
    vehicleAndDriver: {
      assigned,
      vehicleType: booking.vehicle_type_required || '',
      vehicleNumber: booking.truck_number_snapshot || null,
      driverName: booking.driver_name_snapshot || null,
      driverPhone: booking.mobile_snapshot || null,
    },
    timeline: buildTimeline(currentStage, timestamps),
    updatedAt: toIso(booking.updated_at),
  };
}

/**
 * Attach the live fare negotiation (offer + three matched partners) to any
 * public tracking DTO. This is what makes the 8-second poll update the Price
 * Meter and the nearby-vehicle cards without a second round-trip.
 *
 * Failure isolation: matching is a best-effort enrichment. A fleet table that
 * does not exist yet, a cold cache or a slow DB must never turn tracking into a
 * 500 — the DTO still carries the deterministic route/timeline payload.
 */
async function attachOfferAndMatching(dto, context, client) {
  if (!dto) return dto;
  const vehicleType =
    context.vehicleType || dto.shipment?.vehicleType || dto.vehicleAndDriver?.vehicleType || 'Truck';
  const distanceKm = context.distanceKm ?? dto.route?.distanceKm ?? null;
  const locked = Boolean(dto.isConfirmedBooking) || dto.currentStage === 'CANCELLED';

  dto.offer = PriceMeterService.buildOfferState({
    customerOfferInr: context.customerOfferInr,
    quotedAmountInr: context.quotedAmountInr,
    distanceKm,
    vehicleType,
    offerUpdatedAt: context.offerUpdatedAt,
  });

  if (locked) {
    dto.matching = {
      vehicleType,
      candidates: [],
      updatedAt: new Date().toISOString(),
      locked: true,
    };
    return dto;
  }

  try {
    dto.matching = await VehicleMatchingService.buildMatchingPayload(
      {
        referenceCode: context.referenceCode || dto.referenceCode,
        vehicleType,
        pickupLat: context.pickupLat ?? dto.route?.pickupLat ?? null,
        pickupLng: context.pickupLng ?? dto.route?.pickupLng ?? null,
        offerInr: dto.offer.effectiveOfferInr,
        quotedAmountInr: context.quotedAmountInr,
        distanceKm,
      },
      { prisma: client }
    );
  } catch (err) {
    logger.warn({ err: err.message }, '[public-track] matching enrichment degraded');
    dto.matching = {
      vehicleType,
      candidates: [],
      updatedAt: new Date().toISOString(),
      locked: false,
    };
  }
  return dto;
}

/**
 * Resolve an identifier to a TrackingResponseDTO, or null (→ 404 upstream).
 * All lookup mechanics (multi-format parsing, bookings-first cross-table
 * resolution, P2021 degradation) live in TrackingRepository.findByIdentifier;
 * this service only shapes the unified DTO. Because Request/Enquiry/Booking
 * IDs are the same reference_code, every builder below emits that one code
 * as requestId = enquiryId = bookingId.
 */
async function getPublicTracking(rawIdentifier, client = defaultPrisma) {
  const found = await TrackingRepository.findByIdentifier(client, rawIdentifier);
  if (!found) return null;

  // The repository's booking include already carries driver/vehicle
  // relations; fold them into the snapshot fields the DTO builder reads.
  if (found.source === 'booking') {
    const { booking } = found;
    const dto = buildBookingDto(
      {
        ...booking,
        truck_number_snapshot:
          booking.truck_number_snapshot || booking.vehicle?.vehicle_number || booking.enquiry?.assigned_vehicle_number || null,
        driver_name_snapshot:
          booking.driver_name_snapshot || booking.driver?.driver_name || booking.enquiry?.assigned_driver_name || null,
        mobile_snapshot: booking.mobile_snapshot || booking.driver?.mobile || null,
      },
      found.enquiry
    );
    return attachOfferAndMatching(dto, { referenceCode: dto.referenceCode }, client);
  }
  if (found.source === 'transportRequest') {
    const row = found.row;
    const dto = buildV1Dto(row);
    return attachOfferAndMatching(
      dto,
      {
        referenceCode: row.referenceCode,
        vehicleType: row.vehicleType,
        pickupLat: row.pickupLat,
        pickupLng: row.pickupLng,
        distanceKm: row.distanceKm,
        customerOfferInr: row.customerOfferInr,
        offerUpdatedAt: row.offerUpdatedAt,
        quotedAmountInr: row.quotedAmountInr,
      },
      client
    );
  }
  const enquiry = found.enquiry;
  const dto = buildLegacyDto(enquiry);
  return attachOfferAndMatching(
    dto,
    {
      referenceCode: dto.referenceCode,
      vehicleType: enquiry.assigned_vehicle_type || enquiry.requested_vehicle_name || 'Truck',
      pickupLat: enquiry.pickup_latitude,
      pickupLng: enquiry.pickup_longitude,
      distanceKm: enquiry.distance_km,
      customerOfferInr: enquiry.customer_offer_inr,
      offerUpdatedAt: enquiry.offer_updated_at,
      quotedAmountInr: enquiry.final_quoted_price,
    },
    client
  );
}

module.exports = {
  STAGES,
  HEADLINES,
  normalizeIdentifier,
  maskCustomerName,
  maskCustomerPhone,
  cleanAddressLabel,
  lifecyclePhaseForStage,
  parseIdentifier: TrackingRepository.parseIdentifier,
  mapLegacyStage: (s) => LEGACY_STAGE_MAP[s] || null,
  buildTimeline,
  buildLegacyDto,
  buildV1Dto,
  buildBookingDto,
  getPublicTracking,
};
