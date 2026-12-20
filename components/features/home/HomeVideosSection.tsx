'use client';

import { useState } from 'react';
import Image from 'next/image';
import { Play, X } from 'lucide-react';
import { NativeModal } from '@/components/ui/NativeModal';
import {
  HOME_VIDEO_GROUPS,
  HOME_VIDEOS,
  homeVideoPlayer,
  type HomeVideo,
} from './home-videos';

const FONT = { fontFamily: 'var(--font-plus-jakarta-sans), sans-serif' } as const;

function Thumbnail({ video }: { video: HomeVideo }) {
  const src = video.thumbnail;
  if (!src) return null;
  if (src.startsWith('/')) {
    return (
      <Image
        src={src}
        alt=""
        fill
        sizes="(max-width: 768px) 100vw, 380px"
        className="object-cover"
      />
    );
  }
  return <img src={src} alt="" className="absolute inset-0 h-full w-full object-cover" />;
}

function VideoCard({ video, onPlay }: { video: HomeVideo; onPlay: (video: HomeVideo) => void }) {
  const playable = Boolean(video.videoUrl);

  return (
    <article className="flex flex-col overflow-hidden rounded-2xl border border-orange-100 bg-white text-left shadow-sm motion-safe:transition-shadow motion-safe:hover:shadow-lg">
      <div className="relative aspect-video overflow-hidden bg-gradient-to-br from-orange-50 to-[#FBE3CC]">
        <Thumbnail video={video} />
        <div className="absolute inset-0 bg-gradient-to-t from-black/35 via-transparent to-transparent" />
        {playable ? (
          <button
            type="button"
            onClick={() => onPlay(video)}
            aria-label={`Lire la vidéo : ${video.title}`}
            className="absolute inset-0 flex items-center justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-600"
          >
            <span className="flex h-14 w-14 items-center justify-center rounded-full bg-brand-600 text-white shadow-lg motion-safe:transition-transform motion-safe:hover:scale-105">
              <Play className="ml-0.5 h-6 w-6" fill="currentColor" aria-hidden />
            </span>
          </button>
        ) : (
          <span className="absolute bottom-3 left-3 rounded-full bg-white/95 px-3 py-1 text-xs font-semibold text-brand-800">
            Vidéo à venir
          </span>
        )}
        {video.duration ? (
          <span className="pointer-events-none absolute bottom-3 right-3 rounded-md bg-black/70 px-2 py-1 text-xs font-medium text-white">
            {video.duration}
          </span>
        ) : null}
      </div>
      <div className="px-4 py-4" style={FONT}>
        <h3 className="text-base font-bold text-stone-900">{video.title}</h3>
        {video.detail ? <p className="mt-1 text-sm text-stone-600">{video.detail}</p> : null}
      </div>
    </article>
  );
}

export function HomeVideosSection({ videos = HOME_VIDEOS }: { videos?: HomeVideo[] }) {
  const [playing, setPlaying] = useState<HomeVideo | null>(null);
  const groups = HOME_VIDEO_GROUPS.map((group) => ({
    ...group,
    items: videos.filter((video) => video.kind === group.kind),
  })).filter((group) => group.items.length > 0);

  if (groups.length === 0) return null;

  const player = playing?.videoUrl ? homeVideoPlayer(playing.videoUrl) : null;
  const showGroupTitles = groups.length > 1;

  return (
    <section
      id="videos"
      aria-labelledby="home-videos-title"
      className="scroll-mt-4 bg-[#FDF8F3] py-16 md:py-20"
    >
      <div className="container mx-auto px-4 sm:px-6 lg:px-8">
        <div className="mb-6 flex justify-center">
          <span
            className="inline-block rounded-full px-4 py-1.5 text-sm font-medium text-white"
            style={{ ...FONT, backgroundColor: 'var(--brand-600)' }}
          >
            Vidéos
          </span>
        </div>
        <div className="mb-10 text-center">
          <h2
            id="home-videos-title"
            className="mb-4 text-3xl font-bold text-stone-900 md:text-4xl lg:text-5xl"
            style={FONT}
          >
            Campagnes et <span className="text-brand-600">témoignages</span>
          </h2>
          <p className="mx-auto max-w-2xl text-lg text-stone-600" style={FONT}>
            Les films de la maison et les voix de ceux qui utilisent DiaspoMoney.
          </p>
        </div>

        <div className="space-y-12">
          {groups.map((group) => (
            <div key={group.kind}>
              {showGroupTitles ? (
                <h3 className="mb-6 text-xl font-bold text-stone-900" style={FONT}>
                  {group.title}
                </h3>
              ) : null}
              <ul className="grid list-none grid-cols-1 gap-6 p-0 sm:grid-cols-2 lg:grid-cols-3">
                {group.items.map((video) => (
                  <li key={video.id}>
                    <VideoCard video={video} onPlay={setPlaying} />
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </div>

      <NativeModal
        open={playing !== null}
        onClose={() => setPlaying(null)}
        labelledBy="home-video-title"
        className="max-w-3xl rounded-2xl"
      >
        {playing && player ? (
          <div>
            <div className="flex items-start justify-between gap-4 border-b border-orange-100 px-5 py-4">
              <div style={FONT}>
                <p className="text-xs font-semibold uppercase tracking-wide text-brand-700">
                  {playing.kind === 'campaign' ? 'Campagne' : 'Témoignage'}
                </p>
                <h3 id="home-video-title" className="text-lg font-bold text-stone-900">
                  {playing.title}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setPlaying(null)}
                className="rounded-full p-2 text-stone-600 hover:bg-orange-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600"
                aria-label="Fermer la vidéo"
              >
                <X className="h-5 w-5" aria-hidden />
              </button>
            </div>
            <div className="aspect-video bg-stone-900">
              {player.mode === 'embed' ? (
                <iframe
                  src={player.src}
                  title={playing.title}
                  className="h-full w-full"
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen"
                  allowFullScreen
                />
              ) : (
                <video src={player.src} className="h-full w-full" controls playsInline />
              )}
            </div>
          </div>
        ) : null}
      </NativeModal>
    </section>
  );
}
