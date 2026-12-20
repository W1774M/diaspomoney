/**
 * Tableau réclamations : chargement, erreur, vide et liste.
 */
import { fireEvent, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

vi.mock('@/components/complaints/ComplaintCard', () => ({
  default: ({
    complaint,
    onView,
    onComment,
  }: {
    complaint: { _id?: string; id?: string; title?: string };
    onView: (c: unknown) => void;
    onComment: (c: unknown) => void;
  }) => (
    <div>
      <span>{complaint.title || complaint._id || complaint.id}</span>
      <button type="button" onClick={() => onView(complaint)}>
        Voir
      </button>
      <button type="button" onClick={() => onComment(complaint)}>
        Commenter
      </button>
    </div>
  ),
}));

import ComplaintsTable from '@/components/complaints/ComplaintsTable';

describe('ComplaintsTable', () => {
  it('affiche chargement, erreur avec rechargement, puis l’état vide', () => {
    const reload = vi.fn();
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: { ...window.location, reload },
    });

    const { rerender } = render(
      <ComplaintsTable
        complaints={[]}
        loading
        error={null}
        onView={vi.fn()}
        onComment={vi.fn()}
      />,
    );
    expect(screen.getByText(/Chargement des réclamations/)).toBeInTheDocument();

    rerender(
      <ComplaintsTable
        complaints={[]}
        loading={false}
        error="Échec réseau"
        onView={vi.fn()}
        onComment={vi.fn()}
      />,
    );
    expect(screen.getByText('Échec réseau')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Réessayer' }));
    expect(reload).toHaveBeenCalled();

    rerender(
      <ComplaintsTable
        complaints={[]}
        loading={false}
        error={null}
        onView={vi.fn()}
        onComment={vi.fn()}
      />,
    );
    expect(screen.getByText(/Aucune réclamation trouvée/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Créer votre première réclamation/ })).toHaveAttribute(
      'href',
      '/dashboard/complaints/new',
    );
  });

  it('rend les cartes avec _id ou id et propage les actions', () => {
    const onView = vi.fn();
    const onComment = vi.fn();
    render(
      <ComplaintsTable
        complaints={
          [
            { _id: 'c1', title: 'Retard' },
            { id: 'c2', title: 'Facture' },
          ] as never[]
        }
        loading={false}
        error={null}
        onView={onView}
        onComment={onComment}
      />,
    );
    expect(screen.getByText('Retard')).toBeInTheDocument();
    expect(screen.getByText('Facture')).toBeInTheDocument();
    fireEvent.click(screen.getAllByRole('button', { name: 'Voir' })[0]!);
    fireEvent.click(screen.getAllByRole('button', { name: 'Commenter' })[1]!);
    expect(onView).toHaveBeenCalled();
    expect(onComment).toHaveBeenCalled();
  });
});
