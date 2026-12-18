/**
 * Route protégée : session, statut du compte et rôle admin.
 */
import { render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const nav = vi.hoisted(() => ({
  router: { push: vi.fn(), replace: vi.fn(), back: vi.fn(), prefetch: vi.fn() },
  search: new URLSearchParams(),
  params: {} as Record<string, string>,
}));
const auth = vi.hoisted(() => {
  const api = {
    isAuthenticated: true,
    admin: true,
    isLoading: false,
    user: { status: 'ACTIVE' } as { status: string } | null,
    isOAuthUser: false,
    isAdmin: () => api.admin,
  };
  return api;
});

vi.mock('next/navigation', () => ({
  useRouter: () => nav.router,
  usePathname: () => '/dashboard',
  useSearchParams: () => nav.search,
  useParams: () => nav.params,
}));
vi.mock('@/hooks/auth/useAuth', () => ({
  useAuth: () => ({
    isAuthenticated: auth.isAuthenticated,
    isAdmin: auth.isAdmin,
    isLoading: auth.isLoading,
    user: auth.user,
  }),
}));
vi.mock('@/hooks/auth/useOAuthStatus', () => ({
  useOAuthStatus: () => ({ isOAuthUser: auth.isOAuthUser }),
}));

import ProtectedRoute from '@/components/ProtectedRoute';

describe('Route protégée', () => {
  beforeEach(() => {
    auth.isAuthenticated = true;
    auth.admin = true;
    auth.isLoading = false;
    auth.user = { status: 'ACTIVE' };
    auth.isOAuthUser = false;
    nav.router.push.mockReset();
  });

  it('affiche le chargement sans rediriger', () => {
    auth.isLoading = true;
    auth.isAuthenticated = false;
    render(
      <ProtectedRoute>
        <p>secret</p>
      </ProtectedRoute>,
    );
    expect(screen.getByText('Chargement...')).toBeInTheDocument();
    expect(screen.queryByText('secret')).not.toBeInTheDocument();
    expect(nav.router.push).not.toHaveBeenCalled();
  });

  it('redirige selon l’authentification et le statut', async () => {
    auth.isAuthenticated = false;
    const guest = render(
      <ProtectedRoute fallback={<p>invite</p>}>
        <p>secret</p>
      </ProtectedRoute>,
    );
    await waitFor(() => expect(nav.router.push).toHaveBeenCalledWith('/login'));
    expect(screen.getByText('invite')).toBeInTheDocument();
    guest.unmount();

    auth.isAuthenticated = true;
    auth.user = { status: 'INACTIVE' };
    const inactive = render(<ProtectedRoute><p>secret</p></ProtectedRoute>);
    await waitFor(() => expect(nav.router.push).toHaveBeenCalledWith('/verify-email'));
    expect(screen.queryByText('secret')).not.toBeInTheDocument();
    inactive.unmount();

    auth.user = { status: 'PENDING' };
    const pending = render(<ProtectedRoute><p>secret</p></ProtectedRoute>);
    await waitFor(() => expect(nav.router.push).toHaveBeenCalledWith('/login?status=pending'));
    pending.unmount();

    auth.user = { status: 'SUSPENDED' };
    const suspended = render(<ProtectedRoute><p>secret</p></ProtectedRoute>);
    await waitFor(() => expect(nav.router.push).toHaveBeenCalledWith('/login?status=suspended'));
    suspended.unmount();

    nav.router.push.mockClear();
    auth.user = { status: 'BANNED' };
    render(<ProtectedRoute fallback={<p>bloqué</p>}><p>secret</p></ProtectedRoute>);
    expect(screen.getByText('bloqué')).toBeInTheDocument();
    expect(nav.router.push).not.toHaveBeenCalled();
  });

  it('laisse passer un compte OAuth inactif, un compte actif et un admin', async () => {
    auth.user = { status: 'INACTIVE' };
    auth.isOAuthUser = true;
    const oauth = render(<ProtectedRoute><p>secret oauth</p></ProtectedRoute>);
    expect(screen.getByText('secret oauth')).toBeInTheDocument();
    await waitFor(() => expect(nav.router.push).not.toHaveBeenCalled());
    oauth.unmount();

    auth.isOAuthUser = false;
    auth.user = { status: 'ACTIVE' };
    const active = render(<ProtectedRoute><p>secret actif</p></ProtectedRoute>);
    expect(screen.getByText('secret actif')).toBeInTheDocument();
    active.unmount();

    auth.user = null;
    render(<ProtectedRoute><p>sans profil</p></ProtectedRoute>);
    expect(screen.getByText('sans profil')).toBeInTheDocument();

    auth.user = { status: 'ACTIVE' };
    auth.admin = false;
    const denied = render(
      <ProtectedRoute requireAdmin fallback={<p>pas admin</p>}>
        <p>zone admin</p>
      </ProtectedRoute>,
    );
    await waitFor(() => expect(nav.router.push).toHaveBeenCalledWith('/dashboard'));
    expect(screen.getByText('pas admin')).toBeInTheDocument();
    denied.unmount();

    auth.admin = true;
    render(
      <ProtectedRoute requireAdmin>
        <p>zone admin</p>
      </ProtectedRoute>,
    );
    expect(screen.getByText('zone admin')).toBeInTheDocument();
  });
});
