/**
 * Branches restantes de PaymentFacade (3DS partiel, simple payment, retry).
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { PaymentFacadeData } from '@/lib/types';

const { mockPaymentServiceInstance } = vi.hoisted(() => ({
  mockPaymentServiceInstance: {
    createPaymentIntent: vi.fn(),
    confirmPaymentIntent: vi.fn(),
  },
}));

vi.mock('@/services/payment/payment.service', () => ({
  PaymentService: {
    getInstance: vi.fn(() => mockPaymentServiceInstance),
  },
}));
vi.mock('@/services/transaction/transaction.service');
vi.mock('@/services/invoice/invoice.service');
vi.mock('@/services/notification/notification.service');
vi.mock('@/lib/mappers');
vi.mock('@/lib/logger');
vi.mock('@sentry/nextjs', () => ({ captureException: vi.fn() }));
vi.mock('@/facades/_shared/dispatchNotification', () => ({
  dispatchFacadeNotification: vi.fn(async () => true),
}));

import { PaymentFacade, paymentFacade } from '@/facades/payment.facade';
import { transactionService } from '@/services/transaction/transaction.service';
import { invoiceService } from '@/services/invoice/invoice.service';
import { transactionMapper, invoiceMapper } from '@/lib/mappers';

function data(overrides: Partial<PaymentFacadeData> = {}): PaymentFacadeData {
  return {
    amount: 40,
    currency: 'EUR',
    customerId: 'cus_1',
    paymentMethodId: 'pm_1',
    payerId: 'payer_1',
    beneficiaryId: 'ben_1',
    serviceType: 'HEALTH',
    serviceId: 'svc_1',
    description: 'Consult',
    createInvoice: true,
    sendNotification: true,
    ...overrides,
  };
}

async function okPayment() {
  mockPaymentServiceInstance.createPaymentIntent.mockResolvedValue({ id: 'pi_ok' });
  mockPaymentServiceInstance.confirmPaymentIntent.mockResolvedValue({
    success: true,
    paymentIntentId: 'pi_ok',
  });
  vi.mocked(transactionService.createTransaction).mockResolvedValue({ id: 'tx_1' } as never);
  vi.mocked(transactionMapper.map).mockReturnValue({ id: 'tx_1' } as never);
  vi.mocked(invoiceService.createInvoice).mockResolvedValue({ id: 'inv_1' } as never);
  vi.mocked(invoiceMapper.map).mockReturnValue({ id: 'inv_1' } as never);
}

describe('PaymentFacade — branches complémentaires', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('réutilise le singleton', () => {
    expect(PaymentFacade.getInstance()).toBe(paymentFacade);
    expect(PaymentFacade.getInstance()).toBe(PaymentFacade.getInstance());
  });

  it('couvre 3DS sans erreur ni nextAction, et un échec sans message', async () => {
    mockPaymentServiceInstance.createPaymentIntent.mockResolvedValue({ id: 'pi_3ds' });
    mockPaymentServiceInstance.confirmPaymentIntent.mockResolvedValueOnce({
      success: false,
      requiresAction: true,
    });
    const bare = await paymentFacade.execute(data());
    expect(bare).toEqual({ success: false, requiresAction: true });

    mockPaymentServiceInstance.confirmPaymentIntent.mockResolvedValueOnce({
      success: false,
      requiresAction: true,
      nextAction: { type: 'redirect_to_url' },
    });
    const noUrl = await paymentFacade.execute(data());
    expect(noUrl.requiresAction).toBe(true);
    expect(noUrl.nextAction).toBeUndefined();

    mockPaymentServiceInstance.confirmPaymentIntent.mockResolvedValueOnce({
      success: false,
    });
    const failed = await paymentFacade.execute(data());
    expect(failed.error).toBe('Payment confirmation failed');
  });

  it('traite un paiement simple et coupe notification / facture', async () => {
    await okPayment();
    const withMeta = await paymentFacade.processSimplePayment(
      12,
      'EUR',
      'cus_1',
      'pm_1',
      { source: 'simple' },
    );
    expect(withMeta.success).toBe(true);
    expect(invoiceService.createInvoice).not.toHaveBeenCalled();

    await okPayment();
    const withoutMeta = await paymentFacade.processSimplePayment(8, 'EUR', 'cus_1', 'pm_1');
    expect(withoutMeta.success).toBe(true);

    await okPayment();
    const silent = await paymentFacade.processPayment(
      data({ sendNotification: false, createInvoice: false }),
    );
    expect(silent.success).toBe(true);
    expect(silent.invoiceId).toBeUndefined();
  });

  it('retombe sur le message générique quand l’erreur n’a pas de message', async () => {
    // shouldRetry est inatteignable : processPayment catch toutes les erreurs (pas de throw).
    mockPaymentServiceInstance.createPaymentIntent.mockRejectedValueOnce({});
    const fallback = await paymentFacade.processPayment(data());
    expect(fallback.success).toBe(false);
    expect(fallback.error).toBe('Erreur lors du traitement du paiement');
  });
});
