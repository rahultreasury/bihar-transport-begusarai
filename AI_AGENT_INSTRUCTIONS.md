# AI Agent Instructions — Bihar Transport Database Protection

## 🚨 CRITICAL: NEVER INSERT DUMMY DATA INTO BUSINESS DATABASES

This document provides mandatory instructions for all AI coding agents working on the Bihar Transport codebase. Violating these rules will corrupt business data and require emergency cleanup.

---

## 1. ABSOLUTE PROHIBITIONS

### ❌ NEVER DO THESE THINGS:

| Action | Why It's Forbidden | Correct Alternative |
|--------|-------------------|---------------------|
| `prisma.enquiry.create({ customer_name: 'Test...' })` | Pollutes production with fake enquiries | Use mocked data in test files only |
| `prisma.booking.create({ pickup_location: 'Test Pickup' })` | Creates fake bookings in business DB | Use test database with `TEST_DATABASE_URL` |
| `prisma.user.create({ email: 'test@example.com' })` | Creates fake customer accounts | Use `example.invalid` domain ONLY in test DB |
| `prisma.driver.create({ driver_name: 'Test Driver' })` | Creates fake driver records | Use test database isolation |
| `prisma.transportVehicle.create({ vehicle_number: 'TEST-...' })` | Creates fake vehicle records | Use test database isolation |
| Run seed scripts against `DATABASE_URL` | Destroys/produces business data | Use `scripts/setup-test-database.js` |
| Run tests without `testDatabaseGuard` | Risks production data corruption | Always `require('../helpers/testDatabaseGuard')` |

---

## 2. TEST DATABASE ISOLATION (MANDATORY)

### For ALL Test Files:
```javascript
// FIRST LINE of every test file that uses Prisma:
require('../helpers/testDatabaseGuard');
const { prisma } = require('../../config/prisma');
```

### For Test Setup Scripts:
```javascript
// Use the test database factory:
const { createTestPrismaClient } = require('../helpers/testDatabaseGuard');
const testPrisma = createTestPrismaClient(); // Uses TEST_DATABASE_URL
```

### Environment Variables Required:
```bash
# Development (local PostgreSQL)
DATABASE_URL="postgresql://user@localhost:5432/bihar_transport_begusarai"
TEST_DATABASE_URL="postgresql://user@localhost:5432/bihar_transport_test"

# CI/CD (Neon test branch)
DATABASE_URL="postgresql://...@ep-xxx-pooler.neon.tech/neondb"  # Production - NEVER for tests
TEST_DATABASE_URL="postgresql://...@ep-yyy-pooler.neon.tech/neondb"  # Test branch ONLY
```

---

## 3. TEST DATA PATTERNS — RECOGNIZE AND AVOID

These patterns indicate AI-generated test data. **NEVER create records matching these:**

| Pattern | Example | Used In |
|---------|---------|---------|
| `T-RES-E-` prefix | `T-RES-E-179484181783642` | Enquiry numbers |
| `T-RES-V-` prefix | `T-RES-V-17948389522964` | Vehicle numbers |
| `T-RES-B-` prefix | `T-RES-B-17948406374193` | Booking numbers |
| `Reservation Test Customer` | `Reservation Test Customer 42` | Customer names |
| `Reservation Test Driver` | `Reservation Test Driver 28` | Driver names |
| `Reservation Test Vehicle` | `Reservation Test Vehicle 20` | Vehicle names |
| `Test Pickup` / `Test Drop` | `pickup_location: 'Test Pickup'` | Locations |
| `@example.invalid` domain | `res.test.123@example.invalid` | Email addresses |
| `9179483...` mobile prefix | `9179483895238010` | Driver mobiles |
| `8179484...` mobile prefix | `8179484181783643` | Customer mobiles |

---

## 4. CORRECT TEST WRITING PATTERNS

### ✅ DO THIS - Unit Tests with Mocks (No Database):
```javascript
// tests/unit/EnquiryService.unit.test.js
const { EnquiryService } = require('../../services/EnquiryService');

// Mock Prisma entirely - no database connection
const mockPrisma = {
  enquiry: {
    create: jest.fn().mockResolvedValue({ enquiry_id: 1, enquiry_number: 'BTB-20260101-000001' }),
    findUnique: jest.fn().mockResolvedValue({ enquiry_id: 1, status: 'ENQUIRY_SUBMITTED' }),
  },
};

const service = new EnquiryService({ prisma: mockPrisma });
```

### ✅ DO THIS - Integration Tests with Test Database:
```javascript
// tests/integration/EnquiryService.integration.test.js
require('../helpers/testDatabaseGuard');
const { createTestPrismaClient } = require('../helpers/testDatabaseGuard');
const { EnquiryService } = require('../../services/EnquiryService');

let testPrisma;
let service;

beforeAll(() => {
  testPrisma = createTestPrismaClient();
  service = new EnquiryService({ prisma: testPrisma });
});

afterAll(async () => {
  await testPrisma.$disconnect();
});

test('creates enquiry with valid data', async () => {
  const result = await service.createEnquiry({
    pickup_location: 'Patna',
    drop_location: 'Begusarai',
    customer_name: 'Real Customer',
    customer_mobile: '9876543210',
    pickup_date: '2026-12-01',
    pickup_time: '10:00',
    requested_vehicle_name: 'Truck',
  }, {});

  expect(result.enquiry.enquiry_number).toMatch(/^BTB-/);
  expect(result.enquiry.customer_name).toBe('Real Customer');
});
```

### ✅ DO THIS - E2E Tests with Cleanup:
```javascript
// tests/e2e/enquiry.flow.e2e.js
require('../helpers/testDatabaseGuard');
const { prisma } = require('../../config/prisma');
const { cleanupTestData } = require('../helpers/testDatabaseGuard');

afterAll(async () => {
  await cleanupTestData(prisma);
  await prisma.$disconnect();
});
```

---

## 5. ENVIRONMENT VALIDATION RULES

The `config/prisma.js` automatically validates database connections. These rules are ENFORCED:

| Environment | Required Hostname | NODE_ENV | EXPECTED_DB_BRANCH |
|-------------|-------------------|----------|-------------------|
| Development | `DEV_DB_HOSTNAME` (localhost) | `development` | `development` |
| Production | `PROD_DB_POOLED_HOSTNAME` (with `-pooler.`) | `production` | `production` |
| Test | Any non-production | `test` | `development` or `test` |

**VIOLATION = IMMEDIATE PROCESS EXIT WITH ERROR**

---

## 6. SCRIPTS THAT MUST NEVER RUN IN PRODUCTION

| Script | Purpose | Safe Context |
|--------|---------|--------------|
| `scripts/setup-test-database.js` | Creates test DB | Development/CI only |
| `scripts/reset-business-data.js` | Resets transactional data | Development only (with confirmation) |
| `scripts/seed-admin.js` | Creates admin user | Development only |
| `cleanup_test_data.js` | Removes test data | Development only (with `--apply`) |

**These scripts check environment and will BLOCK execution in production.**

---

## 7. HOW TO VERIFY YOU'RE SAFE

### Before Running Any Database Operation:
```bash
# 1. Check which database you're connected to
node -e "
const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();
prisma.\$queryRaw\`SELECT current_database()\`.then(console.log).finally(() => prisma.\$disconnect());
"

# 2. Verify NODE_ENV
echo "NODE_ENV: \$NODE_ENV"
echo "EXPECTED_DB_BRANCH: \$EXPECTED_DB_BRANCH"
```

### Expected Safe Output (Development):
```
{ db: 'bihar_transport_begusarai' }
NODE_ENV: development
EXPECTED_DB_BRANCH: development
```

### Expected Safe Output (Test):
```
{ db: 'bihar_transport_test' }
NODE_ENV: test
EXPECTED_DB_BRANCH: development
```

### 🚨 DANGER OUTPUT (Production - STOP IMMEDIATELY):
```
{ db: 'neondb' }
NODE_ENV: production
EXPECTED_DB_BRANCH: production
```

---

## 8. INCIDENT RESPONSE

If you accidentally create test data in a business database:

1. **STOP** - Do not run any more database operations
2. **ASSESS** - Run `node cleanup_test_data.js --dry-run` to see what would be deleted
3. **REPORT** - Notify the team immediately
4. **CLEANUP** - Only run `node cleanup_test_data.js --apply` after team approval
5. **VERIFY** - Confirm genuine data is intact: `SELECT COUNT(*) FROM enquiries WHERE customer_name NOT LIKE '%Test%';`

---

## 9. CODE REVIEW CHECKLIST

When reviewing PRs that touch database operations:

- [ ] No hardcoded test data patterns (`T-RES-`, `Test Pickup`, `example.invalid`)
- [ ] Test files import `testDatabaseGuard` as first line
- [ ] Integration tests use `createTestPrismaClient()` or `TEST_DATABASE_URL`
- [ ] No `prisma.*.create()` calls outside of service methods
- [ ] Service methods validate input before database writes
- [ ] Environment validation passes for target deployment

---

## 10. QUICK REFERENCE: SAFE vs UNSAFE

| Scenario | Safe? | Action |
|----------|-------|--------|
| Writing a new service method | ✅ | Use `EnquiryService.createEnquiry()` - validates input |
| Writing a test for that service | ✅ | Use `testDatabaseGuard` + `createTestPrismaClient()` |
| Debugging a production issue | ⚠️ | Use read-only queries only; never `create()` |
| Running `npm test` locally | ✅ | Forces `NODE_ENV=test` via `emailTestEnv.js` |
| Running `npm test` in CI | ✅ | CI must set `TEST_DATABASE_URL` to test branch |
| Creating a seed script | ❌ | Don't. Use `scripts/setup-test-database.js` instead |
| Manual `prisma.user.create()` in REPL | ❌ | Never. Use admin UI or proper service methods |

---

## 📋 ACKNOWLEDGMENT

By working on this codebase, you acknowledge:
1. You have read and understood these instructions
2. You will never insert dummy/test data into business databases
3. You will use test database isolation for all automated tests
4. You will report any accidental test data creation immediately

**Remember: A clean business database is worth more than convenient test shortcuts.**

---

*Last Updated: 2026-11-16*  
*Version: 1.0*  
*Enforced by: `testDatabaseGuard.js`, `config/prisma.js`, CI pipeline*