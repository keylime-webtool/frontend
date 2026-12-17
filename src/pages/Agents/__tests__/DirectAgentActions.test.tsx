import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { DirectAgentActions } from '../DirectAgentActions';
import { useConnectionModeStore } from '@/store/connectionModeStore';

const VERIFIER_DELETE_URL = 'https://verifier:8881/v2.0/agents/abc-123';
const REGISTRAR_DELETE_URL = 'https://registrar:8891/v2.0/agents/abc-123';

function keylimeResponse(code = 200, status = 'Success') {
  return new Response(JSON.stringify({ code, status, results: {} }), { status: code });
}

/** Dispatches Keylime envelope responses by service URL. */
function stubDirectFetch(handler: (url: string) => Response) {
  const fetchMock = vi.fn().mockImplementation(async (input: RequestInfo | URL) => handler(String(input)));
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

function stubHealthyServices() {
  return stubDirectFetch((url) =>
    url.startsWith('https://verifier') ? keylimeResponse() : keylimeResponse());
}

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
    const fetchMock = stubHealthyServices();

    renderActions();
    fireEvent.click(screen.getByRole('button', { name: 'Delete agent' }));
    const dialog = await screen.findByRole('dialog');
    expect(dialog).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(fetchMock).not.toHaveBeenCalled();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('confirms the Verifier delete with DELETE /v2.0/agents/{id}', async () => {
    const fetchMock = stubHealthyServices();

    renderActions();
    fireEvent.click(screen.getByRole('button', { name: 'Delete agent' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Delete' }));

    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith(
      VERIFIER_DELETE_URL,
      expect.objectContaining({ method: 'DELETE' }),
    ));
    expect(await screen.findByText(/Agent deleted on the Verifier/)).toBeInTheDocument();
  });

  it('confirms the Registrar delete with DELETE /v2.0/agents/{id}', async () => {
    const fetchMock = stubHealthyServices();

    renderActions();
    fireEvent.click(screen.getByRole('button', { name: 'Delete Registrar Registration' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Delete' }));

    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith(
      REGISTRAR_DELETE_URL,
      expect.objectContaining({ method: 'DELETE' }),
    ));
    expect(await screen.findByText(/Registration deleted on the Registrar/)).toBeInTheDocument();
  });

  it('reactivates directly without a confirmation dialog (non-destructive)', async () => {
    const fetchMock = stubHealthyServices();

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
    stubDirectFetch(() => keylimeResponse(400, 'Bad Request'));

    renderActions();
    fireEvent.click(screen.getByRole('button', { name: 'Reactivate on Verifier' }));
    expect(await screen.findByText(/https:\/\/verifier:8881\/v2\.0\/agents\/abc-123\/reactivate/)).toBeInTheDocument();
  });
});

describe('DirectAgentActions — chained delete (FR-109)', () => {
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

  function openDeleteAgentDialog() {
    renderActions();
    fireEvent.click(screen.getByRole('button', { name: 'Delete agent' }));
    return screen.findByRole('dialog', { name: 'Delete agent?' });
  }

  it('offers the registration-removal checkbox unchecked by default with the explanatory text', async () => {
    stubHealthyServices();
    const dialog = await openDeleteAgentDialog();

    const checkbox = screen.getByLabelText('Also delete Registrar registration');
    expect(checkbox).not.toBeChecked();
    expect(dialog.textContent).toContain(
      'A removed registration requires the agent to re-register with the Registrar before it can be re-attested.',
    );
  });

  it('unchecked confirm issues only the Verifier delete', async () => {
    const fetchMock = stubHealthyServices();
    await openDeleteAgentDialog();

    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    expect(fetchMock).toHaveBeenCalledWith(
      VERIFIER_DELETE_URL,
      expect.objectContaining({ method: 'DELETE' }),
    );
    expect(fetchMock.mock.calls.every(([url]) => String(url) === VERIFIER_DELETE_URL)).toBe(true);
  });

  it('checked confirm issues the Verifier delete first and the Registrar delete second', async () => {
    const fetchMock = stubHealthyServices();
    await openDeleteAgentDialog();

    fireEvent.click(screen.getByLabelText('Also delete Registrar registration'));
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    expect(fetchMock.mock.calls[0][0]).toBe(VERIFIER_DELETE_URL);
    expect(fetchMock.mock.calls[0][1]).toEqual(expect.objectContaining({ method: 'DELETE' }));
    expect(fetchMock.mock.calls[1][0]).toBe(REGISTRAR_DELETE_URL);
    expect(fetchMock.mock.calls[1][1]).toEqual(expect.objectContaining({ method: 'DELETE' }));
    expect(await screen.findByText(/registration removed on the Registrar/)).toBeInTheDocument();
  });

  it('treats a Registrar 404 as an idempotent success and shows no warning', async () => {
    const fetchMock = stubDirectFetch((url) =>
      url.startsWith('https://verifier') ? keylimeResponse() : keylimeResponse(404, 'Not Found'));
    await openDeleteAgentDialog();

    fireEvent.click(screen.getByLabelText('Also delete Registrar registration'));
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    expect(await screen.findByText(/registration removed on the Registrar/)).toBeInTheDocument();
    expect(screen.queryByText(/registration for abc-123 remains/)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Retry Registrar deletion' })).not.toBeInTheDocument();
  });

  it('warns that the Verifier deletion completed but the registration remains, and the retry re-issues only the Registrar delete', async () => {
    let registrarUp = false;
    const fetchMock = stubDirectFetch((url) => {
      if (url.startsWith('https://verifier')) return keylimeResponse();
      return registrarUp ? keylimeResponse() : keylimeResponse(503, 'Service Unavailable');
    });
    await openDeleteAgentDialog();

    fireEvent.click(screen.getByLabelText('Also delete Registrar registration'));
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));

    expect(await screen.findByText(/The Verifier deletion completed, but the Registrar registration for abc-123 remains/)).toBeInTheDocument();

    registrarUp = true;
    fireEvent.click(screen.getByRole('button', { name: 'Retry Registrar deletion' }));

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(3));
    // Retry targets the Registrar only — the Verifier delete is never re-issued.
    expect(fetchMock.mock.calls[2][0]).toBe(REGISTRAR_DELETE_URL);
    expect(fetchMock.mock.calls.filter(([url]) => String(url) === VERIFIER_DELETE_URL)).toHaveLength(1);
    expect(await screen.findByText(/Registration deleted on the Registrar/)).toBeInTheDocument();
  });

  it('keeps the retry affordance when the retry itself fails again', async () => {
    const fetchMock = stubDirectFetch((url) => {
      if (url.startsWith('https://verifier')) return keylimeResponse();
      return keylimeResponse(500, 'Internal Server Error');
    });
    await openDeleteAgentDialog();

    fireEvent.click(screen.getByLabelText('Also delete Registrar registration'));
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));

    expect(await screen.findByText(/registration for abc-123 remains/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Retry Registrar deletion' }));

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(3));
    expect(await screen.findByText(/registration for abc-123 still remains/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Retry Registrar deletion' })).toBeInTheDocument();
  });
});
