/**
 * PodCompleteModal.jsx — confirmation before completing the trip.
 *
 * Summarises the authoritative state the server is about to close: POD status,
 * trip status, delivery state and the open billing balance. Server readiness
 * blockers are shown when available and the server still enforces on confirm.
 */
import React, { useEffect } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Info,
  Loader2,
  X,
} from 'lucide-react';
import { cx, humanStatus, podStatusText } from './podModel';

function ModalRow({ label, value, valueClass = '' }) {
  return (
    <div className="flex items-baseline justify-between gap-3 border-b border-[#E2E8F0] py-1.5 last:border-b-0">
      <span className="text-[10.5px] font-bold uppercase tracking-[0.1em] text-slate-500">
        {label}
      </span>
      <span
        className={cx(
          'min-w-0 break-words text-right text-[12px] font-semibold text-[#0B1E3B] tabular-nums',
          valueClass,
        )}
      >
        {value ?? '—'}
      </span>
    </div>
  );
}

function blockerText(blocker) {
  if (!blocker) return 'Completion blocked';
  if (typeof blocker === 'string') return blocker;
  return blocker.message || blocker.label || blocker.code || String(blocker);
}

export default function PodCompleteModal({
  open,
  onClose,
  onConfirm,
  busy = null,
  actionError = null,
  trip,
  tripId,
  status = '',
  delivered = false,
  podState = null,
  podDisplay = null,
  balanceDisplay = '₹0',
  balanceNote = '',
  balanceTone = 'slate',
  readiness = null,
  readinessError = null,
  readinessLoading = false,
}) {
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape' && busy !== 'complete') onClose?.();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, busy, onClose]);

  if (!open) return null;

  const normalizedStatus = String(status || trip?.status || '').trim().toUpperCase();
  const completing = busy === 'complete';
  const required = Boolean(podState?.required);
  const verified = Boolean(podState?.verified);

  const localReasons = [];
  if (normalizedStatus === 'COMPLETED') localReasons.push('This trip is already completed.');
  if (normalizedStatus === 'CANCELLED') localReasons.push('Cancelled trips cannot be completed.');
  if (required && !verified) {
    localReasons.push('Upload and save POD before completing the trip.');
  }
  if (normalizedStatus !== 'DELIVERED' && normalizedStatus !== 'COMPLETED') {
    localReasons.push('Mark the trip delivered before completing it.');
  }

  const serverBlockers = Array.isArray(readiness?.blockers) ? readiness.blockers : [];
  const serverBlocked = Boolean(readiness && readiness.ready === false);
  const confirmDisabled = Boolean(busy) || localReasons.length > 0 || serverBlocked;

  const balanceValueClass =
    balanceTone === 'emerald'
      ? 'text-[#047857]'
      : balanceTone === 'amber'
        ? 'text-[#92400E]'
        : 'text-[#0B1E3B]';

  return (
    <div
      className="fixed inset-0 z-[80] flex items-end justify-center bg-[#0B1E3B]/60 p-3 sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pod-complete-title"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !completing) onClose?.();
      }}
    >
      <div className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-[#E2E8F0] bg-white shadow-2xl">
        <div className="flex items-start justify-between gap-3 border-b border-[#E2E8F0] px-4 py-3.5">
          <div className="min-w-0">
            <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#2563EB]">
              Confirm completion
            </p>
            <h3
              id="pod-complete-title"
              className="mt-0.5 text-[15px] font-bold text-[#0B1E3B]"
            >
              Complete this trip?
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={completing}
            aria-label="Close confirmation"
            className="rounded-md p-1 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 disabled:opacity-50"
          >
            <X size={16} aria-hidden="true" />
          </button>
        </div>

        <div className="space-y-3 px-4 py-3.5">
          <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-1.5">
            <ModalRow
              label="Trip"
              value={trip?.trip_number || `#${trip?.trip_id ?? tripId ?? '—'}`}
            />
            <ModalRow
              label="POD status"
              value={podDisplay?.label || podStatusText(podState)}
              valueClass={
                !required
                  ? 'text-slate-600'
                  : verified
                    ? 'text-[#047857]'
                    : 'text-[#92400E]'
              }
            />
            <ModalRow
              label="Trip status"
              value={humanStatus(normalizedStatus)}
              valueClass={delivered ? 'text-[#047857]' : 'text-[#92400E]'}
            />
            <ModalRow
              label="Delivery"
              value={delivered ? 'Delivered' : 'Pending'}
              valueClass={delivered ? 'text-[#047857]' : 'text-[#92400E]'}
            />
            <ModalRow
              label="Billing balance"
              value={balanceDisplay}
              valueClass={balanceValueClass}
            />
          </div>

          {balanceNote ? (
            <div
              className={cx(
                'flex items-start gap-2 rounded-xl border px-3 py-2 text-[11px] leading-snug',
                balanceTone === 'emerald'
                  ? 'border-[#A7F3D0] bg-[#ECFDF5] text-[#047857]'
                  : balanceTone === 'amber'
                    ? 'border-[#FDE68A] bg-[#FFFBEB] text-[#92400E]'
                    : 'border-[#E2E8F0] bg-[#F8FAFC] text-slate-500',
              )}
            >
              {balanceTone === 'emerald' ? (
                <CheckCircle2 size={13} className="mt-0.5 shrink-0" aria-hidden="true" />
              ) : (
                <Info size={13} className="mt-0.5 shrink-0" aria-hidden="true" />
              )}
              <span className="min-w-0 break-words">{balanceNote}</span>
            </div>
          ) : null}

          {readinessLoading ? (
            <p className="flex items-center gap-1.5 text-[11px] text-slate-500">
              <Loader2 size={12} className="animate-spin" aria-hidden="true" />
              Checking server completion readiness…
            </p>
          ) : null}

          {readinessError ? (
            <div className="flex items-start gap-2 rounded-xl border border-[#FDE68A] bg-[#FFFBEB] px-3 py-2 text-[11px] leading-snug text-[#92400E]">
              <AlertTriangle size={13} className="mt-0.5 shrink-0" aria-hidden="true" />
              <span className="min-w-0 break-words">
                Server readiness could not be loaded ({readinessError}). The server still enforces
                completion rules when you confirm.
              </span>
            </div>
          ) : null}

          {serverBlocked ? (
            <div className="rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-3 py-2.5 text-[#B91C1C]">
              <p className="text-[10px] font-bold uppercase tracking-[0.12em]">
                Server blockers ({serverBlockers.length})
              </p>
              <ul className="mt-1 space-y-1">
                {serverBlockers.map((blocker, index) => (
                  <li
                    key={blocker?.code || index}
                    className="flex gap-1.5 text-[11.5px] leading-snug"
                  >
                    <span aria-hidden="true">•</span>
                    <span className="min-w-0 break-words">{blockerText(blocker)}</span>
                  </li>
                ))}
              </ul>
            </div>
          ) : readiness?.ready ? (
            <p className="flex items-start gap-1.5 rounded-xl border border-[#A7F3D0] bg-[#ECFDF5] px-3 py-2 text-[11px] leading-snug text-[#047857]">
              <CheckCircle2 size={13} className="mt-0.5 shrink-0" aria-hidden="true" />
              <span>
                Server readiness is clear. Completion closes the trip operationally and does not
                post or settle payments.
              </span>
            </p>
          ) : null}

          {localReasons.length ? (
            <div className="flex items-start gap-2 rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-3 py-2.5 text-[11.5px] font-semibold leading-snug text-[#B91C1C]">
              <AlertTriangle size={14} className="mt-0.5 shrink-0" aria-hidden="true" />
              <ul className="space-y-1">
                {localReasons.map((reason) => (
                  <li key={reason}>{reason}</li>
                ))}
              </ul>
            </div>
          ) : null}

          {actionError ? (
            <p
              role="alert"
              className="rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 text-[11.5px] font-semibold leading-snug text-[#B91C1C]"
            >
              {actionError}
            </p>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-[#E2E8F0] px-4 py-3">
          <button
            type="button"
            onClick={onClose}
            disabled={completing}
            className="rounded-lg border border-[#E2E8F0] bg-white px-3.5 py-2 text-[12px] font-semibold text-[#0B1E3B] transition hover:bg-[#F8FAFC] disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={confirmDisabled}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#2563EB] px-4 py-2 text-[12px] font-bold text-white transition hover:bg-[#1D4ED8] disabled:cursor-not-allowed disabled:bg-[#CBD5E1] disabled:text-slate-600"
          >
            {completing ? (
              <Loader2 size={14} className="animate-spin" aria-hidden="true" />
            ) : (
              <CheckCircle2 size={14} aria-hidden="true" />
            )}
            {completing ? 'Completing trip…' : 'Complete trip'}
          </button>
        </div>
      </div>
    </div>
  );
}
