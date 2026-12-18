// @vitest-environment node
/**
 * Branches de MongoGDPRConsentRepository avec une collection mockée.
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

import { MongoGDPRConsentRepository } from '@/repositories/implementations/MongoGDPRConsentRepository';

const OID = '507f1f77bcf86cd799439011';
const dbError = new Error('base indisponible');
const fixed = new Date('2026-01-01T00:00:00.000Z');
const fixedUpdated = new Date('2026-01-02T00:00:00.000Z');
const withdrawnOn = new Date('2026-03-01T00:00:00.000Z');

let readDoc: Record<string, unknown> | null = null;
let updatePayload: unknown = null;
let lastSort: unknown = null;
let lastSkip: unknown = null;
let lastLimit: unknown = null;

function consentDoc(extra: Record<string, unknown> = {}) {
  return {
    _id: new ObjectId(OID),
    id: OID,
    userId: 'user-1',
    purpose: 'newsletter',
    granted: true,
    grantedAt: fixed,
    withdrawnAt: null,
    legalBasis: 'CONSENT',
    dataCategories: ['email'],
    retentionPeriod: 180,
    isActive: true,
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

describe('MongoGDPRConsentRepository — branches', () => {
  let repo: MongoGDPRConsentRepository;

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
    createIndex.mockResolvedValue('gdpr_user');
    repo = new MongoGDPRConsentRepository();
  });

  it('mappe les consentements complets, retirés et les champs absents', async () => {
    expect(await repo.findById(OID)).toBeNull();
    expect(await repo.findOne({ userId: 'absent' })).toBeNull();
    expect(await repo.findAll()).toEqual([]);
    expect(await repo.count()).toBe(0);
    expect(await repo.exists(OID)).toBe(false);

    toArray.mockResolvedValue([
      consentDoc(),
      consentDoc({ withdrawnAt: withdrawnOn, granted: false, isActive: false }),
      { _id: new ObjectId(OID) },
      { id: 'abc', createdAt: fixed, retentionPeriod: 10, granted: false },
      { purpose: 'seul' },
      { _id: new ObjectId(OID), retentionPeriod: 0, legalBasis: '', userId: '', purpose: '' },
    ]);
    const rows = await repo.findAll({ userId: 'user-1' });
    expect(rows).toHaveLength(6);

    expect(rows[0]?.id).toBe(OID);
    expect(rows[0]?.userId).toBe('user-1');
    expect(rows[0]?.purpose).toBe('newsletter');
    expect(rows[0]?.granted).toBe(true);
    expect(rows[0]?.grantedAt).toEqual(fixed);
    expect(rows[0]?.withdrawnAt).toBeUndefined();
    expect(rows[0]?.legalBasis).toBe('CONSENT');
    expect(rows[0]?.dataCategories).toEqual(['email']);
    expect(rows[0]?.retentionPeriod).toBe(180);
    expect(rows[0]?.isActive).toBe(true);
    expect(rows[0]?.createdAt).toEqual(fixed);
    expect(rows[0]?.updatedAt).toEqual(fixedUpdated);

    expect(rows[1]?.withdrawnAt).toEqual(withdrawnOn);
    expect(rows[1]?.granted).toBe(false);
    expect(rows[1]?.isActive).toBe(false);

    expect(rows[2]?.id).toBe(OID);
    expect(rows[2]?.userId).toBe('');
    expect(rows[2]?.purpose).toBe('');
    expect(rows[2]?.granted).toBe(true);
    expect(rows[2]?.isActive).toBe(true);
    expect(rows[2]?.legalBasis).toBe('CONSENT');
    expect(rows[2]?.dataCategories).toEqual([]);
    expect(rows[2]?.retentionPeriod).toBe(365);
    expect(rows[2]?.withdrawnAt).toBeUndefined();
    expect(rows[2]?.grantedAt).toBeInstanceOf(Date);
    expect(rows[2]?.updatedAt).toBe(rows[2]?.createdAt);

    expect(rows[3]?.id).toBe('abc');
    expect(rows[3]?.retentionPeriod).toBe(10);
    expect(rows[3]?.granted).toBe(false);
    expect(rows[3]?.updatedAt).toBe(rows[3]?.createdAt);
    expect(rows[3]?.createdAt).toEqual(fixed);

    expect(rows[4]?.id).toBe('');
    expect(rows[4]?.purpose).toBe('seul');
    expect(rows[4]?.updatedAt).toBe(rows[4]?.createdAt);

    expect(rows[5]?.retentionPeriod).toBe(365);
    expect(rows[5]?.legalBasis).toBe('CONSENT');
    expect(rows[5]?.userId).toBe('');

    readDoc = consentDoc();
    expect((await repo.findById(OID))?.purpose).toBe('newsletter');
    expect((await repo.findOne({ purpose: 'newsletter' }))?.id).toBe(OID);
    expect(await repo.count({ isActive: true })).toBe(0);
    countDocuments.mockResolvedValueOnce(2);
    expect(await repo.exists(OID)).toBe(true);
    expect(await repo.count()).toBe(0);
  });

  it('crée, met à jour, retire et supprime', async () => {
    const grantedAt = new Date('2026-04-01T00:00:00.000Z');
    const created = await repo.create({
      id: OID,
      userId: 'u',
      purpose: 'pub',
      granted: false,
      grantedAt,
      withdrawnAt: withdrawnOn,
      legalBasis: 'CONTRACT',
      dataCategories: ['nom'],
      retentionPeriod: 10,
      isActive: false,
    });
    expect(created.id).toBe(OID);
    expect(created._id).toBe(OID);
    expect(created.granted).toBe(false);
    expect(created.isActive).toBe(false);
    expect(created.withdrawnAt).toEqual(withdrawnOn);
    expect(created.legalBasis).toBe('CONTRACT');
    expect(created.retentionPeriod).toBe(10);
    expect(created.grantedAt).toEqual(grantedAt);
    expect(created.dataCategories).toEqual(['nom']);
    const inserted = insertOne.mock.calls.at(-1)?.[0] as { _id: ObjectId; id: string };
    expect(inserted._id.toString()).toBe(OID);
    expect(inserted.id).toBe(OID);

    const blank = await repo.create({});
    expect(blank.userId).toBe('');
    expect(blank.purpose).toBe('');
    expect(blank.granted).toBe(true);
    expect(blank.legalBasis).toBe('CONSENT');
    expect(blank.dataCategories).toEqual([]);
    expect(blank.retentionPeriod).toBe(365);
    expect(blank.isActive).toBe(true);
    expect(blank.withdrawnAt).toBeUndefined();
    expect(blank.grantedAt).toBeInstanceOf(Date);
    expect(blank.id).toMatch(/^[a-f0-9]{24}$/);
    const blankInserted = insertOne.mock.calls.at(-1)?.[0] as { _id: ObjectId; id: string; userId: string };
    expect(blankInserted._id).toBeInstanceOf(ObjectId);
    expect(blankInserted.id).toBe(blankInserted._id.toString());
    expect(blankInserted.userId).toBe('');
    expect(blank.id).toBe(blankInserted.id);

    const zero = await repo.create({ retentionPeriod: 0, legalBasis: '', userId: '', purpose: '' } as never);
    expect(zero.retentionPeriod).toBe(365);
    expect(zero.legalBasis).toBe('CONSENT');
    expect(zero.userId).toBe('');

    insertOne.mockRejectedValueOnce(dbError);
    await expect(repo.create({ userId: 'u' })).rejects.toThrow('base indisponible');
    expect(captureException).toHaveBeenCalled();

    updatePayload = consentDoc();
    const updated = await repo.update(OID, { id: 'nope', _id: 'nope', purpose: 'pub', granted: false } as never);
    expect(updated?.purpose).toBe('newsletter');
    expect(updated?.id).toBe(OID);
    expect(lastSet()['id']).toBeUndefined();
    expect(lastSet()['_id']).toBeUndefined();
    expect(lastSet()['purpose']).toBe('pub');
    expect(lastSet()['granted']).toBe(false);
    expect(lastSet()['updatedAt']).toBeInstanceOf(Date);

    updatePayload = null;
    expect(await repo.update(OID, { purpose: 'absent' })).toBeNull();

    updatePayload = consentDoc({ granted: false, isActive: false });
    const withdrawn = await repo.withdrawConsent(OID, 'user-1', 'plus besoin');
    expect(withdrawn?.id).toBe(OID);
    expect(lastSet()['isActive']).toBe(false);
    expect(lastSet()['granted']).toBe(false);
    expect(lastSet()['withdrawnAt']).toBeInstanceOf(Date);
    expect(lastSet()['withdrawalReason']).toBe('plus besoin');
    const withReason = findOneAndUpdate.mock.calls.at(-1) as unknown as [{ userId: string }];
    expect(withReason[0].userId).toBe('user-1');

    await repo.withdrawConsent(OID, 'user-1');
    expect(lastSet()['withdrawalReason']).toBeUndefined();
    expect(lastSet()['granted']).toBe(false);

    await repo.withdrawConsent(OID, 'user-1', '');
    expect(lastSet()['withdrawalReason']).toBeUndefined();

    updatePayload = null;
    expect(await repo.withdrawConsent(OID, 'user-1', 'x')).toBeNull();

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
    await expect(repo.searchConsents({ userId: 'u' })).rejects.toThrow('base indisponible');
    countDocuments.mockRejectedValueOnce(dbError);
    await expect(repo.findActiveByUserId('u')).rejects.toThrow('base indisponible');
    await expect(repo.withdrawConsent('pas-un-id', 'u', 'raison')).rejects.toThrow();
    findOneAndUpdate.mockRejectedValueOnce(dbError);
    await expect(repo.withdrawConsent(OID, 'u')).rejects.toThrow('base indisponible');
    expect(captureException).toHaveBeenCalled();
  });

  it('pagine, recherche et liste les consentements actifs', async () => {
    const from = new Date('2026-01-01T00:00:00.000Z');
    const to = new Date('2026-02-01T00:00:00.000Z');
    countDocuments.mockResolvedValue(100);
    toArray.mockResolvedValue([consentDoc()]);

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
    expect(lastSort).toEqual({ grantedAt: -1 });

    const window = await repo.findWithPagination({ userId: 'u' }, { limit: 10, offset: 20 } as never);
    expect(window.pagination.page).toBe(3);
    expect(window.pagination.hasNext).toBe(true);
    expect(window.pagination.hasPrev).toBe(true);
    expect(lastSkip).toBe(20);
    expect(lastLimit).toBe(10);
    expect(lastCountFilter()['userId']).toBe('u');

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

    countDocuments.mockResolvedValue(80);
    const searched = await repo.searchConsents(
      {
        userId: 'u',
        purpose: 'marketing',
        legalBasis: 'LEGITIMATE_INTERESTS',
        isActive: false,
        granted: false,
        dateFrom: from,
        dateTo: to,
        limit: 7,
        offset: 14,
      } as never,
      { limit: 99, page: 3, offset: 1, sort: { purpose: 1 } },
    );
    expect(searched.pagination.page).toBe(3);
    expect(searched.pagination.hasNext).toBe(true);
    expect(searched.pagination.hasPrev).toBe(true);
    expect(lastLimit).toBe(7);
    expect(lastSkip).toBe(14);
    expect(lastSort).toEqual({ purpose: 1 });
    const both = lastCountFilter();
    expect(both['userId']).toBe('u');
    expect(both['purpose']).toBe('marketing');
    expect(both['legalBasis']).toBe('LEGITIMATE_INTERESTS');
    expect(both['isActive']).toBe(false);
    expect(both['granted']).toBe(false);
    expect(both['grantedAt']).toEqual({ $gte: from, $lte: to });

    await repo.searchConsents({ dateFrom: from });
    expect(lastCountFilter()['grantedAt']).toEqual({ $gte: from });
    await repo.searchConsents({ dateTo: to });
    expect(lastCountFilter()['grantedAt']).toEqual({ $lte: to });
    await repo.searchConsents({});
    expect(lastCountFilter()).toEqual({});
    expect(lastLimit).toBe(50);
    expect(lastSort).toEqual({ grantedAt: -1 });

    await repo.searchConsents({ userId: '', purpose: '' } as never, { limit: 0, page: 0, offset: 0 } as never);
    expect(lastCountFilter()).toEqual({});
    expect(lastLimit).toBe(50);
    expect(lastSkip).toBe(0);

    await repo.searchConsents({ limit: 0, offset: 0 } as never, {
      limit: 9,
      offset: 4,
      page: 2,
      sort: { createdAt: 1 },
    });
    expect(lastLimit).toBe(9);
    expect(lastSkip).toBe(4);
    expect(lastSort).toEqual({ createdAt: 1 });

    await repo.findActiveByUserId('user-9');
    expect(lastCountFilter()).toEqual({ userId: 'user-9', isActive: true });
    expect(lastSort).toEqual({ grantedAt: -1 });
    expect(lastLimit).toBe(50);

    await repo.findActiveByUserId('user-9', { limit: 2, page: 3, offset: 4, sort: { purpose: 1 } });
    expect(lastLimit).toBe(2);
    expect(lastSkip).toBe(4);
    expect(lastSort).toEqual({ purpose: 1 });
    expect(lastCountFilter()).toEqual({ userId: 'user-9', isActive: true });

    countDocuments.mockRejectedValueOnce(dbError);
    await expect(repo.findWithPagination({ userId: 'u' })).rejects.toThrow('base indisponible');
    expect(captureException).toHaveBeenCalled();
  });
});
