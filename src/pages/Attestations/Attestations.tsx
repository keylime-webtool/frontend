import { useCallback, useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient, keepPreviousData } from '@tanstack/react-query';
import { useOutletContext, useSearchParams, Link } from 'react-router';
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer,
} from 'recharts';
import { KpiCard } from '@/components/common/KpiCard';
import { ListPagination } from '@/components/common/ListPagination';
import { StatusBadge } from '@/components/common/StatusBadge';
import { attestationsApi } from '@/api/attestations';
import { useAuth } from '@/hooks/useAuth';
import {
  useFormatTimestamp,
  useVisualizationStore,
  FAILURE_PAGE_SIZE_OPTIONS,
  DEFAULT_FAILURE_PAGE_SIZE,
  isFailurePageSizeOption,
  LIST_PAGE_SIZE_OPTIONS,
  DEFAULT_LIST_PAGE_SIZE,
  isListPageSizeOption,
} from '@/store/visualizationStore';
import { humanizeLabel } from '@/utils/humanize';
import { ATTESTATION_COLORS } from '@/constants/colors';
import { extractApiErrorMessage } from '@/utils/apiError';
import type { AttestationResultFilter, Incident } from '@/types';

const SELECT_STYLE: React.CSSProperties = {
  padding: '8px 12px',
  border: '1px solid var(--color-border)',
  borderRadius: 'var(--radius-sm)',
  fontSize: '14px',
  color: 'var(--color-text)',
  background: 'var(--color-surface)',
};

const SHOW_ALL_BUTTON_STYLE: React.CSSProperties = {
  padding: '8px 16px',
  fontSize: '14px',
  fontWeight: 500,
  border: '1px solid var(--color-border)',
  borderRadius: 'var(--radius-sm)',
  background: 'var(--color-surface)',
  color: 'var(--color-text)',
  cursor: 'pointer',
};

const ROLLBACK_BUTTON_STYLE: React.CSSProperties = {
  padding: '6px 12px',
  fontSize: '12px',
  fontWeight: 600,
  border: '1px solid var(--color-primary)',
  borderRadius: 'var(--radius-sm)',
  background: 'var(--color-primary)',
  color: '#fff',
  cursor: 'pointer',
  whiteSpace: 'nowrap',
};

const ROLLBACK_BUTTON_DISABLED_STYLE: React.CSSProperties = {
  ...ROLLBACK_BUTTON_STYLE,
  opacity: 0.6,
  cursor: 'not-allowed',
};

const HOURLY_VOLUME_PANEL_STYLE: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
};

const HOURLY_VOLUME_CHART_WRAPPER_STYLE: React.CSSProperties = {
  flex: 1,
  display: 'flex',
  flexDirection: 'column',
  justifyContent: 'center',
  minHeight: 0,
};

const CORRELATION_TYPE_OPTIONS: readonly string[] = ['Temporal', 'Causal', 'Topological', 'PolicyLinked'] as const;

function normalizePage(raw: string | null): number {
  const parsed = Number(raw);
  return Number.isInteger(parsed) && parsed >= 1 ? parsed : 1;
}

function normalizePageSize(raw: string | null, persisted: number): number {
  const parsed = Number(raw);
  if (isFailurePageSizeOption(parsed)) return parsed;
  return isFailurePageSizeOption(persisted) ? persisted : DEFAULT_FAILURE_PAGE_SIZE;
}

function normalizeResultFilter(raw: string | null): AttestationResultFilter | null {
  if (raw === 'failed' || raw === 'timed_out') return raw;
  return null;
}

function normalizeIncidentPage(raw: string | null): number {
  const parsed = Number(raw);
  return Number.isInteger(parsed) && parsed >= 1 ? parsed : 1;
}

function normalizeIncidentPageSize(raw: string | null, persisted: number): number {
  const parsed = Number(raw);
  if (isListPageSizeOption(parsed)) return parsed;
  return isListPageSizeOption(persisted) ? persisted : DEFAULT_LIST_PAGE_SIZE;
}

function normalizeCorrelationType(raw: string | null): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const found = CORRELATION_TYPE_OPTIONS.find((opt) => opt.toLowerCase() === trimmed.toLowerCase() || opt === trimmed);
  return found ?? null;
}

function getIncidentDisplayFields(incident: Incident & Record<string, unknown>) {
  const failureType = (incident.failure_type as string) ?? '';
  const correlationType = (incident.correlation_type as string) ?? '';
  const severity = (incident.severity as string) ?? '';
  const status = (incident.status as string) ?? '';
  const affectedAgents = Array.isArray(incident.affected_agents) ? incident.affected_agents as string[] : [];
  const failureCount = typeof incident.failure_count === 'number' ? incident.failure_count : typeof (incident as Record<string, unknown>).count === 'number' ? (incident as Record<string, unknown>).count as number : affectedAgents.length;
  const rootCause = (incident.root_cause as string) ?? (incident as Record<string, unknown>).root_cause_suggestion as string ?? 'Unknown — manual investigation required';
  const recommendedAction = incident.recommended_action as string | undefined;
  const auditLink = incident.audit_link as string | undefined;
  const createdAt = (incident.created_at as string) ?? (incident as Record<string, unknown>).first_seen as string ?? '';
  const updatedAt = (incident.updated_at as string) ?? (incident as Record<string, unknown>).last_seen as string ?? '';
  const orphan = Boolean((incident as Incident).orphan);
  return { failureType, correlationType, severity, status, affectedAgents, failureCount, rootCause, recommendedAction, auditLink, createdAt, updatedAt, orphan };
}

export function Attestations() {
  const { timeRange } = useOutletContext<{ timeRange: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const resultFilter = normalizeResultFilter(searchParams.get('result'));
  const page = normalizePage(searchParams.get('page'));
  const setFailureListPageSize = useVisualizationStore((s) => s.setFailureListPageSize);
  const persistedPageSize = useVisualizationStore((s) => s.failureListPageSize);
  const pageSize = normalizePageSize(searchParams.get('page_size'), persistedPageSize);
  const fmtTs = useFormatTimestamp();
  const { canWrite } = useAuth();
  const queryClient = useQueryClient();
  const [rollbackError, setRollbackError] = useState<string | null>(null);

  const incidentPage = normalizeIncidentPage(searchParams.get('incident_page'));
  const setIncidentListPageSize = useVisualizationStore((s) => s.setIncidentListPageSize);
  const persistedIncidentPageSize = useVisualizationStore((s) => s.incidentListPageSize);
  const incidentPageSize = normalizeIncidentPageSize(searchParams.get('incident_page_size'), persistedIncidentPageSize);
  const correlationTypeFilter = normalizeCorrelationType(searchParams.get('correlation_type'));
  const includeOrphans = searchParams.get('include_orphans') === 'true';

  const goToPage = useCallback((nextPage: number) => {
    setSearchParams((previous) => {
      const params = new URLSearchParams(previous);
      if (nextPage > 1) params.set('page', String(nextPage));
      else params.delete('page');
      return params;
    });
  }, [setSearchParams]);

  const changePageSize = useCallback((nextPageSize: number) => {
    setFailureListPageSize(nextPageSize);
    setSearchParams((previous) => {
      const params = new URLSearchParams(previous);
      if (nextPageSize === DEFAULT_FAILURE_PAGE_SIZE) params.delete('page_size');
      else params.set('page_size', String(nextPageSize));
      params.delete('page');
      return params;
    });
  }, [setFailureListPageSize, setSearchParams]);

  const toggleResultFilter = useCallback((filter: AttestationResultFilter) => {
    setSearchParams((previous) => {
      const params = new URLSearchParams(previous);
      if (resultFilter === filter) params.delete('result');
      else params.set('result', filter);
      params.delete('page');
      return params;
    });
  }, [setSearchParams, resultFilter]);

  const clearResultFilter = useCallback(() => {
    setSearchParams((previous) => {
      const params = new URLSearchParams(previous);
      params.delete('result');
      params.delete('page');
      return params;
    });
  }, [setSearchParams]);

  const goToIncidentPage = useCallback((nextPage: number) => {
    setSearchParams((previous) => {
      const params = new URLSearchParams(previous);
      if (nextPage > 1) params.set('incident_page', String(nextPage));
      else params.delete('incident_page');
      return params;
    });
  }, [setSearchParams]);

  const changeIncidentPageSize = useCallback((nextPageSize: number) => {
    setIncidentListPageSize(nextPageSize);
    setSearchParams((previous) => {
      const params = new URLSearchParams(previous);
      if (nextPageSize === DEFAULT_LIST_PAGE_SIZE) params.delete('incident_page_size');
      else params.set('incident_page_size', String(nextPageSize));
      params.delete('incident_page');
      return params;
    });
  }, [setIncidentListPageSize, setSearchParams]);

  const setCorrelationType = useCallback((value: string) => {
    setSearchParams((previous) => {
      const params = new URLSearchParams(previous);
      if (value) params.set('correlation_type', value);
      else params.delete('correlation_type');
      params.delete('incident_page');
      return params;
    });
  }, [setSearchParams]);

  const { data: summary } = useQuery({
    queryKey: ['attestations', 'summary', timeRange],
    queryFn: () => attestationsApi.summary(timeRange),
    select: (res) => res.data,
  });

  const {
    data: failurePage,
    isLoading: failuresLoading,
    isError: failuresError,
  } = useQuery({
    queryKey: ['attestations', 'failures', timeRange, resultFilter, page, pageSize],
    queryFn: () => attestationsApi.failures(timeRange, {
      page,
      page_size: pageSize,
      result: resultFilter ?? undefined,
    }),
    select: (res) => res.data,
  });

  const failureItems = failurePage?.items ?? [];

  useEffect(() => {
    if (!failurePage || failurePage.total_items === 0) return;
    if (failurePage.page > failurePage.total_pages) {
      goToPage(Math.max(1, failurePage.total_pages));
    }
  }, [failurePage, goToPage]);

  const { data: attestationTimeline } = useQuery({
    queryKey: ['attestations', 'timeline', timeRange],
    queryFn: () => attestationsApi.timeline(timeRange),
    select: (res) => res.data,
  });

  const timelineData = useMemo(() => {
    const raw = Array.isArray(attestationTimeline) ? attestationTimeline : [];
    return raw.map((point) => ({
      ...point,
      label: fmtTs(point.hour, {
        month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit',
      }),
    }));
  }, [attestationTimeline, fmtTs]);

  const {
    data: incidentPageData,
    isLoading: incidentsLoading,
    isError: incidentsError,
    error: incidentsErrorObj,
    refetch: refetchIncidents,
  } = useQuery({
    queryKey: ['attestations', 'incidents', incidentPage, incidentPageSize, correlationTypeFilter, includeOrphans],
    queryFn: () => attestationsApi.listIncidents({
      page: incidentPage,
      page_size: incidentPageSize,
      correlation_type: correlationTypeFilter ?? undefined,
      include_orphans: includeOrphans || undefined,
    }),
    select: (res) => res.data,
    placeholderData: keepPreviousData,
  });

  const incidentItems = incidentPageData?.items ?? [];

  useEffect(() => {
    if (!incidentPageData || incidentPageData.total_items === 0) return;
    if (incidentPageData.page > incidentPageData.total_pages) {
      goToIncidentPage(Math.max(1, incidentPageData.total_pages));
    }
  }, [incidentPageData, goToIncidentPage]);

  const rollbackMutation = useMutation({
    mutationFn: (incidentId: string) => attestationsApi.rollbackPolicy(incidentId),
    onSuccess: () => {
      setRollbackError(null);
      void queryClient.invalidateQueries({ queryKey: ['attestations', 'incidents'] });
    },
    onError: (error: unknown) => {
      const message = (error as { response?: { data?: { error?: { message?: string } } } })?.response?.data?.error?.message
        ?? (error as Error)?.message
        ?? 'Rollback failed';
      setRollbackError(message);
    },
  });

  return (
    <div>
      <div
        className="page-header"
        style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '16px' }}
      >
        <div>
          <h1 className="page-header__title">Attestation Analytics</h1>
          <p className="page-header__subtitle">Analyze attestation patterns, failures, and root causes</p>
        </div>
        {resultFilter && (
          <button type="button" onClick={clearResultFilter} style={SHOW_ALL_BUTTON_STYLE}>
            Show All
          </button>
        )}
      </div>

      <div className="kpi-grid">
        <KpiCard title="Successful" value={summary?.total_successful ?? '--'} variant="success" />
        <KpiCard title="Failed" value={summary?.total_failed ?? '--'} variant="danger" active={resultFilter === 'failed'} onClick={() => toggleResultFilter('failed')} />
        <KpiCard title="Timed Out" value={summary?.total_timed_out ?? '--'} variant="warning" active={resultFilter === 'timed_out'} onClick={() => toggleResultFilter('timed_out')} />
        <KpiCard title="Avg Latency" value={summary?.average_latency_ms != null ? `${summary.average_latency_ms}ms` : '--'} />
        <KpiCard title="Success Rate" value={summary?.success_rate != null ? `${summary.success_rate === 100 ? '100.0' : summary.success_rate.toFixed(2)}%` : '--'} variant="success" />
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '24px' }}>
        <div className="section">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', flexWrap: 'wrap', gap: '12px' }}>
            <h2 className="section__title" style={{ marginBottom: 0 }}>Failures</h2>
            <select aria-label="Entries per page" value={pageSize} onChange={(e) => changePageSize(Number(e.target.value))} style={SELECT_STYLE}>
              {FAILURE_PAGE_SIZE_OPTIONS.map((size) => (<option key={size} value={size}>{size} / page</option>))}
            </select>
          </div>
          {failuresLoading ? (
            <div className="placeholder"><div className="placeholder__text">Loading failures...</div></div>
          ) : failuresError ? (
            <div className="placeholder">
              <div className="placeholder__text">Failed to load failures</div>
              <div className="placeholder__subtext" style={{ color: 'var(--color-danger, #ea4335)' }}>Could not reach the Keylime services. Check Settings and Integrations.</div>
            </div>
          ) : failureItems.length > 0 ? (
            <>
              <ul style={{ listStyle: 'none', padding: 0, marginTop: '16px' }}>
                {failureItems.map((f, i) => (
                  <li key={f.agent_id + i} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '8px 0', borderBottom: '1px solid var(--color-border)' }}>
                    <div>
                      <div style={{ fontWeight: 500 }}>{humanizeLabel(f.failure_type)}</div>
                      <div style={{ fontSize: '12px', color: 'var(--color-text-secondary)' }}>{f.detail ?? ''}</div>
                      <Link to={`/agents/${f.agent_id}`} style={{ fontSize: '11px', color: 'var(--color-primary)', fontFamily: 'monospace', textDecoration: 'none' }}>{f.agent_id}</Link>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                      <span style={{ fontSize: '12px', color: 'var(--color-text-secondary)' }}>{fmtTs(f.timestamp)}</span>
                      <StatusBadge label={f.severity} />
                    </div>
                  </li>
                ))}
              </ul>
              {failurePage && <ListPagination page={failurePage.page} pageSize={failurePage.page_size} totalItems={failurePage.total_items} totalPages={failurePage.total_pages} onPageChange={goToPage} itemLabel="failures" />}
            </>
          ) : (
            <div className="placeholder"><div className="placeholder__icon">&#x1F4CA;</div><div className="placeholder__text">No failures for the selected period</div></div>
          )}
        </div>

        <div className="section" style={HOURLY_VOLUME_PANEL_STYLE}>
          <h2 className="section__title">Hourly Volume</h2>
          <div style={HOURLY_VOLUME_CHART_WRAPPER_STYLE}>
            {timelineData.length > 0 ? (
              <ResponsiveContainer width="100%" height={280}>
                <BarChart data={timelineData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--color-border)" />
                  <XAxis dataKey="label" fontSize={11} tick={{ fill: 'var(--color-text-secondary)' }} />
                  <YAxis fontSize={11} tick={{ fill: 'var(--color-text-secondary)' }} />
                  <Tooltip contentStyle={{ background: 'var(--color-surface)', border: '1px solid var(--color-border)', borderRadius: 'var(--radius-sm)', color: 'var(--color-text)' }} />
                  {!resultFilter && <Bar dataKey="successful" name="Successful" fill={ATTESTATION_COLORS.successful} stackId="a" />}
                  {resultFilter !== 'timed_out' && <Bar dataKey="failed" name="Failed" fill={ATTESTATION_COLORS.failed} stackId="a" />}
                  {resultFilter !== 'failed' && <Bar dataKey="timed_out" name="Timed Out" fill={ATTESTATION_COLORS.timed_out} stackId="a" />}
                  <Legend />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <div className="placeholder"><div className="placeholder__icon">&#x1F4CA;</div><div className="placeholder__text">Attestation volume bar chart</div><div className="placeholder__subtext">Hourly attestation counts with pass/fail stacking.</div></div>
            )}
          </div>
        </div>
      </div>

      <div className="section">
        <h2 className="section__title">Correlated Incidents</h2>
        <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap', marginBottom: '16px' }}>
          <select aria-label="Filter by correlation type" value={correlationTypeFilter ?? ''} onChange={(e) => setCorrelationType(e.target.value)} style={SELECT_STYLE}>
            <option value="">All correlation types</option>
            {CORRELATION_TYPE_OPTIONS.map((opt) => (<option key={opt} value={opt}>{humanizeLabel(opt)}</option>))}
          </select>
          <select aria-label="Incident entries per page" value={incidentPageSize} onChange={(e) => changeIncidentPageSize(Number(e.target.value))} style={SELECT_STYLE}>
            {LIST_PAGE_SIZE_OPTIONS.map((size) => (<option key={size} value={size}>{size} / page</option>))}
          </select>
        </div>

        {incidentsLoading ? (
          <div className="placeholder"><div className="placeholder__text">Loading incidents...</div></div>
        ) : incidentsError && incidentItems.length === 0 ? (
          <div className="section placeholder" style={{ marginBottom: 0 }}>
            <div className="placeholder__icon">&#x26A0;</div>
            <div className="placeholder__text">Failed to load incidents</div>
            <div className="placeholder__subtext">{extractApiErrorMessage(incidentsErrorObj, 'The incidents request failed.')}</div>
            <button type="button" onClick={() => { void refetchIncidents(); }} style={{ marginTop: 12, padding: '6px 16px', fontSize: '13px', fontWeight: 600, border: '1px solid var(--color-border)', borderRadius: 'var(--radius-sm)', background: 'var(--color-surface)', color: 'var(--color-text)', cursor: 'pointer' }}>Retry</button>
          </div>
        ) : incidentItems.length > 0 ? (
          <>
            {rollbackError && (
              <div role="alert" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px', padding: '12px 16px', marginBottom: '16px', border: '1px solid var(--color-danger)', borderRadius: 'var(--radius-sm)', background: 'var(--color-surface)' }}>
                <span style={{ fontSize: '13px', color: 'var(--color-danger)' }}>{rollbackError}</span>
                <button onClick={() => setRollbackError(null)} aria-label="Dismiss error" style={{ border: 'none', background: 'transparent', color: 'var(--color-text)', cursor: 'pointer', fontSize: '14px' }}>&#x2715;</button>
              </div>
            )}
            <ul style={{ listStyle: 'none', padding: 0, margin: 0 }}>
              {incidentItems.map((raw) => {
                const incident = raw as Incident & Record<string, unknown>;
                const { failureType, correlationType, severity, status, affectedAgents, failureCount, rootCause, recommendedAction, auditLink, createdAt, updatedAt, orphan } = getIncidentDisplayFields(incident);
                return (
                  <li key={incident.id as string} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '16px', padding: '12px 0', borderBottom: '1px solid var(--color-border)' }}>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontWeight: 600, fontSize: '14px', display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
                        <span>{humanizeLabel(failureType)}</span>
                        <StatusBadge label={severity} />
                        <span style={{ fontWeight: 400, color: 'var(--color-text-secondary)' }}>{humanizeLabel(correlationType)} · {affectedAgents.length} {affectedAgents.length === 1 ? 'agent' : 'agents'} · {failureCount} {failureCount === 1 ? 'event' : 'events'}</span>
                        <StatusBadge label={status} />
                        {orphan && <span style={{ fontSize: '11px', padding: '2px 6px', borderRadius: '4px', background: 'var(--color-warning, #f9ab00)', color: '#000' }}>Orphan — agent not in fleet</span>}
                      </div>
                      <div style={{ fontSize: '13px', color: 'var(--color-text-secondary)', marginTop: '4px' }}>{rootCause}</div>
                      {recommendedAction && <div style={{ fontSize: '12px', color: 'var(--color-text)', marginTop: '4px' }}><strong>Action:</strong> {recommendedAction}</div>}
                      {auditLink && <div style={{ fontSize: '12px', marginTop: '4px' }}><a href={auditLink} target="_blank" rel="noopener noreferrer" style={{ color: 'var(--color-primary)' }}>Audit link</a></div>}
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginTop: '8px' }}>
                        {affectedAgents.map((agentId) => (
                          <Link key={agentId} to={`/agents/${agentId}`} style={{ fontSize: '11px', color: 'var(--color-primary)', fontFamily: 'monospace', textDecoration: 'none' }}>{agentId}</Link>
                        ))}
                      </div>
                      <div style={{ fontSize: '12px', color: 'var(--color-text-secondary)', marginTop: '6px' }}>
                        Created: {fmtTs(createdAt)} · Updated: {fmtTs(updatedAt)}
                      </div>
                      <div style={{ marginTop: '6px' }}>
                        {orphan ? (
                          <span style={{ fontSize: '12px', color: 'var(--color-text-secondary)', cursor: 'not-allowed' }} aria-disabled="true">View details</span>
                        ) : (
                          <Link to={`/attestations/incidents/${incident.id as string}`} style={{ fontSize: '12px', color: 'var(--color-primary)' }}>View details</Link>
                        )}
                      </div>
                    </div>
                    {canWrite() && (
                      <button type="button" onClick={() => rollbackMutation.mutate(incident.id as string)} disabled={orphan || (rollbackMutation.isPending && rollbackMutation.variables === (incident.id as string))} style={orphan || (rollbackMutation.isPending && rollbackMutation.variables === (incident.id as string)) ? ROLLBACK_BUTTON_DISABLED_STYLE : ROLLBACK_BUTTON_STYLE}>Rollback Policy</button>
                    )}
                  </li>
                );
              })}
            </ul>
            {incidentPageData && <ListPagination page={incidentPageData.page} pageSize={incidentPageData.page_size} totalItems={incidentPageData.total_items} totalPages={incidentPageData.total_pages} onPageChange={goToIncidentPage} itemLabel="incidents" />}
          </>
        ) : (
          <div className="placeholder"><div className="placeholder__icon">&#x1F50D;</div><div className="placeholder__text">No incidents recorded</div><div className="placeholder__subtext">Correlated failure incidents with suggested root causes and one-click policy rollback.</div></div>
        )}
      </div>
    </div>
  );
}
