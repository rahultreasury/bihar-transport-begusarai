/**
 * FleetAvailabilityService
 * ---------------------------------------------------------------------------
 * Single source of truth for fleet availability across:
 *   - Admin → Driver Management (Available card & filter)
 *   - Admin → Vehicle Management (Available card & filter)
 *   - Vehicle Hire (hireable fleet)
 *
 * AVAILABLE DEFINITION (Business Rule):
 * A driver and vehicle are correctly assigned to each other, both are
 * operationally eligible, and neither is currently occupied by an active trip.
 *
 * A driver without a vehicle is NOT available for dispatch.
 * A vehicle without a driver is NOT available for dispatch.
 * An assigned driver and vehicle currently on a trip are NOT available for dispatch.
 * Only a complete, eligible driver–vehicle pair can enter the Available category.
 */

const { prisma: defaultPrisma } = require('../config/prisma');
const {
  getOperationalActiveTripWhere,
  OPERATIONAL_TRIP_STATUSES,
} = require('../utils/operationalTripStatus');
const { ValidationError } = require('../utils/AppError');

// Statuses that represent an active trip occupying resources
const ACTIVE_TRIP_STATUSES = OPERATIONAL_TRIP_STATUSES;

// Bookings in these states consume the resource operationally
const ACTIVE_BOOKING_STATUSES = Object.freeze([
  'pickup_started',
  'pickup_completed',
  'in_transit',
  'out_for_delivery',
]);

// Vehicle Hire statuses that block availability
const ACTIVE_HIRE_STATUSES = Object.freeze(['CONFIRMED', 'ACTIVE']);

class FleetAvailabilityService {
  constructor(deps = {}) {
    this.prisma = deps.prisma || defaultPrisma;
  }

  /**
   * Get the Prisma where clause for vehicles with active trips
   */
  _activeTripWhere() {
    return getOperationalActiveTripWhere();
  }

  /**
   * Booking conflict where clause - conflicts with other driver's active bookings
   */
  _bookingConflictWhere(counterpartDriverId = null) {
    const driverId = this._normalizeId(counterpartDriverId);
    return {
      status: { in: ACTIVE_BOOKING_STATUSES },
      ...(driverId !== null ? { driver_id: { not: driverId } } : {}),
    };
  }

  /**
   * Vehicle Hire conflict where clause
   */
  _hireConflictWhere(counterpartDriverId = null, counterpartVehicleId = null) {
    const driverId = this._normalizeId(counterpartDriverId);
    const vehicleId = this._normalizeId(counterpartVehicleId);
    return {
      status: { in: ACTIVE_HIRE_STATUSES },
      ...(driverId !== null ? { driver_id: { not: driverId } } : {}),
      ...(vehicleId !== null ? { vehicle_id: { not: vehicleId } } : {}),
    };
  }

  /**
   * Normalize ID to integer or null
   */
  _normalizeId(value) {
    if (value === null || value === undefined || value === '') return null;
    const parsed = Number(value);
    return Number.isInteger(parsed) && parsed > 0 ? parsed : null;
  }

  /**
   * VEHICLE OPERATIONAL ELIGIBILITY
   * A vehicle is operationally eligible when:
   * 1. No assigned driver (driver_id: null)
   * 2. is_available: true
   * 3. current_status: 'available'
   * 4. No active trip
   * 5. No active vehicle assignment
   * 6. No conflicting active booking
   * 7. No conflicting active vehicle hire
   */
  _vehicleOperationalWhere(counterpartDriverId = null) {
    const bookingConflict = this._bookingConflictWhere(counterpartDriverId);
    const hireConflict = this._hireConflictWhere(counterpartDriverId);
    return {
      driver_id: null,
      is_available: true,
      current_status: 'available',
      trips: { none: this._activeTripWhere() },
      vehicleAssignments: { none: { status: 'active' } },
      vehicleHires: { none: hireConflict },
      NOT: { bookings: { some: bookingConflict } },
    };
  }

  /**
   * DRIVER OPERATIONAL ELIGIBILITY
   * A driver is operationally eligible when:
   * 1. No assigned vehicle (current_vehicle_id: null)
   * 2. is_available: true
   * 3. status: 'available'
   * 4. No active trip
   * 5. No active vehicle assignment
   * 6. No conflicting active booking
   * 7. No conflicting active vehicle hire
   */
  _driverOperationalWhere(counterpartVehicleId = null) {
    const vehicleId = this._normalizeId(counterpartVehicleId);
    const bookingConflict = {
      status: { in: ACTIVE_BOOKING_STATUSES },
      ...(vehicleId !== null ? { vehicle_id: { not: vehicleId } } : {}),
    };
    const hireConflict = this._hireConflictWhere(null, counterpartVehicleId);
    return {
      current_vehicle_id: null,
      is_available: true,
      status: 'available',
      trips: { none: this._activeTripWhere() },
      vehicleAssignments: { none: { status: 'active' } },
      vehicleHires: { none: hireConflict },
      NOT: { bookings: { some: bookingConflict } },
    };
  }

  /**
   * Check if a vehicle has an active driver assignment
   */
  _vehicleHasActiveAssignmentWhere() {
    return {
      OR: [
        { driver_id: { not: null } },
        { vehicleAssignments: { some: { status: 'active' } } },
      ],
    };
  }

  /**
   * Check if a driver has an active vehicle assignment
   */
  _driverHasActiveAssignmentWhere() {
    return {
      OR: [
        { current_vehicle_id: { not: null } },
        { vehicleAssignments: { some: { status: 'active' } } },
      ],
    };
  }

  /**
   * Check if vehicle is on active trip
   */
  _vehicleOnActiveTripWhere() {
    return { trips: { some: this._activeTripWhere() } };
  }

  /**
   * Check if driver is on active trip
   */
  _driverOnActiveTripWhere() {
    return { trips: { some: this._activeTripWhere() } };
  }

  /**
   * Check if vehicle has conflicting active booking
   */
  _vehicleHasConflictingBookingWhere(counterpartDriverId = null) {
    const bookingConflict = this._bookingConflictWhere(counterpartDriverId);
    return {
      NOT: this._vehicleHasActiveAssignmentWhere(),
      NOT: this._vehicleOnActiveTripWhere(),
      bookings: { some: bookingConflict },
    };
  }

  /**
   * Check if driver has conflicting active booking
   */
  _driverHasConflictingBookingWhere(counterpartVehicleId = null) {
    const vehicleId = this._normalizeId(counterpartVehicleId);
    const bookingConflict = {
      status: { in: ACTIVE_BOOKING_STATUSES },
      ...(vehicleId !== null ? { vehicle_id: { not: vehicleId } } : {}),
    };
    return {
      NOT: this._driverHasActiveAssignmentWhere(),
      NOT: this._driverOnActiveTripWhere(),
      bookings: { some: bookingConflict },
    };
  }

  /**
   * Check if vehicle has conflicting active hire
   */
  _vehicleHasActiveHireWhere(counterpartDriverId = null) {
    const hireConflict = this._hireConflictWhere(counterpartDriverId);
    return {
      NOT: this._vehicleHasActiveAssignmentWhere(),
      NOT: this._vehicleOnActiveTripWhere(),
      NOT: { bookings: { some: this._bookingConflictWhere(counterpartDriverId) } },
      vehicleHires: { some: hireConflict },
    };
  }

  /**
   * Check if driver has conflicting active hire
   */
  _driverHasActiveHireWhere(counterpartVehicleId = null) {
    const hireConflict = this._hireConflictWhere(null, counterpartVehicleId);
    const vehicleId = this._normalizeId(counterpartVehicleId);
    const bookingConflict = {
      status: { in: ACTIVE_BOOKING_STATUSES },
      ...(vehicleId !== null ? { vehicle_id: { not: vehicleId } } : {}),
    };
    return {
      NOT: this._driverHasActiveAssignmentWhere(),
      NOT: this._driverOnActiveTripWhere(),
      NOT: { bookings: { some: bookingConflict } },
      vehicleHires: { some: hireConflict },
    };
  }

  /**
   * Vehicle status unavailable where clause
   */
  _vehicleStatusUnavailableWhere() {
    return {
      OR: [
        { is_available: false },
        { is_available: null },
        { current_status: null },
        { current_status: { not: 'available' } },
      ],
    };
  }

  /**
   * Driver status unavailable where clause
   */
  _driverStatusUnavailableWhere() {
    return {
      OR: [
        { is_available: false },
        { is_available: null },
        { status: null },
        { status: { not: 'available' } },
      ],
    };
  }

  /**
   * CORE METHOD: Get complete fleet availability statistics
   * This is the single source of truth for all three sections
   */
  async getFleetAvailability() {
    const [
      // Vehicle counts
      totalVehicles,
      availableVehicles,
      unassignedVehicles,
      vehiclesOnTrip,
      vehiclesMaintenance,
      vehiclesInactive,
      vehiclesWithAssignment,
      vehiclesWithConflictingBooking,
      vehiclesWithActiveHire,

      // Driver counts
      totalDrivers,
      availableDrivers,
      unassignedDrivers,
      driversOnTrip,
      driversInactive,
      driversWithAssignment,
      driversWithConflictingBooking,
      driversWithActiveHire,

      // Eligible pairs (driver + vehicle both assigned and free)
      eligiblePairs,
    ] = await Promise.all([
      // Total vehicles
      this.prisma.transportVehicle.count(),

      // Available vehicles: operationally eligible + has assigned driver who is also operationally eligible
      this._countAvailableVehicles(),

      // Unassigned vehicles: no driver, not on trip, not maintenance/inactive
      this.prisma.transportVehicle.count({
        where: {
          AND: [
            { driver_id: null },
            { vehicleAssignments: { none: { status: 'active' } } },
            { trips: { none: this._activeTripWhere() } },
            { NOT: { current_status: { in: ['maintenance', 'inactive'] } } },
            { NOT: { current_status: null, is_available: false } },
            { NOT: { current_status: '', is_available: false } },
          ],
        },
      }),

      // Vehicles on active trip (with driver assigned)
      this.prisma.transportVehicle.count({
        where: {
          AND: [
            { trips: { some: this._activeTripWhere() } },
            { OR: [{ driver_id: { not: null } }, { vehicleAssignments: { some: { status: 'active' } } }] },
          ],
        },
      }),

      // Vehicles in maintenance
      this.prisma.transportVehicle.count({
        where: { current_status: 'maintenance' },
      }),

      // Vehicles inactive
      this.prisma.transportVehicle.count({
        where: {
          OR: [
            { current_status: 'inactive' },
            { current_status: null, is_available: false },
            { current_status: '', is_available: false },
          ],
        },
      }),

      // Vehicles with active assignment (but not on trip)
      this.prisma.transportVehicle.count({
        where: {
          AND: [
            this._vehicleHasActiveAssignmentWhere(),
            { NOT: { trips: { some: this._activeTripWhere() } } },
          ],
        },
      }),

      // Vehicles with conflicting booking (no assignment, no trip)
      this.prisma.transportVehicle.count({
        where: {
          AND: [
            { NOT: this._vehicleHasActiveAssignmentWhere() },
            { NOT: { trips: { some: this._activeTripWhere() } } },
            { bookings: { some: this._bookingConflictWhere() } },
          ],
        },
      }),

      // Vehicles with active hire (no assignment, no trip, no booking)
      this.prisma.transportVehicle.count({
        where: {
          AND: [
            { NOT: this._vehicleHasActiveAssignmentWhere() },
            { NOT: { trips: { some: this._activeTripWhere() } } },
            { NOT: { bookings: { some: this._bookingConflictWhere() } } },
            { vehicleHires: { some: { status: { in: ACTIVE_HIRE_STATUSES } } } },
          ],
        },
      }),

      // Total drivers
      this.prisma.driver.count(),

      // Available drivers: operationally eligible + has assigned vehicle that is operationally eligible
      this._countAvailableDrivers(),

      // Unassigned drivers: no vehicle, available status
      this.prisma.driver.count({
        where: {
          AND: [
            { current_vehicle_id: null },
            { vehicleAssignments: { none: { status: 'active' } } },
            { status: 'available' },
            { is_available: true },
            { trips: { none: this._activeTripWhere() } },
          ],
        },
      }),

      // Drivers on active trip
      this.prisma.driver.count({
        where: {
          AND: [
            { trips: { some: this._activeTripWhere() } },
            { OR: [{ current_vehicle_id: { not: null } }, { vehicleAssignments: { some: { status: 'active' } } }] },
          ],
        },
      }),

      // Drivers inactive
      this.prisma.driver.count({
        where: {
          OR: [
            { status: 'inactive' },
            { is_available: false },
            { status: null, is_available: false },
            { status: '', is_available: false },
          ],
        },
      }),

      // Drivers with active assignment (but not on trip)
      this.prisma.driver.count({
        where: {
          AND: [
            this._driverHasActiveAssignmentWhere(),
            { NOT: { trips: { some: this._activeTripWhere() } } },
          ],
        },
      }),

      // Drivers with conflicting booking
      this.prisma.driver.count({
        where: {
          AND: [
            { NOT: this._driverHasActiveAssignmentWhere() },
            { NOT: { trips: { some: this._activeTripWhere() } } },
            { bookings: { some: this._bookingConflictWhere() } },
          ],
        },
      }),

      // Drivers with active hire
      this.prisma.driver.count({
        where: {
          AND: [
            { NOT: this._driverHasActiveAssignmentWhere() },
            { NOT: { trips: { some: this._activeTripWhere() } } },
            { NOT: { bookings: { some: this._bookingConflictWhere() } } },
            { vehicleHires: { some: { status: { in: ACTIVE_HIRE_STATUSES } } } },
          ],
        },
      }),

      // Eligible pairs: count of complete driver-vehicle pairs ready for dispatch
      this._countEligiblePairs(),
    ]);

    return {
      vehicles: {
        total: totalVehicles,
        available: availableVehicles,
        unassigned: unassignedVehicles,
        onTrip: vehiclesOnTrip,
        maintenance: vehiclesMaintenance,
        inactive: vehiclesInactive,
        withAssignment: vehiclesWithAssignment,
        withConflictingBooking: vehiclesWithConflictingBooking,
        withActiveHire: vehiclesWithActiveHire,
      },
      drivers: {
        total: totalDrivers,
        available: availableDrivers,
        unassigned: unassignedDrivers,
        onTrip: driversOnTrip,
        inactive: driversInactive,
        withAssignment: driversWithAssignment,
        withConflictingBooking: driversWithConflictingBooking,
        withActiveHire: driversWithActiveHire,
      },
      fleet: {
        readyToDispatch: eligiblePairs,
      },
    };
  }

  /**
   * Count vehicles that are "Available" - operationally eligible AND have an assigned driver who is also eligible
   */
  async _countAvailableVehicles() {
    const availableVehicles = await this.prisma.transportVehicle.count({
      where: {
        AND: [
          { driver_id: { not: null } },
          { is_available: true },
          { current_status: 'available' },
          { trips: { none: this._activeTripWhere() } },
          { vehicleHires: { none: { status: { in: ACTIVE_HIRE_STATUSES } } } },
          { NOT: { bookings: { some: this._bookingConflictWhere() } } },
          // Driver must also be eligible and assigned to this vehicle
          {
            driver: {
              current_vehicle_id: { not: null }, // Must point to this vehicle (enforced by join)
              is_available: true,
              status: 'available',
              trips: { none: this._activeTripWhere() },
              vehicleHires: { none: { status: { in: ACTIVE_HIRE_STATUSES } } },
              NOT: { bookings: { some: this._bookingConflictWhere() } },
            },
          },
        ],
      },
    });

    return availableVehicles;
  }

  /**
   * Count drivers that are "Available" - operationally eligible AND have an assigned vehicle that is also eligible
   */
  async _countAvailableDrivers() {
    const availableDrivers = await this.prisma.driver.count({
      where: {
        AND: [
          { current_vehicle_id: { not: null } },
          { is_available: true },
          { status: 'available' },
          { trips: { none: this._activeTripWhere() } },
          { vehicleHires: { none: { status: { in: ACTIVE_HIRE_STATUSES } } } },
          { NOT: { bookings: { some: this._bookingConflictWhere() } } },
          // Vehicle must also be eligible and assigned to this driver
          {
            currentVehicle: {
              driver_id: { not: null },
              is_available: true,
              current_status: 'available',
              trips: { none: this._activeTripWhere() },
              vehicleHires: { none: { status: { in: ACTIVE_HIRE_STATUSES } } },
              NOT: { bookings: { some: this._bookingConflictWhere() } },
            },
          },
        ],
      },
    });

    return availableDrivers;
  }

  /**
   * Count eligible driver-vehicle pairs (both assigned to each other and both free)
   * This should equal availableVehicles and availableDrivers
   */
  async _countEligiblePairs() {
    // Count vehicles with drivers where both are operationally free
    return this.prisma.transportVehicle.count({
      where: {
        AND: [
          { driver_id: { not: null } },
          { is_available: true },
          { current_status: 'available' },
          { trips: { none: this._activeTripWhere() } },
          { vehicleHires: { none: { status: { in: ACTIVE_HIRE_STATUSES } } } },
          { NOT: { bookings: { some: this._bookingConflictWhere() } } },
          {
            driver: {
              current_vehicle_id: { not: null },
              is_available: true,
              status: 'available',
              trips: { none: this._activeTripWhere() },
              vehicleHires: { none: { status: { in: ACTIVE_HIRE_STATUSES } } },
              NOT: { bookings: { some: this._bookingConflictWhere() } },
            },
          },
        ],
      },
    });
  }

  /**
   * Get complete list of eligible driver-vehicle pairs (both assigned to each other and both free).
   * Returns pairedUnits[] with cross-linked DTO, plus derived vehicles[]/drivers[]/owners[].
   * Strict 3-condition pairing: vehicle + driver both operationally free + mutually assigned.
   * Supports optional search q (case-insensitive across vehicle/driver/owner fields) and ownerId filter.
   */
  async getPairedUnits({ page = 1, limit = 20, search = '', ownerId = null }) {
    const skip = (page - 1) * limit;
    const take = Math.min(limit, 100);

    // ── Base where conditions (operational eligibility) ─────────────────────
    const activeTrip = this._activeTripWhere();

    const vehicleBaseWhere = {
      driver_id: { not: null },
      is_available: true,
      current_status: 'available',
      trips: { none: activeTrip },
      vehicleHires: { none: { status: { in: ACTIVE_HIRE_STATUSES } } },
      NOT: { bookings: { some: this._bookingConflictWhere() } },
    };

    const driverBaseWhere = {
      current_vehicle_id: { not: null },
      is_available: true,
      status: 'available',
      trips: { none: activeTrip },
      vehicleHires: { none: { status: { in: ACTIVE_HIRE_STATUSES } } },
      NOT: { bookings: { some: this._bookingConflictWhere() } },
    };

    // ── Add owner filter ──────────────────────────────────────────────────
    if (ownerId) {
      vehicleBaseWhere.owner_id = ownerId;
      // driver transport_owner_id filter: vehicles sharing same owner
      driverBaseWhere.transport_owner_id = ownerId;
    }

    // ── Fetch all candidate vehicles + drivers (unfiltered by pairing) ──────
    // The Prisma client enriches rows via include (driver / owner / currentVehicle).
    const [vehiclesRaw, driversRaw] = await Promise.all([
      this.prisma.transportVehicle.findMany({
        where: vehicleBaseWhere,
        orderBy: { vehicle_number: 'asc' },
        take: Math.max(skip + take, 100),
        include: { driver: true, owner: true },
      }),
      this.prisma.driver.findMany({
        where: driverBaseWhere,
        orderBy: { driver_name: 'asc' },
        take: Math.max(skip + take, 100),
        include: { currentVehicle: true },
      }),
    ]);

    // ── Inner-join: keep only mutually paired vehicles + drivers ──────────────
    const driverById = new Map(driversRaw.map((d) => [d.driver_id, d]));
    const paired = [];
    for (const v of vehiclesRaw) {
      // Only drivers that passed driverBaseWhere (available + status='available') are eligible
      const d = driverById.get(v.driver_id);
      if (!d) continue;

      // Driver must point back at this vehicle for a true pair
      if (d.current_vehicle_id !== v.vehicle_id) continue;

      // Build paired unit DTO
      const vehicleSize = v.vehicle_size ?? v.capacity_kg ?? null;
      const driverPhone = (d.mobile || '').replace(/[^\d+]/g, '') || null;
      const driverLicense = d.license_number || null;

      // Owner: prefer vehicle's owner, then driver's owner
      let ownerIdVal = v.owner_id;
      let ownerNameVal = v.owner?.owner_name || null;
      let ownerPhoneVal = v.owner?.mobile || null;
      let ownerGstVal = v.owner?.gstin || null;

      paired.push({
        vehicleId: v.vehicle_id,
        vehicleNumber: v.vehicle_number,
        vehicleType: v.vehicle_type,
        vehicleSize: vehicleSize,
        vehicleName: v.vehicle_name,
        driverId: d.driver_id,
        driverName: d.driver_name,
        driverPhone: driverPhone,
        driverLicense: driverLicense,
        ownerId: ownerIdVal,
        ownerName: ownerNameVal,
        ownerPhone: ownerPhoneVal,
        ownerGst: ownerGstVal,
        status: 'READY_FOR_DISPATCH',
      });
    }

    // ── Derive vehicles[]/drivers[]/owners[] from pairedUnits ────────────────
    const vehicles = paired.map((p) => ({
      vehicleId: p.vehicleId,
      vehicleNumber: p.vehicleNumber,
      vehicleType: p.vehicleType,
      vehicleSize: p.vehicleSize,
      vehicleName: p.vehicleName,
    }));

    const drivers = paired.map((p) => ({
      driverId: p.driverId,
      driverName: p.driverName,
      driverPhone: p.driverPhone,
      driverLicense: p.driverLicense,
    }));

    // owners only if at least 1 ready pair + readyPairCount
    const ownerMap = new Map();
    for (const p of paired) {
      const oId = String(p.ownerId);
      if (!ownerMap.has(oId)) {
        ownerMap.set(oId, {
          ownerId: p.ownerId,
          ownerName: p.ownerName,
          ownerPhone: p.ownerPhone,
          ownerGst: p.ownerGst,
          readyPairCount: 0,
        });
      }
      ownerMap.get(oId).readyPairCount += 1;
    }
    const owners = Array.from(ownerMap.values());

    // ── Search q filter (case-insensitive across pairedUnits fields) ────────
    let filtered = paired;
    if (search) {
      const needle = String(search).toLowerCase();
      filtered = paired.filter((p) =>
        p.vehicleNumber.toLowerCase().includes(needle) ||
        p.vehicleType.toLowerCase().includes(needle) ||
        (p.vehicleSize != null && String(p.vehicleSize).toLowerCase().includes(needle)) ||
        p.vehicleName.toLowerCase().includes(needle) ||
        p.driverName.toLowerCase().includes(needle) ||
        (p.driverPhone != null && p.driverPhone.toLowerCase().includes(needle)) ||
        p.ownerName.toLowerCase().includes(needle) ||
        (p.ownerPhone != null && p.ownerPhone.toLowerCase().includes(needle))
      );
    }

    // ── Pagination ──────────────────────────────────────────────────────────
    const pageData = filtered.slice(skip, skip + take);
    const pageTotal = filtered.length;

    return {
      data: pageData,
      pagination: {
        page,
        limit,
        total: pageTotal,
        pages: Math.ceil(pageTotal / limit),
      },
      readyPairCount: owners.length > 0 ? owners[0]?.readyPairCount ?? paired.length : paired.length,
    };
  }

  /**
   * Get paginated list of available vehicles (with eligible assigned drivers)
   * Used by Admin Vehicle Management "Available" filter
   */
  async getAvailableVehicles({ page = 1, limit = 20, search = '', ownerId = null, type = '' }) {
    const skip = (page - 1) * limit;
    const take = Math.min(limit, 100);

    const where = {
      AND: [
        { driver_id: { not: null } },
        { is_available: true },
        { current_status: 'available' },
        { trips: { none: this._activeTripWhere() } },
        { vehicleHires: { none: { status: { in: ACTIVE_HIRE_STATUSES } } } },
        { NOT: { bookings: { some: this._bookingConflictWhere() } } },
        // Driver must also be eligible and assigned to this vehicle
        {
          driver: {
            current_vehicle_id: { not: null }, // Must point to this vehicle (enforced by join)
            is_available: true,
            status: 'available',
            trips: { none: this._activeTripWhere() },
            vehicleHires: { none: { status: { in: ACTIVE_HIRE_STATUSES } } },
            NOT: { bookings: { some: this._bookingConflictWhere() } },
          },
        },
        ...(ownerId ? [{ owner_id: ownerId }] : []),
        ...(search
          ? [{
              OR: [
                { vehicle_number: { contains: search, mode: 'insensitive' } },
                { vehicle_name: { contains: search, mode: 'insensitive' } },
                { vehicle_type: { contains: search, mode: 'insensitive' } },
                { driver: { driver_name: { contains: search, mode: 'insensitive' } } },
                { driver: { driver_code: { contains: search, mode: 'insensitive' } } },
                { driver: { mobile: { contains: search } } },
              ],
            }]
          : []),
      ],
    };

    const [pairs, total] = await Promise.all([
      this.prisma.transportVehicle.findMany({
        where,
        skip,
        take,
        orderBy: { vehicle_number: 'asc' },
        include: {
          driver: {
            include: {
              user: { select: { first_name: true, last_name: true, phone: true } },
            },
          },
          owner: {
            select: { owner_id: true, owner_name: true, company_name: true, mobile: true },
          },
        },
      }),
      this.prisma.transportVehicle.count({ where }),
    ]);

    return {
      data: pairs.map((v) => ({
        vehicle: {
          vehicle_id: v.vehicle_id,
          vehicle_number: v.vehicle_number,
          vehicle_type: v.vehicle_type,
          vehicle_name: v.vehicle_name,
          capacity_kg: v.capacity_kg,
          capacity_volume: v.capacity_volume,
        },
        driver: v.driver ? {
          driver_id: v.driver.driver_id,
          driver_name: v.driver.driver_name,
          driver_code: v.driver.driver_code,
          mobile: v.driver.mobile,
          user: v.driver.user,
        } : null,
        owner: v.owner,
        operational_status: 'available',
      })),
      pagination: {
        page,
        limit,
        total,
        pages: Math.ceil(total / limit),
      },
    };
  }

  /**
   * Get paginated list of available vehicles (with eligible assigned drivers)
   * Used by Admin Vehicle Management "Available" filter
   */
  async getAvailableVehicles({ page = 1, limit = 20, search = '', ownerId = null, type = '' }) {
    const skip = (page - 1) * limit;
    const take = Math.min(limit, 100);

    const where = {
      AND: [
        { driver_id: { not: null } },
        { is_available: true },
        { current_status: 'available' },
        { trips: { none: this._activeTripWhere() } },
        { vehicleHires: { none: { status: { in: ACTIVE_HIRE_STATUSES } } } },
        { NOT: { bookings: { some: this._bookingConflictWhere() } } },
        // Driver must also be eligible and assigned to this vehicle
        {
          driver: {
            current_vehicle_id: { not: null },
            is_available: true,
            status: 'available',
            trips: { none: this._activeTripWhere() },
            vehicleHires: { none: { status: { in: ACTIVE_HIRE_STATUSES } } },
            NOT: { bookings: { some: this._bookingConflictWhere() } },
          },
        },
        ...(ownerId ? [{ owner_id: ownerId }] : []),
        ...(type ? [{ vehicle_type: type }] : []),
        ...(search
          ? [{
              OR: [
                { vehicle_number: { contains: search, mode: 'insensitive' } },
                { vehicle_name: { contains: search, mode: 'insensitive' } },
                { vehicle_type: { contains: search, mode: 'insensitive' } },
                { driver: { driver_name: { contains: search, mode: 'insensitive' } } },
                { driver: { driver_code: { contains: search, mode: 'insensitive' } } },
                { driver: { mobile: { contains: search } } },
              ],
            }]
          : []),
      ],
    };

    const [vehicles, total] = await Promise.all([
      this.prisma.transportVehicle.findMany({
        where,
        skip,
        take,
        orderBy: { created_at: 'desc' },
        include: {
          owner: {
            select: {
              owner_id: true,
              owner_name: true,
              company_name: true,
              mobile: true,
            },
          },
          driver: {
            include: {
              user: {
                select: {
                  first_name: true,
                  last_name: true,
                  phone: true,
                },
              },
            },
          },
          sourcePartner: {
            select: {
              partner_id: true,
              partner_code: true,
              partner_name: true,
            },
          },
          trips: {
            where: this._activeTripWhere(),
            select: { trip_id: true },
            take: 1,
          },
        },
      }),
      this.prisma.transportVehicle.count({ where }),
    ]);

    return {
      data: vehicles.map((v) => this._formatVehicleForListing(v)),
      pagination: {
        page,
        limit,
        total,
        pages: Math.ceil(total / limit),
      },
    };
  }

  _formatVehicleForListing(v) {
    const driver = v.driver;
    const documentState = this._computeDocumentStatus(v);
    const hasActiveTrip = v.trips && v.trips.length > 0;
    let operationalStatus;
    if (hasActiveTrip) {
      operationalStatus = 'on_trip';
    } else if (v.current_status === 'available' || (v.current_status == null || v.current_status === '') && v.is_available) {
      operationalStatus = 'available';
    } else if (v.current_status === 'maintenance') {
      operationalStatus = 'maintenance';
    } else if (v.current_status === 'assigned') {
      operationalStatus = 'on_trip';
    } else {
      operationalStatus = 'inactive';
    }
    return {
      vehicle_id: v.vehicle_id,
      driver_id: v.driver_id,
      owner_id: v.owner_id,
      vehicle_number: v.vehicle_number,
      vehicle_code: v.vehicle_code,
      vehicle_name: v.vehicle_name,
      vehicle_type: v.vehicle_type,
      body_type: v.body_type,
      capacity_kg: v.capacity_kg,
      capacity_volume: v.capacity_volume,
      current_status: v.current_status,
      is_available: v.is_available,
      base_location: v.base_location,
      owner: v.owner,
      driver: driver ? {
        driver_id: driver.driver_id,
        driver_code: driver.driver_code,
        driver_name: driver.driver_name,
        mobile: driver.mobile,
        status: driver.status,
        is_available: driver.is_available,
        transport_owner_id: driver.transport_owner_id,
        current_vehicle_id: driver.current_vehicle_id,
        user: driver.user,
      } : null,
      sourcePartner: v.sourcePartner,
      trips: v.trips,
      document_status: documentState,
      operational_status: operationalStatus,
      has_active_trip: hasActiveTrip,
    };
  }

  _computeDocumentStatus(v) {
    const CRITICAL_EXPIRY_FIELDS = ['insurance_expiry', 'fitness_expiry', 'permit_expiry'];
    const today = new Date();
    const todayValue = today.toISOString().slice(0, 10);
    const expiringAt = new Date(today);
    expiringAt.setDate(today.getDate() + 30);
    const expiringAtValue = expiringAt.toISOString().slice(0, 10);
    
    let hasExpired = false;
    let hasExpiring = false;
    let hasValid = false;
    let hasMissing = false;
    
    for (const field of CRITICAL_EXPIRY_FIELDS) {
      const value = v[field];
      if (!value || value === '') {
        hasMissing = true;
      } else {
        const expiryValue = String(value).slice(0, 10);
        if (expiryValue < todayValue) {
          hasExpired = true;
        } else if (expiryValue <= expiringAtValue) {
          hasExpiring = true;
        } else {
          hasValid = true;
        }
      }
    }
    
    if (hasExpired) return 'expired';
    if (hasExpiring) return 'expiring';
    if (hasMissing) return 'missing';
    return 'valid';
  }

  /**
   * Get available vehicles for a specific driver (used by assignment)
   */
  async getAvailableVehiclesForDriver(driverId, { page = 1, limit = 20, search = '', section = 'available' }) {
    const driver = await this.prisma.driver.findUnique({
      where: { driver_id: driverId },
      select: { transport_owner_id: true },
    });

    if (!driver) {
      throw new ValidationError('Driver not found');
    }

    const counterpartOwnerId = driver.transport_owner_id;

    // Build where clause based on section
    let where;
    switch (section) {
      case 'available':
        // Same owner, operationally eligible
        where = {
          AND: [
            this._vehicleOperationalWhere(),
            { owner_id: counterpartOwnerId },
            ...(search ? [{ OR: [
              { vehicle_number: { contains: search, mode: 'insensitive' } },
              { vehicle_name: { contains: search, mode: 'insensitive' } },
              { vehicle_type: { contains: search, mode: 'insensitive' } },
            ]}] : []),
          ],
        };
        break;
      case 'owner_review':
        // Ownerless vehicles, operationally eligible
        where = {
          AND: [
            this._vehicleOperationalWhere(),
            { owner_id: null },
            ...(search ? [{ OR: [
              { vehicle_number: { contains: search, mode: 'insensitive' } },
              { vehicle_name: { contains: search, mode: 'insensitive' } },
              { vehicle_type: { contains: search, mode: 'insensitive' } },
            ]}] : []),
          ],
        };
        break;
      case 'incompatible_owner':
        // Different owner, operationally eligible
        where = {
          AND: [
            this._vehicleOperationalWhere(),
            { owner_id: { not: null, not: counterpartOwnerId } },
            ...(search ? [{ OR: [
              { vehicle_number: { contains: search, mode: 'insensitive' } },
              { vehicle_name: { contains: search, mode: 'insensitive' } },
              { vehicle_type: { contains: search, mode: 'insensitive' } },
            ]}] : []),
          ],
        };
        break;
      case 'unavailable':
        // Operationally ineligible
        where = {
          AND: [
            this._vehicleNotOperationalWhere(),
            ...(search ? [{ OR: [
              { vehicle_number: { contains: search, mode: 'insensitive' } },
              { vehicle_name: { contains: search, mode: 'insensitive' } },
              { vehicle_type: { contains: search, mode: 'insensitive' } },
            ]}] : []),
          ],
        };
        break;
      default:
        where = this._vehicleOperationalWhere();
    }

    const skip = (page - 1) * limit;
    const take = Math.min(limit, 100);

    const [vehicles, total] = await Promise.all([
      this.prisma.transportVehicle.findMany({
        where,
        skip,
        take,
        orderBy: { created_at: 'desc' },
        include: {
          owner: { select: { owner_id: true, owner_name: true, company_name: true, mobile: true } },
          driver: { include: { user: { select: { first_name: true, last_name: true, phone: true } } } },
          sourcePartner: { select: { partner_id: true, partner_code: true, partner_name: true } },
          trips: { where: this._activeTripWhere(), select: { trip_id: true }, take: 1 },
        },
      }),
      this.prisma.transportVehicle.count({ where }),
    ]);

    return {
      data: vehicles.map((v) => this._formatVehicleForAssignment(v)),
      pagination: { page, limit, total, pages: Math.ceil(total / limit) },
      meta: {
        counterpartOwnerId,
        counterpartOwnerName: null,
        section,
      },
    };
  }

  /**
   * Get available drivers for a specific vehicle (used by assignment)
   */
  async getAvailableDriversForVehicle(vehicleId, { page = 1, limit = 20, search = '', section = 'available' }) {
    const vehicle = await this.prisma.transportVehicle.findUnique({
      where: { vehicle_id: vehicleId },
      select: { owner_id: true },
    });

    if (!vehicle) {
      throw new ValidationError('Vehicle not found');
    }

    const counterpartOwnerId = vehicle.owner_id;

    let where;
    switch (section) {
      case 'available':
        where = {
          AND: [
            this._driverOperationalWhere(),
            { transport_owner_id: counterpartOwnerId },
            ...(search ? [{ OR: [
              { driver_name: { contains: search, mode: 'insensitive' } },
              { driver_code: { contains: search, mode: 'insensitive' } },
              { mobile: { contains: search } },
            ]}] : []),
          ],
        };
        break;
      case 'owner_review':
        where = {
          AND: [
            this._driverOperationalWhere(),
            { transport_owner_id: null },
            ...(search ? [{ OR: [
              { driver_name: { contains: search, mode: 'insensitive' } },
              { driver_code: { contains: search, mode: 'insensitive' } },
              { mobile: { contains: search } },
            ]}] : []),
          ],
        };
        break;
      case 'incompatible_owner':
        where = {
          AND: [
            this._driverOperationalWhere(),
            { transport_owner_id: { not: null, not: counterpartOwnerId } },
            ...(search ? [{ OR: [
              { driver_name: { contains: search, mode: 'insensitive' } },
              { driver_code: { contains: search, mode: 'insensitive' } },
              { mobile: { contains: search } },
            ]}] : []),
          ],
        };
        break;
      case 'unavailable':
        where = {
          AND: [
            this._driverNotOperationalWhere(),
            ...(search ? [{ OR: [
              { driver_name: { contains: search, mode: 'insensitive' } },
              { driver_code: { contains: search, mode: 'insensitive' } },
              { mobile: { contains: search } },
            ]}] : []),
          ],
        };
        break;
      default:
        where = this._driverOperationalWhere();
    }

    const skip = (page - 1) * limit;
    const take = Math.min(limit, 100);

    const [drivers, total] = await Promise.all([
      this.prisma.driver.findMany({
        where,
        skip,
        take,
        orderBy: { created_at: 'desc' },
        include: {
          user: { select: { first_name: true, last_name: true, phone: true } },
          transportOwner: { select: { owner_id: true, owner_name: true, company_name: true, mobile: true } },
          currentVehicle: { select: { vehicle_id: true, vehicle_number: true } },
          vehicleAssignments: { where: { status: 'active' }, select: { assignment_id: true, vehicle_id: true } },
        },
      }),
      this.prisma.driver.count({ where }),
    ]);

    return {
      data: drivers.map((d) => this._formatDriverForAssignment(d)),
      pagination: { page, limit, total, pages: Math.ceil(total / limit) },
      meta: {
        counterpartOwnerId,
        counterpartOwnerName: null,
        section,
      },
    };
  }

  _vehicleNotOperationalWhere() {
    const hireConflict = this._hireConflictWhere();
    return {
      OR: [
        { driver_id: { not: null } },
        { is_available: false },
        { is_available: null },
        { current_status: null },
        { current_status: { not: 'available' } },
        { trips: { some: this._activeTripWhere() } },
        { vehicleAssignments: { some: { status: 'active' } } },
        { vehicleHires: { some: hireConflict } },
        { bookings: { some: this._bookingConflictWhere() } },
      ],
    };
  }

  _driverNotOperationalWhere() {
    const hireConflict = this._hireConflictWhere();
    return {
      OR: [
        { current_vehicle_id: { not: null } },
        { is_available: false },
        { is_available: null },
        { status: null },
        { status: { not: 'available' } },
        { trips: { some: this._activeTripWhere() } },
        { vehicleAssignments: { some: { status: 'active' } } },
        { vehicleHires: { some: hireConflict } },
        { bookings: { some: this._bookingConflictWhere() } },
      ],
    };
  }

  _formatVehicleForAssignment(v) {
    return {
      vehicle_id: v.vehicle_id,
      vehicle_number: v.vehicle_number,
      vehicle_type: v.vehicle_type,
      vehicle_name: v.vehicle_name,
      capacity_kg: v.capacity_kg,
      capacity_volume: v.capacity_volume,
      current_status: v.current_status,
      is_available: v.is_available,
      owner_id: v.owner_id,
      owner: v.owner,
      driver: v.driver,
      sourcePartner: v.sourcePartner,
      trips: v.trips,
      assignable: v.driver_id === null && v.is_available === true && v.current_status === 'available' && v.trips.length === 0,
    };
  }

  _formatDriverForAssignment(d) {
    return {
      driver_id: d.driver_id,
      driver_name: d.driver_name,
      driver_code: d.driver_code,
      mobile: d.mobile,
      status: d.status,
      is_available: d.is_available,
      transport_owner_id: d.transport_owner_id,
      current_vehicle_id: d.current_vehicle_id,
      user: d.user,
      transportOwner: d.transportOwner,
      currentVehicle: d.currentVehicle,
      vehicleAssignments: d.vehicleAssignments,
      assignable: d.current_vehicle_id === null && d.is_available === true && d.status === 'available' && d.vehicleAssignments.length === 0,
    };
  }

  /**
   * Get paginated list of available drivers (with eligible assigned vehicles)
   * Used by Admin Driver Management "Available" filter
   */
  async getAvailableDrivers({ page = 1, limit = 20, search = '', ownerId = null }) {
    const skip = (page - 1) * limit;
    const take = Math.min(limit, 100);

    const where = {
      AND: [
        { current_vehicle_id: { not: null } },
        { is_available: true },
        { status: 'available' },
        { trips: { none: this._activeTripWhere() } },
        { vehicleHires: { none: { status: { in: ACTIVE_HIRE_STATUSES } } } },
        { NOT: { bookings: { some: this._bookingConflictWhere() } } },
        // Vehicle must also be eligible and assigned to this driver
        {
          currentVehicle: {
            driver_id: { not: null },
            is_available: true,
            current_status: 'available',
            trips: { none: this._activeTripWhere() },
            vehicleHires: { none: { status: { in: ACTIVE_HIRE_STATUSES } } },
            NOT: { bookings: { some: this._bookingConflictWhere() } },
          },
        },
        ...(ownerId ? [{ transport_owner_id: ownerId }] : []),
        ...(search
          ? [{
              OR: [
                { driver_name: { contains: search, mode: 'insensitive' } },
                { driver_code: { contains: search, mode: 'insensitive' } },
                { mobile: { contains: search } },
                { currentVehicle: { vehicle_number: { contains: search, mode: 'insensitive' } } },
                { currentVehicle: { vehicle_type: { contains: search, mode: 'insensitive' } } },
              ],
            }]
          : []),
      ],
    };

    const [drivers, total] = await Promise.all([
      this.prisma.driver.findMany({
        where,
        skip,
        take,
        orderBy: { created_at: 'desc' },
        include: {
          user: { select: { first_name: true, last_name: true, phone: true } },
          transportOwner: { select: { owner_id: true, owner_name: true, company_name: true, mobile: true } },
          currentVehicle: { select: { vehicle_id: true, vehicle_number: true, vehicle_type: true, vehicle_name: true, current_status: true, is_available: true } },
          vehicleAssignments: { where: { status: 'active' }, select: { assignment_id: true, vehicle_id: true } },
        },
      }),
      this.prisma.driver.count({ where }),
    ]);

    return {
      data: drivers.map((d) => this._formatDriverForListing(d)),
      pagination: {
        page,
        limit,
        total,
        pages: Math.ceil(total / limit),
      },
    };
  }

  _formatDriverForListing(d) {
    const hasActiveTrip = d.trips && d.trips.length > 0;
    let operationalStatus;
    if (hasActiveTrip) {
      operationalStatus = 'on_trip';
    } else if (d.status === 'available' && d.is_available && d.current_vehicle_id) {
      operationalStatus = 'available';
    } else if (d.status === 'inactive' || !d.is_available) {
      operationalStatus = 'inactive';
    } else {
      operationalStatus = 'available';
    }
    return {
      driver_id: d.driver_id,
      driver_code: d.driver_code,
      driver_name: d.driver_name,
      mobile: d.mobile,
      alternate_mobile: d.alternate_mobile,
      license_number: d.license_number,
      license_expiry: d.license_expiry,
      license_class: d.license_class,
      status: d.status,
      is_available: d.is_available,
      transport_owner_id: d.transport_owner_id,
      current_vehicle_id: d.current_vehicle_id,
      city: d.city,
      state: d.state,
      address: d.address,
      total_deliveries: d.total_deliveries,
      current_balance: d.current_balance,
      user: d.user,
      transportOwner: d.transportOwner,
      currentVehicle: d.currentVehicle,
      vehicleAssignments: d.vehicleAssignments,
      operational_status: operationalStatus,
      has_active_trip: hasActiveTrip,
    };
  }
}

module.exports = FleetAvailabilityService;