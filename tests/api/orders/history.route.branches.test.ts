/**
 * Branches restantes de GET /api/orders/history.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { ObjectId } from 'mongodb';
import { BOOKING_STATUSES } from '@/lib/constants';

const USER = '507f1f77bcf86cd799439011';
const B1 = '507f1f77bcf86cd799439021';
const B2 = '507f1f77bcf86cd799439022';
const B3 = '507f1f77bcf86cd799439023';
const B4 = '507f1f77bcf86cd799439024';
const B5 = '507f1f77bcf86cd799439025';
const B6 = '507f1f77bcf86cd799439026';
const B7 = '507f1f77bcf86cd799439027';
const P1 = '507f1f77bcf86cd799439031';
const P2 = '507f1f77bcf86cd799439032';
const P3 = '507f1f77bcf86cd799439033';
const P4 = '507f1f77bcf86cd799439034';
const P5 = '507f1f77bcf86cd799439035';
const P6 = '507f1f77bcf86cd799439036';

const h = vi.hoisted(() => ({
  auth: vi.fn(),
  findBookingsWithFilters: vi.fn(),
  findAll: vi.fn(),
  bookingFind: vi.fn(),
  userFind: vi.fn(),
  reviewsToArray: vi.fn(),
  dbConnect: vi.fn(),
}));

vi.mock('@/auth', () => ({ auth: () => h.auth() }));
vi.mock('@/lib/mongodb', () => ({
  default: () => h.dbConnect(),
  getMongoClient: async () => ({
    db: () => ({
      collection: () => ({
        find: () => ({ toArray: () => h.reviewsToArray() }),
      }),
    }),
  }),
}));
vi.mock('@/repositories', () => ({
  getBookingRepository: () => ({
    findBookingsWithFilters: (filters: Record<string, unknown>, options: Record<string, unknown>) =>
      h.findBookingsWithFilters(filters, options),
  }),
  getInvoiceRepository: () => ({
    findAll: (filters: Record<string, unknown>) => h.findAll(filters),
  }),
}));
vi.mock('@/models/Booking', () => ({ default: { find: () => h.bookingFind() } }));
vi.mock('@/models/User', () => ({ default: { find: () => h.userFind() } }));
vi.mock('@/lib/logger', () => ({
  childLogger: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() }),
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

import { GET } from '@/app/api/orders/history/route';

function provider(id: string, extra: Record<string, unknown>) {
  return { _id: new ObjectId(id), ...extra };
}

describe('GET /api/orders/history — branches', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    h.auth.mockResolvedValue({ user: { id: USER } } as never);
    h.dbConnect.mockResolvedValue(undefined);
    h.findAll.mockImplementation(async (filter: Record<string, unknown>) => {
      if (filter['providerId'] === P1) return [{ id: 'inv-1', invoiceNumber: 'INV-1' }];
      if (filter['providerId'] === P2) return [{ _id: 'inv-2' }];
      return [];
    });
    h.reviewsToArray.mockResolvedValue([]);
    h.bookingFind.mockReturnValue({ lean: vi.fn(async () => []) });
    h.userFind.mockReturnValue({ select: () => ({ lean: vi.fn(async () => []) }) });
    h.findBookingsWithFilters.mockResolvedValue({ data: [] });
  });

  it('refuse une session sans identifiant et une panne de lecture', async () => {
    h.auth.mockResolvedValue({ user: {} } as never);
    expect((await GET(new NextRequest('http://localhost/api/orders/history'))).status).toBe(401);

    h.auth.mockResolvedValue({ user: { id: USER } } as never);
    h.findBookingsWithFilters.mockRejectedValueOnce(new Error('db'));
    const failed = await GET(new NextRequest('http://localhost/api/orders/history'));
    expect(failed.status).toBe(500);
    expect((await failed.json()).error).toContain('historique');
  });

  it('mappe les statuts, prestataires, factures et avis', async () => {
    const createdAt = new Date('2026-01-01T00:00:00.000Z');
    const updatedAt = new Date('2026-02-01T00:00:00.000Z');
    h.findBookingsWithFilters.mockResolvedValue({
      data: [
        { id: 'pending', status: BOOKING_STATUSES.PENDING, providerId: P1, createdAt, updatedAt },
        { id: B1, status: BOOKING_STATUSES.FINISHED, providerId: P1, createdAt, updatedAt },
        { _id: B2, status: BOOKING_STATUSES.CANCELLED, providerId: P2, createdAt, updatedAt },
        { id: B3, status: BOOKING_STATUSES.FINISHED, providerId: P3, createdAt, updatedAt },
        { id: B4, status: BOOKING_STATUSES.CANCELLED, providerId: P4, createdAt, updatedAt },
        { id: B5, status: BOOKING_STATUSES.FINISHED, providerId: P5, createdAt },
        { id: B6, status: BOOKING_STATUSES.CANCELLED, providerId: P6, createdAt, updatedAt },
        { id: B7, status: BOOKING_STATUSES.FINISHED, createdAt, updatedAt },
      ],
    });
    h.bookingFind.mockReturnValue({
      lean: vi.fn(async () => [
        {
          _id: new ObjectId(B1),
          status: 'FINISHED',
          reservationNumber: 'RES-1',
          selectedService: { name: 'Consult', price: 80 },
        },
        { _id: new ObjectId(B2), status: 'cancelled' },
        { _id: new ObjectId(B3) },
        { _id: new ObjectId(B4), status: 'finished' },
      ]),
    });
    h.userFind.mockReturnValue({
      select: () => ({
        lean: vi.fn(async () => [
          provider(P1, { name: 'Dr Bah', avatar: 'a.png' }),
          provider(P2, { firstName: 'Awa', lastName: 'Diop' }),
          provider(P3, { firstName: 'Sam' }),
          provider(P4, { lastName: 'Ndiaye' }),
          provider(P5, { firstName: '', lastName: '' }),
        ]),
      }),
    });
    h.reviewsToArray.mockResolvedValue([
      { bookingId: B1, rating: 5, comment: 'bien', createdAt },
      { bookingId: B2, rating: 4, review: 'correct', reviewedAt: updatedAt },
      { bookingId: B3, rating: 3 },
      { rating: 1 },
    ]);

    const res = await GET(
      new NextRequest('http://localhost/api/orders/history', { headers: { 'x-request-id': 'req-hist' } }),
    );
    const body = await res.json();
    expect(res.status).toBe(200);
    const orders = body.orders as Array<Record<string, unknown>>;
    expect(orders).toHaveLength(7);

    const byId = new Map(orders.map((order) => [String(order['bookingId']), order]));
    const first = byId.get(B1);
    expect(first?.['status']).toBe('finished');
    expect(first?.['providerName']).toBe('Dr Bah');
    expect(first?.['providerAvatar']).toBe('a.png');
    expect(first?.['serviceName']).toBe('Consult');
    expect(first?.['amount']).toBe(80);
    expect(first?.['orderNumber']).toBe('RES-1');
    expect(first?.['invoiceId']).toBe('inv-1');
    expect(first?.['invoiceNumber']).toBe('INV-1');
    expect(first?.['rating']).toBe(5);
    expect(first?.['review']).toBe('bien');
    expect(first?.['canReorder']).toBe(true);
    expect(first?.['cancelledDate']).toBeUndefined();

    const second = byId.get(B2);
    expect(second?.['status']).toBe('cancelled');
    expect(second?.['providerName']).toBe('Awa Diop');
    expect(second?.['invoiceId']).toBe('inv-2');
    expect(second?.['invoiceNumber']).toBeUndefined();
    expect(second?.['review']).toBe('correct');
    expect(second?.['canReorder']).toBe(false);
    expect(second?.['orderNumber']).toBe(`CMD-${B2.slice(-6)}`);
    expect(second?.['serviceName']).toBe('Service de santé');
    expect(second?.['amount']).toBe(0);

    expect(byId.get(B3)?.['providerName']).toBe('Sam');
    expect(byId.get(B3)?.['review']).toBeUndefined();
    expect(byId.get(B3)?.['status']).toBe('finished');

    const fourth = byId.get(B4);
    expect(fourth?.['status']).toBe('finished');
    expect(fourth?.['canReorder']).toBe(true);
    expect(fourth?.['cancelledDate']).toBeTruthy();
    expect(fourth?.['providerName']).toBe('Ndiaye');

    expect(byId.get(B5)?.['providerName']).toBe('');
    expect(byId.get(B5)?.['completedDate']).toBeTruthy();
    expect(byId.get(B6)?.['providerName']).toBe('Prestataire');
    expect(byId.get(B6)?.['providerAvatar']).toBeUndefined();
    expect(byId.get(B7)?.['providerName']).toBe('Prestataire');
    expect(byId.get(B7)?.['providerId']).toBeUndefined();
  });
});
