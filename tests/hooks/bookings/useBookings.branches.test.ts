/**
 * useBookings : enabled false, query params, succès/erreur.
 */
import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const fetchJson = vi.hoisted(() => vi.fn());

vi.mock('@/lib/api/fetchJson', () => ({ fetchJson }));

import { useBookings } from '@/hooks/bookings/useBookings';

describe('useBookings — branches', () => {
  beforeEach(() => {
    fetchJson.mockReset();
  });

  it('ne fetch pas si enabled=false', async () => {
    const { result } = renderHook(() => useBookings({ enabled: false }));
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(fetchJson).not.toHaveBeenCalled();
    expect(result.current.bookings).toEqual([]);
    expect(result.current.total).toBe(0);
    expect(result.current.loading).toBe(false);
  });

  it('ajoute tous les filtres et mappe pagination', async () => {
    fetchJson.mockResolvedValue({
      success: true,
      data: [{ id: 'b1' }],
      pagination: { total: 3 },
    });
    const { result } = renderHook(() =>
      useBookings({
        userId: 'u1',
        providerId: 'p1',
        status: 'CONFIRMED',
        paymentStatus: 'PAID',
        limit: 10,
        offset: 5,
        sortBy: 'createdAt',
        sortOrder: 'desc',
        viewMode: 'customer',
        roleFilter: 'ADMIN',
      }),
    );
    await waitFor(() => expect(result.current.bookings).toHaveLength(1));
    expect(fetchJson).toHaveBeenCalledWith(
      expect.stringContaining('userId=u1'),
    );
    const url = String(fetchJson.mock.calls[0]![0]);
    expect(url).toContain('providerId=p1');
    expect(url).toContain('status=CONFIRMED');
    expect(url).toContain('paymentStatus=PAID');
    expect(url).toContain('limit=10');
    expect(url).toContain('offset=5');
    expect(url).toContain('sortBy=createdAt');
    expect(url).toContain('sortOrder=desc');
    expect(url).toContain('viewMode=customer');
    expect(url).toContain('roleFilter=ADMIN');
    expect(result.current.total).toBe(3);
  });

  it('gère success=false, data non-tableau, Error et valeur brute', async () => {
    fetchJson.mockResolvedValueOnce({ success: false, error: 'ko' });
    const { result, rerender } = renderHook(
      ({ opts }) => useBookings(opts),
      { initialProps: { opts: { limit: 1 } } },
    );
    await waitFor(() => expect(result.current.error).toBe('ko'));

    fetchJson.mockResolvedValueOnce({ success: true, data: null });
    rerender({ opts: { limit: 2 } });
    await waitFor(() => expect(result.current.error).toBeNull());
    expect(result.current.bookings).toEqual([]);
    expect(result.current.total).toBe(0);

    fetchJson.mockRejectedValueOnce(new Error('réseau'));
    rerender({ opts: { limit: 3 } });
    await waitFor(() => expect(result.current.error).toBe('réseau'));

    fetchJson.mockRejectedValueOnce('brut');
    rerender({ opts: { limit: 4 } });
    await waitFor(() => expect(result.current.error).toBe('Erreur inconnue'));

    fetchJson.mockResolvedValueOnce({ success: false });
    await act(async () => {
      await result.current.refetch();
    });
    await waitFor(() =>
      expect(result.current.error).toBe('Erreur lors de la récupération des réservations'),
    );
    expect(result.current.bookings).toEqual([]);
    expect(result.current.total).toBe(0);
    expect(result.current.isLoading).toBe(false);
  });

  it('laisse les listes vides sans paramètres de requête', async () => {
    fetchJson.mockResolvedValueOnce({ success: true });
    const { result } = renderHook(() => useBookings());
    await waitFor(() => expect(fetchJson).toHaveBeenCalledWith('/api/bookings?'));
    expect(result.current.bookings).toEqual([]);
    expect(result.current.total).toBe(0);
    expect(result.current.error).toBeNull();
    expect(result.current.loading).toBe(result.current.isLoading);
  });
});
