/**
 * places/providers/mappls.js
 * ---------------------------------------------------------------------------
 * Mappls / MapmyIndia adapter.
 *
 * Select it with `PLACES_PROVIDER=mappls` (or `mapmyindia`). Credentials come
 * from `MAPPLS_ACCESS_TOKEN`, or from `MAPPLS_CLIENT_ID` +
 * `MAPPLS_CLIENT_SECRET` via the OAuth client-credentials grant. The access
 * token is cached in-process until 60 seconds before it expires.
 *
 * The adapter exposes exactly the same interface as Google, so switching
 * providers changes nothing in the controller, cache or ranking layers.
 */

'use strict';

const axios = require('axios');

const { getConfig } = require('../config');
const { ProviderError } = require('../errors');
const { withRetry, requestConfig } = require('./http');

let cachedToken = null;
let cachedTokenExpiresAt = 0;

function clearTokenCache() {
  cachedToken = null;
  cachedTokenExpiresAt = 0;
}

async function fetchOAuthToken() {
  const config = getConfig();

  if (!config.mapplsClientId || !config.mapplsClientSecret) {
    throw new ProviderError('Mappls credentials are not configured', {
      retryable: false,
      status: 503,
      code: 'PROVIDER_NOT_CONFIGURED',
    });
  }

  const response = await axios.post(
    config.mapplsTokenUrl,
    new URLSearchParams({
      grant_type: 'client_credentials',
      client_id: config.mapplsClientId,
      client_secret: config.mapplsClientSecret,
    }).toString(),
    requestConfig({ 'Content-Type': 'application/x-www-form-urlencoded' })
  );

  const token = response.data?.access_token;
  if (!token) {
    throw new ProviderError('Mappls OAuth response did not include a token', {
      retryable: false,
      status: 502,
      code: 'UPSTREAM_BAD_PAYLOAD',
    });
  }

  const expiresIn = Number(response.data?.expires_in);
  const ttlMs = Number.isFinite(expiresIn) && expiresIn > 0 ? expiresIn * 1000 : 3600_000;
  cachedToken = token;
  cachedTokenExpiresAt = Date.now() + Math.max(60_000, ttlMs - 60_000);
  return token;
}

async function accessToken() {
  const config = getConfig();
  if (config.mapplsAccessToken) return config.mapplsAccessToken;

  if (cachedToken && Date.now() < cachedTokenExpiresAt) {
    return cachedToken;
  }

  return fetchOAuthToken();
}

function pickFirst(...values) {
  return values.find((value) => value !== undefined && value !== null && value !== '') || '';
}

function asNumber(value) {
  const number = Number(value);
  return Number.isFinite(number) ? number : NaN;
}

function normalizeTokenObject(source) {
  const addressTokens = source?.addressTokens || source?.address_tokens || {};

  return {
    city: pickFirst(
      source?.city,
      source?.district,
      addressTokens?.city,
      addressTokens?.subDistrict
    ),
    district: pickFirst(source?.district, addressTokens?.district),
    state: pickFirst(source?.state, addressTokens?.state),
    pincode: pickFirst(source?.pincode, source?.pinCode, addressTokens?.pinCode),
  };
}

/**
 * @param {object} source
 * @param {string} fallbackPlaceId
 */
function mapMapplsPlace(source, fallbackPlaceId) {
  const lat = asNumber(
    pickFirst(source?.latitude, source?.lat, source?.location?.latitude)
  );
  const lng = asNumber(
    pickFirst(source?.longitude, source?.lng, source?.location?.longitude)
  );

  if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
    throw new ProviderError('Mappls place response returned no coordinates', {
      retryable: false,
      status: 502,
      code: 'UPSTREAM_BAD_PAYLOAD',
    });
  }

  const admin = normalizeTokenObject(source);
  const name = pickFirst(source?.placeName, source?.name, source?.poi);
  const formattedAddress = pickFirst(
    source?.placeAddress,
    source?.formattedAddress,
    source?.address
  );

  const components = [];
  if (admin.city) {
    components.push({ longText: admin.city, shortText: admin.city, types: ['locality'] });
  }
  if (admin.district) {
    components.push({
      longText: admin.district,
      shortText: admin.district,
      types: ['administrative_area_level_2'],
    });
  }
  if (admin.state) {
    components.push({
      longText: admin.state,
      shortText: admin.state,
      types: ['administrative_area_level_1'],
    });
  }
  if (admin.pincode) {
    components.push({
      longText: String(admin.pincode),
      shortText: String(admin.pincode),
      types: ['postal_code'],
    });
  }

  const rawType = pickFirst(source?.type, source?.placeType);
  const types = Array.isArray(source?.types)
    ? source.types
    : rawType
      ? [String(rawType)]
      : [];

  return {
    placeId: pickFirst(source?.eLoc, source?.placeId, fallbackPlaceId),
    name,
    formattedAddress,
    lat,
    lng,
    addressComponents: components,
    types,
  };
}

function mapAutocompleteResponse(data) {
  const list =
    data?.suggestedLocations ||
    data?.predictions ||
    data?.results ||
    (Array.isArray(data) ? data : []);

  return (Array.isArray(list) ? list : [])
    .map((item) => {
      const lat = asNumber(pickFirst(item?.latitude, item?.lat));
      const lng = asNumber(pickFirst(item?.longitude, item?.lng));
      const rawType = pickFirst(item?.type, item?.placeType);
      const types = Array.isArray(item?.types)
        ? item.types
        : rawType
          ? [String(rawType)]
          : [];

      return {
        placeId: pickFirst(item?.eLoc, item?.placeId),
        primaryText: pickFirst(item?.placeName, item?.name, item?.poi),
        secondaryText: pickFirst(item?.placeAddress, item?.address),
        types,
        ...(Number.isFinite(lat) && Number.isFinite(lng) ? { lat, lng } : {}),
      };
    })
    .filter((suggestion) => suggestion.placeId && suggestion.primaryText);
}

const mapplsProvider = {
  name: 'mappls',

  async autocomplete({ input, lat, lng }) {
    const config = getConfig();
    const token = await accessToken();

    const params = {
      query: input,
      region: 'IND',
      access_token: token,
    };

    if (Number.isFinite(lat) && Number.isFinite(lng)) {
      params.location = `${lat},${lng}`;
    }

    const response = await withRetry(() =>
      axios.get(config.mapplsAutosuggestUrl, {
        ...requestConfig(),
        params,
      })
    );

    return mapAutocompleteResponse(response.data);
  },

  async details({ placeId }) {
    const config = getConfig();
    const token = await accessToken();

    const response = await withRetry(() =>
      axios.get(config.mapplsDetailsUrl, {
        ...requestConfig(),
        params: { eLoc: placeId, access_token: token },
      })
    );

    const payload = response.data?.data || response.data?.result || response.data;
    const source = Array.isArray(payload) ? payload[0] : payload;

    if (!source) {
      throw new ProviderError('Mappls place details returned no result', {
        retryable: false,
        status: 404,
        code: 'PLACE_NOT_FOUND',
      });
    }

    return mapMapplsPlace(source, placeId);
  },

  async reverseGeocode({ lat, lng }) {
    const config = getConfig();
    const token = await accessToken();

    const response = await withRetry(() =>
      axios.get(config.mapplsReverseUrl, {
        ...requestConfig(),
        params: { lat, lng, access_token: token },
      })
    );

    const payload = response.data?.data || response.data?.result || response.data;
    const source = Array.isArray(payload) ? payload[0] : payload;

    if (!source) {
      throw new ProviderError('Mappls reverse geocode returned no result', {
        retryable: false,
        status: 404,
        code: 'PLACE_NOT_FOUND',
      });
    }

    const mapped = mapMapplsPlace(source, '');
    return {
      ...mapped,
      lat,
      lng,
      name: mapped.name || mapped.formattedAddress,
      formattedAddress: mapped.formattedAddress || mapped.name,
    };
  },
};

module.exports = {
  mapplsProvider,
  clearTokenCache,
  mapAutocompleteResponse,
  mapMapplsPlace,
};
