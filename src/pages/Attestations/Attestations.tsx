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
import {
  useFormatTimestamp,
  useVisualizationStore,
  FAILURE_PAGE_SIZE_OPTIONS,
  DEFAULT_FAILURE_PAGE_SIZE,
  isFailurePageSizeOption,
} from '@/store/visualizationStore';
import { humanizeLabel } from '@/utils/humanize';
import { ATTESTATION_COLORS } from '@/constants/colors';
import type { AttestationResultFilter } from '@/types';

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

// FR-024: the Hourly Volume panel fills the stretched row height as a
// flex column so its chart wrapper can center the chart vertically.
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

function normalizePage(raw: string | null): number {
  const parsed = Number(raw);
  return Number.isInteger(parsed) && parsed >= 1 ? parsed : 1;
}

/**
 * FR-111 precedence: an explicit page_size URL parameter wins, then the
 * persisted preference, then the compact 5-entry default.
 */
function normalizePageSize(raw: string | null, persisted: number): number {
  const parsed = Number(raw);
  if (isFailurePageSizeOption(parsed)) return parsed;
  return isFailurePageSizeOption(persisted) ? persisted : DEFAULT_FAILURE_PAGE_SIZE;
}

function normalizeResultFilter(raw: string | null): AttestationResultFilter | null {
  if (raw === 'failed' || raw === 'timed_out') return raw;
  return null;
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

  // FR-110/FR-111/FR-114: the URL is the single source of truth for the
  // result filter and the unified Failures list pagination, so the KPI
  // cards are mutually exclusive toggles and deep links/reloads restore
  // the exact view. The page size falls back to the persisted
  // preference (FR-111) and then to the 5-entry default.
  const goToPage = useCallback((nextPage: number) => {
    setSearchParams((previous) => {
      const params = new URLSearchParams(previous);
      if (nextPage > 1) params.set('page', String(nextPage));
      else params.delete('page');
      return params;
    });
  }, [setSearchParams]);

  const changePageSize = useCallback((nextPageSize: number) => {
    // FR-111 SHOULD: the selection persists across visits to the view.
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

  // FR-113: clear the filter and reset the unified Failures list to
  // page 1, preserving the selected entries-per-page size.
  const clearResultFilter = useCallback(() => {
    setSearchParams((previous) => {
      const params = new URLSearchParams(previous);
      params.delete('result');
      params.delete('page');
      return params;
    });
  }, [setSearchParams]);

  const { data: summary } = useQuery({
    queryKey: ['attestations', 'summary', timeRange],
    queryFn: () => attestationsApi.summary(timeRange),
    select: (res) => res.data,
  });

  // FR-114: the unified Failures list is the view's only failure data
  // source — one page at a time from the paginated failure list API
  // (FR-112), composed with the FR-110 result filter via `result`.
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

  // FR-111: a deep link can request a page past the end after the data
  // shrank; the backend still reports the correct totals, so jump to
  // the last valid page instead of leaving a blank list.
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
        {/* FR-113: explicit reset at the top right, shown only while a
            result filter is active; kept out of the KPI grid so the
            card row alignment is unaffected. */}
        {resultFilter && (
          <button type="button" onClick={clearResultFilter} style={SHOW_ALL_BUTTON_STYLE}>
            Show All
          </button>
        )}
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
            <h2 className="section__title" style={{ marginBottom: 0 }}>Failures</h2>
            <select
              aria-label="Entries per page"
              value={pageSize}
              onChange={(e) => changePageSize(Number(e.target.value))}
              style={SELECT_STYLE}
            >
              {FAILURE_PAGE_SIZE_OPTIONS.map((size) => (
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
                    <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                      <span style={{ fontSize: '12px', color: 'var(--color-text-secondary)' }}>
                        {fmtTs(f.timestamp)}
                      </span>
                      <StatusBadge label={f.severity} />
                    </div>
                  </li>
                ))}
              </ul>
              {failurePage && (
                <ListPagination
                  page={failurePage.page}
                  pageSize={failurePage.page_size}
                  totalItems={failurePage.total_items}
                  totalPages={failurePage.total_pages}
                  onPageChange={goToPage}
                  itemLabel="failures"
                />
              )}
            </>
          ) : (
            <div className="placeholder">
              <div className="placeholder__icon">&#x1F4CA;</div>
              <div className="placeholder__text">No failures for the selected period</div>
            </div>
          )}
        </div>

        <div className="section" style={HOURLY_VOLUME_PANEL_STYLE}>
          <h2 className="section__title">Hourly Volume</h2>
          {/* FR-024: grow into the stretched panel height and center the
              chart (or empty state) vertically below the title. */}
          <div style={HOURLY_VOLUME_CHART_WRAPPER_STYLE}>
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
