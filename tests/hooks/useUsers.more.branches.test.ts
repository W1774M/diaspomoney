/**
 * Branches restantes de useUsers : comparaison des listes, clés d’options et garde-fous.
 */
import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useUsers } from '@/hooks/useUsers';

const ok = (body: unknown) => ({ ok: true, json: async () => body }) as Response;
const user = (id: string, email?: string) => {
  const row: { _id: string; email?: string } = { _id: id };
  if (email !== undefined) row.email = email;
  return row;
};

beforeEach(() => {
  vi.mocked(fetch).mockReset();
});

describe('useUsers — branches', () => {
  it('change une option à la fois et déduit la page depuis un offset nul', async () => {
    vi.mocked(fetch).mockResolvedValue(ok({ success: true, data: [user('u1', 'a@test.fr')], total: 1 }));
    const { rerender } = renderHook(
      (props: { role: string; status: string; search: string; limit: number; offset: number; page: number }) =>
        useUsers(props),
      { initialProps: { role: 'A', status: 'S', search: 'q', limit: 10, offset: 1, page: 1 } },
    );
    await waitFor(() => expect(fetch).toHaveBeenCalled());

    rerender({ role: 'B', status: 'S', search: 'q', limit: 10, offset: 1, page: 1 });
    rerender({ role: 'B', status: 'T', search: 'q', limit: 10, offset: 1, page: 1 });
    rerender({ role: 'B', status: 'T', search: 'z', limit: 10, offset: 1, page: 1 });
    rerender({ role: 'B', status: 'T', search: 'z', limit: 5, offset: 1, page: 1 });
    rerender({ role: 'B', status: 'T', search: 'z', limit: 5, offset: 2, page: 1 });
    rerender({ role: 'B', status: 'T', search: 'z', limit: 5, offset: 2, page: 3 });
    await waitFor(() => expect(vi.mocked(fetch).mock.calls.length).toBeGreaterThan(1));

    vi.mocked(fetch).mockClear();
    renderHook(() => useUsers({ offset: 0, limit: 10 }));
    await waitFor(() => expect(fetch).toHaveBeenCalled());
    expect(String(vi.mocked(fetch).mock.calls.at(-1)?.[0])).toContain('page=1');

    vi.mocked(fetch).mockClear();
    renderHook(() => useUsers({ page: 0, offset: 15 }));
    await waitFor(() => expect(fetch).toHaveBeenCalled());
    expect(String(vi.mocked(fetch).mock.calls[0]?.[0])).not.toContain('page=');
  });

  it('ignore un second effet identique, un fetch déjà lancé, et une clé déjà tentée', async () => {
    let resolveFetch: (value: Response) => void = () => undefined;
    vi.mocked(fetch).mockReturnValueOnce(new Promise((resolve) => {
      resolveFetch = resolve;
    }));
    const pending = renderHook(({ role }: { role: string }) => useUsers({ role }), {
      initialProps: { role: 'A' },
    });
    await waitFor(() => expect(fetch).toHaveBeenCalledOnce());
    pending.rerender({ role: 'B' });
    expect(fetch).toHaveBeenCalledOnce();
    await act(async () => {
      resolveFetch(ok({ success: true, data: [], total: 0 }));
    });
    pending.unmount();

    vi.mocked(fetch).mockResolvedValue(ok({ success: true, data: [user('u1', 'a@test.fr')], total: 1 }));
    const loaded = renderHook(({ enabled }: { enabled: boolean }) => useUsers({ role: 'A', enabled }), {
      initialProps: { enabled: true },
    });
    await waitFor(() => expect(loaded.result.current.users).toHaveLength(1));
    loaded.rerender({ enabled: false });
    loaded.rerender({ enabled: true });
    expect(fetch).toHaveBeenCalledTimes(2);

    vi.mocked(fetch).mockResolvedValueOnce({ ok: false, json: async () => ({}) } as Response);
    const failed = renderHook(({ enabled }: { enabled: boolean }) => useUsers({ role: 'Z', enabled }), {
      initialProps: { enabled: true },
    });
    await waitFor(() => expect(failed.result.current.error).toBe('Failed to fetch users'));
    const calls = vi.mocked(fetch).mock.calls.length;
    failed.rerender({ enabled: false });
    failed.rerender({ enabled: true });
    expect(fetch).toHaveBeenCalledTimes(calls);
  });

  it('compare les identifiants, les e-mails absents et les réponses incomplètes', async () => {
    vi.mocked(fetch).mockResolvedValueOnce(ok({ success: true, data: [user('u1', 'a@test.fr'), user('u2', 'b@test.fr')], total: 2 }));
    const { result } = renderHook(() => useUsers());
    await waitFor(() => expect(result.current.users).toHaveLength(2));

    vi.mocked(fetch).mockResolvedValueOnce(ok({ success: true, data: [user('u1', 'a@test.fr'), user('u1', 'a@test.fr')] }));
    await act(async () => {
      result.current.refetch();
    });
    await waitFor(() => expect(result.current.users).toHaveLength(2));
    expect(result.current.total).toBe(0);
    expect(result.current.users[0]?._id).toBe('u1');

    vi.mocked(fetch).mockResolvedValueOnce(ok({ success: true, data: [user('u1')] }));
    await act(async () => {
      result.current.refetch();
    });
    await waitFor(() => expect(result.current.users[0]?.email).toBeUndefined());

    vi.mocked(fetch).mockResolvedValueOnce(ok({ success: false }));
    await act(async () => {
      result.current.refetch();
    });
    await waitFor(() => expect(result.current.error).toBe('Failed to fetch users'));

    vi.mocked(fetch).mockRejectedValueOnce('panne');
    await act(async () => {
      result.current.refetch();
    });
    await waitFor(() => expect(result.current.error).toBe('Erreur inconnue'));
  });
});
