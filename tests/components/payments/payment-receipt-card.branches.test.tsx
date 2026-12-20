/**
 * Carte de reçu : statuts, survol et actions facultatives.
 */
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { PaymentReceiptCard } from '@/components/payments/PaymentReceiptCard';
import type { PaymentReceipt } from '@/lib/types';

function receipt(status: PaymentReceipt['status'] | 'inconnu'): PaymentReceipt {
  return {
    id: 'r1',
    invoiceNumber: 'F-1',
    amount: 12.5,
    currency: 'EUR',
    status: status as PaymentReceipt['status'],
    paymentMethod: 'Carte',
    service: 'Consultation',
    provider: 'Awa',
    date: '2026-03-01',
    description: 'Visite',
    downloadUrl: '/r1',
  };
}

describe('PaymentReceiptCard', () => {
  it('affiche chaque statut et appelle les actions', () => {
    const onView = vi.fn();
    const onDownload = vi.fn();
    const { rerender } = render(
      <PaymentReceiptCard receipt={receipt('paid')} onView={onView} onDownload={onDownload} />,
    );
    expect(screen.getByText('Payé')).toHaveClass('bg-green-100');
    fireEvent.click(screen.getByTitle('Voir le reçu'));
    fireEvent.click(screen.getByTitle('Télécharger le reçu'));
    expect(onView).toHaveBeenCalledWith(expect.objectContaining({ id: 'r1' }));
    expect(onDownload).toHaveBeenCalled();
    fireEvent.mouseEnter(screen.getByText('F-1').closest('div.flex')!);
    fireEvent.mouseLeave(screen.getByText('F-1').closest('div.flex')!);

    for (const [status, label, color] of [
      ['pending', 'En attente', 'bg-yellow-100'],
      ['failed', 'Échec', 'bg-red-100'],
      ['refunded', 'Remboursé', 'bg-blue-100'],
    ] as const) {
      rerender(<PaymentReceiptCard receipt={receipt(status)} />);
      expect(screen.getByText(label)).toHaveClass(color);
    }

    rerender(<PaymentReceiptCard receipt={receipt('inconnu')} />);
    expect(screen.getByText('inconnu')).toHaveClass('bg-gray-100');
    fireEvent.click(screen.getByTitle('Voir le reçu'));
    fireEvent.click(screen.getByTitle('Télécharger le reçu'));
    expect(onView).toHaveBeenCalledTimes(1);
  });
});
