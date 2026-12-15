/**
 * places/config.js
 * ---------------------------------------------------------------------------
 * Single source of truth for the pan-India location autocomplete system.
 *
 * Every value is read from the environment at call time (never captured once
 * at require time) so tests can exercise circuit-breaker, provider and cache
 * behaviour by changing env vars without reloading the module.
 */

'use strict';

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

const DEFAULTS = Object.freeze({
  minQueryLength: 2,
  maxQueryLength: 120,
  maxResults: 10,

  autocompleteTtlMs: 24 * HOUR_MS,
  detailsTtlMs: 30 * DAY_MS,
  // Reverse results are keyed on coordinates rounded to 4dp (~11m), so a
  // week is safe: the same device revisiting the same spot must not re-bill
  // the provider, and street-level labels do not churn within days.
  reverseGeocodeTtlMs: 7 * DAY_MS,
  ipLocationTtlMs: 24 * HOUR_MS,

  upstreamTimeoutMs: 3000,
  retryDelayMs: 200,
  retryJitterMs: 100,

  circuitFailureThreshold: 5,
  circuitWindowMs: 30 * 1000,
  circuitResetMs: 60 * 1000,

  biharCenter: Object.freeze({ lat: 25.5941, lng: 85.1376 }),
  biharRadiusMeters: 50000,

  autocompleteRateLimit: 60,
  detailsRateLimit: 20,
  rateLimitWindowMs: 60 * 1000,

  memoryCacheMaxEntries: 10000,
});

function envInt(name, fallback) {
  const raw = process.env[name];
  if (raw === undefined || raw === null || raw === '') return fallback;
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

function getConfig() {
  return {
    ...DEFAULTS,
    provider: getProviderName(),
    redisUrl: process.env.REDIS_URL || null,
    googleApiKey:
      process.env.GOOGLE_PLACES_API_KEY ||
      process.env.GOOGLE_MAPS_API_KEY ||
      null,
    mapplsAccessToken: process.env.MAPPLS_ACCESS_TOKEN || null,
    mapplsClientId: process.env.MAPPLS_CLIENT_ID || null,
    mapplsClientSecret: process.env.MAPPLS_CLIENT_SECRET || null,
    mapplsAutosuggestUrl:
      process.env.MAPPLS_AUTOSUGGEST_URL ||
      'https://atlas.mappls.com/api/places/search/json',
    mapplsDetailsUrl:
      process.env.MAPPLS_DETAILS_URL ||
      'https://atlas.mappls.com/api/places/detail',
    mapplsReverseUrl:
      process.env.MAPPLS_REVERSE_URL ||
      'https://atlas.mappls.com/api/places/reverse-geocode',
    mapplsTokenUrl:
      process.env.MAPPLS_TOKEN_URL ||
      'https://outpost.mappls.com/api/security/oauth/token',
    googleAutocompleteUrl:
      process.env.GOOGLE_PLACES_AUTOCOMPLETE_URL ||
      'https://places.googleapis.com/v1/places:autocomplete',
    googleDetailsBaseUrl:
      process.env.GOOGLE_PLACES_DETAILS_BASE_URL ||
      'https://places.googleapis.com/v1/places',
    googleGeocodeUrl:
      process.env.GOOGLE_GEOCODE_URL ||
      'https://maps.googleapis.com/maps/api/geocode/json',
    // Optional IP-geolocation upstream for GET /ip-location. A URL template
    // containing "{ip}" (e.g. https://ipapi.co/{ip}/json/) or a base URL the
    // IP is appended to. Unset in local dev: loopback/private IPs (and any
    // lookup failure) resolve to the Patna/Bihar regional bias instead.
    ipGeolocationUrl: process.env.PLACES_IP_GEOLOCATION_URL || null,
    autocompleteRateLimit: envInt(
      'PLACES_AUTOCOMPLETE_RATE_LIMIT',
      DEFAULTS.autocompleteRateLimit
    ),
    detailsRateLimit: envInt(
      'PLACES_DETAILS_RATE_LIMIT',
      DEFAULTS.detailsRateLimit
    ),
    rateLimitWindowMs: envInt(
      'PLACES_RATE_LIMIT_WINDOW_MS',
      DEFAULTS.rateLimitWindowMs
    ),
    upstreamTimeoutMs: envInt(
      'PLACES_UPSTREAM_TIMEOUT_MS',
      DEFAULTS.upstreamTimeoutMs
    ),
    circuitFailureThreshold: envInt(
      'PLACES_CIRCUIT_FAILURE_THRESHOLD',
      DEFAULTS.circuitFailureThreshold
    ),
    circuitWindowMs: envInt(
      'PLACES_CIRCUIT_WINDOW_MS',
      DEFAULTS.circuitWindowMs
    ),
    circuitResetMs: envInt(
      'PLACES_CIRCUIT_RESET_MS',
      DEFAULTS.circuitResetMs
    ),
    autocompleteTtlMs: envInt(
      'PLACES_AUTOCOMPLETE_TTL_MS',
      DEFAULTS.autocompleteTtlMs
    ),
    detailsTtlMs: envInt('PLACES_DETAILS_TTL_MS', DEFAULTS.detailsTtlMs),
    reverseGeocodeTtlMs: envInt(
      'PLACES_REVERSE_TTL_MS',
      DEFAULTS.reverseGeocodeTtlMs
    ),
    ipLocationTtlMs: envInt(
      'PLACES_IP_LOCATION_TTL_MS',
      DEFAULTS.ipLocationTtlMs
    ),
    memoryCacheMaxEntries: envInt(
      'PLACES_MEMORY_CACHE_MAX',
      DEFAULTS.memoryCacheMaxEntries
    ),
  };
}

function getProviderName() {
  return String(process.env.PLACES_PROVIDER || 'google')
    .trim()
    .toLowerCase();
}

module.exports = {
  DEFAULTS,
  getConfig,
  getProviderName,
};
