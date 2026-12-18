/**
 * Branches restantes de GET/POST /api/packs.
 */
import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ROLES } from '@/lib/constants';

const h = vi.hoisted(() => {
  const lean = vi.fn(async () => [] as unknown[]);
  const sort = vi.fn(() => ({ lean }));
  const find = vi.fn((_q?: unknown) => ({ sort }));
  return {
    auth: vi.fn(async (): Promise<unknown> => ({
      user: { id: 'a1', roles: [ROLES.ADMIN] },
    })),
    find,
    findOne: vi.fn(async (_q?: unknown) => null as Record<string, unknown> | null),
    create: vi.fn(async (doc: Record<string, unknown>) => ({ ...doc, _id: 'oid1' })),
    lean,
  };
});

vi.mock('@/auth', () => ({ auth: () => h.auth() }));
vi.mock('@/lib/mongodb', () => ({ default: vi.fn(async () => undefined) }));
vi.mock('@/models/Pack', () => ({
  default: { find: h.find, findOne: (...a: unknown[]) => h.findOne(...a), create: (...a: unknown[]) => h.create(...a as [Record<string, unknown>]) },
}));
vi.mock('@/lib/logger', () => ({
  childLogger: () => ({
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  }),
}));

import { GET, POST } from '@/app/api/packs/route';

function get(qs = '') {
  return GET(new NextRequest(`http://localhost/api/packs${qs}`));
}

function post(body: unknown) {
  return POST(
    new NextRequest('http://localhost/api/packs', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }),
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  h.auth.mockResolvedValue({ user: { id: 'a1', roles: [ROLES.ADMIN] } });
  h.lean.mockResolvedValue([]);
  h.findOne.mockResolvedValue(null);
  h.create.mockImplementation(async (doc: Record<string, unknown>) => ({ ...doc, _id: 'oid1' }));
});

describe('/api/packs — branches restantes', () => {
  it('GET traite roles absents et isActive=false sans category', async () => {
    h.auth.mockResolvedValueOnce({ user: { id: 'a1' } });
    expect((await get()).status).toBe(403);

    h.auth.mockResolvedValueOnce({ user: { id: 'a1', roles: [ROLES.ADMIN] } });
    const res = await get('?isActive=false');
    expect(res.status).toBe(200);
    expect(h.find).toHaveBeenCalledWith({ isActive: false });

    h.auth.mockResolvedValueOnce({ user: { id: 'a1', roles: [ROLES.ADMIN] } });
    const all = await get();
    expect(all.status).toBe(200);
    expect(h.find).toHaveBeenCalledWith({});
  });

  it('POST refuse non-admin et roles absents', async () => {
    h.auth.mockResolvedValueOnce(null);
    expect(
      (
        await post({
          label: 'X',
          category: 'HEALTH',
          serviceIds: ['s1'],
        })
      ).status,
    ).toBe(401);

    h.auth.mockResolvedValueOnce({ user: { id: 'u1', roles: [ROLES.PROVIDER] } });
    expect(
      (
        await post({
          label: 'X',
          category: 'HEALTH',
          serviceIds: ['s1'],
        })
      ).status,
    ).toBe(403);

    h.auth.mockResolvedValueOnce({ user: { id: 'u1' } });
    expect(
      (
        await post({
          label: 'X',
          category: 'HEALTH',
          serviceIds: ['s1'],
        })
      ).status,
    ).toBe(403);
  });

  it('POST échoue si slug vide et force isActive false', async () => {
    const emptySlug = await post({
      label: '!!!',
      category: 'HEALTH',
      serviceIds: ['s1'],
    });
    expect(emptySlug.status).toBe(400);

    const created = await post({
      id: 'pack-off',
      label: 'Off',
      category: 'HEALTH',
      serviceIds: ['s1'],
      isActive: false,
    });
    expect(created.status).toBe(201);
    expect(h.create).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'pack-off', isActive: false }),
    );
  });
});
