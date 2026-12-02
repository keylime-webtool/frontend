import { describe, it, expect, vi, beforeEach } from 'vitest';

const mockPost = vi.fn().mockResolvedValue({ data: {} });

vi.mock('../client', () => ({
  default: {
    post: (...args: unknown[]) => mockPost(...args),
  },
}));

import { authApi } from '../auth';

beforeEach(() => vi.clearAllMocks());

describe('authApi', () => {
  it('login calls POST /auth/login with no body', async () => {
    await authApi.login();
    expect(mockPost).toHaveBeenCalledWith('/auth/login');
  });

  it('exchangeCode posts the authorization code and state', async () => {
    await authApi.exchangeCode({ code: 'auth-code', state: 'state-123' });
    expect(mockPost).toHaveBeenCalledWith('/auth/callback', { code: 'auth-code', state: 'state-123' });
  });

  it('refreshToken calls POST /auth/refresh with no body', async () => {
    await authApi.refreshToken();
    expect(mockPost).toHaveBeenCalledWith('/auth/refresh');
  });

  it('logout calls POST /auth/logout with no body', async () => {
    await authApi.logout();
    expect(mockPost).toHaveBeenCalledWith('/auth/logout');
  });
});
