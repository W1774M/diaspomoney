// @vitest-environment node
/**
 * Branches du proxy : HTTPS, accès staging, multipart, consultation, session.
 */
import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const {
  info,
  warn,
  getNextAuthSecret,
  handleStagingAccess,
  isAllowedDuringImpersonation,
  isImpersonationActive,
  getToken,
} = vi.hoisted(() => ({
  info: vi.fn(),
  warn: vi.fn(),
  getNextAuthSecret: vi.fn(),
  handleStagingAccess: vi.fn(),
  isAllowedDuringImpersonation: vi.fn(),
  isImpersonationActive: vi.fn(),
  getToken: vi.fn(),
}));

vi.mock('@sentry/nextjs', () => ({ logger: { info, warn } }));
vi.mock('@/lib/auth/next-auth-secret', () => ({ getNextAuthSecret }));
vi.mock('@/lib/staging-access', () => ({ handleStagingAccess }));
vi.mock('@/lib/support/impersonation-policy', () => ({
  IMPERSONATION_READ_ONLY_MESSAGE: 'lecture seule',
  isAllowedDuringImpersonation,
  isImpersonationActive,
}));
vi.mock('next-auth/jwt', () => ({ getToken }));

import proxy, { config } from '@/proxy';

function request(
  url: string,
  init?: { method?: string; headers?: Record<string, string> },
): NextRequest {
  const headers = { host: new URL(url).host, ...init?.headers };
  return new NextRequest(url, { method: init?.method ?? 'GET', headers });
}

beforeEach(() => {
  info.mockReset();
  warn.mockReset();
  getNextAuthSecret.mockReset();
  handleStagingAccess.mockReset();
  isAllowedDuringImpersonation.mockReset();
  isImpersonationActive.mockReset();
  getToken.mockReset();
  getNextAuthSecret.mockReturnValue('secret');
  handleStagingAccess.mockResolvedValue(null);
  isAllowedDuringImpersonation.mockReturnValue(true);
  isImpersonationActive.mockReturnValue(false);
  getToken.mockResolvedValue({ sub: 'user-1' });
  vi.stubEnv('NODE_ENV', 'test');
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('proxy', () => {
  it('publie le matcher qui laisse passer les fichiers statiques', () => {
    expect(config.matcher[0]).toContain('_next/static');
  });

  it('redirige le HTTP externe d’un hôte autorisé vers le même nom en HTTPS', async () => {
    const res = await proxy(
      request('http://diaspomoney.fr/espace?x=1', {
        headers: {
          'x-forwarded-for': '1.2.3.4',
          'x-forwarded-proto': 'http',
        },
      }),
    );

    expect(res.status).toBe(308);
    expect(res.headers.get('location')).toBe('https://diaspomoney.fr/espace?x=1');
    expect(info).toHaveBeenCalledWith(
      '[MIDDLEWARE] HTTPS redirect:',
      expect.objectContaining({ host: 'diaspomoney.fr' }),
    );
  });

  it('accepte un hôte autorisé avec port, et les hôtes dev et recette', async () => {
    for (const host of ['diaspomoney.fr:443', 'dev.diaspomoney.fr', 'rct.diaspomoney.fr:8443']) {
      const res = await proxy(
        request(`http://${host.split(':')[0]}/`, {
          headers: {
            host,
            'x-forwarded-for': '9.9.9.9',
            'x-forwarded-proto': 'http',
          },
        }),
      );
      expect(res.status).toBe(308);
      const location = res.headers.get('location');
      expect(location === `https://${host}/` || location === `https://${host.split(':')[0]}/`).toBe(true);
    }
  });

  it('ne redirige pas une requête interne, un hôte inconnu, le HTTPS, ni un HTTP sans x-forwarded-for', async () => {
    const internal = await proxy(request('http://10.1.2.3/sante'));
    expect(internal.status).toBe(200);
    expect(internal.headers.get('location')).toBeNull();

    const localhost = await proxy(request('http://localhost:3000/login'));
    expect(localhost.headers.get('location')).toBeNull();

    const loopback = await proxy(request('http://127.0.0.1/login'));
    expect(loopback.headers.get('location')).toBeNull();

    const unknown = await proxy(
      request('http://evil.test/login', {
        headers: { 'x-forwarded-for': '1.1.1.1', 'x-forwarded-proto': 'http' },
      }),
    );
    expect(unknown.headers.get('location')).toBeNull();

    const https = await proxy(
      request('https://diaspomoney.fr/login', {
        headers: { 'x-forwarded-for': '1.1.1.1', 'x-forwarded-proto': 'https' },
      }),
    );
    expect(https.headers.get('location')).toBeNull();

    const realIpOnly = await proxy(
      request('http://diaspomoney.fr/login', {
        headers: { 'x-real-ip': '8.8.8.8', 'x-forwarded-proto': 'http' },
      }),
    );
    expect(realIpOnly.headers.get('location')).toBeNull();
  });

  it('journalise la requête hors production et se tait en production', async () => {
    await proxy(
      request('https://diaspomoney.fr/login', {
        headers: { 'x-forwarded-for': '1.1.1.1', 'x-real-ip': '8.8.8.8', 'x-forwarded-proto': 'https' },
      }),
    );
    expect(info).toHaveBeenCalledWith('[MIDDLEWARE] Request:', expect.objectContaining({ host: 'diaspomoney.fr' }));

    info.mockClear();
    vi.stubEnv('NODE_ENV', 'production');
    await proxy(
      request('https://diaspomoney.fr/login', {
        headers: { 'x-forwarded-for': '1.1.1.1', 'x-forwarded-proto': 'https' },
      }),
    );
    expect(info).not.toHaveBeenCalledWith('[MIDDLEWARE] Request:', expect.anything());
  });

  it('renvoie la réponse staging, ou continue si l’accès est déjà ouvert', async () => {
    const { NextResponse } = await import('next/server');
    handleStagingAccess.mockResolvedValueOnce(NextResponse.json({ error: 'accès' }, { status: 401 }));

    const blocked = await proxy(
      request('https://diaspomoney.fr/app', { headers: { 'x-forwarded-for': '1.1.1.1' } }),
    );
    expect(blocked.status).toBe(401);

    handleStagingAccess.mockResolvedValueOnce(null);
    const open = await proxy(
      request('https://diaspomoney.fr/app', { headers: { 'x-forwarded-for': '1.1.1.1' } }),
    );
    expect(open.status).toBe(200);
    expect(open.headers.get('x-request-id')).toBeTruthy();
  });

  it('ne consulte pas l’accès staging pour une requête interne', async () => {
    await proxy(request('http://localhost/sante'));
    expect(handleStagingAccess).not.toHaveBeenCalled();
  });

  it('bloque le multipart hors API et laisse passer le reste', async () => {
    const blocked = await proxy(
      request('https://diaspomoney.fr/dashboard', {
        method: 'POST',
        headers: { 'content-type': 'Multipart/Form-Data; boundary=abc', 'x-forwarded-for': '1.1.1.1' },
      }),
    );
    expect(blocked.status).toBe(415);
    expect(warn).toHaveBeenCalledWith(
      '[MIDDLEWARE] Blocked multipart/form-data POST on non-API route',
      expect.objectContaining({ pathname: '/dashboard' }),
    );

    const api = await proxy(
      request('https://diaspomoney.fr/api/users/me/avatar', {
        method: 'POST',
        headers: { 'content-type': 'multipart/form-data', 'x-forwarded-for': '1.1.1.1' },
      }),
    );
    expect(api.status).toBe(200);

    const get = await proxy(
      request('https://diaspomoney.fr/dashboard', {
        headers: { 'content-type': 'multipart/form-data', 'x-forwarded-for': '1.1.1.1' },
      }),
    );
    expect(get.status).toBe(200);
  });

  it('refuse une écriture pendant la consultation, et laisse passer sinon', async () => {
    isAllowedDuringImpersonation.mockReturnValue(false);
    isImpersonationActive.mockReturnValue(true);
    getToken.mockResolvedValue({ impersonation: { targetId: 'u1' } });

    const blocked = await proxy(
      request('https://diaspomoney.fr/api/bookings', {
        method: 'POST',
        headers: { 'x-forwarded-for': '1.1.1.1' },
      }),
    );
    expect(blocked.status).toBe(403);
    await expect(blocked.json()).resolves.toMatchObject({ code: 'IMPERSONATION_READ_ONLY' });
    expect(warn).toHaveBeenCalled();

    isImpersonationActive.mockReturnValue(false);
    const allowed = await proxy(
      request('https://diaspomoney.fr/api/bookings', {
        method: 'DELETE',
        headers: { 'x-forwarded-for': '1.1.1.1' },
      }),
    );
    expect(allowed.status).toBe(200);

    isAllowedDuringImpersonation.mockReturnValue(true);
    getToken.mockClear();
    await proxy(request('https://diaspomoney.fr/login', { headers: { 'x-forwarded-for': '1.1.1.1' } }));
    expect(getToken).not.toHaveBeenCalled();
  });

  it('traite un jeton illisible ou absent comme une session vide', async () => {
    isAllowedDuringImpersonation.mockReturnValue(false);
    getToken.mockRejectedValueOnce(new Error('jwt'));
    const broken = await proxy(
      request('https://diaspomoney.fr/api/bookings', {
        method: 'POST',
        headers: { 'x-forwarded-for': '1.1.1.1' },
      }),
    );
    expect(broken.status).toBe(200);

    getToken.mockClear();
    getNextAuthSecret.mockReturnValue(null);
    const noSecret = await proxy(
      request('https://diaspomoney.fr/dashboard', { headers: { 'x-forwarded-for': '1.1.1.1' } }),
    );
    expect(noSecret.status).toBe(307);
    expect(getToken).not.toHaveBeenCalled();
  });

  it('renvoie vers la connexion si le tableau de bord n’a pas de session', async () => {
    getToken.mockResolvedValue(null);
    const res = await proxy(
      request('https://diaspomoney.fr/dashboard/reservations?page=2', {
        headers: { 'x-forwarded-for': '1.1.1.1', 'x-request-id': 'req-9' },
      }),
    );
    expect(res.status).toBe(307);
    const location = res.headers.get('location') ?? '';
    expect(location).toContain('/login');
    expect(decodeURIComponent(location)).toContain('callbackUrl=/dashboard/reservations?page=2');
    expect(info).toHaveBeenCalledWith('[MIDDLEWARE] Redirecting to login:', expect.anything());
  });

  it('laisse entrer un tableau de bord authentifié et pose l’identifiant de requête', async () => {
    const res = await proxy(
      request('https://dev.diaspomoney.fr/dashboard', {
        headers: { 'x-forwarded-for': '1.1.1.1', 'x-forwarded-proto': 'https', 'x-request-id': 'req-9' },
      }),
    );
    expect(res.status).toBe(200);
    expect(res.headers.get('x-request-id')).toBe('req-9');
  });

  it('fabrique un identifiant si l’en-tête et randomUUID manquent', async () => {
    const descriptor = Object.getOwnPropertyDescriptor(globalThis.crypto, 'randomUUID');
    Object.defineProperty(globalThis.crypto, 'randomUUID', { configurable: true, value: undefined });
    try {
      const res = await proxy(
        request('https://diaspomoney.fr/sante', { headers: { 'x-forwarded-for': '1.1.1.1' } }),
      );
      expect(res.headers.get('x-request-id')).toMatch(/^\d+-/);
    } finally {
      if (descriptor) Object.defineProperty(globalThis.crypto, 'randomUUID', descriptor);
    }
  });

  it('renvoie un visiteur déjà connecté du login vers le tableau de bord', async () => {
    const cookies = [
      'next-auth.session-token=a',
      '__Secure-next-auth.session-token=b',
      'authjs.session-token=c',
      '__Secure-authjs.session-token=d',
    ];
    for (const cookie of cookies) {
      const res = await proxy(
        request('https://diaspomoney.fr/login', {
          headers: { cookie, 'x-forwarded-for': '1.1.1.1', 'x-forwarded-proto': 'https' },
        }),
      );
      expect(res.status).toBe(307);
      expect(res.headers.get('location')).toBe('https://diaspomoney.fr/dashboard');
    }
    expect(info).toHaveBeenCalledWith('[MIDDLEWARE] Redirecting to dashboard:', expect.anything());
  });
});
