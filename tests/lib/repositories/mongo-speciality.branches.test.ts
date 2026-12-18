// @vitest-environment node
/**
 * Branches de MongoSpecialityRepository avec une collection mockée.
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

import { MongoSpecialityRepository } from '@/repositories/implementations/MongoSpecialityRepository';

const OID = '507f1f77bcf86cd799439011';
const dbError = new Error('base indisponible');

let readDoc: Record<string, unknown> | null = null;
let updatePayload: unknown = null;

function specialityFull() {
  return {
    _id: new ObjectId(OID),
    name: 'Cardiologie',
    description: 'Cœur',
    group: 'Santé',
    isActive: false,
    createdAt: new Date('2026-01-01T00:00:00.000Z'),
    updatedAt: new Date('2026-01-02T00:00:00.000Z'),
  };
}

function specialitySparse() {
  return { _id: new ObjectId(OID) };
}

function cursor() {
  const query: {
    sort: (value: unknown) => typeof query;
    skip: (value: unknown) => typeof query;
    limit: (value: unknown) => typeof query;
    toArray: typeof toArray;
  } = {
    sort: () => query,
    skip: () => query,
    limit: () => query,
    toArray,
  };
  return query;
}

function lastFindFilter(): Record<string, unknown> {
  const call = find.mock.calls.at(-1);
  return (call?.[0] ?? {}) as Record<string, unknown>;
}

function lastFindOneFilter(): Record<string, unknown> {
  const call = findOne.mock.calls.at(-1);
  return (call?.[0] ?? {}) as Record<string, unknown>;
}

function lastCountFilter(): Record<string, unknown> {
  const call = countDocuments.mock.calls.at(-1);
  return (call?.[0] ?? {}) as Record<string, unknown>;
}

describe('MongoSpecialityRepository — branches', () => {
  let repo: MongoSpecialityRepository;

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
    findOne.mockImplementation(async () => readDoc);
    find.mockImplementation(() => cursor());
    toArray.mockResolvedValue([]);
    countDocuments.mockResolvedValue(0);
    insertOne.mockImplementation(async (doc: { _id?: ObjectId }) => ({
      insertedId: doc._id ?? new ObjectId(OID),
    }));
    findOneAndUpdate.mockImplementation(async () => updatePayload);
    deleteOne.mockResolvedValue({ deletedCount: 0 });
    repo = new MongoSpecialityRepository();
  });

  it('mappe une spécialité complète et une spécialité sans champs optionnels', async () => {
    expect(await repo.findById(OID)).toBeNull();
    expect(await repo.findOne({ group: 'Santé' })).toBeNull();
    expect(await repo.findAll()).toEqual([]);
    expect(await repo.count()).toBe(0);
    expect(await repo.exists(OID)).toBe(false);

    readDoc = specialityFull();
    const found = await repo.findById(OID);
    expect(found?._id).toBe(OID);
    expect(found?.name).toBe('Cardiologie');
    expect(found?.description).toBe('Cœur');
    expect(found?.group).toBe('Santé');
    expect(found?.isActive).toBe(false);
    expect(found?.createdAt).toEqual(new Date('2026-01-01T00:00:00.000Z'));
    expect(found?.updatedAt).toEqual(new Date('2026-01-02T00:00:00.000Z'));

    readDoc = specialitySparse();
    const sparse = await repo.findOne({ name: 'absente' });
    expect(sparse?._id).toBe(OID);
    expect(sparse?.name).toBeUndefined();
    expect(sparse?.description).toBeUndefined();
    expect(sparse?.group).toBeUndefined();
    expect(sparse?.isActive).toBe(true);
    expect(sparse?.createdAt).toBeInstanceOf(Date);
    expect(sparse?.updatedAt).toBeInstanceOf(Date);

    toArray.mockResolvedValue([specialityFull(), specialitySparse()]);
    const listed = await repo.findAll({ group: 'Santé' });
    expect(listed[0]?.isActive).toBe(false);
    expect(listed[1]?.isActive).toBe(true);
    expect(lastFindFilter()).toEqual({ group: 'Santé' });
    toArray.mockResolvedValue([]);
    expect(await repo.findAll()).toEqual([]);
    expect(lastFindFilter()).toEqual({});

    countDocuments.mockResolvedValue(2);
    expect(await repo.count({ group: 'Santé' })).toBe(2);
    expect(await repo.exists(OID)).toBe(true);
    countDocuments.mockResolvedValue(0);
    expect(await repo.count()).toBe(0);
    expect(lastCountFilter()).toEqual({});
    expect(await repo.exists(OID)).toBe(false);
  });

  it('crée selon la présence du statut actif et de l’identifiant, met à jour et supprime', async () => {
    readDoc = null;
    await expect(repo.create({ name: 'Cardio', description: 'Cœur', group: 'Santé' })).rejects.toThrow(
      'Failed to create speciality',
    );
    expect(captureException).toHaveBeenCalled();

    readDoc = specialityFull();
    await repo.create({ name: 'Cardio', description: 'Cœur', group: 'Santé', isActive: false, _id: OID });
    const withId = insertOne.mock.calls.at(-1)?.[0] as { isActive: boolean; _id?: ObjectId; name: string };
    expect(withId.isActive).toBe(false);
    expect(withId._id?.toString()).toBe(OID);
    expect(withId.name).toBe('Cardio');

    await repo.create({ name: 'Dermato', description: 'Peau', group: 'Santé', isActive: true });
    const active = insertOne.mock.calls.at(-1)?.[0] as { isActive: boolean; _id?: ObjectId };
    expect(active.isActive).toBe(true);
    expect(active._id).toBeUndefined();

    await repo.create({ name: 'Radio', description: 'Image', group: 'Santé' });
    const defaultActive = insertOne.mock.calls.at(-1)?.[0] as { isActive: boolean; _id?: ObjectId };
    expect(defaultActive.isActive).toBe(true);
    expect(defaultActive._id).toBeUndefined();

    updatePayload = specialityFull();
    expect((await repo.update(OID, {
      _id: OID,
      createdAt: new Date('2026-01-01T00:00:00.000Z'),
      name: 'Nouvelle',
    }))?.name).toBe('Cardiologie');
    const set = (findOneAndUpdate.mock.calls.at(-1)?.[1] as { $set: Record<string, unknown> }).$set;
    expect(set).not.toHaveProperty('_id');
    expect(set).not.toHaveProperty('createdAt');
    expect(set['name']).toBe('Nouvelle');
    expect(set['updatedAt']).toBeInstanceOf(Date);

    updatePayload = { value: specialityFull(), lastErrorObject: { n: 1 } };
    expect(await repo.update(OID, { name: 'Nouvelle' })).toBeTruthy();
    updatePayload = null;
    expect(await repo.update(OID, { name: 'Nouvelle' })).toBeNull();
    updatePayload = { value: null, lastErrorObject: {} };
    expect(await repo.update(OID, { name: 'Nouvelle' })).toBeNull();

    deleteOne.mockResolvedValueOnce({ deletedCount: 1 });
    expect(await repo.delete(OID)).toBe(true);
    deleteOne.mockResolvedValueOnce({ deletedCount: 0 });
    expect(await repo.delete(OID)).toBe(false);
  });

  it('retrouve par nom, par groupe et les spécialités actives', async () => {
    readDoc = specialityFull();
    const byName = await repo.findByName('cardio');
    expect(byName?.name).toBe('Cardiologie');
    expect(lastFindOneFilter()).toEqual({ name: { $regex: 'cardio', $options: 'i' } });
    readDoc = null;
    expect(await repo.findByName('absente')).toBeNull();

    toArray.mockResolvedValue([specialityFull(), specialitySparse()]);
    const byGroup = await repo.findByGroup('Santé');
    expect(byGroup).toHaveLength(2);
    expect(byGroup[0]?.isActive).toBe(false);
    expect(byGroup[1]?.isActive).toBe(true);
    expect(lastFindFilter()).toEqual({ group: 'Santé' });

    toArray.mockResolvedValue([]);
    expect(await repo.findByGroup('Inconnu')).toEqual([]);
    expect(await repo.findActive()).toEqual([]);
    expect(lastFindFilter()).toEqual({ isActive: true });

    toArray.mockResolvedValue([specialityFull()]);
    const active = await repo.findActive();
    expect(active[0]?.name).toBe('Cardiologie');
    expect(lastFindFilter()).toEqual({ isActive: true });
  });

  it('propage un identifiant invalide et les pannes de lecture', async () => {
    await expect(repo.findById('pas-un-id')).rejects.toThrow();
    await expect(repo.update('pas-un-id', { name: 'X' })).rejects.toThrow();
    await expect(repo.delete('pas-un-id')).rejects.toThrow();
    await expect(repo.exists('pas-un-id')).rejects.toThrow();
    await expect(repo.create({ name: 'X', description: 'Y', group: 'Z', _id: 'pas-un-id' })).rejects.toThrow();
    expect(captureException).toHaveBeenCalled();

    findOne.mockRejectedValueOnce(dbError);
    await expect(repo.findOne({ group: 'Santé' })).rejects.toThrow('base indisponible');
    findOne.mockRejectedValueOnce(dbError);
    await expect(repo.findByName('cardio')).rejects.toThrow('base indisponible');
    toArray.mockRejectedValueOnce(dbError);
    await expect(repo.findAll()).rejects.toThrow('base indisponible');
    toArray.mockRejectedValueOnce(dbError);
    await expect(repo.findByGroup('Santé')).rejects.toThrow('base indisponible');
    toArray.mockRejectedValueOnce(dbError);
    await expect(repo.findActive()).rejects.toThrow('base indisponible');
    countDocuments.mockRejectedValueOnce(dbError);
    await expect(repo.count()).rejects.toThrow('base indisponible');
    insertOne.mockRejectedValueOnce(dbError);
    await expect(repo.create({ name: 'X', description: 'Y', group: 'Z' })).rejects.toThrow('base indisponible');
  });
});
