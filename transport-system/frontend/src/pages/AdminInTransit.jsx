/**
 * AdminInTransit.jsx
 * ---------------------------------------------------------------------------
 * VEHICLES IN TRANSIT — the live fleet monitor at /admin/trips/in-transit.
 *
 * DATA SOURCE
 *   GET /api/admin/trips/in-transit returns the real DISPATCHED + IN_TRANSIT
 *   trips, fleet summary, routes, urgency-sorted attention queue and map
 *   coordinates. Nothing on this page is synthesised: an empty fleet renders
 *   an honest empty state, missing relations render an em dash, and telemetry
 *   without recent GPS pings renders the honest waiting overlay.
 *
 * ROUTING
 *   Row actions, map markers and attention tiles open the existing trip transit
 *   flow at /admin/trips/:id/transit. "+ Create trip" opens /admin/orders/create.
 */

import {
  Fragment,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  CalendarDays,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Download,
  Loader2,
  MapPin,
  MapPinOff,
  Phone,
  Plus,
  Route as RouteIcon,
  Search,
  ShieldCheck,
  Truck,
  X,
} from 'lucide-react';
import { GoogleMap, MarkerF, PolylineF } from '@react-google-maps/api';

import { adminAPI } from '../services/api';
import AdminShell from '../components/admin-premium/layout/AdminShell';
import { DEFAULT_NAV_ITEMS } from '../components/admin-premium/layout/AdminSidebar';
import {
  hasGoogleMapsApiKey,
  useGoogleMapsApi,
} from '../services/googleMapsLoader';
import {
  EM_DASH,
  buildInTransitCsv,
  buildMonitorQueryParams,
  formatDateKey,
  formatDateTimeParts,
  formatDistance,
  inTransitStatusLabel,
  normalizePhoneHref,
  relativeDeliveryHint,
  sanitizeMonitorPayload,
  tripTransitPath,
} from '../utils/inTransitMonitor';

const PAGE_SIZE = 10;

const CANVAS_CLASS = 'bg-[#EEF2F6]';
const CARD_CLASS =
  'rounded-2xl border border-slate-200/80 bg-white shadow-[0_2px_10px_-3px_rgba(15,23,42,0.07)]';

const CARD_HEADER_REPORT =
  'inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-1 text-[11px] font-semibold tabular-nums';
const REPORTING_BADGE = `${CARD_HEADER_REPORT} border-emerald-200/80 bg-emerald-50 text-emerald-700`;
const REPORTING_BADGE_IDLE = `${CARD_HEADER_REPORT} border-slate-200 bg-slate-50 text-slate-600`;
const UNAVAILABLE_BADGE = `${CARD_HEADER_REPORT} border-slate-200 bg-slate-50 text-slate-600`;

const STATUS_META = {
  IN_TRANSIT: {
    label: 'In Transit',
    dot: 'bg-[#4F46E5]',
    pill: 'bg-[#EEF2FF] text-[#4338CA] ring-[#C7D2FE]',
    mapColor: '#4F46E5',
    tileBorder: 'border-[#C7D2FE]/80',
    tileBg: 'bg-[#F5F7FF]',
    bar: 'bg-[#4F46E5]',
    text: 'text-[#4338CA]',
    chevron: 'text-[#818CF8]',
  },
  DELAYED: {
    label: 'Delayed',
    dot: 'bg-rose-500',
    pill: 'bg-rose-50 text-rose-700 ring-rose-200',
    mapColor: '#E5484D',
    tileBorder: 'border-rose-200/80',
    tileBg: 'bg-rose-50/60',
    bar: 'bg-rose-500',
    text: 'text-rose-700',
    chevron: 'text-rose-400',
  },
  ARRIVAL_DUE_SOON: {
    label: 'Arriving Soon',
    dot: 'bg-amber-500',
    pill: 'bg-amber-50 text-amber-800 ring-amber-200',
    mapColor: '#D98900',
    tileBorder: 'border-amber-200/80',
    tileBg: 'bg-amber-50/60',
    bar: 'bg-amber-500',
    text: 'text-amber-800',
    chevron: 'text-amber-400',
  },
};

function getStatusMeta(status) {
  return STATUS_META[status] || STATUS_META.IN_TRANSIT;
}

const KPI_TONES = {
  indigo: {
    stripe: 'bg-gradient-to-r from-[#4F46E5] via-[#6366F1] to-[#A5B4FC]',
    iconBox:
      'bg-[#EEF2FF] text-[#4F46E5] ring-1 ring-inset ring-[#E0E7FF]',
    ring: 'ring-[#4F46E5]/25',
  },
  emerald: {
    stripe: 'bg-gradient-to-r from-emerald-500 via-emerald-400 to-teal-300',
    iconBox:
      'bg-emerald-50 text-emerald-600 ring-1 ring-inset ring-emerald-200/70',
    ring: 'ring-emerald-500/25',
  },
  rose: {
    stripe: 'bg-gradient-to-r from-rose-500 via-rose-400 to-rose-300',
    iconBox: 'bg-rose-50 text-rose-600 ring-1 ring-inset ring-rose-200/70',
    ring: 'ring-rose-500/25',
  },
  sky: {
    stripe: 'bg-gradient-to-r from-sky-500 via-sky-400 to-cyan-300',
    iconBox: 'bg-sky-50 text-sky-600 ring-1 ring-inset ring-sky-200/70',
    ring: 'ring-sky-500/25',
  },
};

const TABS = [
  { key: 'all', label: 'All' },
  { key: 'in_transit', label: 'In Transit' },
  { key: 'expected_today', label: 'Expected Today' },
  { key: 'delayed', label: 'Delayed' },
];

const VALID_STATUSES = new Set(['all', 'in_transit', 'expected_today', 'delayed']);
const VALID_LOCATIONS = new Set(['all', 'live', 'unavailable']);

const DEFAULT_MAP_CENTER = { lat: 25.6, lng: 85.1 };
const DEFAULT_MAP_ZOOM = 7;

const MAP_STYLES = [
  { elementType: 'geometry', stylers: [{ color: '#eef2f6' }] },
  { elementType: 'labels.text.fill', stylers: [{ color: '#64748b' }] },
  { elementType: 'labels.text.stroke', stylers: [{ color: '#f8fafc' }] },
  { featureType: 'poi', elementType: 'geometry', stylers: [{ color: '#e2e8f0' }] },
  { featureType: 'poi', elementType: 'labels.icon', stylers: [{ visibility: 'off' }] },
  { featureType: 'road', elementType: 'geometry', stylers: [{ color: '#ffffff' }] },
  { featureType: 'road', elementType: 'geometry.stroke', stylers: [{ color: '#e2e8f0' }] },
  { featureType: 'road.highway', elementType: 'geometry', stylers: [{ color: '#ffffff' }] },
  { featureType: 'transit', stylers: [{ visibility: 'off' }] },
  { featureType: 'water', elementType: 'geometry', stylers: [{ color: '#dbeafe' }] },
  { featureType: 'administrative', elementType: 'geometry.stroke', stylers: [{ color: '#cbd5e1' }] },
];

function makePinDataUri(fill) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="34" height="42" viewBox="0 0 34 42">
    <filter id="s" x="-40%" y="-40%" width="180%" height="180%">
      <feDropShadow dx="0" dy="2" stdDeviation="2" flood-color="#0f172a" flood-opacity="0.35"/>
    </filter>
    <path filter="url(#s)" d="M17 1C8.2 1 1 8.2 1 17c0 11.2 14.2 22.7 15.1 23.5a1.4 1.4 0 0 0 1.8 0C18.8 39.7 33 28.2 33 17 33 8.2 25.8 1 17 1Z" fill="${fill}" stroke="#ffffff" stroke-width="2.4"/>
    <circle cx="17" cy="17" r="7.5" fill="#ffffff"/>
    <path d="M13 17h8M17 13v8" stroke="${fill}" stroke-width="2.2" stroke-linecap="round"/>
  </svg>`;
  return `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`;
}

function makeSmallDotDataUri(fill) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 18 18">
    <circle cx="9" cy="9" r="7" fill="${fill}" stroke="#ffffff" stroke-width="2"/>
  </svg>`;
  return `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`;
}

const ORIGIN_DOT_ICON = makeSmallDotDataUri('#16A36A');
const DESTINATION_DOT_ICON = makeSmallDotDataUri('#0F172A');
const VEHICLE_PIN_ICONS = {
  IN_TRANSIT: makePinDataUri('#4F46E5'),
  DELAYED: makePinDataUri('#E5484D'),
  ARRIVAL_DUE_SOON: makePinDataUri('#D98900'),
};

function isValidPoint(lat, lng) {
  return (
    typeof lat === 'number' &&
    Number.isFinite(lat) &&
    lat >= -90 &&
    lat <= 90 &&
    typeof lng === 'number' &&
    Number.isFinite(lng) &&
    lng >= -180 &&
    lng <= 180
  );
}

function collectMapPoints(mapTrips) {
  const points = [];
  for (const trip of Array.isArray(mapTrips) ? mapTrips : []) {
    if (!trip) continue;
    if (isValidPoint(trip.lastLocationLat, trip.lastLocationLng)) {
      points.push({ lat: trip.lastLocationLat, lng: trip.lastLocationLng });
    }
    if (isValidPoint(trip.originLat, trip.originLng)) {
      points.push({ lat: trip.originLat, lng: trip.originLng });
    }
    if (isValidPoint(trip.destinationLat, trip.destinationLng)) {
      points.push({ lat: trip.destinationLat, lng: trip.destinationLng });
    }
  }
  return points;
}

function fitMapToPoints(map, mapTrips) {
  if (!map || typeof window === 'undefined' || !window.google?.maps) return;
  const points = collectMapPoints(mapTrips);
  if (!points.length) return;
  try {
    if (points.length === 1) {
      map.setCenter(points[0]);
      map.setZoom(8);
      return;
    }
    const bounds = new window.google.maps.LatLngBounds();
    points.forEach((point) => bounds.extend(point));
    map.fitBounds(bounds, 56);
  } catch {
    // Google Maps may not have finished initialising; keep the default view.
  }
}

function StatusPill({ status }) {
  const meta = getStatusMeta(status);
  return (
    <span
      className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-[10.5px] font-bold leading-none ring-1 ring-inset ${meta.pill}`}
    >
      <span
        className={`h-1.5 w-1.5 shrink-0 rounded-full ${meta.dot}`}
        aria-hidden="true"
      />
      {meta.label}
    </span>
  );
}

function InTransitHero({ exporting, loading, onExport }) {
  return (
    <section
      aria-labelledby="in-transit-title"
      className="relative w-full overflow-hidden bg-gradient-to-r from-slate-900 via-[#0F172A] to-indigo-950"
    >
      <div
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top_right,rgba(99,102,241,0.28),transparent_55%)]"
        aria-hidden="true"
      />
      <div
        className="pointer-events-none absolute -left-24 top-1/2 h-64 w-64 -translate-y-1/2 rounded-full bg-sky-500/10 blur-3xl"
        aria-hidden="true"
      />
      <div
        className="pointer-events-none absolute inset-x-0 bottom-0 h-px bg-gradient-to-r from-transparent via-white/15 to-transparent"
        aria-hidden="true"
      />

      <div className="relative mx-auto flex w-full max-w-[1680px] flex-col gap-5 px-4 pb-6 pt-5 sm:px-6 lg:flex-row lg:items-end lg:justify-between lg:px-8">
        <div className="min-w-0">
          <nav
            aria-label="Breadcrumb"
            className="flex flex-wrap items-center gap-1.5 text-[12px] font-medium text-slate-400"
          >
            <span>Operations</span>
            <ChevronRight
              className="h-3.5 w-3.5 text-slate-600"
              aria-hidden="true"
            />
            <span>Trips</span>
            <ChevronRight
              className="h-3.5 w-3.5 text-slate-600"
              aria-hidden="true"
            />
            <span className="font-semibold text-amber-400">In transit</span>
          </nav>

          <div className="mt-2 flex flex-wrap items-center gap-3">
            <h1
              id="in-transit-title"
              className="text-2xl font-extrabold leading-none tracking-[-0.035em] text-white sm:text-3xl"
            >
              Vehicles in transit
            </h1>
            <span className="inline-flex h-7 items-center gap-2 whitespace-nowrap rounded-full border border-emerald-400/25 bg-emerald-400/10 px-3 text-[10.5px] font-bold uppercase tracking-[0.12em] text-emerald-300 backdrop-blur-sm">
              <span className="relative flex h-2 w-2" aria-hidden="true">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-70" />
                <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-400" />
              </span>
              Live Tracking
            </span>
          </div>

          <p className="mt-2 max-w-[640px] text-[13.5px] leading-relaxed text-slate-300 sm:text-[14.5px]">
            Monitor active trips, current vehicles, drivers, and expected arrivals.
          </p>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={onExport}
            disabled={exporting || loading}
            className="inline-flex h-10 items-center gap-2 whitespace-nowrap rounded-xl border border-white/15 bg-white/10 px-4 text-[13px] font-semibold text-white shadow-[0_1px_2px_rgba(0,0,0,0.2)] backdrop-blur-md transition-all duration-150 hover:-translate-y-0.5 hover:border-white/25 hover:bg-white/15 focus:outline-none focus-visible:ring-2 focus-visible:ring-white/40 disabled:cursor-not-allowed disabled:opacity-60 disabled:hover:translate-y-0"
          >
            {exporting ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <Download className="h-4 w-4" aria-hidden="true" />
            )}
            {exporting ? 'Exporting…' : 'Export list'}
          </button>
          <Link
            to="/admin/orders/create"
            className="inline-flex h-10 items-center gap-2 whitespace-nowrap rounded-xl bg-amber-400 px-4 text-[13px] font-semibold text-slate-950 shadow-md shadow-amber-500/20 transition-all duration-150 hover:-translate-y-0.5 hover:bg-amber-300 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-300 focus-visible:ring-offset-2 focus-visible:ring-offset-slate-900"
          >
            <Plus className="h-4 w-4" strokeWidth={2.4} aria-hidden="true" />
            Create trip
          </Link>
        </div>
      </div>
    </section>
  );
}

function KpiCard({
  label,
  value,
  hint,
  icon: Icon,
  toneName,
  active,
  alert = false,
  onClick,
}) {
  const tone = KPI_TONES[toneName] || KPI_TONES.indigo;
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={[
        'group relative flex w-full flex-col overflow-hidden rounded-2xl border p-5 text-left shadow-[0_2px_10px_-3px_rgba(15,23,42,0.07)] transition-all duration-200 ease-out hover:-translate-y-1 hover:shadow-[0_16px_30px_-14px_rgba(15,23,42,0.22)] focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2',
        alert
          ? 'border-rose-200/90 bg-gradient-to-br from-white via-white to-rose-50/80'
          : 'border-slate-200/80 bg-white',
        active ? `ring-2 ring-offset-2 ring-offset-[#EEF2F6] ${tone.ring}` : '',
      ].join(' ')}
    >
      <span
        className={`absolute inset-x-0 top-0 h-4 ${tone.stripe}`}
        aria-hidden="true"
      />
      {alert ? (
        <span
          className="absolute right-4 top-4 flex h-2.5 w-2.5"
          aria-hidden="true"
        >
          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-rose-400 opacity-70" />
          <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-rose-500" />
        </span>
      ) : null}

      <div className="flex items-center gap-3">
        <span
          className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${tone.iconBox}`}
        >
          <Icon className="h-[18px] w-[18px]" strokeWidth={2} aria-hidden="true" />
        </span>
        <span className="min-w-0 truncate text-[12px] font-semibold text-slate-600">
          {label}
        </span>
      </div>

      <div className="mt-4 flex items-end justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[30px] font-extrabold leading-none tracking-[-0.04em] text-slate-900 tabular-nums">
            {Number(value || 0).toLocaleString('en-IN')}
          </p>
          <p className="mt-1.5 truncate text-[11.5px] font-medium text-slate-500">
            {hint}
          </p>
        </div>
        <ChevronRight
          className="h-4 w-4 shrink-0 text-slate-300 transition-transform duration-150 group-hover:translate-x-0.5 group-hover:text-slate-500"
          aria-hidden="true"
        />
      </div>
    </button>
  );
}

function PageToast({ toast, onDismiss }) {
  if (!toast) return null;
  const isError = toast.tone === 'error';
  return (
    <div
      role="status"
      aria-live="polite"
      className={`fixed bottom-5 right-5 z-[100] flex max-w-[min(360px,calc(100vw-2.5rem))] items-start gap-2.5 rounded-xl border bg-white px-3.5 py-3 text-[12.5px] font-semibold shadow-[0_16px_40px_-12px_rgba(15,23,42,0.35)] ${
        isError
          ? 'border-rose-200 text-rose-800'
          : 'border-emerald-200 text-slate-800'
      }`}
    >
      {isError ? (
        <AlertTriangle
          className="mt-0.5 h-4 w-4 shrink-0 text-rose-500"
          aria-hidden="true"
        />
      ) : (
        <CheckCircle2
          className="mt-0.5 h-4 w-4 shrink-0 text-emerald-500"
          aria-hidden="true"
        />
      )}
      <span className="min-w-0 flex-1 leading-snug">{toast.message}</span>
      <button
        type="button"
        onClick={onDismiss}
        aria-label="Dismiss notification"
        className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-600"
      >
        <X className="h-3.5 w-3.5" aria-hidden="true" />
      </button>
    </div>
  );
}

function InTransitSkeleton() {
  return (
    <div
      className="mx-auto w-full max-w-[1680px] space-y-5 px-4 pb-10 pt-5 sm:px-6 lg:px-8"
      aria-busy="true"
      aria-label="Loading vehicles in transit"
    >
      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
        {[0, 1, 2, 3].map((index) => (
          <div
            key={index}
            className={`${CARD_CLASS} relative overflow-hidden p-5`}
          >
            <div className="h-1 w-full bg-slate-100" />
            <div className="flex items-center gap-3">
              <div className="h-10 w-10 rounded-xl bt-skeleton" />
              <div className="h-3 w-28 rounded bt-skeleton" />
            </div>
            <div className="mt-5 h-8 w-20 rounded-lg bt-skeleton" />
            <div className="mt-2.5 h-3 w-32 rounded bt-skeleton" />
          </div>
        ))}
      </div>

      <div className={`${CARD_CLASS} overflow-hidden`}>
        <div className="border-b border-slate-100 px-5 pb-4 pt-5 sm:px-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="h-4 w-36 rounded bt-skeleton" />
            <div className="h-9 w-72 max-w-full rounded-xl bt-skeleton" />
          </div>
          <div className="mt-4 flex flex-wrap gap-2.5">
            <div className="h-10 min-w-[220px] flex-1 rounded-xl bt-skeleton" />
            <div className="h-10 w-[190px] rounded-xl bt-skeleton" />
            <div className="h-10 w-[170px] rounded-xl bt-skeleton" />
          </div>
        </div>
        <div className="divide-y divide-slate-100">
          {[0, 1, 2, 3, 4].map((row) => (
            <div
              key={row}
              className="grid grid-cols-1 gap-3 px-5 py-4 sm:grid-cols-4 sm:px-6"
            >
              <div>
                <div className="h-3.5 w-32 rounded bt-skeleton" />
                <div className="mt-2 h-3 w-24 rounded bt-skeleton" />
              </div>
              <div>
                <div className="h-3.5 w-28 rounded bt-skeleton" />
                <div className="mt-2 h-3 w-16 rounded bt-skeleton" />
              </div>
              <div>
                <div className="h-5 w-24 rounded bt-skeleton" />
                <div className="mt-2 h-3 w-28 rounded bt-skeleton" />
              </div>
              <div>
                <div className="h-3.5 w-24 rounded bt-skeleton" />
                <div className="mt-2 h-3 w-20 rounded bt-skeleton" />
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className={`${CARD_CLASS} h-[480px] p-5 sm:p-6 lg:col-span-8`}>
          <div className="h-4 w-36 rounded bt-skeleton" />
          <div className="mt-2 h-3 w-64 max-w-full rounded bt-skeleton" />
          <div className="mt-4 h-[360px] w-full rounded-xl bt-skeleton" />
        </div>
        <div className={`${CARD_CLASS} h-[480px] p-5 sm:p-6 lg:col-span-4`}>
          <div className="h-4 w-36 rounded bt-skeleton" />
          <div className="mt-2 h-3 w-56 max-w-full rounded bt-skeleton" />
          <div className="mt-5 space-y-2.5">
            {[0, 1, 2].map((index) => (
              <div
                key={index}
                className="h-[92px] w-full rounded-xl bt-skeleton"
              />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

function ErrorCard({ message, loading, onRetry }) {
  return (
    <div className="mx-auto w-full max-w-[1680px] px-4 pb-10 pt-5 sm:px-6 lg:px-8">
      <div
        className={`${CARD_CLASS} flex flex-col items-center justify-center px-6 py-14 text-center`}
      >
        <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-rose-50 text-rose-600 ring-1 ring-inset ring-rose-200/70">
          <AlertTriangle className="h-7 w-7" aria-hidden="true" />
        </span>
        <h2 className="mt-3 text-[16px] font-bold text-slate-900">
          Could not load in-transit fleet
        </h2>
        <p className="mt-1 max-w-[420px] text-[12.5px] leading-relaxed text-slate-500">
          {message || 'The fleet monitor could not reach the server.'}
        </p>
        <button
          type="button"
          onClick={onRetry}
          disabled={loading}
          className="mt-4 inline-flex h-9 items-center gap-2 whitespace-nowrap rounded-xl border border-slate-200 bg-white px-3.5 text-[12.5px] font-semibold text-slate-700 transition-all duration-150 hover:-translate-y-0.5 hover:border-slate-300 hover:bg-slate-50 hover:shadow-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5]/30 disabled:cursor-not-allowed disabled:opacity-60"
        >
          <Loader2
            className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : 'hidden'}`}
            aria-hidden="true"
          />
          Retry
        </button>
      </div>
    </div>
  );
}

function FleetMapHeader({ summary }) {
  const reporting = Number(summary?.liveLocationCount) || 0;
  const unavailable = Number(summary?.unavailableLocationCount) || 0;

  return (
    <div className="flex flex-col gap-3 px-5 pb-4 pt-5 sm:flex-row sm:items-start sm:justify-between sm:px-6">
      <div className="min-w-0">
        <h2
          id="live-fleet-map-title"
          className="text-[16px] font-bold tracking-[-0.01em] text-slate-900"
        >
          Live fleet map
        </h2>
        <p className="mt-0.5 text-[12px] leading-relaxed text-slate-500">
          Real GPS positions and origin–destination corridors for the filtered fleet.
        </p>
      </div>
      <div className="flex shrink-0 flex-wrap items-center gap-2">
        <span className={reporting > 0 ? REPORTING_BADGE : REPORTING_BADGE_IDLE}>
          <span
            className={`h-1.5 w-1.5 rounded-full ${
              reporting > 0 ? 'bg-emerald-500' : 'bg-slate-400'
            }`}
            aria-hidden="true"
          />
          {reporting} reporting
        </span>
        <span className={UNAVAILABLE_BADGE}>
          <span
            className="h-1.5 w-1.5 rounded-full bg-slate-400"
            aria-hidden="true"
          />
          {unavailable} unavailable
        </span>
      </div>
    </div>
  );
}

/**
 * Honest telemetry overlay. Used whenever there are no real coordinates yet,
 * Google Maps is not configured, or the Maps script could not be loaded.
 */
function MapFallback({
  unavailable,
  activeCount,
  corridorTrips,
  mapsUnavailable,
  hasCoordinates = false,
}) {
  const corridors = Array.isArray(corridorTrips) ? corridorTrips : [];
  const showMapUnavailable = mapsUnavailable && hasCoordinates;
  const fallbackTitle = showMapUnavailable
    ? 'Map preview unavailable'
    : 'No live GPS positions yet';
  return (
    <div className="relative flex h-full w-full flex-col items-center justify-center overflow-hidden bg-[#0B1526] px-5 py-6 text-center">
      <div
        className="pointer-events-none absolute inset-0 opacity-[0.16]"
        style={{
          backgroundImage:
            'radial-gradient(circle at 22% 28%, rgba(56,189,248,0.55), transparent 40%), radial-gradient(circle at 78% 70%, rgba(99,102,241,0.5), transparent 44%)',
        }}
        aria-hidden="true"
      />
      <div
        className="pointer-events-none absolute inset-0 opacity-40"
        style={{
          backgroundImage:
            'linear-gradient(rgba(148,163,184,0.14) 1px, transparent 1px), linear-gradient(90deg, rgba(148,163,184,0.14) 1px, transparent 1px)',
          backgroundSize: '44px 44px',
        }}
        aria-hidden="true"
      />

      <div className="relative z-10 flex max-w-[440px] flex-col items-center">
        <span className="flex h-14 w-14 items-center justify-center rounded-2xl border border-sky-400/20 bg-sky-400/10 text-sky-300">
          <MapPinOff className="h-7 w-7" aria-hidden="true" />
        </span>
        <p className="mt-3.5 text-[15px] font-bold text-white">
          {fallbackTitle}
        </p>
        {showMapUnavailable ? (
          <p className="mt-1.5 max-w-[360px] text-[12.5px] leading-relaxed text-slate-300">
            Live coordinates are available, but Google Maps could not be loaded
            in this environment. Route corridors are listed below.
          </p>
        ) : (
          <p className="mt-1.5 text-[12.5px] leading-relaxed text-slate-300">
            Awaiting live GPS pings — {unavailable} active vehicle
            {unavailable === 1 ? '' : 's'} without recent coordinates.
          </p>
        )}
        {activeCount === 0 ? (
          <p className="mt-1 text-[11.5px] text-slate-400">
            No active vehicles are currently in transit.
          </p>
        ) : mapsUnavailable && !hasCoordinates ? (
          <p className="mt-1 max-w-[360px] text-[11.5px] leading-relaxed text-slate-400">
            Google Maps is not available in this environment, so the honest
            telemetry state is shown instead.
          </p>
        ) : null}

        {corridors.length > 0 ? (
          <div className="mt-4 flex max-w-full flex-wrap items-center justify-center gap-1.5">
            {corridors.slice(0, 4).map((trip, index) => {
              const path = tripTransitPath(trip.id);
              const label = `${
                trip.tripNumber || trip.vehicleNumber || 'Trip'
              } · ${trip.origin || EM_DASH} → ${trip.destination || EM_DASH}`;
              if (!path) {
                return (
                  <span
                    key={`corridor-${index}`}
                    className="max-w-full truncate rounded-full border border-white/10 bg-white/5 px-2.5 py-1 text-[10.5px] font-medium text-slate-300"
                  >
                    {label}
                  </span>
                );
              }
              return (
                <Link
                  key={`corridor-${index}`}
                  to={path}
                  title={label}
                  className="max-w-full truncate rounded-full border border-white/10 bg-white/5 px-2.5 py-1 text-[10.5px] font-medium text-slate-200 transition-colors hover:border-sky-300/40 hover:bg-sky-400/10 hover:text-white"
                >
                  {label}
                </Link>
              );
            })}
            {corridors.length > 4 ? (
              <span className="text-[10.5px] font-medium text-slate-400">
                +{corridors.length - 4} more
              </span>
            ) : null}
          </div>
        ) : null}
      </div>
    </div>
  );
}

/**
 * Fleet map panel. The Google Maps loader hook lives in the lazily mounted
 * child below so an empty fleet (or a fleet with no real coordinates) never
 * requests the external Maps script at all.
 */
function FleetMapPanel({ mapTrips, summary }) {
  const safeMapTrips = Array.isArray(mapTrips) ? mapTrips : [];
  const hasAnyCoordinates = useMemo(
    () => collectMapPoints(safeMapTrips).length > 0,
    [safeMapTrips]
  );

  if (hasAnyCoordinates && hasGoogleMapsApiKey) {
    return <GoogleFleetMapPanel mapTrips={safeMapTrips} summary={summary} />;
  }

  const unavailable = Number(summary?.unavailableLocationCount) || 0;
  const activeCount = Number(summary?.inTransitCount) || 0;
  const corridorTrips = safeMapTrips.filter(
    (trip) =>
      trip &&
      (trip.id || trip.tripNumber || trip.origin || trip.destination)
  );

  return (
    <section
      aria-labelledby="live-fleet-map-title"
      className={`${CARD_CLASS} flex flex-col overflow-hidden border-t-4 border-t-sky-500 lg:col-span-8`}
    >
      <FleetMapHeader summary={summary} />
      <div className="px-5 pb-5 sm:px-6 sm:pb-6">
        <div className="relative h-[340px] w-full overflow-hidden rounded-xl border border-slate-200 bg-slate-100 sm:h-[380px]">
          <MapFallback
            unavailable={unavailable}
            activeCount={activeCount}
            corridorTrips={corridorTrips}
            mapsUnavailable={!hasGoogleMapsApiKey}
            hasCoordinates={hasAnyCoordinates}
          />
        </div>
      </div>
    </section>
  );
}

function GoogleFleetMapPanel({ mapTrips, summary }) {
  const { isLoaded: mapsLoaded, hasApiKey: mapsHasApiKey, loadError: mapsLoadError } =
    useGoogleMapsApi();
  const navigate = useNavigate();
  const mapRef = useRef(null);
  const [mapReady, setMapReady] = useState(false);

  const safeMapTrips = Array.isArray(mapTrips) ? mapTrips : [];
  const points = useMemo(() => collectMapPoints(safeMapTrips), [safeMapTrips]);
  const hasAnyCoordinates = points.length > 0;

  const mapsRequested = mapsHasApiKey && !mapsLoadError;
  const mapState = !mapsRequested
    ? 'fallback'
    : !mapsLoaded
      ? 'loading'
      : hasAnyCoordinates
        ? 'ready'
        : 'fallback';

  const corridorTrips = useMemo(
    () =>
      safeMapTrips.filter(
        (trip) =>
          trip &&
          (trip.id || trip.tripNumber || trip.origin || trip.destination)
      ),
    [safeMapTrips]
  );

  const mappedTrips = useMemo(
    () => safeMapTrips.filter((trip) => trip && trip.hasCoordinates),
    [safeMapTrips]
  );

  const handleMapLoad = useCallback(
    (map) => {
      mapRef.current = map;
      setMapReady(true);
    },
    []
  );

  useEffect(() => {
    if (!mapReady || mapState !== 'ready') return;
    fitMapToPoints(mapRef.current, safeMapTrips);
  }, [mapReady, mapState, safeMapTrips]);

  const openTrip = useCallback(
    (id) => {
      const path = tripTransitPath(id);
      if (path) navigate(path);
    },
    [navigate]
  );

  const unavailable = Number(summary?.unavailableLocationCount) || 0;
  const activeCount = Number(summary?.inTransitCount) || 0;

  return (
    <section
      aria-labelledby="live-fleet-map-title"
      className={`${CARD_CLASS} flex flex-col overflow-hidden border-t-4 border-t-sky-500 lg:col-span-8`}
    >
      <FleetMapHeader summary={summary} />

      <div className="px-5 pb-5 sm:px-6 sm:pb-6">
        <div className="relative h-[340px] w-full overflow-hidden rounded-xl border border-slate-200 bg-slate-100 sm:h-[380px]">
          {mapState === 'loading' ? (
            <div className="flex h-full w-full flex-col items-center justify-center bg-slate-50">
              <Loader2
                className="h-6 w-6 animate-spin text-sky-500"
                aria-hidden="true"
              />
              <p className="mt-2 text-[12px] font-medium text-slate-500">
                Loading live map…
              </p>
            </div>
          ) : null}

          {mapState === 'ready' ? (
            <>
              <GoogleMap
                mapContainerStyle={{ width: '100%', height: '100%' }}
                center={DEFAULT_MAP_CENTER}
                zoom={DEFAULT_MAP_ZOOM}
                onLoad={handleMapLoad}
                options={{
                  styles: MAP_STYLES,
                  disableDefaultUI: true,
                  zoomControl: true,
                  zoomControlOptions: {
                    position:
                      typeof window !== 'undefined'
                        ? window.google?.maps?.ControlPosition?.RIGHT_BOTTOM
                        : undefined,
                  },
                  streetViewControl: false,
                  mapTypeControl: false,
                  fullscreenControl: false,
                  gestureHandling: 'cooperative',
                }}
              >
                {safeMapTrips.map((trip, index) => {
                  if (!trip) return null;
                  const meta = getStatusMeta(trip.computedStatus);
                  const hasCurrent = isValidPoint(
                    trip.lastLocationLat,
                    trip.lastLocationLng
                  );
                  const hasOrigin = isValidPoint(trip.originLat, trip.originLng);
                  const hasDestination = isValidPoint(
                    trip.destinationLat,
                    trip.destinationLng
                  );
                  if (!hasCurrent && !hasOrigin && !hasDestination) return null;

                  const tripPath = tripTransitPath(trip.id);
                  const handleClick = tripPath
                    ? () => openTrip(trip.id)
                    : undefined;

                  return (
                    <Fragment key={trip.id ?? `map-trip-${index}`}>
                      {hasOrigin && hasDestination ? (
                        <PolylineF
                          path={[
                            { lat: trip.originLat, lng: trip.originLng },
                            { lat: trip.destinationLat, lng: trip.destinationLng },
                          ]}
                          options={{
                            strokeColor: meta.mapColor,
                            strokeOpacity: 0.55,
                            strokeWeight: 2.6,
                            geodesic: true,
                          }}
                        />
                      ) : null}

                      {hasOrigin ? (
                        <MarkerF
                          position={{
                            lat: trip.originLat,
                            lng: trip.originLng,
                          }}
                          icon={ORIGIN_DOT_ICON}
                          title={`Origin: ${trip.origin || 'Pickup'} · ${
                            trip.tripNumber || 'Trip'
                          }`}
                          onClick={handleClick}
                          zIndex={2}
                        />
                      ) : null}

                      {hasDestination ? (
                        <MarkerF
                          position={{
                            lat: trip.destinationLat,
                            lng: trip.destinationLng,
                          }}
                          icon={DESTINATION_DOT_ICON}
                          title={`Destination: ${
                            trip.destination || 'Drop'
                          } · ${trip.tripNumber || 'Trip'}`}
                          onClick={handleClick}
                          zIndex={3}
                        />
                      ) : null}

                      {hasCurrent ? (
                        <MarkerF
                          position={{
                            lat: trip.lastLocationLat,
                            lng: trip.lastLocationLng,
                          }}
                          icon={
                            VEHICLE_PIN_ICONS[trip.computedStatus] ||
                            VEHICLE_PIN_ICONS.IN_TRANSIT
                          }
                          title={`${trip.tripNumber || `Trip ${trip.id ?? ''}`} · ${
                            trip.vehicleNumber || 'Vehicle'
                          } · ${meta.label}`}
                          onClick={handleClick}
                          zIndex={10}
                        />
                      ) : null}
                    </Fragment>
                  );
                })}
              </GoogleMap>

              <div className="pointer-events-none absolute left-3 top-3 z-10 flex flex-wrap items-center gap-2 rounded-xl border border-white/80 bg-white/90 px-2.5 py-1.5 text-[10.5px] font-semibold text-slate-600 shadow-sm backdrop-blur-sm">
                {Object.entries(STATUS_META).map(([key, meta]) => (
                  <span key={key} className="inline-flex items-center gap-1.5">
                    <span
                      className={`h-1.5 w-1.5 rounded-full ${meta.dot}`}
                      aria-hidden="true"
                    />
                    {meta.label}
                  </span>
                ))}
              </div>

              <div className="pointer-events-none absolute bottom-3 right-3 z-10 rounded-lg border border-slate-200/80 bg-white/90 px-2.5 py-1 text-[10.5px] font-medium text-slate-500 shadow-sm backdrop-blur-sm">
                Click a marker to open the trip
              </div>
            </>
          ) : null}

          {mapState === 'fallback' ? (
            <MapFallback
              unavailable={unavailable}
              activeCount={activeCount}
              corridorTrips={corridorTrips}
              mapsUnavailable={!mapsHasApiKey || Boolean(mapsLoadError)}
              hasCoordinates={hasAnyCoordinates}
            />
          ) : null}
        </div>

        {mapState === 'ready' && mappedTrips.length > 0 ? (
          <div className="mt-3 flex flex-wrap items-center gap-2">
            {mappedTrips.slice(0, 8).map((trip, index) => {
              const meta = getStatusMeta(trip.computedStatus);
              const path = tripTransitPath(trip.id);
              const content = (
                <>
                  <span
                    className={`h-1.5 w-1.5 shrink-0 rounded-full ${meta.dot}`}
                    aria-hidden="true"
                  />
                  <span className="font-mono text-[10.5px] font-bold text-slate-700">
                    {trip.tripNumber || `#${trip.id ?? index + 1}`}
                  </span>
                  <span className="max-w-[150px] truncate text-[10.5px] text-slate-500">
                    {trip.origin || EM_DASH} → {trip.destination || EM_DASH}
                  </span>
                </>
              );
              return path ? (
                <Link
                  key={trip.id ?? `mapped-${index}`}
                  to={path}
                  className="inline-flex max-w-full items-center gap-1.5 whitespace-nowrap rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 transition-all duration-150 hover:-translate-y-0.5 hover:border-indigo-200 hover:bg-white hover:shadow-sm"
                >
                  {content}
                </Link>
              ) : (
                <span
                  key={trip.id ?? `mapped-${index}`}
                  className="inline-flex max-w-full items-center gap-1.5 whitespace-nowrap rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1"
                >
                  {content}
                </span>
              );
            })}
            {mappedTrips.length > 8 ? (
              <span className="text-[10.5px] font-medium text-slate-400">
                +{mappedTrips.length - 8} more on map
              </span>
            ) : null}
          </div>
        ) : null}
      </div>
    </section>
  );
}

function NeedsAttentionPanel({ needsAttention, nowMs }) {
  const alerts = Array.isArray(needsAttention) ? needsAttention : [];

  return (
    <section
      aria-labelledby="needs-attention-title"
      className={`${CARD_CLASS} flex h-full flex-col overflow-hidden border-t-4 border-t-rose-500 lg:col-span-4`}
    >
      <div className="flex items-start justify-between gap-3 px-5 pb-4 pt-5 sm:px-6">
        <div className="min-w-0">
          <h2
            id="needs-attention-title"
            className="text-[16px] font-bold tracking-[-0.01em] text-slate-900"
          >
            Needs attention
          </h2>
          <p className="mt-0.5 text-[12px] leading-relaxed text-slate-500">
            Delayed and arriving-soon trips, ordered by urgency.
          </p>
        </div>
        {alerts.length > 0 ? (
          <span className="inline-flex h-6 min-w-6 shrink-0 items-center justify-center rounded-full bg-rose-50 px-2 text-[11px] font-bold text-rose-700 ring-1 ring-inset ring-rose-200 tabular-nums">
            {alerts.length}
          </span>
        ) : null}
      </div>

      {alerts.length === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center px-6 pb-10 pt-3 text-center">
          <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600 ring-1 ring-inset ring-emerald-200/70">
            <ShieldCheck className="h-7 w-7" aria-hidden="true" />
          </span>
          <p className="mt-3 text-[14px] font-bold text-slate-900">All clear</p>
          <p className="mt-1 max-w-[240px] text-[12px] leading-relaxed text-slate-500">
            No delayed or arriving-soon trips need attention right now.
          </p>
        </div>
      ) : (
        <div
          className="max-h-[420px] flex-1 space-y-2.5 overflow-y-auto px-5 pb-5 pr-4 sm:px-6 sm:pr-5"
          aria-label="Trips needing attention"
        >
          {alerts.map((trip, index) => {
            const meta = getStatusMeta(trip.computedStatus);
            const path = tripTransitPath(trip.id);
            const relative = relativeDeliveryHint(
              trip.expectedDeliveryAt,
              trip.computedStatus,
              nowMs
            );
            const expected = formatDateTimeParts(trip.expectedDeliveryAt, {
              dateOnly: trip.expectedDeliveryDateOnly,
            });

            const body = (
              <>
                <span
                  className={`absolute inset-y-2 left-0 w-1 rounded-r-full ${meta.bar}`}
                  aria-hidden="true"
                />
                <div className="flex items-start justify-between gap-2 pl-1.5">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-mono text-[11.5px] font-bold text-slate-900">
                        {trip.tripNumber || EM_DASH}
                      </span>
                      <StatusPill status={trip.computedStatus} />
                    </div>
                    <p
                      className="mt-1 truncate text-[12px] font-semibold text-slate-700"
                      title={trip.customerName || undefined}
                    >
                      {trip.customerName || EM_DASH}
                    </p>
                    <p
                      className="mt-0.5 truncate text-[11.5px] text-slate-500"
                      title={`${trip.origin || EM_DASH} → ${
                        trip.destination || EM_DASH
                      }`}
                    >
                      {trip.origin || EM_DASH} → {trip.destination || EM_DASH}
                      {trip.vehicleNumber ? ` · ${trip.vehicleNumber}` : ''}
                    </p>
                    <p
                      className={`mt-1.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] font-semibold ${meta.text}`}
                    >
                      {relative ? <span>{relative}</span> : null}
                      {expected.date !== EM_DASH ? (
                        <span className="font-medium text-slate-500 tabular-nums">
                          {relative ? '· ' : ''}
                          {expected.date}
                          {expected.time !== EM_DASH ? `, ${expected.time}` : ''}
                        </span>
                      ) : null}
                    </p>
                  </div>
                  <ChevronRight
                    className={`mt-0.5 h-4 w-4 shrink-0 ${meta.chevron} transition-transform duration-150 group-hover:translate-x-0.5`}
                    aria-hidden="true"
                  />
                </div>
              </>
            );

            const tileClass = `group relative block overflow-hidden rounded-xl border p-3.5 transition-all duration-150 hover:-translate-y-0.5 hover:bg-white hover:shadow-[0_10px_20px_-12px_rgba(15,23,42,0.25)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5]/30 ${meta.tileBorder} ${meta.tileBg}`;

            return path ? (
              <Link
                key={trip.id ?? `attention-${index}`}
                to={path}
                className={tileClass}
                aria-label={`Open ${trip.tripNumber || 'trip'} ${
                  inTransitStatusLabel(trip.computedStatus)
                }`}
              >
                {body}
              </Link>
            ) : (
              <div
                key={`attention-${index}`}
                className={tileClass}
              >
                {body}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}

export default function AdminInTransit() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const initialFilters = useMemo(() => {
    const statusParam = (searchParams.get('status') || 'all').toLowerCase();
    const locationParam = (searchParams.get('location') || 'all').toLowerCase();
    const dateParam = searchParams.get('expectedDate') || '';
    const pageParam = Number(searchParams.get('page'));
    return {
      search: searchParams.get('search') || '',
      route: searchParams.get('route') || '',
      expectedDate: /^\d{4}-\d{2}-\d{2}$/.test(dateParam) ? dateParam : '',
      status: VALID_STATUSES.has(statusParam) ? statusParam : 'all',
      location: VALID_LOCATIONS.has(locationParam) ? locationParam : 'all',
      page: Number.isInteger(pageParam) && pageParam > 0 ? pageParam : 1,
    };
    // Read only on mount; subsequent filter changes are owned by local state.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const [searchInput, setSearchInput] = useState(initialFilters.search);
  const [debouncedSearch, setDebouncedSearch] = useState(
    initialFilters.search.trim()
  );
  const [route, setRoute] = useState(initialFilters.route);
  const [expectedDate, setExpectedDate] = useState(initialFilters.expectedDate);
  const [status, setStatus] = useState(initialFilters.status);
  const [location, setLocation] = useState(initialFilters.location);
  const [page, setPage] = useState(initialFilters.page);

  const [monitor, setMonitor] = useState(() => sanitizeMonitorPayload({}));
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [hasLoaded, setHasLoaded] = useState(false);
  const [error, setError] = useState(null);
  const [exporting, setExporting] = useState(false);
  const [toast, setToast] = useState(null);

  const toastTimerRef = useRef(null);
  const requestIdRef = useRef(0);
  const loadedOnceRef = useRef(false);

  const showToast = useCallback((message, tone = 'success') => {
    setToast({ message, tone });
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToast(null), 3600);
  }, []);

  useEffect(
    () => () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    },
    []
  );

  // Debounce free-text search; any change returns to page 1.
  useEffect(() => {
    const next = searchInput.trim();
    if (next === debouncedSearch) return undefined;
    const timer = setTimeout(() => {
      setDebouncedSearch(next);
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchInput, debouncedSearch]);

  const load = useCallback(async () => {
    const requestId = ++requestIdRef.current;
    if (loadedOnceRef.current) setRefreshing(true);
    else setLoading(true);
    setError(null);

    try {
      const res = await adminAPI.getInTransitTrips(
        buildMonitorQueryParams({
          search: debouncedSearch,
          route,
          expectedDate,
          status,
          location,
          page,
          limit: PAGE_SIZE,
        })
      );
      if (requestIdRef.current !== requestId) return;
      const payload = sanitizeMonitorPayload(res?.data);
      setMonitor(payload);
      loadedOnceRef.current = true;
      setHasLoaded(true);
    } catch (err) {
      if (requestIdRef.current !== requestId) return;
      setError(
        err?.response?.data?.message ||
          err?.message ||
          'Could not load in-transit fleet data.'
      );
    } finally {
      if (requestIdRef.current === requestId) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, [debouncedSearch, route, expectedDate, status, location, page]);

  useEffect(() => {
    load();
  }, [load]);

  // Keep the URL shareable without pushing a history entry per keystroke.
  useEffect(() => {
    const params = {};
    if (debouncedSearch) params.search = debouncedSearch;
    if (route) params.route = route;
    if (expectedDate) params.expectedDate = expectedDate;
    if (status !== 'all') params.status = status;
    if (location !== 'all') params.location = location;
    if (page > 1) params.page = String(page);
    setSearchParams(params, { replace: true });
  }, [
    debouncedSearch,
    route,
    expectedDate,
    status,
    location,
    page,
    setSearchParams,
  ]);

  const handleExport = useCallback(async () => {
    if (exporting) return;
    setExporting(true);
    try {
      const baseParams = buildMonitorQueryParams({
        search: debouncedSearch,
        route,
        expectedDate,
        status,
        location,
        page: 1,
        limit: 100,
      });
      const firstRes = await adminAPI.getInTransitTrips(baseParams);
      const firstPayload = sanitizeMonitorPayload(firstRes?.data);
      let rows = [...firstPayload.trips];
      const totalPages = Math.max(1, firstPayload.pagination.totalPages);
      // Safety ceiling only (100k rows at limit=100); normal exports follow
      // every page the server reports so the CSV matches the filtered list.
      const maxPages = Math.min(totalPages, 1000);

      for (let nextPage = 2; nextPage <= maxPages; nextPage += 1) {
        const nextRes = await adminAPI.getInTransitTrips({
          ...baseParams,
          page: nextPage,
        });
        const nextRows = sanitizeMonitorPayload(nextRes?.data).trips;
        if (!nextRows.length) break;
        rows = rows.concat(nextRows);
      }

      if (!rows.length) {
        showToast('There is nothing to export for these filters.', 'error');
        return;
      }

      const csv = buildInTransitCsv(rows);
      const blob = new Blob([`\uFEFF${csv}`], {
        type: 'text/csv;charset=utf-8;',
      });
      const href = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = href;
      anchor.download = `vehicles-in-transit-${formatDateKey()}.csv`;
      document.body.appendChild(anchor);
      anchor.click();
      document.body.removeChild(anchor);
      URL.revokeObjectURL(href);

      showToast(
        `Exported ${rows.length} trip${rows.length === 1 ? '' : 's'} as CSV.`
      );
    } catch (err) {
      showToast(
        err?.response?.data?.message || err?.message || 'Export failed.',
        'error'
      );
    } finally {
      setExporting(false);
    }
  }, [
    exporting,
    debouncedSearch,
    route,
    expectedDate,
    status,
    location,
    showToast,
  ]);

  const applyKpiPreset = useCallback((key) => {
    if (key === 'expected_today') {
      setStatus('expected_today');
      setLocation('all');
    } else if (key === 'delayed') {
      setStatus('delayed');
      setLocation('all');
    } else if (key === 'live') {
      setStatus('all');
      setLocation('live');
    } else {
      setStatus('all');
      setLocation('all');
    }
    setPage(1);
  }, []);

  const handleTabChange = useCallback((key) => {
    setStatus(VALID_STATUSES.has(key) ? key : 'all');
    setLocation('all');
    setPage(1);
  }, []);

  const handleClearFilters = useCallback(() => {
    setSearchInput('');
    setDebouncedSearch('');
    setRoute('');
    setExpectedDate('');
    setStatus('all');
    setLocation('all');
    setPage(1);
  }, []);

  const clearSearch = useCallback(() => {
    setSearchInput('');
    setDebouncedSearch('');
    setPage(1);
  }, []);

  const summary = monitor.summary;
  const trips = monitor.trips;
  const pagination = monitor.pagination;
  const needsAttention = monitor.needsAttention;
  const mapTrips = monitor.mapTrips;

  const routeOptions = useMemo(() => {
    const routes = Array.isArray(monitor.availableRoutes)
      ? monitor.availableRoutes
      : [];
    if (route && !routes.includes(route)) return [route, ...routes];
    return routes;
  }, [monitor.availableRoutes, route]);

  const hasActiveFilters = Boolean(
    searchInput.trim() ||
      debouncedSearch ||
      route ||
      expectedDate ||
      status !== 'all' ||
      location !== 'all'
  );

  const nowMs = Date.now();
  const total = pagination.total;
  const currentPage = pagination.page;
  const totalPages = pagination.totalPages;
  const rangeStart =
    total === 0 || currentPage > totalPages
      ? 0
      : (currentPage - 1) * pagination.limit + 1;
  const rangeEnd =
    total === 0 || currentPage > totalPages
      ? 0
      : Math.min(currentPage * pagination.limit, total);
  const showInitialSkeleton = loading && !hasLoaded;
  const showInitialError = !loading && !hasLoaded && Boolean(error);

  return (
    <AdminShell
      navItems={DEFAULT_NAV_ITEMS}
      activeKey="live-tracking"
      fullBleed
    >
      <div className={`min-h-[calc(100vh-4rem)] w-full ${CANVAS_CLASS}`}>
        <InTransitHero
          exporting={exporting}
          loading={loading}
          onExport={handleExport}
        />

        {showInitialSkeleton ? <InTransitSkeleton /> : null}

        {showInitialError ? (
          <ErrorCard message={error} loading={loading} onRetry={load} />
        ) : null}

        {!showInitialSkeleton && !showInitialError ? (
          <div className="mx-auto w-full max-w-[1680px] space-y-5 px-4 pb-10 pt-5 sm:px-6 lg:px-8">
            {error ? (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50/80 px-4 py-3 text-[12.5px] font-medium text-rose-800">
                <span className="flex min-w-0 items-center gap-2">
                  <AlertTriangle
                    className="h-4 w-4 shrink-0"
                    aria-hidden="true"
                  />
                  <span className="min-w-0">{error}</span>
                </span>
                <button
                  type="button"
                  onClick={load}
                  disabled={loading || refreshing}
                  className="inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-rose-200 bg-white px-2.5 text-[11.5px] font-semibold text-rose-700 transition-colors hover:bg-rose-50 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  <Loader2
                    className={`h-3.5 w-3.5 ${
                      loading || refreshing ? 'animate-spin' : 'hidden'
                    }`}
                    aria-hidden="true"
                  />
                  Retry
                </button>
              </div>
            ) : null}

            {/* ── KPI STRIP ─────────────────────────────────────────────── */}
            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
              <KpiCard
                label="In transit now"
                value={summary.inTransitCount}
                hint="Active vehicles on the road"
                icon={Truck}
                toneName="indigo"
                active={status === 'all' && location === 'all'}
                onClick={() => applyKpiPreset('in_transit')}
              />
              <KpiCard
                label="Expected today"
                value={summary.expectedTodayCount}
                hint="Due before end of day"
                icon={CalendarDays}
                toneName="emerald"
                active={status === 'expected_today'}
                onClick={() => applyKpiPreset('expected_today')}
              />
              <KpiCard
                label="Delayed"
                value={summary.delayedCount}
                hint={
                  summary.delayedCount > 0
                    ? 'Past expected delivery'
                    : 'No overdue trips'
                }
                icon={AlertTriangle}
                toneName="rose"
                active={status === 'delayed'}
                alert={summary.delayedCount > 0}
                onClick={() => applyKpiPreset('delayed')}
              />
              <KpiCard
                label="Trips with live location"
                value={summary.liveLocationCount}
                hint={`${summary.unavailableLocationCount} without recent GPS`}
                icon={MapPin}
                toneName="sky"
                active={location === 'live'}
                onClick={() => applyKpiPreset('live')}
              />
            </div>

            {/* ── ACTIVE TRIPS TABLE ────────────────────────────────────── */}
            <section
              aria-labelledby="active-trips-title"
              className={`${CARD_CLASS} overflow-hidden`}
            >
              <div className="border-b border-slate-100 px-5 pb-4 pt-5 sm:px-6">
                <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <h2
                      id="active-trips-title"
                      className="text-[16px] font-bold tracking-[-0.01em] text-slate-900"
                    >
                      Active trips
                    </h2>
                    <span className="inline-flex h-6 min-w-6 items-center justify-center rounded-full bg-[#EEF2FF] px-2 text-[11px] font-bold text-[#4338CA] ring-1 ring-inset ring-[#C7D2FE] tabular-nums">
                      {total} {total === 1 ? 'vehicle' : 'vehicles'} currently in
                      transit
                    </span>
                    {refreshing ? (
                      <span className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-400">
                        <Loader2
                          className="h-3 w-3 animate-spin"
                          aria-hidden="true"
                        />
                        Updating
                      </span>
                    ) : null}
                  </div>

                  <div
                    role="tablist"
                    aria-label="Filter active trips by status"
                    className="inline-flex w-fit max-w-full flex-wrap items-center gap-1 rounded-xl bg-slate-100/80 p-1"
                  >
                    {TABS.map((tab) => {
                      const active = status === tab.key;
                      return (
                        <button
                          key={tab.key}
                          type="button"
                          role="tab"
                          aria-selected={active}
                          onClick={() => handleTabChange(tab.key)}
                          className={[
                            'inline-flex h-8 items-center whitespace-nowrap rounded-lg px-3 text-[12px] font-semibold transition-all duration-150',
                            active
                              ? 'bg-white text-slate-900 shadow-[0_1px_3px_rgba(15,23,42,0.12)] ring-1 ring-slate-200/70'
                              : 'text-slate-600 hover:bg-white/60 hover:text-slate-900',
                          ].join(' ')}
                        >
                          {tab.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="mt-4 flex flex-wrap items-center gap-2.5">
                  <div className="relative min-w-[200px] flex-1">
                    <Search
                      className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                      aria-hidden="true"
                    />
                    <input
                      type="search"
                      value={searchInput}
                      onChange={(event) => setSearchInput(event.target.value)}
                      placeholder="Search trip, booking, customer, vehicle, driver..."
                      aria-label="Search active trips"
                      className="h-10 w-full rounded-xl border border-slate-200 bg-white pl-9 pr-9 text-[13px] font-medium text-slate-700 outline-none transition placeholder:font-normal placeholder:text-slate-400 focus:border-[#4F46E5] focus:ring-2 focus:ring-[#4F46E5]/10 [&::-webkit-search-cancel-button]:hidden"
                    />
                    {searchInput ? (
                      <button
                        type="button"
                        onClick={clearSearch}
                        aria-label="Clear search"
                        className="absolute right-2.5 top-1/2 flex h-5 w-5 -translate-y-1/2 items-center justify-center rounded-full text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-600"
                      >
                        <X className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    ) : null}
                  </div>

                  <div className="relative w-full shrink-0 sm:w-[190px] lg:w-[200px]">
                    <RouteIcon
                      className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                      aria-hidden="true"
                    />
                    <select
                      value={route}
                      onChange={(event) => {
                        setRoute(event.target.value);
                        setPage(1);
                      }}
                      aria-label="Filter by route"
                      className="h-10 w-full cursor-pointer appearance-none rounded-xl border border-slate-200 bg-white pl-9 pr-8 text-[13px] font-medium text-slate-700 outline-none transition focus:border-[#4F46E5] focus:ring-2 focus:ring-[#4F46E5]/10"
                    >
                      <option value="">All routes</option>
                      {routeOptions.map((item) => (
                        <option key={item} value={item}>
                          {item}
                        </option>
                      ))}
                    </select>
                    <ChevronDown
                      className="pointer-events-none absolute right-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400"
                      aria-hidden="true"
                    />
                  </div>

                  <label className="relative flex h-10 w-[172px] shrink-0 items-center">
                    <CalendarDays
                      className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                      aria-hidden="true"
                    />
                    {!expectedDate ? (
                      <span className="pointer-events-none absolute left-9 text-[13px] font-medium text-slate-500">
                        Expected date
                      </span>
                    ) : null}
                    <input
                      type="date"
                      lang="en-GB"
                      value={expectedDate}
                      onChange={(event) => {
                        setExpectedDate(event.target.value);
                        setPage(1);
                      }}
                      aria-label="Expected date"
                      className={`h-10 w-full rounded-xl border border-slate-200 bg-white pl-9 pr-2 text-[13px] font-medium outline-none transition focus:border-[#4F46E5] focus:ring-2 focus:ring-[#4F46E5]/10 [&::-webkit-calendar-picker-indicator]:cursor-pointer ${
                        expectedDate ? 'text-slate-700' : 'text-transparent'
                      }`}
                    />
                  </label>

                  {location !== 'all' ? (
                    <span className="inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-sky-200 bg-sky-50 pl-3 pr-1.5 text-[11.5px] font-semibold text-sky-700">
                      <span
                        className="h-1.5 w-1.5 rounded-full bg-sky-500"
                        aria-hidden="true"
                      />
                      {location === 'live'
                        ? 'Live location only'
                        : 'No live location'}
                      <button
                        type="button"
                        onClick={() => {
                          setLocation('all');
                          setPage(1);
                        }}
                        aria-label="Clear location filter"
                        className="flex h-6 w-6 items-center justify-center rounded-full text-sky-600 transition-colors hover:bg-sky-100 hover:text-sky-800"
                      >
                        <X className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </span>
                  ) : null}

                  {hasActiveFilters ? (
                    <button
                      type="button"
                      onClick={handleClearFilters}
                      className="inline-flex h-10 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border border-slate-200 bg-white px-3 text-[12.5px] font-semibold text-slate-600 transition-all duration-150 hover:border-slate-300 hover:bg-slate-50 hover:text-slate-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5]/30"
                    >
                      <X className="h-3.5 w-3.5" aria-hidden="true" />
                      Clear filters
                    </button>
                  ) : null}
                </div>
              </div>

              {trips.length === 0 ? (
                <div className="flex flex-col items-center justify-center px-6 py-14 text-center">
                  <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-100 text-slate-400">
                    <Truck className="h-6 w-6" aria-hidden="true" />
                  </span>
                  <p className="mt-3 text-[14px] font-bold text-slate-900">
                    {hasActiveFilters
                      ? 'No trips match these filters'
                      : 'No vehicles in transit right now'}
                  </p>
                  <p className="mt-1 max-w-[420px] text-[12.5px] leading-relaxed text-slate-500">
                    {hasActiveFilters
                      ? 'Try clearing a filter or widening your search to see more active trips.'
                      : 'Dispatched and in-transit vehicles will appear here as soon as a trip leaves the loading point.'}
                  </p>
                  {hasActiveFilters ? (
                    <button
                      type="button"
                      onClick={handleClearFilters}
                      className="mt-4 inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-xl border border-slate-200 bg-white px-3.5 text-[12.5px] font-semibold text-slate-700 transition-all duration-150 hover:-translate-y-0.5 hover:border-slate-300 hover:bg-slate-50 hover:shadow-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5]/30"
                    >
                      <X className="h-3.5 w-3.5" aria-hidden="true" />
                      Clear filters
                    </button>
                  ) : (
                    <Link
                      to="/admin/orders/create"
                      className="mt-4 inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-xl bg-amber-500 px-3.5 text-[12.5px] font-bold text-slate-950 transition-all duration-150 hover:-translate-y-0.5 hover:bg-amber-400 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-300"
                    >
                      <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                      Create trip
                    </Link>
                  )}
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[1120px] table-fixed border-collapse text-left">
                    <colgroup>
                      <col className="w-[20%]" />
                      <col className="w-[17%]" />
                      <col className="w-[19%]" />
                      <col className="w-[11%]" />
                      <col className="w-[13%]" />
                      <col className="w-[11%]" />
                      <col className="w-[9%]" />
                    </colgroup>
                    <thead>
                      <tr className="border-b border-slate-100 bg-slate-50/80">
                        <th className="px-4 py-3 text-[10.5px] font-bold uppercase tracking-[0.08em] text-slate-500 whitespace-nowrap sm:pl-6">
                          Trip / Customer
                        </th>
                        <th className="px-3 py-3 text-[10.5px] font-bold uppercase tracking-[0.08em] text-slate-500 whitespace-nowrap">
                          Route
                        </th>
                        <th className="px-3 py-3 text-[10.5px] font-bold uppercase tracking-[0.08em] text-slate-500 whitespace-nowrap">
                          Current Vehicle / Driver
                        </th>
                        <th className="px-3 py-3 text-[10.5px] font-bold uppercase tracking-[0.08em] text-slate-500 whitespace-nowrap">
                          Dispatched
                        </th>
                        <th className="px-3 py-3 text-[10.5px] font-bold uppercase tracking-[0.08em] text-slate-500 whitespace-nowrap">
                          Expected Delivery
                        </th>
                        <th className="px-3 py-3 text-[10.5px] font-bold uppercase tracking-[0.08em] text-slate-500 whitespace-nowrap">
                          Status
                        </th>
                        <th className="px-3 py-3 pr-4 text-right text-[10.5px] font-bold uppercase tracking-[0.08em] text-slate-500 whitespace-nowrap sm:pr-6">
                          <span className="sr-only">Action</span>
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {trips.map((trip, index) => {
                        const tripPath = tripTransitPath(trip.id);
                        const dispatched = formatDateTimeParts(trip.dispatchedAt);
                        const expected = formatDateTimeParts(
                          trip.expectedDeliveryAt,
                          { dateOnly: trip.expectedDeliveryDateOnly }
                        );
                        const relative = relativeDeliveryHint(
                          trip.expectedDeliveryAt,
                          trip.computedStatus,
                          nowMs
                        );
                        const phoneHref = normalizePhoneHref(trip.driverMobile);
                        const isDelayed = trip.computedStatus === 'DELAYED';
                        const isDueSoon =
                          trip.computedStatus === 'ARRIVAL_DUE_SOON';
                        const expectedTone = isDelayed
                          ? 'text-rose-600'
                          : isDueSoon
                            ? 'text-amber-700'
                            : 'text-slate-800';
                        const expectedSubTone = isDelayed
                          ? 'text-rose-500'
                          : isDueSoon
                            ? 'text-amber-600'
                            : 'text-slate-500';
                        const meta = getStatusMeta(trip.computedStatus);

                        return (
                          <tr
                            key={trip.id ?? `trip-row-${index}`}
                            className="align-middle transition-colors duration-150 hover:bg-slate-50/70"
                          >
                            {/* TRIP / CUSTOMER */}
                            <td className="px-4 py-4 sm:pl-6">
                              <div className="min-w-0">
                                <div className="flex min-w-0 items-center gap-2">
                                  {tripPath ? (
                                    <Link
                                      to={tripPath}
                                      title={trip.tripNumber || undefined}
                                      className="truncate font-mono text-[12.5px] font-bold text-slate-900 transition-colors hover:text-[#4F46E5] hover:underline"
                                    >
                                      {trip.tripNumber || EM_DASH}
                                    </Link>
                                  ) : (
                                    <span className="truncate font-mono text-[12.5px] font-bold text-slate-500">
                                      {trip.tripNumber || EM_DASH}
                                    </span>
                                  )}
                                </div>
                                {trip.bookingNumber ? (
                                  <p
                                    className="mt-0.5 truncate font-mono text-[10.5px] font-medium text-slate-500"
                                    title={trip.bookingNumber}
                                  >
                                    Booking {trip.bookingNumber}
                                  </p>
                                ) : null}
                                <p
                                  className="mt-1 truncate text-[12.5px] font-semibold text-slate-700"
                                  title={trip.customerName || undefined}
                                >
                                  {trip.customerName || EM_DASH}
                                </p>
                              </div>
                            </td>

                            {/* ROUTE */}
                            <td className="px-3 py-4">
                              <div className="min-w-0">
                                {trip.origin || trip.destination ? (
                                  <div
                                    className="flex min-w-0 items-center gap-1.5 text-[12.5px] font-semibold text-slate-800"
                                    title={`${trip.origin || EM_DASH} → ${
                                      trip.destination || EM_DASH
                                    }`}
                                  >
                                    <span className="truncate">
                                      {trip.origin || EM_DASH}
                                    </span>
                                    <ArrowRight
                                      className="h-3.5 w-3.5 shrink-0 text-slate-400"
                                      aria-hidden="true"
                                    />
                                    <span className="truncate">
                                      {trip.destination || EM_DASH}
                                    </span>
                                  </div>
                                ) : (
                                  <span className="text-[12px] text-slate-400">
                                    {EM_DASH}
                                  </span>
                                )}
                                <div className="mt-1.5">
                                  {trip.distanceKm !== null ? (
                                    <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10.5px] font-semibold text-slate-600 tabular-nums">
                                      <RouteIcon
                                        className="h-3 w-3 text-slate-400"
                                        aria-hidden="true"
                                      />
                                      {formatDistance(trip.distanceKm)}
                                    </span>
                                  ) : (
                                    <span className="text-[11px] text-slate-400">
                                      {EM_DASH}
                                    </span>
                                  )}
                                </div>
                              </div>
                            </td>

                            {/* CURRENT VEHICLE / DRIVER */}
                            <td className="px-3 py-4">
                              <div className="min-w-0 space-y-1">
                                <div className="flex min-w-0 items-center gap-1.5">
                                  {trip.vehicleNumber ? (
                                    <span
                                      className="inline-flex max-w-full items-center truncate whitespace-nowrap rounded-md border border-slate-300 bg-white px-2 py-0.5 font-mono text-[10.5px] font-bold uppercase tracking-[0.04em] text-slate-900 shadow-[0_1px_2px_rgba(15,23,42,0.05)]"
                                      title={trip.vehicleNumber}
                                    >
                                      {trip.vehicleNumber}
                                    </span>
                                  ) : (
                                    <span className="text-[12px] text-slate-400">
                                      {EM_DASH}
                                    </span>
                                  )}
                                  {trip.vehicleType ? (
                                    <span
                                      className="truncate text-[10.5px] font-medium text-slate-500"
                                      title={trip.vehicleType}
                                    >
                                      {trip.vehicleType}
                                    </span>
                                  ) : null}
                                </div>
                                <p
                                  className="truncate text-[12px] font-medium text-slate-700"
                                  title={trip.driverName || undefined}
                                >
                                  {trip.driverName || EM_DASH}
                                </p>
                                {phoneHref ? (
                                  <a
                                    href={`tel:${phoneHref}`}
                                    title={`Call ${
                                      trip.driverName || 'driver'
                                    } ${trip.driverMobile}`}
                                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500 transition-colors hover:text-[#4F46E5]"
                                  >
                                    <Phone
                                      className="h-3 w-3 shrink-0"
                                      aria-hidden="true"
                                    />
                                    <span className="tabular-nums whitespace-nowrap">
                                      {trip.driverMobile}
                                    </span>
                                  </a>
                                ) : null}
                              </div>
                            </td>

                            {/* DISPATCHED */}
                            <td className="px-3 py-4">
                              {dispatched.date !== EM_DASH ? (
                                <div className="min-w-0">
                                  <p className="whitespace-nowrap text-[12px] font-semibold text-slate-800 tabular-nums">
                                    {dispatched.date}
                                  </p>
                                  <p className="mt-0.5 whitespace-nowrap text-[11px] text-slate-500 tabular-nums">
                                    {dispatched.time}
                                  </p>
                                </div>
                              ) : (
                                <span className="text-[12px] text-slate-400">
                                  {EM_DASH}
                                </span>
                              )}
                            </td>

                            {/* EXPECTED DELIVERY */}
                            <td className="px-3 py-4">
                              {expected.date !== EM_DASH ? (
                                <div className="min-w-0">
                                  <p
                                    className={`whitespace-nowrap text-[12px] font-bold tabular-nums ${expectedTone}`}
                                  >
                                    {expected.date}
                                  </p>
                                  <p
                                    className={`mt-0.5 whitespace-nowrap text-[11px] font-medium tabular-nums ${expectedSubTone}`}
                                  >
                                    {expected.time}
                                  </p>
                                  {relative ? (
                                    <p
                                      className={`mt-0.5 whitespace-nowrap text-[10.5px] font-bold tabular-nums ${expectedTone}`}
                                    >
                                      {relative}
                                    </p>
                                  ) : null}
                                </div>
                              ) : (
                                <span className="text-[12px] text-slate-400">
                                  {EM_DASH}
                                </span>
                              )}
                            </td>

                            {/* STATUS */}
                            <td className="px-3 py-4">
                              <div className="min-w-0">
                                <StatusPill status={trip.computedStatus} />
                                {trip.ewayBillExpiryDate ? (
                                  <p
                                    className="mt-1 truncate text-[10px] font-medium text-slate-400 tabular-nums"
                                    title={`E-way bill expires ${formatDateTimeParts(
                                      trip.ewayBillExpiryDate
                                    ).date}`}
                                  >
                                    E-way ·{' '}
                                    {formatDateTimeParts(trip.ewayBillExpiryDate)
                                      .date}
                                  </p>
                                ) : null}
                              </div>
                            </td>

                            {/* ACTION */}
                            <td className="px-3 py-4 pr-4 text-right sm:pr-6">
                              {tripPath ? (
                                <Link
                                  to={tripPath}
                                  aria-label={`Open trip ${
                                    trip.tripNumber || trip.id
                                  }`}
                                  className="group inline-flex h-8 items-center gap-1 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-2.5 text-[11px] font-semibold text-slate-700 transition-all duration-150 hover:border-[#4F46E5] hover:bg-[#4F46E5] hover:text-white hover:shadow-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5]/30"
                                >
                                  Open trip
                                  <span
                                    aria-hidden="true"
                                    className="transition-transform duration-150 group-hover:translate-x-0.5"
                                  >
                                    →
                                  </span>
                                </Link>
                              ) : (
                                <span className="text-[12px] text-slate-400">
                                  {EM_DASH}
                                </span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}

              <div className="flex flex-col gap-3 border-t border-slate-100 px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:px-6">
                <p className="text-[12px] font-medium text-slate-500 tabular-nums">
                  Showing {rangeStart}–{rangeEnd} of{' '}
                  {total.toLocaleString('en-IN')} active trips
                </p>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    disabled={currentPage <= 1 || loading || refreshing}
                    className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-[11.5px] font-semibold text-slate-700 transition-all duration-150 hover:border-slate-300 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
                    Prev
                  </button>
                  <span className="whitespace-nowrap px-1 text-[11.5px] font-medium text-slate-500 tabular-nums">
                    Page {currentPage} of {totalPages}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setPage((p) => Math.min(totalPages, p + 1))
                    }
                    disabled={
                      currentPage >= totalPages || total === 0 || loading || refreshing
                    }
                    className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-[11.5px] font-semibold text-slate-700 transition-all duration-150 hover:border-slate-300 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    Next
                    <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              </div>
            </section>

            {/* ── LIVE FLEET MAP + NEEDS ATTENTION ─────────────────────── */}
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
              <FleetMapPanel mapTrips={mapTrips} summary={summary} />
              <NeedsAttentionPanel
                needsAttention={needsAttention}
                nowMs={nowMs}
              />
            </div>
          </div>
        ) : null}
      </div>

      <PageToast toast={toast} onDismiss={() => setToast(null)} />
    </AdminShell>
  );
}
