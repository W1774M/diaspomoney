// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { findOne, readFile } = vi.hoisted(() => ({
  findOne: vi.fn(),
  readFile: vi.fn(),
}));

vi.mock('@/lib/mongodb', () => ({
  getMongoClient: async () => ({
    db: () => ({ collection: () => ({ findOne }) }),
  }),
}));
vi.mock('fs/promises', () => ({ readFile }));

import { GET as readStored } from '@/app/api/users/avatars/[id]/route';
import { GET as readDisk } from '@/app/uploads/avatars/[filename]/route';

const ID = '507f1f77bcf86cd799439012';
const NAME = '507f1f77bcf86cd799439011-1700000000000.jpg';

describe('lecture des photos de profil', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('sert l’image stockée en base', async () => {
    findOne.mockResolvedValueOnce({
      data: { buffer: Buffer.from('jpeg') },
      contentType: 'image/jpeg',
    });
    const res = await readStored(new Request('http://localhost'), { params: { id: ID } });
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('image/jpeg');
    expect(Buffer.from(await res.arrayBuffer()).toString()).toBe('jpeg');
  });

  it('répond 404 si l’identifiant ou le document manque', async () => {
    expect((await readStored(new Request('http://localhost'), { params: { id: 'x' } })).status).toBe(404);
    findOne.mockResolvedValueOnce(null);
    expect((await readStored(new Request('http://localhost'), { params: { id: ID } })).status).toBe(404);
  });

  it('sert un ancien fichier encore sur le disque, et refuse un nom hors dossier', async () => {
    readFile.mockResolvedValueOnce(Buffer.from('disk'));
    const res = await readDisk(new Request('http://localhost'), { params: { filename: NAME } });
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('image/jpeg');

    readFile.mockRejectedValueOnce(new Error('ENOENT'));
    expect((await readDisk(new Request('http://localhost'), { params: { filename: NAME } })).status).toBe(404);
    expect(
      (await readDisk(new Request('http://localhost'), { params: { filename: '../secret.jpg' } })).status,
    ).toBe(404);
  });
});
