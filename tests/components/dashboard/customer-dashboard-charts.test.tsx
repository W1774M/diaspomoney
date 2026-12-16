/**
 * Graphiques client : KPI depuis l'API, repli sur les réservations, erreur et chargement.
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
  default: ({ data }: { data: { completed: number; pending: number; cancelled: number; others: number } }) => (
    <div>
      Statuts {data.completed}/{data.pending}/{data.cancelled}/{data.others}
    </div>
  ),
}));
vi.mock('@/components/dashboard/charts/TopServicesChart', () => ({
  default: ({ data }: { data: Array<{ name: string; count: number }> }) => (
    <div>{data.map(item => `${item.name}:${item.count}`).join(' ')}</div>
  ),
}));
vi.mock('@/components/dashboard/charts/TransactionsChart', () => ({
  default: ({ data }: { data: unknown[] }) => <div>Série {data.length}</div>,
}));

import CustomerDashboardCharts from '@/components/dashboard/customer/CustomerDashboardCharts';

const future = new Date();
future.setDate(future.getDate() + 3);

describe('CustomerDashboardCharts', () => {
  beforeEach(() => {
    fetchStatistics.mockReset();
    userState.current = null;
    bookingsState.bookings = [];
    bookingsState.loading = false;
    bookingsState.error = null;
    statsState.statistics = null;
    statsState.loading = false;
    statsState.error = null;
  });

  it('ne rend rien sans utilisateur', () => {
    const { container } = render(<CustomerDashboardCharts />);
    expect(container).toBeEmptyDOMElement();
    expect(fetchStatistics).not.toHaveBeenCalled();
  });

  it('affiche les KPI de l’API et le prochain rendez-vous', () => {
    const month = new Date();
    userState.current = { id: 'user-1' };
    bookingsState.bookings = [
      {
        status: 'FINISHED',
        appointmentDate: month.toISOString(),
        totalAmount: 40,
        service: { name: 'Consultation' },
      },
      {
        status: 'CONFIRMED',
        appointmentDate: future.toISOString(),
        price: 20,
        serviceName: 'Bilan',
      },
      { status: 'CANCELLED', appointmentDate: month.toISOString(), amount: 10 },
      { status: 'DRAFT', createdAt: 'pas-une-date' },
      { status: 'FINISHED', metadata: { additionalOptions: 'pas-du-json', basePrice: 15 } },
    ];
    const period = `${month.getFullYear()}-${String(month.getMonth() + 1).padStart(2, '0')}`;
    statsState.statistics = {
      bookings: { completed: 4, totalSpent: 120, averageBasketValue: 30 },
      budget: {
        monthly: { spent: 55 },
        trends: [{ period, budget: 100, spent: 80 }],
      },
    };

    render(<CustomerDashboardCharts />);
    expect(fetchStatistics).toHaveBeenCalled();
    expect(screen.getByText('55.00 €')).toBeInTheDocument();
    expect(screen.getByText('30.00 €')).toBeInTheDocument();
    expect(screen.getByText('Statuts 2/1/1/1')).toBeInTheDocument();
    expect(screen.getByText(/Consultation:1/)).toBeInTheDocument();
    expect(screen.getByText('Série 12')).toBeInTheDocument();
    expect(screen.getByText('Prochain RDV').parentElement).toHaveTextContent(/\d{2}/);
  });

  it('retombe sur les réservations quand l’API ne donne pas de dépense', () => {
    const month = new Date();
    userState.current = { id: 'user-1' };
    bookingsState.bookings = [
      {
        status: 'FINISHED',
        appointmentDate: month.toISOString(),
        metadata: {
          basePrice: 25,
          additionalOptions: JSON.stringify([{ price: 5 }, { price: '3' }]),
          discountAmount: 3,
        },
      },
    ];
    statsState.statistics = {
      bookings: {},
      budget: { monthly: { spent: 0 }, trends: [] },
    };
    bookingsState.loading = true;

    render(<CustomerDashboardCharts />);
    expect(screen.getAllByText('30.00 €').length).toBeGreaterThan(0);
    expect(screen.getByText('Chargement des graphiques…')).toBeInTheDocument();
    expect(screen.getByText('—')).toBeInTheDocument();
  });

  it('affiche l’erreur de chargement', () => {
    userState.current = { id: 'user-1' };
    bookingsState.error = 'Réservations indisponibles';
    render(<CustomerDashboardCharts />);
    expect(screen.getByText('Réservations indisponibles')).toBeInTheDocument();
  });
});
