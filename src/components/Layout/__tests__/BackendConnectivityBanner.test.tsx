import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, act, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { BackendConnectivityBanner, WS_DISCONNECT_NOTICE_DELAY_MS } from '../BackendConnectivityBanner';
import { useConnectionModeStore } from '@/store/connectionModeStore';
import { useWebSocketConnectionStore } from '@/store/wsConnectionStore';

vi.mock('@/api/settings', () => ({
  settingsApi: { getKeylime: vi.fn() },
}));

vi.mock('@/api/performance', () => ({
  performanceApi: { integrations: vi.fn() },
}));

vi.mock('@/api/client', () => ({
  getBackendUrl: () => 'http://localhost:8080',
}));

function createQueryClient() {
  return new QueryClient({ defaultOptions: { queries: { retry: false } } });
}

function renderBanner(queryClient = createQueryClient()) {
  const result = render(
    <QueryClientProvider client={queryClient}>
      <BackendConnectivityBanner />
    </QueryClientProvider>,
  );
  return { ...result, queryClient };
}

async function stubHealthyServices() {
  const { settingsApi } = await import('@/api/settings');
  const { performanceApi } = await import('@/api/performance');
  vi.mocked(settingsApi.getKeylime).mockResolvedValue({
    data: { verifier_url: 'https://verifier:8881', registrar_url: 'https://registrar:8891' },
  } as never);
  vi.mocked(performanceApi.integrations).mockResolvedValue({
    data: [
      { name: 'keylime-verifier', endpoint: 'https://verifier:8881', status: 'up', latency_ms: 3 },
      { name: 'keylime-registrar', endpoint: 'https://registrar:8891', status: 'up', latency_ms: 4 },
    ],
  } as never);
}

describe('BackendConnectivityBanner', () => {
  beforeEach(async () => {
    useConnectionModeStore.setState({ mode: 'production', verifierUrl: '', registrarUrl: '' });
    useWebSocketConnectionStore.setState({ connected: null });
    await stubHealthyServices();
  });

  afterEach(() => {
    vi.useRealTimers();
    useWebSocketConnectionStore.setState({ connected: null });
  });

  it('renders nothing while backend and services are up', async () => {
    const { queryClient } = renderBanner();
    await act(async () => undefined);
    expect(queryClient.getQueryData(['integrations', 'backend-health'])).toMatchObject({ status: 'up' });
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('names the Verifier when it is unreachable', async () => {
    const { performanceApi } = await import('@/api/performance');
    vi.mocked(performanceApi.integrations).mockResolvedValue({
      data: [
        { name: 'keylime-verifier', endpoint: 'https://verifier:8881', status: 'down', latency_ms: 0 },
        { name: 'keylime-registrar', endpoint: 'https://registrar:8891', status: 'up', latency_ms: 4 },
      ],
    } as never);
    renderBanner();
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(screen.getByText(/Cannot reach Keylime Verifier/)).toBeInTheDocument();
    expect(screen.getByText('https://verifier:8881')).toBeInTheDocument();
    expect(screen.queryByText(/Registrar/)).not.toBeInTheDocument();
  });

  it('names the webtool backend when it is unreachable', async () => {
    const { settingsApi } = await import('@/api/settings');
    vi.mocked(settingsApi.getKeylime).mockRejectedValue(new Error('Network Error'));
    renderBanner();
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(screen.getByText(/Cannot reach Webtool Backend/)).toBeInTheDocument();
    expect(screen.getByText('http://localhost:8080')).toBeInTheDocument();
  });

  it('renders nothing and never polls the backend in Direct Mode', async () => {
    useConnectionModeStore.setState({ mode: 'direct' });
    const { settingsApi } = await import('@/api/settings');
    const { performanceApi } = await import('@/api/performance');
    vi.mocked(settingsApi.getKeylime).mockClear();
    vi.mocked(performanceApi.integrations).mockClear();
    const { container } = renderBanner();
    await act(async () => undefined);
    expect(container).toBeEmptyDOMElement();
    expect(settingsApi.getKeylime).not.toHaveBeenCalled();
    expect(performanceApi.integrations).not.toHaveBeenCalled();
  });

  it('retry re-probes and the banner clears on recovery', async () => {
    const { settingsApi } = await import('@/api/settings');
    vi.mocked(settingsApi.getKeylime).mockRejectedValueOnce(new Error('Network Error'));
    const { queryClient } = renderBanner();
    expect(await screen.findByRole('alert')).toBeInTheDocument();

    const updatesBefore = queryClient.getQueryState(['integrations', 'backend-health'])?.dataUpdateCount ?? 0;
    screen.getByRole('button', { name: 'Retry' }).click();
    await waitFor(() => {
      expect(
        (queryClient.getQueryState(['integrations', 'backend-health'])?.dataUpdateCount ?? 0) > updatesBefore,
      ).toBe(true);
    });
    await waitFor(() => {
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });
  });

  it('surfaces a sustained WebSocket disconnect only after the debounce delay', async () => {
    vi.useFakeTimers();
    useWebSocketConnectionStore.setState({ connected: false });
    renderBanner();
    await act(async () => undefined);
    expect(screen.queryByText(/Live notification updates disconnected/)).not.toBeInTheDocument();

    await act(async () => {
      vi.advanceTimersByTime(WS_DISCONNECT_NOTICE_DELAY_MS - 1);
    });
    expect(screen.queryByText(/Live notification updates disconnected/)).not.toBeInTheDocument();

    await act(async () => {
      vi.advanceTimersByTime(1);
    });
    expect(screen.getByText(/Live notification updates disconnected/)).toBeInTheDocument();

    await act(async () => {
      useWebSocketConnectionStore.setState({ connected: true });
    });
    expect(screen.queryByText(/Live notification updates disconnected/)).not.toBeInTheDocument();
  });
});
