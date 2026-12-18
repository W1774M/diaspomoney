/**
 * Fabrique des stratégies de paiement : cache, repli et devise hors périmètre.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/stripe-config', () => ({
  getStripeInstance: () => ({ paymentIntents: {} }),
}));
vi.mock('@/lib/logger', () => ({
  logger: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() },
  childLogger: () => ({ debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() }),
}));
vi.mock('@/lib/monitoring/advanced-monitoring', () => ({
  monitoringManager: { recordMetric: vi.fn() },
}));
vi.mock('@sentry/nextjs', () => ({ captureException: vi.fn() }));

import { PaymentStrategyFactory } from '@/strategies/payment/PaymentStrategyFactory';

describe('PaymentStrategyFactory', () => {
  beforeEach(() => {
    PaymentStrategyFactory.reset();
  });

  it('met en cache Stripe et PayPal et refuse un fournisseur inconnu', () => {
    const first = PaymentStrategyFactory.getStrategy('STRIPE');
    const second = PaymentStrategyFactory.getStrategy('STRIPE');
    expect(second).toBe(first);
    expect(PaymentStrategyFactory.getStrategy('PAYPAL').name).toBe('PAYPAL');
    expect(PaymentStrategyFactory.getAllStrategies().map((strategy) => strategy.name)).toEqual([
      'STRIPE',
      'PAYPAL',
    ]);
    expect(() => PaymentStrategyFactory.getStrategy('AUTRE' as 'STRIPE')).toThrow(/not supported/);
  });

  it('choisit Stripe, PayPal, ou rien selon la devise et le pays', () => {
    expect(PaymentStrategyFactory.getBestStrategy('eur')?.name).toBe('STRIPE');
    expect(PaymentStrategyFactory.getBestStrategy('XOF', 'SN')?.name).toBe('STRIPE');
    expect(PaymentStrategyFactory.getBestStrategy('eur', 'DE')?.name).toBe('PAYPAL');
    expect(PaymentStrategyFactory.getBestStrategy('xof', 'DE')).toBeNull();
  });
});
