/**
 * Ancienne modale de réservation : créneaux, téléphone et retour d'étape.
 */
import { act, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { addError } = vi.hoisted(() => ({ addError: vi.fn() }));

vi.mock('@/components/ui/Notification', () => ({
  useNotificationManager: () => ({ addError }),
}));
vi.mock('react-international-phone', () => ({
  PhoneInput: ({
    value,
    onChange,
  }: {
    value: string;
    onChange: (v: string) => void;
  }) => <input aria-label="Téléphone" value={value} onChange={(e) => onChange(e.target.value)} />,
}));

import { ModalSelectService } from '@/components/features/providers/Modals';

const baseAppointment = {
  id: 'a1',
  providerId: 'p1',
  serviceId: 's1',
  date: new Date('2026-12-20T09:00:00.000Z'),
  time: '09:00',
  duration: 30,
  status: 'PENDING',
};

function provider(partial: Record<string, unknown> = {}) {
  return {
    availabilities: [
      { monday: [{ startTime: '2026-12-20T09:00:00.000Z' }] },
      { monday: [{ start: '2026-12-21T10:00:00.000Z' }] },
      { monday: [] },
    ],
    selectedServices: ['Consult'],
    ...partial,
  } as never;
}

describe('ModalSelectService — branches restantes', () => {
  beforeEach(() => {
    addError.mockReset();
    vi.useFakeTimers();
  });

  it('révèle la modale, choisit un créneau et formate les téléphones', () => {
    const setAppointment = vi.fn();
    const setModalOpen = vi.fn();
    const setSteps = vi.fn();
    const { rerender } = render(
      <ModalSelectService
        setModalOpen={setModalOpen}
        appointment={baseAppointment}
        setAppointment={setAppointment}
        setSteps={setSteps}
        provider={provider()}
      />,
    );
    expect(document.querySelector('.bg-black\\/0')).toBeTruthy();
    act(() => {
      vi.advanceTimersByTime(20);
    });
    expect(document.querySelector('.bg-black\\/50')).toBeTruthy();

    fireEvent.click(screen.getAllByRole('button').find((button) => button.className.includes('text-left'))!);
    expect(setAppointment).toHaveBeenCalledWith(
      expect.objectContaining({ timeslot: '2026-12-20T09:00:00.000Z' }),
    );

    rerender(
      <ModalSelectService
        setModalOpen={setModalOpen}
        appointment={{ ...baseAppointment, timeslot: '' }}
        setAppointment={setAppointment}
        setSteps={setSteps}
        provider={provider({ selectedServices: undefined })}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Fermer' }));
    expect(setModalOpen).not.toHaveBeenCalled();
    act(() => {
      vi.advanceTimersByTime(300);
    });
    expect(setModalOpen).toHaveBeenCalledWith(false);
    vi.useRealTimers();
  });

  it('accepte un créneau sans heure de début explicite', () => {
    vi.useRealTimers();
    const cases = [
      { monday: [{ start: '2026-12-21T10:00:00.000Z' }] },
      { monday: [] },
    ];
    for (const availability of cases) {
      const setAppointment = vi.fn();
      const view = render(
        <ModalSelectService
          setModalOpen={vi.fn()}
          appointment={baseAppointment}
          setAppointment={setAppointment}
          setSteps={vi.fn()}
          provider={provider({ availabilities: [availability], selectedServices: ['Consult'] })}
        />,
      );
      fireEvent.click(screen.getAllByRole('button').find((button) => button.className.includes('text-left'))!);
      expect(setAppointment).toHaveBeenCalled();
      view.unmount();
    }
  });

  it('revient d’étape en étape et formate le téléphone du bénéficiaire', () => {
    vi.useRealTimers();
    const setAppointment = vi.fn();
    render(
      <ModalSelectService
        setModalOpen={vi.fn()}
        appointment={{
          ...baseAppointment,
          timeslot: '',
          requester: { firstName: 'A', lastName: '1', email: 'pas-un-email', phone: '' },
        }}
        setAppointment={setAppointment}
        setSteps={vi.fn()}
        provider={provider()}
      />,
    );
    fireEvent.click(screen.getAllByRole('button').find((button) => button.textContent?.includes('décembre'))!);
    fireEvent.click(screen.getByRole('button', { name: 'Consult' }));
    expect(screen.getByText('Détails de la réservation')).toBeInTheDocument();
    expect(screen.getAllByText('✗').length).toBeGreaterThan(0);

    fireEvent.change(screen.getByLabelText('Nom *', { selector: '#modals-recipient-last-name' }), {
      target: { value: 'Diallo', name: 'recipient.lastName' },
    });
    fireEvent.change(screen.getByLabelText('Nom *', { selector: '#modals-requester-last-name' }), {
      target: { value: '0612345678', name: 'requester.phone' },
    });
    const phones = screen.getAllByLabelText('Téléphone');
    fireEvent.change(phones[0]!, { target: { value: '0612345678' } });
    fireEvent.change(phones[1]!, { target: { value: '33612345678' } });
    fireEvent.change(phones[1]!, { target: { value: '12' } });
    expect(setAppointment).toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Retour' }));
    expect(screen.getByText('Choisir un service')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Retour' }));
    expect(screen.getByText('Choisir un créneau')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Annuler' }));
  });

  it('soumet un formulaire valide et formate 33 / +33', () => {
    vi.useFakeTimers();
    const setSteps = vi.fn();
    function Harnais() {
      const [appointment, setAppointment] = useState({
        ...baseAppointment,
        requester: {
          firstName: 'Jean',
          lastName: 'Dupont',
          email: 'jean.dupont@email.com',
          phone: '0612345678',
        },
        recipient: {
          firstName: 'Marie',
          lastName: 'Martin',
          phone: '0612345678',
        },
        provider: { name: 'Clinique' },
      });
      return (
        <ModalSelectService
          setModalOpen={vi.fn()}
          appointment={appointment as never}
          setAppointment={setAppointment as never}
          setSteps={setSteps}
          provider={provider()}
        />
      );
    }
    render(<Harnais />);
    fireEvent.click(screen.getAllByRole('button').find((b) => b.className.includes('text-left'))!);
    fireEvent.click(screen.getByRole('button', { name: 'Consult' }));
    expect(screen.getByText('Pré-rempli depuis votre compte')).toBeInTheDocument();
    expect(screen.getAllByText('✓').length).toBeGreaterThan(0);

    const phones = screen.getAllByLabelText('Téléphone');
    fireEvent.change(phones[0]!, { target: { value: '33612345678' } });
    fireEvent.change(phones[1]!, { target: { value: '+33612345678' } });

    fireEvent.click(screen.getByRole('button', { name: 'Continuer vers le paiement' }));
    act(() => {
      vi.advanceTimersByTime(300);
    });
    expect(setSteps).toHaveBeenCalledWith(1);
    vi.useRealTimers();
  });

  it('affiche aucun créneau et des icônes invalides', () => {
    vi.useRealTimers();
    render(
      <ModalSelectService
        setModalOpen={vi.fn()}
        appointment={baseAppointment}
        setAppointment={vi.fn()}
        setSteps={vi.fn()}
        provider={provider({ availabilities: [], selectedServices: [] })}
      />,
    );
    expect(screen.getByText('Aucun créneau disponible')).toBeInTheDocument();

    const view = render(
      <ModalSelectService
        setModalOpen={vi.fn()}
        appointment={{
          ...baseAppointment,
          requester: { firstName: 'A', lastName: 'B', email: 'bad', phone: '12' },
          recipient: { firstName: 'C', lastName: 'D', phone: '12' },
        }}
        setAppointment={vi.fn()}
        setSteps={vi.fn()}
        provider={provider()}
      />,
    );
    fireEvent.click(
      screen.getAllByRole('button').find((b) => b.className.includes('text-left'))!,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Consult' }));
    expect(screen.getByRole('button', { name: 'Continuer vers le paiement' })).toBeDisabled();
    expect(screen.getAllByText('✗').length).toBeGreaterThan(0);
    view.unmount();
  });

  it('modifie requester/recipient via champs texte et service introuvable', () => {
    vi.useRealTimers();
    function Harnais() {
      const [appointment, setAppointment] = useState({
        ...baseAppointment,
        requester: { firstName: '', lastName: '', email: '', phone: '' },
        recipient: { firstName: '', lastName: '', phone: '' },
      });
      return (
        <ModalSelectService
          setModalOpen={vi.fn()}
          appointment={appointment as never}
          setAppointment={setAppointment as never}
          setSteps={vi.fn()}
          provider={provider({ selectedServices: ['Consult', 'Autre'] })}
        />
      );
    }
    render(<Harnais />);
    fireEvent.click(screen.getAllByRole('button').find((b) => b.className.includes('text-left'))!);
    fireEvent.click(screen.getByRole('button', { name: 'Autre' }));

    fireEvent.change(screen.getByLabelText('Nom *', { selector: '#modals-requester-last-name' }), {
      target: { value: 'Diallo', name: 'requester.lastName' },
    });
    fireEvent.change(screen.getByLabelText('Prénom *', { selector: '#modals-requester-first-name' }), {
      target: { value: 'Awa', name: 'requester.firstName' },
    });
    fireEvent.change(screen.getByLabelText('Email *'), {
      target: { value: 'awa@test.fr', name: 'requester.email' },
    });
    fireEvent.change(screen.getByLabelText('Nom *', { selector: '#modals-recipient-last-name' }), {
      target: { value: 'Ba', name: 'recipient.lastName' },
    });
    fireEvent.change(screen.getByLabelText('Prénom *', { selector: '#modals-recipient-first-name' }), {
      target: { value: 'Moussa', name: 'recipient.firstName' },
    });
    expect(screen.getByDisplayValue('Diallo')).toBeInTheDocument();
    expect(screen.getByDisplayValue('Moussa')).toBeInTheDocument();
  });
});
