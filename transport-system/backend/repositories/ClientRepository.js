/**
 * ClientRepository
 * Database-only repository for the omnichannel client directory.
 *
 * A client is the single commercial identity behind online portal bookings,
 * offline manual orders, enquiries, trips, vehicle hires and receipts. This
 * repository owns persistence only; ClientService owns the business rules.
 */

const { prisma } = require('../config/prisma');

const VALID_SOURCES = ['ONLINE_PORTAL', 'OFFLINE_MANUAL', 'ENQUIRY', 'OMNICHANNEL'];

const SOURCE_ALIASES = {
  ONLINE: 'ONLINE_PORTAL',
  PORTAL: 'ONLINE_PORTAL',
  ONLINE_PORTAL: 'ONLINE_PORTAL',
  MANUAL: 'OFFLINE_MANUAL',
  OFFLINE: 'OFFLINE_MANUAL',
  DIRECT: 'OFFLINE_MANUAL',
  OFFLINE_MANUAL: 'OFFLINE_MANUAL',
  ENQUIRY: 'ENQUIRY',
  HYBRID: 'OMNICHANNEL',
  OMNICHANNEL: 'OMNICHANNEL',
};

const PAYMENT_TERM_ALIASES = {
  ADVANCE: 'ADVANCE',
  'TO-PAY ON POD': 'TO_PAY_POD',
  TO_PAY_POD: 'TO_PAY_POD',
  'TO PAY ON POD': 'TO_PAY_POD',
  '7 DAYS': 'NET_7',
  NET_7: 'NET_7',
  '15 DAYS': 'NET_15',
  NET_15: 'NET_15',
  '30 DAYS': 'NET_30',
  NET_30: 'NET_30',
};

/**
 * Normalize an Indian mobile to 10 digits, or return null.
 */
function normalizeMobile(value) {
  if (value === null || value === undefined) return null;
  const digits = String(value).replace(/\D/g, '');
  const ten = digits.length > 10 ? digits.slice(-10) : digits;
  return /^[6-9]\d{9}$/.test(ten) ? ten : null;
}

function normalizeSource(source, fallback = 'OFFLINE_MANUAL') {
  const key = String(source || '').trim().toUpperCase().replace(/\s+/g, '_');
  return SOURCE_ALIASES[key] || fallback;
}

function normalizePaymentTerms(value, fallback = 'TO_PAY_POD') {
  const key = String(value || '').trim().toUpperCase().replace(/\s+/g, ' ');
  return PAYMENT_TERM_ALIASES[key] || fallback;
}

function mergeSources(currentSource, incomingSource) {
  const current = normalizeSource(currentSource);
  const incoming = normalizeSource(incomingSource);
  if (current === incoming) return current;
  if (current === 'OMNICHANNEL' || incoming === 'OMNICHANNEL') return 'OMNICHANNEL';
  // A client with any online portal touch and any offline touch is omnichannel.
  const set = new Set([current, incoming]);
  if (set.has('ONLINE_PORTAL') && set.has('OFFLINE_MANUAL')) return 'OMNICHANNEL';
  if (set.has('ONLINE_PORTAL') && set.has('ENQUIRY')) return 'OMNICHANNEL';
  if (set.has('OFFLINE_MANUAL') && set.has('ENQUIRY')) return 'OMNICHANNEL';
  return incoming || current;
}

/**
 * Retry wrapper for transient Prisma/Neon connection errors.
 */
async function withRetry(fn, context = 'operation', maxRetries = 3) {
  let lastError;
  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastError = err;
      const isConnectionError =
        err?.code === 'P1001' ||
        err?.code === 'P1002' ||
        err?.code === 'P2024' ||
        (err?.message && (
          err.message.includes('Closed') ||
          err.message.includes("Can't reach database") ||
          err.message.includes('Connection pool') ||
          err.message.includes('timed out') ||
          err.message.includes('already disconnected')
        ));

      if (isConnectionError && attempt < maxRetries) {
        console.warn(`[prisma] ${context} attempt ${attempt}/${maxRetries} failed. Retrying...`);
        await new Promise((resolve) => setTimeout(resolve, 400 * attempt));
      } else {
        throw err;
      }
    }
  }
  throw lastError;
}

function clean(value, maxLength = 500) {
  if (value === null || value === undefined) return null;
  const text = String(value).trim();
  if (!text) return null;
  return text.length > maxLength ? text.slice(0, maxLength) : text;
}

function toCreditLimit(value) {
  if (value === null || value === undefined || value === '') return 0;
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? n : 0;
}

function buildSearchWhere(search) {
  const term = String(search || '').trim();
  if (!term) return [];
  return [
    { client_code: { contains: term, mode: 'insensitive' } },
    { company_name: { contains: term, mode: 'insensitive' } },
    { contact_person: { contains: term, mode: 'insensitive' } },
    { phone: { contains: term.replace(/\D/g, '') || term } },
    { email: { contains: term, mode: 'insensitive' } },
    { city: { contains: term, mode: 'insensitive' } },
    { state: { contains: term, mode: 'insensitive' } },
    { gst_number: { contains: term, mode: 'insensitive' } },
    { pan_number: { contains: term, mode: 'insensitive' } },
  ];
}

function buildWhere(filters = {}) {
  const { search = '', status = '', city = '', state = '', source = '' } = filters;
  const where = { deleted_at: null };

  if (status && status !== 'all') where.status = status;
  if (city) where.city = { contains: city, mode: 'insensitive' };
  if (state) where.state = { contains: state, mode: 'insensitive' };

  if (source && source !== 'all') {
    const canonical = normalizeSource(source);
    if (source === 'HYBRID') where.source = { in: ['OMNICHANNEL', 'HYBRID'] };
    else if (canonical === 'OFFLINE_MANUAL') where.source = { in: ['OFFLINE_MANUAL', 'MANUAL'] };
    else if (canonical === 'ONLINE_PORTAL') where.source = { in: ['ONLINE_PORTAL', 'HYBRID', 'OMNICHANNEL'] };
    else where.source = canonical;
  }

  const searchWhere = buildSearchWhere(search);
  if (searchWhere.length) where.OR = searchWhere;

  return where;
}

const CLIENT_SELECT = {
  client_id: true,
  client_code: true,
  company_name: true,
  contact_person: true,
  phone: true,
  email: true,
  address: true,
  city: true,
  state: true,
  gst_number: true,
  pan_number: true,
  bank_account: true,
  bank_ifsc: true,
  bank_name: true,
  upi_id: true,
  status: true,
  notes: true,
  is_active: true,
  created_at: true,
  updated_at: true,
  source: true,
  credit_limit: true,
  payment_terms: true,
  billing_address: true,
};

class ClientRepository {
  constructor(db = prisma) {
    this.prisma = db;
  }

  /**
   * Generate next client code (CLI-00001, CLI-00002, ...).
   */
  async generateClientCode(tx = null) {
    const db = tx || this.prisma;
    const lastClient = await db.client.findFirst({
      where: { client_code: { startsWith: 'CLI-' } },
      orderBy: { client_code: 'desc' },
      select: { client_code: true },
    });

    let nextNum = 1;
    const match = lastClient?.client_code?.match(/CLI-(\d+)/);
    if (match) nextNum = parseInt(match[1], 10) + 1;
    return `CLI-${String(nextNum).padStart(5, '0')}`;
  }

  async findByNormalizedPhone(normalizedPhone) {
    return this.prisma.client.findFirst({
      where: { phone: normalizedPhone, deleted_at: null },
    });
  }

  async findById(clientId) {
    return this.prisma.client.findFirst({
      where: { client_id: clientId, deleted_at: null },
    });
  }

  async findByIdWithRelations(clientId) {
    return this.prisma.client.findFirst({
      where: { client_id: clientId, deleted_at: null },
      include: {
        _count: { select: { bookings: true, enquiries: true, trips: true } },
      },
    });
  }

  async findByCompanyName(companyName) {
    return this.prisma.client.findFirst({
      where: { company_name: companyName, deleted_at: null },
    });
  }

  async findByPhone(phone) {
    return this.prisma.client.findFirst({
      where: { phone, deleted_at: null },
    });
  }

  async findByClientCode(clientCode) {
    return this.prisma.client.findFirst({
      where: { client_code: clientCode, deleted_at: null },
    });
  }

  /**
   * Find or create a client by normalized mobile.
   *
   * `tx` is honoured so callers inside a booking/enquiry transaction never
   * create an orphan client when the outer transaction rolls back.
   */
  async findOrCreateByPhone(normalizedPhone, clientData = {}, tx = null) {
    const db = tx || this.prisma;

    const existing = await db.client.findFirst({
      where: { phone: normalizedPhone, deleted_at: null },
    });

    if (existing) {
      const currentSource = normalizeSource(existing.source);
      const incomingSource = normalizeSource(clientData.source);
      const mergedSource = mergeSources(currentSource, incomingSource);

      const updates = {};
      const allowed = [
        'company_name', 'contact_person', 'email', 'address', 'city', 'state',
        'gst_number', 'pan_number', 'bank_account', 'bank_ifsc', 'bank_name',
        'upi_id', 'billing_address', 'notes',
      ];

      for (const field of allowed) {
        if (clientData[field] !== undefined && clientData[field] !== null && clientData[field] !== '') {
          // Never replace a real name with the generic placeholder.
          if (field === 'company_name' && /^(Online Customer|Unknown)$/i.test(String(clientData[field]))) {
            continue;
          }
          updates[field] = clientData[field];
        }
      }

      if (clientData.credit_limit !== undefined) updates.credit_limit = toCreditLimit(clientData.credit_limit);
      if (clientData.payment_terms !== undefined) {
        updates.payment_terms = normalizePaymentTerms(clientData.payment_terms, existing.payment_terms || 'TO_PAY_POD');
      }
      if (mergedSource !== currentSource) updates.source = mergedSource;

      if (Object.keys(updates).length) {
        updates.updated_at = new Date();
        return db.client.update({ where: { client_id: existing.client_id }, data: updates });
      }
      return existing;
    }

    const base = {
      phone: normalizedPhone,
      company_name: clean(clientData.company_name, 180) || clean(clientData.contact_person, 180) || 'Client',
      contact_person: clean(clientData.contact_person, 180),
      email: clean(clientData.email, 180),
      address: clean(clientData.address, 400),
      city: clean(clientData.city, 120),
      state: clean(clientData.state, 120) || 'Bihar',
      gst_number: clean(clientData.gst_number, 20),
      pan_number: clean(clientData.pan_number, 20),
      bank_account: clean(clientData.bank_account, 40),
      bank_ifsc: clean(clientData.bank_ifsc, 20),
      bank_name: clean(clientData.bank_name, 120),
      upi_id: clean(clientData.upi_id, 120),
      billing_address: clean(clientData.billing_address, 400),
      notes: clean(clientData.notes, 1000),
      credit_limit: toCreditLimit(clientData.credit_limit),
      payment_terms: normalizePaymentTerms(clientData.payment_terms, 'TO_PAY_POD'),
      source: normalizeSource(clientData.source),
      is_active: true,
      status: 'active',
      created_at: new Date(),
      updated_at: new Date(),
    };

    // The CLI code is unique. On a concurrent create, retry with the next code.
    let lastError;
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const clientCode = await this.generateClientCode(tx);
        return await db.client.create({ data: { ...base, client_code: clientCode } });
      } catch (err) {
        lastError = err;
        if (err?.code !== 'P2002') throw err;
      }
    }
    throw lastError;
  }

  /**
   * Match client ids to normalised phone numbers in one query set.
   */
  async phoneToClientMap() {
    const clients = await this.prisma.client.findMany({
      where: { deleted_at: null },
      select: { client_id: true, phone: true, company_name: true },
    });
    const map = new Map();
    for (const client of clients) {
      const normalized = normalizeMobile(client.phone);
      if (normalized) map.set(normalized, client.client_id);
    }
    return { map, clients };
  }

  /**
   * List clients with search/filter/sort/pagination.
   */
  async findAll(filters = {}) {
    const {
      page = 1,
      limit = 20,
      sort_by = 'created_at',
      sort_order = 'desc',
    } = filters;

    const safePage = Math.max(1, parseInt(page, 10) || 1);
    const safeLimit = Math.min(Math.max(1, parseInt(limit, 10) || 20), 1000);
    const skip = (safePage - 1) * safeLimit;
    const where = buildWhere(filters);

    const allowedSortFields = ['client_code', 'company_name', 'status', 'created_at', 'city', 'state', 'source'];
    const field = allowedSortFields.includes(sort_by) ? sort_by : 'created_at';
    const order = sort_order === 'asc' ? 'asc' : 'desc';

    const result = await withRetry(async () => {
      const [clients, total] = await Promise.all([
        this.prisma.client.findMany({
          where,
          include: {
            _count: { select: { bookings: true, enquiries: true, trips: true } },
          },
          orderBy: { [field]: order },
          skip,
          take: safeLimit,
        }),
        this.prisma.client.count({ where }),
      ]);
      return { clients, total };
    }, 'findAll clients');

    return {
      clients: result.clients,
      pagination: {
        page: safePage,
        limit: safeLimit,
        total: result.total,
        pages: Math.ceil(result.total / safeLimit),
      },
    };
  }

  /**
   * Every client matching the base filters, for KPI aggregation. The caller
   * paginates after metrics and due/overdue filters have been applied.
   */
  async findAllForAggregation(filters = {}) {
    // Source is derived from every linked booking/trip/enquiry, not only the
    // stored column. Do not pre-filter on the stale source here; the service
    // filters the effective source after aggregation.
    const where = buildWhere({ ...filters, source: '' });
    return withRetry(
      () =>
        this.prisma.client.findMany({
          where,
          orderBy: [{ created_at: 'desc' }, { client_id: 'desc' }],
          take: Math.min(Number(filters.scanLimit) || 5000, 5000),
        }),
      'findAllForAggregation clients'
    );
  }

  async searchForLookup(search = '') {
    const where = { deleted_at: null };
    const searchWhere = buildSearchWhere(search);
    if (searchWhere.length) where.OR = searchWhere;

    return this.prisma.client.findMany({
      where,
      select: {
        client_id: true,
        client_code: true,
        company_name: true,
        contact_person: true,
        phone: true,
        email: true,
        city: true,
        state: true,
        gst_number: true,
        source: true,
        status: true,
      },
      orderBy: { company_name: 'asc' },
      take: 50,
    });
  }

  async create(data) {
    const clientCode = await this.generateClientCode();
    return this.prisma.client.create({
      data: { ...data, client_code: clientCode },
      select: CLIENT_SELECT,
    });
  }

  async update(clientId, data) {
    return this.prisma.client.update({
      where: { client_id: clientId },
      data: { ...data, updated_at: new Date() },
      select: CLIENT_SELECT,
    });
  }

  async softDelete(clientId) {
    return this.prisma.client.update({
      where: { client_id: clientId },
      data: {
        deleted_at: new Date(),
        is_active: false,
        status: 'inactive',
        updated_at: new Date(),
      },
    });
  }

  async deactivate(clientId) {
    return this.prisma.client.update({
      where: { client_id: clientId },
      data: { is_active: false, status: 'inactive', updated_at: new Date() },
      select: CLIENT_SELECT,
    });
  }

  async reactivate(clientId) {
    return this.prisma.client.update({
      where: { client_id: clientId },
      data: { is_active: true, status: 'active', updated_at: new Date() },
      select: CLIENT_SELECT,
    });
  }

  async countActive() {
    return this.prisma.client.count({
      where: { deleted_at: null, is_active: true },
    });
  }
}

module.exports = ClientRepository;
module.exports.normalizeMobile = normalizeMobile;
module.exports.normalizeSource = normalizeSource;
module.exports.normalizePaymentTerms = normalizePaymentTerms;
module.exports.mergeSources = mergeSources;
module.exports.VALID_SOURCES = VALID_SOURCES;
