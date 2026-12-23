import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, Banknote, Loader2, Wallet, X } from 'lucide-react';

import { financeAPI } from '../../../services/api';
import { apiErrorDetails, formatINR, formatMobile, todayIsoDate } from './ownerConsoleUtils';

const PAYMENT_METHODS = [
  { value: 'CASH', label: 'Cash' },
  { value: 'BANK', label: 'Bank transfer' },
  { value: 'UPI', label: 'UPI' },
  { value: 'CHEQUE', label: 'Cheque' },
];

function makeIdempotencyKey() {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return `vpay-${crypto.randomUUID()}`.slice(0, 100);
    }
  } catch {
    // Fall through to time-based key.
  }
  return `vpay-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function normalizeVendor(vendor) {
  if (!vendor) return null;
  const id = Number(vendor.vendor_id ?? vendor.owner_id);
  const name = vendor.company_name || vendor.vendor_name || vendor.owner_name || '';
  const mobile = vendor.mobile || '';
  const balance = Number(vendor.balance ?? vendor.payableDue ?? 0);
  return {
    id: Number.isFinite(id) && id > 0 ? id : null,
    name: name || (Number.isFinite(id) && id > 0 ? `Vendor #${id}` : ''),
    mobile,
    balance: Number.isFinite(balance) ? balance : 0,
  };
}

export default function VendorPaymentModal({
  isOpen,
  onClose,
  vendor,
  onSuccess,
}) {
  const normalized = useMemo(() => normalizeVendor(vendor), [vendor]);
  const [form, setForm] = useState({
    amount: '',
    payment_method: 'CASH',
    reference_number: '',
    transaction_date: todayIsoDate(),
    notes: '',
    is_advance: false,
  });
  const [idempotencyKey, setIdempotencyKey] = useState('');
  const [errors, setErrors] = useState({});
  const [submitting, setSubmitting] = useState(false);
  const [serverError, setServerError] = useState(null);
  const amountRef = useRef(null);

  useEffect(() => {
    if (!isOpen) return;
    setForm({
      amount: '',
      payment_method: 'CASH',
      reference_number: '',
      transaction_date: todayIsoDate(),
      notes: '',
      is_advance: false,
    });
    setIdempotencyKey(makeIdempotencyKey());
    setErrors({});
    setServerError(null);
    setSubmitting(false);
    const timer = setTimeout(() => amountRef.current?.focus(), 80);
    return () => clearTimeout(timer);
  }, [isOpen, vendor]);

  useEffect(() => {
    if (!isOpen) return undefined;
    const onKeyDown = (event) => {
      if (event.key === 'Escape' && !submitting) onClose?.();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose, submitting]);

  if (!isOpen) return null;

  const setField = (name, value) => {
    setForm((prev) => ({
      ...prev,
      [name]: value,
      // A different method may have different reference requirements.
      ...(name === 'payment_method' ? { reference_number: '' } : {}),
    }));
    if (errors[name] || errors.amount) {
      setErrors((prev) => ({
        ...prev,
        [name]: undefined,
        ...(name === 'amount' ? { amount: undefined } : {}),
      }));
    }
  };

  const validate = () => {
    const next = {};
    const amount = Number(String(form.amount).replace(/,/g, ''));
    if (!form.amount || !Number.isFinite(amount) || amount <= 0) {
      next.amount = 'Enter a cash amount greater than ₹0.';
    }
    if (!normalized?.id) {
      next.form = 'This vendor is missing a valid vendor_id. Cannot post a payment.';
    }
    if (form.payment_method === 'BANK' && !form.reference_number.trim()) {
      next.reference_number = 'Bank transfers require a UTR / reference number.';
    }
    if (form.transaction_date && !/^\d{4}-\d{2}-\d{2}$/.test(form.transaction_date)) {
      next.transaction_date = 'Enter a valid date (YYYY-MM-DD).';
    }
    setErrors(next);
    return next;
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (submitting) return;
    const errs = validate();
    if (Object.keys(errs).length > 0) {
      if (errs.amount) amountRef.current?.focus();
      return;
    }
    const amount = Number(Number(String(form.amount).replace(/,/g, '')).toFixed(2));

    const payload = {
      vendor_id: normalized.id,
      amount,
      payment_method: form.payment_method,
      transaction_date: form.transaction_date || undefined,
      notes: form.notes.trim() || undefined,
      is_advance: Boolean(form.is_advance),
      idempotency_key: idempotencyKey,
    };
    if (form.reference_number.trim()) payload.reference_number = form.reference_number.trim();

    setSubmitting(true);
    setServerError(null);
    try {
      const res = await financeAPI.postVendorPayment(payload);
      const data = res?.data || {};
      if (!data.success) {
        throw { response: { data, status: res?.status } };
      }
      onSuccess?.(data.data || null, normalized);
    } catch (err) {
      const details = apiErrorDetails(err, 'Could not record vendor payment');
      const raw = err?.response?.data;
      const list = Array.isArray(raw?.details) ? raw.details : (Array.isArray(raw?.errors) ? raw.errors : []);
      const text = list
        .map((item) => {
          if (!item) return '';
          if (typeof item === 'string') return item.trim();
          return String(item.message || item.msg || item.detail || '').trim();
        })
        .filter(Boolean)
        .join(' ');
      if (text) details.message = `${details.message} ${text}`;
      setServerError(details);
    } finally {
      setSubmitting(false);
    }
  };

  const inputCls = (field) =>
    `w-full rounded-[10px] border px-3 py-2.5 text-[13px] text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none focus:ring-4 ${
      errors[field]
        ? 'border-[#FCA5A5] bg-[#FEF2F2] focus:border-[#DC2626] focus:ring-[#DC2626]/10'
        : 'border-[#CBD5E1] bg-white focus:border-[#2563EB] focus:ring-[#2563EB]/10'
    }`;

  const referenceRequired = form.payment_method === 'BANK';
  const balancePositive = normalized && normalized.balance > 0;

  return (
    <div className="fixed inset-0 z-[95] flex items-end justify-center p-0 sm:items-center sm:p-4" role="presentation">
      <button
        type="button"
        aria-label="Close vendor payment dialog"
        className="absolute inset-0 h-full w-full cursor-default bg-[#0B1E3B]/55 backdrop-blur-[2px]"
        onClick={() => { if (!submitting) onClose?.(); }}
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="vendor-payment-title"
        className="relative flex max-h-[94vh] w-full min-w-0 flex-col overflow-hidden rounded-t-2xl border border-[#E2E8F0] bg-white shadow-[0_30px_80px_-20px_rgba(11,30,59,0.5)] sm:max-h-[90vh] sm:max-w-[560px] sm:rounded-2xl"
      >
        <div className="flex shrink-0 items-start justify-between gap-3 border-b border-[#E2E8F0] px-4 py-4 sm:px-5">
          <div className="flex min-w-0 items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#EFF6FF] text-[#1D4ED8]">
              <Banknote className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#2563EB]">Finance · Vendor Payout</p>
              <h2 id="vendor-payment-title" className="mt-0.5 text-[17px] font-bold tracking-[-0.01em] text-[#0F172A]">
                Record Vendor Payment
              </h2>
              <p className="mt-0.5 break-words text-[12px] text-[#64748B]">
                {normalized?.name || 'Vendor'}
                {normalized?.mobile ? ` · ${formatMobile(normalized.mobile)}` : ''}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            aria-label="Close"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[#64748B] transition-colors hover:bg-slate-100 hover:text-[#0F172A] disabled:opacity-50"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col">
          <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 py-4 sm:px-5">
            {serverError ? (
              <div className="rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-3.5 py-3" role="alert">
                <div className="flex items-start gap-2">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#B91C1C]" />
                  <div className="min-w-0">
                    <p className="break-words text-[12px] font-semibold leading-snug text-[#991B1B]">
                      {serverError.message}
                    </p>
                    <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[10.5px] text-[#B91C1C]/85">
                      {serverError.status ? <span>HTTP {serverError.status}</span> : null}
                      {serverError.code ? <span>Code: {serverError.code}</span> : null}
                      {serverError.requestId ? <span className="font-mono">Request ID: {serverError.requestId}</span> : null}
                    </div>
                  </div>
                </div>
              </div>
            ) : null}

            {errors.form ? (
              <p className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 text-[12px] font-medium text-[#991B1B]">
                {errors.form}
              </p>
            ) : null}

            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3.5 py-3">
              <div className="min-w-0">
                <p className="text-[10px] font-bold uppercase tracking-[0.08em] text-[#64748B]">Current payable balance</p>
                <p className="mt-0.5 text-[17px] font-bold tabular-nums text-[#0F172A]">
                  {formatINR(normalized?.balance || 0)}
                </p>
              </div>
              {balancePositive ? (
                <button
                  type="button"
                  onClick={() => {
                    setField('amount', String(Number(normalized.balance.toFixed(2))));
                    setErrors((prev) => ({ ...prev, amount: undefined }));
                  }}
                  className="inline-flex h-8 items-center rounded-lg border border-[#BFDBFE] bg-[#EFF6FF] px-2.5 text-[11.5px] font-semibold text-[#1D4ED8] transition-colors hover:bg-[#DBEAFE]"
                >
                  Pay full balance
                </button>
              ) : null}
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="vendor-payment-amount" className="mb-1.5 block text-[12px] font-semibold text-[#334155]">
                  Cash amount (₹) <span className="text-[#DC2626]">*</span>
                </label>
                <input
                  ref={amountRef}
                  id="vendor-payment-amount"
                  type="number"
                  inputMode="decimal"
                  min="0.01"
                  step="0.01"
                  value={form.amount}
                  onChange={(e) => setField('amount', e.target.value)}
                  placeholder="e.g. 5000"
                  className={`${inputCls('amount')} tabular-nums`}
                  autoComplete="off"
                />
                {errors.amount ? (
                  <p className="mt-1 text-[11.5px] font-medium text-[#B91C1C]">{errors.amount}</p>
                ) : null}
              </div>

              <div>
                <label htmlFor="vendor-payment-method" className="mb-1.5 block text-[12px] font-semibold text-[#334155]">
                  Payment method
                </label>
                <select
                  id="vendor-payment-method"
                  value={form.payment_method}
                  onChange={(e) => setField('payment_method', e.target.value)}
                  className={inputCls('payment_method')}
                >
                  {PAYMENT_METHODS.map((opt) => (
                    <option key={opt.value} value={opt.value}>{opt.label}</option>
                  ))}
                </select>
                <p className="mt-1 text-[10.5px] leading-snug text-[#64748B]">
                  SETTLEMENT is not valid for vendor cash payouts.
                </p>
              </div>

              <div>
                <label htmlFor="vendor-payment-date" className="mb-1.5 block text-[12px] font-semibold text-[#334155]">
                  Transaction date
                </label>
                <input
                  id="vendor-payment-date"
                  type="date"
                  value={form.transaction_date}
                  onChange={(e) => setField('transaction_date', e.target.value)}
                  className={inputCls('transaction_date')}
                />
                {errors.transaction_date ? (
                  <p className="mt-1 text-[11.5px] font-medium text-[#B91C1C]">{errors.transaction_date}</p>
                ) : null}
              </div>

              <div>
                <label htmlFor="vendor-payment-reference" className="mb-1.5 block text-[12px] font-semibold text-[#334155]">
                  Reference / UTR {referenceRequired ? <span className="text-[#DC2626]">*</span> : <span className="font-normal text-[#94A3B8]">(optional)</span>}
                </label>
                <input
                  id="vendor-payment-reference"
                  type="text"
                  value={form.reference_number}
                  onChange={(e) => setField('reference_number', e.target.value)}
                  placeholder={referenceRequired ? 'Bank UTR / transaction reference' : 'Cheque no., UPI ref, etc.'}
                  className={inputCls('reference_number')}
                  autoComplete="off"
                />
                {errors.reference_number ? (
                  <p className="mt-1 text-[11.5px] font-medium text-[#B91C1C]">{errors.reference_number}</p>
                ) : null}
              </div>
            </div>

            <div>
              <label htmlFor="vendor-payment-notes" className="mb-1.5 block text-[12px] font-semibold text-[#334155]">
                Notes <span className="font-normal text-[#94A3B8]">(optional)</span>
              </label>
              <textarea
                id="vendor-payment-notes"
                rows={2}
                value={form.notes}
                onChange={(e) => setField('notes', e.target.value)}
                placeholder="Internal note for this payment"
                className={`${inputCls('notes')} resize-y`}
              />
            </div>

            <label className="flex items-start gap-2.5 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3.5 py-3">
              <input
                type="checkbox"
                checked={form.is_advance}
                onChange={(e) => setField('is_advance', e.target.checked)}
                className="mt-0.5 h-4 w-4 shrink-0 rounded border-[#CBD5E1] text-[#2563EB] focus:ring-[#2563EB]/30"
              />
              <span className="min-w-0">
                <span className="block text-[12px] font-semibold text-[#334155]">Record as vendor advance</span>
                <span className="mt-0.5 block text-[10.5px] leading-snug text-[#64748B]">
                  Posts OWNER_ADVANCE instead of OWNER_SETTLEMENT. Leave unchecked for a normal payable settlement.
                </span>
              </span>
            </label>

            <div className="rounded-xl border border-[#FDE68A] bg-[#FFFBEB] px-3.5 py-2.5">
              <p className="flex items-start gap-2 text-[10.5px] leading-snug text-[#92400E]">
                <Wallet className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>
                  This posts a real cash payment through FinancePostingService (FinancialTransaction + journal).
                  Fuel-credit components and petrol-pump adjustments are not posted here — use Finance → Petrol Pumps.
                </span>
              </p>
            </div>

            <p className="break-all font-mono text-[9.5px] leading-snug text-[#94A3B8]">
              Idempotency key: {idempotencyKey}
            </p>
          </div>

          <div className="flex shrink-0 flex-col-reverse gap-2 border-t border-[#E2E8F0] bg-white px-4 py-3 sm:flex-row sm:items-center sm:justify-end sm:px-5">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="inline-flex h-10 items-center justify-center rounded-[10px] border border-[#CBD5E1] bg-white px-4 text-[12.5px] font-semibold text-[#334155] transition-colors hover:bg-[#F8FAFC] disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex h-10 items-center justify-center gap-2 rounded-[10px] bg-[#0B1E3B] px-5 text-[12.5px] font-bold text-white transition-colors hover:bg-[#14325B] disabled:cursor-not-allowed disabled:opacity-60"
            >
              {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Banknote className="h-4 w-4 text-[#FCD34D]" />}
              {submitting ? 'Posting payment…' : 'Post Vendor Payment'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
