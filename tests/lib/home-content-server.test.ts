// @vitest-environment node
/**
 * Contenu de la home côté serveur : conversion des documents, import initial
 * unique, contenu public (programmation, repli) et nettoyage des images.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => {
  const chain = (rows: unknown[]) => ({ sort: vi.fn(() => ({ lean: vi.fn(async () => rows) })) });
  return {
    chain,
    dbConnect: vi.fn(async () => undefined),
    markers: { updateOne: vi.fn() },
    images: { deleteOne: vi.fn() },
    banner: { find: vi.fn(), estimatedDocumentCount: vi.fn(), insertMany: vi.fn() },
    announcement: { find: vi.fn(), estimatedDocumentCount: vi.fn(), create: vi.fn(), exists: vi.fn() },
    video: { exists: vi.fn() },
    listPublicHomeVideos: vi.fn(),
    revalidateTag: vi.fn(),
    revalidatePath: vi.fn(),
    warn: vi.fn(),
  };
});

vi.mock('@/lib/mongodb', () => ({
  default: h.dbConnect,
  getCollection: vi.fn(async (name: string) => (name === 'seed_markers' ? h.markers : h.images)),
}));
vi.mock('@/models/HomeContent', () => ({
  HomeBannerMessageModel: h.banner,
  HomeAnnouncementModel: h.announcement,
  HomeVideoModel: h.video,
}));
vi.mock('@/lib/home-videos.server', () => ({ listPublicHomeVideos: h.listPublicHomeVideos }));
vi.mock('@/lib/logger', () => ({ logger: { warn: h.warn, info: vi.fn(), error: vi.fn(), debug: vi.fn() } }));
vi.mock('next/cache', () => ({
  unstable_cache: (fn: unknown) => fn,
  revalidateTag: h.revalidateTag,
  revalidatePath: h.revalidatePath,
}));

import { ANNOUNCEMENT_IMAGE_PATH, DEFAULT_BANNER_MESSAGES } from '@/lib/home-content';
import { HOME_VIDEOS } from '@/components/features/home/home-videos';
import {
  ANNOUNCEMENT_IMAGES_COLLECTION,
  deleteAnnouncementImageIfUnused,
  getPublicHomeContent,
  invalidateHomeContent,
  listAnnouncements,
  listBannerMessages,
  toAnnouncement,
  toBannerMessage,
} from '@/lib/home-content.server';

const OID = '64b7f0c2a1b2c3d4e5f60718';
const updatedAt = new Date('2026-12-01T10:00:00Z');

beforeEach(() => {
  vi.clearAllMocks();
  h.markers.updateOne.mockResolvedValue({ upsertedCount: 0 });
  h.banner.find.mockReturnValue(h.chain([]));
  h.announcement.find.mockReturnValue(h.chain([]));
  h.listPublicHomeVideos.mockResolvedValue([]);
});

describe('conversions', () => {
  it('toBannerMessage remplit les valeurs par défaut', () => {
    expect(toBannerMessage({ _id: 'b1' } as never)).toEqual({
      id: 'b1',
      icon: '',
      textBefore: '',
      linkType: 'none',
      linkLabel: '',
      linkHref: '',
      textAfter: '',
      isActive: false,
      order: 0,
      startsAt: null,
      endsAt: null,
    });
  });

  it('toAnnouncement formate les dates et construit la version', () => {
    const doc = {
      _id: 'a1',
      title: 'Offre',
      imageUrl: '/img.png',
      imageAlt: 'Visuel',
      isActive: 1,
      startsAt: new Date('2026-12-01T00:00:00Z'),
      endsAt: null,
      createdAt: updatedAt,
      updatedAt,
    };
    expect(toAnnouncement(doc as never)).toMatchObject({
      id: 'a1',
      message: '',
      href: '',
      ctaLabel: '',
      isActive: true,
      startsAt: '2026-12-01T00:00:00.000Z',
      endsAt: null,
      frequencyHours: 1,
      version: `a1:${updatedAt.getTime()}`,
      createdAt: updatedAt.toISOString(),
    });
    expect(toAnnouncement({ _id: 'a2', title: 'T' } as never).version).toBe('a2:0');
  });
});

describe('import initial', () => {
  it('ne réimporte rien si le marqueur existe déjà', async () => {
    await listBannerMessages();
    expect(h.dbConnect).toHaveBeenCalled();
    expect(h.markers.updateOne).toHaveBeenCalledWith(
      { _id: 'home-content' },
      { $setOnInsert: { seededAt: expect.any(Date) } },
      { upsert: true },
    );
    expect(h.banner.estimatedDocumentCount).not.toHaveBeenCalled();
  });

  it('importe bandeau et annonce dans des collections vides', async () => {
    h.markers.updateOne.mockResolvedValue({ upsertedCount: 1 });
    h.banner.estimatedDocumentCount.mockResolvedValue(0);
    h.announcement.estimatedDocumentCount.mockResolvedValue(0);
    vi.stubEnv('NEXT_PUBLIC_HOME_DIALOG_ENABLED', 'true');

    await listAnnouncements();

    expect(h.banner.insertMany).toHaveBeenCalledWith(DEFAULT_BANNER_MESSAGES);
    expect(h.announcement.create).toHaveBeenCalledWith(expect.objectContaining({ isActive: true }));
    vi.unstubAllEnvs();
  });

  it('n’écrase pas des collections déjà remplies', async () => {
    h.markers.updateOne.mockResolvedValue({ upsertedCount: 1 });
    h.banner.estimatedDocumentCount.mockResolvedValue(3);
    h.announcement.estimatedDocumentCount.mockResolvedValue(1);
    await listBannerMessages();
    expect(h.banner.insertMany).not.toHaveBeenCalled();
    expect(h.announcement.create).not.toHaveBeenCalled();
  });

  it('trie le bandeau par ordre et les annonces par date de création', async () => {
    h.banner.find.mockReturnValue(h.chain([{ _id: 'b1', isActive: true, order: 2 }]));
    await expect(listBannerMessages()).resolves.toEqual([expect.objectContaining({ id: 'b1', order: 2 })]);
    expect(h.banner.find.mock.results[0]!.value.sort).toHaveBeenCalledWith({ order: 1, createdAt: 1 });

    await listAnnouncements();
    expect(h.announcement.find.mock.results[0]!.value.sort).toHaveBeenCalledWith({ createdAt: -1 });
  });
});

describe('contenu public', () => {
  it('ne garde que les messages en cours et désactive le lien d’annonce sans annonce', async () => {
    const future = new Date(Date.now() + 86_400_000);
    h.banner.find.mockReturnValue(
      h.chain([
        { _id: 'live', isActive: true, linkType: 'announcement', linkLabel: 'voir' },
        { _id: 'off', isActive: false },
        { _id: 'later', isActive: true, startsAt: future },
      ]),
    );
    const videos = [{ id: 'v1' }];
    h.listPublicHomeVideos.mockResolvedValue(videos);

    const content = await getPublicHomeContent();
    expect(content.announcement).toBeNull();
    expect(content.videos).toBe(videos);
    expect(content.bannerMessages).toEqual([expect.objectContaining({ id: 'live', linkType: 'none' })]);
  });

  it('garde le lien vers l’annonce en cours', async () => {
    h.banner.find.mockReturnValue(h.chain([{ _id: 'live', isActive: true, linkType: 'announcement' }]));
    h.announcement.find.mockReturnValue(h.chain([{ _id: 'a1', title: 'Offre', isActive: true, updatedAt }]));

    const content = await getPublicHomeContent();
    expect(content.announcement).toMatchObject({ id: 'a1', title: 'Offre' });
    expect(content.bannerMessages[0]).toMatchObject({ linkType: 'announcement' });
  });

  it('se rabat sur le contenu d’origine si la base est indisponible', async () => {
    h.dbConnect.mockRejectedValueOnce(new Error('pas de base'));
    const content = await getPublicHomeContent();
    expect(h.warn).toHaveBeenCalledWith({ error: 'pas de base' }, expect.any(String));
    expect(content.announcement).toBeNull();
    expect(content.videos).toBe(HOME_VIDEOS);
    expect(content.bannerMessages).toHaveLength(DEFAULT_BANNER_MESSAGES.length);
    expect(content.bannerMessages[0]).toMatchObject({ id: 'default-0', linkType: 'none' });
    expect(content.bannerMessages.every((m) => m.linkType !== 'announcement')).toBe(true);
  });

  it('invalidateHomeContent expire le cache et la page d’accueil', () => {
    invalidateHomeContent();
    expect(h.revalidateTag).toHaveBeenCalledWith('home-content', { expire: 0 });
    expect(h.revalidatePath).toHaveBeenCalledWith('/');
  });
});

describe('deleteAnnouncementImageIfUnused', () => {
  it('ignore les images externes, absentes ou mal formées', async () => {
    await deleteAnnouncementImageIfUnused(undefined);
    await deleteAnnouncementImageIfUnused('https://cdn.example.com/x.png');
    await deleteAnnouncementImageIfUnused(`${ANNOUNCEMENT_IMAGE_PATH}pas-un-id`);
    expect(h.announcement.exists).not.toHaveBeenCalled();
    expect(h.images.deleteOne).not.toHaveBeenCalled();
  });

  it('garde une image encore utilisée par une annonce ou une vidéo', async () => {
    const url = `${ANNOUNCEMENT_IMAGE_PATH}${OID}`;
    h.announcement.exists.mockResolvedValueOnce({ _id: 'a1' });
    await deleteAnnouncementImageIfUnused(url);
    h.announcement.exists.mockResolvedValueOnce(null);
    h.video.exists.mockResolvedValueOnce({ _id: 'v1' });
    await deleteAnnouncementImageIfUnused(url);
    expect(h.video.exists).toHaveBeenCalledWith({ thumbnail: url });
    expect(h.images.deleteOne).not.toHaveBeenCalled();
  });

  it('supprime une image orpheline', async () => {
    h.announcement.exists.mockResolvedValueOnce(null);
    h.video.exists.mockResolvedValueOnce(null);
    await deleteAnnouncementImageIfUnused(`${ANNOUNCEMENT_IMAGE_PATH}${OID}`);
    expect(ANNOUNCEMENT_IMAGES_COLLECTION).toBe('home_announcement_images');
    const [[filter]] = h.images.deleteOne.mock.calls as unknown as [[{ _id: { toHexString(): string } }]];
    expect(filter._id.toHexString()).toBe(OID);
  });
});
