/**
 * AdminTotalOrders.jsx
 * ---------------------------------------------------------------------------
 * Total Orders (/admin/bookings/overview) — the redesigned, read-only order
 * ledger inside the Bihar Transport admin console.
 *
 * Data source (unchanged): GET /api/admin/bookings (validated query params),
 * GET /api/admin/bookings/lifecycle-counts, and
 * GET /api/admin/bookings/by-number/:bookingNumber for the quick-view drawer.
 * No sample rows: every value rendered comes from the live API through the
 * null-safe normalizer in components/admin-premium/orders/orderView.js.
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  ClipboardList,
  Plus,
  RefreshCw,
  RotateCcw,
  X,
} from 'lucide-react';

import { adminAPI } from '../services/api';
import AdminShell from '../components/admin-premium/layout/AdminShell';
import { DEFAULT_NAV_ITEMS } from '../components/admin-premium/layout/AdminSidebar';
import ManualOrderForm from '../components/admin-premium/orders/ManualOrderForm';
import TotalOrdersHeader from '../components/admin-premium/orders/TotalOrdersHeader';
import TotalOrdersFilters from '../components/admin-premium/orders/TotalOrdersFilters';
import TotalOrdersTable from '../components/admin-premium/orders/TotalOrdersTable';
import TotalOrdersCardGrid from '../components/admin-premium/orders/TotalOrdersCardGrid';
import TotalOrdersPagination from '../components/admin-premium/orders/TotalOrdersPagination';
import OrdersBulkBar from '../components/admin-premium/orders/OrdersBulkBar';
import OrderQuickViewDrawer from '../components/admin-premium/orders/OrderQuickViewDrawer';
import { downloadOrdersCsv } from '../components/admin-premium/orders/csvExport';
import { buildVehicleHirePath } from '../components/admin-premium/enquiries/hireHandoff';
import {
  DEFAULT_LIMIT,
  DEFAULT_SORT,
  EXPORT_LIMIT,
  PAGE_LIMITS,
  buildOrdersQuery,
  normalizeOrder,
} from '../components/admin-premium/orders/orderView';

const INITIAL_QUERY = {
  search: '',
  stage: '',
  assignment: '',
  dateRange: '',
  sort: DEFAULT_SORT,
  page: 1,
  limit: DEFAULT_LIMIT,
};

const EXPORT_MAX_ROWS = 5000;
const EXPORT_MAX_PAGES = 50;

// In-flight request deduplication. React 18 StrictMode mounts effects twice in
// development and duplicate filter changes can overlap; sharing the pending
// promise keeps the dashboard from firing redundant heavy booking queries
// (each counts/list call fans out into several database reads). Entries are
// removed as soon as the request settles so Retry/Refresh always hit the API.
const inflightRequests = new Map();
function dedupeRequest(key, factory) {
  if (inflightRequests.has(key)) return inflightRequests.get(key);
  const promise = Promise.resolve()
    .then(factory)
    .finally(() => {
      if (inflightRequests.get(key) === promise) inflightRequests.delete(key);
    });
  inflightRequests.set(key, promise);
  return promise;
}

function fetchBookingsDeduped(params) {
  return dedupeRequest(`bookings:${JSON.stringify(params)}`, () =>
    adminAPI.getBookings(params)
  );
}

function errorMessageFor(error) {
  if (!error) return 'Could not load orders. Please try again.';
  const apiMessage = error?.response?.data?.message;
  if (apiMessage) return apiMessage;
  if (error?._isTimeout) return 'The request timed out. Please check your connection and try again.';
  if (error?._isNetworkError) return 'Network error. Please check your connection and try again.';
  return error?.message || 'Could not load orders. Please try again.';
}

function OrdersSkeleton({ view }) {
  if (view === 'cards') {
    return (
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2" role="status" aria-label="Loading orders">
        <span className="sr-only">Loading orders…</span>
        {[0, 1, 2, 3].map((i) => (
          <div
            key={i}
            className="rounded-2xl border border-[#E2E8F0] bg-white p-4 pt-5 shadow-sm"
          >
            <div className="bt-skeleton h-4 w-32 rounded" />
            <div className="mt-2 bt-skeleton h-3 w-24 rounded" />
            <div className="mt-4 flex items-center justify-between gap-3">
              <div className="bt-skeleton h-5 w-28 rounded-full" />
              <div className="bt-skeleton h-3 w-20 rounded" />
            </div>
            <div className="mt-4 flex items-center gap-2.5">
              <div className="bt-skeleton h-8 w-8 rounded-full" />
              <div className="flex-1">
                <div className="bt-skeleton h-3 w-32 rounded" />
                <div className="mt-1.5 bt-skeleton h-2.5 w-24 rounded" />
              </div>
            </div>
            <div className="mt-4 rounded-xl border border-[#F1F5F9] bg-[#F8FAFC] p-3">
              <div className="bt-skeleton h-3 w-full rounded" />
              <div className="mt-2 bt-skeleton h-3 w-2/3 rounded" />
              <div className="mt-3 bt-skeleton h-3 w-5/6 rounded" />
            </div>
            <div className="mt-4 flex items-center justify-between gap-2">
              <div className="bt-skeleton h-7 w-28 rounded-lg" />
              <div className="bt-skeleton h-7 w-24 rounded-lg" />
            </div>
          </div>
        ))}
      </div>
    );
  }

  return (
    <div
      className="overflow-hidden rounded-2xl border border-[#E2E8F0] bg-white shadow-sm"
      role="status"
      aria-label="Loading orders"
    >
      <span className="sr-only">Loading orders…</span>
      <div className="flex items-center gap-4 border-b border-[#E2E8F0] bg-[#F8FAFC] px-4 py-3">
        <div className="bt-skeleton h-3.5 w-3.5 rounded" />
        <div className="bt-skeleton h-3 w-24 rounded" />
        <div className="hidden bt-skeleton h-3 w-20 rounded sm:block" />
        <div className="hidden bt-skeleton h-3 w-32 rounded md:block" />
        <div className="ml-auto bt-skeleton h-3 w-16 rounded" />
      </div>
      {[0, 1, 2, 3, 4, 5].map((i) => (
        <div
          key={i}
          className="flex items-center gap-4 border-b border-[#F1F5F9] px-4 py-4 last:border-b-0"
        >
          <div className="bt-skeleton h-3.5 w-3.5 shrink-0 rounded" />
          <div className="min-w-0 flex-1">
            <div className="bt-skeleton h-3.5 w-28 rounded" />
            <div className="mt-2 bt-skeleton h-2.5 w-20 rounded" />
          </div>
          <div className="hidden min-w-0 flex-1 items-center gap-2 sm:flex">
            <div className="bt-skeleton h-7 w-7 shrink-0 rounded-full" />
            <div className="min-w-0 flex-1">
              <div className="bt-skeleton h-3 w-24 rounded" />
              <div className="mt-1.5 bt-skeleton h-2.5 w-20 rounded" />
            </div>
          </div>
          <div className="hidden min-w-0 flex-1 md:block">
            <div className="bt-skeleton h-3 w-32 rounded" />
            <div className="mt-2 bt-skeleton h-3 w-28 rounded" />
          </div>
          <div className="hidden min-w-0 flex-1 lg:block">
            <div className="bt-skeleton h-3 w-24 rounded" />
            <div className="mt-2 bt-skeleton h-3 w-20 rounded" />
          </div>
          <div className="bt-skeleton h-5 w-24 shrink-0 rounded-full" />
        </div>
      ))}
    </div>
  );
}

export default function AdminTotalOrders() {
  const navigate = useNavigate();

  const [search, setSearch] = useState('');
  const [query, setQuery] = useState(INITIAL_QUERY);
  const [view, setView] = useState('table');
  const [reloadNonce, setReloadNonce] = useState(0);

  const [orders, setOrders] = useState([]);
  const [pagination, setPagination] = useState({
    page: 1,
    limit: DEFAULT_LIMIT,
    total: 0,
    pages: 0,
  });
  const [counts, setCounts] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState(null);
  const [exporting, setExporting] = useState(false);
  const [exportMessage, setExportMessage] = useState(null);

  const [selectedMap, setSelectedMap] = useState(() => new Map());
  const [quickViewOrder, setQuickViewOrder] = useState(null);
  const [manualOrderModalOpen, setManualOrderModalOpen] = useState(false);

  const requestId = useRef(0);

  /* ── Debounced search → query params ─────────────────────────────────── */
  useEffect(() => {
    const term = search.trim();
    const delay = term ? 320 : 0;
    const timer = setTimeout(() => {
      setQuery((prev) =>
        prev.search === term ? prev : { ...prev, search: term, page: 1 }
      );
    }, delay);
    return () => clearTimeout(timer);
  }, [search]);

  const queryParams = useMemo(
    () =>
      buildOrdersQuery({
        search: query.search,
        stage: query.stage,
        assignment: query.assignment,
        dateRange: query.dateRange,
        sort: query.sort,
        page: query.page,
        limit: query.limit,
      }),
    [query]
  );

  /* ── Fetch the order list (server-side filters + pagination) ─────────── */
  useEffect(() => {
    const id = ++requestId.current;
    let active = true;
    setLoading(true);
    setError(null);

    fetchBookingsDeduped(queryParams)
      .then((res) => {
        if (!active || requestId.current !== id) return;
        const payload = res?.data || {};
        const rows = Array.isArray(payload.data) ? payload.data : [];
        const rawPagination = payload.pagination || {};
        const total = Number.isFinite(Number(rawPagination.total))
          ? Math.max(0, Number(rawPagination.total))
          : 0;
        const limit = Number.isFinite(Number(rawPagination.limit))
          ? Number(rawPagination.limit)
          : queryParams.limit;
        const pages =
          Number.isFinite(Number(rawPagination.pages)) && Number(rawPagination.pages) >= 0
            ? Number(rawPagination.pages)
            : Math.ceil(total / Math.max(1, limit));

        // If the current page no longer exists (e.g. after a refresh shrinks
        // the result set), jump back to the first page instead of showing a
        // misleading empty state.
        if (rows.length === 0 && total > 0 && queryParams.page > 1) {
          setQuery((prev) => ({ ...prev, page: 1 }));
          return;
        }

        setOrders(rows.map((row) => normalizeOrder(row)));
        setPagination({
          page: Number.isFinite(Number(rawPagination.page))
            ? Number(rawPagination.page)
            : queryParams.page,
          limit,
          total,
          pages,
        });
      })
      .catch((err) => {
        if (!active || requestId.current !== id) return;
        setError(errorMessageFor(err));
      })
      .finally(() => {
        if (!active || requestId.current !== id) return;
        setLoading(false);
        setRefreshing(false);
      });

    return () => {
      active = false;
    };
  }, [queryParams, reloadNonce]);

  /* ── Lifecycle counts for KPI strip + quick filters ──────────────────── */
  const fetchCounts = useCallback(async () => {
    try {
      const countsRes = await dedupeRequest('bookings:lifecycle-counts', () =>
        adminAPI.getLifecycleCounts()
      );
      const base = countsRes?.data?.counts || {};
      setCounts((prev) => ({ ...(prev || {}), ...base }));

      // Data Attention has no dedicated count endpoint, so it is derived from
      // the filtered list's pagination total. Run it after the lifecycle
      // counts so the initial page load never fires three heavy booking
      // queries at the same moment.
      try {
        const attentionRes = await dedupeRequest('bookings:data-attention-count', () =>
          adminAPI.getBookings({
            page: 1,
            limit: 1,
            stage: 'DATA_ATTENTION',
          })
        );
        const attentionTotal = Number(attentionRes?.data?.pagination?.total);
        if (Number.isFinite(attentionTotal)) {
          setCounts((prev) => ({
            ...(prev || {}),
            dataAttention: Math.max(0, attentionTotal),
          }));
        }
      } catch {
        // Attention count is additive; keep the rest of the KPI strip usable.
      }
    } catch {
      // Counts are additive. A failure leaves the previous counts (or the
      // header's em-dash placeholders) and never hides the order table.
    }
  }, []);

  useEffect(() => {
    fetchCounts();
  }, [fetchCounts]);

  /* ── Filter handlers ─────────────────────────────────────────────────── */
  const clearSelection = useCallback(() => setSelectedMap(new Map()), []);

  const handleFilterChange = useCallback((patch) => {
    if (!patch || typeof patch !== 'object') return;
    setExportMessage(null);
    if (Object.prototype.hasOwnProperty.call(patch, 'search')) {
      const nextSearch = String(patch.search ?? '');
      setSearch(nextSearch);
      clearSelection();
      if (nextSearch.trim() === '') {
        setQuery((prev) =>
          prev.search === '' ? prev : { ...prev, search: '', page: 1 }
        );
      }
      return;
    }
    const { page: _ignoredPage, limit: _ignoredLimit, ...safePatch } = patch;
    setQuery((prev) => ({ ...prev, ...safePatch, page: 1 }));
    clearSelection();
  }, [clearSelection]);

  const resetFilters = useCallback(() => {
    setSearch('');
    setExportMessage(null);
    clearSelection();
    setQuery((prev) => ({
      ...prev,
      search: '',
      stage: '',
      assignment: '',
      dateRange: '',
      page: 1,
    }));
  }, [clearSelection]);

  const handleQuickFilter = useCallback(
    (filter) => {
      if (!filter) return;
      setExportMessage(null);
      clearSelection();
      setQuery((prev) => {
        const nextStage =
          filter.stage && prev.stage === filter.stage ? '' : filter.stage || '';
        return { ...prev, stage: nextStage, page: 1 };
      });
    },
    [clearSelection]
  );

  const handlePageChange = useCallback((nextPage) => {
    const pageNumber = Number(nextPage);
    if (!Number.isInteger(pageNumber) || pageNumber < 1) return;
    setQuery((prev) => (prev.page === pageNumber ? prev : { ...prev, page: pageNumber }));
  }, []);

  const handlePageSizeChange = useCallback((nextLimit) => {
    const limitNumber = Number(nextLimit);
    if (!PAGE_LIMITS.includes(limitNumber)) return;
    setQuery((prev) =>
      prev.limit === limitNumber ? prev : { ...prev, limit: limitNumber, page: 1 }
    );
  }, []);

  /* ── Refresh / retry ─────────────────────────────────────────────────── */
  const handleRefresh = useCallback(() => {
    setRefreshing(true);
    setError(null);
    setReloadNonce((n) => n + 1);
    fetchCounts();
  }, [fetchCounts]);

  const handleRetry = useCallback(() => {
    setError(null);
    setLoading(true);
    setRefreshing(false);
    setReloadNonce((n) => n + 1);
    fetchCounts();
  }, [fetchCounts]);

  /* ── Selection ───────────────────────────────────────────────────────── */
  const selectedIds = useMemo(() => new Set(selectedMap.keys()), [selectedMap]);
  const selectedOrders = useMemo(() => Array.from(selectedMap.values()), [selectedMap]);

  const toggleSelect = useCallback((order) => {
    if (!order?.bookingNumber) return;
    setSelectedMap((prev) => {
      const next = new Map(prev);
      if (next.has(order.bookingNumber)) next.delete(order.bookingNumber);
      else next.set(order.bookingNumber, order);
      return next;
    });
  }, []);

  const toggleSelectAll = useCallback(() => {
    setSelectedMap((prev) => {
      const next = new Map(prev);
      const allSelectedOnPage =
        orders.length > 0 && orders.every((order) => next.has(order.bookingNumber));
      if (allSelectedOnPage) {
        orders.forEach((order) => next.delete(order.bookingNumber));
      } else {
        orders.forEach((order) => next.set(order.bookingNumber, order));
      }
      return next;
    });
  }, [orders]);

  /* ── CSV exports ─────────────────────────────────────────────────────── */
  const handleExportAll = useCallback(async () => {
    if (exporting) return;
    setExporting(true);
    setExportMessage(null);
    try {
      const collected = [];
      let page = 1;
      let totalPages = 1;
      do {
        const params = buildOrdersQuery({
          search: query.search,
          stage: query.stage,
          assignment: query.assignment,
          dateRange: query.dateRange,
          sort: query.sort,
          page,
          limit: EXPORT_LIMIT,
        });
        // eslint-disable-next-line no-await-in-loop
        const res = await adminAPI.getBookings(params);
        const payload = res?.data || {};
        const rows = Array.isArray(payload.data) ? payload.data : [];
        collected.push(...rows.map((row) => normalizeOrder(row)));
        const p = payload.pagination || {};
        totalPages = Math.max(
          1,
          Number.isFinite(Number(p.pages)) && Number(p.pages) > 0
            ? Number(p.pages)
            : Math.ceil((Number(p.total) || 0) / EXPORT_LIMIT)
        );
        page += 1;
      } while (page <= totalPages && page <= EXPORT_MAX_PAGES && collected.length < EXPORT_MAX_ROWS);

      if (!collected.length) {
        setExportMessage({ type: 'info', text: 'No orders match the current filters to export.' });
        return;
      }
      const capped = collected.slice(0, EXPORT_MAX_ROWS);
      downloadOrdersCsv(capped, { filenamePrefix: 'total-orders' });
      setExportMessage({
        type: 'success',
        text: `Exported ${capped.length.toLocaleString('en-IN')} order${
          capped.length === 1 ? '' : 's'
        } to CSV.`,
      });
    } catch (err) {
      setExportMessage({
        type: 'error',
        text: errorMessageFor(err) || 'Could not export orders. Please try again.',
      });
    } finally {
      setExporting(false);
    }
  }, [exporting, query]);

  const handleExportSelected = useCallback(() => {
    if (exporting || selectedOrders.length === 0) return;
    setExportMessage(null);
    try {
      downloadOrdersCsv(selectedOrders, { filenamePrefix: 'selected-orders' });
      setExportMessage({
        type: 'success',
        text: `Exported ${selectedOrders.length} selected order${
          selectedOrders.length === 1 ? '' : 's'
        } to CSV.`,
      });
    } catch {
      setExportMessage({ type: 'error', text: 'Could not export the selected orders.' });
    }
  }, [exporting, selectedOrders]);

  /* ── Create order / drawer navigation ────────────────────────────────── */
  const handleManualOrderCreated = useCallback(
    (created) => {
      setManualOrderModalOpen(false);
      setQuery((prev) => ({ ...prev, page: 1 }));
      setReloadNonce((n) => n + 1);
      fetchCounts();
      const tripId = created?.trip?.trip_id;
      if (tripId) {
        const target = buildVehicleHirePath(tripId);
        if (target) navigate(target);
      }
    },
    [fetchCounts, navigate]
  );

  const openQuickView = useCallback((order) => setQuickViewOrder(order), []);
  const closeQuickView = useCallback(() => setQuickViewOrder(null), []);
  const closeCreateModal = useCallback(() => setManualOrderModalOpen(false), []);
  const handleBack = useCallback(() => navigate('/admin/bookings'), [navigate]);

  /* ── Derived presentation values ─────────────────────────────────────── */
  const hasActiveFilters = Boolean(
    query.search || query.stage || query.assignment || query.dateRange
  );
  const globalTotal =
    counts && Number.isFinite(Number(counts.totalOrders))
      ? Number(counts.totalOrders)
      : null;
  const showSkeleton = loading && (!refreshing || orders.length === 0);
  const errorVisible = !showSkeleton && Boolean(error);
  const countBadge = errorVisible
    ? globalTotal
    : globalTotal ?? (loading && orders.length === 0 ? null : pagination.total);
  const summary =
    showSkeleton || errorVisible
      ? null
      : `Showing ${pagination.total.toLocaleString('en-IN')} of ${(
          globalTotal ?? pagination.total
        ).toLocaleString('en-IN')} orders`;
  const messageTone =
    exportMessage?.type === 'error'
      ? 'border-[#FECACA] bg-[#FEF2F2] text-[#DC2626]'
      : exportMessage?.type === 'success'
        ? 'border-[#A7F3D0] bg-[#ECFDF5] text-[#059669]'
        : 'border-[#E2E8F0] bg-white text-[#334155]';

  return (
    <AdminShell navItems={DEFAULT_NAV_ITEMS} activeKey="bookings" fullBleed>
      <div className="bt-orders min-h-screen w-full min-w-0 overflow-x-hidden bg-[#EEF2F7]">
        <div className="mx-auto w-full max-w-[1680px] min-w-0 space-y-4 px-3 pb-8 pt-3 sm:space-y-5 sm:px-6 sm:pb-10 sm:pt-4 lg:px-8 lg:pt-5">
          <TotalOrdersHeader
            counts={counts || {}}
            countBadge={countBadge}
            activeStage={query.stage}
            onQuickFilter={handleQuickFilter}
            onBack={handleBack}
            onRefresh={handleRefresh}
            onExport={handleExportAll}
            onCreate={() => setManualOrderModalOpen(true)}
            refreshing={refreshing}
            loading={loading}
            exporting={exporting}
          />

          <TotalOrdersFilters
            search={search}
            stage={query.stage}
            assignment={query.assignment}
            dateRange={query.dateRange}
            sort={query.sort}
            view={view}
            summary={summary}
            onFilterChange={handleFilterChange}
            onReset={resetFilters}
            onViewChange={setView}
          />

          {exportMessage ? (
            <div
              role="status"
              className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-[11.5px] font-medium shadow-sm ${messageTone}`}
            >
              <span className="min-w-0">{exportMessage.text}</span>
              <button
                type="button"
                onClick={() => setExportMessage(null)}
                aria-label="Dismiss export message"
                className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md transition-colors hover:bg-black/5"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          ) : null}

          {selectedMap.size > 0 && !errorVisible ? (
            <OrdersBulkBar
              count={selectedMap.size}
              onExportSelected={handleExportSelected}
              onClearSelection={clearSelection}
              exporting={exporting}
            />
          ) : null}

          {showSkeleton ? (
            <OrdersSkeleton view={view} />
          ) : errorVisible ? (
            <div
              role="alert"
              className="rounded-2xl border border-[#FECACA] bg-[#FEF2F2] p-6 text-center shadow-sm sm:p-10"
            >
              <span className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl bg-white text-[#DC2626] shadow-sm">
                <AlertTriangle className="h-5 w-5" aria-hidden="true" />
              </span>
              <h2 className="mt-3 text-[16px] font-bold text-[#0F172A]">
                Unable to load orders
              </h2>
              <p className="mx-auto mt-1 max-w-md text-[12.5px] leading-5 text-[#64748B]">
                {error}
              </p>
              <p className="mx-auto mt-1 max-w-md text-[11px] text-[#94A3B8]">
                We did not show an empty list because the latest orders could not be
                verified.
              </p>
              <button
                type="button"
                onClick={handleRetry}
                className="mt-4 inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#DC2626] px-3.5 py-2 text-[12px] font-bold text-white transition-colors hover:bg-[#B91C1C] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#DC2626]/40"
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                Retry
              </button>
            </div>
          ) : orders.length === 0 ? (
            <div className="rounded-2xl border border-[#E2E8F0] bg-white p-8 text-center shadow-sm sm:p-12">
              <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#FFFBEB] text-[#D97706]">
                {hasActiveFilters ? (
                  <ClipboardList className="h-5 w-5" aria-hidden="true" />
                ) : (
                  <ClipboardList className="h-5 w-5" aria-hidden="true" />
                )}
              </span>
              <h2 className="mt-3 text-[16px] font-bold text-[#0F172A]">
                {hasActiveFilters ? 'No orders match your filters' : 'No orders yet'}
              </h2>
              <p className="mx-auto mt-1 max-w-md text-[12.5px] leading-5 text-[#64748B]">
                {hasActiveFilters
                  ? 'Try a different search term, stage, assignment or date range.'
                  : 'Create the first order to start tracking shipments in the ledger.'}
              </p>
              {hasActiveFilters ? (
                <button
                  type="button"
                  onClick={resetFilters}
                  className="mt-4 inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#0B1E3B] px-3.5 py-2 text-[12px] font-bold text-white transition-colors hover:bg-[#14325B] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#F59E0B]/50"
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  Reset filters
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setManualOrderModalOpen(true)}
                  className="mt-4 inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#F59E0B] px-3.5 py-2 text-[12px] font-bold text-[#0B1E3B] transition-colors hover:bg-[#D97706] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#F59E0B]/50"
                >
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  Create Order
                </button>
              )}
            </div>
          ) : (
            <>
              {view === 'table' ? (
                <TotalOrdersTable
                  orders={orders}
                  selectedIds={selectedIds}
                  onToggleSelect={toggleSelect}
                  onToggleSelectAll={toggleSelectAll}
                  onOpenQuickView={openQuickView}
                />
              ) : (
                <TotalOrdersCardGrid
                  orders={orders}
                  selectedIds={selectedIds}
                  onToggleSelect={toggleSelect}
                  onOpenQuickView={openQuickView}
                />
              )}
              <TotalOrdersPagination
                page={pagination.page}
                limit={query.limit}
                total={pagination.total}
                pages={pagination.pages}
                onPageChange={handlePageChange}
                onPageSizeChange={handlePageSizeChange}
                disabled={loading || refreshing}
              />
            </>
          )}
        </div>

        <OrderQuickViewDrawer
          open={Boolean(quickViewOrder)}
          order={quickViewOrder}
          onClose={closeQuickView}
        />

        <ManualOrderForm
          open={manualOrderModalOpen}
          onClose={closeCreateModal}
          onSuccess={handleManualOrderCreated}
        />
      </div>
    </AdminShell>
  );
}
