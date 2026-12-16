/**
 * Carte de commande historique : statuts, note, facture et actions.
 */
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('next/image', () => ({
  default: (props: { alt?: string; src?: string }) => <img alt={props.alt ?? ''} src={props.src} />,
}));

import HistoricalOrderCard from '@/components/orders/HistoricalOrderCard';

function commande(partiel: Record<string, unknown> = {}) {
  return {
    _id: 'h-1',
    orderNumber: 'CMD-100',
    serviceName: 'Consultation cardiologie',
    providerName: 'Dr Martin',
    providerAvatar: '/avatars/martin.png',
    status: 'completed',
    completedDate: new Date(2026, 5, 12),
    amount: 120.5,
    currency: 'EUR',
    invoiceId: 'fac-1',
    rating: 4,
    review: 'Très à l écoute',
    canReorder: true,
    ...partiel,
  } as never;
}

describe('HistoricalOrderCard', () => {
  it('affiche une commande terminée riche et déclenche les actions', () => {
    const onView = vi.fn();
    const onDownloadInvoice = vi.fn();
    const onRate = vi.fn();
    const onReorder = vi.fn();
    const order = commande();
    render(
      <HistoricalOrderCard
        order={order}
        onView={onView}
        onDownloadInvoice={onDownloadInvoice}
        onRate={onRate}
        onReorder={onReorder}
      />,
    );

    expect(screen.getByText('Consultation cardiologie')).toBeInTheDocument();
    expect(screen.getByText('Terminée')).toBeInTheDocument();
    expect(screen.getByText('N° CMD-100')).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'Dr Martin' })).toBeInTheDocument();
    expect(screen.getByText('Très à l écoute')).toBeInTheDocument();
    expect(screen.getByText(/120\.50/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Noter' })).not.toBeInTheDocument();

    fireEvent.click(screen.getByTitle('Voir les détails'));
    fireEvent.click(screen.getByRole('button', { name: 'Facture' }));
    fireEvent.click(screen.getByRole('button', { name: 'Réserver à nouveau' }));
    fireEvent.click(screen.getByRole('button', { name: 'Détails' }));

    expect(onView).toHaveBeenCalledTimes(2);
    expect(onDownloadInvoice).toHaveBeenCalledWith(order);
    expect(onReorder).toHaveBeenCalledWith(order);
    expect(onRate).not.toHaveBeenCalled();
  });

  it('couvre les statuts annulé, inconnu et terminé sans note ni avatar', () => {
    const onRate = vi.fn();
    const { rerender } = render(
      <HistoricalOrderCard
        order={commande({
          status: 'cancelled',
          providerAvatar: undefined,
          providerName: '',
          rating: undefined,
          review: undefined,
          invoiceId: undefined,
          canReorder: false,
        })}
        onView={vi.fn()}
        onDownloadInvoice={vi.fn()}
        onRate={onRate}
        onReorder={vi.fn()}
      />,
    );
    expect(screen.getByText('Annulée')).toBeInTheDocument();
    expect(screen.getByText('?')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Facture' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Noter' })).not.toBeInTheDocument();

    rerender(
      <HistoricalOrderCard
        order={commande({
          status: 'finished',
          providerAvatar: undefined,
          providerName: 'nina',
          rating: undefined,
          review: undefined,
          invoiceId: undefined,
          canReorder: false,
        })}
        onView={vi.fn()}
        onDownloadInvoice={vi.fn()}
        onRate={onRate}
        onReorder={vi.fn()}
      />,
    );
    expect(screen.getByText('finished')).toBeInTheDocument();
    expect(screen.getByText('N')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Noter' }));
    expect(onRate).toHaveBeenCalledOnce();

    rerender(
      <HistoricalOrderCard
        order={commande({ status: 'archivé', rating: 1, review: undefined, invoiceId: undefined, canReorder: false, providerAvatar: undefined })}
        onView={vi.fn()}
        onDownloadInvoice={vi.fn()}
        onRate={onRate}
        onReorder={vi.fn()}
      />,
    );
    expect(screen.getByText('archivé')).toBeInTheDocument();
  });
});
