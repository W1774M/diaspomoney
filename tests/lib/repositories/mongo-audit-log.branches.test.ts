// @vitest-environment node
/**
 * Branches de MongoAuditLogRepository avec une collection mockée.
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

import {
  DEFAULT_AUDIT_RETENTION_DAYS,
  MongoAuditLogRepository,
} from '@/repositories/implementations/MongoAuditLogRepository';

const OID = '507f1f77bcf86cd799439011';
const dbError = new Error('base indisponible');
const HOUR = 60 * 60 * 1000;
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

function auditDoc(extra: Record<string, unknown> = {}) {
  return {
    _id: new ObjectId(OID),
    id: OID,
    timestamp: stamped,
    createdAt,
    updatedAt,
    userId: 'user-9',
    sessionId: 'sess-1',
    action: 'LOGIN',
    resource: 'invoice',
    resourceId: 'res-1',
    method: 'POST',
    ipAddress: '10.0.0.1',
    userAgent: 'vitest',
    location: { country: 'SN', city: 'Dakar', coordinates: { latitude: 14.7, longitude: -17.4 } },
    details: { source: 'test' },
    severity: 'HIGH',
    category: 'DATA_ACCESS',
    outcome: 'FAILURE',
    riskScore: 40,
    complianceFlags: ['GDPR'],
    retentionPeriod: 90,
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

function inserted(): {
  _id?: ObjectId;
  id?: string;
  retentionPeriod?: number;
  timestamp?: Date;
  action?: string;
} {
  return (insertOne.mock.calls.at(-1)?.[0] ?? {}) as {
    _id?: ObjectId;
    id?: string;
    retentionPeriod?: number;
    timestamp?: Date;
    action?: string;
  };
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

describe('MongoAuditLogRepository — branches', () => {
  let repo: MongoAuditLogRepository;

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
    repo = new MongoAuditLogRepository();
  });

  it('lit, liste, compte et mappe les documents complets ou partiels', async () => {
    expect(await repo.findById(OID)).toBeNull();
    expect(await repo.findOne({ action: 'absent' })).toBeNull();
    expect(await repo.findAll()).toEqual([]);
    expect(lastFindFilter).toEqual({});
    expect(await repo.count()).toBe(0);
    expect(lastCountFilter()).toEqual({});
    expect(await repo.exists(OID)).toBe(false);

    readDoc = auditDoc();
    const found = await repo.findById(OID);
    expect(found?.id).toBe(OID);
    expect(found?._id).toBe(OID);
    expect(found?.userId).toBe('user-9');
    expect(found?.sessionId).toBe('sess-1');
    expect(found?.action).toBe('LOGIN');
    expect(found?.resource).toBe('invoice');
    expect(found?.resourceId).toBe('res-1');
    expect(found?.method).toBe('POST');
    expect(found?.ipAddress).toBe('10.0.0.1');
    expect(found?.userAgent).toBe('vitest');
    expect(found?.location?.city).toBe('Dakar');
    expect(found?.details).toEqual({ source: 'test' });
    expect(found?.severity).toBe('HIGH');
    expect(found?.category).toBe('DATA_ACCESS');
    expect(found?.outcome).toBe('FAILURE');
    expect(found?.riskScore).toBe(40);
    expect(found?.complianceFlags).toEqual(['GDPR']);
    expect(found?.retentionPeriod).toBe(90);
    expect(found?.timestamp).toEqual(stamped);
    expect(found?.createdAt).toEqual(createdAt);
    expect(found?.updatedAt).toEqual(updatedAt);

    const partial = {
      _id: new ObjectId(OID),
      timestamp: stamped,
      riskScore: 0,
      retentionPeriod: 0,
      severity: '',
      category: '',
      outcome: '',
      details: null,
      complianceFlags: null,
    };
    const idOnly = { id: 'manual-id' };
    const bare = {};
    arrayFallback = [partial, idOnly, bare];
    const listed = await repo.findAll({ action: 'LOGIN' });
    expect(lastFindFilter).toEqual({ action: 'LOGIN' });
    expect(listed[0]?.id).toBe(OID);
    expect(listed[0]?.timestamp).toEqual(stamped);
    expect(listed[0]?.createdAt).toBe(listed[0]?.timestamp);
    expect(listed[0]?.updatedAt).toBe(listed[0]?.timestamp);
    expect(listed[0]?.riskScore).toBe(0);
    expect(listed[0]?.retentionPeriod).toBe(DEFAULT_AUDIT_RETENTION_DAYS);
    expect(listed[0]?.severity).toBe('LOW');
    expect(listed[0]?.category).toBe('SYSTEM');
    expect(listed[0]?.outcome).toBe('SUCCESS');
    expect(listed[0]?.details).toEqual({});
    expect(listed[0]?.complianceFlags).toEqual([]);
    expect(listed[1]?.id).toBe('manual-id');
    expect(listed[1]?.createdAt).toBe(listed[1]?.timestamp);
    expect(listed[1]?.retentionPeriod).toBe(DEFAULT_AUDIT_RETENTION_DAYS);
    expect(listed[1]?.severity).toBe('LOW');
    expect(listed[2]?.id).toBe('');
    expect(listed[2]?.createdAt).toBe(listed[2]?.timestamp);
    expect(listed[2]?.updatedAt).toBe(listed[2]?.timestamp);
    expect(listed[2]?.riskScore).toBe(0);
    expect(listed[2]?.outcome).toBe('SUCCESS');
    expect(listed[2]?.category).toBe('SYSTEM');

    readDoc = idOnly;
    expect((await repo.findOne({ userId: 'user-9' }))?.id).toBe('manual-id');
    countFallback = 2;
    expect(await repo.count({ severity: 'HIGH' })).toBe(2);
    expect(lastCountFilter()).toEqual({ severity: 'HIGH' });
    expect(await repo.exists(OID)).toBe(true);
  });

  it('crée avec rétention, met à jour et supprime', async () => {
    readDoc = auditDoc();
    const created = await repo.create({
      id: OID,
      retentionPeriod: 30,
      timestamp: stamped,
      action: 'LOGIN',
      userId: 'user-9',
    });
    expect(created.id).toBe(OID);
    expect(inserted().id).toBe(OID);
    expect(inserted()._id?.toString()).toBe(OID);
    expect(inserted().retentionPeriod).toBe(30);
    expect(inserted().timestamp).toEqual(stamped);
    expect(inserted().action).toBe('LOGIN');

    await repo.create({ retentionPeriod: 0, action: 'ZERO' });
    expect(inserted().retentionPeriod).toBe(DEFAULT_AUDIT_RETENTION_DAYS);
    await repo.create({ retentionPeriod: -4, action: 'NEG' });
    expect(inserted().retentionPeriod).toBe(DEFAULT_AUDIT_RETENTION_DAYS);

    const before = Date.now();
    await repo.create({ action: 'NONE' });
    expect(inserted().id).toMatch(/^audit_\d+_[a-z0-9]+$/);
    expect(inserted()._id).toBeInstanceOf(ObjectId);
    expect(inserted()._id?.toString()).not.toBe(inserted().id);
    expect(inserted().retentionPeriod).toBe(DEFAULT_AUDIT_RETENTION_DAYS);
    expect(inserted().timestamp).toBeInstanceOf(Date);
    expect((inserted().timestamp as Date).getTime()).toBeGreaterThanOrEqual(before);

    await repo.create({ id: 'pas-un-id', action: 'BAD' });
    expect(inserted().id).toMatch(/^audit_\d+_[a-z0-9]+$/);
    expect(inserted().id).not.toBe('pas-un-id');

    readDoc = null;
    await expect(repo.create({ action: 'LOST' })).rejects.toThrow('Failed to create audit log');
    expect(captureException).toHaveBeenCalled();
    readDoc = auditDoc();
    insertError = dbError;
    await expect(repo.create({ action: 'DOWN' })).rejects.toThrow('base indisponible');

    updatePayload = auditDoc({ action: 'LOGOUT' });
    expect((await repo.update(OID, { action: 'LOGOUT' }))?.action).toBe('LOGOUT');
    expect(updatedSet()['action']).toBe('LOGOUT');
    updatePayload = { value: auditDoc({ action: 'legacy' }), lastErrorObject: { n: 1 } };
    expect((await repo.update(OID, { action: 'legacy' }))?.action).toBe('legacy');
    updatePayload = { value: null, lastErrorObject: {} };
    expect(await repo.update(OID, { action: 'missing' })).toBeNull();
    updatePayload = null;
    expect(await repo.update(OID, { action: 'missing' })).toBeNull();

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
    await expect(repo.findOne({ action: 'LOGIN' })).rejects.toThrow('base indisponible');
    arrayErrors.push(dbError);
    await expect(repo.findAll()).rejects.toThrow('base indisponible');
    countErrors.push(dbError);
    await expect(repo.count()).rejects.toThrow('base indisponible');
    await expect(repo.exists('pas-un-id')).rejects.toThrow();
    countErrors.push(dbError);
    await expect(repo.exists(OID)).rejects.toThrow('base indisponible');
    await expect(repo.update('pas-un-id', { action: 'X' })).rejects.toThrow();
    updateError = dbError;
    await expect(repo.update(OID, { action: 'X' })).rejects.toThrow('base indisponible');
    await expect(repo.delete('pas-un-id')).rejects.toThrow();
    deleteError = dbError;
    await expect(repo.delete(OID)).rejects.toThrow('base indisponible');
    countErrors.push(dbError);
    await expect(repo.findWithPagination()).rejects.toThrow('base indisponible');
    countErrors.push(dbError);
    await expect(repo.searchAuditLogs({})).rejects.toThrow('base indisponible');
    countErrors.push(dbError);
    await expect(repo.findByUserId('user-9')).rejects.toThrow('base indisponible');
    countErrors.push(dbError);
    await expect(repo.findByAction('LOGIN')).rejects.toThrow('base indisponible');
    countErrors.push(dbError);
    await expect(repo.findByCategory('SECURITY')).rejects.toThrow('base indisponible');
    countErrors.push(dbError);
    await expect(repo.findBySeverity('HIGH')).rejects.toThrow('base indisponible');
    countErrors.push(dbError);
    await expect(repo.getAuditStats('day')).rejects.toThrow('base indisponible');
    deleteManyError = dbError;
    await expect(repo.deleteExpiredLogs()).rejects.toThrow('base indisponible');
    expect(captureException).toHaveBeenCalled();
  });

  it('pagine avec ou sans tri', async () => {
    countFallback = 100;
    arrayFallback = [auditDoc()];
    const defaults = await repo.findWithPagination();
    expect(defaults.pagination).toMatchObject({ page: 1, limit: 50, offset: 0, hasNext: true, hasPrev: false });
    expect(lastSort).toEqual({ timestamp: -1 });
    expect(lastFindFilter).toEqual({});
    expect(defaults.data[0]?.action).toBe('LOGIN');

    await repo.findWithPagination({ userId: 'user-9' });
    expect(lastCountFilter()).toEqual({ userId: 'user-9' });
    expect(lastSort).toEqual({ timestamp: -1 });
    expect(lastLimit).toBe(50);

    const window = await repo.findWithPagination(
      { action: 'LOGIN' },
      { limit: 10, page: 1, offset: 20, sort: { action: 1 } },
    );
    expect(window.pagination).toMatchObject({ page: 1, limit: 10, offset: 20, hasNext: true, hasPrev: true });
    expect(lastSort).toEqual({ action: 1 });
    expect(lastCountFilter()).toEqual({ action: 'LOGIN' });

    const computed = await repo.findWithPagination({}, { limit: 10, page: 0, offset: 20 });
    expect(computed.pagination.page).toBe(3);
    expect(computed.pagination.limit).toBe(10);
    expect(lastSkip).toBe(20);

    const zeroLimit = await repo.findWithPagination({}, { limit: 0, page: 2, offset: 5 });
    expect(zeroLimit.pagination).toMatchObject({ page: 2, limit: 50, offset: 5, hasPrev: true });
    expect(lastLimit).toBe(50);

    const explicitSort = await repo.findWithPagination({}, { limit: 10, page: 1, sort: { timestamp: -1 } });
    expect(explicitSort.pagination.hasPrev).toBe(false);
    expect(lastSort).toEqual({ timestamp: -1 });

    countFallback = 4;
    const small = await repo.findWithPagination({ severity: 'LOW' }, { limit: 10, page: 1 });
    expect(small.pagination.hasNext).toBe(false);
    expect(small.pagination.hasPrev).toBe(false);
    expect(small.total).toBe(4);
    expect(lastSort).toEqual({ timestamp: -1 });
  });

  it('recherche selon les filtres et la pagination de la requête', async () => {
    const from = new Date('2026-01-01T00:00:00.000Z');
    const to = new Date('2026-02-01T00:00:00.000Z');
    countFallback = 40;
    arrayFallback = [auditDoc()];

    const both = await repo.searchAuditLogs(
      {
        userId: 'user-9',
        action: 'LOGIN',
        resource: 'invoice',
        severity: 'HIGH',
        category: 'SECURITY',
        outcome: 'FAILURE',
        dateFrom: from,
        dateTo: to,
        limit: 5,
        offset: 15,
      },
      { limit: 10, page: 4, offset: 2 },
    );
    expect(both.pagination).toMatchObject({ page: 4, limit: 10, offset: 2, hasNext: true, hasPrev: true });
    expect(lastCountFilter()).toEqual({
      userId: 'user-9',
      action: 'LOGIN',
      resource: 'invoice',
      severity: 'HIGH',
      category: 'SECURITY',
      outcome: 'FAILURE',
      timestamp: { $gte: from, $lte: to },
    });
    expect(lastSort).toEqual({ timestamp: -1 });
    expect(lastSkip).toBe(2);
    expect(lastLimit).toBe(10);
    expect(both.data[0]?.action).toBe('LOGIN');

    const fromOnly = await repo.searchAuditLogs({ dateFrom: from, limit: 7, offset: 14 });
    expect(lastCountFilter()).toEqual({ timestamp: { $gte: from } });
    expect(fromOnly.pagination).toMatchObject({ page: 3, limit: 7, offset: 14, hasPrev: true });
    expect(lastLimit).toBe(7);
    expect(lastSkip).toBe(14);

    const toOnly = await repo.searchAuditLogs(
      { dateTo: to, limit: 0, offset: 0 },
      { limit: 9, offset: 3 } as never,
    );
    expect(lastCountFilter()).toEqual({ timestamp: { $lte: to } });
    expect(toOnly.pagination).toMatchObject({ page: 1, limit: 9, offset: 3 });
    expect(lastLimit).toBe(9);
    expect(lastSkip).toBe(3);

    const empty = await repo.searchAuditLogs({});
    expect(lastCountFilter()).toEqual({});
    expect(empty.pagination).toMatchObject({ page: 1, limit: 50, offset: 0, hasNext: false, hasPrev: false });
    expect(lastSort).toEqual({ timestamp: -1 });

    const queryLimit = await repo.searchAuditLogs(
      { userId: 'user-9', limit: 6 },
      { limit: 0, page: 0, offset: 0 },
    );
    expect(lastCountFilter()).toEqual({ userId: 'user-9' });
    expect(queryLimit.pagination).toMatchObject({ page: 1, limit: 6, offset: 0 });
    expect(lastLimit).toBe(6);
  });

  it('agrège les statistiques d’audit', async () => {
    countQueue.push(20, 3);
    aggregates.push(
      [null, { count: 1 }, { _id: 'SECURITY' }, { _id: '', count: 2 }, { _id: 'AUTH', count: 4 }],
      [{ _id: 'HIGH', count: 2 }, { _id: '', count: 1 }, { count: 3 }],
      [{ _id: 'SUCCESS', count: 6 }, { _id: '', count: 1 }],
      [{ avgRiskScore: 1.239 }],
      [{ _id: 'LOGIN', count: 5 }, { _id: '', count: 1 }, {}],
      [{ _id: 'user-1', count: 4 }, { _id: '', count: 2 }],
    );
    const dayIndex = countDocuments.mock.calls.length;
    const day = await repo.getAuditStats('day');
    expect(day.totalLogs).toBe(20);
    expect(day.logsByCategory).toEqual({ UNKNOWN: 2, AUTH: 4 });
    expect(day.logsBySeverity).toEqual({ HIGH: 2, UNKNOWN: 3 });
    expect(day.logsByOutcome).toEqual({ SUCCESS: 6, UNKNOWN: 1 });
    expect(day.averageRiskScore).toBe(1.24);
    expect(day.complianceIssues).toBe(3);
    expect(day.topActions.slice(0, 2)).toEqual([
      { action: 'LOGIN', count: 5 },
      { action: 'UNKNOWN', count: 1 },
    ]);
    expect(day.topActions[2]?.action).toBe('UNKNOWN');
    expect(day.topActions[2]?.count).toBeUndefined();
    expect(day.topUsers).toEqual([
      { userId: 'user-1', count: 4 },
      { userId: 'UNKNOWN', count: 2 },
    ]);
    expect(ageMs(dayIndex)).toBeGreaterThan(23 * HOUR);
    expect(ageMs(dayIndex)).toBeLessThan(25 * HOUR);

    const weekIndex = countDocuments.mock.calls.length;
    const week = await repo.getAuditStats('week');
    expect(week.averageRiskScore).toBe(0);
    expect(week.totalLogs).toBe(0);
    expect(week.logsByCategory).toEqual({});
    expect(week.topActions).toEqual([]);
    expect(ageMs(weekIndex)).toBeGreaterThan(6 * 24 * HOUR);
    expect(ageMs(weekIndex)).toBeLessThan(8 * 24 * HOUR);

    aggregates.push([], [], [], [null], [], []);
    const monthIndex = countDocuments.mock.calls.length;
    const month = await repo.getAuditStats('month');
    expect(month.averageRiskScore).toBe(0);
    expect(ageMs(monthIndex)).toBeGreaterThan(29 * 24 * HOUR);
    expect(ageMs(monthIndex)).toBeLessThan(31 * 24 * HOUR);

    aggregates.push([], [], [], [{}], [], []);
    expect((await repo.getAuditStats('day')).averageRiskScore).toBe(0);
    aggregates.push([], [], [], [{ avgRiskScore: 0 }], [], []);
    expect((await repo.getAuditStats('day')).averageRiskScore).toBe(0);

    const fallbackIndex = countDocuments.mock.calls.length;
    const fallback = await repo.getAuditStats('year' as never);
    expect(fallback.averageRiskScore).toBe(0);
    expect(fallback.complianceIssues).toBe(0);
    expect(ageMs(fallbackIndex)).toBeGreaterThan(23 * HOUR);
    expect(ageMs(fallbackIndex)).toBeLessThan(25 * HOUR);
  });

  it('supprime les journaux expirés et filtre par utilisateur, action, catégorie et sévérité', async () => {
    deleteManyResult = { deletedCount: 4 };
    expect(await repo.deleteExpiredLogs()).toBe(4);
    expect(deleteMany.mock.calls.at(-1)?.[0]).toMatchObject({ $expr: expect.any(Object) });
    deleteManyResult = { deletedCount: 0 };
    expect(await repo.deleteExpiredLogs()).toBe(0);
    deleteManyResult = {};
    expect(await repo.deleteExpiredLogs()).toBe(0);

    countFallback = 3;
    arrayFallback = [auditDoc()];
    const byUser = await repo.findByUserId('user-9', { limit: 5, page: 2, offset: 5, sort: { timestamp: 1 } });
    expect(byUser.data).toHaveLength(1);
    expect(byUser.pagination).toMatchObject({ page: 2, limit: 5, offset: 5 });
    expect(lastCountFilter()).toEqual({ userId: 'user-9' });
    expect(lastSort).toEqual({ timestamp: 1 });

    await repo.findByAction('LOGIN', { limit: 10, page: 1 });
    expect(lastCountFilter()).toEqual({ action: 'LOGIN' });
    await repo.findByCategory('DATA_ACCESS');
    expect(lastCountFilter()).toEqual({ category: 'DATA_ACCESS' });
    expect(lastLimit).toBe(50);
    expect(lastSort).toEqual({ timestamp: -1 });
    await repo.findBySeverity('CRITICAL', { limit: 2, page: 1, sort: { action: -1 } });
    expect(lastCountFilter()).toEqual({ severity: 'CRITICAL' });
    expect(lastSort).toEqual({ action: -1 });
    expect(lastLimit).toBe(2);
  });
});
