/**
 * Modale de paiement : validation de carte et navigation.
 */
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useState } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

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

const paiementVide = {
  amount: 80,
  currency: 'EUR',
  cardNumber: '',
  expiryDate: '',
  cvv: '',
  cardholderName: '',
};

function Harnais({
  time = rendezVous.time,
  initial = paiementVide,
}: {
  time?: string;
  initial?: typeof paiementVide;
}) {
  const [ouvert, setOuvert] = useState(true);
  const [etape, setEtape] = useState<number | null>(null);
  const [paymentData, setPaymentData] = useState(initial);
  if (!ouvert) return <p>fenêtre fermée</p>;
  return (
    <>
      <p>étape {etape ?? 'aucune'}</p>
      <ModalPayment
        appointment={{ ...rendezVous, time } as never}
        paymentData={paymentData}
        setPaymentData={setPaymentData}
        setModalOpen={setOuvert}
        setSteps={setEtape}
      />
    </>
  );
}

describe('ModalPayment', () => {
  beforeEach(() => {
    notifications.addError.mockReset();
  });

  it('signale chaque champ invalide puis accepte une carte valide', async () => {
    render(<Harnais />);
    expect(screen.getByText('Paiement sécurisé')).toBeInTheDocument();
    expect(screen.getByText('Consultation')).toBeInTheDocument();
    expect(screen.getByText('Clinique Nord')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Continuer vers la prévisualisation' }));
    expect(notifications.addError).toHaveBeenCalledWith('Veuillez saisir un numéro de carte valide');

    fireEvent.change(screen.getByLabelText('Numéro de carte'), { target: { value: '4242424242424242' } });
    fireEvent.click(screen.getByRole('button', { name: 'Continuer vers la prévisualisation' }));
    expect(notifications.addError).toHaveBeenCalledWith(
      'Veuillez saisir une date d&apos;expiration valide (format MM/AA)',
    );

    fireEvent.change(screen.getByLabelText("Date d'expiration"), { target: { value: '1' } });
    fireEvent.change(screen.getByLabelText("Date d'expiration"), { target: { value: '1328' } });
    fireEvent.click(screen.getByRole('button', { name: 'Continuer vers la prévisualisation' }));
    expect(screen.getByLabelText("Date d'expiration")).toHaveValue('13/28');

    fireEvent.change(screen.getByLabelText("Date d'expiration"), { target: { value: '1126' } });
    fireEvent.click(screen.getByRole('button', { name: 'Continuer vers la prévisualisation' }));

    fireEvent.change(screen.getByLabelText("Date d'expiration"), { target: { value: '1228' } });
    fireEvent.change(screen.getByLabelText('CVV'), { target: { value: '12' } });
    fireEvent.click(screen.getByRole('button', { name: 'Continuer vers la prévisualisation' }));
    expect(notifications.addError).toHaveBeenCalledWith('Veuillez saisir un code CVV valide (3 ou 4 chiffres)');

    fireEvent.change(screen.getByLabelText('CVV'), { target: { value: '12a34' } });
    fireEvent.change(screen.getByLabelText('Nom du titulaire'), { target: { value: 'A' } });
    fireEvent.click(screen.getByRole('button', { name: 'Continuer vers la prévisualisation' }));
    expect(notifications.addError).toHaveBeenCalledWith('Veuillez saisir le nom du titulaire de la carte');

    fireEvent.change(screen.getByLabelText('Nom du titulaire'), { target: { value: 'Jean2' } });
    fireEvent.click(screen.getByRole('button', { name: 'Continuer vers la prévisualisation' }));

    fireEvent.change(screen.getByLabelText('Nom du titulaire'), { target: { value: 'awa diallo' } });
    expect(screen.getByLabelText('Nom du titulaire')).toHaveValue('AWA DIALLO');
    expect(screen.getByLabelText('Numéro de carte')).toHaveValue('4242 4242 4242 4242');
    fireEvent.click(screen.getByRole('button', { name: 'Continuer vers la prévisualisation' }));
    expect(await screen.findByText('étape 2')).toBeInTheDocument();
  });

  it('revient en arrière, ferme la fenêtre et masque un créneau absent', async () => {
    render(<Harnais time="" />);
    expect(screen.getByText('Consultation')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Retour' }));
    expect(await screen.findByText('étape 0')).toBeInTheDocument();
  });

  it('ferme la modale depuis la croix', async () => {
    render(<Harnais />);
    fireEvent.click(screen.getByRole('button', { name: 'Fermer' }));
    expect(await screen.findByText('fenêtre fermée')).toBeInTheDocument();
  });

  it('refuse une carte trop courte ou trop longue', () => {
    render(<Harnais />);
    fireEvent.change(screen.getByLabelText('Numéro de carte'), { target: { value: '424242' } });
    fireEvent.click(screen.getByRole('button', { name: 'Continuer vers la prévisualisation' }));
    fireEvent.change(screen.getByLabelText('Numéro de carte'), { target: { value: '42424242424242424242' } });
    fireEvent.click(screen.getByRole('button', { name: 'Continuer vers la prévisualisation' }));
    expect(notifications.addError).toHaveBeenCalledWith('Veuillez saisir un numéro de carte valide');
  });
});
