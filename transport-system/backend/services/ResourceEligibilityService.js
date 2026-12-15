/**
 * ResourceEligibilityService
 * ---------------------------------------------------------------------------
 * Single source of truth for Driver <-> Vehicle assignment eligibility.
 *
 * Both Vehicle Management and the Unified Assignment workspace use these
 * predicates / classifiers. The rules are intentionally separated into:
 *
 *   1. Operational eligibility  (status, existing driver/vehicle pointer,
 *      active trip, conflicting booking, active Vehicle Hire)
 *   2. Ownership compatibility  (same owner, owner review required, or a
 *      different owner)
 *
 * Ownership NEVER changes operational availability. An ownerless vehicle is
 * operationally available; it is simply routed to the "Requires Owner Review"
 * section instead of the normal "Available" section.
 *
 * Ownerless assignments require an explicit override by a System
 * Administrator (`super_admin`). The override is recorded on the assignment
 * row and in `audit_logs`; the vehicle's `owner_id` is never modified.
 */

'use strict';

const prismaModule = require('../config/prisma');
const {
  getOperationalActiveTripWhere,
  OPERATIONAL_TRIP_STATUSES,
} = require('../utils/operationalTripStatus');

function db() {
  return prismaModule.prisma;
}

/**
 * Bookings in these states already consume the resource operationally.
 * `confirmed` / `driver_assigned` remain planning states and do not block a
 * counterpart that is still being selected.
 */
const ACTIVE_BOOKING_STATUSES = Object.freeze([
  'pickup_started',
  'pickup_completed',
  'in_transit',
  'out_for_delivery',
]);

const ACTIVE_HIRE_STATUSES = Object.freeze(['CONFIRMED', 'ACTIVE']);

const SECTION = Object.freeze({
  AVAILABLE: 'available',
  OWNER_REVIEW: 'owner_review',
  INCOMPATIBLE_OWNER: 'incompatible_owner',
  UNAVAILABLE: 'unavailable',
});

const OWNER_STATE = Object.freeze({
  COMPATIBLE: 'compatible',
  REVIEW: 'owner_review',
  INCOMPATIBLE: 'incompatible',
  NOT_EVALUATED: 'not_evaluated',
});

const FALSE_WHERE = Object.freeze({ vehicle_id: -1 });
const FALSE_DRIVER_WHERE = Object.freeze({ driver_id: -1 });

function isSet(value) {
  return value !== null && value !== undefined && value !== '';
}

function normalizeOwnerId(value) {
  if (!isSet(value)) return null;
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : null;
}

function normalizeResourceId(value) {
  if (!isSet(value)) return null;
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : null;
}

function canOverrideOwnerless(viewer) {
  return String(viewer?.role || '').toLowerCase() === 'super_admin';
}

function ownerStateFor(resourceOwnerId, counterpartOwnerId) {
  const resourceOwner = normalizeOwnerId(resourceOwnerId);
  const counterpartOwner = normalizeOwnerId(counterpartOwnerId);

  if (resourceOwner !== null && counterpartOwner !== null) {
    return resourceOwner === counterpartOwner
      ? OWNER_STATE.COMPATIBLE
      : OWNER_STATE.INCOMPATIBLE;
  }

  // One side or both sides are ownerless. Ownership can never be inferred.
  return OWNER_STATE.REVIEW;
}

function reviewReason(resourceOwnerId, counterpartOwnerId, resourceType) {
  const resourceOwner = normalizeOwnerId(resourceOwnerId);
  const counterpartOwner = normalizeOwnerId(counterpartOwnerId);

  if (resourceOwner === null && counterpartOwner === null) {
    return {
      code: 'BOTH_OWNERLESS',
      message:
        'Both resources have no transport owner. A System Administrator must explicitly approve an ownerless assignment override.',
    };
  }
  if (resourceOwner === null) {
    return {
      code: resourceType === 'vehicle' ? 'VEHICLE_OWNER_MISSING' : 'DRIVER_OWNER_MISSING',
      message:
        resourceType === 'vehicle'
          ? 'This vehicle has no transport owner. A System Administrator can approve an ownerless assignment override; the owner field will not be changed.'
          : 'This driver has no transport owner. A System Administrator can approve an ownerless assignment override; the owner field will not be changed.',
    };
  }
  return {
    code: resourceType === 'vehicle' ? 'DRIVER_OWNER_MISSING' : 'VEHICLE_OWNER_MISSING',
    message:
      resourceType === 'vehicle'
        ? 'The selected driver has no transport owner. A System Administrator can approve an ownerless assignment override.'
        : 'The selected vehicle has no transport owner. A System Administrator can approve an ownerless assignment override.',
  };
}

// ---------------------------------------------------------------------------
// Operational predicates (Prisma where clauses)
// ---------------------------------------------------------------------------

function bookingConflictWhere({ counterpartDriverId } = {}) {
  const driverId = normalizeResourceId(counterpartDriverId);
  return {
    status: { in: ACTIVE_BOOKING_STATUSES },
    ...(driverId !== null ? { driver_id: { not: driverId } } : {}),
  };
}

function hireConflictWhere({ counterpartDriverId, counterpartVehicleId } = {}) {
  const driverId = normalizeResourceId(counterpartDriverId);
  const vehicleId = normalizeResourceId(counterpartVehicleId);
  return {
    status: { in: ACTIVE_HIRE_STATUSES },
    ...(driverId !== null ? { driver_id: { not: driverId } } : {}),
    ...(vehicleId !== null ? { vehicle_id: { not: vehicleId } } : {}),
  };
}

/**
 * Vehicles that can be offered for the selected driver.
 *
 * A vehicle already booked/hired to the SAME driver is not a conflict: the
 * pair is still assignable. A different driver's booking/hire is a conflict.
 */
function vehicleOperationalWhere({ counterpartDriverId } = {}) {
  const bookingConflict = bookingConflictWhere({ counterpartDriverId });
  const hireConflict = hireConflictWhere({ counterpartDriverId });
  return {
    driver_id: null,
    is_available: true,
    current_status: 'available',
    trips: { none: getOperationalActiveTripWhere() },
    vehicleAssignments: { none: { status: 'active' } },
    vehicleHires: { none: hireConflict },
    NOT: { bookings: { some: bookingConflict } },
  };
}

/**
 * Drivers that can be offered for the selected vehicle.
 */
function driverOperationalWhere({ counterpartVehicleId } = {}) {
  const bookingConflict = {
    status: { in: ACTIVE_BOOKING_STATUSES },
    ...(normalizeResourceId(counterpartVehicleId) !== null
      ? { vehicle_id: { not: normalizeResourceId(counterpartVehicleId) } }
      : {}),
  };
  const hireConflict = hireConflictWhere({ counterpartVehicleId });
  return {
    current_vehicle_id: null,
    is_available: true,
    status: 'available',
    trips: { none: getOperationalActiveTripWhere() },
    vehicleAssignments: { none: { status: 'active' } },
    vehicleHires: { none: hireConflict },
    NOT: { bookings: { some: bookingConflict } },
  };
}

/**
 * Explicit negation of the vehicle operational predicate. Kept as an OR list
 * so it works reliably with Prisma relation filters and is easy to audit.
 */
function vehicleNotOperationalWhere({ counterpartDriverId } = {}) {
  const bookingConflict = bookingConflictWhere({ counterpartDriverId });
  const hireConflict = hireConflictWhere({ counterpartDriverId });
  return {
    OR: [
      { driver_id: { not: null } },
      { is_available: false },
      { is_available: null },
      { current_status: null },
      { current_status: { not: 'available' } },
      { trips: { some: getOperationalActiveTripWhere() } },
      { vehicleAssignments: { some: { status: 'active' } } },
      { vehicleHires: { some: hireConflict } },
      { bookings: { some: bookingConflict } },
    ],
  };
}

function driverNotOperationalWhere({ counterpartVehicleId } = {}) {
  const vehicleId = normalizeResourceId(counterpartVehicleId);
  const bookingConflict = {
    status: { in: ACTIVE_BOOKING_STATUSES },
    ...(vehicleId !== null ? { vehicle_id: { not: vehicleId } } : {}),
  };
  const hireConflict = hireConflictWhere({ counterpartVehicleId });
  return {
    OR: [
      { current_vehicle_id: { not: null } },
      { is_available: false },
      { is_available: null },
      { status: null },
      { status: { not: 'available' } },
      { trips: { some: getOperationalActiveTripWhere() } },
      { vehicleAssignments: { some: { status: 'active' } } },
      { vehicleHires: { some: hireConflict } },
      { bookings: { some: bookingConflict } },
    ],
  };
}

// ---------------------------------------------------------------------------
// Unavailability reason predicates (mutually exclusive when combined)
// ---------------------------------------------------------------------------

const vehicleActiveAssignmentWhere = {
  OR: [
    { driver_id: { not: null } },
    { vehicleAssignments: { some: { status: 'active' } } },
  ],
};

const driverActiveAssignmentWhere = {
  OR: [
    { current_vehicle_id: { not: null } },
    { vehicleAssignments: { some: { status: 'active' } } },
  ],
};

function vehicleStatusUnavailableWhere() {
  return {
    OR: [
      { is_available: false },
      { is_available: null },
      { current_status: null },
      { current_status: { not: 'available' } },
    ],
  };
}

function driverStatusUnavailableWhere() {
  return {
    OR: [
      { is_available: false },
      { is_available: null },
      { status: null },
      { status: { not: 'available' } },
    ],
  };
}

// ---------------------------------------------------------------------------
// Section predicates
// ---------------------------------------------------------------------------

function ownerMatchesWhere(ownerId) {
  const normalized = normalizeOwnerId(ownerId);
  if (normalized === null) return null;
  return { owner_id: normalized };
}

function vehicleSectionWhere(section, { counterpartDriverId, counterpartOwnerId } = {}) {
  const operational = vehicleOperationalWhere({ counterpartDriverId });
  const ownerId = normalizeOwnerId(counterpartOwnerId);

  switch (section) {
    case SECTION.AVAILABLE:
      return ownerId === null
        ? FALSE_WHERE
        : { AND: [operational, ownerMatchesWhere(ownerId)] };
    case SECTION.OWNER_REVIEW:
      return ownerId === null
        ? operational
        : { AND: [operational, { owner_id: null }] };
    case SECTION.INCOMPATIBLE_OWNER:
      return ownerId === null
        ? FALSE_WHERE
        : {
            AND: [
              operational,
              { owner_id: { not: null } },
              { owner_id: { not: ownerId } },
            ],
          };
    case SECTION.UNAVAILABLE:
      return vehicleNotOperationalWhere({ counterpartDriverId });
    default:
      throw new Error(`Unknown vehicle section: ${section}`);
  }
}

function driverSectionWhere(section, { counterpartVehicleId, counterpartOwnerId } = {}) {
  const operational = driverOperationalWhere({ counterpartVehicleId });
  const ownerId = normalizeOwnerId(counterpartOwnerId);

  switch (section) {
    case SECTION.AVAILABLE:
      return ownerId === null
        ? FALSE_DRIVER_WHERE
        : { AND: [operational, { transport_owner_id: ownerId }] };
    case SECTION.OWNER_REVIEW:
      return ownerId === null
        ? operational
        : { AND: [operational, { transport_owner_id: null }] };
    case SECTION.INCOMPATIBLE_OWNER:
      return ownerId === null
        ? FALSE_DRIVER_WHERE
        : {
            AND: [
              operational,
              { transport_owner_id: { not: null } },
              { transport_owner_id: { not: ownerId } },
            ],
          };
    case SECTION.UNAVAILABLE:
      return driverNotOperationalWhere({ counterpartVehicleId });
    default:
      throw new Error(`Unknown driver section: ${section}`);
  }
}

// ---------------------------------------------------------------------------
// Pure classifiers (used for single rows and for page items)
// ---------------------------------------------------------------------------

function operationalFailure(type, row, counterpartId) {
  if (type === 'vehicle') {
    if (row.driver_id !== null && row.driver_id !== undefined) {
      return {
        code: 'ACTIVE_DRIVER_ASSIGNMENT',
        message: 'This vehicle already has an assigned driver.',
        reason: 'active_assignment',
      };
    }
    if ((row.vehicleAssignments || []).some((assignment) => assignment.status === 'active')) {
      return {
        code: 'ACTIVE_DRIVER_ASSIGNMENT',
        message: 'This vehicle has an active driver assignment.',
        reason: 'active_assignment',
      };
    }
  } else {
    if (row.current_vehicle_id !== null && row.current_vehicle_id !== undefined) {
      return {
        code: 'ACTIVE_VEHICLE_ASSIGNMENT',
        message: 'This driver already has an assigned vehicle.',
        reason: 'active_assignment',
      };
    }
    if ((row.vehicleAssignments || []).some((assignment) => assignment.status === 'active')) {
      return {
        code: 'ACTIVE_VEHICLE_ASSIGNMENT',
        message: 'This driver has an active vehicle assignment.',
        reason: 'active_assignment',
      };
    }
  }

  if ((row.trips || []).length > 0) {
    return {
      code: type === 'vehicle' ? 'VEHICLE_HAS_ACTIVE_TRIP' : 'DRIVER_HAS_ACTIVE_TRIP',
      message:
        type === 'vehicle'
          ? 'This vehicle is on an active trip.'
          : 'This driver is on an active trip.',
      reason: 'active_trip',
    };
  }

  if (type === 'vehicle') {
    const conflict = (row.bookings || []).find((booking) => {
      if (!ACTIVE_BOOKING_STATUSES.includes(booking.status)) return false;
      if (counterpartId === null || counterpartId === undefined) return true;
      return String(booking.driver_id) !== String(counterpartId);
    });
    if (conflict) {
      return {
        code: 'VEHICLE_HAS_ACTIVE_BOOKING',
        message: 'This vehicle is committed to a conflicting active booking.',
        reason: 'conflicting_booking',
      };
    }

    const hire = (row.vehicleHires || []).find((record) => {
      if (!ACTIVE_HIRE_STATUSES.includes(record.status)) return false;
      if (counterpartId === null || counterpartId === undefined) return true;
      return String(record.driver_id) !== String(counterpartId);
    });
    if (hire) {
      return {
        code: 'VEHICLE_HAS_ACTIVE_HIRE',
        message: 'This vehicle is committed to a conflicting active Vehicle Hire.',
        reason: 'active_hire',
      };
    }
  } else {
    const conflict = (row.bookings || []).find((booking) => {
      if (!ACTIVE_BOOKING_STATUSES.includes(booking.status)) return false;
      if (counterpartId === null || counterpartId === undefined) return true;
      return String(booking.vehicle_id) !== String(counterpartId);
    });
    if (conflict) {
      return {
        code: 'DRIVER_HAS_ACTIVE_BOOKING',
        message: 'This driver is committed to a conflicting active booking.',
        reason: 'conflicting_booking',
      };
    }

    const hire = (row.vehicleHires || []).find((record) => {
      if (!ACTIVE_HIRE_STATUSES.includes(record.status)) return false;
      if (counterpartId === null || counterpartId === undefined) return true;
      return String(record.vehicle_id) !== String(counterpartId);
    });
    if (hire) {
      return {
        code: 'DRIVER_HAS_ACTIVE_HIRE',
        message: 'This driver is committed to a conflicting active Vehicle Hire.',
        reason: 'active_hire',
      };
    }
  }

  if (type === 'vehicle') {
    if (row.current_status !== 'available' || row.is_available !== true) {
      return {
        code: 'VEHICLE_NOT_ASSIGNABLE',
        message:
          row.current_status && row.current_status !== 'available'
            ? `This vehicle is currently ${String(row.current_status).replace(/_/g, ' ')} and cannot be assigned.`
            : 'This vehicle is not available for assignment.',
        reason: 'not_available',
      };
    }
  } else if (row.status !== 'available' || row.is_available !== true) {
    return {
      code:
        row.status === 'on_trip'
          ? 'DRIVER_HAS_ACTIVE_TRIP'
          : 'DRIVER_NOT_AVAILABLE',
      message:
        row.status && row.status !== 'available'
          ? `This driver is currently ${String(row.status).replace(/_/g, ' ')} and cannot be assigned.`
          : 'This driver is not available for assignment.',
      reason: row.status === 'on_trip' ? 'active_trip' : 'not_available',
    };
  }

  return null;
}

function operationalStatusFor(type, row, failure) {
  if (failure?.reason === 'active_trip') return 'on_trip';
  if (failure?.reason === 'active_assignment') return 'assigned';
  if (failure?.reason === 'conflicting_booking' || failure?.reason === 'active_hire') return 'assigned';
  if (type === 'vehicle') {
    if (row.current_status === 'maintenance') return 'maintenance';
    if (row.current_status === 'available' && row.is_available === true) return 'available';
    return 'inactive';
  }
  if (row.status === 'on_trip') return 'on_trip';
  if (row.status === 'available' && row.is_available === true) return 'available';
  return 'inactive';
}

function classifyVehicle(vehicle, options = {}) {
  const {
    counterpartDriverId = null,
    counterpartOwnerId,
    counterpartOwnerName = null,
    viewer = null,
    evaluateOwner = true,
  } = options;

  const failure = operationalFailure('vehicle', vehicle, counterpartDriverId);
  const operational = failure === null;
  const ownerState = evaluateOwner
    ? ownerStateFor(vehicle.owner_id, counterpartOwnerId)
    : OWNER_STATE.NOT_EVALUATED;

  let section = SECTION.UNAVAILABLE;
  let exclusionCode = failure?.code || null;
  let exclusionMessage = failure?.message || null;

  if (operational) {
    if (ownerState === OWNER_STATE.COMPATIBLE) {
      section = SECTION.AVAILABLE;
    } else if (ownerState === OWNER_STATE.INCOMPATIBLE) {
      section = SECTION.INCOMPATIBLE_OWNER;
      exclusionCode = 'DIFFERENT_OWNER';
      exclusionMessage = counterpartOwnerName
        ? `This vehicle belongs to "${vehicle.ownerName || vehicle.owner_name || 'another owner'}" but the selected driver belongs to "${counterpartOwnerName}".`
        : 'This vehicle belongs to a different transport owner than the selected driver.';
    } else {
      section = SECTION.OWNER_REVIEW;
      const review = reviewReason(vehicle.owner_id, counterpartOwnerId, 'vehicle');
      exclusionCode = review.code;
      exclusionMessage = review.message;
    }
  }

  const overrideAllowed = section === SECTION.OWNER_REVIEW && canOverrideOwnerless(viewer);

  return {
    resource_type: 'vehicle',
    operational_eligible: operational,
    operational_status: operationalStatusFor('vehicle', vehicle, failure),
    owner_state: ownerState,
    owner_missing: normalizeOwnerId(vehicle.owner_id) === null,
    owner_present: normalizeOwnerId(vehicle.owner_id) !== null,
    section,
    exclusion_code: exclusionCode,
    exclusion_message: exclusionMessage,
    exclusion_reason: failure?.reason || (section === SECTION.OWNER_REVIEW ? 'owner_review' : section === SECTION.INCOMPATIBLE_OWNER ? 'different_owner' : null),
    owner_override_required: section === SECTION.OWNER_REVIEW,
    owner_override_allowed: overrideAllowed,
    assignable: section === SECTION.AVAILABLE,
  };
}

function classifyDriver(driver, options = {}) {
  const {
    counterpartVehicleId = null,
    counterpartOwnerId,
    counterpartOwnerName = null,
    viewer = null,
    evaluateOwner = true,
  } = options;

  const failure = operationalFailure('driver', driver, counterpartVehicleId);
  const operational = failure === null;
  const ownerState = evaluateOwner
    ? ownerStateFor(driver.transport_owner_id, counterpartOwnerId)
    : OWNER_STATE.NOT_EVALUATED;

  let section = SECTION.UNAVAILABLE;
  let exclusionCode = failure?.code || null;
  let exclusionMessage = failure?.message || null;

  if (operational) {
    if (ownerState === OWNER_STATE.COMPATIBLE) {
      section = SECTION.AVAILABLE;
    } else if (ownerState === OWNER_STATE.INCOMPATIBLE) {
      section = SECTION.INCOMPATIBLE_OWNER;
      exclusionCode = 'DIFFERENT_OWNER';
      exclusionMessage = counterpartOwnerName
        ? `This driver belongs to "${driver.ownerName || driver.owner_name || 'another owner'}" but the selected vehicle belongs to "${counterpartOwnerName}".`
        : 'This driver belongs to a different transport owner than the selected vehicle.';
    } else {
      section = SECTION.OWNER_REVIEW;
      const review = reviewReason(driver.transport_owner_id, counterpartOwnerId, 'driver');
      exclusionCode = review.code;
      exclusionMessage = review.message;
    }
  }

  const overrideAllowed = section === SECTION.OWNER_REVIEW && canOverrideOwnerless(viewer);

  return {
    resource_type: 'driver',
    operational_eligible: operational,
    operational_status: operationalStatusFor('driver', driver, failure),
    owner_state: ownerState,
    owner_missing: normalizeOwnerId(driver.transport_owner_id) === null,
    owner_present: normalizeOwnerId(driver.transport_owner_id) !== null,
    section,
    exclusion_code: exclusionCode,
    exclusion_message: exclusionMessage,
    exclusion_reason: failure?.reason || (section === SECTION.OWNER_REVIEW ? 'owner_review' : section === SECTION.INCOMPATIBLE_OWNER ? 'different_owner' : null),
    owner_override_required: section === SECTION.OWNER_REVIEW,
    owner_override_allowed: overrideAllowed,
    assignable: section === SECTION.AVAILABLE,
  };
}

// ---------------------------------------------------------------------------
// Count helpers
// ---------------------------------------------------------------------------

function ensureArrayWhere(where) {
  if (!where) return [];
  return Array.isArray(where) ? where : [where];
}

async function countVehicleSections({ scopeWhere, counterpartDriverId, counterpartOwnerId }) {
  const operational = vehicleOperationalWhere({ counterpartDriverId });
  const ownerId = normalizeOwnerId(counterpartOwnerId);
  const scope = ensureArrayWhere(scopeWhere);
  const and = (...parts) => ({ AND: [...scope, ...parts.filter(Boolean)] });

  const [
    total,
    operationalTotal,
    available,
    ownerReview,
    incompatible,
    activeAssignment,
    activeTrip,
    conflictingBooking,
    activeHire,
  ] = await Promise.all([
    db().transportVehicle.count({ where: { AND: scope } }),
    db().transportVehicle.count({ where: and(operational) }),
    ownerId === null
      ? Promise.resolve(0)
      : db().transportVehicle.count({ where: and(operational, { owner_id: ownerId }) }),
    db().transportVehicle.count({
      where: and(operational, ...(ownerId === null ? [] : [{ owner_id: null }])),
    }),
    ownerId === null
      ? Promise.resolve(0)
      : db().transportVehicle.count({
          where: and(
            operational,
            { owner_id: { not: null } },
            { owner_id: { not: ownerId } }
          ),
        }),
    db().transportVehicle.count({ where: and(vehicleActiveAssignmentWhere) }),
    db().transportVehicle.count({
      where: and(
        { NOT: vehicleActiveAssignmentWhere },
        { trips: { some: getOperationalActiveTripWhere() } }
      ),
    }),
    db().transportVehicle.count({
      where: and(
        { NOT: vehicleActiveAssignmentWhere },
        { NOT: { trips: { some: getOperationalActiveTripWhere() } } },
        { bookings: { some: bookingConflictWhere({ counterpartDriverId }) } }
      ),
    }),
    db().transportVehicle.count({
      where: and(
        { NOT: vehicleActiveAssignmentWhere },
        { NOT: { trips: { some: getOperationalActiveTripWhere() } } },
        { NOT: { bookings: { some: bookingConflictWhere({ counterpartDriverId }) } } },
        { vehicleHires: { some: hireConflictWhere({ counterpartDriverId }) } }
      ),
    }),
  ]);

  const unavailable = Math.max(0, total - operationalTotal);
  const otherUnavailable = Math.max(
    0,
    unavailable - activeAssignment - activeTrip - conflictingBooking - activeHire
  );

  return {
    total,
    operational_available: operationalTotal,
    available,
    owner_compatible: available,
    owner_review: ownerReview,
    incompatible_owner: incompatible,
    unavailable,
    unavailable_active_assignment: activeAssignment,
    unavailable_active_trip: activeTrip,
    unavailable_conflicting_booking: conflictingBooking,
    unavailable_active_hire: activeHire,
    unavailable_status: otherUnavailable,
    hidden: ownerReview + incompatible,
    hiddenOwnerMissing: ownerReview,
    hiddenOwnerMismatch: incompatible,
  };
}

async function countDriverSections({ scopeWhere, counterpartVehicleId, counterpartOwnerId }) {
  const operational = driverOperationalWhere({ counterpartVehicleId });
  const ownerId = normalizeOwnerId(counterpartOwnerId);
  const scope = ensureArrayWhere(scopeWhere);
  const and = (...parts) => ({ AND: [...scope, ...parts.filter(Boolean)] });
  const vehicleId = normalizeResourceId(counterpartVehicleId);
  const bookingConflict = {
    status: { in: ACTIVE_BOOKING_STATUSES },
    ...(vehicleId !== null ? { vehicle_id: { not: vehicleId } } : {}),
  };
  const hireConflict = hireConflictWhere({ counterpartVehicleId });

  const [
    total,
    operationalTotal,
    available,
    ownerReview,
    incompatible,
    activeAssignment,
    activeTrip,
    conflictingBooking,
    activeHire,
  ] = await Promise.all([
    db().driver.count({ where: { AND: scope } }),
    db().driver.count({ where: and(operational) }),
    ownerId === null
      ? Promise.resolve(0)
      : db().driver.count({ where: and(operational, { transport_owner_id: ownerId }) }),
    db().driver.count({
      where: and(operational, ...(ownerId === null ? [] : [{ transport_owner_id: null }])),
    }),
    ownerId === null
      ? Promise.resolve(0)
      : db().driver.count({
          where: and(
            operational,
            { transport_owner_id: { not: null } },
            { transport_owner_id: { not: ownerId } }
          ),
        }),
    db().driver.count({ where: and(driverActiveAssignmentWhere) }),
    db().driver.count({
      where: and(
        { NOT: driverActiveAssignmentWhere },
        { trips: { some: getOperationalActiveTripWhere() } }
      ),
    }),
    db().driver.count({
      where: and(
        { NOT: driverActiveAssignmentWhere },
        { NOT: { trips: { some: getOperationalActiveTripWhere() } } },
        { bookings: { some: bookingConflict } }
      ),
    }),
    db().driver.count({
      where: and(
        { NOT: driverActiveAssignmentWhere },
        { NOT: { trips: { some: getOperationalActiveTripWhere() } } },
        { NOT: { bookings: { some: bookingConflict } } },
        { vehicleHires: { some: hireConflict } }
      ),
    }),
  ]);

  const unavailable = Math.max(0, total - operationalTotal);
  const otherUnavailable = Math.max(
    0,
    unavailable - activeAssignment - activeTrip - conflictingBooking - activeHire
  );

  return {
    total,
    operational_available: operationalTotal,
    available,
    owner_compatible: available,
    owner_review: ownerReview,
    incompatible_owner: incompatible,
    unavailable,
    unavailable_active_assignment: activeAssignment,
    unavailable_active_trip: activeTrip,
    unavailable_conflicting_booking: conflictingBooking,
    unavailable_active_hire: activeHire,
    unavailable_status: otherUnavailable,
    hidden: ownerReview + incompatible,
    hiddenOwnerMissing: ownerReview,
    hiddenOwnerMismatch: incompatible,
  };
}

module.exports = {
  ACTIVE_BOOKING_STATUSES,
  ACTIVE_HIRE_STATUSES,
  OPERATIONAL_TRIP_STATUSES,
  SECTION,
  OWNER_STATE,
  FALSE_WHERE,
  FALSE_DRIVER_WHERE,
  canOverrideOwnerless,
  normalizeOwnerId,
  ownerStateFor,
  vehicleOperationalWhere,
  driverOperationalWhere,
  vehicleNotOperationalWhere,
  driverNotOperationalWhere,
  vehicleSectionWhere,
  driverSectionWhere,
  vehicleActiveAssignmentWhere,
  driverActiveAssignmentWhere,
  vehicleStatusUnavailableWhere,
  driverStatusUnavailableWhere,
  classifyVehicle,
  classifyDriver,
  countVehicleSections,
  countDriverSections,
};
