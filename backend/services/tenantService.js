import bcrypt from 'bcrypt';
import { v4 as uuidv4 } from 'uuid';
import * as tenantRepo from '../repository/tenantRepository.js';
import pool from '../config/db.js';
import { sanitizeTenant } from '../models/Tenant.js';
import { generateUserCode } from './userService.js';
import {
  sendTenantRegistrationPendingEmail,
  sendTenantRegistrationAdminAlert,
  sendTenantApprovedEmail,
  sendWelcomeEmail,
} from './emailService.js';
import * as auditService from './auditService.js';

const SALT_ROUNDS = 10;

const trimPayload = (payload) => {
  const textFields = [
    'organizationName',
    'registrationNumber',
    'contactPerson',
    'email',
    'phone',
    'address',
    'notes',
    'status',
    'username',
    'password',
    'confirmPassword',
  ];
  const trimmed = { ...payload };
  textFields.forEach((field) => {
    if (typeof trimmed[field] === 'string') {
      trimmed[field] = trimmed[field].trim();
    }
  });
  return trimmed;
};

export const listTenants = async (query) => {
  const result = await tenantRepo.findAll(query);
  return {
    ...result,
    data: result.data.map(sanitizeTenant),
  };
};

export const getTenant = async (id) => {
  const tenant = await tenantRepo.findById(id);
  if (!tenant) throw Object.assign(new Error('Tenant not found'), { statusCode: 404 });
  return sanitizeTenant(tenant);
};

export const getTenantWithUsers = async (id) => {
  const tenant = await getTenant(id);
  const users = await tenantRepo.findUsersByTenantId(id);

  // Automatically reflect and synchronize user profile changes (name, email, phone) to tenant organization
  const primaryUser = users[0];
  if (primaryUser) {
    const fullName = [primaryUser.first_name, primaryUser.last_name].filter(Boolean).join(' ').trim();
    let needsDbSync = false;
    const syncFields = {};

    if (primaryUser.email && tenant.email !== primaryUser.email) {
      tenant.email = primaryUser.email;
      syncFields.email = primaryUser.email;
      needsDbSync = true;
    }
    if (primaryUser.phone && tenant.phone !== primaryUser.phone) {
      tenant.phone = primaryUser.phone;
      syncFields.phone = primaryUser.phone;
      needsDbSync = true;
    }
    if (fullName && tenant.contactPerson !== fullName) {
      tenant.contactPerson = fullName;
      syncFields.contact_person = fullName;
      needsDbSync = true;
    }
    if (needsDbSync) {
      await tenantRepo.update(id, syncFields).catch(() => {});
    }
  }

  return {
    ...tenant,
    users: users.map((u) => ({
      id: u.id,
      username: u.username,
      email: u.email,
      firstName: u.first_name,
      lastName: u.last_name,
      phone: u.phone,
      status: u.status,
      lastLoginAt: u.last_login_at,
      profileImage: u.profile_image || null,
      role: u.role || 'tenant',
      userCode: u.user_code || null,
      createdAt: u.created_at || null,
    })),
  };
};

const throwDuplicateConflict = (err) => {
  if (err?.code === 'ER_DUP_ENTRY' || err?.errno === 1062) {
    const msg = String(err.sqlMessage || err.message || '').toLowerCase();
    if (msg.includes('registration_number') || msg.includes('uniq_tenant_reg')) {
      throw Object.assign(new Error('Registration number already exists'), { statusCode: 409 });
    }
    if (msg.includes('email') || msg.includes('uniq_tenant_email') || msg.includes('uniq_user_email')) {
      throw Object.assign(new Error('Email address already exists'), { statusCode: 409 });
    }
    if (msg.includes('username') || msg.includes('uniq_tenant_username') || msg.includes('uniq_user_username')) {
      throw Object.assign(new Error('Username already exists'), { statusCode: 409 });
    }
    throw Object.assign(new Error('A tenant or user with these details already exists'), { statusCode: 409 });
  }
  throw err;
};

const validateUniqueTenantAndFindOrphans = async ({
  email,
  username,
  registrationNumber,
  excludeTenantId = null,
  tenantRoleId = null,
}) => {
  if (email) {
    const existingEmail = await tenantRepo.findByEmail(email, excludeTenantId);
    if (existingEmail) {
      throw Object.assign(new Error(`Email "${email}" already exists`), { statusCode: 409 });
    }
  }

  if (username) {
    const existingUsername = await tenantRepo.findByUsername(username, excludeTenantId);
    if (existingUsername) {
      throw Object.assign(new Error(`Username "${username}" already exists`), { statusCode: 409 });
    }
  }

  if (registrationNumber) {
    const existingRegistration = await tenantRepo.findByRegistrationNumber(registrationNumber, excludeTenantId);
    if (existingRegistration) {
      throw Object.assign(new Error(`Registration number "${registrationNumber}" already exists`), { statusCode: 409 });
    }
  }

  const userConflicts = await tenantRepo.findConflictingUsers({ username, email, excludeTenantId });
  const orphanedUsers = [];
  const activeConflicts = [];

  for (const conflict of userConflicts) {
    if (tenantRoleId && conflict.role_id === tenantRoleId && conflict.tenant_id == null) {
      orphanedUsers.push(conflict);
    } else {
      activeConflicts.push(conflict);
    }
  }

  if (activeConflicts.length > 0) {
    const emailConflict = email && activeConflicts.some(
      (u) => u.email && u.email.toLowerCase() === email.toLowerCase()
    );
    const usernameConflict = username && activeConflicts.some(
      (u) => u.username && u.username.toLowerCase() === username.toLowerCase()
    );
    if (emailConflict && usernameConflict) {
      throw Object.assign(
        new Error(`Username "${username}" and email "${email}" are already used by existing user accounts`),
        { statusCode: 409 }
      );
    }
    if (emailConflict) {
      throw Object.assign(new Error(`Email "${email}" is already used by an existing user account`), { statusCode: 409 });
    }
    if (usernameConflict) {
      throw Object.assign(new Error(`Username "${username}" is already used by an existing user account`), { statusCode: 409 });
    }
    throw Object.assign(new Error('Login username or email already exists in system users'), { statusCode: 409 });
  }

  return orphanedUsers;
};

const createTenantWithUserTx = async ({ tenantData, userData, orphanedUsers = [] }) => {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    for (const orphan of orphanedUsers) {
      try {
        await tenantRepo.deleteOrphanedTenantUser(orphan.id, conn);
      } catch (fkErr) {
        if (fkErr?.code === 'ER_ROW_IS_REFERENCED_2' || fkErr?.errno === 1451) {
          throw Object.assign(
            new Error('A previously deleted tenant account with this username or email still has linked activity and cannot be reused'),
            { statusCode: 409 }
          );
        }
        throw fkErr;
      }
    }
    await tenantRepo.create(tenantData, conn);
    await tenantRepo.createTenantUser(userData, conn);
    await conn.commit();
  } catch (err) {
    await conn.rollback();
    throwDuplicateConflict(err);
  } finally {
    conn.release();
  }
};

export const createTenant = async (payload, options = { createUser: false, createdBy: null }) => {
  const trimmed = trimPayload(payload);

  if (!trimmed.organizationName || trimmed.organizationName.length < 2) {
    throw Object.assign(new Error('Organization name is required'), { statusCode: 400 });
  }

  if (!trimmed.registrationNumber) {
    throw Object.assign(new Error('Registration number is required'), { statusCode: 400 });
  }

  if (!trimmed.contactPerson) {
    throw Object.assign(new Error('Contact person is required'), { statusCode: 400 });
  }

  if (!trimmed.email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed.email)) {
    throw Object.assign(new Error('Valid email is required'), { statusCode: 400 });
  }

  if (!trimmed.phone) {
    throw Object.assign(new Error('Phone number is required'), { statusCode: 400 });
  }

  if (!trimmed.username || trimmed.username.length < 3) {
    throw Object.assign(new Error('Username is required and must be at least 3 characters'), { statusCode: 400 });
  }

  if (!trimmed.password || trimmed.password.length < 8) {
    throw Object.assign(new Error('Password must be at least 8 characters'), { statusCode: 400 });
  }

  if (trimmed.password !== trimmed.confirmPassword) {
    throw Object.assign(new Error('Passwords do not match'), { statusCode: 400 });
  }

  const roleId = await tenantRepo.getTenantRoleId();
  if (!roleId) {
    throw Object.assign(new Error('Tenant role not configured'), { statusCode: 500 });
  }

  const orphanedUsers = await validateUniqueTenantAndFindOrphans({
    email: trimmed.email,
    username: trimmed.username,
    registrationNumber: trimmed.registrationNumber,
    tenantRoleId: roleId,
  });

  const passwordHash = await bcrypt.hash(trimmed.password, SALT_ROUNDS);
  const tenantId = await tenantRepo.getNextTenantId();
  const tenantStatus = ['active', 'inactive', 'pending'].includes(trimmed.status) ? trimmed.status : 'active';
  const userStatus = tenantStatus === 'active' ? 'active' : 'inactive';
  const nameParts = (trimmed.contactPerson || '').trim().split(' ');
  const firstName = nameParts[0] || trimmed.contactPerson || 'Tenant';
  const lastName = nameParts.slice(1).join(' ') || 'User';
  const userCode = await generateUserCode('tenant');

  await createTenantWithUserTx({
    orphanedUsers,
    tenantData: {
      id: tenantId,
      organizationName: trimmed.organizationName,
      registrationNumber: trimmed.registrationNumber,
      contactPerson: trimmed.contactPerson,
      email: trimmed.email,
      phone: trimmed.phone || null,
      address: trimmed.address || null,
      notes: trimmed.notes || null,
      status: tenantStatus,
      username: trimmed.username,
      password: passwordHash,
      createdBy: options.createdBy || null,
    },
    userData: {
      id: userCode,
      tenantId,
      roleId,
      username: trimmed.username,
      email: trimmed.email,
      passwordHash,
      firstName,
      lastName,
      phone: trimmed.phone || null,
      status: userStatus,
      userCode,
    },
  });

  const saved = await tenantRepo.findById(tenantId);
  if (!saved) {
    throw Object.assign(new Error('Failed to retrieve created tenant'), { statusCode: 500 });
  }

  // Dispatch welcome credentials email to the new tenant's email address
  sendWelcomeEmail({
    email: trimmed.email,
    firstName,
    lastName,
    username: trimmed.username,
    tempPassword: trimmed.password,
    role: 'Tenant',
    organizationName: trimmed.organizationName,
  }).catch((err) => {
    console.error(`[createTenant] Failed to dispatch welcome credentials email to ${trimmed.email}:`, err.message);
  });

  // Audit log
  auditService.logAction(options.createdBy || null, 'create', 'tenant', tenantId, null, {
    organizationName: trimmed.organizationName,
    username: trimmed.username,
    email: trimmed.email,
  }).catch(() => {});

  return {
    success: true,
    message: `Tenant "${trimmed.organizationName}" created successfully! Login credentials and dashboard access link have been sent to ${trimmed.email}.`,
    data: {
      tenant_id: saved.tenant_id,
      user_id: userCode,
      username: trimmed.username,
      email: trimmed.email,
    },
  };
};

export const registerTenant = async (payload) => {
  const trimmed = trimPayload(payload);
  if (!trimmed.password || trimmed.password.length < 8) {
    throw Object.assign(new Error('Password must be at least 8 characters'), { statusCode: 400 });
  }
  if (trimmed.password !== trimmed.confirmPassword) {
    throw Object.assign(new Error('Passwords do not match'), { statusCode: 400 });
  }

  const roleId = await tenantRepo.getTenantRoleId();
  if (!roleId) throw Object.assign(new Error('Tenant role not configured'), { statusCode: 500 });

  const orphanedUsers = await validateUniqueTenantAndFindOrphans({
    email: trimmed.email,
    username: trimmed.username,
    registrationNumber: trimmed.registrationNumber,
    tenantRoleId: roleId,
  });

  const passwordHash = await bcrypt.hash(trimmed.password, SALT_ROUNDS);
  const tenantId = await tenantRepo.getNextTenantId();

  const nameParts = trimmed.contactPerson.trim().split(' ');
  const firstName = nameParts[0] || trimmed.contactPerson;
  const lastName = nameParts.slice(1).join(' ') || 'User';

  const userCode = await generateUserCode('tenant');

  await createTenantWithUserTx({
    orphanedUsers,
    tenantData: {
      id: tenantId,
      organizationName: trimmed.organizationName,
      registrationNumber: trimmed.registrationNumber || `REG-${tenantId.slice(0, 8).toUpperCase()}`,
      contactPerson: trimmed.contactPerson,
      email: trimmed.email,
      phone: trimmed.phone || null,
      address: trimmed.address || null,
      notes: trimmed.notes || null,
      status: 'pending',
      username: trimmed.username,
      password: passwordHash,
      createdBy: null,
    },
    userData: {
      id: userCode,
      tenantId,
      roleId,
      username: trimmed.username,
      email: trimmed.email,
      passwordHash,
      firstName,
      lastName,
      phone: trimmed.phone || null,
      status: 'inactive',
      userCode,
    },
  });

  const saved = await tenantRepo.findById(tenantId);
  if (!saved) {
    throw Object.assign(new Error('Failed to retrieve registered tenant'), { statusCode: 500 });
  }

  // 1. Send confirmation to tenant's created email
  sendTenantRegistrationPendingEmail({
    email: trimmed.email,
    organizationName: trimmed.organizationName,
    contactPerson: trimmed.contactPerson,
    username: trimmed.username,
  }).catch(() => {});

  // 2. Alert HDMS system email (demshuterefe94@gmail.com) of the new external registration
  sendTenantRegistrationAdminAlert({
    tenant: {
      organizationName: trimmed.organizationName,
      contactPerson: trimmed.contactPerson,
      email: trimmed.email,
      phone: trimmed.phone,
      registrationNumber: trimmed.registrationNumber || `REG-${tenantId.slice(0, 8).toUpperCase()}`,
    },
  }).catch(() => {});

  return {
    success: true,
    message: 'Registration submitted. Awaiting admin approval.',
    data: { tenant_id: saved.tenant_id },
  };
};

export const updateTenant = async (id, payload, restrictFields = false) => {
  const existing = await tenantRepo.findById(id);
  if (!existing) throw Object.assign(new Error('Tenant not found'), { statusCode: 404 });

  const actualId = existing.id;
  const trimmed = trimPayload(payload);

  await validateUniqueTenantAndFindOrphans({
    email: trimmed.email,
    username: trimmed.username,
    registrationNumber: trimmed.registrationNumber,
    excludeTenantId: actualId,
  });

  const updatePayload = restrictFields
    ? {
        contact_person: trimmed.contactPerson,
        email: trimmed.email,
        phone: trimmed.phone,
        address: trimmed.address,
        notes: trimmed.notes,
      }
    : {
        organization_name: trimmed.organizationName,
        registration_number: trimmed.registrationNumber,
        contact_person: trimmed.contactPerson,
        email: trimmed.email,
        phone: trimmed.phone,
        address: trimmed.address,
        notes: trimmed.notes,
        status: trimmed.status,
        username: trimmed.username,
        password: trimmed.password ? await bcrypt.hash(trimmed.password, SALT_ROUNDS) : undefined,
      };

  try {
    await tenantRepo.update(actualId, updatePayload);
  } catch (err) {
    throwDuplicateConflict(err);
  }

  // Synchronize changes to linked user accounts for this tenant
  const userSync = {};
  if (trimmed.email) userSync.email = trimmed.email;
  if (trimmed.username && !restrictFields) userSync.username = trimmed.username;
  if (trimmed.phone !== undefined) userSync.phone = trimmed.phone;
  if (trimmed.contactPerson) {
    const parts = trimmed.contactPerson.trim().split(' ');
    userSync.first_name = parts[0] || trimmed.contactPerson;
    userSync.last_name = parts.slice(1).join(' ') || '';
  }
  if (Object.keys(userSync).length > 0) {
    const setClause = Object.keys(userSync).map((k) => `${k} = :${k}`).join(', ');
    await pool.query(
      `UPDATE users SET ${setClause} WHERE tenant_id = :tenantId`,
      { ...userSync, tenantId: actualId }
    ).catch(() => {});
  }

  return getTenant(actualId);
};

export const deleteTenant = async (id) => {
  const existing = await tenantRepo.findById(id);
  if (!existing) throw Object.assign(new Error('Tenant not found'), { statusCode: 404 });

  const ticketCount = await tenantRepo.countTickets(id);
  if (ticketCount > 0) {
    throw Object.assign(
      new Error('Cannot delete tenant with existing tickets'),
      { statusCode: 400 }
    );
  }

  await tenantRepo.remove(id);
};

export const activateTenant = async (id) => {
  const tenant = await getTenant(id);
  await tenantRepo.update(id, { status: 'active' });

  await pool.query(
    `UPDATE users SET status = 'active'
     WHERE tenant_id = :tenantId`,
    { tenantId: id }
  );

  const updatedTenant = await getTenant(id);

  // Send activation notice to tenant's email address
  if (updatedTenant && updatedTenant.email) {
    sendTenantApprovedEmail({
      email: updatedTenant.email,
      organizationName: updatedTenant.organization_name || updatedTenant.organizationName,
      contactPerson: updatedTenant.contact_person || updatedTenant.contactPerson,
      username: updatedTenant.username || null,
    }).catch(() => {});
  }

  return updatedTenant;
};

export const deactivateTenant = async (id) => {
  await tenantRepo.update(id, { status: 'inactive' });

  await pool.query(
    `UPDATE users SET status = 'inactive'
     WHERE tenant_id = :tenantId`,
    { tenantId: id }
  );

  return getTenant(id);
};

export const approveTenant = async (id) => activateTenant(id);

export const getMyTenantProfile = async (user) => {
  if (!user.tenant_id) {
    throw Object.assign(new Error('Tenant profile not found'), { statusCode: 404 });
  }
  return getTenantWithUsers(user.tenant_id);
};

export const updateMyTenantProfile = async (user, payload) => {
  if (!user.tenant_id) {
    throw Object.assign(new Error('Tenant profile not found'), { statusCode: 404 });
  }
  return updateTenant(user.tenant_id, payload, true);
};
