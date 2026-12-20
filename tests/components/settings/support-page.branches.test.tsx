/**
 * Contact support : loading, redirect, priorités, double submit, erreur brute.
 */
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const auth = vi.hoisted(() => ({
  isAuthenticated: true,
  isLoading: false,
}));
const router = vi.hoisted(() => ({ push: vi.fn() }));

vi.mock('@/hooks', () => ({
  useAuth: () => auth,
}));
vi.mock('next/navigation', () => ({
  useRouter: () => router,
}));

import DashboardSupportPage from '@/app/dashboard/settings/support/page';

describe('Support settings page — branches', () => {
  beforeEach(() => {
    auth.isAuthenticated = true;
    auth.isLoading = false;
    router.push.mockReset();
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({ ok: true, json: async () => ({ success: true }) }),
    );
    vi.useFakeTimers({ shouldAdvanceTime: true });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('affiche le spinner puis redirige si non authentifié', () => {
    auth.isLoading = true;
    const { rerender, container } = render(<DashboardSupportPage />);
    expect(container.querySelector('.animate-spin')).toBeTruthy();

    auth.isLoading = false;
    auth.isAuthenticated = false;
    rerender(<DashboardSupportPage />);
    expect(router.push).toHaveBeenCalledWith('/login');
    expect(container).toBeEmptyDOMElement();
  });

  it('adapte le délai selon la priorité et réinitialise le succès', async () => {
    render(<DashboardSupportPage />);
    const responseHint = () =>
      screen.getByText((_, node) =>
        Boolean(node?.tagName === 'SPAN' && node.textContent?.startsWith('Temps de réponse moyen :')),
      );
    expect(responseHint().textContent).toMatch(/24-48 heures/);
    fireEvent.change(screen.getByLabelText('Sélectionner la priorité'), {
      target: { value: 'high' },
    });
    expect(responseHint().textContent).toMatch(/4-8 heures/);
    fireEvent.change(screen.getByLabelText('Sélectionner la priorité'), {
      target: { value: 'urgent' },
    });
    expect(responseHint().textContent).toMatch(/2-4 heures/);

    fireEvent.change(document.getElementById('support-subject')!, {
      target: { name: 'subject', value: 'Aide' },
    });
    fireEvent.change(document.getElementById('support-category')!, {
      target: { name: 'category', value: 'billing' },
    });
    fireEvent.change(document.getElementById('support-message')!, {
      target: { name: 'message', value: 'Besoin d’aide' },
    });
    fireEvent.submit(document.getElementById('support-message')!.closest('form')!);
    expect(await screen.findByText(/envoyé au support/)).toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(5000);
    });
    expect(screen.queryByText(/envoyé au support/)).not.toBeInTheDocument();
  });

  it('ignore un second submit pendant l’envoi et gère une erreur non-Error', async () => {
    const fetchMock = vi.mocked(fetch);
    let resolveFetch: (value: Response) => void = () => undefined;
    fetchMock.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveFetch = resolve as (value: Response) => void;
        }),
    );
    render(<DashboardSupportPage />);
    fireEvent.change(document.getElementById('support-subject')!, {
      target: { name: 'subject', value: 'A' },
    });
    fireEvent.change(document.getElementById('support-message')!, {
      target: { name: 'message', value: 'B' },
    });
    const form = document.getElementById('support-message')!.closest('form')!;
    fireEvent.submit(form);
    fireEvent.submit(form);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    resolveFetch({ ok: true, json: async () => ({}) } as Response);
    await waitFor(() => expect(screen.getByText(/envoyé au support/)).toBeInTheDocument());

    fetchMock.mockRejectedValueOnce('panne');
    fireEvent.change(document.getElementById('support-subject')!, {
      target: { name: 'subject', value: 'C' },
    });
    fireEvent.change(document.getElementById('support-message')!, {
      target: { name: 'message', value: 'D' },
    });
    fireEvent.submit(form);
    expect(
      await screen.findByText("Votre message n'a pas pu être envoyé. Réessayez."),
    ).toBeInTheDocument();
  });

  it('affiche le message par défaut quand la réponse d’erreur est vide ou illisible', async () => {
    vi.mocked(fetch).mockResolvedValueOnce({
      ok: false,
      json: async () => {
        throw new Error('parse');
      },
    } as unknown as Response);
    render(<DashboardSupportPage />);
    fireEvent.change(document.getElementById('support-subject')!, {
      target: { name: 'subject', value: 'Sujet' },
    });
    fireEvent.change(document.getElementById('support-message')!, {
      target: { name: 'message', value: 'Détail' },
    });
    fireEvent.submit(document.getElementById('support-message')!.closest('form')!);
    expect(
      await screen.findByRole('alert'),
    ).toHaveTextContent("Votre message n'a pas pu être envoyé. Réessayez.");
  });
});
