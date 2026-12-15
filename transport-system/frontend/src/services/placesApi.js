/**
 * placesApi.js  (re-exported as placesClient)
 * ---------------------------------------------------------------------------
 * Typed client for the versioned Places proxy (`/api/v1/places`).
 *
 * Every geo-provider call normally goes through our backend via RELATIVE
 * `/api/v1/...` paths, so the Vite dev proxy forwards them to the backend
 * and no Google/Mappls key is ever embedded in the bundle. In production
 * VITE_API_URL (or its alias VITE_API_BASE_URL) must be set explicitly.
 *
 * RESILIENCE — the backend being down must never dead-end location search.
 * When the proxy call fails with a network error / timeout / 5xx (e.g.
 * ERR_CONNECTION_REFUSED because the backend process is not running), the
 * client seamlessly falls back to:
 *   1. a small local Indian cities/hubs index (instant, offline-capable), and
 *   2. OpenStreetMap Nominatim restricted to `countrycodes=in`.
 * Client errors (4xx validation) are NOT masked by the fallback, and aborts
 * are always re-thrown untouched so stale keystrokes stay silent.
 */

import axios from 'axios';

const viteEnv =
  typeof import.meta !== 'undefined' && import.meta.env ? import.meta.env : {};

export const placesHttp = axios.create({
  baseURL:
    viteEnv.VITE_API_URL ||
    viteEnv.VITE_API_BASE_URL ||
    (viteEnv.DEV ? '/api' : 'http://localhost:3000/api'),
  timeout: 8000,
  headers: { 'Content-Type': 'application/json' },
});

function isCancelled(error) {
  return (
    error?.code === 'ERR_CANCELED' ||
    error?.name === 'CanceledError' ||
    error?.name === 'AbortError'
  );
}

export { isCancelled };

function abortError() {
  if (typeof DOMException === 'function') {
    return new DOMException('The operation was aborted.', 'AbortError');
  }
  const error = new Error('The operation was aborted.');
  error.name = 'AbortError';
  return error;
}

function assertNotAborted(signal) {
  if (signal?.aborted) throw abortError();
}

/**
 * Normalise transport / API failures into a message the UI can show directly.
 * Cancellation errors are re-thrown untouched so stale requests stay silent.
 *
 * @param {any} error
 * @returns {Error}
 */
export function placesError(error) {
  if (isCancelled(error)) return error;

  const envelope = error?.response?.data?.error;
  if (envelope) {
    const wrapped = new Error(envelope.message || 'Places request failed');
    wrapped.cause = {
      status: error.response.status,
      code: envelope.code,
      requestId: envelope.requestId,
    };
    return wrapped;
  }

  if (error?._isTimeout || error?.code === 'ECONNABORTED') {
    return new Error('Location search timed out. Please try again.');
  }

  if (
    error?._isNetworkError ||
    error?.code === 'ECONNREFUSED' ||
    (error?.request && !error?.response)
  ) {
    return new Error(
      'Location search is unavailable. Check your connection and try again.'
    );
  }

  if (typeof error?.status === 'number' && error.status >= 500) {
    return new Error('Location search is unavailable. Please try again.');
  }

  return error instanceof Error ? error : new Error(String(error));
}

/**
 * True when a backend failure should transparently degrade to the local
 * index + Nominatim instead of surfacing to the user: network errors,
 * timeouts and 5xx. Aborts and 4xx validation errors are never eligible.
 */
export function isFallbackEligible(error) {
  if (!error || isCancelled(error)) return false;
  const status = error?.response?.status ?? error?.cause?.status ?? error?.status;
  if (typeof status === 'number') return status >= 500;
  return true;
}

/**
 * Reject as soon as the caller aborts, even when the transport ignores the
 * signal (as stubs and some older browsers do).
 *
 * @template T
 * @param {Promise<T>} promise
 * @param {AbortSignal} [signal]
 * @returns {Promise<T>}
 */
function withAbort(promise, signal) {
  if (!signal) return promise;
  if (signal.aborted) return Promise.reject(abortError());

  return new Promise((resolve, reject) => {
    const onAbort = () => reject(abortError());
    signal.addEventListener('abort', onAbort, { once: true });

    promise.then(
      (value) => {
        signal.removeEventListener('abort', onAbort);
        resolve(value);
      },
      (error) => {
        signal.removeEventListener('abort', onAbort);
        reject(placesError(error));
      }
    );
  });
}

/* ── Local Indian hubs index (offline fallback) ─────────────────────────── */

const LOCAL_HUBS = [
  { label: 'Patna, Bihar', city: 'Patna', state: 'Bihar', lat: 25.5941, lng: 85.1376, placeType: 'city', aliases: ['patna'] },
  { label: 'Patna Junction, Patna, Bihar', city: 'Patna', state: 'Bihar', lat: 25.6119, lng: 85.1376, placeType: 'transit_station', aliases: ['patna junction', 'patna jn', 'pnbe'] },
  { label: 'Patna Zoo (Sanjay Gandhi Biological Park), Patna, Bihar', city: 'Patna', state: 'Bihar', lat: 25.5986, lng: 85.1497, placeType: 'landmark', aliases: ['patna zoo', 'sanjay gandhi biological park'] },
  { label: 'Hajipur, Bihar', city: 'Hajipur', state: 'Bihar', lat: 25.7007, lng: 85.2226, placeType: 'city', aliases: ['hajipur', 'vaishali'] },
  { label: 'Begusarai, Bihar', city: 'Begusarai', state: 'Bihar', lat: 25.4198, lng: 86.1278, placeType: 'city', aliases: ['begusarai'] },
  { label: 'Muzaffarpur, Bihar', city: 'Muzaffarpur', state: 'Bihar', lat: 26.1209, lng: 85.3647, placeType: 'city', aliases: ['muzaffarpur'] },
  { label: 'Gaya, Bihar', city: 'Gaya', state: 'Bihar', lat: 24.7914, lng: 85.0002, placeType: 'city', aliases: ['gaya', 'bodh gaya'] },
  { label: 'Darbhanga, Bihar', city: 'Darbhanga', state: 'Bihar', lat: 26.1542, lng: 85.8918, placeType: 'city', aliases: ['darbhanga'] },
  { label: 'Bhagalpur, Bihar', city: 'Bhagalpur', state: 'Bihar', lat: 25.2425, lng: 87.0079, placeType: 'city', aliases: ['bhagalpur'] },
  { label: 'Purnia, Bihar', city: 'Purnia', state: 'Bihar', lat: 25.7781, lng: 87.4753, placeType: 'city', aliases: ['purnia'] },
  { label: 'Samastipur, Bihar', city: 'Samastipur', state: 'Bihar', lat: 25.8641, lng: 85.7819, placeType: 'city', aliases: ['samastipur'] },
  { label: 'Motihari, Bihar', city: 'Motihari', state: 'Bihar', lat: 26.6501, lng: 84.9172, placeType: 'city', aliases: ['motihari'] },
  { label: 'Saharsa, Bihar', city: 'Saharsa', state: 'Bihar', lat: 25.8807, lng: 86.5999, placeType: 'city', aliases: ['saharsa'] },
  { label: 'Ara, Bihar', city: 'Ara', state: 'Bihar', lat: 25.5560, lng: 84.6632, placeType: 'city', aliases: ['ara', 'arrah'] },
  { label: 'Delhi, India', city: 'Delhi', state: 'Delhi', lat: 28.6139, lng: 77.2090, placeType: 'city', aliases: ['delhi', 'new delhi'] },
  { label: 'Kolkata, West Bengal', city: 'Kolkata', state: 'West Bengal', lat: 22.5726, lng: 88.3639, placeType: 'city', aliases: ['kolkata', 'calcutta'] },
  { label: 'Lucknow, Uttar Pradesh', city: 'Lucknow', state: 'Uttar Pradesh', lat: 26.8467, lng: 80.9462, placeType: 'city', aliases: ['lucknow'] },
  { label: 'Varanasi, Uttar Pradesh', city: 'Varanasi', state: 'Uttar Pradesh', lat: 25.3176, lng: 82.9739, placeType: 'city', aliases: ['varanasi', 'banaras'] },
  { label: 'Ranchi, Jharkhand', city: 'Ranchi', state: 'Jharkhand', lat: 23.3441, lng: 85.3096, placeType: 'city', aliases: ['ranchi'] },
  { label: 'Dhanbad, Jharkhand', city: 'Dhanbad', state: 'Jharkhand', lat: 23.7957, lng: 86.4304, placeType: 'city', aliases: ['dhanbad'] },
  { label: 'Guwahati, Assam', city: 'Guwahati', state: 'Assam', lat: 26.1445, lng: 91.7362, placeType: 'city', aliases: ['guwahati'] },
  { label: 'Mumbai, Maharashtra', city: 'Mumbai', state: 'Maharashtra', lat: 19.0760, lng: 72.8777, placeType: 'city', aliases: ['mumbai', 'bombay'] },
];

function slugify(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

function localPlaceId(hub) {
  return `local:${slugify(hub.label.split(',')[0])}`;
}

function hubResolvedLocation(hub) {
  return {
    placeId: localPlaceId(hub),
    label: hub.label,
    city: hub.city,
    state: hub.state,
    lat: hub.lat,
    lng: hub.lng,
  };
}

/** Resolved locations captured from Nominatim/local results, keyed by placeId. */
const resolvedCache = new Map();

function cacheLocation(location) {
  if (location?.placeId) resolvedCache.set(location.placeId, location);
  return location;
}

function localSuggestions(query) {
  const q = String(query || '').trim().toLowerCase();
  if (!q) return [];
  const scored = LOCAL_HUBS.map((hub) => {
    const names = [hub.label.toLowerCase(), ...(hub.aliases || [])];
    let score = -1;
    for (const name of names) {
      if (name === q) score = Math.max(score, 3);
      else if (name.startsWith(q)) score = Math.max(score, 2);
      else if (name.includes(q)) score = Math.max(score, 1);
    }
    return { hub, score };
  }).filter((entry) => entry.score >= 0);
  scored.sort((a, b) => b.score - a.score);
  return scored.map(({ hub }) => {
    const location = cacheLocation(hubResolvedLocation(hub));
    const [primaryText, ...rest] = hub.label.split(', ');
    return {
      placeId: location.placeId,
      primaryText: hub.placeType === 'city' ? primaryText : hub.label.split(',')[0],
      secondaryText: rest.length ? rest.join(', ') : `${hub.city}, ${hub.state}`,
      placeType: hub.placeType || 'city',
    };
  });
}

function nearestHub(lat, lng) {
  let best = null;
  let bestDist = Infinity;
  for (const hub of LOCAL_HUBS) {
    const d = (hub.lat - lat) ** 2 + (hub.lng - lng) ** 2;
    if (d < bestDist) {
      bestDist = d;
      best = hub;
    }
  }
  return best;
}

/* ── OpenStreetMap Nominatim fallback (countrycodes=in) ─────────────────── */

const NOMINATIM_BASE = 'https://nominatim.openstreetmap.org';

async function nominatimFetch(pathAndQuery, signal) {
  assertNotAborted(signal);
  if (typeof fetch !== 'function') throw new Error('fetch unavailable');
  const response = await fetch(`${NOMINATIM_BASE}${pathAndQuery}`, {
    headers: { Accept: 'application/json' },
    signal,
  });
  assertNotAborted(signal);
  if (!response.ok) throw new Error(`Nominatim HTTP ${response.status}`);
  return response.json();
}

function nominatimAddressParts(item) {
  const address = item?.address || {};
  const city =
    address.city ||
    address.town ||
    address.village ||
    address.county ||
    address.state_district ||
    '';
  const state = address.state || '';
  const pincode = address.postcode || undefined;
  const locality =
    address.suburb ||
    address.neighbourhood ||
    address.quarter ||
    address.road ||
    item?.name ||
    '';
  const display = typeof item?.display_name === 'string' ? item.display_name : '';
  const [firstPartRaw] = display.split(', ');
  const primaryText = item?.name || firstPartRaw || city || display;
  const secondaryText = display
    ? display.slice(primaryText.length).replace(/^,\s*/, '')
    : [city, state].filter(Boolean).join(', ');
  const lat = Number(item?.lat);
  const lng = Number(item?.lon ?? item?.lng);
  const labelParts = [];
  if (locality && locality !== city) labelParts.push(locality);
  if (city) labelParts.push(city);
  if (state && state !== city) labelParts.push(state);
  const label = labelParts.length
    ? labelParts.join(', ')
    : display || [city, state].filter(Boolean).join(', ');
  const resolved =
    Number.isFinite(lat) && Number.isFinite(lng)
      ? {
          placeId: item?.place_id != null
            ? `osm:${item.osm_type || 'N'}:${item.osm_id ?? item.place_id}`
            : `osm-rev:${lat.toFixed(5)},${lng.toFixed(5)}`,
          label: label || primaryText,
          city: city || primaryText,
          ...(pincode ? { pincode } : {}),
          state: state || '',
          lat,
          lng,
        }
      : null;
  return { primaryText, secondaryText, city, state, pincode, label, resolved, lat, lng };
}

async function nominatimSuggestions(query, signal) {
  const params = new URLSearchParams({
    format: 'jsonv2',
    q: query,
    countrycodes: 'in',
    addressdetails: '1',
    limit: '6',
  });
  const items = await nominatimFetch(`/search?${params.toString()}`, signal);
  if (!Array.isArray(items)) return [];
  const suggestions = [];
  for (const item of items) {
    const parts = nominatimAddressParts(item);
    if (!parts.resolved) continue;
    cacheLocation(parts.resolved);
    const type = item.class === 'boundary' || /city|town|village/i.test(item.type || '')
      ? 'city'
      : item.class === 'railway' || item.class === 'public_transport'
        ? 'transit_station'
        : item.class === 'building' || item.class === 'landmark' || item.class === 'tourism'
          ? 'landmark'
          : 'address';
    suggestions.push({
      placeId: parts.resolved.placeId,
      primaryText: parts.primaryText,
      secondaryText: parts.secondaryText,
      placeType: type,
    });
  }
  return suggestions;
}

async function nominatimReverse(lat, lng, signal) {
  const params = new URLSearchParams({
    format: 'jsonv2',
    lat: String(lat),
    lon: String(lng),
    addressdetails: '1',
    zoom: '18',
  });
  const item = await nominatimFetch(`/reverse?${params.toString()}`, signal);
  const parts = nominatimAddressParts({ ...item, lat: String(lat), lon: String(lng) });
  if (!parts.resolved) return null;
  return cacheLocation({ ...parts.resolved, lat, lng });
}

async function nominatimLookup(placeId, signal) {
  const match = /^osm:([NRW]):(\d+)$/.exec(placeId || '');
  if (!match) return null;
  const osmIds = `${match[1]}${match[2]}`;
  const params = new URLSearchParams({
    format: 'jsonv2',
    osm_ids: osmIds,
    addressdetails: '1',
  });
  const items = await nominatimFetch(`/lookup?${params.toString()}`, signal);
  const item = Array.isArray(items) ? items[0] : items;
  if (!item) return null;
  const parts = nominatimAddressParts(item);
  return parts.resolved ? cacheLocation(parts.resolved) : null;
}

/* ── Backend calls with automatic fallback ──────────────────────────────── */

/**
 * @param {import('../types/location').AutocompleteRequest} req
 * @param {AbortSignal} [signal]
 * @returns {Promise<import('../types/location').AutocompleteResponse>}
 */
export function autocomplete(req, signal) {
  const request = placesHttp
    .get('/v1/places/autocomplete', {
      params: {
        q: req.q,
        sessionToken: req.sessionToken,
        ...(req.lat != null ? { lat: req.lat } : {}),
        ...(req.lng != null ? { lng: req.lng } : {}),
      },
      signal,
    })
    .then((response) => response.data);

  return withAbort(
    request.catch(async (error) => {
      if (!isFallbackEligible(error)) throw error;
      assertNotAborted(signal);
      const local = localSuggestions(req.q);
      let remote = [];
      try {
        remote = await nominatimSuggestions(req.q, signal);
      } catch {
        remote = [];
      }
      assertNotAborted(signal);
      const seen = new Set();
      const merged = [];
      for (const suggestion of [...local, ...remote]) {
        const key = suggestion.primaryText.toLowerCase();
        if (seen.has(key)) continue;
        seen.add(key);
        merged.push(suggestion);
      }
      return { suggestions: merged.slice(0, 8), source: 'fallback' };
    }),
    signal
  );
}

/**
 * @param {string} placeId
 * @param {string} sessionToken
 * @param {AbortSignal} [signal]
 * @returns {Promise<import('../types/location').PlaceDetailsResponse>}
 */
export function details(placeId, sessionToken, signal) {
  const request = placesHttp
    .get(`/v1/places/details/${encodeURIComponent(placeId)}`, {
      params: { sessionToken },
      signal,
    })
    .then((response) => response.data);

  return withAbort(
    request.catch(async (error) => {
      if (!isFallbackEligible(error)) throw error;
      assertNotAborted(signal);
      const cached = resolvedCache.get(placeId);
      if (cached) return { location: cached, source: 'fallback' };
      const local = LOCAL_HUBS.find((hub) => localPlaceId(hub) === placeId);
      if (local) return { location: cacheLocation(hubResolvedLocation(local)), source: 'fallback' };
      try {
        const lookedUp = await nominatimLookup(placeId, signal);
        if (lookedUp) return { location: lookedUp, source: 'fallback' };
      } catch {
        // fall through to the original error below
      }
      throw error;
    }),
    signal
  );
}

/**
 * @param {number} lat
 * @param {number} lng
 * @param {string} sessionToken
 * @param {AbortSignal} [signal]
 * @returns {Promise<import('../types/location').ReverseGeocodeResponse>}
 */
export function reverseGeocode(lat, lng, sessionToken, signal) {
  const request = placesHttp
    .get('/v1/places/reverse', {
      params: { lat, lng, sessionToken },
      signal,
    })
    .then((response) => response.data);

  return withAbort(
    request.catch(async (error) => {
      if (!isFallbackEligible(error)) throw error;
      assertNotAborted(signal);
      try {
        const location = await nominatimReverse(lat, lng, signal);
        if (location) return { location, source: 'fallback' };
      } catch {
        // last-resort synthesis below still resolves the user's click
      }
      assertNotAborted(signal);
      const hub = nearestHub(lat, lng);
      const location = cacheLocation({
        placeId: `osm-rev:${Number(lat).toFixed(5)},${Number(lng).toFixed(5)}`,
        label: hub ? `${hub.city}, ${hub.state}` : `${Number(lat).toFixed(4)}, ${Number(lng).toFixed(4)}`,
        city: hub?.city || '',
        state: hub?.state || '',
        lat: Number(lat),
        lng: Number(lng),
      });
      return { location, source: 'fallback' };
    }),
    signal
  );
}

/**
 * Approximate city detection from the client IP. This is the fallback for
 * POSITION_UNAVAILABLE / TIMEOUT on devices without usable GPS/Wi-Fi
 * positioning (e.g. macOS Chrome on a desktop), so it must resolve fast:
 * the 2500ms timeout overrides the shared 8s transport timeout.
 *
 * @param {AbortSignal} [signal]
 * @returns {Promise<{ approximate: true, location: import('../types/location').ResolvedLocation }>}
 */
export function ipLocation(signal) {
  const request = placesHttp
    .get('/v1/places/ip-location', {
      timeout: 2500,
      signal,
    })
    .then((response) => response.data);

  return withAbort(
    request.catch(async (error) => {
      if (!isFallbackEligible(error)) throw error;
      assertNotAborted(signal);
      const hub = LOCAL_HUBS[0];
      return {
        approximate: true,
        location: cacheLocation(hubResolvedLocation(hub)),
        source: 'fallback',
      };
    }),
    signal
  );
}

export default { autocomplete, details, reverseGeocode, ipLocation, placesError };
