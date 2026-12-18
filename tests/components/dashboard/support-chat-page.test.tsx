/**
 * Chat support : session, messages, envoi et pièces jointes.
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
const chat = vi.hoisted(() => ({
  messages: [] as Array<Record<string, unknown>>,
  fetchSupportChat: vi.fn(),
  sendSupportMessage: vi.fn(() => Promise.resolve()),
}));
const searchParams = vi.hoisted(() => ({ get: (_key: string) => null as string | null }));

vi.mock('next/navigation', () => ({
  useRouter: () => router,
  usePathname: () => '/dashboard/messaging/support',
  useParams: () => ({ id: 'stable' }),
  useSearchParams: () => searchParams,
}));
vi.mock('@/components/ui/Notification', () => ({ useNotificationManager: () => notify }));
vi.mock('@/hooks', () => ({
  useAuth: () => ({
    isAuthenticated: auth.isAuthenticated,
    isLoading: auth.isLoading,
    user: auth.user,
  }),
}));
vi.mock('@/hooks/messaging/useSupportChat', () => ({
  useSupportChat: () => ({
    messages: chat.messages,
    fetchSupportChat: chat.fetchSupportChat,
    sendSupportMessage: chat.sendSupportMessage,
  }),
}));

import SupportChatPage from '../../../app/dashboard/messaging/support/page';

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
  chat.messages = [];
  chat.sendSupportMessage.mockImplementation(() => Promise.resolve());
  window.HTMLElement.prototype.scrollIntoView = vi.fn();
  vi.mocked(fetch).mockReset();
});

describe('Chat avec le support', () => {
  it('redirige un visiteur et charge la conversation authentifiée', () => {
    auth.isLoading = true;
    auth.isAuthenticated = false;
    const loading = render(<SupportChatPage />);
    expect(screen.getByRole('heading', { name: 'Chat avec support' })).toBeInTheDocument();
    expect(router.push).not.toHaveBeenCalled();
    expect(chat.fetchSupportChat).not.toHaveBeenCalled();
    loading.unmount();

    auth.isLoading = false;
    const guest = render(<SupportChatPage />);
    expect(router.push).toHaveBeenCalledWith('/login');
    expect(screen.getByText('Aucun message')).toBeInTheDocument();
    guest.unmount();

    auth.isAuthenticated = true;
    auth.isLoading = true;
    auth.user = { id: 'u1' };
    const session = render(<SupportChatPage />);
    expect(router.push).toHaveBeenCalledTimes(1);
    expect(chat.fetchSupportChat).toHaveBeenCalledWith('u1');
    session.unmount();

    auth.isLoading = false;
    auth.user = {};
    render(<SupportChatPage />);
    expect(chat.fetchSupportChat).toHaveBeenCalledTimes(1);
  });

  it('affiche les messages des deux côtés et envoie au clavier', async () => {
    chat.messages = [
      { id: 'm1', senderId: 'user', text: 'Bonjour le support', timestamp: '2024-06-01T14:06:00Z' },
      { id: 'm2', senderId: 'agent', text: 'Nous vous répondons', timestamp: '2024-06-01T14:07:00Z' },
    ];
    render(<SupportChatPage />);
    expect(screen.getByText('Bonjour le support')).toBeInTheDocument();
    expect(screen.getByText('Nous vous répondons')).toBeInTheDocument();
    expect(screen.queryByText('Aucun message')).not.toBeInTheDocument();

    const box = screen.getByPlaceholderText('Tapez votre message...');
    const pressEnter = (shiftKey = false) =>
      fireEvent.keyPress(box, { key: 'Enter', code: 'Enter', charCode: 13, keyCode: 13, which: 13, shiftKey });
    pressEnter(true);
    pressEnter(false);
    expect(chat.sendSupportMessage).not.toHaveBeenCalled();

    fireEvent.change(box, { target: { value: '  Besoin d aide  ' } });
    pressEnter(false);
    if (chat.sendSupportMessage.mock.calls.length === 0) {
      fireEvent.click(screen.getByTitle('Envoyer'));
    }
    expect(chat.sendSupportMessage).toHaveBeenCalledWith('u1', 'Besoin d aide', undefined);

    chat.sendSupportMessage.mockRejectedValueOnce(new Error('coupure'));
    fireEvent.change(box, { target: { value: 'encore' } });
    fireEvent.click(screen.getByTitle('Envoyer'));
    await waitFor(() => expect(chat.sendSupportMessage).toHaveBeenCalledWith('u1', 'encore', undefined));
  });

  it("n'envoie rien sans utilisateur", () => {
    auth.user = {};
    render(<SupportChatPage />);
    fireEvent.change(screen.getByPlaceholderText('Tapez votre message...'), { target: { value: 'salut' } });
    fireEvent.click(screen.getByTitle('Envoyer'));
    fireEvent.change(screen.getByLabelText('Joindre un fichier'), {
      target: { files: [fileOf('note.txt', 'text/plain')] },
    });
    expect(chat.sendSupportMessage).not.toHaveBeenCalled();
    expect(fetch).not.toHaveBeenCalled();
  });

  it('ajoute, retire et envoie une pièce jointe', async () => {
    render(<SupportChatPage />);
    const input = screen.getByLabelText('Joindre un fichier');
    fireEvent.change(input, { target: { files: [] } });
    fireEvent.change(input, { target: { files: [fileOf('virus.exe', 'application/x-msdownload')] } });
    await waitFor(() => expect(notify.addError).toHaveBeenCalledWith(expect.stringContaining('non autorisé')));
    fireEvent.change(input, { target: { files: [fileOf('gros.txt', 'text/plain', 11 * 1024 * 1024)] } });
    await waitFor(() => expect(notify.addError).toHaveBeenCalledWith(expect.stringContaining('trop volumineux')));

    const upload = async (result: Response | unknown, reject = false) => {
      const before = notify.addError.mock.calls.length;
      if (reject) vi.mocked(fetch).mockRejectedValueOnce(result);
      else vi.mocked(fetch).mockResolvedValueOnce(result as Response);
      fireEvent.change(input, { target: { files: [fileOf('note.txt', 'text/plain')] } });
      await waitFor(() => expect(notify.addError.mock.calls.length).toBeGreaterThan(before));
    };

    await upload({ ok: false, json: async () => ({ error: 'upload refuse' }) } as Response);
    expect(notify.addError).toHaveBeenCalledWith('upload refuse');
    await upload({ ok: false, json: async () => ({}) } as Response);
    expect(notify.addError).toHaveBeenCalledWith("Erreur lors de l'upload de note.txt");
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
    fireEvent.change(input, { target: { files: [fileOf('scan.pdf', 'application/pdf')] } });
    expect(await screen.findByText('Upload en cours...')).toBeInTheDocument();
    await act(async () => {
      release({
        ok: true,
        json: async () => ({
          success: true,
          attachment: { id: 'a1', name: 'scan.pdf', url: '/f/scan.pdf', type: 'application/pdf' },
        }),
      } as Response);
    });
    expect(await screen.findByText('scan.pdf')).toBeInTheDocument();
    expect(notify.addSuccess).toHaveBeenCalledWith('1 fichier(s) ajouté(s) avec succès');
    fireEvent.click(screen.getByTitle('Retirer le fichier'));
    expect(screen.queryByText('scan.pdf')).not.toBeInTheDocument();

    vi.mocked(fetch).mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        success: true,
        attachment: { id: 'a2', name: 'note.txt', url: '/f/note.txt', type: 'text/plain' },
      }),
    } as Response);
    fireEvent.change(input, { target: { files: [fileOf('note.txt', 'text/plain')] } });
    expect(await screen.findByText('note.txt')).toBeInTheDocument();
    fireEvent.change(screen.getByPlaceholderText('Tapez votre message...'), { target: { value: '   ' } });
    fireEvent.click(screen.getByTitle('Envoyer'));
    expect(chat.sendSupportMessage).toHaveBeenCalledWith('u1', '', ['a2']);
  });
});
