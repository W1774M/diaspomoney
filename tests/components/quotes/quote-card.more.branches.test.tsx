/**
 * Carte de devis : rendu et actions encore non appelées.
 */
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import QuoteCard from '@/components/quotes/QuoteCard';

const handlers = {
  onView: vi.fn(),
  onEdit: vi.fn(),
  onDelete: vi.fn(),
  onDownload: vi.fn(),
  onApprove: vi.fn(),
  onReject: vi.fn(),
};

const quote = {
  id: 'q1',
  number: 'DEV-14',
  status: 'PENDING' as const,
  title: 'Rénovation de la cuisine',
  provider: 'Atelier Diallo',
  createdAt: '2026-03-01',
  validUntil: '2026-04-01',
  amount: 1500,
  services: ['Maçonnerie', 'Peinture'],
};

describe('QuoteCard — fonctions restantes', () => {
  it('affiche le devis et déclenche chaque action', () => {
    render(<QuoteCard quote={quote as never} {...handlers} />);

    expect(screen.getByText('DEV-14')).toBeInTheDocument();
    expect(screen.getByText('Rénovation de la cuisine')).toBeInTheDocument();
    expect(screen.getByText('Maçonnerie')).toBeInTheDocument();
    expect(screen.getByText('Peinture')).toBeInTheDocument();
    expect(screen.getByText('En attente')).toBeInTheDocument();

    fireEvent.click(screen.getByTitle('Voir les détails'));
    fireEvent.click(screen.getByTitle('Modifier'));
    fireEvent.click(screen.getByTitle('Télécharger'));
    fireEvent.click(screen.getByTitle('Supprimer'));
    fireEvent.click(screen.getByTitle('Approuver'));
    fireEvent.click(screen.getByTitle('Rejeter'));

    expect(handlers.onView).toHaveBeenCalledWith('q1');
    expect(handlers.onEdit).toHaveBeenCalledWith('q1');
    expect(handlers.onDownload).toHaveBeenCalledWith('q1');
    expect(handlers.onDelete).toHaveBeenCalledWith('q1');
    expect(handlers.onApprove).toHaveBeenCalledWith('q1');
    expect(handlers.onReject).toHaveBeenCalledWith('q1');
  });
});
