import jwt from 'jsonwebtoken';
import crypto from 'crypto';
import jwtConfig from '../config/jwt.js';
import pool from '../config/db.js';
import * as authRepo from '../repository/authRepository.js';
import { HTTP } from '../config/constants.js';

const hashToken = (token) => crypto.createHash('sha256').update(token).digest('hex');

const extractRequestToken = (req) => {
  const authHeader = req.headers.authorization;
  if (authHeader?.startsWith('Bearer ')) {
    const bearer = authHeader.slice(7).trim();
    if (bearer && bearer !== 'null' && bearer !== 'undefined') {
      return bearer;
    }
  }
  const cookieToken = req.cookies?.accessToken;
  if (cookieToken && cookieToken !== 'null' && cookieToken !== 'undefined') {
    return cookieToken;
  }
  return null;
};

export const authenticate = async (req, res, next) => {
  try {
    const token = extractRequestToken(req);

    if (!token) {
      return res.status(HTTP.UNAUTHORIZED).json({ success: false, message: 'Authentication required' });
    }

    const decoded = jwt.verify(token, jwtConfig.accessSecret);
    if (await authRepo.isAccessTokenRevoked(hashToken(token))) {
      return res.status(HTTP.UNAUTHORIZED).json({ success: false, message: 'Token has been revoked. Please log in again.' });
    }

    // Resolve user ID with backwards-compatibility for legacy UUIDs, 4-digit IDs, and usernames
    const [rows] = await pool.query(
      `SELECT u.id, u.tenant_id, u.role_id, u.username, u.email, u.first_name, u.last_name,
              u.phone, u.profile_image, u.status, u.theme_preference, u.user_code,
              u.last_login_at, u.created_at, u.updated_at,
              r.name AS role,
              t.organization_name AS tenant_name
       FROM users u
       JOIN roles r ON r.id = u.role_id
       LEFT JOIN tenants t ON t.id = u.tenant_id
       WHERE u.id = :id
          OR (u.username = :username AND :username IS NOT NULL)
          OR (u.email = :username AND :username IS NOT NULL)
          OR (u.user_code = :id)
       ORDER BY (u.id = :id) DESC
       LIMIT 1`,
      { id: decoded.sub, username: decoded.username || null }
    );

    if (!rows.length || rows[0].status !== 'active') {
      return res.status(HTTP.UNAUTHORIZED).json({ success: false, message: 'Invalid or inactive user' });
    }

    const currentUserId = rows[0].id;
    const [deptRows] = await pool.query(
      `SELECT d.id, d.name, d.code
       FROM user_departments ud
       JOIN departments d ON d.id = ud.department_id
       WHERE ud.user_id = :id`,
      { id: currentUserId }
    );

    req.user = {
      ...rows[0],
      departments: deptRows.map((r) => ({ id: r.id, name: r.name, code: r.code })),
    };
    next();
  } catch {
    return res.status(HTTP.UNAUTHORIZED).json({ success: false, message: 'Invalid or expired token' });
  }
};

export const optionalAuthenticate = async (req, res, next) => {
  try {
    const token = extractRequestToken(req);

    if (!token) {
      return next();
    }

    const decoded = jwt.verify(token, jwtConfig.accessSecret);
    if (await authRepo.isAccessTokenRevoked(hashToken(token))) {
      return next();
    }

    const [rows] = await pool.query(
      `SELECT u.id, u.tenant_id, u.role_id, u.username, u.email, u.first_name, u.last_name,
              u.phone, u.profile_image, u.status, u.theme_preference, u.user_code,
              u.last_login_at, u.created_at, u.updated_at,
              r.name AS role,
              t.organization_name AS tenant_name
       FROM users u
       JOIN roles r ON r.id = u.role_id
       LEFT JOIN tenants t ON t.id = u.tenant_id
       WHERE u.id = :id
          OR (u.username = :username AND :username IS NOT NULL)
          OR (u.email = :username AND :username IS NOT NULL)
          OR (u.user_code = :id)
       ORDER BY (u.id = :id) DESC
       LIMIT 1`,
      { id: decoded.sub, username: decoded.username || null }
    );

    if (rows.length && rows[0].status === 'active') {
      const currentUserId = rows[0].id;
      const [deptRows] = await pool.query(
        `SELECT d.id, d.name, d.code
         FROM user_departments ud
         JOIN departments d ON d.id = ud.department_id
         WHERE ud.user_id = :id`,
        { id: currentUserId }
      );

      req.user = {
        ...rows[0],
        departments: deptRows.map((r) => ({ id: r.id, name: r.name, code: r.code })),
      };
    }
  } catch {
    // Non-blocking: proceed as unauthenticated guest or fallback
  }
  next();
};
