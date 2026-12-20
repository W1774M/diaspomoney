// @vitest-environment node
/**
 * Branches de MongoMessageRepository non couvertes par le test de service.
 * Le dépôt passe par le modèle Message, pas par mongoClient.
 */
import { ObjectId } from 'mongodb';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const {
  findById,
  find,
  countDocuments,
  updateOne,
  updateMany,
  deleteOne,
  save,
  MessageCtor,
  captureException,
} = vi.hoisted(() => {
  const save = vi.fn();
  const MessageCtor = vi.fn(function (this: Record<string, unknown>, data: Record<string, unknown>) {
    Object.assign(this, data, {
      _id: new ObjectId(),
      createdAt: new Date('2026-06-01T00:00:00.000Z'),
      updatedAt: new Date('2026-06-02T00:00:00.000Z'),
      save,
    });
  });
  return {
    findById: vi.fn(),
    find: vi.fn(),
    countDocuments: vi.fn(),
    updateOne: vi.fn(),
    updateMany: vi.fn(),
    deleteOne: vi.fn(),
    save,
    MessageCtor,
    captureException: vi.fn(),
  };
});

vi.mock('@/models/Message', () => ({
  default: Object.assign(MessageCtor, {
    findById,
    find,
    countDocuments,
    updateOne,
    updateMany,
    deleteOne,
  }),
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

import { MongoMessageRepository } from '@/repositories/implementations/MongoMessageRepository';

const CONV = '507f1f77bcf86cd799439011';
const USER = '507f1f77bcf86cd799439012';
const MSG = '507f1f77bcf86cd799439013';
const dbError = new Error('base indisponible');

let leanRows: unknown[] = [];
let lastSort: unknown = null;
let lastSkip: unknown = null;
let lastLimit: unknown = null;
const lean = vi.fn(async () => leanRows);

function chain() {
  const query = {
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
    lean,
  };
  return query;
}

describe('MongoMessageRepository — branches', () => {
  let repo: MongoMessageRepository;

  beforeEach(() => {
    findById.mockReset();
    find.mockReset();
    countDocuments.mockReset();
    updateOne.mockReset();
    updateMany.mockReset();
    deleteOne.mockReset();
    save.mockReset();
    captureException.mockReset();
    MessageCtor.mockClear();
    lean.mockReset();
    leanRows = [];
    lastSort = null;
    lastSkip = null;
    lastLimit = null;
    save.mockResolvedValue(undefined);
    lean.mockImplementation(async () => leanRows);
    find.mockImplementation(() => chain());
    findById.mockResolvedValue(null);
    countDocuments.mockResolvedValue(0);
    updateOne.mockResolvedValue({ modifiedCount: 1 });
    updateMany.mockResolvedValue({ modifiedCount: 0 });
    deleteOne.mockResolvedValue({ deletedCount: 0 });
    repo = new MongoMessageRepository();
  });

  it('mappe les messages incomplets et inverse la page', async () => {
    expect(await repo.findById(MSG)).toBeNull();

    findById.mockResolvedValueOnce({
      _id: new ObjectId(MSG),
      text: 'plein',
      createdAt: new Date('2026-01-01T00:00:00.000Z'),
      updatedAt: new Date('2026-01-03T00:00:00.000Z'),
      attachments: ['deja-texte'],
      read: true,
      readAt: new Date('2026-01-04T00:00:00.000Z'),
      conversationId: CONV,
      senderId: USER,
    });
    const full = await repo.findById(MSG);
    expect(full?.id).toBe(MSG);
    expect(full?.text).toBe('plein');
    expect(full?.attachments).toEqual(['deja-texte']);
    expect(full?.readAt).toEqual(new Date('2026-01-04T00:00:00.000Z'));
    expect(full?.updatedAt).toEqual(new Date('2026-01-03T00:00:00.000Z'));
    expect(full?.createdAt).toEqual(new Date('2026-01-01T00:00:00.000Z'));

    findById.mockResolvedValueOnce({});
    const blank = await repo.findById(MSG);
    expect(blank?.id).toBe('');
    expect(blank?.attachments).toBeUndefined();
    expect(blank?.createdAt).toBeInstanceOf(Date);
    expect(blank?.updatedAt).toBe(blank?.createdAt);

    const bareAttachment = Object.create(null) as object;
    leanRows = [
      {
        _id: new ObjectId(MSG),
        text: 'un',
        createdAt: new Date('2026-01-01T00:00:00.000Z'),
        read: true,
        readAt: new Date('2026-01-02T00:00:00.000Z'),
      },
      {
        id: 'sans-underscore',
        text: 'deux',
        attachments: [new ObjectId(USER), bareAttachment],
      },
    ];
    countDocuments.mockResolvedValue(100);
    const page = await repo.findByConversation(CONV, { limit: 10, page: 2 });
    expect(page.data[0]?.text).toBe('deux');
    expect(page.data[0]?.id).toBe('sans-underscore');
    expect(page.data[0]?.attachments?.[0]).toBe(USER);
    expect(page.data[0]?.attachments?.[1]).toBe(bareAttachment);
    expect(page.data[0]?.updatedAt).toBe(page.data[0]?.createdAt);
    expect(page.data[1]?.text).toBe('un');
    expect(page.data[1]?.id).toBe(MSG);
    expect(page.data[1]?.readAt).toEqual(new Date('2026-01-02T00:00:00.000Z'));
    expect(page.data[1]?.updatedAt).toBe(page.data[1]?.createdAt);
    expect(page.pagination).toMatchObject({
      page: 2,
      limit: 10,
      offset: 10,
      pages: 10,
      total: 100,
      hasNext: true,
      hasPrev: true,
    });
    expect(lastSkip).toBe(10);
    expect(lastLimit).toBe(10);
    expect(lastSort).toEqual({ createdAt: -1 });
    const query = find.mock.calls.at(-1) as unknown as [{ conversationId: ObjectId }];
    expect(query[0].conversationId.toString()).toBe(CONV);

    countDocuments.mockResolvedValue(100);
    const defaults = await repo.findByConversation(CONV);
    expect(defaults.pagination.page).toBe(1);
    expect(defaults.pagination.limit).toBe(50);
    expect(defaults.pagination.offset).toBe(0);
    expect(defaults.pagination.hasNext).toBe(true);
    expect(defaults.pagination.hasPrev).toBe(false);
    expect(lastLimit).toBe(50);
    expect(lastSkip).toBe(0);
    expect(lastSort).toEqual({ createdAt: -1 });

    await repo.findByConversation(CONV, {} as never);
    expect(lastSort).toEqual({ createdAt: -1 });
    expect(lastLimit).toBe(50);

    countDocuments.mockResolvedValue(30);
    const offsetPage = await repo.findByConversation(CONV, {
      limit: 10,
      offset: 20,
      page: 4,
      sort: { createdAt: 1, text: -1 },
    } as never);
    expect(lastSkip).toBe(20);
    expect(lastLimit).toBe(10);
    expect(lastSort).toEqual({ createdAt: 1, text: -1 });
    expect(offsetPage.pagination.page).toBe(1);
    expect(offsetPage.pagination.hasNext).toBe(false);
    expect(offsetPage.pagination.hasPrev).toBe(true);

    countDocuments.mockResolvedValue(200);
    const second = await repo.findByConversation(CONV, { page: 2 } as never);
    expect(lastLimit).toBe(50);
    expect(lastSkip).toBe(50);
    expect(second.pagination.page).toBe(2);
    expect(second.pagination.hasNext).toBe(true);
    expect(second.pagination.hasPrev).toBe(true);

    await repo.findByConversation(CONV, { sort: {} } as never);
    expect(lastSort).toEqual({});

    await repo.findByConversation(CONV, { limit: 0, page: 3 } as never);
    expect(lastLimit).toBe(50);
    expect(lastSkip).toBe(100);

    await repo.findByConversation(CONV, { limit: 5, offset: 0, page: 2 } as never);
    expect(lastSkip).toBe(5);
    expect(lastLimit).toBe(5);

    countDocuments.mockResolvedValue(0);
    leanRows = [];
    const empty = await repo.findByConversation(CONV, { limit: 10, page: 1 });
    expect(empty.data).toEqual([]);
    expect(empty.pagination.pages).toBe(0);
    expect(empty.pagination.hasNext).toBe(false);
    expect(empty.pagination.hasPrev).toBe(false);
  });

  it('crée avec ou sans pièces jointes', async () => {
    const created = await repo.create({
      conversationId: CONV,
      senderId: USER,
      text: 'bonjour',
      attachments: [MSG],
    } as never);
    expect(save).toHaveBeenCalled();
    expect(created.text).toBe('bonjour');
    expect(created.attachments).toEqual([MSG]);
    expect(created.createdAt).toEqual(new Date('2026-06-01T00:00:00.000Z'));
    expect(created.updatedAt).toEqual(new Date('2026-06-02T00:00:00.000Z'));
    const arg = MessageCtor.mock.calls.at(-1)?.[0] as {
      conversationId: ObjectId;
      senderId: ObjectId;
      attachments?: ObjectId[];
    };
    expect(arg.conversationId.toString()).toBe(CONV);
    expect(arg.senderId.toString()).toBe(USER);
    expect(arg.attachments?.[0]?.toString()).toBe(MSG);

    const bare = await repo.create({
      conversationId: CONV,
      senderId: USER,
      text: 'nu',
    } as never);
    expect(bare.attachments).toBeUndefined();
    expect(bare.text).toBe('nu');
    const bareArg = MessageCtor.mock.calls.at(-1)?.[0] as { attachments?: ObjectId[] };
    expect(bareArg.attachments).toBeUndefined();

    save.mockRejectedValueOnce(dbError);
    await expect(
      repo.create({ conversationId: CONV, senderId: USER, text: 'x' } as never),
    ).rejects.toThrow('base indisponible');
    await expect(
      repo.create({ conversationId: 'pas-un-id', senderId: USER, text: 'x' } as never),
    ).rejects.toThrow();
    expect(captureException).toHaveBeenCalled();
  });

  it('marque lu, compte les non-lus et supprime', async () => {
    expect(await repo.markAsRead(MSG, USER)).toBe(true);
    const update = updateOne.mock.calls.at(-1) as unknown as [unknown, { $set: { read: boolean; readAt: Date } }];
    expect(update[1].$set.read).toBe(true);
    expect(update[1].$set.readAt).toBeInstanceOf(Date);

    updateMany.mockResolvedValueOnce({ modifiedCount: 0 });
    expect(await repo.markConversationAsRead(CONV, USER)).toBe(0);
    updateMany.mockResolvedValueOnce({ modifiedCount: 4 });
    expect(await repo.markConversationAsRead(CONV, USER)).toBe(4);
    const many = updateMany.mock.calls.at(-1) as unknown as [Record<string, unknown>, { $set: { read: boolean } }];
    expect(many[1].$set.read).toBe(true);

    deleteOne.mockResolvedValueOnce({ deletedCount: 1 });
    expect(await repo.delete(MSG)).toBe(true);
    deleteOne.mockResolvedValueOnce({ deletedCount: 0 });
    expect(await repo.delete(MSG)).toBe(false);
    deleteOne.mockResolvedValueOnce({});
    expect(await repo.delete(MSG)).toBe(false);
    deleteOne.mockResolvedValueOnce({ deletedCount: -1 });
    expect(await repo.delete(MSG)).toBe(false);

    countDocuments.mockResolvedValueOnce(0);
    expect(await repo.countUnread(CONV, USER)).toBe(0);
    countDocuments.mockResolvedValueOnce(6);
    expect(await repo.countUnread(CONV, USER)).toBe(6);
    const unread = countDocuments.mock.calls.at(-1) as unknown as [Record<string, unknown>];
    expect(unread[0]['read']).toBe(false);
  });

  it('propage les erreurs Mongo', async () => {
    findById.mockRejectedValueOnce(dbError);
    await expect(repo.findById(MSG)).rejects.toThrow('base indisponible');
    await expect(repo.findById('pas-un-id')).rejects.toThrow();

    lean.mockRejectedValueOnce(dbError);
    await expect(repo.findByConversation(CONV)).rejects.toThrow('base indisponible');
    await expect(repo.findByConversation('pas-un-id')).rejects.toThrow();

    updateOne.mockRejectedValueOnce(dbError);
    await expect(repo.markAsRead(MSG, USER)).rejects.toThrow('base indisponible');
    await expect(repo.markAsRead('pas-un-id', USER)).rejects.toThrow();

    updateMany.mockRejectedValueOnce(dbError);
    await expect(repo.markConversationAsRead(CONV, USER)).rejects.toThrow('base indisponible');
    await expect(repo.markConversationAsRead(CONV, 'pas-un-id')).rejects.toThrow();

    deleteOne.mockRejectedValueOnce(dbError);
    await expect(repo.delete(MSG)).rejects.toThrow('base indisponible');
    await expect(repo.delete('pas-un-id')).rejects.toThrow();

    countDocuments.mockRejectedValueOnce(dbError);
    await expect(repo.countUnread(CONV, USER)).rejects.toThrow('base indisponible');
    await expect(repo.countUnread('pas-un-id', USER)).rejects.toThrow();
    expect(captureException).toHaveBeenCalled();
  });
});
