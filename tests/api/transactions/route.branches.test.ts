/**
 * Branches encore ouvertes de GET/POST /api/transactions.
 * Le builder, Zod et handleApiRoute restent réels ; Mongo et le service sont simulés.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const CUSTOMER_ID = 'user-123';
const CSM_ID = '507f1f77bcf86cd799439011';
const PROVIDER_ID = '507f1f77bcf86cd799439022';

type BookingDoc = { _id?: { toString: () => string } | null };

const ctl = vi.hoisted(() => ({
  undefinedFilter: false,
}));

const h = vi.hoisted(() => ({
  auth: vi.fn(async (): Promise<unknown> => ({ user: { id: CUSTOMER_ID, roles: ['CUSTOMER'] } })),
  findOne: vi.fn(
    async (
      _filter: Record<string, unknown>,
      _options?: Record<string, unknown>,
    ): Promise<Record<string, unknown> | null> => null,
  ),
  hasBookingsCollection: false,
  collectionNames: [] as string[],
  bookingCollection: '',
  bookingQuery: null as Record<string, unknown> | null,
  limit: 0,
  bookingDocs: [] as BookingDoc[],
  getTransactions: vi.fn(async (_userId: string, _filters: Record<string, unknown>) => [] as unknown[]),
  createTransaction: vi.fn(async (_data: Record<string, unknown>) => ({ id: 'tx-1' })),
  recordMetric: vi.fn((_metric: Record<string, unknown>) => undefined),
}));

vi.mock('@/auth', () => ({ auth: () => h.auth() }));
vi.mock('@/lib/monitoring/advanced-monitoring', () => ({
  monitoringManager: {
    recordMetric: (metric: Record<string, unknown>) => h.recordMetric(metric),
  },
}));
vi.mock('@/services/transaction/transaction.service', () => ({
  TransactionService: {
    getInstance: () => ({
      getTransactions: (userId: string, filters: Record<string, unknown>) =>
        h.getTransactions(userId, filters),
      createTransaction: (data: Record<string, unknown>) => h.createTransaction(data),
    }),
  },
}));
vi.mock('@/lib/database/mongodb', () => ({
  getMongoClient: async () => ({
    db: () => ({
      listCollections: (_filter?: { name?: string }) => ({
        hasNext: async () => h.hasBookingsCollection,
      }),
      collection: (name: string) => {
        h.collectionNames.push(name);
        return {
          findOne: (filter: Record<string, unknown>, options?: Record<string, unknown>) =>
            h.findOne(filter, options),
          find: (query: Record<string, unknown>, _options?: Record<string, unknown>) => {
            h.bookingCollection = name;
            h.bookingQuery = query;
            return {
              limit: (count: number) => {
                h.limit = count;
                return { toArray: async () => h.bookingDocs };
              },
            };
          },
        };
      },
    }),
  }),
}));
vi.mock('@/builders', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/builders')>();

  class TestTransactionQueryBuilder extends actual.TransactionQueryBuilder {
    override build() {
      const query = super.build();
      if (!ctl.undefinedFilter) return query;
      return {
        filters: { ...query.filters, ghost: undefined },
        sort: query.sort,
        pagination: query.pagination,
      };
    }
  }

  return { ...actual, TransactionQueryBuilder: TestTransactionQueryBuilder };
});

import { GET, POST } from '@/app/api/transactions/route';

function labelsOf(metric: Record<string, unknown> | undefined): Record<string, string> {
  return (metric?.['labels'] ?? {}) as Record<string, string>;
}

function lastMetric(): Record<string, unknown> {
  const metric = h.recordMetric.mock.calls.at(-1)?.[0];
  if (!metric) throw new Error('métrique absente');
  return metric;
}

function get(query = '') {
  return GET(new NextRequest(`http://localhost:3000/api/transactions${query}`));
}

function post(amount: number, extra?: Record<string, unknown>) {
  return POST(
    new NextRequest('http://localhost:3000/api/transactions', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        beneficiaryId: 'ben-1',
        serviceId: 'svc-1',
        currency: 'EUR',
        serviceType: 'HEALTH',
        description: 'Consultation médicale',
        amount,
        ...extra,
      }),
    }),
  );
}

beforeEach(() => {
  ctl.undefinedFilter = false;
  vi.clearAllMocks();
  h.auth.mockResolvedValue({ user: { id: CUSTOMER_ID, roles: ['CUSTOMER'] } });
  h.findOne.mockResolvedValue(null);
  h.hasBookingsCollection = false;
  h.collectionNames = [];
  h.bookingCollection = '';
  h.bookingQuery = null;
  h.limit = 0;
  h.bookingDocs = [];
  h.getTransactions.mockResolvedValue([]);
  h.createTransaction.mockResolvedValue({ id: 'tx-1' });
});

describe('GET /api/transactions — session et rôle', () => {
  it.each([
    ['session absente', null],
    ['sans utilisateur', {}],
    ['sans identifiant', { user: { roles: ['CUSTOMER'] } }],
    ['identifiant vide', { user: { id: '', roles: ['CUSTOMER'] } }],
  ])('répond 401 si %s', async (_label, session) => {
    h.auth.mockResolvedValue(session);
    const res = await get();
    expect(res.status).toBe(401);
    expect((await res.json()).error).toBe('Non autorisé');
    expect(h.getTransactions).not.toHaveBeenCalled();
  });

  it('compte les filtres définis et ignore une valeur undefined', async () => {
    ctl.undefinedFilter = true;
    h.getTransactions.mockResolvedValue([{ id: 't1' }]);
    const res = await get('?status=COMPLETED');
    expect(res.status).toBe(200);

    const filters = h.getTransactions.mock.calls.at(-1)?.[1] as Record<string, unknown>;
    expect(Object.prototype.hasOwnProperty.call(filters, 'ghost')).toBe(true);
    expect(filters['ghost']).toBeUndefined();

    const metric = lastMetric();
    expect(metric['name']).toBe('api_transactions_retrieved');
    expect(metric['value']).toBe(1);
    const labels = labelsOf(metric);
    expect(labels['user_role']).toBe('CUSTOMER');
    expect(labels['filter_count']).toBe('2');
  });

  it('marque le rôle UNKNOWN quand la session n’a pas de rôles', async () => {
    h.auth.mockResolvedValue({ user: { id: CUSTOMER_ID } });
    const res = await get();
    expect(res.status).toBe(200);
    expect(labelsOf(lastMetric())['user_role']).toBe('UNKNOWN');
  });

  it('marque le rôle UNKNOWN quand le tableau de rôles est vide', async () => {
    h.auth.mockResolvedValue({ user: { id: CUSTOMER_ID, roles: [] } });
    const res = await get();
    expect(res.status).toBe(200);
    expect(labelsOf(lastMetric())['user_role']).toBe('UNKNOWN');
    expect(h.collectionNames).toEqual([]);
  });
});

describe('GET /api/transactions — portefeuille CSM', () => {
  beforeEach(() => {
    h.auth.mockResolvedValue({ user: { id: CSM_ID, roles: ['CSM'] } });
  });

  it.each([
    ['document absent', null],
    ['champ absent', {}],
    ['champ nul', { csmPortfolioProviderIds: null }],
    ['liste vide', { csmPortfolioProviderIds: [] as string[] }],
  ])('renvoie une liste vide si le portefeuille est %s', async (_label, doc) => {
    h.findOne.mockResolvedValue(doc);
    const res = await get();
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ success: true, data: [], metadata: { count: 0 } });
    expect(h.getTransactions).not.toHaveBeenCalled();
    expect(h.recordMetric).not.toHaveBeenCalled();
    expect(h.collectionNames).toEqual(['users']);
  });

  it('s’arrête quand aucun booking ne correspond', async () => {
    h.findOne.mockResolvedValue({ csmPortfolioProviderIds: [PROVIDER_ID] });
    h.bookingDocs = [{ _id: null }, {}];
    const res = await get();
    expect(res.status).toBe(200);
    expect((await res.json()).data).toEqual([]);
    expect(h.collectionNames).toEqual(['users', 'appointments']);
    expect(h.bookingCollection).toBe('appointments');
    expect(h.limit).toBe(5000);
    expect(h.getTransactions).not.toHaveBeenCalled();
  });

  it('lit la collection bookings quand elle existe et filtre les identifiants vides', async () => {
    h.hasBookingsCollection = true;
    h.findOne.mockResolvedValue({ csmPortfolioProviderIds: [PROVIDER_ID] });
    h.bookingDocs = [
      { _id: { toString: () => 'b1' } },
      { _id: { toString: () => '' } },
    ];
    h.getTransactions.mockResolvedValue([{ id: 't1' }, { id: 't2' }]);

    const res = await get('?dateFrom=2024-01-01&dateTo=2024-12-31');
    expect(res.status).toBe(200);
    expect(h.collectionNames).toEqual(['users', 'appointments', 'bookings']);
    expect(h.bookingCollection).toBe('bookings');
    expect(h.bookingQuery?.['providerId']).toEqual({ $in: [PROVIDER_ID] });
    const createdAt = h.bookingQuery?.['createdAt'] as Record<string, Date>;
    expect(createdAt['$gte']?.toISOString()).toBe(new Date('2024-01-01').toISOString());
    expect(createdAt['$lte']?.toISOString()).toBe(new Date('2024-12-31').toISOString());
    expect(h.getTransactions).toHaveBeenCalledWith(
      CSM_ID,
      expect.objectContaining({ 'metadata.bookingId': { $in: ['b1'] } }),
    );
    expect(labelsOf(lastMetric())['user_role']).toBe('CSM');
    expect((await res.json()).metadata.count).toBe(2);
  });

  it('borne les bookings avec dateFrom seul', async () => {
    h.findOne.mockResolvedValue({ csmPortfolioProviderIds: [PROVIDER_ID] });
    h.bookingDocs = [{ _id: { toString: () => 'b1' } }];
    const res = await get('?dateFrom=2024-06-01');
    expect(res.status).toBe(200);
    const createdAt = h.bookingQuery?.['createdAt'] as Record<string, Date>;
    expect(createdAt['$gte']?.toISOString()).toBe(new Date('2024-06-01').toISOString());
    expect(createdAt['$lte']).toBeUndefined();
  });

  it('borne les bookings avec dateTo seul', async () => {
    h.findOne.mockResolvedValue({ csmPortfolioProviderIds: [PROVIDER_ID] });
    h.bookingDocs = [{ _id: { toString: () => 'b1' } }];
    const res = await get('?dateTo=2024-06-30');
    expect(res.status).toBe(200);
    const createdAt = h.bookingQuery?.['createdAt'] as Record<string, Date>;
    expect(createdAt['$lte']?.toISOString()).toBe(new Date('2024-06-30').toISOString());
    expect(createdAt['$gte']).toBeUndefined();
  });

  it('n’ajoute pas createdAt sur les bookings sans fenêtre de dates', async () => {
    h.findOne.mockResolvedValue({ csmPortfolioProviderIds: [PROVIDER_ID] });
    h.bookingDocs = [{ _id: { toString: () => 'b1' } }];
    const res = await get();
    expect(res.status).toBe(200);
    expect(h.bookingQuery?.['createdAt']).toBeUndefined();
    expect(h.bookingQuery?.['providerId']).toEqual({ $in: [PROVIDER_ID] });
  });
});

describe('POST /api/transactions', () => {
  it.each([
    ['session absente', null],
    ['sans utilisateur', {}],
    ['sans identifiant', { user: { roles: ['CUSTOMER'] } }],
    ['identifiant vide', { user: { id: '' } }],
  ])('répond 401 si %s', async (_label, session) => {
    h.auth.mockResolvedValue(session);
    const res = await post(10);
    expect(res.status).toBe(401);
    expect(h.createTransaction).not.toHaveBeenCalled();
  });

  it('classe un petit montant en low et transmet les métadonnées', async () => {
    const res = await post(10, { metadata: { ref: 'a' } });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({
      success: true,
      message: 'Transaction créée avec succès',
      data: { id: 'tx-1' },
    });
    expect(h.createTransaction).toHaveBeenCalledWith(
      expect.objectContaining({
        payerId: CUSTOMER_ID,
        beneficiaryId: 'ben-1',
        serviceType: 'HEALTH',
        serviceId: 'svc-1',
        amount: 10,
        currency: 'EUR',
        description: 'Consultation médicale',
        metadata: { ref: 'a' },
      }),
    );
    const labels = labelsOf(lastMetric());
    expect(lastMetric()['name']).toBe('api_transactions_created');
    expect(labels['amount_range']).toBe('low');
    expect(labels['user_role']).toBe('CUSTOMER');
    expect(labels['service_type']).toBe('HEALTH');
    expect(labels['currency']).toBe('EUR');
  });

  it('classe un montant moyen en medium et un rôle absent en UNKNOWN', async () => {
    h.auth.mockResolvedValue({ user: { id: CUSTOMER_ID } });
    const res = await post(100);
    expect(res.status).toBe(200);
    const labels = labelsOf(lastMetric());
    expect(labels['amount_range']).toBe('medium');
    expect(labels['user_role']).toBe('UNKNOWN');
  });

  it('classe un montant élevé en high quand les rôles sont un tableau vide', async () => {
    h.auth.mockResolvedValue({ user: { id: CUSTOMER_ID, roles: [] } });
    const res = await post(500);
    expect(res.status).toBe(200);
    const labels = labelsOf(lastMetric());
    expect(labels['amount_range']).toBe('high');
    expect(labels['user_role']).toBe('UNKNOWN');
  });
});
