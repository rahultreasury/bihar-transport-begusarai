/**
 * places/service.js
 * ---------------------------------------------------------------------------
 * Orchestration layer. This is the only module that knows about
 * cache + circuit breaker + provider + fallback together.
 *
 * Guarantees:
 *  • A cached autocomplete result is returned in ~1ms and never calls upstream.
 *  • An open circuit returns the local gazetteer instantly — the booking bar
 *    still produces suggestions.
 *  • Cache keys are deterministic: "patna", "Patna " and " PATNA  " share one
 *    entry and one upstream bill.
 *  • No upstream error is ever allowed to crash the process or leak a key.
 */

'use strict';

const axios = require('axios');

const { logger } = require('../../utils/logger');

const { getConfig } = require('./config');
const { PlacesError, toProviderError, isRetryableError } = require('./errors');
const cache = require('./cache');
const circuitBreaker = require('./circuitBreaker');
const {
  validateQuery,
  parseSessionToken,
  parsePlaceId,
  parseOptionalLatLng,
  buildAutocompleteCacheKey,
  buildDetailsCacheKey,
  buildReverseCacheKey,
  buildIpLocationCacheKey,
  isValidLatLng,
} = require('./query');
const { rankSuggestions } = require('./ranking');
const {
  toPlaceSuggestion,
  toResolvedLocation,
} = require('./mapping');
const {
  searchLocalPlaces,
  getLocalPlace,
  nearestLocalPlace,
  localPlaceToResolved,
} = require('./localDataset');
const { getProvider } = require('./providers');

function assertSessionToken(sessionToken) {
  const token = parseSessionToken(sessionToken);
  if (!token) {
    throw new PlacesError(
      'INVALID_SESSION_TOKEN',
      'A valid sessionToken (UUID v4) is required for location search.',
      400
    );
  }
  return token;
}

function logPlacesEvent(event) {
  const payload = {
    endpoint: event.endpoint || 'places',
    requestId: event.requestId || null,
    normalizedQueryLength: event.normalizedQueryLength,
    cacheHit: Boolean(event.cacheHit),
    cacheStatus: event.cacheHit ? 'hit' : 'miss',
    upstreamLatencyMs: event.upstreamLatencyMs,
    httpStatus: event.httpStatus || 200,
    source: event.source,
    provider: event.provider,
    fallback: Boolean(event.fallback),
    errorCode: event.errorCode,
  };

  if (event.errorCode) logger.warn(payload, 'places_request');
  else logger.info(payload, 'places_request');
}

function localAutocomplete(query, lat, lng, limit) {
  return searchLocalPlaces(query, { lat, lng, limit });
}

/**
 * @param {object} params
 * @param {string} params.q
 * @param {number|null} params.lat
 * @param {number|null} params.lng
 * @param {string} params.sessionToken
 * @param {string} [params.requestId]
 * @returns {Promise<{ suggestions: Array<object>, source: 'cache'|'upstream' }>}
 */
async function autocomplete({ q, lat = null, lng = null, sessionToken, requestId }) {
  const config = getConfig();

  const validation = validateQuery(q);
  if (!validation.ok) {
    const messages = {
      EMPTY: 'q is required.',
      TOO_SHORT: `q must be at least ${config.minQueryLength} characters.`,
      TOO_LONG: `q must be at most ${config.maxQueryLength} characters.`,
    };
    throw new PlacesError(
      'INVALID_QUERY',
      messages[validation.reason],
      400,
      { reason: validation.reason }
    );
  }

  const token = assertSessionToken(sessionToken);

  // Optional geo-bias coordinates must arrive as a valid pair: a lone or
  // non-numeric lat/lng is a client bug, not a silently-unbiased search.
  const parsedBias = parseOptionalLatLng(lat, lng);
  if (!parsedBias.ok) {
    throw new PlacesError(
      'INVALID_COORDINATES',
      'Valid lat and lng must be supplied together.',
      400
    );
  }
  lat = parsedBias.lat;
  lng = parsedBias.lng;

  const query = validation.value;
  const cacheKey = buildAutocompleteCacheKey(query, lat, lng);

  const cached = await cache.get(cacheKey);
  if (cached) {
    logPlacesEvent({
      endpoint: 'places/autocomplete',
      requestId,
      normalizedQueryLength: validation.normalized.length,
      cacheHit: true,
      upstreamLatencyMs: 0,
      source: 'cache',
      provider: getConfig().provider,
    });
    return { suggestions: cached, source: 'cache' };
  }

  if (circuitBreaker.isOpen()) {
    const suggestions = localAutocomplete(query, lat, lng, config.maxResults);
    logPlacesEvent({
      endpoint: 'places/autocomplete',
      requestId,
      normalizedQueryLength: validation.normalized.length,
      cacheHit: false,
      upstreamLatencyMs: 0,
      source: 'cache',
      provider: getConfig().provider,
      fallback: true,
    });
    // The contract exposes cache|upstream. The gazetteer is a local read-only
    // index, i.e. a local cache; `fallback` is logged for operators.
    return { suggestions, source: 'cache' };
  }

  const upstreamStartedAt = Date.now();

  try {
    const provider = getProvider();
    const rawSuggestions = await provider.autocomplete({
      input: query,
      sessionToken: token,
      lat,
      lng,
    });

    const mapped = rawSuggestions
      .map((suggestion) =>
        toPlaceSuggestion({
          placeId: suggestion.placeId,
          primaryText: suggestion.primaryText,
          secondaryText: suggestion.secondaryText,
          types: suggestion.types,
          distanceMeters: suggestion.distanceMeters,
        })
      )
      .filter((suggestion) => suggestion.placeId && suggestion.primaryText);

    let ranked = rankSuggestions(mapped, query, {
      limit: config.maxResults,
    });

    // If tokenisation dropped everything (e.g. a punctuation-only provider
    // result), keep the provider's order rather than returning an empty list.
    if (ranked.length === 0 && mapped.length > 0) {
      ranked = mapped.slice(0, config.maxResults);
    }

    await cache.set(cacheKey, ranked, config.autocompleteTtlMs);
    circuitBreaker.recordSuccess();

    logPlacesEvent({
      endpoint: 'places/autocomplete',
      requestId,
      normalizedQueryLength: validation.normalized.length,
      cacheHit: false,
      upstreamLatencyMs: Date.now() - upstreamStartedAt,
      source: 'upstream',
      provider: provider.name,
    });

    return { suggestions: ranked, source: 'upstream' };
  } catch (error) {
    const normalized = toProviderError(error, 'Autocomplete provider failed');

    if (isRetryableError(error)) {
      circuitBreaker.recordFailure();
    }

    const suggestions = localAutocomplete(query, lat, lng, config.maxResults);

    logPlacesEvent({
      endpoint: 'places/autocomplete',
      requestId,
      normalizedQueryLength: validation.normalized.length,
      cacheHit: false,
      upstreamLatencyMs: Date.now() - upstreamStartedAt,
      source: 'cache',
      provider: getConfig().provider,
      fallback: true,
      errorCode: normalized.code,
    });

    // Fallback is the entire point: a provider outage must not break booking.
    return { suggestions, source: 'cache' };
  }
}

/**
 * @param {object} params
 * @param {string} params.placeId
 * @param {string} params.sessionToken
 * @param {string} [params.requestId]
 * @returns {Promise<{ location: object }>}
 */
async function details({ placeId, sessionToken, requestId }) {
  const config = getConfig();

  const id = parsePlaceId(placeId);
  if (!id) {
    throw new PlacesError('INVALID_PLACE_ID', 'A valid placeId is required.', 400);
  }

  const token = assertSessionToken(sessionToken);
  const cacheKey = buildDetailsCacheKey(id);

  const cached = await cache.get(cacheKey);
  if (cached) {
    logPlacesEvent({
      endpoint: 'places/details',
      requestId,
      cacheHit: true,
      upstreamLatencyMs: 0,
      source: 'cache',
      provider: getConfig().provider,
    });
    return { location: cached };
  }

  const local = getLocalPlace(id);
  if (local) {
    const location = localPlaceToResolved(local);
    await cache.set(cacheKey, location, config.detailsTtlMs);
    logPlacesEvent({
      endpoint: 'places/details',
      requestId,
      cacheHit: false,
      upstreamLatencyMs: 0,
      source: 'cache',
      provider: 'local',
    });
    return { location };
  }

  if (circuitBreaker.isOpen()) {
    throw new PlacesError(
      'PLACES_UNAVAILABLE',
      'Location lookup is temporarily unavailable. Please choose a suggestion from the list.',
      503
    );
  }

  const upstreamStartedAt = Date.now();

  try {
    const provider = getProvider();
    const raw = await provider.details({ placeId: id, sessionToken: token });

    if (!isValidLatLng(raw.lat, raw.lng)) {
      throw new PlacesError(
        'INVALID_PLACE_DETAILS',
        'That location could not be resolved. Please choose another suggestion.',
        502
      );
    }

    const location = toResolvedLocation(raw);
    if (!location.label) {
      location.label = [location.city, location.state].filter(Boolean).join(', ');
    }

    await cache.set(cacheKey, location, config.detailsTtlMs);
    circuitBreaker.recordSuccess();

    logPlacesEvent({
      endpoint: 'places/details',
      requestId,
      cacheHit: false,
      upstreamLatencyMs: Date.now() - upstreamStartedAt,
      source: 'upstream',
      provider: provider.name,
    });

    return { location };
  } catch (error) {
    if (error instanceof PlacesError) throw error;

    const normalized = toProviderError(error, 'Place details provider failed');

    if (isRetryableError(error)) {
      circuitBreaker.recordFailure();
    }

    logPlacesEvent({
      endpoint: 'places/details',
      requestId,
      cacheHit: false,
      upstreamLatencyMs: Date.now() - upstreamStartedAt,
      source: 'cache',
      provider: getConfig().provider,
      errorCode: normalized.code,
    });

    throw new PlacesError(
      'PLACES_UPSTREAM_UNAVAILABLE',
      'That location could not be resolved right now. Please choose another suggestion.',
      502
    );
  }
}

/**
 * @param {object} params
 * @param {number} params.lat
 * @param {number} params.lng
 * @param {string} params.sessionToken
 * @param {string} [params.requestId]
 * @returns {Promise<{ location: object }>}
 */
async function reverse({ lat, lng, sessionToken, requestId }) {
  const config = getConfig();

  if (!isValidLatLng(lat, lng)) {
    throw new PlacesError(
      'INVALID_COORDINATES',
      'Valid lat and lng are required.',
      400
    );
  }

  assertSessionToken(sessionToken);

  // Round to 4dp (~11m) once, up front: the cache key, the provider call and
  // the returned coordinates must all be the same deterministic values, so
  // GPS jitter around one spot is one cache entry instead of many.
  const lat4 = Number(Number(lat).toFixed(4));
  const lng4 = Number(Number(lng).toFixed(4));

  const cacheKey = buildReverseCacheKey(lat4, lng4);
  const cached = await cache.get(cacheKey);
  if (cached) {
    logPlacesEvent({
      endpoint: 'places/reverse',
      requestId,
      cacheHit: true,
      upstreamLatencyMs: 0,
      source: 'cache',
      provider: getConfig().provider,
    });
    return { location: cached };
  }

  const fallbackLocation = () => {
    const nearest = nearestLocalPlace(lat4, lng4);
    // Haversine gate: only claim the nearest town when it is genuinely
    // nearby (<= 50km). Labelling a coordinate 400km away with the wrong
    // city would silently corrupt the priced route.
    if (!nearest || nearest.distanceMeters > 50_000) return null;

    const location = localPlaceToResolved(nearest.place, { lat: lat4, lng: lng4 });
    // The coordinate is the user's, but the label must be honest about the
    // nearest known town when the provider cannot reverse geocode.
    return location;
  };

  if (circuitBreaker.isOpen()) {
    const location = fallbackLocation();
    if (location) {
      await cache.set(cacheKey, location, config.reverseGeocodeTtlMs);
      logPlacesEvent({
        endpoint: 'places/reverse',
        requestId,
        cacheHit: false,
        upstreamLatencyMs: 0,
        source: 'cache',
        provider: 'local',
        fallback: true,
      });
      return { location };
    }

    throw new PlacesError(
      'PLACES_UNAVAILABLE',
      'Location lookup is temporarily unavailable. Please type your location.',
      503
    );
  }

  const upstreamStartedAt = Date.now();

  try {
    const provider = getProvider();
    const raw = await provider.reverseGeocode({ lat: lat4, lng: lng4 });
    const location = toResolvedLocation({ ...raw, lat: lat4, lng: lng4 });

    if (!location.label) {
      location.label = [location.city, location.state].filter(Boolean).join(', ');
    }

    await cache.set(cacheKey, location, config.reverseGeocodeTtlMs);
    circuitBreaker.recordSuccess();

    logPlacesEvent({
      endpoint: 'places/reverse',
      requestId,
      cacheHit: false,
      upstreamLatencyMs: Date.now() - upstreamStartedAt,
      source: 'upstream',
      provider: provider.name,
    });

    return { location };
  } catch (error) {
    const normalized = toProviderError(error, 'Reverse geocode provider failed');

    if (isRetryableError(error)) {
      circuitBreaker.recordFailure();
    }

    const location = fallbackLocation();

    logPlacesEvent({
      endpoint: 'places/reverse',
      requestId,
      cacheHit: false,
      upstreamLatencyMs: Date.now() - upstreamStartedAt,
      source: 'cache',
      provider: getConfig().provider,
      fallback: true,
      errorCode: normalized.code,
    });

    if (location) {
      await cache.set(cacheKey, location, config.reverseGeocodeTtlMs);
      return { location };
    }

    throw new PlacesError(
      'PLACES_UPSTREAM_UNAVAILABLE',
      'Could not resolve that location right now. Please type it instead.',
      502
    );
  }
}

const IP_FALLBACK_RADIUS_METERS = 50_000;

function normalizeIp(ip) {
  const text = String(ip || '').trim().replace(/^\[/, '').replace(/\]$/, '');
  // Strip an IPv4-mapped prefix (::ffff:1.2.3.4) and any :port suffix left
  // behind by a proxy header, then keep only the address itself.
  const withoutMapped = text.replace(/^::ffff:/i, '');
  const withoutPort = withoutMapped.includes('.') && withoutMapped.split('.').length === 4
    ? withoutMapped.split(':')[0]
    : withoutMapped;
  return withoutPort.trim().toLowerCase();
}

function isLocalOrPrivateIp(ip) {
  const normalized = normalizeIp(ip);
  if (!normalized || normalized === 'unknown') return true;
  if (normalized === '::1' || normalized === '127.0.0.1' || normalized.startsWith('127.')) {
    return true;
  }
  if (normalized.startsWith('10.')) return true;
  if (normalized.startsWith('192.168.')) return true;
  const match172 = normalized.match(/^172\.(\d{1,3})\./);
  if (match172) {
    const second = Number(match172[1]);
    if (second >= 16 && second <= 31) return true;
  }
  if (normalized.startsWith('fc') || normalized.startsWith('fd')) return true;
  return false;
}

function regionalBiasLocation() {
  const patna =
    getLocalPlace('local:patna-bihar') ||
    nearestLocalPlace(25.5941, 85.1376).place;
  return localPlaceToResolved(patna);
}

function locationFromIpPayload(payload, ip) {
  if (!payload || typeof payload !== 'object') return null;

  const lat = Number(payload.lat ?? payload.latitude);
  const lng = Number(payload.lng ?? payload.lon ?? payload.longitude);
  if (!isValidLatLng(lat, lng)) return null;

  const nearest = nearestLocalPlace(lat, lng);
  const nearPlace =
    nearest && nearest.distanceMeters <= IP_FALLBACK_RADIUS_METERS ? nearest.place : null;

  const city = String(payload.city || nearPlace?.city || '').trim();
  const state = String(
    payload.region || payload.regionName || payload.state || nearPlace?.state || ''
  ).trim();
  const pincode = String(payload.postal || payload.zip || nearPlace?.pincode || '').trim();
  const label = [city, state].filter(Boolean).join(', ');

  if (!city && !label) return null;

  return {
    placeId: nearPlace ? nearPlace.id : `ip:${normalizeIp(ip)}`,
    label: label || city,
    city: city || nearPlace?.city || label,
    ...(nearPlace?.district && nearPlace.district !== city
      ? { district: nearPlace.district }
      : {}),
    state,
    ...(pincode ? { pincode } : {}),
    lat,
    lng,
  };
}

/**
 * Approximate location from the client IP — the last-resort fallback behind
 * "Use current location" when the browser cannot produce coordinates
 * (POSITION_UNAVAILABLE / TIMEOUT on GPS-less laptops).
 *
 * Loopback and private addresses (local dev, LANs) have no meaningful
 * geolocation, so they resolve to the Patna/Bihar regional bias — the
 * booking bar's home network — which keeps localhost testing usable.
 * Public IPs use the optional `PLACES_IP_GEOLOCATION_URL` upstream when
 * configured; any failure degrades to the same regional bias. Results are
 * cached per IP for 24 hours.
 *
 * @param {{ ip?: string, requestId?: string }} params
 * @returns {Promise<{ approximate: true, location: object, source: 'cache'|'upstream' }>}
 */
async function ipLocation({ ip, requestId } = {}) {
  const config = getConfig();
  const normalizedIp = normalizeIp(ip) || 'unknown';
  const cacheKey = buildIpLocationCacheKey(normalizedIp);

  const cached = await cache.get(cacheKey);
  if (cached) {
    logPlacesEvent({
      endpoint: 'places/ip-location',
      requestId,
      cacheHit: true,
      upstreamLatencyMs: 0,
      source: 'cache',
      provider: 'local',
    });
    return { approximate: true, location: cached, source: 'cache' };
  }

  const upstreamStartedAt = Date.now();
  let location = null;
  let source = 'cache';
  let errorCode;

  if (!isLocalOrPrivateIp(normalizedIp) && config.ipGeolocationUrl) {
    try {
      const url = config.ipGeolocationUrl.includes('{ip}')
        ? config.ipGeolocationUrl.replace('{ip}', encodeURIComponent(normalizedIp))
        : `${config.ipGeolocationUrl.replace(/\/$/, '')}/${encodeURIComponent(normalizedIp)}`;

      // 2s budget: the browser abandons this fallback at 2500ms.
      const response = await axios.get(url, {
        timeout: 2000,
        headers: { Accept: 'application/json' },
      });
      location = locationFromIpPayload(response.data, normalizedIp);
      if (location) source = 'upstream';
    } catch (error) {
      errorCode = toProviderError(error, 'IP geolocation provider failed').code;
      location = null;
    }
  }

  if (!location) {
    location = regionalBiasLocation();
    source = 'cache';
  }

  await cache.set(cacheKey, location, config.ipLocationTtlMs);

  logPlacesEvent({
    endpoint: 'places/ip-location',
    requestId,
    cacheHit: false,
    upstreamLatencyMs: Date.now() - upstreamStartedAt,
    source,
    provider: source === 'upstream' ? 'ip-geolocation' : 'local',
    fallback: source !== 'upstream',
    errorCode,
  });

  return { approximate: true, location, source };
}

async function resetForTests() {
  await cache.reset();
  circuitBreaker.reset();
}

module.exports = {
  autocomplete,
  details,
  reverse,
  ipLocation,
  resetForTests,
  _internal: {
    localAutocomplete,
    logPlacesEvent,
    normalizeIp,
    isLocalOrPrivateIp,
    locationFromIpPayload,
    regionalBiasLocation,
  },
};
