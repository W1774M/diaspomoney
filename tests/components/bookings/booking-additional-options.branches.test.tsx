/**
 * Options supplémentaires : visibilité, parse JSON, et repli d’erreur.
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

import BookingAdditionalOptions from '@/components/bookings/BookingAdditionalOptions';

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

describe('BookingAdditionalOptions', () => {
  it('reste vide si non partagé, sans métadonnée, hors tableau ou vide', () => {
    gate.allowed = false;
    const { container, rerender } = render(
      <BookingAdditionalOptions booking={booking({ additionalOptions: '[]' })} />,
    );
    expect(container).toBeEmptyDOMElement();

    gate.allowed = true;
    rerender(<BookingAdditionalOptions booking={booking()} />);
    expect(container).toBeEmptyDOMElement();

    rerender(<BookingAdditionalOptions booking={booking({})} />);
    expect(container).toBeEmptyDOMElement();

    rerender(
      <BookingAdditionalOptions booking={booking({ additionalOptions: { not: 'array' } })} />,
    );
    expect(container).toBeEmptyDOMElement();

    rerender(<BookingAdditionalOptions booking={booking({ additionalOptions: [] })} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('affiche les options objet ou JSON, avec label ou id, et le repli d’erreur', () => {
    gate.allowed = true;
    const { rerender } = render(
      <BookingAdditionalOptions
        booking={booking({
          additionalOptions: [
            { label: 'Express', price: 12 },
            { id: 'opt-2', price: 5 },
          ],
        })}
      />,
    );
    expect(screen.getByText('Options supplémentaires')).toBeInTheDocument();
    expect(screen.getByText('Express')).toBeInTheDocument();
    expect(screen.getByText('+12€')).toBeInTheDocument();
    expect(screen.getByText('opt-2')).toBeInTheDocument();
    expect(screen.getByText('+5€')).toBeInTheDocument();

    rerender(
      <BookingAdditionalOptions
        booking={booking({
          additionalOptions: JSON.stringify([{ label: 'JSON', price: 3 }]),
        })}
      />,
    );
    expect(screen.getByText('JSON')).toBeInTheDocument();
    expect(screen.getByText('+3€')).toBeInTheDocument();

    rerender(
      <BookingAdditionalOptions booking={booking({ additionalOptions: '{bad' })} />,
    );
    expect(screen.getByText('Aucune option')).toBeInTheDocument();
  });
});
