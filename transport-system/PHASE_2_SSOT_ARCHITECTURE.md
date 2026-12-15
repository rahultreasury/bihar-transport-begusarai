# PHASE_2_SSOT_ARCHITECTURE.md

## Overview
This document defines the **Single Source of Truth (SSOT)** financial architecture for the Bihar Transport system. It specifies:

1. The authoritative data source for all monetary values.
2. How financial aggregates are derived and kept consistent.
3. The service layer responsible for financial calculations.
4. The integration points with existing UI and business workflows.
5. The migration strategy to adopt SSOT without breaking existing production records.

---

## 1. Core Principle – One Source of Truth

**FinancialTransaction** is the **only** table that stores the *actual* monetary amounts (debits and credits).  
All other financial aggregates (`TripFinancial`, `Invoice`, `TripPayment`, `TripAdvance`, `TripSettlement`, `CommissionRecord`, etc.) are **derived** from `FinancialTransaction` using **atomic transactions** and **service‑layer logic**.

### Why this design?

| Problem | SSOT Solution |
|---------|----------------|
| Multiple places (TripFinancial, TripPayment, Invoice) storing the same amount → risk of inconsistency. | One row (`FinancialTransaction`) records every credit/debit; all aggregates read from it. |
| Re‑calculations after a reversal could double‑count or miss money. | Reversal is a new `FinancialTransaction` row; the aggregation logic (`_applyReversal`) guarantees correct net results. |
| UI components calculating balances locally → divergent numbers. | Backend services (`CanonicalFinancialService`) are the **only** source for balance values; UI reads from API, never computes locally. |
| Auditing and audit‑log requirements. | Every `FinancialTransaction` insert/update is logged via `AuditLog`; reversal rows retain original reference. |

---

## 2. Data Flow Diagram (textual)

```
[Business Action] --> [Service Layer] --> [Prisma Transaction] --> [FinancialTransaction] (SSOT)
        ^                                 ^                         ^
        |                                 |                         |
        |                                 |                         |
        |                                 |                         |
        └─────┬─────────────┬─────────────┘                         |
              |                     |                           |
        Service A                Service B                Service C
 (e.g., create invoice)   (e.g., receive payment)   (e.g., generate trip financial)
```

- **All financial writes** go through **service methods** (`TripFinancialService.calculateTripFinancials`, `CanonicalFinancialService.calculateGlobalFinancials`, etc.).
- **Reads** for dashboards, client ledgers, vendor ledgers, etc., use the same service methods, guaranteeing identical numbers.

---

## 6. Service Layer – CanonicalFinancialService

### 6.1 Responsibilities
| Function | Description |
|----------|-------------|
| `calculateTripFinancials(tripId)` | Returns a **complete** financial snapshot for a trip, pulling **only** from `FinancialTransaction` (and the related `TripFinancial` row for caching). Handles unbilled freight, commission, advances, settlements, and payment status. |
| `calculateClientFinancials(clientId)` | Aggregates per‑client totals by iterating over the client’s trips and re‑using `calculateTripFinancials`. Guarantees that the client ledger matches the receivables list. |
| `calculateGlobalFinancials()` | Produces dashboard KPIs (receivable, payable, net cash, etc.) by aggregating across **all** trips. |
| `getReceivablesByClient(filters)` | Applies filters (status, date, search) on top of the **client‑level** aggregates, ensuring the **detail page totals exactly match the dashboard total**. |
| `getPayables()` | Returns owner‑ and driver‑level payables, each derived from `TripFinancial` and settlement data. |
| `getTransactions(filters)` | Central query builder for all financial transactions, supporting pagination, search, and sorting. |
| `getClientLedger`, `getVendorLedger`, `getDriverLedger` | Provide **reconciliation‑ready** ledgers that can be compared 1‑to‑1 with the corresponding receivable/payable lists. |

### 6.2 Implementation Rules
1. **All read/write operations on financial data must be wrapped in `prisma.$transaction`** to guarantee atomicity.
2. **Never** compute a balance directly from `TripFinancial` without first ensuring the underlying `FinancialTransaction` rows are up‑to‑date. If a discrepancy is found, raise a `ValidationError` and log an audit entry.
3. **Cache Strategy** – `TripFinancial` rows are **materialized** for performance but are **re‑computed** inside the same transaction that updates `FinancialTransaction`. This guarantees that a snapshot taken during a busy period is consistent.
4. **Idempotency** – Service methods accept an optional `idempotency_key` (derived from request UUID) and check for an existing `FinancialTransaction` with the same key before creating new rows.

---

## 7. Integration with Existing UI

| UI Component | Data Source | SSOT Interaction |
|--------------|-------------|------------------|
| **Financials Overview** (`OverviewTab`) | `financeAPI.getOverview` → `CanonicalFinancialService.calculateGlobalFinancials()` | Reads aggregated KPI values; never calculates them locally. |
| **Receivables Tab** | `financeAPI.getReceivablesByClient` → `CanonicalFinancialService.getReceivablesByClient` | Uses the same `calculateTripFinancials` logic as the dashboard → guarantees identical totals. |
| **Payables Tab** | `financeAPI.getPayables` → `CanonicalFinancialService.getPayables()` | Pulls owner/driver due amounts from `TripFinancial` and settlement data; no separate ledger. |
| **Payments Tab** | `financeAPI.getTransactions` → `CanonicalFinancialService.getTransactions` | Shows all transactions; payment allocation to invoices is performed via `FinancialTransaction` with `invoice_id`. |
| **Advances / Settlements** | `financeAPI.getTransactions` (filtered) | Shows advances and settlements; balances are recomputed on‑the‑fly from `FinancialTransaction`. |
| **Petrol Pump** | `financeAPI.getTransactions` (filter `trip_id` + `trip_expenses`) | Fuel amounts are summed from `FinancialTransaction` → pump ledger balances match transaction totals. |
| **Trip Billing (Single & Consolidated)** | `financeAPI.getTripFinancialSummary` → `CanonicalFinancialService.getTripFinancialSummary` | Generates the exact data required for the PDF generation service; ensures one invoice per trip (or per consolidated group). |

**Key point:** No UI component ever calls `TripFinancial` directly; all reads go through `CanonicalFinancialService`. This eliminates the “multiple sources of truth” problem.

---

## 8. Migration Strategy – Adopt SSOT Incrementally

| Phase | Action | Impact | Safety Measures |
|-------|--------|--------|-----------------|
| **0 – Baseline** | Existing system works with `TripFinancial` as source of truth. | No change. | Full test suite passes; production data unchanged. |
| **1 – Introduce `FinancialTransaction`** | Add `financial_transactions` table (already present) and ensure all payment, advance, settlement, commission, and expense writes go through `CanonicalFinancialService`. | New rows are written; existing data remains untouched. | Deploy a **feature flag** (`use_new_financial_logic`) that is off by default. |
| **2 – Dual Write** | Modify existing payment/advance/savings endpoints to **also** write a `FinancialTransaction` row (dual‑write). | Reads still go to `TripFinancial`; writes go to both places. | Run feature flag `dual_write=true`; monitor logs for mismatches. |
| **3 – Switch Reads** | Change all read APIs (`getOverview`, `getReceivablesByClient`, etc.) to use `CanonicalFinancialService` instead of direct `TripFinancial` queries. | UI continues to work; backend now uses SSOT. | Deploy behind a feature flag `use_ssot=true`; run canary tests on a subset of users. |
| **4 – Deprecate `TripFinancial` Direct Access** | Remove direct `TripFinancial` queries from the codebase; keep the column for backward compatibility only (read‑only). | All financial logic now lives in `CanonicalFinancialService`. | Run integration tests; monitor error rates. |
| **5 – Clean‑up** | Remove `TripFinancial` columns that are no longer needed (e.g., `customer_fare`, `driver_payout`, etc.) after verifying they are fully derived from `FinancialTransaction`. | Database schema becomes leaner; fewer points of inconsistency. | Run a **data‑validation script** that compares `TripFinancial` values vs. `FinancialTransaction` aggregates for a sample of trips; require 100% match before removal. |

**Rollback Plan:**  
If any step fails, the feature flag can be toggled off, instantly reverting to the pre‑SSOT code path. The database schema changes are additive (new tables/columns) and can be rolled back with a simple migration rollback.

---

## 9. Reconciliation & Validation

### 8.1 Automated Reconciliation Tests
- **Reconciliation Script**: `scripts/reconcile_financials.js` – iterates over all trips, recomputes `TripFinancial` from `FinancialTransaction`, and asserts equality with the stored `trip_financial_id` values.
- **Daily Job**: Runs in a sandbox database; alerts on any deviation > 0.01% (currency rounding tolerance).

### 8.2 Manual Spot‑Checks
- Select 50 random trips across regions and statuses.
- Verify:
  1. `trip_freight_amount` = sum of `FinancialTransaction.amount` where `trip_id = <trip>` and `transaction_type` is **not** `REVERSAL`.
  2. `customer_fare` = `billedAmount` from the latest non‑cancelled invoice or `trip.freight_amount` if no invoice.
  3. `ownerShare` = `gross_hire` (from `VehicleHire.gross_hire`) – `commission_amount`.
  4. `ownerDue` = `ownerShare` – `ownerPaid` (sum of `OWNER_SETTLEMENT` and `OWNER_ADVANCE` transactions).

### 8.3 Reconciliation Report (to be generated)
- **Total Gross Hire** vs. **Total Commission** vs. **Total Net Vendor Payable** – must match across all months.
- **Customer Receivable** (sum of `customerDue`) vs. **Receivables List** totals – must be identical.
- **Vendor Payable** (sum of `ownerDue`) vs. **Vendor Ledger** totals – must match.
- **Advance Balances** vs. **Advance Ledger** – must reconcile.
- **Petrol Pump Balance** vs. **Fuel Transaction Totals** – must match.

---

## 10. Risks & Mitigations

| Risk | Likelihood | Impact | Mitigation |
|------|------------|--------|------------|
| **Race condition on TripFinancial update** | Medium | Data inconsistency → wrong dashboard numbers | All updates to `TripFinancial` are performed inside the same transaction that creates/updates `FinancialTransaction`. |
| **Legacy code still writing to old tables only** | Low (after dual‑write phase) | Missing SSOT rows → missing data in reports | Feature flag `dual_write` + automated audit logs; periodic reconciliation checks. |
| **Performance impact of extra transaction rows** | Low | Slower writes, possible timeouts | Indexes on `transaction_date`, `trip_id`, `trip_financial_id`; batch inserts; monitor DB load. |
| **Team unfamiliarity with new service layer** | Medium | Incorrect implementation → bugs | Conduct pair‑programming sessions, add extensive inline documentation, and require code review for all SSOT changes. |

---

## 11. Next Steps

1. **Finalize Service Layer** – implement `CanonicalFinancialService` methods (`calculateTripFinancials`, `calculateGlobalFinancials`, etc.) and ensure all existing payment/advance/savings endpoints call them.
2. **Add Dual‑Write Feature Flag** – enable dual‑write in staging, verify no discrepancies.
3. **Roll out read‑side switch** (`use_ssot=true`) to a small percentage of traffic; monitor logs and dashboard metrics.
4. **Run Reconciliation Scripts** on a copy of production data; address any mismatches before full rollout.
5. **Update Documentation** – add SSOT diagrams to the developer wiki and update onboarding guides.

---

*Prepared by:* Senior ERP Architect – Bihar Transport Financial Systems  
*Date:* 2026‑11‑09  

--- 

*All subsequent Phase 2 deliverables (ownership matrix, reconciliation report, migration safety report, test report) will be generated after the SSOT service layer is stable and verified.*