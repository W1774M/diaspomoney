/**
 * Branches restantes du service facture : création, statuts, échéances.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { InvoiceStatus } from '@/lib/types';

const h = vi.hoisted(() => ({
  pass: () => (_t: unknown, _k: string, d: PropertyDescriptor) => d,
  generateInvoiceNumber: vi.fn(),
  create: vi.fn(),
  findById: vi.fn(),
  findByUser: vi.fn(),
  findInvoicesWithFilters: vi.fn(),
  update: vi.fn(),
  updateStatus: vi.fn(),
  markAsPaid: vi.fn(),
  findOverdue: vi.fn(),
  delete: vi.fn(),
  findOrCreateForPayment: vi.fn(),
  captureException: vi.fn(),
}));

vi.mock('@/repositories', () => ({
  getInvoiceRepository: () => ({
    generateInvoiceNumber: h.generateInvoiceNumber,
    create: h.create,
    findById: h.findById,
    findByUser: h.findByUser,
    findInvoicesWithFilters: h.findInvoicesWithFilters,
    update: h.update,
    updateStatus: h.updateStatus,
    markAsPaid: h.markAsPaid,
    findOverdue: h.findOverdue,
    delete: h.delete,
    findOrCreateForPayment: h.findOrCreateForPayment,
  }),
}));
vi.mock('@/lib/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));
vi.mock('@sentry/nextjs', () => ({
  captureException: h.captureException,
  captureMessage: vi.fn(),
  setUser: vi.fn(),
}));
vi.mock('@/lib/decorators/log.decorator', () => ({ Log: h.pass }));
vi.mock('@/lib/decorators/cache.decorator', () => ({
  Cacheable: h.pass,
  InvalidateCache: h.pass,
}));
vi.mock('@/lib/decorators/validate.decorator', () => ({ Validate: h.pass }));
vi.mock('@/lib/decorators/audit.decorator', () => ({ Audit: h.pass }));
vi.mock('@/lib/decorators/performance.decorator', () => ({ Performance: h.pass }));
vi.mock('@/lib/decorators/transaction.decorator', () => ({ Transaction: h.pass }));

import { invoiceService } from '@/services/invoice/invoice.service';

const due = new Date('2026-04-01T00:00:00.000Z');

function stored(overrides: Record<string, unknown> = {}) {
  return {
    id: 'inv1',
    userId: 'u1',
    currency: 'EUR',
    amount: 50,
    tax: 5,
    items: [{ description: 'Ligne', quantity: 1, unitPrice: 10 }],
    status: 'SENT',
    dueDate: new Date('2026-12-01T00:00:00.000Z'),
    ...overrides,
  };
}

describe('InvoiceService branches', () => {
  beforeEach(() => {
    h.generateInvoiceNumber.mockReset();
    h.create.mockReset();
    h.findById.mockReset();
    h.findByUser.mockReset();
    h.findInvoicesWithFilters.mockReset();
    h.update.mockReset();
    h.updateStatus.mockReset();
    h.markAsPaid.mockReset();
    h.findOverdue.mockReset();
    h.delete.mockReset();
    h.findOrCreateForPayment.mockReset();
    h.captureException.mockReset();
    h.generateInvoiceNumber.mockResolvedValue('INV-2026-1');
    h.create.mockImplementation(async (data: unknown) => ({ id: 'inv-new', ...(data as object) }));
    h.findById.mockResolvedValue(stored());
    h.update.mockResolvedValue({ id: 'inv1' });
    h.updateStatus.mockResolvedValue(true);
    h.markAsPaid.mockResolvedValue(true);
    h.delete.mockResolvedValue(true);
    h.findByUser.mockResolvedValue({ data: [], total: 0 });
    h.findInvoicesWithFilters.mockResolvedValue({ data: [], total: 0 });
    h.findOverdue.mockResolvedValue({ data: [], total: 0 });
    h.findOrCreateForPayment.mockResolvedValue({
      invoice: { id: 'inv-paid', status: 'PAID' },
      created: false,
    });
  });

  it('crée une facture complète, une facture minimale, et propage les erreurs', async () => {
    const created = await invoiceService.createInvoice({
      userId: 'u1',
      amount: 100,
      currency: 'eur',
      tax: 10,
      items: [{ description: 'Consult', quantity: 2, unitPrice: 40, total: 80 }],
      dueDate: due,
      transactionId: 'tx1',
      bookingId: 'b1',
      billingAddress: { street: '1 rue', city: 'Dakar', country: 'SN', postalCode: '10000' },
      metadata: { source: 'web' },
    });
    expect(created.id).toBe('inv-new');
    expect(h.create).toHaveBeenCalledWith(
      expect.objectContaining({
        invoiceNumber: 'INV-2026-1',
        userId: 'u1',
        transactionId: 'tx1',
        bookingId: 'b1',
        amount: 80,
        currency: 'EUR',
        tax: 10,
        totalAmount: 90,
        status: 'DRAFT',
        dueDate: due,
        billingAddress: { street: '1 rue', city: 'Dakar', country: 'SN', postalCode: '10000' },
        metadata: { source: 'web' },
      }),
    );

    await invoiceService.createInvoice({
      userId: 'u1',
      amount: 10,
      currency: 'XOF',
      items: [{ description: 'A', quantity: 1, unitPrice: 10, total: 10 }],
    });
    const minimal = h.create.mock.calls.at(-1)?.[0] as Record<string, unknown>;
    expect(minimal['tax']).toBe(0);
    expect(minimal['currency']).toBe('XOF');
    expect(minimal['amount']).toBe(10);
    expect(minimal['dueDate']).toBeInstanceOf(Date);
    expect(minimal['transactionId']).toBeUndefined();
    expect(minimal['bookingId']).toBeUndefined();
    expect(minimal['billingAddress']).toBeUndefined();
    expect(minimal['metadata']).toBeUndefined();

    await expect(
      invoiceService.createInvoice({
        userId: 'u1',
        amount: 10,
        currency: 'EUR',
        items: undefined as never,
      }),
    ).rejects.toThrow(/at least one line/);

    await expect(
      invoiceService.createInvoice({
        userId: ' ',
        amount: 10,
        currency: 'EUR',
        tax: 0,
        items: [{ description: 'A', quantity: 1, unitPrice: 1, total: 1 }],
      }),
    ).rejects.toThrow(/clientId/);

    h.create.mockRejectedValueOnce(new Error('db'));
    await expect(
      invoiceService.createInvoice({
        userId: 'u1',
        amount: 10,
        currency: 'EUR',
        items: [{ description: 'A', quantity: 1, unitPrice: 10, total: 10 }],
      }),
    ).rejects.toThrow('db');
    expect(h.captureException).toHaveBeenCalled();
  });

  it('propage une erreur de lecture et pagine avec ou sans options', async () => {
    h.findById.mockRejectedValueOnce(new Error('db'));
    await expect(invoiceService.getInvoiceById('inv1')).rejects.toThrow('db');

    const page = { data: [], total: 0 };
    h.findByUser.mockResolvedValue(page);
    await expect(invoiceService.getUserInvoices('u1')).resolves.toBe(page);
    expect(h.findByUser).toHaveBeenCalledWith('u1', undefined);

    await invoiceService.getUserInvoices('u1', { offset: 0 });
    expect(h.findByUser).toHaveBeenCalledWith('u1', { limit: 50, page: 1, offset: 0 });

    h.findByUser.mockRejectedValueOnce(new Error('db'));
    await expect(invoiceService.getUserInvoices('u1')).rejects.toThrow('db');

    await invoiceService.getInvoices({ status: 'DRAFT' });
    expect(h.findInvoicesWithFilters).toHaveBeenCalledWith({ status: 'DRAFT' }, undefined);

    await invoiceService.getInvoices({ status: 'PAID' }, { limit: 5, offset: 2 });
    expect(h.findInvoicesWithFilters).toHaveBeenCalledWith(
      { status: 'PAID' },
      { limit: 5, page: 1, offset: 2 },
    );

    h.findInvoicesWithFilters.mockRejectedValueOnce(new Error('db'));
    await expect(invoiceService.getInvoices({})).rejects.toThrow('db');

    await invoiceService.getOverdueInvoices();
    expect(h.findOverdue).toHaveBeenCalledWith(undefined);
    await invoiceService.getOverdueInvoices({ page: 2, offset: 20 });
    expect(h.findOverdue).toHaveBeenCalledWith({ limit: 50, page: 2, offset: 20 });
    h.findOverdue.mockRejectedValueOnce(new Error('db'));
    await expect(invoiceService.getOverdueInvoices()).rejects.toThrow('db');
    expect(h.captureException).toHaveBeenCalled();
  });

  it('met à jour le montant, la taxe, les lignes, ou signale une facture absente', async () => {
    h.findById.mockResolvedValue(stored({ amount: 50, tax: 5 }));
    h.update.mockResolvedValue({ id: 'inv1', totalAmount: 30 });
    await invoiceService.updateInvoice('inv1', { amount: 20, tax: 10 });
    expect(h.update).toHaveBeenCalledWith(
      'inv1',
      expect.objectContaining({ amount: 20, tax: 10, totalAmount: 30 }),
    );

    h.findById.mockResolvedValue(stored({ amount: 50, tax: 5 }));
    await invoiceService.updateInvoice('inv1', { tax: 0 });
    expect(h.update).toHaveBeenLastCalledWith(
      'inv1',
      expect.objectContaining({ tax: 0, totalAmount: 55 }),
    );

    h.findById.mockResolvedValue(stored({ amount: 40, tax: 0 }));
    await invoiceService.updateInvoice('inv1', { amount: 0 });
    const zeroAmount = h.update.mock.calls.at(-1)?.[1] as Record<string, unknown>;
    expect(zeroAmount['amount']).toBeUndefined();
    expect(zeroAmount['totalAmount']).toBe(40);

    h.findById.mockResolvedValue(stored({ amount: 40 }));
    await invoiceService.updateInvoice('inv1', { amount: 15, tax: 0 });
    expect(h.update).toHaveBeenLastCalledWith(
      'inv1',
      expect.objectContaining({ amount: 15, tax: 0, totalAmount: 20 }),
    );

    h.findById.mockClear();
    await invoiceService.updateInvoice('inv1', {
      items: [{ description: 'B', quantity: 1, unitPrice: 5, total: 5 }],
      billingAddress: { street: '2 rue', city: 'Thiès', country: 'SN', postalCode: '20000' },
      metadata: { channel: 'app' },
    });
    expect(h.findById).not.toHaveBeenCalled();
    expect(h.update).toHaveBeenLastCalledWith(
      'inv1',
      expect.objectContaining({
        items: [{ description: 'B', quantity: 1, unitPrice: 5, total: 5 }],
        billingAddress: { street: '2 rue', city: 'Thiès', country: 'SN', postalCode: '20000' },
        metadata: { channel: 'app' },
      }),
    );

    h.findById.mockResolvedValue(null);
    h.update.mockResolvedValue(null);
    await expect(invoiceService.updateInvoice('inv1', { amount: 20 })).rejects.toThrow(
      'Facture non trouvée',
    );

    h.findById.mockClear();
    h.update.mockResolvedValue(null);
    await expect(
      invoiceService.updateInvoice('inv1', {
        items: [{ description: 'B', quantity: 1, unitPrice: 5, total: 5 }],
      }),
    ).rejects.toThrow('Facture non trouvée');
    expect(h.findById).not.toHaveBeenCalled();

    h.update.mockRejectedValueOnce(new Error('db'));
    await expect(
      invoiceService.updateInvoice('inv1', { metadata: { a: 1 } }),
    ).rejects.toThrow('db');
    expect(h.captureException).toHaveBeenCalled();
  });

  it('change le statut, marque payée et supprime', async () => {
    h.findById.mockResolvedValueOnce(
      stored({ status: 'DRAFT', items: undefined, tax: undefined }),
    );
    await expect(invoiceService.updateInvoiceStatus('inv1', InvoiceStatus.PENDING)).resolves.toBe(true);
    expect(h.updateStatus).toHaveBeenCalledWith('inv1', 'PENDING');

    h.findById.mockResolvedValueOnce(stored({ status: 'SENT' }));
    await expect(invoiceService.updateInvoiceStatus('inv1', InvoiceStatus.PAID)).resolves.toBe(true);
    expect(h.updateStatus).toHaveBeenCalledWith('inv1', 'PAID');

    h.findById.mockResolvedValueOnce(null);
    await expect(invoiceService.updateInvoiceStatus('missing', InvoiceStatus.PENDING)).rejects.toThrow(
      'Facture non trouvée',
    );

    h.findById.mockResolvedValueOnce(stored({ status: 'DRAFT' }));
    await expect(invoiceService.updateInvoiceStatus('inv1', InvoiceStatus.PAID)).rejects.toThrow(
      /Invalid invoice status/,
    );

    h.findById.mockResolvedValueOnce(stored({ status: 'DRAFT' }));
    h.updateStatus.mockRejectedValueOnce(new Error('db'));
    await expect(invoiceService.updateInvoiceStatus('inv1', InvoiceStatus.PENDING)).rejects.toThrow('db');

    const paidAt = new Date('2026-06-01T00:00:00.000Z');
    h.findById.mockResolvedValueOnce(stored({ status: 'SENT' }));
    await expect(invoiceService.markInvoiceAsPaid('inv1', paidAt)).resolves.toBe(true);
    expect(h.markAsPaid).toHaveBeenCalledWith('inv1', paidAt);

    h.findById.mockResolvedValueOnce(stored({ status: 'SENT', items: undefined }));
    h.markAsPaid.mockResolvedValueOnce(false);
    await expect(invoiceService.markInvoiceAsPaid('inv1')).resolves.toBe(false);
    expect(h.markAsPaid).toHaveBeenLastCalledWith('inv1', expect.any(Date));

    h.findById.mockResolvedValueOnce(null);
    await expect(invoiceService.markInvoiceAsPaid('missing')).rejects.toThrow('Facture non trouvée');

    h.findById.mockResolvedValueOnce(stored({ status: 'DRAFT' }));
    await expect(invoiceService.markInvoiceAsPaid('inv1', paidAt)).rejects.toThrow(
      /Invalid invoice status/,
    );

    h.findById.mockResolvedValueOnce(stored({ status: 'SENT' }));
    h.markAsPaid.mockRejectedValueOnce(new Error('db'));
    await expect(invoiceService.markInvoiceAsPaid('inv1', paidAt)).rejects.toThrow('db');

    h.delete.mockResolvedValueOnce(true);
    await expect(invoiceService.deleteInvoice('inv1')).resolves.toBe(true);
    h.delete.mockResolvedValueOnce(false);
    await expect(invoiceService.deleteInvoice('inv1')).resolves.toBe(false);
    h.delete.mockRejectedValueOnce(new Error('db'));
    await expect(invoiceService.deleteInvoice('inv1')).rejects.toThrow('db');
    expect(h.captureException).toHaveBeenCalled();
  });

  it('émet un reçu payé sans réservation ni prestataire', async () => {
    const paidAt = new Date('2026-05-01T00:00:00.000Z');
    const result = await invoiceService.issuePaidInvoiceForPayment({
      paymentIntentId: 'pi_min',
      userId: 'u1',
      amount: 25,
      currency: 'xof',
      description: 'Devis',
      paidAt,
      paymentMethod: 'Mobile',
      metadata: { channel: 'app' },
    });
    expect(result.created).toBe(false);
    const payload = h.findOrCreateForPayment.mock.calls[0]?.[0];
    const body = h.findOrCreateForPayment.mock.calls[0]?.[1] as Record<string, unknown>;
    expect(payload).toBe('pi_min');
    expect(body['bookingId']).toBeUndefined();
    expect(body['providerId']).toBeUndefined();
    expect(body['status']).toBe('PAID');
    expect(body['currency']).toBe('XOF');
    expect(body['amount']).toBe(25);
    expect(body['paidAt']).toBe(paidAt);
    const metadata = body['metadata'] as Record<string, unknown>;
    expect(metadata['channel']).toBe('app');
    expect(metadata['paymentIntentId']).toBe('pi_min');
    expect(metadata['serviceName']).toBe('Devis');
    expect(metadata['paymentMethod']).toBe('Mobile');
    expect(metadata['bookingId']).toBeUndefined();
    expect(metadata['providerId']).toBeUndefined();

    await invoiceService.issuePaidInvoiceForPayment({
      paymentIntentId: 'pi_bare',
      userId: 'u1',
      amount: 10,
      currency: 'EUR',
      description: 'Nu',
    });
    const bare = h.findOrCreateForPayment.mock.calls.at(-1)?.[1] as Record<string, unknown>;
    const bareMeta = bare['metadata'] as Record<string, unknown>;
    expect(bareMeta['paymentMethod']).toBe('Carte bancaire');
    expect(bare['issueDate']).toBeInstanceOf(Date);
    expect(bare['bookingId']).toBeUndefined();

    h.findOrCreateForPayment.mockRejectedValueOnce(new Error('db'));
    await expect(
      invoiceService.issuePaidInvoiceForPayment({
        paymentIntentId: 'pi_err',
        userId: 'u1',
        amount: 10,
        currency: 'EUR',
        description: 'Erreur',
      }),
    ).rejects.toThrow('db');
  });
});
