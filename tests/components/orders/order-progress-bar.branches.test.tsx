/**
 * Barre de progression : étapes visibles, masquées et statuts.
 */
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import OrderProgressBar from '@/components/orders/OrderProgressBar';
import type { OrderProgress } from '@/lib/types/orders.types';

const base: OrderProgress = {
  currentStep: 1,
  totalSteps: 3,
  percentage: 40,
  steps: [],
};

describe('OrderProgressBar', () => {
  it('masque les étapes quand on le demande ou quand la liste est vide', () => {
    const { rerender } = render(
      <OrderProgressBar
        progress={{
          ...base,
          steps: [{ id: 'a', name: 'Cachée', description: 'x', status: 'pending' }],
        }}
        showSteps={false}
      />,
    );
    expect(screen.getByText('40% complété')).toBeInTheDocument();
    expect(screen.queryByText('Cachée')).not.toBeInTheDocument();

    rerender(<OrderProgressBar progress={base} />);
    expect(screen.queryByText('Cachée')).not.toBeInTheDocument();

    rerender(<OrderProgressBar progress={{ ...base, steps: undefined as unknown as OrderProgress['steps'] }} />);
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '40');
  });

  it('affiche une étape faite, en cours, en attente, avec ou sans description', () => {
    render(
      <OrderProgressBar
        progress={{
          ...base,
          percentage: 66,
          steps: [
            { id: '1', name: 'Payée', description: 'Reçu envoyé', status: 'completed' },
            { id: '2', name: 'En cours', description: '', status: 'in_progress' },
            { id: '3', name: 'À venir', description: 'Après validation', status: 'pending' },
            { id: '4', name: 'Ignorée', description: '', status: 'skipped' },
          ],
        }}
      />,
    );
    expect(screen.getByText('Payée')).toHaveClass('line-through');
    expect(screen.getByText('Reçu envoyé')).toBeInTheDocument();
    expect(screen.getByText('En cours')).toHaveClass('text-brand-700');
    expect(screen.getByText('À venir')).toHaveClass('text-gray-500');
    expect(screen.getByText('Ignorée')).toBeInTheDocument();
  });
});
