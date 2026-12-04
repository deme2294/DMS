import axios from 'axios';

interface ApiErrorPayload {
  message?: string;
  error?: string;
  errors?: Array<{ msg?: string; message?: string; path?: string }>;
}

/**
 * Extracts a user-friendly error message from Axios / Express API error responses.
 */
export function extractApiErrorMessage(
  err: unknown,
  fallback = 'Network error. Please try again.'
): string {
  if (axios.isAxiosError<ApiErrorPayload>(err)) {
    const data = err.response?.data;
    if (Array.isArray(data?.errors) && data.errors.length > 0) {
      const joined = data.errors
        .map((item) => {
          const msg = item.msg || item.message;
          if (!msg || !msg.trim()) return null;
          return item.path && msg === 'Invalid value' ? `${item.path}: ${msg}` : msg.trim();
        })
        .filter((msg): msg is string => Boolean(msg))
        .join('. ');
      if (joined) return joined;
    }
    if (typeof data?.message === 'string' && data.message.trim()) {
      return data.message.trim();
    }
    if (typeof data?.error === 'string' && data.error.trim()) {
      return data.error.trim();
    }
  }

  if (err instanceof Error && err.message) {
    return err.message;
  }

  return fallback;
}
