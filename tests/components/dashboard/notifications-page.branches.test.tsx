/**
 * Centre de notifications : historique en échec, durées, filtres et pagination.
 */
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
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
const searchParams = vi.hoisted(() => new URLSearchParams());

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push, replace: vi.fn(), prefetch: vi.fn(), back: vi.fn() }),
  usePathname: () => '/dashboard/notifications',
  useSearchParams: () => searchParams,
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
    type: 'SYSTEM_INFO',
    subject: 'Info',
    content: 'Détail',
    status: 'UNKNOWN',
    channels: [{ type: 'FAX' }],
    read: false,
    createdAt: new Date().toISOString(),
    ...partial,
  };
}

describe('Centre de notifications — branches restantes', () => {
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
  });

  it('affiche le chargement tant que la session ou la liste n’est pas prête', () => {
    auth.isLoading = true;
    const { rerender, container } = render(<NotificationsPage />);
    expect(container.querySelector('.animate-spin')).toBeTruthy();

    auth.isLoading = false;
    hook.loading = true;
    rerender(<NotificationsPage />);
    expect(container.querySelector('.animate-spin')).toBeTruthy();
  });

  it('classe sécurité, support et système, et marque l’icône comme lue', () => {
    const minutesAgo = new Date(Date.now() - 5 * 60_000).toISOString();
    const hoursAgo = new Date(Date.now() - 3 * 3_600_000).toISOString();
    hook.notifications = [
      note({ id: 'sec', type: 'LOGIN_NEW', subject: 'Nouvelle connexion', createdAt: minutesAgo }),
      note({ id: 'tf', type: 'TWO_FACTOR_ENABLED', subject: 'Double facteur', read: true, createdAt: hoursAgo }),
      note({ id: 'cmp', type: 'COMPLAINT_OPENED', subject: 'Réclamation', read: true }),
      note({ id: 'vide', type: '', subject: 'Sans type', read: true, status: 'QUEUED' }),
    ];
    hook.unreadCount = 1;
    hook.totalPages = 2;
    hook.page = 2;
    render(<NotificationsPage />);

    fireEvent.click(screen.getByRole('button', { name: /Sécurité/ }));
    expect(screen.getByText('Nouvelle connexion')).toBeInTheDocument();
    expect(screen.getByText('Double facteur')).toBeInTheDocument();
    expect(screen.getByText(/Il y a 5 min/)).toBeInTheDocument();
    expect(screen.getByText(/Il y a 3h/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Support/ }));
    expect(screen.getByText('Réclamation')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /^Tout \(/ }));
    expect(screen.getByText('Sans type')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /^Lues$/ }));
    fireEvent.click(screen.getByRole('button', { name: /^Toutes/ }));
    fireEvent.click(screen.getByTitle('Marquer comme lu'));
    expect(hook.markAsRead).toHaveBeenCalledWith('sec');

    fireEvent.click(screen.getByRole('button', { name: 'Précédent' }));
    expect(hook.setPage).toHaveBeenCalledWith(1);
  });

  it('encaisse un historique en erreur, vide, ou sans pagination', async () => {
    hook.notifications = [note({ id: 'live', subject: 'Live' })];
    const pending: Array<(value: Response) => void> = [];
    fetchMock.mockImplementation(
      () =>
        new Promise((resolve) => {
          pending.push(resolve);
        }),
    );
    render(<NotificationsPage />);
    fireEvent.click(screen.getByRole('button', { name: 'Historique' }));
    expect(document.querySelector('.animate-spin')).toBeTruthy();

    await act(async () => {
      pending.splice(0).forEach((resolve) =>
        resolve({ ok: false, json: async () => ({}) } as Response),
      );
    });
    expect(await screen.findByText(/Aucune notification/)).toBeInTheDocument();

    fetchMock.mockResolvedValue({
      ok: true,
      json: async () => ({ success: true }),
    } as Response);
    fireEvent.click(screen.getByRole('button', { name: 'Temps réel' }));
    fireEvent.click(screen.getByRole('button', { name: 'Historique' }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());

    fetchMock.mockResolvedValue({
      ok: true,
      json: async () => ({ success: false, notifications: null, pagination: {} }),
    } as Response);
    fireEvent.click(screen.getByRole('button', { name: 'Temps réel' }));
    fireEvent.click(screen.getByRole('button', { name: 'Historique' }));
    expect(await screen.findByText(/Aucune notification/)).toBeInTheDocument();
  });
});
