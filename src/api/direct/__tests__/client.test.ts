import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { DirectApiError, directRequest, joinServiceUrl } from '../client';

function mockFetchJson(body: unknown, init: { status?: number } = {}) {
  const fetchMock = vi.fn().mockResolvedValue(
    new Response(JSON.stringify(body), {
      status: init.status ?? 200,
      headers: { 'Content-Type': 'application/json' },
    }),
  );
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

describe('directRequest', () => {
  beforeEach(() => {
    vi.stubGlobal('performance', { now: () => 0 });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('unwraps the Keylime envelope and returns results (verifier/registrar shape)', async () => {
    const fetchMock = mockFetchJson({ code: 200, status: 'Success', results: { uuids: ['a', 'b'] } });
    const results = await directRequest<{ uuids: string[] }>('https://registrar:8891/v2.0/agents');
    expect(results).toEqual({ uuids: ['a', 'b'] });
    expect(fetchMock).toHaveBeenCalledWith('https://registrar:8891/v2.0/agents', expect.objectContaining({
      headers: expect.objectContaining({ Accept: 'application/json' }),
    }));
  });

  it('surfaces a non-200 envelope code as a typed error including the failing URL (FR-108)', async () => {
    mockFetchJson({ code: 400, status: 'Bad Request', results: {} }, { status: 400 });
    const error = await directRequest('https://verifier:8881/v2.0/agents/xyz').catch((e) => e);
    expect(error).toBeInstanceOf(DirectApiError);
    expect((error as DirectApiError).url).toBe('https://verifier:8881/v2.0/agents/xyz');
    expect((error as DirectApiError).code).toBe(400);
    expect((error as DirectApiError).apiStatus).toBe('Bad Request');
    expect((error as DirectApiError).message).toContain('https://verifier:8881/v2.0/agents/xyz');
  });

  it('surfaces an HTTP error for non-enveloped failure responses', async () => {
    mockFetchJson('Forbidden', { status: 403 });
    const error = await directRequest('https://verifier:8881/v2.0/agents').catch((e) => e);
    expect(error).toBeInstanceOf(DirectApiError);
    expect((error as DirectApiError).kind).toBe('http');
    expect((error as DirectApiError).code).toBe(403);
  });

  it('classifies fetch rejections as network failures with the failing URL (FR-107)', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
    const error = await directRequest('https://verifier:8881/v2.0/agents').catch((e) => e);
    expect(error).toBeInstanceOf(DirectApiError);
    expect((error as DirectApiError).kind).toBe('network');
    expect((error as DirectApiError).url).toBe('https://verifier:8881/v2.0/agents');
  });

  it('rejects before any request when no service URL is configured', async () => {
    vi.stubGlobal('fetch', vi.fn());
    const error = await directRequest('').catch((e) => e);
    expect(error).toBeInstanceOf(DirectApiError);
    expect((error as DirectApiError).kind).toBe('missing-url');
    expect(vi.mocked(fetch)).not.toHaveBeenCalled();
  });

  it('rejects non-JSON responses as malformed', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('<html>not json</html>', { status: 200 })));
    const error = await directRequest('https://verifier:8881/version').catch((e) => e);
    expect(error).toBeInstanceOf(DirectApiError);
    expect((error as DirectApiError).kind).toBe('malformed');
  });
});

describe('joinServiceUrl', () => {
  it('trims trailing slashes from the configured base URL', () => {
    expect(joinServiceUrl('https://verifier:8881/', '/v2.0/agents')).toBe('https://verifier:8881/v2.0/agents');
    expect(joinServiceUrl('https://verifier:8881', '/v2.0/agents')).toBe('https://verifier:8881/v2.0/agents');
    expect(joinServiceUrl('  https://verifier:8881  ', '/v2.0/agents')).toBe('https://verifier:8881/v2.0/agents');
  });
});
