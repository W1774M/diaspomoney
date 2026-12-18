/**
 * Branches restantes / couverture serveur de PayPalPaymentStrategy
 * (tests/lib exclus du vitest.server.config).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/monitoring/advanced-monitoring', () => ({
  monitoringManager: { recordMetric: vi.fn() },
}));
vi.mock('@/lib/utils', () => ({
  cleanUrl: (value?: string) => value || 'http://localhost:3000',
}));
vi.mock('@sentry/nextjs', () => ({ captureException: vi.fn() }));

import { PayPalPaymentStrategy } from '@/strategies/payment/implementations/PayPalPaymentStrategy';

const fetchMock = vi.fn<typeof fetch>();
vi.stubGlobal('fetch', fetchMock);

function json(status: number, body: unknown) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  } as unknown as Response;
}

describe('PayPalPaymentStrategy — branches', () => {
  beforeEach(() => {
    process.env['PAYPAL_CLIENT_ID'] = 'client';
    process.env['PAYPAL_CLIENT_SECRET'] = 'secret';
    process.env['NEXT_PUBLIC_APP_URL'] = 'https://diaspomoney.fr';
    vi.stubEnv('NODE_ENV', 'test');
    fetchMock.mockReset();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('utilise l’API production et prévient sans credentials', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    vi.stubEnv('NODE_ENV', 'production');
    process.env['PAYPAL_CLIENT_ID'] = '';
    process.env['PAYPAL_CLIENT_SECRET'] = '';
    const bare = new PayPalPaymentStrategy();
    expect((bare as unknown as { apiUrl: string }).apiUrl).toContain('api-m.paypal.com');
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });

  it('crée une commande avec URLs par défaut et sans capture', async () => {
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

    const created = await strategy.processPayment({
      amount: 12.5,
      currency: 'eur',
      customerId: 'u',
      description: 'Bilan',
    });
    expect(created.success).toBe(true);
    expect(created.requiresAction).toBe(true);
    expect(created.nextAction?.url).toBe('https://paypal/approve');
  });

  it('refuse canProcess et jeton HTTP en échec', async () => {
    process.env['PAYPAL_CLIENT_ID'] = '';
    const bare = new PayPalPaymentStrategy();
    await expect(
      bare.processPayment({ amount: 10, currency: 'EUR', customerId: 'u' }),
    ).resolves.toMatchObject({ success: false });

    process.env['PAYPAL_CLIENT_ID'] = 'client';
    const strategy = new PayPalPaymentStrategy();
    fetchMock.mockResolvedValueOnce(json(401, {}));
    await expect(
      strategy.processPayment({ amount: 10, currency: 'EUR', customerId: 'u' }),
    ).resolves.toMatchObject({ success: false });
  });

  it('couvre les messages d’erreur absents et les montants manquants', async () => {
    const strategy = new PayPalPaymentStrategy();

    fetchMock
      .mockResolvedValueOnce(json(200, { access_token: 'tok' }))
      .mockResolvedValueOnce(json(400, {}));
    await expect(
      strategy.processPayment({ amount: 10, currency: 'EUR', customerId: 'u' }),
    ).resolves.toMatchObject({ success: false, error: 'Failed to create PayPal order' });

    fetchMock
      .mockResolvedValueOnce(json(200, { access_token: 'tok' }))
      .mockResolvedValueOnce(json(200, { id: 'O2', status: 'CREATED', links: [] }))
      .mockResolvedValueOnce(json(400, {}));
    await expect(
      strategy.processPayment({
        amount: 10,
        currency: 'EUR',
        customerId: 'u',
        paymentMethodId: 'pm',
      }),
    ).resolves.toMatchObject({ success: false, error: 'Failed to capture PayPal order' });

    fetchMock
      .mockResolvedValueOnce(json(200, { access_token: 'tok' }))
      .mockResolvedValueOnce(
        json(200, {
          id: 'CAP',
          status: 'COMPLETED',
          purchase_units: [{ payments: { captures: [{}] } }],
        }),
      );
    await expect(strategy.confirmPaymentIntent('ORDERX')).resolves.toMatchObject({
      success: true,
      metadata: expect.objectContaining({ amount: 0 }),
    });

    fetchMock
      .mockResolvedValueOnce(json(200, { access_token: 'tok' }))
      .mockResolvedValueOnce(json(422, {}));
    await expect(strategy.refund({ transactionId: 'CAP1' })).resolves.toMatchObject({
      success: false,
      error: 'Failed to refund PayPal payment',
    });

    fetchMock
      .mockResolvedValueOnce(json(200, { access_token: 'tok' }))
      .mockResolvedValueOnce(json(200, { id: 'RF', status: 'COMPLETED', amount: { value: '4.00' } }));
    await expect(
      strategy.refund({ transactionId: 'CAP1', amount: 4, reason: 'doublon' }),
    ).resolves.toMatchObject({ success: true, amount: 4 });

    fetchMock
      .mockResolvedValueOnce(json(200, { access_token: 'tok' }))
      .mockResolvedValueOnce(json(200, { id: 'RF', status: 'OTHER', amount: {} }));
    await expect(strategy.refund({ transactionId: 'CAP1' })).resolves.toMatchObject({
      success: false,
      amount: 0,
    });

    fetchMock.mockRejectedValueOnce({ code: 'NET' });
    await expect(strategy.confirmPaymentIntent('O')).resolves.toMatchObject({
      success: false,
      error: 'Erreur lors de la confirmation du paiement PayPal',
    });

    fetchMock
      .mockResolvedValueOnce(json(200, { access_token: 'tok' }))
      .mockResolvedValueOnce(json(404, {}));
    await expect(strategy.getTransactionStatus('missing')).resolves.toMatchObject({
      success: false,
      error: 'Failed to get PayPal order status',
    });

    fetchMock.mockRejectedValueOnce({ code: 'NET' });
    await expect(strategy.getTransactionStatus('O')).resolves.toMatchObject({
      success: false,
      error: 'Erreur lors de la récupération du statut PayPal',
    });

    fetchMock.mockRejectedValueOnce({ code: 'NET' });
    await expect(strategy.refund({ transactionId: 'C' })).resolves.toMatchObject({
      success: false,
      error: 'Erreur lors du remboursement PayPal',
    });

    fetchMock
      .mockResolvedValueOnce(json(200, { access_token: 'tok' }))
      .mockRejectedValueOnce({ code: 'NET' });
    await expect(
      strategy.processPayment({ amount: 1, currency: 'EUR', customerId: 'u' }),
    ).resolves.toMatchObject({
      success: false,
      error: 'Erreur lors du traitement du paiement PayPal',
    });
  });
});
