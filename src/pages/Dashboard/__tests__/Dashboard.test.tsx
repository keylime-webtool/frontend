import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Dashboard } from '../Dashboard';

vi.mock('react-router', async () => {
  const actual = await vi.importActual('react-router');
  return {
    ...actual,
    useNavigate: () => vi.fn(),
    useOutletContext: () => ({ timeRange: '24h' }),
  };
});

vi.mock('@/api/agents', () => ({
  agentsApi: {
    list: vi.fn().mockResolvedValue({
      data: {
        items: [
          { id: 'a1', state: 'GET_QUOTE', attestation_mode: 'Pull' },
          { id: 'a2', state: 'FAILED', attestation_mode: 'Pull' },
          { id: 'a3', state: 'PASS', attestation_mode: 'Push' },
          { id: 'a4', state: 'TIMEOUT', attestation_mode: 'Push' },
        ],
        total_items: 4,
      },
    }),
  },
}));

vi.mock('@/api/attestations', () => ({
  attestationsApi: {
    summary: vi.fn().mockResolvedValue({ data: null }),
    timeline: vi.fn().mockResolvedValue({ data: [] }),
  },
}));

vi.mock('@/api/alerts', () => ({
  alertsApi: {
    summary: vi.fn().mockResolvedValue({
      data: { active_alerts: 5, active_critical: 2, critical: 2, warnings: 3, info: 1 },
    }),
    list: vi.fn().mockResolvedValue({
      data: {
        items: [
          { id: 'al1', severity: 'critical', type: 'attestation_failure', state: 'new', description: 'test', affected_agents: ['a1'], created_timestamp: '2025-01-01' },
          { id: 'al2', severity: 'warning', type: 'cert_expiry', state: 'acknowledged', description: 'test2', affected_agents: [], created_timestamp: '2025-01-02' },
        ],
      },
    }),
  },
}));

vi.mock('@/api/client', () => ({
  default: { get: vi.fn() },
  getBackendUrl: () => 'http://localhost:8080',
}));

function renderDashboard() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter>
        <Dashboard />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('Dashboard', () => {
  it('renders fleet overview header', () => {
    renderDashboard();
    expect(screen.getByText('Fleet Overview')).toBeInTheDocument();
  });

  it('renders KPI cards', async () => {
    renderDashboard();
    expect(await screen.findByText('Total Agents')).toBeInTheDocument();
    expect(screen.getByText('Attestation Success Rate')).toBeInTheDocument();
    expect(screen.getByText('Failed Attestations')).toBeInTheDocument();
    expect(screen.getByText('Urgent Alerts')).toBeInTheDocument();
  });

  it('Failed/Timed-Out Attestations cards drill into differentiated record lists (Backend Mode)', async () => {
    renderDashboard();
    // Values fall back to the agent-state-derived counts (1 failed, 1 timed
    // out of 4 attested); the drill-down follows the event-count semantics
    // of those cards: Attestation Analytics pre-filtered per outcome.
    expect(await screen.findByRole('link', { name: 'Failed Attestations: 1' }))
      .toHaveAttribute('href', '/attestations?result=failed');
    expect(await screen.findByRole('link', { name: 'Timed-Out Attestations: 1' }))
      .toHaveAttribute('href', '/attestations?result=timed_out');
  });

  it('uses fallback agent attestation stats when summary is null', async () => {
    renderDashboard();
    // 4 attested agents (GET_QUOTE, FAILED, PASS, TIMEOUT); 1 failed + 1 timed out → 50%
    expect(await screen.findByText('50.00%')).toBeInTheDocument();
  });

  it('renders total agents from API', async () => {
    renderDashboard();
    expect(await screen.findByText('4')).toBeInTheDocument();
  });

  it('renders alert summary subtitle', async () => {
    renderDashboard();
    expect(await screen.findByText('2 active critical, 3 active warnings')).toBeInTheDocument();
  });

  it('renders chart dimension toggle buttons', async () => {
    renderDashboard();
    await screen.findByText('Total Agents');
    expect(screen.getByText('severity')).toBeInTheDocument();
    expect(screen.getByText('type')).toBeInTheDocument();
    expect(screen.getByText('state')).toBeInTheDocument();
  });

  it('switches alert chart dimension on button click', async () => {
    renderDashboard();
    await screen.findByText('Total Agents');
    const typeBtn = screen.getByText('type');
    fireEvent.click(typeBtn);
    expect(typeBtn).toHaveStyle({ fontWeight: '600' });
    const sevBtn = screen.getByText('severity');
    expect(sevBtn).toHaveStyle({ fontWeight: '400' });
  });

  it('renders attestation timeline placeholder when no data', async () => {
    renderDashboard();
    expect(await screen.findByText('No attestation timeline data')).toBeInTheDocument();
  });

  it('shows no alert data placeholder when alerts are empty', async () => {
    const { alertsApi } = await import('@/api/alerts');
    vi.mocked(alertsApi.list).mockResolvedValueOnce({
      data: { items: [] },
    } as never);
    renderDashboard();
    expect(await screen.findByText('No alert data to display')).toBeInTheDocument();
  });

  it('shows a load-error placeholder with retry when the alerts request fails', async () => {
    const { alertsApi } = await import('@/api/alerts');
    vi.mocked(alertsApi.list).mockRejectedValueOnce(new Error('Network Error'));
    renderDashboard();
    expect(await screen.findByText('Failed to load alert data')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Retry' })).toBeInTheDocument();
    expect(screen.queryByText('No alert data to display')).not.toBeInTheDocument();
  });

  it('marks retained alert data stale when a refetch fails', async () => {
    const { alertsApi } = await import('@/api/alerts');
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter>
          <Dashboard />
        </MemoryRouter>
      </QueryClientProvider>,
    );
    expect(await screen.findByText('Total Agents')).toBeInTheDocument();
    vi.mocked(alertsApi.list).mockRejectedValueOnce(new Error('Network Error'));
    await act(async () => {
      await qc.invalidateQueries({ queryKey: ['alerts', 'dashboard'] });
    });
    expect(await screen.findByText(/Alert data may be stale/)).toBeInTheDocument();
  });

  it('shows a load-error placeholder when the attestation timeline request fails', async () => {
    const { attestationsApi } = await import('@/api/attestations');
    vi.mocked(attestationsApi.timeline).mockRejectedValueOnce(new Error('Network Error'));
    renderDashboard();
    expect(await screen.findByText('Failed to load attestation timeline')).toBeInTheDocument();
    expect(screen.queryByText('No attestation timeline data')).not.toBeInTheDocument();
  });

  it('renders 100.0% when all agents are passing', async () => {
    const { agentsApi } = await import('@/api/agents');
    vi.mocked(agentsApi.list).mockResolvedValueOnce({
      data: {
        items: [
          { id: 'a1', state: 'PASS', attestation_mode: 'Pull' },
          { id: 'a2', state: 'GET_QUOTE', attestation_mode: 'Push' },
        ],
        total_items: 2,
      },
    } as never);
    renderDashboard();
    expect(await screen.findByText('100.0%')).toBeInTheDocument();
  });

  it('uses attestation summary when available', async () => {
    const { attestationsApi } = await import('@/api/attestations');
    vi.mocked(attestationsApi.summary).mockResolvedValueOnce({
      data: { success_rate: 95.55, total_failed: 4, total_attested: 89 },
    } as never);
    renderDashboard();
    expect(await screen.findByText('95.55%')).toBeInTheDocument();
  });

  it('renders failed attestation count from summary', async () => {
    const { attestationsApi } = await import('@/api/attestations');
    vi.mocked(attestationsApi.summary).mockResolvedValueOnce({
      data: { success_rate: 90, total_failed: 7, total_timed_out: 3, total_attested: 70 },
    } as never);
    renderDashboard();
    expect(await screen.findByText('7')).toBeInTheDocument();
  });

  it('renders timed-out attestations KPI card', async () => {
    renderDashboard();
    expect(await screen.findByText('Timed-Out Attestations')).toBeInTheDocument();
  });

  it('renders timed-out count from fallback agent states', async () => {
    renderDashboard();
    const timedOutCard = await screen.findByText('Timed-Out Attestations');
    expect(timedOutCard).toBeInTheDocument();
  });

  it('renders timed-out count from summary when available', async () => {
    const { attestationsApi } = await import('@/api/attestations');
    vi.mocked(attestationsApi.summary).mockResolvedValueOnce({
      data: { success_rate: 85, total_failed: 10, total_timed_out: 8, total_attested: 100 },
    } as never);
    renderDashboard();
    expect(await screen.findByText('8')).toBeInTheDocument();
  });

  it('computes three-way success rate excluding both failed and timed-out', async () => {
    const { agentsApi } = await import('@/api/agents');
    vi.mocked(agentsApi.list).mockResolvedValueOnce({
      data: {
        items: [
          { id: 'a1', state: 'PASS', attestation_mode: 'Push' },
          { id: 'a2', state: 'PASS', attestation_mode: 'Push' },
          { id: 'a3', state: 'FAIL', attestation_mode: 'Push' },
          { id: 'a4', state: 'TIMEOUT', attestation_mode: 'Push' },
          { id: 'a5', state: 'TIMEOUT', attestation_mode: 'Push' },
        ],
        total_items: 5,
      },
    } as never);
    renderDashboard();
    // 5 attested, 1 fail + 2 timeout → success = 2/5 = 40%
    expect(await screen.findByText('40.00%')).toBeInTheDocument();
  });

  it('counts retrying agents as attesting with their base states (FR-104 KPI parity)', async () => {
    const { agentsApi } = await import('@/api/agents');
    vi.mocked(agentsApi.list).mockResolvedValueOnce({
      data: {
        items: [
          { id: 'a1', state: 'GET_QUOTE', attestation_mode: 'Pull' },
          { id: 'a2', state: 'GET_QUOTE_RETRY', attestation_mode: 'Pull' },
          { id: 'a3', state: 'PROVIDE_V_RETRY', attestation_mode: 'Pull' },
          { id: 'a4', state: 'FAILED', attestation_mode: 'Pull' },
        ],
        total_items: 4,
      },
    } as never);
    renderDashboard();
    // Retry agents are in the attesting bucket and not punished as
    // failures: (4 - 1 failed) / 4 = 75%.
    expect(await screen.findByText('75.00%')).toBeInTheDocument();
    expect(screen.getByText('1')).toBeInTheDocument();
  });
});
