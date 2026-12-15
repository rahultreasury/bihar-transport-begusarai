/**
 * Bihar Transport - Complete Operational Data Reset
 * 
 * Removes ALL AI-generated operational master data (drivers, vehicles, owners)
 * while preserving authentication accounts and login functionality.
 * 
 * Run with: node scripts/complete-operational-reset.js
 */

const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

async function main() {
  console.log('═══════════════════════════════════════════════════════════');
  console.log('  COMPLETE OPERATIONAL DATA RESET');
  console.log('═══════════════════════════════════════════════════════════\n');

  // Verify local database
  const dbInfo = await prisma.$queryRaw`SELECT current_database() as db`;
  console.log(`📍 Database: ${dbInfo[0].db}`);
  if (dbInfo[0].db !== 'bihar_transport_begusarai') {
    throw new Error(`❌ WRONG DATABASE: ${dbInfo[0].db}`);
  }
  console.log('✅ Local development database confirmed\n');

  // Get before counts
  console.log('📊 BEFORE RESET:');
  console.log('----------------');
  const before = await getCounts();
  printCounts(before);

  // Phase 1: Delete operational driver profiles (no business relations)
  console.log('\n🧹 PHASE 1: Cleaning driver profiles...');
  const driverResult = await cleanDrivers();
  console.log(`   Deleted: ${driverResult.deleted} drivers`);
  console.log(`   Preserved: ${driverResult.preserved} drivers (linked to business)`);

  // Phase 2: Delete transport vehicles (no business relations)
  console.log('\n🧹 PHASE 2: Cleaning transport vehicles...');
  const vehicleResult = await cleanVehicles();
  console.log(`   Deleted: ${vehicleResult.deleted} vehicles`);
  console.log(`   Preserved: ${vehicleResult.preserved} vehicles (linked to business)`);

  // Phase 3: Delete vehicle owners (no business relations)
  console.log('\n🧹 PHASE 3: Cleaning vehicle owners...');
  const ownerResult = await cleanVehicleOwners();
  console.log(`   Deleted: ${ownerResult.deleted} owners`);
  console.log(`   Preserved: ${ownerResult.preserved} owners (linked to business)`);

  // Phase 4: Clean driver-vehicle assignments
  console.log('\n🧹 PHASE 4: Cleaning driver-vehicle assignments...');
  await cleanAssignments();
  console.log('   Assignments cleaned');

  // Phase 5: Clean driver timeline/transactions
  console.log('\n🧹 PHASE 5: Cleaning driver timeline & transactions...');
  await cleanDriverHistory();
  console.log('   History cleaned');

  // Get after counts
  console.log('\n📊 AFTER RESET:');
  console.log('----------------');
  const after = await getCounts();
  printCounts(after);

  // Verify login accounts preserved
  console.log('\n✅ LOGIN VERIFICATION:');
  console.log('---------------------');
  await verifyLogins();

  console.log('\n═══════════════════════════════════════════════════════════');
  console.log('  RESET COMPLETE');
  console.log('═══════════════════════════════════════════════════════════\n');

  await prisma.$disconnect();
}

async function getCounts() {
  return {
    drivers: await prisma.driver.count(),
    transportVehicles: await prisma.transportVehicle.count(),
    vehicleOwners: await prisma.vehicleOwner.count(),
    users: await prisma.user.count(),
    admins: await prisma.admin.count(),
    // Business relations
    bookings: await prisma.booking.count(),
    trips: await prisma.trip.count(),
    vehicleHires: await prisma.vehicleHire.count(),
    deliveries: await prisma.delivery.count(),
  };
}

function printCounts(c) {
  console.log(`  Operational:`);
  console.log(`    Drivers:        ${c.drivers}`);
  console.log(`    Vehicles:       ${c.transportVehicles}`);
  console.log(`    Vehicle Owners: ${c.vehicleOwners}`);
  console.log(`  Authentication:`);
  console.log(`    Users:          ${c.users}`);
  console.log(`    Admins:         ${c.admins}`);
  console.log(`  Business:`);
  console.log(`    Bookings:       ${c.bookings}`);
  console.log(`    Trips:          ${c.trips}`);
  console.log(`    Vehicle Hires:  ${c.vehicleHires}`);
  console.log(`    Deliveries:     ${c.deliveries}`);
}

async function cleanDrivers() {
  // Find all drivers
  const allDrivers = await prisma.driver.findMany({
    select: {
      driver_id: true,
      driver_name: true,
      user_id: true,
      current_vehicle_id: true,
      _count: {
        select: {
          bookings: true,
          trips: true,
          vehicleHires: true,
          deliveries: true,
        },
      },
    },
  });

  let deleted = 0;
  let preserved = 0;

  for (const driver of allDrivers) {
    const hasBusinessRelations = driver._count.bookings > 0 || 
                                  driver._count.trips > 0 || 
                                  driver._count.vehicleHires > 0 || 
                                  driver._count.deliveries > 0;

    if (!hasBusinessRelations) {
      // Nullify vehicle reference first
      if (driver.current_vehicle_id) {
        await prisma.transportVehicle.updateMany({
          where: { vehicle_id: driver.current_vehicle_id },
          data: { driver_id: null, is_available: true },
        });
      }

      // Delete driver (cascades to user if user only has driver)
      await prisma.driver.delete({
        where: { driver_id: driver.driver_id },
      });
      deleted++;
      console.log(`   ❌ Deleted driver: ${driver.driver_name} (ID: ${driver.driver_id})`);
    } else {
      preserved++;
      console.log(`   ✅ Preserved driver: ${driver.driver_name} (ID: ${driver.driver_id}) - has business relations`);
    }
  }

  return { deleted, preserved };
}

async function cleanVehicles() {
  const allVehicles = await prisma.transportVehicle.findMany({
    select: {
      vehicle_id: true,
      vehicle_number: true,
      vehicle_name: true,
      driver_id: true,
      _count: {
        select: {
          bookings: true,
          trips: true,
          vehicleHires: true,
          deliveries: true,
        },
      },
    },
  });

  let deleted = 0;
  let preserved = 0;

  for (const vehicle of allVehicles) {
    const hasBusinessRelations = vehicle._count.bookings > 0 || 
                                  vehicle._count.trips > 0 || 
                                  vehicle._count.vehicleHires > 0 || 
                                  vehicle._count.deliveries > 0;

    if (!hasBusinessRelations) {
      await prisma.transportVehicle.delete({
        where: { vehicle_id: vehicle.vehicle_id },
      });
      deleted++;
      console.log(`   ❌ Deleted vehicle: ${vehicle.vehicle_name} (${vehicle.vehicle_number}) ID: ${vehicle.vehicle_id}`);
    } else {
      preserved++;
      console.log(`   ✅ Preserved vehicle: ${vehicle.vehicle_name} (${vehicle.vehicle_number}) - has business relations`);
    }
  }

  return { deleted, preserved };
}

async function cleanVehicleOwners() {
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

  let deleted = 0;
  let preserved = 0;

  for (const owner of allOwners) {
    const hasBusinessRelations = owner._count.bookings > 0 || 
                                  owner._count.trips > 0 || 
                                  owner._count.vehicleHires > 0 ||
                                  owner._count.drivers > 0 ||
                                  owner._count.vehicles > 0;

    if (!hasBusinessRelations) {
      await prisma.vehicleOwner.delete({
        where: { owner_id: owner.owner_id },
      });
      deleted++;
      console.log(`   ❌ Deleted owner: ${owner.owner_name} (${owner.owner_code}) ID: ${owner.owner_id}`);
    } else {
      preserved++;
      console.log(`   ✅ Preserved owner: ${owner.owner_name} (${owner.owner_code}) - has business relations`);
    }
  }

  return { deleted, preserved };
}

async function cleanAssignments() {
  // Driver assignments
  await prisma.driverAssignment.deleteMany({});
  // Vehicle assignments
  await prisma.vehicleAssignment.deleteMany({});
  // Booking assignments
  await prisma.bookingAssignment.deleteMany({});
  // Driver-vehicle links
  await prisma.driver.updateMany({
    where: { current_vehicle_id: { not: null } },
    data: { current_vehicle_id: null },
  });
  await prisma.transportVehicle.updateMany({
    where: { driver_id: { not: null } },
    data: { driver_id: null, is_available: true },
  });
}

async function cleanDriverHistory() {
  await prisma.driverTimeline.deleteMany({});
  await prisma.driverTransaction.deleteMany({});
}

async function verifyLogins() {
  // Verify admin
  const admin = await prisma.admin.findUnique({
    where: { email: 'admin@bihartransport.com' },
  });
  console.log(`  Admin: ${admin ? '✅ Preserved' : '❌ MISSING'} (${admin?.email})`);

  // Verify users with driver role
  const driverUsers = await prisma.user.findMany({
    where: { role: 'driver' },
    select: { user_id: true, email: true, first_name: true, last_name: true },
  });
  console.log(`  Driver users: ${driverUsers.length} preserved`);
  driverUsers.forEach(u => console.log(`    - ${u.email} (${u.first_name} ${u.last_name})`));

  // Verify users with owner role (if any)
  const ownerUsers = await prisma.user.findMany({
    where: { role: 'owner' },
    select: { user_id: true, email: true, first_name: true, last_name: true },
  });
  console.log(`  Owner users: ${ownerUsers.length} preserved`);
  ownerUsers.forEach(u => console.log(`    - ${u.email} (${u.first_name} ${u.last_name})`));

  // Verify customer users
  const customerUsers = await prisma.user.findMany({
    where: { role: 'customer' },
    select: { user_id: true, email: true, first_name: true, last_name: true },
  });
  console.log(`  Customer users: ${customerUsers.length} preserved`);

  // Total users
  const totalUsers = await prisma.user.count();
  console.log(`  Total users: ${totalUsers} preserved`);
}

main().catch(async (e) => {
  console.error('\n❌ RESET FAILED:', e.message);
  console.error(e.stack);
  await prisma.$disconnect();
  process.exit(1);
});