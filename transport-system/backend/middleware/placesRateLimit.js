/**
 * middleware/placesRateLimit.js
 * ---------------------------------------------------------------------------
 * Sliding-window rate limit per client IP.
 *
 * The contract is deliberately exact:
 *   /autocomplete  60 requests / 60s
 *   /details       20 requests / 60s  (also /reverse)
 *
 * express-rate-limit's default store is a fixed window; this implementation
 * keeps the timestamps of the last `max` requests and evicts anything older
 * than `windowMs`, so a burst at the end of one minute cannot be doubled up
 * with a burst at the start of the next.
 */

'use strict';

const crypto = require('crypto');

const { getConfig } = require('../services/places/config');

const stores = new Set();

function clientIp(req) {
  const raw = req.ip || req.socket?.remoteAddress || 'unknown';
  // Normalise IPv4-mapped IPv6 so ::ffff:1.2.3.4 and 1.2.3.4 share a bucket.
  return String(raw).replace(/^::ffff:/, '');
}

/**
 * @param {{ max: number, windowMs: number, bucket: string }} options
 * @returns {import('express').RequestHandler}
 */
function createSlidingWindowRateLimiter({ max, windowMs, bucket }) {
  /** @type {Map<string, number[]>} */
  const hits = new Map();
  stores.add(hits);

  const cleanup = setInterval(() => {
    const now = Date.now();
    for (const [key, timestamps] of hits) {
      while (timestamps.length && now - timestamps[0] >= windowMs) {
        timestamps.shift();
      }
      if (timestamps.length === 0) hits.delete(key);
    }
  }, Math.max(60_000, windowMs));
  if (typeof cleanup.unref === 'function') cleanup.unref();

  return function placesRateLimiter(req, res, next) {
    if (req.method === 'OPTIONS') return next();

    const now = Date.now();
    const key = `${bucket}:${clientIp(req)}`;
    const timestamps = hits.get(key) || [];

    while (timestamps.length && now - timestamps[0] >= windowMs) {
      timestamps.shift();
    }

    const resetAt = timestamps.length
      ? Math.ceil((timestamps[0] + windowMs) / 1000)
      : Math.ceil((now + windowMs) / 1000);

    res.setHeader('RateLimit-Limit', String(max));
    res.setHeader('RateLimit-Reset', String(resetAt));

    if (timestamps.length >= max) {
      const retryAfter = Math.max(1, Math.ceil((timestamps[0] + windowMs - now) / 1000));
      res.setHeader('RateLimit-Remaining', '0');
      res.setHeader('Retry-After', String(retryAfter));
      const requestId = req.id || res.getHeader('X-Request-Id') || crypto.randomUUID();
      res.setHeader('X-Request-Id', String(requestId));
      return res.status(429).json({
        error: {
          code: 'RATE_LIMITED',
          message: 'Too many location requests. Please wait a moment and try again.',
          requestId: String(requestId),
        },
      });
    }

    timestamps.push(now);
    hits.set(key, timestamps);
    res.setHeader('RateLimit-Remaining', String(Math.max(0, max - timestamps.length)));
    return next();
  };
}

const config = getConfig();

const autocompleteLimiter = createSlidingWindowRateLimiter({
  max: config.autocompleteRateLimit,
  windowMs: config.rateLimitWindowMs,
  bucket: 'places:ac',
});

const detailsLimiter = createSlidingWindowRateLimiter({
  max: config.detailsRateLimit,
  windowMs: config.rateLimitWindowMs,
  bucket: 'places:det',
});

function resetForTests() {
  for (const store of stores) store.clear();
}

module.exports = {
  createSlidingWindowRateLimiter,
  autocompleteLimiter,
  detailsLimiter,
  clientIp,
  resetForTests,
};
