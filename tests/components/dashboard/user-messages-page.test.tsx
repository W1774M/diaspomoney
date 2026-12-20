/**
 * Messagerie utilisateurs : auth, conversations, envoi et pièces jointes.
 */
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const notify = vi.hoisted(() => ({
  addSuccess: vi.fn(),
  addError: vi.fn(),
  addWarning: vi.fn(),
  addInfo: vi.fn(),
}));
const router = vi.hoisted(() => ({
  push: vi.fn(),
  replace: vi.fn(),
  prefetch: vi.fn(),
  back: vi.fn(),
}));
const auth = vi.hoisted(() => ({
  isAuthenticated: true,
  isLoading: false,
  user: { id: 'u1' } as { id?: string } | null,
}));
const messaging = vi.hoisted(() => ({
  conversations: [] as Array<Record<string, unknown>>,
  messages: [] as Array<Record<string, unknown>>,
  loading: false,
  fetchConversations: vi.fn(),
  fetchMessages: vi.fn(),
  sendMessage: vi.fn(() => Promise.resolve()),
}));

vi.mock('next/navigation', () => ({
  useRouter: () => router,
  usePathname: () => '/dashboard/messaging/users',
  useParams: () => ({ id: 'stable' }),
  useSearchParams: () => searchParams,
}));
const searchParams = vi.hoisted(() => ({ get: (_key: string) => null as string | null }));

vi.mock('@/components/ui/Notification', () => ({ useNotificationManager: () => notify }));
vi.mock('@/hooks', () => ({
  useAuth: () => ({
    isAuthenticated: auth.isAuthenticated,
    isLoading: auth.isLoading,
    user: auth.user,
  }),
}));
vi.mock('@/hooks/messaging/useMessaging', () => ({
  useMessaging: () => ({
    conversations: messaging.conversations,
    messages: messaging.messages,
    loading: messaging.loading,
    fetchConversations: messaging.fetchConversations,
    fetchMessages: messaging.fetchMessages,
    sendMessage: messaging.sendMessage,
  }),
}));

import UserMessagesPage from '../../../app/dashboard/messaging/users/page';

const conversations = [
  {
    id: 'c1',
    participant: { name: 'Awa Diop', avatar: '/awa.png', role: 'Prestataire' },
    unreadCount: 4,
    lastMessage: 'Bonjour',
    lastMessageTime: new Date('2024-06-01T14:05:00Z'),
  },
  {
    id: 'c2',
    participant: { name: 'Moussa Fall', role: 'Client' },
    unreadCount: 0,
    lastMessage: 'À demain',
    lastMessageTime: new Date('2024-06-01T15:10:00Z'),
  },
];

const messages = [
  { id: 'm1', senderId: 'u1', text: 'Mon message', timestamp: '2024-06-01T14:06:00Z' },
  { id: 'm2', senderId: 'autre', text: 'Réponse', timestamp: '2024-06-01T14:07:00Z' },
];

function fileOf(name: string, type: string, size?: number) {
  const file = new File(['bonjour'], name, { type });
  if (size !== undefined) Object.defineProperty(file, 'size', { value: size });
  return file;
}

beforeEach(() => {
  vi.clearAllMocks();
  auth.isAuthenticated = true;
  auth.isLoading = false;
  auth.user = { id: 'u1' };
  messaging.conversations = [];
  messaging.messages = [];
  messaging.loading = false;
  messaging.sendMessage.mockImplementation(() => Promise.resolve());
  window.HTMLElement.prototype.scrollIntoView = vi.fn();
  vi.mocked(fetch).mockReset();
});

describe('Messagerie avec les utilisateurs', () => {
  it("affiche le chargement puis redirige si l'utilisateur n'est pas connecté", () => {
    auth.isLoading = true;
    auth.isAuthenticated = false;
    const loading = render(<UserMessagesPage />);
    expect(loading.container.querySelector('.animate-spin')).toBeTruthy();
    expect(router.push).not.toHaveBeenCalled();
    loading.unmount();

    auth.isLoading = false;
    messaging.loading = true;
    auth.isAuthenticated = true;
    const busy = render(<UserMessagesPage />);
    expect(busy.container.querySelector('.animate-spin')).toBeTruthy();
    busy.unmount();

    messaging.loading = false;
    auth.isAuthenticated = false;
    const guest = render(<UserMessagesPage />);
    expect(guest.container).toBeEmptyDOMElement();
    expect(router.push).toHaveBeenCalledWith('/login');
  });

  it("n'interroge pas les conversations sans identifiant", () => {
    auth.user = {};
    render(<UserMessagesPage />);
    expect(screen.getByRole('heading', { name: 'Messages' })).toBeInTheDocument();
    expect(messaging.fetchConversations).not.toHaveBeenCalled();
    expect(screen.getByText('Aucune conversation')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'centre de notifications' })).toHaveAttribute(
      'href',
      '/dashboard/notifications',
    );
  });

  it('affiche une liste vide filtrée', () => {
    render(<UserMessagesPage />);
    expect(messaging.fetchConversations).toHaveBeenCalledWith('u1');
    fireEvent.change(screen.getByPlaceholderText('Rechercher une conversation...'), {
      target: { value: 'awa' },
    });
    expect(screen.getByText('Aucune conversation trouvée')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'centre de notifications' })).not.toBeInTheDocument();
  });

  it('ouvre une conversation, envoie un message et gère les pièces jointes', async () => {
    messaging.conversations = conversations;
    messaging.messages = messages;
    render(<UserMessagesPage />);

    expect(screen.getByText('Sélectionnez une conversation')).toBeInTheDocument();
    expect(screen.getByText('4')).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'Awa Diop' })).toHaveAttribute('src', '/awa.png');

    fireEvent.click(screen.getByRole('button', { name: /Awa Diop/ }));
    expect(messaging.fetchMessages).toHaveBeenCalledWith('c1', 'u1');
    expect(screen.getByText('Prestataire')).toBeInTheDocument();
    expect(screen.getByText('Mon message')).toBeInTheDocument();
    expect(screen.getByText('Réponse')).toBeInTheDocument();

    const box = screen.getByPlaceholderText('Tapez votre message...');
    fireEvent.keyPress(box, { key: 'Enter', code: 'Enter', charCode: 13, keyCode: 13, which: 13, shiftKey: true });
    fireEvent.keyPress(box, { key: 'a', charCode: 97, keyCode: 65, which: 65 });
    fireEvent.keyPress(box, { key: 'Enter', code: 'Enter', charCode: 13, keyCode: 13, which: 13, shiftKey: false });
    expect(messaging.sendMessage).not.toHaveBeenCalled();

    fireEvent.change(box, { target: { value: '  Bonjour Awa  ' } });
    fireEvent.click(screen.getByTitle('Envoyer'));
    expect(messaging.sendMessage).toHaveBeenCalledWith('c1', 'Bonjour Awa', 'u1', undefined);
    await waitFor(() => expect(messaging.fetchConversations).toHaveBeenCalledTimes(2));

    fireEvent.click(screen.getByRole('button', { name: /Moussa Fall/ }));
    expect(messaging.fetchMessages).toHaveBeenCalledWith('c2', 'u1');
    expect(screen.getByText('Client')).toBeInTheDocument();

    const input = screen.getByLabelText('Joindre un fichier');
    fireEvent.change(input, { target: { files: [] } });
    expect(notify.addError).not.toHaveBeenCalled();

    fireEvent.change(input, { target: { files: [fileOf('virus.exe', 'application/x-msdownload')] } });
    await waitFor(() => expect(notify.addError).toHaveBeenCalledWith(expect.stringContaining('non autorisé')));

    fireEvent.change(input, { target: { files: [fileOf('gros.txt', 'text/plain', 11 * 1024 * 1024)] } });
    await waitFor(() => expect(notify.addError).toHaveBeenCalledWith(expect.stringContaining('trop volumineux')));

    const upload = async (response: Response | Promise<Response> | unknown, reject = false) => {
      const before = notify.addError.mock.calls.length;
      if (reject) vi.mocked(fetch).mockRejectedValueOnce(response);
      else vi.mocked(fetch).mockResolvedValueOnce(response as Response);
      fireEvent.change(input, { target: { files: [fileOf('note.txt', 'text/plain')] } });
      await waitFor(() => expect(notify.addError.mock.calls.length).toBeGreaterThan(before));
    };

    await upload({ ok: false, json: async () => ({ error: 'upload refuse' }) } as Response);
    expect(notify.addError).toHaveBeenCalledWith('upload refuse');

    await upload({ ok: false, json: async () => ({}) } as Response);
    expect(notify.addError).toHaveBeenCalledWith("Erreur lors de l'upload de note.txt");

    await upload({ ok: true, json: async () => ({ success: false, error: 'quota' }) } as Response);
    expect(notify.addError).toHaveBeenCalledWith('quota');

    await upload({ ok: true, json: async () => ({ success: false }) } as Response);
    expect(notify.addError).toHaveBeenCalledWith("Erreur lors de l'upload de note.txt");

    await upload('panne', true);
    expect(notify.addError).toHaveBeenCalledWith("Erreur lors de l'upload");

    let release: (value: Response) => void = () => {};
    vi.mocked(fetch).mockImplementation(
      () =>
        new Promise((resolve) => {
          release = resolve;
        }),
    );
    fireEvent.change(input, { target: { files: [fileOf('note.txt', 'text/plain')] } });
    expect(await screen.findByText('Upload en cours...')).toBeInTheDocument();
    await act(async () => {
      release({
        ok: true,
        json: async () => ({
          success: true,
          attachment: { id: 'a1', name: 'note.txt', url: '/f/note.txt', type: 'text/plain' },
        }),
      } as Response);
    });
    expect(await screen.findByText('note.txt')).toBeInTheDocument();
    expect(notify.addSuccess).toHaveBeenCalledWith('1 fichier(s) ajouté(s) avec succès');

    fireEvent.click(screen.getByTitle('Retirer le fichier'));
    expect(screen.queryByText('note.txt')).not.toBeInTheDocument();

    vi.mocked(fetch).mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        success: true,
        attachment: { id: 'a2', name: 'scan.pdf', url: '/f/scan.pdf', type: 'application/pdf' },
      }),
    } as Response);
    fireEvent.change(input, { target: { files: [fileOf('scan.pdf', 'application/pdf')] } });
    expect(await screen.findByText('scan.pdf')).toBeInTheDocument();
    fireEvent.change(box, { target: { value: '   ' } });
    fireEvent.click(screen.getByTitle('Envoyer'));
    expect(messaging.sendMessage).toHaveBeenCalledWith('c2', '', 'u1', ['a2']);
  });

  it("n'envoie rien sans conversation sélectionnée ni sans utilisateur", () => {
    messaging.conversations = conversations;
    const view = render(<UserMessagesPage />);
    expect(screen.queryByLabelText('Joindre un fichier')).not.toBeInTheDocument();
    view.unmount();

    auth.user = {};
    messaging.conversations = conversations;
    render(<UserMessagesPage />);
    fireEvent.click(screen.getByRole('button', { name: /Awa Diop/ }));
    fireEvent.change(screen.getByPlaceholderText('Tapez votre message...'), { target: { value: 'salut' } });
    fireEvent.click(screen.getByTitle('Envoyer'));
    expect(messaging.sendMessage).not.toHaveBeenCalled();
  });
});
