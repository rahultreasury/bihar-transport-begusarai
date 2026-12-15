/**
 * Booking KPI Parity Tests
 *
 * Ensures 1:1 parity between GET /api/admin/bookings/kpis
 * (via getLifecycleCounts) and listBookings with corresponding cardFilter.
 *
 * Mocks Prisma via require.cache injection (same convention as
 * phase1OrderTrip.test.js) so no real database is required.
 */

const { test } = require('node:test');
const assert = require('node:assert');
const path = require('path');

/**
 * Build a mock Prisma client with configurable data.
 */
function makeMockPrisma(bookings = [], payments = [], trips = [], podDocs = []) {
  return {
    booking: {
      findMany: async ({ where, select, orderBy, take, skip }) => {
        let results = [...bookings];

        // archived filter
        if (where?.archived_at === null) {
          results = results.filter(b => b.archived_at === null);
        }
        if (where?.archived_at?.not === null) {
          results = results.filter(b => b.archived_at !== null);
        }

        // status filter
        if (where?.status) {
          const statuses = Array.isArray(where.status.in) ? where.status.in : [where.status];
          results = results.filter(b => statuses.includes(b.status));
        }

        // top-level booking_id filter (listBookings second pass for outstanding)
        if (where?.booking_id?.in) {
          results = results.filter(b => where.booking_id.in.includes(b.booking_id));
        }

        // AND conditions
        if (where?.AND) {
          for (const cond of where.AND) {
            if (cond?.commission_amount?.gt === 0) {
              results = results.filter(b => Number(b.commission_amount || 0) > 0);
            }
            if (cond?.booking_id?.in) {
              results = results.filter(b => cond.booking_id.in.includes(b.booking_id));
            }
          }
        }

        if (select) {
          results = results.map(b => {
            const out = {};
            for (const key of Object.keys(select)) {
              out[key] = b[key];
            }
            return out;
          });
        }

        if (skip) results = results.slice(skip);
        if (take) results = results.slice(0, take);

        return results;
      },
      count: async ({ where }) => {
        let results = [...bookings];

        if (where?.archived_at === null) {
          results = results.filter(b => b.archived_at === null);
        }
        if (where?.archived_at?.not === null) {
          results = results.filter(b => b.archived_at !== null);
        }
        if (where?.status) {
          const statuses = Array.isArray(where.status.in) ? where.status.in : [where.status];
          results = results.filter(b => statuses.includes(b.status));
        }
        if (where?.booking_id?.in) {
          results = results.filter(b => where.booking_id.in.includes(b.booking_id));
        }
        if (where?.AND) {
          for (const cond of where.AND) {
            if (cond?.commission_amount?.gt === 0) {
              results = results.filter(b => Number(b.commission_amount || 0) > 0);
            }
          }
        }

        return results.length;
      },
    },
    financialTransaction: {
      findMany: async ({ where, select }) => {
        let results = [...payments];

        if (where?.booking_id?.in) {
          results = results.filter(p => where.booking_id.in.includes(p.booking_id));
        }
        if (where?.transaction_type?.in) {
          results = results.filter(p => where.transaction_type.in.includes(p.transaction_type));
        }
        if (where?.direction) {
          results = results.filter(p => p.direction === where.direction);
        }
        if (where?.status?.notIn) {
          results = results.filter(p => !where.status.notIn.includes(p.status));
        }

        if (select) {
          results = results.map(p => {
            const out = {};
            for (const key of Object.keys(select)) {
              out[key] = p[key];
            }
            return out;
          });
        }

        return results;
      },
    },
    trip: {
      findMany: async ({ where, select }) => {
        let results = [...trips];

        if (where?.booking_id?.in) {
          results = results.filter(t => where.booking_id.in.includes(t.booking_id));
        }

        if (select) {
          results = results.map(t => {
            const out = {};
            for (const key of Object.keys(select)) {
              out[key] = t[key];
            }
            return out;
          });
        }

        return results;
      },
    },
    tripDocument: {
      findMany: async ({ where, select }) => {
        let results = [...podDocs];

        if (where?.trip_id?.in) {
          results = results.filter(d => where.trip_id.in.includes(d.trip_id));
        }
        if (where?.document_type) {
          results = results.filter(d => d.document_type === where.document_type);
        }
        if (where?.document_status) {
          results = results.filter(d => d.document_status === where.document_status);
        }

        if (select) {
          results = results.map(d => {
            const out = {};
            for (const key of Object.keys(select)) {
              out[key] = d[key];
            }
            return out;
          });
        }

        return results;
      },
    },
    vehicleHire: {
      findMany: async ({ where, select }) => {
        let results = [];

        if (where?.booking_id?.in) {
          results = [];
        }

        if (select) {
          results = results.map(vh => {
            const out = {};
            for (const key of Object.keys(select)) {
              out[key] = vh[key];
            }
            return out;
          });
        }

        return results;
      },
    },
  };
}

// Resolve paths
const PROJECT_ROOT = path.join(__dirname, '..');
const PRISMA_PATH = path.join(PROJECT_ROOT, 'config/prisma.js');
const REPO_PATH = path.join(PROJECT_ROOT, 'repositories/BookingRepository.js');

function loadRepo(prisma) {
  // Inject mock prisma module before requiring BookingRepository
  require.cache[require.resolve(PRISMA_PATH)] = {
    id: PRISMA_PATH,
    filename: PRISMA_PATH,
    loaded: true,
    exports: { prisma },
  };
  // Force re-require of BookingRepository so it picks up the mock
  delete require.cache[REPO_PATH];
  const BookingRepository = require(REPO_PATH);
  return new BookingRepository();
}

function cleanup() {
  delete require.cache[REPO_PATH];
  delete require.cache[PRISMA_PATH];
}

test('outstandingAmount matches listBookings cardFilter=outstanding', async () => {
  const bookings = [
    { booking_id: 1, final_price: 10000, commission_amount: 0, archived_at: null, status: 'confirmed' },
    { booking_id: 2, final_price: 20000, commission_amount: 0, archived_at: null, status: 'confirmed' },
    { booking_id: 3, final_price: 15000, commission_amount: 0, archived_at: null, status: 'completed' },
    { booking_id: 4, final_price: 5000,  commission_amount: 0, archived_at: null, status: 'confirmed' },
  ];

  const payments = [
    { booking_id: 1, amount: 10000, transaction_type: 'CUSTOMER_PAYMENT', direction: 'CREDIT', status: 'PAID' },
    { booking_id: 2, amount: 5000,  transaction_type: 'CUSTOMER_PAYMENT', direction: 'CREDIT', status: 'PAID' },
    { booking_id: 3, amount: 15000, transaction_type: 'CLIENT_PAYMENT',  direction: 'CREDIT', status: 'PAID' },
  ];

  const prisma = makeMockPrisma(bookings, payments);
  const repo = loadRepo(prisma);

  try {
    const lifecycle = await repo.getLifecycleCounts({});
    const counts = lifecycle.counts;

    assert.strictEqual(counts.outstandingAmount, 20000);
    assert.strictEqual(counts.outstandingCount, 2);

    const listResult = await repo.listBookings({ cardFilter: 'outstanding', archived: false });
    const outstandingBookings = listResult.data;

    assert.strictEqual(outstandingBookings.length, 2);
    const totalBalanceFromList = outstandingBookings.reduce((sum, b) => sum + Number(b.balanceDue || 0), 0);
    assert.strictEqual(totalBalanceFromList, counts.outstandingAmount);
  } finally {
    cleanup();
  }
});

test('outstandingAmount excludes CANCELLED/REFUNDED payments', async () => {
  const bookings = [
    { booking_id: 1, final_price: 10000, archived_at: null, status: 'confirmed' },
  ];

  const payments = [
    { booking_id: 1, amount: 10000, transaction_type: 'CUSTOMER_PAYMENT', direction: 'CREDIT', status: 'CANCELLED' },
    { booking_id: 1, amount: 5000,  transaction_type: 'CUSTOMER_PAYMENT', direction: 'CREDIT', status: 'REFUNDED' },
  ];

  const prisma = makeMockPrisma(bookings, payments);
  const repo = loadRepo(prisma);

  try {
    const lifecycle = await repo.getLifecycleCounts({});
    const counts = lifecycle.counts;

    assert.strictEqual(counts.outstandingAmount, 10000);
    assert.strictEqual(counts.outstandingCount, 1);
  } finally {
    cleanup();
  }
});

test('outstandingAmount includes both CUSTOMER_PAYMENT and CLIENT_PAYMENT', async () => {
  const bookings = [
    { booking_id: 1, final_price: 10000, archived_at: null, status: 'confirmed' },
    { booking_id: 2, final_price: 20000, archived_at: null, status: 'confirmed' },
  ];

  const payments = [
    { booking_id: 1, amount: 3000, transaction_type: 'CUSTOMER_PAYMENT', direction: 'CREDIT', status: 'PAID' },
    { booking_id: 1, amount: 2000,  transaction_type: 'CLIENT_PAYMENT', direction: 'CREDIT', status: 'PAID' },
    { booking_id: 2, amount: 10000, transaction_type: 'CUSTOMER_PAYMENT', direction: 'CREDIT', status: 'PAID' },
  ];

  const prisma = makeMockPrisma(bookings, payments);
  const repo = loadRepo(prisma);

  try {
    const lifecycle = await repo.getLifecycleCounts({});
    const counts = lifecycle.counts;

    // booking 1: totalPaid = 3000 + 2000 = 5000 -> balanceDue = 5000
    // booking 2: totalPaid = 10000 -> balanceDue = 10000
    // Total = 15000
    assert.strictEqual(counts.outstandingAmount, 15000);
    assert.strictEqual(counts.outstandingCount, 2);
  } finally {
    cleanup();
  }
});

test('computePodStatusMap only marks VERIFIED POD documents as verified', async () => {
  const bookings = [
    { booking_id: 1, final_price: 10000, archived_at: null, status: 'delivered' },
    { booking_id: 2, final_price: 20000, archived_at: null, status: 'delivered' },
    { booking_id: 3, final_price: 30000, archived_at: null, status: 'delivered' },
  ];

  const trips = [
    { trip_id: 101, booking_id: 1, status: 'DELIVERED' },
    { trip_id: 102, booking_id: 2, status: 'DELIVERED' },
    { trip_id: 103, booking_id: 3, status: 'DELIVERED' },
  ];

  const podDocs = [
    { trip_id: 101, document_type: 'POD', document_status: 'VERIFIED' },
    { trip_id: 102, document_type: 'POD', document_status: 'PENDING' },
    { trip_id: 103, document_type: 'POD', document_status: 'REJECTED' },
  ];

  const prisma = makeMockPrisma(bookings, [], trips, podDocs);
  const repo = loadRepo(prisma);

  try {
    const podMap = await repo.computePodStatusMap([1, 2, 3]);

    assert.strictEqual(podMap.get(1), true);   // VERIFIED
    assert.strictEqual(podMap.get(2), false);  // PENDING
    assert.strictEqual(podMap.get(3), false);  // REJECTED
  } finally {
    cleanup();
  }
});

test('listBookings with cardFilter=outstanding uses same balanceDue formula', async () => {
  const bookings = [
    { booking_id: 1, final_price: 10000, commission_amount: 0, archived_at: null, status: 'confirmed', quote_status: 'ACCEPTED' },
    { booking_id: 2, final_price: 20000, commission_amount: 0, archived_at: null, status: 'confirmed', quote_status: 'ACCEPTED' },
  ];

  const payments = [
    { booking_id: 1, amount: 10000, transaction_type: 'CUSTOMER_PAYMENT', direction: 'CREDIT', status: 'PAID' },
  ];

  const prisma = makeMockPrisma(bookings, payments);
  const repo = loadRepo(prisma);

  try {
    const result = await repo.listBookings({ cardFilter: 'outstanding', archived: false });

    assert.strictEqual(result.data.length, 1);
    assert.strictEqual(result.data[0].booking_id, 2);
    assert.strictEqual(result.data[0].balanceDue, 20000);
  } finally {
    cleanup();
  }
});

test('getLifecycleCounts outstandingAmount = 0 when all bookings fully paid', async () => {
  const bookings = [
    { booking_id: 1, final_price: 10000, archived_at: null, status: 'completed' },
    { booking_id: 2, final_price: 20000, archived_at: null, status: 'completed' },
  ];

  const payments = [
    { booking_id: 1, amount: 10000, transaction_type: 'CUSTOMER_PAYMENT', direction: 'CREDIT', status: 'PAID' },
    { booking_id: 2, amount: 20000, transaction_type: 'CLIENT_PAYMENT', direction: 'CREDIT', status: 'PAID' },
  ];

  const prisma = makeMockPrisma(bookings, payments);
  const repo = loadRepo(prisma);

  try {
    const lifecycle = await repo.getLifecycleCounts({});
    const counts = lifecycle.counts;

    assert.strictEqual(counts.outstandingAmount, 0);
    assert.strictEqual(counts.outstandingCount, 0);
  } finally {
    cleanup();
  }
});
