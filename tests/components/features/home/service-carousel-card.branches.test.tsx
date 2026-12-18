/**
 * Carte du carrousel : couleurs, clavier, erreur d'image et bouton.
 */
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('next/image', () => ({
  default: ({
    alt,
    src,
    onError,
  }: {
    alt: string;
    src: string;
    onError?: () => void;
  }) => <img alt={alt} src={src} onError={onError} />,
}));

import { ServiceCarouselCard } from '@/components/features/home/ServiceCarouselCard';

function card(serviceType: string, onClick = vi.fn()) {
  const utils = render(
    <ServiceCarouselCard
      image="/visuel.png"
      title={serviceType}
      description="Une description"
      serviceType={serviceType}
      onClick={onClick}
    />,
  );
  return { ...utils, onClick };
}

describe('ServiceCarouselCard', () => {
  it('ouvre au clic, à Entrée et à Espace, et ignore les autres touches', () => {
    const { onClick } = card('Santé');
    const [tile, action] = screen.getAllByRole('button', { name: 'Accéder au service Santé' });
    fireEvent.click(tile!);
    fireEvent.keyDown(tile!, { key: 'Enter' });
    fireEvent.keyDown(tile!, { key: ' ' });
    fireEvent.keyDown(tile!, { key: 'Tab' });
    fireEvent.click(action!);
    expect(onClick).toHaveBeenCalledTimes(4);
  });

  it('affiche le repli Santé, Éducation ou autre quand l’image échoue', () => {
    const sante = render(
      <ServiceCarouselCard image="/s.png" title="Santé" description="Soins" serviceType="Santé" onClick={vi.fn()} />,
    );
    fireEvent.error(screen.getByRole('img'));
    expect(screen.getByText('🏥')).toBeInTheDocument();
    sante.unmount();

    const education = render(
      <ServiceCarouselCard image="/e.png" title="Éducation" description="Cours" serviceType="Éducation" onClick={vi.fn()} />,
    );
    fireEvent.error(screen.getByRole('img'));
    expect(screen.getByText('🎓')).toBeInTheDocument();
    education.unmount();

    render(
      <ServiceCarouselCard image="/b.png" title="Bâtiment" description="Travaux" serviceType="Bâtiment" onClick={vi.fn()} />,
    );
    fireEvent.error(screen.getByRole('img'));
    expect(screen.getByText('🏗️')).toBeInTheDocument();
  });
});
