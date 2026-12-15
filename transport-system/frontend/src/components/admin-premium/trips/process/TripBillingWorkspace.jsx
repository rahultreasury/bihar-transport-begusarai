/**
 * TripBillingWorkspace.jsx
 * ============================================================================
 * The Billing tab's CUSTOMER FINAL BILLING studio.
 *
 * WHAT THE OPERATOR SEES
 *   · the existing CUSTOMER KPI header (same facts as the finance workspace);
 *   · a bill that is EXTRACTED from the live trip record, never typed twice;
 *   · Single-Vehicle / Multi-Vehicle format controls with an auto-detection
 *     badge, because the backend recommends the format from the real vehicles
 *     attached to the trip;
 *   · editable bill metadata, vehicle/trip rows, the eight additional charges,
 *     notes and terms;
 *   · a live A4 preview rendered by the SAME backend PDF renderer the customer
 *     downloads, so what is on screen is the document, not a lookalike;
 *   · every generated bill with DRAFT / GENERATED / SENT / PAID badges and its
 *     own PDF and send actions.
 *
 * WRITES ARE EXPLICIT
 *   Editing the form only re-renders the preview through the non-mutating
 *   preview endpoint. Nothing reaches the database until "Generate Bill of
 *   Supply" or "Save Draft" is pressed, and a sent/paid bill cannot be
 *   regenerated (the backend rejects it).
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle, CalendarDays, CheckCircle2, Download, Eye, FileText,
  Loader2, Mail, MapPin, MessageCircle, Plus, Receipt, RefreshCw, Send,
  Sparkles, Trash2, Truck, User,
} from 'lucide-react';

import { SectionCard } from '../../ui';
import {
  Badge, Facts, Notice, cx, fmtDate, inr,
} from './dispatchAtoms';
import { tripBillingAPI } from '../../../../services/api';

/* -------------------------------------------------------------------------- */
/* Local helpers                                                              */
/* -------------------------------------------------------------------------- */

const INPUT =
  'mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-[12px] text-slate-800 outline-none transition placeholder:text-slate-400 focus:border-[#D97706] focus:ring-2 focus:ring-amber-100';

const LABEL = 'text-[9.5px] font-bold uppercase tracking-[0.1em] text-slate-500';

const CHARGE_FALLBACK = [
  ['loadingCharges', 'Loading Charges'],
  ['unloadingCharges', 'Unloading Charges'],
  ['packingCharges', 'Packing Charges'],
  ['detentionCharges', 'Detention Charges'],
  ['labourCharges', 'Labour Charges'],
  ['tollCharges', 'Toll Charges'],
  ['parkingCharges', 'Parking Charges'],
  ['otherCharges', 'Other Charges'],
];

const FORMAT_LABEL = {
  SINGLE_VEHICLE: 'Single Vehicle',
  MULTI_VEHICLE: 'Multi-Vehicle / Consolidated',
};

const SUPPLY_LABEL = {
  EXEMPT_SUPPLY: 'Bill of Supply · Exempt',
  RCM: 'Bill of Supply · RCM',
  TAXABLE: 'Tax Invoice · Taxable',
};

function round2(value) {
  return Math.round((Number(value) || 0) * 100) / 100;
}

function todayInput() {
  return new Date().toISOString().slice(0, 10);
}

function toDateInput(value) {
  if (!value) return '';
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  return d.toISOString().slice(0, 10);
}

function datePayload(value) {
  if (!value) return null;
  return `${value}T00:00:00.000Z`;
}

function normaliseLine(line = {}) {
  return {
    tripId: line.tripId ?? line.trip_id ?? null,
    srNo: line.srNo ?? line.sr_no ?? undefined,
    tripDate: toDateInput(line.tripDate ?? line.trip_date) || todayInput(),
    lrGrNo: line.lrGrNo ?? line.lr_gr_no ?? '',
    fromLocation: line.fromLocation ?? line.from_location ?? '',
    toLocation: line.toLocation ?? line.to_location ?? '',
    vehicleNo: line.vehicleNo ?? line.vehicle_no ?? '',
    description: line.description ?? 'Transportation Service',
    sacCode: line.sacCode ?? line.sac_code ?? '996511',
    qtyLabel: line.qtyLabel ?? line.qty_label ?? '1 Trip',
    qty: line.qty ?? 1,
    rate: line.rate ?? 0,
    amount: line.amount ?? 0,
    sortOrder: line.sortOrder ?? line.sort_order ?? 0,
  };
}

function normaliseCharges(input, fields) {
  const out = {};
  for (const [key] of fields) out[key] = Number(input?.[key] ?? 0) || 0;
  return out;
}

function computeTotals(form) {
  const freight = round2(
    (form.lineItems || []).reduce((sum, line) => sum + (Number(line.amount) || 0), 0),
  );
  const additional = round2(
    Object.values(form.additionalCharges || {}).reduce(
      (sum, value) => sum + (Number(value) || 0),
      0,
    ),
  );
  const beforeTax = round2(freight + additional);
  const rate = Number(form.gstRate) || 0;
  const gst = form.supplyType === 'TAXABLE' ? round2((beforeTax * rate) / 100) : 0;
  return {
    freight,
    additional,
    beforeTax,
    gst,
    grandTotal: round2(beforeTax + gst),
  };
}

function detectedFormatFor(lineItems) {
  const vehicles = new Set(
    (lineItems || [])
      .map((line) => String(line.vehicleNo || '').trim().toUpperCase())
      .filter(Boolean),
  );
  return lineItems.length > 1 || vehicles.size > 1 ? 'MULTI_VEHICLE' : 'SINGLE_VEHICLE';
}

function statusTone(status) {
  switch (String(status || '').toUpperCase()) {
    case 'PAID':
    case 'COMPLETED':
      return 'green';
    case 'SENT':
      return 'green';
    case 'GENERATED':
      return 'blue';
    case 'PARTIALLY_PAID':
      return 'orange';
    case 'DRAFT':
      return 'grey';
    case 'CANCELLED':
      return 'red';
    default:
      return 'grey';
  }
}

function invoiceDisplayStatus(invoice) {
  if (!invoice) return 'DRAFT';
  if (invoice.status === 'SENT' && invoice.paymentStatus === 'PAID') return 'PAID';
  return invoice.status || 'GENERATED';
}

function buildPayload(form, status) {
  return {
    billFormat: form.billFormat,
    supplyType: form.supplyType,
    placeOfSupply: form.placeOfSupply || 'Bihar',
    gstRate: form.supplyType === 'TAXABLE' ? Number(form.gstRate) || 0 : 0,
    poWorkOrderNo: form.poWorkOrderNo || '',
    invoiceDate: datePayload(form.invoiceDate),
    dueDate: datePayload(form.dueDate),
    billingPeriodFrom: datePayload(form.billingPeriodFrom),
    billingPeriodTo: datePayload(form.billingPeriodTo),
    customer: {
      name: form.customer.name || '',
      contactPerson: form.customer.contactPerson || '',
      address: form.customer.address || '',
      gstin: form.customer.gstin || '',
      mobile: form.customer.mobile || '',
      email: form.customer.email || '',
    },
    lineItems: (form.lineItems || []).map((line, index) => ({
      tripId: line.tripId || null,
      tripDate: datePayload(line.tripDate),
      lrGrNo: line.lrGrNo || '',
      fromLocation: line.fromLocation || '',
      toLocation: line.toLocation || '',
      vehicleNo: line.vehicleNo || '',
      description: line.description || '',
      sacCode: line.sacCode || '996511',
      qtyLabel: line.qtyLabel || '1 Trip',
      qty: Number(line.qty) || 1,
      rate: Number(line.rate) || 0,
      amount: Number(line.amount) || 0,
      sortOrder: index,
    })),
    additionalCharges: form.additionalCharges,
    notes: form.notes || '',
    terms: form.terms || '',
    ...(status ? { status } : {}),
  };
}

async function errorMessage(error) {
  const data = error?.response?.data;
  if (data instanceof Blob) {
    try {
      const text = await data.text();
      try {
        const parsed = JSON.parse(text);
        return parsed.message || 'The request could not be completed.';
      } catch {
        return text.slice(0, 300) || 'The request could not be completed.';
      }
    } catch {
      return 'The request could not be completed.';
    }
  }
  return (
    data?.message ||
    error?.response?.statusText ||
    error?.message ||
    'The request could not be completed.'
  );
}

function openPdfBlob(blob) {
  const file = new Blob([blob], { type: 'application/pdf' });
  const url = URL.createObjectURL(file);
  window.open(url, '_blank', 'noopener,noreferrer');
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/* -------------------------------------------------------------------------- */
/* Small presentational pieces                                                */
/* -------------------------------------------------------------------------- */

function Field({ label, children, className = '' }) {
  return (
    <label className={cx('block min-w-0', className)}>
      <span className={LABEL}>{label}</span>
      {children}
    </label>
  );
}

function Pill({ active, onClick, children, disabled = false }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={cx(
        'rounded-full px-3 py-1.5 text-[11px] font-bold transition disabled:cursor-not-allowed disabled:opacity-50',
        active
          ? 'bg-[#0F2942] text-white shadow-sm'
          : 'text-slate-600 hover:bg-white hover:text-[#0F2942]',
      )}
    >
      {children}
    </button>
  );
}

function Busy({ label }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <Loader2 size={13} className="animate-spin" aria-hidden="true" />
      {label}
    </span>
  );
}

/* -------------------------------------------------------------------------- */
/* Main                                                                       */
/* -------------------------------------------------------------------------- */

export default function TripBillingWorkspace({ tripId, financials = null }) {
  const [workspace, setWorkspace] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);
  const [form, setForm] = useState(null);
  const [invoices, setInvoices] = useState([]);
  const [recommendedFormat, setRecommendedFormat] = useState('SINGLE_VEHICLE');
  const [chargeFields, setChargeFields] = useState(CHARGE_FALLBACK);
  const [eligibleTrips, setEligibleTrips] = useState([]);

  const [previewUrl, setPreviewUrl] = useState(null);
  const [previewBusy, setPreviewBusy] = useState(false);
  const [previewError, setPreviewError] = useState(null);

  const [busy, setBusy] = useState(null); // 'GENERATE' | 'DRAFT' | `SEND:${id}` | `PDF:${id}`
  const [notice, setNotice] = useState(null);
  const [error, setError] = useState(null);
  const [dirty, setDirty] = useState(false);

  const previewUrlRef = useRef(null);
  const initialisedRef = useRef(false);

  /* ── Load the live extraction ─────────────────────────────────────────── */

  const applyWorkspace = useCallback((data, { keepEdits = false } = {}) => {
    setWorkspace(data);
    setInvoices(Array.isArray(data.existingInvoices) ? data.existingInvoices : []);
    setRecommendedFormat(data.recommendedFormat || 'SINGLE_VEHICLE');
    setEligibleTrips(Array.isArray(data.eligibleTrips) ? data.eligibleTrips : []);
    if (Array.isArray(data.additionalChargeFields) && data.additionalChargeFields.length > 0) {
      setChargeFields(data.additionalChargeFields.map((field) => [field.key, field.label]));
    }

    if (keepEdits && initialisedRef.current) return;

    const fields = Array.isArray(data.additionalChargeFields) && data.additionalChargeFields.length > 0
      ? data.additionalChargeFields.map((field) => [field.key, field.label])
      : CHARGE_FALLBACK;

    const defaults = data.defaults || {};
    const next = {
      billFormat: defaults.billFormat || data.recommendedFormat || 'SINGLE_VEHICLE',
      supplyType: defaults.supplyType || 'EXEMPT_SUPPLY',
      placeOfSupply: defaults.placeOfSupply || 'Bihar',
      poWorkOrderNo: defaults.poWorkOrderNo || '',
      invoiceDate: toDateInput(defaults.invoiceDate) || todayInput(),
      dueDate: toDateInput(defaults.dueDate) || todayInput(),
      billingPeriodFrom: toDateInput(defaults.billingPeriodFrom) || todayInput(),
      billingPeriodTo: toDateInput(defaults.billingPeriodTo) || todayInput(),
      gstRate: Number(defaults.gstRate) || 0,
      notes: defaults.notes || '',
      terms: defaults.terms || '',
      customer: {
        name: data.customer?.name || '',
        contactPerson: data.customer?.contactPerson || '',
        address: data.customer?.address || '',
        gstin: data.customer?.gstin || '',
        mobile: data.customer?.mobile || '',
        email: data.customer?.email || '',
      },
      lineItems: (data.lineItems || []).map(normaliseLine),
      additionalCharges: normaliseCharges(data.additionalCharges, fields),
    };

    setForm(next);
    initialisedRef.current = true;
    setDirty(false);
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const response = await tripBillingAPI.getWorkspace(tripId);
      const data = response.data?.data;
      if (!data) throw new Error(response.data?.message || 'Billing workspace could not be loaded');
      applyWorkspace(data);
    } catch (err) {
      setLoadError(err?.response?.data?.message || err.message || 'Billing workspace could not be loaded');
    } finally {
      setLoading(false);
    }
  }, [tripId, applyWorkspace]);

  useEffect(() => {
    initialisedRef.current = false;
    load();
  }, [load]);

  /* ── Live preview ─────────────────────────────────────────────────────── */

  useEffect(() => {
    if (!form) return undefined;

    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setPreviewBusy(true);
      setPreviewError(null);
      try {
        const response = await tripBillingAPI.preview(
          tripId,
          buildPayload(form),
          { signal: controller.signal },
        );
        const blob = new Blob([response.data], { type: 'application/pdf' });
        const url = URL.createObjectURL(blob);
        if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
        previewUrlRef.current = url;
        setPreviewUrl(url);
      } catch (err) {
        if (err?.code === 'ERR_CANCELED' || err?.name === 'CanceledError') return;
        setPreviewError(await errorMessage(err));
      } finally {
        if (!controller.signal.aborted) setPreviewBusy(false);
      }
    }, 550);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [form, tripId]);

  useEffect(
    () => () => {
      if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
    },
    [],
  );

  /* ── Form mutations ───────────────────────────────────────────────────── */

  const patchForm = useCallback((patch) => {
    setForm((prev) => (prev ? { ...prev, ...patch } : prev));
    setDirty(true);
    setNotice(null);
    setError(null);
  }, []);

  const patchCustomer = useCallback((patch) => {
    setForm((prev) => (prev ? { ...prev, customer: { ...prev.customer, ...patch } } : prev));
    setDirty(true);
    setNotice(null);
  }, []);

  const patchCharge = useCallback((key, value) => {
    setForm((prev) => (prev
      ? { ...prev, additionalCharges: { ...prev.additionalCharges, [key]: value } }
      : prev));
    setDirty(true);
    setNotice(null);
  }, []);

  const updateLine = useCallback((index, patch, { recalc = false } = {}) => {
    setForm((prev) => {
      if (!prev) return prev;
      const lineItems = prev.lineItems.map((line, i) => {
        if (i !== index) return line;
        const next = { ...line, ...patch };
        if (recalc) {
          next.amount = round2((Number(next.qty) || 0) * (Number(next.rate) || 0));
        }
        return next;
      });
      return { ...prev, lineItems };
    });
    setDirty(true);
    setNotice(null);
    setError(null);
  }, []);

  const addLine = useCallback(() => {
    setForm((prev) => {
      if (!prev) return prev;
      const lineItems = [
        ...prev.lineItems,
        normaliseLine({
          tripDate: prev.invoiceDate || todayInput(),
          description: 'Transportation Service',
          qtyLabel: '1 Trip',
          qty: 1,
          rate: 0,
          amount: 0,
        }),
      ];
      return { ...prev, lineItems, billFormat: lineItems.length > 1 ? 'MULTI_VEHICLE' : prev.billFormat };
    });
    setDirty(true);
    setNotice(null);
  }, []);

  const removeLine = useCallback((index) => {
    setForm((prev) => {
      if (!prev || prev.lineItems.length <= 1) return prev;
      return { ...prev, lineItems: prev.lineItems.filter((_, i) => i !== index) };
    });
    setDirty(true);
    setNotice(null);
  }, []);

  const attachTrip = useCallback((value) => {
    const selected = eligibleTrips.find((row) => row.tripId === Number(value));
    if (!selected) return;
    setForm((prev) => {
      if (!prev) return prev;
      if (prev.lineItems.some((line) => Number(line.tripId) === selected.tripId)) return prev;
      const lineItems = [
        ...prev.lineItems,
        normaliseLine({
          tripId: selected.tripId,
          tripDate: selected.tripDate,
          lrGrNo: selected.lrGrNo || '',
          fromLocation: selected.fromLocation || '',
          toLocation: selected.toLocation || '',
          vehicleNo: selected.vehicleNo || '',
          description: selected.description || 'Transportation Service',
          qtyLabel: '1 Trip',
          qty: 1,
          rate: selected.freight || 0,
          amount: selected.freight || 0,
        }),
      ];
      return {
        ...prev,
        lineItems,
        billFormat: lineItems.length > 1 ? 'MULTI_VEHICLE' : prev.billFormat,
      };
    });
    setEligibleTrips((prev) => prev.filter((row) => row.tripId !== selected.tripId));
    setDirty(true);
    setNotice(null);
    setError(null);
  }, [eligibleTrips]);

  /* ── Totals shown in the editor ───────────────────────────────────────── */

  const totals = useMemo(() => (form ? computeTotals(form) : null), [form]);
  const detectedFormat = useMemo(
    () => (form ? detectedFormatFor(form.lineItems) : 'SINGLE_VEHICLE'),
    [form],
  );

  /* ── Actions ──────────────────────────────────────────────────────────── */

  const reload = useCallback(async () => {
    try {
      const response = await tripBillingAPI.getWorkspace(tripId);
      const data = response.data?.data;
      if (data) applyWorkspace(data);
    } catch {
      // The save itself succeeded; a failed refresh must not claim otherwise.
    }
  }, [tripId, applyWorkspace]);

  const save = useCallback(async (status) => {
    if (!form) return;
    setBusy(status === 'DRAFT' ? 'DRAFT' : 'GENERATE');
    setError(null);
    setNotice(null);
    try {
      const response = await tripBillingAPI.generate(tripId, buildPayload(form, status));
      const invoice = response.data?.data;
      setNotice({
        tone: 'success',
        title: status === 'DRAFT' ? 'Draft saved' : 'Bill of Supply generated',
        text: `${invoice?.invoiceNumber || 'The bill'} is saved against this trip.`,
      });
      await reload();
    } catch (err) {
      setError(await errorMessage(err));
    } finally {
      setBusy(null);
    }
  }, [form, tripId, reload]);

  const sendInvoice = useCallback(async (invoice) => {
    if (!invoice) return;
    const channels = [];
    if (invoice.customer?.mobile) channels.push('WHATSAPP');
    if (invoice.customer?.email) channels.push('EMAIL');
    if (channels.length === 0) {
      setError('Add a customer mobile number or email address before sending this bill.');
      return;
    }

    setBusy(`SEND:${invoice.invoiceId}`);
    setError(null);
    setNotice(null);
    try {
      const response = await tripBillingAPI.send(tripId, invoice.invoiceId, { channels });
      const sent = response.data?.sent === true;
      setNotice({
        tone: sent ? 'success' : 'warn',
        title: sent ? 'Bill sent to the customer' : 'Delivery simulated',
        text: response.data?.message || 'The delivery result was recorded.',
      });
      await reload();
    } catch (err) {
      setError(await errorMessage(err));
    } finally {
      setBusy(null);
    }
  }, [tripId, reload]);

  const openSavedPdf = useCallback(async (invoice) => {
    setBusy(`PDF:${invoice.invoiceId}`);
    setError(null);
    try {
      const response = await tripBillingAPI.getPdf(tripId, invoice.invoiceId);
      openPdfBlob(response.data);
    } catch (err) {
      setError(await errorMessage(err));
    } finally {
      setBusy(null);
    }
  }, [tripId]);

  const downloadPreview = useCallback(() => {
    if (!previewUrl) return;
    const link = document.createElement('a');
    link.href = previewUrl;
    link.download = 'bill-of-supply-preview.pdf';
    document.body.appendChild(link);
    link.click();
    link.remove();
  }, [previewUrl]);

  /* ── Render states ────────────────────────────────────────────────────── */

  if (loading) {
    return (
      <div className="space-y-4">
        <div className="rounded-xl border border-border bg-white p-6">
          <div className="flex items-center gap-2 text-[13px] font-semibold text-slate-500">
            <Loader2 size={16} className="animate-spin" aria-hidden="true" />
            Reading the live commercial record for this trip…
          </div>
        </div>
      </div>
    );
  }

  if (loadError) {
    return (
      <Notice tone="danger" title="Billing workspace unavailable">
        <p>{loadError}</p>
        <button
          type="button"
          onClick={load}
          className="mt-2 inline-flex items-center gap-1.5 rounded-lg border border-red-300 bg-white px-3 py-1.5 text-[11px] font-bold text-red-700"
        >
          <RefreshCw size={12} aria-hidden="true" /> Try again
        </button>
      </Notice>
    );
  }

  if (!form) return null;

  const activeInvoice =
    invoices.find((invoice) => invoice.status !== 'CANCELLED' && invoice.lineItems.length > 0) ||
    null;
  const locked = Boolean(
    activeInvoice && ['SENT', 'PAID', 'PARTIALLY_PAID'].includes(activeInvoice.status),
  );
  const canSend = Boolean(activeInvoice && ['GENERATED', 'SENT', 'PAID'].includes(activeInvoice.status));
  const formatLabel = FORMAT_LABEL[form.billFormat] || form.billFormat;

  return (
    <div className="space-y-4">
      {/* ── The existing CUSTOMER KPI header ────────────────────────────── */}
      <SectionCard
        title="CUSTOMER"
        subtitle={financials?.clientName || workspace?.customer?.name || 'Walk-in Client'}
        icon={User}
        action={(
          <Link
            to={`/admin/trips/${tripId}?tab=payments`}
            className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-white px-2.5 py-1.5 text-[11px] font-semibold text-text transition hover:bg-slate-50"
          >
            Payments
          </Link>
        )}
      >
        <Facts
          columns={4}
          items={[
            { label: 'Customer Freight', value: inr(financials?.freight) },
            { label: 'Customer Collected', value: inr(financials?.customerCollected) },
            { label: 'Customer Due', value: inr(financials?.customerDue) },
            {
              label: 'Payment Status',
              value: (
                <Badge
                  state={financials?.customerPaymentStatus || 'PENDING'}
                  tone={statusTone(financials?.customerPaymentStatus)}
                />
              ),
            },
          ]}
        />
      </SectionCard>

      {/* ── Studio head ─────────────────────────────────────────────────── */}
      <div className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-border bg-white p-4">
        <div className="min-w-0">
          <p className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.16em] text-[#D97706]">
            <Receipt size={12} aria-hidden="true" /> Customer Final Billing
          </p>
          <h2 className="mt-1 text-[20px] font-bold leading-tight text-[#0F2942]">
            Bill of Supply
          </h2>
          <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11.5px] text-slate-500">
            <span className="font-semibold text-slate-700">
              {workspace?.trip?.tripNumber || `Trip ${tripId}`}
            </span>
            {workspace?.trip?.bookingReference ? (
              <span>· Booking {workspace.trip.bookingReference}</span>
            ) : null}
            {workspace?.trip?.vehicleNumber ? (
              <span className="inline-flex items-center gap-1">
                <Truck size={11} aria-hidden="true" /> {workspace.trip.vehicleNumber}
              </span>
            ) : null}
            {workspace?.trip?.route?.from || workspace?.trip?.route?.to ? (
              <span className="inline-flex items-center gap-1">
                <MapPin size={11} aria-hidden="true" />
                {workspace?.trip?.route?.from || '—'} → {workspace?.trip?.route?.to || '—'}
              </span>
            ) : null}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {dirty ? (
            <span className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-1 text-[9.5px] font-bold uppercase tracking-[0.08em] text-amber-700">
              Unsaved changes
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[9.5px] font-bold uppercase tracking-[0.08em] text-emerald-700">
              <CheckCircle2 size={11} aria-hidden="true" /> Saved
            </span>
          )}
          <button
            type="button"
            onClick={load}
            className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-white px-2.5 py-1.5 text-[11px] font-semibold text-text transition hover:bg-slate-50"
          >
            <RefreshCw size={12} aria-hidden="true" /> Refresh
          </button>
        </div>
      </div>

      {error ? (
        <Notice tone="danger" title="Action failed">
          <p>{error}</p>
        </Notice>
      ) : null}

      {notice ? (
        <Notice tone={notice.tone} title={notice.title}>
          <p>{notice.text}</p>
        </Notice>
      ) : null}

      {locked ? (
        <Notice tone="warn" title="This bill is locked">
          <p>
            {activeInvoice.invoiceNumber} is {invoiceDisplayStatus(activeInvoice).toLowerCase()} and
            can no longer be rewritten. Preview, download or send it from the list on the right; use
            the Payments tab to record money against it.
          </p>
        </Notice>
      ) : null}

      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1.08fr)_minmax(380px,0.92fr)]">
        {/* ═══════════════════════════════════════════════════════════════ */}
        {/* LEFT: the editable bill                                         */}
        {/* ═══════════════════════════════════════════════════════════════ */}
        <fieldset disabled={locked} className="min-w-0 space-y-4 disabled:opacity-80">
          {/* Format + supply */}
          <SectionCard title="BILL FORMAT" icon={Truck}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex rounded-full border border-slate-200 bg-slate-50 p-1">
                {['SINGLE_VEHICLE', 'MULTI_VEHICLE'].map((format) => (
                  <Pill
                    key={format}
                    active={form.billFormat === format}
                    onClick={() => patchForm({ billFormat: format })}
                  >
                    {FORMAT_LABEL[format]}
                    {recommendedFormat === format ? (
                      <span className="ml-1.5 rounded-full bg-amber-400/90 px-1.5 py-0.5 text-[8.5px] font-black uppercase tracking-wide text-[#0F2942]">
                        Auto
                      </span>
                    ) : null}
                  </Pill>
                ))}
              </div>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-sky-200 bg-sky-50 px-2.5 py-1 text-[9.5px] font-bold text-sky-700">
                <Sparkles size={11} aria-hidden="true" />
                Auto-detected: {FORMAT_LABEL[detectedFormat]}
              </span>
            </div>

            {detectedFormat !== form.billFormat ? (
              <p className="mt-2 text-[10.5px] text-amber-700">
                The live record suggests <strong>{FORMAT_LABEL[detectedFormat]}</strong>. You can
                still print {formatLabel.toLowerCase()} if the customer wants it that way.
              </p>
            ) : null}

            <div className="mt-4">
              <span className={LABEL}>Supply type</span>
              <div className="mt-1 inline-flex flex-wrap rounded-full border border-slate-200 bg-slate-50 p-1">
                {['EXEMPT_SUPPLY', 'RCM', 'TAXABLE'].map((type) => (
                  <Pill
                    key={type}
                    active={form.supplyType === type}
                    onClick={() => patchForm({
                      supplyType: type,
                      gstRate: type === 'TAXABLE' ? (Number(form.gstRate) || 18) : 0,
                    })}
                  >
                    {SUPPLY_LABEL[type]}
                  </Pill>
                ))}
              </div>
            </div>

            <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
              <Field label="Invoice date">
                <input
                  type="date"
                  value={form.invoiceDate}
                  onChange={(e) => patchForm({ invoiceDate: e.target.value })}
                  className={INPUT}
                />
              </Field>
              <Field label="Due date">
                <input
                  type="date"
                  value={form.dueDate}
                  onChange={(e) => patchForm({ dueDate: e.target.value })}
                  className={INPUT}
                />
              </Field>
              <Field label="Period from">
                <input
                  type="date"
                  value={form.billingPeriodFrom}
                  onChange={(e) => patchForm({ billingPeriodFrom: e.target.value })}
                  className={INPUT}
                />
              </Field>
              <Field label="Period to">
                <input
                  type="date"
                  value={form.billingPeriodTo}
                  onChange={(e) => patchForm({ billingPeriodTo: e.target.value })}
                  className={INPUT}
                />
              </Field>
              <Field label="Place of supply">
                <input
                  value={form.placeOfSupply}
                  onChange={(e) => patchForm({ placeOfSupply: e.target.value })}
                  className={INPUT}
                  placeholder="Bihar"
                />
              </Field>
              <Field label="PO / Work order no.">
                <input
                  value={form.poWorkOrderNo}
                  onChange={(e) => patchForm({ poWorkOrderNo: e.target.value })}
                  className={INPUT}
                  placeholder="Customer PO or work order"
                />
              </Field>
              {form.supplyType === 'TAXABLE' ? (
                <Field label="GST rate (%)">
                  <input
                    type="number"
                    min="0"
                    max="100"
                    step="0.01"
                    value={form.gstRate}
                    onChange={(e) => patchForm({ gstRate: e.target.value })}
                    className={INPUT}
                  />
                </Field>
              ) : (
                <div className="col-span-1 flex items-end pb-1">
                  <p className="text-[10px] leading-snug text-slate-500">
                    {form.supplyType === 'RCM'
                      ? 'GST is payable by the recipient; the bill collects none.'
                      : 'Exempt supply — no GST is charged on this bill.'}
                  </p>
                </div>
              )}
            </div>
          </SectionCard>

          {/* Bill-to */}
          <SectionCard title="BILL TO" icon={User}>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Field label="Customer / company name">
                <input
                  value={form.customer.name}
                  onChange={(e) => patchCustomer({ name: e.target.value })}
                  className={INPUT}
                  placeholder="Legal name printed on the bill"
                />
              </Field>
              <Field label="Contact person">
                <input
                  value={form.customer.contactPerson}
                  onChange={(e) => patchCustomer({ contactPerson: e.target.value })}
                  className={INPUT}
                />
              </Field>
              <Field label="Address" className="sm:col-span-2">
                <input
                  value={form.customer.address}
                  onChange={(e) => patchCustomer({ address: e.target.value })}
                  className={INPUT}
                  placeholder="Billing address"
                />
              </Field>
              <Field label="GSTIN">
                <input
                  value={form.customer.gstin}
                  onChange={(e) => patchCustomer({ gstin: e.target.value })}
                  className={INPUT}
                  placeholder="Optional"
                />
              </Field>
              <Field label="Mobile">
                <input
                  value={form.customer.mobile}
                  onChange={(e) => patchCustomer({ mobile: e.target.value })}
                  className={INPUT}
                  placeholder="+91…"
                />
              </Field>
              <Field label="Email" className="sm:col-span-2">
                <input
                  type="email"
                  value={form.customer.email}
                  onChange={(e) => patchCustomer({ email: e.target.value })}
                  className={INPUT}
                  placeholder="accounts@customer.com"
                />
              </Field>
            </div>
          </SectionCard>

          {/* Vehicle / trip rows */}
          <SectionCard
            title="VEHICLE / TRIP LINES"
            subtitle="The freight rows this bill prints. Add a row for each vehicle or customer trip."
            icon={Truck}
            action={(
              <div className="flex flex-wrap items-center gap-2">
                {eligibleTrips.length > 0 ? (
                  <select
                    value=""
                    onChange={(e) => attachTrip(e.target.value)}
                    className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-[10.5px] font-semibold text-slate-700 outline-none focus:border-[#D97706] focus:ring-2 focus:ring-amber-100"
                  >
                    <option value="">Attach unbilled trip…</option>
                    {eligibleTrips.map((trip) => (
                      <option key={trip.tripId} value={trip.tripId}>
                        {trip.tripNumber} · {trip.vehicleNo || 'No vehicle'} · {inr(trip.freight)}
                      </option>
                    ))}
                  </select>
                ) : null}
                <button
                  type="button"
                  onClick={addLine}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#D97706] px-3 py-1.5 text-[11px] font-bold text-white transition hover:bg-amber-700"
                >
                  <Plus size={13} aria-hidden="true" /> Add vehicle / trip
                </button>
              </div>
            )}
          >
            <div className="space-y-3">
              {form.lineItems.map((line, index) => (
                <div key={`line-${index}`} className="rounded-xl border border-slate-200 bg-slate-50/50 p-3">
                  <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                    <p className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.1em] text-slate-500">
                      <span className="flex h-5 w-5 items-center justify-center rounded-full bg-[#0F2942] text-[9px] text-white">
                        {index + 1}
                      </span>
                      {line.vehicleNo ? `Vehicle ${line.vehicleNo}` : 'Vehicle / trip row'}
                      {line.tripId ? (
                        <span className="rounded-full bg-sky-50 px-1.5 py-0.5 text-[8.5px] font-bold normal-case tracking-normal text-sky-700 ring-1 ring-sky-200">
                          Linked trip
                        </span>
                      ) : null}
                    </p>
                    <button
                      type="button"
                      onClick={() => removeLine(index)}
                      disabled={form.lineItems.length <= 1}
                      className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[10px] font-bold text-slate-500 transition hover:bg-red-50 hover:text-red-600 disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      <Trash2 size={12} aria-hidden="true" /> Remove
                    </button>
                  </div>

                  <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                    <Field label="Trip date">
                      <input
                        type="date"
                        value={line.tripDate}
                        onChange={(e) => updateLine(index, { tripDate: e.target.value })}
                        className={INPUT}
                      />
                    </Field>
                    <Field label="LR / GR no.">
                      <input
                        value={line.lrGrNo}
                        onChange={(e) => updateLine(index, { lrGrNo: e.target.value })}
                        className={INPUT}
                        placeholder="Issued LR/GR"
                      />
                    </Field>
                    <Field label="Vehicle no.">
                      <input
                        value={line.vehicleNo}
                        onChange={(e) => updateLine(index, { vehicleNo: e.target.value })}
                        className={INPUT}
                        placeholder="BR…"
                      />
                    </Field>
                    <Field label="SAC code">
                      <input
                        value={line.sacCode}
                        onChange={(e) => updateLine(index, { sacCode: e.target.value })}
                        className={INPUT}
                      />
                    </Field>
                    <Field label="From">
                      <input
                        value={line.fromLocation}
                        onChange={(e) => updateLine(index, { fromLocation: e.target.value })}
                        className={INPUT}
                        placeholder="Origin"
                      />
                    </Field>
                    <Field label="To">
                      <input
                        value={line.toLocation}
                        onChange={(e) => updateLine(index, { toLocation: e.target.value })}
                        className={INPUT}
                        placeholder="Destination"
                      />
                    </Field>
                    <Field label="Description" className="sm:col-span-2">
                      <input
                        value={line.description}
                        onChange={(e) => updateLine(index, { description: e.target.value })}
                        className={INPUT}
                        placeholder="Transportation Service"
                      />
                    </Field>
                    <Field label="Qty label">
                      <input
                        value={line.qtyLabel}
                        onChange={(e) => updateLine(index, { qtyLabel: e.target.value })}
                        className={INPUT}
                        placeholder="1 Trip"
                      />
                    </Field>
                    <Field label="Qty">
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        value={line.qty}
                        onChange={(e) => updateLine(index, { qty: e.target.value }, { recalc: true })}
                        className={INPUT}
                      />
                    </Field>
                    <Field label="Rate">
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        value={line.rate}
                        onChange={(e) => updateLine(index, { rate: e.target.value }, { recalc: true })}
                        className={INPUT}
                      />
                    </Field>
                    <Field label="Amount">
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        value={line.amount}
                        onChange={(e) => updateLine(index, { amount: e.target.value })}
                        className={cx(INPUT, 'font-semibold text-[#0F2942]')}
                      />
                    </Field>
                  </div>
                </div>
              ))}
            </div>
          </SectionCard>

          {/* Additional charges */}
          <SectionCard
            title="ADDITIONAL CHARGES"
            subtitle="Exactly the eight disclosures printed on the Bihar Transport face."
            icon={Receipt}
          >
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {chargeFields.map(([key, label]) => (
                <Field key={key} label={label}>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={form.additionalCharges[key] ?? 0}
                    onChange={(e) => patchCharge(key, e.target.value)}
                    className={INPUT}
                  />
                </Field>
              ))}
            </div>
            <div className="mt-3 flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2">
              <span className="text-[10.5px] font-bold uppercase tracking-[0.08em] text-slate-500">
                Total additional charges
              </span>
              <span className="text-[14px] font-bold text-[#0F2942]">{inr(totals.additional)}</span>
            </div>
          </SectionCard>

          {/* Notes + terms */}
          <SectionCard title="NOTES & TERMS" icon={FileText}>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Field label="Notes on the bill">
                <textarea
                  rows={4}
                  value={form.notes}
                  onChange={(e) => patchForm({ notes: e.target.value })}
                  className={cx(INPUT, 'resize-y')}
                  placeholder="Optional internal-to-customer note"
                />
              </Field>
              <Field label="Terms & conditions">
                <textarea
                  rows={4}
                  value={form.terms}
                  onChange={(e) => patchForm({ terms: e.target.value })}
                  className={cx(INPUT, 'resize-y')}
                />
              </Field>
            </div>
          </SectionCard>

          {/* Editor totals */}
          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div>
                <p className={LABEL}>Freight</p>
                <p className="mt-0.5 text-[14px] font-semibold text-slate-800">{inr(totals.freight)}</p>
              </div>
              <div>
                <p className={LABEL}>Additional</p>
                <p className="mt-0.5 text-[14px] font-semibold text-slate-800">{inr(totals.additional)}</p>
              </div>
              <div>
                <p className={LABEL}>GST</p>
                <p className="mt-0.5 text-[14px] font-semibold text-slate-800">{inr(totals.gst)}</p>
              </div>
              <div className="rounded-lg bg-[#0F2942] px-3 py-2">
                <p className="text-[9.5px] font-bold uppercase tracking-[0.1em] text-slate-300">
                  Grand total
                </p>
                <p className="mt-0.5 text-[16px] font-bold text-amber-400">{inr(totals.grandTotal)}</p>
              </div>
            </div>
          </div>
        </fieldset>

        {/* ═══════════════════════════════════════════════════════════════ */}
        {/* RIGHT: preview + saved bills                                     */}
        {/* ═══════════════════════════════════════════════════════════════ */}
        <div className="space-y-4 self-start xl:sticky xl:top-4">
          <SectionCard
            title="LIVE A4 PREVIEW"
            subtitle="Rendered by the same backend that issues the PDF."
            icon={Eye}
            padded={false}
            action={(
              <span className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-2 py-1 text-[9px] font-bold uppercase tracking-[0.06em] text-slate-600">
                {formatLabel}
              </span>
            )}
          >
            <div className="relative border-y border-slate-100 bg-slate-100">
              {previewUrl ? (
                <iframe
                  title="Bill of Supply live preview"
                  src={`${previewUrl}#toolbar=0&navpanes=0&view=FitH`}
                  className="h-[560px] w-full bg-white"
                />
              ) : (
                <div className="flex h-[420px] items-center justify-center px-6 text-center">
                  {previewError ? (
                    <p className="text-[11.5px] text-red-600">{previewError}</p>
                  ) : (
                    <span className="flex items-center gap-2 text-[12px] font-semibold text-slate-500">
                      <Loader2 size={15} className="animate-spin" aria-hidden="true" />
                      Preparing the A4 preview…
                    </span>
                  )}
                </div>
              )}
              {previewBusy && previewUrl ? (
                <span className="absolute right-2 top-2 inline-flex items-center gap-1 rounded-full bg-white/95 px-2 py-1 text-[9px] font-bold text-slate-600 shadow ring-1 ring-slate-200">
                  <Loader2 size={10} className="animate-spin" aria-hidden="true" /> Updating
                </span>
              ) : null}
            </div>
            {previewError && previewUrl ? (
              <div className="border-b border-red-100 bg-red-50 px-3 py-2">
                <p className="flex items-start gap-1.5 text-[10px] leading-snug text-red-700">
                  <AlertTriangle size={12} className="mt-0.5 shrink-0" aria-hidden="true" />
                  {previewError} The last valid page is shown.
                </p>
              </div>
            ) : null}

            <div className="space-y-2 p-3">
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => save(null)}
                  disabled={Boolean(busy) || locked}
                  className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#D97706] px-3 py-2 text-[11.5px] font-bold text-white transition hover:bg-amber-700 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {busy === 'GENERATE' ? (
                    <Busy label="Generating…" />
                  ) : (
                    <>
                      <Receipt size={13} aria-hidden="true" /> Generate bill
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => save('DRAFT')}
                  disabled={Boolean(busy) || locked}
                  className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-[11.5px] font-bold text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {busy === 'DRAFT' ? (
                    <Busy label="Saving…" />
                  ) : (
                    <>
                      <FileText size={13} aria-hidden="true" /> Save draft
                    </>
                  )}
                </button>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={downloadPreview}
                  disabled={!previewUrl}
                  className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-[11px] font-semibold text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <Download size={12} aria-hidden="true" /> Preview PDF
                </button>
                <button
                  type="button"
                  onClick={() => sendInvoice(activeInvoice)}
                  disabled={!canSend || Boolean(busy)}
                  className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#0F2942] px-3 py-2 text-[11px] font-semibold text-white transition hover:bg-[#16294a] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {busy?.startsWith('SEND:') ? (
                    <Busy label="Sending…" />
                  ) : (
                    <>
                      <Send size={12} aria-hidden="true" /> Send bill
                    </>
                  )}
                </button>
              </div>
              {!activeInvoice ? (
                <p className="text-center text-[9.5px] leading-snug text-slate-400">
                  Generate the bill once to enable sending and the saved PDF.
                </p>
              ) : null}
            </div>
          </SectionCard>

          {/* Existing bills */}
          <SectionCard
            title="GENERATED BILLS"
            subtitle="Every document raised against this trip or its booking."
            icon={FileText}
            action={(
              <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[9.5px] font-bold text-slate-600">
                {invoices.length}
              </span>
            )}
          >
            {invoices.length === 0 ? (
              <div className="rounded-lg border border-dashed border-slate-200 bg-slate-50/60 px-4 py-8 text-center">
                <FileText size={20} className="mx-auto text-slate-300" aria-hidden="true" />
                <p className="mt-2 text-[11.5px] font-semibold text-slate-600">No bill raised yet</p>
                <p className="mt-0.5 text-[10px] text-slate-400">
                  The live extraction above becomes a numbered Bill of Supply when you generate it.
                </p>
              </div>
            ) : (
              <div className="space-y-2.5">
                {invoices.map((invoice) => {
                  const state = invoiceDisplayStatus(invoice);
                  const sendable = ['GENERATED', 'SENT', 'PAID'].includes(invoice.status);
                  const channelNotes = [
                    invoice.whatsappStatus ? `WhatsApp: ${invoice.whatsappStatus}` : null,
                    invoice.emailStatus ? `Email: ${invoice.emailStatus}` : null,
                  ].filter(Boolean);

                  return (
                    <div
                      key={invoice.invoiceId}
                      className="rounded-xl border border-slate-200 bg-white p-3 shadow-[0_1px_2px_rgba(15,41,66,0.03)]"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="truncate font-mono text-[12px] font-bold text-[#0F2942]">
                            {invoice.invoiceNumber}
                          </p>
                          <p className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-[10px] text-slate-500">
                            <span className="inline-flex items-center gap-1">
                              <CalendarDays size={10} aria-hidden="true" />
                              {fmtDate(invoice.invoiceDate)}
                            </span>
                            <span>· {FORMAT_LABEL[invoice.billFormat] || invoice.billFormat}</span>
                            <span>· {invoice.lineItems.length} row{invoice.lineItems.length === 1 ? '' : 's'}</span>
                          </p>
                        </div>
                        <Badge state={state} tone={statusTone(state)} />
                      </div>

                      <div className="mt-2 flex items-end justify-between gap-2">
                        <div>
                          <p className="text-[9px] font-bold uppercase tracking-[0.08em] text-slate-400">
                            Grand total
                          </p>
                          <p className="text-[15px] font-bold text-[#0F2942]">
                            {inr(invoice.totals?.grandTotal)}
                          </p>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openSavedPdf(invoice)}
                            disabled={Boolean(busy)}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-[10px] font-bold text-slate-700 transition hover:bg-slate-50 disabled:opacity-50"
                          >
                            {busy === `PDF:${invoice.invoiceId}` ? (
                              <Loader2 size={11} className="animate-spin" aria-hidden="true" />
                            ) : (
                              <Download size={11} aria-hidden="true" />
                            )}
                            PDF
                          </button>
                          <button
                            type="button"
                            onClick={() => sendInvoice(invoice)}
                            disabled={!sendable || Boolean(busy)}
                            className="inline-flex items-center gap-1 rounded-lg bg-[#0F2942] px-2 py-1.5 text-[10px] font-bold text-white transition hover:bg-[#16294a] disabled:cursor-not-allowed disabled:opacity-40"
                          >
                            {busy === `SEND:${invoice.invoiceId}` ? (
                              <Loader2 size={11} className="animate-spin" aria-hidden="true" />
                            ) : (
                              <Send size={11} aria-hidden="true" />
                            )}
                            Send
                          </button>
                        </div>
                      </div>

                      {invoice.sentAt ? (
                        <p className="mt-1.5 flex items-center gap-1 text-[9.5px] text-emerald-700">
                          <CheckCircle2 size={10} aria-hidden="true" /> Sent {fmtDate(invoice.sentAt, true)}
                        </p>
                      ) : null}
                      {channelNotes.length > 0 ? (
                        <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[9px] text-slate-400">
                          {channelNotes.map((note) => (
                            <span key={note} className="inline-flex items-center gap-1">
                              {note.startsWith('WhatsApp') ? (
                                <MessageCircle size={9} aria-hidden="true" />
                              ) : (
                                <Mail size={9} aria-hidden="true" />
                              )}
                              {note}
                            </span>
                          ))}
                        </p>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            )}
          </SectionCard>
        </div>
      </div>
    </div>
  );
}
