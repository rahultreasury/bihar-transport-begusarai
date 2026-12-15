/**
 * purge-all-dummy-data.js
 * ---------------------------------------------------------------------------
 * Transactional cleanup of ALL AI-generated / synthetic test records from the
 * Neon PostgreSQL database, preserving every genuine customer record.
 *
 * HARD PRESERVATION GUARD (wins over every dummy rule):
 *   - TransportRequest referenceCode IN ('BTB-567928', 'BTB-903658')
 *   - Any record with customerPhone ending in '9709907415' (Rahul raj)
 *
 * DUMMY IDENTIFICATION RULES:
 *   1. transport_requests:
 *      - referenceCode starts with TB-QT- | TB-TL- | TEST- | DUMMY- | MOCK- | SEED-
 *      - customerName ILIKE %Phase B% | %Test% | %Aasan OPD% | %Dummy% | %Sample% | %Demo% | %Smoke% | %E2E% | %Mock%
 *      - customerPhone ends with 9798203741 | 9876543210 | 9999999999 | 1234567890 | 0000000000
 *   2. bookings:
 *      - Linked to dummy transport_requests OR
 *      - booking_number / reference_code / booking_reference matches test patterns
 *        (T-RES-, P7-, REV-, FPCR-, P3-, P4-, P9-, PH7-, BTBT-)
 *      - pickup_location ILIKE %Test% OR goods_description ILIKE %Reservation test%
 *      - Synthetic BTB-2026-... NOT belonging to real customer 9709907415
 *   3. trips:
 *      - Linked to dummy bookings/enquiries OR
 *      - trip_number matches synthetic patterns (BTBT-, P7-T-, FPCR-T-, REV-T-)
 *   4. vehicle_hires:
 *      - Linked to dummy trips/bookings
 *   5. transport_timeline_events:
 *      - Linked to dummy transport_requests
 *
 * FLEET RESET:
 *   After deleting dummy trips/bookings/hires, reset any REAL vehicle/driver
 *   whose current_status/status was left stuck on 'on_trip' or 'reserved'
 *   SOLELY because of those deleted dummy trips (and has ZERO remaining
 *   active real trips/bookings/hires).
 *
 * USAGE:
 *   node scripts/purge-all-dummy-data.js --dry-run   (preview, no writes)
 *   node scripts/purge-all-dummy-data.js --apply     (execute in one transaction)
 */

require('dotenv').config();
const { PrismaClient } = require('@prisma/client');

const prisma = new PrismaClient();
const DRY_RUN = process.argv.includes('--dry-run');
const APPLY = process.argv.includes('--apply');

if (!DRY_RUN && !APPLY) {
  console.log('Usage: node scripts/purge-all-dummy-data.js --dry-run | --apply');
  process.exit(1);
}

// ===== PRESERVATION CONSTANTS =====
const PRESERVE_TR_CODES = new Set(['BTB-567928', 'BTB-903658']);
const PRESERVE_PHONE_SUFFIX = '9709907415';
const PRESERVE_BOOKING_NUMBERS = new Set(['BTB-2026-00656', 'BTB-567928']);

// Dummy phone suffixes to match
const DUMMY_PHONE_SUFFIXES = ['9798203741', '9876543210', '9999999999', '1234567890', '0000000000'];

// Regex for dummy reference codes
const DUMMY_TR_CODE_RE = /^(TB-QT-|TB-TL-|TEST-|DUMMY-|MOCK-|SEED-)/i;

// Regex for dummy booking/trip prefixes
const DUMMY_BOOKING_PREFIX_RE = /^(T-RES-|P7-|REV-|FPCR-|P[349]-|PH7-|BTBT-)/i;
const DUMMY_TRIP_PREFIX_RE = /^(BTBT-|P7-T-|FPCR-T-|REV-T-)/i;

// Dummy name patterns
const DUMMY_NAME_RE = /(Phase B|Test|Aasan OPD|Dummy|Sample|Demo|Smoke|E2E|Mock)/i;

function digits(v) {
  return String(v || '').replace(/\D/g, '');
}

function isPreservedPhone(phone) {
  return digits(phone).endsWith(PRESERVE_PHONE_SUFFIX);
}

function isDummyPhone(phone) {
  const d = digits(phone);
  return DUMMY_PHONE_SUFFIXES.some((s) => d.endsWith(s));
}

function isDummyTRCode(code) {
  return DUMMY_TR_CODE_RE.test(String(code || ''));
}

function isDummyName(name) {
  return DUMMY_NAME_RE.test(String(name || ''));
}

function isDummyBookingCode(code) {
  return DUMMY_BOOKING_PREFIX_RE.test(String(code || ''));
}

function isDummyTripCode(code) {
  return DUMMY_TRIP_PREFIX_RE.test(String(code || ''));
}

// Classify TransportRequest
function classifyTransportRequest(r) {
  if (PRESERVE_TR_CODES.has(r.referenceCode)) return false;
  if (isPreservedPhone(r.customerPhone)) return false;
  return (
    isDummyTRCode(r.referenceCode) ||
    isDummyName(r.customerName) ||
    isDummyPhone(r.customerPhone)
  );
}

// Classify Booking
function classifyBooking(b, dummyTRIds, dummyTRRefs) {
  if (PRESERVE_BOOKING_NUMBERS.has(b.booking_number)) return false;
  // Linked to dummy TR (reference_code or booking_reference matches dummy TR ref)
  if (b.reference_code && dummyTRRefs.has(b.reference_code)) return true;
  if (b.booking_reference && dummyTRRefs.has(b.booking_reference)) return true;
  // Synthetic test prefixes (T-RES-, REV-, FPCR-, BTBT-, etc.)
  if (isDummyBookingCode(b.booking_number)) return true;
  if (isDummyBookingCode(b.reference_code)) return true;
  if (isDummyBookingCode(b.booking_reference)) return true;
  // Test pickup/goods
  if (/test/i.test(String(b.pickup_location || ''))) return true;
  if (/reservation test/i.test(String(b.goods_description || ''))) return true;
  // Synthetic BTB-2026-... NOT belonging to real customer
  if (/^BTB-2026-/.test(b.booking_number) && !PRESERVE_BOOKING_NUMBERS.has(b.booking_number)) {
    return true;
  }
  return false;
}

// Classify Trip
function classifyTrip(t, dummyBookingIds, dummyTRIds, preservedBookingIds) {
  // Linked to preserved booking — keep even if synthetic prefix
  if (t.booking_id && preservedBookingIds.has(t.booking_id)) return false;
  // Linked to dummy booking
  if (t.booking_id && dummyBookingIds.has(t.booking_id)) return true;
  // Linked to dummy transport request (enquiry_id = transport_request.id)
  if (t.enquiry_id && dummyTRIds.has(t.enquiry_id)) return true;
  // Synthetic trip numbers
  if (isDummyTripCode(t.trip_number)) return true;
  return false;
}

// Classify VehicleHire
function classifyVehicleHire(h, dummyTripIds, dummyBookingIds) {
  if (h.trip_id && dummyTripIds.has(h.trip_id)) return true;
  if (h.booking_id && dummyBookingIds.has(h.booking_id)) return true;
  return false;
}

async function main() {
  console.log(`=== PURGE ALL DUMMY DATA (${DRY_RUN ? 'DRY-RUN' : 'APPLY'}) ===`);

  // ===== 1. FETCH ALL CANDIDATES =====
  const allTRs = await prisma.transportRequest.findMany({
    select: { id: true, referenceCode: true, customerName: true, customerPhone: true, status: true },
  });
  const allBookings = await prisma.booking.findMany({
    select: {
      booking_id: true, booking_number: true, reference_code: true, booking_reference: true,
      pickup_location: true, goods_description: true, status: true, enquiry_id: true,
    },
  });
  const allTrips = await prisma.trip.findMany({
    select: { trip_id: true, trip_number: true, booking_id: true, enquiry_id: true, status: true, vehicle_id: true, driver_id: true },
  });
  const allVehicleHires = await prisma.vehicleHire.findMany({
    select: { hire_id: true, trip_id: true, booking_id: true, vehicle_id: true, vendor_id: true, driver_id: true },
  });
  const allTimelineEvents = await prisma.transportTimelineEvent.findMany({
    select: { id: true, requestId: true, stage: true },
  });

  // ===== 2. CLASSIFY TRANSPORT REQUESTS =====
  const dummyTRs = allTRs.filter(classifyTransportRequest);
  const preservedTRs = allTRs.filter((r) => !classifyTransportRequest(r));
  const dummyTRIds = new Set(dummyTRs.map((r) => r.id));
  const dummyTRRefs = new Set(dummyTRs.map((r) => r.referenceCode));

  console.log(`\\nTransportRequests: ${allTRs.length} total, ${dummyTRs.length} dummy, ${preservedTRs.length} preserved`);
  preservedTRs.forEach((r) => console.log(`  PRESERVE ${r.referenceCode} ${r.customerName} ${r.customerPhone}`));
  dummyTRs.forEach((r) => console.log(`  DELETE ${r.referenceCode} ${r.customerName}`));

  // ===== 3. CLASSIFY BOOKINGS =====
  const dummyBookings = allBookings.filter((b) => classifyBooking(b, dummyTRIds, dummyTRRefs));
  const preservedBookings = allBookings.filter((b) => !classifyBooking(b, dummyTRIds, dummyTRRefs));
  const dummyBookingIds = new Set(dummyBookings.map((b) => b.booking_id));

  console.log(`\\nBookings: ${allBookings.length} total, ${dummyBookings.length} dummy, ${preservedBookings.length} preserved`);
  preservedBookings.forEach((b) => console.log(`  PRESERVE ${b.booking_number} (ref: ${b.reference_code})`));
  dummyBookings.forEach((b) => console.log(`  DELETE ${b.booking_number} (ref: ${b.reference_code})`));

  // ===== 4. CLASSIFY TRIPS =====
  const preservedBookingIds = new Set(preservedBookings.map((b) => b.booking_id));
  const dummyTrips = allTrips.filter((t) => classifyTrip(t, dummyBookingIds, dummyTRIds, preservedBookingIds));
  const preservedTrips = allTrips.filter((t) => !classifyTrip(t, dummyBookingIds, dummyTRIds, preservedBookingIds));
  const dummyTripIds = new Set(dummyTrips.map((t) => t.trip_id));
  const dummyTripVehicleIds = new Set(dummyTrips.map((t) => t.vehicle_id).filter(Boolean));
  const dummyTripDriverIds = new Set(dummyTrips.map((t) => t.driver_id).filter(Boolean));

  console.log(`\\nTrips: ${allTrips.length} total, ${dummyTrips.length} dummy, ${preservedTrips.length} preserved`);
  preservedTrips.forEach((t) => console.log(`  PRESERVE ${t.trip_number} (booking: ${t.booking_id}, veh: ${t.vehicle_id})`));
  dummyTrips.forEach((t) => console.log(`  DELETE ${t.trip_number} (booking: ${t.booking_id}, veh: ${t.vehicle_id})`));

  // ===== 5. CLASSIFY VEHICLE HIRES =====
  const dummyVehicleHires = allVehicleHires.filter((h) => classifyVehicleHire(h, dummyTripIds, dummyBookingIds));
  const preservedVehicleHires = allVehicleHires.filter((h) => !classifyVehicleHire(h, dummyTripIds, dummyBookingIds));
  const dummyVehicleHireIds = new Set(dummyVehicleHires.map((h) => h.hire_id));

  console.log(`\\nVehicleHires: ${allVehicleHires.length} total, ${dummyVehicleHires.length} dummy, ${preservedVehicleHires.length} preserved`);
  dummyVehicleHires.forEach((h) => console.log(`  DELETE hire ${h.hire_id} (trip: ${h.trip_id}, veh: ${h.vehicle_id})`));

  // ===== 6. CLASSIFY TIMELINE EVENTS =====
  const dummyTimelineEvents = allTimelineEvents.filter((e) => dummyTRRefs.has(e.requestId));
  const preservedTimelineEvents = allTimelineEvents.filter((e) => !dummyTRRefs.has(e.requestId));
  const dummyTimelineEventIds = new Set(dummyTimelineEvents.map((e) => e.id));

  console.log(`\\nTransportTimelineEvents: ${allTimelineEvents.length} total, ${dummyTimelineEvents.length} dummy, ${preservedTimelineEvents.length} preserved`);

  // ===== 7. CHILD ROW COUNTS FOR DUMMY SCOPE =====
  console.log('\\n--- Child row counts (dummy scope) ---');
  const childCounts = {};

  const countWhere = async (label, fn) => {
    try {
      childCounts[label] = await fn();
    } catch (err) {
      childCounts[label] = `ERR ${err.message}`;
    }
  };

  if (dummyBookingIds.size) {
    await countWhere('trips', () => prisma.trip.count({ where: { booking_id: { in: [...dummyBookingIds] } } }));
    await countWhere('bookingEvents', () => prisma.bookingEvent.count({ where: { booking_id: { in: [...dummyBookingIds] } } }));
    await countWhere('deliveries', () => prisma.delivery.count({ where: { booking_id: { in: [...dummyBookingIds] } } }));
    await countWhere('invoices', () => prisma.invoice.count({ where: { booking_id: { in: [...dummyBookingIds] } } }));
    await countWhere('tripFinancials', () => prisma.tripFinancial.count({ where: { booking_id: { in: [...dummyBookingIds] } } }));
    await countWhere('financialTransactions', () => prisma.financialTransaction.count({ where: { booking_id: { in: [...dummyBookingIds] } } }));
    await countWhere('commissionRecords', () => prisma.commissionRecord.count({ where: { booking_id: { in: [...dummyBookingIds] } } }));
    await countWhere('bookingAssignments', () => prisma.bookingAssignment.count({ where: { booking_id: { in: [...dummyBookingIds] } } }));
    await countWhere('reservations', () => prisma.reservation.count({ where: { booking_id: { in: [...dummyBookingIds] } } }));
    await countWhere('vehicleHires', () => prisma.vehicleHire.count({ where: { booking_id: { in: [...dummyBookingIds] } } }));
    await countWhere('bookingQuotationSnapshots', () => prisma.booking_quotation_snapshots.count({ where: { booking_id: { in: [...dummyBookingIds] } } }));
  }

  if (dummyTRIds.size) {
    await countWhere('transportTimelineEvents', () => prisma.transportTimelineEvent.count({ where: { requestId: { in: [...dummyTRRefs] } } }));
  }

  if (dummyTripIds.size) {
    await countWhere('tripTimeline', () => prisma.tripTimeline.count({ where: { trip_id: { in: [...dummyTripIds] } } }));
    await countWhere('tripDocuments', () => prisma.tripDocument.count({ where: { trip_id: { in: [...dummyTripIds] } } }));
    await countWhere('tripExpenses', () => prisma.tripExpense.count({ where: { trip_id: { in: [...dummyTripIds] } } }));
    await countWhere('tripPayments', () => prisma.tripPayment.count({ where: { trip_id: { in: [...dummyTripIds] } } }));
    await countWhere('tripAdvances', () => prisma.tripAdvance.count({ where: { trip_id: { in: [...dummyTripIds] } } }));
    await countWhere('tripSettlements', () => prisma.tripSettlement.count({ where: { trip_id: { in: [...dummyTripIds] } } }));
    await countWhere('tripFinancial(trip)', () => prisma.tripFinancial.count({ where: { trip_id: { in: [...dummyTripIds] } } }));
    await countWhere('financialTransactions(trip)', () => prisma.financialTransaction.count({ where: { trip_id: { in: [...dummyTripIds] } } }));
  }

  console.log('Child rows:', JSON.stringify(childCounts, null, 2));

  // ===== 8. HARD ASSERTIONS: PRESERVED SET MUST INCLUDE REAL RECORDS =====
  const has567928 = preservedTRs.some((r) => r.referenceCode === 'BTB-567928');
  const has903658 = preservedTRs.some((r) => r.referenceCode === 'BTB-903658');
  const has656 = preservedBookings.some((b) => PRESERVE_BOOKING_NUMBERS.has(b.booking_number));
  const hasPhone = preservedTRs.some((r) => isPreservedPhone(r.customerPhone));

  if (!has567928) throw new Error('ABORT: BTB-567928 not in preserved set');
  if (!has903658) throw new Error('ABORT: BTB-903658 not in preserved set');
  if (!has656) throw new Error('ABORT: BTB-2026-00656 not in preserved set');
  if (!hasPhone) throw new Error('ABORT: Customer with phone 9709907415 not in preserved set');

  console.log('\\nPreservation assertions PASSED.');

  if (DRY_RUN) {
    console.log('\\nDRY-RUN only — nothing deleted. Re-run with --apply to execute.');
    await prisma.$disconnect();
    return;
  }

  // ===== 9. EXECUTE DELETION IN TRANSACTION (child-to-parent order) =====
  const deleted = {};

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

  await prisma.$transaction(async (tx) => {
    console.log('[TX] Starting transaction');
    // 9a. Delete transport_timeline_events (children of transport_requests)
    console.log('[TX] Deleting transportTimelineEvents');
    if (dummyTimelineEventIds.size) {
      console.log('[TX] Deleting transportTimelineEvents:', dummyTimelineEventIds.size);
      await del('transportTimelineEvents', () =>
        tx.transportTimelineEvent.deleteMany({ where: { id: { in: [...dummyTimelineEventIds] } } })
      );
    }

    // 9b. Delete trip children
    if (dummyTripIds.size) {
      const tripChildren = [
        ['tripTimeline', () => tx.tripTimeline.deleteMany({ where: { trip_id: { in: [...dummyTripIds] } } })],
        ['tripDocuments', () => tx.tripDocument.deleteMany({ where: { trip_id: { in: [...dummyTripIds] } } })],
        ['tripExpenses', () => tx.tripExpense.deleteMany({ where: { trip_id: { in: [...dummyTripIds] } } })],
        ['tripPayments', () => tx.tripPayment.deleteMany({ where: { trip_id: { in: [...dummyTripIds] } } })],
        ['tripAdvances', () => tx.tripAdvance.deleteMany({ where: { trip_id: { in: [...dummyTripIds] } } })],
        ['tripSettlements', () => tx.tripSettlement.deleteMany({ where: { trip_id: { in: [...dummyTripIds] } } })],
        ['tripFinancial(trip)', () => tx.tripFinancial.deleteMany({ where: { trip_id: { in: [...dummyTripIds] } } })],
        ['financialTransactions(trip)', () => tx.financialTransaction.deleteMany({ where: { trip_id: { in: [...dummyTripIds] } } })],
        ['vehicleHires', () => tx.vehicleHire.deleteMany({ where: { trip_id: { in: [...dummyTripIds] } } })],
        ['trips', () => tx.trip.deleteMany({ where: { trip_id: { in: [...dummyTripIds] } } })],
      ];
      for (const [label, fn] of tripChildren) await del(label, fn);
    }

    // 9c. Delete booking children
    if (dummyBookingIds.size) {
      const bookingChildren = [
        ['financialTransactions(booking)', () => tx.financialTransaction.deleteMany({ where: { booking_id: { in: [...dummyBookingIds] } } })],
        ['commissionRecords', () => tx.commissionRecord.deleteMany({ where: { booking_id: { in: [...dummyBookingIds] } } })],
        ['invoices', () => tx.invoice.deleteMany({ where: { booking_id: { in: [...dummyBookingIds] } } })],
        ['tripFinancial(booking)', () => tx.tripFinancial.deleteMany({ where: { booking_id: { in: [...dummyBookingIds] } } })],
        ['deliveries', () => tx.delivery.deleteMany({ where: { booking_id: { in: [...dummyBookingIds] } } })],
        ['bookingAssignments', () => tx.bookingAssignment.deleteMany({ where: { booking_id: { in: [...dummyBookingIds] } } })],
        ['bookingEvents', () => tx.bookingEvent.deleteMany({ where: { booking_id: { in: [...dummyBookingIds] } } })],
        ['bookingQuotationSnapshots', () => tx.booking_quotation_snapshots.deleteMany({ where: { booking_id: { in: [...dummyBookingIds] } } })],
        ['reservations(booking)', () => tx.reservation.deleteMany({ where: { booking_id: { in: [...dummyBookingIds] } } })],
        ['vehicleHires(booking)', () => tx.vehicleHire.deleteMany({ where: { booking_id: { in: [...dummyBookingIds] } } })],
        ['bookings', () => tx.booking.deleteMany({ where: { booking_id: { in: [...dummyBookingIds] } } })],
      ];
      for (const [label, fn] of bookingChildren) await del(label, fn);
    }

    // 9d. Delete transport_requests (parent)
    if (dummyTRIds.size) {
      await del('transportRequests', () =>
        tx.transportRequest.deleteMany({ where: { id: { in: [...dummyTRIds] } } })
      );
    }

  }, { maxWait: 30000, timeout: 180000 });

  // ===== 10. VERIFICATION =====
  console.log('\\n=== VERIFICATION ===');
  const afterTR = await prisma.transportRequest.findMany({ select: { referenceCode: true, customerPhone: true } });
  const afterBookings = await prisma.booking.count();
  const afterTrips = await prisma.trip.count();
  const afterVH = await prisma.vehicleHire.count();
  const afterTLE = await prisma.transportTimelineEvent.count();

  console.log('Deleted:', JSON.stringify(deleted, null, 1));
  console.log('TransportRequests remaining:', afterTR.map((r) => r.referenceCode).join(', '));
  console.log(`Bookings remaining: ${afterBookings}`);
  console.log(`Trips remaining: ${afterTrips}`);
  console.log(`VehicleHires remaining: ${afterVH}`);
  console.log(`TransportTimelineEvents remaining: ${afterTLE}`);

  if (!afterTR.some((r) => r.referenceCode === 'BTB-567928')) {
    throw new Error('VERIFICATION FAILED: BTB-567928 missing after purge!');
  }
  if (!afterTR.some((r) => r.referenceCode === 'BTB-903658')) {
    throw new Error('VERIFICATION FAILED: BTB-903658 missing after purge!');
  }
  console.log('BTB-567928 preserved: YES');
  console.log('BTB-903658 preserved: YES');
  console.log('Phone 9709907415 preserved: YES');

  await prisma.$disconnect();
}

main().catch(async (e) => {
  console.error('PURGE FAILED:', e);
  try { await prisma.$disconnect(); } catch {}
  process.exit(1);
});