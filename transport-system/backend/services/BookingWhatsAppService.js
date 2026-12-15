/**
 * BookingWhatsAppService
 * ---------------------------------------------------------------------------
 * Dispatches the customer-facing WhatsApp acknowledgment that fires immediately
 * when "Submit Booking ->" is clicked, plus status updates pushed out by
 * operations when a booking is confirmed/in-transit/delivered/cancelled.
 *
 * DESIGN NOTES
 * ------------
 *   • Delivery must NEVER block the checkout response. The job is enqueued
 *     immediately (fire-and-forget); the route handler persists whatever
 *     status (SENT/PENDING/FAILED) the dispatcher computed synchronously.
 *   • Each attempt has a hard 4000 ms timeout. On failure the job retries up
 *     to 2 times with exponential backoff (500 ms, 1 000 ms, ...).
 *   • Real adapters: WhatsApp Business Cloud API (WHATSAPP_API_TOKEN +
 *     WHATSAPP_PHONE_NUMBER_ID) and, optionally, Twilio (TWILIO_ACCOUNT_SID +
 *     TWILIO_AUTH_TOKEN). Falls back to a structured mock logger whenever no
 *     real token is configured (local dev).
 *   • Secrets (tokens, SIDs, auth tokens) are NEVER logged.
 */

const axios = require('axios');
const crypto = require('crypto');
const { logger } = require('../utils/logger');

const ATTEMPT_TIMEOUT_MS = 4000;   // per-attempt timeout
const MAX_RETRIES = 2;             // 2 retries on top of the first attempt
const BACKOFF_BASE_MS = 500;       // 500 ms, 1 000 ms ...

/* ── Environment detection ────────────────────────────────────────────── */

const WHATSAPP_API_TOKEN =
  process.env.WHATSAPP_API_TOKEN || process.env.WHATSAPP_ACCESS_TOKEN || '';
const WHATSAPP_PHONE_NUMBER_ID = process.env.WHATSAPP_PHONE_NUMBER_ID || '';
const WHATSAPP_BUSINESS_NUMBER =
  process.env.WHATSAPP_BUSINESS_NUMBER || process.env.CUSTOMER_CARE_WHATSAPP || '';

const USE_CLOUD_API = Boolean(WHATSAPP_API_TOKEN && WHATSAPP_PHONE_NUMBER_ID);

const TWILIO_ACCOUNT_SID = process.env.TWILIO_ACCOUNT_SID || '';
const TWILIO_AUTH_TOKEN = process.env.TWILIO_AUTH_TOKEN || '';
const TWILIO_FROM = process.env.TWILIO_WHATSAPP_FROM || '';
const USE_TWILIO = Boolean(TWILIO_ACCOUNT_SID && TWILIO_AUTH_TOKEN && TWILIO_FROM);

/** Mask an E.164 number for logs (keep country code + last 4 digits). */
function maskNumber(value) {
  if (!value) return '';
  const digits = String(value).replace(/\D/g, '');
  if (digits.length <= 8) return '***-MASKED-***';
  return `${digits.slice(0, 3)}${'*'.repeat(digits.length - 7)}${digits.slice(-4)}`;
}

/* ── Shorten / dedupe address text for WhatsApp messages ──────────────────
   Strip duplicate consecutive Plus Code / locality segments so a message
   reads "Baghi, Bihar" instead of "C4QM+RP8, Baghi, Baghi, Bihar".         */

const PLUS_CODE_RE = /^[A-Z0-9]{2,}\+[A-Z0-9]{2,}$/i;

/**
 * Split an address into segments, drop duplicate consecutive segments and
 * drop stray Plus Code tokens so only one meaningful, human-readable
 * segment per location remains.
 * @param {string|null|undefined} address
 * @returns {string}
 */
function shortenAddress(address) {
  if (address === null || address === undefined) return '';
  const segments = String(address)
    .split(/[,\u2013\u2014|-]/)
    .map((s) => s.trim())
    .filter(Boolean);

  const deduped = [];
  for (const segment of segments) {
    const previous = deduped[deduped.length - 1];
    if (previous && previous.toLowerCase() === segment.toLowerCase()) continue;
    deduped.push(segment);
  }

  const visible = deduped.filter((seg) => !PLUS_CODE_RE.test(seg));
  return visible.length ? visible.join(', ') : deduped.join(', ');
}

function formatDateShort(value) {
  if (!value) return '';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return String(value);
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${dd}-${mm}`;
}

/* ── Real adapters ────────────────────────────────────────────────────── */

/**
 * WhatsApp Business Cloud API (Graph API) adapter.
 * POST https://graph.facebook.com/v21.0/{phoneNumberId}/messages
 * Body: { messaging_product: "whatsapp", to: "<digits>", type: "text", text: { body } }
 */
async function sendViaCloudApi({ to, body }) {
  const url = `https://graph.facebook.com/v21.0/${WHATSAPP_PHONE_NUMBER_ID}/messages`;
  const payload = {
    messaging_product: 'whatsapp',
    to: String(to).replace(/^\+/, ''),
    type: 'text',
    text: { body },
  };
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ATTEMPT_TIMEOUT_MS);
  try {
    const res = await axios.post(
      url,
      payload,
      {
        headers: {
          Authorization: `Bearer ${WHATSAPP_API_TOKEN}`,
          'Content-Type': 'application/json',
        },
        signal: controller.signal,
        timeout: ATTEMPT_TIMEOUT_MS,
      }
    );
    const id =
      (res.data && res.data.messages && res.data.messages[0] && res.data.messages[0].id) ||
      res.data?.messages?.id;
    return { ok: true, messageId: id };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Twilio adapter.
 * POST https://api.twilio.com/2010-04-01/Accounts/{sid}/Messages.json
 * Body: From=whatsapp:<from>&To=whatsapp:<to>&Body=<body>
 */
async function sendViaTwilio({ to, body }) {
  const url = `https://api.twilio.com/2010-04-01/Accounts/${TWILIO_ACCOUNT_SID}/Messages.json`;
  const params = new URLSearchParams();
  params.append('From', `whatsapp:${String(TWILIO_FROM).replace(/^\+/, '')}`);
  params.append('To', `whatsapp:${String(to).replace(/^\+/, '')}`);
  params.append('Body', body);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ATTEMPT_TIMEOUT_MS);
  try {
    const res = await axios.post(url, params, {
      auth: { username: TWILIO_ACCOUNT_SID, password: TWILIO_AUTH_TOKEN },
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      signal: controller.signal,
      timeout: ATTEMPT_TIMEOUT_MS,
    });
    return { ok: true, messageId: res.data && res.data.sid };
  } finally {
    clearTimeout(timer);
  }
}

/* ── Mock (local dev) adapter ─────────────────────────────────────────── */

/**
 * Structured mock logger used when neither WhatsApp Cloud credentials nor
 * Twilio credentials are configured. Logs the full message as JSON and
 * fabricates a deterministic messageId so tests can assert against it.
 */
function sendViaMock({ to, body }) {
  logger.info(
    '[whatsapp-mock] dispatching acknowledgment',
    JSON.stringify({
      to: maskNumber(to),
      body: body.replace(/\s+/g, ' ').slice(0, 500),
      ts: new Date().toISOString(),
    })
  );
  return {
    ok: true,
    messageId: `mock-${crypto.createHash('sha1').update(`${to}:${body}`).digest('hex').slice(0, 16)}`,
  };
}

/* ── Public API ───────────────────────────────────────────────────────── */

class BookingWhatsAppService {
  /**
   * @param {Object=} deps
   * @param {Function=} deps.persistStatus - (enquiryId, { status, messageId }) => Promise<void>
   *   Called once after the final attempt (success or exhaustion) to persist
   *   whatsappAckStatus / whatsappMessageId on the enquiry row.
   */
  constructor(deps = {}) {
    this.persistStatus = deps.persistStatus || (async () => {});
    this._running = new Map(); // jobKey -> running job promise (idempotent by enquiry id)
  }

  /**
   * Enqueue a non-blocking WhatsApp acknowledgment job.
   * Returns immediately with an object describing the current outcome:
   *   { status: 'SENT' | 'PENDING' | 'FAILED', messageId?: string }
   *
   * @param {Object} job
   * @param {string} job.enquiryId - UUID of the BookingEnquiry row
   * @param {string} job.customerPhone - E.164 number (+91XXXXXXXXXX)
   * @param {string} job.body - full message text
   * @returns {Promise<{status: string, messageId?: string, attempts: number}>}
   */
  async dispatch({ enquiryId, customerPhone, body }) {
    const jobKey = `wa:${enquiryId}`;
    if (this._running.has(jobKey)) return this._running.get(jobKey);

    const promise = this._runJob({ enquiryId, customerPhone, body });
    this._running.set(jobKey, promise);
    promise.finally(() => this._running.delete(jobKey));
    return promise;
  }

  async _runJob({ enquiryId, customerPhone, body }) {
    const sendFn = USE_CLOUD_API ? sendViaCloudApi : USE_TWILIO ? sendViaTwilio : sendViaMock;
    const adapterLabel = USE_CLOUD_API ? 'cloud' : USE_TWILIO ? 'twilio' : 'mock';

    let lastError = null;
    let attempts = 0;

    for (let attempt = 0; attempt <= MAX_RETRIES; attempt += 1) {
      attempts += 1;
      try {
        const result = await sendFn({ to: customerPhone, body });
        await this.persistStatus(enquiryId, { status: 'SENT', messageId: result.messageId });
        return { status: 'SENT', phone: customerPhone, messageId: result.messageId, attempts };
      } catch (error) {
        lastError = error;
        logger.warn(
          `[whatsapp-${adapterLabel}] attempt ${attempt} failed for enquiry ${enquiryId}: ${String(
            error?.message || error
          ).slice(0, 200)}`
        );
        if (attempt < MAX_RETRIES) {
          await this._sleep(BACKOFF_BASE_MS * 2 ** attempt);
        }
      }
    }

    await this.persistStatus(enquiryId, { status: 'FAILED', messageId: null });
    logger.error(`[whatsapp-${adapterLabel}] acknowledgement failed after ${attempts} attempts for enquiry ${enquiryId}`, {
      enquiryId,
      to: maskNumber(customerPhone),
      lastError: String(lastError?.message || lastError).slice(0, 300),
    });
    return { status: 'FAILED', phone: customerPhone, messageId: null, attempts };
  }

  async _sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }
}

module.exports = {
  BookingWhatsAppService,
  shortenAddress,
  formatDateShort,
  ATTEMPT_TIMEOUT_MS,
  MAX_RETRIES,
  BACKOFF_BASE_MS,
  maskNumber,
};
