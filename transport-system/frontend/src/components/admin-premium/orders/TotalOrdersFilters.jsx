import React from 'react';
import { ChevronDown, LayoutGrid, RotateCcw, Search, Table2, X } from 'lucide-react';
import {
  ASSIGNMENT_OPTIONS,
  DATE_RANGE_OPTIONS,
  SORT_OPTIONS,
  STAGE_OPTIONS,
  dateRangeLabelFor,
  stageLabelFor,
} from './orderView';

function SelectField({ id, label, value, options, onChange }) {
  return (
    <label htmlFor={id} className="block min-w-0">
      <span className="mb-1 block truncate text-[10px] font-semibold uppercase tracking-[0.1em] text-[#64748B]">
        {label}
      </span>
      <span className="relative block">
        <select
          id={id}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="h-9 w-full min-w-0 appearance-none truncate rounded-lg border border-[#E2E8F0] bg-white pl-2.5 pr-7 text-[12px] font-medium text-[#0F172A] focus:border-[#F59E0B] focus:outline-none focus:ring-2 focus:ring-[#F59E0B]/15"
        >
          {options.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
        <ChevronDown
          className="pointer-events-none absolute right-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#94A3B8]"
          aria-hidden="true"
        />
      </span>
    </label>
  );
}

export default function TotalOrdersFilters({
  search = '',
  stage = '',
  assignment = '',
  dateRange = '',
  sort = 'newest',
  view = 'table',
  summary = null,
  onFilterChange,
  onReset,
  onViewChange,
}) {
  const chips = [];
  if (String(search || '').trim()) {
    chips.push({
      key: 'search',
      label: `Search: “${String(search).trim()}”`,
      clear: () => onFilterChange?.({ search: '' }),
    });
  }
  if (stage) {
    chips.push({
      key: 'stage',
      label: stage === 'DATA_ATTENTION' ? 'Data Attention' : `Stage: ${stageLabelFor(stage)}`,
      clear: () => onFilterChange?.({ stage: '' }),
    });
  }
  if (assignment) {
    const label =
      ASSIGNMENT_OPTIONS.find((option) => option.value === assignment)?.label || assignment;
    chips.push({
      key: 'assignment',
      label: `Assignment: ${label}`,
      clear: () => onFilterChange?.({ assignment: '' }),
    });
  }
  if (dateRange) {
    chips.push({
      key: 'date',
      label: `Date: ${dateRangeLabelFor(dateRange)}`,
      clear: () => onFilterChange?.({ dateRange: '' }),
    });
  }

  const viewBtn = (mode, label, Icon) => {
    const active = view === mode;
    return (
      <button
        type="button"
        aria-pressed={active}
        onClick={() => onViewChange?.(mode)}
        className={`inline-flex h-8 items-center gap-1.5 rounded-md px-2.5 text-[11.5px] font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#F59E0B]/40 ${
          active
            ? 'bg-white text-[#0B1E3B] shadow-sm'
            : 'text-[#64748B] hover:text-[#0F172A]'
        }`}
      >
        <Icon className="h-3.5 w-3.5" aria-hidden="true" />
        {label}
      </button>
    );
  };

  return (
    <section
      className="rounded-2xl border border-[#E2E8F0] bg-white p-3 shadow-sm sm:p-4"
      aria-label="Order filters"
    >
      <div className="flex flex-col gap-3 xl:flex-row xl:items-end">
        <div className="min-w-0 flex-1 xl:max-w-[320px]">
          <label
            htmlFor="orders-search"
            className="mb-1 block text-[10px] font-semibold uppercase tracking-[0.1em] text-[#64748B]"
          >
            Search
          </label>
          <div className="relative">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#94A3B8]"
              aria-hidden="true"
            />
            <input
              id="orders-search"
              type="text"
              value={search}
              onChange={(e) => onFilterChange?.({ search: e.target.value })}
              placeholder="Booking no, customer, route, vehicle…"
              className="h-9 w-full min-w-0 rounded-lg border border-[#E2E8F0] bg-white pl-8 pr-8 text-[12.5px] text-[#0F172A] placeholder:text-[#94A3B8] focus:border-[#F59E0B] focus:outline-none focus:ring-2 focus:ring-[#F59E0B]/15"
            />
            {search ? (
              <button
                type="button"
                onClick={() => onFilterChange?.({ search: '' })}
                aria-label="Clear search"
                className="absolute right-2 top-1/2 inline-flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-md text-[#64748B] transition-colors hover:bg-[#F1F5F9] hover:text-[#0F172A]"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            ) : null}
          </div>
        </div>

        <div className="grid min-w-0 flex-1 grid-cols-2 gap-2 sm:grid-cols-4">
          <SelectField
            id="orders-stage"
            label="Stage"
            value={stage}
            options={STAGE_OPTIONS}
            onChange={(value) => onFilterChange?.({ stage: value })}
          />
          <SelectField
            id="orders-assignment"
            label="Assignment"
            value={assignment}
            options={ASSIGNMENT_OPTIONS}
            onChange={(value) => onFilterChange?.({ assignment: value })}
          />
          <SelectField
            id="orders-date-range"
            label="Date Range"
            value={dateRange}
            options={DATE_RANGE_OPTIONS}
            onChange={(value) => onFilterChange?.({ dateRange: value })}
          />
          <SelectField
            id="orders-sort"
            label="Sort"
            value={sort}
            options={SORT_OPTIONS}
            onChange={(value) => onFilterChange?.({ sort: value })}
          />
        </div>

        <div className="flex items-center justify-between gap-2 sm:justify-start xl:shrink-0">
          <span className="text-[10px] font-semibold uppercase tracking-[0.1em] text-[#64748B] xl:hidden">
            View
          </span>
          <div
            className="inline-flex rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-0.5"
            role="group"
            aria-label="View mode"
          >
            {viewBtn('table', 'Table', Table2)}
            {viewBtn('cards', 'Cards', LayoutGrid)}
          </div>
        </div>
      </div>

      <div className="mt-3 flex flex-col gap-2 border-t border-[#F1F5F9] pt-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 flex-wrap items-center gap-1.5">
          {chips.length ? (
            <>
              {chips.map((chip) => (
                <span
                  key={chip.key}
                  className="inline-flex max-w-full items-center gap-1 rounded-full border border-[#E2E8F0] bg-[#F8FAFC] py-1 pl-2.5 pr-1 text-[11px] font-medium text-[#334155]"
                >
                  <span className="max-w-[180px] truncate">{chip.label}</span>
                  <button
                    type="button"
                    onClick={chip.clear}
                    aria-label={`Remove ${chip.label} filter`}
                    className="inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full text-[#64748B] transition-colors hover:bg-[#E2E8F0] hover:text-[#0F172A]"
                  >
                    <X className="h-2.5 w-2.5" aria-hidden="true" />
                  </button>
                </span>
              ))}
              <button
                type="button"
                onClick={onReset}
                className="ml-0.5 inline-flex items-center gap-1 rounded-full px-1.5 py-1 text-[11px] font-semibold text-[#D97706] transition-colors hover:text-[#92400E]"
              >
                <RotateCcw className="h-3 w-3" aria-hidden="true" />
                Clear all
              </button>
            </>
          ) : (
            <span className="text-[11px] text-[#94A3B8]">No filters applied</span>
          )}
        </div>
        {summary ? (
          <p className="shrink-0 text-[11px] font-medium text-[#64748B] tabular-nums">
            {summary}
          </p>
        ) : null}
      </div>
    </section>
  );
}
