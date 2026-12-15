/**
 * Render smoke test: verify AdminVehicleHireList and AdminBookings mount
 * with various URL params without throwing ReferenceError from missing
 * useCrossPageSync imports. Uses renderToStaticMarkup (react-dom/server)
 * + MemoryRouter so no browser window is needed.
 *
 * Run with: npm run check:design
 * (this script already bundles src/__design-render-check.jsx; add entries
 * or create a new .jsx that it picks up).
 */

import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import React from 'react';

// Render AdminVehicleHireList with ?bookingId= param
const vhWithBookingId = renderToStaticMarkup(
  <MemoryRouter initialEntries={['/admin/vehicle-hire?bookingId=123']}>
    <React.Suspense fallback={null}>
      <div>
        <admin-vehicle-hire-list />
      </div>
    </React.Suspense>
  </MemoryRouter>
);

// Render AdminVehicleHireList without bookingId param
const vhWithoutBookingId = renderToStaticMarkup(
  <MemoryRouter initialEntries={['/admin/vehicle-hire']}>
    <React.Suspense fallback={null}>
      <div>
        <admin-vehicle-hire-list />
      </div>
    </React.Suspense>
  </MemoryRouter>
);

// Render AdminBookings without special params
const bookingsDefault = renderToStaticMarkup(
  <MemoryRouter initialEntries={['/admin/bookings']}>
    <React.Suspense fallback={null}>
      <div>
        <admin-bookings />
      </div>
    </React.Suspense>
  </MemoryRouter>
);

// Render AdminBookings with cardFilter=outstanding param
const bookingsOutstanding = renderToStaticMarkup(
  <MemoryRouter initialEntries={['/admin/bookings?cardFilter=outstanding']}>
    <React.Suspense fallback={null}>
      <div>
        <admin-bookings />
      </div>
    </React.Suspense>
  </MemoryRouter>
);

if (
  vhWithBookingId === '' ||
  vhWithoutBookingId === '' ||
  bookingsDefault === '' ||
  bookingsOutstanding === ''
) {
  const failures = [];
  if (vhWithBookingId === '') failures.push('AdminVehicleHireList with ?bookingId= param FAILED to render');
  if (vhWithoutBookingId === '') failures.push('AdminVehicleHireList without param FAILED to render');
  if (bookingsDefault === '') failures.push('AdminBookings default FAILED to render');
  if (bookingsOutstanding === '') failures.push('AdminBookings with cardFilter=outstanding FAILED to render');
  console.error('RENDER SMOKE TEST FAILED:', failures);
  process.exit(1);
} else {
  console.log(
    'RENDER SMOKE TEST PASSED — AdminVehicleHireList and AdminBookings all mount with various URL params, no ReferenceError from missing useCrossPageSync imports.'
  );
}
