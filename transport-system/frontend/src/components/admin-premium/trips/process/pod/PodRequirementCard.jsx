/**
 * PodRequirementCard.jsx — order-level POD requirement decision (indigo).
 *
 * The choice persists immediately through the existing delivery-info endpoint
 * (`pod_required`), which updates both TripDispatch and Trip. It is locked for
 * completed/cancelled trips and for roles the server's adminOnly rejects.
 */
import React from 'react';
import { Check, ClipboardList, Loader2 } from 'lucide-react';
import DeliveryCard from '../delivery/DeliveryCard';
import { cx } from './podModel';

const CHAIN_TONES = Object.freeze({
  DELIVERED: 'border-[#BFDBFE] bg-[#EFF6FF] text-[#1D4ED8]',
  'POD PENDING': 'border-[#FDE68A] bg-[#FEF3C7] text-[#92400E]',
  'POD RECEIVED': 'border-[#A7F3D0] bg-[#ECFDF5] text-[#047857]',
  COMPLETED: 'border-[#A7F3D0] bg-[#ECFDF5] text-[#065F46]',
});

export default function PodRequirementCard({
  trip,
  podState,
  canManage = true,
  busy = null,
  onSelect,
}) {
  const status = String(trip?.status || '').trim().toUpperCase();
  const completed = status === 'COMPLETED';
  const cancelled = status === 'CANCELLED';
  const required = Boolean(podState?.required);
  const saving = busy === 'pod/requirement';
  const lockedReason = completed
    ? 'Locked — this trip is already completed.'
    : cancelled
      ? 'Locked — cancelled trips cannot change their POD requirement.'
      : !canManage
        ? 'Your role can view this setting but cannot change it.'
        : null;
  const disabled = Boolean(lockedReason) || saving;

  const chain = required
    ? ['DELIVERED', 'POD PENDING', 'POD RECEIVED', 'COMPLETED']
    : ['DELIVERED', 'COMPLETED'];

  const choose = (next) => {
    if (disabled) return;
    if (next === required) return;
    onSelect?.(next);
  };

  return (
    <DeliveryCard
      title="POD requirement"
      subtitle="Whether this trip needs a proof of delivery"
      icon={ClipboardList}
      accent="indigo"
      testId="pod-requirement-card"
      badge={
        <span className="inline-flex items-center gap-1.5 rounded-full border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.08em] text-slate-500">
          Order setting
        </span>
      }
    >
      <div
        role="radiogroup"
        aria-label="POD requirement"
        className="grid grid-cols-1 gap-2.5 sm:grid-cols-2"
      >
        <button
          type="button"
          role="radio"
          aria-checked={required}
          disabled={disabled}
          onClick={() => choose(true)}
          className={cx(
            'flex min-w-0 items-start gap-2.5 rounded-xl border p-3 text-left transition focus:outline-none focus-visible:ring-2 focus-visible:ring-[#6366F1]/40 disabled:cursor-not-allowed disabled:opacity-60',
            required
              ? 'border-[#6366F1] bg-[#EEF2FF] ring-1 ring-[#6366F1]/15'
              : 'border-[#E2E8F0] bg-white hover:border-[#C7D2FE] hover:bg-[#F8FAFC]',
          )}
        >
          <span
            className={cx(
              'mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border',
              required ? 'border-[#6366F1] bg-[#6366F1] text-white' : 'border-[#CBD5E1] bg-white',
            )}
            aria-hidden="true"
          >
            {required ? <span className="h-1.5 w-1.5 rounded-full bg-white" /> : null}
          </span>
          <span className="min-w-0">
            <span className="block text-[12.5px] font-bold text-[#0B1E3B]">
              Yes, POD required
            </span>
            <span className="mt-0.5 block text-[11px] leading-snug text-slate-500">
              Upload and save the signed POD after delivery before the trip can be completed.
            </span>
          </span>
        </button>

        <button
          type="button"
          role="radio"
          aria-checked={!required}
          disabled={disabled}
          onClick={() => choose(false)}
          className={cx(
            'flex min-w-0 items-start gap-2.5 rounded-xl border p-3 text-left transition focus:outline-none focus-visible:ring-2 focus-visible:ring-[#6366F1]/40 disabled:cursor-not-allowed disabled:opacity-60',
            !required
              ? 'border-[#6366F1] bg-[#EEF2FF] ring-1 ring-[#6366F1]/15'
              : 'border-[#E2E8F0] bg-white hover:border-[#C7D2FE] hover:bg-[#F8FAFC]',
          )}
        >
          <span
            className={cx(
              'mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border',
              !required ? 'border-[#6366F1] bg-[#6366F1] text-white' : 'border-[#CBD5E1] bg-white',
            )}
            aria-hidden="true"
          >
            {!required ? <span className="h-1.5 w-1.5 rounded-full bg-white" /> : null}
          </span>
          <span className="min-w-0">
            <span className="block text-[12.5px] font-bold text-[#0B1E3B]">
              No, POD not required
            </span>
            <span className="mt-0.5 block text-[11px] leading-snug text-slate-500">
              The trip can be completed directly once it has been marked delivered.
            </span>
          </span>
        </button>
      </div>

      <div className="mt-3 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2.5">
        <div className="flex flex-wrap items-center justify-between gap-1.5">
          <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-slate-500">
            Live flow preview
          </p>
          {saving ? (
            <span className="inline-flex items-center gap-1 text-[10.5px] font-semibold text-[#4338CA]">
              <Loader2 size={12} className="animate-spin" aria-hidden="true" />
              Saving…
            </span>
          ) : (
            <span className="text-[10px] font-medium text-slate-400">
              Inherited from the order
            </span>
          )}
        </div>
        <div className="mt-1.5 flex min-w-0 items-center gap-1.5 overflow-x-auto pb-0.5">
          {chain.map((token, index) => (
            <React.Fragment key={token}>
              {index > 0 ? (
                <span className="shrink-0 text-[11px] font-bold text-slate-400" aria-hidden="true">
                  →
                </span>
              ) : null}
              <span
                className={cx(
                  'inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full border px-2 py-0.5 text-[9.5px] font-bold uppercase tracking-[0.06em]',
                  CHAIN_TONES[token] || 'border-[#E2E8F0] bg-white text-slate-600',
                )}
              >
                {token === 'COMPLETED' ? <Check size={10} aria-hidden="true" /> : null}
                {token}
              </span>
            </React.Fragment>
          ))}
        </div>
      </div>

      <p
        className={cx(
          'mt-2.5 text-[11px] leading-snug',
          lockedReason ? 'font-medium text-[#92400E]' : 'text-slate-500',
        )}
      >
        {lockedReason || 'Selection saves immediately to this order’s delivery information.'}
      </p>
    </DeliveryCard>
  );
}
