/**
 * TransitCommandStrip.jsx
 * ---------------------------------------------------------------------------
 * Grouped action console below the hero: Lifecycle, Exceptions and Utilities.
 * Every control delegates to the page's existing handler/API/navigation; no
 * action is implied when its backend guard is false.
 */

import React from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  History,
  LocateFixed,
  PackageCheck,
  Play,
  Truck,
  Wallet,
} from 'lucide-react';

import { cx } from './transitUtils';

const baseButton = 'inline-flex min-h-[36px] items-center justify-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11.5px] font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-45 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-1';

function GroupLabel({ children }) {
  return (
    <span className="text-[10px] font-bold uppercase tracking-[0.12em] text-[#64748B]">
      {children}
    </span>
  );
}

export default function TransitCommandStrip({
  tripId,
  canStartTransit,
  heroShowsStart,
  canArriveDelivery,
  canOperate,
  busy,
  onStartTransit,
  onArriveDelivery,
  onReportIncident,
  onChangeVehicle,
  onManualCheckIn,
  onMovementHistory,
}) {
  const showStart = canStartTransit && !heroShowsStart;

  return (
    <section
      className="rounded-2xl border border-[#E2E8F0] bg-white p-3 shadow-[0_2px_10px_-3px_rgba(15,23,42,0.07)] sm:p-4"
      aria-label="Transit actions"
    >
      <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
        <div className="flex min-w-0 flex-1 flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-center sm:gap-x-4 sm:gap-y-2.5">
          {/* Lifecycle */}
          {showStart || canArriveDelivery ? (
            <div className="flex flex-wrap items-center gap-2">
              <GroupLabel>Lifecycle</GroupLabel>
              {showStart ? (
                <button
                  type="button"
                  onClick={onStartTransit}
                  disabled={busy === 'transit/start'}
                  className={cx(baseButton, 'border-[#F59E0B] bg-[#F59E0B] text-[#0B1E3B] hover:bg-[#D97706] focus-visible:ring-[#F59E0B]/40')}
                >
                  <Play className="h-3.5 w-3.5" aria-hidden="true" />
                  {busy === 'transit/start' ? 'Starting…' : 'Start Transit'}
                </button>
              ) : null}
              {canArriveDelivery ? (
                <button
                  type="button"
                  onClick={onArriveDelivery}
                  disabled={busy === 'arrival'}
                  className={cx(baseButton, 'border-[#A7F3D0] bg-[#ECFDF5] text-[#047857] hover:bg-[#D1FAE5] focus-visible:ring-[#10B981]/30')}
                >
                  <PackageCheck className="h-3.5 w-3.5" aria-hidden="true" />
                  {busy === 'arrival' ? 'Recording…' : 'Arrived at Delivery'}
                </button>
              ) : null}
            </div>
          ) : null}

          {/* Exceptions */}
          <div
            className={cx(
              'flex flex-wrap items-center gap-2',
              (showStart || canArriveDelivery) && 'border-t border-[#F1F5F9] pt-2.5 sm:border-l sm:border-t-0 sm:border-[#E2E8F0] sm:pl-4 sm:pt-0',
            )}
          >
            <GroupLabel>Exceptions</GroupLabel>
            <button
              type="button"
              onClick={onReportIncident}
              disabled={!canOperate || busy === 'incident'}
              title={!canOperate ? 'Available while the trip is dispatched or in transit' : undefined}
              className={cx(baseButton, 'border-[#FCA5A5] bg-white text-[#B91C1C] hover:bg-[#FEF2F2] focus-visible:ring-[#EF4444]/25')}
            >
              <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
              Report Incident
            </button>
            <button
              type="button"
              onClick={onChangeVehicle}
              disabled={!canOperate || busy === 'vehicle-change'}
              title={!canOperate ? 'Available while the trip is dispatched or in transit' : undefined}
              className={cx(baseButton, 'border-[#BFDBFE] bg-white text-[#1D4ED8] hover:bg-[#EFF6FF] focus-visible:ring-[#2563EB]/25')}
            >
              <Truck className="h-3.5 w-3.5" aria-hidden="true" />
              Change Vehicle
            </button>
            <button
              type="button"
              onClick={onManualCheckIn}
              disabled={!canOperate || busy === 'checkin'}
              title={!canOperate ? 'Available while the trip is dispatched or in transit' : undefined}
              className={cx(baseButton, 'border-[#99F6E4] bg-[#F0FDFA] text-[#0F766E] hover:bg-[#CCFBF1] focus-visible:ring-[#0D9488]/25')}
            >
              <LocateFixed className="h-3.5 w-3.5" aria-hidden="true" />
              Manual Location Check-in
            </button>
          </div>

          {/* Utilities */}
          <div className="flex flex-wrap items-center gap-2 border-t border-[#F1F5F9] pt-2.5 sm:border-l sm:border-t-0 sm:border-[#E2E8F0] sm:pl-4 sm:pt-0">
            <GroupLabel>Utilities</GroupLabel>
            <Link
              to={`/admin/trips/${tripId}/finance`}
              className={cx(baseButton, 'border-[#E2E8F0] bg-white text-[#334155] hover:bg-[#F8FAFC] focus-visible:ring-[#94A3B8]/30')}
            >
              <Wallet className="h-3.5 w-3.5" aria-hidden="true" />
              View Finance
            </Link>
            <button
              type="button"
              onClick={onMovementHistory}
              disabled={busy === 'movement'}
              className={cx(baseButton, 'border-[#E2E8F0] bg-white text-[#334155] hover:bg-[#F8FAFC] focus-visible:ring-[#94A3B8]/30')}
            >
              <History className="h-3.5 w-3.5" aria-hidden="true" />
              {busy === 'movement' ? 'Refreshing…' : 'Movement History'}
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
