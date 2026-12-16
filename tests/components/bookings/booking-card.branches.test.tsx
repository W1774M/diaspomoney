/**
 * Ligne de réservation : clinique, paiement, brouillon et taux de remplissage.
 */
import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const progress = vi.hoisted(() => ({ rate: 100 }));

vi.mock('@/lib/bookings/utils', () => ({
  formatBookingAmount: () => '10 €',
  formatBookingDate: () => '01/01/2026',
  formatBookingTime: () => '10:00',
  getPaymentStatusColor: (status: string) => `pay-${status}`,
  getPaymentStatusDisplay: (status: string) => `paiement-${status}`,
  getRequesterName: () => 'Awa Diop',
  getStatusColor: () => 'statut',
  getStatusDisplay: () => 'Confirmé',
}));
vi.mock('@/hooks/bookings/useBookingProgress', () => ({
  useBookingProgress: () => ({ completionPercentage: progress.rate }),
}));
vi.mock('@/components/auth', () => ({
  AuthorizedContent: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

import BookingCard from '@/components/bookings/BookingCard';

function booking(metadata?: Record<string, unknown>) {
  return {
    _id: 'b1',
    reservationNumber: 'R-1',
    status: 'CONFIRMED',
    ...(metadata ? { metadata } : {}),
  } as never;
}

describe('BookingCard', () => {
  beforeEach(() => {
    progress.rate = 100;
  });

  it('affiche la clinique, le paiement et le taux', () => {
    const { rerender } = render(
      <table>
        <tbody>
          <BookingCard booking={booking({ clinicName: 'Clinique', paymentStatus: 'paid', isDraft: true })} showProgress onView={vi.fn()} onEdit={vi.fn()} onCancel={vi.fn()} />
        </tbody>
      </table>,
    );
    expect(screen.getByText('Clinique')).toBeInTheDocument();
    expect(screen.getByText('paiement-paid')).toHaveClass('pay-paid');
    expect(screen.getByText('100%')).toBeInTheDocument();
    expect(screen.queryByTitle('Commande en brouillon')).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Voir' })).toHaveAttribute('href', '/dashboard/bookings/b1');

    for (const rate of [80, 60, 20]) {
      progress.rate = rate;
      rerender(
        <table>
          <tbody>
            <BookingCard booking={booking({ isDraft: true })} showProgress onView={vi.fn()} onEdit={vi.fn()} onCancel={vi.fn()} />
          </tbody>
        </table>,
      );
      expect(screen.getByText(`${rate}%`)).toBeInTheDocument();
    }
    expect(screen.getByTitle('Commande en brouillon')).toBeInTheDocument();
    expect(screen.getByText('paiement-pending')).toBeInTheDocument();
  });

  it('masque la progression et la clinique quand elles sont absentes', () => {
    render(
      <table>
        <tbody>
          <BookingCard booking={booking()} onView={vi.fn()} onEdit={vi.fn()} onCancel={vi.fn()} />
        </tbody>
      </table>,
    );
    expect(screen.queryByText('100%')).not.toBeInTheDocument();
    expect(screen.queryByText('Clinique')).not.toBeInTheDocument();
  });
});
