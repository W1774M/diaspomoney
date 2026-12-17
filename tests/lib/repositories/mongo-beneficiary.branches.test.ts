// @vitest-environment node
/**
 * Branches de MongoBeneficiaryRepository avec une collection mockée.
 * Le constructeur n'accepte pas de client : on remplace mongoClient.
 */
import { ObjectId } from 'mongodb';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { BeneficiaryResponse } from '@/lib/mappers/beneficiary.mapper';
import { beneficiaryMapper } from '@/lib/mappers';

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

import { MongoBeneficiaryRepository } from '@/repositories/implementations/MongoBeneficiaryRepository';

const OID = '507f1f77bcf86cd799439011';
const dbError = new Error('base indisponible');

let readDoc: Record<string, unknown> | null = null;
let updatePayload: unknown = null;
let lastSort: unknown = null;
let lastSkip: unknown = null;
let lastLimit: unknown = null;

function beneficiaryFull() {
  return {
    _id: new ObjectId(OID),
    id: OID,
    payerId: OID,
    firstName: 'Awa',
    lastName: 'Diop',
    email: 'awa@example.com',
    phone: '+221770000000',
    relationship: 'CHILD',
    location: { address: '1 rue', city: 'Dakar', country: 'SN', postalCode: '10200' },
    isActive: false,
    createdAt: new Date('2026-01-01T00:00:00.000Z'),
    updatedAt: new Date('2026-01-02T00:00:00.000Z'),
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

function lastFindFilter(): Record<string, unknown> {
  const call = find.mock.calls.at(-1);
  return (call?.[0] ?? {}) as Record<string, unknown>;
}

describe('MongoBeneficiaryRepository — branches', () => {
  let repo: MongoBeneficiaryRepository;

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
    lastSort = null;
    lastSkip = null;
    lastLimit = null;
    findOne.mockImplementation(async () => readDoc);
    find.mockImplementation(() => cursor());
    toArray.mockResolvedValue([]);
    countDocuments.mockResolvedValue(0);
    insertOne.mockImplementation(async (doc: { _id?: ObjectId }) => ({
      insertedId: doc._id ?? new ObjectId(OID),
    }));
    findOneAndUpdate.mockImplementation(async () => updatePayload);
    deleteOne.mockResolvedValue({ deletedCount: 0 });
    repo = new MongoBeneficiaryRepository();
  });

  it('mappe un document complet, un document sans champs optionnels et un document hérité', async () => {
    expect(await repo.findById(OID)).toBeNull();
    expect(await repo.findOne({ payerId: 'absent' })).toBeNull();
    expect(await repo.findAll()).toEqual([]);
    expect(await repo.count()).toBe(0);
    expect(await repo.exists(OID)).toBe(false);

    readDoc = beneficiaryFull();
    const found = await repo.findById(OID);
    expect(found?.id).toBe(OID);
    expect(found?.payerId).toBe(OID);
    expect(found?.firstName).toBe('Awa');
    expect(found?.lastName).toBe('Diop');
    expect(found?.email).toBe('awa@example.com');
    expect(found?.phone).toBe('+221770000000');
    expect(found?.relationship).toBe('CHILD');
    expect(found?.location).toEqual({ address: '1 rue', city: 'Dakar', country: 'SN', postalCode: '10200' });
    expect(found?.isActive).toBe(false);
    expect(found?.createdAt).toEqual(new Date('2026-01-01T00:00:00.000Z'));
    expect(found?.updatedAt).toEqual(new Date('2026-01-02T00:00:00.000Z'));

    readDoc = { _id: new ObjectId(OID) };
    const sparse = await repo.findOne({ payerId: OID });
    expect(sparse?.email).toBe('');
    expect(sparse?.phone).toBe('');
    expect(sparse?.firstName).toBe('');
    expect(sparse?.lastName).toBe('');
    expect(sparse?.payerId).toBe('');
    expect(sparse?.relationship).toBe('OTHER');
    expect(sparse?.isActive).toBe(true);
    expect(sparse?.location).toEqual({ address: '', city: '', country: '' });
    expect(sparse?.createdAt).toBeInstanceOf(Date);

    readDoc = {
      _id: new ObjectId(OID),
      address: 'Rue 10',
      country: 'SN',
      relationship: 'parent',
    };
    const legacy = await repo.findById(OID);
    expect(legacy?.relationship).toBe('PARENT');
    expect(legacy?.location).toEqual({ address: 'Rue 10', city: '', country: 'SN' });

    toArray.mockResolvedValue([beneficiaryFull(), { _id: new ObjectId(OID) }]);
    const listed = await repo.findAll({ isActive: true });
    expect(listed[0]?.email).toBe('awa@example.com');
    expect(listed[1]?.email).toBe('');
    expect(lastFindFilter()).toEqual({ isActive: true });
    toArray.mockResolvedValue([]);
    expect(await repo.findAll()).toEqual([]);
    expect(lastFindFilter()).toEqual({});

    countDocuments.mockResolvedValue(2);
    expect(await repo.count({ isActive: true })).toBe(2);
    expect(await repo.exists(OID)).toBe(true);
    countDocuments.mockResolvedValue(0);
    expect(await repo.count()).toBe(0);
    expect(lastCountFilter()).toEqual({});
    expect(await repo.exists(OID)).toBe(false);

    const spy = vi.spyOn(beneficiaryMapper, 'map').mockReturnValue({
      id: OID,
      _id: OID,
      payerId: 'payer',
      firstName: 'Awa',
      lastName: 'Diop',
      relationship: 'OTHER',
      isActive: false,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-02T00:00:00.000Z',
    } as BeneficiaryResponse);
    try {
      readDoc = beneficiaryFull();
      const forced = await repo.findById(OID);
      expect(forced?.location).toEqual({ address: '', city: '', country: '' });
      expect(forced?.email).toBe('');
      expect(forced?.phone).toBe('');
      expect(forced?.isActive).toBe(false);
    } finally {
      spy.mockRestore();
    }
  });

  it('crée avec ou sans payeur, met à jour et supprime', async () => {
    readDoc = null;
    await expect(
      repo.create({
        firstName: 'Awa',
        lastName: 'Diop',
        relationship: 'CHILD',
        location: { address: '1 rue', city: 'Dakar', country: 'SN' },
        isActive: true,
      }),
    ).rejects.toThrow('Failed to create beneficiary');
    expect(captureException).toHaveBeenCalled();

    readDoc = beneficiaryFull();
    const created = await repo.create({
      id: OID,
      payerId: OID,
      firstName: 'Awa',
      lastName: 'Diop',
      email: 'awa@example.com',
      relationship: 'CHILD',
      location: { address: '1 rue', city: 'Dakar', country: 'SN', postalCode: '10200' },
      isActive: true,
    });
    expect(created.id).toBe(OID);
    const inserted = insertOne.mock.calls.at(-1)?.[0] as { _id: ObjectId; payerId: ObjectId; userId: ObjectId };
    expect(inserted._id.toString()).toBe(OID);
    expect(inserted.payerId.toString()).toBe(OID);
    expect(inserted.userId.toString()).toBe(OID);

    await repo.create({
      firstName: 'Solo',
      lastName: 'Ba',
      relationship: 'OTHER',
      location: { address: '', city: '', country: '' },
      isActive: false,
    });
    const generated = insertOne.mock.calls.at(-1)?.[0] as { _id: ObjectId; payerId?: ObjectId; userId?: ObjectId };
    expect(generated._id).toBeInstanceOf(ObjectId);
    expect(generated.payerId).toBeUndefined();
    expect(generated.userId).toBeUndefined();

    updatePayload = beneficiaryFull();
    expect((await repo.update(OID, { payerId: OID, firstName: 'Awa' }))?.firstName).toBe('Awa');
    const withPayer = (findOneAndUpdate.mock.calls.at(-1)?.[1] as { $set: Record<string, unknown> }).$set;
    expect(withPayer['payerId']).toBe(OID);
    expect(withPayer['userId']).toBeInstanceOf(ObjectId);
    expect(withPayer['updatedAt']).toBeInstanceOf(Date);

    await repo.update(OID, { firstName: 'Bob' });
    const withoutPayer = (findOneAndUpdate.mock.calls.at(-1)?.[1] as { $set: Record<string, unknown> }).$set;
    expect(withoutPayer).not.toHaveProperty('userId');
    expect(withoutPayer['firstName']).toBe('Bob');

    updatePayload = { value: beneficiaryFull(), lastErrorObject: { n: 1 } };
    expect(await repo.update(OID, { firstName: 'Bob' })).toBeTruthy();
    updatePayload = null;
    expect(await repo.update(OID, { firstName: 'Bob' })).toBeNull();
    updatePayload = { value: null, lastErrorObject: {} };
    expect(await repo.update(OID, { firstName: 'Bob' })).toBeNull();

    updatePayload = beneficiaryFull();
    expect(await repo.deactivate(OID, OID)).toBe(true);
    const deactivated = findOneAndUpdate.mock.calls.at(-1)?.[0] as { _id: ObjectId; $or: unknown[] };
    expect(deactivated._id.toString()).toBe(OID);
    expect(deactivated.$or).toHaveLength(2);
    const inactive = (findOneAndUpdate.mock.calls.at(-1)?.[1] as { $set: { isActive: boolean } }).$set;
    expect(inactive.isActive).toBe(false);
    updatePayload = null;
    expect(await repo.deactivate(OID, OID)).toBe(false);
    updatePayload = { value: null, lastErrorObject: {} };
    expect(await repo.deactivate(OID, OID)).toBe(false);

    deleteOne.mockResolvedValueOnce({ deletedCount: 1 });
    expect(await repo.delete(OID)).toBe(true);
    deleteOne.mockResolvedValueOnce({ deletedCount: 0 });
    expect(await repo.delete(OID)).toBe(false);
    deleteOne.mockResolvedValueOnce({});
    expect(await repo.delete(OID)).toBe(false);
    deleteOne.mockResolvedValueOnce({ deletedCount: -1 });
    expect(await repo.delete(OID)).toBe(false);
  });

  it('propage un identifiant invalide et les pannes de lecture', async () => {
    await expect(repo.findById('pas-un-id')).rejects.toThrow();
    await expect(repo.update('pas-un-id', { firstName: 'Awa' })).rejects.toThrow();
    await expect(repo.delete('pas-un-id')).rejects.toThrow();
    await expect(repo.exists('pas-un-id')).rejects.toThrow();
    await expect(repo.findByPayer('pas-un-id')).rejects.toThrow();
    await expect(repo.findActiveByPayer('pas-un-id')).rejects.toThrow();
    await expect(repo.countByPayer('pas-un-id')).rejects.toThrow();
    await expect(repo.deactivate('pas-un-id', OID)).rejects.toThrow();
    await expect(repo.deactivate(OID, 'pas-un-id')).rejects.toThrow();
    await expect(repo.create({ id: 'pas-un-id' })).rejects.toThrow();
    await expect(repo.create({ payerId: 'pas-un-id' })).rejects.toThrow();
    await expect(repo.findBeneficiariesWithFilters({ payerId: 'pas-un-id' })).rejects.toThrow();
    expect(captureException).toHaveBeenCalled();

    findOne.mockRejectedValueOnce(dbError);
    await expect(repo.findOne({ payerId: OID })).rejects.toThrow('base indisponible');
    toArray.mockRejectedValueOnce(dbError);
    await expect(repo.findAll()).rejects.toThrow('base indisponible');
    countDocuments.mockRejectedValueOnce(dbError);
    await expect(repo.count()).rejects.toThrow('base indisponible');
    countDocuments.mockRejectedValueOnce(dbError);
    await expect(repo.findWithPagination()).rejects.toThrow('base indisponible');
    countDocuments.mockRejectedValueOnce(dbError);
    await expect(repo.findBeneficiariesWithFilters({ city: 'Dakar' })).rejects.toThrow('base indisponible');
  });

  it('pagine par défaut, par offset et avec un tri ascendant ou descendant', async () => {
    countDocuments.mockResolvedValue(0);
    toArray.mockResolvedValue([]);
    const empty = await repo.findWithPagination();
    expect(empty.data).toEqual([]);
    expect(empty.pagination).toMatchObject({
      page: 1,
      limit: 50,
      pages: 0,
      offset: 0,
      total: 0,
      hasNext: false,
      hasPrev: false,
    });
    expect(lastSort).toEqual({ createdAt: -1 });
    expect(lastSkip).toBe(0);
    expect(lastLimit).toBe(50);
    expect(lastCountFilter()).toEqual({});

    countDocuments.mockResolvedValue(100);
    toArray.mockResolvedValue([beneficiaryFull()]);
    const window = await repo.findWithPagination(undefined, { limit: 10, offset: 20 } as never);
    expect(window.pagination.page).toBe(3);
    expect(window.pagination.hasNext).toBe(true);
    expect(window.pagination.hasPrev).toBe(true);
    expect(window.data[0]?.email).toBe('awa@example.com');
    expect(lastSkip).toBe(20);
    expect(lastLimit).toBe(10);

    const byPage = await repo.findWithPagination(undefined, { page: 2 } as never);
    expect(byPage.pagination.page).toBe(2);
    expect(byPage.pagination.limit).toBe(50);
    expect(lastSkip).toBe(0);
    expect(lastLimit).toBe(50);

    countDocuments.mockResolvedValue(5);
    const small = await repo.findWithPagination(
      { isActive: false },
      { limit: 10, page: 1, offset: 0, sort: { createdAt: 1 } },
    );
    expect(small.pagination.hasNext).toBe(false);
    expect(small.pagination.hasPrev).toBe(false);
    expect(small.total).toBe(5);
    expect(lastSort).toEqual({ createdAt: 1 });
    expect(lastCountFilter()).toEqual({ isActive: false });

    await repo.findWithPagination(undefined, { limit: 10, page: 1, sort: { firstName: -1 } });
    expect(lastSort).toEqual({ firstName: -1 });
  });

  it('applique chaque filtre, le payeur actif et les compteurs à zéro', async () => {
    countDocuments.mockResolvedValue(0);
    toArray.mockResolvedValue([]);

    await repo.findBeneficiariesWithFilters({});
    expect(lastCountFilter()).toEqual({});

    await repo.findBeneficiariesWithFilters({ payerId: OID });
    expect(lastCountFilter()['$or']).toHaveLength(2);

    await repo.findBeneficiariesWithFilters({ isActive: true });
    expect(lastCountFilter()).toEqual({ isActive: true });
    await repo.findBeneficiariesWithFilters({ isActive: false });
    expect(lastCountFilter()).toEqual({ isActive: false });

    await repo.findBeneficiariesWithFilters({ relationship: 'CHILD' });
    expect(lastCountFilter()).toEqual({ relationship: 'CHILD' });
    await repo.findBeneficiariesWithFilters({ country: 'SN' });
    expect(lastCountFilter()).toEqual({ 'location.country': 'SN' });
    await repo.findBeneficiariesWithFilters({ city: 'Dakar' });
    expect(lastCountFilter()).toEqual({ 'location.city': 'Dakar' });

    await repo.findBeneficiariesWithFilters({ searchTerm: 'diop' });
    expect(lastCountFilter()['$or']).toHaveLength(3);

    await repo.findBeneficiariesWithFilters({
      payerId: OID,
      isActive: false,
      relationship: 'SPOUSE',
      country: 'SN',
      city: 'Dakar',
      searchTerm: 'awa',
    });
    const combined = lastCountFilter();
    expect(combined['isActive']).toBe(false);
    expect(combined['relationship']).toBe('SPOUSE');
    expect(combined['location.country']).toBe('SN');
    expect(combined['location.city']).toBe('Dakar');
    const alternatives = combined['$or'] as Array<Record<string, unknown>>;
    expect(alternatives).toHaveLength(5);
    expect(alternatives[2]?.['firstName']).toEqual({ $regex: 'awa', $options: 'i' });
    expect(alternatives[3]?.['lastName']).toEqual({ $regex: 'awa', $options: 'i' });
    expect(alternatives[4]?.['email']).toEqual({ $regex: 'awa', $options: 'i' });

    countDocuments.mockResolvedValue(40);
    await repo.findBeneficiariesWithFilters(
      { city: 'Dakar' },
      { limit: 10, page: 2, offset: 10, sort: { createdAt: 1 } },
    );
    expect(lastSort).toEqual({ createdAt: 1 });
    expect(lastSkip).toBe(10);
    await repo.findBeneficiariesWithFilters({}, { limit: 5, page: 1, sort: { lastName: -1 } });
    expect(lastSort).toEqual({ lastName: -1 });

    countDocuments.mockResolvedValue(0);
    const byPayer = await repo.findByPayer(OID);
    expect(byPayer.total).toBe(0);
    expect(byPayer.data).toEqual([]);
    expect(lastCountFilter()['$or']).toHaveLength(2);
    expect(lastCountFilter()['isActive']).toBeUndefined();

    countDocuments.mockResolvedValue(3);
    await repo.findByPayer(OID, { limit: 2, page: 1, sort: { createdAt: 1 } });
    expect(lastSort).toEqual({ createdAt: 1 });
    expect(lastLimit).toBe(2);

    await repo.findActiveByPayer(OID, { limit: 5, page: 2, offset: 5, sort: { createdAt: -1 } });
    expect(lastCountFilter()['isActive']).toBe(true);
    expect(lastCountFilter()['$or']).toHaveLength(2);
    expect(lastSort).toEqual({ createdAt: -1 });
    expect(lastSkip).toBe(5);

    countDocuments.mockResolvedValue(0);
    expect(await repo.countByPayer(OID)).toBe(0);
    countDocuments.mockResolvedValue(4);
    expect(await repo.countByPayer(OID)).toBe(4);
    expect(lastCountFilter()['$or']).toHaveLength(2);
  });
});
