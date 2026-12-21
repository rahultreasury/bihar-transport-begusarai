/**
 * DeliveryActionBar.jsx — sticky bottom action bar scoped to Delivery.
 *
 * Left: readiness summary + trip ID badge. Right: Save draft + Mark delivered
 * (amber), turning into an emerald Delivered state once the trip is delivered.
 */
import React from 'react';
import { Check, CheckCircle2, Loader2, Save } from 'lucide-react';
import { cx } from './deliveryModel';

function summaryFor({ delivered, readiness, readinessError, incompleteCount, deliveredAtLabel }) {
  if (delivered) {
    return {
      dot: 'bg-[#10B981]',
      title: 'Trip delivered',
      detail: deliveredAtLabel ? `Delivered ${deliveredAtLabel}` : 'Delivery recorded',
      tone: 'emerald',
    };
  }
  if (readinessError) {
    return {
      dot: 'bg-[#EF4444]',
      title: 'Readiness unavailable',
      detail: 'Server check failed — retry or refresh',
      tone: 'red',
    };
  }
  if (readiness?.ready) {
    return {
      dot: 'bg-[#10B981]',
      title: 'Ready to mark delivered',
      detail: 'All server checks passed',
      tone: 'emerald',
    };
  }
  if (readiness && !readiness.ready) {
    const blockers = Array.isArray(readiness.blockers) ? readiness.blockers : [];
    return {
      dot: 'bg-[#F59E0B]',
      title: blockers.length ? `${blockers.length} check${blockers.length === 1 ? '' : 's'} pending` : 'Not ready yet',
      detail: blockers[0] ? (blockers[0].label || blockers[0].message || blockers[0].code) : 'Complete readiness checks',
      tone: 'amber',
    };
  }
  return {
    dot: 'bg-[#F59E0B]',
    title: incompleteCount > 0 ? `${incompleteCount} checklist item${incompleteCount === 1 ? '' : 's'} left` : 'Review and save',
    detail: 'Server readiness will be checked on Mark Delivered',
    tone: 'amber',
  };
}

export default function DeliveryActionBar({
  trip,
  tripId,
  delivered,
  deliveredAtLabel,
  readiness,
  readinessError,
  incompleteCount,
  busy,
  onSaveDraft,
  onMarkDelivered,
  notice,
}) {
  const summary = summaryFor({
    delivered,
    readiness,
    readinessError,
    incompleteCount,
    deliveredAtLabel,
  });
  const tripBadge = `TRIP #${trip?.trip_id ?? tripId ?? '—'}`;
  const saving = busy === 'save-draft';
  const marking = busy === 'delivered';

  return (
    <div
      data-testid="delivery-action-bar"
      role="region"
      aria-label="Delivery actions"
      className="sticky bottom-0 z-30 -mx-4 mt-4 border-t border-[#E2E8F0] bg-white/95 px-4 py-3 shadow-[0_-8px_24px_rgba(15,23,42,0.08)] backdrop-blur sm:-mx-6 sm:px-6 lg:-mx-8 lg:px-8"
    >
      <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 items-start gap-2.5">
          <span className={cx('mt-1.5 h-2 w-2 shrink-0 rounded-full', summary.dot)} aria-hidden="true" />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <p className="text-[12.5px] font-bold text-[#0B1E3B]">{summary.title}</p>
              <span className="inline-flex items-center rounded-full border border-[#E2E8F0] bg-[#F8FAFC] px-2 py-0.5 font-mono text-[10px] font-semibold text-[#0B1E3B] tabular-nums">
                {tripBadge}
              </span>
            </div>
            {notice?.text ? (
              <p
                role="status"
                className={cx(
                  'mt-0.5 break-words text-[11px] font-semibold leading-snug',
                  notice.tone === 'emerald'
                    ? 'text-[#047857]'
                    : notice.tone === 'red'
                      ? 'text-[#B91C1C]'
                      : 'text-[#92400E]',
                )}
              >
                {notice.text}
              </p>
            ) : (
              <p className="mt-0.5 break-words text-[11px] leading-snug text-slate-500">
                {summary.detail}
              </p>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 sm:shrink-0 sm:justify-end">
          <button
            type="button"
            onClick={onSaveDraft}
            disabled={saving || marking}
            className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-white px-3.5 py-2 text-[12px] font-semibold text-[#0B1E3B] transition hover:bg-[#F8FAFC] disabled:cursor-not-allowed disabled:opacity-50 sm:flex-none"
          >
            {saving ? (
              <Loader2 size={14} className="animate-spin" aria-hidden="true" />
            ) : (
              <Save size={14} aria-hidden="true" />
            )}
            {saving ? 'Saving…' : 'Save draft'}
          </button>

          {delivered ? (
            <span className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-[#10B981] px-3.5 py-2 text-[12px] font-bold text-white sm:flex-none">
              <CheckCircle2 size={14} aria-hidden="true" />
              Delivered
            </span>
          ) : (
            <button
              type="button"
              onClick={onMarkDelivered}
              disabled={saving || marking}
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-[#F59E0B] px-4 py-2 text-[12px] font-bold text-white shadow-sm transition hover:bg-[#D97706] disabled:cursor-not-allowed disabled:opacity-50 sm:flex-none"
            >
              {marking ? (
                <Loader2 size={14} className="animate-spin" aria-hidden="true" />
              ) : (
                <Check size={14} aria-hidden="true" />
              )}
              {marking ? 'Marking delivered…' : 'Mark delivered'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
