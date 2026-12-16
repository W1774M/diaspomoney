// @vitest-environment node
/**
 * Branches de MongoComplaintRepository avec une collection mockée.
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

import { MongoComplaintRepository } from '@/repositories/implementations/MongoComplaintRepository';

const OID = '507f1f77bcf86cd799439011';
const dbError = new Error('base indisponible');

let readDoc: Record<string, unknown> | null = null;
let looseDoc: Record<string, unknown> | null = null;
let numberDoc: Record<string, unknown> | null = null;
let updatePayload: unknown = null;
let lastSort: unknown = null;
let lastSkip: unknown = null;
let lastLimit: unknown = null;
let lastFindOneOptions: unknown = null;

function complaintDoc(extra: Record<string, unknown> = {}) {
  return {
    _id: new ObjectId(OID),
    id: OID,
    number: 'REC-2026-001',
    title: 'Retard',
    type: 'delay',
    priority: 'high',
    status: 'in_progress',
    description: 'Le prestataire est en retard',
    provider: 'prov-1',
    appointmentId: 'apt-1',
    userId: 'user-1',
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

describe('MongoComplaintRepository — branches', () => {
  let repo: MongoComplaintRepository;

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
    numberDoc = null;
    updatePayload = null;
    lastSort = null;
    lastSkip = null;
    lastLimit = null;
    lastFindOneOptions = null;
    findOne.mockImplementation(async (filter?: Record<string, unknown>, options?: unknown) => {
      lastFindOneOptions = options ?? null;
      if (!filter) return null;
      if ('number' in filter) return numberDoc;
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
    createIndex.mockResolvedValue('complaint_user');
    repo = new MongoComplaintRepository();
  });

  it('mappe le numéro, le rendez-vous et un document absent', async () => {
    expect(await repo.findById(OID)).toBeNull();
    expect(await repo.findOne({ userId: 'absent' })).toBeNull();
    expect(await repo.findAll()).toEqual([]);
    expect(await repo.count()).toBe(0);
    expect(await repo.exists(OID)).toBe(false);

    toArray.mockResolvedValue([
      complaintDoc(),
      { _id: new ObjectId(OID) },
      complaintDoc({ number: '', appointmentId: undefined, bookingId: 'bk-9' }),
      complaintDoc({ bookingId: undefined, appointmentId: 'apt-2', number: 'REC-9' }),
      complaintDoc({ bookingId: 'bk-1', appointmentId: 'apt-1', number: 'REC-1' }),
    ]);
    const rows = await repo.findAll({ status: 'OPEN' });
    expect(rows).toHaveLength(5);

    expect(rows[0]?.number).toBe('REC-2026-001');
    expect(rows[0]?.title).toBe('Retard');
    expect(rows[0]?.type).toBe('DELAY');
    expect(rows[0]?.priority).toBe('HIGH');
    expect(rows[0]?.status).toBe('IN_PROGRESS');
    expect(rows[0]?.appointmentId).toBe('apt-1');
    expect(rows[0]?.bookingId).toBe('apt-1');
    expect(rows[0]?.userId).toBe('user-1');
    expect(rows[0]?.provider).toBe('prov-1');
    expect(rows[0]?.createdAt).toEqual(new Date('2026-01-01T00:00:00.000Z'));

    expect(rows[1]?.id).toBe(OID);
    expect(rows[1]?.number).toBe(OID);
    expect(rows[1]?.title).toBe('');
    expect(rows[1]?.type).toBe('QUALITY');
    expect(rows[1]?.priority).toBe('MEDIUM');
    expect(rows[1]?.status).toBe('OPEN');
    expect(rows[1]?.appointmentId).toBe('');
    expect(rows[1]?.bookingId).toBeUndefined();
    expect(rows[1]?.description).toBe('');
    expect(rows[1]?.provider).toBe('');
    expect(rows[1]?.userId).toBe('');

    expect(rows[2]?.number).toBe(OID);
    expect(rows[2]?.appointmentId).toBe('bk-9');
    expect(rows[2]?.bookingId).toBe('bk-9');

    expect(rows[3]?.number).toBe('REC-9');
    expect(rows[3]?.appointmentId).toBe('apt-2');
    expect(rows[3]?.bookingId).toBe('apt-2');

    expect(rows[4]?.number).toBe('REC-1');
    expect(rows[4]?.appointmentId).toBe('apt-1');
    expect(rows[4]?.bookingId).toBe('bk-1');

    readDoc = complaintDoc();
    expect((await repo.findById(OID))?.title).toBe('Retard');
    looseDoc = complaintDoc({ title: 'Autre' });
    expect((await repo.findOne({ userId: 'user-1' }))?.title).toBe('Autre');

    countDocuments.mockResolvedValueOnce(2);
    expect(await repo.count({ status: 'OPEN' })).toBe(2);
    expect(lastCountFilter()['status']).toBe('OPEN');
    countDocuments.mockResolvedValueOnce(1);
    expect(await repo.exists(OID)).toBe(true);
  });

  it('crée, met à jour et supprime', async () => {
    readDoc = complaintDoc();
    const created = await repo.create({ id: OID, title: 'A', userId: 'u' });
    expect(created.number).toBe('REC-2026-001');
    expect(created.id).toBe(OID);
    const inserted = insertOne.mock.calls.at(-1)?.[0] as { _id: ObjectId; title?: string; userId?: string };
    expect(inserted._id.toString()).toBe(OID);
    expect(inserted.title).toBe('A');
    expect(inserted.userId).toBe('u');

    const generated = await repo.create({ title: 'B' });
    expect(generated.id).toBe(OID);
    const generatedInsert = insertOne.mock.calls.at(-1)?.[0] as { _id: ObjectId; title?: string };
    expect(generatedInsert._id).toBeInstanceOf(ObjectId);
    expect(generatedInsert._id.toString()).not.toBe(OID);
    expect(generatedInsert.title).toBe('B');

    readDoc = null;
    await expect(repo.create({ title: 'C', userId: 'u' })).rejects.toThrow('Failed to create complaint');
    expect(captureException).toHaveBeenCalled();

    updatePayload = complaintDoc();
    expect((await repo.update(OID, { title: 'Nouveau', status: 'OPEN' }))?.title).toBe('Retard');
    expect(lastSet()['title']).toBe('Nouveau');
    expect(lastSet()['status']).toBe('OPEN');
    expect(lastSet()['updatedAt']).toBeInstanceOf(Date);

    updatePayload = { value: complaintDoc({ title: 'Legacy' }), lastErrorObject: { n: 1 } };
    expect((await repo.update(OID, { title: 'Legacy' }))?.title).toBe('Legacy');

    updatePayload = { value: null, lastErrorObject: {} };
    expect(await repo.update(OID, { title: 'vide' })).toBeNull();

    updatePayload = { ok: 1, value: complaintDoc({ title: 'Ok' }) };
    expect((await repo.update(OID, { title: 'Ok' }))?.title).toBe('Ok');

    updatePayload = { ok: 1, value: null };
    expect(await repo.update(OID, { title: 'rien' })).toBeNull();

    updatePayload = null;
    expect(await repo.update(OID, { title: 'absent' })).toBeNull();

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
    await expect(repo.findById('pas-un-id')).rejects.toThrow();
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
    await expect(repo.create({ title: 'x', userId: 'u' })).rejects.toThrow('base indisponible');
    await expect(repo.update('pas-un-id', { title: 'x' })).rejects.toThrow();
    findOneAndUpdate.mockRejectedValueOnce(dbError);
    await expect(repo.update(OID, { title: 'x' })).rejects.toThrow('base indisponible');
    await expect(repo.delete('pas-un-id')).rejects.toThrow();
    deleteOne.mockRejectedValueOnce(dbError);
    await expect(repo.delete(OID)).rejects.toThrow('base indisponible');
    countDocuments.mockRejectedValueOnce(dbError);
    await expect(repo.findWithPagination()).rejects.toThrow('base indisponible');
    findOne.mockRejectedValueOnce(dbError);
    await expect(repo.generateComplaintNumber()).rejects.toThrow('base indisponible');
    await expect(repo.findComplaintsWithFilters(null as never)).rejects.toThrow();
    countDocuments.mockRejectedValueOnce(dbError);
    await expect(repo.findComplaintsWithFilters({ userId: 'u' })).rejects.toThrow('base indisponible');
    expect(captureException).toHaveBeenCalled();
  });

  it('pagine et filtre les réclamations', async () => {
    const from = new Date('2026-01-01T00:00:00.000Z');
    const to = new Date('2026-02-01T00:00:00.000Z');
    countDocuments.mockResolvedValue(100);
    toArray.mockResolvedValue([complaintDoc()]);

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
    expect(defaults.data[0]?.number).toBe('REC-2026-001');
    expect(lastSort).toEqual({ createdAt: -1 });
    expect(lastCountFilter()).toEqual({});

    const window = await repo.findWithPagination({ status: 'OPEN' }, { limit: 10, offset: 20 } as never);
    expect(window.pagination.page).toBe(3);
    expect(window.pagination.hasNext).toBe(true);
    expect(window.pagination.hasPrev).toBe(true);
    expect(lastSkip).toBe(20);
    expect(lastLimit).toBe(10);
    expect(lastCountFilter()['status']).toBe('OPEN');

    countDocuments.mockResolvedValue(5);
    const small = await repo.findWithPagination({ status: 'OPEN' }, { limit: 10, offset: 0, page: 1 });
    expect(small.pagination.hasNext).toBe(false);
    expect(small.pagination.hasPrev).toBe(false);
    expect(small.total).toBe(5);

    const forced = await repo.findWithPagination({}, { limit: 10, page: 5, offset: 0 });
    expect(forced.pagination.page).toBe(5);
    expect(lastSkip).toBe(0);

    await repo.findWithPagination(undefined, { limit: 0, page: 0 } as never);
    expect(lastLimit).toBe(50);

    await repo.findWithPagination({}, { limit: 10, page: 1, sort: { title: 1 } });
    expect(lastSort).toEqual({ title: 1 });

    await repo.findByUser('user-9');
    expect(lastCountFilter()).toEqual({ userId: 'user-9' });
    expect(lastLimit).toBe(50);

    await repo.findByUser('user-9', { limit: 2, page: 1 });
    expect(lastLimit).toBe(2);

    await repo.findByProvider('prov');
    expect(lastCountFilter()).toEqual({ provider: 'prov' });

    await repo.findByStatus('RESOLVED', { limit: 3, offset: 3 } as never);
    expect(lastCountFilter()).toEqual({ status: 'RESOLVED' });
    expect(lastSkip).toBe(3);

    countDocuments.mockResolvedValue(40);
    const filtered = await repo.findComplaintsWithFilters(
      {
        userId: 'u',
        provider: 'p',
        appointmentId: 'a',
        type: 'DELAY',
        priority: 'HIGH',
        status: 'OPEN',
        dateFrom: from,
        dateTo: to,
      },
      { limit: 10, page: 2, offset: 10, sort: { priority: 1 } },
    );
    expect(filtered.pagination.page).toBe(2);
    expect(filtered.pagination.hasPrev).toBe(true);
    expect(filtered.pagination.hasNext).toBe(true);
    expect(lastSort).toEqual({ priority: 1 });
    expect(lastSkip).toBe(10);
    const both = lastCountFilter();
    expect(both['userId']).toBe('u');
    expect(both['provider']).toBe('p');
    expect(both['appointmentId']).toBe('a');
    expect(both['type']).toBe('DELAY');
    expect(both['priority']).toBe('HIGH');
    expect(both['status']).toBe('OPEN');
    expect(both['createdAt']).toEqual({ $gte: from, $lte: to });

    await repo.findComplaintsWithFilters({ dateFrom: from });
    expect(lastCountFilter()['createdAt']).toEqual({ $gte: from });
    await repo.findComplaintsWithFilters({ dateTo: to });
    expect(lastCountFilter()['createdAt']).toEqual({ $lte: to });
    await repo.findComplaintsWithFilters({});
    expect(lastCountFilter()).toEqual({});
    expect(lastLimit).toBe(50);
    expect(lastSort).toEqual({ createdAt: -1 });

    await repo.findComplaintsWithFilters({}, { page: 2 } as never);
    expect(lastSkip).toBe(0);
    expect(lastLimit).toBe(50);

    await repo.findComplaintsWithFilters({}, { limit: 5, offset: 3, page: 9 });
    expect(lastSkip).toBe(3);
    expect(lastLimit).toBe(5);

    await repo.findComplaintsWithFilters({ userId: '', provider: '' });
    expect(lastCountFilter()).toEqual({});
  });

  it('numérote les réclamations', async () => {
    const year = new Date().getFullYear();
    expect(await repo.generateComplaintNumber()).toBe(`REC-${year}-001`);
    expect(lastFindOneOptions).toEqual({ sort: { number: -1 } });

    numberDoc = { amount: 1 };
    expect(await repo.generateComplaintNumber()).toBe(`REC-${year}-001`);

    numberDoc = { number: '' };
    expect(await repo.generateComplaintNumber()).toBe(`REC-${year}-001`);

    numberDoc = { number: `REC-${year}-041` };
    expect(await repo.generateComplaintNumber()).toBe(`REC-${year}-042`);

    numberDoc = { number: `REC-${year}-7` };
    expect(await repo.generateComplaintNumber()).toBe(`REC-${year}-008`);

    numberDoc = { number: `REC-${year}-abc` };
    expect(await repo.generateComplaintNumber()).toBe(`REC-${year}-NaN`);
  });
});
