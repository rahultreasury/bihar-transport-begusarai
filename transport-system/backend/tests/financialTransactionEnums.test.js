/**
 * Regression guard for the FinancialTransaction enum mismatch that made
 * GET /api/admin/bookings fail with:
 *
 *   Invalid value for argument 'direction'. Expected TransactionDirection.
 *
 * The database enum only accepts CREDIT / DEBIT. Operator-facing payloads use
 * IN / OUT, so every write boundary must translate before Prisma sees it, and
 * read queries must use the enum members too.
 */

process.env.NODE_ENV = 'test';

const { test } = require('node:test');
const assert = require('node:assert');

const {
  TransactionDirection,
  FinancialTransactionType,
  PaymentStatus,
  normalizeTransactionDirection,
  normalizeFinancialTransactionType,
  normalizePaymentStatus,
  normalizeFinancialTransactionData,
} = require('../utils/prismaEnums');
const FinancialTransactionRepository = require('../repositories/FinancialTransactionRepository');
const TripTransactionService = require('../services/TripTransactionService');
const { ValidationError } = require('../utils/AppError');

test('TransactionDirection exposes exactly the database members', () => {
  assert.deepStrictEqual(Object.values(TransactionDirection).sort(), ['CREDIT', 'DEBIT']);
});

test('IN / OUT aliases normalise to CREDIT / DEBIT', () => {
  assert.strictEqual(normalizeTransactionDirection('IN'), TransactionDirection.CREDIT);
  assert.strictEqual(normalizeTransactionDirection('in'), TransactionDirection.CREDIT);
  assert.strictEqual(normalizeTransactionDirection('INFLOW'), TransactionDirection.CREDIT);
  assert.strictEqual(normalizeTransactionDirection('CREDIT'), TransactionDirection.CREDIT);
  assert.strictEqual(normalizeTransactionDirection('OUT'), TransactionDirection.DEBIT);
  assert.strictEqual(normalizeTransactionDirection('outflow'), TransactionDirection.DEBIT);
  assert.strictEqual(normalizeTransactionDirection('DEBIT'), TransactionDirection.DEBIT);
  assert.strictEqual(normalizeTransactionDirection(null), null);
});

test('unknown direction / type / status are rejected before Prisma', () => {
  assert.throws(() => normalizeTransactionDirection('SIDEWAYS'), ValidationError);
  assert.throws(() => normalizeFinancialTransactionType('CASH_SALE'), ValidationError);
  assert.throws(() => normalizePaymentStatus('SETTLED'), ValidationError);
});

test('valid transaction type and status pass through as enum members', () => {
  assert.strictEqual(
    normalizeFinancialTransactionType('client_payment'),
    FinancialTransactionType.CLIENT_PAYMENT
  );
  assert.strictEqual(normalizePaymentStatus('refunded'), PaymentStatus.REFUNDED);
});

test('normalizeFinancialTransactionData leaves unrelated fields untouched', () => {
  const data = normalizeFinancialTransactionData({
    transaction_type: 'CUSTOMER_PAYMENT',
    direction: 'IN',
    status: 'PAID',
    amount: 1250,
  });
  assert.strictEqual(data.direction, TransactionDirection.CREDIT);
  assert.strictEqual(data.transaction_type, FinancialTransactionType.CUSTOMER_PAYMENT);
  assert.strictEqual(data.status, PaymentStatus.PAID);
  assert.strictEqual(data.amount, 1250);
});

test('FinancialTransactionRepository never forwards a raw IN/OUT value', async () => {
  const captured = [];
  const fakeClient = {
    financialTransaction: {
      create: async ({ data }) => {
        captured.push(data);
        return { transaction_id: captured.length, ...data };
      },
    },
  };

  const repo = new FinancialTransactionRepository();
  await repo.create(
    {
      trip_financial_id: 10,
      booking_id: 20,
      transaction_type: 'CUSTOMER_PAYMENT',
      amount: 5000,
      direction: 'IN',
      status: 'paid',
    },
    fakeClient
  );

  assert.strictEqual(captured[0].direction, TransactionDirection.CREDIT);
  assert.strictEqual(captured[0].transaction_type, FinancialTransactionType.CUSTOMER_PAYMENT);
  assert.strictEqual(captured[0].status, PaymentStatus.PAID);
});

test('TripTransactionService maps an API "IN" voucher to CREDIT before writing', async () => {
  const captured = [];
  const fakePrisma = {
    financialTransaction: {
      create: async ({ data }) => {
        captured.push(data);
        return { transaction_id: 1, ...data };
      },
    },
  };

  const service = new TripTransactionService({ prisma: fakePrisma });
  await service.createTransaction({
    trip_financial_id: 10,
    booking_id: 20,
    transaction_type: 'CUSTOMER_PAYMENT',
    amount: 5000,
    direction: 'IN',
    from_party: 'CUSTOMER',
    to_party: 'BIHAR_TRANSPORT',
    purpose: 'Freight payment',
  });

  assert.strictEqual(captured.length, 1);
  assert.strictEqual(captured[0].direction, TransactionDirection.CREDIT);
  assert.strictEqual(captured[0].transaction_type, FinancialTransactionType.CUSTOMER_PAYMENT);
  assert.strictEqual(captured[0].status, PaymentStatus.PAID);
});

test('TripTransactionService rejects an unknown direction without writing', async () => {
  let writes = 0;
  const fakePrisma = {
    financialTransaction: {
      create: async () => {
        writes += 1;
        return {};
      },
    },
  };

  const service = new TripTransactionService({ prisma: fakePrisma });
  await assert.rejects(
    () =>
      service.createTransaction({
        trip_financial_id: 10,
        booking_id: 20,
        transaction_type: 'CUSTOMER_PAYMENT',
        amount: 5000,
        direction: 'SIDEWAYS',
        from_party: 'CUSTOMER',
        to_party: 'BIHAR_TRANSPORT',
        purpose: 'Freight payment',
      }),
    ValidationError
  );

  assert.strictEqual(writes, 0);
});
