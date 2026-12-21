/**
 * AdditionalChargesCard.jsx — Additional charges (Slate/Navy accent).
 *
 * Real persistence:
 *   Customer rows → TripDispatch.company_charges
 *   Vendor rows   → TripDispatch.vendor_charges
 *   Saved through PATCH /trips/:id/dispatch { company_charges, vendor_charges }
 *   (both ledgers are always sent so one cannot wipe the other).
 *
 * The backend ledger stores only { id, label, amount }. Quantity is kept as a
 * display-only local value, and the quotation snapshot lines are read-only.
 */
import React, { useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, Loader2, Pencil, Plus, Trash2, Wallet, X } from 'lucide-react';
import DeliveryCard from './DeliveryCard';
import {
  cx,
  fmtQuantity,
  inr,
  inrOrZero,
  inputBase,
  ledgerTotal,
  normalizeLedgerRows,
  normalizeNumber,
} from './deliveryModel';

const BILL_TO_OPTIONS = ['Customer', 'Vendor'];

function newChargeId(billTo) {
  const prefix = billTo === 'Vendor' ? 'vendor' : 'company';
  return `${prefix}-${Date.now().toString(36)}-${Math.floor(Math.random() * 1000)}`;
}

const rowKeyOf = (billTo, id) => `${billTo}:${id}`;

export default function AdditionalChargesCard({
  companyCharges = [],
  vendorCharges = [],
  quotationLines = [],
  canPersist,
  busy,
  loadError = null,
  onSaveLedgers,
}) {
  const companyRows = useMemo(
    () => normalizeLedgerRows(companyCharges, 'Customer', 'company'),
    [companyCharges],
  );
  const vendorRows = useMemo(
    () => normalizeLedgerRows(vendorCharges, 'Vendor', 'vendor'),
    [vendorCharges],
  );
  const rows = useMemo(() => [...companyRows, ...vendorRows], [companyRows, vendorRows]);

  const [qtyMap, setQtyMap] = useState({});
  const [formOpen, setFormOpen] = useState(false);
  const [editingKey, setEditingKey] = useState(null);
  const [form, setForm] = useState({ label: '', billTo: 'Customer', quantity: '1', amount: '' });
  const [formError, setFormError] = useState(null);
  const [localNotice, setLocalNotice] = useState(null);
  const saving = busy === 'charges';
  const locked = !canPersist || saving;

  const customerTotal = ledgerTotal(companyRows);
  const vendorTotal = ledgerTotal(vendorRows);

  const resetForm = () => {
    setFormOpen(false);
    setEditingKey(null);
    setForm({ label: '', billTo: 'Customer', quantity: '1', amount: '' });
    setFormError(null);
  };

  const openAdd = () => {
    setLocalNotice(null);
    setEditingKey(null);
    setForm({ label: '', billTo: 'Customer', quantity: '1', amount: '' });
    setFormError(null);
    setFormOpen(true);
  };

  const openEdit = (row) => {
    setLocalNotice(null);
    setEditingKey(row.key);
    setForm({
      label: row.label === '—' ? '' : row.label,
      billTo: row.billTo,
      quantity: String(qtyMap[row.key] ?? 1),
      amount: String(row.amount ?? ''),
    });
    setFormError(null);
    setFormOpen(true);
  };

  const saveForm = async () => {
    setFormError(null);
    setLocalNotice(null);
    if (!canPersist) {
      setFormError('Charge ledgers could not be loaded, so saving is disabled.');
      return;
    }
    const label = String(form.label || '').trim();
    const amount = normalizeNumber(form.amount);
    const quantity = normalizeNumber(form.quantity);
    if (!label) {
      setFormError('Enter a charge name.');
      return;
    }
    if (amount === null || amount < 0) {
      setFormError('Enter an amount of 0 or more.');
      return;
    }
    if (quantity === null || quantity <= 0) {
      setFormError('Enter a quantity greater than 0.');
      return;
    }

    const nextCompany = companyRows.map((r) => ({ id: r.id, label: r.label, amount: r.amount }));
    const nextVendor = vendorRows.map((r) => ({ id: r.id, label: r.label, amount: r.amount }));

    if (editingKey) {
      const removeKey = (list, key) => list.filter((r) => rowKeyOf(r.billTo, r.id) !== key);
      const editedBillTo = form.billTo;
      const editedId = editingKey.slice(editingKey.indexOf(':') + 1);
      const filteredCompany = removeKey(companyRows, editingKey)
        .filter((r) => !(r.billTo === editedBillTo && r.id === editedId))
        .map((r) => ({ id: r.id, label: r.label, amount: r.amount }));
      const filteredVendor = removeKey(vendorRows, editingKey)
        .filter((r) => !(r.billTo === editedBillTo && r.id === editedId))
        .map((r) => ({ id: r.id, label: r.label, amount: r.amount }));
      const entry = { id: editedId, label, amount };
      const finalCompany = editedBillTo === 'Customer' ? [...filteredCompany, entry] : filteredCompany;
      const finalVendor = editedBillTo === 'Vendor' ? [...filteredVendor, entry] : filteredVendor;

      const ok = await onSaveLedgers(finalCompany, finalVendor);
      if (ok) {
        const targetKey = rowKeyOf(editedBillTo, editedId);
        setQtyMap((prev) => {
          const next = { ...prev };
          delete next[editingKey];
          next[targetKey] = quantity;
          return next;
        });
        setLocalNotice('Charge updated.');
        resetForm();
      }
      return;
    }

    const id = newChargeId(form.billTo);
    const entry = { id, label, amount };
    const finalCompany = form.billTo === 'Customer' ? [...nextCompany, entry] : nextCompany;
    const finalVendor = form.billTo === 'Vendor' ? [...nextVendor, entry] : nextVendor;
    const ok = await onSaveLedgers(finalCompany, finalVendor);
    if (ok) {
      setQtyMap((prev) => ({ ...prev, [rowKeyOf(form.billTo, id)]: quantity }));
      setLocalNotice('Charge added.');
      resetForm();
    }
  };

  const removeRow = async (row) => {
    if (!canPersist || saving) return;
    setLocalNotice(null);
    const nextCompany = companyRows
      .filter((r) => rowKeyOf(r.billTo, r.id) !== row.key)
      .map((r) => ({ id: r.id, label: r.label, amount: r.amount }));
    const nextVendor = vendorRows
      .filter((r) => rowKeyOf(r.billTo, r.id) !== row.key)
      .map((r) => ({ id: r.id, label: r.label, amount: r.amount }));
    const ok = await onSaveLedgers(nextCompany, nextVendor);
    if (ok) {
      setQtyMap((prev) => {
        const next = { ...prev };
        delete next[row.key];
        return next;
      });
      if (editingKey === row.key) resetForm();
      setLocalNotice('Charge removed.');
    }
  };

  return (
    <DeliveryCard
      title="Additional charges"
      subtitle="Customer and vendor charge ledgers"
      icon={Wallet}
      accent="slate"
      testId="additional-charges-card"
      badge={
        <button
          type="button"
          onClick={openAdd}
          disabled={locked}
          className="inline-flex items-center gap-1 rounded-lg border border-[#0B1E3B] bg-[#0B1E3B] px-2.5 py-1.5 text-[11.5px] font-semibold text-white transition hover:bg-[#14325B] disabled:cursor-not-allowed disabled:opacity-50"
        >
          <Plus size={13} aria-hidden="true" />
          Add charge
        </button>
      }
    >
      {!canPersist ? (
        <p className="mb-3 flex items-start gap-2 rounded-xl border border-[#FDE68A] bg-[#FFFBEB] px-3 py-2 text-[11px] leading-snug text-[#92400E]">
          <AlertTriangle size={13} className="mt-0.5 shrink-0" aria-hidden="true" />
          The charge ledger could not be loaded, so editing is disabled to avoid overwriting stored charges.
          {loadError ? ` (${loadError})` : ''}
        </p>
      ) : null}

      {formOpen ? (
        <div className="mb-3 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3">
          <div className="flex items-center justify-between gap-2">
            <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-[#0B1E3B]">
              {editingKey ? 'Edit charge' : 'New charge'}
            </p>
            <button
              type="button"
              onClick={resetForm}
              className="rounded-md p-1 text-slate-400 transition hover:bg-white hover:text-slate-700"
              aria-label="Close charge form"
            >
              <X size={14} aria-hidden="true" />
            </button>
          </div>
          <div className="mt-2 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            <label className="col-span-2 block sm:col-span-2">
              <span className="text-[10px] font-bold uppercase tracking-[0.12em] text-slate-500">
                Charge
              </span>
              <input
                type="text"
                aria-label="Charge name"
                value={form.label}
                onChange={(e) => setForm((f) => ({ ...f, label: e.target.value }))}
                placeholder="e.g. Loading charge"
                className={cx(inputBase, 'mt-1 bg-white')}
              />
            </label>
            <label className="block">
              <span className="text-[10px] font-bold uppercase tracking-[0.12em] text-slate-500">
                Bill to
              </span>
              <select
                aria-label="Bill to"
                value={form.billTo}
                onChange={(e) => setForm((f) => ({ ...f, billTo: e.target.value }))}
                className={cx(inputBase, 'mt-1 bg-white pr-1.5')}
              >
                {BILL_TO_OPTIONS.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className="text-[10px] font-bold uppercase tracking-[0.12em] text-slate-500">
                Quantity
              </span>
              <input
                type="number"
                inputMode="decimal"
                min="0"
                step="any"
                aria-label="Charge quantity"
                value={form.quantity}
                onChange={(e) => setForm((f) => ({ ...f, quantity: e.target.value }))}
                className={cx(inputBase, 'mt-1 bg-white tabular-nums')}
              />
            </label>
            <label className="col-span-2 block sm:col-span-2">
              <span className="text-[10px] font-bold uppercase tracking-[0.12em] text-slate-500">
                Amount (₹)
              </span>
              <input
                type="number"
                inputMode="decimal"
                min="0"
                step="any"
                aria-label="Charge amount"
                value={form.amount}
                onChange={(e) => setForm((f) => ({ ...f, amount: e.target.value }))}
                placeholder="0.00"
                className={cx(inputBase, 'mt-1 bg-white tabular-nums')}
              />
            </label>
          </div>
          {formError ? (
            <p role="alert" className="mt-2 text-[11px] font-semibold text-[#B91C1C]">
              {formError}
            </p>
          ) : null}
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={saveForm}
              disabled={locked}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#F59E0B] px-3 py-1.5 text-[11.5px] font-bold text-white transition hover:bg-[#D97706] disabled:cursor-not-allowed disabled:opacity-50"
            >
              {saving ? <Loader2 size={13} className="animate-spin" aria-hidden="true" /> : null}
              {saving ? 'Saving…' : editingKey ? 'Save changes' : 'Save charge'}
            </button>
            <button
              type="button"
              onClick={resetForm}
              disabled={saving}
              className="rounded-lg border border-[#E2E8F0] bg-white px-3 py-1.5 text-[11.5px] font-semibold text-[#0B1E3B] transition hover:bg-[#F8FAFC] disabled:opacity-50"
            >
              Cancel
            </button>
          </div>
        </div>
      ) : null}

      <div className="overflow-x-auto rounded-xl border border-[#E2E8F0]">
        <table className="w-full min-w-[540px] border-collapse text-left text-[12px]">
          <thead className="bg-[#F8FAFC]">
            <tr className="text-[10px] font-bold uppercase tracking-[0.12em] text-slate-500">
              <th scope="col" className="px-3 py-2 font-bold">Charge</th>
              <th scope="col" className="px-3 py-2 font-bold">Bill to</th>
              <th scope="col" className="px-3 py-2 text-right font-bold">Quantity</th>
              <th scope="col" className="px-3 py-2 text-right font-bold">Amount</th>
              <th scope="col" className="px-3 py-2 text-right font-bold">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E2E8F0] bg-white">
            {rows.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-3 py-5 text-center text-[12px] text-slate-500">
                  No additional charges recorded.
                </td>
              </tr>
            ) : (
              rows.map((row) => (
                <tr key={row.key} className="align-middle">
                  <td className="max-w-[200px] break-words px-3 py-2 font-semibold text-[#0B1E3B]">
                    {row.label}
                  </td>
                  <td className="px-3 py-2">
                    <span
                      className={cx(
                        'inline-flex rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.06em]',
                        row.billTo === 'Customer'
                          ? 'border border-[#C7D2FE] bg-[#EEF2FF] text-[#4338CA]'
                          : 'border border-[#FDE68A] bg-[#FFFBEB] text-[#92400E]',
                      )}
                    >
                      {row.billTo}
                    </span>
                  </td>
                  <td className="px-3 py-2 text-right text-slate-600 tabular-nums">
                    {fmtQuantity(qtyMap[row.key] ?? 1)}
                  </td>
                  <td className="px-3 py-2 text-right font-semibold text-[#0B1E3B] tabular-nums">
                    {inr(row.amount)}
                  </td>
                  <td className="px-3 py-2">
                    <div className="flex justify-end gap-1">
                      <button
                        type="button"
                        onClick={() => openEdit(row)}
                        disabled={locked}
                        aria-label={`Edit ${row.label}`}
                        title="Edit charge"
                        className="rounded-md border border-[#E2E8F0] bg-white p-1.5 text-slate-500 transition hover:border-[#6366F1] hover:text-[#4338CA] disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        <Pencil size={12} aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        onClick={() => removeRow(row)}
                        disabled={locked}
                        aria-label={`Delete ${row.label}`}
                        title="Delete charge"
                        className="rounded-md border border-[#E2E8F0] bg-white p-1.5 text-slate-500 transition hover:border-[#FCA5A5] hover:text-[#B91C1C] disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        <Trash2 size={12} aria-hidden="true" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <div className="mt-3 grid grid-cols-2 gap-2">
        <div className="min-w-0 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2.5">
          <p className="text-[10px] font-bold uppercase tracking-[0.1em] text-slate-500">
            Customer total
          </p>
          <p className="mt-0.5 break-words text-[14px] font-bold text-[#0B1E3B] tabular-nums">
            {inrOrZero(customerTotal)}
          </p>
        </div>
        <div className="min-w-0 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2.5">
          <p className="text-[10px] font-bold uppercase tracking-[0.1em] text-slate-500">
            Vendor total
          </p>
          <p className="mt-0.5 break-words text-[14px] font-bold text-[#0B1E3B] tabular-nums">
            {inrOrZero(vendorTotal)}
          </p>
        </div>
      </div>

      {quotationLines.length > 0 ? (
        <details className="mt-3 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2">
          <summary className="cursor-pointer text-[11.5px] font-semibold text-slate-600">
            Quotation snapshot lines ({quotationLines.length}) — read-only
          </summary>
          <ul className="mt-2 space-y-1">
            {quotationLines.map((line, index) => (
              <li
                key={`${line?.charge_name || 'line'}-${index}`}
                className="flex items-baseline justify-between gap-3 border-b border-[#E2E8F0] pb-1 text-[11.5px] last:border-b-0 last:pb-0"
              >
                <span className="min-w-0 truncate text-slate-700">
                  {line?.charge_name || 'Charge'}{' '}
                  <span className="text-slate-400 tabular-nums">
                    ({fmtQuantity(line?.quantity, line?.quantity_unit)} × {inr(line?.rate)})
                  </span>
                </span>
                <span className="shrink-0 font-semibold text-[#0B1E3B] tabular-nums">
                  {inr(line?.total)}
                </span>
              </li>
            ))}
          </ul>
        </details>
      ) : null}

      {localNotice ? (
        <p role="status" className="mt-2 flex items-start gap-1.5 rounded-xl border border-[#A7F3D0] bg-[#ECFDF5] px-3 py-2 text-[11px] font-semibold text-[#047857]">
          <CheckCircle2 size={13} className="mt-0.5 shrink-0" aria-hidden="true" />
          {localNotice}
        </p>
      ) : null}

      <p className="mt-2.5 text-[11px] leading-snug text-slate-500">
        Editable charges persist to the trip's customer/vendor ledgers. Quantity is
        display-only because the ledger API stores only charge name and amount. Quotation
        snapshot lines are read-only reference values.
      </p>
    </DeliveryCard>
  );
}
