/**
 * middleware/placesCors.js
 * ---------------------------------------------------------------------------
 * Strict CORS for the public location API.
 *
 * The application-wide CORS policy is intentionally broad in development. This
 * router opts into an explicit allowlist instead:
 *
 *   PLACES_CORS_ORIGINS  (comma-separated, highest priority)
 *   FRONTEND_URLS        (comma-separated)
 *   FRONTEND_URL         (single)
 *   development defaults: http://localhost:5173, http://localhost:5174
 *
 * Requests without an Origin header (mobile apps, curl, server-to-server) are
 * allowed: the API key is still server-side and rate limiting still applies.
 */

'use strict';

const crypto = require('crypto');

const { logger } = require('../utils/logger');

function configuredOrigins() {
  const raw =
    process.env.PLACES_CORS_ORIGINS ||
    process.env.FRONTEND_URLS ||
    process.env.FRONTEND_URL ||
    '';

  const origins = raw
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

  if (process.env.NODE_ENV !== 'production') {
    origins.push('http://localhost:5173', 'http://localhost:5174');
    origins.push('http://127.0.0.1:5173', 'http://127.0.0.1:5174');
  }

  return new Set(origins);
}

function isOriginAllowed(origin) {
  if (!origin) return true;
  if (String(process.env.PLACES_CORS_ALLOW_ALL || '').toLowerCase() === 'true') {
    return true;
  }
  return configuredOrigins().has(origin);
}

function placesCors(req, res, next) {
  const origin = req.headers.origin;

  res.setHeader('Vary', 'Origin');

  if (!isOriginAllowed(origin)) {
    res.removeHeader('Access-Control-Allow-Origin');
    const requestId = req.id || crypto.randomUUID();
    res.setHeader('X-Request-Id', String(requestId));
    logger.warn(
      {
        requestId,
        endpoint: req.path,
        httpStatus: 403,
        errorCode: 'CORS_ORIGIN_DENIED',
        origin,
        ip: req.ip,
      },
      'places_request_error'
    );
    return res.status(403).json({
      error: {
        code: 'CORS_ORIGIN_DENIED',
        message: 'This origin is not allowed to use the location API.',
        requestId: String(requestId),
      },
    });
  }

  if (origin) {
    res.setHeader('Access-Control-Allow-Origin', origin);
  }
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-Request-Id');
  res.setHeader('Access-Control-Max-Age', '600');

  if (req.method === 'OPTIONS') {
    return res.status(204).end();
  }

  return next();
}

module.exports = {
  placesCors,
  configuredOrigins,
  isOriginAllowed,
};
