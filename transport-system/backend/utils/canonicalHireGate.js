/**
 * utils/canonicalHireGate.js
 * ---------------------------------------------------------------------------
 * The SERVER-SIDE enforcement companion to `utils/fleetReadiness.js`.
 *
 * `fleetReadiness` is pure: given a vehicle and a driver it decides whether
 * `READY_TO_HIRE` is true. This module is the one place that re-loads the
 * authoritative rows inside a transaction, evaluates that SAME gate against
 * fresh state, and turns a refusal into a structured 409/400 error carrying
 * `{ code, message, blockers }`.
 *
 * It also owns the atomic vehicle <-> driver pairing write used on hire and
 * on controlled driver swaps, so a vehicle can never enter an active trip with
 * a vehicle pointer and no driver/assignment link.
 */

'use strict';

const { ConflictError, ValidationError } = require('./AppError');
const fleetReadiness = require('./fleetReadiness');
const { getOperationalActiveTripWhere } = require('./operationalTripStatus');

const CONFLICT_BLOCKER_CODES = new Set([
  'VEHICLE_ON_TRIP',
  'DRIVER_ON_TRIP',
  'VEHICLE_INACTIVE',
  'DRIVER_INACTIVE',
  'DRIVER_DL_EXPIRED',
]);

function isConflictBlocker(blocker) {
  const code = String(blocker?.code || '');
  return CONFLICT_BLOCKER_CODES.has(code) || code.startsWith('DOC_EXPIRED_');
}

function activeTripRef(trip) {
  if (!trip) return 'active trip';
  return trip.trip_number
    || trip.trip_ref
    || trip.booking?.booking_number
    || (trip.trip_id != null ? `#${trip.trip_id}` : 'active trip');
}

function buildGateError(gate, overrides = {}) {
  const blockers = Array.isArray(gate?.blockers) ? gate.blockers : [];
  if (blockers.length === 0) return null;
  const first = blockers[0];
  const isConflict = blockers.some(isConflictBlocker);
  const message = overrides.message
    || gate.message
    || first.message
    || 'Hire requirements are not met';
  const ErrorCtor = isConflict ? ConflictError : ValidationError;
  const error = new ErrorCtor({ message, details: blockers });
  const code = overrides.code || first.code || (isConflict ? 'HIRE_CONFLICT' : 'HIRE_VALIDATION');
  // Preserve the canonical blocker code as the machine-readable code while
  // keeping the AppError inheritance/route behaviour (409 vs 400).
  error.code = code;
  error.errorCode = code;
  error.blockers = blockers;
  error.details = blockers;
  error.data = { ...(error.data || {}), code, blockers };
  return error;
}

const ACTIVE_TRIP_SELECT = {
  trip_id: true,
  trip_number: true,
  status: true,
  trip_date: true,
  booking_id: true,
  vehicle_id: true,
  driver_id: true,
  pickup_location: true,
  pickup_city: true,
  drop_location: true,
  drop_city: true,
  driver: {
    select: {
      driver_id: true,
      driver_name: true,
      driver_code: true,
      mobile: true,
    },
  },
  booking: { select: { booking_id: true, booking_number: true } },
};

/**
 * Read the single operationally-active trip currently occupying a vehicle or
 * driver, excluding the trip being mutated.
 *
 * Returns `undefined` when the client double has no trip query support, so the
 * pure evaluator can fall back to relations already attached to the entity.
 */
async function findActiveTripFor(client, resource, id, { excludeTripId = null } = {}) {
  if (id == null || !client || !client.trip) return null;
  const hasFindFirst = typeof client.trip.findFirst === 'function';
  const hasFindMany = typeof client.trip.findMany === 'function';
  if (!hasFindFirst && !hasFindMany) return undefined;

  const numericId = Number(id);
  if (!Number.isInteger(numericId) || numericId <= 0) return null;

  const resourceField = resource === 'vehicle' ? 'vehicle_id' : 'driver_id';
  const where = {
    ...getOperationalActiveTripWhere(),
    [resourceField]: numericId,
  };
  if (excludeTripId != null && Number.isFinite(Number(excludeTripId))) {
    where.trip_id = { not: Number(excludeTripId) };
  }

  // Test doubles sometimes ignore parts of `where` (status OR-clause,
  // `trip_id: { not }`, resource id). Re-validate the returned row so a fake
  // can never manufacture a phantom conflict with the trip being mutated.
  const present = (trip) => {
    if (!trip) return null;
    if (excludeTripId != null && Number(trip.trip_id) === Number(excludeTripId)) return null;
    if (trip[resourceField] != null && Number(trip[resourceField]) !== numericId) return null;
    if (trip.status != null && !fleetReadiness.isOperationallyActiveTrip(trip)) return null;
    return trip;
  };

  if (hasFindFirst) {
    return present(await client.trip.findFirst({
      where,
      orderBy: { trip_id: 'desc' },
      select: ACTIVE_TRIP_SELECT,
    }));
  }
  const rows = await client.trip.findMany({
    where,
    orderBy: { trip_id: 'desc' },
    take: 1,
    select: ACTIVE_TRIP_SELECT,
  });
  return present((Array.isArray(rows) && rows[0]) || null);
}

async function loadVehicle(client, vehicleId, fallback) {
  if (vehicleId != null && client?.transportVehicle && typeof client.transportVehicle.findUnique === 'function') {
    const fresh = await client.transportVehicle.findUnique({
      where: { vehicle_id: Number(vehicleId) },
      include: { owner: true },
    });
    if (fresh) return fresh;
    if (fallback === undefined) return null;
  }
  return fallback || null;
}

async function loadDriver(client, driverId, fallback) {
  if (driverId != null && client?.driver && typeof client.driver.findUnique === 'function') {
    const fresh = await client.driver.findUnique({
      where: { driver_id: Number(driverId) },
      include: { transportOwner: true },
    });
    if (fresh) return fresh;
    if (fallback === undefined) return null;
  }
  return fallback || null;
}

/**
 * Load fresh rows and evaluate the canonical gate. Never writes.
 *
 * @param {Object} client PrismaClient or transaction client
 * @param {Object} opts
 * @param {number} [opts.vehicleId]
 * @param {number} [opts.driverId]
 * @param {Object} [opts.vehicle] fallback/known row for total projections or
 *   clients without DB delegates (unit doubles)
 * @param {Object} [opts.driver]
 * @param {number|null} [opts.excludeTripId]
 * @param {Date} [opts.now]
 * @param {boolean} [opts.requireVehicle=true]
 * @param {boolean} [opts.requireDriver=true]
 * @param {boolean} [opts.driverOnly=false]
 * @param {Object|null} [opts.vehicleActiveTrip] explicit override
 * @param {Object|null} [opts.driverActiveTrip] explicit override
 */
async function loadCanonicalHireGate(client, opts = {}) {
  const now = opts.now || new Date();
  const excludeTripId = opts.excludeTripId ?? null;
  const requireVehicle = opts.requireVehicle !== false && opts.driverOnly !== true;
  const requireDriver = opts.driverOnly === true ? true : opts.requireDriver !== false;
  const vehicleId = opts.vehicleId ?? opts.vehicle?.vehicle_id ?? null;
  const driverId = opts.driverId ?? opts.driver?.driver_id ?? null;

  let vehicle = null;
  let driver = null;

  if (!opts.driverOnly && (vehicleId != null || opts.vehicle !== undefined || requireVehicle)) {
    vehicle = await loadVehicle(client, vehicleId, opts.vehicle);
  }
  if (requireDriver || opts.driverOnly === true) {
    driver = await loadDriver(client, driverId, opts.driver);
  }

  let vehicleActiveTrip;
  if (opts.vehicleActiveTrip !== undefined) {
    vehicleActiveTrip = opts.vehicleActiveTrip;
  } else if (opts.driverOnly === true || vehicleId == null) {
    vehicleActiveTrip = null;
  } else {
    vehicleActiveTrip = await findActiveTripFor(client, 'vehicle', vehicleId, { excludeTripId });
  }

  let driverActiveTrip;
  if (opts.driverActiveTrip !== undefined) {
    driverActiveTrip = opts.driverActiveTrip;
  } else if (driverId == null || !requireDriver) {
    driverActiveTrip = null;
  } else {
    driverActiveTrip = await findActiveTripFor(client, 'driver', driverId, { excludeTripId });
  }

  const gate = fleetReadiness.evaluateCanonicalHireGate({
    vehicle,
    driver,
    now,
    excludeTripId,
    requireVehicle,
    requireDriver,
    driverOnly: opts.driverOnly === true,
    ...(vehicleActiveTrip !== undefined ? { vehicle_active_trip: vehicleActiveTrip } : {}),
    ...(driverActiveTrip !== undefined ? { driver_active_trip: driverActiveTrip } : {}),
  });

  return {
    vehicle,
    driver,
    gate,
    vehicleActiveTrip: vehicleActiveTrip || null,
    driverActiveTrip: driverActiveTrip || null,
  };
}

/**
 * Re-verify the canonical gate against fresh state and throw a structured
 * 409/400 error when any blocker is present. Returns the loaded context.
 */
async function assertCanonicalHireGate(client, opts = {}) {
  const ctx = await loadCanonicalHireGate(client, opts);
  if (!ctx.gate.canHire) {
    throw buildGateError(ctx.gate, opts.errorOverrides || {});
  }
  return ctx;
}

/**
 * Create/reuse the active `vehicle_assignments` link for a vehicle/driver pair
 * and maintain both pointer columns in the SAME transaction.
 *
 * Existing owner_override columns are preserved (never overwritten except when
 * a caller explicitly supplies override metadata). This helper is deliberately
 * idempotent: re-pairing the same pair reuses its active row.
 */
async function ensureVehicleDriverPair(tx, {
  vehicleId,
  driverId,
  assignedBy = null,
  notes = null,
} = {}) {
  const vId = Number(vehicleId);
  const dId = Number(driverId);
  if (!tx || !Number.isInteger(vId) || vId <= 0 || !Number.isInteger(dId) || dId <= 0) {
    return null;
  }
  if (!tx.vehicleAssignment || typeof tx.vehicleAssignment.create !== 'function') {
    return null;
  }

  let assignment = null;
  if (typeof tx.vehicleAssignment.findFirst === 'function') {
    assignment = await tx.vehicleAssignment.findFirst({
      where: { vehicle_id: vId, driver_id: dId, status: 'active' },
      orderBy: { assignment_id: 'desc' },
    });
  }

  if (!assignment && typeof tx.vehicleAssignment.create === 'function') {
    // Close any OTHER active rows for either resource before inserting the
    // single canonical active link. History rows stay intact (status inactive).
    if (typeof tx.vehicleAssignment.updateMany === 'function') {
      await tx.vehicleAssignment.updateMany({
        where: { vehicle_id: vId, status: 'active', driver_id: { not: dId } },
        data: { status: 'inactive', unassigned_at: new Date() },
      });
      await tx.vehicleAssignment.updateMany({
        where: { driver_id: dId, status: 'active', vehicle_id: { not: vId } },
        data: { status: 'inactive', unassigned_at: new Date() },
      });
    }
    assignment = await tx.vehicleAssignment.create({
      data: {
        vehicle_id: vId,
        driver_id: dId,
        assigned_by: assignedBy ?? null,
        assigned_at: new Date(),
        status: 'active',
        ...(notes != null ? { notes: String(notes) } : {}),
      },
    });
  }

  // Maintain both sides of the pointer in the same transaction. Read previous
  // owners first so stale pointers on the opposite resource are cleared.
  let previousVehicle = null;
  let previousDriver = null;
  if (typeof tx.transportVehicle?.findUnique === 'function') {
    previousVehicle = await tx.transportVehicle.findUnique({
      where: { vehicle_id: vId },
      select: { vehicle_id: true, driver_id: true },
    });
  }
  if (typeof tx.driver?.findUnique === 'function') {
    previousDriver = await tx.driver.findUnique({
      where: { driver_id: dId },
      select: { driver_id: true, current_vehicle_id: true },
    });
  }

  if (
    previousVehicle?.driver_id != null
    && Number(previousVehicle.driver_id) !== dId
    && typeof tx.driver?.update === 'function'
  ) {
    const oldDriverId = Number(previousVehicle.driver_id);
    if (typeof tx.driver.findUnique === 'function') {
      const oldDriver = await tx.driver.findUnique({
        where: { driver_id: oldDriverId },
        select: { driver_id: true, current_vehicle_id: true },
      });
      if (oldDriver && Number(oldDriver.current_vehicle_id) === vId) {
        await tx.driver.update({
          where: { driver_id: oldDriverId },
          data: { current_vehicle_id: null },
        });
      }
    }
  }

  if (
    previousDriver?.current_vehicle_id != null
    && Number(previousDriver.current_vehicle_id) !== vId
    && typeof tx.transportVehicle?.update === 'function'
  ) {
    const oldVehicleId = Number(previousDriver.current_vehicle_id);
    if (typeof tx.transportVehicle.findUnique === 'function') {
      const oldVehicle = await tx.transportVehicle.findUnique({
        where: { vehicle_id: oldVehicleId },
        select: { vehicle_id: true, driver_id: true },
      });
      if (oldVehicle && Number(oldVehicle.driver_id) === dId) {
        await tx.transportVehicle.update({
          where: { vehicle_id: oldVehicleId },
          data: { driver_id: null },
        });
      }
    }
  }

  if (typeof tx.transportVehicle?.update === 'function') {
    await tx.transportVehicle.update({
      where: { vehicle_id: vId },
      data: { driver_id: dId },
    });
  }
  if (typeof tx.driver?.update === 'function') {
    await tx.driver.update({
      where: { driver_id: dId },
      data: { current_vehicle_id: vId },
    });
  }

  return assignment;
}

/**
 * Build the exact 409 used by the mid-flight protections:
 *
 *   "Cannot unassign driver while vehicle is on active trip <TRIP_REF>"
 *
 * The same shape (`ACTIVE_TRIP_PROTECTED` + `trip_id` + `trip_ref` in
 * `blockers`/`data`) is returned whether a driver is unassigned, marked
 * inactive, or a vehicle is removed from service while still on a trip.
 */
function activeTripProtectedError(trip, message = null) {
  const ref = activeTripRef(trip);
  const text = message || `Cannot unassign driver while vehicle is on active trip ${ref}`;
  const blocker = {
    code: 'ACTIVE_TRIP_PROTECTED',
    label: 'Active trip protected',
    message: text,
    scope: 'trip',
    trip_id: trip?.trip_id ?? null,
    trip_ref: ref,
  };
  const error = new ConflictError({ message: text, details: [blocker] });
  error.code = 'ACTIVE_TRIP_PROTECTED';
  error.errorCode = 'ACTIVE_TRIP_PROTECTED';
  error.blockers = [blocker];
  error.details = [blocker];
  error.data = { ...(error.data || {}), code: 'ACTIVE_TRIP_PROTECTED', trip_id: trip?.trip_id ?? null, trip_ref: ref };
  return error;
}

/**
 * Mid-flight protection for unassign/deactivate operations.
 * Returns the structured 409 error when the vehicle (or its driver) is still
 * attached to an operational trip; otherwise null. Throwing is opt-in via
 * `assertNotOnActiveTripOrThrow`.
 */
async function assertNotOnActiveTrip(client, {
  vehicleId = null,
  driverId = null,
  message = null,
} = {}) {
  let trip = null;
  if (vehicleId != null) {
    trip = await findActiveTripFor(client, 'vehicle', vehicleId);
  }
  if (!trip && driverId != null) {
    trip = await findActiveTripFor(client, 'driver', driverId);
  }
  if (!trip) return null;
  return activeTripProtectedError(trip, message);
}

async function assertNotOnActiveTripOrThrow(client, opts = {}) {
  const error = await assertNotOnActiveTrip(client, opts);
  if (error) throw error;
  return null;
}

/**
 * Allowed target statuses for the `LOADING / DISPATCHED / IN_TRANSIT / ON_TRIP`
 * family that every trip transition gate applies to.
 */
const GATED_TRIP_TARGET_STATUSES = Object.freeze([
  'TO_LOADING_POINT',
  'AT_LOADING_POINT',
  'LOADED',
  'DISPATCHED',
  'IN_TRANSIT',
  'ON_TRIP',
]);

function isGatedTripTargetStatus(status) {
  return GATED_TRIP_TARGET_STATUSES.includes(String(status || '').toUpperCase());
}

module.exports = {
  activeTripRef,
  activeTripProtectedError,
  buildGateError,
  findActiveTripFor,
  loadCanonicalHireGate,
  assertCanonicalHireGate,
  ensureVehicleDriverPair,
  assertNotOnActiveTrip,
  assertNotOnActiveTripOrThrow,
  GATED_TRIP_TARGET_STATUSES,
  isGatedTripTargetStatus,
};
