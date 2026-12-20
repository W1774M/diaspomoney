/**
 * Plannings coss, statistiques (personnelles, plateforme, utilisateurs, client, services),
 * reçus de paiement, suppression d'utilisateur et génération de lien de paiement.
 */
import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
  addSuccess: vi.fn(),
  addError: vi.fn(),
  fetchJson: vi.fn(),
  captureException: vi.fn(),
}));

vi.mock('@sentry/nextjs', () => ({ captureException: h.captureException }));

vi.mock('@/components/ui/Notification', () => ({
  useNotificationManager: () => ({ addSuccess: h.addSuccess, addError: h.addError }),
}));
vi.mock('@/lib/api/fetchJson', () => ({ fetchJson: h.fetchJson }));
vi.mock('@/lib/logger', () => ({
  logger: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

import { useSchedules } from '@/hooks/availabilities/useSchedules';
import { useBooking } from '@/hooks/bookings/useBooking';
import { useBookingGeneratePaymentLink } from '@/hooks/bookings/useBookingGeneratePaymentLink';
import { usePaymentMethodCreate } from '@/hooks/payments/usePaymentMethodCreate';
import { usePaymentReceipts } from '@/hooks/payments/usePaymentReceipts';
import { useServiceStats } from '@/hooks/services/useServiceStats';
import { useCustomerStats } from '@/hooks/statistics/useCustomerStats';
import { usePlatformStatistics } from '@/hooks/statistics/usePlatformStatistics';
import { useStatistics } from '@/hooks/statistics/useStatistics';
import { useUserActions } from '@/hooks/users/useUserActions';
import { useUserStatistics } from '@/hooks/users/useUserStatistics';

const fetchMock = vi.fn();
const respond = (body: unknown, status = 200) => ({ ok: status < 400, status, json: async () => body });
const brokenJson = (status: number) => ({
  ok: status < 400,
  status,
  json: async () => {
    throw new Error('corps vide');
  },
});

beforeEach(() => {
  vi.clearAllMocks();
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('useSchedules', () => {
  const schedule = { id: 'sc1', name: 'Semaine', timeZone: 'Africa/Dakar', isDefault: false, rules: [{ day: 1 }], overrides: [] };
  const listed = (data: unknown[] = [schedule]) => respond({ success: true, data });

  it('charge les plannings au montage', async () => {
    fetchMock.mockResolvedValueOnce(listed());
    const { result } = renderHook(() => useSchedules());
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.schedules).toEqual([schedule]);
    expect(fetchMock).toHaveBeenCalledWith('/api/scheduling/schedules', { cache: 'no-store' });

    fetchMock.mockResolvedValueOnce(respond({ success: true }));
    await act(() => result.current.refresh());
    expect(result.current.schedules).toEqual([]);
  });

  it.each([
    [respond({ error: 'coss absent' }, 503), 'COSS_NOT_CONFIGURED', 'coss absent'],
    [brokenJson(503), 'COSS_NOT_CONFIGURED', 'Scheduling coss non configuré'],
    [respond({ error: 'Interdit' }, 403), 'GENERIC', 'Interdit'],
    [respond({ success: false }), 'GENERIC', 'Impossible de charger les plannings'],
  ])('signale l’erreur de chargement %#', async (response, code, message) => {
    fetchMock.mockResolvedValueOnce(response);
    const { result } = renderHook(() => useSchedules());
    await waitFor(() => expect(result.current.errorCode).toBe(code));
    expect(result.current.error).toBe(message);
    expect(result.current.schedules).toEqual([]);
  });

  it('signale une panne réseau', async () => {
    fetchMock.mockRejectedValueOnce(new Error('réseau'));
    const { result } = renderHook(() => useSchedules());
    await waitFor(() => expect(result.current.errorCode).toBe('GENERIC'));
    expect(result.current.error).toBe('Impossible de charger les plannings');
  });

  it('crée, met à jour, supprime puis recharge', async () => {
    fetchMock.mockResolvedValueOnce(listed());
    const { result } = renderHook(() => useSchedules());
    await waitFor(() => expect(result.current.loading).toBe(false));

    fetchMock.mockResolvedValueOnce(respond({ success: true, data: { id: 'sc2' } })).mockResolvedValueOnce(listed());
    let created: unknown;
    await act(async () => {
      created = await result.current.createSchedule();
    });
    expect(created).toEqual({ id: 'sc2' });
    expect(fetchMock).toHaveBeenNthCalledWith(2, '/api/scheduling/schedules', expect.objectContaining({ method: 'POST', body: '{}' }));

    fetchMock.mockResolvedValueOnce(respond({ success: true, data: { id: 'sc1', name: 'Week-end' } })).mockResolvedValueOnce(listed());
    let updated: unknown;
    await act(async () => {
      updated = await result.current.updateSchedule('sc1', { ...schedule, name: 'Week-end' } as never);
    });
    expect(updated).toEqual({ id: 'sc1', name: 'Week-end' });
    expect(fetchMock).toHaveBeenNthCalledWith(4, '/api/scheduling/schedules/sc1', expect.objectContaining({ method: 'PUT' }));

    fetchMock.mockResolvedValueOnce(respond({ success: true })).mockResolvedValueOnce(listed([]));
    let deleted: unknown;
    await act(async () => {
      deleted = await result.current.deleteSchedule('sc1');
    });
    expect(deleted).toBe(true);
    expect(result.current.schedules).toEqual([]);
  });

  it('refuse et signale les écritures en échec', async () => {
    fetchMock.mockResolvedValueOnce(listed());
    const { result } = renderHook(() => useSchedules());
    await waitFor(() => expect(result.current.loading).toBe(false));

    fetchMock.mockResolvedValueOnce(respond({ error: 'Nom requis' }, 400));
    await act(async () => {
      expect(await result.current.createSchedule({ name: '' })).toBeNull();
    });
    expect(result.current.error).toBe('Nom requis');

    fetchMock.mockResolvedValueOnce(brokenJson(500));
    await act(async () => {
      expect(await result.current.createSchedule()).toBeNull();
    });
    expect(result.current.error).toBe('Création impossible');

    fetchMock.mockResolvedValueOnce(respond({ success: false }));
    await act(async () => {
      expect(await result.current.updateSchedule('sc1', schedule as never)).toBeNull();
    });
    expect(result.current.error).toBe('Mise à jour impossible');

    fetchMock.mockResolvedValueOnce(respond({ error: 'Planning utilisé' }, 409));
    await act(async () => {
      expect(await result.current.updateSchedule('sc1', schedule as never)).toBeNull();
    });
    expect(result.current.error).toBe('Planning utilisé');

    fetchMock.mockResolvedValueOnce(brokenJson(500));
    await act(async () => {
      expect(await result.current.updateSchedule('sc1', schedule as never)).toBeNull();
    });
    expect(result.current.error).toBe('Mise à jour impossible');

    fetchMock.mockResolvedValueOnce(brokenJson(500));
    await act(async () => {
      expect(await result.current.deleteSchedule('sc1')).toBe(false);
    });

    fetchMock.mockResolvedValueOnce(respond({ success: false }));
    await act(async () => {
      expect(await result.current.deleteSchedule('sc1')).toBe(false);
    });
    expect(result.current.error).toBe('Suppression impossible');

    fetchMock.mockResolvedValueOnce(respond({ error: 'Planning par défaut' }, 400));
    await act(async () => {
      expect(await result.current.deleteSchedule('sc1')).toBe(false);
    });
    expect(result.current.error).toBe('Planning par défaut');
  });

  it('définit un planning par défaut en reprenant ses règles', async () => {
    fetchMock.mockResolvedValueOnce(listed());
    const { result } = renderHook(() => useSchedules());
    await waitFor(() => expect(result.current.loading).toBe(false));

    await act(async () => {
      expect(await result.current.setAsDefault('absent')).toBeNull();
    });

    fetchMock.mockResolvedValueOnce(respond({ success: true, data: { ...schedule, isDefault: true } })).mockResolvedValueOnce(listed());
    await act(() => result.current.setAsDefault('sc1'));
    expect(JSON.parse(fetchMock.mock.calls[1]![1].body)).toEqual({
      name: 'Semaine',
      timeZone: 'Africa/Dakar',
      isDefault: true,
      rules: [{ day: 1 }],
      overrides: [],
    });
  });
});

describe('useServiceStats', () => {
  it('compte prestataires actifs, spécialités et services distincts', () => {
    const { result } = renderHook(() =>
      useServiceStats([
        { status: 'ACTIVE', specialty: 'Cardiologie', selectedServices: ['Bilan ', 'Consultation'] },
        { status: 'PENDING', specialty: 'Maçonnerie', selectedServices: 'Devis, Bilan' },
        { status: 'ACTIVE', specialty: 'Cardiologie', selectedServices: '' },
        { status: 'ACTIVE', selectedServices: 12 },
        { status: 'INACTIVE' },
      ] as never),
    );
    expect(result.current).toEqual({
      totalProviders: 5,
      activeProviders: 3,
      specialties: ['Cardiologie', 'Maçonnerie'],
      services: ['Bilan', 'Consultation', 'Devis'],
    });
  });

  it('accepte une liste absente', () => {
    expect(renderHook(() => useServiceStats(undefined as never)).result.current.totalProviders).toBe(0);
  });
});

const personal = {
  bookings: { total: 5, active: 2, completed: 3, totalSpent: 150, averageBasketValue: 50 },
  budget: {
    monthly: { amount: 100, period: { start: '2026-12-01', end: '2026-12-31' } },
    annual: { amount: 1200, period: { start: '2026-01-01', end: '2026-12-31' } },
  },
  services: { mostUsed: [{ name: 'Bilan', lastUsed: '2026-12-10' }] },
  savings: { breakdown: [{ amount: 5, date: '2026-12-05' }] },
  providers: {
    favorites: [
      { providerId: 'p1', providerName: 'Dr Sow', rating: 4.8, orderCount: 3, lastOrderDate: '2026-12-01' },
      { providerId: 'p2', providerName: 'Ba BTP', lastOrderDate: '2026-11-01' },
      { providerId: 'p3', providerName: 'Cours+', rating: 4, orderCount: 1, lastOrderDate: '2026-10-01' },
      { providerId: 'p4', providerName: 'Quatrième', lastOrderDate: '2026-09-01' },
    ],
  },
  period: { start: '2026-01-01', end: '2026-12-31' },
};

describe('useStatistics', () => {
  it('convertit toutes les dates des statistiques personnelles', async () => {
    const { result } = renderHook(() => useStatistics());
    fetchMock.mockResolvedValueOnce(respond({ success: true, statistics: personal }));
    await act(() => result.current.fetchStatistics());
    const stats = result.current.statistics!;
    expect(fetchMock).toHaveBeenCalledWith('/api/statistics/personal');
    expect(stats.budget.monthly.period.start).toEqual(new Date('2026-12-01'));
    expect(stats.budget.annual.period.end).toEqual(new Date('2026-12-31'));
    expect(stats.services.mostUsed[0]!.lastUsed).toEqual(new Date('2026-12-10'));
    expect(stats.savings.breakdown[0]!.date).toEqual(new Date('2026-12-05'));
    expect(stats.providers.favorites[0]!.lastOrderDate).toEqual(new Date('2026-12-01'));
    expect(stats.period.start).toEqual(new Date('2026-01-01'));
    expect(result.current.loading).toBe(false);
  });

  it.each([
    [respond({}, 500), 'Erreur lors de la récupération des statistiques'],
    [respond({ success: false, error: 'Session expirée' }), 'Session expirée'],
    [respond({ success: true }), 'Erreur inconnue'],
  ])('signale l’erreur %#', async (response, message) => {
    const { result } = renderHook(() => useStatistics());
    fetchMock.mockResolvedValueOnce(response);
    await act(() => result.current.fetchStatistics());
    expect(result.current.error).toBe(message);
  });

  it('affiche une erreur inconnue pour un rejet non Error', async () => {
    const { result } = renderHook(() => useStatistics());
    fetchMock.mockRejectedValueOnce('coupure');
    await act(() => result.current.fetchStatistics());
    expect(result.current.error).toBe('Erreur inconnue');
  });
});

describe('useCustomerStats', () => {
  it('reste nul désactivé ou sans utilisateur', () => {
    expect(renderHook(() => useCustomerStats({ enabled: false, userId: 'u1' })).result.current).toBeNull();
    expect(renderHook(() => useCustomerStats({ enabled: true })).result.current).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('charge les statistiques et garde trois favoris', async () => {
    fetchMock.mockResolvedValueOnce(respond({ success: true, statistics: personal }));
    const { result } = renderHook(() => useCustomerStats({ enabled: true, userId: 'u1' }));
    expect(result.current).toEqual({
      totalBookings: 0,
      activeOrders: 0,
      completedOrders: 0,
      totalSpent: 0,
      averageBasketValue: 0,
      favoriteProviders: [],
    });
    await waitFor(() => expect(result.current?.totalBookings).toBe(5));
    expect(result.current).toEqual({
      totalBookings: 5,
      activeOrders: 2,
      completedOrders: 3,
      totalSpent: 150,
      averageBasketValue: 50,
      favoriteProviders: [
        { id: 'p1', name: 'Dr Sow', rating: 4.8, count: 3 },
        { id: 'p2', name: 'Ba BTP', rating: 0, count: 0 },
        { id: 'p3', name: 'Cours+', rating: 4, count: 1 },
      ],
    });
  });

  it('met des zéros quand les statistiques sont vides', async () => {
    fetchMock.mockResolvedValueOnce(
      respond({
        success: true,
        statistics: { ...personal, bookings: undefined, providers: { favorites: [] } },
      }),
    );
    const { result } = renderHook(() => useCustomerStats({ enabled: true, userId: 'u1' }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(result.current).toMatchObject({ totalBookings: 0, totalSpent: 0, favoriteProviders: [] }));
  });
});

describe('usePlatformStatistics et useUserStatistics', () => {
  it('chargent leurs statistiques au montage', async () => {
    fetchMock.mockImplementation(async (url: string) =>
      respond({ success: true, statistics: { source: url } }),
    );
    const platform = renderHook(() => usePlatformStatistics());
    const users = renderHook(() => useUserStatistics());
    await waitFor(() => expect(platform.result.current.statistics).toEqual({ source: '/api/statistics/platform' }));
    await waitFor(() => expect(users.result.current.statistics).toEqual({ source: '/api/statistics/users' }));
    expect(platform.result.current.loading).toBe(false);
    expect(users.result.current.loading).toBe(false);
  });

  it.each([
    [respond({ error: 'Réservé aux admins' }, 403), 'Réservé aux admins'],
    [brokenJson(500), 'Erreur lors de la récupération des statistiques'],
    [respond({ success: true }), 'Format de données invalide'],
  ])('signalent l’erreur %#', async (response, message) => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    fetchMock.mockResolvedValue(response);
    const platform = renderHook(() => usePlatformStatistics());
    const users = renderHook(() => useUserStatistics());
    await waitFor(() => expect(platform.result.current.error).toBe(message));
    await waitFor(() => expect(users.result.current.error).toBe(message));
    consoleError.mockRestore();
  });

  it('affichent une erreur inconnue pour un rejet non Error, et rechargent', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    fetchMock.mockRejectedValue('coupure');
    const platform = renderHook(() => usePlatformStatistics());
    const users = renderHook(() => useUserStatistics());
    await waitFor(() => expect(platform.result.current.error).toBe('Erreur inconnue'));
    await waitFor(() => expect(users.result.current.error).toBe('Erreur inconnue'));

    fetchMock.mockResolvedValue(respond({ success: true, statistics: { totalUsers: 3 } }));
    await act(() => platform.result.current.refetch());
    await act(() => users.result.current.refetch());
    expect(platform.result.current.error).toBeNull();
    expect(users.result.current.statistics).toEqual({ totalUsers: 3 });
    consoleError.mockRestore();
  });
});

describe('usePaymentReceipts', () => {
  it('charge les reçus', async () => {
    fetchMock.mockResolvedValueOnce(respond({ success: true, receipts: [{ id: 'r1' }] }));
    const { result } = renderHook(() => usePaymentReceipts());
    await waitFor(() => expect(result.current.receipts).toEqual([{ id: 'r1' }]));
    expect(result.current.loading).toBe(false);
  });

  it.each([
    [respond({ error: 'Session expirée' }, 401), 'Session expirée'],
    [brokenJson(500), 'Erreur lors du chargement des reçus'],
    [respond({ success: false, error: 'Indisponible' }), 'Indisponible'],
    [respond({ success: true }), 'Format de réponse invalide'],
  ])('vide la liste et notifie l’erreur %#', async (response, message) => {
    fetchMock.mockResolvedValueOnce(response);
    const { result } = renderHook(() => usePaymentReceipts());
    await waitFor(() => expect(result.current.error).toBe(message));
    expect(result.current.receipts).toEqual([]);
    expect(h.addError).toHaveBeenCalledWith(message);
  });

  it('affiche une erreur inconnue pour un rejet non Error', async () => {
    fetchMock.mockRejectedValueOnce('coupure');
    const { result } = renderHook(() => usePaymentReceipts());
    await waitFor(() => expect(result.current.error).toBe('Erreur inconnue'));
  });
});

describe('useUserActions', () => {
  it('supprime l’utilisateur, notifie et rappelle le callback', async () => {
    const onSuccess = vi.fn();
    const { result } = renderHook(() => useUserActions(onSuccess));
    fetchMock.mockResolvedValueOnce(respond({ message: 'Compte anonymisé' }));
    let ok: unknown;
    await act(async () => {
      ok = await result.current.deleteUser('u1');
    });
    expect(ok).toBe(true);
    expect(fetchMock).toHaveBeenCalledWith('/api/users/u1', expect.objectContaining({ method: 'DELETE' }));
    expect(h.addSuccess).toHaveBeenCalledWith('Compte anonymisé', 5000);
    expect(onSuccess).toHaveBeenCalled();
    expect(result.current.isDeleting).toBe(false);
  });

  it('utilise le message par défaut sans callback', async () => {
    const { result } = renderHook(() => useUserActions());
    fetchMock.mockResolvedValueOnce(respond({}));
    await act(() => result.current.deleteUser('u1'));
    expect(h.addSuccess).toHaveBeenCalledWith('Utilisateur supprimé avec succès (anonymisé conformément au RGPD)', 5000);
  });

  it.each([
    [respond({ error: 'Dernier admin' }, 409), 'Dernier admin'],
    [brokenJson(500), "Erreur lors de la suppression de l'utilisateur"],
  ])('notifie l’échec %#', async (response, message) => {
    const { result } = renderHook(() => useUserActions());
    fetchMock.mockResolvedValueOnce(response);
    let ok: unknown;
    await act(async () => {
      ok = await result.current.deleteUser('u1');
    });
    expect(ok).toBe(false);
    expect(h.addError).toHaveBeenCalledWith(message, 5000);
  });

  it('notifie un rejet non Error', async () => {
    const { result } = renderHook(() => useUserActions());
    fetchMock.mockRejectedValueOnce('coupure');
    await act(() => result.current.deleteUser('u1'));
    expect(h.addError).toHaveBeenCalledWith("Erreur lors de la suppression de l'utilisateur", 5000);
  });
});

describe('usePaymentMethodCreate', () => {
  const card = { cardNumber: '4242 4242 4242 4242', cardholderName: 'Awa', expiryMonth: '09', expiryYear: '2030', cvv: '123', isDefault: true };
  const paypal = { email: 'awa@d.fr', password: 'secret', isDefault: false };

  it('ajoute une carte au format attendu par l’API', async () => {
    const { result } = renderHook(() => usePaymentMethodCreate());
    fetchMock.mockResolvedValueOnce(respond({ success: true, method: { id: 'pm1' } }));
    let method: unknown;
    await act(async () => {
      method = await result.current.createCard(card);
    });
    expect(method).toEqual({ id: 'pm1' });
    expect(JSON.parse(fetchMock.mock.calls[0]![1].body)).toEqual({
      type: 'card',
      cardNumber: '4242424242424242',
      cardholderName: 'Awa',
      expiryMonth: 9,
      expiryYear: 2030,
      cvv: '123',
      isDefault: true,
    });
    expect(h.addSuccess).toHaveBeenCalledWith('Carte bancaire ajoutée avec succès !');
  });

  it('ajoute un compte PayPal', async () => {
    const { result } = renderHook(() => usePaymentMethodCreate());
    fetchMock.mockResolvedValueOnce(respond({ success: true, method: { id: 'pp1' } }));
    let method: unknown;
    await act(async () => {
      method = await result.current.createPayPal(paypal);
    });
    expect(method).toEqual({ id: 'pp1' });
    expect(JSON.parse(fetchMock.mock.calls[0]![1].body)).toEqual({ type: 'paypal', ...paypal });
    expect(h.addSuccess).toHaveBeenCalledWith('Compte PayPal ajouté avec succès !');
  });

  it.each([
    ['createCard', respond({ error: 'Carte expirée' }, 400), 'Carte expirée', false],
    ['createCard', brokenJson(400), 'Données de carte invalides', false],
    ['createCard', respond({}, 401), 'Non autorisé', false],
    ['createCard', respond({}, 502), "Erreur lors de l'ajout de la carte", true],
    ['createCard', respond({ success: false, error: 'Refusée' }), 'Refusée', false],
    ['createCard', respond({ success: true }), 'Données invalides reçues du serveur', false],
    ['createPayPal', respond({ error: 'Compte bloqué' }, 400), 'Compte bloqué', false],
    ['createPayPal', brokenJson(400), 'Données PayPal invalides', false],
    ['createPayPal', respond({}, 401), 'Non autorisé', false],
    ['createPayPal', respond({}, 500), "Erreur lors de l'ajout du compte PayPal", true],
    ['createPayPal', respond({ success: false }), 'Données invalides reçues du serveur', false],
  ] as const)('%s renvoie null et notifie l’erreur %#', async (action, response, message, reported) => {
    const { result } = renderHook(() => usePaymentMethodCreate());
    fetchMock.mockResolvedValueOnce(response);
    let method: unknown = 'non nul';
    await act(async () => {
      method = action === 'createCard' ? await result.current.createCard(card) : await result.current.createPayPal(paypal);
    });
    expect(method).toBeNull();
    expect(result.current.error).toBe(message);
    expect(h.addError).toHaveBeenCalledWith(message);
    expect(h.captureException).toHaveBeenCalledTimes(reported ? 1 : 0);
  });

  it('remonte les pannes réseau des deux formulaires', async () => {
    const { result } = renderHook(() => usePaymentMethodCreate());
    fetchMock
      .mockRejectedValueOnce(new Error('réseau'))
      .mockRejectedValueOnce('coupure')
      .mockRejectedValueOnce(new Error('réseau'))
      .mockRejectedValueOnce('coupure');
    await act(() => result.current.createCard(card));
    expect(result.current.error).toBe('réseau');
    await act(() => result.current.createCard(card));
    expect(result.current.error).toBe('Erreur inconnue');
    await act(() => result.current.createPayPal(paypal));
    await act(() => result.current.createPayPal(paypal));
    expect(h.addError.mock.calls.map(([message]) => message)).toEqual([
      "Erreur lors de l'ajout de la carte",
      "Erreur lors de l'ajout de la carte",
      "Erreur lors de l'ajout du compte PayPal",
      "Erreur lors de l'ajout du compte PayPal",
    ]);
    expect(h.captureException).toHaveBeenCalledTimes(4);
    expect(result.current.loading).toBe(false);
  });
});

describe('useBooking', () => {
  it('ne charge rien sans identifiant', async () => {
    const { result } = renderHook(() => useBooking(undefined));
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.booking).toBeNull();
    await act(async () => {
      expect(await result.current.updateStatus('CONFIRMED')).toBe(false);
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('charge la réservation puis met à jour son statut', async () => {
    fetchMock.mockResolvedValueOnce(respond({ success: true, booking: { id: 'b 1', status: 'PENDING' } }));
    const { result } = renderHook(() => useBooking('b 1'));
    await waitFor(() => expect(result.current.booking).toEqual({ id: 'b 1', status: 'PENDING' }));
    expect(fetchMock).toHaveBeenCalledWith('/api/bookings/b%201', expect.objectContaining({ cache: 'no-store' }));

    await act(async () => {
      expect(await result.current.updateStatus('PENDING')).toBe(false);
    });

    fetchMock.mockResolvedValueOnce(respond({ success: true, booking: { id: 'b 1', status: 'CONFIRMED' } }));
    await act(async () => {
      expect(await result.current.updateStatus('CONFIRMED')).toBe(true);
    });
    expect(result.current.booking?.status).toBe('CONFIRMED');
    expect(fetchMock).toHaveBeenLastCalledWith('/api/bookings/b%201', expect.objectContaining({ method: 'PUT', body: '{"status":"CONFIRMED"}' }));
    expect(result.current.isUpdating).toBe(false);
  });

  it.each([
    [respond({ error: 'Annulée' }, 404), 'Annulée', false],
    [brokenJson(404), 'Réservation non trouvée', false],
    [respond({ error: 'Base indisponible' }, 503), 'Base indisponible', true],
    [brokenJson(500), 'Erreur lors de la récupération de la réservation', true],
    [respond({ success: true }), 'Données invalides reçues du serveur', false],
  ])('signale l’erreur de chargement %#', async (response, message, reported) => {
    fetchMock.mockResolvedValueOnce(response);
    const { result } = renderHook(() => useBooking('b1'));
    await waitFor(() => expect(result.current.error).toBe(message));
    expect(result.current.booking).toBeNull();
    expect(h.captureException).toHaveBeenCalledTimes(reported ? 1 : 0);
  });

  it('remonte une panne réseau au chargement', async () => {
    fetchMock.mockRejectedValueOnce(new Error('réseau'));
    const { result } = renderHook(() => useBooking('b1'));
    await waitFor(() => expect(result.current.error).toBe('réseau'));

    fetchMock.mockRejectedValueOnce('coupure');
    await act(() => result.current.refetch());
    expect(result.current.error).toBe('Erreur inconnue');
    expect(h.captureException).toHaveBeenCalledTimes(2);
  });

  it.each([
    [{ ok: false, status: 409, statusText: 'Conflict', json: async () => ({ error: 'Déjà terminée' }) }, 'Déjà terminée'],
    [{ ok: false, status: 500, statusText: 'Server Error', json: async () => ({}) }, 'Erreur 500: Server Error'],
    [respond({ success: false, error: 'Transition refusée' }), 'Transition refusée'],
    [respond({ success: false }), 'Erreur lors de la mise à jour du statut'],
  ])('remonte l’échec de mise à jour puis recharge %#', async (response, message) => {
    fetchMock.mockResolvedValue(respond({ success: true, booking: { id: 'b1', status: 'PENDING' } }));
    const { result } = renderHook(() => useBooking('b1'));
    await waitFor(() => expect(result.current.booking).not.toBeNull());

    fetchMock.mockResolvedValueOnce(response);
    let updated: unknown;
    await act(async () => {
      updated = await result.current.updateStatus('FINISHED');
    });
    expect(updated).toBe(false);
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(h.captureException).toHaveBeenCalledWith(
      expect.objectContaining({ message }),
      expect.objectContaining({ tags: { component: 'useBooking', action: 'updateStatus' } }),
    );
    expect(result.current.booking?.status).toBe('PENDING');
  });

  it('remonte un rejet non Error de la mise à jour', async () => {
    fetchMock.mockResolvedValueOnce(respond({ success: true, booking: { id: 'b1', status: 'PENDING' } }));
    const { result } = renderHook(() => useBooking('b1'));
    await waitFor(() => expect(result.current.booking).not.toBeNull());

    fetchMock.mockRejectedValueOnce('coupure').mockResolvedValueOnce(respond({ success: true, booking: { id: 'b1', status: 'PENDING' } }));
    await act(() => result.current.updateStatus('FINISHED'));
    expect(h.captureException).toHaveBeenCalledWith('coupure', expect.anything());
  });
});

describe('useBookingGeneratePaymentLink', () => {
  const setup = () => {
    const refetch = vi.fn().mockResolvedValue(undefined);
    const hook = renderHook(() => useBookingGeneratePaymentLink({ bookingId: 'b/1', refetch }));
    return { ...hook, refetch };
  };

  it('génère le lien, avec ou sans e-mail envoyé', async () => {
    const { result, refetch } = setup();
    h.fetchJson.mockResolvedValueOnce({ success: true, emailSent: true });
    await act(() => result.current.generatePaymentLink());
    expect(h.fetchJson).toHaveBeenCalledWith('/api/bookings/b%2F1/generate-payment-link', { method: 'POST' });
    expect(h.addSuccess).toHaveBeenCalledWith('Lien de paiement généré et envoyé avec succès au client');
    expect(refetch).toHaveBeenCalled();

    h.fetchJson.mockResolvedValueOnce({ success: true });
    await act(() => result.current.generatePaymentLink());
    expect(h.addSuccess).toHaveBeenLastCalledWith("Lien de paiement généré avec succès (l'email n'a pas pu être envoyé)");
    expect(result.current.generatingPaymentLink).toBe(false);
  });

  it('notifie les échecs', async () => {
    const { result, refetch } = setup();
    h.fetchJson
      .mockResolvedValueOnce({ success: false, error: 'Réservation payée' })
      .mockResolvedValueOnce({ success: false })
      .mockRejectedValueOnce(new Error('réseau'))
      .mockRejectedValueOnce('coupure');
    for (let i = 0; i < 4; i++) await act(() => result.current.generatePaymentLink());
    expect(h.addError.mock.calls.map(([message]) => message)).toEqual([
      'Réservation payée',
      'Erreur lors de la génération du lien de paiement',
      'Erreur lors de la génération : réseau',
      'Erreur lors de la génération : Erreur inconnue',
    ]);
    expect(refetch).not.toHaveBeenCalled();
  });
});
