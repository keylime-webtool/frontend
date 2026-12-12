import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Layout } from '@/components/Layout/Layout';
import { Dashboard } from '@/pages/Dashboard/Dashboard';
import { AgentList } from '@/pages/Agents/AgentList';
import { Settings } from '@/pages/Settings/Settings';
import { useConnectionModeStore } from '@/store/connectionModeStore';

// FR-103: the axios instance is the ONLY transport to the dashboard
// backend. If any backend query fired in Direct Mode, these spies fail.
const axiosSpies = vi.hoisted(() => ({
  get: vi.fn(),
  post: vi.fn(),
  put: vi.fn(),
  delete: vi.fn(),
  request: vi.fn(),
}));

vi.mock('@/api/client', () => ({
  default: { ...axiosSpies, defaults: {}, interceptors: { request: { use: vi.fn() }, response: { use: vi.fn() } } },
  getBackendUrl: () => 'http://localhost:8080',
  setBackendUrl: vi.fn(),
}));

vi.mock('@/auth/session', async (importOriginal) => ({
  ...await importOriginal<typeof import('@/auth/session')>(),
  redirectToLogin: vi.fn(),
}));

const AGENTS_ENVELOPE = {
  code: 200,
  status: 'Success',
  results: {
    'agent-one': { operational_state: 3, ip: '10.0.0.1', port: 9002, last_successful_attestation: 0 },
    'agent-two': { operational_state: 7, ip: '10.0.0.2', port: 9003, last_successful_attestation: 0 },
  },
};

function stubDirectFetch() {
  return vi.fn().mockImplementation(async () =>
    new Response(JSON.stringify(AGENTS_ENVELOPE), { headers: { 'Content-Type': 'application/json' } }));
}

function renderDirectModePage(path: string, element: React.ReactElement) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route element={<Layout />}>
            {path === '/'
              ? <Route index element={element} />
              : <Route path={path.replace(/^\//, '')} element={element} />}
          </Route>
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('Direct Mode backend isolation (FR-103, FR-104, FR-106)', () => {
  let fetchMock: ReturnType<typeof stubDirectFetch>;
  const webSocketSpy = vi.fn();

  beforeEach(() => {
    sessionStorage.clear();
    localStorage.clear();
    useConnectionModeStore.setState({
      mode: 'direct',
      verifierUrl: 'https://verifier:8881',
      registrarUrl: 'https://registrar:8891',
    });
    Object.values(axiosSpies).forEach((spy) => spy.mockClear());
    fetchMock = stubDirectFetch();
    vi.stubGlobal('fetch', fetchMock);
    webSocketSpy.mockClear();
    vi.stubGlobal('WebSocket', webSocketSpy);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('renders the dashboard from the Verifier with zero backend requests', async () => {
    renderDirectModePage('/', <Dashboard />);

    expect(await screen.findByText('Total Agents')).toBeInTheDocument();
    // KPI computed client-side from the verifier agent list (FR-104).
    await waitFor(() => expect(screen.getByText('2')).toBeInTheDocument());
    // Persistent mode indicator (FR-106) — shown in the sidebar and the top bar.
    expect(await screen.findAllByText('Direct Mode')).not.toHaveLength(0);
    // Backend-only surfaces are explicitly marked.
    expect(screen.getByText('Alert analytics unavailable in Direct Mode')).toBeInTheDocument();
    expect(screen.getByText('No attestation history in Direct Mode')).toBeInTheDocument();

    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    const requestedUrls = fetchMock.mock.calls.map(([url]) => url as string);
    expect(requestedUrls.length).toBeGreaterThan(0);
    for (const url of requestedUrls) {
      expect(url.startsWith('https://verifier:8881/') || url.startsWith('https://registrar:8891/')).toBe(true);
      expect(url).not.toContain('localhost:8080');
    }
    // No axios transport, no auth endpoint, no settings API, no WebSocket.
    expect(axiosSpies.get).not.toHaveBeenCalled();
    expect(axiosSpies.post).not.toHaveBeenCalled();
    expect(axiosSpies.put).not.toHaveBeenCalled();
    expect(axiosSpies.delete).not.toHaveBeenCalled();
    expect(axiosSpies.request).not.toHaveBeenCalled();
    expect(webSocketSpy).not.toHaveBeenCalled();
  });

  it('renders the agent fleet from the Verifier with zero backend requests', async () => {
    renderDirectModePage('/agents', <AgentList />);

    expect(await screen.findByText(/agent-one/)).toBeInTheDocument();
    expect(screen.getByText(/agent-two/)).toBeInTheDocument();
    expect(screen.getByText('Add Agent')).toBeInTheDocument();

    expect(axiosSpies.get).not.toHaveBeenCalled();
    expect(axiosSpies.post).not.toHaveBeenCalled();
    expect(axiosSpies.request).not.toHaveBeenCalled();
    expect(webSocketSpy).not.toHaveBeenCalled();
    for (const [url] of fetchMock.mock.calls) {
      expect((url as string).startsWith('https://verifier:8881/')
        || (url as string).startsWith('https://registrar:8891/')).toBe(true);
    }
  });

  it('never calls the backend settings API from the Settings page in Direct Mode', async () => {
    renderDirectModePage('/settings', <Settings />);

    expect(await screen.findAllByText('Settings')).not.toHaveLength(0);
    // Direct is the applied (active) segment after page-load auto-detection.
    expect(screen.getByRole('button', { name: 'Direct' })).toHaveAttribute('aria-pressed', 'true');
    // The Backend URL field must not render while Direct is active (FR-102).
    expect(screen.queryByLabelText('Backend URL')).not.toBeInTheDocument();

    // Allow any queued query to flush, then assert nothing hit the backend.
    fireEvent.click(screen.getByRole('button', { name: 'Visualization' }));
    await waitFor(() => expect(screen.getByLabelText('Theme')).toBeInTheDocument());

    expect(axiosSpies.get).not.toHaveBeenCalled();
    expect(axiosSpies.post).not.toHaveBeenCalled();
    expect(axiosSpies.request).not.toHaveBeenCalled();
    expect(webSocketSpy).not.toHaveBeenCalled();
  });
});
