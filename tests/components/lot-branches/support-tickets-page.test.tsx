/**
 * Tickets de support : chargement, erreur, liste vide et filtres.
 */
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const nav = vi.hoisted(() => ({
  router: { push: vi.fn(), replace: vi.fn(), back: vi.fn(), prefetch: vi.fn() },
  search: new URLSearchParams(),
  params: {} as Record<string, string>,
}));

vi.mock('@/components/auth', () => ({
  AuthorizedRoute: ({ children }: { children: ReactNode }) => <>{children}</>,
}));
vi.mock('next/navigation', () => ({
  useRouter: () => nav.router,
  usePathname: () => '/dashboard/settings/tickets',
  useSearchParams: () => nav.search,
  useParams: () => nav.params,
}));
vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
    <a href={href} {...rest}>{children}</a>
  ),
}));

import SupportTicketsPage from '@/app/dashboard/settings/tickets/page';

const fetchMock = vi.mocked(global.fetch);

function ticket(partial: Record<string, unknown>) {
  return {
    _id: 't1',
    subject: 'Sujet',
    status: 'open',
    priority: 'low',
    messages: [{ text: 'Bonjour le support' }],
    ...partial,
  };
}

describe('Page des tickets de support', () => {
  beforeEach(() => {
    nav.router.push.mockReset();
    fetchMock.mockReset();
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  it('affiche le chargement tant que la requête est en cours', () => {
    fetchMock.mockReturnValue(new Promise(() => {}));
    render(<SupportTicketsPage />);
    expect(document.querySelector('.animate-spin')).toBeTruthy();
    expect(screen.queryByRole('heading', { name: 'Aucun ticket' })).not.toBeInTheDocument();
  });

  it('affiche une liste vide si la réponse est vide, refusée ou invalide', async () => {
    fetchMock.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ success: true, tickets: [] }),
    } as Response);
    const empty = render(<SupportTicketsPage />);
    expect(await screen.findByRole('heading', { name: 'Aucun ticket' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Créer un ticket' })).toHaveAttribute(
      'href',
      '/dashboard/messaging/support',
    );
    empty.unmount();

    fetchMock.mockResolvedValueOnce({ ok: false } as Response);
    const refused = render(<SupportTicketsPage />);
    expect(await screen.findByRole('heading', { name: 'Aucun ticket' })).toBeInTheDocument();
    refused.unmount();

    fetchMock.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ success: false, tickets: [ticket({})] }),
    } as Response);
    const ignored = render(<SupportTicketsPage />);
    expect(await screen.findByText('Total')).toBeInTheDocument();
    expect(screen.getAllByText('0').length).toBeGreaterThan(0);
    ignored.unmount();

    fetchMock.mockRejectedValueOnce(new Error('réseau'));
    render(<SupportTicketsPage />);
    expect(await screen.findByRole('heading', { name: 'Aucun ticket' })).toBeInTheDocument();
  });

  it('liste les tickets, filtre, recherche et ouvre le détail', async () => {
    fetchMock.mockResolvedValue({
      ok: true,
      json: async () => ({
        success: true,
        tickets: [
          ticket({ _id: 'open-1', subject: 'Carte refusée', status: 'open', priority: 'high' }),
          ticket({
            _id: 'prog-1',
            subject: 'Dossier en cours',
            status: 'in_progress',
            priority: 'medium',
            messages: ['texte brut'],
          }),
          ticket({
            _id: 'closed-1',
            subject: 'Déjà clos',
            status: 'closed',
            priority: 'low',
            messages: [],
          }),
          ticket({
            _id: 'ok-1',
            subject: 'Résolu hier',
            status: 'resolved',
            priority: 'urgent',
            messages: [{}, { text: 'Pièce jointe illisible' }],
          }),
          ticket({
            _id: 'arch-1',
            subject: '',
            status: 'archived',
            priority: 'low',
            messages: 'pas-un-tableau',
          }),
        ],
      }),
    } as Response);

    render(<SupportTicketsPage />);
    expect(await screen.findByText('Carte refusée')).toBeInTheDocument();
    expect(screen.getByText('Haute')).toHaveClass('text-red-600');
    expect(screen.getByText('Moyenne')).toHaveClass('text-orange-600');
    expect(screen.getAllByText('Basse').some((node) => node.className.includes('text-brand-700'))).toBe(true);
    expect(screen.getAllByText('Basse').some((node) => node.className.includes('text-gray-600'))).toBe(true);
    expect(screen.getByText('Ouvert')).toHaveClass('bg-blue-100');
    expect(screen.getAllByText('En cours').some((node) => node.classList.contains('bg-orange-100'))).toBe(true);
    expect(screen.getByText('Fermé')).toHaveClass('bg-gray-100');
    expect(screen.getByText('Résolu')).toHaveClass('bg-green-100');
    expect(screen.getByText('archived')).toHaveClass('bg-gray-100');
    expect(screen.getByText('Sans objet')).toBeInTheDocument();
    expect(screen.getByText('Bonjour le support')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Nouveau ticket/ })).toHaveAttribute(
      'href',
      '/dashboard/messaging/support',
    );

    fireEvent.change(screen.getByPlaceholderText('Rechercher un ticket...'), {
      target: { value: 'ILLISIBLE' },
    });
    expect(screen.getByText('Résolu hier')).toBeInTheDocument();
    expect(screen.queryByText('Carte refusée')).not.toBeInTheDocument();

    fireEvent.change(screen.getByPlaceholderText('Rechercher un ticket...'), {
      target: { value: 'carte' },
    });
    expect(screen.getByText('Carte refusée')).toBeInTheDocument();

    fireEvent.change(screen.getByPlaceholderText('Rechercher un ticket...'), {
      target: { value: 'introuvable' },
    });
    expect(screen.getByRole('heading', { name: 'Aucun ticket' })).toBeInTheDocument();

    fireEvent.change(screen.getByPlaceholderText('Rechercher un ticket...'), {
      target: { value: '' },
    });
    fireEvent.change(screen.getByTitle('Filtrer par statut'), { target: { value: 'closed' } });
    expect(screen.getByText('Déjà clos')).toBeInTheDocument();
    expect(screen.queryByText('Carte refusée')).not.toBeInTheDocument();

    fireEvent.click(screen.getByText('Déjà clos'));
    expect(nav.router.push).toHaveBeenCalledWith('/dashboard/messaging/support?ticket=closed-1');
  });
});
