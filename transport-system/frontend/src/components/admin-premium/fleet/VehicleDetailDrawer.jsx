import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  CalendarDays,
  CheckCircle2,
  Copy,
  ExternalLink,
  Pencil,
  Phone,
  RefreshCw,
  Save,
  ShieldAlert,
  Truck,
  User,
  UserPlus,
  X,
} from 'lucide-react';
import { adminAPI } from '../../../services/api';
import { buildVehicleHirePath } from '../enquiries/hireHandoff';
import DocumentDots from './DocumentDots';
import TripPickerForHireModal from './TripPickerForHireModal';
import {
  copyText,
  documentFieldForKey,
  driverDisplayName,
  driverReadiness,
  formatDate,
  formatMobile,
  formatPlate,
  getErrorMessage,
  readinessMeta,
  tripPathOf,
  vehicleReadiness,
  vehicleSizeLabel,
  vehicleTypeLabel,
} from './fleetUtils';

const DOC_RENEW_FIELDS = {
  TAX: { label: 'Road Tax', expiryField: 'tax_expiry', numberField: 'tax_number' },
  INSURANCE: { label: 'Insurance', expiryField: 'insurance_expiry', numberField: 'insurance_number' },
  PUCC: { label: 'Pollution / PUCC', expiryField: 'pollution_expiry', numberField: 'pollution_certificate' },
  FITNESS: { label: 'Fitness', expiryField: 'fitness_expiry', numberField: 'fitness_number' },
  PERMIT: { label: 'Permit', expiryField: 'permit_expiry', numberField: 'permit_number' },
  NATIONAL_PERMIT: { label: 'National Permit', expiryField: 'national_permit_expiry', numberField: 'national_permit_number' },
};

function docStatusTone(status) {
  const key = String(status || '').toUpperCase();
  if (key === 'EXPIRED') return { bg: '#FEF2F2', border: '#FECACA', text: '#B91C1C', dot: '#EF4444', label: 'Expired' };
  if (key === 'EXPIRING_SOON') return { bg: '#FEF3C7', border: '#FDE68A', text: '#92400E', dot: '#F59E0B', label: 'Expiring soon' };
  if (key === 'VALID') return { bg: '#ECFDF5', border: '#A7F3D0', text: '#047857', dot: '#10B981', label: 'Valid' };
  return { bg: '#F8FAFC', border: '#E2E8F0', text: '#64748B', dot: '#94A3B8', label: 'Not recorded' };
}

function toDateInput(value) {
  if (!value) return '';
  const text = String(value);
  const m = /^(\d{4}-\d{2}-\d{2})/.exec(text);
  if (m) return m[1];
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  return d.toISOString().slice(0, 10);
}

export default function VehicleDetailDrawer({
  isOpen,
  vehicleId,
  onClose,
  onChanged,
}) {
  const open = Boolean(isOpen && vehicleId);
  const [detail, setDetail] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [actionError, setActionError] = useState('');
  const [savingKey, setSavingKey] = useState(null);
  const [editingSize, setEditingSize] = useState(false);
  const [sizeForm, setSizeForm] = useState({ capacity_kg: '', body_type: '' });
  const [mobileEdit, setMobileEdit] = useState(null);
  const [docDates, setDocDates] = useState({});
  const [selectedDriverId, setSelectedDriverId] = useState('');
  const [showTripPicker, setShowTripPicker] = useState(false);
  const requestRef = useRef(0);

  const fetchDetail = useCallback(async (opts = {}) => {
    if (!vehicleId) return;
    const reqId = ++requestRef.current;
    if (!opts.silent) setLoading(true);
    setError('');
    try {
      const res = await adminAPI.getVehicle(vehicleId);
      if (reqId !== requestRef.current) return;
      const payload = res?.data;
      if (!payload?.success || !payload?.data) {
        throw new Error(payload?.message || 'Vehicle not found');
      }
      const next = payload.data;
      setDetail(next);
      setSizeForm({
        capacity_kg: next.capacity_kg != null ? String(next.capacity_kg) : '',
        body_type: next.body_type || '',
      });
      const dates = {};
      for (const key of Object.keys(DOC_RENEW_FIELDS)) {
        dates[key] = toDateInput(next[DOC_RENEW_FIELDS[key].expiryField]);
      }
      setDocDates(dates);
      setSelectedDriverId('');
    } catch (err) {
      if (reqId !== requestRef.current) return;
      setError(getErrorMessage(err, 'Could not load vehicle details'));
    } finally {
      if (reqId === requestRef.current) setLoading(false);
    }
  }, [vehicleId]);

  useEffect(() => {
    if (!open) {
      setDetail(null);
      setError('');
      setNotice('');
      setActionError('');
      setEditingSize(false);
      setMobileEdit(null);
      setShowTripPicker(false);
      return;
    }
    fetchDetail();
  }, [open, fetchDetail]);

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (event) => {
      if (event.key === 'Escape' && !showTripPicker) onClose?.();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, onClose, showTripPicker]);

  const readiness = useMemo(() => {
    if (!detail) return null;
    return detail.readiness?.state ? detail.readiness : vehicleReadiness(detail);
  }, [detail]);

  const meta = readinessMeta(readiness?.state, 'vehicle');
  const driver = detail?.driver_id
    ? {
      driver_id: detail.driver_id,
      driver_name: detail.driver_name,
      driver_code: detail.driver_code,
      mobile: detail.driver_mobile || detail.driver_phone,
      license_number: detail.driver_license_number,
      license_expiry: detail.driver_license_expiry,
      license_class: detail.driver_license_class,
      status: detail.driver_status,
      owner_id: detail.driver_owner_id,
      transport_owner_id: detail.driver_owner_id,
    }
    : null;

  const suggestedDrivers = Array.isArray(detail?.suggested_drivers)
    ? detail.suggested_drivers
    : [];

  const hireDocs = Array.isArray(detail?.hire_documents)
    ? detail.hire_documents
    : (Array.isArray(readiness?.documents) ? readiness.documents : []);

  const ownerMobile = detail?.owner_mobile || detail?.owner_phone || '';
  const ownerName = detail?.owner_name || detail?.owner?.owner_name || '';
  const ownerCompany = detail?.owner_company_name || detail?.owner?.company_name || '';
  const vendorLabel = [ownerCompany, ownerName].filter(Boolean).filter((v, i, a) => a.indexOf(v) === i).join(' · ');

  const runAction = async (key, fn, successMessage) => {
    setActionError('');
    setNotice('');
    setSavingKey(key);
    try {
      const res = await fn();
      if (res?.data?.success === false) {
        throw new Error(res.data.message || 'Request failed');
      }
      setNotice(successMessage || 'Saved');
      await fetchDetail({ silent: true });
      onChanged?.();
    } catch (err) {
      setActionError(getErrorMessage(err, 'Request failed'));
    } finally {
      setSavingKey(null);
    }
  };

  const saveSize = async () => {
    const raw = String(sizeForm.capacity_kg || '').trim();
    const payload = {
      body_type: sizeForm.body_type.trim() || null,
    };
    if (raw !== '') {
      const n = Number(raw);
      if (!Number.isFinite(n) || n < 0) {
        setActionError('Capacity must be a non-negative number');
        return;
      }
      payload.capacity_kg = n;
    }
    await runAction('size', () => adminAPI.updateVehicle(vehicleId, payload), 'Vehicle size updated');
    setEditingSize(false);
  };

  const saveOwnerMobile = async () => {
    const mobile = String(mobileEdit || '').replace(/\D/g, '');
    if (!/^[6-9]\d{9}$/.test(mobile)) {
      setActionError('Enter a valid 10-digit mobile number');
      return;
    }
    if (!detail?.owner_id) {
      setActionError('This vehicle has no linked owner to update.');
      return;
    }
    await runAction('mobile', () => adminAPI.updateVehicleOwner(detail.owner_id, { mobile }), 'Owner mobile updated');
    setMobileEdit(null);
  };

  const saveDocument = async (doc) => {
    const cfg = DOC_RENEW_FIELDS[doc.key];
    if (!cfg) return;
    const value = String(docDates[doc.key] || '').trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
      setActionError(`Enter a valid expiry date for ${doc.label}`);
      return;
    }
    await runAction(`doc-${doc.key}`, () => adminAPI.updateVehicle(vehicleId, { [cfg.expiryField]: value }), `${doc.label} updated`);
  };

  const assignDriver = async (driverId) => {
    if (!driverId) return;
    await runAction('assign-driver', () => adminAPI.assignDriverToVehicle(vehicleId, Number(driverId)), 'Driver paired with vehicle');
  };

  const unassignDriver = async () => {
    await runAction('unassign-driver', () => adminAPI.removeDriverFromVehicle(vehicleId), 'Driver unassigned');
  };

  if (!open) return null;

  const activeTrip = detail?.active_trip || readiness?.active_trip || null;
  const recentTrips = Array.isArray(detail?.recent_trips) ? detail.recent_trips : [];
  const missingFields = Array.isArray(readiness?.missing_fields) ? readiness.missing_fields : [];
  const missingSize = missingFields.some((f) => f.key === 'capacity_kg') || !(Number(detail?.capacity_kg) > 0);
  const missingMobile = missingFields.some((f) => f.key === 'owner_mobile') || !formatMobile(ownerMobile);

  return (
    <>
      <div className="fixed inset-0 z-[80] flex justify-end" role="presentation">
        <button
          type="button"
          className="absolute inset-0 h-full w-full cursor-default bg-[#0B1E3B]/45 backdrop-blur-[1px]"
          onClick={onClose}
          aria-label="Close vehicle details"
        />
        <aside
          role="dialog"
          aria-modal="true"
          aria-labelledby="vehicle-drawer-title"
          className="relative flex h-full w-full flex-col overflow-hidden bg-white shadow-[-24px_0_60px_-20px_rgba(11,30,59,0.45)] sm:max-w-[560px]"
        >
          {/* Header */}
          <div className="flex items-start justify-between gap-3 border-b border-[#E2E8F0] bg-gradient-to-r from-[#0B1E3B] to-[#14325B] px-4 py-4 text-white sm:px-5">
            <div className="min-w-0">
              <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#93C5FD]">Vehicle inspector</p>
              <div className="mt-1 flex flex-wrap items-center gap-2">
                <h2 id="vehicle-drawer-title" className="font-mono text-[19px] font-bold tracking-[0.02em] text-white">
                  {detail ? formatPlate(detail.vehicle_number) : `Vehicle #${vehicleId}`}
                </h2>
                {readiness ? (
                  <span
                    className="inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold"
                    style={{ backgroundColor: meta.bg, borderColor: meta.border, color: meta.text }}
                  >
                    <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: meta.dot }} />
                    {readiness.state_label || meta.label}
                  </span>
                ) : null}
              </div>
              {detail ? (
                <p className="mt-1 truncate text-[12px] text-slate-300">
                  {[vehicleTypeLabel(detail.vehicle_type), vehicleSizeLabel(detail)].filter(Boolean).join(' · ') || 'Vehicle specifications not set'}
                </p>
              ) : null}
            </div>
            <button
              type="button"
              onClick={onClose}
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-300 transition-colors hover:bg-white/10 hover:text-white"
              aria-label="Close"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* Body */}
          <div className="flex-1 overflow-y-auto bg-[#F8FAFC] px-4 py-4 sm:px-5">
            {loading ? (
              <div className="space-y-3">
                {[0, 1, 2, 3].map((i) => (
                  <div key={i} className="rounded-2xl border border-[#E2E8F0] bg-white p-4">
                    <div className="h-4 w-36 animate-pulse rounded bg-slate-100" />
                    <div className="mt-3 h-3 w-2/3 animate-pulse rounded bg-slate-100" />
                    <div className="mt-2 h-3 w-1/2 animate-pulse rounded bg-slate-100" />
                  </div>
                ))}
              </div>
            ) : error ? (
              <div className="flex flex-col items-center gap-3 rounded-2xl border border-[#FECACA] bg-[#FEF2F2] px-4 py-8 text-center">
                <AlertTriangle className="h-6 w-6 text-[#B91C1C]" />
                <p className="text-[13px] font-medium text-[#B91C1C]">{error}</p>
                <button
                  type="button"
                  onClick={() => fetchDetail()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#FCA5A5] bg-white px-3 py-1.5 text-[12px] font-semibold text-[#B91C1C]"
                >
                  <RefreshCw className="h-3.5 w-3.5" /> Retry
                </button>
              </div>
            ) : detail ? (
              <div className="space-y-3.5">
                {notice ? (
                  <div className="flex items-start gap-2 rounded-xl border border-[#A7F3D0] bg-[#ECFDF5] px-3 py-2.5 text-[12px] font-medium text-[#065F46]">
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                    <span>{notice}</span>
                  </div>
                ) : null}
                {actionError ? (
                  <div className="flex items-start gap-2 rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-3 py-2.5 text-[12px] font-medium text-[#991B1B]">
                    <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
                    <span className="flex-1">{actionError}</span>
                    <button type="button" onClick={() => setActionError('')} aria-label="Dismiss">
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ) : null}

                {/* Missing-field nudges */}
                {missingSize || missingMobile ? (
                  <div className="flex flex-wrap gap-2">
                    {missingSize ? (
                      <button
                        type="button"
                        onClick={() => setEditingSize(true)}
                        className="inline-flex items-center gap-1.5 rounded-full border border-[#FDE68A] bg-[#FEF3C7] px-3 py-1.5 text-[11.5px] font-bold text-[#92400E] hover:bg-[#FDE68A]"
                      >
                        <AlertTriangle className="h-3.5 w-3.5" /> Add size
                      </button>
                    ) : null}
                    {missingMobile ? (
                      <button
                        type="button"
                        onClick={() => setMobileEdit('')}
                        className="inline-flex items-center gap-1.5 rounded-full border border-[#FDE68A] bg-[#FEF3C7] px-3 py-1.5 text-[11.5px] font-bold text-[#92400E] hover:bg-[#FDE68A]"
                      >
                        <AlertTriangle className="h-3.5 w-3.5" /> Add mobile
                      </button>
                    ) : null}
                  </div>
                ) : null}

                {/* Readiness reasons / warnings */}
                {Array.isArray(readiness?.readiness_reasons) && readiness.readiness_reasons.length > 0 ? (
                  <div className="rounded-2xl border border-[#E2E8F0] bg-white p-4">
                    <p className="text-[10.5px] font-bold uppercase tracking-[0.08em] text-[#64748B]">Readiness checks</p>
                    <ul className="mt-2 space-y-1.5">
                      {readiness.readiness_reasons.map((reason, idx) => {
                        const tone = reason.tone === 'red'
                          ? 'text-[#B91C1C]'
                          : reason.tone === 'amber'
                            ? 'text-[#92400E]'
                            : reason.tone === 'blue'
                              ? 'text-[#1D4ED8]'
                              : 'text-[#475569]';
                        return (
                          <li key={`${reason.code}-${idx}`} className={`flex items-start gap-1.5 text-[12px] font-medium ${tone}`}>
                            <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-current" />
                            <span>{reason.label}</span>
                            {reason.tone === 'blue' && reason.trip_id ? (
                              <Link
                                to={`/admin/trips/${reason.trip_id}`}
                                className="inline-flex items-center gap-0.5 text-[11px] font-semibold underline underline-offset-2"
                              >
                                View trip <ExternalLink className="h-2.5 w-2.5" />
                              </Link>
                            ) : null}
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                ) : null}

                {/* Hire auto-fill preview */}
                <section className="rounded-2xl border border-[#E2E8F0] bg-white p-4">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <h3 className="text-[12.5px] font-bold text-[#0F172A]">Vehicle Hire auto-fill preview</h3>
                      <p className="mt-0.5 text-[11px] text-[#64748B]">These values populate the hire form when selected.</p>
                    </div>
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#EFF6FF] text-[#2563EB]">
                      <Truck className="h-4 w-4" />
                    </span>
                  </div>
                  <dl className="mt-3 grid grid-cols-2 gap-x-3 gap-y-2.5">
                    <PreviewField label="Vehicle" value={formatPlate(detail.vehicle_number)} mono />
                    <PreviewField label="Vehicle type" value={vehicleTypeLabel(detail.vehicle_type)} />
                    <PreviewField
                      label="Vehicle size"
                      value={vehicleSizeLabel(detail)}
                      action={!editingSize && !missingSize ? (
                        <button
                          type="button"
                          onClick={() => setEditingSize(true)}
                          className="text-[#64748B] hover:text-[#2563EB]"
                          aria-label="Edit vehicle size"
                        >
                          <Pencil className="h-3 w-3" />
                        </button>
                      ) : null}
                    />
                    <PreviewField label="Vehicle vendor" value={vendorLabel} />
                    <PreviewField
                      label="Vendor mobile"
                      value={formatMobile(ownerMobile)}
                      action={!mobileEdit && !missingMobile && detail.owner_id ? (
                        <button
                          type="button"
                          onClick={() => setMobileEdit(ownerMobile)}
                          className="text-[#64748B] hover:text-[#2563EB]"
                          aria-label="Edit vendor mobile"
                        >
                          <Pencil className="h-3 w-3" />
                        </button>
                      ) : null}
                    />
                    <PreviewField label="Driver" value={driver ? (driver.driver_name || driverDisplayName(driver)) : ''} />
                    <PreviewField label="Driver mobile" value={driver ? formatMobile(driver.mobile) : ''} />
                  </dl>

                  {editingSize ? (
                    <div className="mt-3 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3">
                      <p className="text-[11px] font-bold uppercase tracking-[0.06em] text-[#64748B]">Edit size</p>
                      <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
                        <label className="block">
                          <span className="text-[10.5px] font-semibold text-[#475569]">Capacity (kg)</span>
                          <input
                            type="number"
                            min="0"
                            value={sizeForm.capacity_kg}
                            onChange={(e) => setSizeForm((p) => ({ ...p, capacity_kg: e.target.value }))}
                            placeholder="e.g. 3000"
                            className="mt-1 h-9 w-full rounded-lg border border-[#CBD5E1] bg-white px-2.5 text-[12.5px] tabular-nums focus:border-[#2563EB] focus:outline-none focus:ring-4 focus:ring-[#2563EB]/10"
                          />
                        </label>
                        <label className="block">
                          <span className="text-[10.5px] font-semibold text-[#475569]">Body type</span>
                          <input
                            type="text"
                            value={sizeForm.body_type}
                            onChange={(e) => setSizeForm((p) => ({ ...p, body_type: e.target.value }))}
                            placeholder="e.g. Open body"
                            className="mt-1 h-9 w-full rounded-lg border border-[#CBD5E1] bg-white px-2.5 text-[12.5px] focus:border-[#2563EB] focus:outline-none focus:ring-4 focus:ring-[#2563EB]/10"
                          />
                        </label>
                      </div>
                      <div className="mt-2.5 flex items-center gap-2">
                        <button
                          type="button"
                          disabled={savingKey === 'size'}
                          onClick={saveSize}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B1E3B] px-3 py-1.5 text-[11.5px] font-bold text-white hover:bg-[#14325B] disabled:opacity-50"
                        >
                          <Save className="h-3.5 w-3.5" /> {savingKey === 'size' ? 'Saving…' : 'Save size'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingSize(false)}
                          className="rounded-lg border border-[#CBD5E1] bg-white px-3 py-1.5 text-[11.5px] font-semibold text-[#334155] hover:bg-slate-50"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  ) : null}

                  {mobileEdit !== null ? (
                    <div className="mt-3 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3">
                      <p className="text-[11px] font-bold uppercase tracking-[0.06em] text-[#64748B]">Edit vendor mobile</p>
                      <div className="mt-2 flex flex-col gap-2 sm:flex-row sm:items-center">
                        <input
                          type="tel"
                          inputMode="numeric"
                          value={mobileEdit}
                          onChange={(e) => setMobileEdit(e.target.value.replace(/\D/g, '').slice(0, 10))}
                          placeholder="10-digit mobile"
                          className="h-9 min-w-0 flex-1 rounded-lg border border-[#CBD5E1] bg-white px-2.5 text-[12.5px] tabular-nums focus:border-[#2563EB] focus:outline-none focus:ring-4 focus:ring-[#2563EB]/10"
                        />
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            disabled={savingKey === 'mobile'}
                            onClick={saveOwnerMobile}
                            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#0B1E3B] px-3 text-[11.5px] font-bold text-white hover:bg-[#14325B] disabled:opacity-50"
                          >
                            <Save className="h-3.5 w-3.5" /> {savingKey === 'mobile' ? 'Saving…' : 'Save'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setMobileEdit(null)}
                            className="h-9 rounded-lg border border-[#CBD5E1] bg-white px-3 text-[11.5px] font-semibold text-[#334155] hover:bg-slate-50"
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    </div>
                  ) : null}
                </section>

                {/* Owner & assigned driver */}
                <section className="rounded-2xl border border-[#E2E8F0] bg-white p-4">
                  <p className="text-[10.5px] font-bold uppercase tracking-[0.08em] text-[#64748B]">Transport owner</p>
                  <div className="mt-2 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                    <div className="min-w-0">
                      <p className="truncate text-[13px] font-bold text-[#0F172A]">{vendorLabel || 'Owner not linked'}</p>
                      <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11.5px] text-[#64748B]">
                        {ownerMobile ? (
                          <span className="inline-flex items-center gap-1 tabular-nums">
                            <Phone className="h-3 w-3" />
                            {formatMobile(ownerMobile)}
                            <button
                              type="button"
                              onClick={() => copyText(ownerMobile)}
                              className="rounded p-0.5 hover:bg-slate-100 hover:text-[#0F172A]"
                              aria-label="Copy owner mobile"
                              title="Copy mobile"
                            >
                              <Copy className="h-3 w-3" />
                            </button>
                            <a href={`tel:${ownerMobile}`} className="rounded p-0.5 hover:bg-slate-100 hover:text-[#0F172A]" aria-label="Call owner" title="Call">
                              <ExternalLink className="h-3 w-3" />
                            </a>
                          </span>
                        ) : (
                          <span className="font-semibold text-[#92400E]">Mobile missing</span>
                        )}
                        {detail.owner_type ? <span className="capitalize">{String(detail.owner_type).replace('_', ' ')}</span> : null}
                        {[detail.owner_city, detail.owner_state].filter(Boolean).length ? (
                          <span>{[detail.owner_city, detail.owner_state].filter(Boolean).join(', ')}</span>
                        ) : null}
                      </p>
                    </div>
                    {detail.owner_id ? (
                      <Link
                        to={`/admin/vehicle-owners/${detail.owner_id}`}
                        className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 py-1.5 text-[11.5px] font-semibold text-[#334155] hover:border-[#CBD5E1] hover:text-[#0F172A]"
                      >
                        Owner profile <ArrowRight className="h-3 w-3" />
                      </Link>
                    ) : null}
                  </div>

                  <div className="mt-4 border-t border-[#F1F5F9] pt-3.5">
                    <p className="text-[10.5px] font-bold uppercase tracking-[0.08em] text-[#64748B]">Assigned driver</p>
                    {driver ? (
                      <div className="mt-2 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3">
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="text-[13px] font-bold text-[#0F172A]">
                              {driver.driver_name || driverDisplayName(driver) || '—'}
                              {driver.driver_code ? <span className="ml-1.5 font-mono text-[11px] font-semibold text-[#64748B]">{driver.driver_code}</span> : null}
                            </p>
                            <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11.5px] text-[#64748B]">
                              {driver.mobile ? (
                                <span className="inline-flex items-center gap-1 tabular-nums">
                                  <Phone className="h-3 w-3" />
                                  {formatMobile(driver.mobile)}
                                  <button
                                    type="button"
                                    onClick={() => copyText(driver.mobile)}
                                    className="rounded p-0.5 hover:bg-white hover:text-[#0F172A]"
                                    aria-label="Copy driver mobile"
                                  >
                                    <Copy className="h-3 w-3" />
                                  </button>
                                  <a href={`tel:${driver.mobile}`} className="rounded p-0.5 hover:bg-white hover:text-[#0F172A]" aria-label="Call driver">
                                    <ExternalLink className="h-3 w-3" />
                                  </a>
                                </span>
                              ) : (
                                <span className="font-semibold text-[#92400E]">Mobile missing</span>
                              )}
                              {driver.license_number ? <span>DL {driver.license_number}</span> : <span className="font-semibold text-[#92400E]">DL not recorded</span>}
                            </p>
                            {driver.license_expiry ? (
                              <p className="mt-1 inline-flex items-center gap-1 text-[11px] text-[#64748B]">
                                <CalendarDays className="h-3 w-3" />
                                DL expires {formatDate(driver.license_expiry)}
                              </p>
                            ) : null}
                          </div>
                          <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                            <button
                              type="button"
                              disabled={savingKey === 'unassign-driver'}
                              onClick={unassignDriver}
                              className="rounded-lg border border-[#FECACA] bg-white px-2.5 py-1.5 text-[11px] font-semibold text-[#B91C1C] hover:bg-[#FEF2F2] disabled:opacity-50"
                            >
                              {savingKey === 'unassign-driver' ? 'Unassigning…' : 'Unassign'}
                            </button>
                          </div>
                        </div>
                        {suggestedDrivers.length > 0 ? (
                          <div className="mt-3 border-t border-[#E2E8F0] pt-2.5">
                            <p className="text-[10px] font-bold uppercase tracking-[0.06em] text-[#64748B]">Swap with ranked free driver</p>
                            <div className="mt-1.5 flex flex-col gap-2 sm:flex-row sm:items-center">
                              <select
                                value={selectedDriverId}
                                onChange={(e) => setSelectedDriverId(e.target.value)}
                                disabled={Boolean(savingKey)}
                                className="h-9 min-w-0 flex-1 rounded-lg border border-[#CBD5E1] bg-white px-2.5 text-[12px] text-[#0F172A] focus:border-[#2563EB] focus:outline-none"
                              >
                                <option value="">Choose a same-owner driver…</option>
                                {suggestedDrivers.filter((s) => s._pair_match?.same_owner !== false).map((s) => (
                                  <option key={s.driver_id} value={String(s.driver_id)}>
                                    {s.driver_name || driverDisplayName(s)} · {formatMobile(s.mobile)}{s._pair_match?.same_owner ? ' · Same owner' : ' · Cross-owner'}
                                  </option>
                                ))}
                              </select>
                              <button
                                type="button"
                                disabled={!selectedDriverId || Boolean(savingKey)}
                                onClick={() => assignDriver(selectedDriverId)}
                                className="inline-flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-lg bg-[#0B1E3B] px-3 text-[11.5px] font-bold text-white hover:bg-[#14325B] disabled:opacity-40"
                              >
                                {savingKey === 'assign-driver' ? 'Swapping…' : 'Swap driver'}
                              </button>
                            </div>
                          </div>
                        ) : null}
                      </div>
                    ) : (
                      <div className="mt-2 rounded-xl border border-[#FDE68A] bg-[#FFFBEB] p-3">
                        <p className="flex items-center gap-1.5 text-[12px] font-semibold text-[#92400E]">
                          <AlertTriangle className="h-3.5 w-3.5" /> No driver paired — vehicle cannot be hired.
                        </p>
                        {suggestedDrivers.length > 0 ? (
                          <>
                            <p className="mt-1.5 text-[11px] text-[#92400E]">
                              Recommended same-owner free drivers appear first.
                            </p>
                            <div className="mt-2 flex flex-col gap-2 sm:flex-row sm:items-center">
                              <select
                                value={selectedDriverId || String(suggestedDrivers.find((s) => s._pair_match?.same_owner)?.driver_id || '')}
                                onChange={(e) => setSelectedDriverId(e.target.value)}
                                disabled={Boolean(savingKey)}
                                className="h-9 min-w-0 flex-1 rounded-lg border border-[#FDE68A] bg-white px-2.5 text-[12px] text-[#0F172A] focus:border-[#2563EB] focus:outline-none"
                              >
                                {suggestedDrivers.map((s) => (
                                  <option key={s.driver_id} value={String(s.driver_id)} disabled={s._pair_match && s._pair_match.same_owner === false}>
                                    {s.driver_name || driverDisplayName(s)} · {formatMobile(s.mobile)}{s._pair_match?.same_owner ? ' · Same owner' : ' · Cross-owner (not allowed)'}
                                  </option>
                                ))}
                              </select>
                              <button
                                type="button"
                                disabled={Boolean(savingKey)}
                                onClick={() => {
                                  const fallback = suggestedDrivers.find((s) => s._pair_match?.same_owner)?.driver_id || suggestedDrivers[0]?.driver_id;
                                  assignDriver(selectedDriverId || fallback);
                                }}
                                className="inline-flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-lg bg-[#D97706] px-3 text-[11.5px] font-bold text-white hover:bg-[#B45309] disabled:opacity-50"
                              >
                                <UserPlus className="h-3.5 w-3.5" /> {savingKey === 'assign-driver' ? 'Pairing…' : 'Assign driver'}
                              </button>
                            </div>
                          </>
                        ) : (
                          <p className="mt-1.5 text-[11px] text-[#92400E]">
                            No free driver is available right now. Use Quick Pair once a driver is free.
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                </section>

                {/* Documents */}
                <section className="rounded-2xl border border-[#E2E8F0] bg-white p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-[12.5px] font-bold text-[#0F172A]">Document compliance</h3>
                    <DocumentDots
                      documents={detail?.document_matrix || readiness?.document_matrix}
                      vehicle={detail}
                      readiness={readiness}
                    />
                  </div>
                  <div className="mt-3 space-y-2">
                    {hireDocs.length === 0 ? (
                      <p className="text-[11.5px] text-[#64748B]">No document records available.</p>
                    ) : hireDocs.map((doc) => {
                      const cfg = DOC_RENEW_FIELDS[doc.key];
                      const tone = docStatusTone(doc.status);
                      const fieldName = cfg?.expiryField || documentFieldForKey(doc.key);
                      const currentDate = toDateInput(doc.expiry_date || detail?.[fieldName]);
                      return (
                        <div key={doc.key} className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="min-w-0">
                              <p className="flex items-center gap-2 text-[12px] font-bold text-[#0F172A]">
                                {cfg?.label || doc.label}
                                <span
                                  className="inline-flex items-center gap-1 rounded-full border px-1.5 py-0.5 text-[9px] font-bold"
                                  style={{ backgroundColor: tone.bg, borderColor: tone.border, color: tone.text }}
                                >
                                  <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: tone.dot }} />
                                  {tone.label}
                                </span>
                              </p>
                              <p className="mt-1 text-[11px] text-[#64748B] tabular-nums">
                                {doc.document_number ? `No. ${doc.document_number}` : 'Number not recorded'}
                                {' · '}
                                {doc.expiry_date || detail?.[fieldName] ? `Expires ${formatDate(doc.expiry_date || detail?.[fieldName])}` : 'Expiry not recorded'}
                              </p>
                            </div>
                          </div>
                          <div className="mt-2 flex flex-col gap-2 sm:flex-row sm:items-center">
                            <input
                              type="date"
                              value={docDates[doc.key] ?? currentDate}
                              onChange={(e) => setDocDates((prev) => ({ ...prev, [doc.key]: e.target.value }))}
                              disabled={Boolean(savingKey)}
                              aria-label={`${cfg?.label || doc.label} expiry date`}
                              className="h-9 min-w-0 flex-1 rounded-lg border border-[#CBD5E1] bg-white px-2.5 text-[12px] tabular-nums focus:border-[#2563EB] focus:outline-none focus:ring-4 focus:ring-[#2563EB]/10"
                            />
                            <button
                              type="button"
                              disabled={Boolean(savingKey)}
                              onClick={() => saveDocument(doc)}
                              className="inline-flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-lg border border-[#CBD5E1] bg-white px-3 text-[11.5px] font-bold text-[#0F172A] hover:border-[#2563EB] hover:text-[#2563EB] disabled:opacity-50"
                            >
                              <RefreshCw className={`h-3 w-3 ${savingKey === `doc-${doc.key}` ? 'animate-spin' : ''}`} />
                              {savingKey === `doc-${doc.key}` ? 'Renewing…' : 'Renew'}
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </section>

                {/* Active / recent trips */}
                <section className="rounded-2xl border border-[#E2E8F0] bg-white p-4">
                  <h3 className="text-[12.5px] font-bold text-[#0F172A]">Trips</h3>
                  {activeTrip ? (
                    <div className="mt-2 rounded-xl border border-[#BFDBFE] bg-[#EFF6FF] p-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="min-w-0">
                          <p className="font-mono text-[12px] font-bold text-[#1D4ED8]">
                            {activeTrip.trip_number || `Trip #${activeTrip.trip_id}`}
                          </p>
                          <p className="mt-0.5 text-[11px] text-[#1E40AF]">
                            Active trip · {activeTrip.status || 'IN_PROGRESS'}
                            {activeTrip.driver?.driver_name ? ` · ${activeTrip.driver.driver_name}` : ''}
                          </p>
                        </div>
                        <div className="flex items-center gap-1.5">
                          {tripPathOf(activeTrip) ? (
                            <Link
                              to={tripPathOf(activeTrip)}
                              className="inline-flex items-center gap-1 rounded-lg border border-[#BFDBFE] bg-white px-2.5 py-1.5 text-[11px] font-semibold text-[#1D4ED8] hover:bg-[#EFF6FF]"
                            >
                              Trip details <ExternalLink className="h-3 w-3" />
                            </Link>
                          ) : null}
                          {buildVehicleHirePath(activeTrip.trip_id, { vehicleId: detail.vehicle_id }) ? (
                            <Link
                              to={buildVehicleHirePath(activeTrip.trip_id, { vehicleId: detail.vehicle_id })}
                              className="inline-flex items-center gap-1 rounded-lg bg-[#0B1E3B] px-2.5 py-1.5 text-[11px] font-bold text-white hover:bg-[#14325B]"
                            >
                              Open hire <ArrowRight className="h-3 w-3" />
                            </Link>
                          ) : null}
                        </div>
                      </div>
                    </div>
                  ) : null}
                  {recentTrips.length === 0 && !activeTrip ? (
                    <p className="mt-2 text-[11.5px] text-[#64748B]">No trips recorded for this vehicle yet.</p>
                  ) : recentTrips.length > 0 ? (
                    <ul className="mt-2 divide-y divide-[#F1F5F9] rounded-xl border border-[#E2E8F0]">
                      {recentTrips.filter((t) => !activeTrip || t.trip_id !== activeTrip.trip_id).slice(0, 6).map((trip) => (
                        <li key={trip.trip_id} className="flex items-center justify-between gap-2 px-3 py-2">
                          <div className="min-w-0">
                            <p className="font-mono text-[11.5px] font-bold text-[#0F172A]">
                              {trip.trip_number || `Trip #${trip.trip_id}`}
                            </p>
                            <p className="truncate text-[10.5px] text-[#64748B]">
                              {[trip.status, trip.trip_date ? formatDate(trip.trip_date) : null, trip.driver?.driver_name].filter(Boolean).join(' · ') || '—'}
                            </p>
                          </div>
                          {tripPathOf(trip) ? (
                            <Link
                              to={tripPathOf(trip)}
                              className="inline-flex shrink-0 items-center gap-1 text-[11px] font-semibold text-[#2563EB] hover:underline"
                            >
                              Open <ExternalLink className="h-3 w-3" />
                            </Link>
                          ) : null}
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </section>
              </div>
            ) : null}
          </div>

          {/* Footer */}
          <div className="border-t border-[#E2E8F0] bg-white px-4 py-3 sm:px-5">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-[11px] text-[#64748B]">
                {detail ? `Vehicle #${detail.vehicle_id}` : ''}
              </p>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="h-9 rounded-[10px] border border-[#CBD5E1] bg-white px-3.5 text-[12px] font-semibold text-[#334155] hover:bg-slate-50"
                >
                  Close
                </button>
                <button
                  type="button"
                  disabled={!detail}
                  onClick={() => setShowTripPicker(true)}
                  className="inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-[10px] bg-[#0B1E3B] px-3.5 text-[12px] font-bold text-white transition-colors hover:bg-[#14325B] disabled:opacity-50 sm:flex-none"
                >
                  Use in Vehicle Hire <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          </div>
        </aside>
      </div>

      <TripPickerForHireModal
        isOpen={showTripPicker}
        onClose={() => setShowTripPicker(false)}
        vehicleId={detail?.vehicle_id}
        vehicleLabel={detail?.vehicle_number}
        driverId={detail?.driver_id || undefined}
        driverLabel={detail?.driver_name || undefined}
      />
    </>
  );
}

function PreviewField({ label, value, mono = false, action = null }) {
  const missing = !value;
  return (
    <div className="min-w-0">
      <dt className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-[0.06em] text-[#94A3B8]">
        {label}
        {action}
      </dt>
      <dd
        className={`mt-0.5 flex items-center gap-1 text-[12px] ${
          missing
            ? 'font-semibold text-[#92400E]'
            : 'font-semibold text-[#0F172A]'
        } ${mono ? 'font-mono tracking-[0.02em]' : ''}`}
      >
        {missing ? (
          <span className="inline-flex items-center gap-1 rounded-md border border-[#FDE68A] bg-[#FEF3C7] px-1.5 py-0.5 text-[10px] font-bold text-[#92400E]">
            Missing
          </span>
        ) : value}
      </dd>
    </div>
  );
}

export { VehicleDetailDrawer };
