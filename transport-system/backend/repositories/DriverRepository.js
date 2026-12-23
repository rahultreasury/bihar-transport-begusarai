  /**
 * DriverRepository
 * Database-only repository for driver-related operations.
 * Uses Prisma Client for all database operations.
 * Simplified for market driver model (brokerage - no employee finance tracking).
 */

const prismaModule = require('../config/prisma');
const driverOwnerGuard = require('../services/driverOwnerGuard');
const { normalizeMobile, normalizeIdentifier, parsePagination } = require('../utils/resourceValidation');

// Lazy prisma accessor — keeps the binding fresh so tests can swap
// `config/prisma.prisma` for a stub without reloading this module.
// In production this is just an indirection over the singleton
// PrismaClient (no measurable overhead).
function db() { return prismaModule.prisma; }

  /**
 * Retry wrapper for transient Prisma connection errors (e.g., pool exhausted, Closed connection).
 * Retries up to 3 times with 500ms delay between attempts.
 * Only retries on PrismaClientKnownRequestError or errors containing 'Closed' in the message.
 */
async function withRetry(fn, context = 'operation', maxRetries = 3) {
  let lastError;
  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastError = err;
      const isPrismaConnectionError =
        err?.code === 'P1001' || // Can't reach database
        err?.code === 'P1002' || // Timed out
        err?.code === 'P2024' || // Connection pool timeout
        (err?.message && (
          err.message.includes('Closed') ||
          err.message.includes('Can\'t reach database') ||
          err.message.includes('Connection pool') ||
          err.message.includes('timed out') ||
          err.message.includes('already disconnected')
        ));

      if (isPrismaConnectionError && attempt < maxRetries) {
        console.warn(`[prisma] ${context} attempt ${attempt}/${maxRetries} failed: ${err.message}. Retrying in 500ms...`);
        await new Promise(r => setTimeout(r, 500));
      } else {
        throw err;
      }
    }
  }
  throw lastError;
}

class DriverRepository {
  /**
   * Generate next driver code (DRV000001, DRV000002, etc.)
   */
  async generateDriverCode(tx = null) {
    const client = tx || db();
    // Order NULLs LAST. PostgreSQL returns NULLs first for DESC ordering,
    // so a naive orderBy: { driver_code: 'desc' } would always pick a NULL
    // row and keep regenerating DRV000001, colliding with the unique
    // constraint. Use a raw query with explicit NULLS LAST so the highest
    // existing non-null code is always used as the seed.
    //
    // Clients that cannot take a raw query (the repository's unit-double
    // fakes) fall back to the same query expressed with the ordinary
    // delegates — the IS NOT NULL filter keeps the NULLS-first ordering from
    // ever being the row that decides anything.
    let lastCode = null;
    if (typeof client.$queryRaw === 'function') {
      const rows = await client.$queryRaw`
        SELECT driver_code
        FROM drivers
        WHERE driver_code IS NOT NULL
        ORDER BY driver_code DESC
        LIMIT 1
      `;
      lastCode = rows[0] && rows[0].driver_code;
    } else if (typeof client.driver?.findFirst === 'function') {
      const row = await client.driver.findFirst({
        where: { driver_code: { not: null } },
        orderBy: { driver_code: 'desc' },
      });
      lastCode = row && row.driver_code;
    }

    let nextNum = 1;
    if (lastCode) {
      const match = String(lastCode).match(/DRV(\d+)/);
      if (match) {
        nextNum = parseInt(match[1], 10) + 1;
      }
    }
    return `DRV${String(nextNum).padStart(6, '0')}`;
  }

  /**
   * Create a new driver.
   * Phase 2 guard: requires transport_owner_id to be set. Throws
   * OWNER_REQUIRED if missing. Other layers may have already verified
   * the existence owner, but we re-check at the repo layer for defence.
   */
  async create(data, tx = null) {
    driverOwnerGuard.assertCreateHasOwner(data);
    const client = tx || db();
    return await client.driver.create({ data });
  }

  /**
   * Find driver by ID with relations.
   */
  async findById(driverId, tx = null) {
    const client = tx || db();
    return await client.driver.findUnique({
      where: { driver_id: driverId },
      include: {
        user: {
          select: {
            first_name: true,
            last_name: true,
            email: true,
            phone: true,
          },
        },
        transportOwner: {
          select: {
            owner_id: true,
            owner_name: true,
            company_name: true,
            mobile: true,
            city: true,
            owner_type: true,
          },
        },
        currentVehicle: {
          select: {
            vehicle_id: true,
            vehicle_number: true,
            vehicle_type: true,
            vehicle_name: true,
            body_type: true,
            capacity_kg: true,
            capacity_volume: true,
            is_available: true,
            current_status: true,
          },
        },
        trips: {
          where: require('../utils/operationalTripStatus').getOperationalActiveTripWhere(),
          take: 5,
          orderBy: { created_at: 'desc' },
          select: {
            trip_id: true,
            trip_number: true,
            status: true,
            trip_date: true,
            created_at: true,
            vehicle_id: true,
            vehicle: {
              select: {
                vehicle_id: true,
                vehicle_number: true,
                vehicle_type: true,
              },
            },
            vehicleHire: { select: { hire_id: true } },
            booking: { select: { booking_number: true } },
          },
        },
        bookingAssignments: {
          include: {
            booking: {
              select: {
                booking_reference: true,
                pickup_city: true,
                drop_city: true,
                status: true,
                created_at: true,
              },
            },
          },
          orderBy: { created_at: 'desc' },
          take: 1,
        },
        _count: {
          select: {
            bookings: true,
            timelineEvents: true,
          },
        },
      },
    });
  }

  /**
   * Find driver by driver_code.
   */
  async findByCode(code, tx = null) {
    const client = tx || db();
    return await client.driver.findUnique({
      where: { driver_code: code },
    });
  }

/**
   * Find driver by mobile number.
   */
  async findByMobile(mobile, tx = null) {
    const client = tx || db();
    const canonical = normalizeMobile(mobile);
    if (!canonical) return null;

    // Compare on the canonical 10-digit form so a stored value written by an
    // older path ("+91 98765 43210") still blocks a duplicate registration.
    // The raw query is static SQL (no user input interpolated into SQL text),
    // so it stays parameterised and injection-safe.
    if (typeof client.$queryRaw === 'function') {
      const rows = await client.$queryRaw`
        SELECT *
        FROM drivers
        WHERE (
          CASE
            WHEN length(regexp_replace(COALESCE(mobile, ''), '[^0-9]', '', 'g')) = 12
             AND left(regexp_replace(COALESCE(mobile, ''), '[^0-9]', '', 'g'), 2) = '91'
              THEN substr(regexp_replace(COALESCE(mobile, ''), '[^0-9]', '', 'g'), 3)
            WHEN length(regexp_replace(COALESCE(mobile, ''), '[^0-9]', '', 'g')) = 11
             AND left(regexp_replace(COALESCE(mobile, ''), '[^0-9]', '', 'g'), 1) = '0'
              THEN substr(regexp_replace(COALESCE(mobile, ''), '[^0-9]', '', 'g'), 2)
            ELSE regexp_replace(COALESCE(mobile, ''), '[^0-9]', '', 'g')
          END
        ) = ${canonical}
        ORDER BY driver_id ASC
        LIMIT 1
      `;
      return rows[0] || null;
    }

    return await client.driver.findFirst({
      where: { mobile: canonical },
    });
  }

  /**
   * Find a driver by licence number, optionally excluding one driver row.
   * Licence numbers are compared in canonical form (uppercase, separators
   * removed) so "BR01-2020-458796" and "br012020458796" collide correctly.
   */
  async findByLicenseNumber(licenseNumber, excludeDriverId = null, tx = null) {
    const client = tx || db();
    const canonical = normalizeIdentifier(licenseNumber);
    if (!canonical) return null;
    const excludeId = Number.isInteger(Number(excludeDriverId))
      ? Number(excludeDriverId)
      : -1;

    if (typeof client.$queryRaw === 'function') {
      const rows = await client.$queryRaw`
        SELECT *
        FROM drivers
        WHERE driver_id <> ${excludeId}
          AND license_number IS NOT NULL
          AND regexp_replace(UPPER(license_number), '[^A-Z0-9]', '', 'g') = ${canonical}
        ORDER BY driver_id ASC
        LIMIT 1
      `;
      return rows[0] || null;
    }

    return await client.driver.findFirst({
      where: {
        driver_id: { not: excludeId },
        license_number: { equals: canonical, mode: 'insensitive' },
      },
    });
  }

  /**
   * True when the driver has at least one operationally active trip.
   * Uses the authoritative operational-trip definition so the answer matches
   * the dashboard "on trip" count and the list filters.
   */
  async hasOperationalActiveTrips(driverId, tx = null) {
    const client = tx || db();
    if (!client.trip || typeof client.trip.findFirst !== 'function') return false;
    const { getOperationalActiveTripWhere } = require('../utils/operationalTripStatus');
    const activeTrip = await client.trip.findFirst({
      where: {
        driver_id: Number(driverId),
        ...getOperationalActiveTripWhere(),
      },
      select: { trip_id: true },
    });
    return Boolean(activeTrip);
  }

  /**
   * List drivers with search, filter, sort, pagination.
   */
  async findAll(filters = {}) {
    const {
      page = 1,
      limit = 20,
      search = '',
      status = '',
      availability = '',
      balance_filter = '',
      trips_filter = '',
      recently_active = '',
      quick_filter = '',
      sort_by = 'created_at',
      sort_order = 'desc',
      sortBy,
      sortOrder,
      partner_id,
      transport_owner_id,
    } = filters;

    // Support both camelCase (internal) and snake_case (query params)
    let effectiveSortBy = sortBy || sort_by || 'created_at';
    let effectiveSortOrder = sortOrder || sort_order || 'desc';

    const { page: parsedPage, limit: take, skip } = parsePagination({ page, limit }, {
      defaultLimit: 20,
      maxLimit: 100,
    });

    const { getDriverWithOperationalActiveTripsWhere } = require('../utils/operationalTripStatus');
    const operationalActiveTripWhere = getDriverWithOperationalActiveTripsWhere();
    const where = {};

    // Filter by partner_id (for Partner self-service scoping)
    if (partner_id) {
      where.partner_id = parseInt(partner_id);
    }

    // Filter by transport_owner_id (for Partner self-service scoping via
    // the partner's linked VehicleOwner — ensures only drivers belonging
    // to the same transport owner as the trip are returned)
    if (transport_owner_id) {
      where.transport_owner_id = parseInt(transport_owner_id);
    }

    // Search across multiple fields
    if (search) {
      const searchTerm = String(search).trim();
      where.OR = [
        { driver_code: { contains: searchTerm, mode: 'insensitive' } },
        { driver_name: { contains: searchTerm, mode: 'insensitive' } },
        { mobile: { contains: searchTerm } },
        { alternate_mobile: { contains: searchTerm } },
        { license_number: { contains: searchTerm, mode: 'insensitive' } },
        { city: { contains: searchTerm, mode: 'insensitive' } },
        { state: { contains: searchTerm, mode: 'insensitive' } },
        { transportOwner: { owner_name: { contains: searchTerm, mode: 'insensitive' } } },
        { transportOwner: { company_name: { contains: searchTerm, mode: 'insensitive' } } },
        { transportOwner: { mobile: { contains: searchTerm } } },
        { currentVehicle: { vehicle_number: { contains: searchTerm, mode: 'insensitive' } } },
      ];
    }

    // Canonical readiness filters. Accepts both legacy and canonical aliases so
    // the KPI cards, chips and URLs all resolve to the exact same predicates.
    const fleetReadiness = require('../utils/fleetReadiness');
    const now = new Date();
    const canonicalDriverStatus = {
      ready: 'READY_TO_HIRE',
      ready_to_hire: 'READY_TO_HIRE',
      available: 'READY_TO_HIRE',
      no_vehicle: 'NO_VEHICLE',
      unassigned: 'NO_VEHICLE',
      doc_alert: 'DOC_ALERT',
      dl_alert: 'DOC_ALERT',
      doc_alert_or_inactive: 'DOC_ALERT_OR_INACTIVE',
      dl_alert_or_inactive: 'DOC_ALERT_OR_INACTIVE',
      on_trip: 'ON_TRIP',
      inactive: 'INACTIVE',
    };
    const appendAnd = (clause) => {
      if (!clause) return;
      if (!where.AND) where.AND = [];
      if (Array.isArray(where.AND)) where.AND.push(clause);
      else where.AND = [where.AND, clause];
    };

    // Filter by status
    if (status) {
      const key = String(status).trim().toLowerCase();
      if (key === 'match_available') {
        appendAnd(await fleetReadiness.resolveDriverMatchAvailableWhere(db(), { now }));
      } else if (['dl_expiring', 'dl_expiring_expired', 'doc_expiring'].includes(key)) {
        appendAnd(fleetReadiness.driverDlExpiringFilterWhere(now));
      } else if (canonicalDriverStatus[key]) {
        appendAnd(fleetReadiness.driverReadinessWhere(canonicalDriverStatus[key], { now }));
      } else {
        where.status = status;
      }
    }

    // Filter by availability
    if (availability) {
      if (availability === 'available') where.is_available = true;
      else if (availability === 'busy') where.is_available = false;
    }

    // Filter by balance (current_balance)
    if (balance_filter) {
      if (balance_filter === 'receive') where.current_balance = { gt: 0 };
      else if (balance_filter === 'pay') where.current_balance = { lt: 0 };
      else if (balance_filter === 'settled') where.current_balance = { equals: 0 };
    }

    // Filter by trips completed (total_deliveries)
    if (trips_filter) {
      if (trips_filter === 'high') where.total_deliveries = { gte: 50 };
      else if (trips_filter === 'medium') where.total_deliveries = { gte: 10, lte: 50 };
      else if (trips_filter === 'low') where.total_deliveries = { gte: 1, lt: 10 };
      else if (trips_filter === 'none') where.total_deliveries = { equals: 0 };
    }

    // Filter by last active (updated_at)
    if (recently_active) {
      const now = new Date();
      const dayMs = 24 * 60 * 60 * 1000;
      if (recently_active === 'today') {
        const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
        where.updated_at = { gte: todayStart };
      } else if (recently_active === 'week') {
        where.updated_at = { gte: new Date(now.getTime() - 7 * dayMs) };
      } else if (recently_active === 'month') {
        where.updated_at = { gte: new Date(now.getTime() - 30 * dayMs) };
      } else if (recently_active === 'older') {
        where.updated_at = { lt: new Date(now.getTime() - 30 * dayMs) };
      }
    }

    // Quick filters from the UI
    if (quick_filter) {
      if (quick_filter === 'available' || quick_filter === 'ready_to_hire') {
        appendAnd(fleetReadiness.driverReadinessWhere('READY_TO_HIRE', { now }));
      } else if (quick_filter === 'on_trip') {
        appendAnd(fleetReadiness.driverReadinessWhere('ON_TRIP', { now }));
      } else if (quick_filter === 'inactive') {
        appendAnd(fleetReadiness.driverReadinessWhere('INACTIVE', { now }));
      } else if (quick_filter === 'no_vehicle' || quick_filter === 'unassigned') {
        appendAnd(fleetReadiness.driverReadinessWhere('NO_VEHICLE', { now }));
      } else if (quick_filter === 'doc_alert' || quick_filter === 'dl_alert') {
        appendAnd(fleetReadiness.driverReadinessWhere('DOC_ALERT', { now }));
      } else if (quick_filter === 'match_available') {
        appendAnd(await fleetReadiness.resolveDriverMatchAvailableWhere(db(), { now }));
      } else if (quick_filter === 'assigned') {
        appendAnd({
          OR: [
            { current_vehicle_id: { not: null } },
            { currentVehicle: { driver_id: { not: null } } },
          ],
        });
      }
      else if (quick_filter === 'today_active') {
        const todayStart = new Date();
        todayStart.setHours(0, 0, 0, 0);
        where.bookings = { some: { created_at: { gte: todayStart } } };
      } else if (quick_filter === 'newest') {
        effectiveSortBy = 'created_at';
        effectiveSortOrder = 'desc';
      }
    }

    // Determine sort field (whitelist allowed fields)
    const allowedSortFields = ['driver_code', 'driver_name', 'status', 'created_at', 'updated_at', 'mobile', 'total_deliveries'];
    const field = allowedSortFields.includes(effectiveSortBy) ? effectiveSortBy : 'created_at';
    const order = effectiveSortOrder === 'asc' ? 'asc' : 'desc';

    const result = await withRetry(async () => {
      const [drivers, total] = await Promise.all([
db().driver.findMany({
          where,
          include: {
            user: {
              select: {
                first_name: true,
                last_name: true,
                phone: true,
              },
            },
            transportOwner: {
              select: {
                owner_id: true,
                owner_name: true,
                company_name: true,
                mobile: true,
                city: true,
                state: true,
                status: true,
                owner_type: true,
              },
            },
            bookings: {
              where: { status: { in: ['confirmed', 'pickup_completed', 'in_transit'] } },
              select: {
                booking_id: true,
                booking_reference: true,
                pickup_city: true,
                drop_city: true,
                status: true,
                created_at: true,
              },
              orderBy: { created_at: 'desc' },
              take: 1,
            },
            // Needed by the Booking Details "Assign Driver / Send Quote" UX,
            // which surfaces each driver's vehicle assignment status.
            currentVehicle: {
              select: {
                vehicle_id: true,
                vehicle_number: true,
                vehicle_type: true,
                vehicle_name: true,
                body_type: true,
                capacity_kg: true,
                capacity_volume: true,
                is_available: true,
                current_status: true,
              },
            },
            // Include the first operational active trip's vehicle for drivers
            // who have no profile vehicle but have an active trip with a vehicle.
            // NOTE: `operationalActiveTripWhere` is a Driver-level where clause
            // ({ trips: { some: ... } }). The nested `include.trips.where` needs
            // the inner TripWhereInput, otherwise Prisma rejects it with
            // "Unknown argument 'trips'".
            trips: {
              where: operationalActiveTripWhere.trips.some,
              take: 3,
              orderBy: { created_at: 'desc' },
              select: {
                trip_id: true,
                trip_number: true,
                status: true,
                trip_date: true,
                created_at: true,
                vehicle_id: true,
                vehicle: {
                  select: {
                    vehicle_id: true,
                    vehicle_number: true,
                    vehicle_type: true,
                  },
                },
                vehicleHire: {
                  select: {
                    hire_id: true,
                  },
                },
                booking: { select: { booking_number: true } },
              },
            },
          },
          orderBy: { [field]: order },
          skip,
          take,
        }),
        db().driver.count({ where }),
      ]);
      return { drivers, total };
    }, 'findAll drivers');

return {
      drivers: result.drivers,
      pagination: {
        page: parsedPage,
        limit: take,
        total: result.total,
        pages: Math.ceil(result.total / take),
      },
    };
  }

  /**
   * List available drivers with their vehicles for the booking assignment UX.
   * Returns each driver plus an array of their vehicles (with availability),
   * so the frontend renders Search → Expandable Driver Card → Assign without
   * a second API call. Supports pagination + search + availability filter.
   *
   * @param {Object} filters { page, limit, search, onlyAvailable }
   * @returns {Promise<{drivers: Array, pagination: Object}>}
   */
  async findAllWithVehicles(filters = {}) {
    const {
      page = 1,
      limit = 20,
      search = '',
      onlyAvailable = false,
    } = filters;

    const { page: parsedPage, limit: take, skip } = parsePagination({ page, limit }, {
      defaultLimit: 20,
      maxLimit: 100,
    });

    const where = {};

    // Only return drivers that can be assigned now (available + active)
    if (onlyAvailable) {
      where.is_available = true;
      where.status = 'available';
    }

    // Search across driver identity fields
    if (search) {
      const searchTerm = String(search).trim();
      where.OR = [
        { driver_code: { contains: searchTerm, mode: 'insensitive' } },
        { driver_name: { contains: searchTerm, mode: 'insensitive' } },
        { mobile: { contains: searchTerm } },
        { city: { contains: searchTerm, mode: 'insensitive' } },
      ];
    }

    const result = await withRetry(async () => {
      const [drivers, total] = await Promise.all([
        db().driver.findMany({
          where,
          include: {
            user: {
              select: {
                first_name: true,
                last_name: true,
                phone: true,
              },
            },
            transportOwner: {
              select: {
                owner_id: true,
                owner_name: true,
                company_name: true,
                owner_type: true,
              },
            },
            // Driver's currently assigned vehicle (first-class entity)
            currentVehicle: {
              select: {
                vehicle_id: true,
                vehicle_number: true,
                vehicle_type: true,
                vehicle_name: true,
                capacity_kg: true,
                capacity_volume: true,
                is_available: true,
                current_status: true,
              },
            },
          },
          orderBy: { created_at: 'desc' },
          skip,
          take,
        }),
        db().driver.count({ where }),
      ]);
      return { drivers, total };
    }, 'findAllWithVehicles drivers');

    return {
      drivers: result.drivers,
      pagination: {
        page: parsedPage,
        limit: take,
        total: result.total,
        pages: Math.ceil(result.total / take),
      },
    };
  }

/**
   * Scalable driver lookup for the Booking Assignment picker (10,000+ drivers).
   * Server-side pagination + search + filters + trip stats. Only a bounded
   * page of drivers is ever loaded into memory — never the full table.
   *
   * Each returned driver includes:
   *   - assigned vehicle (first transportVehicle) — one-driver-one-vehicle rule
   *   - todayTrips (bookings created today for this driver)
   *   - lifetime trips (total_deliveries)
   *
   * @param {Object} filters
   *   page, limit, search, status, vehicle_type, min_rating
   * @returns {Promise<{drivers: Array, pagination: Object}>}
   */
  async findAssignable(filters = {}) {
    const {
      page = 1,
      limit = 20,
      search = '',
      status = '',
      vehicle_type = '',
      min_rating = 0,
    } = filters;

    const { page: parsedPage, limit: take, skip } = parsePagination({ page, limit }, {
      defaultLimit: 20,
      maxLimit: 100,
    });

    const where = {};

// Filter by status (available / on_trip / inactive)
    if (status) {
      where.status = status;
      // Keep is_available in sync with status for the picker's availability
      if (status === 'available') where.is_available = true;
      else if (status === 'on_trip' || status === 'inactive') where.is_available = false;
    }

    // A driver who is ALREADY RESERVED for another booking's PENDING quote
    // must NOT be offered in the assignment picker. This prevents the same
    // driver from being double-booked across two quotes that are both awaiting
    // customer approval. Drivers are released when the quote is rejected,
    // expires, or the reservation is converted on customer acceptance.
    where.NOT = {
      bookings: {
        some: {
          status: 'quote_sent',
          quote_status: 'SENT',
        },
      },
    };

    // Filter by vehicle type — the driver's registered vehicle lives on the
    // real one-driver-one-vehicle relation `Driver.currentVehicle`
    // (TransportVehicle via Driver.current_vehicle_id). The Driver table has
    // NO denormalized vehicle_type/vehicle_number columns, so this MUST be a
    // relation filter or Prisma throws "Unknown argument `vehicle_type`".
    if (vehicle_type) {
      where.currentVehicle = {
        vehicle_type: { contains: String(vehicle_type).trim(), mode: 'insensitive' },
      };
    }

    // Filter by minimum rating (drivers with rating >= min_rating)
    if (min_rating && Number(min_rating) > 0) {
      where.rating = { gte: Number(min_rating) };
    }

// Server-side search across identity + the driver's registered vehicle.
// Indexed on driver_code, mobile and driver_name; vehicle number/type are
// reached through the real `currentVehicle` relation.
if (search) {
  const searchTerm = String(search).trim();
  where.OR = [
    { driver_code: { contains: searchTerm, mode: 'insensitive' } },
    { driver_name: { contains: searchTerm, mode: 'insensitive' } },
    { mobile: { contains: searchTerm } },
    { alternate_mobile: { contains: searchTerm } },
    { currentVehicle: { vehicle_number: { contains: searchTerm, mode: 'insensitive' } } },
    { currentVehicle: { vehicle_type: { contains: searchTerm, mode: 'insensitive' } } },
    { transportOwner: { owner_name: { contains: searchTerm, mode: 'insensitive' } } },
  ];
}

    const todayStart = new Date();
    todayStart.setHours(0, 0, 0, 0);

    const result = await withRetry(async () => {
      const [drivers, total] = await Promise.all([
db().driver.findMany({
          where,
          include: {
            user: {
              select: {
                first_name: true,
                last_name: true,
                phone: true,
              },
            },
            transportOwner: {
              select: {
                owner_id: true,
                owner_name: true,
                company_name: true,
                owner_type: true,
                mobile: true,
              },
            },
            currentPartner: {
              select: {
                partner_id: true,
                partner_name: true,
                company_name: true,
              },
            },
            // Today's trips: bookings created today for this driver.
            _count: {
              select: {
                bookings: {
                  where: {
                    created_at: { gte: todayStart },
                  },
                },
              },
            },
            // The driver's registered vehicle (one-driver-one-vehicle).
            // This is the REAL relation: Driver.current_vehicle_id →
            // TransportVehicle. There is no `transportVehicles` list relation
            // on Driver — including one made every call throw
            // "Unknown field `transportVehicles`" and 500 to the picker.
            currentVehicle: {
              select: {
                vehicle_id: true,
                vehicle_number: true,
                vehicle_type: true,
                capacity_kg: true,
                capacity_volume: true,
                body_type: true,
                current_status: true,
                is_available: true,
              },
            },
          },
          orderBy: { created_at: 'desc' },
          skip,
          take,
        }),
        db().driver.count({ where }),
      ]);
      return { drivers, total };
    }, 'findAssignable drivers');

// Flatten the shape for the picker.
//
// The driver's registered vehicle is the REAL one-driver-one-vehicle
// relation `currentVehicle` (Driver.current_vehicle_id → TransportVehicle).
// It is resolved in the SAME query as the driver, so the UI never needs a
// second request just to show who drives which truck.
//
// `vehicle` is null when the driver has no vehicle registered — the UI
// renders a clear "no vehicle" state instead of a fabricated one.
// `todayTrips` comes from _count.bookings; lifetime trips from
// total_deliveries. Owner/partner are surfaced where the real rows exist.
const drivers = result.drivers.map((d) => {
  const v = d.currentVehicle || null;
  const owner = d.transportOwner || null;
  const partner = d.currentPartner || null;
  return {
    driver_id: d.driver_id,
    driver_code: d.driver_code,
    driver_name: d.driver_name,
    mobile: d.mobile,
    alternate_mobile: d.alternate_mobile,
    status: d.status,
    is_available: d.is_available,
    rating: d.rating,
    total_deliveries: d.total_deliveries || 0,
    todayTrips: d._count?.bookings ?? 0,
    vehicle: v
      ? {
          vehicle_id: v.vehicle_id,
          vehicle_number: v.vehicle_number,
          vehicle_type: v.vehicle_type,
          capacity_kg: v.capacity_kg ?? null,
          capacity_volume: v.capacity_volume ?? null,
          body_type: v.body_type ?? null,
          current_status: v.current_status ?? null,
          is_available: v.is_available ?? null,
        }
      : null,
    owner: owner
      ? {
          owner_id: owner.owner_id,
          owner_name: owner.owner_name,
          company_name: owner.company_name,
          owner_type: owner.owner_type,
          mobile: owner.mobile,
        }
      : null,
    partner: partner
      ? {
          partner_id: partner.partner_id,
          partner_name: partner.partner_name,
          company_name: partner.company_name,
        }
      : null,
    // Convenience label so the UI can show owner/partner without branching.
    owner_name: owner?.owner_name || partner?.partner_name || null,
  };
});

    return {
      drivers,
      pagination: {
        page: parsedPage,
        limit: take,
        total: result.total,
        pages: Math.ceil(result.total / take),
      },
    };
  }

  /**
   * Get a driver's current status (available / on_trip / inactive).
   */
  async findStatus(driverId, tx = null) {
    const client = tx || db();
    return await client.driver.findUnique({
      where: { driver_id: driverId },
      select: { status: true },
    });
  }

  /**
   * Update driver by ID.
   */
  async update(driverId, data, tx = null) {
    const client = tx || db();
    return await client.driver.update({
      where: { driver_id: driverId },
      data,
    });
  }

/**
   * Delete driver by ID.
   */
  async delete(driverId, tx = null) {
    const client = tx || db();
    return await client.driver.delete({
      where: { driver_id: driverId },
    });
  }

  /**
   * Build a dependency summary for a driver so the service can decide
   * whether hard deletion is safe. Counts are grouped by "protected"
   * (active/operational/financial) vs "historical" (safe to retain).
   *
   * Verified against the actual schema (0_init/migration.sql):
   *   - bookings.driver_id          → SET NULL on Driver delete
   *   - deliveries.driver_id        → SET NULL
   *   - booking_assignments         → SET NULL (assigned_driver_id)
   *   - reservations.driver_id      → SET NULL
   *   - transport_vehicles.driver_id→ SET NULL
   *   - driver_transactions         → CASCADE
   *   - driver_timeline             → CASCADE
   *   - driver_assignments          → CASCADE
   *   - users                       → CASCADE (driver's user account)
   *
   * @param {number} driverId
   * @param {object} [tx] optional transaction client
   */
  async findDependencySummary(driverId, tx = null) {
    const client = tx || db();

    const ACTIVE_BOOKING_STATUSES = ['confirmed', 'driver_assigned', 'pickup_completed', 'in_transit'];
    const ACTIVE_DELIVERY_STATUSES = ['booking_confirmed', 'driver_assigned', 'pickup_in_progress', 'pickup_completed', 'in_transit', 'out_for_delivery'];

    const [
      activeBookings,
      activeReservations,
      activeAssignments,
      activeDeliveries,
      transportVehicles,
      hasFinancialRecords,
      hasBookings,
      hasReservations,
    ] = await Promise.all([
      client.booking.count({
        where: { driver_id: driverId, status: { in: ACTIVE_BOOKING_STATUSES } },
      }),
      client.reservation.count({
        where: { driver_id: driverId, status: 'ACTIVE' },
      }),
      client.bookingAssignment.count({
        where: { assigned_driver_id: driverId, assignment_status: 'active' },
      }),
      client.delivery.count({
        where: { driver_id: driverId, current_status: { in: ACTIVE_DELIVERY_STATUSES } },
      }),
      client.transportVehicle.count({ where: { driver_id: driverId } }),
      client.driverTransaction.count({ where: { driver_id: driverId } }),
      client.booking.count({ where: { driver_id: driverId } }),
      client.reservation.count({ where: { driver_id: driverId } }),
    ]);

    return {
      activeBookings,
      activeReservations,
      activeAssignments,
      activeDeliveries,
      transportVehicles,
      hasFinancialRecords: hasFinancialRecords > 0,
      hasBookings: hasBookings > 0,
      hasReservations: hasReservations > 0,
    };
  }

  /**
   * Hard-delete a driver inside the given transaction client.
   * Only call this after the service has verified the deletion is safe.
   * The DB FK actions (CASCADE for transactions/timeline/assignments,
   * SET NULL for bookings/deliveries/vehicles/reservations) are relied on
   * as verified from the schema. Booking history snapshots are preserved.
   */
  async hardDelete(driverId, tx) {
    return await tx.driver.delete({ where: { driver_id: driverId } });
  }

  /**
   * Get trip history for a driver.
   */
  async getTrips(driverId, filters = {}) {
    const { page = 1, limit = 20, status = '' } = filters;
    const { page: parsedPage, limit: take, skip } = parsePagination({ page, limit }, {
      defaultLimit: 20,
      maxLimit: 100,
    });

    const where = { driver_id: driverId };
    if (status) {
      where.status = status;
    }

    const [trips, total] = await Promise.all([
      db().booking.findMany({
        where,
        include: {
          delivery: {
            select: {
              current_status: true,
              status_description: true,
            },
          },
        },
        orderBy: { created_at: 'desc' },
        skip,
        take,
      }),
      db().booking.count({ where }),
    ]);

    // Calculate totals
    const revenueAgg = await db().booking.aggregate({
      where: {
        driver_id: driverId,
        status: { in: ['delivered', 'completed'] },
      },
      _sum: { final_price: true },
    });

    const distanceAgg = await db().booking.aggregate({
      where: {
        driver_id: driverId,
        status: { in: ['delivered', 'completed'] },
      },
      _sum: { estimated_distance_km: true },
    });

    return {
      trips,
      revenue: revenueAgg._sum.final_price || 0,
      totalDistance: distanceAgg._sum.estimated_distance_km || 0,
      pagination: {
        page: parsedPage,
        limit: take,
        total,
        pages: Math.ceil(total / take),
      },
    };
  }

  /**
   * Get timeline events for a driver.
   */
  async getTimeline(driverId) {
    return await db().driverTimeline.findMany({
      where: { driver_id: driverId },
      orderBy: { created_at: 'desc' },
      take: 50,
    });
  }

  /**
   * Create a timeline event.
   */
  async createTimelineEvent(data, tx = null) {
    const client = tx || db();
    return await client.driverTimeline.create({ data });
  }

  /**
   * Get driver KPIs for dashboard (simplified - no employee finance).
   * Uses the authoritative operational trip definition to ensure consistency
   * with Order/Trip Master active trip counts.
   * Buckets are mutually exclusive and exhaustive:
   *   TOTAL = AVAILABLE + ON_TRIP + NO_VEHICLE + INACTIVE
   * Priority: INACTIVE > ON_TRIP > AVAILABLE > NO_VEHICLE
   */
  async getDashboardStats() {
    const fleetReadiness = require('../utils/fleetReadiness');
    const now = new Date();
    const w = (state) => fleetReadiness.driverReadinessWhere(state, { now });

    // Run each count independently so a transient failure on one query
    // does not break the entire dashboard stats endpoint.
    const total = await db().driver.count().catch(() => 0);
    const readyToHire = await db().driver.count({ where: w('READY_TO_HIRE') }).catch(() => 0);
    const onTrip = await db().driver.count({ where: w('ON_TRIP') }).catch(() => 0);
    const noVehicle = await db().driver.count({ where: w('NO_VEHICLE') }).catch(() => 0);
    const docAlert = await db().driver.count({ where: w('DOC_ALERT') }).catch(() => 0);
    const inactive = await db().driver.count({ where: w('INACTIVE') }).catch(() => 0);
    let matchAvailable = 0;
    try {
      const matchWhere = await fleetReadiness.resolveDriverMatchAvailableWhere(db(), { now });
      matchAvailable = await db().driver.count({ where: matchWhere });
    } catch (err) {
      matchAvailable = 0;
    }

    // Canonical, exhaustive:
    //   total = readyToHire + onTrip + noVehicle + docAlert + inactive
    return {
      total,
      readyToHire,
      onTrip,
      noVehicle,
      docAlert,
      inactive,
      docAlertOrInactive: docAlert + inactive,
      matchAvailable,
      // Legacy alias kept additive; same predicate as canonical Ready to Hire.
      available: readyToHire,
      dlAlert: docAlert,
    };
  }

  /**
   * Record a transaction for a driver (advance, trip_payment, fuel, toll, recovery, other_expense).
   */
  async createTransaction(data) {
    const driver = await db().driver.findUnique({
      where: { driver_id: data.driver_id },
      select: { current_balance: true },
    });

    const balanceBefore = driver?.current_balance || 0;
    let balanceAfter = balanceBefore;

    const debitTypes = ['advance', 'fuel_expense', 'toll_expense', 'other_expense'];
    const isDebit = debitTypes.includes(data.transaction_type);

    if (isDebit) {
      balanceAfter = balanceBefore + parseFloat(data.amount);
    } else {
      balanceAfter = balanceBefore - parseFloat(data.amount);
    }

    const transaction = await db().driverTransaction.create({
      data: {
        driver_id: data.driver_id,
        transaction_type: data.transaction_type,
        amount: parseFloat(data.amount),
        balance_before: balanceBefore,
        balance_after: balanceAfter,
        description: data.description || null,
        reference_type: data.reference_type || null,
        reference_id: data.reference_id ? parseInt(data.reference_id) : null,
        payment_mode: data.payment_mode || 'cash',
        notes: data.notes || null,
        recorded_by: data.recorded_by || null,
      },
    });

    // Update driver balance
    await db().driver.update({
      where: { driver_id: data.driver_id },
      data: { current_balance: balanceAfter },
    });

    return transaction;
  }

  /**
   * Get transactions for a driver.
   */
  async getTransactions(driverId, filters = {}) {
    const { page = 1, limit = 50 } = filters;
    const { page: parsedPage, limit: take, skip } = parsePagination({ page, limit }, {
      defaultLimit: 50,
      maxLimit: 100,
    });

    const [transactions, total] = await Promise.all([
      db().driverTransaction.findMany({
        where: { driver_id: driverId },
        orderBy: { transaction_date: 'desc' },
        skip,
        take,
      }),
      db().driverTransaction.count({ where: { driver_id: driverId } }),
    ]);

    const debitAgg = await db().driverTransaction.aggregate({
      where: { driver_id: driverId, transaction_type: { in: ['advance', 'fuel_expense', 'toll_expense', 'other_expense'] } },
      _sum: { amount: true },
    });

    const creditAgg = await db().driverTransaction.aggregate({
      where: { driver_id: driverId, transaction_type: { in: ['trip_payment', 'recovery'] } },
      _sum: { amount: true },
    });

    // Get current balance
    const driver = await db().driver.findUnique({
      where: { driver_id: driverId },
      select: { current_balance: true },
    });

    return {
      transactions,
      summary: {
        totalDebit: debitAgg._sum.amount || 0,
        totalCredit: creditAgg._sum.amount || 0,
        currentBalance: driver?.current_balance || 0,
      },
      pagination: {
        page: parsedPage,
        limit: take,
        total,
        pages: Math.ceil(total / take),
      },
    };
  }

  /**
   * Soft delete a driver (set as inactive).
   */
  async softDelete(driverId, tx = null) {
    const client = tx || db();
    return await client.driver.update({
      where: { driver_id: driverId },
      data: { status: 'inactive', is_available: false },
    });
  }

  /**
   * Soft delete multiple drivers in one atomic statement (set as inactive).
   * Used by the bulk-delete endpoint so the frontend sends ONE request.
   */
  async bulkSoftDelete(driverIds, tx = null) {
    const client = tx || db();
    return await client.driver.updateMany({
      where: { driver_id: { in: driverIds } },
      data: { status: 'inactive', is_available: false },
    });
  }
}

module.exports = DriverRepository;
