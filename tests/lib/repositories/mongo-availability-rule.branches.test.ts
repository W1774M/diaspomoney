// @vitest-environment node
/**
 * Branches de MongoAvailabilityRuleRepository avec une collection mockée.
 * Le constructeur n'accepte pas de client : on remplace mongoClient.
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

import { MongoAvailabilityRuleRepository } from '@/repositories/implementations/MongoAvailabilityRuleRepository';

const OID = '507f1f77bcf86cd799439011';
const dbError = new Error('base indisponible');

let readDoc: Record<string, unknown> | null = null;
let looseDoc: Record<string, unknown> | null = null;
let updatePayload: unknown = null;
let lastSort: unknown = null;
let lastSkip: unknown = null;
let lastLimit: unknown = null;

function ruleDoc(extra: Record<string, unknown> = {}) {
  return {
    _id: new ObjectId(OID),
    userId: 'user-1',
    name: 'Semaine type',
    type: 'weekly',
    isActive: true,
    startDate: '2026-01-01',
    endDate: '2026-12-31',
    timeSlots: [{ dayOfWeek: 1, startTime: '09:00', endTime: '12:00', isActive: true }],
    timezone: 'Africa/Dakar',
    createdAt: new Date('2026-01-01T00:00:00.000Z'),
    updatedAt: new Date('2026-01-02T00:00:00.000Z'),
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

describe('MongoAvailabilityRuleRepository — branches', () => {
  let repo: MongoAvailabilityRuleRepository;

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
    looseDoc = null;
    updatePayload = null;
    lastSort = null;
    lastSkip = null;
    lastLimit = null;
    findOne.mockImplementation(async (filter?: Record<string, unknown>) => {
      if (!filter) return null;
      if ('_id' in filter) return readDoc;
      return looseDoc;
    });
    find.mockImplementation(() => cursor());
    toArray.mockResolvedValue([]);
    countDocuments.mockResolvedValue(0);
    insertOne.mockImplementation(async (doc: { _id?: ObjectId }) => ({
      insertedId: doc._id ?? new ObjectId(OID),
    }));
    findOneAndUpdate.mockImplementation(async () => updatePayload);
    deleteOne.mockResolvedValue({ deletedCount: 0 });
    createIndex.mockResolvedValue('availability_user');
    repo = new MongoAvailabilityRuleRepository();
  });

  it('mappe les jours, les replis et les documents absents', async () => {
    expect(await repo.findById('pas-un-id')).toBeNull();
    expect(captureException).not.toHaveBeenCalled();
    expect(await repo.findById(OID)).toBeNull();
    expect(await repo.findOne({ userId: 'absent' })).toBeNull();
    expect(await repo.findAll()).toEqual([]);
    expect(await repo.count()).toBe(0);
    expect(await repo.exists(OID)).toBe(false);

    const weirdUser = { toString: () => '' };
    const fixed = new Date('2026-02-01T00:00:00.000Z');
    const fixedUpdated = new Date('2026-02-02T00:00:00.000Z');
    toArray.mockResolvedValue([
      {
        userId: weirdUser,
        name: '',
        type: '',
        isActive: null,
        timezone: '',
        timeSlots: [
          { dayOfWeek: 0, startTime: '10:00', endTime: '11:00', isActive: false },
          { dayOfWeek: 1, startTime: '09:00', endTime: '10:00' },
          { dayOfWeek: 2, startTime: '09:00', endTime: '10:00', isActive: null },
          { dayOfWeek: 3, startTime: '09:00', endTime: '10:00', isActive: true },
          { dayOfWeek: 4, startTime: '09:00', endTime: '10:00', isActive: false },
          { dayOfWeek: 5, startTime: '09:00', endTime: '10:00', isActive: true },
          { dayOfWeek: 6, startTime: '09:00', endTime: '10:00', isActive: true },
          { dayOfWeek: 9, startTime: '01:00', endTime: '02:00', isActive: true },
        ],
      },
      { userId: new ObjectId(OID) },
      {
        _id: new ObjectId(OID),
        userId: 'abc',
        name: 'Nom',
        type: 'monthly',
        isActive: false,
        timezone: 'Europe/Paris',
        timeSlots: [],
        startDate: '2026-02-01',
        endDate: '2026-03-01',
        createdAt: fixed,
        updatedAt: fixedUpdated,
      },
    ]);
    countDocuments.mockResolvedValue(3);

    const rows = await repo.findAll({ isActive: true });
    expect(rows).toHaveLength(3);
    const sparse = rows[0];
    expect(sparse?.id).toBe('');
    expect(sparse?.userId).toBe(weirdUser);
    expect(sparse?.name).toBe('');
    expect(sparse?.type).toBe('weekly');
    expect(sparse?.isActive).toBe(true);
    expect(sparse?.timezone).toBe('UTC');
    expect(sparse?.createdAt).toBeInstanceOf(Date);
    expect(sparse?.updatedAt).toBeInstanceOf(Date);
    expect(sparse?.startDate).toBeUndefined();
    expect(sparse?.sunday).toHaveLength(1);
    expect(sparse?.sunday[0]?.isActive).toBe(false);
    expect(sparse?.monday).toHaveLength(1);
    expect(sparse?.tuesday).toHaveLength(1);
    expect(sparse?.wednesday).toHaveLength(1);
    expect(sparse?.thursday).toHaveLength(1);
    expect(sparse?.friday).toHaveLength(1);
    expect(sparse?.saturday).toHaveLength(1);
    expect(sparse?.timeSlots).toHaveLength(8);
    expect(sparse?.timeSlots[1]?.id).toBe('-1-09:00');
    expect(sparse?.timeSlots[1]?.isActive).toBe(true);
    expect(sparse?.timeSlots[1]?.start).toBe('09:00');
    expect(sparse?.timeSlots[2]?.isActive).toBe(true);
    expect(sparse?.timeSlots[0]?.isActive).toBe(false);

    expect(rows[1]?.userId).toBe(OID);
    expect(rows[1]?.timeSlots).toEqual([]);
    expect(rows[1]?.monday).toEqual([]);
    expect(rows[1]?.isActive).toBe(true);
    expect(rows[1]?.timezone).toBe('UTC');

    expect(rows[2]?.id).toBe(OID);
    expect(rows[2]?.userId).toBe('abc');
    expect(rows[2]?.name).toBe('Nom');
    expect(rows[2]?.type).toBe('monthly');
    expect(rows[2]?.isActive).toBe(false);
    expect(rows[2]?.timezone).toBe('Europe/Paris');
    expect(rows[2]?.startDate).toBe('2026-02-01');
    expect(rows[2]?.endDate).toBe('2026-03-01');
    expect(rows[2]?.createdAt).toEqual(fixed);
    expect(rows[2]?.updatedAt).toEqual(fixedUpdated);
    expect(rows[2]?.timeSlots).toEqual([]);

    readDoc = ruleDoc();
    const found = await repo.findById(OID);
    expect(found?.id).toBe(OID);
    expect(found?.name).toBe('Semaine type');
    expect(found?.timezone).toBe('Africa/Dakar');
    expect(found?.monday).toHaveLength(1);

    looseDoc = ruleDoc({ userId: new ObjectId(OID), timeSlots: undefined });
    const plain = await repo.findOne({ userId: 'user-1' });
    expect(plain?.userId).toBe(OID);
    expect(plain?.timeSlots).toEqual([]);

    expect(await repo.count({ userId: 'user-1' })).toBe(3);
    expect(lastCountFilter()['userId']).toBe('user-1');
    countDocuments.mockResolvedValueOnce(2);
    expect(await repo.exists(OID)).toBe(true);
  });

  it('crée avec ou sans créneaux, met à jour et supprime', async () => {
    readDoc = ruleDoc();
    const minimal = await repo.create({});
    expect(minimal.id).toBe(OID);
    const blank = insertOne.mock.calls.at(-1)?.[0] as Record<string, unknown>;
    expect(blank['userId']).toBe('');
    expect(blank['name']).toBe('');
    expect(blank['type']).toBe('weekly');
    expect(blank['isActive']).toBe(true);
    expect(blank['timezone']).toBe('UTC');
    expect(blank['timeSlots']).toEqual([]);
    expect(blank['startDate']).toBeUndefined();
    expect(blank['endDate']).toBeUndefined();
    expect(blank['createdAt']).toBe(blank['updatedAt']);

    await repo.create({
      userId: 'u',
      name: 'N',
      type: 'monthly',
      isActive: false,
      startDate: '2026-01-01',
      endDate: '2026-02-01',
      timezone: 'Africa/Dakar',
      timeSlots: [
        { dayOfWeek: 1, startTime: '08:00', endTime: '09:00', isActive: false },
        { dayOfWeek: 2, start: '10:00', end: '11:00' },
        { dayOfWeek: 3, startTime: '', endTime: '', start: '12:00', end: '13:00', isActive: null },
      ],
    } as never);
    const full = insertOne.mock.calls.at(-1)?.[0] as Record<string, unknown>;
    expect(full['userId']).toBe('u');
    expect(full['name']).toBe('N');
    expect(full['type']).toBe('monthly');
    expect(full['isActive']).toBe(false);
    expect(full['timezone']).toBe('Africa/Dakar');
    expect(full['startDate']).toBe('2026-01-01');
    const slots = full['timeSlots'] as Array<Record<string, unknown>>;
    expect(slots[0]?.['startTime']).toBe('08:00');
    expect(slots[0]?.['isActive']).toBe(false);
    expect(slots[1]?.['startTime']).toBe('10:00');
    expect(slots[1]?.['endTime']).toBe('11:00');
    expect(slots[1]?.['isActive']).toBe(true);
    expect(slots[2]?.['startTime']).toBe('12:00');
    expect(slots[2]?.['endTime']).toBe('13:00');
    expect(slots[2]?.['isActive']).toBe(true);

    readDoc = null;
    await expect(repo.create({ name: 'casse' })).rejects.toThrow();
    expect(captureException).toHaveBeenCalled();

    updatePayload = ruleDoc();
    expect((await repo.update(OID, {}))?.name).toBe('Semaine type');
    expect(Object.keys(lastSet())).toEqual(['updatedAt']);

    await repo.update(OID, {
      name: 'N',
      type: 'custom',
      isActive: false,
      startDate: '2026-04-01',
      endDate: '2026-05-01',
      timezone: 'UTC',
      timeSlots: [
        { dayOfWeek: 1, startTime: '08:00', endTime: '09:00', isActive: false },
        { dayOfWeek: 2, start: '10:00', end: '11:00' },
        { dayOfWeek: 3, startTime: '', endTime: '', start: '12:00', end: '13:00', isActive: null },
      ],
    } as never);
    const set = lastSet();
    expect(set['name']).toBe('N');
    expect(set['type']).toBe('custom');
    expect(set['isActive']).toBe(false);
    expect(set['startDate']).toBe('2026-04-01');
    expect(set['endDate']).toBe('2026-05-01');
    expect(set['timezone']).toBe('UTC');
    const updatedSlots = set['timeSlots'] as Array<Record<string, unknown>>;
    expect(updatedSlots[1]?.['startTime']).toBe('10:00');
    expect(updatedSlots[1]?.['isActive']).toBe(true);
    expect(updatedSlots[2]?.['endTime']).toBe('13:00');

    updatePayload = null;
    expect(await repo.update(OID, { name: 'absent' })).toBeNull();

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
    expect(await repo.findById('pas-un-id')).toBeNull();
    expect(captureException).not.toHaveBeenCalled();

    findOne.mockRejectedValueOnce(dbError);
    await expect(repo.findById(OID)).rejects.toThrow('base indisponible');
    findOne.mockRejectedValueOnce(dbError);
    await expect(repo.findOne({ userId: 'u' })).rejects.toThrow('base indisponible');
    toArray.mockRejectedValueOnce(dbError);
    await expect(repo.findAll()).rejects.toThrow('base indisponible');
    countDocuments.mockRejectedValueOnce(dbError);
    await expect(repo.count()).rejects.toThrow('base indisponible');
    countDocuments.mockRejectedValueOnce(dbError);
    await expect(repo.exists(OID)).rejects.toThrow('base indisponible');
    await expect(repo.exists('pas-un-id')).rejects.toThrow();
    insertOne.mockRejectedValueOnce(dbError);
    await expect(repo.create({ name: 'x' })).rejects.toThrow('base indisponible');
    await expect(repo.update('pas-un-id', { name: 'x' })).rejects.toThrow();
    findOneAndUpdate.mockRejectedValueOnce(dbError);
    await expect(repo.update(OID, { name: 'x' })).rejects.toThrow('base indisponible');
    await expect(repo.delete('pas-un-id')).rejects.toThrow();
    deleteOne.mockRejectedValueOnce(dbError);
    await expect(repo.delete(OID)).rejects.toThrow('base indisponible');
    countDocuments.mockRejectedValueOnce(dbError);
    await expect(repo.findWithPagination()).rejects.toThrow('base indisponible');
    expect(captureException).toHaveBeenCalled();
  });

  it('pagine et applique les filtres présents ou absents', async () => {
    countDocuments.mockResolvedValue(100);
    toArray.mockResolvedValue([ruleDoc()]);
    const defaults = await repo.findWithPagination();
    expect(defaults.pagination).toMatchObject({
      page: 1,
      limit: 50,
      hasNext: true,
      hasPrev: false,
      pages: 2,
      offset: 0,
      total: 100,
    });
    expect(defaults.data[0]?.id).toBe(OID);
    expect(lastSort).toEqual({ createdAt: -1 });
    expect(lastCountFilter()).toEqual({});

    const window = await repo.findWithPagination({ isActive: true }, { limit: 10, offset: 20 } as never);
    expect(window.pagination.page).toBe(3);
    expect(window.pagination.hasNext).toBe(true);
    expect(window.pagination.hasPrev).toBe(true);
    expect(lastSkip).toBe(20);
    expect(lastLimit).toBe(10);
    expect(lastCountFilter()).toEqual({ isActive: true });

    countDocuments.mockResolvedValue(5);
    const small = await repo.findWithPagination(undefined, { limit: 10, offset: 0, page: 1 });
    expect(small.pagination.hasNext).toBe(false);
    expect(small.pagination.hasPrev).toBe(false);
    expect(small.total).toBe(5);

    await repo.findWithPagination(undefined, { limit: 0, offset: 0 } as never);
    expect(lastLimit).toBe(50);
    expect(lastSkip).toBe(0);

    await repo.findByUserId('user-9', { limit: 2 } as never);
    expect(lastCountFilter()).toEqual({ userId: 'user-9' });
    expect(lastLimit).toBe(2);

    await repo.findActiveByUserId('user-9');
    expect(lastCountFilter()).toEqual({ userId: 'user-9', isActive: true });
    expect(lastLimit).toBe(50);

    await repo.findRulesWithFilters(
      { userId: 'u', type: 'custom', isActive: false },
      { limit: 4, offset: 8 } as never,
    );
    expect(lastCountFilter()).toEqual({ userId: 'u', type: 'custom', isActive: false });
    expect(lastSkip).toBe(8);
    expect(lastLimit).toBe(4);

    await repo.findRulesWithFilters({});
    expect(lastCountFilter()).toEqual({});

    await repo.findRulesWithFilters({ userId: '', isActive: true });
    expect(lastCountFilter()).toEqual({ isActive: true });

    await repo.countByUserId('user-9');
    expect(lastCountFilter()).toEqual({ userId: 'user-9' });

    countDocuments.mockRejectedValueOnce(dbError);
    await expect(repo.findWithPagination({ userId: 'u' })).rejects.toThrow('base indisponible');
    expect(captureException).toHaveBeenCalled();
  });
});
