import { v4 as uuidv4 } from 'uuid';
import pool from '../config/db.js';
import { resolveDepartmentId } from './departmentRepository.js';

let hasUserNumColumn = null;

export const checkUserNumColumn = async () => {
  if (hasUserNumColumn !== null) return hasUserNumColumn;
  try {
    const [rows] = await pool.query(
      `SELECT COUNT(*) AS cnt FROM information_schema.COLUMNS 
       WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'users' AND COLUMN_NAME = 'user_num'`
    );
    hasUserNumColumn = rows[0]?.cnt > 0;
  } catch {
    hasUserNumColumn = false;
  }
  return hasUserNumColumn;
};

export const resetUserNumColumnCache = () => {
  hasUserNumColumn = null;
};

export const findAll = async ({ search, role, status, departmentId, managerDepartmentIds, page = 1, limit = 10, sortBy = 'created_at', sortOrder = 'DESC' }) => {
  const offset = (page - 1) * limit;
  const allowedSort = ['created_at', 'username', 'email', 'first_name', 'last_name', 'status'];
  const orderCol = allowedSort.includes(sortBy) ? sortBy : 'created_at';
  const orderDir = ['ASC', 'DESC'].includes(sortOrder.toUpperCase()) ? sortOrder.toUpperCase() : 'DESC';

  let where = 'WHERE 1=1';
  const params = {};

  if (search) {
    where += ` AND (
      u.username LIKE :search OR u.email LIKE :search OR
      u.first_name LIKE :search OR u.last_name LIKE :search OR u.phone LIKE :search OR
      u.user_code LIKE :search
    )`;
    params.search = `%${search}%`;
  }
  if (role) {
    where += ' AND r.name = :role';
    params.role = role;
  }
  if (status) {
    where += ' AND u.status = :status';
    params.status = status;
  }
  if (managerDepartmentIds && managerDepartmentIds.length > 0) {
    const placeholders = managerDepartmentIds.map((_, i) => `:mgrDeptId${i}`).join(',');
    if (departmentId) {
      const actualDeptId = await resolveDepartmentId(departmentId);
      if (!managerDepartmentIds.includes(actualDeptId) && !managerDepartmentIds.includes(departmentId)) {
        where += ' AND 1=0';
      } else {
        where += ' AND EXISTS (SELECT 1 FROM user_departments ud WHERE ud.user_id = u.id AND (ud.department_id = :departmentId OR ud.department_id = :origDeptId))';
        params.departmentId = actualDeptId;
        params.origDeptId = departmentId;
      }
    } else {
      where += ` AND EXISTS (SELECT 1 FROM user_departments ud WHERE ud.user_id = u.id AND ud.department_id IN (${placeholders}))`;
      managerDepartmentIds.forEach((id, i) => { params[`mgrDeptId${i}`] = id; });
    }
  } else if (departmentId) {
    const actualDeptId = await resolveDepartmentId(departmentId);
    where += ' AND EXISTS (SELECT 1 FROM user_departments ud WHERE ud.user_id = u.id AND (ud.department_id = :departmentId OR ud.department_id = :origDeptId))';
    params.departmentId = actualDeptId;
    params.origDeptId = departmentId;
  }

  const [countRows] = await pool.query(
    `SELECT COUNT(*) AS total
     FROM users u
     JOIN roles r ON r.id = u.role_id
     ${where}`,
    params
  );

  const hasNumCol = await checkUserNumColumn();
  const [rows] = await pool.query(
    `SELECT u.id, ${hasNumCol ? 'u.user_num' : 'NULL AS user_num'}, u.tenant_id, u.role_id, r.name AS role, u.username, u.email,
            u.first_name, u.middle_name, u.last_name, u.phone, u.profile_image, u.status, u.theme_preference,
            u.user_code, u.last_login_at, u.created_at, u.updated_at
      FROM users u
      JOIN roles r ON r.id = u.role_id
      ${where}
      ORDER BY u.${orderCol} ${orderDir}
      LIMIT :limit OFFSET :offset`,
    { ...params, limit: Number(limit), offset: Number(offset) }
  );

  const userIds = rows.map((r) => r.id);

  let departmentsMap = {};
  if (userIds.length) {
    const [deptRows] = await pool.query(
      `SELECT ud.user_id, d.id, d.name, d.code
       FROM user_departments ud
       JOIN departments d ON d.id = ud.department_id
       WHERE ud.user_id IN (:userIds)
       UNION
       SELECT d.head_user_id AS user_id, d.id, d.name, d.code
       FROM departments d
       WHERE d.head_user_id IN (:userIds)`,
      { userIds }
    );
    for (const row of deptRows) {
      if (!departmentsMap[row.user_id]) departmentsMap[row.user_id] = [];
      departmentsMap[row.user_id].push({ id: row.id, name: row.name, code: row.code });
    }
  }

  return {
    data: rows.map((row) => ({
      ...row,
      userNum: row.user_num != null ? row.user_num : null,
      departments: departmentsMap[row.id] || [],
    })),
    pagination: {
      total: countRows[0].total,
      page: Number(page),
      limit: Number(limit),
      totalPages: Math.ceil(countRows[0].total / limit),
    },
  };
};

export const resolveUserId = async (idOrShort) => {
  if (!idOrShort) return null;
  const str = String(idOrShort).trim();
  const isNumeric = /^\d+$/.test(str);
  const hasNumCol = await checkUserNumColumn();
  const [rows] = await pool.query(
    `SELECT id FROM users
     WHERE id = :str
        OR id LIKE CONCAT(:str, '%')
        OR user_code = :str
        ${isNumeric && hasNumCol ? 'OR user_num = :num' : ''}
     ORDER BY CASE
       WHEN id = :str THEN 1
       WHEN ${isNumeric && hasNumCol ? 'user_num = :num' : '0'} THEN 2
       WHEN user_code = :str THEN 3
       ELSE 4
     END
     LIMIT 1`,
    { str, num: isNumeric ? Number(str) : 0 }
  );
  return rows[0]?.id || idOrShort;
};

export const findById = async (id) => {
  const str = String(id).trim();
  const isNumeric = /^\d+$/.test(str);
  const hasNumCol = await checkUserNumColumn();
  const [rows] = await pool.query(
    `SELECT u.id, ${hasNumCol ? 'u.user_num' : 'NULL AS user_num'}, u.tenant_id, u.role_id, r.name AS role, u.username, u.email,
            u.first_name, u.middle_name, u.last_name, u.phone, u.profile_image, u.status, u.theme_preference,
            u.user_code, u.last_login_at, u.created_at, u.updated_at,
            t.organization_name AS tenant_name
      FROM users u
      JOIN roles r ON r.id = u.role_id
      LEFT JOIN tenants t ON t.id = u.tenant_id
      WHERE u.id = :str
         OR u.id LIKE CONCAT(:str, '%')
         OR u.user_code = :str
         ${isNumeric && hasNumCol ? 'OR u.user_num = :num' : ''}
      ORDER BY CASE
        WHEN u.id = :str THEN 1
        WHEN ${isNumeric && hasNumCol ? 'u.user_num = :num' : '0'} THEN 2
        WHEN u.user_code = :str THEN 3
        ELSE 4
      END
      LIMIT 1`,
    { str, num: isNumeric ? Number(str) : 0 }
  );
  if (!rows.length) return null;
  const user = rows[0];

  const [deptRows] = await pool.query(
    `SELECT d.id, d.name, d.code
     FROM user_departments ud
     JOIN departments d ON d.id = ud.department_id
     WHERE ud.user_id = :userId
     UNION
     SELECT d.id, d.name, d.code
     FROM departments d
     WHERE d.head_user_id = :userId`,
    { userId: user.id }
  );

  return {
    ...user,
    userNum: user.user_num != null ? user.user_num : null,
    departments: deptRows.map((r) => ({ id: r.id, name: r.name, code: r.code })),
  };
};

export const findByUsername = async (username, excludeId = null) => {
  const actualExcludeId = excludeId ? await resolveUserId(excludeId) : null;
  let sql = 'SELECT id FROM users WHERE username = :username';
  const params = { username };
  if (actualExcludeId) {
    sql += ' AND id != :excludeId';
    params.excludeId = actualExcludeId;
  }
  const [rows] = await pool.query(sql, params);
  return rows[0] || null;
};

export const findByEmail = async (email, excludeId = null) => {
  const actualExcludeId = excludeId ? await resolveUserId(excludeId) : null;
  let sql = 'SELECT id FROM users WHERE email = :email';
  const params = { email };
  if (actualExcludeId) {
    sql += ' AND id != :excludeId';
    params.excludeId = actualExcludeId;
  }
  const [rows] = await pool.query(sql, params);
  return rows[0] || null;
};

export const create = async (user) => {
  await pool.query(
    `INSERT INTO users
       (id, tenant_id, role_id, username, email, password_hash, first_name, middle_name, last_name, phone, profile_image, status, user_code)
      VALUES
       (:id, :tenantId, :roleId, :username, :email, :passwordHash, :firstName, :middleName, :lastName, :phone, :profileImage, :status, :userCode)`,
    user
  );
};

export const update = async (id, fields) => {
  const actualId = await resolveUserId(id);
  const allowed = ['tenant_id', 'role_id', 'username', 'email', 'first_name', 'middle_name', 'last_name', 'phone', 'profile_image', 'status', 'theme_preference'];
  const sets = [];
  const params = { id: actualId };

  Object.entries(fields).forEach(([key, value]) => {
    if (allowed.includes(key) && value !== undefined) {
      sets.push(`${key} = :${key}`);
      params[key] = value;
    }
  });

  if (!sets.length) return;
  await pool.query(`UPDATE users SET ${sets.join(', ')} WHERE id = :id`, params);
};

export const updatePassword = async (id, passwordHash) => {
  const actualId = await resolveUserId(id);
  await pool.query(
    `UPDATE users SET password_hash = :passwordHash, failed_login_attempts = 0, locked_until = NULL WHERE id = :id`,
    { id: actualId, passwordHash }
  );
};

export const remove = async (id) => {
  const actualId = await resolveUserId(id);
  await pool.query('DELETE FROM users WHERE id = :id', { id: actualId });
};

export const setDepartment = async (userId, departmentId) => {
  const actualId = await resolveUserId(userId);
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    await conn.query('DELETE FROM user_departments WHERE user_id = :userId', { userId: actualId });

    if (departmentId && String(departmentId).trim()) {
      await conn.query(
        `INSERT INTO user_departments (id, user_id, department_id)
         VALUES (UUID(), :userId, :departmentId)`,
        { userId: actualId, departmentId: String(departmentId).trim() }
      );
    }

    await conn.commit();
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
};

export const getAllRoles = async () => {
  const [rows] = await pool.query('SELECT id, name, description FROM roles ORDER BY id');
  return rows;
};

export const findRoleById = async (roleId) => {
  const [rows] = await pool.query(
    'SELECT id, name, description FROM roles WHERE id = :id LIMIT 1',
    { id: roleId }
  );
  return rows[0] || null;
};

export const countByRole = async (roleName) => {
  const [rows] = await pool.query(
    `SELECT COUNT(*) AS total
     FROM users u
     JOIN roles r ON r.id = u.role_id
     WHERE r.name = :roleName`,
    { roleName }
  );
  return rows[0].total;
};

/**
 * Resolve the set of active users that should receive a notice for the given
 * target audience.
 *   - 'all'            → every active user
 *   - 'admin'|'manager'|'staff'|'tenant' → users whose role name matches
 *   - 'department'     → active users assigned to any department
 * Returns [{ id, email, first_name }]
 */
export const getAudienceUsers = async (audience) => {
  const roleNames = ['admin', 'manager', 'staff', 'tenant', 'ceo'];
  let sql;

  if (audience === 'all') {
    sql = `SELECT u.id, COALESCE(NULLIF(TRIM(u.email), ''), t.email) AS email, u.first_name, u.last_name
           FROM users u
           LEFT JOIN tenants t ON t.id = u.tenant_id
           WHERE u.status = 'active'`;
  } else if (audience === 'department') {
    sql = `SELECT DISTINCT u.id, COALESCE(NULLIF(TRIM(u.email), ''), t.email) AS email, u.first_name, u.last_name
           FROM users u
           LEFT JOIN tenants t ON t.id = u.tenant_id
           JOIN user_departments ud ON ud.user_id = u.id
           WHERE u.status = 'active'`;
  } else if (roleNames.includes(audience)) {
    sql = `SELECT u.id, COALESCE(NULLIF(TRIM(u.email), ''), t.email) AS email, u.first_name, u.last_name
           FROM users u
           LEFT JOIN tenants t ON t.id = u.tenant_id
           JOIN roles r ON r.id = u.role_id
           WHERE u.status = 'active' AND r.name = :audience`;
  } else {
    return [];
  }

  const [rows] = await pool.query(sql, { audience });
  return rows;
};

export const getNextUserCode = async () => {
  const [rows] = await pool.query(
    `SELECT user_code FROM users WHERE user_code REGEXP '^[0-9]{4}$' ORDER BY CAST(user_code AS UNSIGNED) DESC LIMIT 1`
  );
  let nextNum = 1001;
  if (rows.length && rows[0].user_code) {
    const val = parseInt(rows[0].user_code, 10);
    if (!isNaN(val) && val >= 1000 && val < 9999) {
      nextNum = val + 1;
    }
  }

  while (nextNum <= 9999) {
    const code = String(nextNum);
    const [exists] = await pool.query('SELECT id FROM users WHERE user_code = :code OR id = :code LIMIT 1', { code });
    if (!exists.length) {
      return code;
    }
    nextNum++;
  }
  return String(nextNum);
};
