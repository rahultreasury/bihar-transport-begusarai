/**
 * LocationSearchInput.tsx
 * ---------------------------------------------------------------------------
 * Shared location autocomplete with instant Bihar freight hubs + live
 * Google Places (New) predictions.
 *
 * DESIGN CONTRACT
 * ---------------
 * • Pure controlled <input type="text"> (value + onChange) so typing is
 *   never blocked by the dropdown or async lookups.
 * • "NEARBY HUBS & AREAS" section always renders instantly from the curated
 *   Bihar hub dataset — no network required. Typing "Patna" (or "pat")
 *   prioritizes Patna transport nagars and the nearby logistics belt at the top.
 * • When 2+ characters are typed (debounced 250 ms), live Google Places (New)
 *   predictions are fetched via AutocompleteSuggestion.fetchAutocompleteSuggestions
 *   (with legacy AutocompleteService fallback in try/catch) and merged after
 *   the curated hubs so the local freight network keeps priority.
 * • The popover paints at most six single-line rows. When the caller supplies
 *   `panelPortalTargetRef` (the Home hero card), it portals to that card and
 *   anchors at `left-0` with a 500px width, breaking out of the narrow field
 *   track. It always paints at z-[100].
 * • Selection uses onMouseDown (preventDefault) so the input never loses focus
 *   before the click lands. ArrowUp/ArrowDown/Enter/Escape are fully supported.
 * • Clear (×) and the voice mic share one right-side flex rail, so they can
 *   never overlap. The voice wrapper is passed as a slot and stays functional.
 */

import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from 'react';
import type {
  ChangeEvent,
  FocusEvent,
  KeyboardEvent,
  ReactNode,
  RefObject,
} from 'react';
import { createPortal } from 'react-dom';
import {
  Loader2,
  MapPin,
  Search,
  X,
} from 'lucide-react';

import {
  searchLocationHubs,
  hubToSuggestion,
  LOCATION_SEARCH_HUBS,
} from '../data/locationSearchHubs';

const DEBOUNCE_MS = 250;
const MIN_CHARS_FOR_GOOGLE = 2;
const MAX_HUB_SUGGESTIONS = 8;
const MAX_GOOGLE_SUGGESTIONS = 5;
// The flagship popover stays deliberately short and scannable: never more
// than six one-line rows before the list starts scrolling.
const MAX_VISIBLE_SUGGESTIONS = 6;

/**
 * Hub titles carry the city as a trailing qualifier ("..., Patna"). The city
 * already lives in the row subtitle, so remove the duplicate suffix and let
 * the title use every pixel of its single line.
 */
function stripCitySuffix(title: string, city?: string): string {
  if (!city) return title;
  const suffix = `, ${city}`;
  return title.toLowerCase().endsWith(suffix.toLowerCase())
    ? title.slice(0, title.length - suffix.length)
    : title;
}

export interface ResolvedLocation {
  label: string;
  placeId: string;
  lat: number | null;
  lng: number | null;
  source: 'hub' | 'google';
  category?: string;
  city?: string;
  state?: string;
  distanceTag?: string;
}

export interface LocationSearchInputProps {
  id: string;
  label: string;
  placeholder?: string;
  value: string;
  onChange: (value: string) => void;
  onSelect: (location: ResolvedLocation) => void;
  onBlur?: (event: FocusEvent<HTMLInputElement>) => void;
  inputRef?: RefObject<HTMLInputElement> | ((node: HTMLInputElement | null) => void);
  hasMic?: boolean;
  micSlot?: ReactNode;
  statusSlot?: ReactNode;
  disabled?: boolean;
  required?: boolean;
  error?: boolean;
  /** Pickup fields use emerald rails/badges, Drop fields rose. */
  accent?: 'pickup' | 'drop' | 'neutral';
  /**
   * When supplied, the suggestion popover is portalled into this positioned
   * container (the white booking card on the Home hero) so it can break out
   * of the narrow field column and align to the full booking-bar width.
   */
  panelPortalTargetRef?: RefObject<HTMLElement | null>;
}

interface HubSuggestion {
  id: string;
  type: 'hub';
  title: string;
  city: string;
  state: string;
  category: string;
  distanceTag: string;
  lat: number;
  lng: number;
  tone: string;
  popular: boolean;
  keywords: string;
  fullText: string;
  label: string;
}

interface GoogleSuggestion {
  id: string;
  type: 'google';
  placeId: string;
  title: string;
  mainText: string;
  secondaryText: string;
  fullText: string;
}

type Suggestion = HubSuggestion | GoogleSuggestion;

export default function LocationSearchInput({
  id,
  label,
  placeholder,
  value,
  onChange,
  onSelect,
  onBlur,
  inputRef,
  hasMic = false,
  micSlot = null,
  statusSlot = null,
  disabled = false,
  required = false,
  error = false,
  accent = 'neutral',
  panelPortalTargetRef,
}: LocationSearchInputProps) {
  const reactId = useId();
  const listId = `${id || `location-${reactId}`}-listbox`;

  const containerRef = useRef<HTMLDivElement | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const inputNodeRef = useRef<HTMLInputElement | null>(null);

  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [googleItems, setGoogleItems] = useState<GoogleSuggestion[]>([]);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [googleError, setGoogleError] = useState<string>('');
  const [announcement, setAnnouncement] = useState('');
  // The card-level portal is only useful once the fields sit in one horizontal
  // row (lg / 1024px). On stacked layouts it would open below the whole card,
  // far from the focused field, so those widths keep the in-field popover.
  const [portalToCard, setPortalToCard] = useState(false);

  const googleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const googleAbortRef = useRef<AbortController | null>(null);
  const sessionTokenRef = useRef<google.maps.places.AutocompleteSessionToken | null>(null);

  // Local hub suggestions (instant, no network)
  const localSuggestions = useMemo(
    () => searchLocationHubs(value, { limit: MAX_HUB_SUGGESTIONS }),
    [value]
  );

  // Combine hubs + google items for keyboard navigation
  const allSuggestions = useMemo(() => {
    const items: Suggestion[] = [...localSuggestions];
    if (value.trim().length >= MIN_CHARS_FOR_GOOGLE) {
      items.push(...googleItems);
    }
    return items;
  }, [localSuggestions, googleItems, value]);

  // Exactly what the popover paints (and what the keyboard walks through).
  const visibleSuggestions = useMemo(
    () => allSuggestions.slice(0, MAX_VISIBLE_SUGGESTIONS),
    [allSuggestions]
  );

  const assignInputRef = useCallback(
    (node: HTMLInputElement | null) => {
      inputNodeRef.current = node;
      if (typeof inputRef === 'function') inputRef(node);
      else if (inputRef) inputRef.current = node;
    },
    [inputRef]
  );

  // -------------------------------------------------------------------------
  // Dropdown visibility (absolute positioned under input)
  // -------------------------------------------------------------------------

  const panelVisible =
    open &&
    (visibleSuggestions.length > 0 ||
      googleLoading ||
      value.trim().length >= MIN_CHARS_FOR_GOOGLE);

  // -------------------------------------------------------------------------
  // Outside click + Escape
  // -------------------------------------------------------------------------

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

  // Track the Home hero's desktop row breakpoint for portal positioning.
  useEffect(() => {
    if (!panelPortalTargetRef || typeof window === 'undefined') {
      setPortalToCard(false);
      return undefined;
    }
    const media = window.matchMedia('(min-width: 1024px)');
    const sync = () => setPortalToCard(media.matches);
    sync();
    media.addEventListener('change', sync);
    return () => media.removeEventListener('change', sync);
  }, [panelPortalTargetRef]);

  // Keep the keyboard-highlighted row inside the 300px scroll viewport.
  useEffect(() => {
    if (!panelVisible || activeIndex < 0) return;
    const row = panelRef.current?.querySelector<HTMLElement>(
      `[data-suggestion-index="${activeIndex}"]`
    );
    row?.scrollIntoView({ block: 'nearest' });
  }, [activeIndex, panelVisible]);

  // -------------------------------------------------------------------------
  // Google Places (New) predictions fetch with debounce
  // -------------------------------------------------------------------------

  useEffect(() => {
    if (!open) return undefined;

    const query = value.trim();

    // Clear previous timer
    if (googleTimerRef.current) {
      clearTimeout(googleTimerRef.current);
      googleTimerRef.current = null;
    }
    // Abort previous request
    if (googleAbortRef.current) {
      googleAbortRef.current.abort();
      googleAbortRef.current = null;
    }

    if (query.length < MIN_CHARS_FOR_GOOGLE || disabled) {
      setGoogleItems([]);
      setGoogleLoading(false);
      setGoogleError('');
      return undefined;
    }

    setGoogleLoading(true);
    setGoogleError('');

    const timer = setTimeout(async () => {
      googleAbortRef.current = new AbortController();
      const signal = googleAbortRef.current.signal;

      try {
        // Load Google Maps SDK
        if (typeof window === 'undefined') throw new Error('SSR: Maps unavailable');
        let google = window.google;
        if (!google?.maps?.importLibrary) {
          const apiKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY;
          if (!apiKey) throw new Error('Google Maps API key missing');
          if (!window.document.querySelector('script[data-bt-google-maps="true"]')) {
            await new Promise<void>((resolve, reject) => {
              const script = document.createElement('script');
              script.src = `https://maps.googleapis.com/maps/api/js?key=${apiKey}&libraries=places,geometry&v=weekly&language=en&region=IN`;
              script.async = true;
              script.defer = true;
              script.dataset.btGoogleMaps = 'true';
              script.onload = () => resolve();
              script.onerror = () => reject(new Error('Failed to load Google Maps SDK'));
              document.head.appendChild(script);
            });
          }
          google = window.google;
        }

        const { AutocompleteSuggestion, AutocompleteSessionToken } = await google.maps.importLibrary('places');

        if (!sessionTokenRef.current && AutocompleteSessionToken) {
          sessionTokenRef.current = new AutocompleteSessionToken();
        }

        let items: GoogleSuggestion[] = [];

        // Try Places API (New) first
        if (AutocompleteSuggestion?.fetchAutocompleteSuggestions) {
          try {
            const response = await AutocompleteSuggestion.fetchAutocompleteSuggestions({
              input: query,
              includedRegionCodes: ['in'],
              sessionToken: sessionTokenRef.current || undefined,
            }, { signal });

            const suggestions = Array.isArray(response) ? response : response?.suggestions || [];
            items = suggestions
              .map((suggestion) => {
                const prediction = suggestion.placePrediction;
                if (!prediction?.placeId) return null;
                const title = prediction.mainText?.text || prediction.text?.text || '';
                return {
                  id: `google-${prediction.placeId}`,
                  type: 'google' as const,
                  placeId: prediction.placeId,
                  title,
                  mainText: title,
                  secondaryText: prediction.secondaryText?.text || '',
                  fullText: prediction.text?.text || title,
                };
              })
              .filter(Boolean) as GoogleSuggestion[];
          } catch {
            // New API unavailable — fall through to legacy
            items = [];
          }
        }

        // Legacy AutocompleteService fallback
        if (!items.length && google.maps.places?.AutocompleteService) {
          const service = new google.maps.places.AutocompleteService();
          const predictions = await new Promise<google.maps.places.AutocompletePrediction[]>((resolve, reject) => {
            service.getPlacePredictions(
              {
                input: query,
                componentRestrictions: { country: 'in' },
                sessionToken: sessionTokenRef.current || undefined,
              },
              (result, status) => {
                if (status === 'OK') resolve(result || []);
                else if (status === 'ZERO_RESULTS') resolve([]);
                else reject(new Error(`Autocomplete failed: ${status}`));
              }
            );
          });

          items = predictions.map((prediction) => ({
            id: `google-${prediction.place_id}`,
            type: 'google' as const,
            placeId: prediction.place_id,
            title: prediction.structured_formatting?.main_text || prediction.description || '',
            mainText: prediction.structured_formatting?.main_text || prediction.description || '',
            secondaryText: prediction.structured_formatting?.secondary_text || '',
            fullText: prediction.description || prediction.structured_formatting?.main_text || '',
          }));
        }

        if (!signal.aborted) {
          setGoogleItems(items.slice(0, MAX_GOOGLE_SUGGESTIONS));
          setGoogleError('');
        }
      } catch (caught) {
        if (caught instanceof Error && caught.name === 'AbortError') return;
        if (!googleAbortRef.current?.signal.aborted) {
          setGoogleItems([]);
          setGoogleError(caught instanceof Error ? caught.message : 'Google Places unavailable');
        }
      } finally {
        if (!googleAbortRef.current?.signal.aborted) {
          setGoogleLoading(false);
        }
      }
    }, DEBOUNCE_MS);

    googleTimerRef.current = timer;

    return () => {
      if (googleTimerRef.current) {
        clearTimeout(googleTimerRef.current);
        googleTimerRef.current = null;
      }
      if (googleAbortRef.current) {
        googleAbortRef.current.abort();
        googleAbortRef.current = null;
      }
    };
  }, [value, open, disabled]);

  // -------------------------------------------------------------------------
  // Selection handling
  // -------------------------------------------------------------------------

  const handleSelect = useCallback(
    async (suggestion: Suggestion) => {
      if (!suggestion) return;

      setOpen(false);
      setActiveIndex(-1);

      if (suggestion.type === 'hub') {
        // Hub selection: instant, has coordinates
        onChange(suggestion.fullText);
        onSelect({
          label: suggestion.fullText,
          placeId: suggestion.id,
          lat: suggestion.lat,
          lng: suggestion.lng,
          source: 'hub',
          category: suggestion.category,
          city: suggestion.city,
          state: suggestion.state,
          distanceTag: suggestion.distanceTag,
        });
        setAnnouncement(`${suggestion.title} selected`);
        inputNodeRef.current?.focus();
        return;
      }

      // Google suggestion: may not have coordinates yet
      onChange(suggestion.fullText || suggestion.title);
      onSelect({
        label: suggestion.fullText || suggestion.title,
        placeId: suggestion.placeId,
        lat: null,
        lng: null,
        source: 'google',
      });

      // Resolve details in background (non-blocking)
      try {
        if (typeof window !== 'undefined' && window.google?.maps?.importLibrary) {
          const google = window.google;
          const { Place } = await google.maps.importLibrary('places');
          if (Place) {
            const place = new Place({ id: suggestion.placeId, requestedLanguage: 'en' });
            await place.fetchFields({
              fields: ['formattedAddress', 'location', 'addressComponents'],
              sessionToken: sessionTokenRef.current || undefined,
            });

            const location = place.location;
            const formattedAddress = place.formattedAddress;

            if (location && formattedAddress) {
              onSelect({
                label: formattedAddress,
                placeId: suggestion.placeId,
                lat: location.lat(),
                lng: location.lng(),
                source: 'google',
              });
            }
          }
        }
      } catch {
        // Keep the typed prediction — editing must never be blocked by details.
      } finally {
        sessionTokenRef.current = null;
      }

      setAnnouncement(`${suggestion.title} selected`);
      inputNodeRef.current?.focus();
    },
    [onChange, onSelect]
  );

  // -------------------------------------------------------------------------
  // Keyboard navigation
  // -------------------------------------------------------------------------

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
        if (visibleSuggestions.length === 0) return;
        event.preventDefault();
        setOpen(true);

        setActiveIndex((previous) => {
          if (event.key === 'ArrowDown') {
            return previous < 0 || previous >= visibleSuggestions.length - 1 ? 0 : previous + 1;
          }
          return previous <= 0 ? visibleSuggestions.length - 1 : previous - 1;
        });
        return;
      }

      if (event.key === 'Enter' && open && activeIndex >= 0) {
        const suggestion = visibleSuggestions[activeIndex];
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
    [activeIndex, visibleSuggestions, handleSelect, open]
  );

  const handleFocus = useCallback(() => {
    if (!disabled) setOpen(true);
  }, [disabled]);

  const handleBlur = useCallback(
    (event: FocusEvent<HTMLInputElement>) => {
      // Defer closing for keyboard/Tab path; pointerdown on portal keeps it open
      window.setTimeout(() => {
        if (panelRef.current?.contains(document.activeElement)) return;
        setOpen(false);
        setActiveIndex(-1);
      }, 120);
      onBlur?.(event);
    },
    [onBlur]
  );

  const handleInputChange = useCallback(
    (event: ChangeEvent<HTMLInputElement>) => {
      onChange(event.target.value);
      setOpen(true);
    },
    [onChange]
  );

  const activeOptionId = open && activeIndex >= 0 ? `${id || listId}-option-${activeIndex}` : undefined;

  // -------------------------------------------------------------------------
  // Input + control-shell classes
  // -------------------------------------------------------------------------

  const hasValue = value.trim().length > 0;
  const rightPadding =
    hasValue && hasMic ? 'pr-16' : hasMic || hasValue ? 'pr-10' : 'pr-3';

  const inputClasses = [
    'block h-full w-full min-w-0 border-0 bg-transparent pl-8 text-[14px] font-medium text-slate-900',
    rightPadding,
    'placeholder:text-[12px] placeholder:font-normal placeholder:text-slate-400',
    'outline-none focus:outline-none focus:ring-0',
    disabled ? 'cursor-not-allowed text-slate-400' : '',
  ].join(' ');

  const shellClasses = [
    'relative flex h-11 w-full items-center rounded-xl border transition-all duration-200',
    error
      ? 'border-rose-300 bg-rose-50/40 focus-within:border-rose-400 focus-within:bg-white focus-within:ring-2 focus-within:ring-rose-500/20'
      : 'border-slate-200/90 bg-slate-50 focus-within:border-amber-500 focus-within:bg-white focus-within:ring-2 focus-within:ring-amber-500/20',
    disabled ? 'cursor-not-allowed opacity-60' : 'hover:border-slate-300',
  ].join(' ');

  const accentIconClass =
    accent === 'drop'
      ? 'bg-rose-50 text-rose-600'
      : accent === 'pickup'
        ? 'bg-emerald-50 text-emerald-600'
        : 'bg-slate-100 text-slate-500';

  const panelPortalTarget = portalToCard ? panelPortalTargetRef?.current ?? null : null;

  // -------------------------------------------------------------------------
  // Suggestion rows — one compact, scannable line each
  // -------------------------------------------------------------------------

  const renderSuggestionRow = (suggestion: Suggestion, index: number) => {
    const isActive = index === activeIndex;
    const isHub = suggestion.type === 'hub';

    const title = isHub
      ? stripCitySuffix(suggestion.title, suggestion.city)
      : suggestion.mainText || suggestion.title;

    const subtitle = isHub
      ? [suggestion.category, `${suggestion.city}, ${suggestion.state}`]
          .filter(Boolean)
          .join(' · ')
      : suggestion.secondaryText || 'Google Maps';

    const pill = isHub ? suggestion.distanceTag : 'GOOGLE';

    return (
      <li
        key={suggestion.id}
        id={`${id || listId}-option-${index}`}
        role="option"
        aria-selected={isActive}
        data-suggestion-index={index}
        className="min-w-0"
      >
        <button
          type="button"
          tabIndex={-1}
          onMouseDown={(event) => event.preventDefault()}
          onMouseEnter={() => setActiveIndex(index)}
          onClick={() => void handleSelect(suggestion)}
          className={`flex w-full items-center justify-between gap-3 px-4 py-3 text-left cursor-pointer transition-colors ${
            isActive ? 'bg-amber-50' : 'hover:bg-amber-50/70'
          }`}
        >
          <span className="flex min-w-0 flex-1 items-center gap-3">
            <span
              className={`flex h-[34px] w-[34px] shrink-0 items-center justify-center rounded-xl ${accentIconClass}`}
              aria-hidden="true"
            >
              <MapPin className="h-4 w-4" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[14px] font-semibold text-slate-900">
                {title}
              </span>
              <span className="mt-0.5 block truncate text-xs text-slate-500">
                {subtitle}
              </span>
            </span>
          </span>
          <span className="shrink-0 whitespace-nowrap rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-semibold text-slate-600">
            {pill}
          </span>
        </button>
      </li>
    );
  };

  // -------------------------------------------------------------------------
  // Dropdown panel
  //   • On the Home hero the panel is portalled into the white booking card,
  //     so it anchors to the card's left edge, breaks out of the narrow field
  //     track, and is never clipped by the hero's decorations.
  //   • Other pages keep the familiar in-field popover.
  // -------------------------------------------------------------------------

  const panelNode = panelVisible ? (
    <div
      ref={panelRef}
      data-location-search-panel={id}
      className={`absolute top-full z-[100] animate-fade-in overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-[0_20px_45px_rgba(15,23,42,0.18)] ${
        panelPortalTarget
          ? 'left-0 mt-2.5 w-[calc(100vw-2rem)] max-w-[92vw] sm:w-[500px] sm:min-w-[400px]'
          : 'left-0 right-0 mt-2.5 w-full'
      }`}
    >
      <div className="flex items-center justify-between gap-2 border-b border-slate-100 bg-slate-50/70 px-4 py-2.5">
        <span className="flex min-w-0 items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.16em] text-slate-500">
          <MapPin
            className={`h-3 w-3 shrink-0 ${
              accent === 'drop'
                ? 'text-rose-500'
                : accent === 'pickup'
                  ? 'text-emerald-500'
                  : 'text-slate-400'
            }`}
            aria-hidden="true"
          />
          <span className="truncate">{label} suggestions</span>
        </span>
        <span className="shrink-0 text-[10px] font-semibold text-slate-400">
          {visibleSuggestions.length > 0
            ? `${visibleSuggestions.length} results`
            : 'Search'}
        </span>
      </div>

      <ul
        id={listId}
        role="listbox"
        aria-label={`${label} location suggestions`}
        className="max-h-[300px] divide-y divide-slate-100 overflow-y-auto"
      >
        {visibleSuggestions.map(renderSuggestionRow)}

        {googleLoading && (
          <li className="flex items-center gap-2 px-4 py-3 text-xs text-slate-500" role="status">
            <Loader2 className="h-4 w-4 shrink-0 animate-spin text-amber-500" aria-hidden="true" />
            <span className="min-w-0 flex-1 truncate">Searching across India…</span>
          </li>
        )}

        {!googleLoading && googleError && (
          <li className="flex items-center gap-2 px-4 py-3 text-xs text-slate-500">
            <Search className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
            <span className="min-w-0 flex-1 truncate">
              Live maps paused — Bihar hubs above still work instantly.
            </span>
          </li>
        )}

        {!googleLoading && !googleError && visibleSuggestions.length === 0 && (
          <li className="flex items-center gap-2 px-4 py-3" role="status">
            <Search className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-semibold text-slate-700">
                No matching locations
              </span>
              <span className="mt-0.5 block truncate text-xs text-slate-500">
                Try a different city, locality or landmark.
              </span>
            </span>
          </li>
        )}
      </ul>
    </div>
  ) : null;

  const panel =
    panelNode && panelPortalTarget ? createPortal(panelNode, panelPortalTarget) : panelNode;

  // -------------------------------------------------------------------------
  // Render
  // -------------------------------------------------------------------------

  return (
    <div ref={containerRef} className="relative w-full">
      <div className={shellClasses}>
        <MapPin
          className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
          aria-hidden="true"
        />

        <input
          id={id}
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
          required={required}
          disabled={disabled}
          placeholder={placeholder}
          title={value || undefined}
          value={value}
          data-btb-location-input="true"
          data-has-value={hasValue ? 'true' : 'false'}
          data-has-mic={hasMic ? 'true' : 'false'}
          onChange={handleInputChange}
          onFocus={handleFocus}
          onBlur={handleBlur}
          onKeyDown={handleKeyDown}
          className={inputClasses}
        />

        {(hasMic || hasValue) && (
          <div className="absolute right-2.5 top-1/2 flex -translate-y-1/2 items-center gap-1">
            {micSlot}
            {hasValue && (
              <button
                type="button"
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => {
                  onChange('');
                  setOpen(false);
                  setActiveIndex(-1);
                  setAnnouncement('Location cleared');
                  inputNodeRef.current?.focus();
                }}
                className="btb-compact-action flex h-6 w-6 items-center justify-center rounded-full text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500/40"
                aria-label="Clear location"
                title="Clear location"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}
          </div>
        )}
      </div>

      {statusSlot}

      <span className="sr-only" role="status" aria-live="polite">
        {announcement}
      </span>

      {panel}
    </div>
  );
}