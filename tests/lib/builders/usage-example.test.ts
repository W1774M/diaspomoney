// @vitest-environment node
/**
 * Exemples d'utilisation des builders : chaque exemple transmet au dépôt les filtres
 * et la pagination construits.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => {
  const page = (data: unknown[]) => ({
    data,
    total: data.length,
    pagination: { page: 2, limit: 5, hasNext: true },
  });
  return {
    page,
    users: vi.fn(),
    transactions: vi.fn(),
    bookings: vi.fn(),
    invoices: vi.fn(),
  };
});

vi.mock('@/repositories', () => ({
  getUserRepository: () => ({ findUsersWithFilters: h.users }),
  getTransactionRepository: () => ({ findTransactionsWithFilters: h.transactions }),
  getBookingRepository: () => ({ findBookingsWithFilters: h.bookings }),
  getInvoiceRepository: () => ({ findInvoicesWithFilters: h.invoices }),
}));

import {
  exampleAPIRoute,
  exampleBasicQueryBuilder,
  exampleBookingQueryBuilder,
  exampleCloneBuilder,
  exampleComplexQuery,
  exampleInvoiceQueryBuilder,
  exampleResetBuilder,
  exampleTransactionQueryBuilder,
  exampleUserQueryBuilder,
} from '@/builders/examples/usage.example';

describe('exemples des builders', () => {
  beforeEach(() => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    h.users.mockResolvedValue(h.page([{ id: 'u1' }]));
    h.transactions.mockResolvedValue(h.page([{ id: 't1' }]));
    h.bookings.mockResolvedValue(h.page([{ id: 'b1' }]));
    h.invoices.mockResolvedValue(h.page([{ id: 'i1' }]));
  });

  afterEach(() => {
    vi.clearAllMocks();
    vi.restoreAllMocks();
  });

  it('construit une requête de base sans dépôt', async () => {
    await exampleBasicQueryBuilder();
    expect(console.log).toHaveBeenCalledWith('Query pagination:', { limit: 10 });
  });

  it('cherche les prestataires actifs avec une limite', async () => {
    expect(await exampleUserQueryBuilder()).toEqual([{ id: 'u1' }]);
    const [filters, pagination] = h.users.mock.calls[0] ?? [];
    expect(filters).toMatchObject({ roles: { $in: ['PROVIDER'] }, status: 'ACTIVE', emailVerified: true });
    expect(pagination).toMatchObject({ limit: 20, page: 1, sort: { 'providerInfo.rating': -1 } });
  });

  it('pagine les transactions d’un utilisateur', async () => {
    expect(await exampleTransactionQueryBuilder('u1')).toEqual([{ id: 't1' }]);
    const [filters, pagination] = h.transactions.mock.calls[0] ?? [];
    expect(filters).toMatchObject({ currency: 'EUR', amount: { $gte: 50, $lte: 500 } });
    expect(pagination).toMatchObject({ limit: 20, page: 1, offset: 0 });
  });

  it('liste les réservations à venir et les factures en retard', async () => {
    expect(await exampleBookingQueryBuilder('p1')).toEqual([{ id: 'b1' }]);
    expect(h.bookings.mock.calls[0]?.[1]).toMatchObject({ limit: 10, page: 1 });

    expect(await exampleInvoiceQueryBuilder('u1')).toEqual([{ id: 'i1' }]);
    expect(h.invoices.mock.calls[0]?.[1]).toMatchObject({ limit: 50, page: 1, sort: { dueDate: 1 } });
  });

  it('combine $or, clone et reset', async () => {
    expect(await exampleComplexQuery()).toEqual([{ id: 'u1' }]);
    expect(h.users.mock.calls[0]?.[0]['$or']).toHaveLength(2);

    h.users.mockClear();
    const cloned = await exampleCloneBuilder();
    expect(cloned).toEqual({ health: [{ id: 'u1' }], btp: [{ id: 'u1' }] });
    expect(h.users.mock.calls.map((c) => c[0]?.['specialty'])).toEqual(['HEALTH', 'BTP']);

    h.users.mockClear();
    const reset = await exampleResetBuilder();
    expect(reset).toEqual({ providers: [{ id: 'u1' }], customers: [{ id: 'u1' }] });
    expect(h.users.mock.calls.map((c) => c[0]?.['roles'])).toEqual([
      { $in: ['PROVIDER'] },
      { $in: ['CUSTOMER'] },
    ]);
  });

  it('lit les paramètres de la route API, avec ou sans filtres', async () => {
    const full = await exampleAPIRoute(
      new Request('https://x.fr/api?userId=u1&status=COMPLETED&minAmount=10&maxAmount=99.5&page=2&limit=5'),
    );
    expect(full).toEqual({
      data: [{ id: 't1' }],
      pagination: { page: 2, limit: 5, total: 1, hasMore: true },
    });
    expect(h.transactions.mock.calls[0]).toEqual([
      {
        $or: [{ payerId: 'u1' }, { beneficiaryId: 'u1' }],
        status: 'COMPLETED',
        amount: { $gte: 10, $lte: 99.5 },
      },
      { limit: 5, page: 2, offset: 5, sort: {} },
    ]);

    await exampleAPIRoute(new Request('https://x.fr/api'));
    expect(h.transactions.mock.calls[1]).toEqual([{}, { limit: 20, page: 1, offset: 0, sort: {} }]);
  });
});
