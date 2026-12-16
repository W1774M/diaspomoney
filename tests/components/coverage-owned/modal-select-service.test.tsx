/**
 * Modale de choix de créneau, de service et des coordonnées.
 */
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useState } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const notifications = vi.hoisted(() => ({ addError: vi.fn(), addSuccess: vi.fn() }));

vi.mock('@/components/ui/Notification', () => ({
  useNotificationManager: () => notifications,
}));

vi.mock('react-international-phone', () => ({
  PhoneInput: ({ value, onChange }: { value: string; onChange: (valeur: string) => void }) => (
    <input aria-label="Téléphone" value={value} onChange={event => onChange(event.target.value)} />
  ),
}));

import { ModalSelectService } from '@/components/features/providers/Modals';

const rendezVousVide = {
  id: 'rdv-1',
  providerId: 'p-1',
  serviceId: '',
  date: new Date(2026, 11, 20),
  time: '09:00',
  duration: 30,
  status: 'draft',
  requester: { firstName: '', lastName: '', email: '', phone: '' },
  recipient: { firstName: '', lastName: '', phone: '' },
  provider: { id: 'p-1', name: 'Clinique Nord', specialty: 'Généraliste' },
};

function Harnais({
  provider,
  initial = rendezVousVide,
}: {
  provider: Record<string, unknown>;
  initial?: typeof rendezVousVide;
}) {
  const [ouvert, setOuvert] = useState(true);
  const [appointment, setAppointment] = useState(initial);
  const [etape, setEtape] = useState(0);
  if (!ouvert) return <p>fenêtre fermée</p>;
  return (
    <>
      <p>étape paiement {etape}</p>
      <ModalSelectService
        setModalOpen={setOuvert}
        appointment={appointment as never}
        setAppointment={setAppointment as never}
        setSteps={setEtape}
        provider={provider as never}
      />
    </>
  );
}

describe('ModalSelectService', () => {
  beforeEach(() => {
    notifications.addError.mockReset();
  });

  it('affiche l absence de créneau et ferme la fenêtre', async () => {
    const vue = render(<Harnais provider={{ availabilities: [] }} />);
    expect(screen.getByText('Aucun créneau disponible')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Annuler' }));
    expect(await screen.findByText('fenêtre fermée')).toBeInTheDocument();
    vue.unmount();

    render(<Harnais provider={{}} />);
    expect(screen.getByText('Aucun créneau disponible')).toBeInTheDocument();
  });

  it('n affiche aucun service quand la liste n est pas un tableau', () => {
    render(
      <Harnais
        provider={{
          availabilities: [{ monday: [{ startTime: '2026-12-20T09:00:00' }] }],
          selectedServices: 'Consultation',
        }}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: /décembre/i }));
    expect(screen.getByText('Services disponibles')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Consultation' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Retour' }));
    expect(screen.getByText('Choisir un créneau')).toBeInTheDocument();
  });

  it('parcourt créneau, service et un formulaire valide ou invalide', async () => {
    const service = {
      id: 's-1',
      name: 'Consultation',
      price: 80,
      description: 'Visite',
      duration: 30,
      toString() {
        return 'Consultation';
      },
    };
    render(
      <Harnais
        provider={{
          availabilities: [
            { monday: [{ startTime: '2026-12-20T09:00:00' }] },
            { monday: [{ start: '2026-12-21T11:30:00' }] },
            { monday: [] },
          ],
          selectedServices: [service, 'Suivi'],
        }}
        initial={{
          ...rendezVousVide,
          requester: { firstName: 'Awa', lastName: 'Diallo', email: 'awa@example.com', phone: '' },
        }}
      />,
    );

    const creneaux = screen.getAllByRole('button').filter(bouton => /décembre|invalid/i.test(bouton.textContent ?? ''));
    expect(creneaux.length).toBeGreaterThanOrEqual(2);
    fireEvent.click(creneaux[0]!);
    expect(screen.getByText('Choisir un service')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Consultation' }));
    expect(screen.getByText('Détails de la réservation')).toBeInTheDocument();
    expect(screen.getByText('Pré-rempli depuis votre compte')).toBeInTheDocument();
    expect(screen.getAllByText('Consultation').length).toBeGreaterThan(0);
    expect(screen.getByText('Clinique Nord')).toBeInTheDocument();

    fireEvent.change(screen.getAllByLabelText('Nom *')[0]!, { target: { value: 'A' } });
    fireEvent.change(document.getElementById('modals-requester-first-name')!, { target: { value: 'É' } });
    fireEvent.change(screen.getAllByLabelText('Téléphone')[0]!, { target: { value: '123' } });
    fireEvent.change(screen.getByLabelText('Email *'), { target: { value: 'mauvais' } });

    expect(screen.getByRole('button', { name: 'Continuer vers le paiement' })).toBeDisabled();
    expect(screen.getAllByText('✗').length).toBeGreaterThan(0);

    fireEvent.change(document.getElementById('modals-requester-last-name')!, { target: { value: "N'Guessan" } });
    fireEvent.change(document.getElementById('modals-requester-first-name')!, { target: { value: 'Aminata' } });
    fireEvent.change(screen.getAllByLabelText('Téléphone')[0]!, { target: { value: '0612345678' } });
    fireEvent.change(screen.getByLabelText('Email *'), { target: { value: 'awa@example.com' } });
    fireEvent.change(document.getElementById('modals-recipient-last-name')!, { target: { value: 'Diallo' } });
    fireEvent.change(document.getElementById('modals-recipient-first-name')!, { target: { value: 'Moussa' } });
    fireEvent.change(screen.getAllByLabelText('Téléphone')[1]!, { target: { value: '33612345678' } });

    fireEvent.click(screen.getByRole('button', { name: 'Continuer vers le paiement' }));
    expect(await screen.findByText('étape paiement 1')).toBeInTheDocument();
  });

  it('revient au service puis ferme depuis l en-tête', async () => {
    const service = {
      id: 's-1',
      name: 'Suivi',
      price: 40,
      description: '',
      duration: 20,
      toString() {
        return 'Suivi';
      },
    };
    render(
      <Harnais
        provider={{
          availabilities: [{ monday: [{ startTime: '2026-12-20T09:00:00' }] }],
          selectedServices: [service],
        }}
      />,
    );
    fireEvent.click(screen.getAllByRole('button').find(bouton => /décembre/i.test(bouton.textContent ?? ''))!);
    fireEvent.click(screen.getByRole('button', { name: 'Suivi' }));
    fireEvent.click(screen.getByRole('button', { name: 'Retour' }));
    expect(screen.getByText('Choisir un service')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Fermer' }));
    expect(await screen.findByText('fenêtre fermée')).toBeInTheDocument();
  });
});
