/**
 * LocationAutocompleteInput.tsx
 * ---------------------------------------------------------------------------
 * Pan-India pickup/drop autocomplete backed exclusively by our own API
 * (`/api/v1/places/*`). No Google Maps key ever reaches the browser.
 *
 * Behaviour:
 *   • 250ms debounce, AbortController cancels every stale keystroke.
 *   • Google session token per typing session, rotated after each selection.
 *   • Accessible combobox: ArrowUp/ArrowDown/Enter/Escape + aria-activedescendant.
 *   • Body-level portal dropdown so the hero card's `overflow-hidden` can never
 *     clip the list.
 *   • A suggestion is only "selected" after Place Details returns verified
 *     coordinates; the parent receives a full ResolvedLocation, never text.
 *   • Optional "Use current location" (pickup) through the backend reverse
 *     geocoder.
 */

import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import type {
  ChangeEvent,
  FocusEvent,
  KeyboardEvent,
  MutableRefObject,
  ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import {
  AlertCircle,
  Building2,
  CheckCircle2,
  Factory,
  Landmark,
  Loader2,
  LocateFixed,
  Map as MapIcon,
  MapPin,
  Search,
  TrainFront,
} from 'lucide-react';

import {
  autocomplete as fetchPlaceSuggestions,
  details as fetchPlaceDetails,
  ipLocation as fetchIpLocation,
  reverseGeocode as fetchReverseGeocode,
} from '../services/placesClient';
import {
  createRequestCoordinator,
  createSessionToken,
  formatLocationDistance,
  highlightLocationText,
  isLocationQueryLongEnough,
  normalizeLocationQuery,
} from '../lib/locationClient';
import type { PlaceSuggestion, PlaceType, ResolvedLocation } from '../types/location';

const DEBOUNCE_MS = 250;
const VIEWPORT_MARGIN = 8;

const TYPE_ICONS: Record<PlaceType, typeof MapPin> = {
  city: Building2,
  locality: MapPin,
  transit_station: TrainFront,
  industrial_area: Factory,
  landmark: Landmark,
  address: MapIcon,
};

const TYPE_LABELS: Record<PlaceType, string> = {
  city: 'City',
  locality: 'Locality',
  transit_station: 'Station',
  industrial_area: 'Industrial',
  landmark: 'Landmark',
  address: 'Address',
};

type InputRef =
  | MutableRefObject<HTMLInputElement | null>
  | ((node: HTMLInputElement | null) => void)
  | null
  | undefined;

export interface LocationAutocompleteInputProps {
  id: string;
  label: string;
  placeholder?: string;
  value: string;
  onChange: (value: string) => void;
  onSelect: (location: ResolvedLocation) => void;
  onBlur?: (event: FocusEvent<HTMLInputElement>) => void;
  inputRef?: InputRef;
  name?: string;
  compact?: boolean;
  leadingIcon?: boolean;
  verified?: boolean;
  error?: boolean;
  disabled?: boolean;
  required?: boolean;
  /** "Use current location" row (normally Pickup only). */
  allowCurrentLocation?: boolean;
  /**
   * Horizontal anchoring of the widened portal panel relative to the input.
   * 'start' (left-aligned, default — Pickup) or 'end' (right-aligned to the
   * input's right edge — Drop, so the 360–420px panel never spills past the
   * right edge of a narrow viewport).
   */
  align?: 'start' | 'end';
  /** Back-compat alias used by older call sites. */
  currentLocation?: boolean;
  hasMic?: boolean;
  micSlot?: ReactNode;
  statusSlot?: ReactNode;
  bias?: { lat: number; lng: number } | null;
  ariaDescribedBy?: string;
}

interface PanelPlacement {
  left: number;
  width: number;
  /** Always anchored below the input (`top-full`-equivalent: rect.bottom + 8). */
  top: number;
  maxHeight: number;
}

function extractErrorMessage(error: any): string {
  const apiMessage = error?.response?.data?.error?.message;
  if (typeof apiMessage === 'string' && apiMessage.trim()) return apiMessage;
  if (error?._isTimeout) return 'Location search timed out. Please try again.';
  if (error?._isNetworkError) {
    return 'Location search is unavailable. Check your connection and try again.';
  }
  // placesApi normalises the backend envelope / transport failures into a
  // plain Error whose message is already user-facing.
  if (typeof error?.message === 'string' && error.message.trim()) {
    return error.message;
  }
  return 'Could not load locations right now. Please try again.';
}

function isCancelled(error: any): boolean {
  return (
    error?.code === 'ERR_CANCELED' ||
    error?.name === 'CanceledError' ||
    error?.name === 'AbortError'
  );
}

function isValidLocation(value: any): value is ResolvedLocation {
  return Boolean(
    value &&
      typeof value.placeId === 'string' &&
      value.placeId &&
      typeof value.label === 'string' &&
      value.label &&
      Number.isFinite(Number(value.lat)) &&
      Number.isFinite(Number(value.lng))
  );
}

export default function LocationAutocompleteInput({
  id,
  label,
  placeholder,
  value,
  onChange,
  onSelect,
  onBlur,
  inputRef,
  name,
  compact = false,
  leadingIcon = false,
  verified = false,
  error = false,
  disabled = false,
  required = false,
  allowCurrentLocation = false,
  align,
  currentLocation = false,
  hasMic = false,
  micSlot = null,
  statusSlot = null,
  bias = null,
  ariaDescribedBy,
}: LocationAutocompleteInputProps) {
  const reactId = useId();
  const listId = `${id || `location-${reactId}`}-listbox`;

  const containerRef = useRef<HTMLDivElement | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const inputNodeRef = useRef<HTMLInputElement | null>(null);

  const autocompleteRequests = useRef(createRequestCoordinator());
  const detailsRequests = useRef(createRequestCoordinator());
  const sessionTokenRef = useRef(createSessionToken());
  // The label we just applied from Place Details must not trigger a fresh
  // query (and reopen the dropdown) on the next render.
  const suppressedQueryRef = useRef<string | null>(null);
  const mountedRef = useRef(true);

  const [suggestions, setSuggestions] = useState<PlaceSuggestion[]>([]);
  const [status, setStatus] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle');
  const [errorMessage, setErrorMessage] = useState('');
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [resolvingId, setResolvingId] = useState<string | null>(null);
  const [geoBusy, setGeoBusy] = useState(false);
  // True when the currently displayed error came out of the geolocation /
  // reverse-geocode pipeline, so the banner's Retry re-runs "Use current
  // location" instead of re-issuing an (irrelevant, often empty) autocomplete.
  const [geoFailed, setGeoFailed] = useState(false);
  const [retryNonce, setRetryNonce] = useState(0);
  const [placement, setPlacement] = useState<PanelPlacement | null>(null);
  const [announcement, setAnnouncement] = useState('');

  const assignInputRef = useCallback(
    (node: HTMLInputElement | null) => {
      inputNodeRef.current = node;
      if (typeof inputRef === 'function') inputRef(node);
      else if (inputRef) inputRef.current = node;
    },
    [inputRef]
  );

  const query = normalizeLocationQuery(value);
  const longEnough = isLocationQueryLongEnough(query);
  const resolving = Boolean(resolvingId);
  const canUseCurrentLocation = allowCurrentLocation || currentLocation;

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      autocompleteRequests.current.abort();
      detailsRequests.current.abort();
    };
  }, []);

  /* ── Autocomplete ───────────────────────────────────────────────────── */

  useEffect(() => {
    if (suppressedQueryRef.current && suppressedQueryRef.current === query) {
      suppressedQueryRef.current = null;
      setSuggestions([]);
      setStatus('idle');
      setActiveIndex(-1);
      return undefined;
    }

    if (!longEnough || disabled) {
      autocompleteRequests.current.abort();
      setSuggestions([]);
      setStatus('idle');
      setErrorMessage('');
      setActiveIndex(-1);
      return undefined;
    }

    setStatus('loading');
    setErrorMessage('');
    setOpen(true);

    const request = autocompleteRequests.current.begin();
    let disposed = false;

    const timer = window.setTimeout(async () => {
      try {
        const response = await fetchPlaceSuggestions(
          {
            q: query,
            sessionToken: sessionTokenRef.current,
            lat: bias?.lat,
            lng: bias?.lng,
          },
          request.signal
        );

        if (disposed || !request.isCurrent() || !mountedRef.current) return;

        const list: PlaceSuggestion[] = Array.isArray(response?.suggestions)
          ? response.suggestions
          : [];

        setSuggestions(list);
        setStatus('ready');
        setActiveIndex(list.length > 0 ? 0 : -1);
        setAnnouncement(
          list.length === 0
            ? 'No matching locations in India'
            : `${list.length} location${list.length === 1 ? '' : 's'} found`
        );
      } catch (caught) {
        if (disposed || !request.isCurrent() || !mountedRef.current) return;
        if (isCancelled(caught)) return;

        setStatus('error');
        setErrorMessage(extractErrorMessage(caught));
        setSuggestions([]);
        setActiveIndex(-1);
        setAnnouncement('Location search failed');
      } finally {
        request.finish();
      }
    }, DEBOUNCE_MS);

    return () => {
      disposed = true;
      window.clearTimeout(timer);
      // Cancel the in-flight call for this exact query. `begin()` on the next
      // keystroke also cancels it, but a plain unmount (route change, modal
      // close) has no successor and must not leave a socket dangling.
      request.abort();
      request.finish();
    };
  }, [query, longEnough, disabled, bias?.lat, bias?.lng, retryNonce]);

  /* ── Dropdown placement (portal, so clipping is impossible) ─────────── */

  const panelVisible =
    open &&
    (canUseCurrentLocation ||
      Boolean(resolvingId) ||
      suggestions.length > 0 ||
      status === 'loading' ||
      status === 'error' ||
      (status === 'ready' && suggestions.length === 0 && longEnough));

  const measure = useCallback(() => {
    const node = inputNodeRef.current;
    if (!node) {
      setPlacement(null);
      return;
    }

    const rect = node.getBoundingClientRect();

    // Panel width is DECOUPLED from the narrow input column: the booking-bar
    // tracks are ~185px, far too narrow for "Patna Zoo (Sanjay Gandhi
    // Biological Park)" or the geolocation error copy. The panel is always
    // 360px on mobile / 420px at sm+, capped at calc(100vw - 2rem).
    const desiredWidth = window.innerWidth >= 640 ? 420 : 360;
    const width = Math.min(desiredWidth, window.innerWidth - 2 * 16);

    // Drop (right-hand column) anchors its right edge to the input's right
    // edge so the widened panel extends leftwards instead of overflowing
    // past the viewport's right edge; Pickup anchors its left edge.
    const isDropField =
      /drop|destination/i.test(id || '') || /drop|destination/i.test(label || '');
    const alignEnd = align ? align === 'end' : isDropField;
    const desiredLeft = alignEnd ? rect.right - width : rect.left;
    const left = Math.max(
      VIEWPORT_MARGIN,
      Math.min(desiredLeft, window.innerWidth - width - VIEWPORT_MARGIN)
    );

    // Strictly BELOW the input (top-full + mt-2 == rect.bottom + 8). Never
    // bottom-anchored upward: an upward panel would overlap the hero
    // headline. When space below is short the list simply scrolls inside
    // maxHeight instead of flipping.
    const spaceBelow = window.innerHeight - rect.bottom;
    setPlacement({
      left,
      width,
      top: rect.bottom + 6,
      maxHeight: Math.max(140, Math.min(320, spaceBelow - VIEWPORT_MARGIN - 6)),
    });
  }, [align, id, label]);

  useLayoutEffect(() => {
    if (!panelVisible) {
      setPlacement(null);
      return;
    }
    measure();
  }, [
    panelVisible,
    measure,
    suggestions.length,
    status,
    resolvingId,
    geoBusy,
    errorMessage,
  ]);

  useEffect(() => {
    if (!panelVisible) return undefined;
    window.addEventListener('resize', measure);
    window.addEventListener('scroll', measure, true);
    return () => {
      window.removeEventListener('resize', measure);
      window.removeEventListener('scroll', measure, true);
    };
  }, [panelVisible, measure]);

  /* ── Outside click + Escape ─────────────────────────────────────────── */

  useEffect(() => {
    if (!open) return undefined;

    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (!target) return;
      if (containerRef.current?.contains(target)) return;
      if (panelRef.current?.contains(target)) return;
      setOpen(false);
      setActiveIndex(-1);
    };

    document.addEventListener('pointerdown', handlePointerDown);
    return () => document.removeEventListener('pointerdown', handlePointerDown);
  }, [open]);

  /* ── Selection ──────────────────────────────────────────────────────── */

  const handleSelect = useCallback(
    async (suggestion: PlaceSuggestion) => {
      if (!suggestion?.placeId) return;

      detailsRequests.current.abort();
      const request = detailsRequests.current.begin();

      setResolvingId(suggestion.placeId);
      setErrorMessage('');
      setOpen(true);

      try {
        const response = await fetchPlaceDetails(
          suggestion.placeId,
          sessionTokenRef.current,
          request.signal
        );

        if (!request.isCurrent() || !mountedRef.current) return;

        const location = response?.location;
        if (!isValidLocation(location)) {
          throw new Error('Place details returned an invalid location');
        }

        const resolved: ResolvedLocation = {
          ...location,
          lat: Number(location.lat),
          lng: Number(location.lng),
        };

        // The session ends at selection: the next typing session gets a new
        // token, which is what Google's per-session billing expects.
        sessionTokenRef.current = createSessionToken();
        suppressedQueryRef.current = normalizeLocationQuery(resolved.label);

        onSelect(resolved);
        setSuggestions([]);
        setStatus('idle');
        setOpen(false);
        setActiveIndex(-1);
        setAnnouncement(`${resolved.label} selected`);
        inputNodeRef.current?.focus();
      } catch (caught) {
        if (!request.isCurrent() || !mountedRef.current) return;
        if (isCancelled(caught)) return;

        setStatus('error');
        setErrorMessage(
          caught?.message === 'Place details returned an invalid location'
            ? 'That location could not be verified. Please choose another suggestion.'
            : extractErrorMessage(caught)
        );
        setOpen(true);
        setAnnouncement('Location could not be verified');
      } finally {
        if (request.isCurrent()) {
          request.finish();
          setResolvingId(null);
        }
      }
    },
    [onSelect]
  );

  /* ── Use current location ───────────────────────────────────────────── */

  const handleUseCurrentLocation = useCallback(() => {
    if (disabled || geoBusy) return;

    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setGeoFailed(true);
      setErrorMessage('Your browser does not support location access. Please type your pickup.');
      setStatus('error');
      setOpen(true);
      return;
    }

    setGeoBusy(true);
    setGeoFailed(false);
    setErrorMessage('');

    const failWith = (message: string) => {
      if (!mountedRef.current) return;
      setGeoBusy(false);
      setGeoFailed(true);
      setStatus('error');
      setErrorMessage(message);
      setOpen(true);
      setAnnouncement(message);
    };

    const applyResolvedLocation = (location: ResolvedLocation, announcement: string) => {
      sessionTokenRef.current = createSessionToken();
      suppressedQueryRef.current = normalizeLocationQuery(location.label);

      onSelect(location);
      setGeoBusy(false);
      setGeoFailed(false);
      setOpen(false);
      setSuggestions([]);
      setStatus('idle');
      setActiveIndex(-1);
      setAnnouncement(announcement);
    };

    navigator.geolocation.getCurrentPosition(
      async (position) => {
        detailsRequests.current.abort();
        const request = detailsRequests.current.begin();

        try {
          const { latitude, longitude } = position.coords;
          const response = await fetchReverseGeocode(
            latitude,
            longitude,
            sessionTokenRef.current,
            request.signal
          );

          if (!request.isCurrent() || !mountedRef.current) return;

          const location = response?.location;
          if (!isValidLocation(location)) {
            throw new Error('Reverse geocode returned an invalid location');
          }

          applyResolvedLocation(
            { ...location, lat: Number(location.lat), lng: Number(location.lng) },
            'Current location selected'
          );
        } catch (caught) {
          if (!request.isCurrent() || !mountedRef.current) return;
          if (isCancelled(caught)) {
            if (mountedRef.current) setGeoBusy(false);
            return;
          }

          // Coordinates WERE detected — only the address lookup failed. Keep
          // this copy distinct from the browser-permission copy below.
          failWith(
            'Coordinates detected, but address lookup failed. Please type your pickup location.'
          );
        } finally {
          request.finish();
        }
      },
      (geoError) => {
        if (!mountedRef.current) return;

        if (geoError?.code === 1) {
          // PERMISSION_DENIED — the browser will not hand us coordinates at
          // all; an IP lookup would contradict the user's explicit choice.
          failWith('Allow location permission in browser or type city');
          return;
        }

        if (geoError?.code === 2 || geoError?.code === 3) {
          // POSITION_UNAVAILABLE / TIMEOUT — common on laptops without GPS
          // (macOS Chrome with enableHighAccuracy:true lands here). Fall
          // back to approximate IP city detection before giving up.
          void (async () => {
            try {
              const response = await fetchIpLocation();
              if (!mountedRef.current) return;

              const location = response?.location;
              if (!isValidLocation(location)) {
                throw new Error('IP location returned an invalid location');
              }

              applyResolvedLocation(
                { ...location, lat: Number(location.lat), lng: Number(location.lng) },
                'Approximate location selected'
              );
            } catch {
              failWith(
                'GPS/Wi-Fi location unavailable on this device. Please type your pickup city or area.'
              );
            }
          })();
          return;
        }

        failWith(
          'GPS/Wi-Fi location unavailable on this device. Please type your pickup city or area.'
        );
      },
      // enableHighAccuracy:true forces hardware GPS and fails with
      // POSITION_UNAVAILABLE on most laptops; Wi-Fi/IP positioning is the
      // reliable cross-platform default for a city-level pickup.
      { enableHighAccuracy: false, timeout: 8000, maximumAge: 60000 }
    );
  }, [disabled, geoBusy, onSelect]);

  const handleErrorRetry = useCallback(() => {
    if (geoFailed) {
      handleUseCurrentLocation();
    } else {
      setRetryNonce((nonce) => nonce + 1);
    }
  }, [geoFailed, handleUseCurrentLocation]);

  /* ── Input handlers ─────────────────────────────────────────────────── */

  const handleInputChange = useCallback(
    (event: ChangeEvent<HTMLInputElement>) => {
      suppressedQueryRef.current = null;
      detailsRequests.current.abort();
      setResolvingId(null);
      setGeoFailed(false);
      setOpen(true);
      setErrorMessage('');
      onChange(event.target.value);
    },
    [onChange]
  );

  const handleKeyDown = useCallback(
    (event: KeyboardEvent<HTMLInputElement>) => {
      if (event.key === 'Escape') {
        if (open) {
          event.preventDefault();
          setOpen(false);
          setActiveIndex(-1);
        }
        return;
      }

      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        if (suggestions.length === 0) return;
        event.preventDefault();
        setOpen(true);

        setActiveIndex((previous) => {
          if (event.key === 'ArrowDown') {
            return previous < 0 || previous >= suggestions.length - 1 ? 0 : previous + 1;
          }
          return previous <= 0 ? suggestions.length - 1 : previous - 1;
        });
        return;
      }

      if (event.key === 'Enter' && open && activeIndex >= 0) {
        const suggestion = suggestions[activeIndex];
        if (suggestion) {
          event.preventDefault();
          void handleSelect(suggestion);
        }
        return;
      }

      if (event.key === 'Tab') {
        setOpen(false);
      }
    },
    [activeIndex, handleSelect, open, suggestions]
  );

  const handleFocus = useCallback(() => {
    if (!disabled) setOpen(true);
  }, [disabled]);

  const handleBlur = useCallback(
    (event: FocusEvent<HTMLInputElement>) => {
      // A click on a portalled option fires pointerdown inside the panel, so
      // the panel's own outside-click listener keeps it open. Defer closing
      // for the keyboard/Tab path.
      window.setTimeout(() => {
        if (!mountedRef.current) return;
        if (panelRef.current?.contains(document.activeElement)) return;
        setOpen(false);
        setActiveIndex(-1);
      }, 120);
      onBlur?.(event);
    },
    [onBlur]
  );

  const activeOptionId =
    open && activeIndex >= 0 ? `${id || listId}-option-${activeIndex}` : undefined;

  const inputClasses = compact
    ? [
        'block h-[52px] w-full min-w-0 rounded-[10px] border bg-white text-[13px] text-gray-900',
        leadingIcon ? 'pl-11' : 'pl-3.5',
        'placeholder:text-gray-400 placeholder:font-normal',
        'outline-none transition-all',
        error
          ? 'border-red-300 focus:border-red-400 focus:ring-2 focus:ring-red-200'
          : verified
            ? 'border-emerald-300 focus:border-emerald-400 focus:ring-2 focus:ring-emerald-200'
            : 'border-gray-300 focus:border-amber-500 focus:ring-2 focus:ring-amber-500/30',
        disabled ? 'cursor-not-allowed bg-gray-50 text-gray-400' : '',
      ].join(' ')
    : [
        'h-14 w-full rounded-xl border bg-white text-[15px] font-medium text-slate-900',
        leadingIcon ? 'pl-11' : 'pl-3.5',
        'outline-none transition placeholder:font-normal placeholder:text-slate-400 focus:ring-4',
        error
          ? 'border-red-300 focus:border-red-400 focus:ring-red-100'
          : verified
            ? 'border-emerald-300 focus:border-amber-400 focus:ring-amber-100'
            : 'border-slate-200 hover:border-slate-300 focus:border-amber-400 focus:ring-amber-100',
        disabled ? 'cursor-not-allowed bg-slate-50 text-slate-400' : '',
      ].join(' ');

  const rightPadding = hasMic
    ? compact
      ? 'pr-[76px]'
      : 'pr-24'
    : verified || status === 'loading' || resolving || geoBusy
      ? 'pr-10'
      : 'pr-8';

  const showSpinner = status === 'loading' || resolving || geoBusy;

  const panel = panelVisible && placement ? (
    <div
      ref={panelRef}
      data-location-autocomplete-panel={id}
      style={{
        position: 'fixed',
        zIndex: 10000,
        left: placement.left,
        width: placement.width,
        top: placement.top,
        maxHeight: placement.maxHeight,
      }}
      className="bt-scroll-thin w-[360px] max-w-[calc(100vw-2rem)] overflow-y-auto overscroll-contain rounded-xl border border-slate-200 bg-white shadow-[0_18px_45px_-12px_rgba(15,23,42,0.35)] sm:w-[420px]"
    >
      {canUseCurrentLocation && (
        <button
          type="button"
          onClick={handleUseCurrentLocation}
          disabled={geoBusy || disabled}
          aria-busy={geoBusy || undefined}
          onMouseDown={(event) => event.preventDefault()}
          className="flex h-9 w-full items-center gap-2 border-b border-slate-100 bg-amber-50/70 px-3 text-left text-xs font-medium text-amber-700 transition-colors hover:bg-amber-100/80 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {geoBusy ? (
            <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-amber-600" aria-hidden="true" />
          ) : (
            <LocateFixed className="h-3.5 w-3.5 shrink-0 text-amber-600" aria-hidden="true" />
          )}
          <span className="min-w-0 flex-1 truncate whitespace-nowrap">
            {geoBusy ? 'Detecting location...' : 'Use current location'}
          </span>
        </button>
      )}

      {status === 'error' && errorMessage && (
        <div className="flex items-center gap-2 border-b border-red-100 bg-red-50/70 px-3 py-2" role="alert">
          <AlertCircle className="h-3.5 w-3.5 shrink-0 text-red-500" aria-hidden="true" />
          <span
            title={errorMessage}
            className={
              geoFailed
                ? 'min-w-0 flex-1 truncate whitespace-nowrap text-xs font-medium leading-snug text-red-700'
                : 'min-w-0 flex-1 break-words text-xs leading-snug text-red-700'
            }
          >
            {errorMessage}
          </span>
          <button
            type="button"
            onClick={handleErrorRetry}
            className="shrink-0 rounded-md px-2 py-0.5 text-xs font-semibold text-red-700 underline decoration-red-300 underline-offset-2 hover:bg-red-100"
          >
            Retry
          </button>
        </div>
      )}

      {status === 'loading' && suggestions.length === 0 && (
        <div className="flex items-center gap-2 px-3 py-3 text-xs text-slate-500" role="status">
          <Loader2 className="h-4 w-4 shrink-0 animate-spin text-amber-500" aria-hidden="true" />
          <span className="min-w-0 flex-1 break-words leading-snug">Searching across India…</span>
        </div>
      )}

      {resolving && (
        <div className="flex items-center gap-2 border-b border-slate-100 px-3 py-2.5 text-xs text-slate-500" role="status">
          <Loader2 className="h-4 w-4 shrink-0 animate-spin text-amber-500" aria-hidden="true" />
          <span className="min-w-0 flex-1 break-words leading-snug">Verifying location…</span>
        </div>
      )}

      {status === 'ready' && suggestions.length === 0 && longEnough && (
        <div className="flex items-start gap-2 px-3 py-3" role="status">
          <Search className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
          <span className="min-w-0 flex-1">
            <span className="block break-words text-sm font-medium leading-snug text-slate-700">
              No matching locations in India
            </span>
            <span className="block break-words text-xs leading-snug text-slate-500">
              Try a city, locality, railway station or industrial area.
            </span>
          </span>
        </div>
      )}

      {suggestions.length > 0 && (
        <ul id={listId} role="listbox" aria-label={`${label} suggestions`} className="py-1">
          {suggestions.map((suggestion, index) => {
            const isActive = index === activeIndex;
            const Icon = TYPE_ICONS[suggestion.placeType] || MapPin;
            const distance = formatLocationDistance(suggestion.distanceMeters);
            const segments = highlightLocationText(suggestion.primaryText, query);

            return (
              <li
                key={`${suggestion.placeId}-${index}`}
                id={`${id || listId}-option-${index}`}
                role="option"
                aria-selected={isActive}
              >
                <button
                  type="button"
                  tabIndex={-1}
                  onMouseDown={(event) => event.preventDefault()}
                  onMouseEnter={() => setActiveIndex(index)}
                  onClick={() => void handleSelect(suggestion)}
                  disabled={resolving}
                  className={`flex w-full items-start gap-2.5 px-3 py-2 text-left transition-colors disabled:cursor-wait ${
                    isActive ? 'bg-amber-50' : 'bg-white hover:bg-slate-50'
                  }`}
                >
                  <span
                    className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${
                      isActive ? 'bg-amber-100 text-amber-700' : 'bg-slate-100 text-slate-500'
                    }`}
                    aria-hidden="true"
                  >
                    {resolvingId === suggestion.placeId ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Icon className="h-4 w-4" />
                    )}
                  </span>

                  <span className="min-w-0 flex-1">
                    <span
                      className={`block break-words text-sm leading-snug ${
                        isActive ? 'font-semibold text-slate-900' : 'font-medium text-slate-700'
                      }`}
                    >
                      {segments.map((segment, segmentIndex) =>
                        segment.match ? (
                          <mark
                            key={`${segmentIndex}-${segment.text}`}
                            className="rounded-[2px] bg-amber-100 px-0 text-slate-900"
                          >
                            {segment.text}
                          </mark>
                        ) : (
                          <span key={`${segmentIndex}-${segment.text}`}>{segment.text}</span>
                        )
                      )}
                    </span>
                    <span className="flex min-w-0 items-center gap-1.5 text-xs leading-snug text-slate-500">
                      <span className="min-w-0 break-words">{suggestion.secondaryText}</span>
                      {distance && (
                        <>
                          <span className="text-slate-300" aria-hidden="true">•</span>
                          <span className="shrink-0">{distance}</span>
                        </>
                      )}
                    </span>
                  </span>

                  <span className="mt-0.5 shrink-0 rounded-full bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                    {TYPE_LABELS[suggestion.placeType] || 'Place'}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  ) : null;

  return (
    <div ref={containerRef} className="relative z-20">
      <input
        id={id}
        name={name}
        ref={assignInputRef}
        type="text"
        role="combobox"
        autoComplete="off"
        spellCheck="false"
        aria-label={label}
        aria-expanded={Boolean(panelVisible)}
        aria-autocomplete="list"
        aria-haspopup="listbox"
        aria-controls={listId}
        aria-activedescendant={activeOptionId}
        aria-invalid={error || undefined}
        aria-describedby={ariaDescribedBy}
        required={required}
        disabled={disabled}
        placeholder={placeholder}
        title={value || undefined}
        value={value}
        onChange={handleInputChange}
        onFocus={handleFocus}
        onBlur={handleBlur}
        onKeyDown={handleKeyDown}
        className={`${inputClasses} ${rightPadding}`}
      />

      {leadingIcon && (
        <span
          className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400"
          aria-hidden="true"
        >
          <MapPin className="h-[18px] w-[18px]" />
        </span>
      )}

      {showSpinner && (
        <span
          className={`pointer-events-none absolute top-1/2 -translate-y-1/2 text-amber-500 ${
            hasMic ? (compact ? 'right-[46px]' : 'right-14') : 'right-3'
          }`}
          aria-hidden="true"
        >
          <Loader2 className="h-4 w-4 animate-spin" />
        </span>
      )}

      {!showSpinner && verified && (
        <span
          className={`pointer-events-none absolute top-1/2 -translate-y-1/2 text-emerald-600 ${
            hasMic ? (compact ? 'right-[46px]' : 'right-14') : 'right-3'
          }`}
          aria-label="Location verified"
        >
          <CheckCircle2 className="h-4 w-4" />
        </span>
      )}

      {micSlot}
      {statusSlot}

      <span className="sr-only" role="status" aria-live="polite">
        {announcement}
      </span>

      {typeof document !== 'undefined' ? createPortal(panel, document.body) : null}
    </div>
  );
}
