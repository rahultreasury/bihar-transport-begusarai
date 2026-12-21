/**
 * deliveryModel.js — pure normalization + derivation helpers for the
 * redesigned Delivery workspace.
 *
 * Every value rendered by the Delivery UI comes from one of the existing
 * endpoints (trip, delivery read, delivery readiness, dispatch workspace,
 * documents checklist, canonical trip financials). Missing data renders as an
 * explicit fallback (`—`, `Not linked`, `₹0`) — never a sample figure.
 */

export const cx = (...parts) => parts.filter(Boolean).join(' ');

export function normalizeNumber(value) {
  if (value === null || value === undefined || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

export function firstNumber(...values) {
  for (const value of values) {
    const n = normalizeNumber(value);
    if (n !== null) return n;
  }
  return null;
}

/** ₹ formatting matching the backend's en-IN grouping. Null renders as "—". */
export function inr(value) {
  const n = normalizeNumber(value);
  if (n === null) return '—';
  if (n === 0) return '₹0';
  return `₹${n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

/** Money total formatting: an absent sum is ₹0, not a dash. */
export function inrOrZero(value) {
  const n = normalizeNumber(value);
  return n === null ? '₹0' : inr(n);
}

export function fmtDate(value) {
  if (!value) return '—';
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}

export function fmtDateTime(value) {
  if (!value) return '—';
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function fmtQuantity(value, unit = '') {
  const n = normalizeNumber(value);
  if (n === null) return '—';
  const formatted = Number.isInteger(n)
    ? n.toLocaleString('en-IN')
    : n.toLocaleString('en-IN', { maximumFractionDigits: 2 });
  return unit ? `${formatted} ${unit}` : formatted;
}

export function fmtWeight(value) {
  const n = normalizeNumber(value);
  if (n === null) return '—';
  return `${n.toLocaleString('en-IN', { maximumFractionDigits: 2 })} kg`;
}

export function fmtVariance(value, unit = '') {
  const n = normalizeNumber(value);
  if (n === null) return '—';
  if (n === 0) return '0';
  const sign = n > 0 ? '+' : '';
  return `${sign}${fmtQuantity(n, unit)}`;
}

export function fmtFileSize(bytes) {
  const n = normalizeNumber(bytes);
  if (n === null) return '—';
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

export function humanStatus(status) {
  const raw = String(status || '').trim();
  if (!raw) return '—';
  return raw
    .toLowerCase()
    .split(/[\s_]+/)
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');
}

export function dash(value) {
  if (value === null || value === undefined) return '—';
  const s = String(value).trim();
  return s ? s : '—';
}

export function textOrNotLinked(value) {
  if (value === null || value === undefined) return 'Not linked';
  const s = String(value).trim();
  return s ? s : 'Not linked';
}

export function fileBaseName(fileUrl) {
  if (!fileUrl) return null;
  try {
    const clean = String(fileUrl).split('?')[0].split('#')[0];
    const last = clean.split('/').filter(Boolean).pop();
    return last ? decodeURIComponent(last) : null;
  } catch {
    return String(fileUrl).split('/').pop() || null;
  }
}

export function initialsOf(name) {
  const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return 'OP';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] || ''}${parts[parts.length - 1][0] || ''}`.toUpperCase();
}

export const TONE_CLASSES = Object.freeze({
  emerald: {
    border: 'border-t-[#10B981]',
    icon: 'bg-[#ECFDF5] text-[#059669]',
    chip: 'border border-[#A7F3D0] bg-[#ECFDF5] text-[#047857]',
    dot: 'bg-[#10B981]',
    bar: 'bg-[#10B981]',
  },
  amber: {
    border: 'border-t-[#F59E0B]',
    icon: 'bg-[#FEF3C7] text-[#D97706]',
    chip: 'border border-[#FDE68A] bg-[#FEF3C7] text-[#92400E]',
    dot: 'bg-[#F59E0B]',
    bar: 'bg-[#F59E0B]',
  },
  red: {
    border: 'border-t-[#EF4444]',
    icon: 'bg-[#FEF2F2] text-[#DC2626]',
    chip: 'border border-[#FECACA] bg-[#FEF2F2] text-[#B91C1C]',
    dot: 'bg-[#EF4444]',
    bar: 'bg-[#EF4444]',
  },
  slate: {
    border: 'border-t-[#0B1E3B]',
    icon: 'bg-[#E2E8F0] text-[#0B1E3B]',
    chip: 'border border-[#E2E8F0] bg-[#F8FAFC] text-slate-600',
    dot: 'bg-slate-400',
    bar: 'bg-slate-400',
  },
  indigo: {
    border: 'border-t-[#6366F1]',
    icon: 'bg-[#EEF2FF] text-[#6366F1]',
    chip: 'border border-[#C7D2FE] bg-[#EEF2FF] text-[#4338CA]',
    dot: 'bg-[#6366F1]',
    bar: 'bg-[#6366F1]',
  },
  blue: {
    border: 'border-t-[#2563EB]',
    icon: 'bg-[#EFF6FF] text-[#2563EB]',
    chip: 'border border-[#BFDBFE] bg-[#EFF6FF] text-[#1D4ED8]',
    dot: 'bg-[#2563EB]',
    bar: 'bg-[#2563EB]',
  },
  teal: {
    border: 'border-t-[#0D9488]',
    icon: 'bg-[#F0FDFA] text-[#0D9488]',
    chip: 'border border-[#99F6E4] bg-[#F0FDFA] text-[#0F766E]',
    dot: 'bg-[#0D9488]',
    bar: 'bg-[#0D9488]',
  },
});

export const inputBase =
  'h-9 w-full rounded-lg border border-[#E2E8F0] bg-white px-2.5 text-[12.5px] font-normal text-[#0B1E3B] outline-none transition placeholder:text-slate-400 focus:border-[#F59E0B] focus:ring-1 focus:ring-[#F59E0B]/25';

/* ── POD resolution ─────────────────────────────────────────────────────── */

const upper = (value) => String(value || '').trim().toUpperCase();

/**
 * Resolve the single POD document from every payload that may carry it:
 * the documents checklist (`{document_type, document}`), the dispatch
 * workspace checklist (flat fields), and the delivery read projection.
 */
export function resolvePodDocument({ documents = [], dispatchWorkspace = null, delivery = null } = {}) {
  const merged = {};
  let found = false;

  const absorb = (doc) => {
    if (!doc || typeof doc !== 'object') return;
    const status = doc.document_status ?? doc.status;
    const hasSomething = doc.document_id != null
      || Boolean(status)
      || Boolean(doc.file_url)
      || Boolean(doc.reference_number)
      || Boolean(doc.issued_at);
    if (!hasSomething) return;
    found = true;
    if (doc.document_id != null && merged.document_id == null) merged.document_id = doc.document_id;
    if (status && !merged.document_status) merged.document_status = upper(status);
    if (doc.reference_number && !merged.reference_number) merged.reference_number = doc.reference_number;
    if (doc.issued_at && !merged.issued_at) merged.issued_at = doc.issued_at;
    if (doc.verified_at && !merged.verified_at) merged.verified_at = doc.verified_at;
    if (doc.created_at && !merged.created_at) merged.created_at = doc.created_at;
    if (doc.uploaded_at && !merged.uploaded_at) merged.uploaded_at = doc.uploaded_at;
    if (doc.file_url && String(doc.file_url) !== 'present' && !merged.file_url) merged.file_url = doc.file_url;
    if (doc.file_name && !merged.file_name) merged.file_name = doc.file_name;
    if (doc.remarks && !merged.remarks) merged.remarks = doc.remarks;
    if (doc.is_verified === true) merged.is_verified = true;
    if (doc.verified === true) merged.is_verified = true;
    if (doc.is_uploaded === true) merged.is_uploaded = true;
    if (doc.has_file === true) merged.has_file = true;
  };

  const list = Array.isArray(documents) ? documents : [];
  for (const item of list) {
    if (!item || typeof item !== 'object') continue;
    const type = upper(item.document_type || item.document?.document_type);
    if (type !== 'POD') continue;
    absorb(item.document);
    if (item.document_id != null || item.document_status || item.status || item.file_url) absorb(item);
  }

  const dispatchDocs = dispatchWorkspace?.documents;
  if (Array.isArray(dispatchDocs)) {
    for (const item of dispatchDocs) {
      if (!item || typeof item !== 'object') continue;
      const type = upper(item.document_type || item.document?.document_type);
      if (type !== 'POD') continue;
      absorb(item.document);
      absorb(item);
    }
  }

  const dp = delivery?.pod;
  if (dp && typeof dp === 'object') {
    absorb({
      document_id: dp.document_id,
      document_status: dp.document_status,
      issued_at: dp.issued_at,
      is_verified: dp.is_verified,
      has_file: dp.has_file === true,
    });
  }

  if (!found) return null;
  merged.has_file = Boolean(merged.has_file || merged.file_url || merged.is_uploaded);
  merged.has_file = merged.has_file || merged.is_verified === true;
  merged.document_status = merged.document_status || (merged.is_verified ? 'VERIFIED' : 'PENDING');
  if (!merged.file_name && merged.file_url) merged.file_name = fileBaseName(merged.file_url);
  return merged;
}

export function resolvePodState({ trip, podDoc, delivery, delivered = false }) {
  // Mirror the server's exact rule (TripDeliveryService.getDeliveryReadiness).
  const podRequired = trip?.documents_required !== false && trip?.pod_required !== false;
  const status = upper(podDoc?.document_status);
  const deliveryPod = delivery?.pod || null;
  const supplied = Boolean(
    podDoc
    && (status === 'PRESENT' || status === 'VERIFIED' || podDoc.has_file || deliveryPod?.is_supplied),
  );
  const verified = Boolean(status === 'VERIFIED' || podDoc?.is_verified || deliveryPod?.is_verified);
  const rejected = status === 'REJECTED' || status === 'EXPIRED';

  let key = 'not_uploaded';
  let label = 'Not uploaded';
  let tone = delivered ? 'red' : 'amber';

  if (!podRequired) {
    key = 'not_required';
    label = 'Not required';
    tone = 'slate';
  } else if (verified) {
    key = 'verified';
    label = 'Verified';
    tone = 'emerald';
  } else if (rejected) {
    key = 'rejected';
    label = 'Rejected';
    tone = 'red';
  } else if (supplied) {
    key = 'pending_verification';
    label = 'Pending verification';
    tone = 'amber';
  } else if (podDoc) {
    key = 'pending_upload';
    label = 'Pending upload';
    tone = 'amber';
  }

  const issuedAt = podDoc?.issued_at || delivery?.pod?.issued_at || podDoc?.created_at || null;
  const verifiedAt = podDoc?.verified_at || null;

  return {
    required: podRequired,
    supplied,
    verified,
    rejected,
    status: podDoc?.document_status || null,
    key,
    label,
    tone,
    documentId: podDoc?.document_id ?? delivery?.pod?.document_id ?? null,
    reference: podDoc?.reference_number || null,
    hasFile: Boolean(podDoc?.has_file || podDoc?.file_url),
    verifiedAt,
    issuedAt,
    receivedDate: verified ? (verifiedAt || issuedAt || null) : null,
  };
}

/* ── Goods condition / variance ─────────────────────────────────────────── */

export function computeConditionState({
  receivedQuantity,
  receivedWeight,
  baselineQuantity,
  baselineWeight,
  breakage = '',
  excess = '',
  shortage = '',
  damage = '',
  fineAmount = '',
  reason = '',
}) {
  const q = normalizeNumber(receivedQuantity);
  const w = normalizeNumber(receivedWeight);
  const bq = normalizeNumber(baselineQuantity);
  const bw = normalizeNumber(baselineWeight);
  const qtyVariance = q !== null && bq !== null ? Math.round((q - bq) * 1000) / 1000 : null;
  const weightVariance = w !== null && bw !== null ? Math.round((w - bw) * 1000) / 1000 : null;

  const fields = { breakage, excess, shortage, damage };
  const values = Object.values(fields).map((v) => String(v || '').trim().toLowerCase());
  const anyConditionSet = values.some((v) => v !== '');
  const anyRealIssue = values.some((v) => v !== '' && v !== 'none');
  const fine = normalizeNumber(fineAmount);
  const hasReason = Boolean(String(reason || '').trim());
  const recorded = q !== null || w !== null || anyConditionSet || fine !== null || hasReason;

  const hasShortageVariance = (qtyVariance !== null && qtyVariance < 0)
    || (weightVariance !== null && weightVariance < 0);
  const hasExcessVariance = (qtyVariance !== null && qtyVariance > 0)
    || (weightVariance !== null && weightVariance > 0);

  const major = values.some((v) => v === 'major') || hasShortageVariance;
  const minor = values.some((v) => v === 'minor')
    || hasExcessVariance
    || (fine !== null && fine > 0)
    || (anyRealIssue && !major);

  let tone = 'amber';
  let label = 'Condition not recorded';
  if (major) {
    tone = 'red';
    label = 'Major variance';
  } else if (minor) {
    tone = 'amber';
    label = 'Variance recorded';
  } else if (recorded) {
    tone = 'emerald';
    label = 'No variance';
  }

  return {
    recorded,
    qtyVariance,
    weightVariance,
    fine,
    anyConditionSet,
    anyRealIssue,
    hasShortageVariance,
    hasExcessVariance,
    major,
    minor,
    tone,
    label,
  };
}

/* ── Charge ledgers ─────────────────────────────────────────────────────── */

export function normalizeLedgerRows(items, billTo, prefix) {
  const list = Array.isArray(items) ? items : [];
  const seen = new Set();
  return list.map((item, idx) => {
    let id = item?.id != null && String(item.id).trim() ? String(item.id) : `${prefix}-${idx + 1}`;
    while (seen.has(id)) id = `${id}-${idx + 1}`;
    seen.add(id);
    return {
      id,
      key: `${billTo}:${id}`,
      billTo,
      label: String(item?.label ?? item?.name ?? item?.charge_name ?? '').trim() || '—',
      amount: normalizeNumber(item?.amount ?? item?.value ?? item?.rate) ?? 0,
    };
  });
}

export function ledgerTotal(list) {
  const rows = Array.isArray(list) ? list : [];
  return Math.round(rows.reduce(
    (sum, item) => sum + (normalizeNumber(item?.amount ?? item?.value ?? item?.rate) ?? 0),
    0,
  ) * 100) / 100;
}

export function toLedgerPayload(rows) {
  return (Array.isArray(rows) ? rows : []).map((row) => ({
    id: String(row.id),
    label: String(row.label || '').trim(),
    amount: normalizeNumber(row.amount) ?? 0,
  }));
}

/* ── Financial derivation ───────────────────────────────────────────────── */

export function deriveFinancialView({ financials, billing, charges, trip } = {}) {
  const fin = financials && typeof financials === 'object' ? financials : null;
  const bill = billing && typeof billing === 'object' ? billing : {};
  const ch = charges && typeof charges === 'object' ? charges : {};

  const freight = firstNumber(
    fin?.freight,
    bill?.invoice?.freight,
    ch?.freight,
    trip?.freight_amount,
  );

  const invoiceTotal = firstNumber(
    bill?.invoice_total,
    bill?.invoice?.total,
    (normalizeNumber(fin?.billedAmount) ?? 0) > 0 ? fin.billedAmount : null,
  );

  const received = firstNumber(
    bill?.total_received,
    fin?.customerCollected,
  );

  const balanceDue = firstNumber(
    fin?.customerDue,
    bill?.balance,
    invoiceTotal !== null ? Math.max(0, invoiceTotal - (received ?? 0)) : null,
    freight !== null ? Math.max(0, freight - (received ?? 0)) : null,
  );

  const additionalCustomer = Array.isArray(ch.company_charges)
    ? ledgerTotal(ch.company_charges)
    : firstNumber(ch.company_charges_total, ch.additional_charges_total);
  const additionalVendor = Array.isArray(ch.vendor_charges)
    ? ledgerTotal(ch.vendor_charges)
    : firstNumber(ch.vendor_charges_total);

  return {
    hasFinancials: Boolean(fin),
    hasBilling: Boolean(billing && typeof billing === 'object' && Object.keys(bill).length),
    customerName: bill?.customer?.name || fin?.clientName || trip?.client?.company_name || null,
    invoiceNumber: bill?.invoice?.invoice_number || fin?.invoiceNumber || null,
    invoiceStatus: bill?.invoice?.status || fin?.invoiceStatus || null,
    billingStatus: bill?.billing_status || (invoiceTotal !== null ? 'BILLED' : 'UNBILLED'),
    paymentStatus: fin?.customerPaymentStatus || bill?.invoice?.payment_status || null,
    freight,
    invoiceTotal,
    received,
    balanceDue,
    additionalCustomer,
    additionalVendor,
    unbilledFreight: firstNumber(fin?.unbilledFreight),
    ownerShare: fin ? normalizeNumber(fin.ownerShare) : null,
    ownerPaid: fin ? normalizeNumber(fin.ownerPaid) : null,
    ownerDue: fin ? normalizeNumber(fin.ownerDue) : null,
    ownerPaymentStatus: fin?.ownerPaymentStatus || null,
    driverAgreedPay: fin ? normalizeNumber(fin.driverAgreedPay) : null,
    driverPaid: fin ? normalizeNumber(fin.driverPaid) : null,
    driverDue: fin ? normalizeNumber(fin.driverDue) : null,
    driverPaymentStatus: fin?.driverPaymentStatus || null,
    note: bill?.note || null,
  };
}

export function scoreToneClass(tone, kind = 'chip') {
  const set = TONE_CLASSES[tone] || TONE_CLASSES.slate;
  return set[kind] || set.chip;
}
