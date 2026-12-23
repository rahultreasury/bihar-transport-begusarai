/**
 * VehicleHireWorkspace.jsx
 * ---------------------------------------------------------------------------
 * THE UNIVERSAL VEHICLE HIRE WORKSPACE — the screen itself, with no page frame.
 *
 *   ORDER CONFIRMED → WAITING FOR VEHICLE → [ Hire Vehicle ] → VEHICLE HIRED
 *
 * THIS IS THE ONE IMPLEMENTATION
 *   There is no Contract Hire page and no Commission Hire page. "Billing To"
 *   decides which commercial model a hire is, and the Business Model is DERIVED
 *   from it and shown read-only. Two pages would be two implementations of the
 *   same arithmetic drifting apart.
 *
 * WHY IT HAS NO `AdminShell`
 *   The workspace is rendered by TWO hosts, and each already supplies the console
 *   frame:
 *     • `pages/AdminVehicleHire.jsx`  → the standalone route at
 *       /admin/trips/:tripId/vehicle-hire
 *     • `VehicleWorkspace.jsx`       → the `vehicle` stage of the Trip process,
 *       i.e. /admin/trips/:tripId/vehicle, inside `TripProcessShell`
 *   Drawing a shell here would nest a second sidebar inside the process page.
 *   So the frame belongs to the host and the workspace renders only its own work.
 *
 * `embedded` tells this component which host it is in, for exactly one thing:
 * whether to repeat a page header the host has already drawn.
 *
 * EVERYTHING ELSE IS UNCHANGED FROM THE ORIGINAL PAGE
 *   Same state hooks, same validation, same server-calculated money, same three
 *   separate figures (gross / commission / net), same challan, same endpoints.
 *   Only the chrome moved.
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams, Link } from 'react-router-dom';
import {
  Truck,
  FileText,
  ShieldAlert,
  CheckCircle2,
  AlertTriangle,
  Download,
  Share2,
  ArrowLeft,
  ArrowRight,
  CalendarDays,
  MapPin,
  Percent,
  Building2,
  Check,
  Sparkles,
  StickyNote,
  Receipt,
  Lock,
  Pencil,
  RefreshCw,
  X,
} from 'lucide-react';

import {
  PageHeader,
  Button,
  StatusBadge,
  FormField,
  SectionCard,
  ErrorState,
  BlankState,
  DetailRow,
  IconTile,
} from '../../ui';
import { vehicleHireAPI } from '../../../../services/vehicleHireAPI';
import { broadcastDataChange } from '../../../../hooks/useCrossPageSync';
import {
  SegmentedControl,
  SearchableSelect,
  InfoRow,
  MoneyLine,
  docStatus,
  inr,
  amount,
  fmtDate,
  humanize,
} from './vehicleHireComponents/VehicleHireComponents';
import HireEntityCombobox from '../../fleet/HireEntityCombobox';
import VehicleDetailDrawer from '../../fleet/VehicleDetailDrawer';
import DriverDetailDrawer from '../../fleet/DriverDetailDrawer';
import {
  driverReadiness,
  formatPlate,
  readinessMeta,
  vehicleReadiness,
} from '../../fleet/fleetUtils';
import QuotationEditor from '../../enquiries/QuotationEditor';
import {
  buildTripPath,
  buildVehicleHirePath,
  normalizeTripId,
} from '../../enquiries/hireHandoff';

const asArray = (value) => (Array.isArray(value) ? value : []);

const toPositiveInt = (value) => {
  if (value === null || value === undefined || value === '') return null;
  const n = Number(value);
  return Number.isSafeInteger(n) && n > 0 ? n : null;
};

const upsertOption = (list, option, key = 'id') => {
  const rows = asArray(list);
  if (!option) return rows;
  const optionId = option?.[key] ?? option?.id;
  if (optionId == null) return rows;
  const index = rows.findIndex(
    (row) => String(row?.[key] ?? row?.id) === String(optionId)
  );
  if (index === -1) return [...rows, option];
  const next = rows.slice();
  next[index] = { ...next[index], ...option };
  return next;
};

/** True when a cascade-filled field may be replaced because no manual choice exists. */
const canAutoFill = (value, autoFilled) => !value || autoFilled;

/** Build the rich vehicle option shape the comboboxes expect from getVehicle detail. */
const vehicleOptionFromDetail = (detail, fallbackId = null) => {
  const vehicle = detail?.vehicle || {};
  const id = vehicle.vehicle_id ?? fallbackId ?? null;
  return {
    ...vehicle,
    id,
    vehicle_id: id,
    documents: detail?.documents ?? vehicle.documents ?? null,
    document_matrix: detail?.document_matrix ?? vehicle.document_matrix ?? null,
    readiness: detail?.readiness ?? vehicle.readiness ?? null,
    readiness_state: detail?.readiness_state ?? detail?.readiness?.state ?? vehicle.readiness_state ?? null,
    readiness_label: detail?.readiness_label ?? detail?.readiness?.state_label ?? vehicle.readiness_label ?? null,
    readiness_reasons: detail?.readiness_reasons ?? detail?.readiness?.readiness_reasons ?? [],
    vendor: detail?.vendor ?? vehicle.vendor ?? null,
    driver: detail?.driver ?? detail?.assigned_driver ?? vehicle.driver ?? null,
    assigned_driver: detail?.assigned_driver ?? detail?.driver ?? vehicle.assigned_driver ?? null,
    active_trip: detail?.active_trip ?? vehicle.active_trip ?? null,
  };
};

/** Build the rich driver option shape from getDriver detail. */
const driverOptionFromDetail = (detail, fallbackId = null) => {
  const driver = detail?.driver || {};
  const vendor = detail?.vendor || driver.transportOwner || null;
  const currentVehicle = detail?.current_vehicle ?? detail?.vehicle ?? driver.current_vehicle ?? null;
  const id = driver.driver_id ?? fallbackId ?? null;
  return {
    ...driver,
    id,
    driver_id: id,
    label: driver.driver_name || driver.label || '',
    transportOwner: vendor,
    vendor,
    currentVehicle,
    current_vehicle_number: currentVehicle?.vehicle_number ?? driver.current_vehicle_number ?? null,
    readiness: detail?.readiness ?? driver.readiness ?? null,
    readiness_state: detail?.readiness_state ?? detail?.readiness?.state ?? driver.readiness_state ?? null,
    readiness_label: detail?.readiness_label ?? detail?.readiness?.state_label ?? driver.readiness_label ?? null,
    readiness_reasons: detail?.readiness_reasons ?? detail?.readiness?.readiness_reasons ?? [],
    dl: detail?.dl ?? detail?.readiness?.dl ?? driver.dl ?? null,
    active_trip: detail?.active_trip ?? driver.active_trip ?? null,
  };
};

const vendorOptionFromDetail = (vendor, fallbackId = null) => {
  if (!vendor && fallbackId == null) return null;
  const source = vendor || {};
  const id = source.owner_id ?? source.id ?? fallbackId ?? null;
  return { ...source, id, owner_id: id };
};

/* ═══════════════════════════════════════════════════════════════════════════
   VISUAL TOKENS FOR THE HIRE WORKSPACE
   ─────────────────────────────────────────────────────────────────────────
   Isolated to this screen so the shared console primitives keep their own
   defaults everywhere else. Indigo/blue/violet accents use literal hex values
   because the app's Tailwind theme remaps those names onto the navy scale.
   ═══════════════════════════════════════════════════════════════════════════ */

const CARD_SURFACE =
  '!rounded-2xl !border-slate-200/80 !bg-white !shadow-[0_1px_3px_rgba(15,23,42,0.06),0_8px_24px_-12px_rgba(15,23,42,0.08)]';

const PRIMARY_BTN =
  '!bg-gradient-to-r !from-[#4F46E5] !to-[#2563EB] !text-white !shadow-[0_4px_14px_-2px_rgba(79,70,229,0.38)] transition-all duration-150 ease-out enabled:hover:!from-[#4338CA] enabled:hover:!to-[#1D4ED8] enabled:hover:-translate-y-0.5 enabled:hover:!shadow-[0_6px_18px_-3px_rgba(79,70,229,0.45)] active:scale-[0.99] focus-visible:!shadow-[0_0_0_3px_rgba(79,70,229,0.35)] disabled:!shadow-none disabled:hover:translate-y-0';

const HEADER_SAVE_BTN =
  '!bg-[#4F46E5] !text-white !shadow-[0_1px_2px_rgba(15,23,42,0.08)] transition-all duration-150 ease-out enabled:hover:!bg-[#4338CA] enabled:hover:-translate-y-0.5 enabled:hover:!shadow-[0_4px_12px_-2px_rgba(79,70,229,0.35)] active:scale-[0.99] focus-visible:!shadow-[0_0_0_3px_rgba(79,70,229,0.35)] disabled:!shadow-none disabled:hover:translate-y-0';

const SECONDARY_BTN =
  '!border-slate-200 !bg-white !text-slate-600 !shadow-none transition-all duration-150 ease-out hover:!border-slate-300 hover:!bg-slate-50 hover:!text-slate-900 active:scale-[0.99]';

const PRESET_BTN =
  'flex min-h-[40px] items-center justify-center rounded-xl border border-slate-200 bg-white px-3 py-2 text-center text-[11px] font-semibold text-slate-700 shadow-[0_1px_2px_rgba(15,23,42,0.04)] transition-all duration-150 ease-out hover:-translate-y-0.5 hover:border-[#C7D2FE] hover:bg-[#EEF2FF] hover:text-[#4338CA] active:scale-[0.99]';

const inputClass = (hasError, extra = '') => [
  'bt-input bt-input-sm w-full rounded-[10px] border bg-white text-[13px] text-slate-900 transition-all duration-150 ease-out',
  hasError
    ? '!border-rose-400 focus:!border-rose-500 focus:!ring-4 focus:!ring-rose-500/15'
    : '!border-slate-300 hover:!border-slate-400 focus:!border-[#4F46E5] focus:!ring-4 focus:!ring-[#4F46E5]/10',
  extra,
].join(' ');

const TEXTAREA_BASE =
  'bt-input bt-textarea w-full rounded-xl !border !border-slate-300 bg-white text-[13px] leading-relaxed text-slate-900 transition-all duration-150 ease-out hover:!border-slate-400 focus:!border-[#4F46E5] focus:!ring-4 focus:!ring-[#4F46E5]/10';

const DOC_STATUS_STYLES = {
  VALID: {
    label: 'Valid',
    accent: '!border-l-[#10B981]',
    pill: 'border-[#A7F3D0] bg-[#ECFDF5] text-[#047857]',
  },
  EXPIRING_SOON: {
    label: 'Expiring soon',
    accent: '!border-l-[#F59E0B]',
    pill: 'border-[#FDE68A] bg-[#FFFBEB] text-[#B45309]',
  },
  EXPIRED: {
    label: 'Expired',
    accent: '!border-l-[#E11D48]',
    pill: 'border-[#FECDD3] bg-[#FFF1F2] text-[#BE123C]',
  },
  NOT_RECORDED: {
    label: 'Not recorded',
    accent: '!border-l-slate-300',
    pill: 'border-slate-200 bg-slate-50 text-slate-500',
  },
};

function AutoFilledBox({ value, hintLabel = 'Auto-filled', mono = false, emphasize = false }) {
  return (
    <div className="flex h-10 items-center justify-between gap-2 rounded-[10px] border border-dashed border-slate-300 bg-slate-50/90 px-3">
      <span
        className={[
          'min-w-0 truncate text-[13px]',
          emphasize ? 'font-bold text-slate-800' : 'font-medium text-slate-600',
          mono ? 'font-mono tabular-nums' : '',
        ].join(' ')}
      >
        {value ?? '—'}
      </span>
      {hintLabel ? (
        <span className="inline-flex shrink-0 items-center gap-1 rounded-md border border-slate-200 bg-white/80 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-[0.06em] text-slate-400">
          <Lock className="h-2.5 w-2.5" strokeWidth={2.4} aria-hidden="true" />
          {hintLabel}
        </span>
      ) : null}
    </div>
  );
}

function ReadinessStripRow({ kind, label, title, readiness, detail, onEdit }) {
  if (!detail) return null;
  const fallbackState = kind === 'vehicle'
    ? vehicleReadiness(detail.vehicle || detail)
    : driverReadiness(detail.driver || detail);
  const resolved = readiness || detail.readiness || fallbackState || {};
  const state = resolved.state || fallbackState?.state || 'INACTIVE';
  const meta = readinessMeta(state, kind);
  const reasons = asArray(resolved.readiness_reasons ?? detail.readiness_reasons);
  const shown = reasons.slice(0, 5);
  const extra = Math.max(0, reasons.length - shown.length);
  const unusableReason = detail.usable === false
    ? (detail.unusable_reason || `${kind === 'vehicle' ? 'Vehicle' : 'Driver'} is not usable`)
    : '';
  const activeTrip = detail.active_trip || resolved.active_trip || null;
  const tripLink = activeTrip?.trip_id != null ? buildTripPath(activeTrip.trip_id) : null;
  const reasonTone = (tone) => {
    if (tone === 'red') return 'text-rose-700';
    if (tone === 'amber') return 'text-[#92400E]';
    if (tone === 'blue') return 'text-sky-700';
    return 'text-slate-600';
  };

  return (
    <div className="rounded-xl border border-slate-200 bg-white px-3 py-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <span className="text-[10px] font-bold uppercase tracking-[0.1em] text-slate-400">
            {label}
          </span>
          <span
            className="inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2 py-0.5 text-[10px] font-bold"
            style={{ backgroundColor: meta.bg, borderColor: meta.border, color: meta.text }}
          >
            <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: meta.dot }} />
            {resolved.state_label || meta.label}
          </span>
          <span className="truncate text-[12px] font-semibold text-slate-800">{title || '—'}</span>
        </div>
        {typeof onEdit === 'function' ? (
          <button
            type="button"
            onClick={onEdit}
            className="inline-flex h-7 shrink-0 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-[11px] font-semibold text-slate-700 transition-colors hover:border-slate-300 hover:bg-slate-50"
          >
            <Pencil className="h-3 w-3" strokeWidth={2.2} /> Edit / Complete
          </button>
        ) : null}
      </div>

      <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1">
        {unusableReason ? (
          <span className="inline-flex items-start gap-1 text-[11px] font-semibold text-rose-700">
            <ShieldAlert className="mt-0.5 h-3 w-3 shrink-0" strokeWidth={2.2} />
            {unusableReason}
          </span>
        ) : null}
        {shown.map((reason, index) => (
          <span
            key={`${reason?.code || reason?.label || 'reason'}-${index}`}
            className={`inline-flex items-start gap-1 text-[11px] font-medium ${reasonTone(reason?.tone)}`}
          >
            <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" strokeWidth={2.2} />
            {reason?.label || reason?.code || 'Check readiness'}
          </span>
        ))}
        {extra > 0 ? (
          <span className="text-[11px] font-medium text-slate-500">+{extra} more</span>
        ) : null}
        {tripLink ? (
          <Link
            to={tripLink}
            className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#2563EB] hover:underline"
          >
            {activeTrip.trip_number ? `Trip ${activeTrip.trip_number}` : `Trip #${activeTrip.trip_id}`}
            <ArrowRight className="h-3 w-3" />
          </Link>
        ) : null}
        {!unusableReason && shown.length === 0 ? (
          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700">
            <CheckCircle2 className="h-3 w-3 shrink-0" strokeWidth={2.2} />
            {state === 'READY_TO_HIRE' ? 'Ready for Vehicle Hire' : 'No blocking issues reported'}
          </span>
        ) : null}
      </div>
    </div>
  );
}

/* ═══════════════════════════════════════════════════════════════════════════
   THE WORKSPACE
   ─────────────────────────────────────────────────────────────────────────
   ══════════════════════════════════════════════════════════════════════════ */

export default function VehicleHireWorkspace({
  tripId,
  embedded = false,
  editMode = false,
}) {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const canonicalTripId = normalizeTripId(tripId);
  const invalidTripId = canonicalTripId === null;
  const linkVehicleId = toPositiveInt(searchParams?.get?.('vehicleId'));
  const linkDriverId = toPositiveInt(searchParams?.get?.('driverId'));

  /**
   * `editPath` — where "edit this hire" goes from HERE.
   *
   * The same pre-filled form has to be reachable from both hosts. `?edit=1` is
   * what selects it, and the workspace UPDATEs the one existing hire rather than
   * creating a second one. The canonical route is `/vehicle-hire`; the legacy
   * `/vehicle` route redirects here.
   */
  const editPath = buildVehicleHirePath(canonicalTripId, { edit: true });

  // ── Server state ─────────────────────────────────────────────────────────
  const [context, setContext] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);

  // Catalogue is part of the context response; derive it to avoid stale/null state
  const catalogue = context?.catalogue ?? null;

  // ── Form state (the operator's rate INPUTS only) ─────────────────────────
  const [form, setForm] = useState({
    vehicle_id: '',
    vendor_id: '',
    driver_id: '',
    billing_to: '',
    rate_basis: 'FIXED',
    rate_value: '',
    rate_quantity: '',
    commission_type: 'PERCENTAGE',
    commission_rate: '5',
    remarks: '',
    documents_expired_ack: false,
  });

  // ── Lookup state ─────────────────────────────────────────────────────────
  const [vehicles, setVehicles] = useState([]);
  const [vendors, setVendors] = useState([]);
  const [drivers, setDrivers] = useState([]);
  const [lookupsLoading, setLookupsLoading] = useState(false);

  // ── Detail of the currently selected masters (real DB values) ────────────
  const [vehicleDetail, setVehicleDetail] = useState(null);
  const [driverDetail, setDriverDetail] = useState(null);
  const [vendorDetail, setVendorDetail] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailRefreshTick, setDetailRefreshTick] = useState(0);

  // ── Money: the SERVER's answer, not the browser's ────────────────────────
  const [money, setMoney] = useState(null);
  const [previewError, setPreviewError] = useState(null);
  const [previewing, setPreviewing] = useState(false);
  const [previewRetry, setPreviewRetry] = useState(0);

  // ── Save / success ───────────────────────────────────────────────────────
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState(null);
  const [fieldErrors, setFieldErrors] = useState({});
  const [success, setSuccess] = useState(null);
  const [toast, setToast] = useState(null);
  const [challanBusy, setChallanBusy] = useState(false);
  const [businessModelOverride, setBusinessModelOverride] = useState(null);
  const [inspectVehicleId, setInspectVehicleId] = useState(null);
  const [inspectDriverId, setInspectDriverId] = useState(null);
  const fetchedDetailsRef = useRef({ vehicle: null, driver: null, vendor: null });
  const formRef = useRef(form);
  const touchedRef = useRef({});
  const driverAutoFilledRef = useRef(false);
  const vehicleAutoFilledRef = useRef(false);
  const vendorAutoFilledRef = useRef(false);
  const deepLinkAppliedRef = useRef('');
  const deepLinkInFlightRef = useRef('');

  const showToast = useCallback((message, type = 'success') => {
    setToast({ message, type });
    setTimeout(() => setToast(null), 4000);
  }, []);

  const patchForm = useCallback((patch) => {
    if (!patch || typeof patch !== 'object') return;
    formRef.current = { ...formRef.current, ...patch };
    setForm((prev) => ({ ...prev, ...patch }));
  }, []);

  const setField = useCallback((key, value) => {
    touchedRef.current = { ...touchedRef.current, [key]: true };
    patchForm({ [key]: value });
    setFieldErrors((prev) => (prev[key] ? { ...prev, [key]: null } : prev));
  }, [patchForm]);

  // Keep the ref aligned with every form update, including direct setForm calls.
  useEffect(() => {
    formRef.current = form;
  }, [form]);

  /* ── Load the page context ──────────────────────────────────────────────── */
  const loadContext = useCallback(async () => {
    const id = normalizeTripId(tripId);
    if (!id) {
      setLoadError(
        'This trip ID is not valid. Open Vehicle Hire from a real trip to continue.'
      );
      setLoading(false);
      return;
    }
    setLoading(true);
    setLoadError(null);

    // Reset form and detail state immediately when tripId changes,
    // so the fetchPreselectedDetails effect sees clean state and doesn't
    // display stale data from the previous trip while the API response loads.
    const emptyForm = {
      vehicle_id: '',
      vendor_id: '',
      driver_id: '',
      billing_to: '',
      rate_basis: 'FIXED',
      rate_value: '',
      rate_quantity: '',
      commission_type: 'PERCENTAGE',
      commission_rate: '5',
      remarks: '',
      documents_expired_ack: false,
    };
    formRef.current = emptyForm;
    setForm(emptyForm);
    touchedRef.current = {};
    driverAutoFilledRef.current = false;
    vehicleAutoFilledRef.current = false;
    vendorAutoFilledRef.current = false;
    deepLinkAppliedRef.current = '';
    deepLinkInFlightRef.current = '';
    setInspectVehicleId(null);
    setInspectDriverId(null);
    setVehicleDetail(null);
    setDriverDetail(null);
    setVendorDetail(null);
    fetchedDetailsRef.current = { vehicle: null, driver: null, vendor: null };
    setSuccess(null);
    setSaveError(null);
    setFieldErrors({});
    setPreviewError(null);
    setMoney(null);

    try {
      const response = await vehicleHireAPI.getContext(id);
      const payload = response?.data;
      if (!payload?.success) throw new Error(payload?.message || 'Failed to load trip');

      const rawData = payload.data;
      if (!rawData || typeof rawData !== 'object') {
        throw new Error('Invalid trip context response');
      }

      const rawTrip = rawData.trip;
      if (!rawTrip || typeof rawTrip !== 'object') {
        throw new Error('Trip not found');
      }

      const rawAssignment = rawData.assignment && typeof rawData.assignment === 'object'
        ? rawData.assignment
        : {};
      const rawDocuments = rawData.documents && typeof rawData.documents === 'object'
        ? rawData.documents
        : {};

      // Normalise the optional nested payload once so render never has to
      // dereference a missing nested object/array.
      const data = {
        ...rawData,
        trip: rawTrip,
        customer: rawData.customer && typeof rawData.customer === 'object' ? rawData.customer : null,
        assignment: {
          ...rawAssignment,
          vehicle_id: rawAssignment.vehicle_id ?? null,
          vendor_id: rawAssignment.vendor_id ?? null,
          driver_id: rawAssignment.driver_id ?? null,
        },
        documents: {
          ...rawDocuments,
          documents: asArray(rawDocuments.documents),
          expired_critical: asArray(rawDocuments.expired_critical),
          expiring_soon: asArray(rawDocuments.expiring_soon),
        },
        catalogue: rawData.catalogue && typeof rawData.catalogue === 'object' ? rawData.catalogue : null,
        existing_hire: rawData.existing_hire || null,
        can_hire: Boolean(rawData.can_hire),
      };

      setContext(data);

      // ── EDIT MODE: pre-fill from the EXISTING hire ───────────────────────
      // Every field comes from the stored record the backend read, so the form
      // shows what was actually agreed rather than policy defaults. A hire is
      // never created from this path.
      if (editMode && data.existing_hire) {
        const h = data.existing_hire;
        patchForm({
          vehicle_id: String(h.vehicle?.vehicle_id ?? ''),
          vendor_id: String(h.vendor?.owner_id ?? ''),
          driver_id: String(h.driver?.driver_id ?? ''),
          billing_to: h.billing_to || '',
          // The stored commission_type is the canonical 'percentage' | 'fixed'
          // vocabulary; a stored rate of 0 with a percentage type is the
          // "No Commission" deal, so it is offered back as such.
          commission_type: Number(h.commission_rate) === 0 && h.commission_type === 'percentage'
            ? 'NO_COMMISSION'
            : String(h.commission_type || 'percentage').toUpperCase(),
          rate_basis: h.rate_basis || 'FIXED',
          rate_value: h.rate_value === null || h.rate_value === undefined ? '' : String(h.rate_value),
          rate_quantity: h.rate_quantity === null || h.rate_quantity === undefined
            ? ''
            : String(h.rate_quantity),
          commission_rate: String(h.commission_rate ?? ''),
          remarks: h.remarks || '',
          documents_expired_ack: false,
        });
        setSuccess(null);
        return;
      }

      // ── NEW HIRE: open on the trip's own resources and the policy defaults.
      // A prior trip's RATE is deliberately NOT carried over — one trip's rate
      // is not this trip's rate.
      const billingDefault =
        data.previous_terms?.billing_to
        || (data.can_hire ? 'CONSIGNOR' : '');

      patchForm({
        vehicle_id: data.assignment.vehicle_id != null ? String(data.assignment.vehicle_id) : '',
        vendor_id: data.assignment.vendor_id != null ? String(data.assignment.vendor_id) : '',
        driver_id: data.assignment.driver_id != null ? String(data.assignment.driver_id) : '',
        billing_to: billingDefault,
        rate_basis: data.catalogue?.default_rate_basis || 'FIXED',
        commission_type: data.catalogue?.default_commission_type || 'PERCENTAGE',
        commission_rate: String(data.catalogue?.default_commission_percentage ?? 5),
      });

      // Clear stale vehicle/driver/vendor details when the trip has no assignment
      const hasAssignment = Boolean(
        data.assignment.vehicle_id || data.assignment.driver_id || data.assignment.vendor_id
      );
      if (!hasAssignment) {
        setVehicleDetail(null);
        setDriverDetail(null);
        setVendorDetail(null);
        fetchedDetailsRef.current = { vehicle: null, driver: null, vendor: null };
      }

      if (data.existing_hire) setSuccess({ hire: data.existing_hire, trip: data.trip });
    } catch (err) {
      setLoadError(
        err.response?.data?.message
        || err.response?.data?.error?.message
        || err.message
        || 'Failed to load trip'
      );
    } finally {
      setLoading(false);
    }
  }, [canonicalTripId, editMode, patchForm]);

  useEffect(() => {
    loadContext();
  }, [loadContext]);

  // Fetch details for pre-selected items after context loads.
  useEffect(() => {
    if (loading || !context) return undefined;
    // When a deep-link preselection is pending, let it own the initial fetch
    // so a stale trip assignment can never overwrite the linked resource.
    const deepLinkKey = `${canonicalTripId}:${linkVehicleId ?? ''}:${linkDriverId ?? ''}`;
    const hasDeepLink = Boolean(linkVehicleId || linkDriverId);
    if (
      hasDeepLink
      && !editMode
      && context.can_hire
      && !context.existing_hire
      && deepLinkAppliedRef.current !== deepLinkKey
    ) {
      return undefined;
    }
    const vehicleId = form.vehicle_id ? String(form.vehicle_id) : '';
    const driverId = form.driver_id ? String(form.driver_id) : '';
    const vendorId = form.vendor_id ? String(form.vendor_id) : '';
    let cancelled = false;

    const run = async () => {
      if (vehicleId && fetchedDetailsRef.current.vehicle !== vehicleId) {
        fetchedDetailsRef.current.vehicle = vehicleId;
        try {
          const res = await vehicleHireAPI.getVehicle(vehicleId);
          if (cancelled) return;
          const detail = res?.data?.data;
          if (detail) {
            setVehicleDetail(detail);
            setVehicles((prev) => upsertOption(prev, vehicleOptionFromDetail(detail, vehicleId), 'vehicle_id'));
            const detailVendor = detail.vendor || null;
            // Use the vehicle's owner only when it matches the chosen vendor or
            // when the form has no vendor yet; a different vendor is fetched below.
            if (
              detailVendor
              && (!formRef.current.vendor_id || String(detailVendor.owner_id) === String(formRef.current.vendor_id))
            ) {
              setVendorDetail(detailVendor);
              setVendors((prev) => upsertOption(prev, vendorOptionFromDetail(detailVendor, detailVendor.owner_id), 'owner_id'));
            }
            if (detail.driver && !formRef.current.driver_id) {
              setDriverDetail({ driver: detail.driver });
            }
          } else if (fetchedDetailsRef.current.vehicle === vehicleId) {
            fetchedDetailsRef.current.vehicle = null;
          }
        } catch (err) {
          if (fetchedDetailsRef.current.vehicle === vehicleId) fetchedDetailsRef.current.vehicle = null;
          console.error('Failed to fetch preselected vehicle details:', err);
        }
      }

      if (driverId && fetchedDetailsRef.current.driver !== driverId) {
        fetchedDetailsRef.current.driver = driverId;
        try {
          const res = await vehicleHireAPI.getDriver(driverId);
          if (cancelled) return;
          const detail = res?.data?.data;
          if (detail) {
            setDriverDetail(detail);
            setDrivers((prev) => upsertOption(prev, driverOptionFromDetail(detail, driverId), 'driver_id'));
            const detailVendor = detail.vendor || null;
            if (
              detailVendor
              && (!formRef.current.vendor_id || String(detailVendor.owner_id) === String(formRef.current.vendor_id))
            ) {
              setVendorDetail(detailVendor);
              setVendors((prev) => upsertOption(prev, vendorOptionFromDetail(detailVendor, detailVendor.owner_id), 'owner_id'));
            }
          } else if (fetchedDetailsRef.current.driver === driverId) {
            fetchedDetailsRef.current.driver = null;
          }
        } catch (err) {
          if (fetchedDetailsRef.current.driver === driverId) fetchedDetailsRef.current.driver = null;
          console.error('Failed to fetch preselected driver details:', err);
        }
      }

      if (vendorId && fetchedDetailsRef.current.vendor !== vendorId) {
        fetchedDetailsRef.current.vendor = vendorId;
        try {
          const res = await vehicleHireAPI.getVendor(vendorId);
          if (cancelled) return;
          const detail = res?.data?.data;
          const vendor = detail?.vendor || null;
          if (vendor) {
            setVendorDetail(vendor);
            setVendors((prev) => upsertOption(prev, vendorOptionFromDetail(vendor, vendorId), 'owner_id'));
          } else if (fetchedDetailsRef.current.vendor === vendorId) {
            fetchedDetailsRef.current.vendor = null;
          }
        } catch (err) {
          if (fetchedDetailsRef.current.vendor === vendorId) fetchedDetailsRef.current.vendor = null;
          console.error('Failed to fetch preselected vendor details:', err);
        }
      }
    };

    run();
    return () => { cancelled = true; };
  }, [
    loading,
    context,
    form.vehicle_id,
    form.driver_id,
    form.vendor_id,
    detailRefreshTick,
    canonicalTripId,
    linkVehicleId,
    linkDriverId,
    editMode,
  ]);

  /* ── Load the searchable selectors from the existing masters ────────────── */
  const lookupsReqRef = useRef(0);
  const loadLookups = useCallback(async (search = '', kind = 'all') => {
    if (!canonicalTripId) {
      setLookupsLoading(false);
      return;
    }
    const reqId = lookupsReqRef.current + 1;
    lookupsReqRef.current = reqId;
    setLookupsLoading(true);
    try {
      // `trip_id` is what makes the server annotate and rank for THIS pickup —
      // Ready first, then blocked states, each labelled against this consignment.
      const response = await vehicleHireAPI.getLookups({ search, limit: 25, tripId: canonicalTripId || undefined });
      if (reqId !== lookupsReqRef.current) return; // stale response
      if (response?.data?.success) {
        const d = response.data.data && typeof response.data.data === 'object'
          ? response.data.data
          : {};
        // A search in one combobox updates only that list, so the other
        // selectors keep their rich readiness metadata.
        if (kind === 'vehicles') setVehicles(asArray(d.vehicles));
        else if (kind === 'vendors') setVendors(asArray(d.vendors));
        else if (kind === 'drivers') setDrivers(asArray(d.drivers));
        else {
          setVehicles(asArray(d.vehicles));
          setVendors(asArray(d.vendors));
          setDrivers(asArray(d.drivers));
        }
      }
    } catch (err) {
      if (lookupsReqRef.current === reqId) {
        showToast('Could not load vehicle / vendor / driver lists', 'error');
      }
    } finally {
      if (lookupsReqRef.current === reqId) {
        setLookupsLoading(false);
      }
    }
  }, [showToast, canonicalTripId]);

  useEffect(() => {
    loadLookups('');
  }, [loadLookups]);

  const searchVehicles = useCallback((term) => loadLookups(term, 'vehicles'), [loadLookups]);
  const searchVendors = useCallback((term) => loadLookups(term, 'vendors'), [loadLookups]);
  const searchDrivers = useCallback((term) => loadLookups(term, 'drivers'), [loadLookups]);

  const clearVehicle = useCallback(() => {
    fetchedDetailsRef.current.vehicle = null;
    vehicleAutoFilledRef.current = false;
    setField('vehicle_id', '');
    setVehicleDetail(null);
  }, [setField]);

  const clearDriver = useCallback(() => {
    fetchedDetailsRef.current.driver = null;
    driverAutoFilledRef.current = false;
    setField('driver_id', '');
    setDriverDetail(null);
  }, [setField]);

  /* ── Selecting a vehicle: real detail + auto-populated vendor/crew ───────── */
  const selectVehicle = useCallback(async (opt) => {
    const rawId = opt?.vehicle_id ?? opt?.id;
    if (rawId == null) return;
    const vehicleId = String(rawId);
    vehicleAutoFilledRef.current = false;
    setField('vehicle_id', vehicleId);
    setDetailLoading(true);
    try {
      const response = await vehicleHireAPI.getVehicle(vehicleId);
      const detail = response?.data?.data;
      if (!detail) return;

      setVehicleDetail(detail);
      setVehicles((prev) => upsertOption(prev, vehicleOptionFromDetail(detail, vehicleId), 'vehicle_id'));

      // Vendor mobile and the vendor itself come from the vehicle's OWNER in
      // the existing master — never a hardcoded or duplicated vendor list.
      if (detail.vendor?.owner_id != null) {
        setField('vendor_id', String(detail.vendor.owner_id));
        setVendorDetail(detail.vendor);
        setVendors((prev) => upsertOption(prev, vendorOptionFromDetail(detail.vendor, detail.vendor.owner_id), 'owner_id'));
        vendorAutoFilledRef.current = false;
      }

      // Crew cascade: fill the vehicle's assigned driver, but NEVER clear a
      // manually chosen driver when the vehicle has no assigned driver.
      const assigned = detail.driver || detail.assigned_driver || null;
      const currentDriverId = formRef.current.driver_id;
      if (assigned?.driver_id != null) {
        const assignedId = String(assigned.driver_id);
        setField('driver_id', assignedId);
        driverAutoFilledRef.current = true;
        try {
          const dres = await vehicleHireAPI.getDriver(assignedId);
          const dDetail = dres?.data?.data;
          if (dDetail) {
            setDriverDetail(dDetail);
            setDrivers((prev) => upsertOption(prev, driverOptionFromDetail(dDetail, assignedId), 'driver_id'));
          } else {
            setDriverDetail({ driver: assigned });
            setDrivers((prev) => upsertOption(prev, {
              ...assigned,
              id: assignedId,
              driver_id: assignedId,
              label: assigned.driver_name || '',
            }, 'driver_id'));
          }
        } catch {
          setDriverDetail({ driver: assigned });
          setDrivers((prev) => upsertOption(prev, {
            ...assigned,
            id: assignedId,
            driver_id: assignedId,
            label: assigned.driver_name || '',
          }, 'driver_id'));
        }
      } else if (!currentDriverId || driverAutoFilledRef.current) {
        if (currentDriverId) {
          setField('driver_id', '');
          setDriverDetail(null);
        }
        driverAutoFilledRef.current = false;
      }
    } catch (err) {
      showToast('Could not load vehicle details', 'error');
    } finally {
      setDetailLoading(false);
    }
  }, [setField, showToast]);

  const selectVendor = useCallback(async (opt) => {
    const rawId = opt?.owner_id ?? opt?.id;
    if (rawId == null) return;
    const vendorId = String(rawId);
    vendorAutoFilledRef.current = false;
    setField('vendor_id', vendorId);
    if (opt?.owner_name) {
      setVendorDetail({ owner_id: opt.owner_id ?? opt.id, ...opt });
    }
    setDetailLoading(true);
    try {
      const response = await vehicleHireAPI.getVendor(vendorId);
      const detail = response?.data?.data;
      const vendor = detail?.vendor || null;
      if (vendor) {
        setVendorDetail(vendor);
        setVendors((prev) => upsertOption(prev, vendorOptionFromDetail(vendor, vendorId), 'owner_id'));
      }
      // Do NOT replace the vehicle/driver lists with the vendor's slim rows —
      // those rows lack the readiness/document fields the comboboxes render.
    } catch (err) {
      showToast('Could not load vendor details', 'error');
    } finally {
      setDetailLoading(false);
    }
  }, [setField, showToast]);

  const selectDriver = useCallback(async (opt) => {
    const rawId = opt?.driver_id ?? opt?.id;
    if (rawId == null) return;
    const driverId = String(rawId);
    driverAutoFilledRef.current = false;
    setField('driver_id', driverId);
    setDetailLoading(true);
    try {
      const response = await vehicleHireAPI.getDriver(driverId);
      const detail = response?.data?.data;
      if (!detail) return;
      setDriverDetail(detail);
      setDrivers((prev) => upsertOption(prev, driverOptionFromDetail(detail, driverId), 'driver_id'));

      // The driver's own vendor auto-fills only when vendor is empty (or was
      // itself auto-filled) — a manual vendor choice is preserved.
      const vendor = detail.vendor || detail.driver?.transportOwner || null;
      const currentVendorId = formRef.current.vendor_id;
      if (vendor?.owner_id != null && canAutoFill(currentVendorId, vendorAutoFilledRef.current)) {
        setField('vendor_id', String(vendor.owner_id));
        setVendorDetail(vendor);
        setVendors((prev) => upsertOption(prev, vendorOptionFromDetail(vendor, vendor.owner_id), 'owner_id'));
        vendorAutoFilledRef.current = true;
      } else if (vendor?.owner_id != null && String(vendor.owner_id) === String(currentVendorId)) {
        setVendorDetail((prev) => prev || vendor);
      }

      // Paired driver auto-fills a vehicle only when the vehicle field is empty
      // (or was auto-filled) — a manual vehicle override is preserved.
      const driverRow = detail.driver || {};
      const assignedVehicleId = driverRow.current_vehicle_id ?? detail.current_vehicle?.vehicle_id ?? null;
      const currentVehicleId = formRef.current.vehicle_id;
      if (assignedVehicleId != null && canAutoFill(currentVehicleId, vehicleAutoFilledRef.current)) {
        try {
          const vres = await vehicleHireAPI.getVehicle(assignedVehicleId);
          const vdetail = vres?.data?.data;
          if (vdetail) {
            if (vdetail.usable !== false) {
              setField('vehicle_id', String(assignedVehicleId));
              setVehicleDetail(vdetail);
              setVehicles((prev) => upsertOption(prev, vehicleOptionFromDetail(vdetail, assignedVehicleId), 'vehicle_id'));
              vehicleAutoFilledRef.current = true;
              const vehicleVendor = vdetail.vendor || null;
              if (
                vehicleVendor?.owner_id != null
                && canAutoFill(formRef.current.vendor_id, vendorAutoFilledRef.current)
              ) {
                setField('vendor_id', String(vehicleVendor.owner_id));
                setVendorDetail(vehicleVendor);
                setVendors((prev) => upsertOption(prev, vendorOptionFromDetail(vehicleVendor, vehicleVendor.owner_id), 'owner_id'));
                vendorAutoFilledRef.current = true;
              }
            } else {
              showToast(
                `Driver's assigned vehicle (${vdetail.vehicle?.vehicle_number || assignedVehicleId}) is not available: ${vdetail.unusable_reason || 'Unavailable'}`,
                'error'
              );
            }
          }
        } catch (err) {
          console.error("Failed to fetch driver's assigned vehicle:", err);
        }
      } else if (assignedVehicleId == null && vehicleAutoFilledRef.current) {
        // A previously auto-filled vehicle is stale for this driver; a manual
        // vehicle selection stays untouched.
        setField('vehicle_id', '');
        setVehicleDetail(null);
        vehicleAutoFilledRef.current = false;
      }
    } catch (err) {
      showToast('Could not load driver details', 'error');
    } finally {
      setDetailLoading(false);
    }
  }, [setField, showToast]);

  /* ── Deep-link handoff from Vehicles / Drivers / Quick Pair ─────────────── */
  // `/admin/trips/:tripId/vehicle-hire?vehicleId=...&driverId=...` opens this
  // form with the real master records already selected and all 7 crew fields
  // filled. Applied once; manual edits and edit-mode prefills are never clobbered.
  useEffect(() => {
    if (loading || !context || editMode || context.existing_hire || !context.can_hire) {
      return undefined;
    }
    if (!linkVehicleId && !linkDriverId) return undefined;
    const key = `${canonicalTripId}:${linkVehicleId ?? ''}:${linkDriverId ?? ''}`;
    if (deepLinkAppliedRef.current === key || deepLinkInFlightRef.current === key) return undefined;
    deepLinkInFlightRef.current = key;
    let active = true;

    const loadDetail = async (request) => {
      try {
        const res = await request();
        return res?.data?.data || null;
      } catch {
        return null;
      }
    };

    (async () => {
      try {
        const [fetchedVehicle, fetchedDriver] = await Promise.all([
          linkVehicleId ? loadDetail(() => vehicleHireAPI.getVehicle(linkVehicleId)) : Promise.resolve(null),
          linkDriverId ? loadDetail(() => vehicleHireAPI.getDriver(linkDriverId)) : Promise.resolve(null),
        ]);
        if (!active) return;
        let vDetail = fetchedVehicle;
        let dDetail = fetchedDriver;

        // Vehicle's own assigned driver fills the crew when no driver was passed.
        const vehicleDriverId = vDetail?.driver?.driver_id ?? vDetail?.assigned_driver?.driver_id ?? null;
        if (!linkDriverId && vehicleDriverId && !dDetail) {
          dDetail = await loadDetail(() => vehicleHireAPI.getDriver(vehicleDriverId));
          if (!active) return;
        }

        // Driver's own assigned vehicle fills the crew when no vehicle was passed.
        const driverVehicleId = dDetail?.driver?.current_vehicle_id ?? dDetail?.current_vehicle?.vehicle_id ?? null;
        if (!linkVehicleId && driverVehicleId && !vDetail) {
          const candidate = await loadDetail(() => vehicleHireAPI.getVehicle(driverVehicleId));
          if (!active) return;
          if (candidate?.usable === false) {
            showToast(
              `Driver's assigned vehicle (${candidate.vehicle?.vehicle_number || driverVehicleId}) is not available: ${candidate.unusable_reason || 'Unavailable'}`,
              'error'
            );
          } else if (candidate) {
            vDetail = candidate;
          }
        }

        if (!active) return;

        const patch = {};
        let selectedVendorFromVehicle = false;

        if (vDetail && !touchedRef.current.vehicle_id) {
          const id = vDetail.vehicle?.vehicle_id ?? linkVehicleId ?? driverVehicleId ?? null;
          if (id != null) {
            patch.vehicle_id = String(id);
            setVehicleDetail(vDetail);
            setVehicles((prev) => upsertOption(prev, vehicleOptionFromDetail(vDetail, id), 'vehicle_id'));
          }
          const vendor = vDetail.vendor || null;
          if (vendor?.owner_id != null && !touchedRef.current.vendor_id) {
            patch.vendor_id = String(vendor.owner_id);
            setVendorDetail(vendor);
            setVendors((prev) => upsertOption(prev, vendorOptionFromDetail(vendor, vendor.owner_id), 'owner_id'));
            selectedVendorFromVehicle = true;
          }
        }

        if (dDetail && !touchedRef.current.driver_id) {
          const id = dDetail.driver?.driver_id ?? linkDriverId ?? vehicleDriverId ?? null;
          if (id != null) {
            patch.driver_id = String(id);
            setDriverDetail(dDetail);
            setDrivers((prev) => upsertOption(prev, driverOptionFromDetail(dDetail, id), 'driver_id'));
          }
          const vendor = dDetail.vendor || null;
          if (
            vendor?.owner_id != null
            && !patch.vendor_id
            && !touchedRef.current.vendor_id
          ) {
            patch.vendor_id = String(vendor.owner_id);
            setVendorDetail(vendor);
            setVendors((prev) => upsertOption(prev, vendorOptionFromDetail(vendor, vendor.owner_id), 'owner_id'));
          }
        }

        // If a detail request failed, still keep the explicit deep-link id (the
        // preselected-details effect retries the detail fetch).
        if (linkVehicleId && !patch.vehicle_id && !touchedRef.current.vehicle_id && !vDetail) {
          patch.vehicle_id = String(linkVehicleId);
        }
        if (linkDriverId && !patch.driver_id && !touchedRef.current.driver_id && !dDetail) {
          patch.driver_id = String(linkDriverId);
        }

        if (Object.keys(patch).length) {
          if (vDetail && patch.vehicle_id) fetchedDetailsRef.current.vehicle = String(patch.vehicle_id);
          if (dDetail && patch.driver_id) fetchedDetailsRef.current.driver = String(patch.driver_id);
          if (patch.vendor_id && (vDetail || dDetail)) fetchedDetailsRef.current.vendor = String(patch.vendor_id);
          patchForm(patch);
        }

        driverAutoFilledRef.current = !linkDriverId && Boolean(vehicleDriverId) && Boolean(dDetail);
        vehicleAutoFilledRef.current = !linkVehicleId && Boolean(driverVehicleId) && Boolean(vDetail);
        vendorAutoFilledRef.current = !selectedVendorFromVehicle && Boolean(dDetail?.vendor);
        deepLinkAppliedRef.current = key;
        if (!vDetail && !dDetail) {
          // Both detail reads failed; let the preselected-details effect retry
          // for whichever ids are now in the form.
          setDetailRefreshTick((n) => n + 1);
          showToast('Could not load the selected vehicle or driver', 'error');
        }
      } finally {
        if (deepLinkInFlightRef.current === key) deepLinkInFlightRef.current = '';
      }
    })();

    return () => {
      active = false;
      if (deepLinkInFlightRef.current === key) deepLinkInFlightRef.current = '';
    };
  }, [loading, context, editMode, canonicalTripId, linkVehicleId, linkDriverId, patchForm, showToast]);

  /* ── Selected-option snapshots keep combobox display stable while filtered ─ */
  const selectedVehicleOption = useMemo(() => {
    if (!form.vehicle_id) return null;
    if (vehicleDetail?.vehicle) return vehicleOptionFromDetail(vehicleDetail, form.vehicle_id);
    const found = asArray(vehicles).find(
      (v) => String(v?.vehicle_id ?? v?.id) === String(form.vehicle_id)
    );
    if (found) return { ...found, id: found.vehicle_id ?? found.id };
    return { id: form.vehicle_id, vehicle_id: form.vehicle_id, vehicle_number: '' };
  }, [form.vehicle_id, vehicleDetail, vehicles]);

  const selectedDriverOption = useMemo(() => {
    if (!form.driver_id) return null;
    if (driverDetail?.driver) return driverOptionFromDetail(driverDetail, form.driver_id);
    const found = asArray(drivers).find(
      (d) => String(d?.driver_id ?? d?.id) === String(form.driver_id)
    );
    if (found) return { ...found, id: found.driver_id ?? found.id };
    return { id: form.driver_id, driver_id: form.driver_id, driver_name: '' };
  }, [form.driver_id, driverDetail, drivers]);

  /* ── Refresh selected master details after a drawer Edit / Complete ─────── */
  const refreshSelectedDetails = useCallback(async () => {
    const ids = formRef.current || {};
    const tasks = [];
    if (ids.vehicle_id) {
      tasks.push(
        vehicleHireAPI.getVehicle(ids.vehicle_id)
          .then((res) => ({ type: 'vehicle', id: String(ids.vehicle_id), detail: res?.data?.data || null }))
          .catch(() => null)
      );
    }
    if (ids.driver_id) {
      tasks.push(
        vehicleHireAPI.getDriver(ids.driver_id)
          .then((res) => ({ type: 'driver', id: String(ids.driver_id), detail: res?.data?.data || null }))
          .catch(() => null)
      );
    }
    if (ids.vendor_id) {
      tasks.push(
        vehicleHireAPI.getVendor(ids.vendor_id)
          .then((res) => ({ type: 'vendor', id: String(ids.vendor_id), detail: res?.data?.data || null }))
          .catch(() => null)
      );
    }
    const results = await Promise.all(tasks);
    for (const result of results) {
      if (!result?.detail) continue;
      if (result.type === 'vehicle') {
        setVehicleDetail(result.detail);
        setVehicles((prev) => upsertOption(prev, vehicleOptionFromDetail(result.detail, result.id), 'vehicle_id'));
      } else if (result.type === 'driver') {
        setDriverDetail(result.detail);
        setDrivers((prev) => upsertOption(prev, driverOptionFromDetail(result.detail, result.id), 'driver_id'));
      } else if (result.type === 'vendor' && result.detail.vendor) {
        setVendorDetail(result.detail.vendor);
        setVendors((prev) => upsertOption(prev, vendorOptionFromDetail(result.detail.vendor, result.id), 'owner_id'));
      }
    }
    if (results.some((r) => r?.detail)) {
      // Re-fetch ranked lookup lists so readiness tags stay live after a drawer edit.
      loadLookups('', 'all');
    }
  }, [loadLookups]);

  const handleDrawerChanged = useCallback(() => {
    refreshSelectedDetails();
    broadcastDataChange('vehicle-hire');
  }, [refreshSelectedDetails]);

  /* ── The derived business model — READ ONLY, always visible ────────────── */
  const businessModel = useMemo(() => {
    const map = catalogue?.business_model_by_billing_to;
    if (!map || typeof map !== 'object') return null;
    return map[form.billing_to] || null;
  }, [catalogue, form.billing_to]);

  // Resolve the server-provided billing-to → business-model map for a given
  // option. Never inferred or hardcoded in the browser.
  const businessModelForBillingTo = (billingTo) => {
    const map = catalogue?.business_model_by_billing_to;
    if (!map || typeof map !== 'object') return null;
    return map[billingTo] || null;
  };

  /* ── Local mirror of the gross, for an instant summary while typing ────── */
  // The SAVED value always comes from the server; this only keeps the summary
  // card responsive between preview round trips.
  const localGross = useMemo(() => {
    const rate = Number(form.rate_value);
    if (!Number.isFinite(rate) || rate < 0) return null;
    const basis = asArray(catalogue?.rate_basis).find((b) => b?.value === form.rate_basis);
    if (!basis) return null;

    if (basis.mode === 'RATE_QUANTITY') {
      const qty = Number(form.rate_quantity);
      if (!Number.isFinite(qty) || qty <= 0) return null;
      return rate * qty;
    }
    if (basis.mode === 'NET') {
      const isPct = form.commission_type === 'PERCENTAGE';
      const comm = Number(form.commission_rate) || 0;
      if (isPct) {
        if (comm >= 100) return null;
        return rate / (1 - comm / 100);
      }
      return rate + comm;
    }
    return rate;
  }, [form, catalogue]);

  /* ── Preview: the server's authoritative calculation ────────────────────── */
  // Debounced so the summary card settles shortly after typing stops, without a
  // request per keystroke.
  const previewTimer = useRef(null);
  // `can_hire` is false once a hire already exists, which is exactly the state
  // edit mode starts in. Allowing it through editMode keeps the live summary
  // card working while editing — it still calls the same server calculator.
  const previewEnabled =
    (!!context?.can_hire || (editMode && !!context?.existing_hire))
    && !!form.vehicle_id
    && !!form.vendor_id
    && !!form.driver_id
    && !!form.billing_to
    && !!form.rate_value
    && form.rate_value !== ''
    && (localGross !== null);

  useEffect(() => {
    if (!canonicalTripId || success) return undefined;
    if (!previewEnabled) {
      setMoney(null);
      setPreviewError(null);
      setPreviewing(false);
      return undefined;
    }

    const payload = {
      vehicle_id: Number(form.vehicle_id),
      vendor_id: Number(form.vendor_id),
      driver_id: Number(form.driver_id),
      billing_to: form.billing_to,
      rate_basis: form.rate_basis,
      rate_value: Number(form.rate_value),
      rate_quantity: form.rate_quantity === '' ? null : Number(form.rate_quantity),
      commission_type: form.commission_type,
      commission_rate: form.commission_type === 'NO_COMMISSION' ? 0 : Number(form.commission_rate),
      documents_expired_ack: form.documents_expired_ack,
    };

    let cancelled = false;
    setPreviewing(true);
    previewTimer.current = setTimeout(async () => {
      try {
        const response = await vehicleHireAPI.previewHire(canonicalTripId, payload);
        if (cancelled) return;
        setMoney(response.data?.data || null);
        setPreviewError(null);
      } catch (err) {
        if (cancelled) return;
        setMoney(null);
        setPreviewError(
          err.response?.data?.message
          || err.response?.data?.error?.message
          || 'Could not calculate this hire'
        );
      } finally {
        if (!cancelled) setPreviewing(false);
      }
    }, 350);

    return () => {
      cancelled = true;
      clearTimeout(previewTimer.current);
      setPreviewing(false);
    };
  }, [
    form, canonicalTripId, previewEnabled, success, previewRetry,
  ]);

  /* ── Save ───────────────────────────────────────────────────────────────── */
  const validate = useCallback(() => {
    const errors = {};
    if (!form.vehicle_id) errors.vehicle_id = 'Select a vehicle';
    if (!form.vendor_id) errors.vendor_id = 'Select a vehicle vendor';
    if (!form.driver_id) errors.driver_id = 'Select a driver';
    if (!form.billing_to) errors.billing_to = 'Select who the hire is billed to';
    if (form.rate_value === '' || Number.isNaN(Number(form.rate_value)) || Number(form.rate_value) < 0) {
      errors.rate_value = 'Enter a valid rate';
    }

    const basis = asArray(catalogue?.rate_basis).find((b) => b?.value === form.rate_basis);
    if (basis?.mode === 'RATE_QUANTITY') {
      const qty = Number(form.rate_quantity);
      if (form.rate_quantity === '' || !Number.isFinite(qty) || qty <= 0) {
        errors.rate_quantity = `${basis.quantityLabel || 'Quantity'} is required`;
      }
    }

    if (form.commission_type === 'PERCENTAGE') {
      const pct = Number(form.commission_rate);
      if (!Number.isFinite(pct) || pct < 0 || pct > 100) {
        errors.commission_rate = 'Enter a percentage between 0 and 100';
      }
    }
    if (form.commission_type === 'FIXED') {
      const fixed = Number(form.commission_rate);
      if (!Number.isFinite(fixed) || fixed < 0) {
        errors.commission_rate = 'Enter a valid amount';
      }
    }

    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  }, [form, catalogue]);

  const handleSubmit = useCallback(async () => {
    if (saving) return;
    setSaveError(null);

    if (!validate()) return;

    // The SAME operator inputs either way. In edit mode the request goes out as
    // a PUT so the backend UPDATEs the one existing hire; otherwise it POSTs to
    // create one. The browser sends rate inputs only — gross, commission and
    // net are always computed by the server.
    const payload = {
      vehicle_id: Number(form.vehicle_id),
      vendor_id: Number(form.vendor_id),
      driver_id: Number(form.driver_id),
      billing_to: form.billing_to,
      business_model: (businessModelOverride || businessModel) || undefined,
      rate_basis: form.rate_basis,
      rate_value: Number(form.rate_value),
      rate_quantity: form.rate_quantity === '' ? null : Number(form.rate_quantity),
      commission_type: form.commission_type,
      commission_rate: form.commission_type === 'NO_COMMISSION' ? 0 : Number(form.commission_rate),
      remarks: form.remarks || null,
      documents_expired_ack: form.documents_expired_ack,
    };

    setSaving(true);
    try {
      const response = editMode
        ? await vehicleHireAPI.updateVehicleHire(canonicalTripId, payload)
        : await vehicleHireAPI.hireVehicle(canonicalTripId, payload);

      setSuccess(response.data?.data || null);
      showToast(editMode ? 'Vehicle hire updated' : 'Vehicle hired successfully');
      broadcastDataChange('vehicle-hire');
    } catch (err) {
      const status = err.response?.status;
      const serverMessage = err.response?.data?.message || err.response?.data?.error?.message;
      const fallback = status === 409
        ? 'Conflict: the selected vehicle or driver is already engaged on another active trip.'
        : status === 400
          ? 'The server rejected this hire request. Check the selected vehicle, vendor, driver and documents.'
          : (editMode ? 'Could not update the vehicle hire' : 'Could not save the vehicle hire');
      setSaveError(serverMessage || err.message || fallback);
    } finally {
      setSaving(false);
    }
  }, [saving, validate, canonicalTripId, form, businessModel, businessModelOverride, showToast, editMode]);

  /* ── Challan ────────────────────────────────────────────────────────────── */
  const downloadChallan = useCallback(async () => {
    if (challanBusy) return;
    setChallanBusy(true);
    try {
      const { blob, filename } = await vehicleHireAPI.downloadChallan(
        canonicalTripId, success?.hire?.challan_number
      );
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch (err) {
      showToast('Could not download the challan', 'error');
    } finally {
      setChallanBusy(false);
    }
  }, [challanBusy, canonicalTripId, success, showToast]);

  const shareChallan = useCallback(async () => {
    if (challanBusy) return;
    setChallanBusy(true);
    try {
      const { blob, filename } = await vehicleHireAPI.downloadChallan(
        canonicalTripId, success?.hire?.challan_number
      );
      const file = new File([blob], filename, { type: 'application/pdf' });

      // Sharing is a client concern; the server exposes ONE stable document.
      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({
          files: [file],
          title: `Challan ${success?.hire?.challan_number || ''}`.trim(),
          text: `Vehicle hire challan for trip ${context?.trip?.trip_number || ''}`,
        });
      } else {
        showToast('Sharing is not supported on this device — use Download Challan', 'error');
      }
    } catch (err) {
      if (err?.name !== 'AbortError') {
        showToast('Could not share the challan', 'error');
      }
    } finally {
      setChallanBusy(false);
    }
  }, [challanBusy, canonicalTripId, success, context, showToast]);

  /** Navigate to the canonical Trip Master. */
  const goToCanonicalMaster = useCallback(() => {
    const target = buildTripPath(context?.trip?.trip_id);
    if (target) {
      navigate(target);
    }
  }, [navigate, context?.trip?.trip_id]);

  /* ── Auto-save draft support ───────────────────────────────────────────── */
  // All hooks stay ABOVE the loading/error/branch early returns so React sees
  // the same hook order on every render.
  const DRAFT_KEY = `bt-vehicle-hire-draft-${canonicalTripId || 'invalid'}`;
  const saveDraft = useCallback(() => {
    try {
      localStorage.setItem(DRAFT_KEY, JSON.stringify(form));
      showToast('Draft saved');
    } catch {
      showToast('Could not save draft', 'error');
    }
  }, [DRAFT_KEY, form, showToast]);

  // Restore draft from localStorage once the trip context is ready.
  // (Edit mode never restores a draft — it already carries the existing hire.)
  useEffect(() => {
    if (editMode || success?.hire || loading || !context) return;
    try {
      const raw = localStorage.getItem(DRAFT_KEY);
      if (!raw) return;
      const draft = JSON.parse(raw);
      if (!draft || typeof draft !== 'object' || Array.isArray(draft)) return;
      // Restore only commercial fields + remarks; keep assignment live from trip
      const { billing_to, rate_basis, rate_value, rate_quantity, commission_type, commission_rate, remarks } = draft;
      setForm((prev) => ({
        ...prev,
        billing_to: billing_to || prev.billing_to || '',
        rate_basis: rate_basis || prev.rate_basis || 'FIXED',
        rate_value: rate_value !== undefined && rate_value !== null ? String(rate_value) : '',
        rate_quantity: rate_quantity !== undefined && rate_quantity !== null ? String(rate_quantity) : '',
        commission_type: commission_type || prev.commission_type || 'PERCENTAGE',
        commission_rate: commission_rate !== undefined && commission_rate !== null && commission_rate !== ''
          ? String(commission_rate)
          : String(prev.commission_rate ?? '5'),
        remarks: typeof remarks === 'string' ? remarks : '',
      }));
    } catch {}
  }, [DRAFT_KEY, editMode, success, loading, context]);

  /* ── RENDER ─────────────────────────────────────────────────────────────── */

  if (loading) {
    return (
      <div className="space-y-5" aria-busy="true" aria-label="Loading vehicle hire workspace">
        <div className="animate-pulse overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-sm">
          <div className="h-28 bg-gradient-to-br from-slate-900 via-[#0F172A] to-[#1E1B4B]" />
          <div className="flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-2">
              <div className="h-4 w-44 rounded bg-slate-200" />
              <div className="h-3 w-64 rounded bg-slate-100" />
            </div>
            <div className="h-9 w-36 rounded-xl bg-slate-200" />
          </div>
        </div>
        <div className="grid gap-6 lg:grid-cols-12">
          <div className="space-y-5 lg:col-span-8">
            {[0, 1, 2].map((key) => (
              <div key={key} className="animate-pulse rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm">
                <div className="h-4 w-40 rounded bg-slate-200" />
                <div className="mt-1.5 h-3 w-64 rounded bg-slate-100" />
                <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
                  {[0, 1, 2, 3].map((field) => (
                    <div key={field} className="space-y-2">
                      <div className="h-3 w-24 rounded bg-slate-100" />
                      <div className="h-10 w-full rounded-[10px] bg-slate-100" />
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
          <div className="space-y-5 lg:col-span-4">
            {[0, 1].map((key) => (
              <div key={key} className="animate-pulse rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm">
                <div className="h-4 w-32 rounded bg-slate-200" />
                <div className="mt-4 space-y-3">
                  <div className="h-3 w-full rounded bg-slate-100" />
                  <div className="h-3 w-4/5 rounded bg-slate-100" />
                  <div className="h-12 w-full rounded-xl bg-slate-100" />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  if (loadError) {
    return (
      <ErrorState
        title="Could not open the Vehicle Hire page"
        message={loadError}
        onRetry={invalidTripId ? () => navigate('/admin/vehicle-hire') : loadContext}
        retryLabel={invalidTripId ? 'Back to Vehicle Hire' : 'Try again'}
      />
    );
  }

  if (!context) return null;

const trip = context.trip || {};
  const hireReadyStatuses = Array.isArray(catalogue?.hire_ready_statuses)
    ? catalogue.hire_ready_statuses
    : ['PENDING'];
  const isHireReady = hireReadyStatuses.includes(trip.status);
  const alreadyHired = !!context.existing_hire;
  const tripNumber = trip.trip_number || (trip.trip_id != null ? `#${trip.trip_id}` : `#${canonicalTripId ?? '—'}`);

  /* ════════════════════════════════════════════════════════════════════════
     SUCCESS STATE — the application's existing success UI
     ═══════════════════════════════════════════════════════════════════════ */
  if (success?.hire) {
    const h = success.hire;
    return (
      <div className="space-y-5">
        {/* ── Success banner ────────────────────────────────────────────── */}
        <div className="flex flex-col gap-4 rounded-2xl border border-emerald-200/80 bg-gradient-to-r from-emerald-50 via-white to-white px-5 py-4 shadow-[0_1px_3px_rgba(15,23,42,0.06),0_8px_24px_-12px_rgba(15,23,42,0.08)] sm:flex-row sm:items-center sm:justify-between">
          <div className="flex min-w-0 items-center gap-3">
            <span
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-600 text-white shadow-[0_4px_12px_-2px_rgba(5,150,105,0.4)]"
              aria-hidden="true"
            >
              <CheckCircle2 className="h-5 w-5" strokeWidth={2.3} />
            </span>
            <div className="min-w-0">
              <p className="text-[16px] font-bold tracking-[-0.01em] text-slate-900">Vehicle hired successfully</p>
              <p className="mt-0.5 text-[12.5px] text-slate-500">
                Challan <span className="font-mono font-semibold text-slate-800">{h.challan_number || '—'}</span> · Trip {tripNumber}
              </p>
            </div>
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-2">
            <Button
              variant="secondary"
              size="sm"
              icon={Download}
              loading={challanBusy}
              onClick={downloadChallan}
              className={`${SECONDARY_BTN} h-10 px-4 text-[13px] font-semibold`}
            >
              Challan
            </Button>
            {typeof navigator !== 'undefined' && navigator.canShare ? (
              <Button
                variant="secondary"
                size="sm"
                icon={Share2}
                loading={challanBusy}
                onClick={shareChallan}
                className={`${SECONDARY_BTN} h-10 px-4 text-[13px] font-semibold`}
              >
                Share
              </Button>
            ) : null}
            <Button
              variant="primary"
              size="sm"
              onClick={goToCanonicalMaster}
              className={`${PRIMARY_BTN} h-10 px-4 text-[13px] font-semibold`}
            >
              Back to Trip
            </Button>
          </div>
        </div>

        {/* ── Hire details + financial summary ──────────────────────────── */}
        <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_340px]">
          {/* Left: hire details */}
          <div className="grid gap-5">
            <SectionCard
              title="Hire Details"
              subtitle={`Recorded on trip ${tripNumber}`}
              icon={Truck}
              iconClassName="!bg-[#EEF2FF] !text-[#4F46E5]"
              className={CARD_SURFACE}
              bodyClass="p-5"
            >
              <dl className="grid grid-cols-2 gap-x-4 gap-y-2.5">
                <DetailRow label="Vehicle" value={h.vehicle?.vehicle_number} />
                <DetailRow
                  label="Vehicle Type"
                  value={[h.vehicle?.vehicle_type, h.vehicle?.vehicle_name].filter(Boolean).join(' · ') || '—'}
                />
                <DetailRow label="Vendor" value={h.vendor?.owner_name} />
                <DetailRow label="Driver" value={h.driver?.driver_name} />
                <DetailRow label="Billing To" value={humanize(h.billing_to)} />
                <DetailRow label="Business Model" value={humanize(h.business_model)} />
                <DetailRow label="Rate As Per" value={humanize(h.rate_basis)} />
              </dl>
            </SectionCard>

            {/* ── Vendor Payment ─────────────────────────────────────────── */}
            <SectionCard
              title="Vendor Payment"
              subtitle="Current trip payable — separate from vendor ledger"
              icon={Receipt}
              iconClassName="!bg-teal-50 !text-teal-600"
              className={CARD_SURFACE}
              bodyClass="p-5"
            >
              <dl className="grid grid-cols-2 gap-x-4 gap-y-2.5">
                <DetailRow label="Net Vendor Payable" value={inr(h.net_vendor_payable)} />
                <DetailRow label="Paid" value={inr(h.paid_amount || 0)} />
                <DetailRow
                  label="Balance"
                  value={inr(Number(h.net_vendor_payable || 0) - Number(h.paid_amount || 0))}
                />
                <DetailRow label="Payment Status" value={h.payment_status || 'Pending'} />
              </dl>
              <div className="mt-3">
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => navigate('/admin/settlements')}
                >
                  Make Transaction
                </Button>
              </div>
              {Array.isArray(h.payment_history) && h.payment_history.length ? (
                <div className="mt-3 space-y-1.5">
                  <p className="text-[10.5px] font-bold uppercase tracking-wider text-bt-ink-3">
                    Payment History
                  </p>
                  {h.payment_history.map((p, index) => (
                    <div key={p?.id ?? p?.date ?? index} className="flex items-center justify-between text-[12.5px]">
                      <span className="text-bt-ink-2">{p?.date || '—'} · {p?.type || p?.description || '—'}</span>
                      <span className="font-medium text-bt-navy">{inr(p?.amount)}</span>
                    </div>
                  ))}
                </div>
              ) : null}
            </SectionCard>
          </div>

          {/* Right: financial summary */}
          <div className="space-y-5">
            <SectionCard
              title="Hire Financial Summary"
              subtitle="Gross − Commission = Net Vendor Payable"
              icon={Percent}
              iconClassName="!bg-[#FFFBEB] !text-[#D97706]"
              className={CARD_SURFACE}
              bodyClass="p-5"
            >
              <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-4">
                <dl className="space-y-1">
                  <MoneyLine label="Gross Hire" value={h.gross_hire} />
                  <MoneyLine
                    label="Commission"
                    value={h.commission_amount}
                    prefix="−"
                    tone="muted"
                    caption={
                      h.commission_type === 'fixed'
                        ? `Fixed ${inr(h.commission_rate)}`
                        : `${amount(h.commission_rate)}%`
                    }
                  />
                  <div className="my-3 h-px w-full bg-slate-200/80"></div>
                  <div className="flex items-center justify-between gap-3 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-3">
                    <p className="text-[10.5px] font-bold uppercase tracking-[0.1em] text-emerald-700">Net Vendor Payable</p>
                    <p className="shrink-0 text-[19px] font-bold tabular-nums text-emerald-700">{inr(h.net_vendor_payable)}</p>
                  </div>
                </dl>
              </div>
            </SectionCard>

            {/* ── Next operational action ─────────────────────────────────── */}
            <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-slate-200/80 bg-white px-4 py-3 shadow-[0_1px_3px_rgba(15,23,42,0.06),0_8px_24px_-12px_rgba(15,23,42,0.08)]">
              <span className="text-[12px] font-semibold text-bt-ink-2">Next step</span>
              <StatusBadge status="ASSIGNED" label="VEHICLE HIRED" tone="success" />
              <span className="text-bt-ink-3">→</span>
              <StatusBadge
                status={success.next_operational?.status}
                label={success.next_operational?.label || 'Waiting for loading'}
                tone="warning"
              />
            </div>
          </div>
        </div>
      </div>
    );
  }

  /* ═══════════════════════════════════════════════════════════════════════
     BLOCKED — the trip is not in a hire-ready state, or already has a hire
     ═══════════════════════════════════════════════════════════════════════ */
  // `can_hire` is false as soon as a hire exists, which is precisely when EDIT
  // mode is the right action — so an existing hire routes to the same form
  // rather than a dead end. Without ?edit=1 the page behaves exactly as before.
  if (!context.can_hire && !editMode) {
    return (
      <>
        {!embedded ? (
          <div className="mb-4 flex items-center gap-2">
            <Button
              variant="ghost"
              size="sm"
              onClick={goToCanonicalMaster}
              className="inline-flex items-center gap-1.5 text-[12.5px] font-medium text-bt-ink-2 transition-colors hover:text-bt-navy"
            >
              <ArrowLeft className="h-3.5 w-3.5" strokeWidth={2.2} />
              Back to Trip
            </Button>
            <span className="text-bt-ink-3/50">/</span>
            <span className="font-mono text-[13px] font-semibold text-bt-navy">{tripNumber}</span>
          </div>
        ) : null}
        <SectionCard className={CARD_SURFACE} bodyClass="p-5">
          <BlankState
            title={alreadyHired ? 'A vehicle has already been hired for this trip' : 'Vehicle hiring is not available'}
            subtitle={context.blocked_reason}
            action={(
              <div className="flex flex-wrap items-center justify-center gap-2">
                <Button variant="primary" size="sm" onClick={goToCanonicalMaster}>
                  Back to Trip
                </Button>
                {/* The agreed hire can still be corrected — through this same
                    form, which UPDATEs the one hire rather than adding one. */}
                {alreadyHired ? (
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => { if (editPath) navigate(editPath); }}
                  >
                    Edit Vehicle Hire
                  </Button>
                ) : null}
              </div>
            )}
          />
        </SectionCard>
      </>
    );
  }

  /* ═══════════════════════════════════════════════════════════════════════
     THE FORM
     ═══════════════════════════════════════════════════════════════════════ */

  const documents = vehicleDetail?.documents || context.documents || {};
  const documentList = asArray(documents.documents);
  const expiredCritical = asArray(documents.expired_critical).filter(Boolean);
  const expiringSoon = asArray(documents.expiring_soon).filter(Boolean);
  const warningDays = (() => {
    const candidate = Number(documents.warning_days ?? catalogue?.document_warning_days ?? 30);
    return Number.isFinite(candidate) && candidate > 0 ? candidate : 30;
  })();

  const rateBasis = asArray(catalogue?.rate_basis).find((b) => b?.value === form.rate_basis);

  // The effective rate label follows the selected basis ("Rate Per Ton" for
  // Per Ton), so the field never says "rate" when it means something else.
  const rateLabel = rateBasis?.rateLabel || 'Vehicle Hire Rate';
  const needsQuantity = rateBasis?.mode === 'RATE_QUANTITY';

  const canSubmit =
    !!form.vehicle_id && !!form.vendor_id && !!form.driver_id && !!form.billing_to
    && form.rate_value !== '' && (localGross !== null)
    && (expiredCritical.length === 0 || form.documents_expired_ack)
    && !saving && !previewing
    && (vehicleDetail?.readiness?.canHire ?? vehicleDetail?.usable !== false)
    && (driverDetail?.readiness?.canHire ?? driverDetail?.usable !== false);

  // ── Compact info display for selected vehicle/vendor/driver ──────────────
  const vehicleInfo = vehicleDetail?.vehicle;
  const vendorInfo = vendorDetail;
  const driverInfo = driverDetail?.driver;

  // ── Spec-exact derived values ─────────────────────────────────────────
  const bookingNumber = tripNumber;
  const customerName = context.customer?.name || '—';
  const tripDate = fmtDate(trip.trip_date);
  const pickupLocation = trip.pickup_location || '—';
  const dropLocation = trip.drop_location || '—';
  const distanceKmNumber = trip.distance_km != null ? Number(trip.distance_km) : null;
  const distanceKm = distanceKmNumber != null && Number.isFinite(distanceKmNumber)
    ? distanceKmNumber
    : null;

  // Live hire status pill (derived from stored state)
  const hireStatus = editMode
    ? { label: 'Vehicle hired', tone: 'success', dot: 'bg-emerald-500' }
    : context.existing_hire
      ? { label: 'Vehicle hired', tone: 'success', dot: 'bg-emerald-500' }
      : form.vehicle_id
        ? { label: 'Vehicle assigned', tone: 'success', dot: 'bg-emerald-500' }
        : { label: 'Waiting for vehicle', tone: 'warning', dot: 'bg-[#F59E0B]' };

  // Gross / commission / net from live server preview (falls back to local)
  const grossHire = money?.gross_hire ?? localGross ?? 0;
  const commissionAmount = money?.commission_amount ?? 0;
  const netVendorPayable = money?.net_vendor_payable ?? Math.max(0, grossHire - commissionAmount);

  // Unit label (trip / ton / km / day)
  const unit = rateBasis?.unit || 'trip';
  const quantity = form.rate_quantity;

  // Commission type label (percentage / fixed amount / no commission)
  const commissionType = form.commission_type;
  const typeLabel = commissionType === 'NO_COMMISSION'
    ? 'No commission'
    : commissionType === 'FIXED'
      ? 'Fixed amount'
      : 'Percentage';

  const commissionTypeOptions = asArray(catalogue?.commission_types).length
    ? asArray(catalogue?.commission_types)
      .filter(Boolean)
      .map((o) => ({ value: o?.value, label: o?.label || o?.value }))
    : [
      { value: 'PERCENTAGE', label: 'Percentage' },
      { value: 'FIXED', label: 'Fixed Amount' },
      { value: 'NO_COMMISSION', label: 'No Commission' },
    ];

  // ── Business model override support ─────────────────────────────────────
  const canOverrideBusinessModel = !!(catalogue?.can_override_business_model);
  const effectiveBusinessModel = businessModelOverride || businessModel;

  // Override business model for authorized users only
  const toggleBusinessModelOverride = () => {
    if (!canOverrideBusinessModel) return;
    setBusinessModelOverride(prev => prev ? null : (businessModel === 'COMMISSION' ? 'CONTRACT' : 'COMMISSION'));
  };

  const headerStatusTone =
    hireStatus.tone === 'success'
      ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
      : 'border-[#FDE68A] bg-[#FFFBEB] text-[#B45309]';

  const heroStatusDotClass =
    hireStatus.tone === 'success'
      ? 'bg-emerald-400 shadow-[0_0_0_3px_rgba(52,211,153,0.18)]'
      : hireStatus.tone === 'warning'
        ? 'bg-[#F59E0B] shadow-[0_0_0_3px_rgba(245,158,11,0.18)]'
        : 'bg-sky-400 shadow-[0_0_0_3px_rgba(56,189,248,0.18)]';

  const heroContractTag = [
    effectiveBusinessModel || businessModel,
    form.billing_to ? humanize(form.billing_to) : null,
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <>
      {/* ── Unified page header + trip context hero (two-tier) ────────── */}
      <section
        className={`mb-6 overflow-hidden rounded-2xl shadow-lg shadow-slate-900/10 ${
          embedded
            ? 'border border-white/10'
            : 'border border-slate-200/80 bg-white'
        }`}
      >
        {!embedded ? (
          <div className="border-b border-slate-100 bg-white px-4 py-4 sm:px-6 sm:py-5">
            <nav
              aria-label="Breadcrumb"
              className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11.5px] text-slate-500"
            >
              <button
                type="button"
                onClick={goToCanonicalMaster}
                className="inline-flex items-center gap-1.5 font-medium text-slate-600 transition-colors duration-150 hover:text-slate-900"
              >
                <ArrowLeft className="h-3.5 w-3.5" strokeWidth={2.2} />
                Back to Trip
              </button>
              <span className="text-slate-300">/</span>
              <span>Operations</span>
              <span className="text-slate-300">/</span>
              <span>Trips</span>
              <span className="text-slate-300">/</span>
              <span className="font-mono font-semibold text-slate-700">{bookingNumber}</span>
              <span className="text-slate-300">/</span>
              <span className="font-semibold text-slate-800">Hire vehicle</span>
            </nav>

            <div className="mt-3.5 flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
              <div className="min-w-0">
                <h1 className="text-2xl font-bold tracking-tight text-slate-900">Hire vehicle</h1>
                <p className="mt-1 text-[13px] leading-relaxed text-slate-500">
                  Assign a vehicle and record the vendor hire terms for this trip.
                </p>
              </div>
              <div className="flex shrink-0 flex-wrap items-center gap-2">
                <span
                  className={`inline-flex h-10 items-center gap-2 rounded-full border px-3.5 text-[12px] font-semibold shadow-[0_1px_2px_rgba(15,23,42,0.03)] ${headerStatusTone}`}
                >
                  <span className={`h-2 w-2 rounded-full ${hireStatus.dot}`} />
                  {hireStatus.label}
                </span>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={saveDraft}
                  className="h-10 rounded-xl !border-slate-200 !bg-white px-4 text-[12.5px] font-semibold !text-slate-700 !shadow-none transition-all duration-150 ease-out hover:!border-slate-300 hover:!bg-slate-50 hover:!text-slate-900 active:scale-[0.99]"
                >
                  Save draft
                </Button>
                <Button
                  variant="primary"
                  size="sm"
                  icon={Truck}
                  loading={saving}
                  disabled={!canSubmit}
                  onClick={handleSubmit}
                  className={`${HEADER_SAVE_BTN} h-10 rounded-xl px-4 text-[12.5px] font-semibold`}
                >
                  {saving
                    ? (editMode ? 'Saving…' : 'Hiring…')
                    : (editMode ? 'Save changes' : 'Save vehicle hire')}
                </Button>
              </div>
            </div>
          </div>
        ) : null}

        {/* ── Trip context: deep navy executive hero banner ─────────────── */}
        <div
          role="region"
          aria-label="Trip context"
          className="relative isolate overflow-hidden bg-gradient-to-br from-slate-900 via-[#0F172A] to-[#1E1B4B] px-4 py-5 text-white ring-1 ring-inset ring-white/10 sm:px-6 sm:py-6"
        >
          <div
            className="pointer-events-none absolute inset-0 -z-10"
            style={{
              backgroundImage:
                'radial-gradient(120% 120% at 100% 0%, rgba(99,102,241,0.30) 0%, rgba(15,23,42,0) 55%)',
            }}
            aria-hidden="true"
          />
          <div
            className="pointer-events-none absolute inset-0 -z-10"
            style={{
              backgroundImage:
                'radial-gradient(60% 80% at 0% 100%, rgba(245,158,11,0.10) 0%, rgba(15,23,42,0) 60%)',
            }}
            aria-hidden="true"
          />

          <div className="flex flex-col gap-4 xl:flex-row xl:items-start xl:justify-between">
            <div className="min-w-0">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Consignment / Party
              </p>
              <div className="mt-1 flex flex-wrap items-center gap-2.5">
                <h2 className="truncate text-xl font-semibold tracking-[-0.01em] text-white">
                  {customerName}
                </h2>
                {heroContractTag ? (
                  <span className="inline-flex items-center rounded-md border border-white/10 bg-white/[0.06] px-2 py-0.5 text-[9.5px] font-semibold uppercase tracking-[0.12em] text-slate-300 backdrop-blur-sm">
                    {heroContractTag}
                  </span>
                ) : null}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex h-8 items-center gap-1.5 rounded-full border border-white/10 bg-white/5 px-3 text-[11.5px] font-medium text-slate-200 backdrop-blur-sm">
                <span className="text-[9.5px] font-semibold uppercase tracking-[0.12em] text-slate-400">
                  Order
                </span>
                <span className="font-mono font-semibold text-white">{bookingNumber}</span>
              </span>
              <span className="inline-flex h-8 items-center gap-1.5 rounded-full border border-white/10 bg-white/5 px-3 text-[11.5px] font-medium text-slate-200 backdrop-blur-sm">
                <CalendarDays className="h-3.5 w-3.5 text-slate-400" strokeWidth={2.1} />
                {tripDate}
              </span>
              <span className="inline-flex h-8 items-center gap-2 rounded-full border border-white/10 bg-white/5 px-3 text-[11.5px] font-medium text-slate-100 backdrop-blur-sm">
                <span className={`h-1.5 w-1.5 rounded-full ${heroStatusDotClass}`} />
                {hireStatus.label}
              </span>
            </div>
          </div>

          {/* Full-width route visualizer */}
          <div className="mt-5 flex flex-col gap-3 rounded-xl border border-white/10 bg-white/[0.04] px-4 py-3.5 sm:px-5 lg:flex-row lg:items-center">
            <div className="flex shrink-0 items-center gap-3">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-[#F59E0B]/30 bg-[#F59E0B]/15 text-[#FCD34D] shadow-[0_0_0_4px_rgba(245,158,11,0.08)]">
                <MapPin className="h-4 w-4" strokeWidth={2.2} />
              </span>
              <div className="min-w-0">
                <p className="text-[9.5px] font-semibold uppercase tracking-[0.16em] text-slate-400">
                  Pickup
                </p>
                <p className="truncate text-base font-semibold leading-snug text-white">
                  {pickupLocation}
                </p>
              </div>
            </div>

            <div className="relative flex min-h-[28px] min-w-0 flex-1 items-center lg:mx-6" aria-hidden="true">
              <span className="absolute inset-x-0 top-1/2 border-t border-dashed border-slate-600" />
              <span className="absolute left-1/2 top-1/2 inline-flex -translate-x-1/2 -translate-y-1/2 items-center gap-1.5 whitespace-nowrap rounded-full border border-slate-600/80 bg-slate-800 px-3 py-1 text-xs font-semibold tabular-nums text-[#FCD34D] shadow-sm">
                {distanceKm != null ? `${distanceKm} km` : '— km'}
                <ArrowRight className="h-3 w-3" strokeWidth={2.4} />
              </span>
            </div>

            <div className="flex shrink-0 items-center gap-3 lg:justify-end">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-emerald-400/30 bg-emerald-400/15 text-emerald-300 shadow-[0_0_0_4px_rgba(52,211,153,0.08)]">
                <MapPin className="h-4 w-4" strokeWidth={2.2} />
              </span>
              <div className="min-w-0 lg:text-right">
                <p className="text-[9.5px] font-semibold uppercase tracking-[0.16em] text-slate-400">
                  Drop
                </p>
                <p className="truncate text-base font-semibold leading-snug text-white">
                  {dropLocation}
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ── Compact status bar (embedded only) ───────────────────────────── */}
      {embedded ? (
        <section
          aria-label="Vehicle hire status"
          className={`${CARD_SURFACE} mb-5 flex flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-5`}
        >
          <div className="min-w-0">
            <p className="text-[10.5px] font-bold uppercase tracking-[0.14em] text-slate-400">
              {editMode ? 'Editing existing hire' : 'Vehicle Hire'}
            </p>
            <p className="mt-0.5 text-[13px] font-semibold text-slate-800">
              {editMode
                ? `Updating the hire on ${tripNumber} — this does not create a second one.`
                : `Engage a vehicle for ${tripNumber}${context.customer?.name ? ` · ${context.customer.name}` : ''}.`}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge
              status={trip.status}
              label={
                editMode
                  ? 'VEHICLE HIRED'
                  : (isHireReady ? 'WAITING FOR VEHICLE' : trip.status?.replace(/_/g, ' '))
              }
              tone={editMode ? 'success' : 'warning'}
            />
            <Button
              variant="primary"
              size="sm"
              icon={Truck}
              loading={saving}
              disabled={!canSubmit}
              onClick={handleSubmit}
              className={`${PRIMARY_BTN} h-10 px-4 text-[13px] font-semibold`}
            >
              {saving
                ? (editMode ? 'Saving…' : 'Hiring…')
                : (editMode ? 'Save Changes' : 'Hire Vehicle')}
            </Button>
          </div>
        </section>
      ) : null}

      {/* ── Main content: 2-column grid ───────────────────────────────────── */}
      <div className="grid gap-6 lg:grid-cols-12">
        {/* LEFT COLUMN — form sections */}
        <div className="min-w-0 space-y-5 lg:col-span-8">
          {/* ── Card 1: Vehicle & crew ── */}
          <SectionCard
            title="Vehicle & crew"
            subtitle="Select the vehicle, vendor and driver from existing master records."
            icon={Truck}
            iconClassName="!bg-[#EEF2FF] !text-[#4F46E5]"
            className={`${CARD_SURFACE} !overflow-visible`}
            bodyClass="p-5"
          >
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {/* Vehicle number */}
              <HireEntityCombobox
                id="vh-vehicle"
                kind="vehicle"
                label="Vehicle number"
                required
                loading={lookupsLoading || detailLoading}
                value={form.vehicle_id}
                selectedOption={selectedVehicleOption}
                options={asArray(vehicles).filter(Boolean).map((v) => ({ id: v.vehicle_id, ...v }))}
                onSearch={searchVehicles}
                onSelect={selectVehicle}
                onClear={clearVehicle}
                error={fieldErrors.vehicle_id}
                placeholder="Search by number, type or name"
                emptyLabel="No vehicles found"
                hint={vehicleDetail?.vehicle?.vehicle_type ? `Vehicle Type: ${vehicleDetail.vehicle.vehicle_type}` : undefined}
              />
              {/* Vehicle type */}
              <FormField label="Vehicle type" hint="From the vehicle master record">
                <AutoFilledBox value={vehicleDetail?.vehicle?.vehicle_type || '—'} />
              </FormField>
              {/* Vehicle size */}
              <FormField label="Vehicle size" hint="From the vehicle master record">
                <AutoFilledBox
                  value={
                    vehicleDetail?.vehicle?.capacity_kg
                      ? `${Number(vehicleDetail.vehicle.capacity_kg).toLocaleString('en-IN')} kg`
                      : vehicleDetail?.vehicle?.body_type
                        ? vehicleDetail.vehicle.body_type
                        : '—'
                  }
                />
              </FormField>
              {/* Vehicle vendor */}
              <SearchableSelect
                id="vh-vendor"
                label="Vehicle vendor"
                required
                loading={lookupsLoading || detailLoading}
                value={form.vendor_id}
                options={asArray(vendors).filter(Boolean).map((v) => ({ id: v.owner_id, ...v }))}
                onSearch={searchVendors}
                onSelect={selectVendor}
                error={fieldErrors.vendor_id}
                placeholder="Search by owner name or mobile"
                emptyLabel="No vendors found"
                formatOption={(o) => `${o?.owner_name || '—'}${o?.mobile ? ` · ${o.mobile}` : ''}`}
                formatSelected={(o) => `${o?.owner_name || '—'}${o?.mobile ? ` · ${o.mobile}` : ''}`}
                hint={vendorDetail?.mobile ? `Vendor Mobile: ${vendorDetail.mobile}` : undefined}
              />
              {/* Vendor mobile */}
              <FormField label="Vendor mobile" hint="From the vendor master record">
                <AutoFilledBox value={vendorDetail?.mobile || '—'} />
              </FormField>
              {/* Driver */}
              <HireEntityCombobox
                id="vh-driver"
                kind="driver"
                label="Driver"
                required
                loading={lookupsLoading || detailLoading}
                value={form.driver_id}
                selectedOption={selectedDriverOption}
                options={asArray(drivers).filter(Boolean).map((d) => ({ id: d.driver_id, ...d }))}
                onSearch={searchDrivers}
                onSelect={selectDriver}
                onClear={clearDriver}
                error={fieldErrors.driver_id}
                placeholder="Search by name or mobile"
                emptyLabel="No drivers found"
                hint={driverDetail?.driver?.mobile ? `Driver Mobile: ${driverDetail.driver.mobile}` : undefined}
              />
              {/* Driver mobile */}
              <FormField label="Driver mobile" hint="From the driver master record">
                <AutoFilledBox value={driverDetail?.driver?.mobile || '—'} />
              </FormField>
            </div>

            {/* Live readiness / blockers for the chosen vehicle & driver */}
            {vehicleDetail || driverDetail ? (
              <div className="mt-4 space-y-2">
                <ReadinessStripRow
                  kind="vehicle"
                  label="Vehicle"
                  title={formatPlate(vehicleDetail?.vehicle?.vehicle_number) || '—'}
                  readiness={vehicleDetail?.readiness}
                  detail={vehicleDetail}
                  onEdit={form.vehicle_id ? () => setInspectVehicleId(String(form.vehicle_id)) : undefined}
                />
                <ReadinessStripRow
                  kind="driver"
                  label="Driver"
                  title={driverDetail?.driver?.driver_name || driverDetail?.driver?.label || '—'}
                  readiness={driverDetail?.readiness}
                  detail={driverDetail}
                  onEdit={form.driver_id ? () => setInspectDriverId(String(form.driver_id)) : undefined}
                />
              </div>
            ) : null}
          </SectionCard>

          {/* ── Card 2: Vehicle document validity ── */}
          <SectionCard
            title="Vehicle document validity"
            subtitle="Expiry status from the selected vehicle's master record."
            action={
              <div className="hidden items-center gap-3 sm:flex">
                {[
                  ['Valid', 'bg-emerald-500'],
                  ['Expiring soon', 'bg-[#F59E0B]'],
                  ['Expired', 'bg-rose-500'],
                ].map(([label, dot]) => (
                  <span key={label} className="inline-flex items-center gap-1.5 text-[10.5px] font-medium text-slate-500">
                    <span className={`h-1.5 w-1.5 rounded-full ${dot}`} />
                    {label}
                  </span>
                ))}
              </div>
            }
            icon={FileText}
            iconClassName="!bg-teal-50 !text-teal-600"
            titleClassName="!whitespace-normal !overflow-visible"
            className={CARD_SURFACE}
            bodyClass="p-5"
          >
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {documentList.map((doc, index) => {
                const safeDoc = doc || {};
                const rawStatus = String(safeDoc.status || '').toUpperCase();
                let statusKey = DOC_STATUS_STYLES[rawStatus] ? rawStatus : null;
                if (!statusKey && safeDoc.expiry_date) {
                  const expiry = new Date(safeDoc.expiry_date);
                  if (!Number.isNaN(expiry.getTime())) {
                    const today = new Date();
                    today.setHours(0, 0, 0, 0);
                    const daysUntil = Math.ceil((expiry - today) / (1000 * 60 * 60 * 24));
                    statusKey = daysUntil < 0 ? 'EXPIRED' : daysUntil <= warningDays ? 'EXPIRING_SOON' : 'VALID';
                  }
                }
                const statusMeta = DOC_STATUS_STYLES[statusKey] || DOC_STATUS_STYLES.NOT_RECORDED;
                return (
                  <div
                    key={safeDoc.key || safeDoc.code || `${safeDoc.label || 'document'}-${index}`}
                    className={`rounded-xl border border-l-4 border-slate-200/80 ${statusMeta.accent} bg-white p-3.5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] transition-all duration-150 ease-out hover:-translate-y-0.5 hover:shadow-md`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <p className="min-w-0 text-[9.5px] font-bold uppercase leading-snug tracking-[0.08em] text-slate-500">
                        {safeDoc.label || 'Document'}
                      </p>
                      <span className={`inline-flex shrink-0 items-center whitespace-nowrap rounded-full border px-2 py-0.5 text-[9.5px] font-bold ${statusMeta.pill}`}>
                        {statusMeta.label}
                      </span>
                    </div>
                    <p className="mt-2 text-[13px] font-semibold tabular-nums text-slate-800">
                      {safeDoc.expiry_date ? fmtDate(safeDoc.expiry_date) : <span className="font-normal text-slate-400">—</span>}
                    </p>
                  </div>
                );
              })}
              {documentList.length === 0 ? (
                <div className="col-span-full rounded-xl border border-dashed border-slate-300 bg-slate-50/70 py-8 text-center">
                  <p className="text-[13px] text-slate-500">Select a vehicle to see its document expiries</p>
                </div>
              ) : null}
            </div>

            {/* An expired critical document is never silently hired. */}
            {expiredCritical.length > 0 ? (
              <div className="mt-3 rounded-xl border border-rose-200 bg-rose-50 p-3.5">
                <div className="flex items-start gap-2.5">
                  <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" strokeWidth={2.1} />
                  <div className="min-w-0">
                    <p className="text-[12.5px] font-bold text-rose-800">Vehicle document expired</p>
                    <ul className="mt-1 space-y-0.5">
                      {expiredCritical.map((d) => (
                        <li key={d.key} className="text-[11.5px] text-rose-700">
                          {d.label} expired: <strong>{fmtDate(d.expiry_date)}</strong>
                          {d.days_remaining !== null && d.days_remaining !== undefined
                            ? ` (${Math.abs(d.days_remaining)} days ago)`
                            : ''}
                        </li>
                      ))}
                    </ul>
                    {catalogue?.can_override_expired_documents ? (
                      <label className="mt-2 flex cursor-pointer items-start gap-2 rounded-lg border border-rose-200 bg-white p-2.5 text-[11.5px] leading-relaxed text-slate-700">
                        <input
                          type="checkbox"
                          checked={form.documents_expired_ack}
                          onChange={(e) => setField('documents_expired_ack', e.target.checked)}
                          className="mt-0.5 h-3.5 w-3.5 shrink-0 accent-rose-600"
                        />
                        <span>I acknowledge this vehicle is being hired with an expired critical document.</span>
                      </label>
                    ) : (
                      <p className="mt-2 rounded-lg border border-rose-200 bg-white p-2.5 text-[11.5px] leading-relaxed text-rose-800">
                        A <strong>{asArray(catalogue?.expired_document_override_roles).join(' or ') || 'authorised'}</strong>{' '}
                        account is required to hire a vehicle with an expired critical document.
                      </p>
                    )}
                  </div>
                </div>
              </div>
            ) : null}

            {expiringSoon.length > 0 ? (
              <div className="mt-3 rounded-xl border border-[#FDE68A] bg-[#FFFBEB] p-3">
                <div className="flex items-start gap-2.5">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#B45309]" strokeWidth={2.1} />
                  <div className="min-w-0 text-[11.5px] text-[#92400E]">
                    <p className="font-bold">Expiring soon</p>
                    <p className="mt-0.5">
                      {expiringSoon
                        .map((d) => `${d.label} on ${fmtDate(d.expiry_date)}`)
                        .join(' · ')}
                    </p>
                  </div>
                </div>
              </div>
            ) : null}

            <p className="mt-3 text-[10.5px] leading-relaxed text-slate-500">
              Expiry alerts appear when a document is due within {warningDays} days.
            </p>
          </SectionCard>

          {/* ── Card 3: Billing arrangement ── */}
          <SectionCard
            title="Billing arrangement"
            subtitle="Who is billed for this trip? The business model follows automatically."
            icon={Building2}
            iconClassName="!bg-[#EFF6FF] !text-[#2563EB]"
            className={CARD_SURFACE}
            bodyClass="p-5"
          >
            {/* 4 selectable cards */}
            <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
              {asArray(catalogue?.billing_to).map((opt) => {
                if (!opt || opt.value == null) return null;
                const selected = form.billing_to === opt.value;
                const model = businessModelForBillingTo(opt.value);
                return (
                  <button
                    key={opt.value}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    onClick={() => {
                      setField('billing_to', opt.value);
                      if (canOverrideBusinessModel) setBusinessModelOverride(null);
                    }}
                    className={[
                      'group relative flex flex-col items-start gap-2.5 rounded-xl border p-3.5 text-left transition-all duration-150 ease-out',
                      'hover:-translate-y-0.5 active:scale-[0.99] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] focus-visible:ring-offset-2',
                      selected
                        ? 'border-[#4F46E5] bg-[#EEF2FF]/70 shadow-[0_6px_16px_-8px_rgba(79,70,229,0.35)] ring-1 ring-[#4F46E5]/20'
                        : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-white hover:shadow-sm',
                    ].join(' ')}
                  >
                    <div className="flex w-full items-start justify-between gap-2">
                      <span
                        className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border transition-colors ${
                          selected
                            ? 'border-[#C7D2FE] bg-white text-[#4F46E5]'
                            : 'border-slate-200 bg-slate-50 text-slate-400 group-hover:text-slate-600'
                        }`}
                      >
                        <Building2 className="h-4 w-4" strokeWidth={2.1} />
                      </span>
                      {selected ? (
                        <span
                          className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#4F46E5] text-white shadow-sm"
                          aria-hidden="true"
                        >
                          <Check className="h-3 w-3" strokeWidth={3} />
                        </span>
                      ) : (
                        <span className="h-5 w-5 shrink-0 rounded-full border border-slate-200 bg-white" aria-hidden="true" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <p className="text-[12.5px] font-bold leading-tight text-slate-900">{opt.label}</p>
                      <span
                        className={`mt-1.5 inline-flex items-center rounded-full border px-2 py-0.5 text-[9px] font-bold uppercase tracking-wider ${
                          selected
                            ? 'border-[#C7D2FE] bg-white text-[#4338CA]'
                            : 'border-slate-200 bg-slate-50 text-slate-500'
                        }`}
                      >
                        {model || '—'}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
            {fieldErrors.billing_to ? (
              <p className="-mt-2 mb-3 text-[12px] font-medium text-rose-600" role="alert">
                {fieldErrors.billing_to}
              </p>
            ) : null}

            {/* Automatically determined business model callout */}
            <div className="rounded-xl border border-[#E0E7FF] bg-gradient-to-r from-[#EEF2FF]/70 to-[#F5F3FF]/70 p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex min-w-0 items-start gap-3">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] border border-[#E0E7FF] bg-white text-[#4F46E5] shadow-sm" aria-hidden="true">
                    <Sparkles className="h-4 w-4" strokeWidth={2.1} />
                  </span>
                  <div className="min-w-0">
                    <p className="text-[10.5px] font-bold uppercase tracking-[0.12em] text-slate-500">
                      Automatically determined business model
                    </p>
                    <p className="mt-1 text-[12.5px] leading-relaxed text-slate-600">
                      {effectiveBusinessModel === 'COMMISSION'
                        ? 'Billing the vehicle vendor means Bihar Transport intermediates the load and earns a commission on the gross hire.'
                        : 'Billing any party other than the vehicle vendor means this hire is a contract arrangement; Bihar Transport\'s margin is contractual.'}
                    </p>
                  </div>
                </div>
                <span
                  className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-1 text-[10.5px] font-bold ${
                    effectiveBusinessModel === 'COMMISSION'
                      ? 'border-[#FDE68A] bg-[#FFFBEB] text-[#B45309]'
                      : 'border-[#A7F3D0] bg-emerald-50 text-emerald-700'
                  }`}
                >
                  <span className="h-1.5 w-1.5 rounded-full bg-current" aria-hidden="true" />
                  ↗ {effectiveBusinessModel || businessModel || '—'}
                </span>
              </div>
              {canOverrideBusinessModel ? (
                <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-[#E0E7FF] pt-3">
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={toggleBusinessModelOverride}
                    disabled={!canOverrideBusinessModel}
                    className="h-8 rounded-lg px-2.5 text-[11.5px] font-semibold text-[#4338CA] hover:bg-white"
                  >
                    Authorized override ✎
                  </Button>
                  {businessModelOverride !== null && (
                    <span className="inline-flex items-center gap-1 rounded-full border border-[#C7D2FE] bg-white px-2 py-0.5 text-[10px] font-bold text-[#4338CA]">
                      Override active
                    </span>
                  )}
                </div>
              ) : null}
            </div>
          </SectionCard>

          {/* ── Card 4: Rate & Commission ── */}
          <SectionCard
            title="Rate & Commission"
            subtitle="Set the rate basis, agreed rate and commission. Gross and net are calculated by the server."
            icon={Percent}
            iconClassName="!bg-[#FFFBEB] !text-[#D97706]"
            className={CARD_SURFACE}
            bodyClass="p-5"
          >
            <FormField label="Rate as per" required>
              <SegmentedControl
                name="Rate as per"
                value={form.rate_basis}
                onChange={(v) => setField('rate_basis', v)}
                options={asArray(catalogue?.rate_basis).map((b) => ({
                  value: b?.value,
                  label: b?.shortLabel || b?.label || b?.value,
                }))}
                columns={4}
              />
            </FormField>

            <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
              <FormField label="Rate" required error={fieldErrors.rate_value} hint={`₹ per ${unit}`}>
                <div className="relative">
                  <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[13px] font-medium text-slate-400">₹</span>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    inputMode="decimal"
                    value={form.rate_value}
                    onChange={(e) => setField('rate_value', e.target.value)}
                    placeholder="0.00"
                    className={inputClass(Boolean(fieldErrors.rate_value), 'pl-8')}
                  />
                </div>
              </FormField>
              <FormField
                label="Quantity"
                required
                error={fieldErrors.rate_quantity}
                hint={rateBasis?.unit ? `Counted in ${rateBasis.unit}` : 'Number of trips'}
              >
                <div className="relative">
                  <input
                    type="number"
                    min="0"
                    step={needsQuantity ? '0.001' : '1'}
                    inputMode="decimal"
                    value={form.rate_quantity}
                    onChange={(e) => setField('rate_quantity', e.target.value)}
                    placeholder="0"
                    className={inputClass(Boolean(fieldErrors.rate_quantity), 'pr-16')}
                  />
                  <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[11.5px] font-semibold text-slate-400">
                    {rateBasis?.unit || 'trip'}
                  </span>
                </div>
              </FormField>
              <FormField label="Gross vehicle hire" hint="Rate × Quantity">
                <AutoFilledBox value={`₹${amount(grossHire)}`} hintLabel="Auto-filled" mono emphasize />
              </FormField>
              <FormField
                label="Commission type"
                required
              >
                <SegmentedControl
                  name="Commission type"
                  value={form.commission_type}
                  onChange={(v) => {
                    setField('commission_type', v);
                    if (v === 'NO_COMMISSION') setField('commission_rate', '0');
                  }}
                  options={commissionTypeOptions}
                  columns={3}
                />
              </FormField>
              <FormField
                label="Commission value"
                required
                error={fieldErrors.commission_rate}
                hint={
                  form.commission_type === 'NO_COMMISSION'
                    ? 'No commission on this hire'
                    : form.commission_type === 'FIXED'
                      ? 'Fixed rupee amount'
                      : 'Percentage of gross hire'
                }
              >
                <div className="relative">
                  <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 flex items-center text-[13px] font-medium text-slate-400">
                    {form.commission_type === 'FIXED' ? '₹' : <Percent className="h-3.5 w-3.5" strokeWidth={2.2} />}
                  </span>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    inputMode="decimal"
                    value={form.commission_rate}
                    onChange={(e) => setField('commission_rate', e.target.value)}
                    placeholder="0"
                    className={inputClass(Boolean(fieldErrors.commission_rate), 'pl-8')}
                  />
                </div>
              </FormField>
              <FormField label="Commission amount" hint="Calculated from commission type and value">
                <AutoFilledBox value={`₹${amount(commissionAmount)}`} hintLabel="Auto-filled" mono />
              </FormField>
            </div>

            {/* 3 quick-preset chips */}
            <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-3">
              <button
                type="button"
                onClick={() => {
                  setField('commission_type', 'PERCENTAGE');
                  setField('commission_rate', '5');
                }}
                className={PRESET_BTN}
              >
                5% of ₹{amount(grossHire)} → ₹{amount(Math.round(grossHire * 0.05))}
              </button>
              <button
                type="button"
                onClick={() => {
                  setField('commission_type', 'FIXED');
                  setField('commission_rate', form.commission_type === 'FIXED' ? form.commission_rate : String(money?.commission_amount ?? 0));
                }}
                className={PRESET_BTN}
              >
                Fixed commission → ₹{amount(money?.commission_amount ?? 0)}
              </button>
              <button
                type="button"
                onClick={() => {
                  setField('commission_type', 'NO_COMMISSION');
                  setField('commission_rate', '0');
                }}
                className={PRESET_BTN}
              >
                No commission → ₹0
              </button>
            </div>

            <div className="mt-4 rounded-xl border border-slate-200/80 bg-slate-50/70 p-4">
              <div className="flex items-center justify-between gap-4 border-b border-slate-200/80 py-2">
                <p className="text-[12px] text-slate-500">Gross vehicle hire</p>
                <p className="text-[13px] font-semibold tabular-nums text-slate-800">₹{amount(grossHire)}</p>
              </div>
              <div className="flex items-center justify-between gap-4 border-b border-slate-200/80 py-2">
                <p className="text-[12px] text-slate-500">Less: commission · {typeLabel}</p>
                <p className="text-[13px] font-semibold tabular-nums text-slate-800">− ₹{amount(commissionAmount)}</p>
              </div>
              <div className="mt-2 flex items-center justify-between gap-4 rounded-lg bg-white px-3 py-2.5 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
                <p className="text-[12px] font-bold text-slate-800">Net vendor payable</p>
                <p className="text-[15px] font-bold tabular-nums text-emerald-700">₹{amount(netVendorPayable)}</p>
              </div>
              <p className="mt-3 text-[10.5px] leading-relaxed text-slate-500">
                Gross hire − commission = net payable. Gross hire, commission earned, and vendor payable are saved separately for reporting.
              </p>
            </div>

            <p className="mt-3 text-[10.5px] leading-relaxed text-slate-500">
              For per ton pricing, enter a per ton rate and tonnage; the system calculates gross hire = rate × quantity. Percentage defaults to 5%; no commission sets the amount to ₹0.
            </p>
          </SectionCard>

          {/* ── Card 5: Remarks ── */}
          <SectionCard
            title="Remarks"
            subtitle="Internal hire notes for this trip."
            icon={StickyNote}
            iconClassName="!bg-slate-100 !text-slate-600"
            className={CARD_SURFACE}
            bodyClass="p-5"
          >
            <FormField label="Notes" hint="Internal hire notes">
              <textarea
                value={form.remarks}
                onChange={(e) => setField('remarks', e.target.value)}
                rows={3}
                maxLength={2000}
                placeholder="Add vehicle hire instructions or notes"
                className={TEXTAREA_BASE}
              />
            </FormField>
            <div className="mt-2 flex items-center justify-between text-[10.5px] text-slate-400">
              <span>Optional · visible to the operations team</span>
              <span className="tabular-nums">{(form.remarks || '').length}/2000</span>
            </div>
          </SectionCard>

          {/* ── Footer action bar ── */}
          <div className={`${CARD_SURFACE} px-4 py-3.5 sm:px-5`}>
            {saveError ? (
              <div className="mb-3 flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-[12.5px] text-rose-800" role="alert">
                <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={2.2} />
                <span className="min-w-0 flex-1">{saveError}</span>
                <button
                  type="button"
                  onClick={handleSubmit}
                  disabled={saving}
                  className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-rose-200 bg-white px-2 py-1 text-[11px] font-semibold text-rose-700 transition-colors hover:bg-rose-100 disabled:opacity-50"
                >
                  <RefreshCw className="h-3 w-3" strokeWidth={2.2} /> Retry
                </button>
                <button
                  type="button"
                  onClick={() => setSaveError(null)}
                  aria-label="Dismiss error"
                  className="rounded-md p-1 text-rose-500 transition-colors hover:bg-rose-100 hover:text-rose-700"
                >
                  <X className="h-3.5 w-3.5" strokeWidth={2.2} />
                </button>
              </div>
            ) : null}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex min-w-0 items-center gap-2.5">
                <span className={`h-2 w-2 shrink-0 rounded-full ${hireStatus.dot}`} />
                <div className="min-w-0">
                  <p className="truncate text-[12.5px] font-semibold text-slate-800">Order {bookingNumber}</p>
                  <p className="truncate text-[11px] text-slate-500">{hireStatus.label} · {customerName}</p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    const target = buildTripPath(trip.trip_id);
                    if (target) navigate(target);
                  }}
                  disabled={saving}
                  className={SECONDARY_BTN}
                >
                  Cancel
                </Button>
                <Button
                  variant="primary"
                  size="sm"
                  loading={saving}
                  disabled={!canSubmit}
                  onClick={handleSubmit}
                  className={`${PRIMARY_BTN} h-10 px-4 text-[13px] font-semibold`}
                >
                  {saving ? (editMode ? 'Saving…' : 'Hiring…') : 'Save hire →'}
                </Button>
              </div>
            </div>
          </div>
        </div>

        {/* RIGHT STICKY COLUMN — summary cards */}
        <div className="min-w-0 lg:col-span-4">
          <div className="space-y-5 lg:sticky lg:top-24 lg:z-10 lg:max-h-[calc(100vh-7rem)] lg:self-start lg:overflow-y-auto lg:overscroll-contain lg:pr-1 [scrollbar-width:thin]">
            {/* Hire summary */}
            <section className={`overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-[0_1px_3px_rgba(15,23,42,0.06),0_8px_24px_-12px_rgba(15,23,42,0.08)]`}>
              <header className="flex items-center justify-between gap-3 bg-gradient-to-r from-slate-900 via-slate-900 to-[#1E1B4B] px-5 py-4 text-white">
                <div className="flex min-w-0 items-center gap-3">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] bg-white/10 text-[#FCD34D]" aria-hidden="true">
                    <Receipt className="h-[18px] w-[18px]" strokeWidth={2.1} />
                  </span>
                  <div className="min-w-0">
                    <h2 className="text-[13px] font-bold uppercase tracking-[0.08em] text-white">Hire summary</h2>
                    <p className="text-[11px] text-slate-400">Live server calculation</p>
                  </div>
                </div>
                {previewing ? (
                  <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-white/15 bg-white/10 px-2 py-0.5 text-[10px] font-semibold text-slate-100">
                    <span className="h-3 w-3 animate-spin rounded-full border-2 border-white/40 border-t-white" aria-hidden="true" />
                    Calculating
                  </span>
                ) : (
                  <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-white/15 bg-white/10 px-2 py-0.5 text-[10px] font-semibold text-slate-100">
                    <span className={`h-1.5 w-1.5 rounded-full ${money ? 'bg-emerald-400' : 'bg-slate-400'}`} />
                    {money ? 'Live' : 'Awaiting inputs'}
                  </span>
                )}
              </header>
              <div className="p-5">
                <div className="divide-y divide-slate-100">
                  <div className="flex items-center justify-between gap-4 py-2">
                    <p className="text-[10.5px] font-semibold uppercase tracking-wider text-slate-400">Vehicle hire rate</p>
                    <p className="shrink-0 text-[12.5px] font-semibold tabular-nums text-slate-800">₹{amount(form.rate_value || 0)} / {unit}</p>
                  </div>
                  <div className="flex items-center justify-between gap-4 py-2">
                    <p className="text-[10.5px] font-semibold uppercase tracking-wider text-slate-400">Quantity</p>
                    <p className="shrink-0 text-[12.5px] font-semibold tabular-nums text-slate-800">{quantity || '0'} {unit}</p>
                  </div>
                  <div className="flex items-center justify-between gap-4 py-2">
                    <p className="text-[10.5px] font-semibold uppercase tracking-wider text-slate-400">Gross vehicle hire</p>
                    <p className="shrink-0 text-[12.5px] font-semibold tabular-nums text-slate-800">₹{amount(grossHire)}</p>
                  </div>
                  <div className="flex items-center justify-between gap-4 py-2">
                    <p className="text-[10.5px] font-semibold uppercase tracking-wider text-slate-400">Commission · {typeLabel}</p>
                    <p className="shrink-0 text-[12.5px] font-semibold tabular-nums text-slate-800">− ₹{amount(commissionAmount)}</p>
                  </div>
                </div>

                <div className="mt-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4">
                  <div className="flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-[10.5px] font-bold uppercase tracking-[0.1em] text-emerald-700">Net Vendor Payable</p>
                      <p className="mt-0.5 text-[11px] text-emerald-700/75">Gross hire − commission</p>
                    </div>
                    <p className="shrink-0 text-[21px] font-bold tabular-nums text-emerald-700">₹{amount(netVendorPayable)}</p>
                  </div>
                </div>

                {previewError ? (
                  <div className="mt-4 flex items-start gap-2 rounded-xl border border-[#FDE68A] bg-[#FFFBEB] px-3.5 py-2.5 text-[11.5px] leading-relaxed text-[#92400E]" role="alert">
                    <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" strokeWidth={2.2} />
                    <span className="min-w-0 flex-1">{previewError}</span>
                    <button
                      type="button"
                      onClick={() => setPreviewRetry((n) => n + 1)}
                      className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-[#FDE68A] bg-white px-2 py-1 text-[10.5px] font-semibold text-[#92400E] transition-colors hover:bg-[#FEF3C7]"
                    >
                      <RefreshCw className="h-3 w-3" strokeWidth={2.2} /> Retry
                    </button>
                    <button
                      type="button"
                      onClick={() => setPreviewError(null)}
                      aria-label="Dismiss preview error"
                      className="rounded-md p-1 text-[#B45309] transition-colors hover:bg-[#FEF3C7]"
                    >
                      <X className="h-3.5 w-3.5" strokeWidth={2.2} />
                    </button>
                  </div>
                ) : null}

                <div className="mt-5 border-t border-slate-200 pt-4">
                  <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-slate-400">Trip metadata</p>
                  <dl className="mt-2.5 space-y-2">
                    <div className="flex items-center justify-between gap-4">
                      <dt className="text-[10.5px] font-semibold uppercase tracking-wider text-slate-400">Business model</dt>
                      <dd className="text-[12px] font-bold text-slate-800">{effectiveBusinessModel || businessModel || '—'}</dd>
                    </div>
                    <div className="flex items-center justify-between gap-4">
                      <dt className="text-[10.5px] font-semibold uppercase tracking-wider text-slate-400">Billing to</dt>
                      <dd className="text-[12px] font-bold text-slate-800">{humanize(form.billing_to) || '—'}</dd>
                    </div>
                  </dl>
                </div>

                <p className="mt-4 text-[10.5px] leading-relaxed text-slate-500">
                  ⓘ Hiring this vehicle creates a vendor payable obligation; payout is recorded separately in the vendor payment ledger.
                </p>
              </div>
            </section>

            {/* Order reference */}
            <SectionCard
              title="Order reference"
              icon={Building2}
              iconClassName="!bg-[#FFFBEB] !text-[#B45309]"
              className={CARD_SURFACE}
              bodyClass="p-5"
            >
              <div className="divide-y divide-slate-100">
                <div className="flex items-center justify-between gap-4 pb-2.5">
                  <p className="text-[10.5px] font-semibold uppercase tracking-wider text-slate-400">Order number</p>
                  <p className="font-mono text-[12.5px] font-bold tabular-nums text-slate-800">{bookingNumber}</p>
                </div>
                <div className="flex items-center justify-between gap-4 py-2.5">
                  <p className="text-[10.5px] font-semibold uppercase tracking-wider text-slate-400">Customer</p>
                  <p className="truncate text-[12.5px] font-bold text-slate-800">{customerName}</p>
                </div>
                <div className="flex items-center justify-between gap-4 py-2.5">
                  <p className="text-[10.5px] font-semibold uppercase tracking-wider text-slate-400">Trip date</p>
                  <p className="text-[12.5px] font-bold tabular-nums text-slate-800">{tripDate}</p>
                </div>
              </div>
              <p className="mt-3 text-[10.5px] leading-relaxed text-slate-500">
                This vehicle hire will be linked to the order and trip record.
              </p>
            </SectionCard>
          </div>
        </div>
      </div>

      {/* ── Edit / Complete drawers for the selected vehicle & driver ───────── */}
      <VehicleDetailDrawer
        isOpen={inspectVehicleId != null}
        vehicleId={inspectVehicleId}
        onClose={() => setInspectVehicleId(null)}
        onChanged={handleDrawerChanged}
      />
      <DriverDetailDrawer
        isOpen={inspectDriverId != null}
        driverId={inspectDriverId}
        onClose={() => setInspectDriverId(null)}
        onChanged={handleDrawerChanged}
      />

      {/* ── Toast, in the console's existing style ───────────────────────── */}
      {toast ? (
        <div className="pointer-events-none fixed inset-x-0 bottom-6 z-50 flex justify-center px-4">
          <div
            role="status"
            className={`pointer-events-auto rounded-xl px-4 py-2.5 text-[13px] font-medium text-white shadow-lg ${
              toast.type === 'error' ? 'bg-red-500' : 'bg-emerald-600'
            }`}
          >
            {toast.message}
          </div>
        </div>
      ) : null}
    </>
  );
}

export { MoneyLine };
