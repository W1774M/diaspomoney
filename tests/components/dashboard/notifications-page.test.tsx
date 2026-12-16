/**
 * Centre de notifications : filtres, catégories, actions, historique, pagination.
 */
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { auth, hook, push } = vi.hoisted(() => ({
  auth: { isAuthenticated: true, isLoading: false },
  hook: {
    notifications: [] as Array<Record<string, unknown>>,
    unreadCount: 0,
    loading: false,
    totalPages: 1,
    page: 1,
    fetchNotifications: vi.fn(),
    markAsRead: vi.fn(),
    markAllAsRead: vi.fn(),
    setPage: vi.fn(),
  },
  push: vi.fn(),
}));

vi.mock('@/hooks', () => ({
  useAuth: () => auth,
}));
vi.mock('@/hooks/notifications', () => ({
  useNotifications: () => hook,
}));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push }),
}));
vi.mock('next/link', () => ({
  default: ({ children, href }: { children: React.ReactNode; href: string }) => (
    <a href={href}>{children}</a>
  ),
}));

import NotificationsPage from '@/app/dashboard/notifications/page';

const fetchMock = vi.mocked(global.fetch);

function note(partial: Record<string, unknown>) {
  return {
    id: 'n1',
    type: 'PAYMENT_FAILED',
    subject: 'Paiement refusé',
    content: 'La carte a été refusée',
    status: 'FAILED',
    channels: [{ type: 'EMAIL' }, { type: 'SMS' }, { type: 'PUSH' }, { type: 'VOICE' }],
    read: false,
    createdAt: new Date().toISOString(),
    ...partial,
  };
}

describe('Centre de notifications', () => {
  beforeEach(() => {
    auth.isAuthenticated = true;
    auth.isLoading = false;
    hook.notifications = [];
    hook.unreadCount = 0;
    hook.loading = false;
    hook.totalPages = 1;
    hook.page = 1;
    hook.fetchNotifications.mockReset();
    hook.markAsRead.mockReset();
    hook.markAllAsRead.mockReset();
    hook.setPage.mockReset();
    push.mockReset();
    fetchMock.mockReset();
    fetchMock.mockResolvedValue({
      ok: true,
      json: async () => ({ success: true, notifications: [], pagination: { pages: 1 } }),
    } as Response);
  });

  it('redirige vers la connexion si la session est absente', async () => {
    auth.isAuthenticated = false;
    auth.isLoading = false;
    const { container } = render(<NotificationsPage />);
    await waitFor(() => expect(push).toHaveBeenCalledWith('/login'));
    expect(container).toBeEmptyDOMElement();
  });

  it('liste, filtre, marque comme lu et pagine', async () => {
    hook.notifications = [
      note({}),
      note({
        id: 'n2',
        type: 'BOOKING_CONFIRMED',
        subject: 'Réservation confirmée',
        content: 'Demain 10h',
        status: 'DELIVERED',
        read: true,
        createdAt: new Date(Date.now() - 2 * 86400_000).toISOString(),
        channels: [{ type: 'WHATSAPP' }],
      }),
      note({
        id: 'n3',
        type: 'SYSTEM_INFO',
        subject: 'Info système',
        content: 'Maintenance',
        status: 'SENT',
        read: true,
        createdAt: new Date(Date.now() - 10 * 86400_000).toISOString(),
      }),
    ];
    hook.unreadCount = 1;
    hook.totalPages = 3;
    hook.page = 2;

    render(<NotificationsPage />);
    expect(screen.getByRole('heading', { name: 'Centre de notifications' })).toBeInTheDocument();
    expect(hook.fetchNotifications).toHaveBeenCalledWith('all', 2);
    expect(screen.getByText('Paiement refusé')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Gérer les préférences/ })).toHaveAttribute(
      'href',
      '/dashboard/settings?tab=notifications',
    );

    fireEvent.click(screen.getByRole('button', { name: 'Tout marquer comme lu' }));
    expect(hook.markAllAsRead).toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: /Non lues/ }));
    await waitFor(() => expect(hook.fetchNotifications).toHaveBeenCalledWith('unread', 2));

    fireEvent.click(screen.getByRole('button', { name: /Paiements/ }));
    expect(screen.getByText('Paiement refusé')).toBeInTheDocument();
    expect(screen.queryByText('Réservation confirmée')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Voir mes transactions' }));
    expect(push).toHaveBeenCalledWith('/dashboard/payments/transactions');

    fireEvent.click(screen.getAllByRole('button', { name: 'Marquer comme lu' })[0]!);
    expect(hook.markAsRead).toHaveBeenCalledWith('n1');

    fireEvent.click(screen.getByRole('button', { name: 'Suivant' }));
    expect(hook.setPage).toHaveBeenCalledWith(3);
    expect(screen.getByText('Page 2 sur 3')).toBeInTheDocument();
  });

  it('ouvre l’onglet à faire puis l’historique', async () => {
    hook.notifications = [
      note({ type: 'KYC_REJECTED', subject: 'KYC refusé', content: 'Document illisible' }),
      note({
        id: 'n4',
        type: 'DISPUTE_CREATED',
        subject: 'Litige ouvert',
        content: 'Contestation',
        read: true,
        status: 'EXPIRED',
      }),
    ];
    hook.unreadCount = 1;
    fetchMock.mockResolvedValue({
      ok: true,
      json: async () => ({
        success: true,
        notifications: [
          note({
            id: 'h1',
            type: 'TICKET_OPENED',
            subject: 'Ticket ancien',
            content: 'Archivé',
            read: true,
            status: 'PENDING',
          }),
        ],
        pagination: { pages: 2 },
      }),
    } as Response);

    render(<NotificationsPage />);
    fireEvent.click(screen.getByRole('button', { name: 'À faire' }));
    expect(screen.getByRole('heading', { name: 'À faire' })).toBeInTheDocument();
    expect(screen.getByText('KYC refusé')).toBeInTheDocument();
    expect(screen.getByText('Litige ouvert')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Voir mon compte' }));
    expect(push).toHaveBeenCalledWith('/dashboard/customer');

    fireEvent.click(screen.getByRole('button', { name: 'Historique' }));
    expect(screen.getByRole('heading', { name: 'Historique complet' })).toBeInTheDocument();
    expect(await screen.findByText('Ticket ancien')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Contacter le support' }));
    expect(push).toHaveBeenCalledWith('/dashboard/settings/support');
  });

  it('affiche l’état vide des non lues', async () => {
    hook.notifications = [];
    render(<NotificationsPage />);
    fireEvent.click(screen.getByRole('button', { name: /Non lues \(0\)/ }));
    expect(
      await screen.findByText("Vous n'avez aucune notification non lue"),
    ).toBeInTheDocument();
  });
});
