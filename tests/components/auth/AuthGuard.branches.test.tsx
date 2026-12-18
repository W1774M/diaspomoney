/**
 * Branches d'AuthGuard : loading, unauthenticated (+ fallback), authenticated.
 */
import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const session = vi.hoisted(() => ({
  status: 'loading' as 'loading' | 'authenticated' | 'unauthenticated',
}));
const replace = vi.hoisted(() => vi.fn());

vi.mock('next-auth/react', () => ({
  useSession: () => ({ status: session.status, data: null }),
}));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace, push: vi.fn(), prefetch: vi.fn(), back: vi.fn() }),
}));

import AuthGuard from '@/components/auth/AuthGuard';

beforeEach(() => {
  vi.clearAllMocks();
  session.status = 'loading';
});

describe('AuthGuard — branches', () => {
  it('affiche le spinner pendant le chargement', () => {
    session.status = 'loading';
    const { container } = render(
      <AuthGuard>
        <p>Secret</p>
      </AuthGuard>,
    );
    expect(screen.queryByText('Secret')).not.toBeInTheDocument();
    expect(container.querySelector('.animate-spin')).toBeTruthy();
    expect(replace).not.toHaveBeenCalled();
  });

  it('redirige et affiche le fallback par défaut si non authentifié', () => {
    session.status = 'unauthenticated';
    render(
      <AuthGuard>
        <p>Secret</p>
      </AuthGuard>,
    );
    expect(replace).toHaveBeenCalledWith('/login');
    expect(screen.getByText(/Redirection vers la page de connexion/)).toBeInTheDocument();
    expect(screen.queryByText('Secret')).not.toBeInTheDocument();
  });

  it('affiche le fallback custom si fourni', () => {
    session.status = 'unauthenticated';
    render(
      <AuthGuard fallback={<p>Accès refusé</p>}>
        <p>Secret</p>
      </AuthGuard>,
    );
    expect(screen.getByText('Accès refusé')).toBeInTheDocument();
    expect(replace).toHaveBeenCalledWith('/login');
  });

  it('rend les enfants quand authentifié', () => {
    session.status = 'authenticated';
    render(
      <AuthGuard>
        <p>Secret</p>
      </AuthGuard>,
    );
    expect(screen.getByText('Secret')).toBeInTheDocument();
    expect(replace).not.toHaveBeenCalled();
  });
});
