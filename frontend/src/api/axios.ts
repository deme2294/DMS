import axios from 'axios';

const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || '/api',
  withCredentials: true,
});

// Shared refresh state — keeps one in-flight refresh promise shared across
// all concurrent requests so we never send duplicate refresh requests.
let refreshPromise: Promise<string> | null = null;

function isTokenExpiringSoon(token: string, bufferSeconds = 30): boolean {
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return true;
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const json = atob(base64.padEnd(base64.length + ((4 - (base64.length % 4)) % 4), '='));
    const payload = JSON.parse(json) as { exp?: number };
    if (typeof payload.exp !== 'number') return false;
    return Date.now() >= (payload.exp - bufferSeconds) * 1000;
  } catch {
    return true;
  }
}

async function performTokenRefresh(): Promise<string> {
  if (!refreshPromise) {
    refreshPromise = (async (): Promise<string> => {
      try {
        const storedRefreshToken = localStorage.getItem('refreshToken');
        if (!storedRefreshToken || storedRefreshToken === 'null' || storedRefreshToken === 'undefined') {
          throw new Error('No refresh token available');
        }
        const { data } = await axios.post(
          '/api/auth/refresh',
          { refreshToken: storedRefreshToken },
          { withCredentials: true }
        );
        const newAccessToken: string = data.data.accessToken;
        localStorage.setItem('accessToken', newAccessToken);
        if (data.data.refreshToken) {
          localStorage.setItem('refreshToken', data.data.refreshToken);
        }
        return newAccessToken;
      } catch (err) {
        localStorage.removeItem('accessToken');
        localStorage.removeItem('refreshToken');
        localStorage.removeItem('role');
        if (window.location.pathname !== '/login') {
          window.location.href = '/login';
        }
        throw err;
      } finally {
        refreshPromise = null;
      }
    })();
  }
  return refreshPromise;
}

api.interceptors.request.use(async (config) => {
  const url: string = config.url ?? '';
  let token = localStorage.getItem('accessToken');
  if (token === 'null' || token === 'undefined') {
    token = null;
  }

  // Proactively refresh expiring/expired access token before firing protected requests
  // when a refresh token exists, avoiding unnecessary 401 console errors.
  const isAuthEndpoint = url.includes('/auth/login') || url.includes('/auth/refresh') || url.includes('/auth/logout');
  if (!isAuthEndpoint && token && isTokenExpiringSoon(token)) {
    const storedRefresh = localStorage.getItem('refreshToken');
    if (storedRefresh && storedRefresh !== 'null' && storedRefresh !== 'undefined') {
      try {
        token = await performTokenRefresh();
      } catch {
        // Fallback to response interceptor if proactive refresh fails
      }
    }
  }

  if (token) {
    if (config.headers?.set) {
      config.headers.set('Authorization', `Bearer ${token}`);
    } else {
      config.headers.Authorization = `Bearer ${token}`;
    }
  }
  return config;
});

api.interceptors.response.use(
  (res) => res,
  async (error) => {
    const url: string = error.config?.url ?? '';

    // Never retry auth-related endpoints — avoids infinite loops
    if (url.includes('/auth/login') || url.includes('/auth/refresh') || url.includes('/auth/logout')) {
      return Promise.reject(error);
    }

    if (error.response?.status === 401 && !error.config._retry) {
      error.config._retry = true;

      try {
        const newToken = await performTokenRefresh();
        if (error.config.headers?.set) {
          error.config.headers.set('Authorization', `Bearer ${newToken}`);
        } else {
          error.config.headers = {
            ...error.config.headers,
            Authorization: `Bearer ${newToken}`,
          };
        }
        return api(error.config);
      } catch {
        return Promise.reject(error);
      }
    }

    return Promise.reject(error);
  }
);

export default api;