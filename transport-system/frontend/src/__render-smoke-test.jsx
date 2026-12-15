/**
 * Render smoke test: verify AdminVehicleHireList and AdminBookings mount
 * without throwing ReferenceError from missing useCrossPageSync imports.
 * Uses renderToStaticMarkup (react-dom/server) + MemoryRouter so no browser
 * window is needed. Effects do NOT run during SSR renderToStaticMarkup, so
 * no API call is triggered — this purely validates that the component modules
 * import and render cleanly.
 */

import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';

import AdminVehicleHireList from './pages/AdminVehicleHireList';
import AdminBookings from './pages/AdminBookings';

const tests = [
  {
    label: 'AdminVehicleHireList with ?bookingId= param',
    entry: '/admin/vehicle-hire?bookingId=123',
    Component: AdminVehicleHireList,
  },
  {
    label: 'AdminVehicleHireList without param',
    entry: '/admin/vehicle-hire',
    Component: AdminVehicleHireList,
  },
  {
    label: 'AdminBookings default',
    entry: '/admin/bookings',
    Component: AdminBookings,
  },
  {
    label: 'AdminBookings cardFilter=outstanding',
    entry: '/admin/bookings?cardFilter=outstanding',
    Component: AdminBookings,
  },
];

const failures = [];
for (const { label, entry, Component } of tests) {
  try {
    const html = renderToStaticMarkup(
      <MemoryRouter initialEntries={[entry]}>
        <Component />
      </MemoryRouter>
    );
    if (!html || html.trim() === '') {
      failures.push(`${label}: rendered empty markup`);
      continue;
    }
    console.log(`OK — ${label} rendered ${html.length} bytes`);
  } catch (err) {
    failures.push(`${label}: ${err.message}`);
    console.error(`FAIL — ${label}:`, err.message);
  }
}

if (failures.length) {
  console.error('RENDER SMOKE TEST FAILED');
  process.exit(1);
}

console.log('RENDER SMOKE TEST PASSED — all components mounted with various URL params, no ReferenceError from missing useCrossPageSync imports.');
export {};
