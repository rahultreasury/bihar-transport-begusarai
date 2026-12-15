/**
 * BookingConfirmed.jsx
 * ---------------------------------------------------------------------------
 * /booking/confirmed/:idOrNumber — the customer's post-acceptance cockpit.
 *
 * WHY THIS PAGE EXISTS
 * Once a quotation is accepted the customer is no longer "waiting for a quote";
 * they are waiting for a truck. The enquiry page was built to answer the first
 * question, so after acceptance its hero, quote card and accept controls stop
 * making sense. This page starts exactly where that journey ends:
 *
 *   BOOKING CONFIRMED → the same lifecycle ID → live allocation → transit →
 *   delivery → POD, with the commercial record and documents pinned alongside.
 *
 * DATA HONESTY
 * There are three real sources, and the page merges them without inventing a
 * fourth:
 *   1. GET /api/enquiries/:idOrNumber          — authenticated customer DTO
 *      (full name, phone, cargo, assignment, event feed, real quote).
 *   2. GET /api/enquiries/:idOrNumber/quote    — the PERSISTED quotation,
 *      returned only when it is SENT or CONVERTED. A draft can never appear.
 *   3. GET /api/v1/public/track/:identifier    — the public lifecycle DTO
 *      (stage, timeline, vehicle snapshot). This is what makes a shared link
 *      work in a browser that has no enquiry token.
 *
 * The page never creates a second identifier: `buildConfirmedBookingView`
 * always resolves the enquiry's reference_code first, and the route parameter
 * is only a fallback while the first read is in flight.
 *
 * DESIGN
 * Deep navy → emerald confirmation banner, a ten-stage lifecycle stepper, a
 * route map, a vehicle/captain card, cargo, commercial breakdown, document
 * vault, activity feed and a support desk whose WhatsApp message carries the
 * real Booking ID.
 */

import { useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  Activity,
  ArrowRight,
  BadgeCheck,
  CalendarClock,
  Check,
  ClipboardCheck,
  Clock3,
  Copy,
  Download,
  ExternalLink,
  Eye,
  FileCheck2,
  FileText,
  FolderLock,
  Gauge,
  Headset,
  IndianRupee,
  Info,
  Loader2,
  LockKeyhole,
  MapPin,
  MessageCircle,
  Navigation,
  Package,
  Phone,
  PhoneCall,
  Receipt,
  RefreshCw,
  Route as RouteIcon,
  Scale,
  ShieldCheck,
  Sparkles,
  StickyNote,
  Truck,
  User,
  Wallet,
} from 'lucide-react';

import SEO from '../components/seo/SEO';
import ConfirmedRouteMap from '../components/booking/ConfirmedRouteMap';
import { AuthContext } from '../contexts/AuthContext';
import { enquiryAPI, getStoredEnquiryToken } from '../services/enquiryAPI';
import { publicBillingAPI } from '../services/api';
import { publicTrackingAPI, classifyTrackError } from '../services/publicTrackingAPI';
import {
  FALLBACK_CUSTOMER_CARE,
  buildBookingUpdateWhatsAppUrl,
  buildCallUrl,
  fetchCustomerCare,
} from '../config/customerCare';
import {
  CONFIRMED_LIFECYCLE_STAGES,
  buildConfirmedBookingView,
  isConfirmedLifecycleStatus,
  stageState,
} from '../utils/confirmedBooking';
import {
  formatINR,
  formatLongDate,
  formatTime12,
  formatTimestamp,
  withUnit,
} from '../utils/enquiryFormat';
import { buildQuotationHtml, downloadQuotationPdf } from '../utils/QuotationPdfGenerator';

const CONFIRMED_QUERY_KEY = 'booking-confirmed';

/* ── Small presentation helpers ────────────────────────────────────────── */

function formatStageMoment(timestamp, state) {
  if (timestamp) return formatTimestamp(timestamp);
  if (state === 'CURRENT') return 'Live · in progress';
  if (state === 'UPCOMING') return 'Awaiting this stage';
  return 'Completed';
}

function toneClasses(tone) {
  switch (tone) {
    case 'emerald':
      return 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200';
    case 'amber':
      return 'bg-amber-50 text-amber-700 ring-1 ring-amber-200';
    case 'blue':
      return 'bg-blue-50 text-blue-700 ring-1 ring-blue-200';
    default:
      return 'bg-slate-100 text-slate-600 ring-1 ring-slate-200';
  }
}

function activityDot(tone) {
  switch (tone) {
    case 'emerald':
      return 'bg-emerald-500';
    case 'amber':
      return 'bg-amber-500';
    case 'blue':
      return 'bg-blue-600';
    default:
      return 'bg-slate-400';
  }
}

function plateLabel(vehicleNumber) {
  return String(vehicleNumber || '').replace(/\s+/g, ' ').trim().toUpperCase();
}

function initials(name) {
  const parts = String(name || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return 'BT';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function buildShareUrl(bookingId) {
  if (typeof window === 'undefined' || !bookingId) return '';
  const link = `${window.location.origin}/booking/confirmed/${encodeURIComponent(bookingId)}`;
  const message = `My Bihar Transport booking is confirmed.\nBooking ID: ${bookingId}\nTrack it live: ${link}`;
  return `https://wa.me/?text=${encodeURIComponent(message)}`;
}

/* ── Confirmation banner ───────────────────────────────────────────────── */

function ConfirmationBanner({
  bookingId,
  finalPriceLabel,
  paymentStatus,
  paymentTone,
  quoteRef,
  loadingPrice,
  copied,
  onCopy,
}) {
  const shareUrl = useMemo(() => buildShareUrl(bookingId), [bookingId]);

  return (
    <section
      className="relative overflow-hidden rounded-3xl bg-gradient-to-r from-[#0F2942] via-[#13385C] to-[#065F46] text-white shadow-[0_30px_70px_-38px_rgba(15,41,66,0.8)]"
      aria-label="Booking confirmed"
    >
      {/* Architectural grid + a quiet fleet watermark: texture, not noise. */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 opacity-[0.14]"
        style={{
          backgroundImage:
            'linear-gradient(rgba(255,255,255,0.35) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.35) 1px, transparent 1px)',
          backgroundSize: '44px 44px',
          maskImage: 'linear-gradient(to bottom right, black, transparent 80%)',
          WebkitMaskImage: 'linear-gradient(to bottom right, black, transparent 80%)',
        }}
      />
      <Truck
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-16 -right-10 h-72 w-72 text-white/[0.055]"
        strokeWidth={0.9}
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -left-24 top-1/2 h-64 w-64 -translate-y-1/2 rounded-full bg-emerald-400/10 blur-3xl"
      />

      <div className="relative grid gap-8 p-6 sm:p-8 lg:grid-cols-[minmax(0,1fr)_330px] lg:items-center lg:gap-10">
        <div className="min-w-0">
          <span className="inline-flex items-center gap-2 rounded-full border border-emerald-300/30 bg-emerald-400/10 px-3 py-1.5 text-[10px] font-extrabold uppercase tracking-[0.18em] text-emerald-200">
            <span className="relative flex h-2 w-2" aria-hidden="true">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-300/70" />
              <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-300" />
            </span>
            Booking Confirmed · Live Lifecycle
          </span>

          <h1 className="mt-4 text-3xl font-black leading-[1.05] tracking-tight sm:text-4xl lg:text-[2.65rem]">
            Your Booking is Confirmed!
          </h1>
          <p className="mt-3 max-w-2xl text-[13.5px] leading-relaxed text-slate-200/90 sm:text-sm">
            The final quote is locked and your consignment is now in the Bihar Transport
            operations pipeline. Vehicle allocation, loading, transit and POD all update against
            this one Booking ID.
          </p>

          <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:items-center">
            <div className="min-w-0 rounded-2xl border border-white/15 bg-white/[0.08] px-4 py-3 backdrop-blur-sm">
              <p className="text-[9.5px] font-bold uppercase tracking-[0.18em] text-slate-300">
                Booking ID
              </p>
              <p className="mt-1 truncate font-mono text-lg font-extrabold tracking-[0.06em] text-white sm:text-xl">
                {bookingId || '—'}
              </p>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onCopy}
                disabled={!bookingId}
                className="inline-flex items-center gap-1.5 rounded-xl border border-white/20 bg-white/10 px-3.5 py-2.5 text-xs font-bold text-white transition hover:bg-white/20 focus:outline-none focus:ring-2 focus:ring-emerald-300/60 disabled:cursor-not-allowed disabled:opacity-40"
              >
                {copied ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-300" aria-hidden="true" />
                    Copied ✓
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                    Copy
                  </>
                )}
              </button>

              {shareUrl ? (
                <a
                  href={shareUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-3.5 py-2.5 text-xs font-bold text-white shadow-[0_10px_24px_-12px_rgba(5,150,105,0.9)] transition hover:bg-emerald-400 focus:outline-none focus:ring-2 focus:ring-emerald-200"
                >
                  <MessageCircle className="h-3.5 w-3.5" aria-hidden="true" />
                  Share on WhatsApp
                </a>
              ) : null}
            </div>
          </div>
        </div>

        {/* Frosted commercial lock card */}
        <div className="rounded-2xl border border-white/15 bg-white/10 p-5 shadow-[inset_0_1px_0_rgba(255,255,255,0.14)] backdrop-blur-md">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-[9.5px] font-bold uppercase tracking-[0.2em] text-emerald-200/90">
                Confirmed Final Price
              </p>
              {loadingPrice ? (
                <span className="mt-2 block h-10 w-40 animate-pulse rounded-lg bg-white/15" />
              ) : (
                <p className="mt-1.5 text-[2.1rem] font-black leading-none tracking-tight text-white tabular-nums">
                  {finalPriceLabel}
                </p>
              )}
            </div>
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-white/15 bg-white/10 text-emerald-200">
              <LockKeyhole className="h-4 w-4" aria-hidden="true" />
            </span>
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-2">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.1em] ${
                paymentTone === 'emerald'
                  ? 'bg-emerald-400/20 text-emerald-100 ring-1 ring-emerald-300/30'
                  : 'bg-amber-400/20 text-amber-100 ring-1 ring-amber-300/30'
              }`}
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  paymentTone === 'emerald' ? 'bg-emerald-300' : 'bg-amber-300'
                }`}
                aria-hidden="true"
              />
              Payment: {paymentStatus}
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.1em] text-slate-200 ring-1 ring-white/15">
              <ShieldCheck className="h-3 w-3 text-emerald-200" aria-hidden="true" />
              Rate locked
            </span>
          </div>

          <div className="mt-4 flex items-center justify-between gap-3 border-t border-white/15 pt-3.5">
            <span className="text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-300">
              Quotation Ref
            </span>
            <span className="truncate font-mono text-[11px] font-bold tracking-[0.04em] text-white">
              {quoteRef || '—'}
            </span>
          </div>
        </div>
      </div>
    </section>
  );
}

/* ── Ten-stage lifecycle stepper ───────────────────────────────────────── */

function LifecycleStepper({ activeIndex, complete, timestamps }) {
  const [selectedIndex, setSelectedIndex] = useState(null);

  useEffect(() => {
    setSelectedIndex(null);
  }, [activeIndex, complete]);

  const shownIndex = selectedIndex === null ? activeIndex : selectedIndex;
  const shownStage = CONFIRMED_LIFECYCLE_STAGES[shownIndex];
  const shownState = stageState(shownIndex, activeIndex, complete);
  const shownTimestamp = timestamps?.[shownStage.key];
  const progress = complete
    ? 100
    : Math.max(0, Math.min(100, (activeIndex / (CONFIRMED_LIFECYCLE_STAGES.length - 1)) * 100));

  return (
    <section
      className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-[0_1px_2px_rgba(15,41,66,0.04),0_18px_40px_-32px_rgba(15,41,66,0.35)]"
      aria-label="Booking lifecycle"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-4 py-3.5 sm:px-5">
        <div>
          <p className="text-[9.5px] font-bold uppercase tracking-[0.18em] text-slate-400">
            Booking Lifecycle
          </p>
          <h2 className="mt-0.5 text-sm font-extrabold text-[#0F2942]">
            Enquiry → Quote → Confirmed → Vehicle → Delivery → POD
          </h2>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-1 text-[9.5px] font-bold uppercase tracking-[0.13em] text-emerald-700 ring-1 ring-emerald-200">
          <span className="relative flex h-1.5 w-1.5" aria-hidden="true">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-500/70" />
            <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-emerald-500" />
          </span>
          {complete ? 'Lifecycle complete' : 'Live lifecycle'}
        </span>
      </div>

      <div className="overflow-x-auto px-2 pb-1 pt-5 sm:px-4">
        <div className="relative min-w-[780px] px-2">
          <div className="absolute left-[6%] right-[6%] top-[18px] h-[3px] rounded-full bg-slate-200" />
          <div
            className="absolute left-[6%] top-[18px] h-[3px] rounded-full bg-gradient-to-r from-emerald-600 via-emerald-500 to-emerald-400 shadow-[0_0_10px_rgba(16,185,129,0.45)] transition-[width] duration-700 ease-out"
            style={{ width: `calc((100% - 12%) * ${progress / 100})` }}
            aria-hidden="true"
          />

          <div className="relative grid grid-cols-10 gap-1">
            {CONFIRMED_LIFECYCLE_STAGES.map((stage, index) => {
              const state = stageState(index, activeIndex, complete);
              const selected = index === shownIndex;
              return (
                <button
                  key={stage.key}
                  type="button"
                  onClick={() => setSelectedIndex(index)}
                  aria-pressed={selected}
                  aria-label={`${stage.label} — ${state.toLowerCase()}`}
                  className={`group flex flex-col items-center gap-1.5 rounded-lg px-1 pb-2 text-center transition focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4ED8]/50 ${
                    selected ? 'bg-slate-50' : 'hover:bg-slate-50/70'
                  }`}
                >
                  <span
                    className={`relative z-10 flex h-9 w-9 items-center justify-center rounded-full border transition-all duration-300 ${
                      state === 'COMPLETED'
                        ? 'border-emerald-500 bg-emerald-500 text-white shadow-[0_0_0_4px_rgba(16,185,129,0.12)]'
                        : state === 'CURRENT'
                          ? 'border-[#1D4ED8] bg-[#1D4ED8] text-white shadow-[0_0_0_5px_rgba(29,78,216,0.14)]'
                          : 'border-slate-300 bg-white text-slate-400'
                    } ${
                      selected
                        ? 'outline outline-2 outline-offset-2 outline-[#F59E0B]'
                        : ''
                    }`}
                  >
                    {state === 'COMPLETED' ? (
                      <Check className="h-4 w-4" strokeWidth={3} aria-hidden="true" />
                    ) : state === 'CURRENT' ? (
                      <>
                        <span
                          className="absolute inset-0 -z-10 animate-ping rounded-full bg-blue-400/25"
                          aria-hidden="true"
                        />
                        <span className="h-2 w-2 rounded-full bg-white" aria-hidden="true" />
                      </>
                    ) : (
                      <span className="h-1.5 w-1.5 rounded-full bg-slate-300" aria-hidden="true" />
                    )}
                  </span>

                  <span
                    className={`text-[10.5px] font-bold leading-tight ${
                      state === 'UPCOMING' ? 'text-slate-500' : 'text-[#0F2942]'
                    }`}
                  >
                    {stage.label}
                  </span>
                  <span
                    className={`text-[8.5px] font-bold uppercase tracking-[0.08em] ${
                      state === 'CURRENT'
                        ? 'text-[#1D4ED8]'
                        : state === 'COMPLETED'
                          ? 'text-emerald-600'
                          : 'text-slate-400'
                    }`}
                  >
                    {state === 'CURRENT' ? 'Current stage' : state === 'COMPLETED' ? 'Done' : 'Next'}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      <div
        className={`mx-4 mb-4 rounded-xl border p-3.5 sm:mx-5 ${
          shownState === 'CURRENT'
            ? 'border-blue-200 bg-blue-50/60'
            : shownState === 'COMPLETED'
              ? 'border-emerald-200 bg-emerald-50/50'
              : 'border-slate-200 bg-slate-50/70'
        }`}
      >
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="text-[9.5px] font-bold uppercase tracking-[0.16em] text-slate-500">
              {shownStage.label} · {shownState === 'CURRENT' ? 'Current stage' : shownState.toLowerCase()}
            </p>
            <p className="mt-0.5 text-[13px] font-bold text-[#0F2942]">{shownStage.subtitle}</p>
          </div>
          <span
            className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-[9.5px] font-bold uppercase tracking-[0.1em] ${
              shownState === 'CURRENT'
                ? 'bg-white text-[#1D4ED8] ring-1 ring-blue-200'
                : shownState === 'COMPLETED'
                  ? 'bg-white text-emerald-700 ring-1 ring-emerald-200'
                  : 'bg-white text-slate-500 ring-1 ring-slate-200'
            }`}
          >
            {shownState === 'CURRENT' ? (
              <span className="relative flex h-1.5 w-1.5" aria-hidden="true">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-blue-500/70" />
                <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-blue-500" />
              </span>
            ) : shownState === 'COMPLETED' ? (
              <Check className="h-3 w-3" aria-hidden="true" />
            ) : (
              <Clock3 className="h-3 w-3" aria-hidden="true" />
            )}
            {formatStageMoment(shownTimestamp, shownState)}
          </span>
        </div>
        <p className="mt-1.5 max-w-4xl text-[12px] leading-relaxed text-slate-600">
          {shownStage.description}
        </p>
      </div>
    </section>
  );
}

/* ── Route + telemetry ─────────────────────────────────────────────────── */

function TelemetryTile({ icon: Icon, label, value, detail, accent = 'text-[#1D4ED8]' }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3">
      <div className="flex items-center gap-1.5">
        <Icon className={`h-3.5 w-3.5 ${accent}`} aria-hidden="true" />
        <p className="text-[9px] font-bold uppercase tracking-[0.14em] text-slate-500">{label}</p>
      </div>
      <p className="mt-1.5 truncate text-[12.5px] font-bold text-[#0F2942]" title={value || ''}>
        {value || '—'}
      </p>
      {detail ? (
        <p className="mt-0.5 truncate text-[10.5px] text-slate-500" title={detail}>
          {detail}
        </p>
      ) : null}
    </div>
  );
}

function RouteCard({ view, complete }) {
  const pickupDateLabel = view.route.pickupDate
    ? `${formatLongDate(view.route.pickupDate)}${
        view.route.pickupTime ? ` · ${formatTime12(view.route.pickupTime)}` : ''
      }`
    : 'Schedule being finalised';

  return (
    <section
      className="overflow-hidden rounded-2xl border border-slate-200 border-t-[3px] border-t-blue-600 bg-white shadow-[0_1px_2px_rgba(15,41,66,0.04),0_18px_40px_-32px_rgba(15,41,66,0.3)]"
      aria-label="Route and live tracking"
    >
      <div className="flex flex-wrap items-start justify-between gap-3 px-4 pb-3 pt-4 sm:px-5">
        <div className="flex items-start gap-3">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-[#1D4ED8] ring-1 ring-blue-100">
            <Navigation className="h-[18px] w-[18px]" aria-hidden="true" />
          </span>
          <div>
            <p className="text-[9.5px] font-bold uppercase tracking-[0.16em] text-slate-400">
              Shipment Route
            </p>
            <h2 className="text-[15px] font-extrabold text-[#0F2942]">Route &amp; Live Tracking</h2>
          </div>
        </div>
        <span
          className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[9.5px] font-bold uppercase tracking-[0.12em] ${
            complete
              ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200'
              : 'bg-blue-50 text-[#1D4ED8] ring-1 ring-blue-200'
          }`}
        >
          <span className="relative flex h-1.5 w-1.5" aria-hidden="true">
            <span
              className={`absolute inline-flex h-full w-full animate-ping rounded-full ${
                complete ? 'bg-emerald-500/60' : 'bg-blue-500/60'
              }`}
            />
            <span
              className={`relative inline-flex h-1.5 w-1.5 rounded-full ${
                complete ? 'bg-emerald-500' : 'bg-blue-500'
              }`}
            />
          </span>
          {complete ? 'Delivered' : 'Live route'}
        </span>
      </div>

      <div className="px-4 sm:px-5">
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-slate-50/80 px-3 py-2.5">
          <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-[#1D4ED8] ring-4 ring-blue-100" aria-hidden="true" />
          <span className="min-w-0 truncate text-[12.5px] font-bold text-[#0F2942]">
            {view.route.pickupLabel || 'Pickup'}
          </span>
          <ArrowRight className="h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden="true" />
          <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-[#0F2942] ring-4 ring-slate-100" aria-hidden="true" />
          <span className="min-w-0 truncate text-[12.5px] font-bold text-[#0F2942]">
            {view.route.dropLabel || 'Destination'}
          </span>
          {view.route.distanceLabel ? (
            <span className="ml-auto shrink-0 rounded-full bg-white px-2.5 py-1 text-[10px] font-bold text-slate-600 ring-1 ring-slate-200">
              {view.route.distanceLabel}
            </span>
          ) : null}
        </div>
      </div>

      <div className="px-4 pb-1 pt-3 sm:px-5">
        <ConfirmedRouteMap
          pickup={view.route.pickup}
          drop={view.route.drop}
          pickupLabel={view.route.pickupLabel}
          dropLabel={view.route.dropLabel}
          distanceLabel={view.route.distanceLabel}
        />
      </div>

      <div className="grid grid-cols-1 gap-2.5 px-4 pb-4 pt-3 sm:grid-cols-3 sm:px-5">
        <TelemetryTile
          icon={MapPin}
          label="Origin"
          value={view.route.pickupLabel}
          detail={view.route.pickupAddress !== view.route.pickupLabel ? view.route.pickupAddress : ''}
        />
        <TelemetryTile
          icon={RouteIcon}
          label="Destination"
          value={view.route.dropLabel}
          detail={view.route.dropAddress !== view.route.dropLabel ? view.route.dropAddress : ''}
          accent="text-[#0F2942]"
        />
        <TelemetryTile
          icon={CalendarClock}
          label="Scheduled Pickup"
          value={pickupDateLabel}
          detail={view.route.distanceLabel ? `${view.route.distanceLabel} route` : 'Date confirmed'}
          accent="text-amber-600"
        />
      </div>
    </section>
  );
}

/* ── Vehicle & captain ─────────────────────────────────────────────────── */

function VehicleCaptainCard({ view, care }) {
  const { vehicle } = view;
  const assigned = vehicle.assigned;
  const callUrl = vehicle.driverPhone
    ? `tel:+${String(vehicle.driverPhone).replace(/\D/g, '').replace(/^0+/, '')}`
    : '';

  return (
    <section
      className="overflow-hidden rounded-2xl border border-slate-200 border-t-[3px] border-t-amber-500 bg-white shadow-[0_1px_2px_rgba(15,41,66,0.04),0_18px_40px_-32px_rgba(15,41,66,0.3)]"
      aria-label="Vehicle and captain"
    >
      <div className="flex flex-wrap items-start justify-between gap-3 px-4 pb-3 pt-4 sm:px-5">
        <div className="flex items-start gap-3">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-50 text-amber-600 ring-1 ring-amber-100">
            <Truck className="h-[18px] w-[18px]" aria-hidden="true" />
          </span>
          <div>
            <p className="text-[9.5px] font-bold uppercase tracking-[0.16em] text-slate-400">
              Fleet Assignment
            </p>
            <h2 className="text-[15px] font-extrabold text-[#0F2942]">Vehicle &amp; Captain</h2>
          </div>
        </div>
        <span
          className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[9.5px] font-bold uppercase tracking-[0.12em] ${
            assigned
              ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200'
              : 'bg-amber-50 text-amber-700 ring-1 ring-amber-200'
          }`}
        >
          <span
            className={`h-1.5 w-1.5 rounded-full ${assigned ? 'bg-emerald-500' : 'bg-amber-500'}`}
            aria-hidden="true"
          />
          {assigned ? 'Truck assigned' : 'Arranging vehicle'}
        </span>
      </div>

      <div className="px-4 pb-4 sm:px-5">
        {assigned ? (
          <div className="overflow-hidden rounded-xl border border-slate-200">
            <div className="grid grid-cols-1 divide-y divide-slate-200 sm:grid-cols-2 sm:divide-x sm:divide-y-0">
              <div className="bg-gradient-to-br from-amber-50/80 via-white to-white p-4">
                <p className="text-[9px] font-bold uppercase tracking-[0.16em] text-amber-700">
                  Vehicle
                </p>
                <div className="mt-2 flex items-center gap-2">
                  <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-white text-amber-600 shadow-sm ring-1 ring-amber-100">
                    <Truck className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <div className="min-w-0">
                    <p className="truncate text-[13px] font-extrabold text-[#0F2942]">
                      {vehicle.vehicleType || 'Verified truck'}
                    </p>
                    <p className="text-[10.5px] text-slate-500">
                      {vehicle.bodyType || 'Open body'} · Bihar Transport fleet
                    </p>
                  </div>
                </div>

                <div className="mt-3 inline-flex items-center gap-2 rounded-md border-2 border-[#0F2942]/60 bg-[#FACC15] px-3 py-1 shadow-inner">
                  <span className="text-[8px] font-black uppercase tracking-[0.1em] text-[#0F2942]/60">
                    IND
                  </span>
                  <span className="h-3 w-px bg-[#0F2942]/25" aria-hidden="true" />
                  <span className="font-mono text-[13px] font-black tracking-[0.12em] text-[#0F2942]">
                    {plateLabel(vehicle.vehicleNumber) || 'REG PENDING'}
                  </span>
                </div>

                <div className="mt-3 flex flex-wrap gap-1.5">
                  {vehicle.capacityKg ? (
                    <span className="rounded-full bg-white px-2 py-0.5 text-[10px] font-semibold text-slate-600 ring-1 ring-slate-200">
                      {withUnit(vehicle.capacityKg, 'kg')}
                    </span>
                  ) : null}
                  <span className="rounded-full bg-white px-2 py-0.5 text-[10px] font-semibold text-slate-600 ring-1 ring-slate-200">
                    GPS tracked
                  </span>
                  <span className="rounded-full bg-white px-2 py-0.5 text-[10px] font-semibold text-slate-600 ring-1 ring-slate-200">
                    Verified papers
                  </span>
                </div>
              </div>

              <div className="bg-gradient-to-br from-slate-50 via-white to-white p-4">
                <p className="text-[9px] font-bold uppercase tracking-[0.16em] text-slate-500">
                  Captain
                </p>
                <div className="mt-2 flex items-center gap-2.5">
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#0F2942] text-sm font-black text-white ring-4 ring-slate-100">
                    {initials(vehicle.driverName)}
                  </span>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <p className="truncate text-[13px] font-extrabold text-[#0F2942]">
                        {vehicle.driverName || 'Captain being assigned'}
                      </p>
                      {vehicle.driverVerified ? (
                        <BadgeCheck
                          className="h-4 w-4 shrink-0 text-emerald-600"
                          aria-label="Verified driver"
                        />
                      ) : null}
                    </div>
                    <p className="text-[10.5px] text-slate-500">
                      {vehicle.driverRating
                        ? `${Number(vehicle.driverRating).toFixed(1)} ★ rating`
                        : 'Bihar Transport verified crew'}
                      {vehicle.driverDeliveries
                        ? ` · ${Number(vehicle.driverDeliveries).toLocaleString('en-IN')} deliveries`
                        : ''}
                    </p>
                  </div>
                </div>

                <div className="mt-3 flex flex-wrap gap-1.5">
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 ring-1 ring-emerald-200">
                    <ShieldCheck className="h-3 w-3" aria-hidden="true" />
                    Verified captain
                  </span>
                  <span className="inline-flex items-center gap-1 rounded-full bg-white px-2 py-0.5 text-[10px] font-semibold text-slate-600 ring-1 ring-slate-200">
                    <PhoneCall className="h-3 w-3" aria-hidden="true" />
                    Dispatch connected
                  </span>
                </div>

                {callUrl ? (
                  <a
                    href={callUrl}
                    className="mt-3 inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-[#0F2942] px-3 py-2 text-[11.5px] font-bold text-white transition hover:bg-[#16294a] focus:outline-none focus:ring-2 focus:ring-[#0F2942]/30"
                  >
                    <Phone className="h-3.5 w-3.5" aria-hidden="true" />
                    Call Driver
                  </a>
                ) : (
                  <a
                    href={buildCallUrl(care)}
                    className="mt-3 inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-[11.5px] font-bold text-[#0F2942] transition hover:bg-slate-50 focus:outline-none focus:ring-2 focus:ring-[#0F2942]/20"
                  >
                    <Headset className="h-3.5 w-3.5" aria-hidden="true" />
                    Call Customer Care
                  </a>
                )}
                <p className="mt-1.5 text-center text-[9.5px] text-slate-400">
                  Driver contact is shared through the dispatch desk.
                </p>
              </div>
            </div>

            {vehicle.assignedAt ? (
              <div className="flex items-center gap-1.5 border-t border-slate-200 bg-slate-50/80 px-4 py-2 text-[10px] text-slate-500">
                <Check className="h-3 w-3 text-emerald-600" aria-hidden="true" />
                Fleet assigned {formatTimestamp(vehicle.assignedAt)}
              </div>
            ) : null}
          </div>
        ) : (
          <div className="relative overflow-hidden rounded-xl border border-amber-200 bg-amber-50/60 p-4">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 top-0 h-1/2 opacity-60"
              style={{
                backgroundImage:
                  'linear-gradient(100deg, transparent 20%, rgba(255,255,255,0.85) 42%, transparent 64%)',
                backgroundSize: '220% 100%',
                animation: 'shimmer 2.2s ease-in-out infinite',
              }}
            />
            <div className="relative flex items-start gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white text-amber-600 shadow-sm ring-1 ring-amber-100">
                <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <h3 className="text-[14px] font-extrabold text-[#0F2942]">
                  Fleet Allocation in Progress…
                </h3>
                <p className="mt-1 text-[12px] leading-relaxed text-slate-600">
                  Your booking is confirmed. The dispatch desk is matching a verified truck and
                  captain for{' '}
                  <strong className="font-semibold text-[#0F2942]">
                    {vehicle.requestedVehicleType || 'your route'}
                  </strong>
                  . Vehicle and driver details appear here automatically the moment they are
                  assigned.
                </p>
              </div>
            </div>

            <div className="relative mt-4 grid grid-cols-3 gap-2">
              {['Verified truck', 'Captain briefing', 'Documents'].map((step, index) => (
                <div
                  key={step}
                  className="rounded-lg border border-amber-200/70 bg-white/70 px-2 py-2 text-center"
                >
                  <span className="mx-auto flex h-5 w-5 items-center justify-center rounded-full bg-amber-100 text-[9px] font-black text-amber-700">
                    {index + 1}
                  </span>
                  <p className="mt-1 text-[9.5px] font-bold uppercase tracking-[0.06em] text-amber-800">
                    {step}
                  </p>
                </div>
              ))}
            </div>
            <p className="relative mt-3 flex items-center gap-1.5 text-[10.5px] text-amber-800/80">
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              No action needed — we will notify you as soon as the crew is locked.
            </p>
          </div>
        )}
      </div>
    </section>
  );
}

/* ── Cargo ─────────────────────────────────────────────────────────────── */

function CargoTile({ icon: Icon, label, value, detail, accent = 'text-indigo-600' }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-3">
      <div className="flex items-center gap-1.5">
        <Icon className={`h-3.5 w-3.5 ${accent}`} aria-hidden="true" />
        <p className="text-[9px] font-bold uppercase tracking-[0.14em] text-slate-500">{label}</p>
      </div>
      <p className="mt-1.5 text-[12.5px] font-bold leading-snug text-[#0F2942]" title={value || ''}>
        {value || '—'}
      </p>
      {detail ? (
        <p className="mt-0.5 text-[10.5px] leading-snug text-slate-500" title={detail}>
          {detail}
        </p>
      ) : null}
    </div>
  );
}

function ShipmentCargoCard({ view }) {
  const { cargo, customer } = view;
  const tripDetail = cargo.goodsCategory
    ? `${cargo.goodsCategory}${cargo.fragile ? ' · fragile' : ''}`
    : 'Single pickup · single drop';

  return (
    <section
      className="overflow-hidden rounded-2xl border border-slate-200 border-t-[3px] border-t-indigo-600 bg-white shadow-[0_1px_2px_rgba(15,41,66,0.04),0_18px_40px_-32px_rgba(15,41,66,0.3)]"
      aria-label="Shipment and cargo"
    >
      <div className="flex items-start gap-3 px-4 pb-3 pt-4 sm:px-5">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600 ring-1 ring-indigo-100">
          <Package className="h-[18px] w-[18px]" aria-hidden="true" />
        </span>
        <div>
          <p className="text-[9.5px] font-bold uppercase tracking-[0.16em] text-slate-400">
            Consignment
          </p>
          <h2 className="text-[15px] font-extrabold text-[#0F2942]">Shipment &amp; Cargo</h2>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-2.5 px-4 pb-4 sm:grid-cols-2 sm:px-5 lg:grid-cols-3">
        <CargoTile
          icon={User}
          label="Customer / Party"
          value={customer.name || '—'}
          detail={customer.fullNameVisible ? 'Booking customer' : 'Name masked for privacy'}
        />
        <CargoTile
          icon={Phone}
          label="Contact Number"
          value={customer.phone || '—'}
          detail="Used for dispatch updates"
        />
        <CargoTile
          icon={Package}
          label="Material / Cargo"
          value={cargo.material || '—'}
          detail={cargo.fragile ? 'Fragile handling requested' : 'Standard handling'}
        />
        <CargoTile
          icon={Scale}
          label="Quantity & Weight"
          value={cargo.quantityLabel || cargo.weightLabel || '—'}
          detail={
            cargo.quantityLabel && cargo.weightLabel && cargo.quantityLabel !== cargo.weightLabel
              ? `Weight: ${cargo.weightLabel}`
              : 'Declared by customer'
          }
        />
        <CargoTile
          icon={RouteIcon}
          label="Trip Type"
          value={cargo.tripType || 'Point-to-point'}
          detail={tripDetail}
          accent="text-[#1D4ED8]"
        />
        <CargoTile
          icon={StickyNote}
          label="Special Instructions"
          value={cargo.specialInstructions || 'None specified'}
          detail={cargo.specialInstructions ? 'Shared with the captain' : 'Standard consignment'}
          accent="text-amber-600"
        />
      </div>
    </section>
  );
}

/* ── Commercial & payment ──────────────────────────────────────────────── */

function MoneyRow({ label, value, hint, emphasis = false }) {
  return (
    <div className="flex items-start justify-between gap-3">
      <div className="min-w-0">
        <p className={`text-[12px] ${emphasis ? 'font-bold text-[#0F2942]' : 'text-slate-600'}`}>
          {label}
        </p>
        {hint ? <p className="mt-0.5 text-[10px] leading-snug text-slate-400">{hint}</p> : null}
      </div>
      <p
        className={`shrink-0 tabular-nums ${
          emphasis ? 'text-[13px] font-extrabold text-[#0F2942]' : 'text-[12px] font-semibold text-[#0F2942]'
        }`}
      >
        {value}
      </p>
    </div>
  );
}

function CommercialCard({ view }) {
  const { commercial } = view;
  const gstPct = commercial.gstPercentage != null ? `${commercial.gstPercentage}%` : '';
  const gstHint =
    commercial.gstMode === 'RCM'
      ? 'Reverse charge — GST is payable by the recipient'
      : commercial.gstMode === 'FCM'
        ? 'Forward charge — included in the final price'
        : commercial.gstMode === 'Exempt'
          ? 'GST exempt consignment'
          : 'GST treatment recorded on the quotation';

  return (
    <section
      className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-[0_1px_2px_rgba(15,41,66,0.04),0_18px_40px_-32px_rgba(15,41,66,0.3)]"
      aria-label="Commercial and payment breakdown"
    >
      <div className="flex items-center justify-between gap-3 border-b border-slate-100 px-4 py-3.5">
        <div className="flex items-center gap-2.5">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-50 text-emerald-700 ring-1 ring-emerald-100">
            <IndianRupee className="h-4 w-4" aria-hidden="true" />
          </span>
          <div>
            <p className="text-[9px] font-bold uppercase tracking-[0.16em] text-slate-400">
              Commercial
            </p>
            <h2 className="text-[13px] font-extrabold text-[#0F2942]">Payment Breakdown</h2>
          </div>
        </div>
        <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[9px] font-bold uppercase tracking-[0.1em] text-emerald-700 ring-1 ring-emerald-200">
          Finalised
        </span>
      </div>

      <div className="p-4">
        <div className="rounded-xl border border-emerald-100 bg-gradient-to-br from-emerald-50/90 via-white to-white p-3.5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-[9px] font-bold uppercase tracking-[0.16em] text-emerald-700">
                Final Freight
              </p>
              <p className="mt-1 text-[1.65rem] font-black leading-none tracking-tight text-[#0F2942] tabular-nums">
                {commercial.finalPriceLabel}
              </p>
            </div>
            <span
              className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[9px] font-bold uppercase tracking-[0.08em] ${toneClasses(
                commercial.paymentTone
              )}`}
            >
              <Wallet className="h-3 w-3" aria-hidden="true" />
              {commercial.paymentStatus}
            </span>
          </div>
          <p className="mt-1.5 text-[10.5px] leading-snug text-slate-500">
            Confirmed total billing amount for this consignment
            {commercial.quoteRef ? ` · Quotation ${commercial.quoteRef}` : ''}
          </p>
        </div>

        <div className="mt-4 space-y-2.5">
          <MoneyRow
            label="Base freight"
            value={commercial.baseFreight != null ? formatINR(commercial.baseFreight) : '—'}
          />
          <MoneyRow
            label={`GST ${commercial.gstMode !== '—' ? `· ${commercial.gstMode}` : ''} ${gstPct}`.trim()}
            value={
              commercial.gstMode === 'Exempt'
                ? 'Exempt'
                : commercial.gstAmount != null
                  ? formatINR(commercial.gstAmount)
                  : '—'
            }
            hint={gstHint}
          />
          <MoneyRow
            label="Additional charges"
            value={commercial.additionalCharges ? formatINR(commercial.additionalCharges) : '—'}
            hint={
              commercial.additionalChargeItems.length > 0
                ? `${commercial.additionalChargeItems.length} itemised charge${
                    commercial.additionalChargeItems.length === 1 ? '' : 's'
                  }`
                : 'No additional charges recorded'
            }
          />
        </div>

        {commercial.additionalChargeItems.length > 0 ? (
          <ul className="mt-3 space-y-1.5 rounded-lg border border-slate-200 bg-slate-50/70 p-2.5">
            {commercial.additionalChargeItems.map((item, index) => (
              <li
                key={`${item.name}-${index}`}
                className="flex items-start justify-between gap-2 text-[10.5px]"
              >
                <span className="min-w-0 text-slate-600">
                  {item.name}
                  {item.quantity && item.quantity !== 1
                    ? ` × ${withUnit(item.quantity, item.unit)}`
                    : item.unit
                      ? ` · ${item.unit}`
                      : ''}
                </span>
                <span className="shrink-0 font-semibold text-[#0F2942] tabular-nums">
                  {formatINR(item.total)}
                </span>
              </li>
            ))}
          </ul>
        ) : null}

        <div className="mt-4 border-t border-slate-100 pt-3.5">
          <div className="flex items-center justify-between gap-2">
            <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-slate-500">
              Payment Schedule
            </p>
            {commercial.scheduleLabel ? (
              <span className="text-[9.5px] text-slate-400">{commercial.scheduleLabel}</span>
            ) : null}
          </div>

          <ul className="mt-2.5 space-y-2">
            {commercial.schedule.length > 0 ? (
              commercial.schedule.map((row, index) => (
                <li
                  key={`${row.label}-${index}`}
                  className="flex items-start justify-between gap-2 rounded-lg border border-slate-100 bg-slate-50/70 px-2.5 py-2"
                >
                  <div className="min-w-0">
                    <p className="text-[11px] font-semibold text-[#0F2942]">{row.label}</p>
                    <p className="text-[9px] font-medium uppercase tracking-[0.08em] text-slate-400">
                      Milestone {index + 1}
                    </p>
                  </div>
                  <div className="shrink-0 text-right">
                    <p className="text-[11.5px] font-bold text-[#0F2942] tabular-nums">
                      {formatINR(row.amount)}
                    </p>
                    <span
                      className={`mt-0.5 inline-flex rounded-full px-1.5 py-0.5 text-[8.5px] font-bold uppercase tracking-[0.08em] ${
                        row.status === 'Paid'
                          ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200'
                          : 'bg-amber-50 text-amber-700 ring-1 ring-amber-200'
                      }`}
                    >
                      {row.status}
                    </span>
                  </div>
                </li>
              ))
            ) : (
              <li className="rounded-lg border border-slate-100 bg-slate-50/70 px-2.5 py-2 text-[11px] text-slate-500">
                Payment milestones will appear once the quotation schedule is available.
              </li>
            )}
          </ul>

          <div className="mt-3 flex items-center justify-between gap-2 rounded-lg bg-[#0F2942] px-3 py-2.5 text-white">
            <div>
              <p className="text-[9px] font-bold uppercase tracking-[0.14em] text-slate-300">
                Balance due
              </p>
              <p className="text-[10px] text-slate-400">As per confirmed schedule</p>
            </div>
            <p className="text-[15px] font-black tabular-nums">
              {commercial.balanceDue != null ? formatINR(commercial.balanceDue) : '—'}
            </p>
          </div>
        </div>

        <p className="mt-3 flex items-start gap-1.5 text-[9.5px] leading-snug text-slate-400">
          <Info className="mt-0.5 h-3 w-3 shrink-0" aria-hidden="true" />
          Payment status is updated by the Bihar Transport accounts desk. No payment is collected
          from this page.
        </p>
      </div>
    </section>
  );
}

/* ── Documents vault ───────────────────────────────────────────────────── */

function DocumentRow({ icon: Icon, title, subtitle, available, locked, lockedLabel, action }) {
  return (
    <div className="flex items-start gap-3 px-4 py-3">
      <span
        className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ring-1 ${
          available
            ? 'bg-slate-900 text-white ring-slate-900'
            : 'bg-slate-50 text-slate-400 ring-slate-200'
        }`}
      >
        <Icon className="h-4 w-4" aria-hidden="true" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-[12px] font-bold text-[#0F2942]">{title}</p>
        <p className="mt-0.5 text-[10.5px] leading-snug text-slate-500">{subtitle}</p>
        {locked && lockedLabel ? (
          <p className="mt-1 inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[9px] font-bold uppercase tracking-[0.06em] text-amber-700 ring-1 ring-amber-200">
            <LockKeyhole className="h-2.5 w-2.5" aria-hidden="true" />
            {lockedLabel}
          </p>
        ) : null}
      </div>
      <div className="shrink-0 pt-0.5">{action}</div>
    </div>
  );
}

function DocumentsVault({ view, quotation, onDownloadQuotation, bill = null, billPdfUrl = null }) {
  const canDownloadQuotation = Boolean(quotation && onDownloadQuotation);
  const lrUnlocked = view.documents.lr.unlocked;
  const podUnlocked = view.documents.pod.unlocked;
  const quoteReference = quotation?.quotation_number || view.commercial.quoteRef || '';

  return (
    <section
      className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-[0_1px_2px_rgba(15,41,66,0.04),0_18px_40px_-32px_rgba(15,41,66,0.3)]"
      aria-label="Digital trip documents"
    >
      <div className="flex items-center justify-between gap-3 border-b border-slate-100 px-4 py-3.5">
        <div className="flex items-center gap-2.5">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-100 text-slate-700 ring-1 ring-slate-200">
            <FolderLock className="h-4 w-4" aria-hidden="true" />
          </span>
          <div>
            <p className="text-[9px] font-bold uppercase tracking-[0.16em] text-slate-400">
              Document Vault
            </p>
            <h2 className="text-[13px] font-extrabold text-[#0F2942]">Trip Documents</h2>
          </div>
        </div>
        <span className="text-[9px] font-semibold uppercase tracking-[0.1em] text-slate-400">
          {view.bookingId || 'Booking'}
        </span>
      </div>

      <div className="divide-y divide-slate-100">
        <DocumentRow
          icon={FileText}
          title="Confirmed Quotation"
          subtitle={
            quoteReference
              ? `Quotation ${quoteReference} · accepted and locked`
              : 'The final quote accepted for this booking'
          }
          available={Boolean(quoteReference)}
          action={
            canDownloadQuotation ? (
              <button
                type="button"
                onClick={onDownloadQuotation}
                className="inline-flex items-center gap-1 rounded-lg bg-[#0F2942] px-2.5 py-1.5 text-[10px] font-bold text-white transition hover:bg-[#16294a] focus:outline-none focus:ring-2 focus:ring-[#0F2942]/30"
              >
                <Download className="h-3 w-3" aria-hidden="true" />
                Download
              </button>
            ) : (
              <span className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 px-2.5 py-1.5 text-[9.5px] font-bold uppercase tracking-[0.06em] text-emerald-700 ring-1 ring-emerald-200">
                <Check className="h-2.5 w-2.5" aria-hidden="true" />
                On file
              </span>
            )
          }
        />

        <DocumentRow
          icon={Receipt}
          title="Bill of Supply"
          subtitle={
            bill
              ? `Bill ${bill.invoiceNumber} · ${formatINR(bill.grandTotal)} · issued ${formatLongDate(bill.sentAt)}`
              : 'Issued after your final customer bill is generated'
          }
          available={Boolean(bill)}
          action={
            bill && billPdfUrl ? (
              <a
                href={billPdfUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 rounded-lg bg-[#0F2942] px-2.5 py-1.5 text-[10px] font-bold text-white transition hover:bg-[#16294a] focus:outline-none focus:ring-2 focus:ring-[#0F2942]/30"
              >
                <Download className="h-3 w-3" aria-hidden="true" />
                Download
              </a>
            ) : (
              <span className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2.5 py-1.5 text-[9.5px] font-bold text-slate-400">
                Not issued
              </span>
            )
          }
        />

        <DocumentRow
          icon={FileCheck2}
          title="Consignment Note / Bilty (LR)"
          subtitle={
            view.documents.lr.url
              ? 'Issued at dispatch and attached to this consignment'
              : lrUnlocked
                ? 'Dispatch is preparing the consignment note'
                : 'Generated when your shipment leaves the origin'
          }
          available={Boolean(view.documents.lr.url)}
          locked={!lrUnlocked}
          lockedLabel="Unlocks at Dispatch"
          action={
            view.documents.lr.url ? (
              <a
                href={view.documents.lr.url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[10px] font-bold text-[#0F2942] transition hover:bg-slate-50"
              >
                <Download className="h-3 w-3" aria-hidden="true" />
                Download
              </a>
            ) : (
              <span className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2.5 py-1.5 text-[9.5px] font-bold text-slate-400">
                {lrUnlocked ? 'Preparing' : 'Locked'}
              </span>
            )
          }
        />

        <DocumentRow
          icon={ClipboardCheck}
          title="Proof of Delivery (POD)"
          subtitle={
            view.documents.pod.url
              ? 'Signed delivery receipt uploaded against this booking'
              : podUnlocked
                ? 'Delivery is complete — POD upload is in progress'
                : 'Signed delivery receipt, collected at the destination'
          }
          available={Boolean(view.documents.pod.url)}
          locked={!podUnlocked}
          lockedLabel="Unlocks at Delivery"
          action={
            view.documents.pod.url ? (
              <a
                href={view.documents.pod.url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[10px] font-bold text-[#0F2942] transition hover:bg-slate-50"
              >
                <Eye className="h-3 w-3" aria-hidden="true" />
                View POD
              </a>
            ) : (
              <span className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2.5 py-1.5 text-[9.5px] font-bold text-slate-400">
                {podUnlocked ? 'Awaiting upload' : 'Locked'}
              </span>
            )
          }
        />
      </div>

      <div className="border-t border-slate-100 bg-slate-50/70 px-4 py-2.5">
        <p className="flex items-start gap-1.5 text-[9.5px] leading-snug text-slate-500">
          <ShieldCheck className="mt-0.5 h-3 w-3 shrink-0 text-emerald-600" aria-hidden="true" />
          Documents are generated from the confirmed booking record. This page never displays a
          draft or an unsigned copy.
        </p>
      </div>
    </section>
  );
}

/* ── Activity ──────────────────────────────────────────────────────────── */

function ActivityTimeline({ activity, updatedAt }) {
  return (
    <section
      className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-[0_1px_2px_rgba(15,41,66,0.04),0_18px_40px_-32px_rgba(15,41,66,0.3)]"
      aria-label="Live activity timeline"
    >
      <div className="flex items-center justify-between gap-3 border-b border-slate-100 px-4 py-3.5">
        <div className="flex items-center gap-2.5">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-50 text-[#1D4ED8] ring-1 ring-blue-100">
            <Activity className="h-4 w-4" aria-hidden="true" />
          </span>
          <div>
            <p className="text-[9px] font-bold uppercase tracking-[0.16em] text-slate-400">
              Live Updates
            </p>
            <h2 className="text-[13px] font-extrabold text-[#0F2942]">Activity Timeline</h2>
          </div>
        </div>
        <span className="inline-flex items-center gap-1 rounded-full bg-slate-50 px-2 py-0.5 text-[8.5px] font-bold uppercase tracking-[0.08em] text-slate-500 ring-1 ring-slate-200">
          <RefreshCw className="h-2.5 w-2.5" aria-hidden="true" />
          Auto
        </span>
      </div>

      <div className="p-4">
        {activity.length > 0 ? (
          <ol className="relative ml-1.5 border-l border-slate-200 pl-4">
            {activity.map((item, index) => (
              <li key={`${item.label}-${item.timestamp}-${index}`} className="relative pb-4 last:pb-0">
                <span
                  className={`absolute -left-[22px] top-1 h-2.5 w-2.5 rounded-full ring-4 ring-white ${activityDot(
                    item.tone
                  )}`}
                  aria-hidden="true"
                />
                <p className="text-[11.5px] font-bold leading-snug text-[#0F2942]">{item.label}</p>
                <p className="mt-0.5 text-[9.5px] font-medium uppercase tracking-[0.05em] text-slate-400">
                  {formatTimestamp(item.timestamp)}
                </p>
                {item.detail ? (
                  <p className="mt-1 text-[10.5px] leading-snug text-slate-500">{item.detail}</p>
                ) : null}
              </li>
            ))}
          </ol>
        ) : (
          <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/60 px-3 py-6 text-center">
            <Clock3 className="mx-auto h-5 w-5 text-slate-300" aria-hidden="true" />
            <p className="mt-2 text-[11.5px] font-semibold text-slate-600">
              Live updates will appear here
            </p>
            <p className="mt-1 text-[10.5px] text-slate-400">
              Every assignment, loading update and transit milestone lands in this feed.
            </p>
          </div>
        )}

        {updatedAt ? (
          <p className="mt-3 border-t border-slate-100 pt-2.5 text-[9px] text-slate-400">
            Last synced {formatTimestamp(updatedAt)}
          </p>
        ) : null}
      </div>
    </section>
  );
}

/* ── Support ───────────────────────────────────────────────────────────── */

function SupportPanel({ bookingId, care }) {
  const whatsappUrl = buildBookingUpdateWhatsAppUrl(care, bookingId);
  const callUrl = buildCallUrl(care);

  return (
    <section
      className="overflow-hidden rounded-2xl border border-slate-200 border-t-[3px] border-t-emerald-600 bg-white shadow-[0_1px_2px_rgba(15,41,66,0.04),0_18px_40px_-32px_rgba(15,41,66,0.3)]"
      aria-label="Dedicated support"
    >
      <div className="flex items-center gap-2.5 px-4 pb-2 pt-4">
        <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-50 text-emerald-700 ring-1 ring-emerald-100">
          <Headset className="h-4 w-4" aria-hidden="true" />
        </span>
        <div>
          <p className="text-[9px] font-bold uppercase tracking-[0.16em] text-slate-400">
            Human Help
          </p>
          <h2 className="text-[13px] font-extrabold text-[#0F2942]">Dedicated Support</h2>
        </div>
      </div>

      <div className="p-4">
        <div className="rounded-xl border border-emerald-100 bg-emerald-50/60 px-3 py-2.5">
          <p className="flex items-center gap-1.5 text-[10.5px] font-semibold text-emerald-800">
            <Clock3 className="h-3.5 w-3.5" aria-hidden="true" />
            {care?.hours || 'Mon – Sat, 8:00 AM – 8:00 PM'}
          </p>
          <p className="mt-1 text-[9.5px] leading-snug text-emerald-900/60">
            Quote your Booking ID <span className="font-mono font-bold">{bookingId || '—'}</span>{' '}
            and our desk can see the live lifecycle.
          </p>
        </div>

        <div className="mt-3 space-y-2">
          {whatsappUrl ? (
            <a
              href={whatsappUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-2.5 rounded-xl border border-emerald-200 bg-white px-3 py-2.5 transition hover:bg-emerald-50/50 focus:outline-none focus:ring-2 focus:ring-emerald-200"
            >
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600">
                <MessageCircle className="h-4 w-4" aria-hidden="true" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-[11.5px] font-bold text-[#0F2942]">
                  WhatsApp Support
                </span>
                <span className="block truncate text-[10px] text-slate-500">
                  Message pre-filled with your Booking ID
                </span>
              </span>
              <ExternalLink className="h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden="true" />
            </a>
          ) : null}

          <a
            href={callUrl || '#support'}
            className="flex items-center gap-2.5 rounded-xl border border-slate-200 bg-white px-3 py-2.5 transition hover:bg-slate-50 focus:outline-none focus:ring-2 focus:ring-slate-200"
          >
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#0F2942]/5 text-[#0F2942]">
              <PhoneCall className="h-4 w-4" aria-hidden="true" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-[11.5px] font-bold text-[#0F2942]">Call Customer Care</span>
              <span className="block truncate text-[10px] text-slate-500">
                {care?.phoneDisplay || 'Speak to the Bihar Transport desk'}
              </span>
            </span>
            <ArrowRight className="h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden="true" />
          </a>
        </div>

        {care?.name ? (
          <p className="mt-3 text-center text-[9.5px] text-slate-400">
            {care.name}
            {care.designation ? ` · ${care.designation}` : ''}
          </p>
        ) : null}
      </div>
    </section>
  );
}

/* ── Unavailable state ─────────────────────────────────────────────────── */

function BookingUnavailable({ id, rateLimited, retrying, onRetry }) {
  return (
    <div className="relative min-h-[70vh] bg-slate-100/90 px-4 py-10 sm:px-6">
      <SEO
        title={`Booking ${id || ''} | Bihar Transport`}
        description="Open a confirmed Bihar Transport booking to see its live lifecycle, commercial record and documents."
        noindex
      />
      <div className="mx-auto max-w-lg overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-[0_30px_70px_-45px_rgba(15,41,66,0.5)]">
        <div className="bg-gradient-to-r from-[#0F2942] to-[#13385C] px-6 py-5 text-white">
          <p className="text-[9.5px] font-bold uppercase tracking-[0.18em] text-emerald-200">
            Confirmed Booking
          </p>
          <p className="mt-1 font-mono text-lg font-extrabold tracking-[0.06em]">{id || '—'}</p>
        </div>
        <div className="px-6 py-6 text-center">
          <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-amber-50 text-amber-600 ring-1 ring-amber-100">
            <Info className="h-6 w-6" aria-hidden="true" />
          </span>
          <h1 className="mt-3 text-lg font-extrabold text-[#0F2942]">
            {rateLimited ? 'Tracking is temporarily paused' : "We couldn't open this booking here"}
          </h1>
          <p className="mt-2 text-[12.5px] leading-relaxed text-slate-600">
            {rateLimited
              ? 'The public tracking service is receiving too many requests right now. Your booking is safe — please wait a moment and try again.'
              : 'This ID may belong to an older booking, or this browser may not have the access link. You can retry, track with the Booking ID, or start a fresh booking.'}
          </p>
          <div className="mt-5 flex flex-col gap-2">
            <button
              type="button"
              onClick={onRetry}
              disabled={retrying}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#0F2942] px-4 py-2.5 text-[12.5px] font-bold text-white transition hover:bg-[#16294a] disabled:cursor-not-allowed disabled:opacity-60"
            >
              <RefreshCw className={`h-4 w-4 ${retrying ? 'animate-spin' : ''}`} aria-hidden="true" />
              {retrying ? 'Checking…' : 'Try again'}
            </button>
            <Link
              to={id ? `/track/${encodeURIComponent(id)}` : '/track'}
              className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 px-4 py-2.5 text-[12.5px] font-bold text-[#0F2942] transition hover:bg-slate-50"
            >
              <Navigation className="h-4 w-4" aria-hidden="true" />
              Track with this ID
            </Link>
            <Link
              to="/book-transport"
              className="inline-flex items-center justify-center rounded-xl px-4 py-2 text-[11.5px] font-semibold text-slate-500 transition hover:text-[#0F2942]"
            >
              Book another transport
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ── Page ──────────────────────────────────────────────────────────────── */

export default function BookingConfirmed() {
  const { idOrNumber } = useParams();
  const navigate = useNavigate();
  const location = useLocation();

  const seed = useMemo(() => {
    const state = location.state;
    if (!state || typeof state !== 'object') return {};
    return {
      enquiry: state.enquiry && typeof state.enquiry === 'object' ? state.enquiry : null,
      quotation:
        state.quotation && typeof state.quotation === 'object' ? state.quotation : null,
      tracking:
        state.tracking && typeof state.tracking === 'object' ? state.tracking : null,
    };
    // The seed is intentionally read once per mount. Re-reading it on every
    // location change would overwrite fresh server data with stale router state.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const hasStoredToken = useMemo(() => Boolean(getStoredEnquiryToken(idOrNumber)), [idOrNumber]);
  const { user } = useContext(AuthContext);
  // The public tracking endpoint is the only read a guest needs. The customer
  // enquiry endpoint is ownership-guarded, so it is skipped entirely when this
  // browser has neither the scoped enquiry token nor a signed-in customer —
  // avoiding a guaranteed 403 on every shared link.
  const canReadEnquiry = hasStoredToken || Boolean(user);

  const enquiryQuery = useQuery({
    queryKey: [CONFIRMED_QUERY_KEY, idOrNumber, 'enquiry'],
    enabled: Boolean(idOrNumber) && canReadEnquiry,
    staleTime: 0,
    retry: (failureCount, error) => {
      const status = error?.response?.status;
      if (status && status >= 400 && status < 500) return false;
      return failureCount < 1;
    },
    initialData: seed.enquiry || undefined,
    queryFn: async ({ signal }) => {
      const { data } = await enquiryAPI.get(idOrNumber, { signal });
      return data?.data || null;
    },
  });

  const trackingQuery = useQuery({
    queryKey: [CONFIRMED_QUERY_KEY, idOrNumber, 'tracking'],
    enabled: Boolean(idOrNumber),
    staleTime: 30_000,
    initialData: seed.tracking || undefined,
    retry: (failureCount, error) =>
      classifyTrackError(error) === 'UNREACHABLE' && failureCount < 1,
    queryFn: async () => {
      const { data } = await publicTrackingAPI.get(idOrNumber);
      return data?.data || null;
    },
    refetchInterval: (query) => {
      const data = query.state.data;
      if (!data) return false;
      if (data.currentStage === 'COMPLETED' || data.currentStage === 'CANCELLED') return false;
      return 45_000;
    },
  });

  const enquiry = enquiryQuery.data || seed.enquiry || null;
  const tracking = trackingQuery.data || seed.tracking || null;

  const quoteQuery = useQuery({
    queryKey: [CONFIRMED_QUERY_KEY, idOrNumber, 'quote'],
    enabled: Boolean(idOrNumber) && canReadEnquiry,
    staleTime: 0,
    retry: false,
    initialData: seed.quotation ? { quotation: seed.quotation } : undefined,
    queryFn: async ({ signal }) => {
      const { data } = await enquiryAPI.getQuote(idOrNumber, { signal });
      return data?.data || null;
    },
  });

  const quotation = quoteQuery.data?.quotation || seed.quotation || null;

  const careQuery = useQuery({
    queryKey: ['customer-care', 'confirmed-booking'],
    queryFn: () => fetchCustomerCare(),
    staleTime: 10 * 60_000,
    retry: false,
  });
  // The server answers with isConfigured:false and blank phone fields when the
  // support desk is not configured for an environment. Spreading that over the
  // build-time profile would erase the working number, so blank fields fall
  // back to the same profile the rest of the public site uses.
  const care = useMemo(() => {
    const profile = careQuery.data;
    if (!profile) return FALLBACK_CUSTOMER_CARE;
    return {
      ...FALLBACK_CUSTOMER_CARE,
      ...profile,
      name: profile.name || FALLBACK_CUSTOMER_CARE.name,
      designation: profile.designation || FALLBACK_CUSTOMER_CARE.designation,
      phoneDigits: profile.phoneDigits || FALLBACK_CUSTOMER_CARE.phoneDigits,
      phoneDisplay: profile.phoneDisplay || FALLBACK_CUSTOMER_CARE.phoneDisplay,
      callUrl: profile.callUrl || FALLBACK_CUSTOMER_CARE.callUrl,
      hours: profile.hours || FALLBACK_CUSTOMER_CARE.hours,
    };
  }, [careQuery.data]);

  const view = useMemo(
    () =>
      buildConfirmedBookingView({
        fallbackId: idOrNumber,
        enquiry,
        tracking,
        quotation,
      }),
    [idOrNumber, enquiry, tracking, quotation]
  );

  const displayId = view.bookingId || idOrNumber || '';
  const isLoadingView =
    !seed.enquiry &&
    !tracking &&
    (enquiryQuery.isPending || trackingQuery.isPending);

  // The customer's Bill of Supply. The public endpoint is deliberately
  // SENT-only, so a draft in the admin console can never appear in this vault.
  // A 404 simply means the bill has not been issued yet.
  const billQuery = useQuery({
    queryKey: [CONFIRMED_QUERY_KEY, idOrNumber, 'bill'],
    enabled: Boolean(displayId) && view.isConfirmed,
    staleTime: 60_000,
    retry: false,
    queryFn: async () => {
      const { data } = await publicBillingAPI.getBill(displayId);
      return data?.data || null;
    },
  });

  const bill = billQuery.data || null;
  const billPdfUrl = bill && displayId ? publicBillingAPI.billPdfUrl(displayId) : null;

  /* Pre-confirmation IDs belong on the enquiry page, which is the page built
     to collect a decision. This is a redirect, never a silent rewrite: the
     lifecycle ID in the URL does not change. */
  const redirectedRef = useRef(false);
  useEffect(() => {
    if (redirectedRef.current) return;
    if (!enquiry && !tracking) return;

    const statuses = [
      enquiry?.status,
      enquiry?.booking?.status,
      tracking?.currentStage,
    ].filter(Boolean);
    if (statuses.length === 0) return;

    const confirmed =
      tracking?.isConfirmedBooking === true ||
      statuses.some((status) => isConfirmedLifecycleStatus(status));
    if (confirmed) return;

    redirectedRef.current = true;
    navigate(`/booking/enquiry/${encodeURIComponent(idOrNumber)}`, { replace: true });
  }, [enquiry, tracking, idOrNumber, navigate]);

  const [copied, setCopied] = useState(false);
  const copyTimerRef = useRef(null);

  useEffect(() => () => clearTimeout(copyTimerRef.current), []);

  const copyBookingId = useCallback(async () => {
    if (!displayId) return;
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(displayId);
      } else {
        const textarea = document.createElement('textarea');
        textarea.value = displayId;
        textarea.setAttribute('readonly', '');
        textarea.style.position = 'fixed';
        textarea.style.opacity = '0';
        document.body.appendChild(textarea);
        textarea.select();
        document.execCommand('copy');
        document.body.removeChild(textarea);
      }
    } catch {
      return;
    }
    setCopied(true);
    clearTimeout(copyTimerRef.current);
    copyTimerRef.current = setTimeout(() => setCopied(false), 1800);
  }, [displayId]);

  const downloadQuotation = useCallback(() => {
    if (!quotation || !displayId) return;
    try {
      const html = buildQuotationHtml({
        quote: {
          rateType: quotation.rate_type,
          unitRateInr: quotation.rate,
          gstType:
            quotation.gst_type === 'FORWARD_CHARGE'
              ? 'FCM'
              : quotation.gst_type === 'EXEMPT'
                ? 'NONE'
                : quotation.gst_type,
          gstRatePercent: quotation.gst_percentage,
          gstOnFreightInr: quotation.gst_amount,
          quotationValidityDays: quotation.validity_days,
          quoteValidUntil: quotation.valid_until,
          paymentScheduleType: quotation.payment_schedule_type,
          paymentMilestones: Array.isArray(quotation.milestones)
            ? quotation.milestones.map((milestone) => ({
                description: milestone.due_point,
                mode: milestone.amount_type === 'PERCENTAGE' ? 'PERCENT' : 'FIXED',
                value: milestone.amount_value,
              }))
            : [],
          additionalChargeItems: Array.isArray(quotation.additional_charges)
            ? quotation.additional_charges.map((charge) => ({
                name: charge.charges_name,
                rateInr: charge.rate,
                quantity: charge.quantity,
                unitLabel: charge.quantity_unit,
                taxPercent: charge.tax_rate,
              }))
            : [],
          additionalChargesTaxInr: quotation.additional_charges_tax,
          totalBillingAmountInr: quotation.total_billing_amount,
          baseFreightInr: quotation.total_freight,
        },
        request: {
          referenceCode: displayId,
          customerName: view.customer.name,
          customerPhone: view.customer.phone,
          vehicleType: view.vehicle.vehicleType || view.vehicle.requestedVehicleType,
          materialGoods: view.cargo.material,
          approxWeight: view.cargo.weightLabel,
          pickupAddress: view.route.pickupAddress || view.route.pickupLabel,
          dropAddress: view.route.dropAddress || view.route.dropLabel,
          distanceKm: view.route.distanceKm,
          pickupDate: view.route.pickupDate,
        },
        vehicleAndDriver: {
          vehicleNumber: view.vehicle.vehicleNumber || null,
          vehicleType: view.vehicle.vehicleType || null,
          driverName: view.vehicle.driverName || null,
        },
        preparedBy: 'Bihar Transport',
      });
      if (html) downloadQuotationPdf(html, `quotation-${displayId}`);
    } catch {
      // A failed download must never take the customer off the confirmation page.
    }
  }, [quotation, displayId, view]);

  const retry = useCallback(() => {
    trackingQuery.refetch();
    if (canReadEnquiry) enquiryQuery.refetch();
  }, [trackingQuery, enquiryQuery, canReadEnquiry]);

  const trackingErrorKind = trackingQuery.isError
    ? classifyTrackError(trackingQuery.error)
    : null;

  const hasAnyData = Boolean(enquiry || tracking || quotation);
  const showUnavailable =
    !hasAnyData &&
    !enquiryQuery.isFetching &&
    !trackingQuery.isFetching &&
    (enquiryQuery.isError || trackingQuery.isError);

  if (showUnavailable) {
    return (
      <BookingUnavailable
        id={idOrNumber}
        rateLimited={trackingErrorKind === 'RATE_LIMITED'}
        retrying={trackingQuery.isFetching}
        onRetry={retry}
      />
    );
  }

  return (
    <div className="relative min-h-screen bg-slate-100/90">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-[540px] bg-gradient-to-b from-[#0F2942]/[0.055] via-slate-100/40 to-transparent"
      />
      <SEO
        title={`Booking Confirmed · ${displayId || 'Bihar Transport'}`}
        description={`Live Bihar Transport booking lifecycle for ${displayId || 'your consignment'}: route, vehicle, commercial record, documents and delivery updates.`}
        noindex
      />

      <div className="relative mx-auto max-w-[1280px] px-4 py-6 sm:px-6 lg:py-8">
        <ConfirmationBanner
          bookingId={displayId}
          finalPriceLabel={view.commercial.finalPriceLabel}
          paymentStatus={view.commercial.paymentStatus}
          paymentTone={view.commercial.paymentTone}
          quoteRef={view.commercial.quoteRef}
          loadingPrice={isLoadingView && view.commercial.finalPrice === null}
          copied={copied}
          onCopy={copyBookingId}
        />

        {trackingErrorKind === 'RATE_LIMITED' && hasAnyData ? (
          <p className="mt-3 flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50/80 px-3 py-2 text-[11px] text-amber-800">
            <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            Live tracking is briefly rate-limited. The confirmed booking details below are still
            authoritative and will refresh automatically.
          </p>
        ) : null}

        <div className="mt-5">
          <LifecycleStepper
            activeIndex={view.lifecycleIndex}
            complete={view.lifecycleComplete}
            timestamps={view.stageTimestamps}
          />
        </div>

        <div className="mt-6 grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
          <div className="space-y-6 lg:col-span-8">
            <RouteCard view={view} complete={view.lifecycleComplete} />
            <VehicleCaptainCard view={view} care={care} />
            <ShipmentCargoCard view={view} />
          </div>

          <aside className="space-y-6 lg:col-span-4 lg:sticky lg:top-24">
            <CommercialCard view={view} />
            <DocumentsVault
              view={view}
              quotation={quotation}
              onDownloadQuotation={quotation ? downloadQuotation : null}
              bill={bill}
              billPdfUrl={billPdfUrl}
            />
            <ActivityTimeline activity={view.activity} updatedAt={view.updatedAt} />
            <SupportPanel bookingId={displayId} care={care} />
          </aside>
        </div>

        <div className="mt-8 flex flex-col items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white/70 px-4 py-3 text-center sm:flex-row sm:text-left">
          <p className="flex items-center gap-2 text-[10.5px] text-slate-500">
            <Gauge className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
            One Booking ID follows this consignment from enquiry to POD.
          </p>
          <div className="flex items-center gap-3 text-[10.5px]">
            <Link to={`/track/${encodeURIComponent(displayId)}`} className="font-semibold text-[#1D4ED8] hover:underline">
              Track Delivery
            </Link>
            <span className="text-slate-300" aria-hidden="true">·</span>
            <Link to="/book-transport" className="font-semibold text-slate-500 hover:text-[#0F2942]">
              Book another transport
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
