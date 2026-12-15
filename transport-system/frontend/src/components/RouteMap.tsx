/**
 * RouteMap.tsx
 * ---------------------------------------------------------------------------
 * Dual-mode interactive route map bound directly to pickup/drop locations.
 *
 *   PRIMARY   Google Maps JS SDK via the app's single shared loader
 *             (`useGoogleMapsApi`, which wraps @googlemaps/js-api-loader
 *             with one option set for the whole document). Renders only
 *             when VITE_GOOGLE_MAPS_API_KEY is present AND the script loads
 *             AND Google does not fire `gm_authFailure` (restricted key).
 *   FALLBACK  Leaflet + OpenStreetMap tiles, used automatically whenever
 *             Google is missing / restricted / failing — the map ALWAYS
 *             renders visibly with tiles, markers and a route polyline.
 *
 * Viewport sync:
 *   • No pins        → Patna, Bihar (25.5941, 85.1376), zoom 11.
 *   • One pin        → pan/centre on it at zoom 13.
 *   • Pickup + drop  → fitBounds (with padding) over both pins + polyline.
 *
 * The container always carries an explicit non-zero height
 * (`h-[280px] sm:h-[360px]`) — a 0px parent is the classic reason map
 * canvases render blank.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { GoogleMap, MarkerF, PolylineF } from '@react-google-maps/api';
import { useGoogleMapsApi } from '../services/googleMapsLoader';

export interface RouteMapPoint {
  lat: number;
  lng: number;
  label?: string;
  name?: string;
}

export interface RouteMapProps {
  pickupLocation?: RouteMapPoint | null;
  dropLocation?: RouteMapPoint | null;
  className?: string;
}

const PATNA_CENTER: RouteMapPoint = { lat: 25.5941, lng: 85.1376 };
const DEFAULT_ZOOM = 11;
const SINGLE_POINT_ZOOM = 13;

function toPoint(value?: RouteMapPoint | null): RouteMapPoint | null {
  if (!value) return null;
  const lat = Number(value.lat);
  const lng = Number(value.lng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  return { lat, lng, label: value.label, name: value.name };
}

function pinDataUri(fill: string, glyph: string): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="34" height="46" viewBox="0 0 34 46"><path d="M17 0.6C7.8 0.6 0.6 7.8 0.6 17c0 11.6 14.6 25.7 15.3 26.4a1.7 1.7 0 0 0 2.2 0c.7-.7 15.3-14.8 15.3-26.4C33.4 7.8 26.2 0.6 17 0.6Z" fill="${fill}" stroke="#fff" stroke-width="2.4"/>${glyph}</svg>`;
  return `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`;
}

const PICKUP_PIN = pinDataUri(
  '#10B981',
  '<circle cx="17" cy="17" r="8" fill="#fff"/><circle cx="17" cy="17" r="3.4" fill="#172B4D"/>'
);
const DROP_PIN = pinDataUri(
  '#172B4D',
  '<path d="M12.4 12.4h2.1v7.2h4.4v2.1h-6.5z" fill="#fff"/><circle cx="17" cy="17" r="8" fill="none" stroke="#fff" stroke-width="1.6" opacity="0.65"/>'
);

async function fetchOsrmRoute(
  from: RouteMapPoint,
  to: RouteMapPoint,
  signal?: AbortSignal
): Promise<RouteMapPoint[] | null> {
  try {
    const url = `https://router.project-osrm.org/route/v1/driving/${from.lng},${from.lat};${to.lng},${to.lat}?overview=full&geometries=geojson`;
    const response = await fetch(url, { signal });
    if (!response.ok) return null;
    const data = await response.json();
    const coords = data?.routes?.[0]?.geometry?.coordinates;
    if (!Array.isArray(coords) || coords.length < 2) return null;
    return coords.map((c: [number, number]) => ({ lat: c[1], lng: c[0] }));
  } catch {
    return null;
  }
}

/* ── Leaflet / OpenStreetMap fallback ──────────────────────────────────── */

function LeafletRouteMap({
  pickup,
  drop,
}: {
  pickup: RouteMapPoint | null;
  drop: RouteMapPoint | null;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<any>(null);
  const layerRef = useRef<any>(null);
  const leafletRef = useRef<any>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        // @ts-ignore - leaflet ships without bundled types in this project
        const leafletModule = await import('leaflet');
        // @ts-ignore - CSS side-effect import, no type declarations
        await import('leaflet/dist/leaflet.css');
        const L = (leafletModule as any).default || leafletModule;
        if (cancelled || !containerRef.current || mapRef.current) return;
        leafletRef.current = L;
        const map = L.map(containerRef.current, {
          center: [PATNA_CENTER.lat, PATNA_CENTER.lng],
          zoom: DEFAULT_ZOOM,
          zoomControl: true,
          attributionControl: true,
        });
        L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
          maxZoom: 19,
          attribution: '&copy; OpenStreetMap contributors',
        }).addTo(map);
        mapRef.current = map;
        layerRef.current = L.layerGroup().addTo(map);
        setReady(true);
        // Tiles sized against a just-mounted container can render grey until
        // the browser lays out; force a recalc once visible.
        requestAnimationFrame(() => map.invalidateSize());
      } catch {
        // Leaflet failed to load — the container still shows the Patna
        // fallback backdrop below instead of a blank hole.
      }
    })();
    return () => {
      cancelled = true;
      if (mapRef.current) {
        mapRef.current.remove();
        mapRef.current = null;
        layerRef.current = null;
        leafletRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    if (!ready || !mapRef.current || !leafletRef.current) return undefined;
    const L = leafletRef.current;
    const map = mapRef.current;
    const layer = layerRef.current;
    let cancelled = false;
    layer.clearLayers();

    const makeIcon = (fill: string, letter: string) =>
      L.divIcon({
        className: 'bt-route-pin',
        html: `<div style="display:flex;align-items:center;justify-content:center;width:30px;height:30px;border-radius:9999px;background:${fill};color:#fff;border:2px solid #fff;box-shadow:0 4px 12px rgba(11,27,51,.35);font:700 13px system-ui,sans-serif">${letter}</div>`,
        iconSize: [30, 30],
        iconAnchor: [15, 15],
      });

    const boundsPoints: [number, number][] = [];
    if (pickup) {
      L.marker([pickup.lat, pickup.lng], { icon: makeIcon('#10B981', 'A'), title: pickup.label || pickup.name || 'Pickup' })
        .addTo(layer)
        .bindPopup(pickup.label || pickup.name || 'Pickup');
      boundsPoints.push([pickup.lat, pickup.lng]);
    }
    if (drop) {
      L.marker([drop.lat, drop.lng], { icon: makeIcon('#172B4D', 'B'), title: drop.label || drop.name || 'Drop' })
        .addTo(layer)
        .bindPopup(drop.label || drop.name || 'Drop');
      boundsPoints.push([drop.lat, drop.lng]);
    }

    if (pickup && drop) {
      const straight: [number, number][] = [
        [pickup.lat, pickup.lng],
        [drop.lat, drop.lng],
      ];
      L.polyline(straight, { color: '#172B4D', weight: 4, opacity: 0.85 }).addTo(layer);
      map.fitBounds(boundsPoints, { padding: [44, 44] });
      fetchOsrmRoute(pickup, drop)
        .then((route) => {
          if (cancelled || !route || route.length < 2) return;
          layer.clearLayers();
          if (pickup) {
            L.marker([pickup.lat, pickup.lng], { icon: makeIcon('#10B981', 'A'), title: pickup.label || pickup.name || 'Pickup' }).addTo(layer);
          }
          if (drop) {
            L.marker([drop.lat, drop.lng], { icon: makeIcon('#172B4D', 'B'), title: drop.label || drop.name || 'Drop' }).addTo(layer);
          }
          L.polyline(route.map((p) => [p.lat, p.lng] as [number, number]), {
            color: '#F5A623',
            weight: 5,
            opacity: 0.95,
          }).addTo(layer);
          map.fitBounds(boundsPoints, { padding: [44, 44] });
        })
        .catch(() => undefined);
    } else if (boundsPoints.length === 1) {
      map.setView(boundsPoints[0], SINGLE_POINT_ZOOM, { animate: true });
    } else {
      map.setView([PATNA_CENTER.lat, PATNA_CENTER.lng], DEFAULT_ZOOM);
    }

    return () => {
      cancelled = true;
    };
  }, [pickup, drop, ready]);

  return (
    <div
      ref={containerRef}
      className="h-full w-full bg-[#E9EEF4]"
      role="img"
      aria-label={
        pickup && drop
          ? `Route map from ${pickup.label || pickup.name || 'Pickup'} to ${drop.label || drop.name || 'Drop'}`
          : pickup
            ? `Map centred on ${pickup.label || pickup.name || 'Pickup'}`
            : 'Map centred on Patna, Bihar'
      }
    />
  );
}

/* ── Dual-mode component ───────────────────────────────────────────────── */

export default function RouteMap({ pickupLocation, dropLocation, className = '' }: RouteMapProps) {
  const { isLoaded, loadError, hasApiKey } = useGoogleMapsApi();
  const [authFailed, setAuthFailed] = useState(false);
  const [map, setMap] = useState<any>(null);
  const [routePath, setRoutePath] = useState<RouteMapPoint[] | null>(null);

  const pickup = useMemo(() => toPoint(pickupLocation), [pickupLocation]);
  const drop = useMemo(() => toPoint(dropLocation), [dropLocation]);
  const pickupKey = pickup ? `${pickup.lat},${pickup.lng}` : '';
  const dropKey = drop ? `${drop.lat},${drop.lng}` : '';

  // Google fires window.gm_authFailure when the key is invalid/restricted
  // (e.g. Maps JS API not enabled for it). Treat that as "use Leaflet".
  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const previous = (window as any).gm_authFailure;
    (window as any).gm_authFailure = () => {
      setAuthFailed(true);
    };
    return () => {
      (window as any).gm_authFailure = previous;
    };
  }, []);

  const googleReady = Boolean(hasApiKey && isLoaded && !loadError && !authFailed);

  /* Road polyline via DirectionsService, straight line as fallback. */
  useEffect(() => {
    setRoutePath(null);
    if (!googleReady || !pickup || !drop) return undefined;
    let cancelled = false;
    try {
      const service = new (window as any).google.maps.DirectionsService();
      service
        .route(
          {
            origin: { lat: pickup.lat, lng: pickup.lng },
            destination: { lat: drop.lat, lng: drop.lng },
            travelMode: (window as any).google.maps.TravelMode.DRIVING,
          },
          (result: any, status: string) => {
            if (cancelled) return;
            const path = result?.routes?.[0]?.overview_path;
            if (status === 'OK' && Array.isArray(path) && path.length > 1) {
              setRoutePath(
                path.map((p: any) =>
                  typeof p.lat === 'function' ? { lat: p.lat(), lng: p.lng() } : { lat: p.lat, lng: p.lng }
                )
              );
            } else {
              setRoutePath([{ lat: pickup.lat, lng: pickup.lng }, { lat: drop.lat, lng: drop.lng }]);
            }
          }
        )
        ?.catch?.(() => {
          if (!cancelled) {
            setRoutePath([{ lat: pickup.lat, lng: pickup.lng }, { lat: drop.lat, lng: drop.lng }]);
          }
        });
    } catch {
      setRoutePath([{ lat: pickup.lat, lng: pickup.lng }, { lat: drop.lat, lng: drop.lng }]);
    }
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [googleReady, pickupKey, dropKey]);

  /* Viewport sync for the Google map. */
  const fitGoogleBounds = useCallback(() => {
    if (!map || !(window as any).google?.maps) return;
    if (pickup && drop) {
      const bounds = new (window as any).google.maps.LatLngBounds();
      bounds.extend({ lat: pickup.lat, lng: pickup.lng });
      bounds.extend({ lat: drop.lat, lng: drop.lng });
      (routePath || []).forEach((p) => bounds.extend({ lat: p.lat, lng: p.lng }));
      map.fitBounds(bounds, 48);
    } else if (pickup) {
      map.panTo({ lat: pickup.lat, lng: pickup.lng });
      if ((map.getZoom?.() ?? 0) < SINGLE_POINT_ZOOM) map.setZoom(SINGLE_POINT_ZOOM);
    } else if (drop) {
      map.panTo({ lat: drop.lat, lng: drop.lng });
      if ((map.getZoom?.() ?? 0) < SINGLE_POINT_ZOOM) map.setZoom(SINGLE_POINT_ZOOM);
    } else {
      map.panTo({ lat: PATNA_CENTER.lat, lng: PATNA_CENTER.lng });
      map.setZoom(DEFAULT_ZOOM);
    }
  }, [map, pickup, drop, routePath]);

  useEffect(() => {
    fitGoogleBounds();
  }, [fitGoogleBounds]);

  const polylinePath = useMemo(() => {
    if (routePath && routePath.length > 1) return routePath;
    if (pickup && drop) {
      return [
        { lat: pickup.lat, lng: pickup.lng },
        { lat: drop.lat, lng: drop.lng },
      ];
    }
    return null;
  }, [routePath, pickup, drop]);

  const pinAnchor = useMemo(() => {
    if (!googleReady || !(window as any).google?.maps) return undefined;
    return new (window as any).google.maps.Point(17, 45);
  }, [googleReady]);

  return (
    <div
      className={`relative h-[280px] w-full overflow-hidden rounded-xl bg-slate-100 sm:h-[360px] ${className}`}
    >
      {googleReady ? (
        <GoogleMap
          mapContainerStyle={{ width: '100%', height: '100%' }}
          defaultCenter={{ lat: PATNA_CENTER.lat, lng: PATNA_CENTER.lng }}
          defaultZoom={DEFAULT_ZOOM}
          onLoad={(mapInstance) => setMap(mapInstance)}
          onUnmount={() => setMap(null)}
          options={{
            disableDefaultUI: true,
            zoomControl: true,
            streetViewControl: false,
            mapTypeControl: false,
            fullscreenControl: false,
            gestureHandling: 'cooperative',
            backgroundColor: '#E9EEF4',
          }}
        >
          {polylinePath && (
            <PolylineF
              path={polylinePath}
              options={{ strokeColor: '#F5A623', strokeOpacity: 0.95, strokeWeight: 5, clickable: false }}
            />
          )}
          {pickup && (
            <MarkerF
              position={{ lat: pickup.lat, lng: pickup.lng }}
              icon={
                pinAnchor
                  ? { url: PICKUP_PIN, anchor: pinAnchor, scaledSize: { width: 34, height: 46 } }
                  : undefined
              }
              title={pickup.label || pickup.name || 'Pickup'}
            />
          )}
          {drop && (
            <MarkerF
              position={{ lat: drop.lat, lng: drop.lng }}
              icon={
                pinAnchor
                  ? { url: DROP_PIN, anchor: pinAnchor, scaledSize: { width: 34, height: 46 } }
                  : undefined
              }
              title={drop.label || drop.name || 'Drop'}
            />
          )}
        </GoogleMap>
      ) : (
        <LeafletRouteMap pickup={pickup} drop={drop} />
      )}
    </div>
  );
}
