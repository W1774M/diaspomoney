/**
 * Tableau des réservations : chargement, erreur, vide et en-têtes triables.
 */
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('@/components/bookings/BookingCard', () => ({
  default: ({ booking }: { booking: { reservationNumber: string } }) => (
    <tr>
      <td>{booking.reservationNumber}</td>
    </tr>
  ),
}));
vi.mock('@/components/auth', () => ({
  AuthorizedContent: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

import BookingsTable from '@/components/bookings/BookingsTable';

const booking = { _id: 'b1', reservationNumber: 'R-1' } as never;

describe('BookingsTable', () => {
  it('affiche le chargement, l’erreur puis une liste vide', () => {
    const { rerender } = render(
      <BookingsTable bookings={[]} loading error={null} onView={vi.fn()} onEdit={vi.fn()} onCancel={vi.fn()} />,
    );
    expect(screen.getByText('Chargement des réservations...')).toBeInTheDocument();

    rerender(
      <BookingsTable bookings={[]} loading={false} error="Indisponible" onView={vi.fn()} onEdit={vi.fn()} onCancel={vi.fn()} />,
    );
    expect(screen.getByText('Indisponible')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Réessayer' })).toBeInTheDocument();

    rerender(
      <BookingsTable bookings={[]} loading={false} error={null} onView={vi.fn()} onEdit={vi.fn()} onCancel={vi.fn()} />,
    );
    expect(screen.getByText('Aucune réservation trouvée')).toBeInTheDocument();
  });

  it('trie les colonnes ou les laisse statiques', () => {
    const onSort = vi.fn();
    const { rerender } = render(
      <BookingsTable
        bookings={[booking]}
        loading={false}
        error={null}
        onView={vi.fn()}
        onEdit={vi.fn()}
        onCancel={vi.fn()}
      />,
    );
    expect(screen.getByRole('columnheader', { name: 'Réservation' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Réservation/ })).not.toBeInTheDocument();

    rerender(
      <BookingsTable
        bookings={[booking]}
        loading={false}
        error={null}
        onView={vi.fn()}
        onEdit={vi.fn()}
        onCancel={vi.fn()}
        sortBy="amount"
        sortOrder="desc"
        onSort={onSort}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: /Réservation/ }));
    expect(onSort).toHaveBeenCalledWith('reservationNumber');
    expect(screen.getByRole('columnheader', { name: /Montant/ })).toHaveAttribute('aria-sort', 'descending');

    rerender(
      <BookingsTable
        bookings={[booking]}
        loading={false}
        error={null}
        onView={vi.fn()}
        onEdit={vi.fn()}
        onCancel={vi.fn()}
        sortBy="reservationNumber"
        sortOrder="asc"
        onSort={onSort}
      />,
    );
    expect(screen.getByRole('columnheader', { name: /Réservation/ })).toHaveAttribute('aria-sort', 'ascending');
    expect(screen.getByText('R-1')).toBeInTheDocument();
  });
});
