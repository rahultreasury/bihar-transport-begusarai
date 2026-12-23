import axios from 'axios';

import { clearStoredAuth } from './authStorage';

// In development, use relative URLs so the Vite proxy forwards requests
// to the backend (avoids CORS issues when frontend and backend are on
// different ports). In production, VITE_API_URL must be set explicitly.
const API_URL = import.meta.env.VITE_API_URL || (import.meta.env.DEV ? '/api' : 'http://localhost:3000/api');

const api = axios.create({
  baseURL: API_URL,
  headers: {
    'Content-Type': 'application/json'
  },
  // 25s — above the backend's 10s pool wait + Neon cold-start/query time
  // (a 12s client cutoff aborted requests while the server was still working),
  // while still bounding genuinely hung requests.
  timeout: 25000,
});

// Add token to requests
api.interceptors.request.use(
  (config) => {
    const token = localStorage.getItem('token');
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  (error) => {
    return Promise.reject(error);
  }
);

// Handle response errors
api.interceptors.response.use(
  (response) => response,
  (error) => {
    // HTTP 304 (Not Modified) is normally consumed by the browser's HTTP cache,
    // which merges the cached body and exposes a 200 to XHR. Some proxies/dev
    // setups surface the raw 304 with an empty body, which axios rejects and
    // callers would then see `undefined` data. Retry the GET once with a unique
    // query param to force a full 200 payload.
    if (error.response?.status === 304 && error.config) {
      const method = String(error.config.method || 'get').toLowerCase();
      if (method === 'get' && !error.config._bt304Retry) {
        return api.request({
          ...error.config,
          _bt304Retry: true,
          params: {
            ...(error.config.params || {}),
            _bt_cache_bust: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
          },
        });
      }
    }

    // Normalize timeout / network errors so the UI can show meaningful messages.
    if (!error.response) {
      if (error.code === 'ECONNABORTED' || error.message?.includes('timeout')) {
        error._isTimeout = true;
      } else {
        error._isNetworkError = true;
      }
    }

    // Mark service-unavailable (503) responses so the UI can show a temporary
    // outage message WITHOUT logging the user out. A database outage is not an
    // authentication failure.
    if (error.response?.status === 503) {
      error._isServiceUnavailable = true;
    }

    // Only handle 401 on protected routes, not auth endpoints (login/signup)
    const authPaths = ['/auth/login', '/auth/admin-login', '/auth/partner-login', '/auth/signup', '/auth/driver-signup', '/auth/admin/me'];
    const requestUrl = error.config?.url || '';
    const isAuthRequest = authPaths.some(path => requestUrl.includes(path));

    // The enquiry endpoints authorise with a scoped guest token, not the user
    // JWT. A 401 there means "this link expired on this device" — a message the
    // enquiry page renders itself with a recovery path. Redirecting to /login
    // there would throw the customer off a page they never needed an account for.
    const isEnquiryRequest = requestUrl.includes('/enquiries');

    // A genuine 401 invalidates the session. Never clear auth for 503 (database
    // outage), network errors, or timeouts — those are transient and the stored
    // token remains valid once the backend recovers.
    if (error.response?.status === 401 && !isAuthRequest && !isEnquiryRequest) {
      // Clear persisted auth + dispatch auth:changed so AuthContext clears
      // runtime state, then let ProtectedRoute redirect to /login.
      clearStoredAuth();
      // guard against a hard reload loop: only hard-navigate if we are not
      // already on an auth-related page, and only navigate once to prevent
      // multiple simultaneous failed requests from triggering repeated redirects.
      const currentPath = window.location.pathname || '';
      if (!currentPath.startsWith('/login') && !window.__bt_logging_out) {
        window.__bt_logging_out = true;
        window.location.href = '/login';
      }
    }
    return Promise.reject(error);
  }
);

// Auth APIs
export const authAPI = {
  signup: (data) => api.post('/auth/signup', data),
  driverSignup: (data) => api.post('/auth/driver-signup', data),
  login: (data) => api.post('/auth/login', data),
  adminLogin: (data) => api.post('/auth/admin-login', data),
  partnerLogin: (data) => api.post('/auth/partner-login', data),
  getMe: (config) => api.get('/auth/me', config),
  adminMe: (config) => api.get('/auth/admin/me', config),
  updateProfile: (data) => api.put('/auth/profile', data),
  forgotPassword: (data) => api.post('/auth/forgot-password', data),
  resetPassword: (data) => api.post('/auth/reset-password', data),
  changePassword: (data) => api.post('/auth/change-password', data)
};

// Booking APIs
export const bookingAPI = {
  // Canonical MVP booking endpoint (guest / unauthenticated)
  create: (data) => api.post('/booking', data),
  // Authenticated customer booking — uses JWT user identity
  createAuthenticated: (data) => api.post('/bookings/create', data),
  getMyBookings: () => api.get('/bookings/my-bookings'),
  getUserBookings: (userId) => api.get(`/bookings/user/${userId}`),
  getBooking: (id) => api.get(`/bookings/${id}`),
  cancelBooking: (id) => api.put(`/bookings/${id}/cancel`),
  trackBooking: (reference) => api.get(`/bookings/track/${reference}`),
  trackBookingByReference: (reference) => api.get(`/tracking/bookings/${reference}`),
  // Quote-based booking workflow — customer responses
  acceptQuote: (id) => api.post(`/bookings/${id}/quote/accept`),
  rejectQuote: (id) => api.post(`/bookings/${id}/quote/reject`),
  // Public quote responses keyed by booking reference — no authentication
  // required so guest customers (public tracking page) can accept/reject.
  acceptQuoteByReference: (reference) => api.post(`/bookings/track/${reference}/quote/accept`),
  rejectQuoteByReference: (reference) => api.post(`/bookings/track/${reference}/quote/reject`)
};

// Driver APIs
export const driverAPI = {
  getAvailableJobs: () => api.get('/drivers/available-jobs'),
  acceptJob: (bookingId, vehicleId) => api.post(`/drivers/accept-job/${bookingId}`, { vehicle_id: vehicleId }),
  getMyJobs: () => api.get('/drivers/my-jobs'),
  updateJobStatus: (bookingId, status, notes) => api.put(`/drivers/update-status/${bookingId}`, { status, notes }),
  getMyVehicles: () => api.get('/drivers/my-vehicles'),
  registerVehicle: (data) => api.post('/drivers/register-vehicle', data),
  getStats: () => api.get('/drivers/stats'),

  // Trip Financial (Driver view - NO customer fare, NO BT margin)
  getTripFinancial: (bookingId) => api.get(`/trips/${bookingId}/financial`),
  getTripFinancialTimeline: (bookingId) => api.get(`/trips/${bookingId}/financial/timeline`),
  getTripAdvances: (bookingId) => api.get(`/trips/${bookingId}/advances`),
  getTripSettlement: (bookingId) => api.get(`/trips/${bookingId}/settlements`),

  // Transaction Ledger
  getTripTransactions: (bookingId) => api.get(`/trips/${bookingId}/transactions`),
  getTripTransactionLedger: (bookingId) => api.get(`/trips/${bookingId}/transactions/ledger`),
  getTripPartyBalances: (bookingId) => api.get(`/trips/${bookingId}/transactions/balances`),
};

// Admin APIs
export const adminAPI = {
  getDashboard: () => api.get('/admin/dashboard'),
  // Vehicles in Transit fleet monitor — real DISPATCHED + IN_TRANSIT trips only.
  // Filters: search, route, expectedDate (YYYY-MM-DD), status, location, page, limit.
  getInTransitTrips: (params) => api.get('/admin/trips/in-transit', { params }),
  getUsers: (params) => api.get('/admin/users', { params }),
  // Active internal staff (admin / super_admin / operator) for operator
  // attribution selects (e.g. POD "Received by"). Read-only, admin-gated.
  getStaff: (params) => api.get('/admin/staff', { params }),
  getDrivers: (params) => api.get('/admin/drivers', { params }),
  getDriver: (id) => api.get(`/admin/drivers/${id}`),
  getVehicles: (params) => api.get('/admin/vehicles', { params }),
  getVehicle: (id) => api.get(`/admin/vehicles/${id}`),
  getVehicleStats: () => api.get('/admin/vehicles/stats'),
  getBookings: (params) => api.get('/admin/bookings', { params }),
  getLifecycleCounts: (params) => api.get('/admin/bookings/lifecycle-counts', { params }),
  getLifecycleSummary: (params) => api.get('/admin/bookings/lifecycle-summary', { params }),
  getKpis: (params) => api.get('/admin/bookings/kpis', { params }),
  getBooking: (id) => api.get(`/admin/bookings/${id}`),
  // Read a booking by its CANONICAL booking_number (BTB-XXXXX) or legacy
  // reference. Used by the read-only detail page and dedicated assign pages,
  // all of which are navigated by booking number.
  getBookingByNumber: (bookingNumber) => api.get(`/admin/bookings/by-number/${encodeURIComponent(bookingNumber)}`),
  updateBooking: (id, data) => api.put(`/admin/bookings/${id}`, data),
  deleteBooking: (id) => api.delete(`/admin/bookings/${id}`),
  getDeletionSummary: (id) => api.get(`/admin/bookings/${id}/deletion-summary`),
  deletionAction: (id, action, confirmationCode) => api.post(`/admin/bookings/${id}/deletion-action`, { action, confirmation_code: confirmationCode }),
updateBookingStatus: (id, status) => api.patch(`/admin/bookings/${id}/status`, { status }),
  bulkConfirm: (bookingIds) => api.post('/admin/bookings/bulk-confirm', { bookingIds }),
  bulkCancel: (bookingIds) => api.post('/admin/bookings/bulk-cancel', { bookingIds }),
  bulkUpdateStatus: (bookingIds, status) => api.post('/admin/bookings/bulk-status', { bookingIds, status }),
  verifyDriver: (id) => api.put(`/admin/drivers/${id}/verify`),
  verifyVehicle: (id) => api.put(`/admin/vehicles/${id}/verify`),
toggleUserStatus: (id, isActive) => api.put(`/admin/users/${id}/status`, { is_active: isActive }),
  assignDriver: (bookingId, driverId) => api.post(`/admin/bookings/${bookingId}/assign-driver`, { driver_id: driverId }),
getAvailableDrivers: () => api.get('/admin/drivers', { params: { status: 'available', limit: 100 } }),
  // Returns available drivers WITH their associated vehicles in one call
  // (used by the Booking Details "Send Quote" driver/vehicle selection).
getDriversWithVehicles: (params) => api.get('/admin/drivers/drivers-with-vehicles', { params }),
  // Scalable driver lookup for the Booking Assignment picker (10k+ drivers).
  // Server-side pagination + search + filters + trip stats in ONE call.
  // Each driver carries its assigned vehicle (one-driver-one-vehicle).
  getAssignableDrivers: (params) => api.get('/admin/booking-drivers', { params }),
  assignVehicle: (bookingId, vehicleId) => api.post(`/admin/bookings/${bookingId}/assign-vehicle`, { vehicle_id: vehicleId }),
  // CANONICAL driver assignment. Persists driver_id, the vehicle resolved from
  // the driver's registered vehicle, and the owner/partner on the BOOKING ROW,
  // so the assignment survives a refresh. Pass { clear: true } to unassign —
  // this is the only normal path that removes an assignment.
  assignBookingDriver: (bookingId, data) => api.post(`/admin/bookings/${bookingId}/assign-driver`, data),
  // ---------------------------------------------------------------------------
  // PHASE B — THE CANONICAL QUOTATION / RATE MODULE
  // ---------------------------------------------------------------------------
  // The ENQUIRY owns the quotation:
  //     ENQUIRY → GIVE RATE → RATE QUOTED → CONFIRM ORDER → ORDER CONFIRMED
  //
  // These are the four client document §2 actions. Every one of them is a real
  // backend call; there is no optimistic local state and no client-side money.
  // The server recomputes every total and the response is what gets rendered.
  //
  //   getQuotation      → read the persisted quotation (null when never quoted)
  //   saveQuotation     → "[Save Quotation]"    (creates or updates in place)
  //   sendQuotation     → "[Send Quotation]"   (publishes; enquiry stays OPEN)
  //   downloadQuotation → "[Download Quotation]" (real PDF from the DB)
  //   confirmQuotationOrder → "[Confirm Order]" (exactly one order, idempotent)
  getQuotation: (enquiryId) => api.get(`/admin/enquiries/${enquiryId}/quotation`),
  saveQuotation: (enquiryId, data) => api.post(`/admin/enquiries/${enquiryId}/quotation`, data),
  sendQuotation: (enquiryId) => api.post(`/admin/enquiries/${enquiryId}/quotation/send`),
  confirmQuotationOrder: (enquiryId) => api.post(`/admin/enquiries/${enquiryId}/quotation/confirm-order`),
  // The PDF is a binary download, so it uses the configured axios instance
  // directly with responseType 'blob' rather than the JSON helper.
  downloadQuotation: (enquiryId) =>
    api.get(`/admin/enquiries/${enquiryId}/quotation/download`, { responseType: 'blob' }),

  // Quote workflow — admin reserves driver + vehicle and sends final quote
  // (BOOKING-level path. Retained untouched for existing booking screens; the
  //  quotation workflow above is the enquiry-based canonical one.)
  sendQuote: (bookingId, data) => api.post(`/admin/bookings/${bookingId}/send-quote`, data),
  // Send quote using already-assigned driver (no driver selection needed)
  sendAdminQuote: (bookingId, data) => api.post(`/admin/bookings/${bookingId}/quote`, data),

  // ---------------------------------------------------------------------------
  // MANUAL ORDER CREATION
  // ---------------------------------------------------------------------------
  // Create a manual order (phone/offline booking) directly from admin dashboard.
  // This is the primary entry point for the "Create Order" button in the
  // Admin Order / Trip Master.
  createManualOrder: (data) => api.post('/admin/orders/manual', data),
  getManualOrderLookups: (params) => api.get('/admin/orders/manual/lookups', { params }),

  // ---------------------------------------------------------------------------
  // ENQUIRY WORKFLOW (the six-stage admin rail)
  // ---------------------------------------------------------------------------
  // These are thin clients for the booking module's own workflow endpoints.
  // The stage the admin sees is always derived from the booking row the
  // backend persists — nothing here invents state.
  //
  // STAGE 1 → 2 : Request Received → Under Review
  startReview: (bookingId) => api.post(`/admin/bookings/${bookingId}/start-review`),
  // STAGE 2 → 3 : Under Review → Quote Prepared (saves a draft, notifies nobody)
  prepareQuote: (bookingId, data) => api.post(`/admin/bookings/${bookingId}/prepare-quote`, data),
  // STAGE 5 → 6 : Customer Accepted → Confirmed (existing confirm path)
  confirmBooking: (bookingId) => api.patch(`/admin/bookings/${bookingId}/status`, { status: 'confirmed' }),
  // The real booking_events audit trail, newest first
  getWorkflowTimeline: (bookingId, params) =>
    api.get(`/admin/bookings/${bookingId}/workflow-timeline`, { params }),
  // Prefills the EXISTING POST /api/trips body from the confirmed booking
  getTripDraft: (bookingId) => api.get(`/admin/bookings/${bookingId}/trip-draft`),

  // Driver Management Module (Market Drivers - full CRUD + actions)
  getDriverStats: () => api.get('/admin/drivers/stats'),
  getDriver: (id) => api.get(`/admin/drivers/${id}`),
  createDriver: (data) => api.post('/admin/drivers', data),
updateDriver: (id, data) => api.put(`/admin/drivers/${id}`, data),
  deleteDriver: (id) => api.delete(`/admin/drivers/${id}`),
  bulkDeleteDrivers: (ids) => api.post('/admin/drivers/bulk-delete', { ids }),
  toggleDriverStatus: (id, status) => api.patch(`/admin/drivers/${id}/status`, { status }),
  getDriverTrips: (id, params) => api.get(`/admin/drivers/${id}/trips`, { params }),
  getDriverTimeline: (id) => api.get(`/admin/drivers/${id}/timeline`),

  // Driver Transactions
  recordDriverTransaction: (id, data) => api.post(`/admin/drivers/${id}/transactions`, data),
  getDriverTransactions: (id, params) => api.get(`/admin/drivers/${id}/transactions`, { params }),

// Driver Vehicle Assignment
  getAvailableVehicles: (driverId) => api.get(`/admin/drivers/${driverId}/vehicles/available`),
  assignVehicleToDriver: (driverId, vehicleId) => api.post(`/admin/drivers/${driverId}/assign-vehicle`, { vehicle_id: vehicleId }),

  // Partner Management (Transport Partners/Owners)
  getPartnerStats: (enhanced) => api.get('/admin/partners/stats', { params: { enhanced: enhanced ? 'true' : 'false' } }),
  getPartners: (params) => api.get('/admin/partners', { params }),
  getPartner: (id) => api.get(`/admin/partners/${id}`),
  createPartner: (data) => api.post('/admin/partners', data),
  updatePartner: (id, data) => api.put(`/admin/partners/${id}`, data),
  deletePartner: (id) => api.delete(`/admin/partners/${id}`),
  togglePartnerStatus: (id, status) => api.patch(`/admin/partners/${id}/status`, { status }),

  // Partner Dashboard
  getPartnerDashboard: (id) => api.get(`/admin/partners/${id}/dashboard`),

  // Partner Sourced Vehicles
  getPartnerSourcedVehicles: (id) => api.get(`/admin/partners/${id}/sourced-vehicles`),
  addPartnerSourcedVehicle: (id, data) => api.post(`/admin/partners/${id}/sourced-vehicles`, data),
  updatePartnerSourcedVehicle: (vehicleId, data) => api.put(`/admin/partners/sourced-vehicles/${vehicleId}`, data),
  removePartnerSourcedVehicle: (vehicleId) => api.delete(`/admin/partners/sourced-vehicles/${vehicleId}`),

  // Partner Ledger
  getPartnerLedger: (id, params) => api.get(`/admin/partners/${id}/ledger`, { params }),
  recordPartnerTransaction: (id, data) => api.post(`/admin/partners/${id}/ledger`, data),
  recordPartnerReversal: (id, data) => api.post(`/admin/partners/${id}/ledger/reversal`, data),

  // Partner Payments
  getPartnerPayments: (id, params) => api.get(`/admin/partners/${id}/payments`, { params }),
  recordPartnerPayment: (id, data) => api.post(`/admin/partners/${id}/payments`, data),

  // Partner Settlements
  getPartnerSettlements: (id, params) => api.get(`/admin/partners/${id}/settlements`, { params }),
  generateSettlement: (data) => api.post('/admin/settlements/generate', data),
  getAllSettlements: (params) => api.get('/admin/settlements', { params }),
  getSettlement: (id) => api.get(`/admin/settlements/${id}`),
  updateSettlementStatus: (id, status) => api.patch(`/admin/settlements/${id}/status`, { status }),
  lockSettlement: (id) => api.post(`/admin/settlements/${id}/lock`),

  // Partner Documents
  getPartnerDocuments: (id) => api.get(`/admin/partners/${id}/documents`),
  uploadPartnerDocument: (id, data) => api.post(`/admin/partners/${id}/documents`, data),
  deletePartnerDocument: (id, docId) => api.delete(`/admin/partners/${id}/documents/${docId}`),

  // Partner Driver Assignment
  getPartnerDrivers: (id) => api.get(`/admin/partners/${id}/drivers`),
  assignDriverToPartner: (id, driverId) => api.post(`/admin/partners/${id}/assign-driver`, { driver_id: driverId }),
  unassignDriverFromPartner: (id, driverId) => api.post(`/admin/partners/${id}/unassign-driver`, { driver_id: driverId }),

  // Owner Module Enhancements
  getOwnerStats: () => api.get('/admin/partners/stats', { params: { enhanced: 'true' } }),
  getTodayAssignedTrips: (partnerId) => api.get('/admin/partners/today-trips', { params: partnerId ? { partner_id: partnerId } : {} }),
  getOwnerBookings: (id, params) => api.get(`/admin/partners/${id}/bookings`, { params }),
  getCommissionSummary: (id) => api.get(`/admin/partners/${id}/commission`),

  /**
   * The trip's OPERATIONAL workflow: where it is, where it may go next, its
   * loading facts, its planned vs actual figures, its document checklist, and
   * the canonical lifecycle `stage` (current stage, next action, rail nodes).
   *
   * This is the ONE call the Order / Trip Master uses to decide what to show and
   * what to offer. The server resolves it from `Trip.status` alone, so the rail,
   * the next action and the status cards can never disagree with each other.
   */
  getTripWorkflow: (tripId) => api.get(`/trips/${tripId}/workflow`),

  /**
   * Get a trip by ID with all relations (vehicle, driver, owner, etc.).
   * Used by Order / Trip Master to display canonical vehicle/driver data.
   */
  getTrip: (tripId) => api.get(`/trips/${tripId}`),

  /**
   * THE OPERATIONAL ACTIONS, one per process workspace.
   *
   * These wrap endpoints that ALREADY EXIST on the backend — nothing here is a
   * new API. They exist as named client methods so each process workspace calls
   * one obvious function instead of hand-writing a URL, which is what let the
   * stepper quietly collapse into a single page in the first place.
   */
  tripOperations: {
    // ── LOADING ───────────────────────────────────────────────────────────
    // `getLoadingWorkspace` is the ONE read the Loading page makes on load:
    // header, readiness, shipment, assigned vehicle/driver, loading facts and
    // the real document checklist, all from the database (no placeholders).
    getLoadingWorkspace: (tripId) => api.get(`/trips/${tripId}/loading`),
    sendToLoading: (tripId, data) => api.post(`/trips/${tripId}/loading/send`, data),
    arriveAtLoading: (tripId, data) => api.post(`/trips/${tripId}/loading/arrive`, data),
    saveLoadingFacts: (tripId, data) => api.post(`/trips/${tripId}/loading/facts`, data),
    completeLoading: (tripId, data) => api.post(`/trips/${tripId}/loading/complete`, data),

    // ── CANCELLATION (terminal; reason preserved in timeline metadata) ──
    cancelTrip: (tripId, data) => api.post(`/trips/${tripId}/cancel`, data),

    // ── DISPATCH ──────────────────────────────────────────────────────────
    // `getDispatchWorkspace` is the ONE call the Dispatch page makes on load.
    // It returns the header, the readiness report with every blocker, the
    // shipment facts, the vehicle and its documents, the loading record, the
    // document checklist, LR/GR, the e-way bill, delivery, insurance, billing,
    // additional charges, the dispatch record and the movement history — all
    // read from the database, so the screen can never show a placeholder.
    getDispatchWorkspace: (tripId) => api.get(`/trips/${tripId}/dispatch`),
    getDispatchReadiness: (tripId) => api.get(`/trips/${tripId}/dispatch/readiness`),
    dispatchVehicle: (tripId, data) => api.post(`/trips/${tripId}/dispatch`, data),
    // Save the paperwork WITHOUT dispatching — what makes a blocker fixable.
    saveDispatchDetails: (tripId, data) => api.patch(`/trips/${tripId}/dispatch`, data),

    // LR / GR — the existing document module, not a second LR system.
    getLrGr: (tripId) => api.get(`/trips/${tripId}/dispatch/lr-gr`),
    saveLrGr: (tripId, data) => api.post(`/trips/${tripId}/dispatch/lr-gr`, data),

    // E-Way Bill. `saveEwayBill` records the INTERNAL record only; the server
    // has no government API and its response says so explicitly.
    getEwayBill: (tripId) => api.get(`/trips/${tripId}/dispatch/eway-bill`),
    saveEwayBill: (tripId, data) => api.post(`/trips/${tripId}/dispatch/eway-bill`, data),

    // Transit insurance.
    getInsurance: (tripId) => api.get(`/trips/${tripId}/dispatch/insurance`),
    saveInsurance: (tripId, data) => api.post(`/trips/${tripId}/dispatch/insurance`, data),

    // Delivery information + the POD decision.
    saveDeliveryInfo: (tripId, data) => api.post(`/trips/${tripId}/dispatch/delivery-info`, data),

    // Persistent document files. `uploadDocument` sends base64 bytes that the
    // server writes to disk; `documentFileUrl` streams one back, admin-gated.
    uploadDocument: (tripId, data) => api.post(`/trips/${tripId}/documents/upload`, data),
    documentFileUrl: (tripId, documentId) => `/api/trips/${tripId}/documents/${documentId}/file`,
    // Admin-gated binary read (the browser can't attach the Bearer token to a
    // plain anchor, so the preview modal fetches a Blob through axios).
    fetchDocumentFile: (tripId, documentId) =>
      api.get(`/trips/${tripId}/documents/${documentId}/file`, { responseType: 'blob' }),


    // ── DOCUMENTS (loading bills, e-way, LR/GR, POD) ───────────────────────
    getDocuments: (tripId) => api.get(`/trips/${tripId}/documents`),
    addDocument: (tripId, data) => api.post(`/trips/${tripId}/documents`, data),
    deleteDocument: (tripId, documentId) =>
      api.delete(`/trips/${tripId}/documents/${documentId}`),
    verifyDocument: (tripId, documentId) =>
      api.post(`/trips/${tripId}/documents/${documentId}/verify`),

    // ── TRANSIT ───────────────────────────────────────────────────────────
    getTracking: (tripId) => api.get(`/trips/${tripId}/tracking`),
    getTransitWorkspace: (tripId) => api.get(`/trips/${tripId}/transit`),
    startTransit: (tripId, data) => api.post(`/trips/${tripId}/transit/start`, data),

    // Incidents & vehicle changes — real endpoints mounted in dispatchRoutes.
    reportIncident: (tripId, data) => api.post(`/trips/${tripId}/incidents`, data),
    resolveIncident: (tripId, incidentId, data) =>
      api.post(`/trips/${tripId}/incidents/${incidentId}/resolve`, data),
    changeVehicle: (tripId, data) => api.post(`/trips/${tripId}/vehicle-changes`, data),

    // Replacement resource lookups reuse the existing vehicle-hire lookup.
    // The caller expects r.data.data to be the array in both cases.
    getLookupVehicles: async () => {
      const r = await api.get('/vehicle-hire/lookups', { params: { limit: 100 } });
      return { ...r, data: { ...r.data, data: r?.data?.data?.vehicles || [] } };
    },
    getLookupDrivers: async () => {
      const r = await api.get('/vehicle-hire/lookups', { params: { limit: 100 } });
      return { ...r, data: { ...r.data, data: r?.data?.data?.drivers || [] } };
    },

    // OPTIONAL BACKEND HOOKS — the endpoints below are not implemented in this
    // deployment yet. The UI calls them only when the operator submits the
    // corresponding form, and shows an honest error (nothing is mutated
    // locally) when the server answers 404/405/501.
    // Expected contract:
    //   PATCH /trips/:id/eta               { expected_delivery_date }
    //   POST  /trips/:id/transit/check-in  { location, remarks }
    updateEta: (tripId, data) => api.patch(`/trips/${tripId}/eta`, data),
    manualCheckIn: (tripId, data) => api.post(`/trips/${tripId}/transit/check-in`, data),

    // ── DELIVERY ──────────────────────────────────────────────────────────
    getDeliveryReadiness: (tripId) => api.get(`/trips/${tripId}/delivery/readiness`),
    getDelivery: (tripId) => api.get(`/trips/${tripId}/delivery`),
    arriveAtDestination: (tripId, data) => api.post(`/trips/${tripId}/arrival`, data),
    markDelivered: (tripId, data) => api.post(`/trips/${tripId}/delivered`, data),

    // ── POD ───────────────────────────────────────────────────────────────
    submitPod: (tripId, data) => api.post(`/trips/${tripId}/pod`, data),
    verifyPod: (tripId, documentId) => api.post(`/trips/${tripId}/pod/${documentId}/verify`),

    // ── COMPLETION ────────────────────────────────────────────────────────
    getCompletionReadiness: (tripId) => api.get(`/trips/${tripId}/completion/readiness`),
    completeTrip: (tripId, data) => api.post(`/trips/${tripId}/complete`, data),

    /**
     * §16 — MOVEMENT HISTORY. The server writes these events inside the SAME
     * request that changes a status, so this only ever READS what already
     * happened. The UI never adds, reorders or invents a row here.
     */
    getTimeline: (tripId) => api.get(`/trips/${tripId}/timeline`),
  },

  // Trip Financial (Admin view - FULL visibility including BT Margin)
  getTripFinancial: (bookingId) => api.get(`/trips/${bookingId}/financial`),
  getTripFinancialTimeline: (bookingId) => api.get(`/trips/${bookingId}/financial/timeline`),
  // Booking-linked advances (legacy)
  getTripAdvances: (bookingId) => api.get(`/trips/${bookingId}/advances`),
  getTripAdvanceSummary: (bookingId) => api.get(`/trips/${bookingId}/advances/summary`),
  createTripAdvance: (bookingId, data) => api.post(`/trips/${bookingId}/advances`, data),
  // Trip-linked advances (Phase 1 - standalone trips)
  getTripAdvancesByTripId: (tripId) => api.get(`/trips/${tripId}/advances`),
  getTripAdvanceSummaryByTripId: (tripId) => api.get(`/trips/${tripId}/advances/summary`),
  createTripAdvanceByTripId: (tripId, data) => api.post(`/trips/${tripId}/advances`, data),
  getTripSettlement: (bookingId) => api.get(`/trips/${bookingId}/settlements`),
  recordDriverSettlement: (bookingId, data) => api.post(`/trips/${bookingId}/settlements/driver`, data),
  recordOwnerSettlement: (bookingId, data) => api.post(`/trips/${bookingId}/settlements/owner`, data),
  getTripCommission: (bookingId) => api.get(`/trips/${bookingId}/commission`),
  applyTripCommission: (bookingId, data) => api.post(`/trips/${bookingId}/commission`, data),
  calculateTripFinancial: (bookingId, data) => api.post(`/trips/${bookingId}/financial/calculate`, data),

  // Transaction Ledger (Admin)
  getTripTransactions: (bookingId) => api.get(`/trips/${bookingId}/transactions`),
  getTripTransactionLedger: (bookingId) => api.get(`/trips/${bookingId}/transactions/ledger`),
  getTripPartyBalances: (bookingId) => api.get(`/trips/${bookingId}/transactions/balances`),
  createTripTransaction: (bookingId, data) => api.post(`/trips/${bookingId}/transactions`, data),
  reverseTripTransaction: (bookingId, transactionId, data) => api.post(`/trips/${bookingId}/transactions/${transactionId}/reverse`, data),

  // Trip Management (CRUD + payments)
  getTrips: (params) => api.get('/trips', { params }),
  getTripSummary: () => api.get('/trips/summary'),
  getTrip: (id) => api.get(`/trips/${id}`),
  updateTripStatus: (id, status) => api.patch(`/trips/${id}/status`, { status }),

  // Trip Financial Summary (authoritative calculation)
  getTripFinancialSummary: (tripId) => api.get(`/trips/${tripId}/financial-summary`),

  // Trip Payments
  getTripPayments: (tripId) => api.get(`/trips/${tripId}/payments`),
  addTripPayment: (tripId, data) => api.post(`/trips/${tripId}/payments`, data),

  // Trips by entity
  getTripsByDriverId: (driverId, params) => api.get(`/trips/driver/${driverId}`, { params }),
  getTripsByVehicleId: (vehicleId, params) => api.get(`/trips/vehicle/${vehicleId}`, { params }),
  getTripsByOwnerId: (ownerId, params) => api.get(`/trips/owner/${ownerId}`, { params }),

  // Partner Applications
  getPartnerApplications: (params) => api.get('/admin/partner-applications', { params }),
  getPartnerApplication: (id) => api.get(`/admin/partner-applications/${id}`),
  approvePartnerApplication: (id, data) => api.post(`/admin/partner-applications/${id}/approve`, data),
  rejectPartnerApplication: (id, data) => api.post(`/admin/partner-applications/${id}/reject`, data),

  // Vehicle Owner Management
  getVehicleOwnerStats: () => api.get('/admin/vehicle-owners/stats'),
  getVehicleOwners: (params) => api.get('/admin/vehicle-owners', { params }),
  getVehicleOwner: (id) => api.get(`/admin/vehicle-owners/${id}`),
  createVehicleOwner: (data) => api.post('/admin/vehicle-owners', data),
  updateVehicleOwner: (id, data) => api.put(`/admin/vehicle-owners/${id}`, data),
  deleteVehicleOwner: (id) => api.delete(`/admin/vehicle-owners/${id}`),
  toggleVehicleOwnerStatus: (id, status) => api.patch(`/admin/vehicle-owners/${id}/status`, { status }),
  getVehicleOwnerBookings: (id, params) => api.get(`/admin/vehicle-owners/${id}/bookings`, { params }),
  getVehicleOwnerDrivers: (id, params) => api.get(`/admin/vehicle-owners/${id}/drivers`, { params }),
  getVehicleOwnerVehicles: (id, params) => api.get(`/admin/vehicle-owners/${id}/vehicles`, { params }),
  getVehicleOwnerLedger: (id, params) => api.get(`/admin/vehicle-owners/${id}/ledger`, { params }),
  createVehicleOwnerVehicle: (id, data) => api.post(`/admin/vehicle-owners/${id}/vehicles`, data),
  // Combined Transport Resource Registration (owner + driver + vehicle in one transaction)
  registerTransportResources: (data) => api.post('/admin/transport-resources', data),
  // Vehicle RC lookup — proxied by OUR backend, which holds the Parse CarInfo
  // API key server-side. The browser never talks to Parse and never sees the key.
  // `refresh: true` bypasses the backend's short-lived lookup cache.
  lookupVehicleByNumber: (vehicleNumber, refresh = false) =>
    api.get('/vehicles/lookup', { params: { vehicleNumber, ...(refresh ? { refresh: 'true' } : {}) } }),
  getVehicleLookupStatus: () => api.get('/vehicles/lookup/status'),
  createVehicle: (data) => api.post('/admin/vehicles', data),
  updateVehicle: (id, data) => api.put(`/admin/vehicles/${id}`, data),
  getVehicleTrips: (id, params) => api.get(`/admin/vehicles/${id}/trips`, { params }),
  getAuditLogs: (params) => api.get('/admin/audit-logs', { params }),
  getEntityAuditLogs: (entityType, entityId, params) => api.get(`/admin/audit-logs/entity/${entityType}/${entityId}`, { params }),

  // Connection Workflow (Orphan Records)
  getConnectionStats: () => api.get('/admin/vehicle-owners/connections/stats'),
  getOrphanVehicles: () => api.get('/admin/vehicle-owners/connections/orphan-vehicles'),
  getOrphanDrivers: () => api.get('/admin/vehicle-owners/connections/orphan-drivers'),
  getOrphanOwners: () => api.get('/admin/vehicle-owners/connections/orphan-owners'),
  connectVehicle: (data) => api.post('/admin/vehicle-owners/connections/connect-vehicle', data),
  connectDriver: (data) => api.post('/admin/vehicle-owners/connections/connect-driver', data),

  // Vehicle-Driver Assignment
  assignDriverToVehicle: (vehicleId, driverId) => api.post(`/admin/vehicles/${vehicleId}/assign-driver`, { driver_id: driverId }),
  removeDriverFromVehicle: (vehicleId) => api.post(`/admin/vehicles/${vehicleId}/remove-driver`),
  assignVehicleToDriver: (driverId, vehicleId) => api.post(`/admin/drivers/${driverId}/assign-vehicle`, { vehicle_id: vehicleId }),

  // Partner Vehicles
  getPartnerVehicles: (partnerId, params) => api.get(`/admin/partners/${partnerId}/vehicles`, { params }),
};

// Partner Public APIs
export const partnerAPI = {
  apply: (data) => api.post('/partner/apply', data),
  getApplicationStatus: (id) => api.get(`/partner/apply/${id}/status`),
  getMe: () => api.get('/partner/me'),
  getDashboard: () => api.get('/partner/me/dashboard'),
  // Authenticated partner self-service endpoints (shared backend APIs).
  // These reuse the same /api/partner/me/* routes the Driver App will use.
  getTrips: (params) => api.get('/partner/me/trips', { params }),
  getTrip: (id) => api.get(`/partner/me/trips/${id}`),
  getVehicles: (params) => api.get('/partner/me/vehicles', { params }),
  getDrivers: (params) => api.get('/partner/me/drivers', { params }),
  assignDriverToTrip: (tripId, driverId) => api.patch(`/partner/me/trips/${tripId}/driver`, { driver_id: driverId }),
  getFinancials: () => api.get('/partner/me/financials'),
  getLedger: (params) => api.get('/partner/me/ledger', { params }),
  getPayments: (params) => api.get('/partner/me/payments', { params }),
  getSettlements: (params) => api.get('/partner/me/settlements', { params }),
  getTripTimeline: (id) => api.get(`/trips/${id}/timeline`),
};

// Delivery APIs
export const deliveryAPI = {
  updateLocation: (data) => api.post('/delivery/update-location', data),
  getLocation: (bookingId) => api.get(`/delivery/location/${bookingId}`),
  verifyOTP: (data) => api.post('/delivery/verify-otp', data),
  completeDelivery: (data) => api.post('/delivery/complete', data)
};

// Maps / Route APIs — proxied through the backend so Google API keys are
// never exposed in frontend code.
export const mapsAPI = {
  // Calculate route distance + estimated price range for a pickup/drop pair.
  // Backend (mapsController.calculatePriceHandler) calls Google Distance Matrix
  // and falls back to city-pair distances when the API is unavailable.
  calculatePrice: (data) => api.post('/calculate-price', data),
};

// Vehicle Search APIs
export const vehicleAPI = {
  search: (registrationNumber) => api.get(`/vehicles/search/${registrationNumber}`)
};

// License Search APIs
export const licenseAPI = {
  search: (licenseNumber) => api.get(`/licenses/search/${licenseNumber}`)
};

// Challan Search APIs
export const challanAPI = {
  search: (vehicleNumber) => api.get(`/challans/search/${vehicleNumber}`),
  pay: (challanId, data) => api.put(`/challans/${challanId}/pay`, data)
};

// Appointment APIs
export const appointmentAPI = {
  create: (data) => api.post('/appointments/create', data),
  getAll: (params) => api.get('/appointments', { params }),
  getSlots: (params) => api.get('/appointments/slots', { params }),
  cancel: (id) => api.put(`/appointments/${id}/cancel`)
};

// Financial APIs (canonical financial control center)
//
// Every figure here comes from the SAME backend service the dashboard totals
// use, so a card and the page it opens can never disagree. The list endpoints
// accept `page` / `limit` for pagination; omitting them returns the full set,
// which is what the summary-only callers expect.
export const financialAPI = {
  getSummary: () => api.get('/admin/financials/overview'),
  // ?status=ALL|DUE|UNPAID|PARTIALLY_PAID|OVERDUE|DUE_SOON
  // ?search= &sort=OUTSTANDING_DESC|OUTSTANDING_ASC|OLDEST_DUE|NEWEST
  getReceivables: (params) => api.get('/admin/financials/client-receivables', { params }),
  getClientDue: (params) => api.get('/admin/financials/client-due', { params }),
  getPayables: () => api.get('/admin/financials/provider-payables'),
  getPaymentsReceived: (params) => api.get('/admin/financials/payments-received', { params }),
  getTransactions: (params) => api.get('/admin/financials/transactions', { params }),
  getLedger: (params) => api.get('/admin/financials/transactions/ledger', { params }),
  getAdvances: (params) => api.get('/admin/financials/advances', { params }),
  getSettlements: (params) => api.get('/admin/financials/settlements', { params }),

  /** Commission earned, per trip — gross / commission / net kept distinct. */
  getCommission: (params) => api.get('/admin/financials/commission-earned', { params }),

  /**
   * THE DRILL-DOWNS: "who exactly", behind a total.
   * Both come from the same aggregation as the list they were opened from.
   */
  getClientLedger: (clientId, params) =>
    api.get(`/admin/financials/client-ledger/${encodeURIComponent(clientId)}`, { params }),
  getVendorLedger: (ownerId, params) =>
    api.get(`/admin/financials/vendor-ledger/${encodeURIComponent(ownerId)}`, { params }),
  getDriverLedger: (driverId, params) =>
    api.get(`/admin/financials/driver-ledger/${encodeURIComponent(driverId)}`, { params }),
};

// Database-backed Finance module.
//
// Every endpoint below is served by FinanceReportingService (read) or
// FinancePostingService (write); the browser never calculates a rupee. The
// dashboard tabs, their KPI tiles and their detail tables all call these, so a
// figure and the list that justifies it cannot disagree.
export const financeAPI = {
  getOverview: (params) => api.get('/admin/finance/overview', { params }),
  getBranches: () => api.get('/admin/finance/branches'),
  getShipmentSummary: (params) => api.get('/admin/finance/shipment-summary', { params }),
  getLookups: () => api.get('/admin/finance/lookups'),

  getReceivables: (params) => api.get('/admin/finance/receivables', { params }),
  getClientDue: (params) => api.get('/admin/finance/client-due', { params }),

  getPayables: (params) => api.get('/admin/finance/payables', { params }),
  getVendorLedger: (vendorId, params) =>
    api.get(`/admin/finance/vendor-ledger/${encodeURIComponent(vendorId)}`, { params }),

  getPaymentsReceived: (params) => api.get('/admin/finance/payments-received', { params }),
  getAdvances: (params) => api.get('/admin/finance/advances', { params }),
  getCommission: (params) => api.get('/admin/finance/commission', { params }),
  getSettlements: (params) => api.get('/admin/finance/settlements', { params }),

  getPetrolPumps: (params) => api.get('/admin/finance/petrol-pumps', { params }),
  getPumpLedger: (pumpId, params) =>
    api.get(`/admin/finance/petrol-pumps/${encodeURIComponent(pumpId)}/ledger`, { params }),

  getTransactions: (params) => api.get('/admin/finance/transactions', { params }),
  getTransactionDetail: (id, kind) => api.get(`/admin/finance/transactions/${id}`, { params: { kind } }),
  getOpeningBalances: (params) => api.get('/admin/finance/opening-balances', { params }),
  exportSection: (section, params) => api.get(`/admin/finance/export/${section}`, { params }),

  /* Posting */
  postReceipt: (data) => api.post('/admin/finance/receipts', data),
  postVendorPayment: (data) => api.post('/admin/finance/vendor-payments', data),
  postCommissionReceipt: (data) => api.post('/admin/finance/commission-receipts', data),
  postAdvance: (data) => api.post('/admin/finance/advances', data),
  adjustAdvance: (advanceId, data) => api.post(`/admin/finance/advances/${advanceId}/adjust`, data),
  postSettlement: (data) => api.post('/admin/finance/settlements', data),
  createPump: (data) => api.post('/admin/finance/petrol-pumps', data),
  postFuel: (data) => api.post('/admin/finance/petrol-pumps/fuel', data),
  createPumpBill: (data) => api.post('/admin/finance/petrol-pumps/bills', data),
  payPump: (data) => api.post('/admin/finance/petrol-pumps/payments', data),
  setOpeningBalance: (data) => api.post('/admin/finance/opening-balances', data),
  reverseTransaction: (id, data) => api.post(`/admin/finance/transactions/${id}/reverse`, data),
};

// Client APIs (with financial summary)
export const clientAPI = {
  getAll: (params) => api.get('/admin/clients', { params, timeout: 30000 }),
  getById: (id) => api.get(`/admin/clients/${id}`),
  create: (data) => api.post('/admin/clients', data),
  update: (id, data) => api.patch(`/admin/clients/${id}`, data),
  getHistory: (id) => api.get(`/admin/clients/${id}/history`, { timeout: 30000 }),
  deactivate: (id) => api.patch(`/admin/clients/${id}/deactivate`),
  reactivate: (id) => api.patch(`/admin/clients/${id}/reactivate`),
  getStatement: (id) => api.get(`/admin/clients/${id}/statement`),
  getTrips: (id) => api.get(`/admin/clients/${id}/trips`),
  search: (query) => api.get('/admin/clients/lookup/search', { params: { search: query } }),
};

// Standalone Trip Financial APIs (for trips without booking)
export const tripFinancialAPI = {  getTripFinancials: (tripId) => api.get(`/trips/${tripId}/financials`),
  getTripTransactions: (tripId) => api.get(`/trips/${tripId}/transactions`),
  recordClientPayment: (tripId, payload) => api.post(`/trips/${tripId}/payments/client`, payload),
  recordVendorTransaction: (tripId, payload) => api.post(`/trips/${tripId}/payments/vendor`, payload),
  recordTransaction: (tripId, payload) => api.post(`/trips/${tripId}/transactions`, payload),
  reverseTransaction: (tripId, transactionId) =>
    api.post(`/trips/${tripId}/transactions/${transactionId}/reverse`),
  getReceipt: (tripId, transactionId) =>
    api.get(`/trips/${tripId}/payments/${transactionId}/RECEIPT.pdf`, {
      responseType: 'blob',
    }),
  getVoucher: (tripId, transactionId) =>
    api.get(`/trips/${tripId}/payments/${transactionId}/VOUCHER.pdf`, {
      responseType: 'blob',
    }),
};

/**
 * Customer Final Billing workspace — the Bill of Supply raised from a trip.
 * The preview is rendered by the same backend PDF renderer the customer
 * receives, so the page in the iframe and the page in the download are one
 * document, not two approximations.
 */
export const tripBillingAPI = {
  getWorkspace: (tripId, params = {}) =>
    api.get(`/admin/trips/${tripId}/billing`, { params }),
  generate: (tripId, payload) =>
    api.post(`/admin/trips/${tripId}/billing`, payload, { timeout: 45000 }),
  preview: (tripId, payload, config = {}) =>
    api.post(`/admin/trips/${tripId}/billing/preview`, payload, {
      responseType: 'blob',
      timeout: 45000,
      ...config,
    }),
  getPdf: (tripId, invoiceId) =>
    api.get(`/admin/trips/${tripId}/billing/${invoiceId}/pdf`, {
      responseType: 'blob',
      timeout: 45000,
    }),
  send: (tripId, invoiceId, payload) =>
    api.post(`/admin/trips/${tripId}/billing/${invoiceId}/send`, payload, {
      timeout: 60000,
    }),
};

/**
 * The customer's copy. Only a SENT bill is ever visible here — drafts stay in
 * the admin console. `billPdfUrl` resolves through the axios base URL so the
 * link works whether the API is proxied or hosted on its own origin.
 */
export const publicBillingAPI = {
  getBill: (reference, config = {}) =>
    api.get(`/public/bookings/${encodeURIComponent(reference)}/bill`, config),
  billPdfUrl: (reference) =>
    api.getUri({ url: `/public/bookings/${encodeURIComponent(reference)}/bill.pdf` }),
};

export default api;

export const globalSearchAPI = {
  search: (query, config = {}) =>
    api.get('/admin/global-search', { params: { q: query, page: 1, limit: 10 }, ...config }),
};
