/**
 * LoadingWorkspace.jsx — the LOADING stage, rebuilt as a focused operational
 * workspace.
 * ============================================================================
 *
 * STRICT LOADING SCOPE — FOUR REAL MILESTONES, ONE AUTHORITATIVE STATUS
 *   Trip.status is the single source of truth (TripStateMachine):
 *
 *     ASSIGNED ──[send]──► TO_LOADING_POINT ──[arrive]──► AT_LOADING_POINT
 *                                                              │
 *                                                  [Start Loading: facts]
 *                                                              │
 *                                                              ▼
 *                                                      [Complete Loading]
 *                                                              │
 *                                                              ▼
 *                                                           LOADED
 *
 *   The four loading milestones shown here are ONLY:
 *     Sent → Arrived → Started → Completed
 *   Dispatch is not part of this checklist. Once loading completes the
 *   workspace offers `Proceed to Dispatch →` to /admin/trips/:id/dispatch.
 *
 * REAL ENDPOINTS ONLY
 *   Reads come from the parent's GET /api/trips/:id/loading payload (plus the
 *   trip row, timeline and document checklist already loaded by the process
 *   page). The only mutations this component can make are:
 *     POST /api/trips/:id/loading/send
 *     POST /api/trips/:id/loading/arrive
 *     POST /api/trips/:id/loading/facts      (Start Loading + Save Facts)
 *     POST /api/trips/:id/loading/complete
 *   No fabricated data, no local status model, no alternate endpoints.
 *
 * EMBEDDED COMPATIBILITY
 *   TripDetailWorkspace's Loading tab mounts this with only
 *   { tripId, trip, ops, busy, onRun, documents, stages, timeline }. The
 *   read model below falls back to those real props when `workspace` is not
 *   supplied, so there is still exactly one screen and one behaviour.
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  Check,
  CheckCircle2,
  ChevronRight,
  Clock,
  FileCheck2,
  FileText,
  History as HistoryIcon,
  IdCard,
  Info,
  Loader2,
  Lock,
  MapPin,
  Mic,
  MicOff,
  Navigation,
  PackageCheck,
  Phone,
  PlayCircle,
  RefreshCw,
  Route as RouteIcon,
  Save,
  Send,
  ShieldCheck,
  Truck,
  X,
} from 'lucide-react';

import { ConfirmModal, ConfirmRow, Notice, cx, fmtDate } from './dispatchAtoms';
import { lifecycleStageTooltip, resolveLifecycleStages } from './tripProcessModel';
import StagePreviewBanner from './StagePreviewBanner';

/* ──────────────────────────────────────────────────────────────────────────
   CONSTANTS & PURE HELPERS
   ────────────────────────────────────────────────────────────────────────── */

const LOADED_OR_BEYOND = Object.freeze([
  'LOADED',
  'DISPATCHED',
  'IN_TRANSIT',
  'DELIVERED',
  'COMPLETED',
]);

const BADGE_TONES = Object.freeze({
  waiting: 'border-slate-200 bg-slate-100 text-slate-600',
  ready: 'border-amber-200 bg-amber-50 text-amber-800',
  active: 'border-[#C7D2FE] bg-[#EEF2FF] text-[#3730A3]',
  done: 'border-emerald-200 bg-emerald-50 text-emerald-800',
  danger: 'border-rose-200 bg-rose-50 text-rose-700',
});

const BADGE_DOTS = Object.freeze({
  waiting: 'bg-slate-400',
  ready: 'bg-amber-500',
  active: 'bg-[#6366F1]',
  done: 'bg-emerald-500',
  danger: 'bg-rose-500',
});

function statusAccent(status) {
  if (LOADED_OR_BEYOND.includes(status)) {
    return { dot: 'bg-emerald-400', text: 'text-emerald-200' };
  }
  if (status === 'CANCELLED') {
    return { dot: 'bg-rose-400', text: 'text-rose-200' };
  }
  if (['TO_LOADING_POINT', 'AT_LOADING_POINT'].includes(status)) {
    return { dot: 'bg-amber-400', text: 'text-amber-200' };
  }
  return { dot: 'bg-[#818CF8]', text: 'text-indigo-200' };
}

function extractChecklistItems(input) {
  if (!input) return [];
  if (Array.isArray(input)) return input;
  if (Array.isArray(input.items)) return input.items;
  if (Array.isArray(input.data)) return input.data;
  return [];
}

function itemType(item) {
  return String(item?.document_type || item?.type || '').toUpperCase();
}

function itemStatus(item) {
  return String(
    item?.document_status || item?.document?.document_status || item?.status || '',
  ).toUpperCase();
}

function itemPresent(item) {
  if (!item) return false;
  const status = itemStatus(item);
  return Boolean(
    item.is_present === true
    || item.document
    || item.reference_number
    || item.file_url
    || ['PRESENT', 'VERIFIED'].includes(status),
  );
}

function itemReference(item) {
  return item?.document?.reference_number || item?.reference_number || null;
}

function itemVerified(item) {
  const status = itemStatus(item);
  return status === 'VERIFIED' || Boolean(item?.document?.is_verified);
}

/** Deduplicate movement history by unique event id or composite identity. */
function dedupeMovementHistory(entries) {
  const list = Array.isArray(entries) ? entries : [];
  const seenIds = new Set();
  const seenComposite = new Set();
  const out = [];
  for (const e of list) {
    if (!e) continue;
    const eventId = e.timeline_id ?? e.event_id ?? e.id ?? null;
    const composite = [
      e.eventType ?? e.event_type ?? e.type ?? '',
      e.timestamp ?? e.created_at ?? e.occurred_at ?? '',
      e.description ?? e.notes ?? '',
    ].join('|');
    if (eventId !== null && seenIds.has(eventId)) continue;
    if (seenComposite.has(composite)) continue;
    if (eventId !== null) seenIds.add(eventId);
    seenComposite.add(composite);
    out.push(e);
  }
  return out;
}

function historyDot(event) {
  const text = [
    event?.eventType || event?.event_type || '',
    event?.status || '',
    event?.description || '',
  ].join(' ').toLowerCase();
  if (/cancel|reject|fail|incident/.test(text)) return 'bg-rose-500';
  if (/payment|expense|invoice|commission/.test(text)) return 'bg-amber-500';
  if (/loading/.test(text)) return 'bg-[#4F46E5]';
  if (/dispatch|deliver|pod|complete/.test(text)) return 'bg-emerald-500';
  if (/created|confirm|assign|hire/.test(text)) return 'bg-sky-500';
  return 'bg-slate-400';
}

function historyEventLabel(event) {
  const raw = event?.eventType || event?.event_type || event?.type || 'activity';
  return String(raw).replace(/_/g, ' ');
}

/* ──────────────────────────────────────────────────────────────────────────
   UNIFIED 10-STAGE CYCLE
   ────────────────────────────────────────────────────────────────────────── */

function StageCycle({ stages, status, loadingComplete, tripId, trip }) {
  // ONE shared status→stage mapping drives both this bar and OrderLifecycle.
  // DISPATCHED → Dispatch done + Transit active/ready, whichever timeline is
  // rendered. Every stage is a real link; state is visual only.
  const lifecycle = useMemo(
    () => resolveLifecycleStages({
      status,
      stages,
      tripId: tripId ?? trip?.trip_id ?? trip?.id ?? null,
      trip,
      loadingComplete,
    }),
    [status, stages, tripId, trip, loadingComplete],
  );
  const nodes = lifecycle.stages;
  const ownStage = nodes.find((node) => node.key === 'LOADING') || null;

  return (
    <>
    <StagePreviewBanner
      stage={ownStage}
      label={ownStage?.label || 'Loading'}
      requirement={ownStage?.requirement}
      className="mb-3"
    />
    <nav
      aria-label="Trip lifecycle"
      className="rounded-2xl border border-slate-200/80 bg-white/95 px-4 py-4 shadow-[0_8px_24px_-18px_rgba(15,23,42,0.45)] backdrop-blur"
    >
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <p className="text-[10.5px] font-bold uppercase tracking-[0.18em] text-slate-500">
          Trip Lifecycle
        </p>
        <p className="text-[11px] font-medium text-slate-400">
          10 stages · Loading workspace
        </p>
      </div>

      <div className="overflow-x-auto pb-1 py-2.5 px-1 -my-2.5">
        <ol className="flex min-w-max items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-2">
          {nodes.map((node, idx) => {
            const isActive = node.state === 'current';
            const isDone = node.state === 'done';
            const isAvailable = node.state === 'available';
            const isBlocked = node.state === 'blocked';
            const isSkipped = node.state === 'skipped';
            const isUnavailable = node.state === 'unavailable';

            const base = 'group relative inline-flex items-center gap-1.5 rounded-full px-2.5 py-2 text-[11.5px] font-semibold transition-colors duration-150 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#6366F1]/50';
            const tone = isActive
              ? 'border-2 border-indigo-600 bg-indigo-50/80 text-indigo-700 shadow-xs rounded-full'
              : isDone
                ? 'text-emerald-700 hover:bg-emerald-50'
                : isAvailable
                  ? 'bg-amber-50/60 text-amber-800 ring-1 ring-amber-200 hover:bg-amber-50'
                  : isBlocked
                    ? 'bg-rose-50 text-rose-700 ring-1 ring-rose-200 hover:bg-rose-100'
                    : isSkipped
                      ? 'bg-amber-50 text-amber-700 ring-1 ring-amber-200 hover:bg-amber-100'
                      : isUnavailable
                        ? 'text-slate-400 hover:bg-slate-50'
                        : 'text-slate-400 hover:bg-slate-50';

            const circle = cx(
              'flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[10px] font-bold',
              isActive
                ? (loadingComplete && node.key === 'LOADING' ? 'bg-emerald-500 text-white' : 'bg-[#4F46E5] text-white')
                : isDone
                  ? 'bg-emerald-100 text-emerald-700'
                  : isAvailable
                    ? 'bg-amber-100 text-amber-700'
                    : isBlocked
                      ? 'bg-rose-100 text-rose-700'
                      : isSkipped
                        ? 'bg-amber-100 text-amber-700'
                        : 'bg-slate-100 text-slate-400',
            );

            return (
              <li key={node.key} className="flex items-center gap-1">
                <Link
                  to={node.href}
                  data-stage-key={node.key}
                  data-state={node.state}
                  aria-current={isActive ? 'step' : undefined}
                  aria-label={`Open ${node.label} stage`}
                  title={lifecycleStageTooltip(node)}
                  className={cx(base, tone)}
                >
                  <span
                    role="tooltip"
                    className="pointer-events-none absolute bottom-full left-1/2 z-30 mb-1 hidden w-max max-w-[220px] -translate-x-1/2 whitespace-pre-line rounded-md bg-slate-900 px-2 py-1 text-center text-[10.5px] font-medium leading-snug text-white shadow-lg group-hover:block group-focus-visible:block"
                  >
                    {lifecycleStageTooltip(node)}
                  </span>
                  <span className={circle} aria-hidden="true">
                    {isActive
                      ? (loadingComplete && node.key === 'LOADING' ? <Check size={11} strokeWidth={3} /> : <span>{idx + 1}</span>)
                      : isDone
                        ? <Check size={11} strokeWidth={3} />
                        : isAvailable || isBlocked || isSkipped
                          ? <span>{idx + 1}</span>
                          : <Lock size={9} />}
                  </span>
                  <span className="whitespace-nowrap">{node.label}</span>
                </Link>
                {idx < nodes.length - 1 ? (
                  <ChevronRight size={14} className="shrink-0 text-slate-300" aria-hidden="true" />
                ) : null}
              </li>
            );
          })}
        </ol>
      </div>
    </nav>
    </>
  );
}

/* ──────────────────────────────────────────────────────────────────────────
   EXECUTIVE TRIP / ROUTE HERO
   ────────────────────────────────────────────────────────────────────────── */

function TripRouteHero({
  tripId,
  tripNumber,
  orderNo,
  status,
  customerName,
  pickup,
  pickupCity,
  drop,
  dropCity,
  distanceKm,
  vehicleNo,
  vehicleType,
}) {
  const accent = statusAccent(status);
  const distanceValid = distanceKm !== null && distanceKm !== undefined
    && Number.isFinite(Number(distanceKm));
  const statusLabel = String(status || '—').replace(/_/g, ' ');

  return (
    <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-slate-900 via-[#0F172A] to-indigo-950 p-5 text-white shadow-[0_28px_65px_-28px_rgba(15,23,42,0.8)] ring-1 ring-white/10 sm:p-7">
      <div
        className="pointer-events-none absolute -right-24 -top-28 h-72 w-72 rounded-full bg-[#6366F1]/25 blur-3xl"
        aria-hidden="true"
      />
      <div
        className="pointer-events-none absolute -bottom-32 left-1/3 h-72 w-72 rounded-full bg-amber-400/10 blur-3xl"
        aria-hidden="true"
      />
      <div
        className="pointer-events-none absolute inset-0 opacity-[0.05]"
        style={{
          backgroundImage:
            'linear-gradient(to right, #fff 1px, transparent 1px), linear-gradient(to bottom, #fff 1px, transparent 1px)',
          backgroundSize: '44px 44px',
        }}
        aria-hidden="true"
      />

      <div className="relative">
        {/* Top bar: back link + executive reference pills */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link
            to={`/admin/trips/${tripId}`}
            className="inline-flex items-center gap-1.5 rounded-lg px-1 py-0.5 text-[12px] font-semibold text-slate-300 transition hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-white/40"
          >
            <ArrowLeft size={14} aria-hidden="true" />
            Back to Trip
          </Link>

          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/[0.06] px-3 py-1.5 font-mono text-[10.5px] font-semibold tracking-[0.1em] text-slate-200 backdrop-blur">
              <span className="text-white/45">ORDER #</span>{orderNo || '—'}
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/[0.06] px-3 py-1.5 font-mono text-[10.5px] font-semibold tracking-[0.1em] text-slate-200 backdrop-blur">
              <span className="text-white/45">TRIP #</span>{tripNumber || '—'}
            </span>
            <span className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/[0.08] px-3 py-1.5 text-[10.5px] font-bold tracking-[0.1em] text-slate-200 backdrop-blur">
              <span className="text-white/45">CURRENT STATUS</span>
              <span className="relative flex h-2 w-2" aria-hidden="true">
                <span className={cx('absolute inline-flex h-full w-full animate-ping rounded-full opacity-70', accent.dot)} />
                <span className={cx('relative inline-flex h-2 w-2 rounded-full', accent.dot)} />
              </span>
              <span className={accent.text}>{statusLabel}</span>
            </span>
          </div>
        </div>

        {customerName ? (
          <p className="mt-5 text-[10.5px] font-bold uppercase tracking-[0.22em] text-indigo-200/70">
            Consignment for <span className="ml-1 text-[12px] tracking-[0.06em] text-white/90">{customerName}</span>
          </p>
        ) : null}

        {/* Full-width route track */}
        <div className="mt-5 grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(210px,0.85fr)_minmax(0,1fr)] lg:items-center">
          <div className="min-w-0">
            <p className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.18em] text-indigo-200/80">
              <MapPin size={12} aria-hidden="true" />
              LOADING / PICKUP LOCATION
            </p>
            <p className="mt-2 break-words text-[18px] font-bold leading-snug text-white sm:text-[20px]">
              {pickup || 'Pickup location not recorded'}
            </p>
            {pickupCity ? (
              <p className="mt-1 text-[12.5px] text-slate-300">{pickupCity}</p>
            ) : null}
          </div>

          <div className="flex flex-col items-center gap-2.5">
            <div className="flex w-full items-center gap-2" aria-hidden="true">
              <span className="h-px flex-1 border-t border-dashed border-white/25" />
              <span className="h-1.5 w-1.5 rounded-full bg-white/40" />
              <span className="h-px flex-1 border-t border-dashed border-white/25" />
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2">
              {distanceValid ? (
                <span className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/[0.07] px-2.5 py-1.5 font-mono text-[11px] font-semibold text-slate-100 backdrop-blur">
                  <RouteIcon size={12} className="text-indigo-200" aria-hidden="true" />
                  {Number(distanceKm).toLocaleString('en-IN')} km
                </span>
              ) : null}
              {vehicleNo ? (
                <span className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/[0.07] px-2.5 py-1.5 font-mono text-[11px] font-semibold text-slate-100 backdrop-blur">
                  <Truck size={12} className="text-amber-200" aria-hidden="true" />
                  {vehicleNo}
                  {vehicleType ? <span className="font-sans font-medium text-white/55">· {vehicleType}</span> : null}
                </span>
              ) : null}
              {!distanceValid && !vehicleNo ? (
                <span className="text-[11px] text-slate-400">Route details pending</span>
              ) : null}
            </div>
          </div>

          <div className="min-w-0 lg:text-right">
            <p className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.18em] text-indigo-200/80 lg:justify-end">
              <MapPin size={12} aria-hidden="true" />
              DROP LOCATION
            </p>
            <p className="mt-2 break-words text-[18px] font-bold leading-snug text-white sm:text-[20px]">
              {drop || 'Drop location not recorded'}
            </p>
            {dropCity ? (
              <p className="mt-1 text-[12.5px] text-slate-300">{dropCity}</p>
            ) : null}
          </div>
        </div>
      </div>
    </section>
  );
}

/* ──────────────────────────────────────────────────────────────────────────
   MOVEMENT HISTORY — sticky sidebar, deduplicated, server-written
   ────────────────────────────────────────────────────────────────────────── */

function MovementHistoryPanel({ timeline }) {
  const history = useMemo(
    () => dedupeMovementHistory(timeline),
    [timeline],
  );

  return (
    <aside className="sticky top-24 space-y-4" aria-label="Movement history">
      <section className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-[0_18px_45px_-32px_rgba(15,23,42,0.55)] ring-1 ring-slate-900/[0.02]">
        <div className="flex items-center justify-between gap-3 border-b border-slate-100 bg-slate-50/70 px-4 py-3.5">
          <div className="flex items-center gap-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#0F172A] text-white">
              <HistoryIcon size={15} aria-hidden="true" />
            </span>
            <div>
              <h2 className="text-[13px] font-bold text-slate-900">Movement History</h2>
              <p className="text-[10.5px] text-slate-500">Append-only server log</p>
            </div>
          </div>
          <span className="rounded-full border border-slate-200 bg-white px-2 py-0.5 font-mono text-[10.5px] font-bold text-slate-600">
            {history.length}
          </span>
        </div>

        <div className="max-h-[calc(100vh-11.5rem)] overflow-y-auto px-4 py-4">
          {history.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 bg-slate-50/60 px-3 py-8 text-center">
              <HistoryIcon size={18} className="text-slate-300" aria-hidden="true" />
              <p className="mt-2 text-[12px] font-semibold text-slate-600">
                No movement recorded yet
              </p>
              <p className="mt-0.5 text-[11px] leading-snug text-slate-400">
                Server-recorded events appear here as loading progresses.
              </p>
            </div>
          ) : (
            <ol className="relative ml-1.5 space-y-4 border-l border-slate-200 pl-4">
              {history.map((e, idx) => {
                const ts = e?.timestamp ?? e?.created_at ?? e?.occurred_at ?? null;
                const desc = e?.description || e?.notes || e?.status || e?.event_type || 'Activity';
                const key = e?.timeline_id ?? e?.event_id ?? e?.id ?? `${idx}-${desc}`;
                return (
                  <li key={key} className="relative">
                    <span
                      className={cx(
                        'absolute -left-[21px] top-1 h-2.5 w-2.5 rounded-full ring-4 ring-white',
                        historyDot(e),
                      )}
                      aria-hidden="true"
                    />
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-[0.1em] text-slate-600">
                        {historyEventLabel(e)}
                      </span>
                      <time className="font-mono text-[10px] text-slate-500">
                        {fmtDate(ts, true)}
                      </time>
                    </div>
                    <p className="mt-1 break-words text-[12px] font-medium leading-snug text-slate-700">
                      {desc}
                    </p>
                  </li>
                );
              })}
            </ol>
          )}
        </div>
      </section>
    </aside>
  );
}

export default function LoadingWorkspace({
  tripId,
  trip,
  workspace = null,
  workspaceError = null,
  stages = [],
  ops,
  documents,
  timeline = [],
  busy = null,
  onRun,
  actionError = null,
  onRefresh,
  embedded = false,
}) {
  const [facts, setFacts] = useState({
    qty: '',
    unit: '',
    weight: '',
    loadedBy: '',
    remarks: '',
  });
  const [optimistic, setOptimistic] = useState({});
  const [pendingAction, setPendingAction] = useState(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [toast, setToast] = useState(null);
  const [voiceLang, setVoiceLang] = useState('en-IN');
  const [isListening, setIsListening] = useState(false);
  const [micError, setMicError] = useState(null);
  const [interimText, setInterimText] = useState('');
  const recognitionRef = useRef(null);

  /* ── Voice-to-text via native Web Speech API ─────────────────────────── */
  const SpeechRecognitionCtor =
    typeof window !== 'undefined'
      ? (window.SpeechRecognition || window.webkitSpeechRecognition || null)
      : null;
  const speechSupported = Boolean(SpeechRecognitionCtor);

  useEffect(() => {
    if (!speechSupported) {
      setMicError('Speech recognition not supported in this browser.');
      return undefined;
    }
    const rec = new SpeechRecognitionCtor();
    rec.continuous = false;
    rec.interimResults = true;
    rec.lang = voiceLang;

    rec.onresult = (event) => {
      let final = '';
      let interim = '';
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const transcript = event.results[i][0].transcript;
        if (event.results[i].isFinal) final += transcript;
        else interim += transcript;
      }
      setInterimText(interim);
      if (final) {
        appendTranscriptToRemarks(final);
        rec.stop();
      }
    };

    rec.onerror = (event) => {
      setIsListening(false);
      const err = String(event.error);
      if (err === 'not-allowed') {
        setMicError('Microphone permission denied. Please allow microphone access to dictate remarks.');
      } else if (err === 'not-supported') {
        setMicError('Speech recognition is not supported.');
      } else if (err === 'audio-capture') {
        setMicError('No microphone detected.');
      } else {
        setMicError(`Recognition error: ${err}.`);
      }
    };

    rec.onend = () => {
      setIsListening(false);
      setInterimText('');
    };

    recognitionRef.current = rec;
    return () => {
      rec.abort();
      recognitionRef.current = null;
    };
  }, [voiceLang, speechSupported]);

  const appendTranscriptToRemarks = (transcript) => {
    setMicError(null);
    setFacts((prev) => {
      const existing = String(prev.remarks || '').trim();
      const appended = existing ? `${existing} ${transcript.trim()}` : transcript.trim();
      return { ...prev, remarks: appended };
    });
  };

  const toggleVoiceInput = () => {
    if (!speechSupported || anyBusy) return;
    if (isListening) {
      recognitionRef.current?.stop();
      setIsListening(false);
      setMicError(null);
      return;
    }
    setMicError(null);
    setIsListening(true);
    recognitionRef.current?.start();
  };

  /* ── Read model: ONE source, real payload with safe prop fallbacks ───── */
  const ws = workspace || {};
  const tripRow = trip || {};
  const resolvedTripId = tripId ?? tripRow.trip_id;
  const status = String(ws.status || tripRow.status || 'PENDING').toUpperCase();

  const header = ws.header || {};
  const shipment = ws.shipment || {};
  const loadingRaw = ws.loading || {};

  const pickup = shipment.pickup || header.route?.from || tripRow.pickup_location || null;
  const pickupCity = shipment.pickup_city || tripRow.pickup_city || null;
  const drop = shipment.drop || header.route?.to || tripRow.drop_location || null;
  const dropCity = shipment.drop_city || tripRow.drop_city || null;
  const distanceKm = shipment.distance_km ?? header.route?.distance_km ?? tripRow.distance_km ?? null;

  const customerName =
    header.customer?.name
    || shipment.consignor
    || tripRow.booking?.customer_name
    || tripRow.customer_name
    || tripRow.client?.company_name
    || tripRow.client?.contact_person
    || [tripRow.user?.first_name, tripRow.user?.last_name].filter(Boolean).join(' ')
    || null;

  const wsVehicle = ws.vehicle || null;
  const rowVehicle = tripRow.vehicle || null;
  const wsDriver = ws.driver || null;
  const rowDriver = tripRow.driver || null;

  const vehicleNo =
    wsVehicle?.vehicle_number
    || header.vehicle?.vehicle_number
    || rowVehicle?.vehicle_number
    || tripRow.vehicle_number
    || null;
  const vehicleType =
    wsVehicle?.vehicle_type
    || header.vehicle?.vehicle_type
    || rowVehicle?.vehicle_type
    || tripRow.vehicle_type
    || null;
  const vehicleBody = wsVehicle?.body_type || rowVehicle?.body_type || null;
  const vehicleCap = wsVehicle?.capacity_kg ?? rowVehicle?.capacity_kg ?? null;
  const vehicleOwner =
    wsVehicle?.owner
    || tripRow.transportOwner?.owner_name
    || header.vendor?.owner_name
    || null;

  const driverName =
    wsDriver?.driver_name
    || header.driver?.driver_name
    || rowDriver?.driver_name
    || tripRow.driver_name
    || null;
  const driverMobile = wsDriver?.mobile || rowDriver?.mobile || null;
  const driverLicense = wsDriver?.license_number || rowDriver?.license_number || null;
  const driverStatus = wsDriver?.status || rowDriver?.status || null;

  const loading = {
    completed: Boolean(
      loadingRaw.completed
      || loadingRaw.completed_at
      || loadingRaw.loading_completed_at
      || tripRow.loading_completed_at,
    ),
    sent_to_loading_at: loadingRaw.sent_to_loading_at ?? tripRow.sent_to_loading_at ?? null,
    arrived_at_loading_at: loadingRaw.arrived_at_loading_at ?? tripRow.arrived_at_loading_at ?? null,
    loading_started_at: loadingRaw.loading_started_at ?? tripRow.loading_started_at ?? null,
    completed_at:
      loadingRaw.completed_at
      ?? loadingRaw.loading_completed_at
      ?? tripRow.loading_completed_at
      ?? null,
    actual_quantity: loadingRaw.actual_quantity ?? tripRow.actual_quantity ?? null,
    actual_quantity_unit: loadingRaw.actual_quantity_unit ?? tripRow.actual_quantity_unit ?? null,
    actual_weight_kg: loadingRaw.actual_weight_kg ?? tripRow.actual_weight_kg ?? null,
    loaded_by: loadingRaw.loaded_by ?? tripRow.loaded_by ?? null,
    remarks: loadingRaw.remarks ?? loadingRaw.loading_remarks ?? tripRow.loading_remarks ?? null,
    location: loadingRaw.location || pickup,
  };

  const loadingComplete = Boolean(
    loading.completed
    || loading.completed_at
    || LOADED_OR_BEYOND.includes(status),
  );
  const actualStarted = Boolean(loading.loading_started_at);
  const hasVehicle = Boolean(vehicleNo || tripRow.vehicle_id || rowVehicle);

  const wsDocItems = extractChecklistItems(ws.documents);
  const propDocItems = extractChecklistItems(documents);
  const docItems = wsDocItems.length > 0 ? wsDocItems : propDocItems;

  const dispatchHref = `/admin/trips/${resolvedTripId}/dispatch`;
  const vehicleHref = `/admin/trips/${resolvedTripId}/vehicle`;

  /* ── Seed the facts inputs from what the SERVER persisted ────────────── */
  useEffect(() => {
    setFacts({
      qty: loading.actual_quantity !== null && loading.actual_quantity !== undefined
        ? String(loading.actual_quantity)
        : '',
      unit: loading.actual_quantity_unit || '',
      weight: loading.actual_weight_kg !== null && loading.actual_weight_kg !== undefined
        ? String(loading.actual_weight_kg)
        : '',
      loadedBy: loading.loaded_by || '',
      remarks: loading.remarks || '',
    });
  }, [
    loading.actual_quantity,
    loading.actual_quantity_unit,
    loading.actual_weight_kg,
    loading.loaded_by,
    loading.remarks,
  ]);

  /* ── API error toast handling ────────────────────────────────────────── */
  useEffect(() => {
    if (actionError) setToast({ tone: 'error', message: String(actionError) });
  }, [actionError]);

  useEffect(() => {
    if (!toast || toast.tone !== 'success') return undefined;
    const timer = setTimeout(() => setToast(null), 4200);
    return () => clearTimeout(timer);
  }, [toast]);

  /* ── Action runners (only the four real loading operations) ──────────── */
  const actionBusy = (intent, runKey) => (
    pendingAction ? pendingAction === intent : busy === runKey
  );

  const buildFactsPayload = () => {
    const q = String(facts.qty || '').trim();
    const w = String(facts.weight || '').trim();
    if (q !== '' && (!Number.isFinite(Number(q)) || Number(q) < 0)) return null;
    if (w !== '' && (!Number.isFinite(Number(w)) || Number(w) < 0)) return null;

    const payload = {};
    if (q !== '') payload.actual_quantity = Number(q);
    const unit = String(facts.unit || '').trim();
    if (unit !== '') payload.actual_quantity_unit = unit;
    if (w !== '') payload.actual_weight_kg = Number(w);
    const loadedBy = String(facts.loadedBy || '').trim();
    if (loadedBy !== '') payload.loaded_by = loadedBy;
    const remarks = String(facts.remarks || '').trim();
    if (remarks !== '') payload.loading_remarks = remarks;
    return payload;
  };

  const runAction = async (intent, runKey, fn, optimisticPatch = {}) => {
    if (typeof onRun !== 'function') {
      setToast({ tone: 'error', message: 'Loading actions are unavailable on this screen.' });
      return false;
    }
    setToast(null);
    setPendingAction(intent);
    if (optimisticPatch && Object.keys(optimisticPatch).length > 0) {
      setOptimistic(optimisticPatch);
    }
    try {
      const ok = await onRun(runKey, fn);
      if (ok === false) {
        setOptimistic({});
        setToast({
          tone: 'error',
          message: 'That loading action was refused by the server. Please review the details and try again.',
        });
        return false;
      }
      return true;
    } catch (err) {
      setOptimistic({});
      setToast({
        tone: 'error',
        message: err?.response?.data?.message || 'That loading action could not be completed.',
      });
      return false;
    } finally {
      setPendingAction(null);
      setOptimistic({});
    }
  };

  const handleSendToLoading = async () => {
    const ok = await runAction(
      'send',
      'loading/send',
      () => ops.sendToLoading(resolvedTripId, {}),
      { sent_at: new Date().toISOString() },
    );
    if (ok) setToast({ tone: 'success', message: 'Vehicle sent to the loading point.' });
  };

  const handleMarkArrived = async () => {
    const ok = await runAction(
      'arrive',
      'loading/arrive',
      () => ops.arriveAtLoading(resolvedTripId, {}),
      { arrived_at: new Date().toISOString() },
    );
    if (ok) setToast({ tone: 'success', message: 'Vehicle marked as arrived at the loading point.' });
  };

  const handleStartLoading = async () => {
    const startedAt = new Date().toISOString();
    const ok = await runAction(
      'start',
      'loading/facts',
      () => ops.saveLoadingFacts(resolvedTripId, { loading_started_at: startedAt }),
      { started_at: startedAt },
    );
    if (ok) setToast({ tone: 'success', message: 'Loading started.' });
  };

  const handleSaveFacts = async () => {
    const payload = buildFactsPayload();
    if (payload === null) {
      setToast({ tone: 'error', message: 'Actual quantity and actual weight must be numbers of 0 or more.' });
      return;
    }
    if (Object.keys(payload).length === 0) {
      setToast({ tone: 'error', message: 'Enter at least one loading fact before saving.' });
      return;
    }
    const ok = await runAction(
      'facts',
      'loading/facts',
      () => ops.saveLoadingFacts(resolvedTripId, payload),
    );
    if (ok) setToast({ tone: 'success', message: 'Loading facts recorded.' });
  };

  const handleCompleteLoading = async () => {
    const payload = buildFactsPayload();
    if (payload === null) {
      setToast({ tone: 'error', message: 'Actual quantity and actual weight must be numbers of 0 or more.' });
      setConfirmOpen(false);
      return;
    }
    const completedAt = new Date().toISOString();
    const ok = await runAction(
      'complete',
      'loading/complete',
      () => ops.completeLoading(resolvedTripId, payload),
      { completed_at: completedAt },
    );
    if (ok) {
      setConfirmOpen(false);
      setToast({
        tone: 'success',
        message: 'Loading completed. The consignment is ready for dispatch.',
      });
    }
  };

  const anyBusy = Boolean(busy) || Boolean(pendingAction);

  /* ── Milestones: four loading timestamps, optimistic while in flight ──── */
  const milestoneValues = {
    sent: optimistic.sent_at || loading.sent_to_loading_at || null,
    arrived: optimistic.arrived_at || loading.arrived_at_loading_at || null,
    started: optimistic.started_at || loading.loading_started_at || null,
    completed: optimistic.completed_at || loading.completed_at || null,
  };
  const milestones = [
    {
      key: 'sent',
      label: 'Sent',
      fullLabel: 'Sent to Loading Point',
      at: milestoneValues.sent,
      icon: Send,
      done: Boolean(milestoneValues.sent),
    },
    {
      key: 'arrived',
      label: 'Arrived',
      fullLabel: 'Arrived at Loading Point',
      at: milestoneValues.arrived,
      icon: MapPin,
      done: Boolean(milestoneValues.arrived),
    },
    {
      key: 'started',
      label: 'Started',
      fullLabel: 'Loading Started',
      at: milestoneValues.started,
      icon: PlayCircle,
      done: Boolean(milestoneValues.started),
    },
    {
      key: 'completed',
      label: 'Completed',
      fullLabel: 'Loading Completed',
      at: milestoneValues.completed,
      icon: PackageCheck,
      done: Boolean(milestoneValues.completed) || loadingComplete,
    },
  ];
  const doneCount = milestones.filter((m) => m.done).length;
  const activeMilestoneKey = status === 'TO_LOADING_POINT'
    ? 'arrived'
    : status === 'AT_LOADING_POINT'
      ? (actualStarted ? 'completed' : 'started')
      : status === 'ASSIGNED' && hasVehicle
        ? 'sent'
        : null;

  /* ── Planned vs actual display (real values only) ─────────────────────── */
  const plannedQty =
    shipment.planned_quantity
    ?? tripRow.booking?.number_of_items
    ?? null;
  const plannedUnit =
    shipment.planned_quantity_unit
    ?? tripRow.booking?.quantity_unit
    ?? null;
  const plannedWeight =
    shipment.planned_weight_kg
    ?? tripRow.booking?.goods_weight_kg
    ?? null;
  const plannedQtyText = plannedQty !== null && plannedQty !== undefined
    ? `${plannedQty}${plannedUnit ? ` ${plannedUnit}` : ''}`
    : null;
  const plannedWeightText = plannedWeight !== null && plannedWeight !== undefined
    ? `${plannedWeight} kg`
    : null;
  const actualQtyText = loading.actual_quantity !== null && loading.actual_quantity !== undefined
    ? `${loading.actual_quantity}${loading.actual_quantity_unit ? ` ${loading.actual_quantity_unit}` : ''}`
    : null;
  const actualWeightText = loading.actual_weight_kg !== null && loading.actual_weight_kg !== undefined
    ? `${loading.actual_weight_kg} kg`
    : null;
  const hasLoadingRecord = Boolean(
    loading.actual_quantity !== null && loading.actual_quantity !== undefined
    || loading.actual_weight_kg !== null && loading.actual_weight_kg !== undefined
    || loading.loaded_by
    || loading.remarks
    || loading.completed_at,
  );
  const showRecordedFacts = status !== 'AT_LOADING_POINT' && (loadingComplete || hasLoadingRecord);

  /* ── Current loading sub-state → ONE primary action ───────────────────── */
  const sub = (() => {
    if (status === 'CANCELLED') {
      return {
        tone: 'danger',
        badge: 'Cancelled',
        headline: 'This consignment is cancelled',
        guidance:
          'No loading action is available for a cancelled trip. The cancellation record and movement history remain readable.',
        primary: null,
        helper: 'Cancelled trips are terminal and cannot be loaded or dispatched.',
      };
    }
    if (LOADED_OR_BEYOND.includes(status) && status !== 'LOADED') {
      return {
        tone: 'done',
        badge: 'Past loading',
        headline: 'Loading complete — trip has moved on',
        guidance:
          `Loading was completed${loading.completed_at ? ` on ${fmtDate(loading.completed_at, true)}` : ''}. `
          + `This consignment is now at ${status.replace(/_/g, ' ').toLowerCase()}; continue in the Dispatch workspace.`,
        primary: {
          kind: 'link',
          to: dispatchHref,
          label: 'Proceed to Dispatch →',
          variant: 'emerald',
        },
        helper: 'Loading records are read-only once the trip has left the loading stage.',
      };
    }
    if (status === 'LOADED' || loadingComplete) {
      return {
        tone: 'done',
        badge: 'Loaded',
        headline: 'Loading complete — ready for dispatch',
        guidance:
          `All four loading milestones are recorded${loading.completed_at ? `, with loading completed on ${fmtDate(loading.completed_at, true)}` : ''}. `
          + 'Proceed to the Dispatch workspace to check paperwork and release the vehicle.',
        primary: {
          kind: 'link',
          to: dispatchHref,
          label: 'Proceed to Dispatch →',
          variant: 'emerald',
        },
        helper:
          'Loaded does not automatically mean dispatch-ready; Dispatch checks the mandatory documents separately.',
      };
    }
    if (status === 'ASSIGNED') {
      if (!hasVehicle) {
        return {
          tone: 'waiting',
          badge: 'Vehicle missing',
          headline: 'Assign a vehicle before sending to loading',
          guidance:
            'The trip is marked assigned but no vehicle is recorded. Assign the vehicle and driver in the Vehicle workspace first.',
          primary: {
            kind: 'link',
            to: vehicleHref,
            label: 'Open Vehicle Workspace →',
            variant: 'ghost',
          },
          helper: 'The loading endpoints require an assigned vehicle in the operational chain.',
        };
      }
      return {
        tone: 'ready',
        badge: 'Ready to send',
        headline: 'Vehicle ready — send to loading point',
        guidance:
          'The vehicle and driver are assigned. Send the consignment to the loading point to begin the four loading milestones.',
        primary: {
          kind: 'button',
          intent: 'send',
          runKey: 'loading/send',
          label: 'Send to Loading Point',
          busyLabel: 'Sending to Loading…',
          iconNode: <Send size={15} aria-hidden="true" />,
        },
        helper: 'Sending records the departure timestamp and writes a movement-history entry.',
      };
    }
    if (status === 'TO_LOADING_POINT') {
      return {
        tone: 'active',
        badge: 'On the way',
        headline: 'Vehicle is on the way to the loading point',
        guidance:
          'Mark the vehicle as arrived once it is physically at the loading point. Arrival unlocks the loading facts and Start Loading step.',
        primary: {
          kind: 'button',
          intent: 'arrive',
          runKey: 'loading/arrive',
          label: 'Mark Arrived at Loading',
          busyLabel: 'Marking Arrived…',
          iconNode: <Navigation size={15} aria-hidden="true" />,
        },
        helper: 'Arrival is timestamped by the server and appears in movement history.',
      };
    }
    if (status === 'AT_LOADING_POINT') {
      if (!actualStarted) {
        return {
          tone: 'active',
          badge: 'At loading point',
          headline: 'Vehicle is at the loading point',
          guidance:
            'Record the actual loading facts if available, then start loading. Loading must be started before it can be completed.',
          primary: {
            kind: 'button',
            intent: 'start',
            runKey: 'loading/facts',
            label: 'Start Loading',
            busyLabel: 'Starting Loading…',
            iconNode: <PlayCircle size={15} aria-hidden="true" />,
          },
          helper:
            'Start Loading records the loading_started_at timestamp without changing the trip status.',
        };
      }
      return {
        tone: 'active',
        badge: 'Loading in progress',
        headline: 'Loading started — record actuals and complete',
        guidance:
          `Loading started${milestoneValues.started ? ` on ${fmtDate(milestoneValues.started, true)}` : ''}. `
          + 'Save the actual quantity, weight and remarks, then complete loading to mark the trip LOADED.',
        primary: {
          kind: 'button',
          intent: 'complete',
          runKey: 'loading/complete',
          label: 'Complete Loading',
          busyLabel: 'Completing Loading…',
          iconNode: <PackageCheck size={15} aria-hidden="true" />,
          opensConfirm: true,
        },
        helper:
          'Completing loading records the facts, sets LOADED, and writes the movement-history event in one transaction.',
      };
    }
    return {
      tone: 'waiting',
      badge: 'Waiting for vehicle',
      headline: 'Waiting for a vehicle assignment',
      guidance:
        'No vehicle is assigned yet. Hire a vehicle in the Vehicle workspace; once the trip is ASSIGNED it can be sent to the loading point.',
      primary: {
        kind: 'link',
        to: vehicleHref,
        label: 'Open Vehicle Workspace →',
        variant: 'ghost',
      },
      helper:
        'Loading actions become available once the vehicle is assigned and the trip is sent to the loading point.',
    };
  })();

  const primaryIsBusy = sub.primary?.kind === 'button'
    && actionBusy(sub.primary.intent, sub.primary.runKey);

  const handlePrimaryAction = () => {
    const primary = sub.primary;
    if (!primary || primary.kind !== 'button') return;
    if (primary.opensConfirm) {
      setConfirmOpen(true);
      return;
    }
    if (primary.intent === 'send') handleSendToLoading();
    else if (primary.intent === 'arrive') handleMarkArrived();
    else if (primary.intent === 'start') handleStartLoading();
  };

  /* ── Documents: four load-stage rows from real checklist / facts ──────── */
  const findDoc = (type) => docItems.find((d) => itemType(d) === type) || null;
  const invoiceItem = findDoc('INVOICE');
  const ewayItem = findDoc('E_WAY_BILL');
  const lrDoc = findDoc('LR');
  const grDoc = findDoc('GR');
  const lrItem = itemPresent(lrDoc) ? lrDoc : itemPresent(grDoc) ? grDoc : (lrDoc || grDoc);

  const docRowModel = (item) => {
    const present = itemPresent(item);
    const rawStatus = itemStatus(item);
    const reference = itemReference(item);
    const isProblem = ['REJECTED', 'EXPIRED'].includes(rawStatus);
    const stateLabel = present
      ? (itemVerified(item) ? 'Verified' : 'Recorded')
      : isProblem
        ? rawStatus.charAt(0) + rawStatus.slice(1).toLowerCase()
        : 'Not recorded';
    const tone = present ? 'emerald' : isProblem ? 'rose' : 'slate';
    let detail;
    if (present) {
      detail = reference ? `Reference ${reference}` : 'Recorded against this trip.';
    } else if (item?.required) {
      detail = 'Required before dispatch — not yet recorded.';
    } else {
      detail = 'Not recorded yet.';
    }
    return { present, stateLabel, tone, detail };
  };

  const weighbridgePresent =
    loading.actual_weight_kg !== null && loading.actual_weight_kg !== undefined;
  const documentRows = [
    { key: 'invoice', title: 'Party Invoice / Bill', ...docRowModel(invoiceItem) },
    { key: 'eway', title: 'E-Way Bill', ...docRowModel(ewayItem) },
    { key: 'lrgr', title: 'LR / GR', ...docRowModel(lrItem) },
    {
      key: 'weighbridge',
      title: 'Weighbridge Slip',
      ...(weighbridgePresent
        ? {
            present: true,
            stateLabel: 'Recorded',
            tone: 'emerald',
            detail: `Actual weight ${loading.actual_weight_kg} kg captured in loading facts.`,
          }
        : {
            present: false,
            stateLabel: 'Not recorded',
            tone: 'slate',
            detail: 'No weighbridge slip or actual loading weight recorded yet.',
          }),
    },
  ];
  const docsRecordedCount = documentRows.filter((row) => row.present).length;

  const EXTRA_DOC_LABELS = {
    INSURANCE: 'Insurance',
    PERMIT: 'Permit',
    FITNESS: 'Fitness Certificate',
    RC: 'RC',
    POD: 'Proof of Delivery',
    OTHER: 'Other Document',
  };
  const extraDocs = docItems.filter((d) => (
    ['INSURANCE', 'PERMIT', 'FITNESS', 'RC', 'POD', 'OTHER'].includes(itemType(d))
    && itemPresent(d)
  ));

  const factInputClass =
    'mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-[13px] text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-[#6366F1] focus:ring-2 focus:ring-[#6366F1]/15 disabled:bg-slate-50 disabled:text-slate-500';

  return (
    <>
      <div
        className={cx(
          'bg-[#F1F5F9] text-slate-900',
          embedded
            ? 'rounded-2xl px-2 py-2 sm:px-3 sm:py-3'
            : 'min-h-screen px-4 pb-14 pt-5 sm:px-6 lg:px-8',
        )}
      >
        <div className="mx-auto w-full max-w-[1680px] space-y-5">
          {/* ══ UNIFIED 10-STAGE CYCLE AT TOP ═══════════════════════════ */}
          <StageCycle
            stages={stages}
            status={status}
            loadingComplete={loadingComplete}
            tripId={resolvedTripId}
            trip={tripRow}
          />

          {/* ══ EXECUTIVE NAVY TRIP / ROUTE HERO ════════════════════════ */}
          <TripRouteHero
            tripId={resolvedTripId}
            tripNumber={ws.trip_number || tripRow.trip_number}
            orderNo={
              tripRow.booking?.booking_number
              || tripRow.booking_reference
              || tripRow.booking_id
            }
            status={status}
            customerName={customerName}
            pickup={pickup}
            pickupCity={pickupCity}
            drop={drop}
            dropCity={dropCity}
            distanceKm={distanceKm}
            vehicleNo={vehicleNo}
            vehicleType={vehicleType}
          />

          {workspaceError ? (
            <div
              role="alert"
              className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-[12.5px] text-rose-900"
            >
              <p className="flex items-start gap-2">
                <AlertTriangle size={15} className="mt-0.5 shrink-0 text-rose-600" aria-hidden="true" />
                <span>
                  <span className="font-semibold">The Loading workspace could not be fully refreshed.</span>{' '}
                  {workspaceError}
                </span>
              </p>
              {typeof onRefresh === 'function' ? (
                <button
                  type="button"
                  onClick={onRefresh}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-white px-3 py-1.5 text-[11.5px] font-semibold text-rose-800 transition hover:bg-rose-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-300"
                >
                  <RefreshCw size={13} aria-hidden="true" />
                  Retry
                </button>
              ) : null}
            </div>
          ) : null}

          <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_340px]">
            <div className="min-w-0 space-y-5">
              {/* ══ PRIMARY LOADING ACTION COMMAND CARD ════════════════ */}
              <section className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-[0_24px_55px_-32px_rgba(15,23,42,0.55)] ring-1 ring-slate-900/[0.03]">
                <div
                  className="h-1.5 w-full bg-gradient-to-r from-[#4F46E5] via-[#6366F1] to-amber-400"
                  aria-hidden="true"
                />
                <div className="p-5 sm:p-6">
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div className="min-w-0">
                      <p className="flex items-center gap-1.5 text-[10.5px] font-bold uppercase tracking-[0.18em] text-[#4F46E5]">
                        <PackageCheck size={13} aria-hidden="true" />
                        Primary Loading Action Command
                      </p>
                      <h1 className="mt-2 text-[22px] font-bold leading-tight tracking-[-0.02em] text-slate-900 sm:text-[25px]">
                        {sub.headline}
                      </h1>
                      <p className="mt-2 max-w-2xl text-[13.5px] leading-relaxed text-slate-600">
                        {sub.guidance}
                      </p>
                    </div>
                    <span
                      className={cx(
                        'inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1.5 text-[11px] font-bold uppercase tracking-[0.08em]',
                        BADGE_TONES[sub.tone] || BADGE_TONES.waiting,
                      )}
                    >
                      <span
                        className={cx('h-1.5 w-1.5 rounded-full', BADGE_DOTS[sub.tone] || BADGE_DOTS.waiting)}
                        aria-hidden="true"
                      />
                      {sub.badge}
                    </span>
                  </div>

                  {/* Four timestamped loading milestones */}
                  <div className="mt-5 rounded-2xl border border-slate-200/80 bg-slate-50/70 p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-[10.5px] font-bold uppercase tracking-[0.16em] text-slate-500">
                        Loading Milestones
                      </p>
                      <p className="font-mono text-[10.5px] font-semibold text-slate-500">
                        {doneCount} / 4 recorded
                      </p>
                    </div>
                    <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-slate-200/80" aria-hidden="true">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-[#4F46E5] via-[#6366F1] to-emerald-500 transition-[width] duration-500"
                        style={{ width: `${(doneCount / 4) * 100}%` }}
                      />
                    </div>
                    <ol className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                      {milestones.map((m) => {
                        const MilestoneIcon = m.icon;
                        const active = activeMilestoneKey === m.key && !m.done;
                        return (
                          <li
                            key={m.key}
                            title={m.fullLabel}
                            aria-label={m.fullLabel}
                            className={cx(
                              'rounded-xl border bg-white px-3 py-3 transition-all duration-200',
                              m.done
                                ? 'border-emerald-200 shadow-[0_6px_16px_-12px_rgba(5,150,105,0.55)]'
                                : active
                                  ? 'border-[#6366F1]/40 ring-2 ring-[#6366F1]/10'
                                  : 'border-slate-200/80',
                            )}
                          >
                            <div className="flex items-center gap-2">
                              <span
                                className={cx(
                                  'flex h-7 w-7 shrink-0 items-center justify-center rounded-lg',
                                  m.done
                                    ? 'bg-emerald-100 text-emerald-700'
                                    : active
                                      ? 'bg-[#EEF2FF] text-[#4F46E5]'
                                      : 'bg-slate-100 text-slate-400',
                                )}
                                aria-hidden="true"
                              >
                                {m.done
                                  ? <Check size={14} strokeWidth={3} />
                                  : <MilestoneIcon size={13} />}
                              </span>
                              <p
                                className={cx(
                                  'text-[12px] font-bold uppercase tracking-[0.07em]',
                                  m.done
                                    ? 'text-emerald-800'
                                    : active
                                      ? 'text-[#3730A3]'
                                      : 'text-slate-500',
                                )}
                              >
                                {m.label}
                              </p>
                            </div>
                            <p
                              className={cx(
                                'mt-2 font-mono text-[10.5px] leading-snug',
                                m.done
                                  ? 'text-slate-600'
                                  : active
                                    ? 'text-[#4F46E5]'
                                    : 'text-slate-400',
                              )}
                            >
                              {m.done
                                ? (m.at ? fmtDate(m.at, true) : 'Recorded')
                                : active
                                  ? 'Next step'
                                  : 'Pending'}
                            </p>
                          </li>
                        );
                      })}
                    </ol>
                  </div>

                  {/* Actual loading facts — editable only while at loading point */}
                  {status === 'AT_LOADING_POINT' ? (
                    <div className="mt-5 rounded-2xl border border-slate-200/80 p-4">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div>
                          <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-slate-600">
                            Actual Loading Facts
                          </p>
                          <p className="mt-1 text-[11.5px] leading-snug text-slate-500">
                            Planned:{' '}
                            <span className="font-semibold text-slate-700">{plannedQtyText || '—'}</span>
                            {' '}· Weight{' '}
                            <span className="font-semibold text-slate-700">{plannedWeightText || '—'}</span>.
                            Actual values never overwrite the booking plan.
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={handleSaveFacts}
                          disabled={anyBusy}
                          className="inline-flex min-h-[36px] items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-[12px] font-semibold text-slate-700 shadow-sm transition hover:border-slate-300 hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#6366F1]/40 disabled:cursor-not-allowed disabled:opacity-50"
                        >
                          {actionBusy('facts', 'loading/facts')
                            ? <Loader2 size={14} className="animate-spin" aria-hidden="true" />
                            : <Save size={14} aria-hidden="true" />}
                          {actionBusy('facts', 'loading/facts') ? 'Saving…' : 'Save Facts'}
                        </button>
                      </div>
                      <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                        <label className="block">
                          <span className="text-[10.5px] font-bold uppercase tracking-[0.12em] text-slate-500">
                            Actual Quantity
                          </span>
                          <input
                            type="number"
                            min="0"
                            step="any"
                            inputMode="decimal"
                            value={facts.qty}
                            onChange={(e) => setFacts((prev) => ({ ...prev, qty: e.target.value }))}
                            placeholder="Enter quantity"
                            disabled={anyBusy}
                            className={factInputClass}
                          />
                        </label>
                        <label className="block">
                          <span className="text-[10.5px] font-bold uppercase tracking-[0.12em] text-slate-500">
                            Quantity Unit
                          </span>
                          <input
                            type="text"
                            value={facts.unit}
                            onChange={(e) => setFacts((prev) => ({ ...prev, unit: e.target.value }))}
                            placeholder="Bags / MT / pcs"
                            disabled={anyBusy}
                            className={factInputClass}
                          />
                        </label>
                        <label className="block">
                          <span className="text-[10.5px] font-bold uppercase tracking-[0.12em] text-slate-500">
                            Actual Weight (kg)
                          </span>
                          <input
                            type="number"
                            min="0"
                            step="any"
                            inputMode="decimal"
                            value={facts.weight}
                            onChange={(e) => setFacts((prev) => ({ ...prev, weight: e.target.value }))}
                            placeholder="Enter weight in kg"
                            disabled={anyBusy}
                            className={factInputClass}
                          />
                        </label>
                        <label className="block">
                          <span className="text-[10.5px] font-bold uppercase tracking-[0.12em] text-slate-500">
                            Loaded By
                          </span>
                          <input
                            type="text"
                            value={facts.loadedBy}
                            onChange={(e) => setFacts((prev) => ({ ...prev, loadedBy: e.target.value }))}
                            placeholder="Loader name"
                            disabled={anyBusy}
                            className={factInputClass}
                          />
                        </label>
                        <label className="block sm:col-span-2">
                          <span className="text-[10.5px] font-bold uppercase tracking-[0.12em] text-slate-500">
                            Loading Remarks
                          </span>
                          <div className="relative">
                            <input
                              type="text"
                              value={isListening && interimText ? `${facts.remarks} ${interimText}` : facts.remarks}
                              onChange={(e) => setFacts((prev) => ({ ...prev, remarks: e.target.value }))}
                              placeholder="Condition, count, remarks"
                              disabled={anyBusy}
                              className={cx(factInputClass, 'pr-20')}
                            />
                            {/* Microphone + language toggle inside right edge of input */}
                            <div className="absolute inset-y-0 right-0 flex items-center gap-1 pr-1 pointer-events-none">
                              <button
                                type="button"
                                onClick={() => setVoiceLang((prev) => (prev === 'en-IN' ? 'hi-IN' : 'en-IN'))}
                                disabled={anyBusy || !speechSupported || isListening}
                                className="pointer-events-auto text-[10px] px-1.5 py-0.5 rounded border border-slate-200 bg-white text-slate-600 font-medium transition hover:bg-slate-50 disabled:opacity-50 disabled:cursor-not-allowed"
                                title={`Dictation language: ${voiceLang}`}
                                aria-label={`Switch dictation language from ${voiceLang}`}
                              >
                                {voiceLang === 'en-IN' ? 'EN' : 'हिं'}
                              </button>
                              <button
                                type="button"
                                onClick={toggleVoiceInput}
                                disabled={anyBusy || !speechSupported}
                                className={cx(
                                  'pointer-events-auto w-8 h-8 rounded-lg flex items-center justify-center transition-all active:scale-95',
                                  isListening
                                    ? 'bg-rose-50 text-rose-600 ring-2 ring-rose-500/30'
                                    : 'text-slate-400 hover:text-indigo-600 hover:bg-indigo-50',
                                )}
                                title={isListening ? 'Stop dictation' : 'Dictate loading remarks'}
                                aria-label={isListening ? 'Stop dictation' : 'Dictate loading remarks'}
                              >
                                <span className="flex items-center justify-center">
                                  {isListening ? <MicOff size={16} className="animate-pulse" aria-hidden="true" /> : <Mic size={16} aria-hidden="true" />}
                                  {isListening && <span className="sr-only">Listening…</span>}
                                </span>
                              </button>
                            </div>
                          </div>
                          {micError ? (
                            <p className="mt-1 text-[11px] font-medium text-rose-600">{micError}</p>
                          ) : null}
                        </label>
                      </div>
                    </div>
                  ) : null}

                  {/* Recorded facts summary once loading is done / moved on */}
                  {showRecordedFacts ? (
                    <div className="mt-5 rounded-2xl border border-emerald-100 bg-emerald-50/50 p-4">
                      <p className="text-[10.5px] font-bold uppercase tracking-[0.14em] text-emerald-800">
                        Recorded Loading Facts
                      </p>
                      <dl className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
                        <div className="min-w-0">
                          <dt className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                            Actual Quantity
                          </dt>
                          <dd className="break-words text-[12.5px] font-semibold text-slate-800">
                            {actualQtyText || '—'}
                          </dd>
                        </div>
                        <div className="min-w-0">
                          <dt className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                            Actual Weight
                          </dt>
                          <dd className="break-words text-[12.5px] font-semibold text-slate-800">
                            {actualWeightText || '—'}
                          </dd>
                        </div>
                        <div className="min-w-0">
                          <dt className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                            Loaded By
                          </dt>
                          <dd className="break-words text-[12.5px] font-semibold text-slate-800">
                            {loading.loaded_by || '—'}
                          </dd>
                        </div>
                        <div className="min-w-0">
                          <dt className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                            Loading Started
                          </dt>
                          <dd className="break-words font-mono text-[11px] font-semibold text-slate-700">
                            {fmtDate(milestoneValues.started, true)}
                          </dd>
                        </div>
                        <div className="min-w-0">
                          <dt className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                            Loading Completed
                          </dt>
                          <dd className="break-words font-mono text-[11px] font-semibold text-slate-700">
                            {fmtDate(milestoneValues.completed, true)}
                          </dd>
                        </div>
                        {loading.remarks ? (
                          <div className="col-span-2 min-w-0 sm:col-span-3">
                            <dt className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                              Loading Remarks
                            </dt>
                            <dd className="break-words text-[12.5px] font-medium text-slate-700">
                              {loading.remarks}
                            </dd>
                          </div>
                        ) : null}
                      </dl>
                    </div>
                  ) : null}

                  {/* ONE primary action for the current sub-state */}
                  <div className="mt-5 flex flex-col gap-3 border-t border-slate-100 pt-5 sm:flex-row sm:items-center sm:justify-between">
                    <p className="max-w-xl text-[12px] leading-snug text-slate-500">
                      {sub.helper}
                    </p>
                    <div className="flex flex-wrap items-center gap-2">
                      {sub.primary?.kind === 'link' ? (
                        <Link
                          to={sub.primary.to}
                          className={cx(
                            'inline-flex min-h-[46px] items-center justify-center gap-2 rounded-xl px-5 py-3 text-[13px] font-bold transition focus:outline-none focus-visible:ring-2 focus-visible:ring-[#6366F1]/50 focus-visible:ring-offset-2',
                            sub.primary.variant === 'ghost'
                              ? 'border border-slate-200 bg-white text-slate-800 shadow-sm hover:bg-slate-50'
                              : 'bg-emerald-600 text-white shadow-lg shadow-emerald-600/20 hover:bg-emerald-700',
                          )}
                        >
                          {sub.primary.label}
                        </Link>
                      ) : null}
                      {sub.primary?.kind === 'button' ? (
                        <button
                          type="button"
                          onClick={handlePrimaryAction}
                          disabled={primaryIsBusy || anyBusy}
                          aria-busy={primaryIsBusy || undefined}
                          className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#4F46E5] to-[#4338CA] px-5 py-3 text-[13px] font-bold text-white shadow-lg shadow-indigo-500/25 transition hover:from-[#4338CA] hover:to-[#3730A3] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#6366F1]/60 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60 disabled:shadow-none"
                        >
                          {primaryIsBusy
                            ? <Loader2 size={16} className="animate-spin" aria-hidden="true" />
                            : sub.primary.iconNode}
                          {primaryIsBusy ? sub.primary.busyLabel : sub.primary.label}
                        </button>
                      ) : null}
                    </div>
                  </div>
                </div>
              </section>

              {/* ══ ASSIGNED FLEET & PREREQUISITES STRIP ═══════════════ */}
              <section aria-label="Assigned fleet and prerequisites" className="space-y-3">
                <div className="flex items-center justify-between gap-2 px-0.5">
                  <h2 className="text-[11px] font-bold uppercase tracking-[0.16em] text-slate-600">
                    Assigned Fleet &amp; Prerequisites
                  </h2>
                  <span className="text-[11px] font-medium text-slate-400">
                    Live assignment record
                  </span>
                </div>
                <div className="grid gap-4 md:grid-cols-3">
                <article className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-[0_12px_30px_-24px_rgba(15,23,42,0.5)] ring-1 ring-slate-900/[0.02]">
                  <div className="flex items-start gap-3">
                    <span
                      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#EEF2FF] text-[#4F46E5]"
                      aria-hidden="true"
                    >
                      <Truck size={18} />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="text-[10.5px] font-bold uppercase tracking-[0.14em] text-slate-500">
                        Assigned Vehicle
                      </p>
                      <p
                        className={cx(
                          'mt-1 truncate text-[15px] font-bold',
                          vehicleNo ? 'text-slate-900' : 'text-slate-400',
                        )}
                      >
                        {vehicleNo || 'Not assigned'}
                      </p>
                      <p className="mt-0.5 truncate text-[12px] text-slate-500">
                        {[
                          vehicleType,
                          vehicleBody,
                          vehicleCap !== null && vehicleCap !== undefined
                            ? `${Number(vehicleCap).toLocaleString('en-IN')} kg`
                            : null,
                        ].filter(Boolean).join(' · ') || 'Vehicle details not recorded'}
                      </p>
                      {vehicleOwner ? (
                        <p className="mt-2 flex items-center gap-1.5 truncate border-t border-slate-100 pt-2 text-[11.5px] text-slate-500">
                          <ShieldCheck size={12} className="shrink-0 text-slate-400" aria-hidden="true" />
                          {vehicleOwner}
                        </p>
                      ) : (
                        <p className="mt-2 border-t border-slate-100 pt-2 text-[11.5px] text-slate-400">
                          {vehicleNo ? 'Owner not recorded' : 'Hire a vehicle to assign it.'}
                        </p>
                      )}
                    </div>
                  </div>
                </article>

                <article className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-[0_12px_30px_-24px_rgba(15,23,42,0.5)] ring-1 ring-slate-900/[0.02]">
                  <div className="flex items-start gap-3">
                    <span
                      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-50 text-amber-700"
                      aria-hidden="true"
                    >
                      <IdCard size={18} />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="text-[10.5px] font-bold uppercase tracking-[0.14em] text-slate-500">
                        Assigned Driver
                      </p>
                      <p
                        className={cx(
                          'mt-1 truncate text-[15px] font-bold',
                          driverName ? 'text-slate-900' : 'text-slate-400',
                        )}
                      >
                        {driverName || 'Not assigned'}
                      </p>
                      {driverName ? (
                        <div className="mt-2 space-y-1.5 border-t border-slate-100 pt-2 text-[11.5px] text-slate-600">
                          <p className="flex items-center gap-1.5 truncate">
                            <Phone size={12} className="shrink-0 text-slate-400" aria-hidden="true" />
                            {driverMobile || 'Mobile not recorded'}
                          </p>
                          <p className="flex items-center gap-1.5 truncate">
                            <IdCard size={12} className="shrink-0 text-slate-400" aria-hidden="true" />
                            {driverLicense ? `License ${driverLicense}` : 'License number not recorded'}
                          </p>
                          {driverStatus ? (
                            <p className="flex items-center gap-1.5 capitalize">
                              <span
                                className={cx(
                                  'h-1.5 w-1.5 rounded-full',
                                  /inactive|unavailable|blocked/i.test(String(driverStatus))
                                    ? 'bg-rose-500'
                                    : 'bg-emerald-500',
                                )}
                                aria-hidden="true"
                              />
                              {String(driverStatus).replace(/_/g, ' ')}
                            </p>
                          ) : null}
                        </div>
                      ) : (
                        <p className="mt-2 border-t border-slate-100 pt-2 text-[11.5px] text-slate-400">
                          Assign a driver to the trip.
                        </p>
                      )}
                    </div>
                  </div>
                </article>

                <article className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-[0_12px_30px_-24px_rgba(15,23,42,0.5)] ring-1 ring-slate-900/[0.02]">
                  <div className="flex items-start gap-3">
                    <span
                      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700"
                      aria-hidden="true"
                    >
                      <MapPin size={18} />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="text-[10.5px] font-bold uppercase tracking-[0.14em] text-slate-500">
                        Loading Point Details
                      </p>
                      <p className="mt-1 break-words text-[13.5px] font-bold leading-snug text-slate-900">
                        {loading.location || pickup || 'Not recorded'}
                      </p>
                      {pickupCity ? (
                        <p className="mt-0.5 text-[12px] text-slate-500">{pickupCity}</p>
                      ) : null}
                      <dl className="mt-2 grid grid-cols-2 gap-2 border-t border-slate-100 pt-2 text-[11px]">
                        <div className="min-w-0">
                          <dt className="flex items-center gap-1 font-semibold uppercase tracking-wide text-slate-400">
                            <Clock size={10} aria-hidden="true" />
                            Sent / Scheduled
                          </dt>
                          <dd className="mt-0.5 font-mono text-[10.5px] leading-snug text-slate-600">
                            {fmtDate(milestoneValues.sent, true)}
                          </dd>
                        </div>
                        <div className="min-w-0">
                          <dt className="flex items-center gap-1 font-semibold uppercase tracking-wide text-slate-400">
                            <Clock size={10} aria-hidden="true" />
                            Arrived
                          </dt>
                          <dd className="mt-0.5 font-mono text-[10.5px] leading-snug text-slate-600">
                            {fmtDate(milestoneValues.arrived, true)}
                          </dd>
                        </div>
                      </dl>
                    </div>
                  </div>
                </article>
                </div>
              </section>

              {/* ══ LOADING DOCUMENTS ═══════════════════════════════════ */}
              <section
                aria-label="Loading documents"
                className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-[0_18px_45px_-32px_rgba(15,23,42,0.55)] ring-1 ring-slate-900/[0.02]"
              >
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 px-5 py-4">
                  <div className="flex items-start gap-3">
                    <span
                      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-700"
                      aria-hidden="true"
                    >
                      <FileText size={17} />
                    </span>
                    <div>
                      <h2 className="text-[14px] font-bold text-slate-900">Loading Documents</h2>
                      <p className="mt-0.5 text-[11.5px] text-slate-500">
                        Paperwork is recorded separately from the loading status.
                      </p>
                    </div>
                  </div>
                  <span className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 font-mono text-[10.5px] font-bold text-slate-600">
                    {docsRecordedCount} / 4 recorded
                  </span>
                </div>

                <div className="divide-y divide-slate-100 px-5">
                  {documentRows.map((row) => {
                    const present = row.present;
                    const toneClasses = row.tone === 'emerald'
                      ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                      : row.tone === 'rose'
                        ? 'border-rose-200 bg-rose-50 text-rose-700'
                        : 'border-slate-200 bg-slate-50 text-slate-500';
                    return (
                      <div key={row.key} className="flex items-center gap-3 py-3">
                        <span
                          className={cx(
                            'flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border',
                            present
                              ? 'border-emerald-100 bg-emerald-50 text-emerald-700'
                              : 'border-slate-200 bg-slate-50 text-slate-400',
                          )}
                          aria-hidden="true"
                        >
                          {present ? <FileCheck2 size={16} /> : <FileText size={16} />}
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="text-[13px] font-semibold text-slate-800">{row.title}</p>
                          <p className="mt-0.5 truncate text-[11.5px] text-slate-500">{row.detail}</p>
                        </div>
                        <span
                          className={cx(
                            'inline-flex shrink-0 items-center gap-1 rounded-full border px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.08em]',
                            toneClasses,
                          )}
                        >
                          {present
                            ? <Check size={10} strokeWidth={3} aria-hidden="true" />
                            : null}
                          {row.stateLabel}
                        </span>
                      </div>
                    );
                  })}
                </div>

                <div className="px-5 pb-5 pt-1">
                  {extraDocs.length > 0 ? (
                    <div className="mb-4 rounded-xl border border-slate-200/80 bg-slate-50/60 px-3.5 py-3">
                      <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-slate-500">
                        Also recorded on this trip
                      </p>
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {extraDocs.map((d) => (
                          <span
                            key={itemType(d)}
                            className="rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-semibold text-slate-600"
                          >
                            {EXTRA_DOC_LABELS[itemType(d)] || itemType(d).replace(/_/g, ' ')}
                          </span>
                        ))}
                      </div>
                    </div>
                  ) : null}
                  <div className="flex items-start gap-2 rounded-xl border border-amber-200/80 bg-amber-50/70 px-3.5 py-3 text-[12px] leading-snug text-amber-900">
                    <Info size={14} className="mt-0.5 shrink-0 text-amber-700" aria-hidden="true" />
                    <p>
                      <span className="font-semibold">Not a loading blocker.</span> Missing papers
                      do not stop loading. The Dispatch workspace checks the mandatory document
                      set before the vehicle can leave.
                    </p>
                  </div>
                </div>
              </section>
            </div>

            {/* ══ STICKY MOVEMENT HISTORY SIDEBAR ═════════════════════ */}
            <MovementHistoryPanel timeline={timeline} />
          </div>
        </div>
      </div>

      {/* ══ API ERROR / SUCCESS TOAST ════════════════════════════════ */}
      {toast ? (
        <div
          role={toast.tone === 'error' ? 'alert' : 'status'}
          className={cx(
            'fixed bottom-5 right-5 z-[80] flex w-[min(92vw,380px)] items-start gap-3 rounded-2xl border bg-white px-4 py-3.5 text-[12.5px] shadow-2xl',
            toast.tone === 'error' ? 'border-rose-200' : 'border-emerald-200',
          )}
        >
          <span
            className={cx(
              'mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg',
              toast.tone === 'error'
                ? 'bg-rose-50 text-rose-600'
                : 'bg-emerald-50 text-emerald-600',
            )}
            aria-hidden="true"
          >
            {toast.tone === 'error'
              ? <AlertTriangle size={15} />
              : <CheckCircle2 size={15} />}
          </span>
          <div className="min-w-0 flex-1">
            <p className={cx('font-bold', toast.tone === 'error' ? 'text-rose-900' : 'text-emerald-900')}>
              {toast.tone === 'error' ? 'Action failed' : 'Updated'}
            </p>
            <p className="mt-0.5 break-words leading-snug text-slate-600">{toast.message}</p>
          </div>
          <button
            type="button"
            onClick={() => setToast(null)}
            aria-label="Dismiss notification"
            className="rounded-md p-1 text-slate-400 transition hover:bg-slate-100 hover:text-slate-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-300"
          >
            <X size={14} aria-hidden="true" />
          </button>
        </div>
      ) : null}

      {/* ══ COMPLETE LOADING CONFIRMATION ═══════════════════════════ */}
      <ConfirmModal
        open={confirmOpen}
        title="Confirm loading completed?"
        confirmLabel="Complete Loading"
        busyLabel="Completing…"
        busy={actionBusy('complete', 'loading/complete')}
        onCancel={() => {
          if (!actionBusy('complete', 'loading/complete')) setConfirmOpen(false);
        }}
        onConfirm={handleCompleteLoading}
      >
        <ConfirmRow label="Trip" value={tripRow.trip_number || ws.trip_number} />
        <ConfirmRow label="Vehicle" value={vehicleNo} />
        <ConfirmRow label="Driver" value={driverName} />
        <ConfirmRow label="Loading Location" value={loading.location || pickup} />
        <ConfirmRow label="Current Status" value={status.replace(/_/g, ' ')} />
        <ConfirmRow label="New Status" value="LOADED / WAITING FOR DISPATCH" />
        {facts.qty !== '' ? (
          <ConfirmRow
            label="Actual Quantity"
            value={`${facts.qty}${facts.unit ? ` ${facts.unit}` : ''}`.trim()}
          />
        ) : null}
        {facts.weight !== '' ? (
          <ConfirmRow label="Actual Weight" value={`${facts.weight} kg`} />
        ) : null}
        {facts.loadedBy ? <ConfirmRow label="Loaded By" value={facts.loadedBy} /> : null}

        <Notice tone="info" title="What happens when you confirm">
          The trip moves AT_LOADING_POINT → LOADED, the loading facts are recorded, and a
          "Loaded" movement-history entry plus an audit entry are written in the same database
          transaction. Dispatch recalculates immediately afterwards.
        </Notice>
      </ConfirmModal>
    </>
  );
}
