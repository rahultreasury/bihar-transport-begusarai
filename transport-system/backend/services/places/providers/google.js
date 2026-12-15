/**
 * places/providers/google.js
 * ---------------------------------------------------------------------------
 * Google Places API (New) adapter.
 *
 *   POST https://places.googleapis.com/v1/places:autocomplete
 *   GET  https://places.googleapis.com/v1/places/{placeId}
 *
 * The API key never leaves the server. Session tokens are forwarded unchanged
 * so a burst of keystrokes plus the final details call bill as one session.
 */

'use strict';

const axios = require('axios');

const { getConfig } = require('../config');
const { ProviderError } = require('../errors');
const { withRetry, requestConfig } = require('./http');

const FIELD_MASK = [
  'id',
  'displayName',
  'formattedAddress',
  'location',
  'addressComponents',
  'types',
].join(',');

function apiKey() {
  const key = getConfig().googleApiKey;
  if (!key) {
    throw new ProviderError('Google Places API key is not configured', {
      retryable: false,
      status: 503,
      code: 'PROVIDER_NOT_CONFIGURED',
    });
  }
  return key;
}

/**
 * @param {object} data
 * @returns {Array<{placeId:string, primaryText:string, secondaryText:string, types:string[]}>}
 */
function mapAutocompleteResponse(data) {
  const suggestions = Array.isArray(data?.suggestions) ? data.suggestions : [];

  return suggestions
    .map((entry) => entry?.placePrediction)
    .filter(Boolean)
    .map((prediction) => {
      const primaryText =
        prediction.structuredFormat?.mainText?.text ||
        prediction.text?.text ||
        '';
      const secondaryText =
        prediction.structuredFormat?.secondaryText?.text || '';

      return {
        placeId: prediction.placeId || '',
        primaryText,
        secondaryText,
        types: Array.isArray(prediction.types) ? prediction.types : [],
      };
    })
    .filter((suggestion) => suggestion.placeId && suggestion.primaryText);
}

/**
 * @param {object} data
 * @param {string} fallbackPlaceId
 */
function mapPlaceResponse(data, fallbackPlaceId) {
  if (!data || typeof data !== 'object') {
    throw new ProviderError('Google Place Details returned an empty payload', {
      retryable: false,
      status: 502,
      code: 'UPSTREAM_BAD_PAYLOAD',
    });
  }

  const lat = Number(data.location?.latitude);
  const lng = Number(data.location?.longitude);

  if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
    throw new ProviderError(
      'Google Place Details returned no usable coordinates',
      {
        retryable: false,
        status: 502,
        code: 'UPSTREAM_BAD_PAYLOAD',
      }
    );
  }

  return {
    placeId: data.id || fallbackPlaceId,
    name: data.displayName?.text || '',
    formattedAddress: data.formattedAddress || '',
    lat,
    lng,
    addressComponents: Array.isArray(data.addressComponents)
      ? data.addressComponents
      : [],
    types: Array.isArray(data.types) ? data.types : [],
  };
}

/**
 * @param {object} result Google Geocoding result
 */
function mapGeocodeResult(result) {
  const lat = Number(result?.geometry?.location?.lat);
  const lng = Number(result?.geometry?.location?.lng);

  if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
    throw new ProviderError('Google reverse geocode returned no coordinates', {
      retryable: false,
      status: 502,
      code: 'UPSTREAM_BAD_PAYLOAD',
    });
  }

  return {
    placeId: result.place_id || '',
    name: result.formatted_address || '',
    formattedAddress: result.formatted_address || '',
    lat,
    lng,
    addressComponents: Array.isArray(result.address_components)
      ? result.address_components
      : [],
    types: Array.isArray(result.types) ? result.types : [],
  };
}

const googleProvider = {
  name: 'google',

  /**
   * @param {{ input: string, sessionToken: string, lat: number|null, lng: number|null }} params
   */
  async autocomplete({ input, sessionToken, lat, lng }) {
    const config = getConfig();
    const key = apiKey();
    const center =
      Number.isFinite(lat) && Number.isFinite(lng)
        ? { latitude: lat, longitude: lng }
        : {
            latitude: config.biharCenter.lat,
            longitude: config.biharCenter.lng,
          };

    const body = {
      input,
      includedRegionCodes: ['IN'],
      sessionToken,
      languageCode: 'en',
      locationBias: {
        circle: {
          center,
          radius: config.biharRadiusMeters,
        },
      },
    };

    const response = await withRetry(() =>
      axios.post(
        config.googleAutocompleteUrl,
        body,
        requestConfig({
          'Content-Type': 'application/json',
          'X-Goog-Api-Key': key,
          'X-Goog-FieldMask':
            'suggestions.placePrediction.placeId,' +
            'suggestions.placePrediction.text,' +
            'suggestions.placePrediction.structuredFormat,' +
            'suggestions.placePrediction.types',
        })
      )
    );

    return mapAutocompleteResponse(response.data);
  },

  /**
   * @param {{ placeId: string, sessionToken: string }} params
   */
  async details({ placeId, sessionToken }) {
    const config = getConfig();
    const key = apiKey();

    const response = await withRetry(() =>
      axios.get(
        `${config.googleDetailsBaseUrl}/${encodeURIComponent(placeId)}`,
        {
          ...requestConfig({
            'X-Goog-Api-Key': key,
            'X-Goog-FieldMask': FIELD_MASK,
          }),
          params: { sessionToken, languageCode: 'en' },
        }
      )
    );

    return mapPlaceResponse(response.data, placeId);
  },

  /**
   * @param {{ lat: number, lng: number }} params
   */
  async reverseGeocode({ lat, lng }) {
    const config = getConfig();
    const key = apiKey();

    const response = await withRetry(() =>
      axios.get(config.googleGeocodeUrl, {
        ...requestConfig(),
        params: {
          latlng: `${lat},${lng}`,
          key,
          language: 'en',
          region: 'in',
        },
      })
    );

    const data = response.data || {};
    if (data.status !== 'OK') {
      throw new ProviderError(
        `Google reverse geocode status: ${data.status || 'UNKNOWN'}`,
        {
          retryable: data.status === 'OVER_QUERY_LIMIT' || data.status === 'UNKNOWN_ERROR',
          status: 502,
          code: 'UPSTREAM_ERROR',
        }
      );
    }

    const result = Array.isArray(data.results) ? data.results[0] : null;
    if (!result) {
      throw new ProviderError('Google reverse geocode returned no results', {
        retryable: false,
        status: 502,
        code: 'UPSTREAM_NO_RESULTS',
      });
    }

    return mapGeocodeResult(result);
  },
};

module.exports = {
  googleProvider,
  mapAutocompleteResponse,
  mapPlaceResponse,
  mapGeocodeResult,
};
