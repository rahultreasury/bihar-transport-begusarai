import { chromium } from 'playwright';

const BASE = 'http://localhost:5174';
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
await page.route('**maps.googleapis.com**', (route) => route.abort());
await page.route('**maps.gstatic.com**', (route) => route.abort());

await page.goto(BASE + '/book-transport', { waitUntil: 'domcontentloaded' });
await page.waitForSelector('#pickup_location', { timeout: 20000 });
await page.fill('#pickup_location', 'patna');
await page.waitForTimeout(1600);
await page.keyboard.press('Enter');
await page.waitForTimeout(1200);
await page.fill('#drop_location', 'begusarai');
await page.waitForTimeout(1600);
await page.keyboard.press('Enter');
await page.waitForTimeout(3000);

const info = await page.evaluate(() => ({
  leaflet: !!document.querySelector('.leaflet-container'),
  tiles: document.querySelectorAll('.leaflet-tile').length,
  pins: document.querySelectorAll('.bt-route-pin').length,
  google: !!document.querySelector('.gm-style'),
}));
console.log('fallback map info:', JSON.stringify(info));
const mapEl = page.locator('.leaflet-container').first();
if (await mapEl.count()) {
  await mapEl.scrollIntoViewIfNeeded();
  await page.waitForTimeout(1500);
  await page.screenshot({ path: '/var/folders/88/x_p__cnj04s62qxj3bdfj3tw0000gn/T/kilo/book-map-leaflet.png' });
  console.log('leaflet screenshot taken');
}
await browser.close();
