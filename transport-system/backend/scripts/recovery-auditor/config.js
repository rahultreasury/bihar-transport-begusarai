/**
 * Recovery Auditor Configuration
 * Centralized environment variable definitions and validation
 */

const { URL } = require('url');

const SOURCE_NAMES = {
  RECOVERY_TEST: 'bihar-transport-recovery-test',
  SNAPSHOT: 'pre-finance-recovery-2026-11-03',
  PRODUCTION: 'production'
};

const REQUIRED_ENV_VARS = {
  RECOVERY_TEST: [
    'RECOVERY_TEST_DATABASE_URL',
    'RECOVERY_TEST_DIRECT_DATABASE_URL',
    'RECOVERY_TEST_DB_HOSTNAME'
  ],
  SNAPSHOT: [
    'SNAPSHOT_DATABASE_URL',
    'SNAPSHOT_DIRECT_DATABASE_URL',
    'SNAPSHOT_DB_HOSTNAME'
  ],
  PRODUCTION: [
    'AUDIT_DATABASE_URL',
    'PROD_DB_POOLED_HOSTNAME',
    'PROD_DB_DIRECT_HOSTNAME'
  ]
};

const FORBIDDEN_HOSTNAME = process.env.FORBIDDEN_DB_HOSTNAME;

const TARGET_ENQUIRY_IDS = [44, 45];
const EXPECTED_QUOTATION_SAVED_COUNT = 9;

const STATUS = {
  PASS: 'PASS',
  FAIL: 'FAIL',
  PARTIAL: 'PARTIAL',
  BLOCKED: 'BLOCKED'
};

function parseHostname(connectionUrl) {
  try {
    return new URL(connectionUrl).hostname.toLowerCase().replace(/\.$/, '');
  } catch {
    return null;
  }
}

function validateHostname(connectionUrl, expectedHostname, sourceName, sourceKey) {
  const actualHostname = parseHostname(connectionUrl);
  if (!actualHostname) {
    return { valid: false, reason: `Invalid connection URL for ${sourceName}` };
  }
  if (!expectedHostname) {
    return { valid: false, reason: `Expected hostname not configured for ${sourceName}` };
  }
  const expected = expectedHostname.toLowerCase().replace(/\.$/, '');
  if (actualHostname !== expected) {
    return { 
      valid: false, 
      reason: `${sourceName} hostname mismatch: expected ${expected}, got ${actualHostname}` 
    };
  }
  // Allow SNAPSHOT source to connect to the FORBIDDEN branch (that's its purpose)
  if (FORBIDDEN_HOSTNAME && actualHostname === FORBIDDEN_HOSTNAME.toLowerCase().replace(/\.$/, '') && sourceKey !== 'SNAPSHOT') {
    return { valid: false, reason: `${sourceName} points to FORBIDDEN snapshot branch` };
  }
  return { valid: true, hostname: actualHostname };
}

function getSourceConfig(sourceName) {
  const configs = {
    RECOVERY_TEST: {
      name: SOURCE_NAMES.RECOVERY_TEST,
      pooledUrl: process.env.RECOVERY_TEST_DATABASE_URL,
      directUrl: process.env.RECOVERY_TEST_DIRECT_DATABASE_URL,
      expectedHostname: process.env.RECOVERY_TEST_DB_HOSTNAME,
      requiredVars: REQUIRED_ENV_VARS.RECOVERY_TEST
    },
    SNAPSHOT: {
      name: SOURCE_NAMES.SNAPSHOT,
      pooledUrl: process.env.SNAPSHOT_DATABASE_URL,
      directUrl: process.env.SNAPSHOT_DIRECT_DATABASE_URL,
      expectedHostname: process.env.SNAPSHOT_DB_HOSTNAME,
      requiredVars: REQUIRED_ENV_VARS.SNAPSHOT
    },
    PRODUCTION: {
      name: SOURCE_NAMES.PRODUCTION,
      pooledUrl: process.env.AUDIT_DATABASE_URL,
      directUrl: null,
      expectedHostname: process.env.PROD_DB_POOLED_HOSTNAME,
      requiredVars: REQUIRED_ENV_VARS.PRODUCTION
    }
  };
  return configs[sourceName];
}

function checkRequiredEnvVars(sourceName) {
  const config = getSourceConfig(sourceName);
  const missing = config.requiredVars.filter(v => !process.env[v]);
  return {
    complete: missing.length === 0,
    missing
  };
}

module.exports = {
  SOURCE_NAMES,
  REQUIRED_ENV_VARS,
  FORBIDDEN_HOSTNAME,
  TARGET_ENQUIRY_IDS,
  EXPECTED_QUOTATION_SAVED_COUNT,
  STATUS,
  parseHostname,
  validateHostname,
  getSourceConfig,
  checkRequiredEnvVars
};