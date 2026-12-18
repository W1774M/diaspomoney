/**
 * Branches restantes de useBeneficiaries.
 */
import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useBeneficiaries } from '@/hooks/beneficiaries/useBeneficiaries';

const ok = (body: unknown) => ({ ok: true, json: async () => body }) as Response;
const person = { firstName: 'Ada', lastName: 'Lovelace', relationship: 'FAMILY' };

beforeEach(() => {
  vi.mocked(fetch).mockReset();
});

describe('useBeneficiaries — branches', () => {
  it('accepte une réponse sans tableau et un échec sans message', async () => {
    vi.mocked(fetch).mockResolvedValueOnce(ok({ success: true, data: { not: 'array' } }));
    const odd = renderHook(() => useBeneficiaries());
    await waitFor(() => expect(odd.result.current.isLoading).toBe(false));
    expect(odd.result.current.beneficiaries).toEqual([]);

    vi.mocked(fetch).mockResolvedValueOnce(ok({ success: false }));
    const failed = renderHook(() => useBeneficiaries());
    await waitFor(() => expect(failed.result.current.error).toContain('bénéficiaires'));

    vi.mocked(fetch).mockRejectedValueOnce('panne');
    const thrown = renderHook(() => useBeneficiaries());
    await waitFor(() => expect(thrown.result.current.error).toBe('Erreur inconnue'));
  });

  it('crée ou met à jour depuis beneficiary, et échoue sans payload', async () => {
    const created = { _id: 'b3', name: 'Ada' };
    vi.mocked(fetch)
      .mockResolvedValueOnce(ok({ success: true, data: [{ _id: 'b1' }, { _id: 'b2' }] }))
      .mockResolvedValueOnce(ok({ beneficiary: created }));
    const { result } = renderHook(() => useBeneficiaries());
    await waitFor(() => expect(result.current.beneficiaries).toHaveLength(2));

    await act(async () => {
      expect(await result.current.createBeneficiary(person as never)).toEqual(created);
    });
    expect(result.current.beneficiaries[0]).toEqual(created);

    vi.mocked(fetch).mockResolvedValueOnce(ok({}));
    await act(async () => {
      expect(await result.current.createBeneficiary(person as never)).toBeNull();
    });
    expect(result.current.error).toContain('création');

    vi.mocked(fetch).mockRejectedValueOnce('panne');
    await act(async () => {
      expect(await result.current.createBeneficiary(person as never)).toBeNull();
    });
    expect(result.current.error).toBe('Erreur lors de la création');
  });

  it('met à jour un seul élément de la liste et supprime malgré une erreur brute', async () => {
    const updated = { _id: 'b2', name: 'Mis à jour' };
    vi.mocked(fetch)
      .mockResolvedValueOnce(ok({ success: true, data: [{ _id: 'b1' }, { _id: 'b2' }] }))
      .mockResolvedValueOnce(ok({ beneficiary: updated }));
    const { result } = renderHook(() => useBeneficiaries());
    await waitFor(() => expect(result.current.beneficiaries).toHaveLength(2));

    await act(async () => {
      expect(await result.current.updateBeneficiary('b2', { firstName: 'Ada' } as never)).toEqual(updated);
    });
    expect(result.current.beneficiaries.map((item) => item._id)).toEqual(['b1', 'b2']);

    vi.mocked(fetch).mockResolvedValueOnce(ok({}));
    await act(async () => {
      expect(await result.current.updateBeneficiary('b1', { firstName: 'Ada' } as never)).toBeNull();
    });
    expect(result.current.error).toContain('mise à jour');

    vi.mocked(fetch).mockRejectedValueOnce('panne');
    await act(async () => {
      expect(await result.current.deleteBeneficiary('b1')).toBe(false);
    });
    expect(result.current.error).toBe('Erreur lors de la suppression');
  });
});
