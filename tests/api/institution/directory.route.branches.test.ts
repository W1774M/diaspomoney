/**
 * Branches restantes de GET/POST /api/institution/directory.
 */
import { ObjectId } from 'mongodb';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { ROLES } from '@/lib/constants';

const INST = '507f1f77bcf86cd799439011';

const h = vi.hoisted(() => {
  const findToArray = vi.fn(async () => [] as unknown[]);
  const insertOne = vi.fn(async (_doc?: unknown) => ({
    insertedId: new ObjectId('507f1f77bcf86cd799439099'),
  }));
  const findOne = vi.fn(async (_filter?: unknown) => null as Record<string, unknown> | null);
  const collection = vi.fn((_name?: string) => ({
    findOne: (filter: unknown) => findOne(filter),
    find: () => ({
      sort: () => ({
        toArray: () => findToArray(),
      }),
    }),
    insertOne: (doc: unknown) => insertOne(doc),
  }));
  return {
    auth: vi.fn(async (): Promise<unknown> => ({
      user: { id: INST, roles: ['PROVIDER'] },
    })),
    findOne,
    findToArray,
    insertOne,
    collection,
  };
});

vi.mock('@/auth', () => ({ auth: () => h.auth() }));
vi.mock('@/lib/mongodb', () => ({
  getDatabase: async () => ({
    collection: (name: string) => h.collection(name),
  }),
}));
vi.mock('@/lib/logger', () => ({
  logger: {
    info: vi.fn((_meta?: unknown, _msg?: unknown) => undefined),
    warn: vi.fn((_meta?: unknown, _msg?: unknown) => undefined),
    error: vi.fn((_meta?: unknown, _msg?: unknown) => undefined),
    debug: vi.fn((_meta?: unknown, _msg?: unknown) => undefined),
  },
  childLogger: (_ctx?: unknown) => ({
    info: vi.fn((_meta?: unknown, _msg?: unknown) => undefined),
    warn: vi.fn((_meta?: unknown, _msg?: unknown) => undefined),
    error: vi.fn((_meta?: unknown, _msg?: unknown) => undefined),
    debug: vi.fn((_meta?: unknown, _msg?: unknown) => undefined),
  }),
}));

import { GET, POST } from '@/app/api/institution/directory/route';

function get(qs = '') {
  return GET(new NextRequest(`http://localhost/api/institution/directory${qs}`));
}

function post(body: unknown) {
  return POST(
    new NextRequest('http://localhost/api/institution/directory', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: typeof body === 'string' ? body : JSON.stringify(body),
    }),
  );
}

function seedInstitution(extra: Record<string, unknown> = {}) {
  h.findOne.mockResolvedValue({
    roles: [ROLES.PROVIDER],
    providerInfo: { type: 'INSTITUTION', category: 'HEALTH' },
    ...extra,
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  h.auth.mockResolvedValue({ user: { id: INST, roles: [ROLES.PROVIDER] } });
  seedInstitution();
  h.findToArray.mockResolvedValue([]);
  h.insertOne.mockResolvedValue({ insertedId: new ObjectId('507f1f77bcf86cd799439099') });
});

describe('/api/institution/directory — branches', () => {
  it('refuse un ObjectId invalide et des rôles non tableau', async () => {
    h.auth.mockResolvedValueOnce({ user: { id: 'not-an-object-id' } });
    expect((await get('?section=doctors')).status).toBe(403);

    h.findOne.mockResolvedValueOnce({
      roles: 'PROVIDER',
      providerInfo: { type: 'INSTITUTION', category: 'HEALTH' },
    });
    expect((await get('?section=doctors')).status).toBe(403);
  });

  it('refuse un provider non institution et une section inconnue', async () => {
    h.findOne.mockResolvedValueOnce({
      roles: [ROLES.PROVIDER],
      providerInfo: { type: 'INDIVIDUAL', category: 'HEALTH' },
    });
    expect((await get('?section=doctors')).status).toBe(403);

    seedInstitution();
    expect((await get('?section=unknown-list')).status).toBe(400);
  });

  it('GET sans section et sans note dans les documents', async () => {
    // section absente → '' → liste inconnue
    expect((await get()).status).toBe(400);

    h.findToArray.mockResolvedValueOnce([
      {
        _id: new ObjectId('507f1f77bcf86cd799439088'),
        institutionId: INST,
        section: 'teams',
        name: 'Équipe A',
        createdAt: new Date('2026-01-01'),
      },
    ]);
    seedInstitution({ providerInfo: { type: 'INSTITUTION' } });
    const listed = await get('?section=teams');
    const body = await listed.json();
    expect(listed.status).toBe(200);
    expect(body.entries[0].note).toBeUndefined();
  });

  it('POST refuse corps illisible, section non string et note trop longue', async () => {
    const badJson = await POST(
      new NextRequest('http://localhost/api/institution/directory', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: '{',
      }),
    );
    expect(badJson.status).toBe(400);

    // section non string → '' → liste inconnue
    expect((await post({ section: 12, name: 'Awa' })).status).toBe(400);

    seedInstitution();
    const longNote = await post({
      section: 'doctors',
      name: 'Awa',
      note: 'x'.repeat(241),
    });
    expect(longNote.status).toBe(400);
  });

  it('POST crée une entrée sans note', async () => {
    const res = await post({ section: 'doctors', name: '  Awa  ', note: '' });
    expect(res.status).toBe(200);
    const inserted = h.insertOne.mock.calls[0]?.[0] as Record<string, unknown>;
    expect(inserted['note']).toBeUndefined();
    expect((await res.json()).entry.name).toBe('Awa');
  });
});
