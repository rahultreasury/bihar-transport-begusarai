/**
 * Recovery Auditor Database Connections
 * Creates separate read-only Prisma clients for each source with validation
 */

const { PrismaClient } = require('@prisma/client');
const { parseHostname, validateHostname, getSourceConfig, checkRequiredEnvVars, STATUS } = require('./config');

class SourceConnection {
  constructor(sourceKey, config) {
    this.sourceKey = sourceKey;
    this.config = config;
    this.client = null;
    this.status = STATUS.BLOCKED;
    this.identity = null;
    this.validation = null;
  }

  async connect() {
    const envCheck = checkRequiredEnvVars(this.sourceKey);
    if (!envCheck.complete) {
      this.status = STATUS.BLOCKED;
      this.validation = { valid: false, reason: `Missing env vars: ${envCheck.missing.join(', ')}` };
      return { success: false, reason: this.validation.reason };
    }

    const hostnameValidation = validateHostname(
      this.config.pooledUrl,
      this.config.expectedHostname,
      this.config.name,
      this.sourceKey
    );

    if (!hostnameValidation.valid) {
      this.status = STATUS.BLOCKED;
      this.validation = hostnameValidation;
      return { success: false, reason: hostnameValidation.reason };
    }

    this.validation = hostnameValidation;

    try {
      this.client = new PrismaClient({
        datasources: { db: { url: this.config.pooledUrl } },
        log: ['error'],
        errorFormat: 'minimal'
      });

      await this.client.$connect();

      const identity = await this.verifyConnection();
      if (!identity) {
        await this.disconnect();
        this.status = STATUS.BLOCKED;
        return { success: false, reason: 'Connection verification failed' };
      }

      this.identity = identity;
      this.status = STATUS.PASS;
      return { success: true, identity };
    } catch (error) {
      this.status = STATUS.BLOCKED;
      if (this.client) {
        try { await this.client.$disconnect(); } catch (_) {}
        this.client = null;
      }
      return { success: false, reason: error.message };
    }
  }

  async verifyConnection() {
    try {
      const result = await this.client.$queryRawUnsafe(`
        SELECT 
          current_database() as database,
          current_user as "user",
          version() as version,
          inet_server_addr() as server_addr,
          inet_server_port() as server_port,
          pg_backend_pid() as backend_pid
      `);

      const db = result[0];
      const pooledHostname = parseHostname(this.config.pooledUrl);
      const directHostname = this.config.directUrl ? parseHostname(this.config.directUrl) : null;

      return {
        database: db.database,
        user: db.user,
        version: db.version,
        serverAddr: db.server_addr,
        serverPort: db.server_port,
        backendPid: db.backend_pid,
        pooledHostname,
        directHostname,
        expectedHostname: this.config.expectedHostname,
        isPooled: pooledHostname?.includes('-pooler.') || false,
        sourceName: this.config.name
      };
    } catch (error) {
      console.error(`[${this.config.name}] Connection verification failed:`, error.message);
      return null;
    }
  }

  async disconnect() {
    if (this.client) {
      try {
        await this.client.$disconnect();
      } catch (_) {}
      this.client = null;
    }
  }

  isConnected() {
    return this.client !== null && this.status === STATUS.PASS;
  }

  getStatus() {
    return {
      sourceKey: this.sourceKey,
      sourceName: this.config.name,
      status: this.status,
      validation: this.validation,
      identity: this.identity
    };
  }
}

async function createAllConnections() {
  const { getSourceConfig: getConfig } = require('./config');
  
  const sources = {
    RECOVERY_TEST: new SourceConnection('RECOVERY_TEST', getConfig('RECOVERY_TEST')),
    SNAPSHOT: new SourceConnection('SNAPSHOT', getConfig('SNAPSHOT')),
    PRODUCTION: new SourceConnection('PRODUCTION', getConfig('PRODUCTION'))
  };

  const results = {};
  for (const [key, source] of Object.entries(sources)) {
    results[key] = await source.connect();
  }

  return { sources, results };
}

module.exports = {
  SourceConnection,
  createAllConnections
};