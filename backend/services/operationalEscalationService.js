import pool from '../config/db.js';
import { v4 as uuidv4 } from 'uuid';
import * as operationalRepo from '../repository/operationalEscalationRepository.js';
import * as collaboratorRepo from '../repository/collaboratorRepository.js';
import * as ticketRepo from '../repository/ticketRepository.js';
import * as auditService from './auditService.js';
import * as notificationService from './notificationService.js';
import { broadcastTicketEvent } from './socketService.js';
import { canAccessTicket } from './ticketService.js';

export const requestOperationalEscalation = async (
  user,
  ticketId,
  { escalationReason, problemDescription, actionsAttempted, assistanceRequired, destination = 'manager' },
  meta = {}
) => {
  // 1. RBAC: Tenants cannot initiate internal operational escalation
  if (user.role === 'tenant') {
    throw Object.assign(new Error('Tenants are not permitted to initiate internal operational escalations'), { statusCode: 403 });
  }

  const ticket = await ticketRepo.findById(ticketId);
  if (!ticket) {
    throw Object.assign(new Error('Ticket not found'), { statusCode: 404 });
  }

  // 2. Staff can only escalate tickets assigned to them
  if (user.role === 'staff' && ticket.assigned_to !== user.id) {
    throw Object.assign(new Error('Staff can only request operational escalation on tickets assigned to them'), { statusCode: 403 });
  }

  // 3. Department managers cannot initiate escalations to higher authority.
  // Managers review staff escalations and either assign collaborators to resolve internally or approve the escalation to Admin.
  if (user.role === 'manager') {
    throw Object.assign(
      new Error('Department managers cannot initiate direct escalations to higher authority. Managers review escalations submitted by department staff and either assign collaborators to resolve within their level or approve the escalation to Admin.'),
      { statusCode: 403 }
    );
  }

  // 4. Validate mandatory information
  if (!escalationReason || !escalationReason.trim()) {
    throw Object.assign(new Error('Escalation reason is required'), { statusCode: 400 });
  }
  if (!problemDescription || !problemDescription.trim()) {
    throw Object.assign(new Error('Description of unresolved problem is required'), { statusCode: 400 });
  }
  if (!actionsAttempted || !actionsAttempted.trim()) {
    throw Object.assign(new Error('Actions already attempted must be detailed'), { statusCode: 400 });
  }
  if (!assistanceRequired || !assistanceRequired.trim()) {
    throw Object.assign(new Error('Assistance or decision required must be specified'), { statusCode: 400 });
  }

  // Determine target destination: staff escalations route strictly to department manager; manager can request to admin
  const targetDestination = (user.role === 'staff') ? 'manager' : ((user.role === 'manager' || destination === 'admin') ? 'admin' : 'manager');
  const newOpStatus = targetDestination === 'admin' ? 'pending_admin' : 'pending_manager';

  // Ensure department_id is resolved so department manager immediately gets the ticket
  let effectiveDeptId = ticket.department_id || null;
  if (!effectiveDeptId && user.role === 'staff') {
    const [staffDept] = await pool.query(
      'SELECT department_id FROM user_departments WHERE user_id = :userId LIMIT 1',
      { userId: user.id }
    );
    if (staffDept.length > 0 && staffDept[0].department_id) {
      effectiveDeptId = staffDept[0].department_id;
      // Also update ticket's department_id
      await pool.query(
        'UPDATE tickets SET department_id = :deptId, current_department_id = :deptId WHERE id = :id',
        { deptId: effectiveDeptId, id: ticket.id }
      ).catch(() => {});
    }
  }

  // 5. Create operational escalation record
  const escalation = await operationalRepo.create({
    ticketId: ticket.id,
    requestingUserId: user.id,
    departmentId: effectiveDeptId,
    escalationReason: escalationReason.trim(),
    problemDescription: problemDescription.trim(),
    actionsAttempted: actionsAttempted.trim(),
    assistanceRequired: assistanceRequired.trim(),
    destination: targetDestination,
    status: newOpStatus,
  });

  // 6. Update ticket's operational escalation columns and set escalated status
  await pool.query(
    `UPDATE tickets
     SET status = 'escalated',
         is_escalated = 1,
         escalated_at = COALESCE(escalated_at, NOW()),
         operational_escalation_status = :opStatus,
         operational_escalation_reason = :reason,
         updated_at = NOW()
     WHERE id = :id`,
    {
      id: ticket.id,
      opStatus: newOpStatus,
      reason: escalationReason.trim(),
    }
  );

  // 7. Log status history (internal audit note)
  await ticketRepo.logStatusHistory({
    id: uuidv4(),
    ticketId: ticket.id,
    fromStatus: ticket.status,
    toStatus: ticket.status,
    changedBy: user.id,
    notes: `Operational Escalation requested by ${user.first_name || 'Staff'}: ${escalationReason.trim()}. Destination: ${targetDestination}.`,
    role: user.role,
  }).catch(() => { });

  // 8. Audit logging
  await auditService.logAction(
    user.id,
    'request_operational_escalation',
    'ticket',
    ticket.id,
    meta?.ip,
    {
      escalationId: escalation.id,
      reason: escalationReason,
      destination: targetDestination,
    },
    { role: user.role, browser: meta?.browser }
  ).catch(() => { });

  // 9. Dispatch notification
  await notificationService.notifyOperationalEscalationRequested(ticket, user, escalation).catch(() => { });

  broadcastTicketEvent(ticket.id, 'ticket:updated', {
    ticketId: ticket.id,
    operationalEscalationStatus: newOpStatus,
  });

  return escalation;
};

export const reviewByManager = async (
  user,
  ticketId,
  escalationId,
  { decision, notes, newAssigneeId, collaboratorIds = [], role = 'collaborator' },
  meta = {}
) => {
  // 1. RBAC: Only manager or admin
  if (user.role !== 'manager' && user.role !== 'admin') {
    throw Object.assign(new Error('Only Department Managers or Admins can review operational escalations'), { statusCode: 403 });
  }

  const ticket = await ticketRepo.findById(ticketId);
  if (!ticket) throw Object.assign(new Error('Ticket not found'), { statusCode: 404 });

  // If manager, check department authority
  if (user.role === 'manager' && ticket.department_id) {
    const [userDept] = await pool.query(
      'SELECT 1 FROM user_departments WHERE user_id = :userId AND department_id = :deptId LIMIT 1',
      { userId: user.id, deptId: ticket.department_id }
    );
    if (!userDept.length) {
      throw Object.assign(new Error('You can only review escalations for your own department'), { statusCode: 403 });
    }
  }

  const escalation = await operationalRepo.findById(escalationId);
  if (!escalation || escalation.ticket_id !== ticket.id) {
    throw Object.assign(new Error('Operational escalation record not found'), { statusCode: 404 });
  }

  const validDecisions = ['guidance', 'reassign', 'collaborate', 'investigate', 'solve_in_person', 'escalate_to_admin'];
  if (!validDecisions.includes(decision)) {
    throw Object.assign(new Error(`Invalid manager decision. Must be one of: ${validDecisions.join(', ')}`), { statusCode: 400 });
  }

  let newOpStatus = 'guidance_provided';
  const updateFields = {
    manager_id: user.id,
    manager_decision: decision,
    manager_notes: notes || null,
    manager_decided_at: new Date(),
  };

  if (decision === 'escalate_to_admin') {
    updateFields.destination = 'admin';
    updateFields.status = 'pending_admin';
    newOpStatus = 'pending_admin';

    await operationalRepo.update(escalationId, updateFields);
    await pool.query(
      `UPDATE tickets
       SET status = 'escalated',
           is_escalated = 1,
           escalated_at = COALESCE(escalated_at, NOW()),
           operational_escalation_status = 'pending_admin',
           operational_escalation_reason = :reason,
           updated_at = NOW()
       WHERE id = :id`,
      { id: ticket.id, reason: notes || ticket.operational_escalation_reason || 'Department Manager approved escalation to Admin' }
    );
    await notificationService.notifyOperationalEscalationToAdmin(ticket, user, escalation).catch(() => { });
  } else if (decision === 'solve_in_person') {
    updateFields.status = 'in_person_resolution';
    newOpStatus = 'in_person_resolution';
    await operationalRepo.update(escalationId, updateFields);

    // Department manager takes personal assignment and ownership to solve in person
    await pool.query(
      `UPDATE tickets
       SET assigned_to = :managerId,
           current_assigned_user_id = :managerId,
           status = 'in_progress',
           updated_at = NOW()
       WHERE id = :id`,
      { id: ticket.id, managerId: user.id }
    );

    await ticketRepo.createAssignment({
      ticketId: ticket.id,
      assignedBy: user.id,
      assignedTo: user.id,
      role: 'manager',
      notes: notes || 'Department Manager took personal ownership to solve in person',
      priority: ticket.priority,
      category: ticket.category,
    });
  } else if (decision === 'reassign') {
    if (!newAssigneeId) {
      throw Object.assign(new Error('New assignee ID is required for reassignment'), { statusCode: 400 });
    }
    updateFields.status = 'reassigned';
    newOpStatus = 'reassigned';

    await operationalRepo.update(escalationId, updateFields);

    // Reassign ticket to the new staff member
    await pool.query(
      `UPDATE tickets
       SET assigned_to = :newAssigneeId,
           current_assigned_user_id = :newAssigneeId,
           status = 'assigned',
           updated_at = NOW()
       WHERE id = :id`,
      { id: ticket.id, newAssigneeId }
    );

    await ticketRepo.createAssignment({
      ticketId: ticket.id,
      assignedBy: user.id,
      assignedTo: newAssigneeId,
      role: 'staff',
      notes: notes || 'Reassigned following operational escalation review',
      priority: ticket.priority,
      category: ticket.category,
    });
  } else if (decision === 'collaborate') {
    updateFields.status = 'collaborative';
    newOpStatus = 'collaborative';
    await operationalRepo.update(escalationId, updateFields);

    // If ticket was in escalated state, resume in_progress now that other staff are collaborating
    if (ticket.status === 'escalated') {
      await pool.query(
        `UPDATE tickets
         SET status = 'in_progress',
             updated_at = NOW()
         WHERE id = :id`,
        { id: ticket.id }
      );
    }

    // Add collaborators if provided
    for (const cUserId of (collaboratorIds || [])) {
      if (cUserId && cUserId !== ticket.assigned_to) {
        await collaboratorRepo.add({
          ticketId: ticket.id,
          userId: cUserId,
          assignedBy: user.id,
          role: 'collaborator',
          notes: notes || 'Department Manager added collaborator to solve ticket',
        });
        await notificationService.notifyCollaboratorAdded(ticket, cUserId, user, 'collaborator', notes).catch(() => { });
      }
    }
  } else {
    // guidance or investigate: ticket stays at department level under in_progress
    updateFields.status = 'guidance_provided';
    newOpStatus = 'guidance_provided';
    await operationalRepo.update(escalationId, updateFields);

    if (ticket.status === 'escalated') {
      await pool.query(
        `UPDATE tickets
         SET status = 'in_progress',
             updated_at = NOW()
         WHERE id = :id`,
        { id: ticket.id }
      );
    }
  }

  // Update tickets operational_escalation_status
  await pool.query(
    `UPDATE tickets
     SET operational_escalation_status = :opStatus,
         updated_at = NOW()
     WHERE id = :id`,
    { id: ticket.id, opStatus: newOpStatus }
  );

  // Status history note
  const toStatus = decision === 'solve_in_person' ? 'in_progress'
    : (decision === 'reassign' ? 'assigned'
      : (decision === 'collaborate' && ticket.status === 'escalated' ? 'in_progress'
        : (decision === 'escalate_to_admin' ? 'escalated' : ticket.status)));

  await ticketRepo.logStatusHistory({
    id: uuidv4(),
    ticketId: ticket.id,
    fromStatus: ticket.status,
    toStatus,
    changedBy: user.id,
    notes: `Department Manager review: ${decision}. Notes: ${notes || 'None provided'}`,
    role: user.role,
  }).catch(() => { });

  // Audit
  await auditService.logAction(
    user.id,
    'review_operational_escalation_manager',
    'ticket',
    ticket.id,
    meta?.ip,
    { escalationId, decision, notes },
    { role: user.role, browser: meta?.browser }
  ).catch(() => { });

  await notificationService.notifyOperationalEscalationReviewed(ticket, user, decision, notes).catch(() => { });

  broadcastTicketEvent(ticket.id, 'ticket:updated', {
    ticketId: ticket.id,
    operationalEscalationStatus: newOpStatus,
  });

  return operationalRepo.findById(escalationId);
};

export const reviewByAdmin = async (
  user,
  ticketId,
  escalationId,
  { decision, notes, newAssigneeId, departmentId, finalIdea, tenantDecisionNote },
  meta = {}
) => {
  // 1. RBAC: Admin / CEO
  if (user.role !== 'admin' && user.role !== 'ceo') {
    throw Object.assign(new Error('Only Admins or Executive can issue administrative decisions on operational escalations'), { statusCode: 403 });
  }

  const ticket = await ticketRepo.findById(ticketId);
  if (!ticket) throw Object.assign(new Error('Ticket not found'), { statusCode: 404 });

  const escalation = await operationalRepo.findById(escalationId);
  if (!escalation || escalation.ticket_id !== ticket.id) {
    throw Object.assign(new Error('Operational escalation record not found'), { statusCode: 404 });
  }

  // 2. Workflow separation: Admin only reviews escalations approved by the Department Manager
  if (escalation.status !== 'pending_admin' && escalation.destination !== 'admin') {
    throw Object.assign(new Error('Admin can only review operational escalations that have been approved by the Department Manager'), { statusCode: 400 });
  }

  const validDecisions = ['approved', 'guidance', 'reassign', 'resource_allocated', 'reforward_to_manager', 'rejected', 'escalate_to_ceo'];
  if (!validDecisions.includes(decision)) {
    throw Object.assign(new Error(`Invalid admin decision. Must be one of: ${validDecisions.join(', ')}`), { statusCode: 400 });
  }

  // 3. Special Case: Administrative capacity exceeded -> Escalate to Higher Authority (CEO)
  if (decision === 'escalate_to_ceo') {
    const escalationReasonNotes = notes || finalIdea || 'Administrative decision exceeds authority/ability; escalated to Higher Authority (CEO).';
    const updateFields = {
      admin_id: user.id,
      admin_decision: decision,
      admin_notes: notes ? `[Admin Escalation to Higher Authority]: ${notes}` : 'Decision exceeds administrative authority or capacity.',
      admin_decided_at: new Date(),
      destination: 'ceo',
      status: 'pending_ceo',
    };

    await operationalRepo.update(escalationId, updateFields);

    await pool.query(
      `UPDATE tickets
       SET status = 'escalated',
           is_escalated = 1,
           escalated_at = COALESCE(escalated_at, NOW()),
           operational_escalation_status = 'pending_ceo',
           operational_escalation_reason = :reason,
           updated_at = NOW()
       WHERE id = :id`,
      {
        id: ticket.id,
        reason: escalationReasonNotes,
      }
    );

    await ticketRepo.logStatusHistory({
      id: uuidv4(),
      ticketId: ticket.id,
      fromStatus: ticket.status,
      toStatus: 'escalated',
      changedBy: user.id,
      notes: `Admin Escalation to Higher Authority (CEO): ${notes || 'Issue exceeds administrative ability/authority'}. Ticket announced to Executive Oversight.`,
      role: user.role,
    }).catch(() => { });

    await auditService.logAction(
      user.id,
      'escalate_operational_to_ceo',
      'ticket',
      ticket.id,
      meta?.ip,
      { escalationId, decision, notes },
      { role: user.role, browser: meta?.browser }
    ).catch(() => { });

    // Announce to CEO role
    await notificationService.notifyOperationalEscalationToCeo(ticket, user, escalation, notes || finalIdea).catch(() => { });

    // Internal message/reply to ticket log
    await pool.query(
      `INSERT INTO ticket_replies (id, ticket_id, user_id, message, visibility, created_at, updated_at)
       VALUES (:replyId, :ticketId, :userId, :message, 'admin', NOW(), NOW())`,
      {
        replyId: uuidv4(),
        ticketId: ticket.id,
        userId: user.id,
        message: `🏛️ **Escalated to Higher Authority (CEO) by Administration**\n\n**Reason / Context:** ${notes || 'Decision exceeds administrative ability/capacity'}\n\n*This incident has been officially announced and routed to the Executive Officer Ticket Oversight queue for binding directives or notices.*`,
      }
    ).catch(() => { });

    broadcastTicketEvent(ticket.id, 'ticket:updated', {
      ticketId: ticket.id,
      operationalEscalationStatus: 'pending_ceo',
      status: 'escalated',
      isEscalated: 1,
    });

    return operationalRepo.findById(escalationId);
  }

  const adminDirectiveNotes = finalIdea || notes || '';
  const formattedAdminNotes = [
    adminDirectiveNotes ? `[Final Idea & Directives for Department Manager]: ${adminDirectiveNotes}` : '',
    tenantDecisionNote ? `[Final Decision for Tenant]: ${tenantDecisionNote}` : ''
  ].filter(Boolean).join('\n\n') || notes || null;

  const updateFields = {
    admin_id: user.id,
    admin_decision: decision,
    admin_notes: formattedAdminNotes,
    admin_decided_at: new Date(),
    status: 'resolved',
  };

  await operationalRepo.update(escalationId, updateFields);

  // Post public update for Tenant if a tenant decision note was provided
  if (tenantDecisionNote && tenantDecisionNote.trim()) {
    await pool.query(
      `INSERT INTO ticket_replies (id, ticket_id, user_id, message, visibility, created_at, updated_at)
       VALUES (:replyId, :ticketId, :userId, :message, 'public', NOW(), NOW())`,
      {
        replyId: uuidv4(),
        ticketId: ticket.id,
        userId: user.id,
        message: `🏛️ **Official Administration Final Decision & Directives**:\n\n${tenantDecisionNote.trim()}${adminDirectiveNotes ? `\n\n*Directives and action plan have been re-forwarded to the Department Manager for immediate execution.*` : ''}`,
      }
    ).catch(() => { });
  }

  // If Admin changes department or reassigns staff
  if (departmentId || newAssigneeId) {
    if (departmentId) {
      const activeDept = await ticketRepo.findActiveAssignment(ticket.id, 'department_manager');
      if (activeDept) await ticketRepo.reassignAssignment(activeDept.id);
      await ticketRepo.createAssignment({
        ticketId: ticket.id,
        departmentId,
        assignedBy: user.id,
        assignedTo: null,
        role: 'department_manager',
        notes: notes || 'Reassigned by Admin following operational escalation',
        priority: ticket.priority,
        category: ticket.category,
        fromAssignmentId: activeDept?.id || null,
        status: 'accepted',
        acceptedAt: new Date(),
      });
    }
    if (newAssigneeId) {
      const activeStaff = await ticketRepo.findActiveAssignment(ticket.id, 'staff');
      if (activeStaff) await ticketRepo.reassignAssignment(activeStaff.id);
      await ticketRepo.createAssignment({
        ticketId: ticket.id,
        departmentId: departmentId || ticket.department_id,
        assignedBy: user.id,
        assignedTo: newAssigneeId,
        role: 'staff',
        notes: notes || 'Staff reassigned by Admin following operational escalation',
        priority: ticket.priority,
        category: ticket.category,
        fromAssignmentId: activeStaff?.id || null,
        status: 'accepted',
        acceptedAt: new Date(),
      });
    }
    await pool.query(
      `UPDATE tickets
       SET ${departmentId ? 'department_id = :departmentId, current_department_id = :departmentId,' : ''}
           ${newAssigneeId ? 'assigned_to = :newAssigneeId, current_assigned_user_id = :newAssigneeId,' : ''}
           operational_escalation_status = 'resolved',
           status = 'in_progress',
           updated_at = NOW()
       WHERE id = :id`,
      { id: ticket.id, departmentId, newAssigneeId }
    );
  } else {
    await pool.query(
      `UPDATE tickets
       SET operational_escalation_status = 'resolved',
           updated_at = NOW()
       WHERE id = :id`,
      { id: ticket.id }
    );
  }

  // Note: Ticket remains open for actual issue resolution and tenant confirmation!
  await ticketRepo.logStatusHistory({
    id: uuidv4(),
    ticketId: ticket.id,
    fromStatus: ticket.status,
    toStatus: ticket.status,
    changedBy: user.id,
    notes: `Admin operational decision: ${decision}. Escalation returned to working team. Notes: ${notes || 'None'}`,
    role: user.role,
  }).catch(() => { });

  await auditService.logAction(
    user.id,
    'review_operational_escalation_admin',
    'ticket',
    ticket.id,
    meta?.ip,
    { escalationId, decision, notes },
    { role: user.role, browser: meta?.browser }
  ).catch(() => { });

  await notificationService.notifyOperationalEscalationAdminDecision(ticket, user, decision, adminDirectiveNotes, { finalIdea: adminDirectiveNotes, tenantDecisionNote }).catch(() => { });

  broadcastTicketEvent(ticket.id, 'ticket:updated', {
    ticketId: ticket.id,
    operationalEscalationStatus: 'resolved',
  });

  return operationalRepo.findById(escalationId);
};

export const reviewByCeo = async (
  user,
  ticketId,
  escalationId,
  { decision = 'ruling', notes, directiveTarget = 'all', tenantMessage, noticeId = null },
  meta = {}
) => {
  // 1. RBAC: CEO or Admin
  if (user.role !== 'ceo' && user.role !== 'admin') {
    throw Object.assign(new Error('Only the Executive Officer (CEO) or System Administration can issue executive rulings'), { statusCode: 403 });
  }

  const ticket = await ticketRepo.findById(ticketId);
  if (!ticket) throw Object.assign(new Error('Ticket not found'), { statusCode: 404 });

  const escalation = await operationalRepo.findById(escalationId);
  if (!escalation || escalation.ticket_id !== ticket.id) {
    throw Object.assign(new Error('Operational escalation record not found'), { statusCode: 404 });
  }

  const validDecisions = ['directive_admin', 'directive_manager', 'direct_notice_tenant', 'resolved_by_executive', 'ruling', 'guidance'];
  if (!validDecisions.includes(decision)) {
    throw Object.assign(new Error(`Invalid executive decision. Must be one of: ${validDecisions.join(', ')}`), { statusCode: 400 });
  }

  const targetLabel = directiveTarget === 'admin' ? 'Central Administration'
    : directiveTarget === 'manager' ? 'Department Management & Assigned Staff'
    : directiveTarget === 'tenant' ? 'Client / Tenant'
    : 'All Authorities (Administration, Management & Tenant)';

  const formattedCeoNotes = [
    `[Executive Officer Ruling & Management Directive - Target: ${targetLabel}]:\n${notes || 'Executive directive delivered.'}`,
    tenantMessage ? `[Executive Statement for Tenant]:\n${tenantMessage}` : '',
    noticeId ? `[Associated Official Notice ID]: #${noticeId}` : ''
  ].filter(Boolean).join('\n\n');

  const updateFields = {
    admin_id: user.id,
    admin_decision: 'approved',
    admin_notes: formattedCeoNotes,
    admin_decided_at: new Date(),
    status: 'executive_decided',
  };

  await operationalRepo.update(escalationId, updateFields);

  // Update tickets table: escalation status set to executive_decided awaiting administration announcement to tenant
  await pool.query(
    `UPDATE tickets
     SET operational_escalation_status = 'executive_decided',
         operational_escalation_reason = :reason,
         updated_at = NOW()
     WHERE id = :id`,
    {
      id: ticket.id,
      reason: `Executive Directive Issued: ${notes ? notes.slice(0, 200) : 'Ruling delivered'}`,
    }
  );

  // Post official Executive Directive to ticket timeline
  await pool.query(
    `INSERT INTO ticket_replies (id, ticket_id, user_id, message, visibility, created_at, updated_at)
     VALUES (:replyId, :ticketId, :userId, :message, :visibility, NOW(), NOW())`,
    {
      replyId: uuidv4(),
      ticketId: ticket.id,
      userId: user.id,
      message: `👑 **Executive Officer (Higher Authority) Binding Ruling & Directives**\n\n**Directive Target:** ${targetLabel}\n\n**Executive Ruling & Action Directives:**\n${(notes || '').trim()}${noticeId ? `\n\n📢 *Official Executive Notice #${noticeId} has been published in connection with this directive.*` : ''}`,
      visibility: 'admin',
    }
  ).catch(() => { });

  if (tenantMessage && tenantMessage.trim()) {
    await pool.query(
      `INSERT INTO ticket_replies (id, ticket_id, user_id, message, visibility, created_at, updated_at)
       VALUES (:replyId, :ticketId, :userId, :message, 'public', NOW(), NOW())`,
      {
        replyId: uuidv4(),
        ticketId: ticket.id,
        userId: user.id,
        message: `🏛️ **Official Statement from Executive Directorate**:\n\n${tenantMessage.trim()}`,
      }
    ).catch(() => { });
  }

  await ticketRepo.logStatusHistory({
    id: uuidv4(),
    ticketId: ticket.id,
    fromStatus: ticket.status,
    toStatus: ticket.status,
    changedBy: user.id,
    notes: `Executive Officer Directive: ${decision}. Ruling issued for ${targetLabel}. Awaiting administrative announcement.`,
    role: user.role,
  }).catch(() => { });

  await auditService.logAction(
    user.id,
    'review_operational_escalation_ceo',
    'ticket',
    ticket.id,
    meta?.ip,
    { escalationId, decision, notes, directiveTarget, noticeId },
    { role: user.role, browser: meta?.browser }
  ).catch(() => { });

  await notificationService.notifyOperationalEscalationAdminDecision(
    ticket,
    user,
    decision,
    formattedCeoNotes,
    { finalIdea: notes, tenantDecisionNote: tenantMessage }
  ).catch(() => { });

  broadcastTicketEvent(ticket.id, 'ticket:updated', {
    ticketId: ticket.id,
    operationalEscalationStatus: 'executive_decided',
  });

  return operationalRepo.findById(escalationId);
};

export const announceExecutiveDecision = async (
  user,
  ticketId,
  escalationId,
  { announcementMessage },
  meta = {}
) => {
  if (user.role !== 'admin' && user.role !== 'ceo') {
    throw Object.assign(new Error('Only Administration or Executive can announce the executive decision'), { statusCode: 403 });
  }

  const ticket = await ticketRepo.findById(ticketId);
  if (!ticket) throw Object.assign(new Error('Ticket not found'), { statusCode: 404 });

  const escalation = await operationalRepo.findById(escalationId);
  if (!escalation || escalation.ticket_id !== ticket.id) {
    throw Object.assign(new Error('Operational escalation record not found'), { statusCode: 404 });
  }

  const messageText = announcementMessage?.trim() || escalation.admin_notes || 'The Executive Directorate has concluded the review and rendered an official ruling on this incident.';

  // 1. Post official public announcement to ticket timeline
  await pool.query(
    `INSERT INTO ticket_replies (id, ticket_id, user_id, message, visibility, created_at)
     VALUES (:replyId, :ticketId, :userId, :message, 'public', NOW())`,
    {
      replyId: uuidv4(),
      ticketId: ticket.id,
      userId: user.id,
      message: `🏛️ **Official Executive Decision Announced by Administration**\n\n${messageText}\n\n*Tenant may now review the official decision and confirm issue resolution.*`,
    }
  );

  // 2. Transition ticket to waiting_tenant for tenant confirmation
  await pool.query(
    `UPDATE tickets
     SET status = 'waiting_tenant',
         resolved_at = COALESCE(resolved_at, NOW()),
         tenant_confirmation_status = 'pending',
         operational_escalation_status = 'resolved',
         updated_at = NOW()
     WHERE id = :id`,
    { id: ticket.id }
  );

  // 3. Update escalation record
  await operationalRepo.update(escalationId, {
    status: 'resolved',
  });

  // 4. Log status history
  await ticketRepo.logStatusHistory({
    id: uuidv4(),
    ticketId: ticket.id,
    fromStatus: ticket.status,
    toStatus: 'waiting_tenant',
    changedBy: user.id,
    notes: `Executive decision officially announced to tenant by ${user.first_name || 'Admin'}. Ticket routed to tenant for confirmation.`,
    role: user.role,
  }).catch(() => {});

  // 5. Audit log
  await auditService.logAction(
    user.id,
    'announce_executive_decision',
    'ticket',
    ticket.id,
    meta?.ip,
    { escalationId, announcementMessage: messageText },
    { role: user.role, browser: meta?.browser }
  ).catch(() => {});

  // 6. Notify Tenant and Team via in-app & email
  const updatedTicket = await ticketRepo.findById(ticket.id);
  await notificationService.notifyExecutiveDecisionAnnounced(updatedTicket, user, messageText).catch(() => {});

  broadcastTicketEvent(ticket.id, 'ticket:updated', {
    ticketId: ticket.id,
    status: 'waiting_tenant',
    operationalEscalationStatus: 'resolved',
  });

  return { ticket: updatedTicket, message: messageText };
};

export const getOperationalEscalations = async (user, ticketId) => {
  const ticket = await ticketRepo.findById(ticketId);
  if (!ticket) throw Object.assign(new Error('Ticket not found'), { statusCode: 404 });
  if (!(await canAccessTicket(user, ticket))) {
    throw Object.assign(new Error('Access denied'), { statusCode: 403 });
  }

  return operationalRepo.findByTicketId(ticket.id);
};
