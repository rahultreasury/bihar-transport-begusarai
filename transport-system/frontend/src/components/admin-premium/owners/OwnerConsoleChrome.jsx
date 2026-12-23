import React from 'react';
import {
  Download,
  Loader2,
  Plus,
  Search,
  X,
  Zap,
} from 'lucide-react';

export const STATUS_FILTER_OPTIONS = [
  { value: '', label: 'All Status' },
  { value: 'active', label: 'Active' },
  { value: 'pending_kyc', label: 'Pending KYC' },
  { value: 'inactive', label: 'Inactive' },
  { value: 'suspended', label: 'Suspended' },
];

export const SORT_OPTIONS = [
  { value: 'vehicles:desc', label: 'Sort: Most Vehicles' },
  { value: 'owner_name:asc', label: 'Name A–Z' },
  { value: 'created_at:desc', label: 'Newest' },
  { value: 'payable:desc', label: 'Pending Payable ↓' },
];

export const OWNER_CHIPS = [
  { key: '', label: 'All' },
  { key: 'fleet', label: 'Fleet Owners' },
  { key: 'driver', label: 'Driver-Owners' },
  { key: 'multi_vehicle', label: 'Multi-Vehicle (2+)' },
  { key: 'ready_to_hire', label: 'Has Ready Vehicle' },
  { key: 'needs_driver', label: 'Needs Driver' },
  { key: 'doc_alert', label: 'Doc / KYC Alert' },
  { key: 'payable_due', label: 'Pending Payable' },
];

export function OwnerTopBar({
  activeTab,
  onTabChange,
  summary,
  applicationsCount,
  onRegister,
  onExport,
  exporting = false,
}) {
  const ownersCount = summary
    ? Number(summary.total ?? summary.totalOwners) || 0
    : null;
  const pendingApps = applicationsCount == null ? null : Number(applicationsCount) || 0;
  const ownersActive = activeTab === 'owners';
  const applicationsActive = activeTab === 'applications';
  const settlementsActive = activeTab === 'settlements';

  return (
    <div className="flex min-w-0 max-w-full flex-wrap items-center justify-between gap-3">
      <div
        className="flex min-w-0 flex-wrap items-center gap-1"
        role="tablist"
        aria-label="Vendor Owners console sections"
      >
        <button
          type="button"
          role="tab"
          aria-selected={ownersActive}
          onClick={() => onTabChange?.('owners')}
          className={`inline-flex h-9 shrink-0 items-center gap-1.5 rounded-xl px-3.5 text-xs font-bold transition-colors ${
            ownersActive
              ? 'bg-[#0B1E3B] text-white shadow-[0_4px_12px_-6px_rgba(11,30,59,0.7)]'
              : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 hover:text-[#0B1E3B]'
          }`}
        >
          Vendor Owners
          <span
            className={`inline-flex h-5 min-w-[20px] items-center justify-center rounded-full px-1.5 text-[10px] font-bold leading-none tabular-nums ${
              ownersActive ? 'bg-white/15 text-white' : 'bg-slate-100 text-slate-600'
            }`}
          >
            {ownersCount == null ? '—' : ownersCount.toLocaleString('en-IN')}
          </span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={applicationsActive}
          onClick={() => onTabChange?.('applications')}
          className={`inline-flex h-9 shrink-0 items-center gap-1.5 rounded-xl px-3.5 text-xs font-semibold transition-colors ${
            applicationsActive
              ? 'bg-[#0B1E3B] text-white shadow-[0_4px_12px_-6px_rgba(11,30,59,0.7)]'
              : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 hover:text-[#0B1E3B]'
          }`}
        >
          Applications
          <span
            className={`inline-flex h-5 min-w-[20px] items-center justify-center rounded-full px-1.5 text-[10px] font-bold leading-none tabular-nums ${
              pendingApps && pendingApps > 0
                ? 'bg-[#FEF3C7] text-[#92400E]'
                : applicationsActive
                  ? 'bg-white/15 text-white'
                  : 'bg-slate-100 text-slate-500'
            }`}
          >
            {pendingApps == null ? '—' : pendingApps.toLocaleString('en-IN')}
          </span>
        </button>
      </div>

      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <button
          type="button"
          aria-pressed={settlementsActive}
          onClick={() => onTabChange?.('settlements')}
          className={`inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border bg-white px-3.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 ${
            settlementsActive
              ? 'border-[#F59E0B] ring-2 ring-[#F59E0B]/15'
              : 'border-slate-200'
          }`}
        >
          <span className="h-2 w-2 shrink-0 rounded-full bg-[#F59E0B]" aria-hidden="true" />
          Settlements
        </button>
        <button
          type="button"
          onClick={onExport}
          disabled={exporting}
          className="inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border border-slate-200 bg-white px-3.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {exporting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />}
          Export CSV
        </button>
        <button
          type="button"
          onClick={onRegister}
          className="inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl bg-[#F59E0B] px-3.5 text-xs font-bold text-[#0B1E3B] shadow-[0_4px_12px_-4px_rgba(245,158,11,0.65)] transition-colors hover:bg-[#D97706] hover:text-white"
        >
          <Plus className="h-4 w-4" /> Register Vendor Owner
        </button>
      </div>
    </div>
  );
}

export function OwnerTitleRow({ quickPairCount = 0, onQuickPair }) {
  const matchCount = Number(quickPairCount) || 0;
  return (
    <header className="flex min-w-0 max-w-full flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0">
        <h1 className="text-[28px] font-bold leading-tight tracking-tight text-[#0B1E3B] sm:text-[30px]">
          Vendor Owners
        </h1>
        <p className="mt-1 max-w-full break-words text-sm leading-relaxed text-slate-500">
          All fleet owners &amp; driver-owners with owned vehicles, pairing status, compliance and payouts.
        </p>
      </div>
      {matchCount > 0 && onQuickPair ? (
        <button
          type="button"
          onClick={onQuickPair}
          title="Open Quick Pair for all same-owner vehicle matches across the database"
          className="inline-flex h-9 shrink-0 items-center gap-1.5 self-start whitespace-nowrap rounded-xl border border-[#FDE68A] bg-[#FEF3C7] px-3 text-xs font-bold text-[#92400E] transition-colors hover:bg-[#FDE68A] sm:self-auto"
        >
          <Zap className="h-3.5 w-3.5" /> Quick Pair ({matchCount.toLocaleString('en-IN')})
        </button>
      ) : null}
    </header>
  );
}

export function OwnerToolbar({
  search,
  onSearchChange,
  statusFilter,
  onStatusChange,
  cityFilter,
  onCityChange,
  cities = [],
  sortValue,
  onSortChange,
  viewMode,
  onViewModeChange,
  chip,
  ownerGroup,
  onChipClick,
  onExpandAll,
  onCollapseAll,
  hasOwners = false,
  allExpanded = false,
}) {
  return (
    <section className="min-w-0 max-w-full rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
      <div className="space-y-3">
        <div className="flex min-w-0 flex-wrap items-center gap-3">
          <div className="relative min-w-[260px] flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(event) => onSearchChange?.(event.target.value)}
              placeholder="Search owner name, code, mobile, city, plate number, driver, DL/PAN/GST..."
              className="h-9 w-full min-w-0 rounded-xl border border-slate-200 bg-white pl-9 pr-9 text-xs text-[#0F172A] placeholder:text-slate-400 focus:border-[#2563EB] focus:outline-none focus:ring-4 focus:ring-[#2563EB]/10"
              aria-label="Search vendor owners"
            />
            {search ? (
              <button
                type="button"
                onClick={() => onSearchChange?.('')}
                aria-label="Clear search"
                className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-[#0F172A]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            ) : null}
          </div>

          <select
            value={statusFilter || ''}
            onChange={(event) => onStatusChange?.(event.target.value)}
            aria-label="Filter by status"
            className="h-9 max-w-full rounded-xl border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 focus:border-[#2563EB] focus:outline-none"
          >
            {STATUS_FILTER_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>{opt.label}</option>
            ))}
          </select>

          <select
            value={cityFilter || ''}
            onChange={(event) => onCityChange?.(event.target.value)}
            aria-label="Filter by city"
            className="h-9 max-w-full rounded-xl border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 focus:border-[#2563EB] focus:outline-none"
          >
            <option value="">All Cities</option>
            {cities.map((city) => (
              <option key={city} value={city}>{city}</option>
            ))}
          </select>

          <select
            value={sortValue}
            onChange={(event) => onSortChange?.(event.target.value)}
            aria-label="Sort vendor owners"
            className="h-9 max-w-full rounded-xl border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 focus:border-[#2563EB] focus:outline-none"
          >
            {SORT_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>{opt.label}</option>
            ))}
          </select>

          <div className="inline-flex h-9 shrink-0 items-center self-start rounded-xl bg-slate-100 p-1 xl:self-auto" role="tablist" aria-label="Vendor owners view">
            <button
              type="button"
              role="tab"
              aria-selected={viewMode === 'table'}
              onClick={() => onViewModeChange?.('table')}
              className={`inline-flex h-7 items-center rounded-lg px-3 text-[11.5px] font-semibold transition-colors ${
                viewMode === 'table'
                  ? 'bg-white text-[#0B1E3B] shadow-sm'
                  : 'text-slate-500 hover:text-[#0B1E3B]'
              }`}
            >
              Table
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={viewMode === 'cards'}
              onClick={() => onViewModeChange?.('cards')}
              className={`inline-flex h-7 items-center rounded-lg px-3 text-[11.5px] font-semibold transition-colors ${
                viewMode === 'cards'
                  ? 'bg-white text-[#0B1E3B] shadow-sm'
                  : 'text-slate-500 hover:text-[#0B1E3B]'
              }`}
            >
              Cards
            </button>
          </div>
        </div>

        <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
          <div
            className="flex max-w-full flex-wrap items-center gap-2"
            role="tablist"
            aria-label="Vendor owner filters"
          >
            {OWNER_CHIPS.map((item) => {
              const isActive = item.key === ''
                ? !chip && !ownerGroup
                : item.key === 'fleet' || item.key === 'driver'
                  ? ownerGroup === item.key && !chip
                  : chip === item.key;
              return (
                <button
                  key={item.key || 'all'}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  onClick={() => onChipClick?.(item.key)}
                  className={`inline-flex h-7 shrink-0 items-center whitespace-nowrap rounded-full border px-2.5 text-[11px] font-semibold transition-colors ${
                    isActive
                      ? 'border-[#0B1E3B] bg-[#0B1E3B] text-white'
                      : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-white'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </div>

          <div className="flex shrink-0 items-center gap-2 text-xs">
            <button
              type="button"
              onClick={onExpandAll}
              disabled={!hasOwners || allExpanded}
              className="font-semibold text-[#0B1E3B] transition-colors hover:underline disabled:cursor-not-allowed disabled:opacity-40"
            >
              Expand All
            </button>
            <span className="text-slate-300" aria-hidden="true">|</span>
            <button
              type="button"
              onClick={onCollapseAll}
              disabled={!hasOwners}
              className="font-medium text-slate-500 transition-colors hover:text-[#0B1E3B] hover:underline disabled:cursor-not-allowed disabled:opacity-40"
            >
              Collapse All
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
