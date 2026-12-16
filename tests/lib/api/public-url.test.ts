/**
 * URL publique : variable d'environnement, domaine de prod, en-têtes du proxy.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { NextRequest } from 'next/server';

import { getPublicBaseUrl } from '@/lib/api/public-url';

const KEYS = [
  'NEXTAUTH_URL',
  'NEXT_PUBLIC_APP_URL',
  'APP_URL',
  'NEXT_PUBLIC_URL',
  'NEXT_PUBLIC_BASE_URL',
  'PUBLIC_URL',
  'PROD_DOMAIN',
  'DOMAIN',
  'NODE_ENV',
] as const;

const saved: Record<string, string | undefined> = {};

function req(headers: Record<string, string> = {}, url = 'http://internal:3000/api') {
  return {
    url,
    headers: new Headers(headers),
  } as NextRequest;
}

describe('getPublicBaseUrl', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    for (const key of KEYS) {
      if (key === 'NODE_ENV') continue;
      if (saved[key] === undefined) delete process.env[key];
      else process.env[key] = saved[key];
    }
  });

  it('préfère une URL configurée, même sans schéma', () => {
    for (const key of KEYS) saved[key] = process.env[key];
    vi.stubEnv('NODE_ENV', 'test');
    process.env['NEXTAUTH_URL'] = 'https://diaspomoney.fr/app';
    expect(getPublicBaseUrl(req())).toBe('https://diaspomoney.fr');

    delete process.env['NEXTAUTH_URL'];
    process.env['NEXT_PUBLIC_APP_URL'] = 'diaspomoney.fr';
    expect(getPublicBaseUrl(req())).toBe('https://diaspomoney.fr');

    delete process.env['NEXT_PUBLIC_APP_URL'];
    process.env['APP_URL'] = 'http://localhost:3000';
    expect(getPublicBaseUrl(req())).toBe('http://localhost:3000');

    delete process.env['APP_URL'];
    process.env['PUBLIC_URL'] = ':::not a url:::';
    delete process.env['NEXT_PUBLIC_URL'];
    delete process.env['NEXT_PUBLIC_BASE_URL'];
    expect(getPublicBaseUrl(req({ host: 'app.local' }, 'http://app.local/x'))).toBe(
      'http://app.local',
    );
  });

  it('en production dérive le domaine configuré, sinon les en-têtes forwarded', () => {
    for (const key of KEYS) saved[key] = process.env[key];
    for (const key of KEYS) delete process.env[key];
    vi.stubEnv('NODE_ENV', 'production');
    process.env['PROD_DOMAIN'] = 'diaspomoney.fr';
    expect(getPublicBaseUrl(req())).toBe('https://diaspomoney.fr');

    process.env['PROD_DOMAIN'] = 'https://autre.fr';
    expect(getPublicBaseUrl(req())).toBe('https://autre.fr');

    delete process.env['PROD_DOMAIN'];
    process.env['DOMAIN'] = '';
    expect(
      getPublicBaseUrl(
        req({
          'x-forwarded-proto': 'https,http',
          'x-forwarded-host': 'edge.diaspomoney.fr,internal',
        }),
      ),
    ).toBe('https://edge.diaspomoney.fr');
  });
});
