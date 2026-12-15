# CREATE ORDER WORKFLOW — IMPLEMENTATION PLAN

## Executive Summary

**Current State:**
- Route `/admin/orders/create` redirects to `/admin/enquiries/create` (AdminEnquiryCreate.jsx)
- Button says "Save Enquiry" but actually creates a direct booking via `POST /api/admin/orders`
- The form lacks detailed commercial breakdown (loading/unloading/toll charges, advance/balance)
- Vehicle Hire record is NOT automatically created — only a Trip is provisioned

**Required State:**
- "Create Order" button on `/admin/orders/create` page
- Form creates a REAL CONFIRMED BOOKING with full commercial breakdown
- Mandatory "Final Transport Quote" section
- Automatic Vehicle Hire record creation (linked to booking)
- Order appears in BOTH Admin Bookings AND Vehicle Hiring sections

---

## PHASE 1: DATABASE & BACKEND FOUNDATION (Week 1)

### 1.1 Prisma Schema Analysis — NO CHANGES NEEDED

The existing schema already supports the required relationships:

```prisma
// VehicleHire model (line 1173)
model VehicleHire {
  hire_id           Int    @id @default(autoincrement())
  trip_id           Int    @unique        // 1:1 with Trip
  booking_id        Int?                   // Links to Booking
  vehicle_id        Int
  vendor_id         Int
  driver_id         Int
  billing_to        VehicleHireBillingTo
  business_model    VehicleHireBusinessModel
  rate_basis        VehicleHireRateBasis
  rate_value        Decimal  @db.Decimal(14,2)
  rate_quantity     Decimal? @db.Decimal(14,3)
  rate_unit         String?
  gross_hire        Decimal  @db.Decimal(14,2)
  commission_type   String
  commission_rate   Decimal  @db.Decimal(12,4)
  commission_amount Decimal  @db.Decimal(14,2)
  net_vendor_payable Decimal @db.Decimal(14,2)
  // ... relations
  booking Booking? @relation(fields: [booking_id], references: [booking_id])
  trip    Trip     @relation(fields: [trip_id], references: [trip_id], onDelete: Cascade)
  // ...
}
```

**Key Finding:** VehicleHire has optional `booking_id` and required `trip_id`. The Trip is already provisioned when booking is created. We just need to create the VehicleHire record in the same transaction.

### 1.2 Backend API Enhancement

**Target Endpoint:** `POST /api/admin/orders` (already exists, calls `createDirectOrder`)

**Current `createDirectOrder` in `adminBookingController.js` (lines 320-544):**
- Creates booking via `bookingService.createBooking()`
- Provisions trip via `tripProvisioningService.ensureTripForBooking()`
- Returns booking + trip info

**Required Enhancements:**
1. Accept full commercial breakdown payload
2. Create VehicleHire record in same transaction
3. Return booking + vehicleHire in response

### 1.3 New Service Method: `BookingService.createAdminOrder()`

Create a new method that wraps everything in one transaction:

```javascript
// In BookingService.js
async createAdminOrder(input, adminContext) {
  return await prisma.$transaction(async (tx) => {
    // 1. Resolve/create customer user
    const customerUserId = await this._resolveOrCreateCustomer(input, tx);
    
    // 2. Build commercial terms (reuse ManualOrderService._buildCommercialTerms)
    const commercialTerms = this._buildCommercialTerms(input);
    
    // 3. Create booking with ALL commercial fields
    const booking = await this.bookingRepo.create({...}, tx);
    const canonicalNumber = buildBookingNumber(booking.booking_id, new Date());
    await this.bookingRepo.update(booking.booking_id, { booking_number: canonicalNumber, booking_reference: canonicalNumber }, tx);
    
    // 4. Create delivery record
    await tx.delivery.create({ booking_id: booking.booking_id, ... });
    
    // 5. Provision trip (reuse TripProvisioningService)
    const trip = await this.tripProvisioningService.ensureTripForBooking(booking.booking_id, { tx });
    
    // 6. Create VehicleHire record (NEW)
    const vehicleHire = await this._createVehicleHire(booking, trip, input, tx);
    
    // 7. Create TripFinancial record
    await this.tripFinancialRepo.create({ booking_id: booking.booking_id, trip_id: trip.trip_id, ... }, tx);
    
    // 8. Timeline + audit events
    await this._recordCreationEvents(booking, trip, vehicleHire, adminContext, tx);
    
    return { booking, trip, vehicleHire };
  });
}
```

### 1.4 VehicleHire Creation Logic

```javascript
// In BookingService or new VehicleHireService method
async _createVehicleHire(booking, trip, input, tx) {
  // Calculate commercial terms for hire
  const hireTerms = this._calculateHireTerms(input);
  
  return await tx.vehicleHire.create({
    data: {
      trip_id: trip.trip_id,
      booking_id: booking.booking_id,
      vehicle_id: input.vehicle_id || null,        // Optional at creation
      vendor_id: input.vendor_id || null,          // Optional at creation
      driver_id: input.driver_id || null,          // Optional at creation
      billing_to: hireTerms.billingTo || 'CONSIGNOR',
      business_model: hireTerms.businessModel || 'COMMISSION',
      rate_basis: hireTerms.rateBasis || 'FIXED',
      rate_value: hireTerms.rateValue,
      rate_quantity: hireTerms.rateQuantity || null,
      rate_unit: hireTerms.rateUnit || null,
      gross_hire: hireTerms.grossHire,
      commission_type: hireTerms.commissionType || 'percentage',
      commission_rate: hireTerms.commissionRate || 5,
      commission_amount: hireTerms.commissionAmount,
      net_vendor_payable: hireTerms.netVendorPayable,
      remarks: input.hireRemarks || null,
      status: 'ACTIVE',
      created_by: adminContext.adminId,
    }
  });
}
```

---

## PHASE 2: FRONTEND — CREATE ORDER PAGE REBUILD (Week 2)

### 2.1 New Page: `/admin/orders/create`

**File:** `transport-system/frontend/src/pages/AdminCreateOrder.jsx` (REPLACE the redirect stub)

**Structure:**
```jsx
// AdminCreateOrder.jsx
import { useState, useCallback, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { adminEnquiryAPI } from '../services/enquiryAPI';
import AdminShell from '../components/admin-premium/layout/AdminShell';
import { DEFAULT_NAV_ITEMS } from '../components/admin-premium/layout/AdminSidebar';
// ... UI components

const VEHICLE_CATEGORIES = [...];
const VEHICLE_TYPES = [...];
const GOODS_CATEGORIES = [...];

export default function AdminCreateOrder() {
  // Form state with all 5 sections
  // Validation
  // Submit handler calling adminEnquiryAPI.createDirectOrder()
  // Success → navigate to /admin/bookings/:bookingNumber
}
```

### 2.2 Form Sections Implementation

#### Section 01: Customer Information
```jsx
// Customer/Party Name (required)
// Contact Person
// Mobile Number (required, 10-digit validation)
// Email
// Customer Lookup button (search existing customers)
// Enquiry Source → renamed to "Booking Source" (PHONE, WHATSAPP, WALK_IN, REFERRAL, OTHER)
// Assigned Staff (required)
```

#### Section 02: Route Information
```jsx
// Pickup Location (required)
// Pickup Full Address (required)
// Drop Location (required)
// Drop Full Address (required)
// Google Maps integration (reuse existing)
// Distance in KM (auto-calculated or manual)
// Route Information (text area)
// Scheduled Pickup Date (required, date picker, min today)
// Scheduled Delivery Date (optional, min pickup date)
```

#### Section 03: Vehicle Information
```jsx
// Vehicle Category (dropdown)
// Vehicle Type (dropdown based on category)
// Required Vehicle (dropdown of available vehicles)
// Vehicle Assignment (optional, link to Vehicle Hiring)
// Goods Type
// Goods Description (required)
// Weight / Quantity (required with units)
```

#### Section 04: FINAL TRANSPORT QUOTE (MANDATORY)
```jsx
// Base Transport Price (required)
// Rate per KM (if applicable)
// Additional Charges (array of charge items with name, rate, qty, total)
// Loading Charges
// Unloading Charges
// Toll Charges
// Other Charges
// Discount
// 
// CALCULATED (read-only):
// Final Quoted Price = Base + Additional - Discount
// Advance Payment
// Remaining Balance = Final Quote - Advance
// Payment Terms (textarea)
// Pricing Remarks
```

#### Section 05: Booking Confirmation (Summary)
```jsx
// Display all entered data in a clean summary
// Primary CTA: "CREATE ORDER"
// Secondary CTA: "CANCEL"
```

### 2.3 Commercial Calculation Utilities

**File:** `transport-system/frontend/src/utils/createOrderCalculations.js`

```javascript
export function calculateFinalQuote({ basePrice, additionalCharges, discount }) {
  const additionalTotal = additionalCharges.reduce((sum, c) => sum + (c.total || 0), 0);
  return Math.round((basePrice + additionalTotal - (discount || 0)) * 100) / 100;
}

export function calculateRemainingBalance(finalQuote, advancePayment) {
  return Math.round((finalQuote - (advancePayment || 0)) * 100) / 100;
}

export function validateFinalQuote(finalQuote) {
  return finalQuote && Number(finalQuote) > 0;
}
```

---

## PHASE 3: INTEGRATION — BOOKINGS & VEHICLE HIRING (Week 2-3)

### 3.1 Admin Bookings Section (`/admin/bookings`)

**Current:** Already works — uses `AdminOrders.jsx` which calls `GET /api/admin/bookings`

**Required:** New order must appear immediately after creation
- The `createDirectOrder` already creates booking with `status: 'confirmed'` and `quote_status: 'ACCEPTED'`
- Booking list already filters by these fields
- **No changes needed** — just verify the booking appears

### 3.2 Vehicle Hiring Section (`/admin/vehicle-hiring`)

**Current:** Uses `vehicleHireRoutes.js` → `GET /api/vehicle-hire/trips` → `VehicleHireWorkflowService.listTrips()`

**Issue:** Vehicle Hire page shows TRIPS, not VehicleHire records directly. A trip without a VehicleHire record shows as "Waiting for Vehicle".

**Solution:** The VehicleHire record must be created during order creation so the trip shows as "VEHICLE HIRED" or at least has the hire record.

**Verification:** After order creation:
1. Check trip appears in Vehicle Hiring list (it will, since trip is provisioned)
2. Check VehicleHire record exists for that trip (NEW — must be created)

### 3.3 Linking in Booking Detail Page

**File:** `AdminOrderMaster.jsx` (`/admin/bookings/:bookingNumber`)

**Current:** Has "Vehicle Hire" button that calls `/api/vehicle-hire/provision` if no trip exists

**Required:** 
- If VehicleHire exists, show hire details in the page
- Link to Vehicle Hiring page with trip context
- Display hire status, gross hire, net payable

---

## PHASE 4: FINANCIAL & DASHBOARD (Week 3)

### 4.1 Dashboard Counters

**File:** `AdminOrders.jsx` — KPI cards use `lifecycleCounts` and `summaryCounts`

**Current Counters:**
- Total Orders
- Active Trips
- Vehicle Pending
- In Transit
- Delivered
- POD Pending
- Completed
- Outstanding Amount

**Required:** 
- New order increments "Total Orders"
- Since trip is provisioned, "Vehicle Pending" should increment (trip status = PENDING)
- **No code changes** — counts are derived from API

### 4.2 Financial Accuracy

**Booking Fields to Populate:**
- `final_price` = Final Quoted Price
- `freight_charge` = Base Transport Price
- `loading_charges` = Loading Charges
- `unloading_charges` = Unloading Charges
- `toll_charges` = Toll Charges
- `other_charges` = Other Charges
- `discount` = Discount
- `grand_total` = Final Quoted Price

**TripFinancial Fields:**
- `customer_fare` = Final Quoted Price
- `status` = 'DRAFT'

**VehicleHire Fields:**
- `gross_hire` = calculated from rate basis
- `commission_amount` = calculated
- `net_vendor_payable` = calculated

---

## PHASE 5: API & ERROR HANDLING (Week 3)

### 5.1 Frontend API Call

**File:** `transport-system/frontend/src/services/enquiryAPI.js` (already has)

```javascript
createDirectOrder: (payload) => api.post('/admin/orders', payload),
```

**Enhanced Payload Structure:**
```javascript
const payload = {
  // Customer
  customer_name, contact_person, customer_mobile, customer_email,
  enquiry_source, // renamed to booking_source
  assigned_staff_name,
  
  // Route
  pickup_location, pickup_address, pickup_city,
  drop_location, drop_address, drop_city,
  distance_km, trip_type,
  
  // Goods
  goods_description, goods_type, quantity, quantity_unit,
  weight, weight_unit, goods_category,
  
  // Vehicle
  vehicle_type_required, vehicle_id, // optional
  
  // Schedule
  pickup_date, pickup_time, expected_delivery_date,
  
  // FINAL QUOTE (MANDATORY)
  final_quoted_price, // required
  base_transport_price,
  rate_per_km,
  additional_charges: [], // array of {name, rate, qty, total}
  loading_charges, unloading_charges, toll_charges, other_charges,
  discount,
  advance_payment,
  payment_terms,
  pricing_remarks,
  
  // Vehicle Hire Terms (optional at creation)
  vehicle_id, vendor_id, driver_id,
  hire_billing_to, hire_business_model, hire_rate_basis,
  hire_rate_value, hire_commission_type, hire_commission_rate,
  
  // Idempotency
  idempotency_key: `admin_order_${Date.now()}_${Math.random().toString(36).slice(2, 12)}`,
};
```

### 5.2 Backend Response

```json
{
  "success": true,
  "message": "Order created successfully",
  "data": {
    "booking": {
      "id": 123,
      "bookingReference": "BTB-2026-00123",
      "bookingNumber": "BTB-2026-00123",
      "finalQuote": 25000,
      "status": "CONFIRMED",
      "quote_status": "ACCEPTED"
    },
    "vehicleHire": {
      "id": 456,
      "bookingId": 123,
      "tripId": 789,
      "status": "ACTIVE",
      "grossHire": 25000,
      "netVendorPayable": 23750
    },
    "trip": {
      "tripId": 789,
      "tripNumber": "BTBT-2026-00789",
      "status": "PENDING"
    }
  }
}
```

### 5.3 Error Handling

- Validation errors → 400 with field details
- Duplicate idempotency key → 200 with existing order
- Transaction failure → 500, full rollback
- Missing final quote → 400 "Final quoted price is required"

---

## PHASE 6: TESTING REQUIREMENTS (Week 4)

### Test Matrix

| Test | Description | Expected |
|------|-------------|----------|
| **T1** | Normal order with all fields | Booking + Trip + VehicleHire created |
| **T2** | Existing customer (mobile match) | Reuses customer, no duplicate |
| **T3** | Missing final quote | 400 error, no DB records |
| **T4** | Duplicate submission (same idempotency key) | Returns existing order, no duplicate |
| **T5** | Order appears in Admin Bookings | Visible with correct status |
| **T6** | Order appears in Vehicle Hiring | Trip visible with hire record |
| **T7** | Financial accuracy | All amounts match form input |
| **T8** | No vehicle/driver assigned | Hire record created, status = ACTIVE, vehicle_id = null |
| **T9** | Regression: Enquiry workflow still works | Existing enquiries unaffected |
| **T10** | Regression: Manual order still works | `/api/admin/orders/manual` unaffected |

---

## FILES TO MODIFY / CREATE

### New Files
1. `transport-system/frontend/src/pages/AdminCreateOrder.jsx` — **Complete rebuild**
2. `transport-system/frontend/src/utils/createOrderCalculations.js` — Commercial calculations
3. `transport-system/backend/services/VehicleHireService.js` — Add `createVehicleHireForBooking()` method (or enhance existing)

### Modified Files
1. `transport-system/backend/controllers/adminBookingController.js` — Enhance `createDirectOrder` to create VehicleHire
2. `transport-system/backend/services/BookingService.js` — Add `createAdminOrder()` method
3. `transport-system/frontend/src/services/enquiryAPI.js` — Ensure `createDirectOrder` handles new payload
4. `transport-system/frontend/src/pages/AdminCreateOrder.jsx` — **Replace redirect with full form**
5. `transport-system/frontend/src/pages/AdminOrderMaster.jsx` — Show VehicleHire details if exists
6. `transport-system/frontend/src/components/admin-premium/orders/orderUi.js` — Add VehicleHire display components

---

## DATABASE MIGRATION

**None required** — all tables and relationships exist.

---

## PRODUCTION DEPLOYMENT CHECKLIST

- [ ] Run new automated tests against staging
- [ ] Verify idempotency with concurrent submissions
- [ ] Confirm VehicleHire record created for every order
- [ ] Verify booking appears in both Admin Bookings and Vehicle Hiring
- [ ] Check financial dashboard totals match
- [ ] Verify existing enquiry/workflow still works
- [ ] Load test `/api/admin/orders` endpoint
- [ ] Deploy migration (none) + code

---

## RISK MITIGATION

| Risk | Mitigation |
|------|------------|
| Duplicate bookings on retry | Idempotency key enforced by unique index |
| Partial creation on failure | Single Prisma transaction wraps all writes |
| VehicleHire without vehicle | VehicleHire allows nullable vehicle_id/vendor_id/driver_id |
| Breaking existing enquiry flow | New endpoint `/api/admin/orders` separate from enquiry APIs |
| Financial mismatch | Backend recomputes all totals; frontend values not trusted |

---

## ESTIMATED EFFORT

| Phase | Duration | Complexity |
|-------|----------|------------|
| Phase 1: Backend Foundation | 3 days | High |
| Phase 2: Frontend Rebuild | 4 days | High |
| Phase 3: Integration | 2 days | Medium |
| Phase 4: Financial/Dashboard | 1 day | Low |
| Phase 5: API/Error Handling | 1 day | Medium |
| Phase 6: Testing | 2 days | High |
| **Total** | **~13 days** | |

---

## SUCCESS CRITERIA (Definition of Done)

1. ✅ "Create Order" button on `/admin/orders/create` opens new form
2. ✅ Form has 5 sections with all required fields
3. ✅ "Final Transport Quote" section is mandatory
4. ✅ Clicking "CREATE ORDER" creates booking + trip + vehicleHire in ONE transaction
5. ✅ No enquiry record created
6. ✅ Order visible in `/admin/bookings` with correct data
7. ✅ Linked Vehicle Hire record visible in `/admin/vehicle-hiring`
8. ✅ Financial totals accurate (final quote, advance, balance)
9. ✅ All integration tests pass
10. ✅ No regression in existing workflows