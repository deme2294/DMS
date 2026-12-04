import * as feedbackService from '../services/feedbackService.js';
import * as officeFeedbackService from '../services/officeFeedbackService.js';
import * as feedbackAiService from '../services/feedbackAiService.js';
import { HTTP } from '../config/constants.js';

export const getFeedback = async (req, res, next) => {
  try {
    const result = await feedbackService.listFeedback(req.query, req.user);
    
    // If admin/ceo, also include office inquiries
    if (req.user.role === 'admin' || req.user.role === 'ceo') {
      try {
        // Fetch all office feedback
        const officeFeedbackList = await officeFeedbackService.listAllOfficeFeedback(req.query);
        
        // Merge office feedback into regular feedback with a flag
        const mergedData = [
          ...result.data.map(f => ({ ...f, feedbackType: f.feedbackType || 'general' })),
          ...officeFeedbackList.map(of => ({
            ...of,
            feedbackType: 'office_inquiry',
            subject: `[Office Inquiry] ${of.subject}`,
            tenantName: of.tenant_name || of.tenantName,
          })),
        ];
        
        // Sort by created date
        mergedData.sort((a, b) => new Date(b.createdAt || b.created_at).getTime() - new Date(a.createdAt || a.created_at).getTime());
        
        result.data = mergedData;
      } catch (officeError) {
        console.error('Failed to fetch office feedback:', officeError.message);
        // Continue with regular feedback only
      }
    }
    
    res.status(HTTP.OK).json({ success: true, ...result });
  } catch (err) {
    next(err);
  }
};

export const getFeedbackById = async (req, res, next) => {
  try {
    const feedbackId = req.params.id;
    
    // Try to fetch from regular feedback first
    let feedback = await feedbackService.getFeedbackById(feedbackId);
    
    // If not found and user is admin/ceo, try office feedback
    if (!feedback && (req.user?.role === 'admin' || req.user?.role === 'ceo')) {
      feedback = await officeFeedbackService.getOfficeFeedbackById(feedbackId);
      
      if (feedback) {
        feedback.feedbackType = 'office_inquiry';
        feedback.subject = `[Office Inquiry] ${feedback.subject}`;
      }
    }
    
    if (!feedback) {
      return res.status(HTTP.NOT_FOUND).json({ 
        success: false, 
        message: 'Feedback not found' 
      });
    }

    if (req.user?.role === 'tenant' && feedback.tenantId !== req.user.tenant_id) {
      return res.status(HTTP.FORBIDDEN).json({
        success: false,
        message: 'You do not have permission to view this feedback',
      });
    }
    
    res.status(HTTP.OK).json({ success: true, data: feedback });
  } catch (err) {
    next(err);
  }
};

export const createFeedback = async (req, res, next) => {
  try {
    const feedback = await feedbackService.createFeedback(req.body, req.user);
    res.status(HTTP.CREATED).json({ success: true, message: 'Feedback submitted', data: feedback });
  } catch (err) {
    next(err);
  }
};

export const updateFeedback = async (req, res, next) => {
  try {
    const feedbackId = req.params.id;
    let feedback = null;
    
    // Try to update regular feedback first
    try {
      const regularFeedback = await feedbackService.getFeedbackById(feedbackId);
      
      if (regularFeedback) {
        feedback = await feedbackService.updateFeedback(feedbackId, req.body);
        return res.status(HTTP.OK).json({ success: true, message: 'Feedback updated', data: feedback });
      }
    } catch (regularError) {
      console.log('[updateFeedback] Not a regular feedback, trying office feedback...');
    }
    
    // Try office feedback
    if (req.user.role === 'admin' || req.user.role === 'ceo') {
      try {
        feedback = await officeFeedbackService.updateOfficeFeedback(feedbackId, req.body, req.user.id);
        return res.status(HTTP.OK).json({ success: true, message: 'Office feedback updated', data: feedback });
      } catch (officeError) {
        console.log('[updateFeedback] Office feedback update failed:', officeError.message);
      }
    }
    
    return res.status(HTTP.NOT_FOUND).json({ 
      success: false, 
      message: 'Feedback not found' 
    });
  } catch (err) {
    next(err);
  }
};

export const assignToDepartment = async (req, res, next) => {
  try {
    const feedbackId = req.params.id;
    const {
      targetType,
      departmentId,
      departmentHeadId,
      assignedToUserId,
      adminDirective,
      whatIsCorrect,
      whatShouldChange,
    } = req.body;
    if (!departmentId && !assignedToUserId) {
      return res.status(HTTP.BAD_REQUEST).json({
        success: false,
        message: 'Select a department or a specific user for feedback assignment',
      });
    }
    const feedback = await feedbackService.assignToDepartment(
      feedbackId,
      {
        targetType,
        departmentId,
        departmentHeadId,
        assignedToUserId,
        adminDirective,
        whatIsCorrect,
        whatShouldChange,
      },
      req.user
    );
    res.status(HTTP.OK).json({
      success: true,
      message: targetType === 'user' || (!departmentId && assignedToUserId)
        ? 'Feedback assigned to user & notified'
        : 'Feedback assigned to department head & manager notified',
      data: feedback,
    });
  } catch (err) {
    next(err);
  }
};

export const assignToStaff = async (req, res, next) => {
  try {
    const feedbackId = req.params.id;
    const {
      assignmentScope,
      assignedToUserId,
      assignedUserIds,
      departmentNotes,
      whatIsCorrect,
      whatShouldChange,
    } = req.body;
    if (assignmentScope !== 'department_general' && !assignedToUserId && (!Array.isArray(assignedUserIds) || !assignedUserIds.length)) {
      return res.status(HTTP.BAD_REQUEST).json({
        success: false,
        message: 'Select staff member(s) or choose General (All Staff in Department)',
      });
    }
    const feedback = await feedbackService.assignToStaff(
      feedbackId,
      {
        assignmentScope,
        assignedToUserId,
        assignedUserIds,
        departmentNotes,
        whatIsCorrect,
        whatShouldChange,
      },
      req.user
    );
    res.status(HTTP.OK).json({
      success: true,
      message: assignmentScope === 'department_general'
        ? 'Feedback shared with all staff in department'
        : 'Feedback shared with selected staff member(s)',
      data: feedback,
    });
  } catch (err) {
    next(err);
  }
};

export const deleteFeedback = async (req, res, next) => {
  try {
    const feedbackId = req.params.id;

    const regularFeedback = await feedbackService.getFeedbackById(feedbackId);
    if (regularFeedback) {
      await feedbackService.deleteFeedback(feedbackId);
      return res.status(HTTP.OK).json({ success: true, message: 'Feedback deleted' });
    }

    if (req.user.role === 'admin' || req.user.role === 'ceo') {
      const officeFeedback = await officeFeedbackService.getOfficeFeedbackById(feedbackId);
      if (officeFeedback) {
        await officeFeedbackService.deleteOfficeFeedback(feedbackId);
        return res.status(HTTP.OK).json({ success: true, message: 'Office feedback deleted' });
      }
    }

    return res.status(HTTP.NOT_FOUND).json({ success: false, message: 'Feedback not found' });
  } catch (err) {
    next(err);
  }
};

export const getReplies = async (req, res, next) => {
  try {
    const feedbackId = req.params.id;
    let replies = [];

    const regularFeedback = await feedbackService.getFeedbackById(feedbackId).catch(() => null);
    if (regularFeedback && req.user?.role === 'tenant' && regularFeedback.tenantId !== req.user.tenant_id) {
      return res.status(HTTP.FORBIDDEN).json({
        success: false,
        message: 'You do not have permission to view these replies',
      });
    }
    
    if (regularFeedback) {
      try {
        replies = await feedbackService.getFeedbackReplies(feedbackId);
      } catch (regularError) {
        console.log('[getReplies] Regular feedback replies not found, trying office feedback...');
      }
    }
    
    if ((!replies || replies.length === 0) && (req.user?.role === 'admin' || req.user?.role === 'ceo')) {
      try {
        replies = await officeFeedbackService.getOfficeFeedbackReplies(feedbackId);
      } catch (officeError) {
        console.log('[getReplies] Office feedback replies not found');
      }
    }
    
    res.status(HTTP.OK).json({ success: true, data: replies || [] });
  } catch (err) {
    next(err);
  }
};

export const addReply = async (req, res, next) => {
  try {
    const feedbackId = req.params.id;
    const message = req.body.message;

    const regularFeedback = await feedbackService.getFeedbackById(feedbackId);
    if (regularFeedback) {
      if (req.user?.role === 'tenant' && regularFeedback.tenantId !== req.user.tenant_id) {
        return res.status(HTTP.FORBIDDEN).json({
          success: false,
          message: 'You can only reply to your organization feedback',
        });
      }
      const reply = await feedbackService.replyFeedback(feedbackId, req.user.id, message);
      return res.status(HTTP.CREATED).json({ success: true, message: 'Reply added', data: reply });
    }

    if (req.user?.role === 'tenant') {
      return res.status(HTTP.NOT_FOUND).json({ success: false, message: 'Feedback not found' });
    }

    const reply = await officeFeedbackService.replyOfficeFeedback(feedbackId, req.user.id, message);
    return res.status(HTTP.CREATED).json({ success: true, message: 'Reply added', data: reply });
  } catch (err) {
    next(err);
  }
};

export const respondToFeedback = async (req, res, next) => {
  try {
    const feedback = await feedbackService.respondToFeedback(req.params.id, req.user, req.body);
    res.status(HTTP.OK).json({ success: true, message: 'Response sent', data: feedback });
  } catch (err) {
    next(err);
  }
};

export const generateAiResponse = async (req, res, next) => {
  try {
    const feedbackId = req.params.id;
    let feedback = await feedbackService.getFeedbackById(feedbackId);

    if (!feedback) {
      try {
        feedback = await officeFeedbackService.getOfficeFeedbackById(feedbackId);
      } catch {
        // Ignore if not an office inquiry ID
      }
    }

    if (!feedback && req.body && (req.body.message || req.body.subject)) {
      feedback = req.body;
    }

    if (!feedback) {
      return res.status(HTTP.NOT_FOUND).json({ success: false, message: 'Feedback not found' });
    }

    const analysis = await feedbackAiService.analyzeAndGenerateTenantResponse(feedback);
    res.status(HTTP.OK).json({ success: true, data: analysis });
  } catch (err) {
    next(err);
  }
};
