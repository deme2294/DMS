import { Router } from 'express';
import { body, param, query } from 'express-validator';
import * as chatController from '../controllers/chatController.js';
import { authenticate } from '../middleware/authMiddleware.js';
import { validate, idParam } from '../middleware/validationMiddleware.js';
import { uploadChatAttachment } from '../config/multer.js';
import { handleUploadError } from '../middleware/uploadMiddleware.js';

const router = Router();

// All routes require authentication
router.use(authenticate);

// ===================== WEBRTC CONFIG =====================
router.get('/webrtc-config', chatController.getWebrtcConfig);

// ===================== ROOMS =====================

// Get all rooms for current user
router.get(
  '/rooms',
  chatController.getUserRooms
);

// Get room by ID
router.get(
  '/rooms/:roomId',
  [param('roomId').isUUID(), validate],
  chatController.getRoomById
);

// Create ticket room
router.post(
  '/rooms/ticket',
  [
    body('ticketId')
      .trim()
      .matches(/^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|[0-9a-zA-Z_-]{1,36})$/i)
      .withMessage('ticketId must be a valid identifier'),
    body('name').optional().trim(),
    validate
  ],
  chatController.createTicketRoom
);

// Create department room
router.post(
  '/rooms/department',
  [
    body('departmentId').trim().matches(/^[0-9a-zA-Z_-]{1,36}$/i).withMessage('departmentId must be a valid department identifier'),
    body('name').optional().trim(),
    validate
  ],
  chatController.createDepartmentRoom
);

// Create direct message room
router.post(
  '/rooms/direct',
  [
    body('userId')
      .optional()
      .trim()
      .matches(/^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|[0-9a-zA-Z_-]{1,36})$/i)
      .withMessage('userId must be a valid user identifier'),
    body('targetRole').optional().trim().isString(),
    body('initialMode').optional().trim().isIn(['chat', 'video']),
    body('name').optional().trim(),
    (req, res, next) => {
      if (!req.body.userId && !req.body.targetRole) {
        return res.status(400).json({
          success: false,
          message: 'Either userId or targetRole is required',
          errors: [{ msg: 'Either userId or targetRole is required' }]
        });
      }
      next();
    },
    validate
  ],
  chatController.createDirectRoom
);

// Get room participants
router.get(
  '/rooms/:roomId/participants',
  [param('roomId').isUUID(), validate],
  chatController.getRoomParticipants
);

// Add participant to room
router.post(
  '/rooms/:roomId/participants',
  [
    param('roomId').isUUID(),
    body('userId')
      .trim()
      .matches(/^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|[0-9a-zA-Z_-]{1,36})$/i)
      .withMessage('userId must be a valid user identifier'),
    validate
  ],
  chatController.addParticipant
);

// ===================== MESSAGES =====================

// Get messages in a room
router.get(
  '/rooms/:roomId/messages',
  [
    param('roomId').isUUID(),
    query('limit').optional().isInt({ min: 1, max: 100 }),
    query('offset').optional().isInt({ min: 0 }),
    validate
  ],
  chatController.getRoomMessages
);

// Send message
router.post(
  '/messages',
  [
    body('roomId').isUUID(),
    body('message').trim().notEmpty(),
    body('messageType').optional().isIn(['text', 'image', 'file']),
    validate
  ],
  chatController.sendMessage
);

// Edit message
router.put(
  '/messages/:messageId',
  [
    param('messageId').isUUID(),
    body('message').trim().notEmpty(),
    validate
  ],
  chatController.editMessage
);

// Delete message
router.delete(
  '/messages/:messageId',
  [param('messageId').isUUID(), validate],
  chatController.deleteMessage
);

// Mark messages as read
router.post(
  '/rooms/:roomId/read',
  [
    param('roomId').isUUID(),
    body('messageIds').optional().isArray(),
    validate
  ],
  chatController.markAsRead
);

// Get unread count
router.get(
  '/unread',
  chatController.getUnreadCount
);

// ===================== SEARCH =====================

// Search messages
router.get(
  '/search',
  [query('q').trim().notEmpty(), validate],
  chatController.searchMessages
);

// ===================== UPLOAD & ATTACHMENT =====================

const chatUploadMiddleware = uploadChatAttachment.fields([
  { name: 'attachment', maxCount: 1 },
  { name: 'file', maxCount: 1 }
]);

// Upload chat attachment (used by ChatPage handleFileSelect: /api/chat/attachment)
router.post(
  '/attachment',
  chatUploadMiddleware,
  handleUploadError,
  chatController.uploadAttachment
);

// Upload attachment (alias used by chatApi.uploadChatFile: /api/chat/upload)
router.post(
  '/upload',
  chatUploadMiddleware,
  handleUploadError,
  chatController.uploadAttachment
);

// ===================== ONLINE STATUS =====================

// Get user online status
router.get(
  '/online-status/:userId',
  [
    param('userId')
      .trim()
      .matches(/^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|[0-9a-zA-Z_-]{1,36})$/i)
      .withMessage('userId must be a valid user identifier'),
    validate
  ],
  chatController.getUserOnlineStatus
);

// Get all online users
router.get(
  '/online-users',
  chatController.getOnlineUsers
);

// Get users available for chat (based on role permissions)
router.get(
  '/users',
  chatController.getChatUsers
);

// Get departments available for chat (based on role permissions)
router.get(
  '/departments',
  chatController.getChatDepartments
);

// Get members of a department with online status for chat
router.get(
  '/departments/:departmentId/members',
  [param('departmentId').trim().matches(/^[0-9a-zA-Z_-]{1,36}$/i), validate],
  chatController.getDepartmentChatMembers
);

// Get members of a ticket with online status for chat
router.get(
  '/tickets/:ticketId/members',
  [
    param('ticketId')
      .trim()
      .matches(/^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|[0-9a-zA-Z_-]{1,36})$/i)
      .withMessage('ticketId must be a valid identifier'),
    validate
  ],
  chatController.getTicketChatMembers
);

// ===================== VIDEO CALL & MEETING INVITATIONS =====================

// Get all registered users for video meeting selection (all roles: tenant, staff, manager, admin, ceo)
router.get(
  '/registered-contacts',
  chatController.getRegisteredContacts
);

// Send customizable Video / Google Meet invitation with chat message and email dispatch
router.post(
  '/meeting-invite',
  [
    body('meetingUrl').trim().notEmpty().withMessage('Valid meeting URL is required'),
    body('recipientEmail').optional({ values: 'falsy' }).trim(),
    body('recipientEmails').optional().isArray().withMessage('recipientEmails must be an array of strings'),
    body('roles').optional().isArray().withMessage('roles must be an array of strings'),
    body('roomId').optional({ values: 'falsy' }).trim(),
    body('title').optional().trim(),
    body('notes').optional().trim(),
    body('meetingType').optional().trim(),
    body('scheduledTime').optional().trim(),
    body('durationMinutes').optional().isInt(),
    body('customSettings').optional().isObject(),
    validate
  ],
  chatController.sendMeetingInvite
);

// Verify registered user access to a meeting
router.post(
  '/meeting/verify-access',
  [
    body('meetingUrl').trim().notEmpty().withMessage('Meeting URL is required'),
    body('roomId').optional({ values: 'falsy' }).trim(),
    body('passcode').optional().trim(),
    validate
  ],
  chatController.verifyMeetingAccess
);

export default router;

