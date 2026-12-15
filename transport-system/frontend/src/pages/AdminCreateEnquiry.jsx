/**
 * AdminCreateEnquiry.jsx
 * ---------------------------------------------------------------------------
 * /admin/enquiries/new — New Transport Enquiry.
 *
 * The page is deliberately designed as an operator cockpit, not a plain form:
 *
 *   • Hybrid location search — live Google Places (New API + legacy fallback)
 *     merged with an instant Bihar/Pan-India freight-hub directory, so a
 *     dispatcher always gets useful suggestions even when the Maps API is slow,
 *     blocked, unconfigured or out of quota.
 *   • Pure controlled <input> elements. Google widgets are never attached to
 *     the inputs, so editing and Web Speech dictation keep working everywhere.
 *   • Colour-coded section cards with tinted headers, 4px accents and visual
 *     selectors (customers, enquiry source, trip type, cargo, vehicle).
 *   • A sticky live cockpit: route map, telemetry, load utilisation and an
 *     editable per-km freight quote the operator can read out immediately.
 *
 * The canonical create endpoint stays POST /api/enquiries; the authenticated
 * admin JWT is attached by the shared API client. The source is marked as an
 * admin-panel entry so the audit trail records the operator without triggering
 * the backend's "manual booking" shortcut (which would confirm a booking before
 * the customer has seen the final quote).
 */

import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  ArrowLeftRight,
  ArrowRight,
  ArrowUpRight,
  BadgeCheck,
  Building2,
  Calendar,
  CalendarDays,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Container,
  Copy,
  FileCheck2,
  FileText,
  Globe2,
  Hash,
  Layers,
  Loader2,
  MapPin,
  MessageCircle,
  Mic,
  MicOff,
  Navigation,
  Package,
  Phone,
  Plus,
  Route as RouteIcon,
  RotateCcw,
  Ruler,
  Save,
  Scale,
  Send,
  ShieldCheck,
  Sparkles,
  Timer,
  Truck,
  User,
  Warehouse,
  Weight,
  X,
  Zap,
} from 'lucide-react';

import { enquiryAPI } from '../services/enquiryAPI';
import AdminShell from '../components/admin-premium/layout/AdminShell';
import { DEFAULT_NAV_ITEMS } from '../components/admin-premium/layout/AdminSidebar';
import {
  POPULAR_FREIGHT_ROUTES,
  filterFreightHubs,
  findHubById,
  HUB_TONE_CLASSES,
} from '../data/logisticsHubDirectory';

/* ──────────────────────────────────────────────────────────────────────────
   DESIGN TOKENS / STATIC DATA
   ────────────────────────────────────────────────────────────────────────── */

const BRAND = {
  navy: '#0F2942',
  navyMid: '#173B61',
  royal: '#2563EB',
  indigo: '#4F46E5',
  amber: '#F59E0B',
  emerald: '#059669',
  rose: '#E11D48',
  sky: '#0284C7',
};

const PAGE_BG_STYLE = {
  backgroundColor: '#F1F5F9',
  backgroundImage: `
    radial-gradient(900px 420px at 8% -8%, rgba(37, 99, 235, 0.14), transparent 60%),
    radial-gradient(760px 420px at 98% 2%, rgba(245, 158, 11, 0.13), transparent 60%),
    radial-gradient(720px 520px at 82% 100%, rgba(5, 150, 105, 0.09), transparent 62%),
    linear-gradient(180deg, rgba(255,255,255,0.55) 0%, rgba(241,245,249,0) 22%)
  `,
  backgroundAttachment: 'fixed',
};

const DRAFT_STORAGE_KEY = 'bt:admin-new-enquiry:draft:v2';
const MAX_REMARKS = 1000;

const INPUT_CLASS =
  'h-11 w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 text-[13px] font-semibold text-slate-900 outline-none transition placeholder:font-medium placeholder:text-slate-400 focus:border-[#2563EB] focus:bg-white focus:ring-4 focus:ring-[#2563EB]/10 disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-400';

const SELECT_CLASS =
  'h-11 w-full appearance-none rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 pr-9 text-[13px] font-semibold text-slate-900 outline-none transition focus:border-[#2563EB] focus:bg-white focus:ring-4 focus:ring-[#2563EB]/10 disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-400';

const CARD_TONES = {
  blue: {
    accent: 'border-l-[#2563EB]',
    header: 'bg-gradient-to-r from-[#EFF6FF] via-[#F8FAFF] to-white',
    icon: 'bg-gradient-to-br from-[#3B82F6] to-[#1D4ED8] shadow-[0_10px_22px_-10px_rgba(37,99,235,0.75)]',
    step: 'text-[#93C5FD]',
    ring: 'group-hover:border-[#BFDBFE]',
  },
  emerald: {
    accent: 'border-l-[#059669]',
    header: 'bg-gradient-to-r from-[#ECFDF5] via-[#F7FFFB] to-white',
    icon: 'bg-gradient-to-br from-[#10B981] to-[#047857] shadow-[0_10px_22px_-10px_rgba(5,150,105,0.72)]',
    step: 'text-[#6EE7B7]',
    ring: 'group-hover:border-[#A7F3D0]',
  },
  amber: {
    accent: 'border-l-[#F59E0B]',
    header: 'bg-gradient-to-r from-[#FFFBEB] via-[#FFFDF5] to-white',
    icon: 'bg-gradient-to-br from-[#FBBF24] to-[#D97706] shadow-[0_10px_22px_-10px_rgba(245,158,11,0.72)]',
    step: 'text-[#FCD34D]',
    ring: 'group-hover:border-[#FDE68A]',
  },
  indigo: {
    accent: 'border-l-[#4F46E5]',
    header: 'bg-gradient-to-r from-[#EEF2FF] via-[#F8FAFF] to-white',
    icon: 'bg-gradient-to-br from-[#6366F1] to-[#4338CA] shadow-[0_10px_22px_-10px_rgba(79,70,229,0.75)]',
    step: 'text-[#A5B4FC]',
    ring: 'group-hover:border-[#C7D2FE]',
  },
  sky: {
    accent: 'border-l-[#0284C7]',
    header: 'bg-gradient-to-r from-[#F0F9FF] via-[#F8FDFF] to-white',
    icon: 'bg-gradient-to-br from-[#38BDF8] to-[#0369A1] shadow-[0_10px_22px_-10px_rgba(2,132,199,0.7)]',
    step: 'text-[#7DD3FC]',
    ring: 'group-hover:border-[#BAE6FD]',
  },
};

const PARTY_DIRECTORY = [
  { id: 1, name: 'Aasan OPD', contact: 'Kaushal', mobile: '9798203741', tint: 'from-[#2563EB] to-[#1E40AF]' },
  { id: 2, name: 'Phase B Test Party', contact: 'Rajesh', mobile: '9876543210', tint: 'from-[#7C3AED] to-[#5B21B6]' },
  { id: 3, name: 'Barauni Traders', contact: 'Birendra Singh', mobile: '9431022876', tint: 'from-[#EA580C] to-[#C2410C]' },
  { id: 4, name: 'Bihar Steel Traders', contact: 'Amit Kumar', mobile: '9123456789', tint: 'from-[#0891B2] to-[#0E7490]' },
  { id: 5, name: 'Patna Cement Co.', contact: 'Sunil', mobile: '9988776655', tint: 'from-[#059669] to-[#047857]' },
  { id: 6, name: 'Gaya Hardware', contact: 'Manoj', mobile: '9876512345', tint: 'from-[#D97706] to-[#B45309]' },
];

const QUICK_CUSTOMERS = [
  PARTY_DIRECTORY[0],
  PARTY_DIRECTORY[1],
  PARTY_DIRECTORY[2],
];

const ENQUIRY_SOURCES = [
  {
    value: 'DIRECT',
    label: 'Direct',
    helper: 'Walk-in / desk',
    icon: Zap,
    tile: 'bg-[#EFF6FF] text-[#2563EB] ring-[#BFDBFE]',
  },
  {
    value: 'WHATSAPP',
    label: 'WhatsApp',
    helper: 'Chat intake',
    icon: MessageCircle,
    tile: 'bg-[#ECFDF5] text-[#059669] ring-[#A7F3D0]',
  },
  {
    value: 'PHONE',
    label: 'Phone Call',
    helper: 'Voice desk',
    icon: Phone,
    tile: 'bg-[#FFF7ED] text-[#EA580C] ring-[#FED7AA]',
  },
  {
    value: 'WEBSITE',
    label: 'Website',
    helper: 'Online form',
    icon: Globe2,
    tile: 'bg-[#F5F3FF] text-[#7C3AED] ring-[#DDD6FE]',
  },
];

const TRIP_TYPES = [
  {
    value: 'ONE_WAY',
    label: 'One Way',
    helper: 'Direct run',
    icon: ArrowRight,
    active: 'bg-gradient-to-r from-[#0F2942] to-[#1E40AF] text-white shadow-[0_6px_16px_-6px_rgba(15,41,66,0.75)]',
  },
  {
    value: 'ROUND_TRIP',
    label: 'Round Trip',
    helper: '2× km',
    icon: RotateCcw,
    active: 'bg-gradient-to-r from-[#059669] to-[#0D9488] text-white shadow-[0_6px_16px_-6px_rgba(5,150,105,0.7)]',
  },
  {
    value: 'MULTI_STOP',
    label: 'Multi-Stop',
    helper: '2+ drops',
    icon: RouteIcon,
    active: 'bg-gradient-to-r from-[#4F46E5] to-[#7C3AED] text-white shadow-[0_6px_16px_-6px_rgba(79,70,229,0.7)]',
  },
];

const QUICK_CARGO = [
  { label: 'MS Pipe', icon: Container, tone: 'bg-[#EFF6FF] text-[#1D4ED8] border-[#BFDBFE]' },
  { label: 'Cement Bags', icon: Package, tone: 'bg-[#FFF7ED] text-[#C2410C] border-[#FED7AA]' },
  { label: 'FMCG / Kirana', icon: Layers, tone: 'bg-[#ECFDF5] text-[#047857] border-[#A7F3D0]' },
  { label: 'Steel Coils', icon: Weight, tone: 'bg-[#F5F3FF] text-[#6D28D9] border-[#DDD6FE]' },
  { label: 'Machinery', icon: Zap, tone: 'bg-[#F0F9FF] text-[#0369A1] border-[#BAE6FD]' },
];

const VEHICLES = [
  {
    value: 'TATA_ACE',
    label: 'Tata Ace',
    tagline: 'Chhota Hathi',
    capacity: 1.5,
    dims: '7–8 ft',
    defaultSize: '8',
    rate: 18,
    minimum: 1800,
    iconTint: 'bg-gradient-to-br from-[#38BDF8] to-[#0369A1]',
    accent: 'border-[#BAE6FD]',
  },
  {
    value: 'BOLERO_PICKUP',
    label: 'Bolero Pickup',
    tagline: 'Light Commercial',
    capacity: 2.5,
    dims: '9 ft',
    defaultSize: '9',
    rate: 22,
    minimum: 2600,
    iconTint: 'bg-gradient-to-br from-[#34D399] to-[#047857]',
    accent: 'border-[#A7F3D0]',
  },
  {
    value: 'EICHER_14FT',
    label: '14ft Eicher',
    tagline: 'Medium Truck',
    capacity: 5,
    dims: '14 ft',
    defaultSize: '14',
    rate: 30,
    minimum: 4200,
    iconTint: 'bg-gradient-to-br from-[#FBBF24] to-[#B45309]',
    accent: 'border-[#FDE68A]',
  },
  {
    value: 'DCM',
    label: 'DCM / 20ft',
    tagline: 'Standard LCV',
    capacity: 8,
    dims: '20 ft',
    defaultSize: '20',
    rate: 38,
    minimum: 5500,
    iconTint: 'bg-gradient-to-br from-[#FB923C] to-[#C2410C]',
    accent: 'border-[#FED7AA]',
  },
  {
    value: 'OPEN_TRUCK_22FT',
    label: '22ft Open Truck',
    tagline: 'Heavy Open',
    capacity: 15,
    dims: '22 ft',
    defaultSize: '22',
    rate: 48,
    minimum: 8000,
    iconTint: 'bg-gradient-to-br from-[#F43F5E] to-[#BE123C]',
    accent: 'border-[#FECDD3]',
  },
  {
    value: 'CONTAINER_32FT',
    label: '32ft Container',
    tagline: 'Multi-Axle',
    capacity: 22,
    dims: '32 ft',
    defaultSize: '32',
    rate: 60,
    minimum: 11000,
    iconTint: 'bg-gradient-to-br from-[#818CF8] to-[#4338CA]',
    accent: 'border-[#C7D2FE]',
  },
];

const VEHICLE_SIZES = ['7', '8', '9', '12', '14', '17', '19', '20', '22', '24', '32'];

const QUANTITY_UNITS = ['pcs', 'boxes', 'bags', 'bundles', 'pallets'];
const LENGTH_UNITS = ['ft', 'm', 'mm'];
const WEIGHT_UNITS = ['tons', 'kg', 'quintals'];

const INSTRUCTIONS = [
  { label: 'Original Gate Pass Docs', icon: FileText },
  { label: 'E-Way Bill Attached', icon: FileCheck2 },
  { label: 'Tarpaulin Cover Required', icon: ShieldCheck },
  { label: 'Urgent Unloading', icon: Zap },
];

/* ──────────────────────────────────────────────────────────────────────────
   SMALL UTILITIES
   ────────────────────────────────────────────────────────────────────────── */

const pad2 = (value) => String(value).padStart(2, '0');

function toDateInput(date) {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

function todayInput() {
  return toDateInput(new Date());
}

function addDaysToInput(baseDate, days) {
  const date = baseDate ? new Date(`${baseDate}T12:00:00`) : new Date();
  date.setDate(date.getDate() + days);
  return toDateInput(date);
}

function formatDisplayDate(value) {
  if (!value) return '';
  const date = new Date(`${value}T12:00:00`);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}

function formatINR(value) {
  const amount = Number(value);
  if (!Number.isFinite(amount) || amount <= 0) return '—';
  return `₹${Math.round(amount).toLocaleString('en-IN')}`;
}

function formatNumber(value) {
  const amount = Number(value);
  if (!Number.isFinite(amount) || amount <= 0) return '—';
  return amount.toLocaleString('en-IN');
}

function digitsOnly(value, max = 10) {
  return String(value || '').replace(/\D/g, '').slice(0, max);
}

function formatDuration(minutes) {
  const total = Math.max(0, Math.round(Number(minutes) || 0));
  if (!total) return '—';
  const hrs = Math.floor(total / 60);
  const mins = total % 60;
  if (hrs <= 0) return `${mins} min`;
  if (mins <= 0) return `${hrs} hr`;
  return `${hrs} hr ${mins} min`;
}

function formatWeight(weight, unit) {
  const value = Number(weight);
  if (!Number.isFinite(value) || value <= 0) return '';
  return `${value.toLocaleString('en-IN')} ${unit}`;
}

function weightToTons(weight, unit) {
  const value = Number(weight);
  if (!Number.isFinite(value) || value <= 0) return 0;
  if (unit === 'kg') return value / 1000;
  if (unit === 'quintals') return value / 100;
  return value;
}

function haversineKm(a, b) {
  if (!a?.lat || !a?.lng || !b?.lat || !b?.lng) return null;
  const toRad = (deg) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

function directoryRouteEstimate(from, to) {
  const straight = haversineKm(from, to);
  if (!straight) return null;
  // Indian trunk roads are rarely straight; 1.24 is a conservative estimator.
  const km = Math.max(1, Math.round(straight * 1.24));
  const minutes = Math.max(20, Math.round((km / 42) * 60));
  return { km, minutes };
}

function shortenPlace(value, max = 30) {
  const text = String(value || '');
  if (!text) return 'Not set';
  if (text.length <= max) return text;
  return `${text.slice(0, max - 1).trimEnd()}…`;
}

function getTransitMode(distance, durationMinutes, tripType) {
  const km = Number(distance) || 0;
  const minutesBase = Number(durationMinutes) || 0;
  const minutes = minutesBase * (tripType === 'ROUND_TRIP' ? 2 : 1);
  if (!km) return null;

  if ((minutes > 0 && minutes <= 8 * 60) || (minutes === 0 && km <= 300)) {
    return {
      key: 'same-day',
      label: 'Same Day Express',
      shortLabel: 'Same Day',
      tone: 'emerald',
      classes: 'border-[#A7F3D0] bg-[#ECFDF5] text-[#047857]',
      dot: 'bg-[#059669]',
      icon: Zap,
    };
  }

  return {
    key: 'multi-day',
    label: '2–3 Days Transit',
    shortLabel: 'Multi-Day',
    tone: 'sky',
    classes: 'border-[#BAE6FD] bg-[#F0F9FF] text-[#0369A1]',
    dot: 'bg-[#0284C7]',
    icon: Timer,
  };
}

function initials(name) {
  return String(name || '')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join('');
}

function normalizeCityFromAddressComponents(components = []) {
  const get = (type) =>
    components.find((part) => {
      const types = part.types || [];
      return types.includes(type);
    });

  const cityPart =
    get('locality') ||
    get('administrative_area_level_2') ||
    get('administrative_area_level_3') ||
    get('postal_town');
  const statePart = get('administrative_area_level_1');
  return {
    city: cityPart?.long_name || cityPart?.longText || cityPart?.short_name || cityPart?.shortText || '',
    state: statePart?.long_name || statePart?.longText || statePart?.short_name || statePart?.shortText || '',
  };
}

/* ──────────────────────────────────────────────────────────────────────────
   GOOGLE MAPS SDK LOADER
   ────────────────────────────────────────────────────────────────────────── */

let googleMapsLoadPromise = null;

function loadGoogleMapsSDK() {
  if (typeof window === 'undefined') return Promise.reject(new Error('SSR: Maps unavailable'));

  if (window.google?.maps?.importLibrary) {
    return window.google.maps
      .importLibrary('places')
      .then(() => window.google)
      .catch(() => window.google);
  }

  const apiKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY;
  if (!apiKey) return Promise.reject(new Error('Google Maps API key missing'));
  if (googleMapsLoadPromise) return googleMapsLoadPromise;

  googleMapsLoadPromise = new Promise((resolve, reject) => {
    const existing = document.querySelector('script[data-bt-google-maps="true"]');
    if (existing) {
      existing.addEventListener('load', () => resolve(window.google));
      existing.addEventListener('error', () => reject(new Error('Failed to load Google Maps SDK')));
      return;
    }

    const script = document.createElement('script');
    script.src = `https://maps.googleapis.com/maps/api/js?key=${apiKey}&libraries=places,geometry&v=weekly&language=en&region=IN`;
    script.async = true;
    script.defer = true;
    script.dataset.btGoogleMaps = 'true';
    script.onload = () => resolve(window.google);
    script.onerror = () => {
      googleMapsLoadPromise = null;
      reject(new Error('Failed to load Google Maps SDK'));
    };
    document.head.appendChild(script);
  });

  return googleMapsLoadPromise;
}

async function resolveGooglePlace(placeId, sessionToken) {
  const google = await loadGoogleMapsSDK();

  // Places API (New): first choice.
  try {
    const { Place } = await google.maps.importLibrary('places');
    if (Place) {
      const place = new Place({ id: placeId, requestedLanguage: 'en' });
      await place.fetchFields({
        fields: ['formattedAddress', 'location', 'addressComponents'],
        sessionToken: sessionToken || undefined,
      });
      const { city, state } = normalizeCityFromAddressComponents(
        place.addressComponents?.map((part) => ({
          types: part.types || [],
          longText: part.longText,
          shortText: part.shortText,
        })) || []
      );
      return {
        address: place.formattedAddress || '',
        city,
        state,
        lat: place.location?.lat?.() ?? place.location?.lat ?? null,
        lng: place.location?.lng?.() ?? place.location?.lng ?? null,
        source: 'google',
      };
    }
  } catch {
    // Fall through to the legacy service.
  }

  // Legacy PlacesService fallback.
  if (google.maps.places?.PlacesService) {
    const service = new google.maps.places.PlacesService(document.createElement('div'));
    const details = await new Promise((resolve, reject) => {
      service.getDetails(
        {
          placeId,
          sessionToken: sessionToken || undefined,
          fields: ['formatted_address', 'geometry', 'address_components'],
        },
        (place, status) => {
          if (status === 'OK' && place) resolve(place);
          else reject(new Error(`Place details failed: ${status}`));
        }
      );
    });
    const { city, state } = normalizeCityFromAddressComponents(details.address_components || []);
    return {
      address: details.formatted_address || '',
      city,
      state,
      lat: details.geometry?.location?.lat?.() ?? null,
      lng: details.geometry?.location?.lng?.() ?? null,
      source: 'google',
    };
  }

  throw new Error('Place details service unavailable');
}

const placesPredictionCache = new Map();

async function fetchGooglePredictions(input, sessionTokenRef) {
  const key = input.trim().toLowerCase();
  if (!key) return [];

  const cached = placesPredictionCache.get(key);
  if (cached && Date.now() - cached.at < 5 * 60 * 1000) {
    return cached.items;
  }

  const google = await loadGoogleMapsSDK();
  const { AutocompleteSuggestion, AutocompleteSessionToken } = await google.maps.importLibrary('places');

  let items = [];

  if (AutocompleteSuggestion?.fetchAutocompleteSuggestions) {
    try {
      if (!sessionTokenRef.current && AutocompleteSessionToken) {
        sessionTokenRef.current = new AutocompleteSessionToken();
      }
      const response = await AutocompleteSuggestion.fetchAutocompleteSuggestions({
        input,
        includedRegionCodes: ['in'],
        sessionToken: sessionTokenRef.current || undefined,
      });
      // The New Places API returns { suggestions: [...] } today, but older
      // builds returned a bare array. Accept both so a minor SDK change can
      // never break the dropdown.
      const suggestions = Array.isArray(response) ? response : response?.suggestions || [];
      items = suggestions
        .map((suggestion) => {
          const prediction = suggestion.placePrediction;
          if (!prediction?.placeId) return null;
          const title = prediction.mainText?.text || prediction.text?.text || '';
          return {
            type: 'google',
            id: `google-${prediction.placeId}`,
            placeId: prediction.placeId,
            title,
            mainText: title,
            secondaryText: prediction.secondaryText?.text || '',
            fullText: prediction.text?.text || title,
          };
        })
        .filter(Boolean);
    } catch {
      // New API unavailable (key not enabled, quota, transient). The legacy
      // service below is a genuine fallback, not an emergency stub.
      items = [];
    }
  }

  if (!items.length) {
    if (!google.maps.places?.AutocompleteService) {
      throw new Error('Google Places unavailable');
    }
    const service = new google.maps.places.AutocompleteService();
    const predictions = await new Promise((resolve, reject) => {
      service.getPlacePredictions(
        { input, componentRestrictions: { country: 'in' }, sessionToken: sessionTokenRef.current || undefined },
        (result, status) => {
          if (status === 'OK') resolve(result || []);
          else if (status === 'ZERO_RESULTS') resolve([]);
          else reject(new Error(`Autocomplete failed: ${status}`));
        }
      );
    });
    items = predictions.map((prediction) => ({
      type: 'google',
      id: `google-${prediction.place_id}`,
      placeId: prediction.place_id,
      title: prediction.structured_formatting?.main_text || prediction.description || '',
      mainText: prediction.structured_formatting?.main_text || prediction.description || '',
      secondaryText: prediction.structured_formatting?.secondary_text || '',
      fullText: prediction.description || prediction.structured_formatting?.main_text || '',
    }));
  }

  placesPredictionCache.set(key, { at: Date.now(), items });
  return items;
}

/* ──────────────────────────────────────────────────────────────────────────
   SPEECH DICTATION
   ────────────────────────────────────────────────────────────────────────── */

function useSpeechRecognition({ lang = 'en-IN', onResult } = {}) {
  const [isListening, setIsListening] = useState(false);
  const [interim, setInterim] = useState('');
  const [error, setError] = useState('');
  const recognitionRef = useRef(null);
  const finalTranscriptRef = useRef('');
  const onResultRef = useRef(onResult);
  const supported =
    typeof window !== 'undefined' && Boolean(window.SpeechRecognition || window.webkitSpeechRecognition);

  useEffect(() => {
    onResultRef.current = onResult;
  }, [onResult]);

  useEffect(() => {
    if (!supported) return undefined;

    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    const recognition = new SpeechRecognition();
    recognition.lang = lang;
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.maxAlternatives = 1;

    recognition.onstart = () => {
      setIsListening(true);
      setError('');
      finalTranscriptRef.current = '';
    };

    recognition.onresult = (event) => {
      let interimText = '';
      for (let i = event.resultIndex; i < event.results.length; i += 1) {
        const result = event.results[i];
        if (result.isFinal) {
          finalTranscriptRef.current += `${result[0].transcript} `;
        } else {
          interimText += result[0].transcript;
        }
      }
      setInterim(interimText.trim());
    };

    recognition.onerror = (event) => {
      const messages = {
        'no-speech': 'No speech detected. Try again.',
        'audio-capture': 'Microphone unavailable.',
        'not-allowed': 'Microphone permission was denied.',
        network: 'Network error while dictating.',
      };
      setError(messages[event.error] || `Voice error: ${event.error}`);
      setIsListening(false);
      setInterim('');
    };

    recognition.onend = () => {
      setIsListening(false);
      setInterim('');
      const transcript = finalTranscriptRef.current.trim();
      finalTranscriptRef.current = '';
      if (transcript) onResultRef.current?.(transcript);
    };

    recognitionRef.current = recognition;

    return () => {
      recognition.onresult = null;
      recognition.onend = null;
      recognition.onerror = null;
      try {
        recognition.stop();
      } catch {
        /* already stopped */
      }
      recognitionRef.current = null;
    };
  }, [supported, lang]);

  const start = useCallback(() => {
    if (!supported) {
      setError('Voice input is not supported in this browser.');
      return;
    }
    if (!recognitionRef.current) return;
    finalTranscriptRef.current = '';
    setError('');
    try {
      recognitionRef.current.start();
    } catch {
      setError('Microphone is already active.');
    }
  }, [supported]);

  const stop = useCallback(() => {
    try {
      recognitionRef.current?.stop();
    } catch {
      /* no-op */
    }
  }, []);

  const toggle = useCallback(() => {
    if (isListening) stop();
    else start();
  }, [isListening, start, stop]);

  return { supported, isListening, interim, error, toggle };
}

function MicButton({ listening, supported, onToggle, disabled, label }) {
  if (!supported) return null;
  return (
    <button
      type="button"
      onClick={onToggle}
      disabled={disabled}
      title={listening ? 'Stop dictation' : label || 'Dictate with voice'}
      aria-label={listening ? 'Stop dictation' : label || 'Dictate with voice'}
      aria-pressed={listening}
      className={`absolute right-2 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-lg transition-all ${
        listening
          ? 'bg-[#FFE4E6] text-[#E11D48] ring-2 ring-[#E11D48]/25'
          : 'text-slate-400 hover:bg-[#EFF6FF] hover:text-[#2563EB]'
      } disabled:cursor-not-allowed disabled:opacity-40`}
    >
      {listening ? <MicOff className="h-4 w-4" strokeWidth={2.1} /> : <Mic className="h-4 w-4" strokeWidth={2.1} />}
      {listening && (
        <span className="absolute -right-0.5 -top-0.5 h-2 w-2 animate-pulse rounded-full bg-[#E11D48]" />
      )}
    </button>
  );
}

/* ──────────────────────────────────────────────────────────────────────────
   FORM PRIMITIVES
   ────────────────────────────────────────────────────────────────────────── */

function Field({ label, required = false, action, hint, children, className = '' }) {
  return (
    <div className={`min-w-0 ${className}`}>
      <div className="mb-1.5 flex min-h-[18px] items-center justify-between gap-2">
        <span className="text-[10px] font-extrabold uppercase tracking-[0.13em] text-slate-500">
          {label}
          {required && <span className="ml-1 text-[#E11D48]">*</span>}
        </span>
        {action}
      </div>
      {children}
      {hint && <p className="mt-1.5 text-[10.5px] leading-relaxed text-slate-400">{hint}</p>}
    </div>
  );
}

function VoiceField({
  value,
  onChange,
  onTranscript,
  placeholder,
  label,
  leftIcon: LeftIcon,
  prefix,
  type = 'text',
  disabled = false,
  className = '',
  inputClassName = '',
  ...rest
}) {
  const inputId = useId();
  const { supported, isListening, interim, error, toggle } = useSpeechRecognition({
    onResult: (text) => {
      const next = onTranscript ? onTranscript(text) : text;
      onChange(next);
    },
  });

  return (
    <div className="min-w-0">
      <div
        className={`relative flex h-11 items-center overflow-hidden rounded-xl border bg-slate-50/70 transition focus-within:bg-white focus-within:ring-4 ${
          error
            ? 'border-[#FDA4AF] focus-within:border-[#E11D48] focus-within:ring-[#E11D48]/10'
            : 'border-slate-200 focus-within:border-[#2563EB] focus-within:ring-[#2563EB]/10'
        } ${disabled ? 'cursor-not-allowed bg-slate-100' : ''} ${className}`}
      >
        {prefix ? (
          <div className="flex h-full shrink-0 items-center gap-1.5 border-r border-slate-200 bg-slate-100/80 pl-3 pr-2.5 text-[11px] font-bold text-slate-500">
            {prefix}
          </div>
        ) : null}

        {!prefix && LeftIcon ? (
          <LeftIcon className="pointer-events-none absolute left-3 h-[17px] w-[17px] text-slate-400" strokeWidth={2} />
        ) : null}

        <input
          id={inputId}
          type={type}
          value={value ?? ''}
          onChange={(event) => onChange(event.target.value)}
          placeholder={placeholder}
          disabled={disabled}
          aria-label={label || placeholder}
          className={`h-full min-w-0 flex-1 bg-transparent text-[13px] font-semibold text-slate-900 outline-none placeholder:font-medium placeholder:text-slate-400 disabled:cursor-not-allowed ${
            prefix ? 'pl-2' : LeftIcon ? 'pl-10' : 'pl-3.5'
          } ${supported ? 'pr-11' : 'pr-3.5'} ${inputClassName}`}
          {...rest}
        />

        <MicButton
          listening={isListening}
          supported={supported}
          onToggle={toggle}
          disabled={disabled}
          label={label ? `Dictate ${label}` : 'Dictate with voice'}
        />
      </div>

      {isListening && (
        <div className="mt-1.5 flex items-center gap-1.5 rounded-lg bg-[#FFF1F2] px-2 py-1 text-[10px] font-semibold text-[#BE123C]">
          <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#E11D48]" />
          Listening{interim ? `: ${interim}` : '…'}
        </div>
      )}
      {error && <p className="mt-1.5 text-[10.5px] font-medium text-[#BE123C]">{error}</p>}
    </div>
  );
}

function VoiceTextarea({
  value,
  onChange,
  onTranscript,
  placeholder,
  label,
  rows = 3,
  maxLength = MAX_REMARKS,
  disabled = false,
}) {
  const inputId = useId();
  const { supported, isListening, interim, error, toggle } = useSpeechRecognition({
    onResult: (text) => {
      const next = onTranscript ? onTranscript(text) : text;
      onChange(next);
    },
  });

  return (
    <div>
      <div
        className={`relative rounded-xl border bg-slate-50/70 transition focus-within:bg-white focus-within:ring-4 ${
          error
            ? 'border-[#FDA4AF] focus-within:border-[#E11D48] focus-within:ring-[#E11D48]/10'
            : 'border-slate-200 focus-within:border-[#2563EB] focus-within:ring-[#2563EB]/10'
        }`}
      >
        <textarea
          id={inputId}
          value={value ?? ''}
          onChange={(event) => onChange(event.target.value.slice(0, maxLength))}
          placeholder={placeholder}
          rows={rows}
          maxLength={maxLength}
          disabled={disabled}
          aria-label={label || placeholder}
          className="w-full resize-none rounded-xl bg-transparent px-3.5 py-3 pr-12 text-[13px] font-medium leading-relaxed text-slate-800 outline-none placeholder:text-slate-400"
        />
        {supported && (
          <button
            type="button"
            onClick={toggle}
            disabled={disabled}
            title={isListening ? 'Stop dictation' : 'Dictate remarks'}
            aria-label={isListening ? 'Stop dictation' : 'Dictate remarks'}
            className={`absolute bottom-2.5 right-2.5 flex h-8 w-8 items-center justify-center rounded-lg transition ${
              isListening
                ? 'bg-[#FFE4E6] text-[#E11D48] ring-2 ring-[#E11D48]/25'
                : 'text-slate-400 hover:bg-[#EFF6FF] hover:text-[#2563EB]'
            }`}
          >
            {isListening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
          </button>
        )}
      </div>
      <div className="mt-1.5 flex items-center justify-between gap-3">
        <span className="text-[10.5px] text-slate-400">
          {isListening ? `Listening${interim ? `: ${interim}` : '…'}` : 'Special handling, paperwork or delivery instructions'}
        </span>
        <span className="shrink-0 text-[10px] font-semibold tabular-nums text-slate-400">
          {String(value || '').length}/{maxLength}
        </span>
      </div>
      {error && <p className="mt-1 text-[10.5px] font-medium text-[#BE123C]">{error}</p>}
    </div>
  );
}

function Select({ value, onChange, options, placeholder, className = '', disabled = false }) {
  return (
    <div className={`relative ${className}`}>
      <select
        value={value}
        onChange={(event) => onChange(event.target.value)}
        disabled={disabled}
        className={SELECT_CLASS}
        aria-label={placeholder}
      >
        {placeholder && <option value="">{placeholder}</option>}
        {options.map((option) => {
          const item = typeof option === 'string' ? { value: option, label: option } : option;
          return (
            <option key={item.value} value={item.value}>
              {item.label}
            </option>
          );
        })}
      </select>
      <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
    </div>
  );
}

function SectionCard({ tone = 'blue', step, icon: Icon, title, subtitle, action, children, className = '' }) {
  const palette = CARD_TONES[tone] || CARD_TONES.blue;
  return (
    <section
      className={`group overflow-visible rounded-2xl border border-slate-200/90 border-l-4 bg-white shadow-[0_10px_34px_-22px_rgba(15,41,66,0.35)] transition-shadow hover:shadow-[0_18px_44px_-26px_rgba(15,41,66,0.4)] ${palette.accent} ${palette.ring} ${className}`}
    >
      <header className={`flex items-start gap-3 rounded-tr-[13px] border-b border-slate-100 px-4 py-3.5 sm:px-5 ${palette.header}`}>
        <span className={`mt-0.5 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-white ${palette.icon}`}>
          <Icon className="h-[18px] w-[18px]" strokeWidth={2.1} />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <h2 className="text-[11.5px] font-extrabold uppercase tracking-[0.11em] text-slate-800">{title}</h2>
            {step && (
              <span className={`hidden text-[10px] font-black tabular-nums tracking-widest sm:inline ${palette.step}`}>
                {step}
              </span>
            )}
          </div>
          {subtitle && <p className="mt-0.5 text-[11.5px] font-medium text-slate-500">{subtitle}</p>}
        </div>
        {action && <div className="shrink-0 pt-0.5">{action}</div>}
      </header>
      <div className="p-4 sm:p-5">{children}</div>
    </section>
  );
}

/* ──────────────────────────────────────────────────────────────────────────
   SMART LOCATION AUTOCOMPLETE
   Source A = live Google Places (New API → legacy fallback)
   Source B = instant freight-hub directory, always available.
   ────────────────────────────────────────────────────────────────────────── */

function SuggestionSectionHeader({ icon: Icon, label, count, tone = 'slate' }) {
  const toneClass =
    tone === 'emerald'
      ? 'bg-[#ECFDF5] text-[#047857] ring-[#A7F3D0]'
      : tone === 'rose'
        ? 'bg-[#FFF1F2] text-[#BE123C] ring-[#FECDD3]'
        : 'bg-[#EFF6FF] text-[#1D4ED8] ring-[#BFDBFE]';

  return (
    <div className="flex items-center gap-2 px-2 pb-1.5 pt-2">
      <span className={`inline-flex h-5 w-5 items-center justify-center rounded-md ring-1 ${toneClass}`}>
        <Icon className="h-3 w-3" strokeWidth={2.3} />
      </span>
      <span className="text-[9.5px] font-extrabold uppercase tracking-[0.14em] text-slate-500">{label}</span>
      {typeof count === 'number' && count > 0 && (
        <span className="rounded-full bg-slate-100 px-1.5 py-0.5 text-[9px] font-extrabold tabular-nums text-slate-500">
          {count}
        </span>
      )}
      <span className="ml-1 h-px flex-1 bg-slate-100" />
    </div>
  );
}

function LocationAutocomplete({
  kind,
  label,
  value,
  onChange,
  onPlaceSelect,
  placeholder,
  required = false,
}) {
  const isPickup = kind === 'pickup';
  const containerRef = useRef(null);
  const sessionTokenRef = useRef(null);
  const [open, setOpen] = useState(false);
  const [highlighted, setHighlighted] = useState(-1);
  const [googleItems, setGoogleItems] = useState([]);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [googleError, setGoogleError] = useState('');
  const inputId = useId();

  const { supported, isListening, interim, error: voiceError, toggle } = useSpeechRecognition({
    onResult: (text) => {
      onChange(text.trim());
      setOpen(true);
    },
  });

  const localSuggestions = useMemo(() => filterFreightHubs(value, { limit: 10 }), [value]);
  const options = useMemo(
    () => [
      ...localSuggestions.map((item) => ({ ...item, section: 'hub' })),
      ...googleItems.map((item) => ({ ...item, section: 'google' })),
    ],
    [localSuggestions, googleItems]
  );

  useEffect(() => {
    function handleClickOutside(event) {
      if (containerRef.current && !containerRef.current.contains(event.target)) {
        setOpen(false);
        setHighlighted(-1);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  useEffect(() => {
    setHighlighted(-1);
  }, [value]);

  useEffect(() => {
    if (!open) return undefined;
    const query = value.trim();
    if (query.length < 2) {
      setGoogleItems([]);
      setGoogleLoading(false);
      setGoogleError('');
      return undefined;
    }

    let cancelled = false;
    setGoogleLoading(true);
    setGoogleError('');

    const timer = setTimeout(async () => {
      try {
        const results = await fetchGooglePredictions(query, sessionTokenRef);
        if (!cancelled) {
          setGoogleItems(results.slice(0, 5));
          setGoogleError('');
        }
      } catch (error) {
        if (!cancelled) {
          setGoogleItems([]);
          setGoogleError(error?.message || 'Google Places unavailable');
        }
      } finally {
        if (!cancelled) setGoogleLoading(false);
      }
    }, 260);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [value, open]);

  const chooseSuggestion = useCallback(
    async (suggestion) => {
      if (!suggestion) return;
      setOpen(false);
      setHighlighted(-1);

      if (suggestion.type === 'hub') {
        onChange(suggestion.fullText);
        onPlaceSelect({
          address: suggestion.fullText,
          city: suggestion.city,
          state: suggestion.state,
          pincode: suggestion.pin,
          lat: suggestion.lat,
          lng: suggestion.lng,
          source: 'hub',
          category: suggestion.category,
        });
        return;
      }

      onChange(suggestion.fullText || suggestion.title);
      onPlaceSelect({
        address: suggestion.fullText || suggestion.title,
        city: suggestion.mainText || '',
        state: '',
        lat: null,
        lng: null,
        source: 'google',
      });

      try {
        const details = await resolveGooglePlace(suggestion.placeId, sessionTokenRef.current);
        if (details?.address) {
          onChange(details.address);
          onPlaceSelect({ ...details, pincode: '', source: 'google' });
        }
      } catch {
        // Keep the typed prediction — editing must never be blocked by details.
      } finally {
        sessionTokenRef.current = null;
      }
    },
    [onChange, onPlaceSelect]
  );

  const handleKeyDown = useCallback(
    (event) => {
      if (event.key === 'ArrowDown') {
        event.preventDefault();
        setOpen(true);
        setHighlighted((previous) => {
          if (!options.length) return -1;
          return (previous + 1) % options.length;
        });
      } else if (event.key === 'ArrowUp') {
        event.preventDefault();
        setOpen(true);
        setHighlighted((previous) => {
          if (!options.length) return -1;
          return previous <= 0 ? options.length - 1 : previous - 1;
        });
      } else if (event.key === 'Enter') {
        if (open && highlighted >= 0 && options[highlighted]) {
          event.preventDefault();
          chooseSuggestion(options[highlighted]);
        } else if (open) {
          setOpen(false);
        }
      } else if (event.key === 'Escape') {
        setOpen(false);
        setHighlighted(-1);
      }
    },
    [open, highlighted, options, chooseSuggestion]
  );

  const showDropdown = open;
  const accent = isPickup
    ? {
        badge: 'from-[#34D399] to-[#047857] shadow-[0_0_0_4px_rgba(5,150,105,0.12)]',
        ring: 'focus-within:border-[#059669] focus-within:ring-[#059669]/10',
        icon: 'bg-[#ECFDF5] text-[#059669] ring-[#A7F3D0]',
        chip: 'bg-[#ECFDF5] text-[#047857] ring-1 ring-[#A7F3D0]',
      }
    : {
        badge: 'from-[#FB7185] to-[#BE123C] shadow-[0_0_0_4px_rgba(225,29,72,0.12)]',
        ring: 'focus-within:border-[#E11D48] focus-within:ring-[#E11D48]/10',
        icon: 'bg-[#FFF1F2] text-[#E11D48] ring-[#FECDD3]',
        chip: 'bg-[#FFF1F2] text-[#BE123C] ring-1 ring-[#FECDD3]',
      };

  return (
    <div className="relative min-w-0" ref={containerRef}>
      <Field label={label} required={required}>
        <div
          className={`relative flex h-12 items-center overflow-hidden rounded-xl border bg-slate-50/70 transition focus-within:bg-white focus-within:ring-4 ${
            voiceError ? 'border-[#FDA4AF]' : 'border-slate-200'
          } ${accent.ring}`}
        >
          <span
            className={`ml-2 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-gradient-to-br text-[11px] font-black text-white ${accent.badge}`}
          >
            {isPickup ? 'A' : 'B'}
          </span>
          <input
            id={inputId}
            type="text"
            value={value}
            onChange={(event) => {
              onChange(event.target.value);
              setOpen(true);
            }}
            onFocus={() => setOpen(true)}
            onKeyDown={handleKeyDown}
            placeholder={placeholder}
            autoComplete="off"
            aria-label={label}
            aria-expanded={showDropdown}
            aria-controls={`${inputId}-suggestions`}
            className="h-full min-w-0 flex-1 bg-transparent pl-2.5 pr-2 text-[13px] font-semibold text-slate-900 outline-none placeholder:font-medium placeholder:text-slate-400"
          />
          {googleLoading && (
            <Loader2 className="mr-1 h-4 w-4 shrink-0 animate-spin text-[#2563EB]" aria-hidden="true" />
          )}
          <MicButton
            listening={isListening}
            supported={supported}
            onToggle={toggle}
            label={`Dictate ${label}`}
          />
        </div>
        {isListening && (
          <div className="mt-1.5 flex items-center gap-1.5 rounded-lg bg-[#FFF1F2] px-2 py-1 text-[10px] font-semibold text-[#BE123C]">
            <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#E11D48]" />
            Listening{interim ? `: ${interim}` : '…'}
          </div>
        )}
        {voiceError && <p className="mt-1 text-[10.5px] font-medium text-[#BE123C]">{voiceError}</p>}
      </Field>

      {showDropdown && (
        <div
          id={`${inputId}-suggestions`}
          className="absolute left-0 right-0 top-full z-50 mt-2 overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-xl"
        >
          <div className="max-h-[380px] overflow-y-auto overscroll-contain p-1.5">
            {localSuggestions.length > 0 && (
              <>
                <SuggestionSectionHeader
                  icon={Warehouse}
                  label="Nearby hubs & industrial zones"
                  count={localSuggestions.length}
                  tone={isPickup ? 'emerald' : 'rose'}
                />
                {localSuggestions.map((suggestion, index) => {
                  const isHighlighted = highlighted === index;
                  return (
                    <button
                      key={suggestion.id}
                      type="button"
                      onClick={() => chooseSuggestion(suggestion)}
                      onMouseEnter={() => setHighlighted(index)}
                      className={`flex w-full items-start gap-2.5 rounded-xl px-2 py-2.5 text-left transition ${
                        isHighlighted ? 'bg-[#EFF6FF] ring-1 ring-inset ring-[#BFDBFE]' : 'hover:bg-[#F8FAFC]'
                      }`}
                      role="option"
                      aria-selected={isHighlighted}
                    >
                      <span className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ring-1 ${accent.icon}`}>
                        <MapPin className="h-4 w-4" strokeWidth={2.2} />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[12.5px] font-bold text-slate-900">
                          {suggestion.title}
                        </span>
                        <span className="mt-1 flex flex-wrap items-center gap-1.5">
                          <span
                            className={`rounded-full px-1.5 py-0.5 text-[9px] font-extrabold uppercase tracking-wide ${
                              HUB_TONE_CLASSES[suggestion.tone] || HUB_TONE_CLASSES.blue
                            }`}
                          >
                            {suggestion.category}
                          </span>
                          <span className="text-[10px] font-medium text-slate-500">
                            {suggestion.city}, {suggestion.state} · {suggestion.pin}
                          </span>
                        </span>
                      </span>
                      <span className={`mt-0.5 shrink-0 rounded-md px-1.5 py-1 text-[8.5px] font-extrabold uppercase tracking-wide ${accent.chip}`}>
                        {suggestion.distanceTag}
                      </span>
                    </button>
                  );
                })}
              </>
            )}

            {value.trim().length >= 2 && (
              <SuggestionSectionHeader
                icon={Globe2}
                label="Google Maps results"
                count={googleItems.length}
                tone={isPickup ? 'emerald' : 'rose'}
              />
            )}

            {googleLoading && (
              <div className="space-y-2 px-2 py-2" role="status" aria-label="Loading Google Places">
                {[0, 1].map((index) => (
                  <div key={index} className="flex items-center gap-2.5">
                    <div className="h-8 w-8 animate-pulse rounded-lg bg-slate-100" />
                    <div className="flex-1 space-y-1.5">
                      <div className="h-2.5 w-3/4 animate-pulse rounded bg-slate-100" />
                      <div className="h-2 w-1/2 animate-pulse rounded bg-slate-100" />
                    </div>
                  </div>
                ))}
              </div>
            )}

            {!googleLoading && googleItems.length > 0 && (
              <div className="space-y-0.5">
                {googleItems.map((suggestion, index) => {
                  const optionIndex = localSuggestions.length + index;
                  const isHighlighted = highlighted === optionIndex;
                  return (
                    <button
                      key={suggestion.id}
                      type="button"
                      onClick={() => chooseSuggestion(suggestion)}
                      onMouseEnter={() => setHighlighted(optionIndex)}
                      className={`flex w-full items-start gap-2.5 rounded-xl px-2 py-2.5 text-left transition ${
                        isHighlighted ? 'bg-[#EFF6FF] ring-1 ring-inset ring-[#BFDBFE]' : 'hover:bg-[#F8FAFC]'
                      }`}
                      role="option"
                      aria-selected={isHighlighted}
                    >
                      <span className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ring-1 ${accent.icon}`}>
                        <MapPin className="h-4 w-4" strokeWidth={2.2} />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[12.5px] font-bold text-slate-900">
                          {suggestion.mainText || suggestion.title}
                        </span>
                        {suggestion.secondaryText && (
                          <span className="mt-0.5 block truncate text-[10.5px] font-medium text-slate-500">
                            {suggestion.secondaryText}
                          </span>
                        )}
                      </span>
                      <ArrowUpRight className="mt-1 h-3.5 w-3.5 shrink-0 text-slate-300" />
                    </button>
                  );
                })}
              </div>
            )}

            {!googleLoading && googleError && (
              <p className="px-2 py-2 text-[10.5px] leading-relaxed text-slate-400">
                Live Google search is paused. The Bihar hub directory above still works instantly.
              </p>
            )}

            {!localSuggestions.length && !googleLoading && !googleItems.length && (
              <div className="mx-1 my-2 rounded-xl border border-dashed border-slate-200 bg-slate-50/80 px-3 py-4 text-center">
                <MapPin className="mx-auto h-5 w-5 text-slate-300" />
                <p className="mt-1.5 text-[11.5px] font-bold text-slate-600">No directory match</p>
                <p className="mt-0.5 text-[10.5px] text-slate-400">
                  Keep this address and press Enter — the route engine will resolve it.
                </p>
              </div>
            )}
          </div>

          <div className="flex items-center justify-between gap-2 border-t border-slate-100 bg-[#F8FAFC] px-3 py-1.5">
            <span className="flex items-center gap-1.5 text-[9.5px] font-semibold uppercase tracking-wide text-slate-400">
              <Sparkles className="h-3 w-3 text-[#F59E0B]" />
              Bihar freight directory + live Google
            </span>
            <span className="hidden text-[9px] font-semibold text-slate-300 sm:inline">
              ↑↓ navigate · Enter select
            </span>
          </div>
        </div>
      )}
    </div>
  );
}

/* ──────────────────────────────────────────────────────────────────────────
   LIVE ROUTE MAP
   ────────────────────────────────────────────────────────────────────────── */

function MapFallback({ pickup, drop, distance, reason }) {
  return (
    <div className="relative h-[240px] w-full overflow-hidden bg-gradient-to-br from-[#0F2942] via-[#173B61] to-[#1E40AF]">
      <div
        className="absolute inset-0 opacity-30"
        style={{
          backgroundImage:
            'linear-gradient(rgba(255,255,255,0.12) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.12) 1px, transparent 1px)',
          backgroundSize: '34px 34px',
        }}
      />
      <div className="absolute -left-16 top-6 h-44 w-44 rounded-full bg-[#2563EB]/35 blur-3xl" />
      <div className="absolute -right-10 bottom-0 h-40 w-40 rounded-full bg-[#F59E0B]/20 blur-3xl" />

      <svg className="absolute inset-0 h-full w-full" viewBox="0 0 400 240" fill="none" aria-hidden="true">
        <path d="M40 184C92 166 110 118 154 120c51 2 60 58 112 40 32-11 44-45 82-55" stroke="rgba(255,255,255,0.18)" strokeWidth="10" strokeLinecap="round" />
        <path d="M40 184C92 166 110 118 154 120c51 2 60 58 112 40 32-11 44-45 82-55" stroke="#FCD34D" strokeWidth="2.5" strokeLinecap="round" strokeDasharray="8 9" />
      </svg>

      <span className="absolute left-7 bottom-10 inline-flex h-8 w-8 items-center justify-center rounded-full bg-gradient-to-br from-[#34D399] to-[#047857] text-[11px] font-black text-white shadow-[0_0_0_5px_rgba(5,150,105,0.18)]">A</span>
      <span className="absolute right-7 top-14 inline-flex h-8 w-8 items-center justify-center rounded-full bg-gradient-to-br from-[#FB7185] to-[#BE123C] text-[11px] font-black text-white shadow-[0_0_0_5px_rgba(225,29,72,0.18)]">B</span>

      <div className="absolute inset-x-3 top-3 rounded-xl border border-white/20 bg-white/10 px-3 py-2 backdrop-blur-md">
        <div className="flex items-center gap-2">
          <span className="h-2 w-2 shrink-0 rounded-full bg-[#34D399] ring-2 ring-[#34D399]/25" />
          <span className="min-w-0 flex-1 truncate text-[10.5px] font-bold text-white">{shortenPlace(pickup, 24)}</span>
          <ArrowRight className="h-3 w-3 shrink-0 text-white/50" />
          <span className="h-2 w-2 shrink-0 rounded-full bg-[#FB7185] ring-2 ring-[#FB7185]/25" />
          <span className="min-w-0 flex-1 truncate text-right text-[10.5px] font-bold text-white">{shortenPlace(drop, 24)}</span>
        </div>
      </div>

      <div className="absolute inset-x-4 bottom-3 flex items-end justify-between gap-3">
        <span className="rounded-full border border-white/15 bg-white/10 px-2.5 py-1 text-[9px] font-extrabold uppercase tracking-[0.14em] text-emerald-200 backdrop-blur">
          Route preview
        </span>
        {distance ? (
          <span className="rounded-lg bg-[#F59E0B] px-2 py-1 text-[10px] font-extrabold tabular-nums text-[#0F2942] shadow-lg">
            {Number(distance).toLocaleString('en-IN')} km
          </span>
        ) : (
          <span className="max-w-[190px] text-right text-[9.5px] font-medium leading-snug text-white/50">{reason}</span>
        )}
      </div>
    </div>
  );
}

function RouteMap({ pickupLocation, dropLocation, pickupPlace, dropPlace, distance, apiKeyMissing }) {
  const mapNodeRef = useRef(null);
  const mapRef = useRef(null);
  const directionsServiceRef = useRef(null);
  const directionsRendererRef = useRef(null);
  const fallbackPolylineRef = useRef(null);
  const markersRef = useRef([]);
  const [mapReady, setMapReady] = useState(false);
  const [mapError, setMapError] = useState('');

  useEffect(() => {
    if (apiKeyMissing) {
      setMapError('missing-key');
      return undefined;
    }

    let active = true;

    async function init() {
      try {
        const google = await loadGoogleMapsSDK();
        if (!active || !mapNodeRef.current) return;
        if (!google?.maps) {
          setMapError('Google Maps SDK did not initialise');
          return;
        }

        const map = new google.maps.Map(mapNodeRef.current, {
          center: { lat: 25.5941, lng: 85.1376 },
          zoom: 8,
          disableDefaultUI: true,
          zoomControl: true,
          zoomControlOptions: { position: google.maps.ControlPosition.RIGHT_BOTTOM },
          mapTypeControl: false,
          streetViewControl: false,
          fullscreenControl: false,
          gestureHandling: 'cooperative',
          styles: [
            { featureType: 'all', elementType: 'geometry', stylers: [{ color: '#EAF0F8' }] },
            { featureType: 'all', elementType: 'labels.text.fill', stylers: [{ color: '#64748B' }] },
            { featureType: 'all', elementType: 'labels.text.stroke', stylers: [{ color: '#FFFFFF' }, { weight: 2 }] },
            { featureType: 'road', elementType: 'geometry', stylers: [{ color: '#FFFFFF' }] },
            { featureType: 'road', elementType: 'geometry.stroke', stylers: [{ color: '#CBD5E1' }] },
            { featureType: 'road.highway', elementType: 'geometry.fill', stylers: [{ color: '#DBEAFE' }] },
            { featureType: 'road.highway', elementType: 'geometry.stroke', stylers: [{ color: '#BFDBFE' }] },
            { featureType: 'water', elementType: 'geometry', stylers: [{ color: '#BAE6FD' }] },
            { featureType: 'poi.park', elementType: 'geometry', stylers: [{ color: '#D1FAE5' }] },
            { featureType: 'poi', elementType: 'geometry', stylers: [{ color: '#F1F5F9' }] },
            { featureType: 'transit', stylers: [{ visibility: 'off' }] },
          ],
        });

        mapRef.current = map;
        directionsServiceRef.current = new google.maps.DirectionsService();
        directionsRendererRef.current = new google.maps.DirectionsRenderer({
          map,
          suppressMarkers: true,
          preserveViewport: true,
          polylineOptions: {
            strokeColor: '#2563EB',
            strokeWeight: 5,
            strokeOpacity: 0.92,
          },
        });

        if (active) {
          setMapReady(true);
          setMapError('');
        }
      } catch (error) {
        if (active) setMapError(error?.message || 'Map unavailable');
      }
    }

    init();

    return () => {
      active = false;
      markersRef.current.forEach((marker) => marker.setMap(null));
      markersRef.current = [];
      if (fallbackPolylineRef.current) {
        fallbackPolylineRef.current.setMap(null);
        fallbackPolylineRef.current = null;
      }
      if (directionsRendererRef.current) {
        directionsRendererRef.current.setMap(null);
        directionsRendererRef.current = null;
      }
      directionsServiceRef.current = null;
      mapRef.current = null;
    };
  }, [apiKeyMissing]);

  useEffect(() => {
    if (!mapReady || !window.google?.maps) return undefined;
    const google = window.google;
    const map = mapRef.current;
    const renderer = directionsRendererRef.current;
    const service = directionsServiceRef.current;
    if (!map || !renderer || !service) return undefined;

    let cancelled = false;

    const clearMarkers = () => {
      markersRef.current.forEach((marker) => marker.setMap(null));
      markersRef.current = [];
    };

    const clearFallbackPolyline = () => {
      if (fallbackPolylineRef.current) {
        fallbackPolylineRef.current.setMap(null);
        fallbackPolylineRef.current = null;
      }
    };

    const addMarker = (position, type) => {
      if (!position) return;
      const isOrigin = type === 'origin';
      const marker = new google.maps.Marker({
        position,
        map,
        title: isOrigin ? 'Pickup' : 'Drop',
        icon: {
          path: google.maps.SymbolPath.CIRCLE,
          scale: 9,
          fillColor: isOrigin ? '#059669' : '#E11D48',
          fillOpacity: 1,
          strokeColor: '#FFFFFF',
          strokeWeight: 3,
        },
        label: {
          text: isOrigin ? 'A' : 'B',
          color: '#FFFFFF',
          fontSize: '10px',
          fontWeight: '800',
        },
      });
      markersRef.current.push(marker);
    };

    const fitRoute = (origin, destination) => {
      const bounds = new google.maps.LatLngBounds();
      bounds.extend(origin);
      bounds.extend(destination);
      map.fitBounds(bounds, { top: 54, right: 26, bottom: 34, left: 26 });
    };

    const renderFallbackLine = (origin, destination) => {
      clearFallbackPolyline();
      const line = new google.maps.Polyline({
        map,
        path: [origin, destination],
        strokeColor: '#2563EB',
        strokeOpacity: 0.85,
        strokeWeight: 4,
        icons: [
          {
            icon: { path: 'M 0,-1 0,1', strokeOpacity: 1, scale: 3, strokeColor: '#2563EB' },
            offset: '0',
            repeat: '14px',
          },
        ],
      });
      fallbackPolylineRef.current = line;
      fitRoute(origin, destination);
    };

    const pickupText = pickupLocation.trim();
    const dropText = dropLocation.trim();

    clearMarkers();
    clearFallbackPolyline();
    renderer.setDirections({ routes: [] });

    if (!pickupText && !dropText) {
      addMarker(pickupPlace?.lat ? { lat: pickupPlace.lat, lng: pickupPlace.lng } : null, 'origin');
      addMarker(dropPlace?.lat ? { lat: dropPlace.lat, lng: dropPlace.lng } : null, 'drop');
      map.setCenter({ lat: 25.5941, lng: 85.1376 });
      map.setZoom(8);
      return undefined;
    }

    if (!pickupText || !dropText) {
      if (pickupPlace?.lat) addMarker({ lat: pickupPlace.lat, lng: pickupPlace.lng }, 'origin');
      if (dropPlace?.lat) addMarker({ lat: dropPlace.lat, lng: dropPlace.lng }, 'drop');
      return undefined;
    }

    if (pickupPlace?.lat) addMarker({ lat: pickupPlace.lat, lng: pickupPlace.lng }, 'origin');
    if (dropPlace?.lat) addMarker({ lat: dropPlace.lat, lng: dropPlace.lng }, 'drop');

    service.route(
      {
        origin: pickupText,
        destination: dropText,
        travelMode: google.maps.TravelMode.DRIVING,
      },
      (result, status) => {
        if (cancelled) return;
        if (status === 'OK' && result?.routes?.[0]) {
          renderer.setDirections(result);
          clearFallbackPolyline();
          const leg = result.routes[0].legs?.[0];
          const lastLeg = result.routes[0].legs?.[result.routes[0].legs.length - 1];
          if (leg?.start_location && lastLeg?.end_location) {
            clearMarkers();
            addMarker(leg.start_location, 'origin');
            addMarker(lastLeg.end_location, 'drop');
            fitRoute(leg.start_location, lastLeg.end_location);
          }
        } else if (pickupPlace?.lat && dropPlace?.lat) {
          renderFallbackLine(
            { lat: pickupPlace.lat, lng: pickupPlace.lng },
            { lat: dropPlace.lat, lng: dropPlace.lng }
          );
        }
      }
    );

    return () => {
      cancelled = true;
    };
  }, [mapReady, pickupLocation, dropLocation, pickupPlace, dropPlace]);

  return (
    <div className="overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-[0_12px_34px_-24px_rgba(15,41,66,0.45)]">
      <div className="flex items-center justify-between gap-3 border-b border-slate-100 bg-gradient-to-r from-[#EFF6FF] via-white to-[#ECFDF5] px-3.5 py-2.5">
        <div className="flex min-w-0 items-center gap-2">
          <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-[#2563EB] to-[#1E40AF] text-white shadow-[0_6px_14px_-6px_rgba(37,99,235,0.7)]">
            <Navigation className="h-3.5 w-3.5" strokeWidth={2.3} />
          </span>
          <div className="min-w-0">
            <p className="text-[10px] font-extrabold uppercase tracking-[0.12em] text-slate-700">Live route map</p>
            <p className="truncate text-[9.5px] font-medium text-slate-400">Bihar freight corridor telemetry</p>
          </div>
        </div>
        <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-[#A7F3D0] bg-[#ECFDF5] px-2 py-1 text-[8.5px] font-extrabold uppercase tracking-wide text-[#047857]">
          <span className="relative flex h-1.5 w-1.5">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[#10B981] opacity-60" />
            <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-[#059669]" />
          </span>
          Live
        </span>
      </div>

      <div className="relative h-[240px] w-full overflow-hidden bg-[#EAF0F8]">
        {apiKeyMissing || (mapError && mapError !== 'missing-key') ? (
          <MapFallback
            pickup={pickupLocation}
            drop={dropLocation}
            distance={distance}
            reason={
              apiKeyMissing
                ? 'Add VITE_GOOGLE_MAPS_API_KEY to enable the live map.'
                : 'Google Maps could not load; route fields remain editable.'
            }
          />
        ) : (
          <>
            <div ref={mapNodeRef} className="h-full w-full" />
            {!(pickupLocation || dropLocation) && (
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                <div className="rounded-xl border border-white/70 bg-white/85 px-4 py-3 text-center shadow-lg backdrop-blur">
                  <MapPin className="mx-auto h-5 w-5 text-[#2563EB]" strokeWidth={2} />
                  <p className="mt-1 text-[11.5px] font-bold text-slate-700">Enter pickup &amp; drop</p>
                  <p className="mt-0.5 text-[9.5px] text-slate-400">Live polyline and telemetry appear here</p>
                </div>
              </div>
            )}
            {(pickupLocation || dropLocation) && (
              <div className="pointer-events-none absolute inset-x-2.5 top-2.5 rounded-xl border border-white/60 bg-white/90 px-2.5 py-2 shadow-md backdrop-blur-md">
                <div className="flex items-center gap-1.5">
                  <span className="inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-[#059669] text-[8px] font-black text-white">A</span>
                  <span className="min-w-0 flex-1 truncate text-[9.5px] font-bold text-slate-700">
                    {shortenPlace(pickupLocation, 34)}
                  </span>
                </div>
                <div className="mt-1 flex items-center gap-1.5 border-t border-slate-100 pt-1">
                  <span className="inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-[#E11D48] text-[8px] font-black text-white">B</span>
                  <span className="min-w-0 flex-1 truncate text-[9.5px] font-bold text-slate-700">
                    {shortenPlace(dropLocation, 34)}
                  </span>
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}

/* ──────────────────────────────────────────────────────────────────────────
   SIDEBAR WIDGETS
   ────────────────────────────────────────────────────────────────────────── */

function MetricTile({ icon: Icon, label, value, helper, tone }) {
  const tones = {
    emerald: {
      shell: 'border-[#A7F3D0] bg-gradient-to-br from-[#ECFDF5] to-white',
      icon: 'bg-[#D1FAE5] text-[#047857]',
      value: 'text-[#065F46]',
    },
    blue: {
      shell: 'border-[#BFDBFE] bg-gradient-to-br from-[#EFF6FF] to-white',
      icon: 'bg-[#DBEAFE] text-[#1D4ED8]',
      value: 'text-[#1E3A8A]',
    },
    amber: {
      shell: 'border-[#FDE68A] bg-gradient-to-br from-[#FFFBEB] to-white',
      icon: 'bg-[#FEF3C7] text-[#B45309]',
      value: 'text-[#92400E]',
    },
  };
  const palette = tones[tone] || tones.blue;

  return (
    <div className={`min-w-0 rounded-xl border p-2.5 shadow-[0_2px_10px_-8px_rgba(15,41,66,0.3)] ${palette.shell}`}>
      <div className="flex items-center gap-1.5">
        <span className={`inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-md ${palette.icon}`}>
          <Icon className="h-3 w-3" strokeWidth={2.3} />
        </span>
        <span className="truncate text-[8px] font-extrabold uppercase tracking-[0.09em] text-slate-500">{label}</span>
      </div>
      <p className={`mt-1.5 truncate text-[14px] font-black tabular-nums leading-none ${palette.value}`}>{value}</p>
      {helper && <p className="mt-1 truncate text-[8.5px] font-medium text-slate-400">{helper}</p>}
    </div>
  );
}

function RateEstimator({
  vehicle,
  distance,
  quoteValue,
  quoteEdited,
  autoQuote,
  rawQuote,
  minApplied,
  onQuoteChange,
  onResetQuote,
}) {
  const hasInputs = Boolean(vehicle && distance > 0);
  const numericQuote = Number(String(quoteValue ?? '').replace(/,/g, ''));
  const displayValue =
    quoteValue === '' || !Number.isFinite(numericQuote) ? '' : numericQuote.toLocaleString('en-IN');

  return (
    <div className="relative overflow-hidden rounded-2xl border border-white/10 bg-gradient-to-br from-[#0F2942] via-[#15345B] to-[#1E3A8A] p-4 text-white shadow-[0_22px_48px_-24px_rgba(15,41,66,0.85)]">
      <div className="pointer-events-none absolute -right-10 -top-12 h-36 w-36 rounded-full bg-[#F59E0B]/20 blur-3xl" />
      <div className="pointer-events-none absolute -bottom-16 -left-12 h-40 w-40 rounded-full bg-[#2563EB]/30 blur-3xl" />

      <div className="relative flex items-start justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-[#F59E0B] text-[#0F2942] shadow-[0_0_22px_rgba(245,158,11,0.45)]">
            <Sparkles className="h-4 w-4" strokeWidth={2.4} />
          </span>
          <div>
            <p className="text-[9px] font-extrabold uppercase tracking-[0.14em] text-[#FCD34D]">Live freight rate estimator</p>
            <p className="text-[9px] font-medium text-white/50">Distance × vehicle rate · editable</p>
          </div>
        </div>
        <span
          className={`shrink-0 rounded-full border px-2 py-0.5 text-[8px] font-extrabold uppercase tracking-wide ${
            quoteEdited
              ? 'border-[#FCD34D]/40 bg-[#F59E0B]/20 text-[#FDE68A]'
              : 'border-[#6EE7B7]/30 bg-[#059669]/25 text-[#A7F3D0]'
          }`}
        >
          {quoteEdited ? 'Manual' : 'Auto'}
        </span>
      </div>

      <div className="relative mt-3 flex items-center gap-2 rounded-lg border border-white/10 bg-white/[0.06] px-2.5 py-1.5">
        <Truck className="h-3.5 w-3.5 shrink-0 text-white/60" />
        <span className="min-w-0 flex-1 truncate text-[10px] font-semibold text-white/75">
          {vehicle ? `${vehicle.label} · ${vehicle.capacity} t · ${vehicle.dims}` : 'No vehicle selected'}
        </span>
        {vehicle && (
          <span className="shrink-0 text-[9px] font-bold text-[#FCD34D]">
            ₹{vehicle.rate}/km
          </span>
        )}
      </div>

      <div className="relative mt-3">
        <p className="mb-1 text-[9px] font-extrabold uppercase tracking-[0.13em] text-white/50">Estimated customer quote</p>
        <div
          className={`flex items-end gap-2 rounded-xl border px-3 py-2 transition ${
            hasInputs
              ? 'border-white/15 bg-white/10 focus-within:border-[#F59E0B]/70 focus-within:ring-2 focus-within:ring-[#F59E0B]/20'
              : 'border-white/10 bg-white/[0.04]'
          }`}
        >
          <span className="text-[22px] font-bold leading-none text-[#FCD34D]">₹</span>
          <input
            type="text"
            inputMode="numeric"
            value={displayValue}
            onChange={(event) => onQuoteChange(digitsOnly(event.target.value, 9))}
            disabled={!hasInputs}
            placeholder="—"
            aria-label="Estimated customer quote"
            className="w-full min-w-0 bg-transparent text-[28px] font-black leading-none tracking-tight text-white outline-none placeholder:text-white/25 disabled:cursor-not-allowed"
          />
          <span className="shrink-0 pb-0.5 text-[8px] font-bold uppercase tracking-wider text-white/40">INR</span>
        </div>
        <p className="mt-1 text-[9px] text-white/40">
          {hasInputs
            ? `Customer view: ${formatINR(quoteValue || autoQuote)} · excl. GST`
            : 'Select a vehicle and add route distance to unlock the quote.'}
        </p>
      </div>

      <div className="relative mt-3 space-y-1.5 rounded-xl border border-white/10 bg-black/15 p-2.5 text-[10px]">
        <div className="flex items-center justify-between gap-2">
          <span className="text-white/55">
            {distance ? `${Number(distance).toLocaleString('en-IN')} km` : 'Distance'}
            {vehicle ? ` × ₹${vehicle.rate}/km` : ''}
          </span>
          <span className="font-bold tabular-nums text-white/80">{rawQuote > 0 ? formatINR(rawQuote) : '—'}</span>
        </div>
        {minApplied && (
          <div className="flex items-center justify-between gap-2 text-[#FDE68A]">
            <span>Minimum base charge</span>
            <span className="font-bold tabular-nums">{formatINR(vehicle?.minimum)}</span>
          </div>
        )}
        <div className="flex items-center justify-between gap-2 border-t border-white/10 pt-1.5">
          <span className="text-[9px] font-extrabold uppercase tracking-wide text-white/60">Indicative total</span>
          <span className="text-[12px] font-black tabular-nums text-[#FCD34D]">{formatINR(autoQuote)}</span>
        </div>
      </div>

      {quoteEdited && autoQuote > 0 && (
        <button
          type="button"
          onClick={onResetQuote}
          className="relative mt-2 inline-flex items-center gap-1 rounded-md bg-white/10 px-2 py-1 text-[9px] font-bold text-white/75 transition hover:bg-white/15 hover:text-white"
        >
          <RotateCcw className="h-2.5 w-2.5" /> Use auto-calculated quote
        </button>
      )}

      <p className="relative mt-2 text-[8.5px] leading-relaxed text-white/35">
        Indicative estimator. Final quote is confirmed by operations after route &amp; load verification.
      </p>
    </div>
  );
}

/* ──────────────────────────────────────────────────────────────────────────
   NICHE UI PIECES
   ────────────────────────────────────────────────────────────────────────── */

function CustomerChip({ party, active, onSelect }) {
  return (
    <button
      type="button"
      onClick={() => onSelect(party)}
      className={`group flex min-w-0 items-center gap-2 rounded-xl border px-2.5 py-2 text-left transition ${
        active
          ? 'border-[#2563EB] bg-[#EFF6FF] shadow-[0_0_0_3px_rgba(37,99,235,0.10)]'
          : 'border-slate-200 bg-white hover:border-[#BFDBFE] hover:bg-[#F8FAFC]'
      }`}
    >
      <span
        className={`inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br text-[9px] font-black text-white ${party.tint}`}
      >
        {initials(party.name)}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[11px] font-bold text-slate-800">{party.name}</span>
        <span className="block truncate text-[9px] font-medium text-slate-400">{party.contact}</span>
      </span>
      {active && <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[#2563EB]" strokeWidth={2.4} />}
    </button>
  );
}

function SourceOption({ source, active, onSelect }) {
  const Icon = source.icon;
  return (
    <button
      type="button"
      onClick={() => onSelect(source.value)}
      aria-pressed={active}
      className={`flex min-w-0 items-center gap-2 rounded-xl border px-2.5 py-2 text-left transition ${
        active
          ? 'border-[#2563EB] bg-[#EFF6FF] shadow-[0_0_0_3px_rgba(37,99,235,0.10)]'
          : 'border-slate-200 bg-white hover:border-[#BFDBFE] hover:bg-[#F8FAFC]'
      }`}
    >
      <span className={`inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ring-1 ${source.tile}`}>
        <Icon className="h-3.5 w-3.5" strokeWidth={2.2} />
      </span>
      <span className="min-w-0">
        <span className={`block truncate text-[11px] font-bold ${active ? 'text-[#1D4ED8]' : 'text-slate-700'}`}>
          {source.label}
        </span>
        <span className="block truncate text-[8.5px] font-medium text-slate-400">{source.helper}</span>
      </span>
      {active && <Check className="ml-auto h-3 w-3 shrink-0 text-[#2563EB]" strokeWidth={3} />}
    </button>
  );
}

function VehicleCard({ vehicle, active, onSelect }) {
  return (
    <button
      type="button"
      onClick={() => onSelect(vehicle)}
      aria-pressed={active}
      className={`group relative flex h-full min-w-0 flex-col rounded-2xl border p-2.5 text-left transition-all duration-200 ${
        active
          ? 'border-[#4F46E5] bg-[#EEF2FF] shadow-[0_0_0_3px_rgba(79,70,229,0.10),0_12px_22px_-18px_rgba(79,70,229,0.65)]'
          : 'border-slate-200 bg-white hover:-translate-y-0.5 hover:border-[#C7D2FE] hover:bg-[#F8FAFC] hover:shadow-lg'
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <span className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-white ${vehicle.iconTint}`}>
          <Truck className="h-4 w-4" strokeWidth={2.1} />
        </span>
        {active ? (
          <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-[#4F46E5] text-white shadow-sm">
            <Check className="h-3 w-3" strokeWidth={3} />
          </span>
        ) : (
          <span className="rounded-full bg-slate-100 px-1.5 py-0.5 text-[8.5px] font-extrabold text-slate-500">
            {vehicle.capacity} t
          </span>
        )}
      </div>
      <p className={`mt-2 truncate text-[11.5px] font-extrabold ${active ? 'text-[#3730A3]' : 'text-slate-800'}`}>
        {vehicle.label}
      </p>
      <p className="mt-0.5 truncate text-[9px] font-medium text-slate-400">{vehicle.tagline}</p>
      <div className="mt-auto flex items-center justify-between gap-1 pt-2">
        <span className="rounded-md bg-white/80 px-1.5 py-0.5 text-[8.5px] font-bold text-slate-500 ring-1 ring-slate-200/80">
          {vehicle.dims}
        </span>
        <span className={`text-[9px] font-extrabold ${active ? 'text-[#4F46E5]' : 'text-[#4338CA]'}`}>
          ₹{vehicle.rate}/km
        </span>
      </div>
    </button>
  );
}

function WhatsAppPreview({ open, onClose, message, phone, onCopy, copyLabel }) {
  useEffect(() => {
    if (!open) return undefined;
    const handleKey = (event) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', handleKey);
    return () => document.removeEventListener('keydown', handleKey);
  }, [open, onClose]);

  useEffect(() => {
    if (!open) return undefined;
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previous;
    };
  }, [open]);

  if (!open) return null;

  const whatsappLink = `https://wa.me/${phone ? `91${phone}` : ''}?text=${encodeURIComponent(message)}`;

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-label="WhatsApp quote preview">
      <button
        type="button"
        onClick={onClose}
        className="absolute inset-0 bg-[#0F2942]/65 backdrop-blur-sm"
        aria-label="Close WhatsApp preview"
      />
      <div className="relative z-10 w-full max-w-md overflow-hidden rounded-2xl border border-white/20 bg-white shadow-2xl">
        <div className="relative overflow-hidden bg-gradient-to-r from-[#059669] via-[#047857] to-[#065F46] p-4 text-white">
          <div className="absolute -right-8 -top-10 h-28 w-28 rounded-full bg-white/10 blur-2xl" />
          <div className="relative flex items-center gap-2.5">
            <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-white/15 ring-1 ring-white/25 backdrop-blur">
              <MessageCircle className="h-4.5 w-4.5" strokeWidth={2.2} />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-[13px] font-extrabold">Share quote on WhatsApp</p>
              <p className="text-[10px] text-white/70">Preview exactly what the customer receives.</p>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-white/70 transition hover:bg-white/15 hover:text-white"
              aria-label="Close"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="p-4">
          <div className="max-h-[300px] overflow-y-auto whitespace-pre-wrap rounded-xl border border-slate-200 bg-[#F8FAFC] p-3.5 text-[11px] font-medium leading-relaxed text-slate-700">
            {message}
          </div>
          {!phone && (
            <div className="mt-2.5 flex items-start gap-2 rounded-lg border border-[#FDE68A] bg-[#FFFBEB] px-2.5 py-2 text-[10px] font-medium text-[#92400E]">
              <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              Add a 10-digit mobile number to open the customer chat directly. You can still share the text.
            </div>
          )}
          <div className="mt-3 grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={onCopy}
              className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white text-[11px] font-bold text-slate-600 transition hover:bg-slate-50"
            >
              <Copy className="h-3.5 w-3.5" /> {copyLabel}
            </button>
            <a
              href={whatsappLink}
              target="_blank"
              rel="noreferrer"
              className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-[#059669] to-[#047857] text-[11px] font-bold text-white shadow-md transition hover:from-[#047857] hover:to-[#065F46]"
            >
              <Send className="h-3.5 w-3.5" /> Open WhatsApp
            </a>
          </div>
          <p className="mt-2 text-center text-[9px] text-slate-400">
            A copy of the indicative quote can be shared before the final quotation.
          </p>
        </div>
      </div>
    </div>
  );
}

/* ──────────────────────────────────────────────────────────────────────────
   MAIN PAGE
   ────────────────────────────────────────────────────────────────────────── */

function createInitialForm() {
  return {
    partyName: '',
    contactPerson: '',
    mobileNumber: '',
    enquirySource: 'DIRECT',
    pickupLocation: '',
    dropLocation: '',
    tripType: 'ONE_WAY',
    distance: '',
    goodsDescription: '',
    quantity: '',
    quantityUnit: 'pcs',
    lengthSpec: '',
    lengthUnit: 'ft',
    totalWeight: '',
    weightUnit: 'tons',
    vehicleType: '',
    vehicleSize: '',
    tripDate: todayInput(),
    expectedDelivery: '',
    remarks: '',
  };
}

export default function AdminCreateEnquiry() {
  const navigate = useNavigate();

  const [enquiryNumber] = useState(null);
  const [enquiryDate, setEnquiryDate] = useState(() => todayInput());
  const [form, setForm] = useState(createInitialForm);

  const [pickupPlace, setPickupPlace] = useState(null);
  const [dropPlace, setDropPlace] = useState(null);
  const [baseDistanceKm, setBaseDistanceKm] = useState(null);
  const [baseDistanceSource, setBaseDistanceSource] = useState(null);
  const [durationMinutes, setDurationMinutes] = useState(null);
  const [distanceStatus, setDistanceStatus] = useState('idle');
  const [distanceManual, setDistanceManual] = useState(false);
  const [distanceLoading, setDistanceLoading] = useState(false);

  const [partyOpen, setPartyOpen] = useState(false);
  const [quoteEdited, setQuoteEdited] = useState(false);
  const [quoteInput, setQuoteInput] = useState('');

  const [savedDraft, setSavedDraft] = useState(null);
  const [lastSaved, setLastSaved] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [validationErrors, setValidationErrors] = useState([]);
  const [submitError, setSubmitError] = useState('');
  const [toast, setToast] = useState(null);
  const [waOpen, setWaOpen] = useState(false);
  const [copied, setCopied] = useState(false);

  const partyBoxRef = useRef(null);
  const formTopRef = useRef(null);
  const routeSequenceRef = useRef(0);
  const formRef = useRef(form);
  const placesRef = useRef({ pickup: null, drop: null });
  const distanceManualRef = useRef(false);

  const hasMapsKey = Boolean(import.meta.env.VITE_GOOGLE_MAPS_API_KEY);

  /* ── Refs stay in sync for debounced/async route work ─────────────────── */
  useEffect(() => {
    formRef.current = form;
  }, [form]);

  useEffect(() => {
    placesRef.current = { pickup: pickupPlace, drop: dropPlace };
  }, [pickupPlace, dropPlace]);

  useEffect(() => {
    distanceManualRef.current = distanceManual;
  }, [distanceManual]);

  const showToast = useCallback((message, tone = 'success') => {
    setToast({ id: Date.now(), message, tone });
  }, []);

  useEffect(() => {
    if (!toast) return undefined;
    const timer = setTimeout(() => setToast(null), 4200);
    return () => clearTimeout(timer);
  }, [toast]);

  /* ── Draft recovery on mount ──────────────────────────────────────────── */
  useEffect(() => {
    try {
      const raw = localStorage.getItem(DRAFT_STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (parsed?.form) {
        setSavedDraft(parsed);
        if (parsed.savedAt) {
          const savedAt = new Date(parsed.savedAt);
          if (!Number.isNaN(savedAt.getTime())) setLastSaved(savedAt);
        }
      }
    } catch {
      /* corrupt or unavailable storage is non-fatal */
    }
  }, []);

  /* ── Click-outside for the party quick-search ─────────────────────────── */
  useEffect(() => {
    function handleClickOutside(event) {
      if (partyBoxRef.current && !partyBoxRef.current.contains(event.target)) {
        setPartyOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  /* ── Derived pricing / utilisation / route telemetry ──────────────────── */
  const selectedVehicle = useMemo(
    () => VEHICLES.find((vehicle) => vehicle.value === form.vehicleType) || null,
    [form.vehicleType]
  );

  const liveDistance = useMemo(() => {
    const value = Number(form.distance);
    return Number.isFinite(value) && value > 0 ? value : null;
  }, [form.distance]);

  const effectiveDuration = useMemo(() => {
    if (!durationMinutes) return null;
    return durationMinutes * (form.tripType === 'ROUND_TRIP' ? 2 : 1);
  }, [durationMinutes, form.tripType]);

  const transitMode = useMemo(
    () => getTransitMode(liveDistance, durationMinutes, form.tripType),
    [liveDistance, durationMinutes, form.tripType]
  );

  const weightTons = useMemo(
    () => weightToTons(form.totalWeight, form.weightUnit),
    [form.totalWeight, form.weightUnit]
  );

  const loadPercent = useMemo(() => {
    if (!selectedVehicle || !weightTons) return 0;
    return (weightTons / selectedVehicle.capacity) * 100;
  }, [selectedVehicle, weightTons]);

  const loadTone = useMemo(() => {
    if (!selectedVehicle) {
      return {
        key: 'neutral',
        bar: 'from-[#93C5FD] to-[#2563EB]',
        text: 'text-slate-500',
        badge: 'bg-slate-100 text-slate-500',
        label: 'Select a vehicle',
      };
    }
    if (!weightTons) {
      return {
        key: 'empty',
        bar: 'from-[#CBD5E1] to-[#94A3B8]',
        text: 'text-slate-500',
        badge: 'bg-slate-100 text-slate-500',
        label: 'Awaiting weight',
      };
    }
    if (loadPercent > 100) {
      return {
        key: 'over',
        bar: 'from-[#FB7185] to-[#E11D48]',
        text: 'text-[#BE123C]',
        badge: 'bg-[#FFE4E6] text-[#BE123C]',
        label: 'Overload',
      };
    }
    if (loadPercent >= 85) {
      return {
        key: 'high',
        bar: 'from-[#FBBF24] to-[#F59E0B]',
        text: 'text-[#B45309]',
        badge: 'bg-[#FEF3C7] text-[#92400E]',
        label: 'Near capacity',
      };
    }
    return {
      key: 'safe',
      bar: 'from-[#34D399] to-[#059669]',
      text: 'text-[#047857]',
      badge: 'bg-[#D1FAE5] text-[#047857]',
      label: 'Safe load',
    };
  }, [selectedVehicle, loadPercent, weightTons]);

  const quoteRate = selectedVehicle?.rate || 0;
  const quoteMinimum = selectedVehicle?.minimum || 0;
  const rawQuote = liveDistance && selectedVehicle ? liveDistance * quoteRate : 0;
  const minApplied = rawQuote > 0 && rawQuote < quoteMinimum;
  const autoQuote = rawQuote > 0 ? Math.max(quoteMinimum, Math.ceil(rawQuote / 100) * 100) : 0;
  const quoteValue = quoteEdited ? quoteInput : autoQuote > 0 ? String(autoQuote) : '';
  const finalQuote = Math.max(0, Number(quoteValue) || 0);
  const quoteReady = Boolean(selectedVehicle && liveDistance && finalQuote > 0);

  const filteredParties = useMemo(() => {
    const query = form.partyName.trim().toLowerCase();
    if (!query) return PARTY_DIRECTORY;
    return PARTY_DIRECTORY.filter((party) =>
      `${party.name} ${party.contact} ${party.mobile}`.toLowerCase().includes(query)
    );
  }, [form.partyName]);

  const coreComplete = Boolean(
    form.partyName.trim() &&
      form.contactPerson.trim() &&
      form.mobileNumber.length === 10 &&
      form.pickupLocation.trim() &&
      form.dropLocation.trim() &&
      form.goodsDescription.trim() &&
      form.tripDate &&
      form.vehicleType
  );

  const statusMeta = {
    idle: { label: 'Awaiting route', classes: 'border-slate-200 bg-white text-slate-500', dot: 'bg-slate-300' },
    calculating: { label: 'Calculating route…', classes: 'border-[#BFDBFE] bg-[#EFF6FF] text-[#1D4ED8]', dot: 'bg-[#2563EB]' },
    auto: { label: 'Live Google Route', classes: 'border-[#A7F3D0] bg-[#ECFDF5] text-[#047857]', dot: 'bg-[#059669]' },
    estimated: { label: 'Directory estimate', classes: 'border-[#FDE68A] bg-[#FFFBEB] text-[#92400E]', dot: 'bg-[#F59E0B]' },
    manual: { label: 'Manual override', classes: 'border-[#BAE6FD] bg-[#F0F9FF] text-[#0369A1]', dot: 'bg-[#0284C7]' },
  };
  const statusBadge = statusMeta[distanceStatus] || statusMeta.idle;

  const waMessage = useMemo(() => {
    const cargo = form.goodsDescription.trim() || 'Cargo to be confirmed';
    const weight = formatWeight(form.totalWeight, form.weightUnit);
    const route =
      form.pickupLocation.trim() && form.dropLocation.trim()
        ? `${form.pickupLocation.trim()} → ${form.dropLocation.trim()}`
        : 'Route to be confirmed';
    const vehicle = selectedVehicle?.label || form.vehicleType || 'Vehicle to be confirmed';
    const quoteLine = finalQuote > 0 ? formatINR(finalQuote) : 'Rate on request';
    const enquiryLine = enquiryNumber ? [`🧾 Enquiry: ${enquiryNumber}`] : [];
    return [
      `Namaste ${form.partyName.trim() || 'ji'} 🙏`,
      '',
      'Here is your transport enquiry from *Bihar Transport*:',
      '',
      ...enquiryLine,
      `📍 Route: ${route}`,
      `📦 Cargo: ${cargo}${weight ? ` · ${weight}` : ''}`,
      `🚛 Vehicle: ${vehicle}`,
      `📅 Pickup: ${formatDisplayDate(form.tripDate) || 'To be confirmed'}`,
      `🛣️ Distance: ${liveDistance ? `${liveDistance.toLocaleString('en-IN')} km` : 'To be confirmed'}`,
      `💰 Indicative quote: ${quoteLine}`,
      '',
      'This is an indicative quote and is subject to final confirmation after route and load verification.',
      '',
      'Bihar Transport — Safe Journey, Stronger Bihar',
    ].join('\n');
  }, [
    form.partyName,
    form.pickupLocation,
    form.dropLocation,
    form.goodsDescription,
    form.totalWeight,
    form.weightUnit,
    form.tripDate,
    form.vehicleType,
    selectedVehicle,
    finalQuote,
    enquiryNumber,
    liveDistance,
  ]);

  /* ── Basic field updates ──────────────────────────────────────────────── */
  const handleChange = useCallback((field, value) => {
    setForm((previous) => ({ ...previous, [field]: value }));
  }, []);

  const handleLocationTextChange = useCallback((field, value) => {
    setForm((previous) => ({ ...previous, [field]: value }));
    if (field === 'pickupLocation') {
      setPickupPlace((previous) => (previous && previous.address !== value ? null : previous));
    } else if (field === 'dropLocation') {
      setDropPlace((previous) => (previous && previous.address !== value ? null : previous));
    }
  }, []);

  const handlePlaceSelect = useCallback((kind, place) => {
    if (kind === 'pickup') setPickupPlace(place);
    else setDropPlace(place);
  }, []);

  const selectParty = useCallback((party) => {
    setForm((previous) => ({
      ...previous,
      partyName: party.name,
      contactPerson: party.contact,
      mobileNumber: digitsOnly(party.mobile),
    }));
    setPartyOpen(false);
  }, []);

  const selectVehicle = useCallback((vehicle) => {
    setForm((previous) => ({
      ...previous,
      vehicleType: vehicle.value,
      vehicleSize: vehicle.defaultSize,
    }));
  }, []);

  const toggleInstruction = useCallback((instruction) => {
    setForm((previous) => {
      const line = `• ${instruction}`;
      const lines = previous.remarks.split('\n');
      const present = lines.some((item) => item.trim() === line || item.trim() === instruction);
      if (present) {
        return {
          ...previous,
          remarks: lines
            .filter((item) => item.trim() !== line && item.trim() !== instruction)
            .join('\n')
            .trim(),
        };
      }
      return {
        ...previous,
        remarks: [previous.remarks.trim(), line].filter(Boolean).join('\n').slice(0, MAX_REMARKS),
      };
    });
  }, []);

  /* ── Distance handling ────────────────────────────────────────────────── */
  const applyRouteResult = useCallback((km, minutes, source) => {
    const roundedKm = Math.max(1, Math.round(km));
    setBaseDistanceKm(roundedKm);
    setBaseDistanceSource(source);
    setDurationMinutes(Math.max(1, Math.round(minutes || 0)));
    setDistanceLoading(false);
    if (distanceManualRef.current) {
      setDistanceStatus('manual');
      return;
    }
    setDistanceStatus(source === 'google' ? 'auto' : 'estimated');
    setForm((previous) => ({
      ...previous,
      distance: String(
        Math.max(1, Math.round(roundedKm * (previous.tripType === 'ROUND_TRIP' ? 2 : 1)))
      ),
    }));
  }, []);

  const calculateRoute = useCallback(
    async (pickupText, dropText, sequence) => {
      const pickup = placesRef.current.pickup;
      const drop = placesRef.current.drop;
      const estimate = directoryRouteEstimate(pickup, drop);

      setDistanceLoading(true);
      setDistanceStatus('calculating');

      // Optimistic directory estimate: map + km are useful before Google replies.
      if (estimate) {
        setBaseDistanceKm(estimate.km);
        setBaseDistanceSource('estimated');
        setDurationMinutes(estimate.minutes);
        if (!distanceManualRef.current) {
          setForm((previous) => ({
            ...previous,
            distance: String(
              Math.max(1, Math.round(estimate.km * (previous.tripType === 'ROUND_TRIP' ? 2 : 1)))
            ),
          }));
        }
      }

      if (!hasMapsKey) {
        if (estimate) {
          applyRouteResult(estimate.km, estimate.minutes, 'estimated');
        } else {
          setDistanceLoading(false);
          setDistanceStatus(distanceManualRef.current ? 'manual' : 'idle');
        }
        return;
      }

      try {
        const google = await loadGoogleMapsSDK();
        const service = new google.maps.DirectionsService();
        const result = await new Promise((resolve, reject) => {
          service.route(
            {
              origin: pickupText,
              destination: dropText,
              travelMode: google.maps.TravelMode.DRIVING,
            },
            (response, status) => {
              if (status === 'OK' && response?.routes?.[0]) resolve(response);
              else reject(new Error(`Directions failed: ${status}`));
            }
          );
        });

        if (sequence !== routeSequenceRef.current) return;
        const route = result.routes[0];
        const legs = route.legs || [];
        const meters = legs.reduce((sum, leg) => sum + (leg.distance?.value || 0), 0);
        const seconds = legs.reduce((sum, leg) => sum + (leg.duration?.value || 0), 0);
        applyRouteResult(Math.max(1, meters / 1000), Math.max(1, seconds / 60), 'google');
      } catch {
        if (sequence !== routeSequenceRef.current) return;
        if (estimate) {
          applyRouteResult(estimate.km, estimate.minutes, 'estimated');
        } else {
          setDistanceLoading(false);
          setDistanceStatus(distanceManualRef.current ? 'manual' : 'idle');
        }
      }
    },
    [applyRouteResult, hasMapsKey]
  );

  useEffect(() => {
    const pickupText = form.pickupLocation.trim();
    const dropText = form.dropLocation.trim();

    if (pickupText.length < 3 || dropText.length < 3) {
      routeSequenceRef.current += 1;
      setDistanceLoading(false);
      setBaseDistanceKm(null);
      setBaseDistanceSource(null);
      setDurationMinutes(null);
      setDistanceStatus(distanceManualRef.current ? 'manual' : 'idle');
      if (!distanceManualRef.current) {
        setForm((previous) => (previous.distance ? { ...previous, distance: '' } : previous));
      }
      return undefined;
    }

    routeSequenceRef.current += 1;
    const sequence = routeSequenceRef.current;
    const timer = setTimeout(() => {
      calculateRoute(pickupText, dropText, sequence);
    }, 420);

    return () => clearTimeout(timer);
  }, [form.pickupLocation, form.dropLocation, calculateRoute]);

  useEffect(() => {
    if (distanceManualRef.current || !baseDistanceKm) return;
    setForm((previous) => {
      const nextDistance = String(
        Math.max(1, Math.round(baseDistanceKm * (previous.tripType === 'ROUND_TRIP' ? 2 : 1)))
      );
      if (previous.distance === nextDistance) return previous;
      return { ...previous, distance: nextDistance };
    });
    if (baseDistanceSource) {
      setDistanceStatus(baseDistanceSource === 'google' ? 'auto' : 'estimated');
    }
  }, [form.tripType, baseDistanceKm, baseDistanceSource]);

  const handleDistanceChange = useCallback(
    (value) => {
      const clean = digitsOnly(value, 6);
      if (!clean) {
        setDistanceManual(false);
        distanceManualRef.current = false;
        if (baseDistanceKm) {
          setForm((previous) => ({
            ...previous,
            distance: String(
              Math.max(1, Math.round(baseDistanceKm * (previous.tripType === 'ROUND_TRIP' ? 2 : 1)))
            ),
          }));
          setDistanceStatus(baseDistanceSource === 'google' ? 'auto' : 'estimated');
        } else {
          setForm((previous) => ({ ...previous, distance: '' }));
          setDistanceStatus('idle');
        }
        return;
      }
      distanceManualRef.current = true;
      setDistanceManual(true);
      setDistanceStatus('manual');
      setForm((previous) => ({ ...previous, distance: clean }));
    },
    [baseDistanceKm, baseDistanceSource]
  );

  const handleDistanceReset = useCallback(() => {
    if (!baseDistanceKm) return;
    distanceManualRef.current = false;
    setDistanceManual(false);
    setForm((previous) => ({
      ...previous,
      distance: String(
        Math.max(1, Math.round(baseDistanceKm * (previous.tripType === 'ROUND_TRIP' ? 2 : 1)))
      ),
    }));
    setDistanceStatus(baseDistanceSource === 'google' ? 'auto' : 'estimated');
  }, [baseDistanceKm, baseDistanceSource]);

  const handleSwapRoute = useCallback(() => {
    setForm((previous) => ({
      ...previous,
      pickupLocation: previous.dropLocation,
      dropLocation: previous.pickupLocation,
    }));
    setPickupPlace(dropPlace);
    setDropPlace(pickupPlace);
    distanceManualRef.current = false;
    setDistanceManual(false);
  }, [dropPlace, pickupPlace]);

  const applyQuickRoute = useCallback((route) => {
    const from = findHubById(route.fromId);
    const to = findHubById(route.toId);
    if (!from || !to) return;

    setForm((previous) => ({
      ...previous,
      pickupLocation: from.fullText,
      dropLocation: to.fullText,
    }));
    setPickupPlace({
      address: from.fullText,
      city: from.city,
      state: from.state,
      pincode: from.pin,
      lat: from.lat,
      lng: from.lng,
      source: 'hub',
    });
    setDropPlace({
      address: to.fullText,
      city: to.city,
      state: to.state,
      pincode: to.pin,
      lat: to.lat,
      lng: to.lng,
      source: 'hub',
    });
    distanceManualRef.current = false;
    setDistanceManual(false);
    setDistanceStatus('calculating');
    showToast(`${route.label} loaded — tracing route`, 'info');
  }, [showToast]);

  /* ── Draft + WhatsApp + submit ────────────────────────────────────────── */
  const handleSaveDraft = useCallback(() => {
    const draft = {
      form,
      pickupPlace,
      dropPlace,
      enquiryDate,
      quoteEdited,
      quoteInput,
      savedAt: new Date().toISOString(),
    };
    try {
      localStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(draft));
      setSavedDraft(null);
      setLastSaved(new Date());
      showToast('Draft saved on this device. It can be restored when you return.', 'success');
    } catch {
      showToast('Could not save the draft in this browser.', 'error');
    }
  }, [form, pickupPlace, dropPlace, enquiryDate, quoteEdited, quoteInput, showToast]);

  const handleRestoreDraft = useCallback(() => {
    if (!savedDraft?.form) return;
    setForm({ ...createInitialForm(), ...savedDraft.form });
    setPickupPlace(savedDraft.pickupPlace || null);
    setDropPlace(savedDraft.dropPlace || null);
    setEnquiryDate(savedDraft.enquiryDate || todayInput());
    setQuoteEdited(Boolean(savedDraft.quoteEdited));
    setQuoteInput(savedDraft.quoteInput || '');
    setSavedDraft(null);
    setDistanceManual(false);
    distanceManualRef.current = false;
    showToast('Draft restored. Review the details and continue.', 'success');
  }, [savedDraft, showToast]);

  const handleDismissDraft = useCallback(() => {
    try {
      localStorage.removeItem(DRAFT_STORAGE_KEY);
    } catch {
      /* ignore */
    }
    setSavedDraft(null);
  }, []);

  const validate = useCallback(() => {
    const errors = [];
    if (!form.partyName.trim()) errors.push('Party name is required.');
    if (!form.contactPerson.trim()) errors.push('Contact person is required.');
    if (form.mobileNumber.length !== 10) errors.push('Enter a valid 10-digit mobile number.');
    if (!form.pickupLocation.trim()) errors.push('Pickup location is required.');
    if (!form.dropLocation.trim()) errors.push('Drop location is required.');
    if (
      form.pickupLocation.trim() &&
      form.dropLocation.trim() &&
      form.pickupLocation.trim().toLowerCase() === form.dropLocation.trim().toLowerCase()
    ) {
      errors.push('Pickup and drop locations cannot be the same.');
    }
    if (!form.goodsDescription.trim()) errors.push('Goods description is required.');
    if (!form.tripDate) errors.push('Trip date is required.');
    if (!form.vehicleType) errors.push('Select a preferred vehicle.');
    return errors;
  }, [form]);

  const buildPayload = useCallback(
    () => ({
      customer_name: form.partyName.trim(),
      customer_mobile: digitsOnly(form.mobileNumber),
      customer_email: '',
      intake_channel: form.enquirySource,
      source: 'ADMIN_PANEL',
      pickup_location: form.pickupLocation.trim(),
      pickup_address: form.pickupLocation.trim(),
      pickup_latitude: pickupPlace?.lat ?? null,
      pickup_longitude: pickupPlace?.lng ?? null,
      drop_location: form.dropLocation.trim(),
      drop_address: form.dropLocation.trim(),
      drop_latitude: dropPlace?.lat ?? null,
      drop_longitude: dropPlace?.lng ?? null,
      distance_km: liveDistance,
      material: form.goodsDescription.trim(),
      quantity: Number(form.quantity) || null,
      quantity_unit: form.quantityUnit,
      weight: Number(form.totalWeight) || null,
      weight_unit: form.weightUnit,
      goods_category: '',
      fragile: false,
      special_instructions: form.remarks.trim() || null,
      pickup_date: form.tripDate,
      pickup_time: '09:00:00',
      requested_vehicle_name: selectedVehicle?.label || form.vehicleType,
      estimated_price_min: finalQuote || null,
      estimated_price_max: finalQuote || null,
    }),
    [form, pickupPlace, dropPlace, liveDistance, selectedVehicle, finalQuote]
  );

  const handleContinueToQuote = useCallback(async () => {
    const errors = validate();
    setValidationErrors(errors);
    setSubmitError('');
    if (errors.length) {
      formTopRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      return;
    }

    setSubmitting(true);
    try {
      const response = await enquiryAPI.create(buildPayload());
      const created = response?.data?.data || {};
      const createdId =
        created.enquiryId ?? created.enquiry_id ?? created.enquiry?.enquiry_id ?? null;
      const createdRef =
        created.enquiryNumber ||
        created.enquiry_number ||
        created.reference_code ||
        createdId;

      try {
        localStorage.removeItem(DRAFT_STORAGE_KEY);
      } catch {
        /* ignore */
      }

      navigate(createdRef ? `/admin/enquiries/${createdRef}/give-rate` : '/admin/enquiries');
    } catch (error) {
      const validationDetail = error?.response?.data?.details?.[0]?.message;
      const message =
        validationDetail ||
        error?.response?.data?.message ||
        error?.response?.data?.error ||
        (error?._isTimeout
          ? 'The request timed out. Please retry — your form has not been lost.'
          : 'Could not create the enquiry. Please check the connection and retry.');
      setSubmitError(message);
    } finally {
      setSubmitting(false);
    }
  }, [validate, buildPayload, navigate]);

  const handleQuoteChange = useCallback((value) => {
    setQuoteEdited(true);
    setQuoteInput(value);
  }, []);

  const handleQuoteReset = useCallback(() => {
    setQuoteEdited(false);
    setQuoteInput('');
  }, []);

  const handleCopyWhatsApp = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(waMessage);
      setCopied(true);
      showToast('WhatsApp message copied to clipboard.', 'success');
      setTimeout(() => setCopied(false), 1800);
    } catch {
      showToast('Clipboard access was blocked by the browser.', 'error');
    }
  }, [waMessage, showToast]);

  const lastSavedText = useMemo(() => {
    if (!lastSaved) return 'No local draft saved yet';
    return `Draft saved ${lastSaved.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}`;
  }, [lastSaved]);

  const savedDraftTime = useMemo(() => {
    if (!savedDraft?.savedAt) return '';
    const date = new Date(savedDraft.savedAt);
    if (Number.isNaN(date.getTime())) return '';
    return date.toLocaleString('en-IN', {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    });
  }, [savedDraft]);

  const currentSource = ENQUIRY_SOURCES.find((source) => source.value === form.enquirySource);
  const weightDisplay = formatWeight(form.totalWeight, form.weightUnit);

  return (
    <AdminShell workspace activeKey="enquiries" navItems={DEFAULT_NAV_ITEMS}>
      <div className="min-h-[calc(100vh-60px)]" style={PAGE_BG_STYLE}>
        <div ref={formTopRef} className="mx-auto w-full max-w-[1560px] px-3 pb-28 pt-4 sm:px-5 sm:pb-10 lg:px-7">
          {/* ── Breadcrumb + back ─────────────────────────────────────────── */}
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => navigate('/admin/enquiries')}
              className="inline-flex items-center gap-1.5 rounded-lg px-1 py-1 text-[11px] font-bold text-slate-500 transition hover:text-[#0F2942]"
            >
              <ArrowLeft className="h-3.5 w-3.5" strokeWidth={2.4} />
              Back to enquiries
            </button>
            <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.1em] text-slate-400">
              <span>Workspace</span>
              <ChevronRight className="h-3 w-3 text-slate-300" />
              <span>Enquiries</span>
              <ChevronRight className="h-3 w-3 text-slate-300" />
              <span className="text-[#0F2942]">New Enquiry</span>
            </div>
          </div>

          {/* ── Gradient command banner ───────────────────────────────────── */}
          <section className="relative overflow-hidden rounded-2xl bg-gradient-to-r from-[#0F2942] via-[#173B61] to-[#1E40AF] p-5 text-white shadow-lg sm:p-6">
            <div className="pointer-events-none absolute -right-20 -top-24 h-64 w-64 rounded-full bg-[#F59E0B]/20 blur-3xl" />
            <div className="pointer-events-none absolute -bottom-28 left-1/3 h-64 w-80 rounded-full bg-[#2563EB]/40 blur-3xl" />
            <div
              className="pointer-events-none absolute inset-0 opacity-[0.07]"
              style={{
                backgroundImage:
                  'linear-gradient(rgba(255,255,255,0.7) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.7) 1px, transparent 1px)',
                backgroundSize: '28px 28px',
              }}
            />

            <div className="relative flex flex-col gap-5 xl:flex-row xl:items-start xl:justify-between">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 text-[9.5px] font-extrabold uppercase tracking-[0.16em] text-white/45">
                  <span>Workspace</span>
                  <ChevronRight className="h-2.5 w-2.5" />
                  <span>Enquiries</span>
                  <ChevronRight className="h-2.5 w-2.5" />
                  <span className="text-[#FCD34D]">New Enquiry</span>
                </div>
                <h1 className="mt-2 text-[26px] font-black leading-tight tracking-[-0.025em] sm:text-[30px]">
                  New Transport Enquiry
                </h1>
                <p className="mt-1 max-w-xl text-[12.5px] font-medium leading-relaxed text-white/65">
                  Capture shipment specs, verify route telemetry &amp; generate instant rate quote.
                </p>
                <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[10px] font-semibold text-white/55">
                  <span className="inline-flex items-center gap-1.5">
                    <MapPin className="h-3 w-3 text-[#6EE7B7]" /> Bihar freight desk
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <Globe2 className="h-3 w-3 text-[#93C5FD]" /> Pan-India routing
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <ShieldCheck className="h-3 w-3 text-[#FCD34D]" /> Operator verified intake
                  </span>
                </div>
              </div>

              <div className="flex w-full max-w-[480px] flex-col gap-3 xl:items-end">
                <div className="flex flex-wrap items-center gap-2 xl:justify-end">
                  <span className="inline-flex items-center gap-1.5 rounded-lg bg-[#F59E0B] px-2.5 py-1.5 text-[10.5px] font-black tracking-wide text-[#0F2942] shadow-[0_8px_18px_-8px_rgba(245,158,11,0.9)]">
                    <Hash className="h-3 w-3" strokeWidth={2.6} />
                    {enquiryNumber || '—'}
                  </span>
                  <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-white/15 bg-white/10 px-2 py-1 text-[10px] font-bold text-white/80 backdrop-blur transition hover:bg-white/15">
                    <CalendarDays className="h-3 w-3 text-[#93C5FD]" />
                    <input
                      type="date"
                      value={enquiryDate}
                      onChange={(event) => setEnquiryDate(event.target.value)}
                      aria-label="Enquiry date"
                      className="w-[104px] cursor-pointer bg-transparent text-[10px] font-bold text-white outline-none [color-scheme:dark]"
                    />
                  </label>
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-[#6EE7B7]/30 bg-[#059669]/25 px-2.5 py-1 text-[9px] font-extrabold uppercase tracking-[0.12em] text-[#A7F3D0]">
                    <span className="relative flex h-1.5 w-1.5">
                      <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[#6EE7B7] opacity-75" />
                      <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-[#34D399]" />
                    </span>
                    New Enquiry
                  </span>
                </div>

                <div className="grid w-full grid-cols-3 gap-1.5 rounded-xl border border-white/10 bg-white/[0.06] p-1.5 backdrop-blur">
                  {[
                    { n: 1, label: 'Shipment Specs', state: 'active' },
                    { n: 2, label: 'Rate Quote', state: 'todo' },
                    { n: 3, label: 'Dispatch', state: 'todo' },
                  ].map((step) => (
                    <div
                      key={step.n}
                      className={`rounded-lg px-2 py-1.5 transition ${
                        step.state === 'active'
                          ? 'bg-white text-[#0F2942] shadow-sm'
                          : 'text-white/50'
                      }`}
                    >
                      <div className="flex items-center gap-1.5">
                        <span
                          className={`inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full text-[8.5px] font-black ${
                            step.state === 'active'
                              ? 'bg-gradient-to-br from-[#2563EB] to-[#1E40AF] text-white'
                              : 'bg-white/10 text-white/60'
                          }`}
                        >
                          {step.n}
                        </span>
                        <span className="truncate text-[8.5px] font-extrabold uppercase tracking-wide">
                          {step.label}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </section>

          {/* ── Saved draft recovery ──────────────────────────────────────── */}
          {savedDraft && (
            <div className="mt-4 flex flex-col gap-2.5 rounded-xl border border-[#FDE68A] bg-gradient-to-r from-[#FFFBEB] to-[#FEFCE8] px-3.5 py-3 shadow-sm sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-start gap-2.5">
                <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#FEF3C7] text-[#B45309]">
                  <FileText className="h-4 w-4" strokeWidth={2.1} />
                </span>
                <div className="min-w-0">
                  <p className="text-[11.5px] font-extrabold text-[#92400E]">Unfinished draft found</p>
                  <p className="mt-0.5 text-[10.5px] font-medium text-[#B45309]/80">
                    {savedDraft.form?.partyName || 'Untitled party'} · saved {savedDraftTime || 'earlier'}
                  </p>
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <button
                  type="button"
                  onClick={handleDismissDraft}
                  className="inline-flex h-8 items-center rounded-lg border border-[#FDE68A] bg-white/70 px-2.5 text-[10px] font-bold text-[#92400E] transition hover:bg-white"
                >
                  Discard
                </button>
                <button
                  type="button"
                  onClick={handleRestoreDraft}
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#F59E0B] px-2.5 text-[10px] font-extrabold text-[#0F2942] shadow-sm transition hover:bg-[#FBBF24]"
                >
                  <RotateCcw className="h-3 w-3" /> Restore draft
                </button>
              </div>
            </div>
          )}

          {/* ── Validation / submit errors ────────────────────────────────── */}
          {(validationErrors.length > 0 || submitError) && (
            <div
              role="alert"
              className="mt-4 flex items-start gap-2.5 rounded-xl border border-[#FDA4AF] bg-gradient-to-r from-[#FFF1F2] to-white px-3.5 py-3 shadow-sm"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#E11D48]" strokeWidth={2.2} />
              <div className="min-w-0 flex-1">
                <p className="text-[11.5px] font-extrabold text-[#9F1239]">
                  {submitError ? 'Enquiry could not be saved' : 'Almost there — a few details need attention'}
                </p>
                {submitError ? (
                  <p className="mt-0.5 text-[10.5px] font-medium text-[#BE123C]">{submitError}</p>
                ) : (
                  <ul className="mt-1 grid gap-0.5 sm:grid-cols-2">
                    {validationErrors.map((message) => (
                      <li key={message} className="text-[10.5px] font-medium text-[#BE123C]">
                        • {message}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
              <button
                type="button"
                onClick={() => {
                  setValidationErrors([]);
                  setSubmitError('');
                }}
                className="shrink-0 rounded-md p-1 text-[#BE123C]/60 transition hover:bg-[#FFE4E6] hover:text-[#BE123C]"
                aria-label="Dismiss errors"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {/* ── Quick routes ──────────────────────────────────────────────── */}
          <div className="mt-4 flex flex-wrap items-center gap-2 rounded-xl border border-slate-200/80 bg-white/70 px-3 py-2.5 shadow-[0_4px_16px_-14px_rgba(15,41,66,0.4)] backdrop-blur">
            <span className="inline-flex items-center gap-1.5 text-[9px] font-extrabold uppercase tracking-[0.13em] text-slate-500">
              <Zap className="h-3.5 w-3.5 text-[#F59E0B]" strokeWidth={2.4} />
              Popular routes
            </span>
            <span className="hidden h-4 w-px bg-slate-200 sm:block" />
            {POPULAR_FREIGHT_ROUTES.map((route) => (
              <button
                key={route.id}
                type="button"
                onClick={() => applyQuickRoute(route)}
                className="group inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-2.5 py-1 text-[10px] font-bold text-slate-600 transition hover:border-[#BFDBFE] hover:bg-[#EFF6FF] hover:text-[#1D4ED8]"
              >
                <RouteIcon className="h-3 w-3 text-slate-400 transition group-hover:text-[#2563EB]" />
                {route.label}
                <ArrowUpRight className="h-2.5 w-2.5 text-slate-300 transition group-hover:text-[#2563EB]" />
              </button>
            ))}
            <span className="ml-auto hidden items-center gap-1.5 text-[9px] font-semibold text-slate-400 sm:flex">
              <Sparkles className="h-3 w-3 text-[#F59E0B]" /> One tap fills both stops &amp; traces the route
            </span>
          </div>

          {/* ── Main grid ─────────────────────────────────────────────────── */}
          <div className="mt-4 grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(380px,1fr)]">
            <div className="min-w-0 space-y-4">
              {/* 01 · Party & Contact ─────────────────────────────────────── */}
              <SectionCard
                tone="blue"
                step="01"
                icon={Building2}
                title="Party & Contact"
                subtitle="Customer identity, source channel & reachability"
                action={
                  <span
                    className={`inline-flex items-center gap-1 rounded-full px-2 py-1 text-[8.5px] font-extrabold uppercase tracking-wide ${
                      form.partyName && form.contactPerson && form.mobileNumber.length === 10
                        ? 'bg-[#D1FAE5] text-[#047857]'
                        : 'bg-slate-100 text-slate-500'
                    }`}
                  >
                    <BadgeCheck className="h-3 w-3" />
                    {form.partyName && form.contactPerson && form.mobileNumber.length === 10
                      ? 'Verified'
                      : 'Required'}
                  </span>
                }
              >
                <div className="space-y-4">
                  <div>
                    <div className="mb-1.5 flex items-center justify-between gap-2">
                      <span className="text-[10px] font-extrabold uppercase tracking-[0.13em] text-slate-500">
                        Quick customers
                      </span>
                      <span className="text-[9px] font-semibold text-slate-400">Auto-fills all three fields</span>
                    </div>
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                      {QUICK_CUSTOMERS.map((party) => (
                        <CustomerChip
                          key={party.id}
                          party={party}
                          active={form.partyName === party.name && form.mobileNumber === party.mobile}
                          onSelect={selectParty}
                        />
                      ))}
                    </div>
                  </div>

                  <div className="h-px bg-slate-100" />

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <div className="relative" ref={partyBoxRef}>
                      <Field label="Party name" required>
                        <div className="relative">
                          <Building2 className="pointer-events-none absolute left-3 top-1/2 z-10 h-[15px] w-[15px] -translate-y-1/2 text-slate-400" />
                          <input
                            type="text"
                            value={form.partyName}
                            onChange={(event) => {
                              handleChange('partyName', event.target.value);
                              setPartyOpen(true);
                            }}
                            onFocus={() => setPartyOpen(true)}
                            placeholder="Search or add a party"
                            autoComplete="off"
                            aria-label="Party name"
                            aria-expanded={partyOpen}
                            className={`${INPUT_CLASS} pl-9`}
                          />
                          <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                        </div>
                      </Field>

                      {partyOpen && (
                        <div className="absolute left-0 right-0 top-full z-40 mt-1.5 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl">
                          <div className="max-h-56 overflow-y-auto p-1.5">
                            {filteredParties.length ? (
                              filteredParties.map((party) => (
                                <button
                                  key={party.id}
                                  type="button"
                                  onMouseDown={(event) => event.preventDefault()}
                                  onClick={() => selectParty(party)}
                                  className="flex w-full items-center gap-2 rounded-lg px-2 py-2 text-left transition hover:bg-[#EFF6FF]"
                                >
                                  <span
                                    className={`inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br text-[9px] font-black text-white ${party.tint}`}
                                  >
                                    {initials(party.name)}
                                  </span>
                                  <span className="min-w-0 flex-1">
                                    <span className="block truncate text-[11.5px] font-bold text-slate-800">
                                      {party.name}
                                    </span>
                                    <span className="block truncate text-[9.5px] font-medium text-slate-400">
                                      {party.contact} · {party.mobile}
                                    </span>
                                  </span>
                                  <Plus className="h-3 w-3 shrink-0 text-slate-300" />
                                </button>
                              ))
                            ) : (
                              <div className="px-2.5 py-3">
                                <p className="text-[11px] font-bold text-slate-600">New party</p>
                                <p className="mt-0.5 text-[10px] leading-relaxed text-slate-400">
                                  “{form.partyName.trim()}” will be created from this enquiry. Add a contact and
                                  mobile number below.
                                </p>
                              </div>
                            )}
                          </div>
                          <div className="border-t border-slate-100 bg-[#F8FAFC] px-2.5 py-1.5 text-[9px] font-semibold text-slate-400">
                            {filteredParties.length} saved part{filteredParties.length === 1 ? 'y' : 'ies'} · type to
                            filter
                          </div>
                        </div>
                      )}
                    </div>

                    <Field label="Contact person" required>
                      <VoiceField
                        value={form.contactPerson}
                        onChange={(value) => handleChange('contactPerson', value)}
                        label="Contact person"
                        placeholder="Name of the person"
                        leftIcon={User}
                      />
                    </Field>

                    <Field label="Mobile number" required>
                      <VoiceField
                        value={form.mobileNumber}
                        onChange={(value) => handleChange('mobileNumber', digitsOnly(value))}
                        onTranscript={(text) => digitsOnly(text)}
                        label="Mobile number"
                        placeholder="10-digit mobile"
                        prefix={<Phone className="h-3.5 w-3.5" />}
                        inputMode="numeric"
                        maxLength={10}
                      />
                    </Field>
                  </div>

                  <div className="rounded-xl border border-slate-200 bg-gradient-to-r from-[#F8FAFC] to-white p-3">
                    <div className="mb-2 flex items-center justify-between gap-2">
                      <p className="text-[10px] font-extrabold uppercase tracking-[0.13em] text-slate-500">
                        Enquiry source
                      </p>
                      {currentSource && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-[#EFF6FF] px-2 py-0.5 text-[8.5px] font-extrabold uppercase tracking-wide text-[#1D4ED8]">
                          {currentSource.label} channel
                        </span>
                      )}
                    </div>
                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                      {ENQUIRY_SOURCES.map((source) => (
                        <SourceOption
                          key={source.value}
                          source={source}
                          active={form.enquirySource === source.value}
                          onSelect={(value) => handleChange('enquirySource', value)}
                        />
                      ))}
                    </div>
                    <p className="mt-2 text-[9.5px] font-medium text-slate-400">
                      Source is stored on the enquiry for attribution; an authenticated operator is recorded as the
                      creator.
                    </p>
                  </div>
                </div>
              </SectionCard>

              {/* 02 · Route & Trip ────────────────────────────────────────── */}
              <SectionCard
                tone="emerald"
                step="02"
                icon={RouteIcon}
                title="Route & Trip"
                subtitle="Pickup, drop & live road telemetry"
                action={
                  <span className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-1 text-[8.5px] font-extrabold uppercase tracking-wide ${statusBadge.classes}`}>
                    <span className={`h-1.5 w-1.5 rounded-full ${statusBadge.dot} ${distanceStatus === 'calculating' ? 'animate-pulse' : ''}`} />
                    {statusBadge.label}
                  </span>
                }
              >
                <div className="space-y-4">
                  <div className="grid grid-cols-1 gap-2.5 md:grid-cols-[minmax(0,1fr)_38px_minmax(0,1fr)] md:items-start">
                    <LocationAutocomplete
                      kind="pickup"
                      label="Pickup location"
                      value={form.pickupLocation}
                      onChange={(value) => handleLocationTextChange('pickupLocation', value)}
                      onPlaceSelect={(place) => handlePlaceSelect('pickup', place)}
                      placeholder="Search city, transport nagar or industrial area"
                      required
                    />

                    <div className="flex items-center justify-center md:pt-[22px]">
                      <button
                        type="button"
                        onClick={handleSwapRoute}
                        title="Swap pickup and drop"
                        aria-label="Swap pickup and drop locations"
                        className="group relative inline-flex h-9 w-9 items-center justify-center overflow-hidden rounded-full bg-gradient-to-r from-[#059669] to-[#E11D48] text-white shadow-[0_8px_18px_-8px_rgba(5,150,105,0.8)] transition hover:scale-105 hover:shadow-[0_10px_22px_-8px_rgba(225,29,72,0.7)] focus:outline-none focus:ring-4 focus:ring-[#2563EB]/20"
                      >
                        <ArrowLeftRight className="h-4 w-4 transition-transform duration-300 group-hover:rotate-180" strokeWidth={2.3} />
                      </button>
                    </div>

                    <LocationAutocomplete
                      kind="drop"
                      label="Drop location"
                      value={form.dropLocation}
                      onChange={(value) => handleLocationTextChange('dropLocation', value)}
                      onPlaceSelect={(place) => handlePlaceSelect('drop', place)}
                      placeholder="Destination city or freight hub"
                      required
                    />
                  </div>

                  <div>
                    <div className="mb-1.5 flex items-center justify-between gap-2">
                      <span className="text-[10px] font-extrabold uppercase tracking-[0.13em] text-slate-500">
                        Trip type
                      </span>
                      <span className="text-[9px] font-semibold text-slate-400">
                        {form.tripType === 'ROUND_TRIP' ? 'Distance shown as 2× one-way' : 'Direct one-way run'}
                      </span>
                    </div>
                    <div className="grid grid-cols-3 gap-1.5 rounded-xl border border-slate-200 bg-slate-50/80 p-1">
                      {TRIP_TYPES.map((trip) => {
                        const Icon = trip.icon;
                        const active = form.tripType === trip.value;
                        return (
                          <button
                            key={trip.value}
                            type="button"
                            onClick={() => handleChange('tripType', trip.value)}
                            aria-pressed={active}
                            className={`flex min-w-0 items-center justify-center gap-1.5 rounded-lg px-2 py-2 text-[10.5px] font-extrabold transition ${
                              active ? trip.active : 'text-slate-500 hover:bg-white hover:text-slate-700'
                            }`}
                          >
                            <Icon className="h-3.5 w-3.5 shrink-0" strokeWidth={2.2} />
                            <span className="truncate">{trip.label}</span>
                            <span
                              className={`hidden shrink-0 rounded-full px-1 py-0.5 text-[8px] font-bold sm:inline ${
                                active ? 'bg-white/15 text-white/80' : 'bg-slate-200/70 text-slate-500'
                              }`}
                            >
                              {trip.helper}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="relative overflow-hidden rounded-xl border border-[#A7F3D0] bg-gradient-to-r from-[#ECFDF5] via-[#F4FFFA] to-white p-3">
                    <div className="pointer-events-none absolute -right-8 -top-10 h-24 w-24 rounded-full bg-[#34D399]/15 blur-2xl" />
                    <div className="relative flex flex-col gap-2.5 sm:flex-row sm:items-end sm:justify-between">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="text-[9.5px] font-extrabold uppercase tracking-[0.13em] text-[#047857]">
                            Road distance
                          </p>
                          <span className={`inline-flex items-center gap-1 rounded-full border px-1.5 py-0.5 text-[8px] font-extrabold uppercase tracking-wide ${statusBadge.classes}`}>
                            <span className={`h-1 w-1 rounded-full ${statusBadge.dot}`} />
                            {distanceStatus === 'calculating' ? 'Tracing…' : statusBadge.label}
                          </span>
                        </div>
                        <div className="mt-1.5 flex flex-wrap items-end gap-x-3 gap-y-1">
                          <div className="flex items-end gap-1.5">
                            <input
                              type="text"
                              inputMode="numeric"
                              value={form.distance}
                              onChange={(event) => handleDistanceChange(event.target.value)}
                              placeholder="0"
                              aria-label="Road distance in kilometres"
                              className="w-[92px] border-b-2 border-[#059669]/25 bg-transparent pb-0.5 text-[26px] font-black leading-none tracking-tight text-[#065F46] outline-none transition placeholder:text-[#059669]/25 focus:border-[#059669]"
                            />
                            <span className="pb-1 text-[12px] font-extrabold text-[#047857]/70">km</span>
                          </div>
                          {liveDistance ? (
                            <span className="pb-1 text-[10px] font-semibold text-[#047857]/60">
                              {form.tripType === 'ROUND_TRIP' && baseDistanceKm
                                ? `${baseDistanceKm} km one-way × 2`
                                : distanceManual
                                  ? 'manual override'
                                  : 'auto-calculated'}
                            </span>
                          ) : (
                            <span className="pb-1 text-[10px] font-medium text-[#047857]/50">
                              Select both stops to auto-calculate
                            </span>
                          )}
                        </div>
                        <p className="mt-1.5 text-[9.5px] font-medium leading-relaxed text-[#047857]/55">
                          {liveDistance
                            ? `${distanceStatus === 'auto' ? 'Google Directions' : 'Approximate road'} estimate${effectiveDuration ? ` · about ${formatDuration(effectiveDuration)} drive` : ''}. Tap the number to override.`
                            : 'Google Directions resolves the road distance; an offline hub estimate is used if Maps is unavailable.'}
                        </p>
                      </div>

                      <div className="flex shrink-0 items-center gap-2">
                        {distanceManual && baseDistanceKm > 0 && (
                          <button
                            type="button"
                            onClick={handleDistanceReset}
                            className="inline-flex items-center gap-1 rounded-lg border border-[#A7F3D0] bg-white/80 px-2 py-1.5 text-[9.5px] font-bold text-[#047857] transition hover:bg-white"
                          >
                            <RotateCcw className="h-3 w-3" /> Auto
                          </button>
                        )}
                        <span className="inline-flex items-center gap-1 rounded-lg bg-white/80 px-2 py-1.5 text-[9.5px] font-bold text-[#047857] ring-1 ring-[#A7F3D0]">
                          <Navigation className="h-3 w-3" />
                          {hasMapsKey ? 'Live Google route' : 'Directory estimate'}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              </SectionCard>

              {/* 03 · Goods & Load ────────────────────────────────────────── */}
              <SectionCard
                tone="amber"
                step="03"
                icon={Package}
                title="Goods & Load"
                subtitle="Cargo type, dimensions & truck utilisation"
                action={
                  selectedVehicle && weightTons > 0 ? (
                    <span className={`inline-flex items-center gap-1 rounded-full px-2 py-1 text-[8.5px] font-extrabold uppercase tracking-wide ${loadTone.badge}`}>
                      <Scale className="h-3 w-3" />
                      {Math.round(loadPercent)}% load
                    </span>
                  ) : null
                }
              >
                <div className="space-y-4">
                  <div>
                    <div className="mb-1.5 flex items-center justify-between gap-2">
                      <span className="text-[10px] font-extrabold uppercase tracking-[0.13em] text-slate-500">
                        Quick cargo
                      </span>
                      <span className="text-[9px] font-semibold text-slate-400">Tap to fill the description</span>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {QUICK_CARGO.map((cargo) => {
                        const Icon = cargo.icon;
                        const active = form.goodsDescription === cargo.label;
                        return (
                          <button
                            key={cargo.label}
                            type="button"
                            onClick={() => handleChange('goodsDescription', cargo.label)}
                            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1.5 text-[10px] font-bold transition ${
                              active
                                ? 'border-[#F59E0B] bg-[#FFFBEB] text-[#92400E] shadow-[0_0_0_3px_rgba(245,158,11,0.12)]'
                                : `${cargo.tone} hover:-translate-y-0.5 hover:shadow-sm`
                            }`}
                          >
                            <Icon className="h-3 w-3" strokeWidth={2.2} />
                            {cargo.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
                    <Field label="Goods description" required className="sm:col-span-2">
                      <VoiceField
                        value={form.goodsDescription}
                        onChange={(value) => handleChange('goodsDescription', value)}
                        label="Goods description"
                        placeholder="e.g. MS pipes, cement bags, FMCG cartons"
                        leftIcon={Package}
                      />
                    </Field>

                    <Field label="Quantity">
                      <div className="grid grid-cols-[minmax(0,1fr)_84px] gap-1.5">
                        <input
                          type="text"
                          inputMode="numeric"
                          value={form.quantity}
                          onChange={(event) => handleChange('quantity', digitsOnly(event.target.value, 7))}
                          placeholder="0"
                          aria-label="Goods quantity"
                          className={INPUT_CLASS}
                        />
                        <Select
                          value={form.quantityUnit}
                          onChange={(value) => handleChange('quantityUnit', value)}
                          options={QUANTITY_UNITS}
                          placeholder="Unit"
                        />
                      </div>
                    </Field>

                    <Field label="Total weight">
                      <div className="grid grid-cols-[minmax(0,1fr)_84px] gap-1.5">
                        <div className="relative">
                          <Weight className="pointer-events-none absolute left-3 top-1/2 h-[15px] w-[15px] -translate-y-1/2 text-slate-400" />
                          <input
                            type="text"
                            inputMode="decimal"
                            value={form.totalWeight}
                            onChange={(event) =>
                              handleChange(
                                'totalWeight',
                                event.target.value.replace(/[^\d.]/g, '').replace(/(\..*)\./g, '$1').slice(0, 8)
                              )
                            }
                            placeholder="0"
                            aria-label="Total weight"
                            className={`${INPUT_CLASS} pl-9`}
                          />
                        </div>
                        <Select
                          value={form.weightUnit}
                          onChange={(value) => handleChange('weightUnit', value)}
                          options={WEIGHT_UNITS.map((unit) => ({ value: unit, label: unit }))}
                          placeholder="Unit"
                        />
                      </div>
                    </Field>

                    <Field label="Length / size spec" className="sm:col-span-2">
                      <div className="grid grid-cols-[minmax(0,1fr)_84px] gap-1.5">
                        <div className="relative">
                          <Ruler className="pointer-events-none absolute left-3 top-1/2 h-[15px] w-[15px] -translate-y-1/2 text-slate-400" />
                          <input
                            type="text"
                            value={form.lengthSpec}
                            onChange={(event) => handleChange('lengthSpec', event.target.value.slice(0, 40))}
                            placeholder="e.g. 12 m pipes, 20 ft coils"
                            aria-label="Length or size specification"
                            className={`${INPUT_CLASS} pl-9`}
                          />
                        </div>
                        <Select
                          value={form.lengthUnit}
                          onChange={(value) => handleChange('lengthUnit', value)}
                          options={LENGTH_UNITS}
                          placeholder="Unit"
                        />
                      </div>
                    </Field>

                    <div className="sm:col-span-2">
                      <div className="rounded-xl border border-slate-200 bg-gradient-to-r from-[#F8FAFC] to-white p-2.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1 text-[9px] font-extrabold uppercase tracking-[0.1em] text-slate-500">
                            <Layers className="h-3 w-3 text-[#F59E0B]" />
                            Truck utilisation
                          </span>
                          <span className={`text-[9px] font-extrabold uppercase tracking-wide ${loadTone.text}`}>
                            {selectedVehicle ? loadTone.label : 'Vehicle needed'}
                          </span>
                        </div>
                        <div className="mt-2 h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
                          <div
                            className={`h-full rounded-full bg-gradient-to-r transition-all duration-500 ${loadTone.bar}`}
                            style={{ width: `${Math.min(100, Math.max(0, loadPercent))}%` }}
                          />
                        </div>
                        <div className="mt-1.5 flex items-center justify-between gap-2 text-[9px] font-semibold text-slate-400">
                          <span>{weightDisplay || 'No weight entered'}</span>
                          <span>{selectedVehicle ? `of ${selectedVehicle.capacity} t capacity` : 'Choose a vehicle in step 04'}</span>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </SectionCard>

              {/* 04 · Preferred Vehicle ───────────────────────────────────── */}
              <SectionCard
                tone="indigo"
                step="04"
                icon={Truck}
                title="Preferred Vehicle"
                subtitle="Pick the fleet class; the body size remains editable"
                action={
                  selectedVehicle ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-[#EEF2FF] px-2 py-1 text-[8.5px] font-extrabold uppercase tracking-wide text-[#4338CA] ring-1 ring-[#C7D2FE]">
                      <Check className="h-3 w-3" strokeWidth={3} /> {selectedVehicle.capacity} t capacity
                    </span>
                  ) : (
                    <span className="rounded-full bg-[#EEF2FF] px-2 py-1 text-[8.5px] font-extrabold uppercase tracking-wide text-[#4338CA]">Select one</span>
                  )
                }
              >
                <div className="space-y-3">
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                    {VEHICLES.map((vehicle) => (
                      <VehicleCard
                        key={vehicle.value}
                        vehicle={vehicle}
                        active={form.vehicleType === vehicle.value}
                        onSelect={selectVehicle}
                      />
                    ))}
                  </div>

                  <div className="grid grid-cols-1 gap-3 rounded-xl border border-[#C7D2FE] bg-gradient-to-r from-[#EEF2FF]/70 to-white p-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] sm:items-end">
                    <Field label="Vehicle size (body length)" hint="Auto-selected with the fleet class — override it for a special body.">
                      <Select
                        value={form.vehicleSize}
                        onChange={(value) => handleChange('vehicleSize', value)}
                        options={VEHICLE_SIZES.map((size) => ({ value: size, label: `${size} ft` }))}
                        placeholder="Select body size"
                      />
                    </Field>
                    <div className="rounded-xl border border-[#C7D2FE]/70 bg-white/80 px-3 py-2.5">
                      <p className="inline-flex items-center gap-1.5 text-[9px] font-extrabold uppercase tracking-[0.11em] text-[#4338CA]">
                        <BadgeCheck className="h-3 w-3" /> Recommended for this load
                      </p>
                      <p className="mt-1 text-[11px] font-bold text-slate-700">
                        {selectedVehicle
                          ? `${selectedVehicle.label} · ${selectedVehicle.capacity} t · ${selectedVehicle.dims}`
                          : 'Select a vehicle to see capacity guidance'}
                      </p>
                      <p className="mt-0.5 text-[9.5px] font-medium leading-relaxed text-slate-400">
                        {selectedVehicle && weightTons > 0
                          ? loadPercent > 100
                            ? `This load exceeds capacity by ${Math.round(loadPercent - 100)}%. Choose a larger truck or split the consignment.`
                            : `Load uses ${Math.round(loadPercent)}% of the truck capacity — ${loadTone.label.toLowerCase()}.`
                          : 'Enter cargo weight in step 03 for a live utilisation check.'}
                      </p>
                    </div>
                  </div>
                </div>
              </SectionCard>

              {/* 05 · Schedule & Notes ────────────────────────────────────── */}
              <SectionCard
                tone="sky"
                step="05"
                icon={CalendarDays}
                title="Schedule & Notes"
                subtitle="Pickup date, transit expectation & handling instructions"
                action={
                  transitMode ? (
                    <span className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-1 text-[8.5px] font-extrabold uppercase tracking-wide ${transitMode.classes}`}>
                      {(() => {
                        const TransitIcon = transitMode.icon;
                        return <TransitIcon className="h-3 w-3" strokeWidth={2.4} />;
                      })()}
                      {transitMode.label}
                    </span>
                  ) : null
                }
              >
                <div className="space-y-4">
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
                    <Field label="Pickup date" required hint="Route distance decides the transit promise shown on the quote.">
                      <div className="relative">
                        <Calendar className="pointer-events-none absolute left-3 top-1/2 h-[15px] w-[15px] -translate-y-1/2 text-slate-400" />
                        <input
                          type="date"
                          value={form.tripDate}
                          onChange={(event) => handleChange('tripDate', event.target.value)}
                          aria-label="Pickup date"
                          className={`${INPUT_CLASS} pl-9`}
                        />
                      </div>
                    </Field>

                    <div className="flex flex-wrap gap-1.5 sm:pb-[1px]">
                      {[
                        { label: 'Today', value: todayInput(), tone: 'border-[#BFDBFE] bg-[#EFF6FF] text-[#1D4ED8]' },
                        { label: 'Tomorrow', value: addDaysToInput(todayInput(), 1), tone: 'border-[#A7F3D0] bg-[#ECFDF5] text-[#047857]' },
                        { label: '+2 Days', value: addDaysToInput(todayInput(), 2), tone: 'border-[#FDE68A] bg-[#FFFBEB] text-[#92400E]' },
                      ].map((shortcut) => (
                        <button
                          key={shortcut.label}
                          type="button"
                          onClick={() => handleChange('tripDate', shortcut.value)}
                          className={`inline-flex h-9 items-center rounded-lg border px-3 text-[10.5px] font-bold transition hover:-translate-y-0.5 hover:shadow-sm ${
                            form.tripDate === shortcut.value ? shortcut.tone : 'border-slate-200 bg-white text-slate-500'
                          }`}
                        >
                          {shortcut.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {transitMode && (
                    <div className={`flex flex-wrap items-center gap-2 rounded-xl border px-3 py-2.5 ${transitMode.classes}`}>
                      <span className={`inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-white/70 ${transitMode.tone === 'emerald' ? 'text-[#059669]' : 'text-[#0284C7]'}`}>
                        {(() => {
                          const TransitIcon = transitMode.icon;
                          return <TransitIcon className="h-3.5 w-3.5" strokeWidth={2.3} />;
                        })()}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="text-[10.5px] font-extrabold">{transitMode.label}</p>
                        <p className="text-[9.5px] font-medium opacity-75">
                          {liveDistance
                            ? `${liveDistance.toLocaleString('en-IN')} km · approx ${formatDuration(effectiveDuration)} behind the wheel`
                            : 'Add both stops to estimate the transit window'}
                        </p>
                      </div>
                      <span className="rounded-full bg-white/60 px-2 py-1 text-[8.5px] font-extrabold uppercase tracking-wide">
                        {form.tripType === 'ROUND_TRIP' ? 'Round trip' : form.tripType === 'MULTI_STOP' ? 'Multi-stop' : 'One way'}
                      </span>
                    </div>
                  )}

                  <div>
                    <div className="mb-1.5 flex items-center justify-between gap-2">
                      <span className="text-[10px] font-extrabold uppercase tracking-[0.13em] text-slate-500">
                        Handling instructions
                      </span>
                      <span className="text-[9px] font-semibold text-slate-400">Appends to remarks</span>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {INSTRUCTIONS.map((instruction) => {
                        const Icon = instruction.icon;
                        const active = form.remarks.includes(`• ${instruction.label}`);
                        return (
                          <button
                            key={instruction.label}
                            type="button"
                            onClick={() => toggleInstruction(instruction.label)}
                            aria-pressed={active}
                            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1.5 text-[10px] font-bold transition ${
                              active
                                ? 'border-[#0284C7] bg-[#F0F9FF] text-[#0369A1] shadow-[0_0_0_3px_rgba(2,132,199,0.10)]'
                                : 'border-slate-200 bg-white text-slate-500 hover:border-[#BAE6FD] hover:bg-[#F8FDFF]'
                            }`}
                          >
                            <Icon className="h-3 w-3" strokeWidth={2.2} />
                            {active ? '✓ ' : '+ '}
                            {instruction.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <Field label="Remarks">
                    <VoiceTextarea
                      value={form.remarks}
                      onChange={(value) => handleChange('remarks', value)}
                      label="Enquiry remarks"
                      rows={3}
                      placeholder="Special handling, paperwork, delivery window or any customer instruction…"
                    />
                  </Field>
                </div>
              </SectionCard>
            </div>

            {/* ── Sticky right cockpit ──────────────────────────────────── */}
            <aside className="min-w-0 self-start xl:sticky xl:top-[78px] xl:flex xl:max-h-[calc(100vh-90px)] xl:flex-col">
              <div className="min-w-0 space-y-3 xl:min-h-0 xl:flex-1 xl:overflow-y-auto xl:pr-1">
              <RouteMap
                pickupLocation={form.pickupLocation}
                dropLocation={form.dropLocation}
                pickupPlace={pickupPlace}
                dropPlace={dropPlace}
                distance={liveDistance}
                apiKeyMissing={!hasMapsKey}
              />

              <div className="grid grid-cols-3 gap-2">
                <MetricTile
                  icon={RouteIcon}
                  label="Road distance"
                  tone="emerald"
                  value={liveDistance ? `${liveDistance.toLocaleString('en-IN')} km` : '—'}
                  helper={form.tripType === 'ROUND_TRIP' ? '2× one-way' : 'one way'}
                />
                <MetricTile
                  icon={Clock}
                  label="Est. drive time"
                  tone="blue"
                  value={formatDuration(effectiveDuration)}
                  helper={transitMode?.shortLabel || 'awaiting route'}
                />
                <MetricTile
                  icon={Truck}
                  label="Transit mode"
                  tone="amber"
                  value={transitMode?.shortLabel || '—'}
                  helper={form.tripType === 'ROUND_TRIP' ? 'return included' : 'pickup to drop'}
                />
              </div>

              <RateEstimator
                vehicle={selectedVehicle}
                distance={liveDistance}
                quoteValue={quoteValue}
                quoteEdited={quoteEdited}
                autoQuote={autoQuote}
                rawQuote={rawQuote}
                minApplied={minApplied}
                onQuoteChange={handleQuoteChange}
                onResetQuote={handleQuoteReset}
              />

              <div className="flex items-center justify-between gap-2 rounded-xl border border-slate-200/80 bg-white/80 px-3 py-2 shadow-[0_4px_14px_-12px_rgba(15,41,66,0.35)]">
                <span className="inline-flex items-center gap-1.5 text-[9px] font-extrabold uppercase tracking-[0.12em] text-slate-500">
                  <BadgeCheck className="h-3.5 w-3.5 text-[#059669]" /> Quote readiness
                </span>
                <div className="flex items-center gap-2">
                  <div className="h-1.5 w-20 overflow-hidden rounded-full bg-slate-100">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-[#34D399] to-[#059669] transition-all duration-500"
                      style={{
                        width: `${
                          ([
                            form.partyName,
                            form.contactPerson,
                            form.mobileNumber.length === 10,
                            form.pickupLocation,
                            form.dropLocation,
                            form.goodsDescription,
                            form.tripDate,
                            form.vehicleType,
                            quoteReady,
                          ].filter(Boolean).length /
                            9) *
                          100
                        }%`,
                      }}
                    />
                  </div>
                  <span className="text-[9px] font-bold tabular-nums text-slate-500">
                    {[
                      form.partyName,
                      form.contactPerson,
                      form.mobileNumber.length === 10,
                      form.pickupLocation,
                      form.dropLocation,
                      form.goodsDescription,
                      form.tripDate,
                      form.vehicleType,
                      quoteReady,
                    ].filter(Boolean).length}
                    /9
                  </span>
                </div>
              </div>

              </div>

              <div className="shrink-0 pt-3">
              <div className="space-y-2 rounded-2xl border border-slate-200/90 bg-white p-3.5 shadow-[0_10px_30px_-22px_rgba(15,41,66,0.45)]">
                <button
                  type="button"
                  onClick={handleContinueToQuote}
                  disabled={submitting}
                  className="group relative inline-flex h-12 w-full items-center justify-center gap-2 overflow-hidden rounded-xl bg-gradient-to-r from-[#0F2942] via-[#173B61] to-[#2563EB] text-[12.5px] font-extrabold text-white shadow-[0_14px_28px_-14px_rgba(15,41,66,0.9)] transition hover:shadow-[0_18px_34px_-14px_rgba(37,99,235,0.75)] focus:outline-none focus:ring-4 focus:ring-[#2563EB]/25 disabled:cursor-not-allowed disabled:opacity-70"
                >
                  <span className="absolute inset-0 -translate-x-full bg-gradient-to-r from-transparent via-white/15 to-transparent transition-transform duration-700 group-hover:translate-x-full" />
                  {submitting ? (
                    <>
                      <Loader2 className="relative h-4 w-4 animate-spin" /> Creating enquiry…
                    </>
                  ) : (
                    <>
                      <span className="relative">Continue to Final Quote</span>
                      <ArrowRight className="relative h-4 w-4 transition-transform group-hover:translate-x-0.5" strokeWidth={2.5} />
                    </>
                  )}
                </button>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={handleSaveDraft}
                    className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white text-[10.5px] font-bold text-slate-600 transition hover:border-[#BFDBFE] hover:bg-[#F8FAFC] hover:text-[#1D4ED8]"
                  >
                    <Save className="h-3.5 w-3.5" /> Save as Draft
                  </button>
                  <button
                    type="button"
                    onClick={() => setWaOpen(true)}
                    className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl border border-[#A7F3D0] bg-[#ECFDF5] text-[10.5px] font-bold text-[#047857] transition hover:border-[#6EE7B7] hover:bg-[#D1FAE5]"
                  >
                    <MessageCircle className="h-3.5 w-3.5" /> WhatsApp
                  </button>
                </div>

                <p className="text-center text-[9px] font-medium leading-relaxed text-slate-400">
                  {lastSavedText}. The final quote is generated before dispatch is confirmed.
                </p>
              </div>
              </div>
            </aside>
          </div>
        </div>

        {/* ── Mobile sticky action bar ──────────────────────────────────── */}
        <div className="fixed inset-x-0 bottom-0 z-40 border-t border-slate-200 bg-white/95 px-3 py-2.5 shadow-[0_-10px_30px_-18px_rgba(15,41,66,0.4)] backdrop-blur xl:hidden">
          <div className="mx-auto flex max-w-2xl items-center gap-2">
            <button
              type="button"
              onClick={handleSaveDraft}
              className="inline-flex h-10 shrink-0 items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-[10.5px] font-bold text-slate-600"
            >
              <Save className="h-3.5 w-3.5" /> Draft
            </button>
            <button
              type="button"
              onClick={handleContinueToQuote}
              disabled={submitting}
              className="inline-flex h-10 min-w-0 flex-1 items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-[#0F2942] to-[#2563EB] px-3 text-[11px] font-extrabold text-white shadow-md disabled:opacity-70"
            >
              {submitting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <ArrowRight className="h-3.5 w-3.5" />}
              {submitting ? 'Creating…' : `Continue to Final Quote${finalQuote ? ` · ${formatINR(finalQuote)}` : ''}`}
            </button>
          </div>
        </div>

        {/* ── Toast ─────────────────────────────────────────────────────── */}
        {toast && (
          <div
            role="status"
            className={`fixed right-3 top-[84px] z-[110] flex max-w-[340px] items-start gap-2.5 rounded-xl border px-3.5 py-3 text-[11px] font-semibold shadow-2xl sm:right-5 ${
              toast.tone === 'error'
                ? 'border-[#FDA4AF] bg-white text-[#9F1239]'
                : toast.tone === 'info'
                  ? 'border-[#BFDBFE] bg-white text-[#1E3A8A]'
                  : 'border-[#A7F3D0] bg-white text-[#065F46]'
            }`}
          >
            {toast.tone === 'error' ? (
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#E11D48]" />
            ) : (
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#059669]" />
            )}
            <span className="min-w-0 flex-1 leading-relaxed">{toast.message}</span>
            <button
              type="button"
              onClick={() => setToast(null)}
              className="shrink-0 rounded p-0.5 opacity-50 transition hover:opacity-100"
              aria-label="Dismiss notification"
            >
              <X className="h-3 w-3" />
            </button>
          </div>
        )}

        <WhatsAppPreview
          open={waOpen}
          onClose={() => setWaOpen(false)}
          message={waMessage}
          phone={form.mobileNumber}
          onCopy={handleCopyWhatsApp}
          copyLabel={copied ? 'Copied!' : 'Copy message'}
        />
      </div>
    </AdminShell>
  );
}


