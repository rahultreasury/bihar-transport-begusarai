/**
 * places/mapping.js
 * ---------------------------------------------------------------------------
 * Maps provider-specific payloads onto the stable API shapes:
 *   PlaceSuggestion { placeId, primaryText, secondaryText, placeType, distanceMeters? }
 *   ResolvedLocation { placeId, label, city, district?, state, pincode?, lat, lng }
 *
 * Keeping this in one module means Google, Mappls and the local gazetteer can
 * never drift apart in what the frontend receives.
 */

'use strict';

/**
 * @typedef {'city'|'locality'|'transit_station'|'industrial_area'|'landmark'|'address'} PlaceType
 */

const TRANSIT_TYPES = new Set([
  'transit_station',
  'train_station',
  'bus_station',
  'subway_station',
  'light_rail_station',
  'airport',
  'ferry_terminal',
]);

const INDUSTRIAL_TYPES = new Set([
  'industrial_area',
  'industrial_estate',
  'transport_nagar',
  'logistics_park',
  'port',
  'warehouse',
]);

const LOCALITY_TYPES = new Set([
  'sublocality',
  'sublocality_level_1',
  'sublocality_level_2',
  'sublocality_level_3',
  'neighborhood',
  'administrative_area_level_3',
]);

const CITY_TYPES = new Set([
  'city',
  'locality',
  'postal_town',
  'administrative_area_level_1',
  'administrative_area_level_2',
]);

const LANDMARK_TYPES = new Set([
  'landmark',
  'point_of_interest',
  'tourist_attraction',
  'establishment',
  'natural_feature',
  'park',
  'zoo',
  'museum',
  'place_of_worship',
  'stadium',
  'university',
  'hospital',
]);

/**
 * Determine the small, stable category the UI renders a badge for.
 * Precedence matters: Google often returns ["point_of_interest","train_station"],
 * which must be a Station, not a generic Landmark.
 *
 * @param {string[]} types
 * @returns {PlaceType}
 */
function determinePlaceType(types = []) {
  const set = new Set(
    (Array.isArray(types) ? types : []).map((type) =>
      String(type || '').toLowerCase()
    )
  );

  for (const type of set) {
    if (TRANSIT_TYPES.has(type)) return 'transit_station';
  }
  for (const type of set) {
    if (INDUSTRIAL_TYPES.has(type)) return 'industrial_area';
  }
  for (const type of set) {
    if (LOCALITY_TYPES.has(type)) return 'locality';
  }
  for (const type of set) {
    if (CITY_TYPES.has(type)) return 'city';
  }
  for (const type of set) {
    if (LANDMARK_TYPES.has(type)) return 'landmark';
  }
  return 'address';
}

/**
 * Read one address component from either Google's legacy snake_case payload or
 * the Places API (New) camelCase payload.
 *
 * @param {Array<Record<string, any>>} components
 * @param {string} type
 * @returns {{ long: string, short: string }}
 */
function componentOf(components, type) {
  const list = Array.isArray(components) ? components : [];
  const found = list.find((component) =>
    Array.isArray(component?.types) && component.types.includes(type)
  );
  if (!found) return { long: '', short: '' };

  return {
    long: String(found.longText || found.long_name || found.text || '').trim(),
    short: String(found.shortText || found.short_name || '').trim(),
  };
}

/**
 * Extract the administrative fields the booking form needs.
 *
 * @param {Array<Record<string, any>>} components
 * @param {string} [formattedAddress]
 */
function extractAdministrativeFields(components, formattedAddress = '') {
  const locality = componentOf(components, 'locality');
  const postalTown = componentOf(components, 'postal_town');
  const sublocality = componentOf(components, 'sublocality');
  const admin2 = componentOf(components, 'administrative_area_level_2');
  const admin1 = componentOf(components, 'administrative_area_level_1');
  const postalCode = componentOf(components, 'postal_code');
  const country = componentOf(components, 'country');

  let city = locality.long || postalTown.long || admin2.long || sublocality.long;
  let district = admin2.long || '';

  if (!city && formattedAddress) {
    const parts = String(formattedAddress)
      .split(',')
      .map((part) => part.trim())
      .filter(Boolean);
    if (parts.length >= 2) city = parts[parts.length - 2];
  }

  if (city && district && city.toLowerCase() === district.toLowerCase()) {
    district = '';
  }

  return {
    city,
    district,
    state: admin1.long || admin1.short || '',
    pincode: postalCode.long || '',
    countryCode: country.short || country.long || 'IN',
  };
}

/**
 * Build a concise, human-readable label for a booking input.
 * Google's formatted address is best; strip the trailing ", India" so the
 * field never scrolls for something the country restriction already implies.
 *
 * @param {{ displayName?: string, formattedAddress?: string, city?: string, state?: string }} input
 */
function buildLabel({ displayName, formattedAddress, city, state }) {
  const formatted = String(formattedAddress || '')
    .trim()
    .replace(/,\s*India\s*$/i, '');
  const name = String(displayName || '')
    .trim()
    .replace(/,\s*India\s*$/i, '');

  if (formatted) {
    // POI formatted addresses often contain only the street/locality (e.g.
    // "Fraser Road Area, Patna, Bihar 800001") while the useful identity is
    // the display name ("Patna Junction Railway Station"). Prefix it once,
    // unless the address already contains the name. Both sides are compared
    // AFTER the ", India" strip above — a reverse-geocode provider whose
    // name IS the formatted address would otherwise fail the containment
    // check (its name still carries ", India") and duplicate the label.
    if (name && name.toLowerCase() !== formatted.toLowerCase() && !formatted.toLowerCase().includes(name.toLowerCase())) {
      return `${name}, ${formatted}`;
    }
    return formatted;
  }

  const tail = [city, state].filter(Boolean).join(', ');
  if (name && tail) return `${name}, ${tail}`;
  return name || tail;
}

/**
 * Build a `ResolvedLocation` from a provider-neutral object.
 *
 * @param {object} input
 * @param {string} input.placeId
 * @param {string} input.name
 * @param {string} input.formattedAddress
 * @param {number} input.lat
 * @param {number} input.lng
 * @param {Array<Record<string, any>>} input.addressComponents
 * @param {string[]} input.types
 * @returns {import('../../shared-types/places').ResolvedLocation}
 */
function toResolvedLocation({
  placeId,
  name,
  formattedAddress,
  lat,
  lng,
  addressComponents,
  types,
}) {
  const admin = extractAdministrativeFields(addressComponents, formattedAddress);
  const label = buildLabel({
    displayName: name,
    formattedAddress,
    city: admin.city,
    state: admin.state,
  });

  return {
    placeId: String(placeId || '').trim(),
    label,
    city: admin.city,
    ...(admin.district ? { district: admin.district } : {}),
    state: admin.state,
    ...(admin.pincode ? { pincode: admin.pincode } : {}),
    lat: Number(lat),
    lng: Number(lng),
  };
}

/**
 * Map a provider suggestion into the exact `PlaceSuggestion` contract.
 *
 * @param {object} input
 * @param {string} input.placeId
 * @param {string} input.primaryText
 * @param {string} input.secondaryText
 * @param {string[]} input.types
 * @param {number} [input.distanceMeters]
 * @returns {{ placeId: string, primaryText: string, secondaryText: string, placeType: PlaceType, distanceMeters?: number }}
 */
function toPlaceSuggestion({
  placeId,
  primaryText,
  secondaryText,
  types,
  distanceMeters,
}) {
  const suggestion = {
    placeId: String(placeId || '').trim(),
    primaryText: String(primaryText || '').trim(),
    secondaryText: String(secondaryText || '').trim(),
    placeType: determinePlaceType(types),
  };

  if (Number.isFinite(distanceMeters)) {
    suggestion.distanceMeters = Math.round(distanceMeters);
  }

  return suggestion;
}

module.exports = {
  determinePlaceType,
  componentOf,
  extractAdministrativeFields,
  buildLabel,
  toResolvedLocation,
  toPlaceSuggestion,
};
