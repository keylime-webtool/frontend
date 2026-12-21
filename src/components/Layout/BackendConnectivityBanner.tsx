import { useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import '../common/common.css';
import { getBackendUrl } from '@/api/client';
import { useBackendHealth } from '@/hooks/useBackendHealth';
import { useIsDirectMode } from '@/hooks/useConnectionMode';
import { useWebSocketConnected } from '@/store/wsConnectionStore';
import { useFormatTimestamp } from '@/store/visualizationStore';
import type { IntegrationService } from '@/types';

/** How long the notifications socket must stay down before the banner mentions it. */
export const WS_DISCONNECT_NOTICE_DELAY_MS = 5000;

const SERVICE_LABELS: Record<string, string> = {
  'keylime-verifier': 'Keylime Verifier',
  verifier: 'Keylime Verifier',
  'keylime-registrar': 'Keylime Registrar',
  registrar: 'Keylime Registrar',
  'keylime-webtool-backend': 'Webtool Backend',
  backend: 'Webtool Backend',
};

interface UnreachableService {
  label: string;
  endpoint: string;
}

function serviceLabel(name: string): string {
  return SERVICE_LABELS[name.toLowerCase()] ?? name;
}

/** Sustained-disconnect gate: brief reconnect flaps must not flash UI. */
function useSustainedWsDisconnect(isDisconnected: boolean): boolean {
  const [noticeTimerFired, setNoticeTimerFired] = useState(false);
  useEffect(() => {
    if (!isDisconnected) {
      return undefined;
    }
    const timer = setTimeout(() => setNoticeTimerFired(true), WS_DISCONNECT_NOTICE_DELAY_MS);
    return () => {
      clearTimeout(timer);
      setNoticeTimerFired(false);
    };
  }, [isDisconnected]);
  return isDisconnected && noticeTimerFired;
}

function buildUnreachableServices(
  backendDown: boolean,
  downServices: IntegrationService[],
): UnreachableService[] {
  const unreachable: UnreachableService[] = [];
  if (backendDown) {
    unreachable.push({ label: 'Webtool Backend', endpoint: getBackendUrl() });
  }
  for (const service of downServices) {
    unreachable.push({ label: serviceLabel(service.name), endpoint: service.endpoint });
  }
  return unreachable;
}

/**
 * Backend-mode counterpart of the Direct Mode connectivity banner
 * (FR-108): rendered across the app whenever the webtool backend or a
 * monitored Keylime service is unreachable, naming each failing service
 * with its endpoint. Driven by the shared FR-077 health polls, so it
 * appears and clears automatically with the same 1-second cadence as
 * the sidebar indicator (FR-081) and Integrations page. Also surfaces a
 * sustained notifications-WebSocket disconnect (polling continues, so
 * data keeps refreshing; only live push is affected).
 */
export function BackendConnectivityBanner() {
  const isDirectMode = useIsDirectMode();
  const { backendDown, backendUp, backendUpdatedAt, downServices, servicesUpdatedAt } =
    useBackendHealth();
  const wsConnected = useWebSocketConnected();
  const queryClient = useQueryClient();
  const fmtTs = useFormatTimestamp();

  const allHealthy = backendUp && downServices.length === 0;
  const latestHealthyPollAt = Math.max(backendUpdatedAt, servicesUpdatedAt);
  const [lastHealthyAt, setLastHealthyAt] = useState(0);
  if (allHealthy && latestHealthyPollAt > lastHealthyAt) {
    setLastHealthyAt(latestHealthyPollAt);
  }

  const showWsNotice = useSustainedWsDisconnect(wsConnected === false && !isDirectMode);

  if (isDirectMode) return null;

  const unreachable = buildUnreachableServices(backendDown, downServices);
  if (unreachable.length === 0 && !showWsNotice) return null;

  const title =
    unreachable.length > 0
      ? `Cannot reach ${unreachable.map((service) => service.label).join(' and ')}`
      : 'Live updates disconnected';

  return (
    <div className="backend-banner" role="alert" aria-label="Backend connectivity error">
      <div className="backend-banner__content">
        <div className="backend-banner__title">{title}</div>
        {unreachable.length > 0 && lastHealthyAt > 0 && (
          <div className="backend-banner__stale">
            Data shown below may be stale — last connected: {fmtTs(lastHealthyAt)}
          </div>
        )}
        {showWsNotice && (
          <div className="backend-banner__stale">
            Live notification updates disconnected — reconnecting. Polling continues.
          </div>
        )}
        {unreachable.map((service) => (
          <div key={service.label} className="backend-banner__detail">
            {service.endpoint}
          </div>
        ))}
      </div>
      <button
        type="button"
        onClick={() => {
          void queryClient.invalidateQueries({ queryKey: ['integrations'] });
        }}
        style={{
          padding: '6px 16px',
          fontSize: '13px',
          fontWeight: 600,
          border: '1px solid var(--color-border)',
          borderRadius: 'var(--radius-sm)',
          background: 'var(--color-surface)',
          color: 'var(--color-text)',
          cursor: 'pointer',
          whiteSpace: 'nowrap',
        }}
      >
        Retry
      </button>
    </div>
  );
}
