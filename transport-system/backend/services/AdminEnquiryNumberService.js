/**
 * AdminEnquiryNumberService
 * ---------------------------------------------------------------------------
 * Admin-facing enquiry-number generator for Bihar Transport.
 *
 * CURRENT FORMAT
 *   BTB-{serial}   e.g. BTB-2507
 *   The serial is the database auto-increment primary key (`enquiry_id`).
 *   No date, no padding — shared with the customer-facing lifecycle so the
 *   enquiry number IS the request ID IS the booking ID.
 *
 * LEGACY FORMATS
 *   ENQ-NNNNN / ENQ-YYYY-XXXXX — older admin-only codes, still recognized for
 *   lookup of historical rows; never rewritten.
 *
 * IMPORTANT RULES
 *   - NEVER generate an enquiry number in the frontend.
 *   - NEVER use Math.random()/UUID here.
 *   - The backend owns the value; the database is the source of truth.
 */

const { buildSerialReferenceCode } = require('./ReferenceCodeService');

const ADMIN_ENQUIRY_NUMBER_PATTERN = /^BTB-\d+$/i;
const LEGACY_ADMIN_ENQUIRY_NUMBER_PATTERN = /^ENQ-\d{4}-\d{5}$/i;

/**
 * Build the canonical admin enquiry number from an enquiry_id.
 *
 * Delegates to ReferenceCodeService.buildSerialReferenceCode so the
 * admin enquiry number shares the SAME `BTB-{id}` namespace as every
 * other request/enquiry/booking ID in the system.
 *
 * @param {number} enquiryId - DB autoincrement PK (sequence source)
 * @returns {string} e.g. "BTB-2507"
 */
function buildAdminEnquiryNumber(enquiryId) {
  return buildSerialReferenceCode(enquiryId);
}

/**
 * Build the legacy admin enquiry number from an enquiry_id and its creation date.
 * Maintained for backward compatibility with existing admin enquiries.
 *
 * @param {number} enquiryId  - DB autoincrement PK
 * @param {Date|string} [createdAt] - creation date (supplies the YYYY part)
 * @returns {string} e.g. "ENQ-2026-00123"
 */
function buildLegacyAdminEnquiryNumber(enquiryId, createdAt) {
  if (!enquiryId || !Number.isFinite(Number(enquiryId)) || Number(enquiryId) <= 0) {
    throw new Error('enquiryId is required to build a canonical admin enquiry number');
  }

  let date = new Date();
  if (createdAt) {
    const parsed = new Date(createdAt);
    if (!Number.isNaN(parsed.getTime())) date = parsed;
  }

  const yyyy = date.getUTCFullYear();
  const paddedId = String(enquiryId).padStart(5, '0');

  return `ENQ-${yyyy}-${paddedId}`;
}

/**
 * Validate whether a string is a canonical admin enquiry number (BTB-{id}).
 * @param {string} value
 * @returns {boolean}
 */
function isCanonicalAdminEnquiryNumber(value) {
  if (!value || typeof value !== 'string') return false;
  return ADMIN_ENQUIRY_NUMBER_PATTERN.test(value.trim());
}

/**
 * Validate whether a string is a legacy admin enquiry number (ENQ-YYYY-XXXXX).
 * @param {string} value
 * @returns {boolean}
 */
function isLegacyAdminEnquiryNumber(value) {
  if (!value || typeof value !== 'string') return false;
  return LEGACY_ADMIN_ENQUIRY_NUMBER_PATTERN.test(value.trim());
}

/**
 * Normalize a user-supplied admin enquiry identifier for lookup.
 * Accepts bare serials, prefixed codes, and legacy ENQ formats.
 *
 * @param {string} value
 * @returns {string|null} - normalized code, or null if empty/unrecognisable
 */
function normalizeAdminEnquiryIdentifier(value) {
  if (!value) return null;
  const { normalizeReferenceCode } = require('./ReferenceCodeService');
  const normalized = normalizeReferenceCode(value);
  return normalized || null;
}

module.exports = {
  ADMIN_ENQUIRY_NUMBER_PATTERN,
  LEGACY_ADMIN_ENQUIRY_NUMBER_PATTERN,
  buildAdminEnquiryNumber,
  buildLegacyAdminEnquiryNumber,
  isCanonicalAdminEnquiryNumber,
  isLegacyAdminEnquiryNumber,
  normalizeAdminEnquiryIdentifier,
};
