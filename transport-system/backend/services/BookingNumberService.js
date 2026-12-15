/**
 * BookingNumberService
 * ------------------------------------------------------------------
 * Helpers for Bihar Transport booking identifiers.
 *
 * CURRENT FORMAT (new bookings)
 *   BTB-{serial}   e.g. BTB-2507 — the database auto-increment booking_id (or
 *                  the originating enquiry's serial, copied verbatim).
 *
 * LEGACY FORMATS (historical bookings only)
 *   BTB-XXXXX (short alphanumeric), BTB-YYYY-NNNNN and BTB-YYYYMMDD-NNNNNN
 *   These builders remain readable/reconcilable; they are not used to mint a
 *   new customer-facing id.
 *
 * IMPORTANT RULES:
 * - NEVER mint a second id for an enquiry-originated booking.
 * - NEVER generate booking numbers in the frontend.
 * - The backend owns the value using the database as source of truth.
 */

const {
  SERIAL_REFERENCE_PATTERN,
  buildSerialReferenceCode,
  isSerialReferenceCode,
  isShortReferenceCode,
  LEGACY_DATED_PATTERN,
  LEGACY_YEARLY_PATTERN,
  normalizeReferenceCode,
} = require('./ReferenceCodeService');

/**
 * Build the current booking number from a booking_id.
 *
 * @param {number} bookingId - the DB autoincrement PK (serial source)
 * @returns {string} e.g. "BTB-2507"
 */
function buildShortBookingNumber(bookingId) {
  return buildSerialReferenceCode(bookingId);
}

/** Build the canonical serial booking number from a booking_id. */
function buildSerialBookingNumber(bookingId) {
  return buildSerialReferenceCode(bookingId);
}

/**
 * Build the canonical booking number from a booking_id.
 *
 * Current format: BTB-{booking_id} (no date, no padding). `createdAt` is
 * accepted only for backward-compatible call sites and ignored.
 *
 * @param {number} bookingId - the DB autoincrement PK
 * @param {Date|string} [_createdAt] - ignored
 * @returns {string} e.g. "BTB-2507"
 */
function buildBookingNumber(bookingId, _createdAt) {
  return buildSerialReferenceCode(bookingId);
}

/**
 * Legacy yearly booking number builder retained for historical reconciliation
 * and regression tests. New bookings never call this.
 *
 * @param {number} bookingId - the DB autoincrement PK
 * @param {Date|string} [createdAt] - booking creation date (for the year)
 * @returns {string} e.g. "BTB-2026-00032"
 */
function buildLegacyYearlyBookingNumber(bookingId, createdAt) {
  if (!bookingId || !Number.isFinite(Number(bookingId)) || Number(bookingId) <= 0) {
    throw new Error('bookingId is required to build a canonical booking number');
  }
  const id = Number(bookingId);
  let year = new Date().getFullYear();
  if (createdAt) {
    const d = new Date(createdAt);
    if (!Number.isNaN(d.getTime())) year = d.getFullYear();
  }
  return `BTB-${year}-${String(id).padStart(5, '0')}`;
}

/**
 * Validate whether a string is a canonical booking number — current serial
 * form or any recognised legacy form.
 *
 * @param {string} value
 * @returns {boolean}
 */
function isCanonicalBookingNumber(value) {
  if (!value || typeof value !== 'string') return false;
  const normalized = value.trim().toUpperCase();
  return (
    isSerialReferenceCode(normalized) ||
    isShortReferenceCode(normalized) ||
    LEGACY_YEARLY_PATTERN.test(normalized) ||
    LEGACY_DATED_PATTERN.test(normalized)
  );
}

/**
 * Normalize a user-supplied booking identifier for lookup.
 * Accepts a bare serial ("2507"), the canonical serial ("BTB-2507", "btb-2507")
 * and legacy formats, returning the canonical form when possible.
 *
 * @param {string} value
 * @returns {string} normalized value (trimmed, uppercased)
 */
function normalizeBookingIdentifier(value) {
  if (!value) return '';
  const raw = String(value).trim().replace(/^#+/, '').trim();
  if (!raw) return '';
  return normalizeReferenceCode(raw) || raw.toUpperCase();
}

module.exports = {
  BOOKING_NUMBER_PATTERN: SERIAL_REFERENCE_PATTERN,
  buildBookingNumber,
  buildLegacyYearlyBookingNumber,
  buildShortBookingNumber,
  buildSerialBookingNumber,
  isCanonicalBookingNumber,
  normalizeBookingIdentifier,
};
