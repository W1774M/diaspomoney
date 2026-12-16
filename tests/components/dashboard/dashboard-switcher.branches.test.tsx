/**
 * Bascule de tableaux de bord selon les rôles du compte.
 */
import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const auth = vi.hoisted(() => ({
  roles: undefined as string[] | undefined,
  pathname: '/dashboard/admin' as string | null,
}));

vi.mock('@/hooks', () => ({
  useAuth: () => ({ user: auth.roles === undefined ? undefined : { roles: auth.roles } }),
}));
vi.mock('next/navigation', () => ({
  usePathname: () => auth.pathname,
}));

import DashboardSwitcher from '@/components/dashboard/DashboardSwitcher';

describe('DashboardSwitcher', () => {
  beforeEach(() => {
    auth.roles = undefined;
    auth.pathname = '/dashboard/admin';
  });

  it('reste caché sans rôle ou avec un seul tableau', () => {
    const { container, rerender } = render(<DashboardSwitcher />);
    expect(container).toBeEmptyDOMElement();

    auth.roles = [];
    rerender(<DashboardSwitcher />);
    expect(container).toBeEmptyDOMElement();

    auth.roles = ['CUSTOMER'];
    rerender(<DashboardSwitcher />);
    expect(container).toBeEmptyDOMElement();
  });

  it('liste les tableaux et marque celui du chemin courant', () => {
    auth.roles = ['SUPERADMIN', 'ADMIN', 'CSM', 'PROVIDER', 'CUSTOMER'];
    render(<DashboardSwitcher />);
    expect(screen.getByRole('link', { name: 'Admin' })).toHaveClass('bg-brand-600');
    expect(screen.getByRole('link', { name: 'Super Admin' })).toHaveClass('bg-gray-100');
    expect(screen.getByRole('link', { name: 'CSM' })).toHaveAttribute('href', '/dashboard/csm');
    expect(screen.getByRole('link', { name: 'Prestataire' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Client' })).toBeInTheDocument();
  });

  it('ne marque aucun tableau si le chemin est absent', () => {
    auth.roles = ['ADMIN', 'CSM'];
    auth.pathname = null;
    render(<DashboardSwitcher />);
    expect(screen.getByRole('link', { name: 'Admin' })).toHaveClass('bg-gray-100');
    expect(screen.getByRole('link', { name: 'CSM' })).toHaveClass('bg-gray-100');
  });
});
