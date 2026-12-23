import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  ArrowUpDown,
  Ban,
  CalendarDays,
  CheckCircle2,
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
  SlidersHorizontal,
  Trash2,
  Truck,
  UserCheck,
  UserPlus,
  Users,
  X,
} from 'lucide-react';

import { adminAPI } from '../services/api';
import AdminShell from '../components/admin-premium/layout/AdminShell';
import DriverRegisterModal from '../components/admin-premium/drivers/DriverRegisterModal';
import DriverTransactionModal from '../components/admin-premium/drivers/DriverTransactionModal';
import DriverVehicleAssignModal from '../components/admin-premium/drivers/DriverVehicleAssignModal';
import FleetReadinessBar from '../components/admin-premium/fleet/FleetReadinessBar';
import FleetKpiCards from '../components/admin-premium/fleet/FleetKpiCards';
import QuickPairModal from '../components/admin-premium/fleet/QuickPairModal';
import TripPickerForHireModal from '../components/admin-premium/fleet/TripPickerForHireModal';
import DriverDetailDrawer from '../components/admin-premium/fleet/DriverDetailDrawer';
import {
  broadcastDataChange,
  useCrossPageSync,
} from '../hooks/useCrossPageSync';
import {
  copyText,
  downloadCsv,
  driverDisplayName,
  driverReadiness,
  formatDate,
  formatMobile,
  formatPlate,
  getErrorMessage,
  getInitials,
  normalizeMobile,
  readinessMeta,
  useDebouncedValue,
  vehicleSizeLabel,
  vehicleTypeLabel,
} from '../components/admin-premium/fleet/fleetUtils';

const ITEMS_PER_PAGE = 20;

const CHIPS = [
  { key: '', label: 'All' },
  { key: 'READY_TO_HIRE', label: 'Ready to Hire' },
  { key: 'match_available', label: 'Match Available' },
  { key: 'NO_VEHICLE', label: 'No Vehicle' },
  { key: 'ON_TRIP', label: 'On Trip' },
  { key: 'dl_expiring', label: 'DL Expiring / Expired' },
  { key: 'INACTIVE', label: 'Inactive' },
];

function activeKpiFromStatus(status) {
  const key = String(status || '').toUpperCase();
  if (!key) return 'all';
  if (key === 'READY_TO_HIRE' || key === 'ON_TRIP' || key === 'NO_VEHICLE') return key;
  if (key === 'DOC_ALERT' || key === 'INACTIVE' || key === 'DOC_ALERT_OR_INACTIVE') {
    return 'DL_ALERT_OR_INACTIVE';
  }
  return null;
}

function dlPillTone(status) {
  const key = String(status || '').toUpperCase();
  if (key === 'VALID') return { bg: '#ECFDF5', border: '#A7F3D0', text: '#047857', dot: '#10B981', label: 'Valid' };
  if (key === 'EXPIRED') return { bg: '#FEF2F2', border: '#FECACA', text: '#B91C1C', dot: '#EF4444', label: 'Expired' };
  if (key === 'EXPIRING_SOON') return { bg: '#FEF3C7', border: '#FDE68A', text: '#92400E', dot: '#F59E0B', label: 'Expiring' };
  return { bg: '#FEF3C7', border: '#FDE68A', text: '#92400E', dot: '#F59E0B', label: 'Not recorded' };
}

function ReadinessPill({ row }) {
  const readiness = driverReadiness(row);
  const meta = readinessMeta(readiness.state, 'driver');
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

function DriverIdentityCell({ row, onInspect }) {
  const name = row.driver_name || driverDisplayName(row) || 'Unnamed driver';
  const mobile = row.mobile || '';
  return (
    <div className="flex min-w-0 max-w-[240px] items-start gap-2.5">
      <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#0B1E3B] to-[#14325B] text-[11px] font-bold tracking-[0.03em] text-white">
        {getInitials(name)}
      </span>
      <div className="min-w-0">
        <button
          type="button"
          onClick={(e) => { e.stopPropagation(); onInspect(row); }}
          className="block max-w-full truncate text-left text-[12.5px] font-bold text-[#0F172A] transition-colors hover:text-[#2563EB] hover:underline"
          title={name}
        >
          {name}
        </button>
        <p className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[10.5px] text-[#64748B]">
          {row.driver_code ? (
            <span className="font-mono font-semibold text-[#475569]">{row.driver_code}</span>
          ) : null}
          {mobile ? (
            <span className="inline-flex items-center gap-0.5 tabular-nums">
              <Phone className="h-2.5 w-2.5" />
              {formatMobile(mobile)}
              <CopyTel value={mobile} />
            </span>
          ) : (
            <button
              type="button"
              onClick={(e) => { e.stopPropagation(); onInspect(row); }}
              className="inline-flex items-center gap-1 rounded-md border border-[#FDE68A] bg-[#FEF3C7] px-1.5 py-0.5 text-[10px] font-bold text-[#92400E] transition-colors hover:bg-[#FDE68A]"
            >
              <AlertTriangle className="h-2.5 w-2.5" /> Add mobile
            </button>
          )}
        </p>
      </div>
    </div>
  );
}

function OwnerCell({ row }) {
  const owner = row.transportOwner || row.transport_owner || null;
  const ownerId = owner?.owner_id || row.transport_owner_id || null;
  const name = owner?.company_name || owner?.owner_name || '';
  const mobile = owner?.mobile || '';
  return (
    <div className="min-w-0 max-w-[200px]">
      {ownerId ? (
        <Link
          to={`/admin/vehicle-owners/${ownerId}`}
          onClick={(e) => e.stopPropagation()}
          className="block truncate text-[12px] font-semibold text-[#0F172A] hover:text-[#2563EB] hover:underline"
          title={name || `Owner #${ownerId}`}
        >
          {name || `Owner #${ownerId}`}
        </Link>
      ) : (
        <span className="text-[11.5px] text-[#94A3B8]">Owner not linked</span>
      )}
      <p className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[10.5px] text-[#64748B]">
        {mobile ? (
          <span className="inline-flex items-center gap-0.5 tabular-nums">
            {formatMobile(mobile)}
            <CopyTel value={mobile} />
          </span>
        ) : ownerId ? (
          <span className="font-semibold text-[#92400E]">Mobile missing</span>
        ) : null}
        {owner?.owner_type ? (
          <span className="rounded bg-[#F1F5F9] px-1 py-0.5 text-[9px] font-semibold uppercase tracking-wide text-[#64748B]">
            {String(owner.owner_type).replace(/_/g, ' ')}
          </span>
        ) : null}
      </p>
    </div>
  );
}

function VehicleCell({ row, onAssign }) {
  const vehicle = row.currentVehicle || null;
  if (vehicle?.vehicle_number) {
    const size = vehicleSizeLabel(vehicle);
    return (
      <div className="min-w-0 max-w-[200px]">
        <p className="font-mono text-[12px] font-bold tracking-[0.02em] text-[#0F172A]">
          {formatPlate(vehicle.vehicle_number)}
        </p>
        <p className="mt-0.5 truncate text-[10.5px] text-[#64748B]">
          {[vehicleTypeLabel(vehicle.vehicle_type), size].filter(Boolean).join(' · ') || 'Specifications incomplete'}
        </p>
        <p className="mt-0.5 inline-flex items-center gap-1 rounded-full border border-[#A7F3D0] bg-[#ECFDF5] px-1.5 py-0.5 text-[9px] font-bold text-[#047857]">
          Same owner
        </p>
      </div>
    );
  }
  const suggestion = row.suggested_vehicle || row.recommended_vehicle || null;
  const sameOwnerMatch = Boolean(suggestion && suggestion._pair_match?.same_owner !== false);
  return (
    <div className="min-w-0 max-w-[210px]">
      <button
        type="button"
        onClick={(e) => { e.stopPropagation(); onAssign(row); }}
        className="inline-flex items-center gap-1 whitespace-nowrap rounded-lg border border-[#FDE68A] bg-[#FEF3C7] px-2 py-1 text-[11px] font-bold text-[#92400E] transition-colors hover:bg-[#FDE68A]"
      >
        <Truck className="h-3 w-3" /> + Assign Vehicle
      </button>
      {suggestion ? (
        <p className="mt-1 max-w-[195px] truncate text-[10.5px] text-[#64748B]" title={formatPlate(suggestion.vehicle_number)}>
          <span
            className={`mr-1 inline-flex items-center rounded-full border px-1.5 py-0.5 text-[9px] font-bold ${
              sameOwnerMatch
                ? 'border-[#A7F3D0] bg-[#ECFDF5] text-[#047857]'
                : 'border-[#FDE68A] bg-[#FEF3C7] text-[#92400E]'
            }`}
          >
            {sameOwnerMatch ? 'Same-owner match' : 'Cross-owner free'}
          </span>
          <span className="font-mono font-semibold">{formatPlate(suggestion.vehicle_number)}</span>
        </p>
      ) : (
        <p className="mt-1 text-[10px] text-[#94A3B8]">No free match yet</p>
      )}
    </div>
  );
}

function LicenceCell({ row, onInspect }) {
  const readiness = driverReadiness(row);
  const dl = readiness.dl || {};
  const licenseNumber = String(row.license_number || dl.license_number || '').trim();
  const expiry = row.license_expiry || dl.expiry_raw || '';
  const tone = dlPillTone(dl.status);
  return (
    <div className="min-w-0 max-w-[195px]">
      <div className="flex flex-wrap items-center gap-1.5">
        {licenseNumber ? (
          <span className="font-mono text-[11px] font-bold tracking-[0.02em] text-[#0F172A]">
            {licenseNumber}
          </span>
        ) : (
          <button
            type="button"
            onClick={(e) => { e.stopPropagation(); onInspect(row); }}
            className="inline-flex items-center gap-1 rounded-md border border-[#FDE68A] bg-[#FEF3C7] px-1.5 py-0.5 text-[10px] font-bold text-[#92400E] hover:bg-[#FDE68A]"
          >
            <AlertTriangle className="h-2.5 w-2.5" /> Add DL no.
          </button>
        )}
        {row.license_class ? (
          <span className="rounded bg-[#F1F5F9] px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide text-[#475569]">
            {row.license_class}
          </span>
        ) : null}
      </div>
      <div className="mt-1 flex flex-wrap items-center gap-1.5">
        {expiry ? (
          <>
            <span className="inline-flex items-center gap-1 text-[10.5px] font-medium text-[#475569] tabular-nums">
              <CalendarDays className="h-3 w-3 text-[#94A3B8]" />
              {formatDate(expiry)}
            </span>
            <span
              className="inline-flex items-center gap-1 rounded-full border px-1.5 py-0.5 text-[9px] font-bold leading-none"
              style={{ backgroundColor: tone.bg, borderColor: tone.border, color: tone.text }}
            >
              <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: tone.dot }} />
              {tone.label}
            </span>
          </>
        ) : (
          <button
            type="button"
            onClick={(e) => { e.stopPropagation(); onInspect(row); }}
            className="inline-flex items-center gap-1 rounded-md border border-[#FDE68A] bg-[#FEF3C7] px-1.5 py-0.5 text-[10px] font-bold text-[#92400E] hover:bg-[#FDE68A]"
          >
            <AlertTriangle className="h-2.5 w-2.5" /> Add DL expiry
          </button>
        )}
      </div>
    </div>
  );
}

function TodayTripsCell({ row }) {
  const count = Number(row.today_trips_count || 0);
  const trip = row.active_trip;
  return (
    <div className="min-w-0">
      <p className="text-[12px] font-bold text-[#0F172A] tabular-nums">
        {count} trip{count === 1 ? '' : 's'}
      </p>
      {trip?.trip_id ? (
        <Link
          to={`/admin/trips/${trip.trip_id}`}
          onClick={(e) => e.stopPropagation()}
          className="mt-0.5 inline-flex items-center gap-1 font-mono text-[10.5px] font-bold text-[#2563EB] hover:underline"
          title="Open active trip"
        >
          {trip.trip_number || `Trip #${trip.trip_id}`}
          <ExternalLink className="h-2.5 w-2.5" />
        </Link>
      ) : (
        <p className="mt-0.5 text-[10px] text-[#94A3B8]">No active trip</p>
      )}
    </div>
  );
}

function RowMenu({
  row,
  busy,
  onInspect,
  onEdit,
  onAssignVehicle,
  onTransaction,
  onToggleStatus,
  onDelete,
}) {
  const close = (event) => event.currentTarget.closest('details')?.removeAttribute('open');
  const isInactive = driverReadiness(row).state === 'INACTIVE';
  return (
    <details className="relative inline-block text-left">
      <summary
        className="flex h-8 w-8 cursor-pointer list-none items-center justify-center rounded-lg border border-[#E2E8F0] bg-white text-[#64748B] transition-colors hover:border-[#CBD5E1] hover:bg-[#F8FAFC] hover:text-[#0F172A] [&::-webkit-details-marker]:hidden"
        aria-label={`More actions for ${row.driver_name || 'driver'}`}
      >
        <MoreHorizontal className="h-4 w-4" />
      </summary>
      <div className="absolute right-0 top-full z-30 mt-1 w-52 overflow-hidden rounded-xl border border-[#E2E8F0] bg-white py-1 shadow-[0_18px_40px_-16px_rgba(15,23,42,0.35)]">
        <button
          type="button"
          onClick={(e) => { close(e); onInspect(row); }}
          className="flex w-full items-center gap-2 px-3 py-2 text-left text-[12px] font-medium text-[#334155] hover:bg-[#F8FAFC]"
        >
          <SlidersHorizontal className="h-3.5 w-3.5 text-[#64748B]" /> Inspect driver
        </button>
        <button
          type="button"
          onClick={(e) => { close(e); onEdit(row); }}
          className="flex w-full items-center gap-2 px-3 py-2 text-left text-[12px] font-medium text-[#334155] hover:bg-[#F8FAFC]"
        >
          <Pencil className="h-3.5 w-3.5 text-[#64748B]" /> Edit driver
        </button>
        <button
          type="button"
          onClick={(e) => { close(e); onAssignVehicle(row); }}
          className="flex w-full items-center gap-2 px-3 py-2 text-left text-[12px] font-medium text-[#334155] hover:bg-[#F8FAFC]"
        >
          <Truck className="h-3.5 w-3.5 text-[#64748B]" /> Assign / swap vehicle
        </button>
        <button
          type="button"
          onClick={(e) => { close(e); onTransaction(row); }}
          className="flex w-full items-center gap-2 px-3 py-2 text-left text-[12px] font-medium text-[#334155] hover:bg-[#F8FAFC]"
        >
          <Plus className="h-3.5 w-3.5 text-[#64748B]" /> Record transaction
        </button>
        <div className="my-1 border-t border-[#F1F5F9]" />
        <button
          type="button"
          disabled={busy}
          onClick={(e) => { close(e); onToggleStatus(row); }}
          className={`flex w-full items-center gap-2 px-3 py-2 text-left text-[12px] font-semibold transition-colors disabled:opacity-50 ${
            isInactive
              ? 'text-[#047857] hover:bg-[#ECFDF5]'
              : 'text-[#B45309] hover:bg-[#FFFBEB]'
          }`}
        >
          {isInactive ? <CheckCircle2 className="h-3.5 w-3.5" /> : <Ban className="h-3.5 w-3.5" />}
          {isInactive ? 'Mark active' : 'Mark inactive'}
        </button>
        <button
          type="button"
          onClick={(e) => { close(e); onDelete(row); }}
          className="flex w-full items-center gap-2 px-3 py-2 text-left text-[12px] font-semibold text-[#B91C1C] hover:bg-[#FEF2F2]"
        >
          <Trash2 className="h-3.5 w-3.5" /> Delete driver
        </button>
      </div>
    </details>
  );
}

function Checkbox({ checked, indeterminate = false, onChange, label }) {
  return (
    <input
      type="checkbox"
      checked={checked}
      ref={(el) => { if (el) el.indeterminate = Boolean(indeterminate && !checked); }}
      onChange={onChange}
      aria-label={label}
      className="h-4 w-4 shrink-0 cursor-pointer rounded border-[#CBD5E1] text-[#0B1E3B] accent-[#0B1E3B] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]"
    />
  );
}

export default function AdminDrivers() {
  const [drivers, setDrivers] = useState([]);
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(true);
  const [statsLoading, setStatsLoading] = useState(true);
  const [error, setError] = useState('');
  const [statsError, setStatsError] = useState('');
  const [pagination, setPagination] = useState({ page: 1, limit: ITEMS_PER_PAGE, total: 0, pages: 0 });

  const [search, setSearch] = useState('');
  const debouncedSearch = useDebouncedValue(search, 300);
  const [statusFilter, setStatusFilter] = useState('');
  const [availabilityFilter, setAvailabilityFilter] = useState('');
  const [balanceFilter, setBalanceFilter] = useState('');
  const [tripsFilter, setTripsFilter] = useState('');
  const [recentlyActiveFilter, setRecentlyActiveFilter] = useState('');
  const [sortField, setSortField] = useState('created_at');
  const [sortDirection, setSortDirection] = useState('desc');
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [page, setPage] = useState(1);

  const [viewMode, setViewMode] = useState(() => {
    try {
      return localStorage.getItem('admin-drivers-view') === 'cards' ? 'cards' : 'table';
    } catch {
      return 'table';
    }
  });

  const [selectedIds, setSelectedIds] = useState([]);
  const [bulkBusy, setBulkBusy] = useState(null);
  const [toast, setToast] = useState(null);
  const [busyId, setBusyId] = useState(null);

  const [showRegister, setShowRegister] = useState(false);
  const [editDriver, setEditDriver] = useState(null);
  const [transactionDriver, setTransactionDriver] = useState(null);
  const [assignVehicleDriver, setAssignVehicleDriver] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState('');

  const [quickPair, setQuickPair] = useState({ open: false, focusIds: [] });
  const [inspectId, setInspectId] = useState(null);
  const [tripPicker, setTripPicker] = useState({
    open: false,
    driverId: null,
    vehicleId: null,
    driverLabel: '',
    vehicleLabel: '',
  });

  const requestRef = useRef(0);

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
      const res = await adminAPI.getDriverStats();
      const payload = res?.data;
      if (!payload?.success) throw new Error(payload?.message || 'Could not load driver KPIs');
      setStats(payload.data || null);
    } catch (err) {
      setStatsError(getErrorMessage(err, 'Could not load driver KPIs'));
    } finally {
      if (!silent) setStatsLoading(false);
    }
  }, []);

  const fetchDrivers = useCallback(async ({ silent = false } = {}) => {
    const reqId = ++requestRef.current;
    if (!silent) setLoading(true);
    setError('');
    try {
      const params = {
        page,
        limit: ITEMS_PER_PAGE,
        search: debouncedSearch.trim() || undefined,
        status: statusFilter || undefined,
        availability: availabilityFilter || undefined,
        balance_filter: balanceFilter || undefined,
        trips_filter: tripsFilter || undefined,
        recently_active: recentlyActiveFilter || undefined,
        sort_by: sortField,
        sort_order: sortDirection,
      };
      const res = await adminAPI.getDrivers(params);
      if (reqId !== requestRef.current) return;
      const payload = res?.data;
      if (!payload?.success) throw new Error(payload?.message || 'Failed to fetch drivers');
      const list = Array.isArray(payload.data) ? payload.data : [];
      setDrivers(list);
      const pg = payload.pagination || {};
      const total = pg.total ?? list.length;
      setPagination({
        page: pg.page || page,
        limit: pg.limit || ITEMS_PER_PAGE,
        total,
        pages: pg.pages ?? Math.max(1, Math.ceil(total / ITEMS_PER_PAGE)),
      });
    } catch (err) {
      if (reqId !== requestRef.current) return;
      setError(getErrorMessage(err, 'Failed to load drivers'));
      if (!silent) setDrivers([]);
    } finally {
      if (reqId === requestRef.current && !silent) setLoading(false);
    }
  }, [
    page,
    debouncedSearch,
    statusFilter,
    availabilityFilter,
    balanceFilter,
    tripsFilter,
    recentlyActiveFilter,
    sortField,
    sortDirection,
  ]);

  useEffect(() => {
    fetchDrivers();
  }, [fetchDrivers]);

  useEffect(() => {
    fetchStats();
  }, [fetchStats]);

  const refreshAll = useCallback((opts = {}) => {
    const { silent = true, broadcast = true } = opts;
    fetchDrivers({ silent });
    fetchStats({ silent });
    if (broadcast) broadcastDataChange('drivers');
  }, [fetchDrivers, fetchStats]);

  useCrossPageSync({
    onChanged: useCallback(() => {
      fetchDrivers({ silent: true });
      fetchStats({ silent: true });
    }, [fetchDrivers, fetchStats]),
  });

  /* ── Filters ──────────────────────────────────────────────────────────── */
  const applyStatus = useCallback((nextStatus) => {
    setStatusFilter(nextStatus);
    setPage(1);
  }, []);

  const hasActiveFilters = Boolean(
    search.trim() ||
    statusFilter ||
    availabilityFilter ||
    balanceFilter ||
    tripsFilter ||
    recentlyActiveFilter
  );

  const advancedFilterCount = useMemo(() => {
    let count = 0;
    if (availabilityFilter) count += 1;
    if (balanceFilter) count += 1;
    if (tripsFilter) count += 1;
    if (recentlyActiveFilter) count += 1;
    if (sortField !== 'created_at' || sortDirection !== 'desc') count += 1;
    return count;
  }, [availabilityFilter, balanceFilter, tripsFilter, recentlyActiveFilter, sortField, sortDirection]);

  const clearAllFilters = useCallback(() => {
    setSearch('');
    setStatusFilter('');
    setAvailabilityFilter('');
    setBalanceFilter('');
    setTripsFilter('');
    setRecentlyActiveFilter('');
    setSortField('created_at');
    setSortDirection('desc');
    setPage(1);
  }, []);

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

  /* ── Derived stats / visuals ──────────────────────────────────────────── */
  const statsSafe = stats || {
    total: 0,
    readyToHire: 0,
    onTrip: 0,
    noVehicle: 0,
    docAlert: 0,
    inactive: 0,
    docAlertOrInactive: 0,
    matchAvailable: 0,
  };

  const segments = useMemo(() => [
    { key: 'READY_TO_HIRE', label: 'Ready to Hire', value: statsSafe.readyToHire || 0, color: '#10B981' },
    { key: 'NO_VEHICLE', label: 'No Vehicle', value: statsSafe.noVehicle || 0, color: '#F59E0B' },
    { key: 'DOC_ALERT', label: 'DL Alert', value: statsSafe.docAlert || 0, color: '#EF4444' },
    { key: 'ON_TRIP', label: 'On Trip', value: statsSafe.onTrip || 0, color: '#2563EB' },
    { key: 'INACTIVE', label: 'Inactive', value: statsSafe.inactive || 0, color: '#94A3B8' },
  ], [statsSafe]);

  const kpiItems = useMemo(() => [
    {
      key: 'all',
      label: 'Total Drivers',
      value: statsSafe.total || 0,
      sublabel: 'Full driver roster',
      icon: Users,
      color: '#0B1E3B',
      bg: '#EFF6FF',
    },
    {
      key: 'READY_TO_HIRE',
      label: 'Ready to Hire',
      value: statsSafe.readyToHire || 0,
      sublabel: 'Vehicle + valid DL · free',
      icon: UserCheck,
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
      key: 'NO_VEHICLE',
      label: 'No Vehicle',
      value: statsSafe.noVehicle || 0,
      sublabel: `${Number(statsSafe.matchAvailable || 0).toLocaleString('en-IN')} match${Number(statsSafe.matchAvailable || 0) === 1 ? '' : 'es'} found`,
      icon: Truck,
      color: '#F59E0B',
      bg: '#FEF3C7',
    },
    {
      key: 'DL_ALERT_OR_INACTIVE',
      label: 'DL Alert / Inactive',
      value: (statsSafe.docAlert || 0) + (statsSafe.inactive || 0),
      sublabel: `${statsSafe.docAlert || 0} DL alert · ${statsSafe.inactive || 0} inactive`,
      icon: ShieldAlert,
      color: '#EF4444',
      bg: '#FEF2F2',
    },
  ], [statsSafe]);

  /* ── Selection ────────────────────────────────────────────────────────── */
  const selectedSet = useMemo(
    () => new Set(selectedIds.map((id) => Number(id))),
    [selectedIds]
  );

  const pageIds = useMemo(
    () => drivers.map((d) => Number(d.driver_id)).filter((id) => Number.isFinite(id)),
    [drivers]
  );
  const allOnPageSelected = pageIds.length > 0 && pageIds.every((id) => selectedSet.has(id));
  const someOnPageSelected = pageIds.some((id) => selectedSet.has(id)) && !allOnPageSelected;

  const toggleSelectOne = useCallback((driverId, checked) => {
    const id = Number(driverId);
    setSelectedIds((prev) => {
      const next = new Set(prev.map((x) => Number(x)));
      if (checked) next.add(id);
      else next.delete(id);
      return Array.from(next);
    });
  }, []);

  const toggleSelectAllOnPage = useCallback(() => {
    setSelectedIds((prev) => {
      const next = new Set(prev.map((x) => Number(x)));
      if (allOnPageSelected) {
        pageIds.forEach((id) => next.delete(id));
      } else {
        pageIds.forEach((id) => next.add(id));
      }
      return Array.from(next);
    });
  }, [allOnPageSelected, pageIds]);

  /* ── Actions ──────────────────────────────────────────────────────────── */
  const openQuickPair = useCallback((focusIds = []) => {
    setQuickPair({ open: true, focusIds: Array.isArray(focusIds) ? focusIds : [] });
  }, []);

  const openAssign = useCallback((row) => {
    openQuickPair([row.driver_id]);
  }, [openQuickPair]);

  const openTripPicker = useCallback((row) => {
    if (!row) return;
    setTripPicker({
      open: true,
      driverId: row.driver_id,
      vehicleId: row.current_vehicle_id || row.currentVehicle?.vehicle_id || null,
      driverLabel: row.driver_name || driverDisplayName(row),
      vehicleLabel: row.currentVehicle?.vehicle_number || '',
    });
  }, []);

  const handleToggleStatus = useCallback(async (row) => {
    if (!row || busyId) return;
    const isInactive = driverReadiness(row).state === 'INACTIVE';
    if (!isInactive && typeof window !== 'undefined') {
      const ok = window.confirm(
        `Mark ${row.driver_name || 'this driver'} inactive? They will stop appearing in ready-to-hire picks until reactivated.`
      );
      if (!ok) return;
    }
    setBusyId(row.driver_id);
    try {
      const res = await adminAPI.toggleDriverStatus(row.driver_id, isInactive ? 'available' : 'inactive');
      if (res?.data?.success === false) throw new Error(res.data.message || 'Update failed');
      showToast(isInactive ? 'Driver marked active' : 'Driver marked inactive');
      refreshAll({ silent: true, broadcast: true });
    } catch (err) {
      showToast(getErrorMessage(err, 'Could not update driver status'), 'error');
    } finally {
      setBusyId(null);
    }
  }, [busyId, showToast, refreshAll]);

  const handleExportCsv = useCallback(() => {
    if (!drivers.length) {
      showToast('No drivers on this page to export', 'error');
      return;
    }
    const columns = [
      { label: 'Driver ID', value: (d) => d.driver_id },
      { label: 'Driver Code', value: (d) => d.driver_code || '' },
      { label: 'Name', value: (d) => d.driver_name || '' },
      { label: 'Mobile', value: (d) => formatMobile(d.mobile) },
      { label: 'Transport Owner', value: (d) => d.transportOwner?.company_name || d.transportOwner?.owner_name || '' },
      { label: 'Vehicle', value: (d) => formatPlate(d.currentVehicle?.vehicle_number || '') },
      { label: 'DL Number', value: (d) => d.license_number || '' },
      { label: 'DL Class', value: (d) => d.license_class || '' },
      { label: 'DL Expiry', value: (d) => formatDate(d.license_expiry) },
      { label: 'Readiness', value: (d) => driverReadiness(d).state_label || '' },
      { label: 'Ready State', value: (d) => driverReadiness(d).state || '' },
      { label: 'Today Trips', value: (d) => d.today_trips_count ?? 0 },
      { label: 'Active Trip', value: (d) => d.active_trip?.trip_number || d.active_trip?.trip_id || '' },
      { label: 'Last Active', value: (d) => formatDate(d.updated_at || d.created_at) },
    ];
    downloadCsv(`drivers-page-${pagination.page}.csv`, columns, drivers);
    showToast(`Exported ${drivers.length} driver${drivers.length === 1 ? '' : 's'}`);
  }, [drivers, pagination.page, showToast]);

  const exportSelected = useCallback(() => {
    const selectedRows = drivers.filter((d) => selectedSet.has(Number(d.driver_id)));
    if (!selectedRows.length) {
      showToast('Select drivers to export', 'error');
      return;
    }
    const columns = [
      { label: 'Driver ID', value: (d) => d.driver_id },
      { label: 'Driver Code', value: (d) => d.driver_code || '' },
      { label: 'Name', value: (d) => d.driver_name || '' },
      { label: 'Mobile', value: (d) => formatMobile(d.mobile) },
      { label: 'Transport Owner', value: (d) => d.transportOwner?.company_name || d.transportOwner?.owner_name || '' },
      { label: 'Vehicle', value: (d) => formatPlate(d.currentVehicle?.vehicle_number || '') },
      { label: 'Readiness', value: (d) => driverReadiness(d).state_label || '' },
      { label: 'Ready State', value: (d) => driverReadiness(d).state || '' },
    ];
    downloadCsv('drivers-selected.csv', columns, selectedRows);
    showToast(`Exported ${selectedRows.length} selected driver${selectedRows.length === 1 ? '' : 's'}`);
  }, [drivers, selectedSet, showToast]);

  const runBulkStatus = useCallback(async (targetStatus) => {
    if (bulkBusy) return;
    const ids = selectedIds.map((id) => Number(id)).filter((id) => Number.isFinite(id));
    if (!ids.length) return;
    if (targetStatus === 'inactive' && typeof window !== 'undefined') {
      const ok = window.confirm(`Mark ${ids.length} driver${ids.length === 1 ? '' : 's'} inactive?`);
      if (!ok) return;
    }
    setBulkBusy(targetStatus);
    try {
      const outcomes = await Promise.allSettled(
        ids.map((id) => adminAPI.toggleDriverStatus(id, targetStatus))
      );
      let okCount = 0;
      let failCount = 0;
      outcomes.forEach((outcome) => {
        if (outcome.status === 'fulfilled' && outcome.value?.data?.success !== false) okCount += 1;
        else failCount += 1;
      });
      setSelectedIds([]);
      if (failCount > 0) {
        showToast(`${okCount} updated · ${failCount} failed`, failCount === ids.length ? 'error' : 'success');
      } else {
        showToast(
          `${okCount} driver${okCount === 1 ? '' : 's'} marked ${targetStatus === 'inactive' ? 'inactive' : 'active'}`
        );
      }
      refreshAll({ silent: true, broadcast: true });
    } catch (err) {
      showToast(getErrorMessage(err, 'Bulk status update failed'), 'error');
    } finally {
      setBulkBusy(null);
    }
  }, [bulkBusy, selectedIds, showToast, refreshAll]);

  const handleRegisterSuccess = useCallback(() => {
    showToast('Driver registered');
    refreshAll({ silent: true, broadcast: true });
  }, [showToast, refreshAll]);

  const handleEditSuccess = useCallback(() => {
    showToast('Driver updated');
    setEditDriver(null);
    refreshAll({ silent: true, broadcast: true });
  }, [showToast, refreshAll]);

  const confirmDelete = useCallback(async () => {
    if (!deleteTarget || deleting) return;
    setDeleting(true);
    setDeleteError('');
    try {
      const res = await adminAPI.deleteDriver(deleteTarget.driver_id);
      const data = res?.data || {};
      if (data.success === false) throw new Error(data.message || 'Delete failed');
      setSelectedIds((prev) => prev.filter((id) => Number(id) !== Number(deleteTarget.driver_id)));
      setDeleteTarget(null);
      showToast(data.archived ? 'Driver archived (financial records retained).' : 'Driver deleted');
      refreshAll({ silent: true, broadcast: true });
    } catch (err) {
      setDeleteError(getErrorMessage(err, 'Could not delete driver'));
    } finally {
      setDeleting(false);
    }
  }, [deleteTarget, deleting, showToast, refreshAll]);

  const toggleView = useCallback((mode) => {
    setViewMode(mode);
    try {
      localStorage.setItem('admin-drivers-view', mode);
    } catch {
      // ignore storage failures
    }
  }, []);

  const totalPages = Math.max(1, pagination.pages || 1);
  const goToPage = useCallback((next) => {
    const safe = Math.min(Math.max(1, next), totalPages);
    setPage(safe);
    setSelectedIds([]);
  }, [totalPages]);

  const activeChip = useMemo(
    () => (CHIPS.some((chip) => chip.key === statusFilter) ? statusFilter : null),
    [statusFilter]
  );

  return (
    <AdminShell fullBleed>
      <div className="min-h-[calc(100vh-64px)] w-full min-w-0 max-w-full overflow-x-hidden bg-[#EEF2F7]">
        <div className="mx-auto w-full min-w-0 max-w-[1680px] px-4 pb-8 pt-4 sm:px-6 lg:px-8 lg:pb-10 lg:pt-5">
          <div className="min-w-0 max-w-full space-y-4">

            {/* Inner header */}
            <header className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="text-[24px] font-bold leading-tight tracking-[-0.025em] text-[#0F172A]">
                    Driver Management
                  </h1>
                  <span className="inline-flex items-center gap-1 rounded-full border border-[#E2E8F0] bg-white px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.08em] text-[#475569]">
                    <span className="h-1.5 w-1.5 rounded-full bg-[#10B981]" />
                    Fleet console
                  </span>
                </div>
                <p className="mt-1 text-[12.5px] text-[#64748B] tabular-nums">
                  {stats
                    ? `${Number(stats.total || 0).toLocaleString('en-IN')} drivers · ${Number(stats.readyToHire || 0).toLocaleString('en-IN')} ready to hire · ${Number(stats.noVehicle || 0).toLocaleString('en-IN')} need a vehicle`
                    : 'Live driver readiness, owner-aware vehicle pairing and licence compliance.'}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => openQuickPair([])}
                  className="inline-flex h-9 items-center gap-2 rounded-[10px] bg-[#0B1E3B] px-3.5 text-[12px] font-bold text-white shadow-[0_4px_12px_-6px_rgba(11,30,59,0.65)] transition-colors hover:bg-[#14325B]"
                >
                  <UserPlus className="h-3.5 w-3.5 text-[#FCD34D]" />
                  Quick Pair (<span className="tabular-nums">{Number(statsSafe.noVehicle || 0).toLocaleString('en-IN')}</span>)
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
              title="Driver readiness"
              subtitle="Mutually exclusive buckets — click any segment to filter the table."
              segments={segments}
              total={statsSafe.total || 0}
              loading={statsLoading && !stats}
              activeSegment={
                ['READY_TO_HIRE', 'NO_VEHICLE', 'DOC_ALERT', 'ON_TRIP', 'INACTIVE'].includes(String(statusFilter).toUpperCase())
                  ? String(statusFilter).toUpperCase()
                  : null
              }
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
                <div className="relative min-w-0 w-full xl:max-w-[380px]">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#94A3B8]" />
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => { setSearch(e.target.value); setPage(1); }}
                    placeholder="Search name, code, mobile, DL, owner or vehicle…"
                    className="h-10 w-full rounded-[10px] border border-[#CBD5E1] bg-white pl-9 pr-9 text-[13px] text-[#0F172A] placeholder:text-[#94A3B8] focus:border-[#2563EB] focus:outline-none focus:ring-4 focus:ring-[#2563EB]/10"
                    aria-label="Search drivers"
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

                  <button
                    type="button"
                    onClick={() => setShowAdvanced((prev) => !prev)}
                    aria-expanded={showAdvanced}
                    className={`inline-flex h-9 items-center gap-1.5 rounded-[10px] border px-3 text-[12px] font-semibold transition-colors ${
                      showAdvanced || advancedFilterCount > 0
                        ? 'border-[#0B1E3B] bg-[#EFF6FF] text-[#1D4ED8]'
                        : 'border-[#CBD5E1] bg-white text-[#334155] hover:bg-[#F8FAFC]'
                    }`}
                  >
                    <SlidersHorizontal className="h-3.5 w-3.5" /> Advanced filters
                    {advancedFilterCount > 0 ? (
                      <span className="inline-flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#2563EB] px-1 text-[9px] font-bold text-white tabular-nums">
                        {advancedFilterCount}
                      </span>
                    ) : null}
                  </button>

                  <div className="flex items-center gap-1.5">
                    <label htmlFor="drivers-sort-field" className="sr-only">Sort drivers by</label>
                    <select
                      id="drivers-sort-field"
                      value={sortField}
                      onChange={(e) => { setSortField(e.target.value); setPage(1); }}
                      className="h-9 rounded-[10px] border border-[#CBD5E1] bg-white px-2.5 text-[12px] font-medium text-[#334155] focus:border-[#2563EB] focus:outline-none"
                    >
                      <option value="created_at">Newest</option>
                      <option value="driver_name">Name</option>
                      <option value="driver_code">Driver code</option>
                      <option value="total_deliveries">Deliveries</option>
                      <option value="updated_at">Last updated</option>
                    </select>
                    <button
                      type="button"
                      onClick={() => setSortDirection((prev) => (prev === 'asc' ? 'desc' : 'asc'))}
                      className="inline-flex h-9 w-9 items-center justify-center rounded-[10px] border border-[#CBD5E1] bg-white text-[#475569] hover:bg-[#F8FAFC]"
                      aria-label={sortDirection === 'asc' ? 'Sort ascending (click for descending)' : 'Sort descending (click for ascending)'}
                      title={sortDirection === 'asc' ? 'Ascending' : 'Descending'}
                    >
                      <ArrowUpDown className="h-3.5 w-3.5" />
                    </button>
                  </div>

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

              {/* Advanced filters */}
              {showAdvanced ? (
                <div className="mt-3 grid grid-cols-1 gap-2.5 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3 sm:grid-cols-2 xl:grid-cols-4">
                  <label className="block min-w-0">
                    <span className="text-[10.5px] font-bold uppercase tracking-[0.06em] text-[#64748B]">Availability</span>
                    <select
                      value={availabilityFilter}
                      onChange={(e) => { setAvailabilityFilter(e.target.value); setPage(1); }}
                      className="mt-1 h-9 w-full rounded-lg border border-[#CBD5E1] bg-white px-2.5 text-[12px] font-medium text-[#334155] focus:border-[#2563EB] focus:outline-none"
                    >
                      <option value="">Any availability</option>
                      <option value="available">Available</option>
                      <option value="busy">Busy</option>
                    </select>
                  </label>
                  <label className="block min-w-0">
                    <span className="text-[10.5px] font-bold uppercase tracking-[0.06em] text-[#64748B]">Balance</span>
                    <select
                      value={balanceFilter}
                      onChange={(e) => { setBalanceFilter(e.target.value); setPage(1); }}
                      className="mt-1 h-9 w-full rounded-lg border border-[#CBD5E1] bg-white px-2.5 text-[12px] font-medium text-[#334155] focus:border-[#2563EB] focus:outline-none"
                    >
                      <option value="">Any balance</option>
                      <option value="receive">To receive</option>
                      <option value="pay">To pay</option>
                      <option value="settled">Settled</option>
                    </select>
                  </label>
                  <label className="block min-w-0">
                    <span className="text-[10.5px] font-bold uppercase tracking-[0.06em] text-[#64748B]">Trips completed</span>
                    <select
                      value={tripsFilter}
                      onChange={(e) => { setTripsFilter(e.target.value); setPage(1); }}
                      className="mt-1 h-9 w-full rounded-lg border border-[#CBD5E1] bg-white px-2.5 text-[12px] font-medium text-[#334155] focus:border-[#2563EB] focus:outline-none"
                    >
                      <option value="">Any volume</option>
                      <option value="high">High (50+)</option>
                      <option value="medium">Medium (10–50)</option>
                      <option value="low">Low (1–9)</option>
                      <option value="none">No trips yet</option>
                    </select>
                  </label>
                  <label className="block min-w-0">
                    <span className="text-[10.5px] font-bold uppercase tracking-[0.06em] text-[#64748B]">Last active</span>
                    <select
                      value={recentlyActiveFilter}
                      onChange={(e) => { setRecentlyActiveFilter(e.target.value); setPage(1); }}
                      className="mt-1 h-9 w-full rounded-lg border border-[#CBD5E1] bg-white px-2.5 text-[12px] font-medium text-[#334155] focus:border-[#2563EB] focus:outline-none"
                    >
                      <option value="">Any time</option>
                      <option value="today">Today</option>
                      <option value="week">Last 7 days</option>
                      <option value="month">Last 30 days</option>
                      <option value="older">Older than 30 days</option>
                    </select>
                  </label>
                </div>
              ) : null}

              {/* Chips */}
              <div
                className="mt-3 -mx-1 flex max-w-full items-center gap-1.5 overflow-x-auto px-1 pb-1"
                role="tablist"
                aria-label="Driver readiness filters"
              >
                {CHIPS.map((chip) => {
                  const isActive = chip.key === '' ? statusFilter === '' : statusFilter === chip.key;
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
                  onClick={() => fetchDrivers()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#FCA5A5] bg-white px-3 py-1.5 text-[11.5px] font-bold text-[#B91C1C] hover:bg-[#FEF2F2]"
                >
                  <RefreshCw className="h-3.5 w-3.5" /> Retry
                </button>
              </div>
            ) : null}

            {/* Loading / Empty / Data */}
            {loading && drivers.length === 0 ? (
              <div className="rounded-2xl border border-[#E2E8F0] bg-white p-4">
                <div className="space-y-3">
                  {[0, 1, 2, 3, 4, 5].map((i) => (
                    <div key={i} className="flex items-center gap-3">
                      <div className="h-9 w-9 animate-pulse rounded-xl bg-slate-100" />
                      <div className="h-3 w-32 animate-pulse rounded bg-slate-100" />
                      <div className="h-3 w-28 animate-pulse rounded bg-slate-100" />
                      <div className="ml-auto h-7 w-20 animate-pulse rounded-lg bg-slate-100" />
                    </div>
                  ))}
                </div>
              </div>
            ) : !loading && drivers.length === 0 ? (
              <div className="flex flex-col items-center justify-center rounded-2xl border border-[#E2E8F0] bg-white px-4 py-14 text-center">
                <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[#EFF6FF] text-[#2563EB]">
                  <Users className="h-7 w-7" />
                </span>
                <p className="mt-3 text-[15px] font-bold text-[#0F172A]">
                  {hasActiveFilters ? 'No drivers match these filters' : 'No drivers registered yet'}
                </p>
                <p className="mt-1 max-w-md text-[12px] text-[#64748B]">
                  {hasActiveFilters
                    ? 'Try clearing a filter or chip to see the full driver roster.'
                    : 'Register a driver under a transport owner to start tracking readiness and pairing.'}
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
                {drivers.map((row) => (
                  <DriverCard
                    key={row.driver_id}
                    row={row}
                    selected={selectedSet.has(Number(row.driver_id))}
                    onSelect={(checked) => toggleSelectOne(row.driver_id, checked)}
                    onInspect={() => setInspectId(row.driver_id)}
                    onHire={() => openTripPicker(row)}
                    onAssign={() => openAssign(row)}
                    onEdit={() => setEditDriver(row)}
                    onToggle={() => handleToggleStatus(row)}
                    busy={busyId === Number(row.driver_id)}
                  />
                ))}
              </div>
            ) : (
              <div className="min-w-0 max-w-full overflow-hidden rounded-2xl border border-[#E2E8F0] bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
                <div className="max-w-full overflow-x-auto">
                  <table className={`w-full min-w-[1320px] border-collapse text-left ${loading ? 'opacity-60 transition-opacity' : ''}`}>
                    <thead>
                      <tr className="border-b border-[#E2E8F0] bg-[#F8FAFC]">
                        <th scope="col" className="w-10 px-3 py-2.5">
                          <Checkbox
                            checked={allOnPageSelected}
                            indeterminate={someOnPageSelected}
                            onChange={toggleSelectAllOnPage}
                            label="Select all drivers on this page"
                          />
                        </th>
                        {['Driver', 'Transport Owner', 'Vehicle', 'Licence / Compliance', 'Status', "Today's Trips", 'Last Active', 'Actions'].map((label) => (
                          <th
                            key={label}
                            scope="col"
                            className="whitespace-nowrap px-3.5 py-2.5 text-[10px] font-bold uppercase tracking-[0.08em] text-[#64748B]"
                          >
                            {label}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#F1F5F9]">
                      {drivers.map((row) => {
                        const readiness = driverReadiness(row);
                        const isReady = readiness.state === 'READY_TO_HIRE';
                        const isInactive = readiness.state === 'INACTIVE';
                        const isBusy = busyId === Number(row.driver_id);
                        return (
                          <tr key={row.driver_id} className="align-top transition-colors hover:bg-[#F8FAFC]">
                            <td className="px-3 py-3">
                              <Checkbox
                                checked={selectedSet.has(Number(row.driver_id))}
                                onChange={(e) => toggleSelectOne(row.driver_id, e.target.checked)}
                                label={`Select ${row.driver_name || 'driver'}`}
                              />
                            </td>
                            <td className="px-3.5 py-3">
                              <DriverIdentityCell row={row} onInspect={(r) => setInspectId(r.driver_id)} />
                            </td>
                            <td className="px-3.5 py-3">
                              <OwnerCell row={row} />
                            </td>
                            <td className="px-3.5 py-3">
                              <VehicleCell row={row} onAssign={() => openAssign(row)} />
                            </td>
                            <td className="px-3.5 py-3">
                              <LicenceCell row={row} onInspect={(r) => setInspectId(r.driver_id)} />
                            </td>
                            <td className="px-3.5 py-3">
                              <ReadinessPill row={row} />
                            </td>
                            <td className="px-3.5 py-3">
                              <TodayTripsCell row={row} />
                            </td>
                            <td className="px-3.5 py-3">
                              <p className="whitespace-nowrap text-[11.5px] font-medium text-[#475569] tabular-nums">
                                {formatDate(row.updated_at || row.created_at) || '—'}
                              </p>
                              <p className="mt-0.5 text-[10px] text-[#94A3B8]">
                                {formatMobile(row.mobile) ? 'Profile updated' : 'Profile incomplete'}
                              </p>
                            </td>
                             <td className="px-3.5 py-3">
                               <div className="flex items-center gap-1.5">
                                 {readiness.state === 'ON_TRIP' ? (
                                   <>
                                     {readiness.active_trip?.trip_id ? (
                                       <a
                                         href={`/admin/trips/${readiness.active_trip.trip_id}`}
                                         onClick={(e) => e.stopPropagation()}
                                         className="inline-flex h-8 items-center gap-1 whitespace-nowrap rounded-lg border border-[#BFDBFE] bg-[#EFF6FF] px-2.5 text-[11.5px] font-semibold text-[#1D4ED8] hover:bg-[#DBEAFE]"
                                         title="View trip"
                                       >
                                         <Activity className="h-3 w-3" /> On Trip <ExternalLink className="h-3 w-3" />
                                       </a>
                                     ) : (
                                       <button
                                         type="button"
                                         disabled
                                         className="inline-flex h-8 items-center gap-1 whitespace-nowrap rounded-lg bg-slate-200 px-2.5 text-[11.5px] font-bold text-slate-500 cursor-not-allowed"
                                       >
                                         <Activity className="h-3 w-3" /> On Trip
                                       </button>
                                     )}
                                   </>
                                 ) : readiness.state === 'READY_TO_HIRE' ? (
                                   <button
                                     type="button"
                                     disabled={isInactive}
                                     onClick={() => openTripPicker(row)}
                                     title={isInactive ? 'Reactivate driver to use in Vehicle Hire' : 'Pick a trip and use this driver in Vehicle Hire'}
                                     className="inline-flex h-8 items-center gap-1 whitespace-nowrap rounded-lg bg-[#0B1E3B] px-2.5 text-[11.5px] font-bold text-white transition-colors hover:bg-[#14325B] disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-400"
                                   >
                                     Hire <ArrowRight className="h-3 w-3" />
                                   </button>
                                 ) : readiness.state === 'NO_VEHICLE' ? (
                                   <button
                                     type="button"
                                     onClick={() => openAssign(row)}
                                     title="Assign a vehicle first before hiring"
                                     className="inline-flex h-8 items-center gap-1 whitespace-nowrap rounded-lg border border-[#FDE68A] bg-[#FEF3C7] px-2.5 text-[11.5px] font-bold text-[#92400E] transition-colors hover:bg-[#FDE68A]"
                                   >
                                     + Assign Vehicle <ArrowRight className="h-3 w-3" />
                                   </button>
                                 ) : readiness.state === 'DOC_ALERT' ? (
                                   <button
                                     type="button"
                                     disabled
                                     className="inline-flex h-8 items-center gap-1 whitespace-nowrap rounded-lg bg-[#FEF2F2] px-2.5 text-[11.5px] font-bold text-[#B91C1C] cursor-not-allowed"
                                     title={readiness.dl_alert ? 'Driving licence expired or not recorded — resolve before hiring' : 'Document/compliance alert — resolve before hiring'}
                                   >
                                     <ShieldAlert className="h-3 w-3" /> DL Alert
                                   </button>
                                 ) : readiness.state === 'INACTIVE' ? (
                                   <button
                                     type="button"
                                     disabled
                                     className="inline-flex h-8 items-center gap-1 whitespace-nowrap rounded-lg bg-slate-100 px-2.5 text-[11.5px] font-bold text-slate-400 cursor-not-allowed"
                                     title="Driver is inactive — reactivate to hire"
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
                                   onClick={() => setInspectId(row.driver_id)}
                                   className="inline-flex h-8 items-center rounded-lg border border-[#E2E8F0] bg-white px-2.5 text-[11.5px] font-semibold text-[#334155] transition-colors hover:border-[#CBD5E1] hover:bg-[#F8FAFC]"
                                 >
                                   Inspect
                                 </button>
                                 <RowMenu
                                   row={row}
                                   busy={isBusy}
                                   onInspect={(r) => setInspectId(r.driver_id)}
                                   onEdit={(r) => setEditDriver(r)}
                                   onAssignVehicle={(r) => setAssignVehicleDriver(r)}
                                   onTransaction={(r) => setTransactionDriver(r)}
                                   onToggleStatus={handleToggleStatus}
                                   onDelete={(r) => { setDeleteError(''); setDeleteTarget(r); }}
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
            {!loading && drivers.length > 0 ? (
              <div className="flex flex-col gap-2 rounded-2xl border border-[#E2E8F0] bg-white px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
                <p className="text-[11.5px] text-[#64748B] tabular-nums">
                  Showing <span className="font-bold text-[#0F172A]">{drivers.length}</span> of{' '}
                  <span className="font-bold text-[#0F172A]">{Number(pagination.total || 0).toLocaleString('en-IN')}</span> drivers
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

      {/* Floating bulk action bar */}
      {selectedIds.length > 0 ? (
        <div className="pointer-events-none fixed inset-x-0 bottom-4 z-[70] flex justify-center px-3">
          <div
            role="toolbar"
            aria-label="Bulk driver actions"
            className="pointer-events-auto flex w-full max-w-[760px] flex-wrap items-center gap-2 rounded-2xl border border-white/15 bg-[#0B1E3B] px-3.5 py-2.5 text-white shadow-[0_18px_44px_-12px_rgba(11,30,59,0.6)]"
          >
            <span className="mr-1 inline-flex items-center gap-1.5 text-[12px] font-bold tabular-nums">
              <span className="inline-flex h-6 min-w-[24px] items-center justify-center rounded-lg bg-[#F59E0B] px-1.5 text-[11px] font-bold text-[#0B1E3B]">
                {selectedIds.length}
              </span>
              selected
            </span>
            <button
              type="button"
              onClick={exportSelected}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-white/20 bg-white/10 px-2.5 text-[11.5px] font-semibold text-white transition-colors hover:bg-white/20"
            >
              <Download className="h-3.5 w-3.5" /> Export selected
            </button>
            <button
              type="button"
              onClick={() => openQuickPair(selectedIds)}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#F59E0B] px-2.5 text-[11.5px] font-bold text-[#0B1E3B] transition-colors hover:bg-[#FBBF24]"
            >
              <UserPlus className="h-3.5 w-3.5" /> Quick pair selected
            </button>
            <button
              type="button"
              disabled={Boolean(bulkBusy)}
              onClick={() => runBulkStatus('available')}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#6EE7B7]/40 bg-[#10B981]/20 px-2.5 text-[11.5px] font-semibold text-[#A7F3D0] transition-colors hover:bg-[#10B981]/30 disabled:opacity-50"
            >
              <UserCheck className="h-3.5 w-3.5" /> {bulkBusy === 'available' ? 'Updating…' : 'Mark active'}
            </button>
            <button
              type="button"
              disabled={Boolean(bulkBusy)}
              onClick={() => runBulkStatus('inactive')}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#FCA5A5]/40 bg-[#EF4444]/15 px-2.5 text-[11.5px] font-semibold text-[#FECACA] transition-colors hover:bg-[#EF4444]/25 disabled:opacity-50"
            >
              <Ban className="h-3.5 w-3.5" /> {bulkBusy === 'inactive' ? 'Updating…' : 'Mark inactive'}
            </button>
            <button
              type="button"
              onClick={() => setSelectedIds([])}
              className="ml-auto inline-flex h-8 items-center gap-1 rounded-lg px-2 text-[11.5px] font-semibold text-slate-300 hover:text-white"
            >
              <X className="h-3.5 w-3.5" /> Clear
            </button>
          </div>
        </div>
      ) : null}

      {/* Modals & Drawers */}
      <DriverRegisterModal
        isOpen={showRegister}
        onClose={() => setShowRegister(false)}
        onSuccess={handleRegisterSuccess}
      />

      {editDriver ? (
        <DriverRegisterModal
          isOpen={Boolean(editDriver)}
          onClose={() => setEditDriver(null)}
          onSuccess={handleEditSuccess}
          driver={editDriver}
          mode="edit"
        />
      ) : null}

      {transactionDriver ? (
        <DriverTransactionModal
          isOpen={Boolean(transactionDriver)}
          onClose={() => setTransactionDriver(null)}
          onSuccess={() => {
            setTransactionDriver(null);
            showToast('Transaction recorded');
            refreshAll({ silent: true, broadcast: true });
          }}
          driver={transactionDriver}
        />
      ) : null}

      {assignVehicleDriver ? (
        <DriverVehicleAssignModal
          isOpen={Boolean(assignVehicleDriver)}
          onClose={() => setAssignVehicleDriver(null)}
          onSuccess={() => {
            setAssignVehicleDriver(null);
            showToast('Vehicle assigned to driver');
            refreshAll({ silent: true, broadcast: true });
          }}
          driver={assignVehicleDriver}
        />
      ) : null}

      <QuickPairModal
        isOpen={quickPair.open}
        onClose={() => setQuickPair((p) => ({ ...p, open: false }))}
        mode="drivers"
        focusIds={quickPair.focusIds}
        seedDrivers={drivers}
        onCompleted={() => {
          setSelectedIds([]);
          refreshAll({ silent: true, broadcast: true });
        }}
      />

      <DriverDetailDrawer
        isOpen={Boolean(inspectId)}
        driverId={inspectId}
        onClose={() => setInspectId(null)}
        onChanged={() => refreshAll({ silent: true, broadcast: true })}
      />

      <TripPickerForHireModal
        isOpen={tripPicker.open}
        onClose={() => setTripPicker((p) => ({ ...p, open: false }))}
        driverId={tripPicker.driverId}
        vehicleId={tripPicker.vehicleId}
        driverLabel={tripPicker.driverLabel}
        vehicleLabel={tripPicker.vehicleLabel}
      />

      {/* Delete confirmation */}
      {deleteTarget ? (
        <div className="fixed inset-0 z-[85] flex items-center justify-center p-4">
          <button
            type="button"
            className="absolute inset-0 h-full w-full cursor-default bg-[#0B1E3B]/45 backdrop-blur-[1px]"
            onClick={() => { if (!deleting) { setDeleteTarget(null); setDeleteError(''); } }}
            aria-label="Close delete confirmation"
          />
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="delete-driver-title"
            className="relative w-full max-w-md rounded-2xl border border-[#E2E8F0] bg-white p-5 shadow-[0_24px_60px_-18px_rgba(11,30,59,0.5)]"
          >
            <div className="flex items-start gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#FEF2F2] text-[#DC2626]">
                <Trash2 className="h-5 w-5" />
              </span>
              <div className="min-w-0">
                <h3 id="delete-driver-title" className="text-[15px] font-bold text-[#0F172A]">
                  Delete driver?
                </h3>
                <p className="mt-1 text-[12px] leading-relaxed text-[#64748B]">
                  {deleteTarget.driver_name || 'This driver'} will be removed. If the driver has active or protected
                  operational records, the server archives them instead of deleting.
                </p>
              </div>
            </div>
            {deleteError ? (
              <div className="mt-3 flex items-start gap-2 rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 text-[11.5px] font-medium text-[#B91C1C]">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" /> {deleteError}
              </div>
            ) : null}
            <div className="mt-4 flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={deleting}
                onClick={() => { setDeleteTarget(null); setDeleteError(''); }}
                className="h-9 rounded-[10px] border border-[#CBD5E1] bg-white px-3.5 text-[12px] font-semibold text-[#334155] hover:bg-[#F8FAFC] disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={confirmDelete}
                className="inline-flex h-9 items-center gap-1.5 rounded-[10px] bg-[#DC2626] px-3.5 text-[12px] font-bold text-white hover:bg-[#B91C1C] disabled:opacity-50"
              >
                <Trash2 className="h-3.5 w-3.5" /> {deleting ? 'Deleting…' : 'Delete driver'}
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {toast ? (
        <div
          role="status"
          className={`fixed right-4 z-[95] max-w-[92vw] rounded-xl border px-3.5 py-2.5 text-[12px] font-semibold shadow-lg ${
            selectedIds.length > 0 ? 'bottom-24' : 'bottom-4'
          } ${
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
function DriverCard({
  row,
  selected,
  onSelect,
  onInspect,
  onHire,
  onAssign,
  onEdit,
  onToggle,
  busy,
}) {
  const readiness = driverReadiness(row);
  const meta = readinessMeta(readiness.state, 'driver');
  const isReady = readiness.state === 'READY_TO_HIRE';
  const isInactive = readiness.state === 'INACTIVE';
  const vehicle = row.currentVehicle || null;
  const owner = row.transportOwner || null;
  const ownerId = owner?.owner_id || row.transport_owner_id || null;
  const ownerName = owner?.company_name || owner?.owner_name || '';
  const mobile = row.mobile || '';
  const dl = readiness.dl || {};
  const dlTone = dlPillTone(dl.status);
  const suggestion = row.suggested_vehicle || row.recommended_vehicle || null;
  const sameOwnerMatch = Boolean(suggestion && suggestion._pair_match?.same_owner !== false);
  const activeTrip = row.active_trip || null;
  return (
    <article className="flex min-w-0 flex-col rounded-2xl border border-[#E2E8F0] bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)] transition-shadow hover:shadow-[0_10px_26px_-18px_rgba(15,23,42,0.35)]">
      <div className="flex items-start gap-2.5">
        <Checkbox
          checked={selected}
          onChange={(e) => onSelect(e.target.checked)}
          label={`Select ${row.driver_name || 'driver'}`}
        />
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#0B1E3B] to-[#14325B] text-[12px] font-bold tracking-[0.03em] text-white">
          {getInitials(row.driver_name || driverDisplayName(row))}
        </span>
        <div className="min-w-0 flex-1">
          <button
            type="button"
            onClick={onInspect}
            className="block max-w-full truncate text-left text-[13px] font-bold text-[#0F172A] hover:text-[#2563EB] hover:underline"
          >
            {row.driver_name || driverDisplayName(row) || 'Unnamed driver'}
          </button>
          <p className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[10.5px] text-[#64748B]">
            {row.driver_code ? <span className="font-mono font-semibold">{row.driver_code}</span> : null}
            {mobile ? (
              <span className="inline-flex items-center gap-0.5 tabular-nums">
                <Phone className="h-2.5 w-2.5" />
                {formatMobile(mobile)}
                <CopyTel value={mobile} />
              </span>
            ) : (
              <button
                type="button"
                onClick={onInspect}
                className="inline-flex items-center gap-1 rounded-md border border-[#FDE68A] bg-[#FEF3C7] px-1.5 py-0.5 text-[10px] font-bold text-[#92400E]"
              >
                <AlertTriangle className="h-2.5 w-2.5" /> Add mobile
              </button>
            )}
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

      <dl className="mt-3 grid grid-cols-2 gap-x-3 gap-y-2.5 border-t border-[#F1F5F9] pt-3">
        <div className="min-w-0">
          <dt className="text-[9.5px] font-bold uppercase tracking-[0.08em] text-[#94A3B8]">Transport owner</dt>
          <dd className="mt-0.5 truncate text-[12px] font-semibold text-[#0F172A]">
            {ownerId ? (
              <Link to={`/admin/vehicle-owners/${ownerId}`} className="hover:text-[#2563EB] hover:underline">
                {ownerName || `Owner #${ownerId}`}
              </Link>
            ) : (
              <span className="text-[#94A3B8]">Not linked</span>
            )}
          </dd>
          <dd className="mt-0.5 text-[10.5px] text-[#64748B] tabular-nums">
            {owner?.mobile ? formatMobile(owner.mobile) : 'Owner mobile missing'}
          </dd>
        </div>
        <div className="min-w-0">
          <dt className="text-[9.5px] font-bold uppercase tracking-[0.08em] text-[#94A3B8]">Vehicle</dt>
          {vehicle?.vehicle_number ? (
            <>
              <dd className="mt-0.5 truncate font-mono text-[12px] font-bold text-[#0F172A]">
                {formatPlate(vehicle.vehicle_number)}
              </dd>
              <dd className="mt-0.5 truncate text-[10.5px] text-[#64748B]">
                {[vehicleTypeLabel(vehicle.vehicle_type), vehicleSizeLabel(vehicle)].filter(Boolean).join(' · ') || 'Size missing'}
              </dd>
            </>
          ) : (
            <dd className="mt-0.5">
              <button
                type="button"
                onClick={onAssign}
                className="inline-flex items-center gap-1 rounded-lg border border-[#FDE68A] bg-[#FEF3C7] px-2 py-1 text-[10.5px] font-bold text-[#92400E] hover:bg-[#FDE68A]"
              >
                <Truck className="h-3 w-3" /> + Assign Vehicle
              </button>
              {suggestion ? (
                <p className="mt-1 truncate text-[10px] text-[#64748B]">
                  <span
                    className={`mr-1 rounded-full border px-1.5 py-0.5 text-[9px] font-bold ${
                      sameOwnerMatch
                        ? 'border-[#A7F3D0] bg-[#ECFDF5] text-[#047857]'
                        : 'border-[#FDE68A] bg-[#FEF3C7] text-[#92400E]'
                    }`}
                  >
                    {sameOwnerMatch ? 'Same-owner match' : 'Cross-owner'}
                  </span>
                  <span className="font-mono font-semibold">{formatPlate(suggestion.vehicle_number)}</span>
                </p>
              ) : null}
            </dd>
          )}
        </div>
        <div className="col-span-2 min-w-0 border-t border-[#F1F5F9] pt-2.5">
          <dt className="text-[9.5px] font-bold uppercase tracking-[0.08em] text-[#94A3B8]">Licence / compliance</dt>
          <dd className="mt-1 flex flex-wrap items-center gap-1.5">
            {row.license_number ? (
              <span className="font-mono text-[11px] font-bold text-[#0F172A]">{row.license_number}</span>
            ) : (
              <button
                type="button"
                onClick={onInspect}
                className="inline-flex items-center gap-1 rounded-md border border-[#FDE68A] bg-[#FEF3C7] px-1.5 py-0.5 text-[10px] font-bold text-[#92400E]"
              >
                <AlertTriangle className="h-2.5 w-2.5" /> Add DL no.
              </button>
            )}
            {row.license_class ? (
              <span className="rounded bg-[#F1F5F9] px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide text-[#475569]">
                {row.license_class}
              </span>
            ) : null}
            {row.license_expiry ? (
              <span
                className="inline-flex items-center gap-1 rounded-full border px-1.5 py-0.5 text-[9.5px] font-bold"
                style={{ backgroundColor: dlTone.bg, borderColor: dlTone.border, color: dlTone.text }}
              >
                <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: dlTone.dot }} />
                {dlTone.label} · {formatDate(row.license_expiry)}
              </span>
            ) : (
              <button
                type="button"
                onClick={onInspect}
                className="inline-flex items-center gap-1 rounded-md border border-[#FDE68A] bg-[#FEF3C7] px-1.5 py-0.5 text-[10px] font-bold text-[#92400E]"
              >
                <AlertTriangle className="h-2.5 w-2.5" /> Add DL expiry
              </button>
            )}
          </dd>
        </div>
      </dl>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[#F1F5F9] pt-3">
        <p className="text-[10.5px] text-[#64748B] tabular-nums">
          Today: <span className="font-bold text-[#0F172A]">{Number(row.today_trips_count || 0)}</span> trip{Number(row.today_trips_count || 0) === 1 ? '' : 's'}
        </p>
        {activeTrip?.trip_id ? (
          <Link
            to={`/admin/trips/${activeTrip.trip_id}`}
            className="inline-flex items-center gap-1 font-mono text-[10.5px] font-bold text-[#2563EB] hover:underline"
          >
            {activeTrip.trip_number || `Trip #${activeTrip.trip_id}`}
            <ExternalLink className="h-2.5 w-2.5" />
          </Link>
        ) : (
          <span className="text-[10px] text-[#94A3B8] tabular-nums">
            Last active {formatDate(row.updated_at || row.created_at) || '—'}
          </span>
        )}
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-[#F1F5F9] pt-3">
        {readiness.state === 'ON_TRIP' ? (
          <>
            {activeTrip?.trip_id ? (
              <Link
                to={`/admin/trips/${activeTrip.trip_id}`}
                className="inline-flex h-8 flex-1 items-center justify-center gap-1 rounded-lg border border-[#BFDBFE] bg-[#EFF6FF] px-2.5 text-[11.5px] font-semibold text-[#1D4ED8] hover:bg-[#DBEAFE]"
              >
                <Activity className="h-3 w-3" /> On Trip <ExternalLink className="h-3 w-3" />
              </Link>
            ) : (
              <button
                type="button"
                disabled
                className="inline-flex h-8 flex-1 items-center justify-center gap-1 rounded-lg bg-slate-200 px-2.5 text-[11.5px] font-bold text-slate-500 cursor-not-allowed"
              >
                <Activity className="h-3 w-3" /> On Trip
              </button>
            )}
          </>
        ) : readiness.state === 'READY_TO_HIRE' ? (
          <button
            type="button"
            disabled={isInactive}
            onClick={onHire}
            title={isInactive ? 'Reactivate driver to use in Vehicle Hire' : 'Pick a trip and use this driver in Vehicle Hire'}
            className="inline-flex h-8 flex-1 items-center justify-center gap-1 rounded-lg bg-[#0B1E3B] px-2.5 text-[11.5px] font-bold text-white hover:bg-[#14325B] disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-400"
          >
            Hire <ArrowRight className="h-3 w-3" />
          </button>
        ) : readiness.state === 'NO_VEHICLE' ? (
          <button
            type="button"
            onClick={onAssign}
            title="Assign a vehicle first before hiring"
            className="inline-flex h-8 flex-1 items-center justify-center gap-1 rounded-lg border border-[#FDE68A] bg-[#FEF3C7] px-2.5 text-[11.5px] font-bold text-[#92400E] hover:bg-[#FDE68A]"
          >
            + Assign Vehicle <ArrowRight className="h-3 w-3" />
          </button>
        ) : readiness.state === 'DOC_ALERT' ? (
          <button
            type="button"
            disabled
            className="inline-flex h-8 flex-1 items-center justify-center gap-1 rounded-lg bg-[#FEF2F2] px-2.5 text-[11.5px] font-bold text-[#B91C1C] cursor-not-allowed"
            title={readiness.dl_alert ? 'Driving licence expired or not recorded — resolve before hiring' : 'Document/compliance alert — resolve before hiring'}
          >
            <ShieldAlert className="h-3 w-3" /> DL Alert
          </button>
        ) : readiness.state === 'INACTIVE' ? (
          <button
            type="button"
            disabled
            className="inline-flex h-8 flex-1 items-center justify-center gap-1 rounded-lg bg-slate-100 px-2.5 text-[11.5px] font-bold text-slate-400 cursor-not-allowed"
            title="Driver is inactive — reactivate to hire"
          >
            <X className="h-3 w-3" /> Inactive
          </button>
        ) : (
          <button
            type="button"
            disabled
            className="inline-flex h-8 flex-1 items-center justify-center gap-1 rounded-lg bg-slate-100 px-2.5 text-[11.5px] font-bold text-slate-400 cursor-not-allowed"
          >
            Not Ready
          </button>
        )}
        <button
          type="button"
          onClick={onInspect}
          className="inline-flex h-8 items-center rounded-lg border border-[#E2E8F0] bg-white px-2.5 text-[11.5px] font-semibold text-[#334155] hover:bg-[#F8FAFC]"
        >
          Inspect
        </button>
        <button
          type="button"
          onClick={onEdit}
          className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#E2E8F0] bg-white text-[#475569] hover:bg-[#F8FAFC]"
          aria-label="Edit driver"
          title="Edit driver"
        >
          <Pencil className="h-3.5 w-3.5" />
        </button>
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
          {isInactive ? 'Mark active' : 'Mark inactive'}
        </button>
      </div>
    </article>
  );
}
