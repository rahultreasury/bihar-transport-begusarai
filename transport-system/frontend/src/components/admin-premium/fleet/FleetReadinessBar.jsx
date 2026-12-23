import React from 'react';
import { Link } from 'react-router-dom';

/**
 * Slim stacked readiness progress strip.
 *
 * The segments are the canonical, mutually exclusive buckets computed by the
 * backend. Their counts always sum to `total`; the strip shows the proportion
 * visually (with a compact % ready-to-hire when requested) and the exact
 * formula underneath so the KPI math can be reconciled at a glance.
 */
export default function FleetReadinessBar({
  title = 'Fleet readiness',
  subtitle,
  segments = [],
  total,
  loading = false,
  onSelectSegment,
  activeSegment,
  totalLabel = 'total',
  formulaOrder = null,
  readyKey = '',
  ownerlessVehiclesCount = 0,
  ownerlessHref = '/admin/vehicles',
  variant = 'default',
  ownersCount = 0,
}) {
  const list = Array.isArray(segments) ? segments : [];
  const computedTotal = Number.isFinite(Number(total))
    ? Number(total)
    : list.reduce((sum, seg) => sum + (Number(seg.value) || 0), 0);

  const orderedList = React.useMemo(() => {
    if (!Array.isArray(formulaOrder) || !formulaOrder.length) return list;
    const index = new Map(formulaOrder.map((key, idx) => [String(key), idx]));
    return [...list].sort((a, b) => {
      const ai = index.has(String(a.key)) ? index.get(String(a.key)) : 999;
      const bi = index.has(String(b.key)) ? index.get(String(b.key)) : 999;
      return ai - bi;
    });
  }, [list, formulaOrder]);

  const readyValue = readyKey
    ? (list.find((seg) => String(seg.key) === String(readyKey))?.value ?? 0)
    : 0;
  const readyPct = computedTotal > 0 ? Math.round((Number(readyValue) / computedTotal) * 100) : 0;

  if (variant === 'owners') {
    if (loading) {
      return (
        <div className="rounded-2xl border border-[#E2E8F0] bg-white px-5 py-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="h-4 w-44 animate-pulse rounded bg-slate-100" />
            <div className="h-3 w-64 max-w-full animate-pulse rounded bg-slate-100" />
          </div>
          <div className="mt-3 h-2.5 w-full animate-pulse rounded-full bg-slate-100" />
        </div>
      );
    }
    return (
      <section
        className="rounded-2xl border border-slate-200 bg-white px-5 py-3.5 shadow-sm"
        aria-label={title}
      >
        <div className="mb-2.5 flex flex-col gap-2 xl:flex-row xl:items-center xl:justify-between">
          <div className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-0.5">
            <h2 className="text-[13.5px] font-bold tracking-[-0.01em] text-[#0B1E3B]">{title}</h2>
            <span className="text-[11.5px] font-medium tabular-nums text-[#64748B]">
              ({computedTotal.toLocaleString('en-IN')} vehicle{computedTotal === 1 ? '' : 's'} across {Number(ownersCount || 0).toLocaleString('en-IN')} owner{Number(ownersCount || 0) === 1 ? '' : 's'})
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs font-medium leading-none text-[#475569]">
            {orderedList.map((seg) => {
              const value = Number(seg.value) || 0;
              const isReady = String(seg.key) === String(readyKey);
              return (
                <span key={seg.key} className="inline-flex items-center gap-1.5 whitespace-nowrap tabular-nums">
                  <span
                    className="h-2 w-2 shrink-0 rounded-full"
                    style={{ backgroundColor: seg.color || '#94A3B8' }}
                    aria-hidden="true"
                  />
                  <span>
                    {seg.label} ({value.toLocaleString('en-IN')}{isReady ? ` · ${readyPct}%` : ''})
                  </span>
                </span>
              );
            })}
          </div>
        </div>
        <div
          className="flex h-2.5 w-full overflow-hidden rounded-full"
          style={{ backgroundColor: '#E2E8F0' }}
          role="img"
          aria-label={orderedList.map((s) => `${s.label}: ${s.value}`).join(', ')}
        >
          {computedTotal > 0 && orderedList.map((seg) => {
            const value = Number(seg.value) || 0;
            if (value <= 0) return null;
            const pct = (value / computedTotal) * 100;
            return (
              <span
                key={seg.key}
                title={`${seg.label}: ${value.toLocaleString('en-IN')} (${pct.toFixed(1)}%)`}
                className="h-full shrink-0"
                style={{ width: `${pct}%`, backgroundColor: seg.color || '#94A3B8' }}
              />
            );
          })}
        </div>
      </section>
    );
  }

  if (loading) {
    return (
      <div className="rounded-2xl border border-[#E2E8F0] bg-white p-4 sm:p-5">
        <div className="h-4 w-40 animate-pulse rounded bg-slate-100" />
        <div className="mt-3 h-3 w-full animate-pulse rounded-full bg-slate-100" />
        <div className="mt-3 flex flex-wrap gap-2">
          {[0, 1, 2, 3, 4].map((i) => (
            <div key={i} className="h-6 w-28 animate-pulse rounded-full bg-slate-100" />
          ))}
        </div>
      </div>
    );
  }

  return (
    <section
      className="rounded-2xl border border-[#E2E8F0] bg-white px-4 py-3.5 shadow-[0_1px_2px_rgba(15,23,42,0.04)] sm:px-5"
      aria-label={title}
    >
      <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <h2 className="text-[13px] font-bold tracking-[-0.01em] text-[#0F172A]">{title}</h2>
          {subtitle ? <p className="mt-0.5 text-[11.5px] text-[#64748B]">{subtitle}</p> : null}
        </div>
        {readyKey ? (
          <p className="shrink-0 text-[11.5px] tabular-nums text-[#64748B]">
            <span className="font-bold text-[#0F172A]">{readyPct}%</span> ready-to-hire
          </p>
        ) : (
          <p className="shrink-0 text-[11.5px] font-medium tabular-nums text-[#64748B]">
            {computedTotal.toLocaleString('en-IN')} total resources
          </p>
        )}
      </div>

      <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11.5px] tabular-nums leading-snug text-[#64748B]">
        <span className="min-w-0 break-words">
          <span className="font-bold text-[#0F172A]">{computedTotal.toLocaleString('en-IN')}</span>
          {' '}{totalLabel}{' = '}
          {orderedList.map((seg, idx) => (
            <React.Fragment key={seg.key}>
              {idx > 0 ? ' + ' : ''}
              <span className={activeSegment === seg.key ? 'font-semibold text-[#0F172A]' : ''}>
                {seg.label} <span className="font-bold text-[#0F172A]">{Number(seg.value || 0).toLocaleString('en-IN')}</span>
              </span>
            </React.Fragment>
          ))}
        </span>
        {Number(ownerlessVehiclesCount) > 0 ? (
          <span className="inline-flex min-w-0 items-center gap-1.5">
            <span className="text-[#CBD5E1]" aria-hidden="true">·</span>
            <Link
              to={ownerlessHref || '/admin/vehicles'}
              className="inline-flex items-center gap-1 font-semibold text-[#2563EB] hover:underline"
            >
              {Number(ownerlessVehiclesCount).toLocaleString('en-IN')} ownerless vehicle{Number(ownerlessVehiclesCount) === 1 ? '' : 's'} not listed
              <span aria-hidden="true">→</span>
            </Link>
          </span>
        ) : null}
      </div>

      <div
        className="mt-2.5 flex h-2.5 w-full overflow-hidden rounded-full bg-slate-100"
        role="img"
        aria-label={list.map((s) => `${s.label}: ${s.value}`).join(', ')}
      >
        {computedTotal > 0 && list.map((seg) => {
          const value = Number(seg.value) || 0;
          if (value <= 0) return null;
          const pct = (value / computedTotal) * 100;
          return (
            <button
              key={seg.key}
              type="button"
              title={`${seg.label}: ${value.toLocaleString('en-IN')} (${pct.toFixed(1)}%)`}
              aria-label={`Filter by ${seg.label}: ${value}`}
              onClick={() => onSelectSegment?.(seg.key)}
              className="h-full min-w-[3px] shrink-0 cursor-pointer border-0 p-0 transition-opacity hover:opacity-85 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]"
              style={{ width: `${pct}%`, backgroundColor: seg.color || '#94A3B8' }}
            />
          );
        })}
      </div>

      <div className="mt-2.5 flex flex-wrap items-center gap-x-1.5 gap-y-1.5">
        {orderedList.map((seg) => {
          const active = activeSegment === seg.key;
          return (
            <button
              key={seg.key}
              type="button"
              onClick={() => onSelectSegment?.(seg.key)}
              aria-pressed={active}
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                active
                  ? 'border-[#CBD5E1] bg-[#F8FAFC] text-[#0F172A]'
                  : 'border-transparent bg-transparent text-[#64748B] hover:border-[#E2E8F0] hover:bg-[#F8FAFC]'
              }`}
            >
              <span className="h-2 w-2 rounded-full" style={{ backgroundColor: seg.color || '#94A3B8' }} />
              <span>{seg.label}</span>
              <span className="font-bold tabular-nums text-[#0F172A]">{Number(seg.value || 0).toLocaleString('en-IN')}</span>
            </button>
          );
        })}
      </div>
    </section>
  );
}

export { FleetReadinessBar };
