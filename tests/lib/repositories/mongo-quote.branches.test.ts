// @vitest-environment node
/**
 * Branches de MongoQuoteRepository avec une collection mockée.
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

import { MongoQuoteRepository } from '@/repositories/implementations/MongoQuoteRepository';

const OID = '507f1f77bcf86cd799439011';
const dbError = new Error('base indisponible');

let readDoc: Record<string, unknown> | null = null;
let updatePayload: unknown = null;

function quoteFull() {
  return {
    _id: new ObjectId(OID),
    type: 'BTP',
    projectType: 'maison',
    area: 120,
    features: ['piscine'],
    budget: 10000,
    timeline: '6 mois',
    location: { city: 'Dakar', country: 'SN' },
    contact: { name: 'Awa', email: 'awa@example.com', phone: '+221' },
    description: 'Villa',
    urgency: 'HIGH',
    costEstimate: 9000,
    status: 'APPROVED',
    providerId: 'prov-1',
    schoolId: 'school-1',
    studentType: 'CHILD',
    studentInfo: {
      firstName: 'Moussa',
      lastName: 'Diop',
      dateOfBirth: '2015-01-01',
      gender: 'MALE',
      nationality: 'SN',
    },
    academicInfo: {
      currentLevel: 'CM2',
      desiredProgram: 'Sciences',
      academicYear: '2026',
      previousEducation: 'Primaire',
    },
    preferences: { language: 'fr', schedule: 'matin', budget: 500, urgency: 'LOW' },
    questions: 'Délai ?',
    createdAt: new Date('2026-01-01T00:00:00.000Z'),
    updatedAt: new Date('2026-01-02T00:00:00.000Z'),
  };
}

function quoteSparse() {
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

function lastCountFilter(): Record<string, unknown> {
  const call = countDocuments.mock.calls.at(-1);
  return (call?.[0] ?? {}) as Record<string, unknown>;
}

describe('MongoQuoteRepository — branches', () => {
  let repo: MongoQuoteRepository;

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
    repo = new MongoQuoteRepository();
  });

  it('mappe un devis complet et un devis sans champs optionnels', async () => {
    expect(await repo.findById(OID)).toBeNull();
    expect(await repo.findOne({ type: 'BTP' })).toBeNull();
    expect(await repo.findAll()).toEqual([]);
    expect(await repo.count()).toBe(0);
    expect(await repo.exists(OID)).toBe(false);

    readDoc = quoteFull();
    const found = await repo.findById(OID);
    expect(found?.id).toBe(OID);
    expect(found?.type).toBe('BTP');
    expect(found?.projectType).toBe('maison');
    expect(found?.area).toBe(120);
    expect(found?.features).toEqual(['piscine']);
    expect(found?.budget).toBe(10000);
    expect(found?.timeline).toBe('6 mois');
    expect(found?.location).toEqual({ city: 'Dakar', country: 'SN' });
    expect(found?.contact).toEqual({ name: 'Awa', email: 'awa@example.com', phone: '+221' });
    expect(found?.description).toBe('Villa');
    expect(found?.urgency).toBe('HIGH');
    expect(found?.costEstimate).toBe(9000);
    expect(found?.status).toBe('APPROVED');
    expect(found?.providerId).toBe('prov-1');
    expect(found?.schoolId).toBe('school-1');
    expect(found?.studentType).toBe('CHILD');
    expect(found?.studentInfo?.nationality).toBe('SN');
    expect(found?.academicInfo?.desiredProgram).toBe('Sciences');
    expect(found?.preferences?.language).toBe('fr');
    expect(found?.questions).toBe('Délai ?');
    expect(found?.createdAt).toEqual(new Date('2026-01-01T00:00:00.000Z'));
    expect(found?.updatedAt).toEqual(new Date('2026-01-02T00:00:00.000Z'));

    readDoc = quoteSparse();
    const sparse = await repo.findOne({ type: 'EDUCATION' });
    expect(sparse?.id).toBe(OID);
    expect(sparse?.features).toEqual([]);
    expect(sparse?.status).toBe('PENDING');
    expect(sparse?.projectType).toBeUndefined();
    expect(sparse?.area).toBeUndefined();
    expect(sparse?.budget).toBeUndefined();
    expect(sparse?.location).toBeUndefined();
    expect(sparse?.contact).toBeUndefined();
    expect(sparse?.description).toBeUndefined();
    expect(sparse?.urgency).toBeUndefined();
    expect(sparse?.costEstimate).toBeUndefined();
    expect(sparse?.providerId).toBeUndefined();
    expect(sparse?.schoolId).toBeUndefined();
    expect(sparse?.studentType).toBeUndefined();
    expect(sparse?.studentInfo).toBeUndefined();
    expect(sparse?.academicInfo).toBeUndefined();
    expect(sparse?.preferences).toBeUndefined();
    expect(sparse?.questions).toBeUndefined();
    expect(sparse?.createdAt).toBeInstanceOf(Date);
    expect(sparse?.updatedAt).toBeInstanceOf(Date);

    toArray.mockResolvedValue([quoteFull(), quoteSparse()]);
    const listed = await repo.findAll({ status: 'APPROVED' });
    expect(listed[0]?.features).toEqual(['piscine']);
    expect(listed[1]?.status).toBe('PENDING');
    expect(lastFindFilter()).toEqual({ status: 'APPROVED' });
    toArray.mockResolvedValue([]);
    expect(await repo.findAll()).toEqual([]);
    expect(lastFindFilter()).toEqual({});

    countDocuments.mockResolvedValue(3);
    expect(await repo.count({ type: 'BTP' })).toBe(3);
    expect(await repo.exists(OID)).toBe(true);
    countDocuments.mockResolvedValue(0);
    expect(await repo.count()).toBe(0);
    expect(lastCountFilter()).toEqual({});
    expect(await repo.exists(OID)).toBe(false);
  });

  it('crée avec ou sans statut ni identifiant, met à jour et supprime', async () => {
    readDoc = null;
    await expect(repo.create({ type: 'BTP', status: 'PENDING' })).rejects.toThrow('Failed to create quote');
    expect(captureException).toHaveBeenCalled();

    readDoc = quoteFull();
    const created = await repo.create({
      _id: OID,
      type: 'EDUCATION',
      status: 'APPROVED',
      contact: { name: 'Awa', email: 'awa@example.com' },
    });
    expect(created.id).toBe(OID);
    const inserted = insertOne.mock.calls.at(-1)?.[0] as { _id: ObjectId; status: string; type: string };
    expect(inserted._id.toString()).toBe(OID);
    expect(inserted.status).toBe('APPROVED');
    expect(inserted.type).toBe('EDUCATION');

    readDoc = quoteSparse();
    const generated = await repo.create({ type: 'BTP', contact: { name: 'Awa', email: 'awa@example.com' } });
    expect(generated.status).toBe('PENDING');
    expect(generated.features).toEqual([]);
    const withoutId = insertOne.mock.calls.at(-1)?.[0] as { _id?: ObjectId; status: string };
    expect(withoutId.status).toBe('PENDING');
    expect(withoutId._id).toBeUndefined();

    updatePayload = quoteFull();
    expect((await repo.update(OID, {
      _id: OID,
      createdAt: new Date('2026-01-01T00:00:00.000Z'),
      status: 'REJECTED',
    }))?.status).toBe('APPROVED');
    const set = (findOneAndUpdate.mock.calls.at(-1)?.[1] as { $set: Record<string, unknown> }).$set;
    expect(set).not.toHaveProperty('_id');
    expect(set).not.toHaveProperty('createdAt');
    expect(set['status']).toBe('REJECTED');
    expect(set['updatedAt']).toBeInstanceOf(Date);

    updatePayload = { value: quoteFull(), lastErrorObject: { n: 1 } };
    expect(await repo.update(OID, { status: 'PENDING' })).toBeTruthy();
    updatePayload = null;
    expect(await repo.update(OID, { status: 'EXPIRED' })).toBeNull();
    updatePayload = { value: null, lastErrorObject: {} };
    expect(await repo.update(OID, { status: 'EXPIRED' })).toBeNull();

    deleteOne.mockResolvedValueOnce({ deletedCount: 1 });
    expect(await repo.delete(OID)).toBe(true);
    deleteOne.mockResolvedValueOnce({ deletedCount: 0 });
    expect(await repo.delete(OID)).toBe(false);
  });

  it('filtre par type, statut et e-mail, y compris quand la liste est vide', async () => {
    toArray.mockResolvedValue([quoteFull(), quoteSparse()]);
    const byType = await repo.findByType('BTP');
    expect(byType).toHaveLength(2);
    expect(lastFindFilter()).toEqual({ type: 'BTP' });
    await repo.findByType('EDUCATION');
    expect(lastFindFilter()).toEqual({ type: 'EDUCATION' });

    await repo.findByStatus('PENDING');
    expect(lastFindFilter()).toEqual({ status: 'PENDING' });
    await repo.findByStatus('APPROVED');
    expect(lastFindFilter()).toEqual({ status: 'APPROVED' });
    await repo.findByStatus('REJECTED');
    expect(lastFindFilter()).toEqual({ status: 'REJECTED' });
    await repo.findByStatus('EXPIRED');
    expect(lastFindFilter()).toEqual({ status: 'EXPIRED' });

    await repo.findByContactEmail('awa@example.com');
    expect(lastFindFilter()).toEqual({ 'contact.email': 'awa@example.com' });

    toArray.mockResolvedValue([]);
    expect(await repo.findByType('BTP')).toEqual([]);
    expect(await repo.findByStatus('PENDING')).toEqual([]);
    expect(await repo.findByContactEmail('absent@example.com')).toEqual([]);
  });

  it('propage un identifiant invalide et les pannes de lecture', async () => {
    await expect(repo.findById('pas-un-id')).rejects.toThrow();
    await expect(repo.update('pas-un-id', { status: 'PENDING' })).rejects.toThrow();
    await expect(repo.delete('pas-un-id')).rejects.toThrow();
    await expect(repo.exists('pas-un-id')).rejects.toThrow();
    await expect(repo.create({ _id: 'pas-un-id', type: 'BTP' })).rejects.toThrow();
    expect(captureException).toHaveBeenCalled();

    findOne.mockRejectedValueOnce(dbError);
    await expect(repo.findOne({ type: 'BTP' })).rejects.toThrow('base indisponible');
    toArray.mockRejectedValueOnce(dbError);
    await expect(repo.findAll()).rejects.toThrow('base indisponible');
    countDocuments.mockRejectedValueOnce(dbError);
    await expect(repo.count()).rejects.toThrow('base indisponible');
    toArray.mockRejectedValueOnce(dbError);
    await expect(repo.findByType('BTP')).rejects.toThrow('base indisponible');
    toArray.mockRejectedValueOnce(dbError);
    await expect(repo.findByStatus('PENDING')).rejects.toThrow('base indisponible');
    toArray.mockRejectedValueOnce(dbError);
    await expect(repo.findByContactEmail('awa@example.com')).rejects.toThrow('base indisponible');
    insertOne.mockRejectedValueOnce(dbError);
    await expect(repo.create({ type: 'BTP' })).rejects.toThrow('base indisponible');
  });
});
