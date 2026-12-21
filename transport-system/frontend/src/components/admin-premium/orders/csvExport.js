/**
 * csvExport.js — live-data CSV export with UTF-8 BOM so Excel opens
 * rupee symbols and Indian names correctly. Pure + null-safe.
 */

const CSV_COLUMNS = [
  ['Booking No', (o) => o.bookingNumber],
  ['Trip No', (o) => o.tripNumber || ''],
  ['Customer', (o) => o.customerName || 'Not linked'],
  ['Customer Phone', (o) => o.customerPhone || ''],
  ['Pickup', (o) => (o.originFull === '—' ? '' : o.originFull)],
  ['Drop', (o) => (o.destinationFull === '—' ? '' : o.destinationFull)],
  ['Vehicle', (o) => o.vehicleNumber || 'Pending'],
  ['Driver', (o) => o.driverName || 'Pending'],
  ['Driver Mobile', (o) => o.driverMobile || ''],
  ['Owner / Vendor', (o) => o.ownerName || ''],
  ['Pickup Date', (o) => o.pickupDate || ''],
  ['Stage', (o) => o.stage?.label || ''],
  ['Progress %', (o) => o.progressPct ?? ''],
  ['Fare (INR)', (o) => (o.fare ?? o.billed ?? '')],
  ['Total Paid (INR)', (o) => (o.paid ?? '')],
  ['Balance Due (INR)', (o) => (o.balanceDue ?? '')],
  ['Created At', (o) => o.createdAt || ''],
  ['Data Attention', (o) => (o.needsAttention ? (o.attentionLabels || []).join('; ') : '')],
];

function csvCell(value) {
  if (value === null || value === undefined) return '';
  const str = String(value);
  // Guard against spreadsheet formula injection for free-text cells.
  const safe = /^[=+\-@\t\r]/.test(str) && !/^[-\d]/.test(str) ? `'${str}` : str;
  if (/[",\r\n]/.test(safe)) return `"${safe.replace(/"/g, '""')}"`;
  return safe;
}

export function toCsv(orders = []) {
  const rows = Array.isArray(orders) ? orders : [];
  const header = CSV_COLUMNS.map(([label]) => csvCell(label)).join(',');
  const lines = rows.map((order) =>
    CSV_COLUMNS.map(([, getValue]) => {
      try {
        return csvCell(getValue(order));
      } catch {
        return '';
      }
    }).join(',')
  );
  return [header, ...lines].join('\r\n');
}

export function withBom(csv) {
  return `\uFEFF${csv || ''}`;
}

function todayStamp(date = new Date()) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(
    date.getDate()
  ).padStart(2, '0')}`;
}

export function downloadOrdersCsv(orders, { filenamePrefix = 'total-orders', date = new Date() } = {}) {
  const csv = withBom(toCsv(orders));
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${filenamePrefix}-${todayStamp(date)}.csv`;
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return { filename: a.download, csv };
}

export { CSV_COLUMNS };
