/**
 * FleetAssignCombobox — searchable picker over REAL available fleet vehicles
 * (GET /api/v1/admin/fleet/assignable). Exact vehicle-type matches render
 * first; all other available vehicles sit behind an "Other available
 * vehicles" disclosure. Presentational: the drawer owns fetching + state.
 */

import { useState } from 'react';
import { Check, ChevronDown, Search, Truck, X } from 'lucide-react';

function VehicleRow({ vehicle, selected, onSelect }) {
  return (
    <button
      type="button"
      onClick={() => onSelect(vehicle)}
      className={`flex w-full items-center justify-between gap-2 px-3 py-2 text-left transition ${
        selected ? 'bg-emerald-50' : 'hover:bg-slate-50'
      }`}
    >
      <span className="flex min-w-0 items-center gap-2">
        <Truck className={`h-4 w-4 shrink-0 ${selected ? 'text-emerald-600' : 'text-amber-500'}`} aria-hidden="true" />
        <span className="min-w-0">
          <span className="block truncate font-mono text-[12.5px] font-bold text-[#061F40]">
            {vehicle.vehicleNumber}
          </span>
          <span className="block truncate text-[11px] text-slate-500">
            {vehicle.vehicleType}
            {vehicle.vehicleName ? ` · ${vehicle.vehicleName}` : ''}
            {vehicle.capacityKg ? ` · ${vehicle.capacityKg} kg` : ''}
            {vehicle.baseLocation ? ` · ${vehicle.baseLocation}` : ''}
          </span>
        </span>
      </span>
      <span className="flex shrink-0 items-center gap-1.5">
        {vehicle.pairedDriver ? (
          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600">
            {vehicle.pairedDriver.driverName}
          </span>
        ) : (
          <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-700">
            No driver paired
          </span>
        )}
        {selected ? <Check className="h-4 w-4 text-emerald-600" aria-hidden="true" /> : null}
      </span>
    </button>
  );
}

export default function FleetAssignCombobox({
  exactMatches = [],
  otherAvailable = [],
  loading,
  query,
  onQueryChange,
  value,
  onSelect,
}) {
  const [showOthers, setShowOthers] = useState(false);
  const total = exactMatches.length + otherAvailable.length;

  return (
    <div>
      <span className="text-[10.5px] font-bold uppercase tracking-[0.12em] text-slate-500">
        Fleet vehicle (real fleet)
      </span>

      {value ? (
        <div className="mt-1.5 flex items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2.5">
          <div className="min-w-0">
            <p className="truncate font-mono text-[13px] font-bold text-[#061F40]">{value.vehicleNumber}</p>
            <p className="truncate text-[11px] text-slate-600">
              {value.vehicleType}
              {value.pairedDriver ? ` · Paired driver: ${value.pairedDriver.driverName}` : ' · No driver paired yet'}
            </p>
          </div>
          <button
            type="button"
            aria-label="Clear vehicle selection"
            onClick={() => onSelect(null)}
            className="shrink-0 rounded-lg border border-emerald-200 bg-white p-1.5 text-slate-500 transition hover:text-red-600"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      ) : (
        <div className="relative mt-1.5">
          <Search
            className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
            aria-hidden="true"
          />
          <input
            value={query}
            onChange={(event) => onQueryChange(event.target.value)}
            placeholder="Search plate, name or type…"
            className="w-full rounded-lg border border-slate-300 py-2 pl-8 pr-3 text-sm text-[#061F40] outline-none focus:border-amber-400 focus:ring-2 focus:ring-amber-100"
          />
        </div>
      )}

      {!value ? (
        <div className="mt-2 max-h-56 overflow-y-auto rounded-xl border border-slate-200 bg-white">
          {loading ? (
            <p className="px-3 py-3 text-[12px] text-slate-500">Loading available fleet…</p>
          ) : total === 0 ? (
            <p className="px-3 py-3 text-[12px] text-slate-500">
              No available fleet vehicles found. Vehicles on trips, hires or maintenance never appear here.
            </p>
          ) : (
            <>
              {exactMatches.length > 0 ? (
                <>
                  <p className="border-b border-slate-100 bg-slate-50 px-3 py-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                    Exact type match ({exactMatches.length})
                  </p>
                  {exactMatches.map((vehicle) => (
                    <VehicleRow key={vehicle.vehicleId} vehicle={vehicle} selected={false} onSelect={onSelect} />
                  ))}
                </>
              ) : null}
              {otherAvailable.length > 0 ? (
                <>
                  <button
                    type="button"
                    onClick={() => setShowOthers((v) => !v)}
                    className="flex w-full items-center justify-between border-b border-slate-100 bg-slate-50 px-3 py-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-500"
                  >
                    Other available vehicles ({otherAvailable.length})
                    <ChevronDown
                      className={`h-3.5 w-3.5 transition-transform ${showOthers ? 'rotate-180' : ''}`}
                      aria-hidden="true"
                    />
                  </button>
                  {showOthers
                    ? otherAvailable.map((vehicle) => (
                        <VehicleRow key={vehicle.vehicleId} vehicle={vehicle} selected={false} onSelect={onSelect} />
                      ))
                    : null}
                </>
              ) : null}
            </>
          )}
        </div>
      ) : null}
    </div>
  );
}
