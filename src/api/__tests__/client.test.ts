import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest';
import { getBackendUrl, setBackendUrl } from '../client';
import apiClient from '../client';

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
});

describe('getBackendUrl', () => {
  it('returns default when no saved URL', () => {
    expect(getBackendUrl()).toBe('http://localhost:8080');
  });

  it('returns saved URL from localStorage', () => {
    localStorage.setItem('backend-url', 'https://custom-backend:9090');
    expect(getBackendUrl()).toBe('https://custom-backend:9090');
  });

  it('strips trailing slashes from saved URL', () => {
    localStorage.setItem('backend-url', 'https://backend:8080///');
    expect(getBackendUrl()).toBe('https://backend:8080');
  });
});

describe('setBackendUrl', () => {
  it('stores trimmed URL in localStorage', () => {
    setBackendUrl('  https://example.com/  ');
    expect(localStorage.getItem('backend-url')).toBe('https://example.com');
  });

  it('removes entry for empty string', () => {
    localStorage.setItem('backend-url', 'https://old.url');
    setBackendUrl('');
    expect(localStorage.getItem('backend-url')).toBeNull();
  });

  it('removes entry for whitespace-only string', () => {
    localStorage.setItem('backend-url', 'https://old.url');
    setBackendUrl('   ');
    expect(localStorage.getItem('backend-url')).toBeNull();
  });
});

describe('request interceptor — auth header', () => {
  const authInterceptor = (apiClient.interceptors.request as unknown as { handlers: { fulfilled: (config: Record<string, unknown>) => Record<string, unknown> }[] }).handlers[1];

  it('adds Authorization header when token exists', () => {
    sessionStorage.setItem('access_token', 'test-jwt-token');
    const config = { headers: {} as Record<string, string> };
    const result = authInterceptor.fulfilled(config);
    expect((result.headers as Record<string, string>).Authorization).toBe('Bearer test-jwt-token');
  });

  it('does not add Authorization header when no token', () => {
    const config = { headers: {} as Record<string, string> };
    const result = authInterceptor.fulfilled(config);
    expect((result.headers as Record<string, string>).Authorization).toBeUndefined();
  });
});

describe('response interceptor', () => {
  const responseInterceptor = (apiClient.interceptors.response as unknown as { handlers: { fulfilled: (response: unknown) => unknown; rejected: (error: unknown) => Promise<unknown> }[] }).handlers[0];

  let postSpy: ReturnType<typeof vi.spyOn>;
  let requestSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    postSpy = vi.spyOn(apiClient, 'post');
    requestSpy = vi.spyOn(apiClient, 'request');
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  function stubWindowLocation(pathname: string, search = ''): ReturnType<typeof vi.fn> {
    const assign = vi.fn();
    Object.defineProperty(window, 'location', {
      value: { assign, pathname, search },
      configurable: true,
      writable: true,
    });
    return assign;
  }

  function unauthorizedError(url: string, headers: Record<string, string> = {}) {
    return { response: { status: 401 }, config: { url, headers } };
  }

  it('unwraps envelope response with success field', () => {
    const response = { data: { success: true, data: { foo: 1 }, timestamp: '2025-01-01' } };
    const result = responseInterceptor.fulfilled(response) as { data: unknown };
    expect(result.data).toEqual({ foo: 1 });
  });

  it('passes through response without envelope', () => {
    const response = { data: [{ id: 1 }] };
    const result = responseInterceptor.fulfilled(response) as { data: unknown };
    expect(result.data).toEqual([{ id: 1 }]);
  });

  it('passes through response with non-object data', () => {
    const response = { data: 'plain text' };
    const result = responseInterceptor.fulfilled(response) as { data: unknown };
    expect(result.data).toBe('plain text');
  });

  it('refreshes the token once and retries the original request', async () => {
    postSpy.mockResolvedValue({ data: { access_token: 'new-token', expires_in: 900 } });
    requestSpy.mockResolvedValue({ data: 'retried-response' });
    sessionStorage.setItem('access_token', 'old-token');

    const error = unauthorizedError('/agents', { Authorization: 'Bearer old-token' });
    const result = await responseInterceptor.rejected(error);

    expect(postSpy).toHaveBeenCalledWith('/auth/refresh');
    expect(sessionStorage.getItem('access_token')).toBe('new-token');
    const retryConfig = requestSpy.mock.calls[0][0] as {
      headers: Record<string, string>;
      retriedAfterRefresh: boolean;
    };
    expect(retryConfig.headers.Authorization).toBe('Bearer new-token');
    expect(retryConfig.retriedAfterRefresh).toBe(true);
    expect(result).toEqual({ data: 'retried-response' });
  });

  it('clears the session and redirects to login when the refresh fails', async () => {
    postSpy.mockRejectedValue(new Error('refresh rejected'));
    const assign = stubWindowLocation('/agents', '?tab=1');
    sessionStorage.setItem('access_token', 'old-token');

    const error = unauthorizedError('/agents', { Authorization: 'Bearer old-token' });
    await expect(responseInterceptor.rejected(error)).rejects.toEqual(error);

    expect(sessionStorage.getItem('access_token')).toBeNull();
    expect(assign).toHaveBeenCalledWith('/login?returnTo=%2Fagents%3Ftab%3D1');
  });

  it('redirects anonymous 401s to login with the current path', async () => {
    const assign = stubWindowLocation('/policies');
    sessionStorage.setItem('access_token', 'dropped-token');

    const error = unauthorizedError('/policies');
    await expect(responseInterceptor.rejected(error)).rejects.toEqual(error);

    expect(postSpy).not.toHaveBeenCalled();
    expect(sessionStorage.getItem('access_token')).toBeNull();
    expect(assign).toHaveBeenCalledWith('/login?returnTo=%2Fpolicies');
  });

  it('does not refresh or redirect for auth endpoints', async () => {
    const assign = stubWindowLocation('/auth/callback');

    const error = unauthorizedError('/auth/callback', { Authorization: 'Bearer token' });
    await expect(responseInterceptor.rejected(error)).rejects.toEqual(error);

    expect(postSpy).not.toHaveBeenCalled();
    expect(assign).not.toHaveBeenCalled();
  });

  it('redirects instead of refreshing twice when the retried request fails again', async () => {
    const assign = stubWindowLocation('/agents');
    sessionStorage.setItem('access_token', 'old-token');

    const error = unauthorizedError('/agents', { Authorization: 'Bearer old-token' });
    (error.config as { retriedAfterRefresh?: boolean }).retriedAfterRefresh = true;
    await expect(responseInterceptor.rejected(error)).rejects.toEqual(error);

    expect(postSpy).not.toHaveBeenCalled();
    expect(assign).toHaveBeenCalledWith('/login?returnTo=%2Fagents');
  });

  it('does not remove token on non-401 error', async () => {
    sessionStorage.setItem('access_token', 'keep-me');
    const error = { response: { status: 500 }, config: { url: '/agents', headers: {} } };
    await expect(responseInterceptor.rejected(error)).rejects.toEqual(error);
    expect(sessionStorage.getItem('access_token')).toBe('keep-me');
  });
});
