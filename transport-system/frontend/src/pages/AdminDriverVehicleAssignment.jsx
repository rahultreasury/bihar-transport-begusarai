import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  CreditCard,
  Info,
  Link2,
  Loader2,
  MapPin,
  Phone,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Truck,
  Unlink,
  User,
  XCircle,
} from 'lucide-react';

import AdminShell from '../components/admin-premium/layout/AdminShell';
import EmptyState from '../components/admin-premium/ui/EmptyState';
import SectionCard from '../components/admin-premium/ui/SectionCard';
import { LoadingSkeleton } from '../components/admin-premium/ui/LoadingSkeleton';
import { adminAPI } from '../services/api';

const NAV_ITEMS = [
  { key: 'dashboard', label: 'Dashboard', icon: '▦' },
  { key: 'bookings', label: 'Bookings', icon: '⟐' },
  { key: 'owners', label: 'Transport Owners', icon: '⧉' },
  { key: 'vehicles', label: 'Vehicles', icon: '🚛' },
  { key: 'drivers', label: 'Drivers', icon: '⌁' },
  { key: 'analytics', label: 'Analytics', icon: '◷' },
  { key: 'ai', label: 'AI Insights', icon: '✦' },
];

const PAGE_SIZE = 50;

function getInitials(name) {
  if (!name) return '??';
  const parts = String(name).trim().split(/\s+/);
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
  return parts[0].slice(0, 2).toUpperCase();
}

function parsePositiveInt(value) {
  const parsed = Number.parseInt(value, 10);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : null;
}

function cancelled(error) {
  return (
    error?.code === 'ERR_CANCELED' ||
    error?.name === 'CanceledError' ||
    error?.name === 'AbortError' ||
    error?.message === 'canceled'
  );
}

function errorText(error, fallback) {
  if (cancelled(error)) return null;
  return (
    error?.response?.data?.message ||
    error?.response?.data?.error ||
    error?.message ||
    fallback
  );
}

function ownerName(resource) {
  if (!resource) return null;
  return (
    resource.owner_name ||
    resource.owner?.owner_name ||
    resource.owner?.company_name ||
    resource.transportOwner?.owner_name ||
    resource.transportOwner?.company_name ||
    resource.transport_owner_name ||
    null
  );
}

function ownerId(resource) {
  if (!resource) return null;
  if (resource.owner_id !== undefined) return resource.owner_id;
  if (resource.transport_owner_id !== undefined) return resource.transport_owner_id;
  return resource.owner?.owner_id ?? resource.transportOwner?.owner_id ?? null;
}

function driverName(driver) {
  return driver?.driver_name || driver?.user?.full_name || 'Driver';
}

function vehicleName(vehicle) {
  return vehicle?.vehicle_name || vehicle?.vehicle_number || 'Vehicle';
}

function statusLabel(resource, type) {
  if (type === 'driver') {
    return String(resource?.status || 'unknown').replace(/_/g, ' ');
  }
  return String(resource?.current_status || (resource?.is_available ? 'available' : 'inactive')).replace(/_/g, ' ');
}

function isAvailable(resource, type) {
  if (!resource) return false;
  if (type === 'driver') {
    return resource.status === 'available' && resource.is_available !== false;
  }
  return (
    (!resource.current_status || resource.current_status === 'available') &&
    resource.is_available !== false
  );
}

function ownerCompatibility(driver, vehicle) {
  const d = ownerId(driver);
  const v = ownerId(vehicle);
  if (d === null && v === null) return 'both_ownerless';
  if (d === null || v === null) return 'owner_missing';
  return Number(d) === Number(v) ? 'compatible' : 'mismatch';
}

function Toast({ toast, onClose }) {
  if (!toast) return null;
  const isError = toast.type === 'error';
  const isWarning = toast.type === 'warning';
  return (
    <div
      className={`fixed right-4 top-4 z-[80] flex max-w-md items-start gap-3 rounded-2xl border px-4 py-3 shadow-xl ${
        isError
          ? 'border-red-200 bg-red-50 text-red-800'
          : isWarning
            ? 'border-amber-200 bg-amber-50 text-amber-900'
            : 'border-emerald-200 bg-emerald-50 text-emerald-800'
      }`}
      role="status"
    >
      {isError ? (
        <XCircle className="mt-0.5 h-5 w-5 shrink-0" />
      ) : isWarning ? (
        <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" />
      ) : (
        <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0" />
      )}
      <p className="flex-1 text-sm font-medium">{toast.message}</p>
      <button type="button" onClick={onClose} className="text-xs font-bold opacity-60 hover:opacity-100">
        ✕
      </button>
    </div>
  );
}

function ErrorPanel({ title = 'Unable to load data', message, onRetry, compact = false }) {
  return (
    <div
      className={`rounded-2xl border border-red-200 bg-red-50/70 ${compact ? 'p-4' : 'p-5'}`}
      role="alert"
    >
      <div className="flex items-start gap-3">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-red-100 text-red-600">
          <AlertTriangle className="h-5 w-5" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-red-800">{title}</p>
          <p className="mt-1 text-sm text-red-700">{message || 'The request failed. Please try again.'}</p>
          {onRetry ? (
            <button
              type="button"
              onClick={onRetry}
              className="mt-3 inline-flex items-center gap-2 rounded-xl border border-red-300 bg-white px-3 py-2 text-xs font-semibold text-red-700 transition hover:bg-red-100"
            >
              <RefreshCw className="h-3.5 w-3.5" /> Retry
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );
}

function StatusBadge({ resource, type }) {
  const available = isAvailable(resource, type);
  return (
    <span className={`bt-badge ${available ? 'bt-badge-success' : 'bt-badge-warning'} capitalize`}>
      {statusLabel(resource, type)}
    </span>
  );
}

function ResourceCard({
  type,
  label,
  data,
  loading,
  error,
  onRetry,
  placeholderTitle,
  placeholderSubtitle,
  selected = false,
  entry = false,
}) {
  const isDriver = type === 'driver';
  const Icon = isDriver ? User : Truck;
  const name = isDriver ? driverName(data) : vehicleName(data);
  const code = isDriver ? data?.driver_code : data?.vehicle_number;
  const owner = ownerName(data);
  const assignedTo = isDriver
    ? data?.currentVehicle?.vehicle_number || null
    : data?.driver_name || data?.driver?.driver_name || null;

  if (loading) {
    return (
      <div className="bt-card relative overflow-hidden p-5">
        <div className="flex items-center gap-4">
          <LoadingSkeleton className="h-14 w-14 rounded-2xl" />
          <div className="flex-1 space-y-2">
            <LoadingSkeleton className="h-3 w-20" />
            <LoadingSkeleton className="h-5 w-48" />
            <LoadingSkeleton className="h-3 w-32" />
          </div>
        </div>
        <div className="mt-5 grid grid-cols-2 gap-3">
          {[0, 1, 2, 3].map((key) => (
            <LoadingSkeleton key={key} className="h-12" />
          ))}
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="bt-card p-5">
        <ErrorPanel title={`${label} could not be loaded`} message={error} onRetry={onRetry} compact />
      </div>
    );
  }

  if (!data) {
    return (
      <div className="flex min-h-[250px] flex-col items-center justify-center rounded-2xl border border-dashed border-border/80 bg-card/30 p-6 text-center">
        <span className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-muted/10 text-muted">
          <Icon className="h-6 w-6" />
        </span>
        <p className="text-sm font-semibold text-text">{placeholderTitle}</p>
        <p className="mt-1 max-w-xs text-xs text-muted">{placeholderSubtitle}</p>
      </div>
    );
  }

  return (
    <div
      className={`bt-card relative overflow-hidden p-5 transition ${
        selected ? 'ring-2 ring-bt-orange/50' : ''
      }`}
    >
      <div className="flex items-start gap-4">
        <div
          className={`flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl text-lg font-bold text-white ${
            isDriver
              ? 'bg-gradient-to-br from-amber-500 to-orange-600'
              : 'bg-gradient-to-br from-sky-600 to-blue-800'
          }`}
        >
          {isDriver ? getInitials(name) : <Truck className="h-6 w-6" />}
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[10px] font-bold uppercase tracking-[0.14em] text-muted">{label}</span>
            {entry ? <span className="bt-badge bt-badge-navy bt-badge-plain">Entry resource</span> : null}
            {selected ? <span className="bt-badge bt-badge-accent bt-badge-plain">Selected</span> : null}
          </div>
          <h3 className="mt-1 truncate text-lg font-bold text-bt-navy">{name}</h3>
          <p className="mt-0.5 truncate font-mono text-xs text-muted">{code || 'No code on record'}</p>
        </div>
        <StatusBadge resource={data} type={type} />
      </div>

      <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="rounded-xl border border-border/60 bg-card/40 p-3">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-muted">
            {isDriver ? 'Mobile' : 'Vehicle type'}
          </p>
          <p className="mt-1 flex items-center gap-1.5 text-sm font-semibold text-text">
            {isDriver ? (
              <>
                <Phone className="h-3.5 w-3.5 text-muted" /> {data.mobile || '—'}
              </>
            ) : (
              <>
                <Truck className="h-3.5 w-3.5 text-muted" /> {data.vehicle_type || '—'}
              </>
            )}
          </p>
        </div>
        <div className="rounded-xl border border-border/60 bg-card/40 p-3">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-muted">Transport owner</p>
          <p className={`mt-1 truncate text-sm font-semibold ${owner ? 'text-text' : 'text-amber-700'}`}>
            {owner || 'Owner missing'}
          </p>
        </div>
        <div className="rounded-xl border border-border/60 bg-card/40 p-3">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-muted">
            {isDriver ? 'Driving licence' : 'Capacity / location'}
          </p>
          <p className="mt-1 truncate text-sm font-semibold text-text">
            {isDriver
              ? data.license_number || '—'
              : data.capacity_kg
                ? `${Number(data.capacity_kg).toLocaleString('en-IN')} kg`
                : data.base_location || '—'}
          </p>
        </div>
        <div className="rounded-xl border border-border/60 bg-card/40 p-3">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-muted">Current assignment</p>
          <p className="mt-1 truncate text-sm font-semibold text-text">
            {assignedTo || <span className="text-emerald-700">Not assigned</span>}
          </p>
        </div>
      </div>

      {!owner ? (
        <div className="mt-4 flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs text-amber-800">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>
            This {isDriver ? 'driver' : 'vehicle'} has no transport owner. Owner compatibility must be resolved
            before it can be paired with an owned {isDriver ? 'vehicle' : 'driver'}.
          </span>
        </div>
      ) : null}
    </div>
  );
}

function ResultRow({ item, type, selected, onSelect, overrideAllowed = false }) {
  const isDriver = type === 'driver';
  const compatible = item.assignable !== false;
  const ownerReviewSelectable = overrideAllowed && item.section === 'owner_review';
  const selectable = compatible || ownerReviewSelectable;
  const available = isAvailable(item, type);
  const name = isDriver ? driverName(item) : vehicleName(item);
  const code = isDriver ? item.driver_code : item.vehicle_number;
  const owner = ownerName(item);

  return (
    <div
      className={`group flex flex-col gap-3 rounded-2xl border p-3 transition sm:flex-row sm:items-center ${
        selected
          ? 'border-bt-orange bg-bt-orange-light/40'
          : selectable
            ? 'border-border/60 bg-card/40 hover:border-bt-orange/40 hover:bg-card'
            : 'border-border/60 bg-muted/5 opacity-80'
      }`}
    >
      <div
        className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-sm font-bold text-white ${
          isDriver
            ? 'bg-gradient-to-br from-amber-500 to-orange-600'
            : 'bg-gradient-to-br from-sky-600 to-blue-800'
        }`}
      >
        {isDriver ? getInitials(name) : <Truck className="h-5 w-5" />}
      </div>

      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <p className="truncate text-sm font-semibold text-text">{name}</p>
          <span className="font-mono text-[10px] text-muted">{code || '—'}</span>
          {selected ? <CheckCircle2 className="h-4 w-4 text-bt-orange" /> : null}
        </div>
        <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
          {isDriver ? (
            <>
              <span className="inline-flex items-center gap-1">
                <Phone className="h-3 w-3" /> {item.mobile || '—'}
              </span>
              <span className="inline-flex items-center gap-1">
                <CreditCard className="h-3 w-3" /> {item.license_number || 'No licence'}
              </span>
            </>
          ) : (
            <>
              <span className="capitalize">{item.vehicle_type || '—'}</span>
              <span className="inline-flex items-center gap-1">
                <MapPin className="h-3 w-3" /> {item.base_location || 'Location not set'}
              </span>
              {item.capacity_kg ? <span>{Number(item.capacity_kg).toLocaleString('en-IN')} kg</span> : null}
            </>
          )}
          <span className="inline-flex items-center gap-1">
            <Link2 className="h-3 w-3" /> {owner || 'Owner missing'}
          </span>
        </div>
        {!selectable ? (
          <p className="mt-1.5 flex items-center gap-1 text-[11px] font-medium text-amber-700">
            <ShieldAlert className="h-3.5 w-3.5" />
            {item.ineligibility_message || 'Not compatible with the selected resource.'}
          </p>
        ) : null}
      </div>

      <div className="flex items-center justify-between gap-2 sm:justify-end">
        <span className={`bt-badge ${available ? 'bt-badge-success' : 'bt-badge-warning'}`}>
          {statusLabel(item, type)}
        </span>
        <button
          type="button"
          disabled={!selectable || selected}
          onClick={() => onSelect(item)}
          className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold transition ${
            selected
              ? 'bg-bt-orange-light text-bt-orange-dark'
              : selectable
                ? 'border border-border/70 bg-white text-bt-navy hover:border-bt-orange hover:text-bt-orange-dark'
                : 'cursor-not-allowed border border-border/60 bg-muted/10 text-muted'
          }`}
        >
          {selected ? 'Selected' : selectable ? 'Select' : 'Blocked'}
          {!selected && selectable ? <ArrowRight className="h-3.5 w-3.5" /> : null}
        </button>
      </div>
    </div>
  );
}

export default function AdminDriverVehicleAssignment() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const driverIdParam = parsePositiveInt(searchParams.get('driverId'));
  const vehicleIdParam = parsePositiveInt(searchParams.get('vehicleId'));
  const mode = driverIdParam ? 'driver' : vehicleIdParam ? 'vehicle' : null;
  const entryId = mode === 'driver' ? driverIdParam : mode === 'vehicle' ? vehicleIdParam : null;
  const counterpartType = mode === 'driver' ? 'vehicle' : 'driver';

  const [driver, setDriver] = useState(null);
  const [vehicle, setVehicle] = useState(null);
  const [selectedDriver, setSelectedDriver] = useState(null);
  const [selectedVehicle, setSelectedVehicle] = useState(null);

  const [entryLoading, setEntryLoading] = useState(Boolean(mode));
  const [entryError, setEntryError] = useState('');
  const [entryRevision, setEntryRevision] = useState(0);

  const [items, setItems] = useState([]);
  const [pagination, setPagination] = useState({
    page: 1,
    limit: PAGE_SIZE,
    total: 0,
    pages: 0,
    hasPrev: false,
    hasNext: false,
  });
  const [meta, setMeta] = useState(null);
  const [listLoading, setListLoading] = useState(Boolean(mode));
  const [listError, setListError] = useState('');
  const [listRevision, setListRevision] = useState(0);
  const [page, setPage] = useState(1);

  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [ownerFilter, setOwnerFilter] = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  const [includeIncompatible, setIncludeIncompatible] = useState(false);
  const [section, setSection] = useState('available');

  const [filterOptions, setFilterOptions] = useState({ owners: [], vehicleTypes: [] });
  const [filterOptionsError, setFilterOptionsError] = useState('');
  const [filterRevision, setFilterRevision] = useState(0);

  const [activeAssignment, setActiveAssignment] = useState(null);
  const [activeAssignmentLoading, setActiveAssignmentLoading] = useState(false);
  const [unassignArmed, setUnassignArmed] = useState(false);
  const [unassigning, setUnassigning] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState(null);
  const [successState, setSuccessState] = useState(null);

  const [toast, setToast] = useState(null);
  const listTimeoutRef = useRef(null);

  const showToast = useCallback((message, type = 'success') => {
    setToast({ message, type });
  }, []);

  useEffect(() => {
    if (!toast) return undefined;
    const timer = setTimeout(() => setToast(null), 5500);
    return () => clearTimeout(timer);
  }, [toast]);

  // ------------------------------------------------------------------
  // Debounced search
  // ------------------------------------------------------------------
  useEffect(() => {
    if (listTimeoutRef.current) clearTimeout(listTimeoutRef.current);
    listTimeoutRef.current = setTimeout(() => {
      setDebouncedSearch(search.trim());
      setPage(1);
    }, 320);
    return () => {
      if (listTimeoutRef.current) clearTimeout(listTimeoutRef.current);
    };
  }, [search]);

  useEffect(() => {
    setPage(1);
  }, [ownerFilter, typeFilter, includeIncompatible, section]);

  // ------------------------------------------------------------------
  // Filter options (real database values)
  // ------------------------------------------------------------------
  useEffect(() => {
    let mounted = true;
    setFilterOptionsError('');
    adminAPI
      .getAssignmentFilterOptions()
      .then((response) => {
        if (!mounted) return;
        if (response.data?.success) {
          setFilterOptions({
            owners: response.data.data?.owners || [],
            vehicleTypes: response.data.data?.vehicleTypes || [],
          });
        } else {
          setFilterOptionsError('Owner and type filters could not be loaded.');
        }
      })
      .catch((error) => {
        if (!mounted) return;
        setFilterOptionsError(errorText(error, 'Owner and type filters could not be loaded.'));
      });
    return () => {
      mounted = false;
    };
  }, [filterRevision]);

  // ------------------------------------------------------------------
  // Selected entry resource
  // ------------------------------------------------------------------
  useEffect(() => {
    if (!mode || !entryId) {
      setEntryLoading(false);
      setEntryError('');
      return undefined;
    }

    const controller = new AbortController();
    let mounted = true;
    setEntryLoading(true);
    setEntryError('');

    const request =
      mode === 'driver'
        ? adminAPI.getDriver(entryId, { signal: controller.signal })
        : adminAPI.getVehicle(entryId, { signal: controller.signal });

    request
      .then((response) => {
        if (!mounted) return;
        const payload = response.data;
        if (!payload?.success || !payload?.data) {
          throw new Error(payload?.message || 'The selected resource could not be loaded.');
        }
        if (mode === 'driver') setDriver(payload.data);
        else setVehicle(payload.data);
      })
      .catch((error) => {
        if (!mounted || cancelled(error)) return;
        setEntryError(errorText(error, 'The selected resource could not be loaded.'));
      })
      .finally(() => {
        if (!mounted) return;
        setEntryLoading(false);
      });

    return () => {
      mounted = false;
      controller.abort();
    };
  }, [mode, entryId, entryRevision]);

  // Clear stale selections when the entry point changes.
  useEffect(() => {
    setSelectedDriver(null);
    setSelectedVehicle(null);
    setSuccessState(null);
    setSubmitError(null);
    setActiveAssignment(null);
    setPage(1);
    setSearch('');
    setDebouncedSearch('');
  }, [mode, entryId]);

  // ------------------------------------------------------------------
  // Available resources (server-side search + pagination)
  // ------------------------------------------------------------------
  useEffect(() => {
    if (!mode || !entryId || entryLoading || entryError) {
      setListLoading(false);
      return undefined;
    }

    const controller = new AbortController();
    let mounted = true;
    setListLoading(true);
    setListError('');

    const params = {
      page,
      limit: PAGE_SIZE,
      search: debouncedSearch || undefined,
      owner_id: ownerFilter === '' ? undefined : ownerFilter,
      include_incompatible: includeIncompatible ? 'true' : undefined,
      section: section || undefined,
    };
    if (mode === 'driver') {
      params.driverId = entryId;
      if (typeFilter) params.type = typeFilter;
    } else {
      params.vehicleId = entryId;
    }

    const request =
      mode === 'driver'
        ? adminAPI.getAssignmentAvailableVehicles(params, { signal: controller.signal })
        : adminAPI.getAssignmentAvailableDrivers(params, { signal: controller.signal });

    request
      .then((response) => {
        if (!mounted) return;
        const payload = response.data;
        if (!payload?.success) {
          throw new Error(payload?.message || 'Available resources could not be loaded.');
        }
        setItems(Array.isArray(payload.data) ? payload.data : []);
        setPagination(
          payload.pagination || {
            page,
            limit: PAGE_SIZE,
            total: 0,
            pages: 0,
            hasPrev: false,
            hasNext: false,
          }
        );
        setMeta(payload.meta || null);
      })
      .catch((error) => {
        if (!mounted || cancelled(error)) return;
        // A failed request is NOT an empty result. Surface the real failure.
        setItems([]);
        setMeta(null);
        setPagination({ page, limit: PAGE_SIZE, total: 0, pages: 0, hasPrev: false, hasNext: false });
        setListError(errorText(error, 'Available resources could not be loaded.'));
      })
      .finally(() => {
        if (!mounted) return;
        setListLoading(false);
      });

    return () => {
      mounted = false;
      controller.abort();
    };
  }, [
    mode,
    entryId,
    entryLoading,
    entryError,
    page,
    debouncedSearch,
    ownerFilter,
    typeFilter,
    includeIncompatible,
    listRevision,
  ]);

  // ------------------------------------------------------------------
  // Active assignment of the entry resource
  // ------------------------------------------------------------------
  const entryAssignedPointer =
    mode === 'driver' ? driver?.current_vehicle_id : mode === 'vehicle' ? vehicle?.driver_id : null;

  useEffect(() => {
    if (!mode || !entryId || entryLoading || entryError || !entryAssignedPointer) {
      setActiveAssignment(null);
      setActiveAssignmentLoading(false);
      return undefined;
    }

    let mounted = true;
    setActiveAssignmentLoading(true);
    const params = mode === 'driver' ? { driverId: entryId } : { vehicleId: entryId };
    adminAPI
      .getAssignments({ ...params, status: 'active', limit: 1 })
      .then((response) => {
        if (!mounted) return;
        if (response.data?.success) {
          setActiveAssignment(response.data.data?.[0] || null);
        }
      })
      .catch(() => {
        if (mounted) setActiveAssignment(null);
      })
      .finally(() => {
        if (mounted) setActiveAssignmentLoading(false);
      });

    return () => {
      mounted = false;
    };
  }, [mode, entryId, entryLoading, entryError, entryAssignedPointer, entryRevision]);

  // ------------------------------------------------------------------
  // Derived state
  // ------------------------------------------------------------------
  const effectiveDriver = mode === 'driver' ? driver : selectedDriver;
  const effectiveVehicle = mode === 'vehicle' ? vehicle : selectedVehicle;
  const bothSelected = Boolean(effectiveDriver && effectiveVehicle);
  const compatibility = bothSelected ? ownerCompatibility(effectiveDriver, effectiveVehicle) : null;
  const ownerMismatch = compatibility === 'mismatch';
  const ownerMissing = compatibility === 'owner_missing';
  const bothOwnerless = compatibility === 'both_ownerless';
  const driverAvailable = isAvailable(effectiveDriver, 'driver');
  const vehicleAvailable = isAvailable(effectiveVehicle, 'vehicle');
  const driverUnassigned = !effectiveDriver?.current_vehicle_id;
  const vehicleUnassigned = !effectiveVehicle?.driver_id;

  const canOverrideOwnerless = meta?.viewer?.can_override_ownerless === true;
  const canConfirm =
    bothSelected &&
    !submitting &&
    !successState &&
    !ownerMismatch &&
    (ownerMissing ? canOverrideOwnerless : true) &&
    driverAvailable &&
    vehicleAvailable &&
    driverUnassigned &&
    vehicleUnassigned;

  const hiddenOwnerCount = meta?.counts?.hidden || 0;
  const hiddenOwnerMissing = meta?.counts?.hiddenOwnerMissing || 0;
  const hiddenOwnerMismatch = meta?.counts?.hiddenOwnerMismatch || 0;

  const ownerFilterOptions = useMemo(() => {
    const map = new Map();
    (filterOptions.owners || []).forEach((owner) => map.set(String(owner.id), owner.name));
    // Include owners present on the current page even if the options call failed.
    items.forEach((item) => {
      const id = ownerId(item);
      const name = ownerName(item);
      if (id !== null && id !== undefined && name && !map.has(String(id))) {
        map.set(String(id), name);
      }
    });
    return Array.from(map.entries()).map(([value, label]) => ({ value, label }));
  }, [filterOptions.owners, items]);

  const selectedAssignmentId = activeAssignment?.assignment_id || null;

  const resetCounterpart = useCallback(() => {
    if (mode === 'driver') setSelectedVehicle(null);
    else setSelectedDriver(null);
    setSubmitError(null);
  }, [mode]);

  const refreshAll = useCallback(() => {
    setEntryRevision((value) => value + 1);
    setListRevision((value) => value + 1);
  }, []);

  const dispatchAssignmentChanged = useCallback((detail) => {
    try {
      window.dispatchEvent(new CustomEvent('bt:assignment-changed', { detail }));
    } catch {
      /* non-browser environment */
    }
  }, []);

  const handleSelect = useCallback(
    (item) => {
      if (item?.assignable === false) return;
      setSubmitError(null);
      setSuccessState(null);
      if (mode === 'driver') setSelectedVehicle(item);
      else setSelectedDriver(item);
    },
    [mode]
  );

  const handleConfirm = useCallback(async () => {
    if (!effectiveDriver || !effectiveVehicle) {
      setSubmitError({ message: 'Select both a driver and a vehicle before confirming.' });
      return;
    }
    if (!canConfirm) {
      setSubmitError({
        message: ownerMismatch
          ? 'The driver and vehicle belong to different transport owners.'
          : ownerMissing
            ? 'One of the selected resources has no transport owner. Resolve the owner before assigning.'
            : 'This pair cannot be assigned. Review the resource status and try again.',
      });
      return;
    }

    const ownerOverride = ownerMissing && canOverrideOwnerless;
    const ownerOverrideReason = ownerOverride
      ? `Assigning ${vehicleName(effectiveVehicle)} (ownerless) to ${driverName(effectiveDriver)} (owner: ${ownerName(effectiveDriver)}). Owner will be linked on assignment.`
      : null;

    setSubmitting(true);
    setSubmitError(null);
    try {
      const response = await adminAPI.createAssignment({
        driverId: Number(effectiveDriver.driver_id),
        vehicleId: Number(effectiveVehicle.vehicle_id),
        ownerOverride,
        ownerOverrideReason,
      });
      const payload = response.data;
      if (!payload?.success) {
        throw new Error(payload?.message || 'Assignment failed.');
      }

      const data = payload.data || {};
      setDriver((previous) =>
        mode === 'driver' && data.driver ? data.driver : previous
      );
      setVehicle((previous) =>
        mode === 'vehicle' && data.vehicle ? data.vehicle : previous
      );
      if (mode === 'driver' && data.vehicle) setSelectedVehicle(data.vehicle);
      if (mode === 'vehicle' && data.driver) setSelectedDriver(data.driver);

      setSuccessState({
        message: payload.message || 'Driver assigned to vehicle successfully.',
        driver: data.driver || effectiveDriver,
        vehicle: data.vehicle || effectiveVehicle,
        assignment: data.assignment || null,
        ownerWarning: payload.ownerWarning || data.ownerWarning || null,
      });
      setToast({ message: payload.message || 'Assignment saved.', type: 'success' });
      refreshAll();
      dispatchAssignmentChanged({
        action: 'assigned',
        driverId: effectiveDriver.driver_id,
        vehicleId: effectiveVehicle.vehicle_id,
      });
    } catch (error) {
      if (cancelled(error)) return;
      const responseData = error?.response?.data;
      setSubmitError({
        message: errorText(error, 'Assignment failed. Please try again.'),
        code: responseData?.errorCode || null,
        data: responseData?.data || null,
      });
    } finally {
      setSubmitting(false);
    }
  }, [canConfirm, dispatchAssignmentChanged, effectiveDriver, effectiveVehicle, mode, ownerMismatch, ownerMissing, refreshAll]);

  const handleUnassign = useCallback(async () => {
    if (!selectedAssignmentId) return;
    setUnassigning(true);
    setSubmitError(null);
    try {
      const response = await adminAPI.unassignAssignment(selectedAssignmentId);
      if (!response.data?.success) {
        throw new Error(response.data?.message || 'Unassignment failed.');
      }
      const data = response.data.data || {};
      setDriver((previous) => {
        if (!previous) return previous;
        if (mode !== 'driver') return previous;
        return data.driver || { ...previous, current_vehicle_id: null };
      });
      setVehicle((previous) => {
        if (!previous) return previous;
        if (mode !== 'vehicle') return previous;
        return data.vehicle || { ...previous, driver_id: null, is_available: true };
      });
      if (mode === 'driver') setSelectedVehicle(data.vehicle || null);
      else setSelectedDriver(data.driver || null);
      setActiveAssignment(null);
      setUnassignArmed(false);
      setSuccessState(null);
      showToast('Driver unassigned from vehicle.', 'success');
      refreshAll();
      dispatchAssignmentChanged({
        action: 'unassigned',
        driverId: data.assignment?.driver_id || effectiveDriver?.driver_id,
        vehicleId: data.assignment?.vehicle_id || effectiveVehicle?.vehicle_id,
      });
    } catch (error) {
      if (cancelled(error)) return;
      setSubmitError({
        message: errorText(error, 'Unassignment failed. Please try again.'),
        code: error?.response?.data?.errorCode || null,
        data: error?.response?.data?.data || null,
      });
    } finally {
      setUnassigning(false);
    }
  }, [dispatchAssignmentChanged, effectiveDriver, effectiveVehicle, mode, refreshAll, selectedAssignmentId, showToast]);

  const clearFilters = useCallback(() => {
    setSearch('');
    setDebouncedSearch('');
    setOwnerFilter('');
    setTypeFilter('');
    setIncludeIncompatible(false);
    setSection('available');
    setPage(1);
  }, []);

  // ------------------------------------------------------------------
  // No entry point
  // ------------------------------------------------------------------
  if (!mode) {
    return (
      <AdminShell navItems={NAV_ITEMS} activeKey="drivers">
        <div className="mx-auto w-full max-w-4xl px-4 py-10 sm:px-6">
          <div className="bt-card p-8 text-center">
            <span className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-bt-orange-light text-bt-orange-dark">
              <Link2 className="h-7 w-7" />
            </span>
            <h1 className="text-2xl font-bold text-bt-navy">Assign Driver & Vehicle</h1>
            <p className="mx-auto mt-2 max-w-xl text-sm text-muted">
              Open this workspace from Driver Management or Vehicle Management. The selected resource is loaded
              automatically and only genuinely eligible counterparts are shown.
            </p>
            <div className="mt-6 flex flex-wrap justify-center gap-3">
              <button type="button" className="bt-btn bt-btn-accent" onClick={() => navigate('/admin/drivers')}>
                <User className="h-4 w-4" /> Open Driver Management
              </button>
              <button type="button" className="bt-btn bt-btn-secondary" onClick={() => navigate('/admin/vehicles')}>
                <Truck className="h-4 w-4" /> Open Vehicle Management
              </button>
            </div>
          </div>
        </div>
      </AdminShell>
    );
  }

  const backTarget = mode === 'driver' ? '/admin/drivers' : '/admin/vehicles';
  const pageStatus = entryError
    ? 'Action needed'
    : successState
      ? 'Assignment saved'
      : entryLoading
        ? 'Loading'
        : 'Ready to assign';

  return (
    <AdminShell navItems={NAV_ITEMS} activeKey={mode === 'driver' ? 'drivers' : 'vehicles'}>
      <Toast toast={toast} onClose={() => setToast(null)} />

      <div className="mx-auto w-full max-w-[1500px] px-4 pb-10 pt-4 sm:px-6 lg:px-8">
        {/* Header */}
        <header className="mb-5 flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div className="flex items-start gap-3">
            <button
              type="button"
              onClick={() => navigate(backTarget)}
              className="mt-1 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-border/70 bg-white text-bt-navy transition hover:border-bt-orange hover:text-bt-orange-dark"
              aria-label={`Back to ${mode === 'driver' ? 'Driver' : 'Vehicle'} Management`}
            >
              <ArrowLeft className="h-4 w-4" />
            </button>
            <div>
              <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-bt-orange-dark">
                Driver & Vehicle Assignment
              </p>
              <h1 className="mt-1 text-2xl font-bold tracking-tight text-bt-navy sm:text-3xl">
                Assign Driver & Vehicle
              </h1>
              <p className="mt-1 max-w-2xl text-sm text-muted">
                {mode === 'driver'
                  ? 'The driver is locked as the entry resource. Choose from every genuinely eligible vehicle in the database.'
                  : 'The vehicle is locked as the entry resource. Choose from every genuinely eligible driver in the database.'}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 pl-13 lg:pl-0">
            <span
              className={`bt-badge ${
                entryError
                  ? 'bt-badge-danger'
                  : successState
                    ? 'bt-badge-success'
                    : entryLoading
                      ? 'bt-badge-info'
                      : 'bt-badge-accent'
              }`}
            >
              {pageStatus}
            </span>
            <button
              type="button"
              onClick={refreshAll}
              disabled={entryLoading}
              className="bt-btn bt-btn-secondary bt-btn-sm"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${entryLoading ? 'animate-spin' : ''}`} /> Refresh
            </button>
          </div>
        </header>

        {/* Selected resources */}
        <div className="grid gap-4 lg:grid-cols-[1fr_auto_1fr] lg:items-stretch">
          <ResourceCard
            type="driver"
            label="Driver"
            data={effectiveDriver}
            loading={mode === 'driver' && entryLoading}
            error={mode === 'driver' ? entryError : ''}
            onRetry={mode === 'driver' ? () => setEntryRevision((value) => value + 1) : undefined}
            selected={Boolean(effectiveDriver)}
            entry={mode === 'driver'}
            placeholderTitle={mode === 'vehicle' ? 'Select an eligible driver' : 'Driver not loaded'}
            placeholderSubtitle={
              mode === 'vehicle'
                ? 'Pick a driver from the available list below. Their details will appear here.'
                : 'Retry loading the selected driver.'
            }
          />

          <div className="hidden items-center justify-center lg:flex">
            <span className="flex h-10 w-10 items-center justify-center rounded-full border border-border/70 bg-white text-bt-orange-dark shadow-sm">
              <Link2 className="h-4 w-4" />
            </span>
          </div>

          <ResourceCard
            type="vehicle"
            label="Vehicle"
            data={effectiveVehicle}
            loading={mode === 'vehicle' && entryLoading}
            error={mode === 'vehicle' ? entryError : ''}
            onRetry={mode === 'vehicle' ? () => setEntryRevision((value) => value + 1) : undefined}
            selected={Boolean(effectiveVehicle)}
            entry={mode === 'vehicle'}
            placeholderTitle={mode === 'driver' ? 'Select an eligible vehicle' : 'Vehicle not loaded'}
            placeholderSubtitle={
              mode === 'driver'
                ? 'Pick a vehicle from the available list below. Its details will appear here.'
                : 'Retry loading the selected vehicle.'
            }
          />
        </div>

        {/* Owner policy banner */}
        {bothSelected && (ownerMismatch || ownerMissing || bothOwnerless) ? (
          <div
            className={`mt-4 flex items-start gap-3 rounded-2xl border px-4 py-3 text-sm ${
              ownerMismatch
                ? 'border-red-200 bg-red-50 text-red-800'
                : 'border-amber-200 bg-amber-50 text-amber-900'
            }`}
          >
            {ownerMismatch ? (
              <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0" />
            ) : (
              <Info className="mt-0.5 h-5 w-5 shrink-0" />
            )}
            <div>
              <p className="font-semibold">
                {ownerMismatch
                  ? 'Transport owners do not match'
                  : ownerMissing
                    ? 'Transport owner is missing'
                    : 'Both resources are ownerless'}
              </p>
              <p className="mt-0.5 text-xs">
                {ownerMismatch ? (
                  <>
                    {driverName(effectiveDriver)} belongs to <strong>{ownerName(effectiveDriver)}</strong>, while{' '}
                    {vehicleName(effectiveVehicle)} belongs to <strong>{ownerName(effectiveVehicle)}</strong>. Move
                    both resources under the same owner before assigning.
                  </>
                ) : ownerMissing ? (
                  <>
                    One side has no transport owner. Resolve the owner record first — an owner is never assigned
                    implicitly.
                  </>
                ) : (
                  <>
                    Assignment is allowed, but no transport owner will be linked to either resource. You can
                    assign an owner later from the management pages.
                  </>
                )}
              </p>
            </div>
          </div>
        ) : null}

        {/* Active assignment */}
        {activeAssignment || activeAssignmentLoading ? (
          <div className="mt-4 rounded-2xl border border-sky-200 bg-sky-50 px-4 py-3">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-start gap-2 text-sm text-sky-900">
                <Link2 className="mt-0.5 h-4 w-4 shrink-0" />
                <div>
                  <p className="font-semibold">
                    {activeAssignmentLoading
                      ? 'Checking the active assignment…'
                      : `Currently assigned: ${activeAssignment?.driver_name || 'Driver'} → ${
                          activeAssignment?.vehicle_number || 'Vehicle'
                        }`}
                  </p>
                  {activeAssignment?.assigned_at ? (
                    <p className="mt-0.5 text-xs text-sky-700">
                      Since {new Date(activeAssignment.assigned_at).toLocaleString('en-IN')}
                    </p>
                  ) : null}
                </div>
              </div>
              {activeAssignment && !activeAssignmentLoading ? (
                unassignArmed ? (
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={handleUnassign}
                      disabled={unassigning}
                      className="bt-btn bt-btn-danger bt-btn-sm"
                    >
                      {unassigning ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Unlink className="h-3.5 w-3.5" />}
                      {unassigning ? 'Unassigning…' : 'Confirm unassign'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setUnassignArmed(false)}
                      disabled={unassigning}
                      className="bt-btn bt-btn-ghost bt-btn-sm"
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setUnassignArmed(true)}
                    className="bt-btn bt-btn-secondary bt-btn-sm"
                  >
                    <Unlink className="h-3.5 w-3.5" /> Unassign
                  </button>
                )
              ) : null}
            </div>
          </div>
        ) : null}

        {/* Available resources (hidden when the entry resource itself failed to
            load — a failed request must never be presented as "no resources") */}
        {!entryError ? (
        <>
        <div className="mt-5">
          <SectionCard
            title={mode === 'driver' ? 'Available Vehicles' : 'Available Drivers'}
            subtitle={
              mode === 'driver'
                ? 'Vehicles with no active driver assignment, no active trip and no conflicting booking.'
                : 'Drivers with no active vehicle assignment, no active trip and no conflicting booking.'
            }
            icon={mode === 'driver' ? Truck : User}
            action={
              <div className="flex flex-col items-end gap-1 min-w-[180px]">
                <p className="text-2xl font-bold text-bt-navy">
                  {listError ? '—' : pagination.total.toLocaleString('en-IN')}
                </p>
                <p className="text-[10px] font-semibold uppercase tracking-wider text-muted">Total</p>
                {meta?.counts && (
                  <div className="flex flex-wrap gap-1.5 mt-1 text-[10px]">
                    <span className="px-2 py-0.5 rounded bg-emerald-100 text-emerald-700">
                      Available: {meta.counts.available || 0}
                    </span>
                    <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-700">
                      Owner Review: {meta.counts.owner_review || 0}
                    </span>
                    <span className="px-2 py-0.5 rounded bg-red-100 text-red-700">
                      Different Owner: {meta.counts.incompatible_owner || 0}
                    </span>
                    <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700">
                      Unavailable: {meta.counts.unavailable || 0}
                    </span>
                  </div>
                )}
              </div>
            }
          >
            {/* Search + filters */}
            <div className="mb-4 space-y-3">
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
                <input
                  type="text"
                  value={search}
                  onChange={(event) => {
                    setSearch(event.target.value);
                    setPage(1);
                  }}
                  placeholder={
                    mode === 'driver'
                      ? 'Search registration, vehicle name, type or owner across the complete database…'
                      : 'Search driver name, code, mobile, licence or owner across the complete database…'
                  }
                  className="bt-input pl-9"
                  aria-label={mode === 'driver' ? 'Search available vehicles' : 'Search available drivers'}
                />
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <SlidersHorizontal className="h-4 w-4 text-muted" />
                <select
                  value={ownerFilter}
                  onChange={(event) => setOwnerFilter(event.target.value)}
                  className="bt-select bt-input-sm w-auto min-w-[190px]"
                  aria-label="Filter by transport owner"
                >
                  <option value="">All transport owners</option>
                  <option value="none">No owner</option>
                  {ownerFilterOptions.map((owner) => (
                    <option key={owner.value} value={owner.value}>
                      {owner.label}
                    </option>
                  ))}
                </select>

                {mode === 'driver' ? (
                  <select
                    value={typeFilter}
                    onChange={(event) => setTypeFilter(event.target.value)}
                    className="bt-select bt-input-sm w-auto min-w-[160px]"
                    aria-label="Filter by vehicle type"
                  >
                    <option value="">All vehicle types</option>
                    {(filterOptions.vehicleTypes || []).map((type) => (
                      <option key={type} value={type}>
                        {String(type).replace(/_/g, ' ')}
                      </option>
                    ))}
                  </select>
                ) : null}

                <select
                  value={section}
                  onChange={(event) => setSection(event.target.value)}
                  className="bt-select bt-input-sm w-auto min-w-[200px]"
                  aria-label="Filter by eligibility section"
                >
                  <option value="available">Available — Same Owner</option>
                  <option value="owner_review">Requires Owner Review</option>
                  <option value="incompatible_owner">Different Owner</option>
                  <option value="unavailable">Operationally Unavailable</option>
                </select>

                {hiddenOwnerCount > 0 || includeIncompatible ? (
                  <button
                    type="button"
                    onClick={() => setIncludeIncompatible((value) => !value)}
                    className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                      includeIncompatible
                        ? 'border-amber-300 bg-amber-50 text-amber-800'
                        : 'border-border/70 bg-white text-muted hover:text-bt-navy'
                    }`}
                  >
                    <ShieldAlert className="h-3.5 w-3.5" />
                    {includeIncompatible ? 'Hide ownership conflicts' : `Show ownership conflicts (${hiddenOwnerCount})`}
                  </button>
                ) : null}

                {(search || ownerFilter || typeFilter || includeIncompatible) ? (
                  <button
                    type="button"
                    onClick={clearFilters}
                    className="inline-flex items-center gap-1 rounded-xl px-2.5 py-2 text-xs font-semibold text-muted hover:text-bt-navy"
                  >
                    <XCircle className="h-3.5 w-3.5" /> Clear filters
                  </button>
                ) : null}
              </div>

              {!listError && hiddenOwnerCount > 0 && section === 'available' ? (
                <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
                  <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>
                    {hiddenOwnerCount.toLocaleString('en-IN')} otherwise available{' '}
                    {mode === 'driver' ? 'vehicles' : 'drivers'} hidden by owner compatibility
                    {hiddenOwnerMissing > 0 || hiddenOwnerMismatch > 0 ? (
                      <>
                        {' '}
                        ({hiddenOwnerMissing.toLocaleString('en-IN')} missing an owner,{' '}
                        {hiddenOwnerMismatch.toLocaleString('en-IN')} belong to a different owner)
                      </>
                    ) : null}
                    . Use the section filter above to review them.
                  </span>
                </div>
              ) : null}

              {filterOptionsError ? (
                <div className="flex items-center justify-between gap-2 rounded-xl border border-border/60 bg-card/40 px-3 py-2 text-xs text-muted">
                  <span>{filterOptionsError}</span>
                  <button
                    type="button"
                    onClick={() => setFilterRevision((value) => value + 1)}
                    className="font-semibold text-bt-orange-dark"
                  >
                    Retry
                  </button>
                </div>
              ) : null}
            </div>

            {/* Results */}
            {listError ? (
              <ErrorPanel
                title="Available resources could not be loaded"
                message={listError}
                onRetry={() => setListRevision((value) => value + 1)}
              />
            ) : listLoading ? (
              <div className="space-y-2.5" role="status" aria-busy="true" aria-label="Loading available resources">
                {Array.from({ length: 6 }).map((_, index) => (
                  <div key={index} className="flex items-center gap-3 rounded-2xl border border-border/60 p-3">
                    <LoadingSkeleton className="h-11 w-11 rounded-xl" />
                    <div className="flex-1 space-y-2">
                      <LoadingSkeleton className="h-3.5 w-48" />
                      <LoadingSkeleton className="h-3 w-72" />
                    </div>
                    <LoadingSkeleton className="h-8 w-20" />
                  </div>
                ))}
              </div>
            ) : items.length === 0 ? (
              <EmptyState
                title={
                  search || ownerFilter || typeFilter
                    ? 'No resources match these filters'
                    : `No eligible ${mode === 'driver' ? 'vehicles' : 'drivers'}`
                }
                subtitle={
                  search || ownerFilter || typeFilter
                    ? 'Search runs across the complete database. Clear or adjust the filters and try again.'
                    : section === 'available'
                    ? 'No vehicles with the same transport owner are currently available for assignment.'
                    : section === 'owner_review'
                    ? 'No ownerless vehicles are currently available for assignment.'
                    : section === 'incompatible_owner'
                    ? 'No vehicles with a different transport owner are currently available for assignment.'
                    : 'No operationally unavailable resources to display.'
                }
                action={
                  search || ownerFilter || typeFilter || includeIncompatible ? (
                    <button type="button" onClick={clearFilters} className="bt-btn bt-btn-secondary bt-btn-sm">
                      Clear filters
                    </button>
                  ) : null
                }
              />
            ) : (
              <div className="space-y-2.5">
                {items.map((item) => {
                  const isDriver = counterpartType === 'driver';
                  const selected = isDriver
                    ? String(selectedDriver?.driver_id) === String(item.driver_id)
                    : String(selectedVehicle?.vehicle_id) === String(item.vehicle_id);
                  return (
                    <ResultRow
                      key={isDriver ? item.driver_id : item.vehicle_id}
                      item={item}
                      type={counterpartType}
                      selected={selected}
                      onSelect={handleSelect}
                      overrideAllowed={canOverrideOwnerless}
                    />
                  );
                })}
              </div>
            )}

            {/* Pagination */}
            {!listError && !listLoading && pagination.total > 0 ? (
              <div className="mt-4 flex flex-col gap-2 border-t border-border/60 pt-4 sm:flex-row sm:items-center sm:justify-between">
                <p className="text-xs text-muted">
                  Showing{' '}
                  <strong className="text-text">
                    {(pagination.page - 1) * pagination.limit + 1}–
                    {Math.min(pagination.page * pagination.limit, pagination.total)}
                  </strong>{' '}
                  of <strong className="text-text">{pagination.total.toLocaleString('en-IN')}</strong> eligible{' '}
                  {mode === 'driver' ? 'vehicles' : 'drivers'}
                </p>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setPage((value) => Math.max(1, value - 1))}
                    disabled={!pagination.hasPrev || listLoading}
                    className="bt-btn bt-btn-secondary bt-btn-sm disabled:opacity-40"
                  >
                    <ChevronLeft className="h-3.5 w-3.5" /> Previous
                  </button>
                  <span className="min-w-[110px] text-center text-xs font-semibold text-muted">
                    Page {pagination.page} of {Math.max(1, pagination.pages)}
                  </span>
                  <button
                    type="button"
                    onClick={() => setPage((value) => value + 1)}
                    disabled={!pagination.hasNext || listLoading}
                    className="bt-btn bt-btn-secondary bt-btn-sm disabled:opacity-40"
                  >
                    Next <ChevronRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ) : null}
          </SectionCard>
        </div>

        {/* Summary / confirmation */}
        <div className="mt-5">
          {successState ? (
            <div className="overflow-hidden rounded-2xl border border-emerald-200 bg-white shadow-sm">
              <div className="flex items-start gap-3 border-b border-emerald-100 bg-emerald-50 px-5 py-4">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700">
                  <CheckCircle2 className="h-5 w-5" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-bold text-emerald-900">{successState.message}</p>
                  <p className="mt-0.5 text-xs text-emerald-800">
                    {driverName(successState.driver)} is now linked to {vehicleName(successState.vehicle)}. Both
                    management modules and the assignment history show the same relationship.
                  </p>
                </div>
              </div>
              <div className="grid gap-3 p-5 sm:grid-cols-2">
                <div className="rounded-xl border border-border/60 bg-card/40 p-3">
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-muted">Driver</p>
                  <p className="mt-1 text-sm font-semibold text-text">{driverName(successState.driver)}</p>
                  <p className="text-xs text-muted">{successState.driver?.mobile || '—'}</p>
                </div>
                <div className="rounded-xl border border-border/60 bg-card/40 p-3">
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-muted">Vehicle</p>
                  <p className="mt-1 text-sm font-semibold text-text">{vehicleName(successState.vehicle)}</p>
                  <p className="font-mono text-xs text-muted">{successState.vehicle?.vehicle_number || '—'}</p>
                </div>
              </div>
              {successState.ownerWarning === 'BOTH_OWNERLESS' ? (
                <div className="mx-5 mb-4 flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                  Both resources are ownerless. No transport owner was linked during this assignment.
                </div>
              ) : null}
              <div className="flex flex-wrap gap-2 border-t border-border/60 px-5 py-4">
                <button type="button" className="bt-btn bt-btn-accent bt-btn-sm" onClick={() => navigate('/admin/drivers')}>
                  <User className="h-3.5 w-3.5" /> Driver Management
                </button>
                <button type="button" className="bt-btn bt-btn-secondary bt-btn-sm" onClick={() => navigate('/admin/vehicles')}>
                  <Truck className="h-3.5 w-3.5" /> Vehicle Management
                </button>
                <button
                  type="button"
                  className="bt-btn bt-btn-ghost bt-btn-sm"
                  onClick={() => {
                    setSuccessState(null);
                    resetCounterpart();
                    refreshAll();
                  }}
                >
                  Assign another
                </button>
              </div>
            </div>
          ) : (
            <SectionCard
              title="Assignment Summary"
              subtitle="Validate the complete relationship before writing it to the database."
              icon={Sparkles}
            >
              {!bothSelected ? (
                <div className="flex items-start gap-3 rounded-xl border border-dashed border-border/70 bg-card/30 px-4 py-5 text-sm text-muted">
                  <Info className="mt-0.5 h-4 w-4 shrink-0" />
                  <p>
                    Select {mode === 'driver' ? 'an available vehicle' : 'an available driver'} from the list above
                    to review the assignment summary. Nothing is written until you confirm.
                  </p>
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="flex flex-col items-stretch gap-3 sm:flex-row sm:items-center">
                    <div className="flex flex-1 items-center gap-3 rounded-xl border border-border/60 bg-card/40 p-3">
                      <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-amber-500 to-orange-600 text-xs font-bold text-white">
                        {getInitials(driverName(effectiveDriver))}
                      </span>
                      <div className="min-w-0">
                        <p className="text-[10px] font-semibold uppercase tracking-wider text-muted">Driver</p>
                        <p className="truncate text-sm font-semibold text-text">{driverName(effectiveDriver)}</p>
                        <p className="truncate text-xs text-muted">{ownerName(effectiveDriver) || 'Owner missing'}</p>
                      </div>
                    </div>
                    <span className="mx-auto flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-bt-orange-light text-bt-orange-dark">
                      <ArrowRight className="h-4 w-4" />
                    </span>
                    <div className="flex flex-1 items-center gap-3 rounded-xl border border-border/60 bg-card/40 p-3">
                      <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-sky-600 to-blue-800 text-white">
                        <Truck className="h-4 w-4" />
                      </span>
                      <div className="min-w-0">
                        <p className="text-[10px] font-semibold uppercase tracking-wider text-muted">Vehicle</p>
                        <p className="truncate text-sm font-semibold text-text">{vehicleName(effectiveVehicle)}</p>
                        <p className="truncate font-mono text-xs text-muted">
                          {effectiveVehicle.vehicle_number || '—'}
                        </p>
                      </div>
                    </div>
                  </div>

                  <div className="grid gap-3 sm:grid-cols-3">
                    <div className="rounded-xl border border-border/60 bg-card/40 p-3">
                      <p className="text-[10px] font-semibold uppercase tracking-wider text-muted">Driver status</p>
                      <p className="mt-1 text-sm font-semibold capitalize text-text">
                        {statusLabel(effectiveDriver, 'driver')}
                      </p>
                    </div>
                    <div className="rounded-xl border border-border/60 bg-card/40 p-3">
                      <p className="text-[10px] font-semibold uppercase tracking-wider text-muted">Vehicle status</p>
                      <p className="mt-1 text-sm font-semibold capitalize text-text">
                        {statusLabel(effectiveVehicle, 'vehicle')}
                      </p>
                    </div>
                    <div className="rounded-xl border border-border/60 bg-card/40 p-3">
                      <p className="text-[10px] font-semibold uppercase tracking-wider text-muted">Owner check</p>
                      <p
                        className={`mt-1 flex items-center gap-1.5 text-sm font-semibold ${
                          ownerMismatch ? 'text-red-700' : ownerMissing ? 'text-amber-700' : 'text-emerald-700'
                        }`}
                      >
                        {ownerMismatch || ownerMissing ? (
                          <ShieldAlert className="h-4 w-4" />
                        ) : (
                          <ShieldCheck className="h-4 w-4" />
                        )}
                        {ownerMismatch
                          ? 'Mismatch'
                          : ownerMissing
                            ? 'Owner missing'
                            : bothOwnerless
                              ? 'Both ownerless'
                              : 'Compatible'}
                      </p>
                    </div>
                  </div>

                  {submitError ? (
                    <ErrorPanel
                      title={submitError.code ? `Assignment blocked (${submitError.code})` : 'Assignment failed'}
                      message={submitError.message}
                      compact
                    />
                  ) : null}

                  {!driverUnassigned || !vehicleUnassigned ? (
                    <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
                      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                      One of these resources already has an active assignment. Use Unassign above before creating a
                      new relationship.
                    </div>
                  ) : null}

                  <div className="flex flex-col gap-2 border-t border-border/60 pt-4 sm:flex-row sm:items-center sm:justify-between">
                    <p className="text-xs text-muted">
                      This writes the paired pointers and one active history row in a single transaction.
                    </p>
                    <button
                      type="button"
                      onClick={handleConfirm}
                      disabled={!canConfirm}
                      className="bt-btn bt-btn-accent disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {submitting ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <CheckCircle2 className="h-4 w-4" />
                      )}
                      {submitting ? 'Saving assignment…' : 'Confirm Assignment'}
                    </button>
                  </div>
                </div>
              )}
            </SectionCard>
          )}
        </div>
        </>
        ) : null}
      </div>
    </AdminShell>
  );
}
