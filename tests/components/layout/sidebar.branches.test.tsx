/**
 * Branches encore ouvertes de la barre latérale.
 */
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { SidebarProvider, useSidebar } from '@/contexts/SidebarContext';
import { ROLES } from '@/lib/constants';

const nav = vi.hoisted(() => ({ pathname: '/dashboard' }));
const signOut = vi.hoisted(() => vi.fn());
const auth = vi.hoisted(() => ({
  current: {
    user: null as Record<string, unknown> | null,
    isAuthenticated: false,
    isLoading: false,
    signOut,
    isSigningOut: false,
  },
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn(), back: vi.fn() }),
  usePathname: () => nav.pathname,
  useSearchParams: () => new URLSearchParams(),
}));

vi.mock('next/image', () => ({
  default: (props: Record<string, unknown>) => {
    const { loader: _loader, unoptimized: _unoptimized, ...rest } = props;
    return <img alt={String(rest['alt'] ?? '')} src={String(rest['src'] ?? '')} />;
  },
}));

vi.mock('@/hooks/auth/useAuth', () => ({
  useAuth: () => auth.current,
}));

import Sidebar from '@/components/layout/Sidebar';

function OpenDrawer() {
  const { open } = useSidebar();
  return <button type="button" onClick={open}>Ouvrir le menu</button>;
}

function session(user: Record<string, unknown> | null, extra: Partial<typeof auth.current> = {}) {
  auth.current = {
    user,
    isAuthenticated: user !== null,
    isLoading: false,
    signOut,
    isSigningOut: false,
    ...extra,
  };
}

const person = (roles: string[], extra: Record<string, unknown> = {}) => ({
  id: 'u1',
  name: 'Awa Diallo',
  email: 'awa@example.com',
  roles,
  ...extra,
});

function renderBar() {
  return render(
    <SidebarProvider>
      <div data-dashboard-chrome>Page</div>
      <OpenDrawer />
      <Sidebar />
    </SidebarProvider>,
  );
}

function desktopMedia(matches: boolean) {
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    configurable: true,
    value: (query: string) => ({
      matches,
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }),
  });
}

beforeEach(() => {
  nav.pathname = '/dashboard';
  signOut.mockReset();
  session(null);
  desktopMedia(true);
  Object.defineProperty(window, 'innerWidth', { writable: true, configurable: true, value: 1280 });
  localStorage.clear();
  vi.stubGlobal('fetch', vi.fn().mockImplementation(async (url: string) => ({
    json: async () => (
      String(url).includes('pending-count')
        ? { success: true, pendingCount: 4 }
        : { success: true, unreadCount: 2 }
    ),
  })));
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('Sidebar — branches restantes', () => {
  it('affiche les initiales U sans nom ni e-mail, et ignore un avatar sans image', () => {
    session(person([ROLES.CUSTOMER], { name: '', email: '' }));
    const { rerender } = renderBar();
    expect(screen.getByText('U')).toBeInTheDocument();
    expect(screen.getByText('Utilisateur')).toBeInTheDocument();

    session(person([ROLES.CUSTOMER], { avatar: { color: 'red' } }));
    rerender(
      <SidebarProvider>
        <Sidebar />
      </SidebarProvider>,
    );
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
    expect(screen.getByText('AD')).toBeInTheDocument();
  });

  it('déplie les paramètres, mémorise les onglets activés, et suit un sous-chemin', () => {
    localStorage.setItem('sidebar-tabs-enabled', 'true');
    nav.pathname = '/dashboard/payments/transactions';
    session(person([ROLES.CUSTOMER]));
    renderBar();
    expect(screen.getByRole('link', { name: 'Paiements & Facturation' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Paiements & Facturation' })).not.toHaveAttribute('aria-current', 'page');
    fireEvent.click(screen.getByRole('button', { name: 'Paramètres' }));
    expect(screen.queryByRole('link', { name: 'Paiements & Facturation' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Paramètres' }));
    expect(screen.getByRole('link', { name: 'Configuration' })).toBeInTheDocument();
    expect(screen.getByText('Activés')).toBeInTheDocument();
  });

  it('ouvre la messagerie sur sa page et le menu client sur /dashboard/customer', async () => {
    nav.pathname = '/dashboard/messaging/support';
    session(person([ROLES.CUSTOMER]));
    const { unmount } = renderBar();
    expect(screen.getByRole('link', { name: 'Chat avec support' })).toHaveAttribute('aria-current', 'page');
    unmount();

    nav.pathname = '/dashboard/customer';
    session(person([ROLES.CUSTOMER]));
    renderBar();
    expect(screen.getByRole('link', { name: 'Mes réservations' })).toBeInTheDocument();
    await waitFor(() => expect(screen.getByText('2')).toBeInTheDocument());
  });

  it('demande le compteur CSM, puis celui du prestataire, y compris à zéro', async () => {
    const fetchMock = vi.fn().mockImplementation(async (url: string) => ({
      json: async () => (
        String(url).includes('pending-count')
          ? { success: true, pendingCount: 0 }
          : { success: false }
      ),
    }));
    vi.stubGlobal('fetch', fetchMock);
    session(person([ROLES.CSM]));
    const { unmount } = renderBar();
    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(expect.stringContaining('role=csm')),
    );
    unmount();

    session(person([ROLES.PROVIDER], { providerInfo: { type: 'INDIVIDUAL', category: 'HEALTH' } }));
    renderBar();
    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(expect.stringContaining('role=provider')),
    );
  });

  it('ferme le tiroir au clic d’un sous-lien et d’un réglage, et réagit au redimensionnement', async () => {
    desktopMedia(false);
    Object.defineProperty(window, 'innerWidth', { writable: true, configurable: true, value: 390 });
    nav.pathname = '/dashboard/messaging';
    session(person([ROLES.CUSTOMER]));
    renderBar();

    fireEvent.click(screen.getByRole('button', { name: 'Ouvrir le menu' }));
    await screen.findByRole('dialog', { name: 'Navigation du tableau de bord' });
    expect(document.querySelector('[data-dashboard-chrome]')).toHaveAttribute('inert', '');
    fireEvent.click(screen.getByRole('link', { name: 'Messages' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(document.querySelector('[data-dashboard-chrome]')).not.toHaveAttribute('inert');

    fireEvent.click(screen.getByRole('button', { name: 'Ouvrir le menu' }));
    await screen.findByRole('dialog');
    fireEvent.click(screen.getByRole('button', { name: 'Paramètres' }));
    fireEvent.click(screen.getByRole('link', { name: 'Configuration' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());

    fireEvent.click(screen.getByRole('button', { name: 'Ouvrir le menu' }));
    const reopened = await screen.findByRole('dialog');
    fireEvent(window, new Event('resize'));
    expect(reopened).toBeInTheDocument();
  });
});
