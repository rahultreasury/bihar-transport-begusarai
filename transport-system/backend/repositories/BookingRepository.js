/**
 * BookingRepository
 * Database-only repository for interacting with the `bookings` table.
 *
 * Uses Prisma Client for all database operations.
 * Accepts an optional Prisma transaction client (`tx`) for interactive transactions.
 */

const { prisma } = require('../config/prisma');
const { NotFoundError } = require('../utils/AppError');
const {
  TransactionDirection,
  FinancialTransactionType,
  PaymentStatus,
} = require('../utils/prismaEnums');
const { flattenBooking, flattenBookingAdminDetail, flattenBookingForDriver } = require('../utils/BookingMapper');

/**
 * Quote lifecycle values accepted by the `bookings.quote_status` column.
 *
 * `Booking.quote_status` is a nullable String (default "PENDING") rather than
 * the Prisma `QuoteStatus` enum, so the write side of the codebase has always
 * used these string literals. The list is kept in one place so the admin
 * ENQUIRY queue filters on exactly the values the services actually persist.
 */
const QUOTE_STATUS_VALUES = [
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
];

/**
 * Statuses that still need an admin to act. `ACTIONABLE` is a UI-facing alias
 * that the admin ENQUIRY queue can request instead of listing them all. It
 * deliberately excludes terminal/closed states so "Awaiting Quote" never shows
 * a customer who already accepted or rejected.
 */
/**
 * Free-text predicate shared by the admin booking list and its lifecycle
 * counts. Keeping both queries on the same predicate prevents the tab counts
 * from disagreeing with the rows visible under a search.
 *
 * @param {string} term
 * @returns {Object[]} Prisma OR conditions
 */
function bookingSearchConditions(term) {
  const contains = { contains: String(term).trim(), mode: 'insensitive' };
  return [
    { booking_number: contains },
    { booking_reference: contains },
    { pickup_city: contains },
    { pickup_location: contains },
    { drop_city: contains },
    { drop_location: contains },
    { goods_description: contains },
    { goods_type: contains },
    { vehicle_type_required: contains },
    { driver_name_snapshot: contains },
    { truck_number_snapshot: contains },
    {
      user: {
        is: {
          OR: [
            { first_name: contains },
            { last_name: contains },
            { phone: { contains: String(term) } },
          ],
        },
      },
    },
  ];
}

const ACTIONABLE_QUOTE_STATUSES = [
  'PENDING',
  'PREPARING',
  'DRIVER_RESERVED',
  'VEHICLE_RESERVED',
  'WAITING_CUSTOMER_APPROVAL',
];

/**
 * Strict positive integer coercion for optional id filters. Invalid values
 * are ignored rather than forwarded to Prisma as NaN (which throws).
 * @param {*} value
 * @returns {number|null}
 */
function strictPositiveIntOrNull(value) {
  if (value === null || value === undefined || value === '') return null;
  if (typeof value === 'number') {
    return Number.isSafeInteger(value) && value > 0 ? value : null;
  }
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!/^[0-9]+$/.test(trimmed)) return null;
  const n = Number(trimmed);
  return Number.isSafeInteger(n) && n > 0 ? n : null;
}

/**
 * Finite non-negative number for optional price bounds (null when invalid).
 * @param {*} value
 * @returns {number|null}
 */
function finitePriceOrNull(value) {
  if (value === null || value === undefined || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

/**
 * Shared Prisma `include` shape for fetching a booking with its relations.
 */
const CARD_FILTER_STAGE_MAP = {
  total: 'ALL',
  active: 'ACTIVE_TRIPS',
  vehiclePending: 'VEHICLE_HIRED',
  inTransit: 'IN_TRANSIT',
  delivered: 'DELIVERY',
  podPending: 'POD',
  completed: 'COMPLETED',
  // outstanding, commission are handled specially in listBookings
};

const BookingInclude = {
  user: {
    select: {
      first_name: true,
      last_name: true,
      email: true,
      phone: true,
      address: true,
    },
  },
  driver: {
    select: {
      driver_id: true,
      user_id: true,
      driver_name: true,
      mobile: true,
      license_number: true,
      rating: true,
      total_deliveries: true,
      profile_image: true,
      user: {
        select: {
          first_name: true,
          last_name: true,
          phone: true,
        },
      },
    },
  },
  vehicle: {
    select: {
      vehicle_id: true,
      vehicle_number: true,
      vehicle_name: true,
      vehicle_type: true,
      capacity_kg: true,
      capacity_volume: true,
      vehicle_make: true,
      vehicle_model: true,
      current_status: true,
    },
  },
  // Offline / walk-in client linked to the booking (when there is no User row).
  // Bookings created through Manual Order only carry client_id, so without this
  // relation the admin list showed "Not linked" even though a real customer
  // existed on the Client master.
  client: {
    select: {
      client_id: true,
      client_code: true,
      company_name: true,
      contact_person: true,
      phone: true,
      email: true,
      address: true,
      city: true,
      state: true,
    },
  },
  partner: {
    select: {
      partner_id: true,
      partner_code: true,
      partner_name: true,
      owner_name: true,
      mobile: true,
    },
  },
  vehicleOwner: {
    select: {
      owner_id: true,
      owner_code: true,
      owner_name: true,
      company_name: true,
      mobile: true,
    },
  },
  delivery: {
    select: {
      current_status: true,
      status_description: true,
      estimated_pickup_time: true,
      estimated_delivery_time: true,
      actual_pickup_time: true,
      actual_delivery_time: true,
      delivery_otp: true,
      otp_verified: true,
      recipient_name: true,
      delivery_notes: true,
    },
  },
  // Latest linked Trip, hydrated with the operational Vehicle / Driver / Owner
  // relations. Previously this selected ids only, so the order list could not
  // show the real vehicle plate or driver and fell back to "—". The relations
  // are read-only and additive — no Prisma schema change is required.
  trips: {
    orderBy: { trip_id: 'desc' },
    take: 1,
    select: {
      trip_id: true,
      trip_number: true,
      status: true,
      driver_id: true,
      vehicle_id: true,
      transport_owner_id: true,
      pickup_location: true,
      pickup_city: true,
      drop_location: true,
      drop_city: true,
      distance_km: true,
      freight_amount: true,
      trip_date: true,
      expected_delivery_date: true,
      trip_delivered_date: true,
      dispatched_at: true,
      loading_completed_at: true,
      completed_at: true,
      cancelled_at: true,
      pod_required: true,
      documents_required: true,
      created_at: true,
      updated_at: true,
      vehicle: {
        select: {
          vehicle_id: true,
          vehicle_number: true,
          vehicle_name: true,
          vehicle_type: true,
          capacity_kg: true,
          current_status: true,
        },
      },
      driver: {
        select: {
          driver_id: true,
          driver_name: true,
          mobile: true,
          license_number: true,
          rating: true,
          total_deliveries: true,
          user: {
            select: {
              first_name: true,
              last_name: true,
              phone: true,
            },
          },
        },
      },
      transportOwner: {
        select: {
          owner_id: true,
          owner_code: true,
          owner_name: true,
          company_name: true,
          mobile: true,
        },
      },
    },
  },
};

class BookingRepository {
  /**
   * Create a new booking row.
   *
   * Canonical booking-number logic:
   *   - The booking_number (BTB-{serial}, e.g. BTB-2507) is DERIVED from the
   *     DB primary key (booking_id) by BookingNumberService. It is the single canonical
   *     customer/admin-facing identifier. It is NEVER random and NEVER
   *     generated in the frontend.
   *   - booking_reference is kept as a legacy/backward-compatible alias. For
   *     new bookings it mirrors booking_number so tracking/email/WhatsApp
   *     links continue to work uniformly.
   *
   * @param {Object} data
   * @param {string=} tx - Prisma transaction client
   * @returns {Promise<{booking_id: number}>}
   */
  async create(data, tx = null) {
    const client = tx || prisma;
    // booking_number is required by the schema but the canonical BTB-{serial}
    // is derived from the auto-increment PK after creation. Generate a temporary
    // unique placeholder here; BookingService.createBooking updates it atomically.
    const tempBookingNumber = data.booking_number || `TEMP-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const booking = await client.booking.create({
      data: {
        booking_reference: data.booking_reference || tempBookingNumber,
        booking_number: tempBookingNumber,
        // Prisma's checked create input (selected because `user` is connected
        // below) rejects scalar FK columns such as `client_id`; link every
        // optional FK through its relation instead.
        client: data.client_id != null ? { connect: { client_id: Number(data.client_id) } } : undefined,
        partner: data.partner_id != null ? { connect: { partner_id: Number(data.partner_id) } } : undefined,
        vehicleOwner:
          data.vehicle_owner_id != null
            ? { connect: { owner_id: Number(data.vehicle_owner_id) } }
            : undefined,
        confirmed_at: data.confirmed_at || null,
        user: {
          connect: {
            user_id: data.user_id,
          },
        },
        driver: data.driver_id ? { connect: { driver_id: data.driver_id } } : undefined,
        vehicle: data.vehicle_id ? { connect: { vehicle_id: data.vehicle_id } } : undefined,
        pickup_location: data.pickup_location,
        pickup_address: data.pickup_address || null,
        pickup_city: data.pickup_city,
        pickup_state: data.pickup_state || 'Bihar',
        pickup_pincode: data.pickup_pincode || null,
        pickup_date: data.pickup_date,
        pickup_time: data.pickup_time,
        drop_location: data.drop_location,
        drop_address: data.drop_address || null,
        drop_city: data.drop_city,
        drop_state: data.drop_state || 'Bihar',
        drop_pincode: data.drop_pincode || null,
        goods_description: data.goods_description,
        goods_type: data.goods_type || null,
        goods_weight_kg: data.goods_weight_kg != null ? Number(data.goods_weight_kg) : null,
        goods_volume: data.goods_volume != null ? Number(data.goods_volume) : null,
        number_of_items: data.number_of_items != null ? Number(data.number_of_items) : 1,
        fragile: data.fragile == null ? false : Boolean(data.fragile),
        quantity_unit: data.quantity_unit || null,
        weight_unit: data.weight_unit || null,
        special_instructions: data.special_instructions || null,
        vehicle_type_required: data.vehicle_type_required,
        estimated_distance_km: data.estimated_distance_km != null ? Number(data.estimated_distance_km) : null,
        estimated_price: data.estimated_price != null ? Number(data.estimated_price) : null,
        final_price: data.final_price != null ? Number(data.final_price) : null,
        status: data.status || 'pending',
        quote_status: data.quote_status || 'PENDING',
        confirmation_source: data.confirmation_source || null,
        quote_remarks: data.quote_remarks != null ? data.quote_remarks : null,
        quote_sent_at: data.quote_sent_at || null,
        quote_accepted_at: data.quote_accepted_at || null,
        idempotency_key: data.idempotency_key || null,
      },
    });
    return { booking_id: booking.booking_id };
  }

  /**
   * Load the COMMITTED booking plus the minimum customer data the owner
   * booking-notification email needs.
   *
   * Exists so the notification never has to re-derive what the customer typed
   * at intake, and never has to read from a transaction client (a row that is
   * only visible inside an open transaction must never be emailed).
   *
   * The select is intentionally narrow: no driver/partner/vehicle contact
   * details are read here, so a notification can never leak a driver's mobile.
   *
   * @param {number} bookingId
   * @returns {Promise<Object|null>}
   */
  async findNotificationContext(bookingId) {
    const id = Number(bookingId);
    if (!Number.isInteger(id)) return null;

    return await prisma.booking.findUnique({
      where: { booking_id: id },
      select: {
        booking_id: true,
        booking_number: true,
        booking_reference: true,
        pickup_location: true,
        drop_location: true,
        pickup_date: true,
        pickup_time: true,
        goods_description: true,
        goods_type: true,
        vehicle_type_required: true,
        estimated_distance_km: true,
        estimated_price: true,
        final_price: true,
        status: true,
        quote_status: true,
        mobile_snapshot: true,
        user: {
          select: {
            first_name: true,
            last_name: true,
            phone: true,
          },
        },
      },
    });
  }

  /**
   * Get a booking by numeric primary key.
   * @param {number} bookingId
   * @param {string=} tx - Prisma transaction client
   * @returns {Promise<Object|null>}
   */
  async findById(bookingId, tx = null) {
    const client = tx || prisma;
    return await client.booking.findUnique({
      where: { booking_id: bookingId },
    });
  }

  /**
   * Get a booking by booking_reference.
   * @param {string} bookingReference
   * @param {string=} tx - Prisma transaction client
   * @returns {Promise<Object|null>}
   */
  async findByReference(bookingReference, tx = null) {
    const client = tx || prisma;
    return await client.booking.findUnique({
      where: { booking_reference: bookingReference },
    });
  }

  /**
   * Get a booking by its lifecycle reference code (BTB-{serial}), canonical
   * booking_number, or legacy booking_reference alias. This is the single
   * lookup used by admin read-only detail / assign pages and public tracking.
   *
   * Accepts "BTB-2507", "btb-2507", "#BTB-2507" and the bare serial "2507".
   *
   * @param {string} identifier - lifecycle reference, canonical number or alias
   * @returns {Promise<Object|null>} booking with full relations
   */
  async findByIdentifier(identifier) {
    if (!identifier || typeof identifier !== 'string') return null;
    const raw = String(identifier).trim().replace(/^#+/, '').trim();
    if (!raw) return null;
    const value = /^\d+$/.test(raw) ? `BTB-${raw}` : raw.toUpperCase();
    return await prisma.booking.findFirst({
      where: {
        OR: [
          { booking_number: value },
          { booking_reference: value },
          // Enquiry-origin bookings keep the enquiry's unified reference code.
          // It is the ID shown on the enquiry, the quotation and the booking,
          // so detail URLs must resolve it directly.
          { reference_code: value },
        ],
      },
      include: BookingInclude,
    });
  }

  /**
   * Update a booking row by id.
   * @param {number} bookingId
   * @param {Object} data - partial fields to update
   * @param {string=} tx - Prisma transaction client
   * @returns {Promise<{changes: number}>}
   */
  async update(bookingId, data, tx = null) {
    const client = tx || prisma;
    const input = data || {};
    const allowedFields = [
      'pickup_address',
      'drop_address',
      'pickup_city',
      'drop_city',
      'goods_description',
      'goods_type',
      'goods_weight_kg',
      'goods_volume',
      'number_of_items',
      'fragile',
      'special_instructions',
      'vehicle_type_required',
      'estimated_distance_km',
      'estimated_price',
      'final_price',
      'status',
      'quote_status',
      'confirmation_source',
      'quote_remarks',
      'quote_sent_at',
      'quote_accepted_at',
      'quote_rejected_at',
      'quote_valid_until',
      'confirmed_at',
      'driver_assigned_at',
      'pickup_completed_at',
      'delivered_at',
      'driver_id',
      'vehicle_id',
      'booking_reference',
      'booking_number',
      'reference_code',
      'enquiry_id',
      'driver_name_snapshot',
      'truck_number_snapshot',
      'partner_name_snapshot',
      'mobile_snapshot',
    ];

    const updateData = {};
    for (const key of allowedFields) {
      if (Object.prototype.hasOwnProperty.call(input, key)) {
        updateData[key] = input[key];
      }
    }

    if (Object.keys(updateData).length === 0) {
      throw new Error('BookingRepository.update: no allowed fields provided');
    }

    const result = await client.booking.update({
      where: { booking_id: bookingId },
      data: updateData,
    });
    return { changes: result ? 1 : 0 };
  }

  /**
   * Search bookings with optional filters.
   * @param {Object} filters
   * @returns {Promise<Object[]>}
   */
  async search(filters = {}) {
    const where = {};
    const filter = filters || {};

    if (filter.status) {
      where.status = filter.status;
    }
    if (filter.userId) {
      where.user_id = filter.userId;
    }
    if (filter.driverId) {
      where.driver_id = filter.driverId;
    }
    if (filter.bookingReference) {
      where.booking_reference = filter.bookingReference;
    }
    if (filter.pickupCity) {
      where.pickup_city = { contains: filter.pickupCity };
    }
    if (filter.dropCity) {
      where.drop_city = { contains: filter.dropCity };
    }
    if (filter.dateFrom || filter.dateTo) {
      where.pickup_date = {};
      if (filter.dateFrom) {
        where.pickup_date.gte = filter.dateFrom;
      }
      if (filter.dateTo) {
        where.pickup_date.lte = filter.dateTo;
      }
    }

    const maxLimit = 100;
    const limit = Math.min(Number(filter.limit ?? 50), maxLimit);
    const offset = Math.max(Number(filter.offset ?? 0), 0);

    return await prisma.booking.findMany({
      where,
      orderBy: { created_at: 'desc' },
      take: limit,
      skip: offset,
    });
  }

  /**
   * List bookings with pagination.
   * @param {number=} limit
   * @param {number=} offset
   * @returns {Promise<Object[]>}
   */
  async list(limit = 20, offset = 0) {
    return await prisma.booking.findMany({
      orderBy: { created_at: 'desc' },
      take: limit,
      skip: offset,
    });
  }

  /**
   * List bookings with filters, pagination, sorting, and full relation data.
   * @param {Object} filters - validated query params
   * @returns {Promise<{data: Object[], pagination: Object}>}
   */
  /**
   * Returns a Prisma where clause for a lifecycle category.
   * Maps directly to the dashboard card definitions and frontend resolveOrder logic.
   * Uses the authoritative Trip status when a Trip exists, otherwise falls back to Booking/Delivery.
   */
  getStageWhere(stageKey) {
    if (!stageKey || stageKey === 'ALL') return {};
    const key = String(stageKey).toUpperCase();

    if (key === 'ACTIVE_TRIPS') {
      // Active Trips: operational trips that are NOT completed or cancelled
      // Includes all operational stages: ASSIGNED, TO_LOADING_POINT, AT_LOADING_POINT, LOADED, DISPATCHED, IN_TRANSIT, DELIVERED
      // Also includes bookings that are in operational states (driver_assigned, pickup_completed, in_transit, delivered) but not completed/cancelled
      return {
        OR: [
          // Trip-side: all non-terminal operational stages
          { trips: { some: { status: { in: ['PENDING', 'ASSIGNED', 'TO_LOADING_POINT', 'AT_LOADING_POINT', 'LOADED', 'DISPATCHED', 'IN_TRANSIT', 'DELIVERED'] } } } },
          // Booking-side: operational states (for bookings without trips yet)
          { AND: [
            { quote_status: 'ACCEPTED' },
            { status: { in: ['driver_assigned', 'pickup_completed', 'in_transit', 'delivered'] } }
          ]}
        ]
      };
    } else if (key === 'ENQUIRY') {
      // Enquiry stage: quote not yet accepted, booking still pending
      return { quote_status: 'PENDING', status: 'pending' };
    } else if (key === 'QUOTATION') {
      // Quotation stage: quote prepared/sent/waiting, not yet accepted
      return {
        OR: [
          { quote_status: { in: ['PREPARING', 'DRIVER_RESERVED', 'VEHICLE_RESERVED', 'SENT', 'QUOTE_SENT', 'WAITING_CUSTOMER_APPROVAL', 'REJECTED', 'EXPIRED'] } },
          { AND: [{ quote_status: 'PENDING' }, { status: { not: 'pending' } }] }
        ]
      };
    } else if (key === 'ORDER_CONFIRMED') {
      // Order confirmed: quote accepted, booking confirmed, but no vehicle/driver assigned yet
      return {
        AND: [
          { quote_status: 'ACCEPTED' },
          { status: { in: ['confirmed', 'pending'] } },
          { OR: [
            { vehicle_id: null },
            { driver_id: null }
          ]}
        ]
      };
    } else if (key === 'VEHICLE_HIRED' || key === 'VEHICLE_PENDING') {
      // Vehicle Pending/Hired: confirmed orders with driver assigned but waiting for vehicle,
      // OR confirmed orders with vehicle assigned but waiting for driver,
      // OR trips in ASSIGNED/TO_LOADING_POINT/AT_LOADING_POINT/LOADED
      return {
        OR: [
          // Booking-side: confirmed with driver but no vehicle, or vehicle but no driver
          { AND: [{ quote_status: 'ACCEPTED' }, { status: { in: ['confirmed', 'driver_assigned'] } }, { OR: [{ vehicle_id: null }, { driver_id: null }] }] },
          // Trip-side: operational trip created but not yet in transit
          { trips: { some: { status: { in: ['PENDING', 'ASSIGNED', 'TO_LOADING_POINT', 'AT_LOADING_POINT', 'LOADED'] } } } }
        ]
      };
    } else if (key === 'LOADING') {
      // Loading: pickup in progress at loading point
      return {
        OR: [
          { status: 'pickup_completed' },
          { delivery: { is: { current_status: 'pickup_in_progress' } } },
          { trips: { some: { status: { in: ['TO_LOADING_POINT', 'AT_LOADING_POINT', 'LOADED'] } } } }
        ]
      };
    } else if (key === 'DISPATCH') {
      // Dispatched: vehicle dispatched from loading point
      return { trips: { some: { status: 'DISPATCHED' } } };
    } else if (key === 'TRANSIT' || key === 'IN_TRANSIT') {
      // In Transit: authoritative state is in transit (Trip IN_TRANSIT or Booking in_transit/pickup_completed)
      return {
        OR: [
          { status: 'in_transit' },
          { delivery: { is: { current_status: { in: ['in_transit', 'out_for_delivery'] } } } },
          { trips: { some: { status: 'IN_TRANSIT' } } }
        ]
      };
    } else if (key === 'DELIVERY' || key === 'DELIVERED') {
      // Delivered: arrived at destination, out for delivery, or delivery confirmed
      return {
        OR: [
          { delivery: { is: { current_status: 'out_for_delivery' } } },
          { trips: { some: { status: 'DELIVERED' } } }
        ]
      };
    } else if (key === 'POD' || key === 'POD_PENDING') {
      // POD Pending: delivered but POD not yet completed/verified
      // POD is a DOCUMENT requirement — only count orders where POD is actually required
      // Check: trip.documents_required array contains 'POD'
      return {
        OR: [
          { status: 'delivered' },
          { delivery: { is: { current_status: 'delivered' } } }
        ],
        AND: [
          { OR: [
            { trips: { none: { status: 'COMPLETED' } } },
            { trips: { none: { status: { in: ['COMPLETED'] } } } }
          ]},
          // POD must be explicitly required for this trip
          { trips: { some: { documents_required: { array_contains: 'POD' } } } }
        ]
      };
    } else if (key === 'COMPLETED') {
      // Completed: trip completed or booking completed
      return {
        OR: [
          { status: 'completed' },
          { trips: { some: { status: 'COMPLETED' } } }
        ]
      };
    } else if (key === 'DATA_ATTENTION') {
      // Data Attention: rows an operator should review because their records
      // are incomplete or contradict each other:
      //   1. no customer linkage at all (neither user nor offline client)
      //   2. operational order whose linked trip has no vehicle/driver and the
      //      booking row itself is missing one of them
      //   3. booking still marked pending/confirmed while its trip has already
      //      moved into loading/dispatch/transit/delivery/completion
      return {
        OR: [
          {
            AND: [
              { user_id: null },
              { client_id: null },
            ],
          },
          {
            AND: [
              { status: { in: ['confirmed', 'driver_assigned', 'pickup_completed', 'in_transit'] } },
              { OR: [{ vehicle_id: null }, { driver_id: null }] },
              {
                trips: {
                  none: {
                    AND: [
                      { vehicle_id: { not: null } },
                      { driver_id: { not: null } },
                    ],
                  },
                },
              },
            ],
          },
          {
            AND: [
              { status: { in: ['pending', 'confirmed', 'driver_assigned'] } },
              {
                trips: {
                  some: {
                    status: {
                      in: ['LOADED', 'DISPATCHED', 'IN_TRANSIT', 'DELIVERED', 'COMPLETED'],
                    },
                  },
                },
              },
            ],
          },
        ],
      };
    }
    return {};
  }

  async listBookings(filters = {}) {
    const where = {};

    // By default, exclude archived bookings from the active list.
    // Only an explicit truthy flag (?archived=true / 1) shows archived rows;
    // a literal string "false" must not switch the list to archived.
    const wantsArchived =
      filters.archived === true ||
      filters.archived === 1 ||
      (typeof filters.archived === 'string' &&
        ['true', '1'].includes(filters.archived.trim().toLowerCase()));
    if (wantsArchived) {
      where.archived_at = { not: null };
    } else {
      where.archived_at = null;
    }

    if (filters.status) {
      where.status = filters.status;
    }
    // Admin ENQUIRY queue filter.
    // Accepts a comma-separated list of quote_status values so one request can
    // pull every actionable state. `ACTIONABLE` is a UI-level alias resolved
    // here to the concrete statuses that still need admin attention.
    if (filters.quote_status) {
      const requested = String(filters.quote_status)
        .split(',')
        .map((v) => v.trim().toUpperCase())
        .filter(Boolean);

      const expand = (v) => (v === 'ACTIONABLE' ? ACTIONABLE_QUOTE_STATUSES : [v]);
      const statuses = [...new Set(requested.flatMap(expand))]
        .filter((v) => QUOTE_STATUS_VALUES.includes(v));

      if (statuses.length > 0) {
        where.quote_status = { in: statuses };
      }
    }
    const partnerId = strictPositiveIntOrNull(filters.partner_id);
    if (partnerId !== null) where.partner_id = partnerId;
    const driverId = strictPositiveIntOrNull(filters.driver_id);
    if (driverId !== null) where.driver_id = driverId;
    const vehicleId = strictPositiveIntOrNull(filters.vehicle_id);
    if (vehicleId !== null) where.vehicle_id = vehicleId;
    if (filters.goods_type) {
      where.goods_type = { contains: String(filters.goods_type), mode: 'insensitive' };
    }
    if (filters.pickup_city) {
      where.pickup_city = { contains: String(filters.pickup_city), mode: 'insensitive' };
    }
    if (filters.drop_city) {
      where.drop_city = { contains: String(filters.drop_city), mode: 'insensitive' };
    }
    if (filters.search) {
      // Free-text search for the admin ENQUIRY queue. This is an EXTENSION of
      // the existing filter (same endpoint, same contract) so an operator can
      // find a request by anything they can actually read off the row:
      // enquiry/booking id, customer name, mobile, pickup, drop, goods or
      // vehicle. It is still a real database filter — nothing is matched in
      // the browser and no results are invented client-side.
      where.OR = bookingSearchConditions(filters.search);
    }
    if (filters.date_from || filters.date_to) {
      where.pickup_date = {};
      if (typeof filters.date_from === 'string' && filters.date_from.trim()) {
        where.pickup_date.gte = filters.date_from.trim();
      }
      if (typeof filters.date_to === 'string' && filters.date_to.trim()) {
        where.pickup_date.lte = filters.date_to.trim();
      }
      if (Object.keys(where.pickup_date).length === 0) delete where.pickup_date;
    }
    const priceMin = finitePriceOrNull(filters.price_min);
    if (priceMin !== null) {
      where.final_price = { ...(where.final_price || {}), gte: priceMin };
    }
    const priceMax = finitePriceOrNull(filters.price_max);
    if (priceMax !== null) {
      where.final_price = { ...(where.final_price || {}), lte: priceMax };
    }

    // Assignment filter (server-side): whether a real vehicle AND driver are
    // linked either on the booking row or on a linked trip. Additive query
    // parameter validated by `bookingQuery.js`.
    if (filters.assignment === 'assigned') {
      where.AND = where.AND
        ? [...where.AND, {
            OR: [
              { AND: [{ vehicle_id: { not: null } }, { driver_id: { not: null } }] },
              { trips: { some: { AND: [{ vehicle_id: { not: null } }, { driver_id: { not: null } }] } } },
            ],
          }]
        : [{
            OR: [
              { AND: [{ vehicle_id: { not: null } }, { driver_id: { not: null } }] },
              { trips: { some: { AND: [{ vehicle_id: { not: null } }, { driver_id: { not: null } }] } } },
            ],
          }];
    } else if (filters.assignment === 'unassigned') {
      where.AND = where.AND
        ? [...where.AND, {
            AND: [
              { OR: [{ vehicle_id: null }, { driver_id: null }] },
              { trips: { none: { AND: [{ vehicle_id: { not: null } }, { driver_id: { not: null } }] } } },
            ],
          }]
        : [{
            AND: [
              { OR: [{ vehicle_id: null }, { driver_id: null }] },
              { trips: { none: { AND: [{ vehicle_id: { not: null } }, { driver_id: { not: null } }] } } },
            ],
          }];
    }

    // Lifecycle stage filter (server-side)
    if (filters.stage && filters.stage !== 'ALL') {
      const stageWhere = this.getStageWhere(filters.stage);
      if (Object.keys(stageWhere).length > 0) {
        where.AND = where.AND ? [...where.AND, stageWhere] : [stageWhere];
      }
    }

    // KPI card filter (cardFilter): maps to lifecycle stage(s) or financial
    // predicates. cardFilter='outstanding' is resolved in two passes below
    // (candidate fetch -> balanceDue computation -> filter), so it is NOT added
    // to `where` here. Other card filters (commission, etc.) add their predicates
    // directly to `where`.
    if (filters.cardFilter) {
      const cardStage = CARD_FILTER_STAGE_MAP[filters.cardFilter];
      if (cardStage && cardStage !== 'ALL') {
        const cardWhere = this.getStageWhere(cardStage);
        if (Object.keys(cardWhere).length > 0) {
          where.AND = where.AND ? [...where.AND, cardWhere] : [cardWhere];
        }
      }
      if (filters.cardFilter === 'commission') {
        where.AND = where.AND
          ? [...where.AND, { commission_amount: { gt: 0 } }]
          : [{ commission_amount: { gt: 0 } }];
      }
    }

    const sortField = filters.sort_by || 'created_at';
    const sortOrder = filters.sort_order === 'asc' ? 'asc' : 'desc';
    const allowedSortFields = ['created_at', 'pickup_date', 'final_price', 'status', 'booking_reference', 'booking_number'];
    const orderByField = allowedSortFields.includes(sortField) ? sortField : 'created_at';
    const orderBy = { [orderByField]: sortOrder };

    const parsedPage = Number(filters.page);
    const page =
      Number.isSafeInteger(parsedPage) && parsedPage >= 1
        ? Math.min(parsedPage, 100000)
        : 1;
    const parsedLimit = Number(filters.limit);
    const limit =
      Number.isSafeInteger(parsedLimit) && parsedLimit >= 1
        ? Math.min(parsedLimit, 100)
        : 20;
    const skip = (page - 1) * limit;

    // ── Resolve cardFilter=outstanding in two passes ────────────────────────
    // 1. Fetch all booking ids matching `where` (archived, status, search, date,
    //    stage etc.). 2. Compute actual balanceDue from FinancialTransaction
    //    rows. 3. Keep ids with balanceDue > 0, then paginate over that subset.
    let outstandingIds = null;
    if (filters.cardFilter === 'outstanding') {
      const candidates = await prisma.booking.findMany({
        where,
        select: { booking_id: true, final_price: true },
      });
      const ids = candidates.map((b) => b.booking_id);
      const priceById = candidates.reduce(
        (acc, b) => ({ ...acc, [b.booking_id]: Number(b.final_price || 0) }),
        {}
      );
      const summaries = ids.length > 0 ? await this.computePaymentSummaries(ids) : new Map();
      outstandingIds = ids.filter((id) => {
        const totalPaid = Number(summaries.get(id)?.totalPaid || 0);
        return Math.max(0, priceById[id] - totalPaid) > 0;
      });
    }

    const [bookings, total] = await Promise.all([
      prisma.booking.findMany({
        where: outstandingIds
          ? { booking_id: { in: outstandingIds.slice(skip, skip + limit) } }
          : where,
        include: BookingInclude,
        orderBy,
        take: limit,
        skip: outstandingIds ? 0 : skip,
      }),
      outstandingIds ? Promise.resolve(outstandingIds.length) : prisma.booking.count({ where }),
    ]);

    // Enrich each booking item with paymentSummary, vehicleHire, podStatus
    const idsToEnrich = outstandingIds ? outstandingIds : bookings.map((b) => b.booking_id);
    const paymentSummaries = idsToEnrich.length > 0 ? await this.computePaymentSummaries(idsToEnrich) : new Map();
    const vehicleHireSummaries = idsToEnrich.length > 0 ? await this.computeVehicleHireSummaries(idsToEnrich) : new Map();
    const podStatusMap = idsToEnrich.length > 0 ? await this.computePodStatusMap(idsToEnrich) : new Map();

    const data = bookings.map((booking) => {
      const fp = Number(booking.final_price || 0);
      const summary = paymentSummaries.get(booking.booking_id) || { totalPaid: 0 };
      const vh = vehicleHireSummaries.get(booking.booking_id) || {};
      const pod = podStatusMap.get(booking.booking_id) || false;

      return {
        ...flattenBooking(booking),
        totalBilled: fp,
        totalPaid: Number(summary.totalPaid || 0),
        balanceDue: Math.max(0, fp - Number(summary.totalPaid || 0)),
        ...(Object.keys(vh).length > 0 ? { vehicleHireSummary: vh } : {}),
        podStatus: pod,
      };
    });

    return {
      data,
      pagination: {
        page,
        limit,
        total: outstandingIds ? outstandingIds.length : total,
        pages: Math.ceil((outstandingIds ? outstandingIds.length : total) / limit) || 0,
      },
    };
  }

  async getLifecycleCounts(filters = {}) {
    const baseWhere = {};
    if (filters.archived) {
      baseWhere.archived_at = { not: null };
    } else {
      baseWhere.archived_at = null;
    }

    // The tab badges must describe the same cohort as the table. Apply the
    // dashboard's non-stage filters here, then layer the per-stage predicate
    // on top in the loop below.
    if (filters.status) {
      baseWhere.status = filters.status;
    }
    if (filters.search) {
      baseWhere.OR = bookingSearchConditions(filters.search);
    }
    if (filters.date_from || filters.date_to) {
      baseWhere.pickup_date = {};
      if (filters.date_from) baseWhere.pickup_date.gte = filters.date_from;
      if (filters.date_to) baseWhere.pickup_date.lte = filters.date_to;
    }

    const stages = [
      'ALL',
      'ACTIVE_TRIPS',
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
    ];

    const results = await Promise.all(
      stages.map(async (stage) => {
        let where = { ...baseWhere };
        if (stage !== 'ALL') {
          const stageWhere = this.getStageWhere(stage);
          if (Object.keys(stageWhere).length > 0) {
            where.AND = where.AND ? [...where.AND, stageWhere] : [stageWhere];
          }
        }
        const count = await prisma.booking.count({ where });
        return { stage, count };
      })
    );

    const counts = {};
    results.forEach((r) => {
      if (r.stage === 'VEHICLE_HIRED') counts.vehiclePending = r.count;
      else if (r.stage === 'POD') counts.podPending = r.count;
      else if (r.stage === 'DELIVERY') counts.delivered = r.count;
      else if (r.stage === 'ORDER_CONFIRMED') counts.confirmed = r.count;
      else if (r.stage === 'ALL') counts.totalOrders = r.count;
      else if (r.stage === 'ENQUIRY') counts.enquiry = r.count;
      else if (r.stage === 'QUOTATION') counts.quotation = r.count;
      else if (r.stage === 'LOADING') counts.loading = r.count;
      else if (r.stage === 'DISPATCH') counts.dispatch = r.count;
      else if (r.stage === 'TRANSIT') counts.inTransit = r.count;
      else if (r.stage === 'COMPLETED') counts.completed = r.count;
      else if (r.stage === 'ACTIVE_TRIPS') counts.activeTrips = r.count;
    });

    // Compute outstandingAmount using the exact same logic as listBookings
    // when cardFilter=outstanding: balanceDue = final_price - totalPaid, where
    // totalPaid is the sum of CUSTOMER_PAYMENT / CLIENT_PAYMENT transactions.
    try {
      const candidates = await prisma.booking.findMany({
        where: baseWhere,
        select: { booking_id: true, final_price: true },
      });
      const ids = candidates.map((b) => b.booking_id);
      const priceById = candidates.reduce(
        (acc, b) => ({ ...acc, [b.booking_id]: Number(b.final_price || 0) }),
        {}
      );
      const summaries = ids.length > 0 ? await this.computePaymentSummaries(ids) : new Map();
      let outstandingTotal = 0;
      let outstandingCount = 0;
      for (const id of ids) {
        const totalPaid = Number(summaries.get(id)?.totalPaid || 0);
        const balanceDue = Math.max(0, priceById[id] - totalPaid);
        if (balanceDue > 0) {
          outstandingTotal += balanceDue;
          outstandingCount += 1;
        }
      }
      counts.outstandingAmount = outstandingTotal;
      counts.outstandingCount = outstandingCount;
    } catch (err) {
      console.error('Error computing outstandingAmount:', err.message);
      counts.outstandingAmount = 0;
      counts.outstandingCount = 0;
    }

    return { counts };
  }

  async getLifecycleSummary(filters = {}) {
    const baseWhere = {};
    if (filters.archived) {
      baseWhere.archived_at = { not: null };
    } else {
      baseWhere.archived_at = null;
    }

    const { getBookingWithOperationalActiveTripsWhere } = require('../utils/operationalTripStatus');

    // Active trips: operationally active trips (authoritative definition shared with Driver Management)
    // Excludes placeholder PENDING trips without booking, vehicle hire, or driver+vehicle assignment
    const activeTripsWhere = getBookingWithOperationalActiveTripsWhere(baseWhere);

    // Vehicle pending: confirmed orders awaiting vehicle/driver assignment
    // OR trips in early operational stages (ASSIGNED, TO_LOADING_POINT, AT_LOADING_POINT, LOADED)
    // Uses authoritative operational trip definition for trip side
    const { getOperationalActiveTripWhere } = require('../utils/operationalTripStatus');
    const earlyOperationalStatuses = ['PENDING', 'ASSIGNED', 'TO_LOADING_POINT', 'AT_LOADING_POINT', 'LOADED'];
    const vehiclePendingWhere = {
      ...baseWhere,
      OR: [
        // Booking side: accepted quote, confirmed status, but missing vehicle or driver
        {
          AND: [
            { quote_status: 'ACCEPTED' },
            { status: { in: ['confirmed', 'driver_assigned'] } },
            { OR: [{ vehicle_id: null }, { driver_id: null }] }
          ]
        },
        // Trip side: early operational stages that are operationally active
        {
          trips: {
            some: {
              AND: [
                { status: { in: earlyOperationalStatuses } },
                getOperationalActiveTripWhere(),
              ],
            },
          },
        },
      ],
    };

    // In transit: authoritative state is in transit
    const inTransitWhere = {
      ...baseWhere,
      OR: [
        { status: 'in_transit' },
        { delivery: { is: { current_status: { in: ['in_transit', 'out_for_delivery'] } } } },
        { trips: { some: { status: 'IN_TRANSIT' } } }
      ]
    };

    // Delivered: arrived at destination
    const deliveredWhere = {
      ...baseWhere,
      OR: [
        { delivery: { is: { current_status: 'out_for_delivery' } } },
        { trips: { some: { status: 'DELIVERED' } } }
      ]
    };

    // POD pending: delivered but not completed, and POD is required
    const podPendingWhere = {
      ...baseWhere,
      OR: [
        { status: 'delivered' },
        { delivery: { is: { current_status: 'delivered' } } }
      ],
      AND: [
        {
          OR: [
            { trips: { none: { status: 'COMPLETED' } } }
          ]
        },
        // POD must be explicitly required for this trip
        { trips: { some: { documents_required: { array_contains: 'POD' } } } }
      ]
    };

    // Completed: trip completed or booking completed
    const completedWhere = {
      ...baseWhere,
      OR: [
        { status: 'completed' },
        { trips: { some: { status: 'COMPLETED' } } }
      ]
    };

    const [all, activeTrips, vehiclePending, inTransit, delivered, podPending, completed] = await Promise.all([
      prisma.booking.count({ where: baseWhere }),
      prisma.booking.count({ where: activeTripsWhere }),
      prisma.booking.count({ where: vehiclePendingWhere }),
      prisma.booking.count({ where: inTransitWhere }),
      prisma.booking.count({ where: deliveredWhere }),
      prisma.booking.count({ where: podPendingWhere }),
      prisma.booking.count({ where: completedWhere }),
    ]);

    return {
      counts: {
        totalOrders: all,
        activeTrips: activeTrips,
        vehiclePending: vehiclePending,
        inTransit: inTransit,
        delivered: delivered,
        podPending: podPending,
        completed: completed,
      },
    };
  }

  /**
   * Get a booking by id with full relations (for admin detail view).
   * @param {number} bookingId
   * @returns {Promise<Object|null>}
   */
  async findByIdWithRelations(bookingId) {
    const booking = await prisma.booking.findUnique({
      where: { booking_id: bookingId },
      include: {
        user: {
          select: {
            first_name: true,
            last_name: true,
            email: true,
            phone: true,
            address: true,
          },
        },
        driver: {
          select: {
            driver_id: true,
            user_id: true,
            user: {
              select: {
                first_name: true,
                last_name: true,
                phone: true,
              },
            },
          },
        },
        delivery: {
          select: {
            current_status: true,
            status_description: true,
          },
        },
      },
    });

    if (!booking) return null;
    return flattenBookingAdminDetail(booking);
  }

  /**
   * Get a booking by id with relations needed for Partner view.
   * Includes vehicle, driver, delivery, and partner commission fields.
   * @param {number} bookingId
   * @returns {Promise<Object|null>} Raw Prisma booking with relations
   */
  async findByIdWithPartnerRelations(bookingId) {
    const booking = await prisma.booking.findUnique({
      where: { booking_id: bookingId },
      include: {
        user: {
          select: {
            first_name: true,
            last_name: true,
            email: true,
            phone: true,
            address: true,
          },
        },
        driver: {
          select: {
            driver_id: true,
            user_id: true,
            driver_name: true,
            mobile: true,
            user: {
              select: {
                first_name: true,
                last_name: true,
                phone: true,
              },
            },
          },
        },
        vehicle: {
          select: {
            vehicle_id: true,
            vehicle_number: true,
            vehicle_name: true,
            vehicle_type: true,
          },
        },
        delivery: {
          select: {
            current_status: true,
            status_description: true,
            estimated_pickup_time: true,
            estimated_delivery_time: true,
            actual_pickup_time: true,
            actual_delivery_time: true,
            delivery_otp: true,
            otp_verified: true,
            recipient_name: true,
            delivery_notes: true,
          },
        },
      },
    });

    return booking;
  }

  /**
   * Get bookings for a user.
   * @param {number} userId
   * @returns {Promise<Object[]>}
   */
  async findByUserId(userId) {
    const bookings = await prisma.booking.findMany({
      where: { user_id: userId },
      include: {
        user: {
          select: {
            first_name: true,
            last_name: true,
            phone: true,
          },
        },
        driver: {
          select: {
            license_number: true,
            rating: true,
            total_deliveries: true,
            user: {
              select: {
                first_name: true,
                last_name: true,
                phone: true,
              },
            },
          },
        },
      },
      orderBy: { created_at: 'desc' },
    });

    return bookings.map((b) => ({
      booking_id: b.booking_id,
      booking_reference: b.booking_reference,
      booking_number: b.booking_number,
      user_id: b.user_id,
      driver_id: b.driver_id,
      pickup_location: b.pickup_location,
      pickup_address: b.pickup_address,
      pickup_city: b.pickup_city,
      pickup_state: b.pickup_state,
      pickup_pincode: b.pickup_pincode,
      pickup_date: b.pickup_date,
      pickup_time: b.pickup_time,
      drop_location: b.drop_location,
      drop_address: b.drop_address,
      drop_city: b.drop_city,
      drop_state: b.drop_state,
      drop_pincode: b.drop_pincode,
      goods_description: b.goods_description,
      goods_type: b.goods_type,
      goods_weight_kg: b.goods_weight_kg,
      goods_volume: b.goods_volume,
      number_of_items: b.number_of_items,
      fragile: b.fragile,
      special_instructions: b.special_instructions,
      vehicle_type_required: b.vehicle_type_required,
      estimated_distance_km: b.estimated_distance_km,
      estimated_price: b.estimated_price,
      final_price: b.final_price,
      status: b.status,
      created_at: b.created_at,
      updated_at: b.updated_at,
      confirmed_at: b.confirmed_at,
      driver_assigned_at: b.driver_assigned_at,
      pickup_completed_at: b.pickup_completed_at,
      delivered_at: b.delivered_at,
      customer_first_name: b.user?.first_name ?? null,
      customer_last_name: b.user?.last_name ?? null,
      customer_phone: b.user?.phone ?? null,
      driver_first_name: b.driver?.user?.first_name ?? null,
      driver_last_name: b.driver?.user?.last_name ?? null,
      driver_phone: b.driver?.user?.phone ?? null,
      vehicle_number: b.truck_number_snapshot ?? null,
      vehicle_type: null,
      vehicle_name: null,
    }));
  }

  /**
   * Get current user's bookings with delivery info.
   * @param {number} userId
   * @returns {Promise<Object[]>}
   */
  async findMyBookings(userId) {
    const bookings = await prisma.booking.findMany({
      where: { user_id: userId },
      include: {
        delivery: {
          select: {
            current_status: true,
            status_description: true,
          },
        },
      },
      orderBy: { created_at: 'desc' },
    });

    return bookings.map((b) => ({
      booking_id: b.booking_id,
      booking_reference: b.booking_reference,
      booking_number: b.booking_number,
      user_id: b.user_id,
      driver_id: b.driver_id,
      pickup_location: b.pickup_location,
      pickup_address: b.pickup_address,
      pickup_city: b.pickup_city,
      pickup_state: b.pickup_state,
      pickup_pincode: b.pickup_pincode,
      pickup_date: b.pickup_date,
      pickup_time: b.pickup_time,
      drop_location: b.drop_location,
      drop_address: b.drop_address,
      drop_city: b.drop_city,
      drop_state: b.drop_state,
      drop_pincode: b.drop_pincode,
      goods_description: b.goods_description,
      goods_type: b.goods_type,
      goods_weight_kg: b.goods_weight_kg,
      goods_volume: b.goods_volume,
      number_of_items: b.number_of_items,
      fragile: b.fragile,
      special_instructions: b.special_instructions,
      vehicle_type_required: b.vehicle_type_required,
      estimated_distance_km: b.estimated_distance_km,
      estimated_price: b.estimated_price,
      final_price: b.final_price,
      status: b.status,
      created_at: b.created_at,
      updated_at: b.updated_at,
      confirmed_at: b.confirmed_at,
      driver_assigned_at: b.driver_assigned_at,
      pickup_completed_at: b.pickup_completed_at,
      delivered_at: b.delivered_at,
      vehicle_number: b.truck_number_snapshot ?? null,
      vehicle_type: null,
      vehicle_name: null,
      current_status: b.delivery?.current_status ?? null,
      status_description: b.delivery?.status_description ?? null,
    }));
  }

  /**
   * Get available jobs for a driver based on their vehicle types.
   * Only bookings that are still pending (no quote sent yet) and have no
   * active quote in flight are shown to drivers. This prevents drivers from
   * seeing jobs that are awaiting customer quote approval.
   * @param {number} driverId
   * @param {string[]} vehicleTypes
   * @returns {Promise<Object[]>}
   */
  async findAvailableJobs(driverId, vehicleTypes) {
    const jobs = await prisma.booking.findMany({
      where: {
        status: 'pending',
        quote_status: 'PENDING',
        vehicle_type_required: { in: vehicleTypes },
      },
      include: {
        user: {
          select: {
            first_name: true,
            last_name: true,
            phone: true,
          },
        },
        vehicle: {
          select: {
            vehicle_id: true,
            vehicle_number: true,
            vehicle_name: true,
            vehicle_type: true,
            capacity_kg: true,
            per_km_rate: true,
          },
        },
      },
      orderBy: [
        { pickup_date: 'asc' },
        { pickup_time: 'asc' },
      ],
    });

    return jobs.map(flattenBookingForDriver);
  }

  /**
   * Get driver's current jobs.
   * @param {number} driverId
   * @returns {Promise<Object[]>}
   */
  async findDriverJobs(driverId) {
    const jobs = await prisma.booking.findMany({
      where: { driver_id: driverId },
      include: {
        user: {
          select: {
            first_name: true,
            last_name: true,
            phone: true,
            address: true,
          },
        },
        vehicle: {
          select: {
            vehicle_number: true,
            vehicle_name: true,
            vehicle_type: true,
            vehicle_make: true,
            vehicle_model: true,
          },
        },
        delivery: {
          select: {
            current_status: true,
            status_description: true,
            estimated_pickup_time: true,
            estimated_delivery_time: true,
            actual_pickup_time: true,
            actual_delivery_time: true,
            delivery_otp: true,
          },
        },
      },
    });

    const statusOrder = {
      confirmed: 1,
      pickup_started: 2,
      pickup_completed: 3,
      in_transit: 4,
      out_for_delivery: 5,
      delivered: 6,
    };
    const sorted = [...jobs].sort((a, b) => {
      const aOrder = statusOrder[a.status] || 10;
      const bOrder = statusOrder[b.status] || 10;
      return aOrder - bOrder;
    });

    return sorted.map(flattenBookingForDriver);
  }

  /**
   * Get a booking by id for driver status updates.
   * @param {number} bookingId
   * @param {number} driverId
   * @returns {Promise<Object|null>}
   */
  async findByIdForDriver(bookingId, driverId) {
    return await prisma.booking.findFirst({
      where: {
        booking_id: bookingId,
        driver_id: driverId,
      },
      select: {
        booking_id: true,
        vehicle_id: true,
        status: true,
      },
    });
  }

  /**
   * Compute payment summaries for given booking ids.
   * Returns Map<booking_id, { totalPaid: number }>.
   */
  async computePaymentSummaries(bookingIds) {
    if (bookingIds.length === 0) return new Map();
    const payments = await prisma.financialTransaction.findMany({
      where: {
        booking_id: { in: bookingIds },
        transaction_type: {
          in: [
            FinancialTransactionType.CUSTOMER_PAYMENT,
            FinancialTransactionType.CLIENT_PAYMENT,
          ],
        },
        // Cash-in rows only. `direction` is the Prisma TransactionDirection
        // enum (CREDIT/DEBIT); using a raw "IN" here made every admin booking
        // list request fail with a Prisma validation error.
        direction: TransactionDirection.CREDIT,
        status: {
          notIn: [PaymentStatus.CANCELLED, PaymentStatus.REFUNDED],
        },
      },
      select: { booking_id: true, amount: true },
    });
    const map = new Map();
    for (const p of payments) {
      if (!map.has(p.booking_id)) map.set(p.booking_id, { totalPaid: 0 });
      map.get(p.booking_id).totalPaid += Number(p.amount || 0);
    }
    for (const id of bookingIds) {
      if (!map.has(id)) map.set(id, { totalPaid: 0 });
    }
    return map;
  }

  /**
   * Compute vehicle-hire summaries for given booking ids.
   * Returns Map<booking_id, { vehicle_number, driver_name, vendor_name,
   * grossHireAmount, commissionAmount, netVendorPayable, hireStatus, tripNumber }>.
   */
  async computeVehicleHireSummaries(bookingIds) {
    if (bookingIds.length === 0) return new Map();
    const vehicleHires = await prisma.vehicleHire.findMany({
      where: { booking_id: { in: bookingIds } },
      select: {
        hire_id: true,
        gross_hire: true,
        commission_amount: true,
        net_vendor_payable: true,
        status: true,
        booking_id: true,
        driver: { select: { driver_id: true, user: { select: { first_name: true, last_name: true } } } },
        vendor: { select: { owner_id: true, owner_name: true, mobile: true } },
        vehicle: { select: { vehicle_id: true, vehicle_number: true, vehicle_type: true } },
        trip: { select: { trip_number: true, status: true } },
      },
    });
    const map = new Map();
    for (const vh of vehicleHires) {
      const bid = vh.booking_id;
      if (!bid) continue;
      map.set(bid, {
        vehicle_number: vh.vehicle?.vehicle_number || '—',
        driver_name: vh.driver?.user?.first_name || vh.driver?.driver_name || '—',
        vendor_name: vh.vendor?.owner_name || '—',
        grossHireAmount: Number(vh.gross_hire || 0),
        commissionAmount: Number(vh.commission_amount || 0),
        netVendorPayable: Number(vh.net_vendor_payable || 0),
        hireStatus: vh.status || 'ACTIVE',
        tripNumber: vh.trip?.trip_number || '—',
      });
    }
    for (const id of bookingIds) {
      if (!map.has(id)) map.set(id, {
        vehicle_number: '—',
        driver_name: '—',
        vendor_name: '—',
        grossHireAmount: 0,
        commissionAmount: 0,
        netVendorPayable: 0,
        hireStatus: 'NONE',
        tripNumber: '—',
      });
    }
    return map;
  }

  /**
   * Compute pod status map for given booking ids.
   * Returns Map<booking_id, boolean> - true if any linked trip has POD document.
   */
  async computePodStatusMap(bookingIds) {
    if (bookingIds.length === 0) return new Map();
    // Fetch trip IDs linked to these bookings
    const trips = await prisma.trip.findMany({
      where: { booking_id: { in: bookingIds } },
      select: { trip_id: true, booking_id: true },
    });
    const tripIdToBooking = new Map();
    const tripIds = trips.map((t) => {
      tripIdToBooking.set(t.trip_id, t.booking_id);
      return t.trip_id;
    });

    // Fetch TripDocuments with kind POD and verified status for these trips
    const podDocs = await prisma.tripDocument.findMany({
      where: {
        trip_id: { in: tripIds },
        document_type: 'POD',
        document_status: 'VERIFIED',
      },
      select: { trip_id: true },
    });

    const result = new Map();
    for (const id of bookingIds) {
      result.set(id, false);
    }
    for (const doc of podDocs) {
      const bookingId = tripIdToBooking.get(doc.trip_id);
      if (bookingId) result.set(bookingId, true);
    }
    return result;
  }
}

module.exports = BookingRepository;
