// @vitest-environment node
/**
 * requireProviderForSchedules : prérequis coss, session, rôle prestataire et identité renvoyée.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
  configured: vi.fn(),
  auth: vi.fn(),
  findByEmail: vi.fn(),
}));

vi.mock('@/auth', () => ({ auth: h.auth }));
vi.mock('@/lib/coss/client', () => ({ isCossSchedulingConfigured: h.configured }));
vi.mock('@/repositories', () => ({ getUserRepository: () => ({ findByEmail: h.findByEmail }) }));

import { requireProviderForSchedules } from '@/lib/coss/require-provider-for-schedules';

beforeEach(() => {
  vi.clearAllMocks();
  h.configured.mockReturnValue(true);
  h.auth.mockResolvedValue({ user: { email: 'pro@d.fr' } });
});

const rejectsWith = (statusCode: number) =>
  expect(requireProviderForSchedules()).rejects.toMatchObject({ statusCode });

describe('requireProviderForSchedules', () => {
  it('répond 503 si coss n’est pas configuré', async () => {
    h.configured.mockReturnValue(false);
    await expect(requireProviderForSchedules()).rejects.toMatchObject({
      statusCode: 503,
      message: 'Scheduling coss non configuré',
    });
  });

  it('répond 401 sans session et 404 sans utilisateur', async () => {
    h.auth.mockResolvedValueOnce(null);
    await rejectsWith(401);
    h.findByEmail.mockResolvedValueOnce(null);
    await rejectsWith(404);
  });

  it('répond 403 sans rôle prestataire', async () => {
    h.findByEmail.mockResolvedValueOnce({ id: 'u1', roles: ['CUSTOMER'] });
    await rejectsWith(403);
    h.findByEmail.mockResolvedValueOnce({ id: 'u1', roles: 'CUSTOMER' });
    await rejectsWith(403);
    h.findByEmail.mockResolvedValueOnce({ id: 'u1' });
    await rejectsWith(403);
  });

  it('répond 404 pour un prestataire sans identifiant', async () => {
    h.findByEmail.mockResolvedValueOnce({ roles: ['PROVIDER'] });
    await rejectsWith(404);
  });

  it('renvoie l’identité du prestataire', async () => {
    h.findByEmail.mockResolvedValueOnce({
      _id: { toString: () => 'p1' },
      roles: 'PROVIDER',
      email: 'pro@d.fr',
      name: 'Dr Sow',
      firstName: 'Amadou',
      lastName: 'Sow',
      preferences: { timezone: 'Africa/Dakar' },
    });
    await expect(requireProviderForSchedules()).resolves.toEqual({
      id: 'p1',
      email: 'pro@d.fr',
      name: 'Dr Sow',
      firstName: 'Amadou',
      lastName: 'Sow',
      preferences: { timezone: 'Africa/Dakar' },
    });

    h.findByEmail.mockResolvedValueOnce({ id: 'p2', roles: ['PROVIDER'], email: 'b@d.fr', name: 'B' });
    await expect(requireProviderForSchedules()).resolves.toEqual({ id: 'p2', email: 'b@d.fr', name: 'B' });
  });
});
