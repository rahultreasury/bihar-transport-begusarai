import React from 'react';
import { Download, X } from 'lucide-react';

/** Non-destructive bulk action bar shown when rows are selected. */
export default function OrdersBulkBar({
  count = 0,
  onExportSelected,
  onClearSelection,
  exporting = false,
  className = '',
}) {
  if (!count) return null;

  return (
    <div
      className={`flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#E2E8F0] bg-white px-3.5 py-2.5 shadow-sm ${className}`}
      role="region"
      aria-label="Bulk order actions"
    >
      <p className="flex items-center gap-2 text-[12px] font-medium text-[#334155]">
        <span className="inline-flex h-5 min-w-[20px] items-center justify-center rounded-full bg-[#EEF2FF] px-1.5 text-[11px] font-bold text-[#4F46E5] tabular-nums">
          {count}
        </span>
        <span>
          {count} selected
        </span>
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={onExportSelected}
          disabled={exporting}
          className="inline-flex items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-1.5 text-[11.5px] font-semibold text-[#0F172A] transition-colors hover:bg-[#F8FAFC] disabled:cursor-not-allowed disabled:opacity-60"
        >
          <Download className="h-3.5 w-3.5" aria-hidden="true" />
          {exporting ? 'Exporting…' : 'Export Selected CSV'}
        </button>
        <button
          type="button"
          onClick={onClearSelection}
          className="inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-[11.5px] font-medium text-[#64748B] transition-colors hover:bg-[#F1F5F9] hover:text-[#0F172A]"
        >
          <X className="h-3.5 w-3.5" aria-hidden="true" />
          Clear selection
        </button>
      </div>
    </div>
  );
}
