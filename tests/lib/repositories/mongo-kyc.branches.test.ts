// @vitest-environment node
/**
 * Branches de MongoKYCRepository avec une collection mockée.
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

import { MongoKYCRepository } from '@/repositories/implementations/MongoKYCRepository';

const OID = '507f1f77bcf86cd799439011';
const dbError = new Error('base indisponible');

let readDoc: Record<string, unknown> | null = null;
let updatePayload: unknown = null;
let lastSort: unknown = null;
let lastSkip: unknown = null;
let lastLimit: unknown = null;

function kycFull() {
  return {
    _id: new ObjectId(OID),
    userId: new ObjectId(OID),
    documents: [{
      type: 'PASSPORT',
      fileUrl: '/p.pdf',
      status: 'APPROVED',
      uploadedAt: new Date('2026-01-01T00:00:00.000Z'),
      reviewedAt: new Date('2026-01-03T00:00:00.000Z'),
      rejectionReason: 'aucun',
    }],
    status: 'APPROVED',
    submittedAt: new Date('2026-01-01T00:00:00.000Z'),
    reviewedAt: new Date('2026-01-04T00:00:00.000Z'),
    rejectionReason: 'ras',
    createdAt: new Date('2026-01-01T00:00:00.000Z'),
    updatedAt: new Date('2026-01-04T00:00:00.000Z'),
  };
}

function kycSparse() {
  return { _id: new ObjectId(OID) };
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
  const call = findOneAndUpdate.mock.calls.at(-1);
  return ((call?.[1] as { $set?: Record<string, unknown> } | undefined)?.$set ?? {});
}

describe('MongoKYCRepository — branches', () => {
  let repo: MongoKYCRepository;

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
    findOne.mockImplementation(async () => {
      if (!readDoc) return null;
      const documents = readDoc['documents'];
      if (!Array.isArray(documents)) return { ...readDoc };
      return {
        ...readDoc,
        documents: documents.map((item) => ({ ...(item as Record<string, unknown>) })),
      };
    });
    find.mockImplementation(() => cursor());
    toArray.mockResolvedValue([]);
    countDocuments.mockResolvedValue(0);
    insertOne.mockImplementation(async (doc: { _id?: ObjectId }) => ({
      insertedId: doc._id ?? new ObjectId(OID),
    }));
    findOneAndUpdate.mockImplementation(async () => updatePayload);
    deleteOne.mockResolvedValue({ deletedCount: 0 });
    repo = new MongoKYCRepository();
  });

  it('mappe un dossier complet et un dossier sans champs optionnels', async () => {
    expect(await repo.findById(OID)).toBeNull();
    expect(await repo.findOne({ status: 'PENDING' })).toBeNull();
    expect(await repo.findByUserId(OID)).toBeNull();
    expect(await repo.findAll()).toEqual([]);
    expect(await repo.count()).toBe(0);
    expect(await repo.exists(OID)).toBe(false);

    readDoc = kycFull();
    const found = await repo.findById(OID);
    expect(found?._id).toBe(OID);
    expect(found?.userId).toBe(OID);
    expect(found?.documents).toHaveLength(1);
    expect(found?.documents[0]?.type).toBe('PASSPORT');
    expect(found?.documents[0]?.rejectionReason).toBe('aucun');
    expect(found?.status).toBe('APPROVED');
    expect(found?.submittedAt).toEqual(new Date('2026-01-01T00:00:00.000Z'));
    expect(found?.reviewedAt).toEqual(new Date('2026-01-04T00:00:00.000Z'));
    expect(found?.rejectionReason).toBe('ras');
    expect(found?.createdAt).toEqual(new Date('2026-01-01T00:00:00.000Z'));
    expect(found?.updatedAt).toEqual(new Date('2026-01-04T00:00:00.000Z'));

    readDoc = kycSparse();
    const sparse = await repo.findOne({ status: 'PENDING' });
    expect(sparse?._id).toBe(OID);
    expect(sparse?.userId).toBeUndefined();
    expect(sparse?.documents).toEqual([]);
    expect(sparse?.status).toBe('PENDING');
    expect(sparse?.submittedAt).toBeInstanceOf(Date);
    expect(sparse?.reviewedAt).toBeUndefined();
    expect(sparse?.rejectionReason).toBeUndefined();
    expect(sparse?.createdAt).toBeInstanceOf(Date);
    expect(sparse?.updatedAt).toBeInstanceOf(Date);

    readDoc = { _id: new ObjectId(OID), userId: 'user-texte', documents: [], status: 'REJECTED' };
    const textual = await repo.findByUserId(OID);
    expect(textual?.userId).toBe('user-texte');
    expect(textual?.status).toBe('REJECTED');
    expect(textual?.documents).toEqual([]);

    readDoc = { status: 'IN_REVIEW', userId: new ObjectId(OID) };
    const withoutId = await repo.findById(OID);
    expect(withoutId?._id).toBeUndefined();
    expect(withoutId?.userId).toBe(OID);
    expect(withoutId?.status).toBe('IN_REVIEW');

    toArray.mockResolvedValue([kycFull(), kycSparse()]);
    const listed = await repo.findAll({ status: 'APPROVED' });
    expect(listed[0]?.rejectionReason).toBe('ras');
    expect(listed[1]?.status).toBe('PENDING');
    expect(find.mock.calls.at(-1)?.[0]).toEqual({ status: 'APPROVED' });
    toArray.mockResolvedValue([]);
    expect(await repo.findAll()).toEqual([]);
    expect(find.mock.calls.at(-1)?.[0]).toEqual({});

    countDocuments.mockResolvedValue(2);
    expect(await repo.count({ status: 'APPROVED' })).toBe(2);
    expect(await repo.exists(OID)).toBe(true);
    countDocuments.mockResolvedValue(0);
    expect(await repo.count()).toBe(0);
    expect(lastCountFilter()).toEqual({});
    expect(await repo.exists(OID)).toBe(false);
  });

  it('crée avec ou sans utilisateur, met à jour et supprime', async () => {
    readDoc = null;
    await expect(repo.create({ status: 'PENDING', documents: [] })).rejects.toThrow('Failed to create KYC');
    expect(captureException).toHaveBeenCalled();

    readDoc = kycFull();
    const created = await repo.create({
      _id: OID,
      userId: OID,
      status: 'PENDING',
      documents: [{
        type: 'PASSPORT',
        fileUrl: '/p.pdf',
        status: 'PENDING',
        uploadedAt: new Date('2026-01-01T00:00:00.000Z'),
      }],
    });
    expect(created._id).toBe(OID);
    const inserted = insertOne.mock.calls.at(-1)?.[0] as { _id: ObjectId; userId: ObjectId };
    expect(inserted._id.toString()).toBe(OID);
    expect(inserted.userId.toString()).toBe(OID);

    await repo.create({ status: 'IN_REVIEW', documents: [] });
    const generated = insertOne.mock.calls.at(-1)?.[0] as { _id: ObjectId; userId?: ObjectId };
    expect(generated._id).toBeInstanceOf(ObjectId);
    expect(generated.userId).toBeUndefined();

    updatePayload = kycFull();
    expect((await repo.update(OID, { status: 'APPROVED' }))?.status).toBe('APPROVED');
    expect(lastSet()['status']).toBe('APPROVED');
    expect(lastSet()['updatedAt']).toBeInstanceOf(Date);
    updatePayload = { value: kycFull(), lastErrorObject: { n: 1 } };
    expect(await repo.update(OID, { status: 'IN_REVIEW' })).toBeTruthy();
    updatePayload = null;
    expect(await repo.update(OID, { status: 'PENDING' })).toBeNull();
    updatePayload = { value: null, lastErrorObject: {} };
    expect(await repo.update(OID, { status: 'PENDING' })).toBeNull();

    deleteOne.mockResolvedValueOnce({ deletedCount: 1 });
    expect(await repo.delete(OID)).toBe(true);
    deleteOne.mockResolvedValueOnce({ deletedCount: 0 });
    expect(await repo.delete(OID)).toBe(false);
    deleteOne.mockResolvedValueOnce({});
    expect(await repo.delete(OID)).toBe(false);
    deleteOne.mockResolvedValueOnce({ deletedCount: -1 });
    expect(await repo.delete(OID)).toBe(false);
  });

  it('pagine par défaut, par offset et avec un tri ascendant ou descendant', async () => {
    countDocuments.mockResolvedValue(0);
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
    expect(lastSort).toEqual({ submittedAt: -1 });
    expect(lastSkip).toBe(0);
    expect(lastLimit).toBe(50);

    countDocuments.mockResolvedValue(100);
    toArray.mockResolvedValue([kycFull()]);
    const window = await repo.findWithPagination(undefined, { limit: 10, offset: 20 } as never);
    expect(window.pagination.page).toBe(3);
    expect(window.pagination.hasNext).toBe(true);
    expect(window.pagination.hasPrev).toBe(true);
    expect(window.data[0]?.status).toBe('APPROVED');
    expect(lastSkip).toBe(20);
    expect(lastLimit).toBe(10);

    const byPage = await repo.findWithPagination(undefined, { page: 2 } as never);
    expect(byPage.pagination.page).toBe(2);
    expect(lastLimit).toBe(50);
    expect(lastSkip).toBe(0);

    countDocuments.mockResolvedValue(5);
    const small = await repo.findWithPagination(
      { status: 'PENDING' },
      { limit: 10, page: 1, offset: 0, sort: { submittedAt: 1 } },
    );
    expect(small.pagination.hasNext).toBe(false);
    expect(small.pagination.hasPrev).toBe(false);
    expect(small.total).toBe(5);
    expect(lastSort).toEqual({ submittedAt: 1 });
    expect(lastCountFilter()).toEqual({ status: 'PENDING' });

    await repo.findWithPagination(undefined, { limit: 10, page: 1, sort: { createdAt: -1 } });
    expect(lastSort).toEqual({ createdAt: -1 });

    countDocuments.mockRejectedValueOnce(dbError);
    await expect(repo.findWithPagination()).rejects.toThrow('base indisponible');
  });

  it('applique chaque filtre KYC et retrouve un utilisateur', async () => {
    countDocuments.mockResolvedValue(0);
    await repo.findKYCWithFilters({});
    expect(lastCountFilter()).toEqual({});

    await repo.findKYCWithFilters({ userId: OID });
    expect(lastCountFilter()['userId']).toBeInstanceOf(ObjectId);
    await repo.findKYCWithFilters({ status: 'APPROVED' });
    expect(lastCountFilter()).toEqual({ status: 'APPROVED' });
    await repo.findKYCWithFilters({ documentType: 'PASSPORT' });
    expect(lastCountFilter()).toEqual({ 'documents.type': 'PASSPORT' });
    await repo.findKYCWithFilters({ documentStatus: 'REJECTED' });
    expect(lastCountFilter()).toEqual({ 'documents.status': 'REJECTED' });

    countDocuments.mockResolvedValue(12);
    toArray.mockResolvedValue([kycSparse()]);
    const page = await repo.findKYCWithFilters(
      {
        userId: OID,
        status: 'IN_REVIEW',
        documentType: 'ID_CARD',
        documentStatus: 'PENDING',
      },
      { limit: 5, page: 2, offset: 5, sort: { submittedAt: 1 } },
    );
    expect(page.data[0]?.status).toBe('PENDING');
    expect(page.pagination.hasPrev).toBe(true);
    const combined = lastCountFilter();
    expect(combined['userId']).toBeInstanceOf(ObjectId);
    expect(combined['status']).toBe('IN_REVIEW');
    expect(combined['documents.type']).toBe('ID_CARD');
    expect(combined['documents.status']).toBe('PENDING');
    expect(lastSort).toEqual({ submittedAt: 1 });
    expect(lastSkip).toBe(5);

    await repo.findKYCWithFilters({}, { limit: 5, page: 1, sort: { submittedAt: -1 } });
    expect(lastSort).toEqual({ submittedAt: -1 });

    readDoc = null;
    expect(await repo.findByUserId(OID)).toBeNull();
    readDoc = kycFull();
    expect((await repo.findByUserId(OID))?.userId).toBe(OID);

    countDocuments.mockRejectedValueOnce(dbError);
    await expect(repo.findKYCWithFilters({ status: 'PENDING' })).rejects.toThrow('base indisponible');
    await expect(repo.findKYCWithFilters({ userId: 'pas-un-id' })).rejects.toThrow();
    await expect(repo.findByUserId('pas-un-id')).rejects.toThrow();
  });

  it('change le statut global et celui d’un document', async () => {
    const reviewed = new Date('2026-05-01T00:00:00.000Z');
    updatePayload = kycFull();
    expect(await repo.updateStatus(OID, 'APPROVED', reviewed, 'motif')).not.toBeNull();
    expect(lastSet()['status']).toBe('APPROVED');
    expect(lastSet()['reviewedAt']).toEqual(reviewed);
    expect(lastSet()['rejectionReason']).toBe('motif');

    await repo.updateStatus(OID, 'IN_REVIEW');
    expect(lastSet()['status']).toBe('IN_REVIEW');
    expect(lastSet()).not.toHaveProperty('reviewedAt');
    expect(lastSet()).not.toHaveProperty('rejectionReason');

    await repo.updateStatus(OID, 'REJECTED', reviewed);
    expect(lastSet()['reviewedAt']).toEqual(reviewed);
    expect(lastSet()).not.toHaveProperty('rejectionReason');

    updatePayload = null;
    expect(await repo.updateStatus(OID, 'PENDING')).toBeNull();
    updatePayload = { value: null, lastErrorObject: {} };
    expect(await repo.updateStatus(OID, 'PENDING')).toBeNull();

    readDoc = kycFull();
    updatePayload = kycFull();
    const updated = await repo.updateDocumentStatus(OID, 0, 'REJECTED', reviewed, 'flou');
    expect(updated).not.toBeNull();
    const documents = lastSet()['documents'] as Array<Record<string, unknown>>;
    expect(documents[0]?.['status']).toBe('REJECTED');
    expect(documents[0]?.['reviewedAt']).toEqual(reviewed);
    expect(documents[0]?.['rejectionReason']).toBe('flou');
    expect(documents[0]?.['type']).toBe('PASSPORT');

    await repo.updateDocumentStatus(OID, 0, 'APPROVED');
    const withoutReason = lastSet()['documents'] as Array<Record<string, unknown>>;
    expect(withoutReason[0]?.['status']).toBe('APPROVED');
    expect(withoutReason[0]?.['reviewedAt']).toBeInstanceOf(Date);
    expect(withoutReason[0]?.['rejectionReason']).toBeUndefined();

    updatePayload = null;
    expect(await repo.updateDocumentStatus(OID, 0, 'PENDING')).toBeNull();
    updatePayload = { value: kycFull(), lastErrorObject: { n: 1 } };
    expect(await repo.updateDocumentStatus(OID, 0, 'APPROVED')).toBeTruthy();
    updatePayload = { value: null, lastErrorObject: {} };
    expect(await repo.updateDocumentStatus(OID, 0, 'APPROVED')).toBeNull();

    await expect(repo.updateDocumentStatus(OID, -1, 'APPROVED')).rejects.toThrow('Invalid document index');
    await expect(repo.updateDocumentStatus(OID, 3, 'APPROVED')).rejects.toThrow('Invalid document index');
    readDoc = kycSparse();
    await expect(repo.updateDocumentStatus(OID, 0, 'APPROVED')).rejects.toThrow('Invalid document index');
    readDoc = null;
    await expect(repo.updateDocumentStatus(OID, 0, 'APPROVED')).rejects.toThrow('KYC not found');

    await expect(repo.updateStatus('pas-un-id', 'APPROVED')).rejects.toThrow();
    await expect(repo.updateDocumentStatus('pas-un-id', 0, 'APPROVED')).rejects.toThrow();
    findOne.mockRejectedValueOnce(dbError);
    await expect(repo.updateDocumentStatus(OID, 0, 'APPROVED')).rejects.toThrow('base indisponible');
    expect(captureException).toHaveBeenCalled();
  });

  it('propage un identifiant invalide et les pannes de lecture', async () => {
    await expect(repo.findById('pas-un-id')).rejects.toThrow();
    await expect(repo.update('pas-un-id', { status: 'PENDING' })).rejects.toThrow();
    await expect(repo.delete('pas-un-id')).rejects.toThrow();
    await expect(repo.exists('pas-un-id')).rejects.toThrow();
    await expect(repo.create({ _id: 'pas-un-id', status: 'PENDING', documents: [] })).rejects.toThrow();
    await expect(repo.create({ userId: 'pas-un-id', status: 'PENDING', documents: [] })).rejects.toThrow();
    expect(captureException).toHaveBeenCalled();

    findOne.mockRejectedValueOnce(dbError);
    await expect(repo.findOne({ status: 'PENDING' })).rejects.toThrow('base indisponible');
    toArray.mockRejectedValueOnce(dbError);
    await expect(repo.findAll()).rejects.toThrow('base indisponible');
    countDocuments.mockRejectedValueOnce(dbError);
    await expect(repo.count()).rejects.toThrow('base indisponible');
  });
});
