/**
 * ItemizedQuoteCalculator — Section B of the Hire & Quote drawer.
 * Base Freight + Waiting (₹100/day stepper) + Additional Charges = Final
 * Quote. Presentational: the drawer owns state because the same totals
 * drive the submit CTA label. The server recomputes authoritatively.
 */

import { Minus, Plus } from 'lucide-react';
import { formatINR } from '../../../utils/priceMeterMath';

export const WAITING_RATE_PER_DAY_INR = 100;

export function computeQuoteTotals({ baseFreightInr, waitingDays, additionalChargeInr }) {
  const base = Math.max(0, Math.round(Number(baseFreightInr) || 0));
  const days = Math.max(0, Math.round(Number(waitingDays) || 0));
  const additional = Math.max(0, Math.round(Number(additionalChargeInr) || 0));
  const waitingChargeInr = days * WAITING_RATE_PER_DAY_INR;
  return {
    baseFreightInr: base,
    waitingDays: days,
    waitingChargeInr,
    additionalChargeInr: additional,
    finalQuoteInr: base + waitingChargeInr + additional,
  };
}

function MoneyInput({ label, value, onChange, placeholder, hint }) {
  return (
    <label className="block">
      <span className="text-[10.5px] font-bold uppercase tracking-[0.12em] text-slate-500">{label}</span>
      <input
        value={value}
        onChange={(event) => onChange(event.target.value.replace(/[^\d]/g, ''))}
        inputMode="numeric"
        placeholder={placeholder}
        className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm tabular-nums text-[#061F40] outline-none focus:border-amber-400 focus:ring-2 focus:ring-amber-100"
      />
      {hint ? <span className="mt-0.5 block text-[10.5px] text-slate-400">{hint}</span> : null}
    </label>
  );
}

export default function ItemizedQuoteCalculator({
  baseFreightInr,
  onBaseFreightChange,
  waitingDays,
  onWaitingDaysChange,
  additionalChargeInr,
  onAdditionalChargeChange,
  additionalChargeNote,
  onAdditionalChargeNoteChange,
  customerOfferInr,
}) {
  const totals = computeQuoteTotals({ baseFreightInr, waitingDays, additionalChargeInr });
  const setDays = (next) => onWaitingDaysChange(String(Math.max(0, Math.round(Number(next) || 0))));

  return (
    <div className="space-y-3">
      <div className="grid gap-2 sm:grid-cols-2">
        <MoneyInput
          label="Base Freight (₹)"
          value={baseFreightInr}
          onChange={onBaseFreightChange}
          placeholder="4400"
          hint={
            customerOfferInr
              ? `Pre-filled from your customer's offer of ${formatINR(customerOfferInr)}`
              : 'Pre-filled from the customer offer when available'
          }
        />
        <MoneyInput
          label="Additional Charges (₹)"
          value={additionalChargeInr}
          onChange={onAdditionalChargeChange}
          placeholder="0"
        />
      </div>

      <label className="block">
        <span className="text-[10.5px] font-bold uppercase tracking-[0.12em] text-slate-500">
          Additional charge note
        </span>
        <input
          value={additionalChargeNote}
          onChange={(event) => onAdditionalChargeNoteChange(event.target.value.slice(0, 160))}
          placeholder="e.g. Loading labour, toll advance…"
          maxLength={160}
          className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-[#061F40] outline-none focus:border-amber-400 focus:ring-2 focus:ring-amber-100"
        />
      </label>

      {/* Waiting stepper — ₹100/day, exactly as computed server-side. */}
      <div className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5">
        <div>
          <p className="text-[10.5px] font-bold uppercase tracking-[0.12em] text-slate-500">
            Waiting Days × ₹100/day
          </p>
          <p className="text-[11px] text-slate-500">
            {totals.waitingDays > 0
              ? `${totals.waitingDays} day(s) = ${formatINR(totals.waitingChargeInr)}`
              : 'No waiting charge yet — add a day for +₹100'}
          </p>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            aria-label="Decrease waiting days"
            onClick={() => setDays(totals.waitingDays - 1)}
            disabled={totals.waitingDays === 0}
            className="rounded-lg border border-slate-300 bg-white p-1.5 text-slate-600 transition hover:border-slate-400 disabled:opacity-40"
          >
            <Minus className="h-4 w-4" aria-hidden="true" />
          </button>
          <span className="min-w-[2.5rem] text-center text-[15px] font-bold tabular-nums text-[#061F40]">
            {totals.waitingDays}
          </span>
          <button
            type="button"
            aria-label="Increase waiting days"
            onClick={() => setDays(totals.waitingDays + 1)}
            className="rounded-lg border border-slate-300 bg-white p-1.5 text-slate-600 transition hover:border-slate-400"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Live itemized breakdown */}
      <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 px-3 py-2.5 text-[12.5px]">
        <div className="flex justify-between py-0.5 text-slate-700">
          <span>Base Freight</span>
          <span className="tabular-nums">{formatINR(totals.baseFreightInr)}</span>
        </div>
        {totals.waitingChargeInr > 0 ? (
          <div className="flex justify-between py-0.5 text-slate-700">
            <span>Waiting ({totals.waitingDays} × ₹100/day)</span>
            <span className="tabular-nums">{formatINR(totals.waitingChargeInr)}</span>
          </div>
        ) : null}
        {totals.additionalChargeInr > 0 ? (
          <div className="flex justify-between py-0.5 text-slate-700">
            <span>Additional{additionalChargeNote ? ` — ${additionalChargeNote}` : ''}</span>
            <span className="tabular-nums">{formatINR(totals.additionalChargeInr)}</span>
          </div>
        ) : null}
        <div className="mt-1 flex items-baseline justify-between border-t border-emerald-200 pt-1.5">
          <span className="font-bold text-[#061F40]">Final Quote to Customer</span>
          <span className="text-[17px] font-extrabold tabular-nums text-[#061F40]">
            {formatINR(totals.finalQuoteInr)}
          </span>
        </div>
      </div>
    </div>
  );
}
