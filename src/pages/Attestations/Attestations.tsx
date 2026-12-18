import { useCallback, useEffect, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useOutletContext, useSearchParams, Link } from 'react-router';
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer,
} from 'recharts';
import { KpiCard } from '@/components/common/KpiCard';
import { ListPagination } from '@/components/common/ListPagination';
import { StatusBadge } from '@/components/common/StatusBadge';
import { attestationsApi } from '@/api/attestations';
import { useFormatTimestamp } from '@/store/visualizationStore';
import { humanizeLabel } from '@/utils/humanize';
import { ATTESTATION_COLORS } from '@/constants/colors';
import type { AttestationFailure, AttestationResultFilter, PaginatedResponse, StoredAttestationRecord } from '@/types';

const RECORD_ITEM_STYLE: React.CSSProperties = {
  display: 'flex',
  justifyContent: 'space-between',
  alignItems: 'center',
  gap: '12px',
  padding: '8px 0',
  borderBottom: '1px solid var(--color-border)',
  flexWrap: 'wrap',
};

const SELECT_STYLE: React.CSSProperties = {
  padding: '8px 12px',
  border: '1px solid var(--color-border)',
  borderRadius: 'var(--radius-sm)',
  fontSize: '14px',
  color: 'var(--color-text)',
  background: 'var(--color-surface)',
};

/** FR-111 supported entries-per-page options; the backend caps at 100. */
const PAGE_SIZE_OPTIONS = [10, 25, 50, 100] as const;
const DEFAULT_FAILURE_PAGE_SIZE = 25;

function normalizePage(raw: string | null): number {
  const parsed = Number(raw);
  return Number.isInteger(parsed) && parsed >= 1 ? parsed : 1;
}

function normalizePageSize(raw: string | null): number {
  const parsed = Number(raw);
  return (PAGE_SIZE_OPTIONS as readonly number[]).includes(parsed) ? parsed : DEFAULT_FAILURE_PAGE_SIZE;
}

function normalizeResultFilter(raw: string | null): AttestationResultFilter | null {
  if (raw === 'failed' || raw === 'timed_out') return raw;
  return null;
}

/**
 * Drill-down filter semantics mirroring the backend's `query_counts`:
 * failed = success=0 AND failure_type != 'TIMEOUT' (NULL included);
 * timed_out = failure_type = 'TIMEOUT'. The "Failed" and "Timed-Out"
 * KPI cards toggle one of these via ?result= (FR-110), and the same
 * cards on the Dashboard deep-link here with the filter pre-applied.
 */
function failureTypeMatchesResult(failureType: string | null | undefined, result: string | null): boolean {
  const normalized = failureType?.trim().toUpperCase() ?? null;
  if (result === 'failed') return normalized !== 'TIMEOUT';
  if (result === 'timed_out') return normalized === 'TIMEOUT';
  return true;
}

function matchesResultFilter(record: StoredAttestationRecord, result: string | null): boolean {
  return failureTypeMatchesResult(record.failure_type, result);
}

/** FR-112 wrapper detection: pre-FR-112 backends still return a plain array. */
function isPaginatedFailures(data: unknown): data is PaginatedResponse<AttestationFailure> {
  return data != null && typeof data === 'object' && 'items' in data;
}

export function Attestations() {
  const { timeRange } = useOutletContext<{ timeRange: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const resultFilter = normalizeResultFilter(searchParams.get('result'));
  const page = normalizePage(searchParams.get('page'));
  const pageSize = normalizePageSize(searchParams.get('page_size'));
  const fmtTs = useFormatTimestamp();

  // FR-110/FR-111: the URL is the single source of truth for the result
  // filter and the failure-list pagination, so the KPI cards are mutually
  // exclusive toggles and deep links/reloads restore the exact view.
  const goToPage = useCallback((nextPage: number) => {
    setSearchParams((previous) => {
      const params = new URLSearchParams(previous);
      if (nextPage > 1) params.set('page', String(nextPage));
      else params.delete('page');
      return params;
    });
  }, [setSearchParams]);

  const changePageSize = useCallback((nextPageSize: number) => {
    setSearchParams((previous) => {
      const params = new URLSearchParams(previous);
      if (nextPageSize === DEFAULT_FAILURE_PAGE_SIZE) params.delete('page_size');
      else params.set('page_size', String(nextPageSize));
      params.delete('page');
      return params;
    });
  }, [setSearchParams]);

  const toggleResultFilter = useCallback((filter: AttestationResultFilter) => {
    setSearchParams((previous) => {
      const params = new URLSearchParams(previous);
      if (resultFilter === filter) params.delete('result');
      else params.set('result', filter);
      params.delete('page');
      return params;
    });
  }, [setSearchParams, resultFilter]);

  const { data: summary } = useQuery({
    queryKey: ['attestations', 'summary', timeRange],
    queryFn: () => attestationsApi.summary(timeRange),
    select: (res) => res.data,
  });

  // FR-111: server-side pagination — only the current page is fetched;
  // the result filter composes with the FR-110 toggle via `result`.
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

  const failurePageMeta = isPaginatedFailures(failurePage) ? failurePage : null;

  // Pre-FR-112 backend: GET /attestations/failures still returns every
  // failure as a plain array. Degrade to one client-filtered page
  // without pagination controls instead of crashing; the FR-112
  // wrapper takes over once the backend lands.
  const failureItems = useMemo(() => {
    if (failurePageMeta) return failurePageMeta.items;
    if (Array.isArray(failurePage)) {
      return (failurePage as AttestationFailure[]).filter((event) =>
        failureTypeMatchesResult(event.failure_type, resultFilter));
    }
    return [];
  }, [failurePageMeta, failurePage, resultFilter]);

  // FR-111: a deep link can request a page past the end after the data
  // shrank; the backend still reports the correct totals, so jump to
  // the last valid page instead of leaving a blank list.
  useEffect(() => {
    if (!failurePageMeta || failurePageMeta.total_items === 0) return;
    if (failurePageMeta.page > failurePageMeta.total_pages) {
      goToPage(Math.max(1, failurePageMeta.total_pages));
    }
  }, [failurePageMeta, goToPage]);

  const { data: failedRecords } = useQuery({
    queryKey: ['attestations', 'records', timeRange],
    queryFn: () => attestationsApi.list(timeRange),
    select: (res) => res.data,
  });

  const filteredRecords = useMemo(() => {
    const records = Array.isArray(failedRecords) ? failedRecords : [];
    return records.filter((record) => matchesResultFilter(record, resultFilter));
  }, [failedRecords, resultFilter]);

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
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', flexWrap: 'wrap', gap: '12px' }}>
            <h2 className="section__title" style={{ marginBottom: 0 }}>Failure Categorization</h2>
            <select
              aria-label="Entries per page"
              value={pageSize}
              onChange={(e) => changePageSize(Number(e.target.value))}
              style={SELECT_STYLE}
            >
              {PAGE_SIZE_OPTIONS.map((size) => (
                <option key={size} value={size}>{size} / page</option>
              ))}
            </select>
          </div>
          {failuresLoading ? (
            <div className="placeholder">
              <div className="placeholder__text">Loading failures...</div>
            </div>
          ) : failuresError ? (
            <div className="placeholder">
              <div className="placeholder__text">Failed to load failures</div>
              <div className="placeholder__subtext" style={{ color: 'var(--color-danger, #ea4335)' }}>
                Could not reach the Keylime services. Check Settings and Integrations.
              </div>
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
                    <StatusBadge label={f.severity} />
                  </li>
                ))}
              </ul>
              {failurePageMeta && (
                <ListPagination
                  page={failurePageMeta.page}
                  pageSize={failurePageMeta.page_size}
                  totalItems={failurePageMeta.total_items}
                  totalPages={failurePageMeta.total_pages}
                  onPageChange={goToPage}
                  itemLabel="failures"
                />
              )}
            </>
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
