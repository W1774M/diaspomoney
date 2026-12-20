/**
 * useProvidersOptimized (cache, annulation), useInvoiceUsers, useBookingDelete,
 * useAsyncState et useComplaintStats.
 */
import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({ fetchJson: vi.fn(), addSuccess: vi.fn(), addError: vi.fn() }));

vi.mock('@/lib/api/fetchJson', () => ({ fetchJson: h.fetchJson }));
vi.mock('@/components/ui/Notification', () => ({
  useNotificationManager: () => ({ addSuccess: h.addSuccess, addError: h.addError }),
}));

import { useProvidersOptimized } from '@/hooks/api/useProvidersOptimized';
import { useAsyncState } from '@/hooks/_shared/useAsyncState';
import { useBookingDelete } from '@/hooks/bookings/useBookingDelete';
import { useComplaintStats } from '@/hooks/complaints/useComplaintStats';
import { useInvoiceUsers } from '@/hooks/invoices/useInvoiceUsers';
import { useAttachments } from '@/hooks/messaging/useAttachments';
import { useSupportChat } from '@/hooks/messaging/useSupportChat';

const fetchMock = vi.fn();
const respond = (body: unknown, status = 200) => ({ ok: status < 400, status, json: async () => body });

beforeEach(() => {
  vi.clearAllMocks();
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('useProvidersOptimized', () => {
  it('charge avec les filtres renseignés puis sert le cache', async () => {
    const filters = { category: 'HEALTH', city: 'Dakar', specialty: '', minRating: 4 };
    fetchMock.mockResolvedValueOnce(respond({ success: true, data: [{ _id: 'p1' }], pagination: { total: 12 } }));
    const first = renderHook(() => useProvidersOptimized(filters));
    await waitFor(() => expect(first.result.current.providers).toEqual([{ _id: 'p1' }]));
    expect(first.result.current).toMatchObject({ total: 12, hasResults: true, loading: false, error: null });
    expect(fetchMock.mock.calls[0]![0]).toBe('/api/providers?category=HEALTH&city=Dakar&minRating=4');

    await act(() => first.result.current.refetch());
    expect(fetchMock).toHaveBeenCalledTimes(1);

    const second = renderHook(() => useProvidersOptimized(filters));
    await waitFor(() => expect(second.result.current.providers).toEqual([{ _id: 'p1' }]));
    expect(second.result.current.total).toBe(1);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('reprend hasResults de la réponse même sans prestataire', async () => {
    fetchMock.mockResolvedValueOnce(respond({ success: true, providers: [], hasResults: true }));
    const filters = { city: 'Lomé' };
    const { result } = renderHook(() => useProvidersOptimized(filters));
    await waitFor(() => expect(result.current.loading).toBe(false));
    await waitFor(() => expect(result.current.hasResults).toBe(true));
    expect(result.current.total).toBe(0);
  });

  it.each([
    [respond({}, 500), 'Erreur lors de la récupération des prestataires'],
    [respond({ success: false, error: 'Filtre invalide' }), 'Filtre invalide'],
    [respond({ success: false }), 'Erreur inconnue'],
  ])('vide la liste en cas d’erreur %#', async (response, message) => {
    fetchMock.mockResolvedValueOnce(response);
    const filters = { city: `erreur-${message}` };
    const { result } = renderHook(() => useProvidersOptimized(filters));
    await waitFor(() => expect(result.current.error).toBe(message));
    expect(result.current).toMatchObject({ providers: [], total: 0, hasResults: false });
  });

  it('ignore une requête annulée et signale un rejet non Error', async () => {
    const abort = Object.assign(new Error('annulée'), { name: 'AbortError' });
    fetchMock.mockRejectedValueOnce(abort);
    const abortedFilters = { city: 'annulation' };
    const aborted = renderHook(() => useProvidersOptimized(abortedFilters));
    await waitFor(() => expect(aborted.result.current.loading).toBe(false));
    expect(aborted.result.current.error).toBeNull();

    fetchMock.mockRejectedValueOnce('coupure');
    const failedFilters = { city: 'coupure' };
    const failed = renderHook(() => useProvidersOptimized(failedFilters));
    await waitFor(() => expect(failed.result.current.error).toBe('Erreur inconnue'));
  });

  it('annule la requête en cours au démontage', async () => {
    let signal: AbortSignal | undefined;
    fetchMock.mockImplementationOnce((_url: string, init: { signal: AbortSignal }) => {
      signal = init.signal;
      return new Promise(() => {});
    });
    const filters = { city: 'démontage' };
    const { unmount } = renderHook(() => useProvidersOptimized(filters));
    await waitFor(() => expect(signal).toBeDefined());
    unmount();
    expect(signal!.aborted).toBe(true);
  });

  it('ne relance pas la requête quand un objet filtres identique est recréé à chaque rendu', async () => {
    let resolveFetch!: (value: unknown) => void;
    fetchMock.mockImplementationOnce(() => new Promise(resolve => { resolveFetch = resolve; }));
    const { result, rerender } = renderHook(() => useProvidersOptimized({ city: 'inline', specialty: '' }));
    const firstRefetch = result.current.refetch;

    rerender();
    rerender();
    expect(result.current.refetch).toBe(firstRefetch);
    await act(async () => {
      await result.current.refetch();
      await result.current.refetch();
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0]![1].signal.aborted).toBe(false);

    await act(async () => {
      resolveFetch(respond({ success: true, data: [{ _id: 'p-inline' }] }));
    });
    await waitFor(() => expect(result.current.providers).toEqual([{ _id: 'p-inline' }]));
    expect(result.current.loading).toBe(false);
  });

  it('garde le chargement actif quand une requête est remplacée par une plus récente', async () => {
    let resolveSecond!: (value: unknown) => void;
    fetchMock
      .mockImplementationOnce(
        (_url: string, init: { signal: AbortSignal }) =>
          new Promise((_resolve, reject) => {
            init.signal.addEventListener('abort', () => reject(Object.assign(new Error('annulée'), { name: 'AbortError' })));
          }),
      )
      .mockImplementationOnce(() => new Promise(resolve => { resolveSecond = resolve; }));
    const { result, rerender } = renderHook(({ city }) => useProvidersOptimized({ city }), {
      initialProps: { city: 'remplacée-1' },
    });
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));

    rerender({ city: 'remplacée-2' });
    await act(async () => {
      await result.current.refetch();
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[0]![1].signal.aborted).toBe(true);
    expect(fetchMock.mock.calls[1]![0]).toBe('/api/providers?city=remplac%C3%A9e-2');
    expect(result.current.loading).toBe(true);

    await act(async () => {
      resolveSecond(respond({ success: true, data: [{ _id: 'p2' }] }));
    });
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.providers).toEqual([{ _id: 'p2' }]);
  });
});

describe('useInvoiceUsers', () => {
  it('construit les options clients et prestataires', async () => {
    fetchMock
      .mockResolvedValueOnce(
        respond({
          data: [
            { _id: 'c1', name: 'Awa Diallo', email: 'awa@d.fr' },
            { id: 'c2', firstName: 'Bill', lastName: 'Malar' },
            { id: 'c3' },
          ],
        }),
      )
      .mockResolvedValueOnce(
        respond({
          data: [
            { _id: 'p1', name: 'Dr Sow', specialties: ['Cardiologie'], email: 'sow@d.fr' },
            { id: 'p2', firstName: 'Ba', lastName: 'BTP', specialties: [] },
            { id: 'p3' },
          ],
        }),
      );
    const { result } = renderHook(() => useInvoiceUsers());
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual(['/api/users?role=CUSTOMER&limit=100', '/api/providers?limit=100']);
    expect(result.current.customers).toEqual([
      { id: 'c1', name: 'Awa Diallo', email: 'awa@d.fr', label: 'Awa Diallo - awa@d.fr' },
      { id: 'c2', name: 'Bill Malar', email: undefined, label: 'Bill Malar' },
      { id: 'c3', name: 'Client', email: undefined, label: 'Client' },
    ]);
    expect(result.current.providers).toEqual([
      { id: 'p1', name: 'Dr Sow', email: 'sow@d.fr', label: 'Dr Sow - Cardiologie (sow@d.fr)' },
      { id: 'p2', name: 'Ba BTP', email: undefined, label: 'Ba BTP' },
      { id: 'p3', name: 'Prestataire', email: undefined, label: 'Prestataire' },
    ]);
  });

  it('accepte des réponses sans données', async () => {
    fetchMock.mockResolvedValue(respond({}));
    const { result } = renderHook(() => useInvoiceUsers());
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current).toMatchObject({ customers: [], providers: [], error: null });
  });

  it('signale l’échec du chargement des clients ou des prestataires', async () => {
    fetchMock.mockResolvedValueOnce(respond({}, 500));
    const { result } = renderHook(() => useInvoiceUsers());
    await waitFor(() => expect(result.current.error).toBe('Erreur lors de la récupération des clients'));

    fetchMock.mockResolvedValueOnce(respond({ data: [] })).mockResolvedValueOnce(respond({}, 500));
    await act(() => result.current.refetch());
    expect(result.current.error).toBe('Erreur lors de la récupération des prestataires');

    fetchMock.mockRejectedValueOnce('coupure');
    await act(() => result.current.refetch());
    expect(result.current.error).toBe('Erreur inconnue');
  });
});

describe('useBookingDelete', () => {
  it('supprime la réservation et renvoie le détail', async () => {
    const deleted = { booking: true, transaction: true, invoice: false, stripePaymentIntent: false };
    h.fetchJson.mockResolvedValueOnce({ success: true, deleted });
    const { result } = renderHook(() => useBookingDelete());
    let response: unknown;
    await act(async () => {
      response = await result.current.deleteBooking('b/1');
    });
    expect(response).toEqual({ success: true, deleted });
    expect(h.fetchJson).toHaveBeenCalledWith('/api/bookings/b%2F1/delete', { method: 'DELETE' });
    expect(result.current).toMatchObject({ isLoading: false, loading: false, error: null });
  });

  it('propage les échecs', async () => {
    const { result } = renderHook(() => useBookingDelete());
    h.fetchJson
      .mockResolvedValueOnce({ success: false, error: 'Réservation payée' })
      .mockResolvedValueOnce({ success: false })
      .mockRejectedValueOnce('coupure');
    for (const message of ['Réservation payée', 'Erreur inconnue']) {
      await act(async () => {
        await expect(result.current.deleteBooking('b1')).rejects.toThrow(message);
      });
      expect(result.current.error).toBe(message);
    }
    await act(async () => {
      await expect(result.current.deleteBooking('b1')).rejects.toBe('coupure');
    });
    expect(result.current.error).toBe('Erreur inconnue');
  });
});

describe('useAsyncState', () => {
  it('exécute une tâche, garde son résultat puis réinitialise', async () => {
    const { result } = renderHook(() => useAsyncState<number>(1));
    let value: unknown;
    await act(async () => {
      value = await result.current.run(async () => 42);
    });
    expect(value).toBe(42);
    expect(result.current).toMatchObject({ data: 42, error: null, isLoading: false });

    await act(async () => {
      value = await result.current.run(async () => {
        throw new Error('échec');
      });
    });
    expect(value).toBeNull();
    expect(result.current.error).toBe('échec');

    await act(() => result.current.run(() => Promise.reject('coupure')));
    expect(result.current.error).toBe('Erreur inconnue');

    act(() => result.current.reset());
    expect(result.current).toMatchObject({ data: 1, error: null, isLoading: false });
  });

  it('part de null par défaut', () => {
    expect(renderHook(() => useAsyncState()).result.current.data).toBeNull();
  });
});

describe('useAttachments', () => {
  it('cherche les pièces jointes avec les filtres renseignés', async () => {
    const { result } = renderHook(() => useAttachments());
    fetchMock.mockResolvedValueOnce(respond({ success: true, attachments: [{ id: 'a1' }, { id: 'a2' }] }));
    let found: unknown;
    await act(async () => {
      found = await result.current.fetchAttachments('u1', { conversationId: 'c1', messageId: 'm1', type: 'image', search: 'reçu' });
    });
    expect(found).toEqual({ attachments: [{ id: 'a1' }, { id: 'a2' }], total: 2 });
    expect(fetchMock).toHaveBeenCalledWith('/api/messaging/attachments?conversationId=c1&messageId=m1&type=image&search=re%C3%A7u');
    expect(result.current.attachments).toHaveLength(2);

    fetchMock.mockResolvedValueOnce(respond({ success: true, attachments: [] }));
    await act(() => result.current.fetchAttachments('u1'));
    expect(fetchMock).toHaveBeenLastCalledWith('/api/messaging/attachments?');
  });

  it.each([
    [respond({}, 500), 'Erreur lors de la récupération des pièces jointes'],
    [respond({ success: false, error: 'Accès refusé' }), 'Accès refusé'],
    [respond({ success: true }), 'Erreur inconnue'],
  ])('renvoie une liste vide en cas d’erreur %#', async (response, message) => {
    const { result } = renderHook(() => useAttachments());
    fetchMock.mockResolvedValueOnce(response);
    let found: unknown;
    await act(async () => {
      found = await result.current.fetchAttachments('u1');
    });
    expect(found).toEqual({ attachments: [], total: 0 });
    expect(result.current.error).toBe(message);
    expect(h.addError).toHaveBeenCalledWith('Erreur lors de la récupération des pièces jointes');
  });

  it('supprime une pièce jointe de la liste', async () => {
    const { result } = renderHook(() => useAttachments());
    fetchMock.mockResolvedValueOnce(respond({ success: true, attachments: [{ id: 'a1' }, { id: 'a2' }] }));
    await act(() => result.current.fetchAttachments('u1'));

    fetchMock.mockResolvedValueOnce(respond({ success: true }));
    await act(() => result.current.deleteAttachment('a1', 'u1'));
    expect(fetchMock).toHaveBeenLastCalledWith('/api/messaging/attachments?id=a1', { method: 'DELETE' });
    expect(result.current.attachments).toEqual([{ id: 'a2' }]);
    expect(h.addSuccess).toHaveBeenCalledWith('Pièce jointe supprimée');
  });

  it.each([
    [respond({}, 404), 'Erreur lors de la suppression de la pièce jointe'],
    [respond({ success: false, error: 'Verrouillée' }), 'Verrouillée'],
    [respond({ success: false }), 'Erreur inconnue'],
  ])('propage l’échec de suppression %#', async (response, message) => {
    const { result } = renderHook(() => useAttachments());
    fetchMock.mockResolvedValueOnce(response);
    await act(async () => {
      await expect(result.current.deleteAttachment('a1', 'u1')).rejects.toThrow(message);
    });
    expect(result.current.error).toBe(message);
    expect(h.addError).toHaveBeenCalledWith('Erreur lors de la suppression de la pièce jointe');
  });

  it('affiche une erreur inconnue pour un rejet non Error', async () => {
    const { result } = renderHook(() => useAttachments());
    fetchMock.mockRejectedValueOnce('coupure').mockRejectedValueOnce('coupure');
    await act(() => result.current.fetchAttachments('u1'));
    expect(result.current.error).toBe('Erreur inconnue');
    await act(async () => {
      await expect(result.current.deleteAttachment('a1', 'u1')).rejects.toBe('coupure');
    });
    expect(result.current.error).toBe('Erreur inconnue');
  });
});

describe('useSupportChat', () => {
  it('charge les messages et le ticket', async () => {
    const { result } = renderHook(() => useSupportChat());
    fetchMock.mockResolvedValueOnce(
      respond({
        success: true,
        messages: [
          { id: 'm1', text: 'Bonjour', sender: 'user', timestamp: '2026-12-13T10:00:00Z', attachments: ['f1'] },
          { id: 'm2', text: 'Comment aider ?', sender: 'agent', timestamp: '2026-12-13T10:01:00Z' },
        ],
        ticket: { id: 't1', status: 'OPEN', priority: 'HIGH' },
      }),
    );
    await act(() => result.current.fetchSupportChat('u1'));
    expect(result.current.messages).toEqual([
      { id: 'm1', text: 'Bonjour', senderId: 'user', timestamp: new Date('2026-12-13T10:00:00Z'), attachments: ['f1'], read: false },
      { id: 'm2', text: 'Comment aider ?', senderId: 'support', timestamp: new Date('2026-12-13T10:01:00Z'), attachments: [], read: false },
    ]);
    expect(result.current.ticket).toEqual({ id: 't1', status: 'OPEN', priority: 'HIGH' });

    fetchMock.mockResolvedValueOnce(respond({ success: true }));
    await act(() => result.current.fetchSupportChat('u1'));
    expect(result.current).toMatchObject({ messages: [], ticket: null, loading: false });
  });

  it.each([
    [respond({}, 500), 'Erreur lors de la récupération du chat de support'],
    [respond({ success: false, error: 'Ticket fermé' }), 'Ticket fermé'],
    [respond({ success: false }), 'Erreur inconnue'],
  ])('signale l’erreur de chargement %#', async (response, message) => {
    const { result } = renderHook(() => useSupportChat());
    fetchMock.mockResolvedValueOnce(response);
    await act(() => result.current.fetchSupportChat('u1'));
    expect(result.current.error).toBe(message);
    expect(h.addError).toHaveBeenCalledWith('Erreur lors de la récupération du chat de support');
  });

  it('envoie un message et l’ajoute à la conversation', async () => {
    const { result } = renderHook(() => useSupportChat());
    fetchMock.mockResolvedValueOnce(respond({ success: true, message: { id: 'm3', text: 'Merci', timestamp: '2026-12-13T10:02:00Z' } }));
    let sent: unknown;
    await act(async () => {
      sent = await result.current.sendSupportMessage('u1', 'Merci');
    });
    expect(sent).toEqual({ id: 'm3', text: 'Merci', senderId: 'user', timestamp: new Date('2026-12-13T10:02:00Z'), attachments: [], read: false });
    expect(JSON.parse(fetchMock.mock.calls[0]![1].body)).toEqual({ text: 'Merci', attachments: [] });
    expect(result.current.messages).toHaveLength(1);
    expect(h.addSuccess).toHaveBeenCalledWith('Message envoyé');

    fetchMock.mockResolvedValueOnce(respond({ success: true, message: { id: 'm4', text: 'PJ', timestamp: '2026-12-13T10:03:00Z', attachments: ['f2'] } }));
    await act(() => result.current.sendSupportMessage('u1', 'PJ', ['f2']));
    expect(JSON.parse(fetchMock.mock.calls[1]![1].body)).toEqual({ text: 'PJ', attachments: ['f2'] });
    expect(result.current.messages[1]?.attachments).toEqual(['f2']);
  });

  it.each([
    [respond({}, 500), "Erreur lors de l'envoi du message"],
    [respond({ success: false, error: 'Message vide' }), 'Message vide'],
    [respond({ success: true }), 'Erreur inconnue'],
  ])('propage l’échec d’envoi %#', async (response, message) => {
    const { result } = renderHook(() => useSupportChat());
    fetchMock.mockResolvedValueOnce(response);
    await act(async () => {
      await expect(result.current.sendSupportMessage('u1', 'x')).rejects.toThrow(message);
    });
    expect(result.current.error).toBe(message);
    expect(h.addError).toHaveBeenCalledWith("Erreur lors de l'envoi du message");
  });

  it('affiche une erreur inconnue pour un rejet non Error', async () => {
    const { result } = renderHook(() => useSupportChat());
    fetchMock.mockRejectedValueOnce('coupure').mockRejectedValueOnce('coupure');
    await act(() => result.current.fetchSupportChat('u1'));
    expect(result.current.error).toBe('Erreur inconnue');
    await act(async () => {
      await expect(result.current.sendSupportMessage('u1', 'x')).rejects.toBe('coupure');
    });
    expect(result.current.error).toBe('Erreur inconnue');
  });
});

describe('useComplaintStats', () => {
  it('compte les réclamations par statut', () => {
    const { result } = renderHook(() =>
      useComplaintStats(
        ['OPEN', 'OPEN', 'IN_PROGRESS', 'RESOLVED', 'CLOSED', 'CLOSED', 'CLOSED'].map((status) => ({ status })) as never,
      ),
    );
    expect(result.current).toEqual({
      totalComplaints: 7,
      openComplaints: 2,
      inProgressComplaints: 1,
      resolvedComplaints: 1,
      closedComplaints: 3,
    });
    expect(renderHook(() => useComplaintStats(undefined as never)).result.current.totalComplaints).toBe(0);
  });
});
