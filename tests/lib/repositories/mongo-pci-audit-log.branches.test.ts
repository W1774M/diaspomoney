// @vitest-environment node
/**
 * Branches de MongoPCIAuditLogRepository avec une collection mockée.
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
  deleteMany,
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
  deleteMany: vi.fn(),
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
        deleteMany,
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
vi.mock('@/lib/decorators/performance.decorator', () => ({
  Performance: () => (_target: unknown, _key: string, descriptor: PropertyDescriptor) => descriptor,
}));
vi.mock('@/lib/decorators/cache.decorator', () => ({
  Cacheable: () => (_target: unknown, _key: string, descriptor: PropertyDescriptor) => descriptor,
  InvalidateCache: () => (_target: unknown, _key: string, descriptor: PropertyDescriptor) => descriptor,
}));

import { MongoPCIAuditLogRepository } from '@/repositories/implementations/MongoPCIAuditLogRepository';

const OID = '507f1f77bcf86cd799439011';
const dbError = new Error('base indisponible');
const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const createdAt = new Date('2026-01-01T00:00:00.000Z');
const updatedAt = new Date('2026-01-02T00:00:00.000Z');
const stamped = new Date('2026-01-05T00:00:00.000Z');

let readDoc: Record<string, unknown> | null = null;
let updatePayload: unknown = null;
let deleteResult: { deletedCount?: number } = { deletedCount: 0 };
let deleteManyResult: { deletedCount?: number } = { deletedCount: 0 };
let findOneError: Error | null = null;
let insertError: Error | null = null;
let updateError: Error | null = null;
let deleteError: Error | null = null;
let deleteManyError: Error | null = null;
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

function pciDoc(extra: Record<string, unknown> = {}) {
  return {
    id: 'pci-full',
    _id: new ObjectId(OID),
    timestamp: stamped,
    createdAt,
    updatedAt,
    event: 'CARD_READ',
    userId: 'user-1',
    transactionId: 'tx-1',
    ipAddress: '10.0.0.8',
    userAgent: 'ua',
    severity: 'CRITICAL',
    details: { a: 1 },
    complianceStatus: 'NON_COMPLIANT',
    ...extra,
  };
}

function grouped(id: string): unknown[] {
  return [null, { count: 1 }, { _id: id }, { _id: '', count: 2 }, { _id: id, count: 4 }];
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

function inserted(): { _id?: ObjectId; id?: string; event?: string } {
  return (insertOne.mock.calls.at(-1)?.[0] ?? {}) as { _id?: ObjectId; id?: string; event?: string };
}

function updatedSet(): Record<string, unknown> {
  const update = findOneAndUpdate.mock.calls.at(-1)?.[1] as { $set?: Record<string, unknown> } | undefined;
  return update?.$set ?? {};
}

function ageMs(index: number): number {
  const filter = (countDocuments.mock.calls[index]?.[0] ?? {}) as Record<string, unknown>;
  const range = filter['timestamp'] as { $gte?: Date } | undefined;
  return Date.now() - (range?.$gte?.getTime() ?? 0);
}

describe('MongoPCIAuditLogRepository — branches', () => {
  let repo: MongoPCIAuditLogRepository;

  beforeEach(() => {
    findOne.mockReset();
    find.mockReset();
    insertOne.mockReset();
    findOneAndUpdate.mockReset();
    deleteOne.mockReset();
    deleteMany.mockReset();
    countDocuments.mockReset();
    aggregate.mockReset();
    toArray.mockReset();
    captureException.mockReset();
    readDoc = null;
    updatePayload = null;
    deleteResult = { deletedCount: 0 };
    deleteManyResult = { deletedCount: 0 };
    findOneError = null;
    insertError = null;
    updateError = null;
    deleteError = null;
    deleteManyError = null;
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
    deleteMany.mockImplementation(async () => {
      if (deleteManyError) {
        const error = deleteManyError;
        deleteManyError = null;
        throw error;
      }
      return deleteManyResult;
    });
    aggregate.mockImplementation(() => {
      if (aggregateError) {
        const error = aggregateError;
        aggregateError = null;
        throw error;
      }
      return { toArray: async () => aggregates.shift() ?? [] };
    });
    repo = new MongoPCIAuditLogRepository();
  });

  it('lit, liste, compte et mappe les documents complets ou partiels', async () => {
    expect(await repo.findById(OID)).toBeNull();
    expect(await repo.findOne({ event: 'absent' })).toBeNull();
    expect(await repo.findAll()).toEqual([]);
    expect(lastFindFilter).toEqual({});
    expect(await repo.count()).toBe(0);
    expect(lastCountFilter()).toEqual({});
    expect(await repo.exists(OID)).toBe(false);

    readDoc = pciDoc();
    const found = await repo.findById(OID);
    expect(found?.id).toBe('pci-full');
    expect(found?._id).toBe('pci-full');
    expect(found?.event).toBe('CARD_READ');
    expect(found?.userId).toBe('user-1');
    expect(found?.transactionId).toBe('tx-1');
    expect(found?.ipAddress).toBe('10.0.0.8');
    expect(found?.userAgent).toBe('ua');
    expect(found?.severity).toBe('CRITICAL');
    expect(found?.details).toEqual({ a: 1 });
    expect(found?.complianceStatus).toBe('NON_COMPLIANT');
    expect(found?.timestamp).toEqual(stamped);
    expect(found?.createdAt).toEqual(createdAt);
    expect(found?.updatedAt).toEqual(updatedAt);

    const partial = {
      _id: new ObjectId(OID),
      timestamp: stamped,
      event: '',
      userId: null,
      transactionId: null,
      ipAddress: '',
      userAgent: '',
      severity: '',
      details: null,
      complianceStatus: '',
    };
    const bare = {};
    arrayFallback = [pciDoc(), partial, bare];
    const listed = await repo.findAll({ event: 'CARD_READ' });
    expect(lastFindFilter).toEqual({ event: 'CARD_READ' });
    expect(listed[0]?.id).toBe('pci-full');
    expect(listed[1]?.id).toBe(OID);
    expect(listed[1]?.event).toBe('');
    expect(listed[1]?.userId).toBeUndefined();
    expect(listed[1]?.transactionId).toBeUndefined();
    expect(listed[1]?.ipAddress).toBe('unknown');
    expect(listed[1]?.userAgent).toBe('unknown');
    expect(listed[1]?.severity).toBe('LOW');
    expect(listed[1]?.details).toEqual({});
    expect(listed[1]?.complianceStatus).toBe('REVIEW_REQUIRED');
    expect(listed[1]?.timestamp).toEqual(stamped);
    expect(listed[1]?.createdAt).toBe(listed[1]?.timestamp);
    expect(listed[1]?.updatedAt).toBe(listed[1]?.timestamp);
    expect(listed[2]?.id).toBe('');
    expect(listed[2]?.event).toBe('');
    expect(listed[2]?.userId).toBeUndefined();
    expect(listed[2]?.ipAddress).toBe('unknown');
    expect(listed[2]?.severity).toBe('LOW');
    expect(listed[2]?.details).toEqual({});
    expect(listed[2]?.complianceStatus).toBe('REVIEW_REQUIRED');
    expect(listed[2]?.createdAt).toBe(listed[2]?.timestamp);
    expect(listed[2]?.timestamp).toBeInstanceOf(Date);

    readDoc = partial;
    expect((await repo.findOne({ userId: 'user-1' }))?.ipAddress).toBe('unknown');
    countFallback = 2;
    expect(await repo.count({ severity: 'HIGH' })).toBe(2);
    expect(lastCountFilter()).toEqual({ severity: 'HIGH' });
    expect(await repo.count()).toBe(2);
    expect(lastCountFilter()).toEqual({});
    expect(await repo.exists(OID)).toBe(true);
  });

  it('crée avec les valeurs fournies ou par défaut, met à jour et supprime', async () => {
    const full = await repo.create({
      id: OID,
      timestamp: stamped,
      event: 'CARD_READ',
      userId: 'user-1',
      transactionId: 'tx-1',
      ipAddress: '127.0.0.1',
      userAgent: 'vitest',
      severity: 'HIGH',
      details: { pan: 'masked' },
      complianceStatus: 'COMPLIANT',
    });
    expect(full.id).toBe(OID);
    expect(full._id).toBe(OID);
    expect(full.timestamp).toEqual(stamped);
    expect(full.event).toBe('CARD_READ');
    expect(full.userId).toBe('user-1');
    expect(full.transactionId).toBe('tx-1');
    expect(full.ipAddress).toBe('127.0.0.1');
    expect(full.userAgent).toBe('vitest');
    expect(full.severity).toBe('HIGH');
    expect(full.details).toEqual({ pan: 'masked' });
    expect(full.complianceStatus).toBe('COMPLIANT');
    expect(full.createdAt).toBeInstanceOf(Date);
    expect(full.updatedAt).toBeInstanceOf(Date);
    expect(inserted()._id?.toString()).toBe(OID);
    expect(inserted().id).toBe(OID);

    const bare = await repo.create({});
    expect(bare.id).toMatch(/^[a-f0-9]{24}$/);
    expect(bare.event).toBe('');
    expect(bare.userId).toBeUndefined();
    expect(bare.transactionId).toBeUndefined();
    expect(bare.ipAddress).toBe('unknown');
    expect(bare.userAgent).toBe('unknown');
    expect(bare.severity).toBe('LOW');
    expect(bare.details).toEqual({});
    expect(bare.complianceStatus).toBe('REVIEW_REQUIRED');
    expect(bare.timestamp).toBeInstanceOf(Date);
    expect(inserted()._id?.toString()).toBe(bare.id);

    const blank = await repo.create({
      event: '',
      userId: '',
      transactionId: '',
      ipAddress: '',
      userAgent: '',
      severity: '',
      details: null,
      complianceStatus: '',
    } as never);
    expect(blank.event).toBe('');
    expect(blank.userId).toBeUndefined();
    expect(blank.transactionId).toBeUndefined();
    expect(blank.ipAddress).toBe('unknown');
    expect(blank.userAgent).toBe('unknown');
    expect(blank.severity).toBe('LOW');
    expect(blank.details).toEqual({});
    expect(blank.complianceStatus).toBe('REVIEW_REQUIRED');

    const replaced = await repo.create({ id: 'pas-un-id', event: 'E' });
    expect(replaced.id).toMatch(/^[a-f0-9]{24}$/);
    expect(replaced.id).not.toBe('pas-un-id');
    expect(replaced.event).toBe('E');
    expect(inserted()._id?.toString()).toBe(replaced.id);

    insertError = dbError;
    await expect(repo.create({ event: 'DOWN' })).rejects.toThrow('base indisponible');
    expect(captureException).toHaveBeenCalled();

    updatePayload = pciDoc({ event: 'UPDATED' });
    expect((await repo.update(OID, { id: 'nope', _id: 'nope', event: 'UPDATED', severity: 'LOW' }))?.event).toBe('UPDATED');
    expect(updatedSet()['event']).toBe('UPDATED');
    expect(updatedSet()['severity']).toBe('LOW');
    expect(updatedSet()['id']).toBeUndefined();
    expect(updatedSet()['_id']).toBeUndefined();
    expect(updatedSet()['updatedAt']).toBeInstanceOf(Date);
    updatePayload = null;
    expect(await repo.update(OID, { event: 'ABSENT' })).toBeNull();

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
    await expect(repo.findOne({ event: 'CARD_READ' })).rejects.toThrow('base indisponible');
    arrayErrors.push(dbError);
    await expect(repo.findAll()).rejects.toThrow('base indisponible');
    countErrors.push(dbError);
    await expect(repo.count()).rejects.toThrow('base indisponible');
    await expect(repo.exists('pas-un-id')).rejects.toThrow();
    countErrors.push(dbError);
    await expect(repo.exists(OID)).rejects.toThrow('base indisponible');
    await expect(repo.update('pas-un-id', { event: 'X' })).rejects.toThrow();
    updateError = dbError;
    await expect(repo.update(OID, { event: 'X' })).rejects.toThrow('base indisponible');
    await expect(repo.delete('pas-un-id')).rejects.toThrow();
    deleteError = dbError;
    await expect(repo.delete(OID)).rejects.toThrow('base indisponible');
    countErrors.push(dbError);
    await expect(repo.findWithPagination()).rejects.toThrow('base indisponible');
    countErrors.push(dbError);
    await expect(repo.searchPCIAuditLogs({})).rejects.toThrow('base indisponible');
    countErrors.push(dbError);
    await expect(repo.getPCIStats('day')).rejects.toThrow('base indisponible');
    deleteManyError = dbError;
    await expect(repo.deleteExpiredLogs()).rejects.toThrow('base indisponible');
    expect(captureException).toHaveBeenCalled();
  });

  it('pagine avec tri, page et décalage', async () => {
    countFallback = 100;
    arrayFallback = [pciDoc()];
    const defaults = await repo.findWithPagination();
    expect(defaults.pagination).toMatchObject({ page: 1, limit: 50, offset: 0, hasNext: true, hasPrev: false });
    expect(lastSort).toEqual({ timestamp: -1 });
    expect(lastFindFilter).toEqual({});
    expect(defaults.data[0]?.event).toBe('CARD_READ');

    await repo.findWithPagination({ event: 'ONLY' });
    expect(lastCountFilter()).toEqual({ event: 'ONLY' });
    expect(lastLimit).toBe(50);
    expect(lastSort).toEqual({ timestamp: -1 });

    const window = await repo.findWithPagination(
      { event: 'CARD_READ' },
      { limit: 10, page: 1, offset: 20, sort: { timestamp: 1 } },
    );
    expect(window.pagination).toMatchObject({ page: 1, limit: 10, offset: 20, hasNext: true, hasPrev: true });
    expect(lastSort).toEqual({ timestamp: 1 });
    expect(lastSkip).toBe(20);
    expect(lastCountFilter()).toEqual({ event: 'CARD_READ' });

    const computed = await repo.findWithPagination({}, { limit: 10, page: 0, offset: 20 });
    expect(computed.pagination.page).toBe(3);
    expect(computed.pagination.limit).toBe(10);

    const zeroLimit = await repo.findWithPagination({}, { limit: 0, page: 2, offset: 5 });
    expect(zeroLimit.pagination).toMatchObject({ page: 2, limit: 50, offset: 5, hasPrev: true });
    expect(lastLimit).toBe(50);
    expect(lastSkip).toBe(5);

    countFallback = 4;
    const small = await repo.findWithPagination({ severity: 'LOW' }, { limit: 10, page: 1 });
    expect(small.pagination.hasNext).toBe(false);
    expect(small.pagination.hasPrev).toBe(false);
    expect(small.pagination.offset).toBe(0);
    expect(small.total).toBe(4);
    expect(lastSort).toEqual({ timestamp: -1 });
  });

  it('recherche selon les filtres et la pagination de la requête', async () => {
    const from = new Date('2026-01-01T00:00:00.000Z');
    const to = new Date('2026-02-01T00:00:00.000Z');
    countFallback = 40;
    arrayFallback = [pciDoc()];

    const both = await repo.searchPCIAuditLogs(
      {
        userId: 'user-1',
        transactionId: 'tx-1',
        event: 'CARD_READ',
        severity: 'HIGH',
        complianceStatus: 'COMPLIANT',
        dateFrom: from,
        dateTo: to,
        limit: 5,
        offset: 15,
      },
      { limit: 10, page: 4, offset: 2, sort: { event: 1 } },
    );
    expect(both.pagination).toMatchObject({ page: 4, limit: 5, offset: 15, hasNext: true, hasPrev: true });
    expect(lastCountFilter()).toEqual({
      userId: 'user-1',
      transactionId: 'tx-1',
      event: 'CARD_READ',
      severity: 'HIGH',
      complianceStatus: 'COMPLIANT',
      timestamp: { $gte: from, $lte: to },
    });
    expect(lastSort).toEqual({ event: 1 });
    expect(lastSkip).toBe(15);
    expect(lastLimit).toBe(5);
    expect(both.data[0]?.event).toBe('CARD_READ');

    const fromOnly = await repo.searchPCIAuditLogs({ dateFrom: from, limit: 7, offset: 14 });
    expect(lastCountFilter()).toEqual({ timestamp: { $gte: from } });
    expect(fromOnly.pagination).toMatchObject({ page: 3, limit: 7, offset: 14, hasPrev: true });
    expect(lastSort).toEqual({ timestamp: -1 });
    expect(lastLimit).toBe(7);

    const toOnly = await repo.searchPCIAuditLogs(
      { dateTo: to, limit: 0, offset: 0 },
      { limit: 9, offset: 3 } as never,
    );
    expect(lastCountFilter()).toEqual({ timestamp: { $lte: to } });
    expect(toOnly.pagination).toMatchObject({ page: 1, limit: 9, offset: 3 });
    expect(lastSort).toEqual({ timestamp: -1 });

    const empty = await repo.searchPCIAuditLogs({});
    expect(lastCountFilter()).toEqual({});
    expect(empty.pagination).toMatchObject({ page: 1, limit: 50, offset: 0, hasNext: false, hasPrev: false });

    const queryLimit = await repo.searchPCIAuditLogs(
      { userId: 'user-1', limit: 6 },
      { limit: 0, page: 0, offset: 0 },
    );
    expect(lastCountFilter()).toEqual({ userId: 'user-1' });
    expect(queryLimit.pagination).toMatchObject({ page: 1, limit: 6, offset: 0 });
    expect(lastLimit).toBe(6);
  });

  it('agrège les statistiques PCI', async () => {
    countQueue.push(11, 7);
    aggregates.push(
      grouped('CARD_READ'),
      grouped('HIGH'),
      grouped('COMPLIANT'),
      [{ avgScore: 50.456 }],
    );
    const dayIndex = countDocuments.mock.calls.length;
    const day = await repo.getPCIStats('day');
    expect(day.totalLogs).toBe(11);
    expect(day.criticalIssues).toBe(7);
    expect(day.logsByEvent).toEqual({ UNKNOWN: 2, CARD_READ: 4 });
    expect(day.logsBySeverity).toEqual({ UNKNOWN: 2, HIGH: 4 });
    expect(day.logsByComplianceStatus).toEqual({ UNKNOWN: 2, COMPLIANT: 4 });
    expect(day.averageComplianceScore).toBe(50.46);
    expect(ageMs(dayIndex)).toBeGreaterThan(23 * HOUR);
    expect(ageMs(dayIndex)).toBeLessThan(25 * HOUR);

    const weekIndex = countDocuments.mock.calls.length;
    const week = await repo.getPCIStats('week');
    expect(week.averageComplianceScore).toBe(0);
    expect(week.totalLogs).toBe(0);
    expect(week.criticalIssues).toBe(0);
    expect(week.logsByEvent).toEqual({});
    expect(ageMs(weekIndex)).toBeGreaterThan(6 * DAY);
    expect(ageMs(weekIndex)).toBeLessThan(8 * DAY);

    aggregates.push([], [], [], [null]);
    const monthIndex = countDocuments.mock.calls.length;
    const month = await repo.getPCIStats('month');
    expect(month.averageComplianceScore).toBe(0);
    expect(ageMs(monthIndex)).toBeGreaterThan(29 * DAY);
    expect(ageMs(monthIndex)).toBeLessThan(31 * DAY);

    aggregates.push([], [], [], [{}]);
    expect((await repo.getPCIStats('day')).averageComplianceScore).toBe(0);
    aggregates.push([], [], [], [{ avgScore: 0 }]);
    expect((await repo.getPCIStats('day')).averageComplianceScore).toBe(0);

    const fallbackIndex = countDocuments.mock.calls.length;
    const fallback = await repo.getPCIStats('year' as never);
    expect(fallback.averageComplianceScore).toBe(0);
    expect(fallback.logsBySeverity).toEqual({});
    expect(ageMs(fallbackIndex)).toBeGreaterThan(23 * HOUR);
    expect(ageMs(fallbackIndex)).toBeLessThan(25 * HOUR);
  });

  it('supprime les journaux expirés', async () => {
    deleteManyResult = { deletedCount: 4 };
    expect(await repo.deleteExpiredLogs()).toBe(4);
    const filter = deleteMany.mock.calls.at(-1)?.[0] as { timestamp?: { $lt?: Date } } | undefined;
    expect(filter?.timestamp?.$lt).toBeInstanceOf(Date);
    const age = Date.now() - (filter?.timestamp?.$lt?.getTime() ?? 0);
    expect(age).toBeGreaterThan(360 * DAY);
    expect(age).toBeLessThan(370 * DAY);

    deleteManyResult = { deletedCount: 0 };
    expect(await repo.deleteExpiredLogs()).toBe(0);
    deleteManyResult = {};
    expect(await repo.deleteExpiredLogs()).toBeUndefined();
  });
});
