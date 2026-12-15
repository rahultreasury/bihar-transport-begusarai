/**
 * places/providers/index.js
 * ---------------------------------------------------------------------------
 * Provider registry. `PLACES_PROVIDER` switches between Google Places API
 * (New) and Mappls/MapmyIndia without touching the controller or cache.
 */

'use strict';

const { getProviderName } = require('../config');
const { PlacesError } = require('../errors');
const { googleProvider } = require('./google');
const { mapplsProvider } = require('./mappls');

const PROVIDERS = Object.freeze({
  google: googleProvider,
  mappls: mapplsProvider,
  mapmyindia: mapplsProvider,
});

let override = null;

/**
 * @returns {{ name: string, autocomplete: Function, details: Function, reverseGeocode: Function }}
 */
function getProvider() {
  if (override) return override;

  const name = getProviderName();
  const provider = PROVIDERS[name];

  if (!provider) {
    throw new PlacesError(
      'PROVIDER_NOT_CONFIGURED',
      'Location search is not configured correctly. Please try again later.',
      503,
      { provider: name }
    );
  }

  return provider;
}

/**
 * Test hook. Passing `null` restores environment-driven selection.
 * @param {object|null} provider
 */
function setProviderForTests(provider) {
  override = provider;
}

module.exports = {
  getProvider,
  setProviderForTests,
  PROVIDERS,
};
