/**
 * ConnectedFleetAssignmentCard — the assignment triplet card.
 *
 * Three FleetComboboxes (Vehicle / Driver / Owner) with bidirectional auto-linking:
 *   • Pick a vehicle → driver/owner fields pre-fill from its links; can unlink/change.
 *   • Pick a driver → vehicle/owner fields pre-fill from its links; can unlink/change.
 *   • Pick an owner → shows owner's available vehicles/drivers; pick one to pair.
 *
 * Props
 *   connectedFleet: { vehicles[], drivers[], owners[] } from GET /connected-search
 *   initialVehicle, initialDriver, initialOwner: pre-selected entries (or null)
 *   onChange: ({ vehicle, driver, owner }) => void
 *   disabled: boolean
 *   loading: boolean
 *   isEditMode?: boolean
 *
 * The card is self-contained: it handles all linking logic and returns the
 * current triplet to the parent so the parent can call the hire API.
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link2, X, Truck, UserRound, Building2, ArrowRight, ArrowLeft, RefreshCw } from 'lucide-react';
import FleetCombobox from './FleetCombobox';
import { SectionCard } from '../../ui';

function findById(entries, id) {
  return entries?.find((e) => String(e.id) === String(id)) || null;
}

function getDriverFromVehicle(vehicle, drivers) {
  if (!vehicle?.assignedDriver) return null;
  return findById(drivers, vehicle.assignedDriver.driverId);
}

function getOwnerFromVehicle(vehicle, owners) {
  if (!vehicle?.assignedOwner) return null;
  return findById(owners, vehicle.assignedOwner.ownerId);
}

function getVehicleFromDriver(driver, vehicles) {
  if (!driver?.pairedVehicle) return null;
  return findById(vehicles, driver.pairedVehicle.vehicleId);
}

function getOwnerFromDriver(driver, owners) {
  if (!driver?.assignedOwner) return null;
  return findById(owners, driver.assignedOwner.ownerId);
}

function getFirstAvailableVehicle(owner, vehicles) {
  if (!owner?.ownedVehicles?.length) return null;
  const vehicleId = owner.ownedVehicles[0].vehicleId;
  return findById(vehicles, vehicleId);
}

function getFirstAvailableDriver(owner, drivers) {
  if (!owner?.ownedDrivers?.length) return null;
  const driverId = owner.ownedDrivers[0].driverId;
  return findById(drivers, driverId);
}

const KIND_LABELS = { vehicle: 'Vehicle', driver: 'Driver', owner: 'Owner' };

export default function ConnectedFleetAssignmentCard({
  connectedFleet = { vehicles: [], drivers: [], owners: [] },
  initialVehicle = null,
  initialDriver = null,
  initialOwner = null,
  onChange,
  disabled = false,
  loading = false,
  isEditMode = false,
}) {
  const { vehicles, drivers, owners } = connectedFleet;

  const [vehicle, setVehicle] = useState(initialVehicle);
  const [driver, setDriver] = useState(initialDriver);
  const [owner, setOwner] = useState(initialOwner);

  // Track what the user last explicitly selected to drive auto-linking priority
  const lastSelectedRef = useRef(null);

  // Notify parent when triplet changes
  useEffect(() => {
    if (onChange) onChange({ vehicle, driver, owner });
  }, [vehicle, driver, owner, onChange]);

  // ── Auto-linking helpers ───────────────────────────────────────────────
  const linkFromVehicle = useCallback((v) => {
    if (!v) return { driver: null, owner: null };
    return {
      driver: getDriverFromVehicle(v, drivers) || null,
      owner: getOwnerFromVehicle(v, owners) || null,
    };
  }, [drivers, owners]);

  const linkFromDriver = useCallback((d) => {
    if (!d) return { vehicle: null, owner: null };
    return {
      vehicle: getVehicleFromDriver(d, vehicles) || null,
      owner: getOwnerFromDriver(d, owners) || null,
    };
  }, [vehicles, owners]);

  const linkFromOwner = useCallback((o) => {
    if (!o) return { vehicle: null, driver: null };
    return {
      vehicle: getFirstAvailableVehicle(o, vehicles) || null,
      driver: getFirstAvailableDriver(o, drivers) || null,
    };
  }, [vehicles, drivers]);

  // ── Handlers ───────────────────────────────────────────────────────────
  const handleVehicleChange = useCallback((v) => {
    lastSelectedRef.current = 'vehicle';
    setVehicle(v);
    if (v) {
      const linked = linkFromVehicle(v);
      if (linked.driver) setDriver(linked.driver);
      if (linked.owner) setOwner(linked.owner);
    } else {
      setDriver(null);
      setOwner(null);
    }
  }, [linkFromVehicle]);

  const handleDriverChange = useCallback((d) => {
    lastSelectedRef.current = 'driver';
    setDriver(d);
    if (d) {
      const linked = linkFromDriver(d);
      if (linked.vehicle) setVehicle(linked.vehicle);
      if (linked.owner) setOwner(linked.owner);
    } else {
      setVehicle(null);
      setOwner(null);
    }
  }, [linkFromDriver]);

  const handleOwnerChange = useCallback((o) => {
    lastSelectedRef.current = 'owner';
    setOwner(o);
    if (o) {
      const linked = linkFromOwner(o);
      if (linked.vehicle) setVehicle(linked.vehicle);
      if (linked.driver) setDriver(linked.driver);
    } else {
      setVehicle(null);
      setDriver(null);
    }
  }, [linkFromOwner]);

  const handleUnlink = useCallback((kind) => {
    if (kind === 'vehicle') {
      setVehicle(null);
    } else if (kind === 'driver') {
      setDriver(null);
    } else if (kind === 'owner') {
      setOwner(null);
    }
  }, []);

  const handleClearAll = useCallback(() => {
    setVehicle(null);
    setDriver(null);
    setOwner(null);
    lastSelectedRef.current = null;
  }, []);

  // Determine if we have a complete triplet
  const isComplete = Boolean(vehicle && driver);

  // Loading states for individual comboboxes
  const vehicleLoading = loading;
  const driverLoading = loading;
  const ownerLoading = loading;

  const tripletRef = useMemo(() => ({ vehicle, driver, owner }), [vehicle, driver, owner]);

  return (
    <SectionCard
      title={isEditMode ? 'Edit Vehicle Hire' : 'Vehicle Hire Assignment'}
      subtitle="Select the vehicle, driver and transport owner for this trip. Linked partners auto-fill; use Change to pick a different one."
      className={isComplete ? 'border-teal-200/60 bg-teal-50/40' : ''}
    >
      <div className="grid gap-4 md:grid-cols-3">
        {/* ────────────── VEHICLE ────────────── */}
        <FleetCombobox
          id="trip-hire-vehicle"
          kind="vehicle"
          label="Vehicle"
          hint="Plate, name, type or location"
          placeholder="Search vehicle…"
          entries={vehicles}
          value={vehicle}
          onChange={handleVehicleChange}
          onSearch={() => {}}
          disabled={disabled}
          loading={vehicleLoading}
        />

        {/* ────────────── DRIVER ────────────── */}
        <FleetCombobox
          id="trip-hire-driver"
          kind="driver"
          label="Driver"
          hint="Name, code, phone or paired vehicle"
          placeholder="Search driver…"
          entries={drivers}
          value={driver}
          onChange={handleDriverChange}
          onSearch={() => {}}
          disabled={disabled}
          loading={driverLoading}
        />

        {/* ────────────── OWNER ────────────── */}
        <FleetCombobox
          id="trip-hire-owner"
          kind="owner"
          label="Transport Owner"
          hint="Name, company, mobile"
          placeholder="Search owner…"
          entries={owners}
          value={owner}
          onChange={handleOwnerChange}
          onSearch={() => {}}
          disabled={disabled}
          loading={ownerLoading}
        />
      </div>

      {/* ────────────── CHANGE / UNLINK ACTIONS ────────────── */}
      {(vehicle || driver || owner) && (
        <div className="mt-4 pt-4 border-t border-slate-200/60">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[10.5px] font-semibold uppercase tracking-wider text-slate-500">
              Adjustments
            </span>
            {vehicle && (
              <button
                type="button"
                onClick={() => handleUnlink('vehicle')}
                disabled={disabled}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-[11px] font-medium text-slate-700 transition hover:border-red-400 hover:text-red-600 disabled:opacity-50"
              >
                <X className="h-3 w-3" aria-hidden="true" />
                Unlink Vehicle
              </button>
            )}
            {driver && (
              <button
                type="button"
                onClick={() => handleUnlink('driver')}
                disabled={disabled}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-[11px] font-medium text-slate-700 transition hover:border-red-400 hover:text-red-600 disabled:opacity-50"
              >
                <X className="h-3 w-3" aria-hidden="true" />
                Unlink Driver
              </button>
            )}
            {owner && (
              <button
                type="button"
                onClick={() => handleUnlink('owner')}
                disabled={disabled}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-[11px] font-medium text-slate-700 transition hover:border-red-400 hover:text-red-600 disabled:opacity-50"
              >
                <X className="h-3 w-3" aria-hidden="true" />
                Unlink Owner
              </button>
            )}
            {(vehicle || driver || owner) && !isComplete && !disabled && (
              <button
                type="button"
                onClick={handleClearAll}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-[11px] font-medium text-slate-500 transition hover:bg-slate-50"
              >
                <RefreshCw className="h-3 w-3" aria-hidden="true" />
                Clear All
              </button>
            )}
            {isComplete && !disabled && (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-teal-50 px-2.5 py-1.5 text-[11px] font-semibold text-teal-700">
                <Truck className="h-3 w-3" aria-hidden="true" />
                Ready to hire
              </span>
            )}
          </div>
        </div>
      )}

      {/* ────────────── AUTO-LINK INDICATOR ────────────── */}
      {(vehicle || driver) && (
        <div className="mt-3 p-3 rounded-lg bg-slate-50 border border-slate-200/60">
          <p className="flex items-center gap-1.5 text-[10.5px] text-slate-600">
            <Link2 className="h-3.5 w-3.5 text-teal-600" aria-hidden="true" />
            <span>
              Auto-linked from <strong>{KIND_LABELS[lastSelectedRef.current || 'vehicle']}</strong> selection.
              Use <strong>Unlink</strong> to decouple and pick independently.
            </span>
          </p>
        </div>
      )}
    </SectionCard>
  );
}
