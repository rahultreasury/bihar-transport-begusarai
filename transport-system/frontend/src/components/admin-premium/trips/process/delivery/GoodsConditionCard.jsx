/**
 * GoodsConditionCard.jsx — Goods condition & shortage.
 *
 * The received quantity/weight are real persisted fields when submitted with
 * the POD (POST /trips/:id/pod → delivered_quantity / delivered_weight_kg).
 * The condition dropdowns, fine and reason are honest local-only draft fields:
 * the current schema has no columns for them and no endpoint writes them.
 */
import React from 'react';
import { Package } from 'lucide-react';
import DeliveryCard from './DeliveryCard';
import {
  TONE_CLASSES,
  cx,
  fmtQuantity,
  fmtVariance,
  fmtWeight,
  inputBase,
} from './deliveryModel';

const SELECT_FIELDS = [
  { key: 'breakage', label: 'Breakage' },
  { key: 'excess', label: 'Excess' },
  { key: 'shortage', label: 'Shortage' },
  { key: 'damage', label: 'Damage' },
];

const OPTIONS = [
  { value: '', label: 'Select…' },
  { value: 'none', label: 'No issue' },
  { value: 'minor', label: 'Minor' },
  { value: 'major', label: 'Major' },
];

export default function GoodsConditionCard({
  receivedQuantity,
  onReceivedQuantityChange,
  receivedWeight,
  onReceivedWeightChange,
  quantityUnit,
  plannedQuantity,
  plannedUnit,
  loadedQuantity,
  loadedWeight,
  baselineQuantity,
  baselineWeight,
  baselineLabel,
  condition,
  onConditionChange,
  conditionState,
}) {
  const accent = conditionState.tone === 'red'
    ? 'red'
    : conditionState.tone === 'emerald'
      ? 'emerald'
      : 'amber';
  const tone = TONE_CLASSES[accent];

  return (
    <DeliveryCard
      title="Goods condition & shortage"
      subtitle="Received quantity, weight and condition at handover"
      icon={Package}
      accent={accent}
      testId="goods-condition-card"
      badge={
        <span
          className={cx(
            'inline-flex items-center rounded-full px-2.5 py-1 text-[10.5px] font-bold uppercase tracking-[0.06em]',
            tone.chip,
          )}
          data-testid="goods-condition-status"
        >
          {conditionState.label}
        </span>
      }
    >
      <div className="flex flex-wrap gap-x-4 gap-y-1 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 text-[11px] text-slate-600">
        <span>
          Planned:{' '}
          <span className="font-semibold text-[#0B1E3B] tabular-nums">
            {fmtQuantity(plannedQuantity, plannedUnit || quantityUnit)}
          </span>
        </span>
        <span>
          Loaded:{' '}
          <span className="font-semibold text-[#0B1E3B] tabular-nums">
            {fmtQuantity(loadedQuantity, quantityUnit)} · {fmtWeight(loadedWeight)}
          </span>
        </span>
        <span>
          Variance baseline:{' '}
          <span className="font-semibold text-[#0B1E3B]">{baselineLabel}</span>
        </span>
      </div>

      <div className="mt-3 grid grid-cols-2 gap-3">
        <label className="block">
          <span className="text-[10px] font-bold uppercase tracking-[0.12em] text-slate-500">
            Received quantity{quantityUnit ? ` (${quantityUnit})` : ''}
          </span>
          <input
            type="number"
            inputMode="decimal"
            min="0"
            step="any"
            aria-label="Received quantity"
            value={receivedQuantity ?? ''}
            onChange={(e) => onReceivedQuantityChange(e.target.value)}
            placeholder="—"
            className={cx(inputBase, 'mt-1 bg-[#F8FAFC] tabular-nums focus:bg-white')}
          />
        </label>
        <label className="block">
          <span className="text-[10px] font-bold uppercase tracking-[0.12em] text-slate-500">
            Received weight (kg)
          </span>
          <input
            type="number"
            inputMode="decimal"
            min="0"
            step="any"
            aria-label="Received weight (kg)"
            value={receivedWeight ?? ''}
            onChange={(e) => onReceivedWeightChange(e.target.value)}
            placeholder="—"
            className={cx(inputBase, 'mt-1 bg-[#F8FAFC] tabular-nums focus:bg-white')}
          />
        </label>
      </div>

      <div className="mt-2 flex flex-wrap gap-1.5">
        <span
          className={cx(
            'inline-flex items-center rounded-full px-2.5 py-0.5 text-[10.5px] font-semibold tabular-nums',
            conditionState.qtyVariance !== null && conditionState.qtyVariance !== 0
              ? conditionState.qtyVariance < 0
                ? 'bg-[#FEF2F2] text-[#B91C1C]'
                : 'bg-[#FEF3C7] text-[#92400E]'
              : 'bg-[#ECFDF5] text-[#047857]',
          )}
        >
          Qty variance: {fmtVariance(conditionState.qtyVariance, quantityUnit)}
        </span>
        <span
          className={cx(
            'inline-flex items-center rounded-full px-2.5 py-0.5 text-[10.5px] font-semibold tabular-nums',
            conditionState.weightVariance !== null && conditionState.weightVariance !== 0
              ? conditionState.weightVariance < 0
                ? 'bg-[#FEF2F2] text-[#B91C1C]'
                : 'bg-[#FEF3C7] text-[#92400E]'
              : 'bg-[#ECFDF5] text-[#047857]',
          )}
        >
          Weight variance: {fmtVariance(conditionState.weightVariance, 'kg')}
        </span>
        {baselineQuantity === null && baselineWeight === null ? (
          <span className="inline-flex items-center rounded-full bg-[#F8FAFC] px-2.5 py-0.5 text-[10.5px] text-slate-500">
            No loaded/planned baseline recorded
          </span>
        ) : null}
      </div>

      <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {SELECT_FIELDS.map((field) => (
          <label key={field.key} className="block">
            <span className="text-[10px] font-bold uppercase tracking-[0.12em] text-slate-500">
              {field.label}
            </span>
            <select
              aria-label={field.label}
              value={condition[field.key] ?? ''}
              onChange={(e) => onConditionChange(field.key, e.target.value)}
              className={cx(inputBase, 'mt-1 bg-white pr-1.5')}
            >
              {OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </label>
        ))}
      </div>

      <div className="mt-3 grid gap-3 sm:grid-cols-[minmax(0,180px)_minmax(0,1fr)]">
        <label className="block">
          <span className="text-[10px] font-bold uppercase tracking-[0.12em] text-slate-500">
            Fine / recovery amount
          </span>
          <input
            type="number"
            inputMode="decimal"
            min="0"
            step="any"
            aria-label="Fine amount"
            value={condition.fineAmount ?? ''}
            onChange={(e) => onConditionChange('fineAmount', e.target.value)}
            placeholder="0"
            className={cx(inputBase, 'mt-1 bg-[#F8FAFC] tabular-nums focus:bg-white')}
          />
        </label>
        <label className="block">
          <span className="text-[10px] font-bold uppercase tracking-[0.12em] text-slate-500">
            Reason / condition note
          </span>
          <textarea
            rows={2}
            aria-label="Condition reason"
            value={condition.reason ?? ''}
            onChange={(e) => onConditionChange('reason', e.target.value)}
            placeholder="Describe breakage, shortage or handling notes"
            className={cx(inputBase, 'mt-1 h-auto resize-y bg-[#F8FAFC] py-2 focus:bg-white')}
          />
        </label>
      </div>

      <p className="mt-3 rounded-xl border border-[#FDE68A] bg-[#FFFBEB] px-3 py-2 text-[11px] leading-snug text-[#92400E]">
        <span className="font-bold">Draft-only fields:</span> condition dropdowns, fine and
        reason have no backend columns yet, so they stay in this browser draft. Received
        quantity and weight are saved with the POD record.
      </p>
    </DeliveryCard>
  );
}
