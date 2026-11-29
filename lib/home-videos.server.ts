/** Vidéos de l'accueil — accès base. À n'importer que depuis du code serveur. */
import { HOME_VIDEOS, selectPublicHomeVideos, toHomeVideoCard } from '@/components/features/home/home-videos';
import {
  HOME_VIDEO_BUCKET,
  HOME_VIDEO_FILE_PATH,
  type HomeVideoRecord,
  type PublicHomeVideo,
} from '@/lib/home-content';
import { logger } from '@/lib/logger';
import dbConnect, { getCollection, getDatabase } from '@/lib/mongodb';
import { HomeVideoModel, type HomeVideoDocument } from '@/models/HomeContent';
import { GridFSBucket, ObjectId } from 'mongodb';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';

export async function homeVideoBucket(): Promise<GridFSBucket> {
  return new GridFSBucket(await getDatabase(), { bucketName: HOME_VIDEO_BUCKET });
}

export function toHomeVideoRecord(
  doc: HomeVideoDocument & { _id: unknown },
): HomeVideoRecord {
  return {
    id: String(doc._id),
    kind: doc.kind,
    title: doc.title,
    detail: doc.detail ?? '',
    duration: doc.duration ?? '',
    thumbnail: doc.thumbnail ?? '',
    videoUrl: doc.videoUrl ?? '',
    isActive: Boolean(doc.isActive),
    order: doc.order ?? 0,
  };
}

/** Importe une fois les deux témoignages déjà affichés. Ne se rejoue pas si l'admin vide la liste. */
async function ensureVideosSeeded(): Promise<void> {
  const markers = await getCollection('seed_markers');
  const result = await markers.updateOne(
    { _id: 'home-videos' as never },
    { $setOnInsert: { seededAt: new Date() } },
    { upsert: true },
  );
  if (result.upsertedCount === 0) return;
  if ((await HomeVideoModel.estimatedDocumentCount()) > 0) return;
  await HomeVideoModel.insertMany(
    HOME_VIDEOS.map((video, index) => ({
      kind: video.kind,
      title: video.title,
      detail: video.detail ?? '',
      duration: video.duration ?? '',
      thumbnail: video.thumbnail ?? '',
      videoUrl: video.videoUrl ?? '',
      isActive: true,
      order: index + 1,
    })),
  );
}

export async function listHomeVideos(): Promise<HomeVideoRecord[]> {
  await dbConnect();
  await ensureVideosSeeded();
  const docs = await HomeVideoModel.find({}).sort({ order: 1, createdAt: 1 }).lean();
  return docs.map(toHomeVideoRecord);
}

export async function listPublicHomeVideos(): Promise<PublicHomeVideo[]> {
  const videos = await listHomeVideos();
  return selectPublicHomeVideos(videos).map(toHomeVideoCard);
}

export async function nextHomeVideoOrder(): Promise<number> {
  await dbConnect();
  const last = await HomeVideoModel.findOne().sort({ order: -1 }).select('order').lean();
  return (last?.order ?? 0) + 1;
}

export async function storeHomeVideoFile(
  bytes: Uint8Array,
  contentType: string,
  uploadedBy: string,
): Promise<string> {
  const bucket = await homeVideoBucket();
  const upload = bucket.openUploadStream('home-video', {
    metadata: { uploadedBy, contentType },
  });
  // Uint8Array est itérable octet par octet : Readable.from en ferait des nombres.
  await pipeline(Readable.from([Buffer.from(bytes)]), upload);
  return `${HOME_VIDEO_FILE_PATH}${String(upload.id)}`;
}

export interface OpenHomeVideoFile {
  size: number;
  contentType: string;
  open: (range?: { start: number; end: number }) => NodeJS.ReadableStream;
}

export async function openHomeVideoFile(id: string): Promise<OpenHomeVideoFile | null> {
  if (!ObjectId.isValid(id)) return null;
  const bucket = await homeVideoBucket();
  const objectId = new ObjectId(id);
  const file = await bucket.find({ _id: objectId }).next();
  if (!file) return null;
  return {
    size: file.length,
    contentType:
      (file.metadata as { contentType?: string } | undefined)?.contentType ||
      'application/octet-stream',
    open: (range) => bucket.openDownloadStream(objectId, range),
  };
}

/** Supprime un fichier téléversé s'il n'est plus référencé par une vidéo. */
export async function deleteHomeVideoFileIfUnused(
  videoUrl: string | undefined,
): Promise<'deleted' | 'kept' | 'skipped'> {
  if (!videoUrl?.startsWith(HOME_VIDEO_FILE_PATH)) return 'skipped';
  const id = videoUrl.slice(HOME_VIDEO_FILE_PATH.length);
  if (!ObjectId.isValid(id)) return 'skipped';
  await dbConnect();
  if (await HomeVideoModel.exists({ videoUrl })) return 'kept';
  try {
    await (await homeVideoBucket()).delete(new ObjectId(id));
  } catch (error) {
    logger.warn({ error: (error as Error).message, id }, 'Home video file already gone');
  }
  return 'deleted';
}
