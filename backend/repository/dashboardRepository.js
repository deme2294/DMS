import pool from '../config/db.js';
import { resolveUserId } from './userRepository.js';

export const getAdminDashboard = async () => {
  const [users] = await pool.query(`
    SELECT COUNT(*) AS total_users,
           SUM(CASE WHEN status = 'active' THEN 1 ELSE 0 END) AS active_users,
           SUM(CASE WHEN status = 'inactive' THEN 1 ELSE 0 END) AS inactive_users
    FROM users
  `);
  const [departments] = await pool.query(`
    SELECT COUNT(*) AS total_departments,
           SUM(CASE WHEN status = 'active' THEN 1 ELSE 0 END) AS active_departments
    FROM departments
  `);
  const [tenants] = await pool.query(`
    SELECT COUNT(*) AS total_tenants,
           SUM(CASE WHEN status = 'active' THEN 1 ELSE 0 END) AS active_tenants,
           SUM(CASE WHEN status = 'inactive' THEN 1 ELSE 0 END) AS inactive_tenants
    FROM tenants
  `);
  const [tickets] = await pool.query(`
    SELECT COUNT(*) AS total_tickets,
           SUM(CASE WHEN status = 'resolved' THEN 1 ELSE 0 END) AS resolved_tickets,
           SUM(CASE WHEN status = 'in_progress' THEN 1 ELSE 0 END) AS in_progress_tickets,
           SUM(CASE WHEN status IN ('open','assigned','pending') THEN 1 ELSE 0 END) AS pending_tickets
    FROM tickets
  `);
  const [feedback] = await pool.query(`
    SELECT COUNT(*) AS total_feedback,
           SUM(CASE WHEN status = 'pending' THEN 1 ELSE 0 END) AS pending_feedback,
           SUM(CASE WHEN status = 'read' THEN 1 ELSE 0 END) AS read_feedback,
           SUM(CASE WHEN status = 'resolved' THEN 1 ELSE 0 END) AS resolved_feedback
    FROM feedback
  `);
  const [recent] = await pool.query(`
    SELECT t.id, t.reference_number, t.title, t.priority, t.status,
           t.created_at, t.updated_at,
           tn.organization_name AS tenant_name,
           CONCAT(u.first_name, ' ', u.last_name) AS assigned_to_name,
           CONCAT(c.first_name, ' ', c.last_name) AS created_by_name
    FROM tickets t
    JOIN tenants tn ON tn.id = t.tenant_id
    LEFT JOIN users u ON u.id = t.assigned_to
    LEFT JOIN users c ON c.id = t.created_by
    ORDER BY t.created_at DESC
    LIMIT 10
  `);
  const [monthlyTickets] = await pool.query(`
    SELECT DATE_FORMAT(created_at, '%Y-%m') AS month, COUNT(*) AS count
    FROM tickets
    WHERE created_at >= DATE_SUB(NOW(), INTERVAL 6 MONTH)
    GROUP BY month
    ORDER BY month
  `);
  const [statusBreakdown] = await pool.query(`
    SELECT status, COUNT(*) AS count
    FROM tickets
    GROUP BY status
  `);
  const [priorityBreakdown] = await pool.query(`
    SELECT priority, COUNT(*) AS count
    FROM tickets
    GROUP BY priority
  `);
  const [topCustomers] = await pool.query(`
    SELECT tn.id, tn.organization_name AS name, COUNT(t.id) AS ticket_count
    FROM tenants tn
    JOIN tickets t ON t.tenant_id = tn.id
    GROUP BY tn.id, tn.organization_name
    ORDER BY ticket_count DESC
    LIMIT 5
  `);
  const [recentActivity] = await pool.query(`
    SELECT tsh.id, tsh.from_status, tsh.to_status, tsh.notes, tsh.created_at,
           t.id AS ticket_id, t.reference_number, t.title AS ticket_title,
           CONCAT(u.first_name, ' ', u.last_name) AS actor_name
    FROM ticket_status_history tsh
    JOIN tickets t ON t.id = tsh.ticket_id
    LEFT JOIN users u ON u.id = tsh.changed_by
    ORDER BY tsh.created_at DESC
    LIMIT 8
  `);
  const [todayRows] = await pool.query(`
    SELECT 
      SUM(CASE WHEN status IN ('open', 'assigned') THEN 1 ELSE 0 END) AS open_tickets,
      SUM(CASE WHEN DATE(created_at) = CURDATE() AND status IN ('open', 'assigned') THEN 1 ELSE 0 END) AS open_today,
      SUM(CASE WHEN status = 'in_progress' THEN 1 ELSE 0 END) AS in_progress_tickets,
      SUM(CASE WHEN DATE(updated_at) = CURDATE() AND status = 'in_progress' THEN 1 ELSE 0 END) AS in_progress_today,
      SUM(CASE WHEN status = 'pending' THEN 1 ELSE 0 END) AS pending_tickets,
      SUM(CASE WHEN status = 'pending' AND priority = 'high' THEN 1 ELSE 0 END) AS pending_high_priority,
      SUM(CASE WHEN status IN ('resolved', 'closed') AND (DATE(resolved_at) = CURDATE() OR DATE(updated_at) = CURDATE()) THEN 1 ELSE 0 END) AS resolved_today,
      SUM(CASE WHEN status IN ('resolved', 'closed') THEN 1 ELSE 0 END) AS resolved_total
    FROM tickets
  `);

  return {
    users: users[0],
    departments: departments[0],
    tenants: tenants[0],
    tickets: tickets[0],
    feedback: feedback[0],
    recentTickets: recent,
    monthlyTickets,
    statusBreakdown,
    priorityBreakdown,
    topCustomers,
    recentActivity,
    todayStats: todayRows[0] || {},
  };
};

// â”€â”€ Helper: fetch department IDs for a manager â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
export const getManagerDepartmentIds = async (userId) => {
  const actualUserId = (await resolveUserId(userId)) || userId;
  const [rows] = await pool.query(
    `SELECT DISTINCT d.id AS department_id
     FROM departments d
     LEFT JOIN user_departments ud ON ud.department_id = d.id AND ud.user_id = :userId
     WHERE d.head_user_id = :userId OR ud.user_id = :userId`,
    { userId: actualUserId }
  );
  return rows.map((r) => r.department_id);
};

// â”€â”€ Helper: fetch department IDs for a staff user â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
export const getStaffDepartmentIds = async (userId) => {
  const [rows] = await pool.query(
    `SELECT department_id FROM user_departments WHERE user_id = :userId`,
    { userId }
  );
  return rows.map((r) => r.department_id);
};

// â”€â”€ Helper: Build dynamic SQL WHERE filter based on user role, department & assignment â”€â”€
export const buildUserTicketScope = async (user, tableAlias = 't', paramPrefix = 'scope') => {
  if (!user || user.role === 'admin') {
    return { whereClause: '', params: {} };
  }

  if (user.role === 'ceo') {
    return {
      whereClause: `AND (
        ${tableAlias}.status NOT IN ('resolved', 'closed', 'completed', 'cancelled')
        AND ${tableAlias}.status NOT LIKE '%.cancelled'
        AND ${tableAlias}.status NOT LIKE '%.closed'
        AND ${tableAlias}.status NOT LIKE '%.completed'
        AND ${tableAlias}.status NOT LIKE '%.resolved'
        AND ${tableAlias}.merged_into IS NULL
        AND ${tableAlias}.operational_escalation_status IN ('pending_ceo', 'executive_decided')
        AND EXISTS (
          SELECT 1 FROM ticket_operational_escalations toe
          WHERE toe.ticket_id = ${tableAlias}.id
            AND toe.destination = 'ceo'
            AND toe.status IN ('pending_ceo', 'executive_decided')
            AND (toe.admin_decision = 'escalate_to_ceo' OR toe.admin_id IS NOT NULL)
        )
      )`,
      params: {},
    };
  }

  if (user.role === 'tenant') {
    return {
      whereClause: `AND ${tableAlias}.tenant_id = :${paramPrefix}TenantId`,
      params: { [`${paramPrefix}TenantId`]: user.tenant_id },
    };
  }

  if (user.role === 'staff') {
    // Staff: tickets assigned to staff, or within staff's department if unassigned
    const deptIds = await getStaffDepartmentIds(user.id);
    if (deptIds.length > 0) {
      const placeholders = deptIds.map((_, i) => `:${paramPrefix}StaffDept${i}`).join(',');
      const params = { [`${paramPrefix}StaffUserId`]: user.id };
      deptIds.forEach((id, i) => { params[`${paramPrefix}StaffDept${i}`] = id; });
      return {
        whereClause: `AND (${tableAlias}.assigned_to = :${paramPrefix}StaffUserId OR (${tableAlias}.department_id IN (${placeholders}) AND ${tableAlias}.assigned_to IS NULL))`,
        params,
      };
    }
    return {
      whereClause: `AND ${tableAlias}.assigned_to = :${paramPrefix}StaffUserId`,
      params: { [`${paramPrefix}StaffUserId`]: user.id },
    };
  }

  if (user.role === 'manager') {
    // Manager: tickets belonging to manager's departments or directly assigned to manager
    const deptIds = await getManagerDepartmentIds(user.id);
    if (deptIds.length > 0) {
      const placeholders = deptIds.map((_, i) => `:${paramPrefix}MgrDept${i}`).join(',');
      const params = { [`${paramPrefix}MgrUserId`]: user.id };
      deptIds.forEach((id, i) => { params[`${paramPrefix}MgrDept${i}`] = id; });
      return {
        whereClause: `AND (${tableAlias}.department_id IN (${placeholders}) OR ${tableAlias}.assigned_to = :${paramPrefix}MgrUserId)`,
        params,
      };
    }
    return {
      whereClause: `AND ${tableAlias}.assigned_to = :${paramPrefix}MgrUserId`,
      params: { [`${paramPrefix}MgrUserId`]: user.id },
    };
  }

  return { whereClause: 'AND 1=0', params: {} };
};

export const getManagerDashboard = async (userId) => {
  const deptIds = await getManagerDepartmentIds(userId);
  const hasDepts = deptIds.length > 0;

  // Department name and user count
  let departmentName = null;
  let departmentUserCount = 0;
  if (hasDepts) {
    const placeholders = deptIds.map(() => '?').join(',');
    const [deptInfo] = await pool.query(
      `SELECT GROUP_CONCAT(DISTINCT d.name SEPARATOR ', ') AS department_name,
              COUNT(DISTINCT ud.user_id) AS user_count
       FROM departments d
       LEFT JOIN user_departments ud ON ud.department_id = d.id
       WHERE d.id IN (${placeholders})`,
      deptIds
    );
    departmentName = deptInfo[0]?.department_name || null;
    departmentUserCount = Number(deptInfo[0]?.user_count || 0);
  }

  // Scoped where clause strictly for manager's departments and assigned tickets
  let deptScopeWhere = 'WHERE 1=0';
  const queryParams = { userId };
  if (hasDepts) {
    const placeholders = deptIds.map((_, i) => `:deptId${i}`).join(',');
    deptIds.forEach((id, i) => { queryParams[`deptId${i}`] = id; });
    deptScopeWhere = `WHERE (t.department_id IN (${placeholders}) OR t.assigned_to = :userId)`;
  } else {
    deptScopeWhere = `WHERE t.assigned_to = :userId`;
  }

  // Department-wide ticket counts
  const [deptStats] = await pool.query(`
    SELECT
      COUNT(*) AS total_tickets,
      SUM(CASE WHEN t.status IN ('open', 'assigned', 'pending', 'submitted') THEN 1 ELSE 0 END) AS pending,
      SUM(CASE WHEN t.status = 'in_progress' THEN 1 ELSE 0 END) AS in_progress,
      SUM(CASE WHEN t.status IN ('resolved', 'closed', 'completed', 'approved') THEN 1 ELSE 0 END) AS resolved,
      SUM(CASE WHEN t.status = 'waiting_tenant' THEN 1 ELSE 0 END) AS waiting_tenant
    FROM tickets t
    ${deptScopeWhere}
  `, queryParams);

  // Directly assigned to manager count
  const [assignedTickets] = await pool.query(`
    SELECT COUNT(*) AS total_assigned
    FROM tickets
    WHERE assigned_to = :userId
  `, { userId });

  // Staff performance: strictly staff within the manager's department(s)
  let staffPerformance = [];
  if (hasDepts) {
    const placeholders = deptIds.map((_, i) => `:staffDeptId${i}`).join(',');
    const staffParams = {};
    deptIds.forEach((id, i) => { staffParams[`staffDeptId${i}`] = id; });
    const [staffRows] = await pool.query(`
      SELECT u.id, u.first_name, u.last_name, u.username,
             COUNT(t.id) AS total_tickets,
             SUM(CASE WHEN t.status IN ('resolved', 'closed', 'completed') THEN 1 ELSE 0 END) AS resolved,
             SUM(CASE WHEN t.status = 'in_progress' THEN 1 ELSE 0 END) AS in_progress
      FROM users u
      JOIN roles r ON r.id = u.role_id AND r.name = 'staff'
      JOIN user_departments ud ON ud.user_id = u.id
      LEFT JOIN tickets t ON t.assigned_to = u.id
      WHERE ud.department_id IN (${placeholders})
      GROUP BY u.id
      ORDER BY resolved DESC
      LIMIT 10
    `, staffParams);
    staffPerformance = staffRows;
  }

  // Recent tickets: strictly belonging to manager's departments or assigned to manager
  const [recentTickets] = await pool.query(`
    SELECT t.id, t.reference_number, t.title, t.priority, t.status, t.created_at,
           CONCAT(u.first_name, ' ', u.last_name) AS assigned_to_name,
           d.name AS department_name
    FROM tickets t
    LEFT JOIN departments d ON d.id = t.department_id
    LEFT JOIN users u ON u.id = t.assigned_to
    ${deptScopeWhere}
    ORDER BY t.created_at DESC
    LIMIT 10
  `, queryParams);

  const s = deptStats[0] || {};
  return {
    assignedTickets: {
      total_assigned: Number(s.pending || 0),
      in_progress: Number(s.in_progress || 0),
      resolved: Number(s.resolved || 0),
      pending: Number(s.waiting_tenant || 0),
      my_direct_assigned: Number(assignedTickets[0]?.total_assigned || 0),
    },
    departmentTickets: {
      total: Number(s.total_tickets || 0),
    },
    departmentName,
    departmentUserCount,
    staffPerformance,
    recentTickets,
  };
};

export const getStaffDashboard = async (userId) => {
  const [assignedTickets] = await pool.query(`
    SELECT COUNT(*) AS total_assigned,
           SUM(CASE WHEN status IN ('resolved', 'closed', 'completed') THEN 1 ELSE 0 END) AS resolved,
           SUM(CASE WHEN status = 'in_progress' THEN 1 ELSE 0 END) AS in_progress,
           SUM(CASE WHEN status IN ('assigned', 'open', 'pending') THEN 1 ELSE 0 END) AS new_assigned
    FROM tickets
    WHERE assigned_to = :userId
  `, { userId });

  const [todayTickets] = await pool.query(`
    SELECT COUNT(*) AS today_count
    FROM tickets
    WHERE assigned_to = :userId
      AND (DATE(created_at) = CURDATE() OR DATE(resolved_at) = CURDATE())
  `, { userId });

  const [recentTickets] = await pool.query(`
    SELECT t.id, t.reference_number, t.title, t.priority, t.status, t.created_at,
           tn.organization_name AS tenant_name, d.name AS department_name
    FROM tickets t
    LEFT JOIN tenants tn ON tn.id = t.tenant_id
    LEFT JOIN departments d ON d.id = t.department_id
    WHERE t.assigned_to = :userId
    ORDER BY t.created_at DESC
    LIMIT 10
  `, { userId });

  return {
    assignedTickets: assignedTickets[0],
    todayTickets: todayTickets[0],
    recentTickets,
  };
};

const ACTIVE_STATUS_SET = `'open','assigned','in_progress','pending','waiting_tenant','waiting_vendor','escalated','reopened'`;

export const getTicketStatistics = async (user = null) => {
  const scope = await buildUserTicketScope(user, 'tickets', 'stat');
  const scopeWhere = scope.whereClause ? `WHERE 1=1 ${scope.whereClause}` : '';

  const [statusRows] = await pool.query(
    `SELECT status, COUNT(*) AS count FROM tickets ${scopeWhere} GROUP BY status`,
    scope.params
  );
  const byStatus = {};
  statusRows.forEach((r) => { byStatus[r.status] = Number(r.count); });

  const overdueWhere = scope.whereClause
    ? `WHERE due_date IS NOT NULL AND due_date < NOW() AND status IN (${ACTIVE_STATUS_SET}) ${scope.whereClause}`
    : `WHERE due_date IS NOT NULL AND due_date < NOW() AND status IN (${ACTIVE_STATUS_SET})`;
  const [overdue] = await pool.query(
    `SELECT COUNT(*) AS count FROM tickets ${overdueWhere}`,
    scope.params
  );

  const [total] = await pool.query(
    `SELECT COUNT(*) AS count FROM tickets ${scopeWhere}`,
    scope.params
  );

  const avgWhere = scope.whereClause
    ? `WHERE status IN ('closed','resolved','completed','approved') ${scope.whereClause}`
    : `WHERE status IN ('closed','resolved','completed','approved')`;
  const [resolvedAvg] = await pool.query(
    `SELECT AVG(TIMESTAMPDIFF(HOUR, created_at, COALESCE(closed_at, resolved_at, NOW()))) AS avg_hours
     FROM tickets ${avgWhere}`,
    scope.params
  );

  return {
    total: Number(total[0].count || 0),
    open: Number(byStatus.open || 0),
    assigned: Number(byStatus.assigned || 0),
    pending: Number(byStatus.pending || 0),
    inProgress: Number(byStatus.in_progress || 0),
    waitingTenant: Number(byStatus.waiting_tenant || 0),
    waitingVendor: Number(byStatus.waiting_vendor || 0),
    resolved: Number(byStatus.resolved || 0),
    reopened: Number(byStatus.reopened || 0),
    closed: Number(byStatus.closed || 0),
    completed: Number(byStatus.completed || 0),
    escalated: Number(byStatus.escalated || 0),
    cancelled: Number(byStatus.cancelled || 0),
    overdue: Number(overdue[0].count || 0),
    avgResolutionHours: Number(resolvedAvg[0].avg_hours || 0).toFixed(1),
  };
};

export const getTicketCharts = async (user = null) => {
  const scope = await buildUserTicketScope(user, 'tickets', 'chart');
  const scopeWhere = scope.whereClause ? `WHERE 1=1 ${scope.whereClause}` : '';

  const tScope = await buildUserTicketScope(user, 't', 'tchart');
  const tWhere = tScope.whereClause ? `WHERE 1=1 ${tScope.whereClause}` : '';

  const [byCategory] = await pool.query(
    `SELECT tc.name AS category, COUNT(t.id) AS count
     FROM ticket_categories tc
     INNER JOIN tickets t
       ON (t.category = tc.id OR LOWER(TRIM(t.category)) = LOWER(TRIM(tc.name)))
     ${tWhere ? `${tWhere} AND` : 'WHERE'} tc.is_active = 1
       AND tc.status = 'approved'
       AND NOT EXISTS (
         SELECT 1 FROM departments d WHERE LOWER(TRIM(d.name)) = LOWER(TRIM(tc.name))
       )
     GROUP BY tc.id, tc.name
     ORDER BY count DESC`,
    tScope.params
  );

  const [byDepartment] = await pool.query(
    `SELECT d.name AS name, COUNT(t.id) AS count
     FROM departments d
     INNER JOIN tickets t ON t.department_id = d.id
     ${tWhere}
     GROUP BY d.id, d.name ORDER BY count DESC`,
    tScope.params
  );

  const [byPriority] = await pool.query(
    `SELECT priority, COUNT(*) AS count FROM tickets ${scopeWhere} GROUP BY priority`,
    scope.params
  );
  const [byStatus] = await pool.query(
    `SELECT status, COUNT(*) AS count FROM tickets ${scopeWhere} GROUP BY status`,
    scope.params
  );
  const [monthly] = await pool.query(
    `SELECT DATE_FORMAT(created_at, '%Y-%m') AS month, COUNT(*) AS count
     FROM tickets
     WHERE created_at >= DATE_SUB(NOW(), INTERVAL 12 MONTH) ${scope.whereClause}
     GROUP BY month ORDER BY month`,
    scope.params
  );
  const [resolutionByPriority] = await pool.query(
    `SELECT priority, AVG(TIMESTAMPDIFF(HOUR, created_at, COALESCE(closed_at, resolved_at))) AS avg_hours
     FROM tickets
     WHERE status IN ('closed','resolved') AND closed_at IS NOT NULL ${scope.whereClause}
     GROUP BY priority`,
    scope.params
  );

  return {
    byCategory,
    byDepartment,
    byPriority,
    byStatus,
    monthly,
    resolutionByPriority,
  };
};

export const getOverdueTickets = async (user = null, limit = 50) => {
  const scope = await buildUserTicketScope(user, 't', 'ovd');
  const [rows] = await pool.query(
    `SELECT t.id, t.reference_number, t.title, t.priority, t.status, t.category,
            t.due_date, t.created_at, tn.organization_name AS tenant_name,
            d.name AS department_name, CONCAT(u.first_name,' ',u.last_name) AS assigned_to_name
     FROM tickets t
     LEFT JOIN tenants tn ON tn.id = t.tenant_id
     LEFT JOIN departments d ON d.id = t.department_id
     LEFT JOIN users u ON u.id = t.assigned_to
     WHERE t.due_date IS NOT NULL AND t.due_date < NOW() AND t.status IN (${ACTIVE_STATUS_SET})
       ${scope.whereClause}
     ORDER BY t.due_date ASC LIMIT :limit`,
    { ...scope.params, limit: Number(limit) }
  );
  return rows;
};

export const getCeoDashboard = async () => {
  const [users] = await pool.query(`
    SELECT COUNT(*) AS total_users,
           SUM(CASE WHEN u.status = 'active' THEN 1 ELSE 0 END) AS active_users,
           SUM(CASE WHEN u.status = 'inactive' THEN 1 ELSE 0 END) AS inactive_users,
           SUM(CASE WHEN r.name = 'staff' THEN 1 ELSE 0 END) AS total_staff,
           SUM(CASE WHEN r.name = 'manager' THEN 1 ELSE 0 END) AS total_managers,
           SUM(CASE WHEN r.name = 'admin' THEN 1 ELSE 0 END) AS total_admins,
           SUM(CASE WHEN r.name IN ('ceo', 'general_manager') THEN 1 ELSE 0 END) AS total_ceos
    FROM users u
    JOIN roles r ON r.id = u.role_id
  `);
  const [departments] = await pool.query(`
    SELECT COUNT(*) AS total_departments,
           SUM(CASE WHEN status = 'active' THEN 1 ELSE 0 END) AS active_departments
    FROM departments
  `);
  const [tenants] = await pool.query(`
    SELECT COUNT(*) AS total_tenants,
           SUM(CASE WHEN status = 'active' THEN 1 ELSE 0 END) AS active_tenants,
           SUM(CASE WHEN status = 'inactive' THEN 1 ELSE 0 END) AS inactive_tenants
    FROM tenants
  `);
  const [tickets] = await pool.query(`
    SELECT COUNT(*) AS total_tickets,
           SUM(CASE WHEN status IN ('open','assigned','in_progress','pending','waiting_tenant','waiting_vendor','escalated','reopened') THEN 1 ELSE 0 END) AS open_tickets,
           SUM(CASE WHEN status = 'pending' THEN 1 ELSE 0 END) AS pending_tickets,
           SUM(CASE WHEN status = 'in_progress' THEN 1 ELSE 0 END) AS in_progress_tickets,
           SUM(CASE WHEN status = 'resolved' THEN 1 ELSE 0 END) AS resolved_tickets,
           SUM(CASE WHEN status = 'closed' THEN 1 ELSE 0 END) AS closed_tickets
    FROM tickets
  `);
  const [overdue] = await pool.query(`
    SELECT COUNT(*) AS count FROM tickets
    WHERE due_date IS NOT NULL AND due_date < NOW() AND status IN (${ACTIVE_STATUS_SET})
  `);
  const [nearDeadline] = await pool.query(`
    SELECT COUNT(*) AS count FROM tickets
    WHERE due_date IS NOT NULL AND due_date BETWEEN NOW() AND DATE_ADD(NOW(), INTERVAL 2 HOUR)
      AND status IN (${ACTIVE_STATUS_SET})
  `);
  const [withinSla] = await pool.query(`
    SELECT COUNT(*) AS count FROM tickets
    WHERE status IN (${ACTIVE_STATUS_SET})
      AND (due_date IS NULL OR (is_overdue = 0 AND response_sla_breached = 0 AND escalation_sla_breached = 0))
  `);
  const [notices] = await pool.query(`SELECT COUNT(*) AS total_notices FROM notices`);
  const [knowledge] = await pool.query(`SELECT COUNT(*) AS total_articles FROM knowledge_base`);
  const [feedback] = await pool.query(`SELECT COUNT(*) AS total_feedback FROM feedback`);
  const [escalated] = await pool.query(`
    SELECT COUNT(*) AS count FROM tickets t
    WHERE t.status NOT IN ('resolved', 'closed', 'completed', 'cancelled')
      AND t.status NOT LIKE '%.cancelled'
      AND t.status NOT LIKE '%.closed'
      AND t.status NOT LIKE '%.completed'
      AND t.status NOT LIKE '%.resolved'
      AND t.merged_into IS NULL
      AND t.operational_escalation_status = 'pending_ceo'
      AND EXISTS (
        SELECT 1 FROM ticket_operational_escalations toe
        WHERE toe.ticket_id = t.id
          AND toe.destination = 'ceo'
          AND toe.status = 'pending_ceo'
          AND (toe.admin_decision = 'escalate_to_ceo' OR toe.admin_id IS NOT NULL)
      )
  `);

  return {
    users: users[0],
    departments: departments[0],
    tenants: tenants[0],
    tickets: tickets[0],
    overdue: overdue[0],
    nearDeadline: nearDeadline[0],
    withinSla: withinSla[0],
    notices: notices[0],
    knowledge: knowledge[0],
    feedback: feedback[0],
    escalated: escalated[0],
  };
};

export const getCeoDepartmentPerformance = async () => {
  const [rows] = await pool.query(`
    SELECT d.id, d.name AS department_name,
           CONCAT(h.first_name, ' ', h.last_name) AS manager_name,
           COUNT(DISTINCT ud.user_id) AS employee_count,
           COUNT(t.id) AS total_tickets,
           SUM(CASE WHEN t.status IN ('open','assigned','in_progress','pending','waiting_tenant','waiting_vendor','escalated','reopened') THEN 1 ELSE 0 END) AS open_tickets,
           SUM(CASE WHEN t.status = 'resolved' THEN 1 ELSE 0 END) AS resolved_tickets,
           SUM(CASE WHEN t.status = 'pending' THEN 1 ELSE 0 END) AS pending_tickets,
           AVG(TIMESTAMPDIFF(HOUR, t.created_at, COALESCE(t.closed_at, t.resolved_at))) AS avg_resolution_hours
     FROM departments d
     LEFT JOIN users h ON h.id = d.head_user_id
     LEFT JOIN user_departments ud ON ud.department_id = d.id
     LEFT JOIN tickets t ON t.department_id = d.id
     GROUP BY d.id, d.name, manager_name
     ORDER BY resolved_tickets DESC
  `);
  const max = rows.reduce((m, r) => Math.max(m, Number(r.resolved_tickets || 0)), 0);
  const withRank = rows.map((r, i) => ({
    ...r,
    rank: i + 1,
    performance: max > 0 ? Math.round((Number(r.resolved_tickets || 0) / max) * 100) : 0,
  }));
  return withRank;
};

export const getCeoStaffPerformance = async () => {
  const [rows] = await pool.query(`
    SELECT u.id, u.first_name, u.last_name, u.username,
           d.name AS department_name,
           COUNT(t.id) AS assigned_tickets,
           SUM(CASE WHEN t.status IN ('closed','resolved') THEN 1 ELSE 0 END) AS completed_tickets,
           SUM(CASE WHEN t.status = 'pending' THEN 1 ELSE 0 END) AS pending_tickets,
           AVG(TIMESTAMPDIFF(HOUR, t.created_at, COALESCE(t.closed_at, t.resolved_at))) AS avg_resolution_hours
     FROM users u
     JOIN roles r ON r.id = u.role_id AND r.name = 'staff'
     LEFT JOIN user_departments ud ON ud.user_id = u.id
     LEFT JOIN departments d ON d.id = ud.department_id
     LEFT JOIN tickets t ON t.assigned_to = u.id
     GROUP BY u.id, u.first_name, u.last_name, u.username, d.name
     ORDER BY completed_tickets DESC
     LIMIT 20
  `);
  return rows;
};

export const getCeoTenantStats = async () => {
  const [rows] = await pool.query(`
    SELECT t.id, t.organization_name, t.status,
           COUNT(tk.id) AS tickets_submitted,
           SUM(CASE WHEN tk.status = 'closed' THEN 1 ELSE 0 END) AS tickets_closed,
           AVG(TIMESTAMPDIFF(HOUR, tk.created_at, COALESCE(tk.closed_at, tk.resolved_at))) AS avg_resolution_hours
    FROM tenants t
    LEFT JOIN tickets tk ON tk.tenant_id = t.id
    GROUP BY t.id, t.organization_name, t.status
    ORDER BY tickets_submitted DESC
    LIMIT 20
  `);
  return rows;
};

export const getCeoSystemStats = async () => {
  const [daily] = await pool.query(`
    SELECT COUNT(*) AS count FROM tickets WHERE DATE(created_at) = CURDATE()`);
  const [weekly] = await pool.query(`
    SELECT COUNT(*) AS count FROM tickets WHERE created_at >= DATE_SUB(NOW(), INTERVAL 7 DAY)`);
  const [monthly] = await pool.query(`
    SELECT COUNT(*) AS count FROM tickets WHERE created_at >= DATE_SUB(NOW(), INTERVAL 1 MONTH)`);
  const [yearly] = await pool.query(`
    SELECT COUNT(*) AS count FROM tickets WHERE created_at >= DATE_SUB(NOW(), INTERVAL 1 YEAR)`);
  const [newUsers] = await pool.query(`
    SELECT COUNT(*) AS count FROM users WHERE created_at >= DATE_SUB(NOW(), INTERVAL 1 MONTH)`);
  const [newTenants] = await pool.query(`
    SELECT COUNT(*) AS count FROM tenants WHERE created_at >= DATE_SUB(NOW(), INTERVAL 1 MONTH)`);
  const [resolved] = await pool.query(`
    SELECT COUNT(*) AS count FROM tickets WHERE status IN ('resolved','closed')
      AND created_at >= DATE_SUB(NOW(), INTERVAL 1 MONTH)`);
  return {
    daily: daily[0]?.count || 0,
    weekly: weekly[0]?.count || 0,
    monthly: monthly[0]?.count || 0,
    yearly: yearly[0]?.count || 0,
    newUsers: newUsers[0]?.count || 0,
    newTenants: newTenants[0]?.count || 0,
    resolvedThisMonth: resolved[0]?.count || 0,
  };
};

export const getTenantDashboard = async (tenantId) => {
   const [myTickets] = await pool.query(`
      SELECT COUNT(*) AS total_tickets,
             SUM(CASE WHEN status = 'resolved' THEN 1 ELSE 0 END) AS resolved_tickets,
             SUM(CASE WHEN status = 'closed' THEN 1 ELSE 0 END) AS closed_tickets,
             SUM(CASE WHEN status IN ('open','assigned','in_progress','pending','waiting_tenant','waiting_vendor','escalated','reopened') THEN 1 ELSE 0 END) AS open_tickets
      FROM tickets
      WHERE tenant_id = :tenantId
    `, { tenantId });
   const [slaStats] = await pool.query(`
      SELECT
        SUM(CASE WHEN status IN ('open','assigned','in_progress','pending','waiting_tenant','waiting_vendor','escalated','reopened')
                 AND due_date IS NOT NULL AND due_date < NOW() THEN 1 ELSE 0 END) AS overdue,
        SUM(CASE WHEN status IN ('open','assigned','in_progress','pending','waiting_tenant','waiting_vendor','escalated','reopened')
                 AND due_date IS NOT NULL AND due_date BETWEEN NOW() AND DATE_ADD(NOW(), INTERVAL 2 HOUR) THEN 1 ELSE 0 END) AS nearDeadline
      FROM tickets
      WHERE tenant_id = :tenantId
    `, { tenantId });
  const [recentTickets] = await pool.query(`
    SELECT t.id, t.reference_number, t.track_number, t.title, t.priority, t.status, t.created_at
    FROM tickets t
    WHERE t.tenant_id = :tenantId
    ORDER BY t.created_at DESC
    LIMIT 10
  `, { tenantId });
  const [pendingFeedback] = await pool.query(`
    SELECT COUNT(*) AS count
    FROM feedback
    WHERE tenant_id = :tenantId AND status = 'pending'
  `, { tenantId });
  const [activeNotices] = await pool.query(`
    SELECT COUNT(*) AS count
    FROM notices
    WHERE status = 'published'
      AND (expires_at IS NULL OR expires_at > NOW())
      AND (target_audience = 'tenant' OR target_audience = 'all')
  `);
  const [availableOffices] = await pool.query(
    `SELECT id, employee_name, building, office_number, floor, address, description, email, phone_extension, attachment, attachment_name, notes, created_at, updated_at
     FROM office_locations
     ORDER BY created_at DESC
     LIMIT 20`
  );
  const [myBookings] = await pool.query(
    `SELECT ob.id, ob.office_location_id, ob.purpose, ob.start_date, ob.end_date, ob.status, ob.notes,
            ol.employee_name, ol.building, ol.office_number, ol.floor, ol.address, ol.attachment, ol.attachment_name
     FROM office_bookings ob
     JOIN office_locations ol ON ol.id = ob.office_location_id
     WHERE ob.tenant_id = :tenantId
     ORDER BY ob.created_at DESC
     LIMIT 10`,
    { tenantId }
  );

  return {
    myTickets: myTickets[0],
    recentTickets,
    pendingFeedback: pendingFeedback[0],
    activeNotices: activeNotices[0],
    slaStats: slaStats[0] || { overdue: 0, nearDeadline: 0 },
    availableOffices,
    myBookings,
  };
};

export const getAdminSlaDashboard = async () => {
  const activeStatuses = `'open','assigned','in_progress','pending','waiting_tenant','waiting_vendor','escalated','reopened'`;
  const resolvedStatuses = `'closed','resolved'`;

  const [withinSla] = await pool.query(`
    SELECT COUNT(*) AS count FROM tickets
    WHERE status IN (${activeStatuses}) AND is_overdue = 0 AND response_sla_breached = 0 AND escalation_sla_breached = 0
  `);
  const [approaching] = await pool.query(`
    SELECT COUNT(*) AS count FROM tickets
    WHERE status IN (${activeStatuses})
      AND due_date BETWEEN NOW() AND DATE_ADD(NOW(), INTERVAL 2 HOUR)
  `);
  const [overdue] = await pool.query(`
    SELECT COUNT(*) AS count FROM tickets
    WHERE status IN (${activeStatuses}) AND is_overdue = 1
  `);
  const [completedWithinSla] = await pool.query(`
    SELECT COUNT(*) AS count FROM tickets
    WHERE status IN (${resolvedStatuses}) AND is_overdue = 0 AND response_sla_breached = 0
  `);
  const [completedAfterSla] = await pool.query(`
    SELECT COUNT(*) AS count FROM tickets
    WHERE status IN (${resolvedStatuses}) AND (is_overdue = 1 OR response_sla_breached = 1)
  `);
  const [avgResolution] = await pool.query(`
    SELECT AVG(TIMESTAMPDIFF(HOUR, created_at, COALESCE(closed_at, resolved_at, NOW()))) AS avg_hours
    FROM tickets WHERE status IN (${resolvedStatuses})
  `);
  const countWithin = Number(withinSla[0]?.count || 0);
  const countCompletedWithin = Number(completedWithinSla[0]?.count || 0);
  const countCompletedAfter = Number(completedAfterSla[0]?.count || 0);
  const countOverdue = Number(overdue[0]?.count || 0);

  const totalTicketsWithSla = countWithin + countCompletedWithin + countCompletedAfter + countOverdue;
  const compliantTickets = countWithin + countCompletedWithin;
  const slaCompliance = totalTicketsWithSla > 0
    ? Number(((compliantTickets / totalTicketsWithSla) * 100).toFixed(1))
    : 0;

  const [recentBreaches] = await pool.query(`
    SELECT t.id, t.reference_number, t.title, t.priority, t.status, t.category,
           t.due_date, t.response_due_date, t.escalation_due_date,
           t.created_at, tn.organization_name AS tenant_name,
           d.name AS department_name, CONCAT(u.first_name,' ',u.last_name) AS assigned_to_name
    FROM tickets t
    LEFT JOIN tenants tn ON tn.id = t.tenant_id
    LEFT JOIN departments d ON d.id = t.department_id
    LEFT JOIN users u ON u.id = t.assigned_to
     WHERE (t.is_overdue = 1 OR t.response_sla_breached = 1 OR t.escalation_sla_breached = 1)
       AND t.status NOT IN ('closed','resolved','rejected','cancelled')
    ORDER BY t.updated_at DESC LIMIT 20
  `);

  return {
    withinSla: withinSla[0]?.count || 0,
    approaching: approaching[0]?.count || 0,
    overdue: overdue[0]?.count || 0,
    completedWithinSla: completedWithinSla[0]?.count || 0,
    completedAfterSla: completedAfterSla[0]?.count || 0,
    avgResolutionHours: avgResolution[0]?.avg_hours || 0,
    slaCompliance,
    recentBreaches,
  };
};

export const getManagerSlaDashboard = async (userId) => {
  const [deptPerf] = await pool.query(`
    SELECT AVG(TIMESTAMPDIFF(HOUR, t.created_at, COALESCE(t.closed_at, t.resolved_at, NOW()))) AS avg_hours,
           COUNT(*) AS total,
           SUM(CASE 
             WHEN (
               ((t.status IN ('closed','resolved') OR t.resolved_at IS NOT NULL) AND t.is_overdue = 0 AND COALESCE(t.response_sla_breached, 0) = 0)
               OR
               (t.status NOT IN ('closed','resolved','rejected','cancelled') AND t.resolved_at IS NULL AND t.is_overdue = 0 AND (t.due_date IS NULL OR t.due_date >= NOW()) AND COALESCE(t.response_sla_breached, 0) = 0)
             ) THEN 1 ELSE 0 END) AS within_sla
    FROM tickets t
    JOIN user_departments ud ON ud.department_id = t.department_id
    WHERE ud.user_id = :userId AND t.status NOT IN ('rejected','cancelled')
  `, { userId });

  const [teamPerf] = await pool.query(`
    SELECT u.id, u.first_name, u.last_name, u.username,
           COUNT(t.id) AS total_tickets,
           SUM(CASE WHEN t.status IN ('closed','resolved') AND t.is_overdue = 0 THEN 1 ELSE 0 END) AS within_sla,
           SUM(CASE WHEN t.is_overdue = 1 OR t.response_sla_breached = 1 THEN 1 ELSE 0 END) AS breached
     FROM users u
     JOIN roles r ON r.id = u.role_id AND r.name = 'staff'
     JOIN user_departments ud ON ud.user_id = u.id
     LEFT JOIN tickets t ON t.assigned_to = u.id AND t.status NOT IN ('closed','resolved','rejected','cancelled')
     JOIN user_departments mgr_ud ON mgr_ud.department_id = ud.department_id AND mgr_ud.user_id = :userId
     GROUP BY u.id
     ORDER BY within_sla DESC
     LIMIT 20
  `, { userId });

  const [overdue] = await pool.query(`
    SELECT COUNT(*) AS count FROM tickets t
    JOIN user_departments ud ON ud.department_id = t.department_id
    WHERE ud.user_id = :userId AND t.status NOT IN ('closed','resolved','rejected','cancelled')
      AND (t.is_overdue = 1 OR t.response_sla_breached = 1)
  `, { userId });

  const [nearDeadline] = await pool.query(`
    SELECT COUNT(*) AS count FROM tickets t
    JOIN user_departments ud ON ud.department_id = t.department_id
    WHERE ud.user_id = :userId AND t.status NOT IN ('closed','resolved','rejected','cancelled')
      AND t.due_date BETWEEN NOW() AND DATE_ADD(NOW(), INTERVAL 2 HOUR)
  `, { userId });

  return {
    departmentSlaPerformance: deptPerf[0] || {},
    teamSlaPerformance: teamPerf,
    overdueTickets: overdue[0]?.count || 0,
    ticketsNearDeadline: nearDeadline[0]?.count || 0,
  };
};

export const getStaffSlaDashboard = async (userId) => {
  const [assigned] = await pool.query(`
    SELECT COUNT(*) AS count FROM tickets
    WHERE assigned_to = :userId AND status NOT IN ('closed','resolved','rejected','cancelled')
  `, { userId });

  const [overdue] = await pool.query(`
    SELECT COUNT(*) AS count FROM tickets
    WHERE assigned_to = :userId AND status NOT IN ('closed','resolved','rejected','cancelled')
      AND (is_overdue = 1 OR response_sla_breached = 1)
  `, { userId });

  const [upcoming] = await pool.query(`
    SELECT COUNT(*) AS count FROM tickets
    WHERE assigned_to = :userId AND status NOT IN ('closed','resolved','rejected','cancelled')
      AND (response_due_date BETWEEN NOW() AND DATE_ADD(NOW(), INTERVAL 1 HOUR)
           OR due_date BETWEEN NOW() AND DATE_ADD(NOW(), INTERVAL 1 HOUR))
  `, { userId });

  const [assignedList] = await pool.query(`
    SELECT t.id, t.reference_number, t.title, t.status, t.priority, t.category,
           t.created_at, t.due_date, t.response_due_date, t.escalation_due_date,
           t.is_overdue, t.response_sla_breached, t.escalation_sla_breached,
           TIMESTAMPDIFF(MINUTE, NOW(), t.due_date) AS resolution_remaining_minutes,
           TIMESTAMPDIFF(MINUTE, NOW(), t.response_due_date) AS response_remaining_minutes,
           TIMESTAMPDIFF(MINUTE, NOW(), t.escalation_due_date) AS escalation_remaining_minutes
     FROM tickets t
     WHERE t.assigned_to = :userId AND t.status NOT IN ('closed','resolved','rejected','cancelled')
     ORDER BY t.due_date ASC
  `, { userId });

  const assignedTicketsList = assignedList.map((t) => {
    let remainingTime = null;
    let slaStatus = 'on_track';
    const now = new Date();
    if (t.response_sla_breached) {
      slaStatus = 'response_breached';
    } else if (t.escalation_sla_breached) {
      slaStatus = 'escalation_breached';
    } else if (t.is_overdue) {
      slaStatus = 'overdue';
    } else if (t.due_date) {
      const due = new Date(t.due_date);
      const diffMs = due.getTime() - now.getTime();
      const diffHrs = diffMs / (1000 * 60 * 60);
      if (diffHrs < 0) {
        slaStatus = 'overdue';
      } else if (diffHrs <= 1) {
        slaStatus = 'approaching';
        remainingTime = formatRemainingTime(diffMs);
      } else {
        remainingTime = formatRemainingTime(diffMs);
      }
    }
    return { ...t, remaining_time: remainingTime, sla_status: slaStatus };
  });

  return {
    assignedTickets: assigned[0]?.count || 0,
    overdueTickets: overdue[0]?.count || 0,
    upcomingDeadlines: upcoming[0]?.count || 0,
    assignedTicketsList,
  };
};

export const getAdminAnalytics = async ({ timeframe = '6m', departmentId = null, user = null } = {}) => {
  let dateFilter = '';
  const queryParams = {};

  if (timeframe === '7d') {
    dateFilter = 'AND t.created_at >= DATE_SUB(NOW(), INTERVAL 7 DAY)';
  } else if (timeframe === '30d') {
    dateFilter = 'AND t.created_at >= DATE_SUB(NOW(), INTERVAL 30 DAY)';
  } else if (timeframe === '90d') {
    dateFilter = 'AND t.created_at >= DATE_SUB(NOW(), INTERVAL 90 DAY)';
  } else if (timeframe === '6m') {
    dateFilter = 'AND t.created_at >= DATE_SUB(NOW(), INTERVAL 6 MONTH)';
  } else if (timeframe === '12m') {
    dateFilter = 'AND t.created_at >= DATE_SUB(NOW(), INTERVAL 12 MONTH)';
  }

  let deptFilter = '';
  let deptAnalyticsDeptConstraint = '';

  if (user) {
    if (user.role === 'manager') {
      const mgrDeptIds = await getManagerDepartmentIds(user.id);
      if (mgrDeptIds.length > 0) {
        if (departmentId && departmentId !== 'all') {
          if (mgrDeptIds.includes(departmentId)) {
            deptFilter = 'AND t.department_id = :mgrSpecificDeptId';
            queryParams.mgrSpecificDeptId = departmentId;
            deptAnalyticsDeptConstraint = 'WHERE d.id = :mgrSpecificDeptId';
          } else {
            // Manager trying to access a department they don't belong to: restrict to their own departments
            const placeholders = mgrDeptIds.map((_, i) => `:mgrDeptId${i}`).join(',');
            mgrDeptIds.forEach((id, i) => { queryParams[`mgrDeptId${i}`] = id; });
            deptFilter = `AND (t.department_id IN (${placeholders}) OR t.assigned_to = :mgrUserId)`;
            queryParams.mgrUserId = user.id;
            const tblPlaceholders = mgrDeptIds.map((_, i) => `:tableDeptId${i}`).join(',');
            mgrDeptIds.forEach((id, i) => { queryParams[`tableDeptId${i}`] = id; });
            deptAnalyticsDeptConstraint = `WHERE d.id IN (${tblPlaceholders})`;
          }
        } else {
          // If manager heads/belongs to a single department, strictly lock analytics to that department!
          if (mgrDeptIds.length === 1) {
            deptFilter = 'AND t.department_id = :mgrSingleDeptId';
            queryParams.mgrSingleDeptId = mgrDeptIds[0];
            deptAnalyticsDeptConstraint = 'WHERE d.id = :mgrSingleDeptId';
          } else {
            const placeholders = mgrDeptIds.map((_, i) => `:mgrDeptId${i}`).join(',');
            mgrDeptIds.forEach((id, i) => { queryParams[`mgrDeptId${i}`] = id; });
            deptFilter = `AND (t.department_id IN (${placeholders}) OR t.assigned_to = :mgrUserId)`;
            queryParams.mgrUserId = user.id;
            const tblPlaceholders = mgrDeptIds.map((_, i) => `:tableDeptId${i}`).join(',');
            mgrDeptIds.forEach((id, i) => { queryParams[`tableDeptId${i}`] = id; });
            deptAnalyticsDeptConstraint = `WHERE d.id IN (${tblPlaceholders})`;
          }
        }
      } else {
        deptFilter = 'AND t.assigned_to = :mgrUserId';
        queryParams.mgrUserId = user.id;
        deptAnalyticsDeptConstraint = 'WHERE 1=0';
      }
    } else if (user.role === 'staff') {
      const staffDeptIds = await getStaffDepartmentIds(user.id);
      if (staffDeptIds.length > 0) {
        const placeholders = staffDeptIds.map((_, i) => `:staffDeptId${i}`).join(',');
        staffDeptIds.forEach((id, i) => { queryParams[`staffDeptId${i}`] = id; });
        deptFilter = `AND (t.assigned_to = :staffUserId OR t.department_id IN (${placeholders}))`;
        queryParams.staffUserId = user.id;

        const tblPlaceholders = staffDeptIds.map((_, i) => `:tableStaffDeptId${i}`).join(',');
        staffDeptIds.forEach((id, i) => { queryParams[`tableStaffDeptId${i}`] = id; });
        deptAnalyticsDeptConstraint = `WHERE d.id IN (${tblPlaceholders})`;
      } else {
        deptFilter = 'AND t.assigned_to = :staffUserId';
        queryParams.staffUserId = user.id;
        deptAnalyticsDeptConstraint = 'WHERE 1=0';
      }
    } else if (user.role === 'tenant') {
      deptFilter = 'AND t.tenant_id = :tenantId';
      queryParams.tenantId = user.tenant_id;
      deptAnalyticsDeptConstraint = 'WHERE 1=0';
    } else {
      // admin / ceo: standard filtering
      if (departmentId && departmentId !== 'all') {
        deptFilter = 'AND t.department_id = :departmentId';
        queryParams.departmentId = departmentId;
      }
    }
  } else if (departmentId && departmentId !== 'all') {
    deptFilter = 'AND t.department_id = :departmentId';
    queryParams.departmentId = departmentId;
  }

  // 1. Overall KPIs
  const [kpiRows] = await pool.query(`
    SELECT
      COUNT(*) AS total_tickets,
      SUM(CASE WHEN t.status IN ('resolved', 'closed', 'completed') OR t.resolved_at IS NOT NULL THEN 1 ELSE 0 END) AS resolved_tickets,
      SUM(CASE WHEN (t.status IN ('open', 'submitted', 'assigned', 'assigned_department', 'assigned_staff', 'pending', 'under_review', 'pending_approval')) AND t.resolved_at IS NULL THEN 1 ELSE 0 END) AS open_tickets,
      SUM(CASE WHEN (t.status IN ('in_progress', 'reopened', 'escalated', 'waiting_vendor') OR (t.status = 'waiting_tenant' AND t.resolved_at IS NULL)) AND t.resolved_at IS NULL THEN 1 ELSE 0 END) AS in_progress_tickets,
      SUM(CASE WHEN (t.is_overdue = 1 OR (t.due_date IS NOT NULL AND t.due_date < NOW())) AND (t.status NOT IN ('resolved', 'closed', 'completed') AND t.resolved_at IS NULL) THEN 1 ELSE 0 END) AS overdue_tickets,
      AVG(CASE WHEN (t.status IN ('resolved', 'closed', 'completed') OR t.resolved_at IS NOT NULL) AND (t.resolved_at IS NOT NULL OR t.closed_at IS NOT NULL)
               THEN TIMESTAMPDIFF(MINUTE, t.created_at, COALESCE(t.resolved_at, t.closed_at)) / 60.0 ELSE NULL END) AS avg_resolution_hours,
      AVG(CASE WHEN tr.first_reply_at IS NOT NULL
               THEN TIMESTAMPDIFF(MINUTE, t.created_at, tr.first_reply_at) / 60.0 ELSE NULL END) AS avg_first_response_hours,
      SUM(CASE WHEN (t.status IN ('resolved', 'closed', 'completed') OR t.resolved_at IS NOT NULL) AND (t.is_overdue = 0 AND (t.due_date IS NULL OR COALESCE(t.resolved_at, t.closed_at) <= t.due_date)) THEN 1 ELSE 0 END) AS resolved_within_sla,
      COUNT(t.id) AS total_sla_tickets,
      SUM(CASE 
        WHEN (
          ((t.status IN ('resolved', 'closed', 'completed') OR t.resolved_at IS NOT NULL)
           AND (t.is_overdue = 0 AND (t.due_date IS NULL OR COALESCE(t.resolved_at, t.closed_at, t.completed_at) <= t.due_date))
           AND COALESCE(t.response_sla_breached, 0) = 0)
          OR
          (t.status NOT IN ('resolved', 'closed', 'completed') AND t.resolved_at IS NULL
           AND (t.is_overdue = 0 AND (t.due_date IS NULL OR t.due_date >= NOW()))
           AND COALESCE(t.response_sla_breached, 0) = 0)
        ) THEN 1 ELSE 0 END) AS compliant_sla_tickets
    FROM tickets t
    LEFT JOIN (
      SELECT tr.ticket_id, MIN(tr.created_at) AS first_reply_at
      FROM ticket_replies tr
      JOIN tickets tk ON tk.id = tr.ticket_id
      WHERE tr.is_internal = 0 AND tr.user_id != tk.created_by
      GROUP BY tr.ticket_id
    ) tr ON tr.ticket_id = t.id
    WHERE 1=1 ${dateFilter} ${deptFilter}
  `, queryParams);

  // Month-over-month and week-over-week growth query
  const [growthRows] = await pool.query(`
    SELECT
      SUM(CASE WHEN t.created_at >= DATE_SUB(NOW(), INTERVAL 30 DAY) THEN 1 ELSE 0 END) AS current_period_count,
      SUM(CASE WHEN t.created_at >= DATE_SUB(NOW(), INTERVAL 60 DAY) AND t.created_at < DATE_SUB(NOW(), INTERVAL 30 DAY) THEN 1 ELSE 0 END) AS previous_period_count,
      SUM(CASE WHEN t.created_at >= DATE_SUB(NOW(), INTERVAL 7 DAY) THEN 1 ELSE 0 END) AS current_week_count,
      SUM(CASE WHEN t.created_at >= DATE_SUB(NOW(), INTERVAL 14 DAY) AND t.created_at < DATE_SUB(NOW(), INTERVAL 7 DAY) THEN 1 ELSE 0 END) AS previous_week_count
    FROM tickets t
    WHERE 1=1 ${deptFilter}
  `, queryParams);

  // 2. Monthly breakdown
  const monthlyDateConstraint = timeframe === 'all' ? '' : 'WHERE t.created_at >= DATE_SUB(NOW(), INTERVAL 12 MONTH)';
  const monthlyWhere = monthlyDateConstraint
    ? `${monthlyDateConstraint} ${deptFilter}`
    : (deptFilter ? `WHERE 1=1 ${deptFilter}` : '');

  const [monthlyTrends] = await pool.query(`
    SELECT
      DATE_FORMAT(t.created_at, '%Y-%m') AS month_key,
      DATE_FORMAT(t.created_at, '%b %Y') AS month_label,
      COUNT(*) AS total_created,
      SUM(CASE WHEN t.status IN ('resolved', 'closed', 'completed') OR t.resolved_at IS NOT NULL THEN 1 ELSE 0 END) AS total_resolved,
      SUM(CASE WHEN t.status NOT IN ('resolved', 'closed', 'completed') AND t.resolved_at IS NULL THEN 1 ELSE 0 END) AS active_backlog,
      SUM(CASE WHEN (t.is_overdue = 1 OR (t.due_date IS NOT NULL AND t.due_date < NOW())) AND t.status NOT IN ('resolved', 'closed', 'completed') AND t.resolved_at IS NULL THEN 1 ELSE 0 END) AS overdue_count,
      ROUND(AVG(CASE WHEN (t.status IN ('resolved', 'closed', 'completed') OR t.resolved_at IS NOT NULL) AND (t.resolved_at IS NOT NULL OR t.closed_at IS NOT NULL)
                     THEN TIMESTAMPDIFF(MINUTE, t.created_at, COALESCE(t.resolved_at, t.closed_at)) / 60.0 ELSE NULL END), 1) AS avg_resolution_hours
    FROM tickets t
    ${monthlyWhere}
    GROUP BY month_key, month_label
    ORDER BY month_key ASC
  `, queryParams);

  // 3. Weekly breakdown (last 12 weeks)
  const [weeklyTrends] = await pool.query(`
    SELECT
      YEARWEEK(t.created_at, 1) AS week_key,
      DATE_FORMAT(DATE_SUB(t.created_at, INTERVAL WEEKDAY(t.created_at) DAY), '%b %d') AS week_label,
      DATE_FORMAT(DATE_SUB(t.created_at, INTERVAL WEEKDAY(t.created_at) DAY), '%Y-%m-%d') AS week_start_date,
      COUNT(*) AS total_created,
      SUM(CASE WHEN t.status IN ('resolved', 'closed', 'completed') OR t.resolved_at IS NOT NULL THEN 1 ELSE 0 END) AS total_resolved,
      SUM(CASE WHEN (t.status IN ('in_progress', 'reopened', 'escalated', 'waiting_vendor') OR (t.status = 'waiting_tenant' AND t.resolved_at IS NULL)) AND t.resolved_at IS NULL THEN 1 ELSE 0 END) AS in_progress,
      SUM(CASE WHEN (t.is_overdue = 1 OR (t.due_date IS NOT NULL AND t.due_date < NOW())) AND t.status NOT IN ('resolved', 'closed', 'completed') AND t.resolved_at IS NULL THEN 1 ELSE 0 END) AS overdue_count
    FROM tickets t
    WHERE t.created_at >= DATE_SUB(NOW(), INTERVAL 12 WEEK) ${deptFilter}
    GROUP BY week_key, week_label, week_start_date
    ORDER BY week_key ASC
  `, queryParams);

  // 4. Daily breakdown (last 14 days)
  const [dailyTrends] = await pool.query(`
    SELECT
      DATE_FORMAT(t.created_at, '%Y-%m-%d') AS date_key,
      DATE_FORMAT(t.created_at, '%a, %b %d') AS date_label,
      COUNT(*) AS total_created,
      SUM(CASE WHEN t.status IN ('resolved', 'closed', 'completed') OR t.resolved_at IS NOT NULL THEN 1 ELSE 0 END) AS total_resolved
    FROM tickets t
    WHERE t.created_at >= DATE_SUB(NOW(), INTERVAL 14 DAY) ${deptFilter}
    GROUP BY date_key, date_label
    ORDER BY date_key ASC
  `, queryParams);

  const dateFilterC = dateFilter ? dateFilter.replace(/t\./g, 't_c.') : '';

  // 5. Department-based problem resolution analytics (strictly registered departments from departments table)
  const [departmentAnalytics] = await pool.query(`
    SELECT
      d.id AS department_id,
      d.name AS department_name,
      d.code AS department_code,
      COALESCE(CONCAT(u.first_name, ' ', u.last_name), 'Unassigned') AS head_name,
      COALESCE(dept_t.total_routed, 0) AS total_tickets,
      COALESCE(dept_t.total_routed, 0) AS assigned_tickets,
      COALESCE(dept_t.resolved_tickets, 0) AS resolved_tickets,
      COALESCE(dept_t.resolved_tickets, 0) AS assigned_resolved_tickets,
      ROUND(COALESCE(dept_t.resolved_tickets, 0) * 100.0 / NULLIF(COALESCE(dept_t.total_routed, 0), 0), 1) AS resolution_rate,
      ROUND(COALESCE(dept_t.resolved_tickets, 0) * 100.0 / NULLIF(COALESCE(dept_t.total_routed, 0), 0), 1) AS assigned_resolution_rate,
      COALESCE(dept_created.created_count, 0) AS created_by_tickets,
      COALESCE(dept_created.created_resolved, 0) AS created_by_resolved_tickets,
      ROUND(COALESCE(dept_created.created_resolved, 0) * 100.0 / NULLIF(COALESCE(dept_created.created_count, 0), 0), 1) AS created_by_resolution_rate,
      COALESCE(dept_t.open_tickets, 0) AS open_tickets,
      COALESCE(dept_t.in_progress_tickets, 0) AS in_progress_tickets,
      COALESCE(dept_t.early_resolved_tickets, 0) AS early_resolved_tickets,
      COALESCE(dept_t.on_time_resolved_tickets, 0) AS on_time_resolved_tickets,
      COALESCE(dept_t.late_resolved_tickets, 0) AS late_resolved_tickets,
      COALESCE(dept_t.overdue_tickets, 0) AS overdue_tickets,
      COALESCE(dept_t.active_on_track_tickets, 0) AS active_on_track_tickets,
      COALESCE(dept_t.avg_resolution_hours, 0) AS avg_resolution_hours,
      COALESCE(dept_t.sla_compliance_rate, 0) AS sla_compliance_rate
    FROM departments d
    LEFT JOIN users u ON u.id = d.head_user_id
    LEFT JOIN (
      SELECT
        t.department_id,
        COUNT(t.id) AS total_routed,
        SUM(CASE WHEN t.status IN ('resolved', 'closed', 'completed') OR t.resolved_at IS NOT NULL THEN 1 ELSE 0 END) AS resolved_tickets,
        SUM(CASE WHEN (t.status IN ('open', 'submitted', 'assigned', 'assigned_department', 'assigned_staff', 'pending', 'under_review', 'pending_approval')) AND t.resolved_at IS NULL THEN 1 ELSE 0 END) AS open_tickets,
        SUM(CASE WHEN (t.status IN ('in_progress', 'reopened', 'escalated', 'waiting_vendor') OR (t.status = 'waiting_tenant' AND t.resolved_at IS NULL)) AND t.resolved_at IS NULL THEN 1 ELSE 0 END) AS in_progress_tickets,
        SUM(CASE 
          WHEN (t.status IN ('resolved', 'closed', 'completed') OR t.resolved_at IS NOT NULL)
           AND (t.is_overdue = 0 AND (t.due_date IS NULL OR COALESCE(t.resolved_at, t.closed_at, t.completed_at) <= t.due_date))
           AND (
             t.due_date IS NOT NULL 
             AND TIMESTAMPDIFF(MINUTE, t.created_at, COALESCE(t.resolved_at, t.closed_at, t.completed_at)) <= (TIMESTAMPDIFF(MINUTE, t.created_at, t.due_date) * 0.75)
           )
          THEN 1 ELSE 0 END) AS early_resolved_tickets,
        SUM(CASE 
          WHEN (t.status IN ('resolved', 'closed', 'completed') OR t.resolved_at IS NOT NULL)
           AND (t.is_overdue = 0 AND (t.due_date IS NULL OR COALESCE(t.resolved_at, t.closed_at, t.completed_at) <= t.due_date))
           AND (
             t.due_date IS NULL 
             OR TIMESTAMPDIFF(MINUTE, t.created_at, COALESCE(t.resolved_at, t.closed_at, t.completed_at)) > (TIMESTAMPDIFF(MINUTE, t.created_at, t.due_date) * 0.75)
           )
          THEN 1 ELSE 0 END) AS on_time_resolved_tickets,
        SUM(CASE 
          WHEN (t.status IN ('resolved', 'closed', 'completed') OR t.resolved_at IS NOT NULL)
           AND (t.is_overdue = 1 OR (t.due_date IS NOT NULL AND COALESCE(t.resolved_at, t.closed_at, t.completed_at) > t.due_date))
          THEN 1 ELSE 0 END) AS late_resolved_tickets,
        SUM(CASE 
          WHEN (t.is_overdue = 1 OR (t.due_date IS NOT NULL AND t.due_date < NOW()))
           AND t.status NOT IN ('resolved', 'closed', 'completed') AND t.resolved_at IS NULL
          THEN 1 ELSE 0 END) AS overdue_tickets,
        SUM(CASE 
          WHEN t.status NOT IN ('resolved', 'closed', 'completed') AND t.resolved_at IS NULL
           AND (t.is_overdue = 0 AND (t.due_date IS NULL OR t.due_date >= NOW()))
          THEN 1 ELSE 0 END) AS active_on_track_tickets,
        ROUND(AVG(CASE WHEN (t.status IN ('resolved', 'closed', 'completed') OR t.resolved_at IS NOT NULL) AND (t.resolved_at IS NOT NULL OR t.closed_at IS NOT NULL)
                       THEN TIMESTAMPDIFF(MINUTE, t.created_at, COALESCE(t.resolved_at, t.closed_at)) / 60.0 ELSE NULL END), 1) AS avg_resolution_hours,
        ROUND(
          SUM(CASE 
            WHEN (
              -- 1. Resolved within SLA target
              ((t.status IN ('resolved', 'closed', 'completed') OR t.resolved_at IS NOT NULL)
               AND (t.is_overdue = 0 AND (t.due_date IS NULL OR COALESCE(t.resolved_at, t.closed_at, t.completed_at) <= t.due_date))
               AND COALESCE(t.response_sla_breached, 0) = 0)
              OR
              -- 2. Active on-track within SLA target
              (t.status NOT IN ('resolved', 'closed', 'completed') AND t.resolved_at IS NULL
               AND (t.is_overdue = 0 AND (t.due_date IS NULL OR t.due_date >= NOW()))
               AND COALESCE(t.response_sla_breached, 0) = 0)
            ) THEN 1 ELSE 0 END) * 100.0 /
          NULLIF(COUNT(t.id), 0), 1
        ) AS sla_compliance_rate
      FROM tickets t
      WHERE t.department_id IS NOT NULL ${dateFilter}
      GROUP BY t.department_id
    ) dept_t ON dept_t.department_id = d.id
    LEFT JOIN (
      SELECT
        ud_map.department_id,
        COUNT(t_c.id) AS created_count,
        SUM(CASE WHEN t_c.status IN ('resolved', 'closed', 'completed') OR t_c.resolved_at IS NOT NULL THEN 1 ELSE 0 END) AS created_resolved
      FROM tickets t_c
      JOIN (
        SELECT DISTINCT user_id, department_id FROM user_departments
        UNION
        SELECT head_user_id AS user_id, id AS department_id FROM departments WHERE head_user_id IS NOT NULL
      ) ud_map ON ud_map.user_id = t_c.created_by
      WHERE 1=1 ${dateFilterC}
      GROUP BY ud_map.department_id
    ) dept_created ON dept_created.department_id = d.id
    ${deptAnalyticsDeptConstraint}
    ORDER BY total_tickets DESC, d.name ASC
  `, queryParams);

  // 6. Status Breakdown
  const [statusBreakdown] = await pool.query(`
    SELECT
      t.status,
      COUNT(*) AS count,
      SUM(CASE WHEN (t.is_overdue = 1 OR (t.due_date IS NOT NULL AND t.due_date < NOW())) AND t.status NOT IN ('resolved', 'closed', 'completed') AND t.resolved_at IS NULL THEN 1 ELSE 0 END) AS overdue_count,
      ROUND(AVG(CASE WHEN (t.status IN ('resolved', 'closed', 'completed') OR t.resolved_at IS NOT NULL) AND (t.resolved_at IS NOT NULL OR t.closed_at IS NOT NULL)
                     THEN TIMESTAMPDIFF(MINUTE, t.created_at, COALESCE(t.resolved_at, t.closed_at)) / 60.0 ELSE NULL END), 1) AS avg_hours
    FROM tickets t
    WHERE 1=1 ${dateFilter} ${deptFilter}
    GROUP BY t.status
    ORDER BY count DESC
  `, queryParams);

  // 7. Priority Distribution
  const [priorityDistribution] = await pool.query(`
    SELECT
      t.priority,
      COUNT(*) AS count,
      SUM(CASE WHEN t.status IN ('resolved', 'closed', 'completed') OR t.resolved_at IS NOT NULL THEN 1 ELSE 0 END) AS resolved,
      SUM(CASE WHEN (t.is_overdue = 1 OR (t.due_date IS NOT NULL AND t.due_date < NOW())) AND t.status NOT IN ('resolved', 'closed', 'completed') AND t.resolved_at IS NULL THEN 1 ELSE 0 END) AS overdue,
      ROUND(AVG(CASE WHEN (t.status IN ('resolved', 'closed', 'completed') OR t.resolved_at IS NOT NULL) AND (t.resolved_at IS NOT NULL OR t.closed_at IS NOT NULL)
                     THEN TIMESTAMPDIFF(MINUTE, t.created_at, COALESCE(t.resolved_at, t.closed_at)) / 60.0 ELSE NULL END), 1) AS avg_hours
    FROM tickets t
    WHERE 1=1 ${dateFilter} ${deptFilter}
    GROUP BY t.priority
    ORDER BY FIELD(t.priority, 'urgent', 'high', 'medium', 'low')
  `, queryParams);

  // 8. Category Breakdown & Ticket Performance (strictly from active approved ticket_categories matched to created tickets, never departments)
  const [categoryBreakdown] = await pool.query(`
    SELECT
      tc.name AS category_name,
      COUNT(t.id) AS count,
      SUM(CASE WHEN t.status IN ('resolved', 'closed', 'completed') OR t.resolved_at IS NOT NULL THEN 1 ELSE 0 END) AS resolved,
      SUM(CASE WHEN (t.status IN ('open', 'submitted', 'assigned', 'assigned_department', 'assigned_staff', 'pending', 'under_review', 'pending_approval')) AND t.resolved_at IS NULL THEN 1 ELSE 0 END) AS open_tickets,
      SUM(CASE WHEN (t.status IN ('in_progress', 'reopened', 'escalated', 'waiting_vendor') OR (t.status = 'waiting_tenant' AND t.resolved_at IS NULL)) AND t.resolved_at IS NULL THEN 1 ELSE 0 END) AS in_progress_tickets,
      SUM(CASE WHEN (t.is_overdue = 1 OR (t.due_date IS NOT NULL AND t.due_date < NOW())) AND t.status NOT IN ('resolved', 'closed', 'completed') AND t.resolved_at IS NULL THEN 1 ELSE 0 END) AS overdue_tickets,
      ROUND(AVG(CASE WHEN (t.status IN ('resolved', 'closed', 'completed') OR t.resolved_at IS NOT NULL) AND (t.resolved_at IS NOT NULL OR t.closed_at IS NOT NULL)
                     THEN TIMESTAMPDIFF(MINUTE, t.created_at, COALESCE(t.resolved_at, t.closed_at)) / 60.0 ELSE NULL END), 1) AS avg_resolution_hours,
      ROUND(
        SUM(CASE 
          WHEN (
            ((t.status IN ('resolved', 'closed', 'completed') OR t.resolved_at IS NOT NULL)
             AND (t.is_overdue = 0 AND (t.due_date IS NULL OR COALESCE(t.resolved_at, t.closed_at, t.completed_at) <= t.due_date))
             AND COALESCE(t.response_sla_breached, 0) = 0)
            OR
            (t.status NOT IN ('resolved', 'closed', 'completed') AND t.resolved_at IS NULL
             AND (t.is_overdue = 0 AND (t.due_date IS NULL OR t.due_date >= NOW()))
             AND COALESCE(t.response_sla_breached, 0) = 0)
          ) THEN 1 ELSE 0 END) * 100.0 /
        NULLIF(COUNT(t.id), 0), 1
      ) AS sla_compliance_rate,
      ROUND(SUM(CASE WHEN t.status IN ('resolved', 'closed', 'completed') OR t.resolved_at IS NOT NULL THEN 1 ELSE 0 END) * 100.0 / NULLIF(COUNT(t.id), 0), 1) AS resolution_rate
    FROM ticket_categories tc
    INNER JOIN tickets t
      ON (t.category = tc.id OR LOWER(TRIM(t.category)) = LOWER(TRIM(tc.name)))
    WHERE tc.is_active = 1
      AND tc.status = 'approved'
      ${dateFilter} ${deptFilter}
      AND NOT EXISTS (
        SELECT 1 FROM departments d WHERE LOWER(TRIM(d.name)) = LOWER(TRIM(tc.name))
      )
    GROUP BY tc.id, tc.name
    ORDER BY count DESC
    LIMIT 50
  `, queryParams);

  const kpis = kpiRows[0] || {};
  const growth = growthRows[0] || {};

  const total = Number(kpis.total_tickets || 0);
  const resolved = Number(kpis.resolved_tickets || 0);
  const open = Number(kpis.open_tickets || 0);
  const inProgress = Number(kpis.in_progress_tickets || 0);
  const overdue = Number(kpis.overdue_tickets || 0);
  const resolvedWithinSla = Number(kpis.resolved_within_sla || 0);

  const curMonth = Number(growth.current_period_count || 0);
  const prevMonth = Number(growth.previous_period_count || 0);
  const monthGrowthPercent = prevMonth === 0 ? (curMonth > 0 ? 100 : 0) : Number((((curMonth - prevMonth) / prevMonth) * 100).toFixed(1));

  const curWeek = Number(growth.current_week_count || 0);
  const prevWeek = Number(growth.previous_week_count || 0);
  const weekGrowthPercent = prevWeek === 0 ? (curWeek > 0 ? 100 : 0) : Number((((curWeek - prevWeek) / prevWeek) * 100).toFixed(1));

  const resolutionRate = total > 0 ? Number(((resolved / total) * 100).toFixed(1)) : 0;
  const overdueRate = total > 0 ? Number(((overdue / total) * 100).toFixed(1)) : 0;
  const totalSla = Number(kpis.total_sla_tickets || total);
  const compliantSla = Number(kpis.compliant_sla_tickets || 0);
  const slaComplianceRate = totalSla > 0 ? Number(((compliantSla / totalSla) * 100).toFixed(1)) : 0;

  return {
    kpis: {
      totalTickets: total,
      resolvedTickets: resolved,
      openTickets: open,
      inProgressTickets: inProgress,
      overdueTickets: overdue,
      resolutionRate,
      overdueRate,
      slaComplianceRate,
      avgResolutionHours: kpis.avg_resolution_hours ? Number(Number(kpis.avg_resolution_hours).toFixed(1)) : 0,
      avgFirstResponseHours: kpis.avg_first_response_hours ? Number(Number(kpis.avg_first_response_hours).toFixed(1)) : 0,
      monthGrowthPercent,
      weekGrowthPercent,
      currentMonthCount: curMonth,
      previousMonthCount: prevMonth,
      currentWeekCount: curWeek,
      previousWeekCount: prevWeek,
    },
    monthlyTrends: monthlyTrends.map((m) => ({
      monthKey: m.month_key,
      monthLabel: m.month_label,
      totalCreated: Number(m.total_created || 0),
      totalResolved: Number(m.total_resolved || 0),
      activeBacklog: Number(m.active_backlog || 0),
      overdueCount: Number(m.overdue_count || 0),
      avgResolutionHours: Number(m.avg_resolution_hours || 0),
    })),
    weeklyTrends: weeklyTrends.map((w) => ({
      weekKey: w.week_key,
      weekLabel: w.week_label,
      weekStartDate: w.week_start_date,
      totalCreated: Number(w.total_created || 0),
      totalResolved: Number(w.total_resolved || 0),
      inProgress: Number(w.in_progress || 0),
      overdueCount: Number(w.overdue_count || 0),
    })),
    dailyTrends: dailyTrends.map((d) => ({
      dateKey: d.date_key,
      dateLabel: d.date_label,
      totalCreated: Number(d.total_created || 0),
      totalResolved: Number(d.total_resolved || 0),
    })),
    departmentAnalytics: departmentAnalytics.map((dept) => {
      const dTotal = Number(dept.total_tickets || 0);
      const dResolved = Number(dept.resolved_tickets || 0);
      const dOpen = Number(dept.open_tickets || 0);
      const dInProgress = Number(dept.in_progress_tickets || 0);
      const dEarly = Number(dept.early_resolved_tickets || 0);
      const dOnTime = Number(dept.on_time_resolved_tickets || 0);
      const dLate = Number(dept.late_resolved_tickets || 0);
      const dOverdue = Number(dept.overdue_tickets || 0);
      const dOnTrack = Number(dept.active_on_track_tickets || 0);
      const dSlaRate = Number(dept.sla_compliance_rate || 0);
      const dResRate = Number(dept.resolution_rate || 0);

      const earlyRate = dTotal > 0 ? Number(((dEarly / dTotal) * 100).toFixed(1)) : 0;
      const onTimeRate = dTotal > 0 ? Number(((dOnTime / dTotal) * 100).toFixed(1)) : 0;
      const lateRate = dTotal > 0 ? Number(((dLate / dTotal) * 100).toFixed(1)) : 0;

      // Strict 100% Rule: A department CANNOT become 100% unless:
      // 1. All routed tickets are resolved (resolved === total, open + inProgress === 0)
      // 2. Zero overdue tickets in backlog (overdue === 0)
      // 3. Zero late tickets (late === 0)
      // 4. 100% SLA compliance achieved on all routed tickets (slaRate >= 100)
      // 5. Total routed tickets > 0
      const allSlaMet = dTotal > 0 && dSlaRate >= 100 && dLate === 0 && dOverdue === 0;
      const allResolved = dTotal > 0 && dResolved === dTotal && (dOpen + dInProgress) === 0;
      const zeroOverdue = dOverdue === 0;
      const zeroLate = dLate === 0;
      const is100PercentQualified = dTotal > 0 && allSlaMet && allResolved && zeroOverdue && zeroLate;

      const performanceReasons = [];
      if (dTotal === 0) {
        performanceReasons.push('No tickets routed to department in selected period');
      } else {
        if (!allResolved) {
          performanceReasons.push(`${dOpen + dInProgress} pending ticket(s) in active backlog`);
        }
        if (dLate > 0) {
          performanceReasons.push(`${dLate} ticket(s) resolved late (SLA deadline breached)`);
        }
        if (!allSlaMet && dLate === 0) {
          performanceReasons.push(`SLA compliance is ${dSlaRate.toFixed(1)}% (deadline breached)`);
        }
        if (!zeroOverdue) {
          performanceReasons.push(`${dOverdue} ticket(s) currently overdue in backlog`);
        }
        if (is100PercentQualified) {
          performanceReasons.push('100% SLA met: all tickets resolved early or on-time with zero backlog');
        }
      }

      let performanceScore = 0;
      if (dTotal > 0) {
        if (is100PercentQualified) {
          performanceScore = 100.0;
        } else {
          // 1. Resolution Delivery (40%)
          const resScore = (dResolved / dTotal) * 40;

          // 2. SLA Timeliness Delivery (40%)
          // Early = 1.0 (ahead of schedule), On-Time = 0.85 (met deadline), Late = 0.25 (breached SLA), On-Track = 0.50 (in-flight within SLA)
          const timelinessWeight = ((dEarly * 1.0) + (dOnTime * 0.85) + (dLate * 0.25) + (dOnTrack * 0.50)) / dTotal;
          const timelinessScore = timelinessWeight * 40;

          // 3. Overall SLA Compliance (20%)
          const slaScore = (dSlaRate / 100) * 20;

          // 4. Overdue Backlog Penalty
          const overdueRatio = dOverdue / dTotal;
          const overduePenalty = overdueRatio * 35;

          let rawScore = Math.max(0, resScore + timelinessScore + slaScore - overduePenalty);

          // HARD CEILING: If not 100% qualified, score is capped strictly below 100% (max 95.0%)
          rawScore = Math.min(rawScore, 95.0);

          // If any ticket in active backlog is overdue, cap at 75.0% max
          if (dOverdue > 0) {
            rawScore = Math.min(rawScore, Math.max(10, 75.0 - (overdueRatio * 30)));
          }
          // If any ticket was resolved late after SLA, cap at 85.0% max
          if (dLate > 0) {
            rawScore = Math.min(rawScore, Math.max(10, 85.0 - ((dLate / dTotal) * 25)));
          }
          // Cap by SLA compliance if below 80%
          if (dSlaRate < 80) {
            rawScore = Math.min(rawScore, Math.max(10, dSlaRate));
          }
          // Cap by resolution rate if below 50%
          if (dResRate < 50) {
            rawScore = Math.min(rawScore, Math.max(10, dResRate));
          }

          performanceScore = Number(Math.max(0, rawScore).toFixed(1));
        }
      }

      let performanceGrade = 'N/A';
      let performanceTier = 'inactive';
      if (dTotal === 0) {
        performanceGrade = 'N/A';
        performanceTier = 'inactive';
      } else if (is100PercentQualified) {
        performanceGrade = 'A+';
        performanceTier = 'flawless';
      } else if (performanceScore >= 80) {
        performanceGrade = 'A';
        performanceTier = 'top';
      } else if (performanceScore >= 65) {
        performanceGrade = 'B';
        performanceTier = 'good';
      } else if (performanceScore >= 45) {
        performanceGrade = 'C';
        performanceTier = 'moderate';
      } else {
        performanceGrade = 'D';
        performanceTier = 'critical';
      }

      return {
        departmentId: dept.department_id,
        departmentName: dept.department_name,
        departmentCode: dept.department_code,
        headName: dept.head_name || 'Unassigned',
        totalTickets: dTotal,
        openTickets: dOpen,
        inProgressTickets: dInProgress,
        resolvedTickets: dResolved,
        earlyResolvedTickets: dEarly,
        onTimeResolvedTickets: dOnTime,
        lateResolvedTickets: dLate,
        overdueTickets: dOverdue,
        activeOnTrackTickets: dOnTrack,
        earlyResolutionRate: earlyRate,
        onTimeResolutionRate: onTimeRate,
        lateResolutionRate: lateRate,
        avgResolutionHours: Number(dept.avg_resolution_hours || 0),
        slaComplianceRate: dSlaRate,
        resolutionRate: dResRate,
        assignedTickets: Number(dept.assigned_tickets || 0),
        assignedResolvedTickets: Number(dept.assigned_resolved_tickets || 0),
        assignedResolutionRate: Number(dept.assigned_resolution_rate || 0),
        createdByTickets: Number(dept.created_by_tickets || 0),
        createdByResolvedTickets: Number(dept.created_by_resolved_tickets || 0),
        createdByResolutionRate: Number(dept.created_by_resolution_rate || 0),
        performanceScore,
        is100PercentQualified,
        performanceReasons,
        performanceGrade,
        performanceTier,
      };
    }),
    statusBreakdown: statusBreakdown.map((sb) => ({
      status: sb.status,
      count: Number(sb.count || 0),
      overdueCount: Number(sb.overdue_count || 0),
      avgHours: Number(sb.avg_hours || 0),
      percentage: total > 0 ? Number(((Number(sb.count || 0) / total) * 100).toFixed(1)) : 0,
    })),
    priorityDistribution: priorityDistribution.map((p) => ({
      priority: p.priority,
      count: Number(p.count || 0),
      resolved: Number(p.resolved || 0),
      overdue: Number(p.overdue || 0),
      avgHours: Number(p.avg_hours || 0),
      percentage: total > 0 ? Number(((Number(p.count || 0) / total) * 100).toFixed(1)) : 0,
    })),
    categoryBreakdown: categoryBreakdown.map((c) => {
      const cTotal = Number(c.count || 0);
      const cResolved = Number(c.resolved || 0);
      const cOpen = Number(c.open_tickets || 0);
      const cInProgress = Number(c.in_progress_tickets || 0);
      const cOverdue = Number(c.overdue_tickets || 0);
      const cSlaRate = Number(c.sla_compliance_rate || 0);
      const cResRate = Number(c.resolution_rate || 0);
      const is100 = cTotal > 0 && cResolved === cTotal && (cOpen + cInProgress) === 0 && cOverdue === 0 && cSlaRate >= 100;

      let perf = 0;
      if (cTotal > 0) {
        if (is100) {
          perf = 100.0;
        } else {
          const raw = (cResolved / cTotal) * 45 + (cSlaRate / 100) * 35 + Math.max(0, 1 - (cOverdue / cTotal) * 2) * 20;
          perf = Math.min(Number(raw.toFixed(1)), 95.0);
          if (cOverdue > 0) perf = Math.min(perf, 79.0);
        }
      }

      return {
        categoryName: c.category_name,
        count: cTotal,
        resolved: cResolved,
        openTickets: cOpen,
        inProgressTickets: cInProgress,
        overdue: cOverdue,
        avgHours: Number(c.avg_resolution_hours || 0),
        slaComplianceRate: cSlaRate,
        resolutionRate: cResRate,
        performanceScore: perf,
        is100PercentQualified: is100,
      };
    }),
  };
};

const formatRemainingTime = (ms) => {
  if (ms < 0) return 'Overdue';
  const hours = Math.floor(ms / (1000 * 60 * 60));
  const minutes = Math.floor((ms % (1000 * 60 * 60)) / (1000 * 60));
  if (hours >= 24) {
    const days = Math.floor(hours / 24);
    return `${days} Day${days > 1 ? 's' : ''} Remaining`;
  }
  if (hours > 0) {
    return `${hours} Hour${hours > 1 ? 's' : ''} Remaining`;
  }
  return `${minutes} Minute${minutes > 1 ? 's' : ''} Remaining`;
};
