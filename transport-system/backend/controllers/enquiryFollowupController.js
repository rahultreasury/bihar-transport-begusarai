/**
 * enquiryFollowupController.js
 * ---------------------------------------------------------------------------
 * HTTP boundary for enquiry follow-up management.
 */

const asyncHandler = require('../middleware/asyncHandler');
const EnquiryFollowupService = require('../services/EnquiryFollowupService');
const { logger } = require('../utils/logger');
const { ValidationError, NotFoundError } = require('../utils/AppError');

const followupService = new EnquiryFollowupService();

function adminFrom(req) {
  if (!req.user) {
    throw new ValidationError({ message: 'Admin identity missing from token' });
  }
  return {
    adminId: req.user.user_id,
    adminName: req.user.first_name || 'Bihar Transport Admin',
    role: req.user.role,
  };
}

async function resolveEnquiry(idOrNumber) {
  const raw = String(idOrNumber || '').trim();
  if (!raw) throw new ValidationError({ message: 'Enquiry id or number is required' });
  if (/^\d+$/.test(raw)) return Number(raw);
  const { enquiryService } = require('../services/EnquiryService');
  const byNumber = await enquiryService.loadByNumber(raw);
  return byNumber.enquiry_id;
}

/**
 * GET /api/admin/enquiries/:id/followups
 * List follow-ups for an enquiry with pagination.
 */
const listFollowups = asyncHandler(async (req, res) => {
  const enquiryId = await resolveEnquiry(req.params.id);
  const page = req.query.page ? Number(req.query.page) : 1;
  const pageSize = req.query.page_size ? Number(req.query.page_size) : 20;

  const result = await followupService.listFollowups(enquiryId, { page, pageSize });

  res.json({
    success: true,
    data: result,
  });
});

/**
 * POST /api/admin/enquiries/:id/followups
 * Create a new follow-up for an enquiry.
 */
const createFollowup = asyncHandler(async (req, res) => {
  const enquiryId = await resolveEnquiry(req.params.id);
  const admin = adminFrom(req);

  const followup = await followupService.createFollowup(enquiryId, req.body || {}, admin);

  res.status(201).json({
    success: true,
    message: 'Follow-up created',
    data: followup,
  });
});

/**
 * GET /api/admin/enquiries/:id/followups/:followupId
 * Get a specific follow-up.
 */
const getFollowup = asyncHandler(async (req, res) => {
  const followupId = Number(req.params.followupId);
  const followup = await followupService.getFollowup(followupId);

  // Verify the followup belongs to the enquiry
  const enquiryId = await resolveEnquiry(req.params.id);
  if (followup.enquiry_id !== enquiryId) {
    throw new NotFoundError({ message: 'Follow-up not found for this enquiry' });
  }

  res.json({
    success: true,
    data: followup,
  });
});

/**
 * PUT /api/admin/enquiries/:id/followups/:followupId
 * Update a follow-up.
 */
const updateFollowup = asyncHandler(async (req, res) => {
  const followupId = Number(req.params.followupId);
  const admin = adminFrom(req);

  const followup = await followupService.updateFollowup(followupId, req.body || {}, admin);

  res.json({
    success: true,
    message: 'Follow-up updated',
    data: followup,
  });
});

/**
 * DELETE /api/admin/enquiries/:id/followups/:followupId
 * Delete a follow-up.
 */
const deleteFollowup = asyncHandler(async (req, res) => {
  const followupId = Number(req.params.followupId);
  const admin = adminFrom(req);

  await followupService.deleteFollowup(followupId, admin);

  res.json({
    success: true,
    message: 'Follow-up deleted',
  });
});

/**
 * GET /api/admin/enquiries/:id/followups/stats
 * Get follow-up statistics for an enquiry.
 */
const getFollowupStats = asyncHandler(async (req, res) => {
  const enquiryId = await resolveEnquiry(req.params.id);
  const stats = await followupService.getEnquiryStats(enquiryId);

  res.json({
    success: true,
    data: stats,
  });
});

module.exports = {
  listFollowups,
  createFollowup,
  getFollowup,
  updateFollowup,
  deleteFollowup,
  getFollowupStats,
};