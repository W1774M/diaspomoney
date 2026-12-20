/**
 * Réinitialisation : token, validation, visibilité, chargement, succès et erreurs.
 */
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { searchParamsGet, searchParams } = vi.hoisted(() => {
  const searchParamsGet = vi.fn((key: string): string | null =>
    key === 'token' ? 'reset-token' : null,
  );
  return { searchParamsGet, searchParams: { get: searchParamsGet } };
});

vi.mock('next/navigation', () => ({
  useRouter: () => ({
    push: vi.fn(),
    replace: vi.fn(),
    prefetch: vi.fn(),
    back: vi.fn(),
  }),
  usePathname: () => '/',
  useSearchParams: () => searchParams,
}));
vi.mock('next/image', () => ({
  default: ({ alt }: { alt: string }) => <img alt={alt} />,
}));
vi.mock('next/link', () => ({
  default: ({ children, href }: { children: ReactNode; href: string }) => (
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

function submitForm() {
  const form = document.querySelector('form');
  if (!form) {
    throw new Error('formulaire introuvable');
  }
  fireEvent.submit(form);
}

function fill(password: string, confirm: string) {
  fireEvent.change(screen.getByLabelText('Nouveau mot de passe'), {
    target: { value: password },
  });
  fireEvent.change(screen.getByLabelText('Confirmer le mot de passe'), {
    target: { value: confirm },
  });
}

function toggleFor(id: string) {
  const button = document.getElementById(id)?.parentElement?.querySelector('button');
  if (!button) {
    throw new Error(`bouton de visibilité introuvable pour ${id}`);
  }
  return button;
}

describe('ResetPasswordForm — branches restantes', () => {
  beforeEach(() => {
    fetchMock.mockReset();
    searchParamsGet.mockImplementation((key: string) => (key === 'token' ? 'reset-token' : null));
  });

  it('refuse un token absent ou composé d’espaces', async () => {
    searchParamsGet.mockReturnValue(null);
    const missing = render(<ResetPasswordForm />);
    expect(await screen.findByRole('heading', { name: 'Lien invalide' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Demander un nouveau lien' })).toHaveAttribute(
      'href',
      '/forgot-password',
    );
    expect(screen.queryByLabelText('Nouveau mot de passe')).not.toBeInTheDocument();
    missing.unmount();

    searchParamsGet.mockReturnValue('   ');
    render(<ResetPasswordForm />);
    expect(await screen.findByRole('heading', { name: 'Lien invalide' })).toBeInTheDocument();
  });

  it('signale les mots de passe trop courts, faibles ou différents, et bascule leur visibilité', async () => {
    render(<ResetPasswordForm />);
    expect(await screen.findByLabelText('Nouveau mot de passe')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Mettre à jour le mot de passe' })).toBeEnabled();
    expect(screen.queryByText(/Token de réinitialisation manquant/)).not.toBeInTheDocument();

    submitForm();
    expect(await screen.findByRole('alert')).toHaveTextContent(/au moins 8 caractères/);

    fill('Fort!123', 'Fort!124');
    submitForm();
    expect(await screen.findByText('Les mots de passe ne correspondent pas')).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.queryByText(/au moins 8 caractères/)).not.toBeInTheDocument(),
    );

    fill('faible123', 'faible123');
    submitForm();
    expect(
      await screen.findByText(/au moins une majuscule, une minuscule, un chiffre et un caractère spécial/),
    ).toBeInTheDocument();
    expect(screen.queryByText('Les mots de passe ne correspondent pas')).not.toBeInTheDocument();

    const password = document.getElementById('password');
    const confirm = document.getElementById('confirmPassword');
    expect(password).toHaveAttribute('type', 'password');
    expect(confirm).toHaveAttribute('type', 'password');
    fireEvent.click(toggleFor('password'));
    fireEvent.click(toggleFor('confirmPassword'));
    expect(password).toHaveAttribute('type', 'text');
    expect(confirm).toHaveAttribute('type', 'text');
    fireEvent.click(toggleFor('password'));
    fireEvent.click(toggleFor('confirmPassword'));
    expect(password).toHaveAttribute('type', 'password');
    expect(confirm).toHaveAttribute('type', 'password');
  });

  it('affiche le chargement puis confirme la mise à jour', async () => {
    let resolveFetch: (value: Response) => void = () => undefined;
    fetchMock.mockImplementation(
      () =>
        new Promise<Response>((resolve) => {
          resolveFetch = resolve;
        }),
    );

    render(<ResetPasswordForm />);
    expect(await screen.findByLabelText('Nouveau mot de passe')).toBeInTheDocument();
    fill('Nouveau!123', 'Nouveau!123');
    submitForm();

    const pending = await screen.findByRole('button', { name: 'Mise à jour...' });
    expect(pending).toBeDisabled();
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/auth/reset-password',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ token: 'reset-token', password: 'Nouveau!123' }),
      }),
    );

    await act(async () => {
      resolveFetch(jsonResponse(200, { success: true }));
    });
    expect(await screen.findByRole('heading', { name: 'Mot de passe mis à jour !' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Aller à la connexion' })).toHaveAttribute('href', '/login');
    expect(screen.queryByLabelText('Nouveau mot de passe')).not.toBeInTheDocument();
  });

  it('affiche l’erreur API, le message de repli, puis l’erreur réseau', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(400, { error: 'Lien expiré' }));
    const api = render(<ResetPasswordForm />);
    expect(await screen.findByLabelText('Nouveau mot de passe')).toBeInTheDocument();
    fill('Nouveau!123', 'Nouveau!123');
    submitForm();
    expect(await screen.findByText('Lien expiré')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Mettre à jour le mot de passe' })).toBeEnabled();
    api.unmount();

    fetchMock.mockResolvedValueOnce(jsonResponse(500, { error: '' }));
    const fallback = render(<ResetPasswordForm />);
    expect(await screen.findByLabelText('Nouveau mot de passe')).toBeInTheDocument();
    fill('Nouveau!123', 'Nouveau!123');
    submitForm();
    expect(await screen.findByText('Erreur lors de la réinitialisation')).toBeInTheDocument();
    fallback.unmount();

    fetchMock.mockRejectedValueOnce(new Error('offline'));
    render(<ResetPasswordForm />);
    expect(await screen.findByLabelText('Nouveau mot de passe')).toBeInTheDocument();
    fill('Nouveau!123', 'Nouveau!123');
    submitForm();
    expect(await screen.findByText('Erreur réseau ou serveur')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Retour à la connexion' })).toHaveAttribute('href', '/login');
  });
});
