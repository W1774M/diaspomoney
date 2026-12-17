/**
 * Bandeau d'accueil : liste vide, déplacement, formulaire et erreurs.
 */
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { HomeBannerMessage } from '@/lib/home-content';

const notify = vi.hoisted(() => ({
  addSuccess: vi.fn(),
  addError: vi.fn(),
  addWarning: vi.fn(),
  addInfo: vi.fn(),
}));

vi.mock('@/components/ui/Notification', () => ({ useNotificationManager: () => notify }));

import { BannerMessagesPanel } from '@/app/dashboard/home-content/_components/BannerMessagesPanel';

const message = (extra: Partial<HomeBannerMessage> = {}): HomeBannerMessage => ({
  id: 'm1',
  icon: '🎉',
  textBefore: 'Offre',
  linkType: 'none',
  linkLabel: '',
  linkHref: '',
  textAfter: '',
  isActive: false,
  order: 1,
  startsAt: null,
  endsAt: null,
  ...extra,
});

let rows: HomeBannerMessage[];
let failLoad = false;
let failNext = false;

const json = (data: unknown, ok = true) => ({ ok, json: async () => data }) as Response;

beforeEach(() => {
  vi.clearAllMocks();
  rows = [message(), message({ id: 'm2', textBefore: 'Suite', order: 2, isActive: true })];
  failLoad = false;
  failNext = false;
  vi.mocked(global.fetch).mockImplementation(async (_input, init) => {
    const method = init?.method ?? 'GET';
    if (failLoad && method === 'GET') return json({ error: 'indisponible' }, false);
    if (method === 'GET') return json({ messages: rows });
    if (failNext) return json({ message: 'écriture refusée' }, false);
    return json({ success: true });
  });
});

describe('BannerMessagesPanel — branches restantes', () => {
  it('signale un chargement impossible et une liste vide', async () => {
    failLoad = true;
    const view = render(<BannerMessagesPanel />);
    await waitFor(() =>
      expect(notify.addError).toHaveBeenCalledWith(expect.stringContaining('Chargement impossible')),
    );
    view.unmount();

    failLoad = false;
    rows = [];
    render(<BannerMessagesPanel />);
    expect(await screen.findByText('Aucun message.')).toBeInTheDocument();
  });

  it('affiche « sans lien », descend un message, et active un message inactif', async () => {
    render(<BannerMessagesPanel />);
    expect((await screen.findAllByText('Sans lien')).length).toBeGreaterThan(0);

    fireEvent.click(screen.getAllByRole('button', { name: 'Monter' })[0]!);
    expect(notify.addSuccess).not.toHaveBeenCalled();

    await act(async () => fireEvent.click(screen.getAllByRole('button', { name: 'Descendre' })[0]!));
    expect(notify.addSuccess).toHaveBeenCalledWith('Ordre mis à jour');

    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Activer' })));
    expect(notify.addSuccess).toHaveBeenCalledWith('Message activé');
  });

  it('édite l’emoji et la période, puis ferme et annule la suppression', async () => {
    render(<BannerMessagesPanel />);
    await screen.findAllByText('Sans lien');

    fireEvent.click(screen.getByRole('button', { name: 'Nouveau message' }));
    fireEvent.change(screen.getByLabelText('Emoji'), { target: { value: '🔥' } });
    fireEvent.click(screen.getByLabelText('Actif'));
    fireEvent.change(screen.getByLabelText('Début'), { target: { value: '2026-06-01T09:00' } });
    fireEvent.click(screen.getByRole('button', { name: 'Fermer' }));
    expect(screen.queryByRole('heading', { name: 'Nouveau message' })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Nouveau message' }));
    fireEvent.click(screen.getByRole('button', { name: 'Annuler' }));

    fireEvent.click(screen.getAllByRole('button', { name: 'Supprimer' })[0]!);
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Annuler' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});
