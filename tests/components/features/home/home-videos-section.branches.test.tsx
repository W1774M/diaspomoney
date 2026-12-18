/**
 * Vidéos d'accueil : liste vide, repli, miniatures et lecture embed ou fichier.
 */
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('next/image', () => ({
  default: ({ alt, src }: { alt: string; src: string }) => (
    <img alt={alt} src={src} data-next-image="" />
  ),
}));

import { HomeVideosSection } from '@/components/features/home/HomeVideosSection';
import { HOME_VIDEOS, type HomeVideo } from '@/components/features/home/home-videos';

const youtube: HomeVideo = {
  id: 'campagne-yt',
  kind: 'campaign',
  title: 'Campagne locale',
  detail: 'Film santé',
  duration: '0:40',
  thumbnail: '/img/campagne.jpg',
  videoUrl: 'https://www.youtube.com/watch?v=abcdefghijk',
};

const bare: HomeVideo = {
  id: 'campagne-vide',
  kind: 'campaign',
  title: 'Sans média',
};

const vimeo: HomeVideo = {
  id: 'temoignage-vimeo',
  kind: 'testimonial',
  title: 'Témoignage distant',
  thumbnail: 'https://cdn.example/temoignage.jpg',
  videoUrl: 'https://vimeo.com/12345',
};

const file: HomeVideo = {
  id: 'temoignage-fichier',
  kind: 'testimonial',
  title: 'Fichier local',
  detail: 'Voix de Conakry',
  duration: '2:00',
  thumbnail: '/img/fichier.jpg',
  videoUrl: '/videos/temoignage.mp4',
};

function article(title: string) {
  const card = screen.getByRole('heading', { name: title }).closest('article');
  if (!card) {
    throw new Error(`carte introuvable : ${title}`);
  }
  return card;
}

describe('HomeVideosSection — branches restantes', () => {
  it('ne rend rien sans vidéo et masque le titre de groupe unique', () => {
    const empty = render(<HomeVideosSection videos={[]} />);
    expect(empty.container).toBeEmptyDOMElement();
    expect(document.getElementById('videos')).toBeNull();
    empty.unmount();

    render(<HomeVideosSection />);
    expect(screen.getByRole('heading', { name: /Campagnes et/ })).toBeInTheDocument();
    for (const video of HOME_VIDEOS) {
      expect(screen.getByRole('heading', { name: video.title })).toBeInTheDocument();
      if (video.detail) {
        expect(screen.getByText(video.detail)).toBeInTheDocument();
      }
      if (video.duration) {
        expect(screen.getByText(video.duration)).toBeInTheDocument();
      }
    }
    expect(screen.getAllByText('Vidéo à venir').length).toBeGreaterThan(0);
    expect(screen.queryByRole('heading', { name: 'Campagnes' })).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Témoignages' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Lire la vidéo/ })).not.toBeInTheDocument();
    expect(document.querySelector('img')).toBeNull();
  });

  it('joue une campagne intégrée et un fichier, selon la miniature', () => {
    render(<HomeVideosSection videos={[youtube, bare, vimeo, file]} />);

    const titles = screen.getAllByRole('heading', { level: 3 }).map((node) => node.textContent);
    expect(titles.indexOf('Campagnes')).toBeLessThan(titles.indexOf('Témoignages'));

    const local = article('Campagne locale');
    expect(local.querySelector('[data-next-image]')).toHaveAttribute('src', '/img/campagne.jpg');
    expect(local).toHaveTextContent('Film santé');
    expect(local).toHaveTextContent('0:40');

    const pending = article('Sans média');
    expect(pending.querySelector('img')).toBeNull();
    expect(pending).toHaveTextContent('Vidéo à venir');
    expect(pending.querySelector('p')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Lire la vidéo : Sans média' })).not.toBeInTheDocument();

    const remote = article('Témoignage distant');
    expect(remote.querySelector('[data-next-image]')).toBeNull();
    expect(remote.querySelector('img')).toHaveAttribute('src', 'https://cdn.example/temoignage.jpg');
    expect(remote.querySelector('p')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Lire la vidéo : Campagne locale' }));
    expect(screen.getByText('Campagne')).toBeInTheDocument();
    expect(screen.getByTitle('Campagne locale')).toHaveAttribute(
      'src',
      'https://www.youtube-nocookie.com/embed/abcdefghijk',
    );
    fireEvent.click(screen.getByRole('button', { name: 'Fermer la vidéo' }));
    expect(screen.queryByTitle('Campagne locale')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Lire la vidéo : Fichier local' }));
    expect(screen.getByText('Témoignage')).toBeInTheDocument();
    expect(document.querySelector('video')).toHaveAttribute('src', '/videos/temoignage.mp4');
    expect(document.querySelector('video')).toHaveAttribute('playsinline');

    const dialog = document.querySelector('dialog');
    if (!dialog) {
      throw new Error('dialogue vidéo introuvable');
    }
    fireEvent(dialog, new Event('close', { bubbles: true }));
    expect(screen.queryByText('Témoignage')).not.toBeInTheDocument();
    expect(document.querySelector('video')).toBeNull();
  });
});
