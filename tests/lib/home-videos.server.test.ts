import { ObjectId } from 'mongodb';
import { PassThrough } from 'node:stream';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const FILE_ID = '507f1f77bcf86cd799439011';

const mocks = vi.hoisted(() => ({
  updateOne: vi.fn(),
  estimatedDocumentCount: vi.fn(),
  insertMany: vi.fn(),
  find: vi.fn(),
  findOne: vi.fn(),
  exists: vi.fn(),
  openUploadStream: vi.fn(),
  bucketFind: vi.fn(),
  bucketDelete: vi.fn(),
  openDownloadStream: vi.fn(),
  warn: vi.fn(),
}));

vi.mock('@/lib/mongodb', () => ({
  default: vi.fn(),
  getDatabase: vi.fn(async () => ({})),
  getCollection: async () => ({ updateOne: mocks.updateOne }),
}));

vi.mock('@/lib/logger', () => ({ logger: { warn: mocks.warn } }));

vi.mock('@/models/HomeContent', () => ({
  HomeVideoModel: {
    estimatedDocumentCount: mocks.estimatedDocumentCount,
    insertMany: mocks.insertMany,
    find: mocks.find,
    findOne: mocks.findOne,
    exists: mocks.exists,
  },
}));

vi.mock('mongodb', async () => {
  const actual = await vi.importActual<typeof import('mongodb')>('mongodb');
  return {
    ...actual,
    GridFSBucket: class {
      openUploadStream = mocks.openUploadStream;
      find = mocks.bucketFind;
      delete = mocks.bucketDelete;
      openDownloadStream = mocks.openDownloadStream;
    },
  };
});

import {
  deleteHomeVideoFileIfUnused,
  listHomeVideos,
  listPublicHomeVideos,
  nextHomeVideoOrder,
  openHomeVideoFile,
  storeHomeVideoFile,
  toHomeVideoRecord,
} from '@/lib/home-videos.server';

describe('vidéos de l’accueil — base', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.updateOne.mockResolvedValue({ upsertedCount: 0 });
    mocks.estimatedDocumentCount.mockResolvedValue(0);
    mocks.insertMany.mockResolvedValue([]);
    mocks.find.mockReturnValue({ sort: () => ({ lean: async () => [] }) });
    mocks.findOne.mockReturnValue({
      sort: () => ({ select: () => ({ lean: async () => ({ order: 3 }) }) }),
    });
    mocks.exists.mockResolvedValue(null);
    mocks.bucketDelete.mockResolvedValue(undefined);
  });

  it('projette un document', () => {
    expect(
      toHomeVideoRecord({
        _id: 'abc',
        kind: 'campaign',
        title: 'Film',
        detail: '',
        duration: '',
        thumbnail: '',
        videoUrl: '',
        isActive: true,
        order: 1,
      }),
    ).toMatchObject({ id: 'abc', title: 'Film', isActive: true });
  });

  it('amorce la liste une seule fois, puis la publie dans l’ordre', async () => {
    mocks.updateOne.mockResolvedValueOnce({ upsertedCount: 1 });
    mocks.find.mockReturnValue({
      sort: () => ({
        lean: async () => [
          {
            _id: 'v2',
            kind: 'testimonial',
            title: 'B',
            detail: '',
            duration: '',
            thumbnail: '',
            videoUrl: '',
            isActive: false,
            order: 2,
          },
          {
            _id: 'v1',
            kind: 'campaign',
            title: 'A',
            detail: 'Détail',
            duration: '1:00',
            thumbnail: '',
            videoUrl: 'https://cdn.example.com/a.mp4',
            isActive: true,
            order: 1,
          },
        ],
      }),
    });

    const listed = await listHomeVideos();
    expect(mocks.insertMany).toHaveBeenCalledTimes(1);
    expect(listed).toHaveLength(2);

    const published = await listPublicHomeVideos();
    expect(published.map((video) => video.id)).toEqual(['v1']);
    expect(mocks.insertMany).toHaveBeenCalledTimes(1);
  });

  it('calcule l’ordre suivant', async () => {
    await expect(nextHomeVideoOrder()).resolves.toBe(4);
  });

  it('stocke un fichier et le rouvre', async () => {
    mocks.openUploadStream.mockImplementation(() =>
      Object.assign(new PassThrough(), { id: new ObjectId(FILE_ID) }),
    );
    const url = await storeHomeVideoFile(new Uint8Array([1, 2, 3]), 'video/mp4', 'admin');
    expect(url).toBe(`/api/home-videos/files/${FILE_ID}`);

    mocks.bucketFind.mockReturnValue({
      next: async () => ({ length: 3, metadata: { contentType: 'video/mp4' } }),
    });
    const opened = await openHomeVideoFile(FILE_ID);
    expect(opened?.size).toBe(3);
    expect(opened?.contentType).toBe('video/mp4');
    opened?.open({ start: 0, end: 2 });
    expect(mocks.openDownloadStream).toHaveBeenCalled();
    expect(await openHomeVideoFile('pas-un-id')).toBeNull();

    mocks.bucketFind.mockReturnValue({ next: async () => null });
    expect(await openHomeVideoFile(FILE_ID)).toBeNull();
  });

  it('supprime un fichier orphelin et conserve un fichier encore utilisé', async () => {
    await expect(deleteHomeVideoFileIfUnused('https://cdn.example.com/a.mp4')).resolves.toBe('skipped');
    await expect(deleteHomeVideoFileIfUnused('/api/home-videos/files/mauvais')).resolves.toBe('skipped');

    mocks.exists.mockResolvedValueOnce({ _id: 'v1' });
    await expect(
      deleteHomeVideoFileIfUnused(`/api/home-videos/files/${FILE_ID}`),
    ).resolves.toBe('kept');
    expect(mocks.bucketDelete).not.toHaveBeenCalled();

    mocks.exists.mockResolvedValueOnce(null);
    await expect(
      deleteHomeVideoFileIfUnused(`/api/home-videos/files/${FILE_ID}`),
    ).resolves.toBe('deleted');
    expect(mocks.bucketDelete).toHaveBeenCalled();

    mocks.bucketDelete.mockRejectedValueOnce(new Error('missing'));
    await expect(
      deleteHomeVideoFileIfUnused(`/api/home-videos/files/${FILE_ID}`),
    ).resolves.toBe('deleted');
    expect(mocks.warn).toHaveBeenCalled();
  });
});
