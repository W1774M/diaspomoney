/**
 * Branches encore ouvertes : onglets, compteurs vides, mobile, avatar, paths.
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
  default: (props: { alt?: string; src?: string; onError?: () => void }) => (
    <img alt={props.alt ?? ''} src={props.src ?? ''} onError={props.onError} />
  ),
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

function desktopMedia(matches: boolean, capture?: { handler?: () => void }) {
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    configurable: true,
    value: (query: string) => ({
      matches,
      media: query,
      addEventListener: (_event: string, handler: () => void) => {
        if (capture) capture.handler = handler;
      },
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
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('Sidebar — more3 branches', () => {
  it('lit sidebar-tabs-enabled=false au montage', () => {
    localStorage.setItem('sidebar-tabs-enabled', 'false');
    session({
      id: 'c1',
      name: 'Awa',
      email: 'awa@example.com',
      roles: [ROLES.CUSTOMER],
    });
    render(
      <SidebarProvider>
        <Sidebar />
      </SidebarProvider>,
    );
    expect(screen.getByRole('switch', { name: /Onglets/i })).toHaveAttribute('aria-checked', 'false');
  });

  it('n’affiche pas de badge si success sans compteurs', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        if (String(url).includes('pending-count')) {
          return { json: async () => ({ success: true }) };
        }
        return { json: async () => ({ success: true }) };
      }),
    );
    session({
      id: 'a1',
      name: 'Admin',
      email: 'admin@example.com',
      roles: [ROLES.ADMIN],
    });
    render(
      <SidebarProvider>
        <Sidebar />
      </SidebarProvider>,
    );
    await waitFor(() => expect(vi.mocked(fetch)).toHaveBeenCalled());
    expect(screen.queryByText('9+')).not.toBeInTheDocument();
    const pendingCall = vi.mocked(fetch).mock.calls.find((c) => String(c[0]).includes('pending-count'));
    expect(String(pendingCall?.[0])).toContain('role=admin');
  });

  it('n’appelle pas pending-count pour un client pur', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({ json: async () => ({ success: true, unreadCount: 2 }) })),
    );
    session({
      id: 'c1',
      name: 'Client',
      email: 'c@example.com',
      roles: [ROLES.CUSTOMER],
    });
    render(
      <SidebarProvider>
        <Sidebar />
      </SidebarProvider>,
    );
    await waitFor(() => expect(vi.mocked(fetch)).toHaveBeenCalled());
    expect(vi.mocked(fetch).mock.calls.every((c) => !String(c[0]).includes('pending-count'))).toBe(
      true,
    );
  });

  it('ferme le tiroir via l’overlay mobile et gère inert', async () => {
    desktopMedia(false);
    Object.defineProperty(window, 'innerWidth', { writable: true, configurable: true, value: 390 });
    session({
      id: 'c1',
      name: 'Awa',
      email: 'awa@example.com',
      roles: [ROLES.CUSTOMER],
    });
    render(
      <SidebarProvider>
        <div data-dashboard-chrome>Page</div>
        <OpenDrawer />
        <Sidebar />
      </SidebarProvider>,
    );
    const aside = document.getElementById('dashboard-sidebar');
    expect(aside?.hasAttribute('inert')).toBe(true);

    fireEvent.click(screen.getByRole('button', { name: 'Ouvrir le menu' }));
    expect(aside?.hasAttribute('inert')).toBe(false);
    expect(document.querySelector('[data-dashboard-chrome]')?.hasAttribute('inert')).toBe(true);

    const overlay = document.querySelector('.bg-black\\/50') as HTMLElement;
    expect(overlay).toBeTruthy();
    fireEvent.click(overlay);
    await waitFor(() => expect(aside?.hasAttribute('inert')).toBe(true));
  });

  it('réaffiche l’avatar après changement d’URL', () => {
    session({
      id: 'u1',
      name: 'Awa Diallo',
      email: 'awa@example.com',
      avatar: 'https://cdn.example/a.png',
      roles: [ROLES.CUSTOMER],
    });
    const { rerender } = render(
      <SidebarProvider>
        <Sidebar />
      </SidebarProvider>,
    );
    fireEvent.error(screen.getByRole('img', { name: 'Awa Diallo' }));
    expect(screen.getByText('AD')).toBeInTheDocument();

    session({
      id: 'u1',
      name: 'Awa Diallo',
      email: 'awa@example.com',
      avatar: 'https://cdn.example/b.png',
      roles: [ROLES.CUSTOMER],
    });
    rerender(
      <SidebarProvider>
        <Sidebar />
      </SidebarProvider>,
    );
    expect(screen.getByRole('img', { name: 'Awa Diallo' })).toHaveAttribute(
      'src',
      'https://cdn.example/b.png',
    );
  });

  it('auto-ouvre paramètres et messagerie sur des chemins ciblés', () => {
    nav.pathname = '/dashboard/invoices';
    session({
      id: 'c1',
      name: 'Awa',
      email: 'awa@example.com',
      roles: [ROLES.CUSTOMER],
    });
    const { unmount } = render(
      <SidebarProvider>
        <Sidebar />
      </SidebarProvider>,
    );
    expect(screen.getByRole('button', { name: /Paramètres/ })).toHaveAttribute('aria-expanded', 'true');
    unmount();

    nav.pathname = '/dashboard/messaging/attachments';
    render(
      <SidebarProvider>
        <Sidebar />
      </SidebarProvider>,
    );
    expect(screen.getByRole('button', { name: /Messagerie/ })).toHaveAttribute('aria-expanded', 'true');
  });

  it('auto-ouvre le calendrier santé et affiche Commandes pour CUSTOMER+PROVIDER', () => {
    nav.pathname = '/dashboard/patients';
    session({
      id: 'p1',
      name: 'Dr Bo',
      email: 'bo@example.com',
      roles: [ROLES.CUSTOMER, ROLES.PROVIDER],
      providerInfo: { type: 'INDIVIDUAL', category: 'HEALTH' },
    });
    render(
      <SidebarProvider>
        <Sidebar />
      </SidebarProvider>,
    );
    expect(screen.getByRole('button', { name: /Calendrier/ })).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('link', { name: 'Commandes' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Mes réservations' })).not.toBeInTheDocument();
  });

  it('affiche le portefeuille pour ADMIN+CSM et masque Chat support pour SUPERADMIN', () => {
    session({
      id: 'a1',
      name: 'Admin Csm',
      email: 'ac@example.com',
      roles: [ROLES.ADMIN, ROLES.CSM],
    });
    const { unmount } = render(
      <SidebarProvider>
        <Sidebar />
      </SidebarProvider>,
    );
    expect(screen.getByText(/Mon portefeuille|Portefeuille/i)).toBeInTheDocument();
    unmount();

    session({
      id: 's1',
      name: 'Super',
      email: 's@example.com',
      roles: [ROLES.SUPERADMIN],
    });
    render(
      <SidebarProvider>
        <Sidebar />
      </SidebarProvider>,
    );
    fireEvent.click(screen.getByRole('button', { name: /Messagerie/ }));
    expect(screen.queryByRole('link', { name: /Chat avec support/i })).not.toBeInTheDocument();
  });

  it('tolère un user sans roles et initialise via matchMedia change', () => {
    const capture: { handler?: () => void } = {};
    desktopMedia(true, capture);
    session({
      id: 'u1',
      name: 'Awa',
      email: 'a@x.com',
      roles: undefined,
    });
    render(
      <SidebarProvider>
        <OpenDrawer />
        <Sidebar />
      </SidebarProvider>,
    );
    expect(screen.queryByText(ROLES.CUSTOMER)).not.toBeInTheDocument();
    expect(capture.handler).toBeTypeOf('function');
    Object.defineProperty(window, 'matchMedia', {
      writable: true,
      configurable: true,
      value: () => ({
        matches: false,
        media: '',
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        addListener: vi.fn(),
        removeListener: vi.fn(),
        dispatchEvent: vi.fn(),
      }),
    });
    capture.handler?.();
  });
});
