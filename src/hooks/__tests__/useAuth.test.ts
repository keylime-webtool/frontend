import { describe, it, expect, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useAuth } from '../useAuth';
import { makeJwt } from '@/test/jwt';

beforeEach(() => {
  sessionStorage.clear();
});

describe('useAuth', () => {
  it('returns auth state and methods', () => {
    const { result } = renderHook(() => useAuth());
    expect(result.current).toHaveProperty('user');
    expect(result.current).toHaveProperty('isAuthenticated');
    expect(result.current).toHaveProperty('login');
    expect(result.current).toHaveProperty('logout');
    expect(result.current).toHaveProperty('hasRole');
    expect(result.current).toHaveProperty('canWrite');
    expect(result.current).toHaveProperty('isAdmin');
  });

  it('anonymous users pass viewer checks but cannot write', () => {
    const { result } = renderHook(() => useAuth());
    expect(result.current.isAuthenticated).toBe(false);
    expect(result.current.hasRole('viewer')).toBe(true);
    expect(result.current.canWrite()).toBe(false);
    expect(result.current.isAdmin()).toBe(false);
  });

  it('login sets the user decoded from the token', () => {
    const { result } = renderHook(() => useAuth());
    act(() => {
      result.current.login(makeJwt({ sub: '1', role: 'admin', name: 'Test User' }));
    });
    expect(result.current.isAuthenticated).toBe(true);
    expect(result.current.user?.role).toBe('admin');
  });

  it('logout clears the session back to the anonymous viewer', () => {
    const { result } = renderHook(() => useAuth());
    act(() => {
      result.current.login(makeJwt({ sub: '1', role: 'admin', name: 'Test User' }));
    });
    act(() => {
      result.current.logout();
    });
    expect(result.current.isAuthenticated).toBe(false);
    expect(result.current.user).toBeNull();
    expect(result.current.hasRole('viewer')).toBe(true);
  });

  it('canWrite returns true for operator and admin', () => {
    const { result } = renderHook(() => useAuth());
    act(() => {
      result.current.login(makeJwt({ sub: '1', role: 'operator', name: 'Test User' }));
    });
    expect(result.current.canWrite()).toBe(true);
  });

  it('canWrite returns false for viewer', () => {
    const { result } = renderHook(() => useAuth());
    act(() => {
      result.current.login(makeJwt({ sub: '1', role: 'viewer', name: 'Test User' }));
    });
    expect(result.current.canWrite()).toBe(false);
  });

  it('isAdmin returns true only for admin', () => {
    const { result } = renderHook(() => useAuth());
    act(() => {
      result.current.login(makeJwt({ sub: '1', role: 'admin', name: 'Test User' }));
    });
    expect(result.current.isAdmin()).toBe(true);
  });

  it('hasRole checks role hierarchy', () => {
    const { result } = renderHook(() => useAuth());
    act(() => {
      result.current.login(makeJwt({ sub: '1', role: 'operator', name: 'Test User' }));
    });
    expect(result.current.hasRole('viewer')).toBe(true);
    expect(result.current.hasRole('operator')).toBe(true);
    expect(result.current.hasRole('admin')).toBe(false);
  });
});
