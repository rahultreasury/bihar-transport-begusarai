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
  X,
} from 'lucide-react';
import { adminAPI } from '../../../services/api';
import { buildVehicleHirePath } from '../enquiries/hireHandoff';
import TripPickerForHireModal from './TripPickerForHireModal';
import {
  copyText,
  driverDisplayName,
  driverReadiness,
  formatDate,
  formatMobile,
  formatPlate,
  getInitials,
  getErrorMessage,
  readinessMeta,
  tripPathOf,
  vehicleSizeLabel,
  vehicleTypeLabel,
} from './fleetUtils';

function toDateInput(value) {
  if (!value) return '';
  const m = /^(\d{4}-\d{2}-\d{2})/.exec(String(value));
  return m ? m[1] : '';
}

function dlTone(status) {
  const key = String(status || '').toUpperCase();
  if (key === 'EXPIRED') return { bg: '#FEF2F2', border: '#FECACA', text: '#B91C1C', dot: '#EF4444', label: 'Expired' };
  if (key === 'EXPIRING_SOON') return { bg: '#FEF3C7', border: '#FDE68A', text: '#92400E', dot: '#F59E0B', label: 'Expiring soon' };
  if (key === 'VALID') return { bg: '#ECFDF5', border: '#A7F3D0', text: '#047857', dot: '#10B981', label: 'Valid' };
  return { bg: '#FEF3C7', border: '#FDE68A', text: '#92400E', dot: '#F59E0B', label: 'Not recorded' };
}

export default function DriverDetailDrawer({
  isOpen,
  driverId,
  onClose,
  onChanged,
}) {
  const open = Boolean(isOpen && driverId);
  const [detail, setDetail] = useState(null);
  const [availableVehicles, setAvailableVehicles] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [actionError, setActionError] = useState('');
  const [savingKey, setSavingKey] = useState(null);
  const [mobileEdit, setMobileEdit] = useState(null);
  const [dlEdit, setDlEdit] = useState({ license_number: '', license_expiry: '', license_class: '' });
  const [editingDl, setEditingDl] = useState(false);
  const [selectedVehicleId, setSelectedVehicleId] = useState('');
  const [showTripPicker, setShowTripPicker] = useState(false);
  const requestRef = useRef(0);

  const fetchDetail = useCallback(async (opts = {}) => {
    if (!driverId) return;
    const reqId = ++requestRef.current;
    if (!opts.silent) setLoading(true);
    setError('');
    try {
      const res = await adminAPI.getDriver(driverId);
      if (reqId !== requestRef.current) return;
      const payload = res?.data;
      if (!payload?.success || !payload?.data) {
        throw new Error(payload?.message || 'Driver not found');
      }
      const next = payload.data;
      setDetail(next);
      setDlEdit({
        license_number: next.license_number || '',
        license_expiry: toDateInput(next.license_expiry),
        license_class: next.license_class || '',
      });
      setEditingDl(!next.license_number || !next.license_expiry);
      setSelectedVehicleId('');
      // Best-effort same-owner available vehicle list for swap/assign.
      try {
        const avail = await adminAPI.getAvailableVehicles(driverId);
        if (reqId === requestRef.current) {
          const list = avail?.data?.success && Array.isArray(avail.data.data) ? avail.data.data : [];
          setAvailableVehicles(list);
        }
      } catch {
        if (reqId === requestRef.current) setAvailableVehicles([]);
      }
    } catch (err) {
      if (reqId !== requestRef.current) return;
      setError(getErrorMessage(err, 'Could not load driver details'));
    } finally {
      if (reqId === requestRef.current) setLoading(false);
    }
  }, [driverId]);

  useEffect(() => {
    if (!open) {
      setDetail(null);
      setAvailableVehicles([]);
      setError('');
      setNotice('');
      setActionError('');
      setMobileEdit(null);
      setEditingDl(false);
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
    return detail.readiness?.state ? detail.readiness : driverReadiness(detail);
  }, [detail]);

  const meta = readinessMeta(readiness?.state, 'driver');
  const dl = readiness?.dl || detail?.dl || {};
  const dlStatus = String(dl.status || '').toUpperCase();
  const dlAlert = Boolean(readiness?.dl_alert ?? detail?.dl_alert);
  const tone = dlTone(dlStatus);
  const vehicle = detail?.currentVehicle || null;
  const owner = detail?.transportOwner || null;
  const ownerId = owner?.owner_id || detail?.transport_owner_id || null;
  const ownerName = owner?.company_name || owner?.owner_name || '';
  const activeTrip = detail?.active_trip || readiness?.active_trip || null;
  const trips = Array.isArray(detail?.trips) ? detail.trips : [];

  // Merge suggested_vehicles + same-owner available vehicles, same-owner first.
  const vehicleOptions = useMemo(() => {
    const map = new Map();
    const add = (row, sameOwnerFlag) => {
      if (!row || row.vehicle_id == null) return;
      const id = String(row.vehicle_id);
      if (vehicle && String(vehicle.vehicle_id) === id) return;
      if (!map.has(id)) {
        map.set(id, {
          ...row,
          _same_owner: sameOwnerFlag !== undefined ? sameOwnerFlag : true,
        });
      }
    };
    for (const v of detail?.suggested_vehicles || []) {
      add(v, v._pair_match ? v._pair_match.same_owner !== false : true);
    }
    for (const v of availableVehicles) add(v, true);
    return Array.from(map.values()).sort((a, b) => {
      if (Boolean(a._same_owner) !== Boolean(b._same_owner)) return a._same_owner ? -1 : 1;
      return String(a.vehicle_number || '').localeCompare(String(b.vehicle_number || ''), 'en', { numeric: true });
    });
  }, [detail?.suggested_vehicles, availableVehicles, vehicle]);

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

  const saveMobile = async () => {
    const mobile = String(mobileEdit || '').replace(/\D/g, '');
    if (!/^[6-9]\d{9}$/.test(mobile)) {
      setActionError('Enter a valid 10-digit mobile number');
      return;
    }
    await runAction('mobile', () => adminAPI.updateDriver(driverId, { mobile }), 'Driver mobile updated');
    setMobileEdit(null);
  };

  const saveDl = async () => {
    const payload = {};
    const licenseNumber = dlEdit.license_number.trim();
    const expiry = dlEdit.license_expiry.trim();
    if (licenseNumber) payload.license_number = licenseNumber;
    if (expiry) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(expiry)) {
        setActionError('Licence expiry must be a valid date (YYYY-MM-DD)');
        return;
      }
      payload.license_expiry = expiry;
    }
    if (dlEdit.license_class.trim()) payload.license_class = dlEdit.license_class.trim();
    if (Object.keys(payload).length === 0) {
      setActionError('Enter a licence number or expiry date to save');
      return;
    }
    await runAction('dl', () => adminAPI.updateDriver(driverId, payload), 'Licence details updated');
    setEditingDl(false);
  };

  const assignVehicle = async (vehicleId) => {
    if (!vehicleId) return;
    await runAction('assign-vehicle', () => adminAPI.assignVehicleToDriver(driverId, Number(vehicleId)), 'Vehicle assigned to driver');
  };

  const unassignVehicle = async () => {
    if (!vehicle?.vehicle_id) return;
    await runAction('unassign-vehicle', () => adminAPI.removeDriverFromVehicle(vehicle.vehicle_id), 'Vehicle unassigned');
  };

  if (!open) return null;

  return (
    <>
      <div className="fixed inset-0 z-[80] flex justify-end" role="presentation">
        <button
          type="button"
          className="absolute inset-0 h-full w-full cursor-default bg-[#0B1E3B]/45 backdrop-blur-[1px]"
          onClick={onClose}
          aria-label="Close driver details"
        />
        <aside
          role="dialog"
          aria-modal="true"
          aria-labelledby="driver-drawer-title"
          className="relative flex h-full w-full flex-col overflow-hidden bg-white shadow-[-24px_0_60px_-20px_rgba(11,30,59,0.45)] sm:max-w-[560px]"
        >
          {/* Header */}
          <div className="flex items-start justify-between gap-3 border-b border-[#E2E8F0] bg-gradient-to-r from-[#0B1E3B] to-[#14325B] px-4 py-4 text-white sm:px-5">
            <div className="flex min-w-0 items-start gap-3">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white/10 text-[14px] font-bold text-white ring-1 ring-inset ring-white/15">
                {getInitials(detail?.driver_name || driverDisplayName(detail))}
              </span>
              <div className="min-w-0">
                <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#93C5FD]">Driver inspector</p>
                <div className="mt-0.5 flex flex-wrap items-center gap-2">
                  <h2 id="driver-drawer-title" className="truncate text-[18px] font-bold tracking-[-0.01em] text-white">
                    {detail ? (detail.driver_name || driverDisplayName(detail)) : `Driver #${driverId}`}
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
                  <p className="mt-1 flex flex-wrap items-center gap-x-2 text-[11.5px] text-slate-300">
                    {detail.driver_code ? <span className="font-mono font-semibold">{detail.driver_code}</span> : null}
                    <span className="tabular-nums">{formatMobile(detail.mobile) || 'Mobile missing'}</span>
                  </p>
                ) : null}
              </div>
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
                {(!formatMobile(detail.mobile) || dlAlert) ? (
                  <div className="flex flex-wrap gap-2">
                    {!formatMobile(detail.mobile) ? (
                      <button
                        type="button"
                        onClick={() => setMobileEdit('')}
                        className="inline-flex items-center gap-1.5 rounded-full border border-[#FDE68A] bg-[#FEF3C7] px-3 py-1.5 text-[11.5px] font-bold text-[#92400E] hover:bg-[#FDE68A]"
                      >
                        <AlertTriangle className="h-3.5 w-3.5" /> Add mobile
                      </button>
                    ) : null}
                    {dlAlert ? (
                      <button
                        type="button"
                        onClick={() => { setEditingDl(true); setDlEdit((p) => ({ ...p, license_expiry: p.license_expiry || '' })); }}
                        className="inline-flex items-center gap-1.5 rounded-full border border-[#FDE68A] bg-[#FEF3C7] px-3 py-1.5 text-[11.5px] font-bold text-[#92400E] hover:bg-[#FDE68A]"
                      >
                        <AlertTriangle className="h-3.5 w-3.5" />
                        {!dl.expiry_raw && !detail.license_expiry ? 'Add DL expiry' : 'Fix DL'}
                      </button>
                    ) : null}
                  </div>
                ) : null}

                {/* Readiness reasons */}
                {Array.isArray(readiness?.readiness_reasons) && readiness.readiness_reasons.length > 0 ? (
                  <div className="rounded-2xl border border-[#E2E8F0] bg-white p-4">
                    <p className="text-[10.5px] font-bold uppercase tracking-[0.08em] text-[#64748B]">Readiness checks</p>
                    <ul className="mt-2 space-y-1.5">
                      {readiness.readiness_reasons.map((reason, idx) => {
                        const cls = reason.tone === 'red'
                          ? 'text-[#B91C1C]'
                          : reason.tone === 'amber'
                            ? 'text-[#92400E]'
                            : reason.tone === 'blue'
                              ? 'text-[#1D4ED8]'
                              : 'text-[#475569]';
                        return (
                          <li key={`${reason.code}-${idx}`} className={`flex items-start gap-1.5 text-[12px] font-medium ${cls}`}>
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

                {/* Contact */}
                <section className="rounded-2xl border border-[#E2E8F0] bg-white p-4">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-[12.5px] font-bold text-[#0F172A]">Contact & owner</h3>
                    <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#ECFDF5] text-[#10B981]">
                      <User className="h-4 w-4" />
                    </span>
                  </div>
                  <dl className="mt-3 grid grid-cols-2 gap-x-3 gap-y-2.5">
                    <div className="min-w-0">
                      <dt className="text-[10px] font-semibold uppercase tracking-[0.06em] text-[#94A3B8]">Mobile</dt>
                      <dd className="mt-0.5 flex items-center gap-1 text-[12px] font-semibold text-[#0F172A] tabular-nums">
                        {formatMobile(detail.mobile) ? (
                          <>
                            <Phone className="h-3 w-3 text-[#64748B]" />
                            {formatMobile(detail.mobile)}
                            <button
                              type="button"
                              onClick={() => copyText(detail.mobile)}
                              className="rounded p-0.5 text-[#64748B] hover:bg-slate-100 hover:text-[#0F172A]"
                              aria-label="Copy driver mobile"
                            >
                              <Copy className="h-3 w-3" />
                            </button>
                            <a href={`tel:${detail.mobile}`} className="rounded p-0.5 text-[#64748B] hover:bg-slate-100 hover:text-[#0F172A]" aria-label="Call driver">
                              <ExternalLink className="h-3 w-3" />
                            </a>
                            <button
                              type="button"
                              onClick={() => setMobileEdit(detail.mobile || '')}
                              className="rounded p-0.5 text-[#64748B] hover:bg-slate-100 hover:text-[#2563EB]"
                              aria-label="Edit driver mobile"
                            >
                              <Pencil className="h-3 w-3" />
                            </button>
                          </>
                        ) : (
                          <span className="rounded-md border border-[#FDE68A] bg-[#FEF3C7] px-1.5 py-0.5 text-[10px] font-bold text-[#92400E]">Missing</span>
                        )}
                      </dd>
                    </div>
                    <div className="min-w-0">
                      <dt className="text-[10px] font-semibold uppercase tracking-[0.06em] text-[#94A3B8]">Alternate mobile</dt>
                      <dd className="mt-0.5 text-[12px] font-semibold text-[#0F172A] tabular-nums">
                        {formatMobile(detail.alternate_mobile) || <span className="text-[#94A3B8]">—</span>}
                      </dd>
                    </div>
                    <div className="col-span-2 min-w-0">
                      <dt className="text-[10px] font-semibold uppercase tracking-[0.06em] text-[#94A3B8]">Transport owner</dt>
                      <dd className="mt-0.5 flex flex-wrap items-center gap-2 text-[12px] font-semibold text-[#0F172A]">
                        <span>{ownerName || 'Not linked'}</span>
                        {owner?.mobile ? (
                          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#64748B] tabular-nums">
                            {formatMobile(owner.mobile)}
                          </span>
                        ) : null}
                        {ownerId ? (
                          <Link
                            to={`/admin/vehicle-owners/${ownerId}`}
                            className="inline-flex items-center gap-1 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-2 py-1 text-[10.5px] font-semibold text-[#334155] hover:border-[#CBD5E1]"
                          >
                            Owner profile <ArrowRight className="h-3 w-3" />
                          </Link>
                        ) : null}
                      </dd>
                    </div>
                  </dl>

                  {mobileEdit !== null ? (
                    <div className="mt-3 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3">
                      <p className="text-[11px] font-bold uppercase tracking-[0.06em] text-[#64748B]">Edit mobile</p>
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
                            onClick={saveMobile}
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

                {/* Licence / compliance */}
                <section className="rounded-2xl border border-[#E2E8F0] bg-white p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-[12.5px] font-bold text-[#0F172A]">Licence & compliance</h3>
                    <span
                      className="inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[9.5px] font-bold"
                      style={{ backgroundColor: tone.bg, borderColor: tone.border, color: tone.text }}
                    >
                      <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: tone.dot }} />
                      DL {tone.label}
                    </span>
                  </div>
                  <dl className="mt-3 grid grid-cols-2 gap-x-3 gap-y-2.5">
                    <div className="min-w-0">
                      <dt className="text-[10px] font-semibold uppercase tracking-[0.06em] text-[#94A3B8]">DL number</dt>
                      <dd className="mt-0.5 truncate font-mono text-[12px] font-semibold text-[#0F172A]">
                        {detail.license_number || <span className="font-sans text-[10px] font-bold text-[#92400E]">Not recorded</span>}
                      </dd>
                    </div>
                    <div className="min-w-0">
                      <dt className="text-[10px] font-semibold uppercase tracking-[0.06em] text-[#94A3B8]">Class</dt>
                      <dd className="mt-0.5 text-[12px] font-semibold text-[#0F172A]">{detail.license_class || '—'}</dd>
                    </div>
                    <div className="col-span-2 min-w-0">
                      <dt className="text-[10px] font-semibold uppercase tracking-[0.06em] text-[#94A3B8]">Expiry</dt>
                      <dd className="mt-0.5 flex flex-wrap items-center gap-2 text-[12px] font-semibold text-[#0F172A] tabular-nums">
                        {detail.license_expiry ? (
                          <>
                            <span className="inline-flex items-center gap-1">
                              <CalendarDays className="h-3 w-3 text-[#64748B]" />
                              {formatDate(detail.license_expiry)}
                            </span>
                            {dl.days_remaining != null ? (
                              <span
                                className={`text-[10.5px] font-bold ${
                                  dl.days_remaining < 0
                                    ? 'text-[#B91C1C]'
                                    : dl.days_remaining <= 30
                                      ? 'text-[#92400E]'
                                      : 'text-[#047857]'
                                }`}
                              >
                                {dl.days_remaining < 0
                                  ? `${Math.abs(dl.days_remaining)} day${Math.abs(dl.days_remaining) === 1 ? '' : 's'} expired`
                                  : `${dl.days_remaining} day${dl.days_remaining === 1 ? '' : 's'} left`}
                              </span>
                            ) : null}
                          </>
                        ) : (
                          <span className="rounded-md border border-[#FDE68A] bg-[#FEF3C7] px-1.5 py-0.5 text-[10px] font-bold text-[#92400E]">Not set</span>
                        )}
                        {!editingDl ? (
                          <button
                            type="button"
                            onClick={() => setEditingDl(true)}
                            className="inline-flex items-center gap-1 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-2 py-1 text-[10.5px] font-semibold text-[#334155] hover:border-[#CBD5E1]"
                          >
                            <Pencil className="h-3 w-3" /> Edit / Renew
                          </button>
                        ) : null}
                      </dd>
                    </div>
                  </dl>

                  {editingDl ? (
                    <div className="mt-3 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3">
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                        <label className="block sm:col-span-2">
                          <span className="text-[10.5px] font-semibold text-[#475569]">DL number</span>
                          <input
                            type="text"
                            value={dlEdit.license_number}
                            onChange={(e) => setDlEdit((p) => ({ ...p, license_number: e.target.value.toUpperCase() }))}
                            placeholder="e.g. BR012020458796"
                            className="mt-1 h-9 w-full rounded-lg border border-[#CBD5E1] bg-white px-2.5 font-mono text-[12.5px] focus:border-[#2563EB] focus:outline-none focus:ring-4 focus:ring-[#2563EB]/10"
                          />
                        </label>
                        <label className="block">
                          <span className="text-[10.5px] font-semibold text-[#475569]">Expiry date</span>
                          <input
                            type="date"
                            value={dlEdit.license_expiry}
                            onChange={(e) => setDlEdit((p) => ({ ...p, license_expiry: e.target.value }))}
                            className="mt-1 h-9 w-full rounded-lg border border-[#CBD5E1] bg-white px-2.5 text-[12px] tabular-nums focus:border-[#2563EB] focus:outline-none focus:ring-4 focus:ring-[#2563EB]/10"
                          />
                        </label>
                        <label className="block">
                          <span className="text-[10.5px] font-semibold text-[#475569]">Class</span>
                          <input
                            type="text"
                            value={dlEdit.license_class}
                            onChange={(e) => setDlEdit((p) => ({ ...p, license_class: e.target.value.toUpperCase() }))}
                            placeholder="e.g. LMV, HGV"
                            className="mt-1 h-9 w-full rounded-lg border border-[#CBD5E1] bg-white px-2.5 text-[12.5px] focus:border-[#2563EB] focus:outline-none focus:ring-4 focus:ring-[#2563EB]/10"
                          />
                        </label>
                      </div>
                      <div className="mt-2.5 flex items-center gap-2">
                        <button
                          type="button"
                          disabled={savingKey === 'dl'}
                          onClick={saveDl}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B1E3B] px-3 py-1.5 text-[11.5px] font-bold text-white hover:bg-[#14325B] disabled:opacity-50"
                        >
                          <Save className="h-3.5 w-3.5" /> {savingKey === 'dl' ? 'Saving…' : 'Save licence'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingDl(false)}
                          className="rounded-lg border border-[#CBD5E1] bg-white px-3 py-1.5 text-[11.5px] font-semibold text-[#334155] hover:bg-slate-50"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  ) : null}
                </section>

                {/* Assigned vehicle */}
                <section className="rounded-2xl border border-[#E2E8F0] bg-white p-4">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-[12.5px] font-bold text-[#0F172A]">Assigned vehicle</h3>
                    <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#EFF6FF] text-[#2563EB]">
                      <Truck className="h-4 w-4" />
                    </span>
                  </div>

                  {vehicle ? (
                    <div className="mt-2 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="font-mono text-[13.5px] font-bold tracking-[0.02em] text-[#0F172A]">
                            {formatPlate(vehicle.vehicle_number)}
                          </p>
                          <p className="mt-1 text-[11.5px] text-[#64748B]">
                            {[vehicleTypeLabel(vehicle.vehicle_type), vehicleSizeLabel(vehicle), vehicle.vehicle_name].filter(Boolean).join(' · ') || '—'}
                          </p>
                          <p className="mt-1 text-[10.5px] text-[#64748B]">
                            Same transport owner · {formatMobile(owner?.mobile) || 'Owner mobile not set'}
                          </p>
                        </div>
                        <button
                          type="button"
                          disabled={savingKey === 'unassign-vehicle'}
                          onClick={unassignVehicle}
                          className="shrink-0 rounded-lg border border-[#FECACA] bg-white px-2.5 py-1.5 text-[11px] font-semibold text-[#B91C1C] hover:bg-[#FEF2F2] disabled:opacity-50"
                        >
                          {savingKey === 'unassign-vehicle' ? 'Unassigning…' : 'Unassign'}
                        </button>
                      </div>

                      {vehicleOptions.length > 0 ? (
                        <div className="mt-3 border-t border-[#E2E8F0] pt-2.5">
                          <p className="text-[10px] font-bold uppercase tracking-[0.06em] text-[#64748B]">Swap with same-owner vehicle</p>
                          <div className="mt-1.5 flex flex-col gap-2 sm:flex-row sm:items-center">
                            <select
                              value={selectedVehicleId}
                              onChange={(e) => setSelectedVehicleId(e.target.value)}
                              disabled={Boolean(savingKey)}
                              className="h-9 min-w-0 flex-1 rounded-lg border border-[#CBD5E1] bg-white px-2.5 text-[12px] text-[#0F172A] focus:border-[#2563EB] focus:outline-none"
                            >
                              <option value="">Choose a same-owner vehicle…</option>
                              {vehicleOptions.map((v) => (
                                <option key={v.vehicle_id} value={String(v.vehicle_id)}>
                                  {formatPlate(v.vehicle_number)}
                                  {v.vehicle_type ? ` · ${vehicleTypeLabel(v.vehicle_type)}` : ''}
                                  {v._same_owner ? ' · Same owner' : ' · Cross-owner'}
                                </option>
                              ))}
                            </select>
                            <button
                              type="button"
                              disabled={!selectedVehicleId || Boolean(savingKey)}
                              onClick={() => assignVehicle(selectedVehicleId)}
                              className="inline-flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-lg bg-[#0B1E3B] px-3 text-[11.5px] font-bold text-white hover:bg-[#14325B] disabled:opacity-40"
                            >
                              {savingKey === 'assign-vehicle' ? 'Swapping…' : 'Swap vehicle'}
                            </button>
                          </div>
                        </div>
                      ) : null}
                    </div>
                  ) : (
                    <div className="mt-2 rounded-xl border border-[#FDE68A] bg-[#FFFBEB] p-3">
                      <p className="flex items-center gap-1.5 text-[12px] font-semibold text-[#92400E]">
                        <AlertTriangle className="h-3.5 w-3.5" /> No vehicle assigned — driver is not ready to hire.
                      </p>
                      {vehicleOptions.length > 0 ? (
                        <>
                          <p className="mt-1.5 text-[11px] text-[#92400E]">
                            Same-owner available vehicles are listed first.
                          </p>
                          <div className="mt-2 flex flex-col gap-2 sm:flex-row sm:items-center">
                            <select
                              value={selectedVehicleId || String(vehicleOptions[0]?.vehicle_id || '')}
                              onChange={(e) => setSelectedVehicleId(e.target.value)}
                              disabled={Boolean(savingKey)}
                              className="h-9 min-w-0 flex-1 rounded-lg border border-[#FDE68A] bg-white px-2.5 text-[12px] text-[#0F172A] focus:border-[#2563EB] focus:outline-none"
                            >
                              {vehicleOptions.map((v) => (
                                <option key={v.vehicle_id} value={String(v.vehicle_id)}>
                                  {formatPlate(v.vehicle_number)}
                                  {v.vehicle_type ? ` · ${vehicleTypeLabel(v.vehicle_type)}` : ''}
                                  {v._same_owner ? ' · Same owner' : ' · Cross-owner (not allowed)'}
                                </option>
                              ))}
                            </select>
                            <button
                              type="button"
                              disabled={Boolean(savingKey)}
                              onClick={() => {
                                const fallback = vehicleOptions.find((v) => v._same_owner)?.vehicle_id || vehicleOptions[0]?.vehicle_id;
                                assignVehicle(selectedVehicleId || fallback);
                              }}
                              className="inline-flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-lg bg-[#D97706] px-3 text-[11.5px] font-bold text-white hover:bg-[#B45309] disabled:opacity-50"
                            >
                              <Truck className="h-3.5 w-3.5" /> {savingKey === 'assign-vehicle' ? 'Assigning…' : 'Assign vehicle'}
                            </button>
                          </div>
                        </>
                      ) : (
                        <p className="mt-1.5 text-[11px] text-[#92400E]">
                          No available same-owner vehicle right now. Use Quick Pair when a vehicle becomes free.
                        </p>
                      )}
                    </div>
                  )}
                </section>

                {/* Trips */}
                <section className="rounded-2xl border border-[#E2E8F0] bg-white p-4">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-[12.5px] font-bold text-[#0F172A]">Trips</h3>
                    <span className="rounded-full border border-[#E2E8F0] bg-[#F8FAFC] px-2 py-0.5 text-[10px] font-bold text-[#475569] tabular-nums">
                      Today: {detail.today_trips_count ?? 0}
                    </span>
                  </div>
                  {activeTrip ? (
                    <div className="mt-2 rounded-xl border border-[#BFDBFE] bg-[#EFF6FF] p-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="min-w-0">
                          <p className="font-mono text-[12px] font-bold text-[#1D4ED8]">
                            {activeTrip.trip_number || `Trip #${activeTrip.trip_id}`}
                          </p>
                          <p className="mt-0.5 text-[11px] text-[#1E40AF]">
                            Active trip · {activeTrip.status || 'IN_PROGRESS'}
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
                          {buildVehicleHirePath(activeTrip.trip_id, { driverId: detail.driver_id, vehicleId: detail.current_vehicle_id || undefined }) ? (
                            <Link
                              to={buildVehicleHirePath(activeTrip.trip_id, { driverId: detail.driver_id, vehicleId: detail.current_vehicle_id || undefined })}
                              className="inline-flex items-center gap-1 rounded-lg bg-[#0B1E3B] px-2.5 py-1.5 text-[11px] font-bold text-white hover:bg-[#14325B]"
                            >
                              Open hire <ArrowRight className="h-3 w-3" />
                            </Link>
                          ) : null}
                        </div>
                      </div>
                    </div>
                  ) : null}
                  {trips.length === 0 && !activeTrip ? (
                    <p className="mt-2 text-[11.5px] text-[#64748B]">No active or recent trips recorded for this driver yet.</p>
                  ) : trips.length > 0 ? (
                    <ul className="mt-2 divide-y divide-[#F1F5F9] rounded-xl border border-[#E2E8F0]">
                      {trips.filter((t) => !activeTrip || t.trip_id !== activeTrip.trip_id).slice(0, 6).map((trip) => (
                        <li key={trip.trip_id} className="flex items-center justify-between gap-2 px-3 py-2">
                          <div className="min-w-0">
                            <p className="font-mono text-[11.5px] font-bold text-[#0F172A]">
                              {trip.trip_number || `Trip #${trip.trip_id}`}
                            </p>
                            <p className="truncate text-[10.5px] text-[#64748B]">
                              {[trip.status, trip.trip_date ? formatDate(trip.trip_date) : null, trip.vehicle?.vehicle_number].filter(Boolean).join(' · ') || '—'}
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
                {detail ? `Driver #${detail.driver_id}` : ''}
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
        driverId={detail?.driver_id}
        driverLabel={detail?.driver_name || driverDisplayName(detail)}
        vehicleId={detail?.current_vehicle_id || undefined}
        vehicleLabel={detail?.currentVehicle?.vehicle_number || undefined}
      />
    </>
  );
}

export { DriverDetailDrawer };
