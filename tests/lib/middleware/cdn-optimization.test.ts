// @vitest-environment node
/**
 * middleware/cdn-optimization : routes ignorées, redirection CDN des assets,
 * en-têtes de cache et d'encodage.
 */
import { NextRequest } from 'next/server';
import { afterEach, describe, expect, it, vi } from 'vitest';

async function load(cdn: boolean) {
  vi.resetModules();
  vi.unstubAllEnvs();
  if (cdn) {
    vi.stubEnv('USE_CDN', 'true');
    vi.stubEnv('NODE_ENV', 'production');
  }
  return import('@/middleware/cdn-optimization');
}

const req = (path: string, encoding?: string) =>
  new NextRequest(`https://diaspomoney.fr${path}`, {
    headers: encoding ? { 'accept-encoding': encoding } : {},
  });

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('middleware CDN', () => {
  it('laisse passer les routes API et Next sans en-tête', async () => {
    const { middleware } = await load(false);
    for (const path of ['/api/health', '/_next/static/a.js']) {
      const res = middleware(req(path, 'br'));
      expect(res.headers.get('Content-Encoding')).toBeNull();
    }
  });

  it('sans CDN, sert l’asset sur place et annonce l’encodage accepté', async () => {
    const { middleware, config } = await load(false);
    expect(config.matcher).toHaveLength(1);

    expect(middleware(req('/img/logo.png', 'gzip, br')).headers.get('Content-Encoding')).toBe('br');
    expect(middleware(req('/static/app.css', 'gzip')).headers.get('Content-Encoding')).toBe('gzip');
    expect(middleware(req('/fonts/a.woff2')).headers.get('Content-Encoding')).toBeNull();
    expect(middleware(req('/docs/cgu.pdf', 'deflate')).headers.get('Content-Encoding')).toBeNull();
    expect(middleware(req('/static/readme')).status).toBe(200);
    expect(middleware(req('/services')).headers.get('Cache-Control')).toBeNull();
  });

  it('avec CDN en production, redirige les assets connus vers le CDN', async () => {
    const { middleware } = await load(true);

    for (const path of ['/img/photo.jpg', '/static/app.js', '/fonts/a.ttf', '/docs/cgu.pdf', '/a.svg']) {
      const res = middleware(req(path));
      expect(res.status).toBe(301);
      expect(res.headers.get('location')).toBe(`https://cdn.diaspomoney.fr${path}`);
    }

    expect(middleware(req('/static/readme')).status).toBe(200);
  });
});
