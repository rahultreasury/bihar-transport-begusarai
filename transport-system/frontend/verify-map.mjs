import { chromium } from 'playwright';

const BASE = 'http://localhost:5174';
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });

await page.goto(BASE + '/book-transport', { waitUntil: 'domcontentloaded' });
await page.waitForSelector('#pickup_location', { timeout: 20000 });

// Select pickup via autocomplete
await page.fill('#pickup_location', 'patna');
await page.waitForTimeout(1600);
await page.locator('[data-location-autocomplete-panel] button', { hasText: 'Patna' }).first().click().catch(async () => {
  await page.keyboard.press('Enter');
});
await page.waitForTimeout(1500);
console.log('pickup value:', await page.inputValue('#pickup_location'));

// Select drop via autocomplete
await page.fill('#drop_location', 'begusarai');
await page.waitForTimeout(1600);
await page.keyboard.press('Enter');
await page.waitForTimeout(2500);
console.log('drop value:', await page.inputValue('#drop_location'));

// Inspect map container
const info = await page.evaluate(() => {
  const leaflet = document.querySelector('.leaflet-container');
  const leafletTiles = document.querySelectorAll('.leaflet-tile').length;
  const googleCanvas = document.querySelector('.gm-style canvas');
  const routePins = document.querySelectorAll('.bt-route-pin').length;
  return { leaflet: !!leaflet, leafletTiles, googleCanvas: !!googleCanvas, routePins };
});
console.log('map info:', JSON.stringify(info));

const mapEl = page.locator('.leaflet-container').first();
if (await mapEl.count()) {
  await mapEl.scrollIntoViewIfNeeded();
  await page.waitForTimeout(1200);
  await page.screenshot({ path: '/var/folders/88/x_p__cnj04s62qxj3bdfj3tw0000gn/T/kilo/book-map.png' });
  console.log('screenshot taken (leaflet map)');
} else {
  const g = page.locator('.gm-style').first();
  if (await g.count()) {
    await g.scrollIntoViewIfNeeded();
    await page.waitForTimeout(1200);
    await page.screenshot({ path: '/var/folders/88/x_p__cnj04s62qxj3bdfj3tw0000gn/T/kilo/book-map.png' });
    console.log('screenshot taken (google map)');
  }
}
await browser.close();
