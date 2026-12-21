import React from 'react';

/**
 * Stage pill with a status dot and optional 3px mini progress bar.
 * The normalized `order` already carries its semantic stage palette
 * (`order.stage.{label,bg,text,dot,tone}`), resolved by orderView.js.
 */
export default function OrderStagePill({
  order,
  showProgress = false,
  align = 'start',
  className = '',
  barClassName = 'w-24',
  trackClassName = 'bg-slate-200/70',
}) {
  if (!order?.stage) return null;
  const { stage } = order;
  const label = stage.label || '—';
  const tooltip = order.blockedReason
    ? `${label} — ${order.blockedReason}`
    : `${label} · ${order.progressPct ?? 0}% through lifecycle`;

  return (
    <div
      className={`min-w-0 ${align === 'end' ? 'flex flex-col items-end' : ''} ${className}`}
      title={tooltip}
    >
      <span
        className="inline-flex max-w-full items-center gap-1.5 whitespace-nowrap rounded-full border px-2 py-0.5 text-[11px] font-semibold leading-4"
        style={{ backgroundColor: stage.bg, color: stage.text, borderColor: stage.border }}
      >
        <span
          className="h-1.5 w-1.5 shrink-0 rounded-full"
          style={{ backgroundColor: stage.dot }}
          aria-hidden="true"
        />
        <span className="truncate">{label}</span>
      </span>
      {showProgress ? (
        <div
          className={`mt-1.5 h-[3px] overflow-hidden rounded-full ${trackClassName} ${barClassName}`}
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={order.progressPct ?? 0}
          aria-label={`${label} progress`}
        >
          <div
            className="h-full rounded-full transition-all duration-300"
            style={{
              width: `${Math.min(100, Math.max(4, order.progressPct ?? 0))}%`,
              backgroundColor: stage.dot,
            }}
          />
        </div>
      ) : null}
    </div>
  );
}
