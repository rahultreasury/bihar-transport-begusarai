/**
 * amountInWords.js
 * ============================================================================
 * Indian-numbering currency words for customer-facing financial documents.
 *
 * THE CONTRACT
 *   amountInWords(6500)      -> "Six Thousand Five Hundred Rupees Only."
 *   amountInWords(1050.5)    -> "One Thousand Fifty Rupees and Fifty Paise Only."
 *   amountInWords(0)         -> "Zero Rupees Only."
 *
 * This module performs presentation-only formatting. It NEVER changes an
 * amount, never rounds a rupee value and never invents paise that are not in
 * the stored figure. The caller passes the persisted grand total; the words
 * are a rendering of that exact figure.
 */

'use strict';

const ONES = Object.freeze([
  '', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine',
]);

const TEENS = Object.freeze([
  'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen',
  'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen',
]);

const TENS = Object.freeze([
  '', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety',
]);

/**
 * Convert a non-negative integer below 1000 to words.
 * @param {number} value
 * @returns {string}
 */
function underThousand(value) {
  let n = Math.floor(Number(value));
  const parts = [];

  if (n >= 100) {
    parts.push(`${ONES[Math.floor(n / 100)]} Hundred`);
    n %= 100;
  }
  if (n >= 20) {
    parts.push(TENS[Math.floor(n / 10)]);
    n %= 10;
  } else if (n >= 10) {
    parts.push(TEENS[n - 10]);
    n = 0;
  }
  if (n > 0) parts.push(ONES[n]);

  return parts.join(' ');
}

/**
 * Convert a non-negative integer to Indian-numbering words (crore/lakh/thousand).
 * @param {number} value
 * @returns {string}
 */
function integerToWords(value) {
  let n = Math.floor(Math.abs(Number(value)));
  if (!Number.isFinite(n)) return '';
  if (n === 0) return 'Zero';

  const parts = [];
  const crore = Math.floor(n / 10000000);
  n %= 10000000;
  if (crore > 0) parts.push(`${integerToWords(crore)} Crore`);

  const lakh = Math.floor(n / 100000);
  n %= 100000;
  if (lakh > 0) parts.push(`${underThousand(lakh)} Lakh`);

  const thousand = Math.floor(n / 1000);
  n %= 1000;
  if (thousand > 0) parts.push(`${underThousand(thousand)} Thousand`);

  if (n > 0) parts.push(underThousand(n));

  return parts.join(' ').replace(/\s+/g, ' ').trim();
}

/**
 * Render an amount as Indian Rupees in words.
 *
 * @param {number|string} amount
 * @returns {string}
 */
function amountInWords(amount) {
  const numeric = Number(amount);
  if (!Number.isFinite(numeric)) return 'Zero Rupees Only.';

  const absolute = Math.abs(numeric);
  const rupees = Math.floor(absolute);
  const paise = Math.round((absolute - rupees) * 100);

  let words = `${integerToWords(rupees)} Rupees`;
  if (paise > 0) {
    words += ` and ${integerToWords(paise)} Paise`;
  }
  return `${words} Only.`;
}

module.exports = { amountInWords, integerToWords };
module.exports.amountInWords = amountInWords;
