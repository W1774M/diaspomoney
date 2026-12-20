/**
 * Statistiques super-admin : coupe enabled, chargement, erreur et tableaux vides.
 */
import { renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const platform = vi.hoisted(() => ({
  statistics: null as null | {
    overview: {
      totalUsers: number;
      totalCustomers: number;
      totalProviders: number;
      totalBookings: number;
      completedBookings: number;
      totalTransactions: number;
      completedTransactions: number;
      revenueThisMonth: number;
      newUsersThisMonth: number;
      totalRevenue: number;
      totalPayments?: number;
    };
    charts: {
      monthlyData: Array<{
        month: string;
        revenue: number;
        transactions: number;
        bookings: number;
        newUsers: number;
      }>;
      usersByRole: { customers: number; providers: number; admins: number; others: number };
      bookingsByStatus: { completed: number; pending: number; cancelled: number; others: number };
      topServices: Array<{ name: string; count: number }>;
    };
  },
  loading: true,
  error: null as string | null,
}));

vi.mock('@/hooks/statistics/usePlatformStatistics', () => ({
  usePlatformStatistics: () => ({
    statistics: platform.statistics,
    loading: platform.loading,
    error: platform.error,
    refetch: vi.fn(),
  }),
}));

import { useSuperAdminStats } from '@/hooks/statistics/useSuperAdminStats';

function payload(totalPayments?: number) {
  return {
    overview: {
      totalUsers: 4,
      totalCustomers: 3,
      totalProviders: 1,
      totalBookings: 0,
      completedBookings: 0,
      totalTransactions: 0,
      completedTransactions: 0,
      revenueThisMonth: 0,
      newUsersThisMonth: 0,
      totalRevenue: 20,
      ...(totalPayments !== undefined ? { totalPayments } : {}),
    },
    charts: {
      monthlyData: [],
      usersByRole: { customers: 3, providers: 1, admins: 0, others: 0 },
      bookingsByStatus: { completed: 0, pending: 0, cancelled: 0, others: 0 },
      topServices: [],
    },
  };
}

describe('useSuperAdminStats — branches restantes', () => {
  beforeEach(() => {
    platform.statistics = null;
    platform.loading = true;
    platform.error = null;
  });

  it('reste coupé si disabled, puis expose chargement et erreur sans données', () => {
    platform.error = 'Erreur lors de la récupération des statistiques';
    const { result, rerender } = renderHook(
      ({ enabled }: { enabled: boolean }) => useSuperAdminStats({ enabled }),
      { initialProps: { enabled: false } },
    );

    expect(result.current.stats).toBeNull();
    expect(result.current.loading).toBe(true);
    expect(result.current.error).toBe('Erreur lors de la récupération des statistiques');

    platform.statistics = payload(9);
    rerender({ enabled: false });
    expect(result.current.stats).toBeNull();

    rerender({ enabled: true });
    expect(result.current.stats).toEqual({
      totalPayments: 0,
      totalRevenue: 0,
      loading: true,
    });
    expect(result.current.stats?.charts).toBeUndefined();

    platform.loading = false;
    platform.statistics = null;
    platform.error = 'Erreur inconnue';
    rerender({ enabled: true });
    expect(result.current.loading).toBe(false);
    expect(result.current.error).toBe('Erreur inconnue');
    expect(result.current.stats).toEqual({
      totalPayments: 0,
      totalRevenue: 0,
      loading: true,
    });
  });

  it('reprend les paiements présents et les tableaux vides, ou zéro si le total manque', () => {
    platform.loading = false;
    platform.statistics = payload();
    platform.error = null;

    const { result, rerender } = renderHook(() => useSuperAdminStats({ enabled: true }));
    expect(result.current.loading).toBe(false);
    expect(result.current.error).toBeNull();
    expect(result.current.stats).toMatchObject({
      totalPayments: 0,
      totalRevenue: 20,
      loading: false,
    });
    expect(result.current.stats?.charts?.monthlyData).toEqual([]);
    expect(result.current.stats?.charts?.topServices).toEqual([]);
    expect(result.current.stats?.overview?.totalUsers).toBe(4);
    expect(result.current.stats?.overview).not.toHaveProperty('totalPayments');

    platform.statistics = {
      ...payload(0),
      charts: {
        ...payload(0).charts,
        monthlyData: [{ month: 'juin', revenue: 20, transactions: 1, bookings: 0, newUsers: 1 }],
        topServices: [{ name: 'Consultation', count: 2 }],
      },
    };
    rerender();
    expect(result.current.stats?.totalPayments).toBe(0);
    expect(result.current.stats?.charts?.monthlyData).toHaveLength(1);
    expect(result.current.stats?.charts?.topServices).toEqual([
      { name: 'Consultation', count: 2 },
    ]);

    platform.statistics = payload(7);
    rerender();
    expect(result.current.stats?.totalPayments).toBe(7);
    expect(result.current.stats?.totalRevenue).toBe(20);
    expect(result.current.stats?.charts?.monthlyData).toEqual([]);
  });
});
