import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Sidebar } from '../Sidebar';
import { useConnectionModeStore } from '@/store/connectionModeStore';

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

function renderSidebar() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter>
        <Sidebar />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const BACKEND_NAV_LABELS = [
  'Dashboard', 'Agents', 'Policies', 'Alerts', 'Attestations',
  'Certificates', 'Performance', 'Audit Log', 'Integrations', 'Settings',
];

const DIRECT_NAV_LABELS = ['Dashboard', 'Agents', 'Integrations', 'Settings'];
const DIRECT_HIDDEN_LABELS = ['Policies', 'Alerts', 'Attestations', 'Certificates', 'Performance', 'Audit Log'];

describe('Sidebar', () => {
  beforeEach(() => {
    useConnectionModeStore.setState({ mode: 'production', verifierUrl: '', registrarUrl: '' });
  });

  it('renders the brand logo link', () => {
    renderSidebar();
    expect(screen.getByText('Keylime Dashboard')).toBeInTheDocument();
  });

  it('renders all navigation items', () => {
    renderSidebar();
    const labels = BACKEND_NAV_LABELS;
    for (const label of labels) {
      expect(screen.getByText(label)).toBeInTheDocument();
    }
  });

  it('renders nav element with accessible label', () => {
    renderSidebar();
    expect(screen.getByRole('navigation', { name: 'Main navigation' })).toBeInTheDocument();
  });

  it('does not show alert indicator when all services are up', () => {
    renderSidebar();
    expect(screen.queryByLabelText('Service down')).not.toBeInTheDocument();
  });

  it('shows alert indicator when backend is down', async () => {
    const { settingsApi } = await import('@/api/settings');
    vi.mocked(settingsApi.getKeylime).mockRejectedValue(new Error('Network error'));
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter>
          <Sidebar />
        </MemoryRouter>
      </QueryClientProvider>,
    );
    expect(await screen.findByLabelText('Service down')).toBeInTheDocument();
    vi.mocked(settingsApi.getKeylime).mockResolvedValue({ data: {} } as never);
  });

  it('shows alert indicator when a service is down', async () => {
    const { performanceApi } = await import('@/api/performance');
    vi.mocked(performanceApi.integrations).mockResolvedValue({
      data: [
        { name: 'Verifier', endpoint: 'https://v:3000', status: 'down', latency_ms: 0 },
      ],
    } as never);
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter>
          <Sidebar />
        </MemoryRouter>
      </QueryClientProvider>,
    );
    expect(await screen.findByLabelText('Service down')).toBeInTheDocument();
    vi.mocked(performanceApi.integrations).mockResolvedValue({ data: [] } as never);
  });
});

describe('Sidebar in Direct Mode (FR-106, FR-108)', () => {
  const VERSION_OK = { code: 200, status: 'Success', results: { current_version: '2.0' } };

  function stubDirectFetch() {
    return vi.fn().mockImplementation(async () =>
      new Response(JSON.stringify(VERSION_OK), { headers: { 'Content-Type': 'application/json' } }));
  }

  beforeEach(() => {
    useConnectionModeStore.setState({
      mode: 'direct',
      verifierUrl: 'https://verifier:8881',
      registrarUrl: 'https://registrar:8891',
    });
  });

  it('hides backend-dependent navigation items and shows the mode indicator', () => {
    renderSidebar();
    for (const label of DIRECT_NAV_LABELS) {
      expect(screen.getByText(label)).toBeInTheDocument();
    }
    for (const label of DIRECT_HIDDEN_LABELS) {
      expect(screen.queryByText(label)).toBeNull();
    }
    expect(screen.getByText('Direct Mode')).toBeInTheDocument();
  });

  it('never polls the backend health check and probes the Keylime services instead', async () => {
    const fetchMock = stubDirectFetch();
    vi.stubGlobal('fetch', fetchMock);
    try {
      renderSidebar();
      await waitFor(() => expect(fetchMock).toHaveBeenCalled());
      const { settingsApi } = await import('@/api/settings');
      const { performanceApi } = await import('@/api/performance');
      expect(settingsApi.getKeylime).not.toHaveBeenCalled();
      expect(performanceApi.integrations).not.toHaveBeenCalled();
      for (const [url] of fetchMock.mock.calls) {
        expect(['https://verifier:8881/version', 'https://registrar:8891/version']).toContain(url);
      }
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('shows the service-down indicator when a direct probe fails', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
    try {
      renderSidebar();
      expect(await screen.findByLabelText('Service down')).toBeInTheDocument();
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
