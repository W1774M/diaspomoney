/**
 * Moyens de paiement : solde, cartes, PayPal et adresses.
 */
import { act, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const confirm = vi.hoisted(() => vi.fn(async () => true));
const auth = vi.hoisted(() => ({ isAuthenticated: true }));
const payments = vi.hoisted(() => ({
  paymentMethods: [] as Array<Record<string, unknown>>,
  billingAddresses: [] as Array<Record<string, unknown>>,
  balance: null as null | { available: number; currency: string },
  loading: false,
  fetchPaymentMethods: vi.fn(),
  fetchBillingAddresses: vi.fn(),
  fetchBalance: vi.fn(),
  setDefaultPaymentMethod: vi.fn(),
  setDefaultAddress: vi.fn(),
  deletePaymentMethod: vi.fn(),
  deleteAddress: vi.fn(),
}));

vi.mock('@/components/ui/ConfirmProvider', () => ({ useConfirm: () => confirm }));
vi.mock('@/hooks/auth/useAuth', () => ({
  useAuth: () => ({ isAuthenticated: auth.isAuthenticated }),
}));
vi.mock('@/hooks/payments/usePayments', () => ({
  usePayments: () => payments,
}));

import PaymentsPage from '../../../app/dashboard/payments/page';

beforeEach(() => {
  vi.clearAllMocks();
  auth.isAuthenticated = true;
  payments.paymentMethods = [];
  payments.billingAddresses = [];
  payments.balance = null;
  payments.loading = false;
  confirm.mockResolvedValue(true);
});

describe('Moyens de paiement', () => {
  it('affiche le solde et les cartes en cours de chargement', () => {
    payments.loading = true;
    payments.balance = { available: 10, currency: 'EUR' };
    render(<PaymentsPage />);
    expect(screen.getByText('...')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Moyens de paiement' })).toBeInTheDocument();
    expect(document.querySelector('.animate-spin')).toBeTruthy();
    expect(payments.fetchPaymentMethods).toHaveBeenCalled();
    expect(payments.fetchBillingAddresses).toHaveBeenCalled();
    expect(payments.fetchBalance).toHaveBeenCalled();
  });

  it('affiche un solde vide et les états sans moyen de paiement', () => {
    render(<PaymentsPage />);
    expect(screen.getByText('0.00 €')).toBeInTheDocument();
    expect(screen.getByText('Aucune carte bancaire')).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: /Ajouter une carte/ })[0]).toHaveAttribute(
      'href',
      '/dashboard/payments/cards/new',
    );

    fireEvent.click(screen.getByRole('button', { name: 'PayPal' }));
    expect(screen.getByText('Aucun compte PayPal')).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: /Ajouter PayPal/ })[0]).toHaveAttribute(
      'href',
      '/dashboard/payments/paypal/new',
    );

    fireEvent.click(screen.getByRole('button', { name: 'Adresses de facturation' }));
    expect(screen.getByText('Aucune adresse de facturation')).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: /Ajouter une adresse/ })[0]).toHaveAttribute(
      'href',
      '/dashboard/payments/addresses/new',
    );
    expect(screen.getByText('Sécurité des paiements')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Retour au dashboard/ })).toHaveAttribute('href', '/dashboard');
  });

  it('gère les cartes par défaut, vérifiées, et la suppression', async () => {
    payments.balance = { available: 1500, currency: 'EUR' };
    payments.paymentMethods = [
      {
        id: 'card-1',
        type: 'card',
        brand: 'Visa',
        last4: '4242',
        isDefault: true,
        isVerified: true,
        expiryDate: '12/28',
      },
      {
        id: 'card-2',
        type: 'card',
        brand: 'Mastercard',
        last4: '1111',
        isDefault: false,
        isVerified: false,
        expiryDate: '01/27',
      },
    ];
    render(<PaymentsPage />);
    expect(screen.getByText(/1\s*500,00/)).toBeInTheDocument();
    expect(screen.getByText(/Visa/)).toBeInTheDocument();
    expect(screen.getByText('Par défaut')).toBeInTheDocument();
    expect(screen.getByText('Vérifiée')).toBeInTheDocument();
    expect(screen.getByText('Expire le 12/28')).toBeInTheDocument();
    expect(document.querySelector('a[href="/dashboard/payments/cards/card-2/edit"]')).toBeTruthy();
    expect(screen.getAllByRole('button', { name: 'Définir par défaut' })).toHaveLength(1);

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Définir par défaut' }));
    });
    expect(payments.setDefaultPaymentMethod).toHaveBeenCalledWith('card', 'card-2');

    confirm.mockResolvedValueOnce(false);
    await act(async () => {
      fireEvent.click(screen.getAllByTitle('Supprimer la carte')[1]!);
    });
    expect(payments.deletePaymentMethod).not.toHaveBeenCalled();

    confirm.mockResolvedValueOnce(true);
    await act(async () => {
      fireEvent.click(screen.getAllByTitle('Supprimer la carte')[0]!);
    });
    expect(confirm).toHaveBeenCalledWith({
      message: 'Êtes-vous sûr de vouloir supprimer cette carte ?',
      variant: 'danger',
    });
    expect(payments.deletePaymentMethod).toHaveBeenCalledWith('card', 'card-1');
  });

  it('gère PayPal et les adresses de facturation', async () => {
    payments.balance = { available: 12.5, currency: 'USD' };
    payments.paymentMethods = [
      { id: 'pp-1', type: 'paypal', email: 'pay@example.com', isDefault: false, isVerified: true },
      { id: 'pp-2', type: 'paypal', email: 'other@example.com', isDefault: true, isVerified: false },
    ];
    payments.billingAddresses = [
      {
        id: 'ad-1',
        name: 'Maison',
        isDefault: false,
        isVerified: true,
        address: '12 rue des Lilas',
        postalCode: '69001',
        city: 'Lyon',
        country: 'France',
      },
      {
        id: 'ad-2',
        name: 'Bureau',
        isDefault: true,
        isVerified: false,
        address: '1 avenue',
        postalCode: '75001',
        city: 'Paris',
        country: 'France',
      },
    ];
    render(<PaymentsPage />);
    expect(screen.getByText(/12,50/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'PayPal' }));
    expect(screen.getByText('pay@example.com')).toBeInTheDocument();
    expect(screen.getByText('Vérifié')).toBeInTheDocument();
    expect(screen.getAllByText('Compte PayPal').length).toBeGreaterThan(0);
    expect(document.querySelector('a[href="/dashboard/payments/paypal/pp-1/edit"]')).toBeTruthy();
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Définir par défaut' }));
    });
    expect(payments.setDefaultPaymentMethod).toHaveBeenCalledWith('paypal', 'pp-1');
    await act(async () => {
      fireEvent.click(screen.getAllByTitle('Supprimer le compte PayPal')[0]!);
    });
    expect(confirm).toHaveBeenCalledWith({
      message: 'Êtes-vous sûr de vouloir supprimer cette compte PayPal ?',
      variant: 'danger',
    });
    expect(payments.deletePaymentMethod).toHaveBeenCalledWith('paypal', 'pp-1');

    fireEvent.click(screen.getByRole('button', { name: 'Adresses de facturation' }));
    expect(screen.getByText('Maison')).toBeInTheDocument();
    expect(screen.getByText('12 rue des Lilas, 69001 Lyon, France')).toBeInTheDocument();
    expect(screen.getByText('Vérifiée')).toBeInTheDocument();
    expect(document.querySelector('a[href="/dashboard/payments/addresses/ad-1/edit"]')).toBeTruthy();
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Définir par défaut' }));
    });
    expect(payments.setDefaultAddress).toHaveBeenCalledWith('ad-1');
    await act(async () => {
      fireEvent.click(screen.getAllByTitle("Supprimer l'adresse")[0]!);
    });
    expect(confirm).toHaveBeenCalledWith({
      message: 'Êtes-vous sûr de vouloir supprimer cette adresse ?',
      variant: 'danger',
    });
    expect(payments.deleteAddress).toHaveBeenCalledWith('ad-1');
  });

  it("ne charge rien tant que l'utilisateur n'est pas connecté", () => {
    auth.isAuthenticated = false;
    render(<PaymentsPage />);
    expect(payments.fetchPaymentMethods).not.toHaveBeenCalled();
    expect(payments.fetchBillingAddresses).not.toHaveBeenCalled();
    expect(payments.fetchBalance).not.toHaveBeenCalled();
    expect(screen.getByText('0.00 €')).toBeInTheDocument();
  });
});
