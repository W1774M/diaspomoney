/**
 * Branches encore ouvertes de l'agrégat Booking (après .branches).
 */
import { describe, expect, it } from 'vitest';
import { Booking } from '@/domain/booking';
import type { PaymentProofEvaluation } from '@/domain/payment';

function proof(overrides: Partial<PaymentProofEvaluation> = {}): PaymentProofEvaluation {
  return {
    valid: true,
    paymentStatus: 'confirmed',
    providerStatus: 'succeeded',
    paymentIntentId: 'pi_1',
    ...overrides,
  };
}

function persisted(metadata: Record<string, unknown> = {}, extra: Record<string, unknown> = {}) {
  return Booking.fromPersistence({
    id: 'b1',
    reservationNumber: 'RES-1',
    status: 'PENDING',
    metadata,
    ...extra,
  });
}

describe('Booking — branches complémentaires 2', () => {
  it('expose les getters et les patches applicatifs', () => {
    const booking = persisted(
      {
        clientEmail: 'a@b.c',
        serviceLabel: 'Consult',
        paymentIntentId: 'pi_x',
        confirmationEmailSent: true,
      },
      { reservationNumber: 'RES-9' },
    );
    expect(booking.id).toBe('b1');
    expect(booking.reservationNumber).toBe('RES-9');
    expect(booking.paymentIntentId).toBe('pi_x');
    expect(booking.clientEmail).toBe('a@b.c');
    expect(booking.serviceLabel).toBe('Consult');
    expect(booking.expectedCurrency).toBe('EUR');
    expect(booking.toApplicationUpdate()).toMatchObject({ status: 'PENDING' });
    expect(booking.toPersistenceStatus()).toBe('pending');
    expect(booking.metadata).toMatchObject({ clientEmail: 'a@b.c' });
  });

  it('refuse une réservation annulée et un conflit de preuve', () => {
    const cancelled = Booking.fromPersistence({ id: 'c', status: 'CANCELLED', metadata: {} });
    expect(() => cancelled.markPaymentConfirmed(proof())).toThrow(/cancelled/i);

    const confirmed = persisted({
      paymentStatus: 'confirmed',
      paymentIntentId: 'pi_known',
    });
    expect(() => confirmed.isIdempotentReplayFor('pi_autre', 'pi_other')).toThrow(/different payment proof/);
  });

  it('avance l’étape paiement et met à jour l’historique existant', () => {
    const booking = persisted({
      currentStep: 1,
      progressHistory: [
        { step: 1, completed: false, data: { keep: true } },
        { step: 2, completed: false },
      ],
    });
    booking.markPaymentConfirmed(
      proof({
        paymentIntentId: 'pi_adv',
        checkoutSessionId: 'cs_adv',
      }),
    );
    expect(booking.paymentStatus).toBe('confirmed');
    expect(booking.status).toBe('CONFIRMED');
    expect(booking.metadata['currentStep']).toBe(3);
    expect(booking.metadata['paymentIntentId']).toBe('pi_adv');
    expect(booking.metadata['checkoutSessionId']).toBe('cs_adv');
    const history = booking.metadata['progressHistory'] as Array<{
      step: number;
      completed: boolean;
      data?: Record<string, unknown>;
    }>;
    expect(history.find((h) => h.step === 1)?.completed).toBe(true);
    expect(history.find((h) => h.step === 3)?.data?.['paymentConfirmed']).toBe(true);

    const advanced = persisted({ currentStep: 4, progressHistory: [{ step: 4, completed: true }] });
    advanced.markPaymentConfirmed(proof({ paymentIntentId: 'pi_keep' }));
    expect(advanced.metadata['currentStep']).toBe(4);
  });

  it('confirme une preuve déjà confirmée (idempotent) et sans clés', () => {
    const same = persisted({ paymentStatus: 'confirmed', paymentIntentId: 'pi_1' });
    same.assertCanConfirmPayment();
    same.markPaymentConfirmed(proof({ paymentIntentId: 'pi_1' }));
    expect(same.paymentStatus).toBe('confirmed');

    const onlySession = persisted({ paymentStatus: 'pending' });
    onlySession.markPaymentConfirmed(
      proof({
        paymentIntentId: undefined,
        checkoutSessionId: 'cs_only',
      }),
    );
    expect(onlySession.metadata['checkoutSessionId']).toBe('cs_only');
    expect(onlySession.metadata['paymentIntentId']).toBeUndefined();
  });

  it('marque e-mail et events avec métadonnées absentes au départ', () => {
    const booking = Booking.create({
      id: 'fresh',
      clientId: 'c',
      status: 'PENDING',
      paymentStatus: 'pending',
      metadata: undefined,
    });
    booking.markConfirmationEmailSent();
    booking.markPaymentEventsEmitted();
    booking.markPaymentFailed('err');
    expect(booking.confirmationEmailSent).toBe(true);
    expect(booking.paymentEventsEmitted).toBe(true);
    expect(booking.paymentStatus).toBe('failed');
    expect(booking.metadata).toMatchObject({ paymentError: 'err' });

    const again = Booking.create({
      id: 'fresh2',
      clientId: 'c',
      status: 'PENDING',
      paymentStatus: 'pending',
    });
    // forcer props.metadata absente après create
    (again as unknown as { props: { metadata?: unknown } }).props.metadata = undefined;
    expect(again.metadata).toEqual({});
    again.recordInvoiceIssued('inv-z');
    again.markPaymentEventsEmitted();
    again.markConfirmationEmailSent();
    again.markPaymentFailed();
    expect(again.invoiceId).toBe('inv-z');
  });
});
