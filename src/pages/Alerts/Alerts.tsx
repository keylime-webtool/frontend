import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router';
import { useMutation, useQuery, useQueryClient, keepPreviousData } from '@tanstack/react-query';
import {
  PieChart, Pie, Cell, Legend, ResponsiveContainer,
} from 'recharts';
import { KpiCard } from '@/components/common/KpiCard';
import { DataTable } from '@/components/common/DataTable';
import { ListPagination } from '@/components/common/ListPagination';
import { StatusBadge } from '@/components/common/StatusBadge';
import { alertsApi } from '@/api/alerts';
import { useAuth } from '@/hooks/useAuth';
import {
  useFormatTimestamp,
  useVisualizationStore,
  LIST_PAGE_SIZE_OPTIONS,
  DEFAULT_LIST_PAGE_SIZE,
  isListPageSizeOption,
} from '@/store/visualizationStore';
import type { Alert, AlertState } from '@/types';
import {
  ALERT_SEVERITY_COLORS, ALERT_TYPE_COLORS, ALERT_STATE_COLORS, ALERT_FALLBACK_COLOR,
} from '@/constants/colors';
import { createPieLabelRenderer } from '@/utils/pieLabel';
import { humanizeLabel } from '@/utils/humanize';
import { extractApiErrorMessage } from '@/utils/apiError';

function normalizePage(raw: string | null): number {
  const parsed = Number(raw);
  return Number.isInteger(parsed) && parsed >= 1 ? parsed : 1;
}

const SELECT_STYLE: React.CSSProperties = {
  padding: '8px 12px',
  border: '1px solid var(--color-border)',
  borderRadius: 'var(--radius-sm)',
  fontSize: '14px',
  color: 'var(--color-text)',
  background: 'var(--color-surface)',
};

/**
 * FR-117 precedence (mirroring FR-111): an explicit page_size URL
 * parameter wins, then the persisted preference, then the 5-entry default.
 */
function normalizePageSize(raw: string | null, persisted: number): number {
  const parsed = Number(raw);
  if (isListPageSizeOption(parsed)) return parsed;
  return isListPageSizeOption(persisted) ? persisted : DEFAULT_LIST_PAGE_SIZE;
}

function buildChartData(items: Alert[], key: keyof Alert): { name: string; value: number }[] {
  const counts = new Map<string, number>();
  for (const alert of items) {
    const k = String(alert[key] ?? 'unknown');
    counts.set(k, (counts.get(k) ?? 0) + 1);
  }
  return Array.from(counts.entries()).map(([name, value]) => ({ name, value }));
}

function recordToChartData(record: Record<string, number> | undefined): { name: string; value: number }[] {
  if (!record) return [];
  return Object.entries(record).map(([name, value]) => ({ name, value }));
}

function resolveChartData(
  summary: Record<string, number> | undefined,
  fallbackItems: Alert[] | undefined,
  fallbackKey: keyof Alert,
): { name: string; value: number }[] {
  if (summary) return recordToChartData(summary);
  if (fallbackItems) return buildChartData(fallbackItems, fallbackKey);
  return [];
}

function AlertPieChart({
  title,
  data,
  colors,
  dimension,
  onSelectSegment,
}: {
  title: string;
  data: { name: string; value: number }[];
  colors: Record<string, string>;
  dimension: string;
  onSelectSegment: (dimension: string, name: string) => void;
}) {
  if (data.length === 0) {
    return (
      <div className="section" style={{ flex: 1, minWidth: 250 }}>
        <h2 className="section__title">{title}</h2>
        <div className="placeholder">
          <div className="placeholder__icon">&#x25EF;</div>
          <div className="placeholder__text">No data</div>
        </div>
      </div>
    );
  }

  return (
    <div className="section" style={{ flex: 1, minWidth: 250 }}>
      <h2 className="section__title">{title}</h2>
      <ResponsiveContainer width="100%" height={250}>
        <PieChart>
          <Pie
            data={data}
            cx="50%"
            cy="50%"
            outerRadius={80}
            innerRadius={40}
            dataKey="value"
            nameKey="name"
            isAnimationActive={false}
            label={createPieLabelRenderer({
              colors,
              fallbackColor: ALERT_FALLBACK_COLOR,
              offset: 16,
              fontSize: 11,
              onClick: (name) => onSelectSegment(dimension, name),
            })}
            labelLine
            style={{ cursor: 'pointer' }}
            onClick={(_data, index) => {
              const entry = data[index];
              if (entry) {
                onSelectSegment(dimension, entry.name);
              }
            }}
          >
            {data.map((entry) => (
              <Cell key={entry.name} fill={colors[entry.name] ?? ALERT_FALLBACK_COLOR} />
            ))}
          </Pie>
          <Legend
            formatter={(value: string) => (
              <span style={{ cursor: 'pointer', fontSize: 12 }}>
                {humanizeLabel(value)}
              </span>
            )}
          />
        </PieChart>
      </ResponsiveContainer>
    </div>
  );
}

type AlertActionName = 'acknowledge' | 'investigate' | 'resolve' | 'dismiss' | 'escalate';

const ROW_ACTIONS: Record<AlertState, readonly AlertActionName[]> = {
  new: ['acknowledge', 'investigate', 'resolve', 'dismiss', 'escalate'],
  acknowledged: ['investigate', 'resolve', 'dismiss', 'escalate'],
  under_investigation: ['resolve', 'dismiss', 'escalate'],
  resolved: [],
  dismissed: [],
};

const ACTION_LABELS: Record<AlertActionName, string> = {
  acknowledge: 'Acknowledge',
  investigate: 'Investigate',
  resolve: 'Resolve',
  dismiss: 'Dismiss',
  escalate: 'Escalate',
};

function useAlertAction(
  action: (alertId: string) => Promise<unknown>,
  onFailure: (message: string) => void,
) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: action,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['alerts'] }),
    onError: (error) => onFailure(backendErrorMessage(error)),
  });
}

function backendErrorMessage(error: unknown): string {
  const response = (error as { response?: { data?: { error?: { message?: string } } } })
    ?.response;
  return response?.data?.error?.message ?? 'Alert action failed';
}

function ActionButton({
  label,
  disabled,
  onClick,
}: {
  label: string;
  disabled: boolean;
  onClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      style={{
        padding: '4px 8px',
        fontSize: '11px',
        border: '1px solid var(--color-border)',
        borderRadius: 'var(--radius-sm)',
        background: 'var(--color-surface)',
        color: 'var(--color-text)',
        opacity: disabled ? 0.6 : 1,
      }}
    >
      {label}
    </button>
  );
}

export function Alerts() {
  const fmtTs = useFormatTimestamp();
  const { canWrite } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const severityFilter = useMemo(() => searchParams.get('severity') ?? '', [searchParams]);
  const stateFilter = useMemo(() => searchParams.get('state') ?? '', [searchParams]);
  const typeFilter = useMemo(() => searchParams.get('type') ?? '', [searchParams]);
  const page = normalizePage(searchParams.get('page'));
  const setAlertListPageSize = useVisualizationStore((s) => s.setAlertListPageSize);
  const persistedPageSize = useVisualizationStore((s) => s.alertListPageSize);
  const pageSize = normalizePageSize(searchParams.get('page_size'), persistedPageSize);

  // FR-117: the URL is the single source of truth for the filters and
  // the Alert Center pagination, so deep links and reloads restore the
  // exact view; pagination defaults are omitted from the URL and the
  // page size falls back to the persisted preference, then to 5.
  const goToPage = useCallback((nextPage: number) => {
    setSearchParams((previous) => {
      const params = new URLSearchParams(previous);
      if (nextPage > 1) params.set('page', String(nextPage));
      else params.delete('page');
      return params;
    });
  }, [setSearchParams]);

  const changePageSize = useCallback((nextPageSize: number) => {
    // FR-117 SHOULD: the selection persists across visits to the view.
    setAlertListPageSize(nextPageSize);
    setSearchParams((previous) => {
      const params = new URLSearchParams(previous);
      if (nextPageSize === DEFAULT_LIST_PAGE_SIZE) params.delete('page_size');
      else params.set('page_size', String(nextPageSize));
      params.delete('page');
      return params;
    });
  }, [setAlertListPageSize, setSearchParams]);

  // FR-117: changing or clearing a filter resets the list to page 1
  // while preserving the selected entries-per-page size.
  const setFilterParam = useCallback((key: string, value: string) => {
    setSearchParams((previous) => {
      const params = new URLSearchParams(previous);
      if (value) params.set(key, value);
      else params.delete(key);
      params.delete('page');
      return params;
    });
  }, [setSearchParams]);

  const clearFilters = useCallback(() => {
    setSearchParams((previous) => {
      const params = new URLSearchParams(previous);
      params.delete('severity');
      params.delete('state');
      params.delete('type');
      params.delete('page');
      return params;
    });
  }, [setSearchParams]);

  const { data: summary } = useQuery({
    queryKey: ['alerts', 'summary'],
    queryFn: () => alertsApi.summary(),
    select: (res) => res.data,
    placeholderData: keepPreviousData,
  });

  const { data: chartSummary } = useQuery({
    queryKey: ['alerts', 'summary', severityFilter, stateFilter, typeFilter],
    queryFn: () =>
      alertsApi.summary({
        severity: severityFilter || undefined,
        state: stateFilter || undefined,
        type: typeFilter || undefined,
      }),
    select: (res) => res.data,
    placeholderData: keepPreviousData,
  });

  const hasExtendedSummary =
    !!chartSummary &&
    (chartSummary.by_severity !== undefined ||
      chartSummary.by_type !== undefined ||
      chartSummary.by_state !== undefined);

  const { data: chartFallback } = useQuery({
    queryKey: ['alerts', 'summaryChartsFallback', severityFilter, stateFilter, typeFilter],
    queryFn: () =>
      alertsApi.list({
        severity: severityFilter || undefined,
        state: stateFilter || undefined,
        type: typeFilter || undefined,
        page: 1,
        page_size: 100,
      }),
    select: (res) => res.data.items,
    placeholderData: keepPreviousData,
    enabled: chartSummary !== undefined && !hasExtendedSummary,
  });

  const {
    data: alerts,
    isLoading,
    isError: alertsLoadFailed,
    error: alertsError,
    refetch: refetchAlerts,
    dataUpdatedAt: alertsDataUpdatedAt,
  } = useQuery({
    // FR-117: fetch only the current page; the key stays under the
    // ['alerts'] prefix so lifecycle mutations invalidate the list.
    queryKey: ['alerts', severityFilter, stateFilter, typeFilter, page, pageSize],
    queryFn: () =>
      alertsApi.list({
        severity: severityFilter || undefined,
        state: stateFilter || undefined,
        type: typeFilter || undefined,
        page,
        page_size: pageSize,
      }),
    select: (res) => res.data,
    placeholderData: keepPreviousData,
  });

  const alertItems = useMemo(() => alerts?.items ?? [], [alerts]);

  // FR-117: a deep link can request a page past the end after the data
  // shrank; the backend still reports the correct totals, so jump to
  // the last valid page instead of leaving a blank list.
  useEffect(() => {
    if (!alerts || alerts.total_items === 0) return;
    if (alerts.page > alerts.total_pages) {
      goToPage(Math.max(1, alerts.total_pages));
    }
  }, [alerts, goToPage]);

  const [actionError, setActionError] = useState<string | null>(null);

  // assigned_to and resolution are sent as empty payloads until prompting
  // for input is built; the backend treats both fields as optional.
  const acknowledge = useAlertAction((id) => alertsApi.acknowledge(id), setActionError);
  const investigate = useAlertAction((id) => alertsApi.investigate(id), setActionError);
  const resolve = useAlertAction((id) => alertsApi.resolve(id), setActionError);
  const dismiss = useAlertAction((id) => alertsApi.dismiss(id), setActionError);
  const escalate = useAlertAction((id) => alertsApi.escalate(id), setActionError);

  const actions = { acknowledge, investigate, resolve, dismiss, escalate };

  const isRowBusy = (alertId: string) =>
    Object.values(actions).some(
      (mutation) => mutation.isPending && mutation.variables === alertId,
    );

  const columns = [
    {
      key: 'severity',
      header: 'Severity',
      sortable: true,
      render: (row: Alert) => <StatusBadge label={row.severity} />,
    },
    {
      key: 'type',
      header: 'Type',
      sortable: true,
      render: (row: Alert) => humanizeLabel(row.type),
    },
    { key: 'description', header: 'Description' },
    {
      key: 'affected_agents',
      header: 'Agents',
      render: (row: Alert) => row.affected_agents?.length ?? 0,
    },
    {
      key: 'state',
      header: 'State',
      sortable: true,
      render: (row: Alert) => (
        <div style={{ display: 'flex', gap: '4px', alignItems: 'center' }}>
          <StatusBadge label={row.state} />
          {(row.escalation_count ?? 0) > 0 && (
            <StatusBadge label={`Escalated ×${row.escalation_count}`} variant="warning" />
          )}
        </div>
      ),
    },
    {
      key: 'created_timestamp',
      header: 'Created',
      sortable: true,
      render: (row: Alert) => <span>{fmtTs(row.created_timestamp)}</span>,
    },
    // SR-003: alert lifecycle actions are Operator+ capabilities and MUST
    // NOT be rendered for (anonymous) viewers.
    ...(canWrite()
      ? [
          {
            key: 'actions',
            header: 'Actions',
            render: (row: Alert) => (
              <div style={{ display: 'flex', gap: '4px' }}>
                {(ROW_ACTIONS[row.state] ?? []).map((action) => (
                  <ActionButton
                    key={action}
                    label={ACTION_LABELS[action]}
                    disabled={isRowBusy(row.id)}
                    onClick={() => actions[action].mutate(row.id)}
                  />
                ))}
              </div>
            ),
          },
        ]
      : []),
  ];

  return (
    <div>
      <div className="page-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
        <div>
          <h1 className="page-header__title">Alert Center</h1>
          <p className="page-header__subtitle">
            Monitor and manage security alerts with lifecycle tracking
          </p>
        </div>
        {/* FR-117 (mirroring FR-113): clear all filters and reset to
            page 1, preserving the selected entries-per-page size. */}
        <button
          onClick={clearFilters}
          style={{
            padding: '8px 16px',
            fontSize: '14px',
            fontWeight: 500,
            border: '1px solid var(--color-border)',
            borderRadius: 'var(--radius-sm)',
            background: 'var(--color-surface)',
            color: 'var(--color-text)',
            cursor: 'pointer',
          }}
        >
          Show All Alerts
        </button>
      </div>

      <div className="kpi-grid">
        <KpiCard
          title="Critical"
          value={summary?.critical ?? '--'}
          variant="danger"
          subtitle="includes resolved/dismissed"
          onClick={() => setFilterParam('severity', 'critical')}
        />
        <KpiCard
          title="Warnings"
          value={summary?.warnings ?? '--'}
          variant="warning"
          subtitle="includes resolved/dismissed"
          onClick={() => setFilterParam('severity', 'warning')}
        />
        <KpiCard
          title="Info"
          value={summary?.info ?? '--'}
          variant="info"
          subtitle="includes resolved/dismissed"
          onClick={() => setFilterParam('severity', 'info')}
        />
      </div>

      <div className="section" style={{ display: 'flex', gap: '12px', padding: '12px 20px' }}>
        <select
          value={severityFilter}
          onChange={(e) => setFilterParam('severity', e.target.value)}
          style={SELECT_STYLE}
          aria-label="Filter by severity"
        >
          <option value="">All severities</option>
          <option value="critical">Critical</option>
          <option value="warning">Warning</option>
          <option value="info">Info</option>
        </select>
        <select
          value={stateFilter}
          onChange={(e) => setFilterParam('state', e.target.value)}
          style={SELECT_STYLE}
          aria-label="Filter by state"
        >
          <option value="">All states</option>
          <option value="new">New</option>
          <option value="acknowledged">Acknowledged</option>
          <option value="under_investigation">Investigating</option>
          <option value="resolved">Resolved</option>
          <option value="dismissed">Dismissed</option>
        </select>
        <select
          value={typeFilter}
          onChange={(e) => setFilterParam('type', e.target.value)}
          style={SELECT_STYLE}
          aria-label="Filter by type"
        >
          <option value="">All types</option>
          <option value="attestation_failure">Attestation Failure</option>
          <option value="cert_expiry">Cert Expiry</option>
          <option value="policy_violation">Policy Violation</option>
          <option value="pcr_change">PCR Change</option>
          <option value="service_down">Service Down</option>
          <option value="rate_limit">Rate Limit</option>
          <option value="clock_skew">Clock Skew</option>
          <option value="agent_unresponsive">Agent Unresponsive</option>
        </select>
        {/* FR-117: entries-per-page selector; the choice persists and
            the 5-entry default is omitted from the URL. */}
        <select
          value={pageSize}
          onChange={(e) => changePageSize(Number(e.target.value))}
          style={SELECT_STYLE}
          aria-label="Entries per page"
        >
          {LIST_PAGE_SIZE_OPTIONS.map((size) => (
            <option key={size} value={size}>{size} / page</option>
          ))}
        </select>
      </div>

      {actionError && (
        <div
          role="alert"
          className="section"
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: '12px',
            padding: '12px 20px',
            border: '1px solid var(--color-danger)',
          }}
        >
          <span style={{ fontSize: '14px', color: 'var(--color-danger)' }}>{actionError}</span>
          <button
            onClick={() => setActionError(null)}
            aria-label="Dismiss error"
            style={{
              border: 'none',
              background: 'transparent',
              color: 'var(--color-text)',
              cursor: 'pointer',
              fontSize: '14px',
            }}
          >
            &#x2715;
          </button>
        </div>
      )}

      {isLoading ? (
        <div className="placeholder">
          <div className="placeholder__text">Loading alerts...</div>
        </div>
      ) : alertsLoadFailed && alertItems.length === 0 ? (
        <div className="section placeholder">
          <div className="placeholder__icon">&#x26A0;</div>
          <div className="placeholder__text">Failed to load alerts</div>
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
      ) : (
        <>
          {alertsLoadFailed && (
            <div
              className="section"
              style={{ padding: '12px 20px', marginBottom: 12, fontSize: 13, color: 'var(--color-warning, #e8a317)' }}
            >
              Alerts may be stale — last successful update: {fmtTs(alertsDataUpdatedAt)}
            </div>
          )}
          <DataTable<Alert>
            columns={columns}
            data={alertItems}
            keyField="id"
          />
          {/* FR-117: paginated-list footer; ListPagination hides itself
              for an empty result set. */}
          {alerts && (
            <ListPagination
              page={alerts.page}
              pageSize={alerts.page_size}
              totalItems={alerts.total_items}
              totalPages={alerts.total_pages}
              onPageChange={goToPage}
              itemLabel="alerts"
            />
          )}
        </>
      )}

      <div className="charts-row" style={{ display: 'flex', gap: '16px', flexWrap: 'wrap', marginTop: '24px' }}>
        <AlertPieChart
          title="By Severity"
          data={resolveChartData(chartSummary?.by_severity, chartFallback, 'severity')}
          colors={ALERT_SEVERITY_COLORS}
          dimension="severity"
          onSelectSegment={setFilterParam}
        />
        <AlertPieChart
          title="By Type"
          data={resolveChartData(chartSummary?.by_type, chartFallback, 'type')}
          colors={ALERT_TYPE_COLORS}
          dimension="type"
          onSelectSegment={setFilterParam}
        />
        <AlertPieChart
          title="By State"
          data={resolveChartData(chartSummary?.by_state, chartFallback, 'state')}
          colors={ALERT_STATE_COLORS}
          dimension="state"
          onSelectSegment={setFilterParam}
        />
      </div>
    </div>
  );
}
