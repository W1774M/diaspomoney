/**
 * CustomImage : chemins locaux/externes, props optionnelles, fallback erreur.
 */
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('next/image', () => ({
  default: (props: {
    alt?: string;
    src?: string;
    width?: number;
    height?: number;
    className?: string;
    sizes?: string;
    blurDataURL?: string;
    fill?: boolean;
    onLoad?: () => void;
    onError?: () => void;
  }) => (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      alt={props.alt ?? ''}
      src={props.src ?? ''}
      data-fill={String(props.fill ?? false)}
      data-blur={props.blurDataURL ?? ''}
      data-sizes={props.sizes ?? ''}
      {...(props.width !== undefined ? { width: props.width } : {})}
      {...(props.height !== undefined ? { height: props.height } : {})}
      {...(props.className !== undefined ? { className: props.className } : {})}
      {...(props.onLoad ? { onLoad: props.onLoad } : {})}
      {...(props.onError ? { onError: props.onError } : {})}
    />
  ),
}));

import { CustomImage } from '@/components/ui/CustomImage';

describe('CustomImage — branches', () => {
  it('passe les props optionnelles pour un chemin local et déclenche onLoad', () => {
    const onLoad = vi.fn();
    render(
      <CustomImage
        src="/img/a.png"
        alt="Local"
        width={100}
        height={80}
        className="c"
        sizes="100vw"
        blurDataURL="data:blur"
        onLoad={onLoad}
        priority
      />,
    );
    const img = screen.getByAltText('Local');
    expect(img).toHaveAttribute('src', '/img/a.png');
    expect(img).toHaveAttribute('data-blur', 'data:blur');
    fireEvent.load(img);
    expect(onLoad).toHaveBeenCalled();
  });

  it('rend une balise img pour http/https et gère l’erreur avec alt vide', () => {
    const onError = vi.fn();
    const { unmount } = render(
      <CustomImage src="https://cdn.example/a.jpg" alt="Ext" width={10} height={10} onError={onError} fill />,
    );
    fireEvent.error(screen.getByAltText('Ext'));
    expect(onError).toHaveBeenCalled();
    expect(screen.getByText('Ext')).toBeInTheDocument();
    unmount();

    render(<CustomImage src="http://cdn.example/b.jpg" alt="" priority />);
    fireEvent.error(document.querySelector('img[src="http://cdn.example/b.jpg"]')!);
    expect(screen.getByText('Image non disponible')).toBeInTheDocument();
  });

  it('omet les props optionnelles d’une image locale et les pose sur un chemin relatif', () => {
    const { unmount } = render(<CustomImage src="/img/nu.png" alt="Nu" />);
    const nu = screen.getByAltText('Nu');
    expect(nu).toHaveAttribute('src', '/img/nu.png');
    expect(nu).toHaveAttribute('data-blur', '');
    expect(nu).not.toHaveAttribute('width');
    fireEvent.load(nu);
    unmount();

    const nuRelatif = render(<CustomImage src="fichier.webp" alt="Fichier" />);
    const fichier = screen.getByAltText('Fichier');
    expect(fichier).toHaveAttribute('src', 'fichier.webp');
    expect(fichier).toHaveAttribute('data-blur', '');
    expect(fichier).toHaveAttribute('data-sizes', '');
    expect(fichier).not.toHaveAttribute('width');
    nuRelatif.unmount();

    render(
      <CustomImage
        src="relative/path.png"
        alt="Rel"
        width={48}
        height={32}
        className="relatif"
        sizes="20vw"
        blurDataURL="data:rel"
      />,
    );
    const rel = screen.getByAltText('Rel');
    expect(rel).toHaveAttribute('src', 'relative/path.png');
    expect(rel).toHaveAttribute('data-blur', 'data:rel');
    expect(rel).toHaveAttribute('width', '48');
    expect(rel).toHaveAttribute('height', '32');
    expect(rel).toHaveAttribute('class', 'relatif');
    expect(rel).toHaveAttribute('data-sizes', '20vw');
  });
});
