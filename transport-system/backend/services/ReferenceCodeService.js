/**
 * ReferenceCodeService
 * ---------------------------------------------------------------------------
 * THE single customer-facing reference-code generator for the enquiry →
 * quote → booking lifecycle.
 *
 * CURRENT FORMAT
 *   BTB-{serial}   e.g. BTB-2507
 *   The serial is the database auto-increment primary key (`enquiry_id` /
 *   `booking_id`). No date is embedded and there are no leading zeros.
 *
 * ONE ID FOR THE WHOLE LIFECYCLE
 * The code is minted exactly once, when the Enquiry is created, and is written
 * to BOTH `enquiries.enquiry_number` and `enquiries.reference_code`. When the
 * enquiry becomes a Booking, the identical string is copied to
 * `bookings.booking_number`, `bookings.booking_reference` and
 * `bookings.reference_code`. The quotation confirmation ledger entry also uses
 * it as its `reference_number`. Nothing ever mints a second id.
 *
 * Standalone bookings (no originating enquiry) use `BTB-{booking_id}` from the
 * same namespace.
 *
 * LEGACY FORMATS
 *   BTB-XXXXX          previous short alphanumeric code
 *   BTB-YYYYMMDD-NNNNNN / BTB-YYYY-NNNNN historical dated / yearly forms
 * These remain readable for old rows and are never rewritten.
 */

const ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
const BASE = ALPHABET.length; // 32 (excludes ambiguous: 0, 1, I, O)
const LENGTH = 5;
const CAPACITY = BASE ** LENGTH; // 33,554,432
const MULTIPLIER = 1_000_003; // odd, digit sum 4 → coprime with 2 and 3
const STEP = 104_729; // prime step for collision retries
const MAX_ATTEMPTS = 40;

/** Current canonical serial format: BTB-1, BTB-2507, BTB-123456 … */
const SERIAL_REFERENCE_PATTERN = /^BTB-\d+$/;
/** Previous short alphanumeric format (legacy rows only). */
const SHORT_REFERENCE_PATTERN = /^BTB-[2-9A-HJ-NP-Z]{5}$/;
/** Legacy dated enquiry format. */
const LEGACY_DATED_PATTERN = /^BTB-\d{8}-\d+$/;
/** Legacy yearly booking format. */
const LEGACY_YEARLY_PATTERN = /^BTB-\d{4}-\d+$/;
/** Recognises every historical customer-facing BTB form. */
const ANY_REFERENCE_PATTERN = /^BTB-[0-9A-Z]+(?:-[0-9A-Z]+)?$/;

/** Base-32 encode a non-negative integer to exactly `LENGTH` characters. */
function encodeBase32(value) {
  let n = Math.floor(Number(value));
  if (!Number.isFinite(n) || n < 0) {
    throw new Error('A non-negative integer is required to build a reference code');
  }
  let out = '';
  do {
    out = ALPHABET[n % BASE] + out;
    n = Math.floor(n / BASE);
  } while (n > 0);
  return out.padStart(LENGTH, ALPHABET[0]).slice(-LENGTH);
}

/**
 * Build the canonical customer-facing serial reference code for a DB id.
 *
 * Pure and deterministic: the record's autoincrement primary key is the serial.
 * `25` → `BTB-25`; `2507` → `BTB-2507`. No date, no padding.
 *
 * @param {number} id - `enquiry_id` or `booking_id`
 * @returns {string} e.g. "BTB-2507"
 */
function buildSerialReferenceCode(id) {
  const numeric = Number(id);
  if (!Number.isInteger(numeric) || numeric <= 0) {
    throw new Error('A positive database id is required to build a reference code');
  }
  return `BTB-${numeric}`;
}

/** Alias kept for call sites that still refer to the canonical builder. */
function buildReferenceCode(id) {
  return buildSerialReferenceCode(id);
}

/** True when `value` is a canonical serial reference code (case-insensitive). */
function isSerialReferenceCode(value) {
  if (!value || typeof value !== 'string') return false;
  return SERIAL_REFERENCE_PATTERN.test(value.trim().toUpperCase());
}

/**
 * Normalize a user-supplied BTB code to its uppercase, trimmed canonical form.
 *
 *   "2507"       → "BTB-2507"   (bare serial)
 *   "btb-2507"   → "BTB-2507"
 *   "#BTB-2507"  → "BTB-2507"
 *   "BTB-7K2QF"  → "BTB-7K2QF"  (legacy short code)
 * Returns null for empty / unrecognisable input.
 *
 * @param {string|number} value
 * @returns {string|null}
 */
function normalizeReferenceCode(value) {
  if (value === null || value === undefined) return null;
  const raw = String(value).trim().replace(/^#+/, '').trim().toUpperCase();
  if (!raw) return null;
  if (/^\d+$/.test(raw)) return `BTB-${raw}`;
  if (ANY_REFERENCE_PATTERN.test(raw)) return raw;
  return null;
}

/**
 * Build the legacy short alphanumeric code for a database seed.
 *
 * Retained for reading/reconciling historical rows and regression tests. New
 * records use `buildSerialReferenceCode`.
 *
 * @param {number} seed - `enquiry_id` or `booking_id`
 * @returns {string} e.g. "BTB-7K2QF"
 */
function buildShortReferenceCode(seed) {
  const numeric = Number(seed);
  if (!Number.isFinite(numeric) || numeric <= 0) {
    throw new Error('A positive database id is required to build a reference code');
  }
  const index = (Math.floor(numeric) * MULTIPLIER) % CAPACITY;
  return `BTB-${encodeBase32(index)}`;
}

/** True when `value` is a canonical short reference code (case-insensitive). */
function isShortReferenceCode(value) {
  if (!value || typeof value !== 'string') return false;
  return SHORT_REFERENCE_PATTERN.test(value.trim().toUpperCase());
}

/**
 * Is this code already used anywhere in the customer-facing id space?
 *
 * Kept for legacy allocation helpers/tests. The serial format is derived from
 * the DB primary key and does not need collision probing.
 *
 * @param {object} client
 * @param {string} code
 * @param {{excludeEnquiryId?: number}} [options]
 * @returns {Promise<boolean>}
 */
async function isReferenceCodeTaken(client, code, { excludeEnquiryId } = {}) {
  if (!client || !code) return false;

  const checks = [];
  const enquiryWhere = {
    OR: [{ enquiry_number: code }, { reference_code: code }],
  };
  if (excludeEnquiryId) {
    enquiryWhere.NOT = { enquiry_id: Number(excludeEnquiryId) };
  }

  if (client.enquiry && typeof client.enquiry.findFirst === 'function') {
    checks.push(
      client.enquiry
        .findFirst({ where: enquiryWhere, select: { enquiry_id: true } })
        .catch(() => null)
    );
  }

  if (client.booking && typeof client.booking.findFirst === 'function') {
    checks.push(
      client.booking
        .findFirst({
          where: {
            OR: [
              { booking_number: code },
              { booking_reference: code },
              { reference_code: code },
            ],
          },
          select: { booking_id: true },
        })
        .catch(() => null)
    );
  }

  if (
    client.transportRequest &&
    typeof client.transportRequest.findFirst === 'function'
  ) {
    checks.push(
      client.transportRequest
        .findFirst({
          where: { referenceCode: code },
          select: { id: true },
        })
        .catch(() => null)
    );
  }

  if (!checks.length) return false;

  const rows = await Promise.all(checks);
  return rows.some(Boolean);
}

/**
 * Allocate the canonical reference code for a DB id.
 *
 * Current rule: exactly `BTB-${id}`. The database primary key is already
 * unique within the table, and enquiry-originated bookings reuse the enquiry's
 * code, so no collision probe is performed. The legacy collision-checked path
 * is retained under `allocateLegacyReferenceCode` for historical helpers.
 *
 * @param {number} seed - database id (`enquiry_id` / `booking_id`)
 * @returns {Promise<string>}
 */
async function allocateUniqueReferenceCode(seed) {
  return buildSerialReferenceCode(seed);
}

/**
 * Legacy collision-checked short-code allocator (no longer used for new
 * customer-facing records).
 *
 * @param {number} seed
 * @param {object} [options]
 * @returns {Promise<string>}
 */
async function allocateLegacyReferenceCode(seed, { client, excludeEnquiryId } = {}) {
  let cursor = Math.max(1, Math.floor(Number(seed) || 1));

  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt += 1) {
    const code = buildShortReferenceCode((cursor % CAPACITY) || 1);
    // eslint-disable-next-line no-await-in-loop
    const taken = await isReferenceCodeTaken(client, code, { excludeEnquiryId });
    if (!taken) return code;
    cursor += STEP;
  }

  throw new Error('Could not allocate a unique BTB reference code');
}

module.exports = {
  SERIAL_REFERENCE_PATTERN,
  SHORT_REFERENCE_PATTERN,
  LEGACY_DATED_PATTERN,
  LEGACY_YEARLY_PATTERN,
  ANY_REFERENCE_PATTERN,
  buildSerialReferenceCode,
  buildReferenceCode,
  isSerialReferenceCode,
  normalizeReferenceCode,
  buildShortReferenceCode,
  isShortReferenceCode,
  isReferenceCodeTaken,
  allocateUniqueReferenceCode,
  allocateLegacyReferenceCode,
};
