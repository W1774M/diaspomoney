/**
 * useProviderDetail : chargement, transformation et cas d'erreur.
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

const activeProvider = {
  _id: 'p1',
  firstName: 'Awa',
  lastName: 'Diop',
  email: 'awa@example.com',
  roles: ['PROVIDER'],
  status: 'ACTIVE',
  rating: 4.8,
  reviewCount: 20,
  avatar: '/awa.jpg',
};

describe('useProviderDetail', () => {
  beforeEach(() => {
    fetchMock.mockReset();
    captureException.mockReset();
  });

  it('sans identifiant, ne charge rien', async () => {
    const { result } = renderHook(() => useProviderDetail(undefined));
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.provider).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('transforme un prestataire actif et calcule ses statistiques', async () => {
    respond(200, { success: true, data: activeProvider });
    const { result } = renderHook(() => useProviderDetail('p1'));
    await waitFor(() => expect(result.current.loading).toBe(false));

    expect(fetchMock).toHaveBeenCalledWith('/api/providers/p1', expect.objectContaining({ method: 'GET', cache: 'no-store' }));
    expect(result.current.error).toBeNull();
    expect(result.current.provider).toMatchObject({
      id: 'p1',
      _id: 'p1',
      name: 'Awa Diop',
      rating: 4.8,
      profileImage: '/awa.jpg',
      availabilities: [],
      appointments: [],
      images: [],
      specialties: [],
      services: [],
    });
    expect(result.current.ratingStats).toMatchObject({
      averageRating: 4.8,
      totalReviews: 20,
      ratingDistribution: { 5: 12, 4: 5, 3: 2, 2: 0, 1: 0 },
    });
  });

  it('garde le nom fourni, l’identifiant id et l’image de profil', async () => {
    respond(200, {
      success: true,
      data: { ...activeProvider, _id: undefined, id: 'p2', name: 'Clinique Yosam', avatar: undefined, profileImage: '/y.jpg' },
    });
    const { result } = renderHook(() => useProviderDetail('p2'));
    await waitFor(() => expect(result.current.provider).not.toBeNull());
    expect(result.current.provider).toMatchObject({ id: 'p2', name: 'Clinique Yosam', profileImage: '/y.jpg' });
  });

  it('404 : « Prestataire non trouvé », sans Sentry', async () => {
    respond(404, {});
    const { result } = renderHook(() => useProviderDetail('absent'));
    await waitFor(() => expect(result.current.error).toBe('Prestataire non trouvé'));
    expect(captureException).not.toHaveBeenCalled();
  });

  it('5xx : message serveur prioritaire, envoyé à Sentry', async () => {
    respond(503, { error: 'Base indisponible' });
    const { result } = renderHook(() => useProviderDetail('p1'));
    await waitFor(() => expect(result.current.error).toBe('Base indisponible'));
    expect(captureException).toHaveBeenCalledWith(
      expect.objectContaining({ message: 'Base indisponible' }),
      expect.objectContaining({ tags: expect.objectContaining({ status: 503 }) }),
    );
  });

  it('autre erreur sans corps JSON : message générique', async () => {
    fetchMock.mockResolvedValueOnce({
      ok: false,
      status: 400,
      json: async () => {
        throw new Error('pas de JSON');
      },
    } as unknown as Response);
    const { result } = renderHook(() => useProviderDetail('p1'));
    await waitFor(() => expect(result.current.error).toBe('Erreur lors de la récupération du prestataire'));
    expect(captureException).not.toHaveBeenCalled();
  });

  it('refuse une réponse invalide puis un compte non prestataire ou inactif', async () => {
    respond(200, { success: false });
    const { result } = renderHook(() => useProviderDetail('p1'));
    await waitFor(() => expect(result.current.error).toBe('Données invalides reçues du serveur'));

    respond(200, { success: true, data: { ...activeProvider, roles: ['CUSTOMER'] } });
    await act(() => result.current.refetch());
    expect(result.current.error).toBe('Prestataire invalide ou inactif');

    respond(200, { success: true, data: { ...activeProvider, status: 'INACTIVE' } });
    await act(() => result.current.refetch());
    expect(result.current.error).toBe('Prestataire invalide ou inactif');
    expect(result.current.provider).toBeNull();
  });

  it('erreur réseau : message de l’exception, ou « Erreur inconnue »', async () => {
    fetchMock.mockRejectedValueOnce(new Error('Réseau coupé'));
    const { result } = renderHook(() => useProviderDetail('p1'));
    await waitFor(() => expect(result.current.error).toBe('Réseau coupé'));

    fetchMock.mockRejectedValueOnce('boom');
    await act(() => result.current.refetch());
    expect(result.current.error).toBe('Erreur inconnue');
    expect(captureException).toHaveBeenLastCalledWith(
      expect.objectContaining({ message: 'Erreur inconnue' }),
      expect.objectContaining({ extra: { providerId: 'p1' } }),
    );
  });
});
