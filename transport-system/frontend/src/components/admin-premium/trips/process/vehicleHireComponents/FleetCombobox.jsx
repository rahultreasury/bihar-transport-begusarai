/**
 * FleetCombobox — unified search picker over connected fleet entities.
 *
 * Props
 *   kind: 'vehicle' | 'driver' | 'owner'
 *   entries: array of DTOs from GET /api/v1/admin/fleet/connected-search
 *   value: selected entry (object) or null
 *   onChange: (entry | null) => void  — called on select / clear
 *   placeholder: string
 *   id: focus id
 *   label, hint, error: form field props
 *   disabled?: boolean
 *
 * Auto-linking is handled by the parent (ConnectedFleetAssignmentCard) —
 * this component is presentational: it shows rich rows with all cross-links
 * visible so the operator sees what selecting this row will pull in.
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { CheckCircle2, Search, Truck, UserRound, Building2, X, Link2 } from 'lucide-react';
import { FormField } from '../ui';

const KIND_META = {
  vehicle: { icon: Truck, label: 'Vehicle' },
  driver: { icon: UserRound, label: 'Driver' },
  owner: { icon: Building2, label: 'Transport Owner' },
};

function entryTitle(entry, kind) {
  if (!entry) return '';
  if (kind === 'vehicle') return entry.vehicleNumber || '—';
  if (kind === 'driver') return entry.driverName || '—';
  if (kind === 'owner') return entry.ownerName || '—';
  return '';
}

function entrySubtitle(entry, kind) {
  if (!entry) return '';
  if (kind === 'vehicle') {
    return [entry.vehicleType, entry.vehicleName, entry.capacityKg ? `${entry.capacityKg} kg` : null, entry.baseLocation]
      .filter(Boolean)
      .join(' · ');
  }
  if (kind === 'driver') {
    const parts = [entry.driverCode, entry.driverPhone].filter(Boolean);
    return parts.join(' · ') || 'No phone';
  }
  return [entry.companyName, entry.ownedVehicles?.length != null ? `${entry.ownedVehicles.length} vehicles` : null, entry.ownedDrivers?.length ? `${entry.ownedDrivers.length} drivers` : null]
    .filter(Boolean)
    .join(' · ');
}

function linkBadges(entry, kind) {
  if (!entry) return [];
  const badges = [];

  if (kind === 'vehicle') {
    if (entry.assignedDriver) badges.push({ label: `Driver: ${entry.assignedDriver.driverName}`, tone: 'driver' });
    else badges.push({ label: 'No driver paired', tone: 'amber' });
    if (entry.assignedOwner) badges.push({ label: `Owner: ${entry.assignedOwner.ownerName}`, tone: 'owner' });
  }

  if (kind === 'driver') {
    if (entry.pairedVehicle) badges.push({ label: `Vehicle: ${entry.pairedVehicle.vehicleNumber}`, tone: 'vehicle' });
    else badges.push({ label: 'No Vehicle pool', tone: 'pool' });
    if (entry.assignedOwner) badges.push({ label: `Owner: ${entry.assignedOwner.ownerName}`, tone: 'owner' });
  }

  if (kind === 'owner') {
    badges.push({
      label: entry.ownedVehicles?.length ? `${entry.ownedVehicles.length} vehicles` : 'No available vehicles',
      tone: entry.ownedVehicles?.length ? 'vehicle' : 'amber',
    });
    badges.push({
      label: entry.ownedDrivers?.length ? `${entry.ownedDrivers.length} drivers` : 'No available drivers',
      tone: entry.ownedDrivers?.length ? 'driver' : 'amber',
    });
  }

  return badges;
}

function badgeToneClass(tone) {
  const base = 'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold';
  if (tone === 'vehicle') return `${base} bg-sky-50 text-sky-700`;
  if (tone === 'driver') return `${base} bg-emerald-50 text-emerald-700`;
  if (tone === 'owner') return `${base} bg-violet-50 text-violet-700`;
  if (tone === 'pool') return `${base} bg-amber-50 text-amber-700`;
  if (tone === 'amber') return `${base} bg-amber-50 text-amber-700`;
  return `${base} bg-slate-100 text-slate-600`;
}

export default function FleetCombobox({
  id,
  kind = 'vehicle',
  label,
  hint,
  error,
  required = false,
  value: selected,
  entries = [],
  onChange,
  onSearch,
  placeholder,
  emptyLabel = 'No matches — try a different term',
  disabled = false,
  loading = false,
}) {
  const [open, setOpen] = useState(false);
  const [term, setTerm] = useState('');
  const boxRef = useRef(null);
  const inputRef = useRef(null);

  const meta = KIND_META[kind] || KIND_META.vehicle;
  const Icon = meta.icon;

  // Client-side filter — the API already returns filtered entries, but we
  // also re-filter locally so typing feels instant before the request returns.
  const visible = useMemo(() => {
    const needle = term.trim().toLowerCase();
    if (!needle) return entries;
    return entries.filter((e) => {
      const hay = [
        e.vehicleNumber, e.vehicleType, e.vehicleName, e.baseLocation,
        e.driverName, e.driverCode, e.driverPhone,
        e.ownerName, e.companyName,
        e.assignedDriver?.driverName, e.assignedDriver?.driverPhone,
        e.assignedOwner?.ownerName,
        e.pairedVehicle?.vehicleNumber, e.pairedVehicle?.vehicleType,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return hay.includes(needle);
    });
  }, [entries, term]);

  useEffect(() => {
    if (!open) return undefined;
    const handle = setTimeout(() => onSearch?.(term), 250);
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

  const handleSelect = (entry) => {
    onChange(entry);
    setOpen(false);
    setTerm('');
  };

  const handleClear = () => {
    onChange(null);
    setTerm('');
    inputRef.current?.focus();
  };

  const selectedTitle = selected ? entryTitle(selected, kind) : '';

  return (
    <div className="relative" ref={boxRef}>
      <FormField label={label} hint={hint} error={error} required={required} htmlFor={id}>
        <div className="relative">
          <Icon
            className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
            aria-hidden="true"
          />
          <input
            ref={inputRef}
            id={id}
            type="text"
            role="combobox"
            aria-expanded={open}
            aria-controls={`${id}-listbox`}
            autoComplete="off"
            disabled={disabled}
            value={open ? term : selected ? selectedTitle : ''}
            onChange={(e) => setTerm(e.target.value)}
            onFocus={() => setOpen(true)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') setOpen(false);
            }}
            placeholder={selectedTitle || placeholder}
            className={`w-full rounded-lg border border-slate-300 bg-white py-2 pl-9 pr-8 text-sm text-slate-900 outline-none focus:border-teal-500 focus:ring-2 focus:ring-teal-100 ${
              error ? 'border-red-400' : ''
            }`}
          />
          <div className="absolute right-2 top-1/2 flex -translate-y-1/2 items-center gap-1">
            {loading ? (
              <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-slate-300 border-t-slate-500" />
            ) : selected ? (
              <button
                type="button"
                aria-label={`Clear ${meta.label.toLowerCase()} selection`}
                onClick={handleClear}
                className="rounded-full p-0.5 text-slate-400 transition hover:text-red-600"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            ) : (
              <Search className="h-4 w-4 text-slate-400" aria-hidden="true" />
            )}
          </div>

          {open ? (
            <div
              id={`${id}-listbox`}
              role="listbox"
              className="absolute z-50 mt-1.5 max-h-[min(272px,60vh)] w-full overflow-y-auto rounded-xl border border-slate-200 bg-white py-1 shadow-xl"
            >
              {visible.length === 0 ? (
                <div className="px-3 py-4 text-center">
                  <p className="text-[12.5px] text-slate-500">{emptyLabel}</p>
                </div>
              ) : (
                visible.map((entry) => {
                  const isSelected = selected && String(selected.id) === String(entry.id);
                  const title = entryTitle(entry, kind);
                  const subtitle = entrySubtitle(entry, kind);
                  const badges = linkBadges(entry, kind);
                  return (
                    <button
                      key={`${kind}-${entry.id}`}
                      type="button"
                      role="option"
                      aria-selected={isSelected}
                      onClick={() => handleSelect(entry)}
                      className={`flex w-full items-start justify-between gap-2.5 px-3 py-2.5 text-left transition ${
                        isSelected ? 'bg-teal-50' : 'hover:bg-slate-50'
                      }`}
                    >
                      <span className="flex min-w-0 items-start gap-2.5">
                          <span
                            className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${
                              kind === 'vehicle'
                                ? 'bg-sky-100 text-sky-700'
                                : kind === 'driver'
                                  ? 'bg-emerald-100 text-emerald-700'
                                  : 'bg-violet-100 text-violet-700'
                            }`}
                          >
                            <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                          </span>
                          <span className="min-w-0">
                            <span className="flex items-center gap-1">
                              <span className="font-mono text-[12.5px] font-bold text-slate-900">{title}</span>
                            {isSelected ? (
                              <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-teal-600" aria-hidden="true" />
                            ) : null}
                          </span>
                          {subtitle ? (
                            <span className="mt-0.5 block truncate text-[11px] text-slate-500">{subtitle}</span>
                          ) : null}
                          {badges.length ? (
                            <span className="mt-1 flex flex-wrap gap-1">
                              {badges.map((b, i) => (
                                <span key={i} className={badgeToneClass(b.tone)}>
                                  <Link2 className="h-2.5 w-2.5" aria-hidden="true" />
                                  {b.label}
                                </span>
                              ))}
                            </span>
                          ) : null}
                        </span>
                      </span>
                    </button>
                  );
                })
              )}
            </div>
          ) : null}
        </div>
      </FormField>

      {selected ? (
        <p className="mt-1.5 flex items-center gap-1.5 text-[11px] text-slate-500">
          <Link2 className="h-3 w-3 text-teal-600" aria-hidden="true" />
          <span>
            Linked partners will be auto-filled from this {meta.label.toLowerCase()}.
            {kind === 'vehicle' && selected.assignedDriver
              ? ` Driver: ${selected.assignedDriver.driverName}`
              : ''}
            {kind === 'vehicle' && selected.assignedOwner
              ? ` · Owner: ${selected.assignedOwner.ownerName}`
              : ''}
            {kind === 'driver' && selected.pairedVehicle
              ? ` Vehicle: ${selected.pairedVehicle.vehicleNumber}`
              : ''}
            {kind === 'driver' && selected.assignedOwner
              ? ` · Owner: ${selected.assignedOwner.ownerName}`
              : ''}
            {kind === 'owner'
              ? ` This owner will be linked to the selected vehicle and driver.`
              : ''}
          </span>
        </p>
      ) : null}
    </div>
  );
}
