/**
 * Exemple de page builders : redirections et défilement « comment ça marche ».
 */
import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const nav = vi.hoisted(() => ({
  push: vi.fn(),
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: nav.push, replace: vi.fn(), back: vi.fn(), prefetch: vi.fn() }),
}));
vi.mock('@/components/features/partners/InfiniteCarousel', () => ({
  InfiniteCarousel: () => <div data-testid="carousel">partenaires</div>,
}));

import Homepage from '@/builders/examples/page';

describe('builders/examples/page Homepage', () => {
  beforeEach(() => {
    nav.push.mockReset();
    Element.prototype.scrollIntoView = vi.fn();
  });

  it('redirige vers les ancres et services, et fait défiler la section', () => {
    render(<Homepage />);
    expect(screen.getByRole('heading', { name: /Transférez des services/ })).toBeInTheDocument();
    expect(screen.getByTestId('carousel')).toBeInTheDocument();
    expect(screen.getByText('Choisissez un service')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Explorer les services/ }));
    expect(nav.push).toHaveBeenCalledWith('/#services');

    fireEvent.click(screen.getByRole('button', { name: /Voir comment ça marche/ }));
    expect(Element.prototype.scrollIntoView).toHaveBeenCalledWith({ behavior: 'smooth' });

    fireEvent.click(screen.getByText('Santé').closest('div.cursor-pointer')!);
    expect(nav.push).toHaveBeenCalledWith('/services/health');

    fireEvent.click(screen.getByText('Éducation').closest('div.cursor-pointer')!);
    expect(nav.push).toHaveBeenCalledWith('/services/edu');

    fireEvent.click(screen.getByText('Immobilier').closest('div.cursor-pointer')!);
    expect(nav.push).toHaveBeenCalledWith('/services/immo');
  });

  it('gère l’absence de cible de défilement', () => {
    const spy = vi.spyOn(document, 'getElementById').mockReturnValue(null);
    render(<Homepage />);
    fireEvent.click(screen.getByRole('button', { name: /Voir comment ça marche/ }));
    expect(spy).toHaveBeenCalledWith('how-it-works');
    spy.mockRestore();
  });
});
