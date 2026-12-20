/**
 * Bloc rendez-vous : masqué, date seule, créneau seul, formats limites.
 */
import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { BookingResponse } from '@/lib/mappers/booking.mapper';

const gate = vi.hoisted(() => ({
  allowed: true,
  seen: [] as string[],
}));

vi.mock('@/hooks/bookings/useBookingSharedElements', () => ({
  useBookingSharedElements: () => ({
    isElementAllowed: (element: string) => {
      gate.seen.push(element);
      return gate.allowed;
    },
  }),
}));

import BookingAppointmentInfo from '@/components/bookings/BookingAppointmentInfo';

function booking(timeslot?: string): BookingResponse {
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
    ...(timeslot !== undefined ? { timeslot } : {}),
  };
}

describe('BookingAppointmentInfo — branches restantes', () => {
  beforeEach(() => {
    gate.allowed = true;
    gate.seen = [];
  });

  it('ne rend rien si le bloc est interdit ou sans date ni créneau', () => {
    gate.allowed = false;
    const hidden = render(
      <BookingAppointmentInfo
        booking={booking('08:30')}
        appointmentDate={new Date(2024, 1, 29)}
      />,
    );
    expect(hidden.container).toBeEmptyDOMElement();
    expect(gate.seen).toContain('appointmentInfo');

    gate.allowed = true;
    const { container, rerender } = render(
      <BookingAppointmentInfo booking={booking()} appointmentDate={null} />,
    );
    expect(container).toBeEmptyDOMElement();

    rerender(<BookingAppointmentInfo booking={booking('')} appointmentDate={null} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('affiche la date, le créneau, les deux, et les formats limites', () => {
    const leap = new Date(2024, 1, 29);
    const august = new Date(2026, 7, 1);
    const yearEnd = new Date(1999, 11, 31);
    const { rerender } = render(
      <BookingAppointmentInfo booking={booking()} appointmentDate={leap} />,
    );
    expect(screen.getByRole('heading', { name: 'Rendez-vous' })).toBeInTheDocument();
    expect(screen.getByText('jeudi 29 février 2024')).toBeInTheDocument();
    expect(screen.queryByText('Heure')).not.toBeInTheDocument();

    rerender(<BookingAppointmentInfo booking={booking('')} appointmentDate={august} />);
    expect(screen.getByText('samedi 1 août 2026')).toBeInTheDocument();
    expect(screen.queryByText('Heure')).not.toBeInTheDocument();

    rerender(<BookingAppointmentInfo booking={booking('08:30 – 09:00')} appointmentDate={null} />);
    expect(screen.queryByText('Date')).not.toBeInTheDocument();
    expect(screen.getByText('08:30 – 09:00')).toBeInTheDocument();

    rerender(
      <BookingAppointmentInfo booking={booking('00:00')} appointmentDate={yearEnd} />,
    );
    expect(screen.getByText('vendredi 31 décembre 1999')).toBeInTheDocument();
    expect(screen.getByText('00:00')).toBeInTheDocument();

    rerender(
      <BookingAppointmentInfo booking={booking('24:00')} appointmentDate={new Date(NaN)} />,
    );
    expect(screen.getByText('Invalid Date')).toBeInTheDocument();
    expect(screen.getByText('24:00')).toBeInTheDocument();
  });
});
