/**
 * PodStatusRail.jsx — right-hand POD status + trip details + automatic rules.
 *
 * `PodStatusRail` is the primary action rail: live delivery/POD/trip statuses
 * and the server-gated Complete trip CTA. `PodTripDetailsRail` and
 * `PodRulesRail` are exported alongside it and follow the same card language.
 */
import React from 'react';
import {
  BadgeInfo,
  CheckCircle2,
  Info,
  Loader2,
  ShieldCheck,
  Truck,
} from 'lucide-react';
import DeliveryCard from '../delivery/DeliveryCard';
import {
  cx,
  dash,
  fmtDateTime,
  humanStatus,
  inrOrZero,
  normalizeNumber,
  podStatusText,
  staffLabelFor,
  textOrNotLinked,
} from './podModel';

const PILL_TONES = Object.freeze({
  emerald: 'border-[#A7F3D0] bg-[#ECFDF5] text-[#047857]',
  amber: 'border-[#FDE68A] bg-[#FEF3C7] text-[#92400E]',
  indigo: 'border-[#C7D2FE] bg-[#EEF2FF] text-[#4338CA]',
  red: 'border-[#FECACA] bg-[#FEF2F2] text-[#B91C1C]',
  slate: 'border-[#E2E8F0] bg-[#F8FAFC] text-slate-600',
});

function RailRow({ label, value, tone = 'text-[#0B1E3B]' }) {
  return (
    <div className="flex items-center justify-between gap-3 border-b border-[#E2E8F0] py-2 last:border-b-0">
      <dt className="text-[10px] font-bold uppercase tracking-[0.1em] text-slate-500">
        {label}
      </dt>
      <dd
        className={cx(
          'min-w-0 break-words text-right text-[12px] font-bold tabular-nums',
          tone,
        )}
      >
        {value ?? '—'}
      </dd>
    </div>
  );
}

export default function PodStatusRail({
  trip,
  podState,
  podDisplay,
  gate,
  busy = null,
  onComplete,
}) {
  const status = gate?.status || String(trip?.status || '').trim().toUpperCase();
  const completed = Boolean(gate?.completed || status === 'COMPLETED');
  const cancelled = Boolean(gate?.cancelled || status === 'CANCELLED');
  const delivered = Boolean(gate?.delivered);
  const required = Boolean(podState?.required);
  const verified = Boolean(podState?.verified);
  const rejected = Boolean(podState?.rejected);
  const completing = busy === 'complete';
  const canComplete = Boolean(gate?.canComplete) && !busy;

  const accent = podDisplay?.tone || 'amber';
  const pillTone = PILL_TONES[accent] || PILL_TONES.amber;

  let helper;
  if (completed) helper = 'Trip is completed — POD and completion actions are closed.';
  else if (gate?.blockReason) helper = gate.blockReason;
  else helper = 'POD requirements are satisfied. Review the billing balance before completing.';

  return (
    <DeliveryCard
      title="POD status"
      subtitle="Delivery-to-completion gates"
      icon={ShieldCheck}
      accent={accent}
      testId="pod-status-rail"
      badge={
        <span
          className={cx(
            'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.06em]',
            pillTone,
          )}
        >
          <span className="h-1.5 w-1.5 rounded-full bg-current" aria-hidden="true" />
          {podDisplay?.label || 'POD Pending'}
        </span>
      }
    >
      <dl className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-1">
        <RailRow
          label="Delivery"
          value={delivered ? 'Delivered' : 'Pending'}
          tone={delivered ? 'text-[#047857]' : 'text-[#92400E]'}
        />
        <RailRow
          label="POD required"
          value={required ? 'Yes' : 'No'}
          tone={required ? 'text-[#4338CA]' : 'text-slate-600'}
        />
        <RailRow
          label="POD status"
          value={podStatusText(podState)}
          tone={
            !required
              ? 'text-slate-600'
              : verified
                ? 'text-[#047857]'
                : rejected
                  ? 'text-[#B91C1C]'
                  : 'text-[#92400E]'
          }
        />
        <RailRow
          label="Trip status"
          value={humanStatus(status)}
          tone={
            completed
              ? 'text-[#047857]'
              : cancelled
                ? 'text-[#B91C1C]'
                : 'text-[#0B1E3B]'
          }
        />
      </dl>

      <div className="mt-3">
        {completed ? (
          <span className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-[#10B981] px-4 py-2 text-[12px] font-bold text-white shadow-sm">
            <CheckCircle2 size={14} aria-hidden="true" />
            Completed
          </span>
        ) : (
          <button
            type="button"
            onClick={onComplete}
            disabled={!canComplete || cancelled}
            className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-[#2563EB] px-4 py-2 text-[12px] font-bold text-white shadow-sm transition hover:bg-[#1D4ED8] disabled:cursor-not-allowed disabled:bg-[#CBD5E1] disabled:text-slate-600 disabled:shadow-none"
          >
            {completing ? (
              <Loader2 size={14} className="animate-spin" aria-hidden="true" />
            ) : (
              <CheckCircle2 size={14} aria-hidden="true" />
            )}
            {completing ? 'Completing…' : 'Complete trip'}
          </button>
        )}
        <p
          className={cx(
            'mt-1.5 text-[10.5px] leading-snug',
            completed || gate?.canComplete ? 'text-slate-500' : 'font-medium text-[#92400E]',
          )}
        >
          {helper}
        </p>
      </div>
    </DeliveryCard>
  );
}

export function PodTripDetailsRail({
  trip,
  delivery = null,
  dispatchWorkspace = null,
  podDoc = null,
  podState = null,
  financialView = null,
  staffOptions = [],
  delivered = false,
  deliveredAt = null,
}) {
  const consignee =
    dispatchWorkspace?.delivery?.consignee_name
    || dispatchWorkspace?.shipment?.consignee_name
    || trip?.delivered_receiver_name
    || delivery?.receiver
    || null;

  const receivedByLabel = podDoc?.verified_by !== null && podDoc?.verified_by !== undefined
    ? staffLabelFor(staffOptions, podDoc.verified_by)
    : null;

  const balance = normalizeNumber(financialView?.balanceDue);
  const hasBalanceSource = Boolean(
    financialView
    && (
      financialView.hasFinancials
      || financialView.hasBilling
      || financialView.invoiceTotal !== null
      || financialView.freight !== null
      || financialView.received !== null
    ),
  );
  const due = balance ?? 0;
  const settled = hasBalanceSource && due <= 0;
  const openReceivable = hasBalanceSource && due > 0;

  const balancePanel = !hasBalanceSource
    ? 'border-[#E2E8F0] bg-[#F8FAFC]'
    : settled
      ? 'border-[#A7F3D0] bg-[#ECFDF5]'
      : 'border-[#99F6E4] bg-[#F0FDFA]';
  const balanceLabelTone = !hasBalanceSource
    ? 'text-slate-500'
    : settled
      ? 'text-[#047857]'
      : 'text-[#0F766E]';
  const balanceValueTone = !hasBalanceSource
    ? 'text-slate-600'
    : settled
      ? 'text-[#047857]'
      : 'text-[#0F766E]';

  return (
    <DeliveryCard
      title="Trip details"
      subtitle="Consignee, delivery and billing context"
      icon={Truck}
      accent="teal"
      testId="pod-trip-details-rail"
    >
      <dl className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-1">
        <RailRow label="Consignee" value={textOrNotLinked(consignee)} />
        <RailRow
          label="Delivered"
          value={deliveredAt ? fmtDateTime(deliveredAt) : delivered ? 'Recorded' : '—'}
        />
        <RailRow
          label="Received by"
          value={podState?.verified ? dash(receivedByLabel) : '—'}
        />
      </dl>

      <div className={cx('mt-3 rounded-xl border px-3 py-2.5', balancePanel)}>
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p
              className={cx(
                'text-[10px] font-bold uppercase tracking-[0.12em]',
                balanceLabelTone,
              )}
            >
              Billing balance
            </p>
            <p className="mt-0.5 text-[10.5px] leading-snug text-slate-500">
              {!hasBalanceSource
                ? 'No billing record linked yet.'
                : openReceivable
                  ? 'Open receivable — completion does not post payments.'
                  : 'Settled — no balance due.'}
            </p>
          </div>
          <p
            className={cx(
              'shrink-0 text-right text-[17px] font-bold leading-tight tabular-nums',
              balanceValueTone,
            )}
          >
            {hasBalanceSource ? inrOrZero(balance) : '₹0'}
          </p>
        </div>
        {openReceivable ? (
          <p className="mt-1.5 flex items-center gap-1.5 text-[10px] font-semibold text-[#92400E]">
            <Info size={11} aria-hidden="true" />
            Outstanding balance remains receivable after trip completion.
          </p>
        ) : null}
      </div>
    </DeliveryCard>
  );
}

const FLOW_CHIP_TONES = Object.freeze({
  Delivered: 'border-[#BFDBFE] bg-[#EFF6FF] text-[#1D4ED8]',
  'POD Pending': 'border-[#FDE68A] bg-[#FEF3C7] text-[#92400E]',
  'POD Received': 'border-[#A7F3D0] bg-[#ECFDF5] text-[#047857]',
  Completed: 'border-[#A7F3D0] bg-[#ECFDF5] text-[#065F46]',
});

function RuleRow({ label, steps, active }) {
  return (
    <div
      className={cx(
        'rounded-lg border px-2.5 py-2 transition',
        active ? 'border-[#C7D2FE] bg-white' : 'border-transparent opacity-65',
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <p className="text-[10px] font-bold uppercase tracking-[0.08em] text-slate-500">
          If POD Required = {label}
        </p>
        {active ? (
          <span className="inline-flex items-center gap-1 rounded-full border border-[#C7D2FE] bg-[#EEF2FF] px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-[0.06em] text-[#4338CA]">
            Active
          </span>
        ) : null}
      </div>
      <div className="mt-1.5 flex flex-wrap items-center gap-1">
        {steps.map((step, index) => (
          <React.Fragment key={step}>
            {index > 0 ? (
              <span className="text-[10px] font-bold text-slate-400" aria-hidden="true">
                →
              </span>
            ) : null}
            <span
              className={cx(
                'inline-flex items-center whitespace-nowrap rounded-full border px-1.5 py-0.5 text-[9.5px] font-bold',
                FLOW_CHIP_TONES[step] || 'border-[#E2E8F0] bg-white text-slate-600',
              )}
            >
              {step}
            </span>
          </React.Fragment>
        ))}
      </div>
    </div>
  );
}

export function PodRulesRail({ podState }) {
  const required = Boolean(podState?.required);
  return (
    <DeliveryCard
      title="Automatic status rules"
      subtitle="Server-enforced completion paths"
      icon={BadgeInfo}
      accent="indigo"
      testId="pod-rules-rail"
    >
      <div className="space-y-2 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-2">
        <RuleRow
          label="No"
          steps={['Delivered', 'Completed']}
          active={!required}
        />
        <RuleRow
          label="Yes"
          steps={['Delivered', 'POD Pending', 'POD Received', 'Completed']}
          active={required}
        />
      </div>
      <p className="mt-2.5 text-[10.5px] leading-snug text-slate-500">
        POD requirement is inherited from the order and drives trip completion.
      </p>
    </DeliveryCard>
  );
}
