/**
 * Client Routes - Admin
 * CRUD for offline corporate clients + unified client 360° history.
 */

const express = require('express');
const router = express.Router();
const { body, param, query, validationResult } = require('express-validator');
const { protect, isDatabaseConnectionError, withDbRetry } = require('../middleware/auth');
const ClientService = require('../services/ClientService');
const CanonicalFinancialService = require('../services/CanonicalFinancialService');

const clientService = new ClientService();
const canonicalFinancialService = new CanonicalFinancialService();

// Admin access middleware
const adminCheck = (req, res, next) => {
  if (req.user.role !== 'admin' && req.user.role !== 'super_admin' && req.user.role !== 'operator') {
    return res.status(403).json({ success: false, message: 'Access denied. Admin only.' });
  }
  next();
};

const handleValidation = (req, res, next) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(400).json({ success: false, errors: errors.array() });
  }
  next();
};

const handleError = (res, error, defaultMsg = 'Server error') => {
  console.error('Client route error:', error);
  if (error.code === 'CLIENT_ALREADY_EXISTS') {
    return res.status(409).json({ success: false, message: error.message, data: error.data });
  }
  if (error.code === 'P2002') {
    return res.status(400).json({ success: false, message: 'A client with this phone or company name already exists' });
  }
  if (error.name === 'NotFoundError' || (error.statusCode === 404)) {
    return res.status(404).json({ success: false, message: error.message || 'Client not found' });
  }
  if (error.name === 'ValidationError' || error.statusCode === 400) {
    return res.status(400).json({ success: false, message: error.message, details: error.details || [] });
  }
  if (isDatabaseConnectionError(error)) {
    return res.status(503).json({
      success: false,
      message: 'Database waking up, please retry in a few seconds',
      errorCode: 'SERVICE_UNAVAILABLE',
    });
  }
  res.status(500).json({ success: false, message: error.message || defaultMsg });
};

/**
 * Accept both the modern API vocabulary (name, mobile, gstin, pan,
 * paymentTerms) and the legacy snake_case column names. Keeping this in one
 * place means POST, PATCH and PUT can never drift apart.
 */
const normalizeClientPayload = (req, res, next) => {
  const body = req.body && typeof req.body === 'object' ? req.body : {};
  req.body = {
    ...body,
    company_name: body.company_name ?? body.name,
    contact_person: body.contact_person ?? body.contactPerson,
    phone: body.phone ?? body.mobile,
    gst_number: body.gst_number ?? body.gstin,
    pan_number: body.pan_number ?? body.pan,
    billing_address: body.billing_address ?? body.billingAddress,
    credit_limit: body.credit_limit ?? body.creditLimit,
    payment_terms: body.payment_terms ?? body.paymentTerms,
  };
  next();
};

const getClientId = (req, res) => {
  const clientId = Number(req.params.id);
  if (!Number.isInteger(clientId) || clientId <= 0) {
    res.status(400).json({ success: false, message: 'Invalid client ID' });
    return null;
  }
  return clientId;
};

// ============================
// ENHANCED CLIENT LIST WITH KPIs
// ============================

// List clients with KPIs and source breakdown
router.get('/', protect, adminCheck, async (req, res) => {
  try {
    const filters = {
      page: parseInt(req.query.page) || 1,
      limit: parseInt(req.query.limit) || 20,
      search: req.query.search || '',
      status: req.query.status || '',
      city: req.query.city || '',
      state: req.query.state || '',
      source: req.query.source || '',
      dueFilter: req.query.dueFilter || req.query.paymentFilter || '',
      sort_by: req.query.sort_by || 'created_at',
      sort_order: req.query.sort_order || 'desc',
    };

    const result = await withDbRetry(() => clientService.getClientListWithKPIs(filters));

    res.json({ 
      success: true, 
      data: result.clients, 
      pagination: result.pagination,
      kpis: result.kpis,
    });
  } catch (error) {
    handleError(res, error);
  }
});

// ============================
// CLIENT 360° HISTORY
// ============================

// Get complete client history (profile, bookings/trips, enquiries, ledger)
router.get('/:id/history', protect, adminCheck, async (req, res) => {
  try {
    const clientId = parseInt(req.params.id);
    if (isNaN(clientId)) return res.status(400).json({ success: false, message: 'Invalid client ID' });

    const history = await withDbRetry(() => clientService.getClientHistory(clientId));

    res.json({
      success: true,
      data: history,
    });
  } catch (error) {
    handleError(res, error);
  }
});

// ============================
// CLIENT CRUD
// ============================

// Get client by ID with financial summary (legacy - kept for compatibility)
router.get('/:id', protect, adminCheck, async (req, res) => {
  try {
    const clientId = parseInt(req.params.id);
    if (isNaN(clientId)) return res.status(400).json({ success: false, message: 'Invalid client ID' });

    const client = await clientService.getClientProfile(clientId);
    if (!client) return res.status(404).json({ success: false, message: 'Client not found' });

    const financials = await canonicalFinancialService.calculateClientFinancials(clientId);

    res.json({
      success: true,
      data: {
        ...client,
        financials,
      },
    });
  } catch (error) {
    handleError(res, error);
  }
});

// Get client statement
router.get('/:id/statement', protect, adminCheck, async (req, res) => {
  try {
    const clientId = parseInt(req.params.id);
    if (isNaN(clientId)) return res.status(400).json({ success: false, message: 'Invalid client ID' });

    const statement = await canonicalFinancialService.getClientStatement(clientId);

    res.json({
      success: true,
      data: statement,
    });
  } catch (error) {
    handleError(res, error);
  }
});

// Get client trips with financials
router.get('/:id/trips', protect, adminCheck, async (req, res) => {
  try {
    const clientId = parseInt(req.params.id);
    if (isNaN(clientId)) return res.status(400).json({ success: false, message: 'Invalid client ID' });

    const trips = await canonicalFinancialService.prisma.trip.findMany({
      where: { client_id: clientId },
      include: {
        financialTransactions: true,
        driver: { select: { driver_id: true, driver_name: true } },
        transportOwner: { select: { owner_id: true, owner_name: true } },
        vehicle: { select: { vehicle_id: true, vehicle_number: true } },
      },
      orderBy: { trip_date: 'desc' },
    });

    const tripsWithFinancials = trips.map((trip) => {
      const financials = canonicalFinancialService._computeTripFinancials(trip);
      return {
        tripId: trip.trip_id,
        tripNumber: trip.trip_number,
        status: trip.status,
        tripDate: trip.trip_date,
        route: `${trip.pickup_city} → ${trip.drop_city}`,
        vehicle: trip.vehicle?.vehicle_number || '-',
        driver: trip.driver?.driver_name || '-',
        owner: trip.transportOwner?.owner_name || '-',
        freight: financials.freight,
        paid: financials.customerCollected,
        due: financials.customerDue,
        paymentStatus: financials.customerPaymentStatus,
      };
    });

    res.json({
      success: true,
      data: tripsWithFinancials,
    });
  } catch (error) {
    handleError(res, error);
  }
});

const clientPayloadValidators = [
  body('company_name').trim().notEmpty().withMessage('Client name is required'),
  body('phone')
    .trim()
    .notEmpty()
    .withMessage('Mobile number is required')
    .bail()
    .custom((value) => {
      const digits = String(value).replace(/\D/g, '').slice(-10);
      if (!/^[6-9]\d{9}$/.test(digits)) {
        throw new Error('Mobile must be a valid 10-digit Indian number starting with 6-9');
      }
      return true;
    }),
  body('email').optional({ values: 'falsy' }).trim().isEmail().withMessage('Valid email is required'),
  body('gst_number')
    .optional({ values: 'falsy' })
    .trim()
    .toUpperCase()
    .matches(/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/)
    .withMessage('GSTIN must be a valid 15-character Indian GSTIN'),
  body('pan_number')
    .optional({ values: 'falsy' })
    .trim()
    .toUpperCase()
    .matches(/^[A-Z]{5}[0-9]{4}[A-Z]$/)
    .withMessage('PAN must be a valid 10-character PAN'),
  body('status')
    .optional({ values: 'falsy' })
    .isIn(['active', 'inactive', 'suspended'])
    .withMessage('Status must be active, inactive or suspended'),
  body('credit_limit')
    .optional({ values: 'null' })
    .isNumeric()
    .withMessage('Credit limit must be a number'),
  body('payment_terms')
    .optional({ values: 'falsy' })
    .isIn([
      'ADVANCE', 'TO_PAY_POD', 'NET_7', 'NET_15', 'NET_30',
      'Advance', 'To-Pay on POD', '7 Days', '15 Days', '30 Days',
    ])
    .withMessage('Valid payment terms required'),
  body('source')
    .optional({ values: 'falsy' })
    .isIn(['ONLINE_PORTAL', 'OFFLINE_MANUAL', 'ENQUIRY', 'OMNICHANNEL', 'ONLINE', 'MANUAL', 'HYBRID'])
    .withMessage('Valid source required'),
];

// Create client
router.post('/', protect, adminCheck, normalizeClientPayload, clientPayloadValidators, handleValidation, async (req, res) => {
  try {
    const client = await clientService.createClient(req.body);
    res.status(201).json({
      success: true,
      message: 'Client created successfully',
      data: client,
    });
  } catch (error) {
    handleError(res, error);
  }
});

// Update client — PATCH for partial edits, PUT kept for older clients.
const updateClientHandler = async (req, res) => {
  try {
    const clientId = getClientId(req, res);
    if (!clientId) return;

    const client = await clientService.updateClient(clientId, req.body);
    res.json({
      success: true,
      message: 'Client updated successfully',
      data: client,
    });
  } catch (error) {
    handleError(res, error);
  }
};

router.patch('/:id', protect, adminCheck, normalizeClientPayload, updateClientHandler);
router.put('/:id', protect, adminCheck, normalizeClientPayload, updateClientHandler);

// Deactivate client
router.patch('/:id/deactivate', protect, adminCheck, async (req, res) => {
  try {
    const clientId = parseInt(req.params.id);
    if (isNaN(clientId)) return res.status(400).json({ success: false, message: 'Invalid client ID' });

    const client = await clientService.deactivateClient(clientId);
    res.json({
      success: true,
      message: 'Client deactivated successfully',
      data: client,
    });
  } catch (error) {
    handleError(res, error);
  }
});

// Reactivate client
router.patch('/:id/reactivate', protect, adminCheck, async (req, res) => {
  try {
    const clientId = parseInt(req.params.id);
    if (isNaN(clientId)) return res.status(400).json({ success: false, message: 'Invalid client ID' });

    const client = await clientService.reactivateClient(clientId);
    res.json({
      success: true,
      message: 'Client reactivated successfully',
      data: client,
    });
  } catch (error) {
    handleError(res, error);
  }
});

// ============================
// BACKFILL CLIENT LINKS
// ============================

// Backfill client_id on existing bookings/enquiries by matching mobile
router.post('/backfill', protect, adminCheck, async (req, res) => {
  try {
    const result = await clientService.backfillClientLinks();
    res.json({
      success: true,
      message: 'Client links backfilled successfully',
      data: result,
    });
  } catch (error) {
    handleError(res, error);
  }
});

// ============================
// SUMMARY DRILL-DOWN ENDPOINTS
// ============================

// Outstanding collections summary (POD pending + overdue)
router.get('/summary/outstanding', protect, adminCheck, async (req, res) => {
  try {
    const summary = await withDbRetry(() => clientService.getOutstandingSummary());
    res.json({ success: true, data: summary });
  } catch (error) {
    handleError(res, error);
  }
});

// Commission/brokerage summary
router.get('/summary/commission', protect, adminCheck, async (req, res) => {
  try {
    const summary = await withDbRetry(() => clientService.getCommissionSummary());
    res.json({ success: true, data: summary });
  } catch (error) {
    handleError(res, error);
  }
});

// ============================
// CLIENT LOOKUP (for trip creation)
// ============================

// Search clients for trip creation
router.get('/lookup/search', protect, async (req, res) => {
  try {
    const search = req.query.search || '';
    const clients = await clientService.searchForLookup(search);
    res.json({ success: true, data: clients });
  } catch (error) {
    console.error('Client lookup error:', error);
    res.status(500).json({ success: false, message: error.message || 'Server error' });
  }
});

module.exports = router;