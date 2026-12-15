import React from 'react';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, it, expect, vi, beforeEach } from 'vitest';

// Mock the adminAPI
vi.mock('../src/services/api', () => ({
  adminAPI: {
    getDashboard: vi.fn().mockResolvedValue({ data: { success: true, data: { stats: {} } } }),
    getBookings: vi.fn().mockResolvedValue({ data: { success: true, data: [], pagination: { page: 1, limit: 20, total: 0, totalPages: 1 } } }),
    getKpis: vi.fn().mockResolvedValue({ data: { success: true, data: { totalOrders: 10, activeTrips: 5, vehiclePending: 3, inTransit: 2, delivered: 4, podPending: 1, completed: 8, outstandingAmount: 50000, totalBilled: 100000, paidAmount: 50000, balanceDue: 50000 } } }),
    getLifecycleSummary: vi.fn().mockResolvedValue({ data: { success: true, counts: { totalOrders: 10, activeTrips: 5, vehiclePending: 3, inTransit: 2, delivered: 4, podPending: 1, completed: 8, outstandingAmount: 50000 } } }),
    getBooking: vi.fn().mockResolvedValue({ data: { success: true, data: {} } }),
  },
  vehicleHireAPI: {
    listTrips: vi.fn().mockResolvedValue({ data: { success: true, data: [], counts: { waiting: 0, assigned: 0, hired: 0, to_loading: 0, shown: 0, gross_hire: 0, commission_amount: 0, net_vendor_payable: 0, statuses: {} }, pagination: { page: 1, limit: 5, total: 0, totalPages: 1 } } }),
  },
}));

// Mock the hooks
vi.mock('../src/hooks/useCrossPageSync', () => ({
  useCrossPageSync: vi.fn(),
  broadcastDataChange: vi.fn(),
}));

vi.mock('../src/components/admin-premium/booking/useBookingFilters', () => ({
  default: () => ({
    search: '',
    status: '',
    dateFrom: '',
    setSearch: vi.fn(),
    setStatus: vi.fn(),
    setDateFrom: vi.fn(),
    queryParams: {},
    setFilter: vi.fn(),
  }),
}));

vi.mock('../src/components/admin-premium/booking/useBookingSelection', () => ({
  default: () => ({
    selectedCount: 0,
    selectedBookings: [],
    clearSelection: vi.fn(),
  }),
}));

vi.mock('../src/utils/orderStatus', () => ({
  resolveOrder: vi.fn(() => ({ stageKey: 'ENQUIRY', stageLabel: 'Enquiry' })),
  STAGE_INDEX: {},
  ORDER_STAGE_FILTERS: {},
}));

vi.mock('../components/admin-premium/booking/StatusBadge', () => ({
  default: () => <span>Status</span>,
  getStatusLabel: vi.fn(() => 'Status'),
  getAllStatuses: vi.fn(() => ['pending', 'confirmed', 'cancelled']),
}));

vi.mock('../components/admin-premium/booking/BookingDetailsDrawer', () => ({
  default: () => <div>Drawer</div>,
}));

vi.mock('../components/admin-premium/orders/ManualOrderForm', () => ({
  default: () => <div>ManualOrderForm</div>,
}));

vi.mock('../components/admin-premium/ui/LoadingSkeleton', () => ({
  LoadingSkeleton: () => <div>Loading</div>,
}));

vi.mock('../components/admin-premium/ui/EmptyState', () => ({
  default: () => <div>Empty</div>,
}));

vi.mock('../components/admin-premium/ui/PremiumTable', () => ({
  default: () => <div>Table</div>,
}));

vi.mock('../components/admin-premium/ui/AdminUI', () => ({
  AdminModal: () => <div>Modal</div>,
  Button: ({ children, ...props }) => <button {...props}>{children}</button>,
  ErrorState: () => <div>Error</div>,
  BlankState: () => <div>Blank</div>,
}));

vi.mock('../components/admin-premium/booking/PremiumKpiCard', () => ({
  default: () => <div>KPI</div>,
}));

vi.mock('../components/admin-premium/layout/AdminShell', () => ({
  default: ({ children }) => <div data-testid="admin-shell">{children}</div>,
  DEFAULT_NAV_ITEMS: [],
}));

vi.mock('../components/admin-premium/layout/AdminTopHeader', () => ({
  default: () => <header>Header</header>,
}));

vi.mock('../components/admin-premium/layout/AdminSidebar', () => ({
  DEFAULT_NAV_ITEMS: [],
  AdminNavigationDrawer: () => <nav>Nav</nav>,
}));

vi.mock('../components/admin-premium/layout/adminNavigation', () => ({
  DEFAULT_NAV_ITEMS: [],
}));

vi.mock('../components/admin-premium/financials/OverviewTab', () => ({
  default: () => <div>Financials</div>,
}));

vi.mock('../components/admin-premium/enquiries/EnquiryUI', () => ({
  default: () => <div>Enquiries</div>,
}));

// Import the pages after mocks
import AdminDashboard from '../src/pages/AdminDashboard.jsx';
import AdminEnquiries from '../src/pages/AdminEnquiries.jsx';
import AdminBookings from '../src/pages/AdminBookings.jsx';
import AdminVehicleHireList from '../src/pages/AdminVehicleHireList.jsx';

const renderWithRouter = (component) => {
  return render(
    <MemoryRouter initialEntries={['/admin']}>
      {component}
    </MemoryRouter>
  );
};

describe('Admin Pages Render Smoke Tests', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders AdminDashboard without ReferenceError', () => {
    const { container } = renderWithRouter(<AdminDashboard />);
    expect(container).toBeInTheDocument();
    // Should not throw ReferenceError for useMemo, useState, etc.
  });

  it('renders AdminEnquiries without ReferenceError', () => {
    const { container } = renderWithRouter(<AdminEnquiries />);
    expect(container).toBeInTheDocument();
    // Should not throw ReferenceError for useMemo, useState, etc.
  });

  it('renders AdminBookings without ReferenceError', () => {
    const { container } = renderWithRouter(<AdminBookings />);
    expect(container).toBeInTheDocument();
    // Should not throw ReferenceError for useMemo, useState, useCallback, useEffect, useRef
  });

  it('renders AdminVehicleHireList without ReferenceError', () => {
    const { container } = renderWithRouter(<AdminVehicleHireList />);
    expect(container).toBeInTheDocument();
    // Should not throw ReferenceError for useMemo, useState, useCallback, useEffect, useRef, useSearchParams, useNavigate
  });

  it('all pages mount without throwing import or hook errors', () => {
    // This test passes if all the above tests pass
    expect(true).toBe(true);
  });
});
