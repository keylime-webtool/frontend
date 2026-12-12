import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  useConnectionModeStore,
  readPersistedDirectMode,
  DIRECT_MODE_FLAG_KEY,
  DIRECT_VERIFIER_URL_KEY,
  DIRECT_REGISTRAR_URL_KEY,
} from '../connectionModeStore';

describe('connectionModeStore', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.resetModules();
  });

  it('initializes as a backend mode when no flag is persisted', () => {
    expect(useConnectionModeStore.getState().mode).toBe('production');
    expect(useConnectionModeStore.getState().verifierUrl).toBe('');
  });

  it('restores Direct Mode from the explicit flag, not URL comparison (FR-102)', async () => {
    localStorage.setItem(DIRECT_MODE_FLAG_KEY, 'true');
    localStorage.setItem(DIRECT_VERIFIER_URL_KEY, 'https://verifier.example.com:8881');
    localStorage.setItem(DIRECT_REGISTRAR_URL_KEY, 'https://registrar.example.com:8891');
    vi.resetModules();
    // Re-import to re-run module initialization against the seeded storage.
    const store = await import('../connectionModeStore');
    expect(store.useConnectionModeStore.getState().mode).toBe('direct');
    expect(store.useConnectionModeStore.getState().verifierUrl).toBe('https://verifier.example.com:8881');
    expect(store.useConnectionModeStore.getState().registrarUrl).toBe('https://registrar.example.com:8891');
  });

  it('treats a missing or non-true flag as a backend mode', () => {
    localStorage.setItem(DIRECT_MODE_FLAG_KEY, 'false');
    expect(readPersistedDirectMode()).toBe(false);
    localStorage.setItem(DIRECT_MODE_FLAG_KEY, 'true');
    expect(readPersistedDirectMode()).toBe(true);
  });

  it('persists Direct Mode configuration under the exact SDD 3.8.2 keys (FR-103)', () => {
    useConnectionModeStore.getState().applyDirectMode('https://verifier:8881', 'https://registrar:8891');
    expect(localStorage.getItem(DIRECT_MODE_FLAG_KEY)).toBe('true');
    expect(localStorage.getItem(DIRECT_VERIFIER_URL_KEY)).toBe('https://verifier:8881');
    expect(localStorage.getItem(DIRECT_REGISTRAR_URL_KEY)).toBe('https://registrar:8891');
    expect(useConnectionModeStore.getState().mode).toBe('direct');
  });

  it('trims URLs before persisting them', () => {
    useConnectionModeStore.getState().applyDirectMode('  https://verifier:8881/  ', 'https://registrar:8891');
    expect(localStorage.getItem(DIRECT_VERIFIER_URL_KEY)).toBe('https://verifier:8881/');
    expect(useConnectionModeStore.getState().verifierUrl).toBe('https://verifier:8881/');
  });

  it('leaving Direct Mode clears the flag and restores a backend mode', () => {
    useConnectionModeStore.getState().applyDirectMode('https://verifier:8881', 'https://registrar:8891');
    useConnectionModeStore.getState().applyBackendMode('mock');
    expect(localStorage.getItem(DIRECT_MODE_FLAG_KEY)).toBeNull();
    expect(useConnectionModeStore.getState().mode).toBe('mock');
  });
});
