/**
 * Accueil du tableau de bord : redirection et choix de vue.
 */
import { fireEvent, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const nav = vi.hoisted(() => ({
  router: { push: vi.fn(), replace: vi.fn(), back: vi.fn(), prefetch: vi.fn() },
  pathname: '/dashboard',
  search: new URLSearchParams(),
  params: {} as Record<string, string>,
  user: null as { name?: string; roles?: string[] | null } | null,
}));

vi.mock('next/navigation', () => ({
  useRouter: () => nav.router,
  usePathname: () => nav.pathname,
  useSearchParams: () => nav.search,
  useParams: () => nav.params,
}));
vi.mock('@/hooks', () => ({
  useAuth: () => ({ user: nav.user }),
}));
vi.mock('@/components/auth', () => ({
  AuthorizedRoute: ({ children }: { children: ReactNode }) => <>{children}</>,
}));
vi.mock('@/components/dashboard/DashboardHeader', () => ({
  default: ({ userName, subtitle }: { userName: string; subtitle: string }) => (
    <header>
      <h1>{userName}</h1>
      <p>{subtitle}</p>
    </header>
  ),
}));

import DashboardPage from '@/app/dashboard/page';

describe('Page d’accueil du tableau de bord', () => {
  beforeEach(() => {
    nav.pathname = '/dashboard';
    nav.user = null;
    nav.router.push.mockReset();
    nav.router.replace.mockReset();
  });

  it('redirige quand une seule vue est disponible', () => {
    const { rerender } = render(<DashboardPage />);
    expect(document.querySelector('.animate-spin')).toBeTruthy();
    expect(nav.router.replace).toHaveBeenCalledWith('/dashboard');

    nav.user = { roles: [] };
    rerender(<DashboardPage />);
    expect(nav.router.replace).toHaveBeenCalledWith('/dashboard');

    nav.user = { roles: null, name: 'Awa' };
    rerender(<DashboardPage />);
    expect(nav.router.replace).toHaveBeenCalledWith('/dashboard');

    nav.user = { roles: ['CUSTOMER'], name: 'Awa' };
    rerender(<DashboardPage />);
    expect(nav.router.replace).toHaveBeenCalledWith('/dashboard/customer');

    nav.user = { roles: ['INVITE'] };
    rerender(<DashboardPage />);
    expect(nav.router.replace).toHaveBeenCalledWith('/dashboard');
  });

  it('propose chaque vue, met en avant la vue courante et navigue au clic', () => {
    nav.pathname = '/dashboard/admin';
    nav.user = {
      name: 'Awa',
      roles: ['SUPERADMIN', 'ADMIN', 'CSM', 'PROVIDER', 'CUSTOMER'],
    };
    const view = render(<DashboardPage />);
    expect(screen.getByRole('heading', { name: 'Awa' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Super Admin/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Admin / })).toHaveClass('border-brand-600');
    expect(screen.getByRole('button', { name: /Prestataire/ })).toHaveClass('border-gray-200');
    expect(nav.router.replace).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: /Prestataire/ }));
    expect(nav.router.push).toHaveBeenCalledWith('/dashboard/provider');
    expect(screen.getByRole('button', { name: /Prestataire/ })).toHaveClass('border-brand-600');

    nav.user = { roles: ['ADMIN', 'CUSTOMER'] };
    nav.pathname = '/dashboard';
    view.rerender(<DashboardPage />);
    expect(screen.getByRole('heading', { name: 'Utilisateur' })).toBeInTheDocument();
    expect(nav.router.replace).toHaveBeenCalledWith('/dashboard/admin');

    nav.user = { roles: ['PROVIDER', 'CUSTOMER'] };
    view.rerender(<DashboardPage />);
    expect(nav.router.replace).toHaveBeenCalledWith('/dashboard/provider');
  });
});
