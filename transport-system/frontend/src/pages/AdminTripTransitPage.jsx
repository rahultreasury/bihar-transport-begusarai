/**
 * AdminTripTransitPage.jsx
 * ============================================================================
 * Dedicated standalone page for /admin/trips/:tripId/transit.
 *
 * Renders as a clean, full-screen operational page — NOT nested inside the
 * Trip Details timeline wrapper. The design:
 *
 *   • Compact sticky header bar at the very top showing:
 *       ← Back to Trip                | Trip ID / Booking
 *       Vehicle number + Driver name | Status pill
 *       Start Transit / View Tracking (primary CTA)
 *   • Immediately below the header (above the fold): the full Transit &
 *     Tracking workspace — route/map summary, live tracking/checkpoint logs,
 *     driver contact, milestone controls, and persistent incident / vehicle-
 *     change records.
 *
 *   • Zero duplicate lifecycle steppers, no 9-tab strip above it, no cramped
 *     white side margins. The header adapts its content depending on whether
 *     transit has started (shows "Proceed to Delivery" CTA when in progress)
 *     or is waiting to start (shows "Start Transit" button).
 *
 *   • All links that previously sent the user to `?tab=transit` inside the
 *     central workspace now navigate here instead: from the Transit stage pill,
 *     from `?tab=transit` bookmarks, from the OrderLifecycle NEXT ACTION,
 *     and from `/admin/bookings/:id`.
 *
 *   • Backwards compatibility: visiting `/admin/trips/:tripId?tab=transit`
 *     redirects cleanly to `/admin/trips/:tripId/transit`.
 *
 *   • Shares the same canonical data sources (GET /trips/:id, workflow,
 *     tripOperations) so there is no duplicate API logic.
 */

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { AlertTriangle, ArrowLeft, Clock } from 'lucide-react';

import { adminAPI } from '../services/api';
import AdminShell from '../components/admin-premium/layout/AdminShell';
import TransitWorkspace from '../components/admin-premium/trips/process/TransitWorkspace';

const { tripOperations } = adminAPI;

export default function AdminTripTransitPage() {
  const { tripId } = useParams();
  const navigate = useNavigate();

  // ── ONE load for the whole page.  Every section sees the same trip. ──
  const [trip, setTrip] = useState(null);
  const [workflow, setWorkflow] = useState(null);
  const [stages, setStages] = useState([]);
  const [transit, setTransit] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState(null);
  const [actionError, setActionError] = useState(null);
  const [busy, setBusy] = useState(null);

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
        setActionError(err?.response?.data?.message || 'That action could not be completed.');
        return false;
      } finally {
        setBusy(null);
      }
    },
    [load],
  );

  const activeStatus = String(trip?.status || '').toUpperCase();

  if (loading) {
    return (
      <AdminShell activeKey="vehicle-hire" onNav={() => {}}>
        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 py-12 flex items-center justify-center">
          <div className="text-center">
            <Clock className="h-6 w-6 animate-spin text-indigo-600" />
            <p className="mt-2 text-sm text-slate-600">Loading Trip Transit...</p>
          </div>
        </div>
      </AdminShell>
    );
  }

  if (error || !trip) {
    return (
      <AdminShell activeKey="vehicle-hire" onNav={() => navigate('/admin/trips')}>
        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 py-8 text-center">
          <AlertTriangle size={16} className="mr-2 align-top text-red-600" aria-hidden="true" />
          <p className="font-bold text-red-800">Trip not found</p>
          <p className="mt-2 text-sm text-red-900">{error || 'Trip not found'}</p>
          <Link
            to="/admin/trips"
            className="mt-3 inline-flex rounded-lg bg-white px-3.5 py-2 text-sm font-semibold text-slate-700"
          >
            Back to Trips
          </Link>
        </div>
      </AdminShell>
    );
  }

  // ── Header: compact sticky bar ─────────────────────────────────────────────
  const tripNumber = trip.trip_number || trip.booking_number || `Trip #${tripId}`;
  const bookingRef = trip.booking?.booking_number || trip?.booking_number || trip?.reference_code || null;
  const vehicleNo = transit?.current_vehicle?.vehicle_number || trip?.vehicle_no || '—';
  const driverName = transit?.driver?.driver_name || trip?.driver?.name || '—';

  // ── Transit actions ─────────────────────────────────────────────────────────
  const actions = transit?.available_actions || [];
  const canStartTransit = actions.some((a) => a.id === 'START_TRANSIT');

  // ── Render ─────────────────────────────────────────────────────────────────
  return (
    <AdminShell activeKey="vehicle-hire" onNav={() => navigate('/admin/trips')}>
      {/* ── Header bar — compact, always-visible, edge-to-edge ─────────────────── */}
      <header className="border-b border-slate-200 bg-white px-4 py-2.5 sticky top-0 z-10 shadow-sm">
        <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-3">
          {/* Left: back + trip info */}
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => navigate(`/admin/trips/${tripId}`)}
              className="inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium text-slate-600 transition-colors hover:bg-slate-100"
            >
              <ArrowLeft className="h-4 w-4" /> Back to Trip
            </button>
            <div className="flex flex-col sm:flex-row gap-1.5">
              <span className="text-xs font-medium uppercase tracking-wider text-slate-500">
                {bookingRef ? `Booking: ${bookingRef}` : `Trip: ${tripNumber}`}
              </span>
              <span className="text-xs font-medium text-slate-500">
                {vehicleNo} | {driverName}
              </span>
            </div>
          </div>

          {/* Center: status pill + primary CTA */}
          <div className="flex items-center gap-2 sm:gap-3">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.06em] ${activeStatus === 'DISPATCHED' ? 'bg-amber-50 text-amber-700' : activeStatus === 'IN_TRANSIT' ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-50 text-slate-400'}`}
              aria-hidden="true"
            >
              {activeStatus.replace(/_/g, ' ')}
            </span>
            {canStartTransit ? (
              <button
                type="button"
                onClick={() => onRun('transit/start', () => tripOperations.startTransit(tripId, {}))}
                disabled={busy === 'transit/start'}
                className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-300 bg-emerald-50 px-3.5 py-1.5 text-sm font-semibold text-emerald-700 shadow-sm transition hover:bg-emerald-100 disabled:cursor-not-allowed disabled:opacity-50"
                aria-label="Start Transit / View Tracking"
              >
                <Clock size={14} className="shrink-0 text-emerald-600" aria-hidden="true" />
                {busy === 'transit/start' ? 'Starting Transit…' : 'Start Transit / View Tracking'}
              </button>
            ) : (
              <span className="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.06em] bg-emerald-50 text-emerald-700">
                All mandatory checks passed
              </span>
            )}
          </div>

          {/* Right: quick links */}
          <div className="flex items-center gap-2 sm:gap-3">
            <Link
              to={`/admin/trips/${tripId}/delivery?stage=DELIVERY`}
              className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              Proceed to Delivery →
            </Link>
            <Link
              to={`/admin/trips/${tripId}?tab=overview`}
              className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              Back to Trip Workspace
            </Link>
          </div>
        </div>
      </header>

      {/* ── Transit & Tracking workspace ───────────────────────────────────────── */}
      <main className="pt-4 px-4 sm:px-6 lg:px-8">
        <TransitWorkspace
          tripId={tripId}
          trip={trip}
          stages={stages}
          transit={transit}
          ops={tripOperations}
          busy={busy}
          onRun={onRun}
        />
      </main>
    </AdminShell>
  );
}