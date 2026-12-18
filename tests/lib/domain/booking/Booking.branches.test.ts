/**
 * Branches restantes de l'agrégat Booking.
 */
import { describe, expect, it } from 'vitest';
import { Booking } from '@/domain/booking';
import type { PaymentProofEvaluation } from '@/domain/payment';

function proof(overrides: Partial<PaymentProofEvaluation> = {}): PaymentProofEvaluation {
  return {
    valid: true,
    paymentStatus: 'confirmed',
    providerStatus: 'succeeded',
    ...overrides,
  };
}

function persisted(metadata: Record<string, unknown> = {}, extra: Record<string, unknown> = {}) {
  return Booking.fromPersistence({
    id: 'b1',
    status: 'PENDING',
    metadata,
    ...extra,
  });
}

describe('Booking — branches restantes', () => {
  it('refuse une création sans id et tolère des métadonnées absentes', () => {
    expect(() =>
      Booking.create({
        id: '',
        clientId: 'c',
        status: 'PENDING',
        paymentStatus: 'pending',
      }),
    ).toThrow(/id is required/i);

    const created = Booking.create({
      id: 'b-new',
      clientId: 'c',
      status: 'DRAFT',
      paymentStatus: 'pending',
    });
    expect(created.metadata).toEqual({});
    expect(created.confirmationEmailSent).toBe(false);
    expect(created.paymentEventsEmitted).toBe(false);
    expect(created.invoiceId).toBeUndefined();
  });

  it('normalise un document incomplet, un montant illisible et un statut inconnu', () => {
    const bare = Booking.fromPersistence({ id: 'bare' });
    expect(bare.clientId).toBe('');
    expect(bare.paymentStatus).toBe('pending');
    expect(bare.expectedAmount).toBeUndefined();
    expect(bare.status).toBe('PENDING');

    const numeric = Booking.fromPersistence({
      id: 'num',
      userId: 'user-1',
      status: 'DRAFT',
      metadata: { paymentStatus: 'nope', totalAmount: 12 },
    });
    expect(numeric.clientId).toBe('user-1');
    expect(numeric.paymentStatus).toBe('pending');
    expect(numeric.expectedAmount).toBe(12);
    expect(numeric.status).toBe('DRAFT');

    const broken = Booking.fromPersistence({
      id: 'bad',
      requesterId: 'req-1',
      status: 'mystery',
      metadata: { totalAmount: 'abc', paymentStatus: 'processing' },
    });
    expect(broken.clientId).toBe('req-1');
    expect(broken.expectedAmount).toBeUndefined();
    expect(broken.paymentStatus).toBe('processing');
    expect(broken.status).toBe('PENDING');

    const zero = Booking.fromPersistence({
      id: 'zero',
      metadata: { totalAmount: '' },
    });
    expect(zero.expectedAmount).toBeUndefined();
  });

  it('reconnaît un replay sans clé, par session ou par intention', () => {
    const pending = persisted({ paymentStatus: 'pending' });
    expect(pending.isIdempotentReplayFor('pi_1')).toBe(false);

    const confirmed = persisted({ paymentStatus: 'confirmed' });
    expect(confirmed.isIdempotentReplayFor('pi_x')).toBe(true);

    const bySession = persisted({
      paymentStatus: 'confirmed',
      checkoutSessionId: 'cs_9',
    });
    expect(bySession.isIdempotentReplayFor('autre', 'cs_9')).toBe(true);

    const byKey = persisted({
      paymentStatus: 'confirmed',
      paymentConfirmationKey: 'key-1',
    });
    expect(byKey.isIdempotentReplayFor('key-1')).toBe(true);

    const byIntent = persisted({
      paymentStatus: 'confirmed',
      paymentIntentId: 'pi_known',
    });
    expect(byIntent.isIdempotentReplayFor('preuve', 'pi_known')).toBe(true);
  });

  it('lit et enregistre l’identifiant de facture', () => {
    const booking = persisted({ invoiceId: 12, paymentStatus: 'pending' });
    expect(booking.invoiceId).toBeUndefined();

    const empty = persisted({ invoiceId: '', paymentStatus: 'pending' });
    expect(empty.invoiceId).toBeUndefined();

    const issued = persisted({ invoiceId: 'inv-1', paymentStatus: 'pending' });
    expect(issued.invoiceId).toBe('inv-1');

    expect(() => issued.recordInvoiceIssued('')).toThrow(/invoiceId is required/i);
    issued.recordInvoiceIssued('inv-2');
    expect(issued.metadata['invoiceNumber']).toBeUndefined();
    issued.recordInvoiceIssued('inv-3', 'FAC-3');
    expect(issued.metadata['invoiceNumber']).toBe('FAC-3');

    const fresh = Booking.create({
      id: 'fresh',
      clientId: 'c',
      status: 'PENDING',
      paymentStatus: 'pending',
    });
    fresh.recordInvoiceIssued('inv-9', 'FAC-9');
    fresh.markPaymentEventsEmitted();
    fresh.markConfirmationEmailSent();
    expect(fresh.metadata['paymentEventsEmitted']).toBe(true);
    expect(fresh.toPersistenceUpdate().status).toBe('pending');
  });

  it('bloque une réservation terminée et un paiement déjà confirmé vers un autre état', () => {
    const finished = Booking.fromPersistence({ id: 'f', status: 'FINISHED', metadata: {} });
    expect(() => finished.markPaymentConfirmed(proof())).toThrow(/finished/i);

    const confirmed = persisted({ paymentStatus: 'confirmed', paymentIntentId: 'pi_1' });
    expect(() =>
      confirmed.markPaymentConfirmed(proof({ paymentStatus: 'processing', paymentIntentId: 'pi_1' })),
    ).toThrow(/transition/i);
  });

  it('rejette une preuve invalide ou échouée, même sans message', () => {
    const booking = persisted();
    expect(() =>
      booking.markPaymentConfirmed(proof({ valid: false, paymentStatus: 'confirmed', paymentIntentId: 'pi_1' })),
    ).toThrow(/Invalid payment proof/);
    expect(() =>
      booking.markPaymentConfirmed(
        proof({ valid: true, paymentStatus: 'failed', error: 'refus', paymentIntentId: 'pi_1' }),
      ),
    ).toThrow('refus');
  });

  it('passe en traitement avec seulement une session et un historique d’étape 3', () => {
    const withHistory = persisted({
      progressHistory: [
        { step: 3, completed: true, data: { keep: true } },
        { step: 1, completed: true },
      ],
    });
    withHistory.markPaymentConfirmed(
      proof({
        paymentStatus: 'processing',
        checkoutSessionId: 'cs_only',
        providerStatus: 'processing',
      }),
    );
    expect(withHistory.paymentStatus).toBe('processing');
    expect(withHistory.metadata['paymentPending']).toBe(true);
    expect(withHistory.metadata['checkoutSessionId']).toBe('cs_only');
    expect(withHistory.metadata['paymentIntentId']).toBeUndefined();
    const history = withHistory.metadata['progressHistory'] as Array<{ step: number; completed: boolean }>;
    expect(history.find((item) => item.step === 3)?.completed).toBe(false);

    const withoutHistory = persisted({ currentStep: 'deux' });
    withoutHistory.markPaymentConfirmed(
      proof({ paymentStatus: 'processing', checkoutSessionId: 'cs_2', providerStatus: 'processing' }),
    );
    expect(withoutHistory.metadata['progressHistory']).toBeUndefined();
  });

  it('marque un échec de paiement, avec ou sans motif, et refuse un état terminal', () => {
    const booking = persisted();
    booking.markPaymentFailed();
    expect(booking.paymentStatus).toBe('failed');
    expect(booking.metadata['paymentError']).toBeUndefined();

    const again = persisted();
    again.markPaymentFailed('réseau');
    expect(again.metadata['paymentError']).toBe('réseau');

    const confirmed = persisted({ paymentStatus: 'confirmed' });
    expect(() => confirmed.markPaymentFailed('encore')).toThrow(/Cannot mark payment failed/i);
  });
});
