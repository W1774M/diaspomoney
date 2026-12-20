/**
 * Hooks de filtres locaux : services, réclamations, utilisateurs et transactions.
 */
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('@/mocks', () => ({
  getProviderRatingStats: (id: string) => ({ averageRating: id === 'p1' ? 4.8 : 3.1 }),
}));
vi.mock('@/lib/logger', () => ({
  childLogger: () => ({ debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() }),
}));

import { useComplaintFilters } from '@/hooks/complaints/useComplaintFilters';
import { useServiceFilters } from '@/hooks/services/useServiceFilters';
import { useTransactionFilters } from '@/hooks/transactions/useTransactionFilters';
import { useUserFilters } from '@/hooks/users/useUserFilters';

describe('useServiceFilters', () => {
  const providers = [
    { _id: 'p1', selectedServices: ['Consultation ', 'Bilan'], specialty: 'Cardiologie', address: 'Dakar', category: 'HEALTH' },
    { _id: 'p2', selectedServices: 'Bilan, Devis', specialty: 'Maçonnerie', address: 'Abidjan', category: 'BTP' },
    { _id: 'p3', selectedServices: '', specialty: '', address: '' },
    { _id: 'p4', selectedServices: 42 },
  ] as never[];

  it('extrait services, spécialités et villes sans doublon', () => {
    const { result } = renderHook(() => useServiceFilters(providers));
    expect(result.current.availableServices).toEqual(['Bilan', 'Consultation', 'Devis']);
    expect(result.current.availableSpecialties).toEqual(['Cardiologie', 'Maçonnerie']);
    expect(result.current.availableCities).toEqual(['Abidjan', 'Dakar']);
    expect(result.current.filteredProviders).toHaveLength(4);
    expect(result.current.hasActiveFilters).toBe(false);
  });

  it('filtre par service, ville, spécialité, note et catégorie', () => {
    const { result } = renderHook(() => useServiceFilters(providers));

    act(() => result.current.updateFilter('service', 'devis'));
    expect(result.current.filteredProviders.map((p: { _id: string }) => p._id)).toEqual(['p2']);
    expect(result.current.hasActiveFilters).toBe(true);

    act(() => result.current.updateFilter('service', 'consult'));
    expect(result.current.filteredProviders.map((p: { _id: string }) => p._id)).toEqual(['p1']);

    act(() => {
      result.current.clearFilters();
      result.current.updateFilter('city', 'abid');
    });
    expect(result.current.filteredProviders.map((p: { _id: string }) => p._id)).toEqual(['p2']);

    act(() => {
      result.current.clearFilters();
      result.current.updateFilter('specialty', 'Cardiologie');
    });
    expect(result.current.filteredProviders).toHaveLength(1);

    act(() => {
      result.current.clearFilters();
      result.current.updateFilter('rating', 4);
    });
    expect(result.current.filteredProviders.map((p: { _id: string }) => p._id)).toEqual(['p1']);

    act(() => {
      result.current.clearFilters();
      result.current.updateFilter('category', 'BTP');
    });
    expect(result.current.filteredProviders.map((p: { _id: string }) => p._id)).toEqual(['p2']);
  });

  it('accepte une liste absente', () => {
    const { result } = renderHook(() => useServiceFilters(undefined as never));
    expect(result.current.filteredProviders).toEqual([]);
  });
});

describe('useComplaintFilters', () => {
  const complaints = [
    { title: 'Retard', description: 'RDV décalé', provider: 'Clinique Sow', number: 'REC-1', status: 'OPEN', type: 'DELAY', priority: 'HIGH' },
    { title: 'Facture', description: 'Montant faux', provider: 'Cabinet Ba', number: 'REC-2', status: 'CLOSED', type: 'BILLING', priority: 'LOW' },
  ] as never[];

  it('liste les valeurs disponibles et filtre sur chaque champ', () => {
    const { result } = renderHook(() => useComplaintFilters(complaints));
    expect(result.current.availableStatuses).toEqual(['CLOSED', 'OPEN']);
    expect(result.current.availableTypes).toEqual(['BILLING', 'DELAY']);
    expect(result.current.availablePriorities).toEqual(['HIGH', 'LOW']);

    for (const term of ['retard', 'montant', 'sow', 'rec-2']) {
      act(() => result.current.updateFilter('searchTerm', term));
      expect(result.current.filteredComplaints).toHaveLength(1);
    }
    act(() => result.current.updateFilter('searchTerm', 'introuvable'));
    expect(result.current.filteredComplaints).toHaveLength(0);

    act(() => {
      result.current.clearFilters();
      result.current.updateFilter('status', 'OPEN');
    });
    expect(result.current.filteredComplaints).toHaveLength(1);

    act(() => {
      result.current.clearFilters();
      result.current.updateFilter('type', 'BILLING');
    });
    expect(result.current.filteredComplaints).toHaveLength(1);
    expect(result.current.hasActiveFilters).toBe(true);

    act(() => {
      result.current.clearFilters();
      result.current.updateFilter('priority', 'HIGH');
    });
    expect(result.current.filteredComplaints).toHaveLength(1);

    act(() => result.current.clearFilters());
    expect(result.current.hasActiveFilters).toBe(false);
  });

  it('accepte une liste absente', () => {
    expect(renderHook(() => useComplaintFilters(undefined as never)).result.current.filteredComplaints).toEqual([]);
  });
});

describe('useUserFilters', () => {
  const users = [
    { _id: 'u1', name: 'Awa Diallo', email: 'awa@d.fr', company: 'Clinique', roles: ['PROVIDER'], status: 'ACTIVE' },
    { id: 'u2', name: 'Bill', email: 'bill@d.fr', roles: ['CUSTOMER'], status: 'PENDING' },
    { _id: 'u3', status: 'ACTIVE' },
  ] as never[];

  it('cherche par nom, e-mail ou société et filtre rôle et statut', () => {
    const { result } = renderHook(() => useUserFilters(users));
    expect(result.current.hasActiveFilters).toBe(false);

    act(() => result.current.updateFilter('searchTerm', 'clin'));
    expect(result.current.filteredUsers).toHaveLength(1);
    act(() => result.current.updateFilter('searchTerm', 'BILL@'));
    expect(result.current.filteredUsers).toHaveLength(1);
    expect(result.current.hasActiveFilters).toBe(true);

    act(() => {
      result.current.clearFilters();
      result.current.updateFilter('roleFilter', 'PROVIDER');
    });
    expect(result.current.filteredUsers).toHaveLength(1);

    act(() => {
      result.current.clearFilters();
      result.current.updateFilter('statusFilter', 'ACTIVE');
    });
    expect(result.current.filteredUsers).toHaveLength(2);
  });
});

describe('useTransactionFilters', () => {
  const transactions = [
    { _id: 'TX-1', description: 'Consultation', metadata: { ref: 'abc' }, status: 'COMPLETED', serviceType: 'HEALTH', currency: 'EUR', createdAt: '2026-03-10', amount: 50 },
    { _id: 'TX-2', status: 'PENDING', serviceType: 'BTP', currency: 'XOF', createdAt: '2026-06-01', amount: 900 },
  ] as never[];

  it('filtre recherche, statut, service, devise, dates et montants', () => {
    const { result } = renderHook(() => useTransactionFilters(transactions));
    const ids = () => result.current.filteredTransactions.map((t: { _id: string }) => t._id);
    expect(result.current.hasActiveFilters).toBe(false);

    for (const term of ['tx-2', 'consult', 'ABC']) {
      act(() => result.current.updateFilter('searchTerm', term));
      expect(ids()).toHaveLength(1);
    }
    act(() => result.current.updateFilter('searchTerm', 'zzz'));
    expect(ids()).toEqual([]);

    const cases: Array<[Parameters<typeof result.current.updateFilter>[0], string | number, string[]]> = [
      ['status', 'PENDING', ['TX-2']],
      ['serviceType', 'HEALTH', ['TX-1']],
      ['currency', 'XOF', ['TX-2']],
      ['dateFrom', '2026-04-01', ['TX-2']],
      ['dateTo', '2026-04-01', ['TX-1']],
      ['minAmount', 100, ['TX-2']],
      ['maxAmount', 100, ['TX-1']],
    ];
    for (const [key, value, expected] of cases) {
      act(() => {
        result.current.clearFilters();
        result.current.updateFilter(key, value);
      });
      expect(ids()).toEqual(expected);
      expect(result.current.hasActiveFilters).toBe(true);
    }
  });

  it('accepte une liste absente', () => {
    expect(renderHook(() => useTransactionFilters(undefined as never)).result.current.filteredTransactions).toEqual([]);
  });
});
