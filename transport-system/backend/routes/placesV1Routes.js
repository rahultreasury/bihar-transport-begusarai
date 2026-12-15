/**
 * routes/placesV1Routes.js
 * ---------------------------------------------------------------------------
 * Versioned location autocomplete and place resolution for the Pickup / Drop
 * booking bar, mounted at /api/v1/places.
 *
 * This is a thin HTTP boundary over the production place stack:
 *   • services/places/service   — orchestration (cache, circuit breaker,
 *                                 provider, local gazetteer fallback)
 *   • middleware/placesRateLimit — per-IP sliding windows
 *   • middleware/placesCors      — strict CORS allowlist
 *
 * All geo-provider calls are proxied server-side: the browser never sees a
 * Google/Mappls key. Every error answers with the standardised envelope:
 *   { error: { code, message, requestId } }
 *
 * This is a NEW namespace: /api/places (legacy mobile contract) is untouched.
 */

'use strict';

const express = require('express');
const crypto = require('crypto');
const asyncHandler = require('../middleware/asyncHandler');

const service = require('../services/places/service');
const { PlacesError } = require('../services/places/errors');
const { parseRequiredLatLng } = require('../services/places/query');
const {
  autocompleteLimiter,
  detailsLimiter,
} = require('../middleware/placesRateLimit');
const { placesCors } = require('../middleware/placesCors');

const router = express.Router();

// Strict CORS for this public namespace before rate limiting.
router.use(placesCors);

/**
 * Client IP for the IP-location fallback. Behind a proxy the real client is
 * the FIRST hop in `x-forwarded-for` (later hops are proxies themselves);
 * fall back to Express' `req.ip` / the socket address.
 */
function extractClientIp(req) {
  const forwarded = req.headers?.['x-forwarded-for'];
  const firstForwarded = Array.isArray(forwarded)
    ? forwarded[0]
    : String(forwarded || '').split(',')[0];

  const ip = String(firstForwarded || '').trim() || req.ip || req.socket?.remoteAddress || '';
  return ip.replace(/^::ffff:/i, '').split('%')[0].trim();
}

/**
 * Convert a thrown PlacesError / ProviderError into the standardised error
 * envelope and reply. Every route handler delegates to this so an upstream
 * outage can never leak a stack trace or an HTML page.
 */
function handleError(err, req, res) {
  const requestId = req.id || crypto.randomUUID();

  let statusCode = 500;
  let code = 'INTERNAL_ERROR';
  let message = 'Internal server error';

  if (err) {
    if (typeof err.status === 'number') statusCode = err.status;
    if (err.code) code = err.code;
    if (err.message) message = err.message;
  }

  res.setHeader('X-Request-Id', String(requestId));
  return res.status(statusCode).json({
    error: { code, message, requestId: String(requestId) },
  });
}

/**
 * GET /api/v1/places/autocomplete?q=&sessionToken=<uuid>&lat=&lng=
 *
 * Query contract:
 *   q            required, 2–120 chars after control-character stripping
 *   sessionToken required UUID v4 (one per typing session, rotated on select)
 *   lat/lng      optional user coordinates for geo-biasing
 *
 * 200 { suggestions: PlaceSuggestion[], source: 'cache' | 'upstream' }
 */
router.get(
  '/autocomplete',
  autocompleteLimiter,
  asyncHandler(async (req, res) => {
    const { q, sessionToken, lat, lng } = req.query;

    let result;
    try {
      result = await service.autocomplete({
        q,
        sessionToken,
        lat: lat == null || lat === '' ? null : Number(lat),
        lng: lng == null || lng === '' ? null : Number(lng),
        requestId: req.id,
      });
    } catch (err) {
      return handleError(err, req, res);
    }

    return res.status(200).json({
      suggestions: result.suggestions,
      source: result.source,
    });
  })
);

/**
 * GET /api/v1/places/details/:placeId?sessionToken=<uuid>
 *
 * Canonical geometry + structured address components for a selected place.
 */
router.get(
  '/details/:placeId',
  detailsLimiter,
  asyncHandler(async (req, res) => {
    let result;
    try {
      result = await service.details({
        placeId: req.params.placeId,
        sessionToken: req.query.sessionToken,
        requestId: req.id,
      });
    } catch (err) {
      return handleError(err, req, res);
    }

    return res.status(200).json({ location: result.location });
  })
);

/**
 * GET /api/v1/places/reverse?lat=&lng=&sessionToken=<uuid>
 *
 * Reverse-geocode the device's current coordinates (backs "Use current
 * location" on the Pickup field).
 */
router.get(
  '/reverse',
  detailsLimiter,
  asyncHandler(async (req, res) => {
    // Strict required-coordinate validation BEFORE Number(): missing/empty
    // params, non-numeric text and out-of-range values are all a 400.
    // (`Number('') === 0` must never pass as a valid latitude.)
    const parsed = parseRequiredLatLng(req.query.lat, req.query.lng);
    if (!parsed.ok) {
      return handleError(
        new PlacesError(
          'INVALID_COORDINATES',
          'Valid lat (-90 to 90) and lng (-180 to 180) are required.',
          400
        ),
        req,
        res
      );
    }

    let result;
    try {
      result = await service.reverse({
        lat: parsed.lat,
        lng: parsed.lng,
        sessionToken: req.query.sessionToken,
        requestId: req.id,
      });
    } catch (err) {
      return handleError(err, req, res);
    }

    return res.status(200).json({ location: result.location });
  })
);

/**
 * GET /api/v1/places/ip-location
 *
 * Approximate city detection from the client IP. Backs the browser
 * geolocation fallback (POSITION_UNAVAILABLE / TIMEOUT on GPS-less
 * laptops): the frontend gives this call 2500ms before showing its
 * "type your pickup city" message. No sessionToken — the caller is
 * identified by IP, and this can fire before any typing session exists.
 *
 * 200 { approximate: true, location: ResolvedLocation }
 */
router.get(
  '/ip-location',
  detailsLimiter,
  asyncHandler(async (req, res) => {
    let result;
    try {
      result = await service.ipLocation({
        ip: extractClientIp(req),
        requestId: req.id,
      });
    } catch (err) {
      return handleError(err, req, res);
    }

    return res.status(200).json({
      approximate: true,
      location: result.location,
    });
  })
);

// Router-level error handler: asyncHandler forwards thrown errors here.
router.use((err, _req, res, _next) => {
  handleError(err, { id: undefined }, res);
});

module.exports = router;
module.exports.extractClientIp = extractClientIp;
