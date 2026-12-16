/**
 * Modale d'inscription à la feuille de route : validation, succès et fermeture.
 */
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { RoadmapSubscribeModal } from '@/components/features/home/RoadmapSubscribeModal';

function reponse(body: unknown, ok = true) {
  return Promise.resolve({
    ok,
    status: ok ? 200 : 400,
    json: async () => body,
  });
}

describe('RoadmapSubscribeModal', () => {
  beforeEach(() => {
    vi.mocked(fetch).mockReset();
    document.body.style.overflow = '';
  });

  it('ne rend rien tant que la modale est fermée', () => {
    const { container } = render(<RoadmapSubscribeModal isOpen={false} onClose={vi.fn()} />);
    expect(container).toBeEmptyDOMElement();
    expect(document.body.style.overflow).toBe('');
  });

  it('refuse un courriel vide ou invalide', () => {
    render(<RoadmapSubscribeModal isOpen onClose={vi.fn()} />);
    expect(document.body.style.overflow).toBe('hidden');
    expect(screen.getByRole('button', { name: "S'inscrire" })).toBeDisabled();

    const formulaire = screen.getByLabelText('Adresse email').closest('form')!;
    fireEvent.submit(formulaire);
    expect(screen.getByText('Veuillez entrer votre adresse email')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Adresse email'), { target: { value: '   ' } });
    fireEvent.submit(formulaire);
    expect(screen.getByText('Veuillez entrer votre adresse email')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Adresse email'), { target: { value: 'pas-un-email' } });
    fireEvent.submit(formulaire);
    expect(screen.getByText('Veuillez entrer une adresse email valide')).toBeInTheDocument();
  });

  it('inscrit une adresse valide puis se ferme', async () => {
    const onClose = vi.fn();
    vi.mocked(fetch).mockImplementation(() => reponse({ ok: true }) as Promise<Response>);
    render(<RoadmapSubscribeModal isOpen onClose={onClose} />);

    fireEvent.change(screen.getByLabelText('Adresse email'), { target: { value: ' Awa@Example.com ' } });
    fireEvent.click(screen.getByRole('button', { name: "S'inscrire" }));

    expect(await screen.findByText('Inscription réussie !')).toBeInTheDocument();
    expect(fetch).toHaveBeenCalledWith(
      '/api/roadmap/subscribe',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ email: 'awa@example.com' }),
      }),
    );
    await waitFor(() => expect(onClose).toHaveBeenCalled(), { timeout: 4000 });
  });

  it('affiche les erreurs réseau, API et non Error', async () => {
    const onClose = vi.fn();
    const { rerender } = render(<RoadmapSubscribeModal isOpen onClose={onClose} />);
    const saisir = () => {
      fireEvent.change(screen.getByLabelText('Adresse email'), { target: { value: 'awa@example.com' } });
      fireEvent.click(screen.getByRole('button', { name: "S'inscrire" }));
    };

    vi.mocked(fetch).mockImplementation(() => reponse({ error: 'Déjà inscrit' }, false) as Promise<Response>);
    saisir();
    expect(await screen.findByText('Déjà inscrit')).toBeInTheDocument();

    rerender(<RoadmapSubscribeModal isOpen={false} onClose={onClose} />);
    rerender(<RoadmapSubscribeModal isOpen onClose={onClose} />);
    vi.mocked(fetch).mockImplementation(() => reponse({ message: 'Quota atteint' }, false) as Promise<Response>);
    saisir();
    expect(await screen.findByText('Quota atteint')).toBeInTheDocument();

    rerender(<RoadmapSubscribeModal isOpen={false} onClose={onClose} />);
    rerender(<RoadmapSubscribeModal isOpen onClose={onClose} />);
    vi.mocked(fetch).mockImplementation(() => reponse({}, false) as Promise<Response>);
    saisir();
    expect(await screen.findByText('Une erreur est survenue')).toBeInTheDocument();

    rerender(<RoadmapSubscribeModal isOpen={false} onClose={onClose} />);
    rerender(<RoadmapSubscribeModal isOpen onClose={onClose} />);
    vi.mocked(fetch).mockRejectedValue('panne');
    saisir();
    expect(await screen.findByText("Une erreur est survenue lors de l'inscription")).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
  });

  it('ignore Échap et le fond pendant l envoi, puis ferme au clic', async () => {
    const onClose = vi.fn();
    let resoudre: (valeur: unknown) => void = () => undefined;
    vi.mocked(fetch).mockImplementation(
      () =>
        new Promise(resolve => {
          resoudre = resolve as (valeur: unknown) => void;
        }),
    );
    render(<RoadmapSubscribeModal isOpen onClose={onClose} />);

    fireEvent.change(screen.getByLabelText('Adresse email'), { target: { value: 'awa@example.com' } });
    fireEvent.click(screen.getByRole('button', { name: "S'inscrire" }));
    expect(await screen.findByText('Inscription en cours...')).toBeInTheDocument();

    fireEvent.keyDown(document, { key: 'Escape' });
    fireEvent.click(screen.getByRole('dialog').parentElement!);
    expect(onClose).not.toHaveBeenCalled();

    resoudre({ ok: true, json: async () => ({}) });
    expect(await screen.findByText('Inscription réussie !')).toBeInTheDocument();

    const { unmount } = render(<RoadmapSubscribeModal isOpen onClose={onClose} />);
    fireEvent.click(screen.getAllByRole('button', { name: 'Fermer' })[0]!);
    expect(onClose).toHaveBeenCalled();
    fireEvent.click(screen.getAllByRole('dialog')[0]!);
    unmount();
  });
});
