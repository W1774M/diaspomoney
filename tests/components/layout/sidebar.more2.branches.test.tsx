/**
 * Branches encore ouvertes : sous-menus prestataire et compteurs.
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
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('Sidebar — branches encore ouvertes', () => {
  it('ouvre puis referme le calendrier d’un prestataire et celui d’une institution', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        if (String(url).includes('pending-count')) {
          return { json: async () => ({ success: true, pendingCount: 1 }) };
        }
        return { json: async () => ({ success: true, unreadCount: 12 }) };
      }),
    );
    session({
      id: 'p1',
      name: 'Bo',
      email: 'bo@example.com',
      roles: [ROLES.PROVIDER],
      providerInfo: { type: 'INDIVIDUAL', category: 'BTP' },
    });
    const view = render(
      <SidebarProvider>
        <Sidebar />
      </SidebarProvider>,
    );
    const calendar = screen.getByRole('button', { name: /Calendrier/ });
    fireEvent.click(calendar);
    expect(calendar).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('link', { name: 'Mes missions' })).toBeInTheDocument();
    fireEvent.click(calendar);
    expect(calendar).toHaveAttribute('aria-expanded', 'false');
    await waitFor(() => expect(screen.getByText('9+')).toBeInTheDocument());
    await waitFor(() => expect(screen.getByText('1')).toBeInTheDocument());
    view.unmount();

    nav.pathname = '/dashboard/institution/teams';
    session({
      id: 'i1',
      name: 'Awa Diallo',
      email: 'awa@example.com',
      avatar: '/avatar.png',
      roles: [ROLES.PROVIDER],
      providerInfo: { type: 'INSTITUTION' },
    });
    render(
      <SidebarProvider>
        <Sidebar />
      </SidebarProvider>,
    );
    const institution = screen.getByRole('button', { name: /Institution/ });
    expect(institution).toHaveAttribute('aria-expanded', 'true');
    fireEvent.click(institution);
    expect(institution).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(institution);
    fireEvent.error(screen.getByRole('img', { name: 'Awa Diallo' }));
    expect(screen.getByText('AD')).toBeInTheDocument();
  });

  it('encaisse un échec réseau des compteurs sans badge', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => {
      throw new Error('offline');
    }));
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
    await waitFor(() => expect(vi.mocked(fetch)).toHaveBeenCalled());
    expect(screen.queryByText('9+')).not.toBeInTheDocument();
  });
});
