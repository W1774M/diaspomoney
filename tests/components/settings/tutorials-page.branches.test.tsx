/**
 * Tutoriels du compte : chargement, filtre de catégorie et lecture.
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

import TutorialsPage from '@/app/dashboard/settings/tutorials/page';

describe('Page tutoriels', () => {
  beforeEach(() => {
    auth.isAuthenticated = true;
    auth.isLoading = false;
    auth.push.mockReset();
  });

  it('affiche le chargement puis redirige un visiteur', () => {
    auth.isLoading = true;
    const { container, rerender } = render(<TutorialsPage />);
    expect(container.querySelector('.animate-spin')).toBeInTheDocument();
    auth.isLoading = false;
    auth.isAuthenticated = false;
    rerender(<TutorialsPage />);
    expect(auth.push).toHaveBeenCalledWith('/login');
  });

  it('filtre par catégorie et lance la lecture', () => {
    render(<TutorialsPage />);
    expect(screen.getByRole('heading', { name: 'Tutoriels vidéo' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Tous les tutoriels' })).toHaveClass('bg-brand-600');

    fireEvent.click(screen.getByRole('button', { name: 'Réservation' }));
    expect(screen.getByRole('button', { name: 'Réservation' })).toHaveClass('bg-brand-600');
    expect(screen.getByText('Comment prendre un rendez-vous')).toBeInTheDocument();
    expect(screen.queryByText('Bienvenue sur Diaspomoney')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Tous les tutoriels' }));
    expect(screen.getByText('Bienvenue sur Diaspomoney')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Lire le tutoriel: Bienvenue sur Diaspomoney' }));
    expect(screen.getByRole('link', { name: 'Voir la documentation' })).toHaveAttribute(
      'href',
      '/dashboard/settings/documentation',
    );
  });
});
