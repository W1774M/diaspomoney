/**
 * ModalPreview : fermeture sans callbacks, id/_id, succès sans reservationNumber.
 */
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const nav = vi.hoisted(() => ({
  router: { push: vi.fn(), replace: vi.fn(), prefetch: vi.fn(), back: vi.fn() },
}));

const paiement = vi.hoisted(() => ({
  confirming: false,
  error: null as string | null,
  confirmPayment: vi.fn(),
  sendPaymentError: vi.fn(),
}));

const notifications = vi.hoisted(() => ({ addSuccess: vi.fn(), addError: vi.fn() }));

vi.mock('next/navigation', () => ({
  useRouter: () => nav.router,
}));

vi.mock('@/hooks/bookings/useBookingPayment', () => ({
  useBookingPayment: () => paiement,
}));

vi.mock('@/components/ui/Notification', () => ({
  useNotificationManager: () => notifications,
}));

import { AppointmentProvider } from '@/components/features/providers/AppointmentContext';
import { ModalPreview } from '@/components/features/providers/ModalPreview';

const rendezVous = {
  id: 'rdv-only-id',
  providerId: 'p-1',
  serviceId: 's-1',
  date: new Date(2026, 11, 20),
  time: '09:30',
  duration: 30,
  status: 'draft',
  timeslot: '2026-12-20T09:30:00',
  selectedService: { id: 's-1', name: 'Consult', price: 40, duration: 30 },
  provider: { id: 'p-1', name: 'Nord' },
  requester: { firstName: 'A', lastName: 'B', email: 'a@b.c', phone: '06' },
  recipient: { firstName: 'C', lastName: 'D', phone: '07' },
};

const carte = {
  amount: 40,
  currency: 'EUR',
  cardNumber: '4242 4242 4242 4242',
  expiryDate: '12/28',
  cvv: '123',
  cardholderName: 'A B',
};

describe('ModalPreview — branches restantes', () => {
  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    paiement.confirming = false;
    paiement.error = null;
    paiement.confirmPayment.mockReset().mockResolvedValue({ success: true });
    paiement.sendPaymentError.mockReset().mockResolvedValue(true);
    notifications.addSuccess.mockReset();
    notifications.addError.mockReset();
    nav.router.push.mockReset();
    vi.mocked(fetch).mockReset();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('ferme et revient sans setSteps / onFinalValidation', async () => {
    render(
      <AppointmentProvider>
        <ModalPreview appointment={rendezVous as never} paymentData={carte as never} />
      </AppointmentProvider>,
    );
    act(() => {
      vi.advanceTimersByTime(20);
    });
    fireEvent.click(screen.getByRole('button', { name: 'Fermer' }));
    act(() => {
      vi.advanceTimersByTime(300);
    });
    fireEvent.click(screen.getByRole('button', { name: 'Retour' }));
    act(() => {
      vi.advanceTimersByTime(300);
    });
    expect(screen.getByText('Confirmation de réservation')).toBeInTheDocument();
  });

  it('confirme avec id seul et refuse un succès sans numéro', async () => {
    vi.mocked(fetch).mockResolvedValueOnce({
      ok: true,
      json: async () => ({ success: true, reservationNumber: 'R-9' }),
    } as Response);
    render(
      <AppointmentProvider>
        <ModalPreview
          appointment={rendezVous as never}
          paymentData={carte as never}
          onFinalValidation={vi.fn()}
        />
      </AppointmentProvider>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Confirmer le paiement' }));
    await waitFor(() => expect(nav.router.push).toHaveBeenCalledWith('/login'));
    expect(paiement.confirmPayment).toHaveBeenCalled();

    vi.mocked(fetch).mockResolvedValueOnce({
      ok: true,
      json: async () => ({ success: true }),
    } as Response);
    fireEvent.click(screen.getByRole('button', { name: 'Confirmer le paiement' }));
    await waitFor(() =>
      expect(notifications.addError).toHaveBeenCalledWith(
        expect.stringContaining('confirmation du paiement'),
        10000,
      ),
    );
  });

  it('bloque une confirmation forcée sur dossier invalide même si le bouton est cliqué', async () => {
    render(
      <AppointmentProvider>
        <ModalPreview
          appointment={{ ...rendezVous, timeslot: '', selectedService: undefined } as never}
          onFinalValidation={vi.fn()}
        />
      </AppointmentProvider>,
    );
    const btn = screen.getByRole('button', { name: 'Confirmer le paiement' });
    expect(btn).toBeDisabled();
    fireEvent.click(btn);
    expect(notifications.addError).not.toHaveBeenCalled();
  });
});
