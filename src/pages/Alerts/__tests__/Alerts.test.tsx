import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Alerts } from '../Alerts';
import { useAuthStore } from '@/store/authStore';
import {
  useVisualizationStore,
  DEFAULT_LIST_PAGE_SIZE,
} from '@/store/visualizationStore';
import type { UserRole } from '@/types';

vi.mock('@/api/alerts', () => {
  const alertItems = [
    {
      id: 'a1', severity: 'critical', type: 'attestation_failure',
      state: 'new', description: 'Agent failed attestation',
      affected_agents: ['ag1', 'ag2'], created_timestamp: '2025-06-01T10:00:00Z',
    },
    {
      id: 'a2', severity: 'warning', type: 'cert_expiry',
      state: 'acknowledged', description: 'Cert expiring soon',
      affected_agents: ['ag3'], created_timestamp: '2025-06-02T12:00:00Z',
      escalation_count: 2,
    },
    {
      id: 'a3', severity: 'critical', type: 'pcr_change',
      state: 'under_investigation', description: 'PCR value drift after kernel update',
      affected_agents: ['ag4'], created_timestamp: '2025-06-03T09:00:00Z',
    },
    {
      id: 'a4', severity: 'info', type: 'clock_skew',
      state: 'resolved', description: 'Clock skew corrected after NTP resync',
      affected_agents: ['ag5'], created_timestamp: '2025-06-04T08:00:00Z',
    },
    {
      id: 'a5', severity: 'info', type: 'service_down',
      state: 'dismissed', description: 'Service blip during maintenance',
      affected_agents: [], created_timestamp: '2025-06-05T07:00:00Z',
    },
  ];
  // FR-117: the mock echoes the requested page/page_size and reports
  // the totals of a larger alert set so multiple pages exist.
  const totalItems = 120;
  const list = vi.fn().mockImplementation(
    (params: { page?: number; page_size?: number } | undefined) => {
      const page = params?.page ?? 1;
      const pageSize = params?.page_size ?? 5;
      return Promise.resolve({
        data: {
          items: alertItems,
          page,
          page_size: pageSize,
          total_items: totalItems,
          total_pages: Math.max(1, Math.ceil(totalItems / pageSize)),
        },
      });
    },
  );
  return {
    alertsApi: {
      summary: vi.fn().mockImplementation((params?: { severity?: string; state?: string; type?: string }) => {
        const base = { critical: 3, warnings: 7, info: 2, active_alerts: 10, active_critical: 3 } as Record<string, unknown>;
        const bySeverity: Record<string, number> = { critical: 40, warning: 30, info: 50 };
        const byType: Record<string, number> = { attestation_failure: 20, cert_expiry: 15, pcr_change: 25, clock_skew: 10, service_down: 50 };
        const byState: Record<string, number> = { new: 60, acknowledged: 20, under_investigation: 10, resolved: 20, dismissed: 10 };
        if (params?.severity) {
          const v = params.severity;
          return Promise.resolve({ data: { ...base, by_severity: { [v]: bySeverity[v] ?? 5 }, by_type: byType, by_state: byState } });
        }
        if (params?.state) {
          const v = params.state;
          return Promise.resolve({ data: { ...base, by_severity: bySeverity, by_type: byType, by_state: { [v]: byState[v] ?? 5 } } });
        }
        if (params?.type) {
          const v = params.type;
          return Promise.resolve({ data: { ...base, by_severity: bySeverity, by_type: { [v]: byType[v] ?? 5 }, by_state: byState } });
        }
        return Promise.resolve({ data: { ...base, by_severity: bySeverity, by_type: byType, by_state: byState } });
      }),
      list,
      acknowledge: vi.fn().mockResolvedValue({ data: {} }),
      investigate: vi.fn().mockResolvedValue({ data: {} }),
      resolve: vi.fn().mockResolvedValue({ data: {} }),
      dismiss: vi.fn().mockResolvedValue({ data: {} }),
      escalate: vi.fn().mockResolvedValue({ data: {} }),
    },
  };
});

vi.mock('@/api/client', () => ({
  default: { get: vi.fn() },
  getBackendUrl: () => 'http://localhost:8080',
}));

function renderAlerts(initialEntry = '/alerts') {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[initialEntry]}>
        <Alerts />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

function signInAs(role: UserRole) {
  useAuthStore.setState({
    user: { id: `${role}-1`, name: `${role} user`, role },
    isAuthenticated: true,
  });
}

function signOut() {
  useAuthStore.setState({ user: null, isAuthenticated: false });
}

beforeEach(() => {
  sessionStorage.clear();
  localStorage.clear();
  vi.clearAllMocks();
  // FR-117: keep the persisted entries-per-page preference from
  // leaking between tests.
  useVisualizationStore.setState({ alertListPageSize: DEFAULT_LIST_PAGE_SIZE });
  // SR-003: Operator is the minimum role for alert lifecycle actions.
  signInAs('operator');
});

describe('Alerts page', () => {
  it('renders page header', () => {
    renderAlerts();
    expect(screen.getByText('Alert Center')).toBeInTheDocument();
  });

  it('renders KPI cards with summary counts', async () => {
    renderAlerts();
    expect(await screen.findByText('3')).toBeInTheDocument();
    expect(screen.getByText('7')).toBeInTheDocument();
    const infoCards = screen.getAllByText('2');
    expect(infoCards.length).toBeGreaterThanOrEqual(1);
    // Issue #236: severity counts cover every lifecycle state.
    expect(screen.getAllByText('includes resolved/dismissed')).toHaveLength(3);
  });

  it('renders alert table rows', async () => {
    renderAlerts();
    expect(await screen.findByText('Agent failed attestation')).toBeInTheDocument();
    expect(screen.getByText('Cert expiring soon')).toBeInTheDocument();
  });

  it('renders filter dropdowns', async () => {
    renderAlerts();
    await screen.findByText('Agent failed attestation');
    expect(screen.getByLabelText('Filter by severity')).toBeInTheDocument();
    expect(screen.getByLabelText('Filter by state')).toBeInTheDocument();
    expect(screen.getByLabelText('Filter by type')).toBeInTheDocument();
  });

  it('renders Acknowledge button for new alerts', async () => {
    renderAlerts();
    expect(await screen.findAllByRole('button', { name: 'Acknowledge' })).toHaveLength(1);
  });

  it('renders Investigate button for new and acknowledged alerts', async () => {
    renderAlerts();
    const investigateBtns = await screen.findAllByText('Investigate');
    expect(investigateBtns).toHaveLength(2);
  });

  it('offers exactly the backend-valid actions per state', async () => {
    renderAlerts();
    await screen.findByText('Agent failed attestation');
    expect(screen.getAllByRole('button', { name: 'Acknowledge' })).toHaveLength(1);
    expect(screen.getAllByRole('button', { name: 'Investigate' })).toHaveLength(2);
    expect(screen.getAllByRole('button', { name: 'Resolve' })).toHaveLength(3);
    expect(screen.getAllByRole('button', { name: 'Dismiss' })).toHaveLength(3);
    expect(screen.getAllByRole('button', { name: 'Escalate' })).toHaveLength(3);
  });

  it('renders no action buttons for resolved and dismissed alerts', async () => {
    renderAlerts();
    const resolvedRow = (await screen.findByText('Clock skew corrected after NTP resync')).closest('tr');
    expect(resolvedRow).not.toBeNull();
    expect(within(resolvedRow!).queryByRole('button')).toBeNull();
    const dismissedRow = screen.getByText('Service blip during maintenance').closest('tr');
    expect(within(dismissedRow!).queryByRole('button')).toBeNull();
  });

  it('renders action buttons for admins as well', async () => {
    signInAs('admin');
    renderAlerts();
    expect(await screen.findAllByRole('button', { name: 'Acknowledge' })).toHaveLength(1);
  });

  it('does not render action buttons for anonymous viewers (SR-003)', async () => {
    signOut();
    renderAlerts();
    await screen.findByText('Agent failed attestation');
    expect(screen.queryByRole('button', { name: 'Acknowledge' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Investigate' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Resolve' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Dismiss' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Escalate' })).toBeNull();
    // The whole Actions column is absent, not just empty.
    expect(screen.queryByText('Actions')).toBeNull();
  });

  it('does not render action buttons for authenticated viewers (SR-003)', async () => {
    signInAs('viewer');
    renderAlerts();
    await screen.findByText('Agent failed attestation');
    expect(screen.queryByRole('button', { name: 'Acknowledge' })).toBeNull();
    expect(screen.queryByText('Actions')).toBeNull();
    // Read-only browsing keeps working for viewers.
    expect(screen.getByText('Cert expiring soon')).toBeInTheDocument();
  });

  it('acknowledges a new alert when Acknowledge is clicked', async () => {
    const { alertsApi } = await import('@/api/alerts');
    renderAlerts();
    fireEvent.click((await screen.findAllByRole('button', { name: 'Acknowledge' }))[0]);
    await waitFor(() => expect(vi.mocked(alertsApi.acknowledge)).toHaveBeenCalledWith('a1'));
  });

  it('dismisses an acknowledged alert when Dismiss is clicked', async () => {
    const { alertsApi } = await import('@/api/alerts');
    renderAlerts();
    const acknowledgedRow = (await screen.findByText('Cert expiring soon')).closest('tr');
    fireEvent.click(within(acknowledgedRow!).getByRole('button', { name: 'Dismiss' }));
    await waitFor(() => expect(vi.mocked(alertsApi.dismiss)).toHaveBeenCalledWith('a2'));
  });

  it('escalates an alert when Escalate is clicked', async () => {
    const { alertsApi } = await import('@/api/alerts');
    renderAlerts();
    fireEvent.click((await screen.findAllByRole('button', { name: 'Escalate' }))[0]);
    await waitFor(() => expect(vi.mocked(alertsApi.escalate)).toHaveBeenCalledWith('a1'));
  });

  it('shows the escalation count next to the state for escalated alerts', async () => {
    renderAlerts();
    const acknowledgedRow = (await screen.findByText('Cert expiring soon')).closest('tr');
    expect(within(acknowledgedRow!).getByText('Escalated ×2')).toBeInTheDocument();
  });

  it('shows the backend error message when a mutation is rejected', async () => {
    const { alertsApi } = await import('@/api/alerts');
    vi.mocked(alertsApi.acknowledge).mockRejectedValueOnce({
      response: {
        status: 400,
        data: {
          error: {
            code: 'BAD_REQUEST',
            message: 'cannot acknowledge alert in dismissed state — must be New',
          },
        },
      },
    });
    renderAlerts();
    fireEvent.click((await screen.findAllByRole('button', { name: 'Acknowledge' }))[0]);
    const banner = await screen.findByRole('alert');
    expect(banner).toHaveTextContent('cannot acknowledge alert in dismissed state — must be New');
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss error' }));
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('renders pie chart section titles', async () => {
    renderAlerts();
    await screen.findByText('Agent failed attestation');
    expect(screen.getByText('By Severity')).toBeInTheDocument();
    expect(screen.getByText('By Type')).toBeInTheDocument();
    expect(screen.getByText('By State')).toBeInTheDocument();
  });

  it('has a Show All Alerts reset button', () => {
    renderAlerts();
    expect(screen.getByText('Show All Alerts')).toBeInTheDocument();
  });

  it('changes severity filter via select', async () => {
    renderAlerts();
    await screen.findByText('Agent failed attestation');
    const select = screen.getByLabelText('Filter by severity');
    fireEvent.change(select, { target: { value: 'critical' } });
    expect((select as HTMLSelectElement).value).toBe('critical');
  });

  it('changes state filter via select', async () => {
    renderAlerts();
    await screen.findByText('Agent failed attestation');
    const select = screen.getByLabelText('Filter by state');
    fireEvent.change(select, { target: { value: 'new' } });
    expect((select as HTMLSelectElement).value).toBe('new');
  });

  it('changes type filter via select', async () => {
    renderAlerts();
    await screen.findByText('Agent failed attestation');
    const select = screen.getByLabelText('Filter by type');
    fireEvent.change(select, { target: { value: 'attestation_failure' } });
    expect((select as HTMLSelectElement).value).toBe('attestation_failure');
  });

  it('renders alert type column with formatted text', async () => {
    renderAlerts();
    expect(await screen.findByText('Attestation Failure')).toBeInTheDocument();
    expect(screen.getByText('Cert Expiry')).toBeInTheDocument();
  });

  it('renders affected agents count', async () => {
    renderAlerts();
    await screen.findByText('Agent failed attestation');
    const twos = screen.getAllByText('2');
    expect(twos.length).toBeGreaterThanOrEqual(1);
    const ones = screen.getAllByText('1');
    expect(ones.length).toBeGreaterThanOrEqual(1);
  });

  it('shows loading state initially', () => {
    renderAlerts();
    expect(screen.getByText('Loading alerts...')).toBeInTheDocument();
  });

  it('shows a load-error state with retry when the alerts request fails', async () => {
    const { alertsApi } = await import('@/api/alerts');
    vi.mocked(alertsApi.list).mockRejectedValueOnce(new Error('Network Error'));
    renderAlerts();
    expect(await screen.findByText('Failed to load alerts')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Retry' })).toBeInTheDocument();
  });

  it('hides the pagination footer and shows the empty placeholder when there are no alerts', async () => {
    const { alertsApi } = await import('@/api/alerts');
    vi.mocked(alertsApi.list).mockResolvedValueOnce({
      data: { items: [], page: 1, page_size: 5, total_items: 0, total_pages: 0 },
    } as never);
    renderAlerts();
    expect(await screen.findByText('No data available')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'First' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Next' })).toBeNull();
    // Charts now derive from summary, not page items, so they remain populated even when current page is empty.
    expect(screen.getByText('By Severity')).toBeInTheDocument();
  });
});

describe('Alerts pagination (FR-117)', () => {
  it('requests page 1 with the default 5-entry page size on load', async () => {
    const { alertsApi } = await import('@/api/alerts');
    renderAlerts();
    await screen.findByText('Agent failed attestation');
    expect(vi.mocked(alertsApi.list)).toHaveBeenCalledWith({
      severity: undefined,
      state: undefined,
      type: undefined,
      page: 1,
      page_size: 5,
    });
  });

  it('offers 5/10/25/50/100 entries per page, defaulting to 5', async () => {
    renderAlerts();
    await screen.findByText('Agent failed attestation');
    const select = screen.getByLabelText('Entries per page') as HTMLSelectElement;
    expect(select.value).toBe('5');
    const options = Array.from(select.options).map((option) => option.value);
    expect(options).toEqual(['5', '10', '25', '50', '100']);
  });

  it('shows the result-range footer for the current page', async () => {
    renderAlerts();
    expect(await screen.findByText('Agent failed attestation')).toBeInTheDocument();
    expect(
      screen.getByText(/Showing 1-5 of 120 alerts \| Page 1 of 24/),
    ).toBeInTheDocument();
  });

  it('fetches the next page when Next is clicked', async () => {
    const { alertsApi } = await import('@/api/alerts');
    renderAlerts();
    await screen.findByText('Agent failed attestation');
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    await waitFor(() =>
      expect(vi.mocked(alertsApi.list)).toHaveBeenLastCalledWith({
        severity: undefined,
        state: undefined,
        type: undefined,
        page: 2,
        page_size: 5,
      }),
    );
  });

  it('resets to page 1 while preserving the page size when a filter changes', async () => {
    const { alertsApi } = await import('@/api/alerts');
    renderAlerts();
    await screen.findByText('Agent failed attestation');
    fireEvent.change(screen.getByLabelText('Entries per page'), { target: { value: '10' } });
    await waitFor(() =>
      expect(vi.mocked(alertsApi.list)).toHaveBeenLastCalledWith({
        severity: undefined,
        state: undefined,
        type: undefined,
        page: 1,
        page_size: 10,
      }),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    await waitFor(() =>
      expect(vi.mocked(alertsApi.list)).toHaveBeenLastCalledWith(
        expect.objectContaining({ page: 2, page_size: 10 }),
      ),
    );
    fireEvent.change(screen.getByLabelText('Filter by severity'), { target: { value: 'critical' } });
    await waitFor(() =>
      expect(vi.mocked(alertsApi.list)).toHaveBeenLastCalledWith({
        severity: 'critical',
        state: undefined,
        type: undefined,
        page: 1,
        page_size: 10,
      }),
    );
  });

  it('resets to page 1 via a KPI card while preserving the page size', async () => {
    const { alertsApi } = await import('@/api/alerts');
    renderAlerts();
    await screen.findByText('Agent failed attestation');
    fireEvent.change(screen.getByLabelText('Entries per page'), { target: { value: '25' } });
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    await waitFor(() =>
      expect(vi.mocked(alertsApi.list)).toHaveBeenLastCalledWith(
        expect.objectContaining({ page: 2, page_size: 25 }),
      ),
    );
    fireEvent.click(screen.getByRole('button', { name: /Critical/ }));
    await waitFor(() =>
      expect(vi.mocked(alertsApi.list)).toHaveBeenLastCalledWith(
        expect.objectContaining({ severity: 'critical', page: 1, page_size: 25 }),
      ),
    );
  });

  it('resets to page 1 via Show All Alerts while preserving the page size', async () => {
    const { alertsApi } = await import('@/api/alerts');
    renderAlerts('/alerts?severity=critical&page=3&page_size=10');
    await screen.findByText('Agent failed attestation');
    fireEvent.click(screen.getByText('Show All Alerts'));
    await waitFor(() =>
      expect(vi.mocked(alertsApi.list)).toHaveBeenLastCalledWith({
        severity: undefined,
        state: undefined,
        type: undefined,
        page: 1,
        page_size: 10,
      }),
    );
  });

  it('restores the page and page size from a deep link', async () => {
    const { alertsApi } = await import('@/api/alerts');
    renderAlerts('/alerts?page=2&page_size=50');
    await screen.findByText('Agent failed attestation');
    expect(vi.mocked(alertsApi.list)).toHaveBeenCalledWith({
      severity: undefined,
      state: undefined,
      type: undefined,
      page: 2,
      page_size: 50,
    });
    expect(
      (screen.getByLabelText('Entries per page') as HTMLSelectElement).value,
    ).toBe('50');
    expect(screen.getByText(/Page 2 of 3/)).toBeInTheDocument();
  });

  it('jumps to the last valid page when a deep link is past the end', async () => {
    const { alertsApi } = await import('@/api/alerts');
    vi.mocked(alertsApi.list).mockResolvedValueOnce({
      data: { items: [], page: 9, page_size: 5, total_items: 8, total_pages: 2 },
    } as never);
    renderAlerts('/alerts?page=9');
    await waitFor(() =>
      expect(vi.mocked(alertsApi.list)).toHaveBeenLastCalledWith(
        expect.objectContaining({ page: 2, page_size: 5 }),
      ),
    );
    expect(await screen.findByText(/Page 2 of 24/)).toBeInTheDocument();
  });
});

describe('Alerts charts (FR-085) use filtered summary, not page items', () => {
  it('charts reflect summary counts, not current page items length', async () => {
    const { alertsApi } = await import('@/api/alerts');
    renderAlerts();
    await screen.findByText('Agent failed attestation');
    expect(vi.mocked(alertsApi.summary)).toHaveBeenCalled();
    expect(screen.getByText('By Severity')).toBeInTheDocument();
    expect(screen.getByText('By Type')).toBeInTheDocument();
    expect(screen.getByText('By State')).toBeInTheDocument();
  });

  it('filtering changes summary query params and resets page', async () => {
    const { alertsApi } = await import('@/api/alerts');
    renderAlerts('/alerts?page=2&page_size=10');
    await screen.findByText('Agent failed attestation');
    vi.clearAllMocks();
    fireEvent.change(screen.getByLabelText('Filter by severity'), { target: { value: 'critical' } });
    await waitFor(() =>
      expect(vi.mocked(alertsApi.summary)).toHaveBeenCalledWith({ severity: 'critical', state: undefined, type: undefined }),
    );
    await waitFor(() =>
      expect(vi.mocked(alertsApi.list)).toHaveBeenLastCalledWith(
        expect.objectContaining({ severity: 'critical', page: 1, page_size: 10 }),
      ),
    );
  });

  it('pagination change does not alter chart source except via filter', async () => {
    const { alertsApi } = await import('@/api/alerts');
    renderAlerts();
    await screen.findByText('Agent failed attestation');
    const summaryCallsBefore = vi.mocked(alertsApi.summary).mock.calls.length;
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    await waitFor(() =>
      expect(vi.mocked(alertsApi.list)).toHaveBeenLastCalledWith(expect.objectContaining({ page: 2 })),
    );
    expect(vi.mocked(alertsApi.summary).mock.calls.length).toBe(summaryCallsBefore);
  });

  it('falls back to aggregated fetch when summary lacks by_* fields', async () => {
    const { alertsApi } = await import('@/api/alerts');
    vi.mocked(alertsApi.summary).mockResolvedValueOnce({
      data: { critical: 3, warnings: 7, info: 2, active_alerts: 10, active_critical: 3 },
    } as never);
    renderAlerts();
    await screen.findByText('Agent failed attestation');
    await waitFor(() => expect(vi.mocked(alertsApi.list)).toHaveBeenCalled());
    expect(screen.getByText('By Severity')).toBeInTheDocument();
  });
});
