import { useQueryClient } from '@tanstack/react-query';
import {
  directAgentsQueryKey,
  directProbeQueryKey,
  useDirectServiceProbe,
  useInvalidateDirectQueries,
  type DirectProbeResult,
} from '@/api/direct/hooks';
import { useIsDirectMode } from '@/hooks/useConnectionMode';
import { useFormatTimestamp } from '@/store/visualizationStore';
import { CertificateImportGuidance } from './CertificateImportGuidance';

const SERVICE_LABELS: Record<string, string> = {
  verifier: 'Keylime Verifier',
  registrar: 'Keylime Registrar',
};

/**
 * FR-108: rendered across the app in Direct Mode. When a probe fails it
 * shows the failing URL with a retry affordance, marks previously fetched
 * data as stale with its last-success timestamp, and offers client
 * certificate guidance for TLS-style failures (FR-107). Recovery is
 * automatic through the 1-second probes, which clear this banner and the
 * stale marking on the next success.
 */
export function DirectConnectivityBanner() {
  const isDirectMode = useIsDirectMode();
  const verifierProbe = useDirectServiceProbe('verifier');
  const registrarProbe = useDirectServiceProbe('registrar');
  const retry = useInvalidateDirectQueries();
  const queryClient = useQueryClient();
  const fmtTs = useFormatTimestamp();

  if (!isDirectMode) return null;

  const failedProbes = [verifierProbe.data, registrarProbe.data].filter(isProbeDown);
  if (failedProbes.length === 0) return null;

  const fleetState = queryClient.getQueryState(directAgentsQueryKey());
  const lastSuccessAt = fleetState?.dataUpdatedAt ?? 0;
  const hasFleetData = lastSuccessAt > 0;

  return (
    <div className="direct-banner" role="alert" aria-label="Direct Mode connectivity error">
      <div className="direct-banner__content">
        <div className="direct-banner__title">
          Cannot reach {failedProbes.map((probe) => SERVICE_LABELS[probe.service]).join(' and ')}
        </div>
        {hasFleetData && (
          <div className="direct-banner__stale">
            Data shown below may be stale — last successful update: {fmtTs(lastSuccessAt)}
          </div>
        )}
        {failedProbes.map((probe) => (
          <div key={probe.service} className="direct-banner__detail">
            {probe.url}
            {probe.errorMessage ? ` — ${probe.errorMessage}` : ''}
          </div>
        ))}
        {failedProbes.some((probe) => probe.networkFailure || probe.url.startsWith('https')) && (
          <CertificateImportGuidance />
        )}
      </div>
      <button
        type="button"
        onClick={() => {
          retry();
          queryClient.invalidateQueries({ queryKey: directProbeQueryKey('verifier') });
          queryClient.invalidateQueries({ queryKey: directProbeQueryKey('registrar') });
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

function isProbeDown(probe: DirectProbeResult | undefined): probe is DirectProbeResult {
  return probe?.status === 'down';
}
