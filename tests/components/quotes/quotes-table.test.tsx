/**
 * Table des devis : chargement, vide et rendu des cartes.
 */
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('@/components/quotes/QuoteCard', () => ({
  default: ({
    quote,
    onView,
  }: {
    quote: { id: string; title?: string };
    onView: (id: string) => void;
  }) => (
    <button type="button" onClick={() => onView(quote.id)}>
      {quote.title ?? quote.id}
    </button>
  ),
}));

import QuotesTable from '@/components/quotes/QuotesTable';

const actions = {
  onView: vi.fn(),
  onEdit: vi.fn(),
  onDelete: vi.fn(),
  onDownload: vi.fn(),
  onApprove: vi.fn(),
  onReject: vi.fn(),
};

describe('QuotesTable', () => {
  it('affiche le squelette pendant le chargement', () => {
    const { container } = render(
      <QuotesTable quotes={[]} loading {...actions} />,
    );
    expect(container.querySelectorAll('.animate-pulse')).toHaveLength(3);
  });

  it('affiche l’état vide puis les devis', () => {
    const onView = vi.fn();
    const { rerender } = render(
      <QuotesTable quotes={[]} loading={false} {...actions} onView={onView} />,
    );
    expect(screen.getByText('Aucun devis trouvé')).toBeInTheDocument();

    rerender(
      <QuotesTable
        quotes={[
          { id: 'q1', title: 'Devis A' },
          { id: 'q2', title: 'Devis B' },
        ]}
        loading={false}
        {...actions}
        onView={onView}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Devis B' }));
    expect(onView).toHaveBeenCalledWith('q2');
  });
});
