import { useState, useMemo } from 'react';
import { useQuery, keepPreviousData } from '@tanstack/react-query';
import {
  PieChart, Pie, Cell, Legend, ResponsiveContainer,
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip,
} from 'recharts';
import { KpiCard } from '@/components/common/KpiCard';
import { AgentStateChart } from '@/components/common/AgentStateChart';
import { attestationsApi } from '@/api/attestations';
import { agentsApi } from '@/api/agents';
import { alertsApi } from '@/api/alerts';
import { computeFleetKpis, type FleetKpis } from '@/api/direct/mapper';
import { useDirectAgentFleet } from '@/api/direct/hooks';
import { useConnectionMode } from '@/hooks/useConnectionMode';
import { useOutletContext, useNavigate } from 'react-router';
import { useFormatTimestamp } from '@/store/visualizationStore';
import { humanizeLabel } from '@/utils/humanize';
import { extractApiErrorMessage } from '@/utils/apiError';
import { ATTESTED_STATES, FAILED_STATES, TIMEOUT_STATES } from '@/constants/agentStates';
import type { Alert } from '@/types';
import {
  ALERT_SEVERITY_COLORS, ALERT_TYPE_COLORS, ALERT_STATE_COLORS, ALERT_FALLBACK_COLOR,
  ATTESTATION_COLORS,
} from '@/constants/colors';
import { createPieLabelRenderer } from '@/utils/pieLabel';

type AlertChartDimension = 'severity' | 'type' | 'state';

const ALERT_COLOR_MAPS: Record<AlertChartDimension, Record<string, string>> = {
  severity: ALERT_SEVERITY_COLORS,
  type: ALERT_TYPE_COLORS,
  state: ALERT_STATE_COLORS,
};

export function Dashboard() {
  const { timeRange } = useOutletContext<{ timeRange: string }>();
  const navigate = useNavigate();
  const fmtTs = useFormatTimestamp();
  const { isDirectMode, isBackendMode } = useConnectionMode();

  const directFleet = useDirectAgentFleet();
  const directKpis = useMemo<FleetKpis | null>(
    () => (isDirectMode && directFleet.data ? computeFleetKpis(directFleet.data) : null),
    [isDirectMode, directFleet.data],
  );

  const { data: agents } = useQuery({
    queryKey: ['agents', 'dashboard'],
    queryFn: () => agentsApi.list({ per_page: 100 }),
    select: (res) => res.data,
    placeholderData: keepPreviousData,
    enabled: isBackendMode,
  });

  const { data: attestationSummary } = useQuery({
    queryKey: ['attestations', 'summary', timeRange],
    queryFn: () => attestationsApi.summary(timeRange),
    select: (res) => res.data,
    placeholderData: keepPreviousData,
    enabled: isBackendMode,
  });

  const {
    data: attestationTimeline,
    isError: timelineLoadFailed,
    refetch: refetchTimeline,
  } = useQuery({
    queryKey: ['attestations', 'timeline', timeRange],
    queryFn: () => attestationsApi.timeline(timeRange),
    select: (res) => res.data,
    placeholderData: keepPreviousData,
    enabled: isBackendMode,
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

  const { data: alertSummary } = useQuery({
    queryKey: ['alerts', 'summary'],
    queryFn: () => alertsApi.summary(),
    select: (res) => res.data,
    placeholderData: keepPreviousData,
    enabled: isBackendMode,
  });

  const {
    data: alertsData,
    isError: alertsLoadFailed,
    error: alertsError,
    refetch: refetchAlerts,
    dataUpdatedAt: alertsDataUpdatedAt,
  } = useQuery({
    queryKey: ['alerts', 'dashboard'],
    queryFn: () => alertsApi.list({ page_size: 100 }),
    select: (res) => res.data,
    placeholderData: keepPreviousData,
    enabled: isBackendMode,
  });

  const [alertChartDimension, setAlertChartDimension] = useState<AlertChartDimension>('severity');

  const agentItems = useMemo(
    () => Array.isArray(agents?.items) ? agents.items : Array.isArray(agents) ? agents : [],
    [agents]
  );

  const agentAttestation = useMemo(() => {
    // States are canonical (agentsApi boundary / direct mapper), and the
    // retry states count as attesting with their base states (FR-104).
    const attested = agentItems.filter((a) => ATTESTED_STATES.has(a.state));
    if (attested.length === 0) return null;
    const failedCount = attested.filter((a) => FAILED_STATES.has(a.state)).length;
    const timedOutCount = attested.filter((a) => TIMEOUT_STATES.has(a.state)).length;
    const successRate = ((attested.length - failedCount - timedOutCount) / attested.length) * 100;
    return { successRate, failedCount, timedOutCount };
  }, [agentItems]);

  const alertItems: Alert[] = useMemo(
    () => Array.isArray(alertsData?.items) ? alertsData.items : Array.isArray(alertsData) ? alertsData : [],
    [alertsData]
  );

  const alertChartData = useMemo(() => {
    const counts = new Map<string, number>();
    for (const alert of alertItems) {
      const key = alert[alertChartDimension] ?? 'unknown';
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    return Array.from(counts.entries()).map(([name, value]) => ({ name, value }));
  }, [alertItems, alertChartDimension]);

  return (
    <div>
      <div className="page-header">
        <h1 className="page-header__title">Fleet Overview</h1>
        <p className="page-header__subtitle">
          Real-time Keylime attestation monitoring dashboard
        </p>
      </div>

      <div className="kpi-grid">
        <KpiCard
          title="Total Agents"
          value={isDirectMode ? (directKpis?.totalAgents ?? '--') : (agents?.total_items ?? (agentItems.length || '--'))}
          variant="default"
          linkTo="/agents"
        />
        <KpiCard
          title="Attestation Success Rate"
          value={
            isDirectMode
              ? (directKpis?.successRate != null
                ? `${directKpis.successRate === 100 ? '100.0' : directKpis.successRate.toFixed(2)}%`
                : '--')
              : attestationSummary?.success_rate != null
                ? `${attestationSummary.success_rate === 100 ? '100.0' : attestationSummary.success_rate.toFixed(2)}%`
                : agentAttestation
                  ? `${agentAttestation.successRate === 100 ? '100.0' : agentAttestation.successRate.toFixed(2)}%`
                  : '--'
          }
          variant="success"
          linkTo={isDirectMode ? undefined : '/attestations'}
          subtitle={isDirectMode ? 'computed client-side from the Verifier agent list' : undefined}
        />
        <KpiCard
          title="Failed Attestations"
          value={isDirectMode ? (directKpis?.failedCount ?? '--') : (attestationSummary?.total_failed ?? agentAttestation?.failedCount ?? '--')}
          variant="danger"
          subtitle={isDirectMode ? 'agents currently in a failed state' : `in last ${timeRange}`}
          // Backend Mode counts attestation *records* in the range, so the
          // drill-down is Attestation Analytics filtered to genuine
          // failures (FR-084 maps attestation analytics KPIs there);
          // Direct Mode counts *currently* failed agents, so it drills
          // into the filtered fleet list.
          linkTo={isDirectMode ? '/agents?state=FAILED,INVALID_QUOTE,TENANT_FAILED,FAIL' : '/attestations?result=failed'}
        />
        <KpiCard
          title="Timed-Out Attestations"
          value={isDirectMode ? (directKpis?.timedOutCount ?? '--') : (attestationSummary?.total_timed_out ?? agentAttestation?.timedOutCount ?? '--')}
          variant="warning"
          subtitle={isDirectMode ? 'agents currently in the timeout state' : `in last ${timeRange}`}
          linkTo={isDirectMode ? '/agents?state=TIMEOUT' : '/attestations?result=timed_out'}
        />
        <KpiCard
          title="Urgent Alerts"
          value={isDirectMode ? '--' : (alertSummary?.active_alerts ?? '--')}
          variant="warning"
          subtitle={isDirectMode ? 'not available in Direct Mode' : `${alertSummary?.active_critical ?? 0} active critical, ${alertSummary != null ? alertSummary.active_alerts - alertSummary.active_critical : 0} active warnings`}
          linkTo={isDirectMode ? undefined : '/alerts'}
        />
      </div>

      <div className="charts-row">
      <div className="section">
        <h2 className="section__title">Agent State Distribution</h2>
        <AgentStateChart />
      </div>

      <div className="section">
        {isDirectMode ? (
          <>
            <h2 className="section__title">Alert Distribution</h2>
            <div className="placeholder">
              <div className="placeholder__icon">&#x26A0;</div>
              <div className="placeholder__text">Alert analytics unavailable in Direct Mode</div>
              <div className="placeholder__subtext">
                Alert ingestion and lifecycle management require the webtool backend.
              </div>
            </div>
          </>
        ) : (
          <>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
          <h2 className="section__title" style={{ margin: 0 }}>Alert Distribution</h2>
          <div role="group" aria-label="Alert chart dimension" style={{ display: 'flex', gap: '4px' }}>
            {(['severity', 'type', 'state'] as AlertChartDimension[]).map((dim) => (
              <button
                key={dim}
                onClick={() => setAlertChartDimension(dim)}
                style={{
                  padding: '6px 14px',
                  fontSize: '13px',
                  fontWeight: alertChartDimension === dim ? 600 : 400,
                  border: '1px solid var(--color-border)',
                  borderRadius: 'var(--radius-sm)',
                  background: alertChartDimension === dim ? 'var(--color-primary)' : 'var(--color-surface)',
                  color: alertChartDimension === dim ? '#fff' : 'var(--color-text)',
                  cursor: 'pointer',
                  textTransform: 'capitalize',
                }}
              >
                {dim}
              </button>
            ))}
          </div>
        </div>
        {alertsLoadFailed && alertChartData.length === 0 ? (
          <div className="placeholder">
            <div className="placeholder__icon">&#x26A0;</div>
            <div className="placeholder__text">Failed to load alert data</div>
            <div className="placeholder__subtext">
              {extractApiErrorMessage(alertsError, 'The alerts request failed.')}
            </div>
            <button
              type="button"
              onClick={() => { void refetchAlerts(); }}
              style={{
                marginTop: 12,
                padding: '6px 16px',
                fontSize: '13px',
                fontWeight: 600,
                border: '1px solid var(--color-border)',
                borderRadius: 'var(--radius-sm)',
                background: 'var(--color-surface)',
                color: 'var(--color-text)',
                cursor: 'pointer',
              }}
            >
              Retry
            </button>
          </div>
        ) : alertChartData.length > 0 ? (
          <>
          {alertsLoadFailed && (
            <div style={{ marginBottom: 8, fontSize: 13, color: 'var(--color-warning, #e8a317)' }}>
              Alert data may be stale — last successful update: {fmtTs(alertsDataUpdatedAt)}
            </div>
          )}
          <ResponsiveContainer width="100%" height={280}>
            <PieChart>
              <Pie
                data={alertChartData}
                cx="50%"
                cy="50%"
                outerRadius={90}
                innerRadius={45}
                dataKey="value"
                nameKey="name"
                isAnimationActive={false}
                label={createPieLabelRenderer({
                  colors: ALERT_COLOR_MAPS[alertChartDimension],
                  fallbackColor: ALERT_FALLBACK_COLOR,
                  onClick: (name) => navigate(`/alerts?${alertChartDimension}=${encodeURIComponent(name)}`),
                })}
                labelLine
                style={{ cursor: 'pointer' }}
                onClick={(_data, index) => {
                  const entry = alertChartData[index];
                  if (entry) {
                    navigate(`/alerts?${alertChartDimension}=${encodeURIComponent(entry.name)}`);
                  }
                }}
              >
                {alertChartData.map((entry) => (
                  <Cell
                    key={entry.name}
                    fill={ALERT_COLOR_MAPS[alertChartDimension][entry.name] ?? ALERT_FALLBACK_COLOR}
                  />
                ))}
              </Pie>
              <Legend
                formatter={(value: string) => (
                  <span style={{ cursor: 'pointer' }}>
                    {humanizeLabel(value)}
                  </span>
                )}
                onClick={() => navigate('/alerts')}
              />
            </PieChart>
          </ResponsiveContainer>
          </>
        ) : (
          <div className="placeholder">
            <div className="placeholder__icon">&#x25EF;</div>
            <div className="placeholder__text">No alert data to display</div>
          </div>
        )}
          </>
        )}
      </div>
      </div>

      <div className="section">
        {isDirectMode ? (
          <>
            <h2 className="section__title">Attestation Success Rate ({timeRange})</h2>
            <div className="placeholder">
              <div className="placeholder__icon">&#x1F4CA;</div>
              <div className="placeholder__text">No attestation history in Direct Mode</div>
              <div className="placeholder__subtext">
                Attestation history is recorded by the webtool backend; Direct Mode shows
                only the Verifier's live snapshot.
              </div>
            </div>
          </>
        ) : (
          <>
        <h2 className="section__title">Attestation Success Rate ({timeRange})</h2>
        {timelineData.length > 0 ? (
          <ResponsiveContainer width="100%" height={280}>
            <BarChart data={timelineData}>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--color-border)" />
              <XAxis dataKey="label" fontSize={11} tick={{ fill: 'var(--color-text-secondary)' }} />
              <YAxis fontSize={11} tick={{ fill: 'var(--color-text-secondary)' }} />
              <Tooltip
                contentStyle={{
                  background: 'var(--color-surface)',
                  border: '1px solid var(--color-border)',
                  borderRadius: 'var(--radius-sm)',
                  color: 'var(--color-text)',
                }}
              />
              <Bar dataKey="successful" name="Successful" fill={ATTESTATION_COLORS.successful} stackId="a" />
              <Bar dataKey="failed" name="Failed" fill={ATTESTATION_COLORS.failed} stackId="a" />
              <Bar dataKey="timed_out" name="Timed Out" fill={ATTESTATION_COLORS.timed_out} stackId="a" />
              <Legend />
            </BarChart>
          </ResponsiveContainer>
        ) : timelineLoadFailed ? (
          <div className="placeholder">
            <div className="placeholder__icon">&#x26A0;</div>
            <div className="placeholder__text">Failed to load attestation timeline</div>
            <div className="placeholder__subtext">
              The timeline request failed. Data may be incomplete while services are unreachable.
            </div>
            <button
              type="button"
              onClick={() => { void refetchTimeline(); }}
              style={{
                marginTop: 12,
                padding: '6px 16px',
                fontSize: '13px',
                fontWeight: 600,
                border: '1px solid var(--color-border)',
                borderRadius: 'var(--radius-sm)',
                background: 'var(--color-surface)',
                color: 'var(--color-text)',
                cursor: 'pointer',
              }}
            >
              Retry
            </button>
          </div>
        ) : (
          <div className="placeholder">
            <div className="placeholder__icon">&#x1F4CA;</div>
            <div className="placeholder__text">No attestation timeline data</div>
            <div className="placeholder__subtext">
              Attestation history will appear here once the backend records pass/fail events.
            </div>
          </div>
        )}
          </>
        )}
      </div>
    </div>
  );
}
