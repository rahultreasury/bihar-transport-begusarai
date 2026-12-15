import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BadgeCheck,
  CheckCircle2,
  Clock,
  Copy,
  MapPin,
  Navigation,
  Package,
  Phone,
  Route as RouteIcon,
  ShieldCheck,
  Sparkles,
  Truck,
} from 'lucide-react';

import RoadSnappedTruckMap from './RoadSnappedTruckMap';
import ScrollablePriceMeter from './ScrollablePriceMeter';
import NearbyMatchedVehiclesSection, { ConfirmedVehicleCard } from './NearbyMatchedVehiclesSection';
import QuoteAcceptanceCard from './QuoteAcceptanceCard';
import { toLiveViewModel } from '../../services/liveTransportView';
import { publicTrackingAPI } from '../../services/publicTrackingAPI';
import {
  acceptanceBand,
  buildFallbackOffer,
  formatINR,
  formatKm,
  matchScoreForOffer,
} from '../../utils/priceMeterMath';
import {
  FALLBACK_CUSTOMER_CARE,
  DEFAULT_CUSTOMER_CARE_PHOTO,
  buildCallUrl,
  buildWhatsAppUrl,
} from '../../config/customerCare';

/**
 * LiveTransportStatusView — the one live-tracking experience shared by
 *   /track/:code                (public TrackingDetailDTO)
 *   /booking/enquiry/:code      (TransportRequest DTO)
 *
 * LAYOUT (top → bottom, left column)
 *   1. Hero banner with the unified Request / Booking ID
 *   2. Map + Price Meter card ("Finding the right truck for you")
 *   3. Three matched vehicle cards (strictly the booked vehicle type)
 *   4. Route Details — deliberately LAST
 *   Right column: support → assignment-in-progress → progress stepper.
 *
 * DATA FLOW
 *   The 8-second /track poll carries the persisted offer and the three matched
 *   partners. Pages whose DTO does not (the booking-enquiry endpoint) hydrate
 *   once from GET /public/enquiries/:code/offer. Every meter change is
 *   debounced 400 ms and PATCHed; the server response is authoritative.
 *   Vehicle/driver assignment is NEVER decided here — only the admin console
 *   can persist it.
 */

function formatTimestamp(value) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleString('en-IN', {
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
  });
}

function formatScheduled(pickupDate, pickupTime) {
  if (!pickupDate && !pickupTime) return 'To be confirmed';
  const base = pickupDate ? new Date(pickupDate) : null;
  if (base && !Number.isNaN(base.getTime())) {
    if (pickupTime) {
      const [hh, mm] = String(pickupTime).split(':').map((n) => parseInt(n, 10));
      if (!Number.isNaN(hh)) base.setHours(hh, Number.isNaN(mm) ? 0 : mm, 0, 0);
    }
    return base.toLocaleString('en-IN', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    });
  }
  return [pickupDate, pickupTime].filter(Boolean).join(' ');
}

const PILL_STYLES = {
  amber: 'bg-amber-500/20 text-amber-200',
  emerald: 'bg-emerald-500/20 text-emerald-200',
  red: 'bg-red-500/20 text-red-200',
};
const PILL_DOT_STYLES = {
  amber: 'bg-amber-400 animate-pulse',
  emerald: 'bg-emerald-400',
  red: 'bg-red-400',
};

function SupportCard({ referenceCode }) {
  const [photoOk, setPhotoOk] = useState(true);
  const whatsappUrl = buildWhatsAppUrl(FALLBACK_CUSTOMER_CARE, referenceCode);
  const callUrl = buildCallUrl(FALLBACK_CUSTOMER_CARE);

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm" aria-label="Bihar Transport Support">
      <div className="flex items-center gap-3">
        <div className="relative flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-full bg-[#FF9500]/15 text-sm font-bold text-[#FF9500]">
          {photoOk ? (
            <img
              src={DEFAULT_CUSTOMER_CARE_PHOTO}
              alt="Bihar Transport Customer Care Executive"
              className="absolute inset-0 h-full w-full object-cover"
              onError={() => setPhotoOk(false)}
            />
          ) : (
            'BT'
          )}
        </div>
        <div className="min-w-0">
          <p className="text-sm font-bold text-[#061F40]">Bihar Transport Support</p>
          <p className="text-xs text-slate-500">Customer Care Executive</p>
          <p className="mt-0.5 inline-flex items-center gap-1.5 text-xs font-medium text-emerald-600">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
            Available now
          </p>
        </div>
      </div>
      <p className="mt-3 text-xs text-slate-500">Mon – Sat, 8:00 AM – 8:00 PM</p>
      <div className="mt-4 flex flex-wrap gap-2">
        {whatsappUrl && (
          <a
            href={whatsappUrl}
            target="_blank"
            rel="noreferrer"
            className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-[#25D366] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#1eb857]"
          >
            WhatsApp
          </a>
        )}
        {callUrl && (
          <a
            href={callUrl}
            className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl border border-[#061F40] px-4 py-2.5 text-sm font-semibold text-[#061F40] transition-colors hover:bg-[#061F40] hover:text-white"
          >
            Call Customer Care
          </a>
        )}
      </div>
    </section>
  );
}

function AssignmentCard({ vm, vd, offer, matchingCount, callHref }) {
  if (vd.assigned) {
    return (
      <section className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-5 shadow-sm" aria-label="Assignment complete">
        <div className="flex items-center gap-2">
          <span className="flex h-8 w-8 items-center justify-center rounded-full bg-emerald-600 text-white">
            <BadgeCheck className="h-4 w-4" />
          </span>
          <div>
            <h2 className="text-sm font-bold text-emerald-900">Assignment complete</h2>
            <p className="text-[11px] text-emerald-700">Vehicle and driver confirmed by operations</p>
          </div>
        </div>
        <div className="mt-3 space-y-1.5 text-sm">
          <p className="flex items-center justify-between gap-2">
            <span className="text-slate-500">Truck</span>
            <span className="font-mono font-bold text-[#061F40]">{vd.vehicleNumber || '—'}</span>
          </p>
          <p className="flex items-center justify-between gap-2">
            <span className="text-slate-500">Driver</span>
            <span className="font-semibold text-[#061F40]">{vd.driverName || '—'}</span>
          </p>
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          {callHref ? (
            <a
              href={callHref}
              className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-bold text-white transition hover:bg-emerald-500"
            >
              <Phone className="h-4 w-4" />
              Call Driver
            </a>
          ) : null}
          <span className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-white px-3 py-2 text-[11px] font-semibold text-emerald-700">
            <ShieldCheck className="h-4 w-4" />
            Verified
          </span>
        </div>
      </section>
    );
  }

  if (vm.cancelled) return null;

  const steps = [
    { label: 'Route broadcast to verified partners', done: true },
    {
      label: `${matchingCount || 3} ${vm.vehicleType || 'trucks'} reviewing your ${formatINR(offer.effectiveOfferInr)} offer`,
      active: true,
    },
    { label: 'Operations confirms vehicle & driver', done: false },
  ];

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm" aria-label="Vehicle assignment in progress">
      <div className="flex items-center gap-2">
        <span className="relative flex h-8 w-8 items-center justify-center rounded-full bg-amber-100 text-amber-700">
          <Truck className="h-4 w-4" />
          <span className="absolute inset-0 animate-ping rounded-full border border-amber-300" aria-hidden="true" />
        </span>
        <div>
          <h2 className="text-sm font-bold text-[#061F40]">Vehicle assignment in progress</h2>
          <p className="text-[11px] text-slate-500">Dispatch is matching the best partner now</p>
        </div>
      </div>

      <ol className="mt-3 space-y-2.5">
        {steps.map((step) => (
          <li key={step.label} className="flex items-start gap-2 text-[12px]">
            <span
              className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full ${
                step.done
                  ? 'bg-emerald-500 text-white'
                  : step.active
                    ? 'border-2 border-amber-400 bg-amber-50'
                    : 'border border-slate-300 bg-white'
              }`}
            >
              {step.done ? (
                <CheckCircle2 className="h-3 w-3" />
              ) : step.active ? (
                <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-amber-500" />
              ) : null}
            </span>
            <span className={step.done ? 'text-slate-500' : step.active ? 'font-semibold text-[#061F40]' : 'text-slate-400'}>
              {step.label}
            </span>
          </li>
        ))}
      </ol>

      <div className="mt-3 rounded-xl border border-amber-100 bg-amber-50/70 px-3 py-2 text-[11px] text-amber-900">
        <strong>No action needed.</strong> You will get a WhatsApp update the moment the
        operations team confirms your driver.
      </div>

      {vm.isConfirmedBooking && !vd.assigned ? (
        <p className="mt-2 text-[11px] font-semibold text-emerald-700">
          Booking confirmed — dispatch is assigning the final vehicle now.
        </p>
      ) : null}
    </section>
  );
}

function ProgressStepper({ vm }) {
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm" aria-label="Shipment progress">
      <h2 className="text-sm font-semibold uppercase tracking-wider text-[#061F40]">Request / Booking progress</h2>
      <ol className="mt-4 space-y-0">
        {vm.steps.map((step, idx) => (
          <li key={step.key} className="relative flex gap-3 pb-5 last:pb-0">
            {idx < vm.steps.length - 1 && (
              <span
                aria-hidden="true"
                className={`absolute left-[13px] top-7 h-[calc(100%-24px)] w-0.5 ${
                  step.state === 'COMPLETED' ? 'bg-emerald-500' : 'bg-slate-200'
                }`}
              />
            )}
            <span
              className={`relative flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                step.state === 'COMPLETED'
                  ? 'bg-emerald-500 text-white'
                  : step.state === 'CURRENT'
                    ? 'bg-amber-500 text-white'
                    : 'bg-slate-100 text-slate-400'
              }`}
            >
              {step.state === 'CURRENT' && (
                <span className="absolute inset-0 animate-ping rounded-full bg-amber-400/50" aria-hidden="true" />
              )}
              {step.state === 'COMPLETED' ? (
                <svg className="relative h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={3} aria-hidden="true">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                </svg>
              ) : (
                <span className="relative">{idx + 1}</span>
              )}
            </span>
            <div className="min-w-0">
              <p className={`text-sm font-semibold ${step.state === 'UPCOMING' ? 'text-slate-400' : 'text-[#061F40]'}`}>
                {step.label}
              </p>
              {step.description && (
                <p className="mt-0.5 text-xs leading-relaxed text-slate-500">{step.description}</p>
              )}
              {step.timestamp && (
                <p className="mt-0.5 text-xs font-medium text-emerald-600">{formatTimestamp(step.timestamp)}</p>
              )}
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}

function RouteDetailsCard({ vm, vd }) {
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm" aria-label="Route details">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-sm font-semibold uppercase tracking-wider text-[#061F40]">Route details</h2>
        <span className="rounded-full bg-slate-100 px-2 py-0.5 font-mono text-[10px] font-semibold text-slate-500">
          {vm.referenceCode}
        </span>
      </div>

      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <div className="rounded-xl border border-emerald-100 bg-emerald-50/50 p-3">
          <p className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.14em] text-emerald-700">
            <span className="h-2 w-2 rounded-full bg-emerald-500" />
            Pickup
          </p>
          <p className="mt-1 text-sm font-semibold text-[#061F40]">{vm.pickupLabel || '—'}</p>
          <p className="mt-1 flex items-center gap-1 text-[11px] text-slate-500">
            <Clock className="h-3 w-3" />
            {formatScheduled(vm.pickupDate, vm.pickupTime)}
          </p>
        </div>

        <div className="rounded-xl border border-red-100 bg-red-50/40 p-3">
          <p className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.14em] text-red-600">
            <span className="h-2 w-2 rounded-full bg-red-500" />
            Drop
          </p>
          <p className="mt-1 text-sm font-semibold text-[#061F40]">{vm.dropLabel || '—'}</p>
          <p className="mt-1 flex items-center gap-1 text-[11px] text-slate-500">
            <RouteIcon className="h-3 w-3" />
            {vm.distanceKm != null ? `${formatKm(vm.distanceKm)} route` : 'Distance pending'}
          </p>
        </div>
      </div>

      <div className="mt-3 grid grid-cols-2 gap-2 text-[11px] sm:grid-cols-4">
        <div className="rounded-lg bg-slate-50 px-2.5 py-2">
          <p className="text-slate-400">Vehicle</p>
          <p className="mt-0.5 font-semibold text-[#061F40]">{vm.vehicleType || '—'}</p>
        </div>
        <div className="rounded-lg bg-slate-50 px-2.5 py-2">
          <p className="text-slate-400">Goods</p>
          <p className="mt-0.5 truncate font-semibold text-[#061F40]">{vm.materialGoods || '—'}</p>
        </div>
        <div className="rounded-lg bg-slate-50 px-2.5 py-2">
          <p className="text-slate-400">Weight</p>
          <p className="mt-0.5 font-semibold text-[#061F40]">{vm.approxWeight || '—'}</p>
        </div>
        <div className="rounded-lg bg-slate-50 px-2.5 py-2">
          <p className="text-slate-400">Assigned</p>
          <p className="mt-0.5 truncate font-mono font-semibold text-[#061F40]">
            {vd.vehicleNumber || 'Awaiting ops'}
          </p>
        </div>
      </div>

      {(vm.customerName || vm.customerPhoneMasked) && (
        <p className="mt-3 text-[11px] text-slate-400">
          Booked by {[vm.customerName, vm.customerPhoneMasked].filter(Boolean).join(' · ')}
        </p>
      )}
    </section>
  );
}

export default function LiveTransportStatusView({ data }) {
  const vm = toLiveViewModel(data);
  const referenceCode = vm?.referenceCode || '';
  const vd = vm?.vehicleAndDriver || {};
  const cancelled = Boolean(vm?.cancelled);
  const confirmed = Boolean(vm?.isConfirmedBooking);
  const hasAssignedVehicle = Boolean(vd.vehicleNumber || vd.driverName);

  const fallbackOffer = useMemo(
    () =>
      buildFallbackOffer({
        distanceKm: vm?.distanceKm,
        vehicleType: vm?.vehicleType,
        quotedAmountInr: vm?.quote?.amountInr,
      }),
    [vm?.distanceKm, vm?.vehicleType, vm?.quote?.amountInr]
  );

  const initialOffer = vm?.offer || fallbackOffer;

  const [offer, setOffer] = useState(initialOffer);
  const [matching, setMatching] = useState(vm?.matching || null);
  const [draft, setDraft] = useState(initialOffer.effectiveOfferInr);
  const [pending, setPending] = useState(false);
  const [offerError, setOfferError] = useState(null);
  const [pulseToken, setPulseToken] = useState(0);
  const [copied, setCopied] = useState(false);

  const offerRef = useRef(offer);
  offerRef.current = offer;
  const commitInFlightRef = useRef(false);
  const queuedOfferRef = useRef(null);
  const debounceRef = useRef(null);
  const lastEditRef = useRef(0);
  const persistedRef = useRef(Number(initialOffer.effectiveOfferInr) || 0);

  const commitOffer = useCallback(
    async (amount) => {
      const code = referenceCode;
      if (!code) return;
      if (commitInFlightRef.current) {
        queuedOfferRef.current = amount;
        return;
      }
      commitInFlightRef.current = true;
      setPending(true);
      setOfferError(null);
      try {
        const response = await publicTrackingAPI.updateOffer(code, amount);
        const payload = response?.data?.data || {};
        if (payload.offer) {
          setOffer(payload.offer);
          setDraft(payload.offer.effectiveOfferInr);
          persistedRef.current = Number(payload.offer.effectiveOfferInr) || 0;
        }
        if (payload.matching) setMatching(payload.matching);
      } catch (err) {
        const message =
          err?.response?.data?.error?.message ||
          err?.response?.data?.message ||
          'We could not save your offer. Please retry.';
        setOfferError(message);
        setDraft(persistedRef.current);
      } finally {
        commitInFlightRef.current = false;
        setPending(false);
        const queued = queuedOfferRef.current;
        queuedOfferRef.current = null;
        if (queued != null && queued !== persistedRef.current) {
          commitOffer(queued);
        }
      }
    },
    [referenceCode]
  );

  /* One-time hydration for DTOs that do not carry offer/matching (the
     booking-enquiry endpoint). Never overwrites a locked/confirmed request. */
  useEffect(() => {
    if (!referenceCode || cancelled) return undefined;
    let active = true;
    publicTrackingAPI
      .getOffer(referenceCode)
      .then((response) => {
        if (!active) return;
        const payload = response?.data?.data;
        if (!payload) return;
        if (payload.offer) {
          setOffer(payload.offer);
          setDraft((current) =>
            Date.now() - lastEditRef.current < 1200 ? current : payload.offer.effectiveOfferInr
          );
          persistedRef.current = Number(payload.offer.effectiveOfferInr) || 0;
        }
        if (payload.matching) setMatching(payload.matching);
      })
      .catch(() => {
        // The local fallback meter remains usable; commits still hit the API.
      });
    return () => {
      active = false;
    };
  }, [referenceCode, cancelled]);

  /* Sync the 8s /track poll into local state without clobbering a drag. */
  const offerKey = vm?.offer
    ? `${vm.offer.updatedAt || ''}:${vm.offer.effectiveOfferInr}`
    : '';
  useEffect(() => {
    if (!vm?.offer) return;
    setOffer(vm.offer);
    persistedRef.current = Number(vm.offer.effectiveOfferInr) || 0;
    if (!commitInFlightRef.current && Date.now() - lastEditRef.current > 1200) {
      setDraft(vm.offer.effectiveOfferInr);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [offerKey]);

  const matchingKey = vm?.matching
    ? `${vm.matching.updatedAt || ''}:${(vm.matching.candidates || []).length}`
    : '';
  useEffect(() => {
    if (!vm?.matching) return;
    if (!commitInFlightRef.current) setMatching(vm.matching);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [matchingKey]);

  useEffect(
    () => () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    },
    []
  );

  const handlePreview = useCallback((next) => {
    lastEditRef.current = Date.now();
    setDraft(next);
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => {
      debounceRef.current = null;
      commitOffer(next);
    }, 400);
  }, [commitOffer]);

  const handleCommitNow = useCallback(
    (next) => {
      lastEditRef.current = Date.now();
      if (debounceRef.current) clearTimeout(debounceRef.current);
      debounceRef.current = null;
      setDraft(next);
      /* Pulse the fleet immediately from the gesture itself. Re-boosting the
         already-persisted amount still re-broadcasts to drivers, but does not
         need a redundant write. */
      setPulseToken((token) => token + 1);
      if (Number(next) === Number(persistedRef.current)) return;
      commitOffer(next);
    },
    [commitOffer]
  );

  /* Cards react to the meter immediately, before the PATCH resolves. */
  const displayCandidates = useMemo(() => {
    const rows = Array.isArray(matching?.candidates) ? matching.candidates : [];
    return rows.map((candidate) => {
      const { score, label } = matchScoreForOffer(draft, offer, candidate.distanceKm);
      return { ...candidate, matchScore: score, matchLabel: label };
    });
  }, [matching, draft, offer]);

  const draftOffer = useMemo(
    () => ({
      ...offer,
      effectiveOfferInr: draft,
      band: acceptanceBand(draft, offer),
    }),
    [offer, draft]
  );

  /* Navigating from one Request ID to another without unmounting must reset
     the whole negotiation surface to the new row. */
  useEffect(() => {
    setOffer(initialOffer);
    setDraft(initialOffer.effectiveOfferInr);
    setMatching(vm?.matching || null);
    setOfferError(null);
    persistedRef.current = Number(initialOffer.effectiveOfferInr) || 0;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [referenceCode]);

  if (!vm || !vm.referenceCode) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-6 text-center text-sm text-slate-600 shadow-sm">
        Tracking details are unavailable for this ID right now.
      </div>
    );
  }

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(vm.referenceCode);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  const driverCallHref = vd.driverPhone
    ? `tel:${String(vd.driverPhone).replace(/[^\d+]/g, '')}`
    : '';

  const hasCoords =
    vm.pickupLat != null &&
    vm.pickupLng != null &&
    Number.isFinite(Number(vm.pickupLat)) &&
    Number.isFinite(Number(vm.pickupLng));
  const hasDrop =
    vm.dropLat != null &&
    vm.dropLng != null &&
    Number.isFinite(Number(vm.dropLat)) &&
    Number.isFinite(Number(vm.dropLng));

  const mapConfirmed = hasAssignedVehicle;
  const showMeter = !confirmed && !cancelled;

  return (
    <div className="space-y-6">
      {/* ── 1. Unified hero banner ─────────────────────────────────── */}
      <section
        className="rounded-3xl bg-gradient-to-br from-[#061F40] via-[#0f3d7d] to-[#061F40] p-6 text-white shadow-xl md:p-8"
        aria-label="Shipment summary"
      >
        <div className="flex flex-wrap items-center gap-3">
          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold uppercase tracking-wider ${PILL_STYLES[vm.pillTone]}`}
          >
            <span className={`h-1.5 w-1.5 rounded-full ${PILL_DOT_STYLES[vm.pillTone]}`} />
            {vm.pillLabel}
          </span>
          <span className="inline-flex items-center gap-2">
            <span className="text-[10px] font-bold uppercase tracking-[0.2em] text-white/60">
              Request / Booking ID
            </span>
            <span className="font-mono text-sm font-bold text-white/90">{vm.referenceCode}</span>
            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex items-center gap-1 rounded-md bg-white/10 px-2 py-0.5 text-xs font-semibold text-white/90 transition-colors hover:bg-white/20"
              aria-label="Copy Request / Booking ID"
            >
              <Copy className="h-3 w-3" />
              {copied ? 'Copied' : 'Copy'}
            </button>
          </span>
          <span className="ml-auto inline-flex items-center gap-1.5 text-xs text-white/60">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
            Live — updates every 8s
            {vm.updatedAt ? ` · ${formatTimestamp(vm.updatedAt)}` : ''}
          </span>
        </div>

        <h1 className="mt-3 text-2xl font-bold md:text-3xl">{vm.headline}</h1>
        <p className="mt-2 text-sm text-white/85">
          {vm.pickupLabel || 'Pickup'} <span className="text-[#FF9500]">→</span> {vm.dropLabel || 'Drop'}
          {vm.distanceKm != null ? <span className="text-white/60"> • {vm.distanceKm} km</span> : null}
        </p>

        <div className="mt-5 grid grid-cols-2 gap-3 md:grid-cols-4">
          <div className="rounded-2xl bg-white/10 p-4">
            <p className="text-xs uppercase tracking-wider text-white/70">Distance</p>
            <p className="mt-1 font-semibold">{vm.distanceKm != null ? `${vm.distanceKm} km` : '—'}</p>
          </div>
          <div className="rounded-2xl bg-white/10 p-4">
            <p className="text-xs uppercase tracking-wider text-white/70">Scheduled Pickup</p>
            <p className="mt-1 font-semibold">{formatScheduled(vm.pickupDate, vm.pickupTime)}</p>
          </div>
          <div className="rounded-2xl bg-white/10 p-4">
            <p className="text-xs uppercase tracking-wider text-white/70">Vehicle</p>
            <p className="mt-1 font-semibold">{vm.vehicleType || 'To be assigned'}</p>
          </div>
          <div className="rounded-2xl bg-white/10 p-4">
            <p className="text-xs uppercase tracking-wider text-white/70">Goods</p>
            <p className="mt-1 font-semibold">
              {[vm.materialGoods, vm.approxWeight].filter(Boolean).join(' · ') || '—'}
            </p>
          </div>
        </div>

        {(vm.customerName || vm.customerPhoneMasked) && (
          <p className="mt-4 text-xs text-white/60">
            {[vm.customerName, vm.customerPhoneMasked].filter(Boolean).join(' · ')}
          </p>
        )}
      </section>

      {cancelled && (
        <div className="rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-900">
          <strong>This request was cancelled.</strong> If this was a mistake, please contact
          customer care with your Request ID and we will help you rebook.
        </div>
      )}

      {/* Final Quote & Assigned Vehicle — the customer acceptance step.
          Renders only when the DTO carries an itemized quote (QUOTE_SENT+). */}
      <QuoteAcceptanceCard data={data} />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* ── LEFT: map+meter → matched vehicles → route details ────── */}
        <div className="space-y-6 lg:col-span-7 xl:col-span-8">
          <section className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm">
            <header className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 px-4 py-4 sm:px-5">
              <div className="flex items-start gap-3">
                <span
                  className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl ${
                    mapConfirmed ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-700'
                  }`}
                >
                  {mapConfirmed ? <BadgeCheck className="h-5 w-5" /> : <Truck className="h-5 w-5" />}
                </span>
                <div>
                  <span
                    className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[9px] font-bold uppercase tracking-[0.16em] ${
                      mapConfirmed
                        ? 'bg-emerald-50 text-emerald-700'
                        : 'bg-amber-50 text-amber-700'
                    }`}
                  >
                    <span className={`h-1 w-1 rounded-full ${mapConfirmed ? 'bg-emerald-500' : 'bg-amber-500 animate-pulse'}`} />
                    {mapConfirmed ? 'Confirmed' : 'Searching'}
                  </span>
                  <h2 className="mt-1 text-lg font-bold text-[#061F40]">
                    {mapConfirmed ? 'Your truck is confirmed for this route' : 'Finding the right truck for you'}
                  </h2>
                  <p className="text-xs text-slate-500">
                    {mapConfirmed
                      ? `${vd.vehicleNumber || 'Vehicle'} · ${vd.driverName || 'Driver'} · pinned at pickup`
                      : `3 verified ${vm.vehicleType || 'trucks'} within 4 km · road-snapped live positions`}
                  </p>
                </div>
              </div>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-[10px] font-semibold text-slate-500">
                <Navigation className="h-3 w-3 text-[#F59E0B]" />
                Patna road network
              </span>
            </header>

            {hasCoords ? (
              <RoadSnappedTruckMap
                pickup={{ lat: Number(vm.pickupLat), lng: Number(vm.pickupLng) }}
                drop={hasDrop ? { lat: Number(vm.dropLat), lng: Number(vm.dropLng) } : null}
                candidates={displayCandidates}
                vehicleType={vm.vehicleType}
                offerInr={draft}
                pulseToken={pulseToken}
                confirmed={mapConfirmed}
                confirmedVehicle={{
                  vehicleNumber: vd.vehicleNumber,
                  driverName: vd.driverName,
                  driverPhone: vd.driverPhone,
                }}
              />
            ) : (
              <div className="flex h-[260px] flex-col items-center justify-center gap-2 bg-slate-50 text-slate-500">
                <MapPin className="h-8 w-8 text-slate-300" />
                <p className="text-sm font-semibold">Pickup coordinates are being verified</p>
                <p className="text-xs">The route map will appear as soon as the address is geocoded.</p>
              </div>
            )}

            {showMeter && (
              <ScrollablePriceMeter
                value={draft}
                offer={offer}
                vehicleType={vm.vehicleType}
                pending={pending}
                error={offerError}
                matchingCount={displayCandidates.length || 3}
                onChange={handlePreview}
                onCommitNow={handleCommitNow}
              />
            )}

            {confirmed && (
              <div className="flex items-center gap-2 border-t border-emerald-100 bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-800">
                <CheckCircle2 className="h-4 w-4" />
                BOOKING CONFIRMED — the Price Meter is closed because the final fare is locked.
              </div>
            )}
          </section>

          {/* ── 3. Exactly three matched partners / confirmed card ──── */}
          {hasAssignedVehicle ? (
            <ConfirmedVehicleCard
              vehicle={{
                vehicleNumber: vd.vehicleNumber,
                driverName: vd.driverName,
                driverPhone: vd.driverPhone,
              }}
              fareInr={vm.quote?.amountInr ?? offer.effectiveOfferInr}
              referenceCode={vm.referenceCode}
              pickupLabel={vm.pickupLabel}
              dropLabel={vm.dropLabel}
              distanceKm={vm.distanceKm}
              vehicleType={vm.vehicleType}
            />
          ) : !cancelled ? (
            <NearbyMatchedVehiclesSection
              candidates={displayCandidates}
              vehicleType={vm.vehicleType}
              offer={draftOffer}
              pulseToken={pulseToken}
              loading={!matching}
            />
          ) : null}

          {/* ── 4. Route details — ALWAYS the last block ─────────────── */}
          <RouteDetailsCard vm={vm} vd={vd} />
        </div>

        {/* ── RIGHT: support → assignment → stepper ─────────────────── */}
        <div className="space-y-6 lg:col-span-5 xl:col-span-4">
          <SupportCard referenceCode={vm.referenceCode} />
          <AssignmentCard
            vm={vm}
            vd={vd}
            offer={draftOffer}
            matchingCount={displayCandidates.length}
            callHref={driverCallHref}
          />
          <ProgressStepper vm={vm} />

          <section className="rounded-2xl border border-slate-200 bg-white p-4 text-[11px] text-slate-500 shadow-sm">
            <p className="flex items-center gap-1.5 font-semibold text-[#061F40]">
              <Package className="h-3.5 w-3.5 text-[#F59E0B]" />
              How your fare is confirmed
            </p>
            <p className="mt-1.5 leading-relaxed">
              Your Price Meter offer is shared live with verified {vm.vehicleType || 'truck'} partners.
              The final fare is always locked by the Bihar Transport operations team — never by this page.
            </p>
            <p className="mt-2 flex items-center gap-1.5 font-semibold text-emerald-700">
              <Sparkles className="h-3.5 w-3.5" />
              Secure, verified partner network
            </p>
          </section>
        </div>
      </div>
    </div>
  );
}
