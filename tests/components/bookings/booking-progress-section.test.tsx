/**
 * Progression d'une commande : brouillon, étapes, paiement, récapitulatif.
 */
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import BookingProgressSection from '@/components/bookings/BookingProgressSection';

function step(partial: Record<string, unknown> = {}) {
  return {
    isCompleted: false,
    isCurrent: false,
    isPaymentWaiting: false,
    ...partial,
  };
}

const progress = {
  currentStep: 2,
  totalSteps: 4,
  completionPercentage: 25,
  isCompleted: false,
  stepStatuses: {
    1: step({
      isCompleted: true,
      stepHistory: {
        timestamp: '2026-01-01T10:00:00.000Z',
        validatedByAdmin: true,
        data: { hasClientInfo: true, hasBeneficiaryInfo: true },
      },
    }),
    2: step({
      isCurrent: true,
      stepHistory: {
        data: {
          hasClientInfo: true,
          hasSelectedService: true,
          hasPaymentIntent: true,
        },
      },
    }),
    3: step({
      isPaymentWaiting: true,
      stepHistory: {
        data: { paymentUrl: 'https://pay', paymentLinkSentAt: '2026-01-02T10:00:00.000Z' },
      },
    }),
    4: step(),
  },
};

describe('BookingProgressSection', () => {
  it('ne rend rien sans progression', () => {
    const { container } = render(
      <BookingProgressSection
        booking={{ metadata: {} } as never}
        progress={{ ...progress, currentStep: 0 } as never}
      />,
    );
    expect(container).toBeEmptyDOMElement();
  });

  it('détaille un brouillon, le paiement en attente et le récapitulatif', () => {
    render(
      <BookingProgressSection
        booking={
          {
            metadata: {
              isDraft: true,
              stepName: 'Service',
              lastUpdatedAt: '2026-01-01T12:00:00.000Z',
              paymentStatus: 'pending',
              clientName: 'Awa Diop',
              clientEmail: 'awa@example.com',
              beneficiaryName: 'Fatou',
              serviceLabel: 'Consultation',
              servicePrice: 19.5,
            },
          } as never
        }
        progress={progress as never}
      />,
    );

    expect(screen.getByText(/arrêté à l'étape 2/)).toBeInTheDocument();
    expect(screen.getByText('Service')).toBeInTheDocument();
    expect(screen.getByText(/En attente de paiement/)).toBeInTheDocument();
    expect(screen.getByText(/Validée par l'administrateur/)).toBeInTheDocument();
    expect(screen.getByText('✓ Informations client')).toBeInTheDocument();
    expect(screen.getByText('✓ Service sélectionné')).toBeInTheDocument();
    expect(screen.getByText(/Envoyé le/)).toBeInTheDocument();
    expect(screen.getByText('Awa Diop')).toBeInTheDocument();
    expect(screen.getByText(/19\.50€/)).toBeInTheDocument();
    expect(screen.getByText(/1 \/ 4 étapes/)).toBeInTheDocument();
  });

  it('affiche une commande terminée et un prix texte', () => {
    render(
      <BookingProgressSection
        booking={
          {
            metadata: {
              paymentStatus: 'confirmed',
              serviceLabel: 'Bilan',
              servicePrice: '40',
              beneficiaryName: 'Moussa',
            },
          } as never
        }
        progress={
          {
            ...progress,
            currentStep: 4,
            isCompleted: true,
            completionPercentage: 100,
            stepStatuses: {
              1: step({ isCompleted: true, stepHistory: { data: { paymentUrl: 'https://pay' }, timestamp: '2026-01-01T10:00:00.000Z' } }),
              2: step({ isCompleted: true }),
              3: step({
                isCompleted: true,
                isPaymentWaiting: true,
                stepHistory: { data: { paymentUrl: 'https://pay' } },
              }),
              4: step({ isCompleted: true, isCurrent: true }),
            },
          } as never
        }
      />,
    );
    expect(screen.getByText('Progression de la commande')).toBeInTheDocument();
    expect(screen.getByText(/40€/)).toBeInTheDocument();
    expect(screen.getByText('Moussa')).toBeInTheDocument();
    expect(screen.getByText('Lien de paiement généré')).toBeInTheDocument();
  });
});
