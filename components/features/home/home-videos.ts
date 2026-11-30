/**
 * Vidéos de l'accueil.
 * L'admin les ajoute depuis « Contenu de la home » : fichier (MP4, WebM, Ogg, MOV)
 * ou lien https (YouTube, Vimeo, AWS, autre). Cette liste est le repli si la base
 * est indisponible.
 */
import type { HomeVideoKind, HomeVideoRecord, PublicHomeVideo } from '@/lib/home-content';

export type { HomeVideoKind };

export type HomeVideo = PublicHomeVideo;

export const HOME_VIDEOS: HomeVideo[] = [
  {
    id: 'temoignage-ibrahima',
    kind: 'testimonial',
    title: 'Ibrahima Diop',
    detail: 'Utilisateur · Toulouse, France',
    duration: '1:45',
  },
  {
    id: 'temoignage-mariama',
    kind: 'testimonial',
    title: 'Dr. Mariama Camara',
    detail: 'Directrice médicale · Centre Médical Excellence, Conakry',
    duration: '3:12',
  },
];

export const HOME_VIDEO_GROUPS: { kind: HomeVideoKind; title: string }[] = [
  { kind: 'campaign', title: 'Campagnes' },
  { kind: 'testimonial', title: 'Témoignages' },
];

/** Lecteur : fichier local, YouTube ou Vimeo. */
export function homeVideoPlayer(url: string): { mode: 'file' | 'embed'; src: string } {
  const youtube = url.match(
    /(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/)|youtu\.be\/)([\w-]{11})/,
  );
  if (youtube?.[1]) {
    return { mode: 'embed', src: `https://www.youtube-nocookie.com/embed/${youtube[1]}` };
  }
  const vimeo = url.match(/vimeo\.com\/(?:video\/)?(\d+)/);
  if (vimeo?.[1]) {
    return { mode: 'embed', src: `https://player.vimeo.com/video/${vimeo[1]}` };
  }
  return { mode: 'file', src: url };
}

/** Carte publique : les champs vides ne sont pas affichés. */
export function toHomeVideoCard(video: HomeVideoRecord): HomeVideo {
  return {
    id: video.id,
    kind: video.kind,
    title: video.title,
    ...(video.detail ? { detail: video.detail } : {}),
    ...(video.duration ? { duration: video.duration } : {}),
    ...(video.thumbnail ? { thumbnail: video.thumbnail } : {}),
    ...(video.videoUrl ? { videoUrl: video.videoUrl } : {}),
  };
}

/** Vidéos visibles, dans l'ordre choisi par l'admin. */
export function selectPublicHomeVideos<T extends { isActive: boolean; order: number; title: string }>(
  videos: T[],
): T[] {
  return [...videos]
    .filter((video) => video.isActive)
    .sort((a, b) => a.order - b.order || a.title.localeCompare(b.title, 'fr'));
}
