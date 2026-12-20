/**
 * Vérification d'e-mail : token valide, expiré, invalide, renvoi.
 */
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { params, notify } = vi.hoisted(() => ({
  params: { token: null as string | null },
  notify: vi.fn(),
}));

vi.mock('next/navigation', () => ({
  useSearchParams: () => ({ get: (key: string) => (key === 'token' ? params.token : null) }),
}));
vi.mock('@/store/notifications', () => ({
  useNotificationStore: () => ({ addNotification: notify }),
}));

import VerifyEmailPage from '@/app/verify-email/page';

describe('VerifyEmailPage', () => {
  beforeEach(() => {
    params.token = null;
    notify.mockReset();
    vi.stubGlobal('fetch', vi.fn());
  });

  it('refuse un lien absent', async () => {
    render(<VerifyEmailPage />);
    expect((await screen.findAllByText(/invalide ou déjà utilisé/i)).length).toBeGreaterThan(0);
  });

  it('confirme un compte vérifié', async () => {
    params.token = 'ok';
    vi.mocked(fetch).mockResolvedValue({
      ok: true,
      json: async () => ({ email: 'awa@example.com' }),
    } as Response);
    render(<VerifyEmailPage />);
    expect(await screen.findByText(/awa@example.com/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Accéder à mon compte/ })).toHaveAttribute('href', '/dashboard');
  });

  it('propose un nouveau lien quand le token a expiré, puis envoie l’e-mail', async () => {
    params.token = 'old';
    vi.mocked(fetch).mockResolvedValueOnce({
      ok: false,
      json: async () => ({ reason: 'expired' }),
    } as Response);
    render(<VerifyEmailPage />);
    expect((await screen.findAllByText(/a expiré/)).length).toBeGreaterThan(0);

    fireEvent.submit(screen.getByRole('button', { name: /Renvoyer l'email/ }).closest('form')!);
    expect(notify).toHaveBeenCalledWith(expect.objectContaining({ type: 'error' }));

    fireEvent.change(screen.getByLabelText(/adresse email/i), {
      target: { value: 'awa@example.com' },
    });
    vi.mocked(fetch).mockResolvedValueOnce({ ok: true, json: async () => ({}) } as Response);
    fireEvent.submit(screen.getByRole('button', { name: /Renvoyer l'email/ }).closest('form')!);
    await waitFor(() => expect(notify).toHaveBeenCalledWith(expect.objectContaining({ type: 'success' })));
  });

  it('signale un échec d’envoi et un token illisible', async () => {
    params.token = 'bad';
    vi.mocked(fetch)
      .mockResolvedValueOnce({
        ok: false,
        json: async () => {
          throw new Error('json');
        },
      } as unknown as Response)
      .mockResolvedValueOnce({
        ok: false,
        json: async () => ({ message: 'Boîte pleine' }),
      } as Response);
    render(<VerifyEmailPage />);
    expect((await screen.findAllByText(/invalide ou déjà utilisé/i)).length).toBeGreaterThan(0);

    fireEvent.change(screen.getByLabelText(/adresse email/i), {
      target: { value: 'awa@example.com' },
    });
    fireEvent.submit(screen.getByRole('button', { name: /Renvoyer l'email/ }).closest('form')!);
    await waitFor(() =>
      expect(notify).toHaveBeenCalledWith(expect.objectContaining({ message: 'Boîte pleine' })),
    );
  });
});
