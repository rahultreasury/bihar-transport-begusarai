import React from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ChevronRight,
  ClipboardList,
  Download,
  Loader2,
  Navigation,
  PackageCheck,
  Plus,
  RefreshCw,
  Truck,
} from 'lucide-react';
import { QUICK_FILTERS } from './orderView';

function formatCount(value) {
  if (value === null || value === undefined || value === '') return '—';
  const n = Number(value);
  return Number.isFinite(n) ? n.toLocaleString('en-IN') : '—';
}

const KPI_TILES = [
  { key: 'total', label: 'Total Orders', countKey: 'totalOrders', icon: ClipboardList },
  { key: 'vehicle', label: 'Vehicle Pending', countKey: 'vehiclePending', icon: Truck },
  { key: 'transit', label: 'In Transit', countKey: 'inTransit', icon: Navigation },
  { key: 'completed', label: 'Completed', countKey: 'completed', icon: PackageCheck },
];

export default function TotalOrdersHeader({
  counts = {},
  countBadge = null,
  activeStage = '',
  onQuickFilter,
  onBack,
  onRefresh,
  onExport,
  onCreate,
  refreshing = false,
  loading = false,
  exporting = false,
}) {
  const busy = refreshing || loading;
  const secondaryBtn =
    'inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border border-white/15 bg-white/[0.06] px-3 py-2 text-[12px] font-semibold text-white transition-colors hover:bg-white/[0.12] focus:outline-none focus-visible:ring-2 focus-visible:ring-white/40 disabled:cursor-not-allowed disabled:opacity-60';

  return (
    <section className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-[#0B1E3B] via-[#0F2748] to-[#14325B] text-white shadow-sm">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -right-20 -top-24 h-64 w-64 rounded-full bg-[#F59E0B]/10 blur-3xl"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-24 left-1/3 h-56 w-56 rounded-full bg-[#2563EB]/10 blur-3xl"
      />

      <div className="relative p-4 sm:p-5 lg:p-6">
        <nav
          aria-label="Breadcrumb"
          className="flex flex-wrap items-center gap-1.5 text-[11px] font-medium text-white/50"
        >
          <span>Operations</span>
          <ChevronRight className="h-3 w-3 shrink-0 text-white/25" aria-hidden="true" />
          <span>Order / Trip Master</span>
          <ChevronRight className="h-3 w-3 shrink-0 text-white/25" aria-hidden="true" />
          <span className="text-white/85">Total Orders</span>
        </nav>

        <div className="mt-4 flex flex-col gap-4 xl:flex-row xl:items-start xl:justify-between">
          <div className="flex min-w-0 items-start gap-3">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-white/[0.08] text-[#F59E0B]">
              <ClipboardList className="h-5 w-5" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-xl font-bold tracking-tight text-white sm:text-2xl">
                  Total Orders
                </h1>
                <span className="inline-flex items-center rounded-full border border-white/10 bg-white/[0.08] px-2 py-0.5 text-[11px] font-semibold text-white/80 tabular-nums">
                  {countBadge === null || countBadge === undefined
                    ? '—'
                    : `${formatCount(countBadge)} orders`}
                </span>
              </div>
              <p className="mt-1 max-w-2xl text-[12.5px] leading-relaxed text-white/60">
                Unified ledger of all shipment bookings and live execution status.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button type="button" onClick={onBack} className={secondaryBtn}>
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              Back to Orders
            </button>
            <button
              type="button"
              onClick={onRefresh}
              disabled={busy}
              className={secondaryBtn}
              aria-label="Refresh orders"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${busy ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              Refresh
            </button>
            <button
              type="button"
              onClick={onExport}
              disabled={exporting}
              className={secondaryBtn}
            >
              {exporting ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              {exporting ? 'Exporting…' : 'Export CSV'}
            </button>
            <button
              type="button"
              onClick={onCreate}
              className="inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-lg bg-[#F59E0B] px-3 py-2 text-[12px] font-bold text-[#0B1E3B] shadow-sm transition-colors hover:bg-[#D97706] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#F59E0B]/50"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              Create Order
            </button>
          </div>
        </div>

        <div className="mt-5 grid grid-cols-2 gap-2 sm:grid-cols-4 sm:gap-2.5">
          {KPI_TILES.map(({ key, label, countKey, icon: Icon }) => (
            <div
              key={key}
              className="min-w-0 rounded-xl border border-white/10 bg-white/[0.06] px-3 py-2.5"
            >
              <div className="flex items-center gap-2">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-white/10 text-white/70">
                  <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                </span>
                <p className="truncate text-[10px] font-semibold uppercase tracking-[0.1em] text-white/50">
                  {label}
                </p>
              </div>
              <p className="mt-2 text-lg font-bold leading-none text-white tabular-nums">
                {formatCount(counts?.[countKey])}
              </p>
            </div>
          ))}
        </div>
      </div>

      <div className="relative border-t border-white/10 bg-white/[0.03] px-2.5 py-2 sm:px-4">
        <div
          className="flex items-center gap-1.5 overflow-x-auto pb-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          role="group"
          aria-label="Quick filters"
        >
          {QUICK_FILTERS.map((filter) => {
            const active = (activeStage || '') === filter.stage;
            const count = counts?.[filter.countKey];
            return (
              <button
                key={filter.key}
                type="button"
                aria-pressed={active}
                onClick={() => onQuickFilter?.(filter)}
                className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 py-1.5 text-[11.5px] font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-white/40 ${
                  active
                    ? 'bg-[#F59E0B] text-[#0B1E3B] shadow-sm'
                    : 'text-white/65 hover:bg-white/[0.08] hover:text-white'
                }`}
              >
                {filter.key === 'data_attention' ? (
                  <AlertTriangle
                    className={`h-3.5 w-3.5 ${active ? 'text-[#0B1E3B]' : 'text-[#FBBF24]'}`}
                    aria-hidden="true"
                  />
                ) : null}
                <span>{filter.label}</span>
                <span
                  className={`rounded-full px-1.5 py-px text-[10px] font-bold tabular-nums ${
                    active
                      ? 'bg-[#0B1E3B]/10 text-[#0B1E3B]'
                      : 'bg-white/10 text-white/60'
                  }`}
                >
                  {formatCount(count)}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </section>
  );
}
