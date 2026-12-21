/**
 * AdminTripTransitPage.jsx
 * ============================================================================
 * Dedicated operational console for /admin/trips/:tripId/transit.
 *
 * Structure:
 *   A. Compact top utility bar (back, booking badge, vehicle/driver pill,
 *      workspace links)
 *   B. Navy hero (identity, route, status, lifecycle button, 4-step stepper,
 *      distance/dispatch/ETA/GPS chips)
 *   C. Grouped action command strip (Lifecycle / Exceptions / Utilities)
 *   D. Two-column body: route, vehicle/driver/vendor and schedule/customer
 *      cards + tracking corridor / incidents panel
 *   E. Full-width filterable Movement History timeline
 *
 * All data is read from the same canonical endpoints as before:
 *   GET /api/trips/:id, GET /api/trips/:id/workflow,
 *   GET /api/trips/:id/transit, and the existing transit action endpoints.
 */

import React, { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  RefreshCw,
  Truck,
  X,
} from 'lucide-react';

import { adminAPI } from '../services/api';
import AdminShell from '../components/admin-premium/layout/AdminShell';
import TransitHero from '../components/admin-premium/trips/transit/TransitHero';
import TransitCommandStrip from '../components/admin-premium/trips/transit/TransitCommandStrip';
import TripDetailsGrid from '../components/admin-premium/trips/transit/TripDetailsGrid';
import RouteCorridorPanel from '../components/admin-premium/trips/transit/RouteCorridorPanel';
import MovementTimeline from '../components/admin-premium/trips/transit/MovementTimeline';
import TransitModals from '../components/admin-premium/trips/transit/TransitModals';
import { getEffectiveStatusMeta } from '../components/admin-premium/trips/transit/transitUtils';

const { tripOperations } = adminAPI;

export default function AdminTripTransitPage() {
  const { tripId } = useParams();
  const navigate = useNavigate();

  // ── ONE load for the whole page. Every section sees the same trip. ──
  const [trip, setTrip] = useState(null);
  const [, setWorkflow] = useState(null);
  const [, setStages] = useState([]);
  const [transit, setTransit] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState(null);
  const [actionError, setActionError] = useState(null);
  const [busy, setBusy] = useState(null);
  const [modal, setModal] = useState({ type: null });

  const load = useCallback(async () => {
    setError(null);
    try {
      const [tripRes, workflowRes, transitRes] = await Promise.all([
        adminAPI.getTrip(tripId),
        adminAPI.getTripWorkflow(tripId).catch(() => null),
        tripOperations.getTransitWorkspace(tripId).catch((err) => {
          setActionError(
            err?.response?.data?.message || err?.message || 'The transit workspace could not be loaded.',
          );
          return null;
        }),
      ]);

      const loadedTrip = tripRes?.data?.data || tripRes?.data || null;
      setTrip(loadedTrip);

      const workflowPayload = workflowRes?.data?.data || null;
      const wf = workflowPayload?.stages ? workflowPayload : (workflowPayload?.stage || null);
      setWorkflow(wf);
      setStages(Array.isArray(wf?.stages) ? wf.stages : []);

      const transitPayload = transitRes?.data?.data || transitRes?.data || null;
      setTransit(transitPayload);
      if (transitPayload) setActionError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load trip');
    } finally {
      setLoading(false);
    }
  }, [tripId]);

  useEffect(() => {
    load();
  }, [load]);

  const refresh = useCallback(async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }, [load]);

  const onRun = useCallback(
    async (name, fn) => {
      setBusy(name);
      setActionError(null);
      try {
        await fn();
        await load();
        return true;
      } catch (err) {
        const code = err?.response?.status;
        let message = err?.response?.data?.message || err?.message || 'That action could not be completed.';
        if ((name === 'eta' || name === 'checkin') && [404, 405, 501].includes(code)) {
          message = name === 'eta'
            ? 'Set ETA is not enabled on this server yet. No ETA was changed.'
            : 'Manual location check-in is not enabled on this server yet. No location was recorded.';
        }
        setActionError(message);
        return false;
      } finally {
        setBusy(null);
      }
    },
    [load],
  );

  const openModal = useCallback((next) => {
    setActionError(null);
    setModal(next);
  }, []);

  const closeModal = useCallback(() => {
    setModal({ type: null });
  }, []);

  const handleMovementHistory = useCallback(() => {
    const node = document.getElementById('movement-history');
    if (node && typeof node.scrollIntoView === 'function') {
      node.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
    // Keep the existing timeline API call, then reload the workspace.
    onRun('movement', () => tripOperations.getTimeline(tripId));
  }, [onRun, tripId]);

  // ── Loading skeleton ─────────────────────────────────────────────────────
  if (loading) {
    return (
      <AdminShell fullBleed activeKey="vehicle-hire" onNav={() => {}}>
        <div className="min-h-[calc(100vh-4rem)] w-full overflow-x-clip bg-[#EEF2F7]" aria-busy="true">
          <div className="h-[53px] border-b border-[#E2E8F0] bg-white" />
          <div className="mx-auto w-full max-w-[1480px] space-y-5 px-3 py-4 sm:px-5 sm:py-5 lg:px-7 lg:py-6">
            <span className="sr-only">Loading Trip Transit…</span>
            <div className="h-60 animate-pulse rounded-2xl bg-gradient-to-r from-[#0B1E3B] to-[#14325B] opacity-90 sm:h-56" />
            <div className="h-16 animate-pulse rounded-2xl border border-[#E2E8F0] bg-white" />
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
              <div className="space-y-5 lg:col-span-7">
                <div className="h-48 animate-pulse rounded-2xl border border-[#E2E8F0] bg-white" />
                <div className="h-44 animate-pulse rounded-2xl border border-[#E2E8F0] bg-white" />
                <div className="h-48 animate-pulse rounded-2xl border border-[#E2E8F0] bg-white" />
              </div>
              <div className="space-y-5 lg:col-span-5">
                <div className="h-[420px] animate-pulse rounded-2xl border border-[#E2E8F0] bg-white" />
                <div className="h-52 animate-pulse rounded-2xl border border-[#E2E8F0] bg-white" />
              </div>
            </div>
            <div className="h-72 animate-pulse rounded-2xl border border-[#E2E8F0] bg-white" />
          </div>
        </div>
      </AdminShell>
    );
  }

  // ── Error state ──────────────────────────────────────────────────────────
  if (error || !trip) {
    return (
      <AdminShell fullBleed activeKey="vehicle-hire" onNav={() => navigate('/admin/trips')}>
        <div className="min-h-[calc(100vh-4rem)] w-full overflow-x-clip bg-[#EEF2F7] px-4 py-12">
          <div className="relative mx-auto max-w-md overflow-hidden rounded-2xl border border-[#E2E8F0] bg-white p-6 text-center shadow-[0_2px_10px_-3px_rgba(15,23,42,0.07)]">
            <div className="absolute inset-x-0 top-0 h-[3px] bg-[#EF4444]" aria-hidden="true" />
            <span className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl bg-[#FEF2F2] text-[#B91C1C]">
              <AlertTriangle className="h-5 w-5" aria-hidden="true" />
            </span>
            <h1 className="mt-3 text-base font-bold text-[#0F172A]">Trip not found</h1>
            <p className="mt-1.5 break-words text-[12.5px] leading-snug text-[#64748B]">
              {error || 'Trip not found'}
            </p>
            <Link
              to="/admin/trips"
              className="mt-4 inline-flex min-h-[38px] items-center justify-center rounded-xl bg-[#0B1E3B] px-4 py-2 text-[12.5px] font-semibold text-white transition-colors hover:bg-[#14325B]"
            >
              Back to Trips
            </Link>
          </div>
        </div>
      </AdminShell>
    );
  }

  // ── Derived view data ────────────────────────────────────────────────────
  const status = String(transit?.status || trip?.status || '').toUpperCase();
  const statusMeta = getEffectiveStatusMeta(trip, transit);
  const actions = transit?.available_actions || [];
  const can = (id) => actions.some((action) => action.id === id);
  const canStartTransit = can('START_TRANSIT');
  const canArriveDelivery = can('ARRIVE_DELIVERY');
  const onRoad = ['DISPATCHED', 'IN_TRANSIT'].includes(status);
  const expectedDelivery = transit?.trip?.expected_delivery_date || trip?.expected_delivery_date || null;

  const bookingRef = trip.booking?.booking_number || trip?.booking_number || trip?.reference_code || null;
  const vehicleNo = transit?.current_vehicle?.vehicle_number
    || trip?.vehicle_no
    || trip?.vehicle?.vehicle_number
    || null;
  const driverName = transit?.driver?.driver_name
    || trip?.driver?.driver_name
    || trip?.driver?.name
    || null;
  const vehicleDriverLabel = vehicleNo || driverName
    ? [vehicleNo || 'Vehicle pending', driverName].filter(Boolean).join(' · ')
    : 'Vehicle & driver pending';

  const startTransit = () => onRun('transit/start', () => tripOperations.startTransit(tripId, {}));
  const arriveAtDelivery = () => onRun('arrival', () => tripOperations.arriveAtDestination(tripId, {}));

  const rightColumn = (
    <RouteCorridorPanel
      trip={trip}
      transit={transit}
      busy={busy}
      canOperate={onRoad}
      onManualCheckIn={() => openModal({ type: 'checkin' })}
      onResolveIncident={(incident) => openModal({ type: 'resolve', incident })}
    />
  );

  return (
    <AdminShell fullBleed activeKey="vehicle-hire" onNav={() => navigate('/admin/trips')}>
      <div className="min-h-[calc(100vh-4rem)] w-full overflow-x-clip bg-[#EEF2F7] text-[#0F172A]">
        {/* ══ A. Compact top utility bar ═══════════════════════════════════ */}
        <div id="transit-utility-bar" className="relative z-30 border-b border-[#E2E8F0] bg-white/95 backdrop-blur md:sticky md:top-16">
          <div className="mx-auto flex w-full max-w-[1480px] flex-wrap items-center justify-between gap-x-3 gap-y-2 px-3 py-2.5 sm:px-5 lg:px-7">
            <div className="flex min-w-0 flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => navigate(`/admin/trips/${tripId}`)}
                className="inline-flex items-center gap-1.5 rounded-lg px-1.5 py-1.5 text-[12px] font-semibold text-[#475569] transition-colors hover:bg-[#F1F5F9] hover:text-[#0F172A]"
              >
                <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                Back to Trip
              </button>

              {bookingRef ? (
                <span
                  className="inline-flex items-center rounded-full border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 py-1 text-[11px] font-bold text-[#334155] tabular-nums"
                  title="Booking reference"
                >
                  {bookingRef}
                </span>
              ) : null}

              <span className="inline-flex min-w-0 max-w-full items-center gap-1.5 rounded-full border border-[#99F6E4] bg-[#F0FDFA] px-2.5 py-1 text-[11px] font-semibold text-[#0F766E]">
                <Truck className="h-3 w-3 shrink-0" aria-hidden="true" />
                <span className="truncate tabular-nums">{vehicleDriverLabel}</span>
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={refresh}
                disabled={refreshing}
                title="Refresh transit data"
                aria-label="Refresh transit data"
                className="inline-flex h-[34px] w-[34px] items-center justify-center rounded-lg border border-[#E2E8F0] bg-white text-[#64748B] transition-colors hover:bg-[#F8FAFC] hover:text-[#0F172A] disabled:cursor-not-allowed disabled:opacity-50"
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
              <Link
                to={`/admin/trips/${tripId}?tab=overview`}
                className="inline-flex min-h-[34px] items-center justify-center rounded-lg border border-[#CBD5E1] bg-white px-2.5 py-1.5 text-[11.5px] font-semibold text-[#334155] transition-colors hover:bg-[#F8FAFC]"
              >
                Back to Trip Workspace
              </Link>
              <Link
                to={`/admin/trips/${tripId}/delivery?stage=DELIVERY`}
                className="inline-flex min-h-[34px] items-center justify-center gap-1 rounded-lg bg-[#0B1E3B] px-3 py-1.5 text-[11.5px] font-bold text-white transition-colors hover:bg-[#14325B]"
              >
                Proceed to Delivery
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </div>
          </div>
        </div>

        <div className="mx-auto w-full max-w-[1480px] space-y-4 px-3 py-4 sm:space-y-5 sm:px-5 sm:py-5 lg:px-7 lg:py-6">
          {/* ══ B. Navy hero ═══════════════════════════════════════════════ */}
          <TransitHero
            trip={trip}
            transit={transit}
            tripId={tripId}
            statusMeta={statusMeta}
            canStartTransit={canStartTransit}
            busy={busy}
            onStartTransit={startTransit}
            onSetEta={() => openModal({ type: 'eta' })}
            onMovementHistory={handleMovementHistory}
          />

          {/* Action error / workspace unavailable notice */}
          {actionError ? (
            <div
              role="alert"
              className="flex items-start justify-between gap-3 rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-3.5 py-2.5 text-[#B91C1C]"
            >
              <div className="flex min-w-0 items-start gap-2 text-[12.5px] font-medium leading-snug">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <span className="break-words">{actionError}</span>
              </div>
              <button
                type="button"
                onClick={() => setActionError(null)}
                aria-label="Dismiss message"
                className="shrink-0 rounded-md p-1 text-[#B91C1C] transition-colors hover:bg-white/60"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          ) : null}

          {!transit && !actionError ? (
            <div className="rounded-xl border border-[#FDE68A] bg-[#FFFBEB] px-3.5 py-2.5 text-[12.5px] leading-snug text-[#92400E]">
              The transit workspace could not be loaded. Start Transit from this page once the vehicle has been dispatched.
            </div>
          ) : null}

          {/* ══ C. Grouped action command strip ═══════════════════════════ */}
          <TransitCommandStrip
            tripId={tripId}
            canStartTransit={canStartTransit}
            heroShowsStart={canStartTransit}
            canArriveDelivery={canArriveDelivery}
            canOperate={onRoad}
            busy={busy}
            onStartTransit={startTransit}
            onArriveDelivery={arriveAtDelivery}
            onReportIncident={() => openModal({ type: 'incident' })}
            onChangeVehicle={() => openModal({ type: 'change' })}
            onManualCheckIn={() => openModal({ type: 'checkin' })}
            onMovementHistory={handleMovementHistory}
          />

          {/* ══ D. Two-column body ════════════════════════════════════════ */}
          <TripDetailsGrid
            trip={trip}
            transit={transit}
            statusMeta={statusMeta}
            expectedDelivery={expectedDelivery}
            onSetEta={() => openModal({ type: 'eta' })}
            rightColumn={rightColumn}
          />

          {/* ══ E. Movement History timeline ══════════════════════════════ */}
          <MovementTimeline events={transit?.movement_history || []} />
        </div>
      </div>

      {/* ══ Modals (existing flows preserved) ═══════════════════════════════ */}
      <TransitModals
        tripId={tripId}
        ops={tripOperations}
        modal={modal}
        transit={transit}
        busy={busy}
        run={onRun}
        onClose={closeModal}
        actionError={actionError}
        expectedDelivery={expectedDelivery}
        onChangeVehicleFromIncident={(incidentId) => openModal({ type: 'change', incidentId })}
      />
    </AdminShell>
  );
}
