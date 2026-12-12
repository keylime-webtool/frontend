import { create } from 'zustand';
import { authApi } from '@/api/auth';
import { decodeAuthToken, isTokenExpired } from '@/auth/jwt';
import { clearStoredToken, getStoredToken, redirectToLogin, setStoredToken } from '@/auth/session';
import { isDirectModeActive } from '@/store/connectionModeStore';
import type { User, UserRole } from '@/types';

const ROLE_HIERARCHY: readonly UserRole[] = ['viewer', 'operator', 'admin'];

interface AuthState {
  user: User | null;
  isAuthenticated: boolean;
  /** Real OIDC login: decodes the backend-issued JWT and persists it. */
  login: (token: string) => void;
  logout: () => void;
  /** Restores a persisted session, attempting one refresh when expired. */
  restoreSession: () => Promise<void>;
  hasRole: (role: UserRole) => boolean;
  canWrite: () => boolean;
  isAdmin: () => boolean;
}

/**
 * SR-001: unauthenticated users browse with the read-only Viewer role,
 * so viewer-level checks pass while canWrite()/isAdmin() stay false.
 */
function hasEffectiveRole(user: User | null, required: UserRole): boolean {
  const effectiveRole = user ? user.role : 'viewer';
  return ROLE_HIERARCHY.indexOf(effectiveRole) >= ROLE_HIERARCHY.indexOf(required);
}

function isUnauthorized(error: unknown): boolean {
  return (error as { response?: { status?: number } } | null)?.response?.status === 401;
}

export const useAuthStore = create<AuthState>((set, get) => ({
  user: null,
  isAuthenticated: false,

  login: (token) => {
    const { user } = decodeAuthToken(token);
    setStoredToken(token);
    set({ user, isAuthenticated: true });
  },

  logout: () => {
    clearStoredToken();
    set({ user: null, isAuthenticated: false });
  },

  restoreSession: async () => {
    // SR-032: in Direct Mode dashboard sessions, JWT refreshes, and login
    // redirects do not exist — Keylime's client-certificate authorization
    // is the only access-control boundary, and no backend request may fire.
    if (isDirectModeActive()) return;
    const token = getStoredToken();
    if (!token) return;
    try {
      const decoded = decodeAuthToken(token);
      if (isTokenExpired(decoded.expiresAt)) {
        // One refresh attempt; never blocks or crashes the app on failure.
        const { data } = await authApi.refreshToken();
        get().login(data.access_token);
        return;
      }
      // Restore immediately from the local claim so the UI does not wait,
      // but a locally-unexpired token can still be dead server-side (e.g.
      // the backend restarted with a fresh signing secret). Validate once
      // against the server so isAuthenticated reflects session truth, not
      // just token presence.
      set({ user: decoded.user, isAuthenticated: true });
      try {
        const { data } = await authApi.refreshToken();
        get().login(data.access_token);
      } catch (error) {
        if (isUnauthorized(error)) {
          get().logout();
          redirectToLogin();
        }
        // Transient backend unavailability: keep the locally-valid
        // session; the axios interceptor handles a real 401 later.
      }
    } catch {
      // Expired, revoked or malformed session: drop to anonymous Viewer.
      get().logout();
    }
  },

  hasRole: (role) => hasEffectiveRole(get().user, role),
  canWrite: () => get().hasRole('operator'),
  isAdmin: () => get().hasRole('admin'),
}));

// Restore a persisted session once at startup (SR-010 refresh rotation).
void useAuthStore.getState().restoreSession();
