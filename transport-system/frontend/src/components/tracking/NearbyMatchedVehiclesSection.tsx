/**
 * NearbyMatchedVehiclesSection
 * ---------------------------------------------------------------------------
 * The three live fleet partners shown directly below the map.
 *
 * Contract
 *   • Exactly the customer's requested vehicle type. The backend already
 *     filters strictly; this component filters once more so a cached DTO can
 *     never render a mismatched truck.
 *   • The distance on each card (1.5 / 2.6 / 3.8 km) is the same number used
 *     to build that partner's approach polyline on the map.
 *   • On a price boost every card pulses a golden ripple and the match score
 *     rolls up (e.g. 72% → 94%) with its label.
 *   • Once operations assign a real vehicle, these cards disappear and the
 *     single ConfirmedVehicleCard is rendered instead.
 */

import { useEffect, useMemo, useRef, useState } from 'react';
import {
  BadgeCheck,
  CheckCircle2,
  Clock,
  MapPin,
  Navigation,
  Phone,
  ShieldCheck,
  Star,
  Truck,
  Zap,
} from 'lucide-react';

import { formatINR, formatKm } from '../../utils/priceMeterMath';
import type { ConfirmedVehicle, FareOfferState, MatchedVehicleCandidate } from '../../types/transportTracking';

interface NearbyMatchedVehiclesSectionProps {
  candidates: MatchedVehicleCandidate[];
  vehicleType: string;
  offer: FareOfferState;
  pulseToken: number;
  loading?: boolean;
}

interface ConfirmedVehicleCardProps {
  vehicle: ConfirmedVehicle;
  fareInr: number | null;
  referenceCode: string;
  pickupLabel?: string;
  dropLabel?: string;
  distanceKm?: number | null;
  vehicleType?: string;
}

function normalizeType(value: string | null | undefined): string {
  return String(value || '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

function useRollingScore(target: number): number {
  const [display, setDisplay] = useState(target);
  const previousRef = useRef(target);
  const frameRef = useRef<number | null>(null);

  useEffect(() => {
    const from = previousRef.current;
    const to = Number.isFinite(target) ? target : from;
    previousRef.current = to;
    if (from === to) {
      setDisplay(to);
      return undefined;
    }
    const startedAt = performance.now();
    const duration = 900;
    const tick = (now: number) => {
      const progress = Math.min(1, (now - startedAt) / duration);
      const eased = 1 - (1 - progress) ** 3;
      setDisplay(Math.round(from + (to - from) * eased));
      if (progress < 1) frameRef.current = requestAnimationFrame(tick);
    };
    frameRef.current = requestAnimationFrame(tick);
    return () => {
      if (frameRef.current != null) cancelAnimationFrame(frameRef.current);
    };
  }, [target]);

  return display;
}

function statusForBand(bandKey: string): { text: string; tone: string } {
  switch (bandKey) {
    case 'INSTANT':
      return { text: 'Ready to accept instantly', tone: 'text-emerald-700 bg-emerald-50 border-emerald-200' };
    case 'HIGH':
      return { text: 'Priority alert sent', tone: 'text-amber-800 bg-amber-50 border-amber-200' };
    case 'GOOD':
      return { text: 'Reviewing your offer…', tone: 'text-sky-700 bg-sky-50 border-sky-200' };
    default:
      return { text: 'Open to a better offer', tone: 'text-slate-600 bg-slate-50 border-slate-200' };
  }
}

function MatchScore({ score, label }: { score: number; label: string }) {
  const display = useRollingScore(score);
  const strong = display >= 90;
  const shortLabel = String(label || 'Match').split(' ')[0];
  return (
    <span className="flex shrink-0 flex-col items-end" title={`${display}% ${label} match`}>
      <span
        className={`inline-flex items-center gap-0.5 rounded-full border px-1.5 py-0.5 text-[10px] font-bold ${
          strong
            ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
            : 'border-amber-200 bg-amber-50 text-amber-800'
        }`}
      >
        <Zap className={`h-2.5 w-2.5 ${strong ? 'text-emerald-600' : 'text-amber-500'}`} />
        {display}%
      </span>
      <span className="mt-0.5 text-[7.5px] font-bold uppercase tracking-[0.08em] text-slate-400">
        {shortLabel}
      </span>
    </span>
  );
}

function VehicleCard({
  candidate,
  bandKey,
  ripple,
  index,
}: {
  candidate: MatchedVehicleCandidate;
  bandKey: string;
  ripple: boolean;
  index: number;
}) {
  const status = statusForBand(bandKey);
  return (
    <article
      className="relative overflow-hidden rounded-2xl border border-slate-200 bg-white p-3.5 shadow-sm transition-transform duration-300 hover:-translate-y-0.5 hover:shadow-md"
      style={{ animationDelay: `${index * 70}ms` }}
      aria-label={`${candidate.vehicleType} partner ${index + 1}`}
    >
      {ripple && (
        <>
          <span className="btb-golden-ripple pointer-events-none absolute inset-0 rounded-2xl border-2 border-amber-400" />
          <span
            className="btb-golden-ripple pointer-events-none absolute inset-0 rounded-2xl border border-amber-300"
            style={{ animationDelay: '220ms' }}
          />
        </>
      )}

      <div className="flex items-start justify-between gap-1.5">
        <div className="flex min-w-0 items-center gap-1.5">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#061F40] text-[#F59E0B] shadow">
            <Truck className="h-4 w-4" strokeWidth={2.2} />
          </span>
          <div className="min-w-0">
            <p className="truncate text-[11.5px] font-bold text-[#061F40]" title={candidate.vehicleType}>
              {candidate.vehicleType}
            </p>
            <p className="truncate text-[10px] font-medium text-slate-500" title={candidate.vehicleModel}>
              {candidate.vehicleModel}
              {candidate.driverVerified ? (
                <ShieldCheck className="ml-0.5 inline h-3 w-3 align-[-1px] text-emerald-500" aria-label="Verified partner" />
              ) : null}
            </p>
          </div>
        </div>
        <MatchScore score={candidate.matchScore} label={candidate.matchLabel} />
      </div>

      <div className="mt-2 flex items-center justify-between gap-1.5">
        <span className="whitespace-nowrap rounded border border-slate-300 bg-slate-50 px-1.5 py-0.5 font-mono text-[10px] font-bold tracking-normal text-slate-800">
          {candidate.maskedPlate}
        </span>
        <span className="inline-flex shrink-0 items-center gap-0.5 whitespace-nowrap text-[10.5px] font-semibold text-[#061F40]">
          <Navigation className="h-3 w-3 text-amber-500" />
          {formatKm(candidate.distanceKm)} · {candidate.etaMinutes} min
        </span>
      </div>

      <div className="mt-1.5 flex items-center justify-between gap-1.5 text-[10.5px]">
        <span className="min-w-0 truncate text-slate-600">
          <span className="font-semibold text-slate-700">{candidate.driverName}</span>
          <span className="ml-1 inline-flex items-center gap-0.5 font-bold text-amber-600">
            <Star className="h-2.5 w-2.5 fill-current" strokeWidth={0} />
            {Number(candidate.driverRating || 0).toFixed(1)}
          </span>
        </span>
        <Clock className="h-3 w-3 shrink-0 text-slate-300" aria-hidden="true" />
      </div>

      <div className="mt-1 flex min-w-0 items-center gap-1 text-[10px] text-slate-400">
        <MapPin className="h-2.5 w-2.5 shrink-0" />
        <span className="truncate">via {candidate.approachLabel}</span>
      </div>

      <p className={`mt-2 inline-flex w-full items-center gap-1.5 rounded-lg border px-1.5 py-1 text-[9.5px] font-semibold ${status.tone}`}>
        <span className="relative flex h-1.5 w-1.5 shrink-0">
          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-current opacity-60" />
          <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-current" />
        </span>
        <span className="truncate">{status.text}</span>
      </p>
    </article>
  );
}

export default function NearbyMatchedVehiclesSection({
  candidates,
  vehicleType,
  offer,
  pulseToken,
  loading = false,
}: NearbyMatchedVehiclesSectionProps) {
  const [ripple, setRipple] = useState(false);
  const firstPulse = useRef(true);

  useEffect(() => {
    if (firstPulse.current) {
      firstPulse.current = false;
      return undefined;
    }
    setRipple(true);
    const timer = setTimeout(() => setRipple(false), 1400);
    return () => clearTimeout(timer);
  }, [pulseToken]);

  const strictMatches = useMemo(() => {
    const expected = normalizeType(vehicleType);
    const rows = (candidates || []).filter((candidate) =>
      expected ? normalizeType(candidate.vehicleType) === expected : true
    );
    return rows.slice(0, 3);
  }, [candidates, vehicleType]);

  if (loading) {
    return (
      <section className="space-y-2" aria-label="Matching nearby vehicles">
        <div className="h-4 w-56 animate-pulse rounded bg-slate-200" />
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
          {[0, 1, 2].map((n) => (
            <div key={n} className="h-[164px] animate-pulse rounded-2xl border border-slate-200 bg-slate-50" />
          ))}
        </div>
      </section>
    );
  }

  return (
    <section aria-label="Nearby matched vehicles">
      <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-bold text-[#061F40]">
            {strictMatches.length || 3} verified {vehicleType || 'trucks'} partners near pickup
          </h2>
          <p className="text-[11px] text-slate-500">
            Live partner fleet · distance and ETA refresh with every 8s sync
          </p>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-emerald-700">
          <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-500" />
          Live
        </span>
      </div>

      {strictMatches.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-slate-50 p-6 text-center">
          <Truck className="mx-auto h-7 w-7 text-slate-300" />
          <p className="mt-2 text-sm font-semibold text-slate-600">Scanning nearby roads…</p>
          <p className="text-xs text-slate-400">
            Matching {vehicleType || 'trucks'} within 5 km of your pickup. This card updates automatically.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
          {strictMatches.map((candidate, index) => (
            <VehicleCard
              key={candidate.id}
              candidate={candidate}
              bandKey={offer.band.key}
              ripple={ripple}
              index={index}
            />
          ))}
        </div>
      )}

      <p className="mt-2 text-[10px] text-slate-400">
        Offer on the table: <strong className="text-slate-600">{formatINR(offer.effectiveOfferInr)}</strong> ·
        Scores update when you move the Price Meter. Assignment is always confirmed by our operations team.
      </p>
    </section>
  );
}

/**
 * The single replacement card shown after an admin assignment. The three
 * matching cards collapse into this one authoritative record.
 */
export function ConfirmedVehicleCard({
  vehicle,
  fareInr,
  referenceCode,
  pickupLabel,
  dropLabel,
  distanceKm,
  vehicleType,
}: ConfirmedVehicleCardProps) {
  const callHref = vehicle.driverPhone
    ? `tel:${String(vehicle.driverPhone).replace(/[^\d+]/g, '')}`
    : '';

  return (
    <section
      className="overflow-hidden rounded-2xl border border-emerald-200 bg-gradient-to-br from-emerald-50 via-white to-emerald-50/60 shadow-sm"
      aria-label="Confirmed vehicle and driver"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-emerald-100 bg-emerald-600 px-4 py-2.5 text-white">
        <span className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-[0.16em]">
          <CheckCircle2 className="h-4 w-4" />
          Booking confirmed
        </span>
        <span className="font-mono text-[11px] font-semibold text-emerald-50">{referenceCode}</span>
      </div>

      <div className="p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#061F40] text-[#F59E0B] shadow">
              <Truck className="h-6 w-6" strokeWidth={2.2} />
            </span>
            <div>
              <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-emerald-700">
                Confirmed vehicle &amp; driver
              </p>
              <p className="mt-0.5 font-mono text-xl font-bold tracking-wider text-[#061F40]">
                {vehicle.vehicleNumber || 'Registration pending'}
              </p>
              <p className="text-xs text-slate-500">
                {vehicleType || 'Truck'} · {vehicle.driverName || 'Driver assigned'}
                {vehicle.driverRating != null ? (
                  <span className="ml-1 inline-flex items-center gap-0.5 font-semibold text-amber-600">
                    <Star className="h-3 w-3 fill-current" strokeWidth={0} />
                    {Number(vehicle.driverRating).toFixed(1)}
                  </span>
                ) : null}
              </p>
            </div>
          </div>

          <div className="text-right">
            <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-slate-400">Final fare</p>
            <p className="text-2xl font-bold text-emerald-700">{fareInr != null ? formatINR(fareInr) : '—'}</p>
            {distanceKm != null && (
              <p className="text-[11px] text-slate-500">{formatKm(distanceKm)} route</p>
            )}
          </div>
        </div>

        <div className="mt-3 flex items-start gap-2 rounded-xl border border-slate-200 bg-white/80 px-3 py-2 text-xs text-slate-600">
          <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />
          <p className="min-w-0">
            <span className="font-semibold text-[#061F40]">{pickupLabel || 'Pickup'}</span>
            <span className="mx-1 text-[#FF9500]">→</span>
            <span className="font-semibold text-[#061F40]">{dropLabel || 'Drop'}</span>
          </p>
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-2">
          {callHref ? (
            <a
              href={callHref}
              className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-bold text-white shadow-sm transition hover:bg-emerald-500 sm:flex-none"
            >
              <Phone className="h-4 w-4" />
              Call Driver
            </a>
          ) : null}
          <span className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-white px-3 py-2 text-[11px] font-semibold text-emerald-700">
            <BadgeCheck className="h-4 w-4" />
            Verified by operations
          </span>
        </div>

        <p className="mt-2 text-[10px] text-slate-400">
          This truck is pinned at your pickup on the map. Registration and driver details are final.
        </p>
      </div>
    </section>
  );
}
