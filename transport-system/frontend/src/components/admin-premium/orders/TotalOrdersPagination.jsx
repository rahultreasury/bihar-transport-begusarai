import React from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { PAGE_LIMITS } from './orderView';

/**
 * Pagination bar wired to the backend's strict integer `page` / `limit`
 * validation. Values passed upward are always integers from the allowed
 * PAGE_LIMITS list (10 / 25 / 50) or a bounded page number.
 */
export default function TotalOrdersPagination({
  page = 1,
  limit = 25,
  total = 0,
  pages = 1,
  onPageChange,
  onPageSizeChange,
  disabled = false,
  className = '',
}) {
  const safeTotal = Number.isFinite(Number(total)) ? Math.max(0, Number(total)) : 0;
  const safeLimit = PAGE_LIMITS.includes(Number(limit)) ? Number(limit) : 25;
  const totalPages = Math.max(1, Math.ceil(safeTotal / safeLimit), Number(pages) || 1);
  const safePage = Math.min(Math.max(1, Math.floor(Number(page) || 1)), totalPages);
  const start = safeTotal === 0 ? 0 : (safePage - 1) * safeLimit + 1;
  const end = safeTotal === 0 ? 0 : Math.min(safeTotal, safePage * safeLimit);

  const btn =
    'inline-flex h-8 items-center gap-1 rounded-lg border border-[#E2E8F0] bg-white px-2.5 text-[11.5px] font-semibold text-[#334155] transition-colors hover:bg-[#F8FAFC] hover:text-[#0F172A] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#F59E0B]/40 disabled:cursor-not-allowed disabled:opacity-45 disabled:hover:bg-white';

  return (
    <nav
      aria-label="Orders pagination"
      className={`flex flex-col gap-3 rounded-2xl border border-[#E2E8F0] bg-white px-3.5 py-3 shadow-sm sm:flex-row sm:items-center sm:justify-between ${className}`}
    >
      <p className="text-[11.5px] font-medium text-[#64748B] tabular-nums">
        Showing <span className="font-semibold text-[#0F172A]">{start}</span>–
        <span className="font-semibold text-[#0F172A]">{end}</span> of{' '}
        <span className="font-semibold text-[#0F172A]">{safeTotal.toLocaleString('en-IN')}</span>{' '}
        orders
      </p>

      <div className="flex flex-wrap items-center gap-2.5">
        <label className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#64748B]">
          <span className="whitespace-nowrap">Rows per page</span>
          <span className="relative inline-flex">
            <select
              aria-label="Orders per page"
              value={safeLimit}
              disabled={disabled}
              onChange={(e) => {
                const next = Number(e.target.value);
                if (PAGE_LIMITS.includes(next)) onPageSizeChange?.(next);
              }}
              className="h-8 appearance-none rounded-lg border border-[#E2E8F0] bg-white pl-2.5 pr-6 text-[11.5px] font-semibold text-[#0F172A] focus:border-[#F59E0B] focus:outline-none focus:ring-2 focus:ring-[#F59E0B]/15 disabled:opacity-50"
            >
              {PAGE_LIMITS.map((size) => (
                <option key={size} value={size}>
                  {size}
                </option>
              ))}
            </select>
            <span
              aria-hidden="true"
              className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-[9px] text-[#94A3B8]"
            >
              ▾
            </span>
          </span>
        </label>

        <span className="hidden h-4 w-px bg-[#E2E8F0] sm:block" aria-hidden="true" />

        <span className="text-[11px] font-medium text-[#64748B] tabular-nums">
          Page <span className="font-semibold text-[#0F172A]">{safePage}</span> of{' '}
          <span className="font-semibold text-[#0F172A]">{totalPages}</span>
        </span>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => onPageChange?.(Math.max(1, safePage - 1))}
            disabled={disabled || safePage <= 1}
            className={btn}
            aria-label="Previous page"
          >
            <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
            Prev
          </button>
          <button
            type="button"
            onClick={() => onPageChange?.(Math.min(totalPages, safePage + 1))}
            disabled={disabled || safePage >= totalPages}
            className={btn}
            aria-label="Next page"
          >
            Next
            <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>
    </nav>
  );
}
