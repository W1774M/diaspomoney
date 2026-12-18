// @vitest-environment node
/**
 * Branches restantes de PaymentService : stratégie absente, mapStatus,
 * garde montant, fallbacks d’id et échecs d’émission d’événements.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => {
  const makeStrategy = (name: string) => ({
    name,
    createPaymentIntent: vi.fn(),
    confirmPaymentIntent: vi.fn(),
    processPayment: vi.fn(),
    refund: vi.fn(),
    getTransactionStatus: vi.fn(),
  });
  const strategies: Record<string, ReturnType<typeof makeStrategy>> = {
    STRIPE: makeStrategy('STRIPE'),
    PAYPAL: makeStrategy('PAYPAL'),
  };
  return {
    passThrough: () => (_t: unknown, _k: string, d: PropertyDescriptor) => d,
    strategies,
    factory: {
      getStrategy: vi.fn((p: string) => strategies[p] ?? strategies['STRIPE']),
      getBestStrategy: vi.fn((): unknown => null),
    },
    events: {
      emitPaymentCreated: vi.fn(async () => undefined),
      emitPaymentSucceeded: vi.fn(async () => undefined),
      emitPaymentFailed: vi.fn(async () => undefined),
      emitPaymentRefunded: vi.fn(async () => undefined),
    },
    stripe: {
      checkout: { sessions: { retrieve: vi.fn() } },
      paymentIntents: { retrieve: vi.fn() },
    },
  };
});

vi.mock('@/lib/decorators/cache.decorator', () => ({ Cacheable: h.passThrough }));
vi.mock('@/lib/decorators/log.decorator', () => ({ Log: h.passThrough }));
vi.mock('@/lib/decorators/validate.decorator', () => ({ Validate: h.passThrough }));
vi.mock('@/strategies/payment', () => ({ PaymentStrategyFactory: h.factory }));
vi.mock('@/lib/events', () => ({ paymentEvents: h.events }));
vi.mock('@/lib/stripe-server', () => ({ getStripe: () => h.stripe }));

import { PAYMENT_METHODS } from '@/lib/constants';
import { paymentService } from '@/services/payment/payment.service';

const stripe = h.strategies['STRIPE']!;
const svc = paymentService as unknown as {
  currentStrategy: unknown;
  mapStatus: (result: { success?: boolean; requiresAction?: boolean }) => string;
  createPaymentIntent: typeof paymentService.createPaymentIntent;
  confirmPaymentIntent: typeof paymentService.confirmPaymentIntent;
  processPayment: typeof paymentService.processPayment;
  refund: typeof paymentService.refund;
  getTransactionStatus: typeof paymentService.getTransactionStatus;
  setProvider: typeof paymentService.setProvider;
  verifyPaymentProof: typeof paymentService.verifyPaymentProof;
};

beforeEach(() => {
  vi.clearAllMocks();
  h.factory.getBestStrategy.mockReturnValue(null);
  svc.setProvider(PAYMENT_METHODS.STRIPE as never);
});

describe('PaymentService — branches restantes', () => {
  it('réhydrate la stratégie quand elle est absente', async () => {
    svc.currentStrategy = null;
    stripe.getTransactionStatus.mockResolvedValue({ success: true });
    await svc.getTransactionStatus('tx');
    expect(h.factory.getStrategy).toHaveBeenCalledWith(PAYMENT_METHODS.STRIPE);
    expect(svc.currentStrategy).toBe(stripe);
  });

  it('mappe requires_action et canceled', () => {
    expect(svc.mapStatus({ success: true })).toBe('succeeded');
    expect(svc.mapStatus({ success: false, requiresAction: true })).toBe('requires_action');
    expect(svc.mapStatus({ success: false })).toBe('canceled');
  });

  it('refuse un montant négatif ou nul (garde métier)', async () => {
    expect(await svc.processPayment(0, 'EUR', 'u1', 'pm_1')).toEqual({
      success: false,
      error: 'Le montant doit être positif',
    });
    expect(await svc.processPayment(-5, 'EUR', 'u1', 'pm_1')).toEqual({
      success: false,
      error: 'Le montant doit être positif',
    });
    expect(stripe.processPayment).not.toHaveBeenCalled();
  });

  it('fallback id vide et ignore les échecs d’émission', async () => {
    stripe.createPaymentIntent.mockResolvedValue({
      success: true,
      clientSecret: 'sec',
      metadata: undefined,
    });
    h.events.emitPaymentCreated.mockRejectedValueOnce(new Error('bus'));
    const intent = await svc.createPaymentIntent(10, 'EUR', 'u1');
    expect(intent.id).toBe('');
    expect(intent.status).toBe('succeeded');
    expect(intent.metadata).toEqual({});

    stripe.confirmPaymentIntent.mockResolvedValueOnce({ success: true, transactionId: 'tx' });
    h.events.emitPaymentSucceeded.mockRejectedValueOnce(new Error('bus'));
    await svc.confirmPaymentIntent('pi_1');

    stripe.confirmPaymentIntent.mockResolvedValueOnce({ success: false, error: 'ko' });
    h.events.emitPaymentFailed.mockRejectedValueOnce(new Error('bus'));
    await svc.confirmPaymentIntent('pi_2');

    stripe.processPayment.mockResolvedValueOnce({ success: true });
    h.events.emitPaymentSucceeded.mockRejectedValueOnce(new Error('bus'));
    expect(await svc.processPayment(10, 'EUR', 'u1', 'pm_1')).toMatchObject({ success: true });

    stripe.processPayment.mockResolvedValueOnce({ success: false, error: 'refus' });
    h.events.emitPaymentFailed.mockRejectedValueOnce(new Error('bus'));
    await svc.processPayment(10, 'EUR', 'u1', 'pm_1');

    stripe.processPayment.mockRejectedValueOnce(new Error('timeout'));
    h.events.emitPaymentFailed.mockRejectedValueOnce(new Error('bus'));
    expect(await svc.processPayment(10, 'EUR', 'u1', 'pm_1')).toMatchObject({ success: false });

    stripe.refund.mockResolvedValueOnce({ success: true, amount: 3 });
    h.events.emitPaymentRefunded.mockRejectedValueOnce(new Error('bus'));
    expect(await svc.refund('tx', 3)).toMatchObject({ success: true });
  });

  it('rejette un proofId non string', async () => {
    expect(await svc.verifyPaymentProof(null as unknown as string)).toEqual({
      success: false,
      error: 'Identifiant de paiement manquant',
    });
  });
});
