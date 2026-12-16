/**
 * Authentification de requête : cookie de session, puis jeton Bearer.
 */
import jwt from 'jsonwebtoken';
import type { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const decode = vi.fn();

vi.mock('next-auth/jwt', () => ({
  decode: (...args: unknown[]) => decode(...args),
}));

import { authenticateUser } from '@/lib/auth/middleware';

const SECRET = 'test-jwt-secret-key-for-testing-only';

function request(options: {
  cookies?: Record<string, string>;
  authorization?: string;
  throwOnCookie?: boolean;
}) {
  return {
    url: 'http://localhost/api/me',
    method: 'GET',
    headers: new Headers({
      ...(options.authorization ? { authorization: options.authorization } : {}),
      'x-request-id': 'req-1',
    }),
    cookies: {
      get(name: string) {
        if (options.throwOnCookie) throw new Error('cookie store down');
        const value = options.cookies?.[name];
        return value ? { value } : undefined;
      },
    },
  } as unknown as NextRequest;
}

describe('authenticateUser', () => {
  beforeEach(() => {
    decode.mockReset();
    process.env['JWT_SECRET'] = SECRET;
    process.env['NEXTAUTH_SECRET'] = 'test-secret-key-for-testing-only';
    delete process.env['AUTH_SECRET'];
  });

  it('retourne null sans cookie ni bearer', async () => {
    await expect(authenticateUser(request({}))).resolves.toBeNull();
  });

  it('lit une session NextAuth, y compris un cookie authjs', async () => {
    decode.mockResolvedValueOnce({ email: 'awa@example.com', sub: 'u1', role: 'ADMIN' });
    await expect(
      authenticateUser(request({ cookies: { 'next-auth.session-token': 'sess' } })),
    ).resolves.toEqual({ id: 'u1', email: 'awa@example.com', role: 'ADMIN' });

    decode.mockResolvedValueOnce({ email: 'b@example.com', userId: 'u2' });
    await expect(
      authenticateUser(request({ cookies: { '__Secure-authjs.session-token': 'sess' } })),
    ).resolves.toEqual({ id: 'u2', email: 'b@example.com', role: 'CUSTOMER' });

    decode.mockResolvedValueOnce({ sub: 'sans-email' });
    await expect(
      authenticateUser(request({ cookies: { 'authjs.session-token': 'sess' } })),
    ).resolves.toBeNull();
  });

  it('ignore un jeton illisible et un secret absent en production', async () => {
    decode.mockRejectedValueOnce(new Error('decryption failed'));
    await expect(
      authenticateUser(request({ cookies: { '__Secure-next-auth.session-token': 'sess' } })),
    ).resolves.toBeNull();

    decode.mockRejectedValueOnce(new Error('unexpected'));
    await expect(
      authenticateUser(request({ cookies: { 'next-auth.session-token': 'sess' } })),
    ).resolves.toBeNull();

    const nodeEnv = process.env['NODE_ENV'];
    process.env['NODE_ENV'] = 'production';
    delete process.env['NEXTAUTH_SECRET'];
    delete process.env['AUTH_SECRET'];
    await expect(
      authenticateUser(request({ cookies: { 'next-auth.session-token': 'sess' } })),
    ).resolves.toBeNull();
    process.env['NODE_ENV'] = nodeEnv;
    process.env['NEXTAUTH_SECRET'] = 'test-secret-key-for-testing-only';
  });

  it('accepte un JWT access et refuse les autres formes', async () => {
    const access = jwt.sign(
      { type: 'access', userId: 'u3', email: 'c@example.com', role: 'PROVIDER' },
      SECRET,
    );
    await expect(
      authenticateUser(request({ authorization: `Bearer ${access}` })),
    ).resolves.toEqual({ id: 'u3', email: 'c@example.com', role: 'PROVIDER' });

    const noRole = jwt.sign({ type: 'access', userId: 'u4', email: 'd@example.com' }, SECRET);
    await expect(
      authenticateUser(request({ authorization: `Bearer ${noRole}` })),
    ).resolves.toEqual({ id: 'u4', email: 'd@example.com', role: 'CUSTOMER' });

    const refresh = jwt.sign({ type: 'refresh', userId: 'u5', email: 'e@example.com' }, SECRET);
    await expect(authenticateUser(request({ authorization: `Bearer ${refresh}` }))).resolves.toBeNull();

    await expect(authenticateUser(request({ authorization: 'Bearer pas-un-jwt' }))).resolves.toBeNull();
    await expect(authenticateUser(request({ authorization: 'Basic abc' }))).resolves.toBeNull();

    delete process.env['JWT_SECRET'];
    await expect(authenticateUser(request({ authorization: `Bearer ${access}` }))).resolves.toBeNull();

    await expect(authenticateUser(request({ throwOnCookie: true }))).resolves.toBeNull();
  });
});
