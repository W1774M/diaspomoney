/**
 * Branches restantes de PaymentProof (suite client).
 */
import { describe, expect, it } from 'vitest';
import { Money, PaymentProof } from '@/domain/payment';

describe('PaymentProof — branches', () => {
  it('exige un proofId et rejette devise / session non payée', () => {
    expect(() =>
      PaymentProof.fromSnapshot({
        source: 'payment_intent',
        proofId: '',
        providerStatus: 'succeeded',
      }),
    ).toThrow(/proofId/);

    const currency = PaymentProof.fromSnapshot({
      source: 'payment_intent',
      proofId: 'pi_1',
      paymentIntentId: 'pi_1',
      providerStatus: 'succeeded',
      currency: 'usd',
    }).evaluate({ expected: Money.of(10, 'EUR') });
    expect(currency.valid).toBe(false);
    expect(currency.error).toMatch(/devise/i);

    const unpaid = PaymentProof.fromSnapshot({
      source: 'checkout_session',
      proofId: 'cs_1',
      providerStatus: 'unpaid',
    }).evaluate({ acceptProcessing: true });
    expect(unpaid.valid).toBe(false);
    expect(unpaid.checkoutSessionId).toBe('cs_1');
  });

  it('rejette un PaymentIntent non succeeded et un processing refusé', () => {
    const failed = PaymentProof.fromSnapshot({
      source: 'payment_intent',
      proofId: 'pi_1',
      providerStatus: 'requires_payment_method',
      amountMinor: 1000,
      currency: 'eur',
    }).evaluate();
    expect(failed.valid).toBe(false);
    expect(failed.paymentIntentId).toBe('pi_1');
    expect(failed.amount).toBe(10);

    const noAmount = PaymentProof.fromSnapshot({
      source: 'payment_intent',
      proofId: 'pi_2',
      providerStatus: 'canceled',
    }).evaluate();
    expect(noAmount.amount).toBeUndefined();
    expect(noAmount.currency).toBeUndefined();

    const processingDenied = PaymentProof.fromSnapshot({
      source: 'payment_intent',
      proofId: 'pi_3',
      paymentIntentId: 'pi_3',
      providerStatus: 'processing',
    }).evaluate({ acceptProcessing: false });
    expect(processingDenied.valid).toBe(false);
  });

  it('évalue sans expected, avec montant partiel, et ok sans amountMinor', () => {
    const partial = PaymentProof.fromSnapshot({
      source: 'payment_intent',
      proofId: 'pi_4',
      paymentIntentId: 'pi_4',
      providerStatus: 'succeeded',
      amountMinor: 2500,
    }).evaluate({ expected: Money.of(25, 'EUR') });
    expect(partial.valid).toBe(true);

    const noMinor = PaymentProof.fromSnapshot({
      source: 'checkout_session',
      proofId: 'cs_2',
      checkoutSessionId: 'cs_2',
      providerStatus: 'PAID',
    }).evaluate();
    expect(noMinor.valid).toBe(true);
    expect(noMinor.amount).toBeUndefined();

    const expectedOnlyCurrency = PaymentProof.fromSnapshot({
      source: 'payment_intent',
      proofId: 'pi_5',
      providerStatus: 'succeeded',
      currency: 'eur',
    }).evaluate({ expected: Money.of(1, 'EUR') });
    expect(expectedOnlyCurrency.valid).toBe(true);

    const mismatch = PaymentProof.fromSnapshot({
      source: 'payment_intent',
      proofId: 'pi_6',
      paymentIntentId: 'pi_6',
      providerStatus: 'succeeded',
      amountMinor: 1000,
      currency: 'eur',
    }).evaluate({ expected: Money.of(50, 'EUR') });
    expect(mismatch.valid).toBe(false);
    expect(mismatch.error).toMatch(/montant/i);

    const processing = PaymentProof.fromSnapshot({
      source: 'payment_intent',
      proofId: 'pi_7',
      paymentIntentId: 'pi_7',
      providerStatus: 'processing',
      amountMinor: 500,
      currency: 'eur',
    }).evaluate({ acceptProcessing: true });
    expect(processing.paymentStatus).toBe('processing');

    const unpaidNoAccept = PaymentProof.fromSnapshot({
      source: 'checkout_session',
      proofId: 'cs_3',
      checkoutSessionId: 'cs_3',
      providerStatus: 'unpaid',
      amountMinor: 200,
      currency: 'eur',
    }).evaluate();
    expect(unpaidNoAccept.valid).toBe(false);
    expect(unpaidNoAccept.amount).toBe(2);
  });
});
