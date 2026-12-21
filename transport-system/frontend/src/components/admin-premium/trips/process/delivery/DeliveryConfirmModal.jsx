/**
 * DeliveryConfirmModal.jsx — confirmation before Mark Delivered.
 *
 * The server is authoritative: this modal restates the facts the operator is
 * about to commit and disables confirmation when the server would refuse
 * (readiness not ready / trip not In Transit). Local-only conditions (POD
 * pending, goods variance) are surfaced as explicit warnings.
 */
import React, { useEffect } from 'react';
import { AlertTriangle, CheckCircle2, Loader2, X } from 'lucide-react';
import {
  cx,
  dash,
  fmtDate,
  fmtQuantity,
  fmtWeight,
  humanStatus,
} from './deliveryModel';

function ModalRow({ label, value, mono = true }) {
  return (
    <div className="flex items-baseline justify-between gap-3 border-b border-[#E2E8F0] py-1.5 last:border-b-0">
      <span className="text-[10.5px] font-bold uppercase tracking-[0.1em] text-slate-500">
        {label}
      </span>
      <span className={cx('min-w-0 break-words text-right text-[12px] font-semibold text-[#0B1E3B]', mono && 'tabular-nums')}>
        {value ?? '—'}
      </span>
    </div>
  );
}

function blockerText(blocker) {
  if (!blocker) return 'Readiness check';
  if (typeof blocker === 'string') return blocker;
  return blocker.label || blocker.message || blocker.code || String(blocker);
}

export default function DeliveryConfirmModal({
  open,
  onClose,
  onConfirm,
  busy,
  actionError,
  trip,
  tripId,
  status,
  delivered,
  receiverName,
  deliveryRemarks,
  receivedQuantity,
  receivedWeight,
  quantityUnit,
  podState,
  conditionState,
  readiness,
  readinessError,
  arrivalAt,
}) {
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape' && !busy) onClose?.();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, busy, onClose]);

  if (!open) return null;

  const blockers = Array.isArray(readiness?.blockers) ? readiness.blockers : [];
  const statusAllows = status === 'IN_TRANSIT';
  const podPending = Boolean(podState?.required && !podState?.verified);
  const variancePositive = Boolean(conditionState?.major || conditionState?.minor);
  const majorVariance = Boolean(conditionState?.major);

  const guardReasons = [];
  if (delivered) guardReasons.push('This trip is already marked delivered.');
  if (!statusAllows && !delivered) {
    guardReasons.push(`Trip status is ${humanStatus(status)} — only an In Transit trip can be marked delivered.`);
  }
  if (readinessError) {
    guardReasons.push(`Delivery readiness could not be verified: ${readinessError}`);
  }
  if (readiness && readiness.ready === false) {
    guardReasons.push(
      blockers.length
        ? 'Server readiness is not clear yet.'
        : 'Delivery readiness is not clear yet.',
    );
  }
  const confirmDisabled = Boolean(busy) || guardReasons.length > 0;

  return (
    <div
      className="fixed inset-0 z-[80] flex items-end justify-center bg-[#0B1E3B]/60 p-3 sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="delivery-confirm-title"
    >
      <div className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-[#E2E8F0] bg-white shadow-2xl">
        <div className="flex items-start justify-between gap-3 border-b border-[#E2E8F0] px-4 py-3.5">
          <div className="min-w-0">
            <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#D97706]">
              Confirm delivery
            </p>
            <h3 id="delivery-confirm-title" className="mt-0.5 text-[15px] font-bold text-[#0B1E3B]">
              Mark trip as delivered?
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            aria-label="Close confirmation"
            className="rounded-md p-1 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 disabled:opacity-50"
          >
            <X size={16} aria-hidden="true" />
          </button>
        </div>

        <div className="space-y-3 px-4 py-3.5">
          <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-1.5">
            <ModalRow label="Trip" value={trip?.trip_number || `#${trip?.trip_id ?? tripId ?? '—'}`} />
            <ModalRow label="Current status" value={humanStatus(status)} mono={false} />
            <ModalRow label="Arrival" value={fmtDate(arrivalAt)} />
            <ModalRow label="Receiver" value={dash(receiverName || null)} mono={false} />
            <ModalRow
              label="Received quantity"
              value={fmtQuantity(receivedQuantity, quantityUnit)}
            />
            <ModalRow label="Received weight" value={fmtWeight(receivedWeight)} />
            <ModalRow label="POD status" value={podState?.label || '—'} mono={false} />
            <ModalRow label="Goods condition" value={conditionState?.label || '—'} mono={false} />
          </div>

          {String(deliveryRemarks || '').trim() ? (
            <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2">
              <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-slate-500">
                Remarks
              </p>
              <p className="mt-1 break-words text-[12px] leading-snug text-[#0B1E3B]">
                {deliveryRemarks}
              </p>
            </div>
          ) : null}

          {podPending ? (
            <div className="flex items-start gap-2 rounded-xl border border-[#FDE68A] bg-[#FEF3C7] px-3 py-2.5 text-[11.5px] leading-snug text-[#92400E]">
              <AlertTriangle size={14} className="mt-0.5 shrink-0" aria-hidden="true" />
              <div>
                <p className="font-bold">Proof of delivery is pending.</p>
                <p className="mt-0.5">
                  {podState?.supplied
                    ? 'The uploaded POD has not been verified yet. Toggle Received POD on in the Proof of delivery card before marking delivered.'
                    : 'A POD is required for this trip and none has been uploaded yet.'}
                </p>
              </div>
            </div>
          ) : null}

          {variancePositive ? (
            <div
              className={cx(
                'flex items-start gap-2 rounded-xl border px-3 py-2.5 text-[11.5px] leading-snug',
                majorVariance
                  ? 'border-[#FECACA] bg-[#FEF2F2] text-[#B91C1C]'
                  : 'border-[#FDE68A] bg-[#FEF3C7] text-[#92400E]',
              )}
            >
              <AlertTriangle size={14} className="mt-0.5 shrink-0" aria-hidden="true" />
              <div>
                <p className="font-bold">
                  {majorVariance ? 'Goods variance recorded.' : 'Goods variance noted.'}
                </p>
                <p className="mt-0.5">
                  {conditionState?.label} is flagged on this delivery. Condition, fine and reason
                  fields are draft-only and will not be persisted to the server.
                </p>
              </div>
            </div>
          ) : null}

          {readiness && !readiness.ready && blockers.length ? (
            <div className="rounded-xl border border-[#FDE68A] bg-[#FFFBEB] px-3 py-2.5 text-[#92400E]">
              <p className="text-[10px] font-bold uppercase tracking-[0.12em]">
                Server blockers ({blockers.length})
              </p>
              <ul className="mt-1 space-y-1">
                {blockers.map((blocker, index) => (
                  <li key={blocker?.code || index} className="flex gap-1.5 text-[11.5px] leading-snug">
                    <span aria-hidden="true">•</span>
                    <span className="min-w-0 break-words">{blockerText(blocker)}</span>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          {guardReasons.length ? (
            <div className="flex items-start gap-2 rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-3 py-2.5 text-[11.5px] font-semibold leading-snug text-[#B91C1C]">
              <AlertTriangle size={14} className="mt-0.5 shrink-0" aria-hidden="true" />
              <ul className="space-y-1">
                {guardReasons.map((reason) => (
                  <li key={reason}>{reason}</li>
                ))}
              </ul>
            </div>
          ) : readiness?.ready ? (
            <p className="flex items-start gap-1.5 text-[11.5px] leading-snug text-[#047857]">
              <CheckCircle2 size={14} className="mt-0.5 shrink-0" aria-hidden="true" />
              Server readiness is clear. Marking delivered records the receiver and remarks and
              moves this trip to Delivered.
            </p>
          ) : null}

          {actionError ? (
            <p role="alert" className="rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 text-[11.5px] font-semibold text-[#B91C1C]">
              {actionError}
            </p>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-[#E2E8F0] px-4 py-3">
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            className="rounded-lg border border-[#E2E8F0] bg-white px-3.5 py-2 text-[12px] font-semibold text-[#0B1E3B] transition hover:bg-[#F8FAFC] disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={confirmDisabled}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#F59E0B] px-4 py-2 text-[12px] font-bold text-white transition hover:bg-[#D97706] disabled:cursor-not-allowed disabled:opacity-50"
          >
            {busy === 'delivered' ? (
              <Loader2 size={14} className="animate-spin" aria-hidden="true" />
            ) : null}
            {busy === 'delivered'
              ? 'Marking delivered…'
              : variancePositive
                ? 'Mark delivered anyway'
                : 'Mark Delivered'}
          </button>
        </div>
      </div>
    </div>
  );
}
