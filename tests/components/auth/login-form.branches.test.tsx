/**
 * Connexion : erreurs d'URL restantes, mot de passe invalide et boutons de test.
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

describe('LoginForm — branches restantes', () => {
  beforeEach(() => {
    login.mockReset();
    addInfo.mockReset();
    addError.mockReset();
    window.history.replaceState({}, '', '/login');
  });

  it('traduit Callback, Configuration, une base sans détail et une erreur inconnue', async () => {
    window.history.replaceState({}, '', '/login?error=Callback');
    const view = render(<LoginForm />);
    await waitFor(() =>
      expect(addError).toHaveBeenCalledWith('Erreur lors de la connexion. Veuillez réessayer.'),
    );
    view.unmount();

    addError.mockClear();
    window.history.replaceState({}, '', '/login?error=Configuration');
    const config = render(<LoginForm />);
    await waitFor(() =>
      expect(addError).toHaveBeenCalledWith('Erreur de configuration. Veuillez contacter le support.'),
    );
    config.unmount();

    addError.mockClear();
    window.history.replaceState({}, '', '/login?error=DatabaseError');
    const database = render(<LoginForm />);
    await waitFor(() =>
      expect(addError).toHaveBeenCalledWith(
        'Erreur de connexion à la base de données. Veuillez réessayer.',
      ),
    );
    database.unmount();

    addError.mockClear();
    window.history.replaceState({}, '', '/login?error=OAuthAccountNotLinked');
    render(<LoginForm />);
    await waitFor(() =>
      expect(addError).toHaveBeenCalledWith("Erreur d'authentification. Veuillez réessayer."),
    );
  });

  it('décrit le mot de passe invalide et remplit les comptes de test', async () => {
    render(<LoginForm />);
    fireEvent.change(screen.getByLabelText(/Adresse e-mail/i), {
      target: { value: 'awa@example.com' },
    });
    fireEvent.change(screen.getByLabelText(/^Mot de passe/), {
      target: { value: 'court' },
    });
    fireEvent.submit(screen.getByRole('button', { name: 'Se connecter' }).closest('form')!);
    expect(await screen.findByText(/au moins 8 caractères/)).toBeInTheDocument();
    expect(document.getElementById('password')).toHaveAttribute('aria-invalid', 'true');
    expect(document.getElementById('password')).toHaveAttribute('aria-describedby', 'password-error');
    expect(login).not.toHaveBeenCalled();

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Compte Actif' }));
      fireEvent.click(screen.getByRole('button', { name: 'Compte Inactif' }));
      fireEvent.click(screen.getByRole('button', { name: 'En Attente' }));
      fireEvent.click(screen.getByRole('button', { name: 'Suspendu' }));
    });
    expect(document.getElementById('email')).toHaveValue('customer@diaspomoney.com');
    expect(document.getElementById('password')).toHaveValue('password123');
  });
});
