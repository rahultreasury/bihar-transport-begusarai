import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  ChevronDown,
  Search,
  Truck,
  User,
  X,
} from 'lucide-react';
import {
  driverDisplayName,
  formatMobile,
  formatPlate,
  ownerDisplayName,
  readinessMeta,
  sortOptionsByReadiness,
  vehicleSizeLabel,
  vehicleTypeLabel,
  vehicleReadiness,
  driverReadiness,
} from './fleetUtils';

/**
 * Rich, searchable combobox for Vehicle Hire (and fleet recovery views).
 *
 * - Searches the live masters through `onSearch` (debounced by the parent or
 *   here — both are safe because requests are idempotent).
 * - Ranks Ready first, then Needs Driver / No Vehicle, then Doc Alert, On Trip
 *   and Inactive (the backend sends the canonical readiness state).
 * - Rich option rows with plate/type/owner or driver/code/mobile/vehicle,
 *   readiness pill and expired/expiring warnings.
 */
export default function HireEntityCombobox({
  id,
  label,
  required = false,
  value,
  selectedOption = null,
  options = [],
  loading = false,
  onSearch,
  onSelect,
  onClear,
  placeholder = 'Search…',
  emptyLabel = 'No matches found',
  error,
  hint,
  disabled = false,
  kind = 'vehicle',
  footerNote,
  className = '',
}) {
  const [open, setOpen] = useState(false);
  const [term, setTerm] = useState('');
  const [highlight, setHighlight] = useState(0);
  const boxRef = useRef(null);
  const inputRef = useRef(null);

  const rawOptions = Array.isArray(options) ? options : [];
  const optionId = (opt) => opt?.id ?? opt?.vehicle_id ?? opt?.driver_id;
  const selectedFromList = rawOptions.find((opt) => String(optionId(opt)) === String(value));
  const selected = selectedOption || selectedFromList || null;

  const sorted = useMemo(() => {
    return sortOptionsByReadiness(rawOptions, kind);
  }, [rawOptions, kind]);

  const inputValue = open
    ? term
    : selected
      ? ensureSelectedText(selected, kind)
      : '';

  // Debounced remote search while the menu is open.
  useEffect(() => {
    if (!open || typeof onSearch !== 'function') return undefined;
    const timer = setTimeout(() => onSearch(term), 250);
    return () => clearTimeout(timer);
  }, [open, term, onSearch]);

  // Outside click closes the dropdown.
  useEffect(() => {
    if (!open) return undefined;
    const handle = (event) => {
      if (boxRef.current && !boxRef.current.contains(event.target)) {
        setOpen(false);
        setTerm('');
      }
    };
    document.addEventListener('mousedown', handle);
    document.addEventListener('touchstart', handle, { passive: true });
    return () => {
      document.removeEventListener('mousedown', handle);
      document.removeEventListener('touchstart', handle);
    };
  }, [open]);

  const openMenu = () => {
    if (disabled) return;
    setOpen(true);
    setHighlight(0);
  };

  const commit = (opt) => {
    if (!opt) return;
    onSelect?.(opt);
    setOpen(false);
    setTerm('');
  };

  const onKeyDown = (event) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      if (!open) openMenu();
      else setHighlight((h) => Math.min(h + 1, Math.max(sorted.length - 1, 0)));
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setHighlight((h) => Math.max(h - 1, 0));
    } else if (event.key === 'Enter') {
      if (open) {
        event.preventDefault();
        const opt = sorted[highlight];
        if (opt) commit(opt);
      }
    } else if (event.key === 'Escape') {
      setOpen(false);
      setTerm('');
      inputRef.current?.blur();
    }
  };

  return (
    <div className={`relative min-w-0 ${className}`} ref={boxRef}>
      {label ? (
        <label
          htmlFor={id}
          className="mb-1.5 flex items-center gap-1 text-[11.5px] font-semibold text-[#334155]"
        >
          {label}
          {required ? <span className="text-rose-500">*</span> : null}
        </label>
      ) : null}

      <div className="relative">
        <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[#94A3B8]">
          {kind === 'vehicle' ? <Truck className="h-4 w-4" strokeWidth={2} /> : <User className="h-4 w-4" strokeWidth={2} />}
        </span>
        <input
          ref={inputRef}
          id={id}
          type="text"
          role="combobox"
          aria-expanded={open}
          aria-controls={`${id}-listbox`}
          aria-autocomplete="list"
          aria-activedescendant={open && sorted[highlight] ? `${id}-opt-${optionId(sorted[highlight])}` : undefined}
          autoComplete="off"
          disabled={disabled}
          value={inputValue}
          onFocus={openMenu}
          onClick={openMenu}
          onChange={(event) => {
            setTerm(event.target.value);
            setOpen(true);
            setHighlight(0);
          }}
          onKeyDown={onKeyDown}
          placeholder={selected ? ensureSelectedText(selected, kind) : placeholder}
          className={[
            'w-full rounded-[10px] border bg-white py-2.5 pl-9 pr-9 text-[13px] text-[#0F172A] shadow-[0_1px_2px_rgba(15,23,42,0.03)] transition-all placeholder:text-[#94A3B8] focus:outline-none focus:ring-4',
            error
              ? 'border-rose-400 focus:border-rose-500 focus:ring-rose-500/15'
              : 'border-[#CBD5E1] hover:border-[#94A3B8] focus:border-[#2563EB] focus:ring-[#2563EB]/10',
          ].join(' ')}
        />
        <span className="absolute right-2.5 top-1/2 flex -translate-y-1/2 items-center gap-1">
          {loading ? (
            <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-slate-300 border-t-[#2563EB]" aria-hidden="true" />
          ) : null}
          {selected && onClear && !disabled ? (
            <button
              type="button"
              onClick={(event) => {
                event.stopPropagation();
                onClear();
                setTerm('');
              }}
              className="rounded-md p-0.5 text-[#94A3B8] hover:bg-slate-100 hover:text-[#475569]"
              aria-label={`Clear ${label || 'selection'}`}
            >
              <X className="h-3.5 w-3.5" />
            </button>
          ) : null}
          <ChevronDown
            className={`h-4 w-4 text-[#94A3B8] transition-transform ${open ? 'rotate-180' : ''}`}
            strokeWidth={2}
            aria-hidden="true"
          />
        </span>
      </div>

      {error ? <p className="mt-1 text-[11.5px] font-medium text-rose-600">{error}</p> : null}
      {!error && hint ? <p className="mt-1 text-[11px] text-[#64748B]">{hint}</p> : null}

      {open ? (
        <div
          id={`${id}-listbox`}
          role="listbox"
          className="absolute left-0 right-0 z-50 mt-1.5 max-h-[340px] overflow-y-auto rounded-xl border border-[#E2E8F0] bg-white py-1.5 shadow-[0_20px_50px_-16px_rgba(15,23,42,0.32)]"
        >
          <div className="sticky top-0 z-10 flex items-center gap-2 border-b border-[#F1F5F9] bg-white/95 px-3 py-2 text-[10.5px] font-medium text-[#64748B] backdrop-blur">
            <Search className="h-3 w-3 shrink-0" />
            <span className="truncate">
              {loading
                ? 'Searching master records…'
                : `${sorted.length} ${kind === 'vehicle' ? 'vehicle' : 'driver'}${sorted.length === 1 ? '' : 's'} · ranked Ready first`}
            </span>
          </div>

          {!loading && sorted.length === 0 ? (
            <div className="px-3 py-6 text-center">
              <p className="text-[12.5px] font-semibold text-[#334155]">{emptyLabel}</p>
              <p className="mt-1 text-[11px] text-[#94A3B8]">Try a plate number, owner, mobile or driver name.</p>
            </div>
          ) : null}

          {sorted.map((opt, index) => {
            const idValue = optionId(opt);
            const isSelected = String(idValue) === String(value);
            const highlighted = index === highlight;
            return (
              <button
                key={`${idValue}-${index}`}
                id={`${id}-opt-${idValue}`}
                type="button"
                role="option"
                aria-selected={isSelected}
                onMouseEnter={() => setHighlight(index)}
                onClick={() => commit(opt)}
                className={`flex w-full items-start gap-2.5 px-3 py-2.5 text-left transition-colors ${
                  highlighted ? 'bg-[#F1F5F9]' : 'bg-white'
                } ${isSelected ? 'ring-1 ring-inset ring-[#BFDBFE]' : ''}`}
              >
                <OptionContent opt={opt} kind={kind} />
                {isSelected ? (
                  <Check className="mt-1 h-4 w-4 shrink-0 text-[#2563EB]" strokeWidth={2.4} aria-hidden="true" />
                ) : null}
              </button>
            );
          })}

          {footerNote ? (
            <div className="sticky bottom-0 border-t border-[#F1F5F9] bg-[#F8FAFC] px-3 py-2 text-[10.5px] text-[#64748B]">
              {footerNote}
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

function ensureSelectedText(opt, kind) {
  if (!opt) return '';
  if (kind === 'vehicle') {
    const plate = formatPlate(opt.vehicle_number);
    const type = vehicleTypeLabel(opt.vehicle_type);
    return [plate, type].filter(Boolean).join(' · ') || `Vehicle #${opt.vehicle_id ?? opt.id ?? ''}`;
  }
  const name = driverDisplayName(opt) || opt.driver_name || '';
  const mobile = formatMobile(opt.mobile);
  return [name, mobile].filter(Boolean).join(' · ') || `Driver #${opt.driver_id ?? opt.id ?? ''}`;
}

function OptionContent({ opt, kind }) {
  const state = opt?.readiness?.state
    || opt?.readiness_state
    || (kind === 'vehicle' ? vehicleReadiness(opt).state : driverReadiness(opt).state);
  const readiness = opt?.readiness || (kind === 'vehicle' ? vehicleReadiness(opt) : driverReadiness(opt));
  const meta = readinessMeta(state, kind);
  const reasons = Array.isArray(readiness?.readiness_reasons) ? readiness.readiness_reasons : [];
  const warnings = reasons.filter((r) => r && (r.tone === 'amber' || r.tone === 'red')).slice(0, 2);
  const availability = opt?.availability || null;
  const availabilityLabel = availability === 'AVAILABLE'
    ? null
    : availability === 'CONFLICT'
      ? 'On this trip'
      : availability === 'BUSY'
        ? 'Busy'
        : availability === 'UNAVAILABLE'
          ? 'Unavailable'
          : null;

  const primary = kind === 'vehicle'
    ? formatPlate(opt.vehicle_number)
    : (driverDisplayName(opt) || opt.driver_name || '—');
  const secondary = kind === 'vehicle'
    ? [vehicleTypeLabel(opt.vehicle_type), vehicleSizeLabel(opt)].filter(Boolean).join(' · ')
    : [opt.driver_code, formatMobile(opt.mobile)].filter(Boolean).join(' · ');
  const owner = ownerDisplayName(opt);
  const tertiary = kind === 'vehicle'
    ? (owner || null)
    : [
      opt.currentVehicle?.vehicle_number || opt.current_vehicle_number || null,
      owner || null,
    ].filter(Boolean).join(' · ');

  return (
    <span className="min-w-0 flex-1">
      <span className="flex flex-wrap items-center gap-1.5">
        <span
          className={`truncate text-[13px] font-semibold text-[#0F172A] ${
            kind === 'vehicle' ? 'font-mono tracking-[0.02em]' : ''
          }`}
        >
          {primary}
        </span>
        <span
          className="inline-flex shrink-0 items-center gap-1 rounded-full border px-1.5 py-0.5 text-[9px] font-bold leading-none"
          style={{ backgroundColor: meta.bg, borderColor: meta.border, color: meta.text }}
        >
          <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: meta.dot }} />
          {readiness?.state_label || meta.label}
        </span>
        {availabilityLabel ? (
          <span className="inline-flex shrink-0 items-center rounded-full border border-[#FDE68A] bg-[#FEF3C7] px-1.5 py-0.5 text-[9px] font-bold leading-none text-[#92400E]">
            {availabilityLabel}
          </span>
        ) : null}
      </span>

      {secondary ? <span className="mt-1 block truncate text-[11.5px] text-[#475569]">{secondary}</span> : null}
      {tertiary ? <span className="mt-0.5 block truncate text-[11px] text-[#64748B]">{tertiary}</span> : null}

      {warnings.length ? (
        <span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5">
          {warnings.map((warning, index) => (
            <span
              key={`${warning.code || warning.label}-${index}`}
              className={`inline-flex items-center gap-1 text-[10px] font-medium ${
                warning.tone === 'red' ? 'text-[#B91C1C]' : 'text-[#92400E]'
              }`}
            >
              <AlertTriangle className="h-2.5 w-2.5 shrink-0" strokeWidth={2.4} aria-hidden="true" />
              {warning.label}
            </span>
          ))}
        </span>
      ) : null}
    </span>
  );
}

export { HireEntityCombobox };
