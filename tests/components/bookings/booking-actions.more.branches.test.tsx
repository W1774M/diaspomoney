/**
 * Libellés de chargement et replis encore ouverts de BookingActions.
 */
import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { userState } = vi.hoisted(() => ({
  userState: { current: null as null | { id?: string; roles?: string[] } },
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

function renderActions(booking: Record<string, unknown>, extra: Record<string, unknown> = {}) {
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

describe('BookingActions — branches restantes', () => {
  beforeEach(() => {
    userState.current = { id: 'admin-1', roles: ['ADMIN'] };
  });

  it('affiche les libellés de paiement, de prise en charge et de feedback en cours', () => {
    const view = renderActions(
      { status: 'PENDING', providerId: 'p1' },
      {
        isProgressComplete: true,
        isUpdating: true,
        generatingPaymentLink: true,
        progress: { nextStepToValidate: 3, stepStatuses: {} },
      },
    );
    expect(screen.getAllByText('Génération...').length).toBeGreaterThan(0);
    expect(screen.queryByText('Lien paiement')).not.toBeInTheDocument();
    expect(screen.getByText('Prise en charge...')).toBeInTheDocument();
    expect(screen.getAllByText('En cours...').length).toBeGreaterThan(0);
    view.unmount();

    const feedback = renderActions(
      { status: 'FINISHED', providerId: 'p1', metadata: {} },
      { requestingFeedback: true },
    );
    expect(screen.getAllByText('Envoi...').length).toBeGreaterThan(0);
    expect(screen.queryByText('Feedbacks')).not.toBeInTheDocument();
    feedback.unmount();
  });

  it('affiche les libellés du prestataire assigné, et tolère un utilisateur sans rôle', () => {
    userState.current = { id: 'prov-1', roles: ['PROVIDER'] };
    const view = renderActions(
      { status: 'CONFIRMED', providerId: 'prov-1', metadata: {} },
      { isUpdating: true, generatingInvoice: true, downloadingSummary: true },
    );
    expect(screen.getAllByText('Génération...').length).toBeGreaterThan(1);
    expect(screen.getAllByText('Mise à jour...').length).toBeGreaterThan(0);
    expect(screen.getAllByText('En cours...').length).toBeGreaterThan(0);
    view.unmount();

    const feedback = renderActions(
      { status: 'FINISHED', providerId: 'prov-1', metadata: { paymentStatus: 'confirmed' } },
      { requestingFeedback: true },
    );
    expect(screen.getAllByText('Envoi...').length).toBeGreaterThan(0);
    feedback.unmount();

    userState.current = null;
    const anonymous = renderActions({ status: 'PENDING', providerId: 'p1' });
    expect(screen.getByText('Actions')).toBeInTheDocument();
    anonymous.unmount();

    userState.current = { id: 'sans-role' };
    renderActions({ status: 'CANCELLED', providerId: 'autre' });
    expect(screen.getByText('Actions')).toBeInTheDocument();
  });
});
