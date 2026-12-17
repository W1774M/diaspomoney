/**
 * Branches encore ouvertes de la barre latérale (clics bureau, compteurs, clavier).
 */
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { SidebarProvider, useSidebar } from '@/contexts/SidebarContext';
import { ROLES } from '@/lib/constants';

const nav = vi.hoisted(() => ({ pathname: '/dashboard' }));
const searchParams = vi.hoisted(() => new URLSearchParams());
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
  useSearchParams: () => searchParams,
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
  return (
    <button type="button" onClick={open}>
      Ouvrir le menu
    </button>
  );
}

function session(user: Record<string, unknown> | null) {
  auth.current = {
    user,
    isAuthenticated: user !== null,
    isLoading: false,
    signOut,
    isSigningOut: false,
  };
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
  session({ id: 'u1', name: 'Awa Diallo', email: 'awa@example.com', roles: [ROLES.CSM] });
  desktopMedia(true);
  Object.defineProperty(window, 'innerWidth', { writable: true, configurable: true, value: 1280 });
  localStorage.clear();
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('Sidebar — branches supplémentaires', () => {
  it('laisse le tiroir ouvert au clic d’un lien sur grand écran', async () => {
    const fetchMock = vi.fn(async (url: string) => ({
      json: async () =>
        String(url).includes('pending-count')
          ? { success: false }
          : { success: true, unreadCount: 0 },
    }));
    vi.stubGlobal('fetch', fetchMock);
    render(
      <SidebarProvider>
        <Sidebar />
      </SidebarProvider>,
    );

    fireEvent.click(screen.getByRole('link', { name: 'Tableau de bord' }));
    fireEvent.click(screen.getByRole('button', { name: 'Messagerie Interne' }));
    fireEvent.click(screen.getByRole('link', { name: 'Messages' }));
    fireEvent.click(screen.getByRole('button', { name: 'Paramètres' }));
    fireEvent.click(screen.getByRole('link', { name: 'Configuration' }));
    window.dispatchEvent(new Event('resize'));

    expect(screen.getByRole('link', { name: 'Configuration' })).toBeInTheDocument();
    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(expect.stringContaining('pending-count')),
    );
    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(expect.stringContaining('/api/notifications')),
    );
  });

  it('ignore une touche autre qu’Échap pendant que le tiroir est ouvert', async () => {
    desktopMedia(false);
    Object.defineProperty(window, 'innerWidth', { writable: true, configurable: true, value: 390 });
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({ json: async () => ({ success: true, unreadCount: 0, pendingCount: 0 }) })),
    );
    session({ id: 'u1', name: 'Awa Diallo', email: 'awa@example.com', roles: [ROLES.CUSTOMER] });
    render(
      <SidebarProvider>
        <div data-dashboard-chrome>Page</div>
        <OpenDrawer />
        <Sidebar />
      </SidebarProvider>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Ouvrir le menu' }));
    await screen.findByRole('dialog', { name: 'Navigation du tableau de bord' });
    fireEvent.keyDown(document, { key: 'Tab' });
    expect(screen.getByRole('dialog', { name: 'Navigation du tableau de bord' })).toBeInTheDocument();
  });
});
