import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { useConnectionModeStore } from '@/store/connectionModeStore';
import { verifierApi } from '../verifier';
import { registrarApi } from '../registrar';

const VERIFIER_URL = 'https://verifier.example.com:8881';
const REGISTRAR_URL = 'https://registrar.example.com:8891';
const AGENT_ID = 'D432FBB3-D2F1-4A97-9EF7-75B2D91AEC4C';

function stubFetchOk() {
  return vi.fn().mockImplementation(async () =>
    new Response(JSON.stringify({ code: 200, status: 'Success', results: {} }), {
      headers: { 'Content-Type': 'application/json' },
    }));
}

/**
 * FR-104/FR-105 conformance pinning: the Direct Mode client addresses the
 * services exactly at their upstream Keylime paths — /v2.0 with NO /api
 * prefix (that prefix exists only in the dashboard backend URL space).
 * If a constant ever deviates, these tests fail before users see a
 * misdirected request.
 */
describe('Direct Mode endpoint conformance (SRS FR-104/FR-105, aligned spec)', () => {
  let fetchMock: ReturnType<typeof stubFetchOk>;
  const requestedUrls = () => fetchMock.mock.calls.map(([url]) => url as string);

  beforeEach(() => {
    useConnectionModeStore.setState({
      mode: 'direct',
      verifierUrl: VERIFIER_URL,
      registrarUrl: REGISTRAR_URL,
    });
    fetchMock = stubFetchOk();
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('addresses the Verifier list at exactly /v2.0/agents', async () => {
    await verifierApi.listAgents();
    expect(requestedUrls()).toEqual([`${VERIFIER_URL}/v2.0/agents`]);
  });

  it('addresses the Verifier detail at exactly /v2.0/agents/{id}', async () => {
    await verifierApi.getAgent(AGENT_ID);
    expect(requestedUrls()).toEqual([`${VERIFIER_URL}/v2.0/agents/${AGENT_ID}`]);
  });

  it('addresses Verifier enrollment at exactly POST /v2.0/agents/{id}', async () => {
    await verifierApi.addAgent(AGENT_ID, {
      v: 'v', cloudagent_ip: '10.0.0.1', cloudagent_port: '9002',
      ak_tpm: 'ak', mtls_cert: 'cert',
    });
    expect(requestedUrls()).toEqual([`${VERIFIER_URL}/v2.0/agents/${AGENT_ID}`]);
    expect(fetchMock.mock.calls[0][1]).toMatchObject({ method: 'POST' });
  });

  it('addresses reactivate at exactly PUT /v2.0/agents/{id}/reactivate (upstream sub-path)', async () => {
    await verifierApi.reactivateAgent(AGENT_ID);
    expect(requestedUrls()).toEqual([`${VERIFIER_URL}/v2.0/agents/${AGENT_ID}/reactivate`]);
    expect(fetchMock.mock.calls[0][1]).toMatchObject({ method: 'PUT' });
  });

  it('addresses the Verifier delete at exactly DELETE /v2.0/agents/{id}', async () => {
    await verifierApi.deleteAgent(AGENT_ID);
    expect(requestedUrls()).toEqual([`${VERIFIER_URL}/v2.0/agents/${AGENT_ID}`]);
    expect(fetchMock.mock.calls[0][1]).toMatchObject({ method: 'DELETE' });
  });

  it('addresses the Registrar list at exactly /v2.0/agents', async () => {
    await registrarApi.listAgents();
    expect(requestedUrls()).toEqual([`${REGISTRAR_URL}/v2.0/agents`]);
  });

  it('addresses the Registrar detail at exactly /v2.0/agents/{id}', async () => {
    await registrarApi.getAgent(AGENT_ID);
    expect(requestedUrls()).toEqual([`${REGISTRAR_URL}/v2.0/agents/${AGENT_ID}`]);
  });

  it('addresses the Registrar delete at exactly DELETE /v2.0/agents/{id}', async () => {
    await registrarApi.deleteAgent(AGENT_ID);
    expect(requestedUrls()).toEqual([`${REGISTRAR_URL}/v2.0/agents/${AGENT_ID}`]);
    expect(fetchMock.mock.calls[0][1]).toMatchObject({ method: 'DELETE' });
  });

  it('never builds any Verifier or Registrar URL containing /api', async () => {
    await Promise.all([
      verifierApi.listAgents(),
      verifierApi.getAgent(AGENT_ID),
      verifierApi.addAgent(AGENT_ID, {
        v: 'v', cloudagent_ip: '10.0.0.1', cloudagent_port: '9002',
        ak_tpm: 'ak', mtls_cert: 'cert',
      }),
      verifierApi.reactivateAgent(AGENT_ID),
      verifierApi.stopAgent(AGENT_ID),
      verifierApi.deleteAgent(AGENT_ID),
      registrarApi.listAgents(),
      registrarApi.getAgent(AGENT_ID),
      registrarApi.deleteAgent(AGENT_ID),
    ]);

    const urls = requestedUrls();
    expect(urls.length).toBeGreaterThanOrEqual(9);
    for (const url of urls) {
      expect(url).not.toContain('/api');
    }
    expect(urls.every((url) => url.startsWith(`${VERIFIER_URL}/v2.0/`) || url.startsWith(`${REGISTRAR_URL}/v2.0/`))).toBe(true);
  });

  it('trims trailing slashes from configured service URLs without leaking path fragments', async () => {
    useConnectionModeStore.setState({ verifierUrl: `${VERIFIER_URL}/`, registrarUrl: `${REGISTRAR_URL}//` });
    await verifierApi.listAgents();
    await registrarApi.listAgents();
    expect(requestedUrls()).toEqual([
      `${VERIFIER_URL}/v2.0/agents`,
      `${REGISTRAR_URL}/v2.0/agents`,
    ]);
  });
});
