import { Router } from 'express';
import { body, param, query } from 'express-validator';
import * as ticketController from '../controllers/ticketController.js';
import * as operationalController from '../controllers/operationalEscalationController.js';
import * as collaborationController from '../controllers/collaborationController.js';
import { authenticate } from '../middleware/authMiddleware.js';
import { authorize, requireRole } from '../middleware/roleMiddleware.js';
import { validate, idParam } from '../middleware/validationMiddleware.js';
import { uploadTicketAttachment } from '../config/multer.js';
import { handleUploadError } from '../middleware/uploadMiddleware.js';
import { TICKET_PRIORITIES, TICKET_STATUS } from '../config/constants.js';

const router = Router();

// Public — no auth
router.get(
  '/track/:trackNumber',
  [param('trackNumber').trim().notEmpty(), validate],
  ticketController.trackTicket
);

router.use(authenticate);

router.get('/categories', authorize('tickets.read', 'tickets.create'), ticketController.getCategories);

router.get(
  '/',
  authorize('tickets.read', 'tickets.create'),
  [
    query('page').optional().isInt({ min: 1 }),
    query('limit').optional().isInt({ min: 1, max: 100 }),
    query('status').optional().custom((v) => !v || TICKET_STATUS.includes(v)).withMessage('Invalid status'),
    query('priority').optional().custom((v) => !v || TICKET_PRIORITIES.includes(v)).withMessage('Invalid priority'),
    query('sortBy').optional().isString(),
    query('sortOrder').optional().isIn(['ASC', 'DESC']),
    validate,
  ],
  ticketController.getTickets
);

// Notifications — declared before '/:id' so they are not captured as a ticket id.
router.get('/notifications', authorize('tickets.read', 'tickets.create'), ticketController.getNotifications);
router.get('/notifications/unread-count', authorize('tickets.read', 'tickets.create'), ticketController.getUnreadCount);
router.patch('/notifications/:id/read', authorize('tickets.read', 'tickets.create'), ticketController.markNotificationRead);
router.patch('/notifications/read-all', authorize('tickets.read', 'tickets.create'), ticketController.markAllNotificationsRead);
router.delete('/notifications/:id', authorize('tickets.read', 'tickets.create'), ticketController.deleteNotification);

// Department managers — declared before '/:id' to avoid shadowing by ticket id
router.get(
  '/departments/:departmentId/managers',
  requireRole('admin', 'ceo', 'manager', 'staff'),
  [
    param('departmentId').custom((v) => /^[0-9a-zA-Z_-]{1,36}$/i.test(v)).withMessage('Valid departmentId required'),
    validate,
  ],
  ticketController.getDepartmentManagers
);

// Standalone attachment endpoints (accessible directly by attachment ID) — declared before '/:id'
router.patch(
  '/attachments/:attachmentId',
  authorize('tickets.read', 'tickets.create'),
  [
    param('attachmentId').matches(/^[0-9a-zA-Z_-]{1,64}$/).withMessage('Invalid attachment ID'),
    body('comment').optional({ nullable: true }).trim(),
    validate,
  ],
  ticketController.updateAttachment
);

router.delete(
  '/attachments/:attachmentId',
  authorize('tickets.read', 'tickets.create'),
  [
    param('attachmentId').matches(/^[0-9a-zA-Z_-]{1,64}$/).withMessage('Invalid attachment ID'),
    validate,
  ],
  ticketController.deleteAttachment
);

// Global duplicate suggestions across open tickets
router.get(
  '/duplicate-suggestions',
  requireRole('admin', 'ceo', 'manager'),
  ticketController.getGlobalDuplicateSuggestions
);

// Merged tickets ledger across the system
router.get(
  '/merged-ledger',
  requireRole('admin', 'ceo', 'manager'),
  ticketController.getMergedTicketsLedger
);

router.get('/:id', authorize('tickets.read', 'tickets.create'), [idParam(), validate], ticketController.getTicketById);
router.get('/:id/timeline', authorize('tickets.read', 'tickets.create'), [idParam(), validate], ticketController.getTimeline);

router.post(
  '/',
  authorize('tickets.create'),
  uploadTicketAttachment.array('attachments', 5),
  handleUploadError,
  [
    body('title').trim().isLength({ min: 3, max: 200 }),
    body('description').trim().notEmpty(),
    body('category').trim().notEmpty(),
    body('priority').optional().isIn(TICKET_PRIORITIES),
    body('departmentId').optional({ nullable: true }).custom((v) => !v || /^[0-9a-zA-Z_-]{2,36}$/i.test(v)),
    validate,
  ],
  ticketController.createTicket
);

router.put(
  '/:id',
  authorize('tickets.read', 'tickets.assign', 'tickets.create'),
  [
    idParam(),
    body('title').optional().trim().isLength({ min: 3, max: 200 }),
    body('description').optional().trim().notEmpty(),
    body('category').optional().trim().notEmpty(),
    body('priority').optional().isIn(TICKET_PRIORITIES),
    body('departmentId').optional({ nullable: true }).custom((v) => !v || /^[0-9a-zA-Z_-]{2,36}$/i.test(v)),
    body('assignedTo').optional({ nullable: true }).custom((v) => !v || /^[0-9a-zA-Z_-]{1,36}$/i.test(v)),
    validate,
  ],
  ticketController.updateTicket
);

// Admin assigns a department manager (validating department + role)
router.post(
  '/:id/assign-department',
  requireRole('admin'),
  [
    idParam(),
    body('departmentId').custom((v) => /^[0-9a-zA-Z_-]{1,36}$/i.test(v)).withMessage('departmentId required'),
    body('managerId').optional({ nullable: true }).custom((v) => !v || /^[0-9a-zA-Z_-]{1,36}$/i.test(v)),
    body('assignedTo').optional({ nullable: true }).custom((v) => !v || /^[0-9a-zA-Z_-]{1,36}$/i.test(v)),
    body('notes').optional({ nullable: true }).trim(),
    body('reassignTimeMinutes').optional({ nullable: true }).isInt({ min: 0, max: 10080 }),
    body('overrideLock').optional().isBoolean(),
    validate,
  ],
  ticketController.assignDepartment
);

// Admin / Manager assigns staff
router.post(
  '/:id/assign-staff',
  authorize('tickets.assign'),
  [
    idParam(),
    body('staffId').custom((v) => /^[0-9a-zA-Z_-]{1,36}$/i.test(v)).withMessage('staffId required'),
    body('notes').optional({ nullable: true }).trim(),
    body('reassignTimeMinutes').optional({ nullable: true }).isInt({ min: 0, max: 10080 }),
    body('overrideLock').optional().isBoolean(),
    validate,
  ],
  ticketController.assignStaff
);

// Dynamically adjust reassign needed time for department or staff
router.patch(
  '/:id/reassign-time',
  authorize('tickets.assign'),
  [
    idParam(),
    body('reassignTimeMinutes').isInt({ min: 0, max: 10080 }).withMessage('reassignTimeMinutes required (0-10080)'),
    body('target').optional().isIn(['department', 'staff']),
    validate,
  ],
  ticketController.updateReassignTime
);

// Reassign staff
router.post(
  '/:id/reassign',
  authorize('tickets.reassign'),
  [
    idParam(),
    body('staffId').custom((v) => /^[0-9a-zA-Z_-]{1,36}$/i.test(v)).withMessage('staffId required'),
    body('notes').optional({ nullable: true }).trim(),
    validate,
  ],
  ticketController.reassignStaff
);

// Send reminder to assigned staff
router.post(
  '/:id/remind-staff',
  authorize('tickets.assign', 'tickets.read'),
  [
    idParam(),
    body('notes').optional({ nullable: true }).trim(),
    validate,
  ],
  ticketController.remindStaff
);

// Admin overrides assignment attribution (assigned_to / assigned_by)
router.patch(
  '/:id/assignment',
  requireRole('admin', 'ceo'),
  [
    idParam(),
    body('assignedTo').optional({ nullable: true }).custom((v) => !v || /^[0-9a-zA-Z_-]{1,36}$/i.test(v)).withMessage('assignedTo must be a valid user id'),
    body('assignedBy').optional({ nullable: true }).custom((v) => !v || /^[0-9a-zA-Z_-]{1,36}$/i.test(v)).withMessage('assignedBy must be a valid user id'),
    body('notes').optional({ nullable: true }).trim(),
    validate,
  ],
  ticketController.overrideAssignment
);

// Accept / reject assignment (manager or staff)
router.post('/:id/accept', authorize('tickets.assign', 'tickets.read'), [idParam(), validate], ticketController.acceptAssignment);
router.post(
  '/:id/reject',
  authorize('tickets.assign', 'tickets.read'),
  [idParam(), body('reason').optional({ nullable: true }).trim(), validate],
  ticketController.rejectAssignment
);

// Escalate
router.post(
  '/:id/escalate',
  authorize('tickets.escalate', 'tickets.assign'),
  [idParam(), body('notes').optional({ nullable: true }).trim(), validate],
  ticketController.escalateTicket
);

// Operational Escalation & SLA Escalation Routes
router.post(
  '/:id/operational-escalation',
  requireRole('staff', 'manager', 'admin', 'ceo'),
  [
    idParam(),
    body('escalationReason').notEmpty().withMessage('Escalation reason is required'),
    body('problemDescription').notEmpty().withMessage('Problem description is required'),
    body('actionsAttempted').notEmpty().withMessage('Actions attempted is required'),
    body('assistanceRequired').notEmpty().withMessage('Assistance required is required'),
    validate,
  ],
  operationalController.requestEscalation
);

router.get(
  '/:id/operational-escalations',
  authorize('tickets.read'),
  [idParam(), validate],
  operationalController.getEscalations
);

router.post(
  '/:id/operational-escalation/:escalationId/manager-review',
  requireRole('manager', 'admin', 'ceo'),
  [
    idParam(),
    param('escalationId').notEmpty(),
    body('decision').isIn(['guidance', 'reassign', 'collaborate', 'investigate', 'solve_in_person', 'escalate_to_admin']),
    validate,
  ],
  operationalController.managerReview
);

router.post(
  '/:id/operational-escalation/:escalationId/admin-review',
  requireRole('admin', 'ceo'),
  [
    idParam(),
    param('escalationId').notEmpty(),
    body('decision').isIn(['approved', 'guidance', 'reassign', 'resource_allocated', 'reforward_to_manager', 'rejected', 'escalate_to_ceo']),
    validate,
  ],
  operationalController.adminReview
);

router.post(
  '/:id/operational-escalation/:escalationId/ceo-review',
  requireRole('ceo', 'admin'),
  [
    idParam(),
    param('escalationId').notEmpty(),
    body('decision').isIn(['directive_admin', 'directive_manager', 'direct_notice_tenant', 'resolved_by_executive', 'ruling', 'guidance']),
    validate,
  ],
  operationalController.ceoReview
);

router.post(
  '/:id/operational-escalation/:escalationId/announce-executive-decision',
  requireRole('admin', 'ceo'),
  [
    idParam(),
    param('escalationId').notEmpty(),
    body('announcementMessage').optional({ nullable: true }),
    validate,
  ],
  operationalController.announceExecutiveDecision
);

router.get(
  '/:id/sla-escalations',
  authorize('tickets.read'),
  [idParam(), validate],
  operationalController.getSlaEscalations
);

// Team Collaboration Routes
router.get(
  '/:id/collaborators',
  authorize('tickets.read'),
  [idParam(), validate],
  collaborationController.getCollaborators
);

router.post(
  '/:id/collaborators',
  requireRole('staff', 'manager', 'admin', 'ceo'),
  [
    idParam(),
    body('userIds').isArray({ min: 1 }).withMessage('userIds array is required'),
    validate,
  ],
  collaborationController.addCollaborators
);

router.delete(
  '/:id/collaborators/:userId',
  requireRole('staff', 'manager', 'admin', 'ceo'),
  [idParam(), param('userId').notEmpty(), validate],
  collaborationController.removeCollaborator
);

router.post(
  '/:id/collaborators/contribution',
  requireRole('staff', 'manager', 'admin', 'ceo'),
  [
    idParam(),
    body().custom((b) => b.contributionNotes || b.inPersonNotes).withMessage('Either contributionNotes or inPersonNotes is required'),
    validate,
  ],
  collaborationController.recordContribution
);

// Merge duplicates
router.get(
  '/:id/merge-candidates',
  requireRole('admin', 'ceo', 'manager'),
  [idParam(), validate],
  ticketController.getMergeCandidates
);
router.post(
  '/:id/merge',
  requireRole('admin', 'ceo', 'manager'),
  [
    idParam(),
    body('sourceIds').isArray({ min: 1 }).withMessage('sourceIds required'),
    body('notes').optional({ nullable: true }).trim(),
    validate,
  ],
  ticketController.mergeTickets
);

// Close / Reopen Workflow
router.post(
  '/:id/close',
  authorize('tickets.close', 'tickets.assign', 'tickets.create'),
  [idParam(), body('notes').optional({ nullable: true }).trim(), validate],
  ticketController.closeTicket
);
router.post(
  '/:id/reopen',
  authorize('tickets.reopen', 'tickets.assign', 'tickets.create'),
  [
    idParam(),
    body('notes').optional({ nullable: true }).trim(),
    body('reason').optional({ nullable: true }).trim(),
    validate,
  ],
  ticketController.reopenTicket
);
router.post(
  '/:id/request-reopen',
  requireRole('tenant'),
  [
    idParam(),
    body('reason').trim().notEmpty().withMessage('Reason is required to request reopening ticket'),
    body('notes').optional({ nullable: true }).trim(),
    validate,
  ],
  ticketController.requestReopenTicket
);
router.post(
  '/:id/approve-reopen',
  requireRole('admin', 'manager', 'ceo'),
  [
    idParam(),
    body('notes').optional({ nullable: true }).trim(),
    body('reason').optional({ nullable: true }).trim(),
    validate,
  ],
  ticketController.approveReopenTicket
);
router.post(
  '/:id/reject-reopen',
  requireRole('admin', 'manager', 'ceo'),
  [
    idParam(),
    body('notes').trim().notEmpty().withMessage('Reason notes required to decline reopening request'),
    validate,
  ],
  ticketController.rejectReopenTicket
);

// Admin/Manager approves resolution, and tenant confirms own resolution
router.post(
  '/:id/approve',
  authorize('tickets.approve', 'tickets.create'),
  [
    idParam(),
    body('notes').optional({ nullable: true }).trim(),
    body('rating').optional({ nullable: true }).isInt({ min: 1, max: 5 }),
    body('feedback').optional({ nullable: true }).trim(),
    validate,
  ],
  ticketController.approveCompletion
);
router.post(
  '/:id/reject-completion',
  authorize('tickets.approve', 'tickets.create'),
  [
    idParam(),
    body('notes').optional({ nullable: true }).trim(),
    body('reason').optional({ nullable: true }).trim(),
    validate,
  ],
  ticketController.rejectCompletion
);

// Manager marks completed
router.post(
  '/:id/complete',
  authorize('tickets.complete'),
  [idParam(), body('notes').optional({ nullable: true }).trim(), validate],
  ticketController.markCompleted
);

// Change priority / category
router.patch(
  '/:id/priority',
  authorize('tickets.change_priority', 'tickets.assign'),
  [idParam(), body('priority').isIn(TICKET_PRIORITIES), validate],
  ticketController.changePriority
);
router.patch(
  '/:id/category',
  authorize('tickets.change_category', 'tickets.assign'),
  [idParam(), body('category').trim().notEmpty(), validate],
  ticketController.changeCategory
);

// Internal note (staff/admin/manager)
router.post(
  '/:id/internal-note',
  authorize('tickets.internal_note'),
  [idParam(), body('message').trim().notEmpty(), body('departmentId').optional({ nullable: true }).custom((v) => !v || /^[0-9a-zA-Z_-]{2,36}$/i.test(v)), validate],
  ticketController.addInternalNote
);

router.patch(
  '/:id/status',
  authorize('tickets.read', 'tickets.assign', 'tickets.approve', 'tickets.close', 'tickets.create'),
  [
    idParam(),
    body('status').isIn(TICKET_STATUS),
    body('notes').optional().trim(),
    body('departmentId').optional({ nullable: true }).custom((v) => !v || /^[0-9a-zA-Z_-]{2,36}$/i.test(v)),
    body('assignedTo').optional({ nullable: true }).custom((v) => !v || /^[0-9a-zA-Z_-]{1,36}$/i.test(v)),
    validate,
  ],
  ticketController.changeStatus
);

router.post(
  '/:id/attachments',
  authorize('tickets.read', 'tickets.create'),
  uploadTicketAttachment.array('attachments', 10),
  handleUploadError,
  [idParam(), validate],
  ticketController.uploadAttachments
);

router.patch(
  '/:id/attachments/:attachmentId',
  authorize('tickets.read', 'tickets.create'),
  [
    idParam(),
    param('attachmentId').matches(/^[0-9a-zA-Z_-]{1,64}$/).withMessage('Invalid attachment ID'),
    body('comment').optional({ nullable: true }).trim(),
    validate,
  ],
  ticketController.updateAttachment
);

router.delete(
  '/:id/attachments/:attachmentId',
  authorize('tickets.read', 'tickets.create'),
  [
    idParam(),
    param('attachmentId').matches(/^[0-9a-zA-Z_-]{1,64}$/).withMessage('Invalid attachment ID'),
    validate,
  ],
  ticketController.deleteAttachment
);

router.post(
  '/:id/replies',
  authorize('tickets.read', 'tickets.create'),
  [
    idParam(),
    body('message').trim().notEmpty().withMessage('Message is required'),
    body('visibility').optional().isIn(['all', 'internal', 'tenant', 'department', 'both', 'admin']),
    body('attachmentId').optional({ nullable: true, checkFalsy: true }).custom((v) => !v || /^[0-9a-zA-Z_-]{1,36}$/i.test(v)),
    body('departmentIds').optional({ nullable: true }),
    body('targetUserId').optional({ nullable: true }).custom((v) => !v || /^[0-9a-zA-Z_-]{1,36}$/i.test(v)),
    validate,
  ],
  ticketController.addReply
);

router.get('/:id/replies', authorize('tickets.read', 'tickets.create'), [idParam(), validate], ticketController.getReplies);

router.delete('/:id', requireRole('admin'), [idParam(), validate], ticketController.deleteTicket);

export default router;
