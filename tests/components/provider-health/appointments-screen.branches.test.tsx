/**
 * Branches AppointmentsScreen : loading, undated, aujourd’hui, onglet vide passé.
 */
import { fireEvent, render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { AppointmentsScreen } from '@/components/provider-health/AppointmentsScreen';

const state = vi.hoisted(() => ({
  value: {
    bookings: [] as any[],
    isLoading: false,
    loading: false,
    error: null as string | null,
    total: 0,
    refetch: vi.fn(),
  },
}));

vi.mock('@/hooks/bookings/useBookings', () => ({
  useBookings: () => state.value,
}));

const DAY = 86_400_000;
const iso = (offsetDays: number) =>
  new Date(Date.now() + offsetDays * DAY).toISOString();

let seq = 0;
const booking = (over: Record<string, unknown> = {}) => ({
  id: `b${++seq}`,
  _id: `b${seq}`,
  reservationNumber: `RES-${seq}`,
  requesterId: 'c1',
  providerId: 'p1',
  serviceId: 's1',
  serviceType: 'HEALTH',
  status: 'CONFIRMED',
  createdAt: iso(-30),
  updatedAt: iso(-30),
  recipient: { firstName: 'Awa', lastName: 'Diallo', phone: '+221770000000' },
  ...over,
});

beforeEach(() => {
  state.value = {
    bookings: [],
    isLoading: false,
    loading: false,
    error: null,
    total: 0,
    refetch: vi.fn(),
  };
});

describe('AppointmentsScreen — branches', () => {
  it('affiche le chargement quand la liste est encore vide', () => {
    state.value = { ...state.value, isLoading: true, bookings: [] };
    render(<AppointmentsScreen />);
    expect(screen.getByText(/Chargement des rendez-vous/)).toBeInTheDocument();
  });

  it('groupe sans date, marque aujourd’hui et vide l’historique', () => {
    const today = new Date();
    today.setHours(15, 0, 0, 0);
    state.value = {
      ...state.value,
      bookings: [
        booking({
          appointmentDate: today.toISOString(),
          recipient: { firstName: 'Today', lastName: 'User', phone: '1' },
        }),
        booking({
          appointmentDate: undefined,
          recipient: { firstName: 'Sans', lastName: 'Date', phone: '2' },
        }),
        booking({
          appointmentDate: iso(-5),
          status: 'FINISHED',
          recipient: { firstName: 'Past', lastName: 'One', phone: '3' },
        }),
      ],
      total: 10,
    };
    render(<AppointmentsScreen />);

    expect(screen.getByText('Date à planifier')).toBeInTheDocument();
    expect(screen.getByText(/Aujourd’hui —/)).toBeInTheDocument();
    // Compteur « Aujourd’hui »
    const stats = screen.getByText('Aujourd’hui').closest('div')!;
    expect(within(stats).getByText('1')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('tab', { name: /Passés/ }));
    expect(screen.getByText('Past One')).toBeInTheDocument();
  });

  it('affiche l’historique vide sur l’onglet passés', () => {
    state.value = {
      ...state.value,
      bookings: [
        booking({
          appointmentDate: iso(2),
          recipient: { firstName: 'Futur', lastName: 'Seul', phone: '9' },
        }),
      ],
      total: 1,
    };
    render(<AppointmentsScreen />);
    fireEvent.click(screen.getByRole('tab', { name: /Passés/ }));
    expect(screen.getByText('Aucun rendez-vous passé')).toBeInTheDocument();
  });

  it('préfère error quand chargement a déjà des données', () => {
    state.value = {
      ...state.value,
      bookings: [booking({ appointmentDate: iso(1) })],
      isLoading: true,
      error: 'Échec partiel',
      total: 1,
    };
    render(<AppointmentsScreen />);
    // isLoading && length===0 est faux → branche error
    expect(screen.getByText('Échec partiel')).toBeInTheDocument();
  });

  it('regroupe deux RDV le même jour et clé via _id seul', () => {
    const day = new Date();
    day.setDate(day.getDate() + 4);
    day.setHours(10, 0, 0, 0);
    const day2 = new Date(day);
    day2.setHours(16, 0, 0, 0);
    state.value = {
      ...state.value,
      bookings: [
        {
          _id: 'only-mongo',
          reservationNumber: 'R-1',
          requesterId: 'c',
          providerId: 'p',
          serviceId: 's',
          serviceType: 'HEALTH',
          status: 'CONFIRMED',
          createdAt: iso(-1),
          updatedAt: iso(-1),
          appointmentDate: day.toISOString(),
          recipient: { firstName: 'Un', lastName: 'A', phone: '1' },
        },
        booking({
          appointmentDate: day2.toISOString(),
          recipient: { firstName: 'Deux', lastName: 'B', phone: '2' },
        }),
      ],
      total: 2,
    };
    render(<AppointmentsScreen />);
    expect(screen.getByText('Un A')).toBeInTheDocument();
    expect(screen.getByText('Deux B')).toBeInTheDocument();
  });
});
