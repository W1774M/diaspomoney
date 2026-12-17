// @vitest-environment node
/**
 * Branches de MongoDataSubjectRequestRepository : filtres, pagination,
 * et les deux côtés des || / ??.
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

import { MongoDataSubjectRequestRepository } from '@/repositories/implementations/MongoDataSubjectRequestRepository';

const OID = '507f1f77bcf86cd799439011';
const dbError = new Error('base indisponible');
const fixed = new Date('2026-01-15T00:00:00.000Z');
const later = new Date('2026-02-01T00:00:00.000Z');

let readDoc: Record<string, unknown> | null = null;
let updateResult: unknown = null;
let deletedCount = 0;
let lastSort: unknown = null;
let lastSkip: unknown = null;
let lastLimit: unknown = null;
let lastFindFilter: unknown = null;

function requestDoc(extra: Record<string, unknown> = {}) {
  return {
    _id: new ObjectId(OID),
    id: OID,
    userId: 'user-1',
    type: 'ERASURE',
    status: 'COMPLETED',
    requestedAt: fixed,
    completedAt: later,
    reason: 'motif',
    data: { exported: true },
    createdAt: fixed,
    updatedAt: later,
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

describe('MongoDataSubjectRequestRepository — branches', () => {
  let repo: MongoDataSubjectRequestRepository;

  beforeEach(() => {
    findOne.mockReset();
    find.mockReset();
    insertOne.mockReset();
    findOneAndUpdate.mockReset();
    deleteOne.mockReset();
    countDocuments.mockReset();
    toArray.mockReset();
    captureException.mockReset();
    readDoc = null;
    updateResult = null;
    deletedCount = 0;
    lastSort = null;
    lastSkip = null;
    lastLimit = null;
    lastFindFilter = null;
    findOne.mockImplementation(async () => readDoc);
    find.mockImplementation((filter: unknown) => {
      lastFindFilter = filter;
      return cursor();
    });
    toArray.mockResolvedValue([]);
    countDocuments.mockResolvedValue(0);
    insertOne.mockResolvedValue({ insertedId: new ObjectId(OID) });
    findOneAndUpdate.mockImplementation(async () => updateResult);
    deleteOne.mockImplementation(async () => ({ deletedCount }));
    repo = new MongoDataSubjectRequestRepository();
  });

  it('crée une demande complète, puis une demande sans champs', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(fixed);

    const full = await repo.create({
      id: OID,
      userId: 'user-1',
      type: 'PORTABILITY',
      status: 'IN_PROGRESS',
      requestedAt: later,
      completedAt: later,
      reason: 'export',
      data: { format: 'json' },
    });
    expect(full).toMatchObject({
      id: OID,
      userId: 'user-1',
      type: 'PORTABILITY',
      status: 'IN_PROGRESS',
      reason: 'export',
      data: { format: 'json' },
    });
    expect(full.completedAt).toEqual(later);
    expect(full.requestedAt).toEqual(later);
    const inserted = insertOne.mock.calls.at(-1)?.[0] as { _id: ObjectId; id: string };
    expect(inserted._id.toHexString()).toBe(OID);
    expect(inserted.id).toBe(OID);

    const empty = await repo.create({});
    expect(empty.userId).toBe('');
    expect(empty.type).toBe('ACCESS');
    expect(empty.status).toBe('PENDING');
    expect(empty.completedAt).toBeUndefined();
    expect(empty.reason).toBeUndefined();
    expect(empty.data).toBeNull();
    expect(empty.requestedAt).toEqual(fixed);
    expect(empty.id).toMatch(/^[a-f0-9]{24}$/);

    const blanks = await repo.create({
      userId: '',
      type: '' as 'ACCESS',
      status: '' as 'PENDING',
      reason: '',
      data: '',
    });
    expect(blanks.userId).toBe('');
    expect(blanks.type).toBe('ACCESS');
    expect(blanks.status).toBe('PENDING');
    expect(blanks.reason).toBeUndefined();
    expect(blanks.data).toBeNull();

    vi.useRealTimers();
  });

  it('mappe un document complet, un document réduit à l’identifiant, et un document vide', async () => {
    readDoc = requestDoc();
    const full = await repo.findById(OID);
    expect(full).toMatchObject({
      id: OID,
      userId: 'user-1',
      type: 'ERASURE',
      status: 'COMPLETED',
      reason: 'motif',
    });
    expect(full?.completedAt).toEqual(later);
    expect(full?.createdAt).toEqual(fixed);
    expect(full?.updatedAt).toEqual(later);

    readDoc = { _id: new ObjectId(OID) };
    const fromObjectId = await repo.findById(OID);
    expect(fromObjectId?.id).toBe(OID);
    expect(fromObjectId?.userId).toBe('');
    expect(fromObjectId?.type).toBe('ACCESS');
    expect(fromObjectId?.status).toBe('PENDING');
    expect(fromObjectId?.completedAt).toBeUndefined();
    expect(fromObjectId?.reason).toBeUndefined();

    readDoc = { id: 'libre' };
    expect((await repo.findById(OID))?.id).toBe('libre');

    readDoc = {};
    const bare = await repo.findById(OID);
    expect(bare?.id).toBe('');
    expect(bare?.requestedAt).toBeInstanceOf(Date);
    expect(bare?.updatedAt).toEqual(bare?.createdAt);

    readDoc = null;
    expect(await repo.findById(OID)).toBeNull();
    expect(await repo.findOne({ userId: 'absent' })).toBeNull();
    readDoc = requestDoc({ id: 'autre' });
    expect((await repo.findOne({ userId: 'user-1' }))?.id).toBe('autre');

    toArray.mockResolvedValueOnce([
      requestDoc(),
      { id: 'seul' },
      {},
    ]);
    const all = await repo.findAll({ status: 'COMPLETED' });
    expect(all.map((item) => item.id)).toEqual([OID, 'seul', '']);
    expect(lastFindFilter).toEqual({ status: 'COMPLETED' });
    expect(await repo.findAll()).toEqual([]);
  });

  it('compte, détecte la présence, met à jour et supprime', async () => {
    expect(await repo.count({ userId: 'user-1' })).toBe(0);
    expect(lastCountFilter()).toEqual({ userId: 'user-1' });
    countDocuments.mockResolvedValueOnce(2);
    expect(await repo.exists(OID)).toBe(true);
    countDocuments.mockResolvedValueOnce(0);
    expect(await repo.exists(OID)).toBe(false);

    updateResult = null;
    expect(await repo.update(OID, { status: 'REJECTED', id: OID, reason: 'non' })).toBeNull();
    expect(lastSet()).not.toHaveProperty('id');
    expect(lastSet()).not.toHaveProperty('_id');
    expect(lastSet()['status']).toBe('REJECTED');
    expect(lastSet()['updatedAt']).toBeInstanceOf(Date);

    updateResult = requestDoc({ status: 'REJECTED', reason: '' });
    const updated = await repo.update(OID, { status: 'REJECTED' });
    expect(updated?.status).toBe('REJECTED');
    expect(updated?.reason).toBeUndefined();

    deletedCount = 0;
    expect(await repo.delete(OID)).toBe(false);
    deletedCount = 1;
    expect(await repo.delete(OID)).toBe(true);
  });

  it('met à jour le statut avec ou sans date de fin et données', async () => {
    updateResult = requestDoc({ status: 'COMPLETED' });
    const done = await repo.updateStatus(OID, 'COMPLETED', later, { exported: true });
    expect(done?.status).toBe('COMPLETED');
    expect(lastSet()).toMatchObject({ status: 'COMPLETED', completedAt: later, data: { exported: true } });

    await repo.updateStatus(OID, 'IN_PROGRESS', later, null);
    expect(lastSet()['data']).toBeNull();
    expect(lastSet()['completedAt']).toEqual(later);

    await repo.updateStatus(OID, 'PENDING');
    expect(lastSet()).not.toHaveProperty('completedAt');
    expect(lastSet()).not.toHaveProperty('data');

    updateResult = null;
    expect(await repo.updateStatus(OID, 'REJECTED', later, { ok: false })).toBeNull();
  });

  it('pagine avec les valeurs par défaut, un offset, et un tri explicite', async () => {
    countDocuments.mockResolvedValue(100);
    toArray.mockResolvedValue([requestDoc()]);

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
    expect(defaults.data[0]?.id).toBe(OID);
    expect(lastSort).toEqual({ requestedAt: -1 });
    expect(lastSkip).toBe(0);
    expect(lastLimit).toBe(50);

    const window = await repo.findWithPagination(
      { userId: 'user-1' },
      { limit: 10, page: 0, offset: 30, sort: { status: 1 } },
    );
    expect(window.pagination).toMatchObject({ page: 4, limit: 10, offset: 30, hasNext: true, hasPrev: true });
    expect(lastSort).toEqual({ status: 1 });
    expect(lastCountFilter()).toEqual({ userId: 'user-1' });

    countDocuments.mockResolvedValue(5);
    const small = await repo.findWithPagination({}, { limit: 0, page: 0, offset: 0 });
    expect(small.pagination).toMatchObject({ page: 1, limit: 50, hasNext: false, hasPrev: false, total: 5 });
    expect(lastLimit).toBe(50);

    const forced = await repo.findWithPagination({}, { limit: 10, page: 4, offset: 0 });
    expect(forced.pagination.page).toBe(4);
    expect(forced.pagination.hasPrev).toBe(false);
  });

  it('cherche par utilisateur, type, statut et bornes de dates', async () => {
    countDocuments.mockResolvedValue(80);
    toArray.mockResolvedValue([requestDoc()]);

    const all = await repo.searchRequests(
      {
        userId: 'user-1',
        type: 'ACCESS',
        status: 'PENDING',
        dateFrom: fixed,
        dateTo: later,
      },
      { limit: 7, page: 2, offset: 7, sort: { createdAt: 1 } },
    );
    expect(all.pagination).toMatchObject({ page: 2, limit: 7, offset: 7, hasNext: true, hasPrev: true });
    expect(lastCountFilter()).toEqual({
      userId: 'user-1',
      type: 'ACCESS',
      status: 'PENDING',
      requestedAt: { $gte: fixed, $lte: later },
    });
    expect(lastSort).toEqual({ createdAt: 1 });

    await repo.searchRequests({ dateFrom: fixed });
    expect(lastCountFilter()['requestedAt']).toEqual({ $gte: fixed });
    await repo.searchRequests({ dateTo: later });
    expect(lastCountFilter()['requestedAt']).toEqual({ $lte: later });
    await repo.searchRequests({ userId: 'user-1' });
    expect(lastCountFilter()).toEqual({ userId: 'user-1' });
    await repo.searchRequests({ type: 'ERASURE' });
    expect(lastCountFilter()).toEqual({ type: 'ERASURE' });
    await repo.searchRequests({ status: 'REJECTED' });
    expect(lastCountFilter()).toEqual({ status: 'REJECTED' });
    await repo.searchRequests({});
    expect(lastCountFilter()).toEqual({});
    expect(lastLimit).toBe(50);
    expect(lastSort).toEqual({ requestedAt: -1 });

    await repo.searchRequests({}, { limit: 0, page: 0, offset: 0 });
    expect(lastLimit).toBe(50);
    expect(lastSkip).toBe(0);

    const byUser = await repo.findByUserId('user-9');
    expect(byUser.pagination.limit).toBe(50);
    expect(lastCountFilter()).toEqual({ userId: 'user-9' });
    expect(lastSort).toEqual({ requestedAt: -1 });

    await repo.findByUserId('user-9', { limit: 2, page: 3, offset: 4, sort: { status: 1 } });
    expect(lastLimit).toBe(2);
    expect(lastSkip).toBe(4);
    expect(lastSort).toEqual({ status: 1 });
    expect(lastCountFilter()).toEqual({ userId: 'user-9' });
  });

  it('propage les erreurs Mongo et un identifiant illisible', async () => {
    await expect(repo.findById('pas-un-id')).rejects.toThrow();
    await expect(repo.create({ id: 'pas-un-id' })).rejects.toThrow();
    findOne.mockRejectedValueOnce(dbError);
    await expect(repo.findById(OID)).rejects.toBe(dbError);
    toArray.mockRejectedValueOnce(dbError);
    await expect(repo.findAll()).rejects.toBe(dbError);
    findOne.mockRejectedValueOnce(dbError);
    await expect(repo.findOne({ userId: 'u' })).rejects.toBe(dbError);
    countDocuments.mockRejectedValueOnce(dbError);
    await expect(repo.count()).rejects.toBe(dbError);
    countDocuments.mockRejectedValueOnce(dbError);
    await expect(repo.exists(OID)).rejects.toBe(dbError);
    findOneAndUpdate.mockRejectedValueOnce(dbError);
    await expect(repo.update(OID, { status: 'PENDING' })).rejects.toBe(dbError);
    deleteOne.mockRejectedValueOnce(dbError);
    await expect(repo.delete(OID)).rejects.toBe(dbError);
    countDocuments.mockRejectedValueOnce(dbError);
    await expect(repo.findWithPagination()).rejects.toBe(dbError);
    countDocuments.mockRejectedValueOnce(dbError);
    await expect(repo.searchRequests({ userId: 'u' })).rejects.toBe(dbError);
    countDocuments.mockRejectedValueOnce(dbError);
    await expect(repo.findByUserId('u')).rejects.toBe(dbError);
    findOneAndUpdate.mockRejectedValueOnce(dbError);
    await expect(repo.updateStatus(OID, 'COMPLETED')).rejects.toBe(dbError);
    expect(captureException).toHaveBeenCalled();
  });
});
