// @vitest-environment node
/**
 * Commandes de transaction et de paiement : exécution, annulation par remboursement,
 * et erreurs remontées par les services.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
  createTransaction: vi.fn(),
  getTransaction: vi.fn(),
  updateTransactionStatus: vi.fn(),
  refundTransaction: vi.fn(),
  processPayment: vi.fn(),
  confirmPaymentIntent: vi.fn(),
}));

vi.mock('@/services/transaction/transaction.service', () => ({
  transactionService: {
    createTransaction: h.createTransaction,
    getTransaction: h.getTransaction,
    updateTransactionStatus: h.updateTransactionStatus,
    refundTransaction: h.refundTransaction,
  },
}));
vi.mock('@/facades/payment.facade', () => ({
  paymentFacade: { processPayment: h.processPayment },
}));
vi.mock('@/services/payment/payment.service', () => ({
  PaymentService: { getInstance: () => ({ confirmPaymentIntent: h.confirmPaymentIntent }) },
}));
vi.mock('@/lib/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

import { ConfirmPaymentCommand, CreatePaymentCommand } from '@/commands/payment.commands';
import {
  CreateTransactionCommand,
  RefundTransactionCommand,
  UpdateTransactionStatusCommand,
} from '@/commands/transaction.commands';

beforeEach(() => {
  vi.clearAllMocks();
});

describe('CreateTransactionCommand', () => {
  it('crée la transaction avec un type par défaut, puis la rembourse', async () => {
    h.createTransaction.mockResolvedValue({ id: 't1', amount: 50 });
    const command = new CreateTransactionCommand({ amount: 50 } as never);
    expect(command.canUndo()).toBe(true);

    expect(await command.execute()).toMatchObject({ _id: 't1', type: 'PAYMENT', amount: 50 });
    await command.undo();
    expect(h.refundTransaction).toHaveBeenCalledWith('t1', 'Command undo');
  });

  it('garde le type et l’_id fournis', async () => {
    h.createTransaction.mockResolvedValue({ _id: 'mongo-1', type: 'REFUND' });
    expect(await new CreateTransactionCommand({} as never).execute()).toMatchObject({
      _id: 'mongo-1',
      type: 'REFUND',
    });
  });

  it('ne rembourse rien avant exécution, et échoue sans identifiant ou si le remboursement échoue', async () => {
    await new CreateTransactionCommand({} as never).undo();
    expect(h.refundTransaction).not.toHaveBeenCalled();

    h.createTransaction.mockResolvedValue({});
    const anonymous = new CreateTransactionCommand({} as never);
    await anonymous.execute();
    await expect(anonymous.undo()).rejects.toThrow('Transaction ID not found');

    h.createTransaction.mockResolvedValue({ id: 't2' });
    const command = new CreateTransactionCommand({} as never);
    await command.execute();
    h.refundTransaction.mockRejectedValueOnce(new Error('Stripe indisponible'));
    await expect(command.undo()).rejects.toThrow('Stripe indisponible');
  });
});

describe('UpdateTransactionStatusCommand', () => {
  it('change le statut, renvoie la transaction relue, puis restaure', async () => {
    h.getTransaction
      .mockResolvedValueOnce({ id: 't1', status: 'PENDING' })
      .mockResolvedValueOnce({ id: 't1', status: 'COMPLETED' });
    const command = new UpdateTransactionStatusCommand('t1', 'COMPLETED');

    expect(await command.execute()).toMatchObject({ _id: 't1', status: 'COMPLETED', type: 'PAYMENT' });
    expect(h.updateTransactionStatus).toHaveBeenCalledWith('t1', 'COMPLETED');

    await command.undo();
    expect(h.updateTransactionStatus).toHaveBeenLastCalledWith('t1', 'PENDING');
  });

  it('échoue si la transaction est introuvable avant ou après la mise à jour', async () => {
    h.getTransaction.mockResolvedValueOnce(null);
    await expect(new UpdateTransactionStatusCommand('t1', 'FAILED').execute()).rejects.toThrow(
      'Transaction not found',
    );

    h.getTransaction.mockResolvedValueOnce({ status: 'PENDING' }).mockResolvedValueOnce(null);
    await expect(new UpdateTransactionStatusCommand('t1', 'FAILED').execute()).rejects.toThrow(
      'Updated transaction not found',
    );
  });

  it('n’annule rien avant exécution et remonte l’échec de la restauration', async () => {
    await new UpdateTransactionStatusCommand('t1', 'FAILED').undo();
    expect(h.updateTransactionStatus).not.toHaveBeenCalled();

    h.getTransaction.mockResolvedValue({ _id: 't1', status: 'PENDING', type: 'REFUND' });
    const command = new UpdateTransactionStatusCommand('t1', 'FAILED');
    expect((await command.execute()).type).toBe('REFUND');
    h.updateTransactionStatus.mockRejectedValueOnce(new Error('verrou'));
    await expect(command.undo()).rejects.toThrow('verrou');
  });
});

describe('RefundTransactionCommand', () => {
  it('rembourse avec le motif donné ou un motif par défaut, sans annulation possible', async () => {
    h.getTransaction.mockResolvedValue({ id: 't1' });
    h.refundTransaction.mockResolvedValue({ id: 'r1' });

    const withReason = new RefundTransactionCommand('t1', 'Doublon');
    expect(withReason.canUndo()).toBe(false);
    expect(withReason.getData()).toEqual({ transactionId: 't1', reason: 'Doublon' });
    expect(await withReason.execute()).toMatchObject({ _id: 'r1', type: 'REFUND' });
    expect(h.refundTransaction).toHaveBeenCalledWith('t1', 'Doublon');

    h.refundTransaction.mockResolvedValue({ _id: 'r2', type: 'PAYMENT' });
    const plain = new RefundTransactionCommand('t1');
    expect(plain.getData()).toEqual({ transactionId: 't1' });
    expect(await plain.execute()).toMatchObject({ _id: 'r2', type: 'PAYMENT' });
    expect(h.refundTransaction).toHaveBeenLastCalledWith('t1', 'Refund requested');
  });

  it('refuse une transaction introuvable', async () => {
    h.getTransaction.mockResolvedValue(null);
    await expect(new RefundTransactionCommand('t9').execute()).rejects.toThrow('Transaction not found');
  });
});

describe('CreatePaymentCommand', () => {
  it('paie puis rembourse à l’annulation', async () => {
    h.processPayment.mockResolvedValue({ success: true, transactionId: 't1' });
    const command = new CreatePaymentCommand({ amount: 20 } as never);
    expect(await command.execute()).toEqual({ success: true, transactionId: 't1' });
    await command.undo();
    expect(h.refundTransaction).toHaveBeenCalledWith('t1', 'Command undo');
  });

  it('ne rembourse pas un paiement échoué, et remonte l’échec du remboursement', async () => {
    await new CreatePaymentCommand({} as never).undo();
    h.processPayment.mockResolvedValue({ success: false });
    const failed = new CreatePaymentCommand({} as never);
    await failed.execute();
    await failed.undo();
    expect(h.refundTransaction).not.toHaveBeenCalled();

    h.processPayment.mockResolvedValue({ success: true, transactionId: 't2' });
    const command = new CreatePaymentCommand({} as never);
    await command.execute();
    h.refundTransaction.mockRejectedValueOnce(new Error('refus'));
    await expect(command.undo()).rejects.toThrow('refus');
  });
});

describe('ConfirmPaymentCommand', () => {
  it('confirme le PaymentIntent et normalise la réponse', async () => {
    h.confirmPaymentIntent.mockResolvedValue({
      success: true,
      requiresAction: true,
      nextAction: { type: 'redirect' },
    });
    const command = new ConfirmPaymentCommand('pi_1', 'pm_1');
    expect(command.canUndo()).toBe(false);
    expect(await command.execute()).toEqual({
      success: true,
      paymentIntentId: 'pi_1',
      error: '',
      requiresAction: true,
      nextAction: { type: 'redirect' },
    });
    expect(h.confirmPaymentIntent).toHaveBeenCalledWith('pi_1', 'pm_1');

    h.confirmPaymentIntent.mockResolvedValue({ error: 'carte refusée' });
    const plain = new ConfirmPaymentCommand('pi_2');
    expect(plain.getData()).toEqual({ paymentIntentId: 'pi_2' });
    expect(await plain.execute()).toMatchObject({ success: false, error: 'carte refusée' });
  });
});
