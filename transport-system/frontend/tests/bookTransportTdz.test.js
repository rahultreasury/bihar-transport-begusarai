/**
 * Static TDZ guard for src/pages/BookTransport.jsx.
 *
 * Regression: `distanceKm` was declared ~600 lines AFTER the idempotency
 * fingerprint `useMemo` that reads it (callback + dep array). `useMemo`
 * evaluates during render, before the later `const` initializes, so the
 * page crashed on mount: "Cannot access 'distanceKm' before initialization".
 *
 * This test enforces the declaration-order invariant without a DOM:
 *   - exactly one `const distanceKm` declaration in the component,
 *   - it appears BEFORE every render-time consumer (fingerprint memo,
 *     validation memo, handleSubmit),
 *   - the derived estimated-fare constants likewise precede handleSubmit.
 *
 * Equivalent ESLint rule: @typescript-eslint/no-use-before-define
 * ({ variables: true, functions: false, classes: true }) — see
 * https://typescript-eslint.io/rules/no-use-before-define. This static
 * guard runs under the repo's existing `node --test` harness.
 */

import { test, describe } from 'node:test';
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const source = readFileSync(join(here, '../src/pages/BookTransport.jsx'), 'utf8');

function indexOfOrFail(needle) {
  const idx = source.indexOf(needle);
  assert.notStrictEqual(idx, -1, `expected to find: ${needle}`);
  return idx;
}

describe('BookTransport.jsx declaration order (TDZ guard)', () => {
  test('distanceKm is declared exactly once', () => {
    const matches = source.match(/const distanceKm\s*=/g) || [];
    assert.strictEqual(matches.length, 1);
  });

  test('distanceKm derives from sanitised routeData (never raw/NaN)', () => {
    assert.ok(source.includes('const distanceKm = sanitizeDistanceKm(routeData?.distanceKm)'));
  });

  test('distanceKm declaration precedes the fingerprint memo that reads it', () => {
    const decl = indexOfOrFail('const distanceKm =');
    const fingerprint = indexOfOrFail('const v1SubmitFingerprint');
    assert.ok(
      decl < fingerprint,
      `distanceKm (byte ${decl}) must be declared before v1SubmitFingerprint (byte ${fingerprint})`
    );
  });

  test('distanceKm declaration precedes validation + submit consumers', () => {
    const decl = indexOfOrFail('const distanceKm =');
    assert.ok(decl < indexOfOrFail('validateBookingForm(formData, { distanceKm'));
    assert.ok(decl < indexOfOrFail('const handleSubmit'));
  });

  test('estimated fare derivations precede handleSubmit', () => {
    const fareDecl = indexOfOrFail('estimatedPriceMin');
    assert.ok(fareDecl < indexOfOrFail('const handleSubmit'));
  });

  test('no shadowed/self-referential distanceKm derivation remains', () => {
    const declLine =
      source.split('\n').find((l) => l.includes('const distanceKm =')) || '';
    // Strip property accesses (routeData?.distanceKm) so only a bare
    // self-reference to the variable itself would remain detectable.
    const rhs = declLine.replace(/\.distanceKm/g, '').replace(/^\s*const distanceKm\s*=\s*/, '');
    assert.ok(
      !/\bdistanceKm\b/.test(rhs),
      'distanceKm must derive from routeData, not from itself'
    );
  });
});
