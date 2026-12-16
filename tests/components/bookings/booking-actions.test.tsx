/**
 * Actions d'une réservation : admin, prestataire assigné, étapes et chargements.
 */
import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { userState } = vi.hoisted(() => ({
  userState: { current: null as null | { id: string; roles: string[] } },
}));

vi.mock('@/hooks', () => ({
  useAuth: () => ({ user: userState.current }),
}));
vi.mock('@/components/auth', () => ({
  AuthorizedContent: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

import BookingActions from '@/components/bookings/BookingActions';

const handlers = {
  onGenerateInvoice: vi.fn(),
  onTakeCharge: vi.fn(),
  onDelete: vi.fn(),
  onEdit: vi.fn(),
  onAssignProvider: vi.fn(),
  onMarkAsFinished: vi.fn(),
  onRequestFeedback: vi.fn(),
  onValidateStep: vi.fn(),
  onGeneratePaymentLink: vi.fn(),
  onDownloadSummary: vi.fn(),
};

function renderActions(
  booking: Record<string, unknown>,
  extra: Record<string, unknown> = {},
) {
  return render(
    <BookingActions
      booking={booking as never}
      isProgressComplete={false}
      isUpdating={false}
      deleteLoading={false}
      generatingInvoice={false}
      {...handlers}
      {...extra}
    />,
  );
}

describe('BookingActions', () => {
  beforeEach(() => {
    userState.current = { id: 'admin-1', roles: ['ADMIN'] };
    Object.values(handlers).forEach(fn => fn.mockReset());
  });

  it('propose édition, paiement, validation, résumé, facture et suppression', () => {
    renderActions(
      { status: 'PENDING', providerId: 'p1', metadata: { takenChargeBy: 'Awa' } },
      {
        isProgressComplete: true,
        progress: { nextStepToValidate: 3, stepStatuses: {} },
      },
    );

    fireEvent.click(screen.getByTitle('Éditer la réservation'));
    fireEvent.click(screen.getByTitle('Générer un lien de paiement et l\'envoyer au client'));
    fireEvent.click(screen.getByTitle('Valider l\'étape 3'));
    fireEvent.click(screen.getByTitle('Télécharger le résumé de la commande (PDF)'));
    fireEvent.click(screen.getByTitle('Générer une facture PDF professionnelle'));
    fireEvent.click(screen.getByTitle('Prendre en charge la commande'));
    fireEvent.click(screen.getByRole('button', { name: /Supprimer/ }));

    expect(handlers.onEdit).toHaveBeenCalled();
    expect(handlers.onGeneratePaymentLink).toHaveBeenCalled();
    expect(handlers.onValidateStep).toHaveBeenCalledWith(3);
    expect(handlers.onDownloadSummary).toHaveBeenCalled();
    expect(handlers.onGenerateInvoice).toHaveBeenCalled();
    expect(handlers.onTakeCharge).toHaveBeenCalled();
    expect(handlers.onDelete).toHaveBeenCalled();
    expect(screen.getByText(/Prise en charge par : Awa/)).toBeInTheDocument();
  });

  it('affiche les libellés de chargement et masque la prise en charge déjà faite', () => {
    renderActions(
      { status: 'CONFIRMED', providerId: 'p1', metadata: { paymentStatus: 'confirmed' } },
      {
        isUpdating: true,
        deleteLoading: true,
        generatingInvoice: true,
        downloadingSummary: true,
        requestingFeedback: true,
        validatingStep: 2,
        generatingPaymentLink: true,
        progress: { nextStepToValidate: 2, stepStatuses: {} },
      },
    );

    expect(screen.getByTitle('Valider l\'étape 2')).toBeDisabled();
    expect(screen.getByTitle('Générer une facture PDF professionnelle')).toBeDisabled();
    expect(screen.getByTitle('Marquer la commande comme terminée')).toBeDisabled();
    expect(screen.queryByTitle('Prendre en charge la commande')).not.toBeInTheDocument();
    fireEvent.click(screen.getByTitle('Attribuer la réservation à un prestataire (enregistré ou externe)'));
    expect(handlers.onAssignProvider).toHaveBeenCalled();
  });

  it('demande un feedback une fois la prestation terminée', () => {
    renderActions({ status: 'FINISHED', providerId: 'p1', metadata: {} });
    fireEvent.click(screen.getByTitle('Demander un feedback sur la prestation'));
    expect(handlers.onRequestFeedback).toHaveBeenCalled();
    expect(screen.queryByTitle('Attribuer la réservation à un prestataire (enregistré ou externe)')).not.toBeInTheDocument();
  });

  it('montre les actions du prestataire assigné, pas celles d\'un autre', () => {
    userState.current = { id: 'prov-1', roles: ['PROVIDER'] };
    const { unmount } = renderActions(
      { status: 'CONFIRMED', providerId: 'prov-1', metadata: { paymentStatus: 'succeeded' } },
      { isUpdating: false },
    );
    expect(screen.getAllByTitle('Générer une facture PDF professionnelle').length).toBeGreaterThan(0);
    fireEvent.click(screen.getAllByTitle('Marquer la commande comme terminée')[0]!);
    expect(handlers.onMarkAsFinished).toHaveBeenCalled();
    unmount();

    userState.current = { id: 'autre', roles: ['PROVIDER'] };
    renderActions({ status: 'CANCELLED', providerId: 'prov-1', metadata: { paymentStatus: 'completed' } });
    expect(screen.queryByTitle('Marquer la commande comme terminée')).not.toBeInTheDocument();
  });
});
