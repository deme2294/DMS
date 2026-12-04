import { HTTP } from '../config/constants.js';

export const notFound = (req, res) => {
  res.status(HTTP.NOT_FOUND).json({ success: false, message: `Route not found: ${req.originalUrl}` });
};

export const errorHandler = (err, _req, res, _next) => {
  console.error(`[Error] ${err.name || 'Error'}: ${err.message}`);

  let status = err.statusCode || HTTP.SERVER_ERROR;
  let message = err.message || 'Internal server error';

  // Handle JWT Errors
  if (['JsonWebTokenError', 'TokenExpiredError', 'NotBeforeError'].includes(err.name)) {
    status = HTTP.UNAUTHORIZED;
    message = 'Your session has expired. Please sign in again.';
  }

  // Handle Multer Errors
  if (err.name === 'MulterError') {
    status = HTTP.BAD_REQUEST;
    message = `File upload error: ${err.message}`;
  }

  // Handle CORS Errors
  if (err.message && err.message.includes('Not allowed by CORS')) {
    status = HTTP.FORBIDDEN;
    message = 'Access from this origin is not permitted by security policy.';
  }

  // Never leak raw SQL or internal unhandled 500 error details to clients
  const isSqlError = Boolean(err.sql || err.sqlState || (typeof err.code === 'string' && err.code.startsWith('ER_')));
  if (status >= 500 && (isSqlError || !err.statusCode || process.env.NODE_ENV === 'production')) {
    status = HTTP.SERVER_ERROR;
    message = 'Something went wrong on our end. Please try again later.';
  }

  res.status(status).json({
    success: false,
    message,
    errors: err.errors || undefined,
    ...(process.env.NODE_ENV !== 'production' ? { stack: err.stack } : {}),
  });
};
