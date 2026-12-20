/**
 * Agrégat Booking : lecture depuis la persistance, refus de transitions, échec de paiement,
 * facture émise et paiement en cours de traitement.
 */
import { describe, expect, it } from 'vitest';

import { Booking } from '@/domain/booking';
import type { PaymentProofEvaluation } from '@/domain/payment';

const proof = (overrides: Partial<PaymentProofEvaluation> = {}): PaymentProofEvaluation => ({
  valid: true,
  paymentStatus: 'confirmed',
  providerStatus: 'succeeded',
  ...overrides,
});

describe('Booking : création et lecture', () => {
  it('exige un identifiant', () => {
    expect(() =>
      Booking.create({ id: '', clientId: 'c1', status: 'PENDING', paymentStatus: 'pending' }),
    ).toThrow('Booking id is required');
  });

  it('expose ses propriétés et des copies de metadata', () => {
    const booking = Booking.create({
      id: 'b1',
      reservationNumber: 'RES-9',
      clientId: 'c1',
      status: 'PENDING',
      paymentStatus: 'pending',
      clientEmail: 'awa@diaspo.fr',
      serviceLabel: 'Bilan',
      expectedAmount: 40,
      expectedCurrency: 'EUR',
    });
    expect([booking.id, booking.clientId, booking.reservationNumber]).toEqual(['b1', 'c1', 'RES-9']);
    expect([booking.clientEmail, booking.serviceLabel]).toEqual(['awa@diaspo.fr', 'Bilan']);
    expect([booking.expectedAmount, booking.expectedCurrency]).toEqual([40, 'EUR']);
    expect(booking.confirmationEmailSent).toBe(false);
    expect(booking.paymentEventsEmitted).toBe(false);
    expect(booking.invoiceId).toBeUndefined();

    booking.metadata['x'] = 1;
    expect(booking.metadata).toEqual({});
  });

  it('lit la persistance avec des valeurs absentes ou incohérentes', () => {
    const bare = Booking.fromPersistence({ id: 'b1' });
    expect(bare.clientId).toBe('');
    expect(bare.status).toBe('PENDING');
    expect(bare.paymentStatus).toBe('pending');
    expect(bare.expectedAmount).toBeUndefined();

    const odd = Booking.fromPersistence({
      id: 'b2',
      userId: 'u1',
      requesterId: 'r1',
      status: 'cancelled',
      metadata: { paymentStatus: 'REMBOURSÉ', totalAmount: 'n/a', confirmationEmailSent: 1 },
    });
    expect(odd.clientId).toBe('u1');
    expect(odd.status).toBe('CANCELLED');
    expect(odd.paymentStatus).toBe('pending');
    expect(odd.expectedAmount).toBeUndefined();
    expect(odd.confirmationEmailSent).toBe(true);

    const numeric = Booking.fromPersistence({
      id: 'b3',
      metadata: { paymentStatus: 'FAILED', totalAmount: 75, paymentEventsEmitted: true },
    });
    expect(numeric.paymentStatus).toBe('failed');
    expect(numeric.expectedAmount).toBe(75);
    expect(numeric.paymentEventsEmitted).toBe(true);
  });
});

describe('Booking : confirmation du paiement', () => {
  it('refuse une réservation terminée ou une preuve invalide', () => {
    const finished = Booking.fromPersistence({ id: 'b1', status: 'completed' });
    expect(() => finished.markPaymentConfirmed(proof())).toThrow(
      'Cannot confirm payment on a finished booking',
    );

    const pending = Booking.fromPersistence({ id: 'b2', status: 'pending' });
    expect(() => pending.markPaymentConfirmed(proof({ valid: false, error: 'Montant différent' }))).toThrow(
      'Montant différent',
    );
    expect(() => pending.markPaymentConfirmed(proof({ paymentStatus: 'failed' }))).toThrow(
      'Invalid payment proof',
    );
  });

  it('refuse de repasser en traitement un paiement déjà confirmé', () => {
    const confirmed = Booking.fromPersistence({
      id: 'b1',
      status: 'confirmed',
      metadata: { paymentStatus: 'confirmed' },
    });
    expect(() => confirmed.markPaymentConfirmed(proof({ paymentStatus: 'processing' }))).toThrow(
      'Invalid payment status transition: confirmed → processing',
    );
  });

  it('garde l’étape 3 ouverte tant que le paiement est en traitement', () => {
    const booking = Booking.fromPersistence({
      id: 'b1',
      status: 'pending',
      metadata: {
        progressHistory: [
          { step: 2, completed: true },
          { step: 3, completed: true, data: { note: 'saisie' } },
        ],
      },
    });

    booking.markPaymentConfirmed(proof({ paymentStatus: 'processing', checkoutSessionId: 'cs_1' }));

    expect(booking.paymentStatus).toBe('processing');
    expect(booking.status).toBe('PENDING');
    const metadata = booking.metadata;
    expect(metadata['paymentPending']).toBe(true);
    expect(metadata['paymentConfirmationKey']).toBe('cs_1');
    expect(metadata['checkoutSessionId']).toBe('cs_1');
    expect(metadata['progressHistory']).toEqual([
      { step: 2, completed: true },
      {
        step: 3,
        completed: false,
        data: { note: 'saisie', paymentPending: true, paymentConfirmed: false },
      },
    ]);
  });

  it('ne touche pas l’historique sans étape 3 quand le paiement est en traitement', () => {
    const booking = Booking.fromPersistence({ id: 'b1', metadata: { progressHistory: [{ step: 1 }] } });
    booking.markPaymentConfirmed(proof({ paymentStatus: 'processing' }));
    expect(booking.metadata['progressHistory']).toEqual([{ step: 1 }]);
    expect(booking.metadata['paymentConfirmationKey']).toBeUndefined();
  });

  it('traite une confirmation sans clé connue comme un rejeu sûr', () => {
    const pending = Booking.fromPersistence({ id: 'b1' });
    expect(pending.isIdempotentReplayFor('pi_1')).toBe(false);

    const keyless = Booking.fromPersistence({ id: 'b2', metadata: { paymentStatus: 'confirmed' } });
    expect(keyless.isIdempotentReplayFor('pi_1')).toBe(true);

    const byKey = Booking.fromPersistence({
      id: 'b3',
      metadata: { paymentStatus: 'confirmed', paymentConfirmationKey: 'cs_9' },
    });
    expect(byKey.isIdempotentReplayFor('cs_x', 'cs_9')).toBe(true);
  });
});

describe('Booking : échec, facture et export', () => {
  it('note l’échec du paiement avec ou sans message', () => {
    const booking = Booking.fromPersistence({ id: 'b1' });
    booking.markPaymentFailed('Carte refusée');
    expect(booking.paymentStatus).toBe('failed');
    expect(booking.metadata).toMatchObject({
      paymentStatus: 'failed',
      paymentPending: false,
      paymentError: 'Carte refusée',
    });

    const silent = Booking.fromPersistence({ id: 'b2' });
    silent.markPaymentFailed();
    expect(silent.metadata['paymentError']).toBeUndefined();
  });

  it('refuse l’échec d’un paiement déjà confirmé', () => {
    const booking = Booking.fromPersistence({ id: 'b1', metadata: { paymentStatus: 'confirmed' } });
    expect(() => booking.markPaymentFailed()).toThrow('Cannot mark payment failed from status confirmed');
  });

  it('enregistre la facture émise', () => {
    const booking = Booking.fromPersistence({ id: 'b1' });
    expect(() => booking.recordInvoiceIssued('')).toThrow('invoiceId is required');

    booking.recordInvoiceIssued('inv_1');
    expect(booking.invoiceId).toBe('inv_1');
    expect(booking.metadata['invoiceNumber']).toBeUndefined();

    booking.recordInvoiceIssued('inv_2', 'F-2026-0002');
    expect(booking.metadata).toMatchObject({ invoiceId: 'inv_2', invoiceNumber: 'F-2026-0002' });

    const blank = Booking.fromPersistence({ id: 'b2', metadata: { invoiceId: '' } });
    expect(blank.invoiceId).toBeUndefined();
  });

  it('produit les mises à jour applicative et de persistance', () => {
    const booking = Booking.fromPersistence({ id: 'b1', status: 'FINISHED', metadata: { a: 1 } });
    expect(booking.toApplicationUpdate()).toEqual({ status: 'FINISHED', metadata: { a: 1 } });
    expect(booking.toPersistenceStatus()).toBe('completed');
    expect(booking.toPersistenceUpdate()).toEqual({ status: 'completed', metadata: { a: 1 } });
  });
});
