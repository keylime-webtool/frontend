import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useDirectAgentFleet, useDirectServiceProbe } from '../hooks';
import { useConnectionModeStore } from '@/store/connectionModeStore';

const AGENTS_ENVELOPE = {
  code: 200,
  status: 'Success',
  results: {
    'agent-one': { operational_state: 3, ip: '10.0.0.1', port: 9002 },
    'agent-two': { operational_state: 7, ip: '10.0.0.2', port: 9003 },
  },
};

function stubFetchJson(body: unknown, init: { status?: number } = {}) {
  return vi.fn().mockImplementation(async () => new Response(JSON.stringify(body), {
    status: init.status ?? 200,
    headers: { 'Content-Type': 'application/json' },
  }));
}

function createWrapper() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, refetchInterval: false } },
  });
  return function Wrapper({ children }: { children: React.ReactNode }) {
    return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
  };
}

describe('useDirectAgentFleet', () => {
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

  it('fetches and maps the fleet from the verifier in Direct Mode (FR-104)', async () => {
    const fetchMock = stubFetchJson(AGENTS_ENVELOPE);
    vi.stubGlobal('fetch', fetchMock);

    const { result } = renderHook(() => useDirectAgentFleet(), { wrapper: createWrapper() });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data).toHaveLength(2);
    expect(result.current.data?.[0].state).toBe('GET_QUOTE');
    expect(fetchMock).toHaveBeenCalledWith('https://verifier:8881/v2.0/agents', expect.anything());
  });

  it('never fetches while Direct Mode is inactive (FR-103)', async () => {
    useConnectionModeStore.setState({ mode: 'production' });
    const fetchMock = stubFetchJson(AGENTS_ENVELOPE);
    vi.stubGlobal('fetch', fetchMock);

    const { result } = renderHook(() => useDirectAgentFleet(), { wrapper: createWrapper() });
    expect(result.current.fetchStatus).toBe('idle');
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('useDirectServiceProbe', () => {
  beforeEach(() => {
    useConnectionModeStore.setState({
      mode: 'direct',
      verifierUrl: 'https://verifier:8881',
      registrarUrl: 'https://registrar:8891',
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('reports UP with latency against the public /version endpoint', async () => {
    const fetchMock = stubFetchJson({ code: 200, status: 'Success', results: { current_version: '2.0' } });
    vi.stubGlobal('fetch', fetchMock);

    const { result } = renderHook(() => useDirectServiceProbe('verifier'), { wrapper: createWrapper() });
    await waitFor(() => expect(result.current.data?.status).toBe('up'));
    expect(result.current.data?.url).toBe('https://verifier:8881/version');
    expect(typeof result.current.data?.latency_ms).toBe('number');
  });

  it('reports DOWN with the failing URL for network failures (FR-108, FR-107)', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));

    const { result } = renderHook(() => useDirectServiceProbe('registrar'), { wrapper: createWrapper() });
    await waitFor(() => expect(result.current.data?.status).toBe('down'));
    expect(result.current.data?.url).toBe('https://registrar:8891/version');
    expect(result.current.data?.networkFailure).toBe(true);
    expect(result.current.data?.errorMessage).toContain('client-certificate failure');
  });

  it('reports DOWN with the envelope code when the service answers with an error', async () => {
    vi.stubGlobal('fetch', stubFetchJson({ code: 500, status: 'Internal Server Error', results: {} }, { status: 500 }));

    const { result } = renderHook(() => useDirectServiceProbe('verifier'), { wrapper: createWrapper() });
    await waitFor(() => expect(result.current.data?.status).toBe('down'));
    expect(result.current.data?.networkFailure).toBe(false);
    expect(result.current.data?.errorMessage).toContain('500');
  });

  it('re-probes within one second and recovers automatically (FR-108)', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const fetchMock = vi.fn()
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockImplementation(async () => new Response(JSON.stringify({ code: 200, status: 'Success', results: {} }), {
        headers: { 'Content-Type': 'application/json' },
      }));
    vi.stubGlobal('fetch', fetchMock);

    const { result } = renderHook(() => useDirectServiceProbe('verifier'), { wrapper: createWrapper() });
    await waitFor(() => expect(result.current.data?.status).toBe('down'));

    await act(async () => {
      await vi.advanceTimersByTimeAsync(1100);
    });
    await waitFor(() => expect(result.current.data?.status).toBe('up'));
  });

  it('does not probe at all while Direct Mode is inactive (FR-103)', () => {
    useConnectionModeStore.setState({ mode: 'production' });
    const fetchMock = stubFetchJson({ code: 200, status: 'Success', results: {} });
    vi.stubGlobal('fetch', fetchMock);

    const { result } = renderHook(() => useDirectServiceProbe('verifier'), { wrapper: createWrapper() });
    expect(result.current.fetchStatus).toBe('idle');
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
