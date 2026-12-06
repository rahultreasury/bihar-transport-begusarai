#!/usr/bin/env node
/**
 * fix-trip-documents-json.js
 * Idempotent script to normalize trips.documents_required JSON drift.
 *
 * Usage:
 *   node scripts/fix-trip-documents-json.js --dry-run   (default, read-only)
 *   node scripts/fix-trip-documents-json.js --apply     (write changes)
 *
 * Normalization rules:
 * - NULL → keep as NULL (no change)
 * - Valid JSON object/array → keep as-is
 * - Empty string ('') → set to NULL
 * - Comma-separated string (e.g., "doc1,doc2") → convert to JSON array ["doc1", "doc2"]
 * - Plain text string → wrap in JSON array ["original text"]
 * - Any other invalid JSON → set to NULL and log warning
 */

const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

function parseArgs() {
  const args = process.argv.slice(2);
  return {
    dryRun: !args.includes('--apply'),
    verbose: args.includes('--verbose'),
  };
}

function isValidJSON(str) {
  if (str === null || str === undefined) return true; // NULL is fine
  if (typeof str !== 'string') return false;
  if (str.trim() === '') return false; // empty string is not valid JSON
  try {
    JSON.parse(str);
    return true;
  } catch {
    return false;
  }
}

function normalizeDocumentsRequired(value) {
  // NULL → keep NULL
  if (value === null || value === undefined) return null;

  // Already a valid JSON object/array (Prisma returns parsed JSON for jsonb)
  if (typeof value === 'object' && value !== null) {
    // Check if it's a valid object/array structure
    return value;
  }

  // String value - check if it's valid JSON
  if (typeof value === 'string') {
    const trimmed = value.trim();

    // Empty string → NULL
    if (trimmed === '') return null;

    // Try to parse as JSON
    try {
      const parsed = JSON.parse(trimmed);
      // Only accept objects or arrays
      if (typeof parsed === 'object' && parsed !== null) {
        return parsed;
      }
      // Primitive JSON (string, number, boolean) → wrap in array
      return [parsed];
    } catch {
      // Not valid JSON - check if it's comma-separated
      if (trimmed.includes(',')) {
        const parts = trimmed.split(',').map(s => s.trim()).filter(s => s.length > 0);
        if (parts.length > 0) return parts;
      }
      // Plain text → wrap in array
      return [trimmed];
    }
  }

  // Fallback for any other type
  return null;
}

async function main() {
  const { dryRun, verbose } = parseArgs();

  console.log(`🔍 ${dryRun ? 'DRY RUN' : 'APPLY MODE'} - Fixing trips.documents_required JSON drift`);
  console.log('');

  // Fetch all trips with documents_required
  const trips = await prisma.trip.findMany({
    select: {
      trip_id: true,
      documents_required: true,
    },
    where: {
      documents_required: {
        not: null,
      },
    },
  });

  console.log(`Found ${trips.length} trips with non-NULL documents_required`);
  console.log('');

  const changes = [];

  for (const trip of trips) {
    const current = trip.documents_required;
    const normalized = normalizeDocumentsRequired(current);

    // Check if change is needed
    let needsChange = false;
    if (current === null && normalized !== null) needsChange = true;
    else if (current !== null && normalized === null) needsChange = true;
    else if (current !== null && normalized !== null) {
      // Compare JSON structures
      const currentStr = JSON.stringify(current);
      const normalizedStr = JSON.stringify(normalized);
      if (currentStr !== normalizedStr) needsChange = true;
    }

    if (needsChange || verbose) {
      changes.push({
        trip_id: trip.trip_id,
        current: current,
        normalized: normalized,
        needsChange,
      });

      if (verbose || needsChange) {
        console.log(`Trip ${trip.trip_id}:`);
        console.log(`  Current:    ${JSON.stringify(current)}`);
        console.log(`  Normalized: ${JSON.stringify(normalized)}`);
        console.log(`  Change:     ${needsChange ? 'YES' : 'NO'}`);
        console.log('');
      }
    }
  }

  if (changes.length === 0) {
    console.log('✅ No changes needed - all documents_required values are already valid JSON');
    return;
  }

  const changeCount = changes.filter(c => c.needsChange).length;
  console.log(`\n📊 Summary: ${changeCount} of ${trips.length} rows need normalization`);

  if (dryRun) {
    console.log('\n🔒 DRY RUN - No changes written. Re-run with --apply to persist changes.');
    return;
  }

  // Apply changes
  console.log('\n💾 Applying changes...');
  let applied = 0;
  for (const change of changes.filter(c => c.needsChange)) {
    await prisma.trip.update({
      where: { trip_id: change.trip_id },
      data: { documents_required: change.normalized },
    });
    applied++;
    console.log(`  ✅ Trip ${change.trip_id} updated`);
  }

  console.log(`\n✅ Successfully applied ${applied} changes`);
}

main()
  .catch((err) => {
    console.error('❌ Error:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });