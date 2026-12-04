import * as chatService from '../services/chatService.js';
import { HTTP } from '../config/constants.js';
import path from 'path';

// ===================== CHAT ROOMS =====================

export const getUserRooms = async (req, res, next) => {
  try {
    const rooms = await chatService.getUserRooms(req.user.id);
    res.status(HTTP.OK).json({ success: true, data: rooms });
  } catch (err) {
    next(err);
  }
};

export const getRoomById = async (req, res, next) => {
  try {
    const room = await chatService.getRoomById(req.params.roomId, req.user.id);
    res.status(HTTP.OK).json({ success: true, data: room });
  } catch (err) {
    next(err);
  }
};

export const createTicketRoom = async (req, res, next) => {
  try {
    const io = req.app?.get('io');
    const room = await chatService.createTicketRoom(
      req.body.ticketId,
      req.user.id,
      req.body.timing || 'now',
      io
    );
    res.status(HTTP.CREATED).json({ success: true, data: room });
  } catch (err) {
    next(err);
  }
};

export const createDepartmentRoom = async (req, res, next) => {
  try {
    const io = req.app?.get('io');
    const room = await chatService.createDepartmentRoom(req.body.departmentId, req.user.id, io);
    res.status(HTTP.CREATED).json({ success: true, data: room });
  } catch (err) {
    next(err);
  }
};

export const createDirectRoom = async (req, res, next) => {
  try {
    const io = req.app?.get('io');
    const targetUserId = req.body.userId || (req.body.targetRole === 'admin' ? 'admin' : null);
    const room = await chatService.createDirectRoom(
      req.user.id,
      targetUserId,
      req.user.role,
      req.body.initialMode || 'chat',
      io
    );
    res.status(HTTP.CREATED).json({ success: true, data: room });
  } catch (err) {
    next(err);
  }
};


export const getRoomParticipants = async (req, res, next) => {
  try {
    const participants = await chatService.getRoomParticipants(req.params.roomId, req.user.id);
    res.status(HTTP.OK).json({ success: true, data: participants });
  } catch (err) {
    next(err);
  }
};

export const addParticipant = async (req, res, next) => {
  try {
    const participant = await chatService.addParticipantToRoom(
      req.params.roomId,
      req.body.userId,
      req.user.id
    );
    res.status(HTTP.CREATED).json({ success: true, data: participant });
  } catch (err) {
    next(err);
  }
};

// ===================== MESSAGES =====================

export const getRoomMessages = async (req, res, next) => {
  try {
    const { limit = 50, offset = 0 } = req.query;
    const messages = await chatService.getRoomMessages(
      req.params.roomId,
      req.user.id,
      parseInt(limit),
      parseInt(offset)
    );
    res.status(HTTP.OK).json({ success: true, data: messages });
  } catch (err) {
    next(err);
  }
};

export const sendMessage = async (req, res, next) => {
  try {
    const message = await chatService.sendMessage(req.body, req.user.id);
    res.status(HTTP.CREATED).json({ success: true, data: message });
  } catch (err) {
    next(err);
  }
};

export const editMessage = async (req, res, next) => {
  try {
    const message = await chatService.editMessage(
      req.params.messageId,
      req.body.message,
      req.user.id
    );
    res.status(HTTP.OK).json({ success: true, data: message });
  } catch (err) {
    next(err);
  }
};

export const deleteMessage = async (req, res, next) => {
  try {
    const { messageId } = req.params;
    const deleteType = req.body?.deleteType || req.query?.deleteType || 'everyone';
    const result = await chatService.deleteMessage(messageId, req.user.id, deleteType);
    res.status(HTTP.OK).json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
};

export const markAsRead = async (req, res, next) => {
  try {
    const { roomId } = req.params;
    const { messageIds = [] } = req.body;
    const result = await chatService.markMessagesAsRead(roomId, req.user.id, messageIds);
    res.status(HTTP.OK).json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
};

export const getUnreadCount = async (req, res, next) => {
  try {
    const count = await chatService.getUnreadCount(req.user.id);
    res.status(HTTP.OK).json({ success: true, data: { count } });
  } catch (err) {
    next(err);
  }
};

// ===================== SEARCH =====================

export const searchMessages = async (req, res, next) => {
  try {
    const { q } = req.query;
    const results = await chatService.searchMessages(req.user.id, q);
    res.status(HTTP.OK).json({ success: true, data: results });
  } catch (err) {
    next(err);
  }
};

// ===================== UPLOAD =====================

export const uploadAttachment = async (req, res, next) => {
  try {
    const file = req.file || (req.files && (req.files.attachment?.[0] || req.files.file?.[0] || (Array.isArray(req.files) ? req.files[0] : null)));
    if (!file) {
      throw Object.assign(new Error('No file uploaded. Please select a valid file to attach.'), { statusCode: 400 });
    }

    const relativePath = `/uploads/chat/${file.filename}`;
    const fileData = {
      path: relativePath,
      name: file.originalname,
      size: file.size,
      mimetype: file.mimetype,
    };

    // If roomId is present, create and broadcast the chat message immediately
    const roomId = req.body?.roomId;
    if (roomId) {
      const messageText = req.body?.message || `Shared file: ${file.originalname}`;
      const isImg = (file.mimetype || '').startsWith('image/') || /\.(png|jpe?g|webp|gif|svg)$/i.test(file.originalname);
      const messageType = req.body?.messageType || (isImg ? 'image' : 'file');

      const message = await chatService.sendMessage({
        roomId,
        message: messageText,
        messageType,
        attachmentPath: relativePath,
        attachmentName: file.originalname,
        attachmentSize: file.size,
      }, req.user.id);

      // Broadcast to room participants via Socket.IO
      const io = req.app.get('io');
      if (io) {
        io.to(`room:${roomId}`).emit('new-message', message);
      }

      return res.status(HTTP.CREATED).json({ success: true, data: message });
    }

    res.status(HTTP.OK).json({ success: true, data: fileData });
  } catch (err) {
    next(err);
  }
};


// ===================== ONLINE STATUS =====================

export const getUserOnlineStatus = async (req, res, next) => {
  try {
    const status = await chatService.getUserOnlineStatus(req.params.userId);
    res.status(HTTP.OK).json({ success: true, data: status });
  } catch (err) {
    next(err);
  }
};

export const getOnlineUsers = async (req, res, next) => {
  try {
    const users = await chatService.getOnlineUsers();
    res.status(HTTP.OK).json({ success: true, data: users });
  } catch (err) {
    next(err);
  }
};

export const getChatUsers = async (req, res, next) => {
  try {
    const users = await chatService.getChatUsers(req.user.id, req.user.role);
    res.status(HTTP.OK).json({ success: true, data: users });
  } catch (err) {
    next(err);
  }
};

export const getChatDepartments = async (req, res, next) => {
  try {
    const departments = await chatService.getChatDepartments(req.user.id, req.user.role);
    res.status(HTTP.OK).json({ success: true, data: departments });
  } catch (err) {
    next(err);
  }
};

export const getDepartmentChatMembers = async (req, res, next) => {
  try {
    const members = await chatService.getDepartmentChatMembers(req.params.departmentId);
    res.status(HTTP.OK).json({ success: true, data: members });
  } catch (err) {
    next(err);
  }
};

export const getTicketChatMembers = async (req, res, next) => {
  try {
    const members = await chatService.getTicketChatMembers(req.params.ticketId);
    res.status(HTTP.OK).json({ success: true, data: members });
  } catch (err) {
    next(err);
  }
};

export const getRegisteredContacts = async (req, res, next) => {
  try {
    const contacts = await chatService.getRegisteredContactsForMeeting(req.user.id, req.user.role);
    res.status(HTTP.OK).json({ success: true, data: contacts });
  } catch (err) {
    next(err);
  }
};

export const getWebrtcConfig = async (_req, res) => {
  const defaultStun = [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:stun2.l.google.com:19302' },
    { urls: 'stun:stun.cloudflare.com:3478' },
  ];

  let iceServers = null;
  if (process.env.WEBRTC_ICE_SERVERS) {
    try {
      const parsed = JSON.parse(process.env.WEBRTC_ICE_SERVERS);
      if (Array.isArray(parsed) && parsed.length > 0) {
        iceServers = parsed;
      }
    } catch (err) {
      console.warn('[WebRTC] Invalid WEBRTC_ICE_SERVERS JSON:', err.message);
    }
  }

  if (!iceServers) {
    const stunEnv = process.env.WEBRTC_STUN_URLS;
    iceServers = stunEnv
      ? stunEnv
          .split(',')
          .map((u) => u.trim())
          .filter(Boolean)
          .map((urls) => ({ urls }))
      : [...defaultStun];

    const turnUrl = process.env.WEBRTC_TURN_URL || process.env.TURN_URL;
    if (turnUrl) {
      const turnEntry = {
        urls: turnUrl.split(',').map((u) => u.trim()).filter(Boolean),
      };
      if (process.env.WEBRTC_TURN_USERNAME || process.env.TURN_USERNAME) {
        turnEntry.username = process.env.WEBRTC_TURN_USERNAME || process.env.TURN_USERNAME;
      }
      if (process.env.WEBRTC_TURN_CREDENTIAL || process.env.TURN_CREDENTIAL) {
        turnEntry.credential = process.env.WEBRTC_TURN_CREDENTIAL || process.env.TURN_CREDENTIAL;
      }
      iceServers.push(turnEntry);
    }
  }

  res.status(HTTP.OK).json({ success: true, data: { iceServers } });
};

export const sendMeetingInvite = async (req, res, next) => {
  try {
    const io = req.app?.get('io');
    const forwardedProto = req.headers['x-forwarded-proto'] || req.protocol || 'https';
    const forwardedHost = req.headers['x-forwarded-host'] || req.headers.host;
    const derivedOrigin = forwardedHost ? `${forwardedProto}://${forwardedHost}` : null;
    const origin = req.headers.origin || req.headers.referer || derivedOrigin || process.env.FRONTEND_URL || 'https://hdms.sandbox.eitpc';
    const result = await chatService.sendMeetingInvite({ ...req.body, origin }, req.user.id, io);
    res.status(HTTP.CREATED).json({
      success: true,
      message: 'Video conference invitation sent and emailed successfully',
      data: result,
    });
  } catch (err) {
    next(err);
  }
};

export const verifyMeetingAccess = async (req, res, next) => {
  try {
    const result = await chatService.verifyMeetingAccess({
      meetingUrl: req.body.meetingUrl,
      roomId: req.body.roomId,
      passcode: req.body.passcode,
      userId: req.user.id,
      userRole: req.user.role,
    });
    res.status(HTTP.OK).json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
};



