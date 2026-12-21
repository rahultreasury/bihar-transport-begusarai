/**
 * DeliveryNextStepsRail.jsx — Next steps guidance (Navy / Amber tinted).
 */
import React from 'react';
import { AlertTriangle, ArrowRight, Check, ChevronRight } from 'lucide-react';
import { cx } from './deliveryModel';

function blockerText(blocker) {
  if (!blocker) return 'Readiness check';
  if (typeof blocker === 'string') return blocker;
  return blocker.label || blocker.message || blocker.code || String(blocker);
}

export default function DeliveryNextStepsRail({
  steps = [],
  readiness,
  readinessError,
  delivered,
  onOpenTab = null,
}) {
  const blockers = Array.isArray(readiness?.blockers) ? readiness.blockers : [];

  return (
    <section
      data-testid="delivery-next-steps-rail"
      className="min-w-0 rounded-2xl border border-[#E2E8F0] bg-gradient-to-br from-[#0B1E3B] via-[#0F2949] to-[#14325B] p-4 text-white shadow-sm sm:p-5"
    >
      <div className="flex items-center gap-2.5">
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#F59E0B]/20 text-[#F59E0B]">
          <ArrowRight size={16} aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <h3 className="text-[14px] font-bold leading-tight text-white">Next steps</h3>
          <p className="mt-0.5 text-[11px] text-white/60">Guided actions for this delivery</p>
        </div>
      </div>

      <ol className="mt-3 space-y-2">
        {steps.map((step) => {
          const iconTone = step.tone === 'emerald'
            ? 'bg-[#10B981]/25 text-[#6EE7B7]'
            : step.tone === 'red'
              ? 'bg-[#EF4444]/25 text-[#FCA5A5]'
              : 'bg-[#F59E0B]/20 text-[#FCD34D]';
          return (
            <li
              key={step.key}
              className="flex items-start gap-2 rounded-xl border border-white/10 bg-white/[0.06] px-2.5 py-2"
            >
              <span className={cx('mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full', iconTone)} aria-hidden="true">
                {step.tone === 'emerald' ? (
                  <Check size={10} strokeWidth={3} />
                ) : (
                  <AlertTriangle size={10} />
                )}
              </span>
              <div className="min-w-0">
                <p className="break-words text-[12px] font-semibold text-white">{step.title}</p>
                <p className="mt-0.5 break-words text-[11px] leading-snug text-white/60">{step.detail}</p>
              </div>
            </li>
          );
        })}
      </ol>

      {readinessError ? (
        <div className="mt-3 flex items-start gap-2 rounded-xl border border-[#FCA5A5]/40 bg-[#FEF2F2] px-3 py-2 text-[11px] font-semibold leading-snug text-[#B91C1C]">
          <AlertTriangle size={13} className="mt-0.5 shrink-0" aria-hidden="true" />
          Server readiness could not be verified: {readinessError}
        </div>
      ) : readiness?.ready ? (
        <div className="mt-3 rounded-xl border border-[#6EE7B7]/30 bg-[#ECFDF5] px-3 py-2 text-[11px] font-semibold leading-snug text-[#065F46]">
          Server readiness clear — delivery can be marked delivered.
        </div>
      ) : readiness && blockers.length ? (
        <div className="mt-3 rounded-xl border border-[#FDE68A] bg-[#FEF3C7] px-3 py-2 text-[#92400E]">
          <p className="text-[10px] font-bold uppercase tracking-[0.12em]">Server blockers</p>
          <ul className="mt-1 space-y-1">
            {blockers.map((blocker, index) => (
              <li key={blocker?.code || index} className="flex gap-1.5 text-[11px] leading-snug">
                <span aria-hidden="true">•</span>
                <span className="min-w-0 break-words">{blockerText(blocker)}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <div className="mt-3 rounded-xl border border-white/10 bg-white/[0.06] px-3 py-2 text-[11px] leading-snug text-white/65">
          Server readiness will be checked when you mark delivered.
        </div>
      )}

      {delivered && typeof onOpenTab === 'function' ? (
        <button
          type="button"
          onClick={() => onOpenTab('pod')}
          className="mt-3 inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-[#F59E0B] px-3 py-2 text-[12px] font-bold text-white transition hover:bg-[#D97706]"
        >
          Open POD &amp; completion
          <ChevronRight size={14} aria-hidden="true" />
        </button>
      ) : null}
    </section>
  );
}
