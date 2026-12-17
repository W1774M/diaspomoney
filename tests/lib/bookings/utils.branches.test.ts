/**
 * Branches restantes de lib/bookings/utils.ts.
 */
import { describe, expect, it } from 'vitest';

import * as b from '@/lib/bookings/utils';

const DAY = 86_400_000;
const booking = (over: Record<string, unknown> = {}) =>
  ({
    id: 'b1',
    requesterId: 'client-1',
    providerId: 'prov-1',
    serviceType: 'HEALTH',
    status: 'CONFIRMED',
    createdAt: new Date().toISOString(),
    appointmentDate: new Date(Date.now() + 5 * DAY).toISOString(),
    metadata: {},
    ...over,
  }) as never;

describe('statuts encore ouverts', () => {
  it('accepte un statut absent et les libellés de paiement restants', () => {
    expect(b.getStatusColor(undefined as unknown as string)).toContain('gray');
    expect(b.getStatusColor(null as unknown as string)).toContain('gray');
    expect(b.getStatusDisplay(undefined as unknown as string)).toBeUndefined();
    expect(b.getStatusDisplay('PENDING')).toBe('En attente');
    expect(b.getStatusDisplay('DRAFT')).toBe('Brouillon');
    expect(b.getStatusDisplay('CANCELLED')).toBe('Annulé');

    for (const status of ['PENDING', 'PROCESSING', 'FAILED', 'CANCELLED', 'pending', 'cancelled', 'inconnu']) {
      expect(b.getPaymentStatusColor(status)).toMatch(/bg-/);
    }
    expect(b.getPaymentStatusDisplay('PROCESSING')).toBe('En traitement');
    expect(b.getPaymentStatusDisplay('COMPLETED')).toBe('Complété');
    expect(b.getPaymentStatusDisplay('FAILED')).toBe('Échoué');
    expect(b.getPaymentStatusDisplay('CANCELLED')).toBe('Annulé');
    expect(b.getPaymentStatusDisplay('REFUNDED')).toBe('Remboursé');
    expect(b.getPaymentStatusDisplay('pending')).toBe('En attente');
    expect(b.getPaymentStatusDisplay('processing')).toBe('En traitement');
    expect(b.getPaymentStatusDisplay('failed')).toBe('Échoué');
    expect(b.getPaymentStatusDisplay('cancelled')).toBe('Annulé');
    expect(b.getPaymentStatusDisplay('refunded')).toBe('Remboursé');
  });
});

describe('montant, noms et dates encore ouverts', () => {
  it('retombe sur zéro quand le montant n’est ni nombre ni texte', () => {
    expect(b.formatBookingAmount(booking({ metadata: { totalAmount: true } }))).toBe('0.00 €');
    expect(b.formatBookingAmount(booking({ metadata: { amount: true } }))).toBe('0.00 €');
    expect(b.formatBookingAmount(booking({ metadata: { basePrice: '10,5', discountAmount: true } }))).toBe('10.50 €');
    expect(b.formatBookingAmount(booking({ metadata: { servicePrice: 6, optionsPrice: '2,5' } }))).toBe('8.50 €');
    expect(
      b.formatBookingAmount(
        booking({ metadata: { additionalOptions: [{ price: 'nope' }, { price: 1 }], optionsPrice: 9 } }),
      ),
    ).toBe('1.00 €');
    expect(b.formatBookingAmount(booking({ metadata: { additionalOptions: 5, optionsPrice: '1,5' } }))).toBe('1.50 €');
    expect(b.formatBookingAmount(booking({ metadata: undefined }))).toBe('0.00 €');
  });

  it('situe une réservation sans date de rendez-vous et un demandeur incomplet', () => {
    const created = new Date(2026, 3, 2, 8, 15).toISOString();
    const past = booking({
      appointmentDate: undefined,
      createdAt: new Date(Date.now() - 2 * DAY).toISOString(),
      status: 'CONFIRMED',
    });
    expect(b.formatBookingTime(booking({ appointmentDate: undefined, createdAt: created }))).toBe('08:15');
    expect(b.isUpcoming(past)).toBe(false);
    expect(b.isPast(booking())).toBe(false);
    expect(b.isPast(past)).toBe(true);
    expect(b.isToday(booking({ appointmentDate: new Date(Date.now() - DAY).toISOString() }))).toBe(false);
    expect(b.isToday(past)).toBe(false);
    expect(b.getUrgencyLevel(past)).toBe('high');
    expect(b.getProviderSpecialties(booking({ serviceType: '' }))).toBe('N/A');
    expect(b.getRequesterName(booking({ metadata: { requesterInfo: 'Awa' }, requesterId: '' }))).toBe('N/A');
    expect(
      b.getRequesterName(booking({ metadata: { requesterInfo: { firstName: 'Awa' } }, requesterId: 'client-1' })),
    ).toBe('client-1');
  });
});
