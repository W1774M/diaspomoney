// @vitest-environment node
/**
 * Branches encore ouvertes de POST/DELETE /api/users/me/avatar.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const USER = '507f1f77bcf86cd799439011';
const STORED = '507f1f77bcf86cd799439012';
const DISK = '/uploads/avatars/507f1f77bcf86cd799439011-1700000000000.png';

const h = vi.hoisted(() => ({
  auth: vi.fn(async (): Promise<unknown> => ({
    user: { id: USER, email: 'ada@test.fr' },
  })),
  getMongoClient: vi.fn(async () => ({
    db: () => ({
      collection: () => ({
        findOne: h.findOne,
        updateOne: h.updateOne,
        insertOne: h.insertOne,
        deleteOne: h.deleteOne,
      }),
    }),
  })),
  findOne: vi.fn(async (_query: Record<string, unknown>) => ({ avatar: null as unknown })),
  updateOne: vi.fn(async (_query: Record<string, unknown>, _update: Record<string, unknown>) => ({
    matchedCount: 1,
  })),
  insertOne: vi.fn(async (_doc: Record<string, unknown>) => ({
    insertedId: { toString: () => STORED },
  })),
  deleteOne: vi.fn(async (_query: Record<string, unknown>) => ({ deletedCount: 1 })),
  existsSync: vi.fn((_path: string) => true),
  unlink: vi.fn(async (_path: string) => undefined),
  invalidateAppCache: vi.fn(async (_name: string) => undefined),
}));

vi.mock('@/auth', () => ({ auth: () => h.auth() }));
vi.mock('@/lib/mongodb', () => ({
  getMongoClient: () => h.getMongoClient(),
}));
vi.mock('@/lib/cache/redis', () => ({
  invalidateAppCache: (name: string) => h.invalidateAppCache(name),
}));
vi.mock('fs', () => ({ existsSync: (path: string) => h.existsSync(path) }));
vi.mock('fs/promises', () => ({ unlink: (path: string) => h.unlink(path) }));
vi.mock('@/lib/logger', () => ({
  logger: {
    error: vi.fn((_meta?: unknown, _msg?: unknown) => undefined),
    warn: vi.fn((_meta?: unknown, _msg?: unknown) => undefined),
    info: vi.fn((_meta?: unknown, _msg?: unknown) => undefined),
    debug: vi.fn((_meta?: unknown, _msg?: unknown) => undefined),
  },
}));

import { DELETE, POST } from '@/app/api/users/me/avatar/route';

const url = 'http://localhost/api/users/me/avatar';

function imageForm() {
  const form = new FormData();
  form.append('avatar', new File(['x'], 'a.png', { type: 'image/png' }));
  return form;
}

function postForm(withHeaders: boolean) {
  if (withHeaders) {
    return POST(
      new NextRequest(url, {
        method: 'POST',
        headers: { 'x-request-id': 'req-avatar' },
        body: imageForm(),
      }),
    );
  }
  return POST(new NextRequest(url, { method: 'POST', body: imageForm() }));
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv('NODE_ENV', 'test');
  h.auth.mockResolvedValue({ user: { id: USER, email: 'ada@test.fr' } });
  h.getMongoClient.mockImplementation(async () => ({
    db: () => ({
      collection: () => ({
        findOne: h.findOne,
        updateOne: h.updateOne,
        insertOne: h.insertOne,
        deleteOne: h.deleteOne,
      }),
    }),
  }));
  h.findOne.mockResolvedValue({ avatar: null });
  h.updateOne.mockResolvedValue({ matchedCount: 1 });
  h.insertOne.mockResolvedValue({ insertedId: { toString: () => STORED } });
  h.deleteOne.mockResolvedValue({ deletedCount: 1 });
  h.existsSync.mockReturnValue(true);
  h.unlink.mockResolvedValue(undefined);
  h.invalidateAppCache.mockResolvedValue(undefined);
});

describe('branches restantes /api/users/me/avatar', () => {
  it('refuse un corps qui n’est pas du FormData', async () => {
    const response = await POST(
      new NextRequest(url, {
        method: 'POST',
        headers: { 'content-type': 'text/plain' },
        body: 'nope',
      }),
    );
    expect(response.status).toBe(400);

    const request = new NextRequest(url, { method: 'POST', body: imageForm() });
    vi.spyOn(request, 'formData').mockRejectedValueOnce('boom');
    vi.stubEnv('NODE_ENV', 'development');
    const detailed = await POST(request);
    const body = await detailed.json();
    expect(detailed.status).toBe(400);
    expect(body.details).toBe('boom');
  });

  it('retire l’avatar en base, ignore un chemin absent, et encaisse un unlink', async () => {
    h.findOne.mockResolvedValueOnce({ avatar: `/api/users/avatars/${STORED}` });
    expect((await postForm(true)).status).toBe(200);
    expect(h.deleteOne).toHaveBeenCalled();

    h.findOne.mockResolvedValueOnce({ avatar: 'pas-un-fichier' });
    expect((await postForm(false)).status).toBe(200);
    expect(h.unlink).not.toHaveBeenCalled();

    h.findOne.mockResolvedValueOnce({ avatar: DISK });
    h.existsSync.mockReturnValueOnce(false);
    expect((await postForm(true)).status).toBe(200);

    h.findOne.mockResolvedValueOnce({ avatar: DISK });
    h.unlink.mockRejectedValueOnce(new Error('busy'));
    expect((await postForm(false)).status).toBe(200);

    h.findOne.mockResolvedValueOnce({ avatar: DISK });
    h.unlink.mockRejectedValueOnce('locked');
    expect((await postForm(true)).status).toBe(200);
  });

  it('répond 500 si la base échoue, en test et en développement', async () => {
    h.getMongoClient.mockRejectedValueOnce(new Error('mongo'));
    const hidden = await postForm(false);
    expect(hidden.status).toBe(500);
    expect((await hidden.json()).details).toBeUndefined();

    vi.stubEnv('NODE_ENV', 'development');
    h.getMongoClient.mockRejectedValueOnce('mongo-down');
    const shown = await postForm(true);
    expect(shown.status).toBe(500);
    expect((await shown.json()).details).toBe('mongo-down');

    h.updateOne.mockRejectedValueOnce(new Error('write'));
    const deleted = await DELETE();
    expect(deleted.status).toBe(500);

    h.findOne.mockResolvedValueOnce({ avatar: DISK });
    h.updateOne.mockRejectedValueOnce('write-down');
    const deletedRaw = await DELETE();
    expect(deletedRaw.status).toBe(500);
    expect((await deletedRaw.json()).error).toMatch(/suppression/);
  });
});
