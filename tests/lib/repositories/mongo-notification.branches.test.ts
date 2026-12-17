// @vitest-environment node
/**
 * Branches de MongoNotificationRepository avec une collection mockée.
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
  toArray,
  captureException,
} = vi.hoisted(() => ({
  findOne: vi.fn(),
  find: vi.fn(),
  insertOne: vi.fn(),
  findOneAndUpdate: vi.fn(),
  deleteOne: vi.fn(),
  countDocuments: vi.fn(),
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

import { MongoNotificationRepository } from '@/repositories/implementations/MongoNotificationRepository';

const OID = '507f1f77bcf86cd799439011';
const dbError = new Error('base indisponible');
const HOUR = 60 * 60 * 1000;
const createdAt = new Date('2026-01-01T00:00:00.000Z');
const updatedAt = new Date('2026-01-02T00:00:00.000Z');
const sentAt = new Date('2026-01-03T00:00:00.000Z');
const deliveredAt = new Date('2026-01-03T00:00:02.000Z');
const failedAt = new Date('2026-01-03T00:00:03.000Z');

let readDoc: Record<string, unknown> | null = null;
let updatePayload: unknown = null;
let deleteResult: { deletedCount?: number } = { deletedCount: 0 };
let findOneError: Error | null = null;
let insertError: Error | null = null;
let updateError: Error | null = null;
let deleteError: Error | null = null;
let countFallback = 0;
let countQueue: number[] = [];
let countErrors: Error[] = [];
let arrayFallback: unknown[] = [];
let arrayQueue: unknown[][] = [];
let arrayErrors: Error[] = [];
let lastSort: unknown = null;
let lastSkip: unknown = null;
let lastLimit: unknown = null;
let lastFindFilter: unknown = null;

function notifDoc(extra: Record<string, unknown> = {}) {
  return {
    _id: new ObjectId(OID),
    id: OID,
    recipient: 'ada@example.com',
    userId: 'user-1',
    recipientId: 'user-1',
    type: 'WELCOME',
    subject: 'Bonjour',
    content: 'Bienvenue',
    channels: [{ type: 'EMAIL', enabled: true, priority: 'HIGH' }],
    status: 'SENT',
    read: true,
    scheduledAt: new Date('2026-01-03T00:00:00.000Z'),
    expiresAt: new Date('2026-02-01T00:00:00.000Z'),
    sentAt,
    deliveredAt,
    failedAt,
    failureReason: 'aucune',
    metadata: { source: 'test' },
    createdAt,
    updatedAt,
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

function inserted(): { _id?: ObjectId; id?: string } {
  return (insertOne.mock.calls.at(-1)?.[0] ?? {}) as { _id?: ObjectId; id?: string };
}

function updatedSet(): Record<string, unknown> {
  const update = findOneAndUpdate.mock.calls.at(-1)?.[1] as { $set?: Record<string, unknown> } | undefined;
  return update?.$set ?? {};
}

function ageMs(index: number): number {
  const filter = (countDocuments.mock.calls[index]?.[0] ?? {}) as Record<string, unknown>;
  const range = filter['createdAt'] as { $gte?: Date } | undefined;
  return Date.now() - (range?.$gte?.getTime() ?? 0);
}

describe('MongoNotificationRepository — branches', () => {
  let repo: MongoNotificationRepository;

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
    updatePayload = null;
    deleteResult = { deletedCount: 0 };
    findOneError = null;
    insertError = null;
    updateError = null;
    deleteError = null;
    countFallback = 0;
    countQueue = [];
    countErrors = [];
    arrayFallback = [];
    arrayQueue = [];
    arrayErrors = [];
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
    repo = new MongoNotificationRepository();
  });

  it('lit, liste, compte et mappe les documents complets ou partiels', async () => {
    expect(await repo.findById(OID)).toBeNull();
    expect(await repo.findOne({ recipient: 'absent' })).toBeNull();
    expect(await repo.findAll()).toEqual([]);
    expect(lastFindFilter).toEqual({});
    expect(await repo.count()).toBe(0);
    expect(lastCountFilter()).toEqual({});
    expect(await repo.exists(OID)).toBe(false);

    readDoc = notifDoc();
    const found = await repo.findById(OID);
    expect(found?.id).toBe(OID);
    expect(found?._id).toBe(OID);
    expect(found?.userId).toBe('user-1');
    expect(found?.recipient).toBe('ada@example.com');
    expect(found?.type).toBe('WELCOME');
    expect(found?.subject).toBe('Bonjour');
    expect(found?.content).toBe('Bienvenue');
    expect(found?.channels).toEqual([{ type: 'EMAIL', enabled: true, priority: 'HIGH' }]);
    expect(found?.status).toBe('SENT');
    expect(found?.read).toBe(true);
    expect(found?.metadata).toEqual({ source: 'test' });
    expect(found?.sentAt).toEqual(sentAt);
    expect(found?.deliveredAt).toEqual(deliveredAt);
    expect(found?.failedAt).toEqual(failedAt);
    expect(found?.failureReason).toBe('aucune');
    expect(found?.createdAt).toEqual(createdAt);
    expect(found?.updatedAt).toEqual(updatedAt);

    const byRecipientId = {
      id: 'custom-id',
      recipientId: 'rid-1',
      recipient: 'bob@example.com',
      status: 'DELIVERED',
      read: false,
      channels: [],
      metadata: {},
      createdAt,
      updatedAt,
    };
    const byRecipient = {
      _id: new ObjectId(OID),
      recipient: 'cara@example.com',
      status: '',
      channels: null,
      metadata: null,
      read: true,
    };
    const bare = { subject: 'seul' };
    arrayFallback = [notifDoc(), byRecipientId, byRecipient, bare];
    const listed = await repo.findAll({ status: 'SENT' });
    expect(lastFindFilter).toEqual({ status: 'SENT' });
    expect(listed[0]?.userId).toBe('user-1');
    expect(listed[1]?.id).toBe('custom-id');
    expect(listed[1]?._id).toBeUndefined();
    expect(listed[1]?.userId).toBe('rid-1');
    expect(listed[1]?.read).toBe(false);
    expect(listed[1]?.channels).toEqual([]);
    expect(listed[1]?.metadata).toEqual({});
    expect(listed[1]?.status).toBe('DELIVERED');
    expect(listed[2]?.id).toBe(OID);
    expect(listed[2]?.userId).toBe('cara@example.com');
    expect(listed[2]?.status).toBe('PENDING');
    expect(listed[2]?.channels).toEqual([]);
    expect(listed[2]?.metadata).toEqual({});
    expect(listed[2]?.read).toBe(true);
    expect(listed[2]?.createdAt).toBeInstanceOf(Date);
    expect(listed[2]?.updatedAt).toBeInstanceOf(Date);
    expect(listed[3]?.id).toBeUndefined();
    expect(listed[3]?.userId).toBeUndefined();
    expect(listed[3]?.status).toBe('PENDING');
    expect(listed[3]?.channels).toEqual([]);
    expect(listed[3]?.read).toBe(false);
    expect(listed[3]?.metadata).toEqual({});
    expect(listed[3]?.subject).toBe('seul');

    readDoc = byRecipient;
    expect((await repo.findOne({ recipient: 'cara@example.com' }))?.status).toBe('PENDING');
    countFallback = 3;
    expect(await repo.count({ status: 'SENT' })).toBe(3);
    expect(lastCountFilter()).toEqual({ status: 'SENT' });
    expect(await repo.exists(OID)).toBe(true);
  });

  it('crée avec ou sans identifiant, met à jour et supprime', async () => {
    readDoc = notifDoc();
    const created = await repo.create({ id: OID, recipient: 'ada@example.com', type: 'WELCOME' });
    expect(created.id).toBe(OID);
    expect(inserted().id).toBe(OID);
    expect(inserted()._id?.toString()).toBe(OID);

    await repo.create({ id: 'pas-un-id', recipient: 'ada@example.com', type: 'WELCOME' });
    expect(inserted().id).toBe('pas-un-id');
    expect(inserted()._id).toBeInstanceOf(ObjectId);
    expect(inserted()._id?.toString()).not.toBe('pas-un-id');

    await repo.create({ recipient: 'ada@example.com', type: 'WELCOME' });
    expect(inserted().id).toMatch(/^notif_\d+_[a-z0-9]+$/);
    expect(inserted()._id?.toString()).not.toBe(inserted().id);

    const calls = insertOne.mock.calls.length;
    readDoc = null;
    await expect(repo.create({ recipient: 'ada@example.com' })).rejects.toThrow('Failed to create notification');
    expect(insertOne.mock.calls.length).toBe(calls + 1);
    expect(captureException).toHaveBeenCalled();

    readDoc = notifDoc();
    insertError = dbError;
    await expect(repo.create({ recipient: 'ada@example.com' })).rejects.toThrow('base indisponible');

    updatePayload = notifDoc({ subject: 'Mis à jour' });
    expect((await repo.update(OID, { subject: 'Mis à jour' }))?.subject).toBe('Mis à jour');
    updatePayload = { value: notifDoc({ subject: 'legacy' }), lastErrorObject: { n: 1 } };
    expect((await repo.update(OID, { subject: 'legacy' }))?.subject).toBe('legacy');
    updatePayload = { ok: 1, value: notifDoc({ subject: 'ok' }) };
    expect((await repo.update(OID, { subject: 'ok' }))?.subject).toBe('ok');
    updatePayload = { value: null, lastErrorObject: {} };
    expect(await repo.update(OID, { subject: 'vide' })).toBeNull();
    updatePayload = null;
    expect(await repo.update(OID, { subject: 'absent' })).toBeNull();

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
    await expect(repo.findOne({ recipient: 'a' })).rejects.toThrow('base indisponible');
    arrayErrors.push(dbError);
    await expect(repo.findAll()).rejects.toThrow('base indisponible');
    countErrors.push(dbError);
    await expect(repo.count()).rejects.toThrow('base indisponible');
    await expect(repo.exists('pas-un-id')).rejects.toThrow();
    countErrors.push(dbError);
    await expect(repo.exists(OID)).rejects.toThrow('base indisponible');
    await expect(repo.update('pas-un-id', { subject: 'x' })).rejects.toThrow();
    updateError = dbError;
    await expect(repo.update(OID, { subject: 'x' })).rejects.toThrow('base indisponible');
    await expect(repo.delete('pas-un-id')).rejects.toThrow();
    deleteError = dbError;
    await expect(repo.delete(OID)).rejects.toThrow('base indisponible');
    countErrors.push(dbError);
    await expect(repo.findWithPagination()).rejects.toThrow('base indisponible');
    countErrors.push(dbError);
    await expect(repo.findByRecipient('ada@example.com')).rejects.toThrow('base indisponible');
    countErrors.push(dbError);
    await expect(repo.findByStatus('SENT')).rejects.toThrow('base indisponible');
    countErrors.push(dbError);
    await expect(repo.findByType('WELCOME')).rejects.toThrow('base indisponible');
    countErrors.push(dbError);
    await expect(repo.findPending()).rejects.toThrow('base indisponible');
    countErrors.push(dbError);
    await expect(repo.findNotificationsWithFilters({ recipient: 'a' })).rejects.toThrow('base indisponible');
    await expect(repo.updateStatus('pas-un-id', 'FAILED')).rejects.toThrow();
    updateError = dbError;
    await expect(repo.updateStatus(OID, 'FAILED')).rejects.toThrow('base indisponible');
    countErrors.push(dbError);
    await expect(repo.getStats()).rejects.toThrow('base indisponible');
    expect(captureException).toHaveBeenCalled();
  });

  it('pagine selon les filtres, le tri et le décalage', async () => {
    const from = new Date('2026-01-01T00:00:00.000Z');
    const to = new Date('2026-02-01T00:00:00.000Z');
    countFallback = 100;
    arrayFallback = [notifDoc()];

    const defaults = await repo.findWithPagination();
    expect(defaults.pagination).toMatchObject({ page: 1, limit: 50, offset: 0, hasNext: true, hasPrev: false });
    expect(lastSort).toEqual({ createdAt: -1 });
    expect(lastCountFilter()).toEqual({});
    expect(defaults.data[0]?.recipient).toBe('ada@example.com');

    await repo.findWithPagination({});
    expect(lastCountFilter()).toEqual({});
    expect(lastSort).toEqual({ createdAt: -1 });

    const both = await repo.findWithPagination(
      {
        recipient: 'ada@example.com',
        type: 'WELCOME',
        status: 'SENT',
        channelType: 'EMAIL',
        dateFrom: from,
        dateTo: to,
      },
      { limit: 10, page: 2, sort: { createdAt: 1, subject: -1 } },
    );
    expect(both.pagination).toMatchObject({ page: 2, limit: 10, offset: 10, hasNext: true, hasPrev: true });
    expect(lastCountFilter()).toEqual({
      recipient: 'ada@example.com',
      type: 'WELCOME',
      status: 'SENT',
      'channels.type': 'EMAIL',
      createdAt: { $gte: from, $lte: to },
    });
    expect(lastSort).toEqual({ createdAt: 1, subject: -1 });
    expect(lastSkip).toBe(10);
    expect(lastLimit).toBe(10);

    // Un décalage explicite empêche page() : la page est recalculée depuis l'offset.
    const fromOnly = await repo.findWithPagination(
      { dateFrom: from },
      { limit: 5, offset: 4, page: 9 },
    );
    expect(lastCountFilter()).toEqual({ createdAt: { $gte: from } });
    expect(fromOnly.pagination).toMatchObject({ page: 1, limit: 5, offset: 4, hasPrev: true });
    expect(lastSkip).toBe(4);
    expect(lastSort).toEqual({ createdAt: -1 });

    const toOnly = await repo.findWithPagination({ dateTo: to }, { page: 3 } as never);
    expect(lastCountFilter()).toEqual({ createdAt: { $lte: to } });
    expect(toOnly.pagination).toMatchObject({ page: 3, limit: 50, offset: 100, hasPrev: true });
    expect(lastSkip).toBe(100);
    expect(lastLimit).toBe(50);

    const zeroLimit = await repo.findWithPagination({}, { limit: 0, offset: 6 } as never);
    expect(zeroLimit.pagination).toMatchObject({ page: 1, limit: 50, offset: 6 });
    expect(lastLimit).toBe(50);
    expect(lastSkip).toBe(6);

    countFallback = 4;
    const filtered = await repo.findNotificationsWithFilters(
      { recipient: 'ada@example.com', channelType: 'SMS' },
      { limit: 5, page: 1 },
    );
    expect(filtered.total).toBe(4);
    expect(filtered.pagination.hasNext).toBe(false);
    expect(lastCountFilter()).toEqual({ recipient: 'ada@example.com', 'channels.type': 'SMS' });
  });

  it('filtre par destinataire, statut, type et notifications en attente', async () => {
    countFallback = 2;
    arrayFallback = [notifDoc(), notifDoc()];
    const byRecipient = await repo.findByRecipient('ada@example.com', { limit: 2 } as never);
    expect(byRecipient.data).toHaveLength(2);
    expect(lastCountFilter()).toEqual({ recipient: 'ada@example.com' });
    expect(lastLimit).toBe(2);

    const byStatus = await repo.findByStatus('FAILED');
    expect(byStatus.pagination.limit).toBe(50);
    expect(lastCountFilter()).toEqual({ status: 'FAILED' });

    const byType = await repo.findByType('WELCOME', { limit: 5, page: 2 });
    expect(byType.pagination).toMatchObject({ page: 2, limit: 5, offset: 5 });
    expect(lastCountFilter()).toEqual({ type: 'WELCOME' });
    expect(lastSkip).toBe(5);

    const pending = await repo.findPending({ limit: 10, page: 1, sort: { createdAt: -1 } });
    expect(pending.total).toBe(2);
    expect(lastCountFilter()).toEqual({ status: 'PENDING' });
    expect(lastSort).toEqual({ createdAt: -1 });
  });

  it('met à jour le statut et les dates d’envoi', async () => {
    updatePayload = notifDoc();
    const updated = await repo.updateStatus(OID, 'FAILED', {
      sentAt,
      deliveredAt,
      failedAt,
      failureReason: 'smtp',
    });
    expect(updated?.id).toBe(OID);
    expect(Object.keys(updatedSet()).sort()).toEqual([
      'deliveredAt',
      'failedAt',
      'failureReason',
      'sentAt',
      'status',
      'updatedAt',
    ]);
    expect(updatedSet()['sentAt']).toEqual(sentAt);
    expect(updatedSet()['deliveredAt']).toEqual(deliveredAt);
    expect(updatedSet()['failedAt']).toEqual(failedAt);
    expect(updatedSet()['failureReason']).toBe('smtp');
    expect(updatedSet()['status']).toBe('FAILED');

    await repo.updateStatus(OID, 'SENT');
    expect(Object.keys(updatedSet()).sort()).toEqual(['status', 'updatedAt']);
    expect(updatedSet()['status']).toBe('SENT');

    await repo.updateStatus(OID, 'EXPIRED', {});
    expect(Object.keys(updatedSet()).sort()).toEqual(['status', 'updatedAt']);
    expect(updatedSet()['status']).toBe('EXPIRED');

    await repo.updateStatus(OID, 'DELIVERED', { failureReason: '' });
    expect(updatedSet()['failureReason']).toBeUndefined();
    expect(updatedSet()['status']).toBe('DELIVERED');

    updatePayload = null;
    expect(await repo.updateStatus(OID, 'FAILED', { failureReason: 'smtp' })).toBeNull();
  });

  it('calcule les statistiques de livraison', async () => {
    const sent = new Date('2026-01-01T00:00:00.000Z');
    const delivered = new Date('2026-01-01T00:00:30.000Z');
    countQueue.push(10, 4, 2);
    arrayQueue.push(
      [{ sentAt: sent, deliveredAt: delivered }, {}],
      [
        { status: 'SENT', channels: [] },
        { status: 'DELIVERED' },
        { status: 'DELIVERED', channels: [{ type: 'EMAIL' }, { type: 'EMAIL' }] },
        { status: 'SENT', channels: [{ type: 'SMS' }] },
        { status: 'FAILED', channels: [{ type: 'PUSH' }] },
        { status: 'PENDING', channels: [{}] },
        { status: 'SENT', channels: [{ type: '' }] },
      ],
    );
    const dayIndex = countDocuments.mock.calls.length;
    const day = await repo.getStats();
    expect(day.totalSent).toBe(10);
    expect(day.deliveryRate).toBe(40);
    expect(day.failureRate).toBe(20);
    expect(day.averageDeliveryTime).toBe(15);
    expect(day.channelBreakdown).toEqual({
      EMAIL: { sent: 2, delivered: 2, failed: 0 },
      SMS: { sent: 1, delivered: 0, failed: 0 },
      PUSH: { sent: 0, delivered: 0, failed: 1 },
      UNKNOWN: { sent: 1, delivered: 0, failed: 0 },
    });
    expect(ageMs(dayIndex)).toBeGreaterThan(23 * HOUR);
    expect(ageMs(dayIndex)).toBeLessThan(25 * HOUR);

    const weekIndex = countDocuments.mock.calls.length;
    const week = await repo.getStats('week');
    expect(week).toMatchObject({
      totalSent: 0,
      deliveryRate: 0,
      failureRate: 0,
      averageDeliveryTime: 0,
      channelBreakdown: {},
    });
    expect(ageMs(weekIndex)).toBeGreaterThan(6 * 24 * HOUR);
    expect(ageMs(weekIndex)).toBeLessThan(8 * 24 * HOUR);

    const monthIndex = countDocuments.mock.calls.length;
    await repo.getStats('month');
    expect(ageMs(monthIndex)).toBeGreaterThan(29 * 24 * HOUR);
    expect(ageMs(monthIndex)).toBeLessThan(31 * 24 * HOUR);

    const fallbackIndex = countDocuments.mock.calls.length;
    const fallback = await repo.getStats('year' as never);
    expect(fallback.totalSent).toBe(0);
    expect(fallback.deliveryRate).toBe(0);
    expect(ageMs(fallbackIndex)).toBeGreaterThan(23 * HOUR);
    expect(ageMs(fallbackIndex)).toBeLessThan(25 * HOUR);
  });
});
