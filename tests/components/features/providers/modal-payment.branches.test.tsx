/**
 * ModalPayment : Luhn digit>9, expiry expirée, setters absents, icônes.
 */
import { act, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const notifications = vi.hoisted(() => ({ addError: vi.fn() }));

vi.mock('@/components/ui/Notification', () => ({
  useNotificationManager: () => notifications,
}));

import { ModalPayment } from '@/components/features/providers/ModalPayment';

const rendezVous = {
  id: 'rdv-1',
  providerId: 'p-1',
  serviceId: 's-1',
  date: new Date(2026, 11, 20),
  time: '2026-12-20T09:30:00',
  duration: 30,
  status: 'draft',
  selectedService: { id: 's-1', name: 'Consultation', price: 80, duration: 30 },
  provider: { id: 'p-1', name: 'Clinique Nord', specialty: 'Généraliste' },
};

describe('ModalPayment — branches restantes', () => {
  beforeEach(() => {
    notifications.addError.mockReset();
    vi.useFakeTimers({ shouldAdvanceTime: true });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('valide Luhn avec doublement >9 et refuse une date du mois passé', () => {
    function Harnais() {
      const [paymentData, setPaymentData] = useState({
        amount: 80,
        currency: 'EUR',
        cardNumber: '',
        expiryDate: '',
        cvv: '',
        cardholderName: '',
      });
      return (
        <ModalPayment
          appointment={rendezVous as never}
          paymentData={paymentData}
          setPaymentData={setPaymentData as never}
          setModalOpen={vi.fn()}
          setSteps={vi.fn()}
        />
      );
    }
    render(<Harnais />);
    // Numéro Luhn valide contenant un digit doublé > 9 (ex: 4111111111111111)
    fireEvent.change(screen.getByLabelText('Numéro de carte'), {
      target: { value: '4111111111111111' },
    });
    expect(screen.getAllByText('✓').length).toBeGreaterThan(0);

    const now = new Date();
    const mm = String(((now.getMonth() + 11) % 12) + 1).padStart(2, '0');
    const yy = String(now.getFullYear() % 100).padStart(2, '0');
    // Si on est en janvier, le mois « précédent » est 12 de l'année précédente
    const expired =
      now.getMonth() === 0
        ? `12${String((now.getFullYear() % 100) - 1).padStart(2, '0')}`
        : `${mm}${yy}`;
    fireEvent.change(screen.getByLabelText("Date d'expiration"), { target: { value: expired } });
    fireEvent.click(screen.getByRole('button', { name: 'Continuer vers la prévisualisation' }));
    expect(notifications.addError).toHaveBeenCalledWith(
      'Veuillez saisir une date d&apos;expiration valide (format MM/AA)',
    );
  });

  it('tolère setModalOpen / setSteps absents et formate une date courte', () => {
    function Harnais() {
      const [paymentData, setPaymentData] = useState({
        amount: 80,
        currency: 'EUR',
        cardNumber: '',
        expiryDate: '',
        cvv: '',
        cardholderName: '',
      });
      return (
        <ModalPayment
          appointment={{ ...rendezVous, time: '' } as never}
          paymentData={paymentData}
          setPaymentData={setPaymentData as never}
          setModalOpen={undefined as never}
          setSteps={undefined as never}
        />
      );
    }
    render(<Harnais />);
    fireEvent.change(screen.getByLabelText("Date d'expiration"), { target: { value: '1' } });
    expect(screen.getByLabelText("Date d'expiration")).toHaveValue('1');
    fireEvent.click(screen.getByRole('button', { name: 'Fermer' }));
    act(() => {
      vi.advanceTimersByTime(300);
    });
    fireEvent.click(screen.getByRole('button', { name: 'Retour' }));
    act(() => {
      vi.advanceTimersByTime(300);
    });
    expect(screen.getByText('Paiement sécurisé')).toBeInTheDocument();
  });

  it('affiche l’icône invalide puis valide pour le CVV', () => {
    function Harnais() {
      const [paymentData, setPaymentData] = useState({
        amount: 80,
        currency: 'EUR',
        cardNumber: '4242 4242 4242 4242',
        expiryDate: '12/30',
        cvv: '',
        cardholderName: 'AWA',
      });
      return (
        <ModalPayment
          appointment={rendezVous as never}
          paymentData={paymentData}
          setPaymentData={setPaymentData as never}
          setModalOpen={vi.fn()}
          setSteps={vi.fn()}
        />
      );
    }
    render(<Harnais />);
    fireEvent.change(screen.getByLabelText('CVV'), { target: { value: '12' } });
    expect(screen.getAllByText('✗').length).toBeGreaterThan(0);
    fireEvent.change(screen.getByLabelText('CVV'), { target: { value: '123' } });
    expect(screen.getAllByText('✓').length).toBeGreaterThan(0);
  });

  it('refuse carte trop courte, année passée, CVV et nom invalides puis réussit', () => {
    const setSteps = vi.fn();
    function Harnais() {
      const [paymentData, setPaymentData] = useState({
        amount: 80,
        currency: 'EUR',
        cardNumber: '',
        expiryDate: '',
        cvv: '',
        cardholderName: '',
      });
      return (
        <ModalPayment
          appointment={rendezVous as never}
          paymentData={paymentData}
          setPaymentData={setPaymentData as never}
          setModalOpen={vi.fn()}
          setSteps={setSteps}
        />
      );
    }
    render(<Harnais />);

    fireEvent.change(screen.getByLabelText('Numéro de carte'), { target: { value: '123' } });
    fireEvent.click(screen.getByRole('button', { name: 'Continuer vers la prévisualisation' }));
    expect(notifications.addError).toHaveBeenCalledWith(
      'Veuillez saisir un numéro de carte valide',
    );

    fireEvent.change(screen.getByLabelText('Numéro de carte'), {
      target: { value: '4242424242424242' },
    });
    fireEvent.change(screen.getByLabelText("Date d'expiration"), { target: { value: '13/99' } });
    fireEvent.click(screen.getByRole('button', { name: 'Continuer vers la prévisualisation' }));
    expect(notifications.addError).toHaveBeenCalledWith(
      'Veuillez saisir une date d&apos;expiration valide (format MM/AA)',
    );

    const pastYear = String((new Date().getFullYear() % 100) - 2).padStart(2, '0');
    fireEvent.change(screen.getByLabelText("Date d'expiration"), {
      target: { value: `12${pastYear}` },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Continuer vers la prévisualisation' }));
    expect(notifications.addError).toHaveBeenCalledWith(
      'Veuillez saisir une date d&apos;expiration valide (format MM/AA)',
    );

    fireEvent.change(screen.getByLabelText("Date d'expiration"), { target: { value: '1230' } });
    fireEvent.change(screen.getByLabelText('CVV'), { target: { value: '12' } });
    fireEvent.click(screen.getByRole('button', { name: 'Continuer vers la prévisualisation' }));
    expect(notifications.addError).toHaveBeenCalledWith(
      'Veuillez saisir un code CVV valide (3 ou 4 chiffres)',
    );

    fireEvent.change(screen.getByLabelText('CVV'), { target: { value: '123' } });
    fireEvent.change(screen.getByLabelText('Nom du titulaire'), { target: { value: '1' } });
    fireEvent.click(screen.getByRole('button', { name: 'Continuer vers la prévisualisation' }));
    expect(notifications.addError).toHaveBeenCalledWith(
      'Veuillez saisir le nom du titulaire de la carte',
    );

    fireEvent.change(screen.getByLabelText('Nom du titulaire'), { target: { value: 'awa diop' } });
    expect(screen.getByLabelText('Nom du titulaire')).toHaveValue('AWA DIOP');
    notifications.addError.mockClear();
    fireEvent.click(screen.getByRole('button', { name: 'Continuer vers la prévisualisation' }));
    act(() => {
      vi.advanceTimersByTime(300);
    });
    expect(notifications.addError).not.toHaveBeenCalled();
    expect(setSteps).toHaveBeenCalledWith(2);
  });

  it('formate une carte vide et une expiration d’un chiffre', () => {
    function Harnais() {
      const [paymentData, setPaymentData] = useState({
        amount: 80,
        currency: 'EUR',
        cardNumber: '',
        expiryDate: '',
        cvv: '',
        cardholderName: '',
      });
      return (
        <ModalPayment
          appointment={rendezVous as never}
          paymentData={paymentData}
          setPaymentData={setPaymentData as never}
          setModalOpen={vi.fn()}
          setSteps={vi.fn()}
        />
      );
    }
    render(<Harnais />);
    fireEvent.change(screen.getByLabelText('Numéro de carte'), { target: { value: 'abcd' } });
    expect(screen.getByLabelText('Numéro de carte')).toHaveValue('');
    fireEvent.change(screen.getByLabelText('CVV'), { target: { value: '12ab' } });
    expect(screen.getByLabelText('CVV')).toHaveValue('12');
  });

  it('Luhn avec digit doublé >9, retour avec setSteps, et classes isClosing', () => {
    const setSteps = vi.fn();
    function Harnais() {
      const [paymentData, setPaymentData] = useState({
        amount: 80,
        currency: 'EUR',
        cardNumber: '',
        expiryDate: '',
        cvv: '',
        cardholderName: '',
      });
      return (
        <ModalPayment
          appointment={rendezVous as never}
          paymentData={paymentData}
          setPaymentData={setPaymentData as never}
          setModalOpen={vi.fn()}
          setSteps={setSteps}
        />
      );
    }
    const { container } = render(<Harnais />);
    // Mastercard test : chiffres ≥5 en position doublée
    fireEvent.change(screen.getByLabelText('Numéro de carte'), {
      target: { value: '5555555555554444' },
    });
    expect(screen.getAllByText('✓').length).toBeGreaterThan(0);

    fireEvent.click(screen.getByRole('button', { name: 'Retour' }));
    expect(container.querySelector('.bg-black\\/0') || container.querySelector('[class*="opacity-0"]')).toBeTruthy();
    act(() => {
      vi.advanceTimersByTime(300);
    });
    expect(setSteps).toHaveBeenCalledWith(0);
  });
});
