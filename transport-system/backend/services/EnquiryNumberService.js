/**
 * EnquiryNumberService
 * ---------------------------------------------------------------------------
 * THE single canonical enquiry-number generator for Bihar Transport.
 *
 * Format: BTB-{serial}
 *
 *   BTB        → brand prefix
 *   {serial}   → database auto-increment `enquiry_id`, no date, no padding
 *                e.g. BTB-2507
 *
 * The identifier is derived from the database-assigned `enquiry_id` through
 * ReferenceCodeService. It is written to BOTH `enquiry_number` and
 * `reference_code`, and the exact same string becomes the Booking number on
 * conversion — no second id exists.
 *
 * LEGACY COMPATIBILITY
 * Enquiries created before this format use `BTB-XXXXX` (short alphanumeric)
 * or `BTB-YYYYMMDD-NNNNNN` (dated). Those values are still recognised for
 * lookup and are never rewritten.
 *
 * IMPORTANT RULES
 *   - NEVER generate an enquiry number in the frontend.
 *   - The backend owns the value; the database unique index is the guarantee.
 */

const {
  SERIAL_REFERENCE_PATTERN,
  SHORT_REFERENCE_PATTERN,
  LEGACY_DATED_PATTERN,
  buildSerialReferenceCode,
  isSerialReferenceCode,
  isShortReferenceCode,
  normalizeReferenceCode,
} = require('./ReferenceCodeService');

/** Legacy long form still present on historical rows. */
const LEGACY_ENQUIRY_NUMBER_PATTERN = LEGACY_DATED_PATTERN;

/**
 * Build the canonical enquiry number from an enquiry_id.
 *
 * @param {number} enquiryId - DB autoincrement PK (serial source)
 * @param {Date|string} [_createdAt] - retained for backward compatibility
 * @returns {string} e.g. "BTB-2507"
 */
function buildEnquiryNumber(enquiryId, _createdAt) {
  return buildSerialReferenceCode(enquiryId);
}

/**
 * Validate whether a string is a canonical enquiry number — the current serial
 * form or a recognised legacy form.
 *
 * @param {string} value
 * @returns {boolean}
 */
function isCanonicalEnquiryNumber(value) {
  if (!value || typeof value !== 'string') return false;
  const normalized = value.trim().toUpperCase();
  return (
    isSerialReferenceCode(normalized) ||
    isShortReferenceCode(normalized) ||
    LEGACY_ENQUIRY_NUMBER_PATTERN.test(normalized)
  );
}

/**
 * Normalize a user-supplied enquiry identifier for lookup.
 * Accepts a bare serial ("2507"), canonical number ("BTB-2507", "btb-2507")
 * or legacy code, returning the upper-cased canonical form.
 *
 * @param {string} value
 * @returns {string}
 */
function normalizeEnquiryIdentifier(value) {
  if (!value) return '';
  const raw = String(value).trim().replace(/^#+/, '').trim();
  if (!raw) return '';
  return normalizeReferenceCode(raw) || raw.toUpperCase();
}

module.exports = {
  ENQUIRY_NUMBER_PATTERN: SERIAL_REFERENCE_PATTERN,
  LEGACY_ENQUIRY_NUMBER_PATTERN,
  LEGACY_ENQUIRY_NUMBER_PATTERNS: [SHORT_REFERENCE_PATTERN, LEGACY_DATED_PATTERN],
  buildEnquiryNumber,
  isCanonicalEnquiryNumber,
  normalizeEnquiryIdentifier,
};
