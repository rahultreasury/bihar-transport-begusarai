/**
 * RouteMapPreview.jsx
 * ---------------------------------------------------------------------------
 * Compact Google Maps component for Admin Manual Create Order - Step 2.
 * Displays pickup/drop markers and calculated driving route.
 * Reuses the existing Google Maps singleton loader.
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { GoogleMap, MarkerF, PolylineF } from '@react-google-maps/api';
import { useGoogleMapsApi } from '../../../services/googleMapsLoader';
import { MapPin, AlertCircle, CheckCircle2, RotateCcw, ExternalLink } from 'lucide-react';

const NAVY = '#15345B';
const ORANGE = '#F5A623';
const GREEN = '#10B981';
const RED = '#EF4444';

const MAP_STYLES = [
  { elementType: 'geometry', stylers: [{ color: '#eef1f5' }] },
  { elementType: 'labels.text.fill', stylers: [{ color: '#5b6b82' }] },
  { elementType: 'labels.text.stroke', stylers: [{ color: '#f4f6f9' }] },
  { featureType: 'poi', elementType: 'geometry', stylers: [{ color: '#e3e8ef' }] },
  { featureType: 'poi', elementType: 'labels.icon', stylers: [{ visibility: 'off' }] },
  { featureType: 'road', elementType: 'geometry', stylers: [{ color: '#ffffff' }] },
  { featureType: 'road', elementType: 'geometry.stroke', stylers: [{ color: '#e2e7ee' }] },
  { featureType: 'road.highway', elementType: 'geometry', stylers: [{ color: '#ffffff' }] },
  { featureType: 'transit', stylers: [{ visibility: 'off' }] },
  { featureType: 'water', elementType: 'geometry', stylers: [{ color: '#d6e2ef' }] },
  { featureType: 'administrative', elementType: 'geometry.stroke', stylers: [{ color: '#d3dae4' }] },
];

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

const PICKUP_PIN = pinDataUri({
  fill: GREEN,
  glyph:
    '<circle cx="17" cy="17" r="8" fill="#fff"/>' +
    '<circle cx="17" cy="17" r="3.4" fill="#15345B"/>',
});

const DROP_PIN = pinDataUri({
  fill: NAVY,
  glyph:
    '<path d="M12.4 12.4h2.1v7.2h4.4v2.1h-6.5z" fill="#fff"/>' +
    '<circle cx="17" cy="17" r="8" fill="none" stroke="#fff" stroke-width="1.6" opacity="0.65"/>',
});

function computeBounds(pickup, drop) {
  if (!pickup || !drop) return null;
  const minLat = Math.min(pickup.lat, drop.lat);
  const maxLat = Math.max(pickup.lat, drop.lat);
  const minLng = Math.min(pickup.lng, drop.lng);
  const maxLng = Math.max(pickup.lng, drop.lng);
  const latPadding = (maxLat - minLat) * 0.3 || 0.05;
  const lngPadding = (maxLng - minLng) * 0.3 || 0.05;
  return {
    north: maxLat + latPadding,
    south: minLat - latPadding,
    east: maxLng + lngPadding,
    west: minLng - lngPadding,
  };
}

function UnavailableView({ mapsError, mapsHasKey, onRetry }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50 h-[280px] flex items-center justify-center">
      <div className="text-center px-4">
        <AlertCircle className="h-10 w-10 text-slate-300 mx-auto mb-2" />
        <p className="text-sm font-medium text-slate-500">Google Maps Unavailable</p>
        <p className="text-xs text-slate-400 mt-1">
          {mapsError ? 'Invalid API key or billing issue' : !mapsHasKey ? 'API key not configured' : 'Loading…'}
        </p>
        <button
          type="button"
          onClick={onRetry}
          className="mt-3 inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          Retry
        </button>
      </div>
    </div>
  );
}

function LoadingView() {
  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50 h-[280px] flex items-center justify-center">
      <div className="text-center">
        <svg className="animate-spin h-8 w-8 text-amber-500 mx-auto mb-2" viewBox="0 0 24 24">
          <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" fill="none"/>
          <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"/>
        </svg>
        <p className="text-sm text-slate-500">Loading Google Maps…</p>
      </div>
    </div>
  );
}

const RouteMapPreview = ({
  pickupCoordinates,
  dropCoordinates,
  pickupAddress,
  dropAddress,
  distanceKm,
  durationText,
  routePolyline,
  isCalculating,
  onRecalculate,
  onRouteCalculated,
  height = 280,
  mapsAvailable,
}) => {
  const mapRef = useRef(null);
  const directionsServiceRef = useRef(null);
  const [mapCenter, setMapCenter] = useState({ lat: 25.5, lng: 85.1 });
  const [mapZoom, setMapZoom] = useState(7);
  const [route, setRoute] = useState(null);
  const [routeError, setRouteError] = useState(null);
  const [fitBounds, setFitBounds] = useState(false);
  const prevPickupRef = useRef(pickupCoordinates);
  const prevDropRef = useRef(dropCoordinates);
  const prevRoutePolylineRef = useRef(routePolyline);

  const { isLoaded: mapsLoaded, hasApiKey: mapsHasKey, loadError: mapsError } = useGoogleMapsApi();
  const mapsAvailableFinal = mapsLoaded && mapsHasKey && !mapsError && mapsAvailable;

  // Initialize DirectionsService
  useEffect(() => {
    if (mapsLoaded && mapsHasKey && window.google?.maps) {
      directionsServiceRef.current = new window.google.maps.DirectionsService();
    }
  }, [mapsLoaded, mapsHasKey]);

  // Calculate route when coordinates change
  const calculateRoute = useCallback(async () => {
    if (!pickupCoordinates?.lat || !dropCoordinates?.lat) {
      setRoute(null);
      return;
    }
    if (!mapsLoaded || !mapsHasKey || !directionsServiceRef.current) {
      setRouteError('Google Maps unavailable');
      return;
    }

    setRouteError(null);
    try {
      const result = await new Promise((resolve, reject) => {
        directionsServiceRef.current.route(
          {
            origin: new window.google.maps.LatLng(pickupCoordinates.lat, pickupCoordinates.lng),
            destination: new window.google.maps.LatLng(dropCoordinates.lat, dropCoordinates.lng),
            travelMode: window.google.maps.TravelMode.DRIVING,
            unitSystem: window.google.maps.UnitSystem.METRIC,
            provideRouteAlternatives: false,
          },
          (response, status) => {
            if (status === window.google.maps.DirectionsStatus.OK) {
              resolve(response);
            } else {
              reject(new Error(`Directions failed: ${status}`));
            }
          }
        );
      });

      if (result.routes[0]) {
        const leg = result.routes[0].legs[0];
        const distanceMeters = leg.distance.value;
        const durationSeconds = leg.duration.value;
        const distanceKm = (distanceMeters / 1000).toFixed(1);
        const hours = Math.floor(durationSeconds / 3600);
        const minutes = Math.floor((durationSeconds % 3600) / 60);
        const durationText = hours > 0 ? `${hours}h ${minutes}m` : `${minutes}m`;

        // Extract polyline points for rendering
        const path = [];
        const points = result.routes[0].overview_path || [];
        for (const point of points) {
          path.push({ lat: point.lat(), lng: point.lng() });
        }

        const routeData = {
          distanceKm: parseFloat(distanceKm),
          durationText,
          path,
          bounds: result.routes[0].bounds,
        };
        setRoute(routeData);
        setFitBounds(true);

        // Notify parent component of calculated route
        if (onRouteCalculated) {
          onRouteCalculated(routeData);
        }
      }
    } catch (err) {
      console.error('[RouteMapPreview] Route calculation failed:', err);
      setRouteError(err.message);
      setRoute(null);
    }
  }, [pickupCoordinates, dropCoordinates, mapsLoaded, mapsHasKey]);

  // Trigger route calculation when coordinates change
  useEffect(() => {
    if (pickupCoordinates?.lat && dropCoordinates?.lat) {
      // Debounce to avoid excessive API calls while typing
      const timer = setTimeout(calculateRoute, 500);
      return () => clearTimeout(timer);
    } else {
      setRoute(null);
    }
  }, [pickupCoordinates?.lat, pickupCoordinates?.lng, dropCoordinates?.lat, dropCoordinates?.lng, calculateRoute]);

  // Also recalculate when routePolyline changes (from backend)
  useEffect(() => {
    if (routePolyline && routePolyline !== prevRoutePolylineRef.current) {
      prevRoutePolylineRef.current = routePolyline;
      // Decode polyline if needed
      if (typeof routePolyline === 'string') {
        try {
          const decoded = window.google?.maps?.geometry?.encoding?.decodePath(routePolyline);
          if (decoded) {
            const path = decoded.map(p => ({ lat: p.lat(), lng: p.lng() }));
            setRoute(prev => prev ? { ...prev, path } : { distanceKm: null, durationText: '', path, bounds: null });
          }
        } catch (e) {
          console.warn('Failed to decode polyline:', e);
        }
      }
    }
  }, [routePolyline]);

  // Update map center/zoom when route is calculated
  useEffect(() => {
    if (route?.bounds && mapRef.current && window.google?.maps) {
      try {
        mapRef.current.fitBounds(route.bounds, 50);
      } catch (e) {
        // Fallback to manual center/zoom
        if (pickupCoordinates?.lat && dropCoordinates?.lat) {
          const bounds = computeBounds(pickupCoordinates, dropCoordinates);
          if (bounds) {
            const center = {
              lat: (bounds.north + bounds.south) / 2,
              lng: (bounds.east + bounds.west) / 2,
            };
            setMapCenter(center);
            setMapZoom(7);
          }
        }
      }
    } else if (pickupCoordinates?.lat && dropCoordinates?.lat) {
      const bounds = computeBounds(pickupCoordinates, dropCoordinates);
      if (bounds) {
        const center = {
          lat: (bounds.north + bounds.south) / 2,
          lng: (bounds.east + bounds.west) / 2,
        };
        setMapCenter(center);
        setMapZoom(7);
      }
    }
  }, [route, pickupCoordinates, dropCoordinates]);

  // Track previous coordinates for change detection
  useEffect(() => {
    prevPickupRef.current = pickupCoordinates;
    prevDropRef.current = dropCoordinates;
  }, [pickupCoordinates, dropCoordinates]);

  // Determine display state
  const showUnavailable = !mapsLoaded || !mapsHasKey || mapsError || !mapsAvailable;
  const showLoading = !mapsLoaded && mapsHasKey && !mapsError && mapsAvailable;
  const showMap = mapsLoaded && mapsHasKey && !mapsError && mapsAvailable;

  if (!mapsLoaded || !mapsHasKey || mapsError || !mapsAvailable) {
    return (
      <div className="rounded-xl border border-slate-200 bg-slate-50 h-[280px] flex items-center justify-center">
        <div className="text-center px-4">
          <AlertCircle className="h-10 w-10 text-slate-300 mx-auto mb-2" />
          <p className="text-sm font-medium text-slate-500">Google Maps Unavailable</p>
          <p className="text-xs text-slate-400 mt-1">
            {mapsError ? 'Invalid API key or billing issue' : !mapsHasKey ? 'API key not configured' : 'Loading…'}
          </p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="mt-3 inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Retry
          </button>
        </div>
      </div>
    );
  }

  if (!mapsLoaded) {
    return (
      <div className="rounded-xl border border-slate-200 bg-slate-50 h-[280px] flex items-center justify-center">
        <div className="text-center">
          <svg className="animate-spin h-8 w-8 text-amber-500 mx-auto mb-2" viewBox="0 0 24 24">
            <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" fill="none"/>
            <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"/>
          </svg>
          <p className="text-sm text-slate-500">Loading Google Maps…</p>
        </div>
      </div>
    );
  }

  // Main map view
  return (
    <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
      {/* Map */}
      <div style={{ width: '100%', height: `${height}px` }}>
        <GoogleMap
          ref={mapRef}
          mapContainerStyle={{ width: '100%', height: '100%' }}
          center={mapCenter}
          zoom={mapZoom}
          options={{
            styles: MAP_STYLES,
            disableDefaultUI: true,
            zoomControl: true,
            zoomControlOptions: { position: window.google?.maps?.ControlPosition?.RIGHT_CENTER },
            streetViewControl: false,
            mapTypeControl: false,
            fullscreenControl: true,
            fullscreenControlOptions: { position: window.google?.maps?.ControlPosition?.RIGHT_TOP },
            gestureHandling: 'cooperative',
          }}
          onLoad={map => {
            mapRef.current = map;
            if (route?.bounds) {
              try { map.fitBounds(route.bounds, 50); } catch {}
            }
          }}
          onIdle={() => {
            if (fitBounds && route?.bounds && mapRef.current) {
              try { mapRef.current.fitBounds(route.bounds, 50); } catch {}
              setFitBounds(false);
            }
          }}
        >
          {/* Pickup Marker */}
          {pickupCoordinates?.lat && (
            <MarkerF
              key="pickup"
              position={{ lat: pickupCoordinates.lat, lng: pickupCoordinates.lng }}
              icon={PICKUP_PIN}
              title={pickupAddress || 'Pickup Location'}
              options={{ zIndex: 10 }}
            />
          )}

          {/* Drop Marker */}
          {dropCoordinates?.lat && (
            <MarkerF
              key="drop"
              position={{ lat: dropCoordinates.lat, lng: dropCoordinates.lng }}
              icon={DROP_PIN}
              title={dropAddress || 'Drop Location'}
              options={{ zIndex: 10 }}
            />
          )}

          {/* Route Polyline */}
          {route?.path && route.path.length > 1 && (
            <PolylineF
              path={route.path}
              options={{
                strokeColor: ORANGE,
                strokeWeight: 4,
                strokeOpacity: 0.9,
                geodesic: true,
                zIndex: 5,
              }}
            />
          )}
        </GoogleMap>
      </div>

      {/* Map Info Bar */}
      <div className="border-t border-slate-200 bg-slate-50 px-4 py-3">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          {/* Distance & Duration */}
          <div className="flex items-center gap-4 flex-wrap">
            {route ? (
              <>
                <div className="flex items-center gap-1.5">
                  <MapPin className="h-4 w-4 text-amber-500" />
                  <span className="text-sm font-semibold text-slate-900">
                    {route.distanceKm?.toFixed(1) || distanceKm || '—'} km
                  </span>
                </div>
                {route.durationText && (
                  <div className="flex items-center gap-1.5 text-slate-600">
                    <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
                    </svg>
                    <span className="text-sm">{route.durationText}</span>
                  </div>
                )}
              </>
            ) : (
              <>
                <div className="flex items-center gap-1.5 text-slate-400">
                  <MapPin className="h-4 w-4" />
                  <span className="text-sm">{distanceKm ? `${distanceKm} km` : 'Select both locations'}</span>
                </div>
              </>
            )}

          </div>

          {/* Recalculate Button */}
          <button
            type="button"
            onClick={onRecalculate}
            disabled={!pickupCoordinates?.lat || !dropCoordinates?.lat || !mapsLoaded}
            className="ml-auto inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50 disabled:cursor-not-allowed"
            title={!pickupCoordinates?.lat || !dropCoordinates?.lat ? 'Select both pickup and drop locations first' : 'Recalculate route'}
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Recalc</span>
          </button>

          {/* Fullscreen Link */}
          {pickupCoordinates?.lat && dropCoordinates?.lat && (
            <a
              href={`https://www.google.com/maps/dir/${encodeURIComponent(pickupAddress || `${pickupCoordinates.lat},${pickupCoordinates.lng}`)}/${encodeURIComponent(dropAddress || `${dropCoordinates.lat},${dropCoordinates.lng}`)}`}
              target="_blank"
              rel="noopener noreferrer"
              className="ml-2 inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 transition"
              title="Open in Google Maps"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Open in Maps</span>
            </a>
          )}

          {/* Error State */}
          {routeError && !route && (
            <div className="w-full mt-2 text-center">
              <p className="text-xs text-amber-600 flex items-center justify-center gap-1">
                <AlertCircle className="h-3.5 w-3.5" />
                {routeError}
              </p>
            </div>
          )}

          {/* Success State */}
          {route && !routeError && (
            <div className="w-full mt-2 text-center">
              <p className="text-xs text-emerald-600 flex items-center justify-center gap-1">
                <CheckCircle2 className="h-3.5 w-3.5" />
                Route calculated from Google Maps
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export default RouteMapPreview;