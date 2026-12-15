/**
 * Shared TypeScript contract for the Location Autocomplete system.
 *
 * These are the exact JSON shapes exchanged between the React client and
 * `GET /api/v1/places/*`. Keep them in sync with the JSDoc typedefs in
 * `transport-system/backend/services/places/mapping.js`.
 */

/** Logistics-relevant place categories rendered as badges in the UI. */
export type PlaceType =
  | 'city'
  | 'locality'
  | 'transit_station'
  | 'industrial_area'
  | 'landmark'
  | 'address';

/** One autocomplete row. */
export interface PlaceSuggestion {
  placeId: string;
  primaryText: string;
  secondaryText: string;
  placeType: PlaceType;
  /** Straight-line distance from the optional user coordinate, in metres. */
  distanceMeters?: number;
}

/** A suggestion after Place Details has supplied verified geometry. */
export interface ResolvedLocation {
  placeId: string;
  label: string;
  city: string;
  district?: string;
  state: string;
  pincode?: string;
  lat: number;
  lng: number;
}

/** Query parameters accepted by GET /api/v1/places/autocomplete. */
export interface AutocompleteRequest {
  q: string;
  sessionToken: string;
  lat?: number;
  lng?: number;
}

/** Success body of GET /api/v1/places/autocomplete. */
export interface AutocompleteResponse {
  suggestions: PlaceSuggestion[];
  source: 'cache' | 'upstream';
}

/** Success body of GET /api/v1/places/details/:placeId and /reverse. */
export interface ResolvedLocationResponse {
  location: ResolvedLocation;
}

/** Success body of GET /api/v1/places/ip-location (approximate, IP-derived). */
export interface IpLocationResponse {
  approximate: true;
  location: ResolvedLocation;
}

/** Standard error envelope returned by every v1 endpoint. */
export interface PlacesErrorResponse {
  error: {
    code: string;
    message: string;
    requestId: string;
  };
}

/** Booking-state shape stored by the page for each route end. */
export interface RouteLocations {
  pickupLocation: ResolvedLocation | null;
  dropLocation: ResolvedLocation | null;
}
