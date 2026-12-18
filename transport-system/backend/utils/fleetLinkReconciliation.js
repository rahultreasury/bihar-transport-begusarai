/**
 * fleetLinkReconciliation.js
 * ---------------------------------------------------------------------------
 * Idempotent reconciliation of Vehicle <-> Driver links and status fields.
 *
 * Run on server boot to fix:
 * 1. One-sided foreign keys (Driver.current_vehicle_id set but Vehicle.driver_id null, or vice versa)
 * 2. Stale is_available / current_status / status fields on paired but idle vehicles/drivers
 *
 * Never creates dummy data - only updates existing real records.
 */

const { PrismaClient } = require('@prisma/client');
const { OPERATIONAL_TRIP_STATUSES } = require('./operationalTripStatus');

const prisma = new PrismaClient();

/**
 * Check if a vehicle has an operationally active trip.
 */
async function vehicleHasActiveTrip(vehicleId) {
  const trip = await prisma.trip.findFirst({
    where: {
      vehicle_id: vehicleId,
      status: { in: OPERATIONAL_TRIP_STATUSES },
    },
    select: { trip_id: true },
  });
  return !!trip;
}

/**
 * Check if a driver has an operationally active trip.
 */
async function driverHasActiveTrip(driverId) {
  const trip = await prisma.trip.findFirst({
    where: {
      driver_id: driverId,
      status: { in: OPERATIONAL_TRIP_STATUSES },
    },
    select: { trip_id: true },
  });
  return !!trip;
}

/**
 * Reconcile vehicle-driver links and status fields.
 * Idempotent - safe to run multiple times.
 *
 * @returns {Object} Summary of changes made
 */
async function reconcileFleetLinks() {
  console.log('[FleetReconciliation] Starting fleet link reconciliation...');

  const stats = {
    vehiclesFixed: 0,
    driversFixed: 0,
    vehicleStatusesSynced: 0,
    driverStatusesSynced: 0,
  };

  try {
    // -------------------------------------------------------------------------
    // 1. Fix one-sided foreign keys: Driver.current_vehicle_id set but Vehicle.driver_id null
    // -------------------------------------------------------------------------
    const driversWithVehicle = await prisma.driver.findMany({
      where: {
        current_vehicle_id: { not: null },
      },
      select: {
        driver_id: true,
        driver_name: true,
        current_vehicle_id: true,
        status: true,
        is_available: true,
      },
    });

    for (const driver of driversWithVehicle) {
      const vehicle = await prisma.transportVehicle.findUnique({
        where: { vehicle_id: driver.current_vehicle_id },
        select: {
          vehicle_id: true,
          vehicle_number: true,
          driver_id: true,
          current_status: true,
          is_available: true,
        },
      });

      if (vehicle && vehicle.driver_id !== driver.driver_id) {
        // Vehicle doesn't point back to this driver - fix it
        await prisma.transportVehicle.update({
          where: { vehicle_id: vehicle.vehicle_id },
          data: { driver_id: driver.driver_id },
        });
        stats.vehiclesFixed++;
        console.log(
          `[FleetReconciliation] Fixed Vehicle ${vehicle.vehicle_number} (ID: ${vehicle.vehicle_id}) -> Driver ${driver.driver_name} (ID: ${driver.driver_id})`
        );
      }
    }

    // -------------------------------------------------------------------------
    // 2. Fix one-sided foreign keys: Vehicle.driver_id set but Driver.current_vehicle_id null
    // -------------------------------------------------------------------------
    const vehiclesWithDriver = await prisma.transportVehicle.findMany({
      where: {
        driver_id: { not: null },
      },
      select: {
        vehicle_id: true,
        vehicle_number: true,
        driver_id: true,
        current_status: true,
        is_available: true,
      },
    });

    for (const vehicle of vehiclesWithDriver) {
      const driver = await prisma.driver.findUnique({
        where: { driver_id: vehicle.driver_id },
        select: {
          driver_id: true,
          driver_name: true,
          current_vehicle_id: true,
          status: true,
          is_available: true,
        },
      });

      if (driver && driver.current_vehicle_id !== vehicle.vehicle_id) {
        // Driver doesn't point back to this vehicle - fix it
        await prisma.driver.update({
          where: { driver_id: driver.driver_id },
          data: { current_vehicle_id: vehicle.vehicle_id },
        });
        stats.driversFixed++;
        console.log(
          `[FleetReconciliation] Fixed Driver ${driver.driver_name} (ID: ${driver.driver_id}) -> Vehicle ${vehicle.vehicle_number} (ID: ${vehicle.vehicle_id})`
        );
      }
    }

    // -------------------------------------------------------------------------
    // 3. Sync status fields for paired (idle) vehicles
    //    - current_status = 'available' (not 'NEEDS_DRIVER' or other stale values)
    //    - is_available = true
    // -------------------------------------------------------------------------
    const pairedVehicles = await prisma.transportVehicle.findMany({
      where: {
        driver_id: { not: null },
        // Not explicitly inactive
        NOT: { current_status: 'inactive' },
      },
      select: {
        vehicle_id: true,
        vehicle_number: true,
        driver_id: true,
        current_status: true,
        is_available: true,
      },
    });

    for (const vehicle of pairedVehicles) {
      const driver = await prisma.driver.findUnique({
        where: { driver_id: vehicle.driver_id },
        select: {
          driver_id: true,
          status: true,
          is_available: true,
        },
      });

      // Only sync if driver exists, is not inactive, and not on active trip
      if (driver && driver.status !== 'inactive') {
        const hasActiveTrip = await vehicleHasActiveTrip(vehicle.vehicle_id);
        const driverHasTrip = await driverHasActiveTrip(driver.driver_id);

        if (!hasActiveTrip && !driverHasTrip) {
          const updates = {};
          let needsUpdate = false;

          if (vehicle.current_status !== 'available') {
            updates.current_status = 'available';
            needsUpdate = true;
          }
          if (vehicle.is_available !== true) {
            updates.is_available = true;
            needsUpdate = true;
          }

          if (needsUpdate) {
            await prisma.transportVehicle.update({
              where: { vehicle_id: vehicle.vehicle_id },
              data: updates,
            });
            stats.vehicleStatusesSynced++;
            console.log(
              `[FleetReconciliation] Synced Vehicle ${vehicle.vehicle_number} (ID: ${vehicle.vehicle_id}) status: current_status='available', is_available=true`
            );
          }
        }
      }
    }

    // -------------------------------------------------------------------------
    // 4. Sync status fields for paired (idle) drivers
    //    - status = 'available' (not 'on_trip' or other stale values when idle)
    //    - is_available = true
    // -------------------------------------------------------------------------
    const pairedDrivers = await prisma.driver.findMany({
      where: {
        current_vehicle_id: { not: null },
        // Not explicitly inactive
        NOT: { status: 'inactive' },
      },
      select: {
        driver_id: true,
        driver_name: true,
        current_vehicle_id: true,
        status: true,
        is_available: true,
      },
    });

    for (const driver of pairedDrivers) {
      const vehicle = await prisma.transportVehicle.findUnique({
        where: { vehicle_id: driver.current_vehicle_id },
        select: {
          vehicle_id: true,
          vehicle_number: true,
          current_status: true,
          is_available: true,
        },
      });

      // Only sync if vehicle exists, is not inactive, and not on active trip
      if (vehicle && vehicle.current_status !== 'inactive') {
        const hasActiveTrip = await vehicleHasActiveTrip(vehicle.vehicle_id);
        const driverHasTrip = await driverHasActiveTrip(driver.driver_id);

        if (!hasActiveTrip && !driverHasTrip) {
          const updates = {};
          let needsUpdate = false;

          if (driver.status !== 'available') {
            updates.status = 'available';
            needsUpdate = true;
          }
          if (driver.is_available !== true) {
            updates.is_available = true;
            needsUpdate = true;
          }

          if (needsUpdate) {
            await prisma.driver.update({
              where: { driver_id: driver.driver_id },
              data: updates,
            });
            stats.driverStatusesSynced++;
            console.log(
              `[FleetReconciliation] Synced Driver ${driver.driver_name} (ID: ${driver.driver_id}) status: status='available', is_available=true`
            );
          }
        }
      }
    }

    console.log('[FleetReconciliation] Completed:', stats);
    return stats;
  } catch (error) {
    console.error('[FleetReconciliation] Error during reconciliation:', error);
    throw error;
  } finally {
    await prisma.$disconnect();
  }
}

/**
 * Run reconciliation with proper error handling for server boot.
 */
async function runFleetReconciliation() {
  try {
    await reconcileFleetLinks();
  } catch (error) {
    console.error('[FleetReconciliation] Failed to run on boot:', error.message);
    // Don't throw - reconciliation failure shouldn't block server startup
  }
}

module.exports = {
  reconcileFleetLinks,
  runFleetReconciliation,
};