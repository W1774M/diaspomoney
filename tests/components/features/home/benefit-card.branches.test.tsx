/**
 * Carte avantage : le rendu couvre la fonction encore non appelée.
 */
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { BenefitCard } from '@/components/features/home/BenefitCard';

describe('BenefitCard', () => {
  it('affiche le titre et la description', () => {
    render(
      <BenefitCard
        icon="💳"
        iconBgColor="bg-brand-50"
        iconTextColor="text-brand-700"
        title="Paiement suivi"
        description="Le transfert reste visible jusqu’au soin."
      />,
    );
    expect(screen.getByText('Paiement suivi')).toBeInTheDocument();
    expect(screen.getByText('Le transfert reste visible jusqu’au soin.')).toBeInTheDocument();
  });
});
