import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { StatusBadge } from '@/components/common/StatusBadge';
import { performanceApi } from '@/api/performance';
import { settingsApi, type KeylimeSettings } from '@/api/settings';
import { getBackendUrl } from '@/api/client';
import { detectEnvMode, type EnvMode } from '@/utils/envMode';
import { useVisualizationStore } from '@/store/visualizationStore';
import { TopologyView } from './TopologyView';
import type { IntegrationService } from '@/types';

export function Integrations() {
  const viewMode = useVisualizationStore((s) => s.integrationsViewMode);
  const setViewMode = useVisualizationStore((s) => s.setIntegrationsViewMode);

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
    enabled: backendUp,
  });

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

  return (
    <div>
      <div className="page-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
        <div>
          <h1 className="page-header__title">Integrations</h1>
          <p className="page-header__subtitle">Backend service connectivity and health monitoring</p>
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
          {backendLoading ? (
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

          <div className="section" style={{ opacity: backendUp ? 1 : 0.5 }}>
            <h2 className="section__title">Core Services</h2>
            {!backendUp ? (
              <div className="placeholder">
                <div className="placeholder__text">Backend unavailable</div>
                <div className="placeholder__subtext">
                  Core service status requires a connection to the webtool backend.
                </div>
              </div>
            ) : isLoading ? (
              <div className="placeholder">
                <div className="placeholder__text">Loading service status...</div>
              </div>
            ) : (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: '16px' }}>
                {serviceList.map((svc: IntegrationService) => (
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
                {serviceList.length === 0 && (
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
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '24px', opacity: backendUp ? 1 : 0.5 }}>
            <div className="section">
              <h2 className="section__title">Attestation Backends</h2>
              <div className="placeholder">
                <div className="placeholder__icon">&#x1F4E6;</div>
                <div className="placeholder__text">{backendUp ? 'Durable backends' : 'Backend unavailable'}</div>
                <div className="placeholder__subtext">
                  Rekor, Redis, and RFC 3161 TSA status with connection state and latency.
                </div>
              </div>
            </div>

            <div className="section">
              <h2 className="section__title">Notification Channels</h2>
              <div className="placeholder">
                <div className="placeholder__icon">&#x1F514;</div>
                <div className="placeholder__text">{backendUp ? 'Notification delivery' : 'Backend unavailable'}</div>
                <div className="placeholder__subtext">
                  ZeroMQ, Webhook, and Agent notification channel status.
                </div>
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
