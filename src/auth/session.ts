const TOKEN_STORAGE_KEY = 'access_token';
const RETURN_TO_STORAGE_KEY = 'login_return_to';

export function getStoredToken(): string | null {
  return sessionStorage.getItem(TOKEN_STORAGE_KEY);
}

export function setStoredToken(token: string): void {
  sessionStorage.setItem(TOKEN_STORAGE_KEY, token);
}

export function clearStoredToken(): void {
  sessionStorage.removeItem(TOKEN_STORAGE_KEY);
}

/** Persists where the user should land after completing the OIDC login. */
export function saveReturnTo(path: string): void {
  sessionStorage.setItem(RETURN_TO_STORAGE_KEY, path);
}

/**
 * Returns and removes the stored return location, defaulting to the
 * dashboard root. Only same-app paths are accepted so a tampered
 * `returnTo` cannot turn into an external redirect.
 */
export function consumeReturnTo(): string {
  const path = sessionStorage.getItem(RETURN_TO_STORAGE_KEY);
  sessionStorage.removeItem(RETURN_TO_STORAGE_KEY);
  return isInternalPath(path) ? path : '/';
}

export function buildLoginRedirectUrl(path: string): string {
  return `/login?returnTo=${encodeURIComponent(path)}`;
}

/**
 * SR-001: a 401 on a privileged action offers the OIDC login flow while
 * preserving the user's current page. Clears the stored session and
 * performs a full-page navigation, so the SPA reboots into the anonymous
 * viewer state before the login page renders.
 */
export function redirectToLogin(): void {
  clearStoredToken();
  const currentPath = `${window.location.pathname}${window.location.search}`;
  const returnTo = isInternalPath(currentPath) && currentPath !== '/login' ? currentPath : '/';
  window.location.assign(buildLoginRedirectUrl(returnTo));
}

function isInternalPath(path: string | null): path is string {
  return Boolean(path && path.startsWith('/') && !path.startsWith('//'));
}
