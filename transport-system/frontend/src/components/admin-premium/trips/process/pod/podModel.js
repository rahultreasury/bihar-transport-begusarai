/**
 * podModel.js — pure normalization, validation and derivation helpers for the
 * POD & Completion workspace.
 *
 * Every displayed value comes from the real trip workspace payloads (trip,
 * delivery read, document checklist, dispatch workspace, canonical financials,
 * staff directory). Missing values resolve to explicit fallbacks — never
 * sample data.
 */
import { fileBaseName, fmtFileSize, humanStatus, initialsOf } from '../delivery/deliveryModel';

export {
  cx,
  normalizeNumber,
  firstNumber,
  inr,
  inrOrZero,
  fmtDate,
  fmtDateTime,
  fmtQuantity,
  fmtWeight,
  fmtVariance,
  dash,
  textOrNotLinked,
  TONE_CLASSES,
  inputBase,
  resolvePodDocument,
  resolvePodState,
  deriveFinancialView,
  scoreToneClass,
} from '../delivery/deliveryModel';

export { fileBaseName, fmtFileSize, humanStatus, initialsOf };

/* ── Upload constraints ─────────────────────────────────────────────────── */

export const POD_ALLOWED_EXTENSIONS = Object.freeze(['.pdf', '.jpg', '.jpeg', '.png']);
export const POD_ALLOWED_MIME_TYPES = Object.freeze([
  'application/pdf',
  'image/jpeg',
  'image/jpg',
  'image/png',
]);
export const POD_MAX_BYTES = 10 * 1024 * 1024;

/** Validate a picked POD file. Returns an error string or null. */
export function validatePodFile(file) {
  if (!file) return 'Choose a PDF, JPG or PNG file to upload.';
  const name = String(file.name || '').toLowerCase();
  const ext = name.includes('.') ? name.slice(name.lastIndexOf('.')) : '';
  const mime = String(file.type || '').toLowerCase();
  const extAllowed = POD_ALLOWED_EXTENSIONS.includes(ext);
  const mimeAllowed = !ext && POD_ALLOWED_MIME_TYPES.includes(mime);
  if (!extAllowed && !mimeAllowed) {
    return 'Only PDF, JPG or PNG files are allowed.';
  }
  const bytes = Number(file.size || 0);
  if (bytes <= 0) return 'The selected file is empty.';
  if (bytes > POD_MAX_BYTES) {
    return `The selected file is ${fmtFileSize(bytes)}. The limit is 10 MB.`;
  }
  return null;
}

/** Read a File as a base64 data URL for the existing upload endpoints. */
export function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('The selected file could not be read.'));
    reader.readAsDataURL(file);
  });
}

export function toDateInputValue(value) {
  if (!value) return '';
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function todayDateValue() {
  return toDateInputValue(new Date());
}

/** Convert a date input (`YYYY-MM-DD`) to the ISO string validateDocument expects. */
export function dateInputToIso(value) {
  const raw = String(value || '').trim();
  if (!raw) return null;
  const d = new Date(`${raw}T00:00:00`);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

/* ── POD record resolution ──────────────────────────────────────────────── */

const upper = (value) => String(value || '').trim().toUpperCase();

/**
 * Resolve the real POD document row from the checklist payload and/or the
 * dispatch / delivery read projections. Returns null when no POD document has
 * been recorded — a checklist placeholder (document: null, status PENDING) is
 * NOT treated as an existing document.
 */
export function resolvePodRecord({ documents = [], dispatchWorkspace = null, delivery = null } = {}) {
  const list = Array.isArray(documents) ? documents : [];
  let raw = null;

  for (const item of list) {
    if (!item || typeof item !== 'object') continue;
    const type = upper(item.document_type || item.document?.document_type);
    if (type !== 'POD') continue;
    if (Object.prototype.hasOwnProperty.call(item, 'document')) {
      raw = item.document || null;
    } else if (item.document_id != null || item.file_url != null) {
      raw = item;
    }
    break;
  }

  const dispatchList = Array.isArray(dispatchWorkspace?.documents)
    ? dispatchWorkspace.documents
    : [];
  const dispatchItem = dispatchList.find(
    (item) => upper(item?.document_type || item?.document?.document_type) === 'POD',
  ) || null;
  // Dispatch checklist rows also carry nested `document` in some payloads.
  const dispatchDoc = dispatchItem?.document && typeof dispatchItem.document === 'object'
    ? { ...dispatchItem, ...dispatchItem.document }
    : dispatchItem;
  const deliveryPod = delivery?.pod && typeof delivery.pod === 'object' ? delivery.pod : null;

  const documentId = raw?.document_id
    ?? dispatchDoc?.document_id
    ?? deliveryPod?.document_id
    ?? null;
  const documentStatus = upper(
    raw?.document_status
    || dispatchDoc?.document_status
    || deliveryPod?.document_status,
  );
  const isVerifiedFlag = Boolean(
    raw?.is_verified
    || raw?.document_status === 'VERIFIED'
    || dispatchDoc?.verified
    || dispatchDoc?.is_verified
    || dispatchDoc?.document_status === 'VERIFIED'
    || deliveryPod?.is_verified
    || deliveryPod?.document_status === 'VERIFIED',
  );
  const hasAmpleEvidence = documentId != null
    || Boolean(raw?.file_url)
    || Boolean(deliveryPod && (deliveryPod.is_supplied || deliveryPod.is_verified))
    || documentStatus === 'PRESENT'
    || documentStatus === 'VERIFIED'
    || documentStatus === 'REJECTED'
    || documentStatus === 'EXPIRED';

  if (!hasAmpleEvidence) return null;

  // Legacy rows occasionally stored the literal string 'present' in file_url
  // to mean "paperwork exists" — that is not a stored file and cannot be
  // previewed through the file endpoint.
  const rawFileUrl = raw?.file_url ?? dispatchDoc?.file_url ?? null;
  const realFileUrl = rawFileUrl && String(rawFileUrl) !== 'present' ? rawFileUrl : null;
  const hasFile = raw
    ? Boolean(realFileUrl)
    : Boolean(realFileUrl || deliveryPod?.has_file);

  return {
    document_id: documentId,
    document_status: documentStatus || (isVerifiedFlag ? 'VERIFIED' : 'PRESENT'),
    reference_number: raw?.reference_number || dispatchDoc?.reference_number || null,
    issued_at: raw?.issued_at || dispatchDoc?.issued_at || deliveryPod?.issued_at || null,
    expires_at: raw?.expires_at || dispatchDoc?.expires_at || null,
    verified_at: raw?.verified_at || dispatchDoc?.verified_at || null,
    verified_by: raw?.verified_by ?? dispatchDoc?.verified_by ?? null,
    created_by: raw?.created_by ?? dispatchDoc?.created_by ?? null,
    created_at: raw?.created_at || dispatchDoc?.uploaded_at || raw?.uploaded_at || null,
    updated_at: raw?.updated_at || null,
    file_url: realFileUrl,
    file_name: raw?.file_name || dispatchDoc?.file_name || fileBaseName(realFileUrl),
    file_size: raw?.file_size ?? dispatchDoc?.file_size ?? null,
    remarks: raw?.remarks ?? dispatchDoc?.remarks ?? null,
    is_verified: isVerifiedFlag,
    is_uploaded: Boolean(raw?.is_uploaded || dispatchDoc?.is_uploaded || realFileUrl),
    has_file: hasFile,
  };
}

/* ── Display / semantic state ───────────────────────────────────────────── */

/** The four banner / status states: POD Pending, POD Received, Not Required, Completed. */
export function resolvePodDisplay({ trip, podState, delivered = false } = {}) {
  const completed = String(trip?.status || '').trim().toUpperCase() === 'COMPLETED';
  if (completed) {
    return { key: 'completed', label: 'Completed', tone: 'emerald' };
  }
  if (!podState?.required) {
    return { key: 'not_required', label: 'Not Required', tone: 'indigo' };
  }
  if (podState?.verified) {
    return { key: 'received', label: 'POD Received', tone: 'emerald' };
  }
  return { key: 'pending', label: 'POD Pending', tone: 'amber' };
}

/** Short POD status word used in the status rail / modal. */
export function podStatusText(podState) {
  if (!podState?.required) return 'Not required';
  if (podState?.verified) return 'Received';
  if (podState?.rejected) return 'Rejected';
  return 'Pending';
}

/**
 * Resolve the complete-trip gate shared by the status rail and the sticky
 * action bar so both can never disagree.
 */
export function resolveCompletionGate({ trip, podState, canManage = true } = {}) {
  const status = String(trip?.status || '').trim().toUpperCase();
  const completed = status === 'COMPLETED';
  const cancelled = status === 'CANCELLED';
  // Mirror the server's completion precondition exactly: the trip must be in
  // the DELIVERED (or already COMPLETED) state.
  const delivered = status === 'DELIVERED' || completed;
  const podBlocked = Boolean(podState?.required && !podState?.verified);

  let blockReason = null;
  if (completed) blockReason = 'Trip is already completed.';
  else if (cancelled) blockReason = 'Cancelled trips cannot be completed.';
  else if (!canManage) blockReason = 'Your role cannot complete trips.';
  else if (podBlocked) blockReason = 'Upload and save POD before completing the trip.';
  else if (!delivered) blockReason = 'Mark the trip delivered before completing it.';

  return {
    status,
    completed,
    cancelled,
    delivered,
    podBlocked,
    canComplete: !blockReason,
    blockReason,
  };
}

/* ── Operator / staff helpers ───────────────────────────────────────────── */

export const POD_OPERATOR_ROLES = Object.freeze(['admin', 'super_admin', 'operator']);

/** True when the signed-in user has an admin/operator role (matches server adminOnly). */
export function canManagePod(user) {
  const role = String(user?.role || '').trim().toLowerCase();
  return POD_OPERATOR_ROLES.includes(role);
}

export function resolveOperator(user) {
  const id = user?.admin_id ?? user?.user_id ?? user?.id ?? null;
  const name = user?.full_name
    || user?.name
    || [user?.first_name, user?.last_name].filter(Boolean).join(' ')
    || user?.email
    || 'Operator';
  const role = String(user?.role || '').trim();
  return {
    id,
    name,
    role,
    roleLabel: role ? humanStatus(role) : null,
    initials: initialsOf(name),
  };
}

export function operatorOptionValue(operator) {
  return operator?.id !== null && operator?.id !== undefined ? String(operator.id) : 'current';
}

/** Normalize the staff list endpoint + signed-in operator into select options. */
export function buildStaffOptions(staff = [], user = null) {
  const seen = new Map();
  const add = (raw) => {
    if (!raw || typeof raw !== 'object') return;
    const id = raw.admin_id ?? raw.user_id ?? raw.id ?? null;
    const name = raw.full_name
      || raw.name
      || [raw.first_name, raw.last_name].filter(Boolean).join(' ')
      || raw.email
      || null;
    if (id === null || id === undefined || !name) return;
    const key = String(id);
    if (seen.has(key)) return;
    seen.set(key, {
      value: key,
      label: name,
      role: raw.role ? humanStatus(raw.role) : null,
      email: raw.email || null,
    });
  };

  (Array.isArray(staff) ? staff : []).forEach(add);

  const operator = resolveOperator(user);
  const currentKey = operatorOptionValue(operator);
  if (!seen.has(currentKey)) {
    seen.set(currentKey, {
      value: currentKey,
      label: operator.name,
      role: operator.roleLabel,
      email: user?.email || null,
    });
  }
  return Array.from(seen.values());
}

/** Resolve the display label for a stored staff id (verified_by / created_by). */
export function staffLabelFor(options = [], id) {
  if (id === null || id === undefined || id === '') return null;
  const match = (Array.isArray(options) ? options : []).find(
    (option) => String(option.value) === String(id),
  );
  if (match) return match.label;
  return `Staff #${id}`;
}
