/**
 * Avis public sur une prestation : lien, notes et envoi.
 */
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const nav = vi.hoisted(() => {
  const params = { bookingId: 'booking12345678' };
  const query = { token: 'secret-token' as string | null };
  const searchParams = { get: (key: string) => (key === 'token' ? query.token : null) };
  return { params, query, searchParams, nullParams: false, nullSearch: false };
});

vi.mock('next/navigation', () => ({
  useParams: () => (nav.nullParams ? null : nav.params),
  useSearchParams: () => (nav.nullSearch ? null : nav.searchParams),
  usePathname: () => '/feedback/booking12345678',
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn(), back: vi.fn() }),
}));

import FeedbackPage from '../../../app/feedback/[bookingId]/page';

const richBooking = {
  reservationNumber: 'RES-77',
  serviceName: 'Consultation cardio',
  providerName: 'Dr Ndiaye',
};

function response(body: unknown, ok = true) {
  return { ok, json: async () => body } as Response;
}

beforeEach(() => {
  vi.clearAllMocks();
  nav.nullParams = false;
  nav.nullSearch = false;
  nav.params.bookingId = 'booking12345678';
  nav.query.token = 'secret-token';
  vi.mocked(fetch).mockReset();
});

describe("Avis sur une prestation", () => {
  it('affiche le chargement', () => {
    vi.mocked(fetch).mockImplementation(() => new Promise(() => {}));
    const view = render(<FeedbackPage />);
    expect(screen.getByText('Chargement...')).toBeInTheDocument();
    expect(view.container.querySelector('.animate-spin')).toBeTruthy();
  });

  it('refuse un lien sans jeton ou sans réservation', async () => {
    nav.query.token = null;
    const missingToken = render(<FeedbackPage />);
    expect(await screen.findByRole('heading', { name: 'Erreur' })).toBeInTheDocument();
    expect(screen.getByText('Lien invalide ou manquant')).toBeInTheDocument();
    expect(fetch).not.toHaveBeenCalled();
    missingToken.unmount();

    nav.query.token = 'secret-token';
    nav.params.bookingId = '';
    const missingId = render(<FeedbackPage />);
    expect(await screen.findByText('Lien invalide ou manquant')).toBeInTheDocument();
    missingId.unmount();

    nav.params.bookingId = 'booking12345678';
    nav.nullSearch = true;
    const nullSearch = render(<FeedbackPage />);
    expect(await screen.findByText('Lien invalide ou manquant')).toBeInTheDocument();
    nullSearch.unmount();

    nav.nullSearch = false;
    nav.nullParams = true;
    render(<FeedbackPage />);
    expect(await screen.findByText('Lien invalide ou manquant')).toBeInTheDocument();
  });

  it('affiche les erreurs de chargement', async () => {
    vi.mocked(fetch).mockResolvedValueOnce(response({ error: 'Jeton expiré' }, false));
    const expired = render(<FeedbackPage />);
    expect(await screen.findByText('Jeton expiré')).toBeInTheDocument();
    expect(screen.getByText('⚠️')).toBeInTheDocument();
    expired.unmount();

    vi.mocked(fetch).mockResolvedValueOnce(response({}, false));
    const plain = render(<FeedbackPage />);
    expect(await screen.findByText('Erreur lors du chargement des informations')).toBeInTheDocument();
    plain.unmount();

    vi.mocked(fetch).mockResolvedValueOnce({
      ok: false,
      json: async () => {
        throw new Error('illisible');
      },
    } as unknown as Response);
    const broken = render(<FeedbackPage />);
    expect(await screen.findByText('illisible')).toBeInTheDocument();
    broken.unmount();

    vi.mocked(fetch).mockRejectedValueOnce(new Error('réseau'));
    const rejected = render(<FeedbackPage />);
    expect(await screen.findByText('réseau')).toBeInTheDocument();
    rejected.unmount();

    vi.mocked(fetch).mockRejectedValueOnce('panne');
    render(<FeedbackPage />);
    expect(await screen.findByText('Erreur lors du chargement des informations')).toBeInTheDocument();
  });

  it('affiche la prestation, note les deux services et envoie l’avis', async () => {
    vi.mocked(fetch).mockResolvedValueOnce(response({ booking: richBooking }));
    render(<FeedbackPage />);
    expect(await screen.findByText('RES-77')).toBeInTheDocument();
    expect(screen.getByText('Consultation cardio')).toBeInTheDocument();
    expect(screen.getByText('Dr Ndiaye')).toBeInTheDocument();
    expect(screen.getAllByText(/optionnel/).length).toBeGreaterThan(0);
    expect(screen.getByRole('button', { name: /Envoyer mon avis/ })).toBeDisabled();

    fireEvent.submit(document.querySelector('form')!);
    expect(screen.getByText(/Veuillez attribuer au moins une note/)).toBeInTheDocument();
    expect(screen.getByText('RES-77')).toBeInTheDocument();

    const stars = screen.getAllByRole('button');
    fireEvent.click(stars[4]!);
    fireEvent.click(stars[6]!);
    expect(screen.getByText('(5/5)')).toBeInTheDocument();
    expect(screen.getByText('(2/5)')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/Commentaire sur DiaspoMoney/), {
      target: { value: '  super  ' },
    });
    fireEvent.change(screen.getByLabelText(/Commentaire sur le service/), {
      target: { value: '   ' },
    });

    let release: (value: Response) => void = () => {};
    vi.mocked(fetch).mockImplementation((input, init) => {
      if (String(input).includes('submit-feedback') || init?.method === 'POST') {
        return new Promise((resolve) => {
          release = resolve;
        });
      }
      return Promise.resolve(response({ booking: richBooking }));
    });

    fireEvent.click(screen.getByRole('button', { name: /Envoyer mon avis/ }));
    expect(await screen.findByText('Envoi en cours...')).toBeInTheDocument();
    await act(async () => {
      release(response({ ok: true }));
    });
    expect(await screen.findByRole('heading', { name: 'Merci pour votre avis !' })).toBeInTheDocument();

    const post = vi.mocked(fetch).mock.calls.find((call) => String(call[0]).includes('submit-feedback'));
    const body = JSON.parse(String((post?.[1] as RequestInit).body));
    expect(body).toEqual({
      token: 'secret-token',
      diaspomoneyRating: 5,
      diaspomoneyComment: 'super',
      serviceRating: 2,
    });
    expect(String(post?.[0])).toBe(
      '/api/bookings/booking12345678/submit-feedback',
    );
  });

  it('affiche une prestation partielle et une erreur d’envoi', async () => {
    vi.mocked(fetch).mockImplementation(async (input, init) => {
      if (String(input).includes('submit-feedback') || init?.method === 'POST') {
        return response({ error: 'Déjà envoyé' }, false);
      }
      return response({ booking: {} });
    });
    const partial = render(<FeedbackPage />);
    expect(await screen.findByText('RES-12345678')).toBeInTheDocument();
    expect(screen.getByText('Service')).toBeInTheDocument();
    expect(screen.queryByText('Prestataire :')).not.toBeInTheDocument();

    const stars = screen.getAllByRole('button');
    fireEvent.click(stars[5]!);
    fireEvent.change(screen.getByLabelText(/Commentaire sur le service/), {
      target: { value: 'Ponctuel' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Envoyer mon avis/ }));
    expect(await screen.findByText('Déjà envoyé')).toBeInTheDocument();
    const post = vi.mocked(fetch).mock.calls.find((call) => String(call[0]).includes('submit-feedback'));
    expect(JSON.parse(String((post?.[1] as RequestInit).body))).toEqual({
      token: 'secret-token',
      serviceRating: 1,
      serviceComment: 'Ponctuel',
    });
    partial.unmount();

    vi.mocked(fetch).mockImplementation(async (_input, init) => {
      if (init?.method === 'POST') return response({}, false);
      return response({ booking: richBooking });
    });
    const fallback = render(<FeedbackPage />);
    await screen.findByText('RES-77');
    fireEvent.click(screen.getAllByRole('button')[0]!);
    fireEvent.click(screen.getByRole('button', { name: /Envoyer mon avis/ }));
    expect(await screen.findByText('Erreur lors de la soumission du feedback')).toBeInTheDocument();
    fallback.unmount();

    vi.mocked(fetch).mockImplementation(async (_input, init) => {
      if (init?.method === 'POST') throw new Error('coupure');
      return response({ booking: richBooking });
    });
    const rejected = render(<FeedbackPage />);
    await screen.findByText('RES-77');
    fireEvent.click(screen.getAllByRole('button')[0]!);
    fireEvent.click(screen.getByRole('button', { name: /Envoyer mon avis/ }));
    expect(await screen.findByText('coupure')).toBeInTheDocument();
    rejected.unmount();

    vi.mocked(fetch).mockImplementation(async (_input, init) => {
      if (init?.method === 'POST') throw 'panne';
      return response({ booking: richBooking });
    });
    render(<FeedbackPage />);
    await screen.findByText('RES-77');
    fireEvent.click(screen.getAllByRole('button')[0]!);
    fireEvent.click(screen.getByRole('button', { name: /Envoyer mon avis/ }));
    await waitFor(() =>
      expect(screen.getByText('Erreur lors de la soumission du feedback')).toBeInTheDocument(),
    );
  });

  it('affiche le formulaire même si la réservation est vide', async () => {
    vi.mocked(fetch).mockResolvedValue(response({}));
    render(<FeedbackPage />);
    expect(await screen.findByRole('heading', { name: 'Votre avis nous intéresse' })).toBeInTheDocument();
    expect(screen.queryByText('Détails de la prestation')).not.toBeInTheDocument();
    expect(fetch).toHaveBeenCalledWith(
      '/api/bookings/booking12345678/feedback-info?token=secret-token',
    );
  });
});
