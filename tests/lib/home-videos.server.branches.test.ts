// @vitest-environment node
/**
 * Branches restantes home-videos.server : seed sauté, défauts ??, contentType, order.
 */
import { ObjectId } from 'mongodb';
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
  nextHomeVideoOrder,
  openHomeVideoFile,
  toHomeVideoRecord,
} from '@/lib/home-videos.server';

describe('home-videos.server — branches', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.updateOne.mockResolvedValue({ upsertedCount: 0 });
    mocks.estimatedDocumentCount.mockResolvedValue(0);
    mocks.insertMany.mockResolvedValue([]);
    mocks.find.mockReturnValue({ sort: () => ({ lean: async () => [] }) });
    mocks.findOne.mockReturnValue({
      sort: () => ({ select: () => ({ lean: async () => null }) }),
    });
    mocks.exists.mockResolvedValue(null);
  });

  it('projette les défauts ?? et Boolean(isActive)', () => {
    expect(
      toHomeVideoRecord({
        _id: 42,
        kind: 'campaign',
        title: 'T',
        isActive: 0 as unknown as boolean,
      } as never),
    ).toEqual({
      id: '42',
      kind: 'campaign',
      title: 'T',
      detail: '',
      duration: '',
      thumbnail: '',
      videoUrl: '',
      isActive: false,
      order: 0,
    });
  });

  it('ne re-seed pas si déjà marqué, ou si des docs existent', async () => {
    mocks.updateOne.mockResolvedValueOnce({ upsertedCount: 0 });
    await listHomeVideos();
    expect(mocks.insertMany).not.toHaveBeenCalled();

    mocks.updateOne.mockResolvedValueOnce({ upsertedCount: 1 });
    mocks.estimatedDocumentCount.mockResolvedValueOnce(3);
    await listHomeVideos();
    expect(mocks.insertMany).not.toHaveBeenCalled();
  });

  it('ordre suivant à 1 si aucune vidéo', async () => {
    await expect(nextHomeVideoOrder()).resolves.toBe(1);
  });

  it('contentType par défaut et videoUrl undefined', async () => {
    mocks.bucketFind.mockReturnValue({
      next: async () => ({ length: 9, metadata: undefined }),
    });
    const opened = await openHomeVideoFile(FILE_ID);
    expect(opened?.contentType).toBe('application/octet-stream');

    await expect(deleteHomeVideoFileIfUnused(undefined)).resolves.toBe('skipped');
  });

  it('seed insertMany avec défauts des HOME_VIDEOS', async () => {
    mocks.updateOne.mockResolvedValueOnce({ upsertedCount: 1 });
    mocks.estimatedDocumentCount.mockResolvedValueOnce(0);
    mocks.find.mockReturnValue({
      sort: () => ({
        lean: async () => [
          {
            _id: new ObjectId(FILE_ID),
            kind: 'campaign',
            title: 'Seeded',
            isActive: true,
            order: 1,
          },
        ],
      }),
    });
    const listed = await listHomeVideos();
    expect(mocks.insertMany).toHaveBeenCalled();
    const payload = mocks.insertMany.mock.calls[0]?.[0] as Array<Record<string, unknown>>;
    // HOME_VIDEOS a detail/duration ; thumbnail/videoUrl absents → ?? ''
    expect(payload[0]).toMatchObject({
      detail: expect.any(String),
      duration: expect.any(String),
      thumbnail: '',
      videoUrl: '',
      isActive: true,
      order: 1,
    });
    expect(listed[0]?.title).toBe('Seeded');
  });
});
