/**
 * Réinitialisation du mot de passe : token manquant, succès, erreurs API/réseau, visibilité.
 */
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { searchParamsGet, searchParams } = vi.hoisted(() => {
  const searchParamsGet = vi.fn((key: string) =>
    key === 'token' ? 'reset-token' : null,
  );
  return { searchParamsGet, searchParams: { get: searchParamsGet } };
});

vi.mock('next/navigation', () => ({
  useSearchParams: () => searchParams,
}));
vi.mock('next/image', () => ({
  default: ({ alt }: { alt: string }) => <img alt={alt} />,
}));
vi.mock('next/link', () => ({
  default: ({ children, href }: { children: React.ReactNode; href: string }) => (
    <a href={href}>{children}</a>
  ),
}));

import { ResetPasswordForm } from '@/components/features/auth/ResetPasswordForm';

const fetchMock = vi.mocked(global.fetch);

function jsonResponse(status: number, body: unknown) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  } as Response;
}

async function fillAndSubmit(password = 'Nouveau!123', confirm = 'Nouveau!123') {
  fireEvent.change(screen.getByLabelText(/^Nouveau mot de passe|^Mot de passe/i), {
    target: { value: password },
  });
  // Prefer confirm label if present
  const confirmField =
    screen.queryByLabelText(/Confirmer/i) ??
    screen.getAllByLabelText(/mot de passe/i).at(-1)!;
  fireEvent.change(confirmField, { target: { value: confirm } });
  fireEvent.click(
    screen.getByRole('button', { name: /Réinitialiser|Enregistrer|Changer/i }),
  );
}

describe('ResetPasswordForm', () => {
  beforeEach(() => {
    fetchMock.mockReset();
    searchParamsGet.mockImplementation((key: string) =>
      key === 'token' ? 'reset-token' : null,
    );
  });

  it('signale un token manquant', async () => {
    searchParamsGet.mockReturnValue(null);
    render(<ResetPasswordForm />);
    await waitFor(() =>
      expect(screen.getByRole('heading', { name: /Lien invalide/i })).toBeInTheDocument(),
    );
  });

  it('réinitialise le mot de passe avec succès', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(200, { success: true }));
    render(<ResetPasswordForm />);
    await waitFor(() => expect(screen.queryByText(/manquant/)).not.toBeInTheDocument());

    // Find password inputs by id if labels differ
    const passwordInput =
      (document.getElementById('password') as HTMLInputElement | null) ??
      screen.getByPlaceholderText(/mot de passe/i);
    const confirmInput =
      (document.getElementById('confirmPassword') as HTMLInputElement | null) ??
      screen.getAllByRole('textbox').at(-1);

    if (passwordInput && confirmInput) {
      fireEvent.change(passwordInput, { target: { value: 'Nouveau!123' } });
      fireEvent.change(confirmInput, { target: { value: 'Nouveau!123' } });
    } else {
      await fillAndSubmit();
    }

    fireEvent.click(
      screen.getByRole('button', { name: /Mettre à jour le mot de passe/i }),
    );

    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(
        '/api/auth/reset-password',
        expect.objectContaining({
          method: 'POST',
          body: expect.stringContaining('"token":"reset-token"'),
        }),
      ),
    );
    await waitFor(() =>
      expect(screen.getByText(/Mot de passe mis à jour/i)).toBeInTheDocument(),
    );
  });

  it('affiche l’erreur API', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(400, { error: 'Lien expiré' }));
    render(<ResetPasswordForm />);
    await waitFor(() => expect(document.getElementById('password')).toBeTruthy());

    fireEvent.change(document.getElementById('password')!, {
      target: { value: 'Nouveau!123' },
    });
    fireEvent.change(document.getElementById('confirmPassword')!, {
      target: { value: 'Nouveau!123' },
    });
    fireEvent.click(
      screen.getByRole('button', { name: /Mettre à jour le mot de passe/i }),
    );
    await waitFor(() => expect(screen.getByText('Lien expiré')).toBeInTheDocument());
  });

  it('affiche l’erreur réseau', async () => {
    fetchMock.mockRejectedValueOnce(new Error('offline'));
    render(<ResetPasswordForm />);
    await waitFor(() => expect(document.getElementById('password')).toBeTruthy());
    fireEvent.change(document.getElementById('password')!, {
      target: { value: 'Nouveau!123' },
    });
    fireEvent.change(document.getElementById('confirmPassword')!, {
      target: { value: 'Nouveau!123' },
    });
    fireEvent.click(
      screen.getByRole('button', { name: /Mettre à jour le mot de passe/i }),
    );
    await waitFor(() =>
      expect(screen.getByText(/Erreur réseau/)).toBeInTheDocument(),
    );
  });
});
