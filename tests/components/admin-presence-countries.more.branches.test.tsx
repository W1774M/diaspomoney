/**
 * Pays de présence : prépositions, erreurs d'API et actions encore ouvertes.
 */
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { PresenceCountry } from '@/lib/presence-countries';

const notify = vi.hoisted(() => ({
  addSuccess: vi.fn(),
  addError: vi.fn(),
  addWarning: vi.fn(),
  addInfo: vi.fn(),
}));

vi.mock('@/components/ui/Notification', () => ({ useNotificationManager: () => notify }));
vi.mock('@/components/auth', () => ({
  AuthorizedRoute: ({ children }: { children: ReactNode }) => <>{children}</>,
}));

import PresenceCountriesPage from '@/app/dashboard/presence-countries/page';

let countries: PresenceCountry[];
let mode: 'ok' | 'throw-json' | 'error-message' | 'message' | 'empty-error' = 'ok';

function jsonResponse(data: unknown, ok = true) {
  return {
    ok,
    json: async () => {
      if (mode === 'throw-json') throw new Error('illisible');
      return data;
    },
  } as Response;
}

beforeEach(() => {
  vi.clearAllMocks();
  mode = 'ok';
  countries = [
    { id: 'a', iso: 'CM', name: 'Cameroun', preposition: 'au', status: 'present', order: 1 },
    { id: 'b', iso: 'CI', name: 'Côte d’Ivoire', preposition: 'en', status: 'coming_soon', order: 2 },
  ];
  vi.mocked(global.fetch).mockImplementation(async (_input, init) => {
    const method = init?.method ?? 'GET';
    if (method === 'GET') {
      if (mode === 'throw-json') return jsonResponse({}, false);
      return jsonResponse({ countries });
    }
    if (mode === 'error-message') return jsonResponse({ error: { message: 'détail api' } }, false);
    if (mode === 'message') return jsonResponse({ message: 'via message' }, false);
    if (mode === 'empty-error') return jsonResponse({}, false);
    if (mode === 'throw-json') return jsonResponse({}, false);
    return jsonResponse({ success: true });
  });
});

async function renderPage() {
  render(<PresenceCountriesPage />);
  await screen.findByText('Présent au Cameroun', undefined, { timeout: 5000 });
}

describe('Pays de présence — branches restantes', () => {
  it('propose aux, en, ou au selon le nom du pays', async () => {
    await renderPage();
    fireEvent.change(screen.getByLabelText('Pays'), { target: { value: 'US' } });
    expect(screen.getByLabelText('Préposition')).toHaveValue('aux');

    fireEvent.change(screen.getByLabelText('Pays'), { target: { value: 'FR' } });
    expect(screen.getByLabelText('Préposition')).toHaveValue('en');

    fireEvent.change(screen.getByLabelText('Pays'), { target: { value: 'MX' } });
    expect(screen.getByLabelText('Préposition')).toHaveValue('au');
    expect(screen.getByLabelText('Nom affiché')).toHaveValue('Mexique');

    fireEvent.change(screen.getByLabelText('Nom affiché'), { target: { value: 'Mexique modifié' } });
    expect(screen.getByLabelText('Nom affiché')).toHaveValue('Mexique modifié');

    fireEvent.change(screen.getByLabelText('Pays'), { target: { value: '' } });
    expect(screen.getByLabelText('Nom affiché')).toHaveValue('');
  });

  it('remonte un pays, annule l’édition, et ignore un nom vide', async () => {
    await renderPage();
    fireEvent.click(screen.getByRole('button', { name: 'Monter Cameroun' }));

    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Monter Côte d’Ivoire' })));
    expect(notify.addSuccess).toHaveBeenCalledWith('Ordre mis à jour');

    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Repasser en bientôt' })));
    expect(notify.addSuccess).toHaveBeenCalledWith(expect.stringMatching(/bientôt/));

    fireEvent.click(screen.getByRole('button', { name: 'Modifier Cameroun' }));
    fireEvent.change(screen.getByLabelText('Préposition pour Cameroun'), { target: { value: 'en' } });
    fireEvent.change(screen.getByRole('textbox', { name: 'Nom affiché pour Cameroun' }), {
      target: { value: '   ' },
    });
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' })));
    expect(notify.addSuccess).not.toHaveBeenCalledWith('Pays modifié');

    fireEvent.click(screen.getByRole('button', { name: 'Annuler la modification' }));
    expect(screen.queryByLabelText('Préposition pour Cameroun')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Retirer Cameroun' }));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Annuler' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('détaille les erreurs de chargement et d’enregistrement', async () => {
    mode = 'throw-json';
    const failed = render(<PresenceCountriesPage />);
    await waitFor(() => expect(notify.addError).toHaveBeenCalledWith('Chargement impossible : Erreur inattendue'), {
      timeout: 5000,
    });
    failed.unmount();

    mode = 'ok';
    const view = render(<PresenceCountriesPage />);
    await screen.findByText('Présent au Cameroun', undefined, { timeout: 5000 });
    fireEvent.change(screen.getByLabelText('Pays'), { target: { value: 'SN' } });
    fireEvent.change(screen.getByLabelText('Nom affiché'), { target: { value: '   ' } });
    fireEvent.submit(screen.getByRole('button', { name: 'Ajouter' }).closest('form')!);
    expect(notify.addSuccess).not.toHaveBeenCalled();

    const form = screen.getByRole('button', { name: 'Ajouter' }).closest('form')!;
    const submitCountry = async (errorMode: typeof mode) => {
      mode = errorMode;
      fireEvent.change(screen.getByLabelText('Pays'), { target: { value: 'SN' } });
      fireEvent.change(screen.getByLabelText('Nom affiché'), { target: { value: 'Sénégal' } });
      await act(async () => fireEvent.submit(form));
    };

    await submitCountry('error-message');
    expect(notify.addError).toHaveBeenCalledWith('détail api');

    await submitCountry('message');
    expect(notify.addError).toHaveBeenCalledWith('via message');

    await submitCountry('empty-error');
    expect(notify.addError).toHaveBeenCalledWith('Erreur inattendue');
    view.unmount();
  });
});
