/**
 * tests/ownersConsoleWiring.test.js
 * ---------------------------------------------------------------------------
 * Pins the `/admin/owners` enterprise console contract so the DB-wide KPIs,
 * Quick Pair count and strict vehicle hire gate cannot silently regress.
 *
 * These are wiring assertions against the real source files — no browser or
 * database required.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const FRONTEND_SRC = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'src');
const BACKEND_ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'backend');
const readFrontend = (rel) => readFileSync(path.join(FRONTEND_SRC, rel), 'utf8');
const readBackend = (rel) => readFileSync(path.join(BACKEND_ROOT, rel), 'utf8');

const appJsx = readFrontend('App.jsx');
const partners = readFrontend('pages/AdminPartners.jsx');
const chrome = readFrontend('components/admin-premium/owners/OwnerConsoleChrome.jsx');
const masterTable = readFrontend('components/admin-premium/owners/OwnerMasterTable.jsx');
const vehiclesPage = readFrontend('pages/AdminVehicles.jsx');
const ownedVehicles = readFrontend('components/admin-premium/owners/OwnedVehicleList.jsx');
const drawer = readFrontend('components/admin-premium/owners/VendorOwnerDrawer.jsx');
const ownerUtils = readFrontend('components/admin-premium/owners/ownerConsoleUtils.js');
const docDots = readFrontend('components/admin-premium/fleet/DocumentDots.jsx');
const kpiCards = readFrontend('components/admin-premium/fleet/FleetKpiCards.jsx');
const readinessBar = readFrontend('components/admin-premium/fleet/FleetReadinessBar.jsx');
const quickPair = readFrontend('components/admin-premium/fleet/QuickPairModal.jsx');
const ownerService = readBackend('services/VehicleOwnerService.js');
const ownerRepo = readBackend('repositories/VehicleOwnerRepository.js');

test('/admin/owners renders the redesigned AdminPartners console', () => {
  assert.match(
    appJsx,
    /path="\/admin\/owners"[\s\S]*?<AdminPartners \/>/,
    '/admin/owners must render AdminPartners',
  );
  assert.match(partners, /import FleetKpiCards from/);
  assert.match(partners, /import FleetReadinessBar from/);
  assert.match(partners, /import OwnerMasterTable/);
  assert.match(partners, /import \{[\s\S]*?OwnerTitleRow[\s\S]*?OwnerToolbar[\s\S]*?OwnerTopBar/);
  assert.match(partners, /import QuickPairModal from/);
});

test('KPI cards cover the six DB-wide owner metrics and cross-filter', () => {
  for (const label of [
    'TOTAL VENDOR OWNERS',
    'OWNED VEHICLES',
    'DRIVER-OWNERS',
    'MULTI-VEHICLE (2+)',
    'READY TO HIRE',
    'PENDING PAYABLE',
  ]) {
    assert.ok(partners.includes(`label: '${label}'`), `missing KPI card: ${label}`);
  }
  assert.match(partners, /const handleKpiSelect = useCallback/);
  for (const key of ['ownedVehicles', 'driverOwners', 'multiVehicle', 'readyToHire', 'pendingPayable']) {
    assert.ok(partners.includes(`key === '${key}'`), `missing KPI filter branch: ${key}`);
  }
  assert.match(partners, /Fleet · \$\{driver \?\? 0\} Driver-Owners/);
  assert.match(partners, /multi-vehicle owners/);
  assert.match(partners, /with valid DL/);
  assert.match(partners, /Owners with 2\+ trucks/);
  assert.match(partners, /Paired & docs valid/);
  assert.match(partners, /Open vendor balance/);
  assert.match(partners, /variant="owners"/);
  assert.match(kpiCards, /grid grid-cols-2 gap-3\.5 md:grid-cols-3 xl:grid-cols-6/);
  assert.doesNotMatch(
    partners,
    /\{summary \? \([\s\S]{0,400}<FleetKpiCards/,
    'KPI cards must always render (dash fallbacks), never hidden when summary is unavailable',
  );
  assert.match(partners, /color: '#0B1E3B'/);
  assert.match(partners, /color: '#6366F1'/);
});

test('backend summary exposes the full DB-wide console contract', () => {
  for (const key of [
    'totalOwners',
    'fleetOwnersCount',
    'driverOwnersCount',
    'ownedVehiclesCount',
    'multiVehicleOwnersCount',
    'driverOwnersWithValidDlCount',
    'readyToHireCount',
    'onTripCount',
    'needsDriverCount',
    'docAlertCount',
    'inactiveCount',
    'pendingPayableTotal',
    'pendingApplicationsCount',
    'sameOwnerMatchesCount',
    'ownerlessVehiclesCount',
  ]) {
    assert.match(ownerService, new RegExp(`\\b${key}[:,\\s]`), `summary missing contract key: ${key}`);
  }
  assert.match(
    ownerRepo,
    /prisma\.partnerApplication\.count\(\{ where: \{ status: 'pending' \} \}\)/,
  );
  assert.match(ownerService, /pendingPayableTotal: payableDueAmount/);
});

test('Quick Pair counts use the canonical same-owner match fields on both consoles', () => {
  assert.match(
    ownerService,
    /sameOwnerMatches\s*=\s*0;[\s\S]*?if \(v\.isSameOwnerMatch\) sameOwnerMatches \+= 1;[\s\S]*?sameOwnerMatches,/,
    'owners console summary must count per-vehicle canonical same-owner matches',
  );
  assert.match(
    ownerService,
    /isSameOwnerMatch:\s*readiness\.state === 'NEEDS_DRIVER'[\s\S]*?matchOwnerIds && matchOwnerIds\.has\(owner\.owner_id\)/,
    'per-vehicle same-owner match must use the canonical resolver owner ids',
  );
  assert.match(
    ownerRepo,
    /resolveVehicleMatchAvailableWhere/,
    'vehicle console counts must use the canonical match-available where-builder',
  );
  assert.match(
    vehiclesPage,
    /Quick Pair \(<span className="tabular-nums">\{Number\(statsSafe\.needDriverMatches \|\| 0\)\.toLocaleString\('en-IN'\)\}<\/span>\)/,
    '/admin/vehicles Quick Pair button must display canonical needDriverMatches',
  );
  assert.doesNotMatch(
    vehiclesPage,
    /Quick Pair \(<span className="tabular-nums">\{Number\(statsSafe\.needsDriver/,
    'Quick Pair must not regress to the unfiltered needsDriver count',
  );
  assert.match(
    masterTable,
    /Quick Pair \(\{matchCount\.toLocaleString\('en-IN'\)\}\)/,
    'owner row Quick Pair uses the same-owner match count',
  );
  assert.match(
    partners,
    /quickPairCount=\{Number\(summary\?\.sameOwnerMatches \?\? summary\?\.sameOwnerMatchesCount\) \|\| 0\}/,
    'page-level Quick Pair count must come from the DB-wide sameOwnerMatches summary',
  );
  assert.match(chrome, /Quick Pair \(\{matchCount\.toLocaleString\('en-IN'\)\}\)/);
});

test('owner console chrome exposes the exact tabs, actions, chips and filters', () => {
  for (const label of ['Vendor Owners', 'Applications', 'Settlements', 'Export CSV', 'Register Vendor Owner']) {
    assert.ok(chrome.includes(label), `top bar missing: ${label}`);
  }
  assert.match(partners, /onExport=\{handleExportCsv\}/);
  assert.match(partners, /downloadCsv\('vendor-owners\.csv', EXPORT_COLUMNS, rows\)/);
  assert.match(chrome, /Settlements/);
  assert.match(chrome, /bg-\[#F59E0B\]/, 'Settlements amber dot / register button must stay amber');
  assert.match(chrome, /Search owner name, code, mobile, city, plate number, driver, DL\/PAN\/GST\.\.\./);
  assert.match(chrome, /All Status/);
  assert.match(chrome, /All Cities/);
  assert.match(chrome, /Sort: Most Vehicles/);
  assert.match(chrome, /Pending Payable ↓/);
  assert.match(chrome, /Table/);
  assert.match(chrome, /Cards/);
  assert.match(chrome, /All fleet owners &amp; driver-owners with owned vehicles, pairing status, compliance and payouts\./);

  const chipsBlock = chrome.slice(chrome.indexOf('export const OWNER_CHIPS = ['), chrome.indexOf('];', chrome.indexOf('export const OWNER_CHIPS = [')));
  const chipLabels = ['All', 'Fleet Owners', 'Driver-Owners', 'Multi-Vehicle (2+)', 'Has Ready Vehicle', 'Needs Driver', 'Doc / KYC Alert', 'Pending Payable'];
  for (const label of chipLabels) {
    assert.ok(chipsBlock.includes(`label: '${label}'`), `missing owner chip: ${label}`);
  }
  assert.equal((chipsBlock.match(/\{ key: /g) || []).length, 8, 'quick chip toolbar must expose exactly 8 chips');
  assert.match(chrome, /Expand All/);
  assert.match(chrome, /Collapse All/);
});

test('readiness strip keeps the required title, legend order and stacked bar', () => {
  assert.match(partners, /title="Owned Fleet Readiness"/);
  assert.match(partners, /ownersCount=\{summary \? Number\(summary\.ownersWithVehicles \?\? summary\.total \?\? summary\.totalOwners\) \|\| 0 : 0\}/);
  assert.match(partners, /formulaOrder=\{\['READY_TO_HIRE', 'ON_TRIP', 'NEEDS_DRIVER', 'DOC_ALERT', 'INACTIVE'\]\}/);
  assert.match(readinessBar, /variant === 'owners'/);
  assert.match(readinessBar, /computedTotal\.toLocaleString\('en-IN'\)\} vehicle\{computedTotal === 1 \? '' : 's'\} across/);
  assert.match(readinessBar, /h-2\.5 w-full overflow-hidden rounded-full/);
  assert.match(readinessBar, /backgroundColor: '#E2E8F0'/);
  assert.match(readinessBar, /readyPct/);
});

test('master table keeps the 7 required columns, nested table header and pagination', () => {
  const headers = ['VENDOR OWNER', 'CONTACT &amp; KYC', 'OWNED VEHICLES', 'READINESS &amp; PAIRING', 'PAYABLE BALANCE', 'STATUS', 'ACTIONS'];
  const headerBlock = masterTable.slice(masterTable.indexOf('<thead'), masterTable.indexOf('</thead>'));
  let cursor = 0;
  for (const header of headers) {
    const idx = headerBlock.indexOf(`>${header}<`, cursor);
    assert.ok(idx >= cursor, `table header out of order or missing: ${header}`);
    cursor = idx + header.length;
  }
  assert.match(masterTable, /className="max-w-full overflow-x-auto"/);
  assert.match(masterTable, /min-w-\[1040px\]/);
  assert.match(masterTable, /View 360°/);
  assert.match(masterTable, /ownerRolePillLabel\(owner\)/);
  assert.match(ownerUtils, /Fleet Owner · Non-Driver/);
  assert.match(ownerUtils, /KYC Verified/);
  assert.match(ownerUtils, /Pending KYC/);
  assert.match(ownerUtils, /KYC Missing/);
  assert.match(masterTable, /Owned by \{displayName\}/);
  assert.match(masterTable, /\+ Add Vehicle/);
  assert.match(masterTable, /PayableCell/);
  assert.match(masterTable, /Outstanding/);
  assert.match(masterTable, /Settled/);
  assert.match(partners, /Showing \{rangeStart\}–\{rangeEnd\} of \{total\.toLocaleString\('en-IN'\)\} vendor owner/);
  assert.match(partners, /Page \{page\} of \{pages\}/);
  assert.match(partners, /OwnerCardsView/);
  assert.match(partners, /VehicleDocumentRenewModal/);
});

test('nested vehicle table enforces the strict READY_TO_HIRE hire gate', () => {
  for (const header of ['VEHICLE & SIZE', 'ASSIGNED DRIVER', 'DOCUMENTS (RC · INS · FIT · PMT · PUC)', 'READINESS', 'HIRE GATE']) {
    assert.ok(ownedVehicles.includes(`'${header}'`), `nested table column missing: ${header}`);
  }
  assert.match(ownerUtils, /export function isHireReady\(vehicle\)/);
  assert.match(
    ownerUtils,
    /return state === 'READY_TO_HIRE'[\s\S]*?&& readinessState === 'READY_TO_HIRE'[\s\S]*?&& vehicle\.canHire === true[\s\S]*?&& blockers\.length === 0;/,
  );
  assert.match(ownedVehicles, /const hireReady = isHireReady\(vehicle\);/);
  assert.match(ownedVehicles, /const isOnTrip = isOnTripVehicle\(vehicle\);/);
  assert.match(ownedVehicles, /if \(hireReady && state === 'READY_TO_HIRE'\)/);
  assert.match(ownedVehicles, /Hire <ArrowRight/);
  assert.match(ownedVehicles, /\{state === 'DOC_ALERT' \? <ShieldAlert[\s\S]*?Hire <ArrowRight/);
  assert.match(ownedVehicles, /aria-label=\{`Hire unavailable: \$\{blocker\}`\}/);
  assert.match(ownedVehicles, /View Trip <ArrowRight/);
  assert.match(ownedVehicles, /Legacy: Driver Missing/);
  assert.match(ownedVehicles, /\+ Attach Driver \(Fix Trip\)/);
  assert.match(ownedVehicles, /\+ Assign Driver/);
  assert.match(ownedVehicles, /Pair Self/);
  assert.match(ownedVehicles, /variant="inline"/);
  assert.match(docDots, /Expired \$\{Math\.abs\(Math\.round\(days\)\)\}d/);
  assert.match(docDots, /Exp \$\{Math\.max\(0, Math\.round\(days\)\)\}d/);
  assert.match(docDots, /Renew \/ Update Doc/);
});

test('owner maintenance actions live in the 360 drawer with confirmations', () => {
  for (const label of ['Edit', 'Deactivate', 'Delete']) {
    assert.ok(drawer.includes(label), `drawer missing action: ${label}`);
  }
  assert.match(drawer, /onToggleStatus\?\.\(owner\)/);
  assert.match(drawer, /onDelete\?\.\(owner\)/);
  assert.match(partners, /Deactivate Vendor Owner\?/);
  assert.match(partners, /Delete Vendor Owner\?/);
  assert.match(partners, /onToggleStatus=\{handleRequestToggleStatus\}/);
  assert.match(partners, /onDelete=\{handleRequestDelete\}/);
  assert.match(partners, /toggleVehicleOwnerStatus/);
  assert.doesNotMatch(masterTable, /OwnerOverflowMenu/);
});

test('owners console has no demo/sample labels or placeholder copy', () => {
  const combined = [partners, chrome, masterTable, ownedVehicles, drawer].join('\n');
  for (const forbidden of ['Interactive Preview', 'Sample Data', '(Demo)', 'Gemini', 'Rajesh Transport Corp', 'Maurya Freight Lines', 'Dinesh Paswan', 'BR80AW3651', 'BR94CB5643', 'No code', 'Not set']) {
    assert.ok(!combined.includes(forbidden), `forbidden demo/placeholder text found: ${forbidden}`);
  }
  assert.doesNotMatch(partners, /Quick Pair \([^)]*'/);
});

test('Quick Pair modal wording and loading state stay honest while candidates load', () => {
  assert.doesNotMatch(quickPair, /No free \{candidateLabel\}/, 'candidate label already includes "free"');
  assert.match(quickPair, /Loading pairing candidates…/);
  assert.match(quickPair, /Checking same-owner matches…/);
});
