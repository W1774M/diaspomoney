/**
 * Tableau des utilisateurs : états, sélection, pagination et menu d’actions.
 */
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import UsersTableModern from '@/components/users/UsersTableModern';

const handlers = {
  onDelete: vi.fn(),
  onEdit: vi.fn(),
  onView: vi.fn(),
  onSendEmail: vi.fn(),
  onCall: vi.fn(),
};

function row(partial: Record<string, unknown>) {
  return {
    _id: 'id',
    email: 'user@ex.fr',
    status: 'ACTIVE',
    createdAt: new Date(2023, 10, 6, 11, 33),
    ...partial,
  };
}

describe('Tableau moderne des utilisateurs', () => {
  it('affiche le chargement puis l’état vide', () => {
    const { rerender } = render(
      <UsersTableModern users={[]} loading onDelete={vi.fn()} onEdit={vi.fn()} onView={vi.fn()} onSendEmail={vi.fn()} onCall={vi.fn()} />,
    );
    expect(screen.getByText('Chargement des utilisateurs...')).toBeInTheDocument();

    rerender(
      <UsersTableModern users={[]} loading={false} onDelete={vi.fn()} onEdit={vi.fn()} onView={vi.fn()} onSendEmail={vi.fn()} onCall={vi.fn()} />,
    );
    expect(screen.getByRole('heading', { name: 'Aucun utilisateur trouvé' })).toBeInTheDocument();
  });

  it('affiche les lignes, sélectionne, pagine et lance les actions', () => {
    const boom = new Date(2024, 0, 2, 9, 15);
    boom.toLocaleString = () => {
      throw new Error('locale');
    };
    const longId = 'user-identifier-very-long';
    const extras = Array.from({ length: 6 }, (_, index) =>
      row({ _id: `extra-${index}`, email: `e${index}@ex.fr`, createdAt: new Date(2021, 0, index + 1) }),
    );
    const users = [
      row({
        _id: 'u1',
        email: 'google@ex.fr',
        phone: '0600000000',
        status: 'ACTIVE',
        oauth: { google: { linked: true } },
        lastLogin: new Date(2024, 1, 1, 8, 5),
      }),
      row({
        _id: 'u2',
        email: undefined,
        phone: undefined,
        status: 'INACTIVE',
        oauth: { facebook: { linked: true } },
        createdAt: 'pas-une-date',
      }),
      row({
        _id: longId,
        email: 'long@ex.fr',
        status: 'PENDING',
        createdAt: boom,
        lastLogin: new Date(2024, 3, 4, 12, 5),
      }),
      row({ _id: 'u4', email: 'susp@ex.fr', status: 'SUSPENDED', phone: '0700' }),
      row({ _id: 'u5', email: 'mystere@ex.fr', status: 'MYSTERE', oauth: { google: { linked: false }, facebook: { linked: true } } }),
      ...extras,
    ];

    render(<UsersTableModern users={users as never[]} loading={false} {...handlers} />);

    expect(screen.getByText('google@ex.fr')).toBeInTheDocument();
    expect(screen.getByText('Google')).toBeInTheDocument();
    expect(screen.getAllByText('Facebook').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Email').length).toBeGreaterThan(0);
    expect(screen.getAllByText('06 Nov, 2023 11:33').length).toBeGreaterThan(0);
    expect(screen.getAllByText('N/A').length).toBeGreaterThan(0);
    expect(screen.getByText(`${longId.substring(0, 20)}...`)).toBeInTheDocument();
    expect(screen.getAllByText('Actif').length).toBeGreaterThan(0);
    expect(screen.getByText('Inactif')).toBeInTheDocument();
    expect(screen.getByText('En attente')).toBeInTheDocument();
    expect(screen.getByText('Suspendu')).toBeInTheDocument();
    expect(screen.getByText('MYSTERE')).toBeInTheDocument();
    expect(screen.getByText('Page 1 of 2')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Previous' })).toBeDisabled();

    const boxes = () => screen.getAllByRole('checkbox');
    fireEvent.click(boxes()[1]!);
    expect(boxes()[0]).toHaveProperty('indeterminate', true);
    expect(screen.getByText('1 of 11 row(s) selected')).toBeInTheDocument();

    fireEvent.click(boxes()[0]!);
    expect(screen.getByText('10 of 11 row(s) selected')).toBeInTheDocument();
    fireEvent.click(boxes()[0]!);
    expect(screen.getByText('0 of 11 row(s) selected')).toBeInTheDocument();

    fireEvent.click(screen.getAllByRole('button', { name: 'Actions' })[0]!);
    expect(screen.getByRole('button', { name: 'Voir' })).toBeInTheDocument();
    fireEvent.click(screen.getAllByRole('button', { name: 'Actions' })[0]!);
    expect(screen.queryByRole('button', { name: 'Voir' })).not.toBeInTheDocument();

    fireEvent.click(screen.getAllByRole('button', { name: 'Actions' })[0]!);
    fireEvent.click(screen.getByRole('button', { name: 'Voir' }));
    fireEvent.click(screen.getAllByRole('button', { name: 'Actions' })[0]!);
    fireEvent.click(screen.getByRole('button', { name: 'Modifier' }));
    fireEvent.click(screen.getAllByRole('button', { name: 'Actions' })[0]!);
    fireEvent.click(screen.getByRole('button', { name: 'Envoyer un email' }));
    fireEvent.click(screen.getAllByRole('button', { name: 'Actions' })[0]!);
    fireEvent.click(screen.getByRole('button', { name: 'Appeler' }));
    fireEvent.click(screen.getAllByRole('button', { name: 'Actions' })[0]!);
    fireEvent.click(screen.getByRole('button', { name: 'Supprimer' }));
    expect(handlers.onView).toHaveBeenCalledWith('u1');
    expect(handlers.onEdit).toHaveBeenCalledWith('u1');
    expect(handlers.onSendEmail).toHaveBeenCalledWith(expect.objectContaining({ email: 'google@ex.fr' }));
    expect(handlers.onCall).toHaveBeenCalledWith(expect.objectContaining({ phone: '0600000000' }));
    expect(handlers.onDelete).toHaveBeenCalledWith('u1');

    fireEvent.click(screen.getAllByRole('button', { name: 'Actions' })[1]!);
    expect(screen.queryByRole('button', { name: 'Envoyer un email' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Appeler' })).not.toBeInTheDocument();
    fireEvent.click(document.body);
    expect(screen.queryByRole('button', { name: 'Voir' })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(screen.getByText('Page 2 of 2')).toBeInTheDocument();
    expect(screen.getByText('e5@ex.fr')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Next' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Previous' }));
    expect(screen.getByText('Page 1 of 2')).toBeInTheDocument();
  });
});
