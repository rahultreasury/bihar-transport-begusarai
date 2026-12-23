import React from 'react';

/**
 * Five reconciled, clickable KPI cards.
 *
 * Each item:
 *   { key, label, value, displayValue?, sublabel, icon, color, bg }
 * Clicking a card calls `onSelect(item.key)` — the page then applies the exact
 * same canonical filter the backend used to count that card.
 *
 * Shared by /admin/vehicles, /admin/drivers and /admin/owners so the KPI strip
 * keeps one visual language everywhere.
 */
export default function FleetKpiCards({
  items = [],
  loading = false,
  activeKey,
  onSelect,
  variant = 'default',
}) {
  const isOwners = variant === 'owners';

  if (isOwners) {
    if (loading) {
      return (
        <div className="grid grid-cols-2 gap-3.5 md:grid-cols-3 xl:grid-cols-6">
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <div key={i} className="relative min-w-0 overflow-hidden rounded-2xl border border-[#E2E8F0] bg-white p-4">
              <span className="absolute inset-x-0 top-0 h-[3px] bg-slate-200" aria-hidden="true" />
              <div className="h-2.5 w-24 animate-pulse rounded bg-slate-100" />
              <div className="mt-3 h-7 w-16 animate-pulse rounded bg-slate-100" />
              <div className="mt-2 h-3 w-28 animate-pulse rounded bg-slate-100" />
            </div>
          ))}
        </div>
      );
    }

    return (
      <div className="grid grid-cols-2 gap-3.5 md:grid-cols-3 xl:grid-cols-6">
        {items.map((item) => {
          const active = activeKey === item.key;
          const rawValue = item.value;
          let displayValue;
          if (item.displayValue !== undefined && item.displayValue !== null) {
            displayValue = String(item.displayValue);
          } else if (typeof rawValue === 'string' && Number.isNaN(Number(rawValue))) {
            displayValue = rawValue;
          } else {
            displayValue = Number(rawValue || 0).toLocaleString('en-IN');
          }
          const accent = item.color || '#94A3B8';
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => onSelect?.(item.key)}
              aria-pressed={active}
              className={`group relative flex min-w-0 flex-col overflow-hidden rounded-2xl border bg-white p-4 text-left transition-all duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB] ${
                active
                  ? 'border-[#2563EB] ring-2 ring-[#2563EB] ring-offset-1 shadow-[0_10px_24px_-14px_rgba(15,23,42,0.28)]'
                  : 'border-[#E2E8F0] shadow-[0_1px_2px_rgba(15,23,42,0.04)] hover:-translate-y-0.5 hover:border-[#CBD5E1] hover:shadow-[0_10px_24px_-16px_rgba(15,23,42,0.25)]'
              }`}
            >
              <span
                aria-hidden="true"
                className="absolute inset-x-0 top-0 h-[3px]"
                style={{ backgroundColor: accent }}
              />
              <span className="flex min-w-0 items-center gap-1.5 text-[10.5px] font-bold uppercase leading-[1.25] tracking-[0.06em] text-[#64748B]">
                <span
                  className="h-1.5 w-1.5 shrink-0 rounded-full"
                  style={{ backgroundColor: accent }}
                  aria-hidden="true"
                />
                <span className="min-w-0 break-words">{item.label}</span>
              </span>
              <span
                className="mt-2.5 min-w-0 break-words text-[26px] font-bold leading-tight text-slate-900 tabular-nums"
                title={displayValue}
              >
                {displayValue}
              </span>
              <span className="mt-2 min-h-[15px] break-words text-[11px] leading-snug text-[#64748B]">
                {item.sublabel || ' '}
              </span>
            </button>
          );
        })}
      </div>
    );
  }

  if (loading) {
    return (
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
        {[0, 1, 2, 3, 4].map((i) => (
          <div key={i} className="min-w-0 rounded-2xl border border-[#E2E8F0] bg-white p-4">
            <div className="h-3 w-20 animate-pulse rounded bg-slate-100" />
            <div className="mt-3 h-7 w-14 animate-pulse rounded bg-slate-100" />
            <div className="mt-2 h-3 w-24 animate-pulse rounded bg-slate-100" />
          </div>
        ))}
      </div>
    );
  }

  return (
    <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
      {items.map((item) => {
        const Icon = item.icon;
        const active = activeKey === item.key;
        const rawValue = item.value;
        let displayValue;
        if (item.displayValue !== undefined && item.displayValue !== null) {
          displayValue = String(item.displayValue);
        } else if (typeof rawValue === 'string' && Number.isNaN(Number(rawValue))) {
          displayValue = rawValue;
        } else {
          displayValue = Number(rawValue || 0).toLocaleString('en-IN');
        }
        return (
          <button
            key={item.key}
            type="button"
            onClick={() => onSelect?.(item.key)}
            aria-pressed={active}
            className={`group relative flex min-w-0 flex-col rounded-2xl border bg-white p-4 text-left transition-all duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB] ${
              active
                ? 'border-[#2563EB] shadow-[0_0_0_3px_rgba(37,99,235,0.14),0_10px_24px_-14px_rgba(15,23,42,0.28)]'
                : 'border-[#E2E8F0] shadow-[0_1px_2px_rgba(15,23,42,0.04)] hover:-translate-y-0.5 hover:border-[#CBD5E1] hover:shadow-[0_10px_24px_-16px_rgba(15,23,42,0.25)]'
            }`}
          >
            <span
              aria-hidden="true"
              className="absolute inset-x-0 top-0 h-[3px] rounded-t-2xl"
              style={{ backgroundColor: item.color || '#94A3B8' }}
            />
            <div className="flex items-start justify-between gap-2">
              <span className="min-w-0 text-[11px] font-bold uppercase leading-[1.25] tracking-[0.06em] text-[#64748B]">
                {item.label}
              </span>
              {Icon ? (
                <span
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl"
                  style={{ backgroundColor: item.bg || '#F1F5F9', color: item.color || '#475569' }}
                >
                  <Icon className="h-4 w-4" strokeWidth={2.1} />
                </span>
              ) : null}
            </div>
            <div className="mt-2.5 flex min-w-0 items-baseline gap-1">
              <span
                className="min-w-0 break-words text-[30px] font-bold leading-none tracking-[-0.025em] text-[#0F172A] tabular-nums"
                title={displayValue}
              >
                {item.prefix ? (
                  <span className="mr-0.5 text-[0.72em] font-bold tracking-normal">{item.prefix}</span>
                ) : null}
                {item.prefix ? displayValue.replace(/^₹/, '') : displayValue}
              </span>
            </div>
            <span className="mt-2 min-h-[15px] break-words text-[11px] leading-snug text-[#64748B]">
              {item.sublabel || ' '}
            </span>
          </button>
        );
      })}
    </div>
  );
}

export { FleetKpiCards };
