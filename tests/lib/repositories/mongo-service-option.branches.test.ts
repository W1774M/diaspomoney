// @vitest-environment node
/**
 * Branches de MongoServiceOptionRepository avec une collection mockée.
 * Le constructeur n'accepte pas de client : on remplace mongoClient.
 */
import { ObjectId } from 'mongodb';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const {
  findOne,
  find,
  insertOne,
  updateOne,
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
    updateOne: vi.fn(),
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
        updateOne,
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

import { MongoServiceOptionRepository } from '@/repositories/implementations/MongoServiceOptionRepository';

const OID = '507f1f77bcf86cd799439011';
const dbError = new Error('base indisponible');

let customDoc: Record<string, unknown> | null = null;
let objectDoc: Record<string, unknown> | null = null;
let customCount = 0;
let objectCount = 0;
let plainCount = 0;
let customMatched = 0;
let objectMatched = 0;
let customDeleted = 0;
let objectDeleted = 0;
let customFindThrows = false;
let objectFindThrows = false;
let objectUpdateThrows = false;
let objectCountThrows = false;
let objectDeleteThrows = false;

function optionFull() {
  return {
    _id: new ObjectId(OID),
    id: 'opt-radio',
    category: 'HEALTH',
    label: 'Radio',
    description: 'Examen',
    price: 25,
    optional: false,
    isActive: false,
    metadata: { unit: 'scan' },
    associatedServices: ['svc-1'],
    createdAt: new Date('2026-01-01T00:00:00.000Z'),
    updatedAt: new Date('2026-01-02T00:00:00.000Z'),
  };
}

function optionSparse() {
  return {
    _id: new ObjectId(OID),
    label: 'Radio',
    description: 'Examen',
    price: 0,
  };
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

function lastCountFilter(): Record<string, unknown> {
  const call = countDocuments.mock.calls.at(-1);
  return (call?.[0] ?? {}) as Record<string, unknown>;
}

describe('MongoServiceOptionRepository — branches', () => {
  let repo: MongoServiceOptionRepository;

  beforeEach(() => {
    findOne.mockReset();
    find.mockReset();
    insertOne.mockReset();
    updateOne.mockReset();
    deleteOne.mockReset();
    countDocuments.mockReset();
    toArray.mockReset();
    captureException.mockReset();
    customDoc = null;
    objectDoc = null;
    customCount = 0;
    objectCount = 0;
    plainCount = 0;
    customMatched = 0;
    objectMatched = 0;
    customDeleted = 0;
    objectDeleted = 0;
    customFindThrows = false;
    objectFindThrows = false;
    objectUpdateThrows = false;
    objectCountThrows = false;
    objectDeleteThrows = false;
    findOne.mockImplementation(async (filter: Record<string, unknown> = {}) => {
      if ('_id' in filter) {
        if (objectFindThrows) throw dbError;
        return objectDoc;
      }
      if (customFindThrows) throw dbError;
      return customDoc;
    });
    find.mockImplementation(() => cursor());
    toArray.mockResolvedValue([]);
    insertOne.mockImplementation(async (doc: { _id?: ObjectId }) => ({
      insertedId: doc._id ?? new ObjectId(OID),
    }));
    updateOne.mockImplementation(async (filter: Record<string, unknown>) => {
      if ('_id' in filter) {
        if (objectUpdateThrows) throw dbError;
        return { matchedCount: objectMatched, modifiedCount: objectMatched };
      }
      return { matchedCount: customMatched, modifiedCount: customMatched };
    });
    deleteOne.mockImplementation(async (filter: Record<string, unknown>) => {
      if ('_id' in filter) {
        if (objectDeleteThrows) throw dbError;
        return { deletedCount: objectDeleted };
      }
      return { deletedCount: customDeleted };
    });
    countDocuments.mockImplementation(async (filter: Record<string, unknown> = {}) => {
      if ('_id' in filter) {
        if (objectCountThrows) throw dbError;
        return objectCount;
      }
      if ('id' in filter) return customCount;
      return plainCount;
    });
    repo = new MongoServiceOptionRepository();
  });

  it('mappe une option complète et une option sans champs optionnels', async () => {
    expect(await repo.findById(OID)).toBeNull();
    expect(await repo.findById('pas-un-id')).toBeNull();
    expect(await repo.findByCustomId('opt-radio')).toBeNull();
    expect(await repo.findOne({ label: 'absent' })).toBeNull();
    expect(await repo.findAll()).toEqual([]);
    expect(find.mock.calls.at(-1)?.[0]).toEqual({});

    findOne.mockClear();
    customDoc = optionFull();
    const custom = await repo.findById('opt-radio');
    expect(custom?.id).toBe('opt-radio');
    expect(custom?.category).toBe('HEALTH');
    expect(custom?.label).toBe('Radio');
    expect(custom?.description).toBe('Examen');
    expect(custom?.price).toBe(25);
    expect(custom?.optional).toBe(false);
    expect(custom?.isActive).toBe(false);
    expect(custom?.metadata).toEqual({ unit: 'scan' });
    expect(custom?.associatedServices).toEqual(['svc-1']);
    expect(custom?.createdAt).toEqual(new Date('2026-01-01T00:00:00.000Z'));
    expect(custom?.updatedAt).toEqual(new Date('2026-01-02T00:00:00.000Z'));
    expect(findOne).toHaveBeenCalledTimes(1);
    expect((await repo.findByCustomId('opt-radio'))?.optional).toBe(false);

    findOne.mockClear();
    customDoc = null;
    objectDoc = optionSparse();
    const byObject = await repo.findById(OID);
    expect(byObject?.id).toBe(OID);
    expect(byObject?.category).toBeUndefined();
    expect(byObject?.optional).toBe(true);
    expect(byObject?.isActive).toBe(true);
    expect(byObject?.metadata).toEqual({});
    expect(byObject?.associatedServices).toEqual([]);
    expect(byObject?.createdAt).toBeInstanceOf(Date);
    expect(byObject?.updatedAt).toBeInstanceOf(Date);
    expect(findOne).toHaveBeenCalledTimes(2);

    customDoc = { ...optionSparse(), category: '' };
    expect((await repo.findByCustomId('opt-radio'))?.category).toBeUndefined();

    captureException.mockClear();
    customDoc = null;
    objectFindThrows = true;
    expect(await repo.findById(OID)).toBeNull();
    expect(captureException).not.toHaveBeenCalled();
    objectFindThrows = false;

    toArray.mockResolvedValue([optionFull(), optionSparse()]);
    const listed = await repo.findAll({ category: 'HEALTH' });
    expect(listed[0]?.optional).toBe(false);
    expect(listed[1]?.optional).toBe(true);
    expect(lastFindFilter()).toEqual({ category: 'HEALTH' });
  });

  it('crée avec ou sans identifiant', async () => {
    objectDoc = optionFull();
    const created = await repo.create({
      _id: OID,
      id: 'opt-radio',
      category: 'HEALTH',
      label: 'Radio',
      description: 'Examen',
      price: 25,
      optional: false,
      isActive: false,
    });
    expect(created.id).toBe('opt-radio');
    const inserted = insertOne.mock.calls.at(-1)?.[0] as { _id: ObjectId };
    expect(inserted._id.toString()).toBe(OID);

    await repo.create({ label: 'Sans identifiant', description: 'Libre', price: 0 });
    const generated = insertOne.mock.calls.at(-1)?.[0] as { _id: ObjectId };
    expect(generated._id).toBeInstanceOf(ObjectId);

    objectDoc = null;
    customDoc = null;
    await expect(repo.create({ label: 'Perdu' })).rejects.toThrow('Failed to create service option');
    expect(captureException).toHaveBeenCalled();
    await expect(repo.create({ _id: 'pas-un-id', label: 'Mauvais' })).rejects.toThrow();
  });

  it('met à jour par id personnalisé, par ObjectId, ou signale l’absence', async () => {
    customMatched = 1;
    customDoc = optionFull();
    const updated = await repo.update('opt-radio', {
      _id: OID,
      id: 'opt-radio',
      createdAt: new Date('2026-01-01T00:00:00.000Z'),
      label: 'Nouveau',
    });
    expect(updated.label).toBe('Radio');
    expect(updateOne).toHaveBeenCalledTimes(1);
    const set = (updateOne.mock.calls.at(-1)?.[1] as { $set: Record<string, unknown> }).$set;
    expect(set).not.toHaveProperty('_id');
    expect(set).not.toHaveProperty('id');
    expect(set).not.toHaveProperty('createdAt');
    expect(set['label']).toBe('Nouveau');

    updateOne.mockClear();
    findOne.mockClear();
    customMatched = 0;
    objectMatched = 1;
    customDoc = null;
    objectDoc = optionSparse();
    const byObject = await repo.update(OID, { label: 'Autre' });
    expect(byObject.id).toBe(OID);
    expect(byObject.optional).toBe(true);
    expect(byObject.category).toBeUndefined();
    expect(updateOne).toHaveBeenCalledTimes(2);

    customMatched = 0;
    objectMatched = 0;
    await expect(repo.update('pas-un-id', { label: 'X' })).rejects.toThrow('Service option not found for update');
    await expect(repo.update(OID, { label: 'X' })).rejects.toThrow('Service option not found for update');

    objectUpdateThrows = true;
    await expect(repo.update(OID, { label: 'X' })).rejects.toThrow('Service option not found for update');
    objectUpdateThrows = false;

    customMatched = 1;
    customDoc = null;
    objectDoc = null;
    await expect(repo.update('pas-un-id', { label: 'X' })).rejects.toThrow('Service option not found after update');
    await expect(repo.update(OID, { label: 'X' })).rejects.toThrow('Service option not found after update');

    objectFindThrows = true;
    await expect(repo.update(OID, { label: 'X' })).rejects.toThrow('Service option not found after update');
    objectFindThrows = false;

    updateOne.mockRejectedValueOnce(dbError);
    await expect(repo.update(OID, { label: 'X' })).rejects.toThrow('base indisponible');
    expect(captureException).toHaveBeenCalled();
  });

  it('supprime par id personnalisé ou ObjectId, compte à zéro et vérifie l’existence', async () => {
    customDeleted = 1;
    expect(await repo.delete('opt-radio')).toBe(true);
    expect(deleteOne).toHaveBeenCalledTimes(1);

    deleteOne.mockClear();
    customDeleted = 0;
    objectDeleted = 1;
    expect(await repo.delete(OID)).toBe(true);
    expect(deleteOne).toHaveBeenCalledTimes(2);

    deleteOne.mockClear();
    objectDeleted = 0;
    expect(await repo.delete(OID)).toBe(false);
    expect(deleteOne).toHaveBeenCalledTimes(2);

    deleteOne.mockClear();
    expect(await repo.delete('pas-un-id')).toBe(false);
    expect(deleteOne).toHaveBeenCalledTimes(1);

    deleteOne.mockClear();
    captureException.mockClear();
    objectDeleteThrows = true;
    expect(await repo.delete(OID)).toBe(false);
    expect(captureException).not.toHaveBeenCalled();
    objectDeleteThrows = false;

    deleteOne.mockClear();
    deleteOne.mockImplementationOnce(async () => ({}));
    expect(await repo.delete(OID)).toBe(false);
    expect(deleteOne).toHaveBeenCalledTimes(1);

    plainCount = 0;
    expect(await repo.count()).toBe(0);
    expect(lastCountFilter()).toEqual({});
    plainCount = 4;
    expect(await repo.count({ category: 'BTP' })).toBe(4);

    countDocuments.mockClear();
    customCount = 3;
    expect(await repo.exists('opt-radio')).toBe(true);
    expect(countDocuments).toHaveBeenCalledTimes(1);

    countDocuments.mockClear();
    customCount = 0;
    objectCount = 2;
    expect(await repo.exists(OID)).toBe(true);
    expect(countDocuments).toHaveBeenCalledTimes(2);

    countDocuments.mockClear();
    objectCount = 0;
    expect(await repo.exists(OID)).toBe(false);
    expect(await repo.exists('pas-un-id')).toBe(false);

    captureException.mockClear();
    objectCountThrows = true;
    customCount = 0;
    expect(await repo.exists(OID)).toBe(false);
    expect(captureException).not.toHaveBeenCalled();
    objectCountThrows = false;
  });

  it('filtre la catégorie, les options actives et la recherche texte', async () => {
    toArray.mockResolvedValue([optionFull(), optionSparse()]);
    const health = await repo.findByCategory('HEALTH');
    expect(health).toHaveLength(2);
    expect(lastFindFilter()).toEqual({ category: 'HEALTH', isActive: true });
    toArray.mockResolvedValue([]);
    expect(await repo.findByCategory('EDUCATION')).toEqual([]);
    expect(await repo.findByCategory('BTP')).toEqual([]);

    toArray.mockResolvedValue([optionSparse()]);
    expect((await repo.findActive())[0]?.isActive).toBe(true);
    expect(lastFindFilter()).toEqual({ isActive: true });
    toArray.mockResolvedValue([]);
    expect(await repo.findActive()).toEqual([]);

    toArray.mockResolvedValue([optionFull()]);
    expect((await repo.search('radio'))[0]?.label).toBe('Radio');
    expect(lastFindFilter()).toEqual({ $text: { $search: 'radio' }, isActive: true });
    toArray.mockResolvedValue([]);
    expect(await repo.search('rien')).toEqual([]);
  });

  it('associe et dissocie une option d’un service', async () => {
    await repo.associateToService('opt-radio', 'svc-1');
    const addedOption = updateOne.mock.calls[0];
    const addedService = updateOne.mock.calls[1];
    expect(addedOption?.[0]).toEqual({ id: 'opt-radio' });
    expect((addedOption?.[1] as { $addToSet: { associatedServices: string } }).$addToSet.associatedServices).toBe('svc-1');
    expect(addedService?.[0]).toEqual({ id: 'svc-1' });
    expect((addedService?.[1] as { $addToSet: { associatedOptions: string } }).$addToSet.associatedOptions).toBe('opt-radio');

    updateOne.mockClear();
    await repo.dissociateFromService('opt-radio', 'svc-1');
    const removedOption = updateOne.mock.calls[0];
    const removedService = updateOne.mock.calls[1];
    expect(removedOption?.[0]).toEqual({ id: 'opt-radio' });
    expect((removedOption?.[1] as { $pull: { associatedServices: string } }).$pull.associatedServices).toBe('svc-1');
    expect(removedService?.[0]).toEqual({ id: 'svc-1' });
    expect((removedService?.[1] as { $pull: { associatedOptions: string } }).$pull.associatedOptions).toBe('opt-radio');

    updateOne.mockRejectedValueOnce(dbError);
    await expect(repo.associateToService('opt-radio', 'svc-1')).rejects.toThrow('base indisponible');
    updateOne.mockRejectedValueOnce(dbError);
    await expect(repo.dissociateFromService('opt-radio', 'svc-1')).rejects.toThrow('base indisponible');
    expect(captureException).toHaveBeenCalled();
  });

  it('propage les pannes de lecture et d’écriture', async () => {
    customFindThrows = true;
    await expect(repo.findById(OID)).rejects.toThrow('base indisponible');
    await expect(repo.findByCustomId('opt-radio')).rejects.toThrow('base indisponible');
    await expect(repo.findOne({ label: 'Radio' })).rejects.toThrow('base indisponible');
    customFindThrows = false;

    toArray.mockRejectedValueOnce(dbError);
    await expect(repo.findAll()).rejects.toThrow('base indisponible');
    toArray.mockRejectedValueOnce(dbError);
    await expect(repo.findByCategory('HEALTH')).rejects.toThrow('base indisponible');
    toArray.mockRejectedValueOnce(dbError);
    await expect(repo.findActive()).rejects.toThrow('base indisponible');
    toArray.mockRejectedValueOnce(dbError);
    await expect(repo.search('radio')).rejects.toThrow('base indisponible');
    countDocuments.mockRejectedValueOnce(dbError);
    await expect(repo.count()).rejects.toThrow('base indisponible');
    countDocuments.mockRejectedValueOnce(dbError);
    await expect(repo.exists(OID)).rejects.toThrow('base indisponible');
    deleteOne.mockRejectedValueOnce(dbError);
    await expect(repo.delete(OID)).rejects.toThrow('base indisponible');
    insertOne.mockRejectedValueOnce(dbError);
    await expect(repo.create({ label: 'X' })).rejects.toThrow('base indisponible');
    expect(captureException).toHaveBeenCalled();
  });
});
