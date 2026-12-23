import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  ChevronLeft,
  ChevronRight,
  Loader2,
  Power,
  RefreshCw,
  Trash2,
  X,
} from 'lucide-react';

import { adminAPI } from '../services/api';
import AdminShell from '../components/admin-premium/layout/AdminShell';
import { DEFAULT_NAV_ITEMS } from '../components/admin-premium/layout/adminNavigation';
import { LoadingSkeleton } from '../components/admin-premium/ui/LoadingSkeleton';
import FleetKpiCards from '../components/admin-premium/fleet/FleetKpiCards';
import FleetReadinessBar from '../components/admin-premium/fleet/FleetReadinessBar';
import QuickPairModal from '../components/admin-premium/fleet/QuickPairModal';
import TripPickerForHireModal from '../components/admin-premium/fleet/TripPickerForHireModal';
import VehicleDetailDrawer from '../components/admin-premium/fleet/VehicleDetailDrawer';
import VehicleOwnerRegisterModal from '../components/admin-premium/owners/VehicleOwnerRegisterModal';
import VehicleRegisterModal from '../components/admin-premium/vehicles/VehicleRegisterModal';
import VendorOwnerDrawer from '../components/admin-premium/owners/VendorOwnerDrawer';
import VendorPaymentModal from '../components/admin-premium/owners/VendorPaymentModal';
import OwnerApplicationsTab from '../components/admin-premium/owners/OwnerApplicationsTab';
import OwnerSettlementsTab from '../components/admin-premium/owners/OwnerSettlementsTab';
import OwnerMasterTable, { OwnerCardsView } from '../components/admin-premium/owners/OwnerMasterTable';
import VehicleDocumentRenewModal from '../components/admin-premium/owners/VehicleDocumentRenewModal';
import {
  OwnerTitleRow,
  OwnerToolbar,
  OwnerTopBar,
} from '../components/admin-premium/owners/OwnerConsoleChrome';
import {
  apiErrorDetails,
  formatINR,
  isHireReady,
  ownerKycMeta,
  ownerRolePillLabel,
} from '../components/admin-premium/owners/ownerConsoleUtils';
import {
  broadcastDataChange,
  useCrossPageSync,
} from '../hooks/useCrossPageSync';
import {
  copyText,
  downloadCsv,
  formatPlate,
  normalizeMobile,
  useDebouncedValue,
} from '../components/admin-premium/fleet/fleetUtils';

const PAGE_SIZE = 10;
const DEFAULT_SORT_BY = 'vehicles';
const DEFAULT_SORT_ORDER = 'desc';
const DEFAULT_SORT_VALUE = 'vehicles:desc';

// Page-local label override only: canonical navigation data (routes, icons,
// order) is reused untouched so the global Operations Console header and
// sidebar behaviour stay identical.
const OWNER_CONSOLE_NAV_ITEMS = DEFAULT_NAV_ITEMS.map((item) => (
  item.key === 'owners' ? { ...item, label: 'Vendor Owners' } : item
));

const EXPORT_COLUMNS = [
  { label: 'Owner ID', value: (row) => row.owner_id ?? '' },
  { label: 'Owner Code', value: (row) => row.owner_code || '' },
  { label: 'Owner Name', value: (row) => row.owner_name || '' },
  { label: 'Company / Alias', value: (row) => row.company_name || '' },
  { label: 'Role', value: (row) => ownerRolePillLabel(row) },
  { label: 'Owner Type', value: (row) => row.owner_type || '' },
  { label: 'Status', value: (row) => row.status || '' },
  { label: 'KYC', value: (row) => ownerKycMeta(row).label },
  { label: 'Mobile', value: (row) => row.mobile || '' },
  { label: 'Alternate Mobile', value: (row) => row.alternate_mobile || '' },
  { label: 'City', value: (row) => row.city || '' },
  { label: 'State', value: (row) => row.state || '' },
  { label: 'GST Number', value: (row) => row.gst_number || '' },
  { label: 'PAN Number', value: (row) => row.pan_number || '' },
  { label: 'Owned Vehicles', value: (row) => (Array.isArray(row.vehicles) ? row.vehicles.length : 0) },
  { label: 'Ready to Hire', value: (row) => Number(row.vehicleSummary?.readyToHire) || 0 },
  { label: 'On Trip', value: (row) => Number(row.vehicleSummary?.onTrip) || 0 },
  { label: 'Needs Driver', value: (row) => Number(row.vehicleSummary?.needsDriver) || 0 },
  { label: 'Doc Alert', value: (row) => Number(row.vehicleSummary?.docAlert) || 0 },
  { label: 'Same-Owner Pair Matches', value: (row) => Number(row.vehicleSummary?.sameOwnerMatches) || 0 },
  { label: 'Payable Due', value: (row) => (row.payableAvailable === false ? '' : Number(row.payableDue) || 0) },
  {
    label: 'Payable Status',
    value: (row) => {
      if (row.payableAvailable === false) return 'Ledger unavailable';
      const payable = Number(row.payableDue) || 0;
      if (payable > 0) return 'Outstanding';
      if (payable < 0) return 'Receivable';
      return 'Settled';
    },
  },
];

function ErrorBanner({ error, onRetry, title }) {
  if (!error) return null;
  return (
    <div className="flex flex-wrap items-start justify-between gap-2 rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-3.5 py-3" role="alert">
      <div className="flex min-w-0 items-start gap-2">
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#B91C1C]" />
        <div className="min-w-0">
          <p className="break-words text-[12px] font-semibold leading-snug text-[#991B1B]">
            {title}: {error.message}
          </p>
          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[10.5px] text-[#B91C1C]/85">
            {error.status ? <span>HTTP {error.status}</span> : null}
            {error.code ? <span>Code: {error.code}</span> : null}
            {error.requestId ? <span className="font-mono">Request ID: {error.requestId}</span> : null}
          </div>
        </div>
      </div>
      <button
        type="button"
        onClick={onRetry}
        className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg border border-[#FCA5A5] bg-white px-2.5 text-[11px] font-semibold text-[#991B1B] hover:bg-[#FEE2E2]"
      >
        <RefreshCw className="h-3 w-3" /> Retry
      </button>
    </div>
  );
}

export default function AdminPartners() {
  const [activeTab, setActiveTab] = useState('owners');
  const [viewMode, setViewMode] = useState('table');
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebouncedValue(search, 300);
  const [statusFilter, setStatusFilter] = useState('');
  const [cityFilter, setCityFilter] = useState('');
  const [ownerGroup, setOwnerGroup] = useState('');
  const [chip, setChip] = useState('');
  const [sortBy, setSortBy] = useState(DEFAULT_SORT_BY);
  const [sortOrder, setSortOrder] = useState(DEFAULT_SORT_ORDER);

  const [owners, setOwners] = useState([]);
  const [summary, setSummary] = useState(null);
  const [pagination, setPagination] = useState({ page: 1, limit: PAGE_SIZE, total: 0, pages: 1 });
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState(null);
  const [exporting, setExporting] = useState(false);
  const [expanded, setExpanded] = useState(() => new Set());
  const loadedOnceRef = useRef(false);
  const requestRef = useRef(0);

  const [applicationsCount, setApplicationsCount] = useState(null);
  const [settlementsCount, setSettlementsCount] = useState(null);
  const [settlementsFocus, setSettlementsFocus] = useState({ token: 0, search: '' });

  const [registerOpen, setRegisterOpen] = useState(false);
  const [editingOwner, setEditingOwner] = useState(null);
  const [togglingId, setTogglingId] = useState(null);
  const [deactivateTarget, setDeactivateTarget] = useState(null);
  const [deactivateError, setDeactivateError] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleteError, setDeleteError] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const [drawerOwnerId, setDrawerOwnerId] = useState(null);
  const [drawerSnapshot, setDrawerSnapshot] = useState(null);
  const [drawerVersion, setDrawerVersion] = useState(0);

  const [quickPair, setQuickPair] = useState({ open: false, focusIds: [] });
  const [inspectVehicleId, setInspectVehicleId] = useState(null);
  const [addVehicle, setAddVehicle] = useState({ open: false, owner: null });
  const [renewVehicle, setRenewVehicle] = useState(null);
  const [tripPicker, setTripPicker] = useState({
    open: false,
    vehicleId: null,
    driverId: null,
    vehicleLabel: '',
    driverLabel: '',
  });

  const [paymentTarget, setPaymentTarget] = useState(null);
  const [settlementsRefreshKey, setSettlementsRefreshKey] = useState(0);

  const [toast, setToast] = useState(null);
  const toastTimerRef = useRef(null);
  const ignoreNextSyncRef = useRef(0);

  const showToast = useCallback((message, type = 'success') => {
    setToast({ message, type });
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToast(null), 4200);
  }, []);

  useEffect(() => () => {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
  }, []);

  const fetchApplicationsCount = useCallback(async () => {
    try {
      const res = await adminAPI.getPartnerApplications({
        page: 1,
        limit: 1,
        status: 'pending',
      });
      const payload = res?.data || {};
      if (payload.success) {
        setApplicationsCount(Number(payload.pagination?.total) || 0);
      }
    } catch {
      // The tab badge is non-blocking — keep the last known count on failure.
    }
  }, []);

  useEffect(() => {
    fetchApplicationsCount();
  }, [fetchApplicationsCount]);

  const handleApplicationsCount = useCallback((count) => {
    const next = Number(count);
    setApplicationsCount(Number.isFinite(next) ? next : 0);
  }, []);

  const handleSettlementsCount = useCallback((count) => {
    const next = Number(count);
    setSettlementsCount(Number.isFinite(next) ? next : 0);
  }, []);

  const fetchOwners = useCallback(async ({
    targetPage = 1,
    silent = false,
    broadcast = false,
  } = {}) => {
    const reqId = ++requestRef.current;
    if (silent) setRefreshing(true);
    else setLoading(true);
    setError(null);
    try {
      const params = {
        page: targetPage,
        limit: PAGE_SIZE,
        search: debouncedSearch.trim() || undefined,
        status: statusFilter || undefined,
        city: cityFilter || undefined,
        owner_group: ownerGroup || undefined,
        chip: chip || undefined,
        sort_by: sortBy,
        sort_order: sortOrder,
      };
      const res = await adminAPI.getVehicleOwners(params);
      const payload = res?.data || {};
      if (!payload.success) {
        throw { response: { data: payload, status: res?.status } };
      }
      if (reqId !== requestRef.current) return;

      setOwners(Array.isArray(payload.data) ? payload.data : []);
      const nextSummary = payload.summary || null;
      setSummary(nextSummary);
      if (nextSummary && nextSummary.pendingSettlements !== undefined) {
        setSettlementsCount(Number(nextSummary.pendingSettlements) || 0);
      }
      const nextPagination = payload.pagination || { page: targetPage, limit: PAGE_SIZE, total: 0, pages: 1 };
      setPagination(nextPagination);

      const pages = Math.max(1, Number(nextPagination.pages) || 1);
      if (Number(nextPagination.total) > 0 && targetPage > pages) {
        setPage(pages);
      }
      if (broadcast) broadcastDataChange('owners');
    } catch (err) {
      if (reqId !== requestRef.current) return;
      setError(apiErrorDetails(err, 'Failed to load vendor owners'));
    } finally {
      if (reqId === requestRef.current) {
        setLoading(false);
        setRefreshing(false);
        loadedOnceRef.current = true;
      }
    }
  }, [debouncedSearch, statusFilter, cityFilter, ownerGroup, chip, sortBy, sortOrder]);

  useEffect(() => {
    fetchOwners({ targetPage: page, silent: loadedOnceRef.current });
  }, [fetchOwners, page]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleSync = useCallback(() => {
    if (ignoreNextSyncRef.current > 0) {
      ignoreNextSyncRef.current -= 1;
      return;
    }
    fetchOwners({ targetPage: page, silent: true });
  }, [fetchOwners, page]);

  useCrossPageSync({ onChanged: handleSync });

  const refreshAfterWrite = useCallback(() => {
    ignoreNextSyncRef.current += 1;
    broadcastDataChange('owners');
    fetchOwners({ targetPage: page, silent: true });
    fetchApplicationsCount();
    setDrawerVersion((v) => v + 1);
    setSettlementsRefreshKey((k) => k + 1);
  }, [fetchOwners, fetchApplicationsCount, page]);

  const drawerOwner = useMemo(() => {
    if (!drawerOwnerId) return null;
    return owners.find((o) => o.owner_id === drawerOwnerId) || drawerSnapshot;
  }, [owners, drawerOwnerId, drawerSnapshot]);

  const openDrawer = useCallback((owner) => {
    setDrawerSnapshot(owner);
    setDrawerOwnerId(owner.owner_id);
  }, []);

  const closeDrawer = useCallback(() => {
    setDrawerOwnerId(null);
    setDrawerSnapshot(null);
  }, []);

  const toggleExpanded = useCallback((ownerId) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(ownerId)) next.delete(ownerId);
      else next.add(ownerId);
      return next;
    });
  }, []);

  const allExpanded = owners.length > 0 && owners.every((o) => expanded.has(o.owner_id));
  const expandAll = useCallback(() => {
    setExpanded(new Set(owners.map((o) => o.owner_id)));
  }, [owners]);
  const collapseAll = useCallback(() => {
    setExpanded(new Set());
  }, []);

  const toggleOwnerStatus = useCallback(async (owner, nextStatus, fromConfirm = false) => {
    if (!owner || togglingId != null) return false;
    setTogglingId(owner.owner_id);
    if (fromConfirm) setDeactivateError(null);
    try {
      const res = await adminAPI.toggleVehicleOwnerStatus(owner.owner_id, nextStatus);
      const data = res?.data || {};
      if (!data.success) {
        throw { response: { data, status: res?.status } };
      }
      showToast(
        nextStatus === 'active'
          ? `${owner.owner_name || owner.company_name || 'Vendor Owner'} activated.`
          : `${owner.owner_name || owner.company_name || 'Vendor Owner'} deactivated.`,
        'success',
      );
      refreshAfterWrite();
      return true;
    } catch (err) {
      const details = apiErrorDetails(err, 'Failed to update vendor owner status');
      if (fromConfirm) {
        setDeactivateError(details);
      } else {
        showToast(
          `${details.message}${details.requestId ? ` (Request ID: ${details.requestId})` : ''}`,
          'error',
        );
      }
      return false;
    } finally {
      setTogglingId(null);
    }
  }, [togglingId, refreshAfterWrite, showToast]);

  const handleRequestToggleStatus = useCallback((owner) => {
    if (!owner || togglingId != null) return;
    if (String(owner.status || '').toLowerCase() === 'active') {
      setDeactivateError(null);
      setDeactivateTarget(owner);
    } else {
      toggleOwnerStatus(owner, 'active');
    }
  }, [toggleOwnerStatus, togglingId]);

  const handleConfirmDeactivate = useCallback(async () => {
    if (!deactivateTarget || togglingId != null) return;
    const ok = await toggleOwnerStatus(deactivateTarget, 'inactive', true);
    if (ok) {
      setDeactivateTarget(null);
      setDeactivateError(null);
    }
  }, [deactivateTarget, toggleOwnerStatus, togglingId]);

  const handleRequestDelete = useCallback((owner) => {
    if (!owner) return;
    setDeleteError(null);
    setDeleteTarget(owner);
  }, []);

  const handleDeleteOwner = useCallback(async () => {
    if (!deleteTarget || deleting) return;
    setDeleting(true);
    setDeleteError(null);
    try {
      const res = await adminAPI.deleteVehicleOwner(deleteTarget.owner_id);
      const data = res?.data || {};
      if (!data.success) {
        throw { response: { data, status: res?.status } };
      }
      const message = String(data.message || 'Vendor Owner deleted')
        .replace(/transport owner/gi, 'Vendor Owner');
      showToast(message, 'success');
      if (drawerOwnerId === deleteTarget.owner_id) closeDrawer();
      setDeleteTarget(null);
      refreshAfterWrite();
    } catch (err) {
      const details = apiErrorDetails(err, 'Failed to delete vendor owner');
      details.message = String(details.message || '').replace(/transport owner/gi, 'Vendor Owner');
      const raw = err?.response?.data;
      const rawDetails = raw?.error?.details || raw?.details;
      if (Array.isArray(rawDetails) && rawDetails.length > 0) {
        const text = rawDetails.map((d) => (typeof d === 'string' ? d : d?.message)).filter(Boolean).join(' ');
        if (text) details.message = `${details.message} ${text}`;
      }
      setDeleteError(details);
    } finally {
      setDeleting(false);
    }
  }, [deleteTarget, deleting, drawerOwnerId, closeDrawer, refreshAfterWrite, showToast]);

  const openQuickPair = useCallback((focusIds = []) => {
    setQuickPair({ open: true, focusIds: Array.isArray(focusIds) ? focusIds : [] });
  }, []);

  const handlePairVehicle = useCallback((vehicle) => {
    if (!vehicle?.vehicle_id) return;
    openQuickPair([vehicle.vehicle_id]);
  }, [openQuickPair]);

  const handlePairSelfVehicle = useCallback((vehicle) => {
    if (!vehicle?.vehicle_id) return;
    openQuickPair([vehicle.vehicle_id]);
  }, [openQuickPair]);

  const handlePairSelfOwner = useCallback((owner) => {
    if (!owner) return;
    const vehicles = Array.isArray(owner.vehicles) ? owner.vehicles : [];
    const unassigned = vehicles.filter((v) => !v?.assignedDriver && !v?.readiness?.has_driver);
    const targets = unassigned.length > 0 ? unassigned : vehicles;
    openQuickPair(targets.map((v) => v.vehicle_id).filter((id) => id != null));
  }, [openQuickPair]);

  const handleQuickPairOwner = useCallback((owner) => {
    const vehicles = Array.isArray(owner?.vehicles) ? owner.vehicles : [];
    const matched = vehicles.filter((v) => v?.isSameOwnerMatch);
    const targets = matched.length > 0 ? matched : vehicles;
    openQuickPair(targets.map((v) => v.vehicle_id).filter((id) => id != null));
  }, [openQuickPair]);

  const handleAddVehicle = useCallback((owner) => {
    if (!owner?.owner_id) return;
    setAddVehicle({ open: true, owner });
  }, []);

  const handleRenewDoc = useCallback((vehicle) => {
    if (!vehicle?.vehicle_id) return;
    setRenewVehicle(vehicle);
  }, []);

  const handleHireVehicle = useCallback((vehicle, owner) => {
    if (!vehicle || !isHireReady(vehicle)) return;
    const driver = vehicle.assignedDriver || vehicle.assigned_driver || vehicle.driver || null;
    const driverId = driver?.driver_id ?? vehicle.driver_id ?? owner?.driverProfile?.driver_id ?? null;
    const driverLabel = driver?.driver_name
      || vehicle.driver_name
      || owner?.driverProfile?.driver_name
      || '';
    setTripPicker({
      open: true,
      vehicleId: vehicle.vehicle_id,
      driverId: driverId || null,
      vehicleLabel: formatPlate(vehicle.vehicle_number),
      driverLabel,
    });
  }, []);

  const handlePaymentSuccess = useCallback((result) => {
    const already = Boolean(result?.already_recorded);
    const voucher = result?.voucher_number || result?.transaction?.voucher_number || '';
    showToast(
      already
        ? 'Vendor payment was already recorded (idempotent replay).'
        : `Vendor payment recorded${voucher ? ` · ${voucher}` : ''}.`,
      'success',
    );
    setPaymentTarget(null);
    refreshAfterWrite();
  }, [refreshAfterWrite, showToast]);

  const handleCopyMobile = useCallback(async (value) => {
    const digits = normalizeMobile(value);
    if (!digits) return;
    const ok = await copyText(digits);
    showToast(ok ? 'Mobile number copied.' : 'Could not copy mobile number.', ok ? 'success' : 'error');
  }, [showToast]);

  const handleTabChange = useCallback((key) => {
    if (key === 'owners' && activeTab !== 'owners' && loadedOnceRef.current) {
      fetchOwners({ targetPage: page, silent: true });
    }
    if (key !== 'owners') fetchApplicationsCount();
    setActiveTab(key);
  }, [activeTab, fetchApplicationsCount, fetchOwners, page]);

  const handleChipClick = useCallback((key) => {
    if (key === '') {
      setChip('');
      setOwnerGroup('');
    } else if (key === 'fleet' || key === 'driver') {
      setChip('');
      setOwnerGroup(key);
    } else {
      setChip(key);
      setOwnerGroup('');
    }
    setPage(1);
  }, []);

  const handleKpiSelect = useCallback((key) => {
    if (key === 'total') {
      setOwnerGroup('');
      setChip('');
      setStatusFilter('');
      setCityFilter('');
      setSearch('');
      setPage(1);
      return;
    }
    if (key === 'ownedVehicles') {
      setOwnerGroup('');
      setChip((prev) => (prev === 'has_vehicles' ? '' : 'has_vehicles'));
      setPage(1);
      return;
    }
    if (key === 'driverOwners') {
      setChip('');
      setOwnerGroup((prev) => (prev === 'driver' ? '' : 'driver'));
      setPage(1);
      return;
    }
    if (key === 'multiVehicle') {
      setOwnerGroup('');
      setChip((prev) => (prev === 'multi_vehicle' ? '' : 'multi_vehicle'));
      setPage(1);
      return;
    }
    if (key === 'readyToHire') {
      setOwnerGroup('');
      setChip((prev) => (prev === 'ready_to_hire' ? '' : 'ready_to_hire'));
      setPage(1);
      return;
    }
    if (key === 'pendingPayable') {
      setOwnerGroup('');
      setChip((prev) => (prev === 'payable_due' ? '' : 'payable_due'));
      setPage(1);
    }
  }, []);

  const handleResetFilters = useCallback(() => {
    setSearch('');
    setStatusFilter('');
    setCityFilter('');
    setOwnerGroup('');
    setChip('');
    setSortBy(DEFAULT_SORT_BY);
    setSortOrder(DEFAULT_SORT_ORDER);
    setPage(1);
  }, []);

  const handleSortChange = useCallback((value) => {
    const [nextBy, nextOrder] = String(value || DEFAULT_SORT_VALUE).split(':');
    setSortBy(nextBy || DEFAULT_SORT_BY);
    setSortOrder(nextOrder || DEFAULT_SORT_ORDER);
    setPage(1);
  }, []);

  const handleExportCsv = useCallback(async () => {
    if (exporting) return;
    setExporting(true);
    try {
      const baseParams = {
        limit: 100,
        search: debouncedSearch.trim() || undefined,
        status: statusFilter || undefined,
        city: cityFilter || undefined,
        owner_group: ownerGroup || undefined,
        chip: chip || undefined,
        sort_by: sortBy,
        sort_order: sortOrder,
      };
      let rows = [];
      let nextPage = 1;
      let totalPages = 1;
      do {
        const res = await adminAPI.getVehicleOwners({ ...baseParams, page: nextPage });
        const payload = res?.data || {};
        if (!payload.success) {
          throw { response: { data: payload, status: res?.status } };
        }
        rows = rows.concat(Array.isArray(payload.data) ? payload.data : []);
        totalPages = Math.max(1, Number(payload.pagination?.pages) || 1);
        nextPage += 1;
      } while (nextPage <= totalPages && nextPage <= 50);
      downloadCsv('vendor-owners.csv', EXPORT_COLUMNS, rows);
      showToast(`Exported ${rows.length.toLocaleString('en-IN')} vendor owner${rows.length === 1 ? '' : 's'} to CSV.`, 'success');
    } catch (err) {
      const details = apiErrorDetails(err, 'Could not export vendor owners');
      showToast(
        `${details.message}${details.requestId ? ` (Request ID: ${details.requestId})` : ''}`,
        'error',
      );
    } finally {
      setExporting(false);
    }
  }, [exporting, debouncedSearch, statusFilter, cityFilter, ownerGroup, chip, sortBy, sortOrder, showToast]);

  const handleOpenRegister = useCallback(() => {
    setEditingOwner(null);
    setRegisterOpen(true);
  }, []);

  const kpiItems = useMemo(() => {
    const s = summary;
    const hasSummary = Boolean(s);
    const readNumber = (primary, alias) => {
      if (!hasSummary) return null;
      const raw = s[primary] !== undefined && s[primary] !== null ? s[primary] : s[alias];
      if (raw === undefined || raw === null || raw === '') return null;
      const n = Number(raw);
      return Number.isFinite(n) ? n : null;
    };
    const total = readNumber('total', 'totalOwners');
    const fleet = readNumber('fleetOwners', 'fleetOwnersCount');
    const driver = readNumber('driverOwners', 'driverOwnersCount');
    const owned = readNumber('ownedVehicles', 'ownedVehiclesCount');
    const multi = readNumber('multiVehicleOwners', 'multiVehicleOwnersCount');
    const driverValidDl = readNumber('driverOwnersWithValidDl', 'driverOwnersWithValidDlCount');
    const ready = readNumber('readyToHire', 'readyToHireCount');
    const ledgerAvailable = hasSummary && s.payableLedgerAvailable !== false;
    const pendingRaw = hasSummary
      ? (s.pendingPayableTotal !== undefined && s.pendingPayableTotal !== null
          ? s.pendingPayableTotal
          : s.payableDue)
      : null;
    const pendingValue = pendingRaw !== null && pendingRaw !== undefined && pendingRaw !== ''
      ? Number(pendingRaw)
      : null;
    const payableValue = ledgerAvailable && pendingValue !== null && Number.isFinite(pendingValue)
      ? pendingValue
      : null;
    return [
      {
        key: 'total',
        label: 'TOTAL VENDOR OWNERS',
        value: total === null ? '—' : total,
        sublabel: total === null ? '—' : `${fleet ?? 0} Fleet · ${driver ?? 0} Driver-Owners`,
        color: '#0B1E3B',
      },
      {
        key: 'ownedVehicles',
        label: 'OWNED VEHICLES',
        value: owned === null ? '—' : owned,
        sublabel: owned === null ? '—' : `${multi ?? 0} multi-vehicle owners`,
        color: '#0D9488',
      },
      {
        key: 'driverOwners',
        label: 'DRIVER-OWNERS',
        value: driver === null ? '—' : driver,
        sublabel: driver === null ? '—' : `${driverValidDl ?? 0} with valid DL`,
        color: '#6366F1',
      },
      {
        key: 'multiVehicle',
        label: 'MULTI-VEHICLE (2+)',
        value: multi === null ? '—' : multi,
        sublabel: 'Owners with 2+ trucks',
        color: '#2563EB',
      },
      {
        key: 'readyToHire',
        label: 'READY TO HIRE',
        value: ready === null ? '—' : ready,
        sublabel: 'Paired & docs valid',
        color: '#10B981',
      },
      {
        key: 'pendingPayable',
        label: 'PENDING PAYABLE',
        value: payableValue ?? 0,
        displayValue: payableValue === null ? '—' : formatINR(payableValue),
        sublabel: 'Open vendor balance',
        color: '#F59E0B',
      },
    ];
  }, [summary]);

  const segments = useMemo(() => {
    const s = summary || {};
    const metric = (primary, alias) => Number(s[primary] ?? s[alias]) || 0;
    return [
      { key: 'READY_TO_HIRE', label: 'Ready', value: metric('readyToHire', 'readyToHireCount'), color: '#10B981' },
      { key: 'ON_TRIP', label: 'On Trip', value: metric('onTrip', 'onTripCount'), color: '#2563EB' },
      { key: 'NEEDS_DRIVER', label: 'Needs Driver', value: metric('needsDriver', 'needsDriverCount'), color: '#F59E0B' },
      { key: 'DOC_ALERT', label: 'Doc Alert', value: metric('docAlert', 'docAlertCount'), color: '#EF4444' },
      { key: 'INACTIVE', label: 'Inactive', value: metric('inactive', 'inactiveCount'), color: '#94A3B8' },
    ];
  }, [summary]);

  const showInitialSkeleton = loading && !summary && owners.length === 0;
  const showInitialError = Boolean(error) && !summary && owners.length === 0 && !loading;
  const hasFilters = Boolean(search.trim() || statusFilter || cityFilter || ownerGroup || chip);
  const activeKpiKey = chip === 'has_vehicles'
    ? 'ownedVehicles'
    : chip === 'multi_vehicle'
      ? 'multiVehicle'
      : chip === 'ready_to_hire'
        ? 'readyToHire'
        : chip === 'payable_due'
          ? 'pendingPayable'
          : ownerGroup === 'driver' && !chip
            ? 'driverOwners'
            : !ownerGroup && !chip && !statusFilter && !cityFilter && !search.trim()
              ? 'total'
              : null;
  const pages = Math.max(1, Number(pagination.pages) || 1);
  const total = Number(pagination.total) || 0;
  const rangeStart = total === 0 ? 0 : (page - 1) * PAGE_SIZE + 1;
  const rangeEnd = Math.min(page * PAGE_SIZE, total);
  const cities = Array.isArray(summary?.cities) ? summary.cities : [];

  const allVehicles = useMemo(
    () => owners.flatMap((o) => (Array.isArray(o.vehicles) ? o.vehicles : [])),
    [owners],
  );

  return (
    <AdminShell fullBleed navItems={OWNER_CONSOLE_NAV_ITEMS} activeKey="owners">
      <div className="min-h-[calc(100vh-64px)] w-full min-w-0 max-w-full overflow-x-hidden bg-[#EEF2F7]">
        <div className="mx-auto w-full min-w-0 max-w-[1600px] px-4 py-5 sm:px-6">
          <div className="min-w-0 max-w-full space-y-4">

            <OwnerTopBar
              activeTab={activeTab}
              onTabChange={handleTabChange}
              summary={summary}
              applicationsCount={applicationsCount}
              onRegister={handleOpenRegister}
              onExport={handleExportCsv}
              exporting={exporting}
            />

            {activeTab === 'owners' ? (
              <div className="min-w-0 space-y-4">
                <OwnerTitleRow
                  quickPairCount={Number(summary?.sameOwnerMatches ?? summary?.sameOwnerMatchesCount) || 0}
                  onQuickPair={() => openQuickPair([])}
                />

                {showInitialSkeleton ? (
                  <div className="space-y-4">
                    <FleetKpiCards items={[]} loading variant="owners" />
                    <FleetReadinessBar loading variant="owners" />
                    <div className="rounded-2xl border border-[#E2E8F0] bg-white p-3 shadow-[0_1px_2px_rgba(15,23,42,0.04)] sm:p-4">
                      <div className="flex flex-col gap-3">
                        <div className="flex flex-wrap items-center gap-2">
                          <LoadingSkeleton className="h-9 w-full sm:max-w-[420px]" />
                          {[0, 1, 2].map((i) => <LoadingSkeleton key={i} className="h-9 w-28 rounded-[10px]" />)}
                        </div>
                        <div className="flex flex-wrap gap-2">
                          {[0, 1, 2, 3, 4, 5].map((i) => <LoadingSkeleton key={i} className="h-7 w-24 rounded-full" />)}
                        </div>
                      </div>
                    </div>
                    <div className="overflow-hidden rounded-2xl border border-[#E2E8F0] bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
                      {[0, 1, 2, 3, 4].map((i) => (
                        <div key={i} className="flex items-center gap-3 border-b border-[#F1F5F9] px-4 py-3 last:border-b-0">
                          <LoadingSkeleton className="h-8 w-8 shrink-0 rounded-lg" />
                          <div className="min-w-0 flex-1">
                            <LoadingSkeleton className="h-4 w-44 max-w-full" />
                            <LoadingSkeleton className="mt-1.5 h-3 w-28" />
                          </div>
                          <LoadingSkeleton className="hidden h-3 w-24 sm:block" />
                          <LoadingSkeleton className="h-6 w-16 rounded-full" />
                        </div>
                      ))}
                    </div>
                  </div>
                ) : (
                  <>
                    {error && summary ? (
                      <ErrorBanner
                        error={error}
                        title="Vendor Owners refresh failed"
                        onRetry={() => fetchOwners({ targetPage: page, silent: true })}
                      />
                    ) : null}

                    <FleetKpiCards
                      items={kpiItems}
                      loading={false}
                      activeKey={activeKpiKey}
                      onSelect={handleKpiSelect}
                      variant="owners"
                    />
                    <FleetReadinessBar
                      title="Owned Fleet Readiness"
                      segments={segments}
                      total={summary ? Number(summary.ownedVehicles ?? summary.ownedVehiclesCount) || 0 : 0}
                      ownersCount={summary ? Number(summary.ownersWithVehicles ?? summary.total ?? summary.totalOwners) || 0 : 0}
                      formulaOrder={['READY_TO_HIRE', 'ON_TRIP', 'NEEDS_DRIVER', 'DOC_ALERT', 'INACTIVE']}
                      readyKey="READY_TO_HIRE"
                      variant="owners"
                    />

                    <OwnerToolbar
                      search={search}
                      onSearchChange={(value) => { setSearch(value); setPage(1); }}
                      statusFilter={statusFilter}
                      onStatusChange={(value) => { setStatusFilter(value); setPage(1); }}
                      cityFilter={cityFilter}
                      onCityChange={(value) => { setCityFilter(value); setPage(1); }}
                      cities={cities}
                      sortValue={`${sortBy}:${sortOrder}`}
                      onSortChange={handleSortChange}
                      viewMode={viewMode}
                      onViewModeChange={setViewMode}
                      chip={chip}
                      ownerGroup={ownerGroup}
                      onChipClick={handleChipClick}
                      onExpandAll={expandAll}
                      onCollapseAll={collapseAll}
                      hasOwners={owners.length > 0}
                      allExpanded={allExpanded}
                    />

                    <section className="min-w-0 max-w-full overflow-hidden rounded-2xl border border-[#E2E8F0] bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
                      {showInitialError ? (
                        <div className="px-4 py-8 sm:px-6" role="alert">
                          <div className="mx-auto flex max-w-xl items-start gap-3">
                            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-[#B91C1C]" />
                            <div className="min-w-0">
                              <p className="text-[13px] font-bold text-[#991B1B]">Failed to load vendor owners</p>
                              <p className="mt-1 break-words text-[12px] leading-relaxed text-[#B91C1C]">
                                {error?.message}
                              </p>
                              <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[10.5px] text-[#B91C1C]/85">
                                {error?.status ? <span>HTTP {error.status}</span> : null}
                                {error?.code ? <span>Code: {error.code}</span> : null}
                                {error?.requestId ? <span className="font-mono">Request ID: {error.requestId}</span> : null}
                              </div>
                              <button
                                type="button"
                                onClick={() => fetchOwners({ targetPage: page, silent: false })}
                                className="mt-3 inline-flex h-9 items-center gap-1.5 rounded-[10px] bg-[#0B1E3B] px-3.5 text-[12px] font-bold text-white hover:bg-[#14325B]"
                              >
                                <RefreshCw className="h-3.5 w-3.5" /> Retry
                              </button>
                            </div>
                          </div>
                        </div>
                      ) : loading && owners.length === 0 && summary ? (
                        <div>
                          {[0, 1, 2, 3, 4].map((i) => (
                            <div key={i} className="flex items-center gap-3 border-b border-[#F1F5F9] px-4 py-3 last:border-b-0">
                              <LoadingSkeleton className="h-8 w-8 shrink-0 rounded-lg" />
                              <div className="min-w-0 flex-1">
                                <LoadingSkeleton className="h-4 w-44 max-w-full" />
                                <LoadingSkeleton className="mt-1.5 h-3 w-28" />
                              </div>
                              <LoadingSkeleton className="hidden h-3 w-24 sm:block" />
                              <LoadingSkeleton className="h-6 w-16 rounded-full" />
                            </div>
                          ))}
                        </div>
                      ) : owners.length === 0 ? (
                        <div className="px-4 py-10 text-center">
                          <Building2 className="mx-auto h-6 w-6 text-[#94A3B8]" />
                          <p className="mt-2 text-[13px] font-semibold text-[#334155]">No vendor owners found</p>
                          <p className="mx-auto mt-1 max-w-md text-[11.5px] leading-relaxed text-[#64748B]">
                            {hasFilters
                              ? 'No vendor owners match the current search/status/city/category filters. Clear the filters to see all records.'
                              : 'No vendor owners are registered yet. Register a Fleet Owner or Driver-Owner to get started.'}
                          </p>
                          <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
                            {hasFilters ? (
                              <button
                                type="button"
                                onClick={handleResetFilters}
                                className="inline-flex h-9 items-center gap-1.5 rounded-[10px] border border-[#CBD5E1] bg-white px-3.5 text-[12px] font-semibold text-[#334155] hover:bg-[#F8FAFC]"
                              >
                                <X className="h-3.5 w-3.5" /> Clear filters
                              </button>
                            ) : null}
                            <button
                              type="button"
                              onClick={handleOpenRegister}
                              className="inline-flex h-9 items-center gap-1.5 rounded-[10px] bg-[#F59E0B] px-3.5 text-[12px] font-bold text-[#0B1E3B] hover:bg-[#D97706] hover:text-white"
                            >
                              Register Vendor Owner
                            </button>
                          </div>
                        </div>
                      ) : viewMode === 'cards' ? (
                        <OwnerCardsView
                          owners={owners}
                          summary={summary}
                          onToggle={toggleExpanded}
                          onOpenDrawer={openDrawer}
                          onAddVehicle={handleAddVehicle}
                          onQuickPair={handleQuickPairOwner}
                          onPairSelf={handlePairSelfOwner}
                          onCopyMobile={handleCopyMobile}
                        />
                      ) : (
                        <OwnerMasterTable
                          owners={owners}
                          expanded={expanded}
                          summary={summary}
                          loading={loading}
                          onToggle={toggleExpanded}
                          onOpenDrawer={openDrawer}
                          onAddVehicle={handleAddVehicle}
                          onQuickPair={handleQuickPairOwner}
                          onPairSelf={handlePairSelfOwner}
                          onCopyMobile={handleCopyMobile}
                          onInspectVehicle={(vehicle) => setInspectVehicleId(vehicle.vehicle_id)}
                          onPairVehicle={handlePairVehicle}
                          onPairSelfVehicle={handlePairSelfVehicle}
                          onHireVehicle={handleHireVehicle}
                          onRenewDoc={handleRenewDoc}
                        />
                      )}

                      {owners.length > 0 ? (
                        <div className="flex flex-col gap-2 border-t border-[#E2E8F0] px-3 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-4">
                          <span className="text-[11.5px] text-[#64748B] tabular-nums">
                            Showing {rangeStart}–{rangeEnd} of {total.toLocaleString('en-IN')} vendor owner{total === 1 ? '' : 's'}
                          </span>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => setPage((p) => Math.max(1, p - 1))}
                              disabled={page <= 1 || loading}
                              className="inline-flex h-8 items-center gap-1 rounded-lg border border-[#CBD5E1] bg-white px-2.5 text-[11.5px] font-semibold text-[#334155] hover:bg-[#F8FAFC] disabled:cursor-not-allowed disabled:opacity-40"
                            >
                              <ChevronLeft className="h-3.5 w-3.5" /> Previous
                            </button>
                            <span className="px-1 text-[11.5px] font-medium tabular-nums text-[#475569]">
                              Page {page} of {pages}
                            </span>
                            <button
                              type="button"
                              onClick={() => setPage((p) => Math.min(pages, p + 1))}
                              disabled={page >= pages || loading}
                              className="inline-flex h-8 items-center gap-1 rounded-lg border border-[#CBD5E1] bg-white px-2.5 text-[11.5px] font-semibold text-[#334155] hover:bg-[#F8FAFC] disabled:cursor-not-allowed disabled:opacity-40"
                            >
                              Next <ChevronRight className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      ) : null}
                    </section>
                  </>
                )}
              </div>
            ) : null}

            {activeTab === 'applications' ? (
              <OwnerApplicationsTab
                onToast={showToast}
                onDataChanged={refreshAfterWrite}
                onCount={handleApplicationsCount}
              />
            ) : null}

            {activeTab === 'settlements' ? (
              <OwnerSettlementsTab
                refreshToken={settlementsRefreshKey}
                onRecordPayment={(vendorRow) => setPaymentTarget(vendorRow)}
                onCount={handleSettlementsCount}
                focusToken={settlementsFocus.token}
                focusSearch={settlementsFocus.search}
              />
            ) : null}
          </div>
        </div>
      </div>

      {/* Modals & Drawers */}
      <VehicleOwnerRegisterModal
        isOpen={registerOpen || Boolean(editingOwner)}
        owner={editingOwner || undefined}
        onClose={() => { setRegisterOpen(false); setEditingOwner(null); }}
        onSuccess={() => { refreshAfterWrite(); }}
      />

      <VehicleRegisterModal
        isOpen={addVehicle.open}
        owner={addVehicle.owner}
        ownerId={addVehicle.owner?.owner_id}
        onClose={() => setAddVehicle({ open: false, owner: null })}
        onSuccess={() => {
          showToast('Vehicle added to vendor owner.', 'success');
          refreshAfterWrite();
        }}
      />

      <VehicleDocumentRenewModal
        isOpen={Boolean(renewVehicle)}
        vehicle={renewVehicle}
        onClose={() => setRenewVehicle(null)}
        onSuccess={(_data, message) => {
          showToast(message || 'Vehicle documents updated.', 'success');
          refreshAfterWrite();
        }}
      />

      <QuickPairModal
        isOpen={quickPair.open}
        onClose={() => setQuickPair((prev) => ({ ...prev, open: false }))}
        mode="vehicles"
        focusIds={quickPair.focusIds}
        seedVehicles={allVehicles}
        onCompleted={() => refreshAfterWrite()}
      />

      <VehicleDetailDrawer
        isOpen={Boolean(inspectVehicleId)}
        vehicleId={inspectVehicleId}
        onClose={() => setInspectVehicleId(null)}
        onChanged={() => refreshAfterWrite()}
      />

      <TripPickerForHireModal
        isOpen={tripPicker.open}
        onClose={() => setTripPicker((prev) => ({ ...prev, open: false }))}
        vehicleId={tripPicker.vehicleId}
        driverId={tripPicker.driverId}
        vehicleLabel={tripPicker.vehicleLabel}
        driverLabel={tripPicker.driverLabel}
      />

      <VendorOwnerDrawer
        isOpen={Boolean(drawerOwnerId)}
        owner={drawerOwner}
        dataVersion={drawerVersion}
        onClose={closeDrawer}
        onEdit={(owner) => {
          closeDrawer();
          setRegisterOpen(false);
          setEditingOwner(owner);
        }}
        onRefresh={refreshAfterWrite}
        onInspectVehicle={(vehicle) => setInspectVehicleId(vehicle.vehicle_id)}
        onPairVehicle={handlePairVehicle}
        onPairSelfVehicle={handlePairSelfVehicle}
        onHireVehicle={handleHireVehicle}
        onRecordPayment={(owner) => setPaymentTarget(owner)}
        onRenewDoc={handleRenewDoc}
        onToggleStatus={handleRequestToggleStatus}
        onDelete={handleRequestDelete}
        toggling={Boolean(drawerOwner && togglingId === drawerOwner.owner_id)}
      />

      <VendorPaymentModal
        isOpen={Boolean(paymentTarget)}
        vendor={paymentTarget}
        onClose={() => setPaymentTarget(null)}
        onSuccess={handlePaymentSuccess}
      />

      {/* Deactivate confirmation modal */}
      {deactivateTarget ? (
        <div className="fixed inset-0 z-[98] flex items-center justify-center p-4" role="presentation">
          <button
            type="button"
            aria-label="Close deactivate dialog"
            className="absolute inset-0 h-full w-full cursor-default bg-[#0F172A]/45"
            onClick={() => { if (togglingId == null) { setDeactivateTarget(null); setDeactivateError(null); } }}
          />
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="deactivate-vendor-owner-title"
            className="relative w-full min-w-0 max-w-md rounded-2xl border border-[#E2E8F0] bg-white p-5 shadow-2xl sm:p-6"
          >
            <div className="flex items-start gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#FFFBEB] text-[#B45309]">
                <Power className="h-5 w-5" />
              </span>
              <div className="min-w-0">
                <h3 id="deactivate-vendor-owner-title" className="text-[16px] font-bold text-[#0F172A]">
                  Deactivate Vendor Owner?
                </h3>
                <p className="mt-0.5 break-words text-[12px] text-[#64748B]">
                  {deactivateTarget.owner_name || deactivateTarget.company_name || 'Unnamed vendor owner'}
                  {deactivateTarget.owner_code ? ` · ${deactivateTarget.owner_code}` : ''}
                </p>
              </div>
            </div>
            <p className="mt-3 text-[12px] leading-relaxed text-[#475569]">
              Deactivating marks this vendor owner as inactive and flags KYC as missing. Existing vehicles, drivers, bookings and ledger history are preserved, and the owner can be reactivated at any time.
            </p>
            {deactivateError ? (
              <div className="mt-3 rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-3.5 py-3" role="alert">
                <p className="break-words text-[12px] font-semibold leading-snug text-[#991B1B]">{deactivateError.message}</p>
                <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[10.5px] text-[#B91C1C]/85">
                  {deactivateError.status ? <span>HTTP {deactivateError.status}</span> : null}
                  {deactivateError.code ? <span>Code: {deactivateError.code}</span> : null}
                  {deactivateError.requestId ? <span className="font-mono">Request ID: {deactivateError.requestId}</span> : null}
                </div>
              </div>
            ) : null}
            <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <button
                type="button"
                onClick={() => { setDeactivateTarget(null); setDeactivateError(null); }}
                disabled={togglingId != null}
                className="inline-flex h-10 items-center justify-center rounded-[10px] border border-[#CBD5E1] bg-white px-4 text-[12.5px] font-semibold text-[#334155] hover:bg-[#F8FAFC] disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmDeactivate}
                disabled={togglingId != null}
                className="inline-flex h-10 items-center justify-center gap-2 rounded-[10px] bg-[#D97706] px-5 text-[12.5px] font-bold text-white hover:bg-[#B45309] disabled:cursor-not-allowed disabled:opacity-60"
              >
                {togglingId != null ? <Loader2 className="h-4 w-4 animate-spin" /> : <Power className="h-4 w-4" />}
                {togglingId != null ? 'Deactivating…' : 'Deactivate Vendor Owner'}
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {/* Delete confirmation modal */}
      {deleteTarget ? (
        <div className="fixed inset-0 z-[98] flex items-center justify-center p-4" role="presentation">
          <button
            type="button"
            aria-label="Close delete dialog"
            className="absolute inset-0 h-full w-full cursor-default bg-[#0F172A]/45"
            onClick={() => { if (!deleting) { setDeleteTarget(null); setDeleteError(null); } }}
          />
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="delete-vendor-owner-title"
            className="relative w-full min-w-0 max-w-md rounded-2xl border border-[#E2E8F0] bg-white p-5 shadow-2xl sm:p-6"
          >
            <div className="flex items-start gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#FEF2F2] text-[#B91C1C]">
                <Trash2 className="h-5 w-5" />
              </span>
              <div className="min-w-0">
                <h3 id="delete-vendor-owner-title" className="text-[16px] font-bold text-[#0F172A]">
                  Delete Vendor Owner?
                </h3>
                <p className="mt-0.5 break-words text-[12px] text-[#64748B]">
                  {deleteTarget.owner_name || deleteTarget.company_name || 'Unnamed vendor owner'}
                  {deleteTarget.owner_code ? ` · ${deleteTarget.owner_code}` : ''}
                </p>
              </div>
            </div>

            <p className="mt-3 text-[12px] leading-relaxed text-[#475569]">
              This removes the vendor owner and its non-protected records. If vehicles, drivers, bookings, applications, active trips or financial records depend on it, the backend rejects the delete and lists the dependencies.
            </p>

            {deleteError ? (
              <div className="mt-3 rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-3.5 py-3" role="alert">
                <p className="break-words text-[12px] font-semibold leading-snug text-[#991B1B]">{deleteError.message}</p>
                <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[10.5px] text-[#B91C1C]/85">
                  {deleteError.status ? <span>HTTP {deleteError.status}</span> : null}
                  {deleteError.code ? <span>Code: {deleteError.code}</span> : null}
                  {deleteError.requestId ? <span className="font-mono">Request ID: {deleteError.requestId}</span> : null}
                </div>
              </div>
            ) : null}

            <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <button
                type="button"
                onClick={() => { setDeleteTarget(null); setDeleteError(null); }}
                disabled={deleting}
                className="inline-flex h-10 items-center justify-center rounded-[10px] border border-[#CBD5E1] bg-white px-4 text-[12.5px] font-semibold text-[#334155] hover:bg-[#F8FAFC] disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleDeleteOwner}
                disabled={deleting}
                className="inline-flex h-10 items-center justify-center gap-2 rounded-[10px] bg-[#DC2626] px-5 text-[12.5px] font-bold text-white hover:bg-[#B91C1C] disabled:cursor-not-allowed disabled:opacity-60"
              >
                {deleting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
                {deleting ? 'Deleting…' : 'Delete Vendor Owner'}
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {toast ? (
        <div
          role="status"
          className={`fixed bottom-4 right-4 z-[130] max-w-[92vw] rounded-xl border px-3.5 py-2.5 text-[12px] font-semibold shadow-lg ${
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
