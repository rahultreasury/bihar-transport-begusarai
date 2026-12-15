# BIHAR TRANSPORT — FROZEN TEST DATA RECONCILIATION

**Source:** `PRODUCTION_CLEANUP_APPROVAL.csv` (122 records reviewed)  
**Date:** 2026-11-05  
**Status:** READ-ONLY — No deletions performed

---

## DISTINCT RECORD COUNTS BY TABLE

| Table | Total Candidates | DELETE Approved | KEEP (Frozen) | Frozen % |
|-------|------------------|-----------------|---------------|----------|
| `enquiries` | 30 | 18 | **12** | 40% |
| `drivers` | 31 | 1 | **30** | 97% |
| `transport_vehicles` | 36 | 8 | **28** | 78% |
| `vehicle_owners` | 24 | 1 | **23** | 96% |
| **TOTAL** | **121** | **28** | **93** | **77%** |

---

## UNIQUE FROZEN RECORD IDs BY TABLE

### `enquiries` — 12 Frozen Records
| ID | Name | Mobile (masked) | Classification | Keep Reason |
|----|------|-----------------|----------------|-------------|
| 8 | A test | 8877****859 | CONFIRMED_TEST | 1,138 enquiry_events cascade |
| 44 | Aasan OPD | 9798****3741 | CONFIRMED_TEST | 9 enquiry_events (QUOTATION_SAVED) |
| 45 | Aasan OPD | 9798****3741 | CONFIRMED_TEST | 9 enquiry_events |
| 46 | Aasan OPD | 9798****3741 | CONFIRMED_TEST | 9 enquiry_events |
| 47 | Aasan OPD | 9798****3741 | CONFIRMED_TEST | 9 enquiry_events |
| 48 | Phase B Test Party | 9798****3741 | CONFIRMED_TEST | 9 enquiry_events |
| 49 | Aasan OPD | 9798****3741 | CONFIRMED_TEST | 9 enquiry_events |
| 50 | Phase B Test Party | 9798****3741 | CONFIRMED_TEST | 9 enquiry_events |
| 51 | Aasan OPD | 9798****3741 | CONFIRMED_TEST | 9 enquiry_events |
| 52 | Aasan OPD | 9798****3741 | CONFIRMED_TEST | 9 enquiry_events |
| 53 | Phase B Test Party | 9798****3741 | CONFIRMED_TEST | 9 enquiry_events |
| 54 | Aasan OPD | 9798****3741 | CONFIRMED_TEST | 9 enquiry_events |

### `drivers` — 30 Frozen Records
| ID | Name | Mobile (masked) | Classification | Keep Reason |
|----|------|-----------------|----------------|-------------|
| 10 | Test No License | 9876****4215 | CONFIRMED_TEST | 11 driver_timeline (protected audit) |
| 30 | Reservation Test Driver 7 | 9179****9968 | CONFIRMED_TEST | Trip 18 (RESTRICT) |
| 31 | Reservation Test Driver 13 | 9179****514 | CONFIRMED_TEST | Trip 31 (RESTRICT) |
| 35 | REV Drv 16678-mw0s6jgg | 7777****7777 | CONFIRMED_TEST | Trip 18 + booking 45 (RESTRICT) |
| 36 | Reservation Test Driver 26 | 9179****427 | CONFIRMED_TEST | Trip 31 (RESTRICT) |
| 38 | Reservation Test Driver 44 | 9179****424 | CONFIRMED_TEST | Trip 38 (RESTRICT) |
| 41 | Reservation Test Driver 57 | 9179****558 | CONFIRMED_TEST | Trip 42 (RESTRICT) |
| 51 | P4 Driver 101-16886-1-mw0s73h7 | 7516****101 | CONFIRMED_TEST | Trip 31 (RESTRICT) |
| 56 | P4 Driver 102-16886-3-mw0s7iwy | 7516****102 | CONFIRMED_TEST | Trip 38 (RESTRICT) |
| 60 | P7 Driver INV1 | 8510****17n8 | CONFIRMED_TEST | Trip 42 + booking 53 (RESTRICT) |
| 61 | P7 Driver INV2 | 8510****57pz | CONFIRMED_TEST | Trip 44 + booking 54 (RESTRICT) |
| 64 | P7 Driver PAY1 | 8510****9rir- | CONFIRMED_TEST | Trip 46 (PROTECTED financials) |
| 65 | P4 Driver 103-16886-5-mw0s7tts | 7516****103 | CONFIRMED_TEST | Trip 47 (RESTRICT) |
| 68 | P7 Driver PAY2 | 8510****43wmk- | CONFIRMED_TEST | Trip 50 (PROTECTED financials) |
| 69 | P4 Driver 104-16886-7-mw0s7y42 | 7516****104 | CONFIRMED_TEST | Trip 51 (RESTRICT) |
| 70 | P7 Driver PAY3 | 8510****47ywh- | CONFIRMED_TEST | Trip 52 (RESTRICT) |
| 72 | P4 Driver 105-16886-9-mw0s80ry | 7516****105 | CONFIRMED_TEST | Trip 54 (RESTRICT) |
| 73 | P7 Driver IDEM1 | 8510****58124- | CONFIRMED_TEST | Trip 55 (PROTECTED financials) |
| 74 | P4 Driver 106-16886-11-mw0s82bs | 7516****106 | CONFIRMED_TEST | Trip 56 (RESTRICT) |
| 76 | P7 Driver IDEM2 | 8510****625k9- | CONFIRMED_TEST | Trip 58 (PROTECTED financials) |
| 78 | P7 Driver IDEM3 | 8510****666w1- | CONFIRMED_TEST | Trip 60 (PROTECTED financials) |
| 81 | P4 Driver 107-16886-13-mw0s88yz | 7516****107 | CONFIRMED_TEST | Trip 63 (RESTRICT) |
| 82 | P7 Driver SEP1 | 8510****639xx- | CONFIRMED_TEST | Trip 65 (RESTRICT) |
| 83 | P7 Driver SEP2 | 8510****67bny- | CONFIRMED_TEST | Trip 66 (PROTECTED financials) |
| 84 | P7 Driver SEP3 | 8510****71e6l- | CONFIRMED_TEST | Trip 67 (PROTECTED financials) |
| 86 | P7 Driver SEP4 | 8510****75gtw- | CONFIRMED_TEST | Trip 69 (PROTECTED financials) |
| 87 | P4 Driver 108-16886-15-mw0s8j32 | 7516****108 | CONFIRMED_TEST | Trip 71 (RESTRICT) |
| 88 | P7 Driver TS1 | 8510****72ixe- | CONFIRMED_TEST | Trip 70 (PROTECTED financials) |
| 89 | P7 Driver 073394 | 8407****3394 | CONFIRMED_TEST | Trip 72 (PROTECTED financials) + booking 57 |
| 91 | P4 Driver 109-16886-17-mw0s8r6r | 7516****109 | CONFIRMED_TEST | Trip 74 (RESTRICT) |

### `transport_vehicles` — 28 Frozen Records
| ID | Vehicle Number | Name | Owner ID | Keep Reason |
|----|----------------|------|----------|-------------|
| 30 | REV16678-mw0s6jgg | — | 24 | Trip 18 + booking 45 (RESTRICT) |
| 31 | T-RES-V-179371598026920 | Reservation Test Vehicle 20 | NULL | Trip 31 (RESTRICT) |
| 35 | T-RES-V-179371598351337 | Reservation Test Vehicle 37 | NULL | Trip 38 (RESTRICT) |
| 38 | T-RES-V-179371598677452 | Reservation Test Vehicle 52 | NULL | Trip 46 (PROTECTED financials) |
| 41 | T-RES-V-179371599042464 | Reservation Test Vehicle 64 | NULL | Trip 42 (RESTRICT) |
| 42 | T-RES-V-179371599120167 | Reservation Test Vehicle 67 | NULL | Trip 44 (RESTRICT) |
| 51 | P4101-16886-2-mw0s73 | — | 38 | Trip 31 (RESTRICT) |
| 56 | P4102-16886-4-mw0s7j | — | 43 | Trip 38 (RESTRICT) |
| 59 | P710327njs-4 | — | 46 | Trip 42 + booking 53 (RESTRICT) |
| 60 | P710367q47-8 | — | 47 | Trip 44 + booking 54 (RESTRICT) |
| 63 | P71040rm0-12 | — | 50 | Trip 46 (PROTECTED financials) |
| 64 | P4103-16886-6-mw0s7t | — | 51 | Trip 47 (RESTRICT) |
| 66 | P71044wqf-16 | — | 54 | Trip 50 (PROTECTED financials) |
| 68 | P4104-16886-8-mw0s7y | — | 55 | Trip 51 (RESTRICT) |
| 69 | P71048z40-20 | — | 56 | Trip 52 (RESTRICT) |
| 71 | P4105-16886-10-mw0s8 | — | 58 | Trip 54 (RESTRICT) |
| 72 | P710591dn-24 | — | 59 | Trip 55 (PROTECTED financials) |
| 73 | P4106-16886-12-mw0s8 | — | 60 | Trip 56 (RESTRICT) |
| 75 | P710635ob-28 | — | 63 | Trip 58 (PROTECTED financials) |
| 77 | P710676zx-32 | — | 64 | Trip 60 (PROTECTED financials) |
| 80 | P4107-16886-14-mw0s8 | — | 67 | Trip 63 (RESTRICT) |
| 81 | P71064a23-36 | — | 68 | Trip 65 (RESTRICT) |
| 82 | P71068bs3-40 | — | 69 | Trip 66 (PROTECTED financials) |
| 83 | P71072eb9-44 | — | 70 | Trip 67 (PROTECTED financials) |
| 85 | P71076gzi-48 | — | 72 | Trip 69 (PROTECTED financials) |
| 86 | P71073j2d-52 | — | 73 | Trip 70 (PROTECTED financials) |
| 87 | P4108-16886-16-mw0s8 | — | 74 | Trip 71 (RESTRICT) |
| 89 | P4109-16886-18-mw0s8 | — | 76 | Trip 72 (PROTECTED financials) |

### `vehicle_owners` — 23 Frozen Records
| ID | Name | Mobile (masked) | Keep Reason |
|----|------|-----------------|-------------|
| 24 | REV Owner 16678-mw0s6jgg | 9999****9999 | 23 vehicles reference; vehicles have trips |
| 38 | P4 101-16886-1-mw0s73h7 | 9716****6010 | Vehicles reference; soft-delete supported |
| 43 | P4 102-16886-3-mw0s7iwy | 9716****6010 | Vehicles reference |
| 46 | P7 Owner INV1 | 9710****297n8i | Vehicles reference |
| 47 | P7 Owner INV2 | 9710****337pzz | Vehicles reference |
| 50 | P7 Owner PAY1 | 9710****377rir | Vehicle 63 has trip 46 with financials |
| 51 | P4 103-16886-5-mw0s7tts | 9716****6010 | Vehicles reference |
| 54 | P7 Owner PAY2 | 9710****41wmk- | Vehicle 66 has trip 50 with financials |
| 55 | P4 104-16886-7-mw0s7y42 | 9716****6010 | Vehicles reference |
| 56 | P7 Owner PAY3 | 9710****45ywh- | Vehicles reference |
| 58 | P4 105-16886-9-mw0s80ry | 9716****6010 | Vehicles reference |
| 59 | P7 Owner IDEM1 | 9710****56123- | Vehicle 72 has trip 55 with financials |
| 60 | P4 106-16886-11-mw0s82bs | 9716****6010 | Vehicles reference |
| 63 | P7 Owner IDEM2 | 9710****605k9- | Vehicle 75 has trip 58 with financials |
| 64 | P7 Owner IDEM3 | 9710****646w1- | Vehicle 77 has trip 60 with financials |
| 67 | P4 107-16886-13-mw0s88yz | 9716****6010 | Vehicles reference |
| 68 | P7 Owner SEP1 | 9710****619xx- | Vehicles reference |
| 69 | P7 Owner SEP2 | 9710****65bny- | Vehicles reference |
| 70 | P7 Owner SEP3 | 9710****69e6l- | Vehicles reference |
| 72 | P7 Owner SEP4 | 9710****73gtw- | Vehicle 85 has trip 69 with financials |
| 73 | P7 Owner TS1 | 9710****70ixe- | Vehicle 86 has trip 70 with financials |
| 74 | P4 108-16886-15-mw0s8j32 | 9716****6010 | Vehicles reference |
| 76 | P4 109-16886-17-mw0s8r6r | 9716****6010 | Vehicle 89 has trip 72 with financials |

---

## CROSS-TABLE RELATIONSHIPS (Frozen Records Only)

### Driver ↔ Trip Links (RESTRICT)
- 30 frozen drivers linked to trips via `trips.driver_id`
- 9 drivers (IDs 64, 68, 73, 76, 78, 83, 84, 86, 88, 89) have trips WITH financial records (PROTECTED)
- 19 drivers have trips WITHOUT financial records
- 1 driver (ID 10) has NO trips but 11 driver_timeline records

### Vehicle ↔ Trip Links (RESTRICT)
- 28 frozen vehicles linked to trips via `trips.vehicle_id`
- 12 vehicles (IDs 38, 63, 66, 72, 75, 77, 82, 83, 85, 86, 89) have trips WITH financial records (PROTECTED)
- 16 vehicles have trips WITHOUT financial records
- 8 vehicles have NO trips (DELETED: 22, 23, 26, 27, 28, 33, 34, 39)

### Owner → Vehicle Links (SET NULL)
- 23 frozen owners reference 28 frozen vehicles via `transport_vehicles.owner_id`
- 10 owners (50, 54, 59, 63, 64, 69, 70, 72, 73, 76) have vehicles with trips containing financial records
- 1 owner (ID 77) has NO vehicles (DELETED)

### Driver ↔ Vehicle Links
- Some frozen drivers assigned to frozen vehicles via `driver.current_vehicle_id` and `vehicle.driver_id`
- Booking assignments link frozen drivers and vehicles to frozen bookings

### Enquiry → Event Links (CASCADE)
- 1 frozen enquiry (ID 8) has 1,138 enquiry_events
- 9 frozen enquiries (IDs 44-54) have 9 enquiry_events total
- 18 deleted enquiries had 0 or 1 events each

---

## FINANCIAL DEPENDENCY ANALYSIS

### Records with PROTECTED Financial Dependencies (Cannot Be Deleted)
| Table | Count | Reason |
|-------|-------|--------|
| `drivers` | 10 | Trips have `financial_transactions`/`trip_financials` |
| `transport_vehicles` | 12 | Trips have `financial_transactions`/`trip_financials` |
| `vehicle_owners` | 10 | Vehicles have trips with financial records |
| `enquiries` | 0 | No direct financial links |

### Records with RESTRICT Trip Dependencies (No Financials)
| Table | Count | Deletion Path |
|-------|-------|---------------|
| `drivers` | 19 | Delete bookings → trips → drivers |
| `transport_vehicles` | 16 | Delete bookings → trips → vehicles |
| `vehicle_owners` | 13 | Delete vehicles (after trips) → owners |

### Records Safe to Delete (No Dependencies)
| Table | Count | IDs |
|-------|-------|-----|
| `enquiries` | 18 | 13, 27-43 |
| `drivers` | 1 | 57 |
| `transport_vehicles` | 8 | 22, 23, 26, 27, 28, 33, 34, 39 |
| `vehicle_owners` | 1 | 77 |

---

## SUMMARY

| Metric | Value |
|--------|-------|
| **Total Frozen Test Records** | **93** |
| - Enquiries | 12 |
| - Drivers | 30 |
| - Transport Vehicles | 28 |
| - Vehicle Owners | 23 |
| **Records with PROTECTED Financial Dependencies** | 32 (34%) |
| **Records with RESTRICT Dependencies (No Financials)** | 48 (52%) |
| **Records Safe to Delete (Already Approved)** | 28 (23%) |
| **Cross-Table Relationships** | 150+ FK links among frozen records |

**Conclusion:** The 93 frozen test records form a densely interconnected subgraph. Deleting any subset requires cascading through trips, bookings, and financial records — 32 of which are PROTECTED and cannot be touched. The frozen records pose **zero operational risk** as they are in `available` status and filtered from genuine business reports.

---

*Reconciled from `PRODUCTION_CLEANUP_APPROVAL.csv` (121 candidates, 122 CSV rows including header)*
*No records deleted — this is a read-only reconciliation*