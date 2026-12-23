import {
  formatDate,
  formatINR,
  formatMobile,
  formatPlate,
  readinessMeta,
  tripPathOf,
  vehicleReadiness,
} from '../fleet/fleetUtils';

export const OWNER_GROUP_FLEET = 'fleet';
export const OWNER_GROUP_DRIVER = 'driver';

export function ownerTypeLabel(ownerType) {
  const type = String(ownerType || '').toUpperCase();
  if (type === 'DRIVER_OWNER') return 'Driver-Owner';
  if (type === 'INDIVIDUAL_OWNER') return 'Fleet Owner · Individual';
  if (type === 'TRANSPORT_COMPANY') return 'Fleet Owner · Company';
  if (!type) return 'Fleet Owner';
  return type.replace(/_/g, ' ').toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase());
}

export function ownerCategoryOf(owner) {
  if (owner?.isDriverOwner) return 'Driver-Owner';
  return String(owner?.owner_type || '').toUpperCase() === 'DRIVER_OWNER' ? 'Driver-Owner' : 'Fleet Owner';
}

export function ownerGroupOf(owner) {
  if (owner?.isDriverOwner) return OWNER_GROUP_DRIVER;
  return String(owner?.owner_type || '').toUpperCase() === 'DRIVER_OWNER' ? OWNER_GROUP_DRIVER : OWNER_GROUP_FLEET;
}

export function driverLinkMeta(source) {
  const key = String(source || 'NONE').toUpperCase();
  if (key === 'FK') {
    return {
      key,
      label: 'Linked by FK',
      hint: 'Driver profile linked through drivers.transport_owner_id / owner_type.',
      bg: '#ECFDF5',
      text: '#047857',
      border: '#A7F3D0',
      dot: '#10B981',
    };
  }
  if (key === 'MOBILE_MATCH') {
    return {
      key,
      label: 'Linked by mobile — verify',
      hint: 'Derived from a normalised mobile match only; not persisted as a foreign key.',
      bg: '#FEF3C7',
      text: '#92400E',
      border: '#FDE68A',
      dot: '#F59E0B',
    };
  }
  return {
    key: 'NONE',
    label: 'No driver link',
    hint: 'No driver profile is linked to this vendor owner yet.',
    bg: '#F1F5F9',
    text: '#475569',
    border: '#CBD5E1',
    dot: '#94A3B8',
  };
}

export function ownerDriverLinkMeta(owner) {
  const meta = driverLinkMeta(owner?.driverLinkSource);
  // Prefer the backend's honest label when provided, but keep the tone tied to
  // the real source key (`FK` | `MOBILE_MATCH` | `NONE`).
  if (owner?.driverLinkLabel) return { ...meta, label: owner.driverLinkLabel };
  return meta;
}

export function ownerStatusMeta(status) {
  const key = String(status || 'inactive').toLowerCase();
  if (key === 'active') {
    return { label: 'Active', bg: '#ECFDF5', text: '#047857', border: '#A7F3D0', dot: '#10B981' };
  }
  if (key === 'pending' || key === 'pending_kyc' || key === 'kyc_pending') {
    return { label: 'Pending KYC', bg: '#FEF3C7', text: '#92400E', border: '#FDE68A', dot: '#F59E0B' };
  }
  if (key === 'suspended') {
    return { label: 'Suspended', bg: '#FEF2F2', text: '#B91C1C', border: '#FECACA', dot: '#EF4444' };
  }
  return { label: 'Inactive', bg: '#F1F5F9', text: '#475569', border: '#CBD5E1', dot: '#94A3B8' };
}

const KYC_VERIFIED_VALUES = new Set(['VERIFIED', 'APPROVED', 'VALID', 'KYC_VERIFIED', 'TRUE', '1']);
const KYC_PENDING_VALUES = new Set([
  'PENDING', 'PENDING_KYC', 'KYC_PENDING', 'SUBMITTED', 'UNDER_REVIEW', 'IN_REVIEW', 'IN_PROGRESS',
]);
const KYC_MISSING_VALUES = new Set([
  'MISSING', 'REJECTED', 'FAILED', 'EXPIRED', 'INVALID', 'NOT_VERIFIED', 'UNVERIFIED', 'FALSE', '0',
]);

/**
 * KYC badge derived only from a real persisted KYC value (or the backend's
 * explicit `kycStatus`). The `vehicle_owners` table has no dedicated KYC
 * column, so a missing/null value is rendered as `—` and NEVER defaulted to
 * Verified based on `status === 'active'`.
 */
export function ownerKycMeta(owner) {
  const raw = owner?.kycStatus
    ?? owner?.kyc_status
    ?? owner?.kyc?.status
    ?? owner?.kycVerificationStatus
    ?? owner?.kyc_verified;
  const hasValue = raw !== undefined && raw !== null && String(raw).trim() !== '';
  const key = hasValue ? String(raw).trim().toUpperCase().replace(/[\s-]+/g, '_') : '';
  if (KYC_VERIFIED_VALUES.has(key)) {
    return { key: 'verified', label: 'KYC Verified', bg: '#ECFDF5', text: '#047857', border: '#A7F3D0', dot: '#10B981' };
  }
  if (KYC_PENDING_VALUES.has(key)) {
    return { key: 'pending', label: 'Pending KYC', bg: '#FEF3C7', text: '#92400E', border: '#FDE68A', dot: '#F59E0B' };
  }
  if (KYC_MISSING_VALUES.has(key)) {
    return { key: 'missing', label: 'KYC Missing', bg: '#F1F5F9', text: '#475569', border: '#CBD5E1', dot: '#94A3B8' };
  }
  // No persisted KYC state available (schema has no KYC column).
  return { key: 'unavailable', label: '—', bg: '#F8FAFC', text: '#64748B', border: '#E2E8F0', dot: '#CBD5E1' };
}

export function ownerRolePillLabel(owner) {
  return ownerGroupOf(owner) === OWNER_GROUP_DRIVER ? 'Driver-Owner' : 'Fleet Owner · Non-Driver';
}

export function ownerLocationText(owner) {
  const place = String(owner?.city || owner?.state || '').trim() || 'Bihar';
  const code = String(owner?.owner_code || '').trim();
  return code ? `${code} · ${place}` : place;
}

export function ownerInitialsOf(owner) {
  const name = String(owner?.owner_name || owner?.company_name || '').trim();
  if (!name) return 'VO';
  const parts = name.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  return name.slice(0, 2).toUpperCase();
}

export function vehicleStateOf(vehicle) {
  return vehicle?.readiness?.state
    || vehicle?.readiness_state
    || vehicleReadiness(vehicle || {}).state
    || 'INACTIVE';
}

export function vehicleReadinessOf(vehicle) {
  if (vehicle?.readiness && typeof vehicle.readiness === 'object' && vehicle.readiness.state) {
    return vehicle.readiness;
  }
  return vehicleReadiness(vehicle || {});
}

export function vehicleReadinessMeta(vehicle) {
  return readinessMeta(vehicleStateOf(vehicle), 'vehicle');
}

/**
 * Strict client-side hire gate: the action is only live when the backend's
 * canonical readiness is READY_TO_HIRE AND `canHire === true` with no blockers.
 */
export function isHireReady(vehicle) {
  if (!vehicle) return false;
  const state = vehicleStateOf(vehicle);
  const readinessState = vehicle?.readiness?.state;
  const blockers = Array.isArray(vehicle.hireBlockers) ? vehicle.hireBlockers : [];
  return state === 'READY_TO_HIRE'
    && readinessState === 'READY_TO_HIRE'
    && vehicle.canHire === true
    && blockers.length === 0;
}

export function isOnTripVehicle(vehicle) {
  return vehicleStateOf(vehicle) === 'ON_TRIP';
}

export function activeTripOf(vehicle) {
  return vehicle?.activeTrip || vehicle?.active_trip || vehicle?.readiness?.active_trip || null;
}

export function blockerLabels(vehicle) {
  const labels = [];
  const push = (item) => {
    if (!item) return;
    if (typeof item === 'string') {
      if (item.trim() && !labels.includes(item.trim())) labels.push(item.trim());
      return;
    }
    const text = item.label || item.message || item.code;
    if (text && !labels.includes(text)) labels.push(String(text));
  };
  if (Array.isArray(vehicle?.hireBlockers)) vehicle.hireBlockers.forEach(push);
  else if (vehicle?.readiness?.hireBlockers) vehicle.readiness.hireBlockers.forEach(push);
  if (!labels.length && Array.isArray(vehicle?.readiness?.blocking_reasons)) {
    vehicle.readiness.blocking_reasons.forEach(push);
  }
  if (!labels.length && Array.isArray(vehicle?.readiness?.readiness_reasons)) {
    // Only show blocker-type reasons when the vehicle cannot be hired.
    const state = vehicleStateOf(vehicle);
    if (state !== 'READY_TO_HIRE') vehicle.readiness.readiness_reasons.forEach(push);
  }
  if (!labels.length && Array.isArray(vehicle?.readiness?.missing_fields)) {
    vehicle.readiness.missing_fields.forEach(push);
  }
  return labels;
}

export function blockerTooltip(vehicle) {
  const state = vehicleStateOf(vehicle);
  if (state === 'ON_TRIP') {
    const trip = activeTripOf(vehicle);
    const label = trip?.trip_number ? `Trip ${trip.trip_number}` : (trip?.trip_id ? `Trip #${trip.trip_id}` : 'an active trip');
    return `Vehicle is on ${label} — hire becomes available after the trip ends.`;
  }
  if (state === 'NEEDS_DRIVER') {
    const labels = blockerLabels(vehicle);
    return labels.length ? `Cannot hire yet: ${labels.join(' · ')}` : 'Assign a driver before hiring this vehicle.';
  }
  const labels = blockerLabels(vehicle);
  if (state === 'READY_TO_HIRE' && labels.length) {
    return `Hire is blocked: ${labels.join(' · ')}`;
  }
  const meta = vehicleReadinessMeta(vehicle);
  return labels.length
    ? `${meta.label}: ${labels.join(' · ')}`
    : `Cannot hire — status: ${meta.label}`;
}

export function warningLabels(vehicle) {
  const labels = [];
  const list = Array.isArray(vehicle?.hireWarnings)
    ? vehicle.hireWarnings
    : (Array.isArray(vehicle?.readiness?.hireWarnings) ? vehicle.readiness.hireWarnings : []);
  for (const item of list) {
    const text = typeof item === 'string' ? item : (item?.label || item?.message || item?.code);
    if (text && !labels.includes(String(text))) labels.push(String(text));
  }
  return labels;
}

export function documentSummaryOf(vehicle) {
  const matrix = Array.isArray(vehicle?.document_matrix)
    ? vehicle.document_matrix
    : (Array.isArray(vehicle?.readiness?.document_matrix) ? vehicle.readiness.document_matrix : []);
  const counts = { valid: 0, expiring: 0, expired: 0, missing: 0, total: matrix.length };
  for (const doc of matrix) {
    const key = String(doc?.status || '').toLowerCase();
    if (key === 'valid') counts.valid += 1;
    else if (key === 'expiring' || key === 'expiring_soon') counts.expiring += 1;
    else if (key === 'expired') counts.expired += 1;
    else if (key === 'missing' || key === 'not_recorded') counts.missing += 1;
  }
  if (!matrix.length && vehicle?.document_summary) {
    const s = vehicle.document_summary;
    return {
      valid: Number(s.valid) || 0,
      expiring: Number(s.expiring) || 0,
      expired: Number(s.expired) || 0,
      missing: Number(s.missing) || 0,
      total: Number(s.total) || 5,
    };
  }
  return counts;
}

export function documentSummaryText(vehicle) {
  const s = documentSummaryOf(vehicle);
  const parts = [];
  if (s.valid) parts.push(`${s.valid} valid`);
  if (s.expiring) parts.push(`${s.expiring} expiring`);
  if (s.expired) parts.push(`${s.expired} expired`);
  if (s.missing) parts.push(`${s.missing} missing`);
  return parts.length ? parts.join(' · ') : 'No document data';
}

export function vehicleSubtitle(vehicle) {
  const type = String(vehicle?.vehicle_type || '').trim();
  const typeLabel = type ? type.replace(/_/g, ' ').toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase()) : 'Vehicle';
  const name = vehicle?.vehicle_name ? ` · ${vehicle.vehicle_name}` : '';
  const capacity = Number(vehicle?.capacity_kg) > 0
    ? ` · ${Number((Number(vehicle.capacity_kg) / 1000).toFixed(2))} T`
    : '';
  return `${typeLabel}${name}${capacity}`;
}

export function payableDirectionMeta(direction, balance = 0) {
  const key = String(direction || '').toUpperCase();
  if (key === 'PAYABLE' || (key !== 'RECEIVABLE' && key !== 'SETTLED' && Number(balance) > 0)) {
    return { label: 'Payable', bg: '#FEF2F2', text: '#B91C1C', border: '#FECACA' };
  }
  if (key === 'RECEIVABLE' || Number(balance) < 0) {
    return { label: 'Receivable', bg: '#EFF6FF', text: '#1D4ED8', border: '#BFDBFE' };
  }
  return { label: 'Settled', bg: '#ECFDF5', text: '#047857', border: '#A7F3D0' };
}

export function apiErrorDetails(err, fallback = 'Something went wrong') {
  const response = err?.response;
  const data = response?.data;
  const status = response?.status;
  const requestId = data?.requestId || response?.headers?.['x-request-id'] || null;
  const code = data?.errorCode || data?.error?.code || null;
  let message = data?.error?.message || data?.message || err?.message || fallback;
  if (err?._isTimeout) message = 'The request timed out. Please retry.';
  else if (err?._isNetworkError) message = 'Network error — could not reach the server. Please retry.';
  if (status === 503 && !data?.message) {
    message = 'Service temporarily unavailable (HTTP 503). Please retry shortly.';
  }
  return {
    message,
    requestId,
    status: status || null,
    code: code || null,
    isServiceUnavailable: status === 503,
    retryable: !status || status >= 500 || status === 429,
  };
}

export function applicationTypeLabel(partnershipType) {
  const key = String(partnershipType || '').toLowerCase();
  if (key === 'vehicle_owner' || key === 'transport_owner' || key === 'driver_owner') return 'Vendor Owner';
  if (!key) return 'Vendor Owner';
  return key.replace(/_/g, ' ').toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase());
}

export function todayIsoDate(date = new Date()) {
  const d = date instanceof Date ? date : new Date(date);
  if (Number.isNaN(d.getTime())) return '';
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function formatOwnerTypeSummary(owner) {
  const type = String(owner?.owner_type || '').toUpperCase();
  if (type === 'DRIVER_OWNER') return 'Driver-Owner';
  if (type === 'INDIVIDUAL_OWNER') return 'Fleet Owner · Individual owner';
  if (type === 'TRANSPORT_COMPANY' || !type) return 'Fleet Owner · Transport company';
  return ownerTypeLabel(type);
}

export {
  formatDate,
  formatINR,
  formatMobile,
  formatPlate,
  tripPathOf,
};
