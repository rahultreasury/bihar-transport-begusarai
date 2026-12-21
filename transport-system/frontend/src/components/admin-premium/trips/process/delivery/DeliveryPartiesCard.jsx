/**
 * DeliveryPartiesCard.jsx — Delivery & parties (Indigo accent).
 *
 * The consignee name/contact/alternate address inputs map to the fields the
 * existing `POST /trips/:id/dispatch/delivery-info` endpoint persists. The
 * other party facts are read-only projections of the dispatch workspace + trip.
 */
import React from 'react';
import { User } from 'lucide-react';
import DeliveryCard, { InfoField } from './DeliveryCard';
import { cx, dash, inputBase } from './deliveryModel';

export default function DeliveryPartiesCard({
  consignor,
  customerName,
  dropAddress,
  dropLocation,
  bookingRef,
  consigneeName,
  consigneeContact,
  alternateAddress,
  onConsigneeNameChange,
  onConsigneeContactChange,
  onAlternateAddressChange,
  driverName,
  driverPhone,
  vehicleNumber,
  vehicleType,
  vendorName,
}) {
  const inputLabel = 'text-[10px] font-bold uppercase tracking-[0.12em] text-slate-500';

  return (
    <DeliveryCard
      title="Delivery & parties"
      subtitle="Consignor, consignee and carrier"
      icon={User}
      accent="indigo"
      testId="delivery-parties-card"
      className="h-full"
    >
      <div className="space-y-3">
        <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3">
          <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-[#6366F1]">
            Consignor / Customer
          </p>
          <p className="mt-1 break-words text-[13px] font-semibold text-[#0B1E3B]">
            {dash(consignor || customerName)}
          </p>
          <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-slate-500">
            <span>
              Booking: <span className="font-semibold text-slate-700 tabular-nums">{bookingRef || 'Not linked'}</span>
            </span>
            {customerName && consignor && customerName !== consignor ? (
              <span>
                Account: <span className="font-semibold text-slate-700">{customerName}</span>
              </span>
            ) : null}
          </div>
        </div>

        <div className="rounded-xl border border-[#E2E8F0] bg-white p-3">
          <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-[#6366F1]">
            Consignee
          </p>
          <div className="mt-2 grid gap-2.5">
            <label className="block">
              <span className={inputLabel}>Consignee name</span>
              <input
                type="text"
                aria-label="Consignee name"
                value={consigneeName ?? ''}
                onChange={(e) => onConsigneeNameChange(e.target.value)}
                placeholder="—"
                className={cx(inputBase, 'mt-1 bg-[#F8FAFC] focus:bg-white')}
              />
            </label>
            <div className="grid gap-2.5 sm:grid-cols-2">
              <label className="block">
                <span className={inputLabel}>Contact</span>
                <input
                  type="tel"
                  inputMode="tel"
                  aria-label="Consignee contact"
                  value={consigneeContact ?? ''}
                  onChange={(e) => onConsigneeContactChange(e.target.value)}
                  placeholder="—"
                  className={cx(inputBase, 'mt-1 bg-[#F8FAFC] tabular-nums focus:bg-white')}
                />
              </label>
              <label className="block">
                <span className={inputLabel}>Alternate unload address</span>
                <input
                  type="text"
                  aria-label="Alternate unload address"
                  value={alternateAddress ?? ''}
                  onChange={(e) => onAlternateAddressChange(e.target.value)}
                  placeholder={dropAddress || 'Same as drop address'}
                  className={cx(inputBase, 'mt-1 bg-[#F8FAFC] focus:bg-white')}
                />
              </label>
            </div>
            <p className="break-words text-[11px] leading-snug text-slate-500">
              <span className="font-semibold text-slate-600">Drop address:</span>{' '}
              {dash(dropAddress || dropLocation)}
            </p>
          </div>
          <p className="mt-2 text-[10.5px] leading-snug text-slate-400">
            Consignee fields save with Save draft.
          </p>
        </div>

        <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3">
          <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-[#6366F1]">Carrier</p>
          <div className="mt-2 grid grid-cols-2 gap-x-3 gap-y-2.5">
            <InfoField label="Driver" value={dash(driverName)} />
            <InfoField label="Driver phone" value={dash(driverPhone)} mono />
            <InfoField
              label="Vehicle"
              value={vehicleNumber ? `${vehicleNumber}${vehicleType ? ` · ${vehicleType}` : ''}` : '—'}
              mono
            />
            <InfoField label="Vendor / Owner" value={dash(vendorName)} />
          </div>
        </div>
      </div>
    </DeliveryCard>
  );
}
