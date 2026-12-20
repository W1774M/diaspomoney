/**
 * Manifeste et robots : fonctions déjà chargées, jamais appelées.
 */
import { describe, expect, it } from 'vitest';

import manifest from '@/app/manifest';
import robots from '@/app/robots';

describe('métadonnées du site', () => {
  it('décrit l’application installable', () => {
    const result = manifest();
    expect(result.name).toContain('DiaspoMoney');
    expect(result.start_url).toBe('/');
    expect(result.display).toBe('standalone');
  });

  it('ouvre le site et ferme les espaces privés', () => {
    const result = robots();
    expect(result.rules).toMatchObject({ userAgent: '*', allow: '/' });
    expect(result.sitemap).toContain('/sitemap.xml');
  });
});
