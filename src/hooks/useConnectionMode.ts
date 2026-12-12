import { useConnectionModeStore } from '@/store/connectionModeStore';

/**
 * React binding over the persisted connection mode. Components use
 * `isDirectMode` to switch data sources and `isBackendMode` as the
 * `enabled` flag of every dashboard-backend query (FR-103).
 */
export function useConnectionMode() {
  const mode = useConnectionModeStore((s) => s.mode);
  return {
    mode,
    isDirectMode: mode === 'direct',
    isBackendMode: mode !== 'direct',
  };
}

export function useIsDirectMode(): boolean {
  return useConnectionModeStore((s) => s.mode) === 'direct';
}

/** Passed as `enabled` to backend queries so they never fire in Direct Mode. */
export function useBackendQueriesEnabled(): boolean {
  return useConnectionModeStore((s) => s.mode) !== 'direct';
}
