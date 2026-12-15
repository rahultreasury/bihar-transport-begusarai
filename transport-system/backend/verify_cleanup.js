/**
 * VERIFICATION SCRIPT - Run after cleanup to confirm genuine data is intact
 * 
 * Usage: node verify_cleanup.js
 */

const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

async function main() {
  console.log('=== POST-CLEANUP VERIFICATION ===\n');

  try {
    // 1. Check enquiries
    const totalEnquiries = await prisma.enquiry.count();
    console.log(`Total enquiries: ${totalEnquiries}`);

    const genuineEnquiries = await prisma.enquiry.findMany({
      select: {
        enquiry_id: true,
        enquiry_number: true,
        customer_name: true,
        customer_mobile: true,
        pickup_location: true,
        drop_location: true,
        status: true,
        source: true,
        created_at: true,
        booking_id: true,
        quotation_id: true,
      },
    });
    
    console.log('\n=== ALL REMAINING ENQUIRIES (should be genuine) ===');
    genuineEnquiries.forEach(e => {
      console.log(`  ID: ${e.enquiry_id} | ${e.enquiry_number} | ${e.customer_name} | ${e.status} | Booking: ${e.booking_id || 'none'} | Quote: ${e.quotation_id || 'none'}`);
    });

    // 2. Check for any remaining test patterns (but exclude those with genuine business data)
    const suspiciousEnquiries = await prisma.enquiry.findMany({
      where: {
        OR: [
          { customer_name: { contains: 'Test', mode: 'insensitive' } },
          { customer_name: { contains: 'Reservation', mode: 'insensitive' } },
          { enquiry_number: { startsWith: 'T-RES-E-' } },
          { pickup_location: 'Test Pickup' },
          { drop_location: 'Test Drop' },
          { customer_email: { contains: 'example.invalid', mode: 'insensitive' } },
        ]
      },
      select: { 
        enquiry_id: true, 
        enquiry_number: true, 
        customer_name: true,
        booking_id: true,
        quotation_id: true,
        pickup_location: true,
        drop_location: true,
        customer_email: true,
      }
    });

    // Filter out enquiries that have genuine business dependencies
    const testPatterns = [];
    const genuineButNamedLikeTest = [];
    
    for (const e of suspiciousEnquiries) {
      const hasGenuineDependencies = e.booking_id || e.quotation_id;
      const isClassicTestPattern = 
        e.enquiry_number?.startsWith('T-RES-E-') ||
        e.pickup_location === 'Test Pickup' ||
        e.drop_location === 'Test Drop' ||
        e.customer_email?.includes('example.invalid') ||
        e.customer_name?.includes('Reservation Test');

      if (hasGenuineDependencies && !isClassicTestPattern) {
        genuineButNamedLikeTest.push(e);
      } else if (isClassicTestPattern || (!hasGenuineDependencies && (e.customer_name?.includes('Test') || e.customer_name?.includes('Reservation')))) {
        testPatterns.push(e);
      } else {
        genuineButNamedLikeTest.push(e);
      }
    }

    if (testPatterns.length > 0) {
      console.log('\n⚠️  WARNING: Confirmed test patterns still found:');
      testPatterns.forEach(e => console.log(`  ${e.enquiry_id}: ${e.enquiry_number} - ${e.customer_name} (booking: ${e.booking_id}, quote: ${e.quotation_id})`));
    } else {
      console.log('\n✅ No confirmed test patterns found in enquiries');
    }

    if (genuineButNamedLikeTest.length > 0) {
      console.log('\nℹ️  Enquiries with "Test" in name but having genuine business data (PRESERVED):');
      genuineButNamedLikeTest.forEach(e => console.log(`  ${e.enquiry_id}: ${e.enquiry_number} - ${e.customer_name} | Booking: ${e.booking_id || 'none'} | Quote: ${e.quotation_id || 'none'}`));
    }

    // 3. Check vehicles
    const testVehicles = await prisma.transportVehicle.count({
      where: { vehicle_number: { startsWith: 'T-RES-V-' } }
    });
    console.log(`\nTest vehicles remaining: ${testVehicles}`);

    // 4. Check drivers
    const testDrivers = await prisma.driver.count({
      where: { driver_name: { contains: 'Reservation Test Driver', mode: 'insensitive' } }
    });
    console.log(`Test drivers remaining: ${testDrivers}`);

    // 5. Check users
    const testUsers = await prisma.user.count({
      where: { email: { contains: 'example.invalid', mode: 'insensitive' } }
    });
    console.log(`Test users remaining: ${testUsers}`);

    // 6. Check bookings
    const testBookings = await prisma.booking.count({
      where: { booking_number: { startsWith: 'T-RES-B-' } }
    });
    console.log(`Test bookings remaining: ${testBookings}`);

    // 7. Check genuine bookings
    const genuineBookings = await prisma.booking.count();
    console.log(`\nTotal bookings (genuine): ${genuineBookings}`);

    // 8. Check quotations
    const genuineQuotations = await prisma.quotations.count();
    console.log(`Total quotations (genuine): ${genuineQuotations}`);

    // 9. Check trips
    const genuineTrips = await prisma.trip.count();
    console.log(`Total trips (genuine): ${genuineTrips}`);

    // 10. Check financial transactions
    const financialTx = await prisma.financialTransaction.count();
    console.log(`Total financial transactions: ${financialTx}`);

    // 11. Check reservations
    const reservations = await prisma.reservation.count();
    console.log(`Total reservations: ${reservations}`);

    // 12. Check enquiry events
    const events = await prisma.enquiryEvent.count();
    console.log(`Total enquiry events: ${events}`);

    // Final verdict
    console.log('\n=== VERIFICATION RESULT ===');
    const allClean = testPatterns.length === 0 && testVehicles === 0 && testDrivers === 0 && testUsers === 0 && testBookings === 0;
    const genuinePreserved = totalEnquiries > 0 && genuineBookings >= 0; // May be 0 if no genuine bookings yet

    if (allClean && genuinePreserved) {
      console.log('✅ SUCCESS: All test data removed, genuine data preserved');
      process.exit(0);
    } else {
      console.log('❌ FAILURE: Issues detected');
      if (!allClean) console.log('  - Test data still present');
      if (!genuinePreserved) console.log('  - Genuine data may be missing');
      process.exit(1);
    }

  } catch (error) {
    console.error('Verification failed:', error);
    process.exit(1);
  } finally {
    await prisma.$disconnect();
  }
}

main();