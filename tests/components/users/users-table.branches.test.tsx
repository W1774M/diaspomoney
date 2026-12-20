/**
 * Tableau utilisateurs : squelette, vide, clés et actions.
 */
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('@/components/users/UserCard', () => ({
  default: ({
    user,
    onDelete,
    onEdit,
    onView,
    onSendEmail,
    onCall,
  }: {
    user: { email?: string; _id?: string; id?: string };
    onDelete: (id: string) => void;
    onEdit: (id: string) => void;
    onView: (id: string) => void;
    onSendEmail: (user: unknown) => void;
    onCall: (user: unknown) => void;
  }) => (
    <div>
      <span>{user.email || user._id || user.id || 'sans-email'}</span>
      <button type="button" onClick={() => onDelete(user._id || user.id || '')}>
        Delete
      </button>
      <button type="button" onClick={() => onEdit(user._id || user.id || '')}>
        Edit
      </button>
      <button type="button" onClick={() => onView(user._id || user.id || '')}>
        View
      </button>
      <button type="button" onClick={() => onSendEmail(user)}>
        Email
      </button>
      <button type="button" onClick={() => onCall(user)}>
        Call
      </button>
    </div>
  ),
}));

import UsersTable from '@/components/users/UsersTable';

describe('UsersTable', () => {
  it('affiche le chargement puis l’état vide', () => {
    const { rerender } = render(
      <UsersTable
        users={[]}
        loading
        onDelete={vi.fn()}
        onEdit={vi.fn()}
        onView={vi.fn()}
        onSendEmail={vi.fn()}
        onCall={vi.fn()}
      />,
    );
    expect(document.querySelectorAll('.animate-pulse')).toHaveLength(3);

    rerender(
      <UsersTable
        users={[]}
        loading={false}
        onDelete={vi.fn()}
        onEdit={vi.fn()}
        onView={vi.fn()}
        onSendEmail={vi.fn()}
        onCall={vi.fn()}
      />,
    );
    expect(screen.getByText('Aucun utilisateur trouvé')).toBeInTheDocument();
  });

  it('rend les utilisateurs avec clés _id, id ou email et propage les actions', () => {
    const onDelete = vi.fn();
    const onEdit = vi.fn();
    const onView = vi.fn();
    const onSendEmail = vi.fn();
    const onCall = vi.fn();
    render(
      <UsersTable
        users={[
          { _id: 'u1', email: 'a@ex.fr' },
          { id: 'u2', email: 'b@ex.fr' },
          { email: 'c@ex.fr' },
          {},
        ]}
        loading={false}
        onDelete={onDelete}
        onEdit={onEdit}
        onView={onView}
        onSendEmail={onSendEmail}
        onCall={onCall}
      />,
    );

    expect(screen.getByText('a@ex.fr')).toBeInTheDocument();
    expect(screen.getByText('b@ex.fr')).toBeInTheDocument();
    expect(screen.getByText('c@ex.fr')).toBeInTheDocument();
    expect(screen.getByText('sans-email')).toBeInTheDocument();

    fireEvent.click(screen.getAllByRole('button', { name: 'Delete' })[0]!);
    fireEvent.click(screen.getAllByRole('button', { name: 'Edit' })[1]!);
    fireEvent.click(screen.getAllByRole('button', { name: 'View' })[0]!);
    fireEvent.click(screen.getAllByRole('button', { name: 'Email' })[2]!);
    fireEvent.click(screen.getAllByRole('button', { name: 'Call' })[3]!);

    expect(onDelete).toHaveBeenCalledWith('u1');
    expect(onEdit).toHaveBeenCalledWith('u2');
    expect(onView).toHaveBeenCalledWith('u1');
    expect(onSendEmail).toHaveBeenCalled();
    expect(onCall).toHaveBeenCalled();
  });
});
