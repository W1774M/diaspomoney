/**
 * Branches restantes de GET /api/admin/bookings/progress.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { ROLES } from '@/lib/constants';

const h = vi.hoisted(() => ({
  auth: vi.fn(async (): Promise<unknown> => ({
    user: { id: 'admin-1', roles: ['SUPERADMIN'] },
  })),
  getBookings: vi.fn(async (_query?: unknown) => ({ data: [] as unknown[] })),
}));

vi.mock('@/auth', () => ({ auth: () => h.auth() }));
vi.mock('@/services/booking/booking.service', () => ({
  bookingService: {
    getBookings: (query: unknown) => h.getBookings(query),
  },
}));
vi.mock('@/lib/logger', () => ({
  childLogger: (_ctx?: unknown) => ({
    info: vi.fn((_meta?: unknown, _msg?: unknown) => undefined),
    warn: vi.fn((_meta?: unknown, _msg?: unknown) => undefined),
    error: vi.fn((_meta?: unknown, _msg?: unknown) => undefined),
    debug: vi.fn((_meta?: unknown, _msg?: unknown) => undefined),
  }),
}));

import { GET } from '@/app/api/admin/bookings/progress/route';

function get(requestId?: string) {
  const headers = new Headers();
  if (requestId) headers.set('x-request-id', requestId);
  return GET(new NextRequest('http://localhost/api/admin/bookings/progress', { headers }));
}

beforeEach(() => {
  vi.clearAllMocks();
  h.auth.mockResolvedValue({ user: { id: 'admin-1', roles: [ROLES.SUPERADMIN] } });
  h.getBookings.mockResolvedValue({ data: [] });
});

describe('GET /api/admin/bookings/progress — branches', () => {
  it('accepte superadmin avec rôles absents puis liste vide sans data', async () => {
    h.auth.mockResolvedValueOnce({ user: { id: 'admin-1', roles: [ROLES.SUPERADMIN] } });
    h.getBookings.mockResolvedValueOnce({} as never);
    const empty = await get('req-progress');
    expect(empty.status).toBe(200);
    expect((await empty.json()).bookings).toEqual([]);

    h.auth.mockResolvedValueOnce({ user: { id: 'admin-1' } });
    expect((await get()).status).toBe(403);
  });

  it('applique les fallbacks metadata, id et tri', async () => {
    h.getBookings.mockResolvedValueOnce({
      data: [
        {
          _id: { toString: () => 'only-oid' },
          reservationNumber: 'R-fallback',
          requesterId: 'r1',
          status: 'PENDING',
          serviceType: 'HEALTH',
          createdAt: new Date('2026-01-01'),
          updatedAt: new Date('2026-03-01'),
          metadata: {
            progressHistory: { legacy: true },
          },
        },
        {
          id: 'with-dates',
          reservationNumber: 'R-dates',
          requesterId: 'r2',
          status: 'PENDING',
          serviceType: 'BTP',
          createdAt: new Date('2026-01-02'),
          updatedAt: undefined,
          metadata: undefined,
        },
        {
          id: 'no-dates',
          reservationNumber: 'R-zero',
          requesterId: 'r3',
          status: 'PENDING',
          serviceType: 'EDUCATION',
          metadata: {
            lastUpdatedAt: '2026-04-01T00:00:00.000Z',
            currentStep: 2,
            stepName: 'paiement',
            progressHistory: [{ step: 2 }],
          },
        },
      ],
    });

    const res = await get();
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.bookings[0].id).toBe('no-dates');
    expect(body.bookings[1]).toMatchObject({
      id: 'only-oid',
      currentStep: 0,
      stepName: 'Non démarré',
      progressHistory: [],
    });
    expect(body.bookings[2].id).toBe('with-dates');
    expect(body.bookings[2].currentStep).toBe(0);
    expect(body.bookings[2].stepName).toBe('Non démarré');
  });
});
