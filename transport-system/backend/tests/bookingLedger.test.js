/**
 * bookingLedger.test.js
 * ---------------------------------------------------------------------------
 * Locks the single-ID / single-ledger rule for a confirmed booking:
 *
 *   • the FinancialTransaction reference_number is the unified BTB-XXXXX code;
 *   • the idempotency key is the unique booking ID string (BTB-...);
 *   • a retry returns the original row and never posts a second one;
 *   • no ledger is written without a positive agreed amount.
 *
 * In-memory Prisma double — no database is touched.
 */

const test = require('node:test');
const assert = require('node:assert/strict');

const {
  ensureBookingConfirmedLedger,
} = require('../services/BookingLedgerService');

function makePrisma() {
  const state = { anchors: [], transactions: [] };

  const tx = {
    tripFinancial: {
      findUnique: async ({ where }) =>
        state.anchors.find((a) => a.booking_id === where.booking_id) || null,
      create: async ({ data }) => {
        const row = {
          trip_financial_id: state.anchors.length + 1,
          ...data,
        };
        state.anchors.push(row);
        return row;
      },
      update: async ({ where, data }) => {
        const row = state.anchors.find(
          (a) => a.trip_financial_id === where.trip_financial_id
        );
        Object.assign(row, data);
        return row;
      },
    },
    financialTransaction: {
      upsert: async ({ where, create }) => {
        const existing = state.transactions.find(
          (t) => t.idempotency_key === where.idempotency_key
        );
        if (existing) return existing;
        const row = {
          transaction_id: state.transactions.length + 1,
          ...create,
        };
        state.transactions.push(row);
        return row;
      },
    },
  };

  const prisma = {
    tripFinancial: tx.tripFinancial,
    financialTransaction: tx.financialTransaction,
    $transaction: async (fn) => fn(tx),
  };

  return { prisma, state };
}

const BOOKING = {
  booking_id: 42,
  booking_number: 'BTB-7K2QF',
  reference_code: 'BTB-7K2QF',
  final_price: 9000,
};

test('writes ONE pending receivable keyed by the unified booking code', async () => {
  const { prisma, state } = makePrisma();

  const entry = await ensureBookingConfirmedLedger({
    prisma,
    booking: BOOKING,
    amount: 9000,
    admin: { adminId: 7 },
  });

  assert.equal(state.anchors.length, 1, 'one TripFinancial anchor');
  assert.equal(state.anchors[0].booking_id, 42);
  assert.equal(state.anchors[0].customer_fare, 9000);

  assert.equal(state.transactions.length, 1, 'one ledger entry');
  assert.equal(entry.idempotency_key, 'booking-confirmed:BTB-7K2QF');
  assert.equal(entry.reference_number, 'BTB-7K2QF');
  assert.equal(entry.transaction_type, 'ADJUSTMENT');
  assert.equal(entry.direction, 'DEBIT');
  assert.equal(entry.status, 'PENDING');
  assert.equal(entry.amount, 9000);
  assert.equal(entry.created_by, 7);
  assert.equal(JSON.parse(entry.metadata).reference_code, 'BTB-7K2QF');
});

test('a retry is idempotent: the same row is returned, never a duplicate', async () => {
  const { prisma, state } = makePrisma();

  const first = await ensureBookingConfirmedLedger({
    prisma,
    booking: BOOKING,
    amount: 9000,
  });
  const second = await ensureBookingConfirmedLedger({
    prisma,
    booking: BOOKING,
    amount: 9000,
  });
  const third = await ensureBookingConfirmedLedger({
    prisma,
    booking: BOOKING,
    amount: 12000, // a retry with a different figure must not rewrite history
  });

  assert.equal(state.anchors.length, 1);
  assert.equal(state.transactions.length, 1);
  assert.equal(second.transaction_id, first.transaction_id);
  assert.equal(third.transaction_id, first.transaction_id);
  assert.equal(third.amount, first.amount, 'the original figure is preserved');
});

test('no ledger is written without a positive agreed amount', async () => {
  const { prisma, state } = makePrisma();

  const result = await ensureBookingConfirmedLedger({
    prisma,
    booking: { ...BOOKING, final_price: 0 },
    amount: 0,
  });

  assert.equal(result, null);
  assert.equal(state.anchors.length, 0);
  assert.equal(state.transactions.length, 0);
});

test('unit-test clients without the finance models are left untouched', async () => {
  const result = await ensureBookingConfirmedLedger({
    prisma: { $transaction: async (fn) => fn({}) },
    booking: BOOKING,
    amount: 9000,
  });

  assert.equal(result, null);
});
