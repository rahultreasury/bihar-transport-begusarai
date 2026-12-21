/**
 * Zod validation for booking list query parameters.
 *
 * All query parameters are validated and coerced BEFORE they reach the
 * repository. This guarantees that Prisma only ever receives well-typed,
 * sanitized values — preventing invalid SQL / NaN / type errors that can
 * cause HTTP 500s.
 */

const { z } = require('zod');

// Allowed booking statuses (must match the Booking schema's status values).
const BOOKING_STATUSES = [
  'pending',
  'confirmed',
  'driver_assigned',
  'pickup_completed',
  'in_transit',
  'delivered',
  'cancelled',
  'completed',
];

// Allowed quote_status values.
// The Prisma schema declares a `QuoteStatus` enum, but `Booking.quote_status`
// is persisted as a nullable String with a "PENDING" default, so the accepted
// values are validated here against that enum's members. The admin ENQUIRY
// queue filters Bookings by this column, so it must be a real, validated
// filter rather than a client-side guess.
const QUOTE_STATUSES = [
  'PENDING',
  'PREPARING',
  'DRIVER_RESERVED',
  'VEHICLE_RESERVED',
  'SENT',
  'QUOTE_SENT',
  'WAITING_CUSTOMER_APPROVAL',
  'ACCEPTED',
  'REJECTED',
  'EXPIRED',
  // 'ACTIONABLE' is not a stored value — it is the UI-facing alias the admin
  // ENQUIRY queue uses to request every status that still needs admin action.
  // BookingRepository.listBookings expands it into the concrete statuses.
  'ACTIONABLE',
];

// Allowed sort fields (must be columns that exist on the Booking model).
const SORTABLE_FIELDS = ['created_at', 'pickup_date', 'final_price', 'status', 'booking_reference', 'booking_number'];
const LIFECYCLE_STAGES = [
  'ALL',
  'ENQUIRY',
  'QUOTATION',
  'ORDER_CONFIRMED',
  'VEHICLE_HIRED',
  'LOADING',
  'DISPATCH',
  'TRANSIT',
  'DELIVERY',
  'POD',
  'COMPLETED',
  'POD_PENDING',
  'DELIVERED',
  'DATA_ATTENTION',
];

// Strict positive-integer parsing for pagination. Only plain base-10 digits
// (or an actual integer number) are accepted — arrays, decimals, scientific
// notation, hex, booleans and negative values are rejected instead of being
// silently coerced by Number().
const strictPositiveInt = (max) =>
  z.preprocess((value) => {
    if (typeof value === 'number') return value;
    if (typeof value === 'string') {
      const trimmed = value.trim();
      if (!/^[0-9]+$/.test(trimmed)) return NaN;
      return Number(trimmed);
    }
    return NaN;
  }, z.number().int().min(1).max(max));

const bookingQuerySchema = z.object({
  page: strictPositiveInt(100000).default(1),
  limit: strictPositiveInt(100).default(20),
  status: z.string().optional().default(''),
  search: z.string().trim().max(200).optional().default(''),
  goods_type: z.string().trim().max(100).optional().default(''),
  pickup_city: z.string().trim().max(100).optional().default(''),
  drop_city: z.string().trim().max(100).optional().default(''),
  date_from: z.string().trim().max(32).optional().default(''),
  date_to: z.string().trim().max(32).optional().default(''),
  price_min: z.coerce.number().nonnegative().optional().default(''),
  price_max: z.coerce.number().nonnegative().optional().default(''),
  sort_by: z.string().optional().default('created_at'),
  sort_order: z.enum(['asc', 'desc']).optional().default('desc'),
  driver_id: z.coerce.number().int().positive().optional().default(''),
  vehicle_id: z.coerce.number().int().positive().optional().default(''),
  archived: z.string().optional().default(''),
  // Admin ENQUIRY queue filter. Comma-separated so a single request can ask for
  // every actionable state (e.g. ?quote_status=PENDING,PREPARING).
  quote_status: z.string().optional().default(''),
  stage: z.string().optional().default(''),
  // Fleet assignment state: '' (all) | 'assigned' | 'unassigned'.
  assignment: z.enum(['', 'assigned', 'unassigned']).optional().default(''),
  // KPI card filter: 'total' | 'active' | 'vehiclePending' | 'inTransit' | 'delivered' | 'podPending' | 'completed' | 'outstanding' | 'commission'
  cardFilter: z.string().optional().default(''),
}).refine((data) => {
  // Validate quote_status against the allowed set, if provided.
  if (data.quote_status) {
    const requested = String(data.quote_status)
      .split(',')
      .map((v) => v.trim().toUpperCase())
      .filter(Boolean);
    if (requested.length === 0 || requested.some((v) => !QUOTE_STATUSES.includes(v))) {
      return false;
    }
  }
  return true;
}, { message: 'invalid quote_status', path: ['quote_status'] })
.refine((data) => {
  // Validate status against allowed set, if provided.
  if (data.status && !BOOKING_STATUSES.includes(data.status)) {
    return false;
  }
  return true;
}, { message: 'invalid status', path: ['status'] })
.refine((data) => {
  // Validate sort_by against allowed set.
  if (data.sort_by && !SORTABLE_FIELDS.includes(data.sort_by)) {
    return false;
  }
  return true;
}, { message: 'invalid sort_by', path: ['sort_by'] })
.refine((data) => {
  // Validate stage against allowed set.
  if (data.stage && data.stage !== 'ALL') {
    const stageKey = String(data.stage).toUpperCase();
    if (!LIFECYCLE_STAGES.includes(stageKey) && !['POD_PENDING', 'DELIVERED'].includes(stageKey)) {
      return false;
    }
  }
  return true;
}, { message: 'invalid stage', path: ['stage'] })
.refine((data) => {
  // Validate cardFilter against allowed set, if provided.
  if (data.cardFilter && !['total', 'active', 'vehiclePending', 'inTransit', 'delivered', 'podPending', 'completed', 'outstanding', 'commission'].includes(data.cardFilter)) {
    return false;
  }
  return true;
}, { message: 'invalid cardFilter', path: ['cardFilter'] })
.refine((data) => {
  // price_min <= price_max when both present.
  if (data.price_min !== '' && data.price_max !== '' && data.price_min > data.price_max) {
    return false;
  }
  return true;
}, { message: 'price_min must be <= price_max', path: ['price_min'] })
.refine((data) => {
  // Date filters are optional YYYY-MM-DD calendar dates. Rejecting malformed
  // values here keeps them from reaching the query layer as arbitrary strings.
  const dateRe = /^\d{4}-\d{2}-\d{2}$/;
  const isValid = (value) => {
    if (!value) return true;
    if (!dateRe.test(value)) return false;
    const [y, m, d] = value.split('-').map(Number);
    if (y < 1900 || y > 2200) return false;
    const dt = new Date(Date.UTC(y, m - 1, d));
    return (
      dt.getUTCFullYear() === y &&
      dt.getUTCMonth() === m - 1 &&
      dt.getUTCDate() === d
    );
  };
  if (!isValid(data.date_from)) return false;
  if (!isValid(data.date_to)) return false;
  if (data.date_from && data.date_to && data.date_from > data.date_to) return false;
  return true;
}, { message: 'date_from/date_to must be valid YYYY-MM-DD dates with date_from <= date_to', path: ['date_from'] });

/**
 * Parse and validate booking query params.
 * @param {Record<string, unknown>} query - Express req.query
 * @returns {{data: object, error?: {message: string, details: Array}}} 
 */
function parseBookingQuery(query = {}) {
  const result = bookingQuerySchema.safeParse(query);
  if (result.success) {
    return { data: result.data };
  }
  return {
    error: {
      message: 'Invalid booking query parameters',
      details: result.error.issues.map((i) => ({
        field: i.path.join('.'),
        message: i.message,
      })),
    },
  };
}

module.exports = {
  parseBookingQuery,
  bookingQuerySchema,
  BOOKING_STATUSES,
  QUOTE_STATUSES,
  SORTABLE_FIELDS,
};
