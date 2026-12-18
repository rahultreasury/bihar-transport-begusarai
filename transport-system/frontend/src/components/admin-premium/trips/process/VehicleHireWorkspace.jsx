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
import { useNavigate, Link } from 'react-router-dom';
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
import QuotationEditor from '../../enquiries/QuotationEditor';

const asArray = (value) => (Array.isArray(value) ? value : []);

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

  /**
   * `editPath` — where "edit this hire" goes from HERE.
   *
   * The same pre-filled form has to be reachable from both hosts. `?edit=1` is
   * what selects it, and the workspace UPDATEs the one existing hire rather than
   * creating a second one. The canonical route is `/vehicle-hire`; the legacy
   * `/vehicle` route redirects here.
   */
  const editPath = `/admin/trips/${tripId}/vehicle-hire?edit=1`;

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

  // ── Money: the SERVER's answer, not the browser's ────────────────────────
  const [money, setMoney] = useState(null);
  const [previewError, setPreviewError] = useState(null);
  const [previewing, setPreviewing] = useState(false);

  // ── Save / success ───────────────────────────────────────────────────────
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState(null);
  const [fieldErrors, setFieldErrors] = useState({});
  const [success, setSuccess] = useState(null);
  const [toast, setToast] = useState(null);
  const [challanBusy, setChallanBusy] = useState(false);
  const [businessModelOverride, setBusinessModelOverride] = useState(null);
  const fetchedDetailsRef = useRef({ vehicle: null, driver: null, vendor: null });

  const showToast = useCallback((message, type = 'success') => {
    setToast({ message, type });
    setTimeout(() => setToast(null), 4000);
  }, []);

  const setField = useCallback((key, value) => {
    setForm((prev) => ({ ...prev, [key]: value }));
    setFieldErrors((prev) => (prev[key] ? { ...prev, [key]: null } : prev));
  }, []);

  /* ── Load the page context ──────────────────────────────────────────────── */
  const loadContext = useCallback(async () => {
    if (!tripId) {
      setLoadError('Trip ID is missing');
      setLoading(false);
      return;
    }
    setLoading(true);
    setLoadError(null);

    // Reset form and detail state immediately when tripId changes,
    // so the fetchPreselectedDetails effect sees clean state and doesn't
    // display stale data from the previous trip while the API response loads.
    setForm({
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
      const response = await vehicleHireAPI.getContext(tripId);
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
        setForm((prev) => ({
          ...prev,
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
        }));
        setSuccess(null);
        return;
      }

      // ── NEW HIRE: open on the trip's own resources and the policy defaults.
      // A prior trip's RATE is deliberately NOT carried over — one trip's rate
      // is not this trip's rate.
      const billingDefault =
        data.previous_terms?.billing_to
        || (data.can_hire ? 'CONSIGNOR' : '');

      setForm((prev) => ({
        ...prev,
        vehicle_id: data.assignment.vehicle_id != null ? String(data.assignment.vehicle_id) : '',
        vendor_id: data.assignment.vendor_id != null ? String(data.assignment.vendor_id) : '',
        driver_id: data.assignment.driver_id != null ? String(data.assignment.driver_id) : '',
        billing_to: billingDefault,
        rate_basis: data.catalogue?.default_rate_basis || 'FIXED',
        commission_type: data.catalogue?.default_commission_type || 'PERCENTAGE',
        commission_rate: String(data.catalogue?.default_commission_percentage ?? 5),
      }));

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
      setLoadError(err.response?.data?.message || err.message || 'Failed to load trip');
    } finally {
      setLoading(false);
    }
  }, [tripId, editMode]);

  useEffect(() => {
    loadContext();
  }, [loadContext]);

  // Fetch details for pre-selected items after context loads
  useEffect(() => {
    const fetchPreselectedDetails = async () => {
      if (form.vehicle_id && fetchedDetailsRef.current.vehicle !== form.vehicle_id) {
        try {
          const res = await vehicleHireAPI.getVehicle(form.vehicle_id);
          const detail = res.data?.data;
          if (detail) {
            setVehicleDetail(detail);
            fetchedDetailsRef.current.vehicle = form.vehicle_id;
            if (detail.vendor && fetchedDetailsRef.current.vendor !== detail.vendor.owner_id) {
              setVendorDetail(detail.vendor);
              fetchedDetailsRef.current.vendor = detail.vendor.owner_id;
            }
            if (detail.driver && fetchedDetailsRef.current.driver !== detail.driver.driver_id) {
              setDriverDetail({ driver: detail.driver });
              fetchedDetailsRef.current.driver = detail.driver.driver_id;
            }
          }
        } catch (err) {
          console.error('Failed to fetch preselected vehicle details:', err);
        }
      } else if (form.driver_id && !form.vehicle_id && fetchedDetailsRef.current.driver !== form.driver_id) {
        try {
          const res = await vehicleHireAPI.getDriver(form.driver_id);
          const detail = res.data?.data;
          if (detail) {
            setDriverDetail(detail);
            fetchedDetailsRef.current.driver = form.driver_id;
          }
        } catch (err) {
          console.error('Failed to fetch preselected driver details:', err);
        }
      } else if (form.vendor_id && !form.vehicle_id && fetchedDetailsRef.current.vendor !== form.vendor_id) {
        try {
          const res = await vehicleHireAPI.getVendor(form.vendor_id);
          const detail = res.data?.data;
          if (detail?.vendor) {
            setVendorDetail(detail.vendor);
            fetchedDetailsRef.current.vendor = form.vendor_id;
          }
        } catch (err) {
          console.error('Failed to fetch preselected vendor details:', err);
        }
      }
    };
    if (!loading && context) {
      fetchPreselectedDetails();
    }
  }, [loading, context, form.vehicle_id, form.driver_id, form.vendor_id]);

  /* ── Load the searchable selectors from the existing masters ────────────── */
  const lookupsReqRef = useRef(0);
  const loadLookups = useCallback(async (search = '') => {
    const reqId = lookupsReqRef.current + 1;
    lookupsReqRef.current = reqId;
    setLookupsLoading(true);
    try {
      // `trip_id` is what makes the server annotate and rank for THIS pickup —
      // vacant vehicles and drivers first, each labelled AVAILABLE / BUSY /
      // CONFLICT / UNAVAILABLE against the consignment being booked.
      const response = await vehicleHireAPI.getLookups({ search, limit: 25, tripId: tripId || undefined });
      if (reqId !== lookupsReqRef.current) return; // stale response
      if (response?.data?.success) {
        const d = response.data.data && typeof response.data.data === 'object'
          ? response.data.data
          : {};
        setVehicles(asArray(d.vehicles));
        setVendors(asArray(d.vendors));
        setDrivers(asArray(d.drivers));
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
  }, [showToast, tripId]);

  useEffect(() => {
    loadLookups('');
  }, [loadLookups]);

  /* ── Selecting a vehicle: real detail + auto-populated vendor ───────────── */
  const selectVehicle = useCallback(async (opt, source = 'user') => {
    if (opt?.id == null) return;
    setField('vehicle_id', String(opt.id));
    setDetailLoading(true);
    try {
      const response = await vehicleHireAPI.getVehicle(opt.id);
      const detail = response?.data?.data;
      if (!detail) return;

      setVehicleDetail(detail);
      // Ensure the selected vehicle is in the options list for display
      const detailVehicle = detail.vehicle || null;
      if (detailVehicle?.vehicle_id != null) {
        setVehicles((prev) => {
          const list = asArray(prev);
          const exists = list.some((v) => v?.vehicle_id === detailVehicle.vehicle_id);
          if (exists) return list;
          return [...list, {
            ...detailVehicle,
            documents: detail.documents,
            vendor: detail.vendor,
            driver: detail.driver,
          }];
        });
      }
      // Vendor mobile and the vendor itself come from the vehicle's OWNER in
      // the existing master — never a hardcoded or duplicated vendor list.
      if (detail.vendor?.owner_id != null) {
        setField('vendor_id', String(detail.vendor.owner_id));
        setVendorDetail(detail.vendor);
        // Re-query that vendor's own vehicles + drivers so the vendor selection
        // narrows the driver's list to their fleet.
        const vres = await vehicleHireAPI.getVendor(detail.vendor.owner_id);
        if (Array.isArray(vres?.data?.data?.drivers)) setDrivers(vres.data.data.drivers);
      } else {
        setVendorDetail(null);
      }
      // Auto-populate assigned driver if vehicle has one
      // Only auto-select driver if the selection came from user action (not from driver selection)
      if (detail.driver?.driver_id != null && source === 'user') {
        setField('driver_id', String(detail.driver.driver_id));
        setDriverDetail({ driver: detail.driver });
        // Ensure the auto-selected driver is in the options list
        setDrivers((prev) => {
          const list = asArray(prev);
          const exists = list.some((d) => d?.driver_id === detail.driver.driver_id);
          if (exists) return list;
          return [...list, { ...detail.driver, label: detail.driver.driver_name || '' }];
        });
      } else if (!detail.driver && source === 'user') {
        // Clear driver if vehicle has no assigned driver and user selected vehicle
        setField('driver_id', '');
        setDriverDetail(null);
      }
    } catch (err) {
      showToast('Could not load vehicle details', 'error');
    } finally {
      setDetailLoading(false);
    }
  }, [setField, showToast]);

  const selectVendor = useCallback(async (opt) => {
    if (opt?.id == null) return;
    setField('vendor_id', String(opt.id));
    setDetailLoading(true);
    try {
      const response = await vehicleHireAPI.getVendor(opt.id);
      const detail = response?.data?.data;
      if (!detail) return;
      setVendorDetail(detail.vendor || null);
      if (Array.isArray(detail.vehicles) && detail.vehicles.length) setVehicles(detail.vehicles);
      if (Array.isArray(detail.drivers) && detail.drivers.length) setDrivers(detail.drivers);
    } catch (err) {
      showToast('Could not load vendor details', 'error');
    } finally {
      setDetailLoading(false);
    }
  }, [setField, showToast]);

  const selectDriver = useCallback(async (opt, source = 'user') => {
    if (opt?.id == null) return;
    setField('driver_id', String(opt.id));
    setDetailLoading(true);
    try {
      const response = await vehicleHireAPI.getDriver(opt.id);
      const detail = response?.data?.data;
      if (!detail) return;
      setDriverDetail(detail);
      // Ensure the selected driver is in the options list for display
      if (detail.driver?.driver_id != null) {
        setDrivers((prev) => {
          const list = asArray(prev);
          const exists = list.some((d) => d?.driver_id === detail.driver.driver_id);
          if (exists) return list;
          return [...list, { ...detail.driver, label: detail.driver.driver_name || '' }];
        });
      }
      // The driver's own vendor auto-fills, from the existing master.
      if (detail.vendor?.owner_id != null) {
        setField('vendor_id', String(detail.vendor.owner_id));
        setVendorDetail((prev) => prev || detail.vendor);
      }
      // Auto-populate assigned vehicle if driver has one
      // Only auto-select vehicle if the selection came from user action (not from vehicle selection)
      if (detail.driver?.current_vehicle_id && source === 'user') {
        const vehicleId = detail.driver.current_vehicle_id;
        try {
          const vres = await vehicleHireAPI.getVehicle(vehicleId);
          const vdetail = vres?.data?.data;
          if (vdetail) {
            // Check if vehicle is usable (not off-road, available)
            const usable = vdetail.usable !== false;
            const unusableReason = vdetail.unusable_reason || null;
            if (usable) {
              setField('vehicle_id', String(vehicleId));
              setVehicleDetail(vdetail);
              // Ensure the auto-selected vehicle is in the options list
              const vVehicle = vdetail.vehicle || null;
              if (vVehicle?.vehicle_id != null) {
                setVehicles((prev) => {
                  const list = asArray(prev);
                  const exists = list.some((v) => v?.vehicle_id === vVehicle.vehicle_id);
                  if (exists) return list;
                  return [...list, {
                    ...vVehicle,
                    documents: vdetail.documents,
                    vendor: vdetail.vendor,
                    driver: vdetail.driver,
                  }];
                });
              }
              // Auto-populate vendor from vehicle's owner
              if (vdetail.vendor?.owner_id != null) {
                setField('vendor_id', String(vdetail.vendor.owner_id));
                setVendorDetail(vdetail.vendor);
                const vvres = await vehicleHireAPI.getVendor(vdetail.vendor.owner_id);
                if (Array.isArray(vvres?.data?.data?.drivers)) setDrivers(vvres.data.data.drivers);
              }
            } else {
              // Driver has a vehicle but it's not available - show message but don't auto-select
              showToast(`Driver's assigned vehicle (${vdetail.vehicle?.vehicle_number || vehicleId}) is not available: ${unusableReason || 'Unavailable'}`, 'error');
            }
          }
        } catch (err) {
          console.error('Failed to fetch driver\'s assigned vehicle:', err);
        }
      } else if (!detail.driver?.current_vehicle_id && source === 'user') {
        // Driver has no assigned vehicle - clear vehicle selection to allow manual pick
        setField('vehicle_id', '');
        setVehicleDetail(null);
      }
    } catch (err) {
      showToast('Could not load driver details', 'error');
    } finally {
      setDetailLoading(false);
    }
  }, [setField, showToast]);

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
    if (success) return undefined;
    if (!previewEnabled) {
      setMoney(null);
      setPreviewError(null);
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

    setPreviewing(true);
    previewTimer.current = setTimeout(async () => {
      try {
        const response = await vehicleHireAPI.previewHire(tripId, payload);
        setMoney(response.data?.data || null);
        setPreviewError(null);
      } catch (err) {
        setMoney(null);
        setPreviewError(err.response?.data?.message || 'Could not calculate this hire');
      } finally {
        setPreviewing(false);
      }
    }, 350);

    return () => clearTimeout(previewTimer.current);
  }, [
    form, tripId, previewEnabled, success,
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
        ? await vehicleHireAPI.updateVehicleHire(tripId, payload)
        : await vehicleHireAPI.hireVehicle(tripId, payload);

      setSuccess(response.data?.data || null);
      showToast(editMode ? 'Vehicle hire updated' : 'Vehicle hired successfully');
    } catch (err) {
      setSaveError(
        err.response?.data?.message
          || err.message
          || (editMode ? 'Could not update the vehicle hire' : 'Could not save the vehicle hire')
      );
    } finally {
      setSaving(false);
    }
  }, [saving, validate, tripId, form, businessModel, businessModelOverride, showToast, editMode]);

  /* ── Challan ────────────────────────────────────────────────────────────── */
  const downloadChallan = useCallback(async () => {
    if (challanBusy) return;
    setChallanBusy(true);
    try {
      const { blob, filename } = await vehicleHireAPI.downloadChallan(
        tripId, success?.hire?.challan_number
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
  }, [challanBusy, tripId, success, showToast]);

  const shareChallan = useCallback(async () => {
    if (challanBusy) return;
    setChallanBusy(true);
    try {
      const { blob, filename } = await vehicleHireAPI.downloadChallan(
        tripId, success?.hire?.challan_number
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
  }, [challanBusy, tripId, success, context, showToast]);

  /** Navigate to the canonical Trip Master. */
  const goToCanonicalMaster = useCallback(() => {
    const t = context?.trip;
    if (t?.trip_id) {
      navigate(`/admin/trips/${t.trip_id}`);
    }
  }, [navigate, context?.trip?.trip_id]);

  /* ── Auto-save draft support ───────────────────────────────────────────── */
  // All hooks stay ABOVE the loading/error/branch early returns so React sees
  // the same hook order on every render.
  const DRAFT_KEY = `bt-vehicle-hire-draft-${tripId}`;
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
      <div className="flex items-center justify-center py-16">
        <span className="h-8 w-8 animate-spin rounded-full border-2 border-bt-orange border-t-transparent" />
      </div>
    );
  }

  if (loadError) {
    return (
      <ErrorState
        title="Could not open the Vehicle Hire page"
        message={loadError}
        onRetry={loadContext}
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
  const tripNumber = trip.trip_number || (trip.trip_id != null ? `#${trip.trip_id}` : `#${tripId ?? '—'}`);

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
                    onClick={() => navigate(editPath)}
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

  const rateBasis = asArray(catalogue?.rate_basis).find((b) => b?.value === form.rate_basis);

  // The effective rate label follows the selected basis ("Rate Per Ton" for
  // Per Ton), so the field never says "rate" when it means something else.
  const rateLabel = rateBasis?.rateLabel || 'Vehicle Hire Rate';
  const needsQuantity = rateBasis?.mode === 'RATE_QUANTITY';

  const canSubmit =
    !!form.vehicle_id && !!form.vendor_id && !!form.driver_id && !!form.billing_to
    && form.rate_value !== '' && (localGross !== null)
    && (expiredCritical.length === 0 || form.documents_expired_ack)
    && !saving && !previewing;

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
              <SearchableSelect
                id="vh-vehicle"
                label="Vehicle number"
                required
                loading={lookupsLoading || detailLoading}
                value={form.vehicle_id}
                options={asArray(vehicles).filter(Boolean).map((v) => ({ id: v.vehicle_id, ...v }))}
                onSearch={() => loadLookups('')}
                onSelect={selectVehicle}
                error={fieldErrors.vehicle_id}
                placeholder="Search by number, type or name"
                emptyLabel="No vehicles found"
                formatOption={(o) => `${o?.vehicle_number || '—'} · ${o?.vehicle_type || '—'}${o?.vehicle_name ? ` · ${o.vehicle_name}` : ''}`}
                formatSelected={(o) => `${o?.vehicle_number || '—'} · ${o?.vehicle_type || '—'}`}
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
                onSearch={(term) => loadLookups(term)}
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
              <SearchableSelect
                id="vh-driver"
                label="Driver"
                required
                loading={lookupsLoading || detailLoading}
                value={form.driver_id}
                options={asArray(drivers).filter(Boolean).map((d) => ({ id: d.driver_id, ...d }))}
                onSearch={(term) => loadLookups(term)}
                onSelect={selectDriver}
                error={fieldErrors.driver_id}
                placeholder="Search by name or mobile"
                emptyLabel="No drivers found"
                formatOption={(o) => `${o?.driver_name || '—'}${o?.mobile ? ` · ${o.mobile}` : ''}`}
                formatSelected={(o) => `${o?.driver_name || '—'}${o?.mobile ? ` · ${o.mobile}` : ''}`}
                hint={driverDetail?.driver?.mobile ? `Driver Mobile: ${driverDetail.driver.mobile}` : undefined}
              />
              {/* Driver mobile */}
              <FormField label="Driver mobile" hint="From the driver master record">
                <AutoFilledBox value={driverDetail?.driver?.mobile || '—'} />
              </FormField>
            </div>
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
                    statusKey = daysUntil < 0 ? 'EXPIRED' : daysUntil <= 7 ? 'EXPIRING_SOON' : 'VALID';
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
              Expiry alerts appear when a document is due within 7 days.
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
                <span>{saveError}</span>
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
                  onClick={() => navigate(`/admin/trips/${trip.trip_id}`)}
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
          <div className="sticky top-24 z-10 max-h-[calc(100vh-7rem)] self-start space-y-5 overflow-y-auto overscroll-contain pr-1 [scrollbar-width:thin]">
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
                  <p className="mt-4 flex items-start gap-2 rounded-xl border border-[#FDE68A] bg-[#FFFBEB] px-3.5 py-2.5 text-[11.5px] leading-relaxed text-[#92400E]">
                    <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" strokeWidth={2.2} />
                    {previewError}
                  </p>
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
