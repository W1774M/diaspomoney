// @vitest-environment node
/**
 * Branches encore ouvertes de GET /api/stripe/check-config.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
  requireApiRoles: vi.fn(async (_roles: readonly string[]) => ({
    user: { id: 'admin-1', roles: ['ADMIN'] },
  })),
  isStripeConfigured: vi.fn(() => false),
  getStripeMode: vi.fn((key: string) => (key.startsWith('sk_live_') ? 'live' : 'test')),
  list: vi.fn(async (_query: { limit: number }) => ({ data: [] as unknown[] })),
}));

vi.mock('@/lib/api/auth', () => ({
  requireApiRoles: (roles: readonly string[]) => h.requireApiRoles(roles),
}));
vi.mock('@/lib/stripe-config', () => ({
  isStripeConfigured: () => h.isStripeConfigured(),
  getStripeMode: (key: string) => h.getStripeMode(key),
  getStripeInstance: () => ({ paymentIntents: { list: h.list } }),
}));

import { GET } from '@/app/api/stripe/check-config/route';

beforeEach(() => {
  vi.clearAllMocks();
  h.requireApiRoles.mockResolvedValue({ user: { id: 'admin-1', roles: ['ADMIN'] } });
  h.isStripeConfigured.mockReturnValue(false);
  h.getStripeMode.mockImplementation((key: string) => (key.startsWith('sk_live_') ? 'live' : 'test'));
  h.list.mockResolvedValue({ data: [] });
  vi.stubEnv('STRIPE_SECRET_KEY', '');
  vi.stubEnv('NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY', '');
});

describe('branches restantes /api/stripe/check-config', () => {
  it('signale un format invalide et une clé secrète seule', async () => {
    vi.stubEnv('STRIPE_SECRET_KEY', 'rk_bad_key_xxx');
    vi.stubEnv('NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY', 'pk_bad_key_xxx');
    const bad = await (await GET()).json();
    expect(bad.recommendations.join('\n')).toMatch(/bon format/);
    expect(bad.config.secretKey.format).toBe(false);
    expect(bad.config.publishableKey.format).toBe(false);

    vi.stubEnv('STRIPE_SECRET_KEY', '');
    vi.stubEnv('NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY', 'pk_test_abcdefghij');
    const publishableOnly = await (await GET()).json();
    expect(publishableOnly.config.modesMatch).toBeNull();
    expect(publishableOnly.config.publishableKey.mode).toBe('test');
  });

  it('distingue le mode live, le mode test et des clés qui ne correspondent pas', async () => {
    vi.stubEnv('STRIPE_SECRET_KEY', 'sk_live_abcdefghij');
    vi.stubEnv('NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY', 'pk_live_abcdefghij');
    const live = await (await GET()).json();
    expect(live.config.secretKey.mode).toBe('live');
    expect(live.config.publishableKey.mode).toBe('live');
    expect(live.recommendations.join('\n')).toMatch(/mode LIVE/);

    vi.stubEnv('STRIPE_SECRET_KEY', 'sk_test_abcdefghij');
    vi.stubEnv('NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY', 'pk_live_abcdefghij');
    const mismatch = await (await GET()).json();
    expect(mismatch.config.modesMatch).toBe(false);
    expect(mismatch.recommendations.join('\n')).toMatch(/mode TEST/);
    expect(mismatch.recommendations.join('\n')).toMatch(/ne correspondent pas/);
  });

  it('décrit un échec de connexion sans message et une erreur hors ApiError', async () => {
    vi.stubEnv('STRIPE_SECRET_KEY', 'sk_test_abcdefghij');
    vi.stubEnv('NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY', 'pk_test_abcdefghij');
    h.isStripeConfigured.mockReturnValue(true);
    h.list.mockRejectedValueOnce({});
    const body = await (await GET()).json();
    expect(body.connectionTest).toEqual({
      success: false,
      message: 'Erreur de connexion',
      type: 'Unknown',
    });

    h.requireApiRoles.mockRejectedValueOnce('panne');
    const failed = await GET();
    expect(failed.status).toBe(500);
    expect((await failed.json()).error).toMatch(/vérification/);
  });
});
