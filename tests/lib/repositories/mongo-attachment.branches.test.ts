// @vitest-environment node
/**
 * Branches de MongoAttachmentRepository.
 * Le dépôt passe par le modèle Attachment ; mongoClient est tout de même remplacé.
 */
import { ObjectId } from 'mongodb';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const {
  findById,
  find,
  countDocuments,
  deleteOne,
  deleteMany,
  save,
  AttachmentCtor,
  toArray,
  lean,
  captureException,
} = vi.hoisted(() => {
  const save = vi.fn();
  const toArray = vi.fn();
  const lean = vi.fn();
  const AttachmentCtor = vi.fn(function (this: Record<string, unknown>, data: Record<string, unknown>) {
    Object.assign(this, data, {
      _id: new ObjectId('507f1f77bcf86cd799439011'),
      createdAt: new Date('2026-01-01T00:00:00.000Z'),
      updatedAt: new Date('2026-01-02T00:00:00.000Z'),
      save,
    });
  });
  return {
    findById: vi.fn(),
    find: vi.fn(),
    countDocuments: vi.fn(),
    deleteOne: vi.fn(),
    deleteMany: vi.fn(),
    save,
    AttachmentCtor,
    toArray,
    lean,
    captureException: vi.fn(),
  };
});

vi.mock('@/models/Attachment', () => ({
  default: Object.assign(AttachmentCtor, {
    findById,
    find,
    countDocuments,
    deleteOne,
    deleteMany,
  }),
}));
vi.mock('@/lib/mongodb', () => ({
  mongoClient: Promise.resolve({
    db: () => ({
      collection: () => ({
        findOne: vi.fn(),
        find: vi.fn(),
        insertOne: vi.fn(),
        findOneAndUpdate: vi.fn(),
        deleteOne: vi.fn(),
        countDocuments: vi.fn(),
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

import { MongoAttachmentRepository } from '@/repositories/implementations/MongoAttachmentRepository';

const ATT = '507f1f77bcf86cd799439011';
const USER = '507f1f77bcf86cd799439012';
const CONV = '507f1f77bcf86cd799439013';
const MSG = '507f1f77bcf86cd799439014';
const dbError = new Error('base indisponible');

let leanRows: unknown[] = [];
let lastSort: unknown = null;
let lastSkip: unknown = null;
let lastLimit: unknown = null;

function chain() {
  const query: {
    sort: (value: unknown) => typeof query;
    skip: (value: unknown) => typeof query;
    limit: (value: unknown) => typeof query;
    toArray: typeof toArray;
    lean: typeof lean;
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
    lean,
  };
  return query;
}

function lastFindFilter(): Record<string, unknown> {
  const call = find.mock.calls.at(-1);
  return (call?.[0] ?? {}) as Record<string, unknown>;
}

function attachmentFull() {
  return {
    _id: new ObjectId(ATT),
    name: 'scan.pdf',
    type: 'application/pdf',
    size: 1200,
    url: '/uploads/scan.pdf',
    uploadedBy: new ObjectId(USER),
    conversationId: new ObjectId(CONV),
    messageId: new ObjectId(MSG),
    createdAt: new Date('2026-01-01T00:00:00.000Z'),
    updatedAt: new Date('2026-01-02T00:00:00.000Z'),
  };
}

function attachmentSparse() {
  return {
    _id: new ObjectId(ATT),
    name: 'note.txt',
    type: 'text/plain',
    size: 4,
    url: '/uploads/note.txt',
    uploadedBy: USER,
  };
}

describe('MongoAttachmentRepository — branches', () => {
  let repo: MongoAttachmentRepository;

  beforeEach(() => {
    findById.mockReset();
    find.mockReset();
    countDocuments.mockReset();
    deleteOne.mockReset();
    deleteMany.mockReset();
    save.mockReset();
    AttachmentCtor.mockClear();
    toArray.mockReset();
    lean.mockReset();
    captureException.mockReset();
    leanRows = [];
    lastSort = null;
    lastSkip = null;
    lastLimit = null;
    save.mockResolvedValue(undefined);
    lean.mockImplementation(async () => leanRows);
    toArray.mockResolvedValue([]);
    find.mockImplementation(() => chain());
    findById.mockResolvedValue(null);
    countDocuments.mockResolvedValue(0);
    deleteOne.mockResolvedValue({ deletedCount: 0 });
    deleteMany.mockResolvedValue({ deletedCount: 0 });
    repo = new MongoAttachmentRepository();
  });

  it('mappe une pièce jointe complète et une pièce jointe sans liens', async () => {
    expect(await repo.findById(ATT)).toBeNull();

    findById.mockResolvedValueOnce(attachmentFull());
    const full = await repo.findById(ATT);
    expect(full?.name).toBe('scan.pdf');
    expect(full?.type).toBe('application/pdf');
    expect(full?.size).toBe(1200);
    expect(full?.url).toBe('/uploads/scan.pdf');
    expect(full?.uploadedBy).toBeInstanceOf(ObjectId);
    expect(full?.conversationId).toBeInstanceOf(ObjectId);
    expect(full?.messageId).toBeInstanceOf(ObjectId);
    expect(full?.createdAt).toEqual(new Date('2026-01-01T00:00:00.000Z'));
    expect(full?.updatedAt).toEqual(new Date('2026-01-02T00:00:00.000Z'));

    findById.mockResolvedValueOnce(attachmentSparse());
    const sparse = await repo.findById(ATT);
    expect(sparse?.name).toBe('note.txt');
    expect(sparse?.uploadedBy).toBe(USER);
    expect(sparse?.conversationId).toBeUndefined();
    expect(sparse?.messageId).toBeUndefined();
    expect(sparse?.createdAt).toBeUndefined();
    expect(sparse?.updatedAt).toBeUndefined();
  });

  it('filtre par conversation, message, type et recherche, puis pagine', async () => {
    countDocuments.mockResolvedValue(0);
    leanRows = [];
    const empty = await repo.findByUser(USER);
    expect(empty.total).toBe(0);
    expect(empty.data).toEqual([]);
    expect(empty.pagination).toMatchObject({
      page: 1,
      limit: 20,
      pages: 0,
      offset: 0,
      hasNext: false,
      hasPrev: false,
    });
    expect(lastSkip).toBe(0);
    expect(lastLimit).toBe(20);
    expect(lastSort).toBeNull();
    const uploadedOnly = lastFindFilter()['uploadedBy'] as ObjectId;
    expect(uploadedOnly.toString()).toBe(USER);
    expect(lastFindFilter()).not.toHaveProperty('conversationId');
    expect(lastFindFilter()).not.toHaveProperty('messageId');
    expect(lastFindFilter()).not.toHaveProperty('type');
    expect(lastFindFilter()).not.toHaveProperty('name');

    await repo.findByUser(USER, { conversationId: CONV });
    expect((lastFindFilter()['conversationId'] as ObjectId).toString()).toBe(CONV);
    expect(lastFindFilter()).not.toHaveProperty('messageId');

    await repo.findByUser(USER, { messageId: MSG });
    expect((lastFindFilter()['messageId'] as ObjectId).toString()).toBe(MSG);
    expect(lastFindFilter()).not.toHaveProperty('conversationId');

    await repo.findByUser(USER, { type: 'image/png' });
    expect(lastFindFilter()['type']).toBe('image/png');

    await repo.findByUser(USER, { search: 'radio' });
    expect(lastFindFilter()['name']).toEqual({ $regex: 'radio', $options: 'i' });

    countDocuments.mockResolvedValue(100);
    leanRows = [attachmentFull(), attachmentSparse()];
    const page = await repo.findByUser(
      USER,
      { conversationId: CONV, messageId: MSG, type: 'application/pdf', search: 'scan' },
      { page: 1, limit: 10 },
    );
    expect(page.total).toBe(100);
    expect(page.data).toHaveLength(2);
    expect(page.data[0]?.name).toBe('scan.pdf');
    expect(page.data[1]?.conversationId).toBeUndefined();
    expect(page.pagination.hasNext).toBe(true);
    expect(page.pagination.hasPrev).toBe(false);
    expect(lastSkip).toBe(0);
    expect(lastLimit).toBe(10);
    expect(lastSort).toBeNull();
    const combined = lastFindFilter();
    expect((combined['conversationId'] as ObjectId).toString()).toBe(CONV);
    expect((combined['messageId'] as ObjectId).toString()).toBe(MSG);
    expect(combined['type']).toBe('application/pdf');
    expect(combined['name']).toEqual({ $regex: 'scan', $options: 'i' });

    const middle = await repo.findByUser(USER, { type: 'image/png' }, { page: 2, limit: 10, offset: 30 });
    expect(middle.pagination.page).toBe(2);
    expect(middle.pagination.hasPrev).toBe(true);
    expect(middle.pagination.hasNext).toBe(true);
    expect(lastSkip).toBe(30);

    await repo.findByUser(USER, { type: 'image/png' }, { page: 4, limit: 5, offset: 0 });
    expect(lastSkip).toBe(15);

    await repo.findByUser(USER, {}, { page: 0, limit: 0 });
    expect(lastLimit).toBe(20);
    expect(lastSkip).toBe(0);

    await repo.findByUser(USER, {}, { limit: 3, offset: 6 } as never);
    expect(lastLimit).toBe(3);
    expect(lastSkip).toBe(6);

    const pageOnly = await repo.findByUser(USER, {}, { page: 3 } as never);
    expect(pageOnly.pagination.limit).toBe(20);
    expect(lastSkip).toBe(40);

    countDocuments.mockResolvedValue(4);
    const tail = await repo.findByUser(USER, {}, { page: 1, limit: 10, offset: 0 });
    expect(tail.pagination.hasNext).toBe(false);
    expect(tail.pagination.hasPrev).toBe(false);
    expect(tail.total).toBe(4);
  });

  it('crée avec ou sans conversation ni message, supprime et compte à zéro', async () => {
    const created = await repo.create({
      name: 'scan.pdf',
      type: 'application/pdf',
      size: 1200,
      url: '/uploads/scan.pdf',
      uploadedBy: USER,
      conversationId: CONV,
      messageId: MSG,
    });
    expect(created.name).toBe('scan.pdf');
    expect(created._id).toBeInstanceOf(ObjectId);
    expect(save).toHaveBeenCalled();
    const withLinks = AttachmentCtor.mock.calls.at(-1)?.[0] as {
      uploadedBy: ObjectId;
      conversationId: ObjectId;
      messageId: ObjectId;
    };
    expect(withLinks.uploadedBy.toString()).toBe(USER);
    expect(withLinks.conversationId.toString()).toBe(CONV);
    expect(withLinks.messageId.toString()).toBe(MSG);

    const bare = await repo.create({
      name: 'note.txt',
      type: 'text/plain',
      size: 4,
      url: '/uploads/note.txt',
      uploadedBy: USER,
    });
    expect(bare.conversationId).toBeUndefined();
    expect(bare.messageId).toBeUndefined();
    const withoutLinks = AttachmentCtor.mock.calls.at(-1)?.[0] as {
      conversationId?: ObjectId;
      messageId?: ObjectId;
    };
    expect(withoutLinks.conversationId).toBeUndefined();
    expect(withoutLinks.messageId).toBeUndefined();

    expect(await repo.delete(ATT)).toBe(false);
    deleteOne.mockResolvedValueOnce({ deletedCount: 1 });
    expect(await repo.delete(ATT)).toBe(true);
    deleteOne.mockResolvedValueOnce({ deletedCount: 0 });
    expect(await repo.delete(ATT)).toBe(false);

    expect(await repo.deleteByMessage(MSG)).toBe(0);
    deleteMany.mockResolvedValueOnce({ deletedCount: 3 });
    expect(await repo.deleteByMessage(MSG)).toBe(3);
    deleteMany.mockResolvedValueOnce({ deletedCount: 0 });
    expect(await repo.deleteByMessage(MSG)).toBe(0);
  });

  it('propage un identifiant invalide et les pannes de lecture', async () => {
    await expect(repo.findById('pas-un-id')).rejects.toThrow();
    await expect(repo.findByUser('pas-un-id')).rejects.toThrow();
    await expect(repo.findByUser(USER, { conversationId: 'pas-un-id' })).rejects.toThrow();
    await expect(repo.findByUser(USER, { messageId: 'pas-un-id' })).rejects.toThrow();
    await expect(repo.create({
      name: 'x',
      type: 'text/plain',
      size: 1,
      url: '/x',
      uploadedBy: 'pas-un-id',
    })).rejects.toThrow();
    await expect(repo.create({
      name: 'x',
      type: 'text/plain',
      size: 1,
      url: '/x',
      uploadedBy: USER,
      conversationId: 'pas-un-id',
    })).rejects.toThrow();
    await expect(repo.create({
      name: 'x',
      type: 'text/plain',
      size: 1,
      url: '/x',
      uploadedBy: USER,
      messageId: 'pas-un-id',
    })).rejects.toThrow();
    await expect(repo.delete('pas-un-id')).rejects.toThrow();
    await expect(repo.deleteByMessage('pas-un-id')).rejects.toThrow();
    expect(captureException).toHaveBeenCalled();

    findById.mockRejectedValueOnce(dbError);
    await expect(repo.findById(ATT)).rejects.toThrow('base indisponible');
    countDocuments.mockRejectedValueOnce(dbError);
    await expect(repo.findByUser(USER)).rejects.toThrow('base indisponible');
    save.mockRejectedValueOnce(dbError);
    await expect(repo.create({
      name: 'x',
      type: 'text/plain',
      size: 1,
      url: '/x',
      uploadedBy: USER,
    })).rejects.toThrow('base indisponible');
    deleteOne.mockRejectedValueOnce(dbError);
    await expect(repo.delete(ATT)).rejects.toThrow('base indisponible');
    deleteMany.mockRejectedValueOnce(dbError);
    await expect(repo.deleteByMessage(MSG)).rejects.toThrow('base indisponible');
  });
});
