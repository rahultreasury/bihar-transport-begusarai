/**
 * VehicleOwnerService
 * Business logic for vehicle owner management.
 * Handles vehicle owner CRUD, vehicles, bookings.
 *
 * Hardening notes (resource-management stability pass):
 *   - Every user-supplied identity value is normalised to its canonical form
 *     before it is stored or compared (mobile → 10 digits, vehicle number →
 *     uppercase alphanumerics, licence/GST/PAN → uppercase alphanumerics).
 *   - Duplicate owner-mobile, driver-mobile and vehicle-number checks are
 *     performed both before and inside the database transaction.
 *   - Only explicitly whitelisted columns can be written by create/update
 *     endpoints, so a caller cannot smuggle in foreign keys or audit columns.
 *   - Invalid dates/numbers/statuses produce structured 400-class errors
 *     instead of being persisted verbatim.
 *   - Deleting an owner that still has vehicles, drivers or applications is
 *     rejected instead of silently orphaning operational resources.
 */

const VehicleOwnerRepository = require('../repositories/VehicleOwnerRepository');
const prismaModule = require('../config/prisma');
const canonicalHireGate = require('../utils/canonicalHireGate');
const fleetReadiness = require('../utils/fleetReadiness');
const FinanceReportingService = require('./FinanceReportingService');
const {
  normalizeMobile,
  isValidMobile,
  normalizeVehicleNumber,
  isValidVehicleNumber,
  normalizeIdentifier,
  normalizeName,
  normalizeEmail,
  isValidEmail,
  normalizeDateOnly,
  isValidDateOnly,
  normalizeNumber,
  normalizeEnum,
  parsePagination,
  validationError,
  conflictError,
} = require('../utils/resourceValidation');

const OWNER_TYPES = ['TRANSPORT_COMPANY', 'INDIVIDUAL_OWNER', 'DRIVER_OWNER'];
const OWNER_STATUSES = ['active', 'inactive', 'suspended'];
const VEHICLE_STATUSES = ['available', 'on_trip', 'assigned', 'inactive', 'maintenance'];

const OWNER_UPDATE_FIELDS = [
  'owner_name', 'company_name',
  'email', 'mobile', 'alternate_mobile', 'city', 'state',
  'gst_number', 'pan_number',
  'bank_account', 'bank_ifsc', 'bank_name', 'upi_id',
  'address', 'notes', 'status',
];

function db() {
  return prismaModule.prisma;
}

const VEHICLE_UPDATE_FIELDS = [
  'vehicle_number', 'vehicle_type', 'vehicle_name',
  'capacity_kg', 'capacity_volume', 'body_type',
  'vehicle_make', 'vehicle_model', 'manufacturing_year',
  'registration_date', 'insurance_number', 'insurance_expiry',
  'permit_number', 'permit_expiry', 'pollution_certificate',
  'pollution_expiry', 'base_location', 'hourly_rate', 'per_km_rate',
  'current_status', 'is_available', 'is_verified', 'owner_id', 'driver_id',
  'tax_number', 'tax_expiry',
  'fitness_number', 'fitness_expiry',
  'national_permit_number', 'national_permit_expiry',
];

const VEHICLE_IDENTIFIER_FIELDS = [
  'insurance_number', 'permit_number', 'pollution_certificate',
  'tax_number', 'fitness_number', 'national_permit_number',
];

const VEHICLE_DATE_FIELDS = [
  'registration_date', 'insurance_expiry', 'permit_expiry', 'pollution_expiry',
  'tax_expiry', 'fitness_expiry', 'national_permit_expiry',
];

const VEHICLE_NUMERIC_FIELDS = ['capacity_kg', 'capacity_volume', 'hourly_rate', 'per_km_rate'];

const trimOrNull = (value) => {
  if (value === null || value === undefined) return null;
  const trimmed = String(value).trim();
  return trimmed || null;
};

const normalizeBoolean = (value, fallback = undefined) => {
  if (value === undefined) return fallback;
  if (value === true || value === 'true' || value === 1 || value === '1') return true;
  if (value === false || value === 'false' || value === 0 || value === '0') return false;
  return fallback;
};

const normalizeFilterToken = (value) => String(value ?? '')
  .trim()
  .replace(/([a-z0-9])([A-Z])/g, '$1_$2')
  .toLowerCase()
  .replace(/[\s-]+/g, '_')
  .replace(/_+/g, '_')
  .replace(/^_+|_+$/g, '');

const OWNER_TYPE_ALIASES = {
  driver_owner: 'DRIVER_OWNER',
  driverowner: 'DRIVER_OWNER',
  driver_owners: 'DRIVER_OWNER',
  driver: 'DRIVER_OWNER',
  drivers: 'DRIVER_OWNER',
  transport_company: 'TRANSPORT_COMPANY',
  transportcompany: 'TRANSPORT_COMPANY',
  transport: 'TRANSPORT_COMPANY',
  company: 'TRANSPORT_COMPANY',
  fleet_company: 'TRANSPORT_COMPANY',
  individual_owner: 'INDIVIDUAL_OWNER',
  individualowner: 'INDIVIDUAL_OWNER',
  individual: 'INDIVIDUAL_OWNER',
};

const OWNER_GROUP_ALIASES = {
  fleet: 'fleet',
  fleets: 'fleet',
  fleet_owner: 'fleet',
  fleet_owners: 'fleet',
  fleetowner: 'fleet',
  non_driver: 'fleet',
  nondriver: 'fleet',
  owner: 'fleet',
  transport_company: 'fleet',
  individual_owner: 'fleet',
  driver: 'driver',
  drivers: 'driver',
  driver_owner: 'driver',
  driver_owners: 'driver',
  driverowner: 'driver',
};

const normalizeOwnerTypeInput = (value) => {
  const token = normalizeFilterToken(value);
  return token ? (OWNER_TYPE_ALIASES[token] || null) : null;
};

const normalizeOwnerGroupInput = (value) => {
  const token = normalizeFilterToken(value);
  return token ? (OWNER_GROUP_ALIASES[token] || null) : null;
};

const SORT_ALIASES = {
  most_vehicles: { by: 'vehicles', order: 'desc' },
  most_vehicles_desc: { by: 'vehicles', order: 'desc' },
  vehicles: { by: 'vehicles', order: 'desc' },
  name_asc: { by: 'owner_name', order: 'asc' },
  name_desc: { by: 'owner_name', order: 'desc' },
  a_z: { by: 'owner_name', order: 'asc' },
  z_a: { by: 'owner_name', order: 'desc' },
  newest: { by: 'created_at', order: 'desc' },
  newest_first: { by: 'created_at', order: 'desc' },
  oldest: { by: 'created_at', order: 'asc' },
  pending_payable_desc: { by: 'payable', order: 'desc' },
  pending_payable_asc: { by: 'payable', order: 'asc' },
  pending_payable: { by: 'payable', order: 'desc' },
  payable_desc: { by: 'payable', order: 'desc' },
  payable_asc: { by: 'payable', order: 'asc' },
};

const QUICK_FILTER_ALIASES = {
  with_vehicles: 'has_vehicles',
  has_vehicle: 'has_vehicles',
  vehicle_owners: 'has_vehicles',
  multi_vehicles: 'multi_vehicle',
  multi_vehicle_2plus: 'multi_vehicle',
  multi_vehicle_2: 'multi_vehicle',
  multi: 'multi_vehicle',
  has_ready_vehicle: 'ready_to_hire',
  ready: 'ready_to_hire',
  ready_to_hire_vehicle: 'ready_to_hire',
  need_driver: 'needs_driver',
  needs_pairing: 'needs_driver',
  need_pairing: 'needs_driver',
  doc_kyc_alert: 'doc_alert',
  doc_dl_alert: 'doc_alert',
  kyc_alert: 'doc_alert',
  pending_payable: 'payable_due',
  payable: 'payable_due',
  payable_due: 'payable_due',
  quick_pair: 'self_pair',
  match_available: 'self_pair',
  same_owner_match: 'self_pair',
  self_pair: 'self_pair',
  on_trip: 'on_trip',
  fleet_owners: 'fleet',
  fleet_owner: 'fleet',
  fleet: 'fleet',
  driver_owners: 'driver',
  driver_owner: 'driver',
  driver: 'driver',
  has_vehicles: 'has_vehicles',
  action_needed: 'action_needed',
  all: '',
  any: '',
};

const KYC_VERIFIED_VALUES = new Set(['VERIFIED', 'APPROVED', 'VALID', 'KYC_VERIFIED', 'TRUE', '1']);
const KYC_PENDING_VALUES = new Set([
  'PENDING', 'PENDING_KYC', 'KYC_PENDING', 'SUBMITTED', 'UNDER_REVIEW', 'IN_REVIEW', 'IN_PROGRESS',
]);
const KYC_MISSING_VALUES = new Set([
  'MISSING', 'REJECTED', 'FAILED', 'EXPIRED', 'INVALID', 'NOT_VERIFIED', 'UNVERIFIED', 'FALSE', '0',
]);

function normalizeKycStatusValue(raw) {
  if (raw === undefined || raw === null || raw === '') return null;
  const token = String(raw).trim().toUpperCase().replace(/[\s-]+/g, '_');
  if (KYC_VERIFIED_VALUES.has(token)) return 'VERIFIED';
  if (KYC_PENDING_VALUES.has(token)) return 'PENDING';
  if (KYC_MISSING_VALUES.has(token)) return 'MISSING';
  return null;
}

/**
 * Resolve KYC from a real persisted KYC field when one exists. The current
 * `vehicle_owners` table has no dedicated KYC column, so an active account is
 * NOT treated as KYC-verified; a pending owner status is surfaced as PENDING
 * and every other missing value stays null (rendered as `—`).
 */
function persistedKycStatusOf(owner) {
  const explicit = normalizeKycStatusValue(
    owner?.kycStatus
      ?? owner?.kyc_status
      ?? owner?.kyc?.status
      ?? owner?.kycVerificationStatus
      ?? owner?.kyc_verified
  );
  if (explicit) return explicit;
  const status = String(owner?.status || '').trim().toLowerCase();
  if (['pending', 'pending_kyc', 'kyc_pending'].includes(status)) return 'PENDING';
  return null;
}

const OWNER_GROUP_TOKENS = new Set([
  'fleet',
  'fleets',
  'fleet_owner',
  'fleet_owners',
  'fleetowner',
  'non_driver',
  'nondriver',
  'driver',
  'drivers',
  'driver_owner',
  'driver_owners',
  'driverowner',
]);

function resolveOwnerConsoleFilters(rawFilters = {}) {
  const rawQuick = normalizeFilterToken(
    rawFilters.quickFilter
      ?? rawFilters.quick_filter
      ?? rawFilters.quickfilter
      ?? ''
  );
  const chipInput = normalizeFilterToken(rawFilters.chip ?? '');
  const chipToken = chipInput || rawQuick;
  const chip = QUICK_FILTER_ALIASES[chipToken] ?? chipToken;

  const explicitTypeToken = normalizeFilterToken(
    rawFilters.owner_type ?? rawFilters.ownerType ?? ''
  );
  const typeToken = normalizeFilterToken(rawFilters.type ?? '');
  const roleToken = normalizeFilterToken(
    rawFilters.role ?? rawFilters.owner_role ?? rawFilters.ownerRole ?? ''
  );
  const groupSource = rawFilters.owner_group ?? rawFilters.ownerGroup ?? rawFilters.group ?? '';

  let explicitType = explicitTypeToken ? (normalizeOwnerTypeInput(explicitTypeToken) || '') : '';
  let groupRaw = normalizeOwnerGroupInput(groupSource) || '';

  // `type` / `role` are compatibility aliases. Role-style values (fleet,
  // driver, driver_owner, ...) filter the derived owner group; owner-type
  // values (transport_company, individual_owner) filter `owner_type`.
  if (!groupRaw && rawFilters.type !== undefined && rawFilters.type !== null && rawFilters.type !== '') {
    if (OWNER_GROUP_TOKENS.has(typeToken)) {
      groupRaw = normalizeOwnerGroupInput(typeToken) || '';
    } else if (!explicitType) {
      explicitType = normalizeOwnerTypeInput(rawFilters.type) || '';
    }
  }
  if (!groupRaw && roleToken) {
    if (OWNER_GROUP_TOKENS.has(roleToken)) {
      groupRaw = normalizeOwnerGroupInput(roleToken) || '';
    } else if (!explicitType) {
      explicitType = normalizeOwnerTypeInput(roleToken) || '';
    }
  }

  if (chip === 'fleet' || chip === 'driver') groupRaw = chip;

  // Resolve sort_by / sort_order / `sort` compatibility alias.
  const orderRaw = normalizeFilterToken(rawFilters.sort_order ?? rawFilters.sortOrder ?? '');
  let orderToken = ['asc', 'desc'].includes(orderRaw) ? orderRaw : '';
  let sortByRaw = normalizeFilterToken(rawFilters.sort_by ?? rawFilters.sortBy ?? '');
  const sortAlias = normalizeFilterToken(rawFilters.sort ?? '');

  if (sortByRaw && SORT_ALIASES[sortByRaw]) {
    const hit = SORT_ALIASES[sortByRaw];
    sortByRaw = hit.by;
    if (!orderToken) orderToken = hit.order;
  }
  if (!sortByRaw && sortAlias) {
    if (SORT_ALIASES[sortAlias]) {
      const hit = SORT_ALIASES[sortAlias];
      sortByRaw = hit.by;
      if (!orderToken) orderToken = hit.order;
    } else {
      sortByRaw = sortAlias;
    }
  }
  if (!sortByRaw) sortByRaw = 'created_at';
  if (!orderToken) orderToken = 'desc';
  if (sortByRaw === 'name') sortByRaw = 'owner_name';

  const search = String(rawFilters.search ?? rawFilters.q ?? rawFilters.query ?? '').trim();
  const statusFilter = String(rawFilters.status ?? '').trim().toLowerCase();
  const cityFilter = String(rawFilters.city ?? '').trim().toLowerCase();
  const stateFilter = String(rawFilters.state ?? '').trim().toLowerCase();
  const rawLimit = rawFilters.limit ?? rawFilters.pageSize ?? rawFilters.page_size ?? rawFilters.per_page;
  const parsedLimit = Number.parseInt(rawLimit, 10);

  return {
    search,
    statusFilter,
    cityFilter,
    stateFilter,
    explicitType: explicitType || '',
    chip: chip || '',
    groupRaw,
    sortByRaw,
    sortOrder: orderToken,
    page: rawFilters.page ?? rawFilters.pageNumber ?? rawFilters.page_number,
    limit: rawLimit,
    appliedFilters: {
      search: search || null,
      status: statusFilter || null,
      city: cityFilter || null,
      state: stateFilter || null,
      owner_group: groupRaw || null,
      owner_type: explicitType || null,
      chip: chip || null,
      role: rawFilters.role !== undefined ? String(rawFilters.role) : null,
      type: rawFilters.type !== undefined ? String(rawFilters.type) : null,
      quickFilter: rawQuick || null,
      sort: sortAlias || null,
      sort_by: sortByRaw,
      sort_order: orderToken,
      page: Number.parseInt(rawFilters.page, 10) || null,
      pageSize: Number.isInteger(parsedLimit) && parsedLimit > 0 ? parsedLimit : null,
    },
  };
}

class VehicleOwnerService {
  constructor() {
    this.repo = new VehicleOwnerRepository();
    this.financeReporting = new FinanceReportingService();
  }

  _notFound(message = 'Vehicle owner not found') {
    return conflictError('VEHICLE_OWNER_NOT_FOUND', message);
  }

  _normalizeOwnerFields(data, { partial = false } = {}) {
    const normalized = {};

    if (data.owner_name !== undefined) {
      const name = normalizeName(data.owner_name);
      if (!name) throw validationError('Owner name is required');
      normalized.owner_name = name;
    } else if (!partial) {
      throw validationError('Owner name is required');
    }

    if (data.mobile !== undefined) {
      const mobile = normalizeMobile(data.mobile);
      if (!isValidMobile(mobile)) {
        throw validationError('Enter a valid 10-digit mobile number');
      }
      normalized.mobile = mobile;
    } else if (!partial) {
      throw validationError('Mobile number is required');
    }

    if (data.alternate_mobile !== undefined) {
      const alternate = normalizeMobile(data.alternate_mobile);
      if (alternate && !isValidMobile(alternate)) {
        throw validationError('Enter a valid 10-digit alternate mobile number');
      }
      normalized.alternate_mobile = alternate || null;
    }

    if (data.email !== undefined) {
      if (data.email === null || data.email === '') {
        normalized.email = null;
      } else {
        const email = normalizeEmail(data.email);
        if (!isValidEmail(email)) {
          throw validationError('Enter a valid email address');
        }
        normalized.email = email;
      }
    }

    if (data.city !== undefined) {
      const city = normalizeName(data.city);
      if (!partial && !city) throw validationError('City is required');
      normalized.city = city || null;
    } else if (!partial) {
      throw validationError('City is required');
    }

    if (data.state !== undefined) {
      normalized.state = normalizeName(data.state) || 'Bihar';
    } else if (!partial) {
      normalized.state = 'Bihar';
    }

    if (data.company_name !== undefined) normalized.company_name = normalizeName(data.company_name) || null;
    if (data.gst_number !== undefined) normalized.gst_number = normalizeIdentifier(data.gst_number) || null;
    if (data.pan_number !== undefined) normalized.pan_number = normalizeIdentifier(data.pan_number) || null;
    if (data.bank_account !== undefined) normalized.bank_account = trimOrNull(data.bank_account);
    if (data.bank_ifsc !== undefined) normalized.bank_ifsc = normalizeIdentifier(data.bank_ifsc) || null;
    if (data.bank_name !== undefined) normalized.bank_name = normalizeName(data.bank_name) || null;
    if (data.upi_id !== undefined) normalized.upi_id = trimOrNull(data.upi_id);
    if (data.address !== undefined) normalized.address = trimOrNull(data.address);
    if (data.notes !== undefined) normalized.notes = trimOrNull(data.notes);

    if (normalized.alternate_mobile && normalized.alternate_mobile === normalized.mobile) {
      throw validationError('Alternate mobile number must be different from the primary mobile number');
    }

    return normalized;
  }

  _normalizeVehicleFields(data, { partial = false } = {}) {
    const normalized = {};

    if (data.vehicle_number !== undefined) {
      const vehicleNumber = normalizeVehicleNumber(data.vehicle_number);
      if (!vehicleNumber) throw validationError('Vehicle number is required');
      if (!isValidVehicleNumber(vehicleNumber)) {
        throw validationError('Enter a valid vehicle number (e.g. BR09AB1234)');
      }
      normalized.vehicle_number = vehicleNumber;
    } else if (!partial) {
      throw validationError('Vehicle number is required');
    }

    if (data.vehicle_type !== undefined) {
      const type = normalizeName(data.vehicle_type);
      if (!type) throw validationError('Vehicle type is required');
      normalized.vehicle_type = type;
    } else if (!partial) {
      throw validationError('Vehicle type is required');
    }

    if (data.vehicle_name !== undefined) {
      const name = normalizeName(data.vehicle_name);
      if (!name) throw validationError('Vehicle name is required');
      normalized.vehicle_name = name;
    } else if (!partial) {
      throw validationError('Vehicle name is required');
    }

    for (const field of VEHICLE_IDENTIFIER_FIELDS) {
      if (data[field] !== undefined) {
        normalized[field] = normalizeIdentifier(data[field]) || null;
      }
    }

    for (const field of VEHICLE_DATE_FIELDS) {
      if (data[field] !== undefined) {
        if (!isValidDateOnly(data[field])) {
          throw validationError(`${field.replace(/_/g, ' ')} must be a valid date (YYYY-MM-DD)`);
        }
        normalized[field] = normalizeDateOnly(data[field]);
      }
    }

    for (const field of VEHICLE_NUMERIC_FIELDS) {
      if (data[field] !== undefined) {
        if (data[field] === null || data[field] === '') {
          normalized[field] = null;
          continue;
        }
        const value = normalizeNumber(data[field]);
        if (value === null || value < 0) {
          throw validationError(`${field.replace(/_/g, ' ')} must be a non-negative number`);
        }
        normalized[field] = value;
      }
    }

    if (data.manufacturing_year !== undefined) {
      if (data.manufacturing_year === null || data.manufacturing_year === '') {
        normalized.manufacturing_year = null;
      } else {
        const year = Number.parseInt(data.manufacturing_year, 10);
        if (!Number.isInteger(year) || year < 1900 || year > new Date().getFullYear() + 1) {
          throw validationError('Invalid manufacturing year');
        }
        normalized.manufacturing_year = year;
      }
    }

    if (data.current_status !== undefined) {
      const status = normalizeEnum(data.current_status, VEHICLE_STATUSES, null);
      if (!status) {
        throw validationError(`Invalid status. Must be one of: ${VEHICLE_STATUSES.join(', ')}`);
      }
      normalized.current_status = status;
      normalized.is_available = status === 'available';
    }

    if (data.is_available !== undefined && data.current_status === undefined) {
      const isAvailable = normalizeBoolean(data.is_available, undefined);
      if (isAvailable === undefined) {
        throw validationError('is_available must be a boolean');
      }
      normalized.is_available = isAvailable;
    }

    if (data.is_verified !== undefined) {
      const isVerified = normalizeBoolean(data.is_verified, undefined);
      if (isVerified === undefined) {
        throw validationError('is_verified must be a boolean');
      }
      normalized.is_verified = isVerified;
    }

    for (const field of ['body_type', 'vehicle_make', 'vehicle_model', 'base_location']) {
      if (data[field] !== undefined) {
        normalized[field] = trimOrNull(data[field]);
      }
    }

    return normalized;
  }

  /**
   * Register a new vehicle owner.
   */
  async registerOwner(data) {
    const ownerFields = this._normalizeOwnerFields(data, { partial: false });

    let ownerType = 'TRANSPORT_COMPANY';
    if (data.owner_type !== undefined && data.owner_type !== null && data.owner_type !== '') {
      ownerType = String(data.owner_type).trim().toUpperCase();
      if (!OWNER_TYPES.includes(ownerType)) {
        throw validationError(`Invalid owner type. Must be one of: ${OWNER_TYPES.join(', ')}`);
      }
    }

    // Pre-flight duplicate check gives the common case a clean 409 before any
    // expensive work. The repository re-checks inside the transaction.
    const existing = await this.repo.findByMobile(ownerFields.mobile);
    if (existing) {
      throw conflictError(
        'VEHICLE_OWNER_ALREADY_EXISTS',
        'A vehicle owner with this mobile number already exists',
        {
          owner_id: existing.owner_id,
          owner_name: existing.owner_name,
          owner_code: existing.owner_code,
        }
      );
    }

    const ownerData = {
      ...ownerFields,
      status: 'active',
      is_active: true,
      owner_type: ownerType,
    };

    // Handle DRIVER_OWNER driver linking/creation
    let linkDriverId = null;
    let createDriverData = null;

    if (ownerType === 'DRIVER_OWNER') {
      if (data.driver_id !== undefined && data.driver_id !== null && data.driver_id !== '') {
        const parsedDriverId = Number.parseInt(data.driver_id, 10);
        if (!Number.isInteger(parsedDriverId) || parsedDriverId <= 0) {
          throw validationError('Valid driver ID is required');
        }
        linkDriverId = parsedDriverId;
      } else {
        const driver_name = normalizeName(data.driver_name);
        const driverMobile = normalizeMobile(data.mobile);
        const license_number = normalizeIdentifier(data.license_number);

        if (!driver_name || !isValidMobile(driverMobile) || !license_number) {
          throw validationError(
            'driver_name, mobile, and license_number are required when creating a DRIVER_OWNER without an existing driver_id'
          );
        }

        // A mobile number represents one driver. If it is already registered,
        // link/reuse is the only safe outcome; creating a second row would
        // duplicate a real person.
        const existingDriver = await this.repo.findDriverByMobile(driverMobile);
        if (existingDriver) {
          throw conflictError(
            'DRIVER_ALREADY_EXISTS',
            'A driver with this mobile number already exists',
            {
              driver_id: existingDriver.driver_id,
              driver_name: existingDriver.driver_name,
              driver_code: existingDriver.driver_code,
            }
          );
        }

        const existingLicense = await this.repo.findDriverByLicenseNumber(license_number);
        if (existingLicense) {
          throw conflictError(
            'DRIVER_LICENSE_EXISTS',
            'A driver with this licence number already exists',
            {
              driver_id: existingLicense.driver_id,
              driver_name: existingLicense.driver_name,
              driver_code: existingLicense.driver_code,
            }
          );
        }

        createDriverData = {
          driver_name,
          mobile: driverMobile,
          alternate_mobile: normalizeMobile(data.alternate_mobile) || null,
          license_number,
          license_expiry: normalizeDateOnly(data.license_expiry),
          license_class: normalizeName(data.license_class) || null,
          city: normalizeName(data.city) || null,
          state: normalizeName(data.state) || 'Bihar',
          address: trimOrNull(data.address),
          profile_image: trimOrNull(data.profile_image),
        };
      }
    }

    const result = await this.repo.createOwnerWithDriver(ownerData, linkDriverId, createDriverData);

    return {
      ...result.owner,
      linked_driver_id: result.linkedDriverId,
    };
  }

  async getOwnerProfile(ownerId) {
    const owner = await this.repo.findById(ownerId);
    if (!owner || owner.deleted_at) return null;
    return owner;
  }

  async listOwners(filters = {}) {
    return await this.repo.findAll(filters);
  }

  /**
   * Read-only snapshot of canonical vendor payables (FinanceReportingService).
   * Fetches every page so per-owner balances reconcile with the payable KPI.
   * If the finance ledger is unavailable the owner console still loads and
   * reports `available: false` so the UI can render an honest em dash.
   */
  async _getVendorPayablesSnapshot(today) {
    try {
      const baseFilters = { date_from: '2000-01-01', date_to: today, page: 1, limit: 500 };
      const first = await this.financeReporting.getProviderPayables(baseFilters);
      const allRows = Array.isArray(first.rows) ? [...first.rows] : [];
      const pages = Math.max(1, Number(first.pagination?.pages) || 1);
      for (let p = 2; p <= Math.min(pages, 20); p += 1) {
        const next = await this.financeReporting.getProviderPayables({ ...baseFilters, page: p });
        if (Array.isArray(next.rows)) allRows.push(...next.rows);
      }
      const byOwner = new Map();
      for (const row of allRows) {
        const id = Number(row?.vendor_id);
        if (!Number.isInteger(id) || id <= 0) continue;
        const round = (v) => Number((Number(v) || 0).toFixed(2));
        byOwner.set(id, {
          vendor_id: id,
          balance: round(row.balance),
          direction: row.direction || (row.balance > 0 ? 'PAYABLE' : row.balance < 0 ? 'RECEIVABLE' : 'SETTLED'),
          gross_hire: round(row.gross_hire),
          commission: round(row.commission),
          net_payable: round(row.net_payable),
          paid: round(row.paid),
          fuel_credits: round(row.fuel_credits),
          unpaid_hire: round(row.unpaid_hire),
          hire_count: Number(row.hire_count) || 0,
          last_payment_date: row.last_payment_date || null,
        });
      }
      return {
        byOwner,
        summary: first.summary || {},
        asOf: first.as_of || null,
        available: true,
      };
    } catch (error) {
      console.warn(
        '[VehicleOwnerService] vendor payables ledger unavailable:',
        error?.code || error?.name || 'error'
      );
      return {
        byOwner: new Map(),
        summary: null,
        asOf: null,
        available: false,
      };
    }
  }

  /**
   * Vendor Owners Console payload.
   *
   * Extends the existing owner list contract ({ data, pagination }) with the
   * canonical 360° read model:
   *   - owner + isDriverOwner + driverProfile + driverLinkSource
   *   - owned vehicles with canonical readiness/hire gate/document status
   *   - assignedDriver (+ isSelfDriver), activeTrip
   *   - DB-wide owner-level action/compliance/driver-pairing metrics
   *   - accurate summary KPIs and ownerlessVehiclesCount
   */
  async getOwnersConsole(filters = {}) {
    const now = new Date();
    const today = now.toISOString().slice(0, 10);

    // Load the complete owner dataset once so KPI cards, chip filters and the
    // visible page all agree on DB-wide numbers (never page-1 math).
    const [dataset, payables, matchOwnerIds] = await Promise.all([
      this.repo.getOwnerConsoleDataset(),
      this._getVendorPayablesSnapshot(today),
      fleetReadiness.resolveVehicleMatchOwnerIds(db(), now),
    ]);

    const vehiclesByOwner = new Map();
    for (const vehicle of dataset.vehicles || []) {
      if (vehicle?.owner_id == null) continue;
      const list = vehiclesByOwner.get(vehicle.owner_id) || [];
      list.push(vehicle);
      vehiclesByOwner.set(vehicle.owner_id, list);
    }

    const activeTripByVehicle = new Map();
    for (const trip of dataset.activeTrips || []) {
      if (trip?.vehicle_id != null && !activeTripByVehicle.has(trip.vehicle_id)) {
        activeTripByVehicle.set(trip.vehicle_id, trip);
      }
    }

    const ownerDriversByOwner = new Map();
    for (const driver of dataset.drivers || []) {
      if (driver?.transport_owner_id == null) continue;
      const list = ownerDriversByOwner.get(driver.transport_owner_id) || [];
      list.push(driver);
      ownerDriversByOwner.set(driver.transport_owner_id, list);
    }

    const driversByMobile = new Map();
    for (const driver of dataset.drivers || []) {
      const mobile = normalizeMobile(driver?.mobile);
      if (!mobile) continue;
      const list = driversByMobile.get(mobile) || [];
      list.push(driver);
      driversByMobile.set(mobile, list);
    }

    const enrichVehicle = (rawVehicle, owner, ownerMobile, driverProfile, isDriverOwner) => {
      const activeTrip = activeTripByVehicle.get(rawVehicle.vehicle_id) || null;
      const vehicleWithOwner = { ...rawVehicle, owner };
      const readiness = fleetReadiness.computeVehicleReadiness(vehicleWithOwner, {
        now,
        active_trip: activeTrip,
      });

      const reconciledDriver = readiness.reconciled_driver || null;
      const assignedDriverRow = rawVehicle.driver || reconciledDriver || null;
      const assignedDriverId = assignedDriverRow?.driver_id ?? null;
      const assignedDriverMobile = normalizeMobile(assignedDriverRow?.mobile);
      const isSelfDriver = Boolean(
        assignedDriverRow && (
          (ownerMobile && assignedDriverMobile && ownerMobile === assignedDriverMobile)
          || (isDriverOwner && assignedDriverId != null && (
            Number(driverProfile?.driver_id) === Number(assignedDriverId)
            || Number(assignedDriverRow.transport_owner_id) === Number(owner.owner_id)
          ))
        )
      );

      const assignedDriver = assignedDriverRow
        ? {
            driver_id: assignedDriverId,
            driver_name: assignedDriverRow.driver_name ?? null,
            driver_code: assignedDriverRow.driver_code ?? null,
            mobile: assignedDriverRow.mobile ?? null,
            license_number: assignedDriverRow.license_number ?? null,
            license_expiry: assignedDriverRow.license_expiry ?? null,
            license_class: assignedDriverRow.license_class ?? null,
            status: assignedDriverRow.status ?? null,
            transport_owner_id: assignedDriverRow.transport_owner_id ?? null,
            source: rawVehicle.driver ? 'vehicle' : (readiness.driver_source || 'trip'),
            isSelfDriver,
          }
        : null;

      const matrix = Array.isArray(readiness.document_matrix) ? readiness.document_matrix : [];
      const docCounts = { valid: 0, expiring: 0, expired: 0, missing: 0 };
      for (const doc of matrix) {
        const key = String(doc?.status || '').toLowerCase();
        if (key === 'valid') docCounts.valid += 1;
        else if (key === 'expiring' || key === 'expiring_soon') docCounts.expiring += 1;
        else if (key === 'expired') docCounts.expired += 1;
        else if (key === 'missing' || key === 'not_recorded') docCounts.missing += 1;
      }

      const driverName = rawVehicle.driver
        ? (rawVehicle.driver.driver_name || null)
        : (reconciledDriver?.driver_name ?? null);

      const { driver: _driverRelation, ...vehicleScalars } = rawVehicle;

      const driverId = rawVehicle.driver_id ?? assignedDriverId;
      const driverPhone = rawVehicle.driver?.mobile ?? reconciledDriver?.mobile ?? null;

      return {
        ...vehicleScalars,
        // camelCase API contract aliases (additive; snake_case kept for existing callers)
        vehicleId: rawVehicle.vehicle_id,
        vehicleNumber: rawVehicle.vehicle_number,
        vehicleType: rawVehicle.vehicle_type,
        vehicleName: rawVehicle.vehicle_name ?? null,
        capacityKg: rawVehicle.capacity_kg ?? null,
        capacityVolume: rawVehicle.capacity_volume ?? null,
        currentStatus: rawVehicle.current_status ?? null,
        isAvailable: rawVehicle.is_available ?? null,
        isVerified: rawVehicle.is_verified ?? null,
        registrationDate: rawVehicle.registration_date ?? null,
        insuranceExpiry: rawVehicle.insurance_expiry ?? null,
        permitExpiry: rawVehicle.permit_expiry ?? null,
        pollutionExpiry: rawVehicle.pollution_expiry ?? null,
        taxExpiry: rawVehicle.tax_expiry ?? null,
        fitnessExpiry: rawVehicle.fitness_expiry ?? null,
        createdAt: rawVehicle.created_at ?? null,
        updatedAt: rawVehicle.updated_at ?? null,
        ownerId: owner.owner_id,
        ownerName: owner.owner_name ?? null,
        ownerCompany: owner.company_name ?? null,
        ownerMobile: owner.mobile ?? null,
        ownerPhone: owner.mobile ?? null,
        ownerType: owner.owner_type ?? null,
        owner_id: rawVehicle.owner_id,
        owner_name: owner.owner_name ?? null,
        owner_company: owner.company_name ?? null,
        owner_mobile: owner.mobile ?? null,
        owner_phone: owner.mobile ?? null,
        owner_type: owner.owner_type ?? null,
        driverId,
        driverName,
        driverPhone,
        driverMobile: driverPhone,
        driverCode: rawVehicle.driver?.driver_code ?? reconciledDriver?.driver_code ?? null,
        driverStatus: rawVehicle.driver?.status ?? null,
        driverLicenseNumber: rawVehicle.driver?.license_number ?? null,
        driverLicenseExpiry: rawVehicle.driver?.license_expiry ?? null,
        driverLicenseClass: rawVehicle.driver?.license_class ?? null,
        driverOwnerId: rawVehicle.driver?.transport_owner_id ?? null,
        driver_id: driverId,
        driver_name: driverName,
        driver_phone: driverPhone,
        driver_mobile: driverPhone,
        driver_code: rawVehicle.driver?.driver_code ?? reconciledDriver?.driver_code ?? null,
        driver_status: rawVehicle.driver?.status ?? null,
        driver_license_number: rawVehicle.driver?.license_number ?? null,
        driver_license_expiry: rawVehicle.driver?.license_expiry ?? null,
        driver_license_class: rawVehicle.driver?.license_class ?? null,
        driver_owner_id: rawVehicle.driver?.transport_owner_id ?? null,
        readiness,
        readinessState: readiness.state,
        readinessLabel: readiness.state_label,
        readinessReasons: readiness.readiness_reasons,
        readiness_state: readiness.state,
        readiness_label: readiness.state_label,
        readiness_reasons: readiness.readiness_reasons,
        canHire: readiness.state === 'READY_TO_HIRE' && readiness.canHire === true && readiness.hireBlockers.length === 0,
        hireBlockers: readiness.hireBlockers,
        hireWarnings: readiness.hireWarnings,
        warnings: readiness.warnings,
        blocking_reasons: readiness.blocking_reasons,
        blockingReasons: readiness.blocking_reasons,
        driverMissingOnTrip: readiness.driverMissingOnTrip,
        driver_missing_on_trip: readiness.driverMissingOnTrip,
        reconciled_driver: reconciledDriver,
        reconciledDriver,
        driver_source: readiness.driver_source,
        driverSource: readiness.driver_source,
        gate: readiness.gate,
        active_trip: activeTrip,
        activeTrip,
        activeTripId: activeTrip?.trip_id ?? null,
        active_trip_id: activeTrip?.trip_id ?? null,
        document_matrix: matrix,
        documentMatrix: matrix,
        documents: readiness.documents,
        documents_status: readiness.documents_status,
        documentsStatus: readiness.documents_status,
        fleet_documents_status: readiness.documents_status,
        doc_alert: readiness.doc_alert,
        docAlert: readiness.doc_alert,
        document_summary: {
          aggregate_status: readiness.documents_status,
          total: matrix.length || 5,
          valid: docCounts.valid,
          expiring: docCounts.expiring,
          expired: docCounts.expired,
          missing: docCounts.missing,
        },
        documentSummary: {
          aggregate_status: readiness.documents_status,
          total: matrix.length || 5,
          valid: docCounts.valid,
          expiring: docCounts.expiring,
          expired: docCounts.expired,
          missing: docCounts.missing,
        },
        documentStatusSummary: docCounts,
        missing_fields: readiness.missing_fields,
        missingFields: readiness.missing_fields,
        missing: readiness.missing,
        assignedDriver,
        isSameOwnerMatch: readiness.state === 'NEEDS_DRIVER'
          && Boolean(matchOwnerIds && matchOwnerIds.has(owner.owner_id)),
      };
    };

    const enrichedOwners = (dataset.owners || []).map((owner) => {
      const ownerMobile = normalizeMobile(owner.mobile);
      const ownerDrivers = ownerDriversByOwner.get(owner.owner_id) || [];
      const mobileDrivers = driversByMobile.get(ownerMobile) || [];
      const isDriverOwner = String(owner.owner_type || '').toUpperCase() === 'DRIVER_OWNER';

      const selfByFk = ownerDrivers.filter(
        (d) => ownerMobile && normalizeMobile(d.mobile) === ownerMobile
      );
      const selfMobile = mobileDrivers.filter(
        (d) => d.transport_owner_id == null || Number(d.transport_owner_id) === Number(owner.owner_id)
      );

      let profile = null;
      let driverLinkSource = 'NONE';
      if (selfByFk.length > 0) {
        profile = selfByFk[0];
        driverLinkSource = 'FK';
      } else if (selfMobile.length > 0) {
        const preferred = selfMobile.find((d) => d.transport_owner_id == null) || selfMobile[0];
        profile = preferred;
        driverLinkSource = preferred.transport_owner_id != null
          && Number(preferred.transport_owner_id) === Number(owner.owner_id)
          ? 'FK'
          : 'MOBILE_MATCH';
      } else if (ownerDrivers.length > 0) {
        profile = ownerDrivers[0];
        driverLinkSource = 'FK';
      }

      const mobileConflict = (!profile && mobileDrivers.length > 0) ? mobileDrivers[0] : null;
      const driverProfile = profile
        ? {
            ...profile,
            link_source: driverLinkSource,
            is_self_driver: Boolean(ownerMobile && normalizeMobile(profile.mobile) === ownerMobile),
          }
        : null;

      const enrichedVehicles = (vehiclesByOwner.get(owner.owner_id) || []).map((v) =>
        enrichVehicle(v, owner, ownerMobile, driverProfile, isDriverOwner)
      );

      const vehicleSummary = {
        total: enrichedVehicles.length,
        readyToHire: 0,
        needsDriver: 0,
        docAlert: 0,
        onTrip: 0,
        inactive: 0,
        actionNeeded: 0,
        sameOwnerMatches: 0,
      };
      for (const v of enrichedVehicles) {
        if (v.readiness_state === 'READY_TO_HIRE') vehicleSummary.readyToHire += 1;
        else if (v.readiness_state === 'NEEDS_DRIVER') vehicleSummary.needsDriver += 1;
        else if (v.readiness_state === 'DOC_ALERT') vehicleSummary.docAlert += 1;
        else if (v.readiness_state === 'ON_TRIP') vehicleSummary.onTrip += 1;
        else if (v.readiness_state === 'INACTIVE') vehicleSummary.inactive += 1;
        if (['NEEDS_DRIVER', 'DOC_ALERT', 'INACTIVE'].includes(v.readiness_state)) {
          vehicleSummary.actionNeeded += 1;
        }
        if (v.isSameOwnerMatch) vehicleSummary.sameOwnerMatches += 1;
      }

      // Drivers linked to this owner (FK drivers + self profile derived from a
      // normalised mobile match). Used for the table's paired/free summary and
      // aggregated DL compliance.
      const linkedDriversById = new Map();
      for (const d of ownerDrivers) {
        if (d?.driver_id != null) linkedDriversById.set(Number(d.driver_id), d);
      }
      if (driverProfile?.driver_id != null) {
        const id = Number(driverProfile.driver_id);
        linkedDriversById.set(id, { ...(linkedDriversById.get(id) || {}), ...driverProfile });
      }

      const pairedDriverIds = new Set();
      const ownedVehicleIds = new Set(enrichedVehicles.map((v) => Number(v.vehicle_id)));
      for (const v of enrichedVehicles) {
        const assignedId = v.assignedDriver?.driver_id ?? v.driver_id ?? null;
        if (assignedId != null) pairedDriverIds.add(Number(assignedId));
      }
      for (const d of linkedDriversById.values()) {
        if (d.current_vehicle_id != null && ownedVehicleIds.has(Number(d.current_vehicle_id))) {
          pairedDriverIds.add(Number(d.driver_id));
        }
      }
      const linkedDrivers = Array.from(linkedDriversById.values());
      const activeDrivers = linkedDrivers.filter(
        (d) => String(d.status || 'active').toLowerCase() !== 'inactive'
      );
      const driverSummary = {
        total: activeDrivers.length,
        paired: activeDrivers.filter((d) => pairedDriverIds.has(Number(d.driver_id))).length,
        free: 0,
        selfLinked: Boolean(driverProfile?.is_self_driver),
      };
      driverSummary.free = Math.max(0, driverSummary.total - driverSummary.paired);

      // Aggregate vehicle documents + linked driver DL compliance.
      const docCounts = { valid: 0, expiring: 0, expired: 0, missing: 0 };
      for (const v of enrichedVehicles) {
        const matrix = Array.isArray(v.document_matrix) ? v.document_matrix : [];
        for (const doc of matrix) {
          const key = String(doc?.status || '').toLowerCase();
          if (key === 'valid') docCounts.valid += 1;
          else if (key === 'expiring' || key === 'expiring_soon') docCounts.expiring += 1;
          else if (key === 'expired') docCounts.expired += 1;
          else if (key === 'missing' || key === 'not_recorded') docCounts.missing += 1;
        }
      }
      const dlCounts = { valid: 0, expiring: 0, expired: 0, missing: 0 };
      for (const d of linkedDrivers) {
        const dl = fleetReadiness.evaluateDl(d, now);
        if (dl.status === 'VALID') dlCounts.valid += 1;
        else if (dl.status === 'EXPIRING_SOON') dlCounts.expiring += 1;
        else if (dl.status === 'EXPIRED') dlCounts.expired += 1;
        else dlCounts.missing += 1;
      }
      const driverProfileDl = driverProfile ? fleetReadiness.evaluateDl(driverProfile, now) : null;
      const complianceCounts = {
        valid: docCounts.valid + dlCounts.valid,
        expiring: docCounts.expiring + dlCounts.expiring,
        expired: docCounts.expired + dlCounts.expired,
        missing: docCounts.missing + dlCounts.missing,
        documents: docCounts,
        dl: dlCounts,
      };
      let complianceStatus = 'none';
      let complianceLabel = 'No docs';
      if (complianceCounts.expired > 0) {
        complianceStatus = 'expired';
        complianceLabel = `${complianceCounts.expired} expired`;
      } else if (complianceCounts.missing > 0) {
        complianceStatus = 'missing';
        complianceLabel = 'Missing docs';
      } else if (complianceCounts.expiring > 0) {
        complianceStatus = 'expiring';
        complianceLabel = `${complianceCounts.expiring} expiring`;
      } else if (complianceCounts.valid > 0) {
        complianceStatus = 'valid';
        complianceLabel = 'All valid';
      }
      const complianceSummary = {
        status: complianceStatus,
        label: complianceLabel,
        counts: complianceCounts,
      };

      const isSelfPaired = Boolean(
        isDriverOwner
        && driverProfile
        && enrichedVehicles.some((v) => {
          const assignedId = v.assignedDriver?.driver_id ?? v.driver_id ?? null;
          return Boolean(v.assignedDriver?.isSelfDriver)
            || (assignedId != null && Number(assignedId) === Number(driverProfile.driver_id));
        })
      );

      const anyUnassignedVehicle = enrichedVehicles.some((v) => !v.readiness?.has_driver);
      const anyDriverMissingOnTrip = enrichedVehicles.some((v) => Boolean(v.driverMissingOnTrip));
      const anyMissingSize = enrichedVehicles.some(
        (v) => Boolean(v.readiness?.missing_capacity) || !(Number(v.capacity_kg) > 0)
      );
      const anyExpiredDocs = docCounts.expired > 0;
      const anyExpiredDl = dlCounts.expired > 0 || driverProfileDl?.status === 'EXPIRED';

      const needsPairing = Boolean(
        anyUnassignedVehicle
        || anyDriverMissingOnTrip
        || (isDriverOwner && !isSelfPaired)
      );
      const docDlAlert = Boolean(anyMissingSize || anyExpiredDocs || anyExpiredDl);
      const actionNeeded = Boolean(needsPairing || docDlAlert);
      const hasSelfPairMatch = Boolean(vehicleSummary.sameOwnerMatches > 0 || isSelfPaired);
      const hasReadyVehicle = enrichedVehicles.some((v) => v.readiness_state === 'READY_TO_HIRE');
      const hasOnTripVehicle = enrichedVehicles.some((v) => v.readiness_state === 'ON_TRIP');
      const hasDocAlertVehicle = enrichedVehicles.some((v) => v.readiness_state === 'DOC_ALERT');
      const multiVehicle = enrichedVehicles.length >= 2;

      let driverOwnerStatus = null;
      if (isDriverOwner) {
        if (anyExpiredDl) driverOwnerStatus = 'DL_EXPIRED';
        else if (isSelfPaired) driverOwnerStatus = 'SELF_PAIRED';
        else driverOwnerStatus = 'UNPAIRED';
      }

      const payable = payables.available
        ? (payables.byOwner.get(Number(owner.owner_id)) || null)
        : null;
      const kycStatus = persistedKycStatusOf(owner);

      return {
        ...owner,
        // camelCase API contract aliases (additive; snake_case kept for existing callers)
        ownerId: owner.owner_id,
        ownerCode: owner.owner_code ?? null,
        ownerName: owner.owner_name ?? null,
        companyName: owner.company_name ?? null,
        alternateMobile: owner.alternate_mobile ?? null,
        gstNumber: owner.gst_number ?? null,
        panNumber: owner.pan_number ?? null,
        bankName: owner.bank_name ?? null,
        bankAccount: owner.bank_account ?? null,
        bankIfsc: owner.bank_ifsc ?? null,
        upiId: owner.upi_id ?? null,
        ownerType: owner.owner_type ?? null,
        isActive: owner.is_active ?? null,
        createdAt: owner.created_at ?? null,
        updatedAt: owner.updated_at ?? null,
        deletedAt: owner.deleted_at ?? null,
        kycStatus,
        kycStatusAvailable: kycStatus != null,
        vehicleCount: enrichedVehicles.length,
        vehiclesCount: enrichedVehicles.length,
        drivers: ownerDrivers,
        vehicles: enrichedVehicles,
        isDriverOwner,
        ownerCategory: isDriverOwner ? 'DRIVER_OWNER' : 'FLEET_OWNER',
        driverProfile,
        driverLinkSource,
        driverLinkConflict: mobileConflict
          ? {
              driver_id: mobileConflict.driver_id ?? null,
              driver_name: mobileConflict.driver_name ?? null,
              transport_owner_id: mobileConflict.transport_owner_id ?? null,
              note: 'A driver with the same mobile is linked to another owner; not treated as this owner’s driver link.',
            }
          : null,
        driverLinkLabel: driverLinkSource === 'FK'
          ? 'Driver linked (FK)'
          : driverLinkSource === 'MOBILE_MATCH'
            ? 'Linked by mobile — verify'
            : 'No driver link',
        isSelfDriverOwner: Boolean(driverProfile?.is_self_driver),
        isSelfPaired,
        selfPaired: isSelfPaired,
        driverOwnerStatus,
        driverSummary,
        driverDlStatus: driverProfileDl?.status || null,
        driverDlExpiry: driverProfileDl?.expiry_day || null,
        complianceSummary,
        vehicleSummary,
        actionFlags: {
          needsPairing,
          docDlAlert,
          missingSize: anyMissingSize,
          expiredDocs: anyExpiredDocs,
          expiredDl: anyExpiredDl,
          driverMissingTrip: anyDriverMissingOnTrip,
          actionNeeded,
          hasReadyVehicle,
          hasOnTripVehicle,
          hasDocAlertVehicle,
          multiVehicle,
          selfPairMatch: hasSelfPairMatch,
        },
        actionNeeded,
        needsPairing,
        docDlAlert,
        missingSize: anyMissingSize,
        expiredDocs: anyExpiredDocs,
        expiredDl: anyExpiredDl,
        driverMissingOnTrip: anyDriverMissingOnTrip,
        hasSelfPairMatch,
        hasReadyVehicle,
        hasOnTripVehicle,
        hasDocAlertVehicle,
        multiVehicle,
        // Honest null when the finance ledger is unavailable — never a fake ₹0/Settled.
        payableDue: payables.available ? (payable ? payable.balance : 0) : null,
        payableBalance: payables.available ? (payable ? payable.balance : 0) : null,
        payableDirection: payables.available ? (payable ? payable.direction : 'SETTLED') : null,
        payableSummary: payables.available ? payable : null,
        payableAvailable: payables.available,
      };
    });

    /* ── DB-wide summary metrics (computed from every owner/vehicle) ─────── */
    let readyToHireVehicles = 0;
    let needsDriverVehicles = 0;
    let docAlertVehicles = 0;
    let onTripVehicles = 0;
    let inactiveVehicles = 0;
    let sameOwnerMatches = 0;
    let needPairingOwners = 0;
    let docDlAlertOwners = 0;
    let actionNeededOwners = 0;
    let missingSizeOwners = 0;
    let driverMissingTripOwners = 0;
    let readyToHireOwners = 0;
    let onTripOwners = 0;
    let docAlertOwners = 0;
    let multiVehicleOwners = 0;
    let selfPairOwners = 0;
    let ownersWithVehicles = 0;
    let driverSelfPairedOwners = 0;
    let driverUnpairedOwners = 0;
    let driverOwnersWithValidDl = 0;

    for (const owner of enrichedOwners) {
      if (!owner.isDriverOwner) {
        // fleet count handled below
      } else {
        if (owner.isSelfPaired) driverSelfPairedOwners += 1;
        else driverUnpairedOwners += 1;
        if (owner.driverDlStatus === 'VALID' || owner.driverDlStatus === 'EXPIRING_SOON') {
          driverOwnersWithValidDl += 1;
        }
      }
      if (owner.vehicles.length > 0) ownersWithVehicles += 1;
      if (owner.needsPairing) needPairingOwners += 1;
      if (owner.docDlAlert) docDlAlertOwners += 1;
      if (owner.actionNeeded) actionNeededOwners += 1;
      if (owner.missingSize) missingSizeOwners += 1;
      if (owner.driverMissingOnTrip) driverMissingTripOwners += 1;
      if (owner.hasReadyVehicle) readyToHireOwners += 1;
      if (owner.hasOnTripVehicle) onTripOwners += 1;
      if (owner.hasDocAlertVehicle) docAlertOwners += 1;
      if (owner.multiVehicle) multiVehicleOwners += 1;
      if (owner.hasSelfPairMatch) selfPairOwners += 1;

      for (const v of owner.vehicles) {
        if (v.readiness_state === 'READY_TO_HIRE') readyToHireVehicles += 1;
        else if (v.readiness_state === 'NEEDS_DRIVER') needsDriverVehicles += 1;
        else if (v.readiness_state === 'DOC_ALERT') docAlertVehicles += 1;
        else if (v.readiness_state === 'ON_TRIP') onTripVehicles += 1;
        else if (v.readiness_state === 'INACTIVE') inactiveVehicles += 1;
        if (v.isSameOwnerMatch) sameOwnerMatches += 1;
      }
    }

    const totalOwners = enrichedOwners.length;
    const driverOwners = enrichedOwners.filter((o) => o.isDriverOwner).length;
    const fleetOwners = totalOwners - driverOwners;
    const ownedVehicles = enrichedOwners.reduce((sum, owner) => sum + owner.vehicles.length, 0);
    const ownerlessVehiclesCount = Number(dataset.ownerlessVehiclesCount) || 0;
    const cities = Array.from(new Set(
      enrichedOwners
        .map((owner) => String(owner.city || '').trim())
        .filter(Boolean)
    )).sort((a, b) => a.localeCompare(b, 'en', { sensitivity: 'base' }));

    const pendingApplicationsCount = Number(dataset.pendingApplicationsCount) || 0;
    const payableDueAmount = payables.available ? Number(payables.summary?.payable || 0) : null;
    const summary = {
      total: totalOwners,
      totalOwners,
      totalOwnerCount: totalOwners,
      fleetOwners,
      driverOwners,
      driverSelfPairedOwners,
      driverUnpairedOwners,
      driverOwnersWithValidDl,
      ownedVehicles,
      cities,
      readyToHire: readyToHireVehicles,
      // Action Needed KPI is owner-level (union of pairing, doc/DL, size and
      // driver-missing-on-trip signals) as requested by the console design.
      actionNeeded: actionNeededOwners,
      actionNeededVehicles: needsDriverVehicles + docAlertVehicles + inactiveVehicles,
      sameOwnerMatches,
      // Honest null when the ledger is unavailable; never report a fake ₹0.
      payableDue: payableDueAmount,
      payableLedgerAvailable: payables.available,
      pendingSettlements: payables.available ? Number(payables.summary?.pending_count || 0) : null,
      // Owner-level action breakdown
      needPairingOwners,
      docDlAlertOwners,
      missingSizeOwners,
      driverMissingTripOwners,
      // Supporting canonical vehicle facets
      onTrip: onTripVehicles,
      needsDriver: needsDriverVehicles,
      docAlert: docAlertVehicles,
      inactive: inactiveVehicles,
      // Additional DB-wide owner facets for chips / reconciliation
      ownersWithVehicles,
      readyToHireOwners,
      onTripOwners,
      docAlertOwners,
      multiVehicleOwners,
      selfPairOwners,
      ownerlessVehiclesCount,
      // Explicit DB-wide console contract keys (also kept as short aliases
      // above for existing consumers).
      fleetOwnersCount: fleetOwners,
      driverOwnersCount: driverOwners,
      ownedVehiclesCount: ownedVehicles,
      multiVehicleOwnersCount: multiVehicleOwners,
      driverOwnersWithValidDlCount: driverOwnersWithValidDl,
      readyToHireCount: readyToHireVehicles,
      onTripCount: onTripVehicles,
      needsDriverCount: needsDriverVehicles,
      docAlertCount: docAlertVehicles,
      inactiveCount: inactiveVehicles,
      pendingPayableTotal: payableDueAmount,
      pendingApplicationsCount,
      sameOwnerMatchesCount: sameOwnerMatches,
      payableAsOf: payables.asOf || null,
      payableVendors: payables.available ? Number(payables.summary?.vendors || 0) : null,
      payableLedgerAvailableFlag: payables.available,
      kycFieldAvailable: false,
    };

    /* ── Filtering / sorting / pagination over the full owner set ────────── */
    const rawFilters = filters || {};
    const resolvedFilters = resolveOwnerConsoleFilters(rawFilters);
    const {
      search,
      statusFilter,
      cityFilter,
      stateFilter,
      explicitType,
      chip,
      groupRaw,
      sortByRaw,
      sortOrder,
      page: requestedPage,
      limit: requestedLimit,
    } = resolvedFilters;
    const truthy = (v) => v === true || ['true', '1', 'yes'].includes(String(v ?? '').toLowerCase());

    const searchNeedle = search.toLowerCase();
    // Only treat the query as a phone number when it is digits/punctuation;
    // otherwise extracting digits from names like "P7 Owner SEP3" would match
    // unrelated mobile numbers containing "73".
    const searchIsPhone = Boolean(search) && /^[+\d\s().-]+$/.test(search) && /\d{2,}/.test(search);
    const searchDigits = searchIsPhone ? search.replace(/\D/g, '') : '';
    const searchPlate = search && !/\s/.test(search)
      ? search.toUpperCase().replace(/[^A-Z0-9]/g, '')
      : '';

    const ownerMatchesSearch = (owner) => {
      if (!search) return true;
      const haystack = [
        owner.owner_code,
        owner.owner_name,
        owner.company_name,
        owner.mobile,
        owner.alternate_mobile,
        owner.email,
        owner.city,
        owner.state,
        owner.owner_type,
        owner.pan_number,
        owner.gst_number,
      ]
        .filter((v) => v != null)
        .map((v) => String(v).toLowerCase());
      if (haystack.some((v) => v.includes(searchNeedle))) return true;
      if (searchDigits) {
        const mobileHit = [owner.mobile, owner.alternate_mobile].some(
          (m) => m != null && normalizeMobile(m).includes(searchDigits)
        );
        if (mobileHit) return true;
      }
      if (searchPlate) {
        const plateHit = owner.vehicles.some(
          (v) => String(v.vehicle_number || '').toUpperCase().replace(/[^A-Z0-9]/g, '').includes(searchPlate)
        );
        if (plateHit) return true;
      }
      const driverHit = (owner.drivers || []).some((d) => {
        const fields = [d.driver_name, d.driver_code, d.mobile, d.license_number]
          .filter((v) => v != null)
          .map((v) => String(v).toLowerCase());
        if (fields.some((v) => v.includes(searchNeedle))) return true;
        if (searchDigits && normalizeMobile(d.mobile).includes(searchDigits)) return true;
        return false;
      });
      if (driverHit) return true;
      // Vehicle-assigned driver identity (including DL) is searchable too.
      return owner.vehicles.some((v) => {
        const fields = [
          v.assignedDriver?.driver_name,
          v.assignedDriver?.driver_code,
          v.assignedDriver?.mobile,
          v.assignedDriver?.license_number,
          v.driver_name,
          v.driver_phone,
          v.driver_license_number,
        ]
          .filter((value) => value != null)
          .map((value) => String(value).toLowerCase());
        if (fields.some((value) => value.includes(searchNeedle))) return true;
        if (searchDigits) {
          const mobile = normalizeMobile(v.assignedDriver?.mobile ?? v.driver_phone);
          if (mobile && mobile.includes(searchDigits)) return true;
        }
        return false;
      });
    };

    const filteredOwners = enrichedOwners.filter((owner) => {
      if (search && !ownerMatchesSearch(owner)) return false;
      if (statusFilter) {
        const ownerStatus = String(owner.status || '').toLowerCase();
        if (statusFilter === 'pending_kyc') {
          if (!['pending', 'pending_kyc', 'kyc_pending'].includes(ownerStatus)) return false;
        } else if (ownerStatus !== statusFilter) {
          return false;
        }
      }
      if (explicitType && String(owner.owner_type || '').toUpperCase() !== explicitType) return false;
      if (groupRaw === 'fleet' && owner.isDriverOwner) return false;
      if (groupRaw === 'driver' && !owner.isDriverOwner) return false;
      if (cityFilter && !String(owner.city || '').toLowerCase().includes(cityFilter)) return false;
      if (stateFilter && !String(owner.state || '').toLowerCase().includes(stateFilter)) return false;

      if (chip === 'has_vehicles' || truthy(rawFilters.has_vehicles)) {
        if (!(owner.vehicles.length > 0)) return false;
      }
      if (chip === 'action_needed' || truthy(rawFilters.action_needed)) {
        if (!owner.actionNeeded) return false;
      }
      if (chip === 'multi_vehicle' || chip === 'multi_vehicle_2plus' || truthy(rawFilters.multi_vehicle)) {
        if (!owner.multiVehicle) return false;
      }
      if (chip === 'ready_to_hire' || chip === 'has_ready_vehicle' || truthy(rawFilters.ready_to_hire) || truthy(rawFilters.has_ready_vehicle)) {
        if (!owner.hasReadyVehicle) return false;
      }
      if (chip === 'needs_driver' || truthy(rawFilters.needs_driver)) {
        if (!owner.needsPairing) return false;
      }
      if (chip === 'self_pair' || truthy(rawFilters.self_pair)) {
        if (!owner.hasSelfPairMatch) return false;
      }
      if (chip === 'on_trip' || truthy(rawFilters.on_trip)) {
        if (!owner.hasOnTripVehicle) return false;
      }
      if (
        chip === 'doc_alert'
        || chip === 'doc_kyc_alert'
        || chip === 'doc_dl_alert'
        || truthy(rawFilters.doc_alert)
        || truthy(rawFilters.doc_kyc_alert)
      ) {
        const statusKey = String(owner.status || '').toLowerCase();
        const kycAlert = statusKey !== 'active';
        if (!owner.docDlAlert && !kycAlert) return false;
      }
      if (
        chip === 'payable_due'
        || chip === 'pending_payable'
        || truthy(rawFilters.payable_due)
        || truthy(rawFilters.pending_payable)
      ) {
        if (!owner.payableAvailable || !(Number(owner.payableDue) > 0)) return false;
      }
      return true;
    });

    const dir = sortOrder === 'asc' ? 1 : -1;
    const numericCompare = (a, b) => (a === b ? 0 : a < b ? -1 : 1);
    const textCompare = (a, b) => String(a || '').localeCompare(String(b || ''), 'en', { numeric: true, sensitivity: 'base' });
    const dateValue = (v) => {
      if (!v) return 0;
      const t = new Date(v).getTime();
      return Number.isNaN(t) ? 0 : t;
    };

    const sortedOwners = [...filteredOwners].sort((a, b) => {
      let cmp = 0;
      if (sortByRaw === 'vehicles') {
        cmp = numericCompare(a.vehicles.length, b.vehicles.length);
        if (cmp === 0) cmp = textCompare(a.owner_name, b.owner_name);
      } else if (sortByRaw === 'owner_name' || sortByRaw === 'name') {
        cmp = textCompare(a.owner_name || a.company_name, b.owner_name || b.company_name);
      } else if (sortByRaw === 'owner_code') {
        cmp = textCompare(a.owner_code, b.owner_code);
      } else if (sortByRaw === 'city') {
        cmp = textCompare(a.city, b.city);
      } else if (sortByRaw === 'state') {
        cmp = textCompare(a.state, b.state);
      } else if (sortByRaw === 'status') {
        cmp = textCompare(a.status, b.status);
      } else if (
        sortByRaw === 'payable'
        || sortByRaw === 'pending_payable'
        || sortByRaw === 'payable_due'
      ) {
        const payableA = a.payableAvailable ? Number(a.payableDue) || 0 : -1;
        const payableB = b.payableAvailable ? Number(b.payableDue) || 0 : -1;
        cmp = numericCompare(payableA, payableB);
        if (cmp === 0) cmp = numericCompare(a.vehicles.length, b.vehicles.length);
        if (cmp === 0) cmp = textCompare(a.owner_name || a.company_name, b.owner_name || b.company_name);
      } else {
        cmp = numericCompare(dateValue(a.created_at), dateValue(b.created_at));
      }
      if (cmp === 0) cmp = numericCompare(Number(a.owner_id), Number(b.owner_id));
      return cmp * dir;
    });

    const { page: parsedPage, limit: take, skip } = parsePagination(
      { page: requestedPage, limit: requestedLimit },
      { defaultLimit: 20, maxLimit: 100 }
    );
    const totalFiltered = sortedOwners.length;
    const visibleOwners = sortedOwners.slice(skip, skip + take);

    return {
      owners: visibleOwners,
      pagination: {
        page: parsedPage,
        limit: take,
        pageSize: take,
        total: totalFiltered,
        pages: Math.ceil(totalFiltered / take),
        totalPages: Math.ceil(totalFiltered / take),
      },
      summary,
      ownerlessVehiclesCount,
      meta: {
        generatedAt: now.toISOString(),
        driverLinkModel: 'drivers.transport_owner_id (FK) + owner_type role; MOBILE_MATCH is derived from normalized mobile only and never persisted',
        readinessSource: 'utils/fleetReadiness.computeVehicleReadiness + evaluateCanonicalHireGate',
        payableSource: 'FinanceReportingService.getProviderPayables (read-only)',
        summaryScope: 'DB-wide across all non-deleted vehicle owners',
        appliedFilters: {
          ...resolvedFilters.appliedFilters,
          // Echoed normalized filter state for the console/debugging contract.
          search: search || null,
          status: statusFilter || null,
          city: cityFilter || null,
          state: stateFilter || null,
          owner_group: groupRaw || null,
          owner_type: explicitType || null,
          chip: chip || null,
          sort_by: sortByRaw,
          sort_order: sortOrder,
        },
      },
    };
  }

  async updateOwner(ownerId, data) {
    const numericOwnerId = Number(ownerId);
    if (!Number.isInteger(numericOwnerId) || numericOwnerId <= 0) {
      throw validationError('Invalid vehicle owner ID');
    }

    const current = await this.repo.findById(numericOwnerId);
    if (!current || current.deleted_at) {
      throw this._notFound();
    }

    const updateData = {};
    for (const key of OWNER_UPDATE_FIELDS) {
      if (data[key] !== undefined) updateData[key] = data[key];
    }
    if (Object.keys(updateData).length === 0) {
      throw validationError('No valid fields provided for update');
    }

    const normalized = this._normalizeOwnerFields(updateData, { partial: true });

    if (normalized.status !== undefined) {
      const status = normalizeEnum(normalized.status, OWNER_STATUSES, null);
      if (!status) {
        throw validationError(`Invalid status. Must be one of: ${OWNER_STATUSES.join(', ')}`);
      }
      normalized.status = status;
      normalized.is_active = status === 'active';
    }

    if (normalized.mobile !== undefined) {
      const existing = await this.repo.findByMobile(normalized.mobile, numericOwnerId);
      if (existing) {
        throw conflictError(
          'VEHICLE_OWNER_ALREADY_EXISTS',
          'A vehicle owner with this mobile number already exists',
          {
            owner_id: existing.owner_id,
            owner_name: existing.owner_name,
            owner_code: existing.owner_code,
          }
        );
      }
    }

    // Compare alternate mobile against the effective primary mobile.
    const effectiveMobile = normalized.mobile !== undefined ? normalized.mobile : current.mobile;
    if (normalized.alternate_mobile && normalized.alternate_mobile === normalizeMobile(effectiveMobile)) {
      throw validationError('Alternate mobile number must be different from the primary mobile number');
    }

    normalized.updated_at = new Date();

    try {
      return await this.repo.update(numericOwnerId, normalized);
    } catch (error) {
      if (error.code === 'P2025') throw this._notFound();
      throw error;
    }
  }

  async deleteOwner(ownerId) {
    const numericOwnerId = Number(ownerId);
    if (!Number.isInteger(numericOwnerId) || numericOwnerId <= 0) {
      throw validationError('Invalid vehicle owner ID');
    }

    const owner = await this.repo.findById(numericOwnerId);
    if (!owner || owner.deleted_at) throw this._notFound();

    const deps = await this.repo.findDependencyCounts(numericOwnerId);
    if (deps.hasDependencies) {
      throw conflictError(
        'VEHICLE_OWNER_HAS_DEPENDENCIES',
        'This transport owner cannot be deleted while vehicles, drivers, applications or active trips are linked. Reassign them first.',
        deps
      );
    }

    return await this.repo.softDelete(numericOwnerId);
  }

  async toggleStatus(ownerId, status) {
    const numericOwnerId = Number(ownerId);
    if (!Number.isInteger(numericOwnerId) || numericOwnerId <= 0) {
      throw validationError('Invalid vehicle owner ID');
    }
    const normalizedStatus = normalizeEnum(status, OWNER_STATUSES, null);
    if (!normalizedStatus) {
      throw validationError(`Invalid status. Must be one of: ${OWNER_STATUSES.join(', ')}`);
    }

    const owner = await this.repo.findById(numericOwnerId);
    if (!owner || owner.deleted_at) throw this._notFound();

    try {
      return await this.repo.update(numericOwnerId, {
        status: normalizedStatus,
        is_active: normalizedStatus === 'active',
        updated_at: new Date(),
      });
    } catch (error) {
      if (error.code === 'P2025') throw this._notFound();
      throw error;
    }
  }

  async getOwnerStats() {
    return await this.repo.getOwnerStats();
  }

  async getOwnerBookings(ownerId, filters = {}) {
    return await this.repo.getOwnerBookings(ownerId, filters);
  }

  async getOwnerDrivers(ownerId, filters = {}) {
    return await this.repo.findDriversByOwnerId(ownerId, filters);
  }

  async getOwnerVehicles(ownerId, filters = {}) {
    return await this.repo.getOwnerVehicles(ownerId, filters);
  }

  async createOwnerVehicle(ownerId, data) {
    const numericOwnerId = Number(ownerId);
    if (!Number.isInteger(numericOwnerId) || numericOwnerId <= 0) {
      throw validationError('Invalid vehicle owner ID');
    }

    const vehicleFields = this._normalizeVehicleFields(data, { partial: false });

    const partnerId = data.partner_id ? Number.parseInt(data.partner_id, 10) : null;
    if (data.partner_id && (!Number.isInteger(partnerId) || partnerId <= 0)) {
      throw validationError('Valid partner_id is required when provided');
    }
    let driverId = data.driver_id ? Number.parseInt(data.driver_id, 10) : null;
    if (data.driver_id && (!Number.isInteger(driverId) || driverId <= 0)) {
      throw validationError('Valid driver_id is required when provided');
    }

    // Validate the owner before touching anything else.
    const owner = await this.repo.findById(numericOwnerId);
    if (!owner || owner.deleted_at) throw this._notFound();

    // Pre-flight duplicate check (repository re-checks inside the transaction).
    const existingVehicle = await this.repo.findVehicleByNumber(vehicleFields.vehicle_number);
    if (existingVehicle) {
      throw conflictError(
        'VEHICLE_ALREADY_EXISTS',
        'A vehicle with this number already exists',
        { vehicle_id: existingVehicle.vehicle_id }
      );
    }

    // Validate partner_id if provided
    if (partnerId) {
      const partner = await this.repo.findPartnerById(partnerId);
      if (!partner) {
        throw conflictError('PARTNER_NOT_FOUND', 'Partner not found');
      }
    }

    // Handle DRIVER_OWNER auto-assignment
    const assignOwnerDriver = data.assign_owner_driver === true || data.assign_owner_driver === 'true';
    if (assignOwnerDriver) {
      if (owner.owner_type !== 'DRIVER_OWNER') {
        throw validationError('assign_owner_driver is only valid for DRIVER_OWNER type owners');
      }

      const linkedDriver = await this.repo.findDriverByOwnerId(numericOwnerId);
      if (!linkedDriver || linkedDriver.length === 0) {
        throw validationError('No driver is linked to this DRIVER_OWNER. Link a driver first or set assign_owner_driver to false.');
      }

      driverId = linkedDriver[0].driver_id;
    }

    // Driver is REQUIRED for all vehicle types unless DRIVER_OWNER with auto-assignment
    if (!driverId) {
      throw validationError('Driver is required. Please select a driver or enable "Assign owner as the current driver" for DRIVER_OWNER type.');
    }

    const driver = await this.repo.findDriverById(driverId);
    if (!driver) {
      throw conflictError('DRIVER_NOT_FOUND', 'Driver not found');
    }
    if (driver.transport_owner_id !== numericOwnerId) {
      throw conflictError(
        'DRIVER_OWNER_MISMATCH',
        'Driver belongs to a different transport owner. Vehicle and driver must belong to the same owner.'
      );
    }

    const vehicleData = {
      ...vehicleFields,
      owner_id: numericOwnerId,
      partner_id: partnerId,
      driver_id: driverId,
      is_verified: false,
    };

    // Create vehicle and handle driver assignment atomically
    const vehicle = await this.repo.createOwnerVehicleWithDriver(numericOwnerId, vehicleData, driverId);

    return vehicle;
  }

  async getVehicleById(vehicleId) {
    const vehicle = await this.repo.findVehicleById(vehicleId);
    if (!vehicle) {
      const err = new Error('Vehicle not found');
      err.code = 'NOT_FOUND';
      throw err;
    }
    return vehicle;
  }

  async updateVehicle(vehicleId, data) {
    const numericVehicleId = Number(vehicleId);
    if (!Number.isInteger(numericVehicleId) || numericVehicleId <= 0) {
      throw validationError('Invalid vehicle ID');
    }

    const currentVehicle = await this.repo.findVehicleById(numericVehicleId);
    if (!currentVehicle) {
      const err = new Error('Vehicle not found');
      err.code = 'NOT_FOUND';
      throw err;
    }

    const updateData = {};
    for (const key of VEHICLE_UPDATE_FIELDS) {
      if (data[key] !== undefined) updateData[key] = data[key];
    }
    if (Object.keys(updateData).length === 0) {
      throw validationError('No valid fields provided for update');
    }

    const normalized = this._normalizeVehicleFields(updateData, { partial: true });
    let ownerChanged = false;

    // Mid-flight protection: while a vehicle is on an active trip, block
    // owner/vendor changes, driver unassignment/removal, and deactivation.
    // (A controlled driver swap is only allowed through the trip workflow.)
    const requestedOwnerId = data.owner_id !== undefined
      ? (data.owner_id ? Number.parseInt(data.owner_id, 10) : null)
      : undefined;
    const requestedDriverId = data.driver_id !== undefined
      ? (data.driver_id ? Number.parseInt(data.driver_id, 10) : null)
      : undefined;
    const ownerActuallyChanges = requestedOwnerId !== undefined
      && requestedOwnerId !== (currentVehicle.owner_id ?? null);
    const driverActuallyChanges = requestedDriverId !== undefined
      && requestedDriverId !== (currentVehicle.driver_id ?? null);
    const marksInactive = normalized.current_status === 'inactive';
    if (ownerActuallyChanges || driverActuallyChanges || marksInactive) {
      const protectedError = await canonicalHireGate.assertNotOnActiveTrip(db(), {
        vehicleId: numericVehicleId,
      });
      if (protectedError) throw protectedError;
    }

    // owner_id changes require dedicated validated flow
    if (data.owner_id !== undefined) {
      const newOwnerId = data.owner_id ? Number.parseInt(data.owner_id, 10) : null;

      if (newOwnerId !== currentVehicle.owner_id) {
        if (!newOwnerId || !Number.isInteger(newOwnerId) || newOwnerId <= 0) {
          throw validationError('Cannot remove vehicle owner through generic update');
        }
        await this.repo.updateVehicleOwnerValidated(numericVehicleId, newOwnerId);
        ownerChanged = true;
      }
    }

    // driver_id changes require owner consistency validation
    if (data.driver_id !== undefined) {
      const newDriverId = data.driver_id ? Number.parseInt(data.driver_id, 10) : null;
      if (data.driver_id && (!Number.isInteger(newDriverId) || newDriverId <= 0)) {
        throw validationError('Valid driver_id is required when provided');
      }

      if (!newDriverId) {
        await this.repo.removeDriverFromVehicle(numericVehicleId);
      } else {
        const driver = await this.repo.findDriverById(newDriverId);
        if (!driver) {
          throw conflictError('DRIVER_NOT_FOUND', 'Driver not found');
        }
        if (currentVehicle.owner_id && driver.transport_owner_id !== currentVehicle.owner_id) {
          throw conflictError(
            'DRIVER_OWNER_MISMATCH',
            'Driver belongs to a different transport owner. Vehicle and driver must belong to the same owner.'
          );
        }
        await this.repo.assignDriverToVehicle(numericVehicleId, newDriverId);
      }
    }

    // Re-check duplicate vehicle number if it is being changed.
    if (normalized.vehicle_number !== undefined) {
      const existing = await this.repo.findVehicleByNumber(normalized.vehicle_number, numericVehicleId);
      if (existing) {
        throw conflictError(
          'VEHICLE_ALREADY_EXISTS',
          'A vehicle with this number already exists',
          { vehicle_id: existing.vehicle_id }
        );
      }
    }

    if (Object.keys(normalized).length === 0 && !ownerChanged) {
      // owner/driver assignments above may still have changed something.
      if (data.owner_id === undefined && data.driver_id === undefined) {
        throw validationError('No valid fields provided for update');
      }
      return await this.repo.findVehicleById(numericVehicleId);
    }

    normalized.updated_at = new Date();

    try {
      return await this.repo.updateVehicle(numericVehicleId, normalized);
    } catch (error) {
      if (error.code === 'P2025') {
        const err = new Error('Vehicle not found');
        err.code = 'NOT_FOUND';
        throw err;
      }
      throw error;
    }
  }

  async assignDriverToVehicle(vehicleId, driverId) {
    return await this.repo.assignDriverToVehicle(vehicleId, driverId);
  }

  async removeDriverFromVehicle(vehicleId) {
    return await this.repo.removeDriverFromVehicle(vehicleId);
  }

  /**
   * Create a standalone vehicle (without owner).
   */
  async createStandaloneVehicle(data) {
    const vehicleFields = this._normalizeVehicleFields(data, { partial: false });

    const driverId = data.driver_id ? Number.parseInt(data.driver_id, 10) : null;
    if (data.driver_id && (!Number.isInteger(driverId) || driverId <= 0)) {
      throw validationError('Valid driver_id is required when provided');
    }

    const existingVehicle = await this.repo.findVehicleByNumber(vehicleFields.vehicle_number);
    if (existingVehicle) {
      throw conflictError(
        'VEHICLE_ALREADY_EXISTS',
        'A vehicle with this number already exists',
        { vehicle_id: existingVehicle.vehicle_id }
      );
    }

    const vehicleData = {
      ...vehicleFields,
      owner_id: null,
      partner_id: null,
      driver_id: driverId,
      is_verified: false,
    };

    // If driver_id is provided, validate driver exists
    if (vehicleData.driver_id) {
      const driver = await this.repo.findDriverById(vehicleData.driver_id);
      if (!driver) {
        throw conflictError('DRIVER_NOT_FOUND', 'Driver not found');
      }
    }

    return await this.repo.createStandaloneVehicle(vehicleData);
  }

  async getPartnerVehicles(partnerId, filters = {}) {
    return await this.repo.getPartnerVehicles(partnerId, filters);
  }
}

module.exports = VehicleOwnerService;
