import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { useConnectionModeStore } from '@/store/connectionModeStore';
import { verifierApi } from '../verifier';

const VERIFIER_URL = 'https://verifier.example.com:8881';

function stubFetchJson(body: unknown, init: { status?: number } = {}) {
  return vi.fn().mockResolvedValue(
    new Response(JSON.stringify(body), {
      status: init.status ?? 200,
      headers: { 'Content-Type': 'application/json' },
    }),
  );
}

describe('verifierApi', () => {
  let fetchMock: ReturnType<typeof stubFetchJson>;

  beforeEach(() => {
    useConnectionModeStore.setState({
      mode: 'direct',
      verifierUrl: VERIFIER_URL,
      registrarUrl: 'https://registrar.example.com:8891',
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('lists agents from the UUID-keyed dict (upstream /v2.0, no /api prefix)', async () => {
    fetchMock = stubFetchJson({
      code: 200,
      status: 'Success',
      results: {
        'agent-one': { operational_state: 3, ip: '10.0.0.1', port: 9002 },
      },
    });
    vi.stubGlobal('fetch', fetchMock);

    const rows = await verifierApi.listAgents();
    expect(fetchMock).toHaveBeenCalledWith(
      'https://verifier.example.com:8881/v2.0/agents',
      expect.objectContaining({ headers: expect.anything() }),
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ id: 'agent-one', state: 'GET_QUOTE', ip: '10.0.0.1' });
  });

  it('fetches a single agent with a trailing-slash-safe URL', async () => {
    useConnectionModeStore.setState({ verifierUrl: 'https://verifier.example.com:8881/' });
    fetchMock = stubFetchJson({
      code: 200,
      status: 'Success',
      results: { operational_state: 7, ip: '10.0.0.2', port: 9003 },
    });
    vi.stubGlobal('fetch', fetchMock);

    const row = await verifierApi.getAgent('abc-123');
    expect(fetchMock).toHaveBeenCalledWith(
      'https://verifier.example.com:8881/v2.0/agents/abc-123',
      expect.anything(),
    );
    expect(row.state).toBe('FAILED');
  });

  it('adds an agent with the full enrollment payload (POST /v2.0/agents/{id})', async () => {
    fetchMock = stubFetchJson({ code: 200, status: 'Success', results: {} });
    vi.stubGlobal('fetch', fetchMock);

    await verifierApi.addAgent('abc-123', {
      v: 'secret',
      cloudagent_ip: '10.0.0.2',
      cloudagent_port: '9002',
      ak_tpm: 'ak',
      mtls_cert: 'cert',
      supported_version: '2.0',
    });
    expect(fetchMock).toHaveBeenCalledWith(
      'https://verifier.example.com:8881/v2.0/agents/abc-123',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({
          v: 'secret',
          cloudagent_ip: '10.0.0.2',
          cloudagent_port: '9002',
          ak_tpm: 'ak',
          mtls_cert: 'cert',
          supported_version: '2.0',
        }),
      }),
    );
  });

  it('reactivates via PUT /v2.0/agents/{id}/reactivate (upstream sub-path)', async () => {
    fetchMock = stubFetchJson({ code: 200, status: 'Success', results: {} });
    vi.stubGlobal('fetch', fetchMock);

    await verifierApi.reactivateAgent('abc-123');
    expect(fetchMock).toHaveBeenCalledWith(
      'https://verifier.example.com:8881/v2.0/agents/abc-123/reactivate',
      expect.objectContaining({ method: 'PUT' }),
    );
  });

  it('stops via PUT /v2.0/agents/{id}/stop (stretch capability)', async () => {
    fetchMock = stubFetchJson({ code: 200, status: 'Success', results: {} });
    vi.stubGlobal('fetch', fetchMock);

    await verifierApi.stopAgent('abc-123');
    expect(fetchMock).toHaveBeenCalledWith(
      'https://verifier.example.com:8881/v2.0/agents/abc-123/stop',
      expect.objectContaining({ method: 'PUT' }),
    );
  });

  it('deletes via DELETE /v2.0/agents/{id}', async () => {
    fetchMock = stubFetchJson({ code: 200, status: 'Success', results: {} });
    vi.stubGlobal('fetch', fetchMock);

    await verifierApi.deleteAgent('abc-123');
    expect(fetchMock).toHaveBeenCalledWith(
      'https://verifier.example.com:8881/v2.0/agents/abc-123',
      expect.objectContaining({ method: 'DELETE' }),
    );
  });

  it('surfaces Keylime error codes with the failing URL (FR-108)', async () => {
    vi.stubGlobal('fetch', stubFetchJson({ code: 400, status: 'Bad Request', results: {} }, { status: 400 }));

    await expect(verifierApi.deleteAgent('abc-123')).rejects.toThrow(/verifier\.example\.com:8881\/v2\.0\/agents\/abc-123/);
  });
});
