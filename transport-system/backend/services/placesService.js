/**
 * placesService.js
 * ---------------------------------------------------------------------------
 * Public facade for the location stack.
 *
 * It serves two generations of callers:
 *
 *  1. LEGACY  /api/places/*  (the mobile app) — the small axios-based helpers
 *     that have existed since the booking screen shipped. Their response shape
 *     is frozen; tests pin it.
 *
 *  2. V1      /api/v1/places/* — the production autocomplete system:
 *     provider adapter + Redis/LRU cache + circuit breaker + ranking.
 *     The implementation lives in `services/places/` and is re-exported here so
 *     existing imports keep working.
 */

'use strict';

const axios = require('axios');

const { GOOGLE_API_BASE } = require('./distanceMatrix');
const { getConfig, DEFAULTS } = require('./places/config');
const query = require('./places/query');
const mapping = require('./places/mapping');
const ranking = require('./places/ranking');
const service = require('./places/service');
const localDataset = require('./places/localDataset');

const PLACES_AUTOCOMPLETE_URL = `${GOOGLE_API_BASE}/place/autocomplete/json`;
const PLACES_DETAILS_URL = `${GOOGLE_API_BASE}/place/details/json`;

const MIN_QUERY_LENGTH = DEFAULTS.minQueryLength;
const MAX_QUERY_LENGTH = DEFAULTS.maxQueryLength;
const MAX_RESULTS = DEFAULTS.maxResults;

/**
 * Is a server-side Google key configured at all?
 * @returns {boolean}
 */
function isGoogleConfigured() {
  return Boolean(getConfig().googleApiKey);
}

/**
 * Legacy normaliser: trims, caps at the maximum and returns null below the
 * minimum. (The v1 contract rejects overlength queries instead of truncating;
 * `validateQuery` is the function to use there.)
 *
 * @param {unknown} value
 * @returns {string|null}
 */
function normalizeQuery(value) {
  if (value === null || value === undefined) return null;
  const str = String(value).replace(query.CONTROL_CHARS, ' ').trim();
  if (str.length < MIN_QUERY_LENGTH) return null;
  return str.slice(0, MAX_QUERY_LENGTH);
}

/**
 * @param {unknown} value
 * @returns {string|undefined}
 */
function normalizeRegion(value) {
  if (value === null || value === undefined) return undefined;
  const str = String(value).trim().toLowerCase();
  if (!str) return undefined;
  return /^[a-z]{2}$/.test(str) ? str : undefined;
}

const isValidLatLng = query.isValidLatLng;

/**
 * Map one legacy Google prediction onto the frozen mobile shape.
 *
 * @param {object} prediction
 * @returns {{placeId:string,label:string,mainText:string,secondaryText:string}}
 */
function toPrediction(prediction) {
  const structured = prediction?.structured_formatting || {};
  const mainText = structured.main_text || prediction?.description || '';
  const secondaryText = structured.secondary_text || '';

  return {
    placeId: prediction?.place_id || '',
    label: prediction?.description || mainText,
    mainText,
    secondaryText,
  };
}

/**
 * LEGACY autocomplete (mobile). Throws on a non-OK Google status; callers
 * decide how to present that. No cache — the v1 stack owns caching.
 *
 * @param {{input:string, region?:string, apiKey:string}} params
 * @returns {Promise<Array<{placeId:string,label:string,mainText:string,secondaryText:string}>>}
 */
async function autocompletePlaces({ input, region, apiKey }) {
  const response = await axios.get(PLACES_AUTOCOMPLETE_URL, {
    params: {
      input,
      components: 'country:IN',
      ...(region ? { region } : {}),
      key: apiKey,
    },
    timeout: 15000,
  });

  const data = response.data;

  if (data.status !== 'OK' && data.status !== 'ZERO_RESULTS') {
    throw new Error(`Google Places status: ${data.status}`);
  }

  const predictions = Array.isArray(data.predictions) ? data.predictions : [];
  return predictions.slice(0, MAX_RESULTS).map(toPrediction);
}

/**
 * LEGACY place details (mobile).
 *
 * @param {{placeId:string, apiKey:string}} params
 * @returns {Promise<{placeId:string,name:string,address:string,lat:number,lng:number}>}
 */
async function getPlaceDetails({ placeId, apiKey }) {
  const response = await axios.get(PLACES_DETAILS_URL, {
    params: {
      place_id: placeId,
      fields: 'place_id,name,formatted_address,geometry,address_components',
      key: apiKey,
    },
    timeout: 15000,
  });

  const data = response.data;

  if (data.status !== 'OK') {
    throw new Error(`Google Place Details status: ${data.status}`);
  }

  const result = data.result || {};
  const location = result.geometry?.location;

  if (!isValidLatLng(location?.lat, location?.lng)) {
    throw new Error('Google Place Details returned no usable coordinates');
  }

  return {
    placeId: result.place_id || placeId,
    name: result.name || '',
    address: result.formatted_address || '',
    lat: location.lat,
    lng: location.lng,
  };
}

module.exports = {
  // Legacy contract
  PLACES_AUTOCOMPLETE_URL,
  PLACES_DETAILS_URL,
  MIN_QUERY_LENGTH,
  MAX_QUERY_LENGTH,
  MAX_RESULTS,
  isGoogleConfigured,
  normalizeQuery,
  normalizeRegion,
  isValidLatLng,
  toPrediction,
  autocompletePlaces,
  getPlaceDetails,

  // V1 contract
  validateQuery: query.validateQuery,
  normalizedQueryKey: query.normalizedQueryKey,
  parseSessionToken: query.parseSessionToken,
  parseOptionalLatLng: query.parseOptionalLatLng,
  buildAutocompleteCacheKey: query.buildAutocompleteCacheKey,
  buildDetailsCacheKey: query.buildDetailsCacheKey,
  buildReverseCacheKey: query.buildReverseCacheKey,
  buildIpLocationCacheKey: query.buildIpLocationCacheKey,
  parseRequiredLatLng: query.parseRequiredLatLng,
  autocompleteV1: service.autocomplete,
  getPlaceDetailsV1: service.details,
  reverseGeocodeV1: service.reverse,
  ipLocationV1: service.ipLocation,
  resetV1ForTests: service.resetForTests,

  // Shared helpers used by controllers/tests
  determinePlaceType: mapping.determinePlaceType,
  toPlaceSuggestion: mapping.toPlaceSuggestion,
  toResolvedLocation: mapping.toResolvedLocation,
  rankSuggestions: ranking.rankSuggestions,
  scoreSuggestion: ranking.scoreSuggestion,
  distanceMeters: ranking.distanceMeters,
  localDataset,
};
