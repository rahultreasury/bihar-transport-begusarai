/**
 * TripCompletionFlowCard.jsx — live Delivered → Completed flow preview.
 *
 * Blue accent (trip completion flow). The stepper switches between the two
 * server-enforced paths based on the trip's real POD requirement:
 *   Yes → Delivered → POD Pending → POD Received → Completed
 *   No  → Delivered → Completed
 */
import React from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  GitBranch,
  Info,
} from 'lucide-react';
import DeliveryCard from '../delivery/DeliveryCard';
import {
  cx,
  fmtDate,
  fmtDateTime,
  resolveCompletionGate,
} from './podModel';

const CALLOUT_TONES = Object.freeze({
  emerald: {
    box: 'border-[#A7F3D0] bg-[#ECFDF5]',
    icon: 'text-[#059669]',
    title: 'text-[#065F46]',
    text: 'text-[#047857]',
  },
  amber: {
    box: 'border-[#FDE68A] bg-[#FFFBEB]',
    icon: 'text-[#D97706]',
    title: 'text-[#92400E]',
    text: 'text-[#92400E]',
  },
  indigo: {
    box: 'border-[#C7D2FE] bg-[#EEF2FF]',
    icon: 'text-[#4F46E5]',
    title: 'text-[#3730A3]',
    text: 'text-[#4338CA]',
  },
});

function buildSteps({ required, delivered, verified, completed, deliveredAt, completedAt, receivedDate }) {
  if (!required) {
    return [
      {
        key: 'delivered',
        label: 'Delivered',
        sub: delivered ? (deliveredAt ? fmtDate(deliveredAt) : 'Recorded') : 'Awaiting delivery',
        state: completed || delivered ? 'done' : 'current',
      },
      {
        key: 'completed',
        label: 'Completed',
        sub: completed ? (completedAt ? fmtDate(completedAt) : 'Closed') : 'Final step',
        state: completed ? 'done' : delivered ? 'current' : 'pending',
      },
    ];
  }

  return [
    {
      key: 'delivered',
      label: 'Delivered',
      sub: delivered ? (deliveredAt ? fmtDate(deliveredAt) : 'Recorded') : 'Awaiting delivery',
      state: delivered ? 'done' : 'current',
    },
    {
      key: 'pod_pending',
      label: 'POD Pending',
      sub: verified ? 'Cleared' : delivered ? 'Action needed' : 'After delivery',
      state: verified ? 'done' : delivered ? 'current' : 'pending',
      currentTone: 'amber',
    },
    {
      key: 'pod_received',
      label: 'POD Received',
      sub: verified ? (receivedDate ? fmtDate(receivedDate) : 'Saved') : 'Awaiting POD',
      state: verified ? 'done' : 'pending',
    },
    {
      key: 'completed',
      label: 'Completed',
      sub: completed ? (completedAt ? fmtDate(completedAt) : 'Closed') : 'Final step',
      state: completed ? 'done' : verified && delivered ? 'current' : 'pending',
    },
  ];
}

function StepNode({ step, index, isFirst, isLast, prevDone }) {
  const { state } = step;
  const done = state === 'done';
  const current = state === 'current';

  let circle;
  if (done) {
    circle = 'border-[#10B981] bg-[#10B981] text-white';
  } else if (current && step.currentTone === 'amber') {
    circle = 'border-[#F59E0B] bg-[#FFFBEB] text-[#D97706] ring-2 ring-[#F59E0B]/20';
  } else if (current) {
    circle = 'border-[#2563EB] bg-[#EFF6FF] text-[#2563EB] ring-2 ring-[#2563EB]/20';
  } else {
    circle = 'border-[#E2E8F0] bg-[#F8FAFC] text-slate-400';
  }

  return (
    <li className="flex min-w-0 flex-1 flex-col items-center" aria-current={current ? 'step' : undefined}>
      <div className="flex w-full items-center">
        <span
          className={cx(
            'h-0.5 flex-1 rounded-full',
            isFirst ? 'bg-transparent' : prevDone ? 'bg-[#10B981]' : 'bg-[#E2E8F0]',
          )}
          aria-hidden="true"
        />
        <span
          className={cx(
            'flex h-7 w-7 shrink-0 items-center justify-center rounded-full border text-[11px] font-bold tabular-nums',
            circle,
          )}
          aria-hidden="true"
        >
          {done ? <Check size={13} strokeWidth={3} /> : index + 1}
        </span>
        <span
          className={cx(
            'h-0.5 flex-1 rounded-full',
            isLast ? 'bg-transparent' : done ? 'bg-[#10B981]' : 'bg-[#E2E8F0]',
          )}
          aria-hidden="true"
        />
      </div>
      <p
        className={cx(
          'mt-1.5 px-1 text-center text-[11px] font-bold leading-tight',
          done ? 'text-[#065F46]' : current ? (step.currentTone === 'amber' ? 'text-[#92400E]' : 'text-[#1D4ED8]') : 'text-slate-500',
        )}
      >
        {step.label}
      </p>
      <p className="mt-0.5 px-1 text-center text-[10px] leading-snug text-slate-500 tabular-nums">
        {step.sub}
      </p>
    </li>
  );
}

export default function TripCompletionFlowCard({
  trip,
  podState,
  delivered = false,
  deliveredAt = null,
  completedAt = null,
  canManage = true,
}) {
  const required = Boolean(podState?.required);
  const verified = Boolean(podState?.verified);
  const { completed } = resolveCompletionGate({ trip, podState, canManage });
  const steps = buildSteps({
    required,
    delivered,
    verified,
    completed,
    deliveredAt,
    completedAt,
    receivedDate: podState?.receivedDate || null,
  });

  let callout;
  if (completed) {
    callout = {
      tone: 'emerald',
      Icon: CheckCircle2,
      title: 'Trip completed',
      text: `Delivery is closed${required && verified ? ' and the proof of delivery is saved' : ''}${completedAt ? ` on ${fmtDateTime(completedAt)}` : ''}.`,
    };
  } else if (required && verified) {
    callout = {
      tone: 'emerald',
      Icon: CheckCircle2,
      title: 'POD received',
      text: delivered
        ? 'Proof of delivery is saved. Review the billing balance and complete the trip.'
        : 'Proof of delivery is saved. The trip can be completed once delivery is recorded.',
    };
  } else if (required) {
    callout = {
      tone: 'amber',
      Icon: AlertTriangle,
      title: 'POD pending',
      text: delivered
        ? 'Upload the signed proof of delivery and save it as received before completing this trip.'
        : 'A signed POD is required. After delivery it must be uploaded and marked received before this trip can be completed.',
    };
  } else {
    callout = {
      tone: 'indigo',
      Icon: Info,
      title: 'POD not required',
      text: delivered
        ? 'This order does not require a POD. The trip can be completed directly from the delivered stage.'
        : 'This order does not require a POD. Once delivered, the trip can be completed directly.',
    };
  }

  const tone = CALLOUT_TONES[callout.tone] || CALLOUT_TONES.indigo;
  const CalloutIcon = callout.Icon;

  return (
    <DeliveryCard
      title="Trip completion flow"
      subtitle="How this trip moves from delivered to completed"
      icon={GitBranch}
      accent="blue"
      testId="trip-completion-flow-card"
      badge={
        <span className="inline-flex max-w-full items-center justify-end gap-1.5 text-right text-[10px] font-semibold uppercase tracking-[0.06em] text-slate-500">
          <span
            className={cx('h-1.5 w-1.5 shrink-0 rounded-full', required ? 'bg-[#6366F1]' : 'bg-slate-400')}
            aria-hidden="true"
          />
          POD required? · Set at order creation
        </span>
      }
    >
      <div className="overflow-x-auto pb-1">
        <ol
          className={cx(
            'flex items-start',
            required ? 'min-w-[460px]' : 'min-w-[240px] max-w-[360px]',
          )}
          aria-label="Trip completion steps"
        >
          {steps.map((step, index) => (
            <StepNode
              key={step.key}
              step={step}
              index={index}
              isFirst={index === 0}
              isLast={index === steps.length - 1}
              prevDone={index > 0 && steps[index - 1].state === 'done'}
            />
          ))}
        </ol>
      </div>

      <div className={cx('mt-3 flex items-start gap-2 rounded-xl border px-3 py-2.5', tone.box)}>
        <CalloutIcon size={15} className={cx('mt-0.5 shrink-0', tone.icon)} aria-hidden="true" />
        <div className="min-w-0">
          <p className={cx('text-[11.5px] font-bold', tone.title)}>{callout.title}</p>
          <p className={cx('mt-0.5 break-words text-[11px] leading-snug', tone.text)}>
            {callout.text}
          </p>
        </div>
      </div>
    </DeliveryCard>
  );
}
