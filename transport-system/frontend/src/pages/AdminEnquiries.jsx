/**
 * AdminEnquiries.jsx
 * ---------------------------------------------------------------------------
 * ENQUIRY COMMAND CENTER — route /admin/enquiries
 *
 * Presentation-only redesign. Data comes strictly from the existing endpoints:
 *   GET /api/admin/enquiries        (all pages fetched via existing page/page_size)
 *   GET /api/admin/enquiries/stats  (cross-check + reconciliation strip)
 *
 * No backend, header, navbar or shell file is modified. No mock/hardcoded
 * enquiry numbers, reasons or counts exist in this file — every count, stage,
 * percentage and reason label is derived from the real API payload.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Search,
  RefreshCw,
  Filter,
  Inbox,
  AlertCircle,
  CheckCircle2,
  XCircle,
  Plus,
  Eye,
  Download,
  LayoutGrid,
  Table2,
  ChevronDown,
  ChevronUp,
  Truck,
  Phone,
  X,
  RotateCcw,
  FileText,
  BadgeCheck,
  Hourglass,
  CalendarDays,
  Package,
  Clock,
  Info,
} from 'lucide-react';

import { adminEnquiryAPI } from '../services/enquiryAPI';
import { vehicleHireAPI } from '../services/vehicleHireAPI';
import { useAdminEnquiryRealtime } from '../hooks/useEnquiryRealtime';
import AdminShell from '../components/admin-premium/layout/AdminShell';
import { DEFAULT_NAV_ITEMS } from '../components/admin-premium/layout/AdminSidebar';
import {
  buildVehicleHirePath,
  normalizeTripId,
} from '../components/admin-premium/enquiries/hireHandoff';
import { apiErrorMessage } from '../components/admin-premium/enquiries/enquiryStatus';
import {
  formatINR,
  formatFareRange,
  formatKm,
  formatShortDate,
  formatTime12,
  withUnit,
  statusLabel,
  statusTone,
} from '../utils/enquiryFormat';

/* ── palette / constants ─────────────────────────────────────────────── */
const NAVY = '#0B1F3A';
const NAVY_MID = '#132E52';
const HEADER_NAVY = '#0F2744';
const GOLD = '#D4AF37';
const AMBER = '#F59E0B';
const MAROON = '#991B1B';
const CRIMSON = '#B91C1C';
const PAGE_SIZE = 25;
const MAX_PAGE_SIZE = 100;

const PRE_QUOTE_STATUSES = ['ENQUIRY_SUBMITTED', 'ADMIN_REVIEW', 'ASSIGNMENT_PENDING', 'VEHICLE_ASSIGNED', 'DRIVER_ASSIGNED'];
const RATE_GIVEN_STATUSES = ['QUOTE_READY', 'AWAITING_CUSTOMER_ACCEPTANCE'];
const WAITING_CONFIRMATION_STATUSES = ['AWAITING_CUSTOMER_ACCEPTANCE'];
const ACCEPTED_OR_CONFIRMED_STATUSES = ['CUSTOMER_ACCEPTED', 'CONFIRMED'];
const CONVERTED_STATUSES = ['CONFIRMED', 'IN_PROGRESS', 'COMPLETED'];
const LOST_STATUSES = ['CUSTOMER_REJECTED', 'CANCELLED'];
const KNOWN_STATUSES = new Set([
  'ENQUIRY_SUBMITTED', 'ADMIN_REVIEW', 'ASSIGNMENT_PENDING', 'VEHICLE_ASSIGNED', 'DRIVER_ASSIGNED',
  'QUOTE_READY', 'AWAITING_CUSTOMER_ACCEPTANCE', 'CUSTOMER_ACCEPTED', 'CUSTOMER_REJECTED',
  'CONFIRMED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED',
]);
const PRE_QUOTE_SET = new Set(PRE_QUOTE_STATUSES);
const RATE_GIVEN_SET = new Set(RATE_GIVEN_STATUSES);
const WAITING_CONFIRM_SET = new Set(WAITING_CONFIRMATION_STATUSES);
const ACCEPTED_CONFIRMED_SET = new Set(ACCEPTED_OR_CONFIRMED_STATUSES);
const CONVERTED_SET = new Set(CONVERTED_STATUSES);
const LOST_SET = new Set(LOST_STATUSES);

/** Reason/note fields checked if the backend ever adds them to the list DTO. */
const REASON_KEYS = [
  'rejection_reason', 'cancellation_reason', 'loss_reason', 'not_converted_reason',
  'decline_reason', 'cancel_reason', 'cancelled_reason', 'lost_reason', 'reason',
  'quote_remarks', 'remarks', 'notes', 'note', 'internal_notes',
];

const STATUS_DOT = {
  ENQUIRY_SUBMITTED: 'bg-slate-400',
  ADMIN_REVIEW: 'bg-sky-500',
  ASSIGNMENT_PENDING: 'bg-amber-500',
  VEHICLE_ASSIGNED: 'bg-violet-500',
  DRIVER_ASSIGNED: 'bg-violet-500',
  QUOTE_READY: 'bg-amber-500',
  AWAITING_CUSTOMER_ACCEPTANCE: 'bg-orange-500',
  CUSTOMER_ACCEPTED: 'bg-emerald-500',
  CONFIRMED: 'bg-emerald-600',
  IN_PROGRESS: 'bg-blue-600',
  COMPLETED: 'bg-emerald-600',
  CUSTOMER_REJECTED: 'bg-red-500',
  CANCELLED: 'bg-red-600',
};

const STAGE_META = {
  ENQUIRY_COME: { key: 'ENQUIRY_COME', label: 'ENQUIRY COME', accent: '#2563EB', iconColor: '#1D4ED8', tint: '#EFF6FF', icon: Inbox },
  RATE_GIVEN: { key: 'RATE_GIVEN', label: 'RATE GIVEN', accent: GOLD, iconColor: '#92620A', tint: '#FBF5E4', icon: FileText },
  WAITING_CONFIRMATIONS: { key: 'WAITING_CONFIRMATIONS', label: 'WAITING FOR CONFIRMATIONS', accent: '#EA580C', iconColor: '#C2410C', tint: '#FFF7ED', icon: Hourglass },
  WAITING_VEHICLE_HIRE: { key: 'WAITING_VEHICLE_HIRE', label: 'WAITING FOR VEHICLE HIRE', accent: '#6366F1', iconColor: '#4F46E5', tint: '#EEF2FF', icon: Truck },
  CONVERTED: { key: 'CONVERTED', label: 'CONVERTED TO BOOKING', accent: '#059669', iconColor: '#047857', tint: '#ECFDF5', icon: BadgeCheck },
  REJECTED: { key: 'REJECTED', label: 'REJECTED / NOT CONVERTED', accent: CRIMSON, iconColor: MAROON, tint: '#FEF2F2', icon: XCircle },
  TOTAL: { key: 'TOTAL', label: 'TOTAL ENQUIRIES', accent: GOLD, iconColor: '#F6C453', tint: 'rgba(255,255,255,0.12)', icon: Inbox },
};
const CARD_ORDER = [
  'ENQUIRY_COME', 'RATE_GIVEN', 'WAITING_CONFIRMATIONS', 'WAITING_VEHICLE_HIRE',
  'CONVERTED', 'REJECTED', 'TOTAL',
];

const STAGE_PILLS = [
  { key: 'ALL', label: 'All' },
  { key: 'ENQUIRY_COME', label: 'Enquiry Come', dot: '#2563EB' },
  { key: 'RATE_GIVEN', label: 'Rate Given', dot: GOLD },
  { key: 'WAITING_CONFIRMATIONS', label: 'Waiting for Confirmations', dot: '#EA580C' },
  { key: 'WAITING_VEHICLE_HIRE', label: 'Waiting for Vehicle Hire', dot: '#6366F1' },
  { key: 'CONVERTED', label: 'Converted to Booking', dot: '#059669' },
  { key: 'REJECTED', label: 'Rejected / Lost', dot: CRIMSON },
  { key: 'OTHER', label: 'Other', onlyIfOther: true, dot: '#64748B' },
];

const STAGE_FILTER_LABELS = {
  ALL: 'All',
  ENQUIRY_COME: 'Enquiry Come',
  RATE_GIVEN: 'Rate Given',
  WAITING_CONFIRMATIONS: 'Waiting for Confirmations',
  WAITING_VEHICLE_HIRE: 'Waiting for Vehicle Hire',
  CONVERTED: 'Converted to Booking',
  REJECTED: 'Rejected / Lost',
  OTHER: 'Other / Historical',
};

const FUNNEL_SEGMENTS = [
  { key: 'enquiry_come', label: 'Enquiry Come', color: '#2563EB', desc: 'Exclusive stage: submitted / in review / pre-quote' },
  { key: 'rate_given', label: 'Rate Given', color: GOLD, desc: 'Exclusive stage: quote marked ready (QUOTE_READY), not yet sent' },
  { key: 'waiting_confirmation', label: 'Waiting for Confirmations', color: '#EA580C', desc: 'Exclusive stage: quote sent, awaiting customer acceptance' },
  { key: 'waiting_vehicle_hire', label: 'Waiting for Vehicle Hire', color: '#6366F1', desc: 'Exclusive stage: accepted/confirmed with vehicle or driver pending' },
  { key: 'converted', label: 'Converted', color: '#059669', desc: 'Exclusive stage: confirmed / in-progress / completed with resources in place' },
  { key: 'rejected', label: 'Rejected / Lost', color: CRIMSON, desc: 'Exclusive stage: rejected / cancelled / lost' },
  { key: 'other', label: 'Other', color: '#64748B', desc: 'Unmapped statuses — see Other / Historical breakdown' },
];

const BOARD_COLUMNS = [
  { key: 'enquiry_come', label: 'Enquiry Come', color: '#2563EB' },
  { key: 'rate_given', label: 'Rate Given', color: GOLD },
  { key: 'waiting_confirmation', label: 'Waiting for Confirmations', color: '#EA580C' },
  { key: 'waiting_vehicle_hire', label: 'Waiting for Vehicle Hire', color: '#6366F1' },
  { key: 'converted', label: 'Converted', color: '#059669' },
  { key: 'rejected', label: 'Rejected / Lost', color: CRIMSON },
  { key: 'other', label: 'Other / Historical', color: '#64748B', conditional: true },
];

const OUTCOME_OPTIONS = [
  { value: 'ALL', label: 'All Outcomes' },
  { value: 'CONVERTED', label: 'Converted to Booking' },
  { value: 'OPEN', label: 'Open / Pending Conversion' },
  { value: 'NOT_CONVERTED', label: 'Not Converted (Rejected / Cancelled / Expired)' },
];
const VEHICLE_FILTER_OPTIONS = [
  { value: 'ALL', label: 'All' },
  { value: 'ASSIGNED', label: 'Vehicle Assigned' },
  { value: 'WAITING', label: 'Waiting for Vehicle Hire' },
];
const DATE_PRESETS = [
  { value: 'ALL_TIME', label: 'All Time' },
  { value: 'TODAY', label: 'Today' },
  { value: 'LAST_7', label: 'Last 7 Days' },
  { value: 'LAST_30', label: 'Last 30 Days' },
  { value: 'THIS_MONTH', label: 'This Month' },
  { value: 'CUSTOM', label: 'Custom' },
];
const STATS_CHIPS = [
  ['ALL', 'ALL'], ['NEW', 'NEW'], ['REVIEWING', 'REVIEWING'],
  ['ASSIGNMENT_PENDING', 'ASSIGNMENT_PENDING'], ['QUOTE_PENDING', 'QUOTE_PENDING'],
  ['AWAITING_CUSTOMER', 'AWAITING_CUSTOMER'], ['ACCEPTED', 'ACCEPTED'],
  ['CONFIRMED', 'CONFIRMED'], ['CANCELLED', 'CANCELLED'],
];
const OLD_CARD_STAT_KEYS = ['NEW', 'ASSIGNMENT_PENDING', 'AWAITING_CUSTOMER', 'ACCEPTED', 'CANCELLED'];
const OMITTED_STAT_KEYS = ['REVIEWING', 'QUOTE_PENDING', 'CONFIRMED'];

const SELECT_CLASS =
  'h-8 rounded-lg border border-slate-200 bg-slate-50/70 px-2 text-[11.5px] font-medium text-slate-700 outline-none transition focus:border-[#15345B] focus:bg-white focus:ring-2 focus:ring-[#15345B]/10';
const DATE_INPUT_CLASS =
  'h-8 w-[116px] rounded-lg border border-slate-200 bg-slate-50/70 px-1.5 text-[11px] text-slate-700 outline-none transition focus:border-[#15345B] focus:bg-white focus:ring-2 focus:ring-[#15345B]/10';

/* ── pure helpers ─────────────────────────────────────────────────────── */
function asText(v) {
  return v === null || v === undefined ? '' : String(v).trim();
}
function dash(v) {
  const s = asText(v);
  return s || '—';
}
function normStatus(row) {
  return String(row?.status || '').trim().toUpperCase();
}
function hasVehicle(row) {
  return Boolean(row?.assigned_vehicle_id || asText(row?.assigned_vehicle_number));
}
function hasDriver(row) {
  return Boolean(row?.assigned_driver_id || asText(row?.assigned_driver_name));
}
function isLostStatus(status) {
  return LOST_SET.has(status) || (!KNOWN_STATUSES.has(status) && /REJECT|CANCEL|EXPIRE|LOST|FAIL/i.test(status));
}
function classifyRow(row) {
  const status = normStatus(row);
  const lost = isLostStatus(status);
  const converted = !lost && (CONVERTED_SET.has(status) || Boolean(asText(row?.booking_number)));
  const isAccepted = !lost && status === 'CUSTOMER_ACCEPTED';
  const isConfirmed = !lost && status === 'CONFIRMED';
  // Operational attention flag: accepted/confirmed but vehicle or driver still
  // missing (or the customer-accepted booking handoff is still in flight).
  const waitingVH =
    isAccepted || (isConfirmed && (!hasVehicle(row) || !hasDriver(row)));
  const enquiryCome = !lost && PRE_QUOTE_SET.has(status);
  const waitingConf = !lost && WAITING_CONFIRM_SET.has(status);
  const rateGiven = !lost && RATE_GIVEN_SET.has(status);
  const rateReady = !lost && status === 'QUOTE_READY';

  let stageKey = 'OTHER';
  if (lost) stageKey = 'REJECTED';
  else if (waitingVH) stageKey = 'WAITING_VEHICLE_HIRE';
  else if (converted) stageKey = 'CONVERTED';
  else if (waitingConf) stageKey = 'WAITING_CONFIRMATIONS';
  else if (rateReady) stageKey = 'RATE_GIVEN';
  else if (enquiryCome) stageKey = 'ENQUIRY_COME';

  let outcomeKey = 'PENDING';
  if (lost) outcomeKey = 'LOST';
  else if (converted) outcomeKey = 'CONVERTED';

  return {
    status,
    lost,
    converted,
    waitingVH,
    enquiryCome,
    rateGiven,
    waitingConf,
    rateReady,
    accepted: isAccepted,
    stageKey,
    outcomeKey,
  };
}
function rowHasReasonField(row) {
  return REASON_KEYS.some((k) => Object.prototype.hasOwnProperty.call(row || {}, k));
}
function extractReason(row) {
  for (const key of REASON_KEYS) {
    const v = row?.[key];
    if (typeof v === 'string' && v.trim()) return v.trim();
  }
  return '';
}
function localDateKey(date) {
  if (!(date instanceof Date) || Number.isNaN(date.getTime())) return null;
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}
function addDaysKey(key, delta) {
  const [y, m, d] = key.split('-').map(Number);
  return localDateKey(new Date(y, m - 1, d + delta));
}
function pickupDateKey(value) {
  if (!value) return null;
  const m = String(value).match(/^(\d{4}-\d{2}-\d{2})/);
  if (m) return m[1];
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : localDateKey(d);
}
function createdDateKey(value) {
  if (!value) return null;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : localDateKey(d);
}
function rowDateKey(row, basis) {
  return basis === 'created' ? createdDateKey(row?.created_at) : pickupDateKey(row?.pickup_date);
}
function computePresetRange(preset, from, to) {
  const now = new Date();
  const today = localDateKey(now);
  if (preset === 'TODAY') return { from: today, to: today };
  if (preset === 'LAST_7') return { from: addDaysKey(today, -6), to: today };
  if (preset === 'LAST_30') return { from: addDaysKey(today, -29), to: today };
  if (preset === 'THIS_MONTH') {
    return {
      from: localDateKey(new Date(now.getFullYear(), now.getMonth(), 1)),
      to: localDateKey(new Date(now.getFullYear(), now.getMonth() + 1, 0)),
    };
  }
  if (preset === 'CUSTOM') return { from: from || null, to: to || null };
  return { from: null, to: null };
}
function formatPercent(pct) {
  if (!Number.isFinite(pct)) return '0%';
  const rounded = Math.round(pct * 10) / 10;
  return `${Number.isInteger(rounded) ? rounded : rounded.toFixed(1)}%`;
}
function formatDateTime(value) {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('en-IN', {
    day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit',
  });
}
function rowRef(row) {
  return row?.reference_code || row?.enquiry_number || row?.enquiry_id || '—';
}
function rawStatusOf(row) {
  return String(row?.status || 'UNKNOWN').trim() || 'UNKNOWN';
}
function stageOutcomeFor(row, cls = classifyRow(row)) {
  if (cls.waitingVH) {
    const resourcesReady = hasVehicle(row) && hasDriver(row);
    return {
      key: 'WAITING_VEHICLE_HIRE', label: 'Waiting for Vehicle Hire',
      bg: '#EEF2FF', color: '#4338CA', border: '#C7D2FE',
      sub: cls.converted
        ? 'Booked · vehicle/driver pending'
        : resourcesReady
          ? 'Accepted · booking confirmation pending'
          : 'Accepted · vehicle/driver pending',
    };
  }
  if (cls.lost) {
    return {
      key: 'REJECTED', label: 'Rejected / Not Converted',
      bg: '#FEF2F2', color: MAROON, border: '#FECACA',
      sub: statusLabel(cls.status) || 'Lost',
    };
  }
  if (cls.converted) {
    return {
      key: 'CONVERTED', label: 'Converted to Booking',
      bg: '#ECFDF5', color: '#047857', border: '#A7F3D0',
      sub: hasVehicle(row) && hasDriver(row) ? 'Booked · vehicle & driver assigned' : 'Confirmed / booked',
    };
  }
  if (cls.waitingConf) {
    return {
      key: 'WAITING_CONFIRMATIONS', label: 'Waiting for Confirmations',
      bg: '#FFF7ED', color: '#C2410C', border: '#FED7AA',
      sub: 'Quote sent · awaiting customer',
    };
  }
  if (cls.rateReady) {
    return {
      key: 'RATE_GIVEN', label: 'Rate Given',
      bg: '#FBF5E4', color: '#92620A', border: '#FDE68A',
      sub: 'Quote marked ready',
    };
  }
  if (cls.enquiryCome) {
    return {
      key: 'ENQUIRY_COME', label: 'Enquiry Come',
      bg: '#EFF6FF', color: '#1D4ED8', border: '#BFDBFE',
      sub: statusLabel(cls.status) || 'Pre-quote',
    };
  }
  return {
    key: 'OTHER', label: 'Other / Historical',
    bg: '#F1F5F9', color: '#475569', border: '#CBD5E1',
    sub: statusLabel(cls.status) || 'Unmapped status',
  };
}
function csvCell(value) {
  const s = value === null || value === undefined ? '' : String(value);
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
function corridorKey(row) {
  const p = asText(row?.pickup_location);
  const d = asText(row?.drop_location);
  if (!p && !d) return '';
  return `${p || '—'} → ${d || '—'}`;
}
function giveRatePath(row) {
  return `/admin/enquiries/${row?.reference_code || row?.enquiry_number || row?.enquiry_id}/give-rate`;
}
function humanizeEnum(value) {
  return asText(value).replace(/_/g, ' ').toLowerCase().replace(/^\w/, (c) => c.toUpperCase());
}

/* ── small presentational atoms ───────────────────────────────────────── */
function StatusPill({ status }) {
  if (!status) return <span className="text-slate-300">—</span>;
  return (
    <span className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg px-2 py-0.5 text-[10.5px] font-semibold ${statusTone(status)}`}>
      <span aria-hidden="true" className={`h-1.5 w-1.5 rounded-full ${STATUS_DOT[status] || 'bg-slate-400'}`} />
      {statusLabel(status)}
    </span>
  );
}

function StagePill({ meta }) {
  return (
    <span
      className="inline-flex items-center whitespace-nowrap rounded-md border px-1.5 py-0.5 text-[10px] font-bold leading-tight"
      style={{ backgroundColor: meta.bg, color: meta.color, borderColor: meta.border }}
    >
      {meta.label}
    </span>
  );
}

function RouteLines({ row, compact = false }) {
  const size = compact ? 'text-[11px]' : 'text-[12px]';
  return (
    <div className={`min-w-0 ${size}`}>
      <p className="flex items-center gap-1.5">
        <span aria-hidden="true" className="h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-500" />
        <span className="truncate font-medium text-slate-800" title={asText(row.pickup_location)}>
          {dash(row.pickup_location)}
        </span>
      </p>
      <p className="mt-0.5 flex items-center gap-1.5">
        <span aria-hidden="true" className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ backgroundColor: CRIMSON }} />
        <span aria-hidden="true" className="text-[9px] text-slate-300">→</span>
        <span className="truncate text-slate-500" title={asText(row.drop_location)}>
          {dash(row.drop_location)}
        </span>
      </p>
    </div>
  );
}

function VehicleLoadCell({ row }) {
  const vehicle = asText(row.requested_vehicle_name) || asText(row.assigned_vehicle_number) || '';
  const assignedNumber = asText(row.assigned_vehicle_number);
  const load = asText(row.material);
  const measure = withUnit(row.weight, row.weight_unit) || withUnit(row.quantity, row.quantity_unit) || '';
  const vehicleTitle = vehicle
    ? `Vehicle: ${vehicle}${assignedNumber && assignedNumber !== vehicle ? ` · Assigned: ${assignedNumber}` : ''}${asText(row.assigned_driver_name) ? ` · Driver: ${asText(row.assigned_driver_name)}` : ''}`
    : 'No vehicle name returned';
  return (
    <div className="flex max-w-[210px] flex-col items-start gap-1">
      <span className="inline-flex max-w-full items-center gap-1 rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-700" title={vehicleTitle}>
        <Truck className="h-2.5 w-2.5 shrink-0 text-slate-400" aria-hidden="true" />
        <span className="truncate">{vehicle || 'Vehicle —'}</span>
      </span>
      <span className="inline-flex max-w-full items-center gap-1 rounded-md bg-[#F5F7FA] px-1.5 py-0.5 text-[10px] font-medium text-slate-600" title={`${load || 'Load —'}${measure ? ` · ${measure}` : ''}`}>
        <Package className="h-2.5 w-2.5 shrink-0 text-slate-400" aria-hidden="true" />
        <span className="truncate">{load || 'Load —'}{measure ? ` · ${measure}` : ''}</span>
      </span>
    </div>
  );
}

function KpiCard({ card, loading, active, onClick, unavailable = false }) {
  const Icon = card.icon;
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      title={card.tooltip}
      className={`group relative flex min-h-[122px] w-full flex-col overflow-hidden rounded-xl border px-2.5 pb-2.5 pt-3 text-left transition-all duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#15345B] ${
        active
          ? 'shadow-[0_6px_18px_rgba(11,31,58,0.12)]'
          : 'border-slate-200/90 bg-white shadow-[0_1px_2px_rgba(15,43,85,0.04)] hover:-translate-y-0.5 hover:border-slate-300 hover:shadow-[0_4px_12px_rgba(15,43,85,0.07)]'
      }`}
      style={
        active
          ? {
              borderColor: card.accent,
              backgroundColor: card.tint,
              boxShadow: `0 0 0 2px #ffffff, 0 0 0 4px ${card.accent}`,
            }
          : undefined
      }
    >
      <span
        aria-hidden="true"
        className="absolute inset-x-0 top-0 h-[4px]"
        style={{ backgroundColor: card.accent }}
      />
      <div className="flex items-center justify-between gap-1.5">
        <span
          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg"
          style={{ backgroundColor: card.tint, color: card.iconColor }}
        >
          <Icon className="h-3.5 w-3.5" aria-hidden="true" />
        </span>
        {active && (
          <span
            className="text-[8.5px] font-bold uppercase tracking-[0.08em]"
            style={{ color: card.iconColor }}
          >
            Selected
          </span>
        )}
      </div>
      <p className="mt-2 text-[9.5px] font-bold uppercase leading-[1.2] tracking-[0.055em] text-slate-500">
        {card.label}
      </p>
      {loading ? (
        <div className="mt-1 h-6 w-14 animate-pulse rounded bg-slate-100" />
      ) : (
        <p
          className="mt-1 text-[24px] font-extrabold leading-none tabular-nums tracking-tight"
          style={{ color: unavailable ? '#94A3B8' : NAVY }}
          aria-label={unavailable ? `${card.label} unavailable` : undefined}
        >
          {unavailable ? '—' : Number(card.count || 0).toLocaleString('en-IN')}
        </p>
      )}
      <div className="mt-auto pt-2">
        <div className="flex items-center justify-between gap-1 text-[9.5px]">
          <span
            className="shrink-0 font-bold tabular-nums"
            style={{ color: unavailable ? '#94A3B8' : card.iconColor }}
          >
            {unavailable ? '—' : formatPercent(card.pct)}
          </span>
          <span
            className="truncate text-slate-400"
            title={unavailable ? 'List request failed — not a genuine zero' : card.hint}
          >
            {unavailable ? 'Unavailable' : card.hint}
          </span>
        </div>
        <div className="mt-1 h-1 w-full overflow-hidden rounded-full bg-slate-200/70">
          <div
            className="h-full rounded-full transition-all duration-500"
            style={{
              width: `${unavailable ? 0 : Math.max(0, Math.min(100, card.pct || 0))}%`,
              backgroundColor: card.accent,
            }}
          />
        </div>
      </div>
    </button>
  );
}

function FunnelCard({
  segments,
  total,
  rawStatusRows,
  stats,
  statsError,
  loadedTotal,
  loading,
  unavailable = false,
}) {
  const [hoveredKey, setHoveredKey] = useState(null);
  const [otherOpen, setOtherOpen] = useState(false);

  const otherSegment = segments.find((s) => s.key === 'other');
  const otherCount = otherSegment ? otherSegment.count : 0;
  const hovered = segments.find((s) => s.key === hoveredKey);
  const visibleLegend = segments.filter((s) => s.key !== 'other' || s.count > 0);
  const visibleBar = visibleLegend.filter((s) => s.count > 0);
  const statsAll = stats && typeof stats === 'object' ? stats.ALL : undefined;
  const statsAllNumber = Number(statsAll);
  const statsHasAll =
    statsAll !== undefined &&
    statsAll !== null &&
    statsAll !== '' &&
    Number.isFinite(statsAllNumber);
  const otherStatuses = rawStatusRows
    .filter(
      (r) =>
        r.stages.some((s) => s.stageKey === 'OTHER') ||
        !KNOWN_STATUSES.has(r.status)
    )
    .map((r) => {
      const otherEntry = r.stages.find((s) => s.stageKey === 'OTHER');
      return {
        status: r.status,
        count: otherEntry ? otherEntry.count : r.count,
        mappedNote: otherEntry ? '' : r.stages.map((s) => s.label).join(' / '),
      };
    });

  return (
    <section
      aria-label="Conversion funnel"
      className="rounded-xl border border-slate-200/90 bg-white px-3 py-2.5 shadow-[0_1px_2px_rgba(15,43,85,0.04)]"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[10px] font-bold uppercase tracking-[0.08em] text-slate-500">
            Conversion Funnel
          </span>
          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[9.5px] font-semibold text-slate-500">
            Mutually exclusive stages · sums to 100%
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {hovered ? (
            <span className="text-[10px] font-semibold tabular-nums text-slate-600">
              {hovered.label}: {hovered.count.toLocaleString('en-IN')} (
              {formatPercent(hovered.pct)} of total)
              <span className="hidden font-normal text-slate-400 lg:inline">
                {' '}
                · {hovered.desc}
              </span>
            </span>
          ) : (
            <span className="hidden text-[10px] text-slate-400 sm:inline">
              Hover a segment for count &amp; % of total
            </span>
          )}
          <button
            type="button"
            onClick={() => setOtherOpen((o) => !o)}
            aria-expanded={otherOpen}
            title={
              unavailable
                ? 'Unavailable — enquiry rows could not be loaded'
                : 'Raw backend statuses and unmapped values from loaded rows'
            }
            className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] font-semibold text-slate-600 transition-colors hover:border-slate-300 hover:bg-white"
          >
            Other / Historical
            <span className="rounded bg-slate-200/80 px-1.5 py-px tabular-nums text-slate-700">
              {unavailable ? '—' : otherCount.toLocaleString('en-IN')}
            </span>
            {otherOpen ? (
              <ChevronUp className="h-3 w-3" aria-hidden="true" />
            ) : (
              <ChevronDown className="h-3 w-3" aria-hidden="true" />
            )}
          </button>
        </div>
      </div>

      {loading ? (
        <div className="mt-2 h-4 w-full animate-pulse rounded-full bg-slate-100" />
      ) : unavailable ? (
        <div
          className="mt-2 flex min-h-[48px] w-full items-center justify-center rounded-lg border border-dashed border-red-200 bg-red-50/60 px-3 py-2 text-center text-[10.5px] font-medium text-red-700"
          role="status"
        >
          Conversion funnel unavailable — enquiry rows could not be loaded.
          {statsHasAll
            ? ` Stats API separately reports ${statsAllNumber.toLocaleString('en-IN')} total enquiries (aggregate only).`
            : ' Stats API total is also unavailable.'}
        </div>
      ) : (
        <div
          className="mt-2 flex h-4 w-full overflow-hidden rounded-full bg-slate-100"
          role="img"
          aria-label="Conversion funnel by mutually exclusive stage"
        >
          {total > 0 && visibleBar.length > 0 ? (
            visibleBar.map((segment) => {
              const pct = (segment.count / total) * 100;
              return (
                <div
                  key={segment.key}
                  tabIndex={0}
                  title={`${segment.label}: ${segment.count.toLocaleString('en-IN')} (${formatPercent(
                    pct
                  )} of total) — ${segment.desc}`}
                  aria-label={`${segment.label}: ${segment.count.toLocaleString(
                    'en-IN'
                  )} (${formatPercent(pct)} of total)`}
                  onMouseEnter={() => setHoveredKey(segment.key)}
                  onMouseLeave={() =>
                    setHoveredKey((k) => (k === segment.key ? null : k))
                  }
                  onFocus={() => setHoveredKey(segment.key)}
                  onBlur={() =>
                    setHoveredKey((k) => (k === segment.key ? null : k))
                  }
                  className="h-full min-w-[2px] cursor-default transition-all duration-300 hover:brightness-110 focus:outline-none focus-visible:brightness-110"
                  style={{ width: `${pct}%`, backgroundColor: segment.color }}
                />
              );
            })
          ) : (
            <div className="flex w-full items-center justify-center text-[9.5px] font-medium text-slate-400">
              No enquiries loaded
            </div>
          )}
        </div>
      )}

      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1">
        {visibleLegend.map((segment) => (
          <span
            key={segment.key}
            title={segment.desc}
            className={`inline-flex items-center gap-1.5 text-[10.5px] ${
              hoveredKey === segment.key
                ? 'font-semibold text-slate-800'
                : 'text-slate-600'
            }`}
          >
            <span
              aria-hidden="true"
              className="h-2 w-2 rounded-full"
              style={{ backgroundColor: segment.color }}
            />
            {segment.label}
            <span className="font-bold tabular-nums text-slate-800">
              {loading
                ? '…'
                : unavailable
                  ? '—'
                  : segment.count.toLocaleString('en-IN')}
            </span>
            <span className="tabular-nums text-slate-400">
              ({loading ? '…' : unavailable ? '—' : formatPercent(segment.pct)})
            </span>
          </span>
        ))}
      </div>

      <p className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[10px] tabular-nums text-slate-500">
        {statsHasAll ? (
          <>
            <span>
              Stats API total:{' '}
              <span className="font-bold text-slate-700">
                {statsAllNumber.toLocaleString('en-IN')}
              </span>
            </span>
            <span className="text-slate-300">•</span>
            {unavailable ? (
              <span className="font-semibold text-red-700">
                enquiry list unavailable (not treated as loaded rows)
              </span>
            ) : (
              <>
                <span>
                  Loaded rows:{' '}
                  <span className="font-bold text-slate-700">
                    {Number(loadedTotal).toLocaleString('en-IN')}
                  </span>
                </span>
                {statsAllNumber !== Number(loadedTotal) && (
                  <span className="font-semibold text-amber-700">
                    — differs (data changed while loading; refresh again)
                  </span>
                )}
              </>
            )}
          </>
        ) : (
          <span>
            {statsError
              ? 'Stats API total unavailable (stats request failed).'
              : 'Stats API total unavailable.'}
          </span>
        )}
      </p>

      {otherOpen && (
        <div className="mt-2 space-y-2 rounded-lg border border-slate-200 bg-slate-50/70 p-2.5">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-[0.06em] text-slate-500">
              Other / Historical — unmapped backend statuses
            </p>
            {unavailable ? (
              <p className="mt-1 text-[10.5px] font-medium text-red-700">
                Unavailable — enquiry rows could not be loaded, so unmapped
                statuses cannot be computed (not an empty set).
              </p>
            ) : otherStatuses.length > 0 ? (
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {otherStatuses.map(({ status, count, mappedNote }) => (
                  <span
                    key={status}
                    className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2 py-0.5 font-mono text-[10px] text-slate-700"
                  >
                    {status}
                    <span className="rounded bg-slate-100 px-1 font-sans font-bold tabular-nums text-slate-600">
                      {count}
                    </span>
                    {mappedNote ? (
                      <span className="font-sans text-[9px] text-slate-400">
                        → {mappedNote}
                      </span>
                    ) : null}
                  </span>
                ))}
              </div>
            ) : (
              <p className="mt-1 text-[10.5px] text-slate-500">
                None — every loaded record maps to a known operational stage.
              </p>
            )}
          </div>

          <div>
            <p className="text-[10px] font-bold uppercase tracking-[0.06em] text-slate-500">
              All raw backend status values in loaded rows
            </p>
            {unavailable ? (
              <p className="mt-1 text-[10.5px] font-medium text-red-700">
                Unavailable — raw backend status counts require loaded enquiry
                rows.
              </p>
            ) : rawStatusRows.length > 0 ? (
              <div className="mt-1.5 grid gap-1 sm:grid-cols-2 xl:grid-cols-3">
                {rawStatusRows.map(({ status, count, stages }) => (
                  <div
                    key={status}
                    className="flex items-center justify-between gap-2 rounded-md border border-slate-200 bg-white px-2 py-1"
                  >
                    <span
                      className="min-w-0 truncate font-mono text-[10px] text-slate-700"
                      title={status}
                    >
                      {status}
                    </span>
                    <span className="flex shrink-0 items-center gap-1.5">
                      <span className="text-[9px] text-slate-400">
                        {stages.map((s) => s.label).join(' / ')}
                      </span>
                      <span className="rounded bg-[#0F2744] px-1.5 py-0.5 text-[9.5px] font-bold tabular-nums text-white">
                        {count}
                      </span>
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <p className="mt-1 text-[10.5px] text-slate-500">No rows loaded.</p>
            )}
          </div>

          <p className="flex flex-wrap items-center gap-1.5 text-[10px] text-slate-500">
            {statsHasAll ? (
              <>
                <CheckCircle2
                  className="h-3 w-3 text-emerald-600"
                  aria-hidden="true"
                />
                Stats API <span className="font-semibold">ALL</span>:
                <span className="font-bold tabular-nums text-slate-700">
                  {statsAllNumber.toLocaleString('en-IN')}
                </span>
                {unavailable ? (
                  <span className="font-semibold text-red-700">
                    · aggregate total only — enquiry rows unavailable (not
                    treated as 0 loaded rows)
                  </span>
                ) : (
                  <>
                    <span>· loaded rows:</span>
                    <span className="font-bold tabular-nums text-slate-700">
                      {Number(loadedTotal).toLocaleString('en-IN')}
                    </span>
                    {statsAllNumber !== Number(loadedTotal) && (
                      <span className="font-semibold text-amber-700">
                        — differs (data changed while loading; refresh again)
                      </span>
                    )}
                  </>
                )}
              </>
            ) : (
              <span>
                {statsError
                  ? 'Stats API comparison unavailable (stats request failed).'
                  : 'Stats API comparison unavailable.'}
              </span>
            )}
          </p>
          <p className="text-[9.5px] leading-relaxed text-slate-400">
            Raw statuses and counts are computed from row.status in GET
            /admin/enquiries — nothing is hidden or renamed away. Funnel segments
            are exclusive; the Converted card counts confirmed/booking outcomes
            that can also be flagged under Waiting for Vehicle Hire.
          </p>
        </div>
      )}
    </section>
  );
}

function InsightsPanel({
  total,
  converted,
  pending,
  notConverted,
  conversionRate,
  dropOffRate,
  reasonBreakdown,
  hasReasonValue,
  loading,
  unavailable = false,
}) {
  const [open, setOpen] = useState(true);
  const pctOfTotal = (n) => (total > 0 ? (n / total) * 100 : 0);

  const outcomeBoxes = [
    {
      key: 'CONVERTED',
      label: 'Converted',
      count: converted,
      pct: pctOfTotal(converted),
      color: '#047857',
      bg: '#ECFDF5',
      border: '#A7F3D0',
      note: 'CONFIRMED / IN_PROGRESS / COMPLETED or booking_number',
    },
    {
      key: 'PENDING',
      label: 'Pending',
      count: pending,
      pct: pctOfTotal(pending),
      color: '#B45309',
      bg: '#FFFBEB',
      border: '#FDE68A',
      note: 'Open enquiries not yet converted or lost',
    },
    {
      key: 'NOT_CONVERTED',
      label: 'Not Converted',
      count: notConverted,
      pct: pctOfTotal(notConverted),
      color: MAROON,
      bg: '#FEF2F2',
      border: '#FECACA',
      note: 'Rejected / cancelled / lost',
    },
  ];

  return (
    <section
      aria-label="Conversion and reason insights"
      className="rounded-xl border border-slate-200/90 bg-white shadow-[0_1px_2px_rgba(15,43,85,0.04)]"
    >
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="flex w-full flex-wrap items-center justify-between gap-2 px-3 py-2.5 text-left"
      >
        <span className="flex items-center gap-2">
          <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-[#0F2744] text-[#E8C768]">
            <FileText className="h-3 w-3" aria-hidden="true" />
          </span>
          <span>
            <span className="block text-[11px] font-bold uppercase tracking-[0.06em] text-slate-700">
              Conversion &amp; Reason Insights
            </span>
            <span className="block text-[9.5px] text-slate-400">
              Mutually exclusive outcomes + real reason breakdown
            </span>
          </span>
        </span>
        <span className="flex items-center gap-2">
          <span className="hidden items-center gap-1.5 text-[10px] font-semibold tabular-nums sm:flex">
            <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-emerald-700">
              Converted {unavailable ? '—' : converted.toLocaleString('en-IN')}
            </span>
            <span className="rounded-full bg-amber-50 px-2 py-0.5 text-amber-800">
              Pending {unavailable ? '—' : pending.toLocaleString('en-IN')}
            </span>
            <span className="rounded-full bg-red-50 px-2 py-0.5 text-[#991B1B]">
              Not Converted {unavailable ? '—' : notConverted.toLocaleString('en-IN')}
            </span>
          </span>
          {open ? (
            <ChevronUp className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
          ) : (
            <ChevronDown className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
          )}
        </span>
      </button>

      {open && (
        <div className="grid gap-3 border-t border-slate-100 px-3 py-3 lg:grid-cols-2">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-[0.06em] text-slate-400">
              Outcome partition (sums to 100% of loaded rows)
            </p>
            {unavailable && (
              <p
                role="status"
                className="mt-2 rounded-lg border border-dashed border-red-200 bg-red-50/60 px-2.5 py-2 text-[10.5px] font-medium text-red-700"
              >
                Conversion &amp; reason insights unavailable — enquiry rows
                could not be loaded. Outcome counts and rates are shown as —
                (not genuine zero).
              </p>
            )}
            <div className="mt-2 grid grid-cols-3 gap-2">
              {outcomeBoxes.map((box) => (
                <div
                  key={box.key}
                  className="rounded-lg border p-2"
                  style={{ backgroundColor: box.bg, borderColor: box.border }}
                  title={
                    unavailable
                      ? 'Unavailable — enquiry rows could not be loaded'
                      : box.note
                  }
                >
                  <p className="text-[9.5px] font-bold uppercase tracking-wide text-slate-500">
                    {box.label}
                  </p>
                  {loading ? (
                    <div className="mt-1 h-5 w-10 animate-pulse rounded bg-white/70" />
                  ) : (
                    <p
                      className="mt-0.5 text-[20px] font-extrabold leading-none tabular-nums"
                      style={{ color: unavailable ? '#94A3B8' : box.color }}
                    >
                      {unavailable
                        ? '—'
                        : box.count.toLocaleString('en-IN')}
                    </p>
                  )}
                  <p className="mt-1 text-[9.5px] font-semibold tabular-nums text-slate-500">
                    {unavailable ? '— of total' : `${formatPercent(box.pct)} of total`}
                  </p>
                </div>
              ))}
            </div>

            <div className="mt-2.5 grid grid-cols-2 gap-2">
              <div className="rounded-lg border border-slate-200 bg-slate-50/60 px-2.5 py-2">
                <div className="flex items-center justify-between text-[10px] font-semibold text-slate-600">
                  <span>Conversion Rate</span>
                  <span className="font-bold tabular-nums text-[#047857]">
                    {unavailable ? '—' : formatPercent(conversionRate)}
                  </span>
                </div>
                <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-slate-200">
                  <div
                    className="h-full rounded-full transition-all"
                    style={{
                      width: `${Math.max(0, Math.min(100, conversionRate))}%`,
                      backgroundColor: '#059669',
                    }}
                  />
                </div>
              </div>
              <div className="rounded-lg border border-slate-200 bg-slate-50/60 px-2.5 py-2">
                <div className="flex items-center justify-between text-[10px] font-semibold text-slate-600">
                  <span>Drop-off Rate</span>
                  <span className="font-bold tabular-nums text-[#991B1B]">
                    {unavailable ? '—' : formatPercent(dropOffRate)}
                  </span>
                </div>
                <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-slate-200">
                  <div
                    className="h-full rounded-full transition-all"
                    style={{
                      width: `${Math.max(0, Math.min(100, dropOffRate))}%`,
                      backgroundColor: CRIMSON,
                    }}
                  />
                </div>
              </div>
            </div>
            <p className="mt-1.5 text-[9.5px] leading-relaxed text-slate-400">
              Conversion Rate = converted / total × 100. Converted includes
              confirmed bookings that may still need vehicle hire (overlaps the
              Waiting for Vehicle Hire operational flag). Drop-off = not converted
              / total. Pending is every record neither converted nor lost.
            </p>
          </div>

          <div>
            <div className="flex items-center justify-between gap-2">
              <p className="text-[10px] font-bold uppercase tracking-[0.06em] text-slate-400">
                Why not converted — reason breakdown
              </p>
              <span className="shrink-0 text-[10px] tabular-nums text-slate-400">
                {unavailable
                  ? '— not converted'
                  : `${notConverted.toLocaleString('en-IN')} not converted`}
              </span>
            </div>

            {unavailable ? (
              <p className="mt-2 rounded-lg border border-dashed border-red-200 bg-red-50/60 px-2.5 py-3 text-[11px] font-medium text-red-700" role="status">
                Reason breakdown unavailable — enquiry rows could not be
                loaded, so reasons are not shown as zero.
              </p>
            ) : notConverted === 0 ? (
              <p className="mt-2 rounded-lg border border-dashed border-slate-200 bg-slate-50/60 px-2.5 py-3 text-[11px] text-slate-500">
                No not-converted (rejected / cancelled / lost) enquiries in the
                loaded rows.
              </p>
            ) : !hasReasonValue ? (
              <div className="mt-2 space-y-2">
                <p className="flex items-start gap-1.5 rounded-lg border border-amber-200 bg-amber-50/70 px-2.5 py-2 text-[10.5px] leading-relaxed text-amber-900">
                  <Info className="mt-0.5 h-3 w-3 shrink-0" aria-hidden="true" />
                  The enquiry list API does not return a rejection / cancellation
                  reason field, so reasons are not fabricated.
                </p>
                <div className="rounded-lg border border-slate-200 bg-slate-50/60 px-2.5 py-2">
                  <div className="flex items-center justify-between gap-2 text-[11px] font-semibold text-slate-700">
                    <span>Not recorded (no reason field in API)</span>
                    <span className="shrink-0 tabular-nums">
                      {notConverted.toLocaleString('en-IN')}
                    </span>
                  </div>
                  <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-slate-200">
                    <div
                      className="h-full rounded-full"
                      style={{ width: '100%', backgroundColor: CRIMSON }}
                    />
                  </div>
                </div>
              </div>
            ) : (
              <ul className="mt-2 space-y-1.5">
                {reasonBreakdown.map((item) => (
                  <li
                    key={item.label}
                    className="rounded-lg border border-slate-200 bg-slate-50/60 px-2.5 py-1.5"
                  >
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span
                        className="min-w-0 truncate font-medium text-slate-700"
                        title={item.label}
                      >
                        {item.label}
                      </span>
                      <span className="shrink-0 font-bold tabular-nums text-[#991B1B]">
                        {item.count.toLocaleString('en-IN')}{' '}
                        <span className="font-normal text-slate-400">
                          ({formatPercent(item.pct)})
                        </span>
                      </span>
                    </div>
                    <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-slate-200/80">
                      <div
                        className="h-full rounded-full"
                        style={{
                          width: `${Math.max(0, Math.min(100, item.pct))}%`,
                          backgroundColor: CRIMSON,
                        }}
                      />
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
    </section>
  );
}

const STAGE_TO_BOARD = {
  ENQUIRY_COME: 'enquiry_come',
  RATE_GIVEN: 'rate_given',
  WAITING_CONFIRMATIONS: 'waiting_confirmation',
  WAITING_VEHICLE_HIRE: 'waiting_vehicle_hire',
  CONVERTED: 'converted',
  REJECTED: 'rejected',
  OTHER: 'other',
};

const STAGE_TOOLTIPS = {
  enquiry_come: 'Exclusive stage: submitted / review / pre-quote',
  rate_given: 'Exclusive board stage: QUOTE_READY (quote marked ready, not yet sent)',
  waiting_confirmation: 'Exclusive stage: quote sent, awaiting customer acceptance',
  waiting_vehicle_hire: 'Exclusive stage: accepted/confirmed with vehicle or driver pending',
  converted: 'Exclusive board stage: converted outcomes with resources in place (Converted card counts all booked outcomes)',
  rejected: 'Exclusive stage: rejected / cancelled / lost',
  other: 'Status values not mapped to a known operational stage',
};

function TableSkeleton({ rows = 8, cols = 10 }) {
  return (
    <tbody>
      {Array.from({ length: rows }).map((_, i) => (
        <tr key={i} className="border-b border-slate-100 last:border-0">
          {Array.from({ length: cols }).map((__, c) => (
            <td key={c} className="px-3 py-2.5">
              <div
                className="h-3 animate-pulse rounded bg-slate-100"
                style={{ width: c === 0 ? '72px' : c === 3 ? '48%' : '82%' }}
              />
            </td>
          ))}
        </tr>
      ))}
    </tbody>
  );
}

function StageBoard({ rows, loading, onRowClick, onInspect, unavailable = false }) {
  const groups = useMemo(() => {
    const map = {};
    BOARD_COLUMNS.forEach((col) => {
      map[col.key] = [];
    });
    rows.forEach((row) => {
      const cls = classifyRow(row);
      const key = STAGE_TO_BOARD[cls.stageKey] || 'other';
      (map[key] || map.other).push(row);
    });
    return map;
  }, [rows]);

  if (loading) {
    return (
      <div className="rounded-xl border border-slate-200/90 bg-white p-2.5 shadow-[0_1px_2px_rgba(15,43,85,0.04)]">
        <div className="flex gap-2.5 overflow-hidden">
          {Array.from({ length: 6 }).map((_, i) => (
            <div
              key={i}
              className="min-w-[180px] flex-1 overflow-hidden rounded-xl border border-slate-200 bg-white"
            >
              <div className="h-8 animate-pulse bg-[#0F2744]/80" />
              <div className="space-y-2 p-2">
                {Array.from({ length: 3 }).map((__, j) => (
                  <div
                    key={j}
                    className="h-20 animate-pulse rounded-lg bg-slate-100"
                  />
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (unavailable) {
    return (
      <div
        role="status"
        className="rounded-xl border border-dashed border-red-200 bg-red-50/60 px-3 py-10 text-center shadow-[0_1px_2px_rgba(15,43,85,0.04)]"
      >
        <AlertCircle
          className="mx-auto h-6 w-6 text-red-500"
          aria-hidden="true"
        />
        <p className="mt-2 text-[12.5px] font-semibold text-red-800">
          Stage Board unavailable — enquiry rows could not be loaded
        </p>
        <p className="mx-auto mt-1 max-w-[520px] text-[11px] leading-relaxed text-red-700/80">
          Stage columns and counts are not shown because this is not an empty
          pipeline. Use Refresh above to retry loading the enquiry list.
        </p>
      </div>
    );
  }

  const visibleColumns = BOARD_COLUMNS.filter(
    (col) => !col.conditional || (groups[col.key] && groups[col.key].length > 0)
  );

  return (
    <div className="rounded-xl border border-slate-200/90 bg-white p-2 shadow-[0_1px_2px_rgba(15,43,85,0.04)]">
      <div className="w-full overflow-x-auto">
        <div className="flex min-w-[1120px] gap-2">
          {visibleColumns.map((col) => {
            const items = groups[col.key] || [];
            return (
              <section
                key={col.key}
                className="flex min-w-[176px] flex-1 flex-col overflow-hidden rounded-lg border border-slate-200 bg-[#F8FAFC]"
                style={{ borderTopWidth: 3, borderTopColor: col.color }}
                aria-label={`${col.label} column`}
              >
                <header
                  className="flex shrink-0 items-center justify-between gap-1.5 bg-[#0F2744] px-2 py-2 text-white"
                  title={STAGE_TOOLTIPS[col.key] || col.label}
                >
                  <span className="flex min-w-0 items-center gap-1.5 text-[9.5px] font-bold uppercase leading-tight tracking-[0.04em]">
                    <span
                      aria-hidden="true"
                      className="h-2 w-2 shrink-0 rounded-full"
                      style={{ backgroundColor: col.color }}
                    />
                    <span className="leading-tight">{col.label}</span>
                  </span>
                  <span className="shrink-0 rounded-md bg-white/15 px-1.5 py-0.5 text-[9.5px] font-bold tabular-nums">
                    {items.length}
                  </span>
                </header>

                <div className="flex max-h-[68vh] min-h-[140px] flex-1 flex-col gap-1.5 overflow-y-auto p-1.5">
                  {items.length === 0 ? (
                    <p className="py-6 text-center text-[10px] text-slate-400">
                      No enquiries
                    </p>
                  ) : (
                    items.map((row, idx) => {
                      const cls = classifyRow(row);
                      const meta = stageOutcomeFor(row, cls);
                      const vehicle =
                        asText(row.requested_vehicle_name) ||
                        asText(row.assigned_vehicle_number) ||
                        'Vehicle —';
                      const quote = formatINR(row.final_quoted_price);
                      return (
                        <article
                          key={row.enquiry_id ?? row.reference_code ?? idx}
                          onClick={() => onRowClick(row)}
                          title={`${rowRef(row)} · ${meta.label} — ${meta.sub}`}
                          className="group cursor-pointer rounded-lg border border-slate-200 bg-white p-2 shadow-[0_1px_1px_rgba(15,43,85,0.03)] transition-all hover:border-[#15345B]/40 hover:shadow-[0_3px_8px_rgba(15,43,85,0.09)]"
                        >
                          <div className="flex items-start justify-between gap-1">
                            <span
                              className="inline-flex max-w-[calc(100%-22px)] truncate rounded bg-[#0B1F3A] px-1.5 py-0.5 font-mono text-[9.5px] font-bold tracking-tight text-white"
                              title={rowRef(row)}
                            >
                              {rowRef(row)}
                            </span>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onInspect(row);
                              }}
                              title="Inspect enquiry (read-only)"
                              aria-label={`Inspect ${rowRef(row)}`}
                              className="rounded p-0.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-[#0F2744] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#15345B]/40"
                            >
                              <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                            </button>
                          </div>

                          <p
                            className="mt-1.5 truncate text-[11px] font-semibold text-slate-800"
                            title={asText(row.customer_name)}
                          >
                            {dash(row.customer_name)}
                          </p>
                          <div className="mt-0.5">
                            <RouteLines row={row} compact />
                          </div>

                          <div className="mt-1.5 flex flex-wrap items-center gap-1">
                            <span className="inline-flex max-w-full items-center gap-1 rounded bg-slate-100 px-1.5 py-px text-[9px] font-semibold text-slate-600">
                              <Truck
                                className="h-2.5 w-2.5 shrink-0 text-slate-400"
                                aria-hidden="true"
                              />
                              <span className="truncate">{vehicle}</span>
                            </span>
                            <span className="inline-flex items-center gap-1 rounded bg-slate-100 px-1.5 py-px text-[9px] font-medium tabular-nums text-slate-500">
                              <CalendarDays
                                className="h-2.5 w-2.5 text-slate-400"
                                aria-hidden="true"
                              />
                              {formatShortDate(row.pickup_date) || '—'}
                            </span>
                          </div>

                          <div className="mt-1.5 flex items-center justify-between gap-1">
                            <StatusPill status={row.status} />
                            {quote ? (
                              <span
                                className="shrink-0 text-[10px] font-bold tabular-nums"
                                style={{ color: NAVY }}
                              >
                                {quote}
                              </span>
                            ) : null}
                          </div>
                        </article>
                      );
                    })
                  )}
                </div>
              </section>
            );
          })}
        </div>
      </div>
      <p className="mt-1.5 px-1 text-[10px] text-slate-400">
        Stage Board shows all {rows.length.toLocaleString('en-IN')} filtered
        enquir{rows.length === 1 ? 'y' : 'ies'} in mutually exclusive stages.
        Columns use exclusive stages; the Converted card counts every booked
        outcome, including confirmed rows still awaiting vehicle hire.
      </p>
    </div>
  );
}

function DrawerKv({ label, value, mono = false }) {
  return (
    <div className="flex items-start justify-between gap-3 text-[11.5px]">
      <span className="shrink-0 text-slate-400">{label}</span>
      <span
        className={`min-w-0 break-words text-right font-medium text-slate-800 ${
          mono ? 'font-mono text-[10.5px]' : ''
        }`}
      >
        {value}
      </span>
    </div>
  );
}

function DrawerSection({ title, icon: Icon, children }) {
  return (
    <section className="rounded-xl border border-slate-200 bg-white p-2.5">
      <h3 className="flex items-center gap-1.5 text-[9.5px] font-bold uppercase tracking-[0.07em] text-slate-400">
        {Icon ? <Icon className="h-3 w-3" aria-hidden="true" /> : null}
        {title}
      </h3>
      <div className="mt-1.5 space-y-1.5">{children}</div>
    </section>
  );
}

function InspectDrawer({ row, onClose, onOpenGiveRate }) {
  const navigate = useNavigate();
  const [openingHire, setOpeningHire] = useState(false);
  const [hireError, setHireError] = useState(null);

  useEffect(() => {
    if (!row) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [row, onClose]);

  useEffect(() => {
    setOpeningHire(false);
    setHireError(null);
  }, [row]);

  /**
   * Open the canonical Vehicle Hire workspace for this row's real Trip.
   *
   * 1. A row that already carries a valid `trip_id` navigates straight there.
   * 2. No Trip yet: on this explicit click only, resolve it through the
   *    existing assignment lookup, then the existing idempotent provisioning
   *    endpoint. Nothing is provisioned on render.
   * 3. The resulting id is validated before navigation; failures stay in the
   *    drawer with an actionable message instead of producing a 400.
   */
  const openHiredVehicle = useCallback(async () => {
    if (!row || openingHire) return;
    setHireError(null);

    const directRoute = buildVehicleHirePath(row.trip_id);
    if (directRoute) {
      onClose();
      navigate(directRoute);
      return;
    }

    const bookingId = normalizeTripId(row.booking_id);
    const enquiryId = normalizeTripId(row.enquiry_id);
    if (!bookingId && !enquiryId) {
      setHireError('This enquiry has no trip yet and no booking or enquiry reference to resolve it.');
      return;
    }

    setOpeningHire(true);
    try {
      // Existing canonical assignment read (returns null when no Trip exists).
      const assignmentRes = await vehicleHireAPI.getAssignmentByBooking({
        booking_id: bookingId || undefined,
        enquiry_id: enquiryId || undefined,
      });
      let route = buildVehicleHirePath(assignmentRes?.data?.data?.trip_id);

      if (!route) {
        // Existing idempotent provisioning flow — same one used by the
        // Enquiry workspace's "Assign Vehicle & Driver" action.
        const provisionRes = await vehicleHireAPI.provision(
          enquiryId ? { enquiry_id: enquiryId } : { booking_id: bookingId }
        );
        if (!provisionRes?.data?.success) {
          throw new Error(
            provisionRes?.data?.message || 'Unable to open the Vehicle Hire workspace.'
          );
        }
        route = buildVehicleHirePath(provisionRes?.data?.data?.trip?.trip_id);
      }

      if (!route) {
        throw new Error('The server did not return a valid trip for this enquiry.');
      }
      onClose();
      navigate(route);
    } catch (err) {
      setHireError(apiErrorMessage(err, 'Unable to open the Vehicle Hire workspace.'));
    } finally {
      setOpeningHire(false);
    }
  }, [row, openingHire, onClose, navigate]);

  if (!row) return null;

  const cls = classifyRow(row);
  const meta = stageOutcomeFor(row, cls);
  const reason = extractReason(row);
  const unifiedId = rowRef(row);
  const outcomeLabel =
    cls.outcomeKey === 'CONVERTED'
      ? 'Converted to Booking'
      : cls.outcomeKey === 'LOST'
        ? 'Not Converted'
        : 'Open / Pending Conversion';
  const vehicleAssigned =
    [asText(row.assigned_vehicle_number), asText(row.assigned_vehicle_id)]
      .filter(Boolean)
      .join(' · ') || '—';
  const driverAssigned =
    [asText(row.assigned_driver_name), asText(row.assigned_driver_id)]
      .filter(Boolean)
      .join(' · ') || '—';

  return (
    <div className="fixed inset-0 z-[70] flex justify-end" role="presentation">
      <div
        className="absolute inset-0 bg-[#071526]/50 backdrop-blur-[2px]"
        onClick={onClose}
        aria-hidden="true"
      />
      <aside
        role="dialog"
        aria-modal="true"
        aria-label="Enquiry inspection"
        className="relative z-10 flex h-full w-full max-w-[470px] flex-col bg-[#EEF2F6] shadow-2xl"
      >
        <header className="relative shrink-0 border-b-[3px] border-[#D4AF37] bg-gradient-to-r from-[#0B1F3A] to-[#132E52] px-4 py-3.5 text-white">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="flex items-center gap-1.5 text-[9.5px] font-bold uppercase tracking-[0.1em] text-[#E8C768]">
                <Inbox className="h-3 w-3" aria-hidden="true" />
                Enquiry Inspection · Read Only
              </p>
              <p
                className="mt-1.5 truncate font-mono text-[18px] font-bold tracking-tight"
                title={unifiedId}
              >
                {unifiedId}
              </p>
              <p className="mt-0.5 text-[10px] text-blue-100/70">
                Unified Enquiry / Booking ID · {humanizeEnum(cls.status) || '—'}
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close inspection"
              className="shrink-0 rounded-lg border border-white/15 bg-white/10 p-1.5 text-white/80 transition-colors hover:bg-white/20 hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-white/50"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </header>

        <div className="flex-1 space-y-2.5 overflow-y-auto px-3.5 py-3.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <StatusPill status={row.status} />
            <StagePill meta={meta} />
            <span className="text-[10px] text-slate-400">{meta.sub}</span>
          </div>

          <DrawerSection title="Identifiers" icon={Inbox}>
            <DrawerKv label="Enquiry / Booking ID" value={unifiedId} mono />
            <DrawerKv
              label="Reference code"
              value={asText(row.reference_code) || '—'}
              mono
            />
            <DrawerKv
              label="Enquiry number"
              value={asText(row.enquiry_number) || '—'}
              mono
            />
            <DrawerKv
              label="Internal enquiry_id"
              value={row.enquiry_id ?? '—'}
              mono
            />
            <DrawerKv
              label="Confirmed booking_number"
              value={asText(row.booking_number) || '—'}
              mono
            />
            <p className="text-[9.5px] leading-relaxed text-slate-400">
              Unified ID rule: reference_code || enquiry_number || enquiry_id —
              confirmed bookings keep the same identifier.
            </p>
          </DrawerSection>

          <DrawerSection title="Customer & Route" icon={Phone}>
            <DrawerKv label="Customer" value={asText(row.customer_name) || '—'} />
            <DrawerKv label="Mobile" value={asText(row.customer_mobile) || '—'} mono />
            <div className="rounded-lg bg-[#F8FAFC] p-2">
              <p className="text-[10px] font-bold uppercase tracking-wide text-slate-400">
                Pickup
              </p>
              <p className="mt-0.5 flex items-start gap-1.5 text-[11.5px] text-slate-800">
                <span
                  aria-hidden="true"
                  className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-500"
                />
                <span className="break-words">{dash(row.pickup_location)}</span>
              </p>
              <p className="mt-1.5 text-[10px] font-bold uppercase tracking-wide text-slate-400">
                Drop
              </p>
              <p className="mt-0.5 flex items-start gap-1.5 text-[11.5px] text-slate-800">
                <span
                  aria-hidden="true"
                  className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full"
                  style={{ backgroundColor: CRIMSON }}
                />
                <span className="break-words">{dash(row.drop_location)}</span>
              </p>
            </div>
            <DrawerKv
              label="Distance"
              value={
                formatKm(row.distance_km) ||
                (row.distance_km != null && row.distance_km !== ''
                  ? `${row.distance_km} km`
                  : '—')
              }
            />
          </DrawerSection>

          <DrawerSection title="Load, Vehicle & Driver" icon={Truck}>
            <DrawerKv label="Material" value={asText(row.material) || '—'} />
            <DrawerKv
              label="Weight"
              value={withUnit(row.weight, row.weight_unit) || '—'}
            />
            <DrawerKv
              label="Quantity"
              value={withUnit(row.quantity, row.quantity_unit) || '—'}
            />
            <DrawerKv
              label="Requested vehicle"
              value={asText(row.requested_vehicle_name) || '—'}
            />
            <DrawerKv label="Assigned vehicle" value={vehicleAssigned} mono={vehicleAssigned !== '—'} />
            <DrawerKv label="Assigned driver" value={driverAssigned} mono={driverAssigned !== '—'} />
          </DrawerSection>

          <DrawerSection title="Pickup & Quote" icon={FileText}>
            <DrawerKv
              label="Pickup date"
              value={formatShortDate(row.pickup_date) || '—'}
            />
            <DrawerKv
              label="Pickup time"
              value={formatTime12(row.pickup_time) || '—'}
            />
            <DrawerKv
              label="Price status"
              value={humanizeEnum(row.price_status) || '—'}
            />
            <DrawerKv
              label="Estimated price"
              value={
                formatFareRange(row.estimated_price_min, row.estimated_price_max) ||
                '—'
              }
            />
            <DrawerKv
              label="Final quoted price"
              value={formatINR(row.final_quoted_price) || '—'}
            />
            <DrawerKv
              label="Stage"
              value={`${meta.label} — ${meta.sub}`}
            />
            <DrawerKv label="Outcome" value={outcomeLabel} />
            <DrawerKv
              label="Raw backend status"
              value={asText(row.status) || '—'}
              mono
            />
          </DrawerSection>

          <DrawerSection title="Remarks & History" icon={Info}>
            <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-2">
              <p className="text-[9.5px] font-bold uppercase tracking-wide text-slate-400">
                Reason / Remarks
              </p>
              <p className="mt-0.5 break-words text-[11.5px] text-slate-700">
                {reason || 'Not recorded (no reason field in API)'}
              </p>
            </div>
            <DrawerKv
              label="Enquiry created"
              value={formatDateTime(row.created_at)}
            />
            <DrawerKv
              label="Last updated"
              value={formatDateTime(row.updated_at)}
            />
            <DrawerKv
              label="Pickup scheduled"
              value={
                [formatShortDate(row.pickup_date), formatTime12(row.pickup_time)]
                  .filter(Boolean)
                  .join(', ') || '—'
              }
            />
            <p className="flex items-start gap-1.5 text-[9.5px] leading-relaxed text-slate-400">
              <Clock className="mt-0.5 h-3 w-3 shrink-0" aria-hidden="true" />
              Detailed event history is not returned by the list endpoint; this
              read-only view shows every field available in the loaded enquiry
              row.
            </p>
          </DrawerSection>
        </div>

        {hireError ? (
          <p
            role="alert"
            className="shrink-0 border-t border-rose-200 bg-rose-50 px-3.5 py-2 text-[11px] font-medium text-rose-700"
          >
            {hireError}
          </p>
        ) : null}
        <footer className="flex shrink-0 items-center justify-between gap-2 border-t border-slate-200 bg-white px-3.5 py-2.5">
          <p className="text-[9.5px] text-slate-400">
            Read-only — no edits are submitted from this drawer.
          </p>
          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-600 transition-colors hover:bg-slate-50"
            >
              Close
            </button>
            {cls.waitingVH ? (
              <button
                type="button"
                onClick={openHiredVehicle}
                disabled={openingHire}
                aria-busy={openingHire || undefined}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F2744] px-2.5 py-1.5 text-[11px] font-semibold text-white transition-colors hover:bg-[#15345B] disabled:cursor-wait disabled:opacity-70"
              >
                Open Hired Vehicle
              </button>
            ) : null}
            <button
              type="button"
              onClick={() => onOpenGiveRate(row)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F2744] px-2.5 py-1.5 text-[11px] font-semibold text-white transition-colors hover:bg-[#15345B]"
            >
              Open Give Rate
            </button>
          </div>
        </footer>
      </aside>
    </div>
  );
}

async function fetchAllEnquiryRows() {
  const firstRes = await adminEnquiryAPI.list({ page: 1, page_size: MAX_PAGE_SIZE });
  const firstPayload = firstRes?.data ?? {};
  const firstRows = Array.isArray(firstPayload)
    ? firstPayload
    : Array.isArray(firstPayload.data)
      ? firstPayload.data
      : [];
  const pagination = Array.isArray(firstPayload) ? {} : firstPayload.pagination || {};
  const declaredPages = Number(pagination.total_pages);
  const declaredTotal = Number(pagination.total);
  const fallbackPageSize = firstRows.length > 0 ? firstRows.length : MAX_PAGE_SIZE;
  let totalPages =
    Number.isFinite(declaredPages) && declaredPages >= 1
      ? declaredPages
      : Number.isFinite(declaredTotal) && declaredTotal > 0
        ? Math.ceil(declaredTotal / fallbackPageSize)
        : 1;
  totalPages = Math.min(Math.max(1, totalPages), 500);

  let allRows = firstRows.slice();
  if (totalPages > 1) {
    // Remaining pages are independent once the first response tells us how many
    // there are. Fetch them concurrently in small bounded batches instead of a
    // strictly sequential chain, so a multi-page list costs one page latency
    // per batch rather than one per page. (Page 1 stays the gate: a failure
    // there still rejects immediately with the real error.)
    const BATCH_SIZE = 4;
    for (let start = 2; start <= totalPages; start += BATCH_SIZE) {
      const pages = [];
      for (let p = start; p < start + BATCH_SIZE && p <= totalPages; p += 1) {
        pages.push(p);
      }
      const results = await Promise.all(
        pages.map(async (p) => {
          const res = await adminEnquiryAPI.list({ page: p, page_size: MAX_PAGE_SIZE });
          const payload = res?.data ?? {};
          return Array.isArray(payload)
            ? payload
            : Array.isArray(payload.data)
              ? payload.data
              : [];
        })
      );
      for (const pageRows of results) {
        if (pageRows.length > 0) allRows = allRows.concat(pageRows);
      }
    }
  }

  const seen = new Set();
  return allRows.filter((row, index) => {
    const key =
      row?.enquiry_id ??
      row?.reference_code ??
      row?.enquiry_number ??
      `row-${index}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export default function AdminEnquiries() {
  const navigate = useNavigate();

  const [rows, setRows] = useState([]);
  const [stats, setStats] = useState({});
  const [statsError, setStatsError] = useState(false);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState(null);
  const [rateLimited, setRateLimited] = useState(null);
  const [lastUpdated, setLastUpdated] = useState(null);

  const [stageFilter, setStageFilter] = useState('ALL');
  const [outcomeFilter, setOutcomeFilter] = useState('ALL');
  const [reasonFilter, setReasonFilter] = useState('ALL');
  const [vehicleAssignFilter, setVehicleAssignFilter] = useState('ALL');
  const [dateBasis, setDateBasis] = useState('pickup');
  const [datePreset, setDatePreset] = useState('ALL_TIME');
  const [customFrom, setCustomFrom] = useState('');
  const [customTo, setCustomTo] = useState('');
  const [vehicleTypeFilter, setVehicleTypeFilter] = useState('ALL');
  const [corridorFilter, setCorridorFilter] = useState('ALL');
  const [searchInput, setSearchInput] = useState('');

  const [view, setView] = useState('table');
  const [page, setPage] = useState(1);
  const [inspectRow, setInspectRow] = useState(null);

  const inFlight = useRef(false);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const load = useCallback(async (opts = {}) => {
    const { manual = false, silent = false } = opts;
    if (inFlight.current) return;
    inFlight.current = true;
    if (manual) setRefreshing(true);
    else if (!silent) setLoading(true);

    try {
      const [rowsResult, statsResult] = await Promise.allSettled([
        fetchAllEnquiryRows(),
        adminEnquiryAPI.getStats(),
      ]);
      if (!mountedRef.current) return;

      // Stats API is independent of the list endpoint. Process it even when
      // the list request fails so real aggregate totals remain visible and
      // clearly separated from the unavailable row data.
      if (statsResult.status === 'fulfilled') {
        const rawStat = statsResult.value?.data ?? {};
        const statData =
          rawStat && typeof rawStat === 'object' && !Array.isArray(rawStat)
            ? rawStat.data &&
              typeof rawStat.data === 'object' &&
              !Array.isArray(rawStat.data)
              ? rawStat.data
              : rawStat
            : {};
        setStats(statData);
        setStatsError(false);
      } else {
        setStats({});
        setStatsError(true);
      }

      if (rowsResult.status === 'fulfilled') {
        const fetchedRows = Array.isArray(rowsResult.value)
          ? rowsResult.value
          : [];
        setRows(fetchedRows);
        setRateLimited(null);
        setError(null);
        setLastUpdated(new Date());
      } else {
        const err = rowsResult.reason;
        if (err?.response?.status === 429) {
          const rawRetry =
            err?.response?.headers?.['retry-after'] ??
            err?.response?.headers?.['Retry-After'];
          const retryAfter = Number(rawRetry);
          setRateLimited(
            Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter : 0
          );
          setError(null);
        } else {
          setRateLimited(null);
          const status = err?.response?.status;
          const body =
            err?.response?.data &&
            typeof err.response.data === 'object' &&
            !Array.isArray(err.response.data)
              ? err.response.data
              : {};
          const message =
            (typeof body.message === 'string' && body.message.trim()) ||
            (typeof body.error === 'string' && body.error.trim()) ||
            (Number.isFinite(status) ? `Failed to load enquiries (HTTP ${status})` : '') ||
            (typeof err?.message === 'string' && err.message.trim()) ||
            'Failed to load enquiries';
          const requestId =
            body.requestId ||
            body.request_id ||
            err?.requestId ||
            err?.response?.headers?.['x-request-id'] ||
            null;
          setError(
            requestId && !String(message).includes(String(requestId))
              ? `${message} · Request ID: ${requestId}`
              : message
          );
        }
      }
    } catch (err) {
      if (!mountedRef.current) return;
      const body =
        err?.response?.data &&
        typeof err.response.data === 'object' &&
        !Array.isArray(err.response.data)
          ? err.response.data
          : {};
      const requestId =
        body.requestId ||
        body.request_id ||
        err?.requestId ||
        err?.response?.headers?.['x-request-id'] ||
        null;
      const message =
        (typeof body.message === 'string' && body.message.trim()) ||
        (typeof body.error === 'string' && body.error.trim()) ||
        'Failed to load enquiries';
      setError(
        requestId && !String(message).includes(String(requestId))
          ? `${message} · Request ID: ${requestId}`
          : message
      );
    } finally {
      inFlight.current = false;
      if (mountedRef.current) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const canAutoRefresh = rateLimited === null;
  const { connected } = useAdminEnquiryRealtime({
    onChanged: () => {
      if (canAutoRefresh) load({ silent: true });
    },
  });

  const shownError = useMemo(() => {
    if (rateLimited !== null) {
      const when =
        rateLimited > 0
          ? `Please try again in about ${rateLimited} seconds.`
          : 'Please try again shortly.';
      return `Too many requests. The server asked us to slow down — ${when}`;
    }
    if (error && rows.length > 0) {
      return `Could not refresh enquiries — showing last loaded rows. ${error}`;
    }
    return error;
  }, [rateLimited, error, rows.length]);

  // True when the list request failed and there are no rows to show. In this
  // state every row-derived metric is UNAVAILABLE — never a genuine zero.
  const dataUnavailable =
    rows.length === 0 && (error !== null || rateLimited !== null);

  const analytics = useMemo(() => {
    const total = rows.length;
    const stageCounts = {
      ENQUIRY_COME: 0,
      RATE_GIVEN: 0,
      WAITING_CONFIRMATIONS: 0,
      WAITING_VEHICLE_HIRE: 0,
      CONVERTED: 0,
      REJECTED: 0,
      OTHER: 0,
    };
    let converted = 0;
    let lost = 0;
    let rateGivenOp = 0;
    let bookedWaitingVH = 0;
    const rawMap = new Map();
    const lostReasonMap = new Map();
    const reasonValueSet = new Set();
    let reasonFieldPresent = false;

    rows.forEach((row) => {
      const cls = classifyRow(row);
      stageCounts[cls.stageKey] = (stageCounts[cls.stageKey] || 0) + 1;
      if (cls.converted) converted += 1;
      if (cls.lost) lost += 1;
      if (cls.rateGiven) rateGivenOp += 1;
      if (cls.waitingVH && cls.converted) bookedWaitingVH += 1;

      const raw = rawStatusOf(row);
      const rawEntry =
        rawMap.get(raw) || { status: raw, count: 0, stageCounts: new Map() };
      rawEntry.count += 1;
      rawEntry.stageCounts.set(
        cls.stageKey,
        (rawEntry.stageCounts.get(cls.stageKey) || 0) + 1
      );
      rawMap.set(raw, rawEntry);

      if (
        REASON_KEYS.some((key) =>
          Object.prototype.hasOwnProperty.call(row, key)
        )
      ) {
        reasonFieldPresent = true;
      }
      const reasonValue = extractReason(row);
      if (reasonValue) reasonValueSet.add(reasonValue);
      if (cls.lost) {
        if (reasonValue) {
          lostReasonMap.set(
            reasonValue,
            (lostReasonMap.get(reasonValue) || 0) + 1
          );
        }
      }
    });

    const rawStatusRows = Array.from(rawMap.values())
      .map((entry) => ({
        status: entry.status,
        count: entry.count,
        stages: Array.from(entry.stageCounts.entries())
          .map(([stageKey, count]) => ({
            stageKey,
            count,
            label: STAGE_META[stageKey]?.label || stageKey,
          }))
          .sort((a, b) => b.count - a.count),
      }))
      .sort((a, b) => b.count - a.count || a.status.localeCompare(b.status));

    const pending = total - converted - lost;
    const notConverted = lost;
    const conversionRate = total > 0 ? (converted / total) * 100 : 0;
    const dropOffRate = total > 0 ? (lost / total) * 100 : 0;

    const reasonBreakdown = Array.from(lostReasonMap.entries())
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .map(([label, count]) => ({
        label,
        count,
        pct: notConverted > 0 ? (count / notConverted) * 100 : 0,
      }));
    const recordedLostReasons = reasonBreakdown.reduce(
      (sum, item) => sum + item.count,
      0
    );
    const lostWithoutReason = Math.max(0, notConverted - recordedLostReasons);
    if (notConverted > 0 && lostWithoutReason > 0) {
      reasonBreakdown.push({
        label:
          reasonFieldPresent && reasonValueSet.size > 0
            ? 'Not recorded (blank reason)'
            : 'Not recorded (no reason field in API)',
        count: lostWithoutReason,
        pct: (lostWithoutReason / notConverted) * 100,
        missing: true,
      });
    }

    return {
      total,
      stageCounts,
      converted,
      lost,
      pending,
      notConverted,
      rateGivenOp,
      bookedWaitingVH,
      conversionRate,
      dropOffRate,
      rawStatusRows,
      reasonBreakdown,
      reasonValues: Array.from(reasonValueSet).sort((a, b) =>
        a.localeCompare(b)
      ),
      hasReasonValue: reasonValueSet.size > 0,
    };
  }, [rows]);

  const funnelSegments = useMemo(() => {
    const total = analytics.total;
    const countByKey = {
      enquiry_come: analytics.stageCounts.ENQUIRY_COME,
      rate_given: analytics.stageCounts.RATE_GIVEN,
      waiting_confirmation: analytics.stageCounts.WAITING_CONFIRMATIONS,
      waiting_vehicle_hire: analytics.stageCounts.WAITING_VEHICLE_HIRE,
      converted: analytics.stageCounts.CONVERTED,
      rejected: analytics.stageCounts.REJECTED,
      other: analytics.stageCounts.OTHER,
    };
    return FUNNEL_SEGMENTS.map((segment) => {
      const count = countByKey[segment.key] || 0;
      return {
        ...segment,
        count,
        pct: total > 0 ? (count / total) * 100 : 0,
      };
    });
  }, [analytics]);

  const statsAllValue = stats && typeof stats === 'object' ? stats.ALL : undefined;
  const statsAllNumber = Number(statsAllValue);
  const statsHasAll =
    statsAllValue !== undefined &&
    statsAllValue !== null &&
    statsAllValue !== '' &&
    Number.isFinite(statsAllNumber);
  const statsMismatch =
    statsHasAll && !dataUnavailable && statsAllNumber !== analytics.total;

  const cards = useMemo(() => {
    const total = analytics.total;
    const pctOf = (n) => (total > 0 ? (n / total) * 100 : 0);
    return [
      {
        ...STAGE_META.ENQUIRY_COME,
        count: analytics.stageCounts.ENQUIRY_COME,
        pct: pctOf(analytics.stageCounts.ENQUIRY_COME),
        hint: 'Pre-quote · received',
        tooltip:
          'ENQUIRY COME — operational stage: ENQUIRY_SUBMITTED, ADMIN_REVIEW, ASSIGNMENT_PENDING, VEHICLE_ASSIGNED or DRIVER_ASSIGNED. Exclusive funnel stage.',
      },
      {
        ...STAGE_META.RATE_GIVEN,
        count: analytics.rateGivenOp,
        pct: pctOf(analytics.rateGivenOp),
        hint: `${analytics.stageCounts.RATE_GIVEN} ready · ${analytics.stageCounts.WAITING_CONFIRMATIONS} sent`,
        tooltip:
          'RATE GIVEN — operational tracker: quote marked ready (QUOTE_READY) plus quotes sent awaiting confirmation (AWAITING_CUSTOMER_ACCEPTANCE). Overlaps Waiting for Confirmations. In the funnel, Rate Given counts QUOTE_READY only.',
      },
      {
        ...STAGE_META.WAITING_CONFIRMATIONS,
        count: analytics.stageCounts.WAITING_CONFIRMATIONS,
        pct: pctOf(analytics.stageCounts.WAITING_CONFIRMATIONS),
        hint: 'Awaiting customer',
        tooltip:
          'WAITING FOR CONFIRMATIONS — quotes sent awaiting customer acceptance (AWAITING_CUSTOMER_ACCEPTANCE). Subset of the operational Rate Given card; exclusive funnel stage.',
      },
      {
        ...STAGE_META.WAITING_VEHICLE_HIRE,
        count: analytics.stageCounts.WAITING_VEHICLE_HIRE,
        pct: pctOf(analytics.stageCounts.WAITING_VEHICLE_HIRE),
        hint:
          analytics.bookedWaitingVH > 0
            ? `Overlaps Converted (${analytics.bookedWaitingVH})`
            : 'Accepted/confirmed · pending',
        tooltip:
          'WAITING FOR VEHICLE HIRE — operational attention flag: CUSTOMER_ACCEPTED or CONFIRMED with vehicle/driver still missing. Exclusive funnel stage; confirmed rows here are also counted in the Converted card (booked outcome).',
      },
      {
        ...STAGE_META.CONVERTED,
        count: analytics.converted,
        pct: pctOf(analytics.converted),
        hint:
          analytics.bookedWaitingVH > 0
            ? 'All booked/confirmed outcomes'
            : 'Confirmed / completed',
        tooltip:
          'CONVERTED TO BOOKING — outcome: CONFIRMED, IN_PROGRESS, COMPLETED or a linked booking_number. Includes confirmed rows still awaiting vehicle/driver (also flagged in Waiting for Vehicle Hire).',
      },
      {
        ...STAGE_META.REJECTED,
        count: analytics.lost,
        pct: pctOf(analytics.lost),
        hint: 'Rejected / cancelled',
        tooltip:
          'REJECTED / NOT CONVERTED — outcome: CUSTOMER_REJECTED, CANCELLED or a loss-like unmapped status.',
      },
      {
        key: 'TOTAL',
        label: 'TOTAL ENQUIRIES',
        accent: NAVY,
        iconColor: '#1E3A5F',
        tint: '#E8EEF5',
        icon: Inbox,
        count: total,
        pct: total > 0 ? 100 : 0,
        hint: statsMismatch ? 'Check Other / Historical' : 'All loaded rows',
        tooltip:
          'TOTAL ENQUIRIES — every row loaded from all pages of GET /admin/enquiries. Click to clear the stage filter.',
      },
    ];
  }, [analytics, statsMismatch]);

  const handleCardClick = useCallback((key) => {
    if (key === 'TOTAL') {
      setStageFilter('ALL');
      return;
    }
    setStageFilter((prev) => (prev === key ? 'ALL' : key));
  }, []);

  const stagePillCounts = useMemo(
    () => ({
      ALL: analytics.total,
      ENQUIRY_COME: analytics.stageCounts.ENQUIRY_COME,
      RATE_GIVEN: analytics.rateGivenOp,
      WAITING_CONFIRMATIONS: analytics.stageCounts.WAITING_CONFIRMATIONS,
      WAITING_VEHICLE_HIRE: analytics.stageCounts.WAITING_VEHICLE_HIRE,
      CONVERTED: analytics.converted,
      REJECTED: analytics.lost,
      OTHER: analytics.stageCounts.OTHER,
    }),
    [analytics]
  );

  const vehicleTypeOptions = useMemo(() => {
    const set = new Set();
    rows.forEach((row) => {
      const v = asText(row.requested_vehicle_name);
      if (v) set.add(v);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [rows]);

  const corridorOptions = useMemo(() => {
    const set = new Set();
    rows.forEach((row) => {
      const c = corridorKey(row);
      if (c) set.add(c);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [rows]);

  const vehicleTypeChoices =
    vehicleTypeFilter === 'ALL' || vehicleTypeOptions.includes(vehicleTypeFilter)
      ? vehicleTypeOptions
      : [vehicleTypeFilter, ...vehicleTypeOptions];
  const corridorChoices =
    corridorFilter === 'ALL' || corridorOptions.includes(corridorFilter)
      ? corridorOptions
      : [corridorFilter, ...corridorOptions];
  const reasonOptions = analytics.reasonValues;
  const reasonChoices =
    reasonFilter === 'ALL' ||
    reasonFilter === '__NOT_RECORDED__' ||
    reasonOptions.includes(reasonFilter)
      ? reasonOptions
      : [reasonFilter, ...reasonOptions];

  const dateRange = useMemo(
    () => computePresetRange(datePreset, customFrom, customTo),
    [datePreset, customFrom, customTo]
  );

  const filteredRows = useMemo(() => {
    const query = searchInput.trim().toLowerCase();
    return rows.filter((row) => {
      const cls = classifyRow(row);

      if (stageFilter !== 'ALL') {
        if (stageFilter === 'RATE_GIVEN') {
          if (!cls.rateGiven) return false;
        } else if (stageFilter === 'CONVERTED') {
          if (cls.outcomeKey !== 'CONVERTED') return false;
        } else if (stageFilter === 'REJECTED') {
          if (cls.outcomeKey !== 'LOST') return false;
        } else if (cls.stageKey !== stageFilter) {
          return false;
        }
      }

      if (outcomeFilter !== 'ALL') {
        if (
          outcomeFilter === 'CONVERTED' &&
          cls.outcomeKey !== 'CONVERTED'
        ) {
          return false;
        }
        if (outcomeFilter === 'OPEN' && cls.outcomeKey !== 'PENDING') {
          return false;
        }
        if (
          outcomeFilter === 'NOT_CONVERTED' &&
          cls.outcomeKey !== 'LOST'
        ) {
          return false;
        }
      }

      if (reasonFilter !== 'ALL') {
        const reason = extractReason(row);
        if (reasonFilter === '__NOT_RECORDED__') {
          if (reason) return false;
        } else if (reason !== reasonFilter) {
          return false;
        }
      }

      if (vehicleAssignFilter === 'ASSIGNED' && !hasVehicle(row)) {
        return false;
      }
      if (vehicleAssignFilter === 'WAITING' && !cls.waitingVH) {
        return false;
      }

      if (datePreset !== 'ALL_TIME') {
        const key = rowDateKey(row, dateBasis);
        if (!key) return false;
        if (dateRange.from && key < dateRange.from) return false;
        if (dateRange.to && key > dateRange.to) return false;
      }

      if (
        vehicleTypeFilter !== 'ALL' &&
        asText(row.requested_vehicle_name) !== vehicleTypeFilter
      ) {
        return false;
      }

      if (corridorFilter !== 'ALL' && corridorKey(row) !== corridorFilter) {
        return false;
      }

      if (query) {
        const haystack = [
          rowRef(row),
          row.enquiry_id,
          row.reference_code,
          row.enquiry_number,
          row.customer_name,
          row.customer_mobile,
          row.pickup_location,
          row.drop_location,
          row.requested_vehicle_name,
          row.assigned_vehicle_number,
          row.material,
          row.status,
          row.price_status,
        ]
          .map(asText)
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(query)) return false;
      }

      return true;
    });
  }, [
    rows,
    stageFilter,
    outcomeFilter,
    reasonFilter,
    vehicleAssignFilter,
    datePreset,
    dateBasis,
    dateRange,
    vehicleTypeFilter,
    corridorFilter,
    searchInput,
  ]);

  const filteredSummary = useMemo(() => {
    let converted = 0;
    let waitingVH = 0;
    filteredRows.forEach((row) => {
      const cls = classifyRow(row);
      if (cls.converted) converted += 1;
      if (cls.waitingVH) waitingVH += 1;
    });
    return {
      converted,
      waitingVH,
      conversionRate:
        filteredRows.length > 0
          ? (converted / filteredRows.length) * 100
          : 0,
    };
  }, [filteredRows]);

  useEffect(() => {
    setPage(1);
  }, [
    stageFilter,
    outcomeFilter,
    reasonFilter,
    vehicleAssignFilter,
    datePreset,
    dateBasis,
    customFrom,
    customTo,
    vehicleTypeFilter,
    corridorFilter,
    searchInput,
  ]);

  const totalPages = Math.max(1, Math.ceil(filteredRows.length / PAGE_SIZE));
  useEffect(() => {
    if (page > totalPages) setPage(totalPages);
  }, [page, totalPages]);
  const currentPage = Math.min(page, totalPages);
  const pagedRows = useMemo(
    () =>
      filteredRows.slice(
        (currentPage - 1) * PAGE_SIZE,
        currentPage * PAGE_SIZE
      ),
    [filteredRows, currentPage]
  );

  const activeChips = useMemo(() => {
    const chips = [];
    const q = searchInput.trim();
    if (q) {
      chips.push({
        key: 'search',
        label: `Search: "${q}"`,
        clear: () => setSearchInput(''),
      });
    }
    if (stageFilter !== 'ALL') {
      chips.push({
        key: 'stage',
        label: `Stage: ${STAGE_FILTER_LABELS[stageFilter] || stageFilter}`,
        clear: () => setStageFilter('ALL'),
      });
    }
    if (outcomeFilter !== 'ALL') {
      const opt = OUTCOME_OPTIONS.find((o) => o.value === outcomeFilter);
      chips.push({
        key: 'outcome',
        label: `Outcome: ${opt?.label || outcomeFilter}`,
        clear: () => setOutcomeFilter('ALL'),
      });
    }
    if (reasonFilter !== 'ALL') {
      chips.push({
        key: 'reason',
        label: `Reason: ${
          reasonFilter === '__NOT_RECORDED__' ? 'Not recorded' : reasonFilter
        }`,
        clear: () => setReasonFilter('ALL'),
      });
    }
    if (vehicleAssignFilter !== 'ALL') {
      const opt = VEHICLE_FILTER_OPTIONS.find(
        (o) => o.value === vehicleAssignFilter
      );
      chips.push({
        key: 'vehicleAssign',
        label: `Assignment: ${opt?.label || vehicleAssignFilter}`,
        clear: () => setVehicleAssignFilter('ALL'),
      });
    }
    if (datePreset !== 'ALL_TIME') {
      const preset = DATE_PRESETS.find((p) => p.value === datePreset);
      const basisLabel = dateBasis === 'created' ? 'Enquiry' : 'Pickup';
      const label =
        datePreset === 'CUSTOM'
          ? `${basisLabel} date: ${customFrom || '…'} → ${customTo || '…'}`
          : `${basisLabel} date: ${preset?.label || datePreset}`;
      chips.push({
        key: 'date',
        label,
        clear: () => {
          setDatePreset('ALL_TIME');
          setCustomFrom('');
          setCustomTo('');
        },
      });
    }
    if (vehicleTypeFilter !== 'ALL') {
      chips.push({
        key: 'vehicleType',
        label: `Vehicle type: ${vehicleTypeFilter}`,
        clear: () => setVehicleTypeFilter('ALL'),
      });
    }
    if (corridorFilter !== 'ALL') {
      chips.push({
        key: 'corridor',
        label: `Route: ${corridorFilter}`,
        clear: () => setCorridorFilter('ALL'),
      });
    }
    return chips;
  }, [
    searchInput,
    stageFilter,
    outcomeFilter,
    reasonFilter,
    vehicleAssignFilter,
    datePreset,
    dateBasis,
    customFrom,
    customTo,
    vehicleTypeFilter,
    corridorFilter,
  ]);

  const hasActiveFilters = activeChips.length > 0;

  const resetFilters = useCallback(() => {
    setStageFilter('ALL');
    setOutcomeFilter('ALL');
    setReasonFilter('ALL');
    setVehicleAssignFilter('ALL');
    setDateBasis('pickup');
    setDatePreset('ALL_TIME');
    setCustomFrom('');
    setCustomTo('');
    setVehicleTypeFilter('ALL');
    setCorridorFilter('ALL');
    setSearchInput('');
    setPage(1);
  }, []);

  const exportFilteredCsv = () => {
    const headers = [
      'Enquiry / Booking ID',
      'Internal Enquiry ID',
      'Customer Name',
      'Customer Mobile',
      'Pickup Location',
      'Drop Location',
      'Route Corridor',
      'Requested Vehicle',
      'Assigned Vehicle Number',
      'Assigned Driver',
      'Material',
      'Quantity',
      'Quantity Unit',
      'Weight',
      'Weight Unit',
      'Pickup Date',
      'Pickup Time',
      'Status',
      'Price Status',
      'Estimated Price Min',
      'Estimated Price Max',
      'Final Quoted Price',
      'Booking Number',
      'Stage / Outcome',
      'Conversion Outcome',
      'Reason / Remarks',
      'Created At',
      'Updated At',
    ];
    const bodyRows = filteredRows.map((row) => {
      const cls = classifyRow(row);
      const meta = stageOutcomeFor(row, cls);
      const outcomeLabel =
        cls.outcomeKey === 'CONVERTED'
          ? 'Converted to Booking'
          : cls.outcomeKey === 'LOST'
            ? 'Not Converted'
            : 'Open / Pending Conversion';
      return [
        rowRef(row),
        row.enquiry_id ?? '',
        row.customer_name ?? '',
        row.customer_mobile ?? '',
        row.pickup_location ?? '',
        row.drop_location ?? '',
        corridorKey(row),
        row.requested_vehicle_name ?? '',
        row.assigned_vehicle_number ?? '',
        row.assigned_driver_name ?? '',
        row.material ?? '',
        row.quantity ?? '',
        row.quantity_unit ?? '',
        row.weight ?? '',
        row.weight_unit ?? '',
        row.pickup_date ?? '',
        row.pickup_time ?? '',
        row.status ?? '',
        row.price_status ?? '',
        row.estimated_price_min ?? '',
        row.estimated_price_max ?? '',
        row.final_quoted_price ?? '',
        row.booking_number ?? '',
        meta.label,
        outcomeLabel,
        extractReason(row),
        row.created_at ?? '',
        row.updated_at ?? '',
      ];
    });
    const csv = [headers, ...bodyRows]
      .map((cells) => cells.map(csvCell).join(','))
      .join('\r\n');
    const blob = new Blob([`\uFEFF${csv}`], {
      type: 'text/csv;charset=utf-8;',
    });
    const url = URL.createObjectURL(blob);
    const now = new Date();
    const stamp = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(
      2,
      '0'
    )}${String(now.getDate()).padStart(2, '0')}_${String(
      now.getHours()
    ).padStart(2, '0')}${String(now.getMinutes()).padStart(2, '0')}`;
    const link = document.createElement('a');
    link.href = url;
    link.download = `enquiries_filtered_${stamp}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(url), 0);
  };

  const openRow = useCallback(
    (row) => {
      navigate(giveRatePath(row));
    },
    [navigate]
  );
  const closeInspect = useCallback(() => setInspectRow(null), []);
  const openGiveRateFromDrawer = useCallback(
    (row) => {
      setInspectRow(null);
      navigate(giveRatePath(row));
    },
    [navigate]
  );

  const initialLoading = loading && rows.length === 0;

  return (
    <AdminShell
      navItems={DEFAULT_NAV_ITEMS}
      activeKey="enquiries"
      onNav={() => {}}
      fullBleed
    >
      <div className="min-h-full w-full bg-[#EEF2F6] pb-10">
        {/* ── Command header strip ────────────────────────────────────── */}
        <header className="relative w-full border-b-[3px] border-[#D4AF37] bg-gradient-to-r from-[#0B1F3A] to-[#132E52] px-3 py-3.5 sm:px-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-2.5">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-white/10 text-[#E8C768]">
                <Inbox className="h-5 w-5" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <h1 className="truncate text-[19px] font-extrabold leading-none tracking-[0.045em] text-white sm:text-[23px]">
                  ENQUIRY COMMAND CENTER
                </h1>
                <p className="mt-1 truncate text-[11px] text-blue-100/70">
                  Live enquiry pipeline — demand, quotes, confirmations, vehicle
                  hire &amp; conversion.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold ${
                  connected
                    ? 'border-emerald-400/40 bg-emerald-400/10 text-emerald-200'
                    : 'border-white/15 bg-white/5 text-white/70'
                }`}
                title={
                  connected
                    ? 'Real-time updates connected'
                    : 'Live updates: waiting for socket connection'
                }
              >
                <span
                  aria-hidden="true"
                  className={`h-1.5 w-1.5 rounded-full ${
                    connected ? 'animate-pulse bg-emerald-400' : 'bg-white/50'
                  }`}
                />
                Live
              </span>
              <span
                className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/10 px-2.5 py-1 text-[11px] font-semibold tabular-nums text-white"
                title={
                  dataUnavailable
                    ? 'Enquiry rows unavailable — conversion rate is not shown as zero. Stats API aggregate total is shown in the funnel strip.'
                    : 'Conversion Rate = converted / total × 100 across all loaded enquiries'
                }
              >
                Converted: {dataUnavailable ? '—' : formatPercent(analytics.conversionRate)}
              </span>
              <button
                type="button"
                onClick={() => navigate('/admin/enquiries/new')}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#D9A441] px-3 py-1.5 text-[12px] font-bold text-[#0B1F3A] shadow-[0_4px_14px_rgba(0,0,0,0.25)] transition-colors hover:bg-[#E6B653] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#F3D98B]"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                Create Inquiry
              </button>
            </div>
          </div>
        </header>

        <div className="space-y-3 px-3 pt-3 sm:px-4 lg:px-5">
          {shownError && (
            <div
              role="alert"
              aria-live="assertive"
              className={`flex flex-wrap items-start justify-between gap-2 rounded-xl border px-3 py-2.5 text-[11.5px] ${
                rateLimited !== null
                  ? 'border-amber-200 bg-amber-50 text-amber-900'
                  : 'border-red-200 bg-red-50 text-red-700'
              }`}
            >
              <span className="flex min-w-[220px] flex-1 items-start gap-2">
                <AlertCircle
                  className="mt-0.5 h-4 w-4 shrink-0"
                  aria-hidden="true"
                />
                <span className="min-w-0">
                  <span className="block font-bold">
                    {rateLimited !== null
                      ? 'Rate limited — enquiries not refreshed'
                      : dataUnavailable
                        ? 'Failed to load enquiries'
                        : 'Refresh failed — showing last loaded rows'}
                  </span>
                  <span className="mt-0.5 block font-medium">
                    {shownError}
                  </span>
                  {dataUnavailable && (
                    <span className="mt-1 block text-[10.5px] leading-relaxed opacity-90">
                      Enquiry rows could not be loaded, so KPI cards, funnel,
                      insights, stage board and table are marked unavailable
                      (—) — they are not genuine zero. Use Retry to reload the
                      list.
                      {statsHasAll
                        ? ` Stats API (/admin/enquiries/stats) is separately reachable and reports ${statsAllNumber.toLocaleString('en-IN')} total enquiries (aggregate only — not row data).`
                        : ' Stats API totals are also unavailable.'}
                    </span>
                  )}
                </span>
              </span>
              <button
                type="button"
                onClick={() => load({ manual: true })}
                disabled={refreshing}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-current/20 bg-white/70 px-2.5 py-1 text-[11px] font-semibold text-inherit transition-colors hover:bg-white disabled:cursor-wait disabled:opacity-70"
              >
                <RefreshCw
                  className={`h-3 w-3 ${refreshing ? 'animate-spin' : ''}`}
                  aria-hidden="true"
                />
                {refreshing ? 'Retrying…' : dataUnavailable ? 'Retry' : 'Refresh'}
              </button>
            </div>
          )}

          {/* ── KPI tracker cards ─────────────────────────────────────── */}
          <section aria-label="Enquiry operational trackers">
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-7">
              {cards.map((card) => (
                <KpiCard
                  key={card.key}
                  card={card}
                  loading={initialLoading}
                  unavailable={dataUnavailable}
                  active={
                    card.key === 'TOTAL'
                      ? stageFilter === 'ALL'
                      : stageFilter === card.key
                  }
                  onClick={() => handleCardClick(card.key)}
                />
              ))}
            </div>
          </section>

          {/* ── Funnel bar + reconciliation ──────────────────────────── */}
          <FunnelCard
            segments={funnelSegments}
            total={analytics.total}
            rawStatusRows={analytics.rawStatusRows}
            stats={stats}
            statsError={statsError}
            loadedTotal={rows.length}
            loading={initialLoading}
            unavailable={dataUnavailable}
          />

          {/* ── Conversion & reason insights ─────────────────────────── */}
          <InsightsPanel
            total={analytics.total}
            converted={analytics.converted}
            pending={analytics.pending}
            notConverted={analytics.notConverted}
            conversionRate={analytics.conversionRate}
            dropOffRate={analytics.dropOffRate}
            reasonBreakdown={analytics.reasonBreakdown}
            hasReasonValue={analytics.hasReasonValue}
            loading={initialLoading}
            unavailable={dataUnavailable}
          />

          {/* ── Filter command bar ────────────────────────────────────── */}
          <section
            aria-label="Enquiry filters"
            className="space-y-2 rounded-xl border border-slate-200/90 bg-white p-2.5 shadow-[0_1px_2px_rgba(15,43,85,0.04)]"
          >
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative min-w-[220px] flex-1">
                <Search
                  className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  placeholder="Search Enquiry ID, Customer Name, Mobile, Pickup, Drop, Vehicle, Load / Material…"
                  aria-label="Search enquiries"
                  className="h-8 w-full rounded-lg border border-slate-200 bg-slate-50/70 pl-8 pr-8 text-[11.5px] text-slate-700 outline-none transition placeholder:text-slate-400 focus:border-[#15345B] focus:bg-white focus:ring-2 focus:ring-[#15345B]/10"
                />
                {searchInput && (
                  <button
                    type="button"
                    onClick={() => setSearchInput('')}
                    aria-label="Clear search"
                    className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-slate-400 transition-colors hover:bg-slate-200/70 hover:text-slate-600"
                  >
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                )}
              </div>
              <button
                type="button"
                onClick={() => load({ manual: true })}
                className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-[11px] font-semibold text-slate-700 shadow-[0_1px_2px_rgba(15,43,85,0.04)] transition-colors hover:bg-slate-50"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`}
                  aria-hidden="true"
                />
                Refresh
              </button>
              <button
                type="button"
                onClick={exportFilteredCsv}
                disabled={filteredRows.length === 0 || dataUnavailable}
                title={
                  dataUnavailable
                    ? 'Unavailable — enquiry rows could not be loaded'
                    : 'Download CSV of all currently filtered enquiries (client-side)'
                }
                className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-[11px] font-semibold text-slate-700 shadow-[0_1px_2px_rgba(15,43,85,0.04)] transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                Export Filtered CSV
              </button>
              <button
                type="button"
                onClick={resetFilters}
                disabled={!hasActiveFilters}
                className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-[11px] font-semibold text-slate-600 shadow-[0_1px_2px_rgba(15,43,85,0.04)] transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                Reset Filters
              </button>
            </div>

            <div
              className="flex items-center gap-1.5 overflow-x-auto pb-0.5"
              role="group"
              aria-label="Stage quick filters"
            >
              <Filter
                className="h-3.5 w-3.5 shrink-0 text-slate-400"
                aria-hidden="true"
              />
              {STAGE_PILLS.filter(
                (pill) => !pill.onlyIfOther || analytics.stageCounts.OTHER > 0
              ).map((pill) => {
                const active = stageFilter === pill.key;
                const count = stagePillCounts[pill.key] ?? 0;
                return (
                  <button
                    key={pill.key}
                    type="button"
                    onClick={() => setStageFilter(pill.key)}
                    aria-pressed={active}
                    title={
                      pill.key === 'RATE_GIVEN'
                        ? 'Operational: QUOTE_READY + AWAITING_CUSTOMER_ACCEPTANCE'
                        : pill.key === 'WAITING_VEHICLE_HIRE'
                          ? 'Operational stage: accepted/confirmed with vehicle or driver pending'
                          : pill.key === 'OTHER'
                            ? 'Exact statuses shown in the Other / Historical breakdown'
                            : undefined
                    }
                    className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg px-2 py-1 text-[10.5px] font-semibold transition-colors ${
                      active
                        ? 'text-white'
                        : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                    }`}
                    style={active ? { backgroundColor: NAVY } : undefined}
                  >
                    {pill.dot && (
                      <span
                        aria-hidden="true"
                        className="h-1.5 w-1.5 rounded-full"
                        style={{
                          backgroundColor: active ? '#ffffff' : pill.dot,
                        }}
                      />
                    )}
                    {pill.label}
                    <span
                      className={`tabular-nums ${
                        active ? 'text-white/70' : 'text-slate-400'
                      }`}
                    >
                      {initialLoading
                        ? '…'
                        : dataUnavailable
                          ? '—'
                          : count.toLocaleString('en-IN')}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1.2fr)_minmax(0,1.25fr)]">
              <label className="block min-w-0">
                <span className="mb-0.5 block text-[9.5px] font-bold uppercase tracking-[0.06em] text-slate-400">
                  Conversion Outcome
                </span>
                <select
                  value={outcomeFilter}
                  onChange={(e) => setOutcomeFilter(e.target.value)}
                  className={`${SELECT_CLASS} w-full`}
                >
                  {OUTCOME_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block min-w-0">
                <span className="mb-0.5 block truncate text-[9.5px] font-bold uppercase tracking-[0.06em] text-slate-400">
                  Why Not Converted / Reason
                </span>
                <select
                  value={reasonFilter}
                  onChange={(e) => setReasonFilter(e.target.value)}
                  className={`${SELECT_CLASS} w-full`}
                  title={
                    reasonOptions.length === 0
                      ? 'List API returns no reason field — values are not fabricated.'
                      : 'Values come from real reason/remarks fields on loaded rows.'
                  }
                >
                  {reasonOptions.length === 0 ? (
                    <option value="ALL">
                      Not recorded (no reason field in API)
                    </option>
                  ) : (
                    <>
                      <option value="ALL">All Reasons</option>
                      {reasonChoices.map((reasonValue) => (
                        <option key={reasonValue} value={reasonValue}>
                          {reasonValue}
                        </option>
                      ))}
                      <option value="__NOT_RECORDED__">
                        Not recorded (blank reason)
                      </option>
                    </>
                  )}
                </select>
              </label>

              <label className="block min-w-0">
                <span className="mb-0.5 block text-[9.5px] font-bold uppercase tracking-[0.06em] text-slate-400">
                  Vehicle Assignment
                </span>
                <select
                  value={vehicleAssignFilter}
                  onChange={(e) => setVehicleAssignFilter(e.target.value)}
                  className={`${SELECT_CLASS} w-full`}
                >
                  {VEHICLE_FILTER_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block min-w-0">
                <span className="mb-0.5 block text-[9.5px] font-bold uppercase tracking-[0.06em] text-slate-400">
                  Vehicle Type
                </span>
                <select
                  value={vehicleTypeFilter}
                  onChange={(e) => setVehicleTypeFilter(e.target.value)}
                  className={`${SELECT_CLASS} w-full`}
                  title="Vehicle types loaded from requested_vehicle_name in current rows"
                >
                  <option value="ALL">All Vehicle Types</option>
                  {vehicleTypeChoices.map((v) => (
                    <option key={v} value={v}>
                      {v}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block min-w-0">
                <span className="mb-0.5 block text-[9.5px] font-bold uppercase tracking-[0.06em] text-slate-400">
                  Route Corridor
                </span>
                <select
                  value={corridorFilter}
                  onChange={(e) => setCorridorFilter(e.target.value)}
                  className={`${SELECT_CLASS} w-full`}
                  title="Pickup → Drop corridors loaded from current rows"
                >
                  <option value="ALL">All Route Corridors</option>
                  {corridorChoices.map((corridor) => (
                    <option key={corridor} value={corridor}>
                      {corridor}
                    </option>
                  ))}
                </select>
              </label>

              <div className="min-w-0">
                <span className="mb-0.5 flex items-center gap-1 text-[9.5px] font-bold uppercase tracking-[0.06em] text-slate-400">
                  <CalendarDays className="h-2.5 w-2.5" aria-hidden="true" />
                  Enquiry / Pickup Date
                </span>
                <div className="flex gap-1.5">
                  <select
                    value={dateBasis}
                    onChange={(e) => setDateBasis(e.target.value)}
                    aria-label="Date field"
                    className={`${SELECT_CLASS} w-[84px] shrink-0 px-1.5 text-[10.5px]`}
                  >
                    <option value="pickup">Pickup</option>
                    <option value="created">Enquiry</option>
                  </select>
                  <select
                    value={datePreset}
                    onChange={(e) => setDatePreset(e.target.value)}
                    aria-label="Date range preset"
                    className={`${SELECT_CLASS} min-w-0 flex-1`}
                  >
                    {DATE_PRESETS.map((preset) => (
                      <option key={preset.value} value={preset.value}>
                        {preset.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {datePreset === 'CUSTOM' && (
                <div className="flex flex-wrap items-end gap-2 sm:col-span-2 lg:col-span-3 xl:col-span-6">
                  <label className="block">
                    <span className="mb-0.5 block text-[9.5px] font-bold uppercase tracking-[0.06em] text-slate-400">
                      From
                    </span>
                    <input
                      type="date"
                      value={customFrom}
                      onChange={(e) => setCustomFrom(e.target.value)}
                      className={DATE_INPUT_CLASS}
                      aria-label="From date"
                    />
                  </label>
                  <label className="block">
                    <span className="mb-0.5 block text-[9.5px] font-bold uppercase tracking-[0.06em] text-slate-400">
                      To
                    </span>
                    <input
                      type="date"
                      value={customTo}
                      onChange={(e) => setCustomTo(e.target.value)}
                      className={DATE_INPUT_CLASS}
                      aria-label="To date"
                    />
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setCustomFrom('');
                      setCustomTo('');
                    }}
                    className="h-8 rounded-lg border border-slate-200 bg-white px-2.5 text-[10.5px] font-semibold text-slate-600 transition-colors hover:bg-slate-50"
                  >
                    Clear dates
                  </button>
                  <span className="pb-1 text-[9.5px] text-slate-400">
                    Date key:{' '}
                    {dateBasis === 'created' ? 'created_at' : 'pickup_date'}.
                    Rows with no date are excluded when a range is set.
                  </span>
                </div>
              )}
            </div>
          </section>

          {/* ── Active filter summary + view toggle ───────────────────── */}
          <div className="flex flex-wrap items-center justify-between gap-2 px-0.5">
            <div className="min-w-0 flex-1 space-y-1">
              <p className="text-[11px] font-semibold tabular-nums text-slate-600">
                {initialLoading ? (
                  'Loading enquiries…'
                ) : dataUnavailable ? (
                  <>
                    Enquiry rows unavailable — counts, conversion rate and queue
                    metrics are not shown as genuine zero.
                    {statsHasAll ? (
                      <>
                        {' '}
                        Stats API aggregate total:{' '}
                        <span className="font-bold text-slate-800">
                          {statsAllNumber.toLocaleString('en-IN')}
                        </span>
                        .
                      </>
                    ) : (
                      ' Stats API total is also unavailable.'
                    )}
                  </>
                ) : (
                  <>
                    Showing{' '}
                    <span className="font-bold text-slate-800">
                      {filteredRows.length.toLocaleString('en-IN')}
                    </span>{' '}
                    of{' '}
                    <span className="font-bold text-slate-800">
                      {rows.length.toLocaleString('en-IN')}
                    </span>{' '}
                    enquiries
                    <span className="mx-1.5 text-slate-300">•</span>
                    <span className="font-bold" style={{ color: '#047857' }}>
                      {filteredSummary.converted.toLocaleString('en-IN')}
                    </span>{' '}
                    converted ({formatPercent(filteredSummary.conversionRate)})
                    <span className="mx-1.5 text-slate-300">•</span>
                    <span className="font-bold" style={{ color: '#4338CA' }}>
                      {filteredSummary.waitingVH.toLocaleString('en-IN')}
                    </span>{' '}
                    waiting for vehicle hire
                  </>
                )}
              </p>
              {activeChips.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[9.5px] font-bold uppercase tracking-[0.06em] text-slate-400">
                    Active filters
                  </span>
                  {activeChips.map((chip) => (
                    <button
                      key={chip.key}
                      type="button"
                      onClick={chip.clear}
                      title={`Remove ${chip.label}`}
                      className="inline-flex max-w-[280px] items-center gap-1 rounded-full border border-[#15345B]/20 bg-white px-2 py-0.5 text-[10px] font-semibold text-slate-600 shadow-[0_1px_1px_rgba(15,43,85,0.03)] transition-colors hover:border-[#15345B]/40 hover:text-[#0F2744]"
                    >
                      <span className="truncate">{chip.label}</span>
                      <X className="h-2.5 w-2.5 shrink-0" aria-hidden="true" />
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="flex shrink-0 flex-wrap items-center gap-2">
              {lastUpdated && (
                <span className="hidden text-[9.5px] tabular-nums text-slate-400 xl:inline">
                  Updated{' '}
                  {lastUpdated.toLocaleTimeString('en-IN', {
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </span>
              )}
              <div
                role="group"
                aria-label="View mode"
                className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5 shadow-[0_1px_2px_rgba(15,43,85,0.04)]"
              >
                <button
                  type="button"
                  onClick={() => setView('table')}
                  aria-pressed={view === 'table'}
                  className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-[10.5px] font-bold transition-colors ${
                    view === 'table'
                      ? 'bg-[#0F2744] text-white'
                      : 'text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  <Table2 className="h-3.5 w-3.5" aria-hidden="true" />
                  Table
                </button>
                <button
                  type="button"
                  onClick={() => setView('board')}
                  aria-pressed={view === 'board'}
                  className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-[10.5px] font-bold transition-colors ${
                    view === 'board'
                      ? 'bg-[#0F2744] text-white'
                      : 'text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  <LayoutGrid className="h-3.5 w-3.5" aria-hidden="true" />
                  Stage Board
                </button>
              </div>
            </div>
          </div>

          {/* ── Table / Stage Board over the same filtered dataset ────── */}
          {view === 'table' ? (
            <div className="overflow-hidden rounded-xl border border-slate-200/90 bg-white shadow-[0_1px_2px_rgba(15,43,85,0.04)]">
              <div className="w-full overflow-x-auto">
                <table className="w-full min-w-[1320px] border-collapse text-left text-[12px]">
                  <thead>
                    <tr>
                      {[
                        'Enquiry ID',
                        'Customer',
                        'Route',
                        'Vehicle / Load',
                        'Pickup',
                        'Status',
                        'Stage / Outcome',
                        'Quote (Est. / Final)',
                        'Reason / Remarks',
                        '',
                      ].map((label, idx) => (
                        <th
                          key={label || `action-${idx}`}
                          scope="col"
                          className={`sticky top-0 z-10 whitespace-nowrap bg-[#0F2744] px-3 py-2 text-[9.5px] font-bold uppercase tracking-[0.06em] text-white/90 ${
                            idx === 7 || idx === 9 ? 'text-right' : 'text-left'
                          }`}
                        >
                          {label || <span className="sr-only">Actions</span>}
                        </th>
                      ))}
                    </tr>
                  </thead>

                  {initialLoading ? (
                    <TableSkeleton rows={8} cols={10} />
                  ) : (
                    <tbody>
                      {pagedRows.length === 0 ? (
                        <tr>
                          <td colSpan={10} className="px-4 py-12 text-center">
                            {dataUnavailable ? (
                              <div
                                role="status"
                                className="flex flex-col items-center gap-1.5"
                              >
                                <AlertCircle
                                  className="h-6 w-6 text-red-500"
                                  aria-hidden="true"
                                />
                                <p className="text-[12.5px] font-semibold text-red-800">
                                  Enquiries unavailable — the list request failed
                                </p>
                                <p className="max-w-[520px] text-[11px] leading-relaxed text-red-700/80">
                                  This is not an empty enquiry pipeline. No rows
                                  are shown because GET /admin/enquiries could
                                  not be loaded. Use Retry to fetch them again.
                                </p>
                                <button
                                  type="button"
                                  onClick={() => load({ manual: true })}
                                  disabled={refreshing}
                                  className="mt-1 inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-white px-2.5 py-1 text-[10.5px] font-semibold text-red-700 transition-colors hover:bg-red-50 disabled:cursor-wait disabled:opacity-70"
                                >
                                  <RefreshCw
                                    className={`h-3 w-3 ${refreshing ? 'animate-spin' : ''}`}
                                    aria-hidden="true"
                                  />
                                  {refreshing ? 'Retrying…' : 'Retry'}
                                </button>
                              </div>
                            ) : (
                              <div className="flex flex-col items-center gap-1.5">
                                <Inbox
                                  className="h-6 w-6 text-slate-300"
                                  aria-hidden="true"
                                />
                                <p className="text-[12.5px] font-semibold text-slate-600">
                                  {rows.length === 0
                                    ? 'No enquiries available.'
                                    : 'No enquiries match the current filters.'}
                                </p>
                                <p className="text-[11px] text-slate-400">
                                  {rows.length === 0
                                    ? 'Try Refresh to load enquiries.'
                                    : 'Try clearing or widening your search and filters.'}
                                </p>
                                {hasActiveFilters && (
                                  <button
                                    type="button"
                                    onClick={resetFilters}
                                    className="mt-1 inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[10.5px] font-semibold text-slate-600 transition-colors hover:bg-slate-50"
                                  >
                                    <RotateCcw
                                      className="h-3 w-3"
                                      aria-hidden="true"
                                    />
                                    Reset Filters
                                  </button>
                                )}
                              </div>
                            )}
                          </td>
                        </tr>
                      ) : (
                        pagedRows.map((r, idx) => {
                          const cls = classifyRow(r);
                          const meta = stageOutcomeFor(r, cls);
                          const reason = extractReason(r);
                          const estimated = formatFareRange(
                            r.estimated_price_min,
                            r.estimated_price_max
                          );
                          const finalQuote = formatINR(r.final_quoted_price);
                          return (
                            <tr
                              key={r.enquiry_id ?? r.reference_code ?? idx}
                              onClick={() => openRow(r)}
                              title="Open Give Rate"
                              className="cursor-pointer border-b border-slate-100 transition-colors last:border-0 odd:bg-white even:bg-[#F8FAFC] hover:bg-blue-50/70"
                            >
                              <td className="whitespace-nowrap px-3 py-2">
                                <span
                                  className="inline-flex items-center rounded-md bg-[#0B1F3A] px-2 py-0.5 font-mono text-[10.5px] font-bold tracking-tight text-white"
                                  title={`Unified Enquiry / Booking ID: ${rowRef(r)}`}
                                >
                                  {rowRef(r)}
                                </span>
                                {asText(r.booking_number) &&
                                  asText(r.booking_number) !== rowRef(r) && (
                                    <p
                                      className="mt-0.5 font-mono text-[9px] text-emerald-700"
                                      title="Confirmed booking number"
                                    >
                                      Booking {r.booking_number}
                                    </p>
                                  )}
                              </td>

                              <td className="px-3 py-2">
                                <p
                                  className="max-w-[150px] truncate text-[11.5px] font-semibold text-slate-800"
                                  title={asText(r.customer_name)}
                                >
                                  {dash(r.customer_name)}
                                </p>
                                <p className="mt-0.5 flex items-center gap-1 text-[10px] tabular-nums text-slate-400">
                                  <Phone
                                    className="h-2.5 w-2.5 shrink-0"
                                    aria-hidden="true"
                                  />
                                  {dash(r.customer_mobile)}
                                </p>
                              </td>

                              <td className="px-3 py-2">
                                <RouteLines row={r} compact />
                              </td>

                              <td className="px-3 py-2">
                                <VehicleLoadCell row={r} />
                              </td>

                              <td className="whitespace-nowrap px-3 py-2">
                                <p className="text-[11.5px] font-medium text-slate-800">
                                  {formatShortDate(r.pickup_date) || '—'}
                                </p>
                                <p className="mt-0.5 text-[10px] text-slate-400">
                                  {formatTime12(r.pickup_time) || '—'}
                                </p>
                              </td>

                              <td className="px-3 py-2">
                                <StatusPill status={r.status} />
                              </td>

                              <td className="px-3 py-2">
                                <StagePill meta={meta} />
                                <p
                                  className="mt-1 max-w-[165px] truncate text-[9.5px] text-slate-400"
                                  title={meta.sub}
                                >
                                  {meta.sub}
                                </p>
                              </td>

                              <td className="whitespace-nowrap px-3 py-2 text-right">
                                <p
                                  className="text-[10.5px] tabular-nums text-slate-500"
                                  title="Estimated price range"
                                >
                                  {estimated || '—'}
                                </p>
                                <p
                                  className={`mt-0.5 text-[11.5px] font-bold tabular-nums ${
                                    finalQuote ? '' : 'text-slate-300'
                                  }`}
                                  style={
                                    finalQuote ? { color: NAVY } : undefined
                                  }
                                  title="Final quoted price"
                                >
                                  {finalQuote || '—'}
                                </p>
                                {asText(r.price_status) && (
                                  <p className="mt-0.5 text-[8.5px] font-semibold uppercase tracking-[0.05em] text-slate-400">
                                    {String(r.price_status).replace(/_/g, ' ')}
                                  </p>
                                )}
                              </td>

                              <td className="px-3 py-2">
                                {reason ? (
                                  <p
                                    className="max-w-[150px] truncate text-[10.5px] text-slate-600"
                                    title={reason}
                                  >
                                    {reason}
                                  </p>
                                ) : (
                                  <span
                                    className="text-slate-300"
                                    title="Not recorded (no reason field in API)"
                                  >
                                    —
                                  </span>
                                )}
                              </td>

                              <td className="whitespace-nowrap px-3 py-2 text-right">
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setInspectRow(r);
                                  }}
                                  title="Inspect enquiry (read-only)"
                                  className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-1.5 py-1 text-[9.5px] font-semibold text-slate-600 transition-colors hover:border-[#15345B] hover:text-[#0F2744] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#15345B]/30"
                                >
                                  <Eye
                                    className="h-3 w-3"
                                    aria-hidden="true"
                                  />
                                  Action
                                </button>
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  )}
                </table>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 px-3 py-2 text-[10.5px] tabular-nums text-slate-500">
                <span>
                  {dataUnavailable
                    ? 'Enquiry rows unavailable — not showing 0 loaded enquiries as genuine'
                    : filteredRows.length === 0
                      ? `Showing 0 of ${rows.length.toLocaleString('en-IN')} loaded enquiries`
                      : `Showing ${
                          (currentPage - 1) * PAGE_SIZE + 1
                        }–${Math.min(
                          currentPage * PAGE_SIZE,
                          filteredRows.length
                        )} of ${filteredRows.length.toLocaleString(
                          'en-IN'
                        )} filtered (${rows.length.toLocaleString(
                          'en-IN'
                        )} total loaded)`}
                </span>
                {totalPages > 1 && (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={currentPage <= 1}
                      onClick={() => setPage((p) => Math.max(1, p - 1))}
                      className="rounded-md border border-slate-200 bg-white px-2 py-1 font-semibold text-slate-600 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      Previous
                    </button>
                    <span>
                      Page {currentPage} / {totalPages}
                    </span>
                    <button
                      type="button"
                      disabled={currentPage >= totalPages}
                      onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                      className="rounded-md border border-slate-200 bg-white px-2 py-1 font-semibold text-slate-600 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      Next
                    </button>
                  </div>
                )}
              </div>
            </div>
          ) : (
            <StageBoard
              rows={filteredRows}
              loading={initialLoading}
              unavailable={dataUnavailable}
              onRowClick={openRow}
              onInspect={setInspectRow}
            />
          )}
        </div>
      </div>

      <InspectDrawer
        row={inspectRow}
        onClose={closeInspect}
        onOpenGiveRate={openGiveRateFromDrawer}
      />
    </AdminShell>
  );
}
