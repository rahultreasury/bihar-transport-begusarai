/**
 * dispatchRoutes.js
 * ============================================================================
 * PHASE 9 — THE DISPATCH WORKSPACE API.
 *
 * SCOPE: the dispatch act itself and the paperwork that has to exist before a
 * vehicle may leave — LR/GR, the e-way bill, transit insurance, delivery
 * information, and document upload/download. The customer invoice, the transit
 * workspace, incidents and vehicle changes are NOT here; they ship with the
 * Financial and Transit phases.
 *
 * MOUNTED AFTER `tripRoutes` and `tripFinancialRoutes` in server.js, at the same
 * `/api/trips` prefix. Every path here is NEW, so nothing shadows an existing
 * endpoint; the two Phase 4 dispatch endpoints that already existed
 * (`GET /:id/dispatch/readiness` and `POST /:id/dispatch`) were UPDATED IN PLACE
 * in tripRoutes.js rather than duplicated here.
 *
 * NO BUSINESS LOGIC IN THIS FILE (§37)
 *   Every handler is: parse the id, call ONE service method, shape the
 *   response. Readiness is computed in `TripDispatchService`, the document
 *   checklist in `TripDocumentService`, and the bytes in `TripDocumentStorage`.
 *   The rules live in services, the rules that are business POLICY live in
 *   `config/dispatchPolicy.js`.
 *
 * USER-FACING ERRORS (§36)
 *   A refusal never returns "Cannot move trip from LOADED to DISPATCHED". The
 *   services word every refusal as what is missing and what to do about it, and
 *   `sendError` passes that message straight through with the blocker list
 *   attached. The technical error still goes to the server log.
 */

const express = require('express');
const router = express.Router();

const { protect, adminOnly } = require('../middleware/auth');
const { prisma } = require('../config/prisma');
const { ValidationError, NotFoundError, ForbiddenError } = require('../utils/AppError');

const TripDispatchService = require('../services/TripDispatchService');
const TripDocumentService = require('../services/TripDocumentService');
const TripDocumentStorage = require('../services/TripDocumentStorage');
const TripTransitOpsService = require('../services/TripTransitOpsService');
const TripOperationalService = require('../services/TripOperationalService');
const { EWAY_BILL_INTEGRATION_NOTICE } = require('../services/TripDispatchService');

const dispatchService = new TripDispatchService();
const documentService = new TripDocumentService();
const documentStorage = new TripDocumentStorage();
const transitOpsService = new TripTransitOpsService();
const operationalService = new TripOperationalService();

// ===========================================================================
// HELPERS
// ===========================================================================

/**
 * Map a service error onto the right status code, keeping the OPERATOR's
 * wording intact.
 */
function sendError(res, error, logLabel) {
  console.error(logLabel, error);
  if (error instanceof ValidationError) {
    return res.status(400).json({
      success: false,
      message: error.message,
      ...(error.details?.length ? { blockers: error.details } : {}),
    });
  }
  if (error instanceof NotFoundError) {
    return res.status(404).json({ success: false, message: error.message });
  }
  if (error instanceof ForbiddenError) {
    return res.status(403).json({ success: false, message: error.message });
  }
  return res.status(500).json({ success: false, message: error.message || 'Server error' });
}

function readId(req, res) {
  const id = parseInt(req.params.id, 10);
  if (Number.isNaN(id) || id <= 0) {
    res.status(400).json({ success: false, message: 'Invalid trip ID' });
    return null;
  }
  return id;
}

/** Stream a generated PDF to the browser. */
function sendPdf(res, buffer, filename) {
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `inline; filename="${filename}"`);
  res.setHeader('Content-Length', buffer.length);
  return res.send(buffer);
}

/**
 * Accept either an already-stored reference or raw bytes.
 *
 * Two shapes are supported on purpose: a client that has its own storage passes
 * `file_url` straight through (the repository's pre-existing convention), and a
 * browser that picked a file passes `file_content` + `file_name`, which
 * `TripDocumentStorage` writes to disk. Both end up in the SAME `file_url`
 * column; there is no second place a document can live.
 *
 * @returns {Promise<{file_url: string|null, uploaded: Object|null}>}
 */
async function resolveUpload(req, tripId, documentType) {
  if (req.body?.file_content) {
    const stored = await documentStorage.store({
      tripId,
      documentType,
      fileName: req.body.file_name,
      contentBase64: req.body.file_content,
    });
    return { file_url: stored.file_url, file_name: stored.file_name, uploaded: stored };
  }
  return { file_url: req.body?.file_url || null, file_name: req.body?.file_name || null, uploaded: null };
}

// ===========================================================================
// THE DISPATCH WORKSPACE
// ===========================================================================

/**
 * GET /api/trips/:id/dispatch
 *
 * EVERYTHING the Dispatch page renders, in one response: the header, the
 * readiness report with every blocker, the shipment facts, the vehicle and its
 * documents, the loading record, the document checklist, LR/GR, the e-way bill,
 * delivery, insurance, billing, additional charges, the dispatch record and the
 * movement history.
 *
 * The stepper's current stage is NOT sent from here — it comes from
 * `GET /:id/workflow`, which is the one lifecycle projection in this system.
 */
router.get('/:id/dispatch', protect, adminOnly, async (req, res) => {
  const tripId = readId(req, res);
  if (tripId === null) return;
  try {
    const workspace = await dispatchService.getWorkspace(tripId);
    res.json({ success: true, data: workspace });
  } catch (error) {
    sendError(res, error, 'Get dispatch workspace error:');
  }
});

/**
 * PATCH /api/trips/:id/dispatch
 *
 * Save the dispatch paperwork WITHOUT dispatching. This is how an operator
 * records the LR number, the e-way bill, the delivery contact and the POD
 * decision while the truck is still at the loading point, and it is what makes
 * the readiness blockers fixable from the page.
 */
router.patch('/:id/dispatch', protect, adminOnly, async (req, res) => {
  const tripId = readId(req, res);
  if (tripId === null) return;
  try {
    const sections = [];

    if (req.body.delivery || req.body.pod_required !== undefined || req.body.value_of_goods !== undefined) {
      sections.push(await dispatchService.saveDeliveryInfo(tripId, {
        ...(req.body.delivery || {}),
        pod_required: req.body.pod_required ?? req.body.delivery?.pod_required,
        value_of_goods: req.body.value_of_goods ?? req.body.delivery?.value_of_goods,
      }, req.user));
    }

    if (req.body.lr_gr) {
      sections.push(await dispatchService.saveLrGr(tripId, req.body.lr_gr, req.user));
    }
    if (req.body.eway_bill) {
      sections.push(await dispatchService.saveEwayBill(tripId, req.body.eway_bill, req.user));
    }
    if (req.body.insurance) {
      sections.push(await dispatchService.saveInsurance(tripId, req.body.insurance, req.user));
    }
    if (req.body.company_charges !== undefined || req.body.vendor_charges !== undefined) {
      sections.push(await dispatchService.saveChargeLedgers(tripId, {
        ...(req.body.company_charges !== undefined ? { company_charges: req.body.company_charges } : {}),
        ...(req.body.vendor_charges !== undefined ? { vendor_charges: req.body.vendor_charges } : {}),
      }, req.user));
    }

    const readiness = await dispatchService.getReadiness(tripId);
    return res.json({
      success: true,
      message: sections.length
        ? 'Dispatch details saved'
        : 'Nothing to save — send delivery, lr_gr, eway_bill or insurance',
      saved: sections.length,
      readiness,
    });
  } catch (error) {
    sendError(res, error, 'Save dispatch details error:');
  }
});

// ── LR / GR ────────────────────────────────────────────────────────────────

/**
 * GET /api/trips/:id/dispatch/lr-gr
 * POST /api/trips/:id/dispatch/lr-gr
 *
 * The EXISTING `trip_documents` module, not a second LR system. The document
 * type is LR or GR, the row is the same one the checklist, verification and
 * deletion endpoints already use, and `TripDocumentService` owns the write.
 */
router.get('/:id/dispatch/lr-gr', protect, adminOnly, async (req, res) => {
  const tripId = readId(req, res);
  if (tripId === null) return;
  try {
    const trip = await prisma.trip.findUnique({
      where: { trip_id: tripId },
      include: { documents: { orderBy: { document_id: 'asc' } } },
    });
    if (!trip) return res.status(404).json({ success: false, message: 'Trip not found' });

    const docs = trip.documents.filter((d) => d.document_type === 'LR' || d.document_type === 'GR');
    const dispatch = await prisma.tripDispatch.findFirst({ where: { trip_id: tripId } });
    const policy = require('../config/dispatchPolicy');

    return res.json({
      success: true,
      data: {
        required: policy.LR_GR_REQUIRED_DEFAULT,
        number: dispatch?.lr_gr_number || docs[0]?.reference_number || null,
        remarks: dispatch?.lr_gr_remarks || docs[0]?.remarks || null,
        document: docs[0] || null,
        all_documents: docs,
      },
    });
  } catch (error) {
    sendError(res, error, 'Get LR/GR error:');
  }
});

router.post('/:id/dispatch/lr-gr', protect, adminOnly, async (req, res) => {
  const tripId = readId(req, res);
  if (tripId === null) return;
  try {
    const upload = await resolveUpload(req, tripId, req.body.document_type || 'LR');
    const result = await dispatchService.saveLrGr(tripId, {
      ...req.body,
      file_url: upload.file_url,
    }, req.user);
    const readiness = await dispatchService.getReadiness(tripId);
    return res.status(201).json({
      success: true,
      message: upload.uploaded ? 'LR/GR recorded and file stored' : 'LR/GR recorded',
      data: { ...result, uploaded: upload.uploaded },
      readiness,
    });
  } catch (error) {
    sendError(res, error, 'Save LR/GR error:');
  }
});

// ── E-WAY BILL ─────────────────────────────────────────────────────────────
//
// This module is an INTERNAL RECORD-KEEPING system. The E-Way Bill number,
// date, expiry, vehicle numbers and the scanned document are recorded against
// the Trip because the office needs them for operations and audits. This is
// NOT a government or NIC integration: no government API is called anywhere
// in this code, no government confirmation is claimed, and the status values
// here describe only our internal record (RECORDED / ACTIVE / EXPIRED /
// CANCELLED).

/**
 * GET /api/trips/:id/dispatch/eway-bill
 *
 * Returns the internal E-Way Bill record for this Trip. There is no
 * government confirmation section: this system has no government e-way bill
 * API.
 */
router.get('/:id/dispatch/eway-bill', protect, adminOnly, async (req, res) => {
  const tripId = readId(req, res);
  if (tripId === null) return;
  try {
    const ewayBill = await prisma.ewayBill.findFirst({ where: { trip_id: tripId } });
    const trip = await prisma.trip.findUnique({
      where: { trip_id: tripId },
      include: { vehicle: true, documents: { where: { document_type: 'E_WAY_BILL' } } },
    });
    if (!trip) return res.status(404).json({ success: false, message: 'Trip not found' });

    return res.json({
      success: true,
      data: {
        record: ewayBill || null,
        current_vehicle_number: trip.vehicle?.vehicle_number || null,
      },
    });
  } catch (error) {
    sendError(res, error, 'Get E-Way Bill error:');
  }
});

/**
 * PUT /api/trips/:id/dispatch/eway-bill
 *
 * Fully replace the internal E-Way Bill record for this Trip.
 */
router.put('/:id/dispatch/eway-bill', protect, adminOnly, async (req, res) => {
  const tripId = readId(req, res);
  if (tripId === null) return;
  try {
    const upload = await resolveUpload(req, tripId, 'E_WAY_BILL');
    const result = await dispatchService.saveEwayBill(tripId, {
      ...req.body,
      file_url: upload.file_url,
      file_name: upload.file_name,
    }, req.user);
    return res.status(200).json({
      success: true,
      message: upload.uploaded ? 'E-Way Bill record updated and file stored' : 'E-Way Bill record updated',
      data: { ...result, uploaded: upload.uploaded },
    });
  } catch (error) {
    sendError(res, error, 'Update E-Way Bill error:');
  }
});

/**
 * DELETE /api/trips/:id/dispatch/eway-bill
 *
 * Remove the internal E-Way Bill record and its uploaded file for this Trip.
 */
router.delete('/:id/dispatch/eway-bill', protect, adminOnly, async (req, res) => {
  const tripId = readId(req, res);
  if (tripId === null) return;
  try {
    const ewayBill = await prisma.ewayBill.findFirst({ where: { trip_id: tripId } });
    if (!ewayBill) {
      return res.status(404).json({ success: false, message: 'No E-Way Bill record found' });
    }

    await prisma.$transaction(async (tx) => {
      const doc = ewayBill.document_id
        ? await tx.tripDocument.findUnique({ where: { document_id: ewayBill.document_id } })
        : null;

      if (doc?.file_url) {
        await documentStorage.remove(doc.file_url);
      }
      await tx.ewayBill.delete({ where: { eway_bill_id: ewayBill.eway_bill_id } });
      await tx.tripDocument.delete({
        where: { trip_id_document_type: { trip_id: tripId, document_type: 'E_WAY_BILL' } },
      });
    });

    return res.json({ success: true, message: 'E-Way Bill record removed' });
  } catch (error) {
    sendError(res, error, 'Delete E-Way Bill error:');
  }
});

/**
 * POST /api/trips/:id/dispatch/eway-bill
 *
 * [ Add E-Way Bill ] and [ Update Vehicle on E-Way Bill ] both land here.
 *
 * When the vehicle changes, the PREVIOUS vehicle is kept and an
 * `UPDATE REQUIRED` state is reported. That state means exactly one thing: an
 * operator must amend the paper we hold. It never means the government record
 * was updated, because it was not and this code has no way to do it.
 */
router.post('/:id/dispatch/eway-bill', protect, adminOnly, async (req, res) => {
  const tripId = readId(req, res);
  if (tripId === null) return;
  try {
    const upload = await resolveUpload(req, tripId, 'E_WAY_BILL');
    const result = await dispatchService.saveEwayBill(tripId, {
      ...req.body,
      file_url: upload.file_url,
      file_name: upload.file_name,
    }, req.user);
    const readiness = await dispatchService.getReadiness(tripId);
    return res.status(201).json({
      success: true,
      message: upload.uploaded ? 'E-Way Bill record saved and file stored' : 'E-Way Bill record saved',
      data: { ...result, uploaded: upload.uploaded },
      readiness,
    });
  } catch (error) {
    sendError(res, error, 'Save E-Way Bill error:');
  }
});

// ── TRANSIT INSURANCE ──────────────────────────────────────────────────────

router.get('/:id/dispatch/insurance', protect, adminOnly, async (req, res) => {
  const tripId = readId(req, res);
  if (tripId === null) return;
  try {
    const insurance = await prisma.tripInsurance.findFirst({ where: { trip_id: tripId } });
    const trip = await prisma.trip.findUnique({ where: { trip_id: tripId } });
    if (!trip) return res.status(404).json({ success: false, message: 'Trip not found' });

    const policy = require('../config/dispatchPolicy');
    const readiness = await dispatchService.getReadiness(tripId);

    return res.json({
      success: true,
      data: insurance || { trip_id: tripId, insured: false },
      requirement: policy.resolveInsuranceRequirement(trip),
      check: readiness.checks.find((c) => c.key === 'insurance') || null,
    });
  } catch (error) {
    sendError(res, error, 'Get transit insurance error:');
  }
});

router.post('/:id/dispatch/insurance', protect, adminOnly, async (req, res) => {
  const tripId = readId(req, res);
  if (tripId === null) return;
  try {
    const upload = await resolveUpload(req, tripId, 'INSURANCE');
    const result = await dispatchService.saveInsurance(tripId, {
      ...req.body,
      file_url: upload.file_url,
    }, req.user);
    const readiness = await dispatchService.getReadiness(tripId);
    return res.status(201).json({
      success: true,
      message: upload.uploaded ? 'Insurance recorded and certificate stored' : 'Insurance recorded',
      data: { ...result, uploaded: upload.uploaded },
      readiness,
    });
  } catch (error) {
    sendError(res, error, 'Save transit insurance error:');
  }
});

// ── DELIVERY INFORMATION ───────────────────────────────────────────────────

/**
 * POST /api/trips/:id/dispatch/delivery-info
 *
 * Captured before the vehicle leaves, because it cannot be recovered from a
 * truck that has already gone. `pod_required` here is what governs the whole
 * downstream workflow: YES gives DELIVERED → POD PENDING → POD RECEIVED →
 * COMPLETED, and NO lets DELIVERED → COMPLETED be a single step.
 */
router.post('/:id/dispatch/delivery-info', protect, adminOnly, async (req, res) => {
  const tripId = readId(req, res);
  if (tripId === null) return;
  try {
    const dispatch = await dispatchService.saveDeliveryInfo(tripId, req.body, req.user);
    const readiness = await dispatchService.getReadiness(tripId);
    return res.json({ success: true, message: 'Delivery information saved', data: dispatch, readiness });
  } catch (error) {
    sendError(res, error, 'Save delivery information error:');
  }
});

// ===========================================================================
// DOCUMENTS
// ===========================================================================

/**
 * POST /api/trips/:id/documents/upload
 *
 * [ Upload LR/GR ], [ Upload E-Way Bill ], [ Upload Certificate ] and the
 * generic "Other Document" all come through here. The bytes are written to disk
 * by `TripDocumentStorage` and the resulting reference is stored on the SAME
 * `trip_documents` row the rest of the module uses.
 */
router.post('/:id/documents/upload', protect, adminOnly, async (req, res) => {
  const tripId = readId(req, res);
  if (tripId === null) return;
  try {
    const type = String(req.body.document_type || '').toUpperCase();
    if (!type) {
      return res.status(400).json({ success: false, message: 'A document type is required' });
    }

    let fileUrl = req.body.file_url || null;
    let uploaded = null;
    if (req.body.file_content) {
      uploaded = await documentStorage.store({
        tripId,
        documentType: type,
        fileName: req.body.file_name,
        contentBase64: req.body.file_content,
      });
      fileUrl = uploaded.file_url;
    }
    if (!fileUrl) {
      return res.status(400).json({
        success: false,
        message: 'No document was supplied. Send the file as file_content, or a stored reference as file_url.',
      });
    }

    const doc = await documentService.recordDocument(tripId, {
      document_type: type,
      document_status: req.body.document_status || 'PRESENT',
      reference_number: req.body.reference_number || null,
      issued_at: req.body.issued_at || null,
      expires_at: req.body.expires_at || null,
      file_url: fileUrl,
      // Preserve the operator's original filename on the document row (the
      // storage layer prefixes it with a timestamp in file_url).
      file_name: req.body.file_name || null,
      remarks: req.body.remarks || null,
    }, req.user);

    return res.status(201).json({
      success: true,
      message: uploaded ? 'Document uploaded and stored' : 'Document recorded',
      data: { ...doc, uploaded },
    });
  } catch (error) {
    sendError(res, error, 'Upload trip document error:');
  }
});

/**
 * GET /api/trips/:id/documents/:documentId/file
 *
 * View / download a stored document. Admin-gated, like the rest of the trip
 * module: a consignment's paperwork is never a public asset.
 */
router.get('/:id/documents/:documentId/file', protect, adminOnly, async (req, res) => {
  const tripId = readId(req, res);
  if (tripId === null) return;
  try {
    // Scoped by trip_id in the QUERY, not by comparing after the fetch — this
    // is what stops a document id from one trip being read through another
    // trip's URL.
    const doc = await prisma.tripDocument.findFirst({
      where: { document_id: Number(req.params.documentId), trip_id: tripId },
    });
    if (!doc) return res.status(404).json({ success: false, message: 'Document not found for this trip' });
    if (!doc.file_url) {
      return res.status(404).json({ success: false, message: 'No file has been attached to this document yet' });
    }

    const { buffer, content_type, file_name } = await documentStorage.read(doc.file_url);
    res.setHeader('Content-Type', content_type);
    res.setHeader('Content-Disposition', `inline; filename="${file_name}"`);
    return res.send(buffer);
  } catch (error) {
    sendError(res, error, 'Download trip document error:');
  }
});
 
// ===========================================================================
// TRANSIT WORKSPACE
// ===========================================================================
 
/**
 * GET /api/trips/:id/transit
 *
 * Returns the full transit workspace for this Trip: the trip, customer, route,
 * vehicle, driver, dispatch, tracking, vehicle changes, incidents, e-way bill
 * and available actions. This is the canonical transit page data.
 */
router.get('/:id/transit', protect, adminOnly, async (req, res) => {
  const tripId = readId(req, res);
  if (tripId === null) return;
  try {
    const workspace = await transitOpsService.getWorkspace(tripId);
    return res.json({ success: true, data: workspace });
  } catch (error) {
    sendError(res, error, 'Get transit workspace error:');
  }
});
 
/**
 * POST /api/trips/:id/transit/start
 *
 * Transitions the trip from DISPATCHED to IN_TRANSIT.
 * This is the explicit action that moves the vehicle onto the road.
 * Idempotent: if already IN_TRANSIT or further, returns unchanged trip.
 */
router.post('/:id/transit/start', protect, adminOnly, async (req, res) => {
  const tripId = readId(req, res);
  if (tripId === null) return;
  try {
    const result = await operationalService.startTransit(tripId, req.body, req.user);
    return res.json({
      success: true,
      message: result.idempotent ? 'Trip is already in transit' : 'Trip started transit',
      data: { trip: result.trip, idempotent: result.idempotent, status: result.status },
    });
  } catch (error) {
    sendError(res, error, 'Start transit error:');
  }
});

// ===========================================================================
// INCIDENTS — persistent records, not notes
// ===========================================================================

/**
 * POST /api/trips/:id/incidents
 * Report an incident at the roadside. 201 with the persisted row; the row's
 * `resolution` starts at ONGOING until it is explicitly closed out.
 */
router.post('/:id/incidents', protect, adminOnly, async (req, res) => {
  const tripId = readId(req, res);
  if (tripId === null) return;
  try {
    const incident = await transitOpsService.reportIncident(tripId, req.body, req.user);
    return res.status(201).json({
      success: true,
      message: 'Incident reported',
      data: incident,
    });
  } catch (error) {
    sendError(res, error, 'Report incident error:');
  }
});

/**
 * GET /api/trips/:id/incidents
 * The trip's incidents, newest first.
 */
router.get('/:id/incidents', protect, adminOnly, async (req, res) => {
  const tripId = readId(req, res);
  if (tripId === null) return;
  try {
    const incidents = await transitOpsService.listIncidents(tripId);
    return res.json({ success: true, data: incidents });
  } catch (error) {
    sendError(res, error, 'List incidents error:');
  }
});

/**
 * POST /api/trips/:id/incidents/:incidentId/resolve
 * Close an incident out with an explicit decision. Idempotent detail: the
 * service refuses a second order for the same decision, and refuses to
 * believe a BREAKDOWN was "handled" without the vehicle-change record.
 */
router.post('/:id/incidents/:incidentId/resolve', protect, adminOnly, async (req, res) => {
  const tripId = readId(req, res);
  if (tripId === null) return;
  const incidentId = parseInt(req.params.incidentId, 10);
  if (Number.isNaN(incidentId) || incidentId <= 0) {
    return res.status(400).json({ success: false, message: 'Invalid incident ID' });
  }
  try {
    const incident = await transitOpsService.resolveIncident(tripId, incidentId, req.body, req.user);
    return res.json({
      success: true,
      message: 'Incident resolved',
      data: incident,
    });
  } catch (error) {
    sendError(res, error, 'Resolve incident error:');
  }
});

// ===========================================================================
// VEHICLE CHANGES — the swap and the history that remembers the original
// ===========================================================================

/**
 * POST /api/trips/:id/vehicle-changes
 * Record a mid-transit vehicle change: the original vehicle is captured on the
 * change row BEFORE the trip moves to the replacement. When an e-way bill
 * exists, `data.eway_bill.vehicle_update_required` names the operator's duty to
 * amend the paper, and `data.integration_notice` says no government system was
 * touched.
 */
router.post('/:id/vehicle-changes', protect, adminOnly, async (req, res) => {
  const tripId = readId(req, res);
  if (tripId === null) return;
  try {
    const result = await transitOpsService.changeVehicle(tripId, req.body, req.user);
    return res.status(201).json({
      success: true,
      message: 'Vehicle change recorded',
      data: result,
    });
  } catch (error) {
    sendError(res, error, 'Vehicle change error:');
  }
});

/**
 * GET /api/trips/:id/vehicle-changes
 * The vehicle this trip started with, and every swap since, oldest first.
 */
router.get('/:id/vehicle-changes', protect, adminOnly, async (req, res) => {
  const tripId = readId(req, res);
  if (tripId === null) return;
  try {
    const history = await transitOpsService.getVehicleHistory(tripId);
    return res.json({ success: true, data: history });
  } catch (error) {
    sendError(res, error, 'Vehicle change history error:');
  }
});
 
module.exports = router;
