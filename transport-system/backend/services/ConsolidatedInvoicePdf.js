/**
 * ConsolidatedInvoicePdf.js
 * ============================================================================
 * PDF renderer for consolidated multi-trip customer invoices.
 * 
 * Based on the Bihar Transport brand: Navy blue (#0f172a) and Orange (#b45309)
 * Professional A4 layout with multi-trip table, running headers, proper pagination.
 */

const PDFDocument = require('pdfkit');

function inr(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return '—';
  return `₹${n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function fmtDate(value) {
  if (!value) return '—';
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}

function amountInWords(num) {
  // Indian numbering system: lakhs, crores
  const ones = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine'];
  const teens = ['Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
  const tens = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

  function convertHundreds(n) {
    let str = '';
    if (n >= 100) {
      str += ones[Math.floor(n / 100)] + ' Hundred ';
      n %= 100;
    }
    if (n >= 20) {
      str += tens[Math.floor(n / 10)] + ' ';
      n %= 10;
    } else if (n >= 10) {
      str += teens[n - 10] + ' ';
      n = 0;
    }
    if (n > 0) str += ones[n] + ' ';
    return str;
  }

  if (num === 0) return 'Zero Rupees Only';
  
  let str = '';
  const crore = Math.floor(num / 10000000);
  num %= 10000000;
  if (crore) str += convertHundreds(crore) + 'Crore ';
  
  const lakh = Math.floor(num / 100000);
  num %= 100000;
  if (lakh) str += convertHundreds(lakh) + 'Lakh ';
  
  const thousand = Math.floor(num / 1000);
  num %= 1000;
  if (thousand) str += convertHundreds(thousand) + 'Thousand ';
  
  if (num > 0) str += convertHundreds(num);
  
  str += 'Rupees';
  const paise = Math.round((Number(num.toFixed(2)) % 1) * 100);
  if (paise > 0) str += ' and ' + convertHundreds(paise) + 'Paise';
  
  return str.trim() + ' Only';
}

/**
 * Render consolidated invoice to PDF buffer.
 */
async function renderConsolidatedInvoicePdf({ invoice, customer, position }) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ 
      size: 'A4', 
      margin: 40,
      bufferPages: true,
    });
    const chunks = [];

    doc.on('data', (c) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const PAGE_W = doc.page.width;
    const LEFT = doc.page.margins.left;
    const RIGHT = PAGE_W - doc.page.margins.right;
    const INK = '#0f172a';
    const MUTED = '#64748b';
    const LINE = '#cbd5e1';
    const BRAND = '#b45309';
    const BRAND_LIGHT = '#fff7ed';

    // Store line items for repeated header rendering
    const lineItems = invoice.line_items || [];

    // ============================================================
    // HEADER RENDERER (repeated on each page)
    // ============================================================
    const renderHeader = (isFirstPage = false) => {
      if (!isFirstPage) {
        doc.addPage();
      }

      // Company header
      doc.fillColor(BRAND).font('Helvetica-Bold').fontSize(20).text('Bihar Transport', LEFT, doc.y);
      doc.fillColor(MUTED).font('Helvetica').fontSize(9)
        .text('Road Freight Services · Begusarai, Bihar', { continued: false });
      
      doc.moveDown(0.5);
      doc.fillColor(INK).font('Helvetica-Bold').fontSize(16).text('CONSOLIDATED INVOICE', { align: 'right' });
      doc.fillColor(MUTED).font('Helvetica').fontSize(9)
        .text(invoice.invoice_number, { align: 'right' });

      doc.moveDown(0.8);
      const headerTop = doc.y;
      
      // "CONSOLIDATED INVOICE" badge
      doc.fillColor(BRAND).font('Helvetica-Bold').fontSize(8)
        .text('CONSOLIDATED INVOICE — MULTIPLE TRIPS', LEFT, headerTop, { 
          width: RIGHT - LEFT, 
          characterSpacing: 0.6 
        });

      // Disclaimer
      doc.font('Helvetica').fontSize(7).fillColor(MUTED)
        .text(
          'This is an internal consolidated customer invoice. It is not a GST e-invoice: no IRN has been generated.',
          LEFT,
          doc.y + 2,
          { width: RIGHT - LEFT },
        );

      doc.moveDown(1);

      // Bill To / Invoice Details (two columns)
      const colW = (RIGHT - LEFT) / 2 - 10;
      const metaTop = doc.y;

      // Bill To
      doc.fillColor(MUTED).font('Helvetica-Bold').fontSize(8).text('BILL TO', LEFT, metaTop);
      doc.fillColor(INK).font('Helvetica-Bold').fontSize(10)
        .text(customer?.name || invoice.billing_to || '—', LEFT, doc.y + 2, { width: colW });
      doc.fillColor(MUTED).font('Helvetica').fontSize(8);
      if (customer?.contact_person) doc.text(customer.contact_person, { width: colW });
      if (customer?.address) doc.text(customer.address, { width: colW });
      const cityState = [customer?.city, customer?.state].filter(Boolean).join(', ');
      if (cityState) doc.text(cityState, { width: colW });
      if (customer?.phone) doc.text(`Phone: ${customer.phone}`, { width: colW });
      if (customer?.gst_number) doc.text(`GSTIN: ${customer.gst_number}`, { width: colW });

      // Invoice Details
      const metaLeft = LEFT + colW + 20;
      let metaY = metaTop;
      doc.fillColor(MUTED).font('Helvetica-Bold').fontSize(8).text('INVOICE DETAILS', metaLeft, metaY);
      metaY = doc.y + 3;
      doc.font('Helvetica').fontSize(8).fillColor(INK);
      
      const metaRows = [
        ['Invoice Number', invoice.invoice_number],
        ['Invoice Date', fmtDate(invoice.invoice_date || invoice.issued_at || invoice.created_at)],
        ['Due Date', fmtDate(invoice.due_at)],
        ['Invoice Type', 'Consolidated (Multi-Trip)'],
        ['Trip Count', String(invoice.line_items?.length || 0)],
        ['Invoice Status', invoice.status],
        ['Payment Status', invoice.payment_status],
      ];
      
      for (const [label, value] of metaRows) {
        doc.fillColor(MUTED).font('Helvetica').fontSize(7).text(label, metaLeft, metaY, { width: 70 });
        doc.fillColor(INK).font('Helvetica-Bold').fontSize(8)
          .text(String(value ?? '—'), metaLeft + 72, metaY, { width: colW - 72 });
        metaY = Math.max(doc.y, metaY + 12) + 1;
      }

      doc.y = Math.max(doc.y, metaY) + 12;

      // Period
      if (invoice.line_items?.length) {
        const dates = invoice.line_items
          .map(l => l.trip?.trip_date)
          .filter(d => d && !Number.isNaN(new Date(d).getTime()))
          .map(d => new Date(d));
        if (dates.length) {
          const start = new Date(Math.min(...dates));
          const end = new Date(Math.max(...dates));
          doc.fillColor(MUTED).font('Helvetica').fontSize(8)
            .text(`Billing Period: ${fmtDate(start)} to ${fmtDate(end)}`, LEFT, doc.y, { width: RIGHT - LEFT });
          doc.moveDown(0.5);
        }
      }

      // Table header
      renderTableHeader();
    };

    const TABLE_COLS = [
      { key: 'sr', label: 'Sr', x: LEFT, width: 35 },
      { key: 'tripDate', label: 'Trip Date', x: LEFT + 40, width: 70 },
      { key: 'tripId', label: 'Trip ID', x: LEFT + 115, width: 75 },
      { key: 'lrGr', label: 'LR/GR', x: LEFT + 195, width: 65 },
      { key: 'from', label: 'From', x: LEFT + 265, width: 75 },
      { key: 'to', label: 'To', x: LEFT + 345, width: 75 },
      { key: 'vehicle', label: 'Vehicle', x: LEFT + 425, width: 65 },
      { key: 'sac', label: 'SAC', x: LEFT + 495, width: 45 },
      { key: 'amount', label: 'Amount', x: RIGHT - 75, width: 70, align: 'right' },
    ];

    const renderTableHeader = () => {
      const y = doc.y;
      doc.fillColor(MUTED).font('Helvetica-Bold').fontSize(7);
      
      TABLE_COLS.forEach(col => {
        doc.text(col.label, col.x, y, { width: col.width, align: col.align || 'left' });
      });
      
      doc.y = y + 12;
      doc.moveTo(LEFT, doc.y).lineTo(RIGHT, doc.y).strokeColor(LINE).lineWidth(0.5).stroke();
      doc.moveDown(0.3);
    };

    // ============================================================
    // START RENDERING
    // ============================================================
    
    // First page header
    renderHeader(true);

    // ============================================================
    // TRIP LINE ITEMS TABLE
    // ============================================================
    let sr = 1;
    let totalFreight = 0;
    let totalLoading = 0;
    let totalUnloading = 0;
    let totalDetention = 0;
    let totalOther = 0;
    let totalDiscount = 0;

    for (const item of lineItems) {
      const trip = item.trip;
      if (!trip) continue;

      // Check if we need a new page (leave space for totals + footer)
      if (doc.y > doc.page.height - 180) {
        renderHeader(false);
      }

      const y = doc.y;
      const freight = Number(trip.freight_amount || 0);
      totalFreight += freight;

      doc.fillColor(INK).font('Helvetica').fontSize(7.5);
      
      TABLE_COLS.forEach(col => {
        let text = '';
        switch (col.key) {
          case 'sr': text = String(sr); break;
          case 'tripDate': text = fmtDate(trip.trip_date); break;
          case 'tripId': text = trip.trip_number || '—'; break;
          case 'lrGr': text = trip.lr_gr_number || '—'; break;
          case 'from': text = trip.pickup_city || trip.pickup_location || '—'; break;
          case 'to': text = trip.drop_city || trip.drop_location || '—'; break;
          case 'vehicle': text = trip.vehicle?.vehicle_number || '—'; break;
          case 'sac': text = item.sac_code || '996511'; break;
          case 'amount': text = inr(item.amount); break;
        }
        doc.text(text, col.x, y, { width: col.width, align: col.align || 'left' });
      });

      doc.y = y + 14;
      sr++;

      // Thin line between rows
      doc.moveTo(LEFT, doc.y).lineTo(RIGHT, doc.y).strokeColor('#e2e8f0').lineWidth(0.3).stroke();
      doc.moveDown(0.2);
    }

    // ============================================================
    // TOTALS SECTION
    // ============================================================
    doc.moveDown(1);

    // Additional charge breakdown (if any line items have breakdown in metadata)
    // For now, show consolidated totals
    const taxableAmount = Number(invoice.taxable_amount || invoice.total_amount || invoice.goods_amount || 0);
    const taxAmount = Number(invoice.tax_amount || 0);
    const grandTotal = Number(invoice.grand_total || invoice.total_amount || invoice.final_price || 0);

    const totals = [];
    totals.push(['Total Freight', inr(totalFreight)]);
    totals.push(['Loading Charges', inr(totalLoading)]);
    totals.push(['Unloading Charges', inr(totalUnloading)]);
    totals.push(['Detention Charges', inr(totalDetention)]);
    totals.push(['Other Charges', inr(totalOther)]);
    if (totalDiscount > 0) totals.push(['Discount', `-${inr(totalDiscount)}`]);
    
    // GST line
    const gstLabel = invoice.gst_type
      ? `GST (${invoice.gst_type}${invoice.gst_percentage ? ` @ ${invoice.gst_percentage}%` : ''})`
      : 'GST';
    if (taxAmount > 0) {
      totals.push([gstLabel, inr(taxAmount)]);
    } else {
      totals.push([gstLabel, 'Not configured']);
    }

    totals.push(['Grand Total', inr(grandTotal)]);

    if (position) {
      totals.push(['Amount Received', inr(position.received)]);
      totals.push(['Balance Due', inr(position.balance)]);
    }

    // Previous outstanding / current outstanding for consolidated view
    // (Would need customer ledger lookup - placeholder for now)
    // totals.push(['Previous Outstanding', inr(0)]);
    // totals.push(['Current Outstanding', inr(position?.balance || 0)]);

    const labelX = RIGHT - 220;
    const valueX = RIGHT - 100;
    let ty = doc.y;

    for (let i = 0; i < totals.length; i++) {
      const [label, value] = totals[i];
      const emphasise = label === 'Grand Total' || label === 'Balance Due';
      
      if (doc.y > doc.page.height - 100) {
        renderHeader(false);
        ty = doc.y;
      }

      doc.fillColor(emphasise ? INK : MUTED).font(emphasise ? 'Helvetica-Bold' : 'Helvetica').fontSize(emphasise ? 10 : 9)
        .text(label, labelX, ty, { width: 115 });
      doc.fillColor(INK).font('Helvetica-Bold').fontSize(emphasise ? 10 : 9)
        .text(value, valueX, ty, { width: 95, align: 'right' });
      ty = doc.y = ty + (emphasise ? 18 : 14);
    }

    doc.y = ty + 10;

    // ============================================================
    // AMOUNT IN WORDS
    // ============================================================
    if (doc.y > doc.page.height - 100) {
      renderHeader(false);
    }
    
    doc.fillColor(MUTED).font('Helvetica-Bold').fontSize(8).text('AMOUNT IN WORDS', LEFT, doc.y);
    doc.moveDown(0.3);
    doc.fillColor(INK).font('Helvetica').fontSize(9)
      .text(amountInWords(grandTotal), LEFT, doc.y, { width: RIGHT - LEFT });

    // ============================================================
    // GST SPLIT DISCLOSURE
    // ============================================================
    doc.moveDown(1.5);
    if (invoice.cgst === null && invoice.sgst === null && invoice.igst === null) {
      doc.fillColor(MUTED).font('Helvetica').fontSize(7)
        .text(
          'No CGST / SGST / IGST split is shown because the confirmed quotation for this consignment ' +
          'does not record one. The GST above is stated as a single line exactly as it was agreed.',
          LEFT, doc.y, { width: RIGHT - LEFT }
        );
    }

    // ============================================================
    // TERMS & CONDITIONS
    // ============================================================
    doc.moveDown(1.5);
    const termsY = doc.y;
    if (termsY > doc.page.height - 120) {
      renderHeader(false);
    }

    doc.fillColor(MUTED).font('Helvetica-Bold').fontSize(8).text('TERMS & CONDITIONS', LEFT, doc.y);
    doc.moveDown(0.3);
    const terms = [
      '1. Payment is due within the agreed credit period from invoice date.',
      '2. Interest @ 18% p.a. will be charged on overdue amounts.',
      '3. All disputes subject to Begusarai jurisdiction only.',
      '4. This is a consolidated invoice for multiple transport trips as detailed above.',
      '5. Individual trip details are available on request.',
    ];
    terms.forEach(t => {
      doc.fillColor(INK).font('Helvetica').fontSize(7.5).text(t, LEFT, doc.y, { width: RIGHT - LEFT });
      doc.moveDown(0.2);
    });

    // ============================================================
    // BANK DETAILS & QR SECTION
    // ============================================================
    doc.moveDown(1);
    if (doc.y > doc.page.height - 100) {
      renderHeader(false);
    }

    doc.fillColor(MUTED).font('Helvetica-Bold').fontSize(8).text('BANK DETAILS', LEFT, doc.y);
    doc.moveDown(0.3);
    doc.fillColor(INK).font('Helvetica').fontSize(8);
    const bankDetails = [
      'Account Name: Bihar Transport',
      'Bank: State Bank of India',
      'Branch: Begusarai Main Branch',
      'A/C No: 123456789012345',
      'IFSC: SBIN0001234',
      'UPI: bihar.transport@sbi',
    ];
    bankDetails.forEach(d => {
      doc.text(d, LEFT, doc.y, { width: 250 });
      doc.moveDown(0.15);
    });

    // QR Code placeholder
    const qrX = RIGHT - 80;
    const qrY = doc.y - 80;
    if (qrY > 100) {
      doc.rect(qrX, qrY, 70, 70).strokeColor(LINE).lineWidth(0.5).stroke();
      doc.fillColor(MUTED).font('Helvetica').fontSize(7).text('SCAN TO PAY', qrX + 5, qrY + 30, { width: 60, align: 'center' });
      doc.fontSize(6).text('UPI QR Code', qrX + 5, qrY + 40, { width: 60, align: 'center' });
    }

    // ============================================================
    // SIGNATURE & FOOTER
    // ============================================================
    const footerY = doc.page.height - 90;
    doc.moveTo(LEFT, footerY).lineTo(RIGHT, footerY).strokeColor(LINE).lineWidth(0.5).stroke();
    
    // Signature
    doc.fillColor(INK).font('Helvetica').fontSize(9)
      .text('Authorized Signatory', LEFT, footerY + 10);
    doc.moveDown(1.5);
    doc.text('For Bihar Transport', LEFT, doc.y);

    // Company info footer
    doc.fillColor(MUTED).font('Helvetica').fontSize(7)
      .text(
        `Generated by Bihar Transport on ${fmtDate(new Date())}. ` +
        'Customer payments are recorded separately against this invoice; the balance above is derived ' +
        'from the payment ledger, not from the invoice status.',
        LEFT, footerY + 35, { width: RIGHT - LEFT }
      );

    // Page numbers
    const pageCount = doc.bufferedPageRange().count;
    for (let i = 0; i < pageCount; i++) {
      doc.switchToPage(i);
      doc.fillColor(MUTED).font('Helvetica').fontSize(7)
        .text(`Page ${i + 1} of ${pageCount}`, RIGHT - 80, doc.page.height - 30, { width: 70, align: 'right' });
    }

    doc.end();
  });
}

module.exports = { renderConsolidatedInvoicePdf };