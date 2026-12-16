/**
 * En-tête du tableau de bord : notifications, rôles, déconnexion, menu latéral.
 */
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { userState, signOut, openSidebar, push } = vi.hoisted(() => ({
  userState: {
    current: null as null | {
      name?: string;
      email?: string;
      roles?: string[];
      avatar?: string | { image: string };
    },
  },
  signOut: vi.fn(),
  openSidebar: vi.fn(),
  push: vi.fn(),
}));

vi.mock('@/hooks/auth/useAuth', () => ({
  useAuth: () => ({ user: userState.current, isAuthenticated: Boolean(userState.current) }),
}));
vi.mock('@/hooks/auth/useSignOut', () => ({
  useSignOut: () => ({ signOut, isSigningOut: false }),
}));
vi.mock('@/contexts/SidebarContext', () => ({
  useSidebar: () => ({ open: openSidebar }),
}));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push }),
}));
vi.mock('next/link', () => ({
  default: ({ children, href }: { children: React.ReactNode; href: string }) => (
    <a href={href}>{children}</a>
  ),
}));
vi.mock('next/image', () => ({
  default: ({ alt, onError }: { alt?: string; onError?: () => void }) => (
    <img alt={alt ?? ''} onError={onError} />
  ),
}));

import DashboardHeader from '@/components/layout/header/DashboardHeader';

const fetchMock = vi.mocked(global.fetch);

function json(body: unknown) {
  return { ok: true, json: async () => body } as Response;
}

const ago = (ms: number) => new Date(Date.now() - ms).toISOString();

describe('DashboardHeader', () => {
  beforeEach(() => {
    fetchMock.mockReset();
    signOut.mockReset();
    openSidebar.mockReset();
    push.mockReset();
    userState.current = null;
    fetchMock.mockResolvedValue(json({ success: true, unreadCount: 0, notifications: [] }));
  });

  it('ne rend rien sans utilisateur', () => {
    const { container } = render(<DashboardHeader />);
    expect(container).toBeEmptyDOMElement();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('affiche le rôle client, le badge et ouvre le menu des notifications', async () => {
    userState.current = { name: 'Awa Diop', email: 'awa@example.com', roles: ['CUSTOMER'] };
    const notifications = [
      {
        id: 'n1',
        subject: 'Paiement reçu',
        content: 'Votre transfert est confirmé',
        read: false,
        createdAt: ago(5 * 60_000),
        channels: [{ type: 'EMAIL' }, { type: 'SMS' }, { type: 'WHATSAPP' }],
      },
      {
        id: 'n2',
        subject: 'Rappel',
        content: 'À l’instant',
        read: true,
        createdAt: ago(1_000),
        channels: [{ type: 'PUSH' }],
      },
      {
        id: 'n3',
        subject: 'Hier',
        content: 'Ancien',
        read: true,
        createdAt: ago(3 * 3600_000),
        channels: [{ type: 'OTHER' }],
      },
      {
        id: 'n4',
        subject: 'La semaine dernière',
        content: 'Archive',
        read: true,
        createdAt: ago(3 * 86400_000),
        channels: [],
      },
    ];
    fetchMock.mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (init?.method === 'PATCH') return json({ success: true });
      if (url.includes('status=all')) {
        return json({ success: true, notifications });
      }
      return json({ success: true, unreadCount: 12, notifications });
    });

    render(<DashboardHeader />);
    expect(screen.getByText('Client')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Transférer un service/ })).toHaveAttribute(
      'href',
      '/#services',
    );
    await waitFor(() =>
      expect(screen.getByRole('button', { name: /Notifications, 12 non lues/ })).toBeInTheDocument(),
    );
    expect(screen.getByText('9+')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Notifications, 12 non lues/ }));
    expect(await screen.findByText('Paiement reçu')).toBeInTheDocument();
    expect(screen.getByText(/Il y a \d+ min/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Paiement reçu/ }));
    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(
        '/api/notifications',
        expect.objectContaining({ method: 'PATCH' }),
      ),
    );
    expect(push).toHaveBeenCalledWith('/dashboard/notifications');
  });

  it('annonce une liste vide et déconnecte depuis le menu compte', async () => {
    userState.current = {
      name: 'Bill',
      email: 'bill@example.com',
      roles: ['ADMIN', 'CUSTOMER'],
      avatar: { image: '/avatar.png' },
    };
    render(<DashboardHeader />);
    expect(screen.getByText('Administrateur')).toBeInTheDocument();
    expect(screen.getByText('CUSTOMER')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /^Notifications$/ }));
    expect(await screen.findByText('Aucune notification')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Mon compte : Bill/ }));
    expect(screen.getByRole('link', { name: 'Paramètres' })).toHaveAttribute(
      'href',
      '/dashboard/settings',
    );
    fireEvent.click(screen.getByRole('button', { name: 'Se déconnecter' }));
    expect(signOut).toHaveBeenCalled();
  });

  it('affiche Super Admin, les initiales, et ouvre le menu latéral', async () => {
    userState.current = { email: 'root@example.com', roles: ['SUPERADMIN'] };
    render(<DashboardHeader className="bordure" />);
    expect(screen.getByText('Super Admin')).toBeInTheDocument();
    expect(screen.getByText('RO')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Ouvrir le menu de navigation' }));
    expect(openSidebar).toHaveBeenCalled();
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
  });

  it('reste affiché si le chargement des notifications échoue', async () => {
    userState.current = { name: 'Awa', roles: ['PROVIDER'] };
    fetchMock.mockRejectedValue(new Error('offline'));
    render(<DashboardHeader />);
    expect(screen.getByText('Prestataire')).toBeInTheDocument();
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
  });
});
