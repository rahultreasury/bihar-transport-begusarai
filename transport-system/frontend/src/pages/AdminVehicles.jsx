import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  ExternalLink,
  LayoutGrid,
  List,
  MoreHorizontal,
  Pencil,
  Phone,
  Plus,
  RefreshCw,
  Search,
  ShieldAlert,
  Truck,
  UserPlus,
  X,
} from 'lucide-react';

import { adminAPI } from '../services/api';
import AdminShell from '../components/admin-premium/layout/AdminShell';
import VehicleRegisterModal from '../components/admin-premium/vehicles/VehicleRegisterModal';
import FleetReadinessBar from '../components/admin-premium/fleet/FleetReadinessBar';
import FleetKpiCards from '../components/admin-premium/fleet/FleetKpiCards';
import DocumentDots from '../components/admin-premium/fleet/DocumentDots';
import QuickPairModal from '../components/admin-premium/fleet/QuickPairModal';
import TripPickerForHireModal from '../components/admin-premium/fleet/TripPickerForHireModal';
import VehicleDetailDrawer from '../components/admin-premium/fleet/VehicleDetailDrawer';
import {
  broadcastDataChange,
  useCrossPageSync,
} from '../hooks/useCrossPageSync';
import {
  copyText,
  downloadCsv,
  formatDate,
  formatMobile,
  formatPlate,
  getErrorMessage,
  normalizeMobile,
  ownerDisplayName,
  readinessMeta,
  useDebouncedValue,
  vehicleReadiness,
  vehicleSizeLabel,
  vehicleTypeLabel,
} from '../components/admin-premium/fleet/fleetUtils';

const ITEMS_PER_PAGE = 20;

const CHIPS = [
  { key: '', label: 'All' },
  { key: 'READY_TO_HIRE', label: 'Ready to Hire' },
  { key: 'match_available', label: 'Match Available' },
  { key: 'NEEDS_DRIVER', label: 'Needs Driver' },
  { key: 'ON_TRIP', label: 'On Trip' },
  { key: 'doc_expiring', label: 'Doc Expiring / Expired' },
  { key: 'missing_capacity', label: 'Missing Capacity' },
  { key: 'INACTIVE', label: 'Inactive' },
];

const TYPE_FALLBACK = ['Truck', 'Pickup', 'Tempo', 'Container', 'Trailer', 'Other'];

function parsePage(value) {
  const parsed = Number.parseInt(value, 10);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : 1;
}

function activeKpiFromStatus(status) {
  const key = String(status || '').toUpperCase();
  if (!key) return 'all';
  if (key === 'READY_TO_HIRE' || key === 'ON_TRIP' || key === 'NEEDS_DRIVER') return key;
  if (key === 'DOC_ALERT' || key === 'INACTIVE' || key === 'DOC_ALERT_OR_INACTIVE') return 'DOC_ALERT_OR_INACTIVE';
  return null;
}

function ReadinessPill({ row }) {
  const readiness = vehicleReadiness(row);
  const meta = readinessMeta(readiness.state, 'vehicle');
  const reasons = Array.isArray(readiness.readiness_reasons)
    ? readiness.readiness_reasons.map((r) => r.label).filter(Boolean)
    : [];
  return (
    <span
      className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2 py-1 text-[10.5px] font-bold leading-none"
      style={{ backgroundColor: meta.bg, borderColor: meta.border, color: meta.text }}
      title={reasons.length ? reasons.join(' · ') : meta.label}
    >
      <span className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ backgroundColor: meta.dot }} />
      {readiness.state_label || meta.label}
    </span>
  );
}

function CopyTel({ value }) {
  const mobile = normalizeMobile(value);
  if (!mobile) return null;
  return (
    <span className="inline-flex items-center gap-0.5">
      <button
        type="button"
        onClick={(e) => { e.stopPropagation(); copyText(mobile); }}
        className="rounded p-0.5 text-[#64748B] transition-colors hover:bg-[#F1F5F9] hover:text-[#0F172A]"
        aria-label={`Copy mobile ${formatMobile(mobile)}`}
        title="Copy mobile"
      >
        <Copy className="h-3 w-3" />
      </button>
      <a
        href={`tel:${mobile}`}
        onClick={(e) => e.stopPropagation()}
        className="rounded p-0.5 text-[#64748B] transition-colors hover:bg-[#F1F5F9] hover:text-[#0F172A]"
        aria-label={`Call ${formatMobile(mobile)}`}
        title="Call"
      >
        <ExternalLink className="h-3 w-3" />
      </a>
    </span>
  );
}

function SizeCell({ row, onAddSize }) {
  const size = vehicleSizeLabel(row);
  if (size) return <span className="text-[11px] text-[#64748B]">{size}</span>;
  return (
    <button
      type="button"
      onClick={(e) => { e.stopPropagation(); onAddSize(row); }}
      className="mt-0.5 inline-flex items-center gap-1 rounded-md border border-[#FDE68A] bg-[#FEF3C7] px-1.5 py-0.5 text-[10px] font-bold text-[#92400E] transition-colors hover:bg-[#FDE68A]"
      title="Add vehicle capacity/body size"
    >
      <AlertTriangle className="h-2.5 w-2.5" /> Add size
    </button>
  );
}

function OwnerCell({ row, onAddMobile }) {
  const name = row.owner_name || ownerDisplayName(row);
  const mobile = row.owner_mobile || row.owner_phone || '';
  return (
    <div className="min-w-0 max-w-[190px]">
      <p className="truncate text-[12px] font-semibold text-[#0F172A]" title={name || 'Owner not linked'}>
        {name || <span className="text-[#94A3B8]">Owner not linked</span>}
      </p>
      <div className="mt-0.5 flex flex-wrap items-center gap-x-1 gap-y-0.5 text-[11px] text-[#64748B]">
        {mobile ? (
          <span className="inline-flex items-center gap-0.5 tabular-nums">
            <Phone className="h-2.5 w-2.5" />
            {formatMobile(mobile)}
            <CopyTel value={mobile} />
          </span>
        ) : row.owner_id ? (
          <button
            type="button"
            onClick={(e) => { e.stopPropagation(); onAddMobile(row); }}
            className="inline-flex items-center gap-1 rounded-md border border-[#FDE68A] bg-[#FEF3C7] px-1.5 py-0.5 text-[10px] font-bold text-[#92400E] hover:bg-[#FDE68A]"
          >
            <AlertTriangle className="h-2.5 w-2.5" /> Add mobile
          </button>
        ) : (
          <span className="text-[#94A3B8]">No owner</span>
        )}
        {row.owner_type ? (
          <span className="rounded bg-[#F1F5F9] px-1 py-0.5 text-[9px] font-semibold uppercase tracking-wide text-[#64748B]">
            {String(row.owner_type).replace(/_/g, ' ')}
          </span>
        ) : null}
      </div>
    </div>
  );
}

function DriverCell({ row, onAssign, onInspect }) {
  const hasDriver = Boolean(row.driver_id || row.driver_name);
  if (hasDriver) {
    const mobile = row.driver_mobile || row.driver_phone || '';
    return (
      <div className="min-w-0 max-w-[190px]">
        <p className="truncate text-[12px] font-semibold text-[#0F172A]">
          {row.driver_name || '—'}
          {row.driver_code ? <span className="ml-1 font-mono text-[10px] font-semibold text-[#64748B]">{row.driver_code}</span> : null}
        </p>
        <div className="mt-0.5 flex items-center gap-1 text-[11px] text-[#64748B] tabular-nums">
          {mobile ? (
            <>
              {formatMobile(mobile)}
              <CopyTel value={mobile} />
            </>
          ) : (
            <button
              type="button"
              onClick={(e) => { e.stopPropagation(); onInspect(row); }}
              className="rounded-md border border-[#FDE68A] bg-[#FEF3C7] px-1.5 py-0.5 text-[10px] font-bold text-[#92400E] hover:bg-[#FDE68A]"
            >
              Add driver mobile
            </button>
          )}
        </div>
      </div>
    );
  }
  const suggestion = row.suggested_driver;
  const sameOwnerMatch = Boolean(suggestion && suggestion._pair_match?.same_owner !== false);
  return (
    <div className="min-w-0">
      <button
        type="button"
        onClick={(e) => { e.stopPropagation(); onAssign(row); }}
        className="inline-flex items-center gap-1 rounded-lg border border-[#FDE68A] bg-[#FEF3C7] px-2 py-1 text-[11px] font-bold text-[#92400E] transition-colors hover:bg-[#FDE68A]"
      >
        <UserPlus className="h-3 w-3" /> Assign Driver
      </button>
      {suggestion ? (
        <p className="mt-1 max-w-[180px] truncate text-[10.5px] text-[#64748B]" title={suggestion.driver_name || ''}>
          <span
            className={`mr-1 inline-flex items-center rounded-full border px-1.5 py-0.5 text-[9px] font-bold ${
              sameOwnerMatch
                ? 'border-[#A7F3D0] bg-[#ECFDF5] text-[#047857]'
                : 'border-[#FDE68A] bg-[#FEF3C7] text-[#92400E]'
            }`}
          >
            {sameOwnerMatch ? 'Same-owner match' : 'Cross-owner free'}
          </span>
          {suggestion.driver_name || 'Free driver'}
        </p>
      ) : null}
    </div>
  );
}

function TripCell({ row }) {
  const trip = row.active_trip;
  if (trip?.trip_id) {
    return (
      <div className="min-w-0">
        <Link
          to={`/admin/trips/${trip.trip_id}`}
          onClick={(e) => e.stopPropagation()}
          className="inline-flex items-center gap-1 font-mono text-[11.5px] font-bold text-[#2563EB] hover:underline"
        >
          {trip.trip_number || `Trip #${trip.trip_id}`}
          <ExternalLink className="h-2.5 w-2.5" />
        </Link>
        <p className="mt-0.5 text-[10.5px] text-[#64748B] tabular-nums">
          {formatDate(trip.trip_date) || trip.status || 'Active'}
        </p>
      </div>
    );
  }
  const stamp = row.updated_at || row.created_at;
  return (
    <div className="min-w-0">
      <p className="text-[11.5px] font-medium text-[#475569] tabular-nums">{formatDate(stamp) || '—'}</p>
      <p className="mt-0.5 text-[10px] text-[#94A3B8]">Last active</p>
    </div>
  );
}

function RowMenu({ row, onInspect, onPair, onDocs, onToggleStatus, busy }) {
  const close = (event) => event.currentTarget.closest('details')?.removeAttribute('open');
  const isInactive = vehicleReadiness(row).state === 'INACTIVE';
  return (
    <details className="relative inline-block text-left">
      <summary
        className="flex h-8 w-8 cursor-pointer list-none items-center justify-center rounded-lg border border-[#E2E8F0] bg-white text-[#64748B] transition-colors hover:border-[#CBD5E1] hover:bg-[#F8FAFC] hover:text-[#0F172A] [&::-webkit-details-marker]:hidden"
        aria-label={`More actions for ${formatPlate(row.vehicle_number)}`}
      >
        <MoreHorizontal className="h-4 w-4" />
      </summary>
      <div className="absolute right-0 top-full z-30 mt-1 w-48 overflow-hidden rounded-xl border border-[#E2E8F0] bg-white py-1 shadow-[0_18px_40px_-16px_rgba(15,23,42,0.35)]">
        <button
          type="button"
          onClick={(e) => { close(e); onInspect(row); }}
          className="flex w-full items-center gap-2 px-3 py-2 text-left text-[12px] font-medium text-[#334155] hover:bg-[#F8FAFC]"
        >
          <Pencil className="h-3.5 w-3.5 text-[#64748B]" /> Edit vehicle
        </button>
        <button
          type="button"
          onClick={(e) => { close(e); onPair(row); }}
          className="flex w-full items-center gap-2 px-3 py-2 text-left text-[12px] font-medium text-[#334155] hover:bg-[#F8FAFC]"
        >
          <UserPlus className="h-3.5 w-3.5 text-[#64748B]" /> {row.driver_id ? 'Pair / Swap driver' : 'Pair driver'}
        </button>
        <button
          type="button"
          onClick={(e) => { close(e); onDocs(row); }}
          className="flex w-full items-center gap-2 px-3 py-2 text-left text-[12px] font-medium text-[#334155] hover:bg-[#F8FAFC]"
        >
          <ShieldAlert className="h-3.5 w-3.5 text-[#64748B]" /> Documents / Renew
        </button>
        <div className="my-1 border-t border-[#F1F5F9]" />
        <button
          type="button"
          disabled={busy}
          onClick={(e) => { close(e); onToggleStatus(row); }}
          className={`flex w-full items-center gap-2 px-3 py-2 text-left text-[12px] font-semibold transition-colors disabled:opacity-50 ${
            isInactive
              ? 'text-[#047857] hover:bg-[#ECFDF5]'
              : 'text-[#B91C1C] hover:bg-[#FEF2F2]'
          }`}
        >
          {isInactive ? <CheckCircle2 className="h-3.5 w-3.5" /> : <X className="h-3.5 w-3.5" />}
          {isInactive ? 'Reactivate vehicle' : 'Deactivate vehicle'}
        </button>
      </div>
    </details>
  );
}

export default function AdminVehicles() {
  const [searchParams, setSearchParams] = useSearchParams();
  const queryKey = searchParams.toString();

  const [vehicles, setVehicles] = useState([]);
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(true);
  const [statsLoading, setStatsLoading] = useState(true);
  const [error, setError] = useState('');
  const [statsError, setStatsError] = useState('');
  const [pagination, setPagination] = useState({ page: 1, limit: ITEMS_PER_PAGE, total: 0, pages: 0 });

  const [search, setSearch] = useState(() => searchParams.get('search') || '');
  const debouncedSearch = useDebouncedValue(search, 300);
  const [statusFilter, setStatusFilter] = useState(() => searchParams.get('status') || '');
  const [typeFilter, setTypeFilter] = useState(() => searchParams.get('type') || '');
  const [ownerFilter, setOwnerFilter] = useState(() => searchParams.get('owner_id') || '');
  const [driverFilter, setDriverFilter] = useState(() => searchParams.get('driver_id') || '');
  const [docFilter, setDocFilter] = useState(() => searchParams.get('document_status') || '');
  const [page, setPage] = useState(() => parsePage(searchParams.get('page')));
  const [viewMode, setViewMode] = useState(() => {
    try {
      return localStorage.getItem('admin-vehicles-view') === 'cards' ? 'cards' : 'table';
    } catch {
      return 'table';
    }
  });

  const [owners, setOwners] = useState([]);
  const [drivers, setDrivers] = useState([]);
  const [typeOptions, setTypeOptions] = useState(TYPE_FALLBACK);

  const [toast, setToast] = useState(null);
  const [busyId, setBusyId] = useState(null);

  const [showRegister, setShowRegister] = useState(false);
  const [quickPair, setQuickPair] = useState({ open: false, focusIds: [] });
  const [inspectId, setInspectId] = useState(null);
  const [tripPicker, setTripPicker] = useState({ open: false, vehicleId: null, driverId: null, label: '', driverLabel: '' });

  const requestRef = useRef(0);
  const optionsLoadedRef = useRef(false);
  const skipUrlWriteRef = useRef(false);

  /* ── URL ↔ state sync ─────────────────────────────────────────────────── */
  useEffect(() => {
    const p = new URLSearchParams(queryKey);
    const next = {
      search: p.get('search') || '',
      status: p.get('status') || '',
      type: p.get('type') || '',
      owner: p.get('owner_id') || '',
      driver: p.get('driver_id') || '',
      doc: p.get('document_status') || '',
      page: parsePage(p.get('page')),
    };
    skipUrlWriteRef.current = true;
    setSearch((prev) => (prev === next.search ? prev : next.search));
    setStatusFilter((prev) => (prev === next.status ? prev : next.status));
    setTypeFilter((prev) => (prev === next.type ? prev : next.type));
    setOwnerFilter((prev) => (prev === next.owner ? prev : next.owner));
    setDriverFilter((prev) => (prev === next.driver ? prev : next.driver));
    setDocFilter((prev) => (prev === next.doc ? prev : next.doc));
    setPage((prev) => (prev === next.page ? prev : next.page));
  }, [queryKey]);

  useEffect(() => {
    if (skipUrlWriteRef.current) {
      skipUrlWriteRef.current = false;
      return;
    }
    const next = new URLSearchParams();
    if (debouncedSearch.trim()) next.set('search', debouncedSearch.trim());
    if (statusFilter) next.set('status', statusFilter);
    if (typeFilter) next.set('type', typeFilter);
    if (ownerFilter) next.set('owner_id', ownerFilter);
    if (driverFilter) next.set('driver_id', driverFilter);
    if (docFilter) next.set('document_status', docFilter);
    if (page > 1) next.set('page', String(page));
    const nextKey = next.toString();
    if (nextKey !== queryKey) {
      setSearchParams(next, { replace: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debouncedSearch, statusFilter, typeFilter, ownerFilter, driverFilter, docFilter, page]);

  /* ── Toast auto-dismiss ───────────────────────────────────────────────── */
  useEffect(() => {
    if (!toast) return undefined;
    const timer = setTimeout(() => setToast(null), 4200);
    return () => clearTimeout(timer);
  }, [toast]);

  const showToast = useCallback((message, type = 'success') => {
    setToast({ message, type });
  }, []);

  /* ── Data loaders ─────────────────────────────────────────────────────── */
  const fetchStats = useCallback(async ({ silent = false } = {}) => {
    if (!silent) setStatsLoading(true);
    setStatsError('');
    try {
      const res = await adminAPI.getVehicleStats();
      const payload = res?.data;
      if (!payload?.success) throw new Error(payload?.message || 'Could not load vehicle KPIs');
      setStats(payload.data || null);
    } catch (err) {
      setStatsError(getErrorMessage(err, 'Could not load vehicle KPIs'));
      if (silent) {
        // Keep previous stats visible on transient cross-page refresh errors.
      }
    } finally {
      if (!silent) setStatsLoading(false);
    }
  }, []);

  const fetchVehicles = useCallback(async ({ silent = false } = {}) => {
    const reqId = ++requestRef.current;
    if (!silent) setLoading(true);
    setError('');
    try {
      const params = {
        page,
        limit: ITEMS_PER_PAGE,
        search: debouncedSearch.trim() || undefined,
        status: statusFilter || undefined,
        type: typeFilter || undefined,
        owner_id: ownerFilter || undefined,
        driver_id: driverFilter || undefined,
        document_status: docFilter || undefined,
      };
      const res = await adminAPI.getVehicles(params);
      if (reqId !== requestRef.current) return;
      const payload = res?.data;
      if (!payload?.success) throw new Error(payload?.message || 'Failed to fetch vehicles');
      const list = Array.isArray(payload.data) ? payload.data : [];
      setVehicles(list);
      const pg = payload.pagination || {};
      setPagination({
        page: pg.page || page,
        limit: pg.limit || ITEMS_PER_PAGE,
        total: pg.total ?? list.length,
        pages: pg.pages ?? Math.max(1, Math.ceil((pg.total ?? list.length) / ITEMS_PER_PAGE)),
      });
      const presentTypes = Array.from(new Set(list.map((v) => v.vehicle_type).filter(Boolean)));
      if (presentTypes.length) {
        setTypeOptions((prev) => Array.from(new Set([...prev, ...presentTypes])).sort((a, b) => String(a).localeCompare(String(b))));
      }
    } catch (err) {
      if (reqId !== requestRef.current) return;
      setError(getErrorMessage(err, 'Failed to load vehicles'));
      if (!silent) setVehicles([]);
    } finally {
      if (reqId === requestRef.current && !silent) setLoading(false);
    }
  }, [page, debouncedSearch, statusFilter, typeFilter, ownerFilter, driverFilter, docFilter]);

  useEffect(() => {
    fetchVehicles();
  }, [fetchVehicles]);

  useEffect(() => {
    fetchStats();
  }, [fetchStats]);

  const loadOptions = useCallback(async () => {
    if (optionsLoadedRef.current) return;
    optionsLoadedRef.current = true;
    const [ownersRes, driversRes] = await Promise.allSettled([
      adminAPI.getVehicleOwners({ limit: 100, status: 'active' }),
      adminAPI.getDrivers({ limit: 100 }),
    ]);
    if (ownersRes.status === 'fulfilled') {
      const payload = ownersRes.value?.data;
      if (payload?.success) setOwners(Array.isArray(payload.data) ? payload.data : []);
    }
    if (driversRes.status === 'fulfilled') {
      const payload = driversRes.value?.data;
      if (payload?.success) setDrivers(Array.isArray(payload.data) ? payload.data : []);
    }
  }, []);

  useEffect(() => {
    loadOptions();
  }, [loadOptions]);

  const refreshAll = useCallback((opts = {}) => {
    const { silent = true, broadcast = true } = opts;
    fetchVehicles({ silent });
    fetchStats({ silent });
    if (broadcast) broadcastDataChange('vehicles');
  }, [fetchVehicles, fetchStats]);

  useCrossPageSync({
    onChanged: useCallback(() => {
      fetchVehicles({ silent: true });
      fetchStats({ silent: true });
    }, [fetchVehicles, fetchStats]),
  });

  /* ── Filter helpers ───────────────────────────────────────────────────── */
  const applyStatus = useCallback((nextStatus) => {
    setStatusFilter(nextStatus);
    setPage(1);
  }, []);

  const activeChip = useMemo(() => {
    if (CHIPS.some((chip) => chip.key === statusFilter)) return statusFilter;
    return null;
  }, [statusFilter]);

  const activeKpiKey = useMemo(() => activeKpiFromStatus(statusFilter), [statusFilter]);

  const handleKpiSelect = useCallback((key) => {
    if (key === 'all') {
      applyStatus('');
      return;
    }
    applyStatus(activeKpiKey === key ? '' : key);
  }, [activeKpiKey, applyStatus]);

  const handleSegmentSelect = useCallback((key) => {
    applyStatus(statusFilter.toUpperCase() === String(key).toUpperCase() ? '' : key);
  }, [statusFilter, applyStatus]);

  const hasActiveFilters = Boolean(
    search.trim() || statusFilter || typeFilter || ownerFilter || driverFilter || docFilter
  );

  const clearAllFilters = useCallback(() => {
    setSearch('');
    setStatusFilter('');
    setTypeFilter('');
    setOwnerFilter('');
    setDriverFilter('');
    setDocFilter('');
    setPage(1);
  }, []);

  /* ── Derived visuals ──────────────────────────────────────────────────── */
  const statsSafe = stats || {
    total: 0,
    readyToHire: 0,
    onTrip: 0,
    needsDriver: 0,
    docAlert: 0,
    inactive: 0,
    docAlertOrInactive: 0,
    needDriverMatches: 0,
  };

  const segments = useMemo(() => [
    { key: 'READY_TO_HIRE', label: 'Ready to Hire', value: statsSafe.readyToHire || 0, color: '#10B981' },
    { key: 'NEEDS_DRIVER', label: 'Needs Driver', value: statsSafe.needsDriver || 0, color: '#F59E0B' },
    { key: 'DOC_ALERT', label: 'Doc Alert', value: statsSafe.docAlert || 0, color: '#EF4444' },
    { key: 'ON_TRIP', label: 'On Trip', value: statsSafe.onTrip || 0, color: '#2563EB' },
    { key: 'INACTIVE', label: 'Inactive', value: statsSafe.inactive || 0, color: '#94A3B8' },
  ], [statsSafe]);

  const kpiItems = useMemo(() => [
    {
      key: 'all',
      label: 'Total Vehicles',
      value: statsSafe.total || 0,
      sublabel: 'Full fleet register',
      icon: Truck,
      color: '#0B1E3B',
      bg: '#EFF6FF',
    },
    {
      key: 'READY_TO_HIRE',
      label: 'Ready to Hire',
      value: statsSafe.readyToHire || 0,
      sublabel: 'Driver paired · docs valid',
      icon: CheckCircle2,
      color: '#10B981',
      bg: '#ECFDF5',
    },
    {
      key: 'ON_TRIP',
      label: 'On Trip',
      value: statsSafe.onTrip || 0,
      sublabel: 'Currently engaged on a trip',
      icon: Activity,
      color: '#2563EB',
      bg: '#EFF6FF',
    },
    {
      key: 'NEEDS_DRIVER',
      label: 'Needs Driver',
      value: statsSafe.needsDriver || 0,
      sublabel: `${(statsSafe.needDriverMatches || 0).toLocaleString('en-IN')} match${statsSafe.needDriverMatches === 1 ? '' : 'es'} found`,
      icon: UserPlus,
      color: '#F59E0B',
      bg: '#FEF3C7',
    },
    {
      key: 'DOC_ALERT_OR_INACTIVE',
      label: 'Doc Alert / Inactive',
      value: (statsSafe.docAlert || 0) + (statsSafe.inactive || 0),
      sublabel: `${statsSafe.docAlert || 0} doc alert · ${statsSafe.inactive || 0} inactive`,
      icon: ShieldAlert,
      color: '#EF4444',
      bg: '#FEF2F2',
    },
  ], [statsSafe]);

  /* ── Actions ──────────────────────────────────────────────────────────── */
  const openQuickPair = useCallback((focusIds = []) => {
    setQuickPair({ open: true, focusIds: Array.isArray(focusIds) ? focusIds : [] });
  }, []);

  const openAssign = useCallback((row) => {
    openQuickPair([row.vehicle_id]);
  }, [openQuickPair]);

  const openInspect = useCallback((row) => {
    setInspectId(row?.vehicle_id ?? row ?? null);
  }, []);

  const openTripPicker = useCallback((row) => {
    if (!row) return;
    setTripPicker({
      open: true,
      vehicleId: row.vehicle_id,
      driverId: row.driver_id || undefined,
      label: row.vehicle_number || '',
      driverLabel: row.driver_name || '',
    });
  }, []);

  const handleToggleStatus = useCallback(async (row) => {
    if (!row || busyId) return;
    const isInactive = vehicleReadiness(row).state === 'INACTIVE';
    if (!isInactive) {
      const ok = typeof window !== 'undefined'
        ? window.confirm(`Deactivate ${formatPlate(row.vehicle_number)}? It will stop appearing in ready-to-hire picks until reactivated.`)
        : true;
      if (!ok) return;
    }
    setBusyId(row.vehicle_id);
    try {
      const res = await adminAPI.updateVehicle(row.vehicle_id, {
        current_status: isInactive ? 'available' : 'inactive',
      });
      if (res?.data?.success === false) throw new Error(res.data.message || 'Update failed');
      showToast(isInactive ? 'Vehicle reactivated' : 'Vehicle deactivated');
      refreshAll({ silent: true, broadcast: true });
    } catch (err) {
      showToast(getErrorMessage(err, 'Could not update vehicle status'), 'error');
    } finally {
      setBusyId(null);
    }
  }, [busyId, showToast, refreshAll]);

  const handleExportCsv = useCallback(() => {
    if (!vehicles.length) {
      showToast('No vehicles on this page to export', 'error');
      return;
    }
    const columns = [
      { label: 'Vehicle ID', value: (v) => v.vehicle_id },
      { label: 'Vehicle Number', value: (v) => formatPlate(v.vehicle_number) },
      { label: 'Type', value: (v) => vehicleTypeLabel(v.vehicle_type) },
      { label: 'Size', value: (v) => vehicleSizeLabel(v) },
      { label: 'Owner', value: (v) => v.owner_name || '' },
      { label: 'Owner Mobile', value: (v) => formatMobile(v.owner_mobile || v.owner_phone) },
      { label: 'Driver', value: (v) => v.driver_name || '' },
      { label: 'Driver Mobile', value: (v) => formatMobile(v.driver_mobile || v.driver_phone) },
      { label: 'Readiness', value: (v) => vehicleReadiness(v).state_label || '' },
      { label: 'Ready State', value: (v) => vehicleReadiness(v).state || '' },
      { label: 'Documents', value: (v) => (v.document_matrix || []).map((d) => `${d.key}:${d.status}`).join(' | ') },
      { label: 'Active Trip', value: (v) => v.active_trip?.trip_number || v.active_trip?.trip_id || '' },
      { label: 'Last Active', value: (v) => formatDate(v.updated_at || v.created_at) },
    ];
    downloadCsv(`vehicles-page-${pagination.page}.csv`, columns, vehicles);
    showToast(`Exported ${vehicles.length} vehicle${vehicles.length === 1 ? '' : 's'}`);
  }, [vehicles, pagination.page, showToast]);

  const handleRegisterSuccess = useCallback(() => {
    showToast('Vehicle registered');
    refreshAll({ silent: true, broadcast: true });
  }, [showToast, refreshAll]);

  const toggleView = useCallback((mode) => {
    setViewMode(mode);
    try {
      localStorage.setItem('admin-vehicles-view', mode);
    } catch {
      // ignore storage failures
    }
  }, []);

  const totalPages = Math.max(1, pagination.pages || 1);
  const goToPage = useCallback((next) => {
    const safe = Math.min(Math.max(1, next), totalPages);
    setPage(safe);
  }, [totalPages]);

  return (
    <AdminShell fullBleed>
      <div className="min-h-[calc(100vh-64px)] w-full min-w-0 max-w-full overflow-x-hidden bg-[#EEF2F7]">
        <div className="mx-auto w-full min-w-0 max-w-[1680px] px-4 pb-8 pt-4 sm:px-6 lg:px-8 lg:pb-10 lg:pt-5">
          <div className="min-w-0 max-w-full space-y-4">

            {/* Inner header */}
            <header className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="text-[24px] font-bold leading-tight tracking-[-0.025em] text-[#0F172A]">Vehicles</h1>
                  <span className="inline-flex items-center gap-1 rounded-full border border-[#E2E8F0] bg-white px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.08em] text-[#475569]">
                    <span className="h-1.5 w-1.5 rounded-full bg-[#10B981]" />
                    Fleet console
                  </span>
                </div>
                <p className="mt-1 text-[12.5px] text-[#64748B] tabular-nums">
                  {stats
                    ? `${Number(stats.total || 0).toLocaleString('en-IN')} vehicles · ${Number(stats.readyToHire || 0).toLocaleString('en-IN')} ready to hire · ${Number(stats.needsDriver || 0).toLocaleString('en-IN')} need a driver`
                    : 'Live fleet readiness, owner-aware pairing and document compliance.'}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => openQuickPair([])}
                  className="inline-flex h-9 items-center gap-2 rounded-[10px] bg-[#0B1E3B] px-3.5 text-[12px] font-bold text-white shadow-[0_4px_12px_-6px_rgba(11,30,59,0.65)] transition-colors hover:bg-[#14325B]"
                >
                  <UserPlus className="h-3.5 w-3.5 text-[#FCD34D]" />
                  Quick Pair (<span className="tabular-nums">{Number(statsSafe.needDriverMatches || 0).toLocaleString('en-IN')}</span>)
                </button>
                <button
                  type="button"
                  onClick={handleExportCsv}
                  className="inline-flex h-9 items-center gap-1.5 rounded-[10px] border border-[#CBD5E1] bg-white px-3.5 text-[12px] font-semibold text-[#334155] transition-colors hover:border-[#94A3B8] hover:bg-[#F8FAFC]"
                >
                  <Download className="h-3.5 w-3.5" /> Export CSV
                </button>
                <button
                  type="button"
                  onClick={() => setShowRegister(true)}
                  className="inline-flex h-9 items-center gap-1.5 rounded-[10px] bg-[#F59E0B] px-3.5 text-[12px] font-bold text-[#0B1E3B] shadow-[0_4px_12px_-4px_rgba(245,158,11,0.65)] transition-colors hover:bg-[#D97706] hover:text-white"
                >
                  <Plus className="h-4 w-4" /> Register Resource
                </button>
              </div>
            </header>

            {statsError ? (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#FDE68A] bg-[#FEF3C7] px-3 py-2 text-[12px] font-medium text-[#92400E]">
                <span className="inline-flex items-center gap-1.5">
                  <AlertTriangle className="h-3.5 w-3.5 shrink-0" /> KPI counts unavailable: {statsError}
                </span>
                <button
                  type="button"
                  onClick={() => fetchStats()}
                  className="inline-flex items-center gap-1 rounded-lg border border-[#FDE68A] bg-white px-2.5 py-1 text-[11px] font-bold text-[#92400E] hover:bg-[#FFFBEB]"
                >
                  <RefreshCw className="h-3 w-3" /> Retry
                </button>
              </div>
            ) : null}

            {/* Readiness strip */}
            <FleetReadinessBar
              title="Vehicle readiness"
              subtitle="Mutually exclusive buckets — click any segment to filter the table."
              segments={segments}
              total={statsSafe.total || 0}
              loading={statsLoading && !stats}
              activeSegment={['READY_TO_HIRE', 'NEEDS_DRIVER', 'DOC_ALERT', 'ON_TRIP', 'INACTIVE'].includes(String(statusFilter).toUpperCase()) ? String(statusFilter).toUpperCase() : null}
              onSelectSegment={handleSegmentSelect}
            />

            {/* KPI cards */}
            <FleetKpiCards
              items={kpiItems}
              loading={statsLoading && !stats}
              activeKey={activeKpiKey}
              onSelect={handleKpiSelect}
            />

            {/* Toolbar */}
            <section className="min-w-0 max-w-full rounded-2xl border border-[#E2E8F0] bg-white p-3 shadow-[0_1px_2px_rgba(15,23,42,0.04)] sm:p-4">
              <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
                <div className="relative min-w-0 w-full xl:max-w-[360px]">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#94A3B8]" />
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => { setSearch(e.target.value); setPage(1); }}
                    placeholder="Search plate, type, owner, mobile or driver…"
                    className="h-10 w-full rounded-[10px] border border-[#CBD5E1] bg-white pl-9 pr-9 text-[13px] text-[#0F172A] placeholder:text-[#94A3B8] focus:border-[#2563EB] focus:outline-none focus:ring-4 focus:ring-[#2563EB]/10"
                    aria-label="Search vehicles"
                  />
                  {search ? (
                    <button
                      type="button"
                      onClick={() => { setSearch(''); setPage(1); }}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-1 text-[#94A3B8] hover:bg-slate-100 hover:text-[#0F172A]"
                      aria-label="Clear search"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  ) : null}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <div className="flex items-center rounded-[10px] border border-[#CBD5E1] bg-white p-0.5">
                    <button
                      type="button"
                      onClick={() => toggleView('table')}
                      aria-pressed={viewMode === 'table'}
                      className={`inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-[11.5px] font-semibold transition-colors ${
                        viewMode === 'table' ? 'bg-[#0B1E3B] text-white' : 'text-[#475569] hover:bg-[#F8FAFC]'
                      }`}
                    >
                      <List className="h-3.5 w-3.5" /> Table
                    </button>
                    <button
                      type="button"
                      onClick={() => toggleView('cards')}
                      aria-pressed={viewMode === 'cards'}
                      className={`inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-[11.5px] font-semibold transition-colors ${
                        viewMode === 'cards' ? 'bg-[#0B1E3B] text-white' : 'text-[#475569] hover:bg-[#F8FAFC]'
                      }`}
                    >
                      <LayoutGrid className="h-3.5 w-3.5" /> Cards
                    </button>
                  </div>

                  <select
                    value={typeFilter}
                    onChange={(e) => { setTypeFilter(e.target.value); setPage(1); }}
                    className="h-9 rounded-[10px] border border-[#CBD5E1] bg-white px-2.5 text-[12px] font-medium text-[#334155] focus:border-[#2563EB] focus:outline-none"
                    aria-label="Filter by vehicle type"
                  >
                    <option value="">All Types</option>
                    {typeOptions.map((t) => (
                      <option key={t} value={t}>{vehicleTypeLabel(t)}</option>
                    ))}
                  </select>

                  <select
                    value={ownerFilter}
                    onChange={(e) => { setOwnerFilter(e.target.value); setPage(1); }}
                    className="h-9 max-w-[170px] rounded-[10px] border border-[#CBD5E1] bg-white px-2.5 text-[12px] font-medium text-[#334155] focus:border-[#2563EB] focus:outline-none"
                    aria-label="Filter by owner"
                  >
                    <option value="">All Owners</option>
                    {owners.map((o) => (
                      <option key={o.owner_id} value={String(o.owner_id)}>
                        {o.company_name || o.owner_name || `Owner #${o.owner_id}`}
                      </option>
                    ))}
                  </select>

                  <select
                    value={driverFilter}
                    onChange={(e) => { setDriverFilter(e.target.value); setPage(1); }}
                    className="h-9 max-w-[170px] rounded-[10px] border border-[#CBD5E1] bg-white px-2.5 text-[12px] font-medium text-[#334155] focus:border-[#2563EB] focus:outline-none"
                    aria-label="Filter by driver"
                  >
                    <option value="">All Drivers</option>
                    {drivers.map((d) => (
                      <option key={d.driver_id} value={String(d.driver_id)}>
                        {d.driver_name || `Driver #${d.driver_id}`}
                      </option>
                    ))}
                  </select>

                  <select
                    value={docFilter}
                    onChange={(e) => { setDocFilter(e.target.value); setPage(1); }}
                    className="h-9 rounded-[10px] border border-[#CBD5E1] bg-white px-2.5 text-[12px] font-medium text-[#334155] focus:border-[#2563EB] focus:outline-none"
                    aria-label="Filter by document status"
                  >
                    <option value="">All Documents</option>
                    <option value="valid">Valid</option>
                    <option value="expiring">Expiring soon</option>
                    <option value="expired">Expired</option>
                    <option value="missing">Not recorded</option>
                  </select>

                  {hasActiveFilters ? (
                    <button
                      type="button"
                      onClick={clearAllFilters}
                      className="inline-flex h-9 items-center gap-1 rounded-[10px] border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 text-[11.5px] font-semibold text-[#475569] hover:border-[#CBD5E1] hover:text-[#0F172A]"
                    >
                      <X className="h-3 w-3" /> Clear
                    </button>
                  ) : null}
                </div>
              </div>

              {/* Chips */}
              <div className="mt-3 -mx-1 flex max-w-full items-center gap-1.5 overflow-x-auto px-1 pb-1" role="tablist" aria-label="Vehicle readiness filters">
                {CHIPS.map((chip) => {
                  const active = activeChip === chip.key && !(chip.key === '' && statusFilter && !activeChip);
                  const isActive = chip.key === ''
                    ? statusFilter === ''
                    : statusFilter === chip.key;
                  return (
                    <button
                      key={chip.key || 'all'}
                      type="button"
                      role="tab"
                      aria-selected={isActive}
                      onClick={() => applyStatus(chip.key)}
                      className={`inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-3 text-[11.5px] font-semibold transition-colors ${
                        isActive
                          ? 'border-[#0B1E3B] bg-[#0B1E3B] text-white'
                          : 'border-[#E2E8F0] bg-[#F8FAFC] text-[#475569] hover:border-[#CBD5E1] hover:text-[#0F172A]'
                      }`}
                    >
                      {chip.label}
                    </button>
                  );
                })}
              </div>
            </section>

            {/* Error banner */}
            {error ? (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-[12.5px] font-medium text-[#B91C1C]">
                <span className="inline-flex items-center gap-1.5">
                  <AlertTriangle className="h-4 w-4 shrink-0" /> {error}
                </span>
                <button
                  type="button"
                  onClick={() => fetchVehicles()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#FCA5A5] bg-white px-3 py-1.5 text-[11.5px] font-bold text-[#B91C1C] hover:bg-[#FEF2F2]"
                >
                  <RefreshCw className="h-3.5 w-3.5" /> Retry
                </button>
              </div>
            ) : null}

            {/* Loading / Empty / Data */}
            {loading && vehicles.length === 0 ? (
              <div className="rounded-2xl border border-[#E2E8F0] bg-white p-4">
                <div className="space-y-3">
                  {[0, 1, 2, 3, 4, 5].map((i) => (
                    <div key={i} className="flex items-center gap-3">
                      <div className="h-8 w-24 animate-pulse rounded-lg bg-slate-100" />
                      <div className="h-3 w-32 animate-pulse rounded bg-slate-100" />
                      <div className="h-3 w-28 animate-pulse rounded bg-slate-100" />
                      <div className="ml-auto h-7 w-20 animate-pulse rounded-lg bg-slate-100" />
                    </div>
                  ))}
                </div>
              </div>
            ) : !loading && vehicles.length === 0 ? (
              <div className="flex flex-col items-center justify-center rounded-2xl border border-[#E2E8F0] bg-white px-4 py-14 text-center">
                <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[#EFF6FF] text-[#2563EB]">
                  <Truck className="h-7 w-7" />
                </span>
                <p className="mt-3 text-[15px] font-bold text-[#0F172A]">
                  {hasActiveFilters ? 'No vehicles match these filters' : 'No vehicles registered yet'}
                </p>
                <p className="mt-1 max-w-md text-[12px] text-[#64748B]">
                  {hasActiveFilters
                    ? 'Try clearing a filter or chip to see the full fleet register.'
                    : 'Register a vehicle under a transport owner to start tracking readiness and pairing.'}
                </p>
                {hasActiveFilters ? (
                  <button
                    type="button"
                    onClick={clearAllFilters}
                    className="mt-4 inline-flex items-center gap-1.5 rounded-lg border border-[#CBD5E1] bg-white px-3.5 py-2 text-[12px] font-semibold text-[#334155] hover:bg-[#F8FAFC]"
                  >
                    <X className="h-3.5 w-3.5" /> Clear filters
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setShowRegister(true)}
                    className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-[#F59E0B] px-3.5 py-2 text-[12px] font-bold text-[#0B1E3B] hover:bg-[#D97706] hover:text-white"
                  >
                    <Plus className="h-4 w-4" /> Register Resource
                  </button>
                )}
              </div>
            ) : viewMode === 'cards' ? (
              <div className={`grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3 ${loading ? 'opacity-60 transition-opacity' : ''}`}>
                {vehicles.map((row) => (
                  <VehicleCard
                    key={row.vehicle_id}
                    row={row}
                    onInspect={() => openInspect(row)}
                    onAssign={() => openAssign(row)}
                    onAddSize={() => openInspect(row)}
                    onHire={() => openTripPicker(row)}
                    onToggle={() => handleToggleStatus(row)}
                    busy={busyId === row.vehicle_id}
                  />
                ))}
              </div>
            ) : (
              <div className="min-w-0 max-w-full overflow-hidden rounded-2xl border border-[#E2E8F0] bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
                <div className="max-w-full overflow-x-auto">
                  <table className={`w-full min-w-[1180px] border-collapse text-left ${loading ? 'opacity-60 transition-opacity' : ''}`}>
                    <thead>
                      <tr className="border-b border-[#E2E8F0] bg-[#F8FAFC]">
                        {['Vehicle', 'Owner / Vendor', 'Driver', 'Status', 'Documents', 'Last Active / Trip', 'Actions'].map((label) => (
                          <th
                            key={label}
                            scope="col"
                            className="whitespace-nowrap px-4 py-2.5 text-[10px] font-bold uppercase tracking-[0.08em] text-[#64748B]"
                          >
                            {label}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#F1F5F9]">
                      {vehicles.map((row) => {
                        const readiness = vehicleReadiness(row);
                        const isInactive = readiness.state === 'INACTIVE';
                        return (
                          <tr key={row.vehicle_id} className="align-top transition-colors hover:bg-[#F8FAFC]">
                            <td className="px-4 py-3">
                              <button
                                type="button"
                                onClick={() => openInspect(row)}
                                className="font-mono text-[13px] font-bold tracking-[0.02em] text-[#0F172A] hover:text-[#2563EB] hover:underline"
                                title={`Inspect ${formatPlate(row.vehicle_number)}`}
                              >
                                {formatPlate(row.vehicle_number)}
                              </button>
                              <p className="mt-0.5 max-w-[200px] truncate text-[11.5px] text-[#334155]">
                                {vehicleTypeLabel(row.vehicle_type) || 'Type not set'}
                                {row.vehicle_name ? ` · ${row.vehicle_name}` : ''}
                              </p>
                              <SizeCell row={row} onAddSize={openInspect} />
                            </td>
                            <td className="px-4 py-3">
                              <OwnerCell row={row} onAddMobile={openInspect} />
                            </td>
                            <td className="px-4 py-3">
                              <DriverCell row={row} onAssign={openAssign} onInspect={openInspect} />
                            </td>
                            <td className="px-4 py-3">
                              <ReadinessPill row={row} />
                              {readiness.missing_capacity ? (
                                <p className="mt-1 text-[10px] font-semibold text-[#92400E]">Size missing</p>
                              ) : null}
                            </td>
                            <td className="px-4 py-3">
                              <DocumentDots
                                documents={row.document_matrix}
                                vehicle={row}
                                readiness={readiness}
                              />
                              <p className="mt-1 text-[10px] text-[#94A3B8]">RC · INS · FIT · PMT · PUC</p>
                            </td>
                            <td className="px-4 py-3">
                              <TripCell row={row} />
                            </td>
                            <td className="px-4 py-3">
                              <div className="flex items-center gap-1.5">
                                {readiness.state === 'ON_TRIP' ? (
                                  <>
                                    {readiness.driverMissingOnTrip ? (
                                      <button
                                        type="button"
                                        onClick={() => openTripPicker(row)}
                                        title="This vehicle is on an active trip but has no driver paired. Click to attach a driver."
                                        className="inline-flex h-8 items-center gap-1 whitespace-nowrap rounded-lg bg-[#F59E0B] px-2.5 text-[11.5px] font-bold text-[#0B1E3B] transition-colors hover:bg-[#D97706]"
                                      >
                                        + Attach Driver <ArrowRight className="h-3 w-3" />
                                      </button>
                                    ) : (
                                      <button
                                        type="button"
                                        disabled
                                        className="inline-flex h-8 items-center gap-1 whitespace-nowrap rounded-lg bg-slate-200 px-2.5 text-[11.5px] font-bold text-slate-500 cursor-not-allowed"
                                        title={`On trip ${readiness.active_trip?.trip_number || readiness.active_trip?.trip_id || 'active trip'}`}
                                      >
                                        <span className="inline-flex items-center gap-1">
                                          <Activity className="h-3 w-3" /> On Trip
                                        </span>
                                      </button>
                                    )}
                                    {readiness.active_trip?.trip_id && (
                                      <a
                                        href={`/admin/trips/${readiness.active_trip.trip_id}`}
                                        onClick={(e) => e.stopPropagation()}
                                        className="inline-flex h-8 items-center rounded-lg border border-[#BFDBFE] bg-[#EFF6FF] px-2.5 text-[11.5px] font-semibold text-[#1D4ED8] hover:bg-[#DBEAFE]"
                                        title="View trip"
                                      >
                                        View Trip <ExternalLink className="h-3 w-3" />
                                      </a>
                                    )}
                                  </>
                                ) : readiness.state === 'READY_TO_HIRE' ? (
                                  <button
                                    type="button"
                                    disabled={isInactive}
                                    onClick={() => openTripPicker(row)}
                                    title={isInactive ? 'Reactivate vehicle to hire it' : 'Pick a trip and use this vehicle in Vehicle Hire'}
                                    className="inline-flex h-8 items-center gap-1 whitespace-nowrap rounded-lg bg-[#0B1E3B] px-2.5 text-[11.5px] font-bold text-white transition-colors hover:bg-[#14325B] disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-400"
                                  >
                                    Hire <ArrowRight className="h-3 w-3" />
                                  </button>
                                ) : readiness.state === 'NEEDS_DRIVER' ? (
                                  <button
                                    type="button"
                                    onClick={() => openAssign(row)}
                                    title="Assign a driver first before hiring"
                                    className="inline-flex h-8 items-center gap-1 whitespace-nowrap rounded-lg border border-[#FDE68A] bg-[#FEF3C7] px-2.5 text-[11.5px] font-bold text-[#92400E] transition-colors hover:bg-[#FDE68A]"
                                  >
                                    + Assign Driver <ArrowRight className="h-3 w-3" />
                                  </button>
                                ) : readiness.state === 'DOC_ALERT' ? (
                                  <button
                                    type="button"
                                    disabled
                                    className="inline-flex h-8 items-center gap-1 whitespace-nowrap rounded-lg bg-[#FEF2F2] px-2.5 text-[11.5px] font-bold text-[#B91C1C] cursor-not-allowed"
                                    title={readiness.blocking_reasons?.map(r => r.label).join(', ') || 'Document/compliance alert — resolve before hiring'}
                                  >
                                    <ShieldAlert className="h-3 w-3" /> Doc Alert
                                  </button>
                                ) : readiness.state === 'INACTIVE' ? (
                                  <button
                                    type="button"
                                    disabled
                                    className="inline-flex h-8 items-center gap-1 whitespace-nowrap rounded-lg bg-slate-100 px-2.5 text-[11.5px] font-bold text-slate-400 cursor-not-allowed"
                                    title="Vehicle is inactive — reactivate to hire"
                                  >
                                    <X className="h-3 w-3" /> Inactive
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    disabled
                                    className="inline-flex h-8 items-center gap-1 whitespace-nowrap rounded-lg bg-slate-100 px-2.5 text-[11.5px] font-bold text-slate-400 cursor-not-allowed"
                                  >
                                    Not Ready
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => openInspect(row)}
                                  className="inline-flex h-8 items-center rounded-lg border border-[#E2E8F0] bg-white px-2.5 text-[11.5px] font-semibold text-[#334155] transition-colors hover:border-[#CBD5E1] hover:bg-[#F8FAFC]"
                                >
                                  Inspect
                                </button>
                                <RowMenu
                                  row={row}
                                  busy={busyId === row.vehicle_id}
                                  onInspect={openInspect}
                                  onPair={openAssign}
                                  onDocs={openInspect}
                                  onToggleStatus={handleToggleStatus}
                                />
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* Pagination */}
            {!loading && vehicles.length > 0 ? (
              <div className="flex flex-col gap-2 rounded-2xl border border-[#E2E8F0] bg-white px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
                <p className="text-[11.5px] text-[#64748B] tabular-nums">
                  Showing <span className="font-bold text-[#0F172A]">{vehicles.length}</span> of{' '}
                  <span className="font-bold text-[#0F172A]">{Number(pagination.total || 0).toLocaleString('en-IN')}</span> vehicles
                  {loading ? ' · refreshing…' : ''}
                </p>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={page <= 1}
                    onClick={() => goToPage(page - 1)}
                    className="inline-flex h-8 items-center gap-1 rounded-lg border border-[#CBD5E1] bg-white px-2.5 text-[11.5px] font-semibold text-[#334155] disabled:opacity-40"
                  >
                    <ChevronLeft className="h-3.5 w-3.5" /> Previous
                  </button>
                  <span className="px-1.5 text-[11.5px] text-[#64748B] tabular-nums">
                    Page {pagination.page || page} of {totalPages}
                  </span>
                  <button
                    type="button"
                    disabled={page >= totalPages}
                    onClick={() => goToPage(page + 1)}
                    className="inline-flex h-8 items-center gap-1 rounded-lg border border-[#CBD5E1] bg-white px-2.5 text-[11.5px] font-semibold text-[#334155] disabled:opacity-40"
                  >
                    Next <ChevronRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ) : null}
          </div>
        </div>
      </div>

      {/* Modals & Drawers */}
      <VehicleRegisterModal
        isOpen={showRegister}
        onClose={() => setShowRegister(false)}
        onSuccess={handleRegisterSuccess}
      />

      <QuickPairModal
        isOpen={quickPair.open}
        onClose={() => setQuickPair((p) => ({ ...p, open: false }))}
        mode="vehicles"
        focusIds={quickPair.focusIds}
        seedVehicles={vehicles}
        onCompleted={() => refreshAll({ silent: true, broadcast: true })}
      />

      <VehicleDetailDrawer
        isOpen={Boolean(inspectId)}
        vehicleId={inspectId}
        onClose={() => setInspectId(null)}
        onChanged={() => refreshAll({ silent: true, broadcast: true })}
      />

      <TripPickerForHireModal
        isOpen={tripPicker.open}
        onClose={() => setTripPicker((p) => ({ ...p, open: false }))}
        vehicleId={tripPicker.vehicleId}
        driverId={tripPicker.driverId}
        vehicleLabel={tripPicker.label}
        driverLabel={tripPicker.driverLabel}
      />

      {toast ? (
        <div
          role="status"
          className={`fixed bottom-4 right-4 z-[95] max-w-[92vw] rounded-xl border px-3.5 py-2.5 text-[12px] font-semibold shadow-lg ${
            toast.type === 'error'
              ? 'border-[#FECACA] bg-[#FEF2F2] text-[#B91C1C]'
              : 'border-[#A7F3D0] bg-[#ECFDF5] text-[#065F46]'
          }`}
        >
          {toast.message}
        </div>
      ) : null}
    </AdminShell>
  );
}

/* ── Card view ──────────────────────────────────────────────────────────── */
function VehicleCard({ row, onInspect, onAssign, onHire, onToggle, busy }) {
  const readiness = vehicleReadiness(row);
  const meta = readinessMeta(readiness.state, 'vehicle');
  const isInactive = readiness.state === 'INACTIVE';
  const mobile = row.owner_mobile || row.owner_phone || '';
  const hasDriver = Boolean(row.driver_id || row.driver_name);
  return (
    <article className="flex min-w-0 flex-col rounded-2xl border border-[#E2E8F0] bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)] transition-shadow hover:shadow-[0_10px_26px_-18px_rgba(15,23,42,0.35)]">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <button
            type="button"
            onClick={onInspect}
            className="truncate font-mono text-[14px] font-bold tracking-[0.02em] text-[#0F172A] hover:text-[#2563EB] hover:underline"
          >
            {formatPlate(row.vehicle_number)}
          </button>
          <p className="mt-0.5 truncate text-[11.5px] text-[#64748B]">
            {[vehicleTypeLabel(row.vehicle_type), vehicleSizeLabel(row), row.vehicle_name].filter(Boolean).join(' · ') || 'Specifications incomplete'}
          </p>
        </div>
        <span
          className="inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold"
          style={{ backgroundColor: meta.bg, borderColor: meta.border, color: meta.text }}
        >
          <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: meta.dot }} />
          {readiness.state_label || meta.label}
        </span>
      </div>

      <div className="mt-3 flex flex-wrap gap-1.5">
        {!vehicleSizeLabel(row) ? (
          <button
            type="button"
            onClick={onInspect}
            className="inline-flex items-center gap-1 rounded-md border border-[#FDE68A] bg-[#FEF3C7] px-2 py-1 text-[10.5px] font-bold text-[#92400E] hover:bg-[#FDE68A]"
          >
            <AlertTriangle className="h-3 w-3" /> Add size
          </button>
        ) : null}
        {!mobile && row.owner_id ? (
          <button
            type="button"
            onClick={onInspect}
            className="inline-flex items-center gap-1 rounded-md border border-[#FDE68A] bg-[#FEF3C7] px-2 py-1 text-[10.5px] font-bold text-[#92400E] hover:bg-[#FDE68A]"
          >
            <AlertTriangle className="h-3 w-3" /> Add mobile
          </button>
        ) : null}
      </div>

      <dl className="mt-3 grid grid-cols-2 gap-x-3 gap-y-2 border-t border-[#F1F5F9] pt-3">
        <div className="min-w-0">
          <dt className="text-[9.5px] font-bold uppercase tracking-[0.08em] text-[#94A3B8]">Owner</dt>
          <dd className="mt-0.5 truncate text-[12px] font-semibold text-[#0F172A]" title={row.owner_name || ''}>
            {row.owner_name || 'Owner not linked'}
          </dd>
          <dd className="mt-0.5 text-[10.5px] text-[#64748B] tabular-nums">
            {mobile ? formatMobile(mobile) : 'Mobile missing'}
          </dd>
        </div>
        <div className="min-w-0">
          <dt className="text-[9.5px] font-bold uppercase tracking-[0.08em] text-[#94A3B8]">Driver</dt>
          {hasDriver ? (
            <>
              <dd className="mt-0.5 truncate text-[12px] font-semibold text-[#0F172A]">{row.driver_name || '—'}</dd>
              <dd className="mt-0.5 truncate text-[10.5px] text-[#64748B] tabular-nums">
                {formatMobile(row.driver_mobile || row.driver_phone) || 'Mobile missing'}
              </dd>
            </>
          ) : (
            <dd className="mt-0.5">
              <button
                type="button"
                onClick={onAssign}
                className="inline-flex items-center gap-1 rounded-lg border border-[#FDE68A] bg-[#FEF3C7] px-2 py-1 text-[10.5px] font-bold text-[#92400E] hover:bg-[#FDE68A]"
              >
                <UserPlus className="h-3 w-3" /> Assign Driver
              </button>
              {row.suggested_driver?._pair_match?.same_owner !== false && row.suggested_driver ? (
                <p className="mt-1 truncate text-[10.5px] text-[#047857]">Same-owner match available</p>
              ) : null}
            </dd>
          )}
        </div>
      </dl>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[#F1F5F9] pt-3">
        <DocumentDots documents={row.document_matrix} vehicle={row} readiness={readiness} size="sm" />
        {row.active_trip?.trip_id ? (
          <Link
            to={`/admin/trips/${row.active_trip.trip_id}`}
            className="inline-flex items-center gap-1 font-mono text-[10.5px] font-bold text-[#2563EB] hover:underline"
          >
            {row.active_trip.trip_number || `Trip #${row.active_trip.trip_id}`}
            <ExternalLink className="h-2.5 w-2.5" />
          </Link>
        ) : (
          <span className="text-[10.5px] text-[#94A3B8] tabular-nums">{formatDate(row.updated_at || row.created_at) || '—'}</span>
        )}
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-[#F1F5F9] pt-3">
        <button
          type="button"
          disabled={isInactive}
          onClick={onHire}
          className="inline-flex h-8 flex-1 items-center justify-center gap-1 rounded-lg bg-[#0B1E3B] px-2.5 text-[11.5px] font-bold text-white hover:bg-[#14325B] disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-400"
        >
          Hire <ArrowRight className="h-3 w-3" />
        </button>
        <button
          type="button"
          onClick={onInspect}
          className="inline-flex h-8 items-center rounded-lg border border-[#E2E8F0] bg-white px-2.5 text-[11.5px] font-semibold text-[#334155] hover:bg-[#F8FAFC]"
        >
          Inspect
        </button>
        {!hasDriver ? (
          <button
            type="button"
            onClick={onAssign}
            className="inline-flex h-8 items-center gap-1 rounded-lg border border-[#E2E8F0] bg-white px-2.5 text-[11.5px] font-semibold text-[#334155] hover:bg-[#F8FAFC]"
          >
            <UserPlus className="h-3.5 w-3.5" /> Pair
          </button>
        ) : null}
        <button
          type="button"
          disabled={busy}
          onClick={onToggle}
          className={`inline-flex h-8 items-center rounded-lg border px-2.5 text-[11.5px] font-semibold disabled:opacity-50 ${
            isInactive
              ? 'border-[#A7F3D0] bg-[#ECFDF5] text-[#047857] hover:bg-[#D1FAE5]'
              : 'border-[#FECACA] bg-[#FEF2F2] text-[#B91C1C] hover:bg-[#FEE2E2]'
          }`}
        >
          {isInactive ? 'Reactivate' : 'Deactivate'}
        </button>
      </div>
    </article>
  );
}
