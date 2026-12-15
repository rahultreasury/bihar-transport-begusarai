/**
 * BillOfSupplyPdf.js
 * ============================================================================
 * Bihar Transport Official Bill of Supply (Exempt) / Tax Receipt PDF Generator
 * 
 * Template: BT/BOS/26-27/XXXX
 * 
 * TWO LAYOUT MODES:
 *   1. Single-Order / Rate-Acceptance Bill (generateSingleOrderBillPdf)
 *   2. Consolidated Multi-Trip Client Bill (generateConsolidatedClientBillPdf)
 * 
 * DESIGN SPECIFICATION:
 *   - Deep Navy (#0B2241) primary headers/banners
 *   - Warm Gold (#D98A1C) ribbon headers & GRAND TOTAL bar
 *   - Subtle centered "BT BIHAR TRANSPORT" watermark
 *   - Professional A4 layout with proper pagination
 * 
 * PERFORMANCE: < 500 ms render time target
 */

const PDFDocument = require('pdfkit');
const QRCode = require('qrcode');
const money = require('./finance/money');

const NAVY = '#0B2241';
const GOLD = '#D98A1C';
const GOLD_LIGHT = '#FEF3C7';
const MUTED = '#64748b';
const LINE = '#cbd5e1';
const INK = '#0f172a';
const WHITE = '#ffffff';
const RED = '#dc2626';
const GREEN = '#059669';

/** Rupee formatting matching the UI's en-IN grouping. */
function inr(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return '₹0.00';
  return `₹${n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function inrCompact(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return '₹0';
  return `₹${n.toLocaleString('en-IN', { maximumFractionDigits: 0 })}`;
}

function fmtDate(value) {
  if (!value) return '—';
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

function fmtDateDMY(value) {
  if (!value) return '—';
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

/** Indian currency words converter (lakhs/crores). */
function amountInWords(num) {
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

/** Compute GST split (CGST/SGST or IGST) based on place of supply. */
function computeGstSplit(baseAmount, gstPercentage, placeOfSupply, companyState = 'Bihar') {
  if (!gstPercentage || gstPercentage <= 0) return { cgst: 0, sgst: 0, igst: 0, gstType: 'EXEMPT' };
  
  const gstAmount = money.percent(baseAmount, gstPercentage);
  const isInterState = placeOfSupply && placeOfSupply.toLowerCase() !== companyState.toLowerCase();
  
  if (isInterState) {
    return { cgst: 0, sgst: 0, igst: gstAmount, gstType: 'IGST' };
  } else {
    return { cgst: gstAmount / 2, sgst: gstAmount / 2, igst: 0, gstType: 'CGST+SGST' };
  }
}

/** Draw watermark on page. */
function drawWatermark(doc, pageWidth, pageHeight) {
  doc.save();
  doc.translate(pageWidth / 2, pageHeight / 2);
  doc.rotate(-45, { origin: [pageWidth / 2, pageHeight / 2] });
  doc.fillColor('#0B2241')
     .font('Helvetica-Bold')
     .fontSize(80)
     .opacity(0.04)
     .text('BT BIHAR TRANSPORT', 0, 0, { 
       width: pageWidth * 1.5, 
       align: 'center',
       characterSpacing: 4
     });
  doc.opacity(1);
  doc.restore();
}

/** Draw standard footer on page. */
function drawFooter(doc, LEFT, RIGHT, pageWidth, pageHeight, pageNum, totalPages) {
  const footerY = pageHeight - 60;
  doc.moveTo(LEFT, footerY).lineTo(RIGHT, footerY).strokeColor(LINE).lineWidth(0.5).stroke();
  
  // Authorized Signatory
  doc.fillColor(INK).font('Helvetica-Bold').fontSize(9)
    .text('Authorized Signatory', LEFT, footerY + 10);
  doc.fillColor(MUTED).font('Helvetica').fontSize(8)
    .text('Akshay', LEFT, footerY + 22);
  doc.fillColor(MUTED).font('Helvetica').fontSize(7)
    .text('For BIHAR TRANSPORT', LEFT, footerY + 32);
  
  // Terms & Conditions
  const termsX = LEFT + 200;
  doc.fillColor(MUTED).font('Helvetica-Bold').fontSize(7)
    .text('TERMS & CONDITIONS', termsX, footerY + 2);
  const terms = [
    '1. Payment is due within 7 days from invoice date.',
    '2. Interest @ 18% p.a. will be charged on overdue amounts.',
    '3. All disputes subject to Begusarai jurisdiction only.',
  ];
  let ty = footerY + 12;
  terms.forEach(t => {
    doc.fillColor(MUTED).font('Helvetica').fontSize(6.5)
      .text(t, termsX, ty, { width: 240 });
    ty += 10;
  });
  
  // Bottom Trust Bar
  const barY = pageHeight - 35;
  doc.fillColor(NAVY).rect(LEFT, barY, RIGHT - LEFT, 30).fill();
  const trustItems = [
    'SAFE DELIVERY\nON TIME, EVERY TIME',
    'RELIABLE PARTNER\nYOU CAN TRUST',
    'CUSTOMER FOCUSED\nSERVICE WE PRIORITIZE',
    'PAN INDIA SERVICE\nWE DELIVER EVERYWHERE',
  ];
  const colWidth = (RIGHT - LEFT) / 4;
  trustItems.forEach((item, i) => {
    const x = LEFT + i * colWidth + colWidth / 2;
    doc.fillColor(GOLD).font('Helvetica-Bold').fontSize(6.5)
      .text(item, LEFT + i * colWidth + 5, barY + 4, { 
        width: colWidth - 10, 
        align: 'center',
        lineGap: 1 
      });
  });
  
  // Page number
  doc.fillColor(MUTED).font('Helvetica').fontSize(7)
    .text(`Page ${pageNum} of ${totalPages}`, RIGHT - 60, pageHeight - 25, { width: 50, align: 'right' });
}

/** Generate UPI QR code as buffer. */
async function generateUpiQrBuffer(upiId, payeeName, amount, transactionNote) {
  const encodedName = encodeURIComponent(payeeName);
  const encodedNote = encodeURIComponent(transactionNote);
  const upiString = `upi://pay?pa=${upiId}&pn=${encodedName}&am=${amount.toFixed(2)}&cu=INR&tn=${encodedNote}`;
  return QRCode.toBuffer(upiString, { 
    width: 120, 
    margin: 2,
    color: { dark: NAVY, light: WHITE }
  });
}

/**
 * Render Single-Order Bill of Supply (Rate-Acceptance Bill)
 * 
 * @param {Object} args
 * @param {Object} args.booking - The Booking record
 * @param {Object} args.trip - The Trip record (optional, for vehicle/LR details)
 * @param {Object} args.client - The Client record
 * @param {Object} args.invoice - The Invoice/BillOfSupply record
 * @param {Object} args.position - { received, balance, status }
 * @param {Array} args.additionalCharges - Additional charge lines
 * @param {Object} args.company - Company details (optional overrides)
 * @returns {Promise<Buffer>}
 */
async function generateSingleOrderBillPdf({ 
  booking, 
  trip, 
  client, 
  invoice, 
  position, 
  additionalCharges = [],
  company = {}
}) {
  return new Promise(async (resolve, reject) => {
    try {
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
      const CONTENT_W = RIGHT - LEFT;

      // Company defaults
      const companyName = company.name || 'BIHAR TRANSPORT';
      const companyGstin = company.gstin || '10BSNPS7600C1Z1';
      const companyPan = company.pan || 'BSNPS7600C';
      const companyAddress = company.address || 'Harpur, Begusarai, Bihar - 851101, India';
      const companyPhone1 = company.phone1 || '+91 82109 31799';
      const companyPhone2 = company.phone2 || '+91 87573 20018';
      const companyEmail = company.email || 'info@bihartransport.in';
      const companyWebsite = company.website || 'www.bihartransport.in';
      const companyBankName = company.bankName || 'HDFC Bank';
      const companyBankAc = company.bankAc || '59208757320018';
      const companyBankIfsc = company.bankIfsc || 'HDFC0000755';
      const companyBankBranch = company.bankBranch || 'Begusarai, Bihar';
      const companyUpiId = company.upiId || 'bihartransport@hdfcbank';
      const signatoryName = company.signatory || 'Akshay';

      // Extract data
      const billNo = invoice?.bill_number || invoice?.invoice_number || `BT/BOS/${new Date().getFullYear()}-${String(new Date().getFullYear()+1).slice(-2)}/0001`;
      const billDate = invoice?.bill_date || invoice?.invoice_date || invoice?.created_at || new Date();
      const dueDate = invoice?.due_date || new Date(billDate.getTime() + 7 * 24 * 60 * 60 * 1000);
      const placeOfSupply = invoice?.place_of_supply || (client?.state || 'Bihar');
      
      // Determine if GST applicable
      const isGstApplicable = invoice?.gst_treatment === 'GST_APPLICABLE' || 
                              (invoice?.gst_percentage && Number(invoice.gst_percentage) > 0) ||
                              (booking?.gst_percentage && Number(booking.gst_percentage) > 0);
      const gstPercentage = isGstApplicable ? (Number(invoice?.gst_percentage || booking?.gst_percentage || 5)) : 0;
      const documentTitle = isGstApplicable ? 'TAX INVOICE' : 'BILL OF SUPPLY';
      const exemptBadge = isGstApplicable ? '' : ' (EXEMPT)';
      
      // Freight amount
      const freightAmount = Number(invoice?.freight_amount || booking?.final_price || booking?.estimated_price || 0);
      
      // Additional charges from booking/trip
      const charges = additionalCharges.length > 0 ? additionalCharges : 
        (booking?.additional_charges || []).map(c => ({
          name: c.name || c.charge_name || 'Additional Charge',
          amount: Number(c.amount || c.total || 0),
        }));
      
      const additionalChargesTotal = charges.reduce((sum, c) => sum + Number(c.amount || 0), 0);
      
      // Compute totals
      const taxableAmount = freightAmount + additionalChargesTotal;
      let gstAmount = 0;
      let cgst = 0, sgst = 0, igst = 0;
      
      if (isGstApplicable && gstPercentage > 0) {
        const split = computeGstSplit(taxableAmount, gstPercentage, placeOfSupply);
        cgst = split.cgst;
        sgst = split.sgst;
        igst = split.igst;
        gstAmount = cgst + sgst + igst;
      }
      
      const grandTotal = taxableAmount + gstAmount;
      const advancePaid = Number(invoice?.advance_paid || booking?.advance_amount || 0);
      const balanceDue = Math.max(0, grandTotal - advancePaid);
      
      // Generate QR code
      const qrBuffer = await generateUpiQrBuffer(
        companyUpiId,
        companyName,
        grandTotal,
        billNo
      );

      // ============================================================
      // RENDER FUNCTION (called for each page)
      // ============================================================
      const renderPage = (isFirstPage = true) => {
        if (!isFirstPage) doc.addPage();
        
        const pageHeight = doc.page.height;
        drawWatermark(doc, PAGE_W, pageHeight);
        
        // ========== HEADER SECTION ==========
        let y = 30;
        
        // Top Brand Block (Left)
        doc.fillColor(GOLD).font('Helvetica-Bold').fontSize(28).text('BT', LEFT, y);
        doc.fillColor(NAVY).font('Helvetica-Bold').fontSize(11)
          .text('BIHAR - TRANSPORT -', LEFT + 50, y + 2);
        doc.fillColor(MUTED).font('Helvetica-Oblique').fontSize(7)
          .text('CONVERTING LOADS INTO TRUST SINCE 1998', LEFT + 50, y + 16);
        
        // Top Contact Block (Right)
        const contactX = RIGHT - 220;
        doc.fillColor(MUTED).font('Helvetica').fontSize(7)
          .text('Harpur, Begusarai, Bihar - 851101, India', contactX, y, { width: 210, align: 'right' })
          .text(`${companyPhone1} | ${companyPhone2}`, contactX, y + 10, { width: 210, align: 'right' })
          .text(companyEmail, contactX, y + 20, { width: 210, align: 'right' })
          .text(companyWebsite, contactX, y + 30, { width: 210, align: 'right' });
        
        y += 60;
        
        // Gold separator line
        doc.moveTo(LEFT, y).lineTo(RIGHT, y).strokeColor(GOLD).lineWidth(2).stroke();
        y += 10;
        
        // Left: Issuer Block
        doc.fillColor(GOLD).font('Helvetica-Bold').fontSize(9).text('BIHAR TRANSPORT', LEFT, y);
        y += 14;
        doc.fillColor(INK).font('Helvetica').fontSize(8)
          .text(`GSTIN : ${companyGstin}`, LEFT, y)
          .text(`PAN : ${companyPan}`, LEFT, y + 12)
          .text('Transport Contractor & Commission Agent', LEFT, y + 24)
          .text(companyAddress, LEFT, y + 36);
        
        // Right: Document Metadata Block
        const metaX = RIGHT - 240;
        let metaY = y;
        doc.fillColor(GOLD).font('Helvetica-Bold').fontSize(11)
          .text(`${documentTitle}${exemptBadge}`, metaX, metaY, { width: 230, align: 'right' });
        metaY += 18;
        doc.fillColor(NAVY).font('Helvetica-Bold').fontSize(9)
          .text(`${documentTitle} No. : ${billNo}`, metaX, metaY, { width: 230, align: 'right' });
        metaY += 14;
        doc.fillColor(INK).font('Helvetica').fontSize(8)
          .text(`Date : ${fmtDateDMY(billDate)}`, metaX, metaY, { width: 230, align: 'right' });
        metaY += 12;
        
        if (isGstApplicable) {
          doc.text(`Due Date : ${fmtDateDMY(dueDate)}`, metaX, metaY, { width: 230, align: 'right' });
        } else {
          doc.text(`Due Date : ${fmtDateDMY(dueDate)}`, metaX, metaY, { width: 230, align: 'right' });
        }
        metaY += 12;
        doc.text(`Place of Supply : ${placeOfSupply}`, metaX, metaY, { width: 230, align: 'right' });
        metaY += 12;
        doc.text(`Supply Type : ${isGstApplicable ? `Taxable Supply (GST @ ${gstPercentage}%)` : 'Exempt Supply (GST Not Applicable)'}`, metaX, metaY, { width: 230, align: 'right' });
        metaY += 12;
        const poNo = booking?.booking_number || invoice?.po_number || '—';
        doc.text(`PO / Work Order No. : ${poNo}`, metaX, metaY, { width: 230, align: 'right' });
        
        y = Math.max(y + 70, metaY + 20);
        
        // ========== BILL TO SECTION ==========
        doc.fillColor(GOLD).rect(LEFT, y, CONTENT_W, 22).fill();
        doc.fillColor(WHITE).font('Helvetica-Bold').fontSize(9)
          .text('BILL TO', LEFT + 8, y + 6);
        y += 28;
        
        doc.fillColor(INK).font('Helvetica-Bold').fontSize(10)
          .text(client?.company_name || client?.name || '—', LEFT, y);
        y += 14;
        doc.fillColor(MUTED).font('Helvetica').fontSize(8);
        if (client?.contact_person) {
          doc.text(`Contact Person : ${client.contact_person}`, LEFT, y);
          y += 11;
        }
        if (client?.address) {
          doc.text(`Address : ${client.address}`, LEFT, y);
          y += 11;
        }
        const cityState = [client?.city, client?.state].filter(Boolean).join(', ');
        if (cityState) {
          doc.text(`${cityState} ${client?.pincode ? '- ' + client.pincode : ''}`, LEFT, y);
          y += 11;
        }
        if (client?.phone) {
          doc.text(`Mobile No. : ${client.phone}`, LEFT, y);
          y += 11;
        }
        doc.text(`GSTIN : ${client?.gst_number || client?.gstin || '—'}`, LEFT, y);
        y += 20;
        
        // ========== MODE A: TRANSPORT DETAILS ==========
        doc.fillColor(GOLD).rect(LEFT, y, CONTENT_W, 22).fill();
        doc.fillColor(WHITE).font('Helvetica-Bold').fontSize(9)
          .text('TRANSPORT DETAILS', LEFT + 8, y + 6);
        y += 28;
        
        const transportRows = [
          ['From', `${booking?.pickup_location || '—'}, ${booking?.pickup_city || '—'}`],
          ['To', `${booking?.drop_location || '—'}, ${booking?.drop_city || '—'}`],
          ['Vehicle No.', trip?.vehicle?.vehicle_number || booking?.truck_number_snapshot || 'Pending Assignment'],
          ['LR / GR No.', trip?.lr_gr_number || `BTLR-${trip?.trip_id || booking?.booking_id || '—'}`],
          ['Date of Service', fmtDateDMY(trip?.trip_date || booking?.pickup_date || booking?.created_at)],
          ['Trip Type', booking?.trip_type || 'ONE_WAY'],
        ];
        
        const labelW = 110;
        transportRows.forEach(([label, value]) => {
          doc.fillColor(MUTED).font('Helvetica').fontSize(8).text(label, LEFT, y, { width: labelW });
          doc.fillColor(INK).font('Helvetica-Bold').fontSize(8).text(value, LEFT + labelW + 5, y, { width: CONTENT_W - labelW - 10 });
          y += 14;
        });
        y += 10;
        
        // ========== SERVICE TABLE ==========
        // Header
        doc.fillColor(NAVY).rect(LEFT, y, CONTENT_W, 20).fill();
        const col1X = LEFT;
        const col2X = LEFT + 40;
        const col3X = LEFT + 200;
        const col4X = LEFT + 280;
        const col5X = RIGHT - 80;
        doc.fillColor(WHITE).font('Helvetica-Bold').fontSize(7.5)
          .text('SR. NO.', col1X + 3, y + 5, { width: 35 })
          .text('DESCRIPTION OF SERVICE', col2X, y + 5, { width: 230 })
          .text('SAC CODE', col3X, y + 5, { width: 70, align: 'center' })
          .text('QTY.', col4X, y + 5, { width: 50, align: 'center' })
          .text('AMOUNT (₹)', col5X, y + 5, { width: 75, align: 'right' });
        y += 20;
        
        // Freight row
        doc.fillColor(INK).font('Helvetica').fontSize(8)
          .text('1', col1X + 3, y, { width: 35 })
          .text('Freight Charges (Road Transport)', col2X, y, { width: 230 })
          .text('996511', col3X, y, { width: 70, align: 'center' })
          .text('1 Trip', col4X, y, { width: 50, align: 'center' })
          .text(inr(freightAmount), col5X, y, { width: 75, align: 'right' });
        y += 16;
        doc.moveTo(LEFT, y).lineTo(RIGHT, y).strokeColor(LINE).lineWidth(0.3).stroke();
        y += 4;
        
        // Additional charges rows
        let sr = 2;
        charges.forEach(charge => {
          if (doc.y > doc.page.height - 150) renderPage(false);
          doc.fillColor(INK).font('Helvetica').fontSize(8)
            .text(String(sr), col1X + 3, y, { width: 35 })
            .text(charge.name, col2X, y, { width: 230 })
            .text('996511', col3X, y, { width: 70, align: 'center' })
            .text('1', col4X, y, { width: 50, align: 'center' })
            .text(inr(charge.amount), col5X, y, { width: 75, align: 'right' });
          y += 16;
          doc.moveTo(LEFT, y).lineTo(RIGHT, y).strokeColor(LINE).lineWidth(0.3).stroke();
          y += 4;
          sr++;
        });
        
        // Total row
        doc.fillColor(NAVY).rect(LEFT, y, CONTENT_W, 20).fill();
        doc.fillColor(WHITE).font('Helvetica-Bold').fontSize(8)
          .text('Total (Before Tax)', col2X, y + 5, { width: 300 })
          .text(inr(taxableAmount), col5X, y + 5, { width: 75, align: 'right' });
        y += 28;
        
        // ========== BOTTOM FINANCIAL GRID ==========
        // Left: Additional Charges Breakdown
        const gridLeftW = (CONTENT_W / 2) - 10;
        const gridRightX = LEFT + gridLeftW + 20;
        
        doc.fillColor(GOLD).rect(LEFT, y, gridLeftW, 20).fill();
        doc.fillColor(WHITE).font('Helvetica-Bold').fontSize(8)
          .text('ADDITIONAL CHARGES', LEFT + 5, y + 5);
        y += 22;
        
        const chargeTypes = [
          ['Loading Charges', 'loading'],
          ['Unloading Charges', 'unloading'],
          ['Packing Charges', 'packing'],
          ['Detention Charges', 'detention'],
          ['Labour Charges', 'labour'],
          ['Toll Charges', 'toll'],
          ['Parking Charges', 'parking'],
          ['Other Charges', 'other'],
        ];
        
        chargeTypes.forEach(([label, key]) => {
          const charge = charges.find(c => c.name.toLowerCase().includes(key.toLowerCase()));
          const amount = charge ? charge.amount : 0;
          doc.fillColor(MUTED).font('Helvetica').fontSize(7.5).text(label, LEFT + 5, y, { width: gridLeftW - 80 });
          doc.fillColor(INK).font('Helvetica').fontSize(7.5).text(inr(amount), LEFT + gridLeftW - 75, y, { width: 70, align: 'right' });
          y += 13;
        });
        
        // Total Additional Charges
        doc.moveTo(LEFT, y).lineTo(LEFT + gridLeftW, y).strokeColor(GOLD).lineWidth(1).stroke();
        y += 4;
        doc.fillColor(NAVY).font('Helvetica-Bold').fontSize(8)
          .text('Total Additional Charges', LEFT + 5, y, { width: gridLeftW - 80 });
        doc.fillColor(GOLD).font('Helvetica-Bold').fontSize(8)
          .text(inr(additionalChargesTotal), LEFT + gridLeftW - 75, y, { width: 70, align: 'right' });
        y += 30;
        
        // Right: Summary Box
        let summaryY = y - (chargeTypes.length + 2) * 13 - 30; // Align with left grid
        
        doc.fillColor(GOLD).rect(gridRightX, summaryY, gridLeftW, 20).fill();
        doc.fillColor(WHITE).font('Helvetica-Bold').fontSize(8)
          .text('SUMMARY', gridRightX + 5, summaryY + 5);
        summaryY += 22;
        
        const summaryRows = [
          ['Total (Before Tax)', inr(taxableAmount), false],
        ];
        
        if (isGstApplicable) {
          if (igst > 0) {
            summaryRows.push([`IGST (${gstPercentage}%)`, inr(igst), false]);
          } else {
            summaryRows.push([`CGST (${gstPercentage/2}%)`, inr(cgst), false]);
            summaryRows.push([`SGST (${gstPercentage/2}%)`, inr(sgst), false]);
          }
        } else {
          summaryRows.push(['GST : Not Applicable (Exempt Supply)', '₹0.00', false]);
        }
        
        summaryRows.push(['GRAND TOTAL', inr(grandTotal), true]);
        
        if (advancePaid > 0) {
          summaryRows.push(['Advance Received', inr(advancePaid), false]);
          summaryRows.push(['Balance Due', inr(balanceDue), true]);
        }
        
        summaryRows.forEach(([label, value, isBold]) => {
          if (summaryY > doc.page.height - 100) { renderPage(false); summaryY = 50; }
          doc.fillColor(isBold ? NAVY : MUTED).font(isBold ? 'Helvetica-Bold' : 'Helvetica').fontSize(isBold ? 9 : 8)
            .text(label, gridRightX + 5, summaryY, { width: gridLeftW - 90 });
          doc.fillColor(isBold ? GOLD : INK).font('Helvetica-Bold').fontSize(isBold ? 10 : 8)
            .text(value, gridRightX + gridLeftW - 85, summaryY, { width: 80, align: 'right' });
          summaryY += isBold ? 16 : 14;
        });
        
        // Exempt declaration (if applicable)
        if (!isGstApplicable) {
          summaryY += 6;
          doc.fillColor(RED).font('Helvetica-Bold').fontSize(7)
            .text('This is a Bill of Supply for an exempt supply and does not contain GST as per applicable GST provisions.', 
              gridRightX + 5, summaryY, { width: gridLeftW - 10 });
          summaryY += 16;
        }
        
        // Amount in Words
        const amountWordsY = Math.max(y, summaryY) + 10;
        doc.fillColor(MUTED).font('Helvetica-Bold').fontSize(8).text('AMOUNT IN WORDS', LEFT, amountWordsY);
        doc.fillColor(INK).font('Helvetica').fontSize(9)
          .text(amountInWords(Math.round(grandTotal)), LEFT, amountWordsY + 12, { width: CONTENT_W });
        
        // ========== BANK DETAILS & QR ==========
        const bankY = amountWordsY + 50;
        doc.fillColor(GOLD).rect(LEFT, bankY, gridLeftW, 20).fill();
        doc.fillColor(WHITE).font('Helvetica-Bold').fontSize(8)
          .text('BANK DETAILS', LEFT + 5, bankY + 5);
        
        let by = bankY + 22;
        const bankLines = [
          `Name: ${companyName}`,
          `A/c No.: ${companyBankAc}`,
          `IFSC: ${companyBankIfsc}`,
          `Branch: ${companyBankBranch}`,
        ];
        bankLines.forEach(line => {
          doc.fillColor(INK).font('Helvetica').fontSize(7.5).text(line, LEFT + 5, by, { width: gridLeftW - 10 });
          by += 12;
        });
        
        // QR Code on right
        const qrX = gridRightX + gridLeftW - 130;
        const qrY = bankY;
        doc.image(qrBuffer, qrX, qrY, { width: 100, height: 100 });
        doc.fillColor(MUTED).font('Helvetica').fontSize(7)
          .text('SCAN & PAY', qrX, qrY + 102, { width: 100, align: 'center' });
        doc.fillColor(MUTED).font('Helvetica').fontSize(6)
          .text(`UPI: ${companyUpiId}`, qrX, qrY + 112, { width: 100, align: 'center' });
        
        // ========== SIGNATURE & FOOTER ==========
        // Footer will be drawn per page
        const totalPages = doc.bufferedPageRange().count;
        for (let i = 0; i < totalPages; i++) {
          doc.switchToPage(i);
          drawFooter(doc, LEFT, RIGHT, PAGE_W, doc.page.height, i + 1, totalPages);
        }
        
        doc.end();
      };
      
      // Start rendering
      renderPage(true);
      
    } catch (err) {
      reject(err);
    }
  });
}

/**
 * Render Consolidated Multi-Trip Client Bill (Monthly Statement)
 * 
 * @param {Object} args
 * @param {Object} args.client - The Client record
 * @param {Array} args.trips - Array of Trip records with booking/invoice data
 * @param {Object} args.period - { from: Date, to: Date }
 * @param {Object} args.invoice - The consolidated Invoice/BillOfSupply record
 * @param {Object} args.position - { received, balance, status }
 * @param {Object} args.company - Company details
 * @returns {Promise<Buffer>}
 */
async function generateConsolidatedClientBillPdf({ 
  client, 
  trips, 
  period, 
  invoice, 
  position, 
  company = {}
}) {
  return new Promise(async (resolve, reject) => {
    try {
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
      const CONTENT_W = RIGHT - LEFT;

      // Company defaults (same as single order)
      const companyName = company.name || 'BIHAR TRANSPORT';
      const companyGstin = company.gstin || '10BSNPS7600C1Z1';
      const companyPan = company.pan || 'BSNPS7600C';
      const companyAddress = company.address || 'Harpur, Begusarai, Bihar - 851101, India';
      const companyPhone1 = company.phone1 || '+91 82109 31799';
      const companyPhone2 = company.phone2 || '+91 87573 20018';
      const companyEmail = company.email || 'info@bihartransport.in';
      const companyWebsite = company.website || 'www.bihartransport.in';
      const companyBankName = company.bankName || 'HDFC Bank';
      const companyBankAc = company.bankAc || '59208757320018';
      const companyBankIfsc = company.bankIfsc || 'HDFC0000755';
      const companyBankBranch = company.bankBranch || 'Begusarai, Bihar';
      const companyUpiId = company.upiId || 'bihartransport@hdfcbank';
      const signatoryName = company.signatory || 'Akshay';

      // Extract data
      const billNo = invoice?.bill_number || invoice?.invoice_number || `BT/BOS/${new Date().getFullYear()}-${String(new Date().getFullYear()+1).slice(-2)}/0001`;
      const billDate = invoice?.bill_date || invoice?.invoice_date || invoice?.created_at || new Date();
      const dueDate = invoice?.due_date || new Date(billDate.getTime() + 7 * 24 * 60 * 60 * 1000);
      const placeOfSupply = invoice?.place_of_supply || (client?.state || 'Bihar');
      
      const isGstApplicable = invoice?.gst_treatment === 'GST_APPLICABLE' || 
                              (invoice?.gst_percentage && Number(invoice.gst_percentage) > 0);
      const gstPercentage = isGstApplicable ? (Number(invoice?.gst_percentage || 5)) : 0;
      const documentTitle = isGstApplicable ? 'TAX INVOICE' : 'BILL OF SUPPLY';
      const exemptBadge = isGstApplicable ? '' : ' (EXEMPT)';
      
      // Period string
      const periodStr = period ? `${fmtDate(period.from)} to ${fmtDate(period.to)}` : '—';
      const monthYear = period ? period.from.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' }) : '';
      
      // Compute totals from trips
      let totalFreight = 0;
      let totalAdditionalCharges = 0;
      const tripRows = trips.map((trip, idx) => {
        const freight = Number(trip.freight_amount || trip.booking?.final_price || 0);
        const charges = (trip.additional_charges || []).reduce((sum, c) => sum + Number(c.amount || c.total || 0), 0);
        totalFreight += freight;
        totalAdditionalCharges += charges;
        return {
          sr: idx + 1,
          tripDate: fmtDateDMY(trip.trip_date),
          lrGr: trip.lr_gr_number || `BTLR-${trip.trip_id}`,
          from: `${trip.pickup_city || trip.pickup_location || '—'}`,
          to: `${trip.drop_city || trip.drop_location || '—'}`,
          vehicle: trip.vehicle?.vehicle_number || '—',
          sac: '996511',
          description: trip.booking?.goods_description || trip.goods_description || 'Transport Service',
          freight,
          additionalCharges: charges,
          amount: freight + charges,
        };
      });
      
      const taxableAmount = totalFreight + totalAdditionalCharges;
      let gstAmount = 0, cgst = 0, sgst = 0, igst = 0;
      
      if (isGstApplicable && gstPercentage > 0) {
        const split = computeGstSplit(taxableAmount, gstPercentage, placeOfSupply);
        cgst = split.cgst;
        sgst = split.sgst;
        igst = split.igst;
        gstAmount = cgst + sgst + igst;
      }
      
      const grandTotal = taxableAmount + gstAmount;
      const advancePaid = Number(invoice?.advance_paid || 0);
      const balanceDue = Math.max(0, grandTotal - advancePaid);
      
      // Generate QR code
      const qrBuffer = await generateUpiQrBuffer(
        companyUpiId,
        companyName,
        grandTotal,
        billNo
      );

      // Table columns
      const TABLE_COLS = [
        { key: 'sr', label: 'Sr', x: LEFT, width: 30 },
        { key: 'tripDate', label: 'Trip Date', x: LEFT + 35, width: 65 },
        { key: 'lrGr', label: 'LR/GR', x: LEFT + 105, width: 60 },
        { key: 'from', label: 'From', x: LEFT + 170, width: 70 },
        { key: 'to', label: 'To', x: LEFT + 245, width: 70 },
        { key: 'vehicle', label: 'Vehicle', x: LEFT + 320, width: 55 },
        { key: 'desc', label: 'Description', x: LEFT + 380, width: 105 },
        { key: 'sac', label: 'SAC', x: LEFT + 490, width: 40 },
        { key: 'amount', label: 'Amount (₹)', x: RIGHT - 80, width: 75, align: 'right' },
      ];

      // ============================================================
      // RENDER FUNCTION
      // ============================================================
      const renderPage = (isFirstPage = true) => {
        if (!isFirstPage) doc.addPage();
        
        const pageHeight = doc.page.height;
        drawWatermark(doc, PAGE_W, pageHeight);
        
        let y = 30;
        
        // Header (same as single order)
        doc.fillColor(GOLD).font('Helvetica-Bold').fontSize(28).text('BT', LEFT, y);
        doc.fillColor(NAVY).font('Helvetica-Bold').fontSize(11)
          .text('BIHAR - TRANSPORT -', LEFT + 50, y + 2);
        doc.fillColor(MUTED).font('Helvetica-Oblique').fontSize(7)
          .text('CONVERTING LOADS INTO TRUST SINCE 1998', LEFT + 50, y + 16);
        
        const contactX = RIGHT - 220;
        doc.fillColor(MUTED).font('Helvetica').fontSize(7)
          .text('Harpur, Begusarai, Bihar - 851101, India', contactX, y, { width: 210, align: 'right' })
          .text(`${companyPhone1} | ${companyPhone2}`, contactX, y + 10, { width: 210, align: 'right' })
          .text(companyEmail, contactX, y + 20, { width: 210, align: 'right' })
          .text(companyWebsite, contactX, y + 30, { width: 210, align: 'right' });
        
        y += 60;
        doc.moveTo(LEFT, y).lineTo(RIGHT, y).strokeColor(GOLD).lineWidth(2).stroke();
        y += 10;
        
        // Issuer Block
        doc.fillColor(GOLD).font('Helvetica-Bold').fontSize(9).text('BIHAR TRANSPORT', LEFT, y);
        y += 14;
        doc.fillColor(INK).font('Helvetica').fontSize(8)
          .text(`GSTIN : ${companyGstin}`, LEFT, y)
          .text(`PAN : ${companyPan}`, LEFT, y + 12)
          .text('Transport Contractor & Commission Agent', LEFT, y + 24)
          .text(companyAddress, LEFT, y + 36);
        
        // Document Metadata
        const metaX = RIGHT - 240;
        let metaY = y;
        doc.fillColor(GOLD).font('Helvetica-Bold').fontSize(11)
          .text(`${documentTitle}${exemptBadge}`, metaX, metaY, { width: 230, align: 'right' });
        metaY += 18;
        doc.fillColor(NAVY).font('Helvetica-Bold').fontSize(9)
          .text(`${documentTitle} No. : ${billNo}`, metaX, metaY, { width: 230, align: 'right' });
        metaY += 14;
        doc.fillColor(INK).font('Helvetica').fontSize(8)
          .text(`Date : ${fmtDateDMY(billDate)}`, metaX, metaY, { width: 230, align: 'right' });
        metaY += 12;
        doc.text(`Billing Period : ${periodStr}`, metaX, metaY, { width: 230, align: 'right' });
        metaY += 12;
        doc.text(`Place of Supply : ${placeOfSupply}`, metaX, metaY, { width: 230, align: 'right' });
        metaY += 12;
        doc.text(`Supply Type : ${isGstApplicable ? `Taxable Supply (GST @ ${gstPercentage}%)` : 'Exempt Supply (GST Not Applicable)'}`, metaX, metaY, { width: 230, align: 'right' });
        metaY += 12;
        doc.text(`Client : ${client?.company_name || client?.name || '—'}`, metaX, metaY, { width: 230, align: 'right' });
        
        y = Math.max(y + 70, metaY + 20);
        
        // BILL TO
        doc.fillColor(GOLD).rect(LEFT, y, CONTENT_W, 22).fill();
        doc.fillColor(WHITE).font('Helvetica-Bold').fontSize(9)
          .text('BILL TO', LEFT + 8, y + 6);
        y += 28;
        
        doc.fillColor(INK).font('Helvetica-Bold').fontSize(10)
          .text(client?.company_name || client?.name || '—', LEFT, y);
        y += 14;
        doc.fillColor(MUTED).font('Helvetica').fontSize(8);
        if (client?.contact_person) {
          doc.text(`Contact Person : ${client.contact_person}`, LEFT, y);
          y += 11;
        }
        if (client?.address) {
          doc.text(`Address : ${client.address}`, LEFT, y);
          y += 11;
        }
        const cityState = [client?.city, client?.state].filter(Boolean).join(', ');
        if (cityState) {
          doc.text(`${cityState} ${client?.pincode ? '- ' + client.pincode : ''}`, LEFT, y);
          y += 11;
        }
        if (client?.phone) {
          doc.text(`Mobile No. : ${client.phone}`, LEFT, y);
          y += 11;
        }
        doc.text(`GSTIN : ${client?.gst_number || client?.gstin || '—'}`, LEFT, y);
        y += 20;
        
        // TRIP DETAILS TABLE HEADER
        doc.fillColor(GOLD).rect(LEFT, y, CONTENT_W, 22).fill();
        doc.fillColor(WHITE).font('Helvetica-Bold').fontSize(9)
          .text(`TRIP DETAILS (${monthYear})`, LEFT + 8, y + 6);
        y += 28;
        
        // Column headers
        doc.fillColor(NAVY).rect(LEFT, y, CONTENT_W, 18).fill();
        TABLE_COLS.forEach(col => {
          doc.fillColor(WHITE).font('Helvetica-Bold').fontSize(6.5)
            .text(col.label, col.x + 1, y + 4, { width: col.width - 2, align: col.align || 'left' });
        });
        y += 18;
        
        // Trip rows
        tripRows.forEach((row, idx) => {
          if (doc.y > doc.page.height - 150) {
            renderPage(false);
            // Redraw table header on new page
            doc.fillColor(NAVY).rect(LEFT, doc.y, CONTENT_W, 18).fill();
            TABLE_COLS.forEach(col => {
              doc.fillColor(WHITE).font('Helvetica-Bold').fontSize(6.5)
                .text(col.label, col.x + 1, doc.y + 4, { width: col.width - 2, align: col.align || 'left' });
            });
            doc.y += 18;
          }
          
          const ry = doc.y;
          TABLE_COLS.forEach(col => {
            let text = '';
            switch (col.key) {
              case 'sr': text = String(row.sr); break;
              case 'tripDate': text = row.tripDate; break;
              case 'lrGr': text = row.lrGr; break;
              case 'from': text = row.from; break;
              case 'to': text = row.to; break;
              case 'vehicle': text = row.vehicle; break;
              case 'desc': text = row.description; break;
              case 'sac': text = row.sac; break;
              case 'amount': text = inr(row.amount); break;
            }
            doc.fillColor(INK).font('Helvetica').fontSize(6.5)
              .text(text, col.x + 1, ry, { width: col.width - 2, align: col.align || 'left' });
          });
          doc.y = ry + 14;
          doc.moveTo(LEFT, doc.y).lineTo(RIGHT, doc.y).strokeColor(LINE).lineWidth(0.3).stroke();
          doc.y += 2;
        });
        
        // Totals
        doc.moveDown(0.5);
        const totals = [];
        totals.push(['Total Freight', inr(totalFreight)]);
        totals.push(['Total Additional Charges', inr(totalAdditionalCharges)]);
        
        if (isGstApplicable) {
          if (igst > 0) {
            totals.push([`IGST (${gstPercentage}%)`, inr(igst)]);
          } else {
            totals.push([`CGST (${gstPercentage/2}%)`, inr(cgst)]);
            totals.push([`SGST (${gstPercentage/2}%)`, inr(sgst)]);
          }
        } else {
          totals.push(['GST : Not Applicable (Exempt Supply)', '₹0.00']);
        }
        
        totals.push(['GRAND TOTAL', inr(grandTotal)]);
        
        if (advancePaid > 0) {
          totals.push(['Advance Received', inr(advancePaid)]);
          totals.push(['Balance Due', inr(balanceDue)]);
        }
        
        const labelX = RIGHT - 220;
        const valueX = RIGHT - 100;
        let ty = doc.y;
        
        totals.forEach(([label, value], i) => {
          if (ty > doc.page.height - 100) { renderPage(false); ty = 50; }
          const isGrand = label === 'GRAND TOTAL' || label === 'Balance Due';
          doc.fillColor(isGrand ? NAVY : MUTED).font(isGrand ? 'Helvetica-Bold' : 'Helvetica').fontSize(isGrand ? 10 : 9)
            .text(label, labelX, ty, { width: 115 });
          doc.fillColor(isGrand ? GOLD : INK).font('Helvetica-Bold').fontSize(isGrand ? 10 : 9)
            .text(value, valueX, ty, { width: 95, align: 'right' });
          ty += isGrand ? 18 : 14;
        });
        
        doc.y = ty + 10;
        
        // Exempt declaration
        if (!isGstApplicable) {
          doc.fillColor(RED).font('Helvetica-Bold').fontSize(7)
            .text('This is a Bill of Supply for an exempt supply and does not contain GST as per applicable GST provisions.', 
              LEFT, doc.y, { width: CONTENT_W });
          doc.moveDown(1);
        }
        
        // Amount in Words
        doc.fillColor(MUTED).font('Helvetica-Bold').fontSize(8).text('AMOUNT IN WORDS', LEFT, doc.y);
        doc.moveDown(0.3);
        doc.fillColor(INK).font('Helvetica').fontSize(9)
          .text(amountInWords(Math.round(grandTotal)), LEFT, doc.y, { width: CONTENT_W });
        
        // Bank Details & QR
        doc.moveDown(1);
        const gridLeftW = (CONTENT_W / 2) - 10;
        const gridRightX = LEFT + gridLeftW + 20;
        
        doc.fillColor(GOLD).rect(LEFT, doc.y, gridLeftW, 20).fill();
        doc.fillColor(WHITE).font('Helvetica-Bold').fontSize(8)
          .text('BANK DETAILS', LEFT + 5, doc.y + 5);
        doc.y += 22;
        
        const bankLines = [
          `Name: ${companyName}`,
          `A/c No.: ${companyBankAc}`,
          `IFSC: ${companyBankIfsc}`,
          `Branch: ${companyBankBranch}`,
        ];
        bankLines.forEach(line => {
          doc.fillColor(INK).font('Helvetica').fontSize(7.5).text(line, LEFT + 5, doc.y, { width: gridLeftW - 10 });
          doc.y += 12;
        });
        
        // QR Code
        const qrX = gridRightX + gridLeftW - 130;
        const qrY = doc.y - bankLines.length * 12 - 22;
        if (qrY > 100) {
          doc.image(qrBuffer, qrX, qrY, { width: 100, height: 100 });
          doc.fillColor(MUTED).font('Helvetica').fontSize(7)
            .text('SCAN & PAY', qrX, qrY + 102, { width: 100, align: 'center' });
          doc.fillColor(MUTED).font('Helvetica').fontSize(6)
            .text(`UPI: ${companyUpiId}`, qrX, qrY + 112, { width: 100, align: 'center' });
        }
        
        // Footer on all pages
        const totalPages = doc.bufferedPageRange().count;
        for (let i = 0; i < totalPages; i++) {
          doc.switchToPage(i);
          drawFooter(doc, LEFT, RIGHT, PAGE_W, doc.page.height, i + 1, totalPages);
        }
        
        doc.end();
      };
      
      renderPage(true);
      
    } catch (err) {
      reject(err);
    }
  });
}

module.exports = {
  generateSingleOrderBillPdf,
  generateConsolidatedClientBillPdf,
  amountInWords,
  inr,
  fmtDateDMY,
};