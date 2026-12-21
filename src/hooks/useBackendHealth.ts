import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { performanceApi } from '@/api/performance';
import { settingsApi, type KeylimeSettings } from '@/api/settings';
import { useIsDirectMode } from '@/hooks/useConnectionMode';
import type { IntegrationService } from '@/types';

/** FR-077: shared query keys so Sidebar, Integrations, and the connectivity banner poll once (FR-081). */
export const BACKEND_HEALTH_QUERY_KEY = ['integrations', 'backend-health'] as const;
export const INTEGRATIONS_STATUS_QUERY_KEY = ['integrations', 'status'] as const;

const HEALTH_POLL_INTERVAL_MS = 1000;

export interface BackendHealthResult {
  status: 'up' | 'down';
  latency_ms: number;
  keylime: KeylimeSettings | null;
}

/**
 * FR-077 backend health probe: resolves `down` (never rejects) when the
 * settings endpoint cannot be reached, so callers can treat any failure
 * — connection refused, DNS, timeout — uniformly as "backend down".
 */
async function probeBackendHealth(): Promise<BackendHealthResult> {
  const startedAt = performance.now();
  try {
    const res = await settingsApi.getKeylime();
    return {
      status: 'up',
      latency_ms: Math.round(performance.now() - startedAt),
      keylime: (res.data ?? null) as KeylimeSettings | null,
    };
  } catch {
    return {
      status: 'down',
      latency_ms: Math.round(performance.now() - startedAt),
      keylime: null,
    };
  }
}

function isServiceDown(service: IntegrationService): boolean {
  return service.status.toLowerCase() === 'down';
}

/**
 * FR-077/FR-081: the two 1-second health polls shared by the sidebar
 * outage indicator, the Integrations page, and the connectivity banner.
 * Disabled in Direct Mode (FR-103: the backend is never polled there;
 * the browser probes the Keylime services directly instead).
 *
 * `services`/`downServices` are only meaningful while the backend is up:
 * the status query is disabled (and its data retained-but-stale) when
 * the backend is down, so both report empty in that case rather than
 * replaying pre-outage results.
 */
export function useBackendHealth() {
  const isDirectMode = useIsDirectMode();
  const pollingEnabled = !isDirectMode;

  const backendQuery = useQuery({
    queryKey: BACKEND_HEALTH_QUERY_KEY,
    queryFn: probeBackendHealth,
    refetchInterval: HEALTH_POLL_INTERVAL_MS,
    enabled: pollingEnabled,
  });

  const backendUp = backendQuery.data?.status === 'up';

  const servicesQuery = useQuery({
    queryKey: INTEGRATIONS_STATUS_QUERY_KEY,
    queryFn: () => performanceApi.integrations(),
    select: (res) => res.data,
    refetchInterval: HEALTH_POLL_INTERVAL_MS,
    enabled: pollingEnabled && backendUp,
  });

  const services = useMemo<IntegrationService[]>(
    () => (backendUp && Array.isArray(servicesQuery.data) ? servicesQuery.data : []),
    [backendUp, servicesQuery.data],
  );
  const downServices = useMemo(
    () => services.filter(isServiceDown),
    [services],
  );

  return {
    backendResult: backendQuery.data,
    backendLoading: backendQuery.isLoading,
    backendUp,
    backendDown: backendQuery.data?.status === 'down',
    backendUpdatedAt: backendQuery.dataUpdatedAt,
    services,
    downServices,
    servicesLoading: servicesQuery.isLoading,
    servicesUpdatedAt: servicesQuery.dataUpdatedAt,
  };
}
