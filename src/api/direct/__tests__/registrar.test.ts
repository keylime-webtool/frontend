import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { useConnectionModeStore } from '@/store/connectionModeStore';
import { registrarApi } from '../registrar';

function stubFetchJson(body: unknown, init: { status?: number } = {}) {
  return vi.fn().mockResolvedValue(
    new Response(JSON.stringify(body), {
      status: init.status ?? 200,
      headers: { 'Content-Type': 'application/json' },
    }),
  );
}

describe('registrarApi', () => {
  beforeEach(() => {
    useConnectionModeStore.setState({
      mode: 'direct',
      verifierUrl: 'https://verifier.example.com:8881',
      registrarUrl: 'https://registrar.example.com:8891/',
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('lists registered agents from results.uuids (GET /v2.0/agents)', async () => {
    const fetchMock = stubFetchJson({
      code: 200,
      status: 'Success',
      results: { uuids: ['uuid-a', 'uuid-b'] },
    });
    vi.stubGlobal('fetch', fetchMock);

    const uuids = await registrarApi.listAgents();
    expect(fetchMock).toHaveBeenCalledWith(
      'https://registrar.example.com:8891/v2.0/agents',
      expect.anything(),
    );
    expect(uuids).toEqual(['uuid-a', 'uuid-b']);
  });

  it('reads registration identity data (GET /v2.0/agents/{id})', async () => {
    const fetchMock = stubFetchJson({
      code: 200,
      status: 'Success',
      results: { aik_tpm: 'aik', ek_tpm: 'ek', ekcert: null, mtls_cert: 'cert', ip: '10.0.0.3', port: 9002, regcount: 1 },
    });
    vi.stubGlobal('fetch', fetchMock);

    const registration = await registrarApi.getAgent('uuid-a');
    expect(fetchMock).toHaveBeenCalledWith(
      'https://registrar.example.com:8891/v2.0/agents/uuid-a',
      expect.anything(),
    );
    expect(registration.aik_tpm).toBe('aik');
  });

  it('deletes a registration via DELETE /v2.0/agents/{id}', async () => {
    const fetchMock = stubFetchJson({ code: 200, status: 'Success', results: {} });
    vi.stubGlobal('fetch', fetchMock);

    await registrarApi.deleteAgent('uuid-a');
    expect(fetchMock).toHaveBeenCalledWith(
      'https://registrar.example.com:8891/v2.0/agents/uuid-a',
      expect.objectContaining({ method: 'DELETE' }),
    );
  });
});
