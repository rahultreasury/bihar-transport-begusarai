/**
 * ConfirmedRouteMap.jsx
 * ---------------------------------------------------------------------------
 * The compact route map used on /booking/confirmed/:id.
 *
 * It is deliberately separate from the enquiry page's 3 km radar: by the time
 * a booking is confirmed the customer is no longer watching a search radius,
 * they are looking at the journey they bought. So this map:
 *   • draws the real DirectionsService route with an architectural basemap;
 *   • uses labelled A (Pickup) and B (Drop) markers;
 *   • fits the full route by default, with a one-tap "Pickup Location" view;
 *   • degrades to a branded static route preview when Maps is unavailable.
 *
 * The loader is the single app-wide loader (services/googleMapsLoader) so this
 * component can never trigger the "Loader called with different options" crash.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { DirectionsRenderer, GoogleMap, MarkerF, PolylineF } from '@react-google-maps/api';
import { MapPin, Navigation, Truck } from 'lucide-react';
import { useGoogleMapsApi } from '../../services/googleMapsLoader';

const MAP_HEIGHT = '280px';
const DEFAULT_CENTER = { lat: 25.4167, lng: 86.1333 }; // Begusarai, Bihar

const MAP_STYLES = [
  { elementType: 'geometry', stylers: [{ color: '#F8FAFC' }] },
  { elementType: 'labels.text.fill', stylers: [{ color: '#64748B' }] },
  { elementType: 'labels.text.stroke', stylers: [{ color: '#F8FAFC' }] },
  { featureType: 'administrative', elementType: 'geometry.stroke', stylers: [{ color: '#E2E8F0' }] },
  { featureType: 'administrative.locality', elementType: 'labels.text.fill', stylers: [{ color: '#475569' }] },
  { featureType: 'poi', elementType: 'labels.icon', stylers: [{ visibility: 'off' }] },
  { featureType: 'poi.business', stylers: [{ visibility: 'off' }] },
  { featureType: 'poi.park', elementType: 'geometry', stylers: [{ color: '#ECFDF5' }] },
  { featureType: 'road', elementType: 'geometry.fill', stylers: [{ color: '#FFFFFF' }] },
  { featureType: 'road', elementType: 'geometry.stroke', stylers: [{ color: '#CBD5E1' }] },
  { featureType: 'road.arterial', elementType: 'geometry.fill', stylers: [{ color: '#FFFFFF' }] },
  { featureType: 'road.arterial', elementType: 'geometry.stroke', stylers: [{ color: '#CBD5E1' }] },
  { featureType: 'road.highway', elementType: 'geometry.fill', stylers: [{ color: '#FEF3C7' }] },
  { featureType: 'road.highway', elementType: 'geometry.stroke', stylers: [{ color: '#F59E0B' }] },
  { featureType: 'road.local', elementType: 'labels.text.fill', stylers: [{ color: '#94A3B8' }] },
  { featureType: 'transit', stylers: [{ visibility: 'off' }] },
  { featureType: 'water', elementType: 'geometry', stylers: [{ color: '#DBEAFE' }] },
  { featureType: 'water', elementType: 'labels.text.fill', stylers: [{ color: '#60A5FA' }] },
];

function pinDataUri({ fill, letter, ring }) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="38" height="50" viewBox="0 0 38 50">
    <filter id="s" x="-40%" y="-30%" width="180%" height="190%">
      <feDropShadow dx="0" dy="3" stdDeviation="2.6" flood-color="#0F2942" flood-opacity="0.32"/>
    </filter>
    <path filter="url(#s)" d="M19 1.4C9.6 1.4 2 9 2 18.4c0 12.3 15.3 27.8 16 28.5a1.5 1.5 0 0 0 2.1 0c.7-.7 16-16.2 16-28.5C36.1 9 28.5 1.4 19 1.4Z" fill="${fill}" stroke="#FFFFFF" stroke-width="2.6"/>
    <circle cx="19" cy="18.5" r="8.6" fill="${ring}" opacity="0.26"/>
    <text x="19" y="23.4" text-anchor="middle" font-family="Inter, system-ui, -apple-system, sans-serif" font-size="12.5" font-weight="800" fill="#FFFFFF">${letter}</text>
  </svg>`;
  return `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`;
}

const PICKUP_PIN = pinDataUri({ fill: '#1D4ED8', letter: 'A', ring: '#FFFFFF' });
const DROP_PIN = pinDataUri({ fill: '#0F2942', letter: 'B', ring: '#F59E0B' });

function StaticRoutePreview({ pickupLabel, dropLabel, distanceLabel, view }) {
  return (
    <div className="relative h-[280px] overflow-hidden bg-[#E9EEF4]">
      <div
        aria-hidden="true"
        className="absolute inset-0 opacity-60"
        style={{
          backgroundImage:
            'linear-gradient(rgba(15,41,66,0.06) 1px, transparent 1px), linear-gradient(90deg, rgba(15,41,66,0.06) 1px, transparent 1px)',
          backgroundSize: '32px 32px',
        }}
      />
      <svg
        viewBox="0 0 800 280"
        className="absolute inset-0 h-full w-full"
        preserveAspectRatio="none"
        aria-hidden="true"
      >
        <path
          d="M90 218 C 190 218, 206 158, 292 150 S 448 190, 520 140 S 610 105, 656 95"
          fill="none"
          stroke="#FFFFFF"
          strokeWidth="20"
          strokeLinecap="round"
        />
        <path
          d="M90 218 C 190 218, 206 158, 292 150 S 448 190, 520 140 S 610 105, 656 95"
          fill="none"
          stroke="#CBD5E1"
          strokeWidth="12"
          strokeLinecap="round"
        />
        <path
          d="M90 218 C 190 218, 206 158, 292 150 S 448 190, 520 140 S 610 105, 656 95"
          fill="none"
          stroke="#1D4ED8"
          strokeWidth="5"
          strokeLinecap="round"
          strokeDasharray={view === 'pickup' ? '10 10' : undefined}
        />
      </svg>

      {view === 'route' ? (
        <>
          <div className="absolute left-[7%] top-[71%] flex -translate-y-full flex-col items-center">
            <span className="flex h-9 w-9 items-center justify-center rounded-full border-[3px] border-white bg-[#1D4ED8] text-sm font-extrabold text-white shadow-lg">
              A
            </span>
            <span className="mt-1 rounded-full bg-white/95 px-2 py-0.5 text-[10px] font-bold text-[#0F2942] shadow-sm">
              Pickup
            </span>
          </div>
          <div className="absolute left-[82%] top-[34%] flex -translate-y-full flex-col items-center">
            <span className="flex h-9 w-9 items-center justify-center rounded-full border-[3px] border-white bg-[#0F2942] text-sm font-extrabold text-white shadow-lg">
              B
            </span>
            <span className="mt-1 rounded-full bg-white/95 px-2 py-0.5 text-[10px] font-bold text-[#0F2942] shadow-sm">
              Drop
            </span>
          </div>
        </>
      ) : (
        <div className="absolute left-1/2 top-1/2 flex -translate-x-1/2 -translate-y-1/2 flex-col items-center gap-2 rounded-2xl bg-white/95 px-4 py-3 text-center shadow-lg ring-1 ring-[#0F2942]/10">
          <span className="flex h-9 w-9 items-center justify-center rounded-full bg-[#1D4ED8] text-white">
            <MapPin className="h-4 w-4" aria-hidden="true" />
          </span>
          <p className="max-w-[220px] text-xs font-bold leading-snug text-[#0F2942]">{pickupLabel || 'Pickup location'}</p>
          <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-400">Pickup location</p>
        </div>
      )}

      <div className="absolute inset-x-3 bottom-3 flex items-center justify-between gap-2 rounded-xl bg-white/92 px-3 py-2 shadow-sm ring-1 ring-[#0F2942]/5 backdrop-blur">
        <p className="flex min-w-0 items-center gap-1.5 text-[11px] font-bold text-[#0F2942]">
          <Truck className="h-3.5 w-3.5 shrink-0 text-[#1D4ED8]" aria-hidden="true" />
          <span className="truncate">{pickupLabel || 'Pickup'}</span>
          <span className="shrink-0 text-[#F59E0B]">→</span>
          <span className="shrink-0">{dropLabel || 'Drop'}</span>
        </p>
        <span className="shrink-0 text-[10px] font-semibold text-slate-500">
          {distanceLabel || 'Route preview'}
        </span>
      </div>
    </div>
  );
}

export default function ConfirmedRouteMap({
  pickup,
  drop,
  pickupLabel,
  dropLabel,
  distanceLabel,
}) {
  const { isLoaded, loadError, hasApiKey } = useGoogleMapsApi();
  const [map, setMap] = useState(null);
  const [directions, setDirections] = useState(null);
  const [view, setView] = useState('route');
  const directionsRequested = useRef(false);

  const mapReady = Boolean(hasApiKey && isLoaded && !loadError && window.google?.maps);

  const center = pickup || drop || DEFAULT_CENTER;

  const pickupIcon = useMemo(() => {
    if (!mapReady) return undefined;
    return {
      url: PICKUP_PIN,
      scaledSize: new window.google.maps.Size(38, 50),
      anchor: new window.google.maps.Point(19, 48),
    };
  }, [mapReady]);

  const dropIcon = useMemo(() => {
    if (!mapReady) return undefined;
    return {
      url: DROP_PIN,
      scaledSize: new window.google.maps.Size(38, 50),
      anchor: new window.google.maps.Point(19, 48),
    };
  }, [mapReady]);

  const fitRoute = useCallback(() => {
    if (!map || !mapReady) return;
    const bounds = new window.google.maps.LatLngBounds();
    if (pickup) bounds.extend(pickup);
    if (drop) bounds.extend(drop);
    if (directions?.routes?.[0]?.overview_path?.length) {
      directions.routes[0].overview_path.forEach((point) => bounds.extend(point));
    }
    if (bounds.isEmpty()) {
      map.setCenter(DEFAULT_CENTER);
      map.setZoom(7);
      return;
    }
    map.fitBounds(bounds, { top: 44, right: 36, bottom: 52, left: 36 });
  }, [map, mapReady, pickup, drop, directions]);

  const fitPickup = useCallback(() => {
    if (!map || !mapReady) return;
    if (pickup) {
      map.panTo(pickup);
      map.setZoom(13);
    } else if (drop) {
      map.panTo(drop);
      map.setZoom(12);
    }
  }, [map, mapReady, pickup, drop]);

  useEffect(() => {
    if (!mapReady || !pickup || !drop || directionsRequested.current) return undefined;
    directionsRequested.current = true;

    const service = new window.google.maps.DirectionsService();
    service.route(
      {
        origin: pickup,
        destination: drop,
        travelMode: window.google.maps.TravelMode.DRIVING,
      },
      (result, status) => {
        if (status === window.google.maps.DirectionsStatus.OK && result) {
          setDirections(result);
        } else {
          setDirections(null);
        }
      }
    );
    return undefined;
  }, [mapReady, pickup, drop]);

  useEffect(() => {
    if (!map) return;
    if (view === 'route') fitRoute();
    else fitPickup();
  }, [map, view, fitRoute, fitPickup, directions]);

  const mapOptions = useMemo(
    () => ({
      disableDefaultUI: true,
      zoomControl: true,
      clickableIcons: false,
      gestureHandling: 'cooperative',
      backgroundColor: '#F8FAFC',
      styles: MAP_STYLES,
      ...(mapReady && window.google?.maps?.ControlPosition
        ? {
            zoomControlOptions: {
              position: window.google.maps.ControlPosition.RIGHT_BOTTOM,
            },
          }
        : {}),
    }),
    [mapReady]
  );

  return (
    <div className="relative overflow-hidden rounded-xl border border-slate-200 bg-slate-100">
      {mapReady ? (
        <GoogleMap
          mapContainerStyle={{ width: '100%', height: MAP_HEIGHT }}
          center={center}
          zoom={7}
          onLoad={setMap}
          onUnmount={() => setMap(null)}
          options={mapOptions}
        >
          {view === 'route' &&
            (directions ? (
              <DirectionsRenderer
                directions={directions}
                options={{
                  suppressMarkers: true,
                  preserveViewport: true,
                  polylineOptions: {
                    strokeColor: '#1D4ED8',
                    strokeOpacity: 0.95,
                    strokeWeight: 5,
                    zIndex: 2,
                  },
                }}
              />
            ) : (
              pickup &&
              drop && (
                <PolylineF
                  path={[pickup, drop]}
                  options={{
                    strokeColor: '#93C5FD',
                    strokeOpacity: 0.9,
                    strokeWeight: 4,
                    strokeDasharray: '8 8',
                    zIndex: 2,
                  }}
                />
              )
            ))}

          {pickup && (
            <MarkerF
              position={pickup}
              icon={pickupIcon}
              zIndex={30}
              title={`Pickup: ${pickupLabel || ''}`}
            />
          )}
          {view === 'route' && drop && (
            <MarkerF
              position={drop}
              icon={dropIcon}
              zIndex={20}
              title={`Drop: ${dropLabel || ''}`}
            />
          )}
        </GoogleMap>
      ) : (
        <StaticRoutePreview
          pickupLabel={pickupLabel}
          dropLabel={dropLabel}
          distanceLabel={distanceLabel}
          view={view}
        />
      )}

      {mapReady && (
        <div className="absolute left-3 top-3 z-20 inline-flex items-center gap-1.5 rounded-full bg-white/92 px-2.5 py-1.5 text-[10px] font-bold uppercase tracking-[0.13em] text-[#0F2942] shadow-sm ring-1 ring-[#0F2942]/5 backdrop-blur">
          <Navigation className="h-3 w-3 text-[#1D4ED8]" aria-hidden="true" />
          Live route
        </div>
      )}

      <div className="absolute right-3 top-3 z-20 flex items-center gap-1 rounded-full border border-slate-200 bg-white/92 p-1 shadow-sm backdrop-blur">
        <button
          type="button"
          onClick={() => setView('route')}
          aria-pressed={view === 'route'}
          className={`rounded-full px-2.5 py-1 text-[10.5px] font-bold transition ${
            view === 'route' ? 'bg-[#1D4ED8] text-white shadow-sm' : 'text-slate-600 hover:text-[#0F2942]'
          }`}
        >
          Full Route
        </button>
        <button
          type="button"
          onClick={() => setView('pickup')}
          aria-pressed={view === 'pickup'}
          className={`rounded-full px-2.5 py-1 text-[10.5px] font-bold transition ${
            view === 'pickup' ? 'bg-[#0F2942] text-white shadow-sm' : 'text-slate-600 hover:text-[#0F2942]'
          }`}
        >
          Pickup Location
        </button>
      </div>
    </div>
  );
}
