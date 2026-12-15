/**
 * Image optimisée (CDN, chargement, repli en erreur), avatar à initiales,
 * image produit et préchargement.
 */
import { act, fireEvent, render, renderHook, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { optimizeImage, getAssetURL } = vi.hoisted(() => ({
  optimizeImage: vi.fn((src: string) => `/cdn${src}`),
  getAssetURL: vi.fn((src: string) => `/asset${src}`),
}));

vi.mock('@/config/cdn', () => ({ optimizeImage, getAssetURL }));

vi.mock('next/image', () => ({
  default: ({
    fill,
    priority: _priority,
    placeholder: _placeholder,
    blurDataURL: _blur,
    ...props
  }: Record<string, unknown>) => (
    // eslint-disable-next-line @next/next/no-img-element, jsx-a11y/alt-text
    <img data-fill={fill ? 'true' : undefined} {...(props as React.ImgHTMLAttributes<HTMLImageElement>)} />
  ),
}));

import { OptimizedImage, ProductImage, UserAvatar, useImagePreloader } from '@/components/ui/OptimizedImage';

describe('OptimizedImage', () => {
  beforeEach(() => {
    optimizeImage.mockClear();
  });

  it('passe l’URL optimisée et retire le squelette au chargement', () => {
    const onLoad = vi.fn();
    const { container } = render(
      <OptimizedImage
        src="/photo.jpg"
        alt="Clinique"
        width={320}
        height={200}
        quality={70}
        format="webp"
        blurDataURL="data:image/png;base64,AA=="
        className="rounded"
        sizes="100vw"
        style={{ opacity: 1 }}
        onClick={vi.fn()}
        onLoad={onLoad}
      />,
    );
    expect(optimizeImage).toHaveBeenCalledWith('/photo.jpg', { width: 320, height: 200, quality: 70, format: 'webp' });
    const img = screen.getByRole('img', { name: 'Clinique' });
    expect(img).toHaveAttribute('src', '/cdn/photo.jpg');
    expect(img).toHaveAttribute('width', '320');
    expect(container.querySelector('.animate-pulse')).not.toBeNull();

    fireEvent.load(img);
    expect(onLoad).toHaveBeenCalledTimes(1);
    expect(container.querySelector('.animate-pulse')).toBeNull();
  });

  it('utilise 100×100 et la qualité 85 par défaut, et remplit son parent en mode fill', () => {
    render(<OptimizedImage src="/a.png" alt="A" fill />);
    expect(optimizeImage).toHaveBeenCalledWith('/a.png', { width: 100, height: 100, quality: 85, format: 'auto' });
    expect(screen.getByRole('img', { name: 'A' })).toHaveAttribute('data-fill', 'true');
  });

  it('affiche un repli cliquable si l’image échoue', () => {
    const onError = vi.fn();
    const onClick = vi.fn();
    const { container } = render(
      <OptimizedImage src="/cassee.png" alt="Cassée" width={40} height={40} className="x" onClick={onClick} onError={onError} />,
    );
    fireEvent.error(screen.getByRole('img', { name: 'Cassée' }));
    expect(onError).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('img', { name: 'Cassée' })).not.toBeInTheDocument();
    const fallback = container.firstChild as HTMLElement;
    expect(fallback).toHaveClass('bg-gray-200', 'x');
    fireEvent.click(fallback);
    expect(onClick).toHaveBeenCalledTimes(1);
  });
});

describe('UserAvatar', () => {
  it('affiche deux initiales sans image', () => {
    render(<UserAvatar name="awa marie diop" size="sm" />);
    expect(screen.getByText('AM')).toHaveClass('w-8', 'h-8');
  });

  it.each([
    ['sm', '32'],
    ['md', '48'],
    ['lg', '64'],
    ['xl', '96'],
  ] as const)('taille %s : image de %s px', (size, px) => {
    render(<UserAvatar name="Awa Diop" src="/awa.jpg" size={size} />);
    expect(screen.getByRole('img', { name: 'Avatar de Awa Diop' })).toHaveAttribute('width', px);
  });

  it('revient aux initiales si l’image échoue', () => {
    render(<UserAvatar name="Awa Diop" src="/awa.jpg" />);
    fireEvent.error(screen.getByRole('img', { name: 'Avatar de Awa Diop' }));
    expect(screen.getByText('AD')).toHaveClass('w-12');
  });
});

describe('ProductImage', () => {
  it('applique le ratio et affiche le titre éventuel', () => {
    const { container, rerender } = render(<ProductImage src="/p.jpg" alt="Produit" title="Pack santé" aspectRatio="video" />);
    expect(container.firstChild).toHaveClass('aspect-video');
    expect(screen.getByText('Pack santé')).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'Produit' })).toHaveAttribute('data-fill', 'true');

    rerender(<ProductImage src="/p.jpg" alt="Produit" />);
    expect(container.firstChild).toHaveClass('aspect-square');
    expect(screen.queryByText('Pack santé')).not.toBeInTheDocument();
  });
});

describe('useImagePreloader', () => {
  const created: Array<{ onload?: () => void; onerror?: () => void; src?: string }> = [];

  beforeEach(() => {
    created.length = 0;
    vi.stubGlobal(
      'Image',
      class {
        onload?: () => void;
        onerror?: () => void;
        src?: string;
        constructor() {
          created.push(this);
        }
      },
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('précharge via l’URL d’asset et résout quand toutes les images sont chargées', async () => {
    const { result } = renderHook(() => useImagePreloader());
    let done: Promise<void[]>;
    act(() => {
      done = result.current.preloadImages(['/a.jpg', '/b.jpg']);
    });
    expect(created.map((i) => i.src)).toEqual(['/asset/a.jpg', '/asset/b.jpg']);
    created.forEach((i) => i.onload?.());
    await expect(done!).resolves.toHaveLength(2);
  });

  it('rejette si une image ne se charge pas', async () => {
    const { result } = renderHook(() => useImagePreloader());
    const pending = result.current.preloadImage('/x.jpg');
    created[0]!.onerror?.();
    await expect(pending).rejects.toThrow('Failed to load image: /x.jpg');
  });
});
