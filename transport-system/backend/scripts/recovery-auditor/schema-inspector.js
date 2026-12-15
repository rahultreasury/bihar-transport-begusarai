/**
 * Recovery Auditor Schema Inspector
 * Discovers database schema via information_schema and PostgreSQL metadata
 */

const STATUS = require('./config').STATUS;

const TARGET_TABLES = [
  'enquiries',
  'enquiry_events',
  'bookings',
  'quotations',
  'audit_logs',
  'users',
  'drivers',
  'transport_vehicles',
  'vehicle_owners',
  'partners',
  'reservations',
  'trips',
  'invoices',
  'booking_events',
  'trip_timeline',
  'driver_timeline',
  'partner_ledger',
  'settlements',
  'financial_transactions',
  'trip_financials',
  'trip_advances',
  'trip_settlements',
  'commission_records'
];

async function inspectSchema(client, sourceName) {
  const results = {
    sourceName,
    tables: {},
    enums: [],
    sequences: [],
    status: STATUS.PASS
  };

  try {
    results.tables = await inspectTables(client);
    results.enums = await inspectEnums(client);
    results.sequences = await inspectSequences(client);
  } catch (error) {
    results.status = STATUS.BLOCKED;
    results.error = error.message;
  }

  return results;
}

async function inspectTables(client) {
  const tables = {};

  const tableList = await client.$queryRawUnsafe(`
    SELECT table_name
    FROM information_schema.tables
    WHERE table_schema = 'public' AND table_type = 'BASE TABLE'
    ORDER BY table_name
  `);

  for (const row of tableList) {
    const tableName = row.table_name;
    const isTarget = TARGET_TABLES.includes(tableName);
    
    const columns = await client.$queryRawUnsafe(`
      SELECT 
        column_name,
        data_type,
        character_maximum_length,
        numeric_precision,
        numeric_scale,
        is_nullable,
        column_default,
        ordinal_position
      FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = $1
      ORDER BY ordinal_position
    `, tableName);

    const pk = await client.$queryRawUnsafe(`
      SELECT kcu.column_name
      FROM information_schema.table_constraints tc
      JOIN information_schema.key_column_usage kcu ON tc.constraint_name = kcu.constraint_name
      WHERE tc.table_schema = 'public' 
        AND tc.table_name = $1 
        AND tc.constraint_type = 'PRIMARY KEY'
      ORDER BY kcu.ordinal_position
    `, tableName);

    const indexes = await client.$queryRawUnsafe(`
      SELECT indexname, indexdef
      FROM pg_indexes
      WHERE schemaname = 'public' AND tablename = $1
      ORDER BY indexname
    `, tableName);

    const fks = await client.$queryRawUnsafe(`
      SELECT 
        tc.constraint_name,
        kcu.column_name,
        ccu.table_name AS referenced_table,
        ccu.column_name AS referenced_column,
        rc.delete_rule,
        rc.update_rule
      FROM information_schema.table_constraints tc
      JOIN information_schema.key_column_usage kcu ON tc.constraint_name = kcu.constraint_name
      JOIN information_schema.constraint_column_usage ccu ON tc.constraint_name = ccu.constraint_name
      JOIN information_schema.referential_constraints rc ON tc.constraint_name = rc.constraint_name
      WHERE tc.table_schema = 'public' 
        AND tc.table_name = $1 
        AND tc.constraint_type = 'FOREIGN KEY'
      ORDER BY tc.constraint_name, kcu.ordinal_position
    `, tableName);

    const uniques = await client.$queryRawUnsafe(`
      SELECT tc.constraint_name, kcu.column_name
      FROM information_schema.table_constraints tc
      JOIN information_schema.key_column_usage kcu ON tc.constraint_name = kcu.constraint_name
      WHERE tc.table_schema = 'public' 
        AND tc.table_name = $1 
        AND tc.constraint_type = 'UNIQUE'
      ORDER BY tc.constraint_name, kcu.ordinal_position
    `, tableName);

    const rowCount = await client.$queryRawUnsafe(`
      SELECT COUNT(*)::int as count FROM "${tableName}"
    `).catch(() => [{ count: -1 }]);

    tables[tableName] = {
      isTarget,
      columns: columns.map(c => ({
        name: c.column_name,
        type: c.data_type,
        maxLength: c.character_maximum_length,
        precision: c.numeric_precision,
        scale: c.numeric_scale,
        nullable: c.is_nullable === 'YES',
        default: c.column_default,
        position: c.ordinal_position
      })),
      primaryKey: pk.map(p => p.column_name),
      indexes: indexes.map(i => ({ name: i.indexname, definition: i.indexdef })),
      foreignKeys: fks.map(f => ({
        constraint: f.constraint_name,
        column: f.column_name,
        referencedTable: f.referenced_table,
        referencedColumn: f.referenced_column,
        deleteRule: f.delete_rule,
        updateRule: f.update_rule
      })),
      uniqueConstraints: uniques.map(u => ({ constraint: u.constraint_name, column: u.column_name })),
      rowCount: rowCount[0]?.count ?? -1
    };
  }

  return tables;
}

async function inspectEnums(client) {
  try {
    const enums = await client.$queryRawUnsafe(`
      SELECT t.typname, e.enumlabel, e.enumsortorder
      FROM pg_type t
      JOIN pg_enum e ON e.enumtypid = t.oid
      WHERE t.typnamespace = (SELECT oid FROM pg_namespace WHERE nspname = 'public')
      ORDER BY t.typname, e.enumsortorder
    `);

    const grouped = {};
    for (const e of enums) {
      if (!grouped[e.typname]) grouped[e.typname] = [];
      grouped[e.typname].push({ label: e.enumlabel, order: e.enumsortorder });
    }
    return grouped;
  } catch {
    return {};
  }
}

async function inspectSequences(client) {
  try {
    const sequences = await client.$queryRawUnsafe(`
      SELECT 
        s.relname as sequence_name,
        n.nspname as schema_name,
        pg_get_serial_sequence(t.relname, a.attname) as owned_by,
        t.relname as table_name,
        a.attname as column_name
      FROM pg_class s
      JOIN pg_namespace n ON n.oid = s.relnamespace
      LEFT JOIN pg_depend d ON d.objid = s.oid AND d.deptype = 'a'
      LEFT JOIN pg_class t ON t.oid = d.refobjid
      LEFT JOIN pg_attribute a ON a.attrelid = t.oid AND a.attnum = d.refobjsubid
      WHERE s.relkind = 'S' AND n.nspname = 'public'
      ORDER BY s.relname
    `);

    // Get last_value for each sequence by querying the sequence directly
    const results = [];
    for (const seq of sequences) {
      let lastValue = null;
      let isCalled = null;
      if (seq.owned_by) {
        try {
          const val = await client.$queryRawUnsafe(`SELECT last_value, is_called FROM ${seq.owned_by};`);
          lastValue = val[0]?.last_value;
          isCalled = val[0]?.is_called;
        } catch {
          // Ignore errors for individual sequences
        }
      }
      results.push({
        name: seq.sequence_name,
        schema: seq.schema_name,
        ownedBy: seq.owned_by,
        table: seq.table_name,
        column: seq.column_name,
        lastValue,
        isCalled
      });
    }
    return results;
  } catch {
    return [];
  }
}

function compareSchemas(schemaResults) {
  const sources = Object.keys(schemaResults);
  if (sources.length < 2) return { compatible: true, differences: [] };

  const differences = [];
  const allTables = new Set();
  sources.forEach(s => Object.keys(schemaResults[s].tables).forEach(t => allTables.add(t)));

  for (const tableName of allTables) {
    const tableData = {};
    sources.forEach(s => tableData[s] = schemaResults[s].tables[tableName]);

    const presentIn = sources.filter(s => tableData[s]);
    const missingIn = sources.filter(s => !tableData[s]);

    if (missingIn.length > 0) {
      differences.push({
        type: 'MISSING_TABLE',
        table: tableName,
        presentIn,
        missingIn,
        severity: 'HIGH'
      });
    }

    if (presentIn.length >= 2) {
      const first = tableData[presentIn[0]];
      for (const otherSource of presentIn.slice(1)) {
        const other = tableData[otherSource];
        if (!columnsMatch(first.columns, other.columns)) {
          differences.push({
            type: 'COLUMN_MISMATCH',
            table: tableName,
            sourceA: presentIn[0],
            sourceB: otherSource,
            severity: 'HIGH'
          });
        }
        if (!pkMatch(first.primaryKey, other.primaryKey)) {
          differences.push({
            type: 'PK_MISMATCH',
            table: tableName,
            sourceA: presentIn[0],
            sourceB: otherSource,
            severity: 'CRITICAL'
          });
        }
      }
    }
  }

  return {
    compatible: differences.filter(d => d.severity === 'CRITICAL').length === 0,
    differences
  };
}

function columnsMatch(colsA, colsB) {
  if (colsA.length !== colsB.length) return false;
  for (let i = 0; i < colsA.length; i++) {
    if (colsA[i].name !== colsB[i].name) return false;
    if (colsA[i].type !== colsB[i].type) return false;
    if (colsA[i].nullable !== colsB[i].nullable) return false;
  }
  return true;
}

function pkMatch(pkA, pkB) {
  return JSON.stringify(pkA.sort()) === JSON.stringify(pkB.sort());
}

module.exports = {
  inspectSchema,
  compareSchemas,
  TARGET_TABLES
};