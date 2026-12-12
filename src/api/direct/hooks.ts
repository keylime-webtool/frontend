import { keepPreviousData, useQuery, useQueryClient, type UseQueryResult } from '@tanstack/react-query';
import { useConnectionMode } from '@/hooks/useConnectionMode';
import { useConnectionModeStore } from '@/store/connectionModeStore';
import { asDirectApiError, directRequest, joinServiceUrl } from './client';
import { registrarApi } from './registrar';
import { verifierApi } from './verifier';
import type { DirectAgentRow, RegistrarAgentData } from './types';

export const DIRECT_QUERY_NAMESPACE = 'direct' as const;
export const DIRECT_PROBE_INTERVAL_MS = 1000;

export function directAgentsQueryKey(): readonly unknown[] {
  return [DIRECT_QUERY_NAMESPACE, 'verifier', 'agents'];
}

export function directAgentDetailQueryKey(agentId: string): readonly unknown[] {
  return [DIRECT_QUERY_NAMESPACE, 'verifier', 'agent', agentId];
}

export function directRegistrarAgentQueryKey(agentId: string): readonly unknown[] {
  return [DIRECT_QUERY_NAMESPACE, 'registrar', 'agent', agentId];
}

export function directProbeQueryKey(service: DirectServiceName): readonly unknown[] {
  return [DIRECT_QUERY_NAMESPACE, 'probe', service];
}

/** FR-104: fleet list from the Verifier; polling comes from the shared auto-refresh wiring. */
export function useDirectAgentFleet(): UseQueryResult<DirectAgentRow[], Error> {
  const { isDirectMode } = useConnectionMode();
  return useQuery({
    queryKey: directAgentsQueryKey(),
    queryFn: () => verifierApi.listAgents(),
    enabled: isDirectMode,
    placeholderData: keepPreviousData,
  });
}

/** FR-104: agent detail (quote status, TPM policy, counters) from the Verifier. */
export function useDirectAgentDetail(agentId: string): UseQueryResult<DirectAgentRow, Error> {
  const { isDirectMode } = useConnectionMode();
  return useQuery({
    queryKey: directAgentDetailQueryKey(agentId),
    queryFn: () => verifierApi.getAgent(agentId),
    enabled: isDirectMode && Boolean(agentId),
    placeholderData: keepPreviousData,
  });
}

/** FR-104: registered-agent identity data from the Registrar. */
export function useDirectRegistrarAgent(agentId: string): UseQueryResult<RegistrarAgentData, Error> {
  const { isDirectMode } = useConnectionMode();
  return useQuery({
    queryKey: directRegistrarAgentQueryKey(agentId),
    queryFn: () => registrarApi.getAgent(agentId),
    enabled: isDirectMode && Boolean(agentId),
    placeholderData: keepPreviousData,
  });
}

/**
 * Invalidates every Direct Mode query so management operations and probe
 * retries are reflected within one refresh interval (FR-105, FR-108).
 */
export function useInvalidateDirectQueries() {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: [DIRECT_QUERY_NAMESPACE] });
}

export type DirectServiceName = 'verifier' | 'registrar';

export interface DirectProbeResult {
  service: DirectServiceName;
  status: 'up' | 'down';
  url: string;
  latency_ms: number;
  checkedAt: number;
  /** Present when down; network failures point at TLS/client-certificate issues (FR-107). */
  errorMessage?: string;
  networkFailure: boolean;
}

function probeUrl(service: DirectServiceName): string {
  const { verifierUrl, registrarUrl } = useConnectionModeStore.getState();
  return service === 'verifier'
    ? joinServiceUrl(verifierUrl, '/version')
    : joinServiceUrl(registrarUrl, '/version');
}

/**
 * FR-108: 1-second frontend-issued probe against a Keylime service.
 * The `/version` route is public on both services, making it a light
 * reachability check that measures TLS handshake and round-trip latency.
 */
export function useDirectServiceProbe(service: DirectServiceName): UseQueryResult<DirectProbeResult, never> {
  const { isDirectMode } = useConnectionMode();
  return useQuery({
    queryKey: directProbeQueryKey(service),
    queryFn: async (): Promise<DirectProbeResult> => {
      const url = probeUrl(service);
      const startedAt = performance.now();
      try {
        await directRequest(url);
        return {
          service,
          status: 'up',
          url,
          latency_ms: Math.round(performance.now() - startedAt),
          checkedAt: Date.now(),
          networkFailure: false,
        };
      } catch (error) {
        const apiError = asDirectApiError(error);
        return {
          service,
          status: 'down',
          url,
          latency_ms: Math.round(performance.now() - startedAt),
          checkedAt: Date.now(),
          errorMessage: apiError?.message ?? String(error),
          networkFailure: apiError?.kind === 'network',
        };
      }
    },
    enabled: isDirectMode,
    refetchInterval: DIRECT_PROBE_INTERVAL_MS,
    retry: false,
    staleTime: 0,
  });
}
