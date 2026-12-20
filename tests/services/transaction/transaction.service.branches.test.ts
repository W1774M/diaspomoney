/**
 * Branches du service transaction au-delà du checkout invité.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { TransactionStatus } from '@/lib/types';

const h = vi.hoisted(() => ({
  passThrough: () => (_t: unknown, _k: string, d: PropertyDescriptor) => d,
  create: vi.fn(),
  findById: vi.fn(),
  findWithFilters: vi.fn(),
  update: vi.fn(),
  getUserProfile: vi.fn(),
  detectAnomalies: vi.fn(async (..._args: unknown[]) => undefined),
  recordMetric: vi.fn(),
  captureException: vi.fn(),
}));

vi.mock('@/lib/decorators/cache.decorator', () => ({
  Cacheable: h.passThrough,
  InvalidateCache: h.passThrough,
}));
vi.mock('@/lib/decorators/log.decorator', () => ({ Log: h.passThrough }));
vi.mock('@/lib/decorators/validate.decorator', () => ({ Validate: h.passThrough }));
vi.mock('@/lib/decorators/audit.decorator', () => ({ Audit: h.passThrough }));
vi.mock('@/lib/decorators/performance.decorator', () => ({
  Performance: h.passThrough,
}));
vi.mock('@/lib/decorators/transaction.decorator', () => ({
  Transaction: h.passThrough,
}));
vi.mock('@/repositories', () => ({
  getTransactionRepository: () => ({
    create: h.create,
    findById: h.findById,
    findTransactionsWithFilters: h.findWithFilters,
    update: h.update,
  }),
}));
vi.mock('@/services/user/user.service', () => ({
  userService: { getUserProfile: h.getUserProfile },
}));
vi.mock('@/lib/security/advanced-security', () => ({
  securityManager: { detectAnomalies: h.detectAnomalies },
}));
vi.mock('@/lib/monitoring/advanced-monitoring', () => ({
  monitoringManager: { recordMetric: h.recordMetric },
}));
vi.mock('@sentry/nextjs', () => ({
  captureException: h.captureException,
  captureMessage: vi.fn(),
  setUser: vi.fn(),
}));
vi.mock('@/lib/logger', () => ({
  childLogger: () => ({
    debug: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  }),
}));

import { transactionService } from '@/services/transaction/transaction.service';

function fees(amount: number, multiplier: number): number {
  return (amount * 0.025 + 0.3) * multiplier;
}

function payload(overrides: {
  payerId?: string;
  beneficiaryId?: string;
  serviceType?: 'HEALTH' | 'BTP' | 'EDUCATION';
  metadata?: Record<string, unknown>;
} = {}) {
  return {
    payerId: overrides.payerId ?? 'payer',
    beneficiaryId: overrides.beneficiaryId ?? 'bene',
    amount: 100,
    currency: 'EUR',
    serviceType: overrides.serviceType ?? 'HEALTH',
    serviceId: 'svc_1',
    description: 'Paiement',
    ...(overrides.metadata ? { metadata: overrides.metadata } : {}),
  };
}

function row(partial: Record<string, unknown>) {
  return {
    id: 'tx1',
    payerId: 'u1',
    beneficiaryId: 'u2',
    amount: 10,
    currency: 'EUR',
    fees: 1,
    totalAmount: 11,
    serviceType: 'HEALTH',
    status: 'COMPLETED',
    ...partial,
  };
}

describe('TransactionService', () => {
  beforeEach(() => {
    h.create.mockReset();
    h.findById.mockReset();
    h.findWithFilters.mockReset();
    h.update.mockReset();
    h.getUserProfile.mockReset();
    h.detectAnomalies.mockReset();
    h.recordMetric.mockReset();
    h.captureException.mockReset();
    h.getUserProfile.mockResolvedValue({ id: 'payer', isActive: true });
    h.detectAnomalies.mockResolvedValue(undefined);
    h.create.mockResolvedValue({ id: 'tx_1', amount: 100, currency: 'EUR' });
    h.findById.mockResolvedValue(null);
    h.findWithFilters.mockResolvedValue({ data: [] });
    h.update.mockResolvedValue({
      id: 'tx_1',
      amount: 80,
      currency: 'EUR',
      serviceType: 'HEALTH',
      status: 'PENDING',
    });
  });

  it('refuse un payeur ou un bénéficiaire absent ou inactif', async () => {
    h.getUserProfile.mockResolvedValueOnce(null);
    await expect(transactionService.createTransaction(payload())).rejects.toThrow(
      'Payeur non trouvé ou inactif',
    );

    h.getUserProfile.mockResolvedValueOnce({ id: 'payer', isActive: false });
    await expect(transactionService.createTransaction(payload())).rejects.toThrow(
      'Payeur non trouvé ou inactif',
    );
    expect(h.create).not.toHaveBeenCalled();

    h.getUserProfile.mockImplementation(async (id: string) => {
      if (id === 'bene') return { id, isActive: false };
      return { id, isActive: true };
    });
    await expect(transactionService.createTransaction(payload())).rejects.toThrow(
      'Bénéficiaire non trouvé ou inactif',
    );

    h.getUserProfile.mockResolvedValue(null);
    await expect(
      transactionService.createTransaction(payload({ payerId: 'guest-1' })),
    ).rejects.toThrow('Bénéficiaire non trouvé ou inactif');
    expect(h.getUserProfile).toHaveBeenCalledWith('bene');

    h.getUserProfile.mockResolvedValue({ id: 'payer', isActive: false });
    await expect(
      transactionService.createTransaction(payload({ beneficiaryId: 'guest-2' })),
    ).rejects.toThrow('Payeur non trouvé ou inactif');
    expect(h.captureException).toHaveBeenCalled();
  });

  it('calcule les frais selon le type de service, avec ou sans métadonnées', async () => {
    await transactionService.createTransaction(payload());
    expect(h.create).toHaveBeenCalledWith(
      expect.objectContaining({
        fees: fees(100, 1),
        totalAmount: 100 + fees(100, 1),
        metadata: {},
        status: TransactionStatus.PENDING,
        paymentMethod: 'CARD',
        paymentProvider: 'STRIPE',
        exchangeRate: 1,
      }),
    );
    expect(h.detectAnomalies).toHaveBeenCalled();
    expect(h.recordMetric).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'transactions_created' }),
    );

    await transactionService.createTransaction(
      payload({ serviceType: 'BTP', metadata: { bookingId: 'b1' } }),
    );
    expect(h.create).toHaveBeenCalledWith(
      expect.objectContaining({ fees: fees(100, 1.1), metadata: { bookingId: 'b1' } }),
    );

    await transactionService.createTransaction(payload({ serviceType: 'EDUCATION' }));
    expect(h.create).toHaveBeenCalledWith(
      expect.objectContaining({ fees: fees(100, 0.95) }),
    );

    await transactionService.createTransaction({
      ...payload(),
      serviceType: 'OTHER' as never,
    });
    expect(h.create).toHaveBeenCalledWith(
      expect.objectContaining({ fees: fees(100, 1) }),
    );

    h.create.mockRejectedValueOnce(new Error('doublon'));
    await expect(transactionService.createTransaction(payload())).rejects.toThrow('doublon');

    h.detectAnomalies.mockRejectedValueOnce(new Error('fraude'));
    await expect(transactionService.createTransaction(payload())).rejects.toThrow('fraude');

    h.recordMetric.mockImplementationOnce(() => {
      throw new Error('métrique');
    });
    await expect(transactionService.createTransaction(payload())).rejects.toThrow('métrique');
    expect(h.captureException).toHaveBeenCalled();
  });

  it('ne rend une transaction que si l’utilisateur y participe', async () => {
    h.findById.mockResolvedValue({ id: 'tx', payerId: 'u1', beneficiaryId: 'u2' });
    await expect(transactionService.getTransaction('tx', 'u1')).resolves.toMatchObject({ id: 'tx' });
    await expect(transactionService.getTransaction('tx', 'u2')).resolves.toMatchObject({ id: 'tx' });
    await expect(transactionService.getTransaction('tx', 'other')).resolves.toBeNull();

    h.findById.mockResolvedValue(null);
    await expect(transactionService.getTransaction('missing', 'u1')).resolves.toBeNull();

    h.findById.mockRejectedValue(new Error('db'));
    await expect(transactionService.getTransaction('tx', 'u1')).rejects.toThrow('db');
    expect(h.captureException).toHaveBeenCalled();
  });

  it('filtre les transactions de l’utilisateur et normalise le statut', async () => {
    h.findWithFilters.mockResolvedValue({
      data: [
        row({ id: 'a', payerId: 'u1', beneficiaryId: 'x' }),
        row({ id: 'b', payerId: 'other', beneficiaryId: 'u1', status: 'FAILED' }),
        row({ id: 'c', payerId: 'z', beneficiaryId: 'y' }),
      ],
    });

    const rows = await transactionService.getTransactions('u1');
    expect(rows.map((item) => item.id)).toEqual(['a', 'b']);
    expect(h.findWithFilters).toHaveBeenCalledWith({}, { limit: 50, page: 1, offset: 0 });

    await transactionService.getTransactions('u1', {
      status: [TransactionStatus.FAILED, TransactionStatus.PENDING],
      currency: 'XOF',
      serviceType: 'EDUCATION',
    });
    expect(h.findWithFilters).toHaveBeenLastCalledWith(
      { currency: 'XOF', serviceType: 'EDUCATION', status: TransactionStatus.FAILED },
      { limit: 50, page: 1, offset: 0 },
    );

    await transactionService.getTransactions('u1', { status: [] });
    expect(h.findWithFilters).toHaveBeenLastCalledWith(
      { status: [] },
      { limit: 50, page: 1, offset: 0 },
    );

    await transactionService.getTransactions('u1', { status: 'CANCELLED', limit: 5, offset: 9 } as never);
    expect(h.findWithFilters).toHaveBeenLastCalledWith(
      { status: 'CANCELLED' },
      { limit: 50, page: 1, offset: 0 },
    );

    h.findWithFilters.mockRejectedValueOnce(new Error('db'));
    await expect(transactionService.getTransactions('u1', { currency: 'EUR' })).rejects.toThrow('db');
  });

  it('met à jour le statut, la date et le revenu selon le cas', async () => {
    h.update.mockResolvedValueOnce({
      id: 'tx_1',
      amount: 80,
      currency: 'XOF',
      serviceType: 'BTP',
      status: 'COMPLETED',
    });
    const completed = await transactionService.updateTransactionStatus('tx_1', TransactionStatus.COMPLETED, {
      note: 'ok',
    });
    expect(completed.status).toBe('COMPLETED');
    expect(h.update).toHaveBeenCalledWith(
      'tx_1',
      expect.objectContaining({
        status: 'COMPLETED',
        metadata: { note: 'ok' },
        completedAt: expect.any(Date),
      }),
    );
    expect(h.recordMetric).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'revenue_total', value: 80 }),
    );

    h.recordMetric.mockClear();
    h.update.mockResolvedValueOnce({
      id: 'tx_1',
      amount: 10,
      currency: 'EUR',
      serviceType: 'HEALTH',
      status: 'FAILED',
    });
    await transactionService.updateTransactionStatus('tx_1', TransactionStatus.FAILED);
    const failed = h.update.mock.calls.at(-1)?.[1] as Record<string, unknown>;
    expect(failed['status']).toBe('FAILED');
    expect(failed['failedAt']).toEqual(expect.any(Date));
    expect(failed['completedAt']).toBeUndefined();
    expect(failed['metadata']).toBeUndefined();
    expect(h.recordMetric).not.toHaveBeenCalledWith(
      expect.objectContaining({ name: 'revenue_total' }),
    );

    await transactionService.updateTransactionStatus('tx_1', TransactionStatus.PROCESSING);
    const pending = h.update.mock.calls.at(-1)?.[1] as Record<string, unknown>;
    expect(pending['completedAt']).toBeUndefined();
    expect(pending['failedAt']).toBeUndefined();

    h.update.mockResolvedValueOnce(null);
    await expect(
      transactionService.updateTransactionStatus('tx_1', TransactionStatus.PENDING),
    ).rejects.toThrow('Transaction non trouvée');

    h.update.mockRejectedValueOnce(new Error('write'));
    await expect(
      transactionService.updateTransactionStatus('tx_1', TransactionStatus.PENDING),
    ).rejects.toThrow('write');
    expect(h.captureException).toHaveBeenCalled();
  });

  it('rembourse une transaction complétée et refuse les autres cas', async () => {
    h.findById.mockResolvedValueOnce(null);
    await expect(transactionService.refundTransaction('tx')).rejects.toThrow('Transaction non trouvée');

    h.findById.mockResolvedValueOnce(row({ status: 'PENDING' }));
    await expect(transactionService.refundTransaction('tx', 'trop tard')).rejects.toThrow(
      'Seules les transactions complétées peuvent être remboursées',
    );

    h.findById.mockResolvedValueOnce(row({ status: 'COMPLETED' }));
    h.update.mockResolvedValueOnce({
      id: 'tx1',
      status: 'REFUNDED',
      amount: 10,
      currency: 'EUR',
      serviceType: 'HEALTH',
    });
    const refunded = await transactionService.refundTransaction('tx1', 'demande client');
    expect(refunded.status).toBe('REFUNDED');
    expect(h.update).toHaveBeenCalledWith(
      'tx1',
      expect.objectContaining({
        status: TransactionStatus.REFUNDED,
        metadata: { refundReason: 'demande client' },
      }),
    );

    h.findById.mockResolvedValueOnce(row({ status: 'COMPLETED' }));
    h.update.mockResolvedValueOnce({
      id: 'tx1',
      status: 'REFUNDED',
      amount: 10,
      currency: 'EUR',
      serviceType: 'HEALTH',
    });
    await transactionService.refundTransaction('tx1');
    expect(h.update).toHaveBeenCalledWith(
      'tx1',
      expect.objectContaining({ metadata: { refundReason: undefined } }),
    );

    h.findById.mockRejectedValueOnce(new Error('db'));
    await expect(transactionService.refundTransaction('tx1')).rejects.toThrow('db');
  });

  it('agrège les statistiques et l’identifiant payeur', async () => {
    h.findWithFilters.mockResolvedValueOnce({ data: [] });
    await expect(transactionService.getTransactionStats('u1')).resolves.toEqual({
      totalTransactions: 0,
      totalAmount: 0,
      totalSuccessTransactions: 0,
      totalFailedTransactions: 0,
      totalRefundedTransactions: 0,
      totalCancelledTransactions: 0,
      totalFees: 0,
    });

    h.findWithFilters.mockResolvedValueOnce({
      data: [
        row({ id: 'a', payerId: 'u1', amount: 10, fees: 1, currency: 'EUR', serviceType: 'HEALTH', status: 'COMPLETED' }),
        row({ id: 'b', beneficiaryId: 'u1', payerId: 'x', amount: 20, fees: 2, currency: 'EUR', serviceType: 'BTP', status: 'COMPLETED' }),
        row({ id: 'c', payerId: 'u1', amount: 5, fees: 0.5, currency: 'XOF', serviceType: 'HEALTH', status: 'COMPLETED' }),
        row({ id: 'd', payerId: 'u1', amount: 100, fees: 9, currency: 'EUR', serviceType: 'HEALTH', status: 'FAILED' }),
        row({ id: 'e', payerId: 'z', beneficiaryId: 'y', amount: 7, fees: 1, currency: 'EUR', serviceType: 'BTP', status: 'COMPLETED' }),
      ],
    });
    const stats = await transactionService.getTransactionStats('u1', { currency: 'EUR' });
    expect(stats).toEqual({
      totalTransactions: 4,
      totalAmount: 35,
      totalSuccessTransactions: 3,
      totalFailedTransactions: 1,
      totalRefundedTransactions: 0,
      totalCancelledTransactions: 0,
      totalFees: 3.5,
    });

    h.findWithFilters.mockRejectedValueOnce(new Error('db'));
    await expect(transactionService.getTransactionStats('u1')).rejects.toThrow('db');
    expect(h.captureException).toHaveBeenCalled();

    h.captureException.mockClear();
    h.findById.mockResolvedValueOnce(null);
    await expect(transactionService.getUserIdFromTransaction('missing')).resolves.toBeNull();
    expect(h.captureException).not.toHaveBeenCalled();

    h.findById.mockResolvedValueOnce({ payerId: 'payer_9' });
    await expect(transactionService.getUserIdFromTransaction('tx')).resolves.toBe('payer_9');

    h.findById.mockResolvedValueOnce({ payerId: '' });
    await expect(transactionService.getUserIdFromTransaction('tx')).resolves.toBeNull();

    h.findById.mockRejectedValueOnce(new Error('db'));
    await expect(transactionService.getUserIdFromTransaction('tx')).resolves.toBeNull();
    expect(h.captureException).toHaveBeenCalled();
  });
});
