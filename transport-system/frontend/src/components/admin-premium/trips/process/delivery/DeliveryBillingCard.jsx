/**
 * DeliveryBillingCard.jsx — Billing & balances (Teal accent).
 */
import React from 'react';
import { Receipt } from 'lucide-react';
import DeliveryCard from './DeliveryCard';
import { TONE_CLASSES, cx, dash, humanStatus, inr, inrOrZero } from './deliveryModel';

function Chip({ tone, children }) {
  const cls = (TONE_CLASSES[tone] || TONE_CLASSES.teal).chip;
  return (
    <span className={cx('inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.06em]', cls)}>
      {children}
    </span>
  );
}

export default function DeliveryBillingCard({ view }) {
  const balance = view?.balanceDue;
  const balanceTone = balance === null || balance === undefined
    ? 'slate'
    : balance > 0
      ? 'red'
      : 'emerald';

  return (
    <DeliveryCard
      title="Billing & balances"
      subtitle="Invoice and customer ledger"
      icon={Receipt}
      accent="teal"
      testId="delivery-billing-card"
      className="h-full"
      badge={
        <Chip tone={view?.billingStatus === 'BILLED' ? 'teal' : 'amber'}>
          {humanStatus(view?.billingStatus || 'UNBILLED')}
        </Chip>
      }
    >
      <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-slate-500">Customer</p>
            <p className="mt-0.5 break-words text-[12.5px] font-semibold text-[#0B1E3B]">
              {dash(view?.customerName)}
            </p>
          </div>
          <div className="min-w-0 text-left sm:text-right">
            <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-slate-500">Invoice</p>
            <p className="mt-0.5 break-words text-[12.5px] font-semibold text-[#0B1E3B] tabular-nums">
              {view?.invoiceNumber || 'Not linked'}
            </p>
          </div>
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          {view?.invoiceStatus ? <Chip tone="teal">{humanStatus(view.invoiceStatus)}</Chip> : null}
          {view?.paymentStatus ? (
            <Chip tone={String(view.paymentStatus).toUpperCase() === 'PAID' ? 'emerald' : 'amber'}>
              {humanStatus(view.paymentStatus)}
            </Chip>
          ) : null}
          {!view?.invoiceStatus && !view?.paymentStatus ? (
            <span className="text-[11px] text-slate-400">No invoice status recorded</span>
          ) : null}
        </div>
      </div>

      <dl className="mt-3 grid grid-cols-2 gap-2">
        <div className="min-w-0 rounded-xl border border-[#E2E8F0] bg-[#F0FDFA] px-3 py-2.5">
          <dt className="text-[10px] font-bold uppercase tracking-[0.1em] text-[#0F766E]">Freight</dt>
          <dd className="mt-0.5 break-words text-[14px] font-bold text-[#0B1E3B] tabular-nums">
            {inr(view?.freight)}
          </dd>
        </div>
        <div className="min-w-0 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2.5">
          <dt className="text-[10px] font-bold uppercase tracking-[0.1em] text-slate-500">Invoice total</dt>
          <dd className="mt-0.5 break-words text-[14px] font-bold text-[#0B1E3B] tabular-nums">
            {inr(view?.invoiceTotal)}
          </dd>
        </div>
        <div className="min-w-0 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2.5">
          <dt className="text-[10px] font-bold uppercase tracking-[0.1em] text-slate-500">Received</dt>
          <dd className="mt-0.5 break-words text-[14px] font-bold text-[#0B1E3B] tabular-nums">
            {inrOrZero(view?.received)}
          </dd>
        </div>
        <div
          className={cx(
            'min-w-0 rounded-xl border px-3 py-2.5',
            balanceTone === 'red'
              ? 'border-[#FECACA] bg-[#FEF2F2]'
              : balanceTone === 'emerald'
                ? 'border-[#A7F3D0] bg-[#ECFDF5]'
                : 'border-[#E2E8F0] bg-[#F8FAFC]',
          )}
        >
          <dt
            className={cx(
              'text-[10px] font-bold uppercase tracking-[0.1em]',
              balanceTone === 'red'
                ? 'text-[#B91C1C]'
                : balanceTone === 'emerald'
                  ? 'text-[#047857]'
                  : 'text-slate-500',
            )}
          >
            Balance due
          </dt>
          <dd
            className={cx(
              'mt-0.5 break-words text-[14px] font-bold tabular-nums',
              balanceTone === 'red'
                ? 'text-[#B91C1C]'
                : balanceTone === 'emerald'
                  ? 'text-[#047857]'
                  : 'text-[#0B1E3B]',
            )}
          >
            {inr(balance)}
          </dd>
        </div>
      </dl>

      {view?.note ? (
        <p className="mt-2.5 text-[11px] leading-snug text-slate-500">{view.note}</p>
      ) : null}
    </DeliveryCard>
  );
}
