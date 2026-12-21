/**
 * DeliveryCard.jsx — shared white card shell for the Delivery workspace.
 *
 * White cards use `1px solid #E2E8F0`, rounded-2xl, with a semantic 4px top
 * border and a soft icon chip. Colours are the exact design tokens (arbitrary
 * hex classes) because the repo's Tailwind config remaps the named palette.
 */
import React from 'react';
import { TONE_CLASSES, cx } from './deliveryModel';

export default function DeliveryCard({
  title,
  subtitle,
  icon: Icon,
  accent = 'slate',
  badge = null,
  children,
  className = '',
  testId,
}) {
  const tone = TONE_CLASSES[accent] || TONE_CLASSES.slate;
  return (
    <section
      data-testid={testId}
      className={cx(
        'min-w-0 rounded-2xl border border-[#E2E8F0] border-t-4 bg-white p-4 shadow-sm sm:p-5',
        tone.border,
        className,
      )}
    >
      <header className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex min-w-0 items-start gap-2.5">
          {Icon ? (
            <span className={cx('flex h-8 w-8 shrink-0 items-center justify-center rounded-lg', tone.icon)}>
              <Icon size={16} aria-hidden="true" />
            </span>
          ) : null}
          <div className="min-w-0">
            <h3 className="text-[14px] font-bold leading-tight text-[#0B1E3B]">{title}</h3>
            {subtitle ? (
              <p className="mt-0.5 text-[11.5px] leading-snug text-slate-500">{subtitle}</p>
            ) : null}
          </div>
        </div>
        {badge ? <div className="shrink-0">{badge}</div> : null}
      </header>
      <div className="mt-3.5">{children}</div>
    </section>
  );
}

export function InfoField({ label, value, mono = false, className = '' }) {
  return (
    <div className={cx('min-w-0', className)}>
      <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-slate-500">{label}</p>
      <p
        className={cx(
          'mt-0.5 break-words text-[12.5px] font-semibold text-[#0B1E3B]',
          mono && 'tabular-nums',
        )}
      >
        {value ?? '—'}
      </p>
    </div>
  );
}
