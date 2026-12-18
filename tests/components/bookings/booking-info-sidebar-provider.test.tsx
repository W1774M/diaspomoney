/**
 * Prestataire attribué : un identifiant de service (« consultation-medical ») ou le marqueur
 * « admin-draft » n'est pas un prestataire — la réservation s'affiche « Non attribué ».
 */
import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('@/hooks/bookings/useBookingSharedElements', () => ({
  useBookingSharedElements: () => ({ isElementAllowed: () => true }),
}));

import BookingInfoSidebar from '@/components/bookings/BookingInfoSidebar';

const booking = (providerId: string) =>
  ({ id: 'b1', providerId, status: 'PENDING', metadata: {}, createdAt: new Date(), updatedAt: new Date() }) as never;

describe('BookingInfoSidebar — prise en charge', () => {
  const taken = (metadata: Record<string, unknown>) =>
    ({ id: 'b1', providerId: '', status: 'CONFIRMED', metadata }) as never;

  it('affiche le nom fourni par l’API, sans lire le profil de l’agent', () => {
    render(<BookingInfoSidebar booking={taken({ takenChargeBy: 'agent-1', takenChargeByName: 'Awa Diop' })} formattedReservationNumber='RES-1' />);
    expect(screen.getByText('Awa Diop')).toBeInTheDocument();
    expect(fetch).not.toHaveBeenCalled();
  });

  it('affiche « Équipe DiaspoMoney » quand le nom est inconnu', () => {
    render(<BookingInfoSidebar booking={taken({ takenChargeBy: 'agent-1' })} formattedReservationNumber='RES-1' />);
    expect(screen.getByText('Équipe DiaspoMoney')).toBeInTheDocument();
    expect(screen.queryByText('agent-1')).not.toBeInTheDocument();
  });
});

describe('BookingInfoSidebar — prestataire attribué', () => {
  it.each(['consultation-medical', 'admin-draft', ''])('« %s » s’affiche « Non attribué »', (providerId) => {
    render(<BookingInfoSidebar booking={booking(providerId)} formattedReservationNumber='RES-1' />);
    expect(screen.getByText('Non attribué')).toBeInTheDocument();
    expect(screen.queryByText('Prestataire enregistré')).not.toBeInTheDocument();
  });

  it('un vrai prestataire reste affiché', () => {
    render(<BookingInfoSidebar booking={booking('6b0300000000000000000001')} formattedReservationNumber='RES-1' />);
    expect(screen.getByText('Prestataire enregistré')).toBeInTheDocument();
    expect(screen.getByText('6b0300000000000000000001')).toBeInTheDocument();
  });
});
