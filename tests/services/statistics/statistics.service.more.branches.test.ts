// @vitest-environment node
/**
 * Chemins encore ouverts de StatisticsService : champs des prestataires,
 * pagination des transactions, montants calculés, remise.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({ passThrough: () => (_t: unknown, _k: string, d: PropertyDescriptor) => d }));
vi.mock('@/lib/decorators', () => ({ Cacheable: h.passThrough, Log: h.passThrough, Performance: h.passThrough }));
vi.mock('@/repositories', () => ({
  getBookingRepository: () => ({}),
  getTransactionRepository: () => ({}),
  getUserRepository: () => ({}),
}));
vi.mock('@/lib/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

import { bookingDiscount, StatisticsService } from '@/services/statistics/statistics.service';

const NOW = new Date('2026-11-22T12:00:00Z');
const PROVIDER_A = '6b0300000000000000000001';
const PROVIDER_B = '6b0300000000000000000002';
const PROVIDER_C = '6b0300000000000000000003';
const PROVIDER_D = '6b0300000000000000000004';

const bookings = vi.fn();
const transactions = vi.fn();
const findById = vi.fn();
const findAll = vi.fn();
const svc = () =>
  new StatisticsService(
    { findBookingsWithFilters: bookings } as never,
    { findTransactionsWithFilters: transactions } as never,
    { findById, findAll } as never,
  );

const page = <T,>(data: T[]) => ({ data, total: data.length });

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
  vi.clearAllMocks();
  findById.mockResolvedValue({ id: 'u1', monthlyBudget: 500, annualBudget: 4000 });
  findAll.mockResolvedValue([]);
  bookings.mockResolvedValue(page([]));
  transactions.mockResolvedValue(page([]));
});

afterEach(() => {
  vi.useRealTimers();
});

describe('remise d’une réservation', () => {
  it('accepte un nombre positif, un texte, et rejette le reste', () => {
    expect(bookingDiscount({ metadata: { discountAmount: 5 } } as never)).toBe(5);
    expect(bookingDiscount({ metadata: { discountAmount: 0 } } as never)).toBe(0);
    expect(bookingDiscount({ metadata: { discountAmount: -3 } } as never)).toBe(0);
    expect(bookingDiscount({ metadata: { discountAmount: Number.NaN } } as never)).toBe(0);
    expect(bookingDiscount({ metadata: { discountAmount: '3,50 €' } } as never)).toBe(3.5);
    expect(bookingDiscount({ metadata: { discountAmount: 'aucune' } } as never)).toBe(0);
    expect(bookingDiscount({ metadata: { discountAmount: true } } as never)).toBe(0);
    expect(bookingDiscount({} as never)).toBe(0);
  });
});

describe('StatisticsService — branches restantes', () => {
  it('continue la pagination des transactions et distingue type et montant', async () => {
    const november = '2026-11-05T10:00:00Z';
    const march = '2026-03-05T10:00:00Z';
    const full = Array.from({ length: 1000 }, (_, index) => {
      if (index === 0) return { status: 'COMPLETED', createdAt: november };
      if (index === 1) return { amount: 0, type: 'REFUND', status: 'COMPLETED', createdAt: march };
      return { amount: 1, type: 'PAYMENT', status: 'COMPLETED', createdAt: november };
    });
    const tail = [
      { amount: 0, status: 'COMPLETED', createdAt: november },
      { status: 'COMPLETED', createdAt: march },
      { amount: 4, type: 'PAYMENT', status: 'COMPLETED', createdAt: november },
    ];
    let call = 0;
    transactions.mockImplementation(async () => {
      call += 1;
      return page(call % 2 === 1 ? full : tail);
    });

    const stats = await svc().getPersonalStatistics('u1');
    expect(stats.budget.monthly.spent).toBeGreaterThan(0);
    expect(transactions.mock.calls.length).toBeGreaterThan(2);
    expect(transactions.mock.calls.some((call) => call[1]?.offset === 1000)).toBe(true);
  });

  it('mappe les prestataires complets, incomplets, et ignore les autres rôles', async () => {
    bookings.mockResolvedValue(page([
      {
        status: 'FINISHED',
        providerId: PROVIDER_A,
        selectedService: { name: 'Consultation', price: 0 },
        price: 40,
        createdAt: '2026-10-01T10:00:00Z',
        metadata: { discountAmount: 2 },
      },
      {
        status: 'CONFIRMED',
        providerId: PROVIDER_A,
        createdAt: '2026-09-01T10:00:00Z',
        metadata: { price: 12 },
      },
      {
        status: 'FINISHED',
        providerId: PROVIDER_B,
        createdAt: '2026-11-02T10:00:00Z',
        selectedService: { price: 5 },
        metadata: { additionalOptions: [{ price: 'nope' }, { price: 2 }], discountAmount: 1 },
      },
      {
        status: 'PENDING',
        createdAt: '2026-11-03T10:00:00Z',
        metadata: { basePrice: 0, servicePrice: 0, additionalOptions: { bad: true }, optionsPrice: 3 },
        selectedService: { name: 'Analyse', price: 9 },
      },
      { status: 'CANCELLED', providerId: 'pas-un-id', createdAt: '2026-11-04T10:00:00Z' },
      { status: 'FINISHED', createdAt: '2026-11-01T10:00:00Z', metadata: null },
    ]));
    findAll.mockResolvedValue([
      {
        id: PROVIDER_A,
        email: 'a@test',
        name: 'Dr Bah',
        roles: ['PROVIDER', 'ADMIN'],
        status: 'ACTIVE',
        recommended: true,
        providerInfo: { city: 'Dakar' },
        rating: 4,
        reviewCount: 3,
        specialties: ['cardio'],
        services: ['consult'],
        isActive: false,
        city: 'Dakar',
        avatar: 'a.png',
      },
      {
        _id: PROVIDER_B,
        roles: 'PROVIDER',
        recommended: false,
        firstName: 'Awa',
        lastName: 'Sow',
      },
      { id: '6b0300000000000000000003', roles: 'CUSTOMER', name: 'Client' },
      { id: '6b0300000000000000000004', roles: ['USER'], name: 'Autre' },
      { roles: null, name: 'Sans rôle' },
      { roles: ['PROVIDER'], name: 'Anonyme' },
    ]);

    const stats = await svc().getPersonalStatistics('u1');
    const favoriteA = stats.providers.favorites.find((item) => item.providerId === PROVIDER_A);
    const favoriteB = stats.providers.favorites.find((item) => item.providerId === PROVIDER_B);
    expect(favoriteA).toMatchObject({ providerName: 'Dr Bah', rating: 4 });
    expect(favoriteB?.providerName).toBe('Awa Sow');
    expect(stats.providers.favorites.some((item) => item.providerId === 'pas-un-id')).toBe(true);
    expect(stats.bookings.totalSpent).toBeGreaterThan(0);
    expect(stats.services.mostUsed.map((item) => item.serviceName)).toContain('Analyse');
  });

  it('retombe sur des lectures individuelles aux champs mélangés', async () => {
    bookings.mockResolvedValue(page([
      { status: 'CONFIRMED', providerId: PROVIDER_A, amount: 10, createdAt: '2026-11-01T10:00:00Z' },
      { status: 'CONFIRMED', providerId: PROVIDER_B, amount: 0, createdAt: '2026-11-02T10:00:00Z' },
      { status: 'CONFIRMED', providerId: PROVIDER_C, amount: 1, createdAt: '2026-11-03T10:00:00Z' },
      { status: 'CONFIRMED', providerId: PROVIDER_D, amount: 1, createdAt: '2026-11-04T10:00:00Z' },
    ]));
    findAll.mockRejectedValue(new Error('groupé HS'));
    findById.mockImplementation(async (id: string) => {
      if (id === 'u1') return { id: 'u1', monthlyBudget: '0', annualBudget: '0' };
      if (id === PROVIDER_A) {
        return {
          _id: PROVIDER_A,
          email: 'a@test',
          firstName: 'Dr',
          lastName: 'Bah',
          roles: 'PROVIDER',
          providerInfo: { rating: 2, reviewCount: 1, specialties: ['cardio'], services: ['s'], city: 'Dakar' },
          isActive: true,
          recommended: true,
        };
      }
      if (id === PROVIDER_B) return { id: PROVIDER_B, roles: ['GUEST'], name: '' };
      if (id === PROVIDER_C) return { roles: ['PROVIDER'], email: '', name: '' };
      throw new Error('introuvable');
    });

    const stats = await svc().getPersonalStatistics('u1');
    expect(stats.budget.monthly.budget).toBe(1000);
    expect(stats.budget.annual.budget).toBe(12000);
    expect(stats.providers.favorites.find((item) => item.providerId === PROVIDER_A)?.providerName).toBe('Dr Bah');
    expect(stats.providers.favorites.find((item) => item.providerId === PROVIDER_B)?.providerName).toBe('Prestataire');
    expect(stats.providers.favorites.find((item) => item.providerId === PROVIDER_C)?.providerName).toBe('Prestataire');
    expect(stats.bookings.averageBasketValue).toBeGreaterThan(0);
  });

  it('laisse le panier moyen à zéro sans dépense payée, et propage une panne', async () => {
    bookings.mockResolvedValue(page([
      { status: 'CONFIRMED', createdAt: '2026-11-01T10:00:00Z', metadata: { discountAmount: 0 } },
    ]));
    const empty = await svc().getPersonalStatistics('u1');
    expect(empty.bookings.averageBasketValue).toBe(0);
    expect(empty.savings.total).toBe(0);
    expect(empty.savings.breakdown).toEqual([]);

    bookings.mockRejectedValue(new Error('réservations HS'));
    await expect(svc().getPersonalStatistics('u1')).rejects.toThrow('réservations HS');
  });
});
