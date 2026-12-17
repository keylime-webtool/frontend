import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, within, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AgentDetailPage } from '../AgentDetail';
import { ToastProvider } from '@/components/notifications/ToastProvider';
import { useAuthStore } from '@/store/authStore';

const mockNavigate = vi.fn();
vi.mock('react-router', async () => {
  const actual = await vi.importActual('react-router');
  return { ...actual, useNavigate: () => mockNavigate };
});

vi.mock('@/api/agents', () => ({
  agentsApi: {
    get: vi.fn().mockResolvedValue({
      data: {
        id: 'agent-001',
        ip: '10.0.0.1',
        port: 9002,
        state: 'GET_QUOTE',
        attestation_mode: 'Pull',
        tpm_policy: '{"0":["0xabcd"],"mask":"0x1"}',
        severity_level: 2,
        last_event_id: 'qoute_validation.quote_validation',
      },
    }),
    timeline: vi.fn().mockResolvedValue({ data: [] }),
    imaLog: vi.fn().mockResolvedValue({ data: { entries: [] } }),
    bootLog: vi.fn().mockResolvedValue({ data: { entries: [] } }),
    certificates: vi.fn().mockResolvedValue({
      data: [
        {
          id: 'c1', type: 'ek', subject_dn: 'CN=TPM-EK', issuer_dn: 'CN=Vendor',
          serial_number: 'AA', not_before: '2025-01-01', not_after: '2027-12-31',
          public_key_algorithm: 'RSA', public_key_size: 2048, signature_algorithm: 'SHA256',
          san: [], key_usage: [], extended_key_usage: [], status: 'valid',
          expiry_category: 'valid', associated_entity: 'agent-001',
          validation_status: 'valid', chain_valid: null, chain: [],
        },
      ],
    }),
    raw: vi.fn().mockResolvedValue({ data: { test: 'data' } }),
    deleteAgent: vi.fn().mockResolvedValue({ data: null }),
    deleteRegistration: vi.fn().mockResolvedValue({ data: { registration: 'removed', warning: null } }),
  },
}));

vi.mock('@/api/client', () => ({
  default: { get: vi.fn() },
  getBackendUrl: () => 'http://localhost:8080',
}));

vi.mock('@/api/notifications', () => ({
  notificationsApi: {
    list: vi.fn().mockResolvedValue({
      data: {
        items: [
          {
            id: 'notif-1',
            keylime_type: 'comm_error',
            agent_id: 'agent-001',
            event_id: 'comm_error.agent_status',
            severity_label: 'error',
            context: { message: 'Agent stopped responding' },
            meta_data: null,
            source_channel: 'zeromq',
            event_time: '2026-12-01T10:00:00Z',
            received_at: '2026-12-01T10:00:05Z',
            signature_valid: true,
            dedup_key: 'agent-001-comm_error',
            read_at: null,
            severity: 'critical',
          },
        ],
        page: 1,
        page_size: 50,
        total_items: 1,
        total_pages: 1,
      },
    }),
    markRead: vi.fn().mockResolvedValue({ data: {} }),
  },
}));

function renderDetail() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const result = render(
    <QueryClientProvider client={qc}>
      <ToastProvider>
        <MemoryRouter initialEntries={['/agents/agent-001']}>
          <Routes>
            <Route path="/agents/:id" element={<AgentDetailPage />} />
          </Routes>
        </MemoryRouter>
      </ToastProvider>
    </QueryClientProvider>,
  );
  return { ...result, qc };
}

beforeEach(() => {
  mockNavigate.mockClear();
  useAuthStore.setState({ user: null, isAuthenticated: false });
});

describe('AgentDetailPage', () => {
  it('renders agent id and state badge', async () => {
    renderDetail();
    expect(await screen.findByText('agent-001')).toBeInTheDocument();
    // Badges render the states.py STATE_REPRESENTATIONS label.
    expect(screen.getByText('Get Quote')).toBeInTheDocument();
    expect(screen.getByText('Get Quote')).toHaveClass('status-badge--success');
  });

  it('renders back button', async () => {
    renderDetail();
    const back = await screen.findByLabelText('Back to agents list');
    fireEvent.click(back);
    expect(mockNavigate).toHaveBeenCalledWith('/agents');
  });

  it('renders all tab buttons', async () => {
    renderDetail();
    await screen.findByText('agent-001');
    for (const tab of ['TPM Policy', 'IMA Log', 'Boot Log', 'Certificates', 'Timeline', 'Raw Data']) {
      expect(screen.getByRole('tab', { name: tab })).toBeInTheDocument();
    }
  });

  it('TPM Policy tab shows PCR index and mask', async () => {
    renderDetail();
    await screen.findByText('agent-001');
    expect(screen.getByText('0x1')).toBeInTheDocument();
    expect(screen.getByText('0')).toBeInTheDocument();
    expect(screen.getByText('0xabcd')).toBeInTheDocument();
  });

  it('Certificates tab shows cert cards', async () => {
    renderDetail();
    await screen.findByText('agent-001');
    fireEvent.click(screen.getByRole('tab', { name: 'Certificates' }));
    expect(await screen.findByText('EK Certificate')).toBeInTheDocument();
  });

  it('Timeline tab shows empty placeholder', async () => {
    renderDetail();
    await screen.findByText('agent-001');
    fireEvent.click(screen.getByRole('tab', { name: 'Timeline' }));
    expect(await screen.findByText('No attestation timeline data')).toBeInTheDocument();
  });

  it('IMA Log tab shows empty state', async () => {
    renderDetail();
    await screen.findByText('agent-001');
    fireEvent.click(screen.getByRole('tab', { name: 'IMA Log' }));
    expect(await screen.findByText('No IMA log entries')).toBeInTheDocument();
  });

  it('Boot Log tab shows empty state', async () => {
    renderDetail();
    await screen.findByText('agent-001');
    fireEvent.click(screen.getByRole('tab', { name: 'Boot Log' }));
    expect(await screen.findByText('No boot log entries')).toBeInTheDocument();
  });

  it('IMA Log tab shows entries when data exists', async () => {
    const { agentsApi } = await import('@/api/agents');
    vi.mocked(agentsApi.imaLog).mockResolvedValueOnce({
      data: {
        entries: [
          { pcr: 10, template_name: 'ima-ng', filename: '/bin/bash', filedata_hash: 'sha256:abc123' },
        ],
      },
    } as never);
    renderDetail();
    await screen.findByText('agent-001');
    fireEvent.click(screen.getByRole('tab', { name: 'IMA Log' }));
    expect(await screen.findByText('/bin/bash')).toBeInTheDocument();
    expect(screen.getByText('ima-ng')).toBeInTheDocument();
    expect(screen.getByText('sha256:abc123')).toBeInTheDocument();
  });

  it('Boot Log tab shows entries when data exists', async () => {
    const { agentsApi } = await import('@/api/agents');
    vi.mocked(agentsApi.bootLog).mockResolvedValueOnce({
      data: {
        entries: [
          { pcr: 0, event_type: 'EV_POST_CODE', event_data: 'POST CODE', digest: '0xdeadbeef' },
        ],
      },
    } as never);
    renderDetail();
    await screen.findByText('agent-001');
    fireEvent.click(screen.getByRole('tab', { name: 'Boot Log' }));
    expect(await screen.findByText('EV_POST_CODE')).toBeInTheDocument();
    expect(screen.getByText('POST CODE')).toBeInTheDocument();
    expect(screen.getByText('0xdeadbeef')).toBeInTheDocument();
  });

  it('Raw Data tab shows JSON data', async () => {
    renderDetail();
    await screen.findByText('agent-001');
    fireEvent.click(screen.getByRole('tab', { name: 'Raw Data' }));
    expect(await screen.findByText(/test/)).toBeInTheDocument();
  });

  it('Raw Data tab copy button exists', async () => {
    renderDetail();
    await screen.findByText('agent-001');
    fireEvent.click(screen.getByRole('tab', { name: 'Raw Data' }));
    expect(await screen.findByLabelText('Copy raw data to clipboard')).toBeInTheDocument();
  });

  it('Raw Data tab source buttons are rendered', async () => {
    renderDetail();
    await screen.findByText('agent-001');
    fireEvent.click(screen.getByRole('tab', { name: 'Raw Data' }));
    await screen.findByText(/test/);
    expect(screen.getByText('All')).toBeInTheDocument();
    expect(screen.getByText('Backend')).toBeInTheDocument();
    expect(screen.getByText('Registrar')).toBeInTheDocument();
    expect(screen.getByText('Verifier')).toBeInTheDocument();
  });

  it('Raw Data tab switches source on button click', async () => {
    renderDetail();
    await screen.findByText('agent-001');
    fireEvent.click(screen.getByRole('tab', { name: 'Raw Data' }));
    await screen.findByText(/test/);
    fireEvent.click(screen.getByText('Backend'));
    const { agentsApi } = await import('@/api/agents');
    expect(agentsApi.raw).toHaveBeenCalledWith('agent-001', 'backend');
  });

  it('TPM Policy tab shows raw policy when JSON is invalid', async () => {
    const { agentsApi } = await import('@/api/agents');
    vi.mocked(agentsApi.get).mockResolvedValueOnce({
      data: {
        id: 'agent-001', ip: '10.0.0.1', port: 9002,
        state: 'GET_QUOTE', attestation_mode: 'Pull',
        tpm_policy: 'not-valid-json',
      },
    } as never);
    renderDetail();
    expect(await screen.findByText('not-valid-json')).toBeInTheDocument();
  });

  it('TPM Policy tab shows placeholder when no policy', async () => {
    const { agentsApi } = await import('@/api/agents');
    vi.mocked(agentsApi.get).mockResolvedValueOnce({
      data: {
        id: 'agent-001', ip: '10.0.0.1', port: 9002,
        state: 'GET_QUOTE', attestation_mode: 'Pull',
        tpm_policy: null,
      },
    } as never);
    renderDetail();
    expect(await screen.findByText('No TPM policy configured')).toBeInTheDocument();
  });

  it('renders last failure event severity and event id', async () => {
    renderDetail();
    expect(await screen.findByText('qoute_validation.quote_validation')).toBeInTheDocument();
    const overview = screen.getByText('Last Failure Event').closest('div')!;
    expect(overview.textContent).toContain('critical');
  });

  it('renders dash placeholders when last failure event fields are null', async () => {
    const { agentsApi } = await import('@/api/agents');
    vi.mocked(agentsApi.get).mockResolvedValueOnce({
      data: {
        id: 'agent-001', ip: '10.0.0.1', port: 9002,
        state: 'GET_QUOTE', attestation_mode: 'Pull',
        tpm_policy: null, severity_level: null, last_event_id: null,
      },
    } as never);
    renderDetail();
    expect(await screen.findByText('agent-001'));
    const overview = screen.getByText('Last Failure Event').closest('div')!;
    expect(overview.textContent).toContain('—');
    expect(screen.queryByText('qoute_validation.quote_validation')).toBeNull();
  });

  it('renders recent notifications for the agent', async () => {
    renderDetail();
    expect(await screen.findByText('Agent stopped responding')).toBeInTheDocument();
    const { notificationsApi } = await import('@/api/notifications');
    expect(notificationsApi.list).toHaveBeenCalledWith({ agent_id: 'agent-001' });
  });
});

function signInAs(role: 'viewer' | 'operator' | 'admin') {
  useAuthStore.setState({
    user: { id: 'u1', name: 'Test User', role },
    isAuthenticated: true,
  });
}

describe('AgentDetailPage — Delete action (FR-019)', () => {
  it('renders the Delete action for Admin', async () => {
    signInAs('admin');
    renderDetail();
    expect(await screen.findByText('Agent Actions')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Delete' })).toBeInTheDocument();
  });

  it.each(['viewer', 'operator'] as const)(
    'does NOT render the Delete action for %s (FR-019 acceptance scenario)',
    async (role) => {
      signInAs(role);
      renderDetail();
      expect(await screen.findByText('agent-001')).toBeInTheDocument();
      expect(screen.queryByText('Agent Actions')).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Delete' })).not.toBeInTheDocument();
    },
  );

  it('confirm calls the delete API, invalidates queries, and navigates back', async () => {
    signInAs('admin');
    const { qc } = renderDetail();
    const invalidateSpy = vi.spyOn(qc, 'invalidateQueries');

    fireEvent.click(await screen.findByRole('button', { name: 'Delete' }));

    const dialog = await screen.findByRole('dialog', { name: 'Delete agent?' });
    expect(dialog.textContent).toContain('agent-001');
    expect(dialog.textContent).toContain('irreversible');

    fireEvent.click(within(dialog).getByRole('button', { name: 'Delete' }));

    const { agentsApi } = await import('@/api/agents');
    await waitFor(() => expect(agentsApi.deleteAgent).toHaveBeenCalledWith('agent-001'));
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['agents'] });
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['agent', 'agent-001'] });
    await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith('/agents'));
    expect(await screen.findByText('Agent deleted')).toBeInTheDocument();
  });

  it('shows an error toast with the backend message and stays on the page on failure', async () => {
    signInAs('admin');
    const { agentsApi } = await import('@/api/agents');
    vi.mocked(agentsApi.deleteAgent).mockRejectedValueOnce({
      response: {
        status: 502,
        data: { error: { code: 'VERIFIER_UNREACHABLE', message: 'verifier unreachable' } },
      },
    } as never);
    renderDetail();

    fireEvent.click(await screen.findByRole('button', { name: 'Delete' }));
    const dialog = await screen.findByRole('dialog', { name: 'Delete agent?' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Delete' }));

    expect(await screen.findByText('verifier unreachable')).toBeInTheDocument();
    expect(mockNavigate).not.toHaveBeenCalledWith('/agents');
  });

  it('surfaces a 404 as agent not found on the verifier', async () => {
    signInAs('admin');
    const { agentsApi } = await import('@/api/agents');
    vi.mocked(agentsApi.deleteAgent).mockRejectedValueOnce({
      response: { status: 404, data: {} },
    } as never);
    renderDetail();

    fireEvent.click(await screen.findByRole('button', { name: 'Delete' }));
    const dialog = await screen.findByRole('dialog', { name: 'Delete agent?' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Delete' }));

    expect(await screen.findByText('Agent not found on the verifier')).toBeInTheDocument();
  });

  it('cancelling the dialog does not call the API', async () => {
    signInAs('admin');
    renderDetail();
    fireEvent.click(await screen.findByRole('button', { name: 'Delete' }));
    const dialog = await screen.findByRole('dialog', { name: 'Delete agent?' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    const { agentsApi } = await import('@/api/agents');
    expect(agentsApi.deleteAgent).not.toHaveBeenCalled();
    expect(mockNavigate).not.toHaveBeenCalledWith('/agents');
  });
});

describe('AgentDetailPage — Delete action chained Registrar removal (FR-109)', () => {
  async function openDeleteDialog() {
    renderDetail();
    fireEvent.click(await screen.findByRole('button', { name: 'Delete' }));
    return screen.findByRole('dialog', { name: 'Delete agent?' });
  }

  it('offers the registration-removal checkbox unchecked by default with the explanatory text', async () => {
    signInAs('admin');
    const dialog = await openDeleteDialog();

    const checkbox = within(dialog).getByLabelText('Also delete Registrar registration');
    expect(checkbox).not.toBeChecked();
    expect(dialog.textContent).toContain(
      'A removed registration requires the agent to re-register with the Registrar before it can be re-attested.',
    );
  });

  it('unchecked confirm sends no remove_registration flag', async () => {
    signInAs('admin');
    const dialog = await openDeleteDialog();

    fireEvent.click(within(dialog).getByRole('button', { name: 'Delete' }));

    const { agentsApi } = await import('@/api/agents');
    await waitFor(() => expect(agentsApi.deleteAgent).toHaveBeenCalledTimes(1));
    expect(agentsApi.deleteAgent).toHaveBeenCalledWith('agent-001');
    expect(await screen.findByText('Agent deleted')).toBeInTheDocument();
  });

  it('checked confirm sends remove_registration and reports both deletions', async () => {
    signInAs('admin');
    const { agentsApi } = await import('@/api/agents');
    vi.mocked(agentsApi.deleteAgent).mockResolvedValueOnce({
      data: { verifier_deleted: true, registration: 'removed', warning: null },
    } as never);
    const dialog = await openDeleteDialog();

    fireEvent.click(within(dialog).getByLabelText('Also delete Registrar registration'));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Delete' }));

    await waitFor(() =>
      expect(agentsApi.deleteAgent).toHaveBeenCalledWith('agent-001', { remove_registration: true }));
    expect(await screen.findByText(/registration was removed from the Registrar/)).toBeInTheDocument();
    expect(screen.queryByText('Registrar registration remains')).not.toBeInTheDocument();
  });

  it('Registrar 404 resolved by the backend is a success without a warning', async () => {
    signInAs('admin');
    const { agentsApi } = await import('@/api/agents');
    // The backend resolves a Registrar 404 to registration: "no_registration".
    vi.mocked(agentsApi.deleteAgent).mockResolvedValueOnce({
      data: { verifier_deleted: true, registration: 'no_registration', warning: null },
    } as never);
    const dialog = await openDeleteDialog();

    fireEvent.click(within(dialog).getByLabelText('Also delete Registrar registration'));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Delete' }));

    expect(await screen.findByText(/registration was removed from the Registrar/)).toBeInTheDocument();
    expect(screen.queryByText('Registrar registration remains')).not.toBeInTheDocument();
  });

  it('Registrar failure warns about the remaining registration and the retry targets only the Registrar deletion', async () => {
    signInAs('admin');
    const { agentsApi } = await import('@/api/agents');
    vi.mocked(agentsApi.deleteAgent).mockResolvedValueOnce({
      data: {
        verifier_deleted: true,
        registration: 'failed',
        warning: {
          agent_id: 'agent-001',
          message: 'The Keylime Registrar could not remove the registration for agent agent-001: Registrar returned HTTP 503. The agent remains registered with the Registrar.',
        },
      },
    } as never);
    const dialog = await openDeleteDialog();

    fireEvent.click(within(dialog).getByLabelText('Also delete Registrar registration'));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Delete' }));

    // Verifier deletion succeeded — the warning names the agent and its
    // remaining registration; the Verifier deletion is not rolled back.
    const warning = await screen.findByText('Registrar registration remains');
    expect(warning.closest('.toast')).toHaveClass('toast--warning');
    expect(screen.getByText(/Agent agent-001 was deleted from the Keylime Verifier/)).toBeInTheDocument();
    expect(screen.getByText(/remains registered with the Registrar/)).toBeInTheDocument();
    expect(screen.getByText(/must re-register with the Registrar/)).toBeInTheDocument();
    await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith('/agents'));

    // Retry re-issues ONLY the Registrar deletion via the dedicated endpoint.
    fireEvent.click(screen.getByRole('button', { name: 'Retry Registrar deletion' }));
    await waitFor(() => expect(agentsApi.deleteRegistration).toHaveBeenCalledWith('agent-001'));
    expect(agentsApi.deleteAgent).toHaveBeenCalledTimes(1);
    expect(await screen.findByText('Registrar registration removed')).toBeInTheDocument();
  });

  it('keeps the retry affordance when the Registrar retry fails again', async () => {
    signInAs('admin');
    const { agentsApi } = await import('@/api/agents');
    vi.mocked(agentsApi.deleteAgent).mockResolvedValueOnce({
      data: { verifier_deleted: true, registration: 'failed', warning: null },
    } as never);
    vi.mocked(agentsApi.deleteRegistration).mockResolvedValueOnce({
      data: { registration: 'failed', warning: null },
    } as never);
    const dialog = await openDeleteDialog();

    fireEvent.click(within(dialog).getByLabelText('Also delete Registrar registration'));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Delete' }));

    expect(await screen.findByText('Registrar registration remains')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Retry Registrar deletion' }));

    expect(await screen.findByText('Registrar registration remains')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Retry Registrar deletion' })).toBeInTheDocument();
    expect(agentsApi.deleteRegistration).toHaveBeenCalledTimes(1);
  });

  it('never claims a registration removal the backend did not confirm (pre-FR-109 backend)', async () => {
    signInAs('admin');
    // Default deleteAgent mock resolves { data: null } — a backend built
    // before FR-109 ignores the flag and reports nothing.
    const dialog = await openDeleteDialog();

    fireEvent.click(within(dialog).getByLabelText('Also delete Registrar registration'));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Delete' }));

    expect(await screen.findByText('Registrar deletion not confirmed')).toBeInTheDocument();
    expect(screen.queryByText(/registration was removed from the Registrar/)).not.toBeInTheDocument();
  });
});
