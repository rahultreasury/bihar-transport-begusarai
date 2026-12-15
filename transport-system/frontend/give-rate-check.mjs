import { chromium } from 'playwright';
import assert from 'node:assert/strict';

const BASE = 'http://127.0.0.1:5199';
const REF = 'BT-2026-000123';

const adminUser = {
  user_id: 1,
  admin_id: 1,
  full_name: 'Rahul Raj',
  first_name: 'Rahul',
  email: 'admin@bihartransport.test',
  role: 'admin',
};

const baseEnquiry = {
  enquiry_id: 123,
  enquiry_number: REF,
  reference_code: REF,
  status: 'ENQUIRY_SUBMITTED',
  price_status: 'PENDING',
  customer: { name: 'Sunrise Traders', mobile: '9876543210', email: 'ops@sunrise.test' },
  route: {
    pickup_location: 'Patna, Bihar',
    drop_location: 'Ranchi, Jharkhand',
    distance_km: 310,
  },
  shipment: {
    material: 'Steel coils',
    weight: 12,
    weight_unit: 'ton',
    quantity: 12,
    quantity_unit: 'ton',
  },
  schedule: { pickup_date: '2026-12-18', pickup_time: '09:30' },
  vehicle: { requested_vehicle_name: '32 ft MXL' },
  pricing: {
    estimated_price_min: 58000,
    estimated_price_max: 64000,
    final_quoted_price: null,
  },
  commercial: { has_order: false },
  booking: null,
  events: [],
};

function quotationFromPayload(payload, status = 'RATE_QUOTED') {
  const distance = Number(baseEnquiry.route.distance_km);
  const tons = Number(baseEnquiry.shipment.weight);
  const rate = Number(payload.rate || 0);
  const totalFreight =
    payload.rate_type === 'PER_KM'
      ? Math.round(rate * distance * 100) / 100
      : payload.rate_type === 'PER_TON'
        ? Math.round(rate * tons * 100) / 100
        : Math.round(rate * 100) / 100;
  const charges = (payload.additional_charges || []).map((c, i) => {
    const lineTotal = Math.round(Number(c.rate) * Number(c.quantity) * 100) / 100;
    const taxAmount =
      c.tax_type === 'GST'
        ? Math.round((lineTotal * Number(c.tax_rate || 0)) / 100)
        : 0;
    return { ...c, charges_name: c.charges_name, total: lineTotal, tax_amount: taxAmount, sort_order: i };
  });
  const chargesTotal = charges.reduce((sum, c) => sum + c.total, 0);
  const chargesTax = charges.reduce((sum, c) => sum + c.tax_amount, 0);
  const gstRate = payload.gst_type === 'EXEMPT' ? 0 : Number(payload.gst_percentage || 0);
  const gstAmount = Math.round((totalFreight * gstRate) / 100);
  const gstAdded = payload.gst_type === 'FORWARD_CHARGE' ? gstAmount : 0;
  const totalBilling = Math.round((totalFreight + gstAdded + chargesTotal + chargesTax) * 100) / 100;

  return {
    quotation_id: 11,
    quotation_number: 'QT-261213-000011',
    enquiry_id: 123,
    status,
    rate_type: payload.rate_type,
    rate: payload.rate,
    freight: payload.freight,
    total_freight: totalFreight,
    gst_type: payload.gst_type,
    gst_percentage: payload.gst_percentage,
    gst_amount: gstAmount,
    gst_added_to_total: gstAdded,
    total_additional_charges: chargesTotal,
    additional_charges_tax: chargesTax,
    total_billing_amount: totalBilling,
    validity_days: payload.validity_days,
    valid_until: '2026-12-28T00:00:00.000Z',
    payment_schedule_type: payload.payment_schedule_type,
    booking_amount: payload.booking_amount,
    advance_after_loading_percentage: payload.advance_after_loading_percentage,
    additional_charges: charges,
    milestones: payload.milestones || [],
    quoted_at: new Date().toISOString(),
    sent_at: status === 'SENT' ? new Date().toISOString() : null,
    confirmed_at: status === 'CONVERTED' ? new Date().toISOString() : null,
  };
}

const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({ viewport: { width: 1440, height: 1100 }, acceptDownloads: true });
const page = await context.newPage();

let savedPayload = null;
let saveCount = 0;
let latestQuotation = null;
let confirmed = false;
const errors = [];
page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));
page.on('console', (msg) => {
  if (msg.type() === 'error') errors.push(`console: ${msg.text()}`);
});

await page.addInitScript(({ user }) => {
  localStorage.setItem('token', 'playwright-admin-token');
  localStorage.setItem('user', JSON.stringify(user));
}, { user: adminUser });

await context.route('**/api/**', async (route) => {
  const request = route.request();
  const url = new URL(request.url());
  const path = url.pathname;
  const method = request.method();

  if (path.endsWith('/auth/admin/me') || path.endsWith('/auth/me')) {
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ success: true, data: { user: adminUser } }),
    });
  }

  if (/\/api\/admin\/enquiries\/123$/.test(path) && method === 'GET') {
    const enquiry = confirmed
      ? {
          ...baseEnquiry,
          status: 'CONFIRMED',
          price_status: 'ACCEPTED',
          commercial: { has_order: true, booking_id: 501 },
          booking: {
            booking_id: 501,
            booking_number: 'BTB-2026-00501',
            reference_code: REF,
            status: 'CONFIRMED',
          },
        }
      : baseEnquiry;
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ success: true, data: enquiry }),
    });
  }

  if (/\/api\/enquiries\/123\/quotation$/.test(path) && method === 'GET') {
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        success: true,
        data: {
          enquiry_id: 123,
          enquiry_number: REF,
          reference_code: REF,
          enquiry_status: confirmed ? 'CONFIRMED' : baseEnquiry.status,
          has_order: confirmed,
          quotation: latestQuotation,
        },
      }),
    });
  }

  if (/\/api\/enquiries\/123\/quotation$/.test(path) && method === 'POST') {
    saveCount += 1;
    savedPayload = request.postDataJSON();
    latestQuotation = quotationFromPayload(savedPayload, latestQuotation?.status === 'SENT' ? 'SENT' : 'RATE_QUOTED');
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ success: true, data: latestQuotation }),
    });
  }

  if (/\/api\/enquiries\/123\/quotation\/download$/.test(path) && method === 'GET') {
    return route.fulfill({
      status: 200,
      contentType: 'application/pdf',
      headers: { 'Content-Disposition': `attachment; filename="${REF}-Quotation.pdf"` },
      body: Buffer.from('%PDF-1.4\n% mocked quotation for visual flow\n'),
    });
  }

  if (/\/api\/enquiries\/123\/quotation\/send$/.test(path) && method === 'POST') {
    latestQuotation = quotationFromPayload(savedPayload || { rate: 6000, rate_type: 'FIXED', gst_type: 'FORWARD_CHARGE', gst_percentage: 5, additional_charges: [] }, 'SENT');
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        success: true,
        data: {
          quotation: latestQuotation,
          already_sent: false,
          enquiry_status: 'AWAITING_CUSTOMER_ACCEPTANCE',
          order_created: false,
        },
      }),
    });
  }

  if (/\/api\/enquiries\/123\/confirm$/.test(path) && method === 'POST') {
    confirmed = true;
    latestQuotation = { ...(latestQuotation || quotationFromPayload(savedPayload)), status: 'CONVERTED', confirmed_at: new Date().toISOString() };
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        success: true,
        data: {
          quotation: latestQuotation,
          order: {
            booking_id: 501,
            booking_number: 'BTB-2026-00501',
            reference_code: REF,
            status: 'CONFIRMED',
          },
          already_confirmed: false,
          enquiry_id: 123,
          enquiry_number: REF,
          reference_code: REF,
        },
      }),
    });
  }

  return route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify({ success: true, data: null }),
  });
});

async function gotoWithRetry() {
  let lastErr = null;
  for (let i = 0; i < 40; i += 1) {
    try {
      await page.goto(`${BASE}/admin/enquiries/123/give-rate`, { waitUntil: 'domcontentloaded', timeout: 5000 });
      return;
    } catch (err) {
      lastErr = err;
      await page.waitForTimeout(500);
    }
  }
  throw lastErr;
}

await gotoWithRetry();
await page.getByRole('heading', { name: 'Give rate', exact: true }).waitFor({ timeout: 20000 });
assert.equal(await page.getByText('New enquiry', { exact: true }).count(), 1, 'new status pill');
assert.equal(await page.getByText(REF, { exact: true }).count() >= 1, true, 'reference code visible');

const totalCard = page.locator('div').filter({ has: page.getByText('Total billing amount', { exact: true }) }).first();
await page.waitForFunction(() => document.body.innerText.includes('₹58,000'));
assert.match(await page.locator('body').innerText(), /Total billing amount\s*₹58,000/);

// Per-km arithmetic: 45.5 × 310 = 14,105. RCM is the default, so GST is
// disclosed but NOT added to the billed total.
await page.getByRole('button', { name: 'Per Km', exact: true }).click();
await page.getByLabel('Rate', { exact: true }).fill('45.5');
await page.waitForFunction(() => document.body.innerText.includes('₹14,105'));
assert.match(await page.locator('body').innerText(), /Total billing amount\s*₹14,105/);
assert.match(await page.locator('body').innerText(), /GST of ₹705/);

// Forward charge adds the same 5% (705) to the total.
await page.getByLabel('GST type').selectOption('FORWARD_CHARGE');
await page.waitForFunction(() => document.body.innerText.includes('₹14,810'));
assert.match(await page.locator('body').innerText(), /Total billing amount\s*₹14,810/);

// Back to a flat 6,000 freight.
await page.getByRole('button', { name: 'Fixed', exact: true }).click();
await page.getByLabel('Rate', { exact: true }).fill('6000');
await page.getByLabel('Booking amount', { exact: true }).fill('1500');
await page.getByLabel('Advance after loading percentage', { exact: true }).fill('80');
await page.getByLabel('GST type').selectOption('RCM');

// Add a line: 1,500 × 2 days, no tax → 3,000.
await page.getByRole('button', { name: '+ Add another charge' }).click();
await page.getByLabel('Charge 1 name').fill('Detention');
await page.getByLabel('Charge 1 rate').fill('1500');
await page.getByLabel('Charge 1 quantity').fill('2');
await page.getByLabel('Charge 1 unit').selectOption('day');
await page.waitForFunction(() => document.body.innerText.includes('₹9,000'));

// Forward charge adds GST to the total; the line tax is then added too.
await page.getByLabel('GST type').selectOption('FORWARD_CHARGE');
await page.waitForFunction(() => document.body.innerText.includes('₹9,300'));
await page.getByLabel('Charge 1 tax type').selectOption('GST');
await page.getByLabel('Charge 1 tax rate').selectOption('18');
await page.waitForFunction(() => document.body.innerText.includes('₹9,840'));

// Reconciliation line must include the total billing amount and balance.
const bodyText = await page.locator('body').innerText();
assert.match(bodyText, /reconciles to the total billing amount of ₹9,840/);
assert.match(bodyText, /Balance at unloading/);

await page.screenshot({ path: '/private/var/folders/88/x_p__cnj04s62qxj3bdfj3tw0000gn/T/opencode/give-rate-desktop.png', fullPage: true });

// Save and inspect the exact payload the server receives.
const saveResponse = page.waitForResponse((resp) => resp.url().includes('/api/enquiries/123/quotation') && resp.request().method() === 'POST');
await page.getByRole('button', { name: 'Save quotation', exact: true }).click();
await saveResponse;
await page.getByText('Quote Prepared · Rate quoted', { exact: true }).waitFor();
assert.ok(savedPayload, 'save payload captured');
assert.equal(savedPayload.rate_type, 'FIXED');
assert.equal(savedPayload.rate, 6000);
assert.equal(savedPayload.gst_type, 'FORWARD_CHARGE');
assert.equal(savedPayload.gst_percentage, 5);
assert.equal(savedPayload.validity_days, 15);
assert.equal(savedPayload.payment_schedule_type, 'BOOKING_ADVANCE_BALANCE');
assert.equal(savedPayload.booking_amount, 1500);
assert.equal(savedPayload.advance_after_loading_percentage, 80);
assert.equal(savedPayload.additional_charges.length, 1);
assert.equal(savedPayload.additional_charges[0].charges_name, 'Detention');
assert.equal(savedPayload.additional_charges[0].tax_type, 'GST');
assert.equal(savedPayload.additional_charges[0].tax_rate, 18);
assert.equal(savedPayload.additional_charges[0].quantity_unit, 'day');
assert.equal(saveCount, 1);

// Download must save first and use the unified reference code in the filename.
const downloadPromise = page.waitForEvent('download');
await page.getByRole('button', { name: 'Download quotation', exact: true }).click();
const download = await downloadPromise;
assert.equal(download.suggestedFilename(), `${REF}-Quotation.pdf`);
await page.getByText('Quotation PDF downloaded.', { exact: true }).waitFor();

// Send must publish then open the share confirmation.
const sendResponse = page.waitForResponse((resp) => resp.url().includes('/api/enquiries/123/quotation/send'));
await page.getByRole('button', { name: 'Send quotation', exact: true }).click();
await sendResponse;
await page.getByRole('heading', { name: 'Quotation sent', exact: true }).waitFor();
const waHref = await page.getByRole('link', { name: 'Open WhatsApp' }).getAttribute('href');
assert.match(waHref, /^https:\/\/wa\.me\/919876543210\?text=/);
assert.match(decodeURIComponent(waHref), /BT-2026-000123/);
assert.match(decodeURIComponent(waHref), /₹9,840/);
await page.screenshot({ path: '/private/var/folders/88/x_p__cnj04s62qxj3bdfj3tw0000gn/T/opencode/give-rate-share.png' });
await page.getByRole('button', { name: 'Done', exact: true }).click();
await page.getByText('Quote Sent', { exact: true }).waitFor();

// Confirm must redirect to the enquiry and keep the same ID.
const confirmResponse = page.waitForResponse((resp) => resp.url().includes('/api/enquiries/123/confirm'));
await page.getByRole('button', { name: 'Confirm order', exact: true }).click();
await confirmResponse;
await page.waitForURL(`${BASE}/admin/enquiries/123`, { timeout: 15000 });
await page.waitForFunction(() => document.body.innerText.includes('Booking BT-2026-000123'));
assert.match(await page.locator('body').innerText(), /Booking BT-2026-000123/);

assert.deepEqual(errors, [], `browser errors: ${errors.join(' | ')}`);

// Mobile sanity: the same page must not overflow horizontally.
const mobile = await context.newPage();
await mobile.setViewportSize({ width: 390, height: 844 });
mobile.on('pageerror', (err) => errors.push(`mobile pageerror: ${err.message}`));
mobile.on('console', (msg) => {
  if (msg.type() === 'error') errors.push(`mobile console: ${msg.text()}`);
});
await mobile.goto(`${BASE}/admin/enquiries/123/give-rate`, { waitUntil: 'domcontentloaded' });
try {
  await mobile.getByRole('heading', { name: 'Give rate', exact: true }).waitFor({ timeout: 20000 });
} catch (err) {
  console.error('MOBILE DEBUG', {
    url: mobile.url(),
    text: (await mobile.locator('body').innerText()).slice(0, 1200),
    errors,
  });
  throw err;
}
await mobile.waitForTimeout(500);
const overflowDebug = await mobile.evaluate(() => {
  const offenders = [...document.querySelectorAll('*')]
    .filter((el) => el.scrollWidth > el.clientWidth + 2 && getComputedStyle(el).overflowX === 'visible')
    .slice(0, 25)
    .map((el) => ({
      tag: el.tagName,
      cls: String(el.className).slice(0, 100),
      client: el.clientWidth,
      scroll: el.scrollWidth,
    }));
  return {
    doc: document.documentElement.scrollWidth,
    client: document.documentElement.clientWidth,
    body: document.body.scrollWidth,
    offenders,
  };
});
console.log('MOBILE METRICS', JSON.stringify(overflowDebug, null, 2));
const overflow = await mobile.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
assert.ok(overflow <= 1, `mobile page overflows by ${overflow}px`);
await mobile.screenshot({ path: '/private/var/folders/88/x_p__cnj04s62qxj3bdfj3tw0000gn/T/opencode/give-rate-mobile.png', fullPage: true });

console.log('GIVE RATE FLOW PASSED', {
  saves: saveCount,
  download: download.suggestedFilename(),
  whatsapp: waHref,
  mobileOverflow: overflow,
});

await browser.close();
