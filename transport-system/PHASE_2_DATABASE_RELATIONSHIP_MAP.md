# PHASE_2_DATABASE_RELATIONSHIP_MAP.md

## Overview
This document maps the existing database schema to the **Single Source of Truth (SSOT)** financial model. It identifies primary keys, foreign keys, relationships, and the authoritative financial source for each entity.

---

## 1. Core Financial Entities (SSOT)

| Model | Primary Key | Financial Source | Key Relationships |
|-------|-------------|------------------|-------------------|
| **FinancialTransaction** | `transaction_id` | **SSOT** – all monetary values originate here. | • `trip_financial_id` → `TripFinancial` (1‑1) <br>• `trip_id` → `Trip` (1‑many) <br>• `booking_id` → `Booking` (1‑many) <br>• `invoice_id` → `Invoice` (1‑many, nullable) <br>• `trip_id` also referenced via `tripFinancial` for convenience. |
| **TripFinancial** | `trip_financial_id` | **Derived** – cached summary of `FinancialTransaction` for the trip. Must be kept in sync via atomic updates (service layer). | • `trip_id` → `Trip` (1‑1) <br>• `booking_id` → `Booking` (1‑1) <br>• `trip_financial_id` → `FinancialTransaction` (1‑1) <br>• `trip` → `trip` (self‑reference via `trip` on Trip). |
| **Invoice** | `invoice_id` | **Derived** – billing document; amount comes from `Booking.final_price` or `TripFinancial.billedAmount`. | • `booking_id` → `Booking` (1‑1) <br>• `trip_id` → `Trip` (1‑1) <br>• `financialTransactions` → `FinancialTransaction` (1‑many). |
| **TripPayment** (trip_payments) | `payment_id` | **Derived** – payment records; amount comes from `FinancialTransaction` or legacy `trip_payments.amount`. | • `trip_id` → `Trip` (1‑1) <br>• `trip_financial_id` → `TripFinancial` (1‑1, optional). |
| **TripAdvance** | `advance_id` | **Derived** – advance amounts; derived from `FinancialTransaction` or `trip_advances`. | • `trip_financial_id` → `TripFinancial` (1‑1) <br>• `trip` → `Trip` (1‑1). |
| **TripSettlement** | `settlement_id` | **Derived** – settlement records; derived from `FinancialTransaction` (settlement_type) or `trip_settlements`. | • `trip_financial_id` → `TripFinancial` (1‑1) <br>• `trip` → `Trip` (1‑1). |
| **CommissionRecord** | `commission_id` | **Derived** – commission amounts; derived from `FinancialTransaction` (commission) or `TripFinancial.commission_amount`. | • `trip_financial_id` → `TripFinancial` (1‑1). |
| **VehicleHire** | `hire_id` | **Source of Gross Hire** – commercial terms and gross amount. | • `trip_id` → `Trip` (1‑1) <br>• `trip_financial_id` → `TripFinancial` (1‑1). |
| **VehicleOwner** | `owner_id` | **Source of Vendor Payable** – owns the vehicle, receives net vendor payable. | • `trip_id` (via `VehicleHire`) → `Trip` <br>• `vehicleHire` → `VehicleHire` (1‑1). |
| **Driver** | `driver_id` | **Source of Driver Payable** – driver’s agreed pay and advances. | • `trip_id` → `Trip` (via `VehicleHire`/`trip`) <br>• `trip_financial_id` → `TripFinancial`. |
| **Client** | `client_id` | **Source of Customer Receivable** – aggregates `FinancialTransaction` amounts per client. | • `trip_id` → `Trip` (via `trip.client_id`) <br>• `financialTransactions` → `FinancialTransaction`. |
| **Booking** | `booking_id` | **Source of Trip Identification** – links `Trip` to `User`/`Client`. | • `trip_id` → `Trip` (1‑1) <br>• `user_id` → `User` (1‑1) <br>• `vehicle_id` → `TransportVehicle` (1‑1) <br>• `driver_id` → `Driver` (1‑1) <br>• `transport_owner_id` → `VehicleOwner` (1‑1). |
| **Trip** | `trip_id` | **Core Operational Entity** – identifies a transport service. | • `booking_id` → `Booking` (1‑1) <br>• `client_id` → `Client` (1‑1, nullable) <br>• `transport_owner_id` → `VehicleOwner` (1‑1) <br>• `vehicle_id` → `TransportVehicle` (1‑1) <br>• `driver_id` → `Driver` (1‑1) <br>• `financialTransactions` → `FinancialTransaction` (1‑many) <br>• `trip_financial_id` → `TripFinancial` (1‑1) <br>• `trip` → `TripFinancial` (1‑1) <br>• `trip` → `TripAdvance` (1‑many) <br>• `trip` → `TripSettlement` (1‑many) <br>• `trip` → `CommissionRecord` (1‑many). |

---

## 2. Relationship Diagram (textual)

```
User ──< Booking >── Trip ──< TripFinancial >── FinancialTransaction >── Money
   │                │                │                │
   │                │                └─ Invoice? ──< InvoiceLineItem
   │                └─ BookingAssignment ──> Driver/VehicleAssignment
   │
   └─< User (client) ──< Enquiry >── Trip (guest trips)
```

- **FinancialTransaction** is the **single source of truth** for all debits/credits.
- **TripFinancial** is a **materialized summary** that must be updated inside the same transaction that creates/updates `FinancialTransaction`.
- **Invoice** references `FinancialTransaction` via `invoice_id` for payment allocation; its `final_price` is derived from `Booking.final_price` (the authoritative invoice amount).
- **TripFinancial** aggregates `FinancialTransaction` values (including reversals) to produce:
  - `customer_fare` (billed amount)
  - `unbilledFreight`
  - `customerDue` (freight – collected payments)
  - `ownerShare` (gross hire – commission)
  - `commission_amount`, `net_vendor_payable`, etc.

---

## 2. Ownership & Calculation Flow

### A. Customer Side (Receivable)

1. **Trip** creates a `FinancialTransaction` of type `CUSTOMER_PAYMENT`/`CLIENT_PAYMENT` (CREDIT) when payment is received.
2. **TripFinancial** aggregates:
   - `customer_fare` = latest non‑cancelled invoice `final_price` **or** `trip.freight_amount` if no invoice.
   - `customerCollected` = sum of all `CREDIT` `FinancialTransaction.amount` for the trip.
   - `customerDue` = `freight` – `customerCollected`.
3. **ClientLedger** aggregates per client using `calculateClientFinancials` → sums `customerDue` across trips.
4. **Receivables** (`getReceivablesByClient`) use the same `calculateTripFinancials` logic, ensuring **exact reconciliation** between ledger and receivable list.

### B. Vendor Side (Payable)

1. **VehicleHire** stores `gross_hire`, `commission_amount`, `commission_type`, `commission_rate`.
2. **TripFinancial** computes:
   - `ownerShare` = `gross_hire` – `commission_amount`.
   - `net_vendor_payable` = `gross_hire` – `commission_amount` (enforced by DB constraint).
3. **VendorLedger** aggregates `ownerDue` (net payable) and subtracts `ownerPaid` (payments/settlements) to get **outstanding**.
4. **VendorPayment** (`PartnerPayment`) records payments; `getPayables` aggregates `ownerDue` and subtracts `ownerPaid` to compute **vendor outstanding**.

### C. Commission

- Calculated in **CommissionCalculator** from `trip.freight_amount` (or `trip.freight_amount` * commission_rate) and stored in `FinancialTransaction` (`transaction_type = COMMISSION`).
- `TripFinancial.commission_amount` and `commission_rate` are derived from the same transaction, guaranteeing consistency.

### D. Advances

- **Advance** rows (`trip_advances`) record money given to driver/owner.
- **TripFinancial** tracks `total_advance`, `total_fuel_advance`, `total_owner_advance`.
- **Adjustments** (refunds, partial payments) are modeled as **reversal** `FinancialTransaction` rows; the `_applyReversal` logic ensures balances never go negative.

### E. Settlements

- **Settlement** rows (`trip_settlements`) are separate transaction types (`OWNER_SETTLEMENT`, `DRIVER_SETTLEMENT`) that **reduce** the respective due amounts.
- Settlement amounts are reflected in `TripFinancial` via `owner_settlement_amount` and `driver_settlement_amount`, ensuring the ledger balances.

### F. Petrol Pump (Fuel)

- `PetrolPumpFuelTransaction` records fuel purchases; `trip_expenses` tracks fuel expenses.
- `TripFinancial` includes `total_fuel_advance` and `totalFuelAdvance` derived from fuel transactions; fuel ledger reconciles pump balance with transaction totals.

---

## 3. Duplicate Prevention & Idempotency

| Risk | Mitigation |
|------|------------|
| **Duplicate Invoice** | Unique constraint on `invoices.invoice_number`; also unique index on `invoices.booking_id` + `document_kind = 'INTERNAL_CUSTOMER_INVOICE'` to enforce *one invoice per trip*. |
| **Duplicate Payment** | `FinancialTransaction` has a unique `idempotency_key` (generated per request). Service layer checks for existing key before inserting. |
| **Duplicate TripFinancial** | `trip_financial_id` is unique; `calculateTripFinancials` is called within a DB transaction and updates the row atomically. |
| **Concurrent Invoice Generation** | Use `SELECT ... FOR UPDATE` on the related `TripFinancial` row (or lock the `trip_id`) within a transaction; the service validates that the trip is not already invoiced (or allows a new invoice only if the previous is cancelled). |
| **Concurrent Advance Generation** | `trip_advances` rows are inserted inside a transaction; the `status` column prevents duplicate advances for the same trip/fiscal period. |
| **Audit & Reversal** | All reversals are recorded as new `FinancialTransaction` rows with `transaction_type = REVERSAL` and a `reference_number` pointing to the original row; reversal logic in `_applyReversal` guarantees atomicity. |

---

## 4. Migration & Safety Considerations

- **Non‑Destructive Schema Changes**: All new columns/ tables added in migrations are `IF NOT EXISTS` and include default values; no column type changes that would rewrite existing data.
- **Data Integrity**: All financial calculations are performed inside `prisma.$transaction` blocks; any failure rolls back both the transaction and the derived `TripFinancial` update.
- **Back‑fill Strategy**: For any new derived columns (e.g., `customer_fare` on `TripFinancial`), a **one‑time migration script** will compute values from existing `FinancialTransaction` and `Invoice` tables, then set the column with a single `UPDATE ... FROM` statement inside a transaction.
- **Testing**: All changes are covered by the existing test suite (`financialOverviewRegression.test.js`, `financialDrilldown.test.js`). Additional integration tests will be added for the SSOT service layer.

---

## 5. Deliverables Checklist (Phase 2)

| Item | Status |
|------|--------|
| **PHASE_2_DATABASE_RELATIONSHIP_MAP.md** | **Draft completed** (this file) |
| **PHASE_2_SSOT_ARCHITECTURE.md** | To be drafted after relationship map approval |
| **PHASE_2_FINANCIAL_OWNERSHIP_MATRIX.md** | To be drafted (ownership matrix) |
| **PHASE_2_RECONCILIATION_REPORT.md** | To be drafted (post‑implementation verification) |
| **PHASE_2_MIGRATION_SAFETY_REPORT.md** | To be drafted (migration plan & safety checklist) |
| **PHASE_2_TEST_REPORT.md** | To be drafted (test plan & results) |

---

*Next Steps*:  
1. Review this relationship map with the team.  
2. Approve or request adjustments.  
3. Proceed to draft **PHASE_2_SSOT_ARCHITECTURE.md** and the remaining deliverables.