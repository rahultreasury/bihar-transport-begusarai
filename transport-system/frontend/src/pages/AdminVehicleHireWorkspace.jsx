/**
 * AdminVehicleHireWorkspace — Customer Final Quotation Workspace.
 * Route: /admin/vehicle-hire/:code
 *
 * THE single place a TransportRequest (BTB-XXXXXX) is turned into a priced,
 * customer-accepted final quotation:
 *
 *   1 Enquiry Received ──▶ Final Quote ──▶ Quote Sent ──▶ Customer Accepted ──▶ Moved to Bookings
 *
 * Design: airy two-column layout matching the Give Rate quotation screen.
 * Left column: three white builder cards (Freight Rate & GST, Payment Schedule,
 * Additional Charges). Right column: three light sticky summary cards
 * (Quotation Summary, Quote Details, Next Step). Sticky bottom action bar
 * with Save Draft / Download Quotation PDF / Send Final Quote.
 *
 * Submit calls POST /api/v1/admin/vehicle-hire/:code/send-quote — the server
 * recomputes every total authoritatively, persists the structured quotation
 * on the TransportRequest, moves it to QUOTE_SENT and dispatches WhatsApp.
 * No vehicle or driver is required upfront. Booking promotion to /admin/bookings
 * happens when the customer accepts the quote on /track/:code.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  ArrowRight,
  Calendar,
  Copy,
  FileText,
  IndianRupee,
  List,
  RefreshCw,
  Settings,
  Truck,
} from 'lucide-react';

import AdminShell from '../components/admin-premium/layout/AdminShell';
import { DEFAULT_NAV_ITEMS } from '../components/admin-premium/layout/AdminSidebar';
import { LoadingSkeleton } from '../components/admin-premium/ui/LoadingSkeleton';
import { adminAPI } from '../services/api';
import { formatINR } from '../utils/priceMeterMath';
import { buildQuotationHtml, downloadQuotationPdf } from '../utils/QuotationPdfGenerator';

const STEPS = [
  { key: 'received', label: 'Enquiry Received' },
  { key: 'final', label: 'Final Quote' },
  { key: 'sent', label: 'Quote Sent' },
  { key: 'accepted', label: 'Customer Accepted' },
  { key: 'bookings', label: 'Moved to Bookings' },
];

function activeStepIndex(status) {
  if (status === 'QUOTE_SENT') return 2;
  if (status === 'QUOTE_REJECTED') return 1;
  if (status === 'BOOKING_CONFIRMED') return 3;
  if (['VEHICLE_ASSIGNED', 'TO_LOADING', 'LOADING', 'IN_TRANSIT', 'DELIVERED'].includes(status)) return 4;
  return 1;
}

function statusBadge(status) {
  const map = {
    REQUEST_RECEIVED: ['Waiting for quote', 'bg-amber-50 text-amber-700 border border-amber-200/80 text-xs font-semibold px-2.5 py-0.5 rounded-full'],
    UNDER_REVIEW: ['Waiting for quote', 'bg-amber-50 text-amber-700 border border-amber-200/80 text-xs font-semibold px-2.5 py-0.5 rounded-full'],
    QUOTE_SENT: ['Quote sent', 'bg-emerald-50 text-emerald-700 border border-emerald-200/80 text-xs font-semibold px-2.5 py-0.5 rounded-full'],
    QUOTE_REJECTED: ['Quote declined', 'bg-red-50 text-red-700 border border-red-200/80 text-xs font-semibold px-2.5 py-0.5 rounded-full'],
    BOOKING_CONFIRMED: ['Booking confirmed', 'bg-emerald-50 text-emerald-700 border border-emerald-200/80 text-xs font-semibold px-2.5 py-0.5 rounded-full'],
  };
  return map[status] || [String(status || '').replace(/_/g, ' '), 'bg-slate-100 text-slate-700 border border-slate-200 text-xs font-semibold px-2.5 py-0.5 rounded-full'];
}

function digitsOnly(value) {
  return String(value ?? '').replace(/[^\d]/g, '');
}

function moneyOnly(value) {
  return String(value ?? '').replace(/[^\d.]/g, '');
}

const WAITING_RATE_PER_DAY_INR = 100;
const GST_OPTIONS = [
  { value: 'RCM', label: 'RCM (Reverse Charge)' },
  { value: 'FCM', label: 'Forward Charge (FCM)' },
  { value: 'NONE', label: 'No GST' },
];
const GST_RATE_OPTIONS = [
  { value: '5', label: '5%' },
  { value: '12', label: '12%' },
  { value: '18', label: '18%' },
  { value: '0', label: '0%' },
];

function parseWeightTons(approxWeight) {
  if (!approxWeight) return 1;
  const m = String(approxWeight).match(/([\d.]+)\s*(ton|tons|t|kg|kgs|quintal|qtl)/i);
  if (!m) return 1;
  const val = parseFloat(m[1]);
  const unit = m[2].toLowerCase();
  if (unit.startsWith('kg')) return val / 1000;
  if (unit.startsWith('q') || unit.startsWith('qtl')) return val / 10;
  return val || 1;
}

function CardTitle({ icon: Icon, children }) {
  return (
    <h2 className="flex items-center gap-2 text-base font-semibold text-slate-900">
      <Icon className="h-5 w-5 text-slate-500" aria-hidden="true" />
      {children}
    </h2>
  );
}

function HelperLabel({ children }) {
  return <span className="text-xs text-slate-400">{children}</span>;
}

function MoneyInput({ value, onChange, suffix, disabled }) {
  return (
    <div className="relative flex items-center">
      <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[11px] font-semibold text-slate-400">₹</span>
      <input
        value={value}
        onChange={onChange}
        inputMode="numeric"
        disabled={disabled}
        placeholder="0"
        className={`w-full pl-10 pr-6 rounded-lg border border-slate-300 px-3 py-2 text-sm tabular-nums text-slate-900 outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-600/20 disabled:bg-slate-50 disabled:text-slate-400 ${suffix ? 'pr-10' : ''}`}
      />
      {suffix && (
        <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[11px] font-semibold text-slate-400">{suffix}</span>
      )}
    </div>
  );
}

function computeStructuredPreview({
  rateType = 'FIXED',
  unitRateInr = 0,
  gstType = 'RCM',
  gstRatePercent = 5,
  distanceKm = 0,
  approxWeight = '1 ton',
  additionalChargeItems = [],
  waitingDays = 0,
  additionalChargeInr = 0,
  additionalChargesTaxInr = 0,
  totalBilling = 0,
}) {
  const weightTons = parseWeightTons(approxWeight);
  const unitRate = Math.max(0, Number(unitRateInr) || 0);
  const rate =
    rateType === 'PER_KM'
      ? unitRate * Math.max(0, Number(distanceKm) || 0)
      : rateType === 'PER_TON'
        ? unitRate * weightTons
        : unitRate;
  const baseFreightInr = Math.max(0, Math.round(rate));

  let gstAddedToTotal = 0;
  if (gstType !== 'NONE' && Number(gstRatePercent) > 0) {
    const gstOnFreight = Math.round((baseFreightInr * Number(gstRatePercent)) / 100);
    gstAddedToTotal = gstType === 'FCM' ? gstOnFreight : 0;
  }

  let itemsAdditionalChargeInr = 0;
  let itemsTaxInr = 0;
  let itemsGrossInr = 0;
  const waitingItem = (additionalChargeItems || []).find(
    (c) =>
      c && (String(c.name || '').toLowerCase().includes('waiting') || String(c.name || '').toLowerCase().includes('detention'))
  );
  let computedWaitingDays = Math.max(0, Number(waitingDays) || 0);
  let computedWaitingCharge = 0;

  for (const item of (additionalChargeItems || [])) {
    if (!item) continue;
    const rateItem = Math.max(0, Number(item.rateInr) || 0);
    const quantity = Math.max(0, Number(item.quantity) || 1);
    const subtotal = Math.round(rateItem * quantity);
    const taxPercent = Math.max(0, Math.min(100, Number(item.taxPercent) || 0));
    const taxAmount = Math.round((subtotal * taxPercent) / 100);
    const lineTotal = subtotal + taxAmount;
    itemsAdditionalChargeInr += subtotal;
    itemsTaxInr += taxAmount;
    itemsGrossInr += lineTotal;
    if (waitingItem && item === waitingItem && rateItem === WAITING_RATE_PER_DAY_INR) {
      computedWaitingDays = quantity;
      computedWaitingCharge = quantity * WAITING_RATE_PER_DAY_INR;
    }
  }

  const totalBillingInr = Math.max(0, baseFreightInr + gstAddedToTotal + itemsGrossInr);

  return {
    rateType,
    unitRateInr,
    baseFreightInr,
    gstType,
    gstRatePercent: Number(gstRatePercent) || 0,
    gstOnFreightInr: gstType === 'NONE' ? 0 : Math.round((baseFreightInr * Number(gstRatePercent)) / 100),
    gstAddedToTotal,
    additionalChargeItems: (additionalChargeItems || []).map((item, i) => ({
      id: item.id || `charge-${Date.now()}-${i}`,
      name: String(item.name || '').trim() || 'Additional Charge',
      rateInr: Math.max(0, Number(item.rateInr) || 0),
      quantity: Math.max(0, Number(item.quantity) || 1),
      unitLabel: String(item.unitLabel || '').trim() || 'day',
      taxPercent: Math.max(0, Math.min(100, Number(item.taxPercent) || 0)),
      taxAmountInr: 0,
      lineTotalInr: 0,
    })),
    additionalChargeInr: itemsAdditionalChargeInr,
    additionalChargesTaxInr: itemsTaxInr,
    additionalChargesGrossInr: itemsGrossInr,
    totalBillingInr,
    waitingDays: computedWaitingDays,
    waitingChargeInr: computedWaitingCharge,
  };
}

export default function AdminVehicleHireWorkspace() {
  const { code: rawCode } = useParams();
  const code = String(rawCode || '').toUpperCase();
  const navigate = useNavigate();

  const [enquiry, setEnquiry] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [refreshing, setRefreshing] = useState(false);
  const [toast, setToast] = useState(null);

  const [rateType, setRateType] = useState('FIXED');
  const [unitRateInr, setUnitRateInr] = useState('');
  const [gstType, setGstType] = useState('RCM');
  const [gstRatePercent, setGstRatePercent] = useState('5');
  const [quotationValidityDays, setQuotationValidityDays] = useState('15');
  const [paymentScheduleType, setPaymentScheduleType] = useState('BOOKING_LOADING_BALANCE');
  const [paymentMilestones, setPaymentMilestones] = useState([]);
  const [additionalChargeItems, setAdditionalChargeItems] = useState([]);
  const [additionalChargeNote, setAdditionalChargeNote] = useState('');

  const [busy, setBusy] = useState(false);
  const [draftBusy, setDraftBusy] = useState(false);
  const [pdfBusy, setPdfBusy] = useState(false);
  const [submitError, setSubmitError] = useState(null);
  const [isDirty, setIsDirty] = useState(false);
  const prefilledRef = useRef(false);
  const prefillSnapshotRef = useRef(null);

  const loadEnquiry = useCallback(async ({ silent = false } = {}) => {
    if (silent) setRefreshing(true);
    else setLoading(true);
    try {
      const response = await adminAPI.getV1Enquiry(code);
      const data = response?.data?.data || response?.data?.enquiry || null;
      if (!data?.referenceCode) throw new Error('This request was not found.');
      setEnquiry(data);
      setError(null);
    } catch (err) {
      setError(err?.response?.data?.error?.message || err?.response?.data?.message || err.message || 'Unable to load this request.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [code]);

  useEffect(() => {
    loadEnquiry();
  }, [loadEnquiry]);

  // ── Auto-hydrate rate from customer offer once, on first load ──
  useEffect(() => {
    if (!enquiry || prefilledRef.current) return;
    prefilledRef.current = true;

    setRateType(enquiry.rateType || 'FIXED');
    const baseValue =
      enquiry.unitRateInr > 0
        ? enquiry.unitRateInr
        : enquiry.baseFreightInr > 0
          ? enquiry.baseFreightInr
          : enquiry.customerOfferInr || enquiry.recommendedMinInr || 0;
    const snapshot = {
      rateType: enquiry.rateType || 'FIXED',
      unitRateInr: String(baseValue),
      gstType: enquiry.gstType || 'RCM',
      gstRatePercent: String(enquiry.gstRatePercent != null ? enquiry.gstRatePercent : '5'),
      quotationValidityDays: String(enquiry.quotationValidityDays != null ? enquiry.quotationValidityDays : '15'),
      paymentScheduleType: enquiry.paymentScheduleType || 'BOOKING_LOADING_BALANCE',
      paymentMilestones: Array.isArray(enquiry.paymentMilestones) ? enquiry.paymentMilestones : [],
      additionalChargeItems: Array.isArray(enquiry.additionalChargeItems) ? enquiry.additionalChargeItems : [],
      additionalChargeNote: enquiry.additionalChargeNote || '',
    };
    prefillSnapshotRef.current = snapshot;
    setUnitRateInr(snapshot.unitRateInr);
    setGstType(snapshot.gstType);
    setGstRatePercent(snapshot.gstRatePercent);
    setQuotationValidityDays(snapshot.quotationValidityDays);
    setPaymentScheduleType(snapshot.paymentScheduleType);
    setPaymentMilestones(snapshot.paymentMilestones);
    setAdditionalChargeItems(snapshot.additionalChargeItems);
    setAdditionalChargeNote(enquiry.additionalChargeNote || '');
  }, [enquiry]);

  // ── Track dirty state ──
  useEffect(() => {
    if (!prefilledRef.current || !prefillSnapshotRef.current) return;
    const snap = prefillSnapshotRef.current;
    const dirty =
      rateType !== snap.rateType ||
      String(unitRateInr || '') !== snap.unitRateInr ||
      gstType !== snap.gstType ||
      String(gstRatePercent || '') !== snap.gstRatePercent ||
      String(quotationValidityDays || '') !== snap.quotationValidityDays ||
      paymentScheduleType !== snap.paymentScheduleType ||
      JSON.stringify(paymentMilestones) !== JSON.stringify(snap.paymentMilestones) ||
      JSON.stringify(additionalChargeItems) !== JSON.stringify(snap.additionalChargeItems) ||
      additionalChargeNote !== snap.additionalChargeNote;
    setIsDirty(dirty);
  }, [rateType, unitRateInr, gstType, gstRatePercent, quotationValidityDays, paymentScheduleType, paymentMilestones, additionalChargeItems, additionalChargeNote]);

  // ── Computed totals from client-side preview ──
  const preview = computeStructuredPreview({
    rateType,
    unitRateInr: Number(unitRateInr) || 0,
    gstType,
    gstRatePercent: Number(gstRatePercent) || 0,
    distanceKm: enquiry?.distanceKm ?? 0,
    approxWeight: enquiry?.approxWeight || '1 ton',
    additionalChargeItems,
    additionalChargesTaxInr: 0,
  });

  const customerOfferInr = enquiry?.customerOfferInr ?? enquiry?.quotedAmountInr ?? null;
  const [badgeLabel, badgeClass] = statusBadge(enquiry?.status);
  const stepIdx = activeStepIndex(enquiry?.status);

  const validUntilDate = useMemo(() => {
    const now = new Date();
    const days = Number(quotationValidityDays) || 15;
    const d = new Date(now.getTime() + days * 24 * 60 * 60 * 1000);
    return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
  }, [quotationValidityDays]);

  // ── Save draft ──
  const saveDraft = async () => {
    if (draftBusy) return;
    setDraftBusy(true);
    setSubmitError(null);
    try {
      const response = await adminAPI.saveQuoteDraft(code, {
        rateType,
        unitRateInr: Number(unitRateInr) || 0,
        gstType,
        gstRatePercent: Number(gstRatePercent) || 0,
        quotationValidityDays: Number(quotationValidityDays) || 15,
        paymentScheduleType,
        paymentMilestones,
        additionalChargeItems: preview.additionalChargeItems,
        preparedByName: null,
      });
      if (response?.data?.success) {
        setToast('Quote draft saved.');
        setIsDirty(false);
        loadEnquiry({ silent: true });
      }
    } catch (err) {
      setSubmitError(err?.response?.data?.error?.message || err?.response?.data?.message || 'Unable to save draft.');
    } finally {
      setDraftBusy(false);
    }
  };

  // ── Send Final Quote ──
  const sendQuote = async () => {
    if (busy) return;
    if (preview.totalBillingInr <= 0) {
      setSubmitError('Total billing amount must be greater than zero to send the final quote.');
      return;
    }
    setBusy(true);
    setSubmitError(null);
    try {
      const response = await adminAPI.sendQuoteFromHireWorkspace(code, {
        rateType,
        unitRateInr: Number(unitRateInr) || 0,
        gstType,
        gstRatePercent: Number(gstRatePercent) || 0,
        quotationValidityDays: Number(quotationValidityDays) || 15,
        paymentScheduleType,
        paymentMilestones,
        additionalChargeItems: preview.additionalChargeItems,
      });
      const payload = response?.data?.data || response?.data?.enquiry || null;
      if (payload) setEnquiry(payload);
      setToast(`Final quote sent to ${enquiry?.customerName || 'the customer'}.`);
      setIsDirty(false);
      loadEnquiry({ silent: true });
    } catch (err) {
      setSubmitError(
        err?.response?.data?.error?.message || err?.response?.data?.message || 'Unable to send final quote.'
      );
    } finally {
      setBusy(false);
    }
  };

  // ── Download quotation PDF ──
  const downloadPdf = () => {
    if (pdfBusy) return;
    setPdfBusy(true);
    try {
      const html = buildQuotationHtml({
        quote: {
          rateType,
          unitRateInr: Number(unitRateInr) || 0,
          gstType,
          gstRatePercent: Number(gstRatePercent) || 0,
          gstOnFreightInr: preview.gstOnFreightInr,
          quotationValidityDays: Number(quotationValidityDays) || 15,
          quoteValidUntil: null,
          paymentScheduleType,
          paymentMilestones,
          additionalChargeItems: preview.additionalChargeItems,
          additionalChargesTaxInr: preview.additionalChargesTaxInr,
          totalBillingAmountInr: preview.totalBillingInr,
        },
        request: enquiry,
        vehicleAndDriver: {
          vehicleNumber: enquiry?.assignedVehicleNumber || null,
          vehicleType: enquiry?.vehicleType || null,
          driverName: enquiry?.assignedDriverName || null,
        },
        preparedBy: null,
      });
      downloadQuotationPdf(html, `quotation-${enquiry?.referenceCode || 'BTB'}`);
    } finally {
      setPdfBusy(false);
    }
  };

  const computeMilestoneAmount = (m, total) => {
    const mode = String(m.mode || 'FIXED').toUpperCase();
    const val = Number(m.value ?? m.amountInr ?? 0);
    if (mode === 'PERCENT') return Math.round((total * val) / 100);
    return val;
  };

  if (loading) {
    return (
      <AdminShell navItems={DEFAULT_NAV_ITEMS} activeKey="vehicle-hire">
        <div className="mx-auto max-w-none space-y-4">
          <LoadingSkeleton className="h-12 w-full rounded-2xl" />
          <LoadingSkeleton className="h-32 w-full rounded-2xl" />
          <div className="grid gap-4 lg:grid-cols-2">
            <LoadingSkeleton className="h-72 w-full rounded-2xl" />
            <LoadingSkeleton className="h-72 w-full rounded-2xl" />
          </div>
        </div>
      </AdminShell>
    );
  }

  if (error || !enquiry) {
    return (
      <AdminShell navItems={DEFAULT_NAV_ITEMS} activeKey="vehicle-hire">
        <div className="mx-auto max-w-lg rounded-2xl border border-red-200 bg-red-50 p-8 text-center">
          <h1 className="text-lg font-bold text-red-800">Request unavailable</h1>
          <p className="mt-1 text-sm text-red-700">{error || 'Not found'}</p>
          <button
            type="button"
            onClick={() => navigate('/admin/vehicle-hire')}
            className="mt-4 rounded-xl bg-teal-700 px-4 py-2 text-sm font-semibold text-white"
          >
            Back to Vehicle Hire
          </button>
        </div>
      </AdminShell>
    );
  }

  const routeDisplay = `${enquiry.pickupAddress} → ${enquiry.dropAddress}`;
  const distanceKm = enquiry.distanceKm != null ? enquiry.distanceKm : 0;

  return (
    <AdminShell navItems={DEFAULT_NAV_ITEMS} activeKey="vehicle-hire">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 pt-4 pb-24 space-y-6">
        {/* ── Executive Header Card ── */}
        <section className="bg-white border border-slate-200/90 rounded-xl shadow-[0_1px_3px_rgba(16,24,40,0.04)] overflow-hidden mb-6">
          {/* Row 1 — Primary Action & Title Bar */}
          <div className="px-6 py-4 bg-white border-b border-slate-100 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            {/* Left Block: Breadcrumb + Title + Status Pill */}
            <div className="flex-1">
              {/* Compact breadcrumb */}
              <div className="flex items-center gap-1.5 text-xs text-slate-500 mb-1.5">
                <button
                  type="button"
                  onClick={() => navigate('/admin/vehicle-hire')}
                  className="font-medium text-slate-600 hover:text-slate-900 inline-flex items-center gap-1 whitespace-nowrap"
                >
                  ← Back to Vehicle Hire
                </button>
                <span>/</span>
                <span>Operations</span>
                <span>/</span>
                <span>Vehicle Hire</span>
                <span>/</span>
                <span className="font-mono text-slate-700">#{enquiry.referenceCode}</span>
              </div>

              {/* Title & Status Row */}
              <div className="flex flex-wrap items-center gap-2.5">
                <h1 className="text-xl font-bold text-slate-900 tracking-tight">Give rate</h1>
                <span className={`inline-flex items-center ${badgeClass}`}>
                  {badgeLabel}
                </span>
              </div>

              {/* Subtitle */}
              <p className="text-xs text-slate-500 mt-0.5">
                Build a clear quotation for the customer and choose how payment is collected.
              </p>
            </div>

            {/* Right Block: Proper Non-Wrapping Toolbar */}
            <div className="flex items-center gap-2.5 shrink-0">
              {/* Refresh Button */}
              <button
                type="button"
                onClick={() => { loadEnquiry({ silent: true }); }}
                disabled={refreshing}
                className="inline-flex items-center gap-1.5 whitespace-nowrap px-3.5 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 active:bg-slate-100 text-xs font-medium text-slate-700 shadow-2xs transition cursor-pointer"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`}
                  aria-hidden="true"
                />
                <span>Refresh</span>
              </button>

              {/* View Enquiries Button — never wraps */}
              <button
                type="button"
                onClick={() => navigate('/admin/enquiries')}
                className="inline-flex items-center gap-1.5 whitespace-nowrap px-3.5 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 active:bg-slate-100 text-xs font-medium text-slate-700 shadow-2xs transition cursor-pointer"
              >
                <List className="h-3.5 w-3.5" aria-hidden="true" />
                <span>View Enquiries</span>
                <ArrowRight className="h-3 w-3" aria-hidden="true" />
              </button>
            </div>
          </div>

          {/* Row 2 — Proportional 12-Column Metadata Strip */}
          <div className="px-6 py-3.5 bg-slate-50/70 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-4">
            {/* ENQUIRY NO. (lg:col-span-2) */}
            <div className="space-y-0.5 lg:col-span-2">
              <span className="text-xs text-slate-500 uppercase tracking-wider">ENQUIRY NO.</span>
              <div className="flex items-center gap-2">
                <span className="font-mono font-semibold text-slate-900">#{enquiry.referenceCode}</span>
                <button
                  type="button"
                  title="Copy enquiry number"
                  className="rounded-lg border border-slate-200 px-2 py-0.5 text-[10px] text-slate-500 hover:bg-slate-50 hover:text-slate-700"
                  onClick={() => {
                    navigator.clipboard.writeText(enquiry.referenceCode);
                  }}
                >
                  <Copy className="h-3 w-3" aria-hidden="true" />
                </button>
              </div>
            </div>

            {/* PARTY (lg:col-span-2) */}
            <div className="space-y-0.5 lg:col-span-2">
              <span className="text-xs text-slate-500 uppercase tracking-wider">PARTY</span>
              <p className="font-semibold text-slate-900 truncate">{enquiry.customerName}</p>
              <p className="text-xs text-slate-500 mt-0.5 block">
                <a href={`tel:${enquiry.customerPhone.replace(/[^\d]/g, '')}`} className="underline text-slate-500 hover:text-slate-700">{enquiry.customerPhone}</a>
              </p>
            </div>

            {/* TRIP DATE (lg:col-span-2) */}
            <div className="space-y-0.5 lg:col-span-2">
              <span className="text-xs text-slate-500 uppercase tracking-wider">TRIP DATE</span>
              <p className="text-xs font-semibold text-slate-900">
                {enquiry.pickupDate
                  ? `${String(enquiry.pickupDate).slice(8, 10)} ${new Date(
                      enquiry.pickupDate
                    ).toLocaleString('default', { month: 'short' })} ${new Date(
                      enquiry.pickupDate
                    ).getFullYear()}`
                  : '—'}
                {enquiry.pickupTime ? ` • ${enquiry.pickupTime}` : ''}
              </p>
              <p className="text-xs text-slate-500 mt-0.5">
                Scheduled
              </p>
            </div>

            {/* ROUTE (lg:col-span-4) */}
            <div className="space-y-0.5 lg:col-span-4">
              <span className="text-xs text-slate-500 uppercase tracking-wider">ROUTE</span>
              <p
                className="text-xs font-medium text-slate-800 line-clamp-2 leading-relaxed"
                title={routeDisplay}
              >
                {routeDisplay}
              </p>
              <div className="inline-flex items-center mt-1 px-2 py-0.5 rounded bg-slate-200/70 text-[11px] font-semibold text-slate-700">
                {distanceKm} km
              </div>
            </div>

            {/* VEHICLE & LOAD (lg:col-span-2) */}
            <div className="space-y-0.5 lg:col-span-2">
              <span className="text-xs text-slate-500 uppercase tracking-wider">VEHICLE &amp; LOAD</span>
              <p className="text-xs font-semibold text-slate-900 line-clamp-1">
                {enquiry.vehicleType || '—'} • {enquiry.materialGoods || '—'} • {enquiry.approxWeight || '—'}
              </p>
              {customerOfferInr && (
                <span className="inline-flex items-center mt-1 px-2 py-0.5 rounded-md bg-amber-50 border border-amber-200/80 text-[11px] font-semibold text-amber-800">
                  Customer offer: {formatINR(customerOfferInr)}
                </span>
              )}
            </div>
          </div>
        </section>

        {/* ── Main two-column workspace ── */}
        <div className="grid gap-6 lg:grid-cols-12 items-start">
          {/* Left column: builder cards (8 cols) */}
          <div className="lg:col-span-8 space-y-6">
            {/* ── Card 1: Freight rate ── */}
            <section className="bg-white border border-slate-200/90 rounded-xl shadow-[0_1px_2px_rgba(16,24,40,0.04)] p-6">
              <div className="flex items-center justify-between mb-4">
                <CardTitle icon={IndianRupee}>Freight rate</CardTitle>
                <HelperLabel>Quote currency: INR</HelperLabel>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                {/* Rate type */}
                <div className="col-span-2 sm:col-span-1">
                  <label className="block text-[11px] font-semibold text-slate-500 uppercase tracking-wider mb-1">
                    Rate type
                  </label>
                  <div className="flex gap-1 bg-slate-100 p-1 rounded-lg">
                    {['Fixed', 'Per km', 'Per ton'].map((label) => {
                      const key = label === 'Fixed' ? 'FIXED' : label === 'Per km' ? 'PER_KM' : 'PER_TON';
                      return (
                        <button
                          key={key}
                          type="button"
                          onClick={() => setRateType(key)}
                          className={`flex-1 py-1.5 rounded-md text-sm font-medium transition ${
                            rateType === key
                              ? 'bg-white text-slate-900 shadow-xs'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          {label}
                        </button>
                      );
                    })}
                  </div>
                </div>
                {/* GST type */}
                <div>
                  <label className="block text-[11px] font-semibold text-slate-500 uppercase tracking-wider mb-1">
                    GST type
                  </label>
                  <select
                    value={gstType}
                    onChange={(e) => {
                      setGstType(e.target.value);
                      if (e.target.value === 'NONE') setGstRatePercent('0');
                    }}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-600/20"
                  >
                    {GST_OPTIONS.map((o) => (
                      <option key={o.value} value={o.value}>
                        {o.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                {/* Rate */}
                <div className="col-span-2 sm:col-span-1">
                  <label className="block text-[11px] font-semibold text-slate-500 uppercase tracking-wider mb-1 flex items-center justify-between">
                    Rate<span className="text-[10px] text-slate-400 font-normal">(₹)</span>
                  </label>
                  <MoneyInput
                    value={unitRateInr}
                    onChange={(e) => setUnitRateInr(moneyOnly(e.target.value))}
                    suffix={rateType === 'FIXED' ? '/ trip' : rateType === 'PER_KM' ? '/ km' : '/ ton'}
                  />
                </div>
                {/* GST rate */}
                <div>
                  <label className="block text-[11px] font-semibold text-slate-500 uppercase tracking-wider mb-1">
                    GST rate
                  </label>
                  <select
                    value={gstRatePercent}
                    onChange={(e) => setGstRatePercent(e.target.value)}
                    disabled={gstType === 'NONE'}
                    className={`w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-600/20 ${gstType === 'NONE' ? 'bg-slate-50 disabled' : ''}`}
                  >
                    {GST_RATE_OPTIONS.map((o) => (
                      <option key={o.value} value={o.value} disabled={gstType === 'NONE'}>
                        {o.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                {/* Validity */}
                <div className="col-span-2 sm:col-span-1">
                  <label className="block text-[11px] font-semibold text-slate-500 uppercase tracking-wider mb-1">
                    Quotation validity
                  </label>
                  <div className="relative flex items-center">
                    <input
                      value={quotationValidityDays}
                      onChange={(e) => setQuotationValidityDays(digitsOnly(e.target.value))}
                      inputMode="numeric"
                      placeholder="15"
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm tabular-nums text-slate-900 outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-600/20 pr-8"
                    />
                    <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[11px] font-semibold text-slate-400">
                      days
                    </span>
                  </div>
                </div>
                {/* Total freight */}
                <div className="col-span-2 sm:col-span-1 flex items-end">
                  <div className="bg-slate-50 border border-slate-200 rounded-lg px-3.5 py-2.5 w-full">
                    <label className="block text-[10px] font-semibold uppercase tracking-wider text-slate-500 mb-1">
                      Total freight
                    </label>
                    <span className="text-sm font-semibold text-slate-900 tabular-nums">
                      {formatINR(preview.baseFreightInr)}
                    </span>
                  </div>
                </div>
              </div>

              <div className="mt-4 border-t border-slate-100 pt-3.5 flex items-center justify-between text-xs text-slate-500">
                {gstType === 'RCM' && (
                  <span className="flex items-center gap-1.5">
                    <span className="text-[10px] font-bold text-amber-600">ⓘ</span>
                    RCM tax is payable by the recipient and is not added to the billed amount.
                  </span>
                )}
                <span className="flex items-center gap-1">
                  <span className="text-[10px] font-bold text-amber-600">Calculated on freight</span>
                  <span className="text-slate-600">{formatINR(preview.baseFreightInr)}</span>
                </span>
              </div>
            </section>

            {/* ── Card 2: Payment schedule ── */}
            <section className="bg-white border border-slate-200/90 rounded-xl shadow-[0_1px_2px_rgba(16,24,40,0.04)] p-6">
              <div className="flex items-center justify-between mb-4">
                <CardTitle icon={Calendar}>Payment schedule</CardTitle>
                <HelperLabel>Choose how the customer pays</HelperLabel>
              </div>

              <div className="flex gap-2 mb-5">
                {[['FULL_ADVANCE', 'Full payment in advance'], ['BOOKING_LOADING_BALANCE', 'Booking + loading advance + balance'], ['CUSTOM', 'Custom schedule']].map(
                  ([key, label]) => {
                    const active = paymentScheduleType === key;
                    return (
                      <button
                        key={key}
                        type="button"
                        onClick={() => setPaymentScheduleType(key)}
                        className={`flex-1 rounded-xl border px-4 py-3 text-sm font-semibold transition ${
                          active
                            ? 'border-teal-600/40 bg-teal-50/20 text-teal-700 ring-1 ring-teal-600'
                            : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300'
                        }`}
                      >
                        <span className="text-slate-400">{label}</span>
                      </button>
                    );
                  }
                )}
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs font-semibold text-slate-500 uppercase tracking-wider">
                  <span>Payment milestones</span>
                  <HelperLabel>Remaining balance calculated automatically</HelperLabel>
                </div>

                {paymentMilestones.map((m, i) => {
                  const total = preview.totalBillingInr;
                  const amount = computeMilestoneAmount(m, total);
                  const exceeds = i < paymentMilestones.length - 1 && amount > total;
                  return (
                    <div key={i || m.id} className="flex items-end gap-2 bg-slate-50 rounded-lg p-2.5 border border-slate-100">
                      <div className="flex h-6 w-6 items-center justify-center rounded-full bg-slate-100 text-[10px] font-medium text-slate-600 shrink-0">
                        {i + 1}
                      </div>
                      <div className="flex-1 min-w-0">
                        <span className="block text-[11px] font-semibold text-slate-900">
                          {m.description || (i === 0 ? 'Booking amount' : i === paymentMilestones.length - 1 ? 'Balance at unloading' : `Advance ${i + 1}`)}
                        </span>
                        <span className="text-[10px] text-slate-400">
                          {m.stage || (i === 0 ? 'At booking' : i === paymentMilestones.length - 1 ? 'At unloading' : 'At loading')}
                        </span>
                      </div>
                      <div className="flex items-center gap-2 min-w-[90px]">
                        <span className="text-[11px] text-slate-400">₹</span>
                        <input
                          value={m.amountInr ?? ''}
                          onChange={(e) => {
                            const next = [...paymentMilestones];
                            next[i] = { ...next[i], amountInr: Number(e.target.value) || 0, mode: 'FIXED', stage: next[i].stage || 'AT_BOOKING' };
                            setPaymentMilestones(next);
                          }}
                          inputMode="numeric"
                          placeholder="Amount"
                          className="w-full rounded-lg border border-slate-300 px-2 py-1.5 text-xs tabular-nums text-slate-900 outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-600/20"
                        />
                        <span className={`text-[10px] font-semibold ${exceeds ? 'text-red-600' : 'text-teal-600'}`}>
                          {exceeds ? 'Exceeds total' : formatINR(Math.min(amount, total))}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => setPaymentMilestones(paymentMilestones.filter((_, j) => j !== i))}
                        className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-[10px] text-slate-500 hover:bg-slate-50"
                      >
                        ×
                      </button>
                    </div>
                  );
                })}

                {/* Remaining balance row */}
                <div className="mt-2 pt-2 border-t border-slate-100 flex items-end gap-2">
                  <div className="flex h-6 w-6 items-center justify-center rounded-full bg-slate-100 text-[10px] font-medium text-slate-600 shrink-0">
                    {paymentMilestones.length + 1}
                  </div>
                  <div className="flex-1 min-w-0">
                    <span className="block text-[11px] font-semibold text-slate-900">
                      Balance at unloading
                    </span>
                    <span className="text-[10px] text-slate-400">At unloading</span>
                  </div>
                  <div className="flex items-center gap-2 min-w-[90px]">
                    <span className="text-[11px] text-slate-400">₹</span>
                    <input
                      value=""
                      readOnly
                      className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2 py-1.5 text-xs tabular-nums text-slate-900 font-semibold"
                    />
                    <span className="text-[10px] font-semibold text-teal-600">{formatINR(Math.max(0, preview.totalBillingInr - paymentMilestones.reduce((s, m) => s + computeMilestoneAmount(m, preview.totalBillingInr), 0)))}</span>
                  </div>
                </div>

                {paymentMilestones.length > 0 && (
                  <p className="mt-2 text-xs text-teal-700 flex items-center gap-1.5">
                    ✓ Remaining balance calculated automatically
                  </p>
                )}
              </div>
            </section>

            {/* ── Card 3: Additional charges ── */}
            <section className="bg-white border border-slate-200/90 rounded-xl shadow-[0_1px_2px_rgba(16,24,40,0.04)] p-6">
              <div className="flex items-center justify-between mb-4">
                <CardTitle icon={Truck}>Additional charges</CardTitle>
                <HelperLabel>Add charges to this quote</HelperLabel>
              </div>

              <div className="overflow-x-auto border border-slate-200 rounded-lg mb-4">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="text-[11px] font-medium tracking-wider text-slate-400 uppercase border-b border-slate-100">
                      <th className="px-4 py-2.5">Charge name</th>
                      <th className="px-4 py-2.5 text-right">Rate (₹)</th>
                      <th className="px-4 py-2.5 text-right">Quantity</th>
                      <th className="px-4 py-2.5 text-right">Tax %</th>
                      <th className="px-4 py-2.5 text-right">Total (₹)</th>
                      <th className="px-4 py-2.5 text-right">Delete</th>
                    </tr>
                  </thead>
                  <tbody>
                    {additionalChargeItems.length > 0 ? (
                      additionalChargeItems.map((item, i) => {
                        const lineTotal = Math.round(Number(item.rateInr || 0) * Math.max(1, Number(item.quantity || 1)));
                        const taxAmount = Math.round((lineTotal * Number(item.taxPercent || 0)) / 100);
                        return (
                          <tr key={i} className="border-b border-slate-50 hover:bg-slate-50/50">
                            <td className="px-4 py-3">
                              <input
                                value={item.name || ''}
                                onChange={(e) => {
                                  const next = [...additionalChargeItems];
                                  next[i] = { ...next[i], name: e.target.value };
                                  setAdditionalChargeItems(next);
                                }}
                                placeholder="Charge name"
                                className="w-full text-sm text-slate-900 bg-transparent border-none focus:ring-0 outline-none"
                              />
                            </td>
                            <td className="px-4 py-3 text-right">
                              <div className="relative">
                                <span className="absolute left-2 top-1/2 -translate-y-1/2 text-[11px] text-slate-400">₹</span>
                                <input
                                  value={item.rateInr ?? ''}
                                  onChange={(e) => {
                                    const next = [...additionalChargeItems];
                                    next[i] = { ...next[i], rateInr: Number(e.target.value) || 0 };
                                    setAdditionalChargeItems(next);
                                  }}
                                  inputMode="numeric"
                                  className="w-full text-sm text-slate-900 bg-transparent pl-8 border-none focus:ring-0 outline-none"
                                />
                              </div>
                            </td>
                            <td className="px-4 py-3 text-right">
                              <input
                                value={item.quantity ?? ''}
                                onChange={(e) => {
                                  const next = [...additionalChargeItems];
                                  next[i] = { ...next[i], quantity: Number(e.target.value) || 1 };
                                  setAdditionalChargeItems(next);
                                }}
                                inputMode="numeric"
                                className="w-full text-sm text-slate-900 bg-transparent border-none focus:ring-0 outline-none"
                              />
                            </td>
                            <td className="px-4 py-3 text-right">
                              <input
                                value={item.taxPercent ?? ''}
                                onChange={(e) => {
                                  const next = [...additionalChargeItems];
                                  next[i] = { ...next[i], taxPercent: Number(e.target.value) || 0 };
                                  setAdditionalChargeItems(next);
                                }}
                                inputMode="numeric"
                                className="w-full text-sm text-slate-900 bg-transparent border-none focus:ring-0 outline-none"
                              />
                            </td>
                            <td className="px-4 py-3 text-right">
                              <span className="text-sm font-semibold text-slate-900 tabular-nums">{formatINR(lineTotal + taxAmount)}</span>
                            </td>
                            <td className="px-4 py-3 text-right">
                              <button
                                type="button"
                                onClick={() => setAdditionalChargeItems(additionalChargeItems.filter((_, j) => j !== i))}
                                className="text-slate-400 hover:text-red-600"
                              >
                                ×
                              </button>
                            </td>
                          </tr>
                        );
                      })
                    ) : (
                      <tr>
                        <td colSpan="6" className="px-4 py-6 text-center text-slate-400 text-sm">
                          No additional charges
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>

              <div className="flex items-center justify-between gap-3 pt-3 border-t border-slate-100">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setAdditionalChargeItems([...additionalChargeItems, { name: '', rateInr: 0, quantity: 1, unitLabel: 'day', taxPercent: 0 }])}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-teal-600 hover:text-teal-700 underline-offset-2 hover:underline"
                  >
                    + Add another charge
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setAdditionalChargeItems([
                        ...additionalChargeItems,
                        { name: 'Waiting / Detention', rateInr: WAITING_RATE_PER_DAY_INR, quantity: 1, unitLabel: 'day', taxPercent: 0 },
                      ])
                    }
                    className="inline-flex items-center gap-1.5 rounded-lg border border-teal-200 bg-teal-50 px-3 py-1.5 text-xs font-semibold text-teal-700"
                  >
                    + Waiting (₹100/day)
                  </button>
                </div>
                <div className="flex items-end gap-1">
                  <span className="text-xs font-semibold text-slate-600">Total additional charges:</span>
                  <span className="text-sm font-bold text-slate-800 tabular-nums">
                    {formatINR(preview.additionalChargesGrossInr)}
                  </span>
                </div>
              </div>
            </section>
          </div>

          {/* Right column: sticky summary sidebar (4 cols) */}
          <aside className="lg:col-span-4 sticky top-20 space-y-5 max-h-[calc(100vh-140px)] overflow-y-auto pr-2">
            {/* ── Card: Quotation summary ── */}
            <section className="bg-white border border-slate-200/90 rounded-xl shadow-[0_1px_2px_rgba(16,24,40,0.04)] p-6">
              <CardTitle icon={IndianRupee}>Quotation summary</CardTitle>
              <div className="space-y-3 text-sm">
                <div className="flex justify-between">
                  <span className="text-slate-600">Freight</span>
                  <span className="font-semibold text-slate-900 tabular-nums">{formatINR(preview.baseFreightInr)}</span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-600">GST on freight ({gstType.toUpperCase()} {gstRatePercent}%)</span>
                  <span className="flex items-center gap-1 text-[11px] font-semibold {gstType === 'RCM' ? 'bg-amber-50 text-amber-700' : 'bg-emerald-50 text-emerald-700'} px-2 py-0.5 rounded-full">
                    {preview.gstAddedToTotal > 0 ? formatINR(preview.gstAddedToTotal) : 'Not added'}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600">Additional charges</span>
                  <span className="font-semibold text-slate-900 tabular-nums">{formatINR(preview.additionalChargeInr)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600">Additional charges tax</span>
                  <span className="font-semibold text-slate-900 tabular-nums">{formatINR(preview.additionalChargesTaxInr)}</span>
                </div>
              </div>
              <div className="mt-4 bg-slate-50 border border-slate-200/80 rounded-lg px-4 py-3.5 flex items-center justify-between">
                <span className="text-sm font-semibold text-slate-900">Total billing amount</span>
                <span className="text-xl font-bold text-slate-900 tabular-nums">{formatINR(preview.totalBillingInr)}</span>
              </div>
            </section>

            {/* ── Card: Quote details ── */}
            <section className="bg-white border border-slate-200/90 rounded-xl shadow-[0_1px_2px_rgba(16,24,40,0.04)] p-6">
              <CardTitle icon={Calendar}>Quote details</CardTitle>
              <div className="space-y-3 text-sm">
                <div className="flex justify-between">
                  <span className="text-slate-600">Valid until</span>
                  <span className="font-semibold text-slate-900">{validUntilDate}</span>
                </div>
                <p className="text-[10px] text-slate-400">{quotationValidityDays || 15} days from the quotation date.</p>
                <div className="flex justify-between">
                  <span className="text-slate-600">Prepared by</span>
                  <span className="font-semibold text-slate-900">System Administrator</span>
                </div>
              </div>
            </section>

            {/* ── Card: Next step ── */}
            <section className="bg-white border border-slate-200/90 rounded-xl shadow-[0_1px_2px_rgba(16,24,40,0.04)] p-6">
              <div className="flex items-center gap-2 text-xs font-semibold text-teal-700 uppercase tracking-wider mb-2">
                <ArrowRight className="h-3 w-3" aria-hidden="true" />
                Next step
              </div>
              <p className="text-sm text-slate-600">
                Save your rate, send the quotation for customer review, or confirm the order if the customer has already agreed.
              </p>
            </section>
          </aside>
        </div>

        {/* ── Accepted → Bookings notice ── */}
        {enquiry && ['BOOKING_CONFIRMED'].includes(enquiry.status) && (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-center">
            <p className="text-[12px] font-semibold text-emerald-800">
              Customer accepted — this order now lives in Bookings under the same ID{' '}
              <span className="font-mono font-bold">#{enquiry.referenceCode}</span>.
            </p>
            <button
              type="button"
              onClick={() => navigate('/admin/bookings')}
              className="mt-2 rounded-xl bg-teal-700 px-4 py-2 text-sm font-bold text-white"
            >
              Open in Bookings
            </button>
          </div>
        )}

        {/* ── Sticky bottom action bar ── */}
        <div className="fixed bottom-0 left-0 right-0 z-30 bg-white/95 backdrop-blur border-t border-slate-200 px-6 py-3.5">
          <div className="max-w-7xl mx-auto flex items-center gap-3">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-700">
              Quotation for{' '}
              <span className="font-mono text-slate-900">#{enquiry.referenceCode}</span>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold border {isDirty ? 'border-amber-100 bg-amber-50 text-amber-800' : 'border-emerald-100 bg-emerald-50 text-emerald-800'}">
                • {isDirty ? 'Unsaved changes' : 'Saved'}
              </span>
            </div>
            <div className="flex-1"></div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={saveDraft}
                disabled={draftBusy || !isDirty}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <Settings className="h-3.5 w-3.5" aria-hidden="true" />
                {draftBusy ? 'Saving…' : 'Save quotation'}
              </button>
              <button
                type="button"
                onClick={downloadPdf}
                disabled={pdfBusy}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                {pdfBusy ? 'Generating…' : 'Download quotation'}
              </button>
              <button
                type="button"
                onClick={sendQuote}
                disabled={busy || preview.totalBillingInr <= 0}
                className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-5 py-2 text-sm font-semibold text-white shadow-xs hover:bg-teal-800 disabled:opacity-60 disabled:cursor-not-allowed"
              >
                {busy ? (
                  <>
                    <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-white/40 border-t-white" aria-hidden="true" />
                    Sending…
                  </>
                ) : (
                  <>
                    Send quotation{' '}
                    <span className="tabular-nums">{formatINR(preview.totalBillingInr)}</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      </div>
    </AdminShell>
  );
}
