/**
 * placesClient.ts — canonical entry point for the Places API client.
 * Implementation (with Nominatim + local-hub fallback) lives in placesApi.js;
 * this module re-exports it under the placesClient name used by new code.
 */
export {
  placesHttp,
  placesError,
  isCancelled,
  isFallbackEligible,
  autocomplete,
  details,
  reverseGeocode,
  ipLocation,
} from './placesApi';
import placesApi from './placesApi';
export default placesApi;
