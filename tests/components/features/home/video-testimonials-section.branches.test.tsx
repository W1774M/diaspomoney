/**
 * Témoignages vidéo : miniature Image/fallback, location, affiliation, play.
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
    <button
      type="button"
      aria-label={alt}
      onClick={() => {
        const target = document.createElement('img');
        onError?.({ target });
      }}
    />
  ),
}));

import { VideoTestimonialsSection } from '@/components/features/home/VideoTestimonialsSection';

describe('VideoTestimonialsSection', () => {
  it('couvre Image, fallback, métadonnées optionnelles et le clic play', () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    render(
      <VideoTestimonialsSection
        videoTestimonials={[
          {
            id: 'v1',
            thumbnail: '/img/v1.jpg',
            duration: '1:20',
            userName: 'Awa',
            userInitial: 'A',
            location: 'Dakar',
            affiliation: 'Clinique Nord',
            role: 'Cliente',
          },
          {
            id: 'v2',
            thumbnail: 'https://cdn.example/v2.jpg',
            duration: '0:45',
            userName: 'Omar',
            userInitial: 'O',
            role: 'Prestataire',
          },
          {
            id: 'v3',
            thumbnail: '',
            duration: '2:00',
            userName: 'Léa',
            userInitial: 'L',
            role: 'Partenaire',
          },
        ]}
      />,
    );

    expect(screen.getByRole('heading', { name: 'Témoignages vidéo' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Témoignage de Awa' }));
    expect(screen.getAllByText('Miniature vidéo')).toHaveLength(2);
    expect(screen.getByText('Dakar')).toBeInTheDocument();
    expect(screen.getByText('Clinique Nord')).toBeInTheDocument();

    fireEvent.click(screen.getByText('Omar').closest('.cursor-pointer')!);
    expect(log).toHaveBeenCalledWith('Play video:', 'v2');
    log.mockRestore();
  });
});
