/**
 * Création d'un compte PayPal : saisie, visibilité du mot de passe, envoi.
 */
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const createPayPal = vi.hoisted(() => vi.fn());
const push = vi.hoisted(() => vi.fn());
const saving = vi.hoisted(() => ({ current: false }));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push, replace: vi.fn(), prefetch: vi.fn(), back: vi.fn() }),
  usePathname: () => '/dashboard/payments/paypal/new',
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock('@/hooks/payments/usePaymentMethodCreate', () => ({
  usePaymentMethodCreate: () => ({ createPayPal, loading: saving.current }),
}));

import NewPayPalPage from '@/app/dashboard/payments/paypal/new/page';

function passwordToggle() {
  const password = screen.getByLabelText(/Mot de passe PayPal/);
  const button = password.parentElement?.querySelector('button');
  if (!button) throw new Error('bouton de visibilité introuvable');
  return { password, button };
}

describe('Nouveau compte PayPal', () => {
  beforeEach(() => {
    createPayPal.mockReset();
    push.mockReset();
    saving.current = false;
  });

  it('renseigne le compte, révèle le mot de passe, et revient à la liste', async () => {
    createPayPal.mockResolvedValue({ id: 'pm_1' });
    render(<NewPayPalPage />);

    expect(screen.getByText('votre-email@example.com')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(/Adresse email PayPal/), { target: { value: 'awa@paypal.com' } });
    fireEvent.change(screen.getByLabelText(/Mot de passe PayPal/), { target: { value: 'secret' } });
    fireEvent.click(screen.getByLabelText(/moyen de paiement par défaut/));

    const { password, button } = passwordToggle();
    expect(password).toHaveAttribute('type', 'password');
    fireEvent.click(button);
    expect(password).toHaveAttribute('type', 'text');
    fireEvent.click(button);
    expect(password).toHaveAttribute('type', 'password');
    expect(screen.getByText('awa@paypal.com')).toBeInTheDocument();

    fireEvent.submit(screen.getByRole('button', { name: 'Ajouter PayPal' }).closest('form')!);
    await waitFor(() => expect(push).toHaveBeenCalledWith('/dashboard/payments'));
    expect(createPayPal).toHaveBeenCalledWith({
      email: 'awa@paypal.com',
      password: 'secret',
      isDefault: true,
    });
  });

  it('reste sur la page si la création ne renvoie rien, et indique l’enregistrement', async () => {
    createPayPal.mockResolvedValue(null);
    const view = render(<NewPayPalPage />);
    fireEvent.change(screen.getByLabelText(/Adresse email PayPal/), { target: { value: 'awa@paypal.com' } });
    fireEvent.change(screen.getByLabelText(/Mot de passe PayPal/), { target: { value: 'secret' } });
    fireEvent.submit(screen.getByRole('button', { name: 'Ajouter PayPal' }).closest('form')!);
    await waitFor(() => expect(createPayPal).toHaveBeenCalled());
    expect(push).not.toHaveBeenCalled();
    view.unmount();

    saving.current = true;
    render(<NewPayPalPage />);
    expect(screen.getByRole('button', { name: 'Ajout en cours...' })).toBeDisabled();
  });
});
