// @vitest-environment node
/**
 * Branches de MongoPrescriptionRepository : filtres, pagination,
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

import { MongoPrescriptionRepository } from '@/repositories/implementations/MongoPrescriptionRepository';

const OID = '507f1f77bcf86cd799439011';
const dbError = new Error('base indisponible');
const fixed = new Date('2026-01-15T00:00:00.000Z');
const later = new Date('2026-06-01T00:00:00.000Z');

let readDoc: Record<string, unknown> | null = null;
let echoInsert = true;
let updateResult: unknown = null;
let deletedCount = 0;
let lastSort: unknown = null;
let lastSkip: unknown = null;
let lastLimit: unknown = null;

function prescriptionDoc(extra: Record<string, unknown> = {}) {
  return {
    _id: new ObjectId(OID),
    id: OID,
    appointmentId: 'appt-1',
    medications: [{ name: 'Amoxicilline', dosage: '500mg' }],
    instructions: 'Après le repas',
    validUntil: later,
    issuedAt: fixed,
    issuedBy: 'dr-1',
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

describe('MongoPrescriptionRepository — branches', () => {
  let repo: MongoPrescriptionRepository;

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
    findOneAndUpdate.mockImplementation(async () => updateResult);
    deleteOne.mockImplementation(async () => ({ deletedCount }));
    repo = new MongoPrescriptionRepository();
  });

  it('lit une ordonnance complète, une ordonnance minimale, ou rien', async () => {
    expect(await repo.findById(OID)).toBeNull();
    expect(await repo.findOne({ appointmentId: 'absent' })).toBeNull();

    readDoc = prescriptionDoc();
    const full = await repo.findById(OID);
    expect(full).toMatchObject({
      id: OID,
      appointmentId: 'appt-1',
      instructions: 'Après le repas',
      issuedBy: 'dr-1',
      medications: [{ name: 'Amoxicilline', dosage: '500mg' }],
    });
    expect(full?.createdAt).toEqual(fixed);
    expect(full?.updatedAt).toEqual(later);

    readDoc = { id: 'seul', updatedAt: later };
    const byId = await repo.findOne({ issuedBy: 'dr-1' });
    expect(byId?.id).toBe('seul');
    expect(byId?.medications).toEqual([]);
    expect(byId?.updatedAt).toEqual(later);

    readDoc = {};
    const bare = await repo.findById(OID);
    expect(bare?.id).toBe('');
    expect(bare?.medications).toEqual([]);
    expect(bare?.updatedAt).toEqual(bare?.createdAt);

    toArray.mockResolvedValueOnce([prescriptionDoc(), { id: 'seul' }, {}]);
    const listed = await repo.findAll({ appointmentId: 'appt-1' });
    expect(listed.map((item) => item.id)).toEqual([OID, 'seul', '']);
    expect(await repo.findAll()).toEqual([]);

    expect(await repo.count()).toBe(0);
    countDocuments.mockResolvedValueOnce(4);
    expect(await repo.count({ issuedBy: 'dr-1' })).toBe(4);
    countDocuments.mockResolvedValueOnce(1);
    expect(await repo.exists(OID)).toBe(true);
    countDocuments.mockResolvedValueOnce(0);
    expect(await repo.exists(OID)).toBe(false);
  });

  it('crée avec ou sans identifiant, et échoue si la relecture est vide', async () => {
    const created = await repo.create({
      id: OID,
      appointmentId: 'appt-1',
      medications: [{ name: 'Ibuprofène', dosage: '200mg', frequency: '3', duration: '5j' }],
      issuedBy: 'dr-1',
    });
    expect(created.id).toBe(OID);
    expect(created.appointmentId).toBe('appt-1');
    expect(created.medications).toEqual([{ name: 'Ibuprofène', dosage: '200mg', frequency: '3', duration: '5j' }]);

    readDoc = null;
    const fresh = await repo.create({ appointmentId: 'appt-2' });
    expect(fresh.id).toMatch(/^[a-f0-9]{24}$/);
    expect(fresh.appointmentId).toBe('appt-2');
    expect(fresh.medications).toEqual([]);

    readDoc = null;
    echoInsert = false;
    await expect(repo.create({ appointmentId: 'appt-3' })).rejects.toThrow('Failed to create prescription');
    expect(captureException).toHaveBeenCalled();
  });

  it('met à jour ou signale l’absence, et supprime selon le nombre retiré', async () => {
    updateResult = null;
    expect(await repo.update(OID, { instructions: 'stop' })).toBeNull();

    updateResult = prescriptionDoc({ instructions: 'stop' });
    expect((await repo.update(OID, { instructions: 'stop' }))?.instructions).toBe('stop');

    updateResult = { value: null, ok: 1, lastErrorObject: { n: 0 } };
    expect(await repo.update(OID, { instructions: 'vide' })).toBeNull();

    deletedCount = 0;
    expect(await repo.delete(OID)).toBe(false);
    deletedCount = 2;
    expect(await repo.delete(OID)).toBe(true);
  });

  it('pagine avec le tri par défaut ou un tri fourni', async () => {
    countDocuments.mockResolvedValue(100);
    toArray.mockResolvedValue([prescriptionDoc()]);

    const defaults = await repo.findWithPagination();
    expect(defaults.pagination).toMatchObject({
      page: 1,
      limit: 50,
      pages: 2,
      offset: 0,
      hasNext: true,
      hasPrev: false,
    });
    expect(lastSort).toEqual({ issuedAt: -1 });
    expect(defaults.data[0]?.id).toBe(OID);

    const window = await repo.findWithPagination(
      { issuedBy: 'dr-1' },
      { limit: 10, page: 0, offset: 30, sort: { issuedAt: 1 } },
    );
    expect(window.pagination).toMatchObject({ page: 4, limit: 10, hasNext: true, hasPrev: true });
    expect(lastSort).toEqual({ issuedAt: 1 });
    expect(lastCountFilter()).toEqual({ issuedBy: 'dr-1' });

    countDocuments.mockResolvedValue(3);
    const small = await repo.findWithPagination(undefined, { limit: 0, page: 0, offset: 0 });
    expect(small.pagination).toMatchObject({ page: 1, limit: 50, hasNext: false, hasPrev: false, total: 3 });
    expect(lastCountFilter()).toEqual({});

    const forced = await repo.findWithPagination({}, { limit: 20, page: 2, offset: 0 });
    expect(forced.pagination.page).toBe(2);
    expect(forced.pagination.hasNext).toBe(false);
  });

  it('filtre par rendez-vous, prescripteur, validité et bornes', async () => {
    countDocuments.mockResolvedValue(12);
    toArray.mockResolvedValue([prescriptionDoc()]);

    const byAppointment = await repo.findByAppointment('appt-9');
    expect(byAppointment.data).toHaveLength(1);
    expect(lastCountFilter()).toEqual({ appointmentId: 'appt-9' });
    expect(lastSort).toEqual({ issuedAt: -1 });

    await repo.findByAppointment('appt-9', { limit: 2, page: 1, offset: 2, sort: { createdAt: 1 } });
    expect(lastLimit).toBe(2);
    expect(lastSkip).toBe(2);
    expect(lastSort).toEqual({ createdAt: 1 });

    await repo.findByIssuer('dr-9');
    expect(lastCountFilter()).toEqual({ issuedBy: 'dr-9' });
    await repo.findByIssuer('dr-9', { limit: 4, page: 1, sort: { issuedBy: 1 } });
    expect(lastSort).toEqual({ issuedBy: 1 });

    await repo.findValid();
    expect(lastCountFilter()['validUntil']).toEqual({ $gte: expect.any(Date) });
    await repo.findValid({ limit: 5, page: 2, offset: 5 });
    expect(lastLimit).toBe(5);
    expect(lastSkip).toBe(5);

    await repo.findExpired();
    expect(lastCountFilter()['validUntil']).toEqual({ $lt: expect.any(Date) });
    await repo.findExpired({ limit: 1, page: 1, offset: 0, sort: { validUntil: -1 } });
    expect(lastSort).toEqual({ validUntil: -1 });

    await repo.findPrescriptionsWithFilters({
      appointmentId: 'appt-1',
      issuedBy: 'dr-1',
      validUntilFrom: fixed,
      validUntilTo: later,
      issuedAtFrom: fixed,
      issuedAtTo: later,
    }, { limit: 8, page: 1, offset: 0, sort: { issuedAt: 1 } });
    expect(lastCountFilter()).toEqual({
      appointmentId: 'appt-1',
      issuedBy: 'dr-1',
      validUntil: { $gte: fixed, $lte: later },
      issuedAt: { $gte: fixed, $lte: later },
    });

    await repo.findPrescriptionsWithFilters({ validUntilFrom: fixed });
    expect(lastCountFilter()['validUntil']).toEqual({ $gte: fixed });
    await repo.findPrescriptionsWithFilters({ validUntilTo: later });
    expect(lastCountFilter()['validUntil']).toEqual({ $lte: later });
    await repo.findPrescriptionsWithFilters({ issuedAtFrom: fixed });
    expect(lastCountFilter()['issuedAt']).toEqual({ $gte: fixed });
    await repo.findPrescriptionsWithFilters({ issuedAtTo: later });
    expect(lastCountFilter()['issuedAt']).toEqual({ $lte: later });
    await repo.findPrescriptionsWithFilters({ appointmentId: 'appt-2' });
    expect(lastCountFilter()).toEqual({ appointmentId: 'appt-2' });
    await repo.findPrescriptionsWithFilters({ issuedBy: 'dr-2' });
    expect(lastCountFilter()).toEqual({ issuedBy: 'dr-2' });
    await repo.findPrescriptionsWithFilters({});
    expect(lastCountFilter()).toEqual({});
    expect(lastLimit).toBe(50);
  });

  it('propage les erreurs Mongo', async () => {
    await expect(repo.findById('pas-un-id')).rejects.toThrow();
    findOne.mockRejectedValueOnce(dbError);
    await expect(repo.findById(OID)).rejects.toBe(dbError);
    toArray.mockRejectedValueOnce(dbError);
    await expect(repo.findAll({ appointmentId: 'a' })).rejects.toBe(dbError);
    findOne.mockRejectedValueOnce(dbError);
    await expect(repo.findOne({ appointmentId: 'a' })).rejects.toBe(dbError);
    insertOne.mockRejectedValueOnce(dbError);
    await expect(repo.create({ appointmentId: 'a' })).rejects.toBe(dbError);
    findOneAndUpdate.mockRejectedValueOnce(dbError);
    await expect(repo.update(OID, { instructions: 'x' })).rejects.toBe(dbError);
    deleteOne.mockRejectedValueOnce(dbError);
    await expect(repo.delete(OID)).rejects.toBe(dbError);
    countDocuments.mockRejectedValueOnce(dbError);
    await expect(repo.count({ issuedBy: 'dr' })).rejects.toBe(dbError);
    countDocuments.mockRejectedValueOnce(dbError);
    await expect(repo.exists(OID)).rejects.toBe(dbError);
    countDocuments.mockRejectedValueOnce(dbError);
    await expect(repo.findWithPagination({ issuedBy: 'dr' })).rejects.toBe(dbError);
    countDocuments.mockRejectedValueOnce(dbError);
    await expect(repo.findByAppointment('appt')).rejects.toBe(dbError);
    countDocuments.mockRejectedValueOnce(dbError);
    await expect(repo.findByIssuer('dr')).rejects.toBe(dbError);
    countDocuments.mockRejectedValueOnce(dbError);
    await expect(repo.findValid()).rejects.toBe(dbError);
    countDocuments.mockRejectedValueOnce(dbError);
    await expect(repo.findExpired()).rejects.toBe(dbError);
    countDocuments.mockRejectedValueOnce(dbError);
    await expect(repo.findPrescriptionsWithFilters({ appointmentId: 'a' })).rejects.toBe(dbError);
    expect(captureException).toHaveBeenCalled();
  });
});
