import React, { useEffect, useRef, useState, useCallback } from 'react';
import { useGoogleMapsApi } from '../../services/googleMapsLoader';
import { MapPin, Crosshair, Maximize2, Minimize2, HelpCircle } from 'lucide-react';

const DEFAULT_CENTER = { lat: 25.4182, lng: 86.1272 };
const DEFAULT_ZOOM = 13;
const PINPOINT_ZOOM = 16;

function toTitleCase(str) {
  return str.replace(/\b\w/g, (c) => c.toUpperCase());
}

export function LocationPinMapPicker({
  locationType,
  lat,
  lng,
  address,
  city,
  state,
  pincode,
  onPinpoint,
  placeId,
  disabled = false,
}) {
  const { isLoaded, loadError, hasApiKey } = useGoogleMapsApi();
  const mapRef = useRef(null);
  const mapInstanceRef = useRef(null);
  const markerRef = useRef(null);
  const geocoderRef = useRef(null);
  const autocompleteRef = useRef(null);
  const [mapVisible, setMapVisible] = useState(true);
  const [pinpointed, setPinpointed] = useState(false);
  const [statusMessage, setStatusMessage] = useState('Click map or drag pin to pinpoint exact spot');
  const [loading, setLoading] = useState(false);

  const pinColor = locationType === 'pickup' ? '#059669' : '#E11D48';
  const pinLabel = locationType === 'pickup' ? 'Pickup' : 'Drop';

  const createMarker = useCallback((position) => {
    if (markerRef.current) {
      markerRef.current.setMap(null);
    }

    const marker = new window.google.maps.Marker({
      position,
      map: mapInstanceRef.current,
      draggable: true,
      title: `${pinLabel} Location`,
      icon: {
        path: window.google.maps.SymbolPath.CIRCLE,
        fillColor: pinColor,
        fillOpacity: 1,
        strokeColor: '#FFFFFF',
        strokeWeight: 2,
        scale: 10,
      },
      label: {
        text: pinLabel[0],
        color: '#FFFFFF',
        fontSize: '11px',
        fontWeight: 'bold',
      },
    });

    marker.addListener('dragend', () => {
      const pos = marker.getPosition();
      reverseGeocode(pos);
    });

    markerRef.current = marker;
    return marker;
  }, [pinColor, pinLabel]);

  const reverseGeocode = useCallback(async (position) => {
    if (!geocoderRef.current) {
      geocoderRef.current = new window.google.maps.Geocoder();
    }

    setStatusMessage('Resolving address...');
    setLoading(true);

    try {
      const result = await geocoderRef.current.geocode({ location: position });
      if (result.results && result.results.length > 0) {
        const place = result.results[0];
        const addressComponents = place.address_components || [];

        const getComponent = (types) =>
          addressComponents.find((c) => c.types.some((t) => types.includes(t)))?.long_name || '';

        const street = [
          getComponent(['street_number']),
          getComponent(['route']),
        ].filter(Boolean).join(' ');

        const sublocality = getComponent(['sublocality', 'neighborhood']);
        const locality = getComponent(['locality', 'administrative_area_level_2']);
        const admin1 = getComponent(['administrative_area_level_1']);
        const postal = getComponent(['postal_code']);
        const formatted = place.formatted_address || '';

        const lat = position.lat();
        const lng = position.lng();

        setPinpointed(true);
        setStatusMessage(`Pinpointed: ${lat.toFixed(6)}° N, ${lng.toFixed(6)}° E`);

        onPinpoint?.({
          lat,
          lng,
          address: formatted,
          location: street || sublocality || locality || formatted,
          city: toTitleCase(locality || getComponent(['sublocality']) || ''),
          state: toTitleCase(admin1 || 'Bihar'),
          pincode: postal || '',
        });
      } else {
        setStatusMessage('Could not resolve address. Click map or drag pin to pinpoint exact spot');
        setPinpointed(false);
      }
    } catch (err) {
      console.warn('[LocationPinMapPicker] Reverse geocode failed:', err);
      setStatusMessage('Address resolution failed. Click map or drag pin to pinpoint exact spot');
      setPinpointed(false);
    } finally {
      setLoading(false);
    }
  }, [onPinpoint]);

  const handleMapClick = useCallback((event) => {
    if (disabled) return;
    const position = event.latLng;
    createMarker(position);
    mapInstanceRef.current.panTo(position);
    reverseGeocode(position);
  }, [createMarker, reverseGeocode, disabled]);

  const handlePlaceSelect = useCallback((place) => {
    if (!place.geometry?.location) return;

    const position = place.geometry.location;
    createMarker(position);
    mapInstanceRef.current.setCenter(position);
    mapInstanceRef.current.setZoom(PINPOINT_ZOOM);

    const addressComponents = place.address_components || [];
    const getComponent = (types) =>
      addressComponents.find((c) => c.types.some((t) => types.includes(t)))?.long_name || '';

    const street = [
      getComponent(['street_number']),
      getComponent(['route']),
    ].filter(Boolean).join(' ');

    const sublocality = getComponent(['sublocality', 'neighborhood']);
    const locality = getComponent(['locality', 'administrative_area_level_2']);
    const admin1 = getComponent(['administrative_area_level_1']);
    const postal = getComponent(['postal_code']);
    const formatted = place.formatted_address || '';

    const lat = position.lat();
    const lng = position.lng();

    setPinpointed(true);
    setStatusMessage(`Pinpointed: ${lat.toFixed(6)}° N, ${lng.toFixed(6)}° E`);

    onPinpoint?.({
      lat,
      lng,
      address: formatted,
      location: street || sublocality || locality || formatted,
      city: toTitleCase(locality || getComponent(['sublocality']) || ''),
      state: toTitleCase(admin1 || 'Bihar'),
      pincode: postal || '',
    });
  }, [createMarker, onPinpoint]);

  const initAutocomplete = useCallback(() => {
    const input = document.querySelector(
      `input[data-location-type="${locationType}"][data-autocomplete="true"]`
    );
    if (!input || autocompleteRef.current) return;

    const autocomplete = new window.google.maps.places.Autocomplete(input, {
      fields: ['place_id', 'geometry', 'formatted_address', 'address_components'],
      componentRestrictions: { country: 'in' },
      types: ['geocode', 'establishment'],
    });

    autocomplete.addListener('place_changed', () => {
      const place = autocomplete.getPlace();
      handlePlaceSelect(place);
    });

    autocompleteRef.current = autocomplete;
  }, [locationType, handlePlaceSelect]);

  // Initialize map
  useEffect(() => {
    if (!isLoaded || !hasApiKey || !mapRef.current || mapInstanceRef.current) return;

    const map = new window.google.maps.Map(mapRef.current, {
      center: DEFAULT_CENTER,
      zoom: DEFAULT_ZOOM,
      mapTypeControl: false,
      streetViewControl: false,
      fullscreenControl: false,
      zoomControl: true,
      zoomControlOptions: { position: window.google.maps.ControlPosition.RIGHT_BOTTOM },
      gestureHandling: 'greedy',
      styles: [
        {
          featureType: 'poi',
          elementType: 'labels',
          stylers: [{ visibility: 'off' }],
        },
        {
          featureType: 'transit',
          stylers: [{ visibility: 'off' }],
        },
      ],
    });

    mapInstanceRef.current = map;

    // Initialize geocoder
    geocoderRef.current = new window.google.maps.Geocoder();

    // Set up click listener
    map.addListener('click', handleMapClick);

    // Initialize autocomplete
    setTimeout(initAutocomplete, 100);

    // Cleanup
    return () => {
      google.maps.event.clearInstanceListeners(map);
      if (markerRef.current) markerRef.current.setMap(null);
      if (autocompleteRef.current) {
        autocompleteRef.current.unbindAll();
        autocompleteRef.current = null;
      }
      mapInstanceRef.current = null;
    };
  }, [isLoaded, hasApiKey, handleMapClick, initAutocomplete]);

  // Update marker when lat/lng props change
  useEffect(() => {
    if (!mapInstanceRef.current || !isLoaded) return;
    if (lat != null && lng != null && Number.isFinite(lat) && Number.isFinite(lng)) {
      const position = new window.google.maps.LatLng(lat, lng);
      createMarker(position);
      mapInstanceRef.current.setCenter(position);
      mapInstanceRef.current.setZoom(PINPOINT_ZOOM);
      setPinpointed(true);
      setStatusMessage(`Pinpointed: ${lat.toFixed(6)}° N, ${lng.toFixed(6)}° E`);
    }
  }, [lat, lng, isLoaded, createMarker]);

  // Handle fallback for missing API key
  if (!hasApiKey) {
    return (
      <div className="h-20 w-full rounded-lg border border-slate-200 bg-slate-50 flex items-center justify-center">
        <div className="text-center text-sm text-slate-600 px-3">
          <p className="font-medium text-slate-700">Google Map preview unavailable</p>
          <p className="mt-0.5">Address &amp; voice entry still active</p>
        </div>
      </div>
    );
  }

  // Handle loading error
  if (loadError) {
    return (
      <div className="h-20 w-full rounded-lg border border-rose-200 bg-rose-50 flex items-center justify-center">
        <div className="text-center text-sm text-rose-600 px-3">
          <p className="font-medium text-rose-700">Could not load map</p>
          <p className="mt-0.5">Please try refreshing the page</p>
        </div>
      </div>
    );
  }

  if (!isLoaded) {
    return (
      <div className="h-44 w-full rounded-lg border border-slate-200 bg-slate-50 flex items-center justify-center">
        <div className="text-center text-sm text-slate-500">
          <div className="animate-spin inline-block w-5 h-5 border-2 border-slate-300 border-t-slate-900 rounded-full mb-2" />
          <p>Loading map...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="relative w-full rounded-lg border border-slate-200 overflow-hidden bg-slate-50">
      {/* Map Canvas */}
      <div
        ref={mapRef}
        className="h-44 w-full"
        style={{ zIndex: 0 }}
      />

      {/* Top-right overlay controls */}
      <div className="absolute top-2 right-2 flex gap-1 z-10">
        <button
          type="button"
          onClick={() => setMapVisible(!mapVisible)}
          className="w-8 h-8 rounded-md bg-white/95 backdrop-blur-sm border border-slate-200 flex items-center justify-center text-slate-600 hover:text-slate-900 hover:bg-slate-100 transition-colors shadow-sm"
          title={mapVisible ? 'Hide map' : 'Show map'}
          aria-label={mapVisible ? 'Hide map' : 'Show map'}
        >
          {mapVisible ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
        </button>
        <button
          type="button"
          onClick={() => {
            if (navigator.geolocation) {
              navigator.geolocation.getCurrentPosition(
                (pos) => {
                  const position = new window.google.maps.LatLng(pos.coords.latitude, pos.coords.longitude);
                  createMarker(position);
                  mapInstanceRef.current.setCenter(position);
                  mapInstanceRef.current.setZoom(PINPOINT_ZOOM);
                  reverseGeocode(position);
                },
                (err) => {
                  console.warn('[LocationPinMapPicker] GPS denied:', err);
                  setStatusMessage('GPS access denied. Click map or drag pin to pinpoint exact spot');
                },
                { enableHighAccuracy: true, timeout: 10000 }
              );
            }
          }}
          disabled={disabled}
          className="w-8 h-8 rounded-md bg-white/95 backdrop-blur-sm border border-slate-200 flex items-center justify-center text-slate-600 hover:text-slate-900 hover:bg-slate-100 transition-colors shadow-sm"
          title="Use current GPS location"
          aria-label="Use current GPS location"
        >
          <Crosshair className="h-4 w-4" />
        </button>
      </div>

      {/* Bottom status strip */}
      <div className="absolute bottom-0 left-0 right-0 z-10 bg-white/95 backdrop-blur-sm border-t border-slate-200 px-3 py-2">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span
              className={`w-2 h-2 rounded-full flex-shrink-0 ${
                pinpointed ? 'bg-emerald-500' : 'bg-slate-300'
              }`}
              aria-hidden="true"
            />
            <span className="text-xs font-medium text-slate-700 truncate">{pinLabel} Location</span>
          </div>
          <span className="text-xs text-slate-500 truncate flex-1 text-right">{statusMessage}</span>
        </div>
      </div>

      {/* Hidden input for Places Autocomplete (attached to main input via data attr) */}
      <input
        type="text"
        className="hidden"
        data-location-type={locationType}
        data-autocomplete="true"
        aria-hidden="true"
        tabIndex={-1}
      />
    </div>
  );
}

export default LocationPinMapPicker;