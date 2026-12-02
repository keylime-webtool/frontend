import type { User, UserRole } from '@/types';

/**
 * Thrown when a session token cannot be decoded into a dashboard user.
 * The JWT signature is never verified in the frontend — the backend
 * validates tokens on every request (SR-010); this only reads claims.
 */
export class JwtDecodeError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'JwtDecodeError';
  }
}

interface AuthTokenClaims {
  sub?: unknown;
  role?: unknown;
  name?: unknown;
  preferred_username?: unknown;
  email?: unknown;
  exp?: unknown;
}

export interface DecodedAuthToken {
  user: User;
  /** Expiry as epoch milliseconds. */
  expiresAt: number;
}

const USER_ROLES: readonly string[] = ['viewer', 'operator', 'admin'];

function isUserRole(value: unknown): value is UserRole {
  return typeof value === 'string' && USER_ROLES.includes(value);
}

function firstNonEmptyString(...values: unknown[]): string | undefined {
  for (const value of values) {
    if (typeof value === 'string' && value.length > 0) return value;
  }
  return undefined;
}

function decodeBase64Url(segment: string): string {
  const normalized = segment.replace(/-/g, '+').replace(/_/g, '/');
  const padding = '='.repeat((4 - (normalized.length % 4)) % 4);
  try {
    const binary = atob(normalized + padding);
    const bytes = Uint8Array.from(binary, (character) => character.charCodeAt(0));
    return new TextDecoder().decode(bytes);
  } catch {
    throw new JwtDecodeError('Malformed JWT: payload is not valid base64url');
  }
}

function parseClaims(token: string): AuthTokenClaims {
  const segments = token.split('.');
  if (segments.length !== 3 || segments.some((segment) => segment.length === 0)) {
    throw new JwtDecodeError('Malformed JWT: expected header, payload and signature segments');
  }
  try {
    return JSON.parse(decodeBase64Url(segments[1])) as AuthTokenClaims;
  } catch (error) {
    if (error instanceof JwtDecodeError) throw error;
    throw new JwtDecodeError('Malformed JWT: payload is not valid JSON');
  }
}

/**
 * Decodes a backend-issued session token (SR-010 claims:
 * sub, role, iat, exp, session_id, tenant_id) into the dashboard user.
 * The `role` claim is authoritative (SR-002): the backend decides it from
 * the OIDC claims, the frontend never interprets MFA/acr/amr.
 */
export function decodeAuthToken(token: string): DecodedAuthToken {
  const claims = parseClaims(token);
  if (typeof claims.sub !== 'string' || claims.sub.length === 0) {
    throw new JwtDecodeError('Malformed JWT: missing or invalid sub claim');
  }
  if (!isUserRole(claims.role)) {
    throw new JwtDecodeError('Malformed JWT: missing or invalid role claim');
  }
  if (typeof claims.exp !== 'number' || !Number.isFinite(claims.exp)) {
    throw new JwtDecodeError('Malformed JWT: missing or invalid exp claim');
  }
  return {
    user: {
      id: claims.sub,
      name: firstNonEmptyString(claims.name, claims.preferred_username) ?? claims.sub,
      email: firstNonEmptyString(claims.email),
      role: claims.role,
    },
    expiresAt: claims.exp * 1000,
  };
}

export function isTokenExpired(expiresAt: number, now: number = Date.now()): boolean {
  return now >= expiresAt;
}
