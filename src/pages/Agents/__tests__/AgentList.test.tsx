import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, within, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AgentList } from '../AgentList';
import { ToastProvider } from '@/components/notifications/ToastProvider';
import { useConnectionModeStore } from '@/store/connectionModeStore';
import { useAuthStore } from '@/store/authStore';
import type { DirectAgentRow } from '@/api/direct/types';

const mockNavigate = vi.fn();
vi.mock('react-router', async () => {
  const actual = await vi.importActual('react-router');
  return { ...actual, useNavigate: () => mockNavigate };
});

vi.mock('@/api/agents', () => ({
  agentsApi: {
    list: vi.fn().mockResolvedValue({
      data: {
        items: [
          { id: 'agent-001', ip: '10.0.0.1', port: 9002, state: 'GET_QUOTE', attestation_mode: 'Pull', last_attestation: '2025-06-01T10:00:00Z', failure_count: 0 },
          { id: 'agent-002', ip: '10.0.0.2', port: 9002, state: 'FAILED', attestation_mode: 'Pull', last_attestation: '2025-06-01T09:00:00Z', failure_count: 3 },
        ],
        total_pages: 1,
        total_items: 2,
      },
    }),
    search: vi.fn().mockResolvedValue({ data: [] }),
    bulkAction: vi.fn().mockResolvedValue({ data: { action: 'delete', total: 0, succeeded: 0, failed: 0 } }),
  },
}));

const directFleetState = vi.hoisted(() => ({ data: [] as DirectAgentRow[] }));

vi.mock('@/api/direct/hooks', async (importOriginal) => ({
  ...await importOriginal<typeof import('@/api/direct/hooks')>(),
  useDirectAgentFleet: () => ({ data: directFleetState.data, isLoading: false, error: null }),
}));

vi.mock('@/api/performance', () => ({
  performanceApi: { integrations: vi.fn().mockResolvedValue({ data: [] }) },
}));

vi.mock('@/api/settings', () => ({
  settingsApi: { getKeylime: vi.fn().mockResolvedValue({ data: {} }) },
}));

vi.mock('@/api/client', () => ({
  default: { get: vi.fn() },
  getBackendUrl: () => 'http://localhost:8080',
}));

function renderList(initialEntry?: string) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const result = render(
    <QueryClientProvider client={qc}>
      <ToastProvider>
        <MemoryRouter initialEntries={initialEntry ? [initialEntry] : undefined}>
          <AgentList />
        </MemoryRouter>
      </ToastProvider>
    </QueryClientProvider>,
  );
  return { ...result, qc };
}

const DEFAULT_LIST_RESPONSE = {
  data: {
    items: [
      { id: 'agent-001', ip: '10.0.0.1', port: 9002, state: 'GET_QUOTE', attestation_mode: 'Pull', last_attestation: '2025-06-01T10:00:00Z', failure_count: 0 },
      { id: 'agent-002', ip: '10.0.0.2', port: 9002, state: 'FAILED', attestation_mode: 'Pull', last_attestation: '2025-06-01T09:00:00Z', failure_count: 3 },
    ],
    total_pages: 1,
    total_items: 2,
  },
} as const;

/** Deterministic default for every test (both the page and chart queries hit list()). */
async function restoreDefaultListMock() {
  const { agentsApi } = await import('@/api/agents');
  vi.mocked(agentsApi.list).mockReset().mockResolvedValue(DEFAULT_LIST_RESPONSE as never);
}

beforeEach(async () => {
  mockNavigate.mockClear();
  useConnectionModeStore.setState({ mode: 'production', verifierUrl: '', registrarUrl: '' });
  useAuthStore.setState({ user: null, isAuthenticated: false });
  directFleetState.data = [];
  await restoreDefaultListMock();
});

async function stubListItems(items: object[]) {
  const { agentsApi } = await import('@/api/agents');
  vi.mocked(agentsApi.list).mockResolvedValue({
    data: { items, total_pages: 1, total_items: items.length },
  } as never);
}

describe('AgentList page', () => {
  it('renders page header', () => {
    renderList();
    expect(screen.getByText('Agents')).toBeInTheDocument();
  });

  it('renders agent rows', async () => {
    renderList();
    expect(await screen.findByText('agent-001')).toBeInTheDocument();
    expect(screen.getByText('agent-002')).toBeInTheDocument();
  });

  it('renders search input', () => {
    renderList();
    expect(screen.getByLabelText('Search agents')).toBeInTheDocument();
  });

  it('renders state and mode filter selects', () => {
    renderList();
    expect(screen.getByLabelText('Filter by state')).toBeInTheDocument();
    expect(screen.getByLabelText('Filter by mode')).toBeInTheDocument();
  });

  it('renders Show All Agents reset button', () => {
    renderList();
    expect(screen.getByText('Show All Agents')).toBeInTheDocument();
  });

  it('renders agent state chart section', async () => {
    renderList();
    await screen.findByText('agent-001');
    expect(screen.getByText('Agent State Distribution')).toBeInTheDocument();
  });

  it('renders columns with expected headers', async () => {
    renderList();
    await screen.findByText('agent-001');
    expect(screen.getByText('Agent ID')).toBeInTheDocument();
    expect(screen.getByText('IP:Port')).toBeInTheDocument();
    expect(screen.getByText('Mode')).toBeInTheDocument();
    expect(screen.getByText('State')).toBeInTheDocument();
    expect(screen.getByText('Last Attestation')).toBeInTheDocument();
    expect(screen.getByText('Failures')).toBeInTheDocument();
  });

  it('displays IP:port for agents', async () => {
    renderList();
    expect(await screen.findByText('10.0.0.1:9002')).toBeInTheDocument();
    expect(screen.getByText('10.0.0.2:9002')).toBeInTheDocument();
  });

  it('updates search param on search input change', async () => {
    renderList();
    const input = screen.getByLabelText('Search agents');
    fireEvent.change(input, { target: { value: 'agent-001' } });
    expect((input as HTMLInputElement).value).toBe('agent-001');
  });

  it('changes state filter via select', async () => {
    renderList();
    await screen.findByText('agent-001');
    const select = screen.getByLabelText('Filter by state');
    fireEvent.change(select, { target: { value: 'FAILED' } });
    expect((select as HTMLSelectElement).value).toBe('FAILED');
  });

  it('changes mode filter via select', async () => {
    renderList();
    await screen.findByText('agent-001');
    const select = screen.getByLabelText('Filter by mode');
    fireEvent.change(select, { target: { value: 'Pull' } });
    expect((select as HTMLSelectElement).value).toBe('Pull');
  });

  it('navigates to agent detail on row click', async () => {
    renderList();
    const row = await screen.findByText('agent-001');
    fireEvent.click(row.closest('tr')!);
    expect(mockNavigate).toHaveBeenCalledWith('/agents/agent-001');
  });

  it('resets filters when Show All Agents is clicked', async () => {
    renderList();
    await screen.findByText('agent-001');
    fireEvent.click(screen.getByText('Show All Agents'));
  });

  it('shows error state when query fails', async () => {
    const { agentsApi } = await import('@/api/agents');
    vi.mocked(agentsApi.list).mockRejectedValue(new Error('Network error'));
    renderList();
    expect(await screen.findByText('Failed to load agents')).toBeInTheDocument();
    vi.mocked(agentsApi.list).mockResolvedValue({
      data: {
        items: [
          { id: 'agent-001', ip: '10.0.0.1', port: 9002, state: 'GET_QUOTE', attestation_mode: 'Pull', last_attestation: '2025-06-01T10:00:00Z', failure_count: 0 },
        ],
        total_pages: 1,
        total_items: 1,
      },
    } as never);
  });

  it('shows loading state initially', () => {
    renderList();
    expect(screen.getByText('Loading agents...')).toBeInTheDocument();
  });

  it('offers the grouped pull-mode options without the dead RETRY entry or transient START/SAVED', () => {
    renderList();
    const values = Array.from(screen.getByLabelText('Filter by state').querySelectorAll('option'))
      .map((option) => (option as HTMLOptionElement).value);
    expect(values).toEqual(expect.arrayContaining([
      'GET_QUOTE', 'PROVIDE_V', 'REGISTERED', 'FAILED', 'TERMINATED', 'INVALID_QUOTE', 'TENANT_FAILED',
    ]));
    expect(values).not.toContain('RETRY');
    expect(values).not.toContain('START');
    expect(values).not.toContain('SAVED');
  });

  it('renders retry-state rows with their states.py labels and warning badges', async () => {
    await stubListItems([
      { id: 'q-agent', ip: '10.0.0.1', port: 9002, state: 'GET_QUOTE', attestation_mode: 'Pull', last_attestation: null, failure_count: 0 },
      { id: 'qr-agent', ip: '10.0.0.2', port: 9002, state: 'GET_QUOTE_RETRY', attestation_mode: 'Pull', last_attestation: null, failure_count: 1 },
    ]);
    renderList();
    expect(await screen.findByText('qr-agent')).toBeInTheDocument();
    expect(screen.getByText('Get Quote (retry)')).toHaveClass('status-badge--warning');
    // 'Get Quote' also matches the filter option, so scope to the badge span.
    const badge = screen.getAllByText('Get Quote').find((el) => el.tagName === 'SPAN');
    expect(badge).toHaveClass('status-badge--success');
  });

  it('GET_QUOTE filter also matches GET_QUOTE_RETRY rows (SDD 3.3.3 grouped match)', async () => {
    await stubListItems([
      { id: 'q-agent', ip: '10.0.0.1', port: 9002, state: 'GET_QUOTE', attestation_mode: 'Pull', last_attestation: null, failure_count: 0 },
      { id: 'qr-agent', ip: '10.0.0.2', port: 9002, state: 'GET_QUOTE_RETRY', attestation_mode: 'Pull', last_attestation: null, failure_count: 1 },
      { id: 'f-agent', ip: '10.0.0.3', port: 9002, state: 'FAILED', attestation_mode: 'Pull', last_attestation: null, failure_count: 3 },
    ]);
    renderList();
    await screen.findByText('f-agent');
    fireEvent.change(screen.getByLabelText('Filter by state'), { target: { value: 'GET_QUOTE' } });
    // Wait for the POSITIVE result — the list unmounts while refetching.
    expect(await screen.findByText('q-agent')).toBeInTheDocument();
    expect(screen.getByText('qr-agent')).toBeInTheDocument();
    expect(screen.queryByText('f-agent')).not.toBeInTheDocument();
  });

  it('PROVIDE_V filter also matches PROVIDE_V_RETRY rows and no others', async () => {
    await stubListItems([
      { id: 'p-agent', ip: '10.0.0.1', port: 9002, state: 'PROVIDE_V', attestation_mode: 'Pull', last_attestation: null, failure_count: 0 },
      { id: 'pr-agent', ip: '10.0.0.2', port: 9002, state: 'PROVIDE_V_RETRY', attestation_mode: 'Pull', last_attestation: null, failure_count: 1 },
      { id: 'qr-agent', ip: '10.0.0.3', port: 9002, state: 'GET_QUOTE_RETRY', attestation_mode: 'Pull', last_attestation: null, failure_count: 1 },
    ]);
    renderList();
    await screen.findByText('qr-agent');
    fireEvent.change(screen.getByLabelText('Filter by state'), { target: { value: 'PROVIDE_V' } });
    // Wait for the POSITIVE result — the list unmounts while refetching.
    expect(await screen.findByText('p-agent')).toBeInTheDocument();
    expect(screen.getByText('pr-agent')).toBeInTheDocument();
    expect(screen.queryByText('qr-agent')).not.toBeInTheDocument();
  });

  it('arriving with the multi-state Failed drill-down filters rows and shows the filter in the select', async () => {
    await stubListItems([
      { id: 'failed-agent', ip: '10.0.0.1', port: 9002, state: 'FAILED', attestation_mode: 'Pull', last_attestation: null, failure_count: 3 },
      { id: 'fail-agent', ip: '10.0.0.2', port: 9002, state: 'FAIL', attestation_mode: 'Push', last_attestation: null, failure_count: 1 },
      { id: 'timeout-agent', ip: '10.0.0.3', port: 9002, state: 'TIMEOUT', attestation_mode: 'Push', last_attestation: null, failure_count: 0 },
      { id: 'ok-agent', ip: '10.0.0.4', port: 9002, state: 'GET_QUOTE', attestation_mode: 'Pull', last_attestation: null, failure_count: 0 },
    ]);
    renderList('/agents?state=FAILED,INVALID_QUOTE,TENANT_FAILED,FAIL');
    expect(await screen.findByText('failed-agent')).toBeInTheDocument();
    expect(screen.getByText('fail-agent')).toBeInTheDocument();
    expect(screen.queryByText('timeout-agent')).not.toBeInTheDocument();
    expect(screen.queryByText('ok-agent')).not.toBeInTheDocument();
    const select = screen.getByLabelText('Filter by state') as HTMLSelectElement;
    expect(select.value).toBe('FAILED,INVALID_QUOTE,TENANT_FAILED,FAIL');
    const selectedOption = Array.from(select.querySelectorAll('option'))
      .find((option) => (option as HTMLOptionElement).value === select.value);
    expect(selectedOption?.textContent).toBe('Failed, Invalid Quote, Tenant Quote Failed, Fail');
  });

  it('arriving with ?state=TIMEOUT shows only timeout rows', async () => {
    await stubListItems([
      { id: 'failed-agent', ip: '10.0.0.1', port: 9002, state: 'FAILED', attestation_mode: 'Pull', last_attestation: null, failure_count: 3 },
      { id: 'timeout-agent', ip: '10.0.0.3', port: 9002, state: 'TIMEOUT', attestation_mode: 'Push', last_attestation: null, failure_count: 0 },
    ]);
    renderList('/agents?state=TIMEOUT');
    expect(await screen.findByText('timeout-agent')).toBeInTheDocument();
    expect(screen.queryByText('failed-agent')).not.toBeInTheDocument();
    expect((screen.getByLabelText('Filter by state') as HTMLSelectElement).value).toBe('TIMEOUT');
  });
});

describe('AgentList in Direct Mode — state handling (SDD 3.3.3)', () => {
  function directRow(id: string, state: DirectAgentRow['state']): DirectAgentRow {
    return {
      id,
      ip: '10.0.0.1',
      port: 9002,
      state,
      operational_state: 0,
      last_attestation: null,
      severity_level: null,
      last_event_id: null,
    };
  }

  beforeEach(() => {
    useConnectionModeStore.setState({
      mode: 'direct',
      verifierUrl: 'https://verifier:8881',
      registrarUrl: 'https://registrar:8891',
    });
  });

  it('renders Verifier rows and hides the push-mode filter group', async () => {
    directFleetState.data = [
      directRow('d-quote', 'GET_QUOTE'),
      directRow('d-quote-retry', 'GET_QUOTE_RETRY'),
    ];
    renderList();
    expect(await screen.findByText('d-quote')).toBeInTheDocument();
    expect(screen.getByText('Get Quote (retry)')).toBeInTheDocument();
    const values = Array.from(screen.getByLabelText('Filter by state').querySelectorAll('option'))
      .map((option) => (option as HTMLOptionElement).textContent);
    expect(values).not.toContain('Pass');
    expect(values).not.toContain('Timeout');
  });

  it('applies the grouped match to the polled Verifier fleet', async () => {
    directFleetState.data = [
      directRow('d-quote', 'GET_QUOTE'),
      directRow('d-quote-retry', 'GET_QUOTE_RETRY'),
      directRow('d-provide-retry', 'PROVIDE_V_RETRY'),
      directRow('d-failed', 'FAILED'),
    ];
    renderList();
    await screen.findByText('d-failed');

    fireEvent.change(screen.getByLabelText('Filter by state'), { target: { value: 'GET_QUOTE' } });
    expect(await screen.findByText('d-quote')).toBeInTheDocument();
    expect(screen.getByText('d-quote-retry')).toBeInTheDocument();
    expect(screen.queryByText('d-provide-retry')).not.toBeInTheDocument();
    expect(screen.queryByText('d-failed')).not.toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Filter by state'), { target: { value: 'PROVIDE_V' } });
    expect(await screen.findByText('d-provide-retry')).toBeInTheDocument();
    expect(screen.queryByText('d-quote')).not.toBeInTheDocument();
  });

  it('transient START/SAVED rows display correctly but match no filter option', async () => {
    directFleetState.data = [
      directRow('d-start', 'START'),
      directRow('d-saved', 'SAVED'),
    ];
    renderList();
    expect(await screen.findByText('d-start')).toBeInTheDocument();
    expect(screen.getByText('Start')).toBeInTheDocument();
    expect(screen.getByText('Saved')).toBeInTheDocument();

    for (const option of ['GET_QUOTE', 'PROVIDE_V', 'REGISTERED', 'FAILED', 'TERMINATED', 'INVALID_QUOTE', 'TENANT_FAILED']) {
      fireEvent.change(screen.getByLabelText('Filter by state'), { target: { value: option } });
      await waitFor(() => expect(screen.queryByText('d-start')).not.toBeInTheDocument());
    }
  });
});

function signInAs(role: 'viewer' | 'operator' | 'admin') {
  useAuthStore.setState({
    user: { id: 'u1', name: 'Test User', role },
    isAuthenticated: true,
  });
}

describe('AgentList — bulk Delete (FR-016 / FR-019)', () => {
  it('renders the bulk toolbar with a disabled Delete button for Admin', async () => {
    signInAs('admin');
    renderList();
    expect(await screen.findByText('agent-001')).toBeInTheDocument();
    const deleteButton = screen.getByRole('button', { name: 'Delete' });
    expect(deleteButton).toBeDisabled();
  });

  it.each(['viewer', 'operator'] as const)(
    'does NOT render Delete controls for %s (FR-019)',
    async (role) => {
      signInAs(role);
      renderList();
      expect(await screen.findByText('agent-001')).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Delete' })).not.toBeInTheDocument();
      expect(screen.queryByLabelText('Bulk actions')).not.toBeInTheDocument();
      expect(screen.queryByLabelText('Select all rows')).not.toBeInTheDocument();
    },
  );

  it('enables Delete once rows are selected and sends every checked id', async () => {
    signInAs('admin');
    const { qc } = renderList();
    const invalidateSpy = vi.spyOn(qc, 'invalidateQueries');
    expect(await screen.findByText('agent-001')).toBeInTheDocument();

    const deleteButton = screen.getByRole('button', { name: 'Delete' });
    fireEvent.click(screen.getByLabelText('Select row agent-001'));
    fireEvent.click(screen.getByLabelText('Select row agent-002'));
    await waitFor(() => expect(deleteButton).toBeEnabled());

    fireEvent.click(deleteButton);
    const dialog = await screen.findByRole('dialog', { name: 'Delete selected agents?' });
    expect(dialog.textContent).toContain('2');
    expect(dialog.textContent).toContain('irreversible');

    fireEvent.click(within(dialog).getByRole('button', { name: 'Delete' }));

    const { agentsApi } = await import('@/api/agents');
    await waitFor(() =>
      expect(agentsApi.bulkAction).toHaveBeenCalledWith(['agent-001', 'agent-002'], 'delete'));
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['agents'] });
    expect(await screen.findByText('Agents deleted')).toBeInTheDocument();
    // Selection clears after a successful bulk delete.
    expect(screen.getByLabelText('Select row agent-001')).not.toBeChecked();
    expect(screen.getByLabelText('Select row agent-002')).not.toBeChecked();
  });

  it('shows an error toast and keeps the state intact on API failure', async () => {
    signInAs('admin');
    const { agentsApi } = await import('@/api/agents');
    vi.mocked(agentsApi.bulkAction).mockRejectedValueOnce({
      response: {
        status: 502,
        data: { error: { code: 'VERIFIER_UNREACHABLE', message: 'verifier unreachable' } },
      },
    } as never);
    renderList();
    expect(await screen.findByText('agent-001')).toBeInTheDocument();

    fireEvent.click(screen.getByLabelText('Select row agent-001'));
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    const dialog = await screen.findByRole('dialog', { name: 'Delete selected agents?' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Delete' }));

    expect(await screen.findByText('verifier unreachable')).toBeInTheDocument();
    // No state corruption: the selection and rows are untouched.
    expect(screen.getByLabelText('Select row agent-001')).toBeChecked();
    expect(screen.getByText('agent-002')).toBeInTheDocument();
  });
});

describe('AgentList — bulk Delete chained Registrar removal (FR-109)', () => {
  async function openBulkDeleteDialog() {
    renderList();
    expect(await screen.findByText('agent-001')).toBeInTheDocument();
    fireEvent.click(screen.getByLabelText('Select row agent-001'));
    fireEvent.click(screen.getByLabelText('Select row agent-002'));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Delete' })).toBeEnabled());
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    return screen.findByRole('dialog', { name: 'Delete selected agents?' });
  }

  it('offers the registration-removal checkbox unchecked by default with the explanatory text', async () => {
    signInAs('admin');
    const dialog = await openBulkDeleteDialog();

    const checkbox = within(dialog).getByLabelText('Also delete Registrar registration');
    expect(checkbox).not.toBeChecked();
    expect(dialog.textContent).toContain(
      'A removed registration requires the agent to re-register with the Registrar before it can be re-attested.',
    );
  });

  it('unchecked confirm sends no remove_registration flag for the whole selection', async () => {
    signInAs('admin');
    const dialog = await openBulkDeleteDialog();

    fireEvent.click(within(dialog).getByRole('button', { name: 'Delete' }));

    const { agentsApi } = await import('@/api/agents');
    await waitFor(() =>
      expect(agentsApi.bulkAction).toHaveBeenCalledWith(['agent-001', 'agent-002'], 'delete'));
    expect(agentsApi.bulkAction).toHaveBeenCalledTimes(1);
    expect(await screen.findByText('Agents deleted')).toBeInTheDocument();
  });

  it('checked confirm sends remove_registration for the whole selection', async () => {
    signInAs('admin');
    const { agentsApi } = await import('@/api/agents');
    vi.mocked(agentsApi.bulkAction).mockResolvedValueOnce({
      data: {
        action: 'delete',
        total: 2,
        succeeded: 2,
        failed: 0,
        registration: { requested: true, succeeded: 2, failed: 0, failures: [] },
      },
    } as never);
    const dialog = await openBulkDeleteDialog();

    fireEvent.click(within(dialog).getByLabelText('Also delete Registrar registration'));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Delete' }));

    await waitFor(() =>
      expect(agentsApi.bulkAction).toHaveBeenCalledWith(
        ['agent-001', 'agent-002'],
        'delete',
        { remove_registration: true },
      ));
    expect(await screen.findByText(/removed from the Keylime Verifier and their registrations were removed from the Registrar/)).toBeInTheDocument();
  });

  it('summarizes partial Registrar-deletion failures per the FR-016 pattern', async () => {
    signInAs('admin');
    const { agentsApi } = await import('@/api/agents');
    vi.mocked(agentsApi.bulkAction).mockResolvedValueOnce({
      data: {
        action: 'delete',
        total: 2,
        succeeded: 2,
        failed: 0,
        registration: {
          requested: true,
          succeeded: 1,
          failed: 1,
          failures: [{ agent_id: 'agent-002', reason: 'Registrar returned HTTP 503' }],
        },
      },
    } as never);
    const dialog = await openBulkDeleteDialog();

    fireEvent.click(within(dialog).getByLabelText('Also delete Registrar registration'));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Delete' }));

    const warning = await screen.findByText('Registrar registrations not fully removed');
    expect(warning.closest('.toast')).toHaveClass('toast--warning');
    expect(screen.getByText(/1 succeeded, 1 failed/)).toBeInTheDocument();
    expect(screen.getByText(/agent-002: Registrar returned HTTP 503/)).toBeInTheDocument();
    // Verifier deletions are not rolled back — the plain summary never claims failure there.
    expect(screen.queryByText('Bulk delete failed')).not.toBeInTheDocument();
  });
});
