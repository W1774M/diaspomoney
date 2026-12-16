/**
 * Branches encore ouvertes de GET/POST /api/bookings.
 * Le builder, la validation Zod et handleApiRoute restent réels.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import type { QueryOptions } from '@/lib/types';

const ADMIN_ID = '507f1f77bcf86cd799439011';
const CSM_ID = '507f1f77bcf86cd7994390aa';

type FacadeResult = {
  success: boolean;
  booking?: { id?: string; _id?: unknown } | null;
  error?: string;
  paymentResult?: { success?: boolean };
};

const ctl = vi.hoisted(() => ({
  pagination: 'full' as 'full' | 'absent' | 'no-limit' | 'no-page',
}));

const h = vi.hoisted(() => ({
  auth: vi.fn(),
  findBookingsWithFilters: vi.fn(
    async (_filters: Record<string, unknown>, _options: Record<string, unknown>) => ({
      data: [] as unknown[],
      total: 0,
    }),
  ),
  findOne: vi.fn(
    async (_filter: Record<string, unknown>, _options?: Record<string, unknown>) =>
      null as Record<string, unknown> | null,
  ),
  createBookingWithPayment: vi.fn(
    async (_data: Record<string, unknown>): Promise<FacadeResult> => ({
      success: true,
      booking: { id: 'booking-1' },
      paymentResult: { success: true },
    }),
  ),
  initializeDI: vi.fn(),
}));

vi.mock('@/auth', () => ({ auth: () => h.auth() }));
vi.mock('@/lib/di/initialize', () => ({ initializeDI: () => h.initializeDI() }));
vi.mock('@/facades', () => ({
  serviceBookingFacade: {
    createBookingWithPayment: (data: Record<string, unknown>) => h.createBookingWithPayment(data),
  },
}));
vi.mock('@/repositories', () => ({
  getBookingRepository: () => ({
    findBookingsWithFilters: (
      filters: Record<string, unknown>,
      options: Record<string, unknown>,
    ) => h.findBookingsWithFilters(filters, options),
  }),
}));
vi.mock('@/lib/database/mongodb', () => ({
  getMongoClient: async () => ({
    db: () => ({
      collection: (_name: string) => ({
        findOne: (filter: Record<string, unknown>, options?: Record<string, unknown>) =>
          h.findOne(filter, options),
      }),
    }),
  }),
}));

vi.mock('@/builders', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/builders')>();

  class TestBookingQueryBuilder extends actual.BookingQueryBuilder {
    override build(): QueryOptions {
      const query = super.build();
      if (ctl.pagination === 'absent') {
        return { filters: query.filters, sort: query.sort } as QueryOptions;
      }
      if (ctl.pagination === 'no-limit') {
        const page = query.pagination.page;
        const offset = query.pagination.offset;
        return {
          filters: query.filters,
          sort: query.sort,
          pagination: {
            ...(typeof page === 'number' ? { page } : {}),
            ...(typeof offset === 'number' ? { offset } : {}),
          },
        };
      }
      if (ctl.pagination === 'no-page') {
        const limit = query.pagination.limit;
        const offset = query.pagination.offset;
        return {
          filters: query.filters,
          sort: query.sort,
          pagination: {
            ...(typeof limit === 'number' ? { limit } : {}),
            ...(typeof offset === 'number' ? { offset } : {}),
          },
        };
      }
      return query;
    }
  }

  return { ...actual, BookingQueryBuilder: TestBookingQueryBuilder };
});

import { logger } from '@/lib/logger';
import { GET, POST } from '@/app/api/bookings/route';

function queryFilters(): Record<string, unknown> {
  const filters = h.findBookingsWithFilters.mock.calls[0]?.[0];
  return filters ?? {};
}

function queryOptions(): { sort?: Record<string, number>; page?: number; limit?: number } {
  return (h.findBookingsWithFilters.mock.calls[0]?.[1] ?? {}) as {
    sort?: Record<string, number>;
    page?: number;
    limit?: number;
  };
}

async function fetchBookings(query = '') {
  return GET(new NextRequest(`http://localhost:3000/api/bookings${query}`));
}

async function post(payload: Record<string, unknown>) {
  const request = new NextRequest('http://localhost:3000/api/bookings', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ requesterId: 'req-1', providerId: 'prov-1', serviceType: 'HEALTH' }),
  });
  vi.spyOn(request, 'json').mockResolvedValue(payload);
  return POST(request);
}

function facadeArg(): Record<string, unknown> {
  const call = h.createBookingWithPayment.mock.calls.at(-1);
  if (!call) throw new Error('facade non appelée');
  return call[0];
}

beforeEach(() => {
  ctl.pagination = 'full';
  h.auth.mockReset();
  h.auth.mockResolvedValue({ user: { id: ADMIN_ID, roles: ['ADMIN'] } });
  h.findBookingsWithFilters.mockReset();
  h.findBookingsWithFilters.mockResolvedValue({ data: [], total: 0 });
  h.findOne.mockReset();
  h.findOne.mockResolvedValue(null);
  h.createBookingWithPayment.mockReset();
  h.createBookingWithPayment.mockResolvedValue({
    success: true,
    booking: { id: 'booking-1' },
    paymentResult: { success: true },
  });
});

describe('GET /api/bookings — authentification et rôles', () => {
  it.each([
    ['session absente', null],
    ['sans utilisateur', {}],
    ['sans identifiant', { user: { roles: ['ADMIN'] } }],
  ])('répond 401 si %s', async (_label, session) => {
    h.auth.mockResolvedValue(session);
    const res = await fetchBookings();
    expect(res.status).toBe(401);
    expect((await res.json()).error).toBe('Non autorisé');
  });

  it('un admin sans filtre voit toutes les réservations', async () => {
    const res = await fetchBookings();
    expect(res.status).toBe(200);
    const filters = queryFilters();
    expect(filters['requesterId']).toBeUndefined();
    expect(filters['providerId']).toBeUndefined();
    expect((await res.json()).data).toEqual([]);
  });

  it('un superadmin est traité comme un admin', async () => {
    h.auth.mockResolvedValue({ user: { id: ADMIN_ID, roles: ['SUPERADMIN'] } });
    const res = await fetchBookings('?roleFilter=ADMIN');
    expect(res.status).toBe(200);
    expect(queryFilters()['requesterId']).toBeUndefined();
  });

  it('un admin filtre par requester, par provider, ou les deux', async () => {
    await fetchBookings('?userId=u1');
    expect(queryFilters()['requesterId']).toBe('u1');
    expect(queryFilters()['providerId']).toBeUndefined();

    h.findBookingsWithFilters.mockClear();
    await fetchBookings('?providerId=p1');
    expect(queryFilters()['providerId']).toBe('p1');
    expect(queryFilters()['requesterId']).toBeUndefined();

    h.findBookingsWithFilters.mockClear();
    await fetchBookings('?userId=u1&providerId=p1&roleFilter=ALL');
    expect(queryFilters()['requesterId']).toBe('u1');
    expect(queryFilters()['providerId']).toBe('p1');
  });

  it('mappe une liste remplie', async () => {
    h.findBookingsWithFilters.mockResolvedValue({
      data: [{ id: 'b1', reservationNumber: 'RES-1', status: 'PENDING', serviceType: 'HEALTH' }],
      total: 1,
    });
    const res = await fetchBookings();
    const body = await res.json();
    expect(res.status).toBe(200);
    expect(body.data).toHaveLength(1);
    expect(body.pagination.total).toBe(1);
    expect(body.data[0].reservationNumber).toBe('RES-1');
  });

  it('un client ne voit que ses demandes', async () => {
    h.auth.mockResolvedValue({ user: { id: 'cust-1', roles: ['CUSTOMER'] } });
    const res = await fetchBookings();
    expect(res.status).toBe(200);
    expect(queryFilters()['requesterId']).toBe('cust-1');
  });

  it('un prestataire ne voit que ses attributions', async () => {
    h.auth.mockResolvedValue({ user: { id: 'prov-1', roles: ['PROVIDER'] } });
    const res = await fetchBookings();
    expect(res.status).toBe(200);
    expect(queryFilters()['providerId']).toBe('prov-1');
  });

  it('un double rôle suit viewMode', async () => {
    h.auth.mockResolvedValue({ user: { id: 'dual-1', roles: ['PROVIDER', 'CUSTOMER'] } });
    await fetchBookings('?viewMode=provider');
    expect(queryFilters()['providerId']).toBe('dual-1');

    h.findBookingsWithFilters.mockClear();
    await fetchBookings('?viewMode=customer');
    expect(queryFilters()['requesterId']).toBe('dual-1');
  });

  it.each([
    ['rôles absents', { id: 'x' }],
    ['rôles vides', { id: 'x', roles: [] as string[] }],
  ])('refuse un compte sans rôle exploitable (%s)', async (_label, user) => {
    h.auth.mockResolvedValue({ user });
    const res = await fetchBookings();
    expect(res.status).toBe(403);
  });

  it.each([
    ['document nul', null],
    ['sans champ', {}],
    ['portefeuille nul', { csmPortfolioProviderIds: null }],
    ['portefeuille vide', { csmPortfolioProviderIds: [] as string[] }],
  ])('CSM %s sans roleFilter renvoie une page vide', async (_label, doc) => {
    h.auth.mockResolvedValue({ user: { id: CSM_ID, roles: ['CSM'] } });
    h.findOne.mockResolvedValue(doc);
    const res = await fetchBookings();
    expect(res.status).toBe(200);
    expect((await res.json()).data).toEqual([]);
    expect(h.findBookingsWithFilters).not.toHaveBeenCalled();
  });

  it.each([
    ['document nul', null],
    ['sans champ', {}],
    ['portefeuille nul', { csmPortfolioProviderIds: null }],
    ['portefeuille vide', { csmPortfolioProviderIds: [] as string[] }],
  ])('CSM %s avec roleFilter=CSM renvoie une page vide', async (_label, doc) => {
    h.auth.mockResolvedValue({ user: { id: CSM_ID, roles: ['CSM'] } });
    h.findOne.mockResolvedValue(doc);
    const res = await fetchBookings('?roleFilter=CSM');
    expect(res.status).toBe(200);
    expect(h.findBookingsWithFilters).not.toHaveBeenCalled();
  });

  it.each([
    ['tous les rôles', ''],
    ['filtre CSM', '?roleFilter=CSM'],
  ])('CSM avec portefeuille (%s) filtre les prestataires', async (_label, query) => {
    h.auth.mockResolvedValue({ user: { id: CSM_ID, roles: ['CSM'] } });
    h.findOne.mockResolvedValue({ csmPortfolioProviderIds: ['p1', 'p2'] });
    const res = await fetchBookings(query);
    expect(res.status).toBe(200);
    expect(queryFilters()['providerId']).toEqual({ $in: ['p1', 'p2'] });
  });

  it('refuse roleFilter=CSM à un non-CSM', async () => {
    h.auth.mockResolvedValue({ user: { id: 'cust-1', roles: ['CUSTOMER'] } });
    expect((await fetchBookings('?roleFilter=CSM')).status).toBe(403);
  });

  it('roleFilter=CUSTOMER exige le rôle client', async () => {
    h.auth.mockResolvedValue({ user: { id: 'cust-1', roles: ['CUSTOMER'] } });
    expect((await fetchBookings('?roleFilter=CUSTOMER')).status).toBe(200);
    expect(queryFilters()['requesterId']).toBe('cust-1');

    h.auth.mockResolvedValue({ user: { id: 'prov-1', roles: ['PROVIDER'] } });
    expect((await fetchBookings('?roleFilter=CUSTOMER')).status).toBe(403);
  });

  it('roleFilter=PROVIDER exige le rôle prestataire', async () => {
    h.auth.mockResolvedValue({ user: { id: 'prov-1', roles: ['PROVIDER'] } });
    expect((await fetchBookings('?roleFilter=PROVIDER')).status).toBe(200);
    expect(queryFilters()['providerId']).toBe('prov-1');

    h.auth.mockResolvedValue({ user: { id: 'cust-1', roles: ['CUSTOMER'] } });
    expect((await fetchBookings('?roleFilter=PROVIDER')).status).toBe(403);
  });

  it('roleFilter=ADMIN est réservé aux admins', async () => {
    expect((await fetchBookings('?roleFilter=ADMIN')).status).toBe(200);
    h.auth.mockResolvedValue({ user: { id: 'cust-1', roles: ['CUSTOMER'] } });
    expect((await fetchBookings('?roleFilter=ADMIN')).status).toBe(403);
  });

  it('refuse un roleFilter inconnu, y compris pour un admin', async () => {
    expect((await fetchBookings('?roleFilter=NOPE')).status).toBe(403);
    h.auth.mockResolvedValue({ user: { id: 'cust-1', roles: ['CUSTOMER'] } });
    expect((await fetchBookings('?roleFilter=NOPE')).status).toBe(403);
  });
});

describe('GET /api/bookings — filtres, tri, pagination', () => {
  it('applique un statut et un paiement reconnus', async () => {
    const res = await fetchBookings('?status=CONFIRMED&paymentStatus=COMPLETED');
    expect(res.status).toBe(200);
    const filters = queryFilters();
    expect(filters['status']).toBe('CONFIRMED');
    expect(filters['metadata.paymentStatus']).toBe('confirmed');
  });

  it('ignore un statut et un paiement inconnus', async () => {
    const res = await fetchBookings('?status=NOPE&paymentStatus=NOPE');
    expect(res.status).toBe(200);
    const filters = queryFilters();
    expect(filters['status']).toBeUndefined();
    expect(filters['metadata.paymentStatus']).toBeUndefined();
  });

  it('pagine avec limit et offset, ou les valeurs par défaut', async () => {
    await fetchBookings();
    expect(queryOptions().page).toBe(1);
    expect(queryOptions().limit).toBe(50);

    h.findBookingsWithFilters.mockClear();
    await fetchBookings('?limit=10&offset=25');
    expect(queryOptions().page).toBe(3);
    expect(queryOptions().limit).toBe(10);
  });

  it.each([
    ['appointmentDate', 'asc', 'appointmentDate', 1],
    ['createdAt', 'desc', 'createdAt', -1],
    ['reservationNumber', 'asc', 'reservationNumber', 1],
    ['amount', 'desc', 'metadata.totalAmount', -1],
    ['completionRate', 'asc', 'metadata.currentStep', 1],
    ['inconnu', 'asc', 'createdAt', -1],
    ['createdAt', 'DESC', 'createdAt', -1],
  ] as const)('tri %s / %s', async (sortBy, sortOrder, field, dir) => {
    const res = await fetchBookings(`?sortBy=${sortBy}&sortOrder=${sortOrder}`);
    expect(res.status).toBe(200);
    expect(queryOptions().sort?.[field]).toBe(dir);
  });

  it('trie par createdAt desc sans sortBy', async () => {
    await fetchBookings();
    expect(queryOptions().sort?.['createdAt']).toBe(-1);
  });

  it.each(['absent', 'no-limit', 'no-page'] as const)(
    'complète la pagination quand le builder la rend %s',
    async (mode) => {
      ctl.pagination = mode;
      const res = await fetchBookings('?limit=10&offset=10');
      expect(res.status).toBe(200);
      const body = await res.json();
      expect(body.pagination.page).toBe(2);
      expect(body.pagination.limit).toBe(10);
    },
  );
});

describe('POST /api/bookings — avec paiement', () => {
  const base = {
    requesterId: 'req-1',
    providerId: 'prov-1',
    serviceType: 'HEALTH',
    payment: { amount: 1200, currency: 'EUR', paymentMethodId: 'pm_1' },
  };

  it('construit la façade depuis une date texte, un bénéficiaire texte et les options', async () => {
    const res = await post({
      ...base,
      serviceId: 'svc-9',
      appointmentDate: '2026-05-01T00:00:00.000Z',
      timeslot: '10:00-11:00',
      consultationMode: 'IN_PERSON',
      recipient: 'Jean Dupont',
      metadata: { origin: 'web' },
    });
    const body = await res.json();
    expect(res.status).toBe(200);
    expect(body.metadata.paymentResult.success).toBe(true);
    const arg = facadeArg();
    expect(arg['serviceId']).toBe('svc-9');
    expect(arg['appointmentDate']).toEqual(new Date('2026-05-01T00:00:00.000Z'));
    expect(arg['timeslot']).toBe('10:00-11:00');
    expect(arg['consultationMode']).toBe('IN_PERSON');
    expect(arg['recipient']).toBe('Jean Dupont');
    expect(arg['metadata']).toEqual({ origin: 'web' });
    expect(arg['payment']).toEqual(expect.objectContaining({ amount: 1200 }));
  });

  it('accepte une Date, un bénéficiaire objet, et les champs omis', async () => {
    const when = new Date('2026-05-02T00:00:00.000Z');
    const res = await post({
      ...base,
      appointmentDate: when,
      recipient: { firstName: 'Ada', lastName: 'Lovelace' },
    });
    expect(res.status).toBe(200);
    const arg = facadeArg();
    expect(arg['serviceId']).toBe('default');
    expect(arg['appointmentDate']).toBe(when);
    expect(arg['timeslot']).toBeUndefined();
    expect(arg['consultationMode']).toBeUndefined();
    expect(arg['recipient']).toBe('Ada Lovelace');
    expect(arg['metadata']).toBeUndefined();
  });

  it('fabrique la date du jour si elle est absente', async () => {
    const before = Date.now();
    await post(base);
    const arg = facadeArg();
    const when = arg['appointmentDate'];
    expect(when).toBeInstanceOf(Date);
    expect((when as Date).getTime()).toBeGreaterThanOrEqual(before - 1000);
  });

  it('propage l’erreur métier, ou le message par défaut', async () => {
    h.createBookingWithPayment.mockResolvedValueOnce({ success: false, error: 'stock épuisé' });
    const withMessage = await post(base);
    expect(withMessage.status).toBe(400);
    expect((await withMessage.json()).error).toBe('stock épuisé');

    h.createBookingWithPayment.mockResolvedValueOnce({ success: false });
    const fallback = await post(base);
    expect(fallback.status).toBe(400);
    expect((await fallback.json()).error).toBe('Erreur lors de la création de la réservation');
  });

  it('retrouve l’id via _id, ou aucun id', async () => {
    const info = vi.spyOn(logger, 'info').mockImplementation(() => undefined);
    try {
      h.createBookingWithPayment.mockResolvedValueOnce({
        success: true,
        booking: { id: '', _id: 'from-underscore' },
        paymentResult: { success: false },
      });
      expect((await post(base)).status).toBe(200);
      expect(info).toHaveBeenCalledWith(
        expect.objectContaining({ bookingId: 'from-underscore', paymentSuccess: false }),
        expect.stringContaining('Booking created'),
      );

      info.mockClear();
      h.createBookingWithPayment.mockResolvedValueOnce({
        success: true,
        booking: {},
      });
      expect((await post(base)).status).toBe(200);
      expect(info).toHaveBeenCalledWith(
        expect.objectContaining({ bookingId: undefined, paymentSuccess: undefined }),
        expect.any(String),
      );

      info.mockClear();
      h.createBookingWithPayment.mockResolvedValueOnce({ success: true, booking: null });
      expect((await post(base)).status).toBe(200);
      expect(info).toHaveBeenCalledWith(
        expect.objectContaining({ bookingId: undefined }),
        expect.any(String),
      );
    } finally {
      info.mockRestore();
    }
  });
});

describe('POST /api/bookings — sans paiement', () => {
  const base = {
    requesterId: 'req-1',
    providerId: 'prov-1',
    serviceType: 'HEALTH',
  };

  it('reprend les mêmes variantes de date et de bénéficiaire', async () => {
    const when = new Date('2026-07-01T00:00:00.000Z');
    await post({
      ...base,
      serviceId: 'svc-2',
      appointmentDate: '2026-06-01T00:00:00.000Z',
      timeslot: '09:00',
      consultationMode: 'TELEMEDICINE',
      recipient: 'Seul',
    });
    let arg = facadeArg();
    expect(arg['serviceId']).toBe('svc-2');
    expect(arg['appointmentDate']).toEqual(new Date('2026-06-01T00:00:00.000Z'));
    expect(arg['timeslot']).toBe('09:00');
    expect(arg['recipient']).toBe('Seul');
    expect(arg['payment']).toBeUndefined();

    await post({
      ...base,
      appointmentDate: when,
      recipient: { firstName: 'Lin', lastName: 'Yao' },
    });
    arg = facadeArg();
    expect(arg['serviceId']).toBe('default');
    expect(arg['appointmentDate']).toBe(when);
    expect(arg['timeslot']).toBeUndefined();
    expect(arg['consultationMode']).toBeUndefined();
    expect(arg['recipient']).toBe('Lin Yao');

    await post(base);
    arg = facadeArg();
    expect(arg['appointmentDate']).toBeInstanceOf(Date);
    expect(arg['recipient']).toBeUndefined();
  });

  it('propage l’échec sans paiement', async () => {
    h.createBookingWithPayment.mockResolvedValueOnce({ success: false, error: 'conflit' });
    expect((await (await post(base)).json()).error).toBe('conflit');

    h.createBookingWithPayment.mockResolvedValueOnce({ success: false });
    const res = await post(base);
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe('Erreur lors de la création de la réservation');
  });

  it('rejette un corps invalide', async () => {
    const request = new NextRequest('http://localhost:3000/api/bookings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ providerId: 'prov-1' }),
    });
    const res = await POST(request);
    expect(res.status).toBe(400);
  });
});

describe('GET /api/bookings — garde d’initialisation', () => {
  it('n’appelle pas initializeDI quand window est défini', async () => {
    h.initializeDI.mockClear();
    vi.stubGlobal('window', {});
    try {
      vi.resetModules();
      await import('@/app/api/bookings/route');
      expect(h.initializeDI).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
      vi.resetModules();
    }
  });
});
