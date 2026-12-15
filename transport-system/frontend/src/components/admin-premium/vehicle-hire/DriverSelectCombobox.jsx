/**
 * DriverSelectCombobox — picks a REAL available driver for the selected
 * vehicle. When a vehicle is chosen, only its paired driver and drivers in
 * the "No Vehicle" pool are offered (mirrors the backend assignable-fleet
 * annotation), so any available driver can be paired in one hire action.
 */

import { UserRound } from 'lucide-react';

export default function DriverSelectCombobox({ drivers = [], selectedVehicle, value, onSelect }) {
  const scoped = selectedVehicle
    ? drivers.filter((d) => d.pairedVehicleId === selectedVehicle.vehicleId || d.inNoVehiclePool)
    : drivers;

  return (
    <div>
      <label
        htmlFor="hire-driver-select"
        className="text-[10.5px] font-bold uppercase tracking-[0.12em] text-slate-500"
      >
        Driver
      </label>
      <div className="relative mt-1.5">
        <UserRound
          className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
          aria-hidden="true"
        />
        <select
          id="hire-driver-select"
          value={value?.driverId ?? ''}
          onChange={(event) => {
            const driver = scoped.find((d) => String(d.driverId) === event.target.value) || null;
            onSelect(driver);
          }}
          className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-8 pr-3 text-sm text-[#061F40] outline-none focus:border-amber-400 focus:ring-2 focus:ring-amber-100"
        >
          <option value="">Select a driver…</option>
          {scoped.map((driver) => (
            <option key={driver.driverId} value={driver.driverId}>
              {driver.driverName}
              {driver.pairedVehicleNumber
                ? ` · paired ${driver.pairedVehicleNumber}`
                : ' · No Vehicle pool'}
            </option>
          ))}
        </select>
      </div>
      {selectedVehicle && scoped.length === 0 ? (
        <p className="mt-1 text-[10.5px] text-red-600">
          No available driver is paired with this vehicle or waiting in the No Vehicle pool.
        </p>
      ) : selectedVehicle && value ? (
        <p className="mt-1 text-[10.5px] text-slate-400">
          {value.inNoVehiclePool
            ? 'From the No Vehicle pool — will be paired with the selected truck on hire.'
            : `Currently paired with ${value.pairedVehicleNumber || 'this vehicle'}.`}
        </p>
      ) : null}
    </div>
  );
}
