import React, { useState, useEffect, useRef } from 'react';
import { Check, CheckCircle2, Percent, Building2, Truck, AlertTriangle, FileText, ShieldAlert, Download, Share2, ArrowLeft } from 'lucide-react';

import { FormField } from '../../../ui';

/* ═══════════════════════════════════════════════════════════════════════════
   FORMATTING
   ─────────────────────────────────────────────────────────────────────────
   Currency formatting matches the rest of the console (en-IN grouping). Paise
   are shown only when they are non-zero, so a round rupee figure reads cleanly
   to an operator while a fractional rupee is never silently rounded away.
   ═══════════════════════════════════════════════════════════════════════════ */

const rupees = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  maximumFractionDigits: 2,
});

export function inr(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return '₹0';
  return rupees.format(n);
}

/** Money as a bare number, for placing inside a ₹ prefix. */
export function amount(value) {
  const n = Number(value) || 0;
  return n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export function fmtDate(value) {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}

export function humanize(value) {
  if (value === null || value === undefined || value === '') return '—';
  const text = String(value).replace(/[_-]+/g, ' ').trim();
  if (!text) return '—';
  return text.charAt(0).toUpperCase() + text.slice(1).toLowerCase();
}

/* ═══════════════════════════════════════════════════════════════════════════
   COMPACT SEGMENTED CONTROL
   ─────────────────────────────────────────────────────────────────────────
   Replaces the giant radio-card layout with a compact segmented control that
   reads as one family. Built from the same tokens the shared Button and
   FormField use, so it needs no new styling to look native.
   ═══════════════════════════════════════════════════════════════════════════ */

export function SegmentedControl({ name, value, options = [], onChange, columns = 2, disabled = false, className = '' }) {
  const gridCols = {
    2: 'grid-cols-2',
    3: 'grid-cols-3',
    4: 'grid-cols-2 sm:grid-cols-4',
  }[columns] || 'grid-cols-2';
  const optionList = Array.isArray(options) ? options.filter(Boolean) : [];

  return (
    <div
      role="radiogroup"
      aria-label={name}
      className={`grid gap-2 ${gridCols} ${className}`}
    >
      {optionList.map((opt, index) => {
        const selected = String(value) === String(opt?.value);
        return (
          <button
            key={opt?.value ?? index}
            type="button"
            role="radio"
            aria-checked={selected}
            disabled={disabled}
            title={opt?.label ?? opt?.value ?? ''}
            onClick={() => {
              if (typeof onChange === 'function') onChange(opt?.value);
            }}
            className={[
              'flex h-10 w-full items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border px-2 text-center text-[11px] font-semibold transition-all duration-150 ease-out xl:text-[12px]',
              'hover:-translate-y-0.5 active:scale-[0.99]',
              'disabled:cursor-not-allowed disabled:opacity-60 disabled:hover:translate-y-0',
              selected
                ? 'border-[#4F46E5] bg-[#EEF2FF] text-[#312E81] shadow-sm shadow-[rgba(79,70,229,0.14)] ring-1 ring-[#4F46E5]/20'
                : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:bg-slate-50 hover:text-slate-900',
            ].join(' ')}
          >
            {selected ? (
              <span
                className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-[#4F46E5] text-white"
                aria-hidden="true"
              >
                <Check className="h-2.5 w-2.5" strokeWidth={3} />
              </span>
            ) : opt?.icon ? (
              <opt.icon className="h-3.5 w-3.5 shrink-0" strokeWidth={2.2} />
            ) : null}
            <span className="truncate">{opt?.label ?? opt?.value ?? ''}</span>
          </button>
        );
      })}
    </div>
  );
}

/* ═══════════════════════════════════════════════════════════════════════════
   SEARCHABLE SELECTOR
   ─────────────────────────────────────────────────────────────────────────
   Vehicle / vendor / driver are chosen from the EXISTING masters, never typed
   in. A free-text box filters the list live; picking a row returns the id, and
   the caller re-fetches that master so every related field — vendor mobile,
   driver mobile, document expiries — is auto-populated from the database
   rather than being copied out of the list response.
   ═══════════════════════════════════════════════════════════════════════════ */

export function SearchableSelect({
  id,
  label,
  hint,
  error,
  required,
  value,
  options = [],
  loading,
  onSearch,
  onSelect,
  formatOption,
  formatSelected,
  placeholder = 'Type to search…',
  emptyLabel = 'No matches',
  disabled = false,
}) {
  const [open, setOpen] = useState(false);
  const [term, setTerm] = useState('');
  const boxRef = useRef(null);

  const optionList = Array.isArray(options) ? options : [];
  const selected = optionList.find((o) => String(o?.id) === String(value));
  const selectedLabel = selected && typeof formatSelected === 'function'
    ? formatSelected(selected)
    : '';
  const renderOption = (opt) => (
    typeof formatOption === 'function'
      ? formatOption(opt)
      : String(opt?.label ?? opt?.vehicle_number ?? opt?.owner_name ?? opt?.driver_name ?? opt?.id ?? '')
  );

  // Debounced search — the operator types a vehicle number and the list narrows
  // without one request per keystroke.
  useEffect(() => {
    if (!open || typeof onSearch !== 'function') return undefined;
    const handle = setTimeout(() => onSearch(term), 250);
    return () => clearTimeout(handle);
  }, [term, open, onSearch]);

  useEffect(() => {
    if (!open) return undefined;
    const onClickAway = (e) => {
      if (boxRef.current && !boxRef.current.contains(e.target)) setOpen(false);
    };
    document.addEventListener('mousedown', onClickAway);
    return () => document.removeEventListener('mousedown', onClickAway);
  }, [open]);

  return (
    <div className="relative" ref={boxRef}>
      <FormField label={label} hint={hint} error={error} required={required} htmlFor={id}>
        <div className="relative">
          <input
            id={id}
            type="text"
            role="combobox"
            aria-expanded={open}
            aria-controls={`${id}-listbox`}
            autoComplete="off"
            disabled={disabled}
            value={open ? term : (selected ? selectedLabel : '')}
            onChange={(e) => setTerm(e.target.value)}
            onFocus={() => setOpen(true)}
            placeholder={selected ? selectedLabel : placeholder}
            className={[
              'bt-input bt-input-sm w-full rounded-[10px] border bg-white pr-9 text-[13px] text-slate-900 transition-all duration-150 ease-out',
              error
                ? '!border-rose-400 focus:!border-rose-500 focus:!ring-4 focus:!ring-rose-500/15'
                : '!border-slate-300 hover:!border-slate-400 focus:!border-[#4F46E5] focus:!outline-none focus:!ring-4 focus:!ring-[#4F46E5]/10',
            ].join(' ')}
          />
          {loading ? (
            <span className="pointer-events-none absolute right-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 animate-spin rounded-full border-2 border-slate-300 border-t-[#4F46E5]" />
          ) : null}
          {open ? (
            <div
              id={`${id}-listbox`}
              role="listbox"
              className="absolute z-30 mt-2 max-h-64 w-full overflow-y-auto rounded-xl border border-slate-200 bg-white py-1.5 shadow-[0_16px_40px_-16px_rgba(15,23,42,0.28)]"
            >
              {optionList.length === 0 ? (
                <p className="px-3 py-2.5 text-[13px] text-bt-ink-2">{emptyLabel}</p>
              ) : (
                optionList.map((opt, index) => {
                  const isSelected = String(opt?.id) === String(value);
                  // The server ranked these vacant-first and labelled each one for
                  // THIS consignment's pickup. A resource that cannot be used is
                  // shown, labelled, and NOT selectable — so the operator can see
                  // why something is unavailable instead of wondering where it
                  // went, and cannot pick it and be rejected by the server.
                  const availability = opt?.availability || null;
                  const pickable = availability === null
                    || availability === 'AVAILABLE'
                    || availability === 'CONFLICT';
                  return (
                    <button
                      key={opt?.id ?? index}
                      type="button"
                      role="option"
                      aria-selected={isSelected}
                      aria-disabled={pickable ? undefined : 'true'}
                      disabled={!pickable}
                      title={opt?.availability_reason || undefined}
                      data-availability={availability || undefined}
                      onClick={() => {
                        if (!pickable) return;
                        if (typeof onSelect === 'function') onSelect(opt);
                        setOpen(false);
                        setTerm('');
                      }}
                      className={`flex w-full items-center justify-between gap-2.5 px-3 py-2 text-left text-[13px] transition-colors ${
                        !pickable
                          ? 'cursor-not-allowed text-slate-400'
                          : isSelected
                            ? 'bg-[#EEF2FF] font-semibold text-[#312E81]'
                            : 'text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <span className="min-w-0 truncate">{renderOption(opt)}</span>
                      <span className="flex shrink-0 items-center gap-1">
                        {availability ? (
                          <span
                            className={`rounded-full border px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide ${
                              availability === 'AVAILABLE'
                                ? 'border-emerald-300 bg-emerald-50 text-emerald-700'
                                : availability === 'CONFLICT'
                                  ? 'border-sky-300 bg-sky-50 text-sky-700'
                                  : 'border-amber-300 bg-amber-50 text-amber-700'
                            }`}
                          >
                            {availability === 'AVAILABLE' ? 'Available' : availability === 'CONFLICT' ? 'Assigned' : availability === 'BUSY' ? 'Busy' : 'Unavailable'}
                          </span>
                        ) : null}
                        {isSelected ? <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[#4F46E5]" /> : null}
                      </span>
                    </button>
                  );
                })
              )}
            </div>
          ) : null}
        </div>
      </FormField>
    </div>
  );
}

/* ════════════════════════════════════════════════════════════════════════════
   COMPACT INFO ROW — label on top, value below, no vertical gap
   ═══════════════════════════════════════════════════════════════════════════ */

export function InfoRow({ label, value, icon: Icon, valueClassName = '' }) {
  return (
    <div className="flex flex-col gap-0.5">
      <div className="flex items-center gap-1.5">
        {Icon ? <Icon className="h-3.5 w-3.5 text-bt-ink-3" strokeWidth={2.2} /> : null}
        <span className="text-[10.5px] font-bold uppercase tracking-wider text-bt-ink-3">
          {label}
        </span>
      </div>
      <span className={`text-[14px] font-semibold text-bt-navy break-words ${valueClassName}`}>
        {value === null || value === undefined || value === '' ? '—' : value}
      </span>
    </div>
  );
}

/* ════════════════════════════════════════════════════════════════════════════
   MONEY LINE
   ─────────────────────────────────────────────────────────────────────────
   One row of the money block. `emphasis` is reserved for Net Vendor Payable —
   the single figure an operator is about to act on. Gross and Commission are
   shown at their normal weight so the three read as one arithmetic column
   rather than three competing headlines.
   ═══════════════════════════════════════════════════════════════════════════ */

export function MoneyLine({ label, value, prefix = '', caption, emphasis = false, tone = 'normal', muted = false }) {
  return (
    <div className="flex items-center justify-between gap-4 border-b border-bt-border/70 py-2 last:border-b-0">
      <div className="min-w-0">
        <p className={`text-[11px] font-semibold uppercase tracking-wider ${tone === 'muted' ? 'text-bt-ink-3' : 'text-bt-ink-2'}`}>
          {label}
        </p>
        {caption ? <p className="mt-0.5 text-[11px] text-bt-ink-3">{caption}</p> : null}
      </div>
      <p
        className={[
          'shrink-0 tabular-nums',
          emphasis ? 'text-[20px] font-bold text-bt-navy' : 'text-[15px] font-semibold text-bt-navy',
          muted ? 'opacity-40' : '',
        ].join(' ')}
      >
        {prefix ? `${prefix} ` : ''}
        ₹{amount(value)}
      </p>
    </div>
  );
}

/* ════════════════════════════════════════════════════════════════════════════
   DOCUMENT STATUS PRESENTATION
   ─────────────────────────────────────────────────────────────────────────
   🟢 Valid   🟠 Expiring Soon   🔴 Expired   ⚪ Not recorded
   ═══════════════════════════════════════════════════════════════════════════ */

const DOC_STATUS = {
  VALID: { dot: 'bg-emerald-500', chip: 'bg-emerald-50 text-emerald-700 border-emerald-200', label: 'Valid', icon: CheckCircle2 },
  EXPIRING_SOON: { dot: 'bg-amber-500', chip: 'bg-amber-50 text-amber-700 border-amber-200', label: 'Expiring Soon', icon: AlertTriangle },
  EXPIRED: { dot: 'bg-red-500', chip: 'bg-red-50 text-red-700 border-red-200', label: 'Expired', icon: ShieldAlert },
  NOT_RECORDED: { dot: 'bg-slate-300', chip: 'bg-slate-50 text-slate-500 border-slate-200', label: 'Not recorded', icon: FileText },
};

export function docStatus(status) {
  return DOC_STATUS[status] || DOC_STATUS.NOT_RECORDED;
}

/* ════════════════════════════════════════════════════════════════════════════
   DOCUMENT ICON TILE
   ═══════════════════════════════════════════════════════════════════════════ */

export function DocumentIconTile({ doc, warningDays }) {
  const safeDoc = doc || {};
  const tone = docStatus(safeDoc.status);
  const Icon = tone.icon;
  return (
    <div
      className="flex flex-col items-center gap-1.5 rounded-lg border border-bt-border/50 bg-bt-surface-soft p-3 text-center"
    >
      <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${tone.dot}`} aria-hidden="true" />
      <p className="text-[12px] font-bold text-bt-navy leading-tight">
        {safeDoc.label || 'Document'}
      </p>
      <p className="text-[11px] text-bt-ink-2">
        {safeDoc.expiry_date ? safeDoc.expiry_date : 'No date'}
      </p>
      <span
        className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[9.5px] font-bold ${tone.chip}`}
      >
        <Icon className="h-2.5 w-2.5" strokeWidth={2.4} />
        {tone.label}
      </span>
    </div>
  );
}