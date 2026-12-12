import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { DirectAgentActions } from '../DirectAgentActions';
import { useConnectionModeStore } from '@/store/connectionModeStore';

function renderActions() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <DirectAgentActions agentId="abc-123" />
    </QueryClientProvider>,
  );
}

describe('DirectAgentActions (FR-105)', () => {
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

  it('renders the audit-trail / two-person-rule hint (SR-032)', () => {
    renderActions();
    expect(screen.getByText(/No dashboard audit trail, two-person rule, or RBAC applies in Direct Mode/)).toBeInTheDocument();
  });

  it('issues no request until the delete confirmation dialog is confirmed', async () => {
    const fetchMock = vi.fn().mockImplementation(async () =>
      new Response(JSON.stringify({ code: 200, status: 'Success', results: {} })));
    vi.stubGlobal('fetch', fetchMock);

    renderActions();
    fireEvent.click(screen.getByRole('button', { name: 'Delete on Verifier' }));
    const dialog = await screen.findByRole('dialog');
    expect(dialog).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(fetchMock).not.toHaveBeenCalled();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('confirms the Verifier delete with DELETE /v2.0/agents/{id}', async () => {
    const fetchMock = vi.fn().mockImplementation(async () =>
      new Response(JSON.stringify({ code: 200, status: 'Success', results: {} })));
    vi.stubGlobal('fetch', fetchMock);

    renderActions();
    fireEvent.click(screen.getByRole('button', { name: 'Delete on Verifier' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Delete' }));

    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith(
      'https://verifier:8881/v2.0/agents/abc-123',
      expect.objectContaining({ method: 'DELETE' }),
    ));
    expect(await screen.findByText(/Agent deleted on the Verifier/)).toBeInTheDocument();
  });

  it('confirms the Registrar delete with DELETE /v2.0/agents/{id}', async () => {
    const fetchMock = vi.fn().mockImplementation(async () =>
      new Response(JSON.stringify({ code: 200, status: 'Success', results: {} })));
    vi.stubGlobal('fetch', fetchMock);

    renderActions();
    fireEvent.click(screen.getByRole('button', { name: 'Delete Registrar Registration' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Delete' }));

    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith(
      'https://registrar:8891/v2.0/agents/abc-123',
      expect.objectContaining({ method: 'DELETE' }),
    ));
    expect(await screen.findByText(/Registration deleted on the Registrar/)).toBeInTheDocument();
  });

  it('reactivates directly without a confirmation dialog (non-destructive)', async () => {
    const fetchMock = vi.fn().mockImplementation(async () =>
      new Response(JSON.stringify({ code: 200, status: 'Success', results: {} })));
    vi.stubGlobal('fetch', fetchMock);

    renderActions();
    fireEvent.click(screen.getByRole('button', { name: 'Reactivate on Verifier' }));

    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith(
      'https://verifier:8881/v2.0/agents/abc-123/reactivate',
      expect.objectContaining({ method: 'PUT' }),
    ));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(await screen.findByText(/Reactivate issued/)).toBeInTheDocument();
  });

  it('surfaces operation errors with the failing service URL', async () => {
    vi.stubGlobal('fetch', vi.fn().mockImplementation(async () =>
      new Response(JSON.stringify({ code: 400, status: 'Bad Request', results: {} }), { status: 400 })));

    renderActions();
    fireEvent.click(screen.getByRole('button', { name: 'Reactivate on Verifier' }));
    expect(await screen.findByText(/https:\/\/verifier:8881\/v2\.0\/agents\/abc-123\/reactivate/)).toBeInTheDocument();
  });
});
