/**
 * AdminGiveRate.jsx
 * ---------------------------------------------------------------------------
 * THE quotation builder for one enquiry. Route: /admin/enquiries/:id/give-rate
 *
 * The operator arrives here from the new-enquiry screen immediately after the
 * enquiry is saved, or from the enquiry workspace via "Give Rate / Prepare
 * Quote". One screen answers the only three commercial questions:
 *
 *   1. What is the freight, and who pays GST?
 *   2. How is the customer paying?
 *   3. What extra charges belong on the bill?
 *
 * Every figure shown here is a PREVIEW of the same arithmetic the server
 * performs in QuotationService. Saving posts the raw inputs; the persisted
 * quotation returned by the API is what the PDF, the customer page and the
 * confirmed Booking all read. The browser never sends a total the server
 * trusts, and the server never mints a second customer-facing id — the
 * enquiry's reference_code is carried through to the Booking unchanged.
 *
 * Read-only when the order is already confirmed. No data is seeded or invented:
 * a blank quotation stays blank until the operator types a rate.
 */

import { useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Calendar,
  Check,
  CheckCircle2,
  ChevronRight,
  Copy,
  Download,
  ExternalLink,
  FileText,
  IndianRupee,
  Loader2,
  MapPin,
  MessageCircle,
  Plus,
  RefreshCw,
  Send,
  ShieldCheck,
  Trash2,
  Truck,
  X,
} from 'lucide-react';

import AdminShell from '../components/admin-premium/layout/AdminShell';
import { DEFAULT_NAV_ITEMS } from '../components/admin-premium/layout/AdminSidebar';
import { AuthContext } from '../contexts/AuthContext';
import { adminEnquiryAPI } from '../services/enquiryAPI';
import { broadcastDataChange } from '../hooks/useCrossPageSync';

/* ── Constants ──────────────────────────────────────────────────────────── */

const GST_TYPES = [
  { value: 'RCM', label: 'RCM', hint: 'Recipient pays the GST' },
  { value: 'FORWARD_CHARGE', label: 'Forward Charge (FCM)', hint: 'GST is added to the bill' },
  { value: 'EXEMPT', label: 'Exempt / No GST', hint: 'No GST on this movement' },
];

const GST_RATES = ['5', '12', '18', '0'];

const RATE_TYPES = [
  { key: 'FIXED', label: 'Fixed', suffix: '/trip' },
  { key: 'PER_KM', label: 'Per Km', suffix: '/km' },
  { key: 'PER_TON', label: 'Per Ton', suffix: '/ton' },
];

const SCHEDULE_TYPES = [
  {
    key: 'FULL_PAYMENT_IN_ADVANCE',
    label: 'Full payment in advance',
    hint: 'Collect the entire billing amount at booking.',
  },
  {
    key: 'BOOKING_ADVANCE_BALANCE',
    label: 'Booking + loading advance + balance',
    hint: 'A booking amount, a freight-based advance after loading, then the balance.',
  },
  {
    key: 'CUSTOM',
    label: 'Custom schedule',
    hint: 'Add milestones with a fixed amount or a percentage.',
  },
];

const CHARGE_UNITS = ['day', 'trip', 'ton', 'hrs'];
const MAX_CHARGES = 100;
const MAX_MILESTONES = 50;

const STATUS_META = {
  NEW: {
    label: 'New enquiry',
    className: 'border-[#E2E8F0] bg-slate-100 text-slate-700',
  },
  QUOTED: {
    label: 'Rate quoted',
    className: 'border-amber-200 bg-amber-50 text-amber-700',
  },
  SENT: {
    label: 'Quote Sent',
    className: 'border-sky-200 bg-sky-50 text-sky-700',
  },
  CONFIRMED: {
    label: 'Confirmed',
    className: 'border-emerald-200 bg-emerald-50 text-emerald-700',
  },
};

/* ── Small helpers ──────────────────────────────────────────────────────── */

function round2(n) {
  const value = Number(n);
  if (!Number.isFinite(value)) return 0;
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function toNumber(value) {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}

const inrFormatter = new Intl.NumberFormat('en-IN', {
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
});

function amount(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return '0';
  return inrFormatter.format(n);
}

function money(value) {
  return `₹${amount(value)}`;
}

/** Convert the enquiry's stored weight to tonnes, matching QuotationService. */
function toTons(weight, unit) {
  const raw = Number(weight);
  if (!Number.isFinite(raw) || raw <= 0) return 0;
  const u = String(unit || '').trim().toLowerCase();
  if (['ton', 'tons', 'tonne', 'tonnes', 't'].includes(u)) return round2(raw);
  if (['kg', 'kgs', 'kilogram', 'kilograms'].includes(u)) return round2(raw / 1000);
  if (['quintal', 'quintals', 'qtl'].includes(u)) return round2(raw / 10);
  return 0;
}

function dateFromToday(days) {
  const d = new Date();
  d.setHours(12, 0, 0, 0);
  d.setDate(d.getDate() + (Number(days) || 0));
  return d;
}

function formatDate(value) {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}

function formatTripDate(value) {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return String(value);
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}

function digitsOnly(value) {
  return String(value ?? '').replace(/[^\d]/g, '');
}

function decimalOnly(value) {
  const cleaned = String(value ?? '').replace(/[^\d.]/g, '');
  const parts = cleaned.split('.');
  return parts.length > 1 ? `${parts[0]}.${parts.slice(1).join('')}` : cleaned;
}

/** Build a signature so "unsaved changes" is truthful, not cosmetic. */
function signatureOf(form) {
  return JSON.stringify(form);
}

/**
 * Pull the REAL server message out of an axios error so a 409/400/500 is
 * always shown to the operator rather than failing silently.
 */
function apiErrorMessage(err, fallback) {
  const data = err?.response?.data;
  if (data) {
    if (typeof data === 'string' && data.trim()) return data;
    if (typeof data.message === 'string' && data.message.trim()) return data.message;
    if (typeof data.error === 'string' && data.error.trim()) return data.error;
    if (typeof data.detail === 'string' && data.detail.trim()) return data.detail;
  }
  if (typeof err?.message === 'string' && err.message.trim()) return err.message;
  return fallback;
}

/* ── Shared atoms ───────────────────────────────────────────────────────── */

function CardTitle({ icon: Icon, children }) {
  return (
    <h2 className="flex items-center gap-2 text-[15px] font-semibold text-slate-900">
      {Icon ? <Icon className="h-4 w-4 text-slate-500" aria-hidden="true" /> : null}
      {children}
    </h2>
  );
}

function FieldLabel({ children, required = false }) {
  return (
    <label className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wider text-slate-500">
      {children}
      {required ? <span className="ml-0.5 text-rose-500">*</span> : null}
    </label>
  );
}

function ErrorText({ children }) {
  if (!children) return null;
  return <p className="mt-1 text-[11px] font-medium text-rose-600">{children}</p>;
}

function StatusPill({ status }) {
  const meta = STATUS_META[status] || STATUS_META.NEW;
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold ${meta.className}`}
    >
      <span className="h-1.5 w-1.5 rounded-full bg-current" aria-hidden="true" />
      {meta.label}
    </span>
  );
}

function Toast({ message, onClose }) {
  if (!message) return null;
  return (
    <div
      role="status"
      className="fixed bottom-24 right-4 z-50 flex max-w-sm items-start gap-2 rounded-xl border border-emerald-200 bg-white px-4 py-3 text-sm font-medium text-emerald-800 shadow-lg sm:right-6"
    >
      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" aria-hidden="true" />
      <span className="flex-1">{message}</span>
      <button
        type="button"
        onClick={onClose}
        className="shrink-0 rounded p-0.5 text-emerald-600 hover:bg-emerald-50"
        aria-label="Dismiss notification"
      >
        <X className="h-3.5 w-3.5" aria-hidden="true" />
      </button>
    </div>
  );
}

function PageSkeleton() {
  return (
    <div className="mx-auto max-w-[1280px] space-y-5 px-4 pt-4 sm:px-6" role="status" aria-busy="true">
      <div className="h-40 animate-pulse rounded-xl border border-[#E2E8F0] bg-white" />
      <div className="grid gap-5 lg:grid-cols-12">
        <div className="space-y-5 lg:col-span-8">
          {[280, 240, 260].map((height, i) => (
            <div
              key={i}
              style={{ height }}
              className="animate-pulse rounded-xl border border-[#E2E8F0] bg-white"
            />
          ))}
        </div>
        <div className="space-y-5 lg:col-span-4">
          {[250, 180, 150].map((height, i) => (
            <div
              key={i}
              style={{ height }}
              className="animate-pulse rounded-xl border border-[#E2E8F0] bg-white"
            />
          ))}
        </div>
      </div>
    </div>
  );
}

/* ── Page ───────────────────────────────────────────────────────────────── */

export default function AdminGiveRate() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user } = useContext(AuthContext) || {};

  const [enquiry, setEnquiry] = useState(null);
  const [quotation, setQuotation] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState(null);

  const [actionError, setActionError] = useState(null);
  const [toast, setToast] = useState(null);
  const [busy, setBusy] = useState(null); // save | book | download | send | confirm
  const [errors, setErrors] = useState({});
  const [shareOpen, setShareOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  // Admin-created enquiries only. Default ON: the operator opened this screen
  // because the customer is already on the call and has accepted the rate.
  const [autoBook, setAutoBook] = useState(true);
  const [createdBooking, setCreatedBooking] = useState(null);

  /* ── Form state ──────────────────────────────────────────────────────── */
  const [rateType, setRateType] = useState('FIXED');
  const [rate, setRate] = useState('');
  const [gstType, setGstType] = useState('RCM');
  const [gstRate, setGstRate] = useState('5');
  const [validityDays, setValidityDays] = useState('15');

  const [scheduleType, setScheduleType] = useState('BOOKING_ADVANCE_BALANCE');
  const [bookingAmount, setBookingAmount] = useState('');
  const [advancePercentage, setAdvancePercentage] = useState('80');

  const [bookingTiming, setBookingTiming] = useState('At booking');
  const [advanceTiming, setAdvanceTiming] = useState('After loading');
  const [balanceTiming, setBalanceTiming] = useState('At unloading');

  const [milestones, setMilestones] = useState([]);

  const [charges, setCharges] = useState([]);

  const prefilledRef = useRef(false);
  const savedSignatureRef = useRef(null);
  const bookingRedirectRef = useRef(null);
  const mountedRef = useRef(false);
  const loadAbortControllerRef = useRef(null);

  /* ── Derived enquiry facts ───────────────────────────────────────────── */
  const referenceCode =
    enquiry?.reference_code || enquiry?.enquiry_number || quotation?.reference_code || '';
  const customerName = enquiry?.customer?.name || '—';
  const customerMobile = enquiry?.customer?.mobile || '';
  const pickup = enquiry?.route?.pickup_location || '—';
  const drop = enquiry?.route?.drop_location || '—';
  const distanceKm = toNumber(enquiry?.route?.distance_km);
  const shipmentWeight = toNumber(enquiry?.shipment?.weight);
  const weightTons = toTons(
    enquiry?.shipment?.weight,
    enquiry?.shipment?.weight_unit || enquiry?.shipment?.quantity_unit,
  );
  const requestedVehicle =
    enquiry?.vehicle?.assigned_vehicle_type ||
    enquiry?.vehicle?.requested_vehicle_name ||
    '—';

  const quotationStatus = quotation?.status || null;
  const enquiryStatus = enquiry?.status || null;
  const hasOrder = Boolean(enquiry?.booking || enquiry?.commercial?.has_order);
  // Persisted server flag. Never inferred from a URL/query or client source.
  const isAdminCreated = Boolean(enquiry?.is_admin_created);

  const isConfirmed =
    hasOrder ||
    quotationStatus === 'CONVERTED' ||
    ['CONFIRMED', 'IN_PROGRESS', 'COMPLETED'].includes(enquiryStatus);
  const isSent =
    !isConfirmed &&
    (quotationStatus === 'SENT' ||
      ['AWAITING_CUSTOMER_ACCEPTANCE', 'CUSTOMER_ACCEPTED'].includes(enquiryStatus));
  const isQuoted =
    !isConfirmed &&
    !isSent &&
    (quotationStatus === 'RATE_QUOTED' ||
      enquiryStatus === 'QUOTE_READY' ||
      Boolean(quotation));

  const pageStatus = isConfirmed
    ? 'CONFIRMED'
    : isSent
      ? 'SENT'
      : isQuoted
        ? 'QUOTED'
        : 'NEW';
  const isLocked = isConfirmed || quotationStatus === 'CONVERTED';

  // The authoritative Booking, whether it was just created in this session or
  // already existed when the page loaded (e.g. BTB-2509 after reload). Drives
  // the "View Booking →" CTA on the locked screen.
  const existingBooking =
    enquiry?.booking && typeof enquiry.booking === 'object' ? enquiry.booking : null;
  const bookingNumber =
    createdBooking?.booking_number ||
    createdBooking?.reference_code ||
    existingBooking?.booking_number ||
    existingBooking?.reference_code ||
    null;
  const bookingHref = bookingNumber
    ? `/admin/bookings/${encodeURIComponent(bookingNumber)}`
    : null;

  /* ── Live money preview (mirrors QuotationService) ───────────────────── */

  const rateValue = toNumber(rate);
  const gstRateValue = gstType === 'EXEMPT' ? 0 : toNumber(gstRate);

  const totalFreight = useMemo(() => {
    if (rateType === 'PER_KM') return round2(rateValue * distanceKm);
    if (rateType === 'PER_TON') return round2(rateValue * weightTons);
    return round2(rateValue);
  }, [rateType, rateValue, distanceKm, weightTons]);

  const freightGstAmount = useMemo(
    () => Math.round(totalFreight * (gstRateValue / 100)),
    [totalFreight, gstRateValue],
  );

  const chargeRows = useMemo(
    () =>
      charges.map((c) => {
        const quantity = toNumber(c.quantity);
        const lineTotal = round2(toNumber(c.rate) * quantity);
        const taxAmount =
          c.taxType === 'GST'
            ? Math.round((lineTotal * toNumber(c.taxRate)) / 100)
            : 0;
        return { ...c, lineTotal, taxAmount, rowTotal: round2(lineTotal + taxAmount) };
      }),
    [charges],
  );

  const additionalChargesTotal = useMemo(
    () => round2(chargeRows.reduce((sum, c) => sum + c.lineTotal, 0)),
    [chargeRows],
  );

  const additionalChargesTax = useMemo(
    () => round2(chargeRows.reduce((sum, c) => sum + c.taxAmount, 0)),
    [chargeRows],
  );

  const totalBillingAmount = useMemo(() => {
    const freightWithGst =
      gstType === 'RCM' || gstType === 'EXEMPT'
        ? totalFreight
        : totalFreight + freightGstAmount;
    return round2(freightWithGst + additionalChargesTotal + additionalChargesTax);
  }, [
    gstType,
    totalFreight,
    freightGstAmount,
    additionalChargesTotal,
    additionalChargesTax,
  ]);

  /* ── Payment schedule preview (the backend's own rules) ──────────────── */

  const bookingValue = toNumber(bookingAmount);
  const advancePctValue = toNumber(advancePercentage);
  const advanceTarget = round2((totalFreight * advancePctValue) / 100);
  const additionalAdvance = round2(advanceTarget - bookingValue);

  const customRows = useMemo(
    () =>
      milestones.map((m, index) => {
        const raw = toNumber(m.amountValue);
        const computed =
          m.amountType === 'PERCENTAGE'
            ? round2((totalBillingAmount * raw) / 100)
            : round2(raw);
        return { ...m, computed, sortOrder: index };
      }),
    [milestones, totalBillingAmount],
  );

  const customTotal = useMemo(
    () => round2(customRows.reduce((sum, m) => sum + m.computed, 0)),
    [customRows],
  );

  const scheduleRows = useMemo(() => {
    if (scheduleType === 'FULL_PAYMENT_IN_ADVANCE') {
      return [
        {
          label: 'Full Payment in Advance',
          hint: 'Collected at booking',
          amount: totalBillingAmount,
        },
      ];
    }
    if (scheduleType === 'BOOKING_ADVANCE_BALANCE') {
      return [
        { label: 'Booking amount', hint: 'At booking', amount: bookingValue },
        {
          label: 'Advance after loading',
          hint: `${advancePctValue}% of freight, less the booking amount`,
          amount: additionalAdvance,
        },
        {
          label: 'Balance at unloading',
          hint: 'Calculated automatically',
          amount: round2(totalBillingAmount - advanceTarget),
        },
      ];
    }
    return customRows.map((m) => ({
      label: m.duePoint || `Milestone ${m.sortOrder + 1}`,
      hint: m.amountType === 'PERCENTAGE' ? `${toNumber(m.amountValue)}% of billing amount` : 'Fixed amount',
      amount: m.computed,
    }));
  }, [
    scheduleType,
    totalBillingAmount,
    bookingValue,
    advancePctValue,
    advanceTarget,
    additionalAdvance,
    customRows,
  ]);

  const scheduleTotal = useMemo(
    () => round2(scheduleRows.reduce((sum, row) => sum + row.amount, 0)),
    [scheduleRows],
  );
  const scheduleRemaining = round2(totalBillingAmount - scheduleTotal);
  const scheduleReconciles =
    scheduleRemaining === 0 && (scheduleType !== 'BOOKING_ADVANCE_BALANCE' || additionalAdvance >= 0);

  /* ── Dirty state ─────────────────────────────────────────────────────── */

  const formSignature = useMemo(
    () =>
      signatureOf({
        rateType,
        rate,
        gstType,
        gstRate,
        validityDays,
        scheduleType,
        bookingAmount,
        advancePercentage,
        milestones: milestones.map((m) => [m.duePoint, m.amountType, m.amountValue]),
        charges: charges.map((c) => [
          c.name,
          c.rate,
          c.quantity,
          c.unit,
          c.taxType,
          c.taxRate,
        ]),
      }),
    [
      rateType,
      rate,
      gstType,
      gstRate,
      validityDays,
      scheduleType,
      bookingAmount,
      advancePercentage,
      milestones,
      charges,
    ],
  );

  const isDirty = prefilledRef.current && savedSignatureRef.current !== formSignature;

  // Errors from the sticky bottom bar are set near the bottom of a long page;
  // bring the dismissible alert into view so a 409/400/500 is never missed.
  const errorBannerRef = useRef(null);
  useEffect(() => {
    if (actionError && errorBannerRef.current?.scrollIntoView) {
      errorBannerRef.current.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [actionError]);

  const validUntilDate = useMemo(
    () => formatDate(dateFromToday(toNumber(validityDays) || 15)),
    [validityDays],
  );

  /* ── Load ────────────────────────────────────────────────────────────── */

  const load = useCallback(
    async ({ silent = false } = {}) => {
      if (!id) return;
      if (mountedRef.current === false) return;
      // Abort any older load so a StrictMode remount or rapid refresh cannot
      // leave a second in-flight response racing the latest one.
      if (loadAbortControllerRef.current) {
        loadAbortControllerRef.current.abort();
      }
      const controller = new AbortController();
      loadAbortControllerRef.current = controller;
      if (!silent) setLoading(true);
      try {
        const [enquiryRes, quotationRes] = await Promise.all([
          adminEnquiryAPI.get(id, { signal: controller.signal }),
          adminEnquiryAPI.getQuotation(id, { signal: controller.signal }),
        ]);
        if (controller.signal.aborted || mountedRef.current === false) return;
        setEnquiry(enquiryRes?.data?.data || null);
        setQuotation(quotationRes?.data?.data?.quotation || null);
        setLoadError(null);
      } catch (err) {
        if (
          controller.signal.aborted ||
          err?.name === 'AbortError' ||
          err?.code === 'ERR_CANCELED' ||
          mountedRef.current === false
        ) {
          return;
        }
        setLoadError(
          apiErrorMessage(err, 'Failed to load this enquiry. Please try again.'),
        );
      } finally {
        if (loadAbortControllerRef.current === controller) {
          loadAbortControllerRef.current = null;
          if (mountedRef.current !== false) {
            setLoading(false);
            setRefreshing(false);
          }
        }
      }
    },
    [id],
  );

  useEffect(() => {
    mountedRef.current = true;
    setLoading(true);
    load();
    return () => {
      mountedRef.current = false;
      if (loadAbortControllerRef.current) {
        loadAbortControllerRef.current.abort();
        loadAbortControllerRef.current = null;
      }
    };
  }, [load]);

  /* ── One-time prefill ────────────────────────────────────────────────── */

  useEffect(() => {
    if (!enquiry || prefilledRef.current) return;
    prefilledRef.current = true;

    if (quotation) {
      const loadedRateType = ['PER_KM', 'PER_TON', 'FIXED', 'PER_UNIT'].includes(
        quotation.rate_type,
      )
        ? quotation.rate_type
        : 'FIXED';
      const normalizedRateType = loadedRateType === 'PER_UNIT' ? 'FIXED' : loadedRateType;
      const loadedRate =
        quotation.rate !== null && quotation.rate !== undefined
          ? String(quotation.rate)
          : quotation.freight !== null && quotation.freight !== undefined
            ? String(quotation.freight)
            : '';
      const loadedGstType = GST_TYPES.some((g) => g.value === quotation.gst_type)
        ? quotation.gst_type
        : 'RCM';
      const loadedGstRate =
        quotation.gst_percentage !== null && quotation.gst_percentage !== undefined
          ? String(quotation.gst_percentage)
          : '5';
      const loadedValidity =
        quotation.validity_days !== null && quotation.validity_days !== undefined
          ? String(quotation.validity_days)
          : '15';
      const loadedSchedule = SCHEDULE_TYPES.some(
        (s) => s.key === quotation.payment_schedule_type,
      )
        ? quotation.payment_schedule_type
        : 'BOOKING_ADVANCE_BALANCE';
      const loadedBooking =
        quotation.booking_amount !== null && quotation.booking_amount !== undefined
          ? String(quotation.booking_amount)
          : '';
      const loadedAdvance =
        quotation.advance_after_loading_percentage !== null &&
        quotation.advance_after_loading_percentage !== undefined
          ? String(quotation.advance_after_loading_percentage)
          : '80';
      const loadedMilestones = (quotation.milestones || []).map((m) => ({
        duePoint: m.due_point || '',
        amountType: m.amount_type === 'PERCENTAGE' ? 'PERCENTAGE' : 'FIXED',
        amountValue:
          m.amount_value !== null && m.amount_value !== undefined
            ? String(m.amount_value)
            : '',
      }));
      const loadedCharges = (quotation.additional_charges || []).map((c) => {
        const rawUnit = String(c.quantity_unit || '').toLowerCase();
        return {
          name: c.charges_name || '',
          rate: c.rate !== null && c.rate !== undefined ? String(c.rate) : '',
          quantity:
            c.quantity !== null && c.quantity !== undefined ? String(c.quantity) : '1',
          unit: CHARGE_UNITS.includes(rawUnit) ? rawUnit : 'trip',
          taxType: c.tax_type === 'GST' ? 'GST' : 'NO_TAX',
          taxRate:
            c.tax_rate !== null && c.tax_rate !== undefined ? String(c.tax_rate) : '5',
        };
      });

      setRateType(normalizedRateType);
      setRate(loadedRate);
      setGstType(loadedGstType);
      setGstRate(loadedGstRate);
      setValidityDays(loadedValidity);
      setScheduleType(loadedSchedule);
      setBookingAmount(loadedBooking);
      setAdvancePercentage(loadedAdvance);
      setMilestones(loadedMilestones);
      setCharges(loadedCharges);

      savedSignatureRef.current = signatureOf({
        rateType: normalizedRateType,
        rate: loadedRate,
        gstType: loadedGstType,
        gstRate: loadedGstRate,
        validityDays: loadedValidity,
        scheduleType: loadedSchedule,
        bookingAmount: loadedBooking,
        advancePercentage: loadedAdvance,
        milestones: loadedMilestones.map((m) => [m.duePoint, m.amountType, m.amountValue]),
        charges: loadedCharges.map((c) => [
          c.name,
          c.rate,
          c.quantity,
          c.unit,
          c.taxType,
          c.taxRate,
        ]),
      });
      return;
    }

    // A brand-new quotation starts from the enquiry's own estimate — never a
    // made-up number. Every field stays editable.
    const estimate =
      toNumber(enquiry?.pricing?.estimated_price_min) ||
      toNumber(enquiry?.pricing?.estimated_price_max) ||
      toNumber(enquiry?.pricing?.final_quoted_price) ||
      0;
    const initialRate = estimate > 0 ? String(Math.round(estimate)) : '';
    const startingFreight = estimate > 0 ? Math.round(estimate) : 0;
    const suggestedBooking =
      startingFreight > 0
        ? String(Math.min(2000, Math.max(1, Math.round(startingFreight * 0.2))))
        : '';
    const initialGstType = 'RCM';
    const initialGstRate = '5';
    const initialValidity = '15';
    const initialSchedule = 'BOOKING_ADVANCE_BALANCE';
    const initialAdvance = '80';

    setRateType('FIXED');
    setRate(initialRate);
    setGstType(initialGstType);
    setGstRate(initialGstRate);
    setValidityDays(initialValidity);
    setScheduleType(initialSchedule);
    setBookingAmount(suggestedBooking);
    setAdvancePercentage(initialAdvance);
    setMilestones([]);
    setCharges([]);

    savedSignatureRef.current = signatureOf({
      rateType: 'FIXED',
      rate: initialRate,
      gstType: initialGstType,
      gstRate: initialGstRate,
      validityDays: initialValidity,
      scheduleType: initialSchedule,
      bookingAmount: suggestedBooking,
      advancePercentage: initialAdvance,
      milestones: [],
      charges: [],
    });
  }, [enquiry, quotation]);

  /* ── Toast auto-dismiss ──────────────────────────────────────────────── */

  useEffect(() => {
    if (!toast) return undefined;
    const timer = setTimeout(() => setToast(null), 4500);
    return () => clearTimeout(timer);
  }, [toast]);

  useEffect(
    () => () => {
      if (bookingRedirectRef.current) clearTimeout(bookingRedirectRef.current);
    },
    [],
  );

  useEffect(() => {
    if (!copied) return undefined;
    const timer = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(timer);
  }, [copied]);

  /* ── Validation ──────────────────────────────────────────────────────── */

  const validate = useCallback(() => {
    const next = {};

    if (rateValue <= 0) {
      next.rate = 'Enter a rate greater than ₹0.';
    }
    if (rateType === 'PER_KM' && distanceKm <= 0) {
      next.rate = 'This enquiry has no distance, so a per-km rate cannot be applied.';
    }
    if (rateType === 'PER_TON' && weightTons <= 0) {
      next.rate = 'This enquiry has no usable tonnage, so a per-ton rate cannot be applied.';
    }
    if (totalFreight < 1) {
      next.total = 'Total freight must be at least ₹1.';
    }

    if (!GST_TYPES.some((g) => g.value === gstType)) {
      next.gstType = 'Choose a GST type.';
    }
    if (gstType !== 'EXEMPT' && (gstRateValue < 0 || gstRateValue > 100)) {
      next.gstRate = 'GST rate must be between 0% and 100%.';
    }

    const validityValue = toNumber(validityDays);
    if (!Number.isInteger(validityValue) || validityValue < 1 || validityValue > 3650) {
      next.validity = 'Validity must be a whole number between 1 and 3650 days.';
    }

    if (scheduleType === 'BOOKING_ADVANCE_BALANCE') {
      if (bookingValue <= 0) {
        next.bookingAmount = 'Booking amount must be greater than ₹0.';
      } else if (bookingValue > totalFreight) {
        next.bookingAmount = 'Booking amount cannot exceed the total freight.';
      }
      if (advancePctValue <= 0 || advancePctValue > 100) {
        next.advancePercentage = 'Advance must be between 1% and 100% of freight.';
      } else if (advanceTarget < bookingValue) {
        next.advancePercentage = `The advance (${money(
          advanceTarget,
        )}) must include the booking amount (${money(bookingValue)}).`;
      }
    }

    if (scheduleType === 'CUSTOM') {
      if (customRows.length === 0) {
        next.schedule = 'Add at least one milestone for a custom schedule.';
      }
      if (customRows.length > MAX_MILESTONES) {
        next.schedule = `A custom schedule may carry at most ${MAX_MILESTONES} milestones.`;
      }
      customRows.forEach((m, index) => {
        if (!m.duePoint.trim()) {
          next[`milestone_${index}`] = 'Due point is required.';
        } else if (toNumber(m.amountValue) <= 0) {
          next[`milestone_${index}`] = 'Amount must be greater than ₹0.';
        } else if (m.amountType === 'PERCENTAGE' && toNumber(m.amountValue) > 100) {
          next[`milestone_${index}`] = 'Percentage cannot exceed 100%.';
        }
      });
      if (customTotal > totalBillingAmount + 0.01) {
        next.schedule = 'The custom schedule exceeds the total billing amount.';
      }
    }

    if (charges.length > MAX_CHARGES) {
      next.charges = `A quotation may carry at most ${MAX_CHARGES} additional charges.`;
    }
    chargeRows.forEach((c, index) => {
      if (!c.name.trim()) {
        next[`charge_${index}`] = 'Charge name is required.';
      } else if (toNumber(c.rate) < 0) {
        next[`charge_${index}`] = 'Rate cannot be negative.';
      } else if (toNumber(c.quantity) <= 0) {
        next[`charge_${index}`] = 'Quantity must be greater than 0.';
      } else if (c.taxType === 'GST' && (toNumber(c.taxRate) < 0 || toNumber(c.taxRate) > 100)) {
        next[`charge_${index}`] = 'Tax rate must be between 0% and 100%.';
      }
    });

    if (totalBillingAmount <= 0) {
      next.total = 'The total billing amount must be greater than ₹0.';
    }

    setErrors(next);
    if (Object.keys(next).length > 0) {
      setActionError(Object.values(next)[0]);
      return false;
    }
    setActionError(null);
    return true;
  }, [
    rateValue,
    rateType,
    distanceKm,
    weightTons,
    totalFreight,
    gstType,
    gstRateValue,
    validityDays,
    scheduleType,
    bookingValue,
    advancePctValue,
    advanceTarget,
    customRows,
    customTotal,
    totalBillingAmount,
    charges.length,
    chargeRows,
  ]);

  /* ── Payload + persistence ───────────────────────────────────────────── */

  const buildPayload = useCallback(
    () => ({
      rate_type: rateType,
      rate: rateValue,
      // Also sent for FIXED so a legacy caller reading `freight` sees the same
      // number. The server recomputes both.
      freight: totalFreight,
      gst_type: gstType,
      gst_percentage: gstType === 'EXEMPT' ? null : gstRateValue,
      validity_days: toNumber(validityDays) || 15,
      payment_schedule_type: scheduleType,
      booking_amount:
        scheduleType === 'BOOKING_ADVANCE_BALANCE' ? bookingValue : null,
      advance_after_loading_percentage:
        scheduleType === 'BOOKING_ADVANCE_BALANCE' ? advancePctValue : null,
      milestones:
        scheduleType === 'CUSTOM'
          ? milestones.map((m) => ({
              due_point: m.duePoint,
              amount_type: m.amountType,
              amount_value: toNumber(m.amountValue),
            }))
          : undefined,
      additional_charges: chargeRows.map((c) => ({
        charges_name: c.name.trim(),
        rate: toNumber(c.rate),
        quantity: toNumber(c.quantity),
        quantity_unit: c.unit || null,
        tax_type: c.taxType,
        tax_rate: c.taxType === 'GST' ? toNumber(c.taxRate) : null,
      })),
    }),
    [
      rateType,
      rateValue,
      totalFreight,
      gstType,
      gstRateValue,
      validityDays,
      scheduleType,
      bookingValue,
      advancePctValue,
      milestones,
      chargeRows,
    ],
  );

  const persist = useCallback(async () => {
    const response = await adminEnquiryAPI.saveQuotation(id, buildPayload());
    const saved = response?.data?.data || null;
    setQuotation(saved);
    savedSignatureRef.current = formSignature;
    return saved;
  }, [id, buildPayload, formSignature]);

  const saveQuotation = useCallback(async () => {
    if (busy || isLocked) return null;
    if (!validate()) return null;
    setBusy('save');
    setActionError(null);
    try {
      const saved = await persist();
      setToast('Quote Prepared · Rate quoted');
      return saved;
    } catch (err) {
      setActionError(
        apiErrorMessage(err, 'The quotation could not be saved. Please try again.'),
      );
      return null;
    } finally {
      setBusy(null);
    }
  }, [busy, isLocked, validate, persist]);

  /**
   * Admin-created enquiry: save the rate AND create the Booking in one atomic
   * backend call. The backend verifies `enquiries.source` (or the legacy
   * ENQUIRY_CREATED event); this handler cannot grant that permission.
   */
  const handleRateAndBook = useCallback(async () => {
    if (busy || isLocked) return null;
    if (!validate()) return null;
    setBusy('book');
    setActionError(null);
    try {
      const response = await adminEnquiryAPI.saveRateAndCreateBooking(id, buildPayload());
      const data = response?.data?.data || {};
      setQuotation(data.quotation || null);
      savedSignatureRef.current = formSignature;

      const order = data.order || data.booking || null;
      setCreatedBooking(order);
      const bookingNo =
        order?.booking_number ||
        order?.reference_code ||
        data.booking_number ||
        data.reference_code ||
        null;
      const alreadyBooked = Boolean(data.already_booked || data.alreadyBooked);
      if (bookingNo) {
        setToast(
          alreadyBooked
            ? `Already booked — opening ${bookingNo}`
            : `Booking ${bookingNo} created`,
        );
      } else {
        setActionError(
          'The rate was saved, but no booking was returned. Refresh and check the enquiry.',
        );
      }

      // Refresh booking lists, enquiry chips, stats and any open Bookings tab.
      broadcastDataChange('bookings');
      broadcastDataChange('enquiries');
      try {
        window.dispatchEvent(new Event('enquiry-count:changed'));
      } catch {
        /* non-browser environment */
      }

      // Refresh this page so it renders the locked, confirmed state. Not
      // awaited: the redirect below must not be blocked by a silent refresh.
      load({ silent: true }).catch(() => {});

      // Take the operator to the newly created Booking detail. A short delay
      // lets the success toast be read before the route changes. On an
      // idempotent replay (booking already existed, e.g. BTB-2509) stay on the
      // page so the "View Booking →" action is visible instead of navigating
      // away unexpectedly.
      if (bookingNo && !alreadyBooked) {
        if (bookingRedirectRef.current) clearTimeout(bookingRedirectRef.current);
        bookingRedirectRef.current = setTimeout(() => {
          bookingRedirectRef.current = null;
          navigate(`/admin/bookings/${encodeURIComponent(bookingNo)}`);
        }, 1200);
      }
      return data;
    } catch (err) {
      const message = apiErrorMessage(
        err,
        'The rate could not be saved and the booking could not be created. Please try again.',
      );
      // ADMIN-CREATED enquiries never surface the legacy "quotation has not
      // been sent yet" dead-end; the server-side origin guard is the truth.
      const unsentError = /has not been sent yet/i.test(message);
      setActionError(
        isAdminCreated && unsentError
          ? 'The rate is ready. Use “Save Rate & Create Booking” to move it to a booking.'
          : message,
      );
      return null;
    } finally {
      setBusy(null);
    }
  }, [
    busy,
    isLocked,
    validate,
    id,
    buildPayload,
    formSignature,
    isAdminCreated,
    load,
    navigate,
  ]);

  const ensureSaved = useCallback(async () => {
    if (isLocked) return quotation;
    // Nothing changed since the persisted snapshot — do NOT POST a duplicate
    // quotation save just to confirm/send. On an already-saved (or already
    // converted) enquiry that redundant write was the source of the 409.
    if (quotation && !isDirty) return quotation;
    if (!validate()) return null;
    // Always persist pending edits before an outward action, so the PDF,
    // WhatsApp message and confirmed Booking can never disagree with what is
    // on screen.
    const response = await adminEnquiryAPI.saveQuotation(id, buildPayload());
    const saved = response?.data?.data || null;
    setQuotation(saved);
    savedSignatureRef.current = formSignature;
    return saved;
  }, [isLocked, quotation, isDirty, validate, id, buildPayload, formSignature]);

  const handleSave = useCallback(() => {
    if (isAdminCreated && autoBook) {
      handleRateAndBook();
      return;
    }
    saveQuotation();
  }, [isAdminCreated, autoBook, handleRateAndBook, saveQuotation]);

  const handleDownload = useCallback(async () => {
    if (busy) return;
    setBusy('download');
    setActionError(null);
    try {
      if (!isLocked) {
        const saved = await ensureSaved();
        if (!saved) return;
      }
      const response = await adminEnquiryAPI.downloadQuotation(id);
      const blob = new Blob([response.data], { type: 'application/pdf' });
      const url = window.URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = `${referenceCode || id}-Quotation.pdf`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.URL.revokeObjectURL(url);
      setToast('Quotation PDF downloaded.');
    } catch (err) {
      setActionError(
        apiErrorMessage(
          err,
          'The quotation PDF could not be generated. Save the quote first.',
        ),
      );
    } finally {
      setBusy(null);
    }
  }, [busy, isLocked, ensureSaved, id, referenceCode]);

  const handleSend = useCallback(async () => {
    if (busy || isLocked) return;
    setBusy('send');
    setActionError(null);
    try {
      const saved = await ensureSaved();
      if (!saved) return;
      const response = await adminEnquiryAPI.sendQuotation(id);
      const sent = response?.data?.data?.quotation || saved;
      setQuotation(sent);
      setEnquiry((prev) =>
        prev
          ? { ...prev, status: response?.data?.data?.enquiry_status || 'AWAITING_CUSTOMER_ACCEPTANCE' }
          : prev,
      );
      setToast('Quotation sent to the customer.');
      setShareOpen(true);
    } catch (err) {
      setActionError(
        apiErrorMessage(err, 'The quotation could not be sent. Please try again.'),
      );
    } finally {
      setBusy(null);
    }
  }, [busy, isLocked, ensureSaved, id]);

  const handleConfirm = useCallback(async () => {
    if (busy) return;
    if (isLocked) {
      // Confirmed orders are read-only; send the operator to the real booking
      // rather than re-posting the quotation (which would 409).
      navigate(bookingHref || `/admin/enquiries/${id}`);
      return;
    }
    // ADMIN-CREATED enquiries: Confirm order and "Save Rate & Create Booking"
    // are the same atomic conversion. Never call the website-only quotation
    // confirmation path here, because a rate-quoted admin enquiry has no
    // separate Send step to satisfy its unsent guard.
    if (isAdminCreated) {
      await handleRateAndBook();
      return;
    }
    setBusy('confirm');
    setActionError(null);
    try {
      const saved = await ensureSaved();
      if (!saved) return;
      const response = await adminEnquiryAPI.confirmQuotationOrder(id);
      const confirmed = response?.data?.data?.quotation || saved;
      setQuotation(confirmed);
      setToast(
        `Order confirmed. Booking keeps the same ID ${
          response?.data?.data?.reference_code || referenceCode
        }.`,
      );
      navigate(`/admin/enquiries/${id}`);
    } catch (err) {
      setActionError(
        apiErrorMessage(err, 'The order could not be confirmed. Please try again.'),
      );
    } finally {
      setBusy(null);
    }
  }, [
    busy,
    isLocked,
    bookingHref,
    navigate,
    id,
    ensureSaved,
    referenceCode,
    isAdminCreated,
    handleRateAndBook,
  ]);

  /* ── Charges / milestones mutations ──────────────────────────────────── */

  const addCharge = () => {
    if (isLocked || charges.length >= MAX_CHARGES) return;
    setCharges((prev) => [
      ...prev,
      { name: '', rate: '', quantity: '1', unit: 'trip', taxType: 'NO_TAX', taxRate: '5' },
    ]);
  };

  const updateCharge = (index, field, value) => {
    setCharges((prev) =>
      prev.map((c, i) => (i === index ? { ...c, [field]: value } : c)),
    );
  };

  const removeCharge = (index) => {
    setCharges((prev) => prev.filter((_, i) => i !== index));
  };

  const addMilestone = () => {
    if (isLocked || milestones.length >= MAX_MILESTONES) return;
    setMilestones((prev) => [
      ...prev,
      { duePoint: '', amountType: 'FIXED', amountValue: '' },
    ]);
  };

  const updateMilestone = (index, field, value) => {
    setMilestones((prev) =>
      prev.map((m, i) => (i === index ? { ...m, [field]: value } : m)),
    );
  };

  const removeMilestone = (index) => {
    setMilestones((prev) => prev.filter((_, i) => i !== index));
  };

  const copyReference = async () => {
    try {
      await navigator.clipboard.writeText(referenceCode || String(id));
      setToast('Enquiry number copied.');
    } catch {
      setActionError('Clipboard access is unavailable in this browser.');
    }
  };

  /* ── WhatsApp share ──────────────────────────────────────────────────── */

  const shareMessage = useMemo(() => {
    const waSchedule =
      scheduleType === 'FULL_PAYMENT_IN_ADVANCE'
        ? `Payment: ${money(totalBillingAmount)} in advance.`
        : scheduleType === 'BOOKING_ADVANCE_BALANCE'
          ? `Payment: ${money(bookingValue)} at booking, ${money(
              Math.max(0, additionalAdvance),
            )} after loading, ${money(
              Math.max(0, totalBillingAmount - advanceTarget),
            )} at unloading.`
          : `Payment: ${customRows.length} scheduled milestone${
              customRows.length === 1 ? '' : 's'
            }.`;

    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    return [
      `Hello ${customerName},`,
      '',
      `Your Bihar Transport quotation ${referenceCode ? `(${referenceCode})` : ''} is ready.`,
      `Route: ${pickup} → ${drop}${distanceKm ? ` (${distanceKm} km)` : ''}`,
      `Vehicle: ${requestedVehicle}`,
      `Total billing amount: ${money(totalBillingAmount)}`,
      gstType === 'RCM'
        ? `GST: ${money(freightGstAmount)} payable by the recipient under RCM.`
        : gstType === 'FORWARD_CHARGE'
          ? `GST: ${money(freightGstAmount)} included (forward charge).`
          : 'GST: exempt / not applicable.',
      waSchedule,
      `Valid until: ${validUntilDate}`,
      referenceCode && origin ? `${origin}/booking/enquiry/${referenceCode}` : '',
      '',
      '— Bihar Transport',
    ]
      .filter(Boolean)
      .join('\n');
  }, [
    customerName,
    referenceCode,
    pickup,
    drop,
    distanceKm,
    requestedVehicle,
    totalBillingAmount,
    gstType,
    freightGstAmount,
    scheduleType,
    bookingValue,
    additionalAdvance,
    advanceTarget,
    customRows.length,
    validUntilDate,
  ]);

  const whatsappHref = useMemo(() => {
    const digits = String(customerMobile || '').replace(/[^\d]/g, '');
    const withCountry = digits.length === 10 ? `91${digits}` : digits;
    return `https://wa.me/${withCountry}?text=${encodeURIComponent(shareMessage)}`;
  }, [customerMobile, shareMessage]);

  const copyShareMessage = async () => {
    try {
      await navigator.clipboard.writeText(shareMessage);
      setCopied(true);
    } catch {
      setActionError('Clipboard access is unavailable in this browser.');
    }
  };

  /* ── Render guards ───────────────────────────────────────────────────── */

  if (loading) {
    return (
      <AdminShell navItems={DEFAULT_NAV_ITEMS} activeKey="enquiries">
        <PageSkeleton />
      </AdminShell>
    );
  }

  if (loadError || !enquiry) {
    return (
      <AdminShell navItems={DEFAULT_NAV_ITEMS} activeKey="enquiries">
        <div className="mx-auto max-w-lg rounded-xl border border-red-200 bg-white p-8 text-center shadow-sm">
          <AlertCircle className="mx-auto h-9 w-9 text-red-500" aria-hidden="true" />
          <h1 className="mt-3 text-lg font-bold text-slate-900">Enquiry unavailable</h1>
          <p className="mt-1 text-sm text-slate-600">
            {loadError || 'This enquiry could not be found.'}
          </p>
          <Link
            to="/admin/enquiries"
            className="mt-5 inline-flex items-center gap-1.5 rounded-lg bg-[#1e3a5f] px-4 py-2 text-sm font-semibold text-white hover:bg-[#16294a]"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            Back to enquiries
          </Link>
        </div>
      </AdminShell>
    );
  }

  const rateSuffix =
    RATE_TYPES.find((r) => r.key === rateType)?.suffix || '/trip';
  const preparedBy =
    user?.full_name ||
    [user?.first_name, user?.last_name].filter(Boolean).join(' ') ||
    'System Administrator';

  const primaryActionClass =
    'inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#1e3a5f] px-4 py-2 text-[12.5px] font-semibold text-white shadow-sm transition hover:bg-[#16294a] focus:outline-none focus:ring-2 focus:ring-[#1e3a5f]/30 disabled:cursor-not-allowed disabled:opacity-50';
  const secondaryActionClass =
    'inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#CBD5E1] bg-white px-4 py-2 text-[12.5px] font-semibold text-slate-700 transition hover:bg-slate-50 focus:outline-none focus:ring-2 focus:ring-slate-300 disabled:cursor-not-allowed disabled:opacity-50';

  return (
    <AdminShell navItems={DEFAULT_NAV_ITEMS} activeKey="enquiries">
      <div className="mx-auto w-full max-w-[1280px] px-4 pb-28 pt-4 sm:px-6">
        {/* ── Header ───────────────────────────────────────────────────── */}
        <section className="overflow-hidden rounded-xl border border-[#E2E8F0] bg-white shadow-[0_1px_3px_rgba(16,24,40,0.04)]">
          <div className="flex flex-col gap-4 border-b border-[#E2E8F0] px-5 py-4 sm:flex-row sm:items-start sm:justify-between sm:px-6">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1">
                <Link
                  to={`/admin/enquiries/${id}`}
                  className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-slate-600 hover:text-slate-900"
                >
                  <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" /> Back to enquiry
                </Link>
              </div>

              <nav
                aria-label="Breadcrumb"
                className="mt-2 flex flex-wrap items-center gap-1 text-[11.5px] text-slate-500"
              >
                <Link to="/admin" className="hover:text-slate-800">
                  Workspace
                </Link>
                <ChevronRight className="h-3 w-3" aria-hidden="true" />
                <Link to="/admin/enquiries" className="hover:text-slate-800">
                  Enquiries
                </Link>
                <ChevronRight className="h-3 w-3" aria-hidden="true" />
                <span className="font-mono font-semibold text-slate-700">
                  {referenceCode || id}
                </span>
                <ChevronRight className="h-3 w-3" aria-hidden="true" />
                <span className="font-medium text-slate-800">Give rate</span>
              </nav>

              <h1 className="mt-2 text-[22px] font-bold tracking-tight text-slate-900">
                Give rate
              </h1>
              <p className="mt-0.5 text-[12.5px] text-slate-500">
                Build a clear quotation for the customer and choose how payment is collected.
              </p>
              {isAdminCreated ? (
                <span className="mt-2 inline-flex items-center gap-1.5 rounded-full border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-[11px] font-semibold text-indigo-700">
                  <ShieldCheck className="h-3 w-3" aria-hidden="true" />
                  Admin-created · Direct Booking
                </span>
              ) : null}
            </div>

            <div className="flex shrink-0 items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setRefreshing(true);
                  load({ silent: true });
                }}
                disabled={refreshing}
                className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-[11.5px] font-semibold text-slate-700 shadow-sm transition hover:bg-slate-50 disabled:opacity-60"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`}
                  aria-hidden="true"
                />
                Refresh
              </button>
              <Link
                to="/admin/enquiries"
                className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-[11.5px] font-semibold text-slate-700 shadow-sm transition hover:bg-slate-50"
              >
                <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                All enquiries
              </Link>
            </div>
          </div>

          {/* Metadata strip */}
          <div className="grid gap-4 border-b border-[#E2E8F0] bg-[#F8FAFC]/70 px-5 py-3.5 sm:grid-cols-2 sm:px-6 lg:grid-cols-[1.05fr_1.15fr_1.05fr_auto]">
            <div className="min-w-0">
              <span className="block text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                ENQUIRY NO.
              </span>
              <div className="mt-1 flex items-center gap-1.5">
                <span className="font-mono text-[13px] font-semibold text-slate-900">
                  {referenceCode || '—'}
                </span>
                <button
                  type="button"
                  onClick={copyReference}
                  aria-label="Copy enquiry number"
                  className="rounded border border-[#E2E8F0] bg-white p-1 text-slate-400 hover:text-slate-700"
                >
                  <Copy className="h-3 w-3" aria-hidden="true" />
                </button>
              </div>
            </div>

            <div className="min-w-0">
              <span className="block text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                PARTY
              </span>
              <p className="mt-1 truncate text-[13px] font-semibold text-slate-900">
                {customerName}
              </p>
              {customerMobile ? (
                <a
                  href={`tel:${String(customerMobile).replace(/[^\d+]/g, '')}`}
                  className="text-[11px] text-slate-500 underline-offset-2 hover:text-slate-700 hover:underline"
                >
                  {customerMobile}
                </a>
              ) : null}
            </div>

            <div className="min-w-0">
              <span className="block text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                TRIP DATE
              </span>
              <p className="mt-1 text-[13px] font-semibold text-slate-900">
                {formatTripDate(enquiry?.schedule?.pickup_date)}
              </p>
              <p className="text-[11px] text-slate-500">
                {enquiry?.schedule?.pickup_time
                  ? `${String(enquiry.schedule.pickup_time).slice(0, 5)} · Scheduled`
                  : 'Scheduled'}
              </p>
            </div>

            <div className="flex items-start lg:justify-end">
              <div>
                <span className="mb-1 block text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                  STATUS
                </span>
                <StatusPill status={pageStatus} />
              </div>
            </div>
          </div>

          {/* Route bar */}
          <div className="flex flex-col gap-2 px-5 py-3 text-[12.5px] sm:flex-row sm:items-center sm:px-6">
            <div className="flex min-w-0 items-center gap-1.5 text-slate-700">
              <MapPin className="h-3.5 w-3.5 shrink-0 text-emerald-600" aria-hidden="true" />
              <span className="truncate font-medium">{pickup}</span>
            </div>
            <div className="flex min-w-0 flex-1 items-center gap-2 px-1 sm:px-3">
              <span className="h-px flex-1 bg-[#E2E8F0]" aria-hidden="true" />
              <span className="whitespace-nowrap rounded bg-slate-100 px-2 py-0.5 text-[10.5px] font-semibold text-slate-600">
                {distanceKm > 0 ? `${distanceKm} km` : 'Distance not set'}
              </span>
              <span className="h-px flex-1 bg-[#E2E8F0]" aria-hidden="true" />
            </div>
            <div className="flex min-w-0 items-center gap-1.5 text-slate-700">
              <MapPin className="h-3.5 w-3.5 shrink-0 text-rose-500" aria-hidden="true" />
              <span className="truncate font-medium">{drop}</span>
            </div>
          </div>
        </section>

        {actionError ? (
          <div
            ref={errorBannerRef}
            role="alert"
            className="mt-4 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-[12.5px] text-red-700"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span className="flex-1">{actionError}</span>
            <button
              type="button"
              onClick={() => setActionError(null)}
              className="shrink-0 text-[11px] font-semibold underline"
            >
              Dismiss
            </button>
          </div>
        ) : null}

        {isLocked ? (
          <div className="mt-4 flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-[12.5px] text-emerald-800">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>
              This order is confirmed. The quotation is read-only, and the booking keeps the
              same ID{' '}
              <span className="font-mono font-bold">{referenceCode || id}</span>.
            </span>
          </div>
        ) : null}

        {isLocked && bookingNumber ? (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-white px-4 py-3 text-[12.5px] text-emerald-800 shadow-sm">
            <span>
              Booking{' '}
              <span className="font-mono font-bold">{bookingNumber}</span>{' '}
              is ready.
            </span>
            <button
              type="button"
              onClick={() => navigate(bookingHref || `/admin/enquiries/${id}`)}
              className={primaryActionClass}
            >
              View Booking
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        ) : null}

        {isAdminCreated && !isLocked ? (
          <div className="mt-4 rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-3">
            <label className="flex cursor-pointer items-start gap-2.5 text-[12.5px] font-medium text-indigo-900">
              <input
                type="checkbox"
                checked={autoBook}
                onChange={(event) => setAutoBook(event.target.checked)}
                disabled={Boolean(busy)}
                className="mt-0.5 h-4 w-4 shrink-0 rounded border-indigo-300 text-indigo-700 focus:ring-indigo-500"
              />
              <span>
                Customer already accepted this rate — auto-move to Booking
                <span className="mt-0.5 block text-[11px] font-normal text-indigo-700/80">
                  {autoBook
                    ? 'Saving records the accepted rate, creates the Booking and provisions its Trip in one atomic step.'
                    : 'Saving only prepares the quotation. Use Confirm order when the customer confirms.'}
                </span>
              </span>
            </label>
          </div>
        ) : null}

        {/* ── Two-column workspace ─────────────────────────────────────── */}
        <div className="mt-5 grid items-start gap-5 lg:grid-cols-12">
          {/* LEFT — three builder cards. min-w-0 lets the additional-charges
              table scroll inside its own card instead of widening the grid. */}
          <div className="min-w-0 space-y-5 lg:col-span-8">
            {/* Card 1 — Freight rate */}
            <section className="rounded-xl border border-[#E2E8F0] bg-white p-5 shadow-[0_1px_2px_rgba(16,24,40,0.04)] sm:p-6">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                <CardTitle icon={IndianRupee}>Freight rate</CardTitle>
                <span className="text-[11px] text-slate-400">Quote currency: INR</span>
              </div>

              <div>
                <FieldLabel>Rate type</FieldLabel>
                <div
                  role="group"
                  aria-label="Rate type"
                  className="flex rounded-lg bg-slate-100 p-1"
                >
                  {RATE_TYPES.map((option) => {
                    const active = rateType === option.key;
                    return (
                      <button
                        key={option.key}
                        type="button"
                        onClick={() => setRateType(option.key)}
                        disabled={isLocked}
                        aria-pressed={active}
                        className={`flex-1 rounded-md py-1.5 text-[12.5px] font-semibold transition ${
                          active
                            ? 'bg-white text-slate-900 shadow-sm'
                            : 'text-slate-600 hover:text-slate-900'
                        } disabled:cursor-not-allowed disabled:opacity-60`}
                      >
                        {option.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                <div>
                  <FieldLabel required>Rate</FieldLabel>
                  <div className="relative flex items-center">
                    <span className="pointer-events-none absolute left-3 text-[12px] font-semibold text-slate-400">
                      ₹
                    </span>
                    <input
                      value={rate}
                      onChange={(e) => setRate(decimalOnly(e.target.value))}
                      inputMode="decimal"
                      disabled={isLocked}
                      placeholder="0"
                      aria-label="Rate"
                      className="w-full rounded-lg border border-[#CBD5E1] bg-white py-2 pl-8 pr-14 text-[13px] font-medium tabular-nums text-slate-900 outline-none transition focus:border-[#1e3a5f] focus:ring-2 focus:ring-[#1e3a5f]/15 disabled:bg-slate-50 disabled:text-slate-500"
                    />
                    <span className="pointer-events-none absolute right-3 text-[11px] font-semibold text-slate-400">
                      {rateSuffix}
                    </span>
                  </div>
                  <ErrorText>{errors.rate}</ErrorText>
                  <p className="mt-1 text-[11px] text-slate-400">
                    {rateType === 'FIXED'
                      ? 'A flat amount for the whole trip.'
                      : rateType === 'PER_KM'
                        ? distanceKm > 0
                          ? `${money(rateValue)} × ${distanceKm} km = ${money(totalFreight)}`
                          : 'This enquiry has no stored distance.'
                        : weightTons > 0
                          ? `${money(rateValue)} × ${weightTons} ton = ${money(totalFreight)}`
                          : 'This enquiry has no usable tonnage.'}
                  </p>
                </div>

                <div>
                  <FieldLabel>GST type</FieldLabel>
                  <select
                    value={gstType}
                    onChange={(e) => {
                      const next = e.target.value;
                      setGstType(next);
                      if (next === 'EXEMPT') setGstRate('0');
                      else if (toNumber(gstRate) === 0) setGstRate('5');
                    }}
                    disabled={isLocked}
                    aria-label="GST type"
                    className="w-full rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 text-[13px] text-slate-900 outline-none transition focus:border-[#1e3a5f] focus:ring-2 focus:ring-[#1e3a5f]/15 disabled:bg-slate-50 disabled:text-slate-500"
                  >
                    {GST_TYPES.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                  <ErrorText>{errors.gstType}</ErrorText>
                  <p className="mt-1 text-[11px] text-slate-400">
                    {GST_TYPES.find((g) => g.value === gstType)?.hint}
                  </p>
                </div>
              </div>

              <div className="mt-4 grid gap-3 sm:grid-cols-3">
                <div>
                  <FieldLabel>GST rate</FieldLabel>
                  <select
                    value={gstType === 'EXEMPT' ? '0' : gstRate}
                    onChange={(e) => setGstRate(e.target.value)}
                    disabled={isLocked || gstType === 'EXEMPT'}
                    aria-label="GST rate"
                    className="w-full rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 text-[13px] text-slate-900 outline-none transition focus:border-[#1e3a5f] focus:ring-2 focus:ring-[#1e3a5f]/15 disabled:bg-slate-50 disabled:text-slate-500"
                  >
                    {GST_RATES.map((value) => (
                      <option key={value} value={value}>
                        {value}%
                      </option>
                    ))}
                  </select>
                  <ErrorText>{errors.gstRate}</ErrorText>
                </div>

                <div>
                  <FieldLabel>Quotation validity</FieldLabel>
                  <div className="relative flex items-center">
                    <input
                      value={validityDays}
                      onChange={(e) => setValidityDays(digitsOnly(e.target.value))}
                      inputMode="numeric"
                      disabled={isLocked}
                      placeholder="15"
                      aria-label="Quotation validity"
                      className="w-full rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 pr-10 text-[13px] font-medium tabular-nums text-slate-900 outline-none transition focus:border-[#1e3a5f] focus:ring-2 focus:ring-[#1e3a5f]/15 disabled:bg-slate-50 disabled:text-slate-500"
                    />
                    <span className="pointer-events-none absolute right-3 text-[11px] font-semibold text-slate-400">
                      days
                    </span>
                  </div>
                  <ErrorText>{errors.validity}</ErrorText>
                </div>

                <div className="flex items-end">
                  <div className="w-full rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3.5 py-2.5">
                    <span className="block text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                      Total freight
                    </span>
                    <span className="text-[15px] font-bold tabular-nums text-slate-900">
                      {money(totalFreight)}
                    </span>
                  </div>
                </div>
              </div>

              <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[#E2E8F0] pt-3 text-[11px] text-slate-500">
                <span className="inline-flex items-center gap-1.5">
                  <span className="font-bold text-amber-600">ⓘ</span>
                  {gstType === 'RCM'
                    ? 'RCM: GST is payable by the recipient and is not added to the billed amount.'
                    : gstType === 'FORWARD_CHARGE'
                      ? 'Forward charge: GST is included in the total billing amount.'
                      : 'Exempt: no GST is charged on this quotation.'}
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="text-[10px] font-semibold text-amber-600">Calculated on freight</span>
                  <span className="font-semibold text-slate-700">{money(freightGstAmount)}</span>
                </span>
              </div>
            </section>

            {/* Card 2 — Payment schedule */}
            <section className="rounded-xl border border-[#E2E8F0] bg-white p-5 shadow-[0_1px_2px_rgba(16,24,40,0.04)] sm:p-6">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                <CardTitle icon={Calendar}>Payment schedule</CardTitle>
                <span className="text-[11px] text-slate-400">Choose how the customer pays</span>
              </div>

              <div className="grid gap-2 sm:grid-cols-3" role="radiogroup" aria-label="Payment schedule">
                {SCHEDULE_TYPES.map((option) => {
                  const active = scheduleType === option.key;
                  return (
                    <label
                      key={option.key}
                      className={`cursor-pointer rounded-xl border p-3 transition ${
                        active
                          ? 'border-[#1e3a5f] bg-[#F8FAFC] ring-1 ring-[#1e3a5f]/30'
                          : 'border-[#E2E8F0] bg-white hover:border-slate-300'
                      } ${isLocked ? 'cursor-not-allowed opacity-70' : ''}`}
                    >
                      <div className="flex items-start gap-2">
                        <input
                          type="radio"
                          name="payment_schedule_type"
                          value={option.key}
                          checked={active}
                          onChange={() => setScheduleType(option.key)}
                          disabled={isLocked}
                          className="mt-0.5 h-3.5 w-3.5 accent-[#1e3a5f]"
                        />
                        <span>
                          <span
                            className={`block text-[12px] font-semibold leading-snug ${
                              active ? 'text-slate-900' : 'text-slate-700'
                            }`}
                          >
                            {option.label}
                          </span>
                          <span className="mt-0.5 block text-[10.5px] leading-snug text-slate-400">
                            {option.hint}
                          </span>
                        </span>
                      </div>
                    </label>
                  );
                })}
              </div>

              {scheduleType === 'BOOKING_ADVANCE_BALANCE' ? (
                <div className="mt-4 space-y-3">
                  {/* Row 1: Booking amount */}
                  <div className="flex items-center gap-3">
                    <span className="flex-shrink-0 inline-flex items-center justify-center w-6 h-6 rounded-full bg-[#1e3a5f] text-white text-[11px] font-bold">
                      1
                    </span>
                    <div className="flex-1 min-w-0">
                      <p className="text-[12px] font-semibold text-slate-800">Booking amount</p>
                      <p className="text-[10.5px] text-slate-400">Collected at the time of booking</p>
                    </div>
                    <div className="relative flex items-center w-40">
                      <span className="pointer-events-none absolute left-3 text-[12px] font-semibold text-slate-400">₹</span>
                      <input
                        value={bookingAmount}
                        onChange={(e) => setBookingAmount(decimalOnly(e.target.value))}
                        inputMode="decimal"
                        disabled={isLocked}
                        placeholder="0"
                        aria-label="Booking amount"
                        className="w-full rounded-lg border border-[#CBD5E1] bg-white py-2 pl-8 pr-10 text-[13px] font-medium tabular-nums text-slate-900 outline-none transition focus:border-[#1e3a5f] focus:ring-2 focus:ring-[#1e3a5f]/15 disabled:bg-slate-50 disabled:text-slate-500"
                      />
                    </div>
                    <select
                      value={bookingTiming}
                      onChange={(e) => setBookingTiming(e.target.value)}
                      disabled={isLocked}
                      aria-label="Booking amount timing"
                      className="w-[160px] rounded-lg border border-[#CBD5E1] bg-white px-2.5 py-2 text-[12px] text-slate-900 outline-none transition focus:border-[#1e3a5f] focus:ring-2 focus:ring-[#1e3a5f]/15 disabled:bg-slate-50 disabled:text-slate-500"
                    >
                      <option value="At booking">At booking</option>
                      <option value="Before dispatch">Before dispatch</option>
                    </select>
                    <ErrorText>{errors.bookingAmount}</ErrorText>
                  </div>

                  {/* Row 2: Advance after loading */}
                  <div className="flex items-center gap-3">
                    <span className="flex-shrink-0 inline-flex items-center justify-center w-6 h-6 rounded-full bg-[#1e3a5f] text-white text-[11px] font-bold">
                      2
                    </span>
                    <div className="flex-1 min-w-0">
                      <p className="text-[12px] font-semibold text-slate-800">Advance after loading</p>
                      <p className="text-[10.5px] text-slate-400">Percentage of total freight</p>
                    </div>
                    <div className="relative flex items-center w-48">
                      <input
                        value={advancePercentage}
                        onChange={(e) => setAdvancePercentage(decimalOnly(e.target.value))}
                        inputMode="decimal"
                        disabled={isLocked}
                        placeholder="80"
                        aria-label="Advance after loading percentage"
                        className="w-full rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 pr-24 text-[13px] font-medium tabular-nums text-slate-900 outline-none transition focus:border-[#1e3a5f] focus:ring-2 focus:ring-[#1e3a5f]/15 disabled:bg-slate-50 disabled:text-slate-500"
                      />
                      <span className="pointer-events-none absolute right-16 text-[11px] font-semibold text-slate-400">%</span>
                      <span className="pointer-events-none absolute right-3 text-[11px] font-semibold text-emerald-700">
                        {money(advanceTarget)}
                      </span>
                    </div>
                    <select
                      value={advanceTiming}
                      onChange={(e) => setAdvanceTiming(e.target.value)}
                      disabled={isLocked}
                      aria-label="Advance timing"
                      className="w-[160px] rounded-lg border border-[#CBD5E1] bg-white px-2.5 py-2 text-[12px] text-slate-900 outline-none transition focus:border-[#1e3a5f] focus:ring-2 focus:ring-[#1e3a5f]/15 disabled:bg-slate-50 disabled:text-slate-500"
                    >
                      <option value="After loading">After loading</option>
                      <option value="At pickup">At pickup</option>
                    </select>
                    <ErrorText>{errors.advancePercentage}</ErrorText>
                  </div>

                  {/* Row 3: Balance at unloading */}
                  <div className="flex items-center gap-3">
                    <span className="flex-shrink-0 inline-flex items-center justify-center w-6 h-6 rounded-full bg-[#1e3a5f] text-white text-[11px] font-bold">
                      3
                    </span>
                    <div className="flex-1 min-w-0">
                      <p className="text-[12px] font-semibold text-slate-800">Balance at unloading</p>
                      <p className="text-[10.5px] text-slate-400">Remaining amount due</p>
                    </div>
                    <div className="relative flex items-center w-40">
                      <span className="pointer-events-none absolute left-3 text-[12px] font-semibold text-slate-400">₹</span>
                      <input
                        value={amount(Math.max(0, totalBillingAmount - advanceTarget))}
                        readOnly
                        disabled
                        aria-label="Balance at unloading"
                        className="w-full rounded-lg border border-[#E2E8F0] bg-slate-50 py-2 pl-8 pr-3 text-[13px] font-medium tabular-nums text-slate-500"
                      />
                    </div>
                    <select
                      value={balanceTiming}
                      onChange={(e) => setBalanceTiming(e.target.value)}
                      disabled={isLocked}
                      aria-label="Balance timing"
                      className="w-[160px] rounded-lg border border-[#CBD5E1] bg-white px-2.5 py-2 text-[12px] text-slate-900 outline-none transition focus:border-[#1e3a5f] focus:ring-2 focus:ring-[#1e3a5f]/15 disabled:bg-slate-50 disabled:text-slate-500"
                    >
                      <option value="At unloading">At unloading</option>
                      <option value="Within 7 days">Within 7 days</option>
                      <option value="Within 15 days">Within 15 days</option>
                    </select>
                  </div>

                  {/* Status line */}
                  <p
                    className={`flex items-center gap-1.5 text-[11.5px] ${
                      scheduleReconciles ? 'text-emerald-700' : 'text-rose-600'
                    }`}
                  >
                    {scheduleReconciles ? (
                      <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    ) : (
                      <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    )}
                    {scheduleReconciles
                      ? `Payment schedule reconciles to the total billing amount of ${money(totalBillingAmount)}.`
                      : 'The advance must include the booking amount. Adjust the booking amount or advance percentage.'}
                  </p>

                  {/* Helper caption */}
                  <p className="text-[11px] leading-relaxed text-slate-500">
                    The {advancePctValue || 0}% advance is calculated on freight and includes the {money(bookingValue || 0)} booking amount. Balance is calculated against the total billing amount.
                  </p>
                </div>
              ) : scheduleType === 'FULL_PAYMENT_IN_ADVANCE' ? (
                <div className="mt-4 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-4">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <p className="text-[12.5px] font-semibold text-slate-800">
                        Full Payment in Advance
                      </p>
                      <p className="text-[11px] text-slate-500">
                        Entire billing amount collected at booking · balance ₹0
                      </p>
                    </div>
                    <span className="text-[15px] font-bold tabular-nums text-slate-900">
                      {money(totalBillingAmount)}
                    </span>
                  </div>
                  <p className="mt-2 flex items-center gap-1.5 text-[11.5px] text-emerald-700">
                    <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                    The full advance settles the quotation with zero balance.
                  </p>
                </div>
              ) : (
                <div className="mt-4 space-y-2">
                  {customRows.length === 0 ? (
                    <div className="rounded-lg border border-dashed border-[#CBD5E1] bg-[#F8FAFC] px-4 py-5 text-center text-[12px] text-slate-500">
                      Add a milestone to build the custom schedule.
                    </div>
                  ) : (
                    customRows.map((m, index) => (
                      <div
                        key={index}
                        className="grid gap-2 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-2.5 sm:grid-cols-[minmax(0,1fr)_110px_130px_auto]"
                      >
                        <div>
                          <input
                            value={m.duePoint}
                            onChange={(e) => updateMilestone(index, 'duePoint', e.target.value)}
                            disabled={isLocked}
                            placeholder="When is it due?"
                            aria-label={`Milestone ${index + 1} due point`}
                            className="w-full rounded-md border border-[#CBD5E1] bg-white px-2.5 py-1.5 text-[12px] text-slate-900 outline-none focus:border-[#1e3a5f] focus:ring-2 focus:ring-[#1e3a5f]/15 disabled:bg-slate-50"
                          />
                          <ErrorText>{errors[`milestone_${index}`]}</ErrorText>
                        </div>
                        <select
                          value={m.amountType}
                          onChange={(e) => updateMilestone(index, 'amountType', e.target.value)}
                          disabled={isLocked}
                          aria-label={`Milestone ${index + 1} amount type`}
                          className="h-[34px] rounded-md border border-[#CBD5E1] bg-white px-2 text-[12px] text-slate-900 outline-none focus:border-[#1e3a5f] disabled:bg-slate-50"
                        >
                          <option value="FIXED">Fixed ₹</option>
                          <option value="PERCENTAGE">Percent %</option>
                        </select>
                        <div className="relative flex items-center">
                          <input
                            value={m.amountValue}
                            onChange={(e) =>
                              updateMilestone(index, 'amountValue', decimalOnly(e.target.value))
                            }
                            disabled={isLocked}
                            inputMode="decimal"
                            placeholder="0"
                            aria-label={`Milestone ${index + 1} amount`}
                            className="w-full rounded-md border border-[#CBD5E1] bg-white px-2.5 py-1.5 pr-6 text-[12px] tabular-nums text-slate-900 outline-none focus:border-[#1e3a5f] focus:ring-2 focus:ring-[#1e3a5f]/15 disabled:bg-slate-50"
                          />
                          <span className="pointer-events-none absolute right-2 text-[10px] font-semibold text-slate-400">
                            {m.amountType === 'PERCENTAGE' ? '%' : '₹'}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => removeMilestone(index)}
                          disabled={isLocked}
                          aria-label={`Remove milestone ${index + 1}`}
                          className="inline-flex h-[34px] w-8 items-center justify-center rounded-md border border-[#E2E8F0] bg-white text-slate-400 hover:text-rose-600 disabled:opacity-50"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    ))
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <button
                      type="button"
                      onClick={addMilestone}
                      disabled={isLocked || milestones.length >= MAX_MILESTONES}
                      className="inline-flex items-center gap-1 text-[11.5px] font-semibold text-[#1e3a5f] underline-offset-2 hover:underline disabled:opacity-50"
                    >
                      <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                      Add milestone
                    </button>
                    <div className="text-[11.5px] text-slate-500">
                      Scheduled <strong className="text-slate-800">{money(customTotal)}</strong> ·
                      Remaining{' '}
                      <strong className={scheduleRemaining < 0 ? 'text-rose-600' : 'text-slate-800'}>
                        {money(scheduleRemaining)}
                      </strong>
                    </div>
                  </div>
                  <ErrorText>{errors.schedule}</ErrorText>
                </div>
              )}

              <p className="mt-3 border-t border-[#E2E8F0] pt-3 text-[11px] leading-relaxed text-slate-500">
                {scheduleType === 'BOOKING_ADVANCE_BALANCE'
                  ? `The advance after loading is ${advancePctValue}% of freight (${money(
                      advanceTarget,
                    )}) and includes the ${money(
                      bookingValue,
                    )} booking amount, so only ${money(
                      Math.max(0, additionalAdvance),
                    )} is collected at loading. Everything not collected by loading is due at unloading.`
                  : scheduleType === 'FULL_PAYMENT_IN_ADVANCE'
                    ? 'The customer pays the whole bill at booking. No balance remains after the advance.'
                    : 'Each milestone is either a fixed rupee amount or a percentage of the total billing amount. The remaining balance is recalculated as you type.'}
              </p>
            </section>

            {/* Card 3 — Additional charges */}
            <section className="rounded-xl border border-[#E2E8F0] bg-white p-5 shadow-[0_1px_2px_rgba(16,24,40,0.04)] sm:p-6">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                <CardTitle icon={Truck}>Additional charges</CardTitle>
                <span className="text-[11px] text-slate-400">Add charges to this quote</span>
              </div>

              <div className="overflow-x-auto rounded-lg border border-[#E2E8F0]">
                <table className="w-full min-w-[680px] border-collapse text-left">
                  <thead>
                    <tr className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                      <th className="px-3 py-2.5">Charge name</th>
                      <th className="px-3 py-2.5 text-right">Rate (₹)</th>
                      <th className="px-3 py-2.5 text-right">Qty</th>
                      <th className="px-3 py-2.5">Unit</th>
                      <th className="px-3 py-2.5">Tax</th>
                      <th className="px-3 py-2.5 text-right">Total (₹)</th>
                      <th className="w-10 px-2 py-2.5" aria-label="Remove" />
                    </tr>
                  </thead>
                  <tbody>
                    {chargeRows.length > 0 ? (
                      chargeRows.map((c, index) => (
                        <tr
                          key={index}
                          className="border-b border-[#F1F5F9] last:border-b-0 hover:bg-[#F8FAFC]/60"
                        >
                          <td className="px-3 py-2.5">
                            <input
                              value={c.name}
                              onChange={(e) => updateCharge(index, 'name', e.target.value)}
                              disabled={isLocked}
                              placeholder="e.g. Detention"
                              aria-label={`Charge ${index + 1} name`}
                              className="w-full rounded-md border border-transparent bg-transparent px-2 py-1 text-[12px] text-slate-900 outline-none transition focus:border-[#CBD5E1] focus:bg-white"
                            />
                            <ErrorText>{errors[`charge_${index}`]}</ErrorText>
                          </td>
                          <td className="px-3 py-2.5 text-right">
                            <input
                              value={c.rate}
                              onChange={(e) => updateCharge(index, 'rate', decimalOnly(e.target.value))}
                              disabled={isLocked}
                              inputMode="decimal"
                              placeholder="0"
                              aria-label={`Charge ${index + 1} rate`}
                              className="w-24 rounded-md border border-transparent bg-transparent px-2 py-1 text-right text-[12px] tabular-nums text-slate-900 outline-none transition focus:border-[#CBD5E1] focus:bg-white"
                            />
                          </td>
                          <td className="px-3 py-2.5 text-right">
                            <input
                              value={c.quantity}
                              onChange={(e) => updateCharge(index, 'quantity', decimalOnly(e.target.value))}
                              disabled={isLocked}
                              inputMode="decimal"
                              placeholder="1"
                              aria-label={`Charge ${index + 1} quantity`}
                              className="w-16 rounded-md border border-transparent bg-transparent px-2 py-1 text-right text-[12px] tabular-nums text-slate-900 outline-none transition focus:border-[#CBD5E1] focus:bg-white"
                            />
                          </td>
                          <td className="px-3 py-2.5">
                            <select
                              value={c.unit}
                              onChange={(e) => updateCharge(index, 'unit', e.target.value)}
                              disabled={isLocked}
                              aria-label={`Charge ${index + 1} unit`}
                              className="rounded-md border border-transparent bg-transparent px-1.5 py-1 text-[12px] text-slate-700 outline-none transition focus:border-[#CBD5E1] focus:bg-white"
                            >
                              {CHARGE_UNITS.map((unit) => (
                                <option key={unit} value={unit}>
                                  {unit}
                                </option>
                              ))}
                            </select>
                          </td>
                          <td className="px-3 py-2.5">
                            <div className="flex items-center gap-1">
                              <select
                                value={c.taxType}
                                onChange={(e) => updateCharge(index, 'taxType', e.target.value)}
                                disabled={isLocked}
                                aria-label={`Charge ${index + 1} tax type`}
                                className="rounded-md border border-transparent bg-transparent px-1.5 py-1 text-[11.5px] text-slate-700 outline-none transition focus:border-[#CBD5E1] focus:bg-white"
                              >
                                <option value="NO_TAX">No Tax</option>
                                <option value="GST">GST</option>
                              </select>
                              {c.taxType === 'GST' ? (
                                <select
                                  value={c.taxRate}
                                  onChange={(e) => updateCharge(index, 'taxRate', e.target.value)}
                                  disabled={isLocked}
                                  aria-label={`Charge ${index + 1} tax rate`}
                                  className="rounded-md border border-transparent bg-transparent px-1 py-1 text-[11.5px] text-slate-700 outline-none transition focus:border-[#CBD5E1] focus:bg-white"
                                >
                                  {GST_RATES.map((value) => (
                                    <option key={value} value={value}>
                                      {value}%
                                    </option>
                                  ))}
                                </select>
                              ) : null}
                            </div>
                            <span className="px-1.5 text-[10px] text-slate-400">
                              {c.taxType === 'GST' ? `Tax ${money(c.taxAmount)}` : 'No tax'}
                            </span>
                          </td>
                          <td className="px-3 py-2.5 text-right text-[12px] font-semibold tabular-nums text-slate-900">
                            {money(c.rowTotal)}
                          </td>
                          <td className="px-2 py-2.5 text-right">
                            <button
                              type="button"
                              onClick={() => removeCharge(index)}
                              disabled={isLocked}
                              aria-label={`Remove charge ${index + 1}`}
                              className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600 disabled:opacity-50"
                            >
                              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                            </button>
                          </td>
                        </tr>
                      ))
                    ) : (
                      <tr>
                        <td colSpan={7} className="px-4 py-6 text-center text-[12px] text-slate-400">
                          No additional charges. Add detention, loading, or other costs if they apply.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>

              <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-[#E2E8F0] pt-3">
                <button
                  type="button"
                  onClick={addCharge}
                  disabled={isLocked || charges.length >= MAX_CHARGES}
                  className="inline-flex items-center gap-1 text-[11.5px] font-semibold text-[#1e3a5f] underline-offset-2 hover:underline disabled:opacity-50"
                >
                  + Add another charge
                </button>
                <div className="text-right">
                  <span className="text-[11px] font-semibold text-slate-600">
                    Total additional charges:
                  </span>{' '}
                  <span className="text-[13px] font-bold tabular-nums text-slate-900">
                    {money(additionalChargesTotal)}
                  </span>
                  <span className="ml-1 text-[10.5px] text-slate-400">
                    excl. tax
                  </span>
                </div>
              </div>
              <ErrorText>{errors.charges}</ErrorText>
            </section>
          </div>

          {/* RIGHT — sticky summary */}
          <aside className="min-w-0 space-y-5 lg:sticky lg:top-20 lg:col-span-4">
            <section className="rounded-xl border border-[#E2E8F0] bg-white p-5 shadow-[0_1px_2px_rgba(16,24,40,0.04)]">
              <CardTitle icon={IndianRupee}>Quotation summary</CardTitle>
              <div className="mt-4 space-y-2.5 text-[12.5px]">
                <div className="flex items-center justify-between gap-3">
                  <span className="text-slate-600">Freight</span>
                  <span className="font-semibold tabular-nums text-slate-900">
                    {money(rateValue)}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <span className="text-slate-600">Total freight</span>
                  <span className="font-semibold tabular-nums text-slate-900">
                    {money(totalFreight)}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <span className="text-slate-600">
                    GST on freight{' '}
                    <span className="text-[10.5px] text-slate-400">
                      ({gstType === 'EXEMPT' ? 'exempt' : `${gstRateValue}% · ${gstType === 'RCM' ? 'RCM' : 'FCM'}`})
                    </span>
                  </span>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10.5px] font-semibold ${
                      gstType === 'FORWARD_CHARGE'
                        ? 'bg-emerald-50 text-emerald-700'
                        : 'bg-amber-50 text-amber-700'
                    }`}
                  >
                    {gstType === 'FORWARD_CHARGE' ? money(freightGstAmount) : 'Not added'}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <span className="text-slate-600">Additional charges</span>
                  <span className="font-semibold tabular-nums text-slate-900">
                    {money(additionalChargesTotal)}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <span className="text-slate-600">Additional charges tax</span>
                  <span className="font-semibold tabular-nums text-slate-900">
                    {money(additionalChargesTax)}
                  </span>
                </div>
              </div>

              <div className="mt-4 flex items-center justify-between gap-3 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-4 py-3">
                <span className="text-[12.5px] font-semibold text-slate-900">
                  Total billing amount
                </span>
                <span className="text-[19px] font-bold tabular-nums text-slate-900">
                  {money(totalBillingAmount)}
                </span>
              </div>

              <div
                className={`mt-3 rounded-lg border px-3.5 py-2.5 text-[11px] leading-relaxed ${
                  gstType === 'RCM'
                    ? 'border-amber-200 bg-amber-50 text-amber-800'
                    : gstType === 'FORWARD_CHARGE'
                      ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                      : 'border-[#E2E8F0] bg-slate-50 text-slate-600'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    {gstType === 'RCM' ? (
                      <span>RCM tax is payable by the recipient and is not added to the billed amount.</span>
                    ) : gstType === 'FORWARD_CHARGE' ? (
                      <span>Forward charge GST ({gstRateValue}%) is included in the total billing amount.</span>
                    ) : (
                      <span>Exempt / No GST — no GST is charged on this quotation.</span>
                    )}
                  </div>
                  <span className="shrink-0 text-right font-semibold text-slate-700">
                    Calculated on freight {money(totalFreight)}
                  </span>
                </div>
              </div>
            </section>

            <section className="rounded-xl border border-[#E2E8F0] bg-white p-5 shadow-[0_1px_2px_rgba(16,24,40,0.04)]">
              <CardTitle icon={Calendar}>Quote details</CardTitle>
              <div className="mt-4 space-y-2.5 text-[12.5px]">
                <div className="flex items-center justify-between gap-3">
                  <span className="text-slate-600">Valid until</span>
                  <span className="font-semibold text-slate-900">{validUntilDate}</span>
                </div>
                <p className="text-[10.5px] text-slate-400">
                  {toNumber(validityDays) || 15} days from the quotation date.
                </p>
                <div className="flex items-center justify-between gap-3">
                  <span className="text-slate-600">Prepared by</span>
                  <span className="truncate font-semibold text-slate-900">{preparedBy}</span>
                </div>
                {quotation?.quotation_number ? (
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-slate-600">Quotation no.</span>
                    <span className="font-mono text-[11.5px] font-semibold text-slate-900">
                      {quotation.quotation_number}
                    </span>
                  </div>
                ) : null}
                {quotation?.sent_at ? (
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-slate-600">Sent</span>
                    <span className="font-semibold text-slate-900">
                      {formatDate(quotation.sent_at)}
                    </span>
                  </div>
                ) : null}
              </div>
            </section>

            <section className="rounded-xl border border-[#E2E8F0] bg-white p-5 shadow-[0_1px_2px_rgba(16,24,40,0.04)]">
              <div className="flex items-center gap-2 text-[10.5px] font-semibold uppercase tracking-wider text-[#1e3a5f]">
                <ArrowRight className="h-3 w-3" aria-hidden="true" />
                Next step
              </div>
              <p className="mt-2 text-[12px] leading-relaxed text-slate-600">
                {isLocked
                  ? `This order is confirmed. The booking lives in Bookings under the same ID ${referenceCode}.`
                  : isSent
                    ? 'The quotation is with the customer. Follow up, then confirm the order when they agree.'
                    : isQuoted
                      ? 'The rate is saved. Send the quotation for review, or confirm the order if the customer has already agreed.'
                      : 'Enter the rate and payment terms, save the quotation, then send it or confirm the order.'}
              </p>
              {isLocked ? (
                <button
                  type="button"
                  onClick={() => navigate(bookingHref || '/admin/bookings')}
                  className={`${primaryActionClass} mt-3 w-full`}
                >
                  {bookingNumber ? 'View Booking' : 'Open in Bookings'}
                  <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              ) : null}
            </section>
          </aside>
        </div>

        {/* ── Sticky bottom action bar ─────────────────────────────────── */}
        <div className="fixed bottom-0 left-0 right-0 z-30 border-t border-[#E2E8F0] bg-white/95 px-4 py-3 backdrop-blur sm:px-6">
          <div className="mx-auto flex max-w-[1280px] flex-wrap items-center gap-3">
            <div className="flex min-w-0 items-center gap-2 text-[12px] font-semibold text-slate-700">
              <span className="truncate">
                Quotation for{' '}
                <span className="font-mono text-slate-900">{referenceCode || id}</span>
              </span>
              <span
                className={`text-[12px] font-semibold ${
                  isDirty ? 'text-amber-700' : 'text-emerald-600'
                }`}
              >
                {isDirty ? 'Unsaved changes' : 'All changes saved'}
              </span>
            </div>

            <div className="flex-1" />

            <div className="flex flex-wrap items-center justify-end gap-2">
              {!isLocked ? (
                <button
                  type="button"
                  onClick={handleSave}
                  disabled={Boolean(busy)}
                  className={secondaryActionClass}
                >
                  {busy === 'save' || busy === 'book' ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                  ) : isAdminCreated && autoBook ? (
                    <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                  ) : (
                    <Check className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  {isAdminCreated && autoBook
                    ? busy === 'book' || busy === 'save'
                      ? 'Saving & booking…'
                      : 'Save Rate & Create Booking'
                    : busy === 'save'
                      ? 'Saving…'
                      : 'Save quotation'}
                </button>
              ) : null}

              <button
                type="button"
                onClick={handleDownload}
                disabled={Boolean(busy)}
                className={secondaryActionClass}
              >
                {busy === 'download' ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                {busy === 'download' ? 'Generating…' : 'Download quotation'}
              </button>

              {!isLocked ? (
                <>
                  <button
                    type="button"
                    onClick={handleSend}
                    disabled={Boolean(busy)}
                    className={secondaryActionClass}
                  >
                    {busy === 'send' ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                    ) : (
                      <Send className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    {busy === 'send' ? 'Sending…' : 'Send quotation'}
                  </button>

                  <button
                    type="button"
                    onClick={handleConfirm}
                    disabled={Boolean(busy)}
                    className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#0F2942] px-4 py-2 text-[12.5px] font-semibold text-white shadow-sm transition hover:bg-[#16294a] focus:outline-none focus:ring-2 focus:ring-[#0F2942]/30 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {busy === 'confirm' || (isAdminCreated && busy === 'book') ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                    ) : (
                      <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    {isAdminCreated && busy === 'book'
                      ? 'Booking…'
                      : busy === 'confirm'
                        ? 'Confirming…'
                        : 'Confirm order'}
                  </button>
                </>
              ) : bookingHref ? (
                <Link
                  to={bookingHref}
                  className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#0F2942] px-4 py-2 text-[12.5px] font-semibold text-white shadow-sm transition hover:bg-[#16294a] focus:outline-none focus:ring-2 focus:ring-[#0F2942]/30"
                >
                  View Booking
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              ) : (
                <Link
                  to={`/admin/enquiries/${id}`}
                  className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#0F2942] px-4 py-2 text-[12.5px] font-semibold text-white shadow-sm transition hover:bg-[#16294a] focus:outline-none focus:ring-2 focus:ring-[#0F2942]/30"
                >
                  Back to enquiry
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              )}
            </div>
          </div>
        </div>

        {/* ── Share confirmation ───────────────────────────────────────── */}
        {shareOpen ? (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4"
            role="presentation"
            onMouseDown={(event) => {
              if (event.target === event.currentTarget) setShareOpen(false);
            }}
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="share-quotation-title"
              className="w-full max-w-lg rounded-2xl border border-[#E2E8F0] bg-white p-5 shadow-xl"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h2
                    id="share-quotation-title"
                    className="text-lg font-bold text-slate-900"
                  >
                    Quotation sent
                  </h2>
                  <p className="mt-0.5 text-[12px] text-slate-500">
                    Share it with {customerName} on WhatsApp, or copy the message.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShareOpen(false)}
                  aria-label="Close share dialog"
                  className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>

              <textarea
                readOnly
                value={shareMessage}
                aria-label="WhatsApp message preview"
                className="mt-4 h-52 w-full resize-none rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3 text-[11.5px] leading-relaxed text-slate-700 outline-none"
              />

              <div className="mt-4 flex flex-wrap items-center justify-end gap-2">
                <button type="button" onClick={copyShareMessage} className={secondaryActionClass}>
                  {copied ? (
                    <Check className="h-3.5 w-3.5" aria-hidden="true" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  {copied ? 'Copied' : 'Copy message'}
                </button>
                <a
                  href={whatsappHref}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#059669] px-4 py-2 text-[12.5px] font-semibold text-white shadow-sm transition hover:bg-[#047857]"
                >
                  <MessageCircle className="h-3.5 w-3.5" aria-hidden="true" />
                  Open WhatsApp
                </a>
                <button
                  type="button"
                  onClick={() => setShareOpen(false)}
                  className={secondaryActionClass}
                >
                  Done
                </button>
              </div>
            </div>
          </div>
        ) : null}

        <Toast message={toast} onClose={() => setToast(null)} />
      </div>
    </AdminShell>
  );
}
