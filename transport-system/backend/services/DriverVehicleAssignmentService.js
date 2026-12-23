/**
 * DriverVehicleAssignmentService
 * ---------------------------------------------------------------------------
 * Canonical service for the unified Driver <-> Vehicle assignment workspace.
 *
 * AUTHORITATIVE RELATIONSHIP
 *   drivers.current_vehicle_id  <->  transport_vehicles.driver_id
 *   vehicle_assignments         = append-only history (one 'active' row per
 *                                 driver / vehicle, enforced by partial unique
 *                                 indexes added in migration 20261108130000).
 *
 * Both pointer columns are always written inside ONE database transaction.
 * Nothing in this service fabricates assignment state, and a failed write
 * never leaves a one-sided pointer behind.
 *
 * OWNER POLICY
 *   both ownerless            -> allowed (explicit warning, owners are NOT linked)
 *   same owner                -> allowed
 *   exactly one side ownerless -> blocked (owner must be resolved first)
 *   different owners          -> blocked
 *
 * No owner is ever assigned implicitly.
 */

'use strict';

const prismaModule = require('../config/prisma');
const { getOperationalActiveTripWhere } = require('../utils/operationalTripStatus');
const {
  validationError,
  conflictError,
  parsePagination,
} = require('../utils/resourceValidation');
const eligibility = require('./ResourceEligibilityService');
const canonicalHireGate = require('../utils/canonicalHireGate');

const {
  ACTIVE_BOOKING_STATUSES,
  ACTIVE_HIRE_STATUSES,
  SECTION,
  OWNER_STATE,
  canOverrideOwnerless,
  classifyVehicle,
  classifyDriver,
  countVehicleSections,
  countDriverSections,
  vehicleSectionWhere,
  driverSectionWhere,
} = eligibility;

// Lazy accessor so tests can swap `config/prisma.prisma` without reloading.
function db() {
  return prismaModule.prisma;
}

const ELIGIBILITY_RELATION_SELECT = Object.freeze({
  trips: {
    where: getOperationalActiveTripWhere(),
    select: { trip_id: true, status: true, driver_id: true, vehicle_id: true },
    take: 5,
  },
  vehicleAssignments: {
    where: { status: 'active' },
    select: { assignment_id: true, status: true, driver_id: true, vehicle_id: true },
    take: 5,
  },
  bookings: {
    where: { status: { in: ACTIVE_BOOKING_STATUSES } },
    select: { booking_id: true, status: true, driver_id: true, vehicle_id: true },
    take: 10,
  },
  vehicleHires: {
    where: { status: { in: ACTIVE_HIRE_STATUSES } },
    select: { hire_id: true, status: true, driver_id: true, vehicle_id: true },
    take: 10,
  },
});

const DRIVER_SELECT = {
  driver_id: true,
  driver_code: true,
  driver_name: true,
  mobile: true,
  alternate_mobile: true,
  license_number: true,
  license_expiry: true,
  transport_owner_id: true,
  current_vehicle_id: true,
  status: true,
  is_available: true,
  rating: true,
  total_deliveries: true,
  created_at: true,
};

const VEHICLE_SELECT = {
  vehicle_id: true,
  vehicle_number: true,
  vehicle_type: true,
  vehicle_name: true,
  capacity_kg: true,
  capacity_volume: true,
  owner_id: true,
  driver_id: true,
  current_status: true,
  is_available: true,
  is_verified: true,
  base_location: true,
  created_at: true,
};

function notFoundError(code, message, data) {
  const err = new Error(message);
  err.name = 'NotFoundError';
  err.code = code || 'NOT_FOUND';
  err.statusCode = 404;
  if (data) err.data = data;
  return err;
}

function isSet(value) {
  return value !== null && value !== undefined && value !== '';
}

function normalizeSearch(value) {
  if (!isSet(value)) return '';
  return String(value).trim().slice(0, 100);
}

/**
 * `undefined` = no filter. `null` = explicitly ownerless.
 */
function normalizeOwnerFilter(value) {
  if (!isSet(value) || value === 'all') return undefined;
  if (value === 'none' || value === 'null') return null;
  const parsed = Number.parseInt(value, 10);
  if (!Number.isInteger(parsed) || parsed <= 0) {
    throw validationError('Invalid owner filter');
  }
  return parsed;
}

function parseBoolean(value) {
  return value === true || value === 'true' || value === 1 || value === '1';
}

async function fetchOwnerName(tx, ownerId) {
  if (!ownerId) return null;
  if (!tx.vehicleOwner || typeof tx.vehicleOwner.findUnique !== 'function') return null;
  const owner = await tx.vehicleOwner.findUnique({
    where: { owner_id: ownerId },
    select: { owner_name: true, company_name: true },
  });
  return owner?.owner_name || owner?.company_name || null;
}

/**
 * Enforce the ownership policy.
 *
 *   same valid owner            -> allowed
 *   different valid owners      -> blocked (ownership is never changed)
 *   either side ownerless       -> owner-review section; requires an explicit
 *                                  super-admin override and a reason
 *
 * The function NEVER writes an owner id.
 */
async function assertOwnerPolicy(tx, driver, vehicle, options = {}) {
  const { viewer = null, ownerOverride = false, ownerOverrideReason = null } = options;
  const driverOwnerId = driver.transport_owner_id ?? null;
  const vehicleOwnerId = vehicle.owner_id ?? null;

  if (driverOwnerId !== null && vehicleOwnerId !== null) {
    if (Number(driverOwnerId) !== Number(vehicleOwnerId)) {
      const [driverOwnerName, vehicleOwnerName] = await Promise.all([
        fetchOwnerName(tx, driverOwnerId),
        fetchOwnerName(tx, vehicleOwnerId),
      ]);
      throw conflictError(
        'DRIVER_OWNER_MISMATCH',
        `Driver belongs to transport owner "${driverOwnerName || driverOwnerId}" but vehicle belongs to "${vehicleOwnerName || vehicleOwnerId}". Driver cannot be assigned to a vehicle owned by a different transport owner.`,
        {
          driverOwnerId,
          vehicleOwnerId,
          driverOwnerName,
          vehicleOwnerName,
          resolution: 'Move both resources under the same transport owner. Cross-owner assignment is not supported.',
        }
      );
    }
    return {
      ownerWarning: null,
      ownerOverride: false,
      driverOwnerId,
      vehicleOwnerId,
    };
  }

  // At least one side is ownerless. Nothing is inferred or written.
  if (!ownerOverride) {
    const code =
      driverOwnerId === null && vehicleOwnerId === null
        ? 'OWNER_REVIEW_REQUIRED'
        : vehicleOwnerId === null
          ? 'VEHICLE_OWNER_MISSING'
          : 'DRIVER_OWNER_MISSING';
    throw conflictError(
      code,
      'This pair requires owner review. A System Administrator must explicitly approve an ownerless assignment override; the owner fields will not be changed.',
      {
        driverOwnerId,
        vehicleOwnerId,
        ownerReviewRequired: true,
        resolution:
          'Assign a transport owner to the ownerless resource, or have a System Administrator approve an ownerless override.',
      }
    );
  }

  if (!canOverrideOwnerless(viewer)) {
    const err = new Error(
      'Only a System Administrator can approve an ownerless assignment override.'
    );
    err.name = 'AuthorizationError';
    err.code = 'OWNER_OVERRIDE_FORBIDDEN';
    err.statusCode = 403;
    throw err;
  }

  const reason = String(ownerOverrideReason || '').trim();
  if (reason.length < 10) {
    throw validationError(
      'An ownerless assignment override requires a written reason of at least 10 characters.'
    );
  }

  return {
    ownerWarning:
      driverOwnerId === null && vehicleOwnerId === null
        ? 'BOTH_OWNERLESS_OVERRIDE'
        : 'OWNERLESS_OVERRIDE',
    ownerOverride: true,
    driverOwnerId,
    vehicleOwnerId,
    ownerOverrideReason: reason,
  };
}

/**
 * Pair-aware commitment checks.
 *
 * A resource is only blocked when it is already committed to a DIFFERENT
 * counterpart. This keeps `confirmed` bookings that still need a driver
 * assignable while protecting trips that are already running.
 */
function structuredConflict(code, message, data, blockers = []) {
  const err = conflictError(code, message, data);
  err.statusCode = 409;
  err.errorCode = code;
  err.blockers = blockers;
  err.details = blockers;
  err.data = { ...(data || {}), code, blockers };
  return err;
}

async function assertNoConflictingCommitments(tx, { driverId, vehicleId }) {
  const activeTripWhere = getOperationalActiveTripWhere();

  if (tx.trip && typeof tx.trip.findFirst === 'function') {
    const driverTrip = await tx.trip.findFirst({
      where: { driver_id: driverId, ...activeTripWhere },
      select: { trip_id: true, trip_number: true, vehicle_id: true, status: true },
    });
    if (driverTrip && Number(driverTrip.vehicle_id) !== Number(vehicleId)) {
      const ref = canonicalHireGate.activeTripRef(driverTrip);
      const blocker = {
        code: 'DRIVER_ON_TRIP',
        label: 'Driver on active trip',
        message: `Driver is already on active trip ${ref}`,
        scope: 'driver',
        trip_id: driverTrip.trip_id,
        trip_ref: ref,
        status: driverTrip.status,
      };
      throw structuredConflict(
        'DRIVER_HAS_ACTIVE_TRIP',
        'This driver has an active trip and cannot be assigned to a different vehicle until the trip is completed or cancelled.',
        { tripId: driverTrip.trip_id, trip_id: driverTrip.trip_id, tripRef: ref, trip_ref: ref, status: driverTrip.status },
        [blocker]
      );
    }

    const vehicleTrip = await tx.trip.findFirst({
      where: { vehicle_id: vehicleId, ...activeTripWhere },
      select: { trip_id: true, trip_number: true, driver_id: true, status: true },
    });
    if (vehicleTrip && Number(vehicleTrip.driver_id) !== Number(driverId)) {
      const ref = canonicalHireGate.activeTripRef(vehicleTrip);
      const blocker = {
        code: 'VEHICLE_ON_TRIP',
        label: 'Vehicle on active trip',
        message: `Vehicle is already on active trip ${ref}`,
        scope: 'vehicle',
        trip_id: vehicleTrip.trip_id,
        trip_ref: ref,
        status: vehicleTrip.status,
      };
      throw structuredConflict(
        'VEHICLE_HAS_ACTIVE_TRIP',
        'This vehicle is on an active trip and cannot be assigned to a different driver until the trip is completed or cancelled.',
        { tripId: vehicleTrip.trip_id, trip_id: vehicleTrip.trip_id, tripRef: ref, trip_ref: ref, status: vehicleTrip.status },
        [blocker]
      );
    }
  }

  if (tx.booking && typeof tx.booking.findFirst === 'function') {
    const driverBooking = await tx.booking.findFirst({
      where: {
        driver_id: driverId,
        status: { in: ACTIVE_BOOKING_STATUSES },
        vehicle_id: { not: vehicleId },
      },
      select: { booking_id: true, booking_number: true, vehicle_id: true, status: true },
    });
    if (driverBooking) {
      throw conflictError(
        'DRIVER_HAS_ACTIVE_BOOKING',
        'This driver is already operating another vehicle on an active booking.',
        { bookingId: driverBooking.booking_id, bookingNumber: driverBooking.booking_number }
      );
    }

    const vehicleBooking = await tx.booking.findFirst({
      where: {
        vehicle_id: vehicleId,
        status: { in: ACTIVE_BOOKING_STATUSES },
        driver_id: { not: driverId },
      },
      select: { booking_id: true, booking_number: true, driver_id: true, status: true },
    });
    if (vehicleBooking) {
      throw conflictError(
        'VEHICLE_HAS_ACTIVE_BOOKING',
        'This vehicle is already being operated by another driver on an active booking.',
        { bookingId: vehicleBooking.booking_id, bookingNumber: vehicleBooking.booking_number }
      );
    }
  }

  if (tx.vehicleHire && typeof tx.vehicleHire.findFirst === 'function') {
    const driverHire = await tx.vehicleHire.findFirst({
      where: {
        driver_id: driverId,
        status: { in: ACTIVE_HIRE_STATUSES },
        vehicle_id: { not: vehicleId },
      },
      select: { hire_id: true, vehicle_id: true, status: true },
    });
    if (driverHire) {
      throw conflictError(
        'DRIVER_HAS_ACTIVE_HIRE',
        'This driver is already committed to another vehicle through an active Vehicle Hire.',
        { hireId: driverHire.hire_id }
      );
    }

    const vehicleHire = await tx.vehicleHire.findFirst({
      where: {
        vehicle_id: vehicleId,
        status: { in: ACTIVE_HIRE_STATUSES },
        driver_id: { not: driverId },
      },
      select: { hire_id: true, driver_id: true, status: true },
    });
    if (vehicleHire) {
      throw conflictError(
        'VEHICLE_HAS_ACTIVE_HIRE',
        'This vehicle is already committed to another driver through an active Vehicle Hire.',
        { hireId: vehicleHire.hire_id }
      );
    }
  }
}

function selectedVehicleEligibility(vehicle) {
  const classified = classifyVehicle(vehicle, { evaluateOwner: false });
  return {
    eligible: classified.operational_eligible,
    code: classified.operational_eligible ? null : classified.exclusion_code,
    message: classified.operational_eligible ? null : classified.exclusion_message,
    operational_status: classified.operational_status,
  };
}

function selectedDriverEligibility(driver) {
  const classified = classifyDriver(driver, { evaluateOwner: false });
  return {
    eligible: classified.operational_eligible,
    code: classified.operational_eligible ? null : classified.exclusion_code,
    message: classified.operational_eligible ? null : classified.exclusion_message,
    operational_status: classified.operational_status,
  };
}

function flattenDriver(driver, options = {}) {
  const {
    selectedVehicleOwnerId = undefined,
    selectedVehicleOwnerName = null,
    selectedVehicleId = null,
    viewer = null,
  } = options;
  const classification = classifyDriver(driver, {
    counterpartVehicleId: selectedVehicleId,
    counterpartOwnerId: selectedVehicleOwnerId,
    counterpartOwnerName: selectedVehicleOwnerName,
    viewer,
  });
  return {
    driver_id: driver.driver_id,
    driver_code: driver.driver_code,
    driver_name: driver.driver_name,
    mobile: driver.mobile,
    alternate_mobile: driver.alternate_mobile,
    license_number: driver.license_number,
    license_expiry: driver.license_expiry,
    transport_owner_id: driver.transport_owner_id,
    transportOwner: driver.transportOwner
      ? {
          owner_id: driver.transportOwner.owner_id,
          owner_name: driver.transportOwner.owner_name,
          company_name: driver.transportOwner.company_name,
          mobile: driver.transportOwner.mobile,
        }
      : null,
    owner_name: driver.transportOwner?.owner_name || driver.transportOwner?.company_name || null,
    current_vehicle_id: driver.current_vehicle_id,
    currentVehicle: driver.currentVehicle
      ? {
          vehicle_id: driver.currentVehicle.vehicle_id,
          vehicle_number: driver.currentVehicle.vehicle_number,
          vehicle_type: driver.currentVehicle.vehicle_type,
          vehicle_name: driver.currentVehicle.vehicle_name,
          current_status: driver.currentVehicle.current_status,
        }
      : null,
    status: driver.status,
    is_available: driver.is_available,
    rating: driver.rating,
    total_deliveries: driver.total_deliveries,
    created_at: driver.created_at,
    operational_status: classification.operational_status,
    operational_eligible: classification.operational_eligible,
    owner_state: classification.owner_state,
    owner_compatibility: classification.owner_state,
    owner_compatible: classification.owner_state === OWNER_STATE.COMPATIBLE,
    owner_missing: classification.owner_missing,
    owner_override_required: classification.owner_override_required,
    owner_override_allowed: classification.owner_override_allowed,
    section: classification.section,
    assignable: classification.assignable,
    exclusion_code: classification.exclusion_code,
    exclusion_reason: classification.exclusion_reason,
    exclusion_message: classification.exclusion_message,
    ineligibility_reason: classification.exclusion_code,
    ineligibility_message: classification.exclusion_message,
  };
}

function flattenVehicle(vehicle, options = {}) {
  const {
    selectedDriverOwnerId = undefined,
    selectedDriverOwnerName = null,
    selectedDriverId = null,
    viewer = null,
  } = options;
  const classification = classifyVehicle(vehicle, {
    counterpartDriverId: selectedDriverId,
    counterpartOwnerId: selectedDriverOwnerId,
    counterpartOwnerName: selectedDriverOwnerName,
    viewer,
  });
  return {
    vehicle_id: vehicle.vehicle_id,
    vehicle_number: vehicle.vehicle_number,
    vehicle_type: vehicle.vehicle_type,
    vehicle_name: vehicle.vehicle_name,
    capacity_kg: vehicle.capacity_kg,
    capacity_volume: vehicle.capacity_volume,
    owner_id: vehicle.owner_id,
    owner: vehicle.owner
      ? {
          owner_id: vehicle.owner.owner_id,
          owner_name: vehicle.owner.owner_name,
          company_name: vehicle.owner.company_name,
          mobile: vehicle.owner.mobile,
        }
      : null,
    owner_name: vehicle.owner?.owner_name || vehicle.owner?.company_name || null,
    driver_id: vehicle.driver_id,
    current_status: vehicle.current_status,
    is_available: vehicle.is_available,
    is_verified: vehicle.is_verified,
    base_location: vehicle.base_location,
    created_at: vehicle.created_at,
    operational_status: classification.operational_status,
    operational_eligible: classification.operational_eligible,
    owner_state: classification.owner_state,
    owner_compatibility: classification.owner_state,
    owner_compatible: classification.owner_state === OWNER_STATE.COMPATIBLE,
    owner_missing: classification.owner_missing,
    owner_override_required: classification.owner_override_required,
    owner_override_allowed: classification.owner_override_allowed,
    section: classification.section,
    assignable: classification.assignable,
    exclusion_code: classification.exclusion_code,
    exclusion_reason: classification.exclusion_reason,
    exclusion_message: classification.exclusion_message,
    ineligibility_reason: classification.exclusion_code,
    ineligibility_message: classification.exclusion_message,
  };
}

function buildDriverSearchWhere(search) {
  return {
    OR: [
      { driver_name: { contains: search, mode: 'insensitive' } },
      { driver_code: { contains: search, mode: 'insensitive' } },
      { mobile: { contains: search } },
      { alternate_mobile: { contains: search } },
      { license_number: { contains: search, mode: 'insensitive' } },
      { transportOwner: { is: { owner_name: { contains: search, mode: 'insensitive' } } } },
      { transportOwner: { is: { company_name: { contains: search, mode: 'insensitive' } } } },
    ],
  };
}

function buildVehicleSearchWhere(search) {
  return {
    OR: [
      { vehicle_number: { contains: search, mode: 'insensitive' } },
      { vehicle_name: { contains: search, mode: 'insensitive' } },
      { vehicle_type: { contains: search, mode: 'insensitive' } },
      { owner: { is: { owner_name: { contains: search, mode: 'insensitive' } } } },
      { owner: { is: { company_name: { contains: search, mode: 'insensitive' } } } },
    ],
  };
}

class DriverVehicleAssignmentService {
  // -----------------------------------------------------------------------
  // Available resources
  // -----------------------------------------------------------------------

  /**
   * Drivers eligible for a selected vehicle.
   *
   * @param {Object} params
   * @param {number} params.vehicleId
   */
  async getAvailableDrivers({
    vehicleId,
    page,
    limit,
    search,
    owner_id: ownerIdQuery,
    status,
    type,
    section: sectionQuery,
    include_incompatible: includeIncompatibleQuery,
    viewer = null,
  } = {}) {
    const numericVehicleId = Number(vehicleId);
    if (!Number.isInteger(numericVehicleId) || numericVehicleId <= 0) {
      throw validationError('A valid vehicleId is required');
    }

    const vehicle = await db().transportVehicle.findUnique({
      where: { vehicle_id: numericVehicleId },
      select: {
        ...VEHICLE_SELECT,
        owner: { select: { owner_id: true, owner_name: true, company_name: true } },
        ...ELIGIBILITY_RELATION_SELECT,
      },
    });
    if (!vehicle) throw notFoundError('VEHICLE_NOT_FOUND', 'Vehicle not found');

    const pagination = parsePagination({ page, limit }, { defaultLimit: 50, maxLimit: 100 });
    const searchTerm = normalizeSearch(search);
    const ownerFilter = normalizeOwnerFilter(ownerIdQuery);
    const section = this._normalizeSection(sectionQuery);
    const vehicleOwnerId = vehicle.owner_id ?? null;
    const vehicleOwnerName = vehicle.owner?.owner_name || vehicle.owner?.company_name || null;

    // `include_incompatible` is retained for older clients. The sectioned
    // payload is authoritative now; the flag only selects the incompatible
    // section when no explicit section was supplied.
    if (isSet(status) && status !== 'available') {
      return this._emptyPage({
        type: 'driver',
        selected: vehicle,
        pagination,
        reason: `Only available drivers can be assigned. Status filter "${status}" is not supported here.`,
      });
    }
    if (isSet(type)) {
      return this._emptyPage({
        type: 'driver',
        selected: vehicle,
        pagination,
        reason: 'Driver type filter is not applicable.',
      });
    }

    const scope = [];
    if (searchTerm) scope.push(buildDriverSearchWhere(searchTerm));
    if (ownerFilter !== undefined) scope.push({ transport_owner_id: ownerFilter });

    const counts = await countDriverSections({
      scopeWhere: scope,
      counterpartVehicleId: numericVehicleId,
      counterpartOwnerId: vehicleOwnerId,
    });

    const requestedSection =
      !isSet(sectionQuery) && parseBoolean(includeIncompatibleQuery)
        ? SECTION.INCOMPATIBLE_OWNER
        : section;

    const sectionWhere = driverSectionWhere(requestedSection, {
      counterpartVehicleId: numericVehicleId,
      counterpartOwnerId: vehicleOwnerId,
    });
    const listWhere = { AND: [...scope, sectionWhere] };

    const [drivers, total] = await Promise.all([
      db().driver.findMany({
        where: listWhere,
        include: {
          transportOwner: {
            select: { owner_id: true, owner_name: true, company_name: true, mobile: true },
          },
          currentVehicle: {
            select: {
              vehicle_id: true,
              vehicle_number: true,
              vehicle_type: true,
              vehicle_name: true,
              current_status: true,
            },
          },
          ...ELIGIBILITY_RELATION_SELECT,
        },
        orderBy: [{ driver_name: 'asc' }, { driver_id: 'asc' }],
        skip: pagination.skip,
        take: pagination.limit,
      }),
      db().driver.count({ where: listWhere }),
    ]);

    return {
      data: drivers.map((driver) =>
        flattenDriver(driver, {
          selectedVehicleOwnerId: vehicleOwnerId,
          selectedVehicleOwnerName: vehicleOwnerName,
          selectedVehicleId: numericVehicleId,
          viewer,
        })
      ),
      pagination: this._pagination(pagination, total),
      meta: {
        resourceType: 'driver',
        section: requestedSection,
        selectedResource: {
          type: 'vehicle',
          id: vehicle.vehicle_id,
          number: vehicle.vehicle_number,
          name: vehicle.vehicle_name,
          ownerId: vehicleOwnerId,
          ownerName: vehicleOwnerName,
          eligibility: selectedVehicleEligibility(vehicle),
        },
        filters: {
          search: searchTerm,
          ownerId: ownerFilter === undefined ? null : ownerFilter,
          ownerFilterApplied: ownerFilter !== undefined,
          includeIncompatible: parseBoolean(includeIncompatibleQuery),
          section: requestedSection,
          status: status || null,
          type: type || null,
        },
        viewer: {
          can_override_ownerless: canOverrideOwnerless(viewer),
        },
        counts,
        sections: this._sectionSummary(counts),
      },
    };
  }

  /**
   * Vehicles eligible for a selected driver.
   */
  async getAvailableVehicles({
    driverId,
    page,
    limit,
    search,
    owner_id: ownerIdQuery,
    type,
    status,
    section: sectionQuery,
    include_incompatible: includeIncompatibleQuery,
    viewer = null,
  } = {}) {
    const numericDriverId = Number(driverId);
    if (!Number.isInteger(numericDriverId) || numericDriverId <= 0) {
      throw validationError('A valid driverId is required');
    }

    const driver = await db().driver.findUnique({
      where: { driver_id: numericDriverId },
      select: {
        ...DRIVER_SELECT,
        transportOwner: {
          select: { owner_id: true, owner_name: true, company_name: true },
        },
        ...ELIGIBILITY_RELATION_SELECT,
      },
    });
    if (!driver) throw notFoundError('DRIVER_NOT_FOUND', 'Driver not found');

    const pagination = parsePagination({ page, limit }, { defaultLimit: 50, maxLimit: 100 });
    const searchTerm = normalizeSearch(search);
    const ownerFilter = normalizeOwnerFilter(ownerIdQuery);
    const typeFilter = isSet(type) ? String(type).trim() : '';
    const section = this._normalizeSection(sectionQuery);
    const driverOwnerId = driver.transport_owner_id ?? null;
    const driverOwnerName = driver.transportOwner?.owner_name || driver.transportOwner?.company_name || null;

    if (isSet(status) && status !== 'available') {
      return this._emptyPage({
        type: 'vehicle',
        selected: driver,
        pagination,
        reason: `Only available vehicles can be assigned. Status filter "${status}" is not supported here.`,
      });
    }

    const scope = [];
    if (searchTerm) scope.push(buildVehicleSearchWhere(searchTerm));
    if (ownerFilter !== undefined) scope.push({ owner_id: ownerFilter });
    if (typeFilter) scope.push({ vehicle_type: typeFilter });

    const counts = await countVehicleSections({
      scopeWhere: scope,
      counterpartDriverId: numericDriverId,
      counterpartOwnerId: driverOwnerId,
    });

    const requestedSection =
      !isSet(sectionQuery) && parseBoolean(includeIncompatibleQuery)
        ? SECTION.INCOMPATIBLE_OWNER
        : section;

    const sectionWhere = vehicleSectionWhere(requestedSection, {
      counterpartDriverId: numericDriverId,
      counterpartOwnerId: driverOwnerId,
    });
    const listWhere = { AND: [...scope, sectionWhere] };

    const [vehicles, total] = await Promise.all([
      db().transportVehicle.findMany({
        where: listWhere,
        include: {
          owner: {
            select: { owner_id: true, owner_name: true, company_name: true, mobile: true },
          },
          ...ELIGIBILITY_RELATION_SELECT,
        },
        orderBy: [{ vehicle_number: 'asc' }, { vehicle_id: 'asc' }],
        skip: pagination.skip,
        take: pagination.limit,
      }),
      db().transportVehicle.count({ where: listWhere }),
    ]);

    return {
      data: vehicles.map((vehicle) =>
        flattenVehicle(vehicle, {
          selectedDriverOwnerId: driverOwnerId,
          selectedDriverOwnerName: driverOwnerName,
          selectedDriverId: numericDriverId,
          viewer,
        })
      ),
      pagination: this._pagination(pagination, total),
      meta: {
        resourceType: 'vehicle',
        section: requestedSection,
        selectedResource: {
          type: 'driver',
          id: driver.driver_id,
          code: driver.driver_code,
          name: driver.driver_name,
          ownerId: driverOwnerId,
          ownerName: driverOwnerName,
          eligibility: selectedDriverEligibility(driver),
        },
        filters: {
          search: searchTerm,
          ownerId: ownerFilter === undefined ? null : ownerFilter,
          ownerFilterApplied: ownerFilter !== undefined,
          includeIncompatible: parseBoolean(includeIncompatibleQuery),
          section: requestedSection,
          type: typeFilter || null,
          status: status || null,
        },
        viewer: {
          can_override_ownerless: canOverrideOwnerless(viewer),
        },
        counts,
        sections: this._sectionSummary(counts),
      },
    };
  }

  _normalizeSection(value) {
    if (!isSet(value)) return SECTION.AVAILABLE;
    const normalized = String(value).trim();
    if (!Object.values(SECTION).includes(normalized)) {
      throw validationError(`Invalid eligibility section: ${normalized}`);
    }
    return normalized;
  }

  _sectionSummary(counts) {
    return [
      { key: SECTION.AVAILABLE, count: counts.available },
      { key: SECTION.OWNER_REVIEW, count: counts.owner_review },
      { key: SECTION.INCOMPATIBLE_OWNER, count: counts.incompatible_owner },
      { key: SECTION.UNAVAILABLE, count: counts.unavailable },
    ];
  }

  _pagination(pagination, total) {
    const pages = total === 0 ? 0 : Math.ceil(total / pagination.limit);
    return {
      page: pagination.page,
      limit: pagination.limit,
      total,
      pages,
      hasPrev: pagination.page > 1 && pages > 0,
      hasNext: pages > 0 && pagination.page < pages,
    };
  }

  _emptyPage({ type, selected, pagination, reason }) {
    return {
      data: [],
      pagination: this._pagination(pagination, 0),
      meta: {
        resourceType: type,
        selectedResource: {
          type: type === 'driver' ? 'vehicle' : 'driver',
          id: type === 'driver' ? selected.vehicle_id : selected.driver_id,
          eligibility: {
            eligible: false,
            code: 'FILTER_NOT_APPLICABLE',
            message: reason,
          },
        },
        filters: {
          search: '',
          ownerId: null,
          ownerFilterApplied: false,
          includeIncompatible: false,
        },
        counts: { total: 0, compatible: 0, hidden: 0, hiddenOwnerMissing: 0, hiddenOwnerMismatch: 0 },
        notice: reason,
      },
    };
  }

  // -----------------------------------------------------------------------
  // Assignment mutations
  // -----------------------------------------------------------------------

  /**
   * Create one assignment atomically.
   *
   * @returns {Promise<{assignment:Object, driver:Object, vehicle:Object, alreadyAssigned:boolean, ownerWarning:string|null}>}
   */
  async createAssignment({
    driverId,
    vehicleId,
    assignedBy = null,
    notes = null,
    ownerOverride = false,
    ownerOverrideReason = null,
    viewer = null,
    auditContext = {},
  } = {}) {
    const numericDriverId = Number(driverId);
    const numericVehicleId = Number(vehicleId);

    if (!Number.isInteger(numericDriverId) || numericDriverId <= 0) {
      throw validationError('A valid driverId is required');
    }
    if (!Number.isInteger(numericVehicleId) || numericVehicleId <= 0) {
      throw validationError('A valid vehicleId is required');
    }

    const actingUserId = assignedBy ?? viewer?.userId ?? null;
    const overrideRequested = parseBoolean(ownerOverride);

    return await db().$transaction(async (tx) => {
      // Stable lock order: vehicle first, then driver. This prevents deadlocks
      // when two admins assign the same pair in opposite entry directions.
      if (typeof tx.$queryRaw === 'function') {
        await tx.$queryRaw`SELECT vehicle_id FROM transport_vehicles WHERE vehicle_id = ${numericVehicleId} FOR UPDATE`;
        await tx.$queryRaw`SELECT driver_id FROM drivers WHERE driver_id = ${numericDriverId} FOR UPDATE`;
      }

      const vehicle = await tx.transportVehicle.findUnique({
        where: { vehicle_id: numericVehicleId },
        select: {
          ...VEHICLE_SELECT,
          partner_id: true,
        },
      });
      if (!vehicle) throw notFoundError('VEHICLE_NOT_FOUND', 'Vehicle not found');

      const driver = await tx.driver.findUnique({
        where: { driver_id: numericDriverId },
        select: {
          ...DRIVER_SELECT,
          partner_id: true,
        },
      });
      if (!driver) throw notFoundError('DRIVER_NOT_FOUND', 'Driver not found');

      // Idempotent re-assignment of the SAME pair must succeed even if the
      // existing relationship predates the current owner policy. No write is
      // performed and no owner is changed.
      const alreadyPaired =
        Number(vehicle.driver_id) === numericDriverId &&
        Number(driver.current_vehicle_id) === numericVehicleId;

      let ownerState = { ownerWarning: null };

      if (!alreadyPaired) {
      // One active driver per vehicle. Never steal a vehicle silently.
      if (vehicle.driver_id && Number(vehicle.driver_id) !== numericDriverId) {
        throw conflictError(
          'VEHICLE_ALREADY_ASSIGNED',
          'This vehicle is already assigned to another driver',
          { vehicleId: numericVehicleId, currentDriverId: vehicle.driver_id }
        );
      }

      if (vehicle.current_status && vehicle.current_status !== 'available') {
        throw conflictError(
          'VEHICLE_NOT_ASSIGNABLE',
          `This vehicle is currently ${String(vehicle.current_status).replace(/_/g, ' ')} and cannot be assigned.`,
          { vehicleId: numericVehicleId, currentStatus: vehicle.current_status }
        );
      }

      if (vehicle.is_available === false && !vehicle.driver_id) {
        throw conflictError(
          'VEHICLE_NOT_ASSIGNABLE',
          'This vehicle is not available for assignment.',
          { vehicleId: numericVehicleId }
        );
      }

      if (driver.status === 'inactive') {
        throw conflictError('DRIVER_INACTIVE', 'This driver is inactive and cannot be assigned a vehicle.');
      }
      if (driver.status === 'on_trip' && !driver.current_vehicle_id) {
        throw conflictError(
          'DRIVER_HAS_ACTIVE_TRIP',
          'This driver is on an active trip and cannot be assigned a vehicle.'
        );
      }
      if (driver.is_available === false && !driver.current_vehicle_id) {
        throw conflictError(
          'DRIVER_NOT_AVAILABLE',
          'This driver is not available for assignment.'
        );
      }

      // Partner consistency (existing business rule).
      if (vehicle.partner_id && driver.partner_id && vehicle.partner_id !== driver.partner_id) {
        const [vehiclePartner, driverPartner] = await Promise.all([
          typeof tx.partner?.findUnique === 'function'
            ? tx.partner.findUnique({ where: { partner_id: vehicle.partner_id }, select: { partner_name: true } })
            : Promise.resolve(null),
          typeof tx.partner?.findUnique === 'function'
            ? tx.partner.findUnique({ where: { partner_id: driver.partner_id }, select: { partner_name: true } })
            : Promise.resolve(null),
        ]);
        throw conflictError(
          'DRIVER_PARTNER_MISMATCH',
          `Driver belongs to partner "${driverPartner?.partner_name || driver.partner_id}" but vehicle belongs to partner "${vehiclePartner?.partner_name || vehicle.partner_id}". Driver cannot be assigned to a vehicle operated by a different transport partner.`
        );
      }

      // Owner policy — never auto-links an owner. Ownerless assignments are
      // allowed only through an explicit super-admin override with a reason.
      ownerState = await assertOwnerPolicy(tx, driver, vehicle, {
        viewer,
        ownerOverride: overrideRequested,
        ownerOverrideReason,
      });

      // Trips / active bookings / Vehicle Hire protection.
      await assertNoConflictingCommitments(tx, {
        driverId: numericDriverId,
        vehicleId: numericVehicleId,
      });

      // Canonical readiness gate: inactive resources, expired DL/documents,
      // and the server-authoritative active-trip checks all re-run inside the
      // same transaction before any pointer or history row is written.
      await canonicalHireGate.assertCanonicalHireGate(tx, {
        vehicleId: numericVehicleId,
        driverId: numericDriverId,
        vehicle,
        driver,
      });
      }

      if (!alreadyPaired) {
        // Release the driver's previous vehicle, if any.
        if (driver.current_vehicle_id && Number(driver.current_vehicle_id) !== numericVehicleId) {
          const previousVehicleId = Number(driver.current_vehicle_id);
          const previousVehicle = await tx.transportVehicle.findUnique({
            where: { vehicle_id: previousVehicleId },
            select: { vehicle_id: true, current_status: true },
          });
          if (previousVehicle) {
            const previousData = { driver_id: null };
            if (previousVehicle.current_status === 'available') {
              previousData.is_available = true;
            }
            await tx.transportVehicle.update({
              where: { vehicle_id: previousVehicleId },
              data: previousData,
            });
          }
          await tx.vehicleAssignment.updateMany({
            where: {
              driver_id: numericDriverId,
              vehicle_id: previousVehicleId,
              status: 'active',
            },
            data: { status: 'inactive', unassigned_at: new Date() },
          });
        }

        // Close any stale active history rows for either resource.
        await tx.vehicleAssignment.updateMany({
          where: {
            vehicle_id: numericVehicleId,
            status: 'active',
            driver_id: { not: numericDriverId },
          },
          data: { status: 'inactive', unassigned_at: new Date() },
        });
        await tx.vehicleAssignment.updateMany({
          where: {
            driver_id: numericDriverId,
            status: 'active',
            vehicle_id: { not: numericVehicleId },
          },
          data: { status: 'inactive', unassigned_at: new Date() },
        });

        // Paired pointer writes — the only authoritative relationship.
        await tx.driver.update({
          where: { driver_id: numericDriverId },
          data: { current_vehicle_id: numericVehicleId },
        });
        await tx.transportVehicle.update({
          where: { vehicle_id: numericVehicleId },
          data: { driver_id: numericDriverId },
        });

        // If this is an ownerless override and the vehicle has no owner but the driver has one,
        // link the vehicle to the driver's transport owner as part of the explicit admin action.
        if (ownerState.ownerOverride && ownerState.vehicleOwnerId === null && ownerState.driverOwnerId !== null) {
          await tx.transportVehicle.update({
            where: { vehicle_id: numericVehicleId },
            data: { owner_id: ownerState.driverOwnerId },
          });
        }
      }

      // Reuse an existing active row instead of creating a duplicate.
      let assignment = null;
      const overrideData = ownerState.ownerOverride
        ? {
            owner_override: true,
            owner_override_reason: ownerState.ownerOverrideReason,
            owner_override_by: actingUserId,
            owner_override_at: new Date(),
          }
        : {};
      if (typeof tx.vehicleAssignment.findFirst === 'function') {
        assignment = await tx.vehicleAssignment.findFirst({
          where: {
            vehicle_id: numericVehicleId,
            driver_id: numericDriverId,
            status: 'active',
          },
          orderBy: { assignment_id: 'desc' },
        });
      }

      if (assignment) {
        if (typeof tx.vehicleAssignment.update === 'function') {
          assignment = await tx.vehicleAssignment.update({
            where: { assignment_id: assignment.assignment_id },
            data: {
              assigned_by: actingUserId ?? assignment.assigned_by ?? null,
              assigned_at: assignment.assigned_at || new Date(),
              unassigned_at: null,
              ...overrideData,
              ...(notes !== null && notes !== undefined ? { notes } : {}),
            },
          });
        }
      } else {
        assignment = await tx.vehicleAssignment.create({
          data: {
            vehicle_id: numericVehicleId,
            driver_id: numericDriverId,
            assigned_by: actingUserId,
            status: 'active',
            ...overrideData,
            ...(notes !== null && notes !== undefined ? { notes } : {}),
          },
        });
      }

      if (ownerState.ownerOverride) {
        await this._writeOwnerOverrideAudit(tx, {
          assignment,
          driver,
          vehicle,
          ownerState,
          viewer,
          auditContext,
        });
      }

      const updatedVehicle = await tx.transportVehicle.findUnique({
        where: { vehicle_id: numericVehicleId },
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
      });

      const updatedDriver = await tx.driver.findUnique({
        where: { driver_id: numericDriverId },
        include: {
          currentVehicle: {
            select: {
              vehicle_id: true,
              vehicle_number: true,
              vehicle_type: true,
              vehicle_name: true,
              current_status: true,
            },
          },
          transportOwner: {
            select: { owner_id: true, owner_name: true, company_name: true, mobile: true },
          },
        },
      });

      return {
        assignment,
        vehicle: updatedVehicle,
        driver: updatedDriver,
        alreadyAssigned: alreadyPaired,
        ownerWarning: ownerState.ownerWarning,
        ownerOverride: Boolean(ownerState.ownerOverride),
        ownerOverrideReason: ownerState.ownerOverrideReason || null,
      };
    });
  }

  async _writeOwnerOverrideAudit(tx, { assignment, driver, vehicle, ownerState, viewer, auditContext }) {
    if (!tx.auditLog || typeof tx.auditLog.create !== 'function') return;
    const payload = {
      assignment_id: assignment.assignment_id,
      driver_id: driver.driver_id,
      driver_owner_id: ownerState.driverOwnerId,
      vehicle_id: vehicle.vehicle_id,
      vehicle_owner_id: ownerState.vehicleOwnerId,
      owner_warning: ownerState.ownerWarning,
      reason: ownerState.ownerOverrideReason,
    };
    await tx.auditLog.create({
      data: {
        user_id: viewer?.userId ?? assignment.assigned_by ?? null,
        user_role: viewer?.role || 'admin',
        action: 'OWNERLESS_ASSIGNMENT_OVERRIDE',
        entity_type: 'vehicle_assignment',
        entity_id: assignment.assignment_id,
        previous_value: JSON.stringify({
          driver_owner_id: ownerState.driverOwnerId,
          vehicle_owner_id: ownerState.vehicleOwnerId,
          driver_current_vehicle_id: driver.current_vehicle_id ?? null,
          vehicle_driver_id: vehicle.driver_id ?? null,
        }),
        new_value: JSON.stringify(payload),
        reason: ownerState.ownerOverrideReason,
        ip_address: auditContext?.ipAddress || null,
        user_agent: auditContext?.userAgent || null,
      },
    });
  }

  // -----------------------------------------------------------------------
  // Reads
  // -----------------------------------------------------------------------

  async getAssignment(assignmentId) {
    const numericId = Number(assignmentId);
    if (!Number.isInteger(numericId) || numericId <= 0) {
      throw validationError('A valid assignment id is required');
    }

    const assignment = await db().vehicleAssignment.findUnique({
      where: { assignment_id: numericId },
      include: {
        driver: {
          include: {
            user: { select: { first_name: true, last_name: true, phone: true } },
            transportOwner: { select: { owner_id: true, owner_name: true, company_name: true } },
          },
        },
        vehicle: {
          include: {
            owner: { select: { owner_id: true, owner_name: true, company_name: true } },
          },
        },
      },
    });
    if (!assignment) throw notFoundError('ASSIGNMENT_NOT_FOUND', 'Assignment not found');
    return this._flattenAssignment(assignment);
  }

  async listAssignments({ driverId, vehicleId, status, page, limit } = {}) {
    const pagination = parsePagination({ page, limit }, { defaultLimit: 50, maxLimit: 100 });
    const where = {};
    if (isSet(driverId)) {
      const parsed = Number.parseInt(driverId, 10);
      if (!Number.isInteger(parsed) || parsed <= 0) throw validationError('Invalid driverId');
      where.driver_id = parsed;
    }
    if (isSet(vehicleId)) {
      const parsed = Number.parseInt(vehicleId, 10);
      if (!Number.isInteger(parsed) || parsed <= 0) throw validationError('Invalid vehicleId');
      where.vehicle_id = parsed;
    }
    if (isSet(status)) where.status = String(status);
    else where.status = 'active';

    const [assignments, total] = await Promise.all([
      db().vehicleAssignment.findMany({
        where,
        include: {
          driver: {
            include: {
              user: { select: { first_name: true, last_name: true, phone: true } },
              transportOwner: { select: { owner_id: true, owner_name: true, company_name: true } },
            },
          },
          vehicle: {
            include: {
              owner: { select: { owner_id: true, owner_name: true, company_name: true } },
            },
          },
        },
        orderBy: [{ assigned_at: 'desc' }, { assignment_id: 'desc' }],
        skip: pagination.skip,
        take: pagination.limit,
      }),
      db().vehicleAssignment.count({ where }),
    ]);

    return {
      data: assignments.map((assignment) => this._flattenAssignment(assignment)),
      pagination: this._pagination(pagination, total),
    };
  }

  _flattenAssignment(assignment) {
    const driver = assignment.driver;
    const vehicle = assignment.vehicle;
    return {
      assignment_id: assignment.assignment_id,
      vehicle_id: assignment.vehicle_id,
      driver_id: assignment.driver_id,
      assigned_by: assignment.assigned_by,
      assigned_at: assignment.assigned_at,
      unassigned_at: assignment.unassigned_at,
      status: assignment.status,
      notes: assignment.notes,
      owner_override: Boolean(assignment.owner_override),
      owner_override_reason: assignment.owner_override_reason || null,
      owner_override_by: assignment.owner_override_by ?? null,
      owner_override_at: assignment.owner_override_at || null,
      driver_name: driver?.driver_name || null,
      driver_code: driver?.driver_code || null,
      driver_mobile: driver?.mobile || null,
      driver_owner_id: driver?.transport_owner_id ?? null,
      driver_owner_name: driver?.transportOwner?.owner_name || driver?.transportOwner?.company_name || null,
      vehicle_number: vehicle?.vehicle_number || null,
      vehicle_type: vehicle?.vehicle_type || null,
      vehicle_name: vehicle?.vehicle_name || null,
      vehicle_owner_id: vehicle?.owner_id ?? null,
      vehicle_owner_name: vehicle?.owner?.owner_name || vehicle?.owner?.company_name || null,
      driver: driver
        ? {
            driver_id: driver.driver_id,
            driver_code: driver.driver_code,
            driver_name: driver.driver_name,
            mobile: driver.mobile,
            transport_owner_id: driver.transport_owner_id,
            transport_owner_name:
              driver.transportOwner?.owner_name || driver.transportOwner?.company_name || null,
          }
        : null,
      vehicle: vehicle
        ? {
            vehicle_id: vehicle.vehicle_id,
            vehicle_number: vehicle.vehicle_number,
            vehicle_type: vehicle.vehicle_type,
            vehicle_name: vehicle.vehicle_name,
            owner_id: vehicle.owner_id,
            owner_name: vehicle.owner?.owner_name || vehicle.owner?.company_name || null,
          }
        : null,
    };
  }

  // -----------------------------------------------------------------------
  // Unassignment
  // -----------------------------------------------------------------------

  /**
   * Safely unassign an active assignment. Refuses to break a running trip.
   */
  async unassign(assignmentId, assignedBy = null) {
    const numericId = Number(assignmentId);
    if (!Number.isInteger(numericId) || numericId <= 0) {
      throw validationError('A valid assignment id is required');
    }

    return await db().$transaction(async (tx) => {
      const existing = await tx.vehicleAssignment.findUnique({
        where: { assignment_id: numericId },
        select: {
          assignment_id: true,
          vehicle_id: true,
          driver_id: true,
          status: true,
          assigned_at: true,
        },
      });
      if (!existing) throw notFoundError('ASSIGNMENT_NOT_FOUND', 'Assignment not found');
      if (existing.status !== 'active') {
        throw conflictError(
          'ASSIGNMENT_NOT_ACTIVE',
          'This assignment is already inactive.',
          { assignmentId: numericId, status: existing.status }
        );
      }

      if (typeof tx.$queryRaw === 'function') {
        await tx.$queryRaw`SELECT vehicle_id FROM transport_vehicles WHERE vehicle_id = ${existing.vehicle_id} FOR UPDATE`;
        await tx.$queryRaw`SELECT driver_id FROM drivers WHERE driver_id = ${existing.driver_id} FOR UPDATE`;
      }

      const vehicle = await tx.transportVehicle.findUnique({
        where: { vehicle_id: existing.vehicle_id },
        select: { vehicle_id: true, driver_id: true, current_status: true, is_available: true },
      });
      const driver = await tx.driver.findUnique({
        where: { driver_id: existing.driver_id },
        select: { driver_id: true, current_vehicle_id: true, status: true },
      });

      // Never release a resource that is currently on an operational trip.
      // The structured 409 carries the exact operator message and the
      // conflicting trip reference so the UI can explain the refusal.
      const activeTripProtection = await canonicalHireGate.assertNotOnActiveTrip(tx, {
        vehicleId: existing.vehicle_id,
        driverId: existing.driver_id,
      });
      if (activeTripProtection) {
        const tripRef = activeTripProtection.blockers?.[0]?.trip_ref || '';
        activeTripProtection.data = {
          ...(activeTripProtection.data || {}),
          driverTripId: existing.driver_id,
          vehicleTripId: existing.vehicle_id,
        };
        if (tripRef) activeTripProtection.data.trip_ref = tripRef;
        throw activeTripProtection;
      }

      // Do not break a pair that is already operating a booking or a hire.
      // These states consume the relationship even before a Trip exists.
      if (tx.booking && typeof tx.booking.findFirst === 'function') {
        const activeBooking = await tx.booking.findFirst({
          where: {
            driver_id: existing.driver_id,
            vehicle_id: existing.vehicle_id,
            status: { in: ACTIVE_BOOKING_STATUSES },
          },
          select: { booking_id: true, booking_number: true, status: true },
        });
        if (activeBooking) {
          throw conflictError(
            'ACTIVE_BOOKING_PROTECTED',
            'This driver and vehicle are operating an active booking. Complete or cancel the booking before unassigning.',
            { bookingId: activeBooking.booking_id, bookingNumber: activeBooking.booking_number }
          );
        }
      }

      if (tx.vehicleHire && typeof tx.vehicleHire.findFirst === 'function') {
        const activeHire = await tx.vehicleHire.findFirst({
          where: {
            driver_id: existing.driver_id,
            vehicle_id: existing.vehicle_id,
            status: { in: ACTIVE_HIRE_STATUSES },
          },
          select: { hire_id: true, status: true },
        });
        if (activeHire) {
          throw conflictError(
            'ACTIVE_HIRE_PROTECTED',
            'This driver and vehicle are committed to an active Vehicle Hire. Complete or cancel the hire before unassigning.',
            { hireId: activeHire.hire_id }
          );
        }
      }

      if (vehicle && Number(vehicle.driver_id) === Number(existing.driver_id)) {
        const data = { driver_id: null };
        if (vehicle.current_status === 'available') data.is_available = true;
        await tx.transportVehicle.update({
          where: { vehicle_id: existing.vehicle_id },
          data,
        });
      }

      if (driver && Number(driver.current_vehicle_id) === Number(existing.vehicle_id)) {
        await tx.driver.update({
          where: { driver_id: existing.driver_id },
          data: { current_vehicle_id: null },
        });
      }

      const updated = await tx.vehicleAssignment.update({
        where: { assignment_id: numericId },
        data: {
          status: 'inactive',
          unassigned_at: new Date(),
          ...(assignedBy !== null && assignedBy !== undefined ? { assigned_by: assignedBy } : {}),
        },
      });

      // Close any duplicate active rows for this pair (defensive).
      await tx.vehicleAssignment.updateMany({
        where: {
          vehicle_id: existing.vehicle_id,
          driver_id: existing.driver_id,
          status: 'active',
          assignment_id: { not: numericId },
        },
        data: { status: 'inactive', unassigned_at: new Date() },
      });

      const [updatedVehicle, updatedDriver] = await Promise.all([
        tx.transportVehicle.findUnique({
          where: { vehicle_id: existing.vehicle_id },
          include: {
            driver: {
              include: { user: { select: { first_name: true, last_name: true, phone: true } } },
            },
            owner: { select: { owner_id: true, owner_name: true, company_name: true } },
          },
        }),
        tx.driver.findUnique({
          where: { driver_id: existing.driver_id },
          include: {
            currentVehicle: {
              select: {
                vehicle_id: true,
                vehicle_number: true,
                vehicle_type: true,
                vehicle_name: true,
                current_status: true,
              },
            },
            transportOwner: { select: { owner_id: true, owner_name: true, company_name: true } },
          },
        }),
      ]);

      return {
        assignment: updated,
        vehicle: updatedVehicle,
        driver: updatedDriver,
      };
    });
  }

  async unassignByVehicle(vehicleId) {
    const numericVehicleId = Number(vehicleId);
    if (!Number.isInteger(numericVehicleId) || numericVehicleId <= 0) {
      throw validationError('A valid vehicleId is required');
    }
    const active = await db().vehicleAssignment.findFirst({
      where: { vehicle_id: numericVehicleId, status: 'active' },
      orderBy: { assignment_id: 'desc' },
      select: { assignment_id: true },
    });
    if (!active) {
      throw notFoundError('ASSIGNMENT_NOT_FOUND', 'No active driver assignment found for this vehicle');
    }
    return this.unassign(active.assignment_id);
  }

  // -----------------------------------------------------------------------
  // Filter options (real DB values — nothing hardcoded)
  // -----------------------------------------------------------------------

  async getFilterOptions() {
    const [owners, vehicleTypes, driverStatuses, vehicleStatuses] = await Promise.all([
      db().vehicleOwner.findMany({
        select: { owner_id: true, owner_name: true, company_name: true, owner_type: true },
        orderBy: [{ owner_name: 'asc' }, { owner_id: 'asc' }],
        take: 500,
      }),
      db().transportVehicle.findMany({
        distinct: ['vehicle_type'],
        select: { vehicle_type: true },
        orderBy: { vehicle_type: 'asc' },
      }),
      db().driver.findMany({
        distinct: ['status'],
        select: { status: true },
        orderBy: { status: 'asc' },
      }),
      db().transportVehicle.findMany({
        distinct: ['current_status'],
        select: { current_status: true },
        orderBy: { current_status: 'asc' },
      }),
    ]);

    return {
      owners: owners.map((owner) => ({
        id: owner.owner_id,
        name: owner.owner_name || owner.company_name || `Owner #${owner.owner_id}`,
        type: owner.owner_type,
      })),
      vehicleTypes: vehicleTypes.map((row) => row.vehicle_type).filter(Boolean),
      driverStatuses: driverStatuses.map((row) => row.status).filter(Boolean),
      vehicleStatuses: vehicleStatuses.map((row) => row.current_status).filter(Boolean),
    };
  }
}

module.exports = DriverVehicleAssignmentService;
