import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { StatusBadge } from '@/components/common/StatusBadge';
import { performanceApi } from '@/api/performance';
import { settingsApi, type KeylimeSettings } from '@/api/settings';
import { useDirectServiceProbe, type DirectProbeResult } from '@/api/direct/hooks';
import { useConnectionMode } from '@/hooks/useConnectionMode';
import { getBackendUrl } from '@/api/client';
import { detectEnvMode, type EnvMode } from '@/utils/envMode';
import { useVisualizationStore } from '@/store/visualizationStore';
import { TopologyView } from './TopologyView';
import type { IntegrationService } from '@/types';

const PROBE_SERVICE_NAMES: Record<string, string> = {
  verifier: 'keylime-verifier',
  registrar: 'keylime-registrar',
};

/** FR-108: Verifier/Registrar probe rendered as a Core Services card. */
function probeToService(probe: DirectProbeResult): IntegrationService {
  return {
    name: PROBE_SERVICE_NAMES[probe.service],
    endpoint: probe.url,
    status: probe.status,
    latency_ms: probe.latency_ms,
  };
}

export function Integrations() {
  const viewMode = useVisualizationStore((s) => s.integrationsViewMode);
  const setViewMode = useVisualizationStore((s) => s.setIntegrationsViewMode);
  const { isDirectMode, isBackendMode } = useConnectionMode();

  const { data: backendResult, isLoading: backendLoading } = useQuery({
    queryKey: ['integrations', 'backend-health'],
    queryFn: async () => {
      const start = performance.now();
      try {
        const res = await settingsApi.getKeylime();
        return {
          status: 'up' as const,
          latency_ms: Math.round(performance.now() - start),
          keylime: (res.data ?? null) as KeylimeSettings | null,
        };
      } catch {
        return {
          status: 'down' as const,
          latency_ms: Math.round(performance.now() - start),
          keylime: null as KeylimeSettings | null,
        };
      }
    },
    refetchInterval: 1000,
    // FR-103: the Webtool Backend health check is not rendered or polled in Direct Mode.
    enabled: isBackendMode,
  });

  const backendUp = backendResult?.status === 'up';

  const envMode: EnvMode = useMemo(() => {
    const keylime = backendResult?.keylime;
    if (!keylime) return 'production';
    return detectEnvMode(getBackendUrl(), keylime.verifier_url, keylime.registrar_url);
  }, [backendResult]);

  const { data: services, isLoading } = useQuery({
    queryKey: ['integrations', 'status'],
    queryFn: () => performanceApi.integrations(),
    select: (res) => res.data,
    refetchInterval: 1000,
    enabled: isBackendMode && backendUp,
  });

  const verifierProbe = useDirectServiceProbe('verifier');
  const registrarProbe = useDirectServiceProbe('registrar');
  const directServices = useMemo(
    () => [verifierProbe.data, registrarProbe.data].filter((probe): probe is DirectProbeResult => Boolean(probe)).map(probeToService),
    [verifierProbe.data, registrarProbe.data],
  );
  const directLoading = (verifierProbe.isLoading || registrarProbe.isLoading) && directServices.length === 0;

  const backendService: IntegrationService | null = useMemo(() => {
    if (!backendResult) return null;
    return {
      name: 'keylime-webtool-backend',
      endpoint: getBackendUrl(),
      status: backendResult.status,
      latency_ms: backendResult.latency_ms,
    };
  }, [backendResult]);

  const serviceList = useMemo(
    () => (Array.isArray(services) ? services : []) as IntegrationService[],
    [services],
  );

  const displayedServices = isDirectMode ? directServices : serviceList;
  const loadingServices = isDirectMode ? directLoading : isLoading;

  return (
    <div>
      <div className="page-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
        <div>
          <h1 className="page-header__title">Integrations</h1>
          <p className="page-header__subtitle">
            {isDirectMode
              ? 'Direct reachability and latency of the Keylime services, measured by your browser'
              : 'Backend service connectivity and health monitoring'}
          </p>
        </div>
        <div
          role="group"
          aria-label="View mode"
          style={{
            display: 'flex',
            borderRadius: 'var(--radius-sm)',
            overflow: 'hidden',
            border: '1px solid var(--color-border)',
          }}
        >
          <button
            onClick={() => setViewMode('list')}
            aria-pressed={viewMode === 'list'}
            style={{
              padding: '5px 14px',
              fontSize: '12px',
              fontWeight: viewMode === 'list' ? 600 : 400,
              background: viewMode === 'list' ? 'var(--color-primary)' : 'var(--color-surface)',
              color: viewMode === 'list' ? 'white' : 'var(--color-text-secondary)',
              border: 'none',
              cursor: 'pointer',
            }}
          >
            List View
          </button>
          <button
            onClick={() => setViewMode('topology')}
            aria-pressed={viewMode === 'topology'}
            style={{
              padding: '5px 14px',
              fontSize: '12px',
              fontWeight: viewMode === 'topology' ? 600 : 400,
              background: viewMode === 'topology' ? 'var(--color-primary)' : 'var(--color-surface)',
              color: viewMode === 'topology' ? 'white' : 'var(--color-text-secondary)',
              border: 'none',
              cursor: 'pointer',
            }}
          >
            Topology View
          </button>
        </div>
      </div>

      {viewMode === 'topology' ? (
        <div className="section">
          {isDirectMode ? (
            displayedServices.length > 0 ? (
              <TopologyView
                backendService={null}
                services={displayedServices}
                backendUp
                envMode="production"
              />
            ) : (
              <div className="placeholder">
                <div className="placeholder__text">Probing Keylime services...</div>
              </div>
            )
          ) : backendLoading ? (
            <div className="placeholder">
              <div className="placeholder__text">Checking backend...</div>
            </div>
          ) : (
            <TopologyView
              backendService={backendService}
              services={serviceList}
              backendUp={backendUp}
              envMode={envMode}
            />
          )}
        </div>
      ) : (
        <>
          {/* FR-103: the Webtool Backend section must not render at all in Direct Mode. */}
          {!isDirectMode && (
            <div className="section">
              <h2 className="section__title">Webtool Backend</h2>
              {backendLoading ? (
                <div className="placeholder">
                  <div className="placeholder__text">Checking backend...</div>
                </div>
              ) : backendService ? (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: '16px' }}>
                  <div
                    style={{
                      border: '1px solid var(--color-border)',
                      borderRadius: 'var(--radius-md)',
                      padding: '16px',
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                    }}
                  >
                    <div>
                      <div style={{ fontWeight: 600, fontSize: '14px' }}>{backendService.name}</div>
                      <div style={{ fontSize: '12px', color: 'var(--color-text-secondary)' }}>
                        {backendService.endpoint}
                      </div>
                      {backendService.latency_ms !== undefined && (
                        <div style={{ fontSize: '12px', color: 'var(--color-text-secondary)' }}>
                          Latency: {backendService.latency_ms}ms
                        </div>
                      )}
                    </div>
                    <StatusBadge label={backendService.status} />
                  </div>
                </div>
              ) : null}
            </div>
          )}

          <div className="section" style={{ opacity: isDirectMode ? 1 : (backendUp ? 1 : 0.5) }}>
            <h2 className="section__title">Core Services</h2>
            {!isDirectMode && !backendUp ? (
              <div className="placeholder">
                <div className="placeholder__text">Backend unavailable</div>
                <div className="placeholder__subtext">
                  Core service status requires a connection to the webtool backend.
                </div>
              </div>
            ) : loadingServices ? (
              <div className="placeholder">
                <div className="placeholder__text">{isDirectMode ? 'Probing Keylime services...' : 'Loading service status...'}</div>
              </div>
            ) : (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: '16px' }}>
                {displayedServices.map((svc: IntegrationService) => (
                  <div
                    key={svc.name}
                    style={{
                      border: '1px solid var(--color-border)',
                      borderRadius: 'var(--radius-md)',
                      padding: '16px',
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                    }}
                  >
                    <div>
                      <div style={{ fontWeight: 600, fontSize: '14px' }}>{svc.name}</div>
                      <div style={{ fontSize: '12px', color: 'var(--color-text-secondary)' }}>
                        {svc.endpoint}
                      </div>
                      {svc.latency_ms !== undefined && (
                        <div style={{ fontSize: '12px', color: 'var(--color-text-secondary)' }}>
                          Latency: {svc.latency_ms}ms
                        </div>
                      )}
                    </div>
                    <StatusBadge label={svc.status} />
                  </div>
                ))}
                {displayedServices.length === 0 && (
                  <div className="placeholder">
                    <div className="placeholder__icon">&#x1F517;</div>
                    <div className="placeholder__text">No services configured</div>
                    <div className="placeholder__subtext">
                      Service status for Verifier, Registrar, TimescaleDB, Redis, and SIEM integrations.
                    </div>
                  </div>
                )}
              </div>
            )}
            {isDirectMode && displayedServices.some((svc) => svc.status === 'down') && (
              <p style={{ fontSize: '12px', color: 'var(--color-text-secondary)', marginTop: '12px' }}>
                Probes run every second from this browser. If a service stays down, check its URL
                in Settings, the service process, and your TLS client certificate.
              </p>
            )}
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '24px', opacity: isDirectMode ? 0.5 : (backendUp ? 1 : 0.5) }}>
            <div className="section">
              <h2 className="section__title">Attestation Backends</h2>
              <div className="placeholder">
                <div className="placeholder__icon">&#x1F4E6;</div>
                <div className="placeholder__text">
                  {isDirectMode ? 'Not available in Direct Mode' : (backendUp ? 'Durable backends' : 'Backend unavailable')}
                </div>
                <div className="placeholder__subtext">
                  {isDirectMode
                    ? 'Durable attestation backends are managed by the webtool backend.'
                    : 'Rekor, Redis, and RFC 3161 TSA status with connection state and latency.'}
                </div>
              </div>
            </div>

            <div className="section">
              <h2 className="section__title">Notification Channels</h2>
              <div className="placeholder">
                <div className="placeholder__icon">&#x1F514;</div>
                <div className="placeholder__text">
                  {isDirectMode ? 'Not available in Direct Mode' : (backendUp ? 'Notification delivery' : 'Backend unavailable')}
                </div>
                <div className="placeholder__subtext">
                  {isDirectMode
                    ? 'Notification channels are operated by the webtool backend.'
                    : 'ZeroMQ, Webhook, and Agent notification channel status.'}
                </div>
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
