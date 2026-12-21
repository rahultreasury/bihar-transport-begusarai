/**
 * DeliveryMilestonesCard.jsx — Delivery details (Blue accent).
 *
 * Route pill bar + read-only delivery facts + the two real controls that write
 * through existing endpoints:
 *   • Receiver name    → persisted when Mark Delivered / POD submit is saved
 *   • Record arrival   → POST /trips/:id/arrival { remarks }
 */
import React from 'react';
import { ArrowRight, Loader2, MapPin, Package, Truck } from 'lucide-react';
import DeliveryCard, { InfoField } from './DeliveryCard';
import {
  cx,
  dash,
  fmtDate,
  fmtDateTime,
  fmtQuantity,
  fmtWeight,
  humanStatus,
  inputBase,
} from './deliveryModel';

export default function DeliveryMilestonesCard({
  details,
  receiverName,
  onReceiverNameChange,
  arrivalRemarks,
  onArrivalRemarksChange,
  onRecordArrival,
  busy,
}) {
  const {
    from,
    to,
    distanceKm,
    goodsDescription,
    deliveryNumber,
    expectedDeliveryDate,
    arrivalAt,
    arrivalRemarks: recordedArrivalRemarks,
    deliveredAt,
    destination,
    bookingRef,
    declaredValue,
    status,
    arrived,
    canRecordArrival,
  } = details;

  return (
    <DeliveryCard
      title="Delivery details"
      subtitle="Route, milestones and handover information"
      icon={Truck}
      accent="blue"
      testId="delivery-details-card"
    >
      <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="min-w-0 flex-1 basis-[8rem] rounded-full border border-[#BFDBFE] bg-[#EFF6FF] px-3 py-1.5">
            <p className="text-[9.5px] font-bold uppercase tracking-[0.12em] text-[#2563EB]">Pickup</p>
            <p className="truncate text-[12px] font-semibold text-[#0B1E3B]" title={dash(from)}>
              {dash(from)}
            </p>
          </div>
          <ArrowRight size={15} className="hidden shrink-0 text-[#2563EB] sm:block" aria-hidden="true" />
          <div className="min-w-0 flex-1 basis-[8rem] rounded-full border border-[#BFDBFE] bg-[#EFF6FF] px-3 py-1.5">
            <p className="text-[9.5px] font-bold uppercase tracking-[0.12em] text-[#2563EB]">Drop</p>
            <p className="truncate text-[12px] font-semibold text-[#0B1E3B]" title={dash(to)}>
              {dash(to)}
            </p>
          </div>
          {distanceKm !== null && distanceKm !== undefined ? (
            <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-[#BFDBFE] bg-white px-2.5 py-1 text-[11px] font-bold text-[#1D4ED8] tabular-nums">
              <MapPin size={12} aria-hidden="true" />
              {Number(distanceKm).toLocaleString('en-IN', { maximumFractionDigits: 1 })} km
            </span>
          ) : null}
        </div>
        {goodsDescription ? (
          <p className="mt-2 flex items-start gap-1.5 text-[11.5px] leading-snug text-slate-600">
            <Package size={13} className="mt-0.5 shrink-0 text-[#2563EB]" aria-hidden="true" />
            <span className="break-words">{goodsDescription}</span>
          </p>
        ) : null}
      </div>

      <div className="mt-3 grid grid-cols-2 gap-x-3 gap-y-3 sm:grid-cols-3">
        <InfoField label="Delivery No." value={dash(deliveryNumber)} mono />
        <InfoField label="Expected delivery" value={fmtDate(expectedDeliveryDate)} mono />
        <InfoField label="Booking ref" value={bookingRef || 'Not linked'} mono />
        <InfoField label="Arrived at" value={fmtDateTime(arrivalAt)} mono />
        <InfoField label="Delivered at" value={fmtDateTime(deliveredAt)} mono />
        <InfoField label="Destination" value={dash(destination)} />
        <InfoField label="Goods value" value={declaredValue !== null && declaredValue !== undefined ? `₹${Number(declaredValue).toLocaleString('en-IN')}` : '—'} mono />
        <InfoField label="Trip status" value={humanStatus(status)} />
        <InfoField
          label="Loaded"
          value={`${fmtQuantity(details.loadedQuantity, details.quantityUnit)} · ${fmtWeight(details.loadedWeight)}`}
          mono
        />
      </div>

      <div className="mt-3 grid gap-3 md:grid-cols-2">
        <label className="block rounded-xl border border-[#E2E8F0] bg-white p-2.5">
          <span className="text-[10px] font-bold uppercase tracking-[0.12em] text-slate-500">
            Receiver name
          </span>
          <input
            type="text"
            aria-label="Receiver name"
            value={receiverName ?? ''}
            onChange={(e) => onReceiverNameChange(e.target.value)}
            placeholder="Name of person receiving goods"
            className={cx(inputBase, 'mt-1 bg-[#F8FAFC] focus:bg-white')}
          />
          <span className="mt-1 block text-[10.5px] leading-snug text-slate-400">
            Saved when you mark delivered or submit a POD.
          </span>
        </label>

        {arrived ? (
          <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-2.5">
            <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-[#2563EB]">
              Arrival recorded
            </p>
            <p className="mt-1 text-[12px] font-semibold text-[#0B1E3B] tabular-nums">
              {fmtDateTime(arrivalAt)}
            </p>
            <p className="mt-0.5 break-words text-[11px] leading-snug text-slate-500">
              {dash(recordedArrivalRemarks)}
            </p>
          </div>
        ) : canRecordArrival ? (
          <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-2.5">
            <label className="block">
              <span className="text-[10px] font-bold uppercase tracking-[0.12em] text-slate-500">
                Arrival note (optional)
              </span>
              <input
                type="text"
                aria-label="Arrival note"
                value={arrivalRemarks}
                onChange={(e) => onArrivalRemarksChange(e.target.value)}
                placeholder="Gate / unloading remarks"
                className={cx(inputBase, 'mt-1 bg-white')}
              />
            </label>
            <button
              type="button"
              onClick={onRecordArrival}
              disabled={busy === 'arrival'}
              className="mt-2 inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-[#2563EB] px-3 py-2 text-[12px] font-bold text-white transition hover:bg-[#1D4ED8] disabled:cursor-not-allowed disabled:opacity-60"
            >
              {busy === 'arrival' ? (
                <Loader2 size={14} className="animate-spin" aria-hidden="true" />
              ) : (
                <MapPin size={14} aria-hidden="true" />
              )}
              {busy === 'arrival' ? 'Recording arrival…' : 'Record arrival'}
            </button>
          </div>
        ) : (
          <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-2.5">
            <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-slate-500">
              Arrival not recorded
            </p>
            <p className="mt-1 text-[11.5px] leading-snug text-slate-500">
              Arrival can be recorded once the trip is In Transit (current status: {humanStatus(status)}).
            </p>
          </div>
        )}
      </div>
    </DeliveryCard>
  );
}
