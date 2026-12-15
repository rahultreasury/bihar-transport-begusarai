/**
 * places/query.js
 * ---------------------------------------------------------------------------
 * Input normalisation, deterministic cache keys and session-token validation.
 * Pure functions only — no I/O — so they are trivially unit-testable.
 */

'use strict';

const { getConfig } = require('./config');

// C0/C1 controls except the whitespace controls (\t \n \r), which the
// whitespace collapse below turns into single spaces. Other controls are
// deleted rather than replaced: "pat\u0001na" must become "patna".
const CONTROL_CHARS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F]/g;
const UUID_V4 =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/**
 * Remove C0/C1 control characters and collapse runs of whitespace.
 * @param {unknown} value
 * @returns {string}
 */
function sanitizeText(value) {
  return String(value ?? '')
    .replace(CONTROL_CHARS, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Strict query normalisation for the v1 contract: reject empty, <2 char and
 * >120 char queries. The returned value preserves case (Google benefits from
 * it) but has control characters removed and whitespace collapsed.
 *
 * @param {unknown} value
 * @returns {{ ok: true, value: string, normalized: string } | { ok: false, reason: 'EMPTY'|'TOO_SHORT'|'TOO_LONG' }}
 */
function validateQuery(value) {
  const config = getConfig();
  const sanitized = sanitizeText(value);

  if (!sanitized) return { ok: false, reason: 'EMPTY' };
  if (sanitized.length < config.minQueryLength) {
    return { ok: false, reason: 'TOO_SHORT' };
  }
  if (sanitized.length > config.maxQueryLength) {
    return { ok: false, reason: 'TOO_LONG' };
  }

  return {
    ok: true,
    value: sanitized,
    normalized: normalizedQueryKey(sanitized),
  };
}

/**
 * Lowercase + collapse spaces. This is the ONLY form allowed in a cache key:
 * "Patna ", "patna" and " PATNA  " must all hit the same entry.
 *
 * @param {unknown} value
 * @returns {string}
 */
function normalizedQueryKey(value) {
  return sanitizeText(value).toLowerCase();
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function isValidLatLng(lat, lng) {
  return (
    typeof lat === 'number' &&
    typeof lng === 'number' &&
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    Math.abs(lat) <= 90 &&
    Math.abs(lng) <= 180
  );
}

/**
 * Parse optional lat/lng query params.
 * Absent pair  -> { ok: true, lat: null, lng: null }
 * Malformed    -> { ok: false }
 *
 * @param {unknown} latRaw
 * @param {unknown} lngRaw
 * @returns {{ ok: true, lat: number|null, lng: number|null } | { ok: false }}
 */
function parseOptionalLatLng(latRaw, lngRaw) {
  const latMissing = latRaw === undefined || latRaw === null || latRaw === '';
  const lngMissing = lngRaw === undefined || lngRaw === null || lngRaw === '';

  if (latMissing && lngMissing) return { ok: true, lat: null, lng: null };
  if (latMissing !== lngMissing) return { ok: false };

  const lat = typeof latRaw === 'number' ? latRaw : Number(latRaw);
  const lng = typeof lngRaw === 'number' ? lngRaw : Number(lngRaw);

  if (!isValidLatLng(lat, lng)) return { ok: false };
  return { ok: true, lat, lng };
}

/**
 * Google session tokens are UUID v4. Validate the exact shape; a random
 * string is not a session and would silently break billing aggregation.
 *
 * @param {unknown} value
 * @returns {string|null}
 */
function parseSessionToken(value) {
  if (typeof value !== 'string') return null;
  const token = value.trim();
  return UUID_V4.test(token) ? token : null;
}

/**
 * Coarse bucket for the optional geo bias. The upstream radius is fixed at
 * 50 km, so ~1 km buckets are more than precise enough and much more cacheable
 * than raw device coordinates.
 *
 * @param {number|null} lat
 * @param {number|null} lng
 * @returns {string}
 */
function biasBucket(lat, lng) {
  if (!isValidLatLng(lat, lng)) return 'bihar';
  return `${lat.toFixed(2)},${lng.toFixed(2)}`;
}

/**
 * @param {string} query normalised query
 * @param {number|null} lat
 * @param {number|null} lng
 * @returns {string} `places:ac:v1:<normalized_q>:<bias_bucket>`
 */
function buildAutocompleteCacheKey(query, lat, lng) {
  return `places:ac:v1:${normalizedQueryKey(query)}:${biasBucket(lat, lng)}`;
}

/**
 * @param {string} placeId
 * @returns {string} `places:det:v1:<placeId>`
 */
function buildDetailsCacheKey(placeId) {
  return `places:det:v1:${String(placeId).trim()}`;
}

/**
 * Coordinates are rounded to 4 decimal places (~11m) before keying, so GPS
 * jitter around one spot shares a single cache entry instead of missing on
 * every reading: `places:rev:v1:<lat4>:<lng4>`.
 *
 * @param {number} lat
 * @param {number} lng
 * @returns {string}
 */
function buildReverseCacheKey(lat, lng) {
  return `places:rev:v1:${Number(lat).toFixed(4)}:${Number(lng).toFixed(4)}`;
}

/**
 * IP-geolocation results are keyed by the (normalised) client IP.
 *
 * @param {string} ip
 * @returns {string} `places:ip:v1:<ip>`
 */
function buildIpLocationCacheKey(ip) {
  return `places:ip:v1:${String(ip || 'unknown')}`;
}

/**
 * Strictly parse REQUIRED lat/lng query params (the /reverse contract).
 * Missing, empty, non-numeric or out-of-range input is a 400 — notably
 * `Number('') === 0` must never sneak through as a valid coordinate.
 *
 * @param {unknown} latRaw
 * @param {unknown} lngRaw
 * @returns {{ ok: true, lat: number, lng: number } | { ok: false }}
 */
function parseRequiredLatLng(latRaw, lngRaw) {
  const parse = (raw) => {
    if (raw === undefined || raw === null) return NaN;
    const text = String(raw).trim();
    if (!text) return NaN;
    return Number(text);
  };

  const lat = parse(latRaw);
  const lng = parse(lngRaw);

  if (!isValidLatLng(lat, lng)) return { ok: false };
  return { ok: true, lat, lng };
}

/**
 * Validate an opaque place id. We accept Google `ChIJ…` ids, Mappls eLocs and
 * our local `local:<slug>` ids. Reject path separators and control characters
 * so the value can never escape the upstream URL path.
 *
 * @param {unknown} value
 * @returns {string|null}
 */
function parsePlaceId(value) {
  const placeId = sanitizeText(value);
  if (!placeId) return null;
  if (placeId.length > 512) return null;
  if (/[/\\?#]/.test(placeId)) return null;
  return placeId;
}

module.exports = {
  CONTROL_CHARS,
  sanitizeText,
  validateQuery,
  normalizedQueryKey,
  isValidLatLng,
  parseOptionalLatLng,
  parseSessionToken,
  biasBucket,
  buildAutocompleteCacheKey,
  buildDetailsCacheKey,
  buildReverseCacheKey,
  buildIpLocationCacheKey,
  parseRequiredLatLng,
  parsePlaceId,
};
