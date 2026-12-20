/**
 * ComplaintCard : rendu, commentaire si OPEN, actions.
 */
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import ComplaintCard from '@/components/complaints/ComplaintCard';

const createdAt = new Date('2026-12-01T10:00:00Z');
const updatedAt = new Date('2026-12-02T10:00:00Z');

const complaint = {
  id: 'c1',
  number: 'CMP-1',
  title: 'Retard de prise en charge',
  description: 'Prestataire en retard',
  status: 'OPEN',
  priority: 'HIGH',
  type: 'DELAY',
  provider: 'Clinique Nord',
  createdAt,
  updatedAt,
};

describe('ComplaintCard — branches', () => {
  it('affiche les libellés et déclenche voir / commenter quand OPEN', () => {
    const onView = vi.fn();
    const onComment = vi.fn();
    render(<ComplaintCard complaint={complaint as never} onView={onView} onComment={onComment} />);
    expect(screen.getByText('Retard de prise en charge')).toBeInTheDocument();
    expect(screen.getByText('Ouverte')).toBeInTheDocument();
    expect(screen.getByText('Élevée')).toBeInTheDocument();
    expect(screen.getByText('Retard')).toBeInTheDocument();
    expect(screen.getByText('#CMP-1')).toBeInTheDocument();
    expect(screen.getByText('Clinique Nord')).toBeInTheDocument();
    expect(screen.getByText(`Créée le ${createdAt.toLocaleDateString('fr-FR')}`)).toBeInTheDocument();
    expect(screen.getByText(`Mise à jour le ${updatedAt.toLocaleDateString('fr-FR')}`)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Voir détails/ }));
    fireEvent.click(screen.getByRole('button', { name: /Ajouter un commentaire/ }));
    expect(onView).toHaveBeenCalledWith(complaint);
    expect(onComment).toHaveBeenCalledWith(complaint);
  });

  it('masque le bouton commentaire si le statut n’est pas OPEN', () => {
    render(
      <ComplaintCard
        complaint={{ ...complaint, status: 'CLOSED', priority: 'LOW', type: 'BILLING' } as never}
        onView={vi.fn()}
        onComment={vi.fn()}
      />,
    );
    expect(screen.getByText('Fermée')).toBeInTheDocument();
    expect(screen.getByText('Faible')).toBeInTheDocument();
    expect(screen.getByText('Facturation')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Ajouter un commentaire/ })).not.toBeInTheDocument();
  });
});
