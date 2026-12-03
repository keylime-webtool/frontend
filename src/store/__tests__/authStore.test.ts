import { describe, it, expect, beforeEach, vi } from 'vitest';
import { useAuthStore } from '../authStore';
import { JwtDecodeError } from '@/auth/jwt';
import { makeJwt } from '@/test/jwt';

const refreshMock = vi.fn();
vi.mock('@/api/auth', () => ({
  authApi: {
    refreshToken: (...args: unknown[]) => refreshMock(...args),
  },
}));

const redirectToLoginMock = vi.fn();
vi.mock('@/auth/session', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/auth/session')>();
  return { ...actual, redirectToLogin: () => redirectToLoginMock() };
});

const futureExp = Math.floor(Date.now() / 1000) + 900;
const pastExp = Math.floor(Date.now() / 1000) - 900;

const viewerToken = makeJwt({ sub: 'v1', role: 'viewer', name: 'View User', exp: futureExp });
const operatorToken = makeJwt({ sub: 'o1', role: 'operator', name: 'Op User', exp: futureExp });
const adminToken = makeJwt({ sub: 'a1', role: 'admin', name: 'Adm User', exp: futureExp });

beforeEach(() => {
  refreshMock.mockReset();
  redirectToLoginMock.mockReset();
  sessionStorage.clear();
  useAuthStore.setState({ user: null, isAuthenticated: false });
});

describe('authStore — anonymous viewer default (SR-001)', () => {
  it('starts unauthenticated without a user', () => {
    const state = useAuthStore.getState();
    expect(state.user).toBeNull();
    expect(state.isAuthenticated).toBe(false);
  });

  it('passes viewer-level checks for anonymous users', () => {
    expect(useAuthStore.getState().hasRole('viewer')).toBe(true);
  });

  it('keeps write and admin checks false for anonymous users', () => {
    const state = useAuthStore.getState();
    expect(state.hasRole('operator')).toBe(false);
    expect(state.hasRole('admin')).toBe(false);
    expect(state.canWrite()).toBe(false);
    expect(state.isAdmin()).toBe(false);
  });
});

describe('authStore — login(token)', () => {
  it('decodes the JWT into the user and persists the token', () => {
    useAuthStore.getState().login(adminToken);

    const state = useAuthStore.getState();
    expect(state.isAuthenticated).toBe(true);
    expect(state.user).toEqual({ id: 'a1', name: 'Adm User', role: 'admin', email: undefined });
    expect(sessionStorage.getItem('access_token')).toBe(adminToken);
  });

  it('throws a typed error for malformed tokens and leaves the session untouched', () => {
    expect(() => useAuthStore.getState().login('not-a-jwt')).toThrow(JwtDecodeError);

    const state = useAuthStore.getState();
    expect(state.isAuthenticated).toBe(false);
    expect(state.user).toBeNull();
    expect(sessionStorage.getItem('access_token')).toBeNull();
  });
});

describe('authStore — logout', () => {
  it('resets to the anonymous viewer and removes the token', () => {
    useAuthStore.getState().login(adminToken);
    useAuthStore.getState().logout();

    const state = useAuthStore.getState();
    expect(state.user).toBeNull();
    expect(state.isAuthenticated).toBe(false);
    expect(state.hasRole('viewer')).toBe(true);
    expect(sessionStorage.getItem('access_token')).toBeNull();
  });
});

describe('authStore — role hierarchy', () => {
  it('viewer passes only viewer checks', () => {
    useAuthStore.getState().login(viewerToken);
    const state = useAuthStore.getState();
    expect(state.hasRole('viewer')).toBe(true);
    expect(state.hasRole('operator')).toBe(false);
    expect(state.hasRole('admin')).toBe(false);
    expect(state.canWrite()).toBe(false);
    expect(state.isAdmin()).toBe(false);
  });

  it('operator passes viewer and operator checks', () => {
    useAuthStore.getState().login(operatorToken);
    const state = useAuthStore.getState();
    expect(state.hasRole('viewer')).toBe(true);
    expect(state.hasRole('operator')).toBe(true);
    expect(state.hasRole('admin')).toBe(false);
    expect(state.canWrite()).toBe(true);
    expect(state.isAdmin()).toBe(false);
  });

  it('admin passes every check', () => {
    useAuthStore.getState().login(adminToken);
    const state = useAuthStore.getState();
    expect(state.hasRole('viewer')).toBe(true);
    expect(state.hasRole('operator')).toBe(true);
    expect(state.hasRole('admin')).toBe(true);
    expect(state.canWrite()).toBe(true);
    expect(state.isAdmin()).toBe(true);
  });
});

describe('authStore — restoreSession', () => {
  it('is a no-op without a stored token', async () => {
    await useAuthStore.getState().restoreSession();

    expect(useAuthStore.getState().isAuthenticated).toBe(false);
    expect(refreshMock).not.toHaveBeenCalled();
  });

  it('restores an unexpired session and rotates the token after server validation', async () => {
    sessionStorage.setItem('access_token', adminToken);
    const rotatedToken = makeJwt({ sub: 'a1', role: 'admin', name: 'Adm User', exp: futureExp });
    refreshMock.mockResolvedValue({ data: { access_token: rotatedToken, expires_in: 900 } });

    await useAuthStore.getState().restoreSession();

    const state = useAuthStore.getState();
    expect(refreshMock).toHaveBeenCalledTimes(1);
    expect(state.isAuthenticated).toBe(true);
    expect(state.user?.id).toBe('a1');
    expect(sessionStorage.getItem('access_token')).toBe(rotatedToken);
  });

  it('keeps the locally-valid session when validation cannot reach the backend', async () => {
    sessionStorage.setItem('access_token', adminToken);
    refreshMock.mockRejectedValue(new Error('backend unreachable'));

    await useAuthStore.getState().restoreSession();

    const state = useAuthStore.getState();
    expect(state.isAuthenticated).toBe(true);
    expect(state.user?.id).toBe('a1');
    expect(redirectToLoginMock).not.toHaveBeenCalled();
    expect(sessionStorage.getItem('access_token')).toBe(adminToken);
  });

  it('redirects to login when the server rejects a locally-valid token', async () => {
    sessionStorage.setItem('access_token', adminToken);
    refreshMock.mockRejectedValue({ response: { status: 401 } });

    await useAuthStore.getState().restoreSession();

    expect(redirectToLoginMock).toHaveBeenCalledTimes(1);
    expect(useAuthStore.getState().isAuthenticated).toBe(false);
    expect(sessionStorage.getItem('access_token')).toBeNull();
  });

  it('refreshes exactly once when the stored token is expired', async () => {
    sessionStorage.setItem('access_token', makeJwt({ sub: 'a1', role: 'admin', exp: pastExp }));
    const refreshedToken = makeJwt({ sub: 'a1', role: 'admin', name: 'Adm User', exp: futureExp });
    refreshMock.mockResolvedValue({ data: { access_token: refreshedToken, expires_in: 900 } });

    await useAuthStore.getState().restoreSession();

    const state = useAuthStore.getState();
    expect(refreshMock).toHaveBeenCalledTimes(1);
    expect(state.isAuthenticated).toBe(true);
    expect(state.user?.id).toBe('a1');
    expect(sessionStorage.getItem('access_token')).toBe(refreshedToken);
  });

  it('drops to the anonymous viewer when the refresh fails', async () => {
    sessionStorage.setItem('access_token', makeJwt({ sub: 'a1', role: 'admin', exp: pastExp }));
    refreshMock.mockRejectedValue(new Error('refresh rejected'));

    await useAuthStore.getState().restoreSession();

    const state = useAuthStore.getState();
    expect(state.isAuthenticated).toBe(false);
    expect(state.user).toBeNull();
    expect(state.hasRole('viewer')).toBe(true);
    expect(sessionStorage.getItem('access_token')).toBeNull();
  });

  it('drops to the anonymous viewer for a malformed stored token without refreshing', async () => {
    sessionStorage.setItem('access_token', 'garbage');

    await useAuthStore.getState().restoreSession();

    const state = useAuthStore.getState();
    expect(state.isAuthenticated).toBe(false);
    expect(refreshMock).not.toHaveBeenCalled();
    expect(sessionStorage.getItem('access_token')).toBeNull();
  });
});
