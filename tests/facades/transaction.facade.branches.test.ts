/**
 * Branches restantes de TransactionFacade.
 * shouldRetry (L83-85) est inatteignable : createTransaction catch toutes les erreurs
 * et retourne { success: false } sans throw — le décorateur @Retry ne rappelle jamais shouldRetry.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => {
  const passThrough = () => (_t: unknown, _k: string, d: PropertyDescriptor) => d;
  return {
    passThrough,
    createTransaction: vi.fn(async () => ({
      _id: { toString: () => 'tx-oid' },
      payerId: 'p1',
      amount: 10,
    })),
    map: vi.fn((tx: unknown) => tx),
    dispatch: vi.fn(async () => true),
    capture: vi.fn(),
  };
});

vi.mock('@/lib/decorators/log.decorator', () => ({ Log: h.passThrough }));
vi.mock('@/lib/decorators/validate.decorator', () => ({ Validate: h.passThrough }));
vi.mock('@/lib/decorators/audit.decorator', () => ({ Audit: h.passThrough }));
vi.mock('@/lib/decorators/performance.decorator', () => ({ Performance: h.passThrough }));
vi.mock('@/lib/decorators/transaction.decorator', () => ({ Transaction: h.passThrough }));
vi.mock('@/lib/decorators/retry.decorator', () => ({
  Retry: h.passThrough,
  RetryHelpers: {
    retryOnNetworkOrServerError: () => true,
  },
}));
vi.mock('@/lib/logger', () => ({
  logger: { info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn() },
}));
vi.mock('@sentry/nextjs', () => ({
  captureException: (...args: unknown[]) => h.capture(...args),
}));
vi.mock('@/services/transaction/transaction.service', () => ({
  transactionService: {
    createTransaction: h.createTransaction,
  },
}));
vi.mock('@/lib/mappers', () => ({
  transactionMapper: { map: h.map },
}));
vi.mock('@/facades/_shared/dispatchNotification', () => ({
  dispatchFacadeNotification: h.dispatch,
}));

import { TransactionFacade, transactionFacade } from '@/facades/transaction.facade';

describe('TransactionFacade — branches restantes', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    h.createTransaction.mockResolvedValue({
      _id: { toString: () => 'tx-oid' },
      payerId: 'p1',
      amount: 10,
    });
    h.map.mockImplementation((tx: unknown) => tx);
    h.dispatch.mockResolvedValue(true);
  });

  it('réutilise le singleton et saute la notification si sendNotification=false', async () => {
    expect(TransactionFacade.getInstance()).toBe(transactionFacade);
    const result = await transactionFacade.createTransaction({
      payerId: 'p1',
      beneficiaryId: 'b1',
      amount: 25,
      currency: 'EUR',
      type: 'PAYMENT',
      sendNotification: false,
    });
    expect(result.success).toBe(true);
    expect(result.notificationSent).toBe(false);
    expect(h.dispatch).not.toHaveBeenCalled();
  });

  it('utilise _id.toString quand id est absent', async () => {
    h.createTransaction.mockResolvedValueOnce({
      _id: { toString: () => 'only-oid' },
      payerId: 'p1',
      amount: 10,
    } as never);
    const result = await transactionFacade.createTransaction({
      payerId: 'p1',
      beneficiaryId: 'b1',
      amount: 10,
      currency: 'EUR',
      type: 'PAYMENT',
    });
    expect(result.success).toBe(true);
    expect(h.dispatch).toHaveBeenCalledWith(
      expect.objectContaining({
        payload: expect.objectContaining({ transactionId: 'only-oid' }),
      }),
    );
  });

  it('retombe sur un message générique sans error.message', async () => {
    h.createTransaction.mockRejectedValueOnce({ code: 'X' });
    const result = await transactionFacade.createTransaction({
      payerId: 'p1',
      beneficiaryId: 'b1',
      amount: 10,
      currency: 'EUR',
      type: 'PAYMENT',
    });
    expect(result.success).toBe(false);
    expect(result.error).toBe('Erreur lors de la création de la transaction');
    expect(h.capture).toHaveBeenCalled();
  });
});
