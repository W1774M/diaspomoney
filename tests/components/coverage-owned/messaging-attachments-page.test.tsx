/**
 * Pièces jointes de messagerie : chargement, vide, filtres et suppression.
 */
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const notifications = vi.hoisted(() => ({ addError: vi.fn(), addSuccess: vi.fn() }));

vi.mock('@/components/ui/Notification', () => ({
  useNotificationManager: () => notifications,
}));

vi.mock('@/components/auth', () => ({
  AuthorizedRoute: ({ children }: { children: ReactNode }) => <>{children}</>,
}));

vi.mock('next/image', () => ({
  default: (props: { alt?: string; src?: string }) => <img alt={props.alt ?? ''} src={props.src} />,
}));

import AttachmentsPage from '@/app/dashboard/messaging/attachments/page';

const pieces = [
  {
    id: 'a-1',
    name: 'radio.png',
    type: 'image/png',
    size: 12,
    url: '/files/radio.png',
    uploadedBy: 'Awa',
    uploadedAt: '2026-03-01T10:00:00.000Z',
    conversationId: 'c-1',
    messageId: 'm-1',
  },
  {
    id: 'a-2',
    name: 'compte-rendu.pdf',
    type: 'application/pdf',
    size: 2048,
    url: '/files/compte-rendu.pdf',
    uploadedBy: 'Bo',
    uploadedAt: '2026-04-02T10:00:00.000Z',
    conversationId: 'c-1',
    messageId: 'm-2',
  },
  {
    id: 'a-3',
    name: 'notes.txt',
    type: 'text/plain',
    size: 5 * 1024 * 1024,
    url: '/files/notes.txt',
    uploadedBy: 'Chloé',
    uploadedAt: '2026-05-03T10:00:00.000Z',
    conversationId: 'c-2',
    messageId: 'm-3',
  },
];

function reponse(body: unknown, ok = true) {
  return Promise.resolve({ ok, json: async () => body } as Response);
}

describe('Page des pièces jointes', () => {
  beforeEach(() => {
    notifications.addError.mockReset();
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    window.open = vi.fn();
    vi.mocked(fetch).mockReset();
  });

  afterEach(() => {
    vi.mocked(window.confirm).mockRestore();
  });

  it('affiche le chargement puis une liste riche', async () => {
    let resoudre: (valeur: Response) => void = () => undefined;
    vi.mocked(fetch).mockImplementation(
      () =>
        new Promise(resolve => {
          resoudre = resolve;
        }),
    );
    render(<AttachmentsPage />);
    expect(document.querySelector('.animate-spin')).toBeTruthy();
    resoudre(await reponse({ success: true, attachments: pieces }));
    expect(await screen.findByText('radio.png')).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'radio.png' })).toBeInTheDocument();
    expect(screen.getByText('compte-rendu.pdf')).toBeInTheDocument();
    expect(screen.getByText('notes.txt')).toBeInTheDocument();
    expect(screen.getByText('12 B')).toBeInTheDocument();
    expect(screen.getByText('2.0 KB')).toBeInTheDocument();
    expect(screen.getByText('5.0 MB')).toBeInTheDocument();
    expect(screen.getByText('Par Awa')).toBeInTheDocument();
  });

  it('affiche le vide sans critère, puis avec recherche', async () => {
    vi.mocked(fetch).mockImplementation(() => reponse({ success: false }));
    const vue = render(<AttachmentsPage />);
    expect(await screen.findByText("Vous n'avez aucune pièce jointe pour le moment")).toBeInTheDocument();
    vue.unmount();

    vi.mocked(fetch).mockRejectedValue(new Error('offline'));
    render(<AttachmentsPage />);
    expect(await screen.findByText("Vous n'avez aucune pièce jointe pour le moment")).toBeInTheDocument();
  });

  it('filtre, télécharge et supprime', async () => {
    vi.mocked(fetch).mockImplementation((_entree, init) => {
      if (init?.method === 'DELETE') return reponse({ success: true });
      return reponse({ success: true, attachments: pieces });
    });
    render(<AttachmentsPage />);
    expect(await screen.findByText('radio.png')).toBeInTheDocument();

    fireEvent.change(screen.getByPlaceholderText('Rechercher une pièce jointe...'), { target: { value: 'notes' } });
    await waitFor(() => expect(screen.queryByText('radio.png')).not.toBeInTheDocument());
    expect(screen.getByText('notes.txt')).toBeInTheDocument();

    fireEvent.change(screen.getByPlaceholderText('Rechercher une pièce jointe...'), { target: { value: 'absent' } });
    expect(await screen.findByText('Aucune pièce jointe ne correspond à vos critères')).toBeInTheDocument();

    fireEvent.change(screen.getByPlaceholderText('Rechercher une pièce jointe...'), { target: { value: '' } });
    expect(await screen.findByText('radio.png')).toBeInTheDocument();
    fireEvent.change(screen.getByTitle('Filtrer par type'), { target: { value: 'document' } });
    expect(await screen.findByText('compte-rendu.pdf')).toBeInTheDocument();
    expect(screen.queryByText('radio.png')).not.toBeInTheDocument();

    fireEvent.click(screen.getAllByRole('button', { name: /Télécharger/ })[0]!);
    expect(window.open).toHaveBeenCalledWith('/files/compte-rendu.pdf', '_blank');

    vi.mocked(window.confirm).mockReturnValueOnce(false);
    fireEvent.click(screen.getAllByTitle('Supprimer')[0]!);
    expect(fetch).not.toHaveBeenCalledWith(expect.stringContaining('method'), expect.anything());

    fireEvent.click(screen.getAllByTitle('Supprimer')[0]!);
    await waitFor(() => expect(screen.queryByText('compte-rendu.pdf')).not.toBeInTheDocument());
  });

  it('signale un échec de suppression', async () => {
    vi.mocked(fetch).mockImplementation((_entree, init) => {
      if (init?.method === 'DELETE') return reponse({ success: false });
      return reponse({ success: true, attachments: pieces });
    });
    render(<AttachmentsPage />);
    await screen.findByText('radio.png');
    fireEvent.click(screen.getAllByTitle('Supprimer')[0]!);
    await waitFor(() => expect(notifications.addError).toHaveBeenCalledWith('Erreur lors de la suppression'));

    vi.mocked(fetch).mockImplementation((_entree, init) => {
      if (init?.method === 'DELETE') return Promise.reject(new Error('coupure'));
      return reponse({ success: true, attachments: pieces });
    });
    fireEvent.click(screen.getAllByTitle('Supprimer')[1]!);
    await waitFor(() => expect(notifications.addError).toHaveBeenCalledTimes(2));
  });
});
