/**
 * Annonces d'accueil : liste vide, replis, formulaire et erreurs.
 */
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { HomeAnnouncement } from '@/lib/home-content';

const notify = vi.hoisted(() => ({
  addSuccess: vi.fn(),
  addError: vi.fn(),
  addWarning: vi.fn(),
  addInfo: vi.fn(),
}));

vi.mock('@/components/ui/Notification', () => ({ useNotificationManager: () => notify }));

import { AnnouncementsPanel } from '@/app/dashboard/home-content/_components/AnnouncementsPanel';

type Row = HomeAnnouncement & { createdAt: string | null };

const base = (extra: Partial<Row> = {}): Row => ({
  id: 'a1',
  title: 'Offre',
  message: '',
  imageUrl: '/img/offre.png',
  imageAlt: 'Offre',
  href: '',
  ctaLabel: '',
  isActive: false,
  startsAt: null,
  endsAt: null,
  frequencyHours: 5,
  version: 'a1',
  createdAt: null,
  ...extra,
});

let rows: Row[];
let failLoad = false;
let failNext = false;

const json = (data: unknown, ok = true) => ({ ok, json: async () => data }) as Response;

beforeEach(() => {
  vi.clearAllMocks();
  rows = [base()];
  failLoad = false;
  failNext = false;
  vi.mocked(global.fetch).mockImplementation(async (input, init) => {
    const url = String(input);
    const method = init?.method ?? 'GET';
    if (failLoad && method === 'GET') return json({ error: 'indisponible' }, false);
    if (url.includes('/images')) {
      if (failNext) return json({ error: 'upload refusé' }, false);
      return json({ url: '/img/televerse.png' });
    }
    if (method === 'GET') return json({ announcements: rows });
    if (failNext) return json({ message: 'écriture refusée' }, false);
    return json({ success: true });
  });
});

describe('AnnouncementsPanel — branches restantes', () => {
  it('signale un chargement impossible et une liste vide', async () => {
    failLoad = true;
    const view = render(<AnnouncementsPanel />);
    await waitFor(() =>
      expect(notify.addError).toHaveBeenCalledWith(expect.stringContaining('Chargement impossible')),
    );
    view.unmount();

    failLoad = false;
    rows = [];
    render(<AnnouncementsPanel />);
    expect(await screen.findByText('Aucune annonce.')).toBeInTheDocument();
  });

  it('décrit une fréquence libre, un lien absent, et active une annonce', async () => {
    render(<AnnouncementsPanel />);
    expect(await screen.findByText(/Toutes les 5 h/)).toBeInTheDocument();
    expect(screen.queryByText(/Lien :/)).not.toBeInTheDocument();

    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Activer' })));
    expect(notify.addSuccess).toHaveBeenCalledWith('Annonce activée');

    failNext = true;
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Activer' })));
    expect(notify.addError).toHaveBeenCalledWith(expect.stringContaining('écriture refusée'));
  });

  it('ferme le formulaire, ignore un fichier vide, et enregistre sans lien', async () => {
    rows = [base({ href: '/services/health', ctaLabel: 'Voir', isActive: true, frequencyHours: 24 })];
    render(<AnnouncementsPanel />);
    await screen.findByText(/Lien : \/services\/health/);

    fireEvent.click(screen.getByRole('button', { name: 'Nouvelle annonce' }));
    fireEvent.click(screen.getByRole('button', { name: 'Fermer' }));
    expect(screen.queryByRole('heading', { name: 'Nouvelle annonce' })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Nouvelle annonce' }));
    fireEvent.change(screen.getByLabelText('Texte', { exact: false }), { target: { value: 'Bonjour' } });
    fireEvent.change(screen.getByLabelText('Début'), { target: { value: '2026-06-01T09:00' } });
    fireEvent.change(screen.getByLabelText(/Choisir une image/), { target: { files: [] } });
    expect(notify.addError).not.toHaveBeenCalled();

    failNext = true;
    fireEvent.change(screen.getByLabelText(/Choisir une image/), {
      target: { files: [new File(['x'], 'a.png', { type: 'image/png' })] },
    });
    await waitFor(() => expect(notify.addError).toHaveBeenCalledWith(expect.stringContaining('upload refusé')));

    failNext = false;
    fireEvent.change(screen.getByLabelText(/Choisir une image/), {
      target: { files: [new File(['x'], 'a.png', { type: 'image/png' })] },
    });
    await waitFor(() => expect(screen.getByText('Titre de l’annonce')).toBeInTheDocument());
    fireEvent.click(screen.getByRole('button', { name: 'Annuler' }));

    fireEvent.click(screen.getByRole('button', { name: 'Supprimer' }));
    const dialog = screen.getByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Annuler' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Nouvelle annonce' }));
    fireEvent.change(screen.getByLabelText('Titre'), { target: { value: 'Promo' } });
    fireEvent.change(screen.getByLabelText(/Description de l’image/), { target: { value: 'Visuel promo' } });
    fireEvent.change(screen.getByLabelText(/Choisir une image|Remplacer/), {
      target: { files: [new File(['x'], 'a.png', { type: 'image/png' })] },
    });
    await waitFor(() => expect(screen.getByText('Remplacer l’image')).toBeInTheDocument());
    const form = screen.getByRole('button', { name: 'Enregistrer' }).closest('form')!;
    await act(async () => fireEvent.submit(form));
    await waitFor(() => expect(notify.addSuccess).toHaveBeenCalledWith('Annonce créée'));
  });
});
