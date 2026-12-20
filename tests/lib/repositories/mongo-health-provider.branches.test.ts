// @vitest-environment node
/**
 * Branches de MongoHealthProviderRepository : filtres, pagination,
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

import { MongoHealthProviderRepository } from '@/repositories/implementations/MongoHealthProviderRepository';

const OID = '507f1f77bcf86cd799439011';
const dbError = new Error('base indisponible');
const fixed = new Date('2026-01-15T00:00:00.000Z');
const later = new Date('2026-02-01T00:00:00.000Z');

let readDoc: Record<string, unknown> | null = null;
let echoInsert = true;
let updateResult: unknown = null;
let deletedCount = 0;
let lastSort: unknown = null;
let lastSkip: unknown = null;
let lastLimit: unknown = null;

const address = { street: '1 rue', city: 'Dakar', country: 'SN', postalCode: '10000' };
const contact = { phone: '+221', email: 'clinique@test' };

function providerDoc(extra: Record<string, unknown> = {}) {
  return {
    _id: new ObjectId(OID),
    id: OID,
    name: 'Clinique A',
    type: 'CLINIC',
    specialties: ['cardio'],
    address,
    contact,
    languages: ['fr'],
    rating: 4.5,
    reviewCount: 12,
    isActive: false,
    availability: { mon: ['09:00'] },
    services: ['consult'],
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

describe('MongoHealthProviderRepository — branches', () => {
  let repo: MongoHealthProviderRepository;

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
    repo = new MongoHealthProviderRepository();
  });

  it('mappe un prestataire complet, un prestataire inactif, et les champs absents', async () => {
    expect(await repo.findById(OID)).toBeNull();
    expect(await repo.findOne({ type: 'DOCTOR' })).toBeNull();

    readDoc = providerDoc();
    const full = await repo.findById(OID);
    expect(full).toMatchObject({
      id: OID,
      name: 'Clinique A',
      type: 'CLINIC',
      specialties: ['cardio'],
      languages: ['fr'],
      rating: 4.5,
      reviewCount: 12,
      isActive: false,
      services: ['consult'],
    });
    expect(full?.address).toEqual(address);
    expect(full?.contact).toEqual(contact);
    expect(full?.updatedAt).toEqual(later);

    readDoc = { id: 'seul', isActive: true, rating: 0, reviewCount: 0, updatedAt: later };
    const sparse = await repo.findOne({ name: 'seul' });
    expect(sparse?.id).toBe('seul');
    expect(sparse?.isActive).toBe(true);
    expect(sparse?.rating).toBe(0);
    expect(sparse?.reviewCount).toBe(0);
    expect(sparse?.specialties).toEqual([]);
    expect(sparse?.languages).toEqual([]);
    expect(sparse?.services).toEqual([]);
    expect(sparse?.availability).toEqual({});
    expect(sparse?.address).toEqual({ street: '', city: '', country: '', postalCode: '' });
    expect(sparse?.contact).toEqual({ phone: '', email: '' });
    expect(sparse?.updatedAt).toEqual(later);

    readDoc = {};
    const bare = await repo.findById(OID);
    expect(bare?.id).toBe('');
    expect(bare?.isActive).toBe(true);
    expect(bare?.rating).toBe(0);
    expect(bare?.updatedAt).toEqual(bare?.createdAt);

    toArray.mockResolvedValueOnce([providerDoc(), { id: 'seul', isActive: true }, {}]);
    const listed = await repo.findAll({ type: 'CLINIC' });
    expect(listed.map((item) => item.id)).toEqual([OID, 'seul', '']);
    expect(await repo.findAll()).toEqual([]);
    expect(await repo.count()).toBe(0);
    countDocuments.mockResolvedValueOnce(6);
    expect(await repo.count({ isActive: true })).toBe(6);
    countDocuments.mockResolvedValueOnce(1);
    expect(await repo.exists(OID)).toBe(true);
    countDocuments.mockResolvedValueOnce(0);
    expect(await repo.exists(OID)).toBe(false);
  });

  it('crée avec ou sans identifiant, et échoue si la relecture est vide', async () => {
    const created = await repo.create({
      id: OID,
      name: 'Clinique A',
      type: 'HOSPITAL',
      isActive: true,
    });
    expect(created.id).toBe(OID);
    expect(created.name).toBe('Clinique A');
    expect(created.type).toBe('HOSPITAL');

    readDoc = null;
    const fresh = await repo.create({ name: 'Pharmacie B', type: 'PHARMACY' });
    expect(fresh.id).toMatch(/^[a-f0-9]{24}$/);
    expect(fresh.specialties).toEqual([]);
    expect(fresh.isActive).toBe(true);

    readDoc = null;
    echoInsert = false;
    await expect(repo.create({ name: 'X', type: 'DOCTOR' })).rejects.toThrow('Failed to create health provider');
  });

  it('met à jour ou signale l’absence, et supprime selon le nombre retiré', async () => {
    updateResult = null;
    expect(await repo.update(OID, { name: 'Nouveau' })).toBeNull();

    updateResult = providerDoc({ name: 'Nouveau', isActive: true });
    expect((await repo.update(OID, { name: 'Nouveau' }))?.name).toBe('Nouveau');

    updateResult = { value: null, ok: 1, lastErrorObject: { n: 0 } };
    expect(await repo.update(OID, { name: 'Vide' })).toBeNull();

    deletedCount = 0;
    expect(await repo.delete(OID)).toBe(false);
    deletedCount = 1;
    expect(await repo.delete(OID)).toBe(true);
  });

  it('pagine par note décroissante, ou selon le tri demandé', async () => {
    countDocuments.mockResolvedValue(100);
    toArray.mockResolvedValue([providerDoc()]);

    const defaults = await repo.findWithPagination();
    expect(defaults.pagination).toMatchObject({
      page: 1,
      limit: 50,
      pages: 2,
      hasNext: true,
      hasPrev: false,
    });
    expect(lastSort).toEqual({ rating: -1, name: 1 });

    const window = await repo.findWithPagination(
      { type: 'DOCTOR' },
      { limit: 10, page: 0, offset: 30, sort: { name: 1 } },
    );
    expect(window.pagination).toMatchObject({ page: 4, limit: 10, hasNext: true, hasPrev: true });
    expect(lastSort).toEqual({ name: 1 });
    expect(lastCountFilter()).toEqual({ type: 'DOCTOR' });

    countDocuments.mockResolvedValue(4);
    const small = await repo.findWithPagination(undefined, { limit: 0, page: 0, offset: 0 });
    expect(small.pagination).toMatchObject({ page: 1, limit: 50, hasNext: false, hasPrev: false });
    expect(lastCountFilter()).toEqual({});

    const forced = await repo.findWithPagination({}, { limit: 20, page: 2, offset: 0 });
    expect(forced.pagination.page).toBe(2);
    expect(forced.pagination.hasPrev).toBe(false);
  });

  it('filtre par type, spécialité, ville, activité, note et combinaison', async () => {
    countDocuments.mockResolvedValue(15);
    toArray.mockResolvedValue([providerDoc()]);

    await repo.findByType('DOCTOR');
    expect(lastCountFilter()).toEqual({ type: 'DOCTOR' });
    expect(lastSort).toEqual({ rating: -1, name: 1 });
    await repo.findByType('PHARMACY', { limit: 2, page: 1, offset: 2, sort: { name: -1 } });
    expect(lastLimit).toBe(2);
    expect(lastSkip).toBe(2);
    expect(lastSort).toEqual({ name: -1 });

    await repo.findBySpecialty('cardio');
    expect(lastCountFilter()).toEqual({ specialties: { $in: ['cardio'] } });
    await repo.findBySpecialty('dermato', { limit: 3, page: 1 });
    expect(lastLimit).toBe(3);

    await repo.findByCity('Dakar');
    expect(lastCountFilter()).toEqual({ 'address.city': 'Dakar' });
    await repo.findByCity('Thiès', { limit: 4, page: 2, offset: 4 });
    expect(lastSkip).toBe(4);

    await repo.findActive();
    expect(lastCountFilter()).toEqual({ isActive: true });
    await repo.findActive({ limit: 5, page: 1, offset: 0, sort: { rating: -1 } });
    expect(lastSort).toEqual({ rating: -1 });

    await repo.findByMinRating(4);
    expect(lastCountFilter()).toEqual({ rating: { $gte: 4 } });
    await repo.findByMinRating(0, { limit: 1, page: 1, offset: 1 });
    expect(lastCountFilter()).toEqual({ rating: { $gte: 0 } });
    expect(lastSkip).toBe(1);

    await repo.findProvidersWithFilters({
      type: 'CLINIC',
      specialties: ['cardio', 'dermato'],
      city: 'Dakar',
      country: 'SN',
      languages: ['fr', 'wo'],
      isActive: false,
      minRating: 0,
    }, { limit: 9, page: 1, offset: 0, sort: { name: 1 } });
    expect(lastCountFilter()).toEqual({
      type: 'CLINIC',
      specialties: { $in: ['cardio', 'dermato'] },
      'address.city': 'Dakar',
      'address.country': 'SN',
      languages: { $in: ['fr', 'wo'] },
      isActive: false,
      rating: { $gte: 0 },
    });

    await repo.findProvidersWithFilters({ specialties: [], languages: [] });
    expect(lastCountFilter()).toEqual({});
    await repo.findProvidersWithFilters({ type: 'HOSPITAL' });
    expect(lastCountFilter()).toEqual({ type: 'HOSPITAL' });
    await repo.findProvidersWithFilters({ city: 'Saint-Louis' });
    expect(lastCountFilter()).toEqual({ 'address.city': 'Saint-Louis' });
    await repo.findProvidersWithFilters({ country: 'SN' });
    expect(lastCountFilter()).toEqual({ 'address.country': 'SN' });
    await repo.findProvidersWithFilters({ isActive: true });
    expect(lastCountFilter()).toEqual({ isActive: true });
    await repo.findProvidersWithFilters({ minRating: 3 });
    expect(lastCountFilter()).toEqual({ rating: { $gte: 3 } });
    await repo.findProvidersWithFilters({});
    expect(lastCountFilter()).toEqual({});
    expect(lastLimit).toBe(50);
  });

  it('propage les erreurs Mongo', async () => {
    await expect(repo.findById('pas-un-id')).rejects.toThrow();
    findOne.mockRejectedValueOnce(dbError);
    await expect(repo.findById(OID)).rejects.toBe(dbError);
    toArray.mockRejectedValueOnce(dbError);
    await expect(repo.findAll({ type: 'DOCTOR' })).rejects.toBe(dbError);
    findOne.mockRejectedValueOnce(dbError);
    await expect(repo.findOne({ type: 'DOCTOR' })).rejects.toBe(dbError);
    insertOne.mockRejectedValueOnce(dbError);
    await expect(repo.create({ name: 'X', type: 'DOCTOR' })).rejects.toBe(dbError);
    findOneAndUpdate.mockRejectedValueOnce(dbError);
    await expect(repo.update(OID, { name: 'Y' })).rejects.toBe(dbError);
    deleteOne.mockRejectedValueOnce(dbError);
    await expect(repo.delete(OID)).rejects.toBe(dbError);
    countDocuments.mockRejectedValueOnce(dbError);
    await expect(repo.count()).rejects.toBe(dbError);
    countDocuments.mockRejectedValueOnce(dbError);
    await expect(repo.exists(OID)).rejects.toBe(dbError);
    countDocuments.mockRejectedValueOnce(dbError);
    await expect(repo.findWithPagination()).rejects.toBe(dbError);
    countDocuments.mockRejectedValueOnce(dbError);
    await expect(repo.findByType('CLINIC')).rejects.toBe(dbError);
    countDocuments.mockRejectedValueOnce(dbError);
    await expect(repo.findBySpecialty('cardio')).rejects.toBe(dbError);
    countDocuments.mockRejectedValueOnce(dbError);
    await expect(repo.findByCity('Dakar')).rejects.toBe(dbError);
    countDocuments.mockRejectedValueOnce(dbError);
    await expect(repo.findActive()).rejects.toBe(dbError);
    countDocuments.mockRejectedValueOnce(dbError);
    await expect(repo.findByMinRating(1)).rejects.toBe(dbError);
    countDocuments.mockRejectedValueOnce(dbError);
    await expect(repo.findProvidersWithFilters({ type: 'DOCTOR' })).rejects.toBe(dbError);
    expect(captureException).toHaveBeenCalled();
  });
});
