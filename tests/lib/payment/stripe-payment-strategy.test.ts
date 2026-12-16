/**
 * Stratégie Stripe : devises, clients, intents, confirmation, remboursement, statuts.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const stripe = {
  paymentIntents: {
    create: vi.fn(),
    confirm: vi.fn(),
    retrieve: vi.fn(),
  },
  customers: {
    list: vi.fn(),
    create: vi.fn(),
  },
  refunds: { create: vi.fn() },
};

vi.mock('@/lib/stripe-config', () => ({
  getStripeInstance: () => stripe,
}));
vi.mock('@/lib/monitoring/advanced-monitoring', () => ({
  monitoringManager: { recordMetric: vi.fn() },
}));

import { StripePaymentStrategy } from '@/strategies/payment/implementations/StripePaymentStrategy';

const base = {
  amount: 20,
  currency: 'eur',
  customerId: 'user-1',
};

function intent(partial: Record<string, unknown> = {}) {
  return {
    id: 'pi_1',
    status: 'succeeded',
    client_secret: 'sec',
    amount: 2000,
    currency: 'eur',
    next_action: null,
    ...partial,
  };
}

describe('StripePaymentStrategy', () => {
  const strategy = new StripePaymentStrategy();

  beforeEach(() => {
    stripe.paymentIntents.create.mockReset();
    stripe.paymentIntents.confirm.mockReset();
    stripe.paymentIntents.retrieve.mockReset();
    stripe.customers.list.mockReset();
    stripe.customers.create.mockReset();
    stripe.refunds.create.mockReset();
  });

  it('refuse une devise ou un montant invalide', async () => {
    expect(strategy.canProcess({ ...base, currency: 'jpy' })).toBe(false);
    expect(strategy.canProcess({ ...base, amount: 0 })).toBe(false);
    await expect(strategy.processPayment({ ...base, currency: 'jpy' })).resolves.toMatchObject({
      success: false,
    });
    await expect(strategy.createPaymentIntent({ ...base, amount: -1 })).resolves.toMatchObject({
      success: false,
    });
  });

  it('crée un paiement réussi, un paiement à confirmer, et isole l’erreur Stripe', async () => {
    stripe.paymentIntents.create.mockResolvedValueOnce(
      intent({ status: 'succeeded', next_action: null }),
    );
    const ok = await strategy.processPayment({
      ...base,
      amount: 5,
      description: 'Consultation',
      paymentMethodId: 'pm_1',
      metadata: { order: '1' },
    });
    expect(ok.success).toBe(true);
    expect(ok.clientSecret).toBe('sec');

    stripe.paymentIntents.create.mockResolvedValueOnce(
      intent({
        status: 'requires_action',
        next_action: { type: 'redirect_to_url', redirect_to_url: { url: 'https://pay' } },
      }),
    );
    const action = await strategy.processPayment({ ...base, amount: 70 });
    expect(action.requiresAction).toBe(true);
    expect(action.nextAction?.url).toBe('https://pay');

    stripe.paymentIntents.create.mockResolvedValueOnce(intent({ status: 'processing' }));
    const pending = await strategy.processPayment({ ...base, amount: 200 });
    expect(pending.success).toBe(false);
    expect(pending.nextAction).toEqual({ type: '', url: '' });

    for (const amount of [700, 1500]) {
      stripe.paymentIntents.create.mockResolvedValueOnce(intent());
      await strategy.processPayment({ ...base, amount });
    }

    stripe.paymentIntents.create.mockRejectedValueOnce(new Error('carte refusée'));
    await expect(strategy.processPayment(base)).resolves.toMatchObject({
      success: false,
      error: 'carte refusée',
    });
    stripe.paymentIntents.create.mockRejectedValueOnce({});
    await expect(strategy.processPayment(base)).resolves.toMatchObject({
      success: false,
      error: 'Erreur lors du traitement du paiement Stripe',
    });
  });

  it('réutilise, retrouve ou crée le client Stripe, puis signale un secret manquant', async () => {
    stripe.paymentIntents.create.mockResolvedValue(intent());

    await strategy.createPaymentIntent({ ...base, customerId: 'cus_existing' });
    expect(stripe.customers.list).not.toHaveBeenCalled();

    stripe.customers.list.mockResolvedValueOnce({ data: [{ id: 'cus_found' }] });
    await strategy.createPaymentIntent({
      ...base,
      metadata: { customerEmail: 'awa@example.com' },
    });

    stripe.customers.list.mockResolvedValueOnce({ data: [] });
    stripe.customers.create.mockResolvedValueOnce({ id: 'cus_new' });
    await strategy.createPaymentIntent({
      ...base,
      customerId: 'user-2',
      metadata: { customerEmail: 'new@example.com' },
    });

    stripe.customers.list.mockResolvedValueOnce({ data: [{}] });
    await strategy.createPaymentIntent({
      ...base,
      metadata: { customerEmail: 'sans-id@example.com' },
    });

    await strategy.createPaymentIntent(base);

    stripe.paymentIntents.create.mockRejectedValueOnce({ message: 'param', type: 'card' });
    await expect(strategy.createPaymentIntent(base)).resolves.toMatchObject({
      success: false,
    });

    stripe.paymentIntents.create.mockResolvedValueOnce(intent({ client_secret: null }));
    await expect(strategy.createPaymentIntent(base)).resolves.toMatchObject({
      success: false,
    });
  });

  it('confirme, rembourse et lit le statut', async () => {
    stripe.paymentIntents.confirm.mockResolvedValueOnce(intent({ status: 'succeeded' }));
    await expect(strategy.confirmPaymentIntent('pi_1', 'pm_1')).resolves.toMatchObject({
      success: true,
    });

    stripe.paymentIntents.confirm.mockResolvedValueOnce(
      intent({
        status: 'requires_action',
        next_action: { type: 'use_stripe_sdk' },
      }),
    );
    const pending = await strategy.confirmPaymentIntent('pi_1');
    expect(pending.requiresAction).toBe(true);
    expect(pending.nextAction?.url).toBeUndefined();

    stripe.paymentIntents.confirm.mockRejectedValueOnce(new Error('confirm'));
    await expect(strategy.confirmPaymentIntent('pi_1')).resolves.toMatchObject({
      success: false,
      error: 'confirm',
    });

    stripe.refunds.create.mockResolvedValueOnce({ id: 're_1', status: 'succeeded', amount: 500 });
    await expect(
      strategy.refund({ transactionId: 'pi_1', amount: 5, reason: 'requested_by_customer' }),
    ).resolves.toMatchObject({ success: true, amount: 5 });

    stripe.refunds.create.mockResolvedValueOnce({ id: 're_2', status: 'pending', amount: 0 });
    await expect(strategy.refund({ transactionId: 'pi_1' })).resolves.toMatchObject({
      success: true,
    });

    stripe.refunds.create.mockResolvedValueOnce({ id: 're_3', status: 'failed', amount: 100 });
    await expect(strategy.refund({ transactionId: 'pi_1', amount: 1 })).resolves.toMatchObject({
      success: false,
    });

    stripe.refunds.create.mockRejectedValueOnce({});
    await expect(strategy.refund({ transactionId: 'pi_1' })).resolves.toMatchObject({
      success: false,
      error: 'Erreur lors du remboursement Stripe',
    });

    stripe.paymentIntents.retrieve.mockResolvedValueOnce(intent());
    await expect(strategy.getTransactionStatus('pi_1')).resolves.toMatchObject({ success: true });
    stripe.paymentIntents.retrieve.mockRejectedValueOnce(new Error('introuvable'));
    await expect(strategy.getTransactionStatus('pi_x')).resolves.toMatchObject({
      success: false,
      error: 'introuvable',
    });
  });
});
