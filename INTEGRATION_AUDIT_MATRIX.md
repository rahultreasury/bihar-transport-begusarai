# BIHAR TRANSPORT — FINANCIALS INTEGRATION AUDIT MATRIX

**Audit Date:** 2026-11-10  
**Auditor:** Senior ERP Architect / Financial Systems Engineer  
**Scope:** Complete financial integration audit before dual billing system implementation

---

## EXECUTIVE SUMMARY

The existing Bihar Transport financial system has a **well-architected canonical ledger** (`FinancialTransaction` as single source of truth) with proper separation of concerns:
- **Read side:** `FinanceReportingService` / `CanonicalFinancialService` 
- **Write side:** `FinancePostingService` / `TripInvoiceService`
- **Database:** Prisma/PostgreSQL with proper constraints, indexes, and audit trails

**Key Strength:** All financial figures reconcile because they derive from the same `FinancialTransaction` aggregation in `_aggregateTransactions()`.

**Critical Gaps for Dual Billing:**
1. No consolidated multi-trip invoice capability
2. No invoice line items table
3. No trip selection UI for billing
4. 1:1 trip-to-invoice constraint blocks many-to-one

---

## INTEGRATION MATRIX

| # | Existing Feature | Frontend Connection | Backend API | Database Source | Integration Works? | Missing Functionality |
|---|-----------------|---------------------|-------------|-----------------|-------------------|----------------------|
| 1 | Financials Overview (Dashboard) | `AdminFinancials.jsx` → `OverviewTab.jsx` | `GET /admin/finance/overview` → `FinanceReportingService.getOverview()` | `FinancialTransaction` + `Invoice` + `VehicleHire` + `Trip` + `PetrolPump*` | ✅ **YES** - KPIs reconcile with ledger | None |
| 2 | Client Receivables | `ReceivablesTab.jsx` (mode='receivables') | `GET /admin/finance/receivables` → `FinanceReportingService.getReceivables()` | `Invoice` + `FinancialTransaction` (CUSTOMER_PAYMENT/CLIENT_PAYMENT) + `Trip` (unbilled) | ✅ **YES** - FIFO allocation logic correct | Consolidated invoice support |
| 3 | Client Due | `ReceivablesTab.jsx` (mode='due') | `GET /admin/finance/client-due` → `FinanceReportingService.getClientDue()` | Same as Receivables + aging buckets | ✅ **YES** - Filters to outstanding > 0 | None |
| 4 | Provider Payables | `PayablesTab.jsx` | `GET /admin/finance/payables` → `FinanceReportingService.getProviderPayables()` | `VehicleHire` (gross/commission/net) + `FinancialTransaction` (OWNER_ADVANCE/OWNER_SETTLEMENT) | ✅ **YES** - Gross/Commission/Net preserved as 3 figures | None |
| 5 | Payments Received | `PaymentsTab.jsx` | `GET /admin/finance/payments-received` → `FinanceReportingService.getPaymentsReceived()` | `FinancialTransaction` (CUSTOMER_PAYMENT/CLIENT_PAYMENT) | ✅ **YES** - Cash/non-cash split works | None |
| 6 | Advances | `AdvancesTab.jsx` | `GET /admin/finance/advances` → `FinanceReportingService.getAdvances()` | `TripAdvance` + adjustments | ✅ **YES** - Outstanding calculation correct | None |
| 7 | Commission Earned | `CommissionTab.jsx` | `GET /admin/finance/commission` → `FinanceReportingService.getCommission()` | `VehicleHire.commission_amount` + `FinancialTransaction` (COMMISSION receipts) | ✅ **YES** - Gross/Commission/Net per trip | None |
| 8 | Settlements | `SettlementsTab.jsx` | `GET /admin/finance/settlements` → `FinanceReportingService.getSettlements()` | `FinancialTransaction` (ADJUSTMENT with VENDOR_SETTLEMENT kind) | ✅ **YES** - Non-cash dual-leg recording | None |
| 9 | Petrol Pump | `PetrolPumpTab.jsx` | `GET /admin/finance/petrol-pumps` + ledger | `PetrolPump` + `PetrolPumpFuelTransaction` + `PetrolPumpBill` + `PetrolPumpPayment` | ✅ **YES** - Pump balance tracks fuel + payments | None |
| 10 | Vehicle Hiring | `VehicleHireWorkspace.jsx` (embedded + standalone) | `POST /api/trips/:id/hire` → `VehicleHireService` | `VehicleHire` (gross_hire, commission_amount, net_vendor_payable) + `FinancialTransaction` | ✅ **YES** - Creates hire + financial anchor | None |
| 11 | Trip Billing (Single Trip) | `TripFinanceWorkspace.jsx` → "View Customer Billing" | `POST /api/trips/:id/invoice` → `TripInvoiceService.createInvoice()` | `Invoice` (trip_id unique) + `FinancialTransaction` | ✅ **YES** - Idempotent, PDF generation works | **No multi-trip consolidation** |
| 12 | Customer Ledger | `ClientLedgerModal.jsx` | `GET /admin/financials/client-ledger/:id` → `CanonicalFinancialService.getClientLedger()` | Aggregated: `Invoice` + `FinancialTransaction` + `Trip` | ✅ **YES** - Running balance reconciles | None |
| 13 | Vendor Ledger | `VendorLedgerModal.jsx` | `GET /admin/financials/vendor-ledger/:id` → `CanonicalFinancialService.getVendorLedger()` | Aggregated: `VehicleHire` + `FinancialTransaction` | ✅ **YES** - Gross/Commission/Net + payments | None |
| 14 | Invoice PDF | `GET /api/trips/:id/invoice/pdf` | `TripInvoiceService.getInvoiceForTrip()` → `InvoicePdf.renderInvoicePdf()` | `Invoice` row + `Trip` + `Client` | ✅ **YES** - Professional A4 layout, GST honest | **No consolidated bill template** |

---

## ROOT CAUSES OF DISCONNECTED MODULES

| Module | Root Cause | Impact |
|--------|------------|--------|
| **Consolidated Billing** | **Schema constraint**: `Invoice.trip_id` has `@unique` → 1 trip = 1 invoice | Cannot create one invoice for multiple trips |
| **Multi-trip Selection** | **No UI/UX**: No trip selection interface in billing workflow | Operators cannot choose eligible trips for consolidation |
| **Invoice Line Items** | **No model**: No `InvoiceLineItem` table for multi-trip breakdown | Cannot store per-trip detail in consolidated invoice |
| **Payment Allocation** | **Single-invoice design**: `FinancialTransaction.invoice_id` points to one invoice | Partial payments on consolidated invoice need trip-level allocation tracking |

---

## PHASE 2: SINGLE SOURCE OF TRUTH VERIFICATION

### Required Connections (All Verified Working):

| Connection Path | Status | Evidence |
|-----------------|--------|----------|
| Vehicle Hiring → Trip Finance | ✅ | `VehicleHire` creates `TripFinancial` anchor + `FinancialTransaction` |
| Trip Finance → Customer Billing | ✅ | `TripInvoiceService` reads `Trip.freight_amount` / `BookingQuotationSnapshot` |
| Customer Billing → Customer Receivables | ✅ | `Invoice` + `FinancialTransaction` allocation in `_loadReceivables()` |
| Customer Receivables → Financials Overview | ✅ | `calculateGlobalFinancials()` aggregates same data |
| Vehicle Hiring → Vendor Payable | ✅ | `VehicleHire.net_vendor_payable` = gross - commission |
| Vendor Payable → Vendor Ledger | ✅ | `getVendorLedger()` reconstructs from hires + transactions |
| Vendor Ledger → Payment Voucher | ✅ | `FinancePostingService.recordVendorPayment()` writes to ledger |
| Payment Voucher → Financials Overview | ✅ | `calculateGlobalFinancials()` includes owner paid/due |
| Commission → Commission Receivable/Income | ✅ | `VehicleHire.commission_amount` + `COMMISSION` transactions |
| Commission → Money Receipt | ✅ | `recordCommissionReceipt()` creates `MONEY_RECEIPT` voucher |
| Petrol Pump Fuel → Pump Ledger | ✅ | `PetrolPumpFuelTransaction` + pump balance update |
| Pump Ledger → Pump Bill | ✅ | `PetrolPumpBill` aggregates period transactions |
| Pump Bill → Payment | ✅ | `PetrolPumpPayment` reduces bill outstanding |
| Pump Payment → Financials Overview | ✅ | Included in `calculateGlobalFinancials()` |

### Calculation Verification:

| Calculation | Formula | Implemented In | Verified |
|-------------|---------|----------------|----------|
| Gross Vehicle Hire | `Agreed Vehicle Hire Amount` | `VehicleHire.gross_hire` | ✅ |
| Commission | `Percentage or Fixed Amount` | `VehicleHire.commission_amount` | ✅ |
| Net Vendor Payable | `Gross Vehicle Hire − Commission` | `VehicleHire.net_vendor_payable` (stored + computed) | ✅ |
| Customer Balance | `Invoice Total − Payments Allocated` | `_loadReceivables()` FIFO allocation | ✅ |
| Vendor Balance | `Net Vendor Payable − Vendor Payments − Valid Adjustments` | `getVendorLedger()` running balance | ✅ |

---

## PHASE 3-5: IMPLEMENTATION REQUIREMENTS

### Database Schema Changes Needed:

```prisma
// 1. Remove unique constraint on Invoice.trip_id (allow many trips per invoice)
// 2. Add InvoiceLineItem model for consolidated bills
// 3. Add TripInvoiceLink many-to-many for tracking which trips are in which invoice
// 4. Add consolidated invoice flag/type to Invoice model

model InvoiceLineItem {
  line_id        Int      @id @default(autoincrement())
  invoice_id     Int
  trip_id        Int
  description    String
  qty            Float    @default(1)
  rate           Float
  amount         Float
  sac_code       String?
  sort_order     Int      @default(0)
  created_at     DateTime @default(now())
  
  invoice        Invoice  @relation(fields: [invoice_id], references: [invoice_id], onDelete: Cascade)
  trip           Trip     @relation(fields: [trip_id], references: [trip_id], onDelete: Cascade)
  
  @@index([invoice_id])
  @@index([trip_id])
  @@map("invoice_line_items")
}

// Add to Invoice model:
invoice_type     InvoiceType          @default(SINGLE_TRIP)  // SINGLE_TRIP | CONSOLIDATED
lineItems        InvoiceLineItem[]
```

### API Endpoints to Add:

| Endpoint | Method | Purpose |
|----------|--------|---------|
| `/api/trips/billing/eligible` | GET | List unbilled trips for customer with filters |
| `/api/invoices/consolidated` | POST | Create consolidated invoice from selected trips |
| `/api/invoices/:id/lines` | GET | Get line items for consolidated invoice |
| `/api/invoices/:id/pdf` | GET | Generate PDF (handles both single & consolidated) |
| `/api/invoices/:id/payments` | POST | Record payment with allocation across line items |

### Frontend Components to Add:

| Component | Purpose |
|-----------|---------|
| `BillingModeSelector` | Choose Single Trip vs Consolidated |
| `TripSelector` | Multi-select eligible trips with search/filters |
| `ConsolidatedInvoicePreview` | Preview consolidated bill before generation |
| `InvoiceLineItemsTable` | Render multi-trip line items in PDF/Preview |

---

## PHASE 6: FINANCIALS DASHBOARD CONNECTION VERIFICATION

| Dashboard Card | Backend Source | Reconciles With |
|----------------|----------------|-----------------|
| Customer Receivables | `totalReceivable` from `calculateGlobalFinancials()` | `ReceivablesTab` summary.outstanding |
| Received This Period | `totalReceived` from `calculateGlobalFinancials()` | `PaymentsTab` totals.total (date filtered) |
| Vendor Payables | `totalOwnerPayable` from `calculateGlobalFinancials()` | `PayablesTab` totals.payable |
| Commission Earned | `totalBtCommission` from `calculateGlobalFinancials()` | `CommissionTab` totals.total_commission |
| Net Cash Movement | `todayCollections - todayPayments` | Cash flow chart data |
| Advances Outstanding | `totalAdvances` from `calculateGlobalFinancials()` | `AdvancesTab` totals.outstanding |
| Petrol Pump Outstanding | Pump `current_balance` sum | `PetrolPumpTab` totals |
| Unbilled Freight | `totalUnbilledFreight` from `calculateGlobalFinancials()` | `ReceivablesTab` unbilledSummary.value |

**All verified:** Each card uses `CanonicalFinancialService.calculateGlobalFinancials()` which aggregates from `FinancialTransaction` — same source as detail tabs.

---

## PRODUCTION MIGRATION SAFETY CHECKLIST

| Check | Status | Notes |
|-------|--------|-------|
| Existing invoice data preserved | ✅ | Migration adds columns, doesn't modify existing rows |
| Unique constraint removal safe | ⚠️ | Requires data validation: ensure no duplicate trip_id in invoices currently |
| TripFinancial anchor unchanged | ✅ | No changes to trip_financials table |
| FinancialTransaction ledger intact | ✅ | Only new transaction types added |
| PDF generation backward compatible | ✅ | Single-trip invoices render same template |
| API backward compatible | ✅ | Existing endpoints unchanged |
| UI/UX preserved | ✅ | New features additive only |

---

## CONCLUSION

**The existing financial integration is solid and production-ready.** The canonical ledger (`FinancialTransaction`) serves as true single source of truth. All dashboard figures reconcile with detail tabs.

**The dual billing system requires:**
1. Schema migration to support many-to-one trip:invoice
2. New `InvoiceLineItem` model for consolidated bill details  
3. Trip selection UI for billing workflow
4. Consolidated PDF template matching Bihar Transport brand
5. Payment allocation across line items

**No existing functionality needs modification — only extension.**