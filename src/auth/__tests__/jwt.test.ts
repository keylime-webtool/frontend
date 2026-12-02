import { describe, it, expect } from 'vitest';
import { decodeAuthToken, isTokenExpired, JwtDecodeError } from '../jwt';
import { encodeJwtSegment, makeJwt } from '@/test/jwt';

const futureExp = Math.floor(Date.now() / 1000) + 900;

describe('decodeAuthToken', () => {
  it('maps claims to a User and exposes the expiry', () => {
    const token = makeJwt({
      sub: 'user-1',
      role: 'operator',
      name: 'Jane Doe',
      email: 'jane@example.com',
      exp: futureExp,
    });

    const { user, expiresAt } = decodeAuthToken(token);

    expect(user).toEqual({ id: 'user-1', name: 'Jane Doe', email: 'jane@example.com', role: 'operator' });
    expect(expiresAt).toBe(futureExp * 1000);
  });

  it('falls back to preferred_username when name is absent', () => {
    const token = makeJwt({ name: undefined, preferred_username: 'jdoe' });
    expect(decodeAuthToken(token).user.name).toBe('jdoe');
  });

  it('falls back to sub when no name claim exists', () => {
    const token = makeJwt({ name: undefined, preferred_username: undefined });
    expect(decodeAuthToken(token).user.name).toBe('user-1');
  });

  it('leaves email undefined when the claim is absent', () => {
    const token = makeJwt({ email: undefined });
    expect(decodeAuthToken(token).user.email).toBeUndefined();
  });

  it('decodes payloads with non-ASCII characters', () => {
    const token = `header.${encodeJwtSegment(
      JSON.stringify({ sub: 'u1', role: 'viewer', exp: futureExp, name: 'Jösé Muñoz' }),
    )}.signature`;

    expect(decodeAuthToken(token).user.name).toBe('Jösé Muñoz');
  });

  it('throws a typed error for a token without three segments', () => {
    expect(() => decodeAuthToken('not-a-jwt')).toThrow(JwtDecodeError);
    expect(() => decodeAuthToken('not-a-jwt')).toThrow(/segments/);
  });

  it('throws a typed error when the payload is not valid base64url', () => {
    expect(() => decodeAuthToken('a.@@@.c')).toThrow(JwtDecodeError);
  });

  it('throws a typed error when the payload is not JSON', () => {
    const token = `header.${encodeJwtSegment('not json')}.signature`;
    expect(() => decodeAuthToken(token)).toThrow(JwtDecodeError);
    expect(() => decodeAuthToken(token)).toThrow(/JSON/);
  });

  it('throws a typed error when sub is missing', () => {
    const token = makeJwt({ sub: undefined });
    expect(() => decodeAuthToken(token)).toThrow(JwtDecodeError);
    expect(() => decodeAuthToken(token)).toThrow(/sub/);
  });

  it('throws a typed error for a role outside the RBAC model', () => {
    const token = makeJwt({ role: 'superuser' });
    expect(() => decodeAuthToken(token)).toThrow(JwtDecodeError);
    expect(() => decodeAuthToken(token)).toThrow(/role/);
  });

  it('throws a typed error when exp is missing', () => {
    const token = makeJwt({ exp: undefined });
    expect(() => decodeAuthToken(token)).toThrow(JwtDecodeError);
    expect(() => decodeAuthToken(token)).toThrow(/exp/);
  });
});

describe('isTokenExpired', () => {
  it('returns false before the expiry instant', () => {
    expect(isTokenExpired(Date.now() + 1000)).toBe(false);
  });

  it('returns true at and after the expiry instant', () => {
    const now = Date.now();
    expect(isTokenExpired(now, now)).toBe(true);
    expect(isTokenExpired(now - 1, now)).toBe(true);
  });
});
