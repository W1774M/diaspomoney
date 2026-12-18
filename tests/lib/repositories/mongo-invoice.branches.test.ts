// @vitest-environment node
/**
 * Branches de MongoInvoiceRepository avec une collection mockée.
 * Le constructeur n'accepte pas de client : on remplace mongoClient.
 */
import { ObjectId } from 'mongodb';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { invoiceMapper } from '@/lib/mappers';

const {
  findOne,
  find,
  insertOne,
  findOneAndUpdate,
  deleteOne,
  countDocuments,
  createIndex,
  toArray,
  captureException,
} = vi.hoisted(() => {
  const toArray = vi.fn();
  return {
    findOne: vi.fn(),
    find: vi.fn(),
    insertOne: vi.fn(),
    findOneAndUpdate: vi.fn(),
    deleteOne: vi.fn(),
    countDocuments: vi.fn(),
    createIndex: vi.fn(),
    toArray,
    captureException: vi.fn(),
  };
});

vi.mock('@/lib/mongodb', () => ({
  mongoClient: Promise.resolve({
    db: () => ({
      collection: () => ({
        findOne,
        find,
        insertOne,
        findOneAndUpdate,
        deleteOne,
        countDocuments,
        createIndex,
      }),
    }),
  }),
  default: vi.fn(),
}));
vi.mock('@sentry/nextjs', () => ({ captureException }));
vi.mock('@/lib/logger', () => ({
  childLogger: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() }),
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));
vi.mock('@/lib/decorators/log.decorator', () => ({
  Log: () => (_target: unknown, _key: string, descriptor: PropertyDescriptor) => descriptor,
}));
vi.mock('@/lib/decorators/cache.decorator', () => ({
  Cacheable: () => (_target: unknown, _key: string, descriptor: PropertyDescriptor) => descriptor,
  InvalidateCache: () => (_target: unknown, _key: string, descriptor: PropertyDescriptor) => descriptor,
}));

import { MongoInvoiceRepository } from '@/repositories/implementations/MongoInvoiceRepository';

const OID = '507f1f77bcf86cd799439011';
const dbError = new Error('base indisponible');

let readDoc: Record<string, unknown> | null = null;
let numberDoc: Record<string, unknown> | null = null;
let paymentDoc: Record<string, unknown> | null = null;
let looseDoc: Record<string, unknown> | null = null;
let updatePayload: unknown = null;
let upsertPayload: unknown = null;
let paymentReads: Array<Record<string, unknown> | null> | null = null;
let lastSort: unknown = null;
let lastSkip: unknown = null;
let lastLimit: unknown = null;

function invoiceDoc(extra: Record<string, unknown> = {}) {
  return {
    _id: new ObjectId(OID),
    id: OID,
    invoiceNumber: 'INV-2026-000001',
    customerId: 'cust-1',
    userId: 'cust-1',
    providerId: 'prov-1',
    amount: 100,
    currency: 'EUR',
    tax: 20,
    totalAmount: 120,
    status: 'PAID',
    issueDate: new Date('2026-01-01T00:00:00.000Z'),
    dueDate: new Date('2026-02-01T00:00:00.000Z'),
    items: [{ description: 'Soin', quantity: 1, unitPrice: 100, total: 100 }],
    createdAt: new Date('2026-01-01T00:00:00.000Z'),
    updatedAt: new Date('2026-01-02T00:00:00.000Z'),
    transactionId: 'tx-1',
    bookingId: 'bk-1',
    paidAt: new Date('2026-01-15T00:00:00.000Z'),
    billingAddress: { street: '1', city: 'Dakar', country: 'SN' },
    metadata: { source: 'test' },
    ...extra,
  };
}

function cursor() {
  const query: {
    sort: (value: unknown) => typeof query;
    skip: (value: unknown) => typeof query;
    limit: (value: unknown) => typeof query;
    toArray: typeof toArray;
  } = {
    sort: (value: unknown) => {
      lastSort = value;
      return query;
    },
    skip: (value: unknown) => {
      lastSkip = value;
      return query;
    },
    limit: (value: unknown) => {
      lastLimit = value;
      return query;
    },
    toArray,
  };
  return query;
}

function lastCountFilter(): Record<string, unknown> {
  const call = countDocuments.mock.calls.at(-1);
  return (call?.[0] ?? {}) as Record<string, unknown>;
}

describe('MongoInvoiceRepository — branches', () => {
  let repo: MongoInvoiceRepository;

  beforeEach(() => {
    findOne.mockReset();
    find.mockReset();
    insertOne.mockReset();
    findOneAndUpdate.mockReset();
    deleteOne.mockReset();
    countDocuments.mockReset();
    createIndex.mockReset();
    toArray.mockReset();
    captureException.mockReset();
    readDoc = null;
    numberDoc = null;
    paymentDoc = null;
    looseDoc = null;
    updatePayload = null;
    upsertPayload = { value: invoiceDoc(), lastErrorObject: {} };
    paymentReads = null;
    lastSort = null;
    lastSkip = null;
    lastLimit = null;
    findOne.mockImplementation(async (filter?: Record<string, unknown>) => {
      if (!filter) return null;
      if ('invoiceNumber' in filter) return numberDoc;
      if ('paymentIntentId' in filter) {
        if (paymentReads) return paymentReads.shift() ?? null;
        return paymentDoc;
      }
      if ('_id' in filter) return readDoc;
      return looseDoc;
    });
    find.mockImplementation(() => cursor());
    toArray.mockResolvedValue([]);
    countDocuments.mockResolvedValue(0);
    insertOne.mockImplementation(async (doc: { _id?: ObjectId }) => ({
      insertedId: doc._id ?? new ObjectId(OID),
    }));
    findOneAndUpdate.mockImplementation(async (_filter: unknown, _update: unknown, options?: { upsert?: boolean }) => {
      if (options?.upsert) return upsertPayload;
      return updatePayload;
    });
    deleteOne.mockResolvedValue({ deletedCount: 0 });
    createIndex.mockResolvedValue('uniq_paymentIntentId');
    repo = new MongoInvoiceRepository();
  });

  it('lit, liste, compte et détecte les documents présents ou absents', async () => {
    expect(await repo.findById(OID)).toBeNull();
    expect(await repo.findOne({ userId: 'absent' })).toBeNull();
    expect(await repo.findAll()).toEqual([]);
    expect(await repo.count()).toBe(0);
    expect(await repo.exists(OID)).toBe(false);

    readDoc = invoiceDoc();
    looseDoc = invoiceDoc({
      tax: 0,
      items: undefined,
      transactionId: undefined,
      bookingId: undefined,
      billingAddress: undefined,
      metadata: undefined,
      paidAt: undefined,
    });
    toArray.mockResolvedValue([invoiceDoc(), invoiceDoc({ tax: 0 })]);
    countDocuments.mockResolvedValue(2);
    const found = await repo.findById(OID);
    expect(found?.id).toBe(OID);
    expect(found?.transactionId).toBe('tx-1');
    expect(found?.bookingId).toBe('bk-1');
    expect(found?.billingAddress?.city).toBe('Dakar');
    expect(found?.metadata).toEqual({ source: 'test' });
    expect(found?.tax).toBe(20);
    expect(found?.paidAt).toBeUndefined();

    const plain = await repo.findOne({ userId: 'cust-1' });
    expect(plain?.tax).toBe(0);
    expect(plain?.transactionId).toBeUndefined();
    expect(plain?.items).toEqual([]);
    expect(await repo.count({ status: 'PAID' })).toBe(2);
    expect(await repo.exists(OID)).toBe(true);
    expect(await repo.findAll({ status: 'PAID' })).toHaveLength(2);

    const spy = vi.spyOn(invoiceMapper, 'map').mockReturnValue({
      id: OID,
      _id: OID,
      invoiceNumber: 'INV',
      customerId: 'c',
      providerId: 'p',
      amount: 1,
      currency: 'EUR',
      tax: null,
      totalAmount: 1,
      status: 'PENDING',
      issueDate: '2026-01-01T00:00:00.000Z',
      dueDate: '2026-02-01T00:00:00.000Z',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-02T00:00:00.000Z',
      paidAt: '2026-03-01T00:00:00.000Z',
      items: undefined,
      transactionId: 'tx',
      bookingId: 'bk',
      billingAddress: { city: 'Dakar' },
      metadata: { a: 1 },
    } as never);
    const forced = await repo.findById(OID);
    expect(forced?.paidAt).toBeInstanceOf(Date);
    expect(forced?.items).toEqual([]);
    expect(forced?.tax).toBe(0);
    spy.mockRestore();
  });

  it('crée avec ou sans numéro, met à jour, supprime', async () => {
    readDoc = invoiceDoc();
    const created = await repo.create({ id: OID, invoiceNumber: 'INV-9', amount: 10 });
    expect(created.invoiceNumber).toBe('INV-2026-000001');
    const inserted = insertOne.mock.calls.at(-1)?.[0] as { _id: ObjectId };
    expect(inserted._id.toString()).toBe(OID);

    numberDoc = null;
    const generated = await repo.create({ amount: 5 });
    expect(generated.id).toBe(OID);
    expect(String((insertOne.mock.calls.at(-1)?.[0] as { invoiceNumber?: string }).invoiceNumber)).toMatch(/^INV-\d{4}-000001$/);

    readDoc = null;
    await expect(repo.create({ invoiceNumber: 'INV-X' })).rejects.toThrow('Failed to create invoice');
    expect(captureException).toHaveBeenCalled();

    updatePayload = invoiceDoc();
    expect((await repo.update(OID, { amount: 9 }))?.amount).toBe(100);
    updatePayload = { value: invoiceDoc({ amount: 3 }), lastErrorObject: { n: 1 } };
    expect(await repo.update(OID, { amount: 3 })).toBeTruthy();
    updatePayload = null;
    expect(await repo.update(OID, { amount: 1 })).toBeNull();

    deleteOne.mockResolvedValueOnce({ deletedCount: 1 });
    expect(await repo.delete(OID)).toBe(true);
    deleteOne.mockResolvedValueOnce({ deletedCount: 0 });
    expect(await repo.delete(OID)).toBe(false);
    deleteOne.mockResolvedValueOnce({});
    expect(await repo.delete(OID)).toBe(false);
    deleteOne.mockResolvedValueOnce({ deletedCount: -1 });
    expect(await repo.delete(OID)).toBe(false);
  });

  it('propage les erreurs de lecture et d’écriture', async () => {
    await expect(repo.findById('pas-un-id')).rejects.toThrow();
    expect(captureException).toHaveBeenCalled();
    findOne.mockRejectedValueOnce(dbError);
    await expect(repo.findOne({ userId: 'u' })).rejects.toThrow('base indisponible');
    toArray.mockRejectedValueOnce(dbError);
    await expect(repo.findAll()).rejects.toThrow('base indisponible');
    countDocuments.mockRejectedValueOnce(dbError);
    await expect(repo.count()).rejects.toThrow('base indisponible');
    await expect(repo.exists('pas-un-id')).rejects.toThrow();
    insertOne.mockRejectedValueOnce(dbError);
    await expect(repo.create({ invoiceNumber: 'INV-1' })).rejects.toThrow('base indisponible');
    await expect(repo.update('pas-un-id', { amount: 1 })).rejects.toThrow();
    await expect(repo.delete('pas-un-id')).rejects.toThrow();
    findOne.mockRejectedValueOnce(dbError);
    await expect(repo.generateInvoiceNumber()).rejects.toThrow('base indisponible');
  });

  it('pagine, filtre par utilisateur, statut et retard', async () => {
    countDocuments.mockResolvedValue(100);
    toArray.mockResolvedValue([invoiceDoc()]);
    const defaults = await repo.findWithPagination();
    expect(defaults.pagination).toMatchObject({ page: 1, limit: 50, hasNext: true, hasPrev: false });
    expect(lastSort).toEqual({ createdAt: -1 });

    const window = await repo.findWithPagination(undefined, { limit: 10, offset: 20 } as never);
    expect(window.pagination.page).toBe(3);
    expect(window.pagination.hasNext).toBe(true);
    expect(window.pagination.hasPrev).toBe(true);
    expect(lastSkip).toBe(20);
    expect(lastLimit).toBe(10);

    countDocuments.mockResolvedValue(5);
    const small = await repo.findWithPagination({ status: 'DRAFT' }, { limit: 10, offset: 0, page: 1 });
    expect(small.pagination.hasNext).toBe(false);
    expect(small.pagination.hasPrev).toBe(false);
    expect(small.total).toBe(5);

    await repo.findByUser('user-9', { limit: 2 } as never);
    expect(lastCountFilter()).toMatchObject({ userId: 'user-9' });
    await repo.findByStatus('OVERDUE');
    expect(lastCountFilter()).toMatchObject({ status: 'OVERDUE' });

    await repo.findOverdue({ limit: 5 } as never);
    const overdue = lastCountFilter();
    expect(overdue['status']).toBe('PENDING');
    expect(overdue['dueDate']).toBeTruthy();

    countDocuments.mockRejectedValueOnce(dbError);
    await expect(repo.findWithPagination()).rejects.toThrow('base indisponible');
    countDocuments.mockRejectedValueOnce(dbError);
    await expect(repo.findOverdue()).rejects.toThrow('base indisponible');
    expect(captureException).toHaveBeenCalled();
  });

  it('numérote, change le statut et marque payé', async () => {
    const year = new Date().getFullYear();
    expect(await repo.generateInvoiceNumber()).toBe(`INV-${year}-000001`);
    numberDoc = { invoiceNumber: `INV-${year}-000041` };
    expect(await repo.generateInvoiceNumber()).toBe(`INV-${year}-000042`);
    numberDoc = { invoiceNumber: `INV-${year}-abc` };
    expect(await repo.generateInvoiceNumber()).toBe(`INV-${year}-000001`);
    numberDoc = { amount: 1 };
    expect(await repo.generateInvoiceNumber()).toBe(`INV-${year}-000001`);

    updatePayload = invoiceDoc();
    expect(await repo.updateStatus(OID, 'PAID')).toBe(true);
    expect(await repo.markAsPaid(OID, new Date('2026-03-01T00:00:00.000Z'))).toBe(true);
    updatePayload = null;
    expect(await repo.updateStatus(OID, 'CANCELLED')).toBe(false);
    expect(await repo.markAsPaid(OID, new Date('2026-03-02T00:00:00.000Z'))).toBe(false);
    await expect(repo.updateStatus('pas-un-id', 'PAID')).rejects.toThrow();
    await expect(repo.markAsPaid('pas-un-id', new Date())).rejects.toThrow();
  });

  it('retrouve ou crée une facture de paiement', async () => {
    await expect(repo.findOrCreateForPayment('', { amount: 1 })).rejects.toThrow('paymentIntentId is required');

    paymentDoc = invoiceDoc({ paymentIntentId: 'pi_old' });
    const existing = await repo.findOrCreateForPayment('pi_old', { invoiceNumber: 'INV-1' });
    expect(existing.created).toBe(false);
    expect(findOneAndUpdate).not.toHaveBeenCalled();

    paymentDoc = null;
    upsertPayload = { value: invoiceDoc(), lastErrorObject: { upserted: new ObjectId(OID) } };
    const fresh = await repo.findOrCreateForPayment('pi_new', { id: OID, _id: 'ignore', amount: 8 });
    expect(fresh.created).toBe(true);
    expect(createIndex).toHaveBeenCalledTimes(1);
    const inserted = findOneAndUpdate.mock.calls.at(-1)?.[1] as { $setOnInsert: Record<string, unknown> };
    expect(inserted.$setOnInsert).not.toHaveProperty('id');
    expect(inserted.$setOnInsert).not.toHaveProperty('_id');
    expect(String(inserted.$setOnInsert['invoiceNumber'])).toMatch(/^INV-\d{4}-000001$/);
    expect(inserted.$setOnInsert['paymentIntentId']).toBe('pi_new');

    await repo.findOrCreateForPayment('pi_again', { invoiceNumber: 'INV-KEEP', amount: 2 });
    expect(createIndex).toHaveBeenCalledTimes(1);
    const kept = findOneAndUpdate.mock.calls.at(-1)?.[1] as { $setOnInsert: Record<string, unknown> };
    expect(kept.$setOnInsert['invoiceNumber']).toBe('INV-KEEP');

    upsertPayload = { value: invoiceDoc(), lastErrorObject: {} };
    const replay = await repo.findOrCreateForPayment('pi_replay', { invoiceNumber: 'INV-2' });
    expect(replay.created).toBe(false);

    upsertPayload = { value: null, lastErrorObject: {} };
    await expect(repo.findOrCreateForPayment('pi_empty', { invoiceNumber: 'INV-3' })).rejects.toThrow(
      'Failed to create invoice for payment',
    );

    const duplicate = Object.assign(new Error('dup'), { code: 11000 });
    paymentReads = [null, invoiceDoc()];
    findOneAndUpdate.mockRejectedValueOnce(duplicate);
    const winner = await repo.findOrCreateForPayment('pi_race', { invoiceNumber: 'INV-4' });
    expect(winner.created).toBe(false);

    paymentReads = [null, null];
    findOneAndUpdate.mockRejectedValueOnce(duplicate);
    await expect(repo.findOrCreateForPayment('pi_lost', { invoiceNumber: 'INV-5' })).rejects.toThrow('dup');

    findOneAndUpdate.mockRejectedValueOnce(dbError);
    await expect(repo.findOrCreateForPayment('pi_down', { invoiceNumber: 'INV-6' })).rejects.toThrow(
      'base indisponible',
    );
    expect(captureException).toHaveBeenCalled();
  });

  it('réessaie l’index de paiement après un échec', async () => {
    createIndex.mockRejectedValueOnce(new Error('index'));
    upsertPayload = { value: invoiceDoc(), lastErrorObject: { upserted: new ObjectId(OID) } };
    await repo.findOrCreateForPayment('pi_a', { invoiceNumber: 'INV-A' });
    await repo.findOrCreateForPayment('pi_b', { invoiceNumber: 'INV-B' });
    expect(createIndex).toHaveBeenCalledTimes(2);
  });

  it('construit les filtres de recherche et leur pagination', async () => {
    const from = new Date('2026-01-01T00:00:00.000Z');
    const to = new Date('2026-02-01T00:00:00.000Z');
    countDocuments.mockResolvedValue(3);
    toArray.mockResolvedValue([invoiceDoc()]);

    await repo.findInvoicesWithFilters(
      {
        userId: 'u',
        transactionId: 't',
        bookingId: 'b',
        status: 'PAID',
        dateFrom: from,
        dateTo: to,
        minAmount: 1,
        maxAmount: 9,
      },
      { limit: 10, page: 2, sort: { amount: 1, createdAt: -1 } },
    );
    const both = lastCountFilter();
    expect(both['userId']).toBe('u');
    expect(both['transactionId']).toBe('t');
    expect(both['bookingId']).toBe('b');
    expect(both['status']).toBe('PAID');
    expect(both['createdAt']).toMatchObject({ $gte: from, $lte: to });
    expect(both['totalAmount']).toMatchObject({ $gte: 1, $lte: 9 });
    expect(lastSort).toEqual({ amount: 1, createdAt: -1 });
    expect(lastSkip).toBe(10);

    await repo.findInvoicesWithFilters({ dateFrom: from });
    expect(lastCountFilter()['createdAt']).toMatchObject({ $gte: from });
    await repo.findInvoicesWithFilters({ dateTo: to });
    expect(lastCountFilter()['createdAt']).toMatchObject({ $lte: to });
    await repo.findInvoicesWithFilters({ minAmount: 0 });
    expect(lastCountFilter()['totalAmount']).toMatchObject({ $gte: 0 });
    await repo.findInvoicesWithFilters({ maxAmount: 4 });
    expect(lastCountFilter()['totalAmount']).toMatchObject({ $lte: 4 });

    await repo.findInvoicesWithFilters({}, { limit: 5, offset: 3, page: 9 });
    expect(lastSkip).toBe(3);
    expect(lastLimit).toBe(5);

    await repo.findInvoicesWithFilters({});
    expect(lastCountFilter()).toEqual({});
    expect(lastLimit).toBe(50);

    await repo.findInvoicesWithFilters({}, { page: 2 } as never);
    expect(lastLimit).toBe(50);
    expect(lastSkip).toBe(0);

    countDocuments.mockRejectedValueOnce(dbError);
    await expect(repo.findInvoicesWithFilters({ userId: 'u' })).rejects.toThrow('base indisponible');
  });
});
