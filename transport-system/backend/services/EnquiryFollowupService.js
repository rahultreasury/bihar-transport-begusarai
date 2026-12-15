/**
 * EnquiryFollowupService.js
 * ---------------------------------------------------------------------------
 * Service for managing enquiry follow-ups.
 */

const { prisma } = require('../config/prisma');
const { logger } = require('../utils/logger');
const { ValidationError, NotFoundError, ConflictError } = require('../utils/AppError');

class EnquiryFollowupService {
  constructor(deps = {}) {
    this.prisma = deps.prisma || prisma;
  }

  async listFollowups(enquiryId, { page = 1, pageSize = 20 } = {}) {
    const skip = (page - 1) * pageSize;
    const take = pageSize;

    const [followups, total] = await Promise.all([
      this.prisma.enquiryFollowup.findMany({
        where: { enquiry_id: enquiryId },
        orderBy: { followup_date: 'desc' },
        skip,
        take,
        include: {
          assignedStaff: {
            select: { admin_id: true, full_name: true, username: true },
          },
          createdByAdmin: {
            select: { admin_id: true, full_name: true, username: true },
          },
        },
      }),
      this.prisma.enquiryFollowup.count({ where: { enquiry_id: enquiryId } }),
    ]);

    return {
      rows: followups,
      total,
      page,
      pageSize,
      totalPages: Math.ceil(total / pageSize),
    };
  }

  async getFollowup(followupId) {
    const followup = await this.prisma.enquiryFollowup.findUnique({
      where: { followup_id: followupId },
      include: {
        enquiry: { select: { enquiry_id: true, enquiry_number: true, customer_name: true } },
        assignedStaff: {
          select: { admin_id: true, full_name: true, username: true },
        },
        createdByAdmin: {
          select: { admin_id: true, full_name: true, username: true },
        },
      },
    });

    if (!followup) {
      throw new NotFoundError({ message: 'Follow-up not found' });
    }

    return followup;
  }

  async createFollowup(enquiryId, input, admin) {
    // Verify enquiry exists
    const enquiry = await this.prisma.enquiry.findUnique({
      where: { enquiry_id: enquiryId },
      select: { enquiry_id: true, enquiry_number: true, status: true },
    });

    if (!enquiry) {
      throw new NotFoundError({ message: 'Enquiry not found' });
    }

    // Validate followup_date
    const followupDate = new Date(input.followup_date);
    if (isNaN(followupDate.getTime())) {
      throw new ValidationError({ message: 'Invalid followup_date' });
    }

    // Validate next_followup_date if provided
    let nextFollowupDate = null;
    if (input.next_followup_date) {
      nextFollowupDate = new Date(input.next_followup_date);
      if (isNaN(nextFollowupDate.getTime())) {
        throw new ValidationError({ message: 'Invalid next_followup_date' });
      }
    }

    // Validate followup_time format (HH:MM)
    if (input.followup_time && !/^([01]?[0-9]|2[0-3]):[0-5][0-9]$/.test(input.followup_time)) {
      throw new ValidationError({ message: 'followup_time must be in HH:MM format' });
    }

    // Validate assigned_staff_id if provided
    if (input.assigned_staff_id) {
      const staff = await this.prisma.admin.findUnique({
        where: { admin_id: Number(input.assigned_staff_id) },
        select: { admin_id: true },
      });
      if (!staff) {
        throw new ValidationError({ message: 'Assigned staff not found' });
      }
    }

    const followup = await this.prisma.enquiryFollowup.create({
      data: {
        enquiry_id: enquiryId,
        followup_date: followupDate,
        followup_time: input.followup_time || null,
        customer_response: input.customer_response || null,
        remarks: input.remarks || null,
        next_followup_date: nextFollowupDate,
        assigned_staff_id: input.assigned_staff_id ? Number(input.assigned_staff_id) : null,
        created_by_admin_id: admin.adminId,
      },
      include: {
        assignedStaff: {
          select: { admin_id: true, full_name: true, username: true },
        },
        createdByAdmin: {
          select: { admin_id: true, full_name: true, username: true },
        },
      },
    });

    // If next_followup_date is set and enquiry is not in a terminal state, update enquiry status to ON_HOLD
    if (nextFollowupDate && !['CONVERTED_TO_ORDER', 'LOST', 'CANCELLED', 'COMPLETED'].includes(enquiry.status)) {
      await this.prisma.enquiry.update({
        where: { enquiry_id: enquiryId },
        data: { status: 'ON_HOLD' },
      });
    }

    logger.info(
      { enquiryId, followupId: followup.followup_id, adminId: admin.adminId },
      'enquiry.followup.created'
    );

    return followup;
  }

  async updateFollowup(followupId, input, admin) {
    const existing = await this.getFollowup(followupId);

    // Validate followup_date if provided
    let followupDate = existing.followup_date;
    if (input.followup_date) {
      followupDate = new Date(input.followup_date);
      if (isNaN(followupDate.getTime())) {
        throw new ValidationError({ message: 'Invalid followup_date' });
      }
    }

    // Validate next_followup_date if provided
    let nextFollowupDate = existing.next_followup_date;
    if (input.next_followup_date !== undefined) {
      if (input.next_followup_date) {
        nextFollowupDate = new Date(input.next_followup_date);
        if (isNaN(nextFollowupDate.getTime())) {
          throw new ValidationError({ message: 'Invalid next_followup_date' });
        }
      } else {
        nextFollowupDate = null;
      }
    }

    // Validate followup_time format if provided
    if (input.followup_time && !/^([01]?[0-9]|2[0-3]):[0-5][0-9]$/.test(input.followup_time)) {
      throw new ValidationError({ message: 'followup_time must be in HH:MM format' });
    }

    // Validate assigned_staff_id if provided
    if (input.assigned_staff_id !== undefined) {
      if (input.assigned_staff_id) {
        const staff = await this.prisma.admin.findUnique({
          where: { admin_id: Number(input.assigned_staff_id) },
          select: { admin_id: true },
        });
        if (!staff) {
          throw new ValidationError({ message: 'Assigned staff not found' });
        }
      }
    }

    const followup = await this.prisma.enquiryFollowup.update({
      where: { followup_id: followupId },
      data: {
        followup_date: followupDate,
        followup_time: input.followup_time !== undefined ? input.followup_time : existing.followup_time,
        customer_response: input.customer_response !== undefined ? input.customer_response : existing.customer_response,
        remarks: input.remarks !== undefined ? input.remarks : existing.remarks,
        next_followup_date: nextFollowupDate,
        assigned_staff_id: input.assigned_staff_id !== undefined
          ? (input.assigned_staff_id ? Number(input.assigned_staff_id) : null)
          : existing.assigned_staff_id,
      },
      include: {
        assignedStaff: {
          select: { admin_id: true, full_name: true, username: true },
        },
        createdByAdmin: {
          select: { admin_id: true, full_name: true, username: true },
        },
      },
    });

    // Update enquiry status based on next_followup_date
    if (nextFollowupDate) {
      await this.prisma.enquiry.update({
        where: { enquiry_id: existing.enquiry_id },
        data: { status: 'ON_HOLD' },
      });
    }

    logger.info(
      { followupId, adminId: admin.adminId },
      'enquiry.followup.updated'
    );

    return followup;
  }

  async deleteFollowup(followupId, admin) {
    const existing = await this.getFollowup(followupId);

    await this.prisma.enquiryFollowup.delete({
      where: { followup_id: followupId },
    });

    logger.info(
      { followupId, adminId: admin.adminId },
      'enquiry.followup.deleted'
    );

    return { success: true };
  }

  async getEnquiryStats(enquiryId) {
    const followups = await this.prisma.enquiryFollowup.findMany({
      where: { enquiry_id: enquiryId },
      select: { followup_date: true, next_followup_date: true },
    });

    const now = new Date();
    const upcoming = followups.filter(f => f.next_followup_date && new Date(f.next_followup_date) > now).length;
    const overdue = followups.filter(f => f.next_followup_date && new Date(f.next_followup_date) <= now).length;

    return {
      total: followups.length,
      upcoming,
      overdue,
      lastFollowup: followups.length > 0
        ? followups.reduce((latest, f) => new Date(f.followup_date) > new Date(latest.followup_date) ? f : latest).followup_date
        : null,
    };
  }
}

module.exports = EnquiryFollowupService;