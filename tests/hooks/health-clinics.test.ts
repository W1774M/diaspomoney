/**
 * useHealthClinics (liste filtrée par pays) et useHealthClinic (clinique choisie).
 */
import { renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { useHealthClinic, useHealthClinics } from '@/hooks/clinics/useHealthClinics';
import { mockClinicsApi, SEEDED_CLINICS } from '../components/clinics-fixtures';

const fetchMock = () => vi.mocked(global.fetch);

describe('useHealthClinics', () => {
  beforeEach(() => mockClinicsApi());

  it('charge toutes les cliniques puis celles du pays choisi', async () => {
    const { result, rerender } = renderHook(({ country }) => useHealthClinics(country), {
      initialProps: { country: null as string | null },
    });
    expect(result.current.loading).toBe(true);
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current).toEqual({ clinics: SEEDED_CLINICS, loading: false, error: null });
    expect(fetchMock()).toHaveBeenCalledWith('/api/clinics', expect.objectContaining({ signal: expect.any(AbortSignal) }));

    rerender({ country: 'CG' });
    expect(result.current.loading).toBe(true);
    expect(result.current.clinics).toEqual(SEEDED_CLINICS);
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.clinics).toEqual([]);
    expect(fetchMock()).toHaveBeenLastCalledWith('/api/clinics?country=CG', expect.anything());
  });

  it.each([
    [{ ok: false, status: 400, json: async () => ({ error: 'Code pays invalide' }) }, 'Code pays invalide'],
    [{ ok: true, status: 200, json: async () => ({ success: true }) }, 'Impossible de charger les cliniques'],
    [{ ok: false, status: 502, json: async () => { throw new SyntaxError('html'); } }, 'Impossible de charger les cliniques'],
  ])('signale une réponse inexploitable %#', async (response, message) => {
    fetchMock().mockResolvedValueOnce(response as unknown as Response);
    const { result } = renderHook(() => useHealthClinics('CM'));
    await waitFor(() => expect(result.current.error).toBe(message));
    expect(result.current).toMatchObject({ clinics: [], loading: false });
  });

  it('signale un rejet non Error et ignore la requête annulée au démontage', async () => {
    fetchMock().mockRejectedValueOnce('coupure');
    const failed = renderHook(() => useHealthClinics(null));
    await waitFor(() => expect(failed.result.current.error).toBe('Impossible de charger les cliniques'));

    let signal: AbortSignal | undefined;
    fetchMock().mockImplementationOnce((_url, init) => {
      signal = init!.signal!;
      return new Promise((_resolve, reject) => signal!.addEventListener('abort', () => reject(new Error('abort'))));
    });
    const pending = renderHook(() => useHealthClinics('CM'));
    pending.unmount();
    expect(signal!.aborted).toBe(true);
    await Promise.resolve();
    expect(pending.result.current).toMatchObject({ loading: true, error: null });
  });
});

describe('useHealthClinic', () => {
  beforeEach(() => {
    vi.mocked(global.fetch).mockImplementation(async (input) => {
      const id = decodeURIComponent(String(input).split('/').pop()!);
      const clinic = SEEDED_CLINICS.find((c) => c.id === id);
      return { ok: Boolean(clinic), status: clinic ? 200 : 404, json: async () => (clinic ? { clinic } : {}) } as Response;
    });
  });

  it('résout la clinique choisie par son slug', async () => {
    const { result } = renderHook(() => useHealthClinic('clinique-de-deido'));
    expect(result.current).toBeNull();
    await waitFor(() => expect(result.current).toEqual(SEEDED_CLINICS[5]));
    expect(fetchMock()).toHaveBeenCalledWith('/api/clinics/clinique-de-deido', expect.anything());
  });

  it('reste vide sans identifiant, pour une clinique inconnue ou une erreur réseau', async () => {
    const empty = renderHook(() => useHealthClinic(null));
    expect(empty.result.current).toBeNull();
    expect(fetchMock()).not.toHaveBeenCalled();

    const unknown = renderHook(() => useHealthClinic('inconnue'));
    await waitFor(() => expect(fetchMock()).toHaveBeenCalledTimes(1));
    await Promise.resolve();
    expect(unknown.result.current).toBeNull();

    fetchMock().mockRejectedValueOnce(new Error('réseau'));
    const offline = renderHook(() => useHealthClinic('clinique-de-deido'));
    await waitFor(() => expect(fetchMock()).toHaveBeenCalledTimes(2));
    await Promise.resolve();
    expect(offline.result.current).toBeNull();
  });

  it('oublie la clinique précédente quand l’identifiant change', async () => {
    const { result, rerender } = renderHook(({ id }) => useHealthClinic(id), {
      initialProps: { id: 'clinique-de-deido' as string | null },
    });
    await waitFor(() => expect(result.current?.id).toBe('clinique-de-deido'));
    rerender({ id: null });
    expect(result.current).toBeNull();
  });
});
