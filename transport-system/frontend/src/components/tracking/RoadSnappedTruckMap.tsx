/**
 * RoadSnappedTruckMap
 * ---------------------------------------------------------------------------
 * The live approach map for /track/:code and /booking/enquiry/:code.
 *
 * NON-NEGOTIABLE RULES
 *   • No truck ever moves on a synthetic lat/lng offset path. Each of the three
 *     partners owns a REAL road polyline from a nearby origin to the pickup,
 *     fetched through Google DirectionsService (OSRM is the network fallback).
 *   • Origins are placed on a compass bearing around the pickup, then adjusted
 *     until the ROAD distance matches the card distance (1.5 / 2.6 / 3.8 km).
 *   • Movement uses requestAnimationFrame with delta-time, not setInterval, and
 *     a realistic 22–32 km/h city speed. A price boost multiplies speed by
 *     1.35 for four seconds and pulses a golden "Offer received" badge.
 *   • Heading is recomputed from the polyline with
 *     google.maps.geometry.spherical.computeHeading, so the custom top-down
 *     truck SVG rotates at every real turn.
 *   • Confirmed mode drops the three candidates, draws pickup → drop, and pins
 *     the confirmed truck at the pickup point.
 */

import { useEffect, useMemo, useRef, useState } from 'react';
import { GoogleMap, MarkerF, OverlayViewF, PolylineF } from '@react-google-maps/api';

import { useGoogleMapsApi } from '../../services/googleMapsLoader';
import { formatINR } from '../../utils/priceMeterMath';
import type {
  LatLngLiteral,
  MatchedVehicleCandidate,
  RoadSnappedTruckMapProps,
} from '../../types/transportTracking';

/* ── constants ─────────────────────────────────────────────────────────── */

const APPROACH_BEARINGS = [215, 120, 285];
const SPEEDS_KMH = [22, 23, 22.5];
const BOOST_MS = 4000;
const ROUTE_CACHE_TTL_MS = 10 * 60 * 1000;

/** Top-down truck, nose pointing north (Google rotates clockwise). 32×32. */
const TRUCK_SYMBOL_PATH =
  'M10 2.2 H22 V7.4 H24.4 V12.2 H22 V29 H10 V12.2 H7.6 V7.4 H10 Z ' +
  'M11.4 4 H20.6 V7 H11.4 Z M11.8 13 H20.2 V27.2 H11.8 Z';

const TRUCK_FALLBACK_PATH =
  'M10 2.2 H22 V7.4 H24.4 V12.2 H22 V29 H10 V12.2 H7.6 V7.4 H10 Z';

interface RoutePoint {
  lat: number;
  lng: number;
}

interface ApproachRoute {
  candidateId: string;
  path: RoutePoint[];
  cumulative: number[];
  totalMeters: number;
}

interface TruckFrame {
  id: string;
  candidateId: string;
  position: LatLngLiteral;
  heading: number;
  remainingMeters: number;
  etaMinutes: number;
  label: string;
  plate: string;
}

interface CachedRoute {
  route: ApproachRoute;
  expiresAt: number;
}

const approachCache = new Map<string, CachedRoute>();

/* ── geometry / routing ────────────────────────────────────────────────── */

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function toRad(value: number): number {
  return (value * Math.PI) / 180;
}

function haversineMeters(a: RoutePoint, b: RoutePoint): number {
  const R = 6371000;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

/**
 * Compass heading using Google's spherical helper (the same maths the map uses
 * for road bearings), with an atan2 fallback for the brief moment before the
 * geometry library finishes loading.
 */
function computeHeadingDegrees(
  google: typeof window.google,
  from: RoutePoint,
  to: RoutePoint
): number {
  const spherical = google?.maps?.geometry?.spherical;
  if (spherical?.computeHeading) {
    const heading = spherical.computeHeading(
      new google.maps.LatLng(from.lat, from.lng),
      new google.maps.LatLng(to.lat, to.lng)
    );
    return (heading + 360) % 360;
  }
  return (
    ((Math.atan2(to.lng - from.lng, to.lat - from.lat) * 180) / Math.PI + 360) %
    360
  );
}

function measurePath(path: RoutePoint[]): { cumulative: number[]; totalMeters: number } {
  const cumulative: number[] = [0];
  let total = 0;
  for (let i = 1; i < path.length; i += 1) {
    total += haversineMeters(path[i - 1], path[i]);
    cumulative.push(total);
  }
  return { cumulative, totalMeters: total };
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('route-timeout')), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error) => {
        clearTimeout(timer);
        reject(error);
      }
    );
  });
}

/**
 * DirectionsService with detailed step geometry (overview_path is simplified
 * and visibly cuts corners on Patna's dense streets).
 */
function fetchGoogleRoute(
  google: typeof window.google,
  origin: LatLngLiteral,
  destination: LatLngLiteral
): Promise<RoutePoint[]> {
  return new Promise((resolve, reject) => {
    const service = new google.maps.DirectionsService();
    service.route(
      {
        origin,
        destination,
        travelMode: google.maps.TravelMode.DRIVING,
        provideRouteAlternatives: false,
      },
      (result, status) => {
        if (status !== google.maps.DirectionsStatus.OK || !result?.routes?.length) {
          reject(new Error(`directions:${status}`));
          return;
        }
        const route = result.routes[0];
        const detailed: RoutePoint[] = [];
        for (const leg of route.legs || []) {
          for (const step of leg.steps || []) {
            for (const point of step.path || []) {
              const next = { lat: point.lat(), lng: point.lng() };
              const prev = detailed[detailed.length - 1];
              if (!prev || prev.lat !== next.lat || prev.lng !== next.lng) {
                detailed.push(next);
              }
            }
          }
        }
        if (detailed.length >= 2) {
          resolve(detailed);
          return;
        }
        const overview = (route.overview_path || []).map((p) => ({
          lat: p.lat(),
          lng: p.lng(),
        }));
        if (overview.length >= 2) resolve(overview);
        else reject(new Error('directions:empty'));
      }
    );
  });
}

/** Public OSRM demo server — no key, CORS-enabled, good production fallback. */
async function fetchOsrmRoute(
  origin: LatLngLiteral,
  destination: LatLngLiteral
): Promise<RoutePoint[]> {
  const url =
    `https://router.project-osrm.org/route/v1/driving/` +
    `${origin.lng},${origin.lat};${destination.lng},${destination.lat}` +
    `?overview=full&geometries=geojson&steps=false`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 9000);
  try {
    const response = await fetch(url, { signal: controller.signal });
    if (!response.ok) throw new Error(`osrm:${response.status}`);
    const data = await response.json();
    const coordinates = data?.routes?.[0]?.geometry?.coordinates;
    if (!Array.isArray(coordinates) || coordinates.length < 2) {
      throw new Error('osrm:empty');
    }
    return coordinates.map(([lng, lat]: [number, number]) => ({ lat, lng }));
  } finally {
    clearTimeout(timer);
  }
}

async function fetchRoadPath(
  google: typeof window.google,
  origin: LatLngLiteral,
  destination: LatLngLiteral
): Promise<RoutePoint[]> {
  try {
    return await withTimeout(fetchGoogleRoute(google, origin, destination), 9000);
  } catch {
    return withTimeout(fetchOsrmRoute(origin, destination), 9000);
  }
}

/**
 * Build one approach route whose ROAD length is within ~15% of the distance
 * shown on the matching card.
 *
 * Google occasionally returns an absurd detour when the computed origin lands
 * on the wrong side of a divided road (for example 16.7 km for a 750 m crow
 * distance). We therefore try the partner's bearing plus small offsets in
 * parallel, reject routes that are wildly longer than the target, and refine
 * the best candidate once along its own bearing.
 */
async function buildApproachRoute(
  google: typeof window.google,
  pickup: LatLngLiteral,
  candidate: MatchedVehicleCandidate,
  index: number
): Promise<ApproachRoute | null> {
  const targetMeters = Math.max(400, Number(candidate.distanceKm) * 1000);
  const bearing =
    Number.isFinite(Number(candidate.approachBearing)) && candidate.approachBearing != null
      ? Number(candidate.approachBearing)
      : APPROACH_BEARINGS[index % APPROACH_BEARINGS.length];

  const cacheKey = [
    pickup.lat.toFixed(4),
    pickup.lng.toFixed(4),
    candidate.id,
    Math.round(targetMeters),
    Math.round(bearing),
  ].join(':');
  const cached = approachCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) return cached.route;

  const pickupLatLng = new google.maps.LatLng(pickup.lat, pickup.lng);
  const attempted = new Set<string>();
  let best: { path: RoutePoint[]; meters: number; bearing: number; straight: number } | null = null;
  let resolved: typeof best = null;

  const tryOrigin = async (offset: number, straight: number) => {
    const trialBearing = (bearing + offset + 360) % 360;
    const key = `${Math.round(trialBearing)}:${Math.round(straight)}`;
    if (attempted.has(key)) return null;
    attempted.add(key);

    const origin = google.maps.geometry.spherical.computeOffset(
      pickupLatLng,
      straight,
      trialBearing
    );
    try {
      const path = await fetchRoadPath(
        google,
        { lat: origin.lat(), lng: origin.lng() },
        pickup
      );
      if (path.length < 2) return null;
      const meters = measurePath(path).totalMeters;
      // A road route can legally be longer than the crow flight, but not 4×
      // the requested approach while also being 6× the straight-line hop.
      if (meters > targetMeters * 4 && meters > straight * 6) return null;
      const result = { path, meters, bearing: trialBearing, straight };
      if (!best || Math.abs(meters - targetMeters) < Math.abs(best.meters - targetMeters)) {
        best = result;
      }
      return result;
    } catch (err) {
      console.warn('[road-map] road path unavailable', {
        candidateId: candidate.id,
        message: err?.message || String(err),
      });
      return null;
    }
  };

  const closeEnough = (result: { meters: number } | null, tolerance: number) =>
    Boolean(result && Math.abs(result.meters - targetMeters) / targetMeters <= tolerance);

  // First wave: the partner's bearing and a ±20° fan, all at 70% of target.
  const firstWave = await Promise.all(
    [0, -20, 20].map((offset) => tryOrigin(offset, targetMeters * 0.7))
  );
  resolved = firstWave.find((result) => closeEnough(result, 0.18)) || null;

  // Second wave only when needed: wider offsets, same straight-line seed.
  if (!resolved) {
    const secondWave = await Promise.all(
      [-40, 40].map((offset) => tryOrigin(offset, targetMeters * 0.72))
    );
    resolved = secondWave.find((result) => closeEnough(result, 0.18)) || null;
  }

  // Refine the closest acceptable route along its own bearing.
  if (!resolved && best) {
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const ratio = targetMeters / Math.max(1, best.meters);
      if (Math.abs(1 - ratio) <= 0.1) break;
      const straight = clamp(best.straight * ratio, targetMeters * 0.35, targetMeters * 1.5);
      const refined = await tryOrigin(best.bearing - bearing, straight);
      if (closeEnough(refined, 0.15)) {
        resolved = refined;
        break;
      }
    }
  }

  const winner = resolved || best;
  if (!winner) return null;
  const measured = measurePath(winner.path);
  if (import.meta.env.DEV) {
    console.info('[road-map] approach ready', {
      candidateId: candidate.id,
      targetMeters,
      measuredMeters: Math.round(measured.totalMeters),
      points: winner.path.length,
      bearing: winner.bearing,
      offset: winner.bearing - bearing,
    });
  }
  const route: ApproachRoute = {
    candidateId: candidate.id,
    path: winner.path,
    cumulative: measured.cumulative,
    totalMeters: Math.max(1, measured.totalMeters),
  };
  approachCache.set(cacheKey, { route, expiresAt: Date.now() + ROUTE_CACHE_TTL_MS });
  return route;
}

function pointAtProgress(
  route: ApproachRoute,
  progress: number,
  google: typeof window.google
): {
  position: RoutePoint;
  heading: number;
  distanceFromStart: number;
} {
  const target = clamp(progress, 0, 1) * route.totalMeters;
  const { cumulative, path } = route;
  let lo = 0;
  let hi = cumulative.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (cumulative[mid] < target) lo = mid + 1;
    else hi = mid;
  }
  const index = Math.max(1, lo);
  const a = path[index - 1];
  const b = path[index];
  const span = cumulative[index] - cumulative[index - 1];
  const t = span > 0 ? clamp((target - cumulative[index - 1]) / span, 0, 1) : 0;
  const position = {
    lat: a.lat + (b.lat - a.lat) * t,
    lng: a.lng + (b.lng - a.lng) * t,
  };
  const heading = computeHeadingDegrees(google, a, b);
  return {
    position,
    heading,
    distanceFromStart: target,
  };
}

/* ── fallback (no Google key) ──────────────────────────────────────────── */

function FallbackRoadMap({
  candidates,
  offerInr,
  hasApiKey = false,
}: {
  candidates: MatchedVehicleCandidate[];
  offerInr: number;
  hasApiKey?: boolean;
}) {
  return (
    <div className="relative h-full w-full overflow-hidden bg-[#eef4ec]">
      <svg viewBox="0 0 800 380" className="absolute inset-0 h-full w-full" aria-hidden="true">
        <defs>
          <pattern id="btb-grid" width="40" height="40" patternUnits="userSpaceOnUse">
            <path d="M40 0H0V40" fill="none" stroke="#d7e3d3" strokeWidth="1" />
          </pattern>
          <linearGradient id="btb-river" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#cfe3ef" />
            <stop offset="100%" stopColor="#b9d7e8" />
          </linearGradient>
        </defs>
        <rect width="800" height="380" fill="url(#btb-grid)" />
        <path d="M-20 300 C120 260 210 330 330 300 S520 220 820 270 L820 400 L-20 400 Z" fill="url(#btb-river)" opacity="0.55" />
        <path d="M40 330 C180 250 220 170 360 160 S560 120 760 40" fill="none" stroke="#ffffff" strokeWidth="26" />
        <path d="M40 330 C180 250 220 170 360 160 S560 120 760 40" fill="none" stroke="#f4c76a" strokeWidth="3" strokeDasharray="10 9" />
        <path d="M-10 90 C130 120 220 210 380 210 S620 190 810 230" fill="none" stroke="#ffffff" strokeWidth="18" />
        <path d="M-10 90 C130 120 220 210 380 210 S620 190 810 230" fill="none" stroke="#f4c76a" strokeWidth="3" strokeDasharray="10 9" />
        <circle cx="380" cy="210" r="13" fill="#061F40" />
        <circle cx="380" cy="210" r="22" fill="none" stroke="#061F40" strokeWidth="2" opacity="0.3" />
        {candidates.slice(0, 3).map((candidate, index) => {
          const paths = [
            'M70 330 C190 280 260 240 380 210',
            'M120 80 C220 120 290 170 380 210',
            'M720 70 C600 110 500 160 380 210',
          ];
          return (
            <g key={candidate.id || index}>
              <circle r="7" fill="#F59E0B" stroke="#ffffff" strokeWidth="2">
                <animateMotion dur={`${16 + index * 6}s`} repeatCount="indefinite" path={paths[index]} />
              </circle>
            </g>
          );
        })}
      </svg>
      <div className="absolute left-3 top-3 rounded-lg bg-white/90 px-2.5 py-1 text-[11px] font-semibold text-[#061F40] shadow">
        Road preview · {formatINR(offerInr)} offer live
      </div>
      <div className="absolute bottom-3 left-3 right-3 rounded-lg bg-[#061F40]/85 px-3 py-2 text-[11px] text-white/85">
        {hasApiKey ? (
          'Live road map is temporarily unavailable — the route preview will retry on the next refresh.'
        ) : (
          <>
            Add <code className="font-mono">VITE_GOOGLE_MAPS_API_KEY</code> to load live Patna road polylines.
          </>
        )}
      </div>
    </div>
  );
}

/* ── component ─────────────────────────────────────────────────────────── */

export default function RoadSnappedTruckMap({
  pickup,
  drop,
  candidates,
  vehicleType,
  offerInr,
  pulseToken,
  confirmed,
  confirmedVehicle,
  className = '',
}: RoadSnappedTruckMapProps) {
  const { isLoaded, hasApiKey } = useGoogleMapsApi();
  const google = typeof window !== 'undefined' ? (window as any).google : null;
  const [googleReady, setGoogleReady] = useState(false);
  const [mapFailed, setMapFailed] = useState(false);

  /* The script can finish loading outside the loader's callback (for example
     when the Maps bootstrap was already injected by another chunk). Wait for
     the FULL API this component needs — Map alone exists before the geometry
     library attaches, and routing would fail with `geometry` undefined. */
  useEffect(() => {
    if (!hasApiKey) {
      setGoogleReady(false);
      return undefined;
    }
    const apiReady = () => {
      const api = typeof window !== 'undefined' ? (window as any).google : null;
      return Boolean(
        api?.maps?.Map &&
          api?.maps?.geometry?.spherical?.computeOffset &&
          api?.maps?.DirectionsService
      );
    };
    if (apiReady()) {
      setGoogleReady(true);
      setMapFailed(false);
      return undefined;
    }
    let attempts = 0;
    const timer = setInterval(() => {
      attempts += 1;
      if (apiReady()) {
        setGoogleReady(true);
        setMapFailed(false);
        clearInterval(timer);
      } else if (attempts > 80) {
        setMapFailed(true);
        clearInterval(timer);
      }
    }, 300);
    return () => clearInterval(timer);
  }, [isLoaded, hasApiKey, google]);

  const [map, setMap] = useState<google.maps.Map | null>(null);
  const [routes, setRoutes] = useState<ApproachRoute[]>([]);
  const [confirmedPath, setConfirmedPath] = useState<RoutePoint[]>([]);
  const [confirmedHeading, setConfirmedHeading] = useState(0);
  const [trucks, setTrucks] = useState<TruckFrame[]>([]);
  const [boostActive, setBoostActive] = useState(false);
  const [routeError, setRouteError] = useState(false);

  const boostUntilRef = useRef(0);
  const animationRef = useRef<number | null>(null);
  const candidatesRef = useRef<MatchedVehicleCandidate[]>([]);

  const pickupLiteral = useMemo<LatLngLiteral | null>(() => {
    if (!pickup || !Number.isFinite(Number(pickup.lat)) || !Number.isFinite(Number(pickup.lng))) {
      return null;
    }
    return { lat: Number(pickup.lat), lng: Number(pickup.lng) };
  }, [pickup?.lat, pickup?.lng]);

  const candidateSignature = useMemo(
    () =>
      (candidates || [])
        .map((c) => `${c.id}:${c.distanceKm}:${c.approachBearing ?? ''}`)
        .join('|'),
    [candidates]
  );

  const activeCandidates = useMemo(
    () => (Array.isArray(candidates) ? candidates.slice(0, 3) : []),
    [candidates]
  );
  candidatesRef.current = activeCandidates;

  /* Price boost → 4s speed multiplier + golden badges. */
  useEffect(() => {
    if (!pulseToken) return undefined;
    boostUntilRef.current = Date.now() + BOOST_MS;
    setBoostActive(true);
    const timer = setTimeout(() => setBoostActive(false), BOOST_MS);
    return () => clearTimeout(timer);
  }, [pulseToken]);

  /* Fetch the three real approach polylines. */
  useEffect(() => {
    if (!googleReady || !google || !pickupLiteral || confirmed) {
      setRoutes([]);
      return undefined;
    }
    let cancelled = false;
    setRouteError(false);
    let retryTimer = null;
    let attempt = 0;

    const load = async () => {
      attempt += 1;
      const result = await Promise.all(
        activeCandidates.map((candidate, index) => {
          if (!candidate?.id) return Promise.resolve(null);
          return buildApproachRoute(google, pickupLiteral, candidate, index).catch((err) => {
            console.warn('[road-map] approach route failed', {
              candidateId: candidate?.id,
              message: err?.message || String(err),
            });
            return null;
          });
        })
      );
      if (cancelled) return;
      const usable = result.filter(Boolean) as ApproachRoute[];
      if (usable.length > 0) {
        setRoutes(usable);
        setRouteError(usable.length < activeCandidates.length);
        return;
      }
      if (activeCandidates.length > 0) {
        setRouteError(true);
        if (attempt < 4) {
          retryTimer = setTimeout(load, 3500);
        }
      }
    };

    load();

    return () => {
      cancelled = true;
      if (retryTimer) clearTimeout(retryTimer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [google, googleReady, pickupLiteral, candidateSignature, confirmed]);

  /* Fetch the confirmed pickup → drop route. */
  useEffect(() => {
    if (!google || !pickupLiteral || !drop || !confirmed) {
      setConfirmedPath([]);
      return undefined;
    }
    const destination = { lat: Number(drop.lat), lng: Number(drop.lng) };
    if (!Number.isFinite(destination.lat) || !Number.isFinite(destination.lng)) {
      setConfirmedPath([]);
      return undefined;
    }
    let cancelled = false;
    fetchRoadPath(google, pickupLiteral, destination)
      .then((path) => {
        if (cancelled) return;
        setConfirmedPath(path);
        if (path.length > 1) {
          setConfirmedHeading(
            computeHeadingDegrees(google, path[0], path[1])
          );
        }
      })
      .catch(() => {
        if (!cancelled) setConfirmedPath([]);
      });
    return () => {
      cancelled = true;
    };
  }, [google, pickupLiteral, drop?.lat, drop?.lng, confirmed]);

  /* requestAnimationFrame delta-time movement along the decoded polylines. */
  useEffect(() => {
    if (!google || confirmed || routes.length === 0) {
      setTrucks([]);
      return undefined;
    }

    /* Start at each partner's origin so the floating pill opens on the exact
       1.5 / 2.6 / 3.8 km shown on the matching card. */
    const progress = routes.map(() => 0);
    const direction = routes.map(() => 1);
    let lastTimestamp = performance.now();
    let renderAccumulator = 0;

    const frame = (now: number) => {
      const deltaSeconds = Math.min(0.09, Math.max(0, (now - lastTimestamp) / 1000));
      lastTimestamp = now;
      const boosted = now < boostUntilRef.current;
      const nextFrames: TruckFrame[] = [];

      routes.forEach((route, index) => {
        const currentCandidates = candidatesRef.current;
        const candidate =
          currentCandidates.find((c) => c.id === route.candidateId) ||
          currentCandidates[index] ||
          null;
        const speedKmh = SPEEDS_KMH[index % SPEEDS_KMH.length];
        const speedMps = (speedKmh / 3.6) * (boosted ? 1.35 : 1);
        const deltaProgress = (speedMps * deltaSeconds) / route.totalMeters;

        progress[index] += direction[index] * deltaProgress;
        if (progress[index] >= 1) {
          progress[index] = 1;
          direction[index] = -1;
        } else if (progress[index] <= 0) {
          progress[index] = 0;
          direction[index] = 1;
        }

        const at = pointAtProgress(route, progress[index], google);
        const heading = direction[index] === 1 ? at.heading : (at.heading + 180) % 360;
        /* The card is the source of truth for the 1:1 distance. Roads can
           measure a few percent longer/shorter, so distance and ETA are
           normalised onto the quoted approach distance while the truck still
           travels the real decoded polyline. */
        const quotedMeters = Math.max(
          1,
          Number(candidate?.distanceKm) * 1000 || route.totalMeters
        );
        const remainingMeters =
          direction[index] === 1
            ? quotedMeters * (1 - progress[index])
            : quotedMeters * progress[index];
        const etaMinutes = Math.max(
          1,
          Math.round((remainingMeters / Math.max(1, speedMps)) / 60)
        );

        nextFrames.push({
          id: `truck-${route.candidateId}`,
          candidateId: route.candidateId,
          position: at.position,
          heading,
          remainingMeters,
          etaMinutes,
          label: candidate?.vehicleModel || vehicleType || 'Truck',
          plate: candidate?.maskedPlate || '',
        });
      });

      renderAccumulator += deltaSeconds;
      if (renderAccumulator >= 0.04) {
        renderAccumulator = 0;
        setTrucks(nextFrames);
      }
      animationRef.current = requestAnimationFrame(frame);
    };

    animationRef.current = requestAnimationFrame(frame);
    return () => {
      if (animationRef.current != null) cancelAnimationFrame(animationRef.current);
      animationRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [google, routes, confirmed]);

  /* Fit bounds whenever the drawn geometry changes. */
  useEffect(() => {
    if (!map || !google) return;
    const bounds = new google.maps.LatLngBounds();

    if (confirmed && confirmedPath.length > 0) {
      confirmedPath.forEach((point) => bounds.extend(point));
    } else if (routes.length > 0) {
      routes.forEach((route) => route.path.forEach((point) => bounds.extend(point)));
    }
    if (pickupLiteral) bounds.extend(pickupLiteral);
    if (confirmed && drop) bounds.extend({ lat: Number(drop.lat), lng: Number(drop.lng) });

    if (!bounds.isEmpty()) {
      map.fitBounds(bounds, { top: 54, right: 42, bottom: 54, left: 42 });
      const listener = google.maps.event.addListenerOnce(map, 'idle', () => {
        const zoom = map.getZoom() || 13;
        if (!confirmed && zoom < 14) {
          map.setZoom(14);
          map.panToBounds(bounds, { top: 54, right: 42, bottom: 54, left: 42 });
        } else if (zoom > 16) {
          map.setZoom(16);
        }
      });
      return () => google.maps.event.removeListener(listener);
    }
    return undefined;
  }, [map, google, routes, confirmed, confirmedPath, pickupLiteral, drop?.lat, drop?.lng]);

  const showFallback = !hasApiKey || mapFailed;
  const showLoader = hasApiKey && !googleReady && !mapFailed;

  if (!pickupLiteral) {
    return (
      <div className={`flex h-[340px] items-center justify-center rounded-b-2xl bg-slate-100 text-sm text-slate-500 ${className}`}>
        Pickup coordinates are not available for this request.
      </div>
    );
  }

  if (showLoader) {
    return (
      <div className={`flex h-[360px] items-center justify-center bg-slate-50 sm:h-[400px] ${className}`}>
        <div className="flex flex-col items-center gap-2 text-slate-400">
          <span className="h-7 w-7 animate-spin rounded-full border-2 border-amber-400 border-t-transparent" />
          <p className="text-xs font-semibold">Loading the live Patna road network…</p>
        </div>
      </div>
    );
  }

  if (showFallback) {
    return (
      <div className={`h-[360px] sm:h-[400px] ${className}`}>
        <FallbackRoadMap candidates={activeCandidates} offerInr={offerInr} hasApiKey={hasApiKey} />
      </div>
    );
  }

  const mapOptions: google.maps.MapOptions = {
    disableDefaultUI: false,
    zoomControl: true,
    streetViewControl: false,
    fullscreenControl: false,
    mapTypeControl: false,
    clickableIcons: false,
    gestureHandling: 'cooperative',
    backgroundColor: '#eef4ec',
  };

  const confirmedMarkerPosition: LatLngLiteral = pickupLiteral;

  return (
    <div className={`relative h-[360px] sm:h-[400px] ${className}`}>
      <GoogleMap
        mapContainerStyle={{ width: '100%', height: '100%' }}
        center={pickupLiteral}
        zoom={14}
        options={mapOptions}
        onLoad={(instance) => setMap(instance)}
        onUnmount={() => setMap(null)}
      >
        {/* ── Matching mode: three dashed, road-snapped approach paths ── */}
        {!confirmed &&
          routes.map((route) => (
            <PolylineF
              key={`approach-casing-${route.candidateId}`}
              path={route.path}
              options={{ strokeColor: '#FFFFFF', strokeOpacity: 0.65, strokeWeight: 8 }}
            />
          ))}
        {!confirmed &&
          routes.map((route) => (
            <PolylineF
              key={`approach-${route.candidateId}`}
              path={route.path}
              options={{
                strokeColor: '#F59E0B',
                strokeOpacity: 0.45,
                strokeWeight: 5,
                icons: [
                  {
                    icon: {
                      path: google?.maps?.SymbolPath?.CIRCLE,
                      scale: 1.4,
                      strokeColor: '#F59E0B',
                      strokeOpacity: 0.9,
                      fillColor: '#F59E0B',
                      fillOpacity: 0.8,
                    },
                    offset: '0',
                    repeat: '15px',
                  },
                ],
              }}
            />
          ))}

        {/* ── Confirmed mode: pickup → drop casing + core ── */}
        {confirmed && confirmedPath.length > 1 && (
          <>
            <PolylineF
              path={confirmedPath}
              options={{ strokeColor: '#FFFFFF', strokeOpacity: 0.9, strokeWeight: 9 }}
            />
            <PolylineF
              path={confirmedPath}
              options={{ strokeColor: '#061F40', strokeOpacity: 0.9, strokeWeight: 5 }}
            />
          </>
        )}

        {/* ── Moving trucks ── */}
        {!confirmed &&
          trucks.map((truck, index) => (
            <MarkerF
              key={truck.id}
              position={truck.position}
              zIndex={20 + index}
              icon={
                google
                  ? {
                      path: TRUCK_SYMBOL_PATH,
                      scale: 1.35,
                      fillColor: boostActive ? '#F59E0B' : '#061F40',
                      fillOpacity: 1,
                      strokeColor: '#FFFFFF',
                      strokeWeight: 1.3,
                      rotation: truck.heading,
                      anchor: new google.maps.Point(16, 16),
                    }
                  : undefined
              }
            />
          ))}

        {/* ── Floating distance / boost pills ── */}
        {!confirmed &&
          trucks.map((truck) => (
            <OverlayViewF
              key={`pill-${truck.id}`}
              position={truck.position}
              mapPaneName="floatPane"
            >
              <div
                className="pointer-events-none -translate-x-1/2 -translate-y-[135%] whitespace-nowrap"
                style={{ position: 'absolute' }}
              >
                <div className="flex items-center gap-1.5 rounded-full border border-white/70 bg-[#061F40] px-2.5 py-1 text-[10px] font-semibold text-white shadow-lg">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                  {(truck.remainingMeters / 1000).toFixed(1)} km · {truck.etaMinutes} min
                  {truck.plate ? <span className="font-mono text-white/60">{truck.plate}</span> : null}
                </div>
                {boostActive && (
                  <div className="mt-1 animate-pulse rounded-full bg-amber-500 px-2 py-0.5 text-center text-[9px] font-bold text-white shadow">
                    Offer {formatINR(offerInr)} received
                  </div>
                )}
              </div>
            </OverlayViewF>
          ))}

        {/* ── Confirmed truck pinned at pickup ── */}
        {confirmed && (
          <>
            <MarkerF
              position={confirmedMarkerPosition}
              zIndex={40}
              icon={
                google
                  ? {
                      path: TRUCK_SYMBOL_PATH,
                      scale: 1.6,
                      fillColor: '#059669',
                      fillOpacity: 1,
                      strokeColor: '#FFFFFF',
                      strokeWeight: 1.5,
                      rotation: confirmedHeading,
                      anchor: new google.maps.Point(16, 16),
                    }
                  : undefined
              }
            />
            <OverlayViewF position={confirmedMarkerPosition} mapPaneName="floatPane">
              <div
                className="pointer-events-none -translate-x-1/2 -translate-y-[155%] whitespace-nowrap"
                style={{ position: 'absolute' }}
              >
                <div className="rounded-xl border border-emerald-200 bg-white px-3 py-1.5 text-center shadow-xl">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-emerald-700">
                    Assigned truck
                  </p>
                  <p className="font-mono text-xs font-bold text-[#061F40]">
                    {confirmedVehicle?.vehicleNumber || 'Confirmed'}
                  </p>
                  {confirmedVehicle?.driverName ? (
                    <p className="text-[10px] text-slate-500">{confirmedVehicle.driverName}</p>
                  ) : null}
                </div>
              </div>
            </OverlayViewF>
          </>
        )}

        {/* Pickup pin is drawn last so it is never hidden by route lines. */}
        <MarkerF
          position={pickupLiteral}
          zIndex={15}
          icon={
            google
              ? {
                  path: google.maps.SymbolPath.CIRCLE,
                  scale: 7,
                  fillColor: '#F59E0B',
                  fillOpacity: 1,
                  strokeColor: '#FFFFFF',
                  strokeWeight: 3,
                }
              : undefined
          }
        />
      </GoogleMap>

      {/* Live overlay chips */}
      <div className="pointer-events-none absolute left-3 top-3 z-10 flex flex-col gap-1.5">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-white/95 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-[#061F40] shadow">
          <span className={`h-1.5 w-1.5 rounded-full ${confirmed ? 'bg-emerald-500' : 'bg-amber-500 animate-pulse'}`} />
          {confirmed ? 'Confirmed route' : `Live · ${Math.max(routes.length, activeCandidates.length)} trucks approaching`}
        </span>
        {!confirmed && (
          <span className="rounded-full bg-[#061F40]/90 px-2.5 py-1 text-[10px] font-semibold text-white shadow">
            22–32 km/h · road-snapped
          </span>
        )}
      </div>

      {!confirmed && routeError && (
        <div className="absolute bottom-3 left-3 right-3 rounded-xl bg-amber-50/95 px-3 py-2 text-[11px] font-medium text-amber-900 shadow">
          Road routing is temporarily unavailable. Retrying automatically on the next live refresh.
        </div>
      )}

      {!confirmed && boostActive && (
        <div className="pointer-events-none absolute bottom-3 left-1/2 -translate-x-1/2 animate-pulse rounded-full bg-amber-500 px-4 py-1.5 text-xs font-bold text-white shadow-xl">
          Boost live · Offer {formatINR(offerInr)} broadcast to {activeCandidates.length || 3} drivers
        </div>
      )}

      {/* Keep the fallback symbol path referenced so bundlers do not drop it. */}
      <span className="hidden" aria-hidden="true">{TRUCK_FALLBACK_PATH}</span>
    </div>
  );
}
