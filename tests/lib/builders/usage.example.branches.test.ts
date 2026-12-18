/**
 * Branches de repli des exemples de builders, sans charger les builders réels.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
  users: vi.fn(),
  transactions: vi.fn(),
  bookings: vi.fn(),
  invoices: vi.fn(),
  filters: {} as Record<string, unknown>,
  sort: undefined as Record<string, number> | undefined,
  pagination: {} as { page?: number; limit?: number; offset?: number },
}));

function chain() {
  const api: object = new Proxy(
    {},
    {
      get(_target, prop) {
        if (prop === 'then') return undefined;
        if (prop === 'build') {
          return () => ({ filters: h.filters, sort: h.sort, pagination: h.pagination });
        }
        if (prop === 'getFilters') return () => h.filters;
        if (prop === 'getSort') return () => h.sort;
        if (prop === 'getPagination') return () => h.pagination;
        if (prop === 'reset') return () => api;
        return () => api;
      },
    },
  );
  return api;
}

vi.mock('@/builders', () => ({
  QueryBuilder: class { constructor() { return chain(); } },
  UserQueryBuilder: class { constructor() { return chain(); } },
  TransactionQueryBuilder: class { constructor() { return chain(); } },
  BookingQueryBuilder: class { constructor() { return chain(); } },
  InvoiceQueryBuilder: class { constructor() { return chain(); } },
}));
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

const page = { data: [{ id: 'u1' }], total: 1, pagination: { page: 1, limit: 10, hasNext: false } };

beforeEach(() => {
  vi.spyOn(console, 'log').mockImplementation(() => undefined);
  h.users.mockResolvedValue(page);
  h.transactions.mockResolvedValue(page);
  h.bookings.mockResolvedValue(page);
  h.invoices.mockResolvedValue(page);
  h.filters = {};
  h.sort = undefined;
  h.pagination = {};
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('exemples des builders — replis', () => {
  it('utilise les valeurs par défaut quand la pagination est vide', async () => {
    await exampleBasicQueryBuilder();
    expect(await exampleUserQueryBuilder()).toEqual([{ id: 'u1' }]);
    expect(h.users.mock.calls[0]?.[1]).toMatchObject({ limit: 20, page: 1 });
    expect(h.users.mock.calls[0]?.[1]).not.toHaveProperty('offset');
    expect(h.users.mock.calls[0]?.[1]).not.toHaveProperty('sort');

    expect(await exampleTransactionQueryBuilder('u1')).toEqual([{ id: 'u1' }]);
    expect(await exampleBookingQueryBuilder('p1')).toEqual([{ id: 'u1' }]);
    expect(await exampleInvoiceQueryBuilder('u1')).toEqual([{ id: 'u1' }]);
    expect(await exampleComplexQuery()).toEqual([{ id: 'u1' }]);
    expect(await exampleCloneBuilder()).toEqual({ health: [{ id: 'u1' }], btp: [{ id: 'u1' }] });
    expect(await exampleResetBuilder()).toEqual({ providers: [{ id: 'u1' }], customers: [{ id: 'u1' }] });

    const bare = await exampleAPIRoute(new Request('https://x.fr/api'));
    expect(bare.pagination).toMatchObject({ page: 1, limit: 10, hasMore: false });
    expect(h.transactions.mock.calls.at(-1)?.[1]).toMatchObject({ limit: 20, page: 1 });
  });

  it('reprend limite, page, offset et tri quand le builder les fournit', async () => {
    h.pagination = { page: 0, limit: 0, offset: 0 };
    h.sort = { rating: -1 };
    h.filters = { roles: { $in: ['PROVIDER'] }, status: 'ACTIVE', emailVerified: true };

    await exampleUserQueryBuilder();
    expect(h.users.mock.calls.at(-1)?.[1]).toMatchObject({
      limit: 0,
      page: 0,
      offset: 0,
      sort: { rating: -1 },
    });
    await exampleTransactionQueryBuilder('u1');
    await exampleBookingQueryBuilder('p1');
    await exampleInvoiceQueryBuilder('u1');
    await exampleComplexQuery();

    h.pagination = { page: 4, limit: 8, offset: 12 };
    await exampleCloneBuilder();
    await exampleResetBuilder();

    const full = await exampleAPIRoute(
      new Request('https://x.fr/api?userId=u1&status=COMPLETED&minAmount=1&maxAmount=9&page=2&limit=5'),
    );
    expect(full.data).toEqual([{ id: 'u1' }]);
    expect(h.transactions.mock.calls.at(-1)?.[1]).toMatchObject({
      limit: 8,
      page: 4,
      offset: 12,
      sort: { rating: -1 },
    });
  });

  it('active chaque filtre de la route séparément', async () => {
    h.pagination = { limit: 3, page: 2 };
    await exampleAPIRoute(new Request('https://x.fr/api?userId=u1'));
    await exampleAPIRoute(new Request('https://x.fr/api?status=COMPLETED'));
    await exampleAPIRoute(new Request('https://x.fr/api?minAmount=10'));
    await exampleAPIRoute(new Request('https://x.fr/api?maxAmount=20'));
    const filters = h.transactions.mock.calls.slice(-4).map((call) => call[0]);
    expect(filters[0]).toEqual({});
    expect(filters[1]).toEqual({});
    expect(filters[2]).toEqual({});
    expect(filters[3]).toEqual({});
  });
});
