import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  Banknote,
  ChevronDown,
  ExternalLink,
  Loader2,
  Receipt,
  RefreshCw,
  Search,
  Wallet,
  X,
} from 'lucide-react';

import { financeAPI } from '../../../services/api';
import {
  apiErrorDetails,
  formatDate,
  formatINR,
  formatMobile,
  payableDirectionMeta,
  todayIsoDate,
  tripPathOf,
} from './ownerConsoleUtils';
import { LoadingSkeleton } from '../ui/LoadingSkeleton';
import { useDebouncedValue } from '../fleet/fleetUtils';

const PAGE_SIZE = 12;
const DATE_FROM = '2000-01-01';

function MetricTile({ label, value, sub, tone = 'default' }) {
  const tones = {
    default: { bg: '#F8FAFC', border: '#E2E8F0', text: '#0F172A' },
    green: { bg: '#ECFDF5', border: '#A7F3D0', text: '#047857' },
    red: { bg: '#FEF2F2', border: '#FECACA', text: '#B91C1C' },
    amber: { bg: '#FEF3C7', border: '#FDE68A', text: '#92400E' },
    blue: { bg: '#EFF6FF', border: '#BFDBFE', text: '#1D4ED8' },
  };
  const t = tones[tone] || tones.default;
  return (
    <div className="min-w-0 rounded-xl border p-2.5 sm:p-3" style={{ backgroundColor: t.bg, borderColor: t.border }}>
      <p className="truncate text-[9.5px] font-bold uppercase tracking-[0.07em] text-[#64748B]">{label}</p>
      <p className="mt-1 truncate text-[18px] font-bold leading-none tabular-nums" style={{ color: t.text }} title={String(value)}>
        {value}
      </p>
      {sub ? <p className="mt-1 truncate text-[10px] text-[#64748B]">{sub}</p> : null}
    </div>
  );
}

function DirectionBadge({ direction, balance }) {
  const meta = payableDirectionMeta(direction, balance);
  return (
    <span
      className="inline-flex shrink-0 items-center rounded-full border px-2 py-0.5 text-[10.5px] font-semibold leading-none"
      style={{ backgroundColor: meta.bg, borderColor: meta.border, color: meta.text }}
    >
      {meta.label}
    </span>
  );
}

function entryKindMeta(kind) {
  const key = String(kind || '').toUpperCase();
  if (key === 'HIRE') {
    return { label: 'Hire payable', bg: '#EFF6FF', border: '#BFDBFE', text: '#1D4ED8' };
  }
  if (key === 'VENDOR_PAYMENT' || key === 'OWNER_SETTLEMENT' || key === 'OWNER_ADVANCE' || key === 'VENDOR_SETTLEMENT') {
    return { label: key === 'OWNER_ADVANCE' ? 'Vendor advance' : 'Vendor payment', bg: '#ECFDF5', border: '#A7F3D0', text: '#047857' };
  }
  if (key === 'VENDOR_FUEL_CREDIT') {
    return { label: 'Fuel credit', bg: '#FEF3C7', border: '#FDE68A', text: '#92400E' };
  }
  return {
    label: key ? key.replace(/_/g, ' ').toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase()) : 'Ledger entry',
    bg: '#F1F5F9',
    border: '#E2E8F0',
    text: '#475569',
  };
}

export default function OwnerSettlementsTab({
  refreshToken = 0,
  onRecordPayment,
  onCount,
  focusToken = 0,
  focusSearch = '',
}) {
  const [rows, setRows] = useState([]);
  const [summary, setSummary] = useState(null);
  const [asOf, setAsOf] = useState(null);
  const [pagination, setPagination] = useState({ page: 1, limit: PAGE_SIZE, total: 0, pages: 1 });
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebouncedValue(search, 300);
  const [statusFilter, setStatusFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState(null);
  const loadedOnceRef = useRef(false);
  const requestRef = useRef(0);

  const [ledgerOpen, setLedgerOpen] = useState(null);
  const [ledgerData, setLedgerData] = useState(null);
  const [ledgerLoading, setLedgerLoading] = useState(false);
  const [ledgerError, setLedgerError] = useState(null);
  const ledgerReqRef = useRef(0);

  const fetchPayables = useCallback(async ({ targetPage = 1, silent = false } = {}) => {
    const reqId = ++requestRef.current;
    if (silent) setRefreshing(true);
    else setLoading(true);
    setError(null);
    try {
      const params = {
        date_from: DATE_FROM,
        date_to: todayIsoDate(),
        page: targetPage,
        limit: PAGE_SIZE,
        status: statusFilter || undefined,
        search: debouncedSearch.trim() || undefined,
      };
      const res = await financeAPI.getPayables(params);
      const payload = res?.data || {};
      if (!payload.success) {
        throw { response: { data: payload, status: res?.status } };
      }
      const data = payload.data || {};
      if (reqId !== requestRef.current) return;
      setRows(Array.isArray(data.rows) ? data.rows : []);
      const nextSummary = data.summary || null;
      setSummary(nextSummary);
      if (!debouncedSearch.trim() && !statusFilter) {
        onCount?.(Number(nextSummary?.pending_count) || 0);
      }
      setAsOf(data.as_of || null);
      setPagination(data.pagination || { page: targetPage, limit: PAGE_SIZE, total: 0, pages: 1 });
      // Any refreshed payable snapshot invalidates an expanded ledger.
      ledgerReqRef.current += 1;
      setLedgerOpen(null);
      setLedgerData(null);
      setLedgerError(null);
      setLedgerLoading(false);
    } catch (err) {
      if (reqId !== requestRef.current) return;
      setError(apiErrorDetails(err, 'Could not load vendor payables'));
    } finally {
      if (reqId === requestRef.current) {
        setLoading(false);
        setRefreshing(false);
        loadedOnceRef.current = true;
      }
    }
  }, [debouncedSearch, statusFilter, onCount]);

  useEffect(() => {
    fetchPayables({ targetPage: page, silent: loadedOnceRef.current });
  }, [fetchPayables, page, refreshToken]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!focusToken) return;
    setSearch(focusSearch || '');
    setStatusFilter('');
    setPage(1);
  }, [focusToken, focusSearch]);

  const loadLedger = useCallback(async (vendorId) => {
    const reqId = ++ledgerReqRef.current;
    setLedgerLoading(true);
    setLedgerError(null);
    try {
      const res = await financeAPI.getVendorLedger(vendorId, {
        date_from: DATE_FROM,
        date_to: todayIsoDate(),
      });
      const payload = res?.data || {};
      if (!payload.success) {
        throw { response: { data: payload, status: res?.status } };
      }
      if (reqId !== ledgerReqRef.current) return;
      setLedgerData(payload.data || null);
    } catch (err) {
      if (reqId !== ledgerReqRef.current) return;
      setLedgerError(apiErrorDetails(err, 'Could not load vendor ledger'));
    } finally {
      if (reqId === ledgerReqRef.current) setLedgerLoading(false);
    }
  }, []);

  const toggleLedger = useCallback((row) => {
    if (ledgerOpen === row.vendor_id) {
      ledgerReqRef.current += 1;
      setLedgerOpen(null);
      setLedgerData(null);
      setLedgerError(null);
      setLedgerLoading(false);
      return;
    }
    setLedgerOpen(row.vendor_id);
    setLedgerData(null);
    setLedgerError(null);
    loadLedger(row.vendor_id);
  }, [ledgerOpen, loadLedger]);

  const pages = Math.max(1, Number(pagination.pages) || 1);
  const total = Number(pagination.total) || 0;
  const hasFilters = Boolean(search.trim() || statusFilter);
  const showInitialSkeleton = loading && !summary && rows.length === 0;
  const showListSkeleton = loading && rows.length === 0 && summary;

  const summaryMetrics = useMemo(() => {
    const s = summary || {};
    return {
      payable: Number(s.payable) || 0,
      receivable: Number(s.receivable) || 0,
      net: Number(s.net) || 0,
      paid: Number(s.paid) || 0,
      fuelCredits: Number(s.fuel_credits) || 0,
      vendors: Number(s.vendors) || 0,
      pendingCount: Number(s.pending_count) || 0,
      hireCount: Number(s.hire_count) || 0,
    };
  }, [summary]);

  const clearFilters = () => {
    setSearch('');
    setStatusFilter('');
    setPage(1);
  };

  const retry = () => fetchPayables({ targetPage: page, silent: loadedOnceRef.current });

  return (
    <div className="min-w-0 space-y-4">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <h2 className="text-[18px] font-bold leading-tight tracking-[-0.02em] text-[#0F172A]">Vendor Settlements</h2>
          <p className="mt-0.5 text-[12px] leading-relaxed text-[#64748B]">
            Read-only canonical vendor payables from the Finance ledger. Vendor payouts are recorded as real FinancialTransaction rows via POST /api/admin/finance/vendor-payments.
          </p>
        </div>
        <button
          type="button"
          onClick={retry}
          disabled={loading || refreshing}
          className="inline-flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-[10px] border border-[#CBD5E1] bg-white px-3 text-[12px] font-semibold text-[#334155] transition-colors hover:border-[#94A3B8] hover:bg-[#F8FAFC] disabled:opacity-50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} /> Refresh
        </button>
      </div>

      <div className="rounded-xl border border-[#FDE68A] bg-[#FFFBEB] px-3.5 py-2.5">
        <p className="flex items-start gap-2 text-[11px] leading-snug text-[#92400E]">
          <Wallet className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>
            The Prisma <code className="rounded bg-white/70 px-1 py-0.5 font-mono text-[10px]">Settlement</code> model is keyed to Partners, not vendors. This tab therefore shows the real vendor ledger instead of fake settlement records. Cash vendor payments can be posted below; fuel-credit components and pump bills are handled in Finance → Petrol Pumps.
          </span>
        </p>
      </div>

      {showInitialSkeleton ? (
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
            {[0, 1, 2, 3, 4, 5].map((i) => (
              <div key={i} className="rounded-xl border border-[#E2E8F0] bg-white p-3">
                <LoadingSkeleton className="h-3 w-20" />
                <LoadingSkeleton className="mt-2 h-5 w-24" />
              </div>
            ))}
          </div>
          {[0, 1, 2].map((i) => (
            <div key={i} className="rounded-2xl border border-[#E2E8F0] bg-white p-4">
              <LoadingSkeleton className="h-4 w-40" />
              <LoadingSkeleton className="mt-2 h-3 w-56" />
              <LoadingSkeleton className="mt-3 h-3 w-full" />
            </div>
          ))}
        </div>
      ) : error && !summary && rows.length === 0 ? (
        <div className="rounded-2xl border border-[#FECACA] bg-[#FEF2F2] p-5" role="alert">
          <div className="flex items-start gap-3">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-[#B91C1C]" />
            <div className="min-w-0">
              <p className="text-[13px] font-bold text-[#991B1B]">Failed to load vendor settlements</p>
              <p className="mt-1 break-words text-[12px] leading-relaxed text-[#B91C1C]">{error.message}</p>
              <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[10.5px] text-[#B91C1C]/85">
                {error.status ? <span>HTTP {error.status}</span> : null}
                {error.code ? <span>Code: {error.code}</span> : null}
                {error.requestId ? <span className="font-mono">Request ID: {error.requestId}</span> : null}
              </div>
              <button
                type="button"
                onClick={retry}
                className="mt-3 inline-flex h-9 items-center gap-1.5 rounded-[10px] bg-[#0B1E3B] px-3.5 text-[12px] font-bold text-white hover:bg-[#14325B]"
              >
                <RefreshCw className="h-3.5 w-3.5" /> Retry
              </button>
            </div>
          </div>
        </div>
      ) : (
        <>
          {error ? (
            <div className="flex flex-wrap items-start justify-between gap-2 rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-3.5 py-3" role="alert">
              <div className="flex min-w-0 items-start gap-2">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#B91C1C]" />
                <div className="min-w-0">
                  <p className="break-words text-[12px] font-semibold leading-snug text-[#991B1B]">
                    Failed to refresh vendor payables: {error.message}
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
                onClick={retry}
                className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg border border-[#FCA5A5] bg-white px-2.5 text-[11px] font-semibold text-[#991B1B] hover:bg-[#FEE2E2]"
              >
                <RefreshCw className="h-3 w-3" /> Retry
              </button>
            </div>
          ) : null}

          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
            <MetricTile
              label="Total Payable"
              value={formatINR(summaryMetrics.payable)}
              sub={`${summaryMetrics.pendingCount} vendor${summaryMetrics.pendingCount === 1 ? '' : 's'} pending`}
              tone="red"
            />
            <MetricTile label="Total Receivable" value={formatINR(summaryMetrics.receivable)} sub="Advance / credit balance" tone="blue" />
            <MetricTile
              label="Net Balance"
              value={formatINR(summaryMetrics.net)}
              sub={summaryMetrics.net > 0 ? 'Net payable to vendors' : summaryMetrics.net < 0 ? 'Net receivable from vendors' : 'Balanced'}
              tone={summaryMetrics.net > 0 ? 'amber' : 'green'}
            />
            <MetricTile label="Paid to Vendors" value={formatINR(summaryMetrics.paid)} sub={`${summaryMetrics.hireCount} hire${summaryMetrics.hireCount === 1 ? '' : 's'}`} tone="green" />
            <MetricTile label="Fuel Credits" value={formatINR(summaryMetrics.fuelCredits)} sub="Adjusted against payables" />
            <MetricTile label="Vendors in Snapshot" value={summaryMetrics.vendors} sub={asOf ? `As of ${formatDate(asOf)}` : 'Snapshot'} />
          </div>

          <section className="min-w-0 rounded-2xl border border-[#E2E8F0] bg-white p-3 shadow-[0_1px_2px_rgba(15,23,42,0.04)] sm:p-4">
            <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
              <div className="relative min-w-0 w-full lg:max-w-[360px]">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#94A3B8]" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => { setSearch(e.target.value); setPage(1); }}
                  placeholder="Search vendor, mobile or vehicle plate…"
                  className="h-10 w-full rounded-[10px] border border-[#CBD5E1] bg-white pl-9 pr-9 text-[13px] text-[#0F172A] placeholder:text-[#94A3B8] focus:border-[#2563EB] focus:outline-none focus:ring-4 focus:ring-[#2563EB]/10"
                  aria-label="Search vendor payables"
                />
                {search ? (
                  <button
                    type="button"
                    onClick={() => { setSearch(''); setPage(1); }}
                    aria-label="Clear search"
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-1 text-[#94A3B8] hover:bg-slate-100 hover:text-[#0F172A]"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                ) : null}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={statusFilter}
                  onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }}
                  className="h-9 rounded-[10px] border border-[#CBD5E1] bg-white px-2.5 text-[12px] font-medium text-[#334155] focus:border-[#2563EB] focus:outline-none"
                  aria-label="Filter vendor payables by direction"
                >
                  <option value="">All Balances</option>
                  <option value="PAYABLE">Payable</option>
                  <option value="RECEIVABLE">Receivable</option>
                  <option value="SETTLED">Settled</option>
                </select>
                {hasFilters ? (
                  <button
                    type="button"
                    onClick={clearFilters}
                    className="inline-flex h-9 items-center gap-1.5 rounded-[10px] border border-[#E2E8F0] bg-[#F8FAFC] px-3 text-[12px] font-semibold text-[#475569] hover:border-[#CBD5E1]"
                  >
                    <X className="h-3.5 w-3.5" /> Clear
                  </button>
                ) : null}
                <span className="text-[11px] tabular-nums text-[#64748B]">
                  {total.toLocaleString('en-IN')} vendor{total === 1 ? '' : 's'}
                </span>
              </div>
            </div>
          </section>

          {showListSkeleton ? (
            <div className="space-y-2.5">
              {[0, 1, 2].map((i) => (
                <div key={i} className="rounded-2xl border border-[#E2E8F0] bg-white p-4">
                  <LoadingSkeleton className="h-4 w-40" />
                  <LoadingSkeleton className="mt-2 h-3 w-56" />
                  <LoadingSkeleton className="mt-3 h-3 w-full" />
                </div>
              ))}
            </div>
          ) : rows.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-[#CBD5E1] bg-white px-4 py-10 text-center">
              <Receipt className="mx-auto h-6 w-6 text-[#94A3B8]" />
              <p className="mt-2 text-[13px] font-semibold text-[#334155]">No vendor payables found</p>
              <p className="mx-auto mt-1 max-w-md text-[11.5px] leading-relaxed text-[#64748B]">
                {hasFilters
                  ? 'No vendor balances match the current search/filter. Clear filters to view the full snapshot.'
                  : 'No vendor hires, payments or opening balances exist in the Finance ledger yet.'}
              </p>
              {hasFilters ? (
                <button
                  type="button"
                  onClick={clearFilters}
                  className="mt-3 inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#CBD5E1] bg-white px-3 text-[11.5px] font-semibold text-[#334155] hover:bg-[#F8FAFC]"
                >
                  Clear filters
                </button>
              ) : null}
            </div>
          ) : (
            <div className="min-w-0 space-y-2.5">
              {rows.map((row) => {
                const name = row.company_name || row.vendor_name || `Vendor #${row.vendor_id}`;
                const open = ledgerOpen === row.vendor_id;
                return (
                  <article key={row.vendor_id} className="min-w-0 rounded-2xl border border-[#E2E8F0] bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
                    <div className="flex min-w-0 flex-col gap-3 p-3.5 sm:p-4">
                      <div className="flex min-w-0 flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <h3 className="min-w-0 truncate text-[14px] font-bold text-[#0F172A]" title={name}>{name}</h3>
                            <DirectionBadge direction={row.direction} balance={row.balance} />
                            <span className="font-mono text-[10px] text-[#94A3B8]">#{row.vendor_id}</span>
                          </div>
                          <p className="mt-0.5 break-words text-[11px] text-[#64748B]">
                            {row.mobile ? formatMobile(row.mobile) : 'Mobile not recorded'}
                            {row.city ? ` · ${row.city}` : ''}
                            {row.hire_count ? ` · ${row.hire_count} hire${row.hire_count === 1 ? '' : 's'}` : ' · No hires'}
                            {row.last_payment_date ? ` · Last payment ${formatDate(row.last_payment_date)}` : ''}
                          </p>
                          {Array.isArray(row.vehicle_numbers) && row.vehicle_numbers.length > 0 ? (
                            <p className="mt-1 truncate text-[10.5px] text-[#64748B]">
                              Vehicles: <span className="font-mono">{row.vehicle_numbers.join(', ')}</span>
                            </p>
                          ) : null}
                        </div>

                        <div className="flex shrink-0 flex-wrap items-center gap-1.5 sm:justify-end">
                          <button
                            type="button"
                            onClick={() => toggleLedger(row)}
                            aria-expanded={open}
                            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#CBD5E1] bg-white px-2.5 text-[11.5px] font-semibold text-[#334155] hover:bg-[#F8FAFC]"
                          >
                            <Receipt className="h-3.5 w-3.5" />
                            {open ? 'Hide Ledger' : 'View Ledger'}
                            <ChevronDown className={`h-3.5 w-3.5 transition-transform ${open ? 'rotate-180' : ''}`} />
                          </button>
                          <button
                            type="button"
                            onClick={() => onRecordPayment?.(row)}
                            className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#0B1E3B] px-2.5 text-[11.5px] font-semibold text-white hover:bg-[#14325B]"
                          >
                            <Banknote className="h-3.5 w-3.5 text-[#FCD34D]" /> Record Payment
                          </button>
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-x-4 gap-y-2 border-t border-[#F1F5F9] pt-3 sm:grid-cols-3 lg:grid-cols-6">
                        <div className="min-w-0">
                          <p className="text-[9.5px] font-bold uppercase tracking-[0.07em] text-[#94A3B8]">Balance</p>
                          <p className={`mt-0.5 truncate text-[13px] font-bold tabular-nums ${Number(row.balance) > 0 ? 'text-[#B91C1C]' : 'text-[#047857]'}`}>
                            {formatINR(Number(row.balance) || 0)}
                          </p>
                        </div>
                        <div className="min-w-0">
                          <p className="text-[9.5px] font-bold uppercase tracking-[0.07em] text-[#94A3B8]">Gross hire</p>
                          <p className="mt-0.5 truncate text-[12px] font-semibold tabular-nums text-[#0F172A]">{formatINR(row.gross_hire)}</p>
                        </div>
                        <div className="min-w-0">
                          <p className="text-[9.5px] font-bold uppercase tracking-[0.07em] text-[#94A3B8]">Commission</p>
                          <p className="mt-0.5 truncate text-[12px] font-semibold tabular-nums text-[#0F172A]">{formatINR(row.commission)}</p>
                        </div>
                        <div className="min-w-0">
                          <p className="text-[9.5px] font-bold uppercase tracking-[0.07em] text-[#94A3B8]">Net payable</p>
                          <p className="mt-0.5 truncate text-[12px] font-semibold tabular-nums text-[#0F172A]">{formatINR(row.net_payable)}</p>
                        </div>
                        <div className="min-w-0">
                          <p className="text-[9.5px] font-bold uppercase tracking-[0.07em] text-[#94A3B8]">Paid</p>
                          <p className="mt-0.5 truncate text-[12px] font-semibold tabular-nums text-[#047857]">{formatINR(row.paid)}</p>
                        </div>
                        <div className="min-w-0">
                          <p className="text-[9.5px] font-bold uppercase tracking-[0.07em] text-[#94A3B8]">Fuel credits</p>
                          <p className="mt-0.5 truncate text-[12px] font-semibold tabular-nums text-[#92400E]">{formatINR(row.fuel_credits)}</p>
                        </div>
                      </div>
                    </div>

                    {open ? (
                      <div className="border-t border-[#E2E8F0] bg-[#F8FAFC] px-3.5 py-3.5 sm:px-4">
                        {ledgerLoading ? (
                          <div className="space-y-2">
                            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                              {[0, 1, 2, 3].map((i) => (
                                <div key={i} className="rounded-xl border border-[#E2E8F0] bg-white p-3">
                                  <LoadingSkeleton className="h-3 w-20" />
                                  <LoadingSkeleton className="mt-2 h-4 w-24" />
                                </div>
                              ))}
                            </div>
                            <div className="flex items-center gap-2 text-[11.5px] text-[#64748B]">
                              <Loader2 className="h-3.5 w-3.5 animate-spin" /> Loading vendor ledger…
                            </div>
                          </div>
                        ) : ledgerError ? (
                          <div className="rounded-xl border border-[#FECACA] bg-[#FEF2F2] p-3.5" role="alert">
                            <p className="text-[12px] font-bold text-[#991B1B]">Could not load vendor ledger</p>
                            <p className="mt-1 break-words text-[11.5px] text-[#B91C1C]">{ledgerError.message}</p>
                            <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[10.5px] text-[#B91C1C]/85">
                              {ledgerError.status ? <span>HTTP {ledgerError.status}</span> : null}
                              {ledgerError.code ? <span>Code: {ledgerError.code}</span> : null}
                              {ledgerError.requestId ? <span className="font-mono">Request ID: {ledgerError.requestId}</span> : null}
                            </div>
                            <button
                              type="button"
                              onClick={() => loadLedger(row.vendor_id)}
                              className="mt-2 inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#FCA5A5] bg-white px-2.5 text-[11px] font-semibold text-[#991B1B] hover:bg-[#FEE2E2]"
                            >
                              <RefreshCw className="h-3 w-3" /> Retry ledger
                            </button>
                          </div>
                        ) : ledgerData ? (
                          <div className="min-w-0 space-y-3">
                            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                              <MetricTile label="Opening" value={formatINR(ledgerData.summary?.opening)} />
                              <MetricTile label="Net payable (hires)" value={formatINR(ledgerData.summary?.net_payable)} tone="blue" />
                              <MetricTile label="Paid" value={formatINR(ledgerData.summary?.paid)} tone="green" />
                              <MetricTile
                                label="Closing balance"
                                value={formatINR(ledgerData.summary?.balance)}
                                tone={Number(ledgerData.summary?.balance) > 0 ? 'red' : 'green'}
                              />
                            </div>

                            {Array.isArray(ledgerData.entries) && ledgerData.entries.length > 0 ? (
                              <div className="min-w-0 space-y-2">
                                {ledgerData.entries.map((entry, index) => {
                                  const meta = entryKindMeta(entry.kind);
                                  const debit = Number(entry.debit) || 0;
                                  const credit = Number(entry.credit) || 0;
                                  const tripPath = entry.trip_id ? tripPathOf(entry.trip_id) : null;
                                  return (
                                    <div
                                      key={`${entry.transaction_id ?? 'entry'}-${index}`}
                                      className="min-w-0 rounded-xl border border-[#E2E8F0] bg-white p-3"
                                    >
                                      <div className="flex min-w-0 flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                                        <div className="min-w-0">
                                          <div className="flex flex-wrap items-center gap-1.5">
                                            <span
                                              className="inline-flex shrink-0 items-center rounded-full border px-2 py-0.5 text-[10px] font-semibold leading-none"
                                              style={{ backgroundColor: meta.bg, borderColor: meta.border, color: meta.text }}
                                            >
                                              {meta.label}
                                            </span>
                                            <span className="text-[10.5px] text-[#64748B]">{entry.date ? formatDate(entry.date) : '—'}</span>
                                            {tripPath && entry.trip_id ? (
                                              <Link
                                                to={tripPath}
                                                className="inline-flex items-center gap-1 text-[10.5px] font-semibold text-[#2563EB] hover:underline"
                                              >
                                                Trip #{entry.trip_id} <ExternalLink className="h-2.5 w-2.5" />
                                              </Link>
                                            ) : null}
                                          </div>
                                          <p className="mt-1 break-words text-[12px] font-semibold text-[#0F172A]">
                                            {entry.label || 'Ledger entry'}
                                          </p>
                                          {entry.reference ? (
                                            <p className="mt-0.5 break-all font-mono text-[10.5px] text-[#64748B]">
                                              Ref: {entry.reference}
                                            </p>
                                          ) : null}
                                          {entry.note ? (
                                            <p className="mt-0.5 break-words text-[10.5px] leading-snug text-[#64748B]">{entry.note}</p>
                                          ) : null}
                                        </div>
                                        <div className="shrink-0 text-left sm:text-right">
                                          {debit > 0 ? (
                                            <p className="text-[12.5px] font-bold tabular-nums text-[#B91C1C]">−{formatINR(debit)}</p>
                                          ) : credit > 0 ? (
                                            <p className="text-[12.5px] font-bold tabular-nums text-[#047857]">+{formatINR(credit)}</p>
                                          ) : (
                                            <p className="text-[12.5px] font-bold tabular-nums text-[#0F172A]">{formatINR(entry.amount)}</p>
                                          )}
                                          <p className="mt-0.5 text-[10px] tabular-nums text-[#64748B]">
                                            Balance {formatINR(entry.balance)}
                                          </p>
                                        </div>
                                      </div>
                                    </div>
                                  );
                                })}
                              </div>
                            ) : (
                              <div className="rounded-xl border border-dashed border-[#CBD5E1] bg-white px-4 py-6 text-center">
                                <p className="text-[12px] font-semibold text-[#334155]">No ledger entries in the selected window</p>
                                <p className="mt-1 text-[11px] text-[#64748B]">No hires or vendor transactions exist for this vendor yet.</p>
                              </div>
                            )}
                          </div>
                        ) : null}
                      </div>
                    ) : null}
                  </article>
                );
              })}
            </div>
          )}

          {total > 0 ? (
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11.5px] text-[#64748B]">
              <span className="tabular-nums">
                Showing {total === 0 ? 0 : (page - 1) * PAGE_SIZE + 1}–{Math.min(page * PAGE_SIZE, total)} of {total.toLocaleString('en-IN')}
                {asOf ? ` · as of ${formatDate(asOf)}` : ''}
              </span>
              {pages > 1 ? (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    disabled={page <= 1 || loading}
                    className="inline-flex h-8 items-center rounded-lg border border-[#CBD5E1] bg-white px-2.5 text-[11.5px] font-semibold text-[#334155] hover:bg-[#F8FAFC] disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    Prev
                  </button>
                  <span className="px-1 tabular-nums">Page {page} of {pages}</span>
                  <button
                    type="button"
                    onClick={() => setPage((p) => Math.min(pages, p + 1))}
                    disabled={page >= pages || loading}
                    className="inline-flex h-8 items-center rounded-lg border border-[#CBD5E1] bg-white px-2.5 text-[11.5px] font-semibold text-[#334155] hover:bg-[#F8FAFC] disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    Next
                  </button>
                </div>
              ) : null}
            </div>
          ) : null}
        </>
      )}
    </div>
  );
}
