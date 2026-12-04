import pool from '../config/db.js';

const statsSelect = `
  (SELECT COUNT(*) FROM users u WHERE u.tenant_id = t.id) AS user_count,
  (SELECT COUNT(*) FROM tickets tk WHERE tk.tenant_id = t.id) AS ticket_count
`;

export const findAll = async ({
  search,
  status,
  page = 1,
  limit = 10,
  sortBy = 'created_at',
  sortOrder = 'DESC',
}) => {
  const offset = (page - 1) * limit;
  const allowedSort = ['created_at', 'organization_name', 'contact_person', 'email', 'status'];
  const orderCol = allowedSort.includes(sortBy) ? sortBy : 'created_at';
  const orderDir = sortOrder.toUpperCase() === 'ASC' ? 'ASC' : 'DESC';

  let where = 'WHERE 1=1';
  const params = {};

  if (search) {
    where += ` AND (
      t.organization_name LIKE :search OR
      t.contact_person LIKE :search OR
      t.email LIKE :search OR
      t.phone LIKE :search OR
      t.address LIKE :search OR
      t.registration_number LIKE :search
    )`;
    params.search = `%${search}%`;
  }

  if (status) {
    where += ' AND t.status = :status';
    params.status = status;
  }

  const [countRows] = await pool.query(
    `SELECT COUNT(*) AS total FROM tenants t ${where}`,
    params
  );

  const [rows] = await pool.query(
    `SELECT t.*, ${statsSelect}
     FROM tenants t
     ${where}
     ORDER BY t.${orderCol} ${orderDir}
     LIMIT :limit OFFSET :offset`,
    { ...params, limit: Number(limit), offset: Number(offset) }
  );

  return {
    data: rows,
    pagination: {
      total: countRows[0].total,
      page: Number(page),
      limit: Number(limit),
      totalPages: Math.ceil(countRows[0].total / limit) || 1,
    },
  };
};

export const resolveTenantId = async (idOrShort) => {
  if (!idOrShort) return null;
  const str = String(idOrShort).trim();
  const isNumeric = /^\d+$/.test(str);
  const [rows] = await pool.query(
    `SELECT id FROM tenants
     WHERE id = :str
        OR id LIKE CONCAT(:str, '%')
        ${isNumeric ? 'OR tenant_id = :str' : ''}
        OR registration_number = :str
        OR username = :str
     LIMIT 1`,
    { str }
  );
  return rows[0]?.id || idOrShort;
};

export const findById = async (id) => {
  const str = String(id).trim();
  const isNumeric = /^\d+$/.test(str);
  const [rows] = await pool.query(
    `SELECT t.*, ${statsSelect}
     FROM tenants t
     WHERE t.id = :str
        OR t.id LIKE CONCAT(:str, '%')
        ${isNumeric ? 'OR t.tenant_id = :str' : ''}
        OR t.registration_number = :str
        OR t.username = :str
     ORDER BY CASE
       WHEN t.id = :str THEN 1
       WHEN ${isNumeric ? 't.tenant_id = :str' : '0'} THEN 2
       ELSE 3
     END
     LIMIT 1`,
    { str }
  );
  return rows[0] || null;
};

export const findByEmail = async (email, excludeId = null) => {
  let sql = 'SELECT id FROM tenants WHERE email = :email';
  const params = { email };
  if (excludeId) {
    sql += ' AND id != :excludeId';
    params.excludeId = excludeId;
  }
  const [rows] = await pool.query(sql, params);
  return rows[0] || null;
};

export const findByUsername = async (username, excludeId = null) => {
  let sql = 'SELECT id FROM tenants WHERE username = :username';
  const params = { username };
  if (excludeId) {
    sql += ' AND id != :excludeId';
    params.excludeId = excludeId;
  }
  const [rows] = await pool.query(sql, params);
  return rows[0] || null;
};

export const findByRegistrationNumber = async (registrationNumber, excludeId = null) => {
  let sql = 'SELECT id FROM tenants WHERE registration_number = :registrationNumber';
  const params = { registrationNumber };
  if (excludeId) {
    sql += ' AND id != :excludeId';
    params.excludeId = excludeId;
  }
  const [rows] = await pool.query(sql, params);
  return rows[0] || null;
};

export const create = async (tenant, conn = pool) => {
  await conn.query(
    `INSERT INTO tenants
      (id, organization_name, registration_number, contact_person, email, phone, address, notes, status, username, password, created_by)
     VALUES
      (:id, :organizationName, :registrationNumber, :contactPerson, :email, :phone, :address, :notes, :status, :username, :password, :createdBy)`,
    tenant
  );
};

export const update = async (id, fields) => {
  const actualId = await resolveTenantId(id);
  const allowed = [
    'organization_name',
    'registration_number',
    'contact_person',
    'email',
    'phone',
    'address',
    'notes',
    'status',
    'username',
    'password',
    'created_by',
  ];
  const sets = [];
  const params = { id: actualId };

  Object.entries(fields).forEach(([key, value]) => {
    if (allowed.includes(key) && value !== undefined) {
      sets.push(`${key} = :${key}`);
      params[key] = value;
    }
  });

  if (!sets.length) return;
  await pool.query(`UPDATE tenants SET ${sets.join(', ')} WHERE id = :id`, params);
};

export const remove = async (id) => {
  const actualId = await resolveTenantId(id);
  const roleId = await getTenantRoleId();
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    if (roleId) {
      try {
        await conn.query(
          'DELETE FROM users WHERE tenant_id = :id AND role_id = :roleId',
          { id: actualId, roleId }
        );
      } catch (err) {
        if (err?.code === 'ER_ROW_IS_REFERENCED_2' || err?.errno === 1451) {
          throw Object.assign(
            new Error('Cannot delete tenant because its user account has existing activity (messages, bookings, or records). Deactivate the tenant instead.'),
            { statusCode: 409 }
          );
        }
        throw err;
      }
    }
    await conn.query('DELETE FROM tenants WHERE id = :id', { id: actualId });
    await conn.commit();
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
};

export const countUsers = async (id) => {
  const actualId = await resolveTenantId(id);
  const [rows] = await pool.query(
    'SELECT COUNT(*) AS total FROM users WHERE tenant_id = :id',
    { id: actualId }
  );
  return rows[0].total;
};

export const countTickets = async (id) => {
  const actualId = await resolveTenantId(id);
  const [rows] = await pool.query(
    'SELECT COUNT(*) AS total FROM tickets WHERE tenant_id = :id',
    { id: actualId }
  );
  return rows[0].total;
};

export const getNextTenantId = async () => {
  const [rows] = await pool.query(
    `SELECT id FROM tenants WHERE id REGEXP '^[0-9]{4}$' ORDER BY CAST(id AS UNSIGNED) DESC LIMIT 1`
  );
  let nextNum = 3001;
  if (rows.length && rows[0].id) {
    const val = parseInt(rows[0].id, 10);
    if (!isNaN(val) && val >= 3000 && val < 3999) {
      nextNum = val + 1;
    }
  }
  while (nextNum <= 3999) {
    const idStr = String(nextNum);
    const [exists] = await pool.query('SELECT id FROM tenants WHERE id = :idStr LIMIT 1', { idStr });
    if (!exists.length) {
      return idStr;
    }
    nextNum++;
  }
  return String(nextNum);
};

export const getTenantRoleId = async () => {
  const [rows] = await pool.query(
    `SELECT id FROM roles WHERE name = 'tenant' LIMIT 1`
  );
  return rows[0]?.id;
};

export const createTenantUser = async (user, conn = pool) => {
  await conn.query(
    `INSERT INTO users
      (id, tenant_id, role_id, username, email, password_hash, first_name, last_name, phone, status, user_code)
     VALUES
      (:id, :tenantId, :roleId, :username, :email, :passwordHash, :firstName, :lastName, :phone, :status, :userCode)`,
    user
  );
};

export const findConflictingUsers = async ({ username, email, excludeTenantId = null }, conn = pool) => {
  const conditions = [];
  const params = {};
  if (username) {
    conditions.push('username = :username');
    params.username = username;
  }
  if (email) {
    conditions.push('email = :email');
    params.email = email;
  }
  if (!conditions.length) return [];

  let sql = `SELECT id, tenant_id, role_id, username, email FROM users WHERE (${conditions.join(' OR ')})`;
  if (excludeTenantId) {
    sql += ' AND (tenant_id IS NULL OR tenant_id != :excludeTenantId)';
    params.excludeTenantId = excludeTenantId;
  }
  const [rows] = await conn.query(sql, params);
  return rows;
};

export const deleteOrphanedTenantUser = async (userId, conn = pool) => {
  await conn.query('DELETE FROM users WHERE id = :userId AND tenant_id IS NULL', { userId });
};

export const findUsersByTenantId = async (tenantId) => {
  const actualId = await resolveTenantId(tenantId);
  const [rows] = await pool.query(
    `SELECT u.id, u.username, u.email, u.first_name, u.last_name, u.phone, u.status, u.profile_image, u.user_code, u.created_at, u.last_login_at, r.name AS role
     FROM users u
     LEFT JOIN roles r ON r.id = u.role_id
     WHERE u.tenant_id = :actualId
     ORDER BY u.created_at DESC`,
    { actualId }
  );
  return rows;
};
