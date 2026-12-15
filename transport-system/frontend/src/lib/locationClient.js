/**
 * locationClient.js
 * ---------------------------------------------------------------------------
 * Pure, framework-free helpers for the Location Autocomplete system.
 *
 * Everything here is deterministic and I/O-free so the booking-flow rules can
 * be tested with `node --test` without rendering React or touching the network:
 *
 *   • query normalisation (the same rules the backend applies)
 *   • UPSERT-safe session tokens (UUID v4)
 *   • stale-request coordination (AbortController + monotonic sequence)
 *   • highlighted match segments for the dropdown
 *   • the "is this route verified?" gate used by Continue / Submit
 */

export const LOCATION_MIN_QUERY_LENGTH = 2;
export const LOCATION_MAX_QUERY_LENGTH = 120;

const CONTROL_CHARS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F]/g;
const UUID_V4 =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/**
 * Remove control characters, collapse whitespace and trim.
 * @param {unknown} value
 * @returns {string}
 */
export function normalizeLocationQuery(value) {
  return String(value ?? '')
    .replace(CONTROL_CHARS, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
export function isLocationQueryLongEnough(value) {
  return normalizeLocationQuery(value).length >= LOCATION_MIN_QUERY_LENGTH;
}

/**
 * Google session tokens must be UUID v4. `crypto.randomUUID()` is available in
 * every browser this app supports; the manual path keeps older WebViews and
 * the Node test runner working from the same module.
 *
 * @returns {string}
 */
export function createSessionToken() {
  const cryptoApi = typeof globalThis !== 'undefined' ? globalThis.crypto : undefined;

  if (cryptoApi && typeof cryptoApi.randomUUID === 'function') {
    return cryptoApi.randomUUID();
  }

  const bytes = new Uint8Array(16);
  if (cryptoApi && typeof cryptoApi.getRandomValues === 'function') {
    cryptoApi.getRandomValues(bytes);
  } else {
    for (let index = 0; index < bytes.length; index += 1) {
      bytes[index] = Math.floor(Math.random() * 256);
    }
  }

  // RFC 4122 §4.4: version 4, variant 10xx.
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;

  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0'));
  return [
    hex.slice(0, 4).join(''),
    hex.slice(4, 6).join(''),
    hex.slice(6, 8).join(''),
    hex.slice(8, 10).join(''),
    hex.slice(10, 16).join(''),
  ].join('-');
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
export function isSessionToken(value) {
  return typeof value === 'string' && UUID_V4.test(value.trim());
}

/**
 * Split a query into the tokens the dropdown should highlight.
 * @param {unknown} value
 * @returns {string[]}
 */
export function tokenizeLocationQuery(value) {
  return normalizeLocationQuery(value)
    .toLowerCase()
    .split(' ')
    .map((token) => token.trim())
    .filter(Boolean);
}

function escapeRegExp(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Split `text` into alternating plain/highlighted segments.
 *
 * The returned array is stable (the concatenated `text` values equal the
 * original string), which lets the renderer map it directly without measuring
 * or re-tokenising during render.
 *
 * @param {unknown} text
 * @param {unknown} query
 * @returns {Array<{ text: string, match: boolean }>}
 */
export function highlightLocationText(text, query) {
  const source = String(text ?? '');
  const tokens = [...new Set(tokenizeLocationQuery(query))].sort(
    (a, b) => b.length - a.length
  );

  if (!source || tokens.length === 0) {
    return source ? [{ text: source, match: false }] : [];
  }

  const pattern = new RegExp(`(${tokens.map(escapeRegExp).join('|')})`, 'gi');
  const parts = source.split(pattern);

  return parts
    .map((part, index) => ({ text: part, match: index % 2 === 1 }))
    .filter((segment) => segment.text !== '');
}

/**
 * One coordinator per field. Every new keystroke or selection starts a new
 * request; the previous AbortController is cancelled and its eventual response
 * is discarded because `isCurrent()` is false.
 *
 * This is what prevents the classic autocomplete race: a slow response for
 * "pat" arriving after the user typed "patna" can never replace the newer list.
 *
 * @returns {{
 *   begin: () => { id: number, signal: AbortSignal|undefined, isCurrent: () => boolean, finish: () => void, abort: () => void },
 *   abort: () => void,
 *   getActiveId: () => number
 * }}
 */
export function createRequestCoordinator() {
  let sequence = 0;
  let active = null;

  return {
    begin() {
      if (active && typeof active.abort === 'function') active.abort();

      const id = ++sequence;
      const controller =
        typeof AbortController !== 'undefined' ? new AbortController() : null;
      active = controller;

      return {
        id,
        signal: controller ? controller.signal : undefined,
        isCurrent: () => id === sequence,
        finish: () => {
          if (id === sequence) active = null;
        },
        abort: () => {
          if (id === sequence && controller) controller.abort();
        },
      };
    },
    abort() {
      if (active && typeof active.abort === 'function') active.abort();
      active = null;
      sequence += 1;
    },
    getActiveId() {
      return sequence;
    },
  };
}

/**
 * @param {unknown} first
 * @param {unknown} second
 * @returns {boolean}
 */
export function isSamePlaceId(first, second) {
  const a = String(first ?? '').trim();
  const b = String(second ?? '').trim();
  return Boolean(a) && Boolean(b) && a === b;
}

const ERROR_MESSAGES = Object.freeze({
  PICKUP_REQUIRED: 'Please select a pickup location from the suggestions.',
  PICKUP_UNVERIFIED: 'Please choose a pickup location from the suggestions so we can verify it.',
  DROP_REQUIRED: 'Please select a drop location from the suggestions.',
  DROP_UNVERIFIED: 'Please choose a drop location from the suggestions so we can verify it.',
  SAME_LOCATION: 'Pickup and drop cannot be the same place.',
});

function textMatchesLocation(text, location) {
  if (!location || !location.label) return false;
  return normalizeLocationQuery(text).toLowerCase() === normalizeLocationQuery(location.label).toLowerCase();
}

/**
 * The single rule that stops an unverified typed string from reaching the
 * booking API. A field is valid only when:
 *   1. it has text,
 *   2. a Place Details result is stored, and
 *   3. the visible text still matches that verified label.
 *
 * @param {{
 *   pickupText?: unknown,
 *   dropText?: unknown,
 *   pickupLocation?: { placeId?: string, label?: string } | null,
 *   dropLocation?: { placeId?: string, label?: string } | null
 * }} input
 * @returns {{ ok: true } | { ok: false, code: string, field: 'pickup'|'drop', message: string }}
 */
export function validateResolvedRoute({
  pickupText,
  dropText,
  pickupLocation,
  dropLocation,
}) {
  const pickup = normalizeLocationQuery(pickupText);
  const drop = normalizeLocationQuery(dropText);

  if (!pickup) {
    return { ok: false, code: 'PICKUP_REQUIRED', field: 'pickup', message: ERROR_MESSAGES.PICKUP_REQUIRED };
  }
  if (!pickupLocation || !textMatchesLocation(pickup, pickupLocation)) {
    return { ok: false, code: 'PICKUP_UNVERIFIED', field: 'pickup', message: ERROR_MESSAGES.PICKUP_UNVERIFIED };
  }

  if (!drop) {
    return { ok: false, code: 'DROP_REQUIRED', field: 'drop', message: ERROR_MESSAGES.DROP_REQUIRED };
  }
  if (!dropLocation || !textMatchesLocation(drop, dropLocation)) {
    return { ok: false, code: 'DROP_UNVERIFIED', field: 'drop', message: ERROR_MESSAGES.DROP_UNVERIFIED };
  }

  if (isSamePlaceId(pickupLocation.placeId, dropLocation.placeId)) {
    return { ok: false, code: 'SAME_LOCATION', field: 'drop', message: ERROR_MESSAGES.SAME_LOCATION };
  }

  return { ok: true };
}

/**
 * Human-friendly distance for the dropdown.
 * @param {unknown} meters
 * @returns {string}
 */
export function formatLocationDistance(meters) {
  if (meters == null || meters === '') return '';
  const value = Number(meters);
  if (!Number.isFinite(value) || value < 0) return '';
  if (value < 1000) return `${Math.round(value)} m`;
  return `${(value / 1000).toFixed(1)} km`;
}
