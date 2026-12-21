/**
 * AdminTripProcess.jsx
 * ---------------------------------------------------------------------------
 * THE PROCESS ROUTER PAGE. One Trip, addressed by TWO segments.
 *
 *   /admin/trips/:tripId            → the Trip OVERVIEW (AdminTripWorkspace)
 *   /admin/trips/:tripId/vehicle    → Vehicle Workspace
 *   /admin/trips/:tripId/loading    → Loading Workspace
 *   /admin/trips/:tripId/dispatch   → Dispatch Workspace
 *   /admin/trips/:tripId/transit    → dedicated Transit tab in the central workspace
 *   /admin/trips/:tripId/delivery   → redirects to the central workspace Delivery view
 *   /admin/trips/:tripId/pod        → redirects to the central workspace POD tab
 *   /admin/trips/:tripId/completed  → redirects to the central workspace POD tab
 *
 * WHY THIS PAGE EXISTS
 *   The process stepper used to write `?tab=loading` into the URL while
 *   `AdminTripWorkspace` never read it — so every stage rendered the identical
 *   overview. Changing the URL alone was never going to fix that; the URL has to
 *   select a DIFFERENT COMPONENT. That is what this file is: it reads the
 *   process segment and renders that process's workspace, sharing ONE data load
 *   and ONE trip id across all of them.
 *
 * IT DUPLICATES NOTHING
 *   Every fact comes from the endpoints that already existed. Every action calls
 *   the existing operational endpoints. No new trip, no new API, and no second
 *   financial model: the money shown is the canonical hire read back.
 */

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { AlertTriangle } from 'lucide-react';

// Both the trip reads and the operational ACTIONS live on `adminAPI`, which is
// where they already were; `tripOperations` is the named group added for the
// process workspaces so each one calls an obvious function, not a hand-written URL.
import { adminAPI } from '../services/api';

const { tripOperations } = adminAPI;
import { vehicleHireAPI } from '../services/vehicleHireAPI';
import { adminEnquiryAPI } from '../services/enquiryAPI';
import AdminShell from '../components/admin-premium/layout/AdminShell';
import { LoadingSkeleton } from '../components/admin-premium/ui/LoadingSkeleton';
import TripProcessShell from '../components/admin-premium/trips/process/TripProcessShell';
import LoadingWorkspace from '../components/admin-premium/trips/process/LoadingWorkspace';
import DispatchWorkspace from '../components/admin-premium/trips/process/DispatchWorkspace';
import VehicleWorkspace from '../components/admin-premium/trips/process/VehicleWorkspace';
import { LOADING_AND_DISPATCH_ONLY, isKnownProcess, normalizeProcess } from '../components/admin-premium/trips/process/tripProcessModel';

const NAV_ITEMS = [
  { key: 'bookings', label: 'Bookings', icon: '⟐', path: '/admin/bookings' },
  { key: 'clients', label: 'Clients', icon: '☍', path: '/admin/clients' },
  { key: 'owners', label: 'Transport Owners', icon: '⧉', path: '/admin/owners' },
  { key: 'financials', label: 'Financials', icon: '◷', path: '/admin/financials' },
];

export default function AdminTripProcess() {
  const { tripId, process } = useParams();
  const navigate = useNavigate();
  const key = normalizeProcess(process);

  const [trip, setTrip] = useState(null);
  const [workflow, setWorkflow] = useState(null);
  const [documents, setDocuments] = useState([]);
  const [timeline, setTimeline] = useState([]);
  const [readiness, setReadiness] = useState(null);
  // Phase 9 — the Dispatch workspace is served by its own endpoint. It is a
  // separate state, not merged into `trip`, because it carries facts the plain
  // trip row does not have (blockers, the e-way bill, the LR/GR record).
  const [dispatchWorkspace, setDispatchWorkspace] = useState(null);
  const [dispatchError, setDispatchError] = useState(null);
  // The Loading workspace payload (header, shipment, vehicle, driver, loading
  // facts and the real document checklist) from GET /trips/:id/loading. Kept
  // separate from the trip row exactly like the dispatch workspace.
  const [loadingWorkspace, setLoadingWorkspace] = useState(null);
  const [loadingWorkspaceError, setLoadingWorkspaceError] = useState(null);
  // The Vehicle stage reads the SAME canonical assignment the hire workspace
  // writes, through TripVehicleAssignmentService — so the stage summary and the
  // form can never disagree about who is engaged.
  const [vehicleAssignment, setVehicleAssignment] = useState(null);
  // §13 — the resolved customer name for the header.
  //
  // A trip raised from an enquiry carries `enquiry_id` but no `client_id`,
  // `user_id` or `booking_id`, so the trip row alone renders "Customer: —" for a
  // consignment that DOES have a named customer. The name lives on the enquiry.
  //
  // This is resolved from the EXISTING admin enquiry endpoint, and only when the
  // trip cannot answer for itself — an ordinary trip never pays for the extra
  // read. The field is not hidden and the trip is not rewritten: the trip keeps
  // its own relation, and the display simply stops missing the real name.
  const [customerName, setCustomerName] = useState(null);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [actionError, setActionError] = useState(null);
  const [busy, setBusy] = useState(null);

  /** ONE load for the whole page. Every process sees the same trip. */
  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [tripRes, workflowRes, docsRes, timelineRes] = await Promise.all([
        adminAPI.getTrip(tripId),
        adminAPI.getTripWorkflow(tripId).catch(() => null),
        tripOperations.getDocuments(tripId).catch(() => null),
        tripOperations.getTimeline(tripId).catch(() => null),
      ]);

      const loadedTrip = tripRes?.data?.data || tripRes?.data || null;
      setTrip(loadedTrip);
      // `GET /trips/:id/workflow` returns the stage projection nested under
      // `stage`, while older callers read `workflow.stages` directly. Normalise
      // once so the 10-stage cycle always reads the server's rail.
      const workflowPayload = workflowRes?.data?.data || null;
      setWorkflow(
        workflowPayload?.stages
          ? workflowPayload
          : (workflowPayload?.stage || workflowPayload),
      );
      // GET /trips/:id/documents → { success, data: checklist.items, checklist }
      const docsPayload = docsRes?.data || null;
      const docsList = Array.isArray(docsPayload?.data)
        ? docsPayload.data
        : Array.isArray(docsPayload?.checklist?.items)
          ? docsPayload.checklist.items
          : Array.isArray(docsPayload?.documents)
            ? docsPayload.documents
            : [];
      setDocuments(docsList);
      setTimeline(timelineRes?.data?.data || timelineRes?.data || []);

      // §13 — resolve the customer name. The trip row answers for itself when it
      // carries a client / user / booking relation; otherwise the name is on the
      // enquiry it was raised from, and that is read through the existing admin
      // enquiry endpoint. A failure here leaves the header as "—", which is the
      // honest state; it must never be swallowed into a wrong name.
      const inlineName =
        loadedTrip?.booking?.customer_name || loadedTrip?.customer_name || null;
      if (inlineName) {
        setCustomerName(inlineName);
      } else if (loadedTrip?.enquiry_id) {
        const enq = await adminEnquiryAPI
          .get(loadedTrip.enquiry_id)
          .then((r) => r?.data?.data || r?.data || null)
          .catch(() => null);
        setCustomerName(
          enq?.customer_name
            || [enq?.customer_first_name, enq?.customer_last_name].filter(Boolean).join(' ')
            || null
        );
      } else {
        setCustomerName(null);
      }

      // Process-specific reads, fetched only for the process on screen.
      if (key === 'loading') {
        try {
          const r = await tripOperations.getLoadingWorkspace(tripId);
          setLoadingWorkspace(r?.data?.data || null);
          setLoadingWorkspaceError(null);
        } catch (err) {
          setLoadingWorkspace(null);
          setLoadingWorkspaceError(
            err?.response?.data?.message || 'The loading workspace could not be loaded.',
          );
        }
      } else {
        setLoadingWorkspace(null);
        setLoadingWorkspaceError(null);
      }

      if (key === 'dispatch') {
        // ONE call returns the whole workspace. A failure is NOT swallowed into
        // an empty object: the screen must be able to say it could not verify
        // readiness, which is a different statement from "not ready".
        try {
          const r = await tripOperations.getDispatchWorkspace(tripId);
          setDispatchWorkspace(r?.data?.data || null);
          setDispatchError(null);
        } catch (err) {
          setDispatchWorkspace(null);
          setDispatchError(err?.response?.data?.message || 'The dispatch workspace could not be loaded.');
        }
        const ready = await tripOperations.getDispatchReadiness(tripId).catch(() => null);
        // GET /dispatch/readiness → { success, data: { ready, checks, ... } }.
        // Axios wraps that in `response.data`, so unwrap both layers; reading
        // only `ready.data` left the page holding the envelope (`ready.ready`
        // undefined) and rendered a false "BLOCKED · 0 pending".
        setReadiness(ready?.data?.data || ready?.data || null);
      } else {
        setDispatchWorkspace(null);
        setDispatchError(null);
        setReadiness(null);
      }

      if (key === 'vehicle') {
        const r = await vehicleHireAPI.getAssignment(tripId).catch(() => null);
        setVehicleAssignment(r?.data?.data || null);
      } else {
        setVehicleAssignment(null);
      }

    } catch (err) {
      setError(err?.response?.data?.message || 'Trip not found.');
    } finally {
      setLoading(false);
    }
  }, [tripId, key]);

  useEffect(() => {
    load();
  }, [load]);

  /**
   * Run an operational action, then RE-READ everything.
   *
   * §16 — the movement-history event is written by the SERVER as part of the
   * same request that changes the status, so the operator never records it and
   * it can never drift from the status it describes.
   *
   * Returns TRUE on success and FALSE on refusal, so a workspace can decide
   * whether to close a confirmation modal. A refused action must not close the
   * modal, because the operator has not finished what they were trying to do.
   */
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
        // The blockers come back with the refusal, so the aside can list exactly
        // what is still missing instead of a bare error sentence.
        const blockers = err?.response?.data?.blockers;
        if (Array.isArray(blockers) && blockers.length) {
          setActionError(
            `${err.response.data.message} (${blockers.map((b) => b.label || b.message || b.code).join(', ')})`,
          );
        }
        return false;
      } finally {
        setBusy(null);
      }
    },
    [load],
  );

  const stages = useMemo(() => workflow?.stages || [], [workflow]);

  /**
   * Deduplicate movement-history entries on render. The backend timeline is
   * append-only, but retries or overlapping writes can surface the same event
   * twice (same row id, or the same eventType + timestamp + description).
   * Identity is the unique event id when present; otherwise the composite.
   */
  const dedupeHistory = useCallback((entries) => {
    const list = Array.isArray(entries) ? entries : [];
    const seenIds = new Set();
    const seenComposite = new Set();
    const out = [];
    for (const e of list) {
      const eventId = e?.timeline_id ?? e?.event_id ?? e?.id ?? null;
      const composite = [
        e?.event_type ?? e?.eventType ?? e?.type ?? '',
        e?.created_at ?? e?.occurred_at ?? e?.timestamp ?? '',
        e?.description ?? e?.notes ?? '',
      ].join('|');
      if (eventId !== null && seenIds.has(eventId)) continue;
      if (seenComposite.has(composite)) continue;
      if (eventId !== null) seenIds.add(eventId);
      seenComposite.add(composite);
      out.push(e);
    }
    return out;
  }, []);

  /**
   * Which movement history the aside shows.
   *
   * Dispatch carries its own inside its workspace payload, where "what happened
   * to this load?" is genuinely the question being asked, and its entries carry
   * the richer metadata (vehicle, driver, LR number, who recorded it).
   * Everything else uses the plain trip timeline.
   */
  const asideHistory = useMemo(() => {
    if (key === 'dispatch' && Array.isArray(dispatchWorkspace?.movement_history)) {
      return dedupeHistory(dispatchWorkspace.movement_history);
    }
    return dedupeHistory(timeline);
  }, [key, dispatchWorkspace, timeline, dedupeHistory]);

  /* ══ downstream phases live in the central Trip Detail Workspace ═══════
   *
   * Transit, Delivery, POD and Completion are phases of the central
   * workspace at /admin/trips/:tripId (its Transit and POD tabs), not
   * separate process pages. This page is the L/D/V boundary only, so a
   * request for one of those phases is redirected to the workspace tab
   * that owns it — never rendered here, never a blank screen, and the
   * process rail's links to those segments keep working.
   */
  const phaseTarget =
    {
      transit: { tab: 'transit', stage: 'TRANSIT' },
      delivery: { tab: 'delivery', stage: 'DELIVERY' },
      pod: { tab: 'pod', stage: 'POD' },
      completed: { tab: 'pod', stage: 'COMPLETED' },
    }[key];
  useEffect(() => {
    if (phaseTarget) {
      navigate(
        `/admin/trips/${tripId}?tab=${phaseTarget.tab}&stage=${phaseTarget.stage}`,
        { replace: true },
      );
    }
  }, [phaseTarget?.tab, phaseTarget?.stage, tripId, navigate]);
  if (phaseTarget) return null;

  /* ══ §25 — an unknown process is an error, never a silent redirect ═══════ */
  if (!isKnownProcess(key) || !LOADING_AND_DISPATCH_ONLY.has(key)) {
    return (
      <AdminShell navItems={NAV_ITEMS} activeKey="bookings" onNav={() => navigate('/admin/bookings')}>
        <div className="rounded-xl border border-amber-300 bg-amber-50 p-6">
          <p className="text-[15px] font-bold text-amber-800">Unknown process</p>
          <p className="mt-1 text-[13px] text-amber-900">
            “{process}” is not a trip process. The trip itself is still available.
          </p>
          <Link
            to={`/admin/trips/${tripId}`}
            className="mt-3 inline-flex rounded-lg bg-amber-600 px-3.5 py-2 text-[12.5px] font-semibold text-white"
          >
            Back to Trip
          </Link>
        </div>
      </AdminShell>
    );
  }

  if (loading) {
    return (
      <AdminShell navItems={NAV_ITEMS} activeKey="bookings" onNav={() => navigate('/admin/bookings')}>
        <LoadingSkeleton />
      </AdminShell>
    );
  }

  if (error || !trip) {
    return (
      <AdminShell navItems={NAV_ITEMS} activeKey="bookings" onNav={() => navigate('/admin/bookings')}>
        <div className="rounded-xl border border-red-200 bg-red-50 p-6">
          <p className="flex items-center gap-2 text-[15px] font-bold text-red-800">
            <AlertTriangle size={16} aria-hidden="true" /> Trip not found
          </p>
          <p className="mt-1 text-[13px] text-red-900">{error || `No trip with id ${tripId}.`}</p>
          <Link
            to="/admin/bookings"
            className="mt-3 inline-flex rounded-lg border border-border bg-white px-3.5 py-2 text-[12.5px] font-semibold text-text"
          >
            Back to Bookings
          </Link>
        </div>
      </AdminShell>
    );
  }

  // §23 — the selected process decides which component renders.
  const workspace = {
    // THE VEHICLE STAGE.
    //
    // This is the trip's operational Vehicle workspace, NOT a read-only summary.
    // It renders the SAME `VehicleHireWorkspace` the standalone `/vehicle-hire`
    // route renders, so `/admin/trips/:id/vehicle` is where a vehicle is actually
    // engaged — which is what the Vehicle step in the process rail points at.
    //
    // `ops` / `onRun` / `busy` are handed over so that, once a vehicle is hired,
    // the next workflow action ("SEND TO LOADING") can call the EXISTING loading
    // endpoint through this page's own runner — same one load, same error
    // handling, same movement-history event written server-side.
    vehicle: () => (
      <VehicleWorkspace
        trip={trip}
        hire={vehicleAssignment}
        hireStatus={vehicleAssignment?.hire_status || trip?.status || 'WAITING_FOR_VEHICLE'}
        ops={tripOperations}
        onRun={onRun}
        busy={busy}
      />
    ),
    loading: () => (
      <LoadingWorkspace
        tripId={tripId}
        trip={trip}
        workspace={loadingWorkspace}
        workspaceError={loadingWorkspaceError}
        stages={stages}
        ops={tripOperations}
        documents={documents}
        timeline={timeline}
        busy={busy}
        onRun={onRun}
        actionError={actionError}
        onRefresh={load}
      />
    ),
    dispatch: () => (
      <DispatchWorkspace
        tripId={tripId}
        trip={trip}
        stages={stages}
        ops={tripOperations}
        workspace={dispatchWorkspace}
        workspaceError={dispatchError}
        readiness={readiness}
        documents={documents}
        timeline={timeline}
        customerName={customerName}
        actionError={actionError}
        busy={busy}
        onRun={onRun}
        onRefresh={load}
      />
    ),
  }[key];

  // Loading and Dispatch are full-width operational workspaces: each carries
  // its own 10-stage cycle, navy hero, readiness sidebar and sticky action bar.
  // Wrapping either in the generic process shell would add a second, competing
  // rail and duplicate Movement History panel, so both render edge-to-edge.
  if (key === 'loading' || key === 'dispatch') {
    return (
      <AdminShell
        navItems={NAV_ITEMS}
        activeKey="bookings"
        onNav={() => navigate('/admin/bookings')}
        fullBleed
      >
        {workspace()}
      </AdminShell>
    );
  }

  return (
    <AdminShell navItems={NAV_ITEMS} activeKey="bookings" onNav={() => navigate('/admin/bookings')}>
      <TripProcessShell
        tripId={tripId}
        trip={trip}
        stages={stages}
        process={key}
        workflow={workflow}
        customerName={customerName}
        aside={
          <>
            {actionError ? (
              <section className="rounded-xl border border-red-200 bg-red-50 p-3">
                <p className="text-[12.5px] font-semibold text-red-800">{actionError}</p>
              </section>
            ) : null}
             {/*
              §16 — MOVEMENT HISTORY on every process, not just at the end.
              These rows are written by the SERVER inside the same request that
              changes a status, so this list can never drift from the status it
              describes, and it is read-only here.

              The Dispatch workspace carries its OWN movement history inside its
              payload, where the question "what happened to this load?" is
              genuinely being asked. The plain deduplicated trip timeline is
              used everywhere else.
              */}
            <section className="rounded-lg border border-border bg-white p-3.5">
              <p className="text-[10.5px] font-bold uppercase tracking-[0.14em] text-muted">
                Movement History
              </p>
              {asideHistory.length === 0 ? (
                <p className="mt-2 text-[12px] text-muted">
                  No movement recorded yet.
                </p>
              ) : (
                <ol className="mt-2 space-y-1.5">
                  {asideHistory.slice(0, 14).map((e, i) => (
                    <li key={e.timeline_id || e.id || e.event_id || i} className="flex gap-2 text-[12px]">
                      <span className="mt-1 h-1 w-1 shrink-0 rounded-full bg-amber-600" />
                      <div className="min-w-0">
                        <p className="font-semibold text-text">
                          {e.description || e.notes || e.event_type || e.status}
                        </p>
                        {e.status && e.description ? (
                          <p className="text-[11px] text-muted">{e.status}</p>
                        ) : null}
                        {e.created_at || e.occurred_at ? (
                          <p className="text-[11px] text-muted">
                            {new Date(e.created_at || e.occurred_at).toLocaleString()}
                          </p>
                        ) : null}
                      </div>
                    </li>
                  ))}
                </ol>
              )}
            </section>
          </>
        }
      >
        {workspace ? workspace() : null}
      </TripProcessShell>
    </AdminShell>
  );
}