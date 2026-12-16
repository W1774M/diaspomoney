/**
 * Annuaire d'établissement : chargement, ajout et retrait.
 */
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { InstitutionDirectory } from '@/components/institution/InstitutionDirectory';

const section = {
  slug: 'doctors',
  title: 'Mes médecins',
  description: 'Les médecins rattachés.',
  empty: 'Aucun médecin',
  hint: 'Ajoutez un nom',
};

function json(body: unknown, ok = true) {
  return Promise.resolve({
    ok,
    json: async () => body,
  } as Response);
}

describe('InstitutionDirectory', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn());
  });

  it('charge la liste, ajoute une entrée avec précision et la retire', async () => {
    vi.mocked(fetch)
      .mockResolvedValueOnce(json({ entries: [{ id: '1', name: 'Awa', note: 'Cardio' }] }) as never)
      .mockResolvedValueOnce(json({ ok: true }) as never)
      .mockResolvedValueOnce(json({ entries: [{ id: '2', name: 'Moussa' }] }) as never)
      .mockResolvedValueOnce(json({}, false) as never)
      .mockResolvedValueOnce(json({}) as never)
      .mockResolvedValueOnce(json({ entries: [] }) as never);

    render(<InstitutionDirectory section={section} />);
    expect(await screen.findByText('Awa')).toBeInTheDocument();
    expect(screen.getByText('Cardio')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Nom'), { target: { value: 'Fatou' } });
    fireEvent.change(screen.getByLabelText('Précision, facultatif'), { target: { value: '  ' } });
    fireEvent.submit(screen.getByRole('button', { name: 'Ajouter' }).closest('form')!);
    expect(await screen.findByText('Moussa')).toBeInTheDocument();
    expect(screen.queryByText('Cardio')).not.toBeInTheDocument();

    const post = vi.mocked(fetch).mock.calls.find((call) => (call[1] as RequestInit | undefined)?.method === 'POST');
    const sent = JSON.parse(String((post?.[1] as RequestInit).body)) as { note?: string };
    expect(sent.note).toBeUndefined();

    fireEvent.click(screen.getByRole('button', { name: 'Retirer' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Impossible de retirer cette entrée.');

    fireEvent.click(screen.getByRole('button', { name: 'Retirer' }));
    expect(await screen.findByText('Aucun médecin')).toBeInTheDocument();
  });

  it('affiche les erreurs de chargement et d’enregistrement', async () => {
    vi.mocked(fetch).mockResolvedValueOnce(json({ error: 'Refus' }, false) as never);
    render(<InstitutionDirectory section={section} />);
    expect(await screen.findByRole('alert')).toHaveTextContent('Refus');

    vi.mocked(fetch).mockResolvedValueOnce(json({}, false) as never);
    fireEvent.change(screen.getByLabelText('Nom'), { target: { value: 'Awa' } });
    fireEvent.change(screen.getByLabelText('Précision, facultatif'), { target: { value: 'Note' } });
    fireEvent.submit(screen.getByRole('button', { name: 'Ajouter' }).closest('form')!);
    expect(await screen.findByText("Impossible d'enregistrer.")).toBeInTheDocument();

    vi.mocked(fetch).mockRejectedValueOnce(new Error('reseau'));
    fireEvent.submit(screen.getByRole('button', { name: 'Ajouter' }).closest('form')!);
    await waitFor(() => expect(screen.getByRole('button', { name: 'Ajouter' })).toBeEnabled());
    expect(screen.getByRole('alert')).toHaveTextContent("Impossible d'enregistrer.");
  });

  it('retombe sur une liste vide si la charge utile ou le réseau échoue', async () => {
    vi.mocked(fetch).mockResolvedValueOnce({
      ok: true,
      json: async () => {
        throw new Error('json');
      },
    } as never);
    const { unmount } = render(<InstitutionDirectory section={section} />);
    expect(await screen.findByText('Aucun médecin')).toBeInTheDocument();
    unmount();

    vi.mocked(fetch).mockRejectedValueOnce(new Error('reseau'));
    render(<InstitutionDirectory section={section} />);
    expect(await screen.findByRole('alert')).toHaveTextContent('Impossible de charger la liste.');
  });
});
