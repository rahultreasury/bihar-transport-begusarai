/**
 * DeliveryBanner.jsx — compact navy workspace banner for the Delivery view.
 */
import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, Check, CheckCircle2, Loader2, Truck } from 'lucide-react';
import { cx, fmtDate, humanStatus } from './deliveryModel';

const STATUS_TONES = {
  emerald: 'bg-[#ECFDF5] text-[#065F46]',
  amber: 'bg-[#FEF3C7] text-[#92400E]',
  blue: 'bg-[#EFF6FF] text-[#1D4ED8]',
  red: 'bg-[#FEF2F2] text-[#B91C1C]',
  slate: 'bg-white/10 text-white',
};

export default function DeliveryBanner({
  tripId,
  trip,
  status,
  delivered,
  tripDate,
  distanceKm,
  podState,
  busy,
  onBack = null,
  onMarkDelivered,
}) {
  const statusLabel = humanStatus(status);
  const statusTone = delivered
    ? 'emerald'
    : ['IN_TRANSIT', 'DISPATCHED'].includes(status)
      ? 'amber'
      : ['CANCELLED'].includes(status)
        ? 'red'
        : ['DELIVERED', 'COMPLETED'].includes(status)
          ? 'emerald'
          : 'slate';

  const backClass =
    'inline-flex items-center gap-1.5 rounded-lg text-[12px] font-semibold text-white/75 transition hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-[#F59E0B]';

  return (
    <section
      data-testid="delivery-banner"
      className="overflow-hidden rounded-2xl bg-gradient-to-br from-[#0B1E3B] via-[#0F2949] to-[#14325B] text-white shadow-sm"
    >
      <div className="flex flex-col gap-4 p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            {typeof onBack === 'function' ? (
              <button type="button" onClick={onBack} className={backClass}>
                <ArrowLeft size={14} aria-hidden="true" />
                Back to overview
              </button>
            ) : (
              <Link to={`/admin/trips/${tripId ?? trip?.trip_id ?? ''}?tab=overview`} className={backClass}>
                <ArrowLeft size={14} aria-hidden="true" />
                Back to overview
              </Link>
            )}

            <div className="mt-2.5 flex flex-wrap items-center gap-2">
              <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#F59E0B]/20 text-[#F59E0B]">
                <Truck size={16} aria-hidden="true" />
              </span>
              <h2 className="text-lg font-bold tracking-tight text-white sm:text-xl">Delivery</h2>
              <span
                className={cx(
                  'inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[10.5px] font-bold uppercase tracking-[0.08em]',
                  STATUS_TONES[statusTone] || STATUS_TONES.slate,
                )}
              >
                <span className="h-1.5 w-1.5 rounded-full bg-current" aria-hidden="true" />
                {statusLabel}
              </span>
            </div>

            <p className="mt-1.5 max-w-xl text-[12.5px] leading-relaxed text-white/70">
              Record the received shipment, proof of delivery, and final trip balances.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {delivered ? (
              <span className="inline-flex items-center gap-1.5 rounded-xl border border-[#10B981]/40 bg-[#10B981]/15 px-3.5 py-2 text-[12.5px] font-bold text-[#A7F3D0]">
                <CheckCircle2 size={15} aria-hidden="true" />
                Delivered
              </span>
            ) : (
              <button
                type="button"
                onClick={onMarkDelivered}
                disabled={busy === 'delivered'}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#F59E0B] px-3.5 py-2 text-[12.5px] font-bold text-white shadow-sm transition hover:bg-[#D97706] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#F59E0B] focus-visible:ring-offset-2 focus-visible:ring-offset-[#0B1E3B] disabled:cursor-not-allowed disabled:opacity-60"
              >
                {busy === 'delivered' ? (
                  <Loader2 size={15} className="animate-spin" aria-hidden="true" />
                ) : (
                  <Check size={15} aria-hidden="true" />
                )}
                Mark Delivered
              </button>
            )}
          </div>
        </div>

        <dl className="grid grid-cols-1 gap-2 sm:grid-cols-3 sm:gap-3">
          <div className="min-w-0 rounded-xl border border-white/10 bg-white/[0.08] px-3 py-2.5">
            <dt className="text-[10px] font-bold uppercase tracking-[0.14em] text-white/55">Trip Date</dt>
            <dd className="mt-0.5 break-words text-[13px] font-semibold text-white tabular-nums">
              {fmtDate(tripDate)}
            </dd>
          </div>
          <div className="min-w-0 rounded-xl border border-white/10 bg-white/[0.08] px-3 py-2.5">
            <dt className="text-[10px] font-bold uppercase tracking-[0.14em] text-white/55">Distance</dt>
            <dd className="mt-0.5 break-words text-[13px] font-semibold text-white tabular-nums">
              {distanceKm !== null && distanceKm !== undefined
                ? `${Number(distanceKm).toLocaleString('en-IN', { maximumFractionDigits: 1 })} km`
                : '—'}
            </dd>
          </div>
          <div className="min-w-0 rounded-xl border border-white/10 bg-white/[0.08] px-3 py-2.5">
            <dt className="text-[10px] font-bold uppercase tracking-[0.14em] text-white/55">POD Status</dt>
            <dd className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[13px] font-semibold text-white">
              <span
                className={cx(
                  'h-1.5 w-1.5 rounded-full',
                  podState?.tone === 'emerald'
                    ? 'bg-[#34D399]'
                    : podState?.tone === 'red'
                      ? 'bg-[#F87171]'
                      : 'bg-[#FBBF24]',
                )}
                aria-hidden="true"
              />
              <span className="break-words">{podState?.label || '—'}</span>
            </dd>
          </div>
        </dl>
      </div>
    </section>
  );
}
