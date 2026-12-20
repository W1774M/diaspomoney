/**
 * Branches restantes BookingNavigation : loading, id via _id, recherche, compteur.
 */
import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { push, state } = vi.hoisted(() => ({
  push: vi.fn(),
  state: { bookings: [] as Array<Record<string, unknown>>, loading: false },
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push }),
}));
vi.mock('@/hooks', () => ({
  useBookings: () => ({ bookings: state.bookings, loading: state.loading }),
}));
vi.mock('@/lib/bookings/utils', () => ({
  getRequesterName: (b: { metadata?: { requesterInfo?: { firstName?: string } }; requesterId?: string }) =>
    b.metadata?.requesterInfo?.firstName || b.requesterId || 'N/A',
}));

import BookingNavigation from '@/components/bookings/BookingNavigation';

describe('BookingNavigation — branches', () => {
  beforeEach(() => {
    push.mockReset();
    state.loading = false;
    state.bookings = [
      {
        _id: 'a1',
        reservationNumber: 'R-A',
        requesterId: 'u-a',
        metadata: { requesterInfo: { firstName: 'Awa', lastName: 'Diop' } },
        createdAt: '2026-01-01T00:00:00.000Z',
      },
      { id: 'a2', reservationNumber: undefined, requesterId: 'u-b' },
      { _id: 'a3', id: 'a3', reservationNumber: 'R-C', requesterId: 'u-c' },
    ];
  });

  it('affiche le chargement puis navigue avec _id seul', () => {
    state.loading = true;
    const { rerender } = render(<BookingNavigation currentBookingId="a1" />);
    expect(screen.getByText('Chargement...')).toBeInTheDocument();

    state.loading = false;
    rerender(<BookingNavigation currentBookingId="a1" />);
    expect(screen.getByText('1 / 3')).toBeInTheDocument();
    expect(screen.getByText('Awa')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Réservation suivante' }));
    expect(push).toHaveBeenCalledWith('/dashboard/bookings/a2');
  });

  it('filtre par nom demandeur, compteur singulier et sans numéro', () => {
    render(<BookingNavigation currentBookingId="a2" />);
    fireEvent.click(screen.getByRole('button', { name: /Sélectionner|Sans numéro|R-/ }));
    fireEvent.change(screen.getByPlaceholderText(/Rechercher/), { target: { value: 'Awa' } });
    expect(screen.getByText(/1 réservation/)).toBeInTheDocument();
    expect(screen.getByText(/trouvée$/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /R-A/ }));
    expect(push).toHaveBeenCalledWith('/dashboard/bookings/a1');
  });

  it('ne pousse pas si précédent/suivant absents et ignore clic interne', () => {
    state.bookings = [{ _id: 'seul', reservationNumber: 'R-1', requesterId: 'x' }];
    render(<BookingNavigation currentBookingId="seul" />);
    fireEvent.click(screen.getByRole('button', { name: 'Réservation précédente' }));
    fireEvent.click(screen.getByRole('button', { name: 'Réservation suivante' }));
    expect(push).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: /R-1/ }));
    const nav = document.querySelector('.booking-navigation')!;
    fireEvent.mouseDown(nav);
    expect(screen.getByPlaceholderText(/Rechercher/)).toBeInTheDocument();
  });

  it('trouve la réservation courante via id quand _id diffère', () => {
    state.bookings = [
      { _id: 'mongo-1', id: 'pub-1', reservationNumber: 'R-PUB', requesterId: 'u' },
      { _id: 'mongo-2', id: 'pub-2', reservationNumber: 'R-2', requesterId: 'u2' },
    ];
    render(<BookingNavigation currentBookingId="pub-1" />);
    expect(screen.getByText('R-PUB')).toBeInTheDocument();
    expect(screen.getByText('1 / 2')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Réservation suivante' }));
    expect(push).toHaveBeenCalledWith('/dashboard/bookings/mongo-2');
  });

  it('ignore prev sans identifiant et ouvre une entrée sans id', () => {
    state.bookings = [
      { reservationNumber: 'SansId' },
      { _id: 'ok', reservationNumber: 'R-ok', requesterId: 'b' },
      { id: 'next', reservationNumber: 'R-next', requesterId: 'c' },
    ];
    render(<BookingNavigation currentBookingId="ok" />);
    fireEvent.click(screen.getByRole('button', { name: 'Réservation précédente' }));
    // prev sans _id/id → pas de navigation
    expect(push).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Réservation suivante' }));
    expect(push).toHaveBeenCalledWith('/dashboard/bookings/next');

    push.mockClear();
    fireEvent.click(screen.getByRole('button', { name: /R-ok/ }));
    fireEvent.click(screen.getByRole('button', { name: /Sans numéro|SansId/ }));
    expect(push).toHaveBeenCalledWith('/dashboard/bookings/undefined');
  });
});
