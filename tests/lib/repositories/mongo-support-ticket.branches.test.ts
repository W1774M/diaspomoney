// @vitest-environment node
/**
 * Branches de MongoSupportTicketRepository avec le modèle Mongoose mocké.
 */
import { ObjectId } from 'mongodb';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const {
  findById,
  find,
  countDocuments,
  findByIdAndUpdate,
  updateOne,
  deleteOne,
  save,
  TicketCtor,
  captureException,
  dbConnect,
} = vi.hoisted(() => {
  const save = vi.fn();
  const TicketCtor = vi.fn(function TicketCtor(this: Record<string, unknown>, data: Record<string, unknown>) {
    Object.assign(this, data, {
      _id: new ObjectId(),
      status: data['status'] ?? 'open',
      priority: data['priority'] ?? 'low',
      createdAt: data['createdAt'] ?? new Date('2026-03-01T00:00:00Z'),
      updatedAt: data['updatedAt'] ?? new Date('2026-03-02T00:00:00Z'),
      save,
    });
  });
  return {
    findById: vi.fn(),
    find: vi.fn(),
    countDocuments: vi.fn(),
    findByIdAndUpdate: vi.fn(),
    updateOne: vi.fn(),
    deleteOne: vi.fn(),
    save,
    TicketCtor,
    captureException: vi.fn(),
    dbConnect: vi.fn(async () => undefined),
  };
});

vi.mock('@/models/SupportTicket', () => ({
  default: Object.assign(TicketCtor, {
    findById,
    find,
    countDocuments,
    findByIdAndUpdate,
    updateOne,
    deleteOne,
  }),
}));
vi.mock('@/lib/mongodb', () => ({ default: dbConnect, mongoClient: Promise.resolve(null) }));
vi.mock('@sentry/nextjs', () => ({ captureException }));
vi.mock('@/lib/logger', () => ({
  childLogger: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() }),
}));
vi.mock('@/lib/decorators/log.decorator', () => ({
  Log: () => (_target: unknown, _key: string, descriptor: PropertyDescriptor) => descriptor,
}));
vi.mock('@/lib/decorators/cache.decorator', () => ({
  Cacheable: () => (_target: unknown, _key: string, descriptor: PropertyDescriptor) => descriptor,
  InvalidateCache: () => (_target: unknown, _key: string, descriptor: PropertyDescriptor) => descriptor,
}));

import { MongoSupportTicketRepository } from '@/repositories/implementations/MongoSupportTicketRepository';

const TICKET = '507f1f77bcf86cd799439011';
const USER = '507f1f77bcf86cd799439012';
const MSG = '507f1f77bcf86cd799439013';
const dbError = new Error('base indisponible');
const sorts: unknown[] = [];

function ticket(extra: Record<string, unknown> = {}) {
  return {
    _id: new ObjectId(TICKET),
    userId: USER,
    subject: 'Aide',
    description: 'Détail',
    type: 'TECHNICAL',
    status: 'open',
    priority: 'low',
    assignedTo: USER,
    messages: [{ toString: () => MSG }, 'plain'],
    attachments: ['file-1'],
    createdAt: new Date('2026-01-01T00:00:00Z'),
    updatedAt: new Date('2026-01-02T00:00:00Z'),
    resolvedAt: new Date('2026-01-03T00:00:00Z'),
    closedAt: new Date('2026-01-04T00:00:00Z'),
    ...extra,
  };
}

function chain(rows: unknown[]) {
  const query: {
    sort: (value: unknown) => typeof query;
    skip: (value: unknown) => typeof query;
    limit: (value: unknown) => typeof query;
    lean: () => Promise<unknown[]>;
  } = {
    sort: (value: unknown) => {
      sorts.push(value);
      return query;
    },
    skip: () => query,
    limit: () => query,
    lean: async () => rows,
  };
  return query;
}

describe('MongoSupportTicketRepository — branches', () => {
  const repo = new MongoSupportTicketRepository();
  let rows: unknown[] = [];

  beforeEach(() => {
    vi.clearAllMocks();
    sorts.length = 0;
    rows = [ticket()];
    find.mockImplementation(() => chain(rows));
    countDocuments.mockResolvedValue(1);
    findById.mockResolvedValue(ticket());
    save.mockResolvedValue(undefined);
  });

  it('trouve un ticket, le mappe, ou renvoie null', async () => {
    const found = await repo.findById(TICKET);
    expect(found).toMatchObject({
      id: TICKET,
      subject: 'Aide',
      description: 'Détail',
      type: 'TECHNICAL',
      status: 'open',
      priority: 'low',
      messages: [MSG, 'plain'],
      attachments: ['file-1'],
    });
    expect(dbConnect).toHaveBeenCalled();

    findById.mockResolvedValueOnce(null);
    expect(await repo.findById(TICKET)).toBeNull();

    findById.mockResolvedValueOnce({
      id: 'legacy',
      userId: USER,
      status: 'OPEN',
      priority: 'LOW',
    });
    const legacy = await repo.findById(TICKET);
    expect(legacy?.id).toBe('legacy');
    expect(legacy?.description).toBe('');
    expect(legacy?.type).toBe('GENERAL');
    expect(legacy?.messages).toEqual([]);
    expect(legacy?.attachments).toEqual([]);
    expect(legacy?.createdAt).toBeInstanceOf(Date);
    expect(legacy?.updatedAt).toEqual(legacy?.createdAt);
  });

  it('normalise tous les statuts et priorités', async () => {
    const statuses: Array<[string, string]> = [
      ['open', 'open'],
      ['in_progress', 'in_progress'],
      ['resolved', 'resolved'],
      ['closed', 'closed'],
      ['OPEN', 'open'],
      ['IN_PROGRESS', 'in_progress'],
      ['RESOLVED', 'resolved'],
      ['CLOSED', 'closed'],
      ['Weird', 'open'],
      ['', 'open'],
    ];
    for (const [raw, expected] of statuses) {
      findById.mockResolvedValueOnce(ticket({ status: raw, priority: 'low' }));
      expect((await repo.findById(TICKET))?.status).toBe(expected);
    }
    const priorities: Array<[string, string]> = [
      ['low', 'low'],
      ['medium', 'medium'],
      ['high', 'high'],
      ['urgent', 'urgent'],
      ['LOW', 'low'],
      ['MEDIUM', 'medium'],
      ['HIGH', 'high'],
      ['URGENT', 'urgent'],
      ['Urgent', 'urgent'],
      ['', 'medium'],
    ];
    for (const [raw, expected] of priorities) {
      findById.mockResolvedValueOnce(ticket({ priority: raw }));
      expect((await repo.findById(TICKET))?.priority).toBe(expected);
    }
  });

  it('pagine par utilisateur et par statut', async () => {
    countDocuments.mockResolvedValue(50);
    const defaults = await repo.findByUser(USER);
    const byStatus = await repo.findByStatus('open');
    expect(defaults.pagination).toMatchObject({ page: 1, limit: 20, offset: 0, hasNext: true, hasPrev: false });
    expect(byStatus.pagination.pages).toBe(3);
    expect(sorts).toEqual([{ createdAt: -1 }, { createdAt: -1 }]);

    const custom = await repo.findByUser(USER, { page: 3, limit: 20, sort: { subject: 1 } });
    const customStatus = await repo.findByStatus('closed', { page: 1, limit: 5, offset: 10, sort: { priority: -1 } });
    expect(custom.pagination).toMatchObject({ page: 3, offset: 40, hasNext: false, hasPrev: true });
    expect(customStatus.pagination).toMatchObject({ offset: 10, hasPrev: true, limit: 5 });
    expect(sorts).toContainEqual({ subject: 1 });
    expect(sorts).toContainEqual({ priority: -1 });

    rows = [];
    countDocuments.mockResolvedValue(0);
    expect((await repo.findByStatus('resolved')).data).toEqual([]);
  });

  it('crée, met à jour, ajoute un message et supprime', async () => {
    const created = await repo.create({
      userId: USER,
      subject: 'Nouveau',
      assignedTo: USER,
      messages: [MSG],
    });
    expect(created.subject).toBe('Nouveau');
    expect(save).toHaveBeenCalled();
    expect(TicketCtor).toHaveBeenCalledWith(expect.objectContaining({ userId: expect.any(ObjectId) }));

    await repo.create({ userId: USER, subject: 'Seul' });
    const second = TicketCtor.mock.calls.at(-1)?.[0] as { assignedTo?: unknown; messages?: unknown };
    expect(second.assignedTo).toBeUndefined();
    expect(second.messages).toBeUndefined();

    findByIdAndUpdate.mockResolvedValueOnce(ticket({ subject: 'Maj' }));
    expect((await repo.update(TICKET, { subject: 'Maj' }))?.subject).toBe('Maj');
    findByIdAndUpdate.mockResolvedValueOnce(null);
    expect(await repo.update(TICKET, { subject: 'Maj' })).toBeNull();

    updateOne.mockResolvedValue({});
    expect(await repo.addMessage(TICKET, MSG)).toBe(true);

    deleteOne.mockResolvedValueOnce({ deletedCount: 0 });
    expect(await repo.delete(TICKET)).toBe(false);
    deleteOne.mockResolvedValueOnce({ deletedCount: 2 });
    expect(await repo.delete(TICKET)).toBe(true);
    deleteOne.mockResolvedValueOnce({});
    expect(await repo.delete(TICKET)).toBe(false);
  });

  it('signale les pannes à Sentry', async () => {
    findById.mockRejectedValue(dbError);
    await expect(repo.findById('pas-un-id')).rejects.toBeDefined();
    find.mockImplementation(() => { throw dbError; });
    await expect(repo.findByUser(USER)).rejects.toBe(dbError);
    await expect(repo.findByStatus('open')).rejects.toBe(dbError);
    save.mockRejectedValue(dbError);
    await expect(repo.create({ userId: USER })).rejects.toBe(dbError);
    findByIdAndUpdate.mockRejectedValue(dbError);
    await expect(repo.update(TICKET, {})).rejects.toBe(dbError);
    updateOne.mockRejectedValue(dbError);
    await expect(repo.addMessage(TICKET, MSG)).rejects.toBe(dbError);
    deleteOne.mockRejectedValue(dbError);
    await expect(repo.delete(TICKET)).rejects.toBe(dbError);
    deleteOne.mockResolvedValue(null);
    await expect(repo.delete(TICKET)).rejects.toBeDefined();
    expect(captureException).toHaveBeenCalled();
  });
});
