/**
 * Statistiques du tableau de bord selon le rôle et la route.
 */
import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { auth, path, hooks } = vi.hoisted(() => ({
  auth: {
    user: null as Record<string, unknown> | null,
    isProvider: (() => false) as () => boolean,
    isCustomer: (() => false) as () => boolean,
    isCSM: (() => false) as () => boolean,
    isAdmin: (() => false) as () => boolean,
  },
  path: { current: '/' },
  hooks: {
    customer: null as unknown,
    individual: null as unknown,
    institution: null as unknown,
    csm: null as unknown,
    admin: null as unknown,
    superAdmin: null as unknown,
    superLoading: false,
    superError: null as string | null,
  },
}));

vi.mock('@/hooks/auth/useAuth', () => ({
  useAuth: () => auth,
}));
vi.mock('next/navigation', () => ({
  usePathname: () => path.current,
}));
vi.mock('@/hooks/statistics', () => ({
  useCustomerStats: () => hooks.customer,
  useProviderIndividualStats: () => hooks.individual,
  useProviderInstitutionStats: () => hooks.institution,
  useCsmStats: () => hooks.csm,
  useAdminStats: () => hooks.admin,
  useSuperAdminStats: () => ({
    stats: hooks.superAdmin,
    loading: hooks.superLoading,
    error: hooks.superError,
  }),
}));
vi.mock('@/components/dashboard/stats', () => ({
  CustomerStats: () => <div>stats-customer</div>,
  ProviderIndividualStats: () => <div>stats-individual</div>,
  ProviderInstitutionStats: () => <div>stats-institution</div>,
  CsmStats: () => <div>stats-csm</div>,
  AdminStats: () => <div>stats-admin</div>,
  SuperAdminStats: ({ loading, error }: { loading?: boolean; error?: string | null }) => (
    <div>
      stats-super {loading ? 'loading' : ''} {error}
    </div>
  ),
}));

import RoleSpecificStats from '@/components/dashboard/RoleSpecificStats';

describe('RoleSpecificStats', () => {
  beforeEach(() => {
    auth.user = { roles: ['CUSTOMER'] };
    auth.isProvider = () => false;
    auth.isCustomer = () => true;
    auth.isCSM = () => false;
    auth.isAdmin = () => false;
    path.current = '/dashboard/customer';
    hooks.customer = { spent: 1 };
    hooks.individual = null;
    hooks.institution = null;
    hooks.csm = null;
    hooks.admin = null;
    hooks.superAdmin = null;
    hooks.superLoading = false;
    hooks.superError = null;
  });

  it('affiche le client, puis l’individu ou l’institution prestataire', () => {
    render(<RoleSpecificStats userId="u1" />);
    expect(screen.getByText('stats-customer')).toBeInTheDocument();

    path.current = '/dashboard/provider';
    auth.isProvider = () => true;
    auth.user = { roles: ['PROVIDER'], providerInfo: { type: 'INDIVIDUAL' } };
    hooks.individual = { revenue: 2 };
    const { unmount } = render(<RoleSpecificStats />);
    expect(screen.getByText('stats-individual')).toBeInTheDocument();
    unmount();

    auth.user = { roles: ['PROVIDER'], providerInfo: { type: 'INSTITUTION' } };
    hooks.individual = null;
    hooks.institution = { beds: 3 };
    render(<RoleSpecificStats />);
    expect(screen.getByText('stats-institution')).toBeInTheDocument();
  });

  it('affiche CSM, admin ou super admin, et rien sans données', () => {
    path.current = '/dashboard/csm';
    hooks.customer = null;
    hooks.csm = { queue: 1 };
    const { unmount } = render(<RoleSpecificStats />);
    expect(screen.getByText('stats-csm')).toBeInTheDocument();
    unmount();

    path.current = '/dashboard/admin';
    auth.user = { roles: ['ADMIN'] };
    auth.isAdmin = () => true;
    hooks.csm = null;
    hooks.admin = { users: 4 };
    const admin = render(<RoleSpecificStats />);
    expect(screen.getByText('stats-admin')).toBeInTheDocument();
    admin.unmount();

    path.current = '/dashboard/superadmin';
    auth.user = { roles: ['SUPERADMIN'] };
    hooks.admin = null;
    hooks.superAdmin = { all: true };
    hooks.superLoading = true;
    hooks.superError = 'retard';
    const superView = render(<RoleSpecificStats />);
    expect(screen.getByText(/stats-super/)).toHaveTextContent('loading');
    expect(screen.getByText(/stats-super/)).toHaveTextContent('retard');
    superView.unmount();

    path.current = '/';
    hooks.superAdmin = null;
    hooks.customer = null;
    const empty = render(<RoleSpecificStats />);
    expect(empty.container).toBeEmptyDOMElement();
  });

  it('retombe sur le rôle quand la route ne porte pas de tableau de bord', () => {
    path.current = '/accueil';
    hooks.customer = null;
    hooks.individual = { revenue: 1 };
    auth.isProvider = () => true;
    auth.user = { roles: ['PROVIDER'] };
    render(<RoleSpecificStats />);
    expect(screen.getByText('stats-individual')).toBeInTheDocument();
  });
});
