/**
 * ResourceAllocationService
 * ---------------------------------------------------------------------------
 * Centralized server-side resource allocation validation.
 * Prevents double-booking of drivers and vehicles across all workflows.
 *
 * Workflows protected:
 *   - Manual trip creation
 *   - Vehicle Hire
 *   - Booking assignment
 *   - Driver assignment
 *   - Vehicle assignment
 *   - Trip reassignment
 *   - Trip completion and cancellation
 */

const { PrismaClient } = require('@prisma/client');
const { AppError, ConflictError, ValidationError } = require('../utils/AppError');

const prisma = new PrismaClient();

// Active trip statuses that block resources
const ACTIVE_TRIP_STATUSES = [
  'PENDING',
  'ASSIGNED',
  'TO_LOADING_POINT',
  'AT_LOADING_POINT',
  'LOADED',
  'DISPATCHED',
  'IN_TRANSIT',
  'DELIVERED',
];

// Active booking statuses that consume resources
const ACTIVE_BOOKING_STATUSES = [
  'pickup_started',
  'pickup_completed',
  'in_transit',
  'out_for_delivery',
];

// Active vehicle hire statuses
const ACTIVE_HIRE_STATUSES = ['CONFIRMED', 'ACTIVE'];

// Active vehicle assignment status
const ACTIVE_ASSIGNMENT_STATUS = 'active';

class ResourceAllocationService {
  constructor(deps = {}) {
    this.prisma = deps.prisma || prisma;
  }

  /**
   * Check if a vehicle is available for allocation
   * Returns { available: boolean, reason?: string, conflicts?: Array }
   */
  async checkVehicleAvailability(vehicleId, options = {}) {
    const { excludeTripId = null, excludeBookingId = null, excludeHireId = null } = options;

    const vehicle = await this.prisma.transportVehicle.findUnique({
      where: { vehicle_id: vehicleId },
      include: {
        driver: { select: { driver_id: true, driver_name: true, current_vehicle_id: true, is_available: true, status: true } },
        vehicleAssignments: { where: { status: ACTIVE_ASSIGNMENT_STATUS }, select: { assignment_id: true, driver_id: true } },
      },
    });

    if (!vehicle) {
      return { available: false, reason: 'Vehicle not found' };
    }

    // Check operational status
    if (!vehicle.is_available || vehicle.current_status !== 'available') {
      return { available: false, reason: `Vehicle is ${vehicle.current_status || 'not operational'}` };
    }

    // Check permanent driver assignment
    if (!vehicle.driver_id) {
      return { available: false, reason: 'Vehicle has no permanent driver assigned' };
    }

    // Check driver eligibility
    if (!vehicle.driver || !vehicle.driver.is_available || vehicle.driver.status !== 'available') {
      return { available: false, reason: 'Assigned driver is not available' };
    }

    // Check driver's current_vehicle_id matches
    if (vehicle.driver.current_vehicle_id !== vehicleId) {
      return { available: false, reason: 'Driver assignment mismatch' };
    }

    // Check active trips
    const activeTrip = await this.prisma.trip.findFirst({
      where: {
        vehicle_id: vehicleId,
        status: { in: ACTIVE_TRIP_STATUSES },
        ...(excludeTripId ? { NOT: { trip_id: excludeTripId } } : {}),
      },
      select: { trip_id: true, trip_number: true, status: true, driver_id: true },
    });

    if (activeTrip) {
      return {
        available: false,
        reason: `Vehicle is on active trip ${activeTrip.trip_number} (${activeTrip.status})`,
        conflicts: [{ type: 'trip', ...activeTrip }],
      };
    }

    // Check active assignments - only conflict if assigned to a DIFFERENT driver
    const activeAssignment = vehicle.vehicleAssignments[0];
    if (activeAssignment && activeAssignment.driver_id !== vehicle.driver_id) {
      return {
        available: false,
        reason: 'Vehicle is assigned to a different driver',
        conflicts: [{ type: 'assignment', assignment_id: activeAssignment.assignment_id }],
      };
    }

    // Check active vehicle hires
    const activeHire = await this.prisma.vehicleHire.findFirst({
      where: {
        vehicle_id: vehicleId,
        status: { in: ACTIVE_HIRE_STATUSES },
        ...(excludeHireId ? { NOT: { hire_id: excludeHireId } } : {}),
      },
      select: { hire_id: true, challan_number: true, driver_id: true, booking_id: true },
    });

    if (activeHire) {
      return {
        available: false,
        reason: `Vehicle has active hire ${activeHire.hire_id}`,
        conflicts: [{ type: 'hire', ...activeHire }],
      };
    }

    // Check active bookings
    const activeBooking = await this.prisma.booking.findFirst({
      where: {
        vehicle_id: vehicleId,
        status: { in: ACTIVE_BOOKING_STATUSES },
        ...(excludeBookingId ? { NOT: { booking_id: excludeBookingId } } : {}),
      },
      select: { booking_id: true, booking_reference: true, status: true, driver_id: true },
    });

    if (activeBooking) {
      return {
        available: false,
        reason: `Vehicle has active booking ${activeBooking.booking_reference}`,
        conflicts: [{ type: 'booking', ...activeBooking }],
      };
    }

    return { available: true };
  }

  /**
   * Check if a driver is available for allocation
   */
  async checkDriverAvailability(driverId, options = {}) {
    const { excludeTripId = null, excludeBookingId = null, excludeHireId = null } = options;

    const driver = await this.prisma.driver.findUnique({
      where: { driver_id: driverId },
      include: {
        currentVehicle: { select: { vehicle_id: true, vehicle_number: true, current_status: true, is_available: true } },
        vehicleAssignments: { where: { status: ACTIVE_ASSIGNMENT_STATUS }, select: { assignment_id: true, vehicle_id: true } },
      },
    });

    if (!driver) {
      return { available: false, reason: 'Driver not found' };
    }

    // Check operational status
    if (!driver.is_available || driver.status !== 'available') {
      return { available: false, reason: `Driver status is ${driver.status || 'unavailable'}` };
    }

    // Check permanent vehicle assignment
    if (!driver.current_vehicle_id) {
      return { available: false, reason: 'Driver has no permanent vehicle assigned' };
    }

    // Check vehicle eligibility
    if (!driver.currentVehicle || !driver.currentVehicle.is_available || driver.currentVehicle.current_status !== 'available') {
      return { available: false, reason: 'Assigned vehicle is not available' };
    }

    // Check active trips
    const activeTrip = await this.prisma.trip.findFirst({
      where: {
        driver_id: driverId,
        status: { in: ACTIVE_TRIP_STATUSES },
        ...(excludeTripId ? { NOT: { trip_id: excludeTripId } } : {}),
      },
      select: { trip_id: true, trip_number: true, status: true, vehicle_id: true },
    });

    if (activeTrip) {
      return {
        available: false,
        reason: `Driver is on active trip ${activeTrip.trip_number} (${activeTrip.status})`,
        conflicts: [{ type: 'trip', ...activeTrip }],
      };
    }

    // Check active assignments
    const activeAssignment = driver.vehicleAssignments[0];
    if (activeAssignment && activeAssignment.vehicle_id !== driver.current_vehicle_id) {
      return {
        available: false,
        reason: 'Driver is assigned to a different vehicle',
        conflicts: [{ type: 'assignment', assignment_id: activeAssignment.assignment_id }],
      };
    }

    // Check active vehicle hires
    const activeHire = await this.prisma.vehicleHire.findFirst({
      where: {
        driver_id: driverId,
        status: { in: ACTIVE_HIRE_STATUSES },
        ...(excludeHireId ? { NOT: { hire_id: excludeHireId } } : {}),
      },
      select: { hire_id: true, challan_number: true, vehicle_id: true, booking_id: true },
    });

    if (activeHire) {
      return {
        available: false,
        reason: `Driver has active hire ${activeHire.hire_id}`,
        conflicts: [{ type: 'hire', ...activeHire }],
      };
    }

    // Check active bookings
    const activeBooking = await this.prisma.booking.findFirst({
      where: {
        driver_id: driverId,
        status: { in: ACTIVE_BOOKING_STATUSES },
        ...(excludeBookingId ? { NOT: { booking_id: excludeBookingId } } : {}),
      },
      select: { booking_id: true, booking_reference: true, status: true, vehicle_id: true },
    });

    if (activeBooking) {
      return {
        available: false,
        reason: `Driver has active booking ${activeBooking.booking_reference}`,
        conflicts: [{ type: 'booking', ...activeBooking }],
      };
    }

    return { available: true };
  }

  /**
   * Validate a complete driver-vehicle pair for allocation
   * This is the main entry point for all allocation workflows
   */
  async validateAllocation(driverId, vehicleId, options = {}) {
    const { excludeTripId = null, excludeBookingId = null, excludeHireId = null } = options;

    // Run both checks in parallel
    const [vehicleCheck, driverCheck] = await Promise.all([
      this.checkVehicleAvailability(vehicleId, { excludeTripId, excludeBookingId, excludeHireId }),
      this.checkDriverAvailability(driverId, { excludeTripId, excludeBookingId, excludeHireId }),
    ]);

    // Verify they are assigned to each other
    const vehicle = await this.prisma.transportVehicle.findUnique({
      where: { vehicle_id: vehicleId },
      select: { driver_id: true, owner_id: true },
    });

    const driver = await this.prisma.driver.findUnique({
      where: { driver_id: driverId },
      select: { current_vehicle_id: true, transport_owner_id: true },
    });

    if (!vehicle || !driver) {
      return { valid: false, reason: 'Driver or vehicle not found' };
    }

    if (vehicle.driver_id !== driverId) {
      return { valid: false, reason: 'Vehicle is assigned to a different driver' };
    }

    if (driver.current_vehicle_id !== vehicleId) {
      return { valid: false, reason: 'Driver is assigned to a different vehicle' };
    }

    // Check ownership compatibility
    if (vehicle.owner_id && driver.transport_owner_id && vehicle.owner_id !== driver.transport_owner_id) {
      return {
        valid: false,
        reason: `Ownership mismatch: Vehicle owner (${vehicle.owner_id}) !== Driver owner (${driver.transport_owner_id})`,
      };
    }

    if (!vehicleCheck.available || !driverCheck.available) {
      const reasons = [];
      if (!vehicleCheck.available) reasons.push(`Vehicle: ${vehicleCheck.reason}`);
      if (!driverCheck.available) reasons.push(`Driver: ${driverCheck.reason}`);
      return {
        valid: false,
        reason: reasons.join('; '),
        conflicts: [...(vehicleCheck.conflicts || []), ...(driverCheck.conflicts || [])],
      };
    }

    return { valid: true };
  }

  /**
   * Reserve a driver-vehicle pair for a trip/booking/hire
   * Uses database transaction with row-level locking
   */
  async reservePair(driverId, vehicleId, allocationContext) {
    const { type, referenceId, referenceType, adminId } = allocationContext;

    // Validate first
    const validation = await this.validateAllocation(driverId, vehicleId);
    if (!validation.valid) {
      throw new ConflictError(validation.reason);
    }

    // Use transaction with locking
    return await this.prisma.$transaction(async (tx) => {
      // Re-check inside transaction with SELECT FOR UPDATE equivalent
      const vehicle = await tx.transportVehicle.findUnique({
        where: { vehicle_id: vehicleId },
        include: { driver: { select: { driver_id: true, current_vehicle_id: true, is_available: true, status: true } } },
      });

      const driver = await tx.driver.findUnique({
        where: { driver_id: driverId },
        include: { currentVehicle: { select: { vehicle_id: true, is_available: true, current_status: true } } },
      });

      if (!vehicle || !driver) {
        throw new ValidationError('Driver or vehicle not found');
      }

      // Re-validate inside transaction
      if (vehicle.driver_id !== driverId || driver.current_vehicle_id !== vehicleId) {
        throw new ConflictError('Driver-vehicle assignment mismatch');
      }

      if (!vehicle.is_available || vehicle.current_status !== 'available' ||
          !vehicle.driver.is_available || vehicle.driver.status !== 'available' ||
          !driver.is_available || driver.status !== 'available' ||
          !driver.currentVehicle.is_available || driver.currentVehicle.current_status !== 'available') {
        throw new ConflictError('Resource became unavailable');
      }

      // Check for conflicts again inside transaction
      const [tripConflict, bookingConflict, hireConflict] = await Promise.all([
        tx.trip.findFirst({
          where: {
            OR: [{ vehicle_id: vehicleId }, { driver_id: driverId }],
            status: { in: ACTIVE_TRIP_STATUSES },
          },
          select: { trip_id: true, trip_number: true, status: true },
        }),
        tx.booking.findFirst({
          where: {
            OR: [{ vehicle_id: vehicleId }, { driver_id: driverId }],
            status: { in: ACTIVE_BOOKING_STATUSES },
          },
          select: { booking_id: true, booking_reference: true, status: true },
        }),
        tx.vehicleHire.findFirst({
          where: {
            OR: [{ vehicle_id: vehicleId }, { driver_id: driverId }],
            status: { in: ACTIVE_HIRE_STATUSES },
          },
          select: { hire_id: true, challan_number: true, status: true },
        }),
      ]);

      if (tripConflict || bookingConflict || hireConflict) {
        const conflict = tripConflict || bookingConflict || hireConflict;
        throw new ConflictError(`Resource conflict: ${conflict.trip_number || conflict.booking_reference || conflict.challan_number}`);
      }

      // Create audit record
      await tx.auditLog.create({
        data: {
          entity_type: 'resource_allocation',
          entity_id: vehicleId,
          action: 'RESERVE_PAIR',
          user_id: adminId,
          user_role: 'admin',
          reason: `${type} allocation: ${referenceType} ${referenceId}`,
          previous_value: JSON.stringify({ driverId, vehicleId }),
          new_value: JSON.stringify({ type, referenceId, referenceType }),
        },
      });

      return { success: true, driverId, vehicleId };
    }, {
      isolationLevel: 'Serializable', // Highest isolation for concurrency safety
      timeout: 10000,
    });
  }

  /**
   * Release a reserved pair after completion/cancellation
   */
  async releasePair(driverId, vehicleId, allocationContext) {
    const { type, referenceId, referenceType, adminId, reason } = allocationContext;

    return await this.prisma.$transaction(async (tx) => {
      // Create audit record
      await tx.auditLog.create({
        data: {
          entity_type: 'resource_allocation',
          entity_id: vehicleId,
          action: 'RELEASE_PAIR',
          user_id: adminId,
          user_role: 'admin',
          reason: `${type} release: ${referenceType} ${referenceId} - ${reason}`,
          previous_value: JSON.stringify({ driverId, vehicleId }),
          new_value: JSON.stringify({ type, referenceId, referenceType, reason }),
        },
      });

      return { success: true, driverId, vehicleId };
    });
  }

  /**
   * Prevent duplicate active hires for same driver or vehicle
   */
  async validateHireUniqueness(driverId, vehicleId, options = {}) {
    const { excludeHireId = null } = options;

    // Check for multiple active hires on the same driver-vehicle pair
    const pairHireCount = await this.prisma.vehicleHire.count({
      where: {
        driver_id: driverId,
        vehicle_id: vehicleId,
        status: { in: ACTIVE_HIRE_STATUSES },
        ...(excludeHireId ? { NOT: { hire_id: excludeHireId } } : {}),
      },
    });

    if (pairHireCount > 0) {
      const existing = await this.prisma.vehicleHire.findFirst({
        where: {
          driver_id: driverId,
          vehicle_id: vehicleId,
          status: { in: ACTIVE_HIRE_STATUSES },
          ...(excludeHireId ? { NOT: { hire_id: excludeHireId } } : {}),
        },
        select: { hire_id: true, challan_number: true },
      });
      return {
        valid: false,
        reason: `Driver-vehicle pair already has an active hire (${existing.hire_id}: ${existing.challan_number})`,
      };
    }

    const [driverHire, vehicleHire] = await Promise.all([
      this.prisma.vehicleHire.findFirst({
        where: {
          driver_id: driverId,
          status: { in: ACTIVE_HIRE_STATUSES },
          ...(excludeHireId ? { NOT: { hire_id: excludeHireId } } : {}),
        },
        select: { hire_id: true, vehicle_id: true, booking_id: true, status: true },
      }),
      this.prisma.vehicleHire.findFirst({
        where: {
          vehicle_id: vehicleId,
          status: { in: ACTIVE_HIRE_STATUSES },
          ...(excludeHireId ? { NOT: { hire_id: excludeHireId } } : {}),
        },
        select: { hire_id: true, driver_id: true, booking_id: true, status: true },
      }),
    ]);

    if (driverHire && driverHire.vehicle_id !== vehicleId) {
      return {
        valid: false,
        reason: `Driver has another active hire (${driverHire.hire_id}) on vehicle ${driverHire.vehicle_id}`,
      };
    }

    if (vehicleHire && vehicleHire.driver_id !== driverId) {
      return {
        valid: false,
        reason: `Vehicle has another active hire (${vehicleHire.hire_id}) with driver ${vehicleHire.driver_id}`,
      };
    }

    return { valid: true };
  }
}

module.exports = ResourceAllocationService;