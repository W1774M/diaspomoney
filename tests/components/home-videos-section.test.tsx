import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { HomeVideosSection } from '@/components/features/home/HomeVideosSection';
import { homeVideoPlayer, type HomeVideo } from '@/components/features/home/home-videos';

const videos: HomeVideo[] = [
  {
    id: 'campagne-1',
    kind: 'campaign',
    title: 'Payer le soin, pas l’intermédiaire',
    detail: 'Campagne santé',
    duration: '0:40',
    videoUrl: 'https://www.youtube.com/watch?v=abcdefghijk',
  },
  {
    id: 'temoignage-1',
    kind: 'testimonial',
    title: 'Awa Diallo',
    detail: 'Utilisatrice · Paris',
  },
];

describe('HomeVideosSection', () => {
  it('place les campagnes avant les témoignages, et n’ouvre que les vidéos disponibles', () => {
    render(<HomeVideosSection videos={videos} />);

    const titles = screen.getAllByRole('heading', { level: 3 }).map((node) => node.textContent);
    expect(titles.indexOf('Campagnes')).toBeLessThan(titles.indexOf('Témoignages'));
    expect(screen.getByRole('button', { name: 'Lire la vidéo : Payer le soin, pas l’intermédiaire' })).toBeInTheDocument();
    expect(screen.getByText('Vidéo à venir')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Awa Diallo/ })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Payer le soin/ }));
    const frame = screen.getByTitle('Payer le soin, pas l’intermédiaire');
    expect(frame).toHaveAttribute('src', 'https://www.youtube-nocookie.com/embed/abcdefghijk');
  });
});

describe('homeVideoPlayer', () => {
  it('reconnaît YouTube, Vimeo et un fichier', () => {
    expect(homeVideoPlayer('https://youtu.be/abcdefghijk').src).toBe(
      'https://www.youtube-nocookie.com/embed/abcdefghijk',
    );
    expect(homeVideoPlayer('https://vimeo.com/12345')).toEqual({
      mode: 'embed',
      src: 'https://player.vimeo.com/video/12345',
    });
    expect(homeVideoPlayer('/videos/campagne.mp4')).toEqual({
      mode: 'file',
      src: '/videos/campagne.mp4',
    });
  });
});
