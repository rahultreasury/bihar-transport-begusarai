/**
 * DeliveryChecklistRail.jsx — live delivery checklist rail card.
 *
 * Rows are derived in real time from the loaded delivery facts + the local
 * draft (received figures, condition). The server readiness report from
 * GET /trips/:id/delivery/readiness is shown underneath so the operator can
 * see exactly what the backend will check when Mark Delivered is pressed.
 */
import React from 'react';
import { AlertTriangle, Check, ShieldCheck } from 'lucide-react';
import DeliveryCard from './DeliveryCard';
import { TONE_CLASSES, cx } from './deliveryModel';

function blockerText(blocker) {
  if (!blocker) return 'Readiness check';
  if (typeof blocker === 'string') return blocker;
  return blocker.label || blocker.message || blocker.code || String(blocker);
}

export default function DeliveryChecklistRail({
  rows = [],
  readiness,
  readinessError,
  majorVariance = false,
}) {
  const total = rows.length || 5;
  const doneCount = rows.filter((row) => row.done).length;
  const pct = total ? Math.round((doneCount / total) * 100) : 0;

  let accent = 'amber';
  if (readinessError || majorVariance) accent = 'red';
  else if (doneCount === total && readiness?.ready !== false) accent = 'emerald';
  const tone = TONE_CLASSES[accent] || TONE_CLASSES.amber;
  const blockers = Array.isArray(readiness?.blockers) ? readiness.blockers : [];

  return (
    <DeliveryCard
      title="Delivery checklist"
      subtitle="Live stage readiness"
      icon={ShieldCheck}
      accent={accent}
      testId="delivery-checklist-rail"
      badge={
        <span className={cx('inline-flex items-center rounded-full px-2.5 py-1 text-[10.5px] font-bold tabular-nums', tone.chip)}>
          {doneCount}/{total} done
        </span>
      }
    >
      <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#E2E8F0]" aria-hidden="true">
        <div
          className={cx('h-full rounded-full transition-all duration-300', tone.bar)}
          style={{ width: `${pct}%` }}
        />
      </div>

      <ul className="mt-3 space-y-2">
        {rows.map((row) => (
          <li
            key={row.key}
            className="flex items-start gap-2.5 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 py-2"
          >
            <span
              className={cx(
                'mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border',
                row.done
                  ? 'border-[#10B981] bg-[#10B981] text-white'
                  : 'border-[#CBD5E1] bg-white text-transparent',
              )}
              aria-hidden="true"
            >
              <Check size={10} strokeWidth={3} />
            </span>
            <div className="min-w-0 flex-1">
              <p className={cx('text-[12px] font-semibold', row.done ? 'text-[#0B1E3B]' : 'text-slate-700')}>
                {row.label}
              </p>
              <p
                className={cx(
                  'mt-0.5 break-words text-[11px] leading-snug',
                  row.warn ? 'text-[#92400E]' : 'text-slate-500',
                )}
              >
                {row.detail}
              </p>
            </div>
          </li>
        ))}
      </ul>

      {readinessError ? (
        <div className="mt-3 flex items-start gap-2 rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 text-[11px] font-semibold leading-snug text-[#B91C1C]">
          <AlertTriangle size={13} className="mt-0.5 shrink-0" aria-hidden="true" />
          Readiness could not be verified: {readinessError}
        </div>
      ) : readiness ? (
        readiness.ready ? (
          <div className="mt-3 rounded-xl border border-[#A7F3D0] bg-[#ECFDF5] px-3 py-2 text-[11px] font-semibold text-[#047857]">
            Server readiness clear — the backend will accept Mark Delivered.
          </div>
        ) : (
          <div className="mt-3 rounded-xl border border-[#FDE68A] bg-[#FFFBEB] px-3 py-2 text-[#92400E]">
            <p className="text-[10px] font-bold uppercase tracking-[0.12em]">
              Server blockers ({blockers.length})
            </p>
            {blockers.length ? (
              <ul className="mt-1 space-y-1">
                {blockers.map((blocker, index) => (
                  <li key={blocker?.code || index} className="flex gap-1.5 text-[11px] leading-snug">
                    <span aria-hidden="true">•</span>
                    <span className="min-w-0 break-words">{blockerText(blocker)}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-1 text-[11px] leading-snug">Delivery readiness is not clear yet.</p>
            )}
          </div>
        )
      ) : (
        <div className="mt-3 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 text-[11px] leading-snug text-slate-500">
          Server readiness will be checked when you mark delivered.
        </div>
      )}
    </DeliveryCard>
  );
}
