/**
 * Stratégie PayPal : jeton, commande, capture, remboursement, statut.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/monitoring/advanced-monitoring', () => ({
  monitoringManager: { recordMetric: vi.fn() },
}));
vi.mock('@/lib/utils', () => ({
  cleanUrl: (value?: string) => value || 'http://localhost:3000',
}));

import { PayPalPaymentStrategy } from '@/strategies/payment/implementations/PayPalPaymentStrategy';

const fetchMock = vi.mocked(global.fetch);

function json(status: number, body: unknown) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  } as Response;
}

describe('PayPalPaymentStrategy', () => {
  beforeEach(() => {
    process.env['PAYPAL_CLIENT_ID'] = 'client';
    process.env['PAYPAL_CLIENT_SECRET'] = 'secret';
    process.env['NEXT_PUBLIC_APP_URL'] = 'https://diaspomoney.fr';
    fetchMock.mockReset();
  });

  it('refuse sans identifiants, devise ou montant', async () => {
    process.env['PAYPAL_CLIENT_ID'] = '';
    const bare = new PayPalPaymentStrategy();
    expect(bare.canProcess({ amount: 10, currency: 'EUR', customerId: 'u' })).toBe(false);
    await expect(
      bare.processPayment({ amount: 10, currency: 'EUR', customerId: 'u' }),
    ).resolves.toMatchObject({ success: false });

    process.env['PAYPAL_CLIENT_ID'] = 'client';
    const strategy = new PayPalPaymentStrategy();
    expect(strategy.canProcess({ amount: 0, currency: 'EUR', customerId: 'u' })).toBe(false);
    expect(strategy.canProcess({ amount: 10, currency: 'XOF', customerId: 'u' })).toBe(false);
  });

  it('crée une commande, la capture, et isole les erreurs HTTP', async () => {
    const strategy = new PayPalPaymentStrategy();
    fetchMock
      .mockResolvedValueOnce(json(200, { access_token: 'tok' }))
      .mockResolvedValueOnce(
        json(200, {
          id: 'ORDER1',
          status: 'CREATED',
          links: [{ rel: 'approve', href: 'https://paypal/approve' }],
        }),
      );

    const created = await strategy.createPaymentIntent({
      amount: 12.5,
      currency: 'usd',
      customerId: 'u',
      description: 'Bilan',
      returnUrl: 'https://app/ok',
      cancelUrl: 'https://app/cancel',
    });
    expect(created.success).toBe(true);
    expect(created.nextAction?.url).toBe('https://paypal/approve');

    fetchMock
      .mockResolvedValueOnce(json(200, { access_token: 'tok' }))
      .mockResolvedValueOnce(json(200, { id: 'ORDER2', status: 'CREATED', links: [] }))
      .mockResolvedValueOnce(
        json(200, {
          id: 'CAP1',
          status: 'COMPLETED',
          purchase_units: [
            { payments: { captures: [{ amount: { value: '12.50', currency_code: 'EUR' } }] } },
          ],
        }),
      );
    const captured = await strategy.processPayment({
      amount: 12.5,
      currency: 'EUR',
      customerId: 'u',
      paymentMethodId: 'pm',
    });
    expect(captured.success).toBe(true);
    expect(captured.transactionId).toBe('CAP1');

    fetchMock
      .mockResolvedValueOnce(json(200, { access_token: 'tok' }))
      .mockResolvedValueOnce(json(400, { message: 'order refused' }));
    await expect(
      strategy.processPayment({ amount: 10, currency: 'EUR', customerId: 'u' }),
    ).resolves.toMatchObject({ success: false, error: 'order refused' });

    fetchMock.mockResolvedValueOnce(json(401, {}));
    await expect(
      strategy.processPayment({ amount: 10, currency: 'EUR', customerId: 'u' }),
    ).resolves.toMatchObject({ success: false });
  });

  it('confirme, rembourse et lit une commande', async () => {
    const strategy = new PayPalPaymentStrategy();

    fetchMock
      .mockResolvedValueOnce(json(200, { access_token: 'tok' }))
      .mockResolvedValueOnce(json(400, {}));
    await expect(strategy.confirmPaymentIntent('ORDER1')).resolves.toMatchObject({
      success: false,
    });

    fetchMock
      .mockResolvedValueOnce(json(200, { access_token: 'tok' }))
      .mockResolvedValueOnce(
        json(200, { id: 'CAP2', status: 'PENDING', purchase_units: [{}] }),
      );
    await expect(strategy.confirmPaymentIntent('ORDER2')).resolves.toMatchObject({
      success: false,
      transactionId: 'CAP2',
    });

    fetchMock
      .mockResolvedValueOnce(json(200, { access_token: 'tok' }))
      .mockResolvedValueOnce(json(200, { id: 'RF1', status: 'COMPLETED', amount: { value: '3.00' } }));
    await expect(
      strategy.refund({ transactionId: 'CAP1', amount: 3, reason: 'doublon' }),
    ).resolves.toMatchObject({ success: true, refundId: 'RF1', amount: 3 });

    fetchMock
      .mockResolvedValueOnce(json(200, { access_token: 'tok' }))
      .mockResolvedValueOnce(json(200, { id: 'RF2', status: 'PENDING' }));
    await expect(strategy.refund({ transactionId: 'CAP1' })).resolves.toMatchObject({
      success: true,
    });

    fetchMock
      .mockResolvedValueOnce(json(200, { access_token: 'tok' }))
      .mockResolvedValueOnce(json(422, { message: 'déjà remboursé' }));
    await expect(strategy.refund({ transactionId: 'CAP1', amount: 1 })).resolves.toMatchObject({
      success: false,
      error: 'déjà remboursé',
    });

    fetchMock
      .mockResolvedValueOnce(json(200, { access_token: 'tok' }))
      .mockResolvedValueOnce(json(200, { id: 'ORDER9', status: 'COMPLETED' }));
    await expect(strategy.getTransactionStatus('ORDER9')).resolves.toMatchObject({
      success: true,
    });

    fetchMock
      .mockResolvedValueOnce(json(200, { access_token: 'tok' }))
      .mockResolvedValueOnce(json(404, {}));
    await expect(strategy.getTransactionStatus('missing')).resolves.toMatchObject({
      success: false,
      error: 'Failed to get PayPal order status',
    });
  });
});
