import { create } from 'zustand';

export type ConnectionMode = 'mock' | 'production' | 'direct';

// SDD 3.8.2: Direct Mode connection state persists under these exact keys.
export const DIRECT_MODE_FLAG_KEY = 'directMode';
export const DIRECT_VERIFIER_URL_KEY = 'directVerifierUrl';
export const DIRECT_REGISTRAR_URL_KEY = 'directRegistrarUrl';

interface ConnectionModeState {
  mode: ConnectionMode;
  verifierUrl: string;
  registrarUrl: string;
  /** Activates Direct Mode and persists the flag plus service URLs (FR-103). */
  applyDirectMode: (verifierUrl: string, registrarUrl: string) => void;
  /** Leaves Direct Mode; mock/production keep their existing persistence flow. */
  applyBackendMode: (mode: 'mock' | 'production') => void;
}

/**
 * FR-102: page-load mode detection MUST read the explicit persisted flag,
 * never URL comparison. A missing or non-'true' flag means a backend mode.
 */
export function readPersistedDirectMode(): boolean {
  try {
    return localStorage.getItem(DIRECT_MODE_FLAG_KEY) === 'true';
  } catch {
    return false;
  }
}

function readPersistedUrl(key: string): string {
  try {
    return localStorage.getItem(key) ?? '';
  } catch {
    return '';
  }
}

function persistDirectMode(verifierUrl: string, registrarUrl: string) {
  try {
    localStorage.setItem(DIRECT_MODE_FLAG_KEY, 'true');
    localStorage.setItem(DIRECT_VERIFIER_URL_KEY, verifierUrl);
    localStorage.setItem(DIRECT_REGISTRAR_URL_KEY, registrarUrl);
  } catch {
    // Storage unavailable (private mode): Direct Mode lasts until reload.
  }
}

function clearPersistedDirectMode() {
  try {
    localStorage.removeItem(DIRECT_MODE_FLAG_KEY);
  } catch {
    // Ignore storage failures; the flag is simply re-read as absent.
  }
}

const initialDirectMode = readPersistedDirectMode();
const initialVerifierUrl = readPersistedUrl(DIRECT_VERIFIER_URL_KEY);
const initialRegistrarUrl = readPersistedUrl(DIRECT_REGISTRAR_URL_KEY);

export const useConnectionModeStore = create<ConnectionModeState>((set) => ({
  mode: initialDirectMode ? 'direct' : 'production',
  verifierUrl: initialVerifierUrl,
  registrarUrl: initialRegistrarUrl,

  applyDirectMode: (verifierUrl, registrarUrl) => {
    persistDirectMode(verifierUrl.trim(), registrarUrl.trim());
    set({ mode: 'direct', verifierUrl: verifierUrl.trim(), registrarUrl: registrarUrl.trim() });
  },

  applyBackendMode: (mode) => {
    clearPersistedDirectMode();
    set({ mode });
  },
}));

/** Non-hook access for infrastructure code (router gate, auth bootstrap). */
export function isDirectModeActive(): boolean {
  return useConnectionModeStore.getState().mode === 'direct';
}
