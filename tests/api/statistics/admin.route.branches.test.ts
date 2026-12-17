// @vitest-environment node
/**
 * Branches encore ouvertes de GET /api/statistics/admin.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const h = vi.hoisted(() => ({
  auth: vi.fn(async (): Promise<unknown> => ({
    user: { id: 'admin-1', roles: ['SUPERADMIN'] },
  })),
  findAll: vi.fn(async (_query: Record<string, unknown>) => [] as Array<Record<string, unknown>>),
  findTransactions: vi.fn(async (_query: Record<string, unknown>, _page: Record<string, unknown>) => ({
    data: [] as unknown[] | null,
  })),
  findBookings: vi.fn(async (_query: Record<string, unknown>, _page: Record<string, unknown>) => ({
    data: [] as unknown[] | null,
  })),
  findComplaints: vi.fn(async (_query: Record<string, unknown>, _page: Record<string, unknown>) => ({
    data: [] as Array<Record<string, unknown>> | undefined,
  })),
}));

vi.mock('@/auth', () => ({ auth: () => h.auth() }));
vi.mock('@/lib/logger', () => ({
  childLogger: (_ctx: Record<string, unknown>) => ({
    info: vi.fn((_meta?: unknown, _msg?: unknown) => undefined),
    warn: vi.fn((_meta?: unknown, _msg?: unknown) => undefined),
    error: vi.fn((_meta?: unknown, _msg?: unknown) => undefined),
    debug: vi.fn((_meta?: unknown, _msg?: unknown) => undefined),
  }),
}));
vi.mock('@/repositories', () => ({
  getUserRepository: () => ({ findAll: (query: Record<string, unknown>) => h.findAll(query) }),
  getTransactionRepository: () => ({
    findTransactionsWithFilters: (query: Record<string, unknown>, page: Record<string, unknown>) =>
      h.findTransactions(query, page),
  }),
  getBookingRepository: () => ({
    findBookingsWithFilters: (query: Record<string, unknown>, page: Record<string, unknown>) =>
      h.findBookings(query, page),
  }),
  getComplaintRepository: () => ({
    findComplaintsWithFilters: (query: Record<string, unknown>, page: Record<string, unknown>) =>
      h.findComplaints(query, page),
  }),
}));

import { GET } from '@/app/api/statistics/admin/route';

function get(withHeaders: boolean) {
  if (withHeaders) {
    return GET(
      new NextRequest('http://localhost/api/statistics/admin', {
        headers: { 'x-request-id': 'req-admin' },
      }),
    );
  }
  return GET(new NextRequest('http://localhost/api/statistics/admin'));
}

const now = new Date();
const thisMonth = new Date(now.getFullYear(), now.getMonth(), 2).toISOString();
const lastYear = new Date(now.getFullYear() - 1, 0, 15).toISOString();

beforeEach(() => {
  vi.clearAllMocks();
  h.auth.mockResolvedValue({ user: { id: 'admin-1', roles: ['SUPERADMIN'] } });
  h.findAll.mockResolvedValue([]);
  h.findTransactions.mockResolvedValue({ data: [] });
  h.findBookings.mockResolvedValue({ data: [] });
  h.findComplaints.mockResolvedValue({ data: [] });
});

describe('branches restantes /api/statistics/admin', () => {
  it('refuse un visiteur, un rôle manquant et un non-admin', async () => {
    h.auth.mockResolvedValueOnce(null);
    expect((await get(true)).status).toBe(401);

    h.auth.mockResolvedValueOnce({ user: { id: 'a' } });
    expect((await get(false)).status).toBe(403);

    h.auth.mockResolvedValueOnce({ user: { id: 'a', roles: ['CUSTOMER'] } });
    expect((await get(true)).status).toBe(403);
  });

  it('compte les rôles, ignore les listes nulles et les réclamations ouvertes', async () => {
    h.findAll.mockResolvedValueOnce([
      { roles: ['CUSTOMER'], createdAt: thisMonth },
      { roles: 'PROVIDER', createdat: thisMonth },
      { roles: ['CSM'] },
      { roles: 'CUSTOMER', createdAt: lastYear },
      { roles: ['GUEST'], createdAt: thisMonth },
    ]);
    h.findTransactions.mockResolvedValueOnce({ data: null });
    h.findBookings.mockResolvedValueOnce({ data: null });
    h.findComplaints.mockResolvedValueOnce({
      data: [{ status: 'OPEN' }, { status: 'IN_PROGRESS' }, { status: 'CLOSED' }],
    });

    const response = await get(false);
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.statistics.totalUsers).toEqual({
      all: 5,
      customers: 2,
      providers: 1,
      csm: 1,
    });
    expect(body.statistics.newRegistrations).toBe(4);
    expect(body.statistics.openSupportTickets).toBe(2);
    expect(body.statistics.platformRevenue).toBe(0);
  });

  it('conserve zéro ticket si la lecture échoue, et 500 si les utilisateurs échouent', async () => {
    h.findComplaints.mockRejectedValueOnce(new Error('tickets'));
    const response = await get(true);
    expect(response.status).toBe(200);
    expect((await response.json()).statistics.openSupportTickets).toBe(0);

    h.findAll.mockRejectedValueOnce(new Error('users'));
    expect((await get(false)).status).toBe(500);
  });
});
