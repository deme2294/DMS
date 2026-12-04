import pool from '../config/db.js';
import { v4 as uuidv4 } from 'uuid';

/**
 * Normalizes a raw database notice row to guarantee both camelCase and snake_case
 * fields (especially createdAt, created_at, publishedAt, published_at) are present.
 */
export const mapNotice = (row) => {
  if (!row) return null;
  const createdAt = row.created_at || row.createdAt || null;
  const updatedAt = row.updated_at || row.updatedAt || null;
  const expiresAt = row.expires_at || row.expiresAt || null;
  const publishedAt = row.published_at || row.publishedAt || (row.status === 'published' ? createdAt : null);
  const targetAudience = row.target_audience || row.targetAudience || 'all';
  const departmentId = row.department_id || row.departmentId || null;
  const departmentName = row.department_name || row.departmentName || null;
  const tenantId = row.tenant_id || row.tenantId || null;
  const tenantName = row.tenant_name || row.tenantName || null;
  const assignedTo = row.assigned_to || row.assignedTo || null;
  const assignedBy = row.assigned_by || row.assignedBy || null;
  const creatorRole = row.creator_role || row.creatorRole || null;
  const createdBy = row.created_by || row.createdBy || null;
  const attachmentName = row.attachment_name || row.attachmentName || null;

  const creatorFirstName = row.creator_first_name || '';
  const creatorLastName = row.creator_last_name || '';
  const createdByName = creatorFirstName
    ? `${creatorFirstName} ${creatorLastName}`.trim()
    : (row.createdByName || 'System Admin');

  return {
    ...row,
    createdAt,
    created_at: createdAt,
    updatedAt,
    updated_at: updatedAt,
    expiresAt,
    expires_at: expiresAt,
    publishedAt,
    published_at: publishedAt,
    targetAudience,
    target_audience: targetAudience,
    departmentId,
    department_id: departmentId,
    departmentName,
    department_name: departmentName,
    tenantId,
    tenant_id: tenantId,
    tenantName,
    tenant_name: tenantName,
    assignedTo,
    assigned_to: assignedTo,
    assignedBy,
    assigned_by: assignedBy,
    creatorRole,
    creator_role: creatorRole,
    createdBy,
    created_by: createdBy,
    createdByName,
    attachmentName,
    attachment_name: attachmentName,
    recipientCounts: row.recipient_total !== undefined ? {
      total: Number(row.recipient_total || 0),
      acknowledged: Number(row.recipient_acknowledged || 0)
    } : (row.recipientCounts || undefined),
  };
};

export const resolveNoticeId = async (idOrShort) => {
  if (!idOrShort) return null;
  const str = String(idOrShort).trim();
  const [rows] = await pool.query(
    `SELECT id FROM notices
     WHERE id = ?
        OR id LIKE CONCAT(?, '%')
        OR legacy_id = ?
        OR legacy_id LIKE CONCAT(?, '%')
     ORDER BY CASE
       WHEN id = ? THEN 1
       WHEN legacy_id = ? THEN 2
       ELSE 3
     END
     LIMIT 1`,
    [str, str, str, str, str, str]
  );
  return rows[0]?.id || idOrShort;
};

export const findById = async (id) => {
  const actualId = await resolveNoticeId(id);
  const [rows] = await pool.query(
    `SELECT notices.*,
            d.name AS department_name,
            t.organization_name AS tenant_name,
            u.first_name AS creator_first_name,
            u.last_name AS creator_last_name,
            u.username AS creator_username,
            assigned_user.first_name AS assigned_first_name,
            assigned_user.last_name AS assigned_last_name
     FROM notices
     LEFT JOIN departments d ON d.id = notices.department_id
     LEFT JOIN tenants t ON t.id = notices.tenant_id
     LEFT JOIN users u ON u.id = notices.created_by
     LEFT JOIN users assigned_user ON assigned_user.id = notices.assigned_to
     WHERE notices.id = ? LIMIT 1`,
    [actualId]
  );
  return mapNotice(rows[0]);
};

export const findAll = async ({ search, status, priority, targetAudience, departmentId, tenantId, includeExpired = false, page = 1, limit = 10 }) => {
  const offset = (page - 1) * limit;
  let where = 'WHERE 1=1';
  const params = [];

  if (search) {
    where += ' AND (notices.title LIKE ? OR notices.description LIKE ?)';
    params.push(`%${search}%`, `%${search}%`);
  }
  if (status) {
    where += ' AND notices.status = ?';
    params.push(status);
    if (status === 'published' && !includeExpired) {
      where += ' AND (notices.expires_at IS NULL OR notices.expires_at > NOW())';
    }
  } else if (!includeExpired) {
    where += " AND notices.status != 'archived' AND (notices.expires_at IS NULL OR notices.expires_at > NOW())";
  }
  if (priority) {
    where += ' AND notices.priority = ?';
    params.push(priority);
  }
  if (targetAudience) {
    where += ' AND notices.target_audience = ?';
    params.push(targetAudience);
  }
  if (departmentId) {
    where += ' AND notices.department_id = ?';
    params.push(departmentId);
  }
  if (tenantId) {
    where += ' AND notices.tenant_id = ?';
    params.push(tenantId);
  }

  const [countRows] = await pool.query(`SELECT COUNT(*) AS total FROM notices ${where}`, params);
  const [rows] = await pool.query(
    `SELECT notices.*,
            d.name AS department_name,
            t.organization_name AS tenant_name,
            u.first_name AS creator_first_name,
            u.last_name AS creator_last_name,
            u.username AS creator_username,
            assigned_user.first_name AS assigned_first_name,
            assigned_user.last_name AS assigned_last_name,
            (SELECT COUNT(*) FROM notice_recipients nr WHERE nr.notice_id = notices.id) AS recipient_total,
            (SELECT COUNT(*) FROM notice_recipients nr WHERE nr.notice_id = notices.id AND nr.acknowledged_at IS NOT NULL) AS recipient_acknowledged
     FROM notices
     LEFT JOIN departments d ON d.id = notices.department_id
     LEFT JOIN tenants t ON t.id = notices.tenant_id
     LEFT JOIN users u ON u.id = notices.created_by
     LEFT JOIN users assigned_user ON assigned_user.id = notices.assigned_to
     ${where} ORDER BY notices.created_at DESC LIMIT ? OFFSET ?`,
    [...params, Number(limit), Number(offset)]
  );

  return {
    data: rows.map(mapNotice),
    pagination: {
      total: countRows[0].total,
      page: Number(page),
      limit: Number(limit),
      totalPages: Math.ceil(countRows[0].total / limit),
    },
  };
};

export const create = async (notice) => {
  const {
    id, title, description, image, attachment, attachmentName,
    priority, status, targetAudience, departmentId, tenantId, assignedTo,
    assignedBy, creatorRole, expiresAt, createdBy, publishedAt
  } = notice;
  const isPub = status === 'published';
  const pubTime = publishedAt ?? (isPub ? new Date() : null);

  await pool.query(
    `INSERT INTO notices (
      id, title, description, image, attachment, attachment_name,
      priority, status, target_audience, department_id, tenant_id, assigned_to,
      assigned_by, creator_role, expires_at, published_at, created_by, created_at, updated_at
    )
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW(), NOW())`,
    [
      id, title, description, image ?? null, attachment ?? null, attachmentName ?? null,
      priority, status, targetAudience, departmentId ?? null, tenantId ?? null, assignedTo ?? null,
      assignedBy ?? null, creatorRole ?? null, expiresAt ?? null, pubTime, createdBy
    ]
  );
};

export const update = async (id, fields) => {
  const sets = [];
  const params = [];
  const fieldMapping = {
    targetAudience: 'target_audience',
    departmentId: 'department_id',
    tenantId: 'tenant_id',
    assignedTo: 'assigned_to',
    assignedBy: 'assigned_by',
    expiresAt: 'expires_at',
    publishedAt: 'published_at',
    published_at: 'published_at',
    createdBy: 'created_by',
    creatorRole: 'creator_role',
    attachmentName: 'attachment_name'
  };

  Object.entries(fields).forEach(([key, value]) => {
    const dbKey = fieldMapping[key] || key;
    sets.push(`${dbKey} = ?`);
    params.push(value);
  });
  sets.push('updated_at = NOW()');
  params.push(id);
  await pool.query(`UPDATE notices SET ${sets.join(', ')} WHERE id = ?`, params);
};

export const remove = async (id) => {
  await pool.query('DELETE FROM notices WHERE id = ?', [id]);
};

export const getActiveNotices = async () => {
  const [rows] = await pool.query(
    `SELECT notices.*,
            d.name AS department_name,
            u.first_name AS creator_first_name,
            u.last_name AS creator_last_name
     FROM notices
     LEFT JOIN departments d ON d.id = notices.department_id
     LEFT JOIN users u ON u.id = notices.created_by
     WHERE notices.status = 'published'
       AND notices.target_audience = 'all'
       AND (notices.expires_at IS NULL OR notices.expires_at > NOW())
     ORDER BY COALESCE(notices.published_at, notices.created_at) DESC`
  );
  return rows.map(mapNotice);
};

export const getDistinctCategories = async () => {
  const [rows] = await pool.query(
    `SELECT DISTINCT target_audience AS category FROM notices WHERE target_audience IS NOT NULL ORDER BY target_audience ASC`
  );
  return rows.map((r) => r.category);
};

// ── Recipients / acknowledgement / expiry ────────────────────────────────────

export const addRecipients = async (noticeId, userIds = []) => {
  if (!userIds.length) return;
  const values = userIds.map((userId) => [uuidv4(), noticeId, userId]);
  await pool.query(
    `INSERT IGNORE INTO notice_recipients (id, notice_id, user_id)
     VALUES ?`,
    [values]
  );
};

export const clearRecipients = async (noticeId) => {
  await pool.query('DELETE FROM notice_recipients WHERE notice_id = ?', [noticeId]);
};

export const getTenantUsers = async (tenantId) => {
  const [rows] = await pool.query(
    `SELECT u.id,
            COALESCE(NULLIF(TRIM(u.email), ''), t.email) AS email,
            u.first_name,
            u.last_name,
            u.username,
            r.name AS role
     FROM users u
     JOIN roles r ON r.id = u.role_id
     LEFT JOIN tenants t ON t.id = u.tenant_id
     WHERE u.tenant_id = ? AND r.name = 'tenant' AND u.status = 'active'
     ORDER BY u.first_name ASC`,
    [tenantId]
  );
  return rows;
};

export const getRecipients = async (noticeId) => {
  const [rows] = await pool.query(
    `SELECT nr.id, nr.user_id, nr.acknowledged_at,
            u.first_name, u.last_name, u.email, u.username, r.name AS role
     FROM notice_recipients nr
     JOIN users u ON u.id = nr.user_id
     JOIN roles r ON r.id = u.role_id
     WHERE nr.notice_id = :noticeId
     ORDER BY u.first_name ASC`,
    { noticeId }
  );
  return rows;
};

export const getRecipientCounts = async (noticeId) => {
  const [rows] = await pool.query(
    `SELECT
        COUNT(*) AS total,
        SUM(CASE WHEN acknowledged_at IS NOT NULL THEN 1 ELSE 0 END) AS acknowledged
     FROM notice_recipients
     WHERE notice_id = :noticeId`,
    { noticeId }
  );
  const row = rows[0] || { total: 0, acknowledged: 0 };
  return { total: row.total || 0, acknowledged: row.acknowledged || 0 };
};

export const getUnacknowledgedRecipients = async (noticeId) => {
  const [rows] = await pool.query(
    `SELECT u.id, u.email, u.first_name
     FROM notice_recipients nr
     JOIN users u ON u.id = nr.user_id
     WHERE nr.notice_id = :noticeId AND nr.acknowledged_at IS NULL`,
    { noticeId }
  );
  return rows;
};

export const acknowledge = async (noticeId, userId) => {
  await pool.query(
    `INSERT INTO notice_recipients (id, notice_id, user_id, acknowledged_at)
     VALUES (:id, :noticeId, :userId, NOW())
     ON DUPLICATE KEY UPDATE acknowledged_at = NOW()`,
    { id: uuidv4(), noticeId, userId }
  );
};

export const getAcknowledgedNoticeIds = async (userId, noticeIds = []) => {
  if (!noticeIds.length) return [];
  const placeholders = noticeIds.map(() => '?').join(',');
  const [rows] = await pool.query(
    `SELECT notice_id FROM notice_recipients
     WHERE user_id = ? AND notice_id IN (${placeholders}) AND acknowledged_at IS NOT NULL`,
    [userId, ...noticeIds]
  );
  return rows.map((r) => r.notice_id);
};

export const getMyAcknowledgedNoticeIds = async (userId) => {
  const [rows] = await pool.query(
    `SELECT notice_id FROM notice_recipients
     WHERE user_id = :userId AND acknowledged_at IS NOT NULL`,
    { userId }
  );
  return rows.map((r) => r.notice_id);
};

export const setExpiryWarned = async (noticeId) => {
  await pool.query(
    'UPDATE notices SET expiry_warned = 1 WHERE id = :noticeId',
    { noticeId }
  );
};

export const archiveNotice = async (noticeId) => {
  await pool.query(
    "UPDATE notices SET status = 'archived', updated_at = NOW() WHERE id = :noticeId",
    { noticeId }
  );
};

export const findExpiringNotices = async () => {
  const [rows] = await pool.query(
    `SELECT * FROM notices
     WHERE status = 'published'
       AND expires_at IS NOT NULL
       AND expires_at <= NOW()
       AND expiry_warned = 0`
  );
  return rows;
};

export const archiveExpiredNotices = async () => {
  const [res] = await pool.query(
    `UPDATE notices
     SET status = 'archived', updated_at = NOW()
     WHERE status = 'published' AND expires_at IS NOT NULL AND expires_at <= NOW()`
  );
  return res.affectedRows || 0;
};

// ══════════════════════════════════════════════════════════════════════════════
// ROLE-BASED & TARGETED NOTICES
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Find notices targeted to a specific user based on their role and department(s)
 */
export const findNoticesForUser = async (userId, userRole, userDepartmentIds = [], { page = 1, limit = 10, status } = {}) => {
  const offset = (page - 1) * limit;
  let where = `WHERE notices.status = 'published' AND (notices.expires_at IS NULL OR notices.expires_at > NOW())`;
  const params = [];

  const audienceConditions = [
    "notices.target_audience = 'all'",
    '(notices.target_audience = ? AND notices.department_id IS NULL AND notices.tenant_id IS NULL)',
    'notices.assigned_to = ?',
    'EXISTS (SELECT 1 FROM notice_recipients nr WHERE nr.notice_id = notices.id AND nr.user_id = ?)',
    'notices.created_by = ?'
  ];
  params.push(userRole, userId, userId, userId);

  if (userRole === 'tenant') {
    const [tenantRows] = await pool.query('SELECT tenant_id FROM users WHERE id = ? LIMIT 1', [userId]);
    const userTenantId = tenantRows[0]?.tenant_id || null;
    if (userTenantId) {
      audienceConditions.push("(notices.target_audience = 'tenant' AND notices.tenant_id = ?)");
      params.push(userTenantId);
    }
  }

  const deptIds = Array.isArray(userDepartmentIds) ? userDepartmentIds.filter(Boolean) : (userDepartmentIds ? [userDepartmentIds] : []);
  if (deptIds.length > 0) {
    const deptPlaceholders = deptIds.map(() => '?').join(',');
    audienceConditions.push(`(notices.target_audience = ? AND notices.department_id IN (${deptPlaceholders}))`);
    params.push(userRole, ...deptIds);
    audienceConditions.push(`(notices.target_audience = 'department' AND notices.department_id IN (${deptPlaceholders}))`);
    params.push(...deptIds);
  }

  where += ` AND (${audienceConditions.join(' OR ')})`;

  if (status) {
    where += ' AND notices.status = ?';
    params.push(status);
  }

  const [countRows] = await pool.query(`SELECT COUNT(*) AS total FROM notices ${where}`, params);
  
  const [rows] = await pool.query(
    `SELECT notices.*,
            u.first_name AS creator_first_name,
            u.last_name AS creator_last_name,
            d.name AS department_name,
            t.organization_name AS tenant_name,
            assigned_user.first_name AS assigned_first_name,
            assigned_user.last_name AS assigned_last_name,
            nr.acknowledged_at,
            CASE WHEN nr.acknowledged_at IS NOT NULL THEN 1 ELSE 0 END AS is_acknowledged
     FROM notices
     LEFT JOIN users u ON u.id = notices.created_by
     LEFT JOIN departments d ON d.id = notices.department_id
     LEFT JOIN tenants t ON t.id = notices.tenant_id
     LEFT JOIN users assigned_user ON assigned_user.id = notices.assigned_to
     LEFT JOIN notice_recipients nr ON nr.notice_id = notices.id AND nr.user_id = ?
     ${where}
     ORDER BY COALESCE(notices.published_at, notices.created_at) DESC
     LIMIT ? OFFSET ?`,
    [userId, ...params, Number(limit), Number(offset)]
  );

  return {
    data: rows.map(mapNotice),
    pagination: {
      total: countRows[0].total,
      page: Number(page),
      limit: Number(limit),
      totalPages: Math.ceil(countRows[0].total / limit),
    },
  };
};

/**
 * Find notices created by a specific user (for managers)
 */
export const findNoticesByCreator = async (creatorId, { page = 1, limit = 10, includeExpired = false } = {}) => {
  const offset = (page - 1) * limit;
  
  let where = 'WHERE notices.created_by = ?';
  const params = [creatorId];

  if (!includeExpired) {
    where += " AND notices.status != 'archived' AND (notices.expires_at IS NULL OR notices.expires_at > NOW())";
  }

  const [countRows] = await pool.query(
    `SELECT COUNT(*) AS total FROM notices ${where}`,
    params
  );
  
  const [rows] = await pool.query(
    `SELECT notices.*,
            d.name AS department_name,
            t.organization_name AS tenant_name,
            assigned_user.first_name AS assigned_first_name,
            assigned_user.last_name AS assigned_last_name,
            (SELECT COUNT(*) FROM notice_recipients nr WHERE nr.notice_id = notices.id) AS recipient_total,
            (SELECT COUNT(*) FROM notice_recipients nr WHERE nr.notice_id = notices.id AND nr.acknowledged_at IS NOT NULL) AS recipient_acknowledged,
            (SELECT COUNT(*) FROM notice_replies WHERE notice_id = notices.id) AS reply_count
     FROM notices
     LEFT JOIN departments d ON d.id = notices.department_id
     LEFT JOIN tenants t ON t.id = notices.tenant_id
     LEFT JOIN users assigned_user ON assigned_user.id = notices.assigned_to
     ${where}
     ORDER BY COALESCE(notices.published_at, notices.created_at) DESC
     LIMIT ? OFFSET ?`,
    [...params, Number(limit), Number(offset)]
  );

  return {
    data: rows.map(mapNotice),
    pagination: {
      total: countRows[0].total,
      page: Number(page),
      limit: Number(limit),
      totalPages: Math.ceil(countRows[0].total / limit),
    },
  };
};

/**
 * Create notice with role and assignment tracking
 */
export const createTargetedNotice = async (notice) => {
  const {
    id,
    title,
    description,
    image,
    attachment,
    attachmentName,
    priority,
    status,
    targetAudience,
    departmentId,
    tenantId,
    assignedTo,
    assignedBy,
    expiresAt,
    createdBy,
    creatorRole,
    publishedAt
  } = notice;
  const isPub = status === 'published';
  const pubTime = publishedAt ?? (isPub ? new Date() : null);

  await pool.query(
    `INSERT INTO notices (
      id, title, description, image, attachment, attachment_name,
      priority, status, target_audience, department_id, tenant_id, assigned_to,
      assigned_by, expires_at, published_at, created_by, creator_role,
      created_at, updated_at
    )
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW(), NOW())`,
    [
      id,
      title,
      description,
      image ?? null,
      attachment ?? null,
      attachmentName ?? null,
      priority,
      status,
      targetAudience,
      departmentId ?? null,
      tenantId ?? null,
      assignedTo ?? null,
      assignedBy ?? null,
      expiresAt ?? null,
      pubTime,
      createdBy,
      creatorRole ?? null
    ]
  );

  return id;
};

/**
 * Update notice with assignment tracking
 */
export const updateTargetedNotice = async (id, fields) => {
  const sets = [];
  const params = [];
  
  const fieldMapping = {
    targetAudience: 'target_audience',
    departmentId: 'department_id',
    tenantId: 'tenant_id',
    assignedTo: 'assigned_to',
    assignedBy: 'assigned_by',
    expiresAt: 'expires_at',
    publishedAt: 'published_at',
    published_at: 'published_at',
    createdBy: 'created_by',
    creatorRole: 'creator_role',
    attachmentName: 'attachment_name'
  };

  Object.entries(fields).forEach(([key, value]) => {
    const dbKey = fieldMapping[key] || key;
    sets.push(`${dbKey} = ?`);
    params.push(value);
  });

  sets.push('updated_at = NOW()');
  params.push(id);

  await pool.query(`UPDATE notices SET ${sets.join(', ')} WHERE id = ?`, params);
};

/**
 * Get staff members in a department for manager notice creation
 */
export const getStaffInDepartment = async (departmentId) => {
  const [rows] = await pool.query(
    `SELECT u.id, u.first_name, u.last_name, u.email, u.username, r.name AS role
     FROM user_departments ud
     JOIN users u ON u.id = ud.user_id
     JOIN roles r ON r.id = u.role_id
     WHERE ud.department_id = ? AND r.name = 'staff' AND u.status = 'active'
     ORDER BY u.first_name ASC`,
    [departmentId]
  );
  return rows;
};

/**
 * Get notice with full details including creator and assignment info
 */
export const findByIdWithDetails = async (id) => {
  const [rows] = await pool.query(
    `SELECT notices.*,
            creator.first_name AS creator_first_name,
            creator.last_name AS creator_last_name,
            creator.email AS creator_email,
            creator_role_table.name AS creator_role_name,
            d.name AS department_name,
            t.organization_name AS tenant_name,
            assigned_user.first_name AS assigned_first_name,
            assigned_user.last_name AS assigned_last_name,
            assigned_user.email AS assigned_email,
            assigner.first_name AS assigner_first_name,
            assigner.last_name AS assigner_last_name
     FROM notices
     LEFT JOIN users creator ON creator.id = notices.created_by
     LEFT JOIN roles creator_role_table ON creator_role_table.id = creator.role_id
     LEFT JOIN departments d ON d.id = notices.department_id
     LEFT JOIN tenants t ON t.id = notices.tenant_id
     LEFT JOIN users assigned_user ON assigned_user.id = notices.assigned_to
     LEFT JOIN users assigner ON assigner.id = notices.assigned_by
     WHERE notices.id = ?
     LIMIT 1`,
    [id]
  );
  
  return mapNotice(rows[0]);
};

// ══════════════════════════════════════════════════════════════════════════════
// NOTICE REPLIES
// ══════════════════════════════════════════════════════════════════════════════

export const createNoticeReply = async (reply) => {
  const { id, noticeId, userId, message, visibility, attachmentPath, attachmentName, attachmentSize } = reply;
  await pool.query(
    `INSERT INTO notice_replies (id, notice_id, user_id, message, visibility, attachment_path, attachment_name, attachment_size, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, NOW(), NOW())`,
    [id, noticeId, userId, message, visibility || 'all', attachmentPath ?? null, attachmentName ?? null, attachmentSize ?? null]
  );
  return id;
};

export const findRepliesByNotice = async (noticeId) => {
  const [rows] = await pool.query(
    `SELECT nr.id, nr.notice_id, nr.user_id, nr.message, nr.visibility,
            nr.attachment_path, nr.attachment_name, nr.attachment_size,
            nr.created_at, nr.updated_at,
            u.first_name, u.last_name, u.email, r.name AS role
     FROM notice_replies nr
     JOIN users u ON u.id = nr.user_id
     JOIN roles r ON r.id = u.role_id
     WHERE nr.notice_id = ?
     ORDER BY nr.created_at ASC`,
    [noticeId]
  );
  return rows;
};

export const findReplyById = async (id) => {
  const [rows] = await pool.query(
    `SELECT nr.*, u.first_name, u.last_name, u.email, r.name AS role
     FROM notice_replies nr
     JOIN users u ON u.id = nr.user_id
     JOIN roles r ON r.id = u.role_id
     WHERE nr.id = ?
     LIMIT 1`,
    [id]
  );
  return rows[0] || null;
};

export const updateNoticeReply = async (id, message, visibility) => {
  const sets = ['message = ?', 'updated_at = NOW()'];
  const params = [message];
  if (visibility) {
    sets.push('visibility = ?');
    params.push(visibility);
  }
  params.push(id);
  await pool.query(`UPDATE notice_replies SET ${sets.join(', ')} WHERE id = ?`, params);
  return id;
};

export const deleteNoticeReply = async (id) => {
  await pool.query('DELETE FROM notice_replies WHERE id = ?', [id]);
  return { affectedRows: 1 };
};

export const getNoticeReplyCount = async (noticeId) => {
  const [rows] = await pool.query(
    'SELECT COUNT(*) AS total FROM notice_replies WHERE notice_id = ?',
    [noticeId]
  );
  return rows[0]?.total || 0;
};
