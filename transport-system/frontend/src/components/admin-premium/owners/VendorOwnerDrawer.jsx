import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  ExternalLink,
  FileText,
  Link2,
  Loader2,
  MapPin,
  Pencil,
  Phone,
  Power,
  RefreshCw,
  ShieldAlert,
  Trash2,
  Truck,
  User,
  Users,
  Wallet,
  X,
} from 'lucide-react';

import { adminAPI } from '../../../services/api';
import { LoadingSkeleton } from '../ui/LoadingSkeleton';
import { driverReadiness, formatDate } from '../fleet/fleetUtils';
import OwnedVehicleList from './OwnedVehicleList';
import {
  activeTripOf,
  apiErrorDetails,
  applicationTypeLabel,
  driverLinkMeta,
  formatINR,
  formatMobile,
  ownerDriverLinkMeta,
  ownerStatusMeta,
  ownerTypeLabel,
  payableDirectionMeta,
  tripPathOf,
  vehicleStateOf,
} from './ownerConsoleUtils';

function initialsOf(name) {
  const text = String(name || '').trim();
  if (!text) return 'VO';
  const parts = text.split(/\s+/);
  if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  return text.slice(0, 2).toUpperCase();
}

function Badge({ bg, text, border, dot, children, title }) {
  return (
    <span
      className="inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2 py-0.5 text-[10.5px] font-semibold leading-none"
      style={{ backgroundColor: bg, borderColor: border, color: text }}
      title={title}
    >
      {dot ? <span className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ backgroundColor: dot }} aria-hidden="true" /> : null}
      {children}
    </span>
  );
}

function InlineError({ error, onRetry, title = 'Could not load this section' }) {
  if (!error) return null;
  return (
    <div className="rounded-xl border border-[#FECACA] bg-[#FEF2F2] p-3.5" role="alert">
      <div className="flex items-start gap-2">
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#B91C1C]" />
        <div className="min-w-0 flex-1">
          <p className="text-[12px] font-bold text-[#991B1B]">{title}</p>
          <p className="mt-0.5 break-words text-[11.5px] leading-relaxed text-[#B91C1C]">
            {error.message || 'Something went wrong.'}
          </p>
          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[10.5px] text-[#B91C1C]/80">
            {error.status ? <span>HTTP {error.status}</span> : null}
            {error.code ? <span>Code: {error.code}</span> : null}
            {error.requestId ? <span className="font-mono">Request ID: {error.requestId}</span> : null}
          </div>
          {onRetry ? (
            <button
              type="button"
              onClick={onRetry}
              className="mt-2 inline-flex items-center gap-1.5 rounded-lg border border-[#FCA5A5] bg-white px-2.5 py-1.5 text-[11px] font-semibold text-[#991B1B] hover:bg-[#FEE2E2]"
            >
              <RefreshCw className="h-3 w-3" /> Retry
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );
}

function StatTile({ label, value, sub, tone = 'default' }) {
  const tones = {
    default: { bg: '#F8FAFC', border: '#E2E8F0', text: '#0F172A' },
    green: { bg: '#ECFDF5', border: '#A7F3D0', text: '#047857' },
    amber: { bg: '#FEF3C7', border: '#FDE68A', text: '#92400E' },
    red: { bg: '#FEF2F2', border: '#FECACA', text: '#B91C1C' },
    blue: { bg: '#EFF6FF', border: '#BFDBFE', text: '#1D4ED8' },
  };
  const t = tones[tone] || tones.default;
  return (
    <div className="min-w-0 rounded-xl border p-2.5" style={{ backgroundColor: t.bg, borderColor: t.border }}>
      <p className="text-[9.5px] font-bold uppercase tracking-[0.07em] text-[#64748B]">{label}</p>
      <p className="mt-1 truncate text-[17px] font-bold leading-none tabular-nums" style={{ color: t.text }} title={String(value)}>
        {value}
      </p>
      {sub ? <p className="mt-1 truncate text-[10px] text-[#64748B]">{sub}</p> : null}
    </div>
  );
}

function driverTone(state) {
  const key = String(state || '').toUpperCase();
  if (key === 'READY_TO_HIRE') return { bg: '#ECFDF5', text: '#047857', border: '#A7F3D0', dot: '#10B981', label: 'Ready' };
  if (key === 'ON_TRIP') return { bg: '#EFF6FF', text: '#1D4ED8', border: '#BFDBFE', dot: '#2563EB', label: 'On Trip' };
  if (key === 'DOC_ALERT') return { bg: '#FEF2F2', text: '#B91C1C', border: '#FECACA', dot: '#EF4444', label: 'DL Alert' };
  if (key === 'NO_VEHICLE') return { bg: '#FEF3C7', text: '#92400E', border: '#FDE68A', dot: '#F59E0B', label: 'No Vehicle' };
  return { bg: '#F1F5F9', text: '#475569', border: '#CBD5E1', dot: '#94A3B8', label: 'Inactive' };
}

function mergeVehicleRows(enrichedList, rawList) {
  const map = new Map();
  for (const row of Array.isArray(rawList) ? rawList : []) {
    if (row?.vehicle_id != null) map.set(Number(row.vehicle_id), row);
  }
  for (const row of Array.isArray(enrichedList) ? enrichedList : []) {
    if (row?.vehicle_id == null) continue;
    const id = Number(row.vehicle_id);
    const existing = map.get(id);
    map.set(id, existing ? { ...existing, ...row } : row);
  }
  return Array.from(map.values());
}

export default function VendorOwnerDrawer({
  isOpen,
  owner,
  dataVersion = 0,
  onClose,
  onEdit,
  onRefresh,
  onInspectVehicle,
  onPairVehicle,
  onPairSelfVehicle,
  onHireVehicle,
  onRecordPayment,
  onRenewDoc,
  onToggleStatus,
  onDelete,
  toggling = false,
}) {
  const ownerId = owner?.owner_id ?? null;
  const [tab, setTab] = useState('vehicles');
  const [detail, setDetail] = useState(null);
  const [vehicles, setVehicles] = useState([]);
  const [drivers, setDrivers] = useState([]);
  const [loading, setLoading] = useState(false);
  const [detailError, setDetailError] = useState(null);
  const [vehiclesError, setVehiclesError] = useState(null);
  const [driversError, setDriversError] = useState(null);
  const [ledger, setLedger] = useState(null);
  const [ledgerLoading, setLedgerLoading] = useState(false);
  const [ledgerError, setLedgerError] = useState(null);
  const [ledgerLoaded, setLedgerLoaded] = useState(false);
  const [reloadNonce, setReloadNonce] = useState(0);
  const requestRef = useRef(0);
  const ledgerRequestRef = useRef(0);

  useEffect(() => {
    if (!isOpen) return;
    setTab('vehicles');
    setDetail(null);
    setDetailError(null);
    setVehiclesError(null);
    setDriversError(null);
    setLedger(null);
    setLedgerError(null);
    setLedgerLoaded(false);
    setLedgerLoading(false);
  }, [isOpen, ownerId]);

  useEffect(() => {
    if (!isOpen) return undefined;
    const onKeyDown = (event) => {
      if (event.key === 'Escape') onClose?.();
    };
    document.addEventListener('keydown', onKeyDown);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = previousOverflow;
    };
  }, [isOpen, onClose]);

  useEffect(() => {
    if (!isOpen || !ownerId) return undefined;
    let cancelled = false;
    const reqId = ++requestRef.current;
    setLoading(true);
    setVehiclesError(null);
    setDriversError(null);
    setDetailError(null);

    (async () => {
      const results = await Promise.allSettled([
        adminAPI.getVehicleOwner(ownerId),
        adminAPI.getVehicleOwnerVehicles(ownerId, { limit: 100, page: 1 }),
        adminAPI.getVehicleOwnerDrivers(ownerId, { limit: 100, page: 1 }),
      ]);
      if (cancelled || reqId !== requestRef.current) return;

      const [detailRes, vehiclesRes, driversRes] = results;

      if (detailRes.status === 'fulfilled') {
        const payload = detailRes.value?.data || {};
        if (payload.success && payload.data) setDetail(payload.data);
        else setDetailError(apiErrorDetails({ message: payload.message || 'Could not load vendor owner profile' }));
      } else {
        setDetailError(apiErrorDetails(detailRes.reason, 'Could not load vendor owner profile'));
      }

      if (vehiclesRes.status === 'fulfilled') {
        const payload = vehiclesRes.value?.data || {};
        if (payload.success) {
          setVehicles(mergeVehicleRows(owner?.vehicles, payload.data));
        } else {
          setVehicles(mergeVehicleRows(owner?.vehicles, []));
          setVehiclesError(apiErrorDetails({ message: payload.message || 'Could not load owned vehicles' }));
        }
      } else {
        setVehicles(mergeVehicleRows(owner?.vehicles, []));
        setVehiclesError(apiErrorDetails(vehiclesRes.reason, 'Could not load owned vehicles'));
      }

      if (driversRes.status === 'fulfilled') {
        const payload = driversRes.value?.data || {};
        if (payload.success) {
          setDrivers(Array.isArray(payload.data) ? payload.data : []);
        } else {
          setDrivers(Array.isArray(owner?.drivers) ? owner.drivers : []);
          setDriversError(apiErrorDetails({ message: payload.message || 'Could not load owner drivers' }));
        }
      } else {
        setDrivers(Array.isArray(owner?.drivers) ? owner.drivers : []);
        setDriversError(apiErrorDetails(driversRes.reason, 'Could not load owner drivers'));
      }

      setLoading(false);
    })();

    return () => {
      cancelled = true;
    };
  }, [isOpen, ownerId, dataVersion, reloadNonce]); // eslint-disable-line react-hooks/exhaustive-deps

  const loadLedger = useCallback(async () => {
    if (!ownerId) return;
    const reqId = ++ledgerRequestRef.current;
    setLedgerLoading(true);
    setLedgerError(null);
    try {
      const res = await adminAPI.getVehicleOwnerLedger(ownerId);
      if (reqId !== ledgerRequestRef.current) return;
      const payload = res?.data || {};
      if (!payload.success) throw new Error(payload.message || 'Could not load vendor ledger');
      setLedger(payload.data || null);
      setLedgerLoaded(true);
    } catch (err) {
      if (reqId !== ledgerRequestRef.current) return;
      setLedgerError(apiErrorDetails(err, 'Could not load vendor ledger'));
    } finally {
      if (reqId === ledgerRequestRef.current) setLedgerLoading(false);
    }
  }, [ownerId]);

  useEffect(() => {
    if (!isOpen || tab !== 'ledger' || !ownerId) return;
    if (!ledgerLoaded && !ledgerLoading) loadLedger();
  }, [isOpen, tab, ownerId, ledgerLoaded, ledgerLoading, loadLedger, dataVersion]);

  // A payment posted from this drawer changes the ledger; clear the cached
  // ledger when the parent's data version advances.
  useEffect(() => {
    if (!isOpen) return;
    setLedgerLoaded(false);
    setLedger(null);
    setLedgerError(null);
  }, [dataVersion, isOpen]);

  const retryAll = useCallback(() => {
    setReloadNonce((n) => n + 1);
    if (typeof onRefresh === 'function') onRefresh();
  }, [onRefresh]);

  const applications = useMemo(() => {
    const list = detail?.applications;
    return Array.isArray(list) ? list : [];
  }, [detail]);

  if (!isOpen || !owner) return null;

  const statusMeta = ownerStatusMeta(owner.status);
  const linkMeta = ownerDriverLinkMeta(owner);
  const fallbackLinkMeta = driverLinkMeta(owner.driverLinkSource);
  const profile = detail || owner;
  const ownerDisplay = profile.company_name && profile.company_name !== profile.owner_name
    ? profile.company_name
    : profile.owner_name;
  const primaryVehicles = vehicles.length ? vehicles : (owner.vehicles || []);
  const readyCount = primaryVehicles.filter((v) => vehicleStateOf(v) === 'READY_TO_HIRE').length;
  const actionCount = primaryVehicles.filter((v) => ['NEEDS_DRIVER', 'DOC_ALERT', 'INACTIVE'].includes(vehicleStateOf(v))).length;
  const payableAvailable = owner.payableAvailable !== false;
  const payableMeta = payableAvailable
    ? payableDirectionMeta(owner.payableDirection, owner.payableDue)
    : { label: 'Ledger unavailable', bg: '#F8FAFC', text: '#64748B', border: '#E2E8F0' };
  const activeDriverProfile = owner.driverProfile || null;
  const tabs = [
    { key: 'vehicles', label: 'Vehicles', count: primaryVehicles.length, Icon: Truck },
    { key: 'drivers', label: 'Drivers', count: drivers.length, Icon: Users },
    { key: 'ledger', label: 'Ledger', count: null, Icon: Wallet },
    { key: 'applications', label: 'Applications', count: applications.length, Icon: FileText },
  ];

  return (
    <div className="fixed inset-0 z-[60] flex justify-end" role="dialog" aria-modal="true" aria-label={`Vendor Owner ${owner.owner_name || ''}`}>
      <button
        type="button"
        aria-label="Close vendor owner drawer"
        className="absolute inset-0 h-full w-full cursor-default bg-[#0F172A]/45"
        onClick={onClose}
      />
      <aside className="relative flex h-full w-full max-w-full min-w-0 flex-col overflow-hidden bg-[#F8FAFC] shadow-2xl sm:max-w-[620px]">
        {/* Header */}
        <div className="shrink-0 border-b border-[#E2E8F0] bg-white">
          <div className="flex items-start justify-between gap-3 px-4 pb-3 pt-4 sm:px-5">
            <div className="flex min-w-0 items-start gap-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-[#0B1E3B] to-[#1E3A5F] text-sm font-bold text-white">
                {initialsOf(owner.owner_name)}
              </div>
              <div className="min-w-0">
                <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-[#64748B]">Vendor Owner · 360°</p>
                <h2 className="mt-0.5 truncate text-[17px] font-bold tracking-[-0.01em] text-[#0F172A]" title={owner.owner_name || ''}>
                  {ownerDisplay || 'Unnamed vendor owner'}
                </h2>
                <div className="mt-1 flex flex-wrap items-center gap-1.5">
                  {owner.owner_code ? (
                    <span className="font-mono text-[11px] font-bold text-[#2563EB]">{owner.owner_code}</span>
                  ) : (
                    <span className="text-[11px] font-medium text-[#64748B]">{owner.city || owner.state || 'Bihar'}</span>
                  )}
                  <Badge bg="#F1F5F9" text="#334155" border="#E2E8F0">{ownerTypeLabel(owner.owner_type)}</Badge>
                  <Badge bg={statusMeta.bg} text={statusMeta.text} border={statusMeta.border} dot={statusMeta.dot}>{statusMeta.label}</Badge>
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#E2E8F0] text-[#64748B] transition-colors hover:bg-[#F8FAFC] hover:text-[#0F172A]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 border-t border-[#F1F5F9] px-4 py-2.5 text-[11.5px] text-[#475569] sm:px-5">
            <span className="inline-flex min-w-0 items-center gap-1.5">
              <Phone className="h-3.5 w-3.5 shrink-0 text-[#94A3B8]" />
              <span className="truncate font-medium">{owner.mobile ? formatMobile(owner.mobile) : 'Missing mobile'}</span>
            </span>
            <span className="inline-flex min-w-0 items-center gap-1.5">
              <MapPin className="h-3.5 w-3.5 shrink-0 text-[#94A3B8]" />
              <span className="truncate">{[owner.city, owner.state].filter(Boolean).join(', ') || 'Bihar'}</span>
            </span>
            <span className="inline-flex min-w-0 items-center gap-1.5">
              <Link2 className="h-3.5 w-3.5 shrink-0 text-[#94A3B8]" />
              <Badge
                bg={linkMeta.bg}
                text={linkMeta.text}
                border={linkMeta.border}
                dot={fallbackLinkMeta.dot}
                title={linkMeta.hint || fallbackLinkMeta.hint}
              >
                {linkMeta.label}
              </Badge>
            </span>
            {detail?.linkedPartner ? (
              <span className="inline-flex min-w-0 items-center gap-1.5">
                <span className="text-[#94A3B8]">Partner:</span>
                <span className="truncate font-medium text-[#0F172A]">
                  {detail.linkedPartner.partner_name || detail.linkedPartner.company_name || detail.linkedPartner.partner_code || `#${detail.linkedPartner.partner_id}`}
                </span>
              </span>
            ) : null}
          </div>

          <div className="grid grid-cols-2 gap-2 px-4 pb-3 sm:grid-cols-4 sm:px-5">
            <StatTile
              label="Payable due"
              value={payableAvailable ? formatINR(Number(owner.payableDue) || 0) : '—'}
              sub={payableMeta.label}
              tone={!payableAvailable ? 'default' : Number(owner.payableDue) > 0 ? 'red' : Number(owner.payableDue) < 0 ? 'blue' : 'green'}
            />
            <StatTile label="Owned vehicles" value={primaryVehicles.length} sub={`${owner.vehicleSummary?.sameOwnerMatches ?? 0} match available`} />
            <StatTile label="Ready to hire" value={readyCount} sub="Canonical gate" tone={readyCount > 0 ? 'green' : 'default'} />
            <StatTile label="Action needed" value={actionCount} sub="Needs driver / docs / inactive" tone={actionCount > 0 ? 'amber' : 'green'} />
          </div>

          <div className="flex flex-wrap items-center gap-2 border-t border-[#F1F5F9] px-4 py-2.5 sm:px-5">
            <button
              type="button"
              onClick={() => onEdit?.(owner)}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#CBD5E1] bg-white px-2.5 text-[11.5px] font-semibold text-[#334155] hover:bg-[#F8FAFC]"
            >
              <Pencil className="h-3.5 w-3.5" /> Edit
            </button>
            <button
              type="button"
              onClick={() => onToggleStatus?.(owner)}
              disabled={toggling}
              className={`inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-[11.5px] font-semibold transition-colors disabled:opacity-60 ${
                String(owner.status || '').toLowerCase() === 'active'
                  ? 'border-[#FDE68A] bg-[#FFFBEB] text-[#B45309] hover:bg-[#FEF3C7]'
                  : 'border-[#A7F3D0] bg-[#ECFDF5] text-[#047857] hover:bg-[#D1FAE5]'
              }`}
            >
              {toggling ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Power className="h-3.5 w-3.5" />}
              {String(owner.status || '').toLowerCase() === 'active' ? 'Deactivate' : 'Activate'}
            </button>
            <button
              type="button"
              onClick={() => onDelete?.(owner)}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#FECACA] bg-white px-2.5 text-[11.5px] font-semibold text-[#B91C1C] hover:bg-[#FEF2F2]"
            >
              <Trash2 className="h-3.5 w-3.5" /> Delete
            </button>
            <button
              type="button"
              onClick={() => onRecordPayment?.(owner)}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#0B1E3B] px-2.5 text-[11.5px] font-semibold text-white hover:bg-[#14325B]"
            >
              <Wallet className="h-3.5 w-3.5" /> Record Vendor Payment
            </button>
            <button
              type="button"
              onClick={retryAll}
              className="ml-auto inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-white px-2.5 text-[11.5px] font-semibold text-[#475569] hover:bg-[#F8FAFC]"
              title="Refresh owner details"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
            </button>
          </div>
        </div>

        {/* Tabs */}
        <div className="shrink-0 border-b border-[#E2E8F0] bg-white px-4 sm:px-5">
          <div className="-mx-1 flex max-w-full items-center gap-1 overflow-x-auto px-1" role="tablist" aria-label="Vendor owner detail tabs">
            {tabs.map(({ key, label, count, Icon }) => {
              const active = tab === key;
              return (
                <button
                  key={key}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setTab(key)}
                  className={`relative inline-flex shrink-0 items-center gap-1.5 px-2.5 pb-2.5 pt-2 text-[12px] font-semibold transition-colors ${
                    active ? 'text-[#0F172A]' : 'text-[#64748B] hover:text-[#334155]'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {label}
                  {count != null ? (
                    <span className={`rounded-full px-1.5 py-0.5 text-[9.5px] font-bold tabular-nums ${active ? 'bg-[#0B1E3B] text-white' : 'bg-[#F1F5F9] text-[#64748B]'}`}>
                      {count}
                    </span>
                  ) : null}
                  {active ? <span className="absolute inset-x-1 bottom-0 h-0.5 rounded-t bg-[#0B1E3B]" /> : null}
                </button>
              );
            })}
          </div>
        </div>

        {/* Body */}
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-4 sm:px-5">
          {tab === 'vehicles' ? (
            <div className="min-w-0 space-y-3">
              {loading && !primaryVehicles.length ? (
                <div className="space-y-2">
                  {[0, 1, 2].map((i) => (
                    <div key={i} className="rounded-xl border border-[#E2E8F0] bg-white p-3">
                      <LoadingSkeleton className="h-4 w-28" />
                      <LoadingSkeleton className="mt-2 h-3 w-40" />
                    </div>
                  ))}
                </div>
              ) : (
                <>
                  <InlineError
                    error={vehiclesError}
                    onRetry={retryAll}
                    title="Owned vehicles could not be refreshed"
                  />
                  <OwnedVehicleList
                    vehicles={primaryVehicles}
                    owner={owner}
                    onInspect={onInspectVehicle}
                    onPair={onPairVehicle}
                    onPairSelf={onPairSelfVehicle || onPairVehicle}
                    onHire={onHireVehicle}
                    onRenewDoc={onRenewDoc}
                    compact
                    emptyHint="No vehicles are registered under this vendor owner yet."
                  />
                </>
              )}
            </div>
          ) : null}

          {tab === 'drivers' ? (
            <div className="min-w-0 space-y-3">
              <InlineError error={driversError} onRetry={retryAll} title="Owner drivers could not be refreshed" />

              {activeDriverProfile ? (
                <div className="min-w-0 rounded-xl border border-[#E2E8F0] bg-white p-3.5">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-[9.5px] font-bold uppercase tracking-[0.08em] text-[#94A3B8]">Linked driver profile</p>
                      <p className="mt-0.5 truncate text-[13px] font-bold text-[#0F172A]">
                        {activeDriverProfile.driver_name || 'Unnamed driver'}
                        {activeDriverProfile.driver_code ? (
                          <span className="ml-1.5 font-mono text-[10.5px] font-medium text-[#64748B]">{activeDriverProfile.driver_code}</span>
                        ) : null}
                      </p>
                      <p className="mt-0.5 text-[11px] text-[#64748B]">
                        {activeDriverProfile.mobile ? formatMobile(activeDriverProfile.mobile) : 'Mobile not recorded'}
                        {activeDriverProfile.license_number ? ` · DL ${activeDriverProfile.license_number}` : ''}
                      </p>
                      {activeDriverProfile.license_expiry ? (
                        <p className="mt-0.5 text-[10.5px] text-[#64748B]">Licence expiry: {formatDate(activeDriverProfile.license_expiry)}</p>
                      ) : null}
                    </div>
                    <div className="flex flex-col items-end gap-1.5">
                      <Badge
                        bg={linkMeta.bg}
                        text={linkMeta.text}
                        border={linkMeta.border}
                        dot={fallbackLinkMeta.dot}
                      >
                        {linkMeta.label}
                      </Badge>
                      {activeDriverProfile.is_self_driver || owner.isSelfDriverOwner ? (
                        <Badge bg="#EFF6FF" text="#1D4ED8" border="#BFDBFE">Self-driver</Badge>
                      ) : null}
                    </div>
                  </div>
                  {owner.driverLinkSource === 'MOBILE_MATCH' ? (
                    <p className="mt-2 rounded-lg border border-[#FDE68A] bg-[#FFFBEB] px-2.5 py-1.5 text-[10.5px] font-medium leading-snug text-[#92400E]">
                      Linked by mobile — verify. This match uses the normalised mobile number only and has not been saved as a foreign key.
                    </p>
                  ) : null}
                  {owner.driverLinkSource === 'FK' ? (
                    <p className="mt-2 text-[10.5px] text-[#64748B]">
                      Verified through the driver&apos;s owner foreign key / owner role.
                    </p>
                  ) : null}
                </div>
              ) : null}

              {owner.driverLinkConflict ? (
                <div className="rounded-xl border border-[#FDE68A] bg-[#FFFBEB] px-3 py-2 text-[11px] leading-snug text-[#92400E]">
                  A driver with this owner&apos;s mobile ({owner.driverLinkConflict.driver_name || `#${owner.driverLinkConflict.driver_id}`}) is linked to another owner and is not treated as this vendor&apos;s driver link.
                </div>
              ) : null}

              {loading && !drivers.length ? (
                <div className="space-y-2">
                  {[0, 1].map((i) => (
                    <div key={i} className="rounded-xl border border-[#E2E8F0] bg-white p-3">
                      <LoadingSkeleton className="h-4 w-32" />
                      <LoadingSkeleton className="mt-2 h-3 w-44" />
                    </div>
                  ))}
                </div>
              ) : drivers.length === 0 ? (
                <div className="rounded-xl border border-dashed border-[#CBD5E1] bg-white px-4 py-6 text-center">
                  <Users className="mx-auto h-5 w-5 text-[#94A3B8]" />
                  <p className="mt-2 text-[12px] font-semibold text-[#334155]">No drivers linked via transport_owner_id</p>
                  <p className="mt-1 text-[11px] text-[#64748B]">
                    {owner.driverLinkSource === 'MOBILE_MATCH'
                      ? 'A driver matched by mobile is shown above — verify before relying on the link.'
                      : 'Drivers linked to this owner appear here. Pair a driver from the Vehicles tab when needed.'}
                  </p>
                </div>
              ) : (
                <div className="min-w-0 space-y-2">
                  {drivers.map((driver) => {
                    const dr = driverReadiness(driver);
                    const tone = driverTone(dr.state);
                    const dlDays = dr?.dl?.days_remaining;
                    const currentVehicle = driver.currentVehicle || driver.current_vehicle || null;
                    return (
                      <div key={driver.driver_id} className="min-w-0 rounded-xl border border-[#E2E8F0] bg-white p-3">
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <p className="truncate text-[12.5px] font-bold text-[#0F172A]">{driver.driver_name || 'Unnamed driver'}</p>
                              {driver.driver_code ? (
                                <span className="font-mono text-[10px] font-semibold text-[#64748B]">{driver.driver_code}</span>
                              ) : null}
                              <Badge bg={tone.bg} text={tone.text} border={tone.border} dot={tone.dot}>{tone.label}</Badge>
                            </div>
                            <p className="mt-0.5 break-words text-[11px] text-[#475569]">
                              {driver.mobile ? formatMobile(driver.mobile) : 'Mobile not recorded'}
                              {driver.license_number ? ` · DL ${driver.license_number}` : ' · DL not recorded'}
                            </p>
                            <p className="mt-0.5 text-[10.5px] text-[#64748B]">
                              {driver.license_expiry
                                ? `DL expiry ${formatDate(driver.license_expiry)}${dlDays != null ? ` (${dlDays < 0 ? `${Math.abs(dlDays)}d overdue` : `${dlDays}d left`})` : ''}`
                                : 'DL expiry not recorded'}
                              {currentVehicle?.vehicle_number ? ` · Vehicle ${currentVehicle.vehicle_number}` : ' · No vehicle assigned'}
                            </p>
                          </div>
                          <Badge bg="#F1F5F9" text="#475569" border="#E2E8F0">
                            {String(driver.status || 'unknown').replace(/_/g, ' ')}
                          </Badge>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          ) : null}

          {tab === 'ledger' ? (
            <div className="min-w-0 space-y-3">
              {ledgerError ? (
                <InlineError error={ledgerError} onRetry={loadLedger} title="Vendor ledger could not be loaded" />
              ) : null}

              {ledgerLoading && !ledger ? (
                <div className="space-y-2">
                  <div className="grid grid-cols-2 gap-2">
                    {[0, 1, 2, 3].map((i) => (
                      <div key={i} className="rounded-xl border border-[#E2E8F0] bg-white p-3">
                        <LoadingSkeleton className="h-3 w-20" />
                        <LoadingSkeleton className="mt-2 h-5 w-24" />
                      </div>
                    ))}
                  </div>
                  <div className="rounded-xl border border-[#E2E8F0] bg-white p-3">
                    <LoadingSkeleton className="h-4 w-full" />
                    <LoadingSkeleton className="mt-2 h-4 w-4/5" />
                    <LoadingSkeleton className="mt-2 h-4 w-3/5" />
                  </div>
                </div>
              ) : null}

              {!ledgerLoading && !ledgerError && ledger ? (
                <>
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                    <StatTile label="Obligations" value={formatINR(Number(ledger.totalObligations) || 0)} sub={`${ledger.tripCount ?? 0} trips`} tone="blue" />
                    <StatTile label="Advances" value={formatINR(Number(ledger.totalAdvances) || 0)} sub="Paid ahead" />
                    <StatTile label="Payments" value={formatINR(Number(ledger.totalPayments) || 0)} sub="Posted settlements" tone="green" />
                    <StatTile
                      label="Closing balance"
                      value={formatINR(Number(ledger.closingBalance) || 0)}
                      sub={ledger.settled ? 'Settled' : (Number(ledger.outstanding) > 0 ? 'Outstanding' : 'Credit balance')}
                      tone={Number(ledger.closingBalance) > 0 ? 'red' : 'green'}
                    />
                  </div>

                  <div className="rounded-xl border border-[#E2E8F0] bg-white p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-[11.5px] font-bold text-[#0F172A]">Finance snapshot for this vendor</p>
                        <p className="mt-0.5 text-[10.5px] text-[#64748B]">
                          Provider payable balance from FinanceReportingService
                          {owner.payableSummary?.last_payment_date ? ` · last payment ${formatDate(owner.payableSummary.last_payment_date)}` : ''}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <Badge bg={payableMeta.bg} text={payableMeta.text} border={payableMeta.border}>{payableMeta.label}</Badge>
                        <span className="text-[13px] font-bold tabular-nums text-[#0F172A]">{formatINR(Number(owner.payableDue) || 0)}</span>
                      </div>
                    </div>
                    {Number(owner.payableSummary?.paid) > 0 || Number(owner.payableSummary?.fuel_credits) > 0 ? (
                      <div className="mt-2 grid grid-cols-2 gap-2 text-[10.5px] text-[#64748B] sm:grid-cols-4">
                        <span>Gross hire: <strong className="text-[#0F172A]">{formatINR(Number(owner.payableSummary?.gross_hire) || 0)}</strong></span>
                        <span>Commission: <strong className="text-[#0F172A]">{formatINR(Number(owner.payableSummary?.commission) || 0)}</strong></span>
                        <span>Paid: <strong className="text-[#0F172A]">{formatINR(Number(owner.payableSummary?.paid) || 0)}</strong></span>
                        <span>Fuel credits: <strong className="text-[#0F172A]">{formatINR(Number(owner.payableSummary?.fuel_credits) || 0)}</strong></span>
                      </div>
                    ) : null}
                    {Number(owner.payableDue) > 0 ? (
                      <button
                        type="button"
                        onClick={() => onRecordPayment?.(owner)}
                        className="mt-2.5 inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#0B1E3B] px-2.5 text-[11.5px] font-semibold text-white hover:bg-[#14325B]"
                      >
                        <Wallet className="h-3.5 w-3.5" /> Record Vendor Payment
                      </button>
                    ) : null}
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <p className="text-[11px] font-semibold text-[#334155]">
                      Account statement <span className="font-normal text-[#64748B]">({ledger.entryCount ?? (ledger.entries || []).length} entries)</span>
                    </p>
                    <button
                      type="button"
                      onClick={loadLedger}
                      className="inline-flex items-center gap-1 text-[10.5px] font-semibold text-[#475569] hover:text-[#0F172A]"
                    >
                      <RefreshCw className={`h-3 w-3 ${ledgerLoading ? 'animate-spin' : ''}`} /> Refresh
                    </button>
                  </div>

                  {Array.isArray(ledger.entries) && ledger.entries.length > 0 ? (
                    <div className="min-w-0 space-y-2">
                      {ledger.entries.map((entry, index) => {
                        const amount = Number(entry.amount) || 0;
                        const kindLabel = entry.kind === 'OBLIGATION'
                          ? 'Hire obligation'
                          : entry.impact === 'ADVANCE'
                            ? 'Advance'
                            : entry.impact === 'PAYMENT'
                              ? 'Payment'
                              : (entry.kind || 'Entry');
                        const kindTone = entry.kind === 'OBLIGATION'
                          ? { bg: '#EFF6FF', text: '#1D4ED8', border: '#BFDBFE' }
                          : amount < 0
                            ? { bg: '#ECFDF5', text: '#047857', border: '#A7F3D0' }
                            : { bg: '#FEF3C7', text: '#92400E', border: '#FDE68A' };
                        const entryKey = entry.transaction_id != null
                          ? `tx-${entry.transaction_id}`
                          : `entry-${entry.trip_id ?? 'x'}-${index}`;
                        const tripPath = entry.trip_id ? tripPathOf(entry.trip_id) : null;
                        return (
                          <div key={entryKey} className="min-w-0 rounded-xl border border-[#E2E8F0] bg-white p-3">
                            <div className="flex flex-wrap items-start justify-between gap-2">
                              <div className="min-w-0">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <Badge bg={kindTone.bg} text={kindTone.text} border={kindTone.border}>{kindLabel}</Badge>
                                  <span className="text-[10.5px] text-[#64748B]">{formatDate(entry.date)}</span>
                                  {entry.trip_number || entry.trip_id ? (
                                    tripPath ? (
                                      <Link to={tripPath} className="inline-flex items-center gap-1 text-[10.5px] font-semibold text-[#2563EB] hover:underline">
                                        Trip {entry.trip_number || `#${entry.trip_id}`} <ExternalLink className="h-2.5 w-2.5" />
                                      </Link>
                                    ) : (
                                      <span className="text-[10.5px] text-[#64748B]">Trip #{entry.trip_id}</span>
                                    )
                                  ) : null}
                                </div>
                                <p className="mt-1 break-words text-[11.5px] font-medium text-[#0F172A]">
                                  {entry.transaction_type ? String(entry.transaction_type).replace(/_/g, ' ') : 'Ledger entry'}
                                </p>
                                {entry.reference ? (
                                  <p className="mt-0.5 break-words text-[10.5px] text-[#64748B]">
                                    Ref: {entry.reference}
                                    {entry.payment_method ? ` · ${String(entry.payment_method).replace(/_/g, ' ')}` : ''}
                                  </p>
                                ) : entry.payment_method ? (
                                  <p className="mt-0.5 text-[10.5px] text-[#64748B]">{String(entry.payment_method).replace(/_/g, ' ')}</p>
                                ) : null}
                                {entry.notes ? (
                                  <p className="mt-0.5 break-words text-[10.5px] leading-snug text-[#64748B]">{entry.notes}</p>
                                ) : null}
                              </div>
                              <div className="shrink-0 text-right">
                                <p className={`text-[12.5px] font-bold tabular-nums ${amount < 0 ? 'text-[#047857]' : 'text-[#0F172A]'}`}>
                                  {amount < 0 ? '−' : '+'}{formatINR(Math.abs(amount))}
                                </p>
                                <p className="mt-0.5 text-[10px] tabular-nums text-[#64748B]">
                                  Balance {formatINR(Number(entry.balance) || 0)}
                                </p>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="rounded-xl border border-dashed border-[#CBD5E1] bg-white px-4 py-6 text-center">
                      <Wallet className="mx-auto h-5 w-5 text-[#94A3B8]" />
                      <p className="mt-2 text-[12px] font-semibold text-[#334155]">No ledger entries yet</p>
                      <p className="mt-1 text-[11px] text-[#64748B]">
                        No vehicle-hire obligations or vendor payments are recorded against this owner.
                      </p>
                    </div>
                  )}

                  <p className="text-[10px] leading-snug text-[#94A3B8]">
                    Read-only owner ledger from GET /api/admin/vehicle-owners/{owner.owner_id}/ledger. Vendor payouts are persisted via POST /api/admin/finance/vendor-payments (FinancePostingService) and are recorded as real FinancialTransaction rows.
                  </p>
                </>
              ) : null}
            </div>
          ) : null}

          {tab === 'applications' ? (
            <div className="min-w-0 space-y-3">
              {detailError ? (
                <InlineError error={detailError} onRetry={retryAll} title="Owner profile could not be refreshed" />
              ) : null}
              {loading && !detail ? (
                <div className="space-y-2">
                  {[0, 1].map((i) => (
                    <div key={i} className="rounded-xl border border-[#E2E8F0] bg-white p-3">
                      <LoadingSkeleton className="h-4 w-28" />
                      <LoadingSkeleton className="mt-2 h-3 w-40" />
                    </div>
                  ))}
                </div>
              ) : applications.length === 0 ? (
                <div className="rounded-xl border border-dashed border-[#CBD5E1] bg-white px-4 py-6 text-center">
                  <FileText className="mx-auto h-5 w-5 text-[#94A3B8]" />
                  <p className="mt-2 text-[12px] font-semibold text-[#334155]">No pending applications linked to this owner</p>
                  <p className="mt-1 text-[11px] text-[#64748B]">All partner applications can be reviewed in the Applications tab.</p>
                </div>
              ) : (
                <div className="min-w-0 space-y-2">
                  {applications.map((app) => (
                    <div key={app.application_id} className="min-w-0 rounded-xl border border-[#E2E8F0] bg-white p-3">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="truncate text-[12.5px] font-bold text-[#0F172A]">
                            {app.first_name} {app.last_name}
                          </p>
                          <p className="mt-0.5 font-mono text-[10.5px] font-semibold text-[#2563EB]">{app.application_code || `#${app.application_id}`}</p>
                          <p className="mt-0.5 break-words text-[10.5px] text-[#64748B]">
                            {applicationTypeLabel(app.partnership_type)}
                            {app.city ? ` · ${app.city}` : ''}
                            {app.phone ? ` · ${formatMobile(app.phone)}` : ''}
                          </p>
                        </div>
                        <Badge
                          bg={String(app.status).toLowerCase() === 'pending' ? '#FEF3C7' : '#ECFDF5'}
                          text={String(app.status).toLowerCase() === 'pending' ? '#92400E' : '#047857'}
                          border={String(app.status).toLowerCase() === 'pending' ? '#FDE68A' : '#A7F3D0'}
                        >
                          {String(app.status || 'unknown')}
                        </Badge>
                      </div>
                      <p className="mt-1 text-[10px] text-[#94A3B8]">Submitted {app.created_at ? formatDate(app.created_at) : '—'}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : null}
        </div>
      </aside>
    </div>
  );
}
