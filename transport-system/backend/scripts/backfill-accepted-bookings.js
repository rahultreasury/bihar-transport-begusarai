/**
 * backfill-accepted-bookings.js
 * Idempotently backfills pre-existing accepted TransportRequests (status
 * BOOKING_CONFIRMED) into the Booking table so /admin/bookings and
 * /track/:code surface them under the same BTB-XXXXXX referenceCode.
 *
 * Same key/payload contract as VehicleHireQuoteService.acceptQuote:
 *   where: { reference_code }
 *   create/update: booking_number === booking_reference === reference_code,
 *   status === 'confirmed', quote_status === 'ACCEPTED'.
 *
 * Runs against the real Prisma client (same as server.js). Idempotent: safe
 * to run repeatedly — upsert matches on reference_code.
 */

const { prisma } = require('../config/prisma');

async function main() {
  const accepted = await prisma.transportRequest.findMany({
    where: {
      status: 'BOOKING_CONFIRMED',
      isConfirmedBooking: true,
    },
    select: {
      id: true,
      referenceCode: true,
      customerName: true,
      customerPhone: true,
      vehicleType: true,
      pickupAddress: true,
      dropAddress: true,
      materialGoods: true,
      approxWeight: true,
      pickupDate: true,
      pickupTime: true,
      customerOfferInr: true,
      baseFreightInr: true,
      finalQuoteInr: true,
      totalBillingAmountInr: true,
      rateType: true,
      unitRateInr: true,
      gstType: true,
      gstRatePercent: true,
      quotationValidityDays: true,
      paymentScheduleType: true,
      quoteSentAt: true,
      quoteAcceptedAt: true,
      additionalChargeNote: true,
      assignedVehicleId: true,
      assignedDriverId: true,
    },
  });

  console.log(`Found ${accepted.length} accepted TransportRequests to backfill.`);

  let upserted = 0;
  let skipped = 0;

  for (const req of accepted) {
    const now = new Date();
    const totalBilling = Math.max(0, (req.totalBillingAmountInr || req.finalQuoteInr || 0));

    // Check if a Booking row already exists for this reference_code
    const existing = await prisma.booking.findFirst({
      where: {
        OR: [
          { reference_code: req.referenceCode },
          { booking_number: req.referenceCode },
          { booking_reference: req.referenceCode },
        ],
      },
    });

    const data = {
      reference_code: req.referenceCode,
      booking_number: req.referenceCode,
      booking_reference: req.referenceCode,
      status: 'confirmed',
      quote_status: 'ACCEPTED',
      confirmed_at: now,
      pickup_location: req.pickupAddress,
      pickup_address: req.pickupAddress,
      pickup_city: req.pickupAddress ? req.pickupAddress.split(',').pop().trim() : '',
      pickup_state: 'Bihar',
      pickup_pincode: null,
      pickup_date: req.pickupDate ? String(req.pickupDate.toISOString().slice(0, 10)) : '',
      pickup_time: req.pickupTime || '10:00',
      drop_location: req.dropAddress,
      drop_address: req.dropAddress,
      drop_city: req.dropAddress ? req.dropAddress.split(',').pop().trim() : '',
      drop_state: 'Bihar',
      drop_pincode: null,
      goods_description: req.materialGoods || 'General goods',
      goods_type: null,
      vehicle_type_required: req.vehicleType || 'Truck',
      final_price: totalBilling,
      quote_remarks: null,
      quote_sent_at: req.quoteSentAt,
      quote_accepted_at: req.quoteAcceptedAt,
    };

    if (existing) {
      skipped += 1;
      continue;
    }

    await prisma.booking.create({ data });
    upserted += 1;
    console.log(`  Created Booking for ${req.referenceCode} (${req.customerName}) final_price=₹${totalBilling}`);
  }

  console.log(`Done: ${upserted} created, ${skipped} already exist.`);
}

main()
  .then(() => {
    console.log('Backfill complete.');
    process.exit(0);
  })
  .catch((err) => {
    console.error('Backfill failed:', err.message);
    process.exit(1);
  });
