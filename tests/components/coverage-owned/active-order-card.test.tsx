/**
 * Carte de commande active : progression, équipe, chat et statuts.
 */
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('next/image', () => ({
  default: (props: { alt?: string; src?: string }) => <img alt={props.alt ?? ''} src={props.src} />,
}));

import ActiveOrderCard from '@/components/orders/ActiveOrderCard';

const libelles: Record<string, string> = {
  pending: 'En attente',
  confirmed: 'Confirmée',
  in_progress: 'En cours',
  completed: 'Terminée',
  cancelled: 'Annulée',
  delayed: 'delayed',
};

function commande(partiel: Record<string, unknown> = {}) {
  return {
    orderNumber: 'CMD-8',
    serviceName: 'Suivi éducatif',
    providerName: 'Aïcha Sow',
    providerAvatar: '/avatars/aicha.png',
    status: 'in_progress',
    estimatedDeliveryDate: new Date(2026, 7, 3),
    amount: 45,
    currency: 'EUR',
    chatEnabled: true,
    progress: { currentStep: 2, totalSteps: 4, steps: [], percentage: 50 },
    assignedProviders: [{ id: 'a', name: 'Paul' }, { id: 'b', name: 'Léa' }],
    ...partiel,
  } as never;
}

describe('ActiveOrderCard', () => {
  it('affiche une commande riche et ouvre le détail ou le chat', () => {
    const onView = vi.fn();
    const onChat = vi.fn();
    const order = commande();
    render(<ActiveOrderCard order={order} onView={onView} onChat={onChat} />);

    expect(screen.getByText('Suivi éducatif')).toBeInTheDocument();
    expect(screen.getByText('En cours')).toBeInTheDocument();
    expect(screen.getByText('50% complété')).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'Aïcha Sow' })).toBeInTheDocument();
    expect(screen.getByText('+2 autres')).toBeInTheDocument();
    expect(screen.getByText(/45\.00 EUR/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Voir les détails de la commande' }));
    fireEvent.click(screen.getByRole('button', { name: 'Chat' }));
    fireEvent.click(screen.getByRole('button', { name: 'Voir les détails' }));
    expect(onView).toHaveBeenCalledTimes(2);
    expect(onChat).toHaveBeenCalledWith(order);
  });

  it('couvre chaque statut, un seul collègue et l absence de chat ou de photo', () => {
    const { rerender } = render(
      <ActiveOrderCard
        order={commande({
          status: 'pending',
          providerAvatar: undefined,
          progress: undefined,
          assignedProviders: [{ id: 'a', name: 'Paul' }],
          chatEnabled: false,
        })}
        onView={vi.fn()}
        onChat={vi.fn()}
      />,
    );
    expect(screen.getByText('En attente')).toBeInTheDocument();
    expect(screen.getByText('+1 autre')).toBeInTheDocument();
    expect(screen.queryByText(/% complété/)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Chat' })).not.toBeInTheDocument();
    expect(screen.queryByRole('img')).not.toBeInTheDocument();

    for (const status of ['confirmed', 'completed', 'cancelled', 'delayed']) {
      rerender(
        <ActiveOrderCard
          order={commande({ status, assignedProviders: [], chatEnabled: false, progress: undefined, providerAvatar: undefined })}
          onView={vi.fn()}
          onChat={vi.fn()}
        />,
      );
      expect(screen.getByText(libelles[status]!)).toBeInTheDocument();
    }
  });
});
