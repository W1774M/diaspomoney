/**
 * Prévisualisation de réservation : paiement réussi, refusé ou incomplet.
 */
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const nav = vi.hoisted(() => ({
  router: { push: vi.fn(), replace: vi.fn(), prefetch: vi.fn(), back: vi.fn() },
  params: { id: 'rdv-1' },
  searchParams: new URLSearchParams(),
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
  usePathname: () => '/reservation',
  useSearchParams: () => nav.searchParams,
  useParams: () => nav.params,
}));

vi.mock('@/hooks/bookings/useBookingPayment', () => ({
  useBookingPayment: () => paiement,
}));

vi.mock('@/components/ui/Notification', () => ({
  useNotificationManager: () => notifications,
}));

import { AppointmentProvider } from '@/components/features/providers/AppointmentContext';
import { ModalPreview } from '@/components/features/providers/ModalPreview';

const rendezVousComplet = {
  _id: 'rdv-1',
  id: 'rdv-1',
  providerId: 'p-1',
  serviceId: 's-1',
  date: new Date(2026, 11, 20),
  time: '09:30',
  duration: 30,
  status: 'draft',
  timeslot: '2026-12-20T09:30:00',
  selectedService: { id: 's-1', name: 'Consultation', price: 80, duration: 30 },
  provider: { id: 'p-1', name: 'Clinique Nord', specialty: 'Généraliste' },
  requester: { firstName: 'Awa', lastName: 'Diallo', email: 'awa@example.com', phone: '0612345678' },
  recipient: { firstName: 'Moussa', lastName: 'Diallo', phone: '33612345678' },
};

const carte = {
  amount: 80,
  currency: 'EUR',
  cardNumber: '4242 4242 4242 4242',
  expiryDate: '12/28',
  cvv: '123',
  cardholderName: 'AWA DIALLO',
};

function rendu(
  appointment: Record<string, unknown> = rendezVousComplet,
  paymentData: Record<string, unknown> | undefined = carte,
) {
  const onFinalValidation = vi.fn();
  const setSteps = vi.fn();
  render(
    <AppointmentProvider>
      <ModalPreview
        appointment={appointment as never}
        paymentData={paymentData as never}
        onFinalValidation={onFinalValidation}
        setSteps={setSteps}
      />
    </AppointmentProvider>,
  );
  return { onFinalValidation, setSteps };
}

describe('ModalPreview', () => {
  beforeEach(() => {
    paiement.confirming = false;
    paiement.error = null;
    paiement.confirmPayment.mockReset().mockResolvedValue({ success: true });
    paiement.sendPaymentError.mockReset().mockResolvedValue(true);
    notifications.addSuccess.mockReset();
    notifications.addError.mockReset();
    nav.router.push.mockReset();
    vi.mocked(fetch).mockReset();
  });

  it('affiche un dossier incomplet et bloque la confirmation', () => {
    rendu(
      {
        ...rendezVousComplet,
        timeslot: undefined,
        selectedService: undefined,
        recipient: { firstName: 'Moussa', lastName: 'Diallo', phone: '' },
      },
      undefined,
    );
    expect(screen.getByText('Non renseigné')).toBeInTheDocument();
    expect(screen.getAllByText('0 €').length).toBeGreaterThan(0);
    expect(screen.getByRole('button', { name: 'Confirmer le paiement' })).toBeDisabled();
  });

  it('affiche une erreur déjà remontée par le hook et un traitement en cours', () => {
    paiement.error = 'Banque injoignable';
    paiement.confirming = true;
    rendu();
    expect(screen.getByText('Banque injoignable')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Traitement...' })).toBeDisabled();
  });

  it('confirme un paiement réussi', async () => {
    vi.mocked(fetch).mockResolvedValue({
      ok: true,
      json: async () => ({ success: true, reservationNumber: 'R-42' }),
    } as Response);
    const { onFinalValidation } = rendu();
    fireEvent.click(screen.getByRole('button', { name: 'Confirmer le paiement' }));
    await waitFor(() => expect(nav.router.push).toHaveBeenCalledWith('/login'));
    expect(paiement.confirmPayment).toHaveBeenCalled();
    expect(notifications.addSuccess).toHaveBeenCalledWith(expect.stringContaining('R-42'), 8000);
    await waitFor(() => expect(onFinalValidation).toHaveBeenCalled());
  });

  it('signale un refus, une réponse vide, un échec métier et une coupure réseau', async () => {
    const { onFinalValidation, setSteps } = rendu();

    vi.mocked(fetch).mockResolvedValueOnce({
      ok: false,
      json: async () => ({ error: 'Carte refusée' }),
    } as Response);
    fireEvent.click(screen.getByRole('button', { name: 'Confirmer le paiement' }));
    await waitFor(() =>
      expect(notifications.addError).toHaveBeenCalledWith(expect.stringContaining('Carte refusée'), 10000),
    );
    expect(paiement.sendPaymentError).toHaveBeenCalled();
    await waitFor(() => expect(onFinalValidation).toHaveBeenCalled());

    vi.mocked(fetch).mockResolvedValueOnce({
      ok: false,
      json: async () => {
        throw new Error('json illisible');
      },
    } as unknown as Response);
    fireEvent.click(screen.getByRole('button', { name: 'Confirmer le paiement' }));
    await waitFor(() => expect(paiement.sendPaymentError).toHaveBeenCalledTimes(2));

    vi.mocked(fetch).mockResolvedValueOnce({
      ok: true,
      json: async () => ({ success: false, error: 'Fonds insuffisants' }),
    } as Response);
    fireEvent.click(screen.getByRole('button', { name: 'Confirmer le paiement' }));
    await waitFor(() =>
      expect(notifications.addError).toHaveBeenCalledWith(expect.stringContaining('confirmation du paiement'), 10000),
    );

    vi.mocked(fetch).mockRejectedValueOnce(new Error('offline'));
    fireEvent.click(screen.getByRole('button', { name: 'Confirmer le paiement' }));
    await waitFor(() =>
      expect(notifications.addError).toHaveBeenCalledWith(
        'Erreur lors de la confirmation du paiement. Veuillez réessayer plus tard.',
        8000,
      ),
    );

    fireEvent.click(screen.getByRole('button', { name: 'Retour' }));
    await waitFor(() => expect(setSteps).toHaveBeenCalledWith('1'));
  });

  it('ferme la fenêtre et refuse une confirmation forcée si le dossier est incomplet', async () => {
    const { onFinalValidation } = rendu(
      { id: 'rdv-2', providerId: 'p', serviceId: 's', date: new Date(), time: '', duration: 0, status: 'draft' },
      undefined,
    );
    expect(screen.getByRole('button', { name: 'Confirmer le paiement' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Fermer' }));
    await waitFor(() => expect(onFinalValidation).toHaveBeenCalled());
  });
});
