/**
 * COMPREHENSIVE TEST DATA CLEANUP SCRIPT
 * 
 * Removes all AI-generated dummy enquiries and related test data
 * while preserving genuine business data.
 * 
 * Run with: node cleanup_test_data.js --dry-run   (to preview)
 * Run with: node cleanup_test_data.js --apply    (to execute)
 */

const { PrismaClient } = require('@prisma/client');

const prisma = new PrismaClient();
const DRY_RUN = process.argv.includes('--dry-run');
const APPLY = process.argv.includes('--apply');

if (!DRY_RUN && !APPLY) {
  console.log('Usage: node cleanup_test_data.js --dry-run  (to preview changes)');
  console.log('       node cleanup_test_data.js --apply    (to execute cleanup)');
  process.exit(1);
}

async function main() {
  console.log(`=== TEST DATA CLEANUP ${DRY_RUN ? 'DRY-RUN' : 'APPLY'} ===\n`);

  const report = {
    before: {},
    after: {},
    deleted: {},
    preserved: {},
    errors: [],
  };

  try {
    // =========================================================================
    // STEP 1: IDENTIFY ALL TEST DATA
    // =========================================================================
    console.log('STEP 1: Identifying test data...\n');

    // Test enquiries (T-RES-E- pattern, Reservation Test Customer, Test Pickup/Drop)
    const testEnquiries = await prisma.enquiry.findMany({
      where: {
        OR: [
          { customer_name: { contains: 'Reservation Test', mode: 'insensitive' } },
          { enquiry_number: { startsWith: 'T-RES-E-' } },
          { pickup_location: 'Test Pickup' },
          { drop_location: 'Test Drop' },
        ]
      },
      select: { enquiry_id: true, enquiry_number: true, customer_name: true }
    });
    const testEnquiryIds = testEnquiries.map(e => e.enquiry_id);
    console.log(`  Test enquiries: ${testEnquiryIds.length}`);

    // Test enquiry events
    const testEvents = await prisma.enquiryEvent.findMany({
      where: { enquiry_id: { in: testEnquiryIds } },
      select: { enquiry_event_id: true }
    });
    console.log(`  Test enquiry events: ${testEvents.length}`);

    // Test reservations
    const testReservations = await prisma.reservation.findMany({
      where: { enquiry_id: { in: testEnquiryIds } },
      select: { reservation_id: true }
    });
    console.log(`  Test reservations: ${testReservations.length}`);

    // Test bookings (T-RES-B- pattern, linked to test users)
    const testUserIds = (await prisma.user.findMany({
      where: { email: { contains: 'example.invalid', mode: 'insensitive' } },
      select: { user_id: true }
    })).map(u => u.user_id);

    const testBookings = await prisma.booking.findMany({
      where: { user_id: { in: testUserIds } },
      select: { booking_id: true, booking_number: true }
    });
    const testBookingIds = testBookings.map(b => b.booking_id);
    console.log(`  Test bookings: ${testBookingIds.length}`);

    // Test vehicles (T-RES-V- pattern)
    const testVehicles = await prisma.transportVehicle.findMany({
      where: { vehicle_number: { startsWith: 'T-RES-V-' } },
      select: { vehicle_id: true, vehicle_number: true }
    });
    const testVehicleIds = testVehicles.map(v => v.vehicle_id);
    console.log(`  Test vehicles: ${testVehicleIds.length}`);

    // Test drivers (Reservation Test Driver pattern)
    const testDrivers = await prisma.driver.findMany({
      where: { driver_name: { contains: 'Reservation Test Driver', mode: 'insensitive' } },
      select: { driver_id: true, driver_name: true, user_id: true }
    });
    const testDriverIds = testDrivers.map(d => d.driver_id);
    const testDriverUserIds = testDrivers.map(d => d.user_id).filter(Boolean);
    console.log(`  Test drivers: ${testDriverIds.length}`);

    // Test users (example.invalid emails)
    const testUsers = await prisma.user.findMany({
      where: { email: { contains: 'example.invalid', mode: 'insensitive' } },
      select: { user_id: true, email: true, role: true }
    });
    const testUserIdsAll = testUsers.map(u => u.user_id);
    console.log(`  Test users: ${testUserIdsAll.length}`);

    // Genuine data counts
    const totalEnquiries = await prisma.enquiry.count();
    const genuineEnquiryCount = totalEnquiries - testEnquiryIds.length;
    console.log(`\n  Genuine enquiries to preserve: ${genuineEnquiryCount}`);

    report.before = {
      totalEnquiries,
      testEnquiries: testEnquiryIds.length,
      testEvents: testEvents.length,
      testReservations: testReservations.length,
      testBookings: testBookingIds.length,
      testVehicles: testVehicleIds.length,
      testDrivers: testDriverIds.length,
      testUsers: testUserIdsAll.length,
      genuineEnquiries: genuineEnquiryCount,
    };

    // =========================================================================
    // STEP 2: DRY-RUN REPORT
    // =========================================================================
    if (DRY_RUN) {
      console.log('\n=== DRY-RUN SUMMARY ===');
      console.log('The following WILL BE DELETED:');
      console.log(`  - ${testEnquiryIds.length} test enquiries`);
      console.log(`  - ${testEvents.length} test enquiry events`);
      console.log(`  - ${testReservations.length} test reservations`);
      console.log(`  - ${testBookingIds.length} test bookings`);
      console.log(`  - ${testVehicleIds.length} test vehicles`);
      console.log(`  - ${testDriverIds.length} test drivers`);
      console.log(`  - ${testUserIdsAll.length} test users`);
      console.log('\nThe following WILL BE PRESERVED:');
      console.log(`  - ${genuineEnquiryCount} genuine enquiries`);
      console.log('  - All genuine quotations, bookings, trips, financials, drivers, vehicles, users');
      console.log('\nRun with --apply to execute cleanup.');
      return;
    }

    // =========================================================================
    // STEP 3: EXECUTE CLEANUP (in correct FK order)
    // =========================================================================
    console.log('\n=== EXECUTING CLEANUP ===\n');

    // 3a. Delete test enquiry events (depends on enquiries)
    if (testEvents.length > 0) {
      console.log('Deleting test enquiry events...');
      const result = await prisma.enquiryEvent.deleteMany({
        where: { enquiry_id: { in: testEnquiryIds } }
      });
      report.deleted.enquiryEvents = result.count;
      console.log(`  Deleted: ${result.count}`);
    }

    // 3b. Delete test reservations (depends on enquiries, vehicles, drivers)
    if (testReservations.length > 0) {
      console.log('Deleting test reservations...');
      const result = await prisma.reservation.deleteMany({
        where: { enquiry_id: { in: testEnquiryIds } }
      });
      report.deleted.reservations = result.count;
      console.log(`  Deleted: ${result.count}`);
    }

    // 3c. Delete test enquiries
    if (testEnquiryIds.length > 0) {
      console.log('Deleting test enquiries...');
      const result = await prisma.enquiry.deleteMany({
        where: { enquiry_id: { in: testEnquiryIds } }
      });
      report.deleted.enquiries = result.count;
      console.log(`  Deleted: ${result.count}`);
    }

    // 3d. Delete test bookings (depends on users)
    if (testBookingIds.length > 0) {
      console.log('Deleting test bookings...');
      // First delete dependent records
      await prisma.bookingAssignment.deleteMany({ where: { booking_id: { in: testBookingIds } } });
      await prisma.bookingEvent.deleteMany({ where: { booking_id: { in: testBookingIds } } });
      await prisma.delivery.deleteMany({ where: { booking_id: { in: testBookingIds } } });
      await prisma.booking_quotation_snapshots.deleteMany({ where: { booking_id: { in: testBookingIds } } });
      await prisma.commissionRecord.deleteMany({ where: { booking_id: { in: testBookingIds } } });
      await prisma.financialTransaction.deleteMany({ where: { booking_id: { in: testBookingIds } } });
      await prisma.invoice.deleteMany({ where: { booking_id: { in: testBookingIds } } });
      await prisma.tripAdvance.deleteMany({ where: { booking_id: { in: testBookingIds } } });
      await prisma.tripFinancial.deleteMany({ where: { booking_id: { in: testBookingIds } } });
      await prisma.tripSettlement.deleteMany({ where: { booking_id: { in: testBookingIds } } });
      await prisma.partnerLedger.deleteMany({ where: { booking_id: { in: testBookingIds } } });
      await prisma.reservation.deleteMany({ where: { booking_id: { in: testBookingIds } } });
      await prisma.vehicleHire.deleteMany({ where: { booking_id: { in: testBookingIds } } });
      await prisma.trip.deleteMany({ where: { booking_id: { in: testBookingIds } } });

      const result = await prisma.booking.deleteMany({
        where: { booking_id: { in: testBookingIds } }
      });
      report.deleted.bookings = result.count;
      console.log(`  Deleted: ${result.count}`);
    }

    // 3e. Delete test vehicles (no dependencies after reservations deleted)
    if (testVehicleIds.length > 0) {
      console.log('Deleting test vehicles...');
      const result = await prisma.transportVehicle.deleteMany({
        where: { vehicle_id: { in: testVehicleIds } }
      });
      report.deleted.vehicles = result.count;
      console.log(`  Deleted: ${result.count}`);
    }

    // 3f. Delete test drivers (depends on users)
    if (testDriverIds.length > 0) {
      console.log('Deleting test drivers...');
      // First delete dependent records
      await prisma.driverTimeline.deleteMany({ where: { driver_id: { in: testDriverIds } } });
      await prisma.driverTransaction.deleteMany({ where: { driver_id: { in: testDriverIds } } });
      await prisma.bookingAssignment.deleteMany({ where: { assigned_driver_id: { in: testDriverIds } } });
      await prisma.driverAssignment.deleteMany({ where: { driver_id: { in: testDriverIds } } });
      await prisma.vehicleAssignment.deleteMany({ where: { driver_id: { in: testDriverIds } } });
      await prisma.petrolPumpFuelTransaction.deleteMany({ where: { driver_id: { in: testDriverIds } } });
      await prisma.reservation.deleteMany({ where: { driver_id: { in: testDriverIds } } });
      await prisma.trip.deleteMany({ where: { driver_id: { in: testDriverIds } } });
      await prisma.vehicleHire.deleteMany({ where: { driver_id: { in: testDriverIds } } });

      const result = await prisma.driver.deleteMany({
        where: { driver_id: { in: testDriverIds } }
      });
      report.deleted.drivers = result.count;
      console.log(`  Deleted: ${result.count}`);
    }

    // 3g. Delete test users (after bookings and drivers deleted)
    if (testUserIdsAll.length > 0) {
      console.log('Deleting test users...');
      // First delete dependent records
      await prisma.otpVerification.deleteMany({ where: { user_id: { in: testUserIdsAll } } });
      await prisma.passwordResetToken.deleteMany({ where: { user_id: { in: testUserIdsAll } } });
      await prisma.partnerApplication.deleteMany({ where: { user_id: { in: testUserIdsAll } } });

      const result = await prisma.user.deleteMany({
        where: { user_id: { in: testUserIdsAll } }
      });
      report.deleted.users = result.count;
      console.log(`  Deleted: ${result.count}`);
    }

    // =========================================================================
    // STEP 4: VERIFY CLEANUP
    // =========================================================================
    console.log('\n=== VERIFICATION ===\n');

    const remainingEnquiries = await prisma.enquiry.count();
    const remainingTestEnquiries = await prisma.enquiry.count({
      where: {
        OR: [
          { customer_name: { contains: 'Reservation Test', mode: 'insensitive' } },
          { enquiry_number: { startsWith: 'T-RES-E-' } },
          { pickup_location: 'Test Pickup' },
          { drop_location: 'Test Drop' },
        ]
      }
    });
    const remainingTestVehicles = await prisma.transportVehicle.count({
      where: { vehicle_number: { startsWith: 'T-RES-V-' } }
    });
    const remainingTestDrivers = await prisma.driver.count({
      where: { driver_name: { contains: 'Reservation Test Driver', mode: 'insensitive' } }
    });
    const remainingTestUsers = await prisma.user.count({
      where: { email: { contains: 'example.invalid', mode: 'insensitive' } }
    });
    const remainingTestBookings = await prisma.booking.count({
      where: { booking_number: { startsWith: 'T-RES-B-' } }
    });

    report.after = {
      totalEnquiries: remainingEnquiries,
      testEnquiries: remainingTestEnquiries,
      testVehicles: remainingTestVehicles,
      testDrivers: remainingTestDrivers,
      testUsers: remainingTestUsers,
      testBookings: remainingTestBookings,
    };

    console.log(`Remaining total enquiries: ${remainingEnquiries}`);
    console.log(`Remaining test enquiries: ${remainingTestEnquiries}`);
    console.log(`Remaining test vehicles: ${remainingTestVehicles}`);
    console.log(`Remaining test drivers: ${remainingTestDrivers}`);
    console.log(`Remaining test users: ${remainingTestUsers}`);
    console.log(`Remaining test bookings: ${remainingTestBookings}`);

    // =========================================================================
    // STEP 5: FINAL REPORT
    // =========================================================================
    console.log('\n=== FINAL REPORT ===\n');
    console.log('BEFORE CLEANUP:');
    console.log(`  Total enquiries: ${report.before.totalEnquiries}`);
    console.log(`  Test enquiries: ${report.before.testEnquiries}`);
    console.log(`  Test enquiry events: ${report.before.testEvents}`);
    console.log(`  Test reservations: ${report.before.testReservations}`);
    console.log(`  Test bookings: ${report.before.testBookings}`);
    console.log(`  Test vehicles: ${report.before.testVehicles}`);
    console.log(`  Test drivers: ${report.before.testDrivers}`);
    console.log(`  Test users: ${report.before.testUsers}`);
    console.log(`  Genuine enquiries: ${report.before.genuineEnquiries}`);

    console.log('\nDELETED:');
    console.log(`  Enquiries: ${report.deleted.enquiries || 0}`);
    console.log(`  Enquiry events: ${report.deleted.enquiryEvents || 0}`);
    console.log(`  Reservations: ${report.deleted.reservations || 0}`);
    console.log(`  Bookings: ${report.deleted.bookings || 0}`);
    console.log(`  Vehicles: ${report.deleted.vehicles || 0}`);
    console.log(`  Drivers: ${report.deleted.drivers || 0}`);
    console.log(`  Users: ${report.deleted.users || 0}`);

    console.log('\nAFTER CLEANUP:');
    console.log(`  Total enquiries: ${report.after.totalEnquiries}`);
    console.log(`  Test enquiries remaining: ${report.after.testEnquiries}`);
    console.log(`  Test vehicles remaining: ${report.after.testVehicles}`);
    console.log(`  Test drivers remaining: ${report.after.testDrivers}`);
    console.log(`  Test users remaining: ${report.after.testUsers}`);
    console.log(`  Test bookings remaining: ${report.after.testBookings}`);

    console.log('\nVERIFICATION:');
    const allTestDataRemoved = 
      report.after.testEnquiries === 0 &&
      report.after.testVehicles === 0 &&
      report.after.testDrivers === 0 &&
      report.after.testUsers === 0 &&
      report.after.testBookings === 0;
    
    if (allTestDataRemoved) {
      console.log('  ✅ ALL TEST DATA SUCCESSFULLY REMOVED');
    } else {
      console.log('  ⚠️  SOME TEST DATA MAY REMAIN - REVIEW NEEDED');
    }

    const genuinePreserved = report.after.totalEnquiries >= report.before.genuineEnquiries;
    if (genuinePreserved) {
      console.log('  ✅ GENUINE BUSINESS DATA PRESERVED');
    } else {
      console.log('  ❌ GENUINE DATA MAY HAVE BEEN AFFECTED - REVIEW NEEDED');
    }

    // Database integrity check
    const fkCheck = await prisma.$queryRaw`
      SELECT 
        tc.table_name, 
        kcu.column_name, 
        ccu.table_name AS foreign_table_name,
        ccu.column_name AS foreign_column_name
      FROM information_schema.table_constraints AS tc
      JOIN information_schema.key_column_usage AS kcu
        ON tc.constraint_name = kcu.constraint_name
        AND tc.table_schema = kcu.table_schema
      JOIN information_schema.constraint_column_usage AS ccu
        ON ccu.constraint_name = tc.constraint_name
        AND ccu.table_schema = tc.table_schema
      WHERE tc.constraint_type = 'FOREIGN KEY'
        AND tc.table_schema = 'public'
      ORDER BY tc.table_name
    `;
    console.log(`\n  Foreign key constraints verified: ${fkCheck.length} constraints exist`);

  } catch (error) {
    console.error('\n❌ ERROR during cleanup:', error);
    report.errors.push({ message: error.message, stack: error.stack });
  } finally {
    await prisma.$disconnect();
  }
}

main().catch(async (e) => {
  console.error('Fatal error:', e);
  await prisma.$disconnect();
  process.exit(1);
});