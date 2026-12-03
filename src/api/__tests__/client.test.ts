import { describe, it, expect, vi, beforeEach } from 'vitest';
import { AxiosError, type AxiosAdapter, type AxiosResponse, type InternalAxiosRequestConfig } from 'axios';

const { redirectToLoginMock } = vi.hoisted(() => ({ redirectToLoginMock: vi.fn() }));

vi.mock('@/auth/session', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/auth/session')>();
  return { ...actual, redirectToLogin: () => redirectToLoginMock() };
});

import apiClient from '../client';
import { notificationsApi } from '../notifications';

interface StubResponse {
  status: number;
  data: unknown;
}

function stubAdapter(handler: (config: InternalAxiosRequestConfig) => StubResponse): AxiosAdapter {
  return async (config) => {
    const { status, data } = handler(config);
    const response = { status, statusText: String(status), headers: {}, config, data } as AxiosResponse;
    if (status >= 400) {
      throw new AxiosError('Request failed', String(status), config, null, response);
    }
    return response;
  };
}

function envelope(data: unknown) {
  return { success: true, data };
}

function unauthorized() {
  return { status: 401, data: { success: false, error: { message: 'unauthorized' } } };
}

beforeEach(() => {
  redirectToLoginMock.mockReset();
  sessionStorage.clear();
});

describe('apiClient 401 handling', () => {
  it('refreshes and redirects to login when a stale token is rejected', async () => {
    sessionStorage.setItem('access_token', 'stale-token');
    const requestedUrls: string[] = [];
    apiClient.defaults.adapter = stubAdapter((config) => {
      requestedUrls.push(config.url ?? '');
      if (config.url === '/auth/refresh') return unauthorized();
      return unauthorized();
    });

    await expect(notificationsApi.list()).rejects.toThrow();

    expect(requestedUrls).toContain('/auth/refresh');
    expect(redirectToLoginMock).toHaveBeenCalledTimes(1);
  });

  it('does not redirect to login on an anonymous 401 from a public endpoint', async () => {
    apiClient.defaults.adapter = stubAdapter(() => unauthorized());

    await expect(notificationsApi.list()).rejects.toThrow();

    expect(redirectToLoginMock).not.toHaveBeenCalled();
  });

  it('redirects to login on an anonymous 401 from a protected endpoint', async () => {
    apiClient.defaults.adapter = stubAdapter(() => unauthorized());

    await expect(apiClient.get('/agents')).rejects.toThrow();

    expect(redirectToLoginMock).toHaveBeenCalledTimes(1);
  });

  it('replays the original request with the rotated token after a successful refresh', async () => {
    sessionStorage.setItem('access_token', 'stale-token');
    const authorizationHeaders: string[] = [];
    let listCalls = 0;
    apiClient.defaults.adapter = stubAdapter((config) => {
      if (config.url === '/auth/refresh') {
        return { status: 200, data: envelope({ access_token: 'fresh-token', expires_in: 900 }) };
      }
      listCalls += 1;
      authorizationHeaders.push(String(config.headers?.get('Authorization') ?? ''));
      if (listCalls === 1) return unauthorized();
      return { status: 200, data: envelope({ items: [], page: 1, page_size: 50, total_items: 0, total_pages: 0 }) };
    });

    const response = await notificationsApi.list();

    expect(listCalls).toBe(2);
    expect(authorizationHeaders).toEqual(['Bearer stale-token', 'Bearer fresh-token']);
    expect(sessionStorage.getItem('access_token')).toBe('fresh-token');
    expect(response.data.items).toEqual([]);
    expect(redirectToLoginMock).not.toHaveBeenCalled();
  });
});
