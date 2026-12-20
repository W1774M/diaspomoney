/**
 * Indicateur d'étapes : avant le début et à la confirmation.
 */
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { ModalIndicator } from '@/components/features/providers/ModalIndicateur';

describe('ModalIndicator', () => {
  it('laisse les étapes inactives avant le début', () => {
    render(<ModalIndicator steps={-1} />);
    expect(screen.getByText('Réservation')).toBeInTheDocument();
    expect(screen.getByText('Paiement')).toBeInTheDocument();
    expect(screen.getByText('Confirmation')).toBeInTheDocument();
    expect(document.querySelectorAll('.bg-brand-600')).toHaveLength(0);
  });

  it('active les trois étapes une fois la confirmation atteinte', () => {
    render(<ModalIndicator steps={2} />);
    expect(document.querySelectorAll('.bg-brand-600').length).toBeGreaterThanOrEqual(3);
    expect(screen.getByText('1').className).toContain('active');
    expect(screen.getByText('3').className).toContain('active');
  });
});
