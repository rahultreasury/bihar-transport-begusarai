/**
 * DispatchWorkspace.jsx
 * ============================================================================
 * The DISPATCH stage of a trip — a single, full-bleed logistics console.
 *
 * Every value comes from the real dispatch workspace payload
 * (`GET /api/trips/:id/dispatch`) and the server readiness report. Missing
 * values render as an explicit dash; no placeholder or invented figure is ever
 * substituted.
 *
 * Every control does something real:
 *   • Save Draft / Save Delivery Info       → PATCH /trips/:id/dispatch
 *                                             POST  /trips/:id/dispatch/delivery-info
 *   • Save LR/GR                            → POST  /trips/:id/dispatch/lr-gr
 *   • Save E-Way Bill Record                → POST  /trips/:id/dispatch/eway-bill
 *   • Save Insurance                        → POST  /trips/:id/dispatch/insurance
 *   • Upload Document                       → POST  /trips/:id/documents/upload
 *   • Dispatch Vehicle                      → POST  /trips/:id/dispatch
 *   • Charge ledger + Add / remove rows     → persisted with Save Draft
 *
 * The dispatch gate is decided by the SERVER (`canDispatch` below) and can
 * never be unlocked from the browser.
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  BadgeCheck,
  Ban,
  Building2,
  Check,
  CheckCircle2,
  ChevronRight,
  Circle,
  CircleAlert,
  Clock,
  FileCheck2,
  FileText,
  History as HistoryIcon,
  IdCard,
  IndianRupee,
  Info,
  Loader2,
  Lock,
  MapPin,
  Package,
  Phone,
  Plus,
  Receipt,
  Route as RouteIcon,
  Save,
  ShieldCheck,
  Trash2,
  Truck,
  UploadCloud,
  UserRound,
  Wallet,
  X,
  XCircle,
  Zap,
} from 'lucide-react';

import { ConfirmModal, ConfirmRow, Notice, cx, fmtDate, inr } from './dispatchAtoms';
import ErrorBoundary from '../../../ErrorBoundary';
import { lifecycleStageTooltip, resolveLifecycleStages } from './tripProcessModel';
import StagePreviewBanner from './StagePreviewBanner';

/* ──────────────────────────────────────────────────────────────────────────
   CONSTANTS & PURE HELPERS
   ────────────────────────────────────────────────────────────────────────── */

const POST_DISPATCH_STATUSES = Object.freeze([
  'DISPATCHED',
  'IN_TRANSIT',
  'DELIVERED',
  'COMPLETED',
]);

const UPLOADABLE = Object.freeze([
  'LR',
  'GR',
  'INVOICE',
  'E_WAY_BILL',
  'INSURANCE',
  'PERMIT',
  'FITNESS',
  'RC',
  'POD',
  'OTHER',
]);

const DOCUMENT_LABEL = Object.freeze({
  LR: 'LR / GR',
  GR: 'LR / GR',
  INVOICE: 'Party Invoice / Bill',
  E_WAY_BILL: 'E-Way Bill',
  INSURANCE: 'Insurance Certificate',
  PERMIT: 'Permit',
  FITNESS: 'Fitness Certificate',
  RC: 'RC',
  POD: 'Proof of Delivery',
  OTHER: 'Other Document',
});

const CARD_BASE =
  'rounded-2xl border border-slate-200/80 bg-white shadow-[0_2px_10px_-3px_rgba(15,23,42,0.08)] transition-all duration-200 hover:shadow-[0_10px_28px_-10px_rgba(15,23,42,0.12)]';

const ACCENTS = Object.freeze({
  sky: {
    border: 'border-t-sky-500',
    strip: 'bg-gradient-to-r from-sky-50/90 to-white',
    iconBox: 'bg-sky-100 text-sky-700',
    title: 'text-sky-900',
  },
  indigo: {
    border: 'border-t-indigo-500',
    strip: 'bg-gradient-to-r from-indigo-50/90 to-white',
    iconBox: 'bg-indigo-100 text-indigo-700',
    title: 'text-indigo-900',
  },
  amber: {
    border: 'border-t-amber-500',
    strip: 'bg-gradient-to-r from-amber-50/90 to-white',
    iconBox: 'bg-amber-100 text-amber-700',
    title: 'text-amber-900',
  },
  teal: {
    border: 'border-t-teal-500',
    strip: 'bg-gradient-to-r from-teal-50/90 to-white',
    iconBox: 'bg-teal-100 text-teal-700',
    title: 'text-teal-900',
  },
  violet: {
    border: 'border-t-violet-500',
    strip: 'bg-gradient-to-r from-violet-50/90 to-white',
    iconBox: 'bg-violet-100 text-violet-700',
    title: 'text-violet-900',
  },
  executive: {
    border: 'border-t-slate-700',
    strip: 'bg-gradient-to-r from-slate-50/90 via-indigo-50/60 to-white',
    iconBox: 'bg-slate-900 text-white',
    title: 'text-slate-900',
  },
  slate: {
    border: 'border-t-slate-700',
    strip: 'bg-gradient-to-r from-slate-50/90 to-white',
    iconBox: 'bg-slate-900 text-white',
    title: 'text-slate-900',
  },
});

const inputBase =
  'mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-[13px] font-medium text-slate-800 outline-none transition placeholder:text-slate-400 focus:border-amber-500 focus:ring-4 focus:ring-amber-500/15 disabled:cursor-not-allowed disabled:bg-slate-50 disabled:text-slate-500';
const inputAmber =
  'mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-[13px] font-medium text-slate-800 outline-none transition placeholder:text-slate-400 focus:border-amber-500 focus:ring-4 focus:ring-amber-500/15 disabled:cursor-not-allowed disabled:bg-slate-50 disabled:text-slate-500';
const inputTeal =
  'mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-[13px] font-medium text-slate-800 outline-none transition placeholder:text-slate-400 focus:border-teal-500 focus:ring-4 focus:ring-teal-500/15 disabled:cursor-not-allowed disabled:bg-slate-50 disabled:text-slate-500';
const inputIndigo =
  'mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-[13px] font-medium text-slate-800 outline-none transition placeholder:text-slate-400 focus:border-indigo-500 focus:ring-4 focus:ring-indigo-500/15 disabled:cursor-not-allowed disabled:bg-slate-50 disabled:text-slate-500';

function safeObject(value) {
  return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
}

function numOrNull(value) {
  if (value === null || value === undefined || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function humanize(value) {
  return String(value ?? '')
    .replace(/_/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function titleCase(value) {
  const text = humanize(value);
  if (!text) return '';
  return text.replace(/\b\w/g, (c) => c.toUpperCase());
}

function formatQuantity(value, unit = 'pcs') {
  const n = numOrNull(value);
  if (n === null) return '—';
  const suffix = unit === null || unit === undefined ? '' : String(unit).trim();
  return `${n.toLocaleString('en-IN')}${suffix ? ` ${suffix}` : ''}`.trim();
}

function formatWeight(value) {
  const n = numOrNull(value);
  if (n === null) return '—';
  return `${n.toLocaleString('en-IN')} kg`;
}

function formatDistance(value) {
  const n = numOrNull(value);
  if (n === null) return '—';
  return `${n.toLocaleString('en-IN')} km`;
}

function formatBytes(size) {
  const n = Number(size);
  if (!Number.isFinite(n) || n <= 0) return '';
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

function readFileBase64(file) {
  return new Promise((resolve, reject) => {
    if (!file) return resolve(null);
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',')[1]);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

function normalizeLedger(raw, prefix) {
  let list = raw;
  if (typeof list === 'string') {
    try { list = JSON.parse(list); } catch { list = null; }
  }
  if (!Array.isArray(list)) return [];
  return list
    .filter((item) => item && typeof item === 'object')
    .map((item, index) => ({
      id: String(item.id ?? `${prefix}-${index + 1}`),
      label: String(item.label ?? item.name ?? item.charge_name ?? ''),
      amount: item.amount ?? item.value ?? item.rate ?? '',
    }));
}

function serializeLedger(rows) {
  return (Array.isArray(rows) ? rows : [])
    .map((row) => {
      const label = String(row?.label ?? '').trim();
      const amount = numOrNull(row?.amount);
      if (!label || amount === null || amount < 0) return null;
      return {
        id: String(row?.id || `${label}-${amount}`),
        label,
        amount: Math.round(amount * 100) / 100,
      };
    })
    .filter(Boolean);
}

function ledgerSubtotal(rows) {
  return (Array.isArray(rows) ? rows : []).reduce((sum, row) => {
    const n = numOrNull(row?.amount);
    if (n === null || n < 0) return sum;
    return Math.round((sum + n) * 100) / 100;
  }, 0);
}

function normalizeWorkspace(raw) {
  const data = raw?.data?.data ?? raw?.data ?? raw ?? {};
  const header = safeObject(data.header);
  const shipment = safeObject(data.shipment);
  const vehicle = data.vehicle && typeof data.vehicle === 'object' ? data.vehicle : null;
  const driver = data.driver && typeof data.driver === 'object' ? data.driver : null;
  const loading = safeObject(data.loading);
  const lrGr = safeObject(data.lr_gr);
  const eway = data.eway_bill && typeof data.eway_bill === 'object' ? data.eway_bill : null;
  const delivery = safeObject(data.delivery);
  const insurance = safeObject(data.insurance);
  const billing = safeObject(data.billing);
  const dispatch = safeObject(data.dispatch);
  const rawCharges = safeObject(data.charges);

  const charges = {
    ...rawCharges,
    freight: numOrNull(rawCharges.freight),
    additional_charges: numOrNull(rawCharges.additional_charges_total ?? rawCharges.additional_charges),
    additional_charges_tax: numOrNull(rawCharges.additional_charges_tax),
    total: numOrNull(rawCharges.total_billing_amount ?? rawCharges.total),
    gst_type: rawCharges.gst_type ?? null,
    gst_percentage: numOrNull(rawCharges.gst_percentage),
    gst_amount: numOrNull(rawCharges.gst_amount),
    source: rawCharges.source ?? 'NONE',
    lines: Array.isArray(rawCharges.lines) ? rawCharges.lines : [],
    company_charges: normalizeLedger(rawCharges.company_charges, 'company'),
    vendor_charges: normalizeLedger(rawCharges.vendor_charges, 'vendor'),
  };

  return {
    raw: data,
    header,
    shipment,
    vehicle,
    driver,
    loading,
    lr_gr: lrGr,
    eway_bill: eway,
    delivery,
    insurance,
    billing,
    charges,
    dispatch,
    documents: Array.isArray(data.documents) ? data.documents : [],
    movement_history: Array.isArray(data.movement_history)
      ? data.movement_history
      : Array.isArray(data.history)
        ? data.history
        : [],
  };
}

/**
 * Accept the readiness report whether it arrives raw, under an axios envelope
 * (`{ success, data }`), or embedded in the workspace payload. The old screen
 * read only `readiness.ready` on the envelope and rendered a false
 * "BLOCKED · 0 requirement(s) pending".
 *
 * An empty failure list is never called BLOCKED: when there are no explicit
 * blockers and no failed checks, the report is READY.
 */
function normalizeReadiness(...sources) {
  let candidate = null;
  for (const source of sources) {
    if (!source) continue;
    const unwrapped = source?.data?.data ?? source?.data ?? source;
    if (!unwrapped || typeof unwrapped !== 'object') continue;
    if (
      'ready' in unwrapped
      || 'checks' in unwrapped
      || 'blockers' in unwrapped
      || 'blocker_codes' in unwrapped
    ) {
      candidate = unwrapped;
      break;
    }
  }
  if (!candidate || typeof candidate !== 'object') return null;

  const checks = Array.isArray(candidate.checks) ? candidate.checks.filter(Boolean) : [];
  const failedChecks = checks.filter((c) => String(c?.state || '').toLowerCase() === 'failed');
  const explicitBlockers = (Array.isArray(candidate.blockers) ? candidate.blockers : []).filter(
    (b) => b && (String(b.label || '').trim() || String(b.message || '').trim()),
  );
  const derivedBlockers = failedChecks
    .filter((c) => c.blocking !== false)
    .map((c) => ({
      code: c.code,
      label: c.label,
      message: c.message,
      context: c.context,
    }));
  const blockers = explicitBlockers.length ? explicitBlockers : derivedBlockers;
  const blockingFailures = failedChecks.filter((c) => c.blocking !== false);
  const ready = candidate.ready === true
    || (blockers.length === 0 && blockingFailures.length === 0);

  const passed = checks.filter((c) => String(c?.state || '').toLowerCase() === 'passed').length;
  const warning = checks.filter((c) => String(c?.state || '').toLowerCase() === 'warning').length;

  return {
    ...candidate,
    ready,
    checks,
    blockers,
    blocker_codes: Array.isArray(candidate.blocker_codes)
      ? candidate.blocker_codes
      : [...new Set(blockers.map((b) => b.code).filter(Boolean))],
    summary: {
      total: checks.length,
      passed,
      failed: failedChecks.length,
      warning,
    },
  };
}

function historyTimestampBucket(value) {
  if (value === null || value === undefined || value === '') return '';
  const ms = new Date(value).getTime();
  if (Number.isFinite(ms)) return String(Math.floor(ms / 1000));
  return String(value);
}

function dedupeHistory(entries) {
  const list = Array.isArray(entries) ? entries : [];
  const seenIds = new Set();
  const seenComposite = new Set();
  const out = [];
  for (const event of list) {
    if (!event) continue;
    const id = event.timeline_id ?? event.event_id ?? event.id ?? null;
    const type = String(event.event_type ?? event.eventType ?? event.type ?? '').trim().toLowerCase();
    const message = String(event.description ?? event.notes ?? '').trim();
    const composite = [
      type,
      historyTimestampBucket(event.created_at ?? event.occurred_at ?? event.timestamp),
      message,
    ].join('|');
    if (id !== null && seenIds.has(id)) continue;
    if (seenComposite.has(composite)) continue;
    if (id !== null) seenIds.add(id);
    seenComposite.add(composite);
    out.push(event);
  }
  return out;
}

function historyDotClass(event) {
  const type = String(event?.event_type || event?.eventType || event?.type || '').toLowerCase();
  if (type.includes('dispatch')) return 'bg-indigo-500';
  if (type.includes('cancel') || type.includes('reject')) return 'bg-rose-500';
  if (type.includes('deliver') || type.includes('pod') || type.includes('complete')) return 'bg-emerald-500';
  if (type.includes('eway') || type.includes('lr') || type.includes('document') || type.includes('insurance')) return 'bg-sky-500';
  if (type.includes('load')) return 'bg-amber-500';
  return 'bg-slate-400';
}

function docPillTone(state) {
  const s = String(state || '').toUpperCase();
  if (s === 'VALID') {
    return 'border-emerald-200 bg-emerald-50 text-emerald-800';
  }
  if (s === 'EXPIRING_SOON') {
    return 'border-amber-200 bg-amber-50 text-amber-800';
  }
  if (s === 'EXPIRED') {
    return 'border-rose-200 bg-rose-50 text-rose-700';
  }
  return 'border-slate-200 bg-slate-50 text-slate-500';
}

function buildMissingItems(readiness) {
  if (!readiness) return [];
  const missing = [];
  const seenTitles = new Set();
  const handledCodes = new Set();
  const FIELD_LABELS = {
    consignee_name: 'Consignee name',
    consignee_contact: 'Consignee contact',
    pod_required_decided: 'POD requirement',
    value_of_goods: 'Declared value',
  };
  const add = (title, detail, action) => {
    const cleanTitle = humanize(title);
    const cleanDetail = humanize(detail);
    if (!cleanTitle) return;
    const key = cleanTitle.toLowerCase();
    if (seenTitles.has(key)) return;
    seenTitles.add(key);
    missing.push({ title: cleanTitle, detail: cleanDetail, action: humanize(action) });
  };

  const failedChecks = readiness.checks.filter(
    (c) => String(c?.state || '').toLowerCase() === 'failed',
  );
  for (const check of failedChecks) {
    if (check.code) handledCodes.add(check.code);
    const missingNames = Array.isArray(check.context?.missing)
      ? check.context.missing.filter(Boolean)
      : [];
    if (missingNames.length) {
      for (const name of missingNames) {
        add(
          FIELD_LABELS[name] || titleCase(name),
          check.message || check.action || '',
          check.action,
        );
      }
    } else {
      add(check.label || check.code || 'Requirement', check.message || check.detail || '', check.action);
    }
  }
  for (const blocker of readiness.blockers) {
    if (blocker.code && handledCodes.has(blocker.code)) continue;
    const title = blocker.label || blocker.message || blocker.code;
    add(title, blocker.message || '', '');
  }
  return missing;
}

/* ──────────────────────────────────────────────────────────────────────────
   SECTION COMPLETION STATS
   Group readiness.checks by section → completed / total required per section.
   ────────────────────────────────────────────────────────────────────────── */

function computeSectionStats(checks) {
  const sections = [
    'Dispatch Details',
    'Vehicle & Driver',
    'Transit Documents',
    'E-Way Bill',
    'Transit Insurance',
  ];
  const stats = {};
  for (const section of sections) {
    stats[section] = { total: 0, passed: 0, failed: 0 };
  }
  for (const check of checks || []) {
    const section = check.section || 'Dispatch Details';
    if (!stats[section]) stats[section] = { total: 0, passed: 0, failed: 0 };
    stats[section].total += 1;
    const state = String(check.state || '').toLowerCase();
    if (state === 'passed') stats[section].passed += 1;
    else if (state === 'failed') stats[section].failed += 1;
  }
  return stats;
}

function SectionBadge({ section, stats }) {
  const s = stats[section];
  if (!s || s.total === 0) {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.06em] text-slate-600">
        Optional
      </span>
    );
  }
  const complete = s.passed === s.total && s.failed === 0;
  if (complete) {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.06em] text-emerald-800">
        {s.passed} / {s.total} Complete
        <CheckCircle2 size={10} className="shrink-0 text-emerald-600" aria-hidden="true" />
      </span>
    );
  }
  const missing = s.total - s.passed;
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-300 bg-amber-50 px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.06em] text-amber-800">
      {s.passed} / {s.total} done · {missing} missing
    </span>
  );
}

/* ──────────────────────────────────────────────────────────────────────────
   SHARED PRESENTATION
   ────────────────────────────────────────────────────────────────────────── */

function Card({ accent = 'slate', icon: Icon, title, subtitle, right, children, className = '' }) {
  const a = ACCENTS[accent] || ACCENTS.slate;
  return (
    <section className={cx(CARD_BASE, 'overflow-hidden border-t-4', a.border, className)}>
      <div className={cx('flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4', a.strip)}>
        <div className="flex min-w-0 items-start gap-3">
          {Icon ? (
            <span className={cx('flex h-9 w-9 shrink-0 items-center justify-center rounded-xl', a.iconBox)} aria-hidden="true">
              <Icon size={17} />
            </span>
          ) : null}
          <div className="min-w-0">
            <h2 className={cx('text-[14px] font-bold leading-tight', a.title)}>{title}</h2>
            {subtitle ? <p className="mt-0.5 text-[11.5px] leading-snug text-slate-500">{subtitle}</p> : null}
          </div>
        </div>
        {right ? <div className="shrink-0">{right}</div> : null}
      </div>
      <div className="p-5">{children}</div>
    </section>
  );
}

function InfoField({ label, value, sub, mono = false }) {
  const empty = value === null || value === undefined || value === '';
  return (
    <div className="min-w-0">
      <dt className="text-[10px] font-bold uppercase tracking-[0.12em] text-slate-500">{label}</dt>
      <dd className={cx(
        'mt-1 break-words text-[13px] font-semibold leading-snug',
        empty ? 'text-slate-400' : 'text-slate-800',
        mono ? 'whitespace-nowrap font-mono tabular-nums' : '',
      )}
      >
        {empty ? '—' : value}
      </dd>
      {sub ? <dd className="mt-0.5 text-[11px] leading-snug text-slate-400">{sub}</dd> : null}
    </div>
  );
}

function FormField({ label, hint, required, children }) {
  return (
    <label className="block min-w-0">
      <span className="text-[10.5px] font-bold uppercase tracking-[0.12em] text-slate-500">
        {label}
        {required ? <span className="ml-0.5 text-rose-500">*</span> : null}
      </span>
      {children}
      {hint ? <span className="mt-1.5 block text-[11px] leading-snug text-slate-400">{hint}</span> : null}
    </label>
  );
}

function StatusPill({ children, tone = 'slate', className = '' }) {
  const tones = {
    emerald: 'border-emerald-200 bg-emerald-50 text-emerald-700',
    amber: 'border-amber-200 bg-amber-50 text-amber-800',
    rose: 'border-rose-200 bg-rose-50 text-rose-700',
    sky: 'border-sky-200 bg-sky-50 text-sky-700',
    indigo: 'border-indigo-200 bg-indigo-50 text-indigo-700',
    teal: 'border-teal-200 bg-teal-50 text-teal-700',
    slate: 'border-slate-200 bg-slate-50 text-slate-600',
  };
  return (
    <span className={cx(
      'inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.08em]',
      tones[tone] || tones.slate,
      className,
    )}
    >
      {children}
    </span>
  );
}

function SegmentedYesNo({ value, onChange, name, id, disabled, tone = 'emerald' }) {
  const current = value === true ? 'yes' : value === false ? 'no' : '';
  const activeYes = tone === 'indigo'
    ? 'bg-indigo-600 text-white shadow-sm'
    : 'bg-emerald-600 text-white shadow-sm';
  const activeNo = tone === 'indigo'
    ? 'bg-slate-600 text-white shadow-sm'
    : 'bg-amber-500 text-white shadow-sm';
  const option = (key, label) => (
    <label
      key={key}
      className={cx(
        'flex flex-1 cursor-pointer select-none items-center justify-center gap-1.5 rounded-lg px-4 py-2 text-[12px] font-bold transition',
        disabled && 'cursor-not-allowed opacity-50',
        current === key
          ? (key === 'yes' ? activeYes : activeNo)
          : 'text-slate-500 hover:bg-white hover:text-slate-700',
      )}
    >
      <input
        type="radio"
        name={name}
        value={key}
        checked={current === key}
        onChange={() => onChange(key === 'yes')}
        disabled={disabled}
        className="sr-only"
        id={key === 'yes' ? id : undefined}
      />
      {label}
    </label>
  );
  return (
    <div className="mt-1.5 inline-flex w-full max-w-[260px] gap-1 rounded-xl border border-slate-200 bg-slate-100/80 p-1">
      {option('yes', 'Yes')}
      {option('no', 'No')}
    </div>
  );
}

function MetadataChips({ metadata }) {
  let parsed = metadata;
  if (typeof metadata === 'string') {
    try { parsed = JSON.parse(metadata); } catch { return null; }
  }
  if (!parsed || typeof parsed !== 'object') return null;
  const keys = [
    ['vehicle_number', 'Vehicle'],
    ['driver_name', 'Driver'],
    ['lr_gr_number', 'LR/GR'],
    ['eway_bill_number', 'E-Way Bill'],
    ['pod_required', 'POD Required'],
    ['location', 'Location'],
    ['recorded_by', 'Recorded by'],
    ['invoice_number', 'Invoice'],
  ];
  const chips = keys
    .filter(([k]) => parsed[k] !== null && parsed[k] !== undefined && parsed[k] !== '')
    .map(([k, label]) => `${label}: ${parsed[k] === true ? 'Yes' : parsed[k] === false ? 'No' : parsed[k]}`);
  if (!chips.length) return null;
  return (
    <p className="mt-1 flex flex-wrap gap-1">
      {chips.map((chip) => (
        <span key={chip} className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[9.5px] font-semibold text-slate-600">
          {chip}
        </span>
      ))}
    </p>
  );
}

/* ──────────────────────────────────────────────────────────────────────────
   UNIFIED 10-STAGE CYCLE
   ────────────────────────────────────────────────────────────────────────── */

function StageCycle({ stages, status, tripId, trip }) {
  // Same shared mapping helper as LoadingWorkspace and OrderLifecycle:
  // DISPATCHED marks Dispatch complete and Transit active/ready here too.
  const lifecycle = useMemo(
    () => resolveLifecycleStages({
      status,
      stages,
      tripId: tripId ?? trip?.trip_id ?? trip?.id ?? null,
      trip,
    }),
    [status, stages, tripId, trip],
  );
  const nodes = lifecycle.stages;
  const ownStage = nodes.find((node) => node.key === 'DISPATCH') || null;

  return (
    <>
    <StagePreviewBanner
      stage={ownStage}
      label={ownStage?.label || 'Dispatch'}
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
          10 stages · Dispatch workspace
        </p>
      </div>

      <div className="-my-2.5 overflow-x-auto px-1 py-2.5">
        <ol className="flex min-w-max items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-2">
          {nodes.map((node, idx) => {
            const isActive = node.state === 'current';
            const isDone = node.state === 'done';
            const isAvailable = node.state === 'available';
            const isBlocked = node.state === 'blocked';
            const isSkipped = node.state === 'skipped';
            const isUnavailable = node.state === 'unavailable';

            const base =
              'group relative inline-flex items-center gap-1.5 rounded-full px-2.5 py-2 text-[11.5px] font-semibold transition-colors duration-150 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#6366F1]/50';
            const tone = isActive
              ? 'rounded-full border-2 border-indigo-600 bg-indigo-50 text-indigo-700 shadow-xs'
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
                ? 'bg-[#4F46E5] text-white'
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
                    {isActive ? (
                      <span>{idx + 1}</span>
                    ) : isDone ? (
                      <Check size={11} strokeWidth={3} />
                    ) : isAvailable || isBlocked || isSkipped ? (
                      <span>{idx + 1}</span>
                    ) : (
                      <Lock size={9} />
                    )}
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
   EXECUTIVE DEEP-NAVY HERO
   ────────────────────────────────────────────────────────────────────────── */

function DispatchHero({
  tripId,
  tripNumber,
  customerName,
  vehicleNo,
  driverName,
  activeStatus,
  ready,
  shipped,
  routeFrom,
  routeTo,
  distanceKm,
}) {
  const statusLabel = activeStatus ? activeStatus.replace(/_/g, ' ') : 'NOT DISPATCHED';
  const pillText = shipped
    ? `• ${statusLabel}`
    : ready
      ? `• ${statusLabel} · Ready for Dispatch`
      : '• Missing Details';
  const pillTone = ready || shipped
    ? 'border-emerald-300/30 bg-emerald-400/15 text-emerald-200'
    : 'border-amber-300/30 bg-amber-400/15 text-amber-200';

  return (
    <section className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-slate-900 via-[#0F172A] to-indigo-950 p-5 text-white shadow-lg shadow-slate-900/15 ring-1 ring-white/10 sm:p-6">
      <div
        className="pointer-events-none absolute -right-20 -top-28 h-72 w-72 rounded-full bg-[#6366F1]/30 blur-3xl"
        aria-hidden="true"
      />
      <div
        className="pointer-events-none absolute -bottom-32 left-1/3 h-64 w-64 rounded-full bg-sky-400/10 blur-3xl"
        aria-hidden="true"
      />
      <div
        className="pointer-events-none absolute inset-0 opacity-[0.045]"
        style={{
          backgroundImage:
            'linear-gradient(to right, #fff 1px, transparent 1px), linear-gradient(to bottom, #fff 1px, transparent 1px)',
          backgroundSize: '44px 44px',
        }}
        aria-hidden="true"
      />

      <div className="relative">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link
            to={`/admin/trips/${tripId}`}
            className="inline-flex items-center gap-1.5 rounded-lg px-1 py-0.5 text-[12px] font-semibold text-slate-300 transition hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-white/40"
          >
            <ArrowLeft size={14} aria-hidden="true" />
            Back to Trip
          </Link>

          <div className="flex flex-wrap items-center gap-2">
            <h1 className="whitespace-nowrap font-mono text-[15px] font-bold tracking-[0.04em] text-white sm:text-[17px]">
              {tripNumber}
            </h1>
            <span className={cx(
              'inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-3 py-1 text-[10.5px] font-bold uppercase tracking-[0.08em] backdrop-blur',
              pillTone,
            )}
            >
              {pillText}
            </span>
          </div>
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-2">
          <div className="inline-flex min-w-0 max-w-full items-center gap-2 rounded-xl border border-white/10 bg-white/10 px-3 py-1.5 backdrop-blur">
            <span className="shrink-0 text-[9px] font-bold uppercase tracking-[0.16em] text-white/45">Customer</span>
            <span className="truncate text-[12px] font-semibold text-white" title={customerName || 'Customer not recorded'}>
              {customerName || 'Not recorded'}
            </span>
          </div>
          <div className="inline-flex items-center gap-2 rounded-xl border border-white/10 bg-white/10 px-3 py-1.5 backdrop-blur">
            <span className="shrink-0 text-[9px] font-bold uppercase tracking-[0.16em] text-white/45">Vehicle</span>
            <span className="whitespace-nowrap font-mono text-[12px] font-bold tabular-nums tracking-wide text-white">
              {vehicleNo || 'Not assigned'}
            </span>
          </div>
          <div className="inline-flex min-w-0 max-w-full items-center gap-2 rounded-xl border border-white/10 bg-white/10 px-3 py-1.5 backdrop-blur">
            <span className="shrink-0 text-[9px] font-bold uppercase tracking-[0.16em] text-white/45">Driver</span>
            <span className="truncate text-[12px] font-semibold text-white" title={driverName || 'Driver not assigned'}>
              {driverName || 'Not assigned'}
            </span>
          </div>
        </div>

        <div className="mt-4 grid items-center gap-4 rounded-xl border border-white/10 bg-white/[0.06] px-5 py-3.5 lg:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]">
          <div className="min-w-0">
            <p className="flex items-center gap-1.5 text-[9.5px] font-bold uppercase tracking-[0.18em] text-indigo-200/75">
              <MapPin size={11} aria-hidden="true" />
              Pickup
            </p>
            <p className="mt-1 break-words text-[14px] font-bold leading-snug text-white sm:text-[15px]">
              {routeFrom || 'Pickup location not recorded'}
            </p>
          </div>

          <div className="flex flex-col items-center gap-2">
            <div className="flex w-full min-w-[120px] items-center gap-2" aria-hidden="true">
              <span className="h-px flex-1 border-t border-dashed border-white/25" />
              <span className="h-1.5 w-1.5 rounded-full bg-white/40" />
              <span className="h-px flex-1 border-t border-dashed border-white/25" />
            </div>
            <span className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border border-amber-300/30 bg-amber-400/15 px-3 py-1 font-mono text-[10.5px] font-bold tabular-nums text-amber-100">
              <RouteIcon size={12} aria-hidden="true" />
              {distanceKm !== null && distanceKm !== undefined
                ? `${Number(distanceKm).toLocaleString('en-IN')} km`
                : 'Distance —'}
              {vehicleNo ? <span className="font-sans font-semibold text-amber-100/90">· {vehicleNo}</span> : null}
            </span>
          </div>

          <div className="min-w-0 lg:text-right">
            <p className="flex items-center gap-1.5 text-[9.5px] font-bold uppercase tracking-[0.18em] text-indigo-200/75 lg:justify-end">
              <MapPin size={11} aria-hidden="true" />
              Drop
            </p>
            <p className="mt-1 break-words text-[14px] font-bold leading-snug text-white sm:text-[15px]">
              {routeTo || 'Drop location not recorded'}
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}

/* ──────────────────────────────────────────────────────────────────────────
   5-CARD KPI STRIP
   ────────────────────────────────────────────────────────────────────────── */

const KPI_TONES = Object.freeze({
  indigo: 'bg-indigo-50 text-indigo-700',
  sky: 'bg-sky-50 text-sky-700',
  amber: 'bg-amber-50 text-amber-700',
  teal: 'bg-teal-50 text-teal-700',
  emerald: 'bg-emerald-50 text-emerald-700',
  rose: 'bg-rose-50 text-rose-700',
  slate: 'bg-slate-100 text-slate-600',
});

function KpiStrip({ items }) {
  return (
    <section aria-label="Dispatch key figures" className="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-5">
      {items.map((item) => {
        const Icon = item.icon;
        return (
          <article key={item.label} className={cx(CARD_BASE, 'min-w-0 p-4')}>
            <div className="flex items-start justify-between gap-2">
              <p className="text-[10px] font-bold uppercase tracking-[0.13em] text-slate-500">{item.label}</p>
              <span className={cx('flex h-8 w-8 shrink-0 items-center justify-center rounded-xl', KPI_TONES[item.tone] || KPI_TONES.slate)} aria-hidden="true">
                <Icon size={15} />
              </span>
            </div>
            <p
              className="mt-2.5 truncate whitespace-nowrap text-[17px] font-bold leading-tight tracking-[-0.01em] text-slate-900 tabular-nums xl:text-[18px]"
              title={String(item.value ?? '')}
            >
              {item.value}
            </p>
            <p className="mt-1 whitespace-nowrap truncate text-[11px] font-medium text-slate-500 tabular-nums" title={item.sub}>
              {item.sub}
            </p>
          </article>
        );
      })}
    </section>
  );
}

/* ──────────────────────────────────────────────────────────────────────────
   VEHICLE & DRIVER — VIBRANT SIDE-BY-SIDE CARDS
   ────────────────────────────────────────────────────────────────────────── */

const DOC_STATE_LABEL = Object.freeze({
  VALID: 'Valid',
  EXPIRING_SOON: 'Expiring soon',
  EXPIRED: 'Expired',
  NOT_RECORDED: 'Not recorded',
  UNKNOWN: 'Check date',
});

function VehicleDriverCards({ vehicle, driver, vehicleNo, vehicleType, driverName, driverMobile, sectionStats }) {
  const docs = Array.isArray(vehicle?.documents) ? vehicle.documents : [];
  const driverStatus = driver?.status ? titleCase(driver.status) : null;

  return (
    <Card
      accent="executive"
      icon={Truck}
      title="Vehicle & Driver"
      subtitle="Assigned resources and statutory documents for this consignment"
      right={<SectionBadge section="Vehicle & Driver" stats={sectionStats} />}
    >
      <div className="grid gap-4 lg:grid-cols-2">
        <article className="rounded-xl border border-indigo-200/70 bg-gradient-to-br from-indigo-50/80 via-indigo-50/30 to-white p-4">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-sm shadow-indigo-600/20" aria-hidden="true">
                <Truck size={17} />
              </span>
              <div>
                <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-indigo-700">Vehicle</p>
                <p className="text-[12.5px] font-bold text-indigo-950">{vehicleNo ? 'Assigned' : 'Not assigned'}</p>
              </div>
            </div>
            <StatusPill tone={vehicleNo ? 'emerald' : 'amber'}>
              <span className={cx('h-1.5 w-1.5 rounded-full', vehicleNo ? 'bg-emerald-500' : 'bg-amber-500')} aria-hidden="true" />
              {vehicleNo ? 'On trip' : 'Pending'}
            </StatusPill>
          </div>

          <div className="mt-3">
            <p
              className={cx(
                'inline-flex max-w-full items-center rounded-lg border px-3 py-1.5 font-mono text-[15px] font-bold tracking-[0.04em] tabular-nums whitespace-nowrap',
                vehicleNo
                  ? 'border-indigo-200 bg-white text-indigo-900 shadow-sm'
                  : 'border-indigo-100 bg-white/70 text-indigo-400',
              )}
            >
              {vehicleNo || 'Not assigned'}
            </p>
          </div>

          <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-3 border-t border-indigo-100/80 pt-3">
            <InfoField label="Type" value={vehicleType || '—'} />
            <InfoField label="Body" value={vehicle?.body_type || '—'} />
            <InfoField label="Capacity" value={vehicle?.capacity_kg != null ? formatWeight(vehicle.capacity_kg) : '—'} />
            <InfoField label="Owner / Vendor" value={vehicle?.owner || '—'} />
          </dl>

          <div className="mt-4 border-t border-indigo-100/80 pt-3">
            <p className="text-[9.5px] font-bold uppercase tracking-[0.14em] text-indigo-700/75">Statutory documents</p>
            {docs.length ? (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {docs.map((doc) => {
                  const state = String(doc.state || 'NOT_RECORDED').toUpperCase();
                  return (
                    <span
                      key={doc.key || doc.label}
                      title={[
                        doc.label,
                        doc.number || 'No number recorded',
                        doc.expiry ? `Expires ${fmtDate(doc.expiry)}` : 'No expiry recorded',
                      ].filter(Boolean).join(' · ')}
                      className={cx(
                        'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[10px] font-bold',
                        docPillTone(state),
                      )}
                    >
                      <span className="h-1.5 w-1.5 rounded-full bg-current opacity-70" aria-hidden="true" />
                      <span className="whitespace-nowrap">{doc.label}</span>
                      <span className="whitespace-nowrap font-semibold opacity-75">
                        {DOC_STATE_LABEL[state] || titleCase(state)}
                      </span>
                    </span>
                  );
                })}
              </div>
            ) : (
              <span className="mt-2 inline-flex rounded-full border border-slate-200 bg-white/80 px-2.5 py-1 text-[10px] font-semibold text-slate-500">
                No statutory documents on record
              </span>
            )}
          </div>
        </article>

        <article className="rounded-xl border border-teal-200/70 bg-gradient-to-br from-teal-50/80 via-teal-50/30 to-white p-4">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-teal-600 text-white shadow-sm shadow-teal-600/20" aria-hidden="true">
                <IdCard size={17} />
              </span>
              <div>
                <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-teal-700">Driver</p>
                <p className="text-[12.5px] font-bold text-teal-950">{driverName ? 'Assigned' : 'Not assigned'}</p>
              </div>
            </div>
            <StatusPill tone={driverName ? (driverStatus && /inactive|unavailable|blocked/i.test(driverStatus) ? 'amber' : 'emerald') : 'amber'}>
              <span className={cx('h-1.5 w-1.5 rounded-full', driverName ? 'bg-emerald-500' : 'bg-amber-500')} aria-hidden="true" />
              {driverStatus || (driverName ? 'Ready' : 'Pending')}
            </StatusPill>
          </div>

          <div className="mt-3 flex min-h-[40px] items-center gap-3 rounded-lg border border-teal-200/80 bg-white px-3 py-2 shadow-sm">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-teal-100 text-teal-700" aria-hidden="true">
              <UserRound size={15} />
            </span>
            <p className={cx(
              'min-w-0 truncate text-[14px] font-bold',
              driverName ? 'text-teal-950' : 'text-teal-400',
            )}
            >
              {driverName || 'Not assigned'}
            </p>
          </div>

          <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-3 border-t border-teal-100/80 pt-3">
            <InfoField
              label="Phone"
              value={driverMobile ? (
                <a
                  href={`tel:${driverMobile}`}
                  className="inline-flex items-center gap-1.5 whitespace-nowrap font-mono text-[12px] font-bold tabular-nums text-teal-800 underline decoration-teal-300 underline-offset-2 hover:text-teal-950"
                >
                  <Phone size={12} aria-hidden="true" />
                  {driverMobile}
                </a>
              ) : '—'}
            />
            <InfoField label="Availability" value={driverStatus || '—'} />
          </dl>

          <div className="mt-4 rounded-lg border border-teal-100 bg-teal-50/60 px-3 py-2.5 text-[11px] leading-snug text-teal-900">
            <span className="font-semibold">Dispatch contact:</span> use the driver phone for gate exit and transit coordination.
          </div>
        </article>
      </div>
    </Card>
  );
}

/* ──────────────────────────────────────────────────────────────────────────
   INSURANCE UPLOAD ZONE
   ────────────────────────────────────────────────────────────────────────── */

function InsuranceUploadZone({ file, existingDoc, existingHref, onPick, onRemove, disabled }) {
  const [dragging, setDragging] = useState(false);
  const inputRef = useRef(null);

  const pick = (files) => {
    const next = files?.[0];
    if (next) onPick(next);
  };
  const clear = () => {
    if (inputRef.current) inputRef.current.value = '';
    onRemove();
  };

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        if (!disabled) setDragging(true);
      }}
      onDragLeave={(e) => {
        e.preventDefault();
        setDragging(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setDragging(false);
        if (!disabled) pick(e.dataTransfer?.files);
      }}
      className={cx(
        'rounded-2xl border-2 border-dashed px-4 py-4 transition',
        dragging
          ? 'border-teal-500 bg-teal-50/80'
          : 'border-teal-200 bg-teal-50/30 hover:border-teal-300 hover:bg-teal-50/50',
        disabled && 'opacity-60',
      )}
    >
      <input
        ref={inputRef}
        id="dispatch-insurance-upload"
        type="file"
        accept=".pdf,.png,.jpg,.jpeg,.webp,.gif"
        disabled={disabled}
        className="sr-only"
        onChange={(e) => pick(e.target.files)}
      />

      {file ? (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-teal-100 text-teal-700" aria-hidden="true">
              <FileCheck2 size={18} />
            </span>
            <div className="min-w-0">
              <p className="truncate text-[12.5px] font-bold text-slate-800">{file.name}</p>
              <p className="text-[11px] text-slate-500">
                Ready to upload{file.size ? ` · ${formatBytes(file.size)}` : ''}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <label
              htmlFor="dispatch-insurance-upload"
              className="cursor-pointer rounded-lg border border-teal-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-teal-700 transition hover:bg-teal-50"
            >
              Replace
            </label>
            <button
              type="button"
              onClick={clear}
              className="inline-flex items-center gap-1 rounded-full border border-rose-200 bg-rose-50 px-2.5 py-1 text-[10.5px] font-bold text-rose-700 transition hover:bg-rose-100"
            >
              <X size={12} aria-hidden="true" />
              Remove
            </button>
          </div>
        </div>
      ) : existingDoc?.file_url ? (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700" aria-hidden="true">
              <BadgeCheck size={18} />
            </span>
            <div className="min-w-0">
              <p className="truncate text-[12.5px] font-bold text-slate-800">
                {existingDoc.file_name || 'Certificate on file'}
              </p>
              <p className="text-[11px] text-slate-500">
                {existingDoc.uploaded_at ? `Uploaded ${fmtDate(existingDoc.uploaded_at)}` : 'Stored on this trip'}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {existingHref ? (
              <a
                href={existingHref}
                target="_blank"
                rel="noreferrer"
                className="rounded-lg border border-teal-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-teal-700 transition hover:bg-teal-50"
              >
                View file
              </a>
            ) : null}
            <label
              htmlFor="dispatch-insurance-upload"
              className="cursor-pointer rounded-lg bg-teal-600 px-2.5 py-1.5 text-[11px] font-semibold text-white transition hover:bg-teal-700"
            >
              Replace
            </label>
          </div>
        </div>
      ) : (
        <label htmlFor="dispatch-insurance-upload" className="flex cursor-pointer flex-col items-center justify-center gap-2 text-center">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-teal-100 text-teal-700" aria-hidden="true">
            <UploadCloud size={18} />
          </span>
          <span className="text-[12.5px] font-semibold text-slate-700">
            Drag &amp; drop certificate here, or{' '}
            <span className="text-teal-700 underline decoration-teal-300 underline-offset-2">browse</span>
          </span>
          <span className="text-[11px] text-slate-500">
            PDF, PNG or JPG · stored on the server with this trip
          </span>
        </label>
      )}
    </div>
  );
}

/* ──────────────────────────────────────────────────────────────────────────
   DUAL CHARGE LEDGER
   ────────────────────────────────────────────────────────────────────────── */

const LEDGER_TONES = Object.freeze({
  blue: {
    box: 'rounded-xl border border-blue-200/80 bg-blue-50/50 p-4',
    icon: 'bg-blue-100 text-blue-700',
    title: 'text-blue-950',
    sub: 'text-blue-700/70',
    add: 'border-blue-300 bg-white text-blue-700 hover:bg-blue-100',
    input: 'w-full rounded-lg border border-blue-200/80 bg-white px-2.5 py-2 text-[12px] font-medium text-slate-800 outline-none transition placeholder:text-slate-400 focus:border-blue-500 focus:ring-4 focus:ring-blue-500/15',
    total: 'text-blue-950',
    label: 'text-blue-900/65',
  },
  amber: {
    box: 'rounded-xl border border-amber-200/80 bg-amber-50/50 p-4',
    icon: 'bg-amber-100 text-amber-700',
    title: 'text-amber-950',
    sub: 'text-amber-700/70',
    add: 'border-amber-300 bg-white text-amber-800 hover:bg-amber-100',
    input: 'w-full rounded-lg border border-amber-200/80 bg-white px-2.5 py-2 text-[12px] font-medium text-slate-800 outline-none transition placeholder:text-slate-400 focus:border-amber-500 focus:ring-4 focus:ring-amber-500/15',
    total: 'text-amber-950',
    label: 'text-amber-900/65',
  },
});

function LedgerPanel({ title, subtitle, tone, icon: Icon, rows, onChange, onAdd, onRemove, total }) {
  const t = LEDGER_TONES[tone] || LEDGER_TONES.blue;
  return (
    <section className={t.box}>
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-2.5">
          <span className={cx('flex h-8 w-8 shrink-0 items-center justify-center rounded-lg', t.icon)} aria-hidden="true">
            <Icon size={15} />
          </span>
          <div className="min-w-0">
            <h3 className={cx('text-[12.5px] font-bold', t.title)}>{title}</h3>
            <p className={cx('mt-0.5 text-[10.5px] font-medium', t.sub)}>{subtitle}</p>
          </div>
        </div>
        <button
          type="button"
          onClick={onAdd}
          disabled={rows.length >= 50}
          className={cx(
            'inline-flex shrink-0 items-center gap-1 rounded-lg border px-2.5 py-1.5 text-[11px] font-bold transition disabled:cursor-not-allowed disabled:opacity-45',
            t.add,
          )}
        >
          <Plus size={13} aria-hidden="true" />
          Add
        </button>
      </div>

      <div className="mt-3 space-y-2">
        {rows.length === 0 ? (
          <div className="rounded-lg border border-dashed border-slate-300/70 bg-white/60 px-3 py-4 text-center">
            <p className="text-[11.5px] font-medium text-slate-500">
              No {title.toLowerCase()} recorded yet.
            </p>
            <p className="mt-0.5 text-[10.5px] text-slate-400">
              Use + Add to create a line, then save with Save Draft.
            </p>
          </div>
        ) : rows.map((row, index) => (
          <div
            key={row.id || `${tone}-${index}`}
            className="grid grid-cols-[minmax(0,1fr)_104px_32px] items-center gap-2"
          >
            <input
              type="text"
              value={row.label ?? ''}
              onChange={(e) => onChange(row.id, 'label', e.target.value)}
              placeholder="Charge name"
              aria-label={`${title} line ${index + 1} name`}
              className={t.input}
            />
            <input
              type="number"
              min="0"
              step="0.01"
              inputMode="decimal"
              value={row.amount ?? ''}
              onChange={(e) => onChange(row.id, 'amount', e.target.value)}
              placeholder="0.00"
              aria-label={`${title} line ${index + 1} amount`}
              className={cx(t.input, 'text-right tabular-nums')}
            />
            <button
              type="button"
              onClick={() => onRemove(row.id)}
              aria-label={`Remove ${title} line ${index + 1}`}
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-400 transition hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600"
            >
              <Trash2 size={13} aria-hidden="true" />
            </button>
          </div>
        ))}
      </div>

      <div className={cx('mt-3 flex items-center justify-between gap-3 border-t pt-3', tone === 'blue' ? 'border-blue-200/70' : 'border-amber-200/70')}>
        <span className={cx('text-[10px] font-bold uppercase tracking-[0.14em]', t.label)}>Subtotal</span>
        <span className={cx('font-mono text-[13px] font-bold tabular-nums', t.total)}>{inr(total)}</span>
      </div>
    </section>
  );
}

/* ──────────────────────────────────────────────────────────────────────────
   STICKY SIDEBAR PANELS
   ────────────────────────────────────────────────────────────────────────── */

const READINESS_TONES = Object.freeze({
  emerald: {
    border: 'border-t-emerald-500',
    strip: 'bg-gradient-to-r from-emerald-50/90 to-white',
    icon: 'bg-emerald-100 text-emerald-700',
    title: 'text-emerald-900',
  },
  rose: {
    border: 'border-t-rose-500',
    strip: 'bg-gradient-to-r from-rose-50/90 to-white',
    icon: 'bg-rose-100 text-rose-700',
    title: 'text-rose-900',
  },
  slate: {
    border: 'border-t-slate-400',
    strip: 'bg-gradient-to-r from-slate-50/90 to-white',
    icon: 'bg-slate-100 text-slate-600',
    title: 'text-slate-900',
  },
});

function ReadinessRow({ check }) {
  const state = String(check?.state || 'pending').toLowerCase();
  const iconMap = {
    passed: { Icon: CheckCircle2, tone: 'text-emerald-600', label: 'Passed' },
    failed: { Icon: XCircle, tone: 'text-rose-600', label: 'Blocked' },
    warning: { Icon: AlertTriangle, tone: 'text-amber-600', label: 'Warning' },
    pending: { Icon: Circle, tone: 'text-slate-400', label: 'Pending' },
  };
  const cfg = iconMap[state] || iconMap.pending;
  const StatusIcon = cfg.Icon;
  const message = humanize(check?.message);
  const action = humanize(check?.action);
  const detail = humanize(check?.detail);
  const showDetail = detail && detail !== message;

  return (
    <li className="flex items-start gap-2.5 rounded-lg border border-slate-100 bg-slate-50/40 px-2.5 py-2">
      <StatusIcon size={15} className={cx('mt-0.5 shrink-0', cfg.tone)} aria-label={cfg.label} />
      <div className="min-w-0 flex-1">
        <p className="text-[11.5px] font-bold leading-snug text-slate-800">
          {humanize(check?.label || check?.code || 'Check')}
        </p>
        {message ? (
          <p className="mt-0.5 break-words text-[10.5px] leading-snug text-slate-500">{message}</p>
        ) : null}
        {action ? (
          <p className="mt-1 text-[10.5px] font-semibold leading-snug text-amber-700">{action}</p>
        ) : null}
        {showDetail && state !== 'passed' ? (
          <p className="mt-0.5 break-words text-[10px] leading-snug text-slate-400">{detail}</p>
        ) : null}
      </div>
    </li>
  );
}

function ReadinessCard({ readiness, missingItems, shipped }) {
  const checked = Boolean(readiness);
  const ready = Boolean(readiness?.ready);
  const tone = !checked ? 'slate' : ready ? 'emerald' : 'rose';
  const t = READINESS_TONES[tone];
  const failedChecks = checked
    ? readiness.checks.filter((c) => String(c?.state || '').toLowerCase() === 'failed')
    : [];
  const total = readiness?.summary?.total ?? readiness?.checks?.length ?? 0;
  const passed = readiness?.summary?.passed
    ?? readiness?.checks?.filter((c) => String(c?.state || '').toLowerCase() === 'passed').length
    ?? 0;

  return (
    <section className={cx(CARD_BASE, 'overflow-hidden border-t-4', t.border)}>
      <div className={cx('flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4', t.strip)}>
        <div className="flex min-w-0 items-center gap-2.5">
          <span className={cx('flex h-9 w-9 shrink-0 items-center justify-center rounded-xl', t.icon)} aria-hidden="true">
            {ready ? <ShieldCheck size={17} /> : checked ? <Ban size={17} /> : <Clock size={17} />}
          </span>
          <div className="min-w-0">
            <h2 className={cx('text-[13.5px] font-bold leading-tight', t.title)}>Dispatch Readiness</h2>
            <p className="mt-0.5 text-[10.5px] font-medium text-slate-500">
              {!checked
                ? 'Awaiting server check'
                : ready
                  ? `${passed}/${total} checks passed`
                  : `${missingItems.length || failedChecks.length} requirement(s) pending`}
            </p>
          </div>
        </div>
        <StatusPill tone={tone}>
          <span className={cx(
            'h-1.5 w-1.5 rounded-full',
            tone === 'emerald' ? 'bg-emerald-500' : tone === 'rose' ? 'bg-rose-500' : 'bg-slate-400',
          )}
          aria-hidden="true"
          />
          {!checked ? 'Not checked' : ready ? 'Ready' : 'Blocked'}
        </StatusPill>
      </div>

      <div className="space-y-3 p-4">
        {shipped ? (
          <div className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50/70 px-3 py-2.5">
            <CheckCircle2 size={15} className="mt-0.5 shrink-0 text-emerald-600" aria-hidden="true" />
            <p className="text-[11.5px] font-semibold leading-snug text-emerald-800">
              Vehicle already dispatched. Checks below are retained for the record.
            </p>
          </div>
        ) : null}

        {!checked ? (
          <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-3 text-[11.5px] leading-snug text-slate-600">
            Dispatch readiness has not been confirmed by the server yet. Retry loading before dispatching.
          </div>
        ) : ready ? (
          <div className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50/70 px-3 py-2.5">
            <CheckCircle2 size={15} className="mt-0.5 shrink-0 text-emerald-600" aria-hidden="true" />
            <div>
              <p className="text-[11.5px] font-bold text-emerald-800">READY</p>
              <p className="mt-0.5 text-[11px] leading-snug text-emerald-700">
                Every mandatory requirement is satisfied. This vehicle may be dispatched.
              </p>
            </div>
          </div>
        ) : (
          <div className="rounded-xl border border-rose-200 bg-rose-50/70 px-3 py-2.5">
            <p className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.08em] text-rose-800">
              <CircleAlert size={13} aria-hidden="true" />
              Missing before dispatch
            </p>
            {missingItems.length ? (
              <ul className="mt-2 space-y-1">
                {missingItems.slice(0, 8).map((item) => (
                  <li key={`${item.title}-${item.detail}`} className="flex items-start gap-1.5 text-[11px] leading-snug text-rose-900">
                    <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-rose-500" aria-hidden="true" />
                    <span className="min-w-0 break-words font-semibold">{item.title}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-1.5 text-[11px] leading-snug text-rose-800">
                Complete the failed checks below and retry.
              </p>
            )}
          </div>
        )}

        {checked && readiness.checks.length ? (
          <ul className="space-y-1.5">
            {readiness.checks.map((check, index) => (
              <ReadinessRow key={check.key || check.code || index} check={check} />
            ))}
          </ul>
        ) : null}
      </div>
    </section>
  );
}

function TransitionGuide({ readiness }) {
  const checks = Array.isArray(readiness?.checks) ? readiness.checks : [];
  const failed = new Set(
    checks.filter((c) => String(c?.state || '').toLowerCase() === 'failed').map((c) => c.key),
  );
  const papersReady = checks.length > 0
    && !failed.has('lr_gr')
    && !failed.has('eway_bill')
    && ![...failed].some((key) => String(key || '').startsWith('document_'));
  const deliveryReady = checks.some((c) => c.key === 'delivery_information' && c.state === 'passed');
  const serverReady = Boolean(readiness?.ready);

  const steps = [
    { label: 'Confirm LR/GR, invoice and E-way papers', done: papersReady },
    { label: 'Record consignee contact and POD decision', done: deliveryReady },
    { label: 'Pass server readiness checks', done: serverReady },
  ];

  return (
    <section className="rounded-2xl border border-indigo-200/70 bg-indigo-50/70 p-5 shadow-[0_2px_10px_-3px_rgba(15,23,42,0.06)]">
      <div className="flex items-center gap-2">
        <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-100 text-indigo-700" aria-hidden="true">
          <RouteIcon size={15} />
        </span>
        <div>
          <h2 className="text-[13px] font-bold text-indigo-950">Dispatch Transition Guide</h2>
          <p className="text-[10.5px] text-indigo-700/70">What changes when you dispatch</p>
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-center gap-2 rounded-xl border border-indigo-200/70 bg-white/80 px-3 py-2.5 text-[10.5px] font-bold tracking-[0.04em]">
        <span className="rounded-lg bg-slate-900 px-2.5 py-1 text-white">LOADED</span>
        <span className="text-[13px] font-bold text-indigo-500" aria-hidden="true">➔</span>
        <span className="rounded-lg bg-indigo-600 px-2.5 py-1 text-white">
          DISPATCHED <span className="font-semibold text-indigo-100">(Transit)</span>
        </span>
      </div>

      <ul className="mt-4 space-y-2.5">
        {steps.map((step) => (
          <li key={step.label} className="flex items-start gap-2 text-[11.5px] leading-snug">
            {step.done ? (
              <CheckCircle2 size={14} className="mt-0.5 shrink-0 text-emerald-600" aria-hidden="true" />
            ) : (
              <Circle size={14} className="mt-0.5 shrink-0 text-indigo-300" aria-hidden="true" />
            )}
            <span className={step.done ? 'font-semibold text-indigo-950' : 'text-indigo-900/70'}>
              {step.label}
            </span>
          </li>
        ))}
      </ul>

      <p className="mt-4 border-t border-indigo-200/60 pt-3 text-[10.5px] leading-snug text-indigo-700/75">
        Save Draft keeps the trip at LOADED while paperwork and ledgers are saved.
      </p>
    </section>
  );
}

function QuickLinks({ tripId, trip, vehicleNo, driverName, bookingRef }) {
  const items = [
    {
      label: 'Order',
      sub: bookingRef ? `#${bookingRef}` : 'Trip overview',
      href: bookingRef ? `/admin/bookings/${encodeURIComponent(bookingRef)}` : `/admin/trips/${tripId}`,
      icon: Package,
      chip: 'bg-amber-100 text-amber-700',
    },
    {
      label: 'Enquiry',
      sub: trip?.enquiry_id ? `#${trip.enquiry_id}` : 'Open enquiries',
      href: trip?.enquiry_id ? `/admin/enquiries/${trip.enquiry_id}` : '/admin/enquiries',
      icon: FileText,
      chip: 'bg-sky-100 text-sky-700',
    },
    {
      label: 'Vehicle',
      sub: vehicleNo || 'Assign a vehicle',
      href: `/admin/trips/${tripId}/vehicle`,
      icon: Truck,
      chip: 'bg-indigo-100 text-indigo-700',
    },
    {
      label: 'Driver',
      sub: driverName || 'Assign a driver',
      href: trip?.driver_id ? `/admin/drivers/${trip.driver_id}` : '/admin/drivers',
      icon: IdCard,
      chip: 'bg-teal-100 text-teal-700',
    },
  ];

  return (
    <section className={cx(CARD_BASE, 'p-5')}>
      <div className="flex items-center justify-between gap-2">
        <div>
          <h2 className="text-[13px] font-bold text-slate-900">Order Link</h2>
          <p className="mt-0.5 text-[10.5px] text-slate-500">Quick jump to linked records</p>
        </div>
        <Link
          to={`/admin/trips/${tripId}`}
          className="text-[10.5px] font-bold text-indigo-600 underline decoration-indigo-200 underline-offset-2 hover:text-indigo-800"
        >
          Trip overview
        </Link>
      </div>

      <div className="mt-3 grid gap-2">
        {items.map((item) => {
          const Icon = item.icon;
          return (
            <Link
              key={item.label}
              to={item.href}
              className="group flex items-center gap-3 rounded-xl border border-slate-200/80 bg-slate-50/40 px-3 py-2.5 transition hover:border-indigo-200 hover:bg-white hover:shadow-sm"
            >
              <span className={cx('flex h-8 w-8 shrink-0 items-center justify-center rounded-lg', item.chip)} aria-hidden="true">
                <Icon size={15} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-[12px] font-bold text-slate-800">{item.label}</span>
                <span className="mt-0.5 block truncate text-[10.5px] font-medium text-slate-500">{item.sub}</span>
              </span>
              <ChevronRight size={14} className="shrink-0 text-slate-300 transition group-hover:text-indigo-500" aria-hidden="true" />
            </Link>
          );
        })}
      </div>
    </section>
  );
}

function HistoryCard({ history }) {
  return (
    <section className={cx(CARD_BASE, 'overflow-hidden')}>
      <div className="flex items-center justify-between gap-3 border-b border-slate-100 bg-slate-50/70 px-5 py-3.5">
        <div className="flex items-center gap-2.5">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#0F172A] text-white" aria-hidden="true">
            <HistoryIcon size={15} />
          </span>
          <div>
            <h2 className="text-[13px] font-bold text-slate-900">Movement History</h2>
            <p className="text-[10.5px] text-slate-500">Append-only server log</p>
          </div>
        </div>
        <span className="rounded-full border border-slate-200 bg-white px-2 py-0.5 font-mono text-[10px] font-bold text-slate-600">
          {history.length}
        </span>
      </div>

      <div className="max-h-[420px] overflow-y-auto px-5 py-4">
        {history.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 bg-slate-50/60 px-3 py-8 text-center">
            <HistoryIcon size={18} className="text-slate-300" aria-hidden="true" />
            <p className="mt-2 text-[12px] font-semibold text-slate-600">No movement recorded yet</p>
            <p className="mt-0.5 text-[11px] leading-snug text-slate-400">
              Server-recorded events appear here as the trip advances.
            </p>
          </div>
        ) : (
          <ol className="relative ml-1.5 space-y-4 border-l border-slate-200 pl-4">
            {history.map((event, index) => {
              const ts = event?.timestamp ?? event?.created_at ?? event?.occurred_at ?? null;
              const desc = event?.description || event?.notes || event?.status || event?.event_type || 'Activity';
              const typeLabel = humanize(event?.event_type || event?.eventType || event?.type || 'activity');
              const key = event?.timeline_id ?? event?.event_id ?? event?.id ?? `${typeLabel}-${ts}-${desc}-${index}`;
              return (
                <li key={key} className="relative">
                  <span
                    className={cx('absolute -left-[21px] top-1 h-2.5 w-2.5 rounded-full ring-4 ring-white', historyDotClass(event))}
                    aria-hidden="true"
                  />
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-[0.1em] text-slate-600">
                      {typeLabel}
                    </span>
                    <time className="font-mono text-[10px] tabular-nums text-slate-500">{fmtDate(ts, true)}</time>
                  </div>
                  <p className="mt-1 break-words text-[12px] font-medium leading-snug text-slate-700">{desc}</p>
                  {event?.metadata ? <MetadataChips metadata={event.metadata} /> : null}
                </li>
              );
            })}
          </ol>
        )}
      </div>
    </section>
  );
}

/* ──────────────────────────────────────────────────────────────────────────
   FORM SEED HELPERS
   ────────────────────────────────────────────────────────────────────────── */

function seedDeliveryForm(ws) {
  const delivery = ws?.delivery || {};
  return {
    delivery_number: delivery.delivery_number || '',
    consignee_name: delivery.consignee_name || '',
    consignee_contact: delivery.consignee_contact || '',
    pod_required: typeof delivery.pod_required === 'boolean' ? delivery.pod_required : null,
    value_of_goods: ws?.shipment?.value_of_goods ?? ws?.dispatch?.value_of_goods ?? '',
  };
}

function seedLrGrForm(ws) {
  const lrGr = ws?.lr_gr || {};
  const checklist = Array.isArray(ws?.documents) ? ws.documents : [];
  const existingDoc = checklist.find(
    (item) => (item?.document_type === 'LR' || item?.document_type === 'GR')
      && (item?.satisfied || item?.is_present),
  ) || checklist.find(
    (item) => item?.document_type === 'LR' || item?.document_type === 'GR',
  );
  return {
    document_type: existingDoc?.document_type === 'GR' ? 'GR' : 'LR',
    reference_number: lrGr.number || '',
    issued_at: lrGr.date ? String(lrGr.date).slice(0, 10) : '',
    remarks: lrGr.remarks || '',
  };
}

function seedEwayForm(ws) {
  const bill = ws?.eway_bill?.internal || {};
  return {
    eway_bill_number: bill.number || '',
    eway_bill_date: bill.date ? String(bill.date).slice(0, 10) : '',
    expiry_at: bill.expiry_at ? String(bill.expiry_at).slice(0, 10) : '',
    remarks: bill.remarks || '',
  };
}

function seedInsuranceForm(ws) {
  const insurance = ws?.insurance || {};
  return {
    insured: typeof insurance.insured === 'boolean' ? insurance.insured : null,
    insurance_company: insurance.insurance_company || '',
    policy_number: insurance.policy_number || '',
    sum_insured: insurance.sum_insured ?? '',
    claim_contact: insurance.claim_contact || '',
    valid_from: insurance.valid_from ? String(insurance.valid_from).slice(0, 10) : '',
    valid_to: insurance.valid_to ? String(insurance.valid_to).slice(0, 10) : '',
  };
}

function cloneLedger(rows) {
  return (Array.isArray(rows) ? rows : []).map((row) => ({ ...row }));
}

/* ──────────────────────────────────────────────────────────────────────────
   DISPATCH WORKSPACE
   ────────────────────────────────────────────────────────────────────────── */

export default function DispatchWorkspace({
  tripId,
  trip,
  stages = [],
  ops,
  workspace,
  workspaceError,
  readiness: readinessProp,
  documents = [],
  timeline = [],
  customerName = null,
  actionError = null,
  busy = null,
  onRun,
  onRefresh,
}) {
  const ws = useMemo(() => normalizeWorkspace(workspace), [workspace]);

  const [deliveryForm, setDeliveryForm] = useState(() => seedDeliveryForm(ws));
  const [dirtyDeliveryFields, setDirtyDeliveryFields] = useState(new Set());
  const [lrGrForm, setLrGrForm] = useState(() => seedLrGrForm(ws));
  const [lrGrFile, setLrGrFile] = useState(null);
  const [ewayForm, setEwayForm] = useState(() => seedEwayForm(ws));
  const [ewayFile, setEwayFile] = useState(null);
  const [insForm, setInsForm] = useState(() => seedInsuranceForm(ws));
  const [insFile, setInsFile] = useState(null);
  const [uploadType, setUploadType] = useState('OTHER');
  const [companyCharges, setCompanyCharges] = useState(() => cloneLedger(ws.charges.company_charges));
  const [vendorCharges, setVendorCharges] = useState(() => cloneLedger(ws.charges.vendor_charges));
  const [confirmOpen, setConfirmOpen] = useState(false);
  const nextLedgerId = useRef(1);

  // ONE seeding effect for the whole workspace. Form buffers reset only when
  // the server payload changes (for example after a save or refresh).
  useEffect(() => {
    if (!workspace) return;
    setDeliveryForm(seedDeliveryForm(ws));
    setLrGrForm(seedLrGrForm(ws));
    setLrGrFile(null);
    setEwayForm(seedEwayForm(ws));
    setEwayFile(null);
    setInsForm(seedInsuranceForm(ws));
    setInsFile(null);
    setCompanyCharges(cloneLedger(ws.charges.company_charges));
    setVendorCharges(cloneLedger(ws.charges.vendor_charges));
  }, [ws, workspace]);

  const activeStatus = String(ws.raw?.status || ws.dispatch?.status || trip?.status || '').toUpperCase();
  const shipped = POST_DISPATCH_STATUSES.includes(activeStatus);
  const readiness = useMemo(
    () => normalizeReadiness(readinessProp, ws.raw?.readiness),
    [readinessProp, ws],
  );
  const canDispatch = Boolean(readiness?.ready) && !shipped && !workspaceError;
  const missingItems = useMemo(() => buildMissingItems(readiness), [readiness]);
  const sectionStats = useMemo(() => computeSectionStats(readiness?.checks), [readiness]);
  const missingFieldIds = useMemo(
    () => new Set(missingItems.map((item) => FIELD_ID_MAP[item.title]).filter(Boolean)),
    [missingItems],
  );
  const unsavedDeliveryTag = useMemo(
    () => dirtyDeliveryFields.size > 0 && [...missingFieldIds].some((id) => dirtyDeliveryFields.has(id)),
    [dirtyDeliveryFields, missingFieldIds],
  );
  const history = useMemo(
    () => dedupeHistory(ws.movement_history.length ? ws.movement_history : timeline),
    [ws.movement_history, timeline],
  );

  // Map missing requirement to the exact DOM field ID for scroll/focus
  const FIELD_ID_MAP = Object.freeze({
    'Consignee name': 'consignee_name',
    'Consignee contact': 'consignee_contact',
    'POD requirement': 'pod_required',
    'Declared value': 'value_of_goods',
    'LR/GR': 'lr_gr_number',
    'E-Way Bill': 'eway_bill_number',
    'E-Way Bill expiry': 'eway_bill_expiry',
    'Transit insurance': 'insurance_company',
    'Insurance expiry': 'insurance_valid_to',
    'Loading not completed': 'loading_completed',
    'Vehicle not assigned': 'vehicle_assigned',
    'Vehicle not available': 'vehicle_status',
    'Driver not assigned': 'driver_assigned',
    'Driver not available': 'driver_status',
    'Vehicle document expired': 'vehicle_documents',
    'Required document missing': 'document_upload',
    'Consignment cancelled': null,
    'Transit insurance required': 'insurance_company',
    'Transit insurance expired': 'insurance_valid_to',
    'Delivery information incomplete': 'consignee_name',
  });

  const scrollToMissingRequirement = useCallback((item, readinessData) => {
    if (!item) return;
    const fieldId = FIELD_ID_MAP[item.title] || item.title?.toLowerCase().replace(/\s+/g, '_');
    if (!fieldId) return;
    const el = document.getElementById(`dispatch-${fieldId}`);
    if (el) {
      // Smooth scroll to center, accounting for sticky top navbar (~28px)
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      // Apply highlight ring
      el.classList.add('ring-4', 'ring-amber-400/60', 'border-amber-500', 'transition-all', 'duration-300');
      // Focus
      el.focus({ preventScroll: true });
      // Remove highlight after animation
      setTimeout(() => {
        el.classList.remove('ring-4', 'ring-amber-400/60', 'border-amber-500');
      }, 2000);
    } else {
      // Fallback: scroll page top
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }, []);

  const run = useCallback(async (name, fn, onSuccess) => {
    if (onRun) return onRun(name, fn);
    try {
      await fn();
      await onRefresh?.();
      onSuccess?.();
      return true;
    } catch {
      return false;
    }
  }, [onRun, onRefresh]);

  const addLedgerRow = (setter, prefix) => {
    setter((rows) => (
      rows.length >= 50
        ? rows
        : [...rows, { id: `${prefix}-local-${nextLedgerId.current++}`, label: '', amount: '' }]
    ));
  };
  const updateLedgerRow = (setter, id, field, value) => {
    setter((rows) => rows.map((row) => (row.id === id ? { ...row, [field]: value } : row)));
  };
  const removeLedgerRow = (setter, id) => {
    setter((rows) => rows.filter((row) => row.id !== id));
  };

  const buildDraftPayload = () => {
    const payload = {};

    // Delivery & POD — send only edited fields. The backend treats an absent
    // key as "keep stored value" and an explicit null as "clear".
    const baseDelivery = seedDeliveryForm(ws);
    const deliveryPatch = {};
    if (deliveryForm) {
      for (const key of ['delivery_number', 'consignee_name', 'consignee_contact']) {
        const before = String(baseDelivery[key] ?? '');
        const after = String(deliveryForm[key] ?? '');
        if (after !== before) {
          deliveryPatch[key] = after.trim() ? after : null;
        }
      }
      const beforePod = typeof baseDelivery.pod_required === 'boolean' ? baseDelivery.pod_required : null;
      const afterPod = typeof deliveryForm.pod_required === 'boolean' ? deliveryForm.pod_required : null;
      if (afterPod !== beforePod) deliveryPatch.pod_required = afterPod;
      const beforeValue = numOrNull(baseDelivery.value_of_goods);
      const afterValue = numOrNull(deliveryForm.value_of_goods);
      if (afterValue !== beforeValue) deliveryPatch.value_of_goods = afterValue;
    }
    if (Object.keys(deliveryPatch).length) payload.delivery = deliveryPatch;

    // LR / GR — only when the operator actually edited the record.
    const baseLrGr = seedLrGrForm(ws);
    const lrGrChanged = lrGrForm.document_type !== baseLrGr.document_type
      || String(lrGrForm.reference_number ?? '') !== String(baseLrGr.reference_number ?? '')
      || String(lrGrForm.issued_at ?? '') !== String(baseLrGr.issued_at ?? '')
      || String(lrGrForm.remarks ?? '') !== String(baseLrGr.remarks ?? '');
    if (lrGrChanged) {
      payload.lr_gr = {
        document_type: lrGrForm.document_type || 'LR',
        reference_number: lrGrForm.reference_number || undefined,
        issued_at: lrGrForm.issued_at || undefined,
        remarks: lrGrForm.remarks || undefined,
      };
    }

    // E-way bill — only when edited; a blank section never creates a record.
    const baseEway = seedEwayForm(ws);
    const ewayChanged = ['eway_bill_number', 'eway_bill_date', 'expiry_at', 'remarks'].some(
      (key) => String(ewayForm[key] ?? '') !== String(baseEway[key] ?? ''),
    );
    if (ewayChanged) {
      payload.eway_bill = {
        eway_bill_number: ewayForm.eway_bill_number || undefined,
        eway_bill_date: ewayForm.eway_bill_date || undefined,
        expiry_at: ewayForm.expiry_at || undefined,
        remarks: ewayForm.remarks || undefined,
      };
    }

    // Transit insurance — only when edited; blank form never creates a policy.
    const baseIns = seedInsuranceForm(ws);
    const insChanged = (
      (typeof insForm.insured === 'boolean' ? insForm.insured : null)
        !== (typeof baseIns.insured === 'boolean' ? baseIns.insured : null)
      || String(insForm.insurance_company ?? '') !== String(baseIns.insurance_company ?? '')
      || String(insForm.policy_number ?? '') !== String(baseIns.policy_number ?? '')
      || numOrNull(insForm.sum_insured) !== numOrNull(baseIns.sum_insured)
      || String(insForm.claim_contact ?? '') !== String(baseIns.claim_contact ?? '')
      || String(insForm.valid_from ?? '') !== String(baseIns.valid_from ?? '')
      || String(insForm.valid_to ?? '') !== String(baseIns.valid_to ?? '')
    );
    if (insChanged) {
      payload.insurance = {
        insured: insForm.insured,
        insurance_company: insForm.insurance_company || undefined,
        policy_number: insForm.policy_number || undefined,
        sum_insured: numOrNull(insForm.sum_insured) ?? undefined,
        claim_contact: insForm.claim_contact || undefined,
        valid_from: insForm.valid_from || undefined,
        valid_to: insForm.valid_to || undefined,
      };
    }

    // Charge ledgers — each ledger is saved only when its rows actually changed.
    const nextCompany = serializeLedger(companyCharges);
    const baseCompany = serializeLedger(ws.charges.company_charges);
    if (JSON.stringify(nextCompany) !== JSON.stringify(baseCompany)) {
      payload.company_charges = nextCompany;
    }
    const nextVendor = serializeLedger(vendorCharges);
    const baseVendor = serializeLedger(ws.charges.vendor_charges);
    if (JSON.stringify(nextVendor) !== JSON.stringify(baseVendor)) {
      payload.vendor_charges = nextVendor;
    }

    return payload;
  };

  /* ── Read-only display values derived from the server payload ─────────── */
  const { header, shipment, vehicle, driver, loading, lr_gr: lrGr, insurance, charges, delivery } = ws;
  const ewayInternal = ws.eway_bill?.internal || null;
  const routeFrom =
    header.route?.from
    || [shipment.pickup, shipment.pickup_city].filter(Boolean).join(', ')
    || null;
  const routeTo =
    header.route?.to
    || [shipment.drop, shipment.drop_city].filter(Boolean).join(', ')
    || null;
  const customerDisplay =
    customerName
    || header.customer?.name
    || shipment.consignor
    || trip?.booking?.customer_name
    || null;
  const vehicleNo = vehicle?.vehicle_number || header.vehicle?.vehicle_number || null;
  const vehicleType = vehicle?.vehicle_type || header.vehicle?.vehicle_type || null;
  const driverName = driver?.driver_name || header.driver?.driver_name || null;
  const driverMobile = driver?.mobile || null;
  const tripNumber =
    ws.raw?.trip_number
    || header.trip_number
    || trip?.trip_number
    || `Trip #${tripId}`;
  const distanceKm = numOrNull(shipment.distance_km ?? header.route?.distance_km);
  const bookingRef =
    trip?.booking?.booking_number
    || trip?.booking_number
    || trip?.booking_reference
    || null;
  const statusLabel = activeStatus ? activeStatus.replace(/_/g, ' ') : 'NOT DISPATCHED';
  const podRequiredDisplay = ws.delivery?.pod_required ?? deliveryForm?.pod_required ?? null;

  const rawDocItems = ws.documents.length ? ws.documents : (Array.isArray(documents) ? documents : []);
  const docItems = rawDocItems
    .filter((item) => item && item.document_type)
    .map((item) => {
      const nested = item.document && typeof item.document === 'object' ? item.document : {};
      const status = item.document_status ?? nested.document_status ?? 'PENDING';
      return {
        document_type: item.document_type,
        required: Boolean(item.required),
        satisfied: Boolean(item.satisfied),
        is_present: Boolean(
          item.is_present
          ?? item.is_uploaded
          ?? nested.document_id
          ?? (status === 'PRESENT' || status === 'VERIFIED'),
        ),
        document_status: status,
        reference_number: item.reference_number ?? nested.reference_number ?? null,
        uploaded_at: item.uploaded_at ?? nested.created_at ?? null,
        file_url: item.file_url ?? nested.file_url ?? null,
        document_id: item.document_id ?? nested.document_id ?? null,
        verified: Boolean(item.verified ?? item.is_verified ?? nested.is_verified),
      };
    });
  const requiredDocs = docItems.filter((item) => item.required);
  const satisfiedRequiredDocs = requiredDocs.filter((item) => item.satisfied);

  const insuranceRequired = Boolean(insurance?.requirement?.required);
  const insuranceSource = humanize(insurance?.requirement?.source);
  const insuranceExistingDoc = insurance?.document || null;
  const insuranceExistingHref =
    insuranceExistingDoc?.file_url && insuranceExistingDoc?.document_id
      ? ops.documentFileUrl(tripId, insuranceExistingDoc.document_id)
      : null;
  const ewayDocHref =
    ewayInternal?.document?.file_url && ewayInternal?.document?.document_id
      ? ops.documentFileUrl(tripId, ewayInternal.document.document_id)
      : null;
  const lrGrDocHref =
    lrGr?.document?.file_url && lrGr?.document?.document_id
      ? ops.documentFileUrl(tripId, lrGr.document.document_id)
      : null;

  const kpiItems = [
    {
      label: 'Billing Total',
      value: inr(charges.total),
      sub: charges.freight != null ? `Freight ${inr(charges.freight)}` : 'Quotation snapshot',
      icon: IndianRupee,
      tone: 'indigo',
    },
    {
      label: 'LR / GR',
      value: lrGr?.number || 'Pending',
      sub: lrGr?.number ? 'Recorded on file' : 'Required before dispatch',
      icon: FileText,
      tone: lrGr?.number ? 'sky' : 'amber',
    },
    {
      label: 'E-Way Bill',
      value: ewayInternal?.number || 'Not recorded',
      sub: ewayInternal?.status ? humanize(ewayInternal.status) : 'Internal record',
      icon: Zap,
      tone: ewayInternal?.number ? 'amber' : 'slate',
    },
    {
      label: 'Transit Insurance',
      value: insurance?.insured
        ? (insurance.policy_number || 'Insured')
        : insuranceRequired ? 'Required' : 'Not opted',
      sub: insurance?.insured
        ? (insurance.insurance_company || 'Policy on file')
        : insuranceRequired ? 'Mandatory cover' : 'Optional cover',
      icon: ShieldCheck,
      tone: insurance?.insured ? 'teal' : insuranceRequired ? 'amber' : 'slate',
    },
    {
      label: 'Dispatch Readiness',
      value: readiness ? (readiness.ready ? 'Ready' : 'Blocked') : 'Not checked',
      sub: readiness
        ? `${readiness.summary?.passed ?? 0}/${readiness.summary?.total ?? readiness.checks.length} checks passed`
        : 'Awaiting server check',
      icon: readiness ? (readiness.ready ? CheckCircle2 : AlertTriangle) : Clock,
      tone: readiness ? (readiness.ready ? 'emerald' : 'rose') : 'slate',
    },
  ];

  const hasSnapshot =
    charges.freight !== null
    || charges.additional_charges !== null
    || charges.total !== null
    || (charges.source && charges.source !== 'NONE');

  return (
    <ErrorBoundary
      fallback={({ retry, refresh }) => (
        <div className="flex min-h-screen w-full items-center justify-center bg-[#EEF2F6] px-4 py-10">
          <section className="w-full max-w-lg rounded-2xl border border-rose-200 bg-white p-6 text-center shadow-[0_10px_30px_-12px_rgba(15,23,42,0.18)]">
            <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-rose-50 text-rose-600" aria-hidden="true">
              <AlertTriangle size={22} />
            </span>
            <h1 className="mt-4 text-[16px] font-bold text-slate-900">Dispatch workspace could not be displayed</h1>
            <p className="mt-1.5 text-[12.5px] leading-relaxed text-slate-600">
              Try again, or refresh the page to reload the latest trip data.
            </p>
            <div className="mt-4 flex flex-wrap justify-center gap-2">
              {retry ? (
                <button
                  type="button"
                  onClick={retry}
                  className="rounded-xl bg-indigo-600 px-4 py-2 text-[12.5px] font-bold text-white transition hover:bg-indigo-700"
                >
                  Try Again
                </button>
              ) : null}
              <button
                type="button"
                onClick={refresh}
                className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-[12.5px] font-semibold text-slate-700 transition hover:bg-slate-50"
              >
                Refresh Page
              </button>
            </div>
          </section>
        </div>
      )}
    >
      {workspaceError ? (
        <div className="flex min-h-screen w-full items-center justify-center bg-[#EEF2F6] px-4 py-10">
          <section className="w-full max-w-xl rounded-2xl border border-rose-200 bg-white p-6 shadow-[0_10px_30px_-12px_rgba(15,23,42,0.18)]">
            <div className="flex items-start gap-3">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-rose-50 text-rose-600" aria-hidden="true">
                <AlertTriangle size={20} />
              </span>
              <div className="min-w-0">
                <h1 className="text-[16px] font-bold text-slate-900">Dispatch readiness could not be verified</h1>
                <p className="mt-1 text-[12.5px] leading-relaxed text-slate-600">
                  Readiness could not be confirmed, so dispatch stays locked. Retry the check or reload the page.
                </p>
              </div>
            </div>
            <p className="mt-3 break-words rounded-xl border border-rose-100 bg-rose-50 px-3 py-2 text-[11.5px] text-rose-800">
              {workspaceError}
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => run('readiness-retry', () => undefined)}
                disabled={busy === 'readiness-retry'}
                className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-[12.5px] font-bold text-white transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {busy === 'readiness-retry' ? <Loader2 size={14} className="animate-spin" aria-hidden="true" /> : null}
                {busy === 'readiness-retry' ? 'Checking…' : 'Retry Readiness Check'}
              </button>
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="inline-flex min-h-[40px] items-center justify-center rounded-xl border border-slate-200 bg-white px-4 py-2 text-[12.5px] font-semibold text-slate-700 transition hover:bg-slate-50"
              >
                Reload Page
              </button>
            </div>
          </section>
        </div>
      ) : !workspace ? (
        <div className="flex min-h-screen w-full items-center justify-center bg-[#EEF2F6] px-4 py-10">
          <div className="flex items-center gap-3 rounded-2xl border border-slate-200/80 bg-white px-5 py-4 text-[12.5px] font-semibold text-slate-600 shadow-[0_2px_10px_-3px_rgba(15,23,42,0.08)]">
            <Loader2 size={16} className="animate-spin text-indigo-600" aria-hidden="true" />
            Loading dispatch workspace…
          </div>
        </div>
      ) : (
        <div
          className="min-h-screen w-full bg-[#EEF2F6] text-slate-900"
          style={{
            backgroundImage:
              'radial-gradient(900px 340px at 10% -8%, rgba(99,102,241,0.10), transparent 62%), radial-gradient(820px 320px at 92% -10%, rgba(14,165,233,0.10), transparent 60%)',
          }}
        >
          <div className="mx-auto w-full max-w-[1440px] px-4 pb-10 pt-5 sm:px-6 lg:px-8">
            <div className="space-y-5">
              <StageCycle stages={stages} status={activeStatus} tripId={tripId} trip={trip} />

              <DispatchHero
                tripId={tripId}
                tripNumber={tripNumber}
                customerName={customerDisplay}
                vehicleNo={vehicleNo}
                driverName={driverName}
                activeStatus={activeStatus}
                ready={Boolean(readiness?.ready)}
                shipped={shipped}
                routeFrom={routeFrom}
                routeTo={routeTo}
                distanceKm={distanceKm}
              />

              {actionError ? (
                <div role="alert" className="flex items-start gap-2 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-[12px] text-rose-900">
                  <AlertTriangle size={15} className="mt-0.5 shrink-0 text-rose-600" aria-hidden="true" />
                  <p className="min-w-0 break-words font-medium leading-snug">{actionError}</p>
                </div>
              ) : null}

              {shipped ? (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-200 bg-emerald-50/80 px-4 py-3">
                  <div className="flex min-w-0 items-start gap-2.5">
                    <CheckCircle2 size={17} className="mt-0.5 shrink-0 text-emerald-600" aria-hidden="true" />
                    <div className="min-w-0">
                      <p className="text-[12.5px] font-bold text-emerald-900">Vehicle dispatched</p>
                      <p className="mt-0.5 break-words text-[11.5px] text-emerald-800">
                        {ws.dispatch?.dispatched_at
                          ? `Recorded ${fmtDate(ws.dispatch.dispatched_at, true)}`
                          : 'Dispatch recorded on this trip.'}
                        {vehicleNo ? ` · ${vehicleNo}` : ''}
                        {driverName ? ` · ${driverName}` : ''}
                      </p>
                    </div>
                  </div>
                  <Link
                    to={`/admin/trips/${tripId}/transit`}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-[12px] font-bold text-white transition hover:bg-emerald-700"
                  >
                    Open Transit Workspace
                    <ArrowRight size={14} aria-hidden="true" />
                  </Link>
                </div>
              ) : null}

              <KpiStrip items={kpiItems} />

              <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
                <main className="min-w-0 space-y-6 lg:col-span-8">
                  {/* ══ SHIPMENT DETAILS ═══════════════════════════════════ */}
                  <Card
                    accent="indigo"
                    icon={Package}
                    title="Shipment Details"
                    subtitle="Consignor, consignee, goods and declared value"
                    right={<SectionBadge section="Dispatch Details" stats={sectionStats} />}
                  >
                    <dl className="grid grid-cols-1 gap-x-5 gap-y-4 sm:grid-cols-2 lg:grid-cols-3">
                      <InfoField label="Consignor" value={shipment.consignor || '—'} />
                      <InfoField label="Consignee" value={delivery.consignee_name || shipment.consignee_name || '—'} />
                      <InfoField label="Contact" value={delivery.consignee_contact || shipment.consignee_contact || '—'} />
                      <InfoField label="Pickup" value={routeFrom || '—'} />
                      <InfoField label="Drop" value={routeTo || '—'} />
                      <InfoField label="Goods" value={shipment.goods_description || '—'} />
                      <InfoField
                        label="Planned Qty"
                        value={formatQuantity(
                          shipment.planned_quantity,
                          shipment.planned_quantity_unit || 'pcs',
                        )}
                      />
                      <InfoField
                        label="Actual Qty"
                        value={formatQuantity(
                          shipment.actual_quantity ?? loading.actual_quantity,
                          shipment.actual_quantity_unit
                            ?? shipment.planned_quantity_unit
                            ?? loading.actual_quantity_unit
                            ?? 'pcs',
                        )}
                      />
                      <InfoField label="Planned Weight" value={formatWeight(shipment.planned_weight_kg)} />
                      <InfoField
                        label="Actual Weight"
                        value={formatWeight(shipment.actual_weight_kg ?? loading.actual_weight_kg)}
                      />
                      <InfoField label="Trip Type" value={titleCase(shipment.trip_type) || '—'} />
                      <InfoField label="Distance" value={formatDistance(distanceKm)} />
                      <InfoField label="Expected Delivery" value={fmtDate(shipment.expected_delivery_date)} />
                      <InfoField
                        label="Declared Value"
                        value={shipment.value_of_goods != null ? inr(shipment.value_of_goods) : 'Not declared'}
                        sub={
                          shipment.value_of_goods == null && charges.freight != null
                            ? `Quotation freight ${inr(charges.freight)} used for E-Way threshold`
                            : null
                        }
                      />
                    </dl>

                    <div className="mt-5 border-t border-slate-100 pt-5">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div>
                          <p className="text-[10.5px] font-bold uppercase tracking-[0.14em] text-indigo-700">
                            Delivery &amp; POD Capture
                          </p>
                          <p className="mt-1 text-[11.5px] leading-snug text-slate-500">
                            Consignee contact and POD decision must be recorded before the vehicle leaves.
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => run('delivery', () => ops.saveDeliveryInfo(tripId, {
                            delivery_number: deliveryForm?.delivery_number || '',
                            consignee_name: deliveryForm?.consignee_name || '',
                            consignee_contact: deliveryForm?.consignee_contact || '',
                            pod_required: deliveryForm?.pod_required,
                            value_of_goods: deliveryForm?.value_of_goods === '' || deliveryForm?.value_of_goods == null
                              ? undefined
                              : Number(deliveryForm.value_of_goods),
                          }))}
                          disabled={shipped || busy === 'delivery'}
                          className="inline-flex min-h-[36px] items-center justify-center gap-1.5 rounded-lg border border-indigo-200 bg-white px-3.5 py-2 text-[12px] font-semibold text-indigo-700 shadow-sm transition hover:bg-indigo-50 disabled:cursor-not-allowed disabled:opacity-50"
                        >
                          {busy === 'delivery'
                            ? <Loader2 size={14} className="animate-spin" aria-hidden="true" />
                            : <Save size={14} aria-hidden="true" />}
                          {busy === 'delivery' ? 'Saving…' : 'Save Delivery Info'}
                        </button>
                      </div>

                      <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                        <FormField label="Consignee Name" required>
                          <input
                            id="dispatch-consignee_name"
                            type="text"
                            value={deliveryForm?.consignee_name || ''}
                            onChange={(e) => {
                              setDeliveryForm((prev) => ({ ...prev, consignee_name: e.target.value }));
                              setDirtyDeliveryFields((prev) => new Set(prev).add('consignee_name'));
                            }}
                            disabled={shipped}
                            placeholder="Consignee / receiving party"
                            className={inputIndigo}
                          />
                        </FormField>
                        <FormField label="Consignee Contact" required>
                          <input
                            id="dispatch-consignee_contact"
                            type="text"
                            value={deliveryForm?.consignee_contact || ''}
                            onChange={(e) => {
                              setDeliveryForm((prev) => ({ ...prev, consignee_contact: e.target.value }));
                              setDirtyDeliveryFields((prev) => new Set(prev).add('consignee_contact'));
                            }}
                            disabled={shipped}
                            placeholder="Phone number"
                            className={inputIndigo}
                          />
                        </FormField>
                        <FormField label="POD Required" required>
                          <SegmentedYesNo
                            name="dispatch_pod_required"
                            id="dispatch-pod_required"
                            value={deliveryForm?.pod_required ?? null}
                            onChange={(value) => {
                              setDeliveryForm((prev) => ({ ...prev, pod_required: value }));
                              setDirtyDeliveryFields((prev) => new Set(prev).add('pod_required'));
                            }}
                            disabled={shipped}
                            tone="indigo"
                          />
                        </FormField>
                        <FormField label="Value of Goods (₹)" hint="Used to decide if an E-Way Bill is required.">
                          <input
                            id="dispatch-value_of_goods"
                            type="number"
                            min="0"
                            step="0.01"
                            inputMode="decimal"
                            value={deliveryForm?.value_of_goods ?? ''}
                            onChange={(e) => {
                              setDeliveryForm((prev) => ({ ...prev, value_of_goods: e.target.value }));
                              setDirtyDeliveryFields((prev) => new Set(prev).add('value_of_goods'));
                            }}
                            disabled={shipped}
                            placeholder="0.00"
                            className={cx(inputIndigo, 'tabular-nums')}
                          />
                        </FormField>
                        <FormField label="Delivery Number" hint="Optional — often assigned at unloading.">
                          <input
                            type="text"
                            value={deliveryForm?.delivery_number || ''}
                            onChange={(e) => setDeliveryForm((prev) => ({ ...prev, delivery_number: e.target.value }))}
                            disabled={shipped}
                            placeholder="Delivery reference"
                            className={inputIndigo}
                          />
                        </FormField>
                      </div>
                    </div>
                  </Card>

                  {/* ══ VEHICLE & DRIVER ═══════════════════════════════════ */}
                  <VehicleDriverCards
                    vehicle={vehicle}
                    driver={driver}
                    vehicleNo={vehicleNo}
                    vehicleType={vehicleType}
                    driverName={driverName}
                    driverMobile={driverMobile}
                    sectionStats={sectionStats}
                  />

                  {/* ══ TRANSIT DOCUMENTS & LR/GR ══════════════════════════ */}
                  <Card
                    accent="sky"
                    icon={FileText}
                    title="Transit Documents"
                    subtitle="Document checklist and LR / GR record"
                    right={<>
                      <SectionBadge section="Transit Documents" stats={sectionStats} />
                    </>}
                  >
                    <ul className="space-y-2">
                      {docItems.map((item) => {
                        const type = item.document_type;
                        const label = DOCUMENT_LABEL[type] || titleCase(type) || type;
                        const selectable = UPLOADABLE.includes(type);
                        const selected = selectable && uploadType === type;
                        const meta = [
                          item.reference_number ? `Ref ${item.reference_number}` : null,
                          item.uploaded_at ? `Uploaded ${fmtDate(item.uploaded_at)}` : null,
                          item.verified ? 'Verified' : null,
                        ].filter(Boolean).join(' · ') || (
                          item.required ? 'Pending upload' : 'Optional document'
                        );

                        let pill;
                        if (item.satisfied) {
                          pill = (
                            <StatusPill tone="emerald">
                              <Check size={11} strokeWidth={3} aria-hidden="true" />
                              Loaded
                            </StatusPill>
                          );
                        } else if (item.required) {
                          pill = item.is_present
                            ? <StatusPill tone="amber">Pending</StatusPill>
                            : <StatusPill tone="rose">Required</StatusPill>;
                        } else {
                          pill = item.is_present
                            ? <StatusPill tone="amber">Pending</StatusPill>
                            : <StatusPill tone="slate">Optional</StatusPill>;
                        }

                        return (
                          <li
                            key={type}
                            className={cx(
                              'flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3 py-2.5 transition',
                              selected
                                ? 'border-sky-200 bg-sky-50/60'
                                : 'border-slate-100 bg-white hover:border-sky-100 hover:bg-sky-50/30',
                            )}
                          >
                            <button
                              type="button"
                              disabled={!selectable}
                              onClick={() => { if (selectable) setUploadType(type); }}
                              title={selectable ? `Select ${label} for upload` : undefined}
                              className={cx(
                                'flex min-w-0 flex-1 items-center gap-3 rounded-lg px-1 py-0.5 text-left transition',
                                selectable ? 'cursor-pointer' : 'cursor-default',
                              )}
                            >
                              <span
                                className={cx(
                                  'flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border',
                                  item.satisfied
                                    ? 'border-emerald-100 bg-emerald-50 text-emerald-700'
                                    : item.required
                                      ? 'border-rose-100 bg-rose-50 text-rose-500'
                                      : 'border-slate-200 bg-slate-50 text-slate-400',
                                )}
                                aria-hidden="true"
                              >
                                {item.satisfied ? <FileCheck2 size={16} /> : <FileText size={16} />}
                              </span>
                              <span className="min-w-0 flex-1">
                                <span className="block truncate text-[12.5px] font-semibold text-slate-800">{label}</span>
                                <span className="mt-0.5 block truncate text-[10.5px] text-slate-500">{meta}</span>
                              </span>
                            </button>
                            <div className="flex shrink-0 items-center gap-2">
                              {pill}
                              {item.file_url && item.document_id ? (
                                <a
                                  href={ops.documentFileUrl(tripId, item.document_id)}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="text-[11px] font-bold text-sky-700 underline decoration-sky-300 underline-offset-2 hover:text-sky-900"
                                >
                                  View
                                </a>
                              ) : null}
                            </div>
                          </li>
                        );
                      })}
                    </ul>

                    <div className="mt-4 flex flex-wrap items-end gap-3 rounded-xl border border-sky-100 bg-sky-50/40 p-3.5">
                      <div className="w-full sm:w-[220px]">
                        <FormField label="Upload Document Type">
                          <select
                            value={uploadType}
                            onChange={(e) => setUploadType(e.target.value)}
                            className={inputBase}
                          >
                            {UPLOADABLE.map((type) => (
                              <option key={type} value={type}>{DOCUMENT_LABEL[type] || type}</option>
                            ))}
                          </select>
                        </FormField>
                      </div>
                      <label
                        className={cx(
                          'inline-flex min-h-[42px] cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-sky-600 px-4 py-2.5 text-[12px] font-bold text-white shadow-sm shadow-sky-600/20 transition hover:bg-sky-700',
                          busy === 'upload' && 'pointer-events-none opacity-60',
                        )}
                      >
                        <input
                          type="file"
                          accept=".pdf,.png,.jpg,.jpeg,.webp,.gif,.txt,.csv"
                          className="sr-only"
                          disabled={busy === 'upload'}
                          onChange={(e) => {
                            const file = e.target.files?.[0];
                            e.target.value = '';
                            if (!file) return;
                            run('upload', async () => {
                              const stored = await readFileBase64(file);
                              await ops.uploadDocument(tripId, {
                                document_type: uploadType,
                                file_name: file.name,
                                file_content: stored,
                              });
                              setUploadType('OTHER');
                            });
                          }}
                        />
                        {busy === 'upload'
                          ? <Loader2 size={14} className="animate-spin" aria-hidden="true" />
                          : <UploadCloud size={15} aria-hidden="true" />}
                        {busy === 'upload' ? 'Uploading…' : 'Upload Document'}
                      </label>
                      <p className="w-full text-[10.5px] leading-snug text-slate-500 sm:w-auto sm:flex-1">
                        Select a checklist row to pick its type. File bytes are stored on the server against this trip.
                      </p>
                    </div>

                    <div className="mt-5 border-t border-slate-100 pt-5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="text-[10.5px] font-bold uppercase tracking-[0.14em] text-sky-800">
                          LR / GR Record
                        </p>
                        <StatusPill tone={lrGr?.number ? 'emerald' : 'amber'}>
                          {lrGr?.number || 'Pending'}
                        </StatusPill>
                      </div>

                      <div className="mt-4 grid gap-4 sm:grid-cols-2">
                        <FormField label="Document Type" required>
                          <select
                            value={lrGrForm.document_type}
                            onChange={(e) => setLrGrForm((prev) => ({ ...prev, document_type: e.target.value }))}
                            className={inputBase}
                          >
                            <option value="LR">LR — Lorry Receipt (issued at loading)</option>
                            <option value="GR">GR — Goods Receipt</option>
                          </select>
                        </FormField>
                        <FormField label="LR / GR Number" required>
                          <input
                            id="dispatch-lr_gr_number"
                            type="text"
                            value={lrGrForm.reference_number}
                            onChange={(e) => setLrGrForm((prev) => ({ ...prev, reference_number: e.target.value }))}
                            placeholder="LR-2026-00125"
                            className={inputBase}
                          />
                        </FormField>
                        <FormField label="LR / GR Date">
                          <input
                            type="date"
                            value={lrGrForm.issued_at}
                            onChange={(e) => setLrGrForm((prev) => ({ ...prev, issued_at: e.target.value }))}
                            className={inputBase}
                          />
                        </FormField>
                        <FormField label="Upload LR / GR" hint="PDF or image stored on the server.">
                          <input
                            id="dispatch-document_upload"
                            type="file"
                            accept=".pdf,.png,.jpg,.jpeg,.webp,.gif"
                            onChange={(e) => setLrGrFile(e.target.files?.[0] || null)}
                            className="mt-1.5 block w-full cursor-pointer rounded-xl border border-slate-200 bg-white text-[12px] text-slate-500 file:mr-3 file:rounded-l-xl file:border-0 file:bg-sky-50 file:px-3 file:py-2.5 file:text-[11.5px] file:font-bold file:text-sky-700 hover:file:bg-sky-100"
                          />
                        </FormField>
                        <div className="sm:col-span-2">
                          <FormField label="Remarks">
                            <input
                              type="text"
                              value={lrGrForm.remarks}
                              onChange={(e) => setLrGrForm((prev) => ({ ...prev, remarks: e.target.value }))}
                              placeholder="Optional remarks"
                              className={inputBase}
                            />
                          </FormField>
                        </div>
                      </div>

                      <div className="mt-4 flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => run('lrgr', async () => {
                            await ops.saveLrGr(tripId, {
                              document_type: lrGrForm.document_type,
                              reference_number: lrGrForm.reference_number,
                              issued_at: lrGrForm.issued_at || undefined,
                              remarks: lrGrForm.remarks || undefined,
                              file_name: lrGrFile?.name,
                              file_content: await readFileBase64(lrGrFile),
                            });
                          })}
                          disabled={busy === 'lrgr'}
                          className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl bg-sky-600 px-4 py-2.5 text-[12px] font-bold text-white shadow-sm shadow-sky-600/20 transition hover:bg-sky-700 disabled:cursor-not-allowed disabled:opacity-50"
                        >
                          {busy === 'lrgr'
                            ? <Loader2 size={14} className="animate-spin" aria-hidden="true" />
                            : <Save size={14} aria-hidden="true" />}
                          {busy === 'lrgr' ? 'Saving…' : 'Save LR/GR'}
                        </button>
                        {lrGrDocHref ? (
                          <a
                            href={lrGrDocHref}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-[12px] font-semibold text-slate-700 transition hover:bg-slate-50"
                          >
                            <FileText size={14} aria-hidden="true" />
                            View recorded LR/GR
                          </a>
                        ) : null}
                      </div>
                    </div>
                  </Card>

                  {/* ══ E-WAY BILL ════════════════════════════════════════ */}
                  <Card
                    accent="amber"
                    icon={Zap}
                    title="E-Way Bill"
                    subtitle="Internal operational record — no government portal update"
                    right={<SectionBadge section="E-Way Bill" stats={sectionStats} />}
                  >
                    <div className="flex items-start gap-2 rounded-xl border border-amber-200/80 bg-amber-50/70 px-3.5 py-3 text-[11.5px] leading-snug text-amber-900">
                      <Info size={14} className="mt-0.5 shrink-0 text-amber-700" aria-hidden="true" />
                      <p>
                        <span className="font-semibold">Internal record only.</span> Saving here does not update the
                        government e-way bill portal.
                      </p>
                    </div>

                    {ewayInternal?.vehicle_update_required ? (
                      <div className="mt-3 rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-3 text-[11.5px] leading-snug text-amber-900">
                        <p className="font-bold">Vehicle change — amend the paper we hold</p>
                        <p className="mt-1">
                          Previous vehicle: <strong>{ewayInternal.previous_vehicle_number || '—'}</strong>
                          {' · '}
                          Current vehicle: <strong>{ewayInternal.current_vehicle_number || vehicleNo || '—'}</strong>
                        </p>
                      </div>
                    ) : null}

                    <div className="mt-4 grid gap-4 sm:grid-cols-2">
                      <FormField label="E-Way Bill Number" required>
                        <input
                          id="dispatch-eway_bill_number"
                          type="text"
                          value={ewayForm.eway_bill_number}
                          onChange={(e) => setEwayForm((prev) => ({ ...prev, eway_bill_number: e.target.value }))}
                          placeholder="121234567890"
                          className={cx(inputAmber, 'tabular-nums')}
                        />
                      </FormField>
                      <FormField label="E-Way Bill Date">
                        <input
                          type="date"
                          value={ewayForm.eway_bill_date}
                          onChange={(e) => setEwayForm((prev) => ({ ...prev, eway_bill_date: e.target.value }))}
                          className={inputAmber}
                        />
                      </FormField>
                      <FormField label="Expiry Date">
                        <input
                          id="dispatch-eway_bill_expiry"
                          type="date"
                          value={ewayForm.expiry_at}
                          onChange={(e) => setEwayForm((prev) => ({ ...prev, expiry_at: e.target.value }))}
                          className={inputAmber}
                        />
                      </FormField>
                      <FormField label="Current Vehicle">
                        <input
                          type="text"
                          value={vehicleNo || ''}
                          readOnly
                          placeholder="—"
                          className={cx(inputAmber, 'bg-slate-50 font-mono tabular-nums text-slate-600')}
                        />
                      </FormField>
                      <FormField label="Upload E-Way Bill" hint="PDF or image stored on the server.">
                        <input
                          type="file"
                          accept=".pdf,.png,.jpg,.jpeg,.webp,.gif"
                          onChange={(e) => setEwayFile(e.target.files?.[0] || null)}
                          className="mt-1.5 block w-full cursor-pointer rounded-xl border border-slate-200 bg-white text-[12px] text-slate-500 file:mr-3 file:rounded-l-xl file:border-0 file:bg-amber-50 file:px-3 file:py-2.5 file:text-[11.5px] file:font-bold file:text-amber-700 hover:file:bg-amber-100"
                        />
                      </FormField>
                      <FormField label="Remarks">
                        <textarea
                          value={ewayForm.remarks}
                          onChange={(e) => setEwayForm((prev) => ({ ...prev, remarks: e.target.value }))}
                          rows={3}
                          placeholder="Optional remarks"
                          className={inputAmber}
                        />
                      </FormField>
                    </div>

                    <div className="mt-4 flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => run('eway', async () => {
                          await ops.saveEwayBill(tripId, {
                            eway_bill_number: ewayForm.eway_bill_number,
                            eway_bill_date: ewayForm.eway_bill_date || undefined,
                            expiry_at: ewayForm.expiry_at || undefined,
                            remarks: ewayForm.remarks || undefined,
                            file_name: ewayFile?.name,
                            file_content: await readFileBase64(ewayFile),
                          });
                        })}
                        disabled={busy === 'eway'}
                        className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl bg-amber-600 px-4 py-2.5 text-[12px] font-bold text-white shadow-sm shadow-amber-600/20 transition hover:bg-amber-700 disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        {busy === 'eway'
                          ? <Loader2 size={14} className="animate-spin" aria-hidden="true" />
                          : <Save size={14} aria-hidden="true" />}
                        {busy === 'eway' ? 'Saving…' : 'Save E-Way Bill Record'}
                      </button>
                      {ewayDocHref ? (
                        <a
                          href={ewayDocHref}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-amber-200 bg-white px-3.5 py-2 text-[12px] font-semibold text-amber-800 transition hover:bg-amber-50"
                        >
                          <FileCheck2 size={14} aria-hidden="true" />
                          View uploaded E-Way Bill
                        </a>
                      ) : null}
                    </div>
                  </Card>

                  {/* ══ TRANSIT INSURANCE ═════════════════════════════════ */}
                  <Card
                    accent="teal"
                    icon={ShieldCheck}
                    title="Transit Insurance"
                    subtitle="Optional unless the business rule for this consignment requires it"
                    right={<SectionBadge section="Transit Insurance" stats={sectionStats} />}
                  >
                    <div
                      className={cx(
                        'flex items-start gap-2 rounded-xl border px-3.5 py-3 text-[11.5px] leading-snug',
                        insuranceRequired
                          ? 'border-amber-200 bg-amber-50/70 text-amber-900'
                          : 'border-teal-200/80 bg-teal-50/60 text-teal-900',
                      )}
                    >
                      {insuranceRequired ? (
                        <AlertTriangle size={14} className="mt-0.5 shrink-0 text-amber-700" aria-hidden="true" />
                      ) : (
                        <ShieldCheck size={14} className="mt-0.5 shrink-0 text-teal-700" aria-hidden="true" />
                      )}
                      <p>
                        {insuranceRequired ? (
                          <>
                            Transit insurance is <strong>required</strong> for this consignment
                            {insuranceSource ? ` (${insuranceSource})` : ''}. Dispatch stays blocked until a valid
                            policy is recorded.
                          </>
                        ) : (
                          <>
                            Transit insurance is optional for this consignment. Dispatch can proceed without a policy.
                          </>
                        )}
                      </p>
                    </div>

                    <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                      <FormField label="Insured?" required>
                        <SegmentedYesNo
                          name="dispatch_insurance_insured"
                          value={insForm.insured}
                          onChange={(value) => setInsForm((prev) => ({ ...prev, insured: value }))}
                        />
                      </FormField>
                      <FormField label="Insurance Company" required={insForm.insured === true}>
                        <input
                          id="dispatch-insurance_company"
                          type="text"
                          value={insForm.insurance_company}
                          onChange={(e) => setInsForm((prev) => ({ ...prev, insurance_company: e.target.value }))}
                          disabled={insForm.insured === false}
                          placeholder="Insurer name"
                          className={inputTeal}
                        />
                      </FormField>
                      <FormField label="Policy Number">
                        <input
                          type="text"
                          value={insForm.policy_number}
                          onChange={(e) => setInsForm((prev) => ({ ...prev, policy_number: e.target.value }))}
                          disabled={insForm.insured === false}
                          placeholder="Policy number"
                          className={cx(inputTeal, 'font-mono tabular-nums')}
                        />
                      </FormField>
                      <FormField label="Sum Insured (₹)">
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          inputMode="decimal"
                          value={insForm.sum_insured}
                          onChange={(e) => setInsForm((prev) => ({ ...prev, sum_insured: e.target.value }))}
                          disabled={insForm.insured === false}
                          placeholder="0.00"
                          className={cx(inputTeal, 'tabular-nums')}
                        />
                      </FormField>
                      <FormField label="Valid From">
                        <input
                          type="date"
                          value={insForm.valid_from}
                          onChange={(e) => setInsForm((prev) => ({ ...prev, valid_from: e.target.value }))}
                          disabled={insForm.insured === false}
                          className={inputTeal}
                        />
                      </FormField>
                      <FormField label="Valid To">
                        <input
                          id="dispatch-insurance_valid_to"
                          type="date"
                          value={insForm.valid_to}
                          onChange={(e) => setInsForm((prev) => ({ ...prev, valid_to: e.target.value }))}
                          disabled={insForm.insured === false}
                          className={inputTeal}
                        />
                      </FormField>
                      <FormField label="Claim Contact">
                        <input
                          type="text"
                          value={insForm.claim_contact}
                          onChange={(e) => setInsForm((prev) => ({ ...prev, claim_contact: e.target.value }))}
                          disabled={insForm.insured === false}
                          placeholder="Phone or email"
                          className={inputTeal}
                        />
                      </FormField>
                      <div className="sm:col-span-2">
                        <span className="text-[10.5px] font-bold uppercase tracking-[0.12em] text-slate-500">
                          Certificate
                        </span>
                        <div className="mt-1.5">
                          <InsuranceUploadZone
                            file={insFile}
                            existingDoc={insuranceExistingDoc}
                            existingHref={insuranceExistingHref}
                            onPick={setInsFile}
                            onRemove={() => setInsFile(null)}
                            disabled={busy === 'insurance'}
                          />
                        </div>
                      </div>
                    </div>

                    <div className="mt-4">
                      <button
                        type="button"
                        onClick={() => run('insurance', async () => {
                          await ops.saveInsurance(tripId, {
                            insured: insForm.insured,
                            insurance_company: insForm.insurance_company || undefined,
                            policy_number: insForm.policy_number || undefined,
                            sum_insured: insForm.sum_insured === '' || insForm.sum_insured == null
                              ? undefined
                              : Number(insForm.sum_insured),
                            claim_contact: insForm.claim_contact || undefined,
                            valid_from: insForm.valid_from || undefined,
                            valid_to: insForm.valid_to || undefined,
                            file_name: insFile?.name,
                            file_content: await readFileBase64(insFile),
                          });
                        })}
                        disabled={busy === 'insurance'}
                        className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-teal-600 to-emerald-600 px-4 py-2.5 text-[12px] font-bold text-white shadow-md shadow-teal-600/20 transition hover:from-teal-700 hover:to-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        {busy === 'insurance'
                          ? <Loader2 size={14} className="animate-spin" aria-hidden="true" />
                          : <Save size={14} aria-hidden="true" />}
                        {busy === 'insurance' ? 'Saving…' : 'Save Insurance'}
                      </button>
                    </div>
                  </Card>

                  {/* ══ ADDITIONAL CHARGES — DUAL LEDGER ══════════════════ */}
                  <Card
                    accent="violet"
                    icon={Receipt}
                    title="Additional Charges"
                    subtitle="Two independent ledgers — customer billing and vendor payable"
                    right={(
                      <StatusPill tone="indigo" className="border-violet-200 bg-violet-50 text-violet-700">
                        Saved with Save Draft
                      </StatusPill>
                    )}
                  >
                    {hasSnapshot ? (
                      <div className="rounded-xl border border-violet-100 bg-violet-50/50 px-4 py-3">
                        <p className="text-[9.5px] font-bold uppercase tracking-[0.14em] text-violet-700/75">
                          Quotation Snapshot
                        </p>
                        <div className="mt-2 flex flex-wrap items-center gap-x-5 gap-y-1.5 text-[11.5px] text-slate-600">
                          <span>
                            Freight{' '}
                            <strong className="ml-1 font-mono tabular-nums text-slate-800">{inr(charges.freight)}</strong>
                          </span>
                          <span>
                            Additional{' '}
                            <strong className="ml-1 font-mono tabular-nums text-slate-800">{inr(charges.additional_charges)}</strong>
                          </span>
                          <span>
                            Total{' '}
                            <strong className="ml-1 font-mono tabular-nums text-slate-800">{inr(charges.total)}</strong>
                          </span>
                          {charges.source && charges.source !== 'NONE' ? (
                            <span className="rounded-full border border-violet-200 bg-white px-2 py-0.5 text-[10px] font-semibold text-violet-700">
                              {titleCase(charges.source)}
                            </span>
                          ) : null}
                        </div>
                      </div>
                    ) : null}

                    <div className={cx('grid gap-4 lg:grid-cols-2', hasSnapshot && 'mt-4')}>
                      <LedgerPanel
                        title="Customer Charges"
                        subtitle="Billed to customer"
                        tone="blue"
                        icon={Building2}
                        rows={companyCharges}
                        total={ledgerSubtotal(companyCharges)}
                        onChange={(id, field, value) => updateLedgerRow(setCompanyCharges, id, field, value)}
                        onAdd={() => addLedgerRow(setCompanyCharges, 'company')}
                        onRemove={(id) => removeLedgerRow(setCompanyCharges, id)}
                      />
                      <LedgerPanel
                        title="Vendor Charges"
                        subtitle="Payable to vehicle vendor"
                        tone="amber"
                        icon={Wallet}
                        rows={vendorCharges}
                        total={ledgerSubtotal(vendorCharges)}
                        onChange={(id, field, value) => updateLedgerRow(setVendorCharges, id, field, value)}
                        onAdd={() => addLedgerRow(setVendorCharges, 'vendor')}
                        onRemove={(id) => removeLedgerRow(setVendorCharges, id)}
                      />
                    </div>

                    <p className="mt-3 flex items-start gap-1.5 text-[11px] leading-snug text-slate-500">
                      <Info size={13} className="mt-0.5 shrink-0 text-violet-500" aria-hidden="true" />
                      Customer and vendor ledgers are kept separate and never merged. Both persist when you press
                      Save Draft.
                    </p>
                  </Card>
                </main>

                {/* ══ STICKY RIGHT SIDEBAR ══════════════════════════════ */}
                <aside className="min-w-0 space-y-5 self-start lg:sticky lg:top-24 lg:col-span-4">
                  <ReadinessCard readiness={readiness} missingItems={missingItems} shipped={shipped} />
                  <TransitionGuide readiness={readiness} />
                  <QuickLinks
                    tripId={tripId}
                    trip={trip}
                    vehicleNo={vehicleNo}
                    driverName={driverName}
                    bookingRef={bookingRef}
                  />
                  <HistoryCard history={history} />
                </aside>
              </div>

              {/* ══ STICKY BOTTOM ACTION BAR ════════════════════════════ */}
              <div className="sticky bottom-4 z-30 mt-6">
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white/95 px-4 py-3.5 shadow-[0_-4px_24px_-8px_rgba(15,23,42,0.12)] backdrop-blur-md sm:px-6">
                  <div className="flex min-w-0 items-center gap-3">
                    <span
                      className={cx(
                        'inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.08em]',
                        shipped
                          ? 'border-indigo-200 bg-indigo-50 text-indigo-700'
                          : readiness?.ready
                            ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                            : 'border-amber-200 bg-amber-50 text-amber-800',
                      )}
                    >
                      <span
                        className={cx(
                          'h-1.5 w-1.5 rounded-full',
                          shipped ? 'bg-indigo-500' : readiness?.ready ? 'bg-emerald-500' : 'bg-amber-500',
                        )}
                        aria-hidden="true"
                      />
                      • {statusLabel}
                    </span>
                    <p className="min-w-0 truncate text-[11.5px] font-medium text-slate-600">
                      {shipped
                        ? 'Vehicle dispatched — paperwork remains available for reference.'
                        : readiness?.ready
                          ? (
                            <>
                              <span className="inline-flex items-center gap-1.5 rounded-full border px-2 py-1 text-[10px] font-bold uppercase tracking-[0.06em] text-emerald-800 bg-emerald-50/30">
                                All mandatory checks passed
                              </span>
                              <span className="text-emerald-700"> — Ready to dispatch.</span>
                            </>
                          )
                          : missingItems.length
                            ? (
                              <>
                                {/* Count badge */}
                                <span className="inline-flex items-center gap-1.5 rounded-full border px-2 py-1 text-[10px] font-bold uppercase tracking-[0.06em] text-amber-800 bg-amber-50/30">
                                  {missingItems.length} left
                                </span>
                                {/* Clickable missing-requirement chips */}
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    {missingItems.map((item, idx) => {
                                      const descId = `dispatch-chip-desc-${idx}`;
                                      return (
                                        <React.Fragment key={item.title + idx}>
                                          <span
                                            id={descId}
                                            className="sr-only"
                                            aria-hidden="true"
                                          >
                                            {item.title}{item.detail ? `: ${item.detail}` : ''}. Click to jump to this field.
                                          </span>
                                          <button
                                            type="button"
                                            className="inline-flex items-center gap-1 rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1 text-[10.5px] font-medium text-amber-800 hover:bg-amber-100 hover:border-amber-400 transition"
                                            onClick={() => scrollToMissingRequirement(item, readiness)}
                                            aria-label={`Jump to ${item.title}${item.detail ? `: ${item.detail}` : ''}`}
                                            aria-describedby={descId}
                                          >
                                            {item.title}
                                            {item.detail ? ` — ${item.detail}` : null}
                                            <ChevronRight size={10} className="shrink-0 text-amber-600" aria-hidden="true" />
                                          </button>
                                        </React.Fragment>
                                      );
                                    })}
                                  </div>
                                {/* Next Missing button */}
                                <button
                                  type="button"
                                  className="inline-flex items-center gap-1.5 rounded-xl border border-amber-400 bg-amber-50 px-3 py-1.5 text-[11px] font-semibold text-amber-800 hover:bg-amber-100 hover:border-amber-500 transition"
                                  onClick={() => scrollToMissingRequirement(missingItems[0], readiness)}
                                  aria-label={`Jump to first missing: ${missingItems[0]?.title}`}
                                >
                                  Next Missing ({missingItems.length}) →
                                </button>
                              </>
                            )
                            : 'Complete the pending checks before dispatching.'}
                    </p>
                  </div>
                  <div className="flex shrink-0 flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => run('save-draft', () => ops.saveDispatchDetails(tripId, buildDraftPayload()), () => setDirtyDeliveryFields(new Set()))}
                      disabled={busy === 'save-draft'}
                      className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border border-amber-300 bg-white px-4 py-2.5 text-[12px] font-bold text-amber-800 shadow-sm transition hover:border-amber-400 hover:bg-amber-50 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {busy === 'save-draft'
                        ? <Loader2 size={14} className="animate-spin" aria-hidden="true" />
                        : <Save size={14} aria-hidden="true" />}
                      {busy === 'save-draft' ? 'Saving…' : 'Save Draft'}
                      {unsavedDeliveryTag && (
                        <span className="ml-1 text-[10px] font-semibold text-amber-800 animate-pulse">
                          Unsaved — click Save to clear blocker
                        </span>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmOpen(true)}
                      disabled={!canDispatch || busy === 'dispatch'}
                      className="inline-flex min-h-[40px] items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-indigo-600 to-blue-600 px-5 py-2.5 text-[12.5px] font-bold text-white shadow-md shadow-indigo-600/25 transition hover:from-indigo-700 hover:to-blue-700 disabled:cursor-not-allowed disabled:opacity-50 disabled:shadow-none"
                    >
                      {busy === 'dispatch' ? <Loader2 size={14} className="animate-spin" aria-hidden="true" /> : null}
                      {busy === 'dispatch'
                        ? 'Dispatching…'
                        : shipped
                          ? 'Vehicle Dispatched'
                          : readiness?.ready
                            ? 'Dispatch Vehicle →'
                            : 'Dispatch Vehicle →'}
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* ══ DISPATCH CONFIRMATION ═════════════════════════════════ */}
          <ConfirmModal
            open={confirmOpen}
            title="Dispatch Confirmation"
            busy={busy === 'dispatch'}
            onCancel={() => setConfirmOpen(false)}
            onConfirm={async () => {
              const ok = await onRun?.('dispatch', () => ops.dispatchVehicle(tripId, {
                lr_gr_number: lrGr?.number || lrGrForm.reference_number || undefined,
                eway_bill_number: ewayInternal?.number || ewayForm.eway_bill_number || undefined,
                delivery_number: delivery?.delivery_number || deliveryForm?.delivery_number || undefined,
                consignee_name: delivery?.consignee_name || deliveryForm?.consignee_name || undefined,
                consignee_contact: delivery?.consignee_contact || deliveryForm?.consignee_contact || undefined,
                pod_required: delivery?.pod_required ?? deliveryForm?.pod_required ?? undefined,
                value_of_goods: deliveryForm?.value_of_goods === '' || deliveryForm?.value_of_goods == null
                  ? undefined
                  : Number(deliveryForm.value_of_goods),
                invoice_id: ws.billing?.invoice?.invoice_id || undefined,
              }));
              if (ok !== false) setConfirmOpen(false);
            }}
          >
            <ConfirmRow label="Trip" value={tripNumber} />
            <ConfirmRow label="Vehicle" value={vehicleNo || '—'} />
            <ConfirmRow label="Driver" value={driverName || '—'} />
            <ConfirmRow label="Route" value={`${routeFrom || '—'} → ${routeTo || '—'}`} />
            <ConfirmRow label="Loading" value={loading?.completed ? 'Completed' : 'Not completed'} />
            <ConfirmRow label="LR/GR" value={lrGr?.number || lrGrForm.reference_number || '—'} />
            <ConfirmRow label="E-Way Bill" value={ewayInternal?.number || ewayForm.eway_bill_number || '—'} />
            <ConfirmRow label="Consignee" value={delivery?.consignee_name || deliveryForm?.consignee_name || '—'} />
            <ConfirmRow label="Invoice" value={ws.billing?.invoice?.invoice_number || 'Not raised'} />
            <ConfirmRow
              label="POD Required"
              value={podRequiredDisplay === true ? 'Yes' : podRequiredDisplay === false ? 'No' : '—'}
            />
            <ConfirmRow label="Expected Delivery" value={fmtDate(delivery?.expected_delivery_date)} />

            <div className="mt-3">
              <Notice tone="info" title="What happens when you confirm">
                The trip moves LOADED → DISPATCHED (Transit), the dispatch and movement history are written in
                one transaction, and customer billing is untouched.
              </Notice>
            </div>
          </ConfirmModal>
        </div>
      )}
    </ErrorBoundary>
  );
}


