import React from 'react';
import {
  ChevronDown,
  Copy,
  Phone,
  Plus,
  UserPlus,
  Zap,
} from 'lucide-react';

import OwnedVehicleList from './OwnedVehicleList';
import OwnerPlateBadge from './OwnerPlateBadge';
import {
  formatINR,
  formatMobile,
  normalizeMobile,
} from '../fleet/fleetUtils';
import {
  ownerInitialsOf,
  ownerKycMeta,
  ownerLocationText,
  ownerRolePillLabel,
  ownerStatusMeta,
  ownerGroupOf,
  OWNER_GROUP_DRIVER,
} from './ownerConsoleUtils';

function isDriverOwnerOf(owner) {
  return ownerGroupOf(owner) === OWNER_GROUP_DRIVER;
}

function displayMobile(value) {
  const digits = normalizeMobile(value);
  if (!digits) return '';
  if (digits.length === 10) return `+91 ${digits.slice(0, 5)} ${digits.slice(5)}`;
  return formatMobile(value);
}

function hasDriverOf(vehicle) {
  // Prefer the canonical readiness reconciliation. A stale raw `driver_id` can
  // remain on a vehicle whose driver row is gone/inactive; that vehicle is
  // still NEEDS_DRIVER and must never be reported as "All paired".
  if (vehicle?.readiness?.has_driver === false) return false;
  const state = String(
    vehicle?.readiness?.state || vehicle?.readiness_state || ''
  ).toUpperCase();
  if (state === 'NEEDS_DRIVER') return false;
  if (vehicle?.readiness?.has_driver === true) return true;
  const driver = vehicle?.assignedDriver
    || vehicle?.assigned_driver
    || vehicle?.reconciled_driver
    || vehicle?.readiness?.reconciled_driver
    || vehicle?.driver;
  return Boolean(
    driver?.driver_id
    || driver?.driver_name
    || vehicle?.driver_id
    || vehicle?.driver_name
  );
}

export function OwnerStatusPill({ status }) {
  const meta = ownerStatusMeta(status);
  return (
    <span
      className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-2 py-1 text-[10.5px] font-bold leading-none"
      style={{ backgroundColor: meta.bg, borderColor: meta.border, color: meta.text }}
    >
      <span className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ backgroundColor: meta.dot }} aria-hidden="true" />
      {meta.label}
    </span>
  );
}

function RolePill({ owner }) {
  const driver = isDriverOwnerOf(owner);
  return (
    <span
      className={`inline-flex max-w-full shrink-0 items-center rounded-full border px-1.5 py-0.5 text-[9.5px] font-bold leading-none ${
        driver
          ? 'border-[#C7D2FE] bg-[#EEF2FF] text-[#4338CA]'
          : 'border-[#CBD5E1] bg-[#F1F5F9] text-[#334155]'
      }`}
    >
      <span className="truncate">{ownerRolePillLabel(owner)}</span>
    </span>
  );
}

function KycPill({ owner }) {
  const meta = ownerKycMeta(owner);
  return (
    <span
      className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full border px-1.5 py-0.5 text-[9.5px] font-bold leading-none"
      style={{ backgroundColor: meta.bg, borderColor: meta.border, color: meta.text }}
      title={meta.label}
    >
      <span className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ backgroundColor: meta.dot }} aria-hidden="true" />
      {meta.label}
    </span>
  );
}

function GstPill({ owner }) {
  const gst = String(owner?.gst_number || '').trim();
  if (!gst) return null;
  return (
    <span
      className="inline-flex min-w-0 max-w-full items-center gap-1 rounded-full border border-[#99F6E4] bg-[#F0FDFA] px-1.5 py-0.5 font-mono text-[9px] font-semibold leading-none text-[#0F766E]"
      title={`GST: ${gst}`}
    >
      <span className="shrink-0 font-sans text-[8.5px] font-bold uppercase tracking-[0.04em] text-[#0D9488]">GST</span>
      <span className="truncate">{gst}</span>
    </span>
  );
}

function VehiclesCell({ owner }) {
  const vehicles = Array.isArray(owner.vehicles) ? owner.vehicles : [];
  const count = vehicles.length;
  const vs = owner.vehicleSummary || {};
  const breakdown = [
    { key: 'ready', label: 'Ready', count: Number(vs.readyToHire) || 0, color: '#10B981' },
    { key: 'onTrip', label: 'On Trip', count: Number(vs.onTrip) || 0, color: '#2563EB' },
    { key: 'needDrv', label: 'Need Drv', count: Number(vs.needsDriver) || 0, color: '#F59E0B' },
    { key: 'alert', label: 'Alert', count: Number(vs.docAlert) || 0, color: '#EF4444' },
  ].filter((item) => item.count > 0);
  const first = vehicles[0] || null;
  const more = Math.max(0, count - 1);

  return (
    <div className="min-w-0 max-w-[230px]">
      <span className="inline-flex h-6 min-w-[26px] items-center justify-center whitespace-nowrap rounded-full border border-slate-200 bg-white px-2 text-[10.5px] font-bold tabular-nums text-[#0F172A]">
        {count} Vehicle{count === 1 ? '' : 's'}
      </span>
      {breakdown.length > 0 ? (
        <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[10px] font-medium leading-none text-[#64748B]">
          {breakdown.map((item) => (
            <span key={item.key} className="inline-flex items-center gap-1 whitespace-nowrap tabular-nums">
              <span
                className="h-1.5 w-1.5 shrink-0 rounded-full"
                style={{ backgroundColor: item.color }}
                aria-hidden="true"
              />
              {item.count} {item.label}
            </span>
          ))}
        </div>
      ) : null}
      {first ? (
        <div className="mt-2 flex min-w-0 flex-wrap items-center gap-1.5">
          <OwnerPlateBadge plate={first.vehicle_number} />
          {more > 0 ? (
            <span className="text-[10px] font-semibold leading-none text-[#64748B]">
              +{more} more
            </span>
          ) : null}
        </div>
      ) : (
        <p className="mt-1.5 text-[10.5px] text-[#94A3B8]">No vehicles owned yet</p>
      )}
    </div>
  );
}

function PairingCell({ owner, onQuickPair, onPairSelf }) {
  const vehicles = Array.isArray(owner.vehicles) ? owner.vehicles : [];

  if (isDriverOwnerOf(owner)) {
    const dlExpired = owner?.driverDlStatus === 'EXPIRED'
      || owner?.driverOwnerStatus === 'DL_EXPIRED'
      || Boolean(owner?.expiredDl);
    if (dlExpired) {
      return (
        <span
          className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border border-[#FECACA] bg-[#FEF2F2] px-2 py-1 text-[10.5px] font-bold leading-none text-[#B91C1C]"
          title="Driver-owner licence has expired"
        >
          <span className="h-1.5 w-1.5 rounded-full bg-[#EF4444]" aria-hidden="true" />
          DL Expired
        </span>
      );
    }
    if (owner?.isSelfPaired || owner?.driverOwnerStatus === 'SELF_PAIRED') {
      return (
        <span
          className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border border-[#A7F3D0] bg-[#ECFDF5] px-2 py-1 text-[10.5px] font-bold leading-none text-[#047857]"
          title="Driver-owner is driving their own vehicle"
        >
          <span className="h-1.5 w-1.5 rounded-full bg-[#10B981]" aria-hidden="true" />
          Self-Paired
        </span>
      );
    }
    return (
      <button
        type="button"
        onClick={() => onPairSelf?.(owner)}
        title="Pair this driver-owner's driver profile with an owned vehicle"
        className="inline-flex h-7 items-center gap-1 whitespace-nowrap rounded-lg border border-[#FDE68A] bg-[#FEF3C7] px-2 text-[11px] font-bold text-[#92400E] transition-colors hover:bg-[#FDE68A]"
      >
        <UserPlus className="h-3 w-3" /> Pair Self
      </button>
    );
  }

  const matchCount = Number(owner?.vehicleSummary?.sameOwnerMatches) || 0;
  if (matchCount > 0) {
    return (
      <button
        type="button"
        onClick={() => onQuickPair?.(owner)}
        title={`${matchCount} same-owner pairing match${matchCount === 1 ? '' : 'es'} ready to pair`}
        className="inline-flex h-7 items-center gap-1 whitespace-nowrap rounded-lg border border-[#FDE68A] bg-[#FEF3C7] px-2 text-[11px] font-bold text-[#92400E] transition-colors hover:bg-[#FDE68A]"
      >
        <Zap className="h-3 w-3" /> Quick Pair ({matchCount.toLocaleString('en-IN')})
      </button>
    );
  }

  const allPaired = vehicles.length > 0 && vehicles.every(hasDriverOf);
  return (
    <span className="text-[10.5px] font-medium text-[#64748B]">
      {allPaired ? 'All paired' : '—'}
    </span>
  );
}

function PayableCell({ owner, summary }) {
  const available = owner.payableAvailable !== undefined
    ? Boolean(owner.payableAvailable)
    : summary?.payableLedgerAvailable !== false;
  if (!available) {
    return (
      <div className="whitespace-nowrap">
        <span className="text-[12px] font-semibold tabular-nums text-[#94A3B8]" title="Payables ledger unavailable">—</span>
      </div>
    );
  }
  const payable = Number(owner.payableDue) || 0;
  if (payable > 0) {
    return (
      <div className="whitespace-nowrap">
        <p className="text-[12.5px] font-bold tabular-nums text-[#B45309]">{formatINR(payable)}</p>
        <p className="mt-0.5 text-[9.5px] font-semibold uppercase tracking-[0.04em] text-[#B45309]/80">Outstanding</p>
      </div>
    );
  }
  if (payable < 0) {
    return (
      <div className="whitespace-nowrap">
        <p className="text-[12px] font-bold tabular-nums text-[#1D4ED8]" title="Receivable balance">−{formatINR(Math.abs(payable))}</p>
        <p className="mt-0.5 text-[9.5px] font-semibold uppercase tracking-[0.04em] text-[#64748B]">Receivable</p>
      </div>
    );
  }
  return (
    <div className="whitespace-nowrap">
      <p className="text-[12px] font-semibold tabular-nums text-[#64748B]">₹0</p>
      <p className="mt-0.5 text-[9.5px] font-semibold uppercase tracking-[0.04em] text-[#64748B]/80">Settled</p>
    </div>
  );
}

function OwnerIdentity({ owner, isOpen, onToggle, compact = false }) {
  const displayName = owner.owner_name || owner.company_name || 'Unnamed vendor owner';
  const alias = owner.company_name && owner.company_name !== displayName ? owner.company_name : '';
  const driver = isDriverOwnerOf(owner);
  return (
    <div className={`flex min-w-0 items-start gap-2.5 ${compact ? '' : 'max-w-[310px]'}`}>
      {!compact ? (
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={isOpen}
          aria-label={isOpen ? `Collapse ${displayName}` : `Expand ${displayName}`}
          className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-500 transition-colors hover:bg-slate-50 hover:text-[#0B1E3B]"
        >
          <ChevronDown className={`h-3.5 w-3.5 transition-transform ${isOpen ? 'rotate-180' : ''}`} />
        </button>
      ) : null}
      <span
        className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[11px] font-bold ${
          driver
            ? 'bg-[#EEF2FF] text-[#4338CA]'
            : 'bg-[#0B1E3B] text-white'
        }`}
      >
        {ownerInitialsOf(owner)}
      </span>
      <div className="min-w-0 flex-1">
        <button
          type="button"
          onClick={compact ? onToggle : onToggle}
          title={displayName}
          className="block max-w-full truncate text-left text-[13px] font-bold leading-tight tracking-[-0.01em] text-[#0F172A] hover:text-[#2563EB] hover:underline"
        >
          {displayName}
        </button>
        {alias ? (
          <p className="mt-0.5 max-w-full truncate text-[10.5px] font-medium text-[#64748B]" title={alias}>
            ({alias})
          </p>
        ) : null}
        <p className="mt-0.5 flex max-w-full items-center gap-1 text-[10.5px] text-[#64748B]">
          <span className="truncate font-mono">{ownerLocationText(owner)}</span>
        </p>
        <div className="mt-1.5 flex min-w-0 flex-wrap items-center gap-1.5">
          <RolePill owner={owner} />
        </div>
      </div>
    </div>
  );
}

function ContactKycCell({ owner, onCopyMobile }) {
  const displayName = owner.owner_name || owner.company_name || 'Vendor Owner';
  const digits = normalizeMobile(owner.mobile);
  const mobileText = digits ? displayMobile(owner.mobile) : '';
  return (
    <div className="min-w-0 max-w-[210px]">
      {digits ? (
        <div className="flex flex-wrap items-center gap-1 text-[11.5px] font-medium tabular-nums text-[#334155]">
          <span className="whitespace-nowrap">{mobileText}</span>
          <button
            type="button"
            onClick={(event) => { event.stopPropagation(); onCopyMobile?.(digits, displayName); }}
            aria-label={`Copy mobile for ${displayName}`}
            title="Copy mobile"
            className="rounded p-0.5 text-[#64748B] transition-colors hover:bg-[#F1F5F9] hover:text-[#0F172A]"
          >
            <Copy className="h-3 w-3" />
          </button>
          <a
            href={`tel:${digits.length === 10 ? `+91${digits}` : digits}`}
            onClick={(event) => event.stopPropagation()}
            aria-label={`Call ${displayName}`}
            title="Call"
            className="rounded p-0.5 text-[#64748B] transition-colors hover:bg-[#F1F5F9] hover:text-[#0F172A]"
          >
            <Phone className="h-3 w-3" />
          </a>
        </div>
      ) : (
        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#B45309]">
          <Phone className="h-3 w-3" /> Missing mobile
        </span>
      )}
      <div className="mt-1.5 flex min-w-0 flex-wrap items-center gap-1.5">
        <KycPill owner={owner} />
        <GstPill owner={owner} />
      </div>
    </div>
  );
}

export default function OwnerMasterTable({
  owners = [],
  expanded,
  summary,
  loading = false,
  onToggle,
  onOpenDrawer,
  onAddVehicle,
  onQuickPair,
  onPairSelf,
  onCopyMobile,
  onInspectVehicle,
  onPairVehicle,
  onPairSelfVehicle,
  onHireVehicle,
  onRenewDoc,
}) {
  const openSet = expanded instanceof Set ? expanded : new Set();
  return (
    <div className="max-w-full overflow-x-auto">
      <table className={`w-full min-w-[1040px] border-collapse text-left ${loading ? 'opacity-60 transition-opacity' : ''}`}>
        <thead>
          <tr className="border-b border-[#E2E8F0] bg-[#F8FAFC]">
            <th scope="col" className="whitespace-nowrap px-4 py-2.5 text-[10.5px] font-bold uppercase tracking-[0.06em] text-[#64748B]">VENDOR OWNER</th>
            <th scope="col" className="whitespace-nowrap px-4 py-2.5 text-[10.5px] font-bold uppercase tracking-[0.06em] text-[#64748B]">CONTACT &amp; KYC</th>
            <th scope="col" className="whitespace-nowrap px-4 py-2.5 text-[10.5px] font-bold uppercase tracking-[0.06em] text-[#64748B]">OWNED VEHICLES</th>
            <th scope="col" className="whitespace-nowrap px-4 py-2.5 text-[10.5px] font-bold uppercase tracking-[0.06em] text-[#64748B]">READINESS &amp; PAIRING</th>
            <th scope="col" className="whitespace-nowrap px-4 py-2.5 text-[10.5px] font-bold uppercase tracking-[0.06em] text-[#64748B]">PAYABLE BALANCE</th>
            <th scope="col" className="whitespace-nowrap px-4 py-2.5 text-[10.5px] font-bold uppercase tracking-[0.06em] text-[#64748B]">STATUS</th>
            <th scope="col" className="whitespace-nowrap px-4 py-2.5 text-right text-[10.5px] font-bold uppercase tracking-[0.06em] text-[#64748B]">ACTIONS</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-[#F1F5F9]">
          {owners.map((owner) => {
            const displayName = owner.owner_name || owner.company_name || 'Unnamed vendor owner';
            const alias = owner.company_name && owner.company_name !== displayName ? owner.company_name : '';
            const isOpen = openSet.has(owner.owner_id);
            const vehicles = Array.isArray(owner.vehicles) ? owner.vehicles : [];

            return (
              <React.Fragment key={owner.owner_id}>
                <tr className="align-top transition-colors hover:bg-[#F8FAFC]">
                  <td className="px-4 py-3 align-top">
                    <OwnerIdentity
                      owner={owner}
                      isOpen={isOpen}
                      onToggle={() => onToggle?.(owner.owner_id)}
                    />
                  </td>
                  <td className="px-4 py-3 align-top">
                    <ContactKycCell owner={owner} onCopyMobile={onCopyMobile} />
                  </td>
                  <td className="px-4 py-3 align-top">
                    <VehiclesCell owner={owner} />
                  </td>
                  <td className="px-4 py-3 align-top">
                    <div className="min-w-0 max-w-[200px]">
                      <PairingCell owner={owner} onQuickPair={onQuickPair} onPairSelf={onPairSelf} />
                    </div>
                  </td>
                  <td className="px-4 py-3 align-top">
                    <PayableCell owner={owner} summary={summary} />
                  </td>
                  <td className="px-4 py-3 align-top">
                    <OwnerStatusPill status={owner.status} />
                  </td>
                  <td className="px-4 py-3 align-top">
                    <div className="flex items-center justify-end gap-1.5">
                      <button
                        type="button"
                        onClick={() => onOpenDrawer?.(owner)}
                        title={`Open 360° view for ${displayName}`}
                        className="inline-flex items-center whitespace-nowrap rounded-full bg-[#0B1E3B] px-3.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[#14325B]"
                      >
                        View 360°
                      </button>
                      <button
                        type="button"
                        onClick={() => onAddVehicle?.(owner)}
                        aria-label={`Add vehicle for ${displayName}`}
                        title="Add vehicle for this vendor owner"
                        className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-slate-200 bg-white text-[#0F172A] transition-colors hover:border-[#0B1E3B] hover:bg-slate-50"
                      >
                        <Plus className="h-4 w-4" />
                      </button>
                    </div>
                  </td>
                </tr>

                {isOpen ? (
                  <tr>
                    <td colSpan={7} className="border-b border-slate-200 bg-slate-50/70 p-4">
                      <div className="min-w-0 rounded-xl border border-slate-200 bg-white p-3 sm:ml-8 sm:p-4">
                        <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="text-[12.5px] font-bold text-[#0F172A]">
                              {vehicles.length} Vehicle{vehicles.length === 1 ? '' : 's'} Owned by {displayName}
                              {alias ? (
                                <span className="ml-1.5 font-medium text-[#64748B]">({alias})</span>
                              ) : null}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => onAddVehicle?.(owner)}
                            className="inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-2.5 text-[11.5px] font-semibold text-[#0F172A] transition-colors hover:bg-slate-50"
                          >
                            + Add Vehicle
                          </button>
                        </div>
                        {owner.driverLinkSource === 'MOBILE_MATCH' && isDriverOwnerOf(owner) ? (
                          <div className="mb-2.5 rounded-xl border border-[#FDE68A] bg-[#FFFBEB] px-3 py-2 text-[11px] leading-snug text-[#92400E]">
                            Linked by mobile — verify. The driver profile is proven by a normalised mobile match only; it is not persisted as a foreign key.
                          </div>
                        ) : null}
                        {owner.driverLinkConflict ? (
                          <div className="mb-2.5 rounded-xl border border-[#FDE68A] bg-[#FFFBEB] px-3 py-2 text-[11px] leading-snug text-[#92400E]">
                            A driver with this owner&apos;s mobile ({owner.driverLinkConflict.driver_name || `#${owner.driverLinkConflict.driver_id}`}) is linked to another owner and is not treated as this vendor&apos;s driver link.
                          </div>
                        ) : null}
                        <OwnedVehicleList
                          vehicles={vehicles}
                          owner={owner}
                          onInspect={onInspectVehicle}
                          onPair={onPairVehicle}
                          onPairSelf={onPairSelfVehicle}
                          onHire={onHireVehicle}
                          onRenewDoc={onRenewDoc}
                          onAddVehicle={onAddVehicle}
                          embedded
                        />
                      </div>
                    </td>
                  </tr>
                ) : null}
              </React.Fragment>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export function OwnerCardsView({
  owners = [],
  summary,
  onToggle,
  onOpenDrawer,
  onAddVehicle,
  onQuickPair,
  onPairSelf,
  onCopyMobile,
}) {
  if (!owners.length) return null;
  return (
    <div className="grid grid-cols-1 gap-3.5 p-3 sm:p-4 md:grid-cols-2 xl:grid-cols-3">
      {owners.map((owner) => {
        const displayName = owner.owner_name || owner.company_name || 'Unnamed vendor owner';
        const alias = owner.company_name && owner.company_name !== displayName ? owner.company_name : '';
        const vehicles = Array.isArray(owner.vehicles) ? owner.vehicles : [];
        const vs = owner.vehicleSummary || {};
        const matchCount = Number(vs.sameOwnerMatches) || 0;
        const driver = isDriverOwnerOf(owner);
        const digits = normalizeMobile(owner.mobile);
        const available = owner.payableAvailable !== undefined
          ? Boolean(owner.payableAvailable)
          : summary?.payableLedgerAvailable !== false;
        const payable = Number(owner.payableDue) || 0;

        return (
          <article
            key={owner.owner_id}
            className="flex min-w-0 flex-col rounded-2xl border border-[#E2E8F0] bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)]"
          >
            <div className="flex min-w-0 items-start justify-between gap-2">
              <div className="min-w-0 flex-1">
                <OwnerIdentity
                  owner={owner}
                  isOpen={false}
                  onToggle={() => onOpenDrawer?.(owner)}
                  compact
                />
              </div>
              <OwnerStatusPill status={owner.status} />
            </div>
            {alias ? <p className="mt-1 truncate text-[10.5px] text-[#64748B]">{alias}</p> : null}

            <div className="mt-3 grid grid-cols-2 gap-2 text-[11px]">
              <div className="min-w-0 rounded-xl border border-[#F1F5F9] bg-[#F8FAFC] px-2.5 py-2">
                <p className="text-[9.5px] font-bold uppercase tracking-[0.04em] text-[#94A3B8]">Owned Vehicles</p>
                <p className="mt-0.5 font-bold tabular-nums text-[#0F172A]">
                  {vehicles.length} Vehicle{vehicles.length === 1 ? '' : 's'}
                </p>
                <p className="mt-0.5 text-[10px] text-[#64748B]">
                  {Number(vs.readyToHire) || 0} Ready · {Number(vs.onTrip) || 0} On Trip
                </p>
              </div>
              <div className="min-w-0 rounded-xl border border-[#F1F5F9] bg-[#F8FAFC] px-2.5 py-2">
                <p className="text-[9.5px] font-bold uppercase tracking-[0.04em] text-[#94A3B8]">Payable Balance</p>
                <p className={`mt-0.5 font-bold tabular-nums ${payable > 0 ? 'text-[#B45309]' : 'text-[#64748B]'}`}>
                  {!available ? '—' : payable > 0 ? formatINR(payable) : payable < 0 ? `−${formatINR(Math.abs(payable))}` : '₹0'}
                </p>
                <p className="mt-0.5 text-[10px] text-[#64748B]">
                  {!available ? 'Ledger unavailable' : payable > 0 ? 'Outstanding' : payable < 0 ? 'Receivable' : 'Settled'}
                </p>
              </div>
            </div>

            <div className="mt-3 min-w-0">
              <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                <KycPill owner={owner} />
                <GstPill owner={owner} />
              </div>
              {digits ? (
                <div className="mt-1.5 flex items-center gap-1 text-[11px] font-medium tabular-nums text-[#334155]">
                  <span>{displayMobile(owner.mobile)}</span>
                  <button
                    type="button"
                    onClick={() => onCopyMobile?.(digits, displayName)}
                    aria-label={`Copy mobile for ${displayName}`}
                    className="rounded p-0.5 text-[#64748B] hover:bg-[#F1F5F9]"
                  >
                    <Copy className="h-3 w-3" />
                  </button>
                  <a href={`tel:${digits.length === 10 ? `+91${digits}` : digits}`} className="rounded p-0.5 text-[#64748B] hover:bg-[#F1F5F9]">
                    <Phone className="h-3 w-3" />
                  </a>
                </div>
              ) : (
                <p className="mt-1.5 inline-flex items-center gap-1 text-[10.5px] font-semibold text-[#B45309]">
                  <Phone className="h-3 w-3" /> Missing mobile
                </p>
              )}
            </div>

            {vehicles.length > 0 ? (
              <div className="mt-3 flex min-w-0 flex-wrap items-center gap-1.5">
                {vehicles.slice(0, 3).map((vehicle) => (
                  <OwnerPlateBadge key={vehicle.vehicle_id} plate={vehicle.vehicle_number} />
                ))}
                {vehicles.length > 3 ? (
                  <span className="text-[10px] font-semibold text-[#64748B]">+{vehicles.length - 3} more</span>
                ) : null}
              </div>
            ) : null}

            <div className="mt-3 flex min-w-0 flex-wrap items-center justify-between gap-2 border-t border-[#F1F5F9] pt-3">
              <div className="min-w-0">
                {driver ? (
                  owner.driverDlStatus === 'EXPIRED' || owner.driverOwnerStatus === 'DL_EXPIRED' ? (
                    <span className="text-[10.5px] font-bold text-[#B91C1C]">DL Expired</span>
                  ) : owner.isSelfPaired || owner.driverOwnerStatus === 'SELF_PAIRED' ? (
                    <span className="text-[10.5px] font-bold text-[#047857]">Self-Paired</span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onPairSelf?.(owner)}
                      className="inline-flex h-7 items-center gap-1 rounded-lg border border-[#FDE68A] bg-[#FEF3C7] px-2 text-[10.5px] font-bold text-[#92400E] hover:bg-[#FDE68A]"
                    >
                      <UserPlus className="h-3 w-3" /> Pair Self
                    </button>
                  )
                ) : matchCount > 0 ? (
                  <button
                    type="button"
                    onClick={() => onQuickPair?.(owner)}
                    className="inline-flex h-7 items-center gap-1 rounded-lg border border-[#FDE68A] bg-[#FEF3C7] px-2 text-[10.5px] font-bold text-[#92400E] hover:bg-[#FDE68A]"
                  >
                    <Zap className="h-3 w-3" /> Quick Pair ({matchCount.toLocaleString('en-IN')})
                  </button>
                ) : (
                  <span className="text-[10.5px] text-[#64748B]">
                    {vehicles.length > 0 && vehicles.every(hasDriverOf) ? 'All paired' : '—'}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => onAddVehicle?.(owner)}
                  aria-label={`Add vehicle for ${displayName}`}
                  title="Add vehicle"
                  className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-slate-200 bg-white text-[#0F172A] hover:bg-slate-50"
                >
                  <Plus className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => onOpenDrawer?.(owner)}
                  className="inline-flex items-center whitespace-nowrap rounded-full bg-[#0B1E3B] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#14325B]"
                >
                  View 360°
                </button>
              </div>
            </div>
          </article>
        );
      })}
    </div>
  );
}
