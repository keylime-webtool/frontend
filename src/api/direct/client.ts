import type { KeylimeEnvelope } from './types';

export type DirectApiErrorKind = 'http' | 'network' | 'missing-url' | 'malformed';

/**
 * FR-108: errors surfaced by the direct client always carry the failing
 * URL, plus the Keylime envelope code/status when the service answered.
 * A `network` failure is most commonly a TLS or client-certificate
 * problem, since browsers reject such requests before a response exists.
 */
export class DirectApiError extends Error {
  readonly url: string;
  readonly kind: DirectApiErrorKind;
  readonly code?: number;
  readonly apiStatus?: string;
  readonly cause?: unknown;

  constructor(
    message: string,
    url: string,
    kind: DirectApiErrorKind,
    details: { code?: number; apiStatus?: string; cause?: unknown } = {},
  ) {
    super(message);
    this.name = 'DirectApiError';
    this.url = url;
    this.kind = kind;
    this.code = details.code;
    this.apiStatus = details.apiStatus;
    this.cause = details.cause;
  }
}

export function asDirectApiError(error: unknown): DirectApiError | null {
  return error instanceof DirectApiError ? error : null;
}

/**
 * Fetch-based request against a Keylime service. Deliberately does NOT
 * reuse the axios instance: that client attaches dashboard JWTs and
 * triggers login redirects on 401, none of which may happen in Direct
 * Mode (FR-103, SR-032). The browser performs mTLS with the client
 * certificate from its own keystore (FR-107).
 */
export async function directRequest<TResults>(url: string, init?: RequestInit): Promise<TResults> {
  const response = await fetchResponse(url, init);
  const payload = await response.text();
  return unwrapResponse<TResults>(url, response.status, payload);
}

async function fetchResponse(url: string, init?: RequestInit): Promise<Response> {
  if (!url) {
    throw new DirectApiError('No Verifier or Registrar URL configured', '', 'missing-url');
  }
  try {
    return await fetch(url, {
      ...init,
      headers: { Accept: 'application/json', ...init?.headers },
    });
  } catch (cause) {
    throw new DirectApiError(
      `Request to ${url} failed before a response was received (possible TLS or client-certificate failure)`,
      url,
      'network',
      { cause },
    );
  }
}

async function unwrapResponse<TResults>(url: string, statusCode: number, rawBody: string): Promise<TResults> {
  const envelope = parseEnvelope<TResults>(url, rawBody);
  if (envelope && envelope.code !== 200) {
    throw new DirectApiError(
      `Keylime API at ${url} returned code ${envelope.code} (${envelope.status})`,
      url,
      'http',
      { code: envelope.code, apiStatus: envelope.status },
    );
  }
  if (statusCode >= 400) {
    throw new DirectApiError(
      `Keylime API at ${url} returned HTTP ${statusCode}`,
      url,
      'http',
      { code: statusCode, apiStatus: envelope?.status },
    );
  }
  if (envelope) return envelope.results;
  if (rawBody) {
    // Tolerated for endpoints that answer without the envelope; upstream
    // REST routes always envelope, but future services may not.
    return JSON.parse(rawBody) as TResults;
  }
  throw new DirectApiError(`Keylime API at ${url} returned an empty response`, url, 'malformed');
}

function parseEnvelope<TResults>(url: string, rawBody: string): KeylimeEnvelope<TResults> | null {
  if (!rawBody) return null;
  try {
    const parsed = JSON.parse(rawBody) as KeylimeEnvelope<TResults>;
    if (typeof parsed === 'object' && parsed !== null && 'code' in parsed) {
      return parsed;
    }
    return null;
  } catch {
    throw new DirectApiError(`Keylime API at ${url} returned a non-JSON response`, url, 'malformed');
  }
}

/** Joins a user-configured base URL with an API path, trimming trailing slashes. */
export function joinServiceUrl(baseUrl: string, path: string): string {
  return `${baseUrl.trim().replace(/\/+$/, '')}${path}`;
}
