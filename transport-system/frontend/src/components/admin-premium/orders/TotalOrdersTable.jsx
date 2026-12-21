import React, { useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Clock, Eye, Truck, UserRound } from 'lucide-react';
import CopyButton from './CopyButton';
import OrderStagePill from './OrderStagePill';

const HEAD_LABEL =
  'text-[10.5px] font-semibold uppercase tracking-[0.08em] text-[#64748B] whitespace-nowrap';

function PendingPill({ title }) {
  return (
    <span
      title={title}
      className="inline-flex items-center rounded-md border border-[#FDE68A] bg-[#FFFBEB] px-1.5 py-0.5 text-[10.5px] font-semibold leading-4 text-[#D97706]"
    >
      Pending
    </span>
  );
}

export default function TotalOrdersTable({
  orders = [],
  selectedIds,
  onToggleSelect,
  onToggleSelectAll,
  onOpenQuickView,
}) {
  const selectAllRef = useRef(null);
  const selectedOnPage = orders.filter((order) => selectedIds?.has(order.bookingNumber)).length;
  const allSelected = orders.length > 0 && selectedOnPage === orders.length;
  const someSelected = selectedOnPage > 0 && !allSelected;

  useEffect(() => {
    if (selectAllRef.current) selectAllRef.current.indeterminate = someSelected;
  }, [someSelected]);

  return (
    <div className="overflow-hidden rounded-2xl border border-[#E2E8F0] bg-white shadow-sm">
      <div className="overflow-x-auto">
        <table className="w-full min-w-[1120px] border-collapse text-left align-middle">
          <thead>
            <tr className="border-b border-[#E2E8F0] bg-[#F8FAFC]">
              <th scope="col" className="w-10 py-3 pl-4 pr-1">
                <input
                  ref={selectAllRef}
                  type="checkbox"
                  checked={allSelected}
                  onChange={onToggleSelectAll}
                  aria-label={allSelected ? 'Deselect all orders on this page' : 'Select all orders on this page'}
                  className="h-3.5 w-3.5 cursor-pointer rounded border-[#CBD5E1] accent-[#0B1E3B] focus:ring-2 focus:ring-[#F59E0B]/30"
                />
              </th>
              <th scope="col" className={`px-3 py-3 ${HEAD_LABEL}`}>
                Booking No
              </th>
              <th scope="col" className={`px-3 py-3 ${HEAD_LABEL}`}>
                Customer
              </th>
              <th scope="col" className={`px-3 py-3 ${HEAD_LABEL}`}>
                Route
              </th>
              <th scope="col" className={`px-3 py-3 ${HEAD_LABEL}`}>
                Vehicle &amp; Driver
              </th>
              <th scope="col" className={`px-3 py-3 ${HEAD_LABEL}`}>
                Date
              </th>
              <th scope="col" className={`px-3 py-3 ${HEAD_LABEL}`}>
                Stage
              </th>
              <th scope="col" className={`px-3 py-3 text-right ${HEAD_LABEL}`}>
                Actions
              </th>
            </tr>
          </thead>
          <tbody>
            {orders.map((order) => {
              const checked = Boolean(selectedIds?.has(order.bookingNumber));
              return (
                <tr
                  key={order.bookingId ?? order.bookingNumber}
                  className="group border-b border-[#F1F5F9] transition-colors last:border-b-0 hover:bg-[#F8FAFC]"
                >
                  <td className="relative py-3.5 pl-4 pr-1">
                    <span
                      aria-hidden="true"
                      className="absolute inset-y-0 left-0 w-[3px] opacity-0 transition-opacity group-hover:opacity-100"
                      style={{ backgroundColor: order.stage?.dot }}
                    />
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => onToggleSelect?.(order)}
                      aria-label={`Select order ${order.bookingNumber}`}
                      className="h-3.5 w-3.5 cursor-pointer rounded border-[#CBD5E1] accent-[#0B1E3B] focus:ring-2 focus:ring-[#F59E0B]/30"
                    />
                  </td>

                  <td className="px-3 py-3.5">
                    <div className="flex items-center gap-0.5 whitespace-nowrap">
                      <Link
                        to={`/admin/bookings/${encodeURIComponent(order.bookingNumber)}`}
                        className="text-[12.5px] font-bold tracking-tight text-[#0F172A] tabular-nums transition-colors hover:text-[#D97706] focus:outline-none focus-visible:underline"
                      >
                        {order.bookingNumber}
                      </Link>
                      <CopyButton text={order.bookingNumber} label="Copy booking number" />
                    </div>
                    {order.tripId ? (
                      <Link
                        to={`/admin/trips/${encodeURIComponent(order.tripId)}`}
                        title={`Linked trip ${order.tripNumber || order.tripId}`}
                        className="mt-1 inline-flex max-w-full items-center gap-1 rounded-md border border-[#E2E8F0] bg-[#F8FAFC] px-1.5 py-0.5 text-[10.5px] font-medium text-[#334155] transition-colors hover:border-[#C7D2FE] hover:bg-[#EEF2FF] hover:text-[#4F46E5]"
                      >
                        <span
                          className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#4F46E5]"
                          aria-hidden="true"
                        />
                        <span className="truncate tabular-nums">
                          {order.tripNumber || `Trip #${order.tripId}`}
                        </span>
                      </Link>
                    ) : order.tripNumber ? (
                      <span className="mt-1 inline-flex max-w-full items-center gap-1 rounded-md border border-[#E2E8F0] bg-[#F8FAFC] px-1.5 py-0.5 text-[10.5px] font-medium text-[#334155]">
                        <span
                          className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#4F46E5]"
                          aria-hidden="true"
                        />
                        <span className="truncate tabular-nums">{order.tripNumber}</span>
                      </span>
                    ) : (
                      <p className="mt-1 text-[10.5px] text-[#94A3B8]">No linked trip</p>
                    )}
                  </td>

                  <td className="px-3 py-3.5">
                    {order.customerName ? (
                      <div className="flex min-w-0 items-center gap-2">
                        <span
                          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#EEF2FF] text-[10px] font-bold text-[#4F46E5]"
                          aria-hidden="true"
                        >
                          {order.customerInitials || '•'}
                        </span>
                        <div className="min-w-0">
                          <p
                            className="max-w-[140px] truncate text-[12.5px] font-medium text-[#0F172A]"
                            title={order.customerName}
                          >
                            {order.customerName}
                          </p>
                          {order.customerPhone ? (
                            <p className="mt-0.5 text-[10.5px] text-[#64748B] tabular-nums">
                              {order.customerPhone}
                            </p>
                          ) : (
                            <p className="mt-0.5 text-[10.5px] text-[#94A3B8]">No phone</p>
                          )}
                        </div>
                      </div>
                    ) : (
                      <div className="flex items-center gap-2">
                        <span
                          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#F1F5F9] text-[#64748B]"
                          aria-hidden="true"
                        >
                          <UserRound className="h-3.5 w-3.5" />
                        </span>
                        <span className="text-[12px] text-[#64748B]">Not linked</span>
                      </div>
                    )}
                  </td>

                  <td className="px-3 py-3.5">
                    <div
                      className="flex w-[200px] max-w-[220px] items-start gap-2"
                      title={`${order.originFull} → ${order.destinationFull}`}
                    >
                      <div className="mt-1 flex shrink-0 flex-col items-center" aria-hidden="true">
                        <span className="h-1.5 w-1.5 rounded-full bg-[#2563EB]" />
                        <span className="my-0.5 h-4 w-px bg-[#CBD5E1]" />
                        <span className="h-1.5 w-1.5 rounded-full bg-[#0D9488]" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[12px] font-medium leading-4 text-[#0F172A]">
                          {order.originShort}
                        </p>
                        <p className="mt-1.5 truncate text-[11.5px] leading-4 text-[#64748B]">
                          {order.destinationShort}
                        </p>
                      </div>
                    </div>
                  </td>

                  <td className="px-3 py-3.5">
                    <div className="flex min-w-[150px] flex-col gap-1">
                      <div className="flex items-center gap-1.5">
                        <Truck
                          className="h-3.5 w-3.5 shrink-0 text-[#64748B]"
                          aria-hidden="true"
                        />
                        {order.vehicleNumber ? (
                          <span
                            className="whitespace-nowrap font-mono text-[11.5px] font-semibold tracking-wide text-[#0F172A] tabular-nums"
                            title={order.vehicleType || order.vehicleNumber}
                          >
                            {order.vehicleNumber}
                          </span>
                        ) : (
                          <PendingPill title="Vehicle not assigned yet" />
                        )}
                      </div>
                      <div className="flex items-center gap-1.5">
                        <UserRound
                          className="h-3.5 w-3.5 shrink-0 text-[#64748B]"
                          aria-hidden="true"
                        />
                        {order.driverName ? (
                          <span
                            className="max-w-[150px] truncate text-[11.5px] font-medium text-[#0D9488]"
                            title={
                              order.driverMobile
                                ? `${order.driverName} · ${order.driverMobile}`
                                : order.driverName
                            }
                          >
                            {order.driverName}
                          </span>
                        ) : (
                          <PendingPill title="Driver not assigned yet" />
                        )}
                      </div>
                    </div>
                  </td>

                  <td className="px-3 py-3.5">
                    <p className="whitespace-nowrap text-[12px] font-medium text-[#0F172A] tabular-nums">
                      {order.dateLabel}
                    </p>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5">
                      {order.ageLabel ? (
                        <span className="text-[10.5px] text-[#64748B] tabular-nums">
                          {order.ageLabel}
                        </span>
                      ) : null}
                      {order.slaHint ? (
                        <span
                          className="inline-flex items-center gap-1 rounded-md border border-[#FDE68A] bg-[#FFFBEB] px-1.5 py-0.5 text-[10px] font-semibold text-[#92400E] tabular-nums"
                          title={`Awaiting vehicle / dispatch for more than 48 hours`}
                        >
                          <Clock className="h-2.5 w-2.5" aria-hidden="true" />
                          {order.slaHint}
                        </span>
                      ) : null}
                    </div>
                  </td>

                  <td className="px-3 py-3.5">
                    <OrderStagePill order={order} showProgress barClassName="w-24" />
                  </td>

                  <td className="px-3 py-3.5 text-right">
                    <div className="inline-flex items-center justify-end gap-1.5 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => onOpenQuickView?.(order)}
                        aria-label={`Quick preview ${order.bookingNumber}`}
                        title="Quick preview"
                        className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#E2E8F0] bg-white text-[#334155] transition-colors hover:bg-[#F8FAFC] hover:text-[#0F172A] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#F59E0B]/40"
                      >
                        <Eye className="h-4 w-4" aria-hidden="true" />
                      </button>
                      <Link
                        to={`/admin/bookings/${encodeURIComponent(order.bookingNumber)}`}
                        className="inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-[11.5px] font-semibold text-[#0B1E3B] transition-colors hover:bg-[#FFFBEB] hover:text-[#D97706] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#F59E0B]/40"
                      >
                        View
                        <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                      </Link>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
