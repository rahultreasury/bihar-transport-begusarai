/**
 * CustomerBillingPdf.js
 * ============================================================================
 * The printed face of a Bihar Transport Bill of Supply / Tax Invoice.
 *
 * DESIGN CONTRACT
 *   · A4, 40pt margins, navy #0F2942 and amber #D97706 headers.
 *   · Letterhead from `assets/btb-logo.png` with the registered GSTIN / PAN.
 *   · An 8%-opacity "BT BIHAR TRANSPORT" watermark on every page.
 *   · SINGLE_VEHICLE  → Transport Details block + 5-column service table.
 *   · MULTI_VEHICLE   → Trip Details block + 9-column trip table.
 *   · Additional-charges grid (8 printed fields), summary, exempt declaration,
 *     amount in words, bank details, UPI QR for the exact grand total.
 *   · Terms, authorised signatory and the four-column trust bar on every page.
 *
 * WHAT IT DOES NOT DO
 *   The renderer recalculates NOTHING. It reads the persisted invoice, its line
 *   items and its saved charge JSON. A draft preview passes the same shape in
 *   memory, so the preview and the downloaded document are one layout, not two.
 */

'use strict';

const path = require('path');
const PDFDocument = require('pdfkit');
const QRCode = require('qrcode');
const { amountInWords } = require('../utils/amountInWords');

/* -------------------------------------------------------------------------- */
/* Brand constants                                                            */
/* -------------------------------------------------------------------------- */

const NAVY = '#0F2942';
const AMBER = '#D97706';
const AMBER_LIGHT = '#FFF4DD';
const INK = '#0F172A';
const MUTED = '#64748B';
const LINE = '#CBD5E1';
const SOFT = '#F8FAFC';
const RED = '#B91C1C';
const GREEN = '#047857';
const WHITE = '#FFFFFF';

const COMPANY = Object.freeze({
  name: 'BIHAR TRANSPORT',
  gstin: '10BSNPS7600C1Z1',
  pan: 'BSNPS7600C',
  address: 'Harpur, Begusarai, Bihar - 851101, India',
  phone: '+91 82109 31799 | +91 87573 20018',
  email: 'info@bihartransport.in',
  website: 'www.bihartransport.in',
  bankName: 'HDFC Bank',
  bankAccount: '59208757320018',
  bankIfsc: 'HDFC0000755',
  bankBranch: 'Begusarai, Bihar',
  upiId: 'bihartransport@hdfcbank',
  signatory: 'Akshay',
  tagline: 'CONVERTING LOADS INTO TRUST SINCE 1998',
});

const LOGO_PATH = path.resolve(__dirname, '..', '..', 'assets', 'btb-logo.png');

const CHARGE_FIELDS = Object.freeze([
  ['loadingCharges', 'Loading Charges'],
  ['unloadingCharges', 'Unloading Charges'],
  ['packingCharges', 'Packing Charges'],
  ['detentionCharges', 'Detention Charges'],
  ['labourCharges', 'Labour Charges'],
  ['tollCharges', 'Toll Charges'],
  ['parkingCharges', 'Parking Charges'],
  ['otherCharges', 'Other Charges'],
]);

/* -------------------------------------------------------------------------- */
/* Formatting helpers                                                         */
/* -------------------------------------------------------------------------- */

function amount(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return 'Rs 0.00';
  return `Rs ${n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function compactAmount(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return 'Rs 0';
  return `Rs ${n.toLocaleString('en-IN', { maximumFractionDigits: 0 })}`;
}

function dateText(value) {
  if (!value) return '—';
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

function text(value, fallback = '—') {
  if (value === null || value === undefined) return fallback;
  const s = String(value).trim();
  return s === '' ? fallback : s;
}

function truncate(value, max = 60) {
  const s = text(value, '');
  return s.length > max ? `${s.slice(0, max - 1)}…` : s;
}

function supplyTitle(invoice) {
  const type = String(invoice.supply_type || 'EXEMPT_SUPPLY').toUpperCase();
  if (type === 'TAXABLE') return { title: 'TAX INVOICE', badge: '' };
  if (type === 'RCM') return { title: 'BILL OF SUPPLY', badge: ' (RCM)' };
  return { title: 'BILL OF SUPPLY', badge: ' (EXEMPT)' };
}

function supplyDescription(invoice) {
  const type = String(invoice.supply_type || 'EXEMPT_SUPPLY').toUpperCase();
  if (type === 'RCM') {
    return 'Reverse Charge Applicable (GST payable by recipient)';
  }
  if (type === 'TAXABLE') {
    const rate = Number(invoice.gst_percentage || 0);
    return `Taxable Supply${rate ? ` (GST @ ${rate}%)` : ''}`;
  }
  return 'Exempt Supply (GST Not Applicable)';
}

function chargeRows(invoice) {
  const json = invoice.additional_charges_json && typeof invoice.additional_charges_json === 'object'
    ? invoice.additional_charges_json
    : {};
  const rows = CHARGE_FIELDS.map(([key, label]) => ({
    key,
    label,
    value: Number(json[key] || 0),
  }));
  const sum = rows.reduce((total, row) => total + row.value, 0);
  const savedExtra = Number(invoice.extra_charges || 0);
  if (sum === 0 && savedExtra > 0) {
    const other = rows.find((row) => row.key === 'otherCharges');
    other.value = savedExtra;
  }
  return rows;
}

function normaliseLineItems(invoice, trip) {
  const items = Array.isArray(invoice.line_items) ? invoice.line_items : [];
  if (items.length > 0) return items;
  return [
    {
      sr_no: 1,
      trip_date: trip?.trip_date || invoice.invoice_date,
      lr_gr_no: trip?.dispatch?.lr_gr_number || null,
      from_location: trip?.pickup_city || trip?.pickup_location || null,
      to_location: trip?.drop_city || trip?.drop_location || null,
      vehicle_no: trip?.vehicle?.vehicle_number || trip?.vehicleHire?.vehicle?.vehicle_number || null,
      description: trip?.booking?.goods_description || 'Transportation Service',
      sac_code: '996511',
      qty_label: '1 Trip',
      qty: 1,
      rate: invoice.goods_amount || invoice.taxable_amount || invoice.final_price || 0,
      amount: invoice.goods_amount || invoice.taxable_amount || invoice.final_price || 0,
    },
  ];
}

/* -------------------------------------------------------------------------- */
/* Drawing helpers                                                            */
/* -------------------------------------------------------------------------- */

function ribbon(doc, x, y, width, label, { color = AMBER, height = 19, align = 'left' } = {}) {
  doc.save();
  doc.fillColor(color).rect(x, y, width, height).fill();
  doc.fillColor(WHITE).font('Helvetica-Bold').fontSize(8)
    .text(label, x + 6, y + 5.6, { width: width - 12, align, lineBreak: false });
  doc.restore();
  return y + height;
}

function cell(doc, value, x, y, width, {
  size = 7.4,
  bold = false,
  color = INK,
  align = 'left',
  height = 16,
} = {}) {
  doc.fillColor(color).font(bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(size)
    .text(text(value, ''), x, y, {
      width,
      height,
      align,
      ellipsis: true,
      lineBreak: false,
    });
}

function drawWatermark(doc) {
  const pageWidth = doc.page.width;
  const pageHeight = doc.page.height;
  doc.save();
  doc.translate(pageWidth / 2, pageHeight / 2);
  doc.rotate(-42, { origin: [0, 0] });
  doc.fillColor(NAVY)
    .font('Helvetica-Bold')
    .fontSize(64)
    .opacity(0.08)
    .text('BT BIHAR TRANSPORT', -pageWidth * 0.7, -30, {
      width: pageWidth * 1.4,
      align: 'center',
      characterSpacing: 4,
      lineBreak: false,
    });
  doc.opacity(1);
  doc.restore();
}

function drawDraftStamp(doc) {
  doc.save();
  doc.translate(doc.page.width / 2, doc.page.height / 2);
  doc.rotate(-30, { origin: [0, 0] });
  doc.fillColor(RED).font('Helvetica-Bold').fontSize(86).opacity(0.12)
    .text('DRAFT', -180, -40, { width: 360, align: 'center', lineBreak: false });
  doc.opacity(1);
  doc.restore();
}

function drawLetterhead(doc, invoice, { compact = false } = {}) {
  const LEFT = doc.page.margins.left;
  const RIGHT = doc.page.width - doc.page.margins.right;
  const WIDTH = RIGHT - LEFT;
  const docTitle = supplyTitle(invoice);

  doc.image(LOGO_PATH, LEFT, 28, { height: compact ? 28 : 40 });

  if (!compact) {
    doc.fillColor(MUTED).font('Helvetica').fontSize(6.8)
      .text(COMPANY.address, RIGHT - 215, 30, { width: 215, align: 'right' })
      .text(COMPANY.phone, RIGHT - 215, 40, { width: 215, align: 'right' })
      .text(COMPANY.email, RIGHT - 215, 50, { width: 215, align: 'right' })
      .text(COMPANY.website, RIGHT - 215, 60, { width: 215, align: 'right' });
  } else {
    doc.fillColor(MUTED).font('Helvetica').fontSize(6.8)
      .text(`${docTitle.title} ${invoice.invoice_number} · continued`, RIGHT - 250, 36, {
        width: 250,
        align: 'right',
      });
  }

  doc.moveTo(LEFT, compact ? 66 : 80).lineTo(RIGHT, compact ? 66 : 80)
    .strokeColor(AMBER).lineWidth(1.6).stroke();

  if (compact) {
    doc.y = 82;
    return 82;
  }

  let y = 88;
  doc.fillColor(AMBER).font('Helvetica-Bold').fontSize(10).text(COMPANY.name, LEFT, y);
  y += 13;
  doc.fillColor(INK).font('Helvetica').fontSize(7.2)
    .text(`GSTIN : ${COMPANY.gstin}`, LEFT, y)
    .text(`PAN : ${COMPANY.pan}`, LEFT, y + 10)
    .text('Transport Contractor & Commission Agent', LEFT, y + 20)
    .text(COMPANY.address, LEFT, y + 30, { width: 250 });

  const metaX = RIGHT - 245;
  let metaY = 88;
  doc.fillColor(AMBER).font('Helvetica-Bold').fontSize(11.5)
    .text(`${docTitle.title}${docTitle.badge}`, metaX, metaY, { width: 245, align: 'right' });
  metaY += 16;
  doc.fillColor(NAVY).font('Helvetica-Bold').fontSize(8.6)
    .text(`${docTitle.title} No. : ${invoice.invoice_number}`, metaX, metaY, { width: 245, align: 'right' });
  metaY += 13;
  doc.fillColor(INK).font('Helvetica').fontSize(7.4);
  doc.text(`Date : ${dateText(invoice.invoice_date || invoice.issued_at)}`, metaX, metaY, { width: 245, align: 'right' });
  metaY += 10;
  doc.text(`Due Date : ${dateText(invoice.due_at)}`, metaX, metaY, { width: 245, align: 'right' });
  metaY += 10;
  if (invoice.billing_period_from || invoice.billing_period_to) {
    doc.text(
      `Billing Period : ${dateText(invoice.billing_period_from)} to ${dateText(invoice.billing_period_to)}`,
      metaX,
      metaY,
      { width: 245, align: 'right' },
    );
    metaY += 10;
  }
  doc.text(`Place of Supply : ${text(invoice.place_of_supply, 'Bihar')}`, metaX, metaY, { width: 245, align: 'right' });
  metaY += 10;
  doc.text(`Supply Type : ${supplyDescription(invoice)}`, metaX, metaY, { width: 245, align: 'right' });
  metaY += 10;
  doc.text(`PO / Work Order No. : ${text(invoice.po_work_order_no, '—')}`, metaX, metaY, {
    width: 245,
    align: 'right',
  });

  doc.y = Math.max(y + 48, metaY + 8);
  return doc.y;
}

function drawBillTo(doc, invoice, customer) {
  const LEFT = doc.page.margins.left;
  const RIGHT = doc.page.width - doc.page.margins.right;
  const WIDTH = RIGHT - LEFT;

  let y = ribbon(doc, LEFT, doc.y + 5, WIDTH, 'BILL TO');
  y += 7;

  doc.fillColor(INK).font('Helvetica-Bold').fontSize(9.6)
    .text(text(customer.name || invoice.customer_name || invoice.billing_to), LEFT, y, { width: 300 });
  y = doc.y + 1;

  doc.fillColor(MUTED).font('Helvetica').fontSize(7.4);
  const lines = [];
  if (customer.contactPerson) lines.push(`Contact Person : ${customer.contactPerson}`);
  if (customer.address) lines.push(customer.address);
  if (customer.mobile) lines.push(`Mobile No. : ${customer.mobile}`);
  if (customer.email) lines.push(`Email : ${customer.email}`);
  lines.push(`GSTIN : ${text(customer.gstin || invoice.customer_gstin || invoice.gst_number, '—')}`);

  for (const line of lines.slice(0, 4)) {
    doc.fillColor(MUTED).font('Helvetica').fontSize(7.2)
      .text(line, LEFT, y, { width: WIDTH - 10, height: 10, ellipsis: true, lineBreak: false });
    y += 9.6;
  }

  doc.y = y + 4;
  return doc.y;
}

/* -------------------------------------------------------------------------- */
/* Footer                                                                     */
/* -------------------------------------------------------------------------- */

function drawFooter(doc, invoice, pageNumber, pageCount) {
  const LEFT = doc.page.margins.left;
  const RIGHT = doc.page.width - doc.page.margins.right;
  const WIDTH = RIGHT - LEFT;
  const pageHeight = doc.page.height;

  // The footer intentionally lives inside the bottom margin. PDFKit treats a
  // text run past the margin as "flow to a new page", which would append a
  // blank page to every document. Lift the margin for this pass only.
  const originalBottom = doc.page.margins.bottom;
  doc.page.margins.bottom = 0;
  try {
    const footerTop = pageHeight - 132;
    doc.moveTo(LEFT, footerTop).lineTo(RIGHT, footerTop).strokeColor(LINE).lineWidth(0.5).stroke();

    doc.fillColor(INK).font('Helvetica-Bold').fontSize(8)
      .text('Authorised Signatory', LEFT, footerTop + 8);
    doc.fillColor(MUTED).font('Helvetica').fontSize(7.4)
      .text(COMPANY.signatory, LEFT, footerTop + 19)
      .text(`For ${COMPANY.name}`, LEFT, footerTop + 29);

    const termsX = LEFT + 150;
    const termsWidth = WIDTH - 190;
    doc.fillColor(MUTED).font('Helvetica-Bold').fontSize(6.8)
      .text('TERMS & CONDITIONS', termsX, footerTop + 6, { width: termsWidth });

    const terms = String(invoice.terms || '')
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean)
      .slice(0, 4);
    let ty = footerTop + 15;
    for (const term of terms) {
      doc.fillColor(MUTED).font('Helvetica').fontSize(5.9)
        .text(term, termsX, ty, { width: termsWidth, height: 8, ellipsis: true, lineBreak: false });
      ty += 7.4;
    }

    doc.fillColor(MUTED).font('Helvetica').fontSize(6.4)
      .text(`Page ${pageNumber} of ${pageCount}`, RIGHT - 62, footerTop + 6, { width: 62, align: 'right' });

    const barY = pageHeight - 32;
    doc.fillColor(NAVY).rect(LEFT, barY, WIDTH, 24).fill();
    const trustItems = [
      ['SAFE DELIVERY', 'ON TIME, EVERY TIME'],
      ['RELIABLE PARTNER', 'YOU CAN TRUST'],
      ['CUSTOMER FOCUSED', 'SERVICE WE PRIORITIZE'],
      ['PAN INDIA SERVICE', 'WE DELIVER EVERYWHERE'],
    ];
    const colWidth = WIDTH / 4;
    trustItems.forEach(([head, sub], index) => {
      const x = LEFT + index * colWidth + 4;
      doc.fillColor(AMBER).font('Helvetica-Bold').fontSize(5.9)
        .text(head, x, barY + 4, { width: colWidth - 8, align: 'center', lineBreak: false });
      doc.fillColor(WHITE).font('Helvetica').fontSize(5.4)
        .text(sub, x, barY + 12, { width: colWidth - 8, align: 'center', lineBreak: false });
    });
  } finally {
    doc.page.margins.bottom = originalBottom;
  }
}

/* -------------------------------------------------------------------------- */
/* Main render                                                                */
/* -------------------------------------------------------------------------- */

async function renderBillOfSupplyPdf({
  invoice,
  lineItems = [],
  customer = {},
  trip = null,
  additionalCharges = null,
  draft = false,
}) {
  const charges = chargeRows({ ...invoice, additional_charges_json: additionalCharges || invoice.additional_charges_json });
  const qrBuffer = await QRCode.toBuffer(
    `upi://pay?pa=${COMPANY.upiId}&pn=${encodeURIComponent(COMPANY.name)}&am=${Number(invoice.grand_total || 0).toFixed(2)}&cu=INR`,
    { width: 220, margin: 1, color: { dark: NAVY, light: WHITE } },
  );

  return new Promise((resolve, reject) => {
    try {
      const doc = new PDFDocument({ size: 'A4', margin: 40, bufferPages: true });
      const chunks = [];
      doc.on('data', (chunk) => chunks.push(chunk));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', reject);

      const LEFT = doc.page.margins.left;
      const RIGHT = doc.page.width - doc.page.margins.right;
      const WIDTH = RIGHT - LEFT;
      const CONTENT_BOTTOM = doc.page.height - 136;
      const docTitle = supplyTitle(invoice);
      const items = normaliseLineItems({ ...invoice, line_items: lineItems }, trip);
      const isMulti = String(invoice.bill_format || 'SINGLE_VEHICLE').toUpperCase() === 'MULTI_VEHICLE';

      const newPage = () => {
        doc.addPage();
        drawWatermark(doc);
        drawLetterhead(doc, invoice, { compact: true });
        if (draft) drawDraftStamp(doc);
        return doc.y;
      };

      const ensure = (needed) => {
        if (doc.y + needed > CONTENT_BOTTOM) {
          doc.y = newPage();
        }
        return doc.y;
      };

      /* ── Page 1 letterhead ─────────────────────────────────────────────── */
      drawWatermark(doc);
      if (draft) drawDraftStamp(doc);
      doc.y = drawLetterhead(doc, invoice);
      doc.y = drawBillTo(doc, invoice, customer);

      /* ── Format-specific section ───────────────────────────────────────── */
      if (!isMulti) {
        doc.y = ribbon(doc, LEFT, doc.y + 3, WIDTH, 'TRANSPORT DETAILS');
        doc.y += 6;

        const first = items[0] || {};
        const details = [
          ['From', truncate(first.from_location || trip?.pickup_location, 64)],
          ['To', truncate(first.to_location || trip?.drop_location, 64)],
          ['Vehicle No.', text(first.vehicle_no || trip?.vehicle?.vehicle_number)],
          ['LR / GR No.', text(first.lr_gr_no || trip?.dispatch?.lr_gr_number)],
          ['Date of Service', dateText(first.trip_date || trip?.trip_date || invoice.invoice_date)],
          ['Trip No.', text(trip?.trip_number, '—')],
        ];

        const labelWidth = 82;
        const columnWidth = WIDTH / 2;
        const detailsTop = doc.y;
        for (let index = 0; index < details.length; index += 1) {
          const column = index % 2;
          const row = Math.floor(index / 2);
          const x = LEFT + column * columnWidth;
          const y = detailsTop + row * 14;
          doc.fillColor(MUTED).font('Helvetica').fontSize(7.2)
            .text(details[index][0], x, y, { width: labelWidth, lineBreak: false });
          doc.fillColor(INK).font('Helvetica-Bold').fontSize(7.3)
            .text(details[index][1], x + labelWidth, y, {
              width: columnWidth - labelWidth - 8,
              height: 12,
              ellipsis: true,
              lineBreak: false,
            });
        }
        doc.y = detailsTop + 3 * 14 + 4;

        /* 5-column service table */
        doc.y = ensure(80);
        const cols = [
          { label: 'SR. NO.', x: LEFT, width: 34, align: 'left' },
          { label: 'DESCRIPTION OF SERVICE', x: LEFT + 34, width: 235, align: 'left' },
          { label: 'SAC CODE', x: LEFT + 269, width: 66, align: 'center' },
          { label: 'QTY.', x: LEFT + 335, width: 55, align: 'center' },
          { label: 'AMOUNT', x: LEFT + 390, width: 125, align: 'right' },
        ];

        const tableHeader = () => {
          const headerY = doc.y;
          doc.fillColor(NAVY).rect(LEFT, headerY, WIDTH, 18).fill();
          cols.forEach((col) => {
            doc.fillColor(WHITE).font('Helvetica-Bold').fontSize(6.7)
              .text(col.label, col.x + 3, headerY + 5, { width: col.width - 6, align: col.align, lineBreak: false });
          });
          doc.y = headerY + 18;
        };

        tableHeader();

        let serial = 1;
        for (const item of items) {
          doc.y = ensure(20);
          const y = doc.y;
          const description = item.description && !/^transportation service$/i.test(item.description)
            ? `Freight Charges (${item.description})`
            : 'Freight Charges (Road Transport)';
          cell(doc, serial, cols[0].x + 3, y + 4, cols[0].width - 6);
          cell(doc, description, cols[1].x + 3, y + 4, cols[1].width - 6);
          cell(doc, item.sac_code || '996511', cols[2].x + 3, y + 4, cols[2].width - 6, { align: 'center' });
          cell(doc, item.qty_label || '1 Trip', cols[3].x + 3, y + 4, cols[3].width - 6, { align: 'center' });
          cell(doc, amount(item.amount), cols[4].x + 3, y + 4, cols[4].width - 6, { align: 'right', bold: true });
          doc.y = y + 15;
          doc.moveTo(LEFT, doc.y).lineTo(RIGHT, doc.y).strokeColor(LINE).lineWidth(0.3).stroke();
          serial += 1;
        }

        for (const charge of charges) {
          if (charge.value <= 0) continue;
          doc.y = ensure(20);
          const y = doc.y;
          cell(doc, serial, cols[0].x + 3, y + 4, cols[0].width - 6);
          cell(doc, charge.label, cols[1].x + 3, y + 4, cols[1].width - 6);
          cell(doc, '996511', cols[2].x + 3, y + 4, cols[2].width - 6, { align: 'center' });
          cell(doc, '1', cols[3].x + 3, y + 4, cols[3].width - 6, { align: 'center' });
          cell(doc, amount(charge.value), cols[4].x + 3, y + 4, cols[4].width - 6, { align: 'right', bold: true });
          doc.y = y + 15;
          doc.moveTo(LEFT, doc.y).lineTo(RIGHT, doc.y).strokeColor(LINE).lineWidth(0.3).stroke();
          serial += 1;
        }

        doc.y = ensure(22);
        const singleTotalY = doc.y;
        doc.fillColor(NAVY).rect(LEFT, singleTotalY, WIDTH, 20).fill();
        doc.fillColor(WHITE).font('Helvetica-Bold').fontSize(7.6)
          .text('Total (Before Tax)', cols[1].x + 3, singleTotalY + 6, { width: 300, lineBreak: false });
        doc.fillColor(WHITE).font('Helvetica-Bold').fontSize(8)
          .text(amount(invoice.taxable_amount ?? invoice.grand_total), cols[4].x + 3, singleTotalY + 5.6, {
            width: cols[4].width - 6,
            align: 'right',
            lineBreak: false,
          });
        doc.y = singleTotalY + 26;
      } else {
        /* MULTI_VEHICLE — 9-column trip table */
        doc.y = ribbon(doc, LEFT, doc.y + 3, WIDTH, 'TRIP DETAILS');
        doc.y += 6;

        const cols = [
          { label: 'SR', x: LEFT, width: 24, align: 'left' },
          { label: 'TRIP DATE', x: LEFT + 24, width: 56, align: 'left' },
          { label: 'LR / GR', x: LEFT + 80, width: 58, align: 'left' },
          { label: 'FROM', x: LEFT + 138, width: 66, align: 'left' },
          { label: 'TO', x: LEFT + 204, width: 66, align: 'left' },
          { label: 'VEHICLE', x: LEFT + 270, width: 62, align: 'left' },
          { label: 'DESCRIPTION', x: LEFT + 332, width: 86, align: 'left' },
          { label: 'SAC', x: LEFT + 418, width: 32, align: 'center' },
          { label: 'AMOUNT', x: LEFT + 450, width: 65, align: 'right' },
        ];

        const tableHeader = () => {
          const headerY = doc.y;
          doc.fillColor(NAVY).rect(LEFT, headerY, WIDTH, 18).fill();
          cols.forEach((col) => {
            doc.fillColor(WHITE).font('Helvetica-Bold').fontSize(5.8)
              .text(col.label, col.x + 2, headerY + 5.6, { width: col.width - 4, align: col.align, lineBreak: false });
          });
          doc.y = headerY + 18;
        };

        tableHeader();

        for (const item of items) {
          doc.y = ensure(18);
          const y = doc.y;
          const values = [
            item.sr_no || 1,
            dateText(item.trip_date || invoice.invoice_date),
            text(item.lr_gr_no),
            truncate(item.from_location, 18),
            truncate(item.to_location, 18),
            truncate(item.vehicle_no, 16),
            truncate(item.description, 22),
            item.sac_code || '996511',
            amount(item.amount),
          ];
          cols.forEach((col, index) => {
            cell(doc, values[index], col.x + 2, y + 4, col.width - 4, {
              size: 6.2,
              align: col.align,
              bold: index === cols.length - 1,
            });
          });
          doc.y = y + 15.5;
          doc.moveTo(LEFT, doc.y).lineTo(RIGHT, doc.y).strokeColor(LINE).lineWidth(0.3).stroke();
        }

        doc.y = ensure(22);
        const multiTotalY = doc.y;
        doc.fillColor(NAVY).rect(LEFT, multiTotalY, WIDTH, 20).fill();
        doc.fillColor(WHITE).font('Helvetica-Bold').fontSize(7.6)
          .text('Total Freight', cols[1].x + 2, multiTotalY + 6, { width: 300, lineBreak: false });
        doc.fillColor(WHITE).font('Helvetica-Bold').fontSize(7.8)
          .text(amount(invoice.goods_amount), cols[8].x + 2, multiTotalY + 5.8, {
            width: cols[8].width - 4,
            align: 'right',
            lineBreak: false,
          });
        doc.y = multiTotalY + 26;
      }

      /* ── Additional charges + summary ──────────────────────────────────── */
      doc.y = ensure(170);
      const gridTop = doc.y;
      const gap = 16;
      const leftWidth = (WIDTH - gap) / 2;
      const rightX = LEFT + leftWidth + gap;
      const rightWidth = leftWidth;

      let leftY = ribbon(doc, LEFT, gridTop, leftWidth, 'ADDITIONAL CHARGES');
      leftY += 6;
      for (const charge of charges) {
        doc.fillColor(MUTED).font('Helvetica').fontSize(7)
          .text(charge.label, LEFT + 5, leftY, { width: leftWidth - 78, lineBreak: false });
        doc.fillColor(INK).font('Helvetica').fontSize(7)
          .text(amount(charge.value), LEFT + leftWidth - 76, leftY, { width: 70, align: 'right', lineBreak: false });
        leftY += 12;
      }
      doc.moveTo(LEFT, leftY + 1).lineTo(LEFT + leftWidth, leftY + 1).strokeColor(AMBER).lineWidth(0.8).stroke();
      leftY += 5;
      doc.fillColor(NAVY).font('Helvetica-Bold').fontSize(7.4)
        .text('Total Additional Charges', LEFT + 5, leftY, { width: leftWidth - 78, lineBreak: false });
      doc.fillColor(AMBER).font('Helvetica-Bold').fontSize(7.6)
        .text(
          amount(invoice.extra_charges || charges.reduce((sum, row) => sum + row.value, 0)),
          LEFT + leftWidth - 76,
          leftY,
          { width: 70, align: 'right', lineBreak: false },
        );
      const leftBottom = leftY + 16;

      let rightY = ribbon(doc, rightX, gridTop, rightWidth, 'SUMMARY');
      rightY += 6;

      const taxAmount = Number(invoice.tax_amount || 0);
      const summaryRows = [
        ['Total (Before Tax)', amount(invoice.taxable_amount ?? invoice.grand_total), false],
        ['Total Additional Charges', amount(invoice.extra_charges || 0), false],
      ];
      if (String(invoice.supply_type).toUpperCase() === 'EXEMPT_SUPPLY') {
        summaryRows.push(['GST : Not Applicable (Exempt Supply)', 'Rs 0.00', false]);
      } else if (String(invoice.supply_type).toUpperCase() === 'RCM') {
        summaryRows.push(['GST : Reverse Charge (recipient pays)', 'Rs 0.00', false]);
      } else if (Number(invoice.igst || 0) > 0) {
        summaryRows.push([`IGST (${Number(invoice.gst_percentage || 0)}%)`, amount(invoice.igst), false]);
      } else if (Number(invoice.cgst || 0) > 0 || Number(invoice.sgst || 0) > 0) {
        const half = Number(invoice.gst_percentage || 0) / 2;
        summaryRows.push([`CGST (${half}%)`, amount(invoice.cgst), false]);
        summaryRows.push([`SGST (${half}%)`, amount(invoice.sgst), false]);
      } else {
        summaryRows.push(['GST', amount(taxAmount), false]);
      }

      for (const [label, value, strong] of summaryRows) {
        doc.fillColor(strong ? NAVY : MUTED).font(strong ? 'Helvetica-Bold' : 'Helvetica').fontSize(7)
          .text(label, rightX + 5, rightY, { width: rightWidth - 82, lineBreak: false });
        doc.fillColor(strong ? AMBER : INK).font('Helvetica-Bold').fontSize(7.2)
          .text(value, rightX + rightWidth - 80, rightY, { width: 74, align: 'right', lineBreak: false });
        rightY += 12.5;
      }

      rightY += 2;
      doc.fillColor(NAVY).rect(rightX, rightY, rightWidth, 22).fill();
      doc.fillColor(WHITE).font('Helvetica-Bold').fontSize(8.4)
        .text('GRAND TOTAL', rightX + 6, rightY + 7, { width: rightWidth - 96, lineBreak: false });
      doc.fillColor('#FBBF24').font('Helvetica-Bold').fontSize(10.5)
        .text(amount(invoice.grand_total), rightX + rightWidth - 108, rightY + 5.5, {
          width: 100,
          align: 'right',
          lineBreak: false,
        });
      const rightBottom = rightY + 26;

      doc.y = Math.max(leftBottom, rightBottom) + 6;

      /* ── Exempt declaration ────────────────────────────────────────────── */
      if (String(invoice.supply_type || 'EXEMPT_SUPPLY').toUpperCase() !== 'TAXABLE') {
        doc.y = ensure(20);
        const declaration = String(invoice.supply_type).toUpperCase() === 'RCM'
          ? 'GST is payable by the recipient under reverse charge. This Bill of Supply does not collect GST.'
          : 'This is a Bill of Supply for an exempt supply and does not contain GST as per applicable GST provisions.';
        doc.fillColor(RED).font('Helvetica-Bold').fontSize(6.5)
          .text(declaration, LEFT, doc.y, { width: WIDTH });
        doc.y += 10;
      }

      /* ── Amount in words ───────────────────────────────────────────────── */
      doc.y = ensure(30);
      doc.fillColor(MUTED).font('Helvetica-Bold').fontSize(7)
        .text('AMOUNT IN WORDS', LEFT, doc.y);
      doc.y += 9;
      doc.fillColor(INK).font('Helvetica').fontSize(8)
        .text(invoice.amount_in_words || amountInWords(invoice.grand_total || 0), LEFT, doc.y, {
          width: WIDTH,
        });
      doc.y += 6;

      /* ── Bank details + UPI QR ─────────────────────────────────────────── */
      doc.y = ensure(94);
      const bankTop = doc.y;
      let bankY = ribbon(doc, LEFT, bankTop, leftWidth, 'BANK DETAILS');
      bankY += 6;
      const bankLines = [
        `Name: ${COMPANY.bankName}`,
        `A/c No.: ${COMPANY.bankAccount}`,
        `IFSC: ${COMPANY.bankIfsc}`,
        `Branch: ${COMPANY.bankBranch}`,
        `UPI: ${COMPANY.upiId}`,
      ];
      for (const line of bankLines) {
        doc.fillColor(INK).font('Helvetica').fontSize(6.9)
          .text(line, LEFT + 5, bankY, { width: leftWidth - 10, lineBreak: false });
        bankY += 10;
      }

      const qrSize = 68;
      const qrX = rightX + rightWidth - qrSize - 10;
      const qrY = bankTop;
      doc.image(qrBuffer, qrX, qrY, { width: qrSize, height: qrSize });
      doc.fillColor(MUTED).font('Helvetica-Bold').fontSize(6.2)
        .text('SCAN & PAY', qrX - 5, qrY + qrSize + 3, { width: qrSize + 10, align: 'center' });
      doc.fillColor(MUTED).font('Helvetica').fontSize(5.6)
        .text(`UPI: ${COMPANY.upiId}`, qrX - 10, qrY + qrSize + 11, { width: qrSize + 20, align: 'center' });
      doc.fillColor(MUTED).font('Helvetica').fontSize(5.8)
        .text(`Amount: ${amount(invoice.grand_total)}`, qrX - 16, qrY + qrSize + 19, {
          width: qrSize + 32,
          align: 'center',
        });

      doc.y = Math.max(bankY, qrY + qrSize + 24) + 4;

      /* ── Footers on every buffered page ────────────────────────────────── */
      const range = doc.bufferedPageRange();
      for (let index = 0; index < range.count; index += 1) {
        doc.switchToPage(range.start + index);
        drawFooter(doc, invoice, index + 1, range.count);
      }

      doc.end();
    } catch (error) {
      reject(error);
    }
  });
}

module.exports = { renderBillOfSupplyPdf, COMPANY };
