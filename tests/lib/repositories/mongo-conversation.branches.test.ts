// @vitest-environment node
/**
 * Branches de MongoConversationRepository.
 * Le dépôt passe par le modèle Conversation ; mongoClient est tout de même remplacé.
 */
import { ObjectId } from 'mongodb';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const {
  findById,
  find,
  findOne,
  countDocuments,
  findByIdAndUpdate,
  updateOne,
  deleteOne,
  save,
  connect,
  ConversationCtor,
  toArray,
  lean,
  captureException,
} = vi.hoisted(() => {
  const save = vi.fn();
  const toArray = vi.fn();
  const lean = vi.fn();
  const ConversationCtor = vi.fn(function (this: Record<string, unknown>, data: Record<string, unknown>) {
    Object.assign(this, data, {
      _id: new ObjectId('507f1f77bcf86cd799439011'),
      createdAt: new Date('2026-04-01T00:00:00.000Z'),
      updatedAt: new Date('2026-04-02T00:00:00.000Z'),
      save,
    });
  });
  return {
    findById: vi.fn(),
    find: vi.fn(),
    findOne: vi.fn(),
    countDocuments: vi.fn(),
    findByIdAndUpdate: vi.fn(),
    updateOne: vi.fn(),
    deleteOne: vi.fn(),
    save,
    connect: vi.fn(async () => undefined),
    ConversationCtor,
    toArray,
    lean,
    captureException: vi.fn(),
  };
});

vi.mock('@/models/Conversation', () => ({
  default: Object.assign(ConversationCtor, {
    findById,
    find,
    findOne,
    countDocuments,
    findByIdAndUpdate,
    updateOne,
    deleteOne,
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
  default: connect,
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

import { MongoConversationRepository } from '@/repositories/implementations/MongoConversationRepository';

const CONV = '507f1f77bcf86cd799439011';
const USER = '507f1f77bcf86cd799439012';
const OTHER = '507f1f77bcf86cd799439013';
const dbError = new Error('base indisponible');

let leanRows: unknown[] = [];
let leanDoc: Record<string, unknown> | null = null;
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

function lastOneFilter(): Record<string, unknown> {
  const call = findOne.mock.calls.at(-1);
  return (call?.[0] ?? {}) as Record<string, unknown>;
}

describe('MongoConversationRepository — branches', () => {
  let repo: MongoConversationRepository;

  beforeEach(() => {
    findById.mockReset();
    find.mockReset();
    findOne.mockReset();
    countDocuments.mockReset();
    findByIdAndUpdate.mockReset();
    updateOne.mockReset();
    deleteOne.mockReset();
    save.mockReset();
    connect.mockReset();
    ConversationCtor.mockClear();
    toArray.mockReset();
    lean.mockReset();
    captureException.mockReset();
    leanRows = [];
    leanDoc = null;
    lastSort = null;
    lastSkip = null;
    lastLimit = null;
    connect.mockResolvedValue(undefined);
    save.mockResolvedValue(undefined);
    lean.mockImplementation(async () => leanRows);
    toArray.mockResolvedValue([]);
    find.mockImplementation(() => chain());
    findOne.mockImplementation(() => ({ lean: async () => leanDoc }));
    findById.mockResolvedValue(null);
    countDocuments.mockResolvedValue(0);
    findByIdAndUpdate.mockResolvedValue(null);
    updateOne.mockResolvedValue({ modifiedCount: 1 });
    deleteOne.mockResolvedValue({ deletedCount: 0 });
    repo = new MongoConversationRepository();
  });

  it('mappe une conversation complète, une conversation partielle et une conversation vide', async () => {
    expect(await repo.findById(CONV)).toBeNull();

    const bareParticipant = Object.create(null) as Record<string, never>;
    findById.mockResolvedValueOnce({
      _id: new ObjectId(CONV),
      participants: [new ObjectId(USER), 'texte-libre', bareParticipant],
      type: 'user',
      lastMessage: 'bonjour',
      lastMessageAt: new Date('2026-05-01T00:00:00.000Z'),
      unreadCount: { [USER]: 2 },
      createdAt: new Date('2026-04-01T00:00:00.000Z'),
      updatedAt: new Date('2026-04-02T00:00:00.000Z'),
    });
    const full = await repo.findById(CONV);
    expect(full?.id).toBe(CONV);
    expect(full?._id).toBe(CONV);
    expect(full?.participants?.[0]).toBe(USER);
    expect(full?.participants?.[1]).toBe('texte-libre');
    expect(full?.participants?.[2]).toBe(bareParticipant);
    expect(full?.type).toBe('user');
    expect(full?.lastMessage).toBe('bonjour');
    expect(full?.lastMessageAt).toEqual(new Date('2026-05-01T00:00:00.000Z'));
    expect(full?.unreadCount).toEqual({ [USER]: 2 });
    expect(full?.createdAt).toEqual(new Date('2026-04-01T00:00:00.000Z'));
    expect(full?.updatedAt).toEqual(new Date('2026-04-02T00:00:00.000Z'));

    findById.mockResolvedValueOnce({
      id: 'conv-legacy',
      participants: [new ObjectId(OTHER)],
      type: 'support',
      createdAt: new Date('2026-03-01T00:00:00.000Z'),
    });
    const legacy = await repo.findById(CONV);
    expect(legacy?.id).toBe('conv-legacy');
    expect(legacy?.participants).toEqual([OTHER]);
    expect(legacy?.unreadCount).toEqual({});
    expect(legacy?.lastMessage).toBeUndefined();
    expect(legacy?.updatedAt).toEqual(legacy?.createdAt);

    findById.mockResolvedValueOnce({ type: 'support' });
    const sparse = await repo.findById(CONV);
    expect(sparse?.id).toBe('');
    expect(sparse?._id).toBe('');
    expect(sparse?.participants).toBeUndefined();
    expect(sparse?.unreadCount).toEqual({});
    expect(sparse?.lastMessage).toBeUndefined();
    expect(sparse?.updatedAt).toBe(sparse?.createdAt);
    expect(sparse?.createdAt).toBeInstanceOf(Date);
  });

  it('pagine par défaut, par page, par offset et avec un tri ascendant ou descendant', async () => {
    countDocuments.mockResolvedValue(100);
    leanRows = [{
      _id: new ObjectId(CONV),
      participants: [new ObjectId(USER)],
      type: 'user',
      lastMessage: 'bonjour',
      unreadCount: { [USER]: 1 },
      createdAt: new Date('2026-04-01T00:00:00.000Z'),
      updatedAt: new Date('2026-04-02T00:00:00.000Z'),
    }];
    const defaults = await repo.findByParticipant(USER);
    expect(defaults.pagination).toMatchObject({ page: 1, limit: 20, hasNext: true, hasPrev: false, total: 100 });
    expect(defaults.data[0]?.id).toBe(CONV);
    expect(defaults.data[0]?.participants).toEqual([USER]);
    expect(lastSort).toEqual({ lastMessageAt: -1 });
    expect(lastSkip).toBe(0);
    expect(lastLimit).toBe(20);
    expect(connect).toHaveBeenCalled();

    const asc = await repo.findByParticipant(USER, { page: 2, limit: 5, sort: { lastMessageAt: 1 } });
    expect(lastSort).toEqual({ lastMessageAt: 1 });
    expect(lastSkip).toBe(5);
    expect(lastLimit).toBe(5);
    expect(asc.pagination.hasPrev).toBe(true);
    expect(asc.pagination.hasNext).toBe(true);
    expect(asc.pagination.page).toBe(2);

    const desc = await repo.findByParticipant(USER, { page: 1, limit: 10, offset: 30, sort: { createdAt: -1 } });
    expect(lastSort).toEqual({ createdAt: -1 });
    expect(lastSkip).toBe(30);
    expect(desc.pagination.page).toBe(1);
    expect(desc.pagination.hasPrev).toBe(true);
    expect(desc.pagination.hasNext).toBe(true);

    await repo.findByParticipant(USER, { page: 3, limit: 10, offset: 0 });
    expect(lastSkip).toBe(20);

    await repo.findByParticipant(USER, { page: 0, limit: 0 });
    expect(lastLimit).toBe(20);
    expect(lastSkip).toBe(0);

    await repo.findByParticipant(USER, { limit: 4, offset: 8 } as never);
    expect(lastLimit).toBe(4);
    expect(lastSkip).toBe(8);

    const pageOnly = await repo.findByParticipant(USER, { page: 2 } as never);
    expect(pageOnly.pagination.limit).toBe(20);
    expect(lastSkip).toBe(20);

    countDocuments.mockResolvedValue(0);
    leanRows = [];
    const empty = await repo.findByParticipant(USER, { page: 1, limit: 10 });
    expect(empty.total).toBe(0);
    expect(empty.data).toEqual([]);
    expect(empty.pagination.hasNext).toBe(false);
    expect(empty.pagination.hasPrev).toBe(false);
    expect(empty.pagination.pages).toBe(0);
  });

  it('retrouve par participants avec ou sans type', async () => {
    leanDoc = null;
    expect(await repo.findByParticipants([USER, OTHER])).toBeNull();
    expect(lastOneFilter()).toEqual({
      participants: { $all: [expect.any(ObjectId), expect.any(ObjectId)] },
    });
    expect(lastOneFilter()).not.toHaveProperty('type');

    leanDoc = {
      _id: new ObjectId(CONV),
      participants: [new ObjectId(USER), 'texte-libre'],
      type: 'support',
      lastMessage: 'aide',
      unreadCount: { [USER]: 1 },
      createdAt: new Date('2026-04-01T00:00:00.000Z'),
      updatedAt: new Date('2026-04-02T00:00:00.000Z'),
    };
    const found = await repo.findByParticipants([USER, OTHER], 'support');
    expect(found?.type).toBe('support');
    expect(found?.lastMessage).toBe('aide');
    expect(found?.participants).toEqual([USER, 'texte-libre']);
    expect(lastOneFilter()['type']).toBe('support');

    await repo.findByParticipants([USER, OTHER], 'user');
    expect(lastOneFilter()['type']).toBe('user');

    leanDoc = { type: 'user' };
    const sparse = await repo.findByParticipants([USER]);
    expect(sparse?.id).toBe('');
    expect(sparse?.participants).toBeUndefined();
    expect(sparse?.unreadCount).toEqual({});
  });

  it('crée avec ou sans participants, met à jour, compte les non-lus et supprime', async () => {
    const created = await repo.create({
      participants: [USER, OTHER],
      type: 'support',
      lastMessage: 'bonjour',
      lastMessageAt: new Date('2026-05-01T00:00:00.000Z'),
      unreadCount: { [USER]: 1 },
    });
    expect(created.id).toBe(CONV);
    expect(created.participants).toEqual([USER, OTHER]);
    expect(created.type).toBe('support');
    expect(created.lastMessage).toBe('bonjour');
    expect(created.unreadCount).toEqual({ [USER]: 1 });
    const withParticipants = ConversationCtor.mock.calls.at(-1)?.[0] as { participants: ObjectId[] };
    expect(withParticipants.participants[0]?.toString()).toBe(USER);
    expect(withParticipants.participants[1]?.toString()).toBe(OTHER);
    expect(save).toHaveBeenCalled();

    const bare = await repo.create({ type: 'user' });
    expect(bare.participants).toBeUndefined();
    const withoutParticipants = ConversationCtor.mock.calls.at(-1)?.[0] as { participants?: unknown };
    expect(withoutParticipants.participants).toBeUndefined();

    expect(await repo.update(CONV, { lastMessage: 'rien' })).toBeNull();
    findByIdAndUpdate.mockResolvedValueOnce({
      _id: new ObjectId(CONV),
      participants: [new ObjectId(USER)],
      type: 'user',
      lastMessage: 'maj',
      createdAt: new Date('2026-04-01T00:00:00.000Z'),
      updatedAt: new Date('2026-04-02T00:00:00.000Z'),
    });
    expect((await repo.update(CONV, { lastMessage: 'maj' }))?.lastMessage).toBe('maj');

    const at = new Date('2026-06-01T00:00:00.000Z');
    expect(await repo.updateLastMessage(CONV, 'salut', at)).toBe(true);
    const messageSet = (updateOne.mock.calls.at(-1)?.[1] as { $set: { lastMessage: string; lastMessageAt: Date } }).$set;
    expect(messageSet.lastMessage).toBe('salut');
    expect(messageSet.lastMessageAt).toEqual(at);

    expect(await repo.incrementUnreadCount(CONV, USER)).toBe(true);
    const inc = (updateOne.mock.calls.at(-1)?.[1] as { $inc: Record<string, number> }).$inc;
    expect(inc[`unreadCount.${USER}`]).toBe(1);

    expect(await repo.resetUnreadCount(CONV, USER)).toBe(true);
    const reset = (updateOne.mock.calls.at(-1)?.[1] as { $set: Record<string, number> }).$set;
    expect(reset[`unreadCount.${USER}`]).toBe(0);

    expect(await repo.delete(CONV)).toBe(false);
    deleteOne.mockResolvedValueOnce({ deletedCount: 1 });
    expect(await repo.delete(CONV)).toBe(true);
    deleteOne.mockResolvedValueOnce({ deletedCount: 0 });
    expect(await repo.delete(CONV)).toBe(false);
  });

  it('propage un identifiant invalide et les pannes d’écriture', async () => {
    await expect(repo.findById('pas-un-id')).rejects.toThrow();
    await expect(repo.findByParticipant('pas-un-id')).rejects.toThrow();
    await expect(repo.findByParticipants(['pas-un-id'])).rejects.toThrow();
    await expect(repo.findByParticipants([USER], 'user')).resolves.toBeNull();
    await expect(repo.create({ participants: ['pas-un-id'], type: 'user' })).rejects.toThrow();
    await expect(repo.update('pas-un-id', { type: 'user' })).rejects.toThrow();
    await expect(repo.updateLastMessage('pas-un-id', 'x', new Date())).rejects.toThrow();
    await expect(repo.incrementUnreadCount('pas-un-id', USER)).rejects.toThrow();
    await expect(repo.resetUnreadCount('pas-un-id', USER)).rejects.toThrow();
    await expect(repo.delete('pas-un-id')).rejects.toThrow();
    expect(captureException).toHaveBeenCalled();

    save.mockRejectedValueOnce(dbError);
    await expect(repo.create({ participants: [USER], type: 'user' })).rejects.toThrow('base indisponible');
    connect.mockRejectedValueOnce(dbError);
    await expect(repo.findById(CONV)).rejects.toThrow('base indisponible');
    countDocuments.mockRejectedValueOnce(dbError);
    await expect(repo.findByParticipant(USER)).rejects.toThrow('base indisponible');
    findOne.mockImplementationOnce(() => {
      throw dbError;
    });
    await expect(repo.findByParticipants([USER, OTHER])).rejects.toThrow('base indisponible');
    updateOne.mockRejectedValueOnce(dbError);
    await expect(repo.updateLastMessage(CONV, 'x', new Date())).rejects.toThrow('base indisponible');
  });
});
