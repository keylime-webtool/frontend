import axios, { type AxiosError, type AxiosResponse, type InternalAxiosRequestConfig } from 'axios';
import { getStoredToken, redirectToLogin, setStoredToken } from '@/auth/session';
import type { AuthTokenResponse } from './auth';

declare module 'axios' {
  export interface AxiosRequestConfig {
    /** Marks a request whose 401 already went through a refresh retry. */
    retriedAfterRefresh?: boolean;
    /**
     * Public (everyone-RBAC) endpoint: a credential-less 401 must degrade
     * the feature instead of bouncing the anonymous user to the login
     * page. A 401 on a request that DID carry a token still goes through
     * the refresh-and-redirect path.
     */
    skipAuthRedirect?: boolean;
  }
}

const BACKEND_URL_KEY = 'backend-url';
const DEFAULT_BACKEND_URL = 'http://localhost:8080';

/**
 * Returns the base URL used for API requests.
 * - In dev mode (Vite dev server), always returns '' so requests go through the
 *   Vite proxy (same-origin /api/*) and avoid CORS issues.
 * - In production, uses a user-configured URL from localStorage, VITE_API_BASE_URL,
 *   or '' (for reverse-proxy setups where backend is on the same origin).
 */
function getBaseURL(): string {
  if (import.meta.env.DEV) return '';
  const saved = localStorage.getItem(BACKEND_URL_KEY);
  if (saved) return saved.replace(/\/+$/, '');
  return import.meta.env.VITE_API_BASE_URL || '';
}

/**
 * Returns the backend URL for display purposes (Settings, Integrations).
 * Always resolves to a human-readable URL even when getBaseURL() is empty.
 */
export function getBackendUrl(): string {
  const saved = localStorage.getItem(BACKEND_URL_KEY);
  if (saved) return saved.replace(/\/+$/, '');
  return import.meta.env.VITE_API_BASE_URL || DEFAULT_BACKEND_URL;
}

export function setBackendUrl(url: string): void {
  const trimmed = url.trim().replace(/\/+$/, '');
  if (trimmed) {
    localStorage.setItem(BACKEND_URL_KEY, trimmed);
  } else {
    localStorage.removeItem(BACKEND_URL_KEY);
  }
}

const apiClient = axios.create({
  headers: {
    'Content-Type': 'application/json',
  },
});

// Set baseURL dynamically on every request so changes take effect immediately.
apiClient.interceptors.request.use((config) => {
  config.baseURL = `${getBaseURL()}/api`;
  return config;
});

apiClient.interceptors.request.use((config) => {
  const token = getStoredToken();
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

apiClient.interceptors.response.use(
  (response) => {
    // Backend wraps all responses in: { success, data, error, timestamp, request_id }
    // Unwrap the envelope so callers get the inner data directly.
    if (response.data && typeof response.data === 'object' && 'success' in response.data) {
      response.data = response.data.data;
    }
    return response;
  },
  (error: AxiosError) => handleResponseError(error),
);

function isAuthEndpoint(config?: InternalAxiosRequestConfig): boolean {
  // The login and callback pages render auth errors themselves; handling
  // them here would recurse (the refresh call) or redirect-loop.
  return (config?.url ?? '').startsWith('/auth/');
}

/**
 * SR-001 / SR-010: a 401 for a request that carried a token triggers ONE
 * refresh; on success the original request is replayed with the new token.
 * Unauthenticated requests, or a failed refresh, offer the login flow while
 * preserving the current page (returnTo).
 */
async function handleResponseError(error: AxiosError): Promise<AxiosResponse> {
  const config = error.config;
  const isUnauthorized = error.response?.status === 401;
  const fromAuthEndpoint = isAuthEndpoint(config);
  const wasAuthenticated = Boolean(config?.headers?.Authorization);

  if (isUnauthorized && !fromAuthEndpoint && config && wasAuthenticated && !config.retriedAfterRefresh) {
    const retried = await refreshAndRetry(config);
    if (retried) return retried;
  } else if (isUnauthorized && !fromAuthEndpoint && !config?.skipAuthRedirect) {
    // SR-001: a credential-less 401 offers the login flow — except on
    // public endpoints that opted out via skipAuthRedirect, where an
    // anonymous rejection degrades the feature instead.
    redirectToLogin();
  }
  return Promise.reject(error);
}

async function refreshAndRetry(config: InternalAxiosRequestConfig): Promise<AxiosResponse | null> {
  try {
    const { data } = await apiClient.post<AuthTokenResponse>('/auth/refresh');
    setStoredToken(data.access_token);
    config.retriedAfterRefresh = true;
    config.headers.Authorization = `Bearer ${data.access_token}`;
    return await apiClient.request(config);
  } catch {
    redirectToLogin();
    return null;
  }
}

export default apiClient;
