import * as authService from '../services/authService.js';
import * as userService from '../services/userService.js';
import { HTTP } from '../config/constants.js';
import { sanitizeUser } from '../models/User.js';
import {
  assertUniqueProfileImage,
  checkProfileImageUniqueness,
  recordProfileImage,
} from '../services/imageComparisonService.js';
import fs from 'fs';

const isSecureCookie = (req) => {
  if (process.env.COOKIE_SECURE === 'true') return true;
  if (process.env.COOKIE_SECURE === 'false') return false;
  const forwardedProto = (req.headers['x-forwarded-proto'] || '').toString().split(',')[0].trim().toLowerCase();
  return Boolean(req.secure || forwardedProto === 'https');
};

const getAuthCookieOptions = (req, maxAge) => ({
  httpOnly: true,
  secure: isSecureCookie(req),
  sameSite: 'lax',
  path: '/',
  ...(maxAge !== undefined ? { maxAge } : {}),
});

export const login = async (req, res, next) => {
  try {
    const rawIdentifier = req.body.identifier ?? req.body.username ?? req.body.email ?? '';
    const identifier = typeof rawIdentifier === 'string' ? rawIdentifier.trim() : '';
    const { password, rememberMe } = req.body;
    const result = await authService.login({
      identifier,
      password,
      rememberMe,
      ip: req.ip,
      userAgent: req.headers['user-agent'],
    });

    res.cookie(
      'accessToken',
      result.accessToken,
      getAuthCookieOptions(req, rememberMe ? 7 * 24 * 60 * 60 * 1000 : undefined)
    );

    res.cookie(
      'refreshToken',
      result.refreshToken,
      getAuthCookieOptions(req, 7 * 24 * 60 * 60 * 1000)
    );

    res.status(HTTP.OK).json({
      success: true,
      message: 'Login successful',
      token: result.accessToken,
      data: { user: result.user, accessToken: result.accessToken, refreshToken: result.refreshToken },
    });
  } catch (err) {
    next(err);
  }
};

export const refreshToken = async (req, res, next) => {
  try {
    const token = req.body.refreshToken || req.cookies.refreshToken;
    const tokens = await authService.refresh(token);

    res.cookie(
      'accessToken',
      tokens.accessToken,
      getAuthCookieOptions(req, 60 * 60 * 1000)
    );
    res.cookie(
      'refreshToken',
      tokens.refreshToken,
      getAuthCookieOptions(req, 7 * 24 * 60 * 60 * 1000)
    );

    res.status(HTTP.OK).json({ success: true, data: tokens });
  } catch (err) {
    next(err);
  }
};

export const logout = async (req, res, next) => {
  try {
    const token = req.body.refreshToken || req.cookies.refreshToken;
    const authHeader = req.headers.authorization;
    const accessToken = authHeader?.startsWith('Bearer ') ? authHeader.slice(7) : req.cookies?.accessToken;
    await authService.logout(token, req.user?.id, req.ip, accessToken);
    const clearOpts = getAuthCookieOptions(req);
    res.clearCookie('accessToken', clearOpts);
    res.clearCookie('refreshToken', clearOpts);
    res.status(HTTP.OK).json({ success: true, message: 'Logged out' });
  } catch (err) {
    next(err);
  }
};

export const me = async (req, res, next) => {
  try {
    res.status(HTTP.OK).json({ success: true, data: sanitizeUser(req.user) });
  } catch (err) {
    next(err);
  }
};

export const checkMyProfileImage = async (req, res, next) => {
  try {
    if (!req.file) {
      return res.status(HTTP.BAD_REQUEST).json({ success: false, message: 'No image file provided for validation' });
    }

    const result = await checkProfileImageUniqueness(req.file.path, req.user?.id || null);

    // Clean up temporary pre-check file
    if (fs.existsSync(req.file.path)) {
      try {
        await fs.promises.unlink(req.file.path);
      } catch { }
    }

    if (!result.isUnique) {
      return res.status(HTTP.CONFLICT).json({
        success: false,
        isUnique: false,
        matchedUser: result.matchedUser,
        message: result.reason || 'This profile image has already been used by another user or uploaded before.',
      });
    }

    return res.status(HTTP.OK).json({
      success: true,
      isUnique: true,
      message: 'Photo is verified and unique across all users.',
    });
  } catch (err) {
    if (req.file && fs.existsSync(req.file.path)) {
      try { await fs.promises.unlink(req.file.path); } catch { }
    }
    next(err);
  }
};

export const updateMyProfile = async (req, res, next) => {
  try {
    if (req.file) {
      // Compare and enforce that image is unique and cannot duplicate another user's image
      await assertUniqueProfileImage(req.file.path, req.user.id);
    }

    const profileImage = req.file ? `/uploads/users/${req.file.filename}` : undefined;
    const { username, email, firstName, lastName, phone, themePreference, currentPassword, newPassword, confirmPassword } = req.body;

    if (newPassword && !currentPassword) {
      return res.status(HTTP.BAD_REQUEST).json({ success: false, message: 'Current password is required to change password' });
    }

    if (newPassword && newPassword !== confirmPassword) {
      return res.status(HTTP.BAD_REQUEST).json({ success: false, message: 'New password and confirm password do not match' });
    }

    const payload = {};
    if (username !== undefined) payload.username = username;
    if (email !== undefined) payload.email = email;
    if (firstName !== undefined) payload.firstName = firstName;
    if (lastName !== undefined) payload.lastName = lastName;
    if (phone !== undefined) payload.phone = phone;
    if (themePreference !== undefined) payload.themePreference = themePreference;
    if (profileImage !== undefined) payload.profileImage = profileImage;
    if (newPassword) payload.newPassword = newPassword;
    if (currentPassword) payload.currentPassword = currentPassword;

    const user = await userService.updateMyProfile(req.user.id, payload);

    if (req.file) {
      await recordProfileImage(req.user.id, req.file.path, req.file.filename);
    }

    res.status(HTTP.OK).json({ success: true, message: 'Profile updated successfully', data: user });
  } catch (err) {
    if (req.file && fs.existsSync(req.file.path)) {
      try { await fs.promises.unlink(req.file.path); } catch { }
    }
    next(err);
  }
};

export const updateMyTheme = async (req, res, next) => {
  try {
    const { themePreference } = req.body;
    const updatedUser = await userService.updateMyTheme(req.user.id, themePreference);
    res.status(HTTP.OK).json({
      success: true,
      message: 'Theme preference updated successfully',
      data: updatedUser,
    });
  } catch (err) {
    next(err);
  }
};
