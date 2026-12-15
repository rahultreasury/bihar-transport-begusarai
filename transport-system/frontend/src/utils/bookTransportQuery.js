/**
 * bookTransportQuery.js
 * ---------------------------------------------------------------------------
 * Pure helpers for the /book-transport page's URL hydration and derived
 * route/fare values.
 *
 * Why this module exists (TDZ + NaN hardening):
 *   - `distanceKm` is derived from async route state. Every consumer
 *     (fingerprint memo, validation memo, submit handler, fare display) must
 *     read a value that is ALWAYS a finite number >= 0 — never `undefined`,
 *     never `NaN`, and never read before its `const` declaration executes
 *     (the classic "Cannot access 'distanceKm' before initialization" crash
 *     when a `useMemo` callback/dep array above the declaration reads it).
 *   - Deep links (`?vehicle=...&pickup=...&drop=...&pickupLat=...`) are
 *     untrusted input: numeric params are validated with `Number.isFinite`
 *     so `?distanceKm=abc` degrades to "no distance yet" instead of
 *     poisoning the fare (`₹NaN`) or the booking payload.
 *
 * This module is deliberately dependency-free and browser-API-free at import
 * time so plain Node tests can import it (the vehicle catalogue imports
 * .webp assets, so vehicle lookup is injected by the caller).
 */

export const FARE_PENDING_LABEL = 'Fare calculated after route selection';
export const DISTANCE_CALCULATING_LABEL = 'Calculating distance...';

/**
 * Parse a value as a finite number, or return null.
 * Empty/blank strings are null (Number('') is 0, which would lie).
 *
 * @param {unknown} value
 * @returns {number|null}
 */
export function parseFiniteNumber(value) {
  if (value === null || value === undefined) return null;
  const str = String(value).trim();
  if (str === '') return null;
  const num = Number(str);
  return Number.isFinite(num) ? num : null;
}

/**
 * Sanitise any route/fare numeric input to a finite number >= 0.
 * Anything invalid (NaN, "abc", negative, null, undefined) becomes 0 —
 * "no distance / no fare yet", which every consumer already handles.
 *
 * @param {unknown} value
 * @returns {number}
 */
export function sanitizeFiniteNonNegative(value) {
  const num = parseFiniteNumber(value);
  return num !== null && num > 0 ? num : 0;
}

/** Distance variant — 0 while route coordinates/distance are pending. */
export function sanitizeDistanceKm(value) {
  return sanitizeFiniteNonNegative(value);
}

/**
 * Parse a latitude/longitude query value, range-checked.
 * Returns null for missing, non-numeric, or out-of-range input so a partial
 * or corrupt coordinate pair can never seed a bogus ResolvedLocation.
 *
 * @param {unknown} value
 * @param {'lat'|'lng'} kind
 * @returns {number|null}
 */
export function parseCoordinate(value, kind) {
  const num = parseFiniteNumber(value);
  if (num === null) return null;
  const limit = kind === 'lat' ? 90 : 180;
  return num >= -limit && num <= limit ? num : null;
}

function readParam(source, name) {
  if (!source) return '';
  if (typeof source.get === 'function') {
    return source.get(name) ?? '';
  }
  const value = source[name];
  return value === null || value === undefined ? '' : String(value);
}

/**
 * Parse /book-transport search params into a safe, typed shape.
 * Accepts a URLSearchParams, a query string ("a=1&b=2" or "?a=1"), or a
 * plain object — so tests and callers can use whichever they already hold.
 *
 * @param {URLSearchParams|string|Record<string, unknown>|null|undefined} source
 * @returns {{
 *   vehicle: string,
 *   pickup: string,
 *   drop: string,
 *   pickupLat: number|null,
 *   pickupLng: number|null,
 *   dropLat: number|null,
 *   dropLng: number|null,
 *   distanceKm: number|null,
 *   hasPickupCoords: boolean,
 *   hasDropCoords: boolean,
 * }}
 */
export function parseBookTransportSearchParams(source) {
  let params = source;
  if (typeof source === 'string') {
    const qs = source.startsWith('?') ? source.slice(1) : source;
    params = new URLSearchParams(qs);
  }

  const pickupLat = parseCoordinate(readParam(params, 'pickupLat'), 'lat');
  const pickupLng = parseCoordinate(readParam(params, 'pickupLng'), 'lng');
  const dropLat = parseCoordinate(readParam(params, 'dropLat'), 'lat');
  const dropLng = parseCoordinate(readParam(params, 'dropLng'), 'lng');
  const rawDistanceKm = parseFiniteNumber(readParam(params, 'distanceKm'));

  return {
    vehicle: readParam(params, 'vehicle').trim(),
    pickup: readParam(params, 'pickup').trim(),
    drop: readParam(params, 'drop').trim(),
    pickupLat,
    pickupLng,
    dropLat,
    dropLng,
    // Hint only — the authoritative distance always comes from the route
    // calculation. Invalid input ("abc", "-5") becomes null, never NaN.
    distanceKm: rawDistanceKm !== null && rawDistanceKm > 0 ? rawDistanceKm : null,
    hasPickupCoords: pickupLat !== null && pickupLng !== null,
    hasDropCoords: dropLat !== null && dropLng !== null,
  };
}

/**
 * Build a ResolvedLocation ({ placeId, label, lat, lng, ... }) from validated
 * URL coordinates, or null when the pair is incomplete/invalid — or when the
 * matching label string is absent (an unverified coordinate with no label
 * cannot pass route validation downstream).
 *
 * @param {ReturnType<typeof parseBookTransportSearchParams>} parsed
 * @param {'pickup'|'drop'} end
 * @returns {object|null}
 */
export function buildUrlResolvedLocation(parsed, end) {
  if (!parsed) return null;
  const isPickup = end === 'pickup';
  const label = isPickup ? parsed.pickup : parsed.drop;
  const lat = isPickup ? parsed.pickupLat : parsed.dropLat;
  const lng = isPickup ? parsed.pickupLng : parsed.dropLng;
  if (!label || lat === null || lng === null) return null;
  return {
    placeId: `url-coords:${lat},${lng}`,
    label,
    city: '',
    state: '',
    lat,
    lng,
  };
}

// Backward-compatible mapping for legacy direct type query params
// (e.g. /book-transport?vehicle=truck) to a representative fleet id.
// Mirrors the backend LEGACY_TYPE_FALLBACK in services/vehiclePricing.js.
export const LEGACY_VEHICLE_PARAM_FALLBACK = {
  truck: 'truck-17ft',
  mini_truck: 'tata-407-10ft',
  pickup: 'pickup-truck',
  tempo: 'tata-407-14ft',
  lorry: 'truck-19ft',
};

/**
 * Resolve a ?vehicle= query param to a valid fleet id (slug).
 * Unknown/malformed values resolve to '' so the caller falls back to its
 * default vehicle — deep links never crash on a bogus vehicle.
 *
 * @param {unknown} param
 * @param {(id: string) => unknown} getVehicleByIdFn catalogue lookup (injected
 *   so this module stays importable from plain Node tests)
 * @returns {string}
 */
export function resolveVehicleParam(param, getVehicleByIdFn) {
  const value = param === null || param === undefined ? '' : String(param).trim();
  if (!value) return '';
  if (typeof getVehicleByIdFn === 'function' && getVehicleByIdFn(value)) return value;
  if (LEGACY_VEHICLE_PARAM_FALLBACK[value]) return LEGACY_VEHICLE_PARAM_FALLBACK[value];
  return '';
}

/**
 * The single fare-display rule: a real label only when the route resolved
 * with a positive distance AND a price range exists; otherwise the calm
 * pending label — never "₹NaN", never a ₹0 – ₹0 fake range.
 *
 * @param {{ distanceKm?: unknown, priceRange?: {label?: unknown}|null, routeResolved?: boolean }} input
 * @returns {string}
 */
export function getFareDisplay({ distanceKm, priceRange, routeResolved } = {}) {
  if (!routeResolved) return FARE_PENDING_LABEL;
  if (sanitizeDistanceKm(distanceKm) <= 0) return FARE_PENDING_LABEL;
  const label = priceRange?.label;
  if (typeof label !== 'string' || label.trim() === '') return FARE_PENDING_LABEL;
  return label;
}

/**
 * Derive the numeric estimated-fare bounds, sanitised (0 while pending).
 *
 * @param {{ min?: unknown, max?: unknown }|null|undefined} priceRange
 * @returns {{ min: number, max: number }}
 */
export function sanitizePriceRange(priceRange) {
  return {
    min: sanitizeFiniteNonNegative(priceRange?.min),
    max: sanitizeFiniteNonNegative(priceRange?.max),
  };
}
