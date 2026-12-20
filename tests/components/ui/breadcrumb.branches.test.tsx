/**
 * Fil d'Ariane : routes hors tableau de bord, identifiants et liste fournie.
 */
import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

const nav = vi.hoisted(() => ({ pathname: '/services/book' }));
const searchParams = vi.hoisted(() => new URLSearchParams());

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn(), back: vi.fn() }),
  usePathname: () => nav.pathname,
  useSearchParams: () => searchParams,
}));

import Breadcrumb from '@/components/ui/Breadcrumb';

describe('Breadcrumb — branches restantes', () => {
  it('formate une route publique inconnue', () => {
    nav.pathname = '/services/custom-page';
    render(<Breadcrumb />);
    expect(screen.getByRole('link', { name: 'Services' })).toHaveAttribute('href', '/services');
    expect(screen.getByText('Custom page')).toHaveAttribute('aria-current', 'page');
  });

  it('nomme un identifiant précédé d’un segment inconnu, y compris un UUID', () => {
    nav.pathname = '/dashboard/foo-bar/507f1f77bcf86cd799439011';
    const { rerender } = render(<Breadcrumb className="mt-2" />);
    expect(screen.getByText('foo-bar #439011')).toHaveAttribute('aria-current', 'page');
    expect(screen.getByText('Foo bar')).toBeInTheDocument();

    nav.pathname = '/dashboard/users/123e4567-e89b-12d3-a456-426614174000';
    rerender(<Breadcrumb />);
    expect(screen.getByText('Utilisateurs #174000')).toBeInTheDocument();
  });

  it('utilise la liste fournie et se tait si elle est trop courte ou si le chemin est vide', () => {
    nav.pathname = '/espace/fiche';
    const { rerender, container } = render(
      <Breadcrumb
        items={[
          { label: 'Accueil', href: '/' },
          { label: 'Espace', href: '/espace' },
          { label: 'Fiche', href: '/espace/fiche' },
        ]}
      />,
    );
    expect(screen.getByRole('link', { name: 'Espace' })).toHaveAttribute('href', '/espace');
    expect(screen.getByText('Fiche')).toHaveAttribute('aria-current', 'page');

    rerender(<Breadcrumb items={[{ label: 'Seul', href: '/seul' }]} />);
    expect(container).toBeEmptyDOMElement();

    nav.pathname = '';
    rerender(<Breadcrumb />);
    expect(container).toBeEmptyDOMElement();
  });
});
