import { create } from 'zustand';
import { authApi } from '@/api/auth';
import { decodeAuthToken, isTokenExpired } from '@/auth/jwt';
import { clearStoredToken, getStoredToken, setStoredToken } from '@/auth/session';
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
    const token = getStoredToken();
    if (!token) return;
    try {
      const decoded = decodeAuthToken(token);
      if (!isTokenExpired(decoded.expiresAt)) {
        set({ user: decoded.user, isAuthenticated: true });
        return;
      }
      // One refresh attempt; never blocks or crashes the app on failure.
      const { data } = await authApi.refreshToken();
      get().login(data.access_token);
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
