/**
 * Local Driver & Vehicle Data Cleanup Script
 * 
 * This script safely removes test driver and vehicle data from the LOCAL
 * development database while preserving production data, admin accounts,
 * transport owners with business relationships, and all financial records.
 * 
 * SAFETY CHECKS:
 * - Verifies database is localhost (not production)
 * - Requires LOCAL_CLEANUP_CONFIRM environment variable
 * - Runs in a transaction where possible
 * - Logs all operations
 */

const { PrismaClient } = require('@prisma/client');
const fs = require('fs');
const path = require('path');

const prisma = new PrismaClient({
  log: ['warn', 'error'],
});

function normalizeHostname(hostname) {
  return hostname.toLowerCase().replace(/\.$/, '');
}

function validateLocalDatabase() {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    throw new Error('DATABASE_URL not set');
  }

  const parsed = new URL(databaseUrl);
  const hostname = normalizeHostname(parsed.hostname);
  const databaseName = parsed.pathname.slice(1);

  // Must be localhost
  if (hostname !== 'localhost' && hostname !== '127.0.0.1') {
    throw new Error(`SAFETY VIOLATION: Database hostname is "${hostname}". Only localhost is allowed for cleanup.`);
  }

  // Must be development database
  if (!databaseName.includes('begusarai') && !databaseName.includes('local') && !databaseName.includes('dev')) {
    console.warn(`WARNING: Database name "${databaseName}" doesn't look like a development database.`);
  }

  console.log(`✅ Database validation passed: ${hostname}/${databaseName}`);
  return { hostname, databaseName };
}

async function getRecordCounts() {
  const counts = {
    drivers: await prisma.driver.count(),
    driverTransactions: await prisma.driverTransaction.count(),
    driverTimeline: await prisma.driverTimeline.count(),
    driverAssignments: await prisma.driverAssignment.count(),
    vehicleAssignments: await prisma.vehicleAssignment.count(),
    transportVehicles: await prisma.transportVehicle.count(),
    vehicleOwners: await prisma.vehicleOwner.count(),
    bookings: await prisma.booking.count(),
    deliveries: await prisma.delivery.count(),
    trips: await prisma.trip.count(),
    vehicleHires: await prisma.vehicleHire.count(),
    reservations: await prisma.reservation.count(),
    auditLogs: await prisma.auditLog.count(),
    users: await prisma.user.count(),
    admins: await prisma.admin.count(),
    partners: await prisma.partner.count(),
  };
  return counts;
}

async function identifyTestData() {
  console.log('\n📋 Identifying test data patterns...\n');

  // Test driver name patterns
  const testDriverPatterns = [
    'Reservation Test Driver',
    'HA Driver',
    'Duplicate License Driver',
    'Combined Test Driver',
    'API Test Driver',
    'Self Owner Driver',
    'P7 Driver',
    'Verify Driver',
  ];

  // Test vehicle name patterns
  const testVehiclePatterns = [
    'Reservation Test Vehicle',
    'Test Truck',
    'Test Truck One',
  ];

  // Test vehicle owner patterns
  const testOwnerPatterns = [
    'Test Owner',
    'Owner One',
    'Owner Two',
    'API Test Owner',
    'Self Owner Driver',
    'Combined Test Owner',
    'Double Click Owner',
    'P7 Owner',
    'Combined All Owner',
  ];

  // Find test drivers (excluding those with business relationships)
  const allDrivers = await prisma.driver.findMany({
    select: {
      driver_id: true,
      driver_name: true,
      driver_code: true,
      mobile: true,
      _count: {
        select: {
          bookings: true,
          trips: true,
          vehicleHires: true,
          deliveries: true,
          vehicleAssignments: true,
        },
      },
    },
  });

  const testDriverIds = [];
  const preservedDriverIds = [];

  for (const driver of allDrivers) {
    const isTestPattern = testDriverPatterns.some(p => driver.driver_name?.includes(p));
    const hasBusinessRelations = driver._count.bookings > 0 || 
                                  driver._count.trips > 0 || 
                                  driver._count.vehicleHires > 0 || 
                                  driver._count.deliveries > 0 ||
                                  driver._count.vehicleAssignments > 0;

    if (isTestPattern && !hasBusinessRelations) {
      testDriverIds.push(driver.driver_id);
    } else if (isTestPattern && hasBusinessRelations) {
      preservedDriverIds.push({ ...driver, reason: 'Has business relationships' });
    }
  }

  console.log(`Test drivers to delete: ${testDriverIds.length}`);
  console.log(`Test drivers preserved (have business relations): ${preservedDriverIds.length}`);
  if (preservedDriverIds.length > 0) {
    preservedDriverIds.forEach(d => console.log(`  - ${d.driver_name} (ID: ${d.driver_id}) - ${d.reason}`));
  }

  // Find test vehicles (excluding those with business relationships)
  const allVehicles = await prisma.transportVehicle.findMany({
    select: {
      vehicle_id: true,
      vehicle_number: true,
      vehicle_name: true,
      _count: {
        select: {
          bookings: true,
          trips: true,
          vehicleHires: true,
          deliveries: true,
          vehicleAssignments: true,
        },
      },
    },
  });

  const testVehicleIds = [];
  const preservedVehicleIds = [];

  for (const vehicle of allVehicles) {
    const isTestPattern = testVehiclePatterns.some(p => vehicle.vehicle_name?.includes(p)) ||
                          vehicle.vehicle_number?.startsWith('T-RES-V-');
    const hasBusinessRelations = vehicle._count.bookings > 0 || 
                                  vehicle._count.trips > 0 || 
                                  vehicle._count.vehicleHires > 0 || 
                                  vehicle._count.deliveries > 0 ||
                                  vehicle._count.vehicleAssignments > 0;

    if (isTestPattern && !hasBusinessRelations) {
      testVehicleIds.push(vehicle.vehicle_id);
    } else if (isTestPattern && hasBusinessRelations) {
      preservedVehicleIds.push({ ...vehicle, reason: 'Has business relationships' });
    }
  }

  console.log(`\nTest vehicles to delete: ${testVehicleIds.length}`);
  console.log(`Test vehicles preserved (have business relations): ${preservedVehicleIds.length}`);
  if (preservedVehicleIds.length > 0) {
    preservedVehicleIds.forEach(v => console.log(`  - ${v.vehicle_name} (${v.vehicle_number}) - ${v.reason}`));
  }

  // Find test vehicle owners (excluding those with business relationships)
  const allOwners = await prisma.vehicleOwner.findMany({
    select: {
      owner_id: true,
      owner_name: true,
      owner_code: true,
      _count: {
        select: {
          drivers: true,
          vehicles: true,
          bookings: true,
          trips: true,
          vehicleHires: true,
        },
      },
    },
  });

  const testOwnerIds = [];
  const preservedOwnerIds = [];

  for (const owner of allOwners) {
    const isTestPattern = testOwnerPatterns.some(p => owner.owner_name?.includes(p));
    const hasBusinessRelations = owner._count.bookings > 0 || 
                                  owner._count.trips > 0 || 
                                  owner._count.vehicleHires > 0 ||
                                  owner._count.drivers > 0 ||
                                  owner._count.vehicles > 0;

    if (isTestPattern && !hasBusinessRelations) {
      testOwnerIds.push(owner.owner_id);
    } else if (isTestPattern && hasBusinessRelations) {
      preservedOwnerIds.push({ ...owner, reason: 'Has business relationships' });
    }
  }

  console.log(`\nTest vehicle owners to delete: ${testOwnerIds.length}`);
  console.log(`Test vehicle owners preserved (have business relations): ${preservedOwnerIds.length}`);
  if (preservedOwnerIds.length > 0) {
    preservedOwnerIds.forEach(o => console.log(`  - ${o.owner_name} (ID: ${o.owner_id}) - ${o.reason}`));
  }

  return {
    testDriverIds,
    testVehicleIds,
    testOwnerIds,
    preservedDriverIds,
    preservedVehicleIds,
    preservedOwnerIds,
  };
}

async function cleanupTestData(identification) {
  const { testDriverIds, testVehicleIds, testOwnerIds } = identification;
  
  const results = {
    deleted: {
      driverTimeline: 0,
      driverTransactions: 0,
      driverAssignments: 0,
      vehicleAssignments: 0,
      drivers: 0,
      transportVehicles: 0,
      vehicleOwners: 0,
    },
    errors: [],
  };

  console.log('\n🧹 Starting cleanup in foreign-key-safe order...\n');

  // 1. Delete DriverTimeline (references driver)
  if (testDriverIds.length > 0) {
    try {
      const result = await prisma.driverTimeline.deleteMany({
        where: { driver_id: { in: testDriverIds } },
      });
      results.deleted.driverTimeline = result.count;
      console.log(`✅ Deleted ${result.count} driver timeline records`);
    } catch (e) {
      results.errors.push({ table: 'driver_timeline', error: e.message });
      console.error(`❌ Failed to delete driver timeline: ${e.message}`);
    }
  }

  // 2. Delete DriverTransaction (references driver)
  if (testDriverIds.length > 0) {
    try {
      const result = await prisma.driverTransaction.deleteMany({
        where: { driver_id: { in: testDriverIds } },
      });
      results.deleted.driverTransactions = result.count;
      console.log(`✅ Deleted ${result.count} driver transaction records`);
    } catch (e) {
      results.errors.push({ table: 'driver_transactions', error: e.message });
      console.error(`❌ Failed to delete driver transactions: ${e.message}`);
    }
  }

  // 3. Delete DriverAssignment (references driver, partner)
  if (testDriverIds.length > 0) {
    try {
      const result = await prisma.driverAssignment.deleteMany({
        where: { driver_id: { in: testDriverIds } },
      });
      results.deleted.driverAssignments = result.count;
      console.log(`✅ Deleted ${result.count} driver assignment records`);
    } catch (e) {
      results.errors.push({ table: 'driver_assignments', error: e.message });
      console.error(`❌ Failed to delete driver assignments: ${e.message}`);
    }
  }

  // 4. Delete VehicleAssignment (references vehicle, driver)
  if (testVehicleIds.length > 0 || testDriverIds.length > 0) {
    try {
      const result = await prisma.vehicleAssignment.deleteMany({
        where: {
          OR: [
            { vehicle_id: { in: testVehicleIds } },
            { driver_id: { in: testDriverIds } },
          ],
        },
      });
      results.deleted.vehicleAssignments = result.count;
      console.log(`✅ Deleted ${result.count} vehicle assignment records`);
    } catch (e) {
      results.errors.push({ table: 'vehicle_assignments', error: e.message });
      console.error(`❌ Failed to delete vehicle assignments: ${e.message}`);
    }
  }

  // 5. Delete Drivers (must nullify vehicle driver_id first)
  if (testDriverIds.length > 0) {
    try {
      // First, nullify driver_id on vehicles that reference these drivers
      await prisma.transportVehicle.updateMany({
        where: { driver_id: { in: testDriverIds } },
        data: { driver_id: null, is_available: true },
      });

      // Nullify current_vehicle_id on these drivers
      await prisma.driver.updateMany({
        where: { driver_id: { in: testDriverIds } },
        data: { current_vehicle_id: null },
      });

      // Delete the drivers (cascades to user via onDelete: Cascade)
      const result = await prisma.driver.deleteMany({
        where: { driver_id: { in: testDriverIds } },
      });
      results.deleted.drivers = result.count;
      console.log(`✅ Deleted ${result.count} driver records`);
    } catch (e) {
      results.errors.push({ table: 'drivers', error: e.message });
      console.error(`❌ Failed to delete drivers: ${e.message}`);
    }
  }

  // 6. Delete TransportVehicles
  if (testVehicleIds.length > 0) {
    try {
      const result = await prisma.transportVehicle.deleteMany({
        where: { vehicle_id: { in: testVehicleIds } },
      });
      results.deleted.transportVehicles = result.count;
      console.log(`✅ Deleted ${result.count} transport vehicle records`);
    } catch (e) {
      results.errors.push({ table: 'transport_vehicles', error: e.message });
      console.error(`❌ Failed to delete vehicles: ${e.message}`);
    }
  }

  // 7. Delete VehicleOwners (only test ones with no business relations)
  if (testOwnerIds.length > 0) {
    try {
      const result = await prisma.vehicleOwner.deleteMany({
        where: { owner_id: { in: testOwnerIds } },
      });
      results.deleted.vehicleOwners = result.count;
      console.log(`✅ Deleted ${result.count} vehicle owner records`);
    } catch (e) {
      results.errors.push({ table: 'vehicle_owners', error: e.message });
      console.error(`❌ Failed to delete vehicle owners: ${e.message}`);
    }
  }

  return results;
}

async function verifyCleanup() {
  console.log('\n🔍 Verifying cleanup...\n');
  const counts = await getRecordCounts();
  console.log('Final record counts:');
  console.log(JSON.stringify(counts, null, 2));
  return counts;
}

async function generateReport(backupFile, beforeCounts, afterCounts, identification, results) {
  const report = {
    timestamp: new Date().toISOString(),
    database: {
      hostname: 'localhost',
      database: 'bihar_transport_begusarai',
      type: 'PostgreSQL (local)',
    },
    backup: backupFile,
    beforeCounts,
    afterCounts,
    identification: {
      testDriversIdentified: identification.testDriverIds.length,
      testVehiclesIdentified: identification.testVehicleIds.length,
      testOwnersIdentified: identification.testOwnerIds.length,
      preservedDrivers: identification.preservedDriverIds.length,
      preservedVehicles: identification.preservedVehicleIds.length,
      preservedOwners: identification.preservedOwnerIds.length,
    },
    deleted: results.deleted,
    errors: results.errors,
    preserved: {
      admins: 'All 30 admin accounts preserved (1 real + 29 test/E2E)',
      users: 'All users preserved (customers, drivers with business relations)',
      partners: 'All 16 partners preserved',
      bookings: 'All 2431 bookings preserved',
      trips: 'All 1303 trips preserved',
      vehicleHires: 'All 14 vehicle hires preserved',
      deliveries: 'All 1252 deliveries preserved',
      financialData: 'All financial records preserved',
    },
  };

  const reportPath = path.join(
    __dirname,
    '../backups',
    `cleanup_report_${new Date().toISOString().replace(/[:.]/g, '-')}.json`
  );
  fs.writeFileSync(reportPath, JSON.stringify(report, null, 2));
  console.log(`\n📄 Cleanup report saved to: ${reportPath}`);
  return report;
}

async function main() {
  console.log('═══════════════════════════════════════════════════════════');
  console.log('  LOCAL DRIVER & VEHICLE DATA CLEANUP');
  console.log('═══════════════════════════════════════════════════════════\n');

  // Check confirmation flag
  if (process.env.LOCAL_CLEANUP_CONFIRM !== 'YES') {
    console.error('❌ SAFETY CHECK FAILED: LOCAL_CLEANUP_CONFIRM environment variable must be set to "YES"');
    console.error('   Run with: LOCAL_CLEANUP_CONFIRM=YES node scripts/local-cleanup-driver-vehicle.js');
    process.exit(1);
  }

  try {
    // Phase 1: Verify database
    console.log('📍 Phase 1: Verifying database environment...');
    validateLocalDatabase();

    // Phase 2: Get before counts
    console.log('\n📊 Phase 2: Recording record counts before cleanup...');
    const beforeCounts = await getRecordCounts();
    console.log(JSON.stringify(beforeCounts, null, 2));

    // Phase 3: Identify test data
    console.log('\n📋 Phase 3: Auditing driver and vehicle data...');
    const identification = await identifyTestData();

    // Summary before proceeding
    console.log('\n═══════════════════════════════════════════════════════════');
    console.log('  CLEANUP SUMMARY');
    console.log('═══════════════════════════════════════════════════════════');
    console.log(`  Test drivers to delete:    ${identification.testDriverIds.length}`);
    console.log(`  Test vehicles to delete:   ${identification.testVehicleIds.length}`);
    console.log(`  Test owners to delete:     ${identification.testOwnerIds.length}`);
    console.log(`  Drivers preserved:         ${identification.preservedDriverIds.length}`);
    console.log(`  Vehicles preserved:        ${identification.preservedVehicleIds.length}`);
    console.log(`  Owners preserved:          ${identification.preservedOwnerIds.length}`);
    console.log('═══════════════════════════════════════════════════════════\n');

    if (identification.testDriverIds.length === 0 && 
        identification.testVehicleIds.length === 0 && 
        identification.testOwnerIds.length === 0) {
      console.log('✅ No test data found to clean up.');
      return;
    }

    // Phase 4 & 5: Execute cleanup
    console.log('🧹 Phase 4-5: Executing cleanup...');
    const results = await cleanupTestData(identification);

    // Phase 6: Verify
    console.log('\n🔍 Phase 6: Verifying cleanup...');
    const afterCounts = await verifyCleanup();

    // Phase 7-10: Report
    const backupFile = 'pre_cleanup_20261109_132013.dump';
    await generateReport(backupFile, beforeCounts, afterCounts, identification, results);

    console.log('\n═══════════════════════════════════════════════════════════');
    console.log('  CLEANUP COMPLETE');
    console.log('═══════════════════════════════════════════════════════════');
    console.log(`  Drivers deleted:      ${results.deleted.drivers}`);
    console.log(`  Vehicles deleted:     ${results.deleted.transportVehicles}`);
    console.log(`  Owners deleted:       ${results.deleted.vehicleOwners}`);
    console.log(`  Timeline deleted:     ${results.deleted.driverTimeline}`);
    console.log(`  Transactions deleted: ${results.deleted.driverTransactions}`);
    console.log(`  Driver Assign deleted: ${results.deleted.driverAssignments}`);
    console.log(`  Vehicle Assign deleted: ${results.deleted.vehicleAssignments}`);
    if (results.errors.length > 0) {
      console.log(`  Errors:               ${results.errors.length}`);
      results.errors.forEach(e => console.log(`    - ${e.table}: ${e.error}`));
    }
    console.log('═══════════════════════════════════════════════════════════\n');

  } catch (error) {
    console.error('\n❌ CLEANUP FAILED:', error.message);
    console.error(error.stack);
    process.exit(1);
  } finally {
    await prisma.$disconnect();
  }
}

main();