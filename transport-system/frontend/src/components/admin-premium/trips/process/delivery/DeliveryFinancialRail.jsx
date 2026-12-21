/**
 * DeliveryFinancialRail.jsx — Live Financial Summary (Teal accent).
 */
import React from 'react';
import { Wallet } from 'lucide-react';
import DeliveryCard from './DeliveryCard';
import { TONE_CLASSES, cx, humanStatus, inr, inrOrZero } from './deliveryModel';

function MoneyRow({ label, value, emphasis = false, tone = 'default' }) {
  return (
    <div className="flex items-baseline justify-between gap-3 py-1.5">
      <span className="min-w-0 text-[11.5px] text-slate-600">{label}</span>
      <span
        className={cx(
          'shrink-0 text-right tabular-nums',
          emphasis ? 'text-[13px] font-bold' : 'text-[12px] font-semibold',
          tone === 'red'
            ? 'text-[#B91C1C]'
            : tone === 'emerald'
              ? 'text-[#047857]'
              : 'text-[#0B1E3B]',
        )}
      >
        {value}
      </span>
    </div>
  );
}

export default function DeliveryFinancialRail({ view }) {
  const balance = view?.balanceDue;
  const balanceTone = balance === null || balance === undefined
    ? 'default'
    : balance > 0
      ? 'red'
      : 'emerald';
  const paymentLabel = view?.paymentStatus ? humanStatus(view.paymentStatus) : null;
  const paymentTone = paymentLabel
    ? String(view.paymentStatus).toUpperCase() === 'PAID'
      ? 'emerald'
      : 'amber'
    : 'slate';

  return (
    <DeliveryCard
      title="Live Financial Summary"
      subtitle="Trip balances and payouts"
      icon={Wallet}
      accent="teal"
      testId="delivery-financial-rail"
      badge={
        paymentLabel ? (
          <span className={cx('inline-flex items-center rounded-full px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.06em]', (TONE_CLASSES[paymentTone] || TONE_CLASSES.teal).chip)}>
            {paymentLabel}
          </span>
        ) : null
      }
    >
      <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-1.5">
        <p className="pt-1 text-[9.5px] font-bold uppercase tracking-[0.14em] text-[#0F766E]">
          Customer
        </p>
        <div className="divide-y divide-[#E2E8F0]/70">
          <MoneyRow label="Freight" value={inr(view?.freight)} />
          <MoneyRow label="Additional charges (customer)" value={inrOrZero(view?.additionalCustomer)} />
          <MoneyRow label="Invoice total" value={inr(view?.invoiceTotal)} />
          <MoneyRow label="Collected" value={inrOrZero(view?.received)} />
          <MoneyRow label="Balance due" value={inr(balance)} emphasis tone={balanceTone} />
        </div>
      </div>

      <div className="mt-2 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-1.5">
        <p className="pt-1 text-[9.5px] font-bold uppercase tracking-[0.14em] text-[#0F766E]">
          Payouts
        </p>
        <div className="divide-y divide-[#E2E8F0]/70">
          <MoneyRow label="Vendor additional charges" value={inrOrZero(view?.additionalVendor)} />
          <MoneyRow label="Owner share" value={inr(view?.ownerShare)} />
          <MoneyRow label="Owner paid" value={view?.ownerPaid === null ? '—' : inrOrZero(view?.ownerPaid)} />
          <MoneyRow
            label="Owner due"
            value={inr(view?.ownerDue)}
            tone={view?.ownerDue > 0 ? 'red' : view?.ownerDue === 0 ? 'emerald' : 'default'}
          />
          <MoneyRow label="Driver agreed pay" value={inr(view?.driverAgreedPay)} />
          <MoneyRow
            label="Driver due"
            value={inr(view?.driverDue)}
            tone={view?.driverDue > 0 ? 'red' : view?.driverDue === 0 ? 'emerald' : 'default'}
          />
        </div>
      </div>

      {!view?.hasFinancials ? (
        <p className="mt-2 text-[10.5px] leading-snug text-slate-500">
          Canonical trip financials could not be loaded; billing figures come from the
          dispatch workspace only.
        </p>
      ) : null}
    </DeliveryCard>
  );
}
