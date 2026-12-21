/**
 * PodBanner.jsx — compact navy POD & completion banner.
 *
 * Layout A: back link + title + dynamic POD status pill, subtitle, the order /
 * party / delivery date / vehicle plate strip, and a pickup → drop route
 * schematic with the distance chip. Every value is passed in from the real
 * trip payload; missing values fall back honestly.
 */
import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, FileCheck2, MapPin } from 'lucide-react';
import { cx, dash, fmtDate, textOrNotLinked } from './podModel';

const PILL_TONES = Object.freeze({
  emerald: 'border border-[#A7F3D0] bg-[#ECFDF5] text-[#065F46]',
  amber: 'border border-[#FDE68A] bg-[#FEF3C7] text-[#92400E]',
  indigo: 'border border-[#C7D2FE] bg-[#EEF2FF] text-[#4338CA]',
  red: 'border border-[#FECACA] bg-[#FEF2F2] text-[#B91C1C]',
  slate: 'border border-white/15 bg-white/10 text-white',
});

function distanceLabel(distanceKm) {
  if (distanceKm === null || distanceKm === undefined || distanceKm === '') return '—';
  const n = Number(distanceKm);
  if (!Number.isFinite(n)) return '—';
  return `${n.toLocaleString('en-IN', { maximumFractionDigits: 1 })} km`;
}

export default function PodBanner({
  tripId,
  orderRef,
  party,
  deliveryDate,
  vehicleNumber,
  pickup,
  drop,
  distanceKm,
  podDisplay,
  onBack = null,
}) {
  const pillTone = PILL_TONES[podDisplay?.tone] || PILL_TONES.amber;
  const backClass =
    'inline-flex items-center gap-1.5 rounded-lg text-[12px] font-semibold text-white/75 transition hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-[#F59E0B]';

  return (
    <section
      data-testid="pod-banner"
      className="overflow-hidden rounded-2xl bg-gradient-to-br from-[#0B1E3B] via-[#0F2949] to-[#14325B] text-white shadow-sm"
    >
      <div className="space-y-4 p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            {typeof onBack === 'function' ? (
              <button type="button" onClick={onBack} className={backClass}>
                <ArrowLeft size={14} aria-hidden="true" />
                Back to overview
              </button>
            ) : (
              <Link
                to={`/admin/trips/${tripId ?? ''}?tab=overview`}
                className={backClass}
              >
                <ArrowLeft size={14} aria-hidden="true" />
                Back to overview
              </Link>
            )}

            <div className="mt-2.5 flex flex-wrap items-center gap-2">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#F59E0B]/20 text-[#F59E0B]">
                <FileCheck2 size={16} aria-hidden="true" />
              </span>
              <h2 className="text-lg font-bold tracking-tight text-white sm:text-xl">
                Proof of delivery
              </h2>
              <span
                data-testid="pod-banner-status"
                className={cx(
                  'inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[10.5px] font-bold uppercase tracking-[0.06em]',
                  pillTone,
                )}
              >
                <span className="h-1.5 w-1.5 rounded-full bg-current" aria-hidden="true" />
                {podDisplay?.label || 'POD Pending'}
              </span>
            </div>

            <p className="mt-1.5 max-w-xl text-[12.5px] leading-relaxed text-white/70">
              POD requirements control whether a delivered trip can be completed.
            </p>
          </div>
        </div>

        <dl className="grid grid-cols-2 gap-2 lg:grid-cols-4 lg:gap-3">
          <div className="min-w-0 rounded-xl border border-white/10 bg-white/[0.07] px-3 py-2.5">
            <dt className="text-[10px] font-bold uppercase tracking-[0.14em] text-white/55">
              Order / Trip
            </dt>
            <dd className="mt-0.5 break-words text-[12.5px] font-semibold text-white tabular-nums">
              {orderRef || 'Not linked'}
            </dd>
          </div>
          <div className="min-w-0 rounded-xl border border-white/10 bg-white/[0.07] px-3 py-2.5">
            <dt className="text-[10px] font-bold uppercase tracking-[0.14em] text-white/55">
              Party
            </dt>
            <dd className="mt-0.5 break-words text-[12.5px] font-semibold text-white">
              {textOrNotLinked(party)}
            </dd>
          </div>
          <div className="min-w-0 rounded-xl border border-white/10 bg-white/[0.07] px-3 py-2.5">
            <dt className="text-[10px] font-bold uppercase tracking-[0.14em] text-white/55">
              Delivery date
            </dt>
            <dd className="mt-0.5 break-words text-[12.5px] font-semibold text-white tabular-nums">
              {fmtDate(deliveryDate)}
            </dd>
          </div>
          <div className="min-w-0 rounded-xl border border-white/10 bg-white/[0.07] px-3 py-2.5">
            <dt className="text-[10px] font-bold uppercase tracking-[0.14em] text-white/55">
              Vehicle
            </dt>
            <dd className="mt-0.5">
              {vehicleNumber ? (
                <span className="inline-flex max-w-full items-center rounded-md border border-white/25 bg-white/10 px-2 py-0.5 font-mono text-[11.5px] font-bold tracking-wide text-white">
                  <span className="truncate">{vehicleNumber}</span>
                </span>
              ) : (
                <span className="text-[12px] font-medium text-white/55">Not assigned</span>
              )}
            </dd>
          </div>
        </dl>

        <div className="flex min-w-0 items-center gap-2 rounded-xl border border-white/10 bg-white/[0.06] px-3 py-2.5 sm:gap-3">
          <div className="flex min-w-0 flex-1 items-center gap-2">
            <span className="h-2 w-2 shrink-0 rounded-full bg-[#34D399]" aria-hidden="true" />
            <div className="min-w-0">
              <p className="text-[9.5px] font-bold uppercase tracking-[0.14em] text-white/50">
                Pickup
              </p>
              <p className="truncate text-[12px] font-semibold text-white" title={pickup || ''}>
                {dash(pickup)}
              </p>
            </div>
          </div>

          <div className="flex min-w-[70px] flex-[1.2] items-center gap-1.5 sm:gap-2" aria-hidden="true">
            <span className="h-px flex-1 border-t border-dashed border-white/30" />
            <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-white/15 bg-white/10 px-2 py-0.5 text-[10px] font-semibold text-white/85 tabular-nums">
              <MapPin size={10} aria-hidden="true" />
              {distanceLabel(distanceKm)}
            </span>
            <span className="h-px flex-1 border-t border-dashed border-white/30" />
          </div>

          <div className="flex min-w-0 flex-1 items-center justify-end gap-2 text-right">
            <div className="min-w-0">
              <p className="text-[9.5px] font-bold uppercase tracking-[0.14em] text-white/50">
                Drop
              </p>
              <p className="truncate text-[12px] font-semibold text-white" title={drop || ''}>
                {dash(drop)}
              </p>
            </div>
            <span className="h-2 w-2 shrink-0 rounded-full bg-[#FBBF24]" aria-hidden="true" />
          </div>
        </div>
      </div>
    </section>
  );
}
