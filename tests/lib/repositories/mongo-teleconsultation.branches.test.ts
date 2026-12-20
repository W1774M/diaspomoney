// @vitest-environment node
/**
 * Branches de MongoTeleconsultationRepository : filtres, pagination,
 * statuts, fin de séance, et les deux côtés des || / ??.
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

import { MongoTeleconsultationRepository } from '@/repositories/implementations/MongoTeleconsultationRepository';

const OID = '507f1f77bcf86cd799439011';
const dbError = new Error('base indisponible');
const fixed = new Date('2026-01-15T10:00:00.000Z');
const later = new Date('2026-01-15T10:30:00.000Z');

let readDoc: Record<string, unknown> | null = null;
let echoInsert = true;
let updateResult: unknown = null;
let deletedCount = 0;
let lastSort: unknown = null;
let lastSkip: unknown = null;
let lastLimit: unknown = null;

function sessionDoc(extra: Record<string, unknown> = {}) {
  return {
    _id: new ObjectId(OID),
    id: OID,
    appointmentId: 'appt-1',
    roomUrl: 'https://room.test/1',
    accessToken: 'tok',
    status: 'active',
    startedAt: fixed,
    endedAt: later,
    duration: 30,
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

describe('MongoTeleconsultationRepository — branches', () => {
  let repo: MongoTeleconsultationRepository;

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
    echoInsert = true;
    updateResult = null;
    deletedCount = 0;
    lastSort = null;
    lastSkip = null;
    lastLimit = null;
    findOne.mockImplementation(async () => readDoc);
    find.mockImplementation(() => cursor());
    toArray.mockResolvedValue([]);
    countDocuments.mockResolvedValue(0);
    insertOne.mockImplementation(async (doc: { _id?: ObjectId }) => {
      if (echoInsert) readDoc = { ...doc };
      return { insertedId: doc._id ?? new ObjectId(OID) };
    });
    findOneAndUpdate.mockImplementation(async (_filter: unknown, update: { $set: Record<string, unknown> }) => {
      if (updateResult === 'ECHO') return { ...(readDoc ?? {}), ...update.$set, _id: (readDoc?.['_id'] as ObjectId) ?? new ObjectId(OID) };
      return updateResult;
    });
    deleteOne.mockImplementation(async () => ({ deletedCount }));
    repo = new MongoTeleconsultationRepository();
  });

  it('traduit les statuts connus, inconnus et absents', async () => {
    expect(await repo.findById(OID)).toBeNull();
    expect(await repo.findOne({ appointmentId: 'absent' })).toBeNull();

    toArray.mockResolvedValueOnce([
      sessionDoc({ status: 'waiting' }),
      sessionDoc({ status: 'ACTIVE' }),
      sessionDoc({ status: 'ended' }),
      sessionDoc({ status: 'PAUSED', _id: undefined, id: 'seul' }),
      sessionDoc({ status: '', _id: undefined, id: undefined, createdAt: undefined, updatedAt: later }),
      {},
    ]);
    const rows = await repo.findAll({ status: 'ACTIVE' });
    expect(rows.map((row) => row.status)).toEqual(['WAITING', 'ACTIVE', 'ENDED', 'PAUSED', 'WAITING', 'WAITING']);
    expect(rows[3]?.id).toBe('seul');
    expect(rows[4]?.updatedAt).toEqual(later);
    expect(rows[5]?.id).toBe('');
    expect(rows[5]?.updatedAt).toEqual(rows[5]?.createdAt);

    readDoc = sessionDoc();
    const one = await repo.findOne({ appointmentId: 'appt-1' });
    expect(one?.status).toBe('ACTIVE');
    expect(one?.roomUrl).toBe('https://room.test/1');
    expect(await repo.findAll()).toEqual([]);
    expect(await repo.count()).toBe(0);
    countDocuments.mockResolvedValueOnce(3);
    expect(await repo.count({ status: 'ACTIVE' })).toBe(3);
    countDocuments.mockResolvedValueOnce(1);
    expect(await repo.exists(OID)).toBe(true);
    countDocuments.mockResolvedValueOnce(0);
    expect(await repo.exists(OID)).toBe(false);
  });

  it('crée avec ou sans identifiant, et échoue si la relecture est vide', async () => {
    const created = await repo.create({
      id: OID,
      appointmentId: 'appt-1',
      status: 'WAITING',
      roomUrl: 'https://room.test/1',
    });
    expect(created.id).toBe(OID);
    expect(created.status).toBe('WAITING');

    readDoc = null;
    const fresh = await repo.create({ appointmentId: 'appt-2', status: 'WAITING' });
    expect(fresh.id).toMatch(/^[a-f0-9]{24}$/);
    expect(fresh.status).toBe('WAITING');

    readDoc = null;
    echoInsert = false;
    await expect(repo.create({ appointmentId: 'appt-3' })).rejects.toThrow('Failed to create teleconsultation');
  });

  it('met à jour, change le statut, et supprime', async () => {
    updateResult = null;
    expect(await repo.update(OID, { status: 'ENDED' })).toBeNull();
    expect(await repo.updateStatus(OID, 'ENDED')).toBe(false);

    updateResult = sessionDoc({ status: 'ENDED' });
    expect((await repo.update(OID, { status: 'ENDED' }))?.status).toBe('ENDED');
    expect(await repo.updateStatus(OID, 'ACTIVE')).toBe(true);

    updateResult = { value: null, ok: 1, lastErrorObject: { n: 0 } };
    expect(await repo.update(OID, { status: 'WAITING' })).toBeNull();

    deletedCount = 0;
    expect(await repo.delete(OID)).toBe(false);
    deletedCount = 1;
    expect(await repo.delete(OID)).toBe(true);
  });

  it('termine une séance commencée, ou renvoie null sinon', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(later);

    expect(await repo.endTeleconsultation(OID)).toBeNull();

    readDoc = sessionDoc({ startedAt: undefined });
    expect(await repo.endTeleconsultation(OID)).toBeNull();

    readDoc = sessionDoc({ startedAt: fixed });
    updateResult = null;
    expect(await repo.endTeleconsultation(OID)).toBeNull();

    updateResult = 'ECHO';
    const ended = await repo.endTeleconsultation(OID);
    expect(ended?.status).toBe('ENDED');
    expect(ended?.duration).toBe(30);
    expect(lastSet()).toMatchObject({ status: 'ENDED', duration: 30, endedAt: later });

    vi.useRealTimers();
  });

  it('pagine avec le tri par défaut ou un tri fourni', async () => {
    countDocuments.mockResolvedValue(100);
    toArray.mockResolvedValue([sessionDoc()]);

    const defaults = await repo.findWithPagination();
    expect(defaults.pagination).toMatchObject({
      page: 1,
      limit: 50,
      hasNext: true,
      hasPrev: false,
      pages: 2,
    });
    expect(lastSort).toEqual({ createdAt: -1 });

    const window = await repo.findWithPagination(
      { status: 'ACTIVE' },
      { limit: 10, page: 0, offset: 30, sort: { createdAt: 1 } },
    );
    expect(window.pagination).toMatchObject({ page: 4, limit: 10, hasNext: true, hasPrev: true });
    expect(lastSort).toEqual({ createdAt: 1 });
    expect(lastCountFilter()).toEqual({ status: 'ACTIVE' });

    countDocuments.mockResolvedValue(2);
    const small = await repo.findWithPagination(undefined, { limit: 0, page: 0, offset: 0 });
    expect(small.pagination).toMatchObject({ page: 1, limit: 50, hasNext: false, hasPrev: false });
    expect(lastCountFilter()).toEqual({});

    const forced = await repo.findWithPagination({}, { limit: 25, page: 3, offset: 0 });
    expect(forced.pagination.page).toBe(3);
    expect(forced.pagination.hasPrev).toBe(false);
  });

  it('filtre par rendez-vous, statut, séances actives et dates', async () => {
    countDocuments.mockResolvedValue(20);
    toArray.mockResolvedValue([sessionDoc()]);

    await repo.findByAppointment('appt-9');
    expect(lastCountFilter()).toEqual({ appointmentId: 'appt-9' });
    expect(lastSort).toEqual({ createdAt: -1 });
    await repo.findByAppointment('appt-9', { limit: 2, page: 1, offset: 2, sort: { status: 1 } });
    expect(lastLimit).toBe(2);
    expect(lastSkip).toBe(2);
    expect(lastSort).toEqual({ status: 1 });

    await repo.findByStatus('WAITING');
    expect(lastCountFilter()).toEqual({ status: 'WAITING' });
    await repo.findByStatus('ENDED', { limit: 3, page: 1, sort: { endedAt: -1 } });
    expect(lastSort).toEqual({ endedAt: -1 });

    await repo.findActive();
    expect(lastCountFilter()).toEqual({ status: { $in: ['WAITING', 'ACTIVE'] } });
    await repo.findActive({ limit: 6, page: 1, offset: 6 });
    expect(lastLimit).toBe(6);
    expect(lastSkip).toBe(6);

    await repo.findTeleconsultationsWithFilters({
      appointmentId: 'appt-1',
      status: 'ACTIVE',
      dateFrom: fixed,
      dateTo: later,
    }, { limit: 4, page: 1, offset: 0, sort: { createdAt: 1 } });
    expect(lastCountFilter()).toEqual({
      appointmentId: 'appt-1',
      status: 'ACTIVE',
      createdAt: { $gte: fixed, $lte: later },
    });
    await repo.findTeleconsultationsWithFilters({ dateFrom: fixed });
    expect(lastCountFilter()['createdAt']).toEqual({ $gte: fixed });
    await repo.findTeleconsultationsWithFilters({ dateTo: later });
    expect(lastCountFilter()['createdAt']).toEqual({ $lte: later });
    await repo.findTeleconsultationsWithFilters({ appointmentId: 'appt-2' });
    expect(lastCountFilter()).toEqual({ appointmentId: 'appt-2' });
    await repo.findTeleconsultationsWithFilters({ status: 'ENDED' });
    expect(lastCountFilter()).toEqual({ status: 'ENDED' });
    await repo.findTeleconsultationsWithFilters({});
    expect(lastCountFilter()).toEqual({});
    expect(lastLimit).toBe(50);
  });

  it('propage les erreurs Mongo', async () => {
    await expect(repo.findById('pas-un-id')).rejects.toThrow();
    findOne.mockRejectedValueOnce(dbError);
    await expect(repo.findById(OID)).rejects.toBe(dbError);
    toArray.mockRejectedValueOnce(dbError);
    await expect(repo.findAll()).rejects.toBe(dbError);
    findOne.mockRejectedValueOnce(dbError);
    await expect(repo.findOne({ status: 'ACTIVE' })).rejects.toBe(dbError);
    insertOne.mockRejectedValueOnce(dbError);
    await expect(repo.create({ appointmentId: 'a' })).rejects.toBe(dbError);
    findOneAndUpdate.mockRejectedValueOnce(dbError);
    await expect(repo.update(OID, { status: 'ENDED' })).rejects.toBe(dbError);
    deleteOne.mockRejectedValueOnce(dbError);
    await expect(repo.delete(OID)).rejects.toBe(dbError);
    countDocuments.mockRejectedValueOnce(dbError);
    await expect(repo.count()).rejects.toBe(dbError);
    countDocuments.mockRejectedValueOnce(dbError);
    await expect(repo.exists(OID)).rejects.toBe(dbError);
    countDocuments.mockRejectedValueOnce(dbError);
    await expect(repo.findWithPagination()).rejects.toBe(dbError);
    countDocuments.mockRejectedValueOnce(dbError);
    await expect(repo.findByAppointment('a')).rejects.toBe(dbError);
    countDocuments.mockRejectedValueOnce(dbError);
    await expect(repo.findByStatus('ACTIVE')).rejects.toBe(dbError);
    countDocuments.mockRejectedValueOnce(dbError);
    await expect(repo.findActive()).rejects.toBe(dbError);
    findOneAndUpdate.mockRejectedValueOnce(dbError);
    await expect(repo.updateStatus(OID, 'ENDED')).rejects.toBe(dbError);
    findOne.mockRejectedValueOnce(dbError);
    await expect(repo.endTeleconsultation(OID)).rejects.toBe(dbError);
    countDocuments.mockRejectedValueOnce(dbError);
    await expect(repo.findTeleconsultationsWithFilters({ status: 'WAITING' })).rejects.toBe(dbError);
    expect(captureException).toHaveBeenCalled();
  });
});
