/**
 * purge-ai-test-data.js
 * ---------------------------------------------------------------------------
 * Transactional cleanup of AI-generated / synthetic test records from the
 * enquiry & booking surfaces, preserving every genuine record.
 *
 * HARD PRESERVATION GUARD (wins over every dummy rule):
 *   - any record whose phone ends in 9709907415 (Rahul raj — BTB-567928,
 *     BTB-903658, legacy enquiry 2024)
 *   - booking BTB-2026-00656 (real user booking, client-linked)
 *
 * DUMMY RULES (aligned with scripts/cleanup-classifier.js, extended to the
 * reference_code column):
 *   - codes matching ^(TB-QT-|TB-TL-|T-RES-|P7-|P3-|P4-|P9-|REV-|PH7-)
 *   - names matching Phase B / Test Party / Aasan OPD / Test User / Dummy /
 *     Sample / Reservation Test Customer
 *   - phone ending 9798203741
 *   - bookings with pickup "Test Pickup" or goods "Reservation test"
 *
 * Scope: transport_requests (+ timeline events, cascade), enquiries (+ events
 * + quotations), bookings (+ their trips/financials/invoices/deliveries/etc.
 * children). Users/clients/drivers/vehicles are intentionally NOT touched.
 *
 * Usage:
 *   node scripts/purge-ai-test-data.js --dry-run   (preview, no writes)
 *   node scripts/purge-ai-test-data.js --apply     (execute in one transaction)
 */

require('dotenv').config();
const { PrismaClient } = require('@prisma/client');

const prisma = new PrismaClient();
const DRY_RUN = process.argv.includes('--dry-run');
const APPLY = process.argv.includes('--apply');

const PRESERVE_PHONE_SUFFIX = '9709907415';
const DUMMY_PHONE_SUFFIX = '9798203741';
const PRESERVE_BOOKING_NUMBERS = new Set(['BTB-2026-00656']);

const TEST_NUMBER_RE = /^(TB-QT-|TB-TL-|T-RES-|P[3479]-|REV-|PH7-|BTBT-P[3479]-)/i;
const TEST_NAME_RE =
  /^(Reservation Test|Phase B Test Party$|Aasan OPD$|Test (Customer|User|Party|No License)$)|Phase B|Test Party|Aasan OPD|Test User|Reservation Test Customer|Dummy|Sample/i;

function digits(v) {
  return String(v || '').replace(/\D/g, '');
}
function isPreservedPhone(phone) {
  return digits(phone).endsWith(PRESERVE_PHONE_SUFFIX);
}
function isDummyCode(v) {
  return TEST_NUMBER_RE.test(String(v || ''));
}
function isDummyName(v) {
  return TEST_NAME_RE.test(String(v || ''));
}
function isDummyPhone(phone) {
  return digits(phone).endsWith(DUMMY_PHONE_SUFFIX);
}

function classifyEnquiry(e) {
  if (isPreservedPhone(e.customer_mobile)) return false;
  return (
    isDummyCode(e.enquiry_number) ||
    isDummyCode(e.reference_code) ||
    isDummyName(e.customer_name) ||
    isDummyPhone(e.customer_mobile)
  );
}

function classifyBooking(b, preservedEnquiryIds) {
  if (PRESERVE_BOOKING_NUMBERS.has(b.booking_number)) return false;
  if (b.enquiry_id != null && preservedEnquiryIds.has(b.enquiry_id)) return false;
  return (
    isDummyCode(b.booking_number) ||
    isDummyCode(b.reference_code) ||
    isDummyCode(b.booking_reference) ||
    /test/i.test(String(b.pickup_location || '')) ||
    /reservation test/i.test(String(b.goods_description || ''))
  );
}

function classifyTransportRequest(r) {
  if (isPreservedPhone(r.customerPhone)) return false;
  return (
    isDummyCode(r.referenceCode) ||
    isDummyName(r.customerName) ||
    isDummyPhone(r.customerPhone)
  );
}

async function main() {
  if (!DRY_RUN && !APPLY) {
    console.log('Usage: node scripts/purge-ai-test-data.js --dry-run | --apply');
    process.exit(1);
  }

  const enquiries = await prisma.enquiry.findMany({
    select: {
      enquiry_id: true, enquiry_number: true, reference_code: true,
      customer_name: true, customer_mobile: true, booking_id: true,
    },
  });
  const dummyEnquiries = enquiries.filter(classifyEnquiry);
  const preservedEnquiries = enquiries.filter((e) => !classifyEnquiry(e));
  const dummyEnquiryIds = dummyEnquiries.map((e) => e.enquiry_id);
  const preservedEnquiryIds = new Set(preservedEnquiries.map((e) => e.enquiry_id));

  const bookings = await prisma.booking.findMany({
    select: {
      booking_id: true, booking_number: true, reference_code: true,
      booking_reference: true, enquiry_id: true, pickup_location: true,
      goods_description: true,
    },
  });
  const dummyBookings = bookings.filter((b) => classifyBooking(b, preservedEnquiryIds));
  const preservedBookings = bookings.filter((b) => !classifyBooking(b, preservedEnquiryIds));
  const dummyBookingIds = dummyBookings.map((b) => b.booking_id);

  const transportRequests = await prisma.transportRequest.findMany({
    select: { id: true, referenceCode: true, customerName: true, customerPhone: true },
  });
  const dummyTRs = transportRequests.filter(classifyTransportRequest);
  const preservedTRs = transportRequests.filter((r) => !classifyTransportRequest(r));

  console.log(`=== PURGE AI TEST DATA (${DRY_RUN ? 'DRY-RUN' : 'APPLY'}) ===`);
  console.log(`enquiries:          ${enquiries.length} total, ${dummyEnquiries.length} dummy, ${preservedEnquiries.length} preserved`);
  preservedEnquiries.forEach((e) => console.log(`  PRESERVE enquiry ${e.enquiry_id} ${e.enquiry_number} ${e.customer_name} ${e.customer_mobile}`));
  console.log(`bookings:           ${bookings.length} total, ${dummyBookings.length} dummy, ${preservedBookings.length} preserved`);
  preservedBookings.forEach((b) => console.log(`  PRESERVE booking ${b.booking_id} ${b.booking_number}`));
  console.log(`transport_requests: ${transportRequests.length} total, ${dummyTRs.length} dummy, ${preservedTRs.length} preserved`);
  preservedTRs.forEach((r) => console.log(`  PRESERVE transport_request ${r.referenceCode} ${r.customerName} ${r.customerPhone}`));
  dummyTRs.forEach((r) => console.log(`  DELETE transport_request ${r.referenceCode} ${r.customerName}`));

  // Child-row counts for dummy bookings/enquiries (preview + FK safety).
  const childCounts = {};
  const countWhere = async (label, fn) => {
    try { childCounts[label] = await fn(); } catch (err) { childCounts[label] = `ERR ${err.message}`; }
  };
  if (dummyBookingIds.length) {
    await countWhere('trips(dummy bookings)', () => prisma.trip.count({ where: { booking_id: { in: dummyBookingIds } } }));
    await countWhere('bookingEvents', () => prisma.bookingEvent.count({ where: { booking_id: { in: dummyBookingIds } } }));
    await countWhere('deliveries', () => prisma.delivery.count({ where: { booking_id: { in: dummyBookingIds } } }));
    await countWhere('invoices', () => prisma.invoice.count({ where: { booking_id: { in: dummyBookingIds } } }));
    await countWhere('tripFinancials', () => prisma.tripFinancial.count({ where: { booking_id: { in: dummyBookingIds } } }));
    await countWhere('financialTransactions', () => prisma.financialTransaction.count({ where: { booking_id: { in: dummyBookingIds } } }));
    await countWhere('commissionRecords', () => prisma.commissionRecord.count({ where: { booking_id: { in: dummyBookingIds } } }));
    await countWhere('bookingAssignments', () => prisma.bookingAssignment.count({ where: { booking_id: { in: dummyBookingIds } } }));
    await countWhere('reservations', () => prisma.reservation.count({ where: { booking_id: { in: dummyBookingIds } } }));
  }
  if (dummyEnquiryIds.length) {
    await countWhere('enquiryEvents', () => prisma.enquiryEvent.count({ where: { enquiry_id: { in: dummyEnquiryIds } } }));
    await countWhere('quotations', () => prisma.quotations.count({ where: { enquiry_id: { in: dummyEnquiryIds } } }));
    await countWhere('reservations(enq)', () => prisma.reservation.count({ where: { enquiry_id: { in: dummyEnquiryIds } } }));
    await countWhere('trips(enq)', () => prisma.trip.count({ where: { enquiry_id: { in: dummyEnquiryIds } } }));
  }
  console.log('child rows (dummy scope):', JSON.stringify(childCounts));

  // Hard assertion: preserved set must include the known-real records.
  const btb567928 = preservedTRs.some((r) => r.referenceCode === 'BTB-567928');
  if (!btb567928) throw new Error('ABORT: BTB-567928 not in preserved set — refusing to run.');
  if (!preservedBookings.some((b) => PRESERVE_BOOKING_NUMBERS.has(b.booking_number))) {
    throw new Error('ABORT: BTB-2026-00656 not in preserved set — refusing to run.');
  }

  if (DRY_RUN) {
    console.log('\nDRY-RUN only — nothing deleted. Re-run with --apply to execute.');
    await prisma.$disconnect();
    return;
  }

  const deleted = {};
  await prisma.$transaction(async (tx) => {
    const del = async (label, fn) => {
      try {
        const res = await fn();
        deleted[label] = res.count;
        console.log(`  deleted ${label}: ${res.count}`);
      } catch (err) {
        console.log(`  SKIP ${label}: ${err.message}`);
        deleted[label] = `skipped (${err.message})`;
      }
    };

    // Trips linked to dummy bookings/enquiries: delete trip children first.
    let dummyTripIds = [];
    if (dummyBookingIds.length || dummyEnquiryIds.length) {
      const trips = await tx.trip.findMany({
        where: {
          OR: [
            ...(dummyBookingIds.length ? [{ booking_id: { in: dummyBookingIds } }] : []),
            ...(dummyEnquiryIds.length ? [{ enquiry_id: { in: dummyEnquiryIds } }] : []),
          ],
        },
        select: { trip_id: true },
      });
      dummyTripIds = trips.map((t) => t.trip_id);
    }
    if (dummyTripIds.length) {
      const byTrip = [
        ['financialTransaction(trip)', () => tx.financialTransaction.deleteMany({ where: { trip_id: { in: dummyTripIds } } })],
        ['tripAdvance', () => tx.tripAdvance.deleteMany({ where: { trip_id: { in: dummyTripIds } } })],
        ['tripSettlement', () => tx.tripSettlement.deleteMany({ where: { trip_id: { in: dummyTripIds } } })],
        ['tripPayment', () => tx.tripPayment.deleteMany({ where: { trip_id: { in: dummyTripIds } } })],
        ['tripTimeline', () => tx.tripTimeline.deleteMany({ where: { trip_id: { in: dummyTripIds } } })],
        ['tripDocument', () => tx.tripDocument.deleteMany({ where: { trip_id: { in: dummyTripIds } } })],
        ['tripExpense', () => tx.tripExpense.deleteMany({ where: { trip_id: { in: dummyTripIds } } })],
        ['vehicleHire', () => tx.vehicleHire.deleteMany({ where: { trip_id: { in: dummyTripIds } } })],
        ['tripFinancial(trip)', () => tx.tripFinancial.deleteMany({ where: { trip_id: { in: dummyTripIds } } })],
        ['trips', () => tx.trip.deleteMany({ where: { trip_id: { in: dummyTripIds } } })],
      ];
      for (const [label, fn] of byTrip) await del(label, fn);
    }

    if (dummyBookingIds.length) {
      await del('financialTransaction(booking)', () => tx.financialTransaction.deleteMany({ where: { booking_id: { in: dummyBookingIds } } }));
      await del('commissionRecord', () => tx.commissionRecord.deleteMany({ where: { booking_id: { in: dummyBookingIds } } }));
      await del('invoice', () => tx.invoice.deleteMany({ where: { booking_id: { in: dummyBookingIds } } }));
      await del('tripFinancial(booking)', () => tx.tripFinancial.deleteMany({ where: { booking_id: { in: dummyBookingIds } } }));
      await del('delivery', () => tx.delivery.deleteMany({ where: { booking_id: { in: dummyBookingIds } } }));
      await del('bookingAssignment', () => tx.bookingAssignment.deleteMany({ where: { booking_id: { in: dummyBookingIds } } }));
      await del('bookingEvent', () => tx.bookingEvent.deleteMany({ where: { booking_id: { in: dummyBookingIds } } }));
      await del('booking_quotation_snapshots', () => tx.booking_quotation_snapshots.deleteMany({ where: { booking_id: { in: dummyBookingIds } } }));
      await del('reservation(booking)', () => tx.reservation.deleteMany({ where: { booking_id: { in: dummyBookingIds } } }));
    }

    if (dummyEnquiryIds.length) {
      const dummyQuotations = await tx.quotations.findMany({
        where: { enquiry_id: { in: dummyEnquiryIds } },
        select: { quotation_id: true },
      }).catch(() => []);
      const dqIds = dummyQuotations.map((q) => q.quotation_id);
      if (dqIds.length) {
        await del('quotation_charges', () => tx.quotation_charges.deleteMany({ where: { quotation_id: { in: dqIds } } }));
        await del('quotation_milestones', () => tx.quotation_milestones.deleteMany({ where: { quotation_id: { in: dqIds } } }));
        await del('quotation_versions', () => tx.quotation_versions.deleteMany({ where: { quotation_id: { in: dqIds } } }));
        await del('booking_quotation_snapshots(quotation)', () => tx.booking_quotation_snapshots.deleteMany({ where: { quotation_id: { in: dqIds } } }));
        await del('quotations', () => tx.quotations.deleteMany({ where: { quotation_id: { in: dqIds } } }));
      }
      await del('enquiryEvent', () => tx.enquiryEvent.deleteMany({ where: { enquiry_id: { in: dummyEnquiryIds } } }));
      await del('reservation(enquiry)', () => tx.reservation.deleteMany({ where: { enquiry_id: { in: dummyEnquiryIds } } }));
      // Null booking link on preserved enquiries pointing at dummy bookings (defensive).
      if (dummyBookingIds.length) {
        await tx.enquiry.updateMany({
          where: { booking_id: { in: dummyBookingIds }, enquiry_id: { notIn: dummyEnquiryIds } },
          data: { booking_id: null },
        });
      }
      await del('enquiries', () => tx.enquiry.deleteMany({ where: { enquiry_id: { in: dummyEnquiryIds } } }));
    }

    if (dummyBookingIds.length) {
      await del('bookings', () => tx.booking.deleteMany({ where: { booking_id: { in: dummyBookingIds } } }));
    }

    if (dummyTRs.length) {
      await del('transport_requests', () =>
        tx.transportRequest.deleteMany({ where: { id: { in: dummyTRs.map((r) => r.id) } } })
      );
    }
  }, { maxWait: 30000, timeout: 180000 });

  // Verification
  const afterTR = await prisma.transportRequest.findMany({ select: { referenceCode: true, customerPhone: true } });
  const afterEnq = await prisma.enquiry.count();
  const afterBk = await prisma.booking.count();
  console.log('\n=== VERIFICATION ===');
  console.log('deleted:', JSON.stringify(deleted, null, 1));
  console.log('transport_requests remaining:', afterTR.map((r) => r.referenceCode).join(', '));
  console.log(`enquiries remaining: ${afterEnq}, bookings remaining: ${afterBk}`);
  if (!afterTR.some((r) => r.referenceCode === 'BTB-567928')) {
    throw new Error('VERIFICATION FAILED: BTB-567928 missing after purge!');
  }
  console.log('BTB-567928 preserved: YES');
  await prisma.$disconnect();
}

main().catch(async (e) => {
  console.error('PURGE FAILED:', e);
  try { await prisma.$disconnect(); } catch {}
  process.exit(1);
});
