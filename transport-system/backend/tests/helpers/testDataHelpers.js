/**
 * testDataHelpers.js
 * Shared helpers for generating valid test data that passes DB constraints.
 * 
 * Mobile: 10 digits starting with 6-9 (^[6-9]\d{9}$)
 * Vehicle: Indian format ^[A-Z]{2}\d{1,2}[A-Z]{1,3}\d{4}$ (e.g., BR01AB1234)
 */

const STATES = ['BR', 'DL', 'MH', 'KA', 'TN', 'UP', 'GJ', 'RJ', 'PB', 'HR'];
const SERIES = ['AB', 'CD', 'EF', 'GH', 'JK', 'LM', 'NP', 'QR', 'ST', 'UV', 'WX', 'YZ'];

/**
 * Generate a valid Indian mobile number (10 digits, starts with 6-9)
 * @param {string} prefix - Optional prefix for uniqueness
 * @returns {string} Valid mobile number
 */
function generateMobile(prefix = '') {
  // Use first digit 6-9, then 9 more digits
  const firstDigit = '6789'[Math.floor(Math.random() * 4)];
  const remaining = Math.floor(Math.random() * 1e9).toString().padStart(9, '0');
  return `${firstDigit}${remaining}`;
}

/**
 * Generate a valid Indian vehicle number
 * Format: STATE(2) + DISTRICT(1-2) + SERIES(1-3) + NUMBER(4)
 * e.g., BR01AB1234, MH12XYZ5678
 * @param {string} prefix - Optional prefix for uniqueness
 * @returns {string} Valid vehicle number
 */
function generateVehicleNumber(prefix = '') {
  const state = STATES[Math.floor(Math.random() * STATES.length)];
  const district = String(Math.floor(Math.random() * 99) + 1).padStart(2, '0');
  const series = SERIES[Math.floor(Math.random() * SERIES.length)];
  const number = String(Math.floor(Math.random() * 10000)).padStart(4, '0');
  return `${state}${district}${series}${number}`;
}

/**
 * Generate a unique suffix for test isolation
 * @param {string} base - Base string
 * @returns {string} Unique suffix
 */
function uniqueSuffix(base = '') {
  return `${base}_${process.pid}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

/**
 * Generate valid user data for tests
 * @param {Object} overrides - Optional field overrides
 * @returns {Object} Valid user data
 */
function generateUserData(overrides = {}) {
  const suffix = uniqueSuffix('user');
  return {
    first_name: overrides.first_name || 'Test',
    last_name: overrides.last_name || 'User',
    email: overrides.email || `test.${suffix}@example.test`,
    phone: overrides.phone || generateMobile(),
    password_hash: overrides.password_hash || 'not-used',
    ...overrides,
  };
}

/**
 * Generate valid vehicle owner data for tests
 * @param {Object} overrides - Optional field overrides
 * @returns {Object} Valid vehicle owner data
 */
function generateVehicleOwnerData(overrides = {}) {
  const suffix = uniqueSuffix('owner');
  return {
    owner_name: overrides.owner_name || `Owner ${suffix}`,
    mobile: overrides.mobile || generateMobile(),
    owner_type: overrides.owner_type || 'TRANSPORT_COMPANY',
    ...overrides,
  };
}

/**
 * Generate valid driver data for tests
 * @param {Object} overrides - Optional field overrides
 * @returns {Object} Valid driver data
 */
function generateDriverData(overrides = {}) {
  const suffix = uniqueSuffix('driver');
  return {
    driver_name: overrides.driver_name || `Driver ${suffix}`,
    mobile: overrides.mobile || generateMobile(),
    transport_owner_id: overrides.transport_owner_id,
    user_id: overrides.user_id, // Required: connect to user
    is_available: overrides.is_available !== undefined ? overrides.is_available : true,
    status: overrides.status || 'available',
    ...overrides,
  };
}

/**
 * Generate valid transport vehicle data for tests
 * @param {Object} overrides - Optional field overrides
 * @returns {Object} Valid vehicle data
 */
function generateVehicleData(overrides = {}) {
  return {
    vehicle_number: overrides.vehicle_number || generateVehicleNumber(),
    vehicle_type: overrides.vehicle_type || 'TRUCK',
    owner_id: overrides.owner_id,
    is_available: overrides.is_available !== undefined ? overrides.is_available : true,
    current_status: overrides.current_status || 'available',
    ...overrides,
  };
}

/**
 * Generate valid trip data for tests
 * @param {Object} overrides - Optional field overrides
 * @returns {Object} Valid trip data
 */
function generateTripData(overrides = {}) {
  const suffix = uniqueSuffix('trip');
  return {
    trip_number: overrides.trip_number || `BTBT-${suffix}`,
    source_type: overrides.source_type || 'DIRECT',
    transport_owner_id: overrides.transport_owner_id,
    vehicle_id: overrides.vehicle_id,
    driver_id: overrides.driver_id,
    user_id: overrides.user_id,
    pickup_location: overrides.pickup_location || 'Begusarai',
    pickup_city: overrides.pickup_city || 'Begusarai',
    drop_location: overrides.drop_location || 'Patna',
    drop_city: overrides.drop_city || 'Patna',
    freight_amount: overrides.freight_amount || 50000,
    driver_payment: overrides.driver_payment || 0,
    status: overrides.status || 'IN_TRANSIT',
    trip_date: overrides.trip_date ? new Date(overrides.trip_date) : new Date(),
    ...overrides,
  };
}

module.exports = {
  generateMobile,
  generateVehicleNumber,
  uniqueSuffix,
  generateUserData,
  generateVehicleOwnerData,
  generateDriverData,
  generateVehicleData,
  generateTripData,
  STATES,
  SERIES,
};