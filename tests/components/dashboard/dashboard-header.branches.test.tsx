/**
 * Branches encore ouvertes des deux en-têtes de tableau de bord.
 */
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { userState, signOut, openSidebar, push, session } = vi.hoisted(() => ({
  userState: {
    current: null as null | {
      name?: string;
      email?: string;
      roles?: string[];
      avatar?: string | { image?: string; color?: string };
    },
  },
  signOut: vi.fn(),
  openSidebar: vi.fn(),
  push: vi.fn(),
  session: { signingOut: false },
}));

vi.mock('@/hooks/auth/useAuth', () => ({
  useAuth: () => ({ user: userState.current, isAuthenticated: Boolean(userState.current) }),
}));
vi.mock('@/hooks/auth/useSignOut', () => ({
  useSignOut: () => ({ signOut, isSigningOut: session.signingOut }),
}));
vi.mock('@/contexts/SidebarContext', () => ({
  useSidebar: () => ({ open: openSidebar }),
}));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push }),
}));
vi.mock('next/link', () => ({
  default: ({ children, href, onClick }: { children: ReactNode; href: string; onClick?: () => void }) => (
    <a href={href} onClick={onClick}>{children}</a>
  ),
}));
vi.mock('next/image', () => ({
  default: ({ alt, onError }: { alt?: string; onError?: () => void }) => (
    <img alt={alt ?? ''} onError={onError} />
  ),
}));

import SimpleHeader from '@/components/dashboard/DashboardHeader';
import DashboardHeader from '@/components/layout/header/DashboardHeader';

const fetchMock = vi.mocked(global.fetch);

function json(body: unknown, ok = true) {
  return { ok, json: async () => body } as Response;
}

const ago = (ms: number) => new Date(Date.now() - ms).toISOString();

describe('En-têtes du tableau de bord — branches restantes', () => {
  beforeEach(() => {
    fetchMock.mockReset();
    signOut.mockReset();
    openSidebar.mockReset();
    push.mockReset();
    session.signingOut = false;
    userState.current = null;
    fetchMock.mockResolvedValue(json({ success: true, unreadCount: 0, notifications: [] }));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('salue par le nom, avec le sous-titre par défaut puis un sous-titre choisi', () => {
    const { rerender } = render(<SimpleHeader userName="Awa" />);
    expect(screen.getByRole('heading', { name: 'Bonjour, Awa' })).toBeInTheDocument();
    expect(screen.getByText('Bienvenue sur votre tableau de bord Diaspomoney')).toBeInTheDocument();
    rerender(<SimpleHeader userName="Awa" subtitle="Vos services" />);
    expect(screen.getByText('Vos services')).toBeInTheDocument();
  });

  it('affiche CSM, bénéficiaire, un rôle inconnu, et un compte sans rôle', () => {
    userState.current = { name: 'Awa', roles: ['CSM'] };
    const { rerender } = render(<DashboardHeader />);
    expect(screen.getByText('CSM')).toBeInTheDocument();

    userState.current = { name: 'Bo', roles: ['BENEFICIARY'] };
    rerender(<DashboardHeader />);
    expect(screen.getByText('Bénéficiaire')).toBeInTheDocument();

    userState.current = { name: 'Kim', roles: ['GUEST'] };
    rerender(<DashboardHeader />);
    expect(screen.getAllByText('Utilisateur').length).toBeGreaterThan(0);

    userState.current = { name: 'Nu', roles: [] };
    rerender(<DashboardHeader />);
    expect(screen.getAllByText('Utilisateur').length).toBeGreaterThan(0);
  });

  it('compose le rôle secondaire, les initiales et le libellé sans nom', async () => {
    userState.current = { name: 'Ada', roles: ['ADMIN', 'ADMIN'] };
    const { rerender } = render(<DashboardHeader />);
    expect(screen.getByText('Administrateur')).toBeInTheDocument();
    expect(screen.getByText('AD')).toBeInTheDocument();

    userState.current = { email: 'x@y.z' };
    rerender(<DashboardHeader />);
    fireEvent.click(screen.getByRole('button', { name: /Mon compte : x@y.z/ }));
    expect(screen.getAllByText('Utilisateur').length).toBeGreaterThan(0);
    expect(screen.getByText('x@y.z')).toBeInTheDocument();

    userState.current = { roles: ['CUSTOMER'] };
    rerender(<DashboardHeader />);
    expect(screen.getByText('U')).toBeInTheDocument();
    expect(screen.getAllByText('Utilisateur').length).toBeGreaterThan(0);
  });

  it('affiche une photo texte, retombe sur les initiales, et déconnecte en cours', () => {
    userState.current = { name: 'Awa Diop', roles: ['CUSTOMER'], avatar: 'https://cdn.example/a.png' };
    const { rerender } = render(<DashboardHeader />);
    const photo = document.querySelector('img[alt=""]');
    expect(photo).not.toBeNull();
    fireEvent.error(photo!);
    expect(screen.getByText('AD')).toBeInTheDocument();

    userState.current = { name: 'Awa Diop', roles: ['CUSTOMER'], avatar: { color: 'red' } };
    rerender(<DashboardHeader />);
    expect(screen.getByText('AD')).toBeInTheDocument();
    expect(document.querySelector('img[alt=""]')).toBeNull();

    session.signingOut = true;
    userState.current = { name: 'Awa Diop', email: 'awa@example.com', roles: ['CUSTOMER'] };
    rerender(<DashboardHeader />);
    fireEvent.click(screen.getByRole('button', { name: /Mon compte : Awa Diop/ }));
    expect(screen.getByRole('button', { name: 'Déconnexion…' })).toBeDisabled();
  });

  it('compte une seule notification, ferme les liens du menu, et marque une lue', async () => {
    userState.current = { name: 'Awa Diop', email: 'awa@example.com', roles: ['CUSTOMER'] };
    const notifications = [
      {
        id: 'n1',
        subject: 'SMS reçu',
        content: 'Nouveau message',
        read: false,
        createdAt: ago(2 * 3600_000),
        channels: [{ type: 'WHATSAPP' }, { type: 'SMS' }],
      },
      {
        id: 'n2',
        subject: 'Déjà lue',
        content: 'Archive',
        read: true,
        createdAt: ago(3 * 86400_000),
        channels: [{ type: 'PUSH' }],
      },
    ];
    fetchMock.mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (init?.method === 'PATCH') return json({ success: false }, false);
      if (url.includes('status=all')) return json({ success: true, notifications });
      return json({ success: true, unreadCount: 1 });
    });

    render(<DashboardHeader />);
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Notifications, 1 non lue' })).toBeInTheDocument(),
    );
    expect(screen.getByText('1')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Notifications, 1 non lue' }));
    expect(await screen.findByText('SMS reçu')).toBeInTheDocument();
    expect(screen.getByText('1 non lue')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /SMS reçu/ }));
    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith('/api/notifications', expect.objectContaining({ method: 'PATCH' })),
    );
    expect(push).toHaveBeenCalledWith('/dashboard/notifications');
    fireEvent.click(screen.getByRole('button', { name: 'Notifications, 1 non lue' }));
    fireEvent.click(await screen.findByRole('button', { name: /Déjà lue/ }));

    fireEvent.click(screen.getByRole('button', { name: 'Notifications, 1 non lue' }));
    fireEvent.click(await screen.findByRole('link', { name: 'Voir toutes les notifications' }));

    fireEvent.click(screen.getByRole('button', { name: /Mon compte : Awa Diop/ }));
    fireEvent.click(screen.getByRole('link', { name: 'Paramètres' }));
    fireEvent.click(screen.getByRole('button', { name: /Mon compte : Awa Diop/ }));
    fireEvent.click(screen.getByRole('link', { name: 'Tableau de bord' }));
  });

  it('ignore un compteur en échec, une liste illisible, et un marquage qui plante', async () => {
    userState.current = { name: 'Awa', roles: ['PROVIDER'] };
    fetchMock.mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (init?.method === 'PATCH') throw new Error('patch');
      if (url.includes('status=all')) throw new Error('liste');
      return json({ success: false });
    });
    render(<DashboardHeader />);
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    fireEvent.click(screen.getByRole('button', { name: /^Notifications$/ }));
    expect(await screen.findByText('Aucune notification')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /^Notifications$/ }));

    fetchMock.mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
      if (init?.method === 'PATCH') throw new Error('patch');
      if (String(input).includes('status=all')) {
        return json({
          success: true,
          notifications: [{ id: 'n9', subject: 'Seul', content: 'x', read: false, createdAt: ago(1000), channels: [] }],
        });
      }
      return json({ success: true, unreadCount: 1, notifications: [] });
    });
    fireEvent.click(screen.getByRole('button', { name: /^Notifications$/ }));
    fireEvent.click(await screen.findByRole('button', { name: /Seul/ }));
    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith('/api/notifications', expect.objectContaining({ method: 'PATCH' })),
    );
  });

  it('rafraîchit le compteur quand l’onglet redevient visible', async () => {
    vi.useFakeTimers();
    userState.current = { name: 'Awa', roles: ['CUSTOMER'] };
    let unread = 0;
    fetchMock.mockImplementation(async () => json({ success: true, unreadCount: unread, notifications: [] }));
    let visibility: DocumentVisibilityState = 'visible';
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => visibility });

    render(<DashboardHeader />);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
    const afterMount = fetchMock.mock.calls.length;
    expect(afterMount).toBeGreaterThan(0);

    visibility = 'hidden';
    await act(async () => {
      await vi.advanceTimersByTimeAsync(30000);
    });
    expect(fetchMock.mock.calls.length).toBe(afterMount);

    visibility = 'visible';
    unread = 2;
    await act(async () => {
      await vi.advanceTimersByTimeAsync(30000);
    });
    expect(fetchMock.mock.calls.length).toBeGreaterThan(afterMount);
    document.dispatchEvent(new Event('visibilitychange'));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(fetchMock.mock.calls.length).toBeGreaterThan(afterMount + 1);
  });
});
