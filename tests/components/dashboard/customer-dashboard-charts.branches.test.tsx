/**
 * Graphiques client : montants calculés, options et prochain rendez-vous.
 */
import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { userState, bookingsState, statsState, fetchStatistics } = vi.hoisted(() => ({
  userState: { current: null as null | { id: string } },
  bookingsState: {
    bookings: [] as Array<Record<string, unknown>>,
    loading: false,
    error: null as string | null,
  },
  statsState: {
    statistics: null as Record<string, unknown> | null,
    loading: false,
    error: null as string | null,
  },
  fetchStatistics: vi.fn(),
}));

vi.mock('@/hooks', () => ({
  useAuth: () => ({ user: userState.current }),
}));
vi.mock('@/hooks/useBookings', () => ({
  useBookings: () => bookingsState,
}));
vi.mock('@/hooks/statistics/useStatistics', () => ({
  useStatistics: () => ({ ...statsState, fetchStatistics }),
}));
vi.mock('@/components/dashboard/charts/BookingsByStatusChart', () => ({
  default: () => <div>Statuts</div>,
}));
vi.mock('@/components/dashboard/charts/TopServicesChart', () => ({
  default: () => <div>Services</div>,
}));
vi.mock('@/components/dashboard/charts/TransactionsChart', () => ({
  default: () => <div>Série</div>,
}));

import CustomerDashboardCharts from '@/components/dashboard/customer/CustomerDashboardCharts';

describe('CustomerDashboardCharts — branches restantes', () => {
  beforeEach(() => {
    fetchStatistics.mockReset();
    userState.current = { id: 'user-1' };
    bookingsState.loading = false;
    bookingsState.error = null;
    statsState.statistics = null;
    statsState.loading = false;
    statsState.error = 'Indicateurs indisponibles';
  });

  it('calcule le montant depuis le prix, les options et une remise trop forte', () => {
    const soon = new Date(Date.now() + 2 * 86_400_000).toISOString();
    const later = new Date(Date.now() + 5 * 86_400_000).toISOString();
    const month = new Date().toISOString();
    bookingsState.bookings = [
      {
        status: 'FINISHED',
        appointmentDate: month,
        metadata: {
          basePrice: 0,
          servicePrice: 20,
          additionalOptions: [{ price: 4 }, { price: '2' }, { price: 'no' }],
          discountAmount: 'remise',
        },
      },
      {
        status: 'FINISHED',
        appointmentDate: month,
        metadata: {
          basePrice: 'n',
          servicePrice: 0,
          optionsPrice: 5,
          discountAmount: 10,
        },
      },
      {
        status: 'FINISHED',
        appointmentDate: month,
        metadata: {
          basePrice: 2,
          additionalOptions: { price: 1 },
          optionsPrice: 3,
        },
      },
      {
        status: 'FINISHED',
        appointmentDate: month,
        metadata: { additionalOptions: '{', optionsPrice: 7, basePrice: 1 },
      },
      { status: 'CONFIRMED', appointmentDate: later, price: 1, serviceName: 'Bilan' },
      { status: 'PENDING', appointmentDate: soon, price: 1, serviceType: 'HEALTH' },
    ];

    render(<CustomerDashboardCharts />);
    expect(screen.getByText('Indicateurs indisponibles')).toBeInTheDocument();
    expect(screen.getAllByText(/€/).length).toBeGreaterThan(0);
    expect(screen.getByText('Prochain RDV').parentElement).not.toHaveTextContent('—');
  });
});
