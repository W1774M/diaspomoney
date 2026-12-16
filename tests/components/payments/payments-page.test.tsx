/**
 * Moyens de paiement : solde, cartes, PayPal, adresses.
 */
import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { auth, payments, confirmer } = vi.hoisted(() => ({
  auth: { isAuthenticated: true },
  payments: {
    paymentMethods: [] as Array<Record<string, unknown>>,
    billingAddresses: [] as Array<Record<string, unknown>>,
    balance: null as { available: number; currency: string } | null,
    loading: false,
    fetchPaymentMethods: vi.fn(),
    fetchBillingAddresses: vi.fn(),
    fetchBalance: vi.fn(),
    setDefaultPaymentMethod: vi.fn(),
    setDefaultAddress: vi.fn(),
    deletePaymentMethod: vi.fn(),
    deleteAddress: vi.fn(),
  },
  confirmer: vi.fn(),
}));

vi.mock('@/hooks/auth/useAuth', () => ({ useAuth: () => auth }));
vi.mock('@/hooks/payments/usePayments', () => ({ usePayments: () => payments }));
vi.mock('@/components/ui/ConfirmProvider', () => ({ useConfirm: () => confirmer }));

import PaymentsPage from '@/app/dashboard/payments/page';

describe('PaymentsPage', () => {
  beforeEach(() => {
    auth.isAuthenticated = true;
    payments.loading = false;
    payments.balance = { available: 12.5, currency: 'EUR' };
    payments.paymentMethods = [
      { id: 'c1', type: 'card', brand: 'Visa', last4: '4242', expiryDate: '12/30', isDefault: true, isVerified: true },
      { id: 'c2', type: 'card', brand: 'Mastercard', last4: '1111', expiryDate: '01/28', isDefault: false, isVerified: false },
      { id: 'p1', type: 'paypal', email: 'awa@example.com', isDefault: false, isVerified: true },
      { id: 'p2', type: 'paypal', email: 'defaut@example.com', isDefault: true, isVerified: false },
    ];
    payments.billingAddresses = [
      { id: 'a1', name: 'Domicile', address: 'Plateau', postalCode: '10000', city: 'Dakar', country: 'SN', isDefault: false, isVerified: true },
      { id: 'a2', name: 'Bureau', address: 'Almadies', postalCode: '11000', city: 'Dakar', country: 'SN', isDefault: true, isVerified: false },
    ];
    confirmer.mockReset();
    confirmer.mockResolvedValue(true);
    payments.setDefaultPaymentMethod.mockReset();
    payments.setDefaultAddress.mockReset();
    payments.deletePaymentMethod.mockReset();
    payments.deleteAddress.mockReset();
  });

  it('affiche le solde, une carte par défaut et une carte secondaire', async () => {
    render(<PaymentsPage />);
    expect(screen.getByText(/12,50/)).toBeInTheDocument();
    expect(screen.getByText(/Visa/)).toBeInTheDocument();
    expect(screen.getByText('Vérifiée')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Définir par défaut' }));
    expect(payments.setDefaultPaymentMethod).toHaveBeenCalledWith('card', 'c2');
    fireEvent.click(screen.getAllByTitle('Supprimer la carte')[0]!);
    await vi.waitFor(() => expect(payments.deletePaymentMethod).toHaveBeenCalledWith('card', 'c1'));
  });

  it('gère PayPal, les adresses et l’annulation', async () => {
    render(<PaymentsPage />);
    fireEvent.click(screen.getByRole('button', { name: 'PayPal' }));
    expect(screen.getByText('awa@example.com')).toBeInTheDocument();
    expect(screen.getByText('Vérifié')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Définir par défaut' }));
    expect(payments.setDefaultPaymentMethod).toHaveBeenCalledWith('paypal', 'p1');
    fireEvent.click(screen.getAllByTitle('Supprimer le compte PayPal')[1]!);
    await vi.waitFor(() => expect(payments.deletePaymentMethod).toHaveBeenCalledWith('paypal', 'p2'));

    fireEvent.click(screen.getByRole('button', { name: /Adresses de facturation/ }));
    expect(screen.getByText('Domicile')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Définir par défaut' }));
    expect(payments.setDefaultAddress).toHaveBeenCalledWith('a1');
    confirmer.mockResolvedValue(false);
    fireEvent.click(screen.getAllByTitle("Supprimer l'adresse")[0]!);
    await vi.waitFor(() => expect(confirmer).toHaveBeenCalled());
    expect(payments.deleteAddress).not.toHaveBeenCalled();
  });

  it('affiche les états vides, le chargement et un visiteur non connecté', () => {
    payments.paymentMethods = [];
    payments.billingAddresses = [];
    payments.balance = null;
    payments.loading = false;
    const { rerender } = render(<PaymentsPage />);
    expect(screen.getByText('0.00 €')).toBeInTheDocument();
    expect(screen.getByText('Aucune carte bancaire')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'PayPal' }));
    expect(screen.getByText('Aucun compte PayPal')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Adresses de facturation/ }));
    expect(screen.getByText('Aucune adresse de facturation')).toBeInTheDocument();

    payments.loading = true;
    rerender(<PaymentsPage />);
    expect(screen.getByText('...')).toBeInTheDocument();

    auth.isAuthenticated = false;
    payments.fetchPaymentMethods.mockClear();
    rerender(<PaymentsPage />);
    expect(payments.fetchPaymentMethods).not.toHaveBeenCalled();
  });
});
