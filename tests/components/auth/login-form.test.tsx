/**
 * Formulaire de connexion : saisie, envoi, statut/erreur URL, visibilité du mot de passe.
 */
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { login, addInfo, addError } = vi.hoisted(() => ({
  login: vi.fn(),
  addInfo: vi.fn(),
  addError: vi.fn(),
}));

vi.mock('@/hooks', () => ({
  useLogin: () => ({ login, isLoading: false }),
}));
vi.mock('@/components/ui/Notification', () => ({
  useNotificationManager: () => ({ addInfo, addError, addSuccess: vi.fn() }),
}));
vi.mock('next/link', () => ({
  default: ({ children, href }: { children: React.ReactNode; href: string }) => (
    <a href={href}>{children}</a>
  ),
}));

import { LoginForm } from '@/components/features/auth/LoginForm';

describe('LoginForm', () => {
  beforeEach(() => {
    login.mockReset();
    addInfo.mockReset();
    addError.mockReset();
    window.history.replaceState({}, '', '/login');
  });

  it('affiche le formulaire et envoie les identifiants', async () => {
    login.mockResolvedValueOnce(undefined);
    render(<LoginForm />);

    fireEvent.change(screen.getByLabelText(/Adresse e-mail/i), {
      target: { value: 'awa@example.com' },
    });
    fireEvent.change(document.getElementById('password')!, {
      target: { value: 'Secret!123' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Se connecter/i }));

    await waitFor(() =>
      expect(login).toHaveBeenCalledWith(
        expect.objectContaining({
          email: 'awa@example.com',
          password: 'Secret!123',
        }),
      ),
    );
  });

  it('bascule la visibilité du mot de passe', () => {
    render(<LoginForm />);
    const password = document.getElementById('password') as HTMLInputElement;
    expect(password.type).toBe('password');
    fireEvent.click(screen.getByRole('button', { name: /Afficher le mot de passe/i }));
    expect((document.getElementById('password') as HTMLInputElement).type).toBe('text');
  });

  it('annonce un compte en attente via ?status=pending', async () => {
    window.history.replaceState({}, '', '/login?status=pending');
    await act(async () => {
      render(<LoginForm />);
    });
    await waitFor(() =>
      expect(addInfo).toHaveBeenCalledWith(
        expect.stringMatching(/en cours de vérification/),
      ),
    );
  });

  it('annonce un compte suspendu via ?status=suspended', async () => {
    window.history.replaceState({}, '', '/login?status=suspended');
    await act(async () => {
      render(<LoginForm />);
    });
    await waitFor(() =>
      expect(addError).toHaveBeenCalledWith(expect.stringMatching(/suspendu/)),
    );
  });

  it('traduit CredentialsSignin depuis l’URL', async () => {
    window.history.replaceState({}, '', '/login?error=CredentialsSignin');
    await act(async () => {
      render(<LoginForm />);
    });
    await waitFor(() =>
      expect(addError).toHaveBeenCalledWith(
        expect.stringMatching(/Identifiants incorrects/),
      ),
    );
  });

  it('traduit DatabaseError avec détail', async () => {
    window.history.replaceState(
      {},
      '',
      '/login?error=DatabaseError&detail=' + encodeURIComponent('timeout mongo'),
    );
    await act(async () => {
      render(<LoginForm />);
    });
    await waitFor(() =>
      expect(addError).toHaveBeenCalledWith(
        expect.stringContaining('timeout mongo'),
      ),
    );
  });
});
