/**
 * MovementTimeline.jsx
 * ---------------------------------------------------------------------------
 * Full-width Movement History card: "What happened to this load from beginning
 * until now?" Every real timeline row is preserved; category chips filter the
 * view without mutating or dropping the source list.
 */

import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CalendarDays,
  CircleDot,
  FileText,
  History,
  PackageCheck,
  Radar,
  Truck,
} from 'lucide-react';

import {
  PILL_TONE,
  SOFT_TONE,
  TIMELINE_FILTERS,
  classifyEvent,
  cx,
  dateKey,
  formatDate,
  formatDateTime,
  formatTime,
} from './transitUtils';

function EventIcon({ item }) {
  if (item.bucket === 'document') return <FileText className="h-3.5 w-3.5" aria-hidden="true" />;
  if (item.tone === 'red') return <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />;
  if (item.tone === 'emerald') return <PackageCheck className="h-3.5 w-3.5" aria-hidden="true" />;
  if (item.bucket === 'tracking') return <Radar className="h-3.5 w-3.5" aria-hidden="true" />;
  if (item.tone === 'amber') return <Truck className="h-3.5 w-3.5" aria-hidden="true" />;
  return <CircleDot className="h-3.5 w-3.5" aria-hidden="true" />;
}

function EventContent({ item }) {
  if (item.doc) {
    const { highlight, docWord, action, status, statusTone, rawTail, parsed } = item.doc;
    return (
      <>
        {parsed ? (
          <div className="flex flex-wrap items-center gap-x-1.5 gap-y-1">
            <span className="inline-flex max-w-full items-center break-all rounded-md border border-[#C7D2FE] bg-[#EEF2FF] px-2 py-0.5 text-[12px] font-bold text-[#3730A3] tabular-nums">
              {highlight}
            </span>
            <span className="text-[12.5px] font-medium text-[#475569]">
              {docWord}{action}
            </span>
            {status ? (
              <span className={cx('inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.06em]', PILL_TONE[statusTone] || PILL_TONE.indigo)}>
                {status}
              </span>
            ) : null}
          </div>
        ) : (
          <p className="break-words text-[13px] font-semibold leading-snug text-[#0F172A]">{item.description}</p>
        )}
        {rawTail ? (
          <p className="mt-1 break-words text-[12px] leading-snug text-[#64748B]">{rawTail}</p>
        ) : null}
      </>
    );
  }
  return (
    <p className="break-words text-[13px] font-semibold leading-snug text-[#0F172A]">
      {item.description}
    </p>
  );
}

export default function MovementTimeline({ events }) {
  const [activeFilter, setActiveFilter] = useState('all');
  const rawEvents = Array.isArray(events) ? events : [];

  const classified = useMemo(
    () => rawEvents.map((event, index) => classifyEvent(event, index)),
    [rawEvents],
  );

  const counts = useMemo(() => {
    const base = { all: classified.length, milestone: 0, document: 0, tracking: 0 };
    for (const item of classified) {
      if (base[item.bucket] !== undefined) base[item.bucket] += 1;
    }
    return base;
  }, [classified]);

  const filtered = useMemo(
    () => (activeFilter === 'all'
      ? classified
      : classified.filter((item) => item.bucket === activeFilter)),
    [classified, activeFilter],
  );

  const groups = useMemo(() => {
    const result = [];
    const byKey = new Map();
    for (const item of filtered) {
      const key = dateKey(item.createdAt);
      if (!byKey.has(key)) {
        const group = {
          key,
          label: formatDate(item.createdAt) || 'Unknown date',
          items: [],
        };
        byKey.set(key, group);
        result.push(group);
      }
      byKey.get(key).items.push(item);
    }
    return result;
  }, [filtered]);

  return (
    <section
      id="movement-history"
      className="scroll-mt-24 overflow-hidden rounded-2xl md:scroll-mt-44 lg:scroll-mt-32 border border-[#E2E8F0] bg-white shadow-[0_2px_10px_-3px_rgba(15,23,42,0.07)]"
      aria-labelledby="movement-history-title"
    >
      <div className="relative border-b border-[#E2E8F0] px-4 pb-4 pt-5 sm:px-5">
        <div className="absolute inset-x-0 top-0 h-[3px] bg-[#2563EB]" aria-hidden="true" />
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex min-w-0 items-start gap-2.5">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#EFF6FF] text-[#2563EB]">
              <History className="h-4 w-4" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <h2 id="movement-history-title" className="text-[14px] font-bold leading-tight text-[#0F172A]">
                Movement History
              </h2>
              <p className="mt-0.5 text-[11.5px] leading-snug text-[#64748B]">
                What happened to this load from beginning until now?
              </p>
            </div>
          </div>
          <span className={cx('inline-flex shrink-0 items-center rounded-full border px-2.5 py-1 text-[11px] font-bold tabular-nums', PILL_TONE.blue)}>
            {classified.length} {classified.length === 1 ? 'event' : 'events'}
          </span>
        </div>

        <div
          className="mt-3.5 flex flex-wrap items-center gap-1.5"
          role="group"
          aria-label="Filter movement history by category"
        >
          {TIMELINE_FILTERS.map((filter) => {
            const active = activeFilter === filter.key;
            const count = counts[filter.key] ?? 0;
            return (
              <button
                key={filter.key}
                type="button"
                aria-pressed={active}
                onClick={() => setActiveFilter(filter.key)}
                className={cx(
                  'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1.5 text-[11.5px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]/30',
                  active
                    ? 'border-[#0B1E3B] bg-[#0B1E3B] text-white'
                    : 'border-[#E2E8F0] bg-[#F8FAFC] text-[#475569] hover:bg-[#F1F5F9]',
                )}
              >
                {filter.label}
                <span
                  className={cx(
                    'inline-flex min-w-[18px] items-center justify-center rounded-full px-1 py-0.5 text-[10px] font-bold tabular-nums',
                    active ? 'bg-white/15 text-white' : 'bg-white text-[#64748B]',
                  )}
                >
                  {count}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="px-4 py-4 sm:px-5 sm:py-5">
        {classified.length === 0 ? (
          <div className="rounded-xl border border-dashed border-[#E2E8F0] bg-[#F8FAFC] px-4 py-8 text-center">
            <History className="mx-auto h-6 w-6 text-[#94A3B8]" aria-hidden="true" />
            <p className="mt-2 text-[13px] font-semibold text-[#334155]">No movement recorded yet.</p>
            <p className="mt-0.5 text-[12px] text-[#64748B]">
              Events appear here as the trip moves through dispatch, transit and delivery.
            </p>
          </div>
        ) : filtered.length === 0 ? (
          <div className="rounded-xl border border-dashed border-[#E2E8F0] bg-[#F8FAFC] px-4 py-8 text-center">
            <p className="text-[13px] font-semibold text-[#334155]">No events in this category yet.</p>
            <button
              type="button"
              onClick={() => setActiveFilter('all')}
              className="mt-2 text-[12px] font-semibold text-[#2563EB] underline decoration-dotted underline-offset-2 hover:text-[#1D4ED8]"
            >
              Show all events
            </button>
          </div>
        ) : (
          <div>
            {groups.map((group) => (
              <div key={group.key} className="mt-5 first:mt-0">
                <div className="mb-3 flex items-center gap-3">
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.12em] text-[#64748B] tabular-nums">
                    <CalendarDays className="h-3.5 w-3.5" aria-hidden="true" />
                    {group.label}
                  </span>
                  <span className="h-px flex-1 bg-[#E2E8F0]" aria-hidden="true" />
                  <span className="shrink-0 text-[10.5px] font-semibold text-[#94A3B8] tabular-nums">
                    {group.items.length} {group.items.length === 1 ? 'event' : 'events'}
                  </span>
                </div>

                <ol className="space-y-4">
                  {group.items.map((item, index) => {
                    const isLast = index === group.items.length - 1;
                    return (
                      <li key={item.id} className="relative flex gap-3 sm:gap-4">
                        {!isLast ? (
                          <span
                            className="absolute bottom-[-16px] left-3.5 top-7 w-px bg-[#E2E8F0] sm:left-4 sm:top-8"
                            aria-hidden="true"
                          />
                        ) : null}
                        <span
                          className={cx(
                            'relative z-10 flex h-7 w-7 shrink-0 items-center justify-center rounded-full border sm:h-8 sm:w-8',
                            SOFT_TONE[item.tone] || SOFT_TONE.blue,
                          )}
                        >
                          <EventIcon item={item} />
                        </span>

                        <div className="min-w-0 flex-1 sm:flex sm:items-start sm:justify-between sm:gap-4">
                          <div className="min-w-0 flex-1">
                            <span
                              className={cx(
                                'inline-flex items-center rounded-full border px-1.5 py-0.5 text-[9.5px] font-bold uppercase tracking-[0.08em]',
                                PILL_TONE[item.tone] || PILL_TONE.blue,
                              )}
                            >
                              {item.kindLabel}
                            </span>
                            <div className="mt-1.5">
                              <EventContent item={item} />
                            </div>
                          </div>

                          <div
                            className="mt-1.5 shrink-0 text-[11px] text-[#64748B] tabular-nums sm:mt-0.5 sm:text-right"
                            title={formatDateTime(item.createdAt) || undefined}
                          >
                            <span className="font-semibold text-[#475569]">
                              {formatTime(item.createdAt) || '—'}
                            </span>
                          </div>
                        </div>
                      </li>
                    );
                  })}
                </ol>
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
