// @vitest-environment node
/**
 * Branches de MongoServiceRepository avec une collection mockée.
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

import { MongoServiceRepository } from '@/repositories/implementations/MongoServiceRepository';

const OID = '507f1f77bcf86cd799439011';
const dbError = new Error('base indisponible');

let customDoc: Record<string, unknown> | null = null;
let objectDoc: Record<string, unknown> | null = null;
let customCount = 0;
let objectCount = 0;
let plainCount = 0;
let customMatched = 0;
let objectMatched = 0;
let objectDeleted = 0;
let customFindThrows = false;
let objectFindThrows = false;
let objectUpdateThrows = false;
let objectCountThrows = false;
let objectDeleteThrows = false;

function serviceFull() {
  return {
    _id: new ObjectId(OID),
    id: 'custom-svc',
    category: 'HEALTH',
    label: 'Consult',
    description: 'Visite',
    price: 80,
    isActive: false,
    important: true,
    metadata: { source: 'test' },
    associatedOptions: ['opt-1'],
    createdAt: new Date('2026-01-01T00:00:00.000Z'),
    updatedAt: new Date('2026-01-02T00:00:00.000Z'),
  };
}

function serviceSparse() {
  return {
    _id: new ObjectId(OID),
    category: 'EDUCATION',
    label: 'Cours',
    description: 'Leçon',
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

describe('MongoServiceRepository — branches', () => {
  let repo: MongoServiceRepository;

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
      return { deletedCount: 0 };
    });
    countDocuments.mockImplementation(async (filter: Record<string, unknown> = {}) => {
      if ('_id' in filter) {
        if (objectCountThrows) throw dbError;
        return objectCount;
      }
      if ('id' in filter) return customCount;
      return plainCount;
    });
    repo = new MongoServiceRepository();
  });

  it('mappe un service complet, un service sans champs optionnels, par id personnalisé ou ObjectId', async () => {
    expect(await repo.findById(OID)).toBeNull();
    expect(await repo.findById('pas-un-id')).toBeNull();
    expect(await repo.findByCustomId('custom-svc')).toBeNull();
    expect(await repo.findOne({ label: 'absent' })).toBeNull();
    expect(await repo.findAll()).toEqual([]);
    expect(find.mock.calls.at(-1)?.[0]).toEqual({});

    findOne.mockClear();
    customDoc = serviceFull();
    const custom = await repo.findById('custom-svc');
    expect(custom?.id).toBe('custom-svc');
    expect(custom?.category).toBe('HEALTH');
    expect(custom?.label).toBe('Consult');
    expect(custom?.description).toBe('Visite');
    expect(custom?.price).toBe(80);
    expect(custom?.isActive).toBe(false);
    expect(custom?.important).toBe(true);
    expect(custom?.metadata).toEqual({ source: 'test' });
    expect(custom?.associatedOptions).toEqual(['opt-1']);
    expect(custom?.createdAt).toEqual(new Date('2026-01-01T00:00:00.000Z'));
    expect(custom?.updatedAt).toEqual(new Date('2026-01-02T00:00:00.000Z'));
    expect(findOne).toHaveBeenCalledTimes(1);
    expect((await repo.findByCustomId('custom-svc'))?.important).toBe(true);
    expect((await repo.findOne({ label: 'Consult' }))?.price).toBe(80);

    findOne.mockClear();
    customDoc = null;
    objectDoc = serviceSparse();
    const byObject = await repo.findById(OID);
    expect(byObject?.id).toBe(OID);
    expect(byObject?.category).toBe('EDUCATION');
    expect(byObject?.isActive).toBe(true);
    expect(byObject?.important).toBe(false);
    expect(byObject?.metadata).toEqual({});
    expect(byObject?.associatedOptions).toEqual([]);
    expect(byObject?.createdAt).toBeInstanceOf(Date);
    expect(byObject?.updatedAt).toBeInstanceOf(Date);
    expect(findOne).toHaveBeenCalledTimes(2);

    captureException.mockClear();
    objectFindThrows = true;
    expect(await repo.findById(OID)).toBeNull();
    expect(captureException).not.toHaveBeenCalled();
    objectFindThrows = false;

    toArray.mockResolvedValue([serviceFull(), serviceSparse()]);
    const listed = await repo.findAll({ category: 'HEALTH' });
    expect(listed[0]?.metadata).toEqual({ source: 'test' });
    expect(listed[1]?.associatedOptions).toEqual([]);
    expect(lastFindFilter()).toEqual({ category: 'HEALTH' });
  });

  it('crée avec ou sans identifiant', async () => {
    objectDoc = serviceFull();
    const created = await repo.create({
      _id: OID,
      id: 'custom-svc',
      category: 'HEALTH',
      label: 'Consult',
      description: 'Visite',
      price: 80,
      isActive: false,
      important: true,
    });
    expect(created.id).toBe('custom-svc');
    const inserted = insertOne.mock.calls.at(-1)?.[0] as { _id: ObjectId };
    expect(inserted._id.toString()).toBe(OID);

    await repo.create({ label: 'Sans identifiant', category: 'BTP', description: 'Chantier', price: 10 });
    const generated = insertOne.mock.calls.at(-1)?.[0] as { _id: ObjectId };
    expect(generated._id).toBeInstanceOf(ObjectId);

    objectDoc = null;
    customDoc = null;
    await expect(repo.create({ label: 'Perdu' })).rejects.toThrow('Failed to create service');
    expect(captureException).toHaveBeenCalled();
    await expect(repo.create({ _id: 'pas-un-id', label: 'Mauvais' })).rejects.toThrow();
  });

  it('met à jour par id personnalisé, par ObjectId, ou signale l’absence', async () => {
    customMatched = 1;
    customDoc = serviceFull();
    const updated = await repo.update('custom-svc', {
      _id: OID,
      id: 'custom-svc',
      createdAt: new Date('2026-01-01T00:00:00.000Z'),
      label: 'Nouveau',
    });
    expect(updated.label).toBe('Consult');
    expect(updateOne).toHaveBeenCalledTimes(1);
    const set = (updateOne.mock.calls.at(-1)?.[1] as { $set: Record<string, unknown> }).$set;
    expect(set).not.toHaveProperty('_id');
    expect(set).not.toHaveProperty('id');
    expect(set).not.toHaveProperty('createdAt');
    expect(set['label']).toBe('Nouveau');
    expect(set['updatedAt']).toBeInstanceOf(Date);

    updateOne.mockClear();
    findOne.mockClear();
    customMatched = 0;
    objectMatched = 1;
    customDoc = null;
    objectDoc = serviceSparse();
    const byObject = await repo.update(OID, { label: 'Autre' });
    expect(byObject.id).toBe(OID);
    expect(byObject.isActive).toBe(true);
    expect(byObject.important).toBe(false);
    expect(updateOne).toHaveBeenCalledTimes(2);
    expect(findOne).toHaveBeenCalledTimes(2);

    customMatched = 0;
    objectMatched = 0;
    await expect(repo.update('pas-un-id', { label: 'X' })).rejects.toThrow('Service not found for update');
    await expect(repo.update(OID, { label: 'X' })).rejects.toThrow('Service not found for update');

    objectUpdateThrows = true;
    await expect(repo.update(OID, { label: 'X' })).rejects.toThrow('Service not found for update');
    objectUpdateThrows = false;

    customMatched = 1;
    customDoc = null;
    objectDoc = null;
    await expect(repo.update('pas-un-id', { label: 'X' })).rejects.toThrow('Service not found after update');
    await expect(repo.update(OID, { label: 'X' })).rejects.toThrow('Service not found after update');

    objectFindThrows = true;
    await expect(repo.update(OID, { label: 'X' })).rejects.toThrow('Service not found after update');
    objectFindThrows = false;

    updateOne.mockRejectedValueOnce(dbError);
    await expect(repo.update(OID, { label: 'X' })).rejects.toThrow('base indisponible');
    expect(captureException).toHaveBeenCalled();
  });

  it('supprime, compte à zéro et vérifie l’existence par les deux identifiants', async () => {
    customDoc = null;
    objectDoc = null;
    expect(await repo.delete(OID)).toBe(false);
    expect(await repo.delete('pas-un-id')).toBe(false);
    expect(deleteOne).not.toHaveBeenCalled();

    customDoc = serviceFull();
    objectDeleted = 1;
    expect(await repo.delete('custom-svc')).toBe(true);
    objectDeleted = 0;
    expect(await repo.delete('custom-svc')).toBe(false);

    customDoc = serviceFull();
    objectDeleteThrows = true;
    await expect(repo.delete('custom-svc')).rejects.toThrow('base indisponible');
    objectDeleteThrows = false;
    customFindThrows = true;
    await expect(repo.delete(OID)).rejects.toThrow('base indisponible');
    customFindThrows = false;

    plainCount = 0;
    expect(await repo.count()).toBe(0);
    expect(lastCountFilter()).toEqual({});
    plainCount = 4;
    expect(await repo.count({ category: 'BTP' })).toBe(4);
    expect(lastCountFilter()).toEqual({ category: 'BTP' });

    countDocuments.mockClear();
    customCount = 3;
    expect(await repo.exists('custom-svc')).toBe(true);
    expect(countDocuments).toHaveBeenCalledTimes(1);

    countDocuments.mockClear();
    customCount = 0;
    objectCount = 2;
    expect(await repo.exists(OID)).toBe(true);
    expect(countDocuments).toHaveBeenCalledTimes(2);

    countDocuments.mockClear();
    objectCount = 0;
    expect(await repo.exists(OID)).toBe(false);
    expect(countDocuments).toHaveBeenCalledTimes(2);

    countDocuments.mockClear();
    expect(await repo.exists('pas-un-id')).toBe(false);
    expect(countDocuments).toHaveBeenCalledTimes(1);

    countDocuments.mockClear();
    captureException.mockClear();
    objectCountThrows = true;
    expect(await repo.exists(OID)).toBe(false);
    expect(captureException).not.toHaveBeenCalled();
    objectCountThrows = false;
  });

  it('filtre la catégorie, les services actifs et la recherche texte', async () => {
    toArray.mockResolvedValue([serviceFull(), serviceSparse()]);
    const health = await repo.findByCategory('HEALTH');
    expect(health).toHaveLength(2);
    expect(health[0]?.isActive).toBe(false);
    expect(health[1]?.isActive).toBe(true);
    expect(lastFindFilter()).toEqual({ category: 'HEALTH', isActive: true });

    toArray.mockResolvedValue([]);
    expect(await repo.findByCategory('EDUCATION')).toEqual([]);
    expect(await repo.findByCategory('BTP')).toEqual([]);

    toArray.mockResolvedValue([serviceSparse()]);
    const active = await repo.findActive();
    expect(active[0]?.label).toBe('Cours');
    expect(lastFindFilter()).toEqual({ isActive: true });

    toArray.mockResolvedValue([]);
    expect(await repo.findActive()).toEqual([]);

    toArray.mockResolvedValue([serviceFull()]);
    const found = await repo.search('consult');
    expect(found[0]?.label).toBe('Consult');
    expect(lastFindFilter()).toEqual({ $text: { $search: 'consult' }, isActive: true });

    toArray.mockResolvedValue([]);
    expect(await repo.search('rien')).toEqual([]);
  });

  it('propage les pannes de lecture et d’écriture', async () => {
    customFindThrows = true;
    await expect(repo.findById(OID)).rejects.toThrow('base indisponible');
    await expect(repo.findByCustomId('custom-svc')).rejects.toThrow('base indisponible');
    await expect(repo.findOne({ label: 'Consult' })).rejects.toThrow('base indisponible');
    customFindThrows = false;

    toArray.mockRejectedValueOnce(dbError);
    await expect(repo.findAll()).rejects.toThrow('base indisponible');
    toArray.mockRejectedValueOnce(dbError);
    await expect(repo.findByCategory('HEALTH')).rejects.toThrow('base indisponible');
    toArray.mockRejectedValueOnce(dbError);
    await expect(repo.findActive()).rejects.toThrow('base indisponible');
    toArray.mockRejectedValueOnce(dbError);
    await expect(repo.search('consult')).rejects.toThrow('base indisponible');
    countDocuments.mockRejectedValueOnce(dbError);
    await expect(repo.count()).rejects.toThrow('base indisponible');
    countDocuments.mockRejectedValueOnce(dbError);
    await expect(repo.exists(OID)).rejects.toThrow('base indisponible');
    insertOne.mockRejectedValueOnce(dbError);
    await expect(repo.create({ label: 'X' })).rejects.toThrow('base indisponible');
    expect(captureException).toHaveBeenCalled();
  });
});
