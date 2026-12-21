/**
 * tripProcessModel.js
 * ---------------------------------------------------------------------------
 * ONE TRIP, MANY OPERATIONAL WORKSPACES — the pure model behind it.
 *
 * THE PROBLEM THIS ENCODES
 *   The Trip is the master record, but "where is this consignment now?" and
 *   "what can I do about loading right now?" are different questions. Rendering
 *   one page for both is what made every step in the process stepper look like it
 *   did nothing.
 *
 *   So: the Trip is addressed by ONE id, and the PROCESS is addressed by a second
 *   segment. `/admin/trips/1094/loading` and `/admin/trips/1094/pod` are the same
 *   trip, seen through different work.
 *
 * WHAT IS DECIDED HERE, AND WHERE IT COMES FROM
 *   Stage ORDER and reachability are read from the server's own lifecycle
 *   projection (`tripStagePolicy` via `GET /trips/:id/workflow`) — never
 *   re-derived here. A Trip status already decides which stage is current and
 *   which is next; this module only labels and arranges what the server said.
 *
 *   A STAGE IS ALWAYS REACHABLE. Clicking a future stage opens THAT stage and
 *   says "not started", with its prerequisites listed. It is never redirected
 *   back to the current stage, because silently showing the Loading page when
 *   the operator asked for Delivery is the exact confusion being removed.
 *
 *   ACTIONS ARE NOT. A control is enabled only when the server's own readiness
 *   check allows it. This module never invents permission.
 *
 * PURE. No React, no fetch — so the rules are unit tested directly.
 */

/** The processes, in operational order. The URL segment IS the key. */
export const TRIP_PROCESSES = Object.freeze([
  { key: 'vehicle', label: 'Vehicle', short: 'Vehicle', title: 'Vehicle Hiring' },
  { key: 'loading', label: 'Loading', short: 'Loading', title: 'Loading Workspace' },
  { key: 'dispatch', label: 'Dispatch', short: 'Dispatch', title: 'Dispatch Workspace' },
  { key: 'transit', label: 'Transit', short: 'Transit', title: 'Transit & Tracking' },
  { key: 'delivery', label: 'Delivery', short: 'Delivery', title: 'Delivery Workspace' },
  { key: 'pod', label: 'POD', short: 'POD', title: 'Proof of Delivery' },
  { key: 'completed', label: 'Completed', short: 'Completed', title: 'Trip Completion Summary' },
]);

/** How a stage relates to the trip RIGHT NOW. */
export const STAGE_STATE = Object.freeze({
  DONE: 'done',
  CURRENT: 'current',
  UPCOMING: 'upcoming',
});

/**
 * THE TEN LIFECYCLE STAGES — the single source of stage keys, labels and
 * order for BOTH timelines (OrderLifecycle and the Trip Lifecycle bar).
 */
export const LIFECYCLE_STAGES = Object.freeze([
  { key: 'ENQUIRY', label: 'Enquiry', short: 'Enquiry' },
  { key: 'QUOTATION', label: 'Quote', short: 'Quote' },
  { key: 'ORDER_CONFIRMED', label: 'Confirmed', short: 'Confirmed' },
  { key: 'VEHICLE_HIRED', label: 'Vehicle', short: 'Vehicle' },
  { key: 'LOADING', label: 'Loading', short: 'Loading' },
  { key: 'DISPATCH', label: 'Dispatch', short: 'Dispatch' },
  { key: 'TRANSIT', label: 'Transit', short: 'Transit' },
  { key: 'DELIVERY', label: 'Delivery', short: 'Delivery' },
  { key: 'POD', label: 'POD', short: 'POD' },
  { key: 'COMPLETED', label: 'Completed', short: 'Completed' },
]);

export const LIFECYCLE_STAGE_INDEX = Object.freeze(
  LIFECYCLE_STAGES.reduce((acc, stage, index) => {
    acc[stage.key] = index;
    return acc;
  }, {}),
);

/**
 * THE shared Trip status → displayed lifecycle stage mapping.
 *
 * DISPATCHED is deliberately displayed as Dispatch COMPLETED + Transit
 * ACTIVE/READY: dispatch is recorded, and the consignment is now on the
 * transit stage waiting for "Start Transit". The backend keeps its canonical
 * status→stage projection (TripStagePolicy) for state machine/API tests; this
 * mapping only normalises what the two frontend timelines show so they can
 * never disagree.
 */
export const LIFECYCLE_STATUS_TO_STAGE = Object.freeze({
  PENDING: 'VEHICLE_HIRED',
  ASSIGNED: 'VEHICLE_HIRED',
  TO_LOADING_POINT: 'LOADING',
  AT_LOADING_POINT: 'LOADING',
  LOADED: 'LOADING',
  DISPATCHED: 'TRANSIT',
  IN_TRANSIT: 'TRANSIT',
  DELIVERED: 'POD',
  COMPLETED: 'COMPLETED',
  CANCELLED: 'COMPLETED',
});

export const LIFECYCLE_STAGE_REQUIREMENTS = Object.freeze({
  ENQUIRY: 'Create or open the enquiry for this consignment',
  QUOTATION: 'Send the quotation rate and receive customer acceptance',
  ORDER_CONFIRMED: 'The quote must be accepted and the order confirmed',
  VEHICLE_HIRED: 'Confirm the order and hire a vehicle with driver first',
  LOADING: 'The vehicle must be hired and sent to the loading point first',
  DISPATCH: 'Loading must be completed before the vehicle can be dispatched',
  TRANSIT: 'Transit starts after the vehicle is dispatched',
  DELIVERY: 'Delivery opens once the vehicle is in transit',
  POD: 'Proof of delivery opens after the consignment is delivered',
  COMPLETED: 'The trip completes after delivery and, where required, POD',
});

const LIFECYCLE_STAGE_TO_TAB = Object.freeze({
  ENQUIRY: 'overview',
  QUOTATION: 'overview',
  ORDER_CONFIRMED: 'overview',
  VEHICLE_HIRED: 'vehicle',
  LOADING: 'loading',
  DISPATCH: 'dispatch',
  TRANSIT: 'transit',
  DELIVERY: 'delivery',
  POD: 'pod',
  COMPLETED: 'pod',
});

export const LIFECYCLE_STAGE_GOTO = Object.freeze({
  ENQUIRY: { kind: 'enquiry' },
  QUOTATION: { kind: 'enquiry', anchor: 'quote' },
  ORDER_CONFIRMED: { kind: 'overview' },
  VEHICLE_HIRED: { kind: 'vehicle_hire' },
  LOADING: { kind: 'trip_tab', tab: 'loading' },
  DISPATCH: { kind: 'trip_tab', tab: 'dispatch' },
  TRANSIT: { kind: 'trip_tab', tab: 'transit' },
  DELIVERY: { kind: 'trip_tab', tab: 'delivery' },
  POD: { kind: 'trip_tab', tab: 'pod' },
  COMPLETED: { kind: 'trip_tab', tab: 'summary' },
});

/** Which central Trip Detail Workspace tab owns a lifecycle stage. */
export function lifecycleStageTab(key) {
  const stageKey = normalizeLifecycleStageKey(key);
  return LIFECYCLE_STAGE_TO_TAB[stageKey] || null;
}

const TAB_TO_STAGE = Object.freeze({
  loading: 'LOADING',
  dispatch: 'DISPATCH',
  tracking: 'TRANSIT',
  transit: 'TRANSIT',
  delivery: 'DELIVERY',
  pod: 'POD',
  summary: 'COMPLETED',
  completed: 'COMPLETED',
  overview: 'ORDER_CONFIRMED',
});

/** Normalise legacy/alias stage names to the canonical ten-stage key. */
export function normalizeLifecycleStageKey(value) {
  const raw = String(value || '').trim().toUpperCase().replace(/[\s-]+/g, '_');
  if (!raw) return '';
  if (raw === 'QUOTE') return 'QUOTATION';
  if (raw === 'CONFIRMED' || raw === 'ORDER_CONFIRMED') return 'ORDER_CONFIRMED';
  if (raw === 'VEHICLE' || raw === 'VEHICLE_HIRE' || raw === 'VEHICLE_HIRED') return 'VEHICLE_HIRED';
  if (raw === 'TRACKING') return 'TRANSIT';
  if (raw === 'SUMMARY' || raw === 'COMPLETE' || raw === 'COMPLETED') return 'COMPLETED';
  return raw;
}

/** Canonical click destination descriptor for a stage key. */
export function lifecycleStageGoto(key) {
  const stageKey = normalizeLifecycleStageKey(key);
  const goto = LIFECYCLE_STAGE_GOTO[stageKey];
  return goto ? { ...goto } : { kind: 'overview', stage: stageKey || null };
}

/** URL for a lifecycle stage — ONE place every timeline link is built. */
export function lifecycleStageHref(tripId, key, trip = null) {
  const stageKey = normalizeLifecycleStageKey(key);
  const id = tripId ?? trip?.trip_id ?? trip?.id ?? '';
  const bookingRef =
    trip?.booking?.booking_number
    || trip?.booking_number
    || trip?.booking_reference
    || trip?.reference_code
    || null;
  const enquiryId = trip?.enquiry_id || trip?.enquiry?.enquiry_id || null;

  switch (stageKey) {
    case 'ENQUIRY':
      if (enquiryId) return `/admin/enquiries/${encodeURIComponent(enquiryId)}`;
      if (bookingRef) return `/admin/bookings/${encodeURIComponent(bookingRef)}?stage=ENQUIRY`;
      return `/admin/trips/${id}?tab=overview&stage=ENQUIRY`;
    case 'QUOTATION':
      if (enquiryId) return `/admin/enquiries/${encodeURIComponent(enquiryId)}?stage=quote`;
      if (bookingRef) return `/admin/bookings/${encodeURIComponent(bookingRef)}?stage=QUOTATION`;
      return `/admin/trips/${id}?tab=overview&stage=QUOTATION`;
    case 'ORDER_CONFIRMED':
      if (bookingRef) return `/admin/bookings/${encodeURIComponent(bookingRef)}?stage=ORDER_CONFIRMED`;
      return `/admin/trips/${id}?tab=overview&stage=ORDER_CONFIRMED`;
    case 'VEHICLE_HIRED':
      return `/admin/trips/${id}/vehicle`;
    case 'LOADING':
      return `/admin/trips/${id}/loading`;
    case 'DISPATCH':
      return `/admin/trips/${id}/dispatch`;
    case 'TRANSIT':
      return `/admin/trips/${id}/transit`;
    case 'DELIVERY':
      return `/admin/trips/${id}/delivery`;
    case 'POD':
      return `/admin/trips/${id}/pod`;
    case 'COMPLETED':
      return `/admin/trips/${id}/completed`;
    default:
      // Unknown stage keys still open a real panel instead of doing nothing or
      // silently falling back to Loading.
      return `/admin/trips/${id}?tab=overview&stage=${encodeURIComponent(stageKey || 'UNKNOWN')}`;
  }
}

/** Resolve the stage key that represents "now" for a status/server rail. */
export function lifecycleCurrentStageKey({ status, stages = [], currentStageKey = null } = {}) {
  const rawStatus = String(status ?? '').trim().toUpperCase();
  if (rawStatus && LIFECYCLE_STATUS_TO_STAGE[rawStatus]) {
    return LIFECYCLE_STATUS_TO_STAGE[rawStatus];
  }

  const normalised = normalizeLifecycleStageKey(currentStageKey);
  if (normalised && LIFECYCLE_STAGE_INDEX[normalised] !== undefined) {
    return normalised;
  }

  const list = Array.isArray(stages) ? stages : [];
  const stateOf = (s) => String(s?.state || '').toLowerCase();
  const current = list.find((s) => stateOf(s) === 'current' || stateOf(s) === 'active');
  if (current?.key) return normalizeLifecycleStageKey(current.key);
  const available = list.find((s) => stateOf(s) === 'available');
  if (available?.key) return normalizeLifecycleStageKey(available.key);
  return null;
}

/**
 * Build the normalised ten-stage rail shared by OrderLifecycle and the
 * TRIP LIFECYCLE bar.
 *
 * Every node is always navigable (`clickable: true`). State only controls the
 * visual treatment and the preview banner — it never blocks a click.
 */
export function resolveLifecycleStages({
  status = null,
  currentStageKey = null,
  stages = null,
  resolvedStages = null,
  nextAction = null,
  tripId = null,
  trip = null,
  loadingComplete = false,
  blocked = false,
  currentStageLabel = null,
} = {}) {
  const serverList = Array.isArray(stages) ? stages : [];
  const resolvedList = Array.isArray(resolvedStages) ? resolvedStages : [];
  const sourceList = serverList.length ? serverList : resolvedList;

  const byKey = new Map();
  for (const item of sourceList) {
    if (!item?.key) continue;
    byKey.set(normalizeLifecycleStageKey(item.key), item);
  }

  const rawStatus = String(status ?? '').trim().toUpperCase() || null;
  let currentKey = rawStatus && LIFECYCLE_STATUS_TO_STAGE[rawStatus]
    ? LIFECYCLE_STATUS_TO_STAGE[rawStatus]
    : null;

  if (!currentKey) {
    const explicit = normalizeLifecycleStageKey(currentStageKey);
    if (explicit && LIFECYCLE_STAGE_INDEX[explicit] !== undefined) currentKey = explicit;
  }

  if (!currentKey && sourceList.length) {
    const allUnavailable = sourceList.every(
      (s) => String(s?.state || '').toLowerCase() === 'unavailable',
    );
    if (!allUnavailable) {
      const stateOf = (s) => String(s?.state || '').toLowerCase();
      const current = sourceList.find((s) => stateOf(s) === 'current' || stateOf(s) === 'active');
      const available = sourceList.find((s) => stateOf(s) === 'available');
      const candidate = current || available;
      if (candidate?.key) {
        const key = normalizeLifecycleStageKey(candidate.key);
        if (LIFECYCLE_STAGE_INDEX[key] !== undefined) currentKey = key;
      }
    }
  }

  if (!currentKey && resolvedList.length) {
    const current = resolvedList.find((s) => String(s?.state || '').toLowerCase() === 'current');
    if (current?.key) currentKey = normalizeLifecycleStageKey(current.key);
  }

  const currentIndex = currentKey ? LIFECYCLE_STAGE_INDEX[currentKey] : -1;
  const actionStage = normalizeLifecycleStageKey(nextAction?.stage || '');
  const serverAvailableKey = (() => {
    const available = sourceList.find(
      (s) => String(s?.state || '').toLowerCase() === 'available',
    );
    return available?.key ? normalizeLifecycleStageKey(available.key) : '';
  })();
  const readyStageKey = LIFECYCLE_STAGE_INDEX[actionStage] !== undefined
    ? actionStage
    : (LIFECYCLE_STAGE_INDEX[serverAvailableKey] !== undefined ? serverAvailableKey : '');

  const inFlight = Boolean(loadingComplete); // kept for callers; display comes from status
  void inFlight;

  const nodes = LIFECYCLE_STAGES.map((def, idx) => {
    const srv = byKey.get(def.key) || null;
    const srvState = String(srv?.state || '').toLowerCase();
    let state;

    if (currentKey && currentIndex >= 0) {
      if (def.key === currentKey) {
        state = blocked ? 'blocked' : 'current';
      } else if (idx < currentIndex) {
        state = srvState === 'skipped' ? 'skipped' : 'done';
      } else if (readyStageKey && def.key === readyStageKey && idx > currentIndex) {
        state = 'available';
      } else if (srvState === 'available' && idx > currentIndex) {
        state = 'available';
      } else {
        state = 'locked';
      }
    } else if (srv) {
      // No status/current stage to derive from: preserve the server/resolved
      // rail's states exactly (including 'unavailable' for orders with no trip).
      if (srvState === 'completed') state = 'done';
      else if (srvState === 'active') state = 'current';
      else if (srvState) state = srvState;
      else state = 'locked';
      if (blocked && state === 'current') state = 'blocked';
    } else {
      state = 'locked';
    }

    const isLockedLike = ['locked', 'upcoming', 'unavailable', 'blocked'].includes(state);
    const requirement = isLockedLike
      ? (srv?.requirement || LIFECYCLE_STAGE_REQUIREMENTS[def.key] || null)
      : null;

    return {
      ...def,
      state,
      active: state === 'current',
      ready: state === 'current' || state === 'available',
      completed: state === 'done',
      clickable: true,
      goto: lifecycleStageGoto(def.key),
      href: lifecycleStageHref(tripId, def.key, trip),
      requirement,
      serverState: srv?.state || null,
    };
  });

  const resolvedLabel =
    currentKey
      ? (LIFECYCLE_STAGES.find((s) => s.key === currentKey)?.label || currentKey)
      : (currentStageLabel || '');

  return {
    status: rawStatus,
    stages: nodes,
    currentStageKey: currentKey,
    currentStageLabel: resolvedLabel,
    currentIndex,
    nextAction: nextAction || null,
  };
}

/**
 * Hover tooltip copy for a lifecycle stage.
 *
 * A prerequisite ("Required before starting: ...") is only useful while the
 * stage is still locked. Once the stage is current/available/done, the
 * prerequisite is already satisfied — show how to open the workspace instead.
 */
export function lifecycleStageTooltip(stage) {
  if (!stage) return '';
  const state = String(stage.state || '').toLowerCase();
  const label = stage.label || stage.short || stage.key || 'Stage';
  const isTransit =
    String(stage.key || '').toUpperCase() === 'TRANSIT'
    || stage.goto?.tab === 'transit'
    || stage.goto?.tab === 'tracking';
  const lockedLike = ['locked', 'upcoming', 'unavailable', 'blocked'].includes(state);

  if (lockedLike) {
    return stage.requirement
      ? `${label}\nRequired before starting: ${stage.requirement}`
      : `${label}\nOpen ${label} workspace`;
  }
  if (isTransit) {
    return state === 'done'
      ? `${label}\nOpen Transit & tracking workspace`
      : `${label}\nReady to start transit — Open Transit & tracking workspace`;
  }
  if (state === 'done') return `${label}\nOpen ${label} workspace`;
  if (state === 'current' || state === 'available') {
    return `${label}\nReady to start ${String(label).toLowerCase()} — open ${label} workspace`;
  }
  return `${label}\nOpen ${label} workspace`;
}

/** Translate a server goto descriptor to a canonical stage key. */
export function stageKeyFromGoto({ key = null, goto = null, action = null } = {}) {
  const actionStage = normalizeLifecycleStageKey(action?.stage);
  if (actionStage && LIFECYCLE_STAGE_INDEX[actionStage] !== undefined) return actionStage;
  const direct = normalizeLifecycleStageKey(key);
  if (direct && LIFECYCLE_STAGE_INDEX[direct] !== undefined) return direct;
  if (goto?.kind === 'trip_tab') {
    const tab = String(goto.tab || '').toLowerCase();
    if (TAB_TO_STAGE[tab]) return TAB_TO_STAGE[tab];
  }
  if (goto?.kind === 'enquiry') return goto.anchor === 'quote' ? 'QUOTATION' : 'ENQUIRY';
  if (goto?.kind === 'vehicle_hire') return 'VEHICLE_HIRED';
  if (goto?.kind === 'overview') return 'ORDER_CONFIRMED';
  return direct || '';
}

/** Every Next Action id the backend can send → the stage it opens. */
export const NEXT_ACTION_STAGE_KEY = Object.freeze({
  HIRE_VEHICLE: 'VEHICLE_HIRED',
  SEND_TO_LOADING: 'LOADING',
  ARRIVE_LOADING: 'LOADING',
  MARK_LOADED: 'LOADING',
  DISPATCH: 'DISPATCH',
  START_TRANSIT: 'TRANSIT',
  ARRIVE_DELIVERY: 'DELIVERY',
  UPLOAD_POD: 'POD',
  COMPLETE_TRIP: 'COMPLETED',
  VIEW_SUMMARY: 'COMPLETED',
  NONE: 'COMPLETED',
});

/**
 * Resolve the real view a Next Action button / lifecycle click must open.
 * Never returns null: an unknown action still opens the stage carried by the
 * server payload (or the first incomplete/current stage).
 */
export function nextActionTargetKey(action = null, fallbackStage = null) {
  const id = String(action?.id || '').trim().toUpperCase();
  if (id && NEXT_ACTION_STAGE_KEY[id]) return NEXT_ACTION_STAGE_KEY[id];
  const stage = normalizeLifecycleStageKey(action?.stage || fallbackStage);
  return stage && LIFECYCLE_STAGE_INDEX[stage] !== undefined ? stage : 'ORDER_CONFIRMED';
}

/** The full process record for a segment. */

const ORDER = TRIP_PROCESSES.map((p) => p.key);

/** Is this a process we recognise? An unknown segment must not render a page. */
export function isKnownProcess(key) {
  return ORDER.includes(String(key || '').toLowerCase());
}

/**
 * The processes the trip process page actually serves.
 *
 * The full lifecycle model above knows every process, because the stage
 * rail, `normalizeProcess` and the order/trip-master screens all describe the
 * whole journey. The process page itself is the L/D/V boundary: it
 * renders Vehicle Hire, Loading and Dispatch.
 *
 * Transit, Delivery, POD and Completion are downstream phases that ship
 * with the central Trip Detail Workspace (/admin/trips/:tripId), which
 * owns the Transit and POD tabs those phases live in. A request for one
 * of them is redirected there by the process page, never rendered here.
 */
// Vehicle Hire now ships with the reservation/hire module, so `vehicle` is a
// rendered process in this deployment alongside Loading and Dispatch.
// Transit, Delivery, POD and Completion are downstream phases of the central
// Trip Detail Workspace (/admin/trips/:tripId); the process page redirects
// those segments there and renders only the L/D/V boundary.
export const LOADING_AND_DISPATCH_ONLY = Object.freeze(new Set(['vehicle', 'loading', 'dispatch']));

/**
 * Normalise the URL segment.
 * The stepper historically used `tracking` and `summary`; both are the same
 * processes, so they resolve rather than 404. Everything else is taken as-is.
 */
export function normalizeProcess(key) {
  const k = String(key || '').toLowerCase();
  if (k === 'tracking') return 'transit';
  if (k === 'summary' || k === 'complete') return 'completed';
  // `hire` is the OLD name this workspace shipped under. It resolves to the same
  // `vehicle` process, so a bookmark or an already-shared link keeps working
  // instead of rendering "Unknown process".
  if (k === 'hire' || k === 'vehicle_hire' || k === 'vehicle-hire') return 'vehicle';
  return k;
}

/** The full process record for a segment. */
export function processMeta(key) {
  const k = normalizeProcess(key);
  return TRIP_PROCESSES.find((p) => p.key === k) || null;
}

/**
 * The stage KEY the server rail uses for a process.
 * `VEHICLE_HIRED` is the rail key for the vehicle stage.
 */
const SERVER_STAGE_FOR_PROCESS = Object.freeze({
  vehicle: 'VEHICLE_HIRED',
  loading: 'LOADING',
  dispatch: 'DISPATCH',
  transit: 'TRANSIT',
  delivery: 'DELIVERY',
  pod: 'POD',
  completed: 'COMPLETED',
});

/**
 * Locate a process within the server's stage rail.
 *
 * @param {{key:string}[]} stages  the rail nodes from `workflow.stages`
 * @param {string} processKey
 * @returns {{index:number, total:number, state:string}|null}
 */
export function locateStage(stages = [], processKey) {
  const key = normalizeProcess(processKey);
  const serverKey = SERVER_STAGE_FOR_PROCESS[key];
  if (!serverKey || !Array.isArray(stages) || stages.length === 0) return null;

  const index = stages.findIndex((s) => s.key === serverKey);
  if (index === -1) return null;

  // The SERVER says which stages are behind us. This module never re-decides
  // that from the trip status — it only reports what it was told.
  const node = stages[index];
  const state = node.state === 'done' || node.state === 'completed'
    ? STAGE_STATE.DONE
    : node.state === 'current' || node.state === 'available'
      ? STAGE_STATE.CURRENT
      : STAGE_STATE.UPCOMING;

  return { index, total: stages.length, state, requirement: node.requirement || null };
}

/**
 * The full stepper rail for a process page: every process, with its state.
 *
 * @param {object[]} stages  the rail nodes from `workflow.stages`
 * @param {string} selected  the process being viewed
 */
export function buildRail(stages = [], selected) {
  const sel = normalizeProcess(selected);
  const current = locateStage(stages, sel);

  return TRIP_PROCESSES.map((p) => {
    const at = locateStage(stages, p.key);
    const state = at?.state || STAGE_STATE.UPCOMING;
    return {
      key: p.key,
      label: p.label,
      short: p.short,
      title: p.title,
      state,
      isSelected: p.key === sel,
      // The stage BEHIND the current one is the one you would do next; that is
      // exactly what the server calls "available".
      isCurrent: current?.state === STAGE_STATE.CURRENT && p.key === sel,
      requirement: at?.requirement || null,
    };
  });
}

/**
 * HAS THIS PROCESS HAPPENED?
 *
 * Used to decide between "show the completed record" and "show NOT STARTED with
 * prerequisites". Derived from the server rail plus the trip status, and it is
 * deliberately conservative: anything it cannot prove as done is shown as not
 * started rather than assumed complete.
 */
export function isProcessComplete(tripStatus, stages, processKey) {
  const at = locateStage(stages, processKey);
  if (at?.state === STAGE_STATE.DONE) return true;

  // POD is special: the server rail has no trip_status of its own, so fall back
  // to the trip being COMPLETED, which cannot happen without the POD resolved.
  if (normalizeProcess(processKey) === 'pod') return String(tripStatus || '').toUpperCase() === 'COMPLETED';
  return false;
}

/**
 * WHY AN ACTION CANNOT RUN YET.
 *
 * @param {{ready:boolean, blockers?:Array<{code:string,message:string}>}} readiness
 *   the server's own readiness answer (dispatch/readiness, delivery/readiness)
 * @returns {string|null} a message to show, or null when it is allowed
 */
export function blockedReason(readiness) {
  if (!readiness) return null;
  if (readiness.ready === true) return null;
  const blockers = Array.isArray(readiness.blockers) ? readiness.blockers : [];
  if (blockers.length === 0) return 'The server has not cleared this step yet.';
  return blockers
    .map((b) => b?.message || b?.code)
    .filter(Boolean)
    .join(' · ');
}

/**
 * The human sentence for a future stage, so clicking one is never a dead end.
 *
 * @param {object} args
 * @param {string} args.processKey
 * @param {string} args.tripStatus
 * @param {object[]} args.stages
 * @returns {{started:boolean, headline:string, waitingFor:string|null}}
 */
export function describeProcessState({ processKey, tripStatus, stages = [] }) {
  const key = normalizeProcess(processKey);
  const meta = processMeta(key);
  const label = meta?.label || 'This step';
  const complete = isProcessComplete(tripStatus, stages, key);

  if (complete) {
    return { started: true, headline: `${label.toUpperCase()} COMPLETED`, waitingFor: null };
  }

  // What is the trip actually doing right now? That is what this stage waits on.
  const current = TRIP_PROCESSES.find((p) => locateStage(stages, p.key)?.state === STAGE_STATE.CURRENT);
  const waitingFor = current && current.key !== key ? current.label : null;

  // POD-specific: if the trip is IN_TRANSIT or beyond, POD is actionable —
  // do not show "Waiting for Transit" when the truck is already on the road.
  if (key === 'pod' && ['IN_TRANSIT', 'AT_LOADING_POINT', 'LOADED', 'DISPATCHED', 'DELIVERED', 'COMPLETED'].some((s) => String(tripStatus).toUpperCase() === s)) {
    return { started: false, headline: 'POD NOT STARTED', waitingFor: null };
  }

  return {
    started: false,
    headline: `${label.toUpperCase()} NOT STARTED`,
    waitingFor,
  };
}

/** THE URL for a process — the single place a process link is ever built. */
export function processPath(tripId, processKey) {
  const key = normalizeProcess(processKey);
  return `/admin/trips/${tripId}/${key}`;
}