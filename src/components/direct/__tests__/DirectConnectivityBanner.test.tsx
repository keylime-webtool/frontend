import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { DirectConnectivityBanner } from '../DirectConnectivityBanner';
import { useConnectionModeStore } from '@/store/connectionModeStore';
import { directAgentsQueryKey } from '@/api/direct/hooks';

const VERSION_OK = { code: 200, status: 'Success', results: { current_version: '2.0' } };

function createQueryClient() {
  return new QueryClient({ defaultOptions: { queries: { retry: false } } });
}

function renderBanner(queryClient: QueryClient) {
  return render(
    <QueryClientProvider client={queryClient}>
      <DirectConnectivityBanner />
    </QueryClientProvider>,
  );
}

describe('DirectConnectivityBanner', () => {
  beforeEach(() => {
    useConnectionModeStore.setState({
      mode: 'direct',
      verifierUrl: 'https://verifier:8881',
      registrarUrl: 'https://registrar:8891',
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('renders nothing while every probe is UP', async () => {
    vi.stubGlobal('fetch', vi.fn().mockImplementation(async () =>
      new Response(JSON.stringify(VERSION_OK), { headers: { 'Content-Type': 'application/json' } })));
    const queryClient = createQueryClient();
    renderBanner(queryClient);
    await waitFor(() => {
      expect(queryClient.getQueryData(['direct', 'probe', 'verifier'])).toMatchObject({ status: 'up' });
    });
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('renders nothing when Direct Mode is inactive', () => {
    useConnectionModeStore.setState({ mode: 'production' });
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const { container } = renderBanner(createQueryClient());
    expect(container).toBeEmptyDOMElement();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('shows the failing URL, a retry affordance, and stale data with its last-success timestamp (FR-108)', async () => {
    const queryClient = createQueryClient();
    // Seed previously fetched fleet data so its last-success timestamp exists.
    queryClient.setQueryData(directAgentsQueryKey(), []);

    vi.stubGlobal('fetch', vi.fn().mockImplementation(async () =>
      new Response(JSON.stringify({ code: 500, status: 'Failure', results: {} }), { status: 500 })));

    renderBanner(queryClient);
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(screen.getByText(/Keylime Verifier/)).toBeInTheDocument();
    expect(screen.getByText(/https:\/\/verifier:8881\/version/)).toBeInTheDocument();
    expect(screen.getByText(/may be stale/)).toBeInTheDocument();
    expect(screen.getByText(/last successful update/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Retry' })).toBeInTheDocument();
  });

  it('offers client-certificate import guidance for TLS-style failures (FR-107)', async () => {
    const queryClient = createQueryClient();
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));

    renderBanner(queryClient);
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(screen.getByText(/TLS client certificate required/i)).toBeInTheDocument();
    expect(screen.getByText(/never uploads or stores the private key/i)).toBeInTheDocument();
  });

  it('retry re-probes the services', async () => {
    const queryClient = createQueryClient();
    const fetchMock = vi.fn()
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockImplementation(async () =>
        new Response(JSON.stringify(VERSION_OK), { headers: { 'Content-Type': 'application/json' } }));
    vi.stubGlobal('fetch', fetchMock);

    renderBanner(queryClient);
    const alert = await screen.findByRole('alert');
    expect(alert).toBeInTheDocument();

    const callsBefore = fetchMock.mock.calls.length;
    const probeBefore = queryClient.getQueryState(['direct', 'probe', 'verifier'])?.dataUpdateCount ?? 0;
    screen.getByRole('button', { name: 'Retry' }).click();
    await waitFor(() => {
      const probeAfter = queryClient.getQueryState(['direct', 'probe', 'verifier'])?.dataUpdateCount ?? 0;
      expect(probeAfter).toBeGreaterThan(probeBefore);
    });
    expect(fetchMock.mock.calls.length).toBeGreaterThan(callsBefore);
    // Recovery clears the banner within the polling loop.
    await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument());
  });
});
