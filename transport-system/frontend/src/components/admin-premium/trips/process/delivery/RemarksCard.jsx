/**
 * RemarksCard.jsx — delivery remarks (Indigo accent) + operator footer.
 *
 * Remarks map to `delivery_remarks`, written by POST /trips/:id/delivered and
 * POST /trips/:id/pod (there is no separate draft-remarks endpoint).
 */
import React from 'react';
import { MessageSquareText } from 'lucide-react';
import DeliveryCard from './DeliveryCard';
import { cx, dash, initialsOf, inputBase } from './deliveryModel';

export default function RemarksCard({
  remarks,
  onRemarksChange,
  operatorName,
  operatorRole,
  trip,
  tripId,
}) {
  const linkedTripId = trip?.trip_id ?? tripId ?? null;
  const tripNumber = trip?.trip_number || null;
  const displayOperator = dash(operatorName || null);

  return (
    <DeliveryCard
      title="Remarks"
      subtitle="Handover notes, exceptions and delivery context"
      icon={MessageSquareText}
      accent="indigo"
      testId="delivery-remarks-card"
    >
      <label className="block">
        <span className="sr-only">Delivery remarks</span>
        <textarea
          rows={4}
          aria-label="Delivery remarks"
          value={remarks ?? ''}
          onChange={(e) => onRemarksChange(e.target.value)}
          placeholder="Record delivery remarks, handover notes or exceptions…"
          className={cx(inputBase, 'h-auto resize-y bg-[#F8FAFC] py-2.5 focus:bg-white')}
        />
      </label>
      <p className="mt-1.5 text-[11px] leading-snug text-slate-500">
        Remarks are saved when you mark the trip delivered or submit the POD. There is no
        separate draft-remarks endpoint.
      </p>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2.5">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#EEF2FF] text-[11px] font-bold text-[#4338CA]">
            {initialsOf(operatorName)}
          </span>
          <div className="min-w-0">
            <p className="truncate text-[12px] font-semibold text-[#0B1E3B]">{displayOperator}</p>
            <p className="truncate text-[10.5px] text-slate-500">{dash(operatorRole || null)}</p>
          </div>
        </div>
        <div className="text-left sm:text-right">
          <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-slate-500">
            Linked trip ID
          </p>
          <p className="mt-0.5 text-[12px] font-semibold text-[#0B1E3B] tabular-nums">
            {tripNumber || '—'}
            {linkedTripId !== null ? (
              <span className="ml-1 text-slate-500">#{linkedTripId}</span>
            ) : null}
          </p>
        </div>
      </div>
    </DeliveryCard>
  );
}
