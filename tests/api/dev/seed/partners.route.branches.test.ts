/**
 * Branches de POST /api/dev/seed/partners.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const h = vi.hoisted(() => {
  const updateOne = vi.fn(async (filter: Record<string, unknown>) => {
    if (filter['website'] === 'https://skip.test') {
      return { upsertedCount: 0, modifiedCount: 0 };
    }
    if (filter['website'] === 'https://mod.test') {
      return { upsertedCount: 0, modifiedCount: 1 };
    }
    return { upsertedCount: 1, modifiedCount: 0 };
  });
  return {
    updateOne,
    dbConnect: vi.fn(async () => undefined),
  };
});

vi.mock('@/lib/logger', () => ({
  childLogger: (_ctx?: unknown) => ({
    info: vi.fn((_meta?: unknown, _msg?: unknown) => undefined),
    error: vi.fn((_meta?: unknown, _msg?: unknown) => undefined),
    warn: vi.fn((_meta?: unknown, _msg?: unknown) => undefined),
    debug: vi.fn((_meta?: unknown, _msg?: unknown) => undefined),
  }),
}));
vi.mock('@/lib/mongodb', () => ({
  default: () => h.dbConnect(),
  getCollection: async () => ({ updateOne: h.updateOne }),
}));
vi.mock('@/mocks', () => ({
  MOCK_PARTNERS: [
    {
      name: 'A',
      website: 'https://a.test',
      services: ['s'],
      logo: 'l',
      description: 'd',
      category: 'c',
      location: 'Dakar',
      established: 2020,
    },
    {
      name: 'Mod',
      website: 'https://mod.test',
      services: 'pas-une-liste',
      logo: 'l2',
      description: 'd2',
      category: 'c2',
    },
    { name: 'Skip', website: 'https://skip.test' },
  ],
}));

import { POST } from '@/app/api/dev/seed/partners/route';

function post(requestId?: string) {
  const headers = new Headers();
  if (requestId) headers.set('x-request-id', requestId);
  return POST(new NextRequest('http://localhost/api/dev/seed/partners', { method: 'POST', headers }));
}

describe('POST /api/dev/seed/partners — branches', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.unstubAllEnvs();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('refuse le seed en production', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    const res = await post('req-1');
    expect(res.status).toBe(403);
    expect(h.dbConnect).not.toHaveBeenCalled();
  });

  it('normalise services, compte upserts et ignore les zéros', async () => {
    const res = await post();
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.ok).toBe(true);
    expect(body.count).toBe(2);

    const docs = h.updateOne.mock.calls.map(
      (call) => (call as unknown as [unknown, { $set: Record<string, unknown> }])[1].$set,
    );
    expect(docs[0]?.['services']).toEqual(['s']);
    expect(docs[1]?.['services']).toEqual([]);
    expect(docs[2]?.['services']).toEqual([]);
  });

  it('répond 500 si la base refuse la connexion', async () => {
    h.dbConnect.mockRejectedValueOnce(new Error('mongo'));
    const res = await post('req-2');
    expect(res.status).toBe(500);
    expect((await res.json()).error).toBe('Seeding failed');
  });
});
