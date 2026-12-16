/**
 * Modale « devenir prestataire » de la feuille de route.
 */
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const nav = vi.hoisted(() => ({
  router: { push: vi.fn(), replace: vi.fn(), back: vi.fn(), prefetch: vi.fn() },
  search: new URLSearchParams(),
  params: {} as Record<string, string>,
}));

vi.mock('next/navigation', () => ({
  useRouter: () => nav.router,
  usePathname: () => '/',
  useSearchParams: () => nav.search,
  useParams: () => nav.params,
}));
vi.mock('react-international-phone', () => ({
  PhoneInput: ({
    value,
    onChange,
  }: {
    value?: string;
    onChange?: (value: string) => void;
  }) => (
    <input
      id="become-provider-phone"
      aria-label="Téléphone"
      value={value || ''}
      onChange={(event) => onChange?.(event.target.value)}
    />
  ),
}));

import { RoadmapBecomeProviderModal } from '@/components/features/home/RoadmapBecomeProviderModal';

const fetchMock = vi.mocked(global.fetch);

function fillValid() {
  fireEvent.change(screen.getByLabelText('Nom'), { target: { value: 'Awa Diop' } });
  fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'Awa@Example.com' } });
  fireEvent.change(screen.getByLabelText('Téléphone'), { target: { value: '+33601020304' } });
}

describe('Modale devenir prestataire', () => {
  const onClose = vi.fn();

  beforeEach(() => {
    onClose.mockReset();
    nav.router.push.mockReset();
    fetchMock.mockReset();
    document.body.style.overflow = '';
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('reste fermée et réinitialise le formulaire à l’ouverture', () => {
    const { rerender } = render(<RoadmapBecomeProviderModal isOpen={false} onClose={onClose} />);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    rerender(<RoadmapBecomeProviderModal isOpen onClose={onClose} />);
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(document.body.style.overflow).toBe('hidden');
    fillValid();
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'mauvais' } });
    fireEvent.submit(screen.getByRole('button', { name: 'Envoyer et continuer' }).closest('form')!);
    expect(screen.getByText('Veuillez entrer une adresse email valide')).toBeInTheDocument();

    rerender(<RoadmapBecomeProviderModal isOpen={false} onClose={onClose} />);
    expect(document.body.style.overflow).toBe('');
    rerender(<RoadmapBecomeProviderModal isOpen onClose={onClose} />);
    expect(screen.getByLabelText('Nom')).toHaveValue('');
    expect(screen.queryByText('Veuillez entrer une adresse email valide')).not.toBeInTheDocument();
  });

  it('valide les champs et se ferme sans envoi en cours', () => {
    render(<RoadmapBecomeProviderModal isOpen onClose={onClose} />);
    const form = screen.getByRole('button', { name: 'Envoyer et continuer' }).closest('form')!;

    fireEvent.submit(form);
    expect(screen.getByText('Veuillez entrer votre nom')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Nom'), { target: { value: '   ' } });
    fireEvent.submit(form);
    expect(screen.getByText('Veuillez entrer votre nom')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Nom'), { target: { value: 'Awa' } });
    fireEvent.submit(form);
    expect(screen.getByText('Veuillez entrer votre adresse email')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'awa@example.com' } });
    fireEvent.submit(form);
    expect(screen.getByText('Veuillez entrer votre numéro de téléphone')).toBeInTheDocument();

    fireEvent.keyDown(document, { key: 'Escape' });
    fireEvent.click(screen.getByRole('dialog').parentElement!);
    fireEvent.click(screen.getByRole('button', { name: 'Fermer' }));
    expect(onClose).toHaveBeenCalledTimes(3);
    fireEvent.click(screen.getByRole('dialog'));
    expect(onClose).toHaveBeenCalledTimes(3);
  });

  it('envoie la demande, affiche les erreurs et redirige après succès', async () => {
    fetchMock.mockResolvedValue({ ok: true, json: async () => ({ ok: true }) } as Response);
    render(<RoadmapBecomeProviderModal isOpen onClose={onClose} />);
    fillValid();
    fireEvent.click(screen.getByRole('button', { name: 'Envoyer et continuer' }));
    expect(await screen.findByText('Demande enregistrée !')).toBeInTheDocument();
    const body = JSON.parse(String(fetchMock.mock.calls[0]?.[1] && (fetchMock.mock.calls[0][1] as RequestInit).body));
    expect(body).toEqual({ name: 'Awa Diop', email: 'awa@example.com', phone: '+33601020304' });
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 1600));
    });
    expect(onClose).toHaveBeenCalled();
    expect(nav.router.push).toHaveBeenCalledWith('/dashboard/providers/apply');
  });

  it('reste ouvert pendant l’envoi et affiche l’erreur renvoyée', async () => {
    let resolveFetch: (value: Response) => void = () => {};
    fetchMock.mockImplementation(
      () => new Promise((resolve) => {
        resolveFetch = resolve as (value: Response) => void;
      }),
    );
    render(<RoadmapBecomeProviderModal isOpen onClose={onClose} />);
    fillValid();
    fireEvent.click(screen.getByRole('button', { name: 'Envoyer et continuer' }));
    expect(await screen.findByText('Envoi en cours...')).toBeInTheDocument();
    fireEvent.keyDown(document, { key: 'Escape' });
    fireEvent.click(screen.getByRole('dialog').parentElement!);
    expect(screen.getByRole('button', { name: 'Fermer' })).toBeDisabled();
    expect(onClose).not.toHaveBeenCalled();

    await act(async () => {
      resolveFetch({
        ok: false,
        json: async () => ({ error: 'Déjà inscrit' }),
      } as Response);
    });
    expect(await screen.findByText('Déjà inscrit')).toBeInTheDocument();

    fetchMock.mockResolvedValueOnce({
      ok: false,
      json: async () => ({ message: 'Message serveur' }),
    } as Response);
    fireEvent.click(screen.getByRole('button', { name: 'Envoyer et continuer' }));
    expect(await screen.findByText('Message serveur')).toBeInTheDocument();

    fetchMock.mockResolvedValueOnce({
      ok: false,
      json: async () => ({}),
    } as Response);
    fireEvent.click(screen.getByRole('button', { name: 'Envoyer et continuer' }));
    expect(await screen.findByText('Une erreur est survenue')).toBeInTheDocument();

    fetchMock.mockRejectedValueOnce(new Error('coupure'));
    fireEvent.click(screen.getByRole('button', { name: 'Envoyer et continuer' }));
    expect(await screen.findByText('coupure')).toBeInTheDocument();

    fetchMock.mockRejectedValueOnce('panne');
    fireEvent.click(screen.getByRole('button', { name: 'Envoyer et continuer' }));
    expect(await screen.findByText("Une erreur est survenue lors de l'envoi")).toBeInTheDocument();
  });
});
