/**
 * Branches restantes de GET/POST /api/promotion-codes.
 */
import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ROLES } from '@/lib/constants';

const h = vi.hoisted(() => {
  const lean = vi.fn(async () => [] as unknown[]);
  const sort = vi.fn(() => ({ lean }));
  const find = vi.fn((_q?: unknown) => ({ sort }));
  return {
    requireApiRoles: vi.fn(async () => ({
      user: { id: 'admin-1', roles: [ROLES.ADMIN] },
      roles: [ROLES.ADMIN],
    })),
    find,
    findOne: vi.fn(async (_q?: unknown) => null as Record<string, unknown> | null),
    create: vi.fn(async (doc: Record<string, unknown>) => ({
      ...doc,
      _id: { toString: () => 'new-id' },
      usageCount: 0,
      createdAt: new Date(),
      updatedAt: new Date(),
    })),
    lean,
  };
});

vi.mock('@/lib/api/auth', () => ({
  requireApiRoles: h.requireApiRoles,
}));
vi.mock('@/lib/mongodb', () => ({ default: vi.fn(async () => undefined) }));
vi.mock('@/models/PromotionCode', () => ({
  default: {
    find: h.find,
    findOne: h.findOne,
    create: h.create,
  },
}));
vi.mock('@/lib/logger', () => ({
  childLogger: () => ({
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  }),
}));

import { GET, POST } from '@/app/api/promotion-codes/route';

const future = new Date(Date.now() + 7 * 86_400_000).toISOString();
const past = new Date(Date.now() - 7 * 86_400_000).toISOString();

beforeEach(() => {
  vi.clearAllMocks();
  h.requireApiRoles.mockResolvedValue({
    user: { id: 'admin-1', roles: [ROLES.ADMIN] },
    roles: [ROLES.ADMIN],
  });
  h.lean.mockResolvedValue([]);
  h.findOne.mockResolvedValue(null);
});

describe('GET /api/promotion-codes — branches', () => {
  it('ignore un status inconnu et laisse un code non-valid tel quel', async () => {
    h.lean.mockResolvedValueOnce([
      {
        _id: 'c1',
        label: 'OLD',
        status: 'invalid',
        validFrom: past,
        validUntil: future,
        usageCount: 0,
        maxUsage: 10,
      },
      {
        _id: 'c2',
        label: 'OK',
        status: 'valid',
        validFrom: past,
        validUntil: future,
        usageCount: 1,
        maxUsage: 10,
      },
    ]);

    const res = await GET(new NextRequest('http://localhost/api/promotion-codes?status=pending'));
    const body = await res.json();
    expect(res.status).toBe(200);
    expect(h.find).toHaveBeenCalledWith({});
    expect(body.codes[0].calculatedStatus).toBe('invalid');
    expect(body.codes[0].isValid).toBe(false);
    expect(body.codes[1].isValid).toBe(true);
  });
});

describe('POST /api/promotion-codes — branches', () => {
  it('régénère le label si collision puis crée', async () => {
    h.findOne
      .mockResolvedValueOnce({ _id: 'dup' })
      .mockResolvedValueOnce(null);

    const res = await POST(
      new NextRequest('http://localhost/api/promotion-codes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ percentage: 12, validUntil: future }),
      }),
    );
    expect(res.status).toBe(201);
    expect(h.findOne).toHaveBeenCalledTimes(2);
    expect(h.create).toHaveBeenCalled();
  });

  it('échoue après trop de collisions de label généré', async () => {
    h.findOne.mockResolvedValue({ _id: 'dup' });
    const res = await POST(
      new NextRequest('http://localhost/api/promotion-codes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ percentage: 12, validUntil: future }),
      }),
    );
    expect(res.status).toBe(500);
    expect(h.create).not.toHaveBeenCalled();
  });
});
