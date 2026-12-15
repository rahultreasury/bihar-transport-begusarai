import { chromium } from 'playwright';

const BASE = 'http://localhost:5174';
const failed = [];

const browser = await chromium.launch();
const context = await browser.newContext({
  viewport: { width: 393, height: 852 },
  permissions: ['geolocation'],
});
const page = await context.newPage();
await page.context().setGeolocation({ latitude: 25.5941, longitude: 85.1376 });
page.on('requestfailed', (req) => {
  const err = req.failure()?.errorText || '';
  if (err.includes('ERR_CONNECTION_REFUSED')) failed.push(`${req.url()} ${err}`);
});

await page.goto(BASE + '/', { waitUntil: 'domcontentloaded' });
await page.waitForSelector('#home-pickup', { timeout: 20000 });
await page.click('#home-pickup');
await page.waitForTimeout(600);

const row = page.getByRole('button', { name: /Use current location|Detecting location/ }).first();
await row.waitFor({ timeout: 10000 });
const box = await row.boundingBox();
console.log('use-current-row height:', box && box.height, 'width:', box && box.width);
await page.screenshot({ path: '/var/folders/88/x_p__cnj04s62qxj3bdfj3tw0000gn/T/kilo/mobile-dropdown.png' });

await page.fill('#home-pickup', 'patna');
await page.waitForTimeout(1800);
const bodyText = await page.locator('[data-location-autocomplete-panel]').first().innerText().catch(() => '');
console.log('panel after typing patna:\n', bodyText.slice(0, 600));

await page.click('#home-pickup');
await page.fill('#home-pickup', '');
await page.click('#home-pickup');
await page.waitForTimeout(500);
await row.click().catch(async () => {
  await page.getByText('Use current location', { exact: true }).first().click();
});
await page.waitForFunction(
  () => {
    const el = document.querySelector('#home-pickup');
    return el && el.value && el.value.length > 3;
  },
  { timeout: 15000 }
).catch(() => console.log('TIMEOUT waiting for geo auto-fill'));
console.log('pickup input after Use current location:', await page.inputValue('#home-pickup'));

// Booking page map check
await page.goto(BASE + '/book-transport', { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(2500);
await page.screenshot({ path: '/var/folders/88/x_p__cnj04s62qxj3bdfj3tw0000gn/T/kilo/book-page.png' });

console.log('ERR_CONNECTION_REFUSED failures:', failed.length ? failed : 'none');
await browser.close();
