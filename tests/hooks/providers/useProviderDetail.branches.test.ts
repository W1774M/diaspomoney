/**
 * Branches restantes de useProviderDetail : défauts ||, rôles non-tableau, Sentry 5xx.
 */
import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { captureException } = vi.hoisted(() => ({ captureException: vi.fn() }));
vi.mock('@sentry/nextjs', () => ({ captureException }));

import { useProviderDetail } from '@/hooks/providers/useProviderDetail';

const fetchMock = vi.mocked(global.fetch);

function respond(status: number, body: unknown) {
  fetchMock.mockResolvedValueOnce({
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  } as Response);
}

describe('useProviderDetail — branches', () => {
  beforeEach(() => {
    fetchMock.mockReset();
    captureException.mockReset();
  });

  it('applique tous les replis || et refuse roles non-tableau', async () => {
    respond(200, {
      success: true,
      data: {
        id: 'px',
        email: 'p@x.fr',
        roles: ['PROVIDER'],
        status: 'ACTIVE',
        // pas de name / firstName / lastName / rating / reviewCount / avatar
        availabilities: undefined,
        appointmentsAsProvider: undefined,
        images: undefined,
        specialties: undefined,
        services: undefined,
      },
    });
    const { result } = renderHook(() => useProviderDetail('px'));
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.provider).toMatchObject({
      id: 'px',
      _id: 'px',
      name: '',
      rating: 0,
      availabilities: [],
      appointments: [],
      images: [],
      specialties: [],
      services: [],
    });
    expect(result.current.ratingStats).toMatchObject({
      averageRating: 4.5,
      totalReviews: 12,
      ratingDistribution: { 5: 7, 4: 3, 3: 1, 2: 0, 1: 0 },
    });

    respond(200, {
      success: true,
      data: { id: 'bad', roles: 'PROVIDER', status: 'ACTIVE' },
    });
    await act(() => result.current.refetch());
    expect(result.current.error).toBe('Prestataire invalide ou inactif');

    respond(200, { success: true, data: null });
    await act(() => result.current.refetch());
    expect(result.current.error).toBe('Données invalides reçues du serveur');
  });

  it('5xx sans message utilise le libellé générique et notifie Sentry', async () => {
    respond(500, {});
    const { result } = renderHook(() => useProviderDetail('p1'));
    await waitFor(() =>
      expect(result.current.error).toBe('Erreur lors de la récupération du prestataire'),
    );
    expect(captureException).toHaveBeenCalled();
  });

  it('compose le nom depuis prénom/nom et préfère avatar', async () => {
    respond(200, {
      success: true,
      data: {
        _id: 'p9',
        firstName: 'Awa',
        lastName: 'Diop',
        email: 'a@d.fr',
        roles: ['PROVIDER'],
        status: 'ACTIVE',
        avatar: '/a.jpg',
        profileImage: '/ignored.jpg',
        // rating/reviewCount absents → repli 0 / 4.5 / 12
      },
    });
    const { result } = renderHook(() => useProviderDetail('p9'));
    await waitFor(() => expect(result.current.provider).not.toBeNull());
    expect(result.current.provider).toMatchObject({
      name: 'Awa Diop',
      profileImage: '/a.jpg',
      rating: 0,
    });
    expect(result.current.ratingStats).toMatchObject({
      averageRating: 4.5,
      totalReviews: 12,
    });
  });
});
