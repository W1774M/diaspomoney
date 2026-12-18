/**
 * Branches restantes de useComplaints : erreurs, dates non string, data non tableau.
 */
import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { useComplaints } from '@/hooks/complaints/useComplaints';

beforeEach(() => {
  vi.mocked(fetch).mockReset();
});

describe('useComplaints — branches', () => {
  it('utilise le message d’erreur par défaut si le corps est vide', async () => {
    vi.mocked(fetch).mockResolvedValueOnce({
      ok: false,
      json: async () => ({}),
    } as Response);
    const { result } = renderHook(() => useComplaints());
    await act(() => result.current.fetchComplaints());
    expect(result.current.error).toBe(
      'Erreur lors de la récupération des réclamations',
    );
  });

  it('signale un succès false avec ou sans message', async () => {
    vi.mocked(fetch).mockResolvedValueOnce({
      ok: true,
      json: async () => ({ success: false, error: 'Refusé' }),
    } as Response);
    const { result } = renderHook(() => useComplaints());
    await act(() => result.current.fetchComplaints());
    expect(result.current.error).toBe('Refusé');

    vi.mocked(fetch).mockResolvedValueOnce({
      ok: true,
      json: async () => ({ success: false }),
    } as Response);
    await act(() => result.current.fetchComplaints());
    expect(result.current.error).toBe('Erreur inconnue');
  });

  it('normalise data non tableau et dates Date en ISO', async () => {
    const created = new Date('2024-03-01T10:00:00.000Z');
    const updated = new Date('2024-03-02T11:00:00.000Z');
    vi.mocked(fetch).mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        success: true,
        data: { not: 'array' },
        pagination: {},
      }),
    } as Response);
    const { result } = renderHook(() => useComplaints());
    await act(() => result.current.fetchComplaints());
    expect(result.current.complaints).toEqual([]);
    expect(result.current.total).toBe(0);

    vi.mocked(fetch).mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        success: true,
        data: [{ _id: 'c2', createdAt: created, updatedAt: updated }],
      }),
    } as Response);
    await act(() => result.current.fetchComplaints());
    expect(result.current.complaints[0]?.createdAt).toBe(created.toISOString());
    expect(result.current.complaints[0]?.updatedAt).toBe(updated.toISOString());
    expect(result.current.total).toBe(1);
  });

  it('accepte une panne qui n’est pas une Error', async () => {
    vi.mocked(fetch).mockRejectedValueOnce('panne brute');
    const { result } = renderHook(() => useComplaints());
    await act(() => result.current.fetchComplaints());
    expect(result.current.error).toBe('Erreur inconnue');
  });
});
