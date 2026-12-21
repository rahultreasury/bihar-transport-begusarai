/**
 * TransitHero.jsx
 * ---------------------------------------------------------------------------
 * The dark navy hero for the Transit workspace: identity, route, semantic
 * status, the dynamic primary lifecycle action, the 4-step stepper and the
 * compact stat chips (distance / dispatch / ETA / GPS).
 */

import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Check, History, Play, Route, Satellite } from 'lucide-react';

import { PILL_TONE, DOT_TONE, buildLifecycle, cx, formatDateTime, timeSince } from './transitUtils';

function StatChip({ label, children }) {
  return (
    <div className="min-w-0 rounded-xl border border-white/10 bg-white/[0.08] px-3 py-2.5">
      <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-white/50">{label}</p>
      <div className="mt-1 break-words text-[12.5px] font-semibold leading-snug text-white tabular-nums">
        {children}
      </div>
    </div>
  );
}

export default function TransitHero({
  trip,
  transit,
  tripId,
  statusMeta,
  canStartTransit,
  busy,
  onStartTransit,
  onSetEta,
  onMovementHistory,
}) {
  const status = String(transit?.status || trip?.status || '').toUpperCase();
  const lifecycle = buildLifecycle(trip, transit);
  const tracking = transit?.tracking || {};

  const tripNumber = transit?.trip_number || trip?.trip_number || `Trip #${tripId}`;
  const originCity = trip?.pickup_city || transit?.trip?.pickup_city || 'Pickup';
  const destCity = trip?.drop_city || transit?.trip?.drop_city || 'Drop-off';
  const goods = transit?.trip?.goods || trip?.booking?.goods_description || null;

  const distanceKm = transit?.trip?.distance_km ?? trip?.distance_km ?? null;
  const distanceValue = distanceKm != null && Number.isFinite(Number(distanceKm))
    ? `${Number(distanceKm).toLocaleString('en-IN')} km`
    : 'Not calculated';

  const dispatchedAt = lifecycle.dispatchedAt;
  const dispatchLabel = formatDateTime(dispatchedAt) || 'Not dispatched';
  const expectedDelivery = lifecycle.expectedDelivery;
  const etaLabel = formatDateTime(expectedDelivery);

  const gpsOffline = !tracking.connected;
  const gpsLive = tracking.connected && tracking.status === 'LIVE';
  const gpsLabel = gpsOffline ? 'Offline' : gpsLive ? 'Live' : 'Last Known';
  const gpsColor = gpsOffline ? 'text-[#FCD34D]' : gpsLive ? 'text-[#6EE7B7]' : 'text-[#FCD34D]';
  const gpsDot = gpsOffline ? 'bg-[#F59E0B]' : gpsLive ? 'bg-[#10B981]' : 'bg-[#F59E0B]';

  const heroPrimary = canStartTransit
    ? {
      kind: 'button',
      label: busy === 'transit/start' ? 'Starting Transit…' : 'Start Transit',
      icon: Play,
      onClick: onStartTransit,
    }
    : ['IN_TRANSIT', 'DISPATCHED'].includes(status)
      ? {
        kind: 'link',
        label: 'Proceed to Delivery',
        to: `/admin/trips/${tripId}/delivery?stage=DELIVERY`,
      }
      : null;
  return (
    <section
      className="relative overflow-hidden rounded-2xl border border-[#0B1E3B]/20 bg-gradient-to-r from-[#0B1E3B] via-[#0F2648] to-[#14325B] text-white shadow-[0_14px_34px_-22px_rgba(11,30,59,0.85)]"
      aria-label="Transit workspace summary"
    >
      <div
        className="pointer-events-none absolute inset-0 opacity-40"
        style={{
          backgroundImage: 'radial-gradient(circle at 1px 1px, rgba(255,255,255,0.11) 1px, transparent 0)',
          backgroundSize: '22px 22px',
        }}
        aria-hidden="true"
      />

      <div className="relative p-4 sm:p-5 lg:p-6">
        {/* Top row: identity + actions */}
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-[#F59E0B]/40 bg-[#F59E0B]/15 px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.14em] text-[#FCD34D]">
                <Route className="h-3 w-3" aria-hidden="true" />
                Transit Workspace
              </span>
              <span
                className={cx(
                  'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.08em]',
                  PILL_TONE[statusMeta.tone] || PILL_TONE.slate,
                )}
              >
                <span className={cx('h-1.5 w-1.5 shrink-0 rounded-full', DOT_TONE[statusMeta.tone] || DOT_TONE.slate)} aria-hidden="true" />
                {statusMeta.label}
              </span>
            </div>

            <h1 className="mt-2.5 break-words text-xl font-extrabold tracking-tight tabular-nums sm:text-2xl lg:text-[28px] lg:leading-tight">
              {tripNumber}
            </h1>

            <p className="mt-1.5 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-sm text-white/75">
              <span className="font-semibold text-white">{originCity}</span>
              <ArrowRight className="h-3.5 w-3.5 shrink-0 text-white/45" aria-hidden="true" />
              <span className="font-semibold text-white">{destCity}</span>
              {goods ? (
                <span className="min-w-0 break-words text-xs font-medium text-white/50 sm:ml-1">
                  · {goods}
                </span>
              ) : null}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 lg:justify-end">
            {heroPrimary ? (
              heroPrimary.kind === 'button' ? (
                <button
                  type="button"
                  onClick={heroPrimary.onClick}
                  disabled={busy === 'transit/start'}
                  className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl bg-[#F59E0B] px-3.5 py-2 text-[12.5px] font-bold text-[#0B1E3B] shadow-sm transition-colors hover:bg-[#D97706] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FCD34D] focus-visible:ring-offset-2 focus-visible:ring-offset-[#0B1E3B] disabled:cursor-not-allowed disabled:opacity-55"
                >
                  <heroPrimary.icon className="h-3.5 w-3.5" aria-hidden="true" />
                  {heroPrimary.label}
                </button>
              ) : (
                <Link
                  to={heroPrimary.to}
                  className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl bg-[#F59E0B] px-3.5 py-2 text-[12.5px] font-bold text-[#0B1E3B] shadow-sm transition-colors hover:bg-[#D97706] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FCD34D] focus-visible:ring-offset-2 focus-visible:ring-offset-[#0B1E3B]"
                >
                  {heroPrimary.label}
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              )
            ) : null}

            <button
              type="button"
              onClick={onMovementHistory}
              disabled={busy === 'movement'}
              className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border border-white/20 bg-white/[0.06] px-3.5 py-2 text-[12.5px] font-semibold text-white transition-colors hover:bg-white/[0.12] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40 disabled:cursor-not-allowed disabled:opacity-55"
            >
              <History className="h-3.5 w-3.5" aria-hidden="true" />
              {busy === 'movement' ? 'Refreshing…' : 'Movement History'}
            </button>
          </div>
        </div>

        {/* 4-step lifecycle stepper */}
        <ol className="mt-5 grid grid-cols-2 gap-x-3 gap-y-3.5 sm:grid-cols-4" aria-label="Trip lifecycle progress">
          {lifecycle.steps.map((step, index) => {
            const done = step.state === 'done';
            const active = step.state === 'active';
            const since = active ? timeSince(step.at) : null;
            return (
              <li key={step.key} className="min-w-0">
                <div className="flex items-center gap-2">
                  <span
                    className={cx(
                      'flex h-7 w-7 shrink-0 items-center justify-center rounded-full border text-[11px] font-bold tabular-nums',
                      done
                        ? 'border-[#10B981] bg-[#10B981] text-white'
                        : active
                          ? 'border-[#F59E0B] bg-[#F59E0B] text-[#0B1E3B]'
                          : 'border-white/20 bg-white/[0.04] text-white/45',
                    )}
                    aria-hidden="true"
                  >
                    {done ? <Check className="h-3.5 w-3.5" /> : index + 1}
                  </span>
                  {index < lifecycle.steps.length - 1 ? (
                    <span
                      className={cx(
                        'hidden h-px flex-1 sm:block',
                        done ? 'bg-[#10B981]/55' : active ? 'bg-[#F59E0B]/45' : 'bg-white/15',
                      )}
                      aria-hidden="true"
                    />
                  ) : null}
                </div>
                <p
                  className={cx(
                    'mt-2 truncate text-[12px] font-semibold',
                    active || done ? 'text-white' : 'text-white/45',
                  )}
                  title={step.label}
                >
                  {step.label}
                </p>
                <p
                  className={cx(
                    'mt-0.5 text-[10.5px] leading-tight',
                    active ? 'text-[#FCD34D]' : 'text-white/45',
                  )}
                  title={active && step.at ? `Since ${formatDateTime(step.at)}` : undefined}
                >
                  {active ? (since ? `In state ${since}` : 'Current stage') : done ? 'Completed' : 'Pending'}
                </p>
              </li>
            );
          })}
        </ol>

        {/* Stat chips */}
        <div className="mt-5 grid grid-cols-2 gap-2 lg:grid-cols-4">
          <StatChip label="Distance">{distanceValue}</StatChip>
          <StatChip label="Dispatch">{dispatchLabel}</StatChip>
          <StatChip label="ETA / Expected Delivery">
            {etaLabel ? (
              <span>{etaLabel}</span>
            ) : (
              <button
                type="button"
                onClick={onSetEta}
                className="inline-flex items-center gap-1 rounded-md border border-[#F59E0B]/35 bg-[#F59E0B]/10 px-1.5 py-0.5 text-[11.5px] font-semibold text-[#FCD34D] transition-colors hover:bg-[#F59E0B]/20 hover:text-white"
              >
                + Set ETA
              </button>
            )}
          </StatChip>
          <StatChip label="GPS Status">
            <span className={cx('inline-flex items-center gap-1.5', gpsColor)}>
              {gpsLive ? (
                <Satellite className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <span className={cx('h-1.5 w-1.5 rounded-full', gpsDot)} aria-hidden="true" />
              )}
              {gpsLabel}
            </span>
          </StatChip>
        </div>
      </div>
    </section>
  );
}
