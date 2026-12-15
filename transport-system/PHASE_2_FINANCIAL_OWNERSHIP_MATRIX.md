# PHASE_2_FINANCIAL_OWNERSHIP_MATRIX.md

## Overview
This document defines **financial ownership** – i.e., which entity (trip, client, vendor, driver, etc.) owns or is responsible for each monetary amount in the Bihar Transport financial system. It maps every monetary flow to its authoritative owner and explains the accounting rules that govern the flow.

---

## 1. Ownership Definitions

| Owner Type | Meaning | Primary Key(s) |
|------------|---------|---------------|
| **Customer (Client)** | Owes money to Bihar Transport (Bihar Transport is the creditor). | `client_id` (in `Client` model) |
| **Vendor (Vehicle Owner)** | Is owed money by Bihar Transport (Bihar Transport is the debtor). | `owner_id` (in `VehicleOwner` model) |
| **Driver** | Receives money from Bihar Transport (driver is the creditor). | `driver_id` (in `Driver` model) |
| **Transport Owner (Vehicle Owner)** | Receives net payment after commission deduction; owns the vehicle. | `owner_id` (in `VehicleOwner` model) |
| **Bihar Transport (BT)** | Central entity that collects revenue and pays out obligations. | N/A (system‑wide) |
| **Invoice** | Represents a bill that creates a receivable (customer) or payable (vendor). | `invoice_id` |
| **Payment** | Represents an actual cash movement (customer payment, vendor payment, advance, settlement). | `payment_id` (in `trip_payments` or `financial_transactions`) |
| **Advance** | Money advanced to driver/owner; creates a liability for BT. | `advance_id` (in `trip_advances`) |
| **Settlement** | Offsets an advance or payment; settles part of a due amount. | `settlement_id` (in `trip_settlements`) |
| **Commission** | Represents commission earned by BT; a receivable from the vendor. | `commission_id` (in `commission_records`) |
| **Petrol Pump** | Holds fuel‑related payables; pays fuel bills. | `petrol_pump_id` (not a model, but tracked via `PetrolPumpFuelTransaction`) |

---

## 2. Ownership Matrix

| Financial Flow | Originating Entity | Destination (Owner) | Accounting Rule | Example |
|---------------|-------------------|--------------------|----------------|---------|
| **Gross Vehicle Hire** | `VehicleHire.gross_hire` (from `VehicleHire` record) | **Vendor (Vehicle Owner)** | `net_vendor_payable = gross_hire – commission` (enforced by DB constraint) | ₹40,000 hire → commission ₹8,000 → vendor owed ₹32,000 |
| **Commission (percentage)** | `VehicleHire.commission_amount` (calculated from `trip.freight_amount` * rate) | **Bihar Transport** (revenue) | Commission is recorded as a **DEBIT** to BT (money received) and a **CREDIT** to Vendor (reduces what BT owes) | ₹8,000 commission → BT receives ₹8,000, Vendor’s net payable drops by ₹8,000 |
| **Commission (fixed amount)** | Same as above, but `commission_amount` is a fixed rupee value | Same as percentage | Same rule | Fixed ₹5,000 commission → same ownership flow |
| **Customer Payment (Credit)** | `FinancialTransaction` with `transaction_type = CUSTOMER_PAYMENT` (CREDIT) | **Bihar Transport** (receivable) | Increases `customer_fare` (receivable) and reduces `customerDue` | Customer pays ₹20,000 → BT’s `customer_fare` stays ₹50,000, `customerDue` drops to ₹30,000 |
| **Customer Payment (Debit – refund)** | `FinancialTransaction` with `status = REFUNDED` (excluded from aggregation) | **Bihar Transport** (reduces receivable) | Only `CANCELLED` and `REFUNDED` are excluded; other statuses affect receivable. | Refund ₹5,000 → receivable reduces by ₹5,000 |
| **Advance to Driver** | `FinancialTransaction` type `DRIVER_ADVANCE` (DEBIT) | **Driver** (creditor) | Driver is owed money; advance balance = `totalDriverAdvances` in `TripFinancial`. | Driver receives ₹10,000 advance → `totalDriverAdvances` +₹10,000, driver’s `remainingDriverSettlement` = `driverAgreedPay` – advances taken |
| **Advance to Owner** | `FinancialTransaction` type `OWNER_ADVANCE` (DEBIT) | **Vehicle Owner** (creditor) | Owner is owed money; `totalOwnerAdvances` in `TripFinancial`. | Owner receives ₹15,000 advance → `total_owner_advance` +₹15,000, `ownerDue` reduces accordingly |
| **Settlement (Driver)** | `FinancialTransaction` type `DRIVER_SETTLEMENT` (DEBIT) | **Bihar Transport** (pays driver) | Settlement reduces driver’s due amount; recorded as DEBIT from BT. | Driver settlement ₹5,000 → `driverDue` reduces by ₹5,000 |
| **Settlement (Owner)** | `FinancialTransaction` type `OWNER_SETTLEMENT` (DEBIT) | **Bihar Transport** (pays owner) | Reduces owner’s due amount; recorded as DEBIT from BT. | Owner settlement ₹8,000 → `ownerDue` reduces by ₹8,000 |
| **Invoice Generation** | `Booking.final_price` → `Invoice.final_price` (via `TripFinancial` or direct invoice creation) | **Customer** (payer) | Invoice creates a **receivable** for BT; amount = `final_price`. | Invoice ₹45,000 → BT is owed ₹45,000 (receivable) |
| **Invoice Payment (Customer)** | `FinancialTransaction` type `CUSTOMER_PAYMENT` (CREDIT) | **Bihar Transport** (receivable cleared) | Payment reduces `customerDue` and updates invoice status. | Customer pays ₹30,000 → `customerDue` drops accordingly |
| **Invoice Payment (Vendor)** | `FinancialTransaction` type `OWNER_PAYMENT` (DEBIT) | **Bihar Transport** (payable) | Payment reduces `ownerDue`. | Vendor receives ₹20,000 → `ownerDue` drops |
| **Advance Adjustment** | `FinancialTransaction` reversal or new `OWNER_ADVANCE`/`DRIVER_ADVANCE` | Adjusts previously recorded advances; does **not** create new revenue/expense. | Advances are **liabilities** until settled. | Driver advances ₹10k, later ₹5k adjustment → net advance ₹5k still owed |
| **Settlement (Full Payment)** | `FinancialTransaction` type `OWNER_SETTLEMENT` or `DRIVER_SETTLEMENT` (DEBIT) | **Bihar Transport** pays the outstanding amount; the driver/owner’s due becomes zero. | Settlements are final; after settlement the corresponding `ownerDue` or `driverDue` is zero. | Owner settlement ₹30,000 → `ownerDue` becomes 0, vendor paid in full |

---

## 3. Ownership Rules Summary

| Rule | Description |
|------|-------------|
| **Revenue Ownership** | All **gross hire** amounts belong to **Bihar Transport** until commission is deducted. Commission is **revenue** for BT and a **payable** for the vendor. |
| **Commission Ownership** | Commission is **earned** by BT (receivable) and **owed** to the vendor (reduces vendor’s payable). |
| **Customer Receivable** | Customer owes BT; the amount is `freight_amount` – all **customer payments** (CREDIT) recorded in `FinancialTransaction`. |
| **Vendor Payable** | Vendor is owed **net_vendor_payable** (gross hire – commission). Payments made by BT (owner‑payment, settlement) reduce this amount. |
| **Advance Ownership** | Advances are **liabilities** for BT until the driver or owner is paid (settlement). Until settlement, the advance remains an outstanding liability. |
| **Settlement Ownership** | A settlement is a **payment** from BT to the driver or owner; it reduces the respective due amount but does not create new revenue/expense. |
| **Invoice Ownership** | An invoice creates a **receivable** for BT (customer) or a **payable** for the vendor, depending on who is the payer. The invoice amount is the authoritative figure; payments allocate against it. |
| **Duplicate Prevention** | No two invoices may be generated for the same `trip_id` with the same `document_kind = 'INTERNAL_CUSTOMER_INVOICE'` (unique index). Payments must include an `idempotency_key` to avoid duplicate `FinancialTransaction` rows. |
| **Audit Trail** | Every `FinancialTransaction` write must be logged via `AuditLog` (user, action, amount, parties, timestamp). Reversals are separate rows that reference the original transaction via `reversal_of_transaction_id`. |

---

## 4. Ownership Diagram (textual)

```
Bihar Transport (BT)
│
├─ Revenue (Commission) ──► Commission Record (Receivable) ──► Vendor Payable (reduced)
│
├─ Customer Payments (Credit) ──► FinancialTransaction (CREDIT) ──► Receivable (Customer)
│
├─ Vehicle Hire (Gross) ──► VehicleHire (gross_hire) ──► TripFinancial (gross_hire) ──► Commission (commission_amount) ──► Vendor Payable (net)
│
├─ Advances (Driver) ──► FinancialTransaction (DRIVER_ADVANCE) ──► Driver Due (driverDue) ──► Settlement (settlement)
│
├─ Advances (Owner) ──► FinancialTransaction (OWNER_ADVANCE) ──► Owner Due (ownerDue) ──► Settlement (settlement)
│
├─ Settlements (Driver/Owner) ──► FinancialTransaction (OWNER_SETTLEMENT / DRIVER_SETTLEMENT) ──► Reduces respective Due
│
└─ Invoices ──► Invoice (final_price) ──► FinancialTransaction (allocation) ──► Customer Payable / Vendor Payable
```

---

## 5. Ownership Validation Checklist (to be used in Phase 2 testing)

| Validation | Expected Result | How to Verify |
|----------|----------------|---------------|
| **Gross Hire = Commission + Net Vendor Payable** | `gross_hire = commission + net_vendor_payable` for every `VehicleHire` row | Query `VehicleHire` and sum `commission_amount` + `net_vendor_payable`; compare to `gross_hire`. |
| **Commission = Commission Rate × Gross Hire** | `commission_amount = gross_hire × commission_rate` (if percentage) or `commission_amount = fixed_amount` | Verify commission calculation in `CommissionCalculator` and compare to stored `commission_amount`. |
| **Customer Receivable = Freight – Customer Payments** | `customerDue = freight – totalCustomerPayments` | Run `CanonicalFinancialService.calculateTripFinancials(tripId)`; verify `customerDue` matches sum of all `CUSTOMER_PAYMENT`/`CLIENT_PAYMENT` amounts. |
| **Vendor Payable = Gross Hire – Commission – Vendor Payments** | `ownerDue = ownerShare – totalOwnerPaid` | Verify `ownerDue` from `TripFinancial` equals `ownerShare` – sum of all `OWNER_PAYMENT`/`OWNER_SETTLEMENT` transactions for that owner. |
| **Advance Balance = Total Advances – Adjustments – Refunds** | `remainingAdvance = totalAdvances – adjustments – refunds` | Compute from `TripFinancial.totalDriverAdvances` + `totalOwnerAdvances`; compare to sum of all `DRIVER_ADVANCE`, `OWNER_ADVANCE`, and reversal transactions. |
| **Settlement Reduces Due Exactly** | After a settlement, the corresponding `Due` (driver or owner) becomes zero or reduced accordingly | After inserting a settlement transaction, re‑run `calculateTripFinancials` and verify the due amount matches the expected reduction. |
| **Invoice‑Payment Reconciliation** | `invoice_total = sum of all payment amounts allocated to that invoice` | For each invoice, sum `FinancialTransaction.amount` where `invoice_id` matches; compare to `invoice.final_price`. |
| **Duplicate Prevention** | No two invoices for same trip & `document_kind = 'INTERNAL_CUSTOMER_INVOICE'`; no two payments with same `idempotency_key` | Run uniqueness checks on the relevant indexes; attempt duplicate inserts and verify they fail. |
| **Audit Log Completeness** | Every financial write (insert/update/delete) has a corresponding `AuditLog` entry | Sample random transaction IDs; verify an `AuditLog` row exists with matching `entity_id` and `action`. |

---

## 6. Ownership Matrix (compact view)

| Entity | Owns | Receives | Pays | Notes |
|--------|------|----------|------|-------|
| **Bihar Transport** | – | Commission, Customer Payments, Settlement Payments | Vehicle Hire (gross), Driver Advances, Owner Advances, Fuel Payments | Central ledger; all debits/credits flow through `FinancialTransaction`. |
| **Customer / Client** | – | – | Pays via invoices & direct payments | Receivable = `customerDue`; payment reduces it. |
| **Vehicle Owner (Vendor)** | – | Receives net vendor payable (gross – commission) | Pays via vendor payments, settlements | Net payable = `gross_hire – commission`; payments reduce it. |
| **Driver** | – | Receives agreed pay, advances, settlements | Pays fuel, advances, receives settlement | `driverDue` = `driverAgreedPay` – advances – settlements. |
| **Vehicle Owner (Owner)** | – | Receives net vendor payable after commission | Pays via owner payments, settlements | `ownerDue` = `ownerShare` – `ownerPaid` – `ownerSettlements`. |
| **Invoice** | – | – | – | Generates a **receivable** for BT (customer) or **payable** (vendor) based on payer. |
| **Payment** | – | – | – | Records actual movement; links to invoice (`invoice_id`) or trip (`trip_id`). |
| **Advance** | – | – | – | Creates a liability for BT until settled. |
| **Settlement** | – | – | – | Offsets advances or payments; reduces due amounts. |

---

## 7. Validation & Reporting

- **Ownership Report** – generate a CSV/JSON report that lists every `transaction_id` with its `owner_type`, `owner_id`, `amount`, and `direction`. This report is the single source for auditors.
- **Reconciliation Dashboard** – a new admin page that shows side‑by‑side totals:
  - **Revenue**: Commission + Customer Payments + Settlements
  - **Expenses**: Advances, Advances Adjustments, Fuel, Settlements, etc.
  - **Net Position** = Revenue – Expenses (must be zero after all settlements).
- **Audit Trail** – all ownership changes must be traceable via `AuditLog`; any ownership dispute must reference a specific `transaction_id`.

---

*Prepared by:* Senior ERP Architect – Bihar Transport Financial Systems  
*Date:* 2026‑11‑09  

--- 

*Next step:* create the **PHASE_2_RECONCILIATION_REPORT.md** to document validation results after the SSOT implementation.