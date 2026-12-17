// @vitest-environment node
/**
 * Branches de MongoTransactionRepository avec une collection mockée.
 * Le constructeur n'accepte pas de client : on remplace mongoClient.
 */
import { ObjectId } from 'mongodb';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { TransactionStatus } from '@/lib/types/transaction.types';

const {
  findOne,
  find,
  insertOne,
  findOneAndUpdate,
  deleteOne,
  countDocuments,
  aggregate,
  toArray,
  captureException,
} = vi.hoisted(() => ({
  findOne: vi.fn(),
  find: vi.fn(),
  insertOne: vi.fn(),
  findOneAndUpdate: vi.fn(),
  deleteOne: vi.fn(),
  countDocuments: vi.fn(),
  aggregate: vi.fn(),
  toArray: vi.fn(),
  captureException: vi.fn(),
}));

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
        aggregate,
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

import { MongoTransactionRepository } from '@/repositories/implementations/MongoTransactionRepository';

const OID = '507f1f77bcf86cd799439011';
const dbError = new Error('base indisponible');
const createdAt = new Date('2026-01-01T00:00:00.000Z');
const updatedAt = new Date('2026-01-02T00:00:00.000Z');
const completedAt = new Date('2026-01-03T00:00:00.000Z');
const failedAt = new Date('2026-01-04T00:00:00.000Z');

let readDoc: Record<string, unknown> | null = null;
let updatePayload: unknown = null;
let deleteResult: { deletedCount?: number } = { deletedCount: 0 };
let findOneError: Error | null = null;
let insertError: Error | null = null;
let updateError: Error | null = null;
let deleteError: Error | null = null;
let aggregateError: Error | null = null;
let countFallback = 0;
let countQueue: number[] = [];
let countErrors: Error[] = [];
let arrayFallback: unknown[] = [];
let arrayQueue: unknown[][] = [];
let arrayErrors: Error[] = [];
let aggregates: unknown[][] = [];
let lastSort: unknown = null;
let lastSkip: unknown = null;
let lastLimit: unknown = null;
let lastFindFilter: unknown = null;

function txDoc(extra: Record<string, unknown> = {}) {
  return {
    _id: new ObjectId(OID),
    id: OID,
    payerId: 'payer-1',
    beneficiaryId: 'ben-1',
    amount: 80,
    currency: 'XOF',
    exchangeRate: 655,
    fees: 5,
    totalAmount: 85,
    serviceType: 'BTP',
    serviceId: 'svc-1',
    description: 'transfert',
    status: 'COMPLETED',
    type: 'REFUND',
    paymentMethod: 'CARD',
    paymentProvider: 'STRIPE',
    paymentIntentId: 'pi_1',
    refundId: 're_1',
    metadata: { source: 'test' },
    completedAt,
    failedAt,
    failureReason: 'fonds insuffisants',
    createdAt,
    updatedAt,
    ...extra,
  };
}

function sparseTx() {
  return {
    _id: new ObjectId(OID),
    status: 'PENDING',
    createdAt,
    updatedAt,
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

function inserted(): {
  _id?: ObjectId;
  id?: string;
  payerId?: string;
  createdAt?: Date;
  updatedAt?: Date;
} {
  return (insertOne.mock.calls.at(-1)?.[0] ?? {}) as {
    _id?: ObjectId;
    id?: string;
    payerId?: string;
    createdAt?: Date;
    updatedAt?: Date;
  };
}

function updatedSet(): Record<string, unknown> {
  const update = findOneAndUpdate.mock.calls.at(-1)?.[1] as { $set?: Record<string, unknown> } | undefined;
  return update?.$set ?? {};
}

function matchOfLastAggregate(): Record<string, unknown> {
  const pipeline = (aggregate.mock.calls.at(-1)?.[0] ?? []) as Array<{ $match?: Record<string, unknown> }>;
  return pipeline[0]?.$match ?? {};
}

describe('MongoTransactionRepository — branches', () => {
  let repo: MongoTransactionRepository;

  beforeEach(() => {
    findOne.mockReset();
    find.mockReset();
    insertOne.mockReset();
    findOneAndUpdate.mockReset();
    deleteOne.mockReset();
    countDocuments.mockReset();
    aggregate.mockReset();
    toArray.mockReset();
    captureException.mockReset();
    readDoc = null;
    updatePayload = null;
    deleteResult = { deletedCount: 0 };
    findOneError = null;
    insertError = null;
    updateError = null;
    deleteError = null;
    aggregateError = null;
    countFallback = 0;
    countQueue = [];
    countErrors = [];
    arrayFallback = [];
    arrayQueue = [];
    arrayErrors = [];
    aggregates = [];
    lastSort = null;
    lastSkip = null;
    lastLimit = null;
    lastFindFilter = null;
    findOne.mockImplementation(async () => {
      if (findOneError) {
        const error = findOneError;
        findOneError = null;
        throw error;
      }
      return readDoc;
    });
    find.mockImplementation((filter?: unknown) => {
      lastFindFilter = filter ?? {};
      return cursor();
    });
    toArray.mockImplementation(async () => {
      const failure = arrayErrors.shift();
      if (failure) throw failure;
      const next = arrayQueue.shift();
      return next === undefined ? arrayFallback : next;
    });
    countDocuments.mockImplementation(async () => {
      const failure = countErrors.shift();
      if (failure) throw failure;
      const next = countQueue.shift();
      return next === undefined ? countFallback : next;
    });
    insertOne.mockImplementation(async (doc: { _id?: ObjectId }) => {
      if (insertError) {
        const error = insertError;
        insertError = null;
        throw error;
      }
      return { insertedId: doc._id ?? new ObjectId(OID) };
    });
    findOneAndUpdate.mockImplementation(async () => {
      if (updateError) {
        const error = updateError;
        updateError = null;
        throw error;
      }
      return updatePayload;
    });
    deleteOne.mockImplementation(async () => {
      if (deleteError) {
        const error = deleteError;
        deleteError = null;
        throw error;
      }
      return deleteResult;
    });
    aggregate.mockImplementation(() => {
      if (aggregateError) {
        const error = aggregateError;
        aggregateError = null;
        throw error;
      }
      return { toArray: async () => aggregates.shift() ?? [] };
    });
    repo = new MongoTransactionRepository();
  });

  it('lit, liste, compte et mappe les documents complets ou partiels', async () => {
    expect(await repo.findById(OID)).toBeNull();
    expect(await repo.findOne({ payerId: 'absent' })).toBeNull();
    expect(await repo.findAll()).toEqual([]);
    expect(lastFindFilter).toEqual({});
    expect(await repo.count()).toBe(0);
    expect(lastCountFilter()).toEqual({});
    expect(await repo.exists(OID)).toBe(false);

    readDoc = txDoc();
    const found = await repo.findById(OID);
    expect(found?.id).toBe(OID);
    expect(found?._id).toBe(OID);
    expect(found?.payerId).toBe('payer-1');
    expect(found?.beneficiaryId).toBe('ben-1');
    expect(found?.amount).toBe(80);
    expect(found?.currency).toBe('XOF');
    expect(found?.exchangeRate).toBe(655);
    expect(found?.fees).toBe(5);
    expect(found?.totalAmount).toBe(85);
    expect(found?.serviceType).toBe('BTP');
    expect(found?.serviceId).toBe('svc-1');
    expect(found?.description).toBe('transfert');
    expect(found?.status).toBe('COMPLETED');
    expect(found?.type).toBe('REFUND');
    expect(found?.paymentMethod).toBe('CARD');
    expect(found?.paymentProvider).toBe('STRIPE');
    expect(found?.paymentIntentId).toBe('pi_1');
    expect(found?.refundId).toBe('re_1');
    expect(found?.metadata).toEqual({ source: 'test' });
    expect(found?.completedAt).toEqual(completedAt);
    expect(found?.failedAt).toEqual(failedAt);
    expect(found?.failureReason).toBe('fonds insuffisants');
    expect(found?.createdAt).toEqual(createdAt);
    expect(found?.updatedAt).toEqual(updatedAt);

    readDoc = sparseTx();
    const sparse = await repo.findById(OID);
    expect(sparse?.payerId).toBe('');
    expect(sparse?.beneficiaryId).toBe('');
    expect(sparse?.amount).toBe(0);
    expect(sparse?.fees).toBe(0);
    expect(sparse?.totalAmount).toBe(0);
    expect(sparse?.currency).toBe('EUR');
    expect(sparse?.exchangeRate).toBe(1);
    expect(sparse?.serviceType).toBe('HEALTH');
    expect(sparse?.serviceId).toBeUndefined();
    expect(sparse?.description).toBeUndefined();
    expect(sparse?.type).toBe('PAYMENT');
    expect(sparse?.status).toBe('PENDING');
    expect(sparse?.paymentMethod).toBeUndefined();
    expect(sparse?.paymentProvider).toBeUndefined();
    expect(sparse?.paymentIntentId).toBeUndefined();
    expect(sparse?.refundId).toBeUndefined();
    expect(sparse?.metadata).toBeUndefined();
    expect(sparse?.completedAt).toBeUndefined();
    expect(sparse?.failedAt).toBeUndefined();
    expect(sparse?.failureReason).toBeUndefined();

    readDoc = txDoc({ exchangeRate: 0 });
    expect((await repo.findById(OID))?.exchangeRate).toBe(0);
    readDoc = txDoc({ exchangeRate: null });
    expect((await repo.findById(OID))?.exchangeRate).toBe(1);

    arrayFallback = [txDoc(), sparseTx()];
    expect(await repo.findAll({ payerId: 'payer-1' })).toHaveLength(2);
    expect(lastFindFilter).toEqual({ payerId: 'payer-1' });
    readDoc = txDoc({ amount: 3 });
    expect((await repo.findOne({ paymentIntentId: 'pi_1' }))?.amount).toBe(3);
    countFallback = 4;
    expect(await repo.count({ status: 'COMPLETED' })).toBe(4);
    expect(lastCountFilter()).toEqual({ status: 'COMPLETED' });
    expect(await repo.exists(OID)).toBe(true);
  });

  it('crée avec ou sans identifiant, met à jour et supprime', async () => {
    readDoc = txDoc();
    const created = await repo.create({ id: OID, amount: 10, payerId: 'payer-1' });
    expect(created.id).toBe(OID);
    expect(inserted()._id?.toString()).toBe(OID);
    expect(inserted().id).toBe(OID);
    expect(inserted().createdAt).toBeInstanceOf(Date);
    expect(inserted().updatedAt).toBeInstanceOf(Date);

    await repo.create({ amount: 5, payerId: 'payer-2' });
    expect(inserted()._id).toBeInstanceOf(ObjectId);
    expect(inserted().id).toBeUndefined();
    expect(inserted().payerId).toBe('payer-2');

    const calls = insertOne.mock.calls.length;
    await expect(repo.create({ id: 'pas-un-id', amount: 1 })).rejects.toThrow();
    expect(insertOne.mock.calls.length).toBe(calls);
    expect(captureException).toHaveBeenCalled();

    readDoc = null;
    await expect(repo.create({ amount: 1 })).rejects.toThrow('Failed to create transaction');

    updatePayload = txDoc({ amount: 9 });
    expect((await repo.update(OID, { amount: 9 }))?.amount).toBe(9);
    updatePayload = { value: txDoc({ amount: 4 }), lastErrorObject: { n: 1 } };
    expect((await repo.update(OID, { amount: 4 }))?.amount).toBe(4);
    updatePayload = { ok: 1, value: txDoc({ amount: 2 }) };
    expect((await repo.update(OID, { amount: 2 }))?.amount).toBe(2);
    updatePayload = { value: null, lastErrorObject: {} };
    expect(await repo.update(OID, { amount: 1 })).toBeNull();
    updatePayload = null;
    expect(await repo.update(OID, { amount: 1 })).toBeNull();

    deleteResult = { deletedCount: 1 };
    expect(await repo.delete(OID)).toBe(true);
    deleteResult = { deletedCount: 0 };
    expect(await repo.delete(OID)).toBe(false);
    deleteResult = {};
    expect(await repo.delete(OID)).toBe(false);
    deleteResult = { deletedCount: -1 };
    expect(await repo.delete(OID)).toBe(false);
  });

  it('propage les erreurs de lecture et d’écriture', async () => {
    await expect(repo.findById('pas-un-id')).rejects.toThrow();
    expect(captureException).toHaveBeenCalled();
    findOneError = dbError;
    await expect(repo.findOne({ payerId: 'u' })).rejects.toThrow('base indisponible');
    arrayErrors.push(dbError);
    await expect(repo.findAll()).rejects.toThrow('base indisponible');
    countErrors.push(dbError);
    await expect(repo.count()).rejects.toThrow('base indisponible');
    await expect(repo.exists('pas-un-id')).rejects.toThrow();
    countErrors.push(dbError);
    await expect(repo.exists(OID)).rejects.toThrow('base indisponible');
    insertError = dbError;
    await expect(repo.create({ amount: 1 })).rejects.toThrow('base indisponible');
    await expect(repo.update('pas-un-id', { amount: 1 })).rejects.toThrow();
    updateError = dbError;
    await expect(repo.update(OID, { amount: 1 })).rejects.toThrow('base indisponible');
    await expect(repo.delete('pas-un-id')).rejects.toThrow();
    deleteError = dbError;
    await expect(repo.delete(OID)).rejects.toThrow('base indisponible');
    countErrors.push(dbError);
    await expect(repo.findWithPagination()).rejects.toThrow('base indisponible');
    countErrors.push(dbError);
    await expect(repo.findByPayer('payer-1')).rejects.toThrow('base indisponible');
    countErrors.push(dbError);
    await expect(repo.findByBeneficiary('ben-1')).rejects.toThrow('base indisponible');
    countErrors.push(dbError);
    await expect(repo.findByStatus(TransactionStatus.FAILED)).rejects.toThrow('base indisponible');
    findOneError = dbError;
    await expect(repo.findByPaymentIntentId('pi_1')).rejects.toThrow('base indisponible');
    await expect(repo.updateStatus('pas-un-id', TransactionStatus.FAILED)).rejects.toThrow();
    updateError = dbError;
    await expect(repo.updateStatus(OID, TransactionStatus.FAILED)).rejects.toThrow('base indisponible');
    await expect(repo.updateWithMetadata('pas-un-id', {})).rejects.toThrow();
    updateError = dbError;
    await expect(repo.updateWithMetadata(OID, { status: TransactionStatus.FAILED })).rejects.toThrow('base indisponible');
    countErrors.push(dbError);
    await expect(repo.findTransactionsWithFilters({})).rejects.toThrow('base indisponible');
    aggregateError = dbError;
    await expect(repo.calculateTotalByUser('user-1')).rejects.toThrow('base indisponible');
    expect(captureException).toHaveBeenCalled();
  });

  it('pagine, trie et délègue payeur, bénéficiaire et statut', async () => {
    countFallback = 100;
    arrayFallback = [txDoc()];
    const defaults = await repo.findWithPagination();
    expect(defaults.pagination).toMatchObject({ page: 1, limit: 50, offset: 0, hasNext: true, hasPrev: false });
    expect(lastSort).toEqual({ createdAt: -1 });
    expect(lastFindFilter).toEqual({});
    expect(defaults.data).toHaveLength(1);

    const window = await repo.findWithPagination(undefined, { limit: 10, offset: 20 } as never);
    expect(window.pagination.page).toBe(3);
    expect(window.pagination.hasNext).toBe(true);
    expect(window.pagination.hasPrev).toBe(true);
    expect(lastSkip).toBe(20);
    expect(lastLimit).toBe(10);
    expect(lastSort).toEqual({ createdAt: -1 });

    const asc = await repo.findWithPagination(
      { status: 'PENDING' },
      { limit: 10, page: 1, offset: 0, sort: { amount: 1 } },
    );
    expect(asc.pagination.hasPrev).toBe(false);
    expect(lastSort).toEqual({ amount: 1 });
    expect(lastCountFilter()).toEqual({ status: 'PENDING' });

    countFallback = 5;
    const small = await repo.findWithPagination(
      { status: 'FAILED' },
      { limit: 10, page: 1, offset: 0, sort: { createdAt: -1 } },
    );
    expect(small.pagination.hasNext).toBe(false);
    expect(small.pagination.hasPrev).toBe(false);
    expect(small.total).toBe(5);
    expect(lastSort).toEqual({ createdAt: -1 });

    countFallback = 30;
    const keptZero = await repo.findWithPagination({}, { limit: 0, page: 2, offset: 0 });
    expect(keptZero.pagination.limit).toBe(0);
    expect(keptZero.pagination.page).toBe(2);
    expect(keptZero.pagination.hasPrev).toBe(false);
    expect(lastLimit).toBe(0);

    countFallback = 4;
    await repo.findByPayer('payer-9', { limit: 2, page: 1 });
    expect(lastCountFilter()).toEqual({ payerId: 'payer-9' });
    expect(lastLimit).toBe(2);
    await repo.findByBeneficiary('ben-9');
    expect(lastCountFilter()).toEqual({ beneficiaryId: 'ben-9' });
    expect(lastLimit).toBe(50);
    await repo.findByStatus(TransactionStatus.COMPLETED);
    expect(lastCountFilter()).toEqual({ status: TransactionStatus.COMPLETED });
  });

  it('change le statut, retrouve l’intention de paiement et fusionne les métadonnées', async () => {
    updatePayload = txDoc();
    expect(await repo.updateStatus(OID, TransactionStatus.COMPLETED)).toBe(true);
    expect(updatedSet()['status']).toBe(TransactionStatus.COMPLETED);
    expect(updatedSet()['updatedAt']).toBeInstanceOf(Date);
    updatePayload = null;
    expect(await repo.updateStatus(OID, TransactionStatus.FAILED)).toBe(false);

    readDoc = null;
    expect(await repo.findByPaymentIntentId('pi_missing')).toBeNull();
    readDoc = txDoc();
    expect((await repo.findByPaymentIntentId('pi_1'))?.paymentIntentId).toBe('pi_1');

    updatePayload = txDoc();
    readDoc = txDoc({ metadata: { keep: 1 } });
    const merged = await repo.updateWithMetadata(OID, {
      status: TransactionStatus.COMPLETED,
      completedAt,
      failedAt,
      failureReason: 'refusé',
      metadata: { add: 2 },
    });
    expect(merged?.id).toBe(OID);
    expect(updatedSet()['metadata']).toEqual({ keep: 1, add: 2 });
    expect(updatedSet()['status']).toBe(TransactionStatus.COMPLETED);
    expect(updatedSet()['completedAt']).toEqual(completedAt);
    expect(updatedSet()['failedAt']).toEqual(failedAt);
    expect(updatedSet()['failureReason']).toBe('refusé');

    readDoc = null;
    await repo.updateWithMetadata(OID, { metadata: { add: 2 } });
    expect(updatedSet()['metadata']).toEqual({ add: 2 });
    expect(updatedSet()['status']).toBeUndefined();

    readDoc = sparseTx();
    await repo.updateWithMetadata(OID, { metadata: { add: 3 } });
    expect(updatedSet()['metadata']).toEqual({ add: 3 });

    await repo.updateWithMetadata(OID, {});
    expect(Object.keys(updatedSet())).toEqual(['updatedAt']);

    updatePayload = null;
    expect(await repo.updateWithMetadata(OID, { status: TransactionStatus.CANCELLED })).toBeNull();
  });

  it('construit les filtres de recherche et leur pagination', async () => {
    const from = new Date('2026-01-01T00:00:00.000Z');
    const to = new Date('2026-02-01T00:00:00.000Z');
    countFallback = 100;
    arrayFallback = [txDoc()];

    const both = await repo.findTransactionsWithFilters(
      {
        payerId: 'payer-9',
        beneficiaryId: 'ben-9',
        status: TransactionStatus.COMPLETED,
        paymentMethod: 'CARD' as never,
        paymentProvider: 'STRIPE',
        serviceType: 'HEALTH',
        serviceId: 'svc-9',
        currency: 'eur',
        dateFrom: from,
        dateTo: to,
        minAmount: 1,
        maxAmount: 9,
      },
      { limit: 10, page: 2, sort: { amount: 1, createdAt: -1 } },
    );
    expect(both.pagination).toMatchObject({ page: 2, limit: 10, offset: 10, hasNext: true, hasPrev: true });
    expect(lastCountFilter()).toEqual({
      payerId: 'payer-9',
      beneficiaryId: 'ben-9',
      status: TransactionStatus.COMPLETED,
      paymentMethod: 'CARD',
      paymentProvider: 'STRIPE',
      serviceType: 'HEALTH',
      serviceId: 'svc-9',
      currency: 'EUR',
      createdAt: { $gte: from, $lte: to },
      amount: { $gte: 1, $lte: 9 },
    });
    expect(lastSort).toEqual({ amount: 1, createdAt: -1 });
    expect(lastSkip).toBe(10);
    expect(lastLimit).toBe(10);

    const fromOnly = await repo.findTransactionsWithFilters(
      { dateFrom: from, minAmount: 0 },
      { limit: 5, offset: 4, page: 9 },
    );
    expect(lastCountFilter()).toEqual({
      createdAt: { $gte: from },
      amount: { $gte: 0 },
    });
    expect(fromOnly.pagination).toMatchObject({ page: 9, limit: 5, offset: 4, hasPrev: true });
    expect(lastSkip).toBe(4);
    expect(lastSort).toEqual({ createdAt: -1 });

    const toOnly = await repo.findTransactionsWithFilters(
      {
        dateTo: to,
        maxAmount: 4,
        paymentMethod: { toString: () => 'PAYPAL' } as never,
      },
      { page: 2 } as never,
    );
    expect(lastCountFilter()).toEqual({
      createdAt: { $lte: to },
      amount: { $lte: 4 },
      paymentMethod: 'PAYPAL',
    });
    expect(toOnly.pagination).toMatchObject({ page: 2, limit: 50, offset: 0, hasPrev: false });
    expect(lastSkip).toBe(0);
    expect(lastLimit).toBe(50);

    const empty = await repo.findTransactionsWithFilters({});
    expect(lastCountFilter()).toEqual({});
    expect(empty.pagination).toMatchObject({ page: 1, limit: 50, offset: 0 });
    expect(lastSort).toEqual({ createdAt: -1 });

    const zeroLimit = await repo.findTransactionsWithFilters({}, { limit: 0, page: 1, sort: { status: -1 } });
    expect(zeroLimit.pagination.limit).toBe(0);
    expect(zeroLimit.pagination.page).toBe(1);
    expect(lastSort).toEqual({ status: -1 });
    expect(lastLimit).toBe(0);
  });

  it('calcule le total par utilisateur', async () => {
    aggregates.push([{ total: 15 }]);
    expect(await repo.calculateTotalByUser('user-1')).toBe(15);
    expect(matchOfLastAggregate()).toEqual({
      $or: [{ payerId: 'user-1' }, { beneficiaryId: 'user-1' }],
    });

    aggregates.push([{ total: 8 }]);
    expect(await repo.calculateTotalByUser('user-1', {
      status: TransactionStatus.COMPLETED,
      currency: 'EUR',
    })).toBe(8);
    expect(matchOfLastAggregate()).toEqual({
      $or: [{ payerId: 'user-1' }, { beneficiaryId: 'user-1' }],
      status: TransactionStatus.COMPLETED,
      currency: 'EUR',
    });

    aggregates.push([{ total: 3 }]);
    expect(await repo.calculateTotalByUser('user-1', { status: TransactionStatus.FAILED })).toBe(3);
    expect(matchOfLastAggregate()).toEqual({
      $or: [{ payerId: 'user-1' }, { beneficiaryId: 'user-1' }],
      status: TransactionStatus.FAILED,
    });

    aggregates.push([{ total: 2 }]);
    expect(await repo.calculateTotalByUser('user-1', { currency: 'XOF' })).toBe(2);
    expect(matchOfLastAggregate()).toEqual({
      $or: [{ payerId: 'user-1' }, { beneficiaryId: 'user-1' }],
      currency: 'XOF',
    });

    aggregates.push([{ total: 0 }]);
    expect(await repo.calculateTotalByUser('user-1', {})).toBe(0);
    expect(matchOfLastAggregate()).toEqual({
      $or: [{ payerId: 'user-1' }, { beneficiaryId: 'user-1' }],
    });
    aggregates.push([]);
    expect(await repo.calculateTotalByUser('user-1')).toBe(0);
    aggregates.push([{}]);
    expect(await repo.calculateTotalByUser('user-1')).toBe(0);
    aggregates.push([{ total: null }]);
    expect(await repo.calculateTotalByUser('user-1')).toBe(0);
  });
});
