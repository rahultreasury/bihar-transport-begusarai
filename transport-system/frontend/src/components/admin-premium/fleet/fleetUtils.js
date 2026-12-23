/**
 * fleetUtils.js
 * ---------------------------------------------------------------------------
 * Shared, pure presentation helpers for the Fleet Console
 * (/admin/vehicles, /admin/drivers, Vehicle Hire pickers).
 *
 * The backend (`utils/fleetReadiness.js`) is the source of truth and sends a
 * computed `readiness` object on every row. The fallbacks here only exist so a
 * row rendered from a detail endpoint or an older payload can never crash or
 * silently lose its badge.
 */

import { useEffect, useState } from 'react';

/* ── Exact palette tokens (Tailwind theme remaps brand names) ───────────── */
export const PALETTE = Object.freeze({
  canvas: '#EEF2F7',
  navy: '#0B1E3B',
  navy2: '#14325B',
  card: '#FFFFFF',
  cardBorder: '#E2E8F0',
  subPanel: '#F8FAFC',
  text: '#0F172A',
  muted: '#64748B',
  amber: '#F59E0B',
  amberDark: '#D97706',
  amberBg: '#FEF3C7',
  amberText: '#92400E',
  emerald: '#10B981',
  emeraldBg: '#ECFDF5',
  blue: '#2563EB',
  blueBg: '#EFF6FF',
  red: '#EF4444',
  redBg: '#FEF2F2',
  teal: '#0D9488',
  tealBg: '#F0FDFA',
  indigo: '#6366F1',
  indigoBg: '#EEF2FF',
});

/* ── Readiness presentation ──────────────────────────────────────────────── */
export const READINESS_META = Object.freeze({
  READY_TO_HIRE: {
    key: 'READY_TO_HIRE',
    label: 'Ready to Hire',
    short: 'Ready',
    dot: '#10B981',
    bg: '#ECFDF5',
    text: '#047857',
    border: '#A7F3D0',
    bar: '#10B981',
  },
  NEEDS_DRIVER: {
    key: 'NEEDS_DRIVER',
    label: 'Needs Driver',
    short: 'Needs Driver',
    dot: '#F59E0B',
    bg: '#FEF3C7',
    text: '#92400E',
    border: '#FDE68A',
    bar: '#F59E0B',
  },
  NO_VEHICLE: {
    key: 'NO_VEHICLE',
    label: 'No Vehicle',
    short: 'No Vehicle',
    dot: '#F59E0B',
    bg: '#FEF3C7',
    text: '#92400E',
    border: '#FDE68A',
    bar: '#F59E0B',
  },
  ON_TRIP: {
    key: 'ON_TRIP',
    label: 'On Trip',
    short: 'On Trip',
    dot: '#2563EB',
    bg: '#EFF6FF',
    text: '#1D4ED8',
    border: '#BFDBFE',
    bar: '#2563EB',
  },
  DOC_ALERT: {
    key: 'DOC_ALERT',
    label: 'Doc Alert',
    short: 'Doc Alert',
    dot: '#EF4444',
    bg: '#FEF2F2',
    text: '#B91C1C',
    border: '#FECACA',
    bar: '#EF4444',
  },
  INACTIVE: {
    key: 'INACTIVE',
    label: 'Inactive',
    short: 'Inactive',
    dot: '#94A3B8',
    bg: '#F1F5F9',
    text: '#475569',
    border: '#CBD5E1',
    bar: '#94A3B8',
  },
});

export function readinessMeta(state, kind = 'vehicle') {
  const key = String(state || '').toUpperCase();
  const base = READINESS_META[key] || READINESS_META.INACTIVE;
  if (kind === 'driver' && key === 'DOC_ALERT') {
    return { ...base, label: 'DL Alert', short: 'DL Alert' };
  }
  if (kind === 'vehicle' && key === 'DOC_ALERT') {
    return { ...base, label: 'Doc Alert', short: 'Doc Alert' };
  }
  return base;
}

export const DOC_STATUS_META = Object.freeze({
  valid: { label: 'Valid', color: '#10B981', bg: '#ECFDF5', text: '#047857', border: '#A7F3D0' },
  expiring: { label: 'Expiring soon', color: '#F59E0B', bg: '#FEF3C7', text: '#92400E', border: '#FDE68A' },
  expired: { label: 'Expired', color: '#EF4444', bg: '#FEF2F2', text: '#B91C1C', border: '#FECACA' },
  missing: { label: 'Not recorded', color: '#94A3B8', bg: '#F1F5F9', text: '#475569', border: '#CBD5E1' },
  VALID: { label: 'Valid', color: '#10B981', bg: '#ECFDF5', text: '#047857', border: '#A7F3D0' },
  EXPIRING_SOON: { label: 'Expiring soon', color: '#F59E0B', bg: '#FEF3C7', text: '#92400E', border: '#FDE68A' },
  EXPIRED: { label: 'Expired', color: '#EF4444', bg: '#FEF2F2', text: '#B91C1C', border: '#FECACA' },
  NOT_RECORDED: { label: 'Not recorded', color: '#94A3B8', bg: '#F1F5F9', text: '#475569', border: '#CBD5E1' },
});

/* ── Basic formatters ────────────────────────────────────────────────────── */
export function normalizeMobile(value) {
  if (value === null || value === undefined) return '';
  const digits = String(value).replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('91')) return digits.slice(2);
  if (digits.length === 11 && digits.startsWith('0')) return digits.slice(1);
  return digits;
}

export function normalizeName(value) {
  return String(value || '').trim().toLowerCase().replace(/\s+/g, ' ');
}

export function formatMobile(value) {
  const digits = normalizeMobile(value);
  if (!digits) return '';
  if (digits.length === 10) return `${digits.slice(0, 5)} ${digits.slice(5)}`;
  return digits;
}

export function normalizePlate(value) {
  return String(value || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
}

export function formatPlate(value) {
  const raw = String(value || '').trim().toUpperCase();
  if (!raw) return '—';
  return raw;
}

export function parseDate(value) {
  if (value === null || value === undefined || value === '') return null;
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
  const text = String(value).trim();
  const iso = /^(\d{4})-(\d{2})-(\d{2})/.exec(text);
  if (iso) {
    const parsed = new Date(Date.UTC(Number(iso[1]), Number(iso[2]) - 1, Number(iso[3])));
    return Number.isNaN(parsed.getTime()) ? null : parsed;
  }
  const indian = /^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/.exec(text);
  if (indian) {
    const parsed = new Date(Date.UTC(Number(indian[3]), Number(indian[2]) - 1, Number(indian[1])));
    return Number.isNaN(parsed.getTime()) ? null : parsed;
  }
  const fallback = new Date(text);
  return Number.isNaN(fallback.getTime()) ? null : fallback;
}

export function daysUntil(value, now = new Date()) {
  const parsed = value instanceof Date ? value : parseDate(value);
  if (!parsed) return null;
  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const target = Date.UTC(parsed.getUTCFullYear(), parsed.getUTCMonth(), parsed.getUTCDate());
  return Math.round((target - today) / 86400000);
}

export function formatDate(value) {
  const parsed = value instanceof Date ? value : parseDate(value);
  if (!parsed) return '—';
  try {
    return parsed.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' });
  } catch {
    return parsed.toISOString().slice(0, 10);
  }
}

export function formatDateTime(value) {
  if (!value) return '—';
  const parsed = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(parsed.getTime())) return formatDate(value);
  try {
    return parsed.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
  } catch {
    return parsed.toISOString().slice(0, 10);
  }
}

export function formatINR(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return '—';
  return `₹${Math.round(n).toLocaleString('en-IN')}`;
}

export function getInitials(name) {
  const text = String(name || '').trim();
  if (!text) return '—';
  const parts = text.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  return parts[0].slice(0, 2).toUpperCase();
}

export function vehicleSizeLabel(vehicle) {
  if (!vehicle) return '';
  const kg = Number(vehicle.capacity_kg);
  if (Number.isFinite(kg) && kg > 0) {
    return kg >= 1000 ? `${(kg / 1000).toFixed(kg % 1000 === 0 ? 0 : 1)} Ton` : `${kg} kg`;
  }
  if (vehicle.body_type) return String(vehicle.body_type);
  if (vehicle.capacity_volume && Number(vehicle.capacity_volume) > 0) {
    return `${vehicle.capacity_volume} m³`;
  }
  return '';
}

export function vehicleTypeLabel(vehicleType) {
  if (!vehicleType) return '';
  return String(vehicleType).replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

export function ownerRefOfVehicle(vehicle) {
  const owner = vehicle?.owner || null;
  return {
    owner_id: vehicle?.owner_id ?? owner?.owner_id ?? null,
    mobile: normalizeMobile(owner?.mobile ?? vehicle?.owner_phone ?? vehicle?.owner_mobile ?? ''),
    name: owner?.owner_name || owner?.company_name || vehicle?.owner_name || '',
    company_name: owner?.company_name || '',
  };
}

export function ownerRefOfDriver(driver) {
  const owner = driver?.transportOwner || driver?.transport_owner || driver?.owner || null;
  return {
    owner_id: driver?.transport_owner_id ?? owner?.owner_id ?? null,
    mobile: normalizeMobile(owner?.mobile ?? driver?.owner_mobile ?? ''),
    name: owner?.owner_name || owner?.company_name || driver?.owner_name || '',
    company_name: owner?.company_name || '',
  };
}

export function sameOwner(a, b) {
  if (!a || !b) return false;
  const aId = a.owner_id != null ? Number(a.owner_id) : (a.ownerId != null ? Number(a.ownerId) : null);
  const bId = b.owner_id != null ? Number(b.owner_id) : (b.ownerId != null ? Number(b.ownerId) : null);
  if (aId != null && bId != null && aId === bId) return true;
  const aMobile = normalizeMobile(a.mobile);
  const bMobile = normalizeMobile(b.mobile);
  if (aMobile && bMobile && aMobile === bMobile) return true;
  const aName = normalizeName(a.name || a.owner_name || a.company_name);
  const bName = normalizeName(b.name || b.owner_name || b.company_name);
  if (aName && bName && aName === bName) return true;
  return false;
}

/* ── Fallback document evaluators (only used when backend didn't send one) ─ */
const CRITICAL_DOCS = [
  { key: 'INSURANCE', label: 'Insurance', expiryField: 'insurance_expiry' },
  { key: 'FITNESS', label: 'Fitness', expiryField: 'fitness_expiry' },
  { key: 'PERMIT', label: 'Permit', expiryField: 'permit_expiry' },
  { key: 'NATIONAL_PERMIT', label: 'National Permit', expiryField: 'national_permit_expiry', conditional: true },
];

export function evaluateDocumentFallback(vehicle, now = new Date()) {
  const rows = CRITICAL_DOCS.map((doc) => {
    const raw = vehicle?.[doc.expiryField];
    const days = daysUntil(raw, now);
    let status = 'NOT_RECORDED';
    if (days !== null) {
      if (days < 0) status = 'EXPIRED';
      else if (days <= 30) status = 'EXPIRING_SOON';
      else status = 'VALID';
    }
    const critical = doc.conditional
      ? Boolean(vehicle?.national_permit_number) || days !== null
      : true;
    return { ...doc, status, critical, blocking: critical && status === 'EXPIRED', days_remaining: days, expiry_raw: raw || null };
  });
  const expiryStatus = (raw) => {
    const days = daysUntil(raw, now);
    if (days === null) return 'missing';
    if (days < 0) return 'expired';
    if (days <= 30) return 'expiring';
    return 'valid';
  };
  const permitRows = rows.filter((r) => r.key === 'PERMIT' || (r.key === 'NATIONAL_PERMIT' && r.critical));
  const permitRank = { missing: 0, valid: 1, expiring: 2, expired: 3 };
  let permitStatus = expiryStatus(vehicle?.permit_expiry);
  for (const p of permitRows) {
    if (p.key === 'NATIONAL_PERMIT') {
      const st = p.status === 'EXPIRED' ? 'expired' : p.status === 'EXPIRING_SOON' ? 'expiring' : p.status === 'VALID' ? 'valid' : 'missing';
      if (permitRank[st] > permitRank[permitStatus]) permitStatus = st;
    }
  }
  const matrix = [
    {
      key: 'RC', label: 'RC', full_label: 'Registration Certificate',
      status: vehicle?.registration_date ? 'valid' : 'missing',
      expiry_date: vehicle?.registration_date || null,
      detail: vehicle?.registration_date ? `Registered ${formatDate(vehicle.registration_date)}` : 'Registration date not recorded',
    },
    {
      key: 'INS', label: 'INS', full_label: 'Insurance',
      status: expiryStatus(vehicle?.insurance_expiry),
      expiry_date: vehicle?.insurance_expiry || null,
      days_remaining: daysUntil(vehicle?.insurance_expiry, now),
      detail: vehicle?.insurance_expiry ? `Insurance expires ${formatDate(vehicle.insurance_expiry)}` : 'Insurance expiry not recorded',
    },
    {
      key: 'FIT', label: 'FIT', full_label: 'Fitness',
      status: expiryStatus(vehicle?.fitness_expiry),
      expiry_date: vehicle?.fitness_expiry || null,
      days_remaining: daysUntil(vehicle?.fitness_expiry, now),
      detail: vehicle?.fitness_expiry ? `Fitness expires ${formatDate(vehicle.fitness_expiry)}` : 'Fitness expiry not recorded',
    },
    {
      key: 'PMT', label: 'PMT', full_label: 'Permit',
      status: permitStatus,
      expiry_date: vehicle?.permit_expiry || null,
      days_remaining: daysUntil(vehicle?.permit_expiry, now),
      detail: vehicle?.permit_expiry ? `Permit expires ${formatDate(vehicle.permit_expiry)}` : 'Permit expiry not recorded',
    },
    {
      key: 'PUC', label: 'PUC', full_label: 'Pollution / PUCC',
      status: expiryStatus(vehicle?.pollution_expiry),
      expiry_date: vehicle?.pollution_expiry || null,
      days_remaining: daysUntil(vehicle?.pollution_expiry, now),
      detail: vehicle?.pollution_expiry ? `PUCC expires ${formatDate(vehicle.pollution_expiry)}` : 'PUCC expiry not recorded',
    },
  ];
  return {
    docs: rows,
    matrix,
    expired_critical: rows.filter((r) => r.blocking),
    expiring_soon: rows.filter((r) => r.status === 'EXPIRING_SOON'),
  };
}

export function vehicleDocumentMatrix(vehicle, readiness) {
  if (Array.isArray(readiness?.document_matrix) && readiness.document_matrix.length) {
    return readiness.document_matrix;
  }
  if (Array.isArray(vehicle?.document_matrix) && vehicle.document_matrix.length) {
    return vehicle.document_matrix;
  }
  return evaluateDocumentFallback(vehicle).matrix;
}

export function vehicleReadiness(row) {
  if (row?.readiness?.state) return row.readiness;
  const fallbackDocs = evaluateDocumentFallback(row);
  const status = String(row?.current_status || '').toLowerCase();
  const inactive = status === 'inactive' || ((!status || row?.current_status == null) && row?.is_available === false);
  const activeTrip = row?.active_trip || (Array.isArray(row?.trips)
    ? row.trips.find((t) => ['PENDING', 'ASSIGNED', 'TO_LOADING_POINT', 'AT_LOADING_POINT', 'LOADED', 'DISPATCHED', 'IN_TRANSIT'].includes(String(t?.status || '').toUpperCase()))
    : null);
  const driver = row?.driver || row?.assigned_driver || null;
  const driverUsable = driver && !['on_trip', 'inactive'].includes(String(driver.status || '').toLowerCase());
  let state = 'READY_TO_HIRE';
  if (inactive) state = 'INACTIVE';
  else if (activeTrip) state = 'ON_TRIP';
  else if (fallbackDocs.expired_critical.length > 0) state = 'DOC_ALERT';
  else if (!driverUsable) state = 'NEEDS_DRIVER';
  const missing = {
    size: !(Number(row?.capacity_kg) > 0),
    owner_mobile: !normalizeMobile(row?.owner?.mobile ?? row?.owner_phone ?? row?.owner_mobile),
    driver: !driverUsable,
  };
  return {
    state,
    state_key: state.toLowerCase(),
    state_label: readinessMeta(state, 'vehicle').label,
    is_active: !inactive,
    on_trip: state === 'ON_TRIP',
    has_driver: Boolean(driverUsable),
    active_trip: activeTrip,
    document_matrix: fallbackDocs.matrix,
    expired_critical: fallbackDocs.expired_critical,
    expiring_soon: fallbackDocs.expiring_soon,
    readiness_reasons: [],
    missing_fields: [],
    missing,
    owner: ownerRefOfVehicle(row),
  };
}

export function driverReadiness(row) {
  if (row?.readiness?.state) return row.readiness;
  const status = String(row?.status || '').toLowerCase();
  const inactive = status === 'inactive' || ((!status || row?.status == null) && row?.is_available === false);
  const activeTrip = row?.active_trip || (Array.isArray(row?.trips)
    ? row.trips.find((t) => ['PENDING', 'ASSIGNED', 'TO_LOADING_POINT', 'AT_LOADING_POINT', 'LOADED', 'DISPATCHED', 'IN_TRANSIT'].includes(String(t?.status || '').toUpperCase()))
    : null);
  const outOnTrip = status === 'on_trip' && !activeTrip;
  const licenseNumber = String(row?.license_number || '').trim();
  const dlDays = daysUntil(row?.license_expiry);
  const dlAlert = !licenseNumber || dlDays === null || dlDays < 0;
  const hasVehicle = Boolean(row?.current_vehicle_id != null || row?.currentVehicle?.vehicle_id != null);
  let state = 'READY_TO_HIRE';
  if (inactive) state = 'INACTIVE';
  else if (activeTrip || outOnTrip) state = 'ON_TRIP';
  else if (dlAlert) state = 'DOC_ALERT';
  else if (!hasVehicle) state = 'NO_VEHICLE';
  return {
    state,
    state_key: state.toLowerCase(),
    state_label: readinessMeta(state, 'driver').label,
    is_active: !inactive,
    on_trip: state === 'ON_TRIP',
    has_vehicle: hasVehicle,
    active_trip: activeTrip,
    dl: {
      license_number: licenseNumber || null,
      license_class: row?.license_class || null,
      expiry_raw: row?.license_expiry || null,
      expiry_day: row?.license_expiry ? String(row.license_expiry).slice(0, 10) : null,
      days_remaining: dlDays,
      status: !licenseNumber ? 'NOT_RECORDED' : dlDays === null ? 'NOT_RECORDED' : dlDays < 0 ? 'EXPIRED' : dlDays <= 30 ? 'EXPIRING_SOON' : 'VALID',
      alert: dlAlert,
      valid: !dlAlert,
    },
    dl_alert: dlAlert,
    dl_expiring: dlDays !== null && dlDays >= 0 && dlDays <= 30,
    readiness_reasons: [],
    missing_fields: [],
    missing: {
      mobile: !normalizeMobile(row?.mobile),
      dl_number: !licenseNumber,
      dl_expiry: dlDays === null,
      vehicle: !hasVehicle,
    },
    owner: ownerRefOfDriver(row),
  };
}

export function docToneOf(status) {
  const key = String(status || '').toLowerCase();
  if (key === 'expired') return DOC_STATUS_META.expired;
  if (key === 'expiring' || key === 'expiring_soon') return DOC_STATUS_META.expiring;
  if (key === 'valid') return DOC_STATUS_META.valid;
  return DOC_STATUS_META.missing;
}

/* ── Working copy helper ─────────────────────────────────────────────────── */
export async function copyText(text) {
  const value = String(text || '').trim();
  if (!value) return false;
  try {
    if (navigator?.clipboard?.writeText) {
      await navigator.clipboard.writeText(value);
      return true;
    }
  } catch {
    // fall through
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = value;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

export function useDebouncedValue(value, delay = 300) {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);
  return debounced;
}

export function getErrorMessage(error, fallback = 'Something went wrong') {
  return (
    error?.response?.data?.error?.message
    || error?.response?.data?.message
    || error?.message
    || fallback
  );
}

export function activeTripIdOf(row) {
  return row?.active_trip?.trip_id ?? row?.active_trip_id ?? null;
}

export function tripLabelOf(row) {
  const trip = row?.active_trip;
  if (!trip) return null;
  return trip.trip_number ? `Trip ${trip.trip_number}` : (trip.trip_id ? `Trip #${trip.trip_id}` : 'Active trip');
}

export function tripPathOf(tripOrId) {
  const id = tripOrId && typeof tripOrId === 'object' ? tripOrId.trip_id : tripOrId;
  const n = Number(id);
  return Number.isSafeInteger(n) && n > 0 ? `/admin/trips/${n}` : null;
}

export function driverDisplayName(driver) {
  if (!driver) return '';
  const fromUser = `${driver.user?.first_name || ''} ${driver.user?.last_name || ''}`.trim();
  return driver.driver_name || fromUser || driver.driver?.driver_name || '';
}

export function ownerDisplayName(entity) {
  if (!entity) return '';
  const owner = entity.owner || entity.transportOwner || entity.vendor || null;
  const company = owner?.company_name || entity.company_name || '';
  const person = owner?.owner_name || entity.owner_name || entity.ownerName || '';
  if (person && company && company !== person) return `${company} · ${person}`;
  return person || company || '';
}

export function readinessRank(state, kind = 'vehicle') {
  const key = String(state || '').toUpperCase();
  const order = kind === 'driver'
    ? ['READY_TO_HIRE', 'NO_VEHICLE', 'DOC_ALERT', 'ON_TRIP', 'INACTIVE']
    : ['READY_TO_HIRE', 'NEEDS_DRIVER', 'DOC_ALERT', 'ON_TRIP', 'INACTIVE'];
  const idx = order.indexOf(key);
  return idx === -1 ? order.length : idx;
}

export function sortOptionsByReadiness(options, kind = 'vehicle') {
  const list = Array.isArray(options) ? options.slice() : [];
  return list.sort((a, b) => {
    const aState = a?.readiness?.state || a?.readiness_state || '';
    const bState = b?.readiness?.state || b?.readiness_state || '';
    const diff = readinessRank(aState, kind) - readinessRank(bState, kind);
    if (diff !== 0) return diff;
    const aKey = kind === 'vehicle'
      ? (a?.vehicle_number || '')
      : (a?.driver_name || '');
    const bKey = kind === 'vehicle'
      ? (b?.vehicle_number || '')
      : (b?.driver_name || '');
    return String(aKey).localeCompare(String(bKey), 'en', { numeric: true });
  });
}

export function documentFieldForKey(key) {
  const map = {
    RC: 'registration_date',
    INS: 'insurance_expiry',
    INSURANCE: 'insurance_expiry',
    FIT: 'fitness_expiry',
    FITNESS: 'fitness_expiry',
    PMT: 'permit_expiry',
    PERMIT: 'permit_expiry',
    PUC: 'pollution_expiry',
    PUCC: 'pollution_expiry',
    TAX: 'tax_expiry',
    NATIONAL_PERMIT: 'national_permit_expiry',
  };
  return map[String(key || '').toUpperCase()] || null;
}

export function documentLabelForKey(key) {
  const map = {
    RC: 'Registration Certificate',
    INS: 'Insurance',
    INSURANCE: 'Insurance',
    FIT: 'Fitness',
    FITNESS: 'Fitness',
    PMT: 'Permit',
    PERMIT: 'Permit',
    PUC: 'Pollution / PUCC',
    PUCC: 'Pollution / PUCC',
    TAX: 'Road Tax',
    NATIONAL_PERMIT: 'National Permit',
  };
  return map[String(key || '').toUpperCase()] || String(key || 'Document');
}

export function formatSizeInput(value) {
  if (value === null || value === undefined || value === '') return '';
  const n = Number(value);
  return Number.isFinite(n) ? String(n) : '';
}

export function csvEscape(value) {
  if (value === null || value === undefined) return '';
  const text = String(value);
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function downloadCsv(filename, columns, rows) {
  const header = columns.map((c) => csvEscape(c.label)).join(',');
  const body = rows.map((row) => columns.map((c) => csvEscape(c.value(row))).join(','));
  const csv = [header, ...body].join('\r\n');
  const blob = new Blob([`\ufeff${csv}`], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
