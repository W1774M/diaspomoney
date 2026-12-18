/**
 * Bloc paiement d'une réservation : visibilité et formats de montants.
 */
import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import type { BookingResponse } from '@/lib/mappers/booking.mapper';

const gate = vi.hoisted(() => ({ allowed: true }));

vi.mock('@/hooks/bookings/useBookingSharedElements', () => ({
  useBookingSharedElements: () => ({
    isElementAllowed: () => gate.allowed,
  }),
}));

import BookingPaymentInfo from '@/components/bookings/BookingPaymentInfo';

function booking(metadata?: Record<string, unknown>): BookingResponse {
  return {
    id: 'b1',
    _id: 'b1',
    reservationNumber: 'R-1',
    requesterId: 'u1',
    providerId: 'p1',
    serviceId: 's1',
    serviceType: 'HEALTH',
    status: 'CONFIRMED',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...(metadata ? { metadata } : {}),
  };
}

describe('BookingPaymentInfo', () => {
  it('reste vide si le paiement n’est pas partagé ou sans transaction', () => {
    gate.allowed = false;
    const { container, rerender } = render(<BookingPaymentInfo booking={booking({ paymentIntentId: 'pi_1' })} />);
    expect(container).toBeEmptyDOMElement();

    gate.allowed = true;
    rerender(<BookingPaymentInfo booking={booking()} />);
    expect(container).toBeEmptyDOMElement();
    rerender(<BookingPaymentInfo booking={booking({})} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('affiche les montants texte, numériques, ou seulement l’identifiant', () => {
    gate.allowed = true;
    const { rerender } = render(
      <BookingPaymentInfo
        booking={booking({
          paymentIntentId: 'pi_texte',
          totalAmount: '80',
          basePrice: '70',
          optionsPrice: '10',
        })}
      />,
    );
    expect(screen.getByText('80€')).toBeInTheDocument();
    expect(screen.getByText('70€')).toBeInTheDocument();
    expect(screen.getByText('10€')).toBeInTheDocument();
    expect(screen.getByText('pi_texte')).toBeInTheDocument();

    rerender(
      <BookingPaymentInfo
        booking={booking({
          paymentIntentId: 'pi_nombre',
          totalAmount: 12.5,
          basePrice: 10,
          optionsPrice: 2.5,
        })}
      />,
    );
    expect(screen.getByText('12.50€')).toBeInTheDocument();
    expect(screen.getByText('10.00€')).toBeInTheDocument();
    expect(screen.getByText('2.50€')).toBeInTheDocument();

    rerender(<BookingPaymentInfo booking={booking({ paymentIntentId: 'pi_seul' })} />);
    expect(screen.getByText('pi_seul')).toBeInTheDocument();
    expect(screen.queryByText('Montant total')).not.toBeInTheDocument();
  });
});
