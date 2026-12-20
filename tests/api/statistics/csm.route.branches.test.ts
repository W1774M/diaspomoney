/**
 * Branches restantes de GET /api/statistics/csm.
 */
import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ObjectId } from 'mongodb';
import { ROLES } from '@/lib/constants';

const CSM_ID = '507f1f77bcf86cd799439011';
const PROV_ID = '507f1f77bcf86cd799439022';

const h = vi.hoisted(() => {
  const toArray = vi.fn(async () => [] as unknown[]);
  const bookingsFind = vi.fn((_q?: unknown) => ({ toArray }));
  return {
    auth: vi.fn(async (): Promise<unknown> => ({
      user: { id: CSM_ID, roles: [ROLES.CSM] },
    })),
    usersFindOne: vi.fn(async () => ({
      _id: new ObjectId(CSM_ID),
      csmPortfolioProviderIds: [PROV_ID],
    })),
    bookingsFind,
    toArray,
    findComplaintsWithFilters: vi.fn(async () => ({ data: [] as unknown[] })),
  };
});

vi.mock('@/auth', () => ({ auth: () => h.auth() }));
vi.mock('@/lib/database/mongodb', () => ({
  getMongoClient: vi.fn(async () => ({
    db: () => ({
      collection: (name: string) => {
        if (name === 'users') {
          return { findOne: h.usersFindOne };
        }
        return { find: h.bookingsFind };
      },
    }),
  })),
}));
vi.mock('@/repositories', () => ({
  getComplaintRepository: () => ({
    findComplaintsWithFilters: h.findComplaintsWithFilters,
  }),
}));
vi.mock('@/lib/logger', () => ({
  childLogger: () => ({
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  }),
}));

import { GET } from '@/app/api/statistics/csm/route';

beforeEach(() => {
  vi.clearAllMocks();
  h.auth.mockResolvedValue({ user: { id: CSM_ID, roles: [ROLES.CSM] } });
  h.usersFindOne.mockResolvedValue({
    _id: new ObjectId(CSM_ID),
    csmPortfolioProviderIds: [PROV_ID],
  });
  h.toArray.mockResolvedValue([]);
  h.findComplaintsWithFilters.mockResolvedValue({ data: [] });
});

describe('GET /api/statistics/csm — branches', () => {
  it('traite roles absents et portefeuille undefined', async () => {
    h.auth.mockResolvedValueOnce({ user: { id: CSM_ID } });
    expect((await GET(new NextRequest('http://localhost/api/statistics/csm'))).status).toBe(403);

    h.auth.mockResolvedValueOnce({ user: { id: CSM_ID, roles: [ROLES.CSM] } });
    h.usersFindOne.mockResolvedValueOnce({ _id: new ObjectId(CSM_ID) } as never);
    const res = await GET(new NextRequest('http://localhost/api/statistics/csm'));
    const body = await res.json();
    expect(res.status).toBe(200);
    expect(body.statistics.managedOrders).toBe(0);
  });

  it('ignore bookings sans requesterId et satisfaction à 0', async () => {
    h.toArray.mockResolvedValueOnce([
      { id: 'b1', providerId: PROV_ID, status: 'PENDING' },
      { providerId: PROV_ID, status: 'FINISHED', requesterId: 'c1' },
    ]);
    h.findComplaintsWithFilters.mockResolvedValueOnce({
      data: [
        { status: 'CLOSED', appointmentId: 'b1' },
        { status: 'RESOLVED' },
      ],
    });

    const res = await GET(new NextRequest('http://localhost/api/statistics/csm'));
    const body = await res.json();
    expect(res.status).toBe(200);
    expect(body.statistics.assignedClients).toBe(1);
    expect(body.statistics.satisfactionRate).toBe(50);
    expect(body.statistics.resolvedTickets).toBe(1);
  });

  it('satisfaction 0 quand aucun booking', async () => {
    h.toArray.mockResolvedValueOnce([]);
    const res = await GET(new NextRequest('http://localhost/api/statistics/csm'));
    const body = await res.json();
    expect(body.statistics.satisfactionRate).toBe(0);
  });

  it('répond 500 si mongo users échoue', async () => {
    h.usersFindOne.mockRejectedValueOnce(new Error('mongo'));
    expect((await GET(new NextRequest('http://localhost/api/statistics/csm'))).status).toBe(500);
  });
});
