/**
 * useDisclosure, useBeneficiaryFilters et hooks de statistiques (CSM, admin, prestataire individuel).
 */
import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({ bookings: [] as unknown[] }));

vi.mock('@/hooks/useBookings', () => ({ useBookings: () => ({ bookings: h.bookings }) }));
vi.mock('@/lib/logger', () => ({
  logger: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

import { useDisclosure } from '@/hooks/_shared/useDisclosure';
import { useBeneficiaryFilters } from '@/hooks/beneficiaries/useBeneficiaryFilters';
import { useAdminStats } from '@/hooks/statistics/useAdminStats';
import { useCsmStats } from '@/hooks/statistics/useCsmStats';
import { useProviderIndividualStats } from '@/hooks/statistics/useProviderIndividualStats';

const fetchMock = vi.fn();

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
  h.bookings = [];
});

afterEach(() => {
  vi.unstubAllGlobals();
});

const jsonResponse = (body: unknown, ok = true) => ({ ok, json: async () => body });

describe('useDisclosure', () => {
  it('ouvre, ferme sur Échap avec retour du focus, et sur clic ou focus extérieur', () => {
    const container = document.createElement('div');
    const trigger = document.createElement('button');
    const inside = document.createElement('span');
    const outside = document.createElement('input');
    container.append(trigger, inside);
    document.body.append(container, outside);

    const { result } = renderHook(() => useDisclosure());
    (result.current.containerRef as { current: HTMLElement | null }).current = container;
    (result.current.triggerRef as { current: HTMLElement | null }).current = trigger;
    expect(result.current.triggerProps).toMatchObject({ type: 'button', 'aria-expanded': false });
    expect(result.current.triggerProps['aria-controls']).toBe(result.current.panelProps.id);

    act(() => result.current.triggerProps.onClick());
    expect(result.current.open).toBe(true);

    act(() => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
      inside.dispatchEvent(new Event('pointerdown', { bubbles: true }));
      inside.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
    });
    expect(result.current.open).toBe(true);

    act(() => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })));
    expect(result.current.open).toBe(false);
    expect(document.activeElement).toBe(trigger);

    act(() => result.current.toggle());
    act(() => outside.dispatchEvent(new Event('pointerdown', { bubbles: true })));
    expect(result.current.open).toBe(false);

    act(() => result.current.setOpen(true));
    act(() => outside.dispatchEvent(new FocusEvent('focusin', { bubbles: true })));
    expect(result.current.open).toBe(false);

    container.remove();
    outside.remove();
  });

  it('accepte un état initial ouvert et close sans focus', () => {
    const { result } = renderHook(() => useDisclosure(true));
    expect(result.current.open).toBe(true);
    act(() => result.current.close());
    expect(result.current.open).toBe(false);
  });
});

describe('useBeneficiaryFilters', () => {
  const beneficiaries = [
    { name: 'Mama Awa', email: 'awa@d.fr', phone: '+221700', relationship: 'PARENT', hasAccount: true },
    { name: 'Moussa', phone: '+225100', relationship: 'SIBLING', hasAccount: false },
    { relationship: '' },
  ] as never[];

  it('filtre par recherche, lien et compte', () => {
    const { result } = renderHook(() => useBeneficiaryFilters(beneficiaries));
    expect(result.current.availableRelationships).toEqual(['PARENT', 'SIBLING']);
    expect(result.current.hasActiveFilters).toBe(false);

    for (const term of ['mama', 'AWA@', '+225']) {
      act(() => result.current.updateFilter('searchTerm', term));
      expect(result.current.filteredBeneficiaries).toHaveLength(1);
    }
    expect(result.current.hasActiveFilters).toBe(true);

    act(() => {
      result.current.clearFilters();
      result.current.updateFilter('relationship', 'SIBLING');
    });
    expect(result.current.filteredBeneficiaries).toHaveLength(1);
    expect(result.current.hasActiveFilters).toBe(true);

    act(() => {
      result.current.clearFilters();
      result.current.updateFilter('hasAccount', true);
    });
    expect(result.current.filteredBeneficiaries).toHaveLength(1);
    expect(result.current.hasActiveFilters).toBe(true);

    act(() => result.current.clearFilters());
    expect(result.current.filteredBeneficiaries).toHaveLength(3);
  });

  it('accepte une liste absente', () => {
    expect(renderHook(() => useBeneficiaryFilters(undefined as never)).result.current.filteredBeneficiaries).toEqual([]);
  });
});

describe('useCsmStats', () => {
  it('reste nul sans utilisateur ou désactivé', () => {
    expect(renderHook(() => useCsmStats({ enabled: false, userId: 'c1' })).result.current).toBeNull();
    expect(renderHook(() => useCsmStats({ enabled: true })).result.current).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('charge les statistiques', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse({ success: true, statistics: { managedOrders: 4, assignedClients: 2, coordinatedProviders: 1, satisfactionRate: 90, resolvedTickets: 7 } }),
    );
    const { result } = renderHook(() => useCsmStats({ enabled: true, userId: 'c1' }));
    expect(result.current).toEqual({ managedOrders: 0, assignedClients: 0, coordinatedProviders: 0, satisfactionRate: 0, resolvedTickets: 0 });
    await waitFor(() => expect(result.current?.managedOrders).toBe(4));
    expect(result.current).toMatchObject({ satisfactionRate: 90, resolvedTickets: 7 });
  });

  it('garde des zéros en cas d’erreur HTTP ou de format invalide', async () => {
    fetchMock
      .mockResolvedValueOnce(jsonResponse({ error: 'interdit' }, false))
      .mockResolvedValueOnce({ ok: false, json: async () => { throw new Error('vide'); } })
      .mockResolvedValueOnce(jsonResponse({ success: false }));
    for (const userId of ['c1', 'c2', 'c3']) {
      const { result } = renderHook(() => useCsmStats({ enabled: true, userId }));
      await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(['c1', 'c2', 'c3'].indexOf(userId) + 1));
      expect(result.current?.managedOrders).toBe(0);
    }
  });
});

describe('useAdminStats', () => {
  it('reste nul désactivé', () => {
    expect(renderHook(() => useAdminStats({ enabled: false })).result.current).toBeNull();
  });

  it('combine les statistiques de l’API et les commandes', async () => {
    h.bookings = [
      { status: 'PENDING' },
      { status: 'CONFIRMED' },
      { status: 'FINISHED', price: 40 },
      { status: 'FINISHED', totalAmount: 60 },
      { status: 'FINISHED' },
      { status: 'CANCELLED' },
    ];
    fetchMock.mockResolvedValue(
      jsonResponse({
        success: true,
        statistics: {
          totalUsers: { all: 10, customers: 7, providers: 2, csm: 1 },
          todayTransactions: 3,
          monthlyTransactions: 30,
          platformRevenue: 500,
          newRegistrations: 4,
          openSupportTickets: 2,
        },
      }),
    );
    const { result } = renderHook(() => useAdminStats({ enabled: true }));
    expect(result.current).toMatchObject({ totalUsers: { all: 0 }, activeOrders: 2, completedOrders: 3, totalAmountSpent: 100 });
    await waitFor(() => expect(result.current?.platformRevenue).toBe(500));
    expect(result.current).toMatchObject({ totalUsers: { all: 10 }, todayTransactions: 3, openSupportTickets: 2 });
  });

  it('garde des zéros en cas d’erreur', async () => {
    fetchMock
      .mockResolvedValueOnce(jsonResponse({}, false))
      .mockResolvedValueOnce({ ok: false, json: async () => { throw new Error('vide'); } })
      .mockResolvedValueOnce(jsonResponse({ success: true }));
    for (let i = 1; i <= 3; i++) {
      const { result } = renderHook(() => useAdminStats({ enabled: true }));
      await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(i));
      expect(result.current?.platformRevenue).toBe(0);
    }
  });
});

describe('useProviderIndividualStats', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-13T12:00:00Z'));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('reste nul désactivé, sans utilisateur ou pour une structure', () => {
    expect(renderHook(() => useProviderIndividualStats({ enabled: false, userId: 'p1' })).result.current).toBeNull();
    expect(renderHook(() => useProviderIndividualStats({ enabled: true })).result.current).toBeNull();
    expect(
      renderHook(() => useProviderIndividualStats({ enabled: true, userId: 'p1', providerInfo: { type: 'INSTITUTION' } })).result.current,
    ).toBeNull();
  });

  it('calcule commandes, revenus et taux d’acceptation', () => {
    h.bookings = [
      { providerId: 'p1', status: 'PENDING' },
      { providerId: 'p1', status: 'CANCELLED' },
      { providerId: 'p1', status: 'FINISHED', appointmentDate: '2026-12-05', totalAmount: 100 },
      { providerId: 'p1', status: 'FINISHED', createdAt: '2026-12-02', metadata: { price: 30 } },
      { providerId: 'p1', status: 'FINISHED', date: '2026-11-20', metadata: { basePrice: 50, additionalOptions: '[{"price":"5"},{"price":10},{}]', discountAmount: 15 } },
      { providerId: 'p1', status: 'FINISHED', updatedAt: '2026-10-01', metadata: { servicePrice: 20, additionalOptions: [{ price: 4 }] } },
      { providerId: 'p1', status: 'FINISHED', createdAt: '2026-10-01', metadata: { basePrice: 10, additionalOptions: '{pas du json', optionsPrice: 2 } },
      { providerId: 'p1', status: 'FINISHED', createdAt: '2026-10-01', metadata: { additionalOptions: { price: 1 }, optionsPrice: 3, discountAmount: 9 } },
      { providerId: 'p1', status: 'FINISHED', createdAt: '2026-10-01' },
      { providerId: 'autre', status: 'CONFIRMED', metadata: { assignedProviderType: 'EXTERNAL' } },
      { providerId: 'autre', status: 'FINISHED', totalAmount: 999 },
    ];
    const { result } = renderHook(() =>
      useProviderIndividualStats({ enabled: true, userId: 'p1', providerInfo: { type: 'INDIVIDUAL', rating: 4.5, reviewCount: 12 } }),
    );
    expect(result.current).toEqual({
      activeOrders: 2,
      completedOrders: 7,
      revenueThisMonth: 130,
      totalRevenue: 130 + 50 + 24 + 12,
      averageRating: 4.5,
      reviewCount: 12,
      acceptanceRate: (9 / 10) * 100,
    });
  });

  it('renvoie des zéros sans commande', () => {
    const { result } = renderHook(() => useProviderIndividualStats({ enabled: true, userId: 'p1' }));
    expect(result.current).toMatchObject({ activeOrders: 0, acceptanceRate: 0, averageRating: 0, reviewCount: 0 });
  });
});
