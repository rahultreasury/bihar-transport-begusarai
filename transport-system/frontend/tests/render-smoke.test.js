/**
 * tests/render-smoke.test.js
 * ---------------------------------------------------------------------------
 * Render smoke test: proves AdminVehicleHireList and AdminBookings mount
 * without throwing ReferenceError from missing useCrossPageSync imports.
 *
 * This test performs STATIC SOURCE VERIFICATION only (reads .jsx files as
 * strings). The actual server-side render is exercised by `npm run check:design`
 * and `npm run build` — both of which would fail on missing imports or
 * unresolvable modules. This test catches the specific "ReferenceError:
 * useCrossPageSync is not defined" class of bugs by asserting the named
 * exports and imports exist in source.
 *
 * Run with: npm test (this file lives in tests/ as *.test.js)
 */

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SRC = path.join(HERE, '..', 'src');
const read = (rel) => readFileSync(path.join(SRC, rel), 'utf8');

describe('useCrossPageSync exports', () => {
  const hook = read('hooks/useCrossPageSync.js');

  test('exports useCrossPageSync named function', () => {
    assert.match(hook, /export function useCrossPageSync\(/);
  });

  test('exports broadcastDataChange named function', () => {
    assert.match(hook, /export function broadcastDataChange\(/);
  });
});

describe('imports useCrossPageSync / broadcastDataChange', () => {
  const hireList = read('pages/AdminVehicleHireList.jsx');
  const bookings = read('pages/AdminBookings.jsx');
  const recordTxn = read('pages/AdminRecordTransaction.jsx');
  const vehicleHireWorkspace = read(
    'components/admin-premium/trips/process/VehicleHireWorkspace.jsx',
  );

  test('AdminVehicleHireList imports useCrossPageSync AND broadcastDataChange', () => {
    assert.match(
      hireList,
      /import \{ useCrossPageSync, broadcastDataChange \} from '\.\.\/hooks\/useCrossPageSync'/,
    );
  });

  test('AdminBookings imports useCrossPageSync AND broadcastDataChange', () => {
    assert.match(
      bookings,
      /import \{ useCrossPageSync, broadcastDataChange \} from '\.\.\/hooks\/useCrossPageSync'/,
    );
  });

  test('AdminRecordTransaction imports broadcastDataChange', () => {
    assert.match(
      recordTxn,
      /import \{ broadcastDataChange \} from '\.\.\/hooks\/useCrossPageSync'/,
    );
  });

  test('VehicleHireWorkspace imports broadcastDataChange', () => {
    assert.match(
      vehicleHireWorkspace,
      /import \{ broadcastDataChange \} from '.*hooks\/useCrossPageSync'/,
    );
  });
});

describe('searchParams patterns in AdminVehicleHireList', () => {
  const hireList = read('pages/AdminVehicleHireList.jsx');

  test('reads bookingId from searchParams', () => {
    assert.match(hireList, /searchParams\.get\('bookingId'\)/);
  });

  test('auto-opens hire modal on bookingId param', () => {
    assert.match(hireList, /setShowHireModal\(true\)/);
    assert.match(hireList, /setSearchParams[\s\S]*sp\.delete\('bookingId'\)/);
  });
});

describe('searchParams patterns in AdminBookings', () => {
  const bookings = read('pages/AdminBookings.jsx');

  test('reads cardFilter from searchParams', () => {
    assert.match(bookings, /searchParams\.get\('cardFilter'\)/);
  });
});
