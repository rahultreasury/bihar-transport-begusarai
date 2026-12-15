/**
 * Shared TypeScript contract for the live tracking experience.
 *
 * Mirrors the JSON produced by:
 *   GET   /api/v1/public/track/:identifier
 *   GET   /api/v1/public/enquiries/:code/offer
 *   PATCH /api/v1/public/enquiries/:code/offer
 *
 * Keep in sync with backend/services/PriceMeterService.js and
 * backend/services/VehicleMatchingService.js.
 */

export type AcceptanceTone = 'slate' | 'sky' | 'amber' | 'emerald';
export type AcceptanceKey = 'FAIR' | 'GOOD' | 'HIGH' | 'INSTANT';

export interface AcceptanceBand {
  key: AcceptanceKey;
  label: string;
  tone: AcceptanceTone;
  /** 0–100 position on the meter track. */
  progress: number;
}

export interface FareOfferState {
  /** Last value persisted by the backend, or null before the first offer. */
  customerOfferInr: number | null;
  /** Always present — the value the meter should render. */
  effectiveOfferInr: number;
  recommendedMinInr: number;
  recommendedMaxInr: number;
  /** recommendedMaxInr × 1.6 (rounded to ₹100). */
  capInr: number;
  stepInr: number;
  updatedAt: string | null;
  band: AcceptanceBand;
}

export interface MatchedVehicleCandidate {
  id: string;
  /** Always equal to the customer's requested vehicle type. */
  vehicleType: string;
  vehicleModel: string;
  /** e.g. BR-01-G•-••42 */
  maskedPlate: string;
  driverName: string;
  driverRating: number;
  driverVerified: boolean;
  /** 1.5, 2.6 or 3.8 — identical to the truck's approach route on the map. */
  distanceKm: number;
  etaMinutes: number;
  approachLabel: string;
  approachBearing?: number;
  matchScore: number;
  matchLabel: string;
  source: 'fleet' | 'matching-preview';
}

export interface MatchingPayload {
  vehicleType: string;
  candidates: MatchedVehicleCandidate[];
  updatedAt: string;
  locked?: boolean;
}

export interface OfferUpdateResponse {
  requestId: string;
  enquiryId: string;
  bookingId: string;
  offer: FareOfferState;
  matching: MatchingPayload;
}

export interface LatLngLiteral {
  lat: number;
  lng: number;
}

export interface ConfirmedVehicle {
  vehicleNumber: string | null;
  driverName: string | null;
  driverPhone: string | null;
  driverRating?: number | null;
}

export interface RoadSnappedTruckMapProps {
  pickup: LatLngLiteral | null;
  drop?: LatLngLiteral | null;
  candidates: MatchedVehicleCandidate[];
  vehicleType: string;
  offerInr: number;
  /** Increment on every accepted offer to trigger the 4s boost animation. */
  pulseToken: number;
  confirmed: boolean;
  confirmedVehicle?: ConfirmedVehicle | null;
  className?: string;
}
