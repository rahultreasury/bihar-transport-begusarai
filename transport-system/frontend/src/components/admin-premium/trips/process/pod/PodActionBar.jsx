/**
 * PodActionBar.jsx — sticky bottom action bar scoped to the POD workspace.
 *
 * Pinned to the viewport bottom with `position: fixed` (the shared AdminShell
 * main is an overflow-x-hidden scroll container, which neutralises CSS sticky
 * for descendants). The workspace reserves matching bottom padding so the bar
 * never covers the last card.
 *
 * Left: signed-in operator + role + the inherited-requirement reminder.
 * Right: Save draft (records the document as PRESENT without verifying, or
 * shows an honest local-only notice) and the server-gated Complete trip CTA,
 * which becomes an emerald Completed chip once the trip is closed.
 */
import React from 'react';
import { CheckCircle2, Loader2, Save } from 'lucide-react';
import { cx } from './podModel';

const NOTICE_TONES = Object.freeze({
  emerald: 'text-[#047857]',
  amber: 'text-[#92400E]',
  red: 'text-[#B91C1C]',
  indigo: 'text-[#4338CA]',
});

export default function PodActionBar({
  trip,
  tripId,
  operator,
  gate,
  busy = null,
  canManage = true,
  podStageAllowed = true,
  onSaveDraft,
  onComplete,
  notice = null,
}) {
  const completed = Boolean(gate?.completed);
  const savingDraft = busy === 'pod/draft';
  const completing = busy === 'complete';
  const draftDisabled = Boolean(busy) || !canManage || !podStageAllowed;
  const completeDisabled = !gate?.canComplete || Boolean(busy);
  const operatorName = operator?.name || 'Operator';
  const roleLabel = operator?.roleLabel || operator?.role || null;

  const tripBadge = `TRIP #${trip?.trip_number || trip?.trip_id || tripId || '—'}`;

  return (
    <div
      data-testid="pod-action-bar"
      role="region"
      aria-label="POD and completion actions"
      className="fixed inset-x-0 bottom-0 z-30 border-t border-[#E2E8F0] bg-white/95 shadow-[0_-8px_24px_rgba(15,23,42,0.08)] backdrop-blur"
    >
      <div className="mx-auto w-full max-w-[1680px] px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 sm:px-6 lg:px-8">
        <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 items-start gap-2.5">
          <span
            className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-[#F59E0B]/40 bg-[#0B1E3B] text-[10px] font-bold text-white"
            aria-hidden="true"
          >
            {operator?.initials || 'OP'}
          </span>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <p className="truncate text-[12.5px] font-bold text-[#0B1E3B]">
                {operatorName}
              </p>
              {roleLabel ? (
                <span className="inline-flex items-center rounded-full border border-[#E2E8F0] bg-[#F8FAFC] px-2 py-0.5 text-[9.5px] font-bold uppercase tracking-[0.06em] text-slate-500">
                  {roleLabel}
                </span>
              ) : null}
              <span className="inline-flex items-center rounded-full border border-[#E2E8F0] bg-[#F8FAFC] px-2 py-0.5 font-mono text-[9.5px] font-semibold text-[#0B1E3B] tabular-nums">
                {tripBadge}
              </span>
            </div>
            <p className="mt-0.5 text-[10.5px] leading-snug text-slate-500">
              POD requirement is inherited from the order and drives trip completion.
            </p>
            {notice?.text ? (
              <p
                role="status"
                className={cx(
                  'mt-0.5 flex items-start gap-1.5 break-words text-[10.5px] font-semibold leading-snug',
                  NOTICE_TONES[notice.tone] || NOTICE_TONES.amber,
                )}
              >
                <span
                  className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-current"
                  aria-hidden="true"
                />
                <span className="min-w-0">{notice.text}</span>
              </p>
            ) : null}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 sm:shrink-0 sm:justify-end">
          <button
            type="button"
            onClick={onSaveDraft}
            disabled={draftDisabled}
            title={
              completed
                ? 'Trip is completed — POD workflow is closed.'
                : !canManage
                  ? 'Your role cannot save POD details.'
                  : !podStageAllowed
                    ? 'POD can be saved once the trip is In Transit or Delivered.'
                    : undefined
            }
            className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-white px-3.5 py-2 text-[12px] font-semibold text-[#0B1E3B] transition hover:bg-[#F8FAFC] disabled:cursor-not-allowed disabled:opacity-50 sm:flex-none"
          >
            {savingDraft ? (
              <Loader2 size={14} className="animate-spin" aria-hidden="true" />
            ) : (
              <Save size={14} aria-hidden="true" />
            )}
            {savingDraft ? 'Saving draft…' : 'Save draft'}
          </button>

          {completed ? (
            <span
              data-testid="pod-completed-chip"
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-[#10B981] px-4 py-2 text-[12px] font-bold text-white shadow-sm sm:flex-none"
            >
              <CheckCircle2 size={14} aria-hidden="true" />
              Completed
            </span>
          ) : (
            <button
              type="button"
              onClick={onComplete}
              disabled={completeDisabled}
              title={!gate?.canComplete ? gate?.blockReason || undefined : undefined}
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-[#2563EB] px-4 py-2 text-[12px] font-bold text-white shadow-sm transition hover:bg-[#1D4ED8] disabled:cursor-not-allowed disabled:bg-[#CBD5E1] disabled:text-slate-600 disabled:shadow-none sm:flex-none"
            >
              {completing ? (
                <Loader2 size={14} className="animate-spin" aria-hidden="true" />
              ) : (
                <CheckCircle2 size={14} aria-hidden="true" />
              )}
              {completing ? 'Completing…' : 'Complete trip'}
            </button>
          )}
        </div>
        </div>
      </div>
    </div>
  );
}
