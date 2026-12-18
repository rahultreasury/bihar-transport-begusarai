/**
 * DashboardPrimitives.jsx
 * ---------------------------------------------------------------------------
 * The Dashboard's presentation layer: hero, section shell and KPI card.
 *
 * These components are deliberately local to the Dashboard. Every figure they
 * render is supplied by the page from the existing admin APIs; nothing here
 * invents a metric. The sparklines are decorative (see DashboardSparkline) and
 * are hidden from assistive technology.
 */

import { useId } from 'react';
import { ArrowRight, ChevronRight } from 'lucide-react';

const TONES = {
  emerald: {
    accentBar: 'bg-gradient-to-r from-emerald-500 via-emerald-400 to-teal-300',
    iconBg: 'bg-emerald-50',
    iconColor: 'text-emerald-600',
    pillBg: 'bg-emerald-50',
    pillText: 'text-emerald-700',
    pillRing: 'ring-emerald-600/10',
    dot: 'bg-emerald-500',
    spark: '#16A36A',
    watermark: 'text-emerald-600',
  },
  green: {
    accentBar: 'bg-gradient-to-r from-emerald-500 via-emerald-400 to-teal-300',
    iconBg: 'bg-emerald-50',
    iconColor: 'text-emerald-600',
    pillBg: 'bg-emerald-50',
    pillText: 'text-emerald-700',
    pillRing: 'ring-emerald-600/10',
    dot: 'bg-emerald-500',
    spark: '#16A36A',
    watermark: 'text-emerald-600',
  },
  amber: {
    accentBar: 'bg-gradient-to-r from-amber-500 via-amber-400 to-orange-300',
    iconBg: 'bg-amber-50',
    iconColor: 'text-amber-600',
    pillBg: 'bg-amber-50',
    pillText: 'text-amber-700',
    pillRing: 'ring-amber-600/10',
    dot: 'bg-amber-500',
    spark: '#F5A000',
    watermark: 'text-amber-600',
  },
  orange: {
    accentBar: 'bg-gradient-to-r from-amber-500 via-amber-400 to-orange-300',
    iconBg: 'bg-amber-50',
    iconColor: 'text-amber-600',
    pillBg: 'bg-amber-50',
    pillText: 'text-amber-700',
    pillRing: 'ring-amber-600/10',
    dot: 'bg-amber-500',
    spark: '#F5A000',
    watermark: 'text-amber-600',
  },
  blue: {
    accentBar: 'bg-gradient-to-r from-[#1D4ED8] via-[#2563EB] to-[#60A5FA]',
    iconBg: 'bg-[#EFF6FF]',
    iconColor: 'text-[#2563EB]',
    pillBg: 'bg-[#EFF6FF]',
    pillText: 'text-[#1D4ED8]',
    pillRing: 'ring-[#2563EB]/10',
    dot: 'bg-[#2563EB]',
    spark: '#2563EB',
    watermark: 'text-[#2563EB]',
  },
  sky: {
    accentBar: 'bg-gradient-to-r from-sky-500 via-sky-400 to-cyan-300',
    iconBg: 'bg-sky-50',
    iconColor: 'text-sky-600',
    pillBg: 'bg-sky-50',
    pillText: 'text-sky-700',
    pillRing: 'ring-sky-600/10',
    dot: 'bg-sky-500',
    spark: '#1683C7',
    watermark: 'text-sky-600',
  },
  red: {
    accentBar: 'bg-gradient-to-r from-rose-500 via-rose-400 to-rose-300',
    iconBg: 'bg-rose-50',
    iconColor: 'text-rose-600',
    pillBg: 'bg-rose-50',
    pillText: 'text-rose-700',
    pillRing: 'ring-rose-600/10',
    dot: 'bg-rose-500',
    spark: '#E5484D',
    watermark: 'text-rose-600',
  },
  danger: {
    accentBar: 'bg-gradient-to-r from-rose-500 via-rose-400 to-rose-300',
    iconBg: 'bg-rose-50',
    iconColor: 'text-rose-600',
    pillBg: 'bg-rose-50',
    pillText: 'text-rose-700',
    pillRing: 'ring-rose-600/10',
    dot: 'bg-rose-500',
    spark: '#E5484D',
    watermark: 'text-rose-600',
  },
};

const SPARK_PATHS = [
  'M2 21 C 10 20 14 12 22 14 C 30 16 34 22 42 17 C 50 12 54 8 62 13 C 70 18 76 20 84 13 C 88 10 91 9 94 10',
  'M2 18 C 10 24 16 20 24 15 C 32 10 38 8 46 14 C 54 20 60 22 68 16 C 76 10 82 9 90 13 C 92 14 93 14 94 13',
  'M2 22 C 12 22 14 10 24 12 C 34 14 38 22 48 18 C 58 14 62 7 72 10 C 80 12 86 20 94 12',
  'M2 20 C 10 12 18 22 26 18 C 34 14 40 8 48 12 C 56 16 64 22 72 17 C 80 12 88 14 94 9',
];

const VALUE_SIZE = {
  operations: 'text-[32px] sm:text-[34px] xl:text-[36px]',
  financial: 'text-[26px] sm:text-[28px] xl:text-[30px]',
  resources: 'text-[24px] sm:text-[26px] xl:text-[28px]',
};

const CARD_HEIGHT = {
  operations: 'min-h-[154px]',
  financial: 'min-h-[136px]',
  resources: 'min-h-[100px]',
};

/**
 * A decorative line, NOT a measured trend.
 *
 * The backend exposes no historical KPI series, so the target's sparkline is
 * reproduced as a static illustration. It is aria-hidden, has no labels or
 * endpoints, and carries a data-decorative marker so it can never be mistaken
 * for an analytical chart.
 */
export function DashboardSparkline({ tone = 'blue', variant = 0, className = '' }) {
  const palette = TONES[tone] || TONES.blue;
  const path = SPARK_PATHS[variant % SPARK_PATHS.length];
  const gradientId = `bt-spark-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;

  return (
    <svg
      viewBox="0 0 96 30"
      className={className}
      aria-hidden="true"
      focusable="false"
      data-decorative="true"
      preserveAspectRatio="none"
    >
      <defs>
        <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={palette.spark} stopOpacity="0.22" />
          <stop offset="100%" stopColor={palette.spark} stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={`${path} L94 30 L2 30 Z`} fill={`url(#${gradientId})`} />
      <path
        d={path}
        fill="none"
        stroke={palette.spark}
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}

function CardChrome({ palette, watermark, watermarkClass, compact = false }) {
  const isTextWatermark = typeof watermark === 'string';
  const Watermark = !isTextWatermark && watermark ? watermark : null;

  return (
    <>
      <span
        className={`absolute inset-x-0 top-0 h-[3px] rounded-t-xl ${palette.accentBar}`}
        aria-hidden="true"
      />
      <span
        className={`pointer-events-none absolute -right-1.5 -top-1.5 select-none opacity-[0.06] transition-transform duration-300 ease-out group-hover:rotate-3 group-hover:scale-110 ${
          watermarkClass || palette.watermark
        }`}
        aria-hidden="true"
      >
        {Watermark ? (
          <Watermark
            className={compact ? 'h-[48px] w-[48px]' : 'h-[64px] w-[64px]'}
            strokeWidth={1.15}
          />
        ) : (
          <span
            className={`block font-extrabold leading-none ${
              compact ? 'text-[44px]' : 'text-[58px]'
            }`}
          >
            {watermark}
          </span>
        )}
      </span>
    </>
  );
}

function CardChevron() {
  return (
    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-500 transition-all duration-150 group-hover:translate-x-0.5 group-hover:border-slate-900 group-hover:bg-slate-900 group-hover:text-white">
      <ChevronRight className="h-4 w-4" strokeWidth={2.2} aria-hidden="true" />
    </span>
  );
}

function MetricValue({ loading, error, displayValue, layout }) {
  if (loading) {
    return (
      <span
        className={`block rounded-lg bt-skeleton ${
          layout === 'financial'
            ? 'h-7 w-28'
            : layout === 'resources'
              ? 'h-6 w-16'
              : 'h-8 w-20'
        }`}
        aria-hidden="true"
      />
    );
  }

  if (error) {
    return (
      <>
        <span className="block text-[12px] font-semibold leading-tight text-rose-600">
          Unable to load
        </span>
        <span className="mt-0.5 block text-[10.5px] leading-tight text-slate-400">
          Open module
        </span>
      </>
    );
  }

  return (
    <span
      className={`block whitespace-nowrap font-extrabold leading-none tracking-tight text-slate-900 tabular-nums ${
        VALUE_SIZE[layout] || VALUE_SIZE.operations
      }`}
    >
      {displayValue}
    </span>
  );
}

function CardCaption({ caption, attention = false, className = '' }) {
  if (!caption) return null;

  if (attention) {
    return (
      <span
        className={`inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-2 py-0.5 text-[10.5px] font-semibold leading-tight text-amber-700 ring-1 ring-inset ring-amber-600/15 ${className}`}
      >
        <span className="relative flex h-1.5 w-1.5 shrink-0" aria-hidden="true">
          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-amber-400 opacity-75" />
          <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-amber-500" />
        </span>
        {caption}
      </span>
    );
  }

  return (
    <p className={`text-[11.5px] leading-snug text-slate-400 sm:text-[12px] ${className}`}>
      {caption}
    </p>
  );
}

/**
 * The Dashboard KPI card. Three layouts share one anatomy:
 *   operations  label + caption at the top, value + status pill at the bottom
 *   financial   label at the top, value + caption at the bottom
 *   resources   compact horizontal band with icon, label/caption/value and arrow
 *
 * A failed request renders an explicit "Unable to load" state. A missing value
 * renders an em dash; it is never replaced with a fabricated zero.
 */
export function DashboardMetricCard({
  label,
  value,
  caption,
  status,
  tone = 'blue',
  icon: Icon,
  watermark,
  watermarkClass,
  layout = 'operations',
  onClick,
  loading = false,
  error,
  sparkVariant = 0,
  ariaLabel,
  attention = false,
}) {
  const palette = TONES[tone] || TONES.blue;
  const displayValue = value ?? '—';
  const compact = layout === 'resources';
  const isFinancial = layout === 'financial';

  const cardPadding = compact ? 'px-4 py-3.5 sm:px-5' : 'px-4 pb-4 pt-5 sm:p-5';
  const labelSize = compact
    ? 'text-[10.5px] sm:text-[11px]'
    : 'text-[11.5px] sm:text-[12px]';
  const bottomPadding = compact ? 'pt-1.5' : isFinancial ? 'pt-3' : 'pt-3.5';
  const sparkSize = compact
    ? 'h-[24px] w-[56px] xl:w-[78px]'
    : isFinancial
      ? 'h-[28px] w-[72px] min-[1560px]:w-[88px]'
      : 'h-[28px] w-[84px] xl:w-[108px]';
  const sparkVisibility = isFinancial ? 'hidden min-[1560px]:block' : 'hidden xl:block';

  const accessibleLabel =
    ariaLabel ||
    (error
      ? `${label}: unable to load`
      : `${label}: ${displayValue}${caption ? `, ${caption}` : ''}`);

  const cardClass = [
    'group relative flex h-full w-full min-w-0 cursor-pointer flex-col justify-between overflow-hidden rounded-xl border border-slate-200/90 bg-white text-left',
    'shadow-[0_2px_8px_-2px_rgba(15,23,42,0.05)] transition-all duration-200 ease-out',
    'hover:-translate-y-1 hover:border-slate-300 hover:shadow-[0_12px_24px_-8px_rgba(15,23,42,0.12)]',
    'focus:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5]/30',
    CARD_HEIGHT[layout] || CARD_HEIGHT.operations,
    cardPadding,
  ].join(' ');

  const statusPill =
    status && !loading && !error ? (
      <span
        className={`inline-flex h-7 shrink-0 items-center gap-1.5 rounded-full px-2.5 text-[11px] font-semibold ring-1 ring-inset ${palette.pillBg} ${palette.pillText} ${palette.pillRing}`}
      >
        <span className={`h-1.5 w-1.5 rounded-full ${palette.dot}`} aria-hidden="true" />
        {status}
      </span>
    ) : null;

  const iconTile = Icon ? (
    <span
      className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ring-1 ring-inset ring-black/[0.02] ${palette.iconBg} ${palette.iconColor}`}
    >
      <Icon className="h-5 w-5" strokeWidth={2} aria-hidden="true" />
    </span>
  ) : null;

  // Compact resource band: icon, label / caption / value, sparkline + chevron.
  if (compact) {
    return (
      <button
        type="button"
        onClick={onClick}
        aria-label={accessibleLabel}
        title={error || undefined}
        className={cardClass}
      >
        <CardChrome
          palette={palette}
          watermark={watermark}
          watermarkClass={watermarkClass}
          compact
        />

        <div className="relative flex min-w-0 flex-1 items-center gap-3">
          {iconTile}

          <div className="flex min-w-0 flex-1 flex-col justify-center">
            <p
              className={`font-bold uppercase leading-tight tracking-[0.08em] text-slate-500 ${labelSize}`}
            >
              {label}
            </p>
            {caption ? (
              <p className="mt-0.5 text-[11px] leading-tight text-slate-400">{caption}</p>
            ) : null}
            <div className="mt-1.5 flex min-w-0 items-center gap-2">
              <div className="min-w-0">
                <MetricValue
                  loading={loading}
                  error={error}
                  displayValue={displayValue}
                  layout={layout}
                />
              </div>
              {statusPill}
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <DashboardSparkline
              tone={tone}
              variant={sparkVariant}
              className={`${sparkSize} ${sparkVisibility}`}
            />
            <CardChevron />
          </div>
        </div>
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={accessibleLabel}
      title={error || undefined}
      className={cardClass}
    >
      <CardChrome palette={palette} watermark={watermark} watermarkClass={watermarkClass} />

      <div className="relative flex min-w-0 items-start gap-3">
        {iconTile}

        <div className="min-w-0 pt-0.5">
          <p
            className={`font-bold uppercase leading-tight tracking-[0.08em] text-slate-500 ${labelSize}`}
          >
            {label}
          </p>
          {!isFinancial && caption ? (
            <CardCaption caption={caption} attention={attention} className="mt-1.5" />
          ) : null}
        </div>
      </div>

      <div
        className={`relative mt-auto flex min-w-0 items-end justify-between gap-2 ${bottomPadding}`}
      >
        <div className="flex min-w-0 items-end gap-2 xl:gap-3">
          <div className="min-w-0">
            <MetricValue
              loading={loading}
              error={error}
              displayValue={displayValue}
              layout={layout}
            />
            {isFinancial && caption ? (
              <span className="mt-1 block text-[11.5px] leading-tight text-slate-400 sm:text-[12px]">
                {caption}
              </span>
            ) : null}
          </div>
          {statusPill}
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <DashboardSparkline
            tone={tone}
            variant={sparkVariant}
            className={`${sparkSize} ${sparkVisibility}`}
          />
          <CardChevron />
        </div>
      </div>
    </button>
  );
}

/**
 * A full-width Dashboard section: subtly tinted glass surface, compact icon
 * chip, uppercase title, one-line explanation and a right-aligned destination.
 */
export function DashboardSection({
  title,
  subtitle,
  icon: Icon,
  actionLabel,
  onAction,
  children,
  bodyClassName = '',
  className = '',
  style,
}) {
  return (
    <section
      style={style}
      className={`rounded-2xl border border-slate-200/80 bg-white/70 p-5 shadow-[0_1px_3px_rgba(15,23,42,0.03)] backdrop-blur-sm sm:p-6 ${className}`}
    >
      <header className="flex flex-col gap-2.5 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex min-w-0 items-start gap-3">
          {Icon ? (
            <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#EEF2FF] text-[#4F46E5] ring-1 ring-inset ring-[#4F46E5]/10">
              <Icon className="h-[18px] w-[18px]" strokeWidth={2.1} aria-hidden="true" />
            </span>
          ) : null}
          <div className="min-w-0">
            <h2 className="text-[16px] font-extrabold uppercase leading-tight tracking-[0.06em] text-slate-900 sm:text-[17px]">
              {title}
            </h2>
            {subtitle ? (
              <p className="mt-1 text-[12.5px] leading-snug text-slate-500">{subtitle}</p>
            ) : null}
          </div>
        </div>

        {actionLabel ? (
          <button
            type="button"
            onClick={onAction}
            className="group -mr-1 inline-flex shrink-0 items-center gap-1.5 self-start rounded-lg px-2 py-1 text-[12.5px] font-semibold text-slate-600 transition-colors hover:bg-slate-100/80 hover:text-[#4F46E5] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5]/30 sm:text-[13px]"
          >
            {actionLabel}
            <ArrowRight
              className="h-3.5 w-3.5 transition-transform duration-150 group-hover:translate-x-1"
              strokeWidth={2.1}
              aria-hidden="true"
            />
          </button>
        ) : null}
      </header>

      <div className={bodyClassName ? `mt-4 ${bodyClassName}` : 'mt-4'}>{children}</div>
    </section>
  );
}

/**
 * Full-width Dashboard hero. Reuses the Order / Trip Master artwork; the text
 * column is protected by a left-to-right scrim at every desktop width.
 */
export function DashboardHero({
  dateLabel,
  dateChip,
  lastUpdatedLabel,
  liveLabel,
  liveTone = 'emerald',
  onViewReports,
  onRefresh,
  refreshing = false,
}) {
  const liveStyles = {
    emerald: { dot: 'bg-emerald-500', ping: 'bg-emerald-400' },
    amber: { dot: 'bg-amber-500', ping: 'bg-amber-400' },
    danger: { dot: 'bg-rose-500', ping: 'bg-rose-400' },
  };
  const live = liveStyles[liveTone] || liveStyles.emerald;
  const glassPill =
    'inline-flex h-9 items-center gap-2 rounded-full border border-slate-200/80 bg-white/80 px-3.5 text-[12.5px] font-semibold text-slate-600 shadow-[0_1px_2px_rgba(15,23,42,0.04)] backdrop-blur-sm';

  return (
    <section
      aria-labelledby="dashboard-hero-title"
      className="bt-dash-reveal relative w-full overflow-hidden"
    >
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_18%_0%,rgba(255,255,255,0.95)_0%,rgba(238,242,246,0.55)_46%,rgba(238,242,246,0)_78%)]" />
      <div className="pointer-events-none absolute right-[8%] top-1/2 hidden h-[220px] w-[520px] -translate-y-1/2 rounded-full bg-[radial-gradient(closest-side,rgba(79,70,229,0.10),rgba(255,255,255,0))] blur-2xl xl:block" />

      {/* Desktop artwork: right-anchored, width capped so the truck stays clear
          of the heading column while the bridge and skyline reach the edge.
          The linear mask and multiply blend dissolve the image rectangle into
          the slate canvas. */}
      <div className="pointer-events-none absolute inset-0 hidden xl:block">
        <img
          src="/assets/bihar-transport-operations-hero.webp"
          srcSet="/assets/bihar-transport-operations-hero.webp 1x, /assets/bihar-transport-operations-hero@2x.webp 2x"
          width="1166"
          height="198"
          alt=""
          aria-hidden="true"
          loading="eager"
          decoding="async"
          className="absolute bottom-0 right-0 h-auto w-[min(1166px,calc(100%_-_600px))] max-w-none select-none opacity-95 mix-blend-multiply [mask-image:linear-gradient(to_right,transparent_0%,black_22%,black_95%,transparent_100%),linear-gradient(to_bottom,transparent_0%,black_20%,black_86%,transparent_100%)] [mask-composite:intersect] [-webkit-mask-image:linear-gradient(to_right,transparent_0%,black_22%,black_95%,transparent_100%),linear-gradient(to_bottom,transparent_0%,black_20%,black_86%,transparent_100%)] [-webkit-mask-composite:source-in]"
        />
      </div>

      {/* Tablet / mobile: softly cropped artwork behind a matching canvas scrim. */}
      <div className="pointer-events-none absolute inset-0 xl:hidden">
        <img
          src="/assets/bihar-transport-operations-hero.webp"
          srcSet="/assets/bihar-transport-operations-hero.webp 1x, /assets/bihar-transport-operations-hero@2x.webp 2x"
          alt=""
          aria-hidden="true"
          loading="eager"
          decoding="async"
          className="h-full w-full object-cover object-[72%_55%] opacity-20 mix-blend-multiply [mask-image:linear-gradient(to_right,transparent_0%,black_25%,black_82%,transparent_100%),linear-gradient(to_bottom,transparent_0%,black_18%,black_88%,transparent_100%)] [mask-composite:intersect] [-webkit-mask-image:linear-gradient(to_right,transparent_0%,black_25%,black_82%,transparent_100%),linear-gradient(to_bottom,transparent_0%,black_18%,black_88%,transparent_100%)] [-webkit-mask-composite:source-in]"
        />
        <div className="absolute inset-0 bg-gradient-to-r from-[#EEF2F6] via-[#EEF2F6]/80 to-[#EEF2F6]/30" />
      </div>

      <div className="pointer-events-none absolute inset-y-0 left-0 hidden w-[560px] max-w-[55%] bg-gradient-to-r from-[#EEF2F6] via-[#EEF2F6]/70 to-transparent xl:block" />

      <div className="relative z-10 mx-auto w-full max-w-[1680px] px-4 pb-5 pt-4 sm:px-6 sm:pb-6 sm:pt-5 lg:px-8 lg:pb-5 lg:pt-5">
        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div className="min-w-0">
              <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#4F46E5]">
                OPERATIONS CONSOLE
              </p>
              <h1
                id="dashboard-hero-title"
                className="mt-1.5 text-3xl font-extrabold tracking-tight text-slate-900"
              >
                Dashboard
              </h1>
              <p className="mt-1.5 max-w-[600px] text-[13.5px] leading-snug text-slate-600 sm:text-[14.5px]">
                Live operational and financial overview for {dateLabel}.
              </p>
            </div>

            <button
              type="button"
              onClick={onViewReports}
              className="group inline-flex h-10 shrink-0 items-center gap-2 self-start rounded-xl bg-slate-900 px-4 text-[13px] font-semibold text-white shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:bg-[#4F46E5] hover:shadow-md focus:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5]/40 focus-visible:ring-offset-2 sm:mt-1"
            >
              <span className="flex h-4 w-4 items-end gap-[2px]" aria-hidden="true">
                <span className="h-[7px] w-[3px] rounded-[1px] bg-white/90" />
                <span className="h-[11px] w-[3px] rounded-[1px] bg-white/90" />
                <span className="h-[15px] w-[3px] rounded-[1px] bg-white/90" />
              </span>
              View Reports
              <ChevronRight
                className="h-4 w-4 text-white/70 transition-transform duration-200 group-hover:translate-x-0.5"
                strokeWidth={2.1}
                aria-hidden="true"
              />
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className={`${glassPill} text-slate-700`}>
              <span className="relative flex h-2 w-2 shrink-0" aria-hidden="true">
                <span
                  className={`absolute inline-flex h-full w-full animate-ping rounded-full opacity-75 ${live.ping}`}
                />
                <span className={`relative inline-flex h-2 w-2 rounded-full ${live.dot}`} />
              </span>
              {liveLabel}
            </span>

            <span className={glassPill}>
              <CalendarIcon />
              {dateChip}
            </span>

            <button
              type="button"
              onClick={onRefresh}
              aria-label="Refresh dashboard data"
              title="Refresh dashboard data"
              className={`${glassPill} transition-all duration-150 hover:-translate-y-0.5 hover:border-slate-300 hover:bg-white hover:text-slate-900 hover:shadow-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5]/30`}
            >
              {refreshing ? <RefreshIcon /> : <ClockIcon />}
              {refreshing ? 'Refreshing…' : lastUpdatedLabel}
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}

/* Small inline glyphs keep the hero's icon weight consistent without pulling
   another module's icon component into the page. */
function CalendarIcon() {
  return (
    <svg className="h-[15px] w-[15px] text-slate-500" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
      <rect x="3" y="5" width="18" height="16" rx="3" strokeWidth="1.8" />
      <path d="M8 3v4M16 3v4M3 10h18" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

function ClockIcon() {
  return (
    <svg className="h-[15px] w-[15px] text-slate-500" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="12" r="9" strokeWidth="1.8" />
      <path d="M12 7v5l3 2" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function RefreshIcon() {
  return (
    <svg className="h-[15px] w-[15px] animate-spin text-[#4F46E5]" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M20 11a8 8 0 1 0-2.3 6.1" strokeWidth="1.9" strokeLinecap="round" />
      <path d="M20 5v6h-6" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
