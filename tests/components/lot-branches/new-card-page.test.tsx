/**
 * Ajout d’une carte bancaire : format, marques et enregistrement.
 */
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const nav = vi.hoisted(() => ({
  router: { push: vi.fn(), replace: vi.fn(), back: vi.fn(), prefetch: vi.fn() },
  search: new URLSearchParams(),
  params: {} as Record<string, string>,
}));
const card = vi.hoisted(() => ({
  saving: false,
  created: { id: 'card-1' } as { id: string } | null,
  create: vi.fn(async () => card.created),
}));

vi.mock('next/navigation', () => ({
  useRouter: () => nav.router,
  usePathname: () => '/dashboard/payments/cards/new',
  useSearchParams: () => nav.search,
  useParams: () => nav.params,
}));
vi.mock('next/link', () => ({
  default: ({ href, children }: { href: string; children: ReactNode }) => <a href={href}>{children}</a>,
}));
vi.mock('@/hooks/payments/usePaymentMethodCreate', () => ({
  usePaymentMethodCreate: () => ({ createCard: card.create, loading: card.saving }),
}));

import NewCardPage from '@/app/dashboard/payments/cards/new/page';

describe('Page nouvelle carte bancaire', () => {
  beforeEach(() => {
    card.saving = false;
    card.created = { id: 'card-1' };
    card.create.mockClear();
    nav.router.push.mockReset();
  });

  it('formate le numéro, reconnaît la marque et masque le CVV', async () => {
    render(<NewCardPage />);
    const number = screen.getByLabelText('Numéro de carte *');
    expect(screen.getByText('•••• •••• •••• ••••')).toBeInTheDocument();
    expect(screen.getByText('NOM PRÉNOM')).toBeInTheDocument();
    expect(screen.getByText('MM/AA')).toBeInTheDocument();
    expect(screen.getByText('Carte')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Ajouter la carte' })).toBeDisabled();

    fireEvent.change(number, { target: { value: '12' } });
    expect(number).toHaveValue('12');
    expect(screen.getByText(/Type:/)).toHaveTextContent('Type:');

    fireEvent.change(number, { target: { value: 'abcd 4111 1111 1111 1111 999' } });
    expect(number).toHaveValue('4111 1111 1111 1111');
    expect(screen.getByText('Type: Visa')).toBeInTheDocument();

    fireEvent.change(number, { target: { value: '5500' } });
    expect(screen.getByText('Type: Mastercard')).toBeInTheDocument();
    fireEvent.change(number, { target: { value: '3400' } });
    expect(screen.getByText('Type: American Express')).toBeInTheDocument();
    fireEvent.change(number, { target: { value: '3700' } });
    expect(screen.getByText('Type: American Express')).toBeInTheDocument();
    fireEvent.change(number, { target: { value: '6011' } });
    expect(screen.getByText('Type: Discover')).toBeInTheDocument();
    fireEvent.change(number, { target: { value: '9999' } });
    expect(screen.getByText(/Type:/)).toHaveTextContent('Type:');

    fireEvent.change(screen.getByLabelText('Nom du titulaire *'), { target: { value: 'Awa Diop' } });
    fireEvent.change(screen.getByTitle("Mois d'expiration"), { target: { value: '03' } });
    expect(screen.getByText('MM/AA')).toBeInTheDocument();
    const year = new Date().getFullYear();
    fireEvent.change(screen.getByTitle("Année d'expiration"), { target: { value: String(year) } });
    expect(screen.getByText(`03/${year}`)).toBeInTheDocument();
    expect(screen.getByText('Awa Diop')).toBeInTheDocument();

    const cvv = screen.getByLabelText('Code de sécurité (CVV) *');
    expect(cvv).toHaveAttribute('type', 'password');
    fireEvent.click(cvv.parentElement!.querySelector('button')!);
    expect(cvv).toHaveAttribute('type', 'text');
    fireEvent.click(cvv.parentElement!.querySelector('button')!);
    expect(cvv).toHaveAttribute('type', 'password');
    fireEvent.change(cvv, { target: { value: '123' } });
    fireEvent.click(screen.getByLabelText('Définir comme carte par défaut'));

    fireEvent.click(screen.getByRole('button', { name: 'Ajouter la carte' }));
    await waitFor(() => expect(nav.router.push).toHaveBeenCalledWith('/dashboard/payments'));
    expect(card.create).toHaveBeenCalledWith(expect.objectContaining({
      cardNumber: '9999',
      cardholderName: 'Awa Diop',
      expiryMonth: '03',
      expiryYear: String(year),
      cvv: '123',
      isDefault: true,
    }));
    expect(nav.router.push).toHaveBeenCalledWith('/dashboard/payments');

    card.created = null;
    fireEvent.click(screen.getByRole('button', { name: 'Ajouter la carte' }));
    await waitFor(() => expect(card.create).toHaveBeenCalledTimes(2));
    expect(nav.router.push).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('link', { name: /Retour aux moyens de paiement/ })).toHaveAttribute('href', '/dashboard/payments');
    expect(screen.getByRole('link', { name: 'Annuler' })).toHaveAttribute('href', '/dashboard/payments');
  });

  it('désactive l’envoi pendant l’enregistrement', () => {
    card.saving = true;
    render(<NewCardPage />);
    expect(screen.getByRole('button', { name: 'Ajout en cours...' })).toBeDisabled();
  });
});
