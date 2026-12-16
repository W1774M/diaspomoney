/**
 * Documentation du compte : chargement, recherche et sections repliables.
 */
import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const auth = vi.hoisted(() => ({
  isAuthenticated: true,
  isLoading: false,
  push: vi.fn(),
}));

vi.mock('@/hooks', () => ({
  useAuth: () => ({ isAuthenticated: auth.isAuthenticated, isLoading: auth.isLoading }),
}));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: auth.push }),
}));

import DocumentationPage from '@/app/dashboard/settings/documentation/page';

describe('Page documentation', () => {
  beforeEach(() => {
    auth.isAuthenticated = true;
    auth.isLoading = false;
    auth.push.mockReset();
  });

  it('affiche le chargement puis redirige un visiteur', () => {
    auth.isLoading = true;
    const { container, rerender } = render(<DocumentationPage />);
    expect(container.querySelector('.animate-spin')).toBeInTheDocument();

    auth.isLoading = false;
    auth.isAuthenticated = false;
    rerender(<DocumentationPage />);
    expect(auth.push).toHaveBeenCalledWith('/login');
    expect(screen.queryByRole('heading', { name: 'Documentation' })).not.toBeInTheDocument();
  });

  it('ouvre, ferme et filtre les articles', () => {
    render(<DocumentationPage />);
    expect(screen.getByRole('heading', { name: 'Documentation' })).toBeInTheDocument();
    expect(screen.getByText('Guide de démarrage rapide')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Premiers pas/ }));
    expect(screen.queryByText('Guide de démarrage rapide')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Premiers pas/ }));
    expect(screen.getByText('Guide de démarrage rapide')).toBeInTheDocument();

    fireEvent.change(screen.getByPlaceholderText('Rechercher dans la documentation...'), {
      target: { value: 'aucun-resultat-xyz' },
    });
    expect(screen.getAllByText('Aucun article trouvé').length).toBeGreaterThan(0);

    fireEvent.click(screen.getByRole('button', { name: /Fonctionnalités/ }));
    expect(screen.getByRole('link', { name: 'Voir les tutoriels' })).toHaveAttribute(
      'href',
      '/dashboard/settings/tutorials',
    );
  });
});
