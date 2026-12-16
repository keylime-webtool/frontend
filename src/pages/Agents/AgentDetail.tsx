import { useState } from 'react';
import { useParams, useNavigate, Link } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { StatusBadge } from '@/components/common/StatusBadge';
import { NotificationList } from '@/components/notifications/NotificationList';
import { useFormatTimestamp } from '@/store/visualizationStore';
import { agentsApi } from '@/api/agents';
import { notificationsApi } from '@/api/notifications';
import { useDirectAgentDetail, useDirectRegistrarAgent } from '@/api/direct/hooks';
import { DirectAgentActions } from './DirectAgentActions';
import { AgentActions } from './AgentActions';
import { useConnectionMode } from '@/hooks/useConnectionMode';
import { useMarkNotificationRead } from '@/hooks/useMarkNotificationRead';
import { useAuth } from '@/hooks/useAuth';
import { agentStateLabel } from '@/constants/keylimeStates';
import { agentStateVariant } from '@/constants/agentStateVariants';
import { humanizeLabel } from '@/utils/humanize';
import { keylimeSeverityLabel } from '@/utils/notificationDisplay';
import type { Certificate, CertificateType, NotificationRecord } from '@/types';

interface AgentDetail {
  id: string;
  ip: string;
  port: number | null;
  state: string;
  attestation_mode?: string;
  severity_level?: number | null;
  last_event_id?: string | null;
  [key: string]: unknown;
}

const BACKEND_TABS = ['TPM Policy', 'IMA Log', 'Boot Log', 'Certificates', 'Timeline', 'Raw Data'] as const;
/** FR-104: Direct Mode offers the Verifier snapshot plus Registrar identity — no backend history tabs. */
const DIRECT_TABS = ['TPM Policy', 'Registrar Identity'] as const;
type Tab = (typeof BACKEND_TABS)[number] | (typeof DIRECT_TABS)[number];

export function AgentDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { isDirectMode, isBackendMode } = useConnectionMode();
  const activeTabValues = isDirectMode ? DIRECT_TABS : BACKEND_TABS;
  const [activeTab, setActiveTab] = useState<Tab>('TPM Policy');

  const backendQuery = useQuery({
    queryKey: ['agent', id],
    queryFn: () => agentsApi.get(id!),
    select: (res) => res.data as unknown as AgentDetail,
    enabled: isBackendMode && !!id,
  });

  const directQuery = useDirectAgentDetail(id ?? '');

  const agent: AgentDetail | null | undefined = isDirectMode
    ? directQuery.data
    : backendQuery.data;
  const isLoading = isDirectMode ? directQuery.isLoading : backendQuery.isLoading;
  const loadError = isDirectMode ? directQuery.error : backendQuery.error;

  if (isLoading) {
    return (
      <div className="placeholder">
        <div className="placeholder__text">Loading agent details...</div>
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="placeholder">
        <div className="placeholder__text">Failed to load agent details</div>
        <div className="placeholder__subtext" style={{ color: 'var(--color-danger, #ea4335)' }}>
          {(loadError as Error).message}
        </div>
        <div className="placeholder__subtext">
          {isDirectMode
            ? 'Check the Verifier URL, its reachability, and your client certificate in Settings.'
            : 'Could not reach the backend. Check Settings and Integrations.'}
        </div>
      </div>
    );
  }

  if (!agent) {
    return (
      <div className="placeholder">
        <div className="placeholder__text">Agent not found</div>
      </div>
    );
  }

  return (
    <div>
      <div className="page-header" style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
        <button
          onClick={() => navigate('/agents')}
          style={{
            background: 'none',
            border: '1px solid var(--color-border)',
            borderRadius: 'var(--radius-sm)',
            padding: '6px 12px',
            fontSize: '14px',
            color: 'var(--color-text)',
          }}
          aria-label="Back to agents list"
        >
          &larr; Back
        </button>
        <div>
          <h1 className="page-header__title" style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            <span style={{ fontFamily: 'monospace', fontSize: '20px' }}>{agent.id ?? id}</span>
            <StatusBadge label={agentStateLabel(agent.state)} variant={agentStateVariant(agent.state)} />
          </h1>
          <p className="page-header__subtitle">
            {agent.ip}:{agent.port}
            {isDirectMode
              ? ' · direct Verifier connection'
              : ` · ${agent.attestation_mode} mode`}
          </p>
        </div>
      </div>

      <FailureEventOverview severityLevel={agent.severity_level} lastEventId={agent.last_event_id} />

      {isDirectMode && <DirectAgentActions agentId={id!} />}

      {!isDirectMode && <AgentActions agentId={id!} />}

      {!isDirectMode && <RecentNotifications agentId={id!} />}

      <div className="tabs" role="tablist">
        {activeTabValues.map((tab) => (
          <button
            key={tab}
            role="tab"
            aria-selected={activeTab === tab}
            className={`tab${activeTab === tab ? ' tab--active' : ''}`}
            onClick={() => setActiveTab(tab)}
          >
            {tab}
          </button>
        ))}
      </div>

      <div className="section">
        <TabContent tab={activeTab} agentId={id!} agent={agent} />
      </div>
    </div>
  );
}

function FailureEventOverview({
  severityLevel,
  lastEventId,
}: {
  severityLevel?: number | null;
  lastEventId?: string | null;
}) {
  const severityLabel = keylimeSeverityLabel(severityLevel);

  return (
    <div className="section" style={{ marginBottom: '20px' }}>
      <h3 className="section__title">Last Failure Event</h3>
      <div className="cert-detail__grid">
        <div className="cert-detail__field">
          <div className="cert-detail__label">Severity</div>
          <div className="cert-detail__value">{severityLabel ?? '—'}</div>
        </div>
        <div className="cert-detail__field">
          <div className="cert-detail__label">Event</div>
          <div className="cert-detail__value cert-detail__value--mono">{lastEventId ?? '—'}</div>
        </div>
      </div>
    </div>
  );
}

function RecentNotifications({ agentId }: { agentId: string }) {
  const { canWrite } = useAuth();
  const markRead = useMarkNotificationRead();

  const { data } = useQuery({
    queryKey: ['notifications', 'agent', agentId],
    queryFn: () => notificationsApi.list({ agent_id: agentId }),
    select: (res) => res.data,
  });

  const notifications = data?.items ?? [];
  const handleMarkRead = canWrite()
    ? (notification: NotificationRecord) => markRead.mutate(notification.id)
    : undefined;

  return (
    <div className="section" style={{ marginBottom: '20px' }}>
      <h3 className="section__title">Recent Notifications</h3>
      <NotificationList notifications={notifications} onMarkRead={handleMarkRead} />
    </div>
  );
}

function TabContent({
  tab,
  agentId,
  agent,
}: { tab: Tab; agentId: string; agent: AgentDetail }) {
  switch (tab) {
    case 'Timeline':
      return <TimelineTab agentId={agentId} />;
    case 'TPM Policy':
      return <TpmPolicyTab tpmPolicy={agent.tpm_policy as string | null | undefined} />;
    case 'IMA Log':
      return <ImaTab agentId={agentId} />;
    case 'Boot Log':
      return <BootLogTab agentId={agentId} />;
    case 'Certificates':
      return <CertsTab agentId={agentId} />;
    case 'Raw Data':
      return <RawTab agentId={agentId} />;
    case 'Registrar Identity':
      return <RegistrarIdentityTab agentId={agentId} />;
  }
}

/** Direct Mode: identity data straight from the Registrar (FR-104). */
function RegistrarIdentityTab({ agentId }: { agentId: string }) {
  const fmtTs = useFormatTimestamp();
  const registrarQuery = useDirectRegistrarAgent(agentId);
  const registration = registrarQuery.data;

  if (registrarQuery.isLoading) {
    return (
      <div className="placeholder">
        <div className="placeholder__text">Loading Registrar identity...</div>
      </div>
    );
  }

  if (registrarQuery.error || !registration) {
    const notFound = registrarQuery.error == null;
    return (
      <div className="placeholder">
        <div className="placeholder__icon">&#x1F511;</div>
        <div className="placeholder__text">
          {notFound ? 'No Registrar registration found' : 'Registrar is unreachable'}
        </div>
        <div className="placeholder__subtext">
          {notFound
            ? 'This agent has no registration record on the Registrar.'
            : (registrarQuery.error as Error).message}
        </div>
      </div>
    );
  }

  const fields: { label: string; value: string | null; mono?: boolean }[] = [
    { label: 'IP', value: registration.ip ?? null },
    { label: 'Port', value: registration.port != null ? String(registration.port) : null },
    { label: 'Registration count', value: registration.regcount != null ? String(registration.regcount) : null },
    { label: 'EK TPM', value: registration.ek_tpm ?? null, mono: true },
    { label: 'EK certificate', value: registration.ekcert ?? null, mono: true },
    { label: 'AK (AIK) TPM', value: registration.aik_tpm ?? null, mono: true },
    { label: 'mTLS certificate', value: registration.mtls_cert ?? null, mono: true },
  ];

  return (
    <div>
      <h3 className="section__title">Registrar Identity</h3>
      <div className="cert-detail__grid">
        {fields.map((field) => (
          <div className="cert-detail__field" key={field.label}>
            <div className="cert-detail__label">{field.label}</div>
            <div className={`cert-detail__value${field.mono ? ' cert-detail__value--mono' : ''}`}>
              {field.value ?? '—'}
            </div>
          </div>
        ))}
      </div>
      {registrarQuery.dataUpdatedAt !== 0 && (
        <p style={{ fontSize: '12px', color: 'var(--color-text-secondary)' }}>
          Data last updated {fmtTs(registrarQuery.dataUpdatedAt)}
        </p>
      )}
    </div>
  );
}

interface TimelineEvent {
  timestamp: string;
  event: string;
  detail: string;
}

const EVENT_VARIANTS: Record<string, 'success' | 'warning' | 'danger' | 'info' | 'neutral'> = {
  attestation_success: 'success',
  attestation_failed: 'danger',
  registered: 'info',
  first_attestation: 'info',
};

function TimelineTab({ agentId }: { agentId: string }) {
  const fmtTs = useFormatTimestamp();
  const { data } = useQuery({
    queryKey: ['agent', agentId, 'timeline'],
    queryFn: () => agentsApi.timeline(agentId),
    select: (res) => res.data,
  });

  const events: TimelineEvent[] = Array.isArray(data) ? data as unknown as TimelineEvent[] : [];

  return (
    <div>
      <h3 className="section__title">Attestation Timeline</h3>
      {events.length > 0 ? (
        <div className="data-table__wrapper">
          <table className="data-table">
            <thead>
              <tr>
                <th className="data-table__th">Timestamp</th>
                <th className="data-table__th">Event</th>
                <th className="data-table__th">Detail</th>
              </tr>
            </thead>
            <tbody>
              {events.map((ev, i) => (
                <tr key={i} className="data-table__row">
                  <td className="data-table__td" style={{ fontFamily: 'monospace', fontSize: '12px', whiteSpace: 'nowrap' }}>
                    {fmtTs(ev.timestamp)}
                  </td>
                  <td className="data-table__td">
                    <StatusBadge
                      label={humanizeLabel(ev.event)}
                      variant={EVENT_VARIANTS[ev.event]}
                    />
                  </td>
                  <td className="data-table__td">{ev.detail}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="placeholder">
          <div className="placeholder__icon">&#x1F4C8;</div>
          <div className="placeholder__text">No attestation timeline data</div>
          <div className="placeholder__subtext">
            Attestation history will appear here once events are recorded for this agent.
          </div>
        </div>
      )}
    </div>
  );
}

function TpmPolicyTab({ tpmPolicy }: { tpmPolicy: string | null | undefined }) {
  // tpm_policy is a JSON string like: {"0": ["0xhash..."], "mask": "0x1"}
  let parsed: Record<string, unknown> | null = null;
  if (tpmPolicy) {
    try {
      parsed = JSON.parse(tpmPolicy);
    } catch {
      // invalid JSON — show raw
    }
  }

  if (!parsed) {
    return (
      <div>
        <h3 className="section__title">TPM Policy</h3>
        {tpmPolicy ? (
          <pre style={{
            background: 'var(--color-bg)',
            color: 'var(--color-text)',
            padding: '16px',
            borderRadius: 'var(--radius-sm)',
            fontSize: '13px',
            fontFamily: 'monospace',
          }}>
            {tpmPolicy}
          </pre>
        ) : (
          <div className="placeholder">
            <div className="placeholder__text">No TPM policy configured</div>
            <div className="placeholder__subtext">
              This agent does not have a TPM policy with expected PCR values.
            </div>
          </div>
        )}
      </div>
    );
  }

  const mask = parsed.mask as string | undefined;
  const pcrEntries = Object.entries(parsed)
    .filter(([key]) => key !== 'mask')
    .sort(([a], [b]) => Number(a) - Number(b));

  return (
    <div>
      <h3 className="section__title">TPM Policy</h3>
      {mask && (
        <p style={{ fontSize: '14px', color: 'var(--color-text-secondary)', marginBottom: '12px' }}>
          PCR mask: <strong style={{ fontFamily: 'monospace' }}>{mask}</strong>
        </p>
      )}
      {pcrEntries.length > 0 ? (
        <table className="data-table" style={{ border: '1px solid var(--color-border)', borderRadius: 'var(--radius-sm)' }}>
          <thead>
            <tr>
              <th className="data-table__th">PCR Index</th>
              <th className="data-table__th">Expected Values</th>
            </tr>
          </thead>
          <tbody>
            {pcrEntries.map(([idx, values]) => (
              <tr key={idx}>
                <td className="data-table__td">{idx}</td>
                <td className="data-table__td" style={{ fontFamily: 'monospace', fontSize: '12px', wordBreak: 'break-all' }}>
                  {Array.isArray(values) ? values.join(', ') : String(values)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <div className="placeholder">
          <div className="placeholder__text">No PCR entries in policy</div>
        </div>
      )}
    </div>
  );
}

function ImaTab({ agentId }: { agentId: string }) {
  const { data } = useQuery({
    queryKey: ['agent', agentId, 'ima'],
    queryFn: () => agentsApi.imaLog(agentId),
    select: (res) => res.data,
  });

  const entries = data?.entries ?? [];

  return (
    <div>
      <h3 className="section__title">IMA Log ({entries.length} entries)</h3>
      {entries.length > 0 ? (
        <div className="data-table__wrapper">
          <table className="data-table">
            <thead>
              <tr>
                <th className="data-table__th">PCR</th>
                <th className="data-table__th">Template</th>
                <th className="data-table__th">File</th>
                <th className="data-table__th">Hash</th>
              </tr>
            </thead>
            <tbody>
              {entries.map((entry, i) => (
                <tr key={i} className="data-table__row">
                  <td className="data-table__td">{entry.pcr}</td>
                  <td className="data-table__td" style={{ fontFamily: 'monospace', fontSize: '12px' }}>{entry.template_name}</td>
                  <td className="data-table__td">{entry.filename}</td>
                  <td className="data-table__td" style={{ fontFamily: 'monospace', fontSize: '11px', wordBreak: 'break-all' }}>{entry.filedata_hash}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="placeholder">
          <div className="placeholder__text">No IMA log entries</div>
        </div>
      )}
    </div>
  );
}

function BootLogTab({ agentId }: { agentId: string }) {
  const { data } = useQuery({
    queryKey: ['agent', agentId, 'bootlog'],
    queryFn: () => agentsApi.bootLog(agentId),
    select: (res) => res.data,
  });

  const entries = data?.entries ?? [];

  return (
    <div>
      <h3 className="section__title">Boot Log ({entries.length} entries)</h3>
      {entries.length > 0 ? (
        <div className="data-table__wrapper">
          <table className="data-table">
            <thead>
              <tr>
                <th className="data-table__th">PCR</th>
                <th className="data-table__th">Event Type</th>
                <th className="data-table__th">Event Data</th>
                <th className="data-table__th">Digest</th>
              </tr>
            </thead>
            <tbody>
              {entries.map((entry, i) => (
                <tr key={i} className="data-table__row">
                  <td className="data-table__td">{entry.pcr}</td>
                  <td className="data-table__td" style={{ fontFamily: 'monospace', fontSize: '12px' }}>{entry.event_type}</td>
                  <td className="data-table__td">{entry.event_data}</td>
                  <td className="data-table__td" style={{ fontFamily: 'monospace', fontSize: '11px', wordBreak: 'break-all' }}>{entry.digest}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="placeholder">
          <div className="placeholder__text">No boot log entries</div>
        </div>
      )}
    </div>
  );
}

const CERT_TYPE_LABELS: Record<CertificateType, string> = {
  ek: 'EK Certificate',
  ak: 'AK Certificate',
  mtls: 'mTLS Certificate',
};

const CERT_DISPLAY_ORDER: CertificateType[] = ['ek', 'ak', 'mtls'];

function daysRemaining(notAfter: string): number {
  const diff = new Date(notAfter).getTime() - Date.now();
  return Math.max(0, Math.ceil(diff / (1000 * 60 * 60 * 24)));
}

function countdownClass(days: number): string {
  if (days <= 1) return 'cert-card__countdown--danger';
  if (days <= 7) return 'cert-card__countdown--critical';
  if (days <= 30) return 'cert-card__countdown--warning';
  return 'cert-card__countdown--ok';
}

function CertsTab({ agentId }: { agentId: string }) {
  const fmtTs = useFormatTimestamp();

  const { data } = useQuery({
    queryKey: ['agent', agentId, 'certs'],
    queryFn: () => agentsApi.certificates(agentId),
    select: (res) => res.data,
  });

  const certs: Certificate[] = Array.isArray(data) ? (data as Certificate[]) : [];

  const grouped = certs.reduce<Record<string, Certificate[]>>((acc, cert) => {
    (acc[cert.type] ??= []).push(cert);
    return acc;
  }, {});

  if (certs.length === 0) {
    return (
      <div>
        <h3 className="section__title">Certificates</h3>
        <div className="placeholder">
          <div className="placeholder__icon">&#x1F512;</div>
          <div className="placeholder__text">No certificates found</div>
          <div className="placeholder__subtext">
            EK, AK, and mTLS certificates will appear here when available.
          </div>
        </div>
      </div>
    );
  }

  return (
    <div>
      <h3 className="section__title">Certificates</h3>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: '16px' }}>
        {CERT_DISPLAY_ORDER.map((type) => {
          const typeCerts = grouped[type];
          if (!typeCerts?.length) return null;
          return typeCerts.map((cert) => {
            const days = daysRemaining(cert.not_after);
            return (
              <Link
                key={cert.id}
                to={`/certificates/${cert.id}`}
                className="cert-card"
                style={{ textDecoration: 'none', color: 'inherit' }}
                aria-label={`${CERT_TYPE_LABELS[type]} - ${days} days remaining`}
              >
                <div className="cert-card__header">
                  <StatusBadge label={cert.type.toUpperCase()} variant="info" />
                  <StatusBadge label={cert.expiry_category} />
                </div>
                <div style={{ fontSize: '14px', fontWeight: 500, color: 'var(--color-text)', marginBottom: '4px' }}>
                  {CERT_TYPE_LABELS[type]}
                </div>
                <div style={{ fontSize: '12px', color: 'var(--color-text-secondary)', fontFamily: 'monospace', marginBottom: '4px' }}>
                  {cert.subject_dn}
                </div>
                <div style={{ fontSize: '12px', color: 'var(--color-text-secondary)', marginBottom: '8px' }}>
                  Issuer: {cert.issuer_dn}
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ fontSize: '12px', color: 'var(--color-text-secondary)' }}>
                    Expires: {fmtTs(cert.not_after)}
                  </span>
                  <span className={`cert-card__countdown ${countdownClass(days)}`}>
                    {days === 0 ? 'Expired' : `${days}d remaining`}
                  </span>
                </div>
              </Link>
            );
          });
        })}
      </div>
    </div>
  );
}

const RAW_SOURCES = ['combined', 'backend', 'registrar', 'verifier'] as const;
type RawSource = (typeof RAW_SOURCES)[number];

const RAW_SOURCE_LABELS: Record<RawSource, string> = {
  combined: 'All',
  backend: 'Backend',
  registrar: 'Registrar',
  verifier: 'Verifier',
};

function RawTab({ agentId }: { agentId: string }) {
  const [source, setSource] = useState<RawSource>('combined');
  const [copied, setCopied] = useState(false);

  const { data, isLoading } = useQuery({
    queryKey: ['agent', agentId, 'raw', source],
    queryFn: () => agentsApi.raw(agentId, source === 'combined' ? undefined : source),
    select: (res) => res.data,
  });

  const handleCopy = () => {
    const text = data ? JSON.stringify(data, null, 2) : '';
    navigator.clipboard.writeText(text).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  };

  return (
    <div style={{ minWidth: 0 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '12px', flexWrap: 'wrap', gap: '8px' }}>
        <h3 className="section__title" style={{ margin: 0 }}>Raw Data</h3>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexShrink: 0 }}>
          <div style={{
            display: 'inline-flex',
            border: '1px solid var(--color-border)',
            borderRadius: 'var(--radius-sm)',
            overflow: 'hidden',
          }}>
            {RAW_SOURCES.map((s, i) => (
              <button
                key={s}
                onClick={() => setSource(s)}
                style={{
                  padding: '5px 14px',
                  fontSize: '12px',
                  fontWeight: source === s ? 600 : 400,
                  border: 'none',
                  borderLeft: i > 0 ? '1px solid var(--color-border)' : 'none',
                  background: source === s ? 'var(--color-primary)' : 'var(--color-surface)',
                  color: source === s ? 'white' : 'var(--color-text-secondary)',
                  cursor: 'pointer',
                }}
              >
                {RAW_SOURCE_LABELS[s]}
              </button>
            ))}
          </div>
          <button
            onClick={handleCopy}
            disabled={!data || isLoading}
            title={copied ? 'Copied!' : 'Copy to clipboard'}
            aria-label={copied ? 'Copied to clipboard' : 'Copy raw data to clipboard'}
            style={{
              padding: '5px 10px',
              fontSize: '14px',
              border: '1px solid var(--color-border)',
              borderRadius: 'var(--radius-sm)',
              background: copied ? 'var(--color-success, #34a853)' : 'var(--color-surface)',
              color: copied ? '#fff' : 'var(--color-text-secondary)',
              cursor: data && !isLoading ? 'pointer' : 'not-allowed',
              opacity: data && !isLoading ? 1 : 0.5,
              transition: 'background 0.15s, color 0.15s',
            }}
          >
            {copied ? '\u2713' : '\u2398'}
          </button>
        </div>
      </div>
      <pre
        style={{
          background: 'var(--color-bg)',
          color: 'var(--color-text)',
          padding: '16px',
          borderRadius: 'var(--radius-sm)',
          overflow: 'auto',
          fontSize: '13px',
          fontFamily: 'monospace',
          maxHeight: '600px',
          whiteSpace: 'pre-wrap',
          wordBreak: 'break-all',
        }}
      >
        {isLoading ? 'Loading...' : data ? JSON.stringify(data, null, 2) : 'No data available'}
      </pre>
    </div>
  );
}
