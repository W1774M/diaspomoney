/**
 * Témoignages vidéo : miniature locale, repli, et clic play.
 */
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('next/image', () => ({
  default: ({
    alt,
    onError,
  }: {
    alt: string;
    onError?: (e: { target: HTMLImageElement }) => void;
  }) => (
    <img
      alt={alt}
      data-testid="thumb"
      onError={() => onError?.({ target: document.createElement('img') })}
    />
  ),
}));

import { VideoTestimonialsSection2 } from '@/components/features/home/VideoTestimonialsSection2';

const items = [
  {
    id: 'v1',
    thumbnail: '/img/video-1.jpg',
    duration: '1:20',
    userName: 'Awa',
    userInitial: 'A',
    affiliation: 'Paris',
    role: 'Utilisatrice',
  },
  {
    id: 'v2',
    thumbnail: 'https://cdn.example/video.jpg',
    duration: '0:45',
    userName: 'Sam',
    userInitial: 'S',
    affiliation: 'Lyon',
    role: 'Utilisateur',
  },
  {
    id: 'v3',
    thumbnail: '',
    duration: '2:00',
    userName: 'Léa',
    userInitial: 'L',
    affiliation: 'Dakar',
    role: 'Partenaire',
  },
];

describe('VideoTestimonialsSection2', () => {
  it('affiche image locale, repli sans slash, et log au clic', () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    render(<VideoTestimonialsSection2 videoTestimonials={items} />);

    expect(screen.getByText('Témoignages vidéo')).toBeInTheDocument();
    expect(screen.getByAltText('Témoignage de Awa')).toBeInTheDocument();
    expect(screen.getAllByText('Miniature vidéo')).toHaveLength(2);
    expect(screen.getByText('Awa')).toBeInTheDocument();
    expect(screen.getByText('Sam')).toBeInTheDocument();

    fireEvent.error(screen.getByTestId('thumb'));
    fireEvent.click(screen.getByText('Awa').closest('.cursor-pointer')!);
    expect(log).toHaveBeenCalledWith('Play video:', 'v1');
    log.mockRestore();
  });
});
