/**
 * transitConstants.js
 * Shared option lists for the Transit workspace modals and cards.
 * These mirror the backend's accepted enum values exactly.
 */

export const INCIDENT_TYPES = [
  { value: 'VEHICLE_MISSING', label: 'Vehicle Missing' },
  { value: 'DRIVER_UNREACHABLE', label: 'Driver Unreachable' },
  { value: 'ACCIDENT', label: 'Accident' },
  { value: 'BREAKDOWN', label: 'Breakdown' },
  { value: 'THEFT', label: 'Theft' },
  { value: 'DELIVERY_PROBLEM', label: 'Delivery Problem' },
  { value: 'OTHER', label: 'Other' },
];

export const CHANGE_REASONS = [
  { value: 'BREAKDOWN', label: 'Breakdown' },
  { value: 'TRANSSHIPMENT', label: 'Transshipment' },
  { value: 'ACCIDENT', label: 'Accident' },
  { value: 'OTHER', label: 'Other' },
];

export const RESOLUTIONS = [
  { value: 'CONTINUED_SAME_VEHICLE', label: 'Continue With Same Vehicle' },
  { value: 'WAITING_REPAIR', label: 'Wait for Repair' },
  { value: 'VEHICLE_CHANGED', label: 'Change Vehicle' },
  { value: 'RESOLVED', label: 'Resolved — no further action' },
];

export function incidentTypeLabel(value) {
  const raw = String(value || '');
  return INCIDENT_TYPES.find((item) => item.value === raw)?.label
    || raw.replace(/_/g, ' ').toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase());
}

export function changeReasonLabel(value) {
  const raw = String(value || '');
  return CHANGE_REASONS.find((item) => item.value === raw)?.label
    || raw.replace(/_/g, ' ').toLowerCase();
}

/** An incident resolution is still open until a decision closes it. */
export function isIncidentOngoing(incident) {
  return String(incident?.resolution || 'ONGOING').toUpperCase() === 'ONGOING';
}
