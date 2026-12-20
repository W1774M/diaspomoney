/**
 * Téléchargement d'une pièce de candidature : propriétaire, admin, ou refus.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ObjectId } from 'mongodb';

const FILE_ID = '507f1f77bcf86cd799439011';
const OWNER = '507f1f77bcf86cd799439012';

const doubles = vi.hoisted(() => ({
  auth: vi.fn(),
  findOne: vi.fn(),
}));

vi.mock('@/auth', () => ({ auth: doubles.auth }));
vi.mock('@/lib/mongodb', () => ({
  getMongoClient: async () => ({
    db: () => ({ collection: () => ({ findOne: doubles.findOne }) }),
  }),
}));

import { GET } from '@/app/api/provider-applications/files/[id]/route';

function session(id = OWNER, roles?: string[]) {
  doubles.auth.mockResolvedValue({
    user: { id, ...(roles ? { roles } : {}) },
  });
}

function file(overrides: Record<string, unknown> = {}) {
  return {
    data: { buffer: Buffer.from('pdf') },
    contentType: 'application/pdf',
    fileName: 'identite.pdf',
    ownerId: OWNER,
    ...overrides,
  };
}

function get(id: string, params?: Promise<{ id: string }> | { id: string }) {
  return GET(new Request('http://localhost/api/provider-applications/files/' + id), {
    params: params ?? { id },
  });
}

describe('GET pièce de candidature', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    session();
    doubles.findOne.mockResolvedValue(file());
  });

  it('refuse une session absente, un id invalide ou un fichier absent', async () => {
    doubles.auth.mockResolvedValue(null);
    expect((await get(FILE_ID)).status).toBe(401);

    session();
    expect((await get('pas-un-id')).status).toBe(404);
    doubles.findOne.mockResolvedValueOnce(null);
    expect((await get(FILE_ID)).status).toBe(404);
    expect(doubles.findOne).toHaveBeenCalledWith({ _id: new ObjectId(FILE_ID) });
  });

  it('sert le fichier au propriétaire, à un admin, et refuse les autres', async () => {
    const owned = await get(FILE_ID, Promise.resolve({ id: FILE_ID }));
    expect(owned.status).toBe(200);
    expect(owned.headers.get('Content-Type')).toBe('application/pdf');
    expect(owned.headers.get('Content-Disposition')).toBe('attachment; filename="identite.pdf"');

    session('autre', ['ADMIN']);
    doubles.findOne.mockResolvedValueOnce(file({ fileName: 'a"b\r\n.pdf', contentType: '' }));
    const admin = await get(FILE_ID);
    expect(admin.status).toBe(200);
    expect(admin.headers.get('Content-Type')).toBe('application/octet-stream');
    expect(admin.headers.get('Content-Disposition')).toBe('attachment; filename="ab.pdf"');

    session('autre');
    doubles.findOne.mockResolvedValueOnce(file({ fileName: undefined, ownerId: OWNER }));
    const forbidden = await get(FILE_ID);
    expect(forbidden.status).toBe(403);
  });
});
