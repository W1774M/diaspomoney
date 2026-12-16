// @vitest-environment node
/**
 * Branches de MongoDataProcessingRecordRepository avec une collection mockée.
 */
import { ObjectId } from 'mongodb';
import { beforeEach, describe, expect, it, vi } from 'vitest';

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

import { MongoDataProcessingRecordRepository } from '@/repositories/implementations/MongoDataProcessingRecordRepository';

const OID = '507f1f77bcf86cd799439011';
const dbError = new Error('base indisponible');
const fixed = new Date('2026-01-01T00:00:00.000Z');
const fixedUpdated = new Date('2026-01-02T00:00:00.000Z');
const processedOn = new Date('2026-02-01T00:00:00.000Z');

let readDoc: Record<string, unknown> | null = null;
let updatePayload: unknown = null;
let lastSort: unknown = null;
let lastSkip: unknown = null;
let lastLimit: unknown = null;

function recordDoc(extra: Record<string, unknown> = {}) {
  return {
    _id: new ObjectId(OID),
    id: OID,
    userId: 'user-1',
    purpose: 'facturation',
    dataCategories: ['email'],
    legalBasis: 'CONTRACT',
    processedAt: processedOn,
    processor: 'stripe',
    retentionPeriod: 30,
    isAnonymized: false,
    createdAt: fixed,
    updatedAt: fixedUpdated,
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

function lastSet(): Record<string, unknown> {
  const call = findOneAndUpdate.mock.calls.at(-1) as unknown as [unknown, { $set: Record<string, unknown> }];
  return call[1].$set;
}

describe('MongoDataProcessingRecordRepository — branches', () => {
  let repo: MongoDataProcessingRecordRepository;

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
    updatePayload = null;
    lastSort = null;
    lastSkip = null;
    lastLimit = null;
    findOne.mockImplementation(async () => readDoc);
    find.mockImplementation(() => cursor());
    toArray.mockResolvedValue([]);
    countDocuments.mockResolvedValue(0);
    insertOne.mockResolvedValue({ insertedId: new ObjectId(OID) });
    findOneAndUpdate.mockImplementation(async () => updatePayload);
    deleteOne.mockResolvedValue({ deletedCount: 0 });
    createIndex.mockResolvedValue('dpr_user');
    repo = new MongoDataProcessingRecordRepository();
  });

  it('mappe les enregistrements et les replis de champs', async () => {
    expect(await repo.findById(OID)).toBeNull();
    expect(await repo.findOne({ userId: 'absent' })).toBeNull();
    expect(await repo.findAll()).toEqual([]);
    expect(await repo.count()).toBe(0);
    expect(await repo.exists(OID)).toBe(false);

    toArray.mockResolvedValue([
      recordDoc(),
      recordDoc({
        isAnonymized: true,
        processor: '',
        retentionPeriod: 0,
        legalBasis: '',
        processedAt: undefined,
        userId: '',
        purpose: '',
        dataCategories: undefined,
      }),
      { _id: new ObjectId(OID) },
      { id: 'abc', createdAt: fixed, isAnonymized: null, processor: 'autre', retentionPeriod: 12 },
      { purpose: 'seul' },
    ]);
    const rows = await repo.findAll({ userId: 'user-1' });
    expect(rows).toHaveLength(5);

    expect(rows[0]?.id).toBe(OID);
    expect(rows[0]?.userId).toBe('user-1');
    expect(rows[0]?.purpose).toBe('facturation');
    expect(rows[0]?.dataCategories).toEqual(['email']);
    expect(rows[0]?.legalBasis).toBe('CONTRACT');
    expect(rows[0]?.processedAt).toEqual(processedOn);
    expect(rows[0]?.processor).toBe('stripe');
    expect(rows[0]?.retentionPeriod).toBe(30);
    expect(rows[0]?.isAnonymized).toBe(false);
    expect(rows[0]?.createdAt).toEqual(fixed);
    expect(rows[0]?.updatedAt).toEqual(fixedUpdated);

    expect(rows[1]?.isAnonymized).toBe(true);
    expect(rows[1]?.processor).toBe('diaspomoney-system');
    expect(rows[1]?.retentionPeriod).toBe(365);
    expect(rows[1]?.legalBasis).toBe('');
    expect(rows[1]?.processedAt).toBeInstanceOf(Date);
    expect(rows[1]?.userId).toBe('');
    expect(rows[1]?.purpose).toBe('');
    expect(rows[1]?.dataCategories).toEqual([]);

    expect(rows[2]?.id).toBe(OID);
    expect(rows[2]?.processor).toBe('diaspomoney-system');
    expect(rows[2]?.retentionPeriod).toBe(365);
    expect(rows[2]?.isAnonymized).toBe(false);
    expect(rows[2]?.legalBasis).toBe('');
    expect(rows[2]?.dataCategories).toEqual([]);
    expect(rows[2]?.updatedAt).toBe(rows[2]?.createdAt);
    expect(rows[2]?.processedAt).toBeInstanceOf(Date);

    expect(rows[3]?.id).toBe('abc');
    expect(rows[3]?.isAnonymized).toBe(false);
    expect(rows[3]?.processor).toBe('autre');
    expect(rows[3]?.retentionPeriod).toBe(12);
    expect(rows[3]?.updatedAt).toBe(rows[3]?.createdAt);
    expect(rows[3]?.createdAt).toEqual(fixed);

    expect(rows[4]?.id).toBe('');
    expect(rows[4]?.purpose).toBe('seul');
    expect(rows[4]?.updatedAt).toBe(rows[4]?.createdAt);

    readDoc = recordDoc();
    expect((await repo.findById(OID))?.processor).toBe('stripe');
    expect((await repo.findOne({ purpose: 'facturation' }))?.id).toBe(OID);
    countDocuments.mockResolvedValueOnce(4);
    expect(await repo.count({ processor: 'stripe' })).toBe(4);
    expect(lastCountFilter()['processor']).toBe('stripe');
    countDocuments.mockResolvedValueOnce(1);
    expect(await repo.exists(OID)).toBe(true);
  });

  it('crée, met à jour et supprime', async () => {
    const created = await repo.create({
      id: OID,
      userId: 'u',
      purpose: 'stats',
      dataCategories: ['tel'],
      legalBasis: 'CONTRACT',
      processedAt: processedOn,
      processor: 'stripe',
      retentionPeriod: 30,
      isAnonymized: true,
    });
    expect(created.id).toBe(OID);
    expect(created.processor).toBe('stripe');
    expect(created.retentionPeriod).toBe(30);
    expect(created.isAnonymized).toBe(true);
    expect(created.processedAt).toEqual(processedOn);
    expect(created.dataCategories).toEqual(['tel']);
    const inserted = insertOne.mock.calls.at(-1)?.[0] as { _id: ObjectId; id: string };
    expect(inserted._id.toString()).toBe(OID);
    expect(inserted.id).toBe(OID);

    const blank = await repo.create({});
    expect(blank.userId).toBe('');
    expect(blank.purpose).toBe('');
    expect(blank.dataCategories).toEqual([]);
    expect(blank.legalBasis).toBe('');
    expect(blank.processor).toBe('diaspomoney-system');
    expect(blank.retentionPeriod).toBe(365);
    expect(blank.isAnonymized).toBe(false);
    expect(blank.processedAt).toBeInstanceOf(Date);
    expect(blank.id).toMatch(/^[a-f0-9]{24}$/);
    const blankInserted = insertOne.mock.calls.at(-1)?.[0] as {
      _id: ObjectId;
      id: string;
      processor: string;
      isAnonymized: boolean;
    };
    expect(blankInserted.id).toBe(blankInserted._id.toString());
    expect(blankInserted.processor).toBe('diaspomoney-system');
    expect(blankInserted.isAnonymized).toBe(false);
    expect(blank.createdAt).toBeInstanceOf(Date);
    expect(blank.updatedAt).toBeInstanceOf(Date);

    const zero = await repo.create({
      retentionPeriod: 0,
      processor: '',
      legalBasis: '',
      isAnonymized: false,
      userId: '',
      purpose: '',
    });
    expect(zero.retentionPeriod).toBe(365);
    expect(zero.processor).toBe('diaspomoney-system');
    expect(zero.legalBasis).toBe('');
    expect(zero.isAnonymized).toBe(false);

    insertOne.mockRejectedValueOnce(dbError);
    await expect(repo.create({ userId: 'u' })).rejects.toThrow('base indisponible');
    expect(captureException).toHaveBeenCalled();

    updatePayload = recordDoc();
    const updated = await repo.update(OID, { id: 'nope', _id: 'nope', purpose: 'pub', isAnonymized: true } as never);
    expect(updated?.purpose).toBe('facturation');
    expect(updated?.id).toBe(OID);
    expect(lastSet()['id']).toBeUndefined();
    expect(lastSet()['_id']).toBeUndefined();
    expect(lastSet()['purpose']).toBe('pub');
    expect(lastSet()['isAnonymized']).toBe(true);
    expect(lastSet()['updatedAt']).toBeInstanceOf(Date);

    updatePayload = null;
    expect(await repo.update(OID, { purpose: 'absent' })).toBeNull();

    deleteOne.mockResolvedValueOnce({ deletedCount: 1 });
    expect(await repo.delete(OID)).toBe(true);
    deleteOne.mockResolvedValueOnce({ deletedCount: 0 });
    expect(await repo.delete(OID)).toBe(false);
    deleteOne.mockResolvedValueOnce({});
    expect(await repo.delete(OID)).toBe(false);
    deleteOne.mockResolvedValueOnce({ deletedCount: -1 });
    expect(await repo.delete(OID)).toBe(false);
  });

  it('propage les erreurs Mongo', async () => {
    findOne.mockRejectedValueOnce(dbError);
    await expect(repo.findById(OID)).rejects.toThrow('base indisponible');
    await expect(repo.findById('pas-un-id')).rejects.toThrow();
    toArray.mockRejectedValueOnce(dbError);
    await expect(repo.findAll()).rejects.toThrow('base indisponible');
    findOne.mockRejectedValueOnce(dbError);
    await expect(repo.findOne({ userId: 'u' })).rejects.toThrow('base indisponible');
    countDocuments.mockRejectedValueOnce(dbError);
    await expect(repo.count()).rejects.toThrow('base indisponible');
    countDocuments.mockRejectedValueOnce(dbError);
    await expect(repo.exists(OID)).rejects.toThrow('base indisponible');
    await expect(repo.exists('pas-un-id')).rejects.toThrow();
    await expect(repo.update('pas-un-id', { purpose: 'x' })).rejects.toThrow();
    findOneAndUpdate.mockRejectedValueOnce(dbError);
    await expect(repo.update(OID, { purpose: 'x' })).rejects.toThrow('base indisponible');
    await expect(repo.delete('pas-un-id')).rejects.toThrow();
    deleteOne.mockRejectedValueOnce(dbError);
    await expect(repo.delete(OID)).rejects.toThrow('base indisponible');
    countDocuments.mockRejectedValueOnce(dbError);
    await expect(repo.findWithPagination()).rejects.toThrow('base indisponible');
    countDocuments.mockRejectedValueOnce(dbError);
    await expect(repo.searchRecords({ userId: 'u' })).rejects.toThrow('base indisponible');
    countDocuments.mockRejectedValueOnce(dbError);
    await expect(repo.findByUserId('u')).rejects.toThrow('base indisponible');
    expect(captureException).toHaveBeenCalled();
  });

  it('pagine, recherche et filtre par utilisateur', async () => {
    const from = new Date('2026-01-01T00:00:00.000Z');
    const to = new Date('2026-02-01T00:00:00.000Z');
    countDocuments.mockResolvedValue(100);
    toArray.mockResolvedValue([recordDoc()]);

    const defaults = await repo.findWithPagination();
    expect(defaults.pagination).toMatchObject({
      page: 1,
      limit: 50,
      pages: 2,
      offset: 0,
      total: 100,
      hasNext: true,
      hasPrev: false,
    });
    expect(defaults.data[0]?.processor).toBe('stripe');
    expect(lastSort).toEqual({ processedAt: -1 });

    const window = await repo.findWithPagination({ userId: 'u' }, { limit: 10, offset: 20 } as never);
    expect(window.pagination.page).toBe(3);
    expect(window.pagination.hasNext).toBe(true);
    expect(window.pagination.hasPrev).toBe(true);
    expect(lastSkip).toBe(20);
    expect(lastLimit).toBe(10);

    countDocuments.mockResolvedValue(5);
    const small = await repo.findWithPagination({}, { limit: 10, offset: 0, page: 1 });
    expect(small.pagination.hasNext).toBe(false);
    expect(small.pagination.hasPrev).toBe(false);
    expect(small.total).toBe(5);

    const forced = await repo.findWithPagination({}, { limit: 10, page: 4, offset: 0 });
    expect(forced.pagination.page).toBe(4);
    expect(lastSkip).toBe(0);

    await repo.findWithPagination({}, { limit: 0, page: 0 } as never);
    expect(lastLimit).toBe(50);

    await repo.findWithPagination({}, { limit: 50, page: 1, sort: { purpose: 1 } });
    expect(lastSort).toEqual({ purpose: 1 });

    countDocuments.mockResolvedValue(40);
    const searched = await repo.searchRecords(
      {
        userId: 'u',
        purpose: 'stats',
        legalBasis: 'CONTRACT',
        processor: 'stripe',
        isAnonymized: false,
        dateFrom: from,
        dateTo: to,
      },
      { limit: 8, page: 2, offset: 8, sort: { purpose: 1 } },
    );
    expect(searched.pagination.page).toBe(2);
    expect(searched.pagination.hasPrev).toBe(true);
    expect(searched.pagination.hasNext).toBe(true);
    expect(lastLimit).toBe(8);
    expect(lastSkip).toBe(8);
    expect(lastSort).toEqual({ purpose: 1 });
    const both = lastCountFilter();
    expect(both['userId']).toBe('u');
    expect(both['purpose']).toBe('stats');
    expect(both['legalBasis']).toBe('CONTRACT');
    expect(both['processor']).toBe('stripe');
    expect(both['isAnonymized']).toBe(false);
    expect(both['processedAt']).toEqual({ $gte: from, $lte: to });

    await repo.searchRecords({ dateFrom: from });
    expect(lastCountFilter()['processedAt']).toEqual({ $gte: from });
    await repo.searchRecords({ dateTo: to });
    expect(lastCountFilter()['processedAt']).toEqual({ $lte: to });
    await repo.searchRecords({});
    expect(lastCountFilter()).toEqual({});
    expect(lastLimit).toBe(50);
    expect(lastSort).toEqual({ processedAt: -1 });

    await repo.searchRecords({ processor: '', userId: '' });
    expect(lastCountFilter()).toEqual({});

    await repo.searchRecords({ isAnonymized: false, userId: '' });
    expect(lastCountFilter()).toEqual({ isAnonymized: false });

    const computed = await repo.searchRecords({}, { limit: 10, page: 0, offset: 30 } as never);
    expect(computed.pagination.page).toBe(4);
    expect(lastLimit).toBe(10);
    expect(lastSkip).toBe(30);

    await repo.searchRecords({}, { limit: 10, page: 2 });
    expect(lastSkip).toBe(0);
    expect(lastSort).toEqual({ processedAt: -1 });

    await repo.searchRecords({}, { limit: 0, page: 1 } as never);
    expect(lastLimit).toBe(50);

    await repo.searchRecords({ processor: '' }, { limit: 5, page: 1, offset: 0, sort: { createdAt: 1 } });
    expect(lastSkip).toBe(0);
    expect(lastSort).toEqual({ createdAt: 1 });

    await repo.findByUserId('user-9');
    expect(lastCountFilter()).toEqual({ userId: 'user-9' });
    expect(lastSort).toEqual({ processedAt: -1 });
    expect(lastLimit).toBe(50);

    await repo.findByUserId('user-9', { limit: 5, page: 2 });
    expect(lastLimit).toBe(5);
    expect(lastSkip).toBe(0);
    expect(lastCountFilter()).toEqual({ userId: 'user-9' });

    await repo.findByUserId('user-9', { limit: 4, page: 1, offset: 8, sort: { createdAt: 1 } });
    expect(lastSkip).toBe(8);
    expect(lastLimit).toBe(4);
    expect(lastSort).toEqual({ createdAt: 1 });

    await repo.findByUserId('user-9', { limit: 0, page: 0 } as never);
    expect(lastLimit).toBe(50);

    countDocuments.mockRejectedValueOnce(dbError);
    await expect(repo.searchRecords({ purpose: 'x' })).rejects.toThrow('base indisponible');
    expect(captureException).toHaveBeenCalled();
  });
});
