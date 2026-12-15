import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { adminAPI } from '../../../services/api';

export default function VehicleAssignDriverModal({ isOpen, onClose, onSuccess, vehicle }) {
  const [drivers, setDrivers] = useState([]);
  const [filteredDrivers, setFilteredDrivers] = useState([]);
  const [selectedDriverId, setSelectedDriverId] = useState(null);
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [ownerFilter, setOwnerFilter] = useState('');
  const [availabilityFilter, setAvailabilityFilter] = useState('available');
  const [sortField, setSortField] = useState('driver_name');
  const [sortDirection, setSortDirection] = useState('asc');
  const [activeTab, setActiveTab] = useState('eligible'); // 'eligible' | 'all'

  // Track if selected driver is already assigned to this vehicle
  const [selectedDriverAlreadyAssigned, setSelectedDriverAlreadyAssigned] = useState(false);

  // Validate vehicle prop early
  const vehicleId = vehicle?.vehicle_id;
  const vehicleNumber = vehicle?.vehicle_number || 'Unknown Vehicle';
  const vehicleType = vehicle?.vehicle_type || '—';
  const vehicleName = vehicle?.vehicle_name || '';
  const ownerName = vehicle?.owner_name || '—';
  const ownerId = vehicle?.owner_id;
  const vehicleAvailability = vehicle?.is_available ? 'Available' : 'Not Available';
  const vehicleStatus = vehicle?.operational_status || vehicle?.current_status || 'unknown';
  const vehicleHasOwner = !!ownerId;

  // Debounced search
  const [debouncedSearch, setDebouncedSearch] = useState('');
  useEffect(() => {
    const handler = setTimeout(() => setDebouncedSearch(search), 300);
    return () => clearTimeout(handler);
  }, [search]);

  useEffect(() => {
    if (isOpen) {
      if (!vehicleId) {
        setError('Vehicle information is incomplete. Please try again.');
        return;
      }
      setSelectedDriverId(null);
      setSelectedDriverAlreadyAssigned(false);
      fetchDrivers();
    }
  }, [isOpen, vehicleId]);

  const fetchDrivers = useCallback(async () => {
    if (!vehicleId) return;

    setLoading(true);
    setError('');
    try {
      const response = await adminAPI.getEligibleDriversForVehicle(vehicleId);
      if (response.data?.success) {
        setDrivers(response.data.data || []);
      } else {
        setError(response.data?.message || 'Failed to load eligible drivers');
        setDrivers([]);
      }
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to load eligible drivers');
      setDrivers([]);
    } finally {
      setLoading(false);
    }
  }, [vehicleId]);

  // Filter and sort drivers
  useEffect(() => {
    let result = [...drivers];

    // Search filter
    if (debouncedSearch) {
      const term = debouncedSearch.toLowerCase();
      result = result.filter(d =>
        (d.driver_name?.toLowerCase().includes(term)) ||
        (d.driver_code?.toLowerCase().includes(term)) ||
        (d.mobile?.includes(term)) ||
        (d.license_number?.toLowerCase().includes(term)) ||
        (d.transportOwner?.owner_name?.toLowerCase().includes(term))
      );
    }

    // Owner filter
    if (ownerFilter && ownerFilter !== 'all') {
      result = result.filter(d => String(d.transport_owner_id) === String(ownerFilter));
    }

    // Availability filter
    if (availabilityFilter === 'available') {
      result = result.filter(d => d.is_available && d.status === 'available');
    } else if (availabilityFilter === 'assigned') {
      result = result.filter(d => d.current_vehicle_id);
    }

    // Sort
    result.sort((a, b) => {
      let aVal = a[sortField];
      let bVal = b[sortField];

      if (sortField === 'owner_name') {
        aVal = a.transportOwner?.owner_name || '';
        bVal = b.transportOwner?.owner_name || '';
      }

      if (aVal == null) aVal = '';
      if (bVal == null) bVal = '';

      const cmp = String(aVal).localeCompare(String(bVal));
      return sortDirection === 'asc' ? cmp : -cmp;
    });

    setFilteredDrivers(result);
  }, [drivers, debouncedSearch, ownerFilter, availabilityFilter, sortField, sortDirection]);

  // Get unique owners for filter dropdown
  const ownerOptions = useMemo(() => {
    const owners = new Map();
    drivers.forEach(d => {
      if (d.transportOwner) {
        owners.set(d.transportOwner.owner_id, d.transportOwner.owner_name);
      }
    });
    return Array.from(owners.entries()).map(([id, name]) => ({ id, name }));
  }, [drivers]);

  const handleSort = (field) => {
    if (sortField === field) {
      setSortDirection(prev => prev === 'asc' ? 'desc' : 'asc');
    } else {
      setSortField(field);
      setSortDirection('asc');
    }
  };

  const handleAssign = useCallback(async () => {
    if (!selectedDriverId) {
      setError('Please select a driver');
      return;
    }
    if (!vehicleId) {
      setError('Vehicle information is incomplete. Please close and try again.');
      return;
    }

    setSubmitting(true);
    setError('');

    try {
      const response = await adminAPI.assignDriverToVehicle(vehicleId, selectedDriverId);
      if (response.data?.success) {
        onSuccess?.();
        handleClose();
      } else {
        setError(response.data?.message || 'Failed to assign driver');
      }
    } catch (err) {
      setError(err.response?.data?.message || err.message || 'Server error');
    } finally {
      setSubmitting(false);
    }
  }, [selectedDriverId, vehicleId, onSuccess]);

  const handleClose = useCallback(() => {
    setSelectedDriverId(null);
    setSelectedDriverAlreadyAssigned(false);
    setSearch('');
    setDebouncedSearch('');
    setError('');
    onClose();
  }, [onClose]);

  if (!isOpen) return null;

  // Render error state if vehicle data is missing
  if (!vehicleId) {
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
        <div className="absolute inset-0 bg-black/40" onClick={handleClose} />
        <div className="relative w-full max-w-lg bg-white dark:bg-gray-900 rounded-2xl shadow-2xl border border-border/60 overflow-hidden" role="dialog" aria-modal="true" aria-label="Assign Driver">
          <div className="p-5 border-b border-border/60">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-lg font-bold">Assign Driver</h3>
                <p className="text-sm text-muted mt-0.5">Unable to load vehicle details</p>
              </div>
              <button onClick={handleClose} className="h-8 w-8 rounded-lg border border-border/60 flex items-center justify-center hover:bg-hover/60 transition" aria-label="Close">
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>
          </div>
          <div className="p-5 space-y-4">
            <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/20 text-sm text-red-600 dark:text-red-400">
              Vehicle information is incomplete. Please close this modal and try again.
            </div>
          </div>
          <div className="p-5 border-t border-border/60">
            <button onClick={handleClose} className="w-full px-4 py-2.5 rounded-xl bg-amber-500 text-white text-sm font-semibold hover:bg-amber-600 transition">
              Close
            </button>
          </div>
        </div>
      </div>
    );
  }

  const selectedDriver = drivers.find(d => d.driver_id === selectedDriverId);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/40" onClick={handleClose} />
      <div className="relative w-full max-w-3xl bg-white dark:bg-gray-900 rounded-2xl shadow-2xl border border-border/60 overflow-hidden" role="dialog" aria-modal="true" aria-label="Assign Driver">
        {/* Header */}
        <div className="p-5 border-b border-border/60">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-lg font-bold">Assign Driver</h3>
              <div className="flex flex-wrap items-center gap-2 mt-1 text-sm text-muted">
                <span className="font-mono text-amber-600 dark:text-amber-400">{vehicleNumber}</span>
                {vehicleName && <span>· {vehicleName}</span>}
                <span>· {vehicleType.replace(/_/g, ' ')}</span>
                <span>· Status: </span>
                <span className="font-medium capitalize">{vehicleStatus.replace(/_/g, ' ')}</span>
                <span>· Owner: {ownerName}</span>
              </div>
              {!vehicleHasOwner && (
                <div className="mt-2 flex items-center gap-1.5 text-xs text-amber-600 dark:text-amber-400 bg-amber-500/10 px-2.5 py-1 rounded-lg border border-amber-500/20">
                  <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
                  </svg>
                  <span>This vehicle has no transport owner. Assigning a driver will link them to the driver's owner.</span>
                </div>
              )}
            </div>
            <button onClick={handleClose} className="h-8 w-8 rounded-lg border border-border/60 flex items-center justify-center hover:bg-hover/60 transition" aria-label="Close">
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          </div>
        </div>

        {/* Search & Filters */}
        <div className="p-5 border-b border-border/60 space-y-3">
          {/* Search */}
          <div className="relative">
            <div className="absolute inset-y-0 left-3 flex items-center pointer-events-none">
              <svg className="w-4 h-4 text-muted" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
              </svg>
            </div>
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search driver name, code, mobile, license..."
              className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-border/60 bg-card/40 text-sm font-medium placeholder:text-muted focus:outline-none focus:ring-2 focus:ring-amber-500/30 focus:border-amber-500/50 transition-all"
              aria-label="Search drivers"
            />
          </div>

          {/* Filters */}
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={ownerFilter}
              onChange={(e) => setOwnerFilter(e.target.value)}
              className="px-3 py-2 rounded-xl border border-border/60 bg-card/40 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-amber-500/30 transition-all"
            >
              <option value="all">All Owners</option>
              {ownerOptions.map(opt => (
                <option key={opt.id} value={opt.id}>{opt.name}</option>
              ))}
            </select>

            <select
              value={availabilityFilter}
              onChange={(e) => setAvailabilityFilter(e.target.value)}
              className="px-3 py-2 rounded-xl border border-border/60 bg-card/40 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-amber-500/30 transition-all"
            >
              <option value="all">All Drivers</option>
              <option value="available">Available Only</option>
              <option value="assigned">Already Assigned</option>
            </select>
          </div>
        </div>

        {/* Driver List */}
        <div className="p-5 space-y-4 max-h-[60vh] overflow-y-auto">
          {error && (
            <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/20 text-sm text-red-600 dark:text-red-400">{error}</div>
          )}

          {loading ? (
            <div className="space-y-3">
              {[1, 2, 3].map(i => (
                <div key={i} className="animate-pulse h-24 rounded-2xl bg-gray-100 dark:bg-gray-800/50" />
              ))}
            </div>
          ) : filteredDrivers.length === 0 ? (
            <div className="text-center py-12">
              <div className="w-16 h-16 rounded-2xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center mx-auto mb-4">
                <svg className="w-8 h-8 text-slate-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0z" />
                </svg>
              </div>
              <p className="text-sm font-semibold text-text">No Drivers Found</p>
              <p className="text-xs text-muted mt-1">
                {debouncedSearch || ownerFilter !== '' || availabilityFilter !== 'all'
                  ? 'Try adjusting your search or filters.'
                  : 'No eligible drivers are available for this vehicle. This may be because all drivers have active trips, are already assigned, or belong to a different transport owner.'}
              </p>
              <p className="text-xs text-muted mt-0.5">
                {vehicleHasOwner && 'Drivers must belong to the same transport owner as this vehicle.'}
                {!vehicleHasOwner && 'This vehicle has no transport owner; drivers from any owner may be assigned.'}
              </p>
              <button onClick={fetchDrivers} disabled={loading} className="mt-4 text-xs text-violet-600 dark:text-violet-400 hover:underline flex items-center justify-center gap-1 mx-auto">
                <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
                </svg>
                Retry
              </button>
            </div>
          ) : (
            <div className="space-y-2">
              {/* Table Header */}
              <div className="grid grid-cols-[1fr_1fr_1fr_80px_60px] gap-3 px-2 py-2 text-[11px] font-semibold text-muted uppercase tracking-wider border-b border-border/60 hidden sm:grid">
                <div onClick={() => handleSort('driver_name')} className="cursor-pointer select-none flex items-center gap-1 hover:text-text">
                  Driver
                  {sortField === 'driver_name' && (sortDirection === 'asc' ? '↑' : '↓')}
                </div>
                <div onClick={() => handleSort('owner_name')} className="cursor-pointer select-none flex items-center gap-1 hover:text-text">
                  Owner
                  {sortField === 'owner_name' && (sortDirection === 'asc' ? '↑' : '↓')}
                </div>
                <div onClick={() => handleSort('mobile')} className="cursor-pointer select-none flex items-center gap-1 hover:text-text">
                  Mobile
                  {sortField === 'mobile' && (sortDirection === 'asc' ? '↑' : '↓')}
                </div>
                <div>Current Vehicle</div>
                <div className="text-center">Select</div>
              </div>

              {filteredDrivers.map(driver => {
                const currentVehicle = driver.currentVehicle;
                const isAlreadyAssignedToThis = currentVehicle && currentVehicle.vehicle_id === vehicleId;
                const isAssignedToOther = currentVehicle && currentVehicle.vehicle_id !== vehicleId;
                const owner = driver.transportOwner;

                return (
                  <button
                    key={driver.driver_id}
                    onClick={() => {
                      setSelectedDriverId(isAssignedToOther ? null : driver.driver_id);
                      setSelectedDriverAlreadyAssigned(isAlreadyAssignedToThis);
                    }}
                    disabled={isAssignedToOther}
                    className={`w-full text-left p-3 rounded-2xl border-2 transition ${
                      selectedDriverId === driver.driver_id
                        ? 'border-violet-500 bg-violet-500/5'
                        : isAssignedToOther
                        ? 'border-border/30 bg-slate-50 dark:bg-gray-800/50 opacity-60 cursor-not-allowed'
                        : 'border-border/60 hover:border-violet-500/40'
                    }`}
                  >
                    <div className="grid grid-cols-[1fr_1fr_1fr_80px_60px] gap-3 items-center">
                      {/* Driver Info */}
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <div className="h-8 w-8 rounded-full bg-gradient-to-br from-amber-500 to-orange-600 flex items-center justify-center text-white font-bold text-xs shrink-0">
                            {driver.driver_name?.split(' ').map(n => n[0]).join('').toUpperCase().slice(0, 2) || 'DR'}
                          </div>
                          <div className="min-w-0">
                            <div className="font-semibold text-sm truncate">
                              {driver.driver_name} <span className="font-mono text-[10px] text-amber-600 dark:text-amber-400 font-normal">({driver.driver_code})</span>
                            </div>
                            <div className="text-[10px] text-muted">{driver.mobile}</div>
                          </div>
                        </div>
                        {driver.license_number && (
                          <div className="text-[10px] text-muted mt-0.5 font-mono">License: {driver.license_number}</div>
                        )}
                      </div>

                      {/* Owner */}
                      <div className="hidden sm:block">
                        {owner ? (
                          <div>
                            <div className="text-sm font-medium">{owner.owner_name}</div>
                            {owner.company_name && <div className="text-[10px] text-muted">{owner.company_name}</div>}
                          </div>
                        ) : (
                          <span className="text-sm text-red-500 dark:text-red-400">No Owner</span>
                        )}
                      </div>

                      {/* Mobile */}
                      <div className="hidden sm:block text-sm text-muted">{driver.mobile}</div>

                      {/* Current Vehicle */}
                      <div className="text-center">
                        {currentVehicle ? (
                          <span className={`text-xs font-mono px-2 py-0.5 rounded ${
                            isAlreadyAssignedToThis ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20' :
                            'bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20'
                          }`}>
                            {currentVehicle.vehicle_number}
                            {isAlreadyAssignedToThis ? ' (current)' : ''}
                          </span>
                        ) : (
                          <span className="text-xs text-muted">No vehicle</span>
                        )}
                      </div>

                      {/* Select Radio */}
                      <div className="flex items-center justify-center">
                        <div className={`w-5 h-5 rounded-full border-2 flex items-center justify-center ${
                          selectedDriverId === driver.driver_id ? 'border-violet-500 bg-violet-500' : 'border-border'
                        }`}>
                          {selectedDriverId === driver.driver_id && (
                            <svg className="w-3 h-3 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M5 13l4 4L19 7" />
                            </svg>
                          )}
                          {isAssignedToOther && !selectedDriverId === driver.driver_id && (
                            <svg className="w-3 h-3 text-slate-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14" />
                            </svg>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Mobile Card View */}
                    <div className="sm:hidden grid grid-cols-2 gap-2 mt-2 pt-2 border-t border-border/40 text-xs">
                      <div><span className="text-muted">Owner:</span> {owner?.owner_name || '—'}</div>
                      <div><span className="text-muted">Current Vehicle:</span> {currentVehicle?.vehicle_number || 'None'}</div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="p-5 border-t border-border/60">
          <div className="flex gap-3">
            <button
              onClick={handleClose}
              className="flex-1 px-4 py-2.5 rounded-xl border border-border/60 text-sm font-semibold hover:bg-hover/60 transition"
            >
              Cancel
            </button>
            <button
              onClick={handleAssign}
              disabled={!selectedDriverId || submitting || loading}
              className="flex-1 px-4 py-2.5 rounded-xl bg-violet-500 text-white text-sm font-semibold hover:bg-violet-600 transition disabled:opacity-50 flex items-center justify-center gap-2"
            >
              {submitting ? (
                <>
                  <svg className="animate-spin h-4 w-4" viewBox="0 0 24 24">
                    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth={4} fill="none" />
                    <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
                  </svg>
                  Assigning...
                </>
              ) : (
                selectedDriverAlreadyAssigned ? 'Re-assign Driver' : 'Assign Driver'
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}