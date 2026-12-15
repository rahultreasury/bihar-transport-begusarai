/**
 * BookingLedgerService
 * ---------------------------------------------------------------------------
 * ONE idempotent receivable entry for a confirmed booking.
 *
 * WHY IT IS SHARED
 *   A booking can be confirmed through two real channels:
 *     • the customer tapping Accept on the quotation page
 *       (EnquiryService.customerAccept);
 *     • an operator recording the same confirmation on the call
 *       (QuotationService.confirmOrder → EnquiryService.adminConfirmOrder).
 *   Both channels must leave the same financial footprint. Putting the write
 *   here means the rule cannot drift between them.
 *
 * WHAT IT WRITES
 *   • TripFinancial — the per-booking financial anchor (unique by booking_id).
 *   • FinancialTransaction — ONE ADJUSTMENT / DEBIT / PENDING memo for the
 *     agreed receivable amount.
 *
 * WHAT IT DOES NOT WRITE
 *   No cash receipt, no payment allocation, no vendor money, no invoice. This is
 *   a receivable memo only, so it can never inflate "money received".
 *
 * IDEMPOTENCY
 *   `idempotency_key = booking-confirmed:<BTB-serial>` is unique in the database
 *   and the row is written with `upsert`. A retry returns the original row; it
 *   never posts a second ledger entry. The reference number is the same unified
 *   BTB-{serial} code carried by the enquiry and the booking.
 */

const {
  TransactionDirection,
  FinancialTransactionType,
  PaymentStatus,
} = require('../utils/prismaEnums');

function round2(value) {
  const n = Number(value);
  return Number.isFinite(n) ? Math.round((n + Number.EPSILON) * 100) / 100 : 0;
}

/**
 * True when the client exposes the models this service writes. Unit-test and
 * read-only Prisma doubles deliberately omit them; production clients always
 * have them.
 */
function canWriteLedger(prisma) {
  return Boolean(
    prisma &&
      typeof prisma.$transaction === 'function' &&
      prisma.tripFinancial &&
      prisma.financialTransaction
  );
}

/**
 * Ensure the confirmed booking has exactly one ledger entry.
 *
 * @param {object} params
 * @param {object} params.prisma - Prisma root client or transaction-capable client
 * @param {object} params.booking - booking row with booking_id / reference fields
 * @param {number} [params.amount] - agreed receivable; defaults to booking.final_price
 * @param {object|null} [params.quotation] - quotation row, for provenance only
 * @param {{adminId?:number}} [params.admin]
 * @returns {Promise<object|null>} the persisted FinancialTransaction (or null)
 */
async function ensureBookingConfirmedLedger({
  prisma,
  booking,
  amount,
  quotation = null,
  admin = {},
} = {}) {
  if (!booking || !booking.booking_id) return null;
  if (!canWriteLedger(prisma)) return null;

  const total = round2(amount ?? booking.final_price ?? 0);
  if (!(total > 0)) return null;

  const reference =
    booking.reference_code ||
    booking.booking_number ||
    booking.booking_reference ||
    quotation?.quotation_number ||
    null;
  // The unique booking ID STRING (BTB-2507) is the ledger key. It survives
  // restarts, retries and both confirmation channels; the numeric PK is only
  // a last-resort fallback for a row that somehow has no reference yet.
  const idempotencyKey = `booking-confirmed:${reference || booking.booking_id}`;

  return prisma.$transaction(async (tx) => {
    let anchor = await tx.tripFinancial.findUnique({
      where: { booking_id: booking.booking_id },
    });

    if (!anchor) {
      anchor = await tx.tripFinancial.create({
        data: {
          booking_id: booking.booking_id,
          status: 'CALCULATED',
          customer_fare: total,
          calculated_at: new Date(),
          calculated_by: admin?.adminId ?? null,
          notes: `Created when quotation ${quotation?.quotation_number || ''} was confirmed`,
        },
      });
    } else if (!Number(anchor.customer_fare)) {
      anchor = await tx.tripFinancial.update({
        where: { trip_financial_id: anchor.trip_financial_id },
        data: { customer_fare: total, updated_at: new Date() },
      });
    }

    return tx.financialTransaction.upsert({
      where: { idempotency_key: idempotencyKey },
      create: {
        trip_financial_id: anchor.trip_financial_id,
        booking_id: booking.booking_id,
        idempotency_key: idempotencyKey,
        transaction_type: FinancialTransactionType.ADJUSTMENT,
        amount: total,
        direction: TransactionDirection.DEBIT,
        status: PaymentStatus.PENDING,
        from_party: 'CUSTOMER',
        to_party: 'BIHAR_TRANSPORT',
        purpose: 'Booking confirmed — quoted amount receivable',
        reference_number: reference,
        transaction_date: new Date(),
        created_by: admin?.adminId ?? null,
        notes: `One ledger entry for confirmed booking ${reference || booking.booking_id}`,
        metadata: JSON.stringify({
          kind: 'BOOKING_CONFIRMED',
          booking_id: booking.booking_id,
          booking_number: booking.booking_number || null,
          reference_code: booking.reference_code || reference,
          quotation_id: quotation?.quotation_id ?? null,
          quotation_number: quotation?.quotation_number ?? null,
          total_billing_amount: total,
        }),
        updated_at: new Date(),
      },
      update: {},
    });
  });
}

module.exports = {
  ensureBookingConfirmedLedger,
  canWriteLedger,
  round2,
};
