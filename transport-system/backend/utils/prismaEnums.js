/**
 * Prisma enum guards for FinancialTransaction.
 *
 * `FinancialTransaction.direction`, `transaction_type` and `status` are real
 * PostgreSQL enums. Prisma rejects anything that is not an exact enum member
 * ("Invalid value for argument 'direction'. Expected TransactionDirection."),
 * which used to surface as a 500 on read and write paths whenever a caller
 * passed an operator-facing alias such as "IN" / "OUT".
 *
 * This module is the single place that:
 *   • exposes the generated enum members for use in Prisma queries, and
 *   • normalises untrusted API input (IN → CREDIT, OUT → DEBIT) before it can
 *     reach Prisma.
 *
 * Values are sourced from `@prisma/client`, never re-typed locally, so the
 * database enum remains the source of truth.
 */

const {
  TransactionDirection,
  FinancialTransactionType,
  PaymentStatus,
} = require('@prisma/client');
const { ValidationError } = require('./AppError');

const TRANSACTION_DIRECTION_VALUES = Object.freeze(Object.values(TransactionDirection));
const FINANCIAL_TRANSACTION_TYPE_VALUES = Object.freeze(
  Object.values(FinancialTransactionType)
);
const PAYMENT_STATUS_VALUES = Object.freeze(Object.values(PaymentStatus));

/**
 * Operator-facing aliases mapped onto the two real ledger directions.
 * Kept intentionally small: only synonyms that unambiguously mean money in or
 * money out. Anything else is rejected instead of guessed.
 */
const DIRECTION_ALIASES = Object.freeze({
  [TransactionDirection.CREDIT]: TransactionDirection.CREDIT,
  IN: TransactionDirection.CREDIT,
  INFLOW: TransactionDirection.CREDIT,
  INCOMING: TransactionDirection.CREDIT,
  RECEIPT: TransactionDirection.CREDIT,
  [TransactionDirection.DEBIT]: TransactionDirection.DEBIT,
  OUT: TransactionDirection.DEBIT,
  OUTFLOW: TransactionDirection.DEBIT,
  OUTGOING: TransactionDirection.DEBIT,
  PAYMENT: TransactionDirection.DEBIT,
});

const TYPE_VALUES = new Set(FINANCIAL_TRANSACTION_TYPE_VALUES);
const STATUS_VALUES = new Set(PAYMENT_STATUS_VALUES);

function normalizeEnumKey(value) {
  return String(value)
    .trim()
    .toUpperCase()
    .replace(/[\s-]+/g, '_');
}

/**
 * Map any accepted direction alias to a TransactionDirection enum member.
 * Returns null for "not supplied" so callers keep their existing required-field
 * validation and Prisma's own NOT NULL constraint.
 *
 * @param {*} value
 * @returns {'CREDIT'|'DEBIT'|null}
 * @throws {ValidationError} for an unrecognised value
 */
function normalizeTransactionDirection(value) {
  if (value === null || value === undefined || value === '') return null;

  const direction = DIRECTION_ALIASES[normalizeEnumKey(value)];
  if (!direction) {
    throw new ValidationError({
      message:
        `Invalid financial transaction direction "${value}". ` +
        `Expected ${TRANSACTION_DIRECTION_VALUES.join(' or ')} ` +
        `(IN/OUT and INFLOW/OUTFLOW are accepted aliases).`,
    });
  }
  return direction;
}

/**
 * @param {*} value
 * @returns {string|null} a FinancialTransactionType enum member
 * @throws {ValidationError} for an unrecognised value
 */
function normalizeFinancialTransactionType(value) {
  if (value === null || value === undefined || value === '') return null;

  const type = normalizeEnumKey(value);
  if (!TYPE_VALUES.has(type)) {
    throw new ValidationError({
      message:
        `Invalid financial transaction type "${value}". ` +
        `Expected one of ${FINANCIAL_TRANSACTION_TYPE_VALUES.join(', ')}.`,
    });
  }
  return type;
}

/**
 * @param {*} value
 * @returns {string|null} a PaymentStatus enum member
 * @throws {ValidationError} for an unrecognised value
 */
function normalizePaymentStatus(value) {
  if (value === null || value === undefined || value === '') return null;

  const status = normalizeEnumKey(value);
  if (!STATUS_VALUES.has(status)) {
    throw new ValidationError({
      message:
        `Invalid financial transaction status "${value}". ` +
        `Expected one of ${PAYMENT_STATUS_VALUES.join(', ')}.`,
    });
  }
  return status;
}

/**
 * Normalise the enum columns of a FinancialTransaction write payload.
 * Unknown keys are preserved untouched.
 *
 * @param {object} data
 * @returns {object}
 */
function normalizeFinancialTransactionData(data = {}) {
  if (!data || typeof data !== 'object') return data;

  const normalized = { ...data };
  if (
    Object.prototype.hasOwnProperty.call(normalized, 'direction') &&
    normalized.direction !== undefined
  ) {
    normalized.direction = normalizeTransactionDirection(normalized.direction);
  }
  if (
    Object.prototype.hasOwnProperty.call(normalized, 'transaction_type') &&
    normalized.transaction_type !== undefined
  ) {
    normalized.transaction_type = normalizeFinancialTransactionType(
      normalized.transaction_type
    );
  }
  if (
    Object.prototype.hasOwnProperty.call(normalized, 'status') &&
    normalized.status !== undefined
  ) {
    normalized.status = normalizePaymentStatus(normalized.status);
  }
  return normalized;
}

module.exports = {
  TransactionDirection,
  FinancialTransactionType,
  PaymentStatus,
  TRANSACTION_DIRECTION_VALUES,
  FINANCIAL_TRANSACTION_TYPE_VALUES,
  PAYMENT_STATUS_VALUES,
  normalizeTransactionDirection,
  normalizeFinancialTransactionType,
  normalizePaymentStatus,
  normalizeFinancialTransactionData,
};
