/**
 * CustomImage : image locale, distante, repli d'erreur et chargement.
 */
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('next/image', () => ({
  default: (props: {
    alt?: string;
    src?: string;
    onLoad?: () => void;
    onError?: () => void;
    quality?: number;
    placeholder?: string;
    priority?: boolean;
    fill?: boolean;
    sizes?: string;
    blurDataURL?: string;
    width?: number;
    height?: number;
    className?: string;
    loader?: (args: { src: string; width: number; quality?: number }) => string;
  }) => {
    const src =
      typeof props.loader === 'function' && props.src
        ? props.loader({
            src: props.src,
            width: props.width ?? 100,
            ...(props.quality !== undefined ? { quality: props.quality } : {}),
          })
        : props.src;
    return (
      <img
        alt={props.alt ?? ''}
        src={src}
        data-quality={props.quality}
        data-placeholder={props.placeholder}
        data-priority={String(Boolean(props.priority))}
        data-fill={String(Boolean(props.fill))}
        data-sizes={props.sizes ?? ''}
        data-blur={props.blurDataURL ?? ''}
        width={props.width}
        height={props.height}
        className={props.className}
        onLoad={props.onLoad}
        onError={props.onError}
      />
    );
  },
}));

import { CustomImage } from '@/components/ui/CustomImage';

describe('CustomImage', () => {
  it('affiche une image locale avec les options transmises et signale le chargement', () => {
    const onLoad = vi.fn();
    render(
      <CustomImage
        src="/photos/clinique.webp"
        alt="Clinique"
        width={320}
        height={180}
        className="vignette"
        priority
        sizes="50vw"
        quality={60}
        placeholder="blur"
        blurDataURL="data:image/png;base64,aaaa"
        onLoad={onLoad}
      />,
    );
    const image = screen.getByRole('img', { name: 'Clinique' });
    expect(image).toHaveAttribute('src', '/photos/clinique.webp');
    expect(image).toHaveAttribute('data-priority', 'true');
    expect(image).toHaveAttribute('data-placeholder', 'blur');
    expect(image).toHaveAttribute('data-blur', 'data:image/png;base64,aaaa');
    expect(image).toHaveAttribute('data-sizes', '50vw');
    fireEvent.load(image);
    expect(onLoad).toHaveBeenCalledOnce();
  });

  it('sert une image https ou http et bascule vers le texte de remplacement en cas d erreur', () => {
    const onError = vi.fn();
    const { rerender } = render(
      <CustomImage
        src="https://cdn.exemple.fr/a.jpg"
        alt="Portrait"
        width={80}
        height={80}
        fill
        priority
        className="plein"
        onError={onError}
      />,
    );
    const distante = screen.getByRole('img', { name: 'Portrait' });
    expect(distante).toHaveAttribute('src', 'https://cdn.exemple.fr/a.jpg');
    expect(distante).toHaveAttribute('loading', 'eager');
    expect(distante).toHaveStyle({ width: '100%', height: '100%', objectFit: 'cover' });

    fireEvent.error(distante);
    expect(onError).toHaveBeenCalledOnce();
    expect(screen.getByText('Portrait')).toBeInTheDocument();
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
    rerender(<span />);

    render(<CustomImage src="http://cdn.exemple.fr/b.jpg" alt="" width={40} height={40} />);
    const http = document.querySelector('img[src="http://cdn.exemple.fr/b.jpg"]') as HTMLImageElement;
    expect(http).toHaveAttribute('loading', 'lazy');
    fireEvent.error(http);
    expect(screen.getByText('Image non disponible')).toBeInTheDocument();
  });

  it('utilise le composant image pour un chemin ni local ni absolu', () => {
    render(<CustomImage src="fichier.webp" alt="Fichier" />);
    expect(screen.getByRole('img', { name: 'Fichier' })).toHaveAttribute('src', 'fichier.webp');
    expect(screen.getByRole('img', { name: 'Fichier' })).toHaveAttribute('data-quality', '75');
  });
});
