/**
 * Navigation entre réservations : recherche, précédent, suivant, clic extérieur.
 */
import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { push, bookings } = vi.hoisted(() => ({
  push: vi.fn(),
  bookings: { current: [] as Array<Record<string, unknown>> },
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push }),
}));
vi.mock('@/hooks', () => ({
  useBookings: () => ({ bookings: bookings.current, loading: false }),
}));

import BookingNavigation from '@/components/bookings/BookingNavigation';

describe('BookingNavigation', () => {
  beforeEach(() => {
    push.mockReset();
    bookings.current = [
      { id: 'b1', reservationNumber: 'R-1', requester: { firstName: 'Awa', lastName: 'Diop' } },
      { _id: 'b2', reservationNumber: 'R-2', requester: { firstName: 'Fatou', lastName: 'Ndiaye' } },
      { id: 'b3', reservationNumber: 'R-3' },
    ];
  });

  it('passe à la réservation suivante et précédente', () => {
    render(<BookingNavigation currentBookingId="b2" />);
    fireEvent.click(screen.getByRole('button', { name: 'Réservation précédente' }));
    expect(push).toHaveBeenCalledWith('/dashboard/bookings/b1');
    fireEvent.click(screen.getByRole('button', { name: 'Réservation suivante' }));
    expect(push).toHaveBeenCalledWith('/dashboard/bookings/b3');
    expect(screen.getByText('2 / 3')).toBeInTheDocument();
  });

  it('filtre la liste et ouvre une réservation', () => {
    bookings.current[1]!['createdAt'] = '2026-03-01T00:00:00.000Z';
    render(<BookingNavigation currentBookingId="b1" />);
    fireEvent.click(screen.getByRole('button', { name: /R-1/ }));
    fireEvent.change(screen.getByPlaceholderText(/Rechercher/), { target: { value: 'R-2' } });
    expect(screen.getByText(/trouvée/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /R-2/ }));
    expect(push).toHaveBeenCalledWith('/dashboard/bookings/b2');
  });

  it('désactive la navigation hors liste et ferme au clic extérieur', () => {
    bookings.current = [{ id: 'seul' }];
    render(<BookingNavigation currentBookingId="inconnu" />);
    expect(screen.getByRole('button', { name: 'Réservation précédente' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Réservation suivante' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: /Sélectionner une réservation/ }));
    fireEvent.change(screen.getByPlaceholderText(/Rechercher/), { target: { value: 'rien' } });
    expect(screen.getByText('Aucune réservation trouvée')).toBeInTheDocument();
    fireEvent.mouseDown(document.body);
    expect(screen.queryByPlaceholderText(/Rechercher/)).not.toBeInTheDocument();
  });
});
