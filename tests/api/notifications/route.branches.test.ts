/**
 * Branches de GET/PATCH/PUT /api/notifications, y compris le mapping UI.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const USER_ID = '507f1f77bcf86cd799439011';
const NOTIF_ID = '507f1f77bcf86cd799439012';

const h = vi.hoisted(() => {
  const toArray = vi.fn(async () => [] as unknown[]);
  const limit = vi.fn((_n: number) => ({ toArray }));
  const skip = vi.fn((_n: number) => ({ limit }));
  const sort = vi.fn((_spec: Record<string, number>) => ({ skip }));
  const find = vi.fn((_filter: Record<string, unknown>) => ({ sort }));
  return {
    auth: vi.fn(),
    toArray,
    limit,
    skip,
    sort,
    find,
    countDocuments: vi.fn(async (_filter: Record<string, unknown>) => 0),
    findOne: vi.fn(async (_filter: Record<string, unknown>) => null as Record<string, unknown> | null),
    updateOne: vi.fn(
      async (_filter: Record<string, unknown>, _update: Record<string, unknown>) => ({
        modifiedCount: 1,
      }),
    ),
    updateMany: vi.fn(
      async (_filter: Record<string, unknown>, _update: Record<string, unknown>) => ({
        modifiedCount: 0,
      }),
    ),
    invalidate: vi.fn(async (_scope: string) => undefined),
  };
});

vi.mock('@/auth', () => ({ auth: () => h.auth() }));
vi.mock('@/lib/cache/redis', () => ({
  invalidateAppCache: (scope: string) => h.invalidate(scope),
}));
vi.mock('@/lib/mongodb', () => ({
  getMongoClient: async () => ({
    db: () => ({
      collection: (_name: string) => ({
        find: (filter: Record<string, unknown>) => h.find(filter),
        countDocuments: (filter: Record<string, unknown>) => h.countDocuments(filter),
        findOne: (filter: Record<string, unknown>) => h.findOne(filter),
        updateOne: (filter: Record<string, unknown>, update: Record<string, unknown>) =>
          h.updateOne(filter, update),
        updateMany: (filter: Record<string, unknown>, update: Record<string, unknown>) =>
          h.updateMany(filter, update),
      }),
    }),
  }),
}));
vi.mock('@/lib/api/error-handler', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/api/error-handler')>();
  return {
    ...actual,
    validateQuery: ((params: URLSearchParams) => {
      const raw = Object.fromEntries(params.entries());
      const page = raw['page'];
      const limit = raw['limit'];
      const status = raw['status'];
      const type = raw['type'];
      return {
        ...(page !== undefined ? { page: Number(page) } : {}),
        ...(limit !== undefined ? { limit: Number(limit) } : {}),
        ...(status !== undefined ? { status } : {}),
        ...(type !== undefined ? { type } : {}),
      };
    }) as typeof actual.validateQuery,
    validateBody: ((body: unknown) => body) as typeof actual.validateBody,
  };
});

import { GET, PATCH, PUT } from '@/app/api/notifications/route';

function call(method: 'GET' | 'PATCH' | 'PUT', url: string, body?: Record<string, unknown>) {
  const request = new NextRequest(url, {
    method,
    headers: { 'Content-Type': 'application/json' },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  if (method === 'GET') return GET(request);
  if (method === 'PATCH') return PATCH(request);
  return PUT(request);
}

beforeEach(() => {
  vi.clearAllMocks();
  h.auth.mockResolvedValue({ user: { id: USER_ID, email: 'user@test.fr' } });
  h.toArray.mockResolvedValue([]);
  h.countDocuments.mockResolvedValue(0);
  h.findOne.mockResolvedValue(null);
  h.updateOne.mockResolvedValue({ modifiedCount: 1 });
  h.updateMany.mockResolvedValue({ modifiedCount: 0 });
});

describe('notifications — session', () => {
  it.each(['GET', 'PATCH', 'PUT'] as const)('%s refuse les sessions incomplètes', async (method) => {
    const sessions: unknown[] = [
      null,
      {},
      { user: { id: USER_ID } },
      { user: { email: 'user@test.fr' } },
      { user: { id: '', email: 'user@test.fr' } },
    ];
    for (const session of sessions) {
      h.auth.mockResolvedValueOnce(session);
      const res = await call(
        method,
        'http://localhost:3000/api/notifications',
        method === 'GET' ? undefined : { notificationId: NOTIF_ID, markAllAsRead: true },
      );
      expect(res.status).toBe(401);
      expect((await res.json()).error).toBe('Non autorisé');
    }
  });
});

describe('GET /api/notifications', () => {
  it('renvoie une liste vide avec la pagination de repli', async () => {
    const res = await call('GET', 'http://localhost:3000/api/notifications');
    const body = await res.json();
    expect(res.status).toBe(200);
    expect(body.notifications).toEqual([]);
    expect(body.unreadCount).toBe(0);
    expect(body.pagination).toMatchObject({ page: 20, limit: 20, total: 0, pages: 0 });
    expect(h.skip).toHaveBeenCalledWith(380);
    expect(h.limit).toHaveBeenCalledWith(20);
    const filter = h.find.mock.calls[0]?.[0] as Record<string, unknown> | undefined;
    expect(filter?.['read']).toBeUndefined();
    expect(filter?.['type']).toBeUndefined();
    expect(filter?.['$or']).toHaveLength(3);
  });

  it('filtre les non lues d’un type et pagine', async () => {
    h.countDocuments.mockResolvedValueOnce(4).mockResolvedValueOnce(4);
    const res = await call(
      'GET',
      'http://localhost:3000/api/notifications?status=unread&type=ALERT&page=2&limit=10',
    );
    const body = await res.json();
    expect(body.pagination).toMatchObject({ page: 2, limit: 10, total: 4, pages: 1 });
    expect(body.unreadCount).toBe(4);
    expect(h.skip).toHaveBeenCalledWith(10);
    expect(h.find).toHaveBeenCalledWith(
      expect.objectContaining({ read: { $ne: true }, type: 'ALERT' }),
    );
  });

  it('filtre les lues, y compris status=all qui n’ajoute pas de filtre read', async () => {
    await call('GET', 'http://localhost:3000/api/notifications?status=read');
    expect(h.find).toHaveBeenCalledWith(expect.objectContaining({ read: true }));

    h.find.mockClear();
    await call('GET', 'http://localhost:3000/api/notifications?status=all&type=');
    const filter = h.find.mock.calls[0]?.[0] as Record<string, unknown> | undefined;
    expect(filter?.['read']).toBeUndefined();
    expect(filter?.['type']).toBeUndefined();
  });

  it('mappe les formes de notification (canaux, dates, métadonnées)', async () => {
    const epoch = 1_700_000_000_000;
    h.toArray.mockResolvedValueOnce([
      {
        _id: { toString: () => '' },
        id: 'from-id',
        type: 'INFO',
        subject: 'Sujet',
        content: 'Corps',
        status: 'SENT',
        read: true,
        createdAt: new Date('2026-01-01T00:00:00.000Z'),
        sentAt: '2026-01-02',
        deliveredAt: { toISOString: () => '2026-01-03T00:00:00.000Z' },
        failedAt: epoch,
        failureReason: 'smtp',
        metadata: { foo: 'bar' },
        channels: [
          'EMAIL',
          { type: 'SMS', enabled: false, priority: 'HIGH' },
          { type: '', enabled: null, priority: '' },
          {},
          { type: 'PUSH', enabled: 0, priority: 'LOW' },
          null,
          4,
        ],
      },
      {
        _id: { toString: () => 'oid-1' },
        read: false,
        createdAt: true,
        sentAt: {},
        deliveredAt: { toISOString: 'nope' },
        failureReason: 5,
        channels: 'EMAIL',
        metadata: 'nope',
        status: '',
        type: '',
        subject: '',
        content: '',
      },
      {
        createdAt: null,
        metadata: null,
        failureReason: '',
        channels: [{ type: 'PUSH', enabled: true, priority: 'LOW' }],
      },
    ]);
    h.countDocuments.mockResolvedValueOnce(3).mockResolvedValueOnce(1);

    const res = await call('GET', 'http://localhost:3000/api/notifications');
    const body = await res.json();
    const [rich, odd, bare] = body.notifications as Array<Record<string, unknown>>;

    expect(rich?.['id']).toBe('from-id');
    expect(rich?.['type']).toBe('INFO');
    expect(rich?.['subject']).toBe('Sujet');
    expect(rich?.['content']).toBe('Corps');
    expect(rich?.['status']).toBe('SENT');
    expect(rich?.['read']).toBe(true);
    expect(rich?.['createdAt']).toBe('2026-01-01T00:00:00.000Z');
    expect(rich?.['sentAt']).toBe('2026-01-02');
    expect(rich?.['deliveredAt']).toBe('2026-01-03T00:00:00.000Z');
    expect(rich?.['failedAt']).toBe(new Date(epoch).toISOString());
    expect(rich?.['failureReason']).toBe('smtp');
    expect(rich?.['metadata']).toEqual({ foo: 'bar' });
    expect(rich?.['channels']).toEqual([
      { type: 'EMAIL', enabled: true, priority: 'MEDIUM' },
      { type: 'SMS', enabled: false, priority: 'HIGH' },
      { type: 'EMAIL', enabled: true, priority: 'MEDIUM' },
      { type: 'EMAIL', enabled: true, priority: 'MEDIUM' },
      { type: 'PUSH', enabled: 0, priority: 'LOW' },
    ]);

    expect(odd?.['id']).toBe('oid-1');
    expect(odd?.['status']).toBe('PENDING');
    expect(odd?.['type']).toBe('');
    expect(odd?.['subject']).toBe('');
    expect(odd?.['content']).toBe('');
    expect(odd?.['read']).toBe(false);
    expect(odd?.['channels']).toEqual([]);
    expect(odd?.['metadata']).toEqual({});
    expect(odd?.['failureReason']).toBeUndefined();
    expect(odd?.['createdAt']).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    expect(odd?.['sentAt']).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    expect(odd?.['deliveredAt']).toMatch(/^\d{4}-\d{2}-\d{2}T/);

    expect(bare?.['id']).toBe('');
    expect(bare?.['status']).toBe('PENDING');
    expect(bare?.['read']).toBe(false);
    expect(bare?.['metadata']).toEqual({});
    expect(bare?.['failureReason']).toBeUndefined();
    expect(bare?.['sentAt']).toBeUndefined();
    expect(bare?.['channels']).toEqual([{ type: 'PUSH', enabled: true, priority: 'LOW' }]);
    expect(bare?.['createdAt']).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    expect(body.unreadCount).toBe(1);
  });
});

describe('PATCH /api/notifications', () => {
  it('marque une notification comme lue', async () => {
    h.findOne.mockResolvedValueOnce({ _id: NOTIF_ID });
    const res = await call('PATCH', 'http://localhost:3000/api/notifications', {
      notificationId: NOTIF_ID,
    });
    const body = await res.json();
    expect(res.status).toBe(200);
    expect(body.success).toBe(true);
    expect(h.updateOne).toHaveBeenCalledWith(
      { _id: expect.any(Object) },
      { $set: { read: true, updatedAt: expect.any(Date) } },
    );
    expect(h.invalidate).toHaveBeenCalledWith('NotificationRepository');
  });

  it('refuse un identifiant invalide', async () => {
    const res = await call('PATCH', 'http://localhost:3000/api/notifications', {
      notificationId: 'pas-un-objectid',
    });
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe('ID de notification invalide');
    expect(h.findOne).not.toHaveBeenCalled();
  });

  it('répond 404 si la notification est absente', async () => {
    const res = await call('PATCH', 'http://localhost:3000/api/notifications', {
      notificationId: NOTIF_ID,
    });
    expect(res.status).toBe(404);
    expect(h.updateOne).not.toHaveBeenCalled();
  });
});

describe('PUT /api/notifications', () => {
  it('marque toutes les non lues et rapporte un compteur nul ou positif', async () => {
    h.updateMany.mockResolvedValueOnce({ modifiedCount: 5 });
    const res = await call('PUT', 'http://localhost:3000/api/notifications', {
      markAllAsRead: true,
    });
    const body = await res.json();
    expect(res.status).toBe(200);
    expect(body.updatedCount).toBe(5);
    expect(h.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ read: { $ne: true } }),
      { $set: { read: true, updatedAt: expect.any(Date) } },
    );
    expect(h.invalidate).toHaveBeenCalledWith('NotificationRepository');

    h.updateMany.mockResolvedValueOnce({ modifiedCount: 0 });
    const empty = await call('PUT', 'http://localhost:3000/api/notifications', {
      markAllAsRead: true,
    });
    expect((await empty.json()).updatedCount).toBe(0);
  });

  it.each([
    ['false', false],
    ['absent', undefined],
  ])('refuse markAllAsRead %s', async (_label, markAllAsRead) => {
    const body: Record<string, unknown> = {};
    if (markAllAsRead !== undefined) body['markAllAsRead'] = markAllAsRead;
    const res = await call('PUT', 'http://localhost:3000/api/notifications', body);
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe('Paramètre markAllAsRead requis');
    expect(h.updateMany).not.toHaveBeenCalled();
  });
});
