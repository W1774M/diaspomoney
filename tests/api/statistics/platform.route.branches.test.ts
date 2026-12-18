/**
 * Branches restantes de GET /api/statistics/platform.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const h = vi.hoisted(() => ({
  auth: vi.fn(),
  users: vi.fn(),
  bookings: vi.fn(),
  transactions: vi.fn(),
  invoices: vi.fn(),
}));

vi.mock('@/auth', () => ({ auth: () => h.auth() }));
vi.mock('@/repositories', () => ({
  getUserRepository: () => ({ findAll: h.users }),
  getBookingRepository: () => ({ findBookingsWithFilters: h.bookings }),
  getTransactionRepository: () => ({ findTransactionsWithFilters: h.transactions }),
  getInvoiceRepository: () => ({ findInvoicesWithFilters: h.invoices }),
}));

import { GET } from '@/app/api/statistics/platform/route';

const now = new Date();
const thisMonth = new Date(now.getFullYear(), now.getMonth(), 12).toISOString();
const lastYear = new Date(now.getFullYear() - 1, 0, 15).toISOString();

function page(data: unknown) {
  return { data };
}

beforeEach(() => {
  vi.clearAllMocks();
  h.auth.mockResolvedValue({ user: { id: 'root', roles: ['SUPERADMIN'] } });
});

describe('GET /api/statistics/platform — branches', () => {
  it('compte les rôles, les statuts et les services sous toutes leurs formes', async () => {
    h.users.mockResolvedValue([
      { roles: ['CUSTOMER'], createdAt: thisMonth },
      { roles: 'PROVIDER', createdat: lastYear },
      { roles: ['ADMIN'] },
      { roles: ['CSM'], createdAt: lastYear },
      { roles: 'CUSTOMER', createdat: thisMonth },
      { roles: ['PROVIDER'], createdAt: lastYear },
    ]);
    h.bookings.mockResolvedValue(
      page([
        { status: 'FINISHED', createdAt: thisMonth, selectedService: { name: 'Soin' } },
        { status: 'FINISHED', createdAt: lastYear, selectedService: { name: 'Soin' } },
        { status: 'PENDING', createdAt: thisMonth, serviceId: 'svc-1' },
        { status: 'CANCELLED', createdAt: thisMonth },
        { status: 'CONFIRMED', createdAt: thisMonth, selectedService: { name: 'Autre' } },
        { status: 'CONFIRMED' },
      ]),
    );
    h.transactions.mockResolvedValue(
      page([
        { status: 'COMPLETED', amount: 10, createdAt: thisMonth },
        { status: 'PENDING', amount: 4, createdAt: thisMonth },
      ]),
    );
    h.invoices.mockResolvedValue(
      page([
        { status: 'PAID' },
        { status: 'SENT' },
        { status: 'PENDING' },
        { status: 'DRAFT' },
      ]),
    );

    const res = await GET(
      new NextRequest('http://localhost/api/statistics/platform', {
        headers: { 'x-request-id': 'req-platform' },
      }),
    );
    const body = await res.json();
    expect(res.status).toBe(200);
    expect(body.statistics.overview).toMatchObject({
      totalUsers: 6,
      totalCustomers: 2,
      totalProviders: 2,
      totalAdmins: 1,
      newUsersThisMonth: 3,
      totalBookings: 6,
      completedBookings: 2,
      totalTransactions: 2,
      completedTransactions: 1,
      totalInvoices: 4,
      paidInvoices: 1,
      pendingInvoices: 2,
      totalRevenue: 10,
    });
    expect(body.statistics.charts.usersByRole.others).toBe(1);
    expect(body.statistics.charts.bookingsByStatus).toMatchObject({
      completed: 2,
      pending: 1,
      cancelled: 1,
      others: 2,
    });
    expect(body.statistics.charts.topServices[0]).toEqual({ name: 'Soin', count: 2 });
    expect(body.statistics.charts.monthlyData).toHaveLength(12);
  });

  it('remplace des listes absentes et isole une panne', async () => {
    h.users.mockResolvedValueOnce([]);
    h.bookings.mockResolvedValueOnce({});
    h.transactions.mockResolvedValueOnce({});
    h.invoices.mockResolvedValueOnce({});
    const empty = await GET(new NextRequest('http://localhost/api/statistics/platform'));
    const body = await empty.json();
    expect(body.statistics.overview.totalBookings).toBe(0);

    h.auth.mockResolvedValueOnce(null);
    expect((await GET(new NextRequest('http://localhost/api/statistics/platform'))).status).toBe(401);

    h.auth.mockResolvedValueOnce({ user: {} });
    expect((await GET(new NextRequest('http://localhost/api/statistics/platform'))).status).toBe(401);

    h.users.mockRejectedValueOnce(new Error('mongo'));
    expect((await GET(new NextRequest('http://localhost/api/statistics/platform'))).status).toBe(500);
  });
});
