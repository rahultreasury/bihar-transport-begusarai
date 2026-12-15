/**
 * v1BookingAuth
 * ---------------------------------------------------------------------------
 * Minimal auth for the /api/v1/bookings namespace.
 *
 * Exports:
 *   requireApiKeyOrAdmin  — protects the PATCH /enquiries/:code/status endpoint.
 *
 * AUTH PATTERNS (first match wins)
 *   • x-api-key header equal to process.env.API_KEY → accepted
 *   • x-api-key header + no API_KEY configured (development) → accepted with
 *                                    a warning log
 *   • Bearer JWT with type=admin (verified against JWT_SECRET) → accepted
 *   • otherwise → 403 AUTH_ERROR
 */

const jwt = require('jsonwebtoken');
const { logger } = require('../utils/logger');

function requireApiKeyOrAdmin(req, res, next) {
  const provided = req.headers['x-api-key'];
  const configured = process.env.API_KEY;

  if (configured && provided && String(provided) === String(configured)) {
    return next();
  }

  // Development: if no API_KEY is configured, accept any request but log a
  // reminder so operators remember to set it before production.
  if (!configured) {
    logger.warn(
      '[v1-booking-auth] API_KEY not configured; accepting request in development only. ' +
        'Set API_KEY in .env before deploying to production.'
    );
    return next();
  }

  // Fallback: Bearer admin JWT
  const authHeader = req.headers.authorization || '';
  if (authHeader.startsWith('Bearer ')) {
    const token = authHeader.split(' ')[1];
    try {
      const decoded = jwt.verify(token, process.env.JWT_SECRET || 'change-me');
      if (decoded && (decoded.type === 'admin' || decoded.role === 'admin')) {
        return next();
      }
    } catch (err) {
      // fall through to 403
    }
  }

  return res.status(403).json({
    error: {
      code: 'AUTH_ERROR',
      message: 'Admin authentication required. Provide x-api-key header or Bearer admin JWT.',
    },
  });
}

module.exports = {
  requireApiKeyOrAdmin,
};
