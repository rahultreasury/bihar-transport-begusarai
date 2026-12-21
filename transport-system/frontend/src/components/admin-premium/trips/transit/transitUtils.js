/**
 * transitUtils.js
 * ---------------------------------------------------------------------------
 * Pure helpers shared by the Transit workspace components.
 *
 * Everything here is presentation-only: date formatting, semantic colour
 * tokens, lifecycle step derivation and timeline-event classification. No
 * helper invents a position, a distance or an ETA — missing values stay
 * missing and the components render an explicit empty state.
 */

export const cx = (...parts) => parts.filter(Boolean).join(' ');

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const pad2 = (n) => String(n).padStart(2, '0');

function toDate(value) {
  if (!value) return null;
  const d = value instanceof Date ? value : new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** 17 Dec 2026 */
export function formatDate(value) {
  const d = toDate(value);
  if (!d) return null;
  return `${pad2(d.getDate())} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
}

/** 02:52 pm */
export function formatTime(value) {
  const d = toDate(value);
  if (!d) return null;
  const hours24 = d.getHours();
  const hours12 = hours24 % 12 || 12;
  const suffix = hours24 >= 12 ? 'pm' : 'am';
  return `${pad2(hours12)}:${pad2(d.getMinutes())} ${suffix}`;
}

/** 17 Dec 2026 · 02:52 pm */
export function formatDateTime(value) {
  const d = toDate(value);
  if (!d) return null;
  return `${formatDate(d)} · ${formatTime(d)}`;
}

/** Local calendar-day key used to group timeline rows. */
export function dateKey(value) {
  const d = toDate(value);
  if (!d) return 'unknown';
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

/** Compact elapsed duration such as "2d 4h", "3h 12m", "45m". */
export function timeSince(value) {
  const d = toDate(value);
  if (!d) return null;
  const diff = Date.now() - d.getTime();
  if (!Number.isFinite(diff) || diff < 0) return null;
  const minutes = Math.floor(diff / 60000);
  if (minutes < 1) return '< 1m';
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h${minutes % 60 ? ` ${minutes % 60}m` : ''}`;
  const days = Math.floor(hours / 24);
  return `${days}d${hours % 24 ? ` ${hours % 24}h` : ''}`;
}

/** Convert an ISO timestamp into a value the datetime-local input accepts. */
export function toDateTimeLocalValue(value) {
  const d = toDate(value);
  if (!d) return '';
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}T${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

/**
 * Clean up locations that were concatenated from address + city fields:
 *   • an entire repeated address block is collapsed to one copy
 *   • a trailing repeat of an earlier part (e.g. appended city) is dropped
 *   • consecutive duplicate parts are removed
 */
export function dedupeLocation(value) {
  const s = String(value || '').trim();
  if (!s) return '';
  let parts = s.split(',').map((part) => part.trim()).filter(Boolean);

  if (parts.length >= 4 && parts.length % 2 === 0) {
    const half = parts.length / 2;
    const first = parts.slice(0, half).join(',').toLowerCase();
    const second = parts.slice(half).join(',').toLowerCase();
    if (first === second) parts = parts.slice(0, half);
  }

  while (parts.length > 1) {
    const last = parts[parts.length - 1].toLowerCase();
    const repeatedEarlier = parts.slice(0, -1).some((part) => part.toLowerCase() === last);
    if (!repeatedEarlier) break;
    parts = parts.slice(0, -1);
  }

  const unique = [];
  for (const part of parts) {
    if (!unique.length || unique[unique.length - 1].toLowerCase() !== part.toLowerCase()) {
      unique.push(part);
    }
  }
  return unique.join(', ');
}

/** Safe JSON parse for timeline metadata (string in DB, object in tests). */
export function parseMetadata(value) {
  if (!value) return {};
  if (typeof value === 'object') return value;
  try {
    const parsed = JSON.parse(value);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

/* ── Semantic colour tokens ──────────────────────────────────────────────── */

export const PILL_TONE = {
  amber: 'border-[#FDE68A] bg-[#FEF3C7] text-[#92400E]',
  blue: 'border-[#BFDBFE] bg-[#EFF6FF] text-[#1D4ED8]',
  emerald: 'border-[#A7F3D0] bg-[#ECFDF5] text-[#047857]',
  red: 'border-[#FECACA] bg-[#FEF2F2] text-[#B91C1C]',
  indigo: 'border-[#C7D2FE] bg-[#EEF2FF] text-[#4338CA]',
  teal: 'border-[#99F6E4] bg-[#F0FDFA] text-[#0F766E]',
  slate: 'border-[#E2E8F0] bg-[#F8FAFC] text-[#475569]',
};

export const DOT_TONE = {
  amber: 'bg-[#F59E0B]',
  blue: 'bg-[#2563EB]',
  emerald: 'bg-[#10B981]',
  red: 'bg-[#EF4444]',
  indigo: 'bg-[#6366F1]',
  teal: 'bg-[#0D9488]',
  slate: 'bg-[#94A3B8]',
};

export const SOFT_TONE = {
  amber: 'border-[#FDE68A] bg-[#FFFBEB] text-[#B45309]',
  blue: 'border-[#BFDBFE] bg-[#EFF6FF] text-[#2563EB]',
  emerald: 'border-[#A7F3D0] bg-[#ECFDF5] text-[#047857]',
  red: 'border-[#FECACA] bg-[#FEF2F2] text-[#B91C1C]',
  indigo: 'border-[#C7D2FE] bg-[#EEF2FF] text-[#4338CA]',
  teal: 'border-[#99F6E4] bg-[#F0FDFA] text-[#0F766E]',
  slate: 'border-[#E2E8F0] bg-[#F8FAFC] text-[#475569]',
};

export const ICON_CHIP_TONE = {
  amber: 'bg-[#FEF3C7] text-[#92400E]',
  blue: 'bg-[#EFF6FF] text-[#2563EB]',
  emerald: 'bg-[#ECFDF5] text-[#047857]',
  red: 'bg-[#FEF2F2] text-[#B91C1C]',
  indigo: 'bg-[#EEF2FF] text-[#4338CA]',
  teal: 'bg-[#F0FDFA] text-[#0F766E]',
  slate: 'bg-[#F8FAFC] text-[#475569]',
};

/** Human status label + semantic tone for a TripStatus value. */
export function getStatusMeta(status) {
  const s = String(status || '').toUpperCase();
  switch (s) {
    case 'DISPATCHED':
      return { label: 'Dispatched', tone: 'amber' };
    case 'IN_TRANSIT':
      return { label: 'In Transit', tone: 'blue' };
    case 'DELIVERED':
      return { label: 'Delivered', tone: 'emerald' };
    case 'COMPLETED':
      return { label: 'Completed', tone: 'emerald' };
    case 'CANCELLED':
      return { label: 'Cancelled', tone: 'red' };
    case 'LOADED':
      return { label: 'Loaded', tone: 'indigo' };
    case 'AT_LOADING_POINT':
      return { label: 'At Loading Point', tone: 'blue' };
    case 'TO_LOADING_POINT':
      return { label: 'To Loading Point', tone: 'blue' };
    case 'ASSIGNED':
      return { label: 'Assigned', tone: 'slate' };
    case 'PENDING':
      return { label: 'Pending', tone: 'slate' };
    default:
      return {
        label: s
          ? s.replace(/_/g, ' ').toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase())
          : 'Unknown',
        tone: 'slate',
      };
  }
}

/** Status pill shown in the workspace: "Arrived" when arrival is recorded but delivery is not. */
export function getEffectiveStatusMeta(trip, transit) {
  const rawStatus = String(transit?.status || trip?.status || '').toUpperCase();
  if (trip?.arrived_at_destination_at && ['IN_TRANSIT', 'DISPATCHED'].includes(rawStatus)) {
    return { label: 'Arrived at Destination', tone: 'emerald', rawStatus };
  }
  return { ...getStatusMeta(rawStatus), rawStatus };
}

/* ── Lifecycle derivation ────────────────────────────────────────────────── */

/** Find the timestamp of the timeline event that transitioned to `toStatus`. */
export function findTransitionAt(events, toStatus) {
  const target = String(toStatus || '').toUpperCase();
  for (const event of events || []) {
    const meta = parseMetadata(event?.metadata);
    if (meta && String(meta.to || '').toUpperCase() === target && event?.created_at) {
      return event.created_at;
    }
    const desc = String(event?.description || '');
    if (desc.includes(`→ ${target}`) || desc.includes(`-> ${target}`)) {
      return event?.created_at || null;
    }
  }
  return null;
}

/**
 * The four-step lifecycle rail: Loaded → Dispatched → In Transit → Arrived / Delivery.
 * State is derived from the authoritative trip status plus recorded timestamps,
 * never assumed from the current page.
 */
export function buildLifecycle(trip, transit) {
  const events = transit?.movement_history || [];
  const status = String(transit?.status || trip?.status || '').toUpperCase();
  const dispatchedAt = transit?.dispatch?.dispatched_at || trip?.dispatched_at || null;
  const loadedAt = trip?.loading_completed_at || null;
  const arrivedAt = trip?.arrived_at_destination_at || null;
  const deliveredAt = trip?.trip_delivered_date || trip?.completed_at || null;
  const transitStartedAt = findTransitionAt(events, 'IN_TRANSIT');
  const delivered = ['DELIVERED', 'COMPLETED'].includes(status);
  const dispatchReached = ['DISPATCHED', 'IN_TRANSIT', 'DELIVERED', 'COMPLETED'].includes(status) || Boolean(dispatchedAt);
  const transitStarted = ['IN_TRANSIT', 'DELIVERED', 'COMPLETED'].includes(status) || Boolean(transitStartedAt);
  const arrived = Boolean(arrivedAt) || delivered;

  let loadedState = 'pending';
  if (dispatchReached || loadedAt) loadedState = 'done';
  else if (['LOADED', 'AT_LOADING_POINT', 'TO_LOADING_POINT'].includes(status)) loadedState = 'active';

  let dispatchedState = 'pending';
  if (status === 'DISPATCHED') dispatchedState = 'active';
  else if (transitStarted || delivered) dispatchedState = 'done';
  else if (dispatchReached) dispatchedState = 'active';

  let inTransitState = 'pending';
  if (arrived) inTransitState = 'done';
  else if (status === 'IN_TRANSIT') inTransitState = 'active';

  let arrivedState = 'pending';
  if (delivered) arrivedState = 'done';
  else if (arrived) arrivedState = 'active';

  return {
    status,
    dispatchedAt,
    expectedDelivery: transit?.trip?.expected_delivery_date || trip?.expected_delivery_date || null,
    steps: [
      { key: 'loaded', label: 'Loaded', state: loadedState, at: loadedAt },
      { key: 'dispatched', label: 'Dispatched', state: dispatchedState, at: status === 'DISPATCHED' ? dispatchedAt : null },
      { key: 'transit', label: 'In Transit', state: inTransitState, at: status === 'IN_TRANSIT' && !arrived ? (transitStartedAt || dispatchedAt) : null },
      { key: 'arrived', label: 'Arrived / Delivery', state: arrivedState, at: arrivedState === 'active' ? arrivedAt : null },
    ],
  };
}

/* ── Timeline classification ─────────────────────────────────────────────── */

const DOC_RE = /(document|lr_gr|eway_?bill|e_way_bill|invoice|pod|bill_of_supply|insurance)/i;
const INCIDENT_RE = /(incident)/i;
const TRACKING_RE = /(movement_|tracking|vehicle_changed|vehicle_change|assignment_changed|location)/i;
const DELIVERY_RE = /(arrived_destination|delivered|trip_completed|completed|pod_verified)/i;

const DOC_TYPE_LABELS = {
  LR: 'LR',
  GR: 'GR',
  E_WAY_BILL: 'E-Way Bill',
  EWAY_BILL: 'E-Way Bill',
  EWAYBILL: 'E-Way Bill',
  INVOICE: 'Invoice',
  POD: 'POD',
  INSURANCE: 'Insurance',
  BILL_OF_SUPPLY: 'Bill of Supply',
  OTHER: 'Other document',
};

function normaliseDocLabel(raw) {
  const key = String(raw || '').trim().replace(/[\s-]+/g, '_').toUpperCase();
  if (DOC_TYPE_LABELS[key]) return DOC_TYPE_LABELS[key];
  if (/^E_?WAY_?BILL$/i.test(key)) return 'E-Way Bill';
  return String(raw || 'Document').trim();
}

function formatDocSubject(subject) {
  const s = String(subject || '').trim();
  if (!s) return 'Document';
  const upper = s.toUpperCase();
  if (DOC_TYPE_LABELS[upper]) return DOC_TYPE_LABELS[upper];
  // "E_WAY_BILL 3214100" style
  const spaced = s.match(/^([A-Z_]+)\s+(.+)$/);
  if (spaced && DOC_TYPE_LABELS[spaced[1].toUpperCase()]) {
    return `${DOC_TYPE_LABELS[spaced[1].toUpperCase()]} ${spaced[2]}`;
  }
  return s.replace(/_/g, ' ');
}

/** Colour for a document status label (PRESENT, PENDING, MISSING...). */
export function docStatusTone(status) {
  const s = String(status || '').toUpperCase();
  if (['PRESENT', 'VERIFIED', 'VALID', 'ACTIVE', 'RECEIVED', 'APPROVED', 'UPLOADED', 'COMPLETED'].includes(s)) return 'emerald';
  if (['MISSING', 'EXPIRED', 'REJECTED', 'FAILED', 'NOT_AVAILABLE'].includes(s)) return 'red';
  if (['PENDING', 'EXPIRING', 'EXPIRING_SOON', 'PARTIAL', 'WARNING'].includes(s)) return 'amber';
  return 'indigo';
}

/**
 * Turn one raw `trip_timeline` row into a view model for the timeline.
 * Every row keeps a category in `bucket`: 'milestone' | 'document' | 'tracking'.
 * Incidents live in the "Tracking / Incidents" filter bucket and use red tone.
 */
export function classifyEvent(event, index = 0) {
  const type = String(event?.event_type || '');
  const lower = type.toLowerCase();
  const desc = String(event?.description || '').trim() || 'Trip activity';
  const meta = parseMetadata(event?.metadata);
  const base = {
    id: event?.timeline_id ?? `${type}-${event?.created_at || index}-${index}`,
    event,
    createdAt: event?.created_at || null,
    description: desc,
    tone: 'blue',
    kindLabel: 'Update',
    bucket: 'milestone',
  };

  if (INCIDENT_RE.test(lower)) {
    const resolved = /resolved/i.test(lower) || /resolved/i.test(desc);
    return {
      ...base,
      tone: 'red',
      kindLabel: resolved ? 'Incident Resolved' : 'Incident',
      bucket: 'tracking',
    };
  }

  if (DOC_RE.test(lower)) {
    const recorded = desc.match(/^(.*?)\s+(document\s+)?(recorded|updated|verified|uploaded|removed)\b:?\s*(.*)$/i);
    const subjectRaw = recorded ? recorded[1].trim() : '';
    const docWord = recorded && recorded[2] ? 'document ' : '';
    const action = recorded ? recorded[3].toLowerCase() : '';
    const suffix = recorded ? recorded[4].trim() : '';

    const metaType = meta?.document_type || meta?.doc_type || meta?.type || '';
    const metaRef = meta?.reference_number || meta?.document_number || meta?.lr_gr_number
      || meta?.eway_bill_number || meta?.invoice_number || meta?.number || '';
    const metaStatus = meta?.document_status || meta?.status || '';

    // Try to recover a document label/number from the description.
    let highlight = subjectRaw ? formatDocSubject(subjectRaw) : '';
    if (!highlight && metaType) highlight = normaliseDocLabel(metaType);
    if (!highlight) highlight = 'Document';
    if (metaRef && !highlight.includes(String(metaRef))) {
      // Only append the reference when the description did not already carry it.
      const cleanRef = String(metaRef).trim();
      if (cleanRef) highlight = `${highlight} ${cleanRef}`;
    }

    let status = suffix || metaStatus || '';
    // Strip surrounding punctuation from status tokens.
    status = String(status).replace(/[.]+$/, '').trim();
    if (status && !/^[A-Z0-9 _-]+$/i.test(status)) {
      // A sentence tail is not a status pill; keep it as extra text instead.
      status = metaStatus || '';
    }

    const docType = metaType
      ? normaliseDocLabel(metaType)
      : normaliseDocLabel((highlight.match(/^(LR|GR|E-?Way Bill|Invoice|POD|Insurance|Other)/i) || [])[0] || 'Document');

    return {
      ...base,
      tone: 'indigo',
      kindLabel: 'Document',
      bucket: 'document',
      doc: {
        highlight,
        docType,
        docWord,
        action,
        status: status ? String(status).toUpperCase() : '',
        statusTone: docStatusTone(status),
        rawTail: suffix && status ? '' : suffix,
        parsed: Boolean(recorded),
      },
    };
  }

  if (TRACKING_RE.test(lower)) {
    const isVehicleChange = /vehicle_change|vehicle_changed|assignment_changed/.test(lower);
    return {
      ...base,
      tone: isVehicleChange ? 'amber' : 'blue',
      kindLabel: isVehicleChange ? 'Vehicle' : 'Tracking',
      bucket: 'tracking',
    };
  }

  // Explicit loading / dispatch events. Checked before the generic description
  // fallback so "Loading completed …" stays an amber loading milestone.
  if (/loading/.test(lower)) {
    return { ...base, tone: 'amber', kindLabel: 'Loading', bucket: 'milestone' };
  }
  if (/dispatched|dispatch/.test(lower)) {
    return { ...base, tone: 'amber', kindLabel: 'Dispatch', bucket: 'milestone' };
  }

  if (/status_changed/.test(lower)) {
    const to = String(meta?.to || '').toUpperCase();
    if (['DELIVERED', 'COMPLETED'].includes(to) || /delivered|arrived/i.test(desc)) {
      return { ...base, tone: 'emerald', kindLabel: 'Delivery', bucket: 'milestone' };
    }
    if (['IN_TRANSIT'].includes(to) || /transit/i.test(desc)) {
      return { ...base, tone: 'blue', kindLabel: 'Transit', bucket: 'milestone' };
    }
    if (['DISPATCHED', 'LOADED'].includes(to) || /dispatch|load/i.test(desc)) {
      return { ...base, tone: 'amber', kindLabel: 'Dispatch', bucket: 'milestone' };
    }
  }

  if (DELIVERY_RE.test(lower) || /\bdelivered\b|\barrived\b/i.test(desc)) {
    return { ...base, tone: 'emerald', kindLabel: 'Delivery', bucket: 'milestone' };
  }

  if (/\bdispatched\b/i.test(desc)) {
    return { ...base, tone: 'amber', kindLabel: 'Dispatch', bucket: 'milestone' };
  }

  return base;
}

export const TIMELINE_FILTERS = [
  { key: 'all', label: 'All' },
  { key: 'milestone', label: 'Milestones' },
  { key: 'document', label: 'Documents' },
  { key: 'tracking', label: 'Tracking / Incidents' },
];
