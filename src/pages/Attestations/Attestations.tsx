import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useOutletContext, useSearchParams, Link } from 'react-router';
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer,
} from 'recharts';
import { KpiCard } from '@/components/common/KpiCard';
import { StatusBadge } from '@/components/common/StatusBadge';
import { attestationsApi } from '@/api/attestations';
import { useFormatTimestamp } from '@/store/visualizationStore';
import { humanizeLabel } from '@/utils/humanize';
import { ATTESTATION_COLORS } from '@/constants/colors';
import type { StoredAttestationRecord } from '@/types';

interface FailureEvent {
  agent_id: string;
  detail: string;
  failure_type: string;
  severity: string;
  timestamp: string;
}

const RECORD_ITEM_STYLE: React.CSSProperties = {
  display: 'flex',
  justifyContent: 'space-between',
  alignItems: 'center',
  gap: '12px',
  padding: '8px 0',
  borderBottom: '1px solid var(--color-border)',
  flexWrap: 'wrap',
};

/**
 * Drill-down filter semantics mirroring the backend's `query_counts`:
 * failed = success=0 AND failure_type != 'TIMEOUT' (NULL included);
 * timed_out = failure_type = 'TIMEOUT'. The "Failed" and "Timed-Out"
 * KPI cards toggle one of these via ?result= (FR-110), and the same
 * cards on the Dashboard deep-link here with the filter pre-applied.
 */
type AttestationResultFilter = 'failed' | 'timed_out';

function normalizeResultFilter(raw: string | null): AttestationResultFilter | null {
  if (raw === 'failed' || raw === 'timed_out') return raw;
  return null;
}

function failureTypeMatchesResult(failureType: string | null | undefined, result: string | null): boolean {
  const normalized = failureType?.trim().toUpperCase() ?? null;
  if (result === 'failed') return normalized !== 'TIMEOUT';
  if (result === 'timed_out') return normalized === 'TIMEOUT';
  return true;
}

function matchesResultFilter(record: StoredAttestationRecord, result: string | null): boolean {
  return failureTypeMatchesResult(record.failure_type, result);
}

export function Attestations() {
  const { timeRange } = useOutletContext<{ timeRange: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const resultFilter = normalizeResultFilter(searchParams.get('result'));
  const fmtTs = useFormatTimestamp();

  // FR-110: the URL is the single source of truth for the result filter,
  // so the "Failed"/"Timed Out" KPI cards are mutually exclusive toggles
  // and deep links/reloads preserve the active filter for free.
  const toggleResultFilter = (filter: AttestationResultFilter) => {
    const next = resultFilter === filter ? null : filter;
    setSearchParams((previous) => {
      const params = new URLSearchParams(previous);
      if (next) params.set('result', next);
      else params.delete('result');
      return params;
    });
  };

  const { data: summary } = useQuery({
    queryKey: ['attestations', 'summary', timeRange],
    queryFn: () => attestationsApi.summary(timeRange),
    select: (res) => res.data,
  });

  const { data: failures } = useQuery({
    queryKey: ['attestations', 'failures', timeRange],
    queryFn: () => attestationsApi.failures(timeRange),
    select: (res) => res.data,
  });

  const { data: failedRecords } = useQuery({
    queryKey: ['attestations', 'records', timeRange],
    queryFn: () => attestationsApi.list(timeRange),
    select: (res) => res.data,
  });

  const filteredRecords = useMemo(() => {
    const records = Array.isArray(failedRecords) ? failedRecords : [];
    return records.filter((record) => matchesResultFilter(record, resultFilter));
  }, [failedRecords, resultFilter]);

  // The Failure Categorization list comes from the same stored records
  // (GET /attestations/failures) and must honor the same drill-down
  // filter, otherwise a "Failed" click still shows timeout entries.
  const filteredFailures = useMemo(() => {
    const events = (Array.isArray(failures) ? failures : []) as unknown as FailureEvent[];
    return events.filter((event) => failureTypeMatchesResult(event.failure_type, resultFilter));
  }, [failures, resultFilter]);

  const recordsTitle = resultFilter === 'timed_out'
    ? 'Timed-Out Attestation Records'
    : 'Failed Attestation Records';
  const recordsEmptyText = resultFilter === 'timed_out'
    ? 'No timed-out attestations recorded in this range'
    : 'No failed attestations recorded in this range';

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

  return (
    <div>
      <div className="page-header">
        <h1 className="page-header__title">Attestation Analytics</h1>
        <p className="page-header__subtitle">Analyze attestation patterns, failures, and root causes</p>
      </div>

      <div className="kpi-grid">
        <KpiCard
          title="Successful"
          value={summary?.total_successful ?? '--'}
          variant="success"
        />
        <KpiCard
          title="Failed"
          value={summary?.total_failed ?? '--'}
          variant="danger"
          active={resultFilter === 'failed'}
          onClick={() => toggleResultFilter('failed')}
        />
        <KpiCard
          title="Timed Out"
          value={summary?.total_timed_out ?? '--'}
          variant="warning"
          active={resultFilter === 'timed_out'}
          onClick={() => toggleResultFilter('timed_out')}
        />
        <KpiCard
          title="Avg Latency"
          value={summary?.average_latency_ms != null ? `${summary.average_latency_ms}ms` : '--'}
        />
        <KpiCard
          title="Success Rate"
          value={summary?.success_rate != null ? `${summary.success_rate === 100 ? '100.0' : summary.success_rate.toFixed(2)}%` : '--'}
          variant="success"
        />
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '24px' }}>
        <div className="section">
          <h2 className="section__title">Failure Categorization</h2>
          {filteredFailures.length > 0 ? (
            <ul style={{ listStyle: 'none', padding: 0 }}>
              {filteredFailures.map((f, i) => (
                <li key={f.agent_id + i} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '8px 0', borderBottom: '1px solid var(--color-border)' }}>
                  <div>
                    <div style={{ fontWeight: 500 }}>{humanizeLabel(f.failure_type)}</div>
                    <div style={{ fontSize: '12px', color: 'var(--color-text-secondary)' }}>{f.detail ?? ''}</div>
                    <Link to={`/agents/${f.agent_id}`} style={{ fontSize: '11px', color: 'var(--color-primary)', fontFamily: 'monospace', textDecoration: 'none' }}>{f.agent_id}</Link>
                  </div>
                  <StatusBadge label={f.severity} />
                </li>
              ))}
            </ul>
          ) : (
            <div className="placeholder">
              <div className="placeholder__icon">&#x1F4CA;</div>
              <div className="placeholder__text">
                {resultFilter === 'timed_out' ? 'No timed-out failures recorded' : 'No failures recorded'}
              </div>
            </div>
          )}
        </div>

        <div className="section">
          <h2 className="section__title">Hourly Volume</h2>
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
                {/* FR-110: a result filter keeps only the matching series
                    (red for failed, orange for timed-out). */}
                {!resultFilter && <Bar dataKey="successful" name="Successful" fill={ATTESTATION_COLORS.successful} stackId="a" />}
                {resultFilter !== 'timed_out' && <Bar dataKey="failed" name="Failed" fill={ATTESTATION_COLORS.failed} stackId="a" />}
                {resultFilter !== 'failed' && <Bar dataKey="timed_out" name="Timed Out" fill={ATTESTATION_COLORS.timed_out} stackId="a" />}
                <Legend />
              </BarChart>
            </ResponsiveContainer>
          ) : (
            <div className="placeholder">
              <div className="placeholder__icon">&#x1F4CA;</div>
              <div className="placeholder__text">Attestation volume bar chart</div>
              <div className="placeholder__subtext">
                Hourly attestation counts with pass/fail stacking.
              </div>
            </div>
          )}
        </div>
      </div>

      <div className="section">
        <h2 className="section__title">{recordsTitle}</h2>
        {filteredRecords.length > 0 ? (
          <ul style={{ listStyle: 'none', padding: 0 }}>
            {filteredRecords.map((record) => (
              <li key={record.id} style={RECORD_ITEM_STYLE}>
                <div>
                  <Link
                    to={`/agents/${record.agent_id}`}
                    style={{ fontSize: '12px', color: 'var(--color-primary)', fontFamily: 'monospace', textDecoration: 'none' }}
                  >
                    {record.agent_id}
                  </Link>
                  <div style={{ fontWeight: 500 }}>
                    {humanizeLabel((record.failure_type ?? 'unknown').toLowerCase())}
                  </div>
                  <div style={{ fontSize: '12px', color: 'var(--color-text-secondary)' }}>
                    {record.failure_reason ?? ''}
                  </div>
                </div>
                <span style={{ fontSize: '12px', color: 'var(--color-text-secondary)' }}>
                  {fmtTs(record.timestamp)}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <div className="placeholder">
            <div className="placeholder__icon">&#x26A0;</div>
            <div className="placeholder__text">{recordsEmptyText}</div>
            <div className="placeholder__subtext">
              Attestation results are recorded by the backend observation loop.
            </div>
          </div>
        )}
      </div>

      <div className="section">
        <h2 className="section__title">Correlated Incidents</h2>
        <div className="placeholder">
          <div className="placeholder__icon">&#x1F50D;</div>
          <div className="placeholder__text">Root cause analysis</div>
          <div className="placeholder__subtext">
            Correlated failure incidents with suggested root causes and one-click policy rollback.
          </div>
        </div>
      </div>
    </div>
  );
}
