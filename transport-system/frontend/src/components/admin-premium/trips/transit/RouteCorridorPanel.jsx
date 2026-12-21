/**
 * RouteCorridorPanel.jsx
 * ---------------------------------------------------------------------------
 * Right column of the Transit workspace:
 *   • Tracking — "Where is my vehicle right now?"
 *   • A minimal, honest Route Corridor schematic (no fake GPS positions)
 *   • Last Recorded Location metadata
 *   • Persistent incident and vehicle-change records
 *
 * When no position has ever been reported, the panel says so and shows no
 * invented pin. A development-only "Preview Live GPS" switch exists for layout
 * verification and is explicitly labelled "Demo Preview"; it is off by default
 * and never writes or presents itself as real trip data.
 */

import React, { useState } from 'react';
import {
  AlertTriangle,
  LocateFixed,
  MapPin,
  Radar,
  Truck,
  WifiOff,
} from 'lucide-react';

import { DetailCard } from './TripDetailsGrid';
import {
  DOT_TONE,
  PILL_TONE,
  SOFT_TONE,
  cx,
  formatDateTime,
} from './transitUtils';
import {
  changeReasonLabel,
  incidentTypeLabel,
  isIncidentOngoing,
} from './transitConstants';

/** Approximate points along the schematic rail, used for node placement. */
function pointForProgress(progress) {
  const p = Math.max(0, Math.min(1, progress));
  if (p <= 0.5) {
    return { x: 20 + 296 * p, y: 64 - 48 * p };
  }
  return { x: 168 + 264 * (p - 0.5), y: 40 - 32 * (p - 0.5) };
}

function formatCoords(location) {
  const lat = Number(location?.latitude);
  const lng = Number(location?.longitude);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  return `${Math.abs(lat).toFixed(5)}° ${lat >= 0 ? 'N' : 'S'}, ${Math.abs(lng).toFixed(5)}° ${lng >= 0 ? 'E' : 'W'}`;
}

export default function RouteCorridorPanel({
  trip,
  transit,
  busy,
  canOperate,
  onManualCheckIn,
  onResolveIncident,
}) {
  const tracking = transit?.tracking || {};
  const connected = Boolean(tracking.connected);
  const isLive = connected && tracking.status === 'LIVE';
  const isStale = connected && !isLive;
  const isDev = Boolean(import.meta.env?.DEV);
  const [demoPreview, setDemoPreview] = useState(false);

  const originCity = trip?.pickup_city || transit?.trip?.pickup_city || 'Origin';
  const destCity = trip?.drop_city || transit?.trip?.drop_city || 'Destination';
  const location = tracking.current_location || null;
  const coordsText = formatCoords(location);
  const lastUpdatedText = formatDateTime(tracking.last_updated);
  const distanceKm = transit?.trip?.distance_km ?? trip?.distance_km ?? null;
  const remainingKm = tracking.distance_remaining_km;
  const status = String(transit?.status || trip?.status || '').toUpperCase();
  const delivered = ['DELIVERED', 'COMPLETED'].includes(status);

  // Schematic marker progress. A real position computes progress from the
  // reported remaining distance when both numbers exist; otherwise the
  // schematic is deliberately non-precise and marked "not to scale".
  let markerProgress = null;
  if (demoPreview) {
    markerProgress = 0.55;
  } else if (connected) {
    if (
      distanceKm != null && Number.isFinite(Number(distanceKm)) && Number(distanceKm) > 0
      && remainingKm != null && Number.isFinite(Number(remainingKm))
    ) {
      markerProgress = Math.max(0.08, Math.min(0.92, 1 - Number(remainingKm) / Number(distanceKm)));
    } else {
      markerProgress = 0.5;
    }
  }
  const markerPoint = markerProgress != null ? pointForProgress(markerProgress) : null;

  const gpsBadge = !connected
    ? { label: 'GPS Offline', tone: 'amber' }
    : isLive
      ? { label: 'Live GPS', tone: 'emerald' }
      : { label: 'Last Known GPS', tone: 'amber' };

  const placeText = tracking.last_known_location?.place
    || location?.place
    || location?.address
    || location?.city
    || (connected ? 'Reported GPS position' : 'No location recorded');

  const checkInDisabled = !canOperate || busy === 'checkin';
  const checkInTitle = !canOperate
    ? 'Available once the vehicle is dispatched'
    : undefined;

  const incidents = transit?.incidents || [];
  const openIncidents = incidents.filter(isIncidentOngoing).length;
  const changes = transit?.vehicle_changes || [];
  const eway = transit?.eway_bill || null;
  const overdue = !delivered
    && tracking.expected_arrival
    && new Date(tracking.expected_arrival).getTime() < Date.now();

  return (
    <>
      {/* ── Tracking & Route Corridor ─────────────────────────────────── */}
      <DetailCard
        tone={connected ? 'emerald' : 'amber'}
        icon={Radar}
        title="Tracking"
        subtitle="Where is my vehicle right now?"
        right={(
          <span className={cx('inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[10.5px] font-bold uppercase tracking-[0.06em]', PILL_TONE[gpsBadge.tone])}>
            <span className={cx('h-1.5 w-1.5 rounded-full', DOT_TONE[gpsBadge.tone], isLive && 'animate-pulse')} aria-hidden="true" />
            {gpsBadge.label}
          </span>
        )}
      >
        {/* GPS exception / coverage banner */}
        {!connected ? (
          <div className="rounded-xl border border-[#FDE68A] bg-[#FFFBEB] p-3.5">
            <div className="flex items-start gap-2.5">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#FDE68A] bg-white/70 text-[#B45309]">
                <WifiOff className="h-4 w-4" aria-hidden="true" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-[12.5px] font-bold text-[#92400E]">
                  {tracking.headline || 'GPS Not Connected'}
                </p>
                <p className="mt-0.5 break-words text-[12px] leading-snug text-[#92400E]/85">
                  {tracking.message
                    || 'No GPS device is reporting a position for this vehicle. The location below is the last one recorded manually, or none at all.'}
                </p>
                {onManualCheckIn ? (
                  <button
                    type="button"
                    onClick={onManualCheckIn}
                    disabled={checkInDisabled}
                    title={checkInTitle}
                    className="mt-2.5 inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-[#99F6E4] bg-[#F0FDFA] px-2.5 py-1.5 text-[11.5px] font-semibold text-[#0F766E] transition-colors hover:bg-[#CCFBF1] disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <LocateFixed className="h-3.5 w-3.5" aria-hidden="true" />
                    {busy === 'checkin' ? 'Saving…' : 'Manual check-in'}
                  </button>
                ) : null}
              </div>
            </div>
          </div>
        ) : isStale ? (
          <div className="rounded-xl border border-[#FDE68A] bg-[#FFFBEB] p-3.5">
            <div className="flex items-start gap-2.5">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#FDE68A] bg-white/70 text-[#B45309]">
                <AlertTriangle className="h-4 w-4" aria-hidden="true" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-[12.5px] font-bold text-[#92400E]">
                  {tracking.headline || 'Last Known Location'}
                </p>
                <p className="mt-0.5 break-words text-[12px] leading-snug text-[#92400E]/85">
                  {tracking.message
                    || 'This position was last reported more than six hours ago. Treat it as the last known location, not the current one.'}
                </p>
                {onManualCheckIn ? (
                  <button
                    type="button"
                    onClick={onManualCheckIn}
                    disabled={checkInDisabled}
                    title={checkInTitle}
                    className="mt-2.5 inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-[#99F6E4] bg-[#F0FDFA] px-2.5 py-1.5 text-[11.5px] font-semibold text-[#0F766E] transition-colors hover:bg-[#CCFBF1] disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <LocateFixed className="h-3.5 w-3.5" aria-hidden="true" />
                    {busy === 'checkin' ? 'Saving…' : 'Manual check-in'}
                  </button>
                ) : null}
              </div>
            </div>
          </div>
        ) : (
          <div className="rounded-xl border border-[#A7F3D0] bg-[#ECFDF5] p-3.5">
            <div className="flex items-start gap-2.5">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#A7F3D0] bg-white/70 text-[#047857]">
                <Radar className="h-4 w-4" aria-hidden="true" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-[12.5px] font-bold text-[#047857]">
                  {tracking.headline || 'Current Location'}
                </p>
                <p className="mt-0.5 break-words text-[12px] leading-snug text-[#047857]/85">
                  {tracking.message || 'Position last reported from the trip record.'}
                </p>
              </div>
            </div>
          </div>
        )}

        {/* Dev-only demo preview toggle — never on by default */}
        {isDev ? (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-dashed border-[#CBD5E1] bg-[#F8FAFC] px-3 py-2">
            <div className="min-w-0">
              <p className="text-[11px] font-bold uppercase tracking-[0.1em] text-[#475569]">Demo Preview</p>
              <p className="text-[11px] leading-snug text-[#64748B]">Preview Live GPS marker (development only)</p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={demoPreview}
              aria-label="Demo Preview: Preview Live GPS"
              onClick={() => setDemoPreview((value) => !value)}
              className={cx(
                'relative inline-flex h-5 w-9 shrink-0 items-center rounded-full border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F59E0B]/50',
                demoPreview ? 'border-[#D97706] bg-[#F59E0B]' : 'border-[#CBD5E1] bg-slate-200',
              )}
            >
              <span
                className={cx(
                  'inline-block h-3.5 w-3.5 rounded-full bg-white shadow-sm transition-transform',
                  demoPreview ? 'translate-x-[18px]' : 'translate-x-[2px]',
                )}
                aria-hidden="true"
              />
            </button>
          </div>
        ) : null}

        {isDev && demoPreview ? (
          <p className="mt-2 rounded-lg border border-[#FDE68A] bg-[#FFFBEB] px-2.5 py-1.5 text-[11px] leading-snug text-[#92400E]" role="status">
            Demo Preview is on — the marker below is simulated for layout preview only and is not GPS data.
          </p>
        ) : null}

        {/* Route corridor schematic */}
        <div className="mt-3 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3">
          <div className="flex items-start justify-between gap-2 text-[11px]">
            <div className="min-w-0">
              <p className="font-bold uppercase tracking-[0.1em] text-[#64748B]">Origin</p>
              <p className="mt-0.5 flex items-center gap-1.5 break-words text-[12px] font-semibold text-[#0F172A]">
                <span className="h-2 w-2 shrink-0 rounded-full bg-[#10B981]" aria-hidden="true" />
                {originCity}
              </p>
            </div>
            <div className="min-w-0 text-right">
              <p className="font-bold uppercase tracking-[0.1em] text-[#64748B]">Destination</p>
              <p className="mt-0.5 flex items-center justify-end gap-1.5 break-words text-[12px] font-semibold text-[#0F172A]">
                {destCity}
                <span
                  className={cx('h-2 w-2 shrink-0 rounded-full', overdue ? 'bg-[#EF4444]' : 'bg-[#F59E0B]')}
                  aria-hidden="true"
                />
              </p>
            </div>
          </div>

          <div
            className="relative mt-2 h-[108px] w-full overflow-hidden rounded-lg border border-[#E2E8F0]/80"
            style={{
              backgroundColor: '#F8FAFC',
              backgroundImage: 'linear-gradient(to right, rgba(148,163,184,0.14) 1px, transparent 1px), linear-gradient(to bottom, rgba(148,163,184,0.14) 1px, transparent 1px)',
              backgroundSize: '18px 18px',
            }}
          >
            <svg className="absolute inset-0 h-full w-full" viewBox="0 0 320 96" preserveAspectRatio="none" aria-hidden="true">
              <path
                d="M 20 64 C 92 64 108 36 168 40 C 220 44 252 32 300 32"
                fill="none"
                stroke="#CBD5E1"
                strokeWidth="2"
                strokeDasharray="3 6"
                strokeLinecap="round"
                vectorEffect="non-scaling-stroke"
              />
              {markerProgress != null ? (
                <path
                  d="M 20 64 C 92 64 108 36 168 40 C 220 44 252 32 300 32"
                  fill="none"
                  stroke={demoPreview ? '#F59E0B' : '#2563EB'}
                  strokeWidth="2.5"
                  strokeLinecap="round"
                  pathLength="100"
                  strokeDasharray={`${Math.max(2, markerProgress * 100)} 100`}
                  vectorEffect="non-scaling-stroke"
                />
              ) : null}
              {[0.3, 0.5, 0.8].map((p) => {
                const pt = pointForProgress(p);
                return (
                  <circle
                    key={p}
                    cx={pt.x}
                    cy={pt.y}
                    r="3"
                    fill="#FFFFFF"
                    stroke="#94A3B8"
                    strokeWidth="1.5"
                    vectorEffect="non-scaling-stroke"
                  />
                );
              })}
              <circle cx="20" cy="64" r="4.5" fill="#10B981" stroke="#FFFFFF" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
              <circle
                cx="300"
                cy="32"
                r="4.5"
                fill={overdue ? '#EF4444' : '#F59E0B'}
                stroke="#FFFFFF"
                strokeWidth="1.5"
                vectorEffect="non-scaling-stroke"
              />
            </svg>

            {markerPoint ? (
              <span
                className={cx(
                  'absolute z-10 inline-flex -translate-x-1/2 -translate-y-[135%] items-center gap-1 whitespace-nowrap rounded-full border bg-white px-2 py-1 text-[10.5px] font-bold shadow-sm',
                  demoPreview
                    ? 'border-dashed border-[#F59E0B] text-[#92400E]'
                    : isLive
                      ? 'border-[#A7F3D0] text-[#047857]'
                      : 'border-[#FDE68A] text-[#92400E]',
                )}
                style={{
                  left: `${(markerPoint.x / 320) * 100}%`,
                  top: `${(markerPoint.y / 96) * 100}%`,
                }}
                title={demoPreview
                  ? 'Demo Preview marker — simulated, not GPS data'
                  : isLive
                    ? 'Position reported from the trip record'
                    : 'Last known reported position'}
              >
                <Truck className="h-3 w-3" aria-hidden="true" />
                {demoPreview ? 'Demo Preview' : isLive ? 'Live GPS' : 'Last known'}
              </span>
            ) : (
              <span className="absolute left-1/2 top-[46%] z-10 inline-flex -translate-x-1/2 -translate-y-1/2 items-center gap-1.5 whitespace-nowrap rounded-full border border-[#FDE68A] bg-[#FFFBEB] px-2.5 py-1 text-[10.5px] font-bold text-[#92400E] shadow-sm">
                <WifiOff className="h-3 w-3" aria-hidden="true" />
                Awaiting GPS position
              </span>
            )}

            <span className="absolute bottom-1.5 left-2.5 text-[9.5px] font-semibold uppercase tracking-[0.08em] text-[#94A3B8]">
              Schematic corridor
            </span>
            <span className="absolute bottom-1.5 right-2.5 text-[9.5px] font-semibold uppercase tracking-[0.08em] text-[#94A3B8]">
              Not to scale
            </span>
          </div>

          <p className="mt-2 text-[11px] leading-snug text-[#64748B]">
            {demoPreview
              ? 'Demo Preview shows a simulated marker for layout checks only. The metadata below remains the real trip record.'
              : connected
                ? 'Schematic corridor — not a live map. The marker reflects the position stored on the trip record.'
                : 'No live GPS device is connected. No position is invented when none has been reported.'}
          </p>
        </div>

        {/* Last recorded location metadata */}
        <div className="mt-3 rounded-xl border border-[#E2E8F0]/80 bg-[#F8FAFC] px-3.5 py-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="flex items-center gap-1.5 text-[10.5px] font-bold uppercase tracking-[0.12em] text-[#64748B]">
              <MapPin className="h-3 w-3" aria-hidden="true" />
              Last Recorded Location
            </p>
            {tracking.source ? (
              <span className="text-[10px] font-semibold uppercase tracking-[0.08em] text-[#64748B]">
                {String(tracking.source).replace(/_/g, ' ')}
              </span>
            ) : null}
          </div>
          <dl className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-3">
            <div className="min-w-0">
              <dt className="text-[10px] font-semibold uppercase tracking-[0.1em] text-[#94A3B8]">Place</dt>
              <dd className="mt-0.5 break-words text-[12px] font-semibold text-[#0F172A]">{placeText}</dd>
            </div>
            <div className="min-w-0">
              <dt className="text-[10px] font-semibold uppercase tracking-[0.1em] text-[#94A3B8]">Coordinates</dt>
              <dd className="mt-0.5 break-words text-[12px] font-semibold text-[#0F172A] tabular-nums">
                {coordsText || '—'}
                {connected && tracking.accuracy_m != null ? (
                  <span className="ml-1 block text-[10.5px] font-medium text-[#64748B]">±{tracking.accuracy_m} m</span>
                ) : null}
              </dd>
            </div>
            <div className="min-w-0">
              <dt className="text-[10px] font-semibold uppercase tracking-[0.1em] text-[#94A3B8]">Last Updated</dt>
              <dd className="mt-0.5 break-words text-[12px] font-semibold text-[#0F172A] tabular-nums">
                {lastUpdatedText || '—'}
              </dd>
            </div>
          </dl>
        </div>
      </DetailCard>

      {/* ── Incidents & Vehicle History ───────────────────────────────── */}
      <DetailCard
        tone={openIncidents > 0 ? 'red' : 'slate'}
        icon={AlertTriangle}
        title="Incidents & Vehicle History"
        subtitle="Persistent records — not notes"
        right={incidents.length ? (
          <span className={cx('inline-flex items-center rounded-full border px-2.5 py-1 text-[10.5px] font-bold tabular-nums', openIncidents ? PILL_TONE.red : PILL_TONE.slate)}>
            {incidents.length} {incidents.length === 1 ? 'incident' : 'incidents'}
          </span>
        ) : null}
      >
        {incidents.length ? (
          <ul className="space-y-2.5">
            {incidents.map((incident) => {
              const ongoing = isIncidentOngoing(incident);
              const resolutionLabel = String(incident.resolution || 'ONGOING').replace(/_/g, ' ');
              const metaLine = [
                formatDateTime(incident.reported_at),
                incident.location,
                incident.expected_repair_at ? `repair expected ${formatDateTime(incident.expected_repair_at)}` : null,
                incident.resolution_remarks,
              ].filter(Boolean).join(' · ');
              return (
                <li key={incident.incident_id} className="rounded-xl border border-[#E2E8F0]/80 bg-[#F8FAFC] p-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="flex items-start gap-1.5 break-words text-[12.5px] font-bold text-[#0F172A]">
                        <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#EF4444]" aria-hidden="true" />
                        <span className="min-w-0 break-words">{incidentTypeLabel(incident.incident_type)}</span>
                      </p>
                    </div>
                    <span className={cx('inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.06em]', ongoing ? PILL_TONE.red : PILL_TONE.emerald)}>
                      {resolutionLabel}
                    </span>
                  </div>
                  {incident.description ? (
                    <p className="mt-1.5 break-words text-[12px] leading-snug text-[#334155]">{incident.description}</p>
                  ) : null}
                  {metaLine ? (
                    <p className="mt-1 break-words text-[11px] leading-snug text-[#64748B] tabular-nums">{metaLine}</p>
                  ) : null}
                  {ongoing ? (
                    <button
                      type="button"
                      onClick={() => onResolveIncident(incident)}
                      disabled={busy === 'resolve'}
                      className="mt-2 inline-flex min-h-[32px] items-center gap-1 rounded-lg border border-[#FDE68A] bg-[#FFFBEB] px-2.5 py-1 text-[11.5px] font-semibold text-[#92400E] transition-colors hover:bg-[#FEF3C7] disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      Resolve Incident
                    </button>
                  ) : null}
                </li>
              );
            })}
          </ul>
        ) : (
          <div className={cx('rounded-xl border border-dashed px-3.5 py-4 text-center text-[12px]', SOFT_TONE.slate)}>
            No incidents have been reported for this trip.
          </div>
        )}

        <div className="mt-4 border-t border-[#E2E8F0] pt-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="flex items-center gap-1.5 text-[12px] font-bold text-[#0F172A]">
              <Truck className="h-3.5 w-3.5 text-[#0F766E]" aria-hidden="true" />
              Vehicle History
            </h3>
            {changes.length ? (
              <span className={cx('inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-bold tabular-nums', PILL_TONE.teal)}>
                {changes.length} {changes.length === 1 ? 'change' : 'changes'}
              </span>
            ) : null}
          </div>

          {changes.length ? (
            <ol className="mt-2.5 space-y-2.5">
              {changes.map((change, index) => {
                const meta = [
                  formatDateTime(change.occurred_at),
                  change.location ? `at ${change.location}` : null,
                ].filter(Boolean).join(' · ');
                return (
                  <li key={change.change_id || index} className="rounded-xl border border-[#E2E8F0]/80 bg-[#F8FAFC] p-3">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {change.old_vehicle_number ? (
                        <>
                          <span className="font-mono text-[12px] font-bold text-[#64748B] tabular-nums">
                            {change.old_vehicle_number}
                          </span>
                          <span className="text-[11px] text-[#94A3B8]" aria-hidden="true">→</span>
                        </>
                      ) : null}
                      <span className="font-mono text-[12px] font-bold text-[#0F172A] tabular-nums">
                        {change.new_vehicle_number || 'Vehicle'}
                      </span>
                      {change.reason ? (
                        <span className={cx('ml-1 inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-semibold', PILL_TONE.amber)}>
                          {changeReasonLabel(change.reason)}
                        </span>
                      ) : null}
                    </div>
                    {change.remarks ? (
                      <p className="mt-1 break-words text-[12px] leading-snug text-[#334155]">{change.remarks}</p>
                    ) : null}
                    {meta ? (
                      <p className="mt-1 break-words text-[11px] text-[#64748B] tabular-nums">{meta}</p>
                    ) : null}
                  </li>
                );
              })}
            </ol>
          ) : (
            <p className="mt-2 text-[12px] leading-snug text-[#64748B]">
              The vehicle dispatched with this consignment is still the one on it. No change has been recorded.
            </p>
          )}

          {eway?.vehicle_update_required ? (
            <div className="mt-3 rounded-xl border border-[#FDE68A] bg-[#FFFBEB] p-3 text-[#92400E]">
              <p className="text-[11px] font-bold uppercase tracking-[0.08em]">E-Way Bill update required</p>
              <p className="mt-1 text-[12px] leading-snug">
                Previous vehicle: <strong className="font-mono tabular-nums">{eway.previous_vehicle_number || '—'}</strong>
                <br />
                Current vehicle: <strong className="font-mono tabular-nums">{eway.current_vehicle_number || transit?.current_vehicle?.vehicle_number || '—'}</strong>
              </p>
              <p className="mt-1 text-[11.5px] leading-snug text-[#92400E]/85">
                The internal E-Way Bill record no longer matches the vehicle on this load. Amend the record.
              </p>
            </div>
          ) : null}
        </div>
      </DetailCard>
    </>
  );
}
