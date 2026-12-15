/**
 * utils/validation.js
 * ---------------------------------------------------------------------------
 * Small, reusable validation helpers shared by the /api/v1/bookings routes.
 * Pure functions — no Express req/res required.
 */

const crypto = require('crypto');

/**
 * Generate a deterministic UUID v4–style key from a string so concurrent
 * checkout sessions never collide on the idempotency key.
 */
function makeDeterministicIdempotencyKey(fingerprint) {
  const hash = crypto.createHash('sha256').update(fingerprint).digest('hex');
  return (
    hash.slice(0, 8) +
    '-' +
    hash.slice(8, 12) +
    '-' +
    hash.slice(12, 16) +
    '-' +
    hash.slice(16, 20) +
    '-' +
    hash.slice(20, 32)
  );
}

module.exports = {
  makeDeterministicIdempotencyKey,
};
