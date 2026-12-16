/**
 * Mot de passe oublié : saisie email, envoi, succès, erreur, chargement.
 */
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { sendResetEmail, state } = vi.hoisted(() => {
  const state = {
    isLoading: false,
    error: null as string | null,
    success: false,
  };
  return {
    state,
    sendResetEmail: vi.fn(async () => {
      state.success = true;
    }),
  };
});

vi.mock('@/hooks/auth/useForgotPassword', () => ({
  useForgotPassword: () => ({
    isLoading: state.isLoading,
    error: state.error,
    success: state.success,
    sendResetEmail,
  }),
}));
vi.mock('next/link', () => ({
  default: ({ children, href }: { children: React.ReactNode; href: string }) => (
    <a href={href}>{children}</a>
  ),
}));

import ForgotPasswordForm from '@/components/features/auth/ForgotPasswordForm';

describe('ForgotPasswordForm', () => {
  beforeEach(() => {
    sendResetEmail.mockClear();
    state.isLoading = false;
    state.error = null;
    state.success = false;
  });

  it('affiche le formulaire et désactive l’envoi sans email', () => {
    render(<ForgotPasswordForm />);
    expect(screen.getByText(/Mot de passe oublié/)).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: /Envoyer le lien/ }),
    ).toBeDisabled();
  });

  it('envoie l’email puis affiche le succès', async () => {
    const { rerender } = render(<ForgotPasswordForm />);
    fireEvent.change(screen.getByPlaceholderText(/adresse email/i), {
      target: { value: '  awa@example.com  ' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Envoyer le lien/ }));
    await waitFor(() =>
      expect(sendResetEmail).toHaveBeenCalledWith('awa@example.com'),
    );
    state.success = true;
    rerender(<ForgotPasswordForm />);
    expect(screen.getByText(/Email envoyé/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Retour à la connexion/ })).toHaveAttribute(
      'href',
      '/login',
    );
  });

  it('affiche l’erreur du hook', () => {
    state.error = 'Service indisponible';
    render(<ForgotPasswordForm />);
    expect(screen.getByText('Service indisponible')).toBeInTheDocument();
  });

  it('indique l’envoi en cours', () => {
    state.isLoading = true;
    render(<ForgotPasswordForm />);
    expect(screen.getByRole('button', { name: /Envoi en cours/ })).toBeDisabled();
  });
});
