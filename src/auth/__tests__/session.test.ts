import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  buildLoginRedirectUrl,
  clearStoredToken,
  consumeReturnTo,
  getStoredToken,
  redirectToLogin,
  saveReturnTo,
  setStoredToken,
} from '../session';

function stubWindowLocation(pathname: string, search = ''): ReturnType<typeof vi.fn> {
  const assign = vi.fn();
  Object.defineProperty(window, 'location', {
    value: { assign, pathname, search },
    configurable: true,
    writable: true,
  });
  return assign;
}

beforeEach(() => {
  sessionStorage.clear();
});

describe('token storage', () => {
  it('stores and returns the token', () => {
    setStoredToken('token-1');
    expect(getStoredToken()).toBe('token-1');
  });

  it('returns null when no token is stored', () => {
    expect(getStoredToken()).toBeNull();
  });

  it('clears the token', () => {
    setStoredToken('token-1');
    clearStoredToken();
    expect(getStoredToken()).toBeNull();
  });
});

describe('return location', () => {
  it('returns and removes the stored location', () => {
    saveReturnTo('/agents?q=1');
    expect(consumeReturnTo()).toBe('/agents?q=1');
    expect(sessionStorage.getItem('login_return_to')).toBeNull();
  });

  it('defaults to the dashboard root', () => {
    expect(consumeReturnTo()).toBe('/');
  });

  it('rejects external URLs as return locations', () => {
    saveReturnTo('https://evil.example.com');
    expect(consumeReturnTo()).toBe('/');
  });

  it('rejects protocol-relative URLs as return locations', () => {
    saveReturnTo('//evil.example.com');
    expect(consumeReturnTo()).toBe('/');
  });
});

describe('buildLoginRedirectUrl', () => {
  it('encodes the return path as a query parameter', () => {
    expect(buildLoginRedirectUrl('/agents?tab=1')).toBe('/login?returnTo=%2Fagents%3Ftab%3D1');
  });
});

describe('redirectToLogin', () => {
  it('clears the session and preserves the current page as returnTo', () => {
    setStoredToken('token-1');
    const assign = stubWindowLocation('/agents', '?q=1');

    redirectToLogin();

    expect(getStoredToken()).toBeNull();
    expect(assign).toHaveBeenCalledWith('/login?returnTo=%2Fagents%3Fq%3D1');
  });

  it('falls back to the root when already on the login page', () => {
    const assign = stubWindowLocation('/login');

    redirectToLogin();

    expect(assign).toHaveBeenCalledWith('/login?returnTo=%2F');
  });
});
