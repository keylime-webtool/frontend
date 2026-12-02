/**
 * Builds an unsigned, JWT-shaped token for tests. The frontend never
 * verifies signatures (the backend does), so the signature segment is
 * arbitrary; only the payload claims matter.
 */
export function makeJwt(claims: Record<string, unknown> = {}): string {
  const toBase64Url = (value: unknown): string =>
    btoa(JSON.stringify(value))
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/, '');
  const defaults = { sub: 'user-1', role: 'admin', exp: Math.floor(Date.now() / 1000) + 900 };
  return `${toBase64Url({ alg: 'none', typ: 'JWT' })}.${toBase64Url({ ...defaults, ...claims })}.test-signature`;
}

/** Encodes a raw string (may contain non-ASCII) as a base64url JWT segment. */
export function encodeJwtSegment(raw: string): string {
  const bytes = new TextEncoder().encode(raw);
  const binary = Array.from(bytes, (byte) => String.fromCharCode(byte)).join('');
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
