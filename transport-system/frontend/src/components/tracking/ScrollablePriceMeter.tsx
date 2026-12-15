/**
 * ScrollablePriceMeter
 * ---------------------------------------------------------------------------
 * The fare-negotiation control embedded in the "Finding the right truck for
 * you" card.
 *
 * Interaction contract
 *   • Mouse wheel / trackpad: ±₹100 per notch (native non-passive listener so
 *     the page does not scroll while the meter is being adjusted).
 *   • Touch or mouse drag: one ₹100 step per 18px.
 *   • Keyboard: arrows / PageUp / PageDown / Home / End, role="slider".
 *   • Quick pills: −₹100, +₹100, +₹250, +₹500.
 *   • Pills and the "Boost Offer" button commit immediately. Wheel/drag changes
 *     are committed by the parent 400 ms after the last interaction.
 *
 * The rolling amount uses per-digit reels, so ₹3,500 → ₹3,600 visibly rolls
 * instead of snapping. The acceptance band is computed with the same
 * boundaries as the backend (PriceMeterService.js).
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BadgeIndianRupee, ChevronDown, ChevronUp, Gauge, Info, Minus, Plus, Sparkles, Timer } from 'lucide-react';

import {
  acceptanceBand,
  clampNumber,
  formatINR,
  roundToStep,
  BAND_BAR_CLASS,
  BAND_CHIP_CLASS,
} from '../../utils/priceMeterMath';
import type { FareOfferState } from '../../types/transportTracking';

interface ScrollablePriceMeterProps {
  value: number;
  offer: FareOfferState;
  vehicleType: string;
  pending?: boolean;
  error?: string | null;
  disabled?: boolean;
  matchingCount?: number;
  onChange: (next: number) => void;
  onCommitNow: (next: number) => void;
  onBoosted?: () => void;
}

const STEP_PX = 18;
const MATCH_WINDOW_SECONDS = 5 * 60;

const QUICK_PILLS: Array<{ label: string; delta: number; tone: 'minus' | 'plus' | 'strong' }> = [
  { label: '−₹100', delta: -100, tone: 'minus' },
  { label: '+₹100', delta: 100, tone: 'plus' },
  { label: '+₹250', delta: 250, tone: 'plus' },
  { label: '+₹500', delta: 500, tone: 'strong' },
];

function pad2(value: number): string {
  return String(Math.max(0, value)).padStart(2, '0');
}

function DigitReel({ digit }: { digit: number }) {
  const safe = Number.isFinite(digit) ? clampNumber(digit, 0, 9) : 0;
  return (
    <span
      className="relative inline-block h-[1.12em] w-[0.62em] overflow-hidden align-baseline"
      aria-hidden="true"
    >
      <span
        className="absolute inset-x-0 top-0 flex flex-col transition-transform duration-300 ease-out will-change-transform"
        style={{ transform: `translateY(-${safe * 10}%)` }}
      >
        {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => (
          <span key={n} className="flex h-[1.12em] items-center justify-center">
            {n}
          </span>
        ))}
      </span>
    </span>
  );
}

function RollingAmount({ amount }: { amount: number }) {
  const formatted = Math.round(Number(amount) || 0).toLocaleString('en-IN');
  return (
    <span className="inline-flex items-end font-mono text-[34px] font-bold leading-none tracking-tight text-[#061F40] sm:text-[40px]">
      <span className="mr-0.5 text-[22px] font-semibold text-slate-500 sm:text-[26px]">₹</span>
      {formatted.split('').map((character, index) =>
        character >= '0' && character <= '9' ? (
          <DigitReel key={`${index}-${character.length}`} digit={Number(character)} />
        ) : (
          <span key={`${index}-sep`} className="inline-block w-[0.28em] text-center opacity-60">
            {character}
          </span>
        )
      )}
    </span>
  );
}

export default function ScrollablePriceMeter({
  value,
  offer,
  vehicleType,
  pending = false,
  error = null,
  disabled = false,
  matchingCount = 3,
  onChange,
  onCommitNow,
  onBoosted,
}: ScrollablePriceMeterProps) {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<{ active: boolean; startX: number; startValue: number; lastValue: number }>({
    active: false,
    startX: 0,
    startValue: 0,
    lastValue: 0,
  });
  const valueRef = useRef(value);
  const changeRef = useRef(onChange);
  valueRef.current = value;
  changeRef.current = onChange;

  const [secondsLeft, setSecondsLeft] = useState(MATCH_WINDOW_SECONDS);
  const [dragging, setDragging] = useState(false);

  useEffect(() => {
    const timer = setInterval(() => {
      setSecondsLeft((current) => (current <= 0 ? 0 : current - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  const min = Number(offer.recommendedMinInr) || 0;
  const max = Number(offer.recommendedMaxInr) || min;
  const cap = Number(offer.capInr) || max;
  const step = Number(offer.stepInr) || 100;
  const progress = clampNumber(
    ((Number(value) - min) / Math.max(1, cap - min)) * 100,
    0,
    100
  );
  const band = useMemo(
    () => acceptanceBand(Number(value), { recommendedMinInr: min, recommendedMaxInr: max, capInr: cap }),
    [value, min, max, cap]
  );
  const recommendedMaxPct = clampNumber(
    ((max - min) / Math.max(1, cap - min)) * 100,
    0,
    100
  );

  const applyValue = useCallback(
    (next: number) => {
      if (disabled) return;
      const clamped = clampNumber(roundToStep(next, step), min, cap);
      if (clamped === valueRef.current) return;
      valueRef.current = clamped;
      changeRef.current(clamped);
    },
    [cap, disabled, min, step]
  );

  const nudge = useCallback(
    (delta: number) => {
      applyValue(valueRef.current + delta);
    },
    [applyValue]
  );

  /* Wheel must be non-passive: React's synthetic listener cannot prevent the
     page from scrolling underneath the meter. */
  useEffect(() => {
    const node = trackRef.current;
    if (!node) return undefined;
    const onWheel = (event: WheelEvent) => {
      if (disabled) return;
      event.preventDefault();
      event.stopPropagation();
      const direction = event.deltaY > 0 || event.deltaX > 0 ? -1 : 1;
      nudge(direction * step);
    };
    node.addEventListener('wheel', onWheel, { passive: false });
    return () => node.removeEventListener('wheel', onWheel);
  }, [disabled, nudge, step]);

  const handlePointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (disabled) return;
    event.currentTarget.setPointerCapture?.(event.pointerId);
    dragRef.current = {
      active: true,
      startX: event.clientX,
      startValue: valueRef.current,
      lastValue: valueRef.current,
    };
    setDragging(true);
  };

  const handlePointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current.active || disabled) return;
    const deltaPx = event.clientX - dragRef.current.startX;
    const steps = Math.round(deltaPx / STEP_PX);
    const next = clampNumber(
      roundToStep(dragRef.current.startValue + steps * step, step),
      min,
      cap
    );
    if (next !== dragRef.current.lastValue) {
      dragRef.current.lastValue = next;
      applyValue(next);
    }
  };

  const endDrag = () => {
    dragRef.current.active = false;
    setDragging(false);
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    const page = step * 5;
    switch (event.key) {
      case 'ArrowRight':
      case 'ArrowUp':
        event.preventDefault();
        nudge(step);
        break;
      case 'ArrowLeft':
      case 'ArrowDown':
        event.preventDefault();
        nudge(-step);
        break;
      case 'PageUp':
        event.preventDefault();
        nudge(page);
        break;
      case 'PageDown':
        event.preventDefault();
        nudge(-page);
        break;
      case 'Home':
        event.preventDefault();
        applyValue(min);
        break;
      case 'End':
        event.preventDefault();
        applyValue(cap);
        break;
      default:
        break;
    }
  };

  const handlePill = (delta: number) => {
    const next = clampNumber(roundToStep(valueRef.current + delta, step), min, cap);
    if (next === valueRef.current) return;
    applyValue(next);
    onCommitNow(next);
    onBoosted?.();
  };

  const handleBoost = () => {
    onCommitNow(valueRef.current);
    onBoosted?.();
  };

  const isInstant = band.key === 'INSTANT';
  const nextStepAmount = clampNumber(value + step, min, cap);
  const minutes = Math.floor(secondsLeft / 60);
  const seconds = secondsLeft % 60;

  return (
    <section
      className="relative overflow-hidden border-t border-slate-200 bg-gradient-to-b from-slate-50 via-white to-amber-50/40 px-4 py-5 sm:px-5"
      aria-label="Price Meter fare negotiation"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#061F40] text-[#F59E0B]">
              <Gauge className="h-4 w-4" strokeWidth={2.4} />
            </span>
            <div>
              <h3 className="text-sm font-bold text-[#061F40]">Price Meter</h3>
              <p className="text-[11px] text-slate-500">
                Set your fare · verified {vehicleType || 'trucks'} only
              </p>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <span
            className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-600 shadow-sm"
            role="timer"
            aria-label="Matching window remaining"
          >
            <Timer className="h-3.5 w-3.5 text-amber-500" />
            {secondsLeft > 0 ? `${pad2(minutes)}:${pad2(seconds)}` : 'Still matching'}
          </span>
          <span
            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-bold ${BAND_CHIP_CLASS[band.tone]}`}
          >
            <Sparkles className={`h-3.5 w-3.5 ${isInstant ? 'animate-pulse' : ''}`} />
            {band.label}
          </span>
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-end justify-between gap-3">
        <RollingAmount amount={value} />
        <div className="text-right">
          <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-slate-400">
            Recommended band
          </p>
          <p className="text-sm font-semibold text-[#061F40]">
            {formatINR(min)} – {formatINR(max)}
          </p>
        </div>
      </div>

      {/* ── Scrollable / draggable track ─────────────────────────────── */}
      <div className="mt-4">
        <div
          ref={trackRef}
          role="slider"
          tabIndex={disabled ? -1 : 0}
          aria-label="Customer fare offer"
          aria-valuemin={min}
          aria-valuemax={cap}
          aria-valuenow={value}
          aria-valuetext={formatINR(value)}
          aria-disabled={disabled}
          onKeyDown={handleKeyDown}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
          onPointerLeave={(event) => {
            if (dragRef.current.active && event.buttons === 0) endDrag();
          }}
          className={`relative select-none rounded-2xl px-1 py-5 outline-none transition-shadow focus-visible:ring-2 focus-visible:ring-amber-400 ${
            disabled ? 'opacity-60' : 'cursor-grab active:cursor-grabbing'
          }`}
          style={{ touchAction: 'none' }}
        >
          <div className="relative h-4 rounded-full bg-slate-200/80 shadow-inner">
            <div
              className={`absolute inset-y-0 left-0 rounded-full bg-gradient-to-r ${BAND_BAR_CLASS[band.tone]}`}
              style={{ width: `${Math.max(2, progress)}%` }}
            />
            {/* Recommended band */}
            <span
              className="absolute inset-y-0 border-x border-white/70 bg-emerald-500/20"
              style={{ left: '0%', width: `${recommendedMaxPct}%` }}
              aria-hidden="true"
            />
            {/* Cap marker */}
            <span className="absolute -top-1 bottom-[-4px] right-0 w-0.5 rounded bg-amber-500/70" aria-hidden="true" />
            {/* Thumb */}
            <span
              className={`absolute top-1/2 z-10 flex h-8 w-8 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border-2 border-white bg-[#061F40] text-white shadow-lg transition-transform ${
                dragging ? 'scale-110' : ''
              }`}
              style={{ left: `${Math.max(0, Math.min(100, progress))}%` }}
            >
              <BadgeIndianRupee className="h-4 w-4" strokeWidth={2.2} />
            </span>
          </div>

          <div className="mt-3 flex items-center justify-between text-[10px] font-semibold text-slate-400">
            <span>{formatINR(min)}</span>
            <span className="text-emerald-600">Recommended up to {formatINR(max)}</span>
            <span>{formatINR(cap)} max</span>
          </div>
        </div>

        <div className="mt-1 flex items-center justify-center gap-1 text-[10px] text-slate-400">
          <ChevronUp className="h-3 w-3" />
          <span>Scroll, drag or use arrow keys · ₹{step} steps</span>
          <ChevronDown className="h-3 w-3" />
        </div>
      </div>

      {/* ── Quick pills ──────────────────────────────────────────────── */}
      <div className="mt-4 flex flex-wrap items-center gap-2">
        {QUICK_PILLS.map((pill) => {
          const pillDisabled =
            disabled ||
            (pill.delta < 0 && value <= min) ||
            (pill.delta > 0 && value >= cap);
          return (
            <button
              key={pill.label}
              type="button"
              disabled={pillDisabled}
              onClick={() => handlePill(pill.delta)}
              className={`inline-flex items-center gap-1 rounded-full border px-3 py-1.5 text-xs font-bold transition ${
                pill.tone === 'strong'
                  ? 'border-amber-300 bg-amber-100 text-amber-900 hover:bg-amber-200'
                  : pill.tone === 'minus'
                    ? 'border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:bg-slate-50'
                    : 'border-sky-200 bg-sky-50 text-sky-800 hover:bg-sky-100'
              } disabled:cursor-not-allowed disabled:opacity-40`}
            >
              {pill.delta < 0 ? <Minus className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
              {pill.label}
            </button>
          );
        })}

        <button
          type="button"
          onClick={handleBoost}
          disabled={disabled || pending}
          className="ml-auto inline-flex items-center gap-2 rounded-xl bg-[#061F40] px-4 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-[#0f3d7d] disabled:cursor-wait disabled:opacity-70"
        >
          {pending ? (
            <>
              <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-white border-t-transparent" />
              Saving offer…
            </>
          ) : (
            <>
              <Sparkles className="h-3.5 w-3.5 text-[#F59E0B]" />
              Boost Offer to {formatINR(value)}
            </>
          )}
        </button>
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[11px]">
        <p className="flex items-center gap-1.5 text-slate-500">
          <Info className="h-3.5 w-3.5 text-slate-400" />
          {band.key === 'FAIR' && 'Drivers may counter — raise the offer for faster acceptance.'}
          {band.key === 'GOOD' && 'Good offer — most nearby drivers accept in this band.'}
          {band.key === 'HIGH' && `Priority offer — ${matchingCount || 3} drivers are being alerted now.`}
          {band.key === 'INSTANT' && 'Instant acceptance zone — nearby drivers can accept immediately.'}
        </p>
        <p className="font-semibold text-slate-400">
          Next step: {formatINR(nextStepAmount)}
        </p>
      </div>

      {error ? (
        <p className="mt-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-[11px] font-medium text-red-700">
          {error}
        </p>
      ) : null}
    </section>
  );
}
