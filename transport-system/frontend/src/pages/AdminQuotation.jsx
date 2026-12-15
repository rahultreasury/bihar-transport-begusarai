/**
 * AdminQuotation.jsx
 * ---------------------------------------------------------------------------
 * Phase B — Quotation / Rate module for admin.
 * Route: /admin/enquiries/:id/quotation
 *
 * Six sections:
 *   1. Rate — freight, GST, validity, remarks
 *   2. Payment Schedule — 3 options (Full Advance, Booking+Advance+Balance, Custom)
 *   3. Additional Charges — dynamic table (name, rate, qty, unit, total)
 *   4. Tax — additional charges tax configuration
 *   5. Quotation Summary — calculated totals
 *   6. Actions — Save, Download, Send, Confirm Order
 *
 * All money is computed client-side for live preview, but the server is
 * authoritative. The backend recomputes every total and overwrites any
 * client-sent values. This page mirrors the server's calculation logic so the
 * preview is byte-identical to what gets stored.
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useContext } from 'react';
import { AuthContext } from '../contexts/AuthContext';
import { adminEnquiryAPI } from '../services/enquiryAPI';
import AdminShell from '../components/admin-premium/layout/AdminShell';
import { DEFAULT_NAV_ITEMS } from '../components/admin-premium/layout/AdminSidebar';
import {
  AlertCircle,
  ArrowLeft,
  Calculator,
  CheckCircle2,
  Download,
  Edit2,
  Loader2,
  MinusCircle,
  PlusCircle,
  Save,
  Send,
  Shield,
  Truck,
  X,
} from 'lucide-react';
import {
  Panel,
  Field,
  Notice,
  PrimaryButton,
  GhostButton,
  NavyButton,
  inputClass,
  FactGrid,
  EditModeProvider,
} from '../components/admin-premium/enquiries/EnquiryUI';

/* ── Constants matching backend ───────────────────────────────────────────── */

const RATE_TYPES = ['FIXED'];
const GST_TYPES = [
  { value: 'RCM', label: 'RCM (Reverse Charge Mechanism)' },
  { value: 'FORWARD_CHARGE', label: 'Forward Charge' },
  { value: 'EXEMPT', label: 'Exempt' },
];

const SCHEDULE_TYPES = [
  { value: 'FULL_PAYMENT_IN_ADVANCE', label: 'Full Payment in Advance' },
  { value: 'BOOKING_ADVANCE_BALANCE', label: 'Booking Amount + Advance After Loading + Balance at Unloading' },
  { value: 'CUSTOM', label: 'Custom Schedule' },
];

const MILESTONE_AMOUNT_TYPES = ['FIXED', 'PERCENTAGE'];

const MAX_QUOTE_AMOUNT = 100_000_000;
const MAX_MILESTONES = 50;
const MAX_CHARGES = 100;

/* ── Helpers ──────────────────────────────────────────────────────────────── */

function round2(n) {
  if (!Number.isFinite(n)) return 0;
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

function formatINR(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return '₹0.00';
  return `₹${n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function formatINRCompact(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return '₹0';
  return `₹${n.toLocaleString('en-IN')}`;
}

function SectionHeader({ title, icon: Icon, subtitle }) {
  return (
    <div className="mb-4">
      <h2 className="flex items-center gap-2 text-[13px] font-bold uppercase tracking-[0.08em] text-slate-900">
        <Icon className="h-4 w-4 shrink-0 text-amber-500" strokeWidth={2} aria-hidden="true" />
        {title}
      </h2>
      {subtitle && <p className="mt-1 text-[11px] text-slate-500">{subtitle}</p>}
    </div>
  );
}

function MoneyDisplay({ label, value, bold = false, accent = false, className = '' }) {
  return (
    <div className={`flex items-baseline justify-between gap-3 ${className}`}>
      <span className={`text-[13px] ${bold ? 'font-semibold' : 'font-medium'} text-slate-700`}>{label}</span>
      <span className={`font-mono text-[14px] font-bold tabular-nums ${bold ? 'text-[16px]' : ''} ${accent ? 'text-amber-600' : 'text-slate-900'}`}>
        {formatINR(value)}
      </span>
    </div>
  );
}


/* ── Main Component ───────────────────────────────────────────────────────── */

export default function AdminQuotation() {
  const { user } = useContext(AuthContext);
  const navigate = useNavigate();
  const { id } = useParams();

  const [enquiry, setEnquiry] = useState(null);
  const [quotation, setQuotation] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState(null);
  const [successMessage, setSuccessMessage] = useState(null);

  /* ── Form State ────────────────────────────────────────────────────────── */

  const [form, setForm] = useState({
    // Section 1: Rate
    rate_type: 'FIXED',
    freight: '',
    rate: '',
    gst_type: '',
    gst_percentage: '',
    validity_days: 30,
    remarks: '',
    discount: '',
    payment_terms: '',
    internal_remarks: '',

    // Section 2: Payment Schedule
    payment_schedule_type: 'FULL_PAYMENT_IN_ADVANCE',
    booking_amount: 2000,
    advance_after_loading_percentage: 80,
    milestones: [],

    // Section 3: Additional Charges
    additional_charges: [],

    // Section 4: Tax
    additional_charges_tax: 0,
  });

  const [validationErrors, setValidationErrors] = useState({});
  const [savedFormSignature, setSavedFormSignature] = useState(null);

  /* ── Load Enquiry + Existing Quotation ─────────────────────────────────── */

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [enqRes, quoRes] = await Promise.all([
        adminEnquiryAPI.get(id),
        adminEnquiryAPI.getQuotation(id).catch(() => ({ data: { data: { quotation: null } } })),
      ]);

      const enq = enqRes.data?.data;
      const quo = quoRes.data?.data?.quotation;

      setEnquiry(enq);
      if (quo) {
        setQuotation(quo);
        // Populate form from existing quotation
        const loadedForm = {
          rate_type: quo.rate_type || 'FIXED',
          freight: String(quo.freight || ''),
          rate: quo.rate !== null && quo.rate !== undefined ? String(quo.rate) : '',
          gst_type: quo.gst_type || '',
          gst_percentage: quo.gst_percentage !== null && quo.gst_percentage !== undefined ? String(quo.gst_percentage) : '',
          validity_days: quo.validity_days || 30,
          remarks: quo.remarks || '',
          discount: quo.discount !== null && quo.discount !== undefined ? String(quo.discount) : '',
          payment_terms: quo.payment_terms || '',
          internal_remarks: quo.internal_remarks || '',
          payment_schedule_type: quo.payment_schedule_type || 'FULL_PAYMENT_IN_ADVANCE',
          booking_amount: quo.booking_amount || 2000,
          advance_after_loading_percentage: quo.advance_after_loading_percentage || 80,
          milestones: (quo.milestones || []).map(m => ({
            due_point: m.due_point,
            amount_type: m.amount_type,
            amount_value: m.amount_value,
            computed_amount: m.computed_amount,
            remaining_balance: m.remaining_balance,
            sort_order: m.sort_order,
          })),
          additional_charges: (quo.additional_charges || []).map(c => ({
            charges_name: c.charges_name,
            rate: c.rate,
            quantity: c.quantity,
            quantity_unit: c.quantity_unit || '',
            total: c.total,
            sort_order: c.sort_order,
          })),
          additional_charges_tax: quo.additional_charges_tax || 0,
        };
        setForm(loadedForm);
        setSavedFormSignature(JSON.stringify(loadedForm));
      } else {
        setSavedFormSignature(null);
        // A direct order already carries the price the customer agreed on the
        // Create Order screen. That number — not the old enquiry estimate — is
        // the starting freight, so the saved quotation can never silently sit
        // at ₹0.00. Online enquiries keep the estimate fallback unchanged.
        const agreedPrice = enq?.quote?.final_quoted_price;
        const estPrice =
          enq?.pricing?.estimated_price_min || enq?.pricing?.estimated_price_max || 0;
        const startingPrice =
          enq?.workflow_type === 'ADMIN_DIRECT_ORDER' && enq?.source !== 'ONLINE'
            ? agreedPrice || estPrice
            : estPrice;
        if (startingPrice) {
          setForm(prev => ({
            ...prev,
            freight: String(startingPrice),
            payment_terms: enq?.quote?.payment_terms || '',
            internal_remarks: enq?.quote?.internal_remarks || '',
          }));
        } else {
          setForm(prev => ({
            ...prev,
            payment_terms: enq?.quote?.payment_terms || '',
            internal_remarks: enq?.quote?.internal_remarks || '',
          }));
        }
      }
    } catch (err) {
      setError(err?.response?.data?.message || 'Failed to load enquiry or quotation');
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    if (!user) {
      navigate('/login', { replace: true });
      return;
    }
    loadData();
  }, [user, navigate, loadData]);

  /* ── Change Handlers ───────────────────────────────────────────────────── */

  const updateField = useCallback((field, value) => {
    setForm(prev => ({ ...prev, [field]: value }));
    if (validationErrors[field]) {
      setValidationErrors(prev => ({ ...prev, [field]: null }));
    }
  }, [validationErrors]);

  const updateNestedField = useCallback((section, index, field, value) => {
    setForm(prev => {
      const copy = { ...prev };
      copy[section] = [...prev[section]];
      copy[section][index] = { ...copy[section][index], [field]: value };
      return copy;
    });
  }, []);

  const addCharge = useCallback(() => {
    setForm(prev => ({
      ...prev,
      additional_charges: [
        ...prev.additional_charges,
        { charges_name: '', rate: 0, quantity: 1, quantity_unit: '', total: 0, sort_order: prev.additional_charges.length },
      ],
    }));
  }, []);

  const removeCharge = useCallback((index) => {
    setForm(prev => ({
      ...prev,
      additional_charges: prev.additional_charges.filter((_, i) => i !== index).map((c, i) => ({ ...c, sort_order: i })),
    }));
  }, []);

  const addMilestone = useCallback(() => {
    setForm(prev => ({
      ...prev,
      milestones: [
        ...prev.milestones,
        { due_point: '', amount_type: 'FIXED', amount_value: 0, computed_amount: 0, remaining_balance: 0, sort_order: prev.milestones.length },
      ],
    }));
  }, []);

  const removeMilestone = useCallback((index) => {
    setForm(prev => ({
      ...prev,
      milestones: prev.milestones.filter((_, i) => i !== index).map((m, i) => ({ ...m, sort_order: i })),
    }));
  }, []);

  /* ── Calculation Logic (mirrors backend) ───────────────────────────────── */

  const chargesData = useMemo(() => {
    const charges = (form.additional_charges || []).map(c => ({
      charges_name: c.charges_name,
      rate: Number(c.rate) || 0,
      quantity: Number(c.quantity) || 0,
      quantity_unit: c.quantity_unit,
      total: round2((Number(c.rate) || 0) * (Number(c.quantity) || 0)),
    }));
    const total = round2(charges.reduce((sum, c) => sum + c.total, 0));
    return { charges, total };
  }, [form.additional_charges]);

  const totals = useMemo(() => {
    const freight = Number(form.freight) || 0;
    const chargesTotal = chargesData.total;
    const additionalChargesTax = Number(form.additional_charges_tax) || 0;
    const gstPercentage = form.gst_percentage ? Number(form.gst_percentage) : null;
    const gstType = form.gst_type || null;

    const total_freight = round2(freight);
    const total_additional_charges = round2(chargesTotal);
    const tax = round2(additionalChargesTax);
    const gst_amount = round2(
      gstType && gstType !== 'EXEMPT' && gstPercentage !== null && gstPercentage !== undefined
        ? (total_freight * gstPercentage) / 100
        : 0,
    );
    const total_billing_amount = round2(total_freight + total_additional_charges + tax);
    const discount = round2(Number(form.discount) || 0);
    const final_payable_amount = round2(total_billing_amount - discount);

    return {
      total_freight,
      total_additional_charges,
      additional_charges_tax: tax,
      gst_amount,
      discount,
      total_billing_amount,
      final_payable_amount,
    };
  }, [form.freight, form.gst_type, form.gst_percentage, form.additional_charges_tax, form.discount, chargesData.total]);

  const schedule = useMemo(() => {
    const scheduleType = form.payment_schedule_type;
    const freight = totals.total_freight;
    // Scheduling operates on what the customer actually pays — the discounted
    // final payable, never the pre-discount gross.
    const totalBillingAmount = totals.final_payable_amount;
    const bookingAmount = Number(form.booking_amount) || 0;
    const advancePercentage = Number(form.advance_after_loading_percentage) || 100;
    const milestones = form.milestones || [];

    if (scheduleType === 'FULL_PAYMENT_IN_ADVANCE') {
      return {
        milestones: [{
          due_point: 'Full Payment in Advance',
          amount_type: 'FIXED',
          amount_value: totalBillingAmount,
          computed_amount: totalBillingAmount,
          remaining_balance: 0,
          sort_order: 0,
        }],
        scheduleTotal: totalBillingAmount,
        scheduleRemaining: 0,
      };
    }

    if (scheduleType === 'BOOKING_ADVANCE_BALANCE') {
      const booking = round2(bookingAmount);
      const pct = round2(advancePercentage);
      const advanceTarget = round2((freight * pct) / 100);
      const additionalAdvance = round2(advanceTarget - booking);
      const balance = round2(totalBillingAmount - advanceTarget);

      const rows = [
        { due_point: 'Booking Amount', amount_type: 'FIXED', amount_value: booking, computed_amount: booking, remaining_balance: 0, sort_order: 0 },
        { due_point: 'Advance After Loading', amount_type: 'FIXED', amount_value: additionalAdvance, computed_amount: additionalAdvance, remaining_balance: 0, sort_order: 1 },
        { due_point: 'Balance at Unloading', amount_type: 'FIXED', amount_value: balance, computed_amount: balance, remaining_balance: 0, sort_order: 2 },
      ];

      let running = round2(totalBillingAmount);
      rows.forEach(r => { running = round2(running - r.computed_amount); r.remaining_balance = running; });

      const scheduleTotal = round2(rows.reduce((s, r) => s + r.computed_amount, 0));
      return { milestones: rows, scheduleTotal, scheduleRemaining: round2(totalBillingAmount - scheduleTotal) };
    }

    // CUSTOM
    if (!milestones.length) {
      return { milestones: [], scheduleTotal: 0, scheduleRemaining: totalBillingAmount };
    }

    const rows = [];
    let running = round2(totalBillingAmount);
    milestones.forEach((m, index) => {
      const raw = Number(m.amount_value) || 0;
      let computed;
      if (m.amount_type === 'PERCENTAGE') {
        computed = round2((totalBillingAmount * raw) / 100);
      } else {
        computed = round2(raw);
      }
      running = round2(running - computed);
      rows.push({
        due_point: m.due_point,
        amount_type: m.amount_type,
        amount_value: round2(raw),
        computed_amount: computed,
        remaining_balance: running,
        sort_order: index,
      });
    });

    const scheduleTotal = round2(rows.reduce((s, r) => s + r.computed_amount, 0));
    return { milestones: rows, scheduleTotal, scheduleRemaining: round2(totalBillingAmount - scheduleTotal) };
  }, [form.payment_schedule_type, form.booking_amount, form.advance_after_loading_percentage, form.milestones, totals.total_freight, totals.final_payable_amount]);

  const formSignature = useMemo(() => JSON.stringify(form), [form]);
  const isDirty = Boolean(quotation) && savedFormSignature !== formSignature;

  /* ── Validation ────────────────────────────────────────────────────────── */

  const validate = useCallback(() => {
    const errors = {};

    // Rate
    if (!form.freight || Number(form.freight) <= 0) errors.freight = 'Freight is required and must be greater than 0';
    if (Number(form.freight) > MAX_QUOTE_AMOUNT) errors.freight = `Freight must not exceed ₹${MAX_QUOTE_AMOUNT.toLocaleString('en-IN')}`;

    if (form.rate && Number(form.rate) > MAX_QUOTE_AMOUNT) errors.rate = `Rate must not exceed ₹${MAX_QUOTE_AMOUNT.toLocaleString('en-IN')}`;

    if (form.gst_type && form.gst_type !== 'EXEMPT') {
      if (!form.gst_percentage || Number(form.gst_percentage) <= 0) errors.gst_percentage = 'GST percentage is required';
      if (Number(form.gst_percentage) > 100) errors.gst_percentage = 'GST percentage must be at most 100';
    }

    if (form.validity_days && (Number(form.validity_days) < 1 || Number(form.validity_days) > 3650)) {
      errors.validity_days = 'Validity must be between 1 and 3650 days';
    }

    // Discount / final payable
    if (Number(form.discount) < 0) errors.discount = 'Discount cannot be negative';
    if (Number(form.discount) > totals.total_billing_amount) {
      errors.discount = 'Discount cannot exceed the total billing amount';
    }
    if (totals.final_payable_amount <= 0) {
      errors.final_payable_amount = 'Final payable amount must be greater than 0';
    }

    // Payment Schedule
    if (form.payment_schedule_type === 'BOOKING_ADVANCE_BALANCE') {
      if (!form.booking_amount || Number(form.booking_amount) <= 0) errors.booking_amount = 'Booking amount is required and must be greater than 0';
      if (Number(form.booking_amount) > totals.total_freight) errors.booking_amount = 'Booking amount must not exceed freight';
      if (!form.advance_after_loading_percentage || Number(form.advance_after_loading_percentage) <= 0 || Number(form.advance_after_loading_percentage) > 100) {
        errors.advance_after_loading_percentage = 'Advance percentage must be between 1 and 100';
      }
      const advanceTarget = round2((totals.total_freight * Number(form.advance_after_loading_percentage || 100)) / 100);
      if (advanceTarget < Number(form.booking_amount || 0)) {
        errors.advance_after_loading_percentage = `Advance (${formatINRCompact(advanceTarget)}) must include booking amount (${formatINRCompact(form.booking_amount)})`;
      }
    }

    if (form.payment_schedule_type === 'CUSTOM') {
      if (!form.milestones.length) errors.milestones = 'At least one milestone is required for custom schedule';
      if (form.milestones.length > MAX_MILESTONES) errors.milestones = `At most ${MAX_MILESTONES} milestones allowed`;
      form.milestones.forEach((m, i) => {
        if (!m.due_point) errors[`milestone_${i}_due_point`] = 'Due point is required';
        if (!m.amount_value || Number(m.amount_value) <= 0) errors[`milestone_${i}_amount`] = 'Amount must be greater than 0';
        if (m.amount_type === 'PERCENTAGE' && (Number(m.amount_value) <= 0 || Number(m.amount_value) > 100)) {
          errors[`milestone_${i}_amount`] = 'Percentage must be between 1 and 100';
        }
      });
    }

    // Additional Charges
    if (form.additional_charges.length > MAX_CHARGES) errors.charges = `At most ${MAX_CHARGES} additional charges allowed`;
    form.additional_charges.forEach((c, i) => {
      if (!c.charges_name) errors[`charge_${i}_name`] = 'Charge name is required';
      if (!c.rate || Number(c.rate) < 0) errors[`charge_${i}_rate`] = 'Rate must be >= 0';
      if (!c.quantity || Number(c.quantity) <= 0) errors[`charge_${i}_qty`] = 'Quantity must be > 0';
    });

    // Tax
    if (Number(form.additional_charges_tax) < 0) errors.additional_charges_tax = 'Tax cannot be negative';

    setValidationErrors(errors);
    return Object.keys(errors).length === 0;
  }, [form, totals.total_freight, totals.total_billing_amount, totals.final_payable_amount]);

  /* ── Derived state ─────────────────────────────────────────────────────── */

  const isSent = quotation?.status === 'SENT' || quotation?.status === 'CONVERTED';
  const isConverted = quotation?.status === 'CONVERTED';
  // Direct-order eligibility mirrors the backend: BOTH the persisted workflow
  // type AND a non-ONLINE source are required. A website enquiry can never
  // render as a direct order, even if a stale payload says otherwise.
  const isDirectOrder =
    enquiry?.workflow_type === 'ADMIN_DIRECT_ORDER' &&
    String(enquiry?.source || '').toUpperCase() !== 'ONLINE';
  const isOnlineWorkflow =
    enquiry?.workflow_type === 'ONLINE_QUOTE_APPROVAL' ||
    !enquiry?.workflow_type ||
    String(enquiry?.source || '').toUpperCase() === 'ONLINE';
  const sourceLabel = ({
    ADMIN: 'Admin Entry',
    PHONE: 'Phone',
    WHATSAPP: 'WhatsApp',
    REFERRAL: 'Referral',
    WALK_IN: 'Walk-in',
    OTHER: 'Other',
    ONLINE: 'Website',
  }[enquiry?.source] || enquiry?.source || '—');
  const hasPersistedDirectQuote =
    Boolean(quotation) &&
    ['RATE_QUOTED', 'SENT'].includes(quotation.status) &&
    Number(quotation.final_payable_amount) > 0;
  const canConfirmDirectOrder =
    isDirectOrder && hasPersistedDirectQuote && !isDirty && !isConverted && !saving;

  /* ── Actions ───────────────────────────────────────────────────────────── */

  const handleSave = useCallback(async () => {
    if (!validate()) return;
    setSaving(true);
    setError(null);
    try {
      const payload = {
        rate_type: form.rate_type,
        freight: Number(form.freight),
        rate: form.rate ? Number(form.rate) : null,
        gst_type: form.gst_type || null,
        gst_percentage: form.gst_percentage ? Number(form.gst_percentage) : null,
        additional_charges_tax: Number(form.additional_charges_tax) || 0,
        validity_days: Number(form.validity_days) || null,
        payment_schedule_type: form.payment_schedule_type,
        booking_amount: form.payment_schedule_type === 'BOOKING_ADVANCE_BALANCE' ? Number(form.booking_amount) : null,
        advance_after_loading_percentage: form.payment_schedule_type === 'BOOKING_ADVANCE_BALANCE' ? Number(form.advance_after_loading_percentage) : null,
        milestones: form.payment_schedule_type === 'CUSTOM' ? form.milestones.map(m => ({
          due_point: m.due_point,
          amount_type: m.amount_type,
          amount_value: Number(m.amount_value),
        })) : undefined,
        additional_charges: form.additional_charges.map(c => ({
          charges_name: c.charges_name,
          rate: Number(c.rate),
          quantity: Number(c.quantity),
          quantity_unit: c.quantity_unit || null,
        })),
        remarks: form.remarks || null,
        discount: Number(form.discount) || 0,
        payment_terms: form.payment_terms.trim() || null,
        internal_remarks: form.internal_remarks.trim() || null,
      };

      const res = await adminEnquiryAPI.saveQuotation(id, payload);
      // The save endpoint returns the presented quotation as `data` (not
      // nested under `data.quotation`). Reading the wrong level left the page
      // holding the previous/empty quotation, so the confirm button never
      // reflected a successful save.
      const saved = res.data?.data;
      if (saved) setQuotation(saved);
      setSavedFormSignature(formSignature);
      setSuccessMessage(
        isDirectOrder ? 'Final quotation saved. You can now confirm the direct order.' : 'Quotation saved successfully.',
      );
      setTimeout(() => setSuccessMessage(null), 3000);
    } catch (err) {
      setError(err?.response?.data?.message || 'Failed to save quotation');
    } finally {
      setSaving(false);
    }
  }, [id, form, validate, formSignature, isDirectOrder]);

  const handleDownload = useCallback(async () => {
    setError(null);
    try {
      const res = await adminEnquiryAPI.downloadQuotation(id);
      const blob = new Blob([res.data], { type: 'application/pdf' });
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${quotation?.quotation_number || 'quotation'}.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);
    } catch (err) {
      setError(err?.response?.data?.message || 'Failed to download quotation');
    }
  }, [id, quotation?.quotation_number]);

  /* ── Actions ───────────────────────────────────────────────────────────── */

  const handleSend = useCallback(async () => {
    if (!quotation) {
      setError('Save the quotation before sending.');
      return;
    }
    if (isDirectOrder) {
      setError('Direct orders do not require sending the quotation to the customer. Use Confirm Order instead.');
      return;
    }
    setSending(true);
    setError(null);
    try {
      const res = await adminEnquiryAPI.sendQuotation(id);
      const fresh = res.data.data;
      setQuotation(fresh.quotation);
      setSuccessMessage(fresh.already_sent ? 'Quotation was already sent to the customer.' : 'Quotation sent to the customer. The enquiry remains open.');
      setTimeout(() => setSuccessMessage(null), 5000);
      // Reload enquiry to get updated status
      const enqRes = await adminEnquiryAPI.get(id);
      setEnquiry(enqRes.data?.data);
    } catch (err) {
      setError(err?.response?.data?.message || 'Failed to send quotation');
    } finally {
      setSending(false);
    }
  }, [id, quotation, isDirectOrder]);

  const handleConfirmOrder = useCallback(async () => {
    if (!quotation) {
      setError('Save the quotation before confirming.');
      return;
    }
    
    if (isDirectOrder) {
      // ADMIN_DIRECT_ORDER: confirm directly from the PERSISTED final quote.
      // Unsaved edits are never confirmable — the backend would read the old
      // stored amount and the operator would be confirming a different number.
      if (isDirty) {
        setError('Save the final quotation before confirming the direct order.');
        return;
      }
      if (!hasPersistedDirectQuote) {
        setError('Save a final quotation with a payable amount greater than zero before confirming.');
        return;
      }

      if (!window.confirm(`Confirm this direct order using the final agreed price?\n\nFinal Payable Amount: ${formatINR(quotation.final_payable_amount)}\nTotal Billing Amount: ${formatINR(quotation.total_billing_amount)}`)) {
        return;
      }
      
      setSending(true); // reuse sending state for confirmation
      setError(null);
      try {
        const res = await adminEnquiryAPI.confirmDirectOrder(id);
        const data = res.data.data;
        
        if (data.already_confirmed) {
          alert('This direct order was already converted.');
        } else {
          alert('Direct order confirmed successfully!');
        }
        
        if (data.order) {
          navigate(`/admin/bookings/${data.order.booking_number}`);
        } else {
          navigate(`/admin/enquiries/${id}`);
        }
      } catch (err) {
        setError(err?.response?.data?.message || 'Failed to confirm direct order');
      } finally {
        setSending(false);
      }
      return;
    }
    
    // ONLINE_QUOTE_APPROVAL: standard workflow requires SENT status
    if (quotation.status !== 'SENT' && quotation.status !== 'CONVERTED') {
      setError('This quotation has not been sent yet. Send it to the customer first.');
      return;
    }
    // Navigate to confirmation screen instead of directly confirming
    navigate(`/admin/enquiries/${id}/quotation/confirm`);
  }, [id, quotation, navigate, isDirectOrder, isDirty, hasPersistedDirectQuote]);

  const handleBack = useCallback(() => {
    navigate(`/admin/enquiries/${id}`);
  }, [id, navigate]);

  /* ── Render ────────────────────────────────────────────────────────────── */

  if (loading) {
    return (
      <AdminShell navItems={DEFAULT_NAV_ITEMS} activeKey="enquiries" onNav={() => {}}>
        <div className="bg-surface min-h-screen flex items-center justify-center">
          <div className="flex items-center gap-3 text-slate-500">
            <Loader2 className="h-6 w-6 animate-spin" strokeWidth={2} />
            <span>Loading quotation...</span>
          </div>
        </div>
      </AdminShell>
    );
  }

  if (error && !quotation) {
    return (
      <AdminShell navItems={DEFAULT_NAV_ITEMS} activeKey="enquiries" onNav={() => {}}>
        <div className="bg-surface min-h-screen flex items-center justify-center p-4">
          <div className="w-full max-w-md text-center">
            <AlertCircle className="mx-auto h-12 w-12 text-red-500" strokeWidth={1.5} />
            <h1 className="mt-4 text-xl font-bold text-slate-900">Unable to Load Quotation</h1>
            <p className="mt-2 text-slate-600">{error}</p>
            <button onClick={handleBack} className="mt-6 inline-flex items-center justify-center gap-2 rounded-lg bg-amber-500 px-4 py-2.5 text-sm font-bold text-white hover:bg-amber-600">
              <ArrowLeft className="h-4 w-4" /> Back to Enquiry
            </button>
          </div>
        </div>
      </AdminShell>
    );
  }

  return (
    <AdminShell navItems={DEFAULT_NAV_ITEMS} activeKey="enquiries" onNav={() => {}}>
      <EditModeProvider>
        <div className="bg-surface min-h-screen">
          {/* ── Page Header ──────────────────────────────────────────────── */}
          <header className="border-b border-slate-200/80 bg-white sticky top-0 z-10">
            <div className="mx-auto max-w-7xl px-4 py-4 sm:px-6 lg:px-8">
              <div className="flex items-center justify-between gap-4 flex-wrap">
                <div className="flex items-center gap-3">
                  <button onClick={handleBack} className="inline-flex items-center justify-center rounded-lg p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-700">
                    <ArrowLeft className="h-5 w-5" strokeWidth={2.5} />
                  </button>
                  <div>
                    <h1 className="text-[22px] font-bold tracking-tight text-slate-900">Quotation</h1>
                    <p className="mt-0.5 text-sm text-slate-500">
                      {enquiry?.enquiry_number} · {enquiry?.customer?.name} · {enquiry?.route?.pickup_location} → {enquiry?.route?.drop_location}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap shrink-0 items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 rounded-lg bg-slate-100 px-3 py-1.5 text-[11px] font-semibold text-slate-700">
                    <Truck className="h-3.5 w-3.5" />
                    Source: {sourceLabel}
                  </span>
                  {isDirectOrder && (
                    <span className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[11px] font-semibold bg-amber-100 text-amber-700">
                      <Shield className="h-3.5 w-3.5" />
                      Direct order · Approval not required
                    </span>
                  )}
                  {quotation && (
                    <span className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[11px] font-semibold ${
                      isConverted ? 'bg-emerald-100 text-emerald-700' :
                    isSent ? 'bg-blue-100 text-blue-700' :
                    'bg-amber-100 text-amber-700'
                  }`}>
                      {quotation.status === 'DRAFT' && 'DRAFT'}
                      {quotation.status === 'RATE_QUOTED' && 'RATE QUOTED'}
                      {quotation.status === 'SENT' && 'SENT'}
                      {quotation.status === 'CONVERTED' && 'CONVERTED'}
                    </span>
                  )}
                  <GhostButton onClick={handleBack}>
                    <ArrowLeft className="h-4 w-4 mr-1.5" /> Back
                  </GhostButton>
                  <PrimaryButton onClick={handleSave} disabled={saving || isConverted}>
                    <Save className="h-4 w-4 mr-1.5" />
                    {saving ? 'Saving…' : isDirectOrder ? 'Save Final Quote' : 'Save Quotation'}
                  </PrimaryButton>
                </div>
              </div>
            </div>
          </header>

          {/* ── Direct Order Banner ─────────────────────────────────────── */}
          {isDirectOrder && (
            <section className="mx-auto max-w-7xl px-4 pt-4 sm:px-6">
              <div className="rounded-xl border-2 border-amber-300 bg-amber-50 p-4">
                <h2 className="flex items-center gap-2 text-[15px] font-black uppercase tracking-[0.04em] text-amber-900">
                  <Shield className="h-5 w-5 shrink-0" strokeWidth={2.5} />
                  DIRECT ORDER — CUSTOMER PRICE ALREADY AGREED
                </h2>
                <p className="mt-1.5 text-[12.5px] text-amber-800">
                  This order was created by admin staff from a {sourceLabel.toLowerCase()} enquiry.
                  The price has already been agreed with the customer, so no quotation is sent and
                  no customer approval is required. Save the final quote, then confirm the order.
                </p>
                <div className="mt-3 flex flex-wrap gap-2 text-[10.5px] font-bold uppercase tracking-wider">
                  <span className="rounded-md bg-white px-2.5 py-1 text-amber-800 ring-1 ring-amber-200">
                    Source: {sourceLabel}
                  </span>
                  <span className="rounded-md bg-white px-2.5 py-1 text-emerald-700 ring-1 ring-emerald-200">
                    Customer approval: Not required
                  </span>
                  <span className="rounded-md bg-white px-2.5 py-1 text-slate-700 ring-1 ring-slate-200">
                    Order type: Admin direct order
                  </span>
                  <span className="rounded-md bg-white px-2.5 py-1 text-slate-700 ring-1 ring-slate-200">
                    Workflow: {enquiry?.workflow_type}
                  </span>
                </div>
              </div>
            </section>
          )}

          {/* ── Success / Error Banners ──────────────────────────────────── */}
          {(successMessage || error) && (
            <div className="mx-auto max-w-7xl px-4 py-2 sm:px-6">
              {successMessage && (
                <Notice tone="success">{successMessage}</Notice>
              )}
              {error && (
                <Notice tone="error">{error}</Notice>
              )}
            </div>
          )}

          {/* ── Enquiry Summary (Read-Only) ─────────────────────────────── */}
          <section className="mx-auto max-w-7xl px-4 py-4 sm:px-6 border-b border-slate-200 bg-slate-50/50">
            <Panel title="Enquiry Summary" icon={Truck} subtitle="Read-only — sourced from the enquiry" dense>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <div>
                  <dt className="text-[10.5px] font-semibold uppercase tracking-wider text-muted">Enquiry Number</dt>
                  <dd className="mt-0.5 font-mono text-[13px] font-medium text-text">{enquiry?.enquiry_number || '—'}</dd>
                </div>
                <div>
                  <dt className="text-[10.5px] font-semibold uppercase tracking-wider text-muted">Customer / Party Name</dt>
                  <dd className="mt-0.5 text-[13px] font-medium text-text">{enquiry?.customer?.name || '—'}</dd>
                </div>
                <div>
                  <dt className="text-[10.5px] font-semibold uppercase tracking-wider text-muted">Mobile Number</dt>
                  <dd className="mt-0.5 font-mono text-[13px] font-medium text-text">{enquiry?.customer?.mobile || '—'}</dd>
                </div>
                <div>
                  <dt className="text-[10.5px] font-semibold uppercase tracking-wider text-muted">Email</dt>
                  <dd className="mt-0.5 text-[13px] font-medium text-text">{enquiry?.customer?.email || '—'}</dd>
                </div>
                <div>
                  <dt className="text-[10.5px] font-semibold uppercase tracking-wider text-muted">Pickup Location</dt>
                  <dd className="mt-0.5 text-[13px] font-medium text-text truncate" title={enquiry?.route?.pickup_location}>{enquiry?.route?.pickup_location || '—'}</dd>
                </div>
                <div>
                  <dt className="text-[10.5px] font-semibold uppercase tracking-wider text-muted">Pickup Address</dt>
                  <dd className="mt-0.5 text-[13px] font-medium text-text truncate" title={enquiry?.route?.pickup_address}>{enquiry?.route?.pickup_address || '—'}</dd>
                </div>
                <div>
                  <dt className="text-[10.5px] font-semibold uppercase tracking-wider text-muted">Drop Location</dt>
                  <dd className="mt-0.5 text-[13px] font-medium text-text truncate" title={enquiry?.route?.drop_location}>{enquiry?.route?.drop_location || '—'}</dd>
                </div>
                <div>
                  <dt className="text-[10.5px] font-semibold uppercase tracking-wider text-muted">Drop Address</dt>
                  <dd className="mt-0.5 text-[13px] font-medium text-text truncate" title={enquiry?.route?.drop_address}>{enquiry?.route?.drop_address || '—'}</dd>
                </div>
                <div>
                  <dt className="text-[10.5px] font-semibold uppercase tracking-wider text-muted">Goods Description</dt>
                  <dd className="mt-0.5 text-[13px] font-medium text-text">{enquiry?.shipment?.material || '—'}</dd>
                </div>
                <div>
                  <dt className="text-[10.5px] font-semibold uppercase tracking-wider text-muted">Quantity</dt>
                  <dd className="mt-0.5 font-mono text-[13px] font-medium text-text">{enquiry?.shipment?.quantity ? `${enquiry.shipment.quantity} ${enquiry.shipment.quantity_unit || ''}` : '—'}</dd>
                </div>
                <div>
                  <dt className="text-[10.5px] font-semibold uppercase tracking-wider text-muted">Weight</dt>
                  <dd className="mt-0.5 font-mono text-[13px] font-medium text-text">{enquiry?.shipment?.weight ? `${enquiry.shipment.weight} ${enquiry.shipment.weight_unit || ''}` : '—'}</dd>
                </div>
                <div>
                  <dt className="text-[10.5px] font-semibold uppercase tracking-wider text-muted">Distance (km)</dt>
                  <dd className="mt-0.5 font-mono text-[13px] font-medium text-text">{enquiry?.route?.distance_km ? `${enquiry.route.distance_km} km` : '—'}</dd>
                </div>
                <div>
                  <dt className="text-[10.5px] font-semibold uppercase tracking-wider text-muted">Vehicle Type</dt>
                  <dd className="mt-0.5 text-[13px] font-medium text-text">{enquiry?.vehicle?.requested_vehicle_name || '—'}</dd>
                </div>
                <div>
                  <dt className="text-[10.5px] font-semibold uppercase tracking-wider text-muted">Trip Date</dt>
                  <dd className="mt-0.5 font-mono text-[13px] font-medium text-text">{enquiry?.schedule?.pickup_date ? new Date(enquiry.schedule.pickup_date).toLocaleDateString('en-IN') : '—'}</dd>
                </div>
                <div>
                  <dt className="text-[10.5px] font-semibold uppercase tracking-wider text-muted">Pickup Time</dt>
                  <dd className="mt-0.5 font-mono text-[13px] font-medium text-text">{enquiry?.schedule?.pickup_time || '—'}</dd>
                </div>
              </div>
            </Panel>
          </section>

          {/* ── Form Content ─────────────────────────────────────────────── */}
          <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
            <form onSubmit={e => { e.preventDefault(); handleSave(); }} className="space-y-6">
              {/* Section 1: Rate */}
              <Panel title="Rate" icon={Calculator} subtitle="Freight, GST, validity and remarks">
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                  <Field label="Rate Type" htmlFor="rate_type">
                    <select id="rate_type" value={form.rate_type} onChange={e => updateField('rate_type', e.target.value)} className={inputClass} disabled={isConverted}>
                      {RATE_TYPES.map(t => <option key={t} value={t}>{t}</option>)}
                    </select>
                  </Field>

                  <Field label="Freight (₹)" htmlFor="freight" required>
                    <input
                      id="freight"
                      type="number"
                      step="0.01"
                      min="1"
                      max={MAX_QUOTE_AMOUNT}
                      value={form.freight}
                      onChange={e => updateField('freight', e.target.value)}
                      className={`${inputClass} ${validationErrors.freight ? 'border-red-300 focus:border-red-400 focus:ring-red-100' : ''}`}
                      placeholder="e.g., 6000"
                      disabled={isConverted}
                    />
                    {validationErrors.freight && <p className="mt-1 text-sm text-red-600">{validationErrors.freight}</p>}
                  </Field>

                  <Field label="Rate (₹)" htmlFor="rate">
                    <input
                      id="rate"
                      type="number"
                      step="0.01"
                      min="0"
                      max={MAX_QUOTE_AMOUNT}
                      value={form.rate}
                      onChange={e => updateField('rate', e.target.value)}
                      className={`${inputClass} ${validationErrors.rate ? 'border-red-300 focus:border-red-400 focus:ring-red-100' : ''}`}
                      placeholder="Optional per-unit rate"
                      disabled={isConverted}
                    />
                    {validationErrors.rate && <p className="mt-1 text-sm text-red-600">{validationErrors.rate}</p>}
                  </Field>

                  <Field label="GST Type" htmlFor="gst_type">
                    <select id="gst_type" value={form.gst_type} onChange={e => updateField('gst_type', e.target.value)} className={inputClass} disabled={isConverted}>
                      <option value="">None</option>
                      {GST_TYPES.map(t => <option key={t.value} value={t.value}>{t.label}</option>)}
                    </select>
                  </Field>

                  <Field label="GST %" htmlFor="gst_percentage">
                    <input
                      id="gst_percentage"
                      type="number"
                      step="0.01"
                      min="0"
                      max="100"
                      value={form.gst_percentage}
                      onChange={e => updateField('gst_percentage', e.target.value)}
                      className={`${inputClass} ${validationErrors.gst_percentage ? 'border-red-300 focus:border-red-400 focus:ring-red-100' : ''}`}
                      placeholder="e.g., 5"
                      disabled={isConverted || !form.gst_type || form.gst_type === 'EXEMPT'}
                    />
                    {validationErrors.gst_percentage && <p className="mt-1 text-sm text-red-600">{validationErrors.gst_percentage}</p>}
                  </Field>

                  <Field label="Validity (Days)" htmlFor="validity_days">
                    <input
                      id="validity_days"
                      type="number"
                      min="1"
                      max="3650"
                      value={form.validity_days}
                      onChange={e => updateField('validity_days', e.target.value)}
                      className={`${inputClass} ${validationErrors.validity_days ? 'border-red-300 focus:border-red-400 focus:ring-red-100' : ''}`}
                      placeholder="30"
                      disabled={isConverted}
                    />
                    {validationErrors.validity_days && <p className="mt-1 text-sm text-red-600">{validationErrors.validity_days}</p>}
                  </Field>

                  <div className="sm:col-span-2">
                    <Field label="Discount (₹)" htmlFor="discount">
                      <input
                        id="discount"
                        type="number"
                        step="0.01"
                        min="0"
                        max={MAX_QUOTE_AMOUNT}
                        value={form.discount}
                        onChange={e => updateField('discount', e.target.value)}
                        className={`${inputClass} ${validationErrors.discount ? 'border-red-300 focus:border-red-400 focus:ring-red-100' : ''}`}
                        placeholder="e.g., 500"
                        disabled={isConverted}
                      />
                      {validationErrors.discount && <p className="mt-1 text-sm text-red-600">{validationErrors.discount}</p>}
                    </Field>
                  </div>

                  <div className="sm:col-span-2">
                    <Field label="Final Payable Amount (₹)" htmlFor="final_payable_amount">
                      <input
                        id="final_payable_amount"
                        type="text"
                        value={formatINR(totals.final_payable_amount)}
                        className={`${inputClass} bg-slate-50 font-mono font-semibold ${validationErrors.final_payable_amount ? 'border-red-300' : ''}`}
                        readOnly
                        disabled
                      />
                      <p className="mt-1 text-[11px] text-slate-500">Server-authoritative: gross total minus discount.</p>
                      {validationErrors.final_payable_amount && <p className="mt-1 text-sm text-red-600">{validationErrors.final_payable_amount}</p>}
                    </Field>
                  </div>

                  <div className="sm:col-span-2 lg:col-span-2">
                    <Field label="Payment Terms" htmlFor="payment_terms">
                      <textarea
                        id="payment_terms"
                        value={form.payment_terms}
                        onChange={e => updateField('payment_terms', e.target.value)}
                        className={inputClass}
                        placeholder="e.g., 50% advance, balance on delivery"
                        rows={3}
                        disabled={isConverted}
                      />
                    </Field>
                  </div>

                  <div className="sm:col-span-2 lg:col-span-2">
                    <Field label="Internal Admin Remarks" htmlFor="internal_remarks">
                      <textarea
                        id="internal_remarks"
                        value={form.internal_remarks}
                        onChange={e => updateField('internal_remarks', e.target.value)}
                        className={inputClass}
                        placeholder="Internal only — never printed on the customer PDF"
                        rows={3}
                        disabled={isConverted}
                      />
                    </Field>
                  </div>

                  <div className="sm:col-span-2 lg:col-span-4">
                    <Field label="Quotation Remarks (customer-visible)" htmlFor="remarks" className="sm:col-span-2">
                      <textarea
                        id="remarks"
                        value={form.remarks}
                        onChange={e => updateField('remarks', e.target.value)}
                        className={inputClass}
                        placeholder="Terms, conditions, or notes for the customer"
                        rows={3}
                        disabled={isConverted}
                      />
                    </Field>
                  </div>
                </div>

                {/* Live GST Preview */}
                {(form.gst_type && form.gst_type !== 'EXEMPT' && form.gst_percentage) && (
                  <Notice tone="info" className="mt-4">
                    <div className="flex items-center justify-between">
                      <span>GST Amount (informational): <strong>{formatINR(totals.gst_amount)}</strong> — {form.gst_type} @ {form.gst_percentage}%</span>
                      <span className="text-sm text-slate-500">Not included in billing total per client specification</span>
                    </div>
                  </Notice>
                )}
              </Panel>

              {/* Section 2: Payment Schedule */}
              <Panel title="Payment Schedule" icon={Shield} subtitle="Choose how the customer will pay">
                <Field label="Schedule Type" required>
                  <div className="space-y-2">
                    {SCHEDULE_TYPES.map(opt => (
                      <label key={opt.value} className="flex items-start gap-3 cursor-pointer">
                        <input
                          type="radio"
                          name="payment_schedule_type"
                          value={opt.value}
                          checked={form.payment_schedule_type === opt.value}
                          onChange={e => {
                            updateField('payment_schedule_type', e.target.value);
                            // Reset custom milestones when switching away from CUSTOM
                            if (e.target.value !== 'CUSTOM') {
                              setForm(prev => ({ ...prev, milestones: [] }));
                            }
                          }}
                          className="mt-1 h-4 w-4 text-amber-600 border-slate-300 focus:ring-amber-500"
                          disabled={isConverted}
                        />
                        <span className="text-sm text-slate-700">{opt.label}</span>
                      </label>
                    ))}
                  </div>
                </Field>

                {/* Option B: Booking + Advance + Balance */}
                {form.payment_schedule_type === 'BOOKING_ADVANCE_BALANCE' && (
                  <div className="mt-4 grid gap-4 sm:grid-cols-2">
                    <Field label="Booking Amount (₹)" htmlFor="booking_amount" required>
                      <input
                        id="booking_amount"
                        type="number"
                        step="0.01"
                        min="1"
                        max={totals.total_freight}
                        value={form.booking_amount}
                        onChange={e => updateField('booking_amount', e.target.value)}
                        className={`${inputClass} ${validationErrors.booking_amount ? 'border-red-300 focus:border-red-400 focus:ring-red-100' : ''}`}
                        disabled={isConverted}
                      />
                      {validationErrors.booking_amount && <p className="mt-1 text-sm text-red-600">{validationErrors.booking_amount}</p>}
                    </Field>

                    <Field label="Advance After Loading (%)" htmlFor="advance_after_loading_percentage" required>
                      <input
                        id="advance_after_loading_percentage"
                        type="number"
                        step="1"
                        min="1"
                        max="100"
                        value={form.advance_after_loading_percentage}
                        onChange={e => updateField('advance_after_loading_percentage', e.target.value)}
                        className={`${inputClass} ${validationErrors.advance_after_loading_percentage ? 'border-red-300 focus:border-red-400 focus:ring-red-100' : ''}`}
                        disabled={isConverted}
                      />
                      {validationErrors.advance_after_loading_percentage && <p className="mt-1 text-sm text-red-600">{validationErrors.advance_after_loading_percentage}</p>}
                    </Field>
                  </div>
                )}

                {/* Option C: Custom Schedule */}
                {form.payment_schedule_type === 'CUSTOM' && (
                  <div className="mt-4">
                    <div className="flex items-center justify-between mb-3">
                      <span className="text-sm font-medium text-slate-700">Milestones</span>
                      <button type="button" onClick={addMilestone} disabled={isConverted || form.milestones.length >= MAX_MILESTONES} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-[12px] font-semibold text-slate-700 hover:bg-slate-50">
                        <PlusCircle className="h-3.5 w-3.5" /> Add Milestone
                      </button>
                    </div>
                    {form.milestones.length === 0 && (
                      <p className="text-sm text-slate-500">No milestones added. Click "Add Milestone" to create a custom payment schedule.</p>
                    )}
                    {form.milestones.map((m, i) => (
                      <div key={i} className="border border-slate-200 rounded-xl p-3 mb-3 bg-white">
                        <div className="flex items-center justify-between mb-2">
                          <span className="text-sm font-medium text-slate-700">Milestone #{i + 1}</span>
                          <button type="button" onClick={() => removeMilestone(i)} disabled={isConverted} className="text-red-500 hover:text-red-700">
                            <X className="h-4 w-4" />
                          </button>
                        </div>
                        <div className="grid gap-3 sm:grid-cols-3">
                          <Field label="Due Point" htmlFor={`milestone_${i}_due_point`} required className="sm:col-span-2">
                            <input
                              id={`milestone_${i}_due_point`}
                              type="text"
                              value={m.due_point}
                              onChange={e => updateNestedField('milestones', i, 'due_point', e.target.value)}
                              className={`${inputClass} ${validationErrors[`milestone_${i}_due_point`] ? 'border-red-300 focus:border-red-400 focus:ring-red-100' : ''}`}
                              placeholder="e.g., On Invoice, After Loading, At Delivery"
                              disabled={isConverted}
                            />
                            {validationErrors[`milestone_${i}_due_point`] && <p className="mt-1 text-sm text-red-600">{validationErrors[`milestone_${i}_due_point`]}</p>}
                          </Field>
                          <Field label="Amount Type" htmlFor={`milestone_${i}_amount_type`}>
                            <select
                              id={`milestone_${i}_amount_type`}
                              value={m.amount_type}
                              onChange={e => updateNestedField('milestones', i, 'amount_type', e.target.value)}
                              className={inputClass}
                              disabled={isConverted}
                            >
                              {MILESTONE_AMOUNT_TYPES.map(t => <option key={t} value={t}>{t === 'FIXED' ? 'Fixed Amount (₹)' : 'Percentage (%)'}</option>)}
                            </select>
                          </Field>
                          <Field label={m.amount_type === 'PERCENTAGE' ? 'Percentage (%)' : 'Amount (₹)'} htmlFor={`milestone_${i}_amount_value`} required>
                            <input
                              id={`milestone_${i}_amount_value`}
                              type="number"
                              step={m.amount_type === 'PERCENTAGE' ? '0.01' : '0.01'}
                              min={m.amount_type === 'PERCENTAGE' ? '0.01' : '0.01'}
                              max={m.amount_type === 'PERCENTAGE' ? '100' : MAX_QUOTE_AMOUNT}
                              value={m.amount_value}
                              onChange={e => updateNestedField('milestones', i, 'amount_value', e.target.value)}
                              className={`${inputClass} ${validationErrors[`milestone_${i}_amount`] ? 'border-red-300 focus:border-red-400 focus:ring-red-100' : ''}`}
                              disabled={isConverted}
                            />
                            {validationErrors[`milestone_${i}_amount`] && <p className="mt-1 text-sm text-red-600">{validationErrors[`milestone_${i}_amount`]}</p>}
                          </Field>
                        </div>
                        <FactGrid items={[
                          { label: 'Computed', value: formatINR(m.computed_amount || 0) },
                          { label: 'Remaining', value: formatINR(m.remaining_balance || 0) },
                        ]} columns={2} />
                      </div>
                    ))}
                    {validationErrors.milestones && <p className="text-sm text-red-600">{validationErrors.milestones}</p>}
                  </div>
                )}

                {/* Schedule Preview */}
                <Notice tone="neutral" className="mt-4">
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="font-semibold">Schedule Preview</p>
                      <p className="text-sm text-slate-500">
                        Total Scheduled: <strong>{formatINR(schedule.scheduleTotal)}</strong> · Remaining: <strong>{formatINR(schedule.scheduleRemaining)}</strong>
                      </p>
                    </div>
                  </div>
                </Notice>
              </Panel>

              {/* Section 3: Additional Charges */}
              <Panel title="Additional Charges" icon={PlusCircle} subtitle="Detention, toll, parking, etc. (Rate × Quantity = Total)">
                <div className="flex items-center justify-between mb-3">
                  <span className="text-sm font-medium text-slate-700">Charges</span>
                  <button type="button" onClick={addCharge} disabled={isConverted || form.additional_charges.length >= MAX_CHARGES} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-[12px] font-semibold text-slate-700 hover:bg-slate-50">
                    <PlusCircle className="h-3.5 w-3.5" /> Add Charge
                  </button>
                </div>

                {form.additional_charges.length === 0 && (
                  <p className="text-sm text-slate-500">No additional charges. Click "Add Charge" to add detention, toll, parking, etc.</p>
                )}

                {form.additional_charges.map((c, i) => (
                  <div key={i} className="border border-slate-200 rounded-xl p-3 mb-3 bg-white">
                    <div className="flex items-center justify-between mb-3">
                      <span className="text-sm font-medium text-slate-700">Charge #{i + 1}</span>
                      <button type="button" onClick={() => removeCharge(i)} disabled={isConverted} className="text-red-500 hover:text-red-700">
                        <X className="h-4 w-4" />
                      </button>
                    </div>
                    <div className="grid gap-3 sm:grid-cols-5">
                      <Field label="Charge Name" htmlFor={`charge_${i}_name`} required>
                        <input
                          id={`charge_${i}_name`}
                          type="text"
                          value={c.charges_name}
                          onChange={e => updateNestedField('additional_charges', i, 'charges_name', e.target.value)}
                          className={`${inputClass} ${validationErrors[`charge_${i}_name`] ? 'border-red-300 focus:border-red-400 focus:ring-red-100' : ''}`}
                          placeholder="e.g., Detention, Toll, Parking"
                          disabled={isConverted}
                        />
                        {validationErrors[`charge_${i}_name`] && <p className="mt-1 text-sm text-red-600">{validationErrors[`charge_${i}_name`]}</p>}
                      </Field>
                      <Field label="Rate (₹)" htmlFor={`charge_${i}_rate`} required>
                        <input
                          id={`charge_${i}_rate`}
                          type="number"
                          step="0.01"
                          min="0"
                          max={MAX_QUOTE_AMOUNT}
                          value={c.rate}
                          onChange={e => updateNestedField('additional_charges', i, 'rate', e.target.value)}
                          className={`${inputClass} ${validationErrors[`charge_${i}_rate`] ? 'border-red-300 focus:border-red-400 focus:ring-red-100' : ''}`}
                          disabled={isConverted}
                        />
                        {validationErrors[`charge_${i}_rate`] && <p className="mt-1 text-sm text-red-600">{validationErrors[`charge_${i}_rate`]}</p>}
                      </Field>
                      <Field label="Quantity" htmlFor={`charge_${i}_qty`} required>
                        <input
                          id={`charge_${i}_qty`}
                          type="number"
                          step="0.01"
                          min="0.01"
                          max="1000000"
                          value={c.quantity}
                          onChange={e => updateNestedField('additional_charges', i, 'quantity', e.target.value)}
                          className={`${inputClass} ${validationErrors[`charge_${i}_qty`] ? 'border-red-300 focus:border-red-400 focus:ring-red-100' : ''}`}
                          disabled={isConverted}
                        />
                        {validationErrors[`charge_${i}_qty`] && <p className="mt-1 text-sm text-red-600">{validationErrors[`charge_${i}_qty`]}</p>}
                      </Field>
                      <Field label="Unit" htmlFor={`charge_${i}_unit`}>
                        <input
                          id={`charge_${i}_unit`}
                          type="text"
                          value={c.quantity_unit}
                          onChange={e => updateNestedField('additional_charges', i, 'quantity_unit', e.target.value)}
                          className={inputClass}
                          placeholder="Days, Trips, etc."
                          disabled={isConverted}
                        />
                      </Field>
                      <Field label="Total (₹)" htmlFor={`charge_${i}_total`}>
                        <input
                          id={`charge_${i}_total`}
                          type="text"
                          value={formatINR(round2((Number(c.rate) || 0) * (Number(c.quantity) || 0)))}
                          className={`${inputClass} bg-slate-50`}
                          readOnly
                          disabled
                        />
                      </Field>
                    </div>
                  </div>
                ))}

                <FactGrid items={[
                  { label: 'Total Additional Charges', value: formatINR(chargesData.total) },
                ]} columns={1} />
              </Panel>

              {/* Section 4: Tax */}
              <Panel title="Tax" icon={AlertCircle} subtitle="Additional charges tax configuration">
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Additional Charges Tax (₹)" htmlFor="additional_charges_tax" required>
                    <input
                      id="additional_charges_tax"
                      type="number"
                      step="0.01"
                      min="0"
                      max={MAX_QUOTE_AMOUNT}
                      value={form.additional_charges_tax}
                      onChange={e => updateField('additional_charges_tax', e.target.value)}
                      className={`${inputClass} ${validationErrors.additional_charges_tax ? 'border-red-300 focus:border-red-400 focus:ring-red-100' : ''}`}
                      placeholder="e.g., 0"
                      disabled={isConverted}
                    />
                    {validationErrors.additional_charges_tax && <p className="mt-1 text-sm text-red-600">{validationErrors.additional_charges_tax}</p>}
                  </Field>

                  <Field label="Tax Type" htmlFor="tax_type_note">
                    <input
                      id="tax_type_note"
                      type="text"
                      value="Tax on additional charges only (not on freight). RCM is shown for reference."
                      className={`${inputClass} bg-slate-50`}
                      readOnly
                      disabled
                    />
                    <p className="mt-1 text-sm text-slate-500">GST on freight is displayed separately and does not affect the billing total.</p>
                  </Field>
                </div>

                <FactGrid items={[
                  { label: 'Tax on Additional Charges', value: formatINR(totals.additional_charges_tax) },
                  { label: 'GST on Freight (info only)', value: formatINR(totals.gst_amount) },
                ]} columns={2} />
              </Panel>

              {/* Section 5: Quotation Summary */}
              <Panel title="Quotation Summary" icon={Calculator} subtitle="Calculated totals — server is authoritative">
                <div className="space-y-3">
                  <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-2">
                    <MoneyDisplay label="Freight" value={totals.total_freight} />
                    <MoneyDisplay label="Total Additional Charges" value={totals.total_additional_charges} />
                    <MoneyDisplay label="Additional Charges Tax" value={totals.additional_charges_tax} />
                    {(form.gst_type && form.gst_type !== 'EXEMPT' && form.gst_percentage) && (
                      <MoneyDisplay label="GST on Freight (informational)" value={totals.gst_amount} />
                    )}
                    <div className="border-t border-slate-200 pt-2 space-y-2">
                      <MoneyDisplay label="Total Billing Amount (gross)" value={totals.total_billing_amount} bold />
                      {totals.discount > 0 && (
                        <MoneyDisplay label="Discount" value={-totals.discount} />
                      )}
                      <MoneyDisplay label="Final Payable Amount" value={totals.final_payable_amount} bold accent />
                    </div>
                    {form.payment_terms && (
                      <p className="border-t border-slate-100 pt-2 text-[12px] text-slate-600">
                        <span className="font-semibold text-slate-700">Payment terms:</span> {form.payment_terms}
                      </p>
                    )}
                    {form.internal_remarks && (
                      <p className="text-[11px] italic text-slate-500">
                        Internal remarks are not included in the customer PDF.
                      </p>
                    )}
                  </div>

                  <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-2">
                    <p className="font-semibold text-slate-700">Payment Schedule: {SCHEDULE_TYPES.find(s => s.value === form.payment_schedule_type)?.label || form.payment_schedule_type}</p>
                    <FactGrid items={[
                      { label: 'Total Scheduled', value: formatINR(schedule.scheduleTotal) },
                      { label: 'Remaining Balance', value: formatINR(schedule.scheduleRemaining) },
                    ]} columns={2} />
                    {schedule.milestones.length && (
                      <div className="mt-2 space-y-1">
                        {schedule.milestones.map((m, i) => (
                          <div key={i} className="flex items-center justify-between text-sm">
                            <span className="text-slate-600">{m.due_point} ({m.amount_type === 'PERCENTAGE' ? `${m.amount_value}%` : formatINR(m.amount_value)})</span>
                            <span className="font-mono font-semibold text-slate-900">{formatINR(m.computed_amount)}</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {form.validity_days && (
                    <div className="rounded-xl border border-slate-200 bg-amber-50 p-4">
                      <FactGrid items={[
                        { label: 'Validity', value: `${form.validity_days} Days` },
                        { label: 'Valid Until', value: new Date(Date.now() + form.validity_days * 24 * 60 * 60 * 1000).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) },
                      ]} columns={2} />
                    </div>
                  )}
                </div>
              </Panel>

{/* Section 6: Actions */}
              <div className="sticky bottom-0 z-10 border-t border-slate-200 bg-white/95 backdrop-blur-sm px-4 py-4 sm:px-6">
                <div className="mx-auto max-w-7xl flex flex-wrap items-center justify-end gap-3">
                  {isDirectOrder && isDirty && (
                    <p className="mr-auto text-[12px] font-semibold text-amber-700">
                      Unsaved changes — save the final quote before confirming.
                    </p>
                  )}
                  <GhostButton onClick={handleBack} disabled={saving || sending}>
                    <ArrowLeft className="h-4 w-4 mr-1.5" /> Back to Enquiry
                  </GhostButton>
                  <PrimaryButton type="submit" disabled={saving || isConverted}>
                    <Save className="h-4 w-4 mr-1.5" />
                    {saving ? 'Saving…' : isDirectOrder ? 'Save Final Quote' : 'Save Quotation'}
                  </PrimaryButton>
                  <NavyButton onClick={handleDownload} disabled={!quotation || sending}>
                    <Download className="h-4 w-4 mr-1.5" /> Download PDF
                  </NavyButton>
                  {!isDirectOrder && (
                    <PrimaryButton onClick={handleSend} variant="amber" disabled={sending || !quotation || isConverted} className="bg-amber-500 hover:bg-amber-600">
                      <Send className="h-4 w-4 mr-1.5" />
                      {sending ? 'Sending…' : isSent ? 'Already Sent' : 'Send Quotation'}
                    </PrimaryButton>
                  )}
                  <PrimaryButton
                    onClick={handleConfirmOrder}
                    disabled={
                      isDirectOrder
                        ? !canConfirmDirectOrder
                        : !quotation || isConverted || !isSent
                    }
                    title={
                      isDirectOrder && isDirty
                        ? 'Save the final quotation before confirming this direct order.'
                        : undefined
                    }
                    className="bg-[#1e3a5f] hover:bg-[#16294a] text-white disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <Shield className="h-4 w-4 mr-1.5" />
                    {isDirectOrder ? 'Confirm Direct Order' : 'Confirm Order'}
                  </PrimaryButton>
                </div>
              </div>
            </form>
          </main>
        </div>
      </EditModeProvider>
    </AdminShell>
    );
  }
