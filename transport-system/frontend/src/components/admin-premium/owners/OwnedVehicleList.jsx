import React from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  ShieldAlert,
  UserPlus,
} from 'lucide-react';

import DocumentDots from '../fleet/DocumentDots';
import {
  daysUntil,
  formatMobile,
  getInitials,
  vehicleDocumentMatrix,
  vehicleSizeLabel,
  vehicleTypeLabel,
} from '../fleet/fleetUtils';
import {
  activeTripOf,
  blockerTooltip,
  formatPlate,
  isHireReady,
  isOnTripVehicle,
  tripPathOf,
  vehicleReadinessMeta,
  vehicleStateOf,
} from './ownerConsoleUtils';
import OwnerPlateBadge from './OwnerPlateBadge';

const COLUMN_HEADERS = [
  'VEHICLE & SIZE',
  'ASSIGNED DRIVER',
  'DOCUMENTS (RC · INS · FIT · PMT · PUC)',
  'READINESS',
  'HIRE GATE',
];

function driverOf(vehicle) {
  return vehicle?.assignedDriver
    || vehicle?.assigned_driver
    || vehicle?.reconciled_driver
    || vehicle?.readiness?.reconciled_driver
    || vehicle?.driver
    || null;
}

function ReadinessPill({ meta, children }) {
  return (
    <span
      className="inline-flex max-w-full shrink-0 items-center gap-1.5 rounded-full border px-2 py-1 text-[10.5px] font-bold leading-none"
      style={{ backgroundColor: meta.bg, borderColor: meta.border, color: meta.text }}
      title={meta.label}
    >
      <span className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ backgroundColor: meta.dot }} aria-hidden="true" />
      <span className="truncate">{children}</span>
    </span>
  );
}

function expiredDocCaption(vehicle, docs) {
  const expired = docs.filter((doc) => String(doc?.status || '').toLowerCase() === 'expired');
  const dayValues = expired
    .map((doc) => {
      const raw = doc?.days_remaining;
      const days = raw != null ? Number(raw) : daysUntil(doc?.expiry_date);
      return Number.isFinite(days) ? days : null;
    })
    .filter((days) => days !== null);
  if (dayValues.length) {
    const overdue = Math.abs(Math.round(Math.min(...dayValues)));
    return `Expired ${overdue}d`;
  }
  return 'Doc Expired';
}

function DriverCell({ vehicle, owner, onPair, onPairSelf }) {
  const driver = driverOf(vehicle);
  const driverName = driver?.driver_name || driver?.name || '';
  const hasDriver = Boolean(driver && (driverName || driver.driver_code || driver.driver_id));
  const driverMissingOnTrip = Boolean(vehicle?.driverMissingOnTrip || vehicle?.driver_missing_on_trip);
  const isSelf = Boolean(
    driver?.isSelfDriver
    || driver?.is_self_driver
    || (owner?.isDriverOwner && owner?.driverProfile?.driver_id != null
      && Number(driver?.driver_id) === Number(owner.driverProfile.driver_id))
  );

  if (driverMissingOnTrip) {
    return (
      <button
        type="button"
        onClick={() => onPair?.(vehicle, owner)}
        title="This vehicle is on an active trip without a paired driver. Attach a driver to fix the trip record."
        className="inline-flex max-w-full items-center gap-1 rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-2 py-1 text-left text-[10.5px] font-bold leading-snug text-[#B91C1C] transition-colors hover:bg-[#FEE2E2]"
      >
        <AlertTriangle className="h-3 w-3 shrink-0" /> + Attach Driver (Fix Trip)
      </button>
    );
  }

  if (hasDriver) {
    const mobile = driver?.mobile || (isSelf ? owner?.mobile : '');
    return (
      <div className="flex min-w-0 max-w-[210px] items-start gap-2">
        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#0B1E3B] to-[#1E3A5F] text-[9.5px] font-bold text-white">
          {getInitials(driverName || 'Driver')}
        </span>
        <div className="min-w-0">
          <div className="flex min-w-0 flex-wrap items-center gap-1">
            <span className="truncate text-[12px] font-bold leading-tight text-[#0F172A]" title={driverName || 'Driver'}>
              {driverName || 'Driver'}
            </span>
            {isSelf ? (
              <span className="inline-flex shrink-0 items-center rounded-full border border-[#C7D2FE] bg-[#EEF2FF] px-1.5 py-0.5 text-[9px] font-bold leading-none text-[#4338CA]">
                Owner (Self)
              </span>
            ) : null}
          </div>
          <p className="mt-0.5 truncate text-[10.5px] tabular-nums text-[#64748B]">
            {mobile ? formatMobile(mobile) : 'Missing mobile'}
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-w-0 flex-wrap items-center gap-1.5">
      <button
        type="button"
        onClick={() => onPair?.(vehicle, owner)}
        title="Assign a same-owner driver before hiring"
        className="inline-flex items-center gap-1 rounded-lg border border-[#FDE68A] bg-[#FEF3C7] px-2 py-1 text-[10.5px] font-bold leading-none text-[#92400E] transition-colors hover:bg-[#FDE68A]"
      >
        <UserPlus className="h-3 w-3" /> + Assign Driver
      </button>
      {owner?.isDriverOwner ? (
        <button
          type="button"
          onClick={() => (onPairSelf || onPair)?.(vehicle, owner)}
          title="Pair this driver-owner's own driver profile with the vehicle"
          className="inline-flex items-center gap-1 rounded-lg border border-[#C7D2FE] bg-[#EEF2FF] px-2 py-1 text-[10.5px] font-bold leading-none text-[#4338CA] transition-colors hover:bg-[#E0E7FF]"
        >
          Pair Self
        </button>
      ) : null}
    </div>
  );
}

function ReadinessCell({ vehicle, docs }) {
  const state = vehicleStateOf(vehicle);
  const meta = vehicleReadinessMeta(vehicle);
  const trip = activeTripOf(vehicle);
  const driverMissingOnTrip = Boolean(vehicle?.driverMissingOnTrip || vehicle?.driver_missing_on_trip);

  if (state === 'ON_TRIP') {
    const tripRef = trip?.trip_number || (trip?.trip_id != null ? `#${trip.trip_id}` : '');
    return (
      <div className="min-w-0">
        <ReadinessPill meta={{ ...meta, label: 'On Trip' }}>
          On Trip{tripRef ? ` · ${tripRef}` : ''}
        </ReadinessPill>
        {driverMissingOnTrip ? (
          <p className="mt-1 text-[9.5px] font-bold leading-tight text-[#DC2626]">
            Legacy: Driver Missing
          </p>
        ) : null}
      </div>
    );
  }

  if (state === 'READY_TO_HIRE') {
    return <ReadinessPill meta={meta}>Ready to Hire</ReadinessPill>;
  }

  if (state === 'NEEDS_DRIVER') {
    return <ReadinessPill meta={meta}>Needs Driver</ReadinessPill>;
  }

  if (state === 'DOC_ALERT') {
    return <ReadinessPill meta={meta}>{expiredDocCaption(vehicle, docs)}</ReadinessPill>;
  }

  return <ReadinessPill meta={meta}>Inactive</ReadinessPill>;
}

function HireGateCell({ vehicle, owner, onHire }) {
  const state = vehicleStateOf(vehicle);
  const trip = activeTripOf(vehicle);
  const tripPath = trip ? tripPathOf(trip) : null;
  const hireReady = isHireReady(vehicle);
  const blocker = blockerTooltip(vehicle);
  const isOnTrip = isOnTripVehicle(vehicle);

  if (isOnTrip) {
    if (tripPath) {
      return (
        <Link
          to={tripPath}
          title={`View trip ${trip?.trip_number || `#${trip?.trip_id ?? ''}`}`}
          className="inline-flex h-8 items-center gap-1 whitespace-nowrap rounded-lg border border-[#BFDBFE] bg-[#EFF6FF] px-2.5 text-[11.5px] font-semibold text-[#1D4ED8] transition-colors hover:bg-[#DBEAFE]"
        >
          View Trip <ArrowRight className="h-3 w-3" />
        </Link>
      );
    }
    return (
      <span title={blocker} className="inline-flex">
        <button
          type="button"
          disabled
          aria-label={`View Trip unavailable: ${blocker}`}
          title={blocker}
          className="inline-flex h-8 cursor-not-allowed items-center gap-1 whitespace-nowrap rounded-lg border border-[#E2E8F0] bg-[#F1F5F9] px-2.5 text-[11.5px] font-semibold text-[#94A3B8]"
        >
          View Trip <ArrowRight className="h-3 w-3" />
        </button>
      </span>
    );
  }

  if (hireReady && state === 'READY_TO_HIRE') {
    return (
      <button
        type="button"
        onClick={() => onHire?.(vehicle, owner)}
        title="Pick a live trip and continue to Vehicle Hire with this vehicle preselected"
        className="inline-flex h-8 items-center gap-1 whitespace-nowrap rounded-lg bg-[#10B981] px-3 text-[11.5px] font-bold text-white transition-colors hover:bg-[#059669]"
      >
        Hire <ArrowRight className="h-3 w-3" />
      </button>
    );
  }

  return (
    <span title={blocker} className="inline-flex">
      <button
        type="button"
        disabled
        aria-label={`Hire unavailable: ${blocker}`}
        title={blocker}
        className="inline-flex h-8 cursor-not-allowed items-center gap-1 whitespace-nowrap rounded-lg border border-[#E2E8F0] bg-[#F1F5F9] px-2.5 text-[11.5px] font-bold text-[#94A3B8]"
      >
        {state === 'DOC_ALERT' ? <ShieldAlert className="h-3 w-3" /> : null}
        Hire <ArrowRight className="h-3 w-3" />
      </button>
    </span>
  );
}

export default function OwnedVehicleList({
  vehicles = [],
  owner = null,
  onInspect,
  onPair,
  onPairSelf,
  onHire,
  onRenewDoc,
  onAddVehicle,
  compact = false,
  embedded = false,
  emptyHint = 'No vehicles are registered under this vendor owner yet.',
}) {
  const list = Array.isArray(vehicles) ? vehicles : [];

  if (!list.length) {
    return (
      <div className={`rounded-xl border border-dashed border-[#CBD5E1] px-4 py-5 text-center ${embedded ? 'bg-white' : 'bg-[#F8FAFC]'}`}>
        <p className="text-[12px] font-medium text-[#475569]">{emptyHint}</p>
        <div className="mt-2 flex flex-wrap items-center justify-center gap-2">
          {onAddVehicle ? (
            <button
              type="button"
              onClick={() => onAddVehicle(owner)}
              className="inline-flex h-8 items-center gap-1 rounded-lg border border-[#CBD5E1] bg-white px-2.5 text-[11.5px] font-semibold text-[#0F172A] hover:bg-[#F8FAFC]"
            >
              + Add Vehicle
            </button>
          ) : null}
          {!compact ? (
            <Link
              to="/admin/vehicles"
              className="inline-flex items-center gap-1 text-[11.5px] font-semibold text-[#2563EB] hover:underline"
            >
              Open Vehicles register <ArrowRight className="h-3 w-3" />
            </Link>
          ) : null}
        </div>
      </div>
    );
  }

  return (
    <div className={`min-w-0 max-w-full ${embedded ? '' : 'rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-2 sm:p-3'}`}>
      <div className="max-w-full overflow-x-auto rounded-lg border border-[#E2E8F0] bg-white">
        <table className="w-full min-w-[980px] border-collapse text-left">
          <thead>
            <tr className="border-b border-[#E2E8F0] bg-[#F8FAFC]">
              {COLUMN_HEADERS.map((label) => (
                <th
                  key={label}
                  scope="col"
                  className="whitespace-nowrap px-3 py-2 text-[10px] font-bold uppercase tracking-[0.06em] text-[#64748B]"
                >
                  {label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-[#F1F5F9]">
            {list.map((vehicle) => {
              const state = vehicleStateOf(vehicle);
              const docs = Array.isArray(vehicle.document_matrix) && vehicle.document_matrix.length
                ? vehicle.document_matrix
                : (Array.isArray(vehicle.readiness?.document_matrix) && vehicle.readiness.document_matrix.length
                  ? vehicle.readiness.document_matrix
                  : vehicleDocumentMatrix(vehicle, vehicle.readiness));
              const sizeLabel = vehicleSizeLabel(vehicle);
              const typeLabel = vehicleTypeLabel(vehicle.vehicle_type) || vehicle.vehicle_name || 'Vehicle';
              const plate = formatPlate(vehicle.vehicle_number);

              return (
                <tr key={vehicle.vehicle_id} className="align-top transition-colors hover:bg-[#F8FAFC]">
                  <td className="px-3 py-2.5">
                    <div className="min-w-0 max-w-[200px]">
                      <button
                        type="button"
                        onClick={() => onInspect?.(vehicle)}
                        title={`Inspect ${plate}`}
                        className="inline-flex max-w-full text-left"
                      >
                        <OwnerPlateBadge plate={vehicle.vehicle_number} size="lg" />
                      </button>
                      <p
                        className="mt-1 truncate text-[12px] font-bold leading-tight text-[#0F172A]"
                        title={[typeLabel, vehicle.vehicle_name].filter(Boolean).join(' · ')}
                      >
                        {typeLabel}
                      </p>
                      <div className="mt-1">
                        {sizeLabel ? (
                          <span className="text-[10.5px] font-medium text-[#64748B]">{sizeLabel}</span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => onInspect?.(vehicle)}
                            title="Add vehicle capacity/body size"
                            className="inline-flex items-center gap-1 rounded-md border border-[#FDE68A] bg-[#FEF3C7] px-1.5 py-0.5 text-[10px] font-bold text-[#92400E] transition-colors hover:bg-[#FDE68A]"
                          >
                            <AlertTriangle className="h-2.5 w-2.5" /> + Add size
                          </button>
                        )}
                      </div>
                    </div>
                  </td>

                  <td className="px-3 py-2.5">
                    <DriverCell
                      vehicle={vehicle}
                      owner={owner}
                      onPair={onPair}
                      onPairSelf={onPairSelf}
                    />
                  </td>

                  <td className="px-3 py-2.5">
                    <DocumentDots
                      documents={docs}
                      vehicle={vehicle}
                      readiness={vehicle.readiness || {
                        state,
                        document_matrix: docs,
                        label: vehicle?.readiness?.state_label,
                      }}
                      variant="inline"
                      onRenew={() => onRenewDoc?.(vehicle)}
                      showRenewLink={Boolean(onRenewDoc)}
                    />
                  </td>

                  <td className="px-3 py-2.5">
                    <ReadinessCell vehicle={vehicle} docs={docs} />
                  </td>

                  <td className="px-3 py-2.5">
                    <HireGateCell vehicle={vehicle} owner={owner} onHire={onHire} />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
