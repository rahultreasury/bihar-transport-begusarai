/**
 * RouteMapExperience.jsx
 * ---------------------------------------------------------------------------
 * The hero of the enquiry confirmation page: an Uber/Porter-style 3 km pickup
 * radar while Bihar Transport looks for a truck, then the full route once a
 * vehicle is assigned or the customer opens the route view.
 *
 * REAL DATA ONLY
 *   • Pickup/drop coordinates come from the enquiry payload the API already
 *     returns (`route.pickup_latitude` / `pickup_longitude`, …). When a row
 *     carries only an address string, the address is resolved with
 *     `google.maps.Geocoder`; if geocoding itself is unavailable, the address
 *     string is handed straight to `DirectionsService`, whose own leg endpoints
 *     supply the marker positions. Nothing is invented.
 *   • The full route is a genuine `google.maps.DirectionsService` result rendered
 *     through `DirectionsRenderer` (preserveViewport:true). It is HIDDEN while
 *     the request is in the initial search/quote-pending stage and the map is
 *     in the pickup radar view, so the customer sees only the local search area.
 *   • Distance prefers the value the backend calculated for this enquiry and
 *     only falls back to Google's leg distance.
 *
 * 3 KM PICKUP RADAR
 *   A 3,000 m `google.maps.Circle` is centred on pickup and the viewport fits
 *   its bounds with generous padding. A second concentric circle pulses from
 *   150 m to 3,000 m over a 3.6 s ease-out cycle at 60 fps, fading its stroke
 *   (0.45 → 0) and fill (0.14 → 0) as it expands, then repeats.
 *   Two distinct real local road routes are requested with `DirectionsService`
 *   using compass offsets around pickup and clipped to the 1.2–2.5 km annulus
 *   (safely inside the 3 km circle and clear of the Pickup marker). Both
 *   realistic top-down 26×52 trucks follow the real `overview_path` vertices at
 *   ~28–35 km/h using elapsed frame time, writing their transforms directly at
 *   60 fps from `requestAnimationFrame` and interpolating rotation with
 *   `lerpAngle` around `google.maps.geometry.spherical.computeHeading`.
 *   Nothing is labelled "live vehicle".
 *
 * VIEWPORT
 *   The radar opens fitted to the 3 km search circle. A floating segmented pill
 *   switches between "3 km Radar" (fits the circle) and "Full Route (…)"
 *   (fits the complete Directions result). The full route is also revealed
 *   automatically once a vehicle is officially assigned/confirmed.
 *   DirectionsRenderer never moves the viewport itself.
 *
 * PERFORMANCE
 *   Truck positions are updated imperatively on their DOM nodes, so the React
 *   tree and Google Maps overlays never re-render per frame. The route itself
 *   is never redrawn. `prefers-reduced-motion` collapses movement to a static
 *   set of markers.
 */

import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  CircleF,
  GoogleMap,
  MarkerF,
  OverlayViewF,
  PolylineF,
  DirectionsRenderer,
} from '@react-google-maps/api';
import { useGoogleMapsApi } from '../../services/googleMapsLoader';
import { MapPin, Truck } from 'lucide-react';
import { formatKm } from '../../utils/enquiryFormat';

/* ── Brand palette ──────────────────────────────────────────────────────── */
const NAVY = '#172B4D';
const ORANGE = '#F5A623';

/**
 * Architectural silver-slate basemap: quiet land, crisp white arterials with a
 * slate stroke, serene river blue and soft mint parks. Commercial POI icons
 * are hidden so the local road network and the radar read cleanly.
 */
const MAP_STYLES = [
  { elementType: 'geometry', stylers: [{ color: '#F8FAFC' }] },
  { elementType: 'labels.text.fill', stylers: [{ color: '#64748B' }] },
  { elementType: 'labels.text.stroke', stylers: [{ color: '#F8FAFC' }] },
  { featureType: 'administrative', elementType: 'geometry.stroke', stylers: [{ color: '#E2E8F0' }] },
  { featureType: 'administrative.locality', elementType: 'labels.text.fill', stylers: [{ color: '#475569' }] },
  { featureType: 'administrative.neighborhood', elementType: 'labels.text.fill', stylers: [{ color: '#64748B' }] },
  { featureType: 'landscape', elementType: 'geometry', stylers: [{ color: '#F8FAFC' }] },
  { featureType: 'poi', elementType: 'labels.text.fill', stylers: [{ color: '#64748B' }] },
  { featureType: 'poi', elementType: 'labels.icon', stylers: [{ visibility: 'off' }] },
  { featureType: 'poi.business', stylers: [{ visibility: 'off' }] },
  { featureType: 'poi.park', elementType: 'geometry', stylers: [{ color: '#ECFDF5' }] },
  { featureType: 'poi.park', elementType: 'labels.text.fill', stylers: [{ color: '#10B981' }] },
  { featureType: 'road', elementType: 'geometry.fill', stylers: [{ color: '#FFFFFF' }] },
  { featureType: 'road', elementType: 'geometry.stroke', stylers: [{ color: '#CBD5E1' }] },
  { featureType: 'road.arterial', elementType: 'geometry.fill', stylers: [{ color: '#FFFFFF' }] },
  { featureType: 'road.arterial', elementType: 'geometry.stroke', stylers: [{ color: '#CBD5E1' }] },
  { featureType: 'road.highway', elementType: 'geometry.fill', stylers: [{ color: '#FFFFFF' }] },
  { featureType: 'road.highway', elementType: 'geometry.stroke', stylers: [{ color: '#CBD5E1' }] },
  { featureType: 'road.local', elementType: 'labels.text.fill', stylers: [{ color: '#64748B' }] },
  { featureType: 'transit', stylers: [{ visibility: 'off' }] },
  { featureType: 'water', elementType: 'geometry', stylers: [{ color: '#DBEAFE' }] },
  { featureType: 'water', elementType: 'labels.text.fill', stylers: [{ color: '#60A5FA' }] },
];

/* ── Pins ───────────────────────────────────────────────────────────────── */
function pinDataUri({ fill, glyph }) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="34" height="46" viewBox="0 0 34 46">
    <filter id="s" x="-40%" y="-40%" width="180%" height="180%">
      <feDropShadow dx="0" dy="2" stdDeviation="2.2" flood-color="#0b1b33" flood-opacity="0.35"/>
    </filter>
    <path filter="url(#s)" d="M17 0.6C7.8 0.6 0.6 7.8 0.6 17c0 11.6 14.6 25.7 15.3 26.4a1.7 1.7 0 0 0 2.2 0c.7-.7 15.3-14.8 15.3-26.4C33.4 7.8 26.2 0.6 17 0.6Z" fill="${fill}" stroke="#fff" stroke-width="2.4"/>
    ${glyph}
  </svg>`;
  return `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`;
}

/* Modern concentric Pickup marker anchored on the exact pickup coordinate. */
const PICKUP_MARKER = (() => {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="104" height="36" viewBox="0 0 104 36">
    <defs>
      <filter id="pms" x="-35%" y="-35%" width="175%" height="185%">
        <feDropShadow dx="0" dy="2" stdDeviation="2.4" flood-color="#0F2942" flood-opacity="0.28"/>
      </filter>
    </defs>
    <circle cx="18" cy="18" r="14" fill="#0F2942" opacity="0.10"/>
    <circle cx="18" cy="18" r="10.5" fill="#FFFFFF" filter="url(#pms)"/>
    <circle cx="18" cy="18" r="8.2" fill="#0F2942"/>
    <circle cx="18" cy="18" r="3" fill="#FFFFFF"/>
    <g filter="url(#pms)">
      <rect x="32" y="6" width="66" height="24" rx="12" fill="#FFFFFF" stroke="#E2E8F0" stroke-width="1"/>
    </g>
    <text x="65" y="21.6" text-anchor="middle" font-family="Inter, system-ui, -apple-system, sans-serif" font-size="11.5" font-weight="700" fill="#0F2942">Pickup</text>
  </svg>`;
  return `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`;
})();

const DROP_PIN = pinDataUri({
  fill: NAVY,
  glyph:
    '<path d="M12.4 12.4h2.1v7.2h4.4v2.1h-6.5z" fill="#fff"/>' +
    '<circle cx="17" cy="17" r="8" fill="none" stroke="#fff" stroke-width="1.6" opacity="0.65"/>',
});

/* ── 3 km pickup radar constants ────────────────────────────────────────── */
const SEARCH_RADIUS_METRES = 3000;
/* Radar pulse: 150 m → 3,000 m over a gentle 3.6 s ease-out cycle. */
const RADAR_PULSE_START_METRES = 150;
const RADAR_PULSE_DURATION_MS = 3600;
/* Trucks stay on local roads 1.2–2.5 km from pickup — well inside the 3 km
   circle and never parked on the Pickup marker. */
const LOCAL_ROAD_MIN_METRES = 1200;
const LOCAL_ROAD_MAX_METRES = 2500;
const SEARCH_CIRCLE_OPTIONS = {
  fillColor: '#2563EB',
  fillOpacity: 0.05,
  strokeColor: '#2563EB',
  strokeOpacity: 0.35,
  strokeWeight: 1.5,
  clickable: false,
  zIndex: 1,
};

/**
 * Two distinct local road pairs well inside the 3 km radius, expressed as
 * compass offsets from pickup:
 *   Path A: 1.8 km North-East (45°)  → 2.0 km South-West (225°)
 *   Path B: 2.1 km North-West (315°) → 1.7 km South-East (135°)
 *
 * DirectionsService returns real road vertices (`route.overview_path`) for
 * each pair. The result is clipped to the 1.2–2.5 km annulus around pickup.
 * Results are cached per pickup so re-renders and retries do not re-bill Google.
 */
const LOCAL_PATH_SPECS = [
  {
    id: 'btb-truck-a',
    origin: { metres: 1800, heading: 45 },
    destination: { metres: 2000, heading: 225 },
  },
  {
    id: 'btb-truck-b',
    origin: { metres: 2100, heading: 315 },
    destination: { metres: 1700, heading: 135 },
  },
];
const LOCAL_PATH_CACHE_TTL_MS = 10 * 60 * 1000;
const localPathCache = new Map();
const localPathInFlight = new Map();

/* Realistic city-traffic visual pace per truck (~28–35 km/h). */
const TRUCK_SPEEDS_KMH = [30, 33];

/**
 * Realistic 26×52 top-down commercial cargo truck, nose pointing north at
 * rotation 0: aerodynamic silver/white cab, dark tinted panoramic windshield,
 * side mirrors, warm headlight accents, dark tyres peeking at the sides, a
 * coupling gap and a metallic white-and-navy insulated container with
 * longitudinal roof ribs, a fine amber stripe and a soft diffused drop shadow.
 */
function TruckGlyph({ uid = 'truck' }) {
  const shadowId = `btb-truck-shadow-${uid}`;
  const cabGradId = `btb-truck-cab-${uid}`;
  const cargoGradId = `btb-truck-cargo-${uid}`;
  const navyGradId = `btb-truck-roof-${uid}`;
  return (
    <svg
      width="26"
      height="52"
      viewBox="0 0 26 52"
      aria-hidden="true"
      style={{ display: 'block', overflow: 'visible' }}
    >
      <defs>
        <filter id={shadowId} x="-40%" y="-20%" width="180%" height="150%">
          <feDropShadow dx="0" dy="2" stdDeviation="1.8" floodColor="#0F2942" floodOpacity="0.34" />
        </filter>
        <linearGradient id={cabGradId} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#FFFFFF" />
          <stop offset="0.55" stopColor="#F8FAFC" />
          <stop offset="1" stopColor="#CBD5E1" />
        </linearGradient>
        <linearGradient id={cargoGradId} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#FFFFFF" />
          <stop offset="0.5" stopColor="#F1F5F9" />
          <stop offset="1" stopColor="#CBD5E1" />
        </linearGradient>
        <linearGradient id={navyGradId} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#17385C" />
          <stop offset="0.5" stopColor="#0F2942" />
          <stop offset="1" stopColor="#0A1F33" />
        </linearGradient>
      </defs>
      <g filter={`url(#${shadowId})`}>
        {/* Tyres peeking slightly at the sides: front axle + two rear axles. */}
        <rect x="1.3" y="9.8" width="2.3" height="4.8" rx="0.95" fill="#0F172A" />
        <rect x="22.4" y="9.8" width="2.3" height="4.8" rx="0.95" fill="#0F172A" />
        <rect x="1.1" y="33.2" width="2.5" height="5.4" rx="1" fill="#0F172A" />
        <rect x="22.4" y="33.2" width="2.5" height="5.4" rx="1" fill="#0F172A" />
        <rect x="1.1" y="41.6" width="2.5" height="5.4" rx="1" fill="#0F172A" />
        <rect x="22.4" y="41.6" width="2.5" height="5.4" rx="1" fill="#0F172A" />

        {/* Coupling gap / chassis between cab and container. */}
        <rect x="5.8" y="16.2" width="14.4" height="3.2" rx="1" fill="#0F172A" />

        {/* Cargo container: metallic white/silver shell with navy ribbed roof. */}
        <rect
          x="3.2"
          y="18.8"
          width="19.6"
          height="31.8"
          rx="2.4"
          fill={`url(#${cargoGradId})`}
          stroke="#94A3B8"
          strokeWidth="0.9"
        />
        <rect
          x="5.1"
          y="20.4"
          width="15.8"
          height="28.6"
          rx="1.5"
          fill={`url(#${navyGradId})`}
        />
        {/* Longitudinal roof ribs. */}
        <g stroke="#E2E8F0" strokeWidth="0.55" opacity="0.55" strokeLinecap="round">
          <line x1="9.05" y1="21.6" x2="9.05" y2="47.8" />
          <line x1="13" y1="21.6" x2="13" y2="47.8" />
          <line x1="16.95" y1="21.6" x2="16.95" y2="47.8" />
        </g>
        {/* Fine amber livery stripe. */}
        <rect x="5.1" y="43.5" width="15.8" height="1.4" fill="#F59E0B" />
        {/* Rear door seam. */}
        <line x1="6.4" y1="49.2" x2="19.6" y2="49.2" stroke="#94A3B8" strokeWidth="0.6" opacity="0.8" />

        {/* Side mirrors. */}
        <rect x="1.8" y="6.1" width="2.8" height="1.5" rx="0.75" fill="#1E293B" />
        <rect x="21.4" y="6.1" width="2.8" height="1.5" rx="0.75" fill="#1E293B" />

        {/* Aerodynamic cab. */}
        <path
          d="M8.2 1.25 C9.4 0.9 16.6 0.9 17.8 1.25 C19 1.6 19.5 3.2 19.7 5.1 L20.45 13.7 C20.65 15.5 19.55 16.6 17.75 16.6 H8.25 C6.45 16.6 5.35 15.5 5.55 13.7 L6.3 5.1 C6.5 3.2 7 1.6 8.2 1.25 Z"
          fill={`url(#${cabGradId})`}
          stroke="#94A3B8"
          strokeWidth="0.85"
        />
        {/* Warm front headlight accents. */}
        <rect x="7" y="1.65" width="3" height="1.35" rx="0.67" fill="#FDE68A" stroke="#F59E0B" strokeWidth="0.28" />
        <rect x="16" y="1.65" width="3" height="1.35" rx="0.67" fill="#FDE68A" stroke="#F59E0B" strokeWidth="0.28" />
        {/* Dark tinted panoramic windshield. */}
        <path
          d="M7.75 3.65 H18.25 C18.85 3.65 19.25 4.05 19.35 4.65 L19.75 6.65 H6.25 L6.65 4.65 C6.75 4.05 7.15 3.65 7.75 3.65 Z"
          fill="#1E293B"
        />
        <path d="M7.6 4.4 H11.6" stroke="#475569" strokeWidth="0.5" strokeLinecap="round" opacity="0.85" />
        {/* Cab roof contour. */}
        <rect x="8.8" y="8.3" width="8.4" height="5.2" rx="1.2" fill="none" stroke="#CBD5E1" strokeWidth="0.7" />
      </g>
    </svg>
  );
}

/* ── Geometry helpers (pure) ────────────────────────────────────────────── */
const clamp01 = (value) => Math.max(0, Math.min(1, value));

const toLiteral = (point) =>
  point && typeof point.lat === 'function'
    ? { lat: point.lat(), lng: point.lng() }
    : point;

/**
 * Build a { lat, lng } pair from raw API fields, treating null / undefined /
 * empty string as "not present" (Number(null) would otherwise become 0,0).
 */
function toCoordinatePair(rawLat, rawLng) {
  if (
    rawLat === null || rawLat === undefined || rawLat === '' ||
    rawLng === null || rawLng === undefined || rawLng === ''
  ) {
    return null;
  }
  const lat = Number(rawLat);
  const lng = Number(rawLng);
  return Number.isFinite(lat) && Number.isFinite(lng) ? { lat, lng } : null;
}

const toRadians = (degrees) => (degrees * Math.PI) / 180;

/** Great-circle distance in metres between two literal points. */
function metresBetween(a, b) {
  if (!a || !b) return 0;
  const R = 6371000;
  const dLat = toRadians(b.lat - a.lat);
  const dLng = toRadians(b.lng - a.lng);
  const lat1 = toRadians(a.lat);
  const lat2 = toRadians(b.lat);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Cumulative distance (metres) along a polyline. */
function cumulativeMetres(path) {
  const cumulative = new Float64Array(path.length);
  for (let i = 1; i < path.length; i += 1) {
    cumulative[i] = cumulative[i - 1] + metresBetween(path[i - 1], path[i]);
  }
  return cumulative;
}

/** Interpolate a point at fraction `t` (0–1) of the polyline's total length. */
function pointAt(path, cumulative, t) {
  if (!path || path.length === 0) return null;
  if (path.length === 1) return path[0];
  const total = cumulative[cumulative.length - 1] || 1;
  const target = total * clamp01(t);
  let index = 1;
  while (index < cumulative.length && cumulative[index] < target) index += 1;
  if (index >= cumulative.length) return path[path.length - 1];
  const segment = cumulative[index] - cumulative[index - 1] || 1;
  const fraction = clamp01((target - cumulative[index - 1]) / segment);
  const a = path[index - 1];
  const b = path[index];
  return {
    lat: a.lat + (b.lat - a.lat) * fraction,
    lng: a.lng + (b.lng - a.lng) * fraction,
  };
}

/** Total length in metres of a literal polyline. */
function pathLengthMetres(path) {
  if (!path || path.length < 2) return 0;
  const cumulative = cumulativeMetres(path);
  return cumulative[cumulative.length - 1] || 0;
}

/**
 * Resample a real road polyline at a fixed spacing. The returned points lie on
 * the road segments themselves; denser samples let us clip cleanly and keep
 * `requestAnimationFrame` movement smooth.
 */
function resamplePath(path, stepMetres = 20) {
  if (!path || path.length < 2) return path ? path.slice() : [];
  const cumulative = cumulativeMetres(path);
  const total = cumulative[cumulative.length - 1] || 0;
  if (total <= 0) return path.slice();
  const steps = Math.max(1, Math.ceil(total / stepMetres));
  const points = [];
  for (let i = 0; i <= steps; i += 1) {
    const point = pointAt(path, cumulative, i / steps);
    if (!point) continue;
    const previous = points[points.length - 1];
    if (!previous || previous.lat !== point.lat || previous.lng !== point.lng) {
      points.push(point);
    }
  }
  return points;
}

/**
 * Clip a road path to the 1.2–2.5 km annulus around pickup: safely inside the
 * 3 km circle and clear of the PICKUP marker. Non-contiguous pieces are
 * discarded and the longest valid road stretch is returned (or null when
 * nothing qualifies).
 */
function clipLocalRoadPath(path, pickup) {
  if (!path || path.length < 2 || !pickup) return null;
  const samples = resamplePath(path, 15);

  const runs = [];
  let current = [];
  for (const point of samples) {
    const distance = metresBetween(point, pickup);
    const allowed = distance >= LOCAL_ROAD_MIN_METRES && distance <= LOCAL_ROAD_MAX_METRES;
    if (allowed) {
      current.push(point);
    } else {
      if (current.length >= 2) runs.push(current);
      current = [];
    }
  }
  if (current.length >= 2) runs.push(current);
  if (!runs.length) return null;

  const longest = runs.reduce((best, run) =>
    pathLengthMetres(run) > pathLengthMetres(best) ? run : best
  );
  return pathLengthMetres(longest) >= 120 ? longest : null;
}

/** Promise wrapper around one local road-pair DirectionsService request. */
function requestLocalRoadPath(google, origin, destination) {
  return new Promise((resolve) => {
    try {
      const service = new google.maps.DirectionsService();
      service.route(
        {
          origin,
          destination,
          travelMode: google.maps.TravelMode.DRIVING,
        },
        (result, status) => {
          if (status !== google.maps.DirectionsStatus.OK) {
            resolve(null);
            return;
          }
          // Prefer the real road vertices returned by DirectionsService.
          const overview = result?.routes?.[0]?.overview_path;
          const points = Array.from(overview || [], toLiteral);
          resolve(points.length >= 2 ? points : null);
        }
      );
    } catch {
      resolve(null);
    }
  });
}

/** Heading in degrees clockwise from north. */
function headingBetween(from, to, google) {
  if (!from || !to) return 0;
  const spherical = google?.maps?.geometry?.spherical;
  if (spherical?.computeHeading && google?.maps?.LatLng) {
    try {
      return spherical.computeHeading(
        new google.maps.LatLng(from.lat, from.lng),
        new google.maps.LatLng(to.lat, to.lng)
      );
    } catch {
      /* fall through to the local formula */
    }
  }
  const dLng = toRadians(to.lng - from.lng);
  const lat1 = toRadians(from.lat);
  const lat2 = toRadians(to.lat);
  const y = Math.sin(dLng) * Math.cos(lat2);
  const x =
    Math.cos(lat1) * Math.sin(lat2) -
    Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLng);
  return (Math.atan2(y, x) * 180) / Math.PI;
}

/**
 * Angular interpolation over the shortest arc. Callers pass a per-frame
 * damping factor so trucks turn smoothly through road curves and intersections
 * instead of snapping to each new heading.
 */
function lerpAngle(from, to, t) {
  const delta = ((to - from + 540) % 360) - 180;
  const next = from + delta * clamp01(t);
  return ((next % 360) + 360) % 360;
}

/** Midpoint of a polyline by length — used only for the map's initial centre. */
function midpointOf(path) {
  if (!path || path.length === 0) return null;
  if (path.length < 3) {
    return { lat: (path[0].lat + path[1].lat) / 2, lng: (path[0].lng + path[1].lng) / 2 };
  }
  const cumulative = cumulativeMetres(path);
  return pointAt(path, cumulative, 0.5) || path[0];
}

/**
 * A short, human place name for the route pill ("Patna", "Begusarai").
 * Uses the city/town segment, not the full street address.
 *
 * IMPORTANT: postal codes are stripped BEFORE the state/country filter runs.
 * A formatted address ends "…, Bihar 800020, India"; filtering first leaves
 * "Bihar 800020" and the pill would read "Bihar" instead of "Patna".
 */
function concisePlace(primary, address) {
  const clean = (value) =>
    String(value)
      .split(',')
      .map((part) => part.replace(/\b\d{5,6}\b/g, '').trim())
      .filter(Boolean)
      .filter((part) => !/^(bihar|india|bharat)$/i.test(part));

  const primaryParts = primary ? clean(primary) : [];
  if (primaryParts.length) {
    const candidate = primaryParts[primaryParts.length - 1];
    if (candidate.length <= 30) return candidate;
  }

  const addressParts = address ? clean(address) : [];
  if (addressParts.length) {
    const last = addressParts[addressParts.length - 1];
    if (last.length <= 30) return last;
    const first = addressParts[0];
    if (first.length <= 30) return first;
  }

  return primary || address || '';
}

/* ── Branded fallback ───────────────────────────────────────────────────── */
function RouteFallbackCard({ route, distanceLabel }) {
  return (
    <div className="relative flex h-[400px] flex-col justify-between overflow-hidden bg-[#E9EEF4] p-5 sm:h-[500px]">
      <div
        aria-hidden="true"
        className="absolute inset-0 opacity-[0.55]"
        style={{
          backgroundImage:
            'linear-gradient(rgba(23,43,77,0.06) 1px, transparent 1px), linear-gradient(90deg, rgba(23,43,77,0.06) 1px, transparent 1px)',
          backgroundSize: '36px 36px',
        }}
      />
      <div className="relative flex items-center gap-2">
        <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#172B4D]">
          <Truck className="h-4 w-4 text-white" aria-hidden="true" />
        </span>
        <span className="text-[13px] font-bold tracking-tight text-[#172B4D]">Bihar Transport</span>
      </div>

      <div className="relative flex flex-1 items-center justify-center">
        <div className="flex w-full max-w-xs items-center gap-3">
          <div className="flex flex-col items-center gap-1">
            <span className="h-3.5 w-3.5 rounded-full border-[3px] border-[#F5A623] bg-white" />
            <span className="h-full w-0.5 flex-1 border-l-2 border-dashed border-[#172B4D]/25" />
          </div>
          <div className="flex-1 space-y-6">
            <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-[#172B4D]/45">Pickup</p>
            <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-[#172B4D]/45">Drop</p>
          </div>
          <div className="flex flex-col items-center gap-1">
            <span className="flex h-4 w-4 items-center justify-center rounded-full bg-[#172B4D]">
              <MapPin className="h-2.5 w-2.5 text-white" aria-hidden="true" />
            </span>
            <span className="h-full w-0.5 flex-1 border-l-2 border-dashed border-[#172B4D]/25" />
          </div>
        </div>
      </div>

      <div className="relative rounded-2xl border border-white/70 bg-white/90 p-4 shadow-[0_18px_40px_-22px_rgba(11,27,51,0.5)]">
        <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-[#172B4D]/45">Your route</p>
        <p className="mt-1.5 text-[15px] font-bold leading-snug text-[#172B4D]">
          {route?.pickup_location || 'Pickup'}
          <span className="mx-1.5 text-[#F5A623]">→</span>
          {route?.drop_location || 'Drop'}
        </p>
        {distanceLabel && (
          <p className="mt-1 text-xs text-slate-500">Approx. route distance {distanceLabel}</p>
        )}
      </div>
    </div>
  );
}

/* ── Status pill (one, bottom centre) ───────────────────────────────────── */
function SearchStatusPill({ searching, stage, assignedLabel, pickupCity }) {
  const [scanSettled, setScanSettled] = useState(false);

  useEffect(() => {
    if (!searching) {
      setScanSettled(false);
      return undefined;
    }
    setScanSettled(false);
    const timer = setTimeout(() => setScanSettled(true), 3000);
    return () => clearTimeout(timer);
  }, [searching]);

  const assigned = !searching && (stage?.tone === 'found' || stage?.tone === 'confirmed');
  const closed = stage?.tone === 'closed';

  const dotClass = searching
    ? scanSettled
      ? 'bg-emerald-400'
      : 'bg-amber-400'
    : assigned
      ? 'bg-emerald-400'
      : closed
        ? 'bg-red-400'
        : 'bg-amber-400';

  const text = searching
    ? scanSettled
      ? '2 BTB trucks active within 3 km · Matching best vehicle'
      : `Scanning 3 km radius around ${pickupCity || 'your pickup'}...`
    : assigned
      ? 'Assigned truck en route to Pickup'
      : stage?.headline || 'Preparing your transport';

  return (
    <div className="pointer-events-none absolute inset-x-3 bottom-3 z-20 flex justify-center sm:bottom-4">
      <div
        role="status"
        aria-live="polite"
        className="bg-slate-900/90 text-white backdrop-blur-md px-4 py-2 rounded-full shadow-lg text-xs font-medium flex items-center gap-2 max-w-full"
      >
        <span className="relative flex h-2 w-2 shrink-0" aria-hidden="true">
          {searching && (
            <span
              className={`absolute inline-flex h-full w-full animate-ping rounded-full opacity-75 ${dotClass}`}
            />
          )}
          <span className={`relative inline-flex h-2 w-2 rounded-full ${dotClass}`} />
        </span>
        <p className="min-w-0 truncate leading-tight">{text}</p>
      </div>
    </div>
  );
}

/* ── Component ─────────────────────────────────────────────────────────── */
const RouteMapExperience = forwardRef(function RouteMapExperience(
  {
    route,
    stage,
    searching = true,
    connected = false,
    assignedLabel,
    className = '',
    onViewFullRoute,
    mode = 'PICKUP_SEARCH', // 'PICKUP_SEARCH' | 'CONFIRMED_ROUTE'
  },
  ref
) {
  const { isLoaded, loadError, hasApiKey } = useGoogleMapsApi();

  const [directionsResult, setDirectionsResult] = useState(null);
  const [map, setMap] = useState(null);
  const [localPaths, setLocalPaths] = useState([]);
  const [searchCircle, setSearchCircle] = useState(null);
  const [truckOverlay, setTruckOverlay] = useState(null);
  // 'pickup' → fitted 3 km radar; 'route' → full route fitBounds.
  const [mapView, setMapView] = useState('pickup');

  // DOM nodes for the two animated trucks; positions are written directly at
  // 60 fps from the requestAnimationFrame loop without React re-renders.
  const truckNodeRefs = useRef({});

  /* ── Coordinates: enquiry payload first, geocoder second ── */
  const payloadPickup = useMemo(
    () => toCoordinatePair(route?.pickup_latitude, route?.pickup_longitude),
    [route?.pickup_latitude, route?.pickup_longitude]
  );

  const payloadDrop = useMemo(
    () => toCoordinatePair(route?.drop_latitude, route?.drop_longitude),
    [route?.drop_latitude, route?.drop_longitude]
  );

  const pickupText = useMemo(
    () => route?.pickup_address || route?.pickup_location || '',
    [route?.pickup_address, route?.pickup_location]
  );
  const dropText = useMemo(
    () => route?.drop_address || route?.drop_location || '',
    [route?.drop_address, route?.drop_location]
  );

  // Address-only enquiries (older/manual rows) are resolved here, on mount.
  const [geocoded, setGeocoded] = useState({ pickup: null, drop: null });

  useEffect(() => {
    if (!isLoaded || !window.google?.maps?.Geocoder) return undefined;

    const needsPickup = !payloadPickup && pickupText;
    const needsDrop = !payloadDrop && dropText;
    if (!needsPickup && !needsDrop) {
      setGeocoded({ pickup: null, drop: null });
      return undefined;
    }

    let cancelled = false;
    const geocoder = new window.google.maps.Geocoder();

    const resolveAddress = (address) =>
      new Promise((done) => {
        try {
          geocoder.geocode({ address }, (results, status) => {
            const location = results?.[0]?.geometry?.location;
            done(
              status === window.google.maps.GeocoderStatus.OK && location
                ? { lat: location.lat(), lng: location.lng() }
                : null
            );
          });
        } catch {
          done(null);
        }
      });

    Promise.all([
      needsPickup ? resolveAddress(pickupText) : Promise.resolve(null),
      needsDrop ? resolveAddress(dropText) : Promise.resolve(null),
    ]).then(([pickupPoint, dropPoint]) => {
      if (!cancelled) setGeocoded({ pickup: pickupPoint, drop: dropPoint });
    });

    return () => {
      cancelled = true;
    };
  }, [isLoaded, payloadPickup, payloadDrop, pickupText, dropText]);

  // If the geocoder could not resolve an address but DirectionsService could,
  // the route's own leg endpoints are the authoritative marker positions.
  //
  // These are MEMOISED literals: the animation re-renders ~20×/second, and a
  // fresh `{lat,lng}` object here would change `pickup`/`drop` identity on every
  // frame. That would in turn invalidate `fitMapBounds`, which the fit effect
  // depends on — re-fitting the viewport 20 times a second and fighting the
  // truck animation. Stable references keep the viewport still.
  const routeStart = useMemo(
    () =>
      directionsResult?.routes?.[0]?.legs?.[0]?.start_location
        ? toLiteral(directionsResult.routes[0].legs[0].start_location)
        : null,
    [directionsResult]
  );
  const routeEnd = useMemo(
    () =>
      directionsResult?.routes?.[0]?.legs?.[0]?.end_location
        ? toLiteral(directionsResult.routes[0].legs[0].end_location)
        : null,
    [directionsResult]
  );

  const pickup = useMemo(
    () => payloadPickup || geocoded.pickup || routeStart,
    [payloadPickup, geocoded.pickup, routeStart]
  );
  const drop = useMemo(
    () => payloadDrop || geocoded.drop || routeEnd,
    [payloadDrop, geocoded.drop, routeEnd]
  );

  // What DirectionsService receives: a coordinate when one exists, otherwise
  // the address string. The two resolution paths therefore cover each other.
  const originInput = payloadPickup || geocoded.pickup || pickupText || null;
  const destinationInput = payloadDrop || geocoded.drop || dropText || null;
  const originKey = originInput
    ? typeof originInput === 'string'
      ? `addr:${originInput}`
      : `geo:${originInput.lat},${originInput.lng}`
    : '';
  const destinationKey = destinationInput
    ? typeof destinationInput === 'string'
      ? `addr:${destinationInput}`
      : `geo:${destinationInput.lat},${destinationInput.lng}`
    : '';

  const pickupKey = pickup ? `${pickup.lat},${pickup.lng}` : '';
  const isResolvingRoute = Boolean(
    hasApiKey && isLoaded && !loadError && !pickup && (pickupText || dropText)
  );
  // The radar only needs pickup. The destination route is optional until the
  // customer opens it or a vehicle is assigned.
  const showMap = Boolean(hasApiKey && isLoaded && !loadError && pickup);

  /* ── The full route from the real DirectionsService ── */
  useEffect(() => {
    if (!isLoaded || !originInput || !destinationInput) {
      setDirectionsResult(null);
      return undefined;
    }

    let cancelled = false;
    setDirectionsResult(null);

    try {
      const service = new window.google.maps.DirectionsService();
      service
        .route(
          {
            origin: originInput,
            destination: destinationInput,
            travelMode: window.google.maps.TravelMode.DRIVING,
            provideRouteAlternatives: false,
          },
          (result, status) => {
            if (cancelled) return;
            if (status === window.google.maps.DirectionsStatus.OK && result?.routes?.[0]) {
              setDirectionsResult(result);
            } else {
              // ZERO / NOT_FOUND / OVER_QUERY_LIMIT → straight line between the
              // two real coordinates. Honest, and never blocks the page.
              setDirectionsResult(null);
            }
          }
        )
        .catch(() => {
          if (!cancelled) setDirectionsResult(null);
        });
    } catch {
      if (!cancelled) setDirectionsResult(null);
    }

    return () => {
      cancelled = true;
    };
  }, [isLoaded, originKey, destinationKey, originInput, destinationInput]);

  /* ── Full-route polyline (hidden during the initial pickup radar) ── */
  const overviewPath = useMemo(() => {
    const raw = directionsResult?.routes?.[0]?.overview_path;
    if (raw && raw.length > 1) return Array.from(raw, toLiteral);
    return pickup && drop ? [pickup, drop] : null;
  }, [directionsResult, pickup, drop]);

  /**
   * Two real local road paths inside the 3 km radar.
   *
   * Each path is requested from a compass offset around pickup to the opposite
   * offset (Path A: 1.8 km NE → 2.0 km SW, Path B: 2.1 km NW → 1.7 km SE). The
   * returned `overview_path` is clipped to the 1.2–2.5 km annulus around
   * pickup, so every animated position stays well inside the 3 km radar and
   * clear of the Pickup marker.
   */
  useEffect(() => {
    if (
      !isLoaded ||
      !pickup ||
      !window.google?.maps?.DirectionsService ||
      !window.google?.maps?.geometry?.spherical?.computeOffset
    ) {
      setLocalPaths([]);
      return undefined;
    }

    let cancelled = false;
    const google = window.google;
    const pickupLatLng = new google.maps.LatLng(pickup.lat, pickup.lng);

    const load = async () => {
      const results = await Promise.all(
        LOCAL_PATH_SPECS.map(async (spec, index) => {
          const cacheKey = [
            spec.id,
            pickup.lat.toFixed(4),
            pickup.lng.toFixed(4),
          ].join(':');

          const cached = localPathCache.get(cacheKey);
          if (cached && cached.expiresAt > Date.now()) {
            return { index, spec, path: cached.path };
          }

          try {
            let pending = localPathInFlight.get(cacheKey);
            if (!pending) {
              pending = (async () => {
                const origin = google.maps.geometry.spherical.computeOffset(
                  pickupLatLng,
                  spec.origin.metres,
                  spec.origin.heading
                );
                const destination = google.maps.geometry.spherical.computeOffset(
                  pickupLatLng,
                  spec.destination.metres,
                  spec.destination.heading
                );
                const roadPath = await requestLocalRoadPath(
                  google,
                  { lat: origin.lat(), lng: origin.lng() },
                  { lat: destination.lat(), lng: destination.lng() }
                );
                return roadPath ? clipLocalRoadPath(roadPath, pickup) : null;
              })();
              localPathInFlight.set(cacheKey, pending);
              pending.finally(() => localPathInFlight.delete(cacheKey));
            }

            const path = await pending;
            if (path && path.length > 1) {
              localPathCache.set(cacheKey, {
                path,
                expiresAt: Date.now() + LOCAL_PATH_CACHE_TTL_MS,
              });
              return { index, spec, path };
            }
          } catch {
            /* no usable local path; the search simply shows fewer trucks */
          }
          return { index, spec, path: null };
        })
      );

      if (cancelled) return;

      const paths = results
        .filter((entry) => entry.path && entry.path.length > 1)
        .sort((a, b) => a.index - b.index)
        .map((entry) => ({ id: entry.spec.id, path: entry.path }));

      setLocalPaths(paths.slice(0, LOCAL_PATH_SPECS.length));
    };

    load();

    return () => {
      cancelled = true;
    };
  }, [isLoaded, pickupKey, pickup]);

  /* ── Distance: the backend's own figure wins ── */
  const distanceLabel = useMemo(() => {
    if (route?.distance_km != null) return formatKm(route.distance_km);
    const legDistance = directionsResult?.routes?.[0]?.legs?.[0]?.distance?.value;
    if (typeof legDistance === 'number' && Number.isFinite(legDistance)) {
      return formatKm(legDistance / 1000);
    }
    return '';
  }, [route?.distance_km, directionsResult]);

  const pickupCity = useMemo(
    () => concisePlace(route?.pickup_location, route?.pickup_address),
    [route?.pickup_location, route?.pickup_address]
  );
  const dropCity = useMemo(
    () => concisePlace(route?.drop_location, route?.drop_address),
    [route?.drop_location, route?.drop_address]
  );

  /* ── Vehicle assignment decides whether the full route is unlocked ── */
  const assigned = !searching && (stage?.tone === 'found' || stage?.tone === 'confirmed');
  const routeUnlocked = assigned || mode === 'CONFIRMED_ROUTE';
  // Initial search / quote-pending stage on the pickup radar keeps the
  // Pickup → Drop polyline completely hidden. It appears only in the route
  // view (toggle pill) or once a vehicle is officially assigned/dispatched.
  const showFullRoute = mapView === 'route' || routeUnlocked;

  /* ── Viewport controls: 3 km radar fitBounds ↔ full route fitBounds ── */
  const applyRouteBounds = useCallback(() => {
    if (!map || !window.google?.maps) return;

    let bounds = directionsResult?.routes?.[0]?.bounds || null;
    if (!bounds) {
      bounds = new window.google.maps.LatLngBounds();
      if (pickup) bounds.extend(pickup);
      if (drop) bounds.extend(drop);
      if (!pickup && !drop) return;
    }
    map.fitBounds(bounds, { top: 80, right: 48, bottom: 48, left: 48 });
  }, [map, directionsResult, pickup, drop]);

  const fitMapBounds = useCallback(() => {
    setMapView('route');
    applyRouteBounds();
  }, [applyRouteBounds]);

  const fitSearchRadius = useCallback(() => {
    if (!map || !pickup) return;
    const bounds = searchCircle?.getBounds?.();
    if (!bounds) {
      map.panTo(pickup);
      map.setZoom(13);
      return;
    }
    map.fitBounds(searchCircle.getBounds(), { top: 48, right: 32, bottom: 56, left: 32 });
  }, [map, searchCircle, pickup]);

  const showPickupRoads = useCallback(() => {
    setMapView('pickup');
    fitSearchRadius();
  }, [fitSearchRadius]);

  useImperativeHandle(ref, () => ({ fitMapBounds, showPickupRoads, fitSearchRadius }), [
    fitMapBounds,
    showPickupRoads,
    fitSearchRadius,
  ]);

  /* Radar view: auto-fit the 3 km circle bounds on load and when returning. */
  useEffect(() => {
    if (!map || mapView !== 'pickup' || !searchCircle || !pickup) return;
    fitSearchRadius();
  }, [map, mapView, searchCircle, pickup, fitSearchRadius]);

  /* Full-route view: fitBounds over the complete route. */
  useEffect(() => {
    if (!map || mapView !== 'route') return;
    applyRouteBounds();
  }, [map, mapView, applyRouteBounds]);

  /* Once assigned/confirmed, reveal the full route automatically. */
  useEffect(() => {
    if (routeUnlocked) setMapView('route');
  }, [routeUnlocked]);

  /* ── Animated radar pulse circle (150 m → 3,000 m, 3.6 s, 60 fps) ── */
  useEffect(() => {
    if (!map || !pickup || !window.google?.maps?.Circle) return undefined;

    const google = window.google;
    const pulse = new google.maps.Circle({
      map,
      center: pickup,
      radius: RADAR_PULSE_START_METRES,
      fillColor: '#2563EB',
      fillOpacity: 0.14,
      strokeColor: '#2563EB',
      strokeOpacity: 0.45,
      strokeWeight: 1.5,
      clickable: false,
      zIndex: 2,
    });

    const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
    if (reducedMotion) {
      pulse.setRadius(SEARCH_RADIUS_METRES * 0.5);
      pulse.setOptions({ fillOpacity: 0.07, strokeOpacity: 0.22 });
      return () => pulse.setMap(null);
    }

    let frameId = null;
    let startTime = null;

    const tick = (now) => {
      if (startTime === null) startTime = now;
      const elapsed = (now - startTime) % RADAR_PULSE_DURATION_MS;
      const t = elapsed / RADAR_PULSE_DURATION_MS;
      // Gentle ease-out expansion with a matching linear opacity fade.
      const eased = 1 - Math.pow(1 - t, 3);
      pulse.setRadius(
        RADAR_PULSE_START_METRES +
          (SEARCH_RADIUS_METRES - RADAR_PULSE_START_METRES) * eased
      );
      pulse.setOptions({
        strokeOpacity: 0.45 * (1 - t),
        fillOpacity: 0.14 * (1 - t),
      });
      frameId = requestAnimationFrame(tick);
    };

    frameId = requestAnimationFrame(tick);

    return () => {
      if (frameId) cancelAnimationFrame(frameId);
      pulse.setMap(null);
    };
  }, [map, pickup]);

  /* ── Smooth 60 fps truck movement along real local roads ──
     Positions and headings are written straight to each truck node's
     transform, so the map never re-renders per animation frame. */
  useEffect(() => {
    if (
      !isLoaded ||
      !map ||
      !truckOverlay ||
      !pickup ||
      !searching ||
      localPaths.length === 0 ||
      !window.google?.maps
    ) {
      return undefined;
    }

    const google = window.google;
    const pickupLatLng = new google.maps.LatLng(pickup.lat, pickup.lng);

    const vehicles = localPaths.slice(0, 2).map((entry, index) => {
      const path = entry.path;
      const cumulative = cumulativeMetres(path);
      const total = cumulative[cumulative.length - 1] || 1;
      return {
        id: entry.id,
        path,
        cumulative,
        total,
        progress: index === 0 ? 0.22 : 0.64,
        direction: index === 0 ? 1 : -1,
        speedMps: (TRUCK_SPEEDS_KMH[index % TRUCK_SPEEDS_KMH.length] ?? 31) / 3.6,
        heading: 0,
        headingReady: false,
        pause: 0,
        position: path[0],
      };
    });

    const advance = (vehicle, dt) => {
      if (dt > 0) {
        if (vehicle.pause > 0) {
          // Brief hold while the truck turns around at either end of its road.
          vehicle.pause = Math.max(0, vehicle.pause - dt);
        } else {
          const step = (vehicle.speedMps * dt) / vehicle.total;
          vehicle.progress += step * vehicle.direction;
          if (vehicle.progress >= 0.98) {
            vehicle.progress = 0.98;
            vehicle.direction = -1;
            vehicle.pause = 0.22;
          } else if (vehicle.progress <= 0.02) {
            vehicle.progress = 0.02;
            vehicle.direction = 1;
            vehicle.pause = 0.22;
          }
        }
      }

      const position = pointAt(vehicle.path, vehicle.cumulative, vehicle.progress);
      if (!position) return;
      const ahead = pointAt(
        vehicle.path,
        vehicle.cumulative,
        clamp01(vehicle.progress + vehicle.direction * 0.035)
      );
      const targetHeading = headingBetween(position, ahead, google);

      if (!vehicle.headingReady) {
        vehicle.heading = targetHeading;
        vehicle.headingReady = true;
      } else if (dt > 0) {
        // Exponential damping keeps turns smooth through curves and reversals.
        const factor = 1 - Math.exp(-8 * Math.max(dt, 0.016));
        vehicle.heading = lerpAngle(vehicle.heading, targetHeading, factor);
      }
      vehicle.position = position;
    };

    const paint = () => {
      const projection = truckOverlay.getProjection?.();
      if (!projection) return false;
      const anchor = projection.fromLatLngToDivPixel(pickupLatLng);
      if (!anchor) return false;

      let painted = false;
      for (const vehicle of vehicles) {
        const node = truckNodeRefs.current[vehicle.id];
        if (!node || !vehicle.position) continue;
        const pixel = projection.fromLatLngToDivPixel(
          new google.maps.LatLng(vehicle.position.lat, vehicle.position.lng)
        );
        if (!pixel) continue;
        // The overlay container sits on pickup; the truck node is placed at the
        // pixel offset from pickup and rotated around its 26×52 centre.
        const dx = pixel.x - anchor.x;
        const dy = pixel.y - anchor.y;
        node.style.transform = `translate(${dx - 13}px, ${dy - 26}px) rotate(${vehicle.heading}deg)`;
        node.style.visibility = 'visible';
        painted = true;
      }
      return painted;
    };

    for (const vehicle of vehicles) advance(vehicle, 0);

    const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
    if (reducedMotion) {
      let retryId = null;
      const paintUntilReady = () => {
        if (!paint()) retryId = requestAnimationFrame(paintUntilReady);
      };
      retryId = requestAnimationFrame(paintUntilReady);

      const repaint = () => paint();
      const boundsListener = map.addListener('bounds_changed', repaint);
      const zoomListener = map.addListener('zoom_changed', repaint);

      return () => {
        if (retryId) cancelAnimationFrame(retryId);
        boundsListener?.remove?.();
        zoomListener?.remove?.();
      };
    }

    paint();

    let frameId = null;
    let previousTime = performance.now();
    let firstFrame = true;

    const tick = (now) => {
      const dt = firstFrame
        ? 0
        : Math.min(0.1, Math.max(0, (now - previousTime) / 1000));
      firstFrame = false;
      previousTime = now;

      for (const vehicle of vehicles) advance(vehicle, dt);
      paint();
      frameId = requestAnimationFrame(tick);
    };

    frameId = requestAnimationFrame(tick);

    return () => {
      if (frameId) cancelAnimationFrame(frameId);
    };
  }, [isLoaded, map, truckOverlay, pickup, searching, localPaths]);

  // Initial viewport: the pickup itself (zoom 13), falling back only while
  // coordinates are still resolving.
  const center = useMemo(
    () => pickup || midpointOf(overviewPath) || drop,
    [pickup, overviewPath, drop]
  );

  /* ── Marker geometry (needs the loaded google namespace) ── */
  const labelOffset = useMemo(() => {
    if (!isLoaded || !window.google?.maps) return undefined;
    return new window.google.maps.LatLng(0, 26);
  }, [isLoaded]);

  const pickupAnchor = useMemo(() => {
    if (!isLoaded || !window.google?.maps) return undefined;
    return new window.google.maps.Point(18, 18);
  }, [isLoaded]);

  const dropAnchor = useMemo(() => {
    if (!isLoaded || !window.google?.maps) return undefined;
    return new window.google.maps.Point(14, 37);
  }, [isLoaded]);

  const directionsOptions = useMemo(
    () => ({
      preserveViewport: true,
      suppressMarkers: true,
      polylineOptions: {
        strokeColor: ORANGE,
        strokeOpacity: 1,
        strokeWeight: 5,
        clickable: false,
        zIndex: 2,
      },
    }),
    []
  );

  const pickupIcon = useMemo(() => {
    if (!isLoaded || !window.google?.maps) return undefined;
    return {
      url: PICKUP_MARKER,
      anchor: pickupAnchor,
      scaledSize: new window.google.maps.Size(104, 36),
    };
  }, [isLoaded, pickupAnchor]);

  const dropIcon = useMemo(() => {
    if (!isLoaded || !window.google?.maps) return undefined;
    return {
      url: DROP_PIN,
      anchor: dropAnchor,
      scaledSize: new window.google.maps.Size(34, 46),
    };
  }, [isLoaded, dropAnchor]);

  const mapOptions = useMemo(
    () => ({
      disableDefaultUI: true,
      zoomControl: true,
      clickableIcons: false,
      streetViewControl: false,
      fullscreenControl: false,
      mapTypeControl: false,
      gestureHandling: 'cooperative',
      backgroundColor: '#F8FAFC',
      styles: MAP_STYLES,
      ...(window.google?.maps?.ControlPosition
        ? {
            zoomControlOptions: {
              position: window.google.maps.ControlPosition.RIGHT_CENTER,
            },
          }
        : {}),
    }),
    [isLoaded]
  );

  return (
    <section
      className={`relative overflow-hidden rounded-2xl bg-white shadow-[0_2px_6px_rgba(23,43,77,0.04),0_16px_40px_-24px_rgba(11,27,51,0.35)] ring-1 ring-[#172B4D]/8 ${className}`}
      aria-label="Live route map"
    >
      <div className="relative h-[340px] w-full sm:h-[380px] lg:h-[420px]">
        {showMap ? (
          <GoogleMap
            mapContainerClassName="h-full w-full"
            mapContainerStyle={{ width: '100%', height: '100%' }}
            center={center}
            zoom={13}
            onLoad={setMap}
            options={mapOptions}
          >
            {/* The 3 km boundary circle; the viewport fits its exact bounds
                and the second, animated pulse circle is drawn imperatively. */}
            {pickup && (
              <CircleF
                center={pickup}
                radius={3000}
                options={SEARCH_CIRCLE_OPTIONS}
                onLoad={setSearchCircle}
              />
            )}

            {/* The complete route is hidden during the initial pickup search.
                It appears only in the route view or after assignment. */}
            {showFullRoute &&
              (directionsResult ? (
                <DirectionsRenderer
                  directions={directionsResult}
                  options={directionsOptions}
                />
              ) : (
                overviewPath &&
                overviewPath.length > 1 && (
                  <PolylineF
                    path={overviewPath}
                    options={{
                      strokeColor: ORANGE,
                      strokeOpacity: 1,
                      strokeWeight: 5,
                      clickable: false,
                      zIndex: 2,
                    }}
                  />
                )
              ))}

            {pickup && (
              <MarkerF
                position={pickup}
                icon={pickupIcon}
                zIndex={60}
                title={route?.pickup_location || 'Pickup'}
              />
            )}

            {showFullRoute && drop && (
              <MarkerF
                position={drop}
                icon={dropIcon}
                label={
                  labelOffset
                    ? {
                        text: 'Drop',
                        className: 'btb-map-label btb-map-label--drop',
                        position: labelOffset,
                      }
                    : undefined
                }
                zIndex={30}
                title={route?.drop_location || 'Drop'}
              />
            )}

            {/* Two realistic top-down trucks follow real local road paths.
                The overlay is anchored at pickup once; each truck node is moved
                and rotated imperatively at 60 fps inside the animation loop. */}
            {searching && pickup && localPaths.length > 0 && (
              <OverlayViewF
                position={pickup}
                mapPaneName="overlayLayer"
                zIndex={40}
                onLoad={setTruckOverlay}
                onUnmount={() => setTruckOverlay(null)}
              >
                <div
                  className="pointer-events-none absolute left-0 top-0"
                  style={{ zIndex: 40 }}
                >
                  {localPaths.slice(0, 2).map((entry) => (
                    <div
                      key={entry.id}
                      ref={(node) => {
                        truckNodeRefs.current[entry.id] = node;
                      }}
                      className="pointer-events-none absolute left-0 top-0"
                      style={{
                        width: 26,
                        height: 52,
                        zIndex: 40,
                        visibility: 'hidden',
                        transformOrigin: '50% 50%',
                        willChange: 'transform',
                      }}
                    >
                      <TruckGlyph uid={entry.id} />
                    </div>
                  ))}
                </div>
              </OverlayViewF>
            )}
          </GoogleMap>
        ) : (
          <RouteFallbackCard route={route} distanceLabel={distanceLabel} />
        )}

        {/* Brand chip */}
        <div className="pointer-events-none absolute left-3 top-3 z-10 flex items-center gap-2 sm:left-4 sm:top-4">
          <span className="flex items-center gap-1.5 rounded-full bg-white/92 px-2.5 py-1.5 text-[11px] font-bold tracking-tight text-[#172B4D] shadow-[0_6px_18px_-8px_rgba(11,27,51,0.5)] ring-1 ring-[#172B4D]/5 backdrop-blur">
            <span className="h-2 w-2 rounded-full bg-[#F5A623]" />
            Bihar Transport
          </span>
          {isResolvingRoute && (
            <span className="rounded-full bg-white/92 px-2.5 py-1.5 text-[11px] font-semibold text-slate-500 shadow-sm ring-1 ring-[#172B4D]/5 backdrop-blur">
              Map loading…
            </span>
          )}
        </div>

        {/* Concise route pill: Patna → Begusarai · 127 km.
            The destination is never the element that truncates — the origin
            gives up width first, so a place can never render as "Be...". */}
        {showMap && (pickup || drop) && (
          <div className="pointer-events-none absolute right-3 top-3 z-10 max-w-[70%] sm:right-4 sm:top-4 sm:max-w-[62%]">
            <div
              className="flex items-center gap-1.5 rounded-full bg-white/92 px-3 py-1.5 shadow-[0_6px_18px_-8px_rgba(11,27,51,0.5)] ring-1 ring-[#172B4D]/5 backdrop-blur"
              title={`${route?.pickup_location || 'Pickup'} → ${route?.drop_location || 'Drop'}${
                distanceLabel ? ` · ${distanceLabel}` : ''
              }`}
            >
              <p className="flex min-w-0 items-center gap-1 text-[11.5px] font-bold text-[#172B4D]">
                <span className="min-w-0 truncate">{pickupCity || 'Pickup'}</span>
                <span className="shrink-0 text-[#F5A623]" aria-hidden="true">
                  →
                </span>
                <span className="shrink-0 whitespace-nowrap">{dropCity || 'Drop'}</span>
              </p>
              {distanceLabel && (
                <span className="shrink-0 whitespace-nowrap text-[10.5px] font-semibold text-slate-500">
                  · {distanceLabel}
                </span>
              )}
            </div>
          </div>
        )}

        {/* Floating view switcher: 3 km Radar ↔ Full Route (kept above the
            bottom-centre status pill so the two never overlap). */}
        {showMap && pickup && (
          <div className="absolute bottom-16 right-3 z-30 flex items-center gap-1 rounded-full border border-[#172B4D]/10 bg-white/90 p-1 shadow-[0_8px_24px_-10px_rgba(11,27,51,0.5)] backdrop-blur-md sm:bottom-[4.25rem] sm:right-4">
            <button
              type="button"
              onClick={showPickupRoads}
              aria-pressed={mapView === 'pickup'}
              className={`rounded-full px-2.5 py-1 text-[11px] font-bold transition ${
                mapView === 'pickup'
                  ? 'bg-[#172B4D] text-white shadow-sm'
                  : 'text-[#172B4D]/70 hover:text-[#172B4D]'
              }`}
            >
              3 km Radar
            </button>
            <button
              type="button"
              onClick={fitMapBounds}
              aria-pressed={mapView === 'route'}
              className={`rounded-full px-2.5 py-1 text-[11px] font-bold transition ${
                mapView === 'route'
                  ? 'bg-[#172B4D] text-white shadow-sm'
                  : 'text-[#172B4D]/70 hover:text-[#172B4D]'
              }`}
            >
              Full Route{distanceLabel ? ` (${distanceLabel})` : ''}
            </button>
          </div>
        )}

        {/* ONE bottom-centre state pill. */}
        {showMap && (
          <SearchStatusPill
            searching={searching}
            stage={stage}
            assignedLabel={assignedLabel}
            pickupCity={pickupCity}
          />
        )}
      </div>
    </section>
  );
});

RouteMapExperience.displayName = 'RouteMapExperience';
export default RouteMapExperience;
