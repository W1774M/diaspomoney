/**
 * @vitest-environment node
 */
import { NextRequest } from 'next/server';
import { Readable } from 'node:stream';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiErrors } from '@/lib/api/error-handler';
import { ROLES } from '@/lib/constants';

const {
  requireApiRoles,
  listHomeVideos,
  nextHomeVideoOrder,
  toHomeVideoRecord,
  invalidateHomeContent,
  create,
  findById,
  findByIdAndUpdate,
  findByIdAndDelete,
  dbConnect,
  deleteHomeVideoFileIfUnused,
  deleteAnnouncementImageIfUnused,
  storeHomeVideoFile,
  openHomeVideoFile,
} = vi.hoisted(() => ({
  requireApiRoles: vi.fn(),
  listHomeVideos: vi.fn(),
  nextHomeVideoOrder: vi.fn(),
  toHomeVideoRecord: vi.fn((doc: { _id?: unknown; id?: unknown }) => ({ id: String(doc._id ?? doc.id) })),
  invalidateHomeContent: vi.fn(),
  create: vi.fn(),
  findById: vi.fn(),
  findByIdAndUpdate: vi.fn(),
  findByIdAndDelete: vi.fn(),
  dbConnect: vi.fn(),
  deleteHomeVideoFileIfUnused: vi.fn(),
  deleteAnnouncementImageIfUnused: vi.fn(),
  storeHomeVideoFile: vi.fn(),
  openHomeVideoFile: vi.fn(),
}));

vi.mock('@/lib/api/auth', () => ({ requireApiRoles }));
vi.mock('@/lib/home-content.server', () => ({
  invalidateHomeContent,
  deleteAnnouncementImageIfUnused,
}));
vi.mock('@/lib/home-videos.server', () => ({
  listHomeVideos,
  nextHomeVideoOrder,
  toHomeVideoRecord,
  deleteHomeVideoFileIfUnused,
  storeHomeVideoFile,
  openHomeVideoFile,
}));
vi.mock('@/lib/mongodb', () => ({ default: dbConnect }));
vi.mock('@/models/HomeContent', () => ({
  HomeVideoModel: { create, findById, findByIdAndUpdate, findByIdAndDelete },
}));

import { GET, POST } from '@/app/api/home-videos/route';
import { DELETE, PATCH } from '@/app/api/home-videos/[id]/route';
import { POST as upload } from '@/app/api/home-videos/files/route';
import { DELETE as removeFile, GET as readFile } from '@/app/api/home-videos/files/[id]/route';

const ID = '507f1f77bcf86cd799439011';
const admin = { user: { id: 'admin-1', roles: [ROLES.ADMIN] } };

const mp4 = () => {
  const bytes = new Uint8Array(16);
  bytes.set([0x66, 0x74, 0x79, 0x70], 4);
  return bytes;
};

describe('/api/home-videos', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    requireApiRoles.mockResolvedValue(admin);
    listHomeVideos.mockResolvedValue([{ id: 'v1', title: 'Film' }]);
    nextHomeVideoOrder.mockResolvedValue(2);
    dbConnect.mockResolvedValue(undefined);
    findById.mockReturnValue({ lean: async () => ({ videoUrl: '', thumbnail: '' }) });
    findByIdAndUpdate.mockReturnValue({
      lean: async () => ({ _id: ID, title: 'Film', videoUrl: '', thumbnail: '' }),
    });
    findByIdAndDelete.mockReturnValue({ lean: async () => ({ videoUrl: '', thumbnail: '' }) });
  });

  it('refuse la liste sans rôle admin et la renvoie sinon', async () => {
    requireApiRoles.mockRejectedValueOnce(ApiErrors.FORBIDDEN);
    expect((await GET(new NextRequest('http://localhost/api/home-videos'))).status).toBe(403);

    const res = await GET(new NextRequest('http://localhost/api/home-videos'));
    expect((await res.json()).videos).toHaveLength(1);
  });

  it('crée une vidéo avec un lien https', async () => {
    create.mockResolvedValue({ id: ID, toObject: () => ({ _id: ID, title: 'Campagne' }) });
    const res = await POST(
      new NextRequest('http://localhost/api/home-videos', {
        method: 'POST',
        body: JSON.stringify({ kind: 'campaign', title: 'Campagne', videoUrl: 'https://youtu.be/abcdefghijk' }),
      }),
    );
    expect(res.status).toBe(201);
    expect(create).toHaveBeenCalledWith(expect.objectContaining({ order: 2, kind: 'campaign' }));
    expect(invalidateHomeContent).toHaveBeenCalled();
  });

  it('refuse un identifiant inconnu, met à jour et supprime', async () => {
    expect(
      (
        await PATCH(new NextRequest('http://localhost/api/home-videos/bad', { method: 'PATCH', body: '{}' }), {
          params: { id: 'bad' },
        })
      ).status,
    ).toBe(404);

    const updated = await PATCH(
      new NextRequest(`http://localhost/api/home-videos/${ID}`, {
        method: 'PATCH',
        body: JSON.stringify({
          title: 'Nouveau',
          videoUrl: 'https://cdn.example.com/a.mp4',
          thumbnail: '/api/home-announcements/images/abc',
        }),
      }),
      { params: { id: ID } },
    );
    expect(updated.status).toBe(200);
    expect(deleteHomeVideoFileIfUnused).toHaveBeenCalled();
    expect(deleteAnnouncementImageIfUnused).toHaveBeenCalled();

    findByIdAndDelete.mockReturnValueOnce({ lean: async () => null });
    expect(
      (
        await DELETE(new NextRequest(`http://localhost/api/home-videos/${ID}`), { params: { id: ID } })
      ).status,
    ).toBe(404);

    const removed = await DELETE(new NextRequest(`http://localhost/api/home-videos/${ID}`), {
      params: { id: ID },
    });
    expect(removed.status).toBe(200);
    expect(invalidateHomeContent).toHaveBeenCalled();
  });
});

describe('/api/home-videos/files', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    requireApiRoles.mockResolvedValue(admin);
    storeHomeVideoFile.mockResolvedValue(`/api/home-videos/files/${ID}`);
    deleteHomeVideoFileIfUnused.mockResolvedValue('deleted');
  });

  it('refuse un envoi sans fichier, un format inconnu, puis accepte un MP4', async () => {
    const empty = new FormData();
    expect(
      (await upload(new NextRequest('http://localhost/api/home-videos/files', { method: 'POST', body: empty }))).status,
    ).toBe(400);

    const text = new FormData();
    text.append('video', new File(['bonjour'], 'a.txt', { type: 'text/plain' }));
    const rejected = await upload(
      new NextRequest('http://localhost/api/home-videos/files', { method: 'POST', body: text }),
    );
    expect(rejected.status).toBe(400);

    const form = new FormData();
    form.append('video', new File([mp4()], 'film.mp4', { type: 'video/mp4' }));
    const res = await upload(new NextRequest('http://localhost/api/home-videos/files', { method: 'POST', body: form }));
    expect(res.status).toBe(201);
    expect((await res.json()).url).toBe(`/api/home-videos/files/${ID}`);
  });

  it('refuse une vidéo coupée avant la fin', async () => {
    const form = new FormData();
    form.append('video', new File([mp4()], 'film.mp4', { type: 'video/mp4' }));
    const res = await upload(
      new NextRequest('http://localhost/api/home-videos/files', {
        method: 'POST',
        body: form,
        headers: { 'content-length': String(20 * 1024 * 1024) },
      }),
    );
    expect(res.status).toBe(400);
    expect((await res.json()).error).toMatch(/pas arrivée en entier/);
    expect(storeHomeVideoFile).not.toHaveBeenCalled();
  });

  it('sert le fichier, une plage, puis un 416', async () => {
    openHomeVideoFile.mockResolvedValue({
      size: 10,
      contentType: 'video/mp4',
      open: () => Readable.from([Buffer.from('0123456789')]),
    });
    const full = await readFile(new NextRequest(`http://localhost/api/home-videos/files/${ID}`), {
      params: { id: ID },
    });
    expect(full.status).toBe(200);
    expect(full.headers.get('accept-ranges')).toBe('bytes');
    expect(await full.text()).toBe('0123456789');

    const partial = await readFile(
      new NextRequest(`http://localhost/api/home-videos/files/${ID}`, { headers: { range: 'bytes=0-3' } }),
      { params: { id: ID } },
    );
    expect(partial.status).toBe(206);
    expect(partial.headers.get('content-range')).toBe('bytes 0-3/10');

    const bad = await readFile(
      new NextRequest(`http://localhost/api/home-videos/files/${ID}`, { headers: { range: 'bytes=50-60' } }),
      { params: { id: ID } },
    );
    expect(bad.status).toBe(416);

    openHomeVideoFile.mockResolvedValueOnce(null);
    expect(
      (await readFile(new NextRequest('http://localhost/api/home-videos/files/bad'), { params: { id: 'bad' } })).status,
    ).toBe(404);
  });

  it('retire un fichier orphelin et refuse s’il est encore utilisé', async () => {
    deleteHomeVideoFileIfUnused.mockResolvedValueOnce('kept');
    expect(
      (await removeFile(new NextRequest(`http://localhost/api/home-videos/files/${ID}`, { method: 'DELETE' }), {
        params: { id: ID },
      })).status,
    ).toBe(409);

    deleteHomeVideoFileIfUnused.mockResolvedValueOnce('skipped');
    expect(
      (await removeFile(new NextRequest(`http://localhost/api/home-videos/files/${ID}`, { method: 'DELETE' }), {
        params: { id: ID },
      })).status,
    ).toBe(404);

    deleteHomeVideoFileIfUnused.mockResolvedValueOnce('deleted');
    expect(
      (await removeFile(new NextRequest(`http://localhost/api/home-videos/files/${ID}`, { method: 'DELETE' }), {
        params: { id: ID },
      })).status,
    ).toBe(200);
  });
});
