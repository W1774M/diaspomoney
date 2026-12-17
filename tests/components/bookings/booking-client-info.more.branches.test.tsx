/**
 * Bloc client d'une réservation : visibilité et champs optionnels.
 */
import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

const allowed = vi.hoisted(() => ({ current: true }));

vi.mock('@/hooks/bookings/useBookingSharedElements', () => ({
  useBookingSharedElements: () => ({ isElementAllowed: () => allowed.current }),
}));

import BookingClientInfo from '@/components/bookings/BookingClientInfo';

function show(metadata?: Record<string, string>) {
  return render(<BookingClientInfo booking={{ metadata } as never} />);
}

describe('BookingClientInfo', () => {
  it('reste vide si l’élément est interdit ou si aucune coordonnée n’est là', () => {
    allowed.current = false;
    const { rerender } = show({ clientEmail: 'a@b.c' });
    expect(screen.queryByText('Client')).not.toBeInTheDocument();

    allowed.current = true;
    rerender(<BookingClientInfo booking={{} as never} />);
    expect(screen.queryByText('Client')).not.toBeInTheDocument();

    rerender(<BookingClientInfo booking={{ metadata: {} } as never} />);
    expect(screen.queryByText('Client')).not.toBeInTheDocument();
  });

  it('affiche le nom, l’e-mail ou le téléphone selon les champs présents', () => {
    allowed.current = true;
    const { rerender } = show({ clientFirstName: 'Awa' });
    expect(screen.getByText(/Awa/)).toBeInTheDocument();
    expect(screen.queryByText('Email')).not.toBeInTheDocument();
    expect(screen.queryByText('Téléphone')).not.toBeInTheDocument();

    rerender(<BookingClientInfo booking={{ metadata: { clientLastName: 'Diallo' } } as never} />);
    expect(screen.getByText(/Diallo/)).toBeInTheDocument();

    rerender(
      <BookingClientInfo
        booking={{ metadata: { clientFirstName: 'Awa', clientLastName: 'Diallo' } } as never}
      />,
    );
    expect(screen.getByText(/Awa Diallo/)).toBeInTheDocument();

    rerender(<BookingClientInfo booking={{ metadata: { clientEmail: 'awa@example.com' } } as never} />);
    expect(screen.queryByText('Nom complet')).not.toBeInTheDocument();
    expect(screen.getByText('awa@example.com')).toBeInTheDocument();

    rerender(<BookingClientInfo booking={{ metadata: { clientPhone: '+33600000000' } } as never} />);
    expect(screen.queryByText('Nom complet')).not.toBeInTheDocument();
    expect(screen.getByText('+33600000000')).toBeInTheDocument();

    rerender(
      <BookingClientInfo
        booking={{
          metadata: {
            clientFirstName: 'Awa',
            clientLastName: 'Diallo',
            clientEmail: 'awa@example.com',
            clientPhone: '+33600000000',
          },
        } as never}
      />,
    );
    expect(screen.getByText('awa@example.com')).toBeInTheDocument();
    expect(screen.getByText('+33600000000')).toBeInTheDocument();
  });
});
