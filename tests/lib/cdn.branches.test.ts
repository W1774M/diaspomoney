/**
 * Branches restantes de config/cdn.ts (hors chemins déjà couverts).
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { generatePreloadTags, getAssetURL, getCDNConfig, optimizeImage } from '@/config/cdn';

describe('CDN — branches restantes', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('laisse le fallback vide et n’ajoute un paramètre que s’il est un nombre ou un format', () => {
    vi.stubEnv('USE_CDN', 'true');
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('NEXT_PUBLIC_APP_URL', '');

    expect(getCDNConfig().fallbackUrl).toBe('');
    expect(getAssetURL('photo.jpg', { width: 12 })).toBe('https://cdn.diaspomoney.fr/photo.jpg?width=12');
    expect(getAssetURL('photo.jpg', { height: 20 })).toBe('https://cdn.diaspomoney.fr/photo.jpg?height=20');
    expect(getAssetURL('photo.jpg', { quality: 40 })).toBe('https://cdn.diaspomoney.fr/photo.jpg?quality=40');
    expect(getAssetURL('photo.jpg', { format: 'png' })).toBe('https://cdn.diaspomoney.fr/photo.jpg?format=png');
    expect(getAssetURL('photo.jpg', { width: '10' } as unknown as { width?: number })).toBe(
      'https://cdn.diaspomoney.fr/photo.jpg',
    );
    expect(getAssetURL('photo.jpg', { height: '8' } as unknown as { height?: number })).toBe(
      'https://cdn.diaspomoney.fr/photo.jpg',
    );
    expect(getAssetURL('photo.jpg', { quality: '8' } as unknown as { quality?: number })).toBe(
      'https://cdn.diaspomoney.fr/photo.jpg',
    );
    expect(getAssetURL('/photo.jpg', { width: 1, format: 'jpg' })).toContain('format=jpg');
  });

  it('optimise la hauteur et une qualité explicite, et précharge les extensions manquantes', () => {
    vi.stubEnv('USE_CDN', 'true');
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('NEXT_PUBLIC_APP_URL', '');

    const sized = optimizeImage('photo.jpg', { height: 40, quality: 60 });
    expect(sized).toContain('height=40');
    expect(sized).toContain('quality=60');
    expect(sized).not.toContain('format=');

    const html = generatePreloadTags(['/f.woff', '/f.otf', '/a.jpg', '/a.png', '/a.webp', '/a.JPG']);
    expect(html).toContain('href="/f.woff" as="font" crossorigin');
    expect(html).toContain('href="/f.otf" as="font" crossorigin');
    expect(html).toContain('href="/a.jpg" as="image"');
    expect(html).toContain('href="/a.png" as="image"');
    expect(html).toContain('href="/a.webp" as="image"');
    expect(html).toContain('href="/a.JPG" as="image"');
  });
});
