/**
 * DriverManagementService
 * Business logic for market driver management (brokerage model).
 * Drivers are independent market resources, not employees.
 * Uses DriverRepository for all database access.
 */

const DriverRepository = require('../repositories/DriverRepository');
const prismaModule = require('../config/prisma');
const fleetReadiness = require('../utils/fleetReadiness');
const canonicalHireGate = require('../utils/canonicalHireGate');
const driverOwnerGuard = require('./driverOwnerGuard');
const selfOwner = require('./selfOwner');
const {
  normalizeMobile,
  isValidMobile,
  normalizeIdentifier,
  normalizeName,
  normalizeDateOnly,
  isValidDateOnly,
  normalizeEnum,
  validationError,
  conflictError,
} = require('../utils/resourceValidation');

// Lazy prisma accessor — keeps the binding fresh so tests can swap
// `config/prisma.prisma` for a stub without reloading this module.
function db() { return prismaModule.prisma; }

const DRIVER_STATUSES = ['available', 'on_trip', 'inactive'];

/**
 * Top-level canonical hire fields exposed on every driver row/profile.
 * `readiness` remains the rich object; these mirror the vehicle API shape so
 * pages and pickers gate actions identically on both resources.
 */
function canonicalDriverHireFields(readiness) {
  const gate = readiness?.gate || {};
  const blockers = Array.isArray(readiness?.hireBlockers)
    ? readiness.hireBlockers
    : Array.isArray(gate.blockers) ? gate.blockers : [];
  const warnings = Array.isArray(readiness?.hireWarnings)
    ? readiness.hireWarnings
    : Array.isArray(gate.warnings) ? gate.warnings : [];
  return {
    canHire: Boolean(readiness?.canHire ?? gate.canHire),
    hireBlockers: blockers,
    hireWarnings: warnings,
    warnings: Array.isArray(readiness?.warnings) ? readiness.warnings : [],
    driverMissingOnTrip: false,
    gate: {
      canHire: Boolean(readiness?.canHire ?? gate.canHire),
      blockers,
      warnings,
      code: gate.code ?? blockers[0]?.code ?? null,
      message: gate.message ?? blockers.map((b) => b.message).filter(Boolean).join(' '),
    },
  };
}

class DriverManagementService {
  constructor() {
    this.repo = new DriverRepository();
  }

  /**
   * Register a new market driver.
   * Auto-generates driver code, creates user account, records timeline.
   * Throws DriverAlreadyExistsError if mobile is already registered.
   */
async registerDriver(data) {
    const driver_name = normalizeName(data.driver_name);
    const mobile = normalizeMobile(data.mobile);
    const alternate_mobile = normalizeMobile(data.alternate_mobile);
    const license_number = normalizeIdentifier(data.license_number);
    const license_expiry = normalizeDateOnly(data.license_expiry);
    const license_class = normalizeName(data.license_class);
    const city = normalizeName(data.city);
    const state = normalizeName(data.state) || 'Bihar';
    const address = normalizeName(data.address);
    const profile_image = data.profile_image || null;
    const transport_owner_id = data.transport_owner_id;
    const is_self_owner = data.is_self_owner === true ||
      data.is_self_owner === 'true' ||
      data.is_self_owner === 1 ||
      data.is_self_owner === '1';

    // ---- Layered validation (frontend → service → database) ----
    if (!driver_name) {
      throw validationError('Driver name is required');
    }
    if (!isValidMobile(mobile)) {
      throw validationError('Enter a valid 10-digit mobile number');
    }
    if (alternate_mobile && !isValidMobile(alternate_mobile)) {
      throw validationError('Enter a valid 10-digit alternate mobile number');
    }
    if (alternate_mobile && alternate_mobile === mobile) {
      throw validationError('Alternate mobile number must be different from the primary mobile number');
    }
    if (!license_number) {
      throw validationError('Driving licence number is required');
    }
    if (!isValidDateOnly(data.license_expiry)) {
      throw validationError('Licence expiry must be a valid date (YYYY-MM-DD)');
    }

    // ===== Phase 2 — Driver <-> Transport Owner required =====
    // Defense-in-depth: even if the route validator allows a request
    // through, this service-level guard rejects drivers created without
    // an active Transport Owner.
    //
    // Phase 2.1 — Self-Owner path:
    //   When `is_self_owner` is true the caller is registering a Driver
    //   who IS ALSO the Transport Owner of their vehicle. We MUST still
    //   create / link a VehicleOwner — just with owner_type = DRIVER_OWNER.
    //   The Driver's transport_owner_id points back to that same owner.
    driverOwnerGuard.assertCreateHasOwner({ ...data, is_self_owner });

    // Pre-flight: Driver with this mobile must not already exist
    // (checked outside the txn for a clean 409 path).
    const existingDriver = await this.repo.findByMobile(mobile);
    if (existingDriver) {
      throw conflictError('DRIVER_ALREADY_EXISTS', 'Driver already exists', {
        driver_id: existingDriver.driver_id,
        driver_name: existingDriver.driver_name,
        driver_code: existingDriver.driver_code,
        status: existingDriver.status,
        mobile: existingDriver.mobile,
      });
    }

    // A driving licence identifies one person. Reject a second driver row
    // carrying the same canonical licence number.
    const existingLicense = await this.repo.findByLicenseNumber(license_number);
    if (existingLicense) {
      throw conflictError('DRIVER_LICENSE_EXISTS', 'A driver with this licence number already exists', {
        driver_id: existingLicense.driver_id,
        driver_name: existingLicense.driver_name,
        driver_code: existingLicense.driver_code,
        license_number: existingLicense.license_number,
      });
    }

    // Phase 2.2 — the entire Self-Owner path (owner lookup + optional
    // owner creation + user + driver + timeline) runs inside ONE
    // database transaction so a partial Self-Owner registration can
    // never leave broken data.
    const driver = await db().$transaction(async (tx) => {
      // Concurrency-safe duplicate re-check inside the transaction. The
      // pre-flight above gives a clean 409 for the common case; this second
      // check closes the window between the pre-flight read and the insert.
      const duplicateMobile = await this.repo.findByMobile(mobile, tx);
      if (duplicateMobile) {
        throw conflictError('DRIVER_ALREADY_EXISTS', 'Driver already exists', {
          driver_id: duplicateMobile.driver_id,
          driver_name: duplicateMobile.driver_name,
          driver_code: duplicateMobile.driver_code,
          mobile: duplicateMobile.mobile,
        });
      }
      const duplicateLicense = await this.repo.findByLicenseNumber(license_number, null, tx);
      if (duplicateLicense) {
        throw conflictError('DRIVER_LICENSE_EXISTS', 'A driver with this licence number already exists', {
          driver_id: duplicateLicense.driver_id,
          driver_name: duplicateLicense.driver_name,
          driver_code: duplicateLicense.driver_code,
        });
      }

      // ---- 1. Resolve the Transport Owner. ----
      let resolvedOwnerId = null;
      let selfOwnerCreated = false;
      if (is_self_owner) {
        const resolved = await this._resolveOrCreateSelfOwnerTx({
          driver_name, mobile, city, state, address, tx,
        });
        resolvedOwnerId = resolved.owner_id;
        selfOwnerCreated = resolved.created;
      } else {
        const ownerId = parseInt(transport_owner_id, 10);
        const owner = await tx.vehicleOwner.findUnique({
          where: { owner_id: ownerId },
          select: { owner_id: true, status: true, is_active: true, deleted_at: true },
        });
        if (!owner || owner.deleted_at !== null) {
          const err = new Error(`Transport Owner (id=${ownerId}) does not exist or has been deleted.`);
          err.code = 'OWNER_NOT_FOUND';
          throw err;
        }
        if (owner.status !== null && owner.status !== undefined && owner.status !== 'active') {
          const err = new Error(`Transport Owner (id=${ownerId}) is not active.`);
          err.code = 'OWNER_INACTIVE';
          throw err;
        }
        if (owner.is_active === false) {
          const err = new Error(`Transport Owner (id=${ownerId}) is not active.`);
          err.code = 'OWNER_INACTIVE';
          throw err;
        }
        resolvedOwnerId = owner.owner_id;
      }

    // Check if mobile already has a user
    let user = await tx.user.findUnique({ where: { phone: mobile } });
      if (!user) {
        const bcrypt = require('bcryptjs');
        const defaultPassword = 'driver123';
        const password_hash = await bcrypt.hash(defaultPassword, 10);
        user = await tx.user.create({
          data: {
            first_name: driver_name.split(' ')[0] || driver_name,
            last_name: driver_name.split(' ').slice(1).join(' ') || '',
            email: `${mobile}@driver.bihar-transport.com`,
            phone: mobile,
            password_hash,
            role: 'driver',
          },
        });
      }

      // ---- 3. Generate driver code + create Driver row. ----
      const driverCode = await this.repo.generateDriverCode(tx);
      const createdDriver = await tx.driver.create({
        data: {
          driver_code: driverCode,
          user_id: user.user_id,
          driver_name,
          mobile,
          alternate_mobile: alternate_mobile || null,
          license_number: license_number || null,
          license_expiry: license_expiry || null,
          license_class: license_class || null,
          city: city || null,
          state: state || 'Bihar',
          address: address || null,
          transport_owner_id: resolvedOwnerId,
          status: 'available',
          profile_image: profile_image || null,
          is_available: true,
          is_verified: false,
        },
      });

      // ---- 4. Record the timeline event. ----
      await tx.driverTimeline.create({
        data: {
          driver_id: createdDriver.driver_id,
          event_type: 'driver_created',
          description: is_self_owner
            ? (selfOwnerCreated
                ? `Driver ${driver_name} registered as Self-Owner; new VehicleOwner created (owner_id=${resolvedOwnerId}) with code ${driverCode}`
                : `Driver ${driver_name} registered as Self-Owner; reused existing VehicleOwner (owner_id=${resolvedOwnerId}) with code ${driverCode}`)
            : `Driver ${driver_name} registered with code ${driverCode}`,
        },
      });

      return createdDriver;
    });

    return driver;
  }

  /**
   * Internal helper for the Self-Owner registration path (txn-aware).
   *
   * Rules (Phase 2.2):
   *  - Look up an EXISTING VehicleOwner by mobile first (any owner_type).
   *  - If one exists, REUSE it — never create a duplicate.
   *  - If the existing owner is already DRIVER_OWNER → reuse as-is.
   *  - If the existing owner is a DIFFERENT owner_type (TRANSPORT_COMPANY
   *    / INDIVIDUAL_OWNER) → REUSE it WITHOUT changing the owner_type.
   *    The user explicitly asked us NOT to silently overwrite an
   *    existing owner's classification. The Driver will simply be
   *    linked to whatever owner exists for that mobile. (The Person
   *    is now both the Driver AND that owner; the owner_type just
   *    reflects how they were originally classified.)
   *  - If no owner exists → create a fresh VehicleOwner with
   *    owner_type=DRIVER_OWNER (the default for a NEW Self-Owner).
   *
   * Must be called WITHIN a prisma.$transaction so that a Driver
   * creation failure automatically rolls back the owner creation.
   *
   * @param {Object} params
   * @param {string} params.driver_name
   * @param {string} params.mobile
   * @param {string|null} [params.city]
   * @param {string|null} [params.state]
   * @param {string|null} [params.address]
   * @param {Object} params.tx  Prisma transaction client.
   * @returns {Promise<{owner_id:number, created:boolean}>}
   *          `created` is true iff a NEW VehicleOwner row was inserted.
   */
  async _resolveOrCreateSelfOwnerTx({ driver_name, mobile, city, state, address, tx }) {
    // Use the same lookup logic as selfOwner.findExistingOwnerByMobile
    // but routed through the transaction client so the read participates
    // in the same isolation window.
    const normalised = normalizeMobile(mobile);
    const existing = await tx.vehicleOwner.findFirst({
      where: {
        mobile: { contains: normalised },
        deleted_at: null,
      },
    });

    if (existing) {
      if (existing.status && existing.status !== 'active') {
        throw conflictError('OWNER_INACTIVE', 'The Transport Owner linked to this mobile number is not active.');
      }
      if (existing.is_active === false) {
        throw conflictError('OWNER_INACTIVE', 'The Transport Owner linked to this mobile number is not active.');
      }
      // REUSE without touching owner_type. The Owner Type reflects
      // business classification; we never silently flip it.
      return { owner_id: existing.owner_id, created: false };
    }

    // No existing owner → create a fresh one inside the same txn.
    const VehicleOwnerRepository = require('../repositories/VehicleOwnerRepository');
    const ownerRepo = new VehicleOwnerRepository();
    // Generate the code through the transaction client so two concurrent
    // Self-Owner registrations cannot both read the same seed.
    const ownerCode = await ownerRepo.generateOwnerCode(tx);
    const created = await tx.vehicleOwner.create({
      data: {
        owner_code: ownerCode,
        owner_name: driver_name,
        mobile,
        owner_type: 'DRIVER_OWNER',
        city: city || null,
        state: state || 'Bihar',
        address: address || null,
        status: 'active',
        is_active: true,
      },
    });
    return { owner_id: created.owner_id, created: true };
  }

  /**
   * Get driver full profile with relations.
   */
  async getDriverProfile(driverId) {
    const driver = await this.repo.findById(driverId);
    if (!driver) return null;

    const now = new Date();
    const activeTrip = Array.isArray(driver.trips) && driver.trips.length > 0
      ? driver.trips.find((t) => fleetReadiness.isOperationallyActiveTrip(t)) || null
      : null;
    const readiness = fleetReadiness.computeDriverReadiness(driver, {
      now,
      active_trip: activeTrip,
      assigned_vehicle: driver.currentVehicle || null,
    });

    let todayTripsCount = 0;
    try {
      if (typeof db().trip?.count === 'function') {
        const start = new Date();
        start.setHours(0, 0, 0, 0);
        const end = new Date(start);
        end.setDate(end.getDate() + 1);
        todayTripsCount = await db().trip.count({
          where: {
            driver_id: Number(driverId),
            trip_date: { gte: start, lt: end },
          },
        });
      }
    } catch (err) {
      todayTripsCount = 0;
    }

    let suggestedVehicles = [];
    try {
      if (typeof db().transportVehicle?.findMany === 'function') {
        const freeVehicles = await db().transportVehicle.findMany({
          where: fleetReadiness.freeVehicleWhere(),
          orderBy: { vehicle_number: 'asc' },
          take: 300,
          select: {
            vehicle_id: true,
            vehicle_number: true,
            vehicle_type: true,
            vehicle_name: true,
            body_type: true,
            capacity_kg: true,
            capacity_volume: true,
            current_status: true,
            is_available: true,
            owner_id: true,
            owner: { select: { owner_id: true, owner_name: true, mobile: true } },
          },
        });
        suggestedVehicles = fleetReadiness.rankPairCandidates(driver, freeVehicles, 'vehicle', { limit: 10 });
      }
    } catch (err) {
      suggestedVehicles = [];
    }

    return {
      ...driver,
      active_trip: activeTrip,
      today_trips_count: todayTripsCount,
      readiness,
      readiness_state: readiness.state,
      readiness_label: readiness.state_label,
      readiness_reasons: readiness.readiness_reasons,
      dl: readiness.dl,
      suggested_vehicles: suggestedVehicles,
      ...canonicalDriverHireFields(readiness),
    };
  }

/**
   * Attach canonical readiness, active-trip link and today's trip count to a
   * page of driver rows.
   */
  async _enrichDriverRows(rows, now = new Date()) {
    const drivers = Array.isArray(rows) ? rows : [];
    const ids = drivers.map((d) => d?.driver_id).filter((id) => id != null);
    const todayCounts = new Map();

    if (ids.length > 0) {
      try {
        const client = db();
        if (client?.trip && typeof client.trip.groupBy === 'function') {
          const start = new Date();
          start.setHours(0, 0, 0, 0);
          const end = new Date(start);
          end.setDate(end.getDate() + 1);
          const groups = await client.trip.groupBy({
            by: ['driver_id'],
            where: {
              driver_id: { in: ids },
              trip_date: { gte: start, lt: end },
            },
            _count: { _all: true },
          });
          for (const group of groups || []) {
            todayCounts.set(group.driver_id, group._count?._all ?? group._count ?? 0);
          }
        }
      } catch (err) {
        // Non-fatal: today's trip count falls back to 0.
      }
    }

    let freeVehicles = [];
    try {
      const client = db();
      if (drivers.length > 0 && client?.transportVehicle && typeof client.transportVehicle.findMany === 'function') {
        freeVehicles = await client.transportVehicle.findMany({
          where: fleetReadiness.freeVehicleWhere(),
          orderBy: { vehicle_number: 'asc' },
          take: 500,
          select: {
            vehicle_id: true,
            vehicle_number: true,
            vehicle_type: true,
            vehicle_name: true,
            body_type: true,
            capacity_kg: true,
            capacity_volume: true,
            current_status: true,
            is_available: true,
            owner_id: true,
            owner: { select: { owner_id: true, owner_name: true, mobile: true } },
          },
        });
      }
    } catch (err) {
      freeVehicles = [];
    }

    return drivers.map((driver) => {
      const activeTrip = Array.isArray(driver.trips) && driver.trips.length > 0
        ? driver.trips.find((t) => fleetReadiness.isOperationallyActiveTrip(t)) || null
        : null;
      const readiness = fleetReadiness.computeDriverReadiness(driver, {
        now,
        active_trip: activeTrip,
        assigned_vehicle: driver.currentVehicle || null,
      });
      const suggestedVehicle = readiness.state === fleetReadiness.DRIVER_READINESS.NO_VEHICLE
        ? fleetReadiness.suggestVehicleForDriver(driver, freeVehicles)
        : null;
      return {
        ...driver,
        active_trip: activeTrip,
        today_trips_count: todayCounts.get(driver.driver_id) || 0,
        readiness,
        readiness_state: readiness.state,
        readiness_label: readiness.state_label,
        readiness_reasons: readiness.readiness_reasons,
        dl: readiness.dl,
        suggested_vehicle: suggestedVehicle,
        recommended_vehicle: suggestedVehicle,
        ...canonicalDriverHireFields(readiness),
      };
    });
  }

/**
   * List drivers with filters.
   */
  async listDrivers(filters = {}) {
    const result = await this.repo.findAll(filters);
    const enrichedDrivers = await this._enrichDriverRows(result.drivers, new Date());
    return {
      ...result,
      drivers: enrichedDrivers,
    };
  }

/**
 * List drivers with their current vehicle for the booking assignment UX.
 * Single endpoint — returns driver + current vehicle (with availability)
 * so the frontend never makes a second API call. Supports pagination,
 * search, and an availability-only filter.
 */
  async listDriversWithVehicles(filters = {}) {
    return await this.repo.findAllWithVehicles(filters);
  }

  /**
   * Scalable driver lookup for the Booking Assignment picker (10,000+ drivers).
   * Server-side pagination + search + filters + per-driver trip stats. Only a
   * bounded page is loaded — never the full table. Each driver carries its
   * current vehicle so the frontend never makes a second API call.
   */
  async listAssignableDrivers(filters = {}) {
    return await this.repo.findAssignable(filters);
  }

  /**
   * Update driver information.
   */
  async updateDriver(driverId, data) {
    const numericDriverId = Number(driverId);
    if (!Number.isInteger(numericDriverId) || numericDriverId <= 0) {
      throw validationError('Invalid driver ID');
    }

    // ===== Phase 2 — never allow removing the owner =====
    // If the caller sent an explicit null/empty transport_owner_id, reject.
    driverOwnerGuard.assertUpdateDoesNotRemoveOwner(data);

    const current = await this.repo.findStatus(numericDriverId);
    if (!current) {
      throw conflictError('DRIVER_NOT_FOUND', 'Driver not found');
    }

    const updateData = {};

    if (data.driver_name !== undefined) {
      const value = normalizeName(data.driver_name);
      if (!value) throw validationError('Driver name cannot be empty');
      updateData.driver_name = value;
    }

    if (data.mobile !== undefined) {
      const value = normalizeMobile(data.mobile);
      if (!isValidMobile(value)) {
        throw validationError('Enter a valid 10-digit mobile number');
      }
      updateData.mobile = value;
    }

    if (data.alternate_mobile !== undefined) {
      const value = normalizeMobile(data.alternate_mobile);
      if (value && !isValidMobile(value)) {
        throw validationError('Enter a valid 10-digit alternate mobile number');
      }
      updateData.alternate_mobile = value;
    }

    if (data.license_number !== undefined) {
      const value = normalizeIdentifier(data.license_number);
      if (!value) throw validationError('Driving licence number cannot be empty');
      updateData.license_number = value;
    }

    if (data.license_expiry !== undefined) {
      if (!isValidDateOnly(data.license_expiry)) {
        throw validationError('Licence expiry must be a valid date (YYYY-MM-DD)');
      }
      updateData.license_expiry = normalizeDateOnly(data.license_expiry);
    }

    if (data.license_class !== undefined) {
      updateData.license_class = normalizeName(data.license_class);
    }

    for (const field of ['city', 'state', 'address', 'profile_image']) {
      if (data[field] !== undefined) {
        updateData[field] = field === 'state'
          ? (normalizeName(data[field]) || 'Bihar')
          : (data[field] === null ? null : normalizeName(data[field]));
      }
    }

    if (data.status !== undefined) {
      const status = normalizeEnum(data.status, DRIVER_STATUSES, null);
      if (!status) {
        throw validationError(`Invalid status. Must be one of: ${DRIVER_STATUSES.join(', ')}`);
      }
      updateData.status = status;
    }

    if (data.transport_owner_id !== undefined && data.transport_owner_id !== null) {
      const ownerId = Number(data.transport_owner_id);
      if (!Number.isInteger(ownerId) || ownerId <= 0) {
        throw validationError('Transport Owner id must be a positive integer.');
      }
      await driverOwnerGuard.resolveActiveOwner(ownerId);
      updateData.transport_owner_id = ownerId;
    }

    if (Object.keys(updateData).length === 0) {
      throw validationError('No valid fields provided for update');
    }

    // Alternate mobile must not equal the primary mobile after the update.
    if (updateData.alternate_mobile && updateData.alternate_mobile === updateData.mobile) {
      throw validationError('Alternate mobile number must be different from the primary mobile number');
    }

    // Duplicate checks exclude the row being edited.
    if (updateData.mobile !== undefined) {
      const existing = await this.repo.findByMobile(updateData.mobile);
      if (existing && Number(existing.driver_id) !== numericDriverId) {
        throw conflictError('DRIVER_ALREADY_EXISTS', 'A driver with this mobile number already exists', {
          driver_id: existing.driver_id,
          driver_name: existing.driver_name,
          driver_code: existing.driver_code,
        });
      }
    }

    if (updateData.license_number !== undefined) {
      const existing = await this.repo.findByLicenseNumber(updateData.license_number, numericDriverId);
      if (existing) {
        throw conflictError('DRIVER_LICENSE_EXISTS', 'A driver with this licence number already exists', {
          driver_id: existing.driver_id,
          driver_name: existing.driver_name,
          driver_code: existing.driver_code,
        });
      }
    }

    // Mid-flight protection: a driver on an active trip can never be
    // deactivated through the generic update path. The structured 409 names
    // the exact trip so the UI can point at it.
    if (updateData.status === 'inactive') {
      const protectedError = await canonicalHireGate.assertNotOnActiveTrip(db(), {
        driverId: numericDriverId,
      });
      if (protectedError) throw protectedError;
    }

    // A driver with an operational active trip cannot be manually marked
    // available: the trip still holds the resource. The dashboard/list
    // filters already exclude these drivers from "available", so allowing
    // the write would create a visibly inconsistent record.
    if (updateData.status === 'available') {
      const hasActiveTrip = await this.repo.hasOperationalActiveTrips(numericDriverId);
      if (hasActiveTrip) {
        throw conflictError(
          'DRIVER_HAS_ACTIVE_TRIP',
          'This driver has an active trip and cannot be marked available until the trip is completed or cancelled.'
        );
      }
    }

    // Keep the legacy availability flag in lock-step with status.
    if (updateData.status === 'available') updateData.is_available = true;
    else if (updateData.status === 'on_trip' || updateData.status === 'inactive') {
      updateData.is_available = false;
    }

    updateData.updated_at = new Date();

    const driver = await this.repo.update(numericDriverId, updateData);

    // Record timeline for status change
    if (updateData.status) {
      await this.repo.createTimelineEvent({
        driver_id: numericDriverId,
        event_type: 'status_changed',
        description: `Status changed to ${updateData.status}`,
      });
    }

    return driver;
  }

/**
 * Permanently delete a driver — but only when it is safe to do so.
 *
 * Business rule (from the approved delete-management plan):
 *   - If the driver has ACTIVE / protected operational dependencies
 *     (active bookings, active reservations, active assignments,
 *     active deliveries) → REJECT hard deletion with a structured error.
 *   - If the driver has historical bookings/deliveries/reservations,
 *     those records are RETAINED (FK SET NULL preserves booking
 *     snapshots + history). The driver's own transactions, timeline and
 *     driver_assignments are CASCADE-deleted by the DB (they are only
 *     meaningful while the driver exists).
 *   - If the driver has financial records that must be retained for
 *     history, we keep the driver (archive) instead of a hard delete.
 *
 * Only returns success AFTER the DB confirms the row is gone.
   *
   * @param {number} driverId
   * @param {number} adminId  admin performing the delete (for audit)
   * @returns {Promise<{driver_id:number}>}
   * @throws {Error} with `.code` set to a structured rejection code
   */
  async permanentlyDeleteDriver(driverId, adminId = null) {
    const driver = await this.repo.findById(driverId);
    if (!driver) {
      const err = new Error('Driver not found');
      err.code = 'DRIVER_NOT_FOUND';
      throw err;
    }

    const deps = await this.repo.findDependencySummary(driverId);

    // Protected / active operational dependencies → reject hard delete.
    if (deps.activeBookings > 0) {
      const err = new Error('This driver cannot be deleted because they are associated with active bookings.');
      err.code = 'DRIVER_HAS_ACTIVE_BOOKINGS';
      err.data = { activeBookings: deps.activeBookings };
      throw err;
    }
    if (deps.activeReservations > 0) {
      const err = new Error('This driver is reserved for a pending quote and cannot be deleted.');
      err.code = 'DRIVER_HAS_ACTIVE_RESERVATION';
      err.data = { activeReservations: deps.activeReservations };
      throw err;
    }
    if (deps.activeAssignments > 0) {
      const err = new Error('This driver is actively assigned to a booking and cannot be deleted.');
      err.code = 'DRIVER_IS_ASSIGNED';
      err.data = { activeAssignments: deps.activeAssignments };
      throw err;
    }
    if (deps.activeDeliveries > 0) {
      const err = new Error('This driver is assigned to an active delivery and cannot be deleted.');
      err.code = 'DRIVER_HAS_ACTIVE_DELIVERY';
      err.data = { activeDeliveries: deps.activeDeliveries };
      throw err;
    }

    // Financial records that must be retained → archive instead of hard delete.
    if (deps.hasFinancialRecords) {
      // Archive (deactivate) the driver rather than destroy financial history.
      const archived = await db().$transaction(async (tx) => {
        await tx.driver.update({
          where: { driver_id: driverId },
          data: { status: 'inactive', is_available: false },
        });
        await tx.driverTimeline.create({
          data: {
            driver_id: driverId,
            event_type: 'status_changed',
            description: `Driver ${driver.driver_name} archived (financial records retained)`,
          },
        });
        return { driver_id: driverId, status: 'inactive', archived: true };
      });
      return archived;
    }

    // Safe to hard delete. Use a transaction so the delete + verification
    // are atomic. Booking/delivery/reservation rows are SET NULL by
    // the DB (verified FK actions), preserving history snapshots.
    const result = await db().$transaction(async (tx) => {
      await this.repo.hardDelete(driverId, tx);
      // Verify the row is actually gone.
      const stillThere = await tx.driver.findUnique({
        where: { driver_id: driverId },
        select: { driver_id: true },
      });
      if (stillThere) {
        const err = new Error('Driver could not be fully removed from the database.');
        err.code = 'DRIVER_DELETE_FAILED';
        throw err;
      }
      return { driver_id: driverId };
    });

    return result;
  }

  /**
   * Bulk soft-delete multiple drivers in ONE database transaction.
   * The frontend sends a single request for N drivers — this eliminates the
   * N-request loop that previously caused duplicate deletes and HTTP 429.
   */
  async bulkDeleteDrivers(driverIds) {
    const ids = Array.isArray(driverIds) ? driverIds.map(Number).filter(Number.isFinite) : [];
    if (ids.length === 0) throw new Error('No valid driver IDs provided');

    const result = await db().$transaction(async (tx) => {
      const { count } = await tx.driver.updateMany({
        where: { driver_id: { in: ids } },
        data: { status: 'inactive', is_available: false },
      });
      // Record a single timeline event per deleted driver (atomic).
      const names = await tx.driver.findMany({
        where: { driver_id: { in: ids } },
        select: { driver_id: true, driver_name: true },
      });
      for (const d of names) {
        await tx.driverTimeline.create({
          data: {
            driver_id: d.driver_id,
            event_type: 'status_changed',
            description: `Driver ${d.driver_name} marked as inactive`,
          },
        });
      }
      return { count };
    });

    return result;
  }

/**
   * Toggle driver status.
   */
  async toggleStatus(driverId) {
    const numericDriverId = Number(driverId);
    if (!Number.isInteger(numericDriverId) || numericDriverId <= 0) {
      throw validationError('Invalid driver ID');
    }
    const driver = await this.repo.findStatus(numericDriverId);

    if (!driver) {
      throw conflictError('DRIVER_NOT_FOUND', 'Driver not found');
    }

    const protectedError = await canonicalHireGate.assertNotOnActiveTrip(db(), {
      driverId: numericDriverId,
    });
    if (protectedError) throw protectedError;

    if (driver.status === 'on_trip') {
      throw conflictError(
        'DRIVER_HAS_ACTIVE_TRIP',
        'This driver is on a trip. Complete or cancel the trip before changing availability.'
      );
    }

    const newStatus = driver.status === 'available' ? 'inactive' : 'available';

    if (newStatus === 'available') {
      const hasActiveTrip = await this.repo.hasOperationalActiveTrips(numericDriverId);
      if (hasActiveTrip) {
        throw conflictError(
          'DRIVER_HAS_ACTIVE_TRIP',
          'This driver has an active trip and cannot be marked available until the trip is completed or cancelled.'
        );
      }
    }

    const updated = await this.repo.update(numericDriverId, {
      status: newStatus,
      is_available: newStatus === 'available',
      updated_at: new Date(),
    });

    await this.repo.createTimelineEvent({
      driver_id: numericDriverId,
      event_type: 'status_changed',
      description: `Status changed from ${driver.status} to ${newStatus}`,
    });

    return updated;
  }

  /**
   * Get trip history for a driver.
   */
  async getDriverTrips(driverId, filters = {}) {
    return await this.repo.getTrips(driverId, filters);
  }

  /**
   * Get timeline for a driver.
   */
  async getDriverTimeline(driverId) {
    return await this.repo.getTimeline(driverId);
  }

  /**
   * Record a transaction for a driver.
   */
  async recordTransaction(driverId, data) {
    const driver = await this.repo.findById(driverId);
    if (!driver) throw new Error('Driver not found');

    const transaction = await this.repo.createTransaction({
      driver_id: driverId,
      ...data,
    });

    await this.repo.createTimelineEvent({
      driver_id: driverId,
      event_type: 'transaction_recorded',
      description: `${data.transaction_type.replace(/_/g, ' ')} of ₹${parseFloat(data.amount).toLocaleString('en-IN')} recorded`,
      reference_type: 'transaction',
      reference_id: transaction.transaction_id,
    });

    return transaction;
  }

  /**
   * Get transactions for a driver.
   */
  async getDriverTransactions(driverId, filters = {}) {
    return await this.repo.getTransactions(driverId, filters);
  }

  /**
   * Get dashboard stats (simplified for market drivers).
   */
  async getDashboardStats() {
    return await this.repo.getDashboardStats();
  }

  /**
   * Get available vehicles for a specific driver.
   * Returns vehicles belonging to the driver's transport owner that are
   * currently available for assignment.
   *
   * @param {number} driverId
   * @returns {Promise<Array>}
   */
  async getAvailableVehicles(driverId) {
    const driver = await this.repo.findById(driverId);
    if (!driver) {
      throw conflictError('DRIVER_NOT_FOUND', 'Driver not found');
    }

    const ownerId = driver.transport_owner_id;
    if (!ownerId) {
      // Driver has no transport owner — no vehicles can be assigned
      return [];
    }

    const { getOperationalActiveTripWhere } = require('../utils/operationalTripStatus');

    const vehicles = await db().transportVehicle.findMany({
      where: {
        owner_id: ownerId,
        is_available: true,
        current_status: 'available',
        // Never offer a vehicle that is already engaged on an active trip,
        // even if its cached status flag was not synchronised.
        trips: { none: getOperationalActiveTripWhere() },
        OR: [
          { driver_id: null },
          { driver_id: driverId },
        ],
      },
      orderBy: { vehicle_id: 'asc' },
    });

    return vehicles;
  }

  /**
   * Assign a vehicle to a driver.
   * Validates that the vehicle belongs to the driver's transport owner,
   * then updates both the driver and vehicle records atomically.
   * Also creates a VehicleAssignment history record.
   *
   * @param {number} driverId
   * @param {number} vehicleId
   * @param {number|null} assignedBy - Admin user_id who performed the assignment
   * @returns {Promise<Object>}
   */
  async assignVehicle(driverId, vehicleId, assignedBy = null) {
    const numericDriverId = Number(driverId);
    const numericVehicleId = Number(vehicleId);
    if (!Number.isInteger(numericDriverId) || numericDriverId <= 0) {
      throw validationError('Invalid driver ID');
    }
    if (!Number.isInteger(numericVehicleId) || numericVehicleId <= 0) {
      throw validationError('Invalid vehicle ID');
    }

    const result = await db().$transaction(async (tx) => {
      // Serialise concurrent assignments of the same driver/vehicle pair.
      // The row locks are acquired in a fixed order (vehicle, then driver)
      // so two concurrent requests cannot deadlock each other.
      if (typeof tx.$queryRaw === 'function') {
        await tx.$queryRaw`SELECT vehicle_id FROM transport_vehicles WHERE vehicle_id = ${numericVehicleId} FOR UPDATE`;
        await tx.$queryRaw`SELECT driver_id FROM drivers WHERE driver_id = ${numericDriverId} FOR UPDATE`;
      }

      const driver = await tx.driver.findUnique({
        where: { driver_id: numericDriverId },
      });
      if (!driver) {
        throw conflictError('DRIVER_NOT_FOUND', 'Driver not found');
      }

      const vehicle = await tx.transportVehicle.findUnique({
        where: { vehicle_id: numericVehicleId },
      });
      if (!vehicle) {
        throw conflictError('VEHICLE_NOT_FOUND', 'Vehicle not found');
      }

      // Idempotent: the pair is already linked. Do not create a duplicate
      // active assignment-history row.
      if (
        Number(driver.current_vehicle_id) === numericVehicleId &&
        Number(vehicle.driver_id) === numericDriverId
      ) {
        return { driver, vehicle };
      }

      // Validate that the vehicle belongs to the driver's transport owner
      if (driver.transport_owner_id && vehicle.owner_id !== driver.transport_owner_id) {
        throw conflictError(
          'VEHICLE_OWNER_MISMATCH',
          'This vehicle does not belong to the driver\'s transport owner'
        );
      }

      // If driver has no transport owner, only allow assignment to truly
      // unassigned vehicles.
      if (!driver.transport_owner_id && vehicle.driver_id !== null) {
        throw conflictError(
          'VEHICLE_ALREADY_ASSIGNED',
          'This vehicle is already assigned to another driver'
        );
      }

      // Never silently steal a vehicle from another driver. The old code
      // overwrote vehicle.driver_id and left the previous driver pointing at
      // a vehicle they no longer had — the exact stale-assignment bug.
      if (vehicle.driver_id && Number(vehicle.driver_id) !== numericDriverId) {
        throw conflictError(
          'VEHICLE_ALREADY_ASSIGNED',
          'This vehicle is already assigned to another driver'
        );
      }

      // A driver on an operational trip cannot be moved to a different
      // vehicle mid-trip.
      if (typeof tx.trip?.findFirst === 'function') {
        const hasActiveTrip = await this.repo.hasOperationalActiveTrips(numericDriverId, tx);
        if (hasActiveTrip && Number(driver.current_vehicle_id) !== numericVehicleId) {
          throw conflictError(
            'DRIVER_HAS_ACTIVE_TRIP',
            'This driver has an active trip and cannot be assigned a different vehicle until the trip is completed or cancelled.'
          );
        }
      }

      // Canonical readiness gate re-evaluates fresh rows inside the
      // transaction: inactive vehicle/driver, expired DL/documents and active
      // trip conflicts are all hard blockers with structured details.
      await canonicalHireGate.assertCanonicalHireGate(tx, {
        vehicleId: numericVehicleId,
        driverId: numericDriverId,
        vehicle,
        driver,
      });

      // A vehicle flagged unavailable/on-trip/maintenance must not be
      // assigned through the direct API. Legacy rows with a null status are
      // allowed (they predate the status column).
      if (['on_trip', 'maintenance', 'inactive'].includes(vehicle.current_status)) {
        throw conflictError(
          'VEHICLE_NOT_ASSIGNABLE',
          `This vehicle is currently ${vehicle.current_status.replace(/_/g, ' ')} and cannot be assigned.`
        );
      }

      // Unassign previous vehicle if driver had one
      if (driver.current_vehicle_id && Number(driver.current_vehicle_id) !== numericVehicleId) {
        await tx.transportVehicle.update({
          where: { vehicle_id: driver.current_vehicle_id },
          data: {
            driver_id: null,
            is_available: true,
            current_status: 'available',
          },
        });

        // Mark previous assignment as inactive
        await tx.vehicleAssignment.updateMany({
          where: {
            vehicle_id: driver.current_vehicle_id,
            driver_id: numericDriverId,
            status: 'active',
          },
          data: {
            unassigned_at: new Date(),
            status: 'inactive',
          },
        });
      }

      // Assign new vehicle to driver
      const updatedDriver = await tx.driver.update({
        where: { driver_id: numericDriverId },
        data: { current_vehicle_id: numericVehicleId },
      });

      // Update vehicle to mark as assigned
      // NOTE: current_status remains 'available' — a vehicle with a driver
      // assigned is not necessarily "on_trip". 'on_trip' is set by the
      // trip service when a trip actually starts.
      const updatedVehicle = await tx.transportVehicle.update({
        where: { vehicle_id: numericVehicleId },
        data: {
          driver_id: numericDriverId,
          is_available: false,
          current_status: 'available',
        },
      });

      // Close any stale active history rows for this vehicle from a
      // previous driver, then create the new active record.
      await tx.vehicleAssignment.updateMany({
        where: {
          vehicle_id: numericVehicleId,
          status: 'active',
          driver_id: { not: numericDriverId },
        },
        data: {
          unassigned_at: new Date(),
          status: 'inactive',
        },
      });

      await tx.vehicleAssignment.create({
        data: {
          vehicle_id: numericVehicleId,
          driver_id: numericDriverId,
          assigned_by: assignedBy,
          status: 'active',
        },
      });

      return { driver: updatedDriver, vehicle: updatedVehicle };
    });

    return result;
  }

  /**
   * Synchronize driver status with their active trip assignments.
   * This ensures the driver's status field accurately reflects their
   * operational trip assignments.
   *
   * Rules:
   * - If driver has operationally active trips → status = 'on_trip', is_available = false
   * - If driver has no operationally active trips and status is 'on_trip' → status = 'available', is_available = true
   * - Inactive drivers remain inactive (explicit admin action)
   *
   * Uses the authoritative operational trip definition from operationalTripStatus.js
   * to ensure consistency with dashboard stats and Order/Trip Master counts.
   *
   * @param {number[]} [driverIds] - Optional array of driver IDs to sync. If not provided, syncs all drivers.
   * @returns {Promise<{updated: number, details: Array}>}
   */
  async syncDriverStatusWithTrips(driverIds = null) {
    const { getOperationalActiveTripWhere } = require('../utils/operationalTripStatus');
    const operationalActiveTripWhere = getOperationalActiveTripWhere();
    const prismaModule = require('../config/prisma');
    function db() { return prismaModule.prisma; }

    const where = driverIds ? { driver_id: { in: driverIds } } : {};

    // Fetch all drivers without pagination for sync
    const drivers = await db().driver.findMany({
      where,
      include: {
        trips: {
          where: operationalActiveTripWhere,
          select: { trip_id: true }
        }
      }
    });

    const results = [];
    let updated = 0;

    for (const driver of drivers) {
      const hasActiveTrips = driver.trips && driver.trips.length > 0;
      const shouldBeOnTrip = hasActiveTrips;
      const currentlyOnTrip = driver.status === 'on_trip';

      if (shouldBeOnTrip && !currentlyOnTrip) {
        // Driver has operationally active trips but status is not 'on_trip'
        await this.repo.update(driver.driver_id, {
          status: 'on_trip',
          is_available: false
        });
        await this.repo.createTimelineEvent({
          driver_id: driver.driver_id,
          event_type: 'status_changed',
          description: `Status auto-synced to on_trip (${driver.trips.length} operationally active trip${driver.trips.length > 1 ? 's' : ''})`
        });
        updated++;
        results.push({ driver_id: driver.driver_id, driver_name: driver.driver_name, action: 'set_on_trip', active_trips: driver.trips.length });
      } else if (!shouldBeOnTrip && currentlyOnTrip) {
        // Driver has no operationally active trips but status is 'on_trip'
        // Only auto-sync if not explicitly set to inactive by admin
        await this.repo.update(driver.driver_id, {
          status: 'available',
          is_available: true
        });
        await this.repo.createTimelineEvent({
          driver_id: driver.driver_id,
          event_type: 'status_changed',
          description: 'Status auto-synced to available (no operationally active trips)'
        });
        updated++;
        results.push({ driver_id: driver.driver_id, driver_name: driver.driver_name, action: 'set_available' });
      } else {
        results.push({ driver_id: driver.driver_id, driver_name: driver.driver_name, action: 'no_change' });
      }
    }

    return { updated, details: results };
  }
}

module.exports = DriverManagementService;

