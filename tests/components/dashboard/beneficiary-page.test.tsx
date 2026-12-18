/**
 * Tableau de bord bénéficiaire : garde d’auth et actions rapides.
 */
import { render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const auth = vi.hoisted(() => ({
  isAuthenticated: true as boolean,
  isLoading: false as boolean,
  user: null as null | { id: string; name?: string },
  push: vi.fn(),
  stats: { users: 0, bookings: 2, revenue: 0 },
}));

vi.mock('@/hooks', () => ({
  useAuth: () => ({
    isAuthenticated: auth.isAuthenticated,
    isLoading: auth.isLoading,
    user: auth.user,
  }),
}));
vi.mock('@/hooks/dashboard', () => ({
  useDashboardStats: () => auth.stats,
}));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: auth.push, replace: vi.fn(), back: vi.fn(), prefetch: vi.fn() }),
}));
vi.mock('next/link', () => ({
  default: ({ children, href }: { children: ReactNode; href: string }) => (
    <a href={href}>{children}</a>
  ),
}));
vi.mock('@/components/dashboard/DashboardHeader', () => ({
  default: ({ userName, subtitle }: { userName: string; subtitle: string }) => (
    <header>
      <h1>{userName}</h1>
      <p>{subtitle}</p>
    </header>
  ),
}));
vi.mock('@/components/dashboard/DashboardStats', () => ({
  default: ({ isAdmin, isCSM }: { isAdmin: boolean; isCSM: boolean }) => (
    <div data-testid="stats">{`admin:${isAdmin}-csm:${isCSM}`}</div>
  ),
}));

import BeneficiaryDashboardPage from '@/app/dashboard/beneficiary/page';

describe('Page tableau de bord bénéficiaire', () => {
  beforeEach(() => {
    auth.isAuthenticated = true;
    auth.isLoading = false;
    auth.user = { id: 'u1', name: 'Awa' };
    auth.push.mockReset();
  });

  it('affiche le chargement puis redirige un visiteur anonyme', () => {
    auth.isLoading = true;
    const { rerender, container } = render(<BeneficiaryDashboardPage />);
    expect(container.querySelector('.animate-spin')).toBeTruthy();

    auth.isLoading = false;
    auth.isAuthenticated = false;
    auth.user = null;
    rerender(<BeneficiaryDashboardPage />);
    expect(auth.push).toHaveBeenCalledWith('/login');
    expect(container).toBeEmptyDOMElement();
  });

  it('affiche le tableau de bord avec nom, fallback et liens', () => {
    const { rerender } = render(<BeneficiaryDashboardPage />);
    expect(screen.getByRole('heading', { name: 'Awa' })).toBeInTheDocument();
    expect(screen.getByText(/Tableau de bord bénéficiaire/)).toBeInTheDocument();
    expect(screen.getByTestId('stats')).toHaveTextContent('admin:false-csm:false');
    expect(screen.getByRole('link', { name: /Mes rendez-vous/ })).toHaveAttribute(
      'href',
      '/dashboard/services',
    );
    expect(screen.getByRole('link', { name: /Historique/ })).toHaveAttribute(
      'href',
      '/dashboard/services/history',
    );
    expect(screen.getByRole('link', { name: /Services disponibles/ })).toHaveAttribute(
      'href',
      '/dashboard/services',
    );

    auth.user = { id: 'u2' };
    rerender(<BeneficiaryDashboardPage />);
    expect(screen.getByRole('heading', { name: 'Bénéficiaire' })).toBeInTheDocument();
  });
});
