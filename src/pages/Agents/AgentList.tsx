import { useState, useMemo } from 'react';
import { useNavigate, Link, useSearchParams } from 'react-router';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { DataTable } from '@/components/common/DataTable';
import { StatusBadge } from '@/components/common/StatusBadge';
import { AgentStateChart } from '@/components/common/AgentStateChart';
import { agentsApi, type BulkActionResult } from '@/api/agents';
import { useDirectAgentFleet } from '@/api/direct/hooks';
import type { DirectAgentRow } from '@/api/direct/types';
import { useConnectionMode } from '@/hooks/useConnectionMode';
import { useAuth } from '@/hooks/useAuth';
import { useToasts } from '@/components/notifications/ToastContext';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { extractApiErrorMessage } from '@/utils/apiError';
import { useFormatTimestamp } from '@/store/visualizationStore';
import { agentStateLabel, STATE_FILTER_OPTIONS, stateMatchesFilter } from '@/constants/keylimeStates';
import { agentStateVariant } from '@/constants/agentStateVariants';
import type { AgentListParams } from '@/types';
import { AddAgentForm } from './AddAgentForm';
import { RegistrationRemovalOption } from './RegistrationRemovalOption';

interface PaginatedAgentData {
  items: AgentRow[];
  total_pages: number;
}

function isPaginated(data: unknown): data is PaginatedAgentData {
  return data != null && typeof data === 'object' && 'items' in data;
}

/**
 * Backend rows provide attestation_mode/failure_count; Direct rows carry
 * only what the Verifier reports, so no field is fabricated (FR-104).
 */
interface AgentRow {
  id: string;
  ip: string;
  port: number | null;
  state: string;
  attestation_mode?: string;
  last_attestation: string | null;
  failure_count?: number;
  severity_level?: number | null;
  [key: string]: unknown;
}

const DIRECT_PAGE_SIZE = 25;

export function AgentList() {
  const navigate = useNavigate();
  const { isAdmin } = useAuth();
  const { showAppToast } = useToasts();
  const queryClient = useQueryClient();
  const fmtTs = useFormatTimestamp();
  const { isDirectMode, isBackendMode } = useConnectionMode();
  const [searchParams, setSearchParams] = useSearchParams();
  const [page, setPage] = useState(1);
  const [showAddForm, setShowAddForm] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [confirmBulkDelete, setConfirmBulkDelete] = useState(false);
  const [bulkRemoveRegistration, setBulkRemoveRegistration] = useState(false);

  interface BulkDeleteVariables {
    ids: string[];
    removeRegistration: boolean;
  }

  const bulkDeleteMutation = useMutation({
    mutationFn: ({ ids, removeRegistration }: BulkDeleteVariables) =>
      removeRegistration
        ? agentsApi.bulkAction(ids, 'delete', { remove_registration: true })
        : agentsApi.bulkAction(ids, 'delete'),
    onSuccess: (response, { ids, removeRegistration }) => {
      void queryClient.invalidateQueries({ queryKey: ['agents'] });
      setConfirmBulkDelete(false);
      setSelectedIds([]);
      announceBulkDeleteOutcome(response, ids, removeRegistration);
    },
    onError: (error: unknown) => {
      setConfirmBulkDelete(false);
      showAppToast({
        title: 'Bulk delete failed',
        message: extractApiErrorMessage(error, 'The agents could not be deleted.'),
        level: 'error',
      });
    },
  });

  /**
   * FR-016/FR-109: plain success summary, or the FR-016 partial-failure
   * pattern ("N succeeded, M failed" + per-agent reasons) when the
   * chained Registrar step failed for part of the selection. The
   * Verifier deletions are never rolled back. When the backend does
   * not report the chained step (pre-FR-109 build), the success message
   * never claims a removal that was not confirmed.
   */
  function announceBulkDeleteOutcome(response: unknown, ids: string[], removeRegistration: boolean) {
    const result = (response as { data?: BulkActionResult } | undefined)?.data;
    const registration = removeRegistration ? result?.registration : undefined;
    if (registration && registration.failed > 0) {
      const reasons = registration.failures.map((failure) => `${failure.agent_id}: ${failure.reason}`).join('; ');
      showAppToast({
        title: 'Registrar registrations not fully removed',
        message: `Registrar registration removal: ${registration.succeeded} succeeded, ${registration.failed} failed. ${reasons}`,
        level: 'warning',
      });
      return;
    }
    const registrationsRemoved = registration != null && registration.failed === 0;
    showAppToast({
      title: 'Agents deleted',
      message: registrationsRemoved
        ? `${ids.length} agent${ids.length === 1 ? '' : 's'} removed from the Keylime Verifier and ${ids.length === 1 ? 'its registration was' : 'their registrations were'} removed from the Registrar.`
        : `${ids.length} agent${ids.length === 1 ? '' : 's'} removed from the Keylime Verifier.`,
      level: 'success',
    });
  }

  function openBulkDeleteDialog() {
    // FR-109: the chained option is never pre-checked.
    setBulkRemoveRegistration(false);
    setConfirmBulkDelete(true);
  }

  const search = useMemo(() => searchParams.get('q') ?? '', [searchParams]);
  const stateFilter = useMemo(() => searchParams.get('state') ?? '', [searchParams]);
  const modeFilter = useMemo(() => searchParams.get('mode') ?? '', [searchParams]);

  // Drill-down links can carry a state the <select> does not offer as a
  // single option (the multi-state Failed link, or TIMEOUT in Direct
  // Mode). Without a matching <option> the controlled select renders
  // blank, hiding the active filter; surface such values as one option
  // labelled with every requested state's human-readable name.
  const listedStateValues = useMemo(() => new Set<string>([
    ...STATE_FILTER_OPTIONS.map((option) => option.value),
    ...(isBackendMode ? ['PASS', 'FAIL', 'PENDING', 'TIMEOUT'] : []),
  ]), [isBackendMode]);
  const unlistedStateFilterLabel = stateFilter && !listedStateValues.has(stateFilter)
    ? stateFilter.split(',').map((value) => agentStateLabel(value)).join(', ')
    : null;

  const isBackendSearch = isBackendMode && search.trim().length > 0;

  const directFleet = useDirectAgentFleet();

  const { data, isLoading, error } = useQuery({
    queryKey: ['agents', page, stateFilter, modeFilter, search],
    queryFn: async () => {
      if (isBackendSearch) {
        const res = await agentsApi.search(search.trim());
        return res.data;
      }
      const isMultiState = stateFilter.includes(',');
      const res = await agentsApi.list({
        page,
        per_page: 25,
        state: (isMultiState ? undefined : stateFilter || undefined) as AgentListParams['state'],
      });
      return res.data;
    },
    enabled: isBackendMode,
  });

  const items = useMemo(() => {
    if (isDirectMode) {
      return filterDirectRows(directFleet.data ?? [], { search, stateFilter, page });
    }
    const rawItems: unknown = isPaginated(data) ? data.items : data;
    const allItems: AgentRow[] = Array.isArray(rawItems) ? (rawItems as AgentRow[]) : [];
    let filtered = allItems;
    if (stateFilter) {
      // SDD 3.3.3 grouped match — applies to single and multi-state alike.
      const options = stateFilter.split(',');
      filtered = filtered.filter((row) => options.some((option) => stateMatchesFilter(row.state, option)));
    }
    if (modeFilter) filtered = filtered.filter((row) => row.attestation_mode === modeFilter);
    return filtered;
  }, [isDirectMode, directFleet.data, data, search, stateFilter, modeFilter, page]);

  const totalPages = isDirectMode
    ? Math.max(1, Math.ceil((directFleet.data?.length ?? 0) / DIRECT_PAGE_SIZE))
    : (isPaginated(data) ? data.total_pages : 1);

  const columns = isDirectMode ? directColumns(fmtTs) : backendColumns(fmtTs);

  const loading = isDirectMode ? directFleet.isLoading : isLoading;
  const loadError = isDirectMode ? directFleet.error : error;

  return (
    <div>
      <div className="page-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
        <div>
          <h1 className="page-header__title">Agents</h1>
          <p className="page-header__subtitle">
            {isDirectMode
              ? 'Fleet monitored directly through the Keylime Verifier REST API'
              : 'Manage and monitor Keylime agents across your fleet'}
          </p>
        </div>
        <div style={{ display: 'flex', gap: '12px' }}>
          {isDirectMode && (
            <button
              onClick={() => setShowAddForm((visible) => !visible)}
              style={headerButtonStyle('var(--color-primary)', 'white')}
            >
              {showAddForm ? 'Cancel' : 'Add Agent'}
            </button>
          )}
          <button
            onClick={() => {
              setPage(1);
              setSearchParams({});
            }}
            style={headerButtonStyle('var(--color-surface)', 'var(--color-text)')}
          >
            Show All Agents
          </button>
        </div>
      </div>

      {isDirectMode && showAddForm && (
        <AddAgentForm onCancel={() => setShowAddForm(false)} onAdded={() => setShowAddForm(false)} />
      )}

      <div className="section" style={{ display: 'flex', gap: '12px', alignItems: 'center', padding: '12px 20px' }}>
        <input
          type="search"
          placeholder={isDirectMode ? 'Filter by UUID or IP...' : 'Search by UUID, hostname, or IP...'}
          value={search}
          onChange={(e) => {
            setPage(1);
            if (e.target.value) {
              setSearchParams({ q: e.target.value });
            } else {
              setSearchParams({});
            }
          }}
          style={{
            flex: 1,
            padding: '8px 12px',
            border: '1px solid var(--color-border)',
            borderRadius: 'var(--radius-sm)',
            fontSize: '14px',
            color: 'var(--color-text)',
            background: 'var(--color-surface)',
          }}
          aria-label="Search agents"
        />
        <select
          value={stateFilter}
          onChange={(e) => {
            const val = e.target.value;
            setPage(1);
            const next = new URLSearchParams(searchParams);
            if (val) {
              next.set('state', val);
            } else {
              next.delete('state');
            }
            setSearchParams(next);
          }}
          style={{
            padding: '8px 12px',
            border: '1px solid var(--color-border)',
            borderRadius: 'var(--radius-sm)',
            fontSize: '14px',
            color: 'var(--color-text)',
            background: 'var(--color-surface)',
          }}
          aria-label="Filter by state"
        >
          <option value="">All states</option>
          {unlistedStateFilterLabel && (
            <option value={stateFilter}>{unlistedStateFilterLabel}</option>
          )}
          <optgroup label="Pull Mode">
            {STATE_FILTER_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>{option.label}</option>
            ))}
          </optgroup>
          {!isDirectMode && (
            <optgroup label="Push Mode">
              <option value="PASS">Pass</option>
              <option value="FAIL">Fail</option>
              <option value="PENDING">Pending</option>
              <option value="TIMEOUT">Timeout</option>
            </optgroup>
          )}
        </select>
        {!isDirectMode && (
          <select
            value={modeFilter}
            onChange={(e) => {
              const val = e.target.value;
              setPage(1);
              const next = new URLSearchParams(searchParams);
              if (val) {
                next.set('mode', val);
              } else {
                next.delete('mode');
              }
              setSearchParams(next);
            }}
            style={{
              padding: '8px 12px',
              border: '1px solid var(--color-border)',
              borderRadius: 'var(--radius-sm)',
              fontSize: '14px',
              color: 'var(--color-text)',
              background: 'var(--color-surface)',
            }}
            aria-label="Filter by mode"
          >
            <option value="">All modes</option>
            <option value="Pull">Pull</option>
            <option value="Push">Push</option>
          </select>
        )}
      </div>

      {isBackendMode && isAdmin() && (
        <div
          className="section"
          style={{ display: 'flex', gap: '12px', alignItems: 'center', padding: '12px 20px' }}
          aria-label="Bulk actions"
        >
          <span style={{ fontSize: '14px', color: 'var(--color-text-secondary)' }}>
            {selectedIds.length} agent{selectedIds.length === 1 ? '' : 's'} selected
          </span>
          <button
            type="button"
            onClick={openBulkDeleteDialog}
            disabled={selectedIds.length === 0 || bulkDeleteMutation.isPending}
            style={bulkButtonStyle(selectedIds.length > 0)}
          >
            Delete
          </button>
        </div>
      )}
      {confirmBulkDelete && (
        <ConfirmDialog
          title="Delete selected agents?"
          message={
            <>
              This permanently removes{' '}
              <strong>
                {selectedIds.length} agent{selectedIds.length === 1 ? '' : 's'}
              </strong>{' '}
              from the Keylime Verifier. The selected agents disappear from the fleet.
              This action is <strong>irreversible</strong>.
            </>
          }
          confirmLabel="Delete"
          destructive
          onCancel={() => setConfirmBulkDelete(false)}
          onConfirm={() =>
            bulkDeleteMutation.mutate({
              ids: selectedIds,
              removeRegistration: bulkRemoveRegistration,
            })
          }
        >
          <RegistrationRemovalOption
            checked={bulkRemoveRegistration}
            onChange={setBulkRemoveRegistration}
          />
        </ConfirmDialog>
      )}

      {loading ? (
        <div className="placeholder">
          <div className="placeholder__text">Loading agents...</div>
        </div>
      ) : loadError ? (
        <div className="placeholder">
          <div className="placeholder__text">Failed to load agents</div>
          <div className="placeholder__subtext" style={{ color: 'var(--color-danger, #ea4335)' }}>
            {(loadError as Error).message || 'Could not reach the Keylime services. Check Settings and Integrations.'}
          </div>
        </div>
      ) : (
        <>
          <DataTable<AgentRow>
            columns={columns}
            data={items}
            keyField="id"
            onRowClick={(row) => navigate(`/agents/${row.id}`)}
            // FR-016/FR-019: the bulk toolbar currently offers Delete only,
            // which is Admin-only. Operator bulk actions (Reactivate, Stop,
            // Reassign Policy, Export) are spec'd follow-ups; checkboxes
            // appear once any Operator action lands.
            selectable={!isDirectMode && isAdmin()}
            selectedKeys={selectedIds}
            onSelectionChange={setSelectedIds}
          />
          {totalPages > 1 && (
            <div style={{ display: 'flex', justifyContent: 'center', gap: '8px', marginTop: '16px' }}>
              <button
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                disabled={page <= 1}
                style={{ padding: '6px 16px', borderRadius: 'var(--radius-sm)', border: '1px solid var(--color-border)', background: 'var(--color-surface)', color: 'var(--color-text)' }}
              >
                Previous
              </button>
              <span style={{ padding: '6px 12px', fontSize: '14px' }}>
                Page {page} of {totalPages}
              </span>
              <button
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                disabled={page >= totalPages}
                style={{ padding: '6px 16px', borderRadius: 'var(--radius-sm)', border: '1px solid var(--color-border)', background: 'var(--color-surface)', color: 'var(--color-text)' }}
              >
                Next
              </button>
            </div>
          )}
        </>
      )}

      <div className="section">
        <h2 className="section__title">Agent State Distribution</h2>
        <AgentStateChart />
      </div>
    </div>
  );
}

interface DirectFilterArgs {
  search: string;
  stateFilter: string;
  page: number;
}

/** Client-side filter and pagination over the polled Verifier fleet. */
function filterDirectRows(rows: DirectAgentRow[], { search, stateFilter, page }: DirectFilterArgs): AgentRow[] {
  let filtered: DirectAgentRow[] = rows;
  if (stateFilter) {
    const options = stateFilter.split(',');
    filtered = filtered.filter((row) => options.some((option) => stateMatchesFilter(row.state, option)));
  }
  const needle = search.trim().toLowerCase();
  if (needle) {
    filtered = filtered.filter((row) =>
      row.id.toLowerCase().includes(needle) || row.ip.toLowerCase().includes(needle));
  }
  const startAt = (page - 1) * DIRECT_PAGE_SIZE;
  return filtered.slice(startAt, startAt + DIRECT_PAGE_SIZE);
}

type FormatTimestamp = ReturnType<typeof useFormatTimestamp>;
type DataTableColumn<T> = {
  key: string;
  header: string;
  sortable: boolean;
  render?: (row: T) => React.ReactNode;
};

function agentIdColumn(): DataTableColumn<AgentRow> {
  return {
    key: 'id',
    header: 'Agent ID',
    sortable: true,
    render: (row: AgentRow) => (
      <Link to={`/agents/${row.id}`} style={{ fontFamily: 'monospace', fontSize: '13px' }}>
        {row.id}
      </Link>
    ),
  };
}

function ipPortColumn(): DataTableColumn<AgentRow> {
  return {
    key: 'ip',
    header: 'IP:Port',
    sortable: true,
    render: (row: AgentRow) => (
      <span>{row.ip}{row.port != null && row.port > 0 ? `:${row.port}` : ''}</span>
    ),
  };
}

function stateColumn(): DataTableColumn<AgentRow> {
  return {
    key: 'state',
    header: 'State',
    sortable: true,
    // STATE_REPRESENTATIONS labels (badges); variant from the exhaustive map.
    render: (row: AgentRow) => (
      <StatusBadge label={agentStateLabel(row.state)} variant={agentStateVariant(row.state)} />
    ),
  };
}

function lastAttestationColumn(fmtTs: FormatTimestamp): DataTableColumn<AgentRow> {
  return {
    key: 'last_attestation',
    header: 'Last Attestation',
    sortable: true,
    render: (row: AgentRow) => <span>{fmtTs(row.last_attestation)}</span>,
  };
}

function backendColumns(fmtTs: FormatTimestamp): DataTableColumn<AgentRow>[] {
  return [
    agentIdColumn(),
    ipPortColumn(),
    { key: 'attestation_mode', header: 'Mode', sortable: true },
    stateColumn(),
    lastAttestationColumn(fmtTs),
    { key: 'failure_count', header: 'Failures', sortable: true },
  ];
}

/**
 * FR-104: Direct columns show only Verifier-provided data — attestation
 * mode and failure counts are backend-derived and are not fabricated.
 */
function directColumns(fmtTs: FormatTimestamp): DataTableColumn<AgentRow>[] {
  return [
    agentIdColumn(),
    ipPortColumn(),
    stateColumn(),
    lastAttestationColumn(fmtTs),
    {
      key: 'severity_level',
      header: 'Severity',
      sortable: true,
      render: (row: AgentRow) => <span>{row.severity_level != null ? row.severity_level : '—'}</span>,
    },
  ];
}

function headerButtonStyle(background: string, color: string): React.CSSProperties {
  return {
    padding: '8px 16px',
    fontSize: '14px',
    fontWeight: 500,
    border: '1px solid var(--color-border)',
    borderRadius: 'var(--radius-sm)',
    background,
    color,
    cursor: 'pointer',
  };
}

function bulkButtonStyle(enabled: boolean): React.CSSProperties {
  return {
    padding: '8px 16px',
    fontSize: '14px',
    fontWeight: 500,
    border: 'none',
    borderRadius: 'var(--radius-sm)',
    background: 'var(--color-danger, #ea4335)',
    color: 'white',
    cursor: enabled ? 'pointer' : 'not-allowed',
    opacity: enabled ? 1 : 0.5,
  };
}
