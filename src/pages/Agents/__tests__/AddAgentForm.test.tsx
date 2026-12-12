import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AddAgentForm } from '../AddAgentForm';
import { useConnectionModeStore } from '@/store/connectionModeStore';

function renderForm(onAdded = vi.fn()) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={queryClient}>
      <AddAgentForm onCancel={vi.fn()} onAdded={onAdded} />
    </QueryClientProvider>,
  );
  return onAdded;
}

function fillRequiredFields() {
  fireEvent.change(screen.getByLabelText(/Agent UUID/), { target: { value: 'D432FBB3-1111' } });
  fireEvent.change(screen.getByLabelText(/Cloud Agent IP/), { target: { value: '10.0.0.9' } });
  fireEvent.change(screen.getByLabelText(/Cloud Agent Port/), { target: { value: '9002' } });
  fireEvent.change(screen.getByLabelText(/AK TPM/), { target: { value: 'ak-base64' } });
  fireEvent.change(screen.getByLabelText(/Agent mTLS certificate/), { target: { value: 'pem' } });
}

describe('AddAgentForm (FR-105)', () => {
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

  it('shows the no-audit-trail hint', () => {
    renderForm();
    expect(screen.getByText(/No dashboard audit trail or two-person rule applies in this mode/)).toBeInTheDocument();
  });

  it('validates required fields before issuing a request', () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    renderForm();

    fireEvent.click(screen.getByRole('button', { name: 'Add Agent to Verifier' }));
    expect(screen.getByRole('alert')).toHaveTextContent(/required/i);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('sends the enrollment payload to POST /v2.0/agents/{id}', async () => {
    const fetchMock = vi.fn().mockImplementation(async () =>
      new Response(JSON.stringify({ code: 200, status: 'Success', results: {} })));
    vi.stubGlobal('fetch', fetchMock);
    const onAdded = renderForm();

    fillRequiredFields();
    fireEvent.change(screen.getByLabelText(/Attestation secret/), { target: { value: 'k-base64' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add Agent to Verifier' }));

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://verifier:8881/v2.0/agents/D432FBB3-1111');
    expect(init.method).toBe('POST');
    expect(JSON.parse(init.body as string)).toEqual(expect.objectContaining({
      cloudagent_ip: '10.0.0.9',
      cloudagent_port: '9002',
      ak_tpm: 'ak-base64',
      mtls_cert: 'pem',
      v: 'k-base64',
    }));
    await waitFor(() => expect(onAdded).toHaveBeenCalled());
  });

  it('keeps the form open and shows the failing URL when the Verifier rejects the enrollment', async () => {
    vi.stubGlobal('fetch', vi.fn().mockImplementation(async () =>
      new Response(JSON.stringify({ code: 400, status: 'Bad Request', results: {} }), { status: 400 })));
    const onAdded = renderForm();

    fillRequiredFields();
    fireEvent.click(screen.getByRole('button', { name: 'Add Agent to Verifier' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('https://verifier:8881/v2.0/agents/D432FBB3-1111');
    expect(onAdded).not.toHaveBeenCalled();
  });
});
