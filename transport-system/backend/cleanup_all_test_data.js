/**
 * COMPREHENSIVE TEST DATA CLEANUP SCRIPT - Extended
 * 
 * Removes ALL synthetic test bookings and related records including:
 * - P7-BK-* bookings (phase7 test bookings)
 * - T-RES-* bookings (reservation test bookings)
 * - P7-* trips, vehicle hires, drivers, vehicles
 * - Related financial transactions, invoices, payments
 * - Related drivers, vehicles, owners
 * 
 * While strictly preserving:
 * - BTB-2026-00656 (real user booking)
 * - Any real BTB-* / BTBT-* records
 * - Real users/clients like 'rahul treasury'
 * 
 * Run with: node cleanup_all_test_data.js --dry-run   (to preview)
 * Run with: node cleanup_all_test_data.js --apply    (to execute cleanup)
 */

const { PrismaClient } = require('@prisma/client');

const prisma = new PrismaClient();
const DRY_RUN = process.argv.includes('--dry-run');
const APPLY = process.argv.includes('--apply');

if (!DRY_RUN && !APPLY) {
  console.log('Usage: node cleanup_all_test_data.js --dry-run  (to preview changes)');
  console.log('       node cleanup_all_test_data.js --apply    (to execute cleanup)');
  process.exit(1);
}

async function main() {
  console.log(`=== COMPREHENSIVE TEST DATA CLEANUP ${DRY_RUN ? 'DRY-RUN' : 'APPLY'} ===\n`);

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

    // Test patterns to identify synthetic data
    const TEST_PATTERNS = {
      bookingNumbers: ['P7-', 'T-RES-B-'],
      tripNumbers: ['P7-', 'T-RES-'],
      vehicleNumbers: ['BR42BL6362', 'BR65AN6798'],
      driverNames: ['P7', 'P7 '],
      ownerNames: ['P7 Owner'],
      clientNames: ['P7 Customer', 'Reservation Test'],
      locations: ['Test Pickup', 'Test Drop'],
      descriptions: ['Reservation test'],
    };

    // Find test bookings
    const testBookings = await prisma.booking.findMany({
      where: {
        OR: [
          { booking_number: { startsWith: 'P7-' } },
          { booking_number: { startsWith: 'T-RES-B-' } },
          { pickup_location: 'Test Pickup' },
          { drop_location: 'Test Drop' },
          { goods_description: { contains: 'Reservation test', mode: 'insensitive' } },
        ]
      },
      select: { 
        booking_id: true, 
        booking_number: true,
        pickup_city: true, 
        drop_city: true, 
        goods_description: true,
        status: true,
        client_id: true,
        user_id: true
      }
    });
    const testBookingIds = testBookings.map(b => b.booking_id);
    console.log(`  Test bookings (P7-/T-RES-B-): ${testBookingIds.length}`);
    testBookings.forEach(b => console.log(`    - ${b.booking_number} (ID: ${b.booking_id})`));

    // Find trips linked to test bookings OR with test trip numbers
    const testTrips = await prisma.trip.findMany({
      where: {
        OR: [
          { booking_id: { in: testBookingIds } },
          { trip_number: { startsWith: 'P7-' } },
          { trip_number: { startsWith: 'T-RES-' } },
        ]
      },
      select: {
        trip_id: true,
        trip_number: true,
        booking_id: true,
        driver_id: true,
        vehicle_id: true,
        client_id: true,
        transport_owner_id: true,
      }
    });
    const testTripIds = testTrips.map(t => t.trip_id);
    console.log(`  Test trips (P7-/T-RES-): ${testTripIds.length}`);
    testTrips.forEach(t => console.log(`    - ${t.trip_number} (ID: ${t.trip_id})`));

    // Find vehicle hires linked to test trips
    const testVehicleHires = await prisma.vehicleHire.findMany({
      where: {
        OR: [
          { trip_id: { in: testTripIds } },
        ]
      },
      select: {
        hire_id: true,
        trip_id: true,
        vehicle_id: true,
        driver_id: true,
        vendor_id: true,
      }
    });
    const testVehicleHireIds = testVehicleHires.map(v => v.hire_id);
    console.log(`  Test vehicle hires: ${testVehicleHireIds.length}`);

    // Find financial transactions linked to test bookings/trips
    const testFinancialTransactions = await prisma.financialTransaction.findMany({
      where: {
        OR: [
          { booking_id: { in: testBookingIds } },
          { trip_id: { in: testTripIds } },
          { voucher_number: { startsWith: 'P7' } },
        ]
      },
      select: { transaction_id: true, voucher_number: true, booking_id: true, trip_id: true }
    });
    const testTransactionIds = testFinancialTransactions.map(t => t.transaction_id);
    console.log(`  Test financial transactions: ${testTransactionIds.length}`);

    // Find invoices linked to test bookings
    const testInvoices = await prisma.invoice.findMany({
      where: {
        OR: [
          { booking_id: { in: testBookingIds } },
          { invoice_number: { startsWith: 'P7' } },
          { invoice_number: { startsWith: 'T-RES' } },
        ]
      },
      select: { invoice_id: true, invoice_number: true, booking_id: true }
    });
    const testInvoiceIds = testInvoices.map(i => i.invoice_id);
    console.log(`  Test invoices: ${testInvoiceIds.length}`);

    // Find trip payments linked to test trips
    const testTripPayments = await prisma.tripPayment.findMany({
      where: { trip_id: { in: testTripIds } },
      select: { payment_id: true, trip_id: true }
    });
    console.log(`  Test trip payments: ${testTripPayments.length}`);

    // Find trip advances linked to test trips
    const testTripAdvances = await prisma.tripAdvance.findMany({
      where: { trip_id: { in: testTripIds } },
      select: { advance_id: true, trip_id: true }
    });
    console.log(`  Test trip advances: ${testTripAdvances.length}`);

    // Find trip settlements linked to test trips
    const testTripSettlements = await prisma.tripSettlement.findMany({
      where: { trip_id: { in: testTripIds } },
      select: { settlement_id: true, trip_id: true }
    });
    console.log(`  Test trip settlements: ${testTripSettlements.length}`);

    // Find trip financial records linked to test bookings
    const testTripFinancials = await prisma.tripFinancial.findMany({
      where: { booking_id: { in: testBookingIds } },
      select: { trip_financial_id: true, booking_id: true }
    });
    console.log(`  Test trip financials: ${testTripFinancials.length}`);

    // Find commission records linked to test bookings/trips
    const testCommissionRecords = await prisma.commissionRecord.findMany({
      where: {
        booking_id: { in: testBookingIds }
      },
      select: { commission_id: true, booking_id: true }
    });
    console.log(`  Test commission records: ${testCommissionRecords.length}`);

    // Find test drivers
    const testDrivers = await prisma.driver.findMany({
      where: {
        OR: [
          { driver_name: { startsWith: 'P7' } },
          { driver_name: { contains: 'Reservation Test Driver', mode: 'insensitive' } },
        ]
      },
      select: { driver_id: true, driver_name: true, user_id: true }
    });
    const testDriverIds = testDrivers.map(d => d.driver_id);
    console.log(`  Test drivers: ${testDriverIds.length}`);
    testDrivers.forEach(d => console.log(`    - ${d.driver_name} (ID: ${d.driver_id})`));

    // Find test vehicles
    const testVehicles = await prisma.transportVehicle.findMany({
      where: {
        OR: [
          { vehicle_number: { in: ['BR42BL6362', 'BR65AN6798'] } },
          { vehicle_number: { startsWith: 'P7' } },
          { vehicle_number: { startsWith: 'T-RES' } },
        ]
      },
      select: { vehicle_id: true, vehicle_number: true }
    });
    const testVehicleIds = testVehicles.map(v => v.vehicle_id);
    console.log(`  Test vehicles: ${testVehicleIds.length}`);
    testVehicles.forEach(v => console.log(`    - ${v.vehicle_number} (ID: ${v.vehicle_id})`));

    // Find test transport owners
    const testOwners = await prisma.vehicleOwner.findMany({
      where: { owner_name: { startsWith: 'P7 Owner' } },
      select: { owner_id: true, owner_name: true }
    });
    const testOwnerIds = testOwners.map(o => o.owner_id);
    console.log(`  Test transport owners: ${testOwnerIds.length}`);
    testOwners.forEach(o => console.log(`    - ${o.owner_name} (ID: ${o.owner_id})`));

    // Find test clients
    const testClients = await prisma.client.findMany({
      where: {
        OR: [
          { company_name: { startsWith: 'P7 Customer' } },
          { company_name: { contains: 'Reservation Test', mode: 'insensitive' } },
          { contact_person: { contains: 'Reservation Test', mode: 'insensitive' } },
        ]
      },
      select: { client_id: true, company_name: true, contact_person: true }
    });
    const testClientIds = testClients.map(c => c.client_id);
    console.log(`  Test clients: ${testClientIds.length}`);
    testClients.forEach(c => console.log(`    - ${c.company_name || c.contact_person} (ID: ${c.client_id})`));

    // Find test users
    const testUsers = await prisma.user.findMany({
      where: {
        OR: [
          { email: { contains: 'example.invalid', mode: 'insensitive' } },
          { first_name: { contains: 'Reservation Test', mode: 'insensitive' } },
        ]
      },
      select: { user_id: true, email: true, first_name: true, last_name: true }
    });
    const testUserIds = testUsers.map(u => u.user_id);
    console.log(`  Test users: ${testUserIds.length}`);
    testUsers.forEach(u => console.log(`    - ${u.email} (ID: ${u.user_id})`));

    // Check for real data to preserve
    const genuineBookings = await prisma.booking.findMany({
      where: {
        archived_at: null,
        NOT: {
          OR: [
            { booking_number: { startsWith: 'P7-' } },
            { booking_number: { startsWith: 'T-RES-B-' } },
            { pickup_location: 'Test Pickup' },
            { drop_location: 'Test Drop' },
            { goods_description: { contains: 'Reservation test', mode: 'insensitive' } },
          ]
        }
      },
      select: { booking_id: true, booking_number: true, pickup_city: true, drop_city: true, status: true }
    });
    console.log(`\n  Genuine bookings to preserve: ${genuineBookings.length}`);
    genuineBookings.forEach(b => console.log(`    - ${b.booking_number} (ID: ${b.booking_id})`));

    // =========================================================================
    // STEP 2: DRY-RUN REPORT
    // =========================================================================
    if (DRY_RUN) {
      console.log('\n=== DRY-RUN SUMMARY ===');
      console.log('The following WILL BE DELETED:');
      console.log(`  - ${testBookingIds.length} test bookings`);
      console.log(`  - ${testTripIds.length} test trips`);
      console.log(`  - ${testVehicleHireIds.length} test vehicle hires`);
      console.log(`  - ${testTransactionIds.length} test financial transactions`);
      console.log(`  - ${testInvoiceIds.length} test invoices`);
      console.log(`  - ${testTripPayments.length} test trip payments`);
      console.log(`  - ${testTripAdvances.length} test trip advances`);
      console.log(`  - ${testTripSettlements.length} test trip settlements`);
      console.log(`  - ${testTripFinancials.length} test trip financials`);
      console.log(`  - ${testCommissionRecords.length} test commission records`);
      console.log(`  - ${testDriverIds.length} test drivers`);
      console.log(`  - ${testVehicleIds.length} test vehicles`);
      console.log(`  - ${testOwnerIds.length} test transport owners`);
      console.log(`  - ${testClientIds.length} test clients`);
      console.log(`  - ${testUserIds.length} test users`);
      console.log('\nThe following WILL BE PRESERVED:');
      console.log(`  - ${genuineBookings.length} genuine bookings`);
      console.log('  - All genuine quotations, bookings, trips, financials, drivers, vehicles, users');
      console.log('\nRun with --apply to execute cleanup.');
      return;
    }

    // =========================================================================
    // STEP 3: EXECUTE CLEANUP (in correct FK order)
    // =========================================================================
    console.log('\n=== EXECUTING CLEANUP ===\n');

    // 3a. Delete financial transactions first
    if (testTransactionIds.length > 0) {
      console.log('Deleting test financial transactions...');
      const result = await prisma.financialTransaction.deleteMany({
        where: { transaction_id: { in: testTransactionIds } }
      });
      report.deleted.financialTransactions = result.count;
      console.log(`  Deleted: ${result.count}`);
    }

    // 3b. Delete invoices
    if (testInvoiceIds.length > 0) {
      console.log('Deleting test invoices...');
      const result = await prisma.invoice.deleteMany({
        where: { invoice_id: { in: testInvoiceIds } }
      });
      report.deleted.invoices = result.count;
      console.log(`  Deleted: ${result.count}`);
    }

    // 3c. Delete trip payments
    if (testTripPayments.length > 0) {
      console.log('Deleting test trip payments...');
      const result = await prisma.tripPayment.deleteMany({
        where: { trip_id: { in: testTripIds } }
      });
      report.deleted.tripPayments = result.count;
      console.log(`  Deleted: ${result.count}`);
    }

    // 3d. Delete trip advances
    if (testTripAdvances.length > 0) {
      console.log('Deleting test trip advances...');
      const result = await prisma.tripAdvance.deleteMany({
        where: { trip_id: { in: testTripIds } }
      });
      report.deleted.tripAdvances = result.count;
      console.log(`  Deleted: ${result.count}`);
    }

    // 3e. Delete trip settlements
    if (testTripSettlements.length > 0) {
      console.log('Deleting test trip settlements...');
      const result = await prisma.tripSettlement.deleteMany({
        where: { trip_id: { in: testTripIds } }
      });
      report.deleted.tripSettlements = result.count;
      console.log(`  Deleted: ${result.count}`);
    }

    // 3f. Delete trip financials
    if (testTripFinancials.length > 0) {
      console.log('Deleting test trip financials...');
      const result = await prisma.tripFinancial.deleteMany({
        where: { trip_financial_id: { in: testTripFinancials.map(t => t.trip_financial_id) } }
      });
      report.deleted.tripFinancials = result.count;
      console.log(`  Deleted: ${result.count}`);
    }

    // 3g. Delete commission records
    if (testCommissionRecords.length > 0) {
      console.log('Deleting test commission records...');
      const result = await prisma.commissionRecord.deleteMany({
        where: { commission_id: { in: testCommissionRecords.map(c => c.commission_id) } }
      });
      report.deleted.commissionRecords = result.count;
      console.log(`  Deleted: ${result.count}`);
    }

    // 3h. Delete vehicle hires
    if (testVehicleHireIds.length > 0) {
      console.log('Deleting test vehicle hires...');
      const result = await prisma.vehicleHire.deleteMany({
        where: { hire_id: { in: testVehicleHireIds } }
      });
      report.deleted.vehicleHires = result.count;
      console.log(`  Deleted: ${result.count}`);
    }

    // 3i. Delete trips
    if (testTripIds.length > 0) {
      console.log('Deleting test trips...');
      const result = await prisma.trip.deleteMany({
        where: { trip_id: { in: testTripIds } }
      });
      report.deleted.trips = result.count;
      console.log(`  Deleted: ${result.count}`);
    }

    // 3j. Delete bookings
    if (testBookingIds.length > 0) {
      console.log('Deleting test bookings...');
      // First delete dependent records
      await prisma.bookingAssignment.deleteMany({ where: { booking_id: { in: testBookingIds } } });
      await prisma.bookingEvent.deleteMany({ where: { booking_id: { in: testBookingIds } } });
      await prisma.delivery.deleteMany({ where: { booking_id: { in: testBookingIds } } });
      await prisma.booking_quotation_snapshots.deleteMany({ where: { booking_id: { in: testBookingIds } } });

      const result = await prisma.booking.deleteMany({
        where: { booking_id: { in: testBookingIds } }
      });
      report.deleted.bookings = result.count;
      console.log(`  Deleted: ${result.count}`);
    }

    // 3k. Delete drivers
    if (testDriverIds.length > 0) {
      console.log('Deleting test drivers...');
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

    // 3l. Delete vehicles
    if (testVehicleIds.length > 0) {
      console.log('Deleting test vehicles...');
      const result = await prisma.transportVehicle.deleteMany({
        where: { vehicle_id: { in: testVehicleIds } }
      });
      report.deleted.vehicles = result.count;
      console.log(`  Deleted: ${result.count}`);
    }

    // 3m. Delete transport owners
    if (testOwnerIds.length > 0) {
      console.log('Deleting test transport owners...');
      // First unassign vehicles from owners
      await prisma.transportVehicle.updateMany({
        where: { owner_id: { in: testOwnerIds } },
        data: { owner_id: null }
      });
      const result = await prisma.vehicleOwner.deleteMany({
        where: { owner_id: { in: testOwnerIds } }
      });
      report.deleted.transportOwners = result.count;
      console.log(`  Deleted: ${result.count}`);
    }

    // 3n. Delete clients
    if (testClientIds.length > 0) {
      console.log('Deleting test clients...');
      const result = await prisma.client.deleteMany({
        where: { client_id: { in: testClientIds } }
      });
      report.deleted.clients = result.count;
      console.log(`  Deleted: ${result.count}`);
    }

    // 3o. Delete users
    if (testUserIds.length > 0) {
      console.log('Deleting test users...');
      await prisma.otpVerification.deleteMany({ where: { user_id: { in: testUserIds } } });
      await prisma.passwordResetToken.deleteMany({ where: { user_id: { in: testUserIds } } });
      await prisma.partnerApplication.deleteMany({ where: { user_id: { in: testUserIds } } });

      const result = await prisma.user.deleteMany({
        where: { user_id: { in: testUserIds } }
      });
      report.deleted.users = result.count;
      console.log(`  Deleted: ${result.count}`);
    }

    // =========================================================================
    // STEP 4: VERIFY CLEANUP
    // =========================================================================
    console.log('\n=== VERIFICATION ===\n');

    const remainingTestBookings = await prisma.booking.count({
      where: {
        OR: [
          { booking_number: { startsWith: 'P7-' } },
          { booking_number: { startsWith: 'T-RES-B-' } },
          { pickup_location: 'Test Pickup' },
          { drop_location: 'Test Drop' },
          { goods_description: { contains: 'Reservation test', mode: 'insensitive' } },
        ]
      }
    });

    const remainingTestTrips = await prisma.trip.count({
      where: {
        OR: [
          { trip_number: { startsWith: 'P7-' } },
          { trip_number: { startsWith: 'T-RES-' } },
        ]
      }
    });

    const remainingTestVehicleHires = await prisma.vehicleHire.count({
      where: {
        trip_id: { in: testTripIds },
      }
    });

    const remainingTestFinancialTransactions = await prisma.financialTransaction.count({
      where: {
        OR: [
          { voucher_number: { startsWith: 'P7' } },
          { voucher_number: { startsWith: 'T-RES' } },
        ]
      }
    });

    const remainingTestDrivers = await prisma.driver.count({
      where: {
        OR: [
          { driver_name: { startsWith: 'P7' } },
          { driver_name: { contains: 'Reservation Test Driver', mode: 'insensitive' } },
        ]
      }
    });

    const remainingTestVehicles = await prisma.transportVehicle.count({
      where: {
        OR: [
          { vehicle_number: { in: ['BR42BL6362', 'BR65AN6798'] } },
          { vehicle_number: { startsWith: 'P7' } },
          { vehicle_number: { startsWith: 'T-RES' } },
        ]
      }
    });

    const remainingTestOwners = await prisma.vehicleOwner.count({
      where: { owner_name: { startsWith: 'P7 Owner' } }
    });

    const remainingTestClients = await prisma.client.count({
      where: {
        OR: [
          { company_name: { startsWith: 'P7 Customer' } },
          { company_name: { contains: 'Reservation Test', mode: 'insensitive' } },
          { contact_person: { contains: 'Reservation Test', mode: 'insensitive' } },
        ]
      }
    });

    const remainingTestUsers = await prisma.user.count({
      where: {
        OR: [
          { email: { contains: 'example.invalid', mode: 'insensitive' } },
          { first_name: { contains: 'Reservation Test', mode: 'insensitive' } },
        ]
      }
    });

    // Verify genuine data preserved
    const btb656 = await prisma.booking.findUnique({
      where: { booking_number: 'BTB-2026-00656' },
      select: { booking_id: true, booking_number: true, pickup_city: true, drop_city: true, status: true }
    });

    const genuineBookingsAfter = await prisma.booking.findMany({
      where: {
        archived_at: null,
        NOT: {
          OR: [
            { booking_number: { startsWith: 'P7-' } },
            { booking_number: { startsWith: 'T-RES-B-' } },
            { pickup_location: 'Test Pickup' },
            { drop_location: 'Test Drop' },
            { goods_description: { contains: 'Reservation test', mode: 'insensitive' } },
          ]
        }
      },
      select: { booking_id: true, booking_number: true, pickup_city: true, drop_city: true, status: true }
    });

    console.log(`Remaining test bookings: ${remainingTestBookings}`);
    console.log(`Remaining test trips: ${remainingTestTrips}`);
    console.log(`Remaining test vehicle hires: ${remainingTestVehicleHires}`);
    console.log(`Remaining test financial transactions: ${remainingTestFinancialTransactions}`);
    console.log(`Remaining test drivers: ${remainingTestDrivers}`);
    console.log(`Remaining test vehicles: ${remainingTestVehicles}`);
    console.log(`Remaining test transport owners: ${remainingTestOwners}`);
    console.log(`Remaining test clients: ${remainingTestClients}`);
    console.log(`Remaining test users: ${remainingTestUsers}`);
    console.log(`\nBTB-2026-00656 preserved: ${btb656 ? 'YES ✅' : 'NO ❌'}`);
    if (btb656) {
      console.log(`  Booking ID: ${btb656.booking_id}, Number: ${btb656.booking_number}, Route: ${btb656.pickup_city} → ${btb656.drop_city}, Status: ${btb656.status}`);
    }
    console.log(`Genuine bookings preserved: ${genuineBookingsAfter.length}`);
    genuineBookingsAfter.forEach(b => console.log(`    - ${b.booking_number} (ID: ${b.booking_id})`));

    // =========================================================================
    // STEP 5: FINAL REPORT
    // =========================================================================
    console.log('\n=== FINAL REPORT ===\n');
    console.log('DELETED:');
    console.log(`  Bookings: ${report.deleted.bookings || 0}`);
    console.log(`  Trips: ${report.deleted.trips || 0}`);
    console.log(`  Vehicle Hires: ${report.deleted.vehicleHires || 0}`);
    console.log(`  Financial Transactions: ${report.deleted.financialTransactions || 0}`);
    console.log(`  Invoices: ${report.deleted.invoices || 0}`);
    console.log(`  Drivers: ${report.deleted.drivers || 0}`);
    console.log(`  Vehicles: ${report.deleted.vehicles || 0}`);
    console.log(`  Transport Owners: ${report.deleted.transportOwners || 0}`);
    console.log(`  Users: ${report.deleted.users || 0}`);
    console.log(`  Clients: ${report.deleted.clients || 0}`);

    console.log('\nVERIFICATION:');
    const allTestDataRemoved = 
      remainingTestBookings === 0 &&
      remainingTestTrips === 0 &&
      remainingTestVehicleHires === 0 &&
      remainingTestFinancialTransactions === 0 &&
      remainingTestDrivers === 0 &&
      remainingTestVehicles === 0 &&
      remainingTestOwners === 0;
    
    if (allTestDataRemoved) {
      console.log('  ✅ ALL TEST DATA SUCCESSFULLY REMOVED');
    } else {
      console.log('  ⚠️  SOME TEST DATA MAY REMAIN - REVIEW NEEDED');
    }
    
    const genuinePreserved = btb656 && genuineBookingsAfter.length > 0;
    if (genuinePreserved) {
      console.log('  ✅ GENUINE BUSINESS DATA PRESERVED (BTB-2026-00656 intact)');
    } else {
      console.log('  ❌ GENUINE DATA MAY HAVE BEEN AFFECTED - REVIEW NEEDED');
    }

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

module.exports = { main };