import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  CalendarDays,
  MapPin,
  RefreshCw,
  Search,
  Truck,
  User,
  X,
} from 'lucide-react';
import { vehicleHireAPI } from '../../../services/vehicleHireAPI';
import { buildVehicleHirePath } from '../enquiries/hireHandoff';
import {
  formatDate,
  formatMobile,
  formatPlate,
  getErrorMessage,
  useDebouncedValue,
} from './fleetUtils';

/**
 * Pick a live, hire-ready trip to open the Vehicle Hire workspace with the
 * fleet entity preselected:
 *
 *   /admin/trips/:tripId/vehicle-hire?vehicleId=...&driverId=...
 *
 * Only real trips returned by the Vehicle Hire API are listed. There are no
 * placeholder rows and no client-invented eligibility.
 */
export default function TripPickerForHireModal({
  isOpen,
  onClose,
  vehicleId = null,
  driverId = null,
  vehicleLabel = '',
  driverLabel = '',
}) {
  const navigate = useNavigate();
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebouncedValue(search, 300);
  const [rows, setRows] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, totalPages: 1, total: 0 });
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const requestRef = useRef(0);

  const fetchTrips = useCallback(async (targetPage = 1, term = '') => {
    const reqId = ++requestRef.current;
    setLoading(true);
    setError('');
    try {
      const response = await vehicleHireAPI.listTrips({
        view: 'waiting',
        search: term || undefined,
        page: targetPage,
        limit: 15,
      });
      if (reqId !== requestRef.current) return;
      const payload = response?.data || {};
      if (!payload.success) throw new Error(payload.message || 'Could not load trips');
      setRows(Array.isArray(payload.data) ? payload.data : []);
      setPagination({
        page: payload.pagination?.page || targetPage,
        totalPages: payload.pagination?.totalPages || payload.pagination?.pages || 1,
        total: payload.pagination?.total ?? (Array.isArray(payload.data) ? payload.data.length : 0),
      });
    } catch (err) {
      if (reqId !== requestRef.current) return;
      setRows([]);
      setError(getErrorMessage(err, 'Could not load hire-ready trips'));
    } finally {
      if (reqId === requestRef.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (isOpen) return;
    setSearch('');
    setPage(1);
    setError('');
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    setPage(1);
    fetchTrips(1, debouncedSearch);
  }, [isOpen, debouncedSearch, fetchTrips]);

  useEffect(() => {
    if (!isOpen) return undefined;
    const onKey = (event) => {
      if (event.key === 'Escape') onClose?.();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const goToPage = (next) => {
    const safe = Math.min(Math.max(1, next), Math.max(1, pagination.totalPages || 1));
    setPage(safe);
    fetchTrips(safe, debouncedSearch);
  };

  const openTrip = (trip) => {
    if (!trip) return;
    if (trip.can_hire === false) return;
    const target = buildVehicleHirePath(trip.trip_id, {
      vehicleId: vehicleId || undefined,
      driverId: driverId || undefined,
    });
    if (!target) return;
    onClose?.();
    navigate(target);
  };

  const hasPreset = Boolean(vehicleId || driverId);

  return (
    <div className="fixed inset-0 z-[90] flex items-end justify-center p-0 sm:items-center sm:p-4" role="presentation">
      <button
        type="button"
        className="absolute inset-0 h-full w-full cursor-default bg-[#0B1E3B]/55 backdrop-blur-[2px]"
        onClick={onClose}
        aria-label="Close trip picker"
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="trip-picker-title"
        className="relative flex max-h-[92vh] w-full flex-col overflow-hidden rounded-t-2xl border border-[#E2E8F0] bg-white shadow-[0_30px_80px_-20px_rgba(11,30,59,0.5)] sm:max-h-[86vh] sm:max-w-2xl sm:rounded-2xl"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-[#E2E8F0] bg-white px-4 py-4 sm:px-5">
          <div className="min-w-0">
            <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#2563EB]">Vehicle Hire</p>
            <h2 id="trip-picker-title" className="mt-0.5 text-[17px] font-bold tracking-[-0.01em] text-[#0F172A]">
              Select Active Trip Waiting for Vehicle Hire
            </h2>
            <p className="mt-1 text-[12px] text-[#64748B]">
              The selected vehicle and driver will be pre-filled in the hire form.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[#64748B] transition-colors hover:bg-slate-100 hover:text-[#0F172A]"
            aria-label="Close"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {hasPreset ? (
          <div className="flex flex-wrap items-center gap-2 border-b border-[#F1F5F9] bg-[#F8FAFC] px-4 py-2.5 sm:px-5">
            {vehicleId ? (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-[#BFDBFE] bg-[#EFF6FF] px-2.5 py-1 text-[11px] font-semibold text-[#1D4ED8]">
                <Truck className="h-3 w-3" />
                {vehicleLabel ? formatPlate(vehicleLabel) : `Vehicle #${vehicleId}`}
              </span>
            ) : null}
            {driverId ? (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-[#A7F3D0] bg-[#ECFDF5] px-2.5 py-1 text-[11px] font-semibold text-[#047857]">
                <User className="h-3 w-3" />
                {driverLabel || `Driver #${driverId}`}
              </span>
            ) : null}
          </div>
        ) : null}

        {/* Search */}
        <div className="border-b border-[#F1F5F9] px-4 py-3 sm:px-5">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#94A3B8]" />
            <input
              type="text"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search trip no., booking, customer, route or vehicle"
              className="w-full rounded-xl border border-[#CBD5E1] bg-white py-2.5 pl-9 pr-3 text-[13px] text-[#0F172A] placeholder:text-[#94A3B8] focus:border-[#2563EB] focus:outline-none focus:ring-4 focus:ring-[#2563EB]/10"
              autoFocus
            />
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-4 py-3 sm:px-5">
          {error ? (
            <div className="flex flex-col items-center gap-3 rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-4 py-5 text-center">
              <AlertTriangle className="h-5 w-5 text-[#B91C1C]" />
              <p className="text-[12.5px] font-medium text-[#B91C1C]">{error}</p>
              <button
                type="button"
                onClick={() => fetchTrips(page, debouncedSearch)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#FCA5A5] bg-white px-3 py-1.5 text-[12px] font-semibold text-[#B91C1C] hover:bg-[#FEF2F2]"
              >
                <RefreshCw className="h-3.5 w-3.5" /> Retry
              </button>
            </div>
          ) : loading ? (
            <div className="space-y-2.5">
              {[0, 1, 2, 3].map((i) => (
                <div key={i} className="rounded-xl border border-[#E2E8F0] p-4">
                  <div className="h-4 w-40 animate-pulse rounded bg-slate-100" />
                  <div className="mt-2 h-3 w-3/4 animate-pulse rounded bg-slate-100" />
                  <div className="mt-2 h-3 w-1/2 animate-pulse rounded bg-slate-100" />
                </div>
              ))}
            </div>
          ) : rows.length === 0 ? (
            <div className="flex flex-col items-center justify-center px-4 py-12 text-center">
              <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#EFF6FF] text-[#2563EB]">
                <Truck className="h-6 w-6" />
              </span>
              <p className="mt-3 text-[14px] font-semibold text-[#0F172A]">No hire-ready trips found</p>
              <p className="mt-1 max-w-sm text-[12px] text-[#64748B]">
                {debouncedSearch
                  ? 'Try a different search term.'
                  : 'Trips appear here once an order is confirmed and ready for vehicle assignment.'}
              </p>
            </div>
          ) : (
            <ul className="space-y-2.5">
              {rows.map((trip) => {
                const disabled = trip.can_hire === false;
                const routePickup = trip.route?.pickup || trip.pickup_city || '—';
                const routeDrop = trip.route?.drop || trip.drop_city || '—';
                const equipped = trip.vehicle?.vehicle_number || trip.driver?.driver_name;
                return (
                  <li key={trip.trip_id}>
                    <button
                      type="button"
                      disabled={disabled}
                      onClick={() => openTrip(trip)}
                      className={`group flex w-full flex-col gap-2 rounded-xl border px-4 py-3 text-left transition-all sm:flex-row sm:items-center sm:justify-between ${
                        disabled
                          ? 'cursor-not-allowed border-[#E2E8F0] bg-[#F8FAFC] opacity-70'
                          : 'border-[#E2E8F0] bg-white hover:border-[#93C5FD] hover:bg-[#F8FBFF] hover:shadow-[0_8px_20px_-14px_rgba(37,99,235,0.45)]'
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-[13px] font-bold text-[#0F172A]">
                            {trip.trip_number || `Trip #${trip.trip_id}`}
                          </span>
                          {trip.booking_number ? (
                            <span className="rounded-md border border-[#E2E8F0] bg-[#F8FAFC] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[#475569]">
                              {trip.booking_number}
                            </span>
                          ) : null}
                          <span
                            className={`rounded-full border px-2 py-0.5 text-[9.5px] font-bold uppercase tracking-wide ${
                              trip.hire_status === 'VEHICLE_ASSIGNED'
                                ? 'border-[#BFDBFE] bg-[#EFF6FF] text-[#1D4ED8]'
                                : 'border-[#FDE68A] bg-[#FEF3C7] text-[#92400E]'
                            }`}
                          >
                            {trip.hire_status === 'VEHICLE_ASSIGNED' ? 'Vehicle assigned' : 'Waiting for vehicle'}
                          </span>
                        </div>
                        <p className="mt-1.5 truncate text-[12.5px] font-medium text-[#334155]">
                          {trip.customer || '—'}
                        </p>
                        <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11.5px] text-[#64748B]">
                          <span className="inline-flex items-center gap-1">
                            <MapPin className="h-3 w-3 shrink-0 text-[#94A3B8]" />
                            <span className="truncate">{routePickup} → {routeDrop}</span>
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <CalendarDays className="h-3 w-3 shrink-0 text-[#94A3B8]" />
                            {formatDate(trip.trip_date)}
                          </span>
                          {equipped ? (
                            <span className="truncate text-[#475569]">
                              {trip.vehicle?.vehicle_number || ''}{trip.vehicle?.vehicle_number && trip.driver?.driver_name ? ' · ' : ''}{trip.driver?.driver_name || ''}
                              {trip.driver?.mobile ? ` (${formatMobile(trip.driver.mobile)})` : ''}
                            </span>
                          ) : null}
                        </p>
                      </div>
                      <span
                        className={`inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-[12px] font-bold ${
                          disabled
                            ? 'bg-slate-100 text-slate-400'
                            : 'bg-[#0B1E3B] text-white transition-colors group-hover:bg-[#14325B]'
                        }`}
                      >
                        {disabled ? 'Not available' : 'Hire'}
                        {!disabled ? <ArrowRight className="h-3.5 w-3.5" /> : null}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        {/* Footer / pagination */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#E2E8F0] bg-[#F8FAFC] px-4 py-3 sm:px-5">
          <p className="text-[11.5px] tabular-nums text-[#64748B]">
            {pagination.total.toLocaleString('en-IN')} hire-ready trip{pagination.total === 1 ? '' : 's'}
          </p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={page <= 1 || loading}
              onClick={() => goToPage(page - 1)}
              className="rounded-lg border border-[#CBD5E1] bg-white px-2.5 py-1.5 text-[11.5px] font-semibold text-[#334155] disabled:opacity-40"
            >
              Previous
            </button>
            <span className="text-[11.5px] tabular-nums text-[#64748B]">
              Page {pagination.page || page} of {Math.max(1, pagination.totalPages || 1)}
            </span>
            <button
              type="button"
              disabled={page >= (pagination.totalPages || 1) || loading}
              onClick={() => goToPage(page + 1)}
              className="rounded-lg border border-[#CBD5E1] bg-white px-2.5 py-1.5 text-[11.5px] font-semibold text-[#334155] disabled:opacity-40"
            >
              Next
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export { TripPickerForHireModal };
